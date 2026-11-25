import { DOCUMENT, formatNumber } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  LOCALE_ID,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { CoachDayStore } from '../core/coach-day/coach-day.store';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import { rowSwitchedOff } from '../core/motion/motion-switch';
import { TenantStore } from '../core/tenancy/tenant.store';
import { CoachPlate, coachPlateOf } from './coach-plate';
import {
  COACH_NAVIGATION,
  CoachDestination,
  countDisplay,
  destinationState,
} from './coach-navigation';

/** Today, which the dock draws as the coach's plate rather than as a row (UI plan R9.2b). */
export const TODAY_DESTINATION = COACH_NAVIGATION.flatMap((group) => group.destinations).find(
  (destination) => destination.key === 'overview',
)!;

/** The current mark's height (UI plan §5 C0, "The current mark"): it is centred on its row. */
export const MARK_BLOCK_SIZE = 22;

/** The space between a folded row's end and its tag (the frame's 16 px). */
export const TAG_GAP = 16;

/** A folded place's name, shown in a tag beside its row (§5 C0, "Folding"). */
interface PlaceTag {
  readonly destination: CoachDestination;
  readonly row: HTMLElement;
  /** Shown for the pointer over the row, or for the keyboard's focus on it. */
  readonly by: 'pointer' | 'focus';
  /** The row's centre from the window's top, and the tag's start from the window's inline start. */
  readonly top: number;
  readonly start: number;
}

/**
 * The grouped coach destinations (Navigation/Sidebar item 121:165), rendered once in the desktop
 * dock and once inside the narrow-width navigation dialog. Selection follows the router: a
 * destination whose own page is open is `aria-current="page"`; one whose section is open but on a
 * different page, such as Training while Exercises is open, is `aria-current="true"`. Either way
 * the current mark stands beside its row. In the folded dock (R9.1c) a row shows its name, and its
 * count, in a tag beside it while the pointer is on it or the keyboard's focus is. Since R9.2b Today
 * is the coach's plate at the top of the list, and Check-ins carries the check-ins waiting for review,
 * both from the coach's day (`CoachDayStore`, which the shell asks).
 */
