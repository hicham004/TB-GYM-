import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import type { BodyweightUnit, ClientSelfProfile, TraineeAnswers } from '../../core/api/api.models';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { FormSummary } from '../../ui/form-summary';
import { modalFormId } from '../../ui/modal-footer';
import { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';
import { UnitPlates } from '../training/unit-plates';
import { AnswerQuestion } from './answer-question';
import { AnswersApi } from './answers-api';
import {
  answerChanged,
  FEWEST_DAYS,
  NO_ANSWERS,
  toChangeRequest,
  twoDaysWords,
  unitLine,
  withAnswer,
  type AnswerQuestionKey,
  type YourAnswerKey,
} from './answers.models';

/** How a sheet closed: saved (with the profile the server answered for an answer, null for the plates) or not. */
export type AnswerSheetResult =
  { readonly saved: false } | { readonly saved: true; readonly profile: ClientSelfProfile | null };

type WriteOutcome =
  | { readonly ok: true; readonly profile: ClientSelfProfile }
  | { readonly ok: false; readonly message: string };

/** The answers a profile keeps, or none. */
export function answersOf(profile: ClientSelfProfile): TraineeAnswers {
  return profile.answers ?? NO_ANSWERS;
}

/** The profile changed since it was read (409 `concurrency_conflict`). */
function isConflict(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.error as { code?: unknown } | null)?.code === 'concurrency_conflict'
  );
}

/**
 * One of Your answers' sheets (the trainee fix plan's CX13b2, UI plan M8): a question and Save, or the gym's two
 * plates. Save sends the answers as they stand with this answer changed, under the profile's version read; a profile
 * changed elsewhere meanwhile is read again and the answers go once more on its version (T4b's way). A refusal stays
 * in the sheet, in the server's words. The days save with two or more; a count or the "Not sure yet" mark is
 * replaced only once two days are picked. The plates save through the account (`AccountWeightUnit`, CLI-017). Every
 * sheet holds only taps, so it closes without asking.
 */
@Component({
  selector: 'app-answer-sheet',
  imports: [AnswerQuestion, EntryActions, FormSummary, UnitPlates],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let question = key();
    <form [id]="formId" class="body" novalidate (submit)="$event.preventDefault(); save()">
      @if (question === 'unit') {
        <app-unit-plates [selected]="unit()" [note]="unitNote" (answer)="pickUnit($event)" />
      } @else {
        <app-answer-question
          [question]="question"
          [answers]="draft()"
          (answersChange)="pick($event)"
          [weekStartsOn]="weekStartsOn()"
        />
      }
      <app-form-summary>{{ refusal() }}</app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="saveLabel"
        [busyLabel]="savingLabel"
        [busy]="busy()"
        (notNow)="closed.emit({ saved: false })"
      />
    </form>
  `,
  styles: SHEET_STYLES,
})
export class AnswerSheet {
  private readonly api = inject(AnswersApi);
  private readonly selfApi = inject(ApiClient);
  private readonly units = inject(AccountWeightUnit);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly summary = viewChild.required(FormSummary);
  private destroyed = false;

  readonly key = input.required<YourAnswerKey>();
  /** The own profile as the page holds it now. */
  readonly profile = input.required<ClientSelfProfile>();
  /** The house week's first day, which orders the bar's letters. */
  readonly weekStartsOn = input<string | null>(null);
  readonly closed = output<AnswerSheetResult>();
  /** The profile read again after a conflict, for the page to hold. */
  readonly reread = output<ClientSelfProfile>();
  /** Whether a save is on its way, so the sheet is not closed under it. */
  readonly busyChange = output<boolean>();

  protected readonly formId = modalFormId('answer');
  protected readonly saveLabel = $localize`Save`;
  protected readonly savingLabel = $localize`Saving…`;
  protected readonly unitNote = unitLine();
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);
  /** The answers being picked: the profile's when the sheet opens, kept while a read lands under it. */
  protected readonly draft = linkedSignal<YourAnswerKey, TraineeAnswers>({
    source: this.key,
    computation: () => untracked(() => answersOf(this.profile())),
  });
  /** The plate picked: the account's unit when the sheet opens, or none while it was never chosen. */
  protected readonly unit = linkedSignal<YourAnswerKey, BodyweightUnit | null>({
    source: this.key,
    computation: () => untracked(() => this.units.chosen()),
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  /** A new pick: the draft takes it, and a refusal said of the old one goes. */
  protected pick(answers: TraineeAnswers): void {
    this.draft.set(answers);
    this.refusal.set(null);
  }

  protected pickUnit(unit: BodyweightUnit): void {
    this.unit.set(unit);
    this.refusal.set(null);
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    this.refusal.set(null);
    const key = this.key();
    if (key === 'unit') return this.saveUnit();

    const kept = answersOf(this.profile());
    const draft = this.draft();
    if (key === 'days') {
      const picked = draft.days.length;
      // One day, or kept days all taken off: the days save with two or more.
      if ((picked > 0 || kept.days.length > 0) && picked < FEWEST_DAYS) {
        this.refuse(twoDaysWords());
        return;
      }
    }
    // Nothing picked that changes the answer: the sheet held only taps, so it simply closes.
    if (!answerChanged(kept, key, draft)) {
      this.closed.emit({ saved: false });
      return;
    }

    this.setBusy(true);
    try {
      const outcome = await this.send(key, draft);
      if (this.destroyed) return;
      if (outcome.ok) {
        this.closed.emit({ saved: true, profile: outcome.profile });
        return;
      }
      if (outcome.message !== '') this.refuse(outcome.message);
    } finally {
      this.setBusy(false);
    }
  }

  private async saveUnit(): Promise<void> {
    const unit = this.unit();
    if (unit === null || unit === this.units.chosen()) {
      this.closed.emit({ saved: false });
      return;
    }
    this.setBusy(true);
    try {
      await this.units.save(unit);
      if (this.destroyed) return;
      this.closed.emit({ saved: true, profile: null });
    } catch (error) {
      if (this.destroyed) return;
      this.refuse(apiErrorMessage(error, $localize`Your gym’s plates weren’t saved. Try again.`));
    } finally {
      this.setBusy(false);
    }
  }

  /**
   * The answers as they stand with this answer changed, under the version read. A conflict reads the profile again
   * and sends once more on its version, with this answer laid over what it now keeps.
   */
  private send(key: AnswerQuestionKey, draft: TraineeAnswers): Promise<WriteOutcome> {
    const fallback = $localize`Your answer wasn’t saved. Try again.`;
    return this.scope.run<WriteOutcome>(
      'change',
      async (owner) => {
        let profile = this.profile();
        for (let attempt = 0; ; attempt++) {
          try {
            const request = toChangeRequest(
              withAnswer(answersOf(profile), key, draft),
              profile.version,
            );
            return { ok: true, profile: await owner.wait(this.api.change(request)) };
          } catch (error) {
            if (!owner.current) return { ok: false, message: '' };
            if (attempt === 0 && isConflict(error)) {
              const fresh = await owner.wait(
                firstValueFrom(this.selfApi.getSelfProfile()).catch(() => null),
              );
              if (fresh !== null) {
                this.reread.emit(fresh);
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
      { ok: false, message: '' },
    );
  }

  private refuse(message: string): void {
    this.refusal.set(message);
    this.summary().focus();
  }

  private setBusy(busy: boolean): void {
    this.busy.set(busy);
    // A save that closed the sheet has destroyed it: nothing is left to tell.
    if (!this.destroyed) this.busyChange.emit(busy);
  }
}
