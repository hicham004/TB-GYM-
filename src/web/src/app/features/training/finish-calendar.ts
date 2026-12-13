import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { DayOfWeek } from '../../core/api/api.models';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { parseTime, TimeInput } from '../../ui/time-input';
import {
  calendarFileAddress,
  firstCalendarDay,
  googleCalendarLink,
  isAndroid,
  sessionDayWords,
} from './finish-calendar.models';

/** How the ask was answered: the events handed to the calendar, or "Not now". */
export type CalendarAnswer = 'added' | 'not-now';

/**
 * The calendar ask at a trainee's first finish (NOT-038, the trainee fix plan's CX29b1, the coachless plan's 3.4): "Want
 * a reminder before Saturday’s session?" with the time box "Session time", "Add to my calendar" and "Not now". On
 * Android the button opens Google's "add event" link in a new tab; everywhere else it is a plain link to CX29a's weekly
 * file, with no `download`, so an iPhone hands it to Calendar (the lead's call L416). The box is the kit's typed time
 * (plan §2 rule 8: no picker the browser draws); the address follows it, and a box that reads as no time falls back to
 * the time it was filled with. Pressed, the ask becomes one line, which takes focus (L417);
 * "Not now" tells the player, which closes it. Nothing is kept on the phone: only a first finish asks.
 */
@Component({
  selector: 'app-finish-calendar',
  imports: [Button, ButtonLink, Control, Field, TimeInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (added()) {
      <p #said class="said" role="status" tabindex="-1" data-calendar-added i18n>
        Save the events in your calendar.
      </p>
    } @else {
      <div class="ask" role="group" aria-labelledby="finish-calendar-heading" data-calendar-ask>
        <h3 id="finish-calendar-heading">{{ heading() }}</h3>
        <app-field
          class="time"
          label="Session time"
          i18n-label
          help="On the 24-hour clock, such as 18:30."
          i18n-help
          density="touch"
        >
          <input
            appControl
            appTimeInput
            type="text"
            [value]="time()"
            (input)="typed.set($any($event.target).value)"
            data-calendar-time
          />
        </app-field>
        <div class="actions">
          <a
            appButton
            size="touch"
            [href]="address()"
            [attr.target]="android ? '_blank' : null"
            [attr.rel]="android ? 'noopener noreferrer' : null"
            (click)="add()"
            data-calendar-add
            i18n
            >Add to my calendar</a
          >
          <button
            appButton
            type="button"
            variant="text"
            size="touch"
            (click)="answered.emit('not-now')"
            data-calendar-not-now
            i18n
          >
            Not now
          </button>
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-block-start: 1.5rem;
      max-inline-size: 24rem;
    }

    h3 {
      margin: 0 0 0.75rem;
      overflow-wrap: anywhere;
    }

    .time {
      max-inline-size: min(100%, 12rem);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-block-start: 1rem;
    }

    .actions > * {
      max-inline-size: 100%;
    }

    .said {
      margin: 0;
      color: var(--tb-muted);
      font-size: 0.9375rem;
      overflow-wrap: anywhere;
    }

    .said:focus-visible {
      border-radius: 4px;
      outline: var(--focus-ring-width, 2px) solid var(--tb-focus);
      outline-offset: 2px;
    }
  `,
})
export class FinishCalendar {
  private readonly tenants = inject(TenantStore);
  private readonly injector = inject(Injector);
  private readonly locale = inject(LOCALE_ID);
  private readonly said = viewChild<ElementRef<HTMLElement>>('said');
  private destroyed = false;

  /** The weekdays the trainee's answers keep. */
  readonly days = input.required<readonly DayOfWeek[]>();
  /** The house's today, `YYYY-MM-DD`. */
  readonly today = input.required<string>();
  /** The house's zone, an IANA name. */
  readonly zone = input.required<string>();
  /** The box's first time, `HH:mm`: when today's workout started, to the nearest half hour (L415). */
  readonly time = input.required<string>();
  /** The press of "Add to my calendar" or of "Not now". */
  readonly answered = output<CalendarAnswer>();

  /** Google's link on Android, the file everywhere else, read once. */
  protected readonly android = isAndroid(inject(DOCUMENT).defaultView?.navigator.userAgent ?? '');
  /** The box as typed; null until it changes. */
  protected readonly typed = signal<string | null>(null);
  protected readonly added = signal(false);

  private readonly firstDay = computed(() => firstCalendarDay(this.days(), this.today()));
  protected readonly heading = computed(
    () =>
      $localize`Want a reminder before ${sessionDayWords(this.firstDay(), this.today(), this.locale)}:day: session?`,
  );
  /**
   * The time the address carries: the box's as `parseTime` reads it ("19:00" from "7pm", "1900" or "19.00"), as each key
   * is typed, so a press straight from the box carries it; the one it was filled with while it reads as no time.
   */
  private readonly sessionTime = computed(() => {
    const typed = this.typed();
    return (typed === null ? null : parseTime(typed)) ?? this.time();
  });
  protected readonly address = computed(() =>
    this.android
      ? googleCalendarLink(this.days(), this.sessionTime(), this.firstDay(), this.zone())
      : calendarFileAddress(this.sessionTime(), this.tenants.selectedTenantId() ?? ''),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  /**
   * The link is followed first: one taken out of the page while its click is handled goes nowhere, so the ask becomes
   * its line in the next task, and the line takes focus.
   */
  protected add(): void {
    setTimeout(() => {
      if (this.destroyed || this.added()) return;
      this.added.set(true);
      this.answered.emit('added');
      afterNextRender(() => this.said()?.nativeElement.focus(), { injector: this.injector });
    });
  }
}
