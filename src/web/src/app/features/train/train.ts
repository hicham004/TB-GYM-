import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { type Params, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../core/auth/auth.store';
import { TB_GYM_COACH_SEES } from '../../core/client-self/trainee-words';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { WebsiteAnalytics } from '../../core/website/website-analytics';
import { WebsiteSettingsStore } from '../../core/website/website-settings';
import { Button, ButtonLink } from '../../ui/button';
import { WeekBar } from '../../ui/week-bar';
import { AuthFrame } from '../auth/auth-frame';
import { HouseWhatsApp, whatsAppMessages } from '../account/house-whatsapp';
import { HouseCoachCard } from '../house/house-coach-card';
import { TrainApi } from './train-api';
import { writeTrainHead } from './train-head';
import { fullSentence, houseClock, houseMembership, type TrainSignUp } from './train.models';

/** A visitor's Sign in comes back here, but while sign-up is closed (where it landed before CX06a). */
const BACK_HERE: Params = { returnUrl: '/train' };

/**
 * `/train` (notes plan N9a2, trainee fix plan CX06a): TB Gym's own training, for people with no coach.
 * Since CX13d its first screen speaks of the first week the first run builds (the coachless plan's 3.1):
 * the bare week bar, "Your first week, in a minute.", Start free and the logbook's way in, both to the
 * same form. It names no house, count, price or program, since the render cannot know them. The build
 * renders it ahead of time for a visitor, with its own preview tags, and reads nothing while doing so
 * (no browser, no server behind it): a visitor's page, as built and as the browser first draws it, is
 * the open page with its ways in, so it shows before the app is live and a crawler that may not fetch
 * `/api/` still finds it. Once live it reads where sign-up stands (CLI-024) and settles: full
 * or closed changes the pill's place alone, and a read that fails leaves the page as drawn. Someone
 * signed in gets the app's shell, waits for the read, and signs up with the account they have. Once the
 * read names TB Gym's coach (open or full, CX19c), their card stands above "Who sees what". Once it names TB
 * Gym's WhatsApp (open or full, CX30), one line says "Questions first? WhatsApp us at …": while full where the
 * website's link stood, otherwise just before the clock.
 * Search engines are told to leave it out while sign-up is closed. A visitor's visit is counted once the
 * page is live and the session has answered, as What changed's is (CX23b, WEB-003): its path and campaign
 * tags alone, never at build time and never for someone signed in.
 */
@Component({
  selector: 'app-train',
  imports: [AuthFrame, Button, ButtonLink, HouseCoachCard, HouseWhatsApp, RouterLink, WeekBar],
  templateUrl: './train.html',
  styleUrls: ['../auth/auth.scss', './train.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Train {
  private readonly api = inject(TrainApi);
  private readonly auth = inject(AuthStore);
  private readonly meta = inject(Meta);
  private readonly tenants = inject(TenantStore);
  private readonly website = inject(WebsiteSettingsStore);
  private readonly analytics = inject(WebsiteAnalytics);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly pill = viewChild<ElementRef<HTMLElement>>('pill');
  private readonly notice = viewChild<ElementRef<HTMLElement>>('notice');
  private robots: HTMLMetaElement | null = null;

  /** Where sign-up stands; null until the browser has read it. */
  protected readonly signUp = signal<TrainSignUp | null>(null);
  /** The first read failed: a visitor's page stays as drawn, someone signed in is offered Try again. */
  protected readonly failed = signal(false);
  protected readonly reading = signal(false);
  /** Who at TB Gym can see what a trainee logs (D6), under its own heading. */
  protected readonly coachSees = TB_GYM_COACH_SEES;
  /**
   * The website's WhatsApp link, none while no number is set; shown only while closed, or full with TB Gym's own
   * number empty, when it is asked for whoever reads (a visitor's count reads the same settings anyway).
   */
  protected readonly whatsAppLink = this.website.whatsAppLink;
  /** TB Gym's WhatsApp while full (CX30), in the place of the website's link. */
  protected readonly contactInFull = computed(() => {
    const view = this.signUp();
    return view?.status === 'Full' && view.caller !== 'Joined' ? view.contact : null;
  });
  /** TB Gym's WhatsApp otherwise, while open or for someone already training here: just before the clock. */
  protected readonly contactBelow = computed(() => {
    const view = this.signUp();
    return view && this.contactInFull() === null ? view.contact : null;
  });
  /** The chat opens on a question about joining (CX30). */
  protected readonly joiningMessage = whatsAppMessages.joining();
  /** A session that ended by itself is a visitor's to the server, so the page treats it as one. */
  protected readonly signedIn = computed(() => this.auth.user() !== null && !this.auth.ended());
  /** The visitor's two Sign in links (the header's and "Already training with us?"); none signed in. */
  protected readonly signInQuery = computed<Params | null>(() => {
    if (this.signedIn()) return null;
    return this.signUp()?.status === 'Closed' ? {} : BACK_HERE;
  });
  protected readonly full = computed(() =>
    fullSentence(this.signUp()?.opensAgainOn ?? null, this.locale),
  );
  protected readonly clock = computed(() =>
    houseClock(this.signUp()?.timeZoneId ?? null, this.locale),
  );

  constructor() {
    writeTrainHead();
    this.destroyRef.onDestroy(() => this.robots?.remove());
    // Once the app is live, never in the build-time render. `afterNextRender` alone skips the render but
    // not a test that names the server platform, so the platform is asked too.
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      afterNextRender(() => {
        void this.load();
        this.count();
      });
    }
  }

  /**
   * The visit's one count, a visitor's alone, decided once the session has answered (CX23b): the website's
   * settings name the script, and only the page's path and campaign tags are sent (`countedAddress`).
   */
  private count(): void {
    void this.auth.initialize().then(() => {
      if (this.destroyRef.destroyed || this.auth.user() !== null) return;
      void this.website.load();
      this.analytics.pageview(this.destroyRef);
    });
  }

  protected async load(): Promise<void> {
    this.reading.set(true);
    try {
      const signUp = await firstValueFrom(this.api.status());
      if (this.destroyRef.destroyed) return;
      // A visitor may be on the pill already, drawn before the app was live: full or closed takes its
      // place, so focus moves to the sentence that did, rather than falling to the page.
      const pill = this.pill()?.nativeElement;
      const onPill = pill !== undefined && this.document.activeElement === pill;
      this.signUp.set(signUp);
      this.failed.set(false);
      if (onPill && signUp.status !== 'Open') {
        afterNextRender(() => this.notice()?.nativeElement.focus(), { injector: this.injector });
      }
      if (signUp.status === 'Closed') this.leaveOutOfSearch();
      // The website's link stands in while closed, or full with TB Gym's own number empty (CX30, L143).
      if (signUp.status === 'Closed' || (signUp.status === 'Full' && signUp.contact === null)) {
        void this.website.read();
      }
    } catch {
      if (this.destroyRef.destroyed) return;
      // No tag either way: the page stays listed, and the form reads the status again.
      if (this.signUp() === null) this.failed.set(true);
    } finally {
      this.reading.set(false);
    }
  }

  /**
   * Today in TB Gym's own space, chosen first: someone who is also a coach's client (decision 34) may have
   * that space selected. A click meant for a new tab is the browser's.
   */
  protected async openToday(event: MouseEvent): Promise<void> {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    try {
      if (!houseMembership(this.tenants.memberships())) await this.tenants.load();
    } catch {
      // Today opens in the space already chosen.
    }
    const house = houseMembership(this.tenants.memberships());
    if (house) this.tenants.select(house.tenantId);
    await this.router.navigateByUrl('/');
  }

  /** `noindex` while sign-up is closed; a robots tag the document already has (the private build's) stays. */
  private leaveOutOfSearch(): void {
    if (this.robots !== null || this.meta.getTag('name="robots"') !== null) return;
    this.robots = this.meta.addTag({ name: 'robots', content: 'noindex' });
  }
}
