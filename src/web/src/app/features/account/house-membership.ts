import type { DialogRef } from '@angular/cdk/dialog';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  output,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { TenantStore } from '../../core/tenancy/tenant.store';
import type { RenewalStatus } from '../dashboard/renewal.models';
import { Button } from '../../ui/button';
import type { ModalSurface } from '../../ui/modal-surface';
import { UiSheet } from '../../ui/sheet';
import { Skeleton } from '../../ui/skeleton';
import { StatusPill } from '../../ui/status-pill';
import { UiToast } from '../../ui/toast';
import type { FreePlan, OwnPlan } from './client-plan.models';
import { HousePlanAskSheet } from './house-plan-ask-sheet';
import { HousePlanPaidSheet } from './house-plan-paid-sheet';
import { HousePlansApi } from './house-plans-api';
import {
  earlierAsk,
  earlierAsksOf,
  openAskCard,
  openAskOf,
  planGroups,
  type HouseAsk,
  type HouseAskChoice,
  type HouseOption,
  type HousePlanGroup,
  type HousePlans,
  type OpenAskCard,
} from './house-plans.models';
import { HouseCoachCard } from '../house/house-coach-card';
import {
  HouseWhatsApp,
  messagePlan,
  whatsAppMessages,
  type HouseWhatsAppKind,
  type SheetWhatsApp,
} from './house-whatsapp';
import { OwnPlanCard } from './own-plan-card';

/** Where the house's part of the page stands: none outside it (the server's 404), or its read. */
type HouseState = 'none' | 'loading' | 'ready' | 'error';

/** The sheet a template is given as `let-sheet`. */
interface Closable {
  close(result?: unknown): void;
}

/** What TB Gym's WhatsApp says where it shows on the page, and the message its chat opens with (CX30). */
interface ContactSays {
  readonly kind: HouseWhatsAppKind;
  readonly message: string;
}

/** The plan statuses TB Gym's WhatsApp sits under: a plan still to end, waiting, running, paused or to come. */
const STILL_TO_END: ReadonlySet<string> = new Set([
  'PendingPayment',
  'Active',
  'Paused',
  'Upcoming',
]);

/**
 * Membership's own part (trainee fix plan CX02b; notes plan N9c2, SUB-020): the page of a self-directed trainee
 * of TB Gym's own space, Max included, where they buy. The ask waiting on TB Gym first, then their paid plans, Free
 * as one row, the plans TB Gym sells with "Ask for" on each option ("Paying opens soon" while asks are closed,
 * the coachless plan's default 5), and the asks TB Gym booked or closed. The
 * house's prices and words come from `GET /api/house-plans/me` alone; a coach's client never reads it. TB Gym's
 * WhatsApp shows once, wherever the server sends it (SUB-020, CX30): on the open ask, else under the plan still to
 * end, else at the foot of the plans to add, else under Free. The two sheets name it too.
 *
 * While every place on Max is taken (N9c5a), Max's options say an ask waits in line, and an ask waiting for its
 * place shows neither where to send the money nor "I've paid" until the server says one is open.
 *
 * Its own component, deferred by My plan's page, so a coach's client downloads none of it and each stylesheet
 * stays inside the budget. The page reads the house again through `refresh` (when it is shown again or a notice
 * arrives, E10), so a booked or closed ask stops offering "I've paid".
 */
