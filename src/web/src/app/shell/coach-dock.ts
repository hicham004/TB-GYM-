import { DOCUMENT, formatNumber, Location, ViewportScroller } from '@angular/common';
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
  LOCALE_ID,
  output,
  signal,
  untracked,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
  RouterLink,
  Scroll,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthStore } from '../core/auth/auth.store';
import { CoachDayStore } from '../core/coach-day/coach-day.store';
import { tenantRoleLabel } from '../core/i18n/role-labels';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import { rowSwitchedOff } from '../core/motion/motion-switch';
import { NotificationStore } from '../core/notifications/notification.store';
import { TenantContext } from '../core/tenancy/tenant-context';
import { TenantStore } from '../core/tenancy/tenant.store';
import { WorkspaceBrandStore } from '../core/theme/workspace-brand.store';
import { ClientTabsBlockSize } from './client-tabs-block-size';
import { CoachDockPlate } from './coach-dock-plate';
import { CoachDrawing, type CoachDrawingKey } from './coach-drawing';
import { TODAY_DESTINATION } from './coach-nav';
import {
  COACH_NAVIGATION,
  type CoachDestination,
  countDisplay,
  destinationState,
  visibleCoachDestinations,
} from './coach-navigation';
import { coachPlateOf } from './coach-plate';
import { initialsOf } from './initials';
import { ThemeSwitch, ThemeSwitchArt } from './theme-switch';

/** Below 1024 px the phone dock stands in for the laptop's sidebar (§5 C0, "The phone"). */
export const PHONE_DOCK_QUERY = '(max-width: 1023.98px)';

/** How long the sheet takes to grow out of the dock and fold back into it (§5 C0, "More"). */
export const SHEET_MOVE_MS = 380;

/** The mark on the history entry More adds while it is open, so the phone's Back folds it. */
export const SHEET_ENTRY = 'tbCoachMore';
/**
 * The router's page number on a history entry, which only its computed resolution writes (app.config.ts). The
 * router's own key, not public API: coach-dock.spec.ts pins it, so an Angular release renaming it fails there.
 */
export const ROUTER_PAGE_ID = 'ɵrouterPageId';

/** How the sheet came to fold: the person's own way, which gives focus back to More, or another. */
export type SheetFold = 'more' | 'handle' | 'page' | 'escape' | 'back' | 'away';

/** The sheet's two lists under its last rows (R9.3b): the person's coaching spaces, or their account. */
export type SheetList = 'spaces' | 'account';

/** The dock's own places, each side of the plate; the rest of the places are More's tiles. */
const ROW_PLACES: readonly CoachDrawingKey[] = ['clients', 'check-ins', 'messages'];

/** A tile of More's sheet: a destination of the navigation, or the notifications' inbox. */
export interface SheetTile {
  readonly key: CoachDrawingKey;
  readonly label: string;
  readonly link: string;
  /** The prefixes it stands for; empty when only its own page selects it. */
  readonly section: readonly string[];
}

/** The notifications' inbox, the top bar's bell, as More's last tile. */
const NOTIFICATIONS_TILE: SheetTile = {
  key: 'notifications',
  label: $localize`:A tile of the coach's More sheet:Notifications`,
  link: '/notifications',
  section: [],
};

/**
 * The coach's phone dock (UI plan R9.3a, §5 C0 "The phone", "More"; the frame
 * docs/design/r9-coach-phone-dock.dc.html). Below 1024 px a floating night dock at the foot of every coach
 * page, shaped like the client's (shell/client-tabs): Clients and Check-ins, the plate, Messages and More.
 * More grows the dock into a sheet of the other places' tiles, a modal sheet: focus moves in and stays, the
 * page behind is inert (App makes it so on `moreOpen`), and it folds back by More, the page behind, the
 * handle, Escape and the phone's Back, focus returning to More. Under the tiles (R9.3b) the sheet holds what the
 * laptop's top bar holds, which a phone no longer draws: the coaching space, with the switch for a person in more
 * than one, and the account (password and security, dark mode, TB Gym's own pages, the platform admin's, sign
 * out); More carries a dot while notifications are unread. Switching and signing out go back to App, which runs
 * them as the top bar's do, asking an open editor first.
 *
 * Presentation only: every page keeps its guard and every API its own access decision. It is a file of its
 * own, outside the first download: App draws it in a deferred block after the page, so it comes last in
 * reading and focus order, as the client's bar does.
 */
