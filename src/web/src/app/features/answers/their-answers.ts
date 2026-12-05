import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
} from '@angular/core';
import type { TraineeAnswers } from '../../core/api/api.models';
import { notAnsweredYet, theirAnswerRows } from './answers.models';

/**
 * A trainee's answers as their coach reads them (the trainee fix plan's CX13b, UI plan C3): one read-only card,
 * "Their answers", since the answers are the person's alone (CLI-032) and no staff route writes them. It shows
 * what the server sends, which is only ever to whoever may coach them (CLI-013).
 */
@Component({
  selector: 'app-their-answers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" aria-labelledby="their-answers-heading" data-their-answers>
      <h2 id="their-answers-heading" i18n>Their answers</h2>
      <dl class="answers">
        @for (row of rows(); track row.key) {
          <div class="answer" [attr.data-answer]="row.key">
            <dt>{{ row.label }}</dt>
            <dd [class.empty]="row.value === null">{{ row.value ?? notAnswered }}</dd>
          </div>
        }
      </dl>
      <p class="quiet" data-only-they i18n>
        Only <bdi>{{ firstName() }}</bdi> changes these.
      </p>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }

    .panel {
      background: var(--tb-surface);
      border: 1px solid var(--tb-line);
      border-radius: var(--tb-radius-card);
      box-shadow: var(--tb-shadow-card);
      display: flex;
      flex-direction: column;
      gap: 1rem;
      min-inline-size: 0;
      padding: 1.25rem;
    }

    h2 {
      color: var(--tb-ink);
      font-size: 1rem;
      font-weight: 600;
      margin: 0;
    }

    .answers {
      display: grid;
      gap: 0.875rem 1.5rem;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
      margin: 0;
    }

    .answer {
      min-inline-size: 0;
    }

    dt {
      color: var(--tb-muted);
      font-size: 0.8125rem;
      font-weight: 600;
    }

    dd {
      color: var(--tb-ink);
      margin: 0.125rem 0 0;
      overflow-wrap: anywhere;
    }

    dd.empty,
    .quiet {
      color: var(--tb-muted);
    }

    .quiet {
      font-size: 0.875rem;
      margin: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class TheirAnswers {
  private readonly locale = inject(LOCALE_ID);

  readonly answers = input.required<TraineeAnswers>();
  readonly firstName = input.required<string>();
  /** The house week's first day, which orders the days chosen. */
  readonly weekStartsOn = input<string | null>(null);

  protected readonly notAnswered = notAnsweredYet();
  protected readonly rows = computed(() =>
    theirAnswerRows(this.answers(), this.weekStartsOn(), this.locale),
  );
}