@Component({
  selector: 'app-house-membership',
  imports: [
    Button,
    HouseCoachCard,
    HousePlanAskSheet,
    HousePlanPaidSheet,
    HouseWhatsApp,
    NgTemplateOutlet,
    OwnPlanCard,
    RouterLink,
    Skeleton,
    StatusPill,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './house-membership.html',
  styleUrl: './house-membership.scss',
})
export class HouseMembership {
  private readonly housePlans = inject(HousePlansApi);
  /** TB Gym's coach card, read only once Max is on sale here (CX19c). */
  private readonly houseCoach = inject(HouseCoachStore);
  private readonly sheets = inject(UiSheet);
  private readonly toast = inject(UiToast);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly injector = inject(Injector);
  private readonly askStatus = viewChild<ElementRef<HTMLElement>>('askStatus');
  private readonly askSheet = viewChild.required<TemplateRef<unknown>>('askSheet');
  private readonly paidSheet = viewChild.required<TemplateRef<unknown>>('paidSheet');
  private openSheet: DialogRef<unknown, ModalSurface> | null = null;
  /**
   * Read again once the sheet closes: 'stale' when a refusal said the page is out of date (a failure then says so),
   * 'quiet' when the page asked for a read meanwhile (a failure then keeps what is shown).
   */
  private rereadOnClose: 'stale' | 'quiet' | null = null;
  /** The ask `askNews` speaks of, as it stood: a new read keeps the words while the ask still stands so. */
  private askNewsFor: Pick<HouseAsk, 'id' | 'state' | 'placeOpen'> | null = null;
  private destroyed = false;

  /** The trainee's paid plans, in the server's order; Free comes apart. */
  readonly plans = input.required<readonly OwnPlan[]>();
  readonly free = input.required<FreePlan>();
  /** The server's answer on asking to renew, for the plan it is about. */
  readonly renewal = input<RenewalStatus | null>(null);
  /** Raised by the page to have the house read again, quietly. */
  readonly refresh = input(0);
  readonly renewalChange = output<RenewalStatus>();
  /** Nothing of this part is left to hold focus: the page's heading takes it. */
  readonly lostFocus = output<void>();

  protected readonly houseLoadingLabel = $localize`Loading the plans TB Gym sells…`;
  /** Free's name in the page's sentences (Q3, trainee plan CX03a), from the one source. */
  protected readonly freeName = houseTierName('Free');

  protected readonly houseState = signal<HouseState>('loading');
  protected readonly house = signal<HousePlans | null>(null);
  /** What the page says of the open ask after asking for it here. */
  protected readonly askNews = signal<string | null>(null);
  /** The option the ask sheet confirms, and the ask the "I've paid" sheet is about. */
  protected readonly choice = signal<HouseAskChoice | null>(null);
  protected readonly paying = signal<OpenAskCard | null>(null);
  protected readonly sheetBusy = signal(false);

  protected readonly openAsk = computed(() => {
    const house = this.house();
    const ask = house ? openAskOf(house.asks) : null;
    return house && ask ? openAskCard(ask, house.today, this.locale) : null;
  });
  /**
   * The plans on sale while none waits on TB Gym. While asks are closed (no Whish number yet, CX16a) they still
   * show, each option with "Paying opens soon" in place of its Ask for (the coachless plan's default 5).
   */
  protected readonly groups = computed<readonly HousePlanGroup[]>(() => {
    const house = this.house();
    if (!house || openAskOf(house.asks) !== null) return [];
    return planGroups(house.plans, this.locale);
  });
  /** The coach on Max's card, while the house names one (CX19c). */
  protected readonly coach = this.houseCoach.card;
  /** Whether an option may be asked for: the server opens asks once the house's Whish number is filled. */
  protected readonly asksOpen = computed(() => this.house()?.asksOpen === true);
  protected readonly earlier = computed(() => {
    const house = this.house();
    return house
      ? earlierAsksOf(house.asks).map((ask) => earlierAsk(ask, house.today, this.locale))
      : [];
  });
  protected readonly contact = computed(() => this.house()?.contact ?? null);
  /**
   * Where TB Gym's WhatsApp shows, once on the page (SUB-020, CX30): on the open ask; else under the first plan
   * still to end (its id); else at the foot of the plans to add ('add'); else under Free's row ('free').
   */
  protected readonly contactPlace = computed<string | null>(() => {
    if (this.contact() === null) return null;
    if (this.openAsk() !== null) return 'ask';
    const plan = this.plans().find((item) => STILL_TO_END.has(item.status));
    if (plan) return plan.id;
    return this.groups().length > 0 ? 'add' : 'free';
  });
  /**
   * The open ask's plan as its ready messages name it: the tier's name from the one source, else its own name.
   */
  private readonly openAskPlan = computed(() => {
    const house = this.house();
    const ask = house ? openAskOf(house.asks) : null;
    return ask ? messagePlan(ask.tier, ask.planName) : null;
  });
  /**
   * What the line says where it shows (CX30 item 6): on the open ask, whether something went wrong once the money
   * was said sent, else questions about the plan, each with its paying or sent message; under a plan still to
   * end, questions about the plan with the membership message; elsewhere the third sentence, with the plans one.
   */
  protected readonly contactSays = computed<ContactSays | null>(() => {
    const place = this.contactPlace();
    if (place === null) return null;
    if (place === 'ask') {
      const plan = this.openAskPlan() ?? '';
      return this.openAsk()?.state === 'MoneySent'
        ? { kind: 'trouble', message: whatsAppMessages.sent(plan) }
        : { kind: 'plan', message: whatsAppMessages.paying(plan) };
    }
    if (place === 'add' || place === 'free') {
      return { kind: 'plans', message: whatsAppMessages.plans() };
    }
    return { kind: 'plan', message: whatsAppMessages.membership() };
  });
  /** The plan the ask sheet confirms, as its ready message names it. */
  private readonly choicePlan = signal('');
  /** The ask sheet's line: questions first, about paying for the plan it confirms. */
  protected readonly askWhatsApp = computed<SheetWhatsApp | null>(() => {
    const contact = this.contact();
    return contact ? { contact, message: whatsAppMessages.paying(this.choicePlan()) } : null;
  });
  /** The "I've paid" sheet's line, about paying for the open ask's plan. */
  protected readonly paidWhatsApp = computed<SheetWhatsApp | null>(() => {
    const contact = this.contact();
    return contact ? { contact, message: whatsAppMessages.paying(this.openAskPlan() ?? '') } : null;
  });

  constructor() {
    void this.read(false);
    // The coach card is read once Max is among the plans to add, never before: no other place here shows it.
    effect(() => {
      if (this.groups().some((group) => group.tier === 'Max')) {
        untracked(() => void this.houseCoach.read());
      }
    });
    let seen: number | null = null;
    effect(() => {
      const asked = this.refresh();
      untracked(() => {
        if (seen !== null && asked !== seen) this.rereadQuietly();
        seen = asked;
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.openSheet?.close();
    });
  }

  /**
   * Reads the house's part again, leaving the rest of the page as it is: on Try again, once a sheet whose refusal
   * said the page is out of date closes, and when the page asks. Either can take away the button that had focus.
   */
  protected async rereadHouse(quiet = false): Promise<void> {
    await this.read(true, quiet);
    this.keepFocus();
  }

  protected openAskSheet(group: HousePlanGroup, option: HouseOption): void {
    this.choice.set({ planName: group.name, option, waitingForPlace: group.placeLine !== null });
    this.choicePlan.set(messagePlan(group.tier, group.name));
    this.show(this.askSheet(), $localize`Ask for ${group.name}:plan:`);
  }

  protected openPaidSheet(ask: OpenAskCard): void {
    // A Max ask with no place open has no "I've paid" to press: the server would refuse it (N9c5a).
    if (ask.waitingForPlace) return;
    this.paying.set(ask);
    this.show(this.paidSheet(), $localize`I’ve paid`);
  }

  /**
   * The ask sheet closed: with the new ask, the card takes the top of the page and focus. Worded from the
   * server's answer, not the option: asking again for the option already asked answers with that ask.
   */
  protected asked(ask: HouseAsk | null, sheet: Closable): void {
    // A read held back while the sheet was open starts as it closes. TB Gym's WhatsApp needs none since CX30:
    // the contact the page holds does not wait for an ask, and moves onto the new one.
    sheet.close();
    if (!ask) return;
    this.putAsk(ask);
    this.askNewsFor = { id: ask.id, state: ask.state, placeOpen: ask.placeOpen };
    this.askNews.set(
      ask.state === 'Asked' && ask.placeOpen === false
        ? $localize`Asked. You’re in line for a place on ${houseTierName('Max')}:tier:; don’t send money until this page says one is open.`
        : $localize`Asked. Send the money by Whish, then tell TB Gym here.`,
    );
    this.focusAskNews();
  }

  /** The "I've paid" sheet closed: with the ask said paid, its card says so and takes focus. */
  protected paid(ask: HouseAsk | null, sheet: Closable): void {
    sheet.close();
    if (!ask) return;
    this.putAsk(ask);
    this.askNewsFor = null;
    this.askNews.set(null);
    this.focusAskNews();
  }

  protected async copy(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.toast.show($localize`Copied the Whish number.`, { tone: 'success' });
    } catch {
      this.toast.show($localize`Couldn’t copy. Select it and copy it yourself.`, { tone: 'error' });
    }
  }

  /** Set by a sheet whose refusal means the page is out of date. */
  protected markStale(): void {
    this.rereadOnClose = 'stale';
  }

  /**
   * The house's plans and asks, read once as the part opens and again when asked. Asks already shown stay until
   * the new read replaces them; only an empty part shows the skeleton. A later read also drops what was said of
   * the last ask once the new read has overtaken it: "send the money" must not stay on an ask whose Max place has
   * gone meanwhile (N9c5a); the card says where it stands now. A quiet read (the page shown again, a notice) that
   * fails changes nothing: what is shown stays, and the next visit or notice reads again.
   */
  private async read(again: boolean, quiet = false): Promise<void> {
    await this.scope.run('house', async (owner) => {
      const failedBefore = this.houseState() === 'error';
      if (this.house() === null && !(quiet && failedBefore)) this.houseState.set('loading');
      const read = await this.readHouse(owner);
      if (quiet && read.state === 'error') {
        if (failedBefore) this.houseState.set('error');
        return;
      }
      this.house.set(read.plans);
      this.houseState.set(read.state);
      if (again && !this.newsStillTrue(read.plans)) {
        this.askNews.set(null);
        this.askNewsFor = null;
      }
    });
  }

  /** Whether the new read's open ask is still the one `askNews` speaks of, as it stood then. */
  private newsStillTrue(plans: HousePlans | null): boolean {
    const said = this.askNewsFor;
    const ask = plans ? openAskOf(plans.asks) : null;
    return (
      said !== null &&
      ask !== null &&
      ask.id === said.id &&
      ask.state === said.state &&
      (ask.placeOpen ?? null) === (said.placeOpen ?? null)
    );
  }

  /** The page asked for a new read: now, or once the sheet open meanwhile has closed, its answer with it. */
  private rereadQuietly(): void {
    if (this.openSheet !== null) {
      this.rereadOnClose ??= 'quiet';
      return;
    }
    void this.rereadHouse(true);
  }

  /** The house's plans and asks, or why there are none: a 404 means this is no trainee of the house. */
  private async readHouse(
    owner: TenantOperation,
  ): Promise<{ state: HouseState; plans: HousePlans | null }> {
    try {
      return { state: 'ready', plans: await owner.wait(firstValueFrom(this.housePlans.plans())) };
    } catch (error) {
      owner.check();
      const absent = error instanceof HttpErrorResponse && error.status === 404;
      return { state: absent ? 'none' : 'error', plans: null };
    }
  }

  private putAsk(ask: HouseAsk): void {
    this.house.update((house) =>
      house ? { ...house, asks: [ask, ...house.asks.filter((item) => item.id !== ask.id)] } : house,
    );
  }

  /** The sheet gave focus back as it closed; once the card is drawn, its status line takes it. */
  private focusAskNews(): void {
    afterNextRender(() => this.askStatus()?.nativeElement.focus(), { injector: this.injector });
  }

  /**
   * A new read of the house's part can take away the button that had focus (the option asked for, "I've
   * paid", Try again): the open ask's status line takes it, else the page's heading, never the document's body.
   */
  private keepFocus(): void {
    // A page left before its read answered has nothing to focus, and no injector to ask.
    if (this.destroyed) return;
    afterNextRender(
      () => {
        const active = document.activeElement;
        if (active && active !== document.body && active.isConnected) return;
        // The status line is hidden while it has nothing to say, and a hidden line takes no focus.
        const status = this.askStatus()?.nativeElement;
        if (status?.textContent?.trim()) status.focus({ preventScroll: true });
        else this.lostFocus.emit();
      },
      { injector: this.injector },
    );
  }

  private show(template: TemplateRef<unknown>, title: string): void {
    this.openSheet?.close();
    this.rereadOnClose = null;
    this.sheetBusy.set(false);
    const sheet = this.sheets.open(template, {
      title,
      closeLabel: $localize`Close`,
      // While a write is on its way, its answer must arrive with the sheet still open.
      canClose: () => !this.sheetBusy(),
    });
    this.openSheet = sheet;
    sheet.closed.subscribe(() => {
      if (this.openSheet === sheet) this.openSheet = null;
      this.sheetBusy.set(false);
      const held = this.rereadOnClose;
      if (held !== null) {
        this.rereadOnClose = null;
        void this.rereadHouse(held === 'quiet');
      }
    });
  }
}
