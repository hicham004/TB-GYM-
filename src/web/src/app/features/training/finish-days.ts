import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  viewChild,
} from '@angular/core';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import type { ClientSelfProfile } from '../../core/api/api.models';
import type { ChangeTraineeAnswersRequest } from '../../core/api/generated';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { AnswersApi } from '../answers/answers-api';
import { daysAWeekWords, NO_ANSWERS, toChangeRequest } from '../answers/answers.models';
import { isPlayerTimeout, PlayerDeadline, playerTimeoutWords } from './player-limit';

/** One of the question's four answers: a number of days a week, or "Not sure yet". */
export interface DaysAnswer {
  readonly key: string;
  readonly days: number | null;
  readonly label: string;
}

/** "2", "3", "4" and "Not sure yet" (the coachless plan's 3.4). */
export const DAYS_ANSWERS: readonly DaysAnswer[] = [
  { key: '2', days: 2, label: '2' },
  { key: '3', days: 3, label: '3' },
  { key: '4', days: 4, label: '4' },
  { key: 'not-sure', days: null, label: $localize`Not sure yet` },
];

/** The line the question becomes once answered. */
export function daysKeptLine(days: number | null, locale: string): string {
  return days === null
    ? $localize`Not sure yet. Change it any time on Me.`
    : $localize`${daysAWeekWords(days, locale)}:days:. Today counts your week from now.`;
}

/**
 * The profile's answers with the days a week given alone (CX13a's `PUT …/me/answers`): a count, or the "Not sure yet"
 * mark, every other answer as the profile keeps it, under its version.
 */
export function daysRequest(
  profile: ClientSelfProfile,
  days: number | null,
): ChangeTraineeAnswersRequest {
  const answers = profile.answers ?? NO_ANSWERS;
  return toChangeRequest(
    { ...answers, days: [], daysPerWeek: days, daysPerWeekNotSure: days === null },
    profile.version,
  );
}

/** How a save ended: kept, with the profile as it now stands, or refused in words for its line. */
type DaysOutcome =
  | { readonly ok: true; readonly profile: ClientSelfProfile }
  | { readonly ok: false; readonly message: string };

/** The profile changed since it was read (409 `concurrency_conflict`). */
function isConflict(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.error as { code?: unknown } | null)?.code === 'concurrency_conflict'
  );
}

/**
 * A logger's days a week, asked at the finish (the trainee fix plan's CX14d item 2, CLI-032): "How many days a week do
 * you want to train?" with 2, 3, 4 and "Not sure yet" as 48 px rows. The player draws it only for a trainee off Max with
 * no starter and no program whose answers hold no days. A tap sends the answer alone under the profile's version; a
 * profile changed meanwhile is read again and the answer goes once more. Answered, the group becomes one line, which
 * takes focus. A refusal, or no answer within the player's eight seconds (CX05a), is said on its line and the answers
 * stay. It never holds Back to Today, and nothing is kept on the phone.
 */
@Component({
  selector: 'app-finish-days',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (kept(); as line) {
      <p #said class="said" role="status" tabindex="-1" data-days-kept>{{ line }}</p>
    } @else {
      <div class="ask" role="group" aria-labelledby="finish-days-heading" data-days-question>
        <h3 id="finish-days-heading" i18n>How many days a week do you want to train?</h3>
        <div class="answers">
          @for (answer of answers; track answer.key) {
            <button
              appButton
              type="button"
              variant="outlined"
              size="touch"
              class="answer"
              [attr.data-days]="answer.key"
              [loading]="sending() === answer.key"
              [disabled]="sending() !== null && sending() !== answer.key"
              (click)="send(answer)"
            >
              {{ answer.label }}
            </button>
          }
        </div>
        @if (problem(); as text) {
          <p class="problem" role="alert" data-days-problem>{{ text }}</p>
        }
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

    .answers {
      display: grid;
      gap: 0.5rem;
    }

    .answer {
      inline-size: 100%;
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .said {
      color: var(--tb-muted);
      font-size: 0.9375rem;
    }

    .said:focus-visible {
      border-radius: 4px;
      outline: var(--focus-ring-width, 2px) solid var(--tb-focus);
      outline-offset: 2px;
    }

    .problem {
      margin-block-start: 0.75rem;
      background: var(--tb-danger-soft);
      border-radius: 8px;
      color: var(--tb-ink);
      font-size: 0.9375rem;
      padding: 0.5rem 0.75rem;
    }
  `,
})
export class FinishDays {
  private readonly api = inject(AnswersApi);
  private readonly selfApi = inject(ApiClient);
  private readonly self = inject(ClientSelfStore);
  private readonly tenants = inject(TenantStore);
  private readonly injector = inject(Injector);
  private readonly locale = inject(LOCALE_ID);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly said = viewChild<ElementRef<HTMLElement>>('said');
  private destroyed = false;

  protected readonly answers = DAYS_ANSWERS;
  /** The answer on its way, by key; the others wait. */
  protected readonly sending = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  /** The line the question became once answered. */
  protected readonly kept = signal<string | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected async send(answer: DaysAnswer): Promise<void> {
    if (this.sending() !== null) return;
    this.sending.set(answer.key);
    this.problem.set(null);
    try {
      const outcome = await this.save(answer.days);
      if (this.destroyed || outcome === null) return;
      if (outcome.ok) {
        this.self.accept(outcome.profile);
        this.kept.set(daysKeptLine(answer.days, this.locale));
        afterNextRender(() => this.said()?.nativeElement.focus(), { injector: this.injector });
      } else {
        this.problem.set(outcome.message);
      }
    } finally {
      if (!this.destroyed) this.sending.set(null);
    }
  }

  /**
   * The answer under the profile's version, within the player's limit over the whole save; a conflict reads the
   * profile again and sends once more on its version. Null when the space changed meanwhile.
   */
  private save(days: number | null): Promise<DaysOutcome | null> {
    const fallback = $localize`Your answer wasn’t saved. Try again.`;
    const late: DaysOutcome = { ok: false, message: playerTimeoutWords.change() };
    return this.scope.run<DaysOutcome | null>(
      'days',
      async (owner) => {
        const deadline = new PlayerDeadline();
        let profile = this.self.profile();
        if (profile === null) return { ok: false, message: fallback };
        for (let attempt = 0; ; attempt++) {
          try {
            const saved = await owner.wait(
              deadline.settle(this.api.change(daysRequest(profile, days))),
            );
            return { ok: true, profile: saved };
          } catch (error) {
            if (!owner.current) return null;
            if (isPlayerTimeout(error)) return late;
            if (attempt === 0 && isConflict(error)) {
              let fresh: ClientSelfProfile | null = null;
              try {
                fresh = await owner.wait(deadline.answer(this.selfApi.getSelfProfile()));
              } catch (reread) {
                if (!owner.current) return null;
                if (isPlayerTimeout(reread)) return late;
              }
              if (fresh !== null) {
                this.self.accept(fresh);
                profile = fresh;
                continue;
              }
            }
            return {
              ok: false,
              message: isConflict(error) ? fallback : apiErrorMessage(error, fallback),
            };
          }
        }
      },
      null,
    );
  }
}