@Component({
  selector: 'app-coach-nav',
  imports: [CoachPlate, RouterLink],
  templateUrl: './coach-nav.html',
  styleUrl: './coach-nav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachNav {
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  protected readonly messages = inject(MessageUnreadStore);
  private readonly days = inject(CoachDayStore);
  protected readonly today = TODAY_DESTINATION;

  /** A destination was followed; the navigation dialog closes on it. */
  readonly navigated = output<void>();
  /** The dock is folded into its rail: drawings only, counts as dots, names in tags. */
  readonly folded = input(false);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly groups = computed(() => {
    const owner = this.tenants.isOwner();
    const messaging = this.messages.isAvailable();
    return COACH_NAVIGATION.map((group) => ({
      label: group.label,
      destinations: group.destinations
        // Today is the plate, above the groups.
        .filter((destination) => destination.key !== 'overview')
        .filter((destination) => !destination.messaging || messaging)
        .filter((destination) => owner || !destination.ownerOnly)
        .map((destination) =>
          owner
            ? destination
            : {
                ...destination,
                link: destination.coachLink ?? destination.link,
                section: destination.coachSection ?? destination.section,
              },
        ),
    })).filter((group) => group.destinations.length > 0);
  });

  protected readonly unread = computed(() => this.messages.unread());
  protected readonly unreadText = computed(() =>
    formatNumber(this.messages.unread(), this.locale, '1.0-0'),
  );
  protected readonly unreadCount = computed(() =>
    countDisplay(this.messages.unread(), (value) => formatNumber(value, this.locale, '1.0-0')),
  );
  /** The pill ticks when its number changes (motion plan W8), unless this row is switched off. */
  protected readonly pillTicks = !rowSwitchedOff(inject(DOCUMENT).defaultView, 'W8');

  /** The coach's plate, from the coach's day: bare until it is known (§5 C0, "The coach's plate"). */
  protected readonly plate = computed(() =>
    coachPlateOf(
      this.days.status(),
      this.days.day(),
      (value) => formatNumber(value, this.locale, '1.0-0'),
      (value) => countDisplay(value, (shown) => formatNumber(shown, this.locale, '1.0-0')),
    ),
  );
  /** The check-ins waiting for the reader's review, once the day is known; none while it is not. */
  protected readonly checkIns = computed(() =>
    this.days.status() === 'known' ? (this.days.day()?.checkInsToReview ?? 0) : 0,
  );
  protected readonly checkInsText = computed(() =>
    formatNumber(this.checkIns(), this.locale, '1.0-0'),
  );
  protected readonly checkInsCount = computed(() =>
    countDisplay(this.checkIns(), (value) => formatNumber(value, this.locale, '1.0-0')),
  );

  private readonly nav = viewChild.required<ElementRef<HTMLElement>>('nav');
  /** Counts the list's size changes (a taller window, larger text), so the mark follows its row. */
  private readonly resized = signal(0);
  /**
   * Where the current mark stands, from the list's top, or null where no row is current or the rows
   * are not laid out (the dock hidden on a phone). It is drawn afresh after null, so it appears in
   * place, and slides only from one row to another.
   */
  protected readonly markAt = signal<number | null>(null);

  /** The tag shown beside a folded row, or null; forgotten whenever the dock folds or opens. */
  protected readonly tag = linkedSignal<boolean, PlaceTag | null>({
    source: this.folded,
    computation: () => null,
  });

  private readonly document = inject(DOCUMENT);

  constructor() {
    // Read after the navigation's render, so the row marked current is the one measured.
    afterRenderEffect({
      earlyRead: () => {
        this.url();
        this.groups();
        this.resized();
        return markOffset(this.nav().nativeElement);
      },
      write: (offset) => this.markAt.set(offset()),
    });

    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.resized.update((count) => count + 1));
      observer.observe(this.nav().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });

    // A tag follows its row when the rail scrolls, goes when the window changes size, and Escape
    // dismisses it where it stands (WCAG 1.4.13). Plain listeners, which act only while a tag shows.
    const view = this.document.defaultView;
    const onScroll = () => {
      const shown = this.tag();
      if (shown !== null) this.showTag(shown.destination, shown.row, shown.by);
    };
    const onResize = () => this.tag.set(null);
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && this.tag() !== null) this.tag.set(null);
    };
    this.document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    view?.addEventListener('resize', onResize);
    this.document.addEventListener('keydown', onKeydown);
    destroyRef.onDestroy(() => {
      this.document.removeEventListener('scroll', onScroll, { capture: true });
      view?.removeEventListener('resize', onResize);
      this.document.removeEventListener('keydown', onKeydown);
    });
  }

  protected state(destination: CoachDestination): 'page' | 'section' | null {
    return destinationState(destination, this.url());
  }

  // ---------- the folded rail's tags ----------

  protected pointerEntered(destination: CoachDestination, event: MouseEvent): void {
    this.showTag(destination, linkOf(event.currentTarget), 'pointer');
  }

  /**
   * The pointer left a row or its tag. Onto the other of the two, the tag stays (the tag can be
   * hovered); anywhere else it goes, or stands for the row the keyboard is on.
   */
  protected pointerLeft(event: MouseEvent): void {
    const shown = this.tag();
    if (shown === null || shown.by !== 'pointer') return;
    const next = event.relatedTarget as Node | null;
    const tag = this.nav().nativeElement.querySelector('.tag');
    if (next !== null && (shown.row.contains(next) || tag?.contains(next))) return;
    // The fold button stands on the dock's edge, between a row level with it and the row's tag: crossing it
    // keeps the tag, which goes when the pointer leaves the button for anywhere but the row or the tag.
    const fold = next instanceof Element ? next.closest<HTMLElement>('button.fold') : null;
    if (fold !== null) {
      fold.addEventListener('mouseleave', (leave) => this.pointerLeft(leave as MouseEvent), {
        once: true,
      });
      return;
    }
    this.tag.set(null);
    const focused = this.document.activeElement;
    const row = this.rowOf(focused);
    if (row !== null && focusVisible(row.element))
      this.showTag(row.destination, row.element, 'focus');
  }

  /** The keyboard reached a row; a press of the pointer, which focuses it too, shows no second tag. */
  protected focused(destination: CoachDestination, event: FocusEvent): void {
    const row = linkOf(event.currentTarget);
    if (focusVisible(row)) this.showTag(destination, row, 'focus');
  }

  protected blurred(event: FocusEvent): void {
    const shown = this.tag();
    if (shown !== null && shown.by === 'focus' && shown.row === linkOf(event.currentTarget)) {
      this.tag.set(null);
    }
  }

  private showTag(destination: CoachDestination, row: HTMLElement, by: PlaceTag['by']): void {
    if (!this.folded()) return;
    const box = row.getBoundingClientRect();
    const rtl = getComputedStyle(row).direction === 'rtl';
    const start = rtl
      ? this.document.documentElement.clientWidth - box.left + TAG_GAP
      : box.right + TAG_GAP;
    this.tag.set({ destination, row, by, top: box.top + box.height / 2, start });
  }

  private rowOf(
    element: Element | null,
  ): { destination: CoachDestination; element: HTMLElement } | null {
    const row = element?.closest<HTMLElement>('a[data-destination]');
    if (!row || !this.nav().nativeElement.contains(row)) return null;
    const key = row.dataset['destination'];
    if (key === this.today.key) return { destination: this.today, element: row };
    for (const group of this.groups()) {
      const destination = group.destinations.find((candidate) => candidate.key === key);
      if (destination) return { destination, element: row };
    }
    return null;
  }
}

/** A row's link: the row itself, or the link inside the plate's host, where its events are heard. */
function linkOf(target: EventTarget | null): HTMLElement {
  const element = target as HTMLElement;
  return element.matches('a') ? element : (element.querySelector<HTMLElement>('a') ?? element);
}

/** Whether the keyboard put focus here; where the browser cannot say, it is taken as the keyboard. */
function focusVisible(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * The mark's offset from the list's top, centred on the current row or on the plate; null when there
 * is no row to stand by, or it is not laid out.
 */
export function markOffset(list: HTMLElement): number | null {
  const row = list.querySelector<HTMLElement>('a.selected');
  if (row === null) return null;
  const box = row.getBoundingClientRect();
  if (box.height === 0) return null;
  const top = box.top - list.getBoundingClientRect().top;
  return Math.round((top + (box.height - MARK_BLOCK_SIZE) / 2) * 100) / 100;
}
