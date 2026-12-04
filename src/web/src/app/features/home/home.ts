import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { WebsiteAnalytics } from '../../core/website/website-analytics';
import { preloadHomeFaces } from './home-faces';
import { HomeFinale } from './home-finale';
import { HomeHeader, type HeaderTone, type HomeSection } from './home-header';
import { HomeHero } from './home-hero';
import { HomeMotion } from './home-motion';
import { HOME_PLACEHOLDERS } from './home-placeholder';
import { HomeRows } from './home-rows';
import { HomeTalk } from './home-talk';
import { HomeWayBack } from './home-way-back';
import { HomeWeek } from './home-week';
import { HomeWho } from './home-who';

/**
 * The public homepage (UI plan R6.2f): the hero, the week in four stages, six feature rows, the
 * strip for clients, the product facts, who it is for, Talk to us (R6.2g), and the finale. It is
 * rendered at build time (R6.2a), so everything here is in the HTML Google and link previews read;
 * only the motion (`HomeMotion`, on a wide screen), the header's tone and section mark, the
 * website's settings (the WhatsApp link, analytics) and the visit's one count wait for the browser.
 * A visitor's door to TB Gym's own sign-up (the hero's line, the Menu's last item and the facts, the
 * trainee fix plan's CX06b, Q5) is in that HTML whatever sign-up's state, since /train says itself
 * when sign-up is closed, so the page asks nothing of sign-up.
 *
 * The same page opens inside the app at `/about` (notes plan N2), for someone signed in too: there
 * it leads back to Today where it offers signing in, offers no sign-up, keeps its links on its own
 * address, asks search engines not to show that address, and counts nothing.
 */
@Component({
  selector: 'app-home',
  imports: [HomeHeader, HomeHero, HomeWeek, HomeRows, HomeWho, HomeTalk, HomeFinale, HomeWayBack],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  providers: [HomeMotion],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly motion = inject(HomeMotion);
  private readonly analytics = inject(WebsiteAnalytics);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly header = viewChild.required(HomeHeader);
  private readonly hero = viewChild.required(HomeHero);
  private readonly week = viewChild.required(HomeWeek);
  private readonly rows = viewChild.required(HomeRows);
  private readonly who = viewChild.required(HomeWho);
  private readonly auth = inject(AuthStore);
  private readonly kept = inject(KeptOnThisPhone);
  private readonly injector = inject(Injector);

  /**
   * The page's own address: the homepage's, or `/about` inside the app. Every link within the page
   * leads to it, so a section link never leaves the page for Today.
   */
  protected readonly page = `/${inject(ActivatedRoute)
    .snapshot.url.map((part) => part.path)
    .join('/')}`;

  /** A plain fragment would resolve against `<base href="/">`, which is this page at `/` alone. */
  protected readonly skipTo = this.page === '/' ? '#home-content' : `${this.page}#home-content`;

  /** Someone is signed in, which only the address inside the app allows: Today is theirs at `/`. */
  protected readonly signedIn = computed(() => this.auth.user() !== null);

  /** What is under the sticky header right now: the hero, the cream body or the dark ending. */
  protected readonly headerTone = signal<HeaderTone>('dark');

  /** The part of the page the header's links mark: none over the hero and the finale. */
  protected readonly section = signal<HomeSection | null>(null);

  /**
   * True once the app is live in the browser. The numerals' serif face waits for it: they sit
   * below the first screen, so the face is fetched after the headline has painted rather than
   * beside the fonts the first screen needs.
   */
  protected readonly live = signal(false);

  /**
   * The way back (trainee fix plan CX08b, Q8): this phone holds the mark of a sign-in kept by someone who trains with
   * TB Gym, and nobody is signed in, so the bar greets them. Read once the app is live, at the homepage's own address
   * alone: the build cannot see the mark, and a pre-rendered page that finds it learns that the kept sign-in ran out.
   */
  protected readonly wayBack = signal(false);

  constructor() {
    preloadHomeFaces();
    this.destroyRef.onDestroy(() => this.motion.stop());
    // The address inside the app is never for search engines, which show the homepage's own; nginx
    // says so in a header too. The private pre-launch build already says it on every page, in the
    // tag its header writes and keeps, so nothing is added there. At its own address the homepage
    // must carry none.
    if (this.page !== '/' && !inject(HOME_PLACEHOLDERS)) {
      const meta = inject(Meta);
      if (meta.getTag('name="robots"') === null) {
        const added = meta.addTag({ name: 'robots', content: 'noindex' });
        this.destroyRef.onDestroy(() => added?.remove());
      }
    }
    afterNextRender(() => {
      this.live.set(true);
      this.wayBack.set(this.page === '/' && this.kept.marked());
      // One count per opening (notes plan N1), at the homepage's own address alone, so another
      // address for this page counts nothing; publicHomeGuard lets only a visitor in. A section link
      // reuses this page, so a fragment counts nothing more.
      if (this.document.location.pathname === '/') this.analytics.pageview(this.destroyRef);
      this.watchTone();
      void this.motion.start({
        ...this.week().motionTargets(),
        titles: [...this.week().titles(), ...this.rows().titles()],
        page: this.host,
      });
    });
  }

  /** Hide went with the bar: the focus it held moves on to what follows the bar, the header's first link. */
  protected hideWayBack(focused: boolean): void {
    this.wayBack.set(false);
    if (!focused) return;
    afterNextRender(
      () =>
        this.header().host.querySelector<HTMLElement>('a[href]')?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  // The header takes the tone of the section under its bottom edge: clear while the hero still
  // reaches below it, cream over the body, and night from the moment the dark ending (who it's
  // for, Talk to us, the finale, down to the page's end) has risen up to it. Its links mark the
  // part of the page that has reached the reading line, 40 % down the screen (or the header's
  // edge, when that is lower), so a link that jumps to its section marks it at once. Read on
  // scroll, one frame at a time, from a handful of rectangles; nothing else is laid out.
  private watchTone(): void {
    const top = (selector: string) =>
      this.host.querySelector(selector)?.getBoundingClientRect().top ?? Infinity;
    const update = () => {
      const edge = this.header().host.getBoundingClientRect().bottom;
      const hero = this.hero().host.getBoundingClientRect();
      const ending = this.who().band().getBoundingClientRect();
      this.headerTone.set(hero.bottom > edge ? 'dark' : ending.top < edge ? 'night' : 'light');

      const line = Math.max(edge, innerHeight * 0.4);
      this.section.set(
        hero.bottom > line || top('app-home-finale') <= line
          ? null
          : ending.top <= line
            ? 'for-gyms'
            : top('#inside') <= line
              ? 'inside'
              : top('#week') <= line
                ? 'week'
                : null,
      );
    };
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    });
  }
}
