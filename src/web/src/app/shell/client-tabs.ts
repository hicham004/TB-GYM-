import { DOCUMENT, formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  EnvironmentInjector,
  inject,
  InjectionToken,
  linkedSignal,
  LOCALE_ID,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { ClientAccessStore } from '../core/access/client-access.store';
import { AuthStore } from '../core/auth/auth.store';
import { KeptOnThisPhone, SETS_WAITING } from '../core/auth/kept-on-this-phone';
import { ClientDayStore, ClientDayStatus, KeptDay } from '../core/client-day/client-day.store';
import { ClientCoachStore } from '../core/client-self/client-coach.store';
import { ClientSelfStore, voiceOf } from '../core/client-self/client-self.store';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import { rowSwitchedOff } from '../core/motion/motion-switch';
import { TenantStore } from '../core/tenancy/tenant.store';
import { startsFullScreen } from '../core/theme/redesigned-route';
import { DRAWN_TOGETHER_PATIENCE_MS, drawnTogether } from '../ui/drawn-together';
import { CLIENT_TABS, ClientTab, clientTabState, visibleClientTabs } from './client-navigation';
import { ClientTabsBlockSize } from './client-tabs-block-size';
import { initialsOf } from './initials';
import {
  dinnerDay,
  type PlateArrival,
  plateForm,
  plateOf,
  type PlateRestLeft,
  type PlateView,
  RIM_WORDS,
  TodayPlate,
} from './today-plate';

/**
 * Loads the queue of sets waiting to be sent and starts it (the trainee fix plan's CX34b2, the lead's call L399): its
 * file is fetched only then, never with the bar. A test provides a counter in its place.
 */
export const START_SETS_WAITING = new InjectionToken<() => Promise<void>>('START_SETS_WAITING', {
  providedIn: 'root',
  factory: () => {
    const injector = inject(EnvironmentInjector);
    return () =>
      import('../features/training/sets-waiting').then(({ SetsWaiting }) =>
        injector.get(SetsWaiting).start(),
      );
  },
});

/** How long the dock's hidden "Rest is over" stays, as the card's does in the player (R7.3). */
const REST_OVER_SAID_MS = 6_000;
/** Past a second's edge, so a tick never lands a hair early and draws the same second twice. */
const TICK_SLACK_MS = 15;

/**
 * The Messages place (UI plan R7.1c, §5 M0 "The coach's place"): the coach where the client has one
 * to write to, a disc and a line while that is being read, and the Messages drawing otherwise.
 */
export type CoachLook =
  | {
      readonly kind: 'coach';
      readonly whole: string;
      readonly first: string;
      readonly initials: string;
    }
  | { readonly kind: 'holding' }
  | { readonly kind: 'plain' };

const PLAIN: CoachLook = { kind: 'plain' };
const HOLDING: CoachLook = { kind: 'holding' };

/** The coach as the place shows them: initials over the first word of the name as typed. */
export function coachLookOf(name: string): CoachLook {
  const whole = name.trim().replace(/\s+/g, ' ');
  if (whole === '') return PLAIN;
  return { kind: 'coach', whole, first: whole.split(' ')[0], initials: initialsOf(whole) };
}

/** Today's place, which the dock draws as the plate in its middle (UI plan R7.2b). */
const TODAY_TAB = CLIENT_TABS.find((tab) => tab.key === 'today')!;

/**
 * The places before the plate and after it (§5 M0, "The plate"): four are two and two, three are one
 * and two, two are one and one, and one place sits after the plate; five are two and three, with the
 * plate drawn flat. Right to left, "before" is the right: the layout follows the page's direction.
 */
export function dockSides(places: readonly ClientTab[]): [ClientTab[], ClientTab[]] {
  const before = Math.floor(places.length / 2);
  return [places.slice(0, before), places.slice(before)];
}

/**
 * The build's eleven rim words fit the plate's rim, or it is drawn flat for every look (§5 M0): START, TODAY, CONTINUE,
 * since the trainee fix plan's CX14c the seven days the next session's look names, and since CX18 the dinner face's SAHTEIN.
 */
export const RIM_WORDS_FIT = plateForm(Object.values(RIM_WORDS)) === 'round';

/**
 * The client's bar, a floating dock (UI plan R7.1b, §5 M0): Training, Programs, Nutrition or Food, Progress
 * and Messages either side of Today, which is the plate in its middle (R7.2b). A feature outside the client's
 * plan has no place; a paused or ended one keeps it, and its page says why. Programs is not a feature: it
 * shows only to a trainee of TB Gym's own space whom Max does not coach (the trainee fix plan's CX16b),
 * whatever the plan says. Food is not one either: every trainee of TB Gym's own space, Max's included, has it
 * in place of Nutrition (CX17b1). Presentation only: every page keeps its guard and every API its own access
 * decision. It is a file of its own, outside the first download (plan R7.1a): App draws it in a deferred
 * block, and nothing that starts with the app may import it. It starts the queue of sets waiting to be sent on any
 * page when the phone keeps some for the account (CX34b2).
 */
@Component({
  selector: 'app-client-tabs',
  imports: [RouterLink, TodayPlate],
  templateUrl: './client-tabs.html',
  styleUrl: './client-tabs.scss',
  hostDirectives: [ClientTabsBlockSize],
  host: { '[class.plate-flat]': 'flat()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientTabs {
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly access = inject(ClientAccessStore);
  private readonly messages = inject(MessageUnreadStore);
  private readonly selves = inject(ClientSelfStore);
  private readonly coaches = inject(ClientCoachStore);
  private readonly days = inject(ClientDayStore);
  private readonly auth = inject(AuthStore);
  private readonly tenants = inject(TenantStore);
  private readonly kept = inject(KeptOnThisPhone);
  private readonly startSetsWaiting = inject(START_SETS_WAITING);
  /** The account signed in, whose sets this phone may keep (CX34b2). */
  private readonly account = computed(() => this.auth.user()?.id ?? null);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  /**
   * The address once a navigation has ended. On a cold start the router reads `/` until the first one
   * has, and after a sign-in the dock is drawn while the address is still the sign-in page's, so while a
   * navigation is under way the day's store is told nothing until it ends (§5 M0, "The day's store").
   */
  private readonly settled = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((): string | null => this.router.url),
    ),
    {
      initialValue:
        this.router.navigated && untracked(this.router.currentNavigation) === null
          ? this.router.url
          : null,
    },
  );
  /** This dock is drawn as the workout player closes: the day is read once more off Today. */
  private afterPlayer = this.cameBackFromPlayer();
  /** The same, kept for the plate's arrival once the store has been told (R7.2c). */
  private readonly drawnAfterPlayer = this.afterPlayer;
  private readonly answersAtStart = untracked(this.days.answers);
  /**
   * Drawn as the player closes, the plate is bare until the day's next answer (§5 M0, "Motion"): on
   * Today the frame the card is drawn, elsewhere when the store's read lands.
   */
  private readonly returning = computed(
    () => this.drawnAfterPlayer && this.days.answers() === this.answersAtStart,
  );

  /** One of the build's rim words does not fit: the plate is drawn flat for every look. */
  private readonly plateFlat = !RIM_WORDS_FIT;
  /**
   * The plate drawn flat for every look: a rim word does not fit, or five places stand beside it (a trainee
   * whose plan holds Messages too, CX16b), since a side of three never fits half the dock.
   */
  protected readonly flat = computed(
    () => this.plateFlat || this.sides().some((side) => side.length > 2),
  );
  /** Known only once a navigation has ended: before it the plate marks no page. */
  private readonly todayIsThePage = computed(() => {
    const url = this.settled();
    return url !== null && clientTabState(url, TODAY_TAB) === 'page';
  });
  /** The day the plate draws: known, and, after the player, answered again. */
  private readonly shownDay = computed(() =>
    !this.returning() && this.days.status() === 'known' ? this.days.day() : null,
  );
  /**
   * The day the plate's look is drawn from: the shown day, and, since CX18, a dinner face's day kept while the store
   * reads the day again after a write in this space (`changed()`: a program started, a workout removed), so the look
   * that replaces the face turns back rather than the face fading to the bare plate first. Never once the read has
   * failed, nor across a space change or a sign-out, where the store forgets the face it drew.
   */
  private readonly drawnDay = linkedSignal<
    { day: KeptDay | null; status: ClientDayStatus },
    KeptDay | null
  >({
    source: () => ({ day: this.shownDay(), status: this.days.status() }),
    computation: ({ day, status }, previous) => {
      if (day !== null) return day;
      const before = previous?.value ?? null;
      return before !== null &&
        (status === 'idle' || status === 'loading') &&
        dinnerDay(before) &&
        this.days.faceDrawn(before.localDate)
        ? before
        : null;
    },
  });
  /**
   * The dock's own tick for a rest (UI plan R7.3, §5 M0 "The rest on the plate"): it counts down from the
   * end time the rest's clock gave the day's store, so neither the dock nor the store imports the clock.
   */
  private readonly restTick = signal(0);
  /** Whole seconds left of the rest, rounded up as the card's are; 0 when none counts. */
  private readonly restLeft = computed(() => {
    this.restTick();
    const rest = this.days.rest();
    return rest === null ? 0 : Math.max(0, Math.ceil((rest.endsAt - Date.now()) / 1000));
  });
  private readonly restRunning = computed(() => this.restLeft() > 0);
  /** The rest's seconds left of its length, for the plate's ring and time while it counts. */
  protected readonly plateRest = computed<PlateRestLeft | null>(() => {
    const rest = this.days.rest();
    const left = this.restLeft();
    return rest === null || left === 0 ? null : { left, total: rest.total };
  });
  /** "Rest is over", for a screen reader, when a rest this dock saw counting runs out; never in the player. */
  protected readonly restSaid = signal('');
  /** The end time of the rest this dock saw counting: one it never saw count is not said. */
  private restSeen: number | null = null;
  private restSaidTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The plate's look, name and address, from the day's store, on Today or off it (§5 M0, "Its looks"); a
   * rest still counting comes first (R7.3), and at zero the begun workout's look is back. The dinner face (CX18) is
   * for a reader whose dock holds Food: a day that would be the face's stays bare until the places are drawn, so on a
   * cold start the face turns over the bare plate, never over a look shown while Food was not yet known.
   */
  protected readonly plate = computed(() => {
    const rest = this.restRunning() ? this.days.rest() : null;
    const day = this.drawnDay();
    const held = rest === null && !this.placesDrawn() && dinnerDay(day);
    return plateOf(held ? null : day, this.todayIsThePage(), rest, this.locale, this.foodPlace());
  });
  /**
   * How the look arrives (§5 M0, "Motion"): in the frame it is first known again after the player, and, since CX18, the
   * dinner face's turn in any frame; null otherwise. The player's word that this workout finished is taken by that
   * look, whatever it is: the tick turns once, never after the first of two sessions.
   */
  protected readonly arrival = linkedSignal<
    { returning: boolean; view: PlateView },
    PlateArrival | null
  >({
    source: () => ({ returning: this.returning(), view: this.plate() }),
    computation: (source, previous) => {
      if (previous?.source.returning === true && !source.returning) {
        const after = this.arrivalOf(source.view);
        if (after !== null) return after;
      }
      return this.turnOf(previous?.source.view ?? null, source.view);
    },
  });

  /** The plan's read has begun: the space is known, and the dock reads the profile for it. */
  private readonly started = computed(() => this.access.status() !== 'idle');
  /** A navigation has ended since the dock was drawn, or had before it: the page is drawn. */
  private readonly navigated = computed(() => this.settled() !== null);
  /**
   * Who reads the dock has answered (CX16b): the profile is known, its read failed, or a profile is kept
   * while a page reads it again.
   */
  private readonly selfAnswered = computed(() => {
    const status = this.selves.status();
    return status === 'loaded' || status === 'failed' || this.selves.profile() !== null;
  });
  /**
   * Who reads the dock, from the profile kept (CX16b, CX17b1): a trainee of TB Gym's own space gets Programs, and
   * Food in place of Nutrition, Max's trainee Food alone. Never the store's `voice()`, which reads unknown while a
   * page reads the profile again, so a page's refresh never takes a place away. An answer that differs (Max booked,
   * a failed read) changes the places once.
   */
  private readonly voice = computed(() => voiceOf(this.selves.profile()));

  /**
   * The places arrive together (§5 M0, "How it arrives"): once the plan and the profile have answered,
   * a failed read counting as an answer (a failed plan shows all the plan's places, a failed profile no
   * Programs and Nutrition by the plan), or once 1.5 s have passed with either still out, so nothing is hidden on a guess. Once drawn they change only when a later answer differs, never while the plan or the
   * profile is read again; on a change of coaching space they go with the old space, and the new
   * space's are held the same way. The plate is drawn from the start, bare until the day is known.
   */
  private readonly placesDrawn = drawnTogether(
    () => this.started(),
    () =>
      (this.access.status() === 'loaded' || this.access.status() === 'failed') &&
      this.selfAnswered(),
  );
  protected readonly places = computed(() =>
    this.placesDrawn()
      ? visibleClientTabs((feature) => this.access.notInPlan(feature), this.voice())
      : [],
  );
  /** The dock holds the Food place (CX17b1), Free, Pro and Max alike: the plate may draw the dinner face (CX18). */
  private readonly foodPlace = computed(() => this.places().some((tab) => tab.key === 'food'));
  /** The places either side of the plate, each a list of its own: Today is the plate. */
  protected readonly sides = computed(() =>
    dockSides(this.places().filter((tab) => tab.key !== 'today')),
  );

  protected readonly unread = computed(() =>
    this.messages.isAvailable() ? this.messages.unread() : 0,
  );
  protected readonly unreadText = computed(() => formatNumber(this.unread(), this.locale, '1.0-0'));

  /** W8's keyframes run on the dot unless this row is switched off. */
  private readonly dotTicks = !rowSwitchedOff(inject(DOCUMENT).defaultView, 'W8');
  /** The count as this dock last saw it, and whether its read had answered by then. */
  private lastCount: { count: number; answered: boolean } | null = null;
  /**
   * Whether the dot pops as it appears (§5 M0, "Unread"): only when the count goes from none to some
   * after its first answer, while the dock is on screen. Drawn with the dock, or by the count's first
   * answer, it is still.
   */
  protected readonly dotPops = signal(false);

  /** Messaging is open to the client: a paused, ended, unpaid or blocked plan keeps plain Messages. */
  private readonly messagingOpen = computed(
    () => this.access.decision('Messaging')?.isAllowed === true,
  );
  private readonly messagesShown = computed(() =>
    this.places().some((tab) => tab.key === 'messages'),
  );
  /** 1.5 s have passed with the coach still out: the place is drawn plain, and a late answer still changes it once. */
  private readonly coachWaited = signal(false);

  /**
   * The Messages place (§5 M0, "The coach's place"). The coach only where the client has one to write
   * to: Messaging open and the coach's read naming one. Plain Messages for a trainee who trains on
   * their own, a 404 (waiting for a coach) or a 403, a failed read, or after the wait; while the coach
   * is read, a disc and a line keep the place's shape. The name is only ever this read's.
   */
  protected readonly coachLook = computed<CoachLook>(() => {
    if (!this.messagingOpen()) return PLAIN;
    const self = this.selves.status();
    if (self === 'failed') return PLAIN;
    const profile = this.selves.profile();
    if (self === 'loaded' && profile?.selfDirected === true && profile.coachedByTheHouse !== true) {
      return PLAIN;
    }
    const coach = this.coaches.coach();
    const status = this.coaches.status();
    if (status === 'named' && coach !== null) return coachLookOf(coach.name);
    if (status === 'named' || status === 'none' || status === 'failed') return PLAIN;
    return this.coachWaited() ? PLAIN : HOLDING;
  });

  /** The coach's place is named for where it leads and whom: "Messages with Lea Khoury", then the unread words. */
  protected readonly coachName = computed(() => {
    const look = this.coachLook();
    if (look.kind !== 'coach') return null;
    const name = $localize`:The client dock's Messages place, named after the coach:Messages with ${look.whole}:coach:`;
    const unread = this.unread();
    if (unread === 0) return name;
    return unread === 1
      ? `${name}${$localize`:Unread words after a place's name:, 1 unread message`}`
      : `${name}${$localize`:Unread words after a place's name:, ${this.unreadText()}:count: unread messages`}`;
  });

  constructor() {
    // Sets kept on this phone are sent from whatever page opens (CX34b2, L399): once the session is known, and again in
    // each space chosen, the bar reads one storage name, parsing nothing, and only when it holds something loads the
    // queue's file and starts it. With nothing kept nothing loads.
    effect(() => {
      const account = this.account();
      this.tenants.selectedTenantId();
      untracked(() => {
        if (account === null || this.kept.read(account, SETS_WAITING) === null) return;
        this.startSetsWaiting().catch(() => undefined);
      });
    });
    // The dock's tick while a rest counts (R7.3): just past each second's edge of the time left, and at
    // once when the app is shown again, since a hidden page's timers sleep.
    effect((onCleanup) => {
      this.restTick();
      const rest = this.days.rest();
      if (rest === null) return;
      const left = rest.endsAt - Date.now();
      if (left <= 0) return;
      const timer = setTimeout(
        () => this.restTick.update((tick) => tick + 1),
        (left % 1000 || 1000) + TICK_SLACK_MS,
      );
      onCleanup(() => clearTimeout(timer));
    });
    const document = inject(DOCUMENT);
    const shown = () => {
      if (document.visibilityState === 'visible') this.restTick.update((tick) => tick + 1);
    };
    document.addEventListener('visibilitychange', shown);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', shown);
      if (this.restSaidTimer !== null) clearTimeout(this.restSaidTimer);
    });
    // "Rest is over" is said here once, for a rest this dock saw counting that ran out: the clock keeps
    // the rest in the store through its six seconds, so a stop (null before zero) says nothing, and a
    // dock drawn after the end (the client left the player inside the six seconds) never saw it count.
    effect(() => {
      const rest = this.days.rest();
      const left = this.restLeft();
      untracked(() => {
        if (rest === null) {
          this.restSeen = null;
          return;
        }
        if (left > 0) {
          this.restSeen = rest.endsAt;
          return;
        }
        if (this.restSeen !== rest.endsAt) return;
        this.restSeen = null;
        this.restSaid.set(
          $localize`:The client dock's hidden line when a rest between sets ends:Rest is over.`,
        );
        if (this.restSaidTimer !== null) clearTimeout(this.restSaidTimer);
        this.restSaidTimer = setTimeout(() => {
          this.restSaidTimer = null;
          this.restSaid.set('');
        }, REST_OVER_SAID_MS);
      });
    });
    // The plate's count of the workout's sets, kept in the store for the arc's next arrival (R7.2c):
    // the arrival is decided first, so it grows from the count drawn before, never the one it draws.
    effect(() => {
      this.arrival();
      const view = this.plate();
      const day = this.shownDay();
      if (day === null || day.sessionId === null) return;
      if (view.look !== 'start' && view.look !== 'continue' && view.look !== 'today') return;
      const sessionId = day.sessionId;
      untracked(() =>
        this.days.drew({ localDate: day.localDate, sessionId, logged: view.arc?.logged ?? 0 }),
      );
    });
    // The dock tells the day's store whether Today is the page, once a navigation has ended: on Today
    // the page hands its day over, and elsewhere the store reads it when none is kept (R7.2b).
    effect(() => {
      const url = this.settled();
      if (url === null) return;
      const today = clientTabState(url, TODAY_TAB) === 'page';
      untracked(() => {
        this.days.visit(today, this.afterPlayer);
        this.afterPlayer = false;
      });
    });
    // The dock reads who reads it for the Programs place (CX16b): the kept answer or the read in flight,
    // never a new one, so a page's read and the dock's are one. It waits for the first navigation to end,
    // so the page arriving, which reads the profile again as it is drawn, asks first and the dock shares
    // its read instead of answering before it. Again in a new space.
    effect(() => {
      if (!this.started() || !this.navigated()) return;
      untracked(() => void this.selves.read().catch(() => undefined));
    });
    // The place asks last, and only when two things are known: Messaging is open, and the profile,
    // the kept answer or the read in flight, is not a trainee who trains on their own (CLI-026).
    effect((onCleanup) => {
      if (!this.placesDrawn() || !this.messagesShown() || !this.messagingOpen()) return;
      this.coachWaited.set(false);
      const timer = setTimeout(() => this.coachWaited.set(true), DRAWN_TOGETHER_PATIENCE_MS);
      onCleanup(() => clearTimeout(timer));
      untracked(() => {
        void this.selves
          .read()
          .then((self) => {
            if (self === null) return undefined;
            if (self.selfDirected === true && self.coachedByTheHouse !== true) return undefined;
            return this.coaches.read();
          })
          .catch(() => undefined);
      });
    });
    effect(() => {
      const now = { count: this.unread(), answered: this.messages.answered() };
      const before = this.lastCount;
      this.lastCount = now;
      this.dotPops.set(
        this.dotTicks &&
          before !== null &&
          before.answered &&
          now.answered &&
          before.count === 0 &&
          now.count > 0,
      );
    });
  }

  protected state(tab: ClientTab): 'page' | 'section' | null {
    return clientTabState(this.url(), tab);
  }

  /**
   * The look's arrival after the player: the tick turns when the player said this workout finished, and the
   * week's ring closes when that workout finished the week (CX14c); CONTINUE's arc grows from the count the
   * plate last drew of the same workout; anything else is drawn still. The finished word is taken here, by
   * whatever look comes first.
   */
  private arrivalOf(view: PlateView): PlateArrival | null {
    const day = this.shownDay();
    const finished = this.days.takeFinished(day?.localDate ?? null);
    if (day === null) return null;
    if (view.look === 'done') return finished ? { move: 'finish' } : null;
    if (view.look === 'week') return finished ? { move: 'close' } : null;
    if (view.look !== 'continue' || view.arc === null) return null;
    const drawn = this.days.lastDrawn();
    return drawn !== null &&
      drawn.localDate === day.localDate &&
      drawn.sessionId === day.sessionId &&
      drawn.logged < view.arc.logged
      ? { move: 'sweep', from: drawn.logged }
      : null;
  }

  /**
   * The dinner face's turn (the trainee fix plan's CX18, the lead's call L139): over, the first time the face is drawn
   * in this app load on its house day (over the bare plate on a cold start, or over another look when the day changes
   * with the app open); back, when another look replaces a face drawn before it (the next morning's START). A move
   * between pages swaps SAHTEIN and TODAY on the same face, which only fades; the bare plate is not turned to.
   */
  private turnOf(before: PlateView | null, view: PlateView): PlateArrival | null {
    if (view.look === 'dinner') {
      const day = this.shownDay();
      return day !== null && this.days.firstFace(day.localDate) ? { move: 'over' } : null;
    }
    return before?.look === 'dinner' && view.look !== 'bare' ? { move: 'back' } : null;
  }

  /**
   * The navigation that drew this dock came from a page that draws none: the workout player, or the first
   * run (CX13c), whose end may have followed a starter, so the day is read again either way.
   */
  private cameBackFromPlayer(): boolean {
    const previous = untracked(this.router.lastSuccessfulNavigation)?.previousNavigation;
    if (!previous) return false;
    return startsFullScreen(this.router.serializeUrl(previous.finalUrl ?? previous.extractedUrl));
  }
}