@Component({
  selector: 'app-coach-dock',
  imports: [CoachDockPlate, CoachDrawing, RouterLink, ThemeSwitch, ThemeSwitchArt],
  templateUrl: './coach-dock.html',
  styleUrls: ['./coach-dock.scss', './coach-dock-sheet.scss', './coach-dock-account.scss'],
  hostDirectives: [ClientTabsBlockSize],
  host: { '[class.open]': 'open()', '[class.sheet-drawn]': 'drawn()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachDock {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly scroller = inject(ViewportScroller);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  protected readonly tenants = inject(TenantStore);
  protected readonly auth = inject(AuthStore);
  protected readonly spaceBrand = inject(WorkspaceBrandStore);
  private readonly messages = inject(MessageUnreadStore);
  private readonly notifications = inject(NotificationStore);
  private readonly days = inject(CoachDayStore);
  protected readonly today = TODAY_DESTINATION;
  protected readonly moreLabel = $localize`:The coach's phone dock's last place, which opens the other places:More`;

  /** More's sheet opened or folded: App makes the page behind it inert while it is open. */
  readonly moreOpen = output<boolean>();
  /** Another coaching space was chosen in the sheet. App switches to it, as for the top bar's switch. */
  readonly workspaceSelected = output<string>();
  /** Sign out was chosen in the sheet. App signs out, as for the top bar's, asking an open editor first. */
  readonly signOut = output<void>();

  /** The window is narrower than the laptop dock's: the dock is drawn, otherwise nothing is. */
  protected readonly phone = signal(true);
  /** More's sheet is open. */
  protected readonly open = signal(false);
  /** The sheet's tiles are drawn while it is open and while it folds back. */
  protected readonly drawn = signal(false);
  private undrawTimer: ReturnType<typeof setTimeout> | null = null;
  /** The sheet added a history entry that is still there, on this page's address. */
  private pushed = false;
  /**
   * The entry carries the router's page number, one past the page's (CX05b): under the computed resolution
   * (app.config.ts) a page that refuses a navigation the sheet started has the router step back off it.
   */
  private counted = false;
  /**
   * Where the page was when the sheet's entry was left, by Back or by a step back of the dock's own: the
   * router takes that step for a press of the page already open and scrolls to its top, which the page
   * behind a sheet never asked for, so it is put back.
   */
  private keptScroll: [number, number] | null = null;
  /** A navigation started while the sheet was open, which folded it; one that goes nowhere gives focus back to More. */
  private leftFromSheet = false;

  private readonly more = viewChild<ElementRef<HTMLButtonElement>>('more');
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');

  /** Which of the sheet's two lists is open under its row, if either; one at a time. */
  protected readonly list = signal<SheetList | null>(null);
  protected readonly roleOf = tenantRoleLabel;
  /** The switch is offered to a person in more than one coaching space; one alone is named, not offered. */
  protected readonly canSwitch = computed(() => this.tenants.memberships().length > 1);
  protected readonly spaceName = computed(
    () => this.tenants.selectedMembership()?.tenantName ?? '',
  );
  protected readonly displayName = computed(() => {
    const user = this.auth.user();
    return user?.displayName?.trim() || user?.email || '';
  });
  protected readonly initials = computed(() =>
    initialsOf(this.auth.user()?.displayName ?? '', this.auth.user()?.email ?? ''),
  );
  /** A global role, not a workspace one (ADR 0028): presentation only, the API decides. */
  protected readonly platformAdmin = computed(
    () => this.auth.user()?.roles?.includes('PlatformAdmin') === true,
  );

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  private readonly destinations = computed(() =>
    visibleCoachDestinations(
      COACH_NAVIGATION.flatMap((group) => group.destinations),
      this.tenants.isOwner(),
      this.messages.isAvailable(),
    ),
  );
  /** The places before the plate: Clients and Check-ins. */
  protected readonly before = computed(() =>
    this.destinations().filter(
      (destination) => destination.key === 'clients' || destination.key === 'check-ins',
    ),
  );
  /** Messages after the plate, where messaging is open to the reader; More follows it. */
  protected readonly messagesPlace = computed(
    () => this.destinations().find((destination) => destination.key === 'messages') ?? null,
  );
  /** More's tiles: every other place, in the navigation's order, and the notifications' inbox. */
  protected readonly tiles = computed<SheetTile[]>(() => {
    const tiles: SheetTile[] = this.destinations()
      .filter(
        (destination) =>
          destination.key !== 'overview' &&
          !ROW_PLACES.includes(destination.key as CoachDrawingKey),
      )
      .map((destination) => ({
        key: destination.key as CoachDrawingKey,
        label: destination.label,
        link: destination.link,
        section: destination.section,
      }));
    if (this.notifications.isAvailable()) tiles.push(NOTIFICATIONS_TILE);
    return tiles;
  });

  /** The current page is one of More's tiles: More carries the current place's bar while folded. */
  protected readonly moreHoldsThePage = computed(() =>
    this.tiles().some((tile) => this.tileState(tile) !== null),
  );

  /** The coach's plate, from the coach's day: bare until it is known (§5 C0, "The coach's plate"). */
  protected readonly plate = computed(() =>
    coachPlateOf(
      this.days.status(),
      this.days.day(),
      (value) => this.format(value),
      (value) => countDisplay(value, (shown) => this.format(shown)),
    ),
  );

  /** The check-ins waiting for the reader's review, once the day is known; none while it is not. */
  protected readonly checkIns = computed(() =>
    this.days.status() === 'known' ? (this.days.day()?.checkInsToReview ?? 0) : 0,
  );
  protected readonly checkInsText = computed(() => this.format(this.checkIns()));
  protected readonly unread = computed(() =>
    this.messages.isAvailable() ? this.messages.unread() : 0,
  );
  protected readonly unreadText = computed(() => this.format(this.unread()));
  protected readonly unreadNotifications = computed(() => this.notifications.unread());
  protected readonly unreadNotificationsText = computed(() =>
    this.format(this.unreadNotifications()),
  );
  protected readonly unreadNotificationsCount = computed(() =>
    countDisplay(this.unreadNotifications(), (value) => this.format(value)),
  );

  /** More's dot: notifications are unread (§5 C0, "The phone"), their number in More's name. */
  protected readonly moreDot = computed(
    () => this.notifications.isAvailable() && this.unreadNotifications() > 0,
  );

  /** W8's keyframes run on a dot unless this row is switched off. */
  private readonly dotTicks = !rowSwitchedOff(this.document.defaultView, 'W8');
  /** Messages' dot pops as it appears: from none to some after the count's first answer. */
  protected readonly messagesDotPops = signal(false);
  /** Check-ins' dot pops as it appears: from none to some, the day known before and after. */
  protected readonly checkInsDotPops = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    const view = this.document.defaultView;

    // Only below the laptop dock's width; growing past it folds an open sheet, since the dock goes.
    const phone = view?.matchMedia?.(PHONE_DOCK_QUERY);
    if (phone) {
      this.phone.set(phone.matches);
      const onChange = (event: MediaQueryListEvent) => {
        if (!event.matches && this.open()) {
          this.fold('away');
          this.dropEntry();
        }
        this.phone.set(event.matches);
      };
      phone.addEventListener('change', onChange);
      destroyRef.onDestroy(() => phone.removeEventListener('change', onChange));
    }

    // A navigation folds the sheet as it starts, so a page that asks before it is left asks with the page
    // no longer inert. A tile or a place followed from the sheet replaces its history entry. One that went
    // nowhere (the page already open, the entry still marked) or that a page refused (the router has
    // rewritten the entry's state, on the same address) leaves it, and it is dropped once that is known.
    // A redirect or a failure is followed by a navigation of its own, which a step back would race: the
    // entry is left to it.
    const navigation = this.router.events.subscribe((event) => {
      if (event instanceof Scroll) {
        const kept = this.keptScroll;
        this.keptScroll = null;
        // After the router's own scroll to the top, which hears the same event; before the next paint.
        if (kept !== null && event.routerEvent instanceof NavigationSkipped) {
          queueMicrotask(() => this.scroller.scrollToPosition(kept, { behavior: 'instant' }));
        }
      } else if (event instanceof NavigationStart) {
        this.leftFromSheet = this.open();
        this.fold('away');
      } else if (event instanceof NavigationEnd) {
        this.pushed = false;
        this.leftFromSheet = false;
      } else if (
        (event instanceof NavigationSkipped && this.onSheetEntry()) ||
        (event instanceof NavigationCancel &&
          event.code === NavigationCancellationCode.GuardRejected)
      ) {
        const stayed = this.open() || this.leftFromSheet;
        this.leftFromSheet = false;
        this.fold('away');
        if (event instanceof NavigationCancel && this.pushed && this.counted) {
          // The router steps back off the entry itself; a step of the dock's own as well would leave the page.
          this.pushed = false;
          this.keptScroll = this.scroller.getScrollPosition();
        } else {
          this.dropEntry();
        }
        // The person stays on the page (R9.3b): focus goes back to More, as the top bar's menu gives it to
        // its button, rather than to the folded sheet's link, which the page's question or the fold took.
        if (stayed) this.more()?.nativeElement.focus({ preventScroll: true });
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        this.pushed = false;
        this.leftFromSheet = false;
      }
    });
    destroyRef.onDestroy(() => navigation.unsubscribe());

    // Another coaching space, another person or none: nothing opened for the last one stays open. Its
    // entry is left to the navigation that follows, which a step back now would race.
    destroyRef.onDestroy(inject(TenantContext).onChange(() => this.fold('away')));

    // The phone's Back folds the sheet and stays on the page: the entry More added is the one it leaves.
    const popped = this.location.subscribe((event) => {
      if (event.type !== 'popstate' || !this.open()) return;
      this.pushed = false;
      this.keptScroll = this.scroller.getScrollPosition();
      this.fold('back');
    });
    destroyRef.onDestroy(() => popped.unsubscribe());
    // Escape folds it from anywhere: the page behind is inert, so focus is in the dock or nowhere.
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !this.open() || event.defaultPrevented) return;
      event.preventDefault();
      this.fold('escape');
    };
    this.document.addEventListener('keydown', onKeydown);
    destroyRef.onDestroy(() => {
      this.document.removeEventListener('keydown', onKeydown);
      if (this.undrawTimer !== null) clearTimeout(this.undrawTimer);
    });

    // While the sheet is open the page behind keeps its place: the window's room for the pinned dock
    // (styles.scss' scroll padding) is let go, so focus moving through the dock, pinned in view, never
    // scrolls the page to reveal it.
    const root = this.document.documentElement;
    effect(() => {
      if (this.open()) root.style.setProperty('scroll-padding-block-end', '0px');
      else root.style.removeProperty('scroll-padding-block-end');
    });
    destroyRef.onDestroy(() => root.style.removeProperty('scroll-padding-block-end'));

    this.popOnRise(
      () => ({ count: this.unread(), known: this.messages.answered() }),
      this.messagesDotPops,
    );
    this.popOnRise(
      () => ({ count: this.checkIns(), known: this.days.status() === 'known' }),
      this.checkInsDotPops,
    );
  }

  protected state(destination: CoachDestination): 'page' | 'section' | null {
    return destinationState(destination, this.url());
  }

  protected drawingOf(destination: CoachDestination): CoachDrawingKey {
    return destination.key as CoachDrawingKey;
  }

  protected tileState(tile: SheetTile): 'page' | 'section' | null {
    return destinationState(tile, this.url());
  }

  // ---------- More's sheet ----------

  protected toggleMore(): void {
    if (this.open()) this.fold('more');
    else this.openMore();
  }

  private openMore(): void {
    if (this.undrawTimer !== null) {
      clearTimeout(this.undrawTimer);
      this.undrawTimer = null;
    }
    this.drawn.set(true);
    this.open.set(true);
    this.moreOpen.emit(true);
    // One entry of the same address, so the phone's Back folds the sheet and stays on the page; the
    // router's own state is kept on it, and the router is not told: the page stays as it is. Its page
    // number is one past the page's, as the router numbers a new entry, so a page reached from the sheet
    // (which takes the entry's place) and then refusing a Back is moved forward to again (CX05b).
    if (!this.pushed) {
      const state: unknown = this.location.getState();
      const kept: Record<string, unknown> =
        typeof state === 'object' && state !== null ? { ...state } : {};
      const page = kept[ROUTER_PAGE_ID];
      this.counted = typeof page === 'number';
      if (typeof page === 'number') kept[ROUTER_PAGE_ID] = page + 1;
      this.location.go(this.location.path(true), '', { ...kept, [SHEET_ENTRY]: true });
      this.pushed = true;
    }
    // Focus moves into the sheet, to its first tile, once the tiles are drawn.
    afterNextRender(
      {
        write: () => {
          if (this.open())
            this.sheet()
              ?.nativeElement.querySelector<HTMLElement>('a.tile')
              ?.focus({ preventScroll: true });
        },
      },
      { injector: this.injector },
    );
  }

  /**
   * The sheet folds back into the dock. Folded by the person (More, the handle, the page behind, Escape)
   * the entry More added is dropped; by Back it is already gone. Either way focus returns to More. Folded
   * by something else (a navigation, another coaching space, a wider window) focus stays where it is.
   */
  fold(by: SheetFold): void {
    if (!this.open()) return;
    this.open.set(false);
    this.moreOpen.emit(false);
    // The tiles stay while the sheet folds back, and go at once where nothing moves; its lists fold with them.
    if (this.still()) {
      this.undraw();
    } else {
      this.undrawTimer = setTimeout(() => {
        this.undrawTimer = null;
        this.undraw();
      }, SHEET_MOVE_MS);
    }
    if (by === 'away') return;
    if (by !== 'back') this.dropEntry();
    // The page behind stays where it was scrolled: the dock is pinned, so More is in view.
    this.more()?.nativeElement.focus({ preventScroll: true });
  }

  private undraw(): void {
    this.drawn.set(false);
    this.list.set(null);
  }

  // ---------- the coaching space and the account (R9.3b) ----------

  /**
   * One of the sheet's lists opens under its row, folding the other, or folds again. Opened, it is brought into
   * the sheet's view with its row kept above it: the sheet scrolls, never the page behind it.
   */
  protected toggleList(list: SheetList): void {
    const opening = this.list() !== list;
    this.list.set(opening ? list : null);
    if (!opening) return;
    afterNextRender(
      {
        mixedReadWrite: () => {
          const body = this.sheet()?.nativeElement.querySelector<HTMLElement>('.sheet-body');
          const shown = body?.querySelector<HTMLElement>(`#coach-more-${list}`);
          const toggle = body?.querySelector<HTMLElement>(`[aria-controls="coach-more-${list}"]`);
          if (!body || !shown || !toggle) return;
          const room = body.getBoundingClientRect();
          const foot = parseFloat(getComputedStyle(body).paddingBlockEnd) || 0;
          const below = shown.getBoundingClientRect().bottom - (room.bottom - foot);
          const above = toggle.getBoundingClientRect().top - room.top - 8;
          if (below > 0 && above > 0) body.scrollTop += Math.min(below, above);
        },
      },
      { injector: this.injector },
    );
  }

  /** Another space is handed to App, which asks an open editor first; the tenant change then folds the sheet. */
  protected chooseWorkspace(tenantId: string, toggle: HTMLElement): void {
    if (tenantId !== this.tenants.selectedTenantId()) {
      this.workspaceSelected.emit(tenantId);
      return;
    }
    // The space already open: its list folds, and focus goes back to its row.
    this.list.set(null);
    toggle.focus({ preventScroll: true });
  }

  /**
   * App signs out as the top bar does: an open editor is asked first, the sheet staying open behind the question,
   * so "Stay" leaves the person where they were. The session's end folds it.
   */
  protected requestSignOut(): void {
    this.signOut.emit();
  }

  /** The history entry More added, while it is still the current one: the same address, so the page stays. */
  private dropEntry(): void {
    if (this.open() || !this.pushed) return;
    this.pushed = false;
    this.keptScroll = this.scroller.getScrollPosition();
    this.location.back();
  }

  /** The person asked for less motion, or the app's switch is on: the sheet moves at once. */
  private still(): boolean {
    const view = this.document.defaultView;
    return (
      view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true ||
      this.document.documentElement.getAttribute('data-tb-motion') === 'off'
    );
  }

  private onSheetEntry(): boolean {
    const state: unknown = this.location.getState();
    return typeof state === 'object' && state !== null && SHEET_ENTRY in state;
  }

  // ---------- the dots ----------

  /** A dot pops (W8) when its count goes from none to some after its first answer, never as it is drawn. */
  private popOnRise(
    now: () => { count: number; known: boolean },
    pops: WritableSignal<boolean>,
  ): void {
    let before: { count: number; known: boolean } | null = null;
    effect(() => {
      const current = now();
      const last = before;
      before = current;
      untracked(() =>
        pops.set(
          this.dotTicks &&
            last !== null &&
            last.known &&
            current.known &&
            last.count === 0 &&
            current.count > 0,
        ),
      );
    });
  }

  private format(value: number): string {
    return formatNumber(value, this.locale, '1.0-0');
  }
}
