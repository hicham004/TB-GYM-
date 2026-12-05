import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  model,
} from '@angular/core';
import type {
  DayOfWeek,
  TraineeAnswers,
  TraineeExperience,
  TraineeGoal,
  TraineePlace,
} from '../../core/api/api.models';
import { Icon } from '../../ui/icon';
import { WeekBar, weekDays } from '../../ui/week-bar';
import {
  EXPERIENCES,
  experienceWords,
  FEWEST_DAYS,
  GOALS,
  goalChoiceWords,
  PLACES,
  placeWords,
  questionWords,
  type AnswerQuestionKey,
} from './answers.models';

interface Choice {
  readonly value: string;
  readonly label: string;
}

/**
 * One of a trainee's four questions (the coachless plan's 3.3, the trainee fix plan's CX13b): its answers as large
 * rows, each a button with the current one marked (`aria-pressed`), or, for the days, the week's barbell with its
 * letters to pick. It holds no state of its own: `answers` is the host's draft, and a pick writes that question's
 * answer into it. Your answers' sheets ask it, and so does the first run (CX13c).
 */
@Component({
  selector: 'app-answer-question',
  imports: [Icon, WeekBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (question() === 'days') {
      <p class="help" i18n>Tap two or more. You can move them any week.</p>
      <app-week-bar
        [days]="week()"
        [chosen]="answers().days"
        (chosenChange)="pickDays($event)"
        [planned]="answers().days.length"
        [pickable]="true"
        [label]="name()"
      />
      <!-- Said as the days change, so a picked letter is heard as part of the week. -->
      <p class="line" aria-live="polite">{{ daysLine() }}</p>
    } @else {
      <div class="choices" role="group" [attr.aria-label]="name()">
        @for (choice of choices(); track choice.value) {
          <button
            type="button"
            class="choice"
            dir="auto"
            [attr.aria-pressed]="choice.value === current()"
            [attr.data-choice]="choice.value"
            (click)="pick(choice.value)"
          >
            <span class="choice-text">{{ choice.label }}</span>
            <app-icon name="check" class="tick" />
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      min-inline-size: 0;
    }

    .help,
    .line {
      color: var(--tb-muted);
      margin: 0;
      overflow-wrap: anywhere;
    }

    .line:empty {
      display: none;
    }

    .choices {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    // A large row each: the whole row is the button, 56 px at least, the answer marked by its edge and a tick,
    // never a filled button (the sheet's Save is the one filled action).
    .choice {
      align-items: center;
      background: var(--tb-surface);
      border: 1px solid var(--tb-line-strong);
      border-radius: var(--tb-radius-control);
      color: var(--tb-ink);
      cursor: pointer;
      display: flex;
      font: inherit;
      gap: 0.75rem;
      justify-content: space-between;
      min-block-size: 3.5rem;
      padding: 0.75rem 1rem;
      text-align: start;
      inline-size: 100%;
    }

    .choice-text {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }

    .tick {
      color: var(--tb-accent-ink);
      flex: none;
      visibility: hidden;
    }

    .choice:hover {
      border-color: var(--tb-accent-ink);
    }

    .choice:focus-visible {
      outline: var(--focus-ring-width) solid var(--tb-focus);
      outline-offset: 2px;
    }

    .choice[aria-pressed='true'] {
      background: var(--tb-accent-soft);
      border: 2px solid var(--tb-accent-ink);
      font-weight: 600;
      // The thicker edge keeps the row's size: one pixel less of padding each side.
      padding: calc(0.75rem - 1px) calc(1rem - 1px);
    }

    .choice[aria-pressed='true'] .tick {
      visibility: visible;
    }

    @media (forced-colors: active) {
      .choice[aria-pressed='true'] {
        border-color: Highlight;
      }
    }
  `,
})
export class AnswerQuestion {
  private readonly locale = inject(LOCALE_ID);

  readonly question = input.required<AnswerQuestionKey>();
  /** The host's draft; a pick writes this question's answer into it. */
  readonly answers = model.required<TraineeAnswers>();
  /** The house week's first day, which orders the bar's letters. */
  readonly weekStartsOn = input<string | null>(null);
  /** The answers' name for a screen reader: the question's own words unless the host names them. */
  readonly label = input<string | null>(null);

  protected readonly name = computed(() => this.label() ?? questionWords(this.question()));
  protected readonly week = computed(() => weekDays(this.weekStartsOn()));

  protected readonly choices = computed<readonly Choice[]>(() => {
    switch (this.question()) {
      case 'experience':
        return EXPERIENCES.map((value) => ({ value, label: experienceWords(value) }));
      case 'place':
        return PLACES.map((value) => ({ value, label: placeWords(value) }));
      case 'goal':
        return GOALS.map((value) => ({ value, label: goalChoiceWords(value) }));
      case 'days':
        return [];
    }
  });

  protected readonly current = computed<string | null>(() => {
    const answers = this.answers();
    switch (this.question()) {
      case 'experience':
        return answers.experience;
      case 'place':
        return answers.place;
      case 'goal':
        return answers.goal;
      case 'days':
        return null;
    }
  });

  /** The days picked, read back in full ("Thursday and Saturday"), or what one more day would do. */
  protected readonly daysLine = computed(() => {
    const days = this.answers().days;
    if (days.length === 0) return '';
    if (days.length < FEWEST_DAYS) return $localize`Pick a second day: two days at least.`;
    const long = new Intl.DateTimeFormat(this.locale, { weekday: 'long', timeZone: 'UTC' });
    const names = this.week()
      .filter((day) => days.includes(day))
      .map((day) => long.format(new Date(Date.UTC(2024, 0, 1 + WEEK_INDEX[day], 12))));
    const list = new Intl.ListFormat(this.locale, { style: 'long', type: 'conjunction' }).format(
      names,
    );
    return $localize`${list}:days:.`;
  });

  protected pick(value: string): void {
    const answers = this.answers();
    switch (this.question()) {
      case 'experience':
        this.answers.set({ ...answers, experience: value as TraineeExperience });
        break;
      case 'place':
        this.answers.set({ ...answers, place: value as TraineePlace });
        break;
      case 'goal':
        this.answers.set({ ...answers, goal: value as TraineeGoal });
        break;
      case 'days':
        break;
    }
  }

  protected pickDays(days: readonly DayOfWeek[]): void {
    this.answers.set({ ...this.answers(), days });
  }
}

/** A weekday's place in 2024-01-01's week, a Monday, to read its name from. */
const WEEK_INDEX: Record<DayOfWeek, number> = {
  Monday: 0,
  Tuesday: 1,
  Wednesday: 2,
  Thursday: 3,
  Friday: 4,
  Saturday: 5,
  Sunday: 6,
};
