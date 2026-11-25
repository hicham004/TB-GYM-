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
  LOCALE_ID,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import { rowSwitchedOff } from '../core/motion/motion-switch';
import { TenantStore } from '../core/tenancy/tenant.store';
import {
  COACH_NAVIGATION,
  CoachDestination,
  countDisplay,
  destinationState,
} from './coach-navigation';

/** The current mark's height (UI plan §5 C0, "The current mark"): it is centred on its row. */
export const MARK_BLOCK_SIZE = 22;

/**
 * The grouped coach destinations (Navigation/Sidebar item 121:165), rendered once in the desktop
 * dock and once inside the narrow-width navigation dialog. Selection follows the router: a
 * destination whose own page is open is `aria-current="page"`; one whose section is open but on a
 * different page, such as Training while Exercises is open, is `aria-current="true"`. Either way
 * the current mark stands beside its row.
 */
@Component({
  selector: 'app-coach-nav',
  imports: [RouterLink],
  templateUrl: './coach-nav.html',
  styleUrl: './coach-nav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachNav {
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  protected readonly messages = inject(MessageUnreadStore);

  /** A destination was followed; the navigation dialog closes on it. */
  readonly navigated = output<void>();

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

  private readonly nav = viewChild.required<ElementRef<HTMLElement>>('nav');
  /** Counts the list's size changes (a taller window, larger text), so the mark follows its row. */
  private readonly resized = signal(0);
  /**
   * Where the current mark stands, from the list's top, or null where no row is current or the rows
   * are not laid out (the dock hidden on a phone). It is drawn afresh after null, so it appears in
   * place, and slides only from one row to another.
   */
  protected readonly markAt = signal<number | null>(null);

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
  }

  protected state(destination: CoachDestination): 'page' | 'section' | null {
    return destinationState(destination, this.url());
  }
}

/**
 * The mark's offset from the list's top, centred on the current row; null when there is no row to
 * stand by, or it is not laid out.
 */
export function markOffset(list: HTMLElement): number | null {
  const row = list.querySelector<HTMLElement>('a.item.selected');
  if (row === null) return null;
  const box = row.getBoundingClientRect();
  if (box.height === 0) return null;
  const top = box.top - list.getBoundingClientRect().top;
  return Math.round((top + (box.height - MARK_BLOCK_SIZE) / 2) * 100) / 100;
}
