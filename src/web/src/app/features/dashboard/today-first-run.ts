import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import type { BodyweightUnit, ClientSelfProfile } from '../../core/api/api.models';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { firstRunRequest } from '../intake/intake.models';

/** Kept about the person on this phone, under their account (CX08b): it goes at sign-out with the rest. */
const NOT_NOW = 'first-run.not-now';

/** True once the person put the first run away on this phone: "Not now", or a unit saved alone. */
export function firstRunClosedHere(
  kept: KeptOnThisPhone,
  userId: string | null | undefined,
): boolean {
  return kept.read(userId, NOT_NOW) === 'closed';
}

// Private windows and blocked storage keep nothing: the card goes for this visit only.
function closeFirstRunHere(kept: KeptOnThisPhone, userId: string | null | undefined): void {
  kept.keep(userId, NOT_NOW, 'closed');
}

type QuestionKey = 'unit' | 'goal' | 'background';

interface Question {
  readonly key: QuestionKey;
  readonly legend: string;
  /** The words shown are the words stored: the app has one language, and a coach reads them as typed. */
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

let nextCard = 0;

/**
 * Three quick questions on a trainee's Today while their profile is not started (trainee fix plan T4b,
 * build 2): the unit is saved to the account, the goal and the training background to the profile
 * through the intake route with its version, so the server moves it to InProgress and the card never
 * returns. "Not now" is remembered on this phone only, under the account (CX08b). The card says it is done through `done`, with
 * the profile as it now stands when it has one.
 */
@Component({
  selector: 'app-today-first-run',
  imports: [Button],
  templateUrl: './today-first-run.html',
  styleUrl: './today-first-run.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TodayFirstRun {
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthStore);
  private readonly kept = inject(KeptOnThisPhone);
  private readonly csrf = inject(CsrfService);
  private readonly self = inject(ClientSelfStore);
  private readonly units = inject(AccountWeightUnit);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /** The own profile Today read, still not started. */
  readonly profile = input.required<ClientSelfProfile>();
  readonly done = output<ClientSelfProfile | null>();

  protected readonly id = `today-first-run-${++nextCard}`;
  protected readonly questions: readonly Question[] = [
    {
      key: 'unit',
      legend: $localize`Your gym’s plates: kg or lb`,
      options: [
        { value: 'Kilogram', label: $localize`kg` },
        { value: 'Pound', label: $localize`lb` },
      ],
    },
    {
      key: 'goal',
      legend: $localize`What are you training for?`,
      options: words([
        $localize`Build muscle`,
        $localize`Get stronger`,
        $localize`Lose fat`,
        $localize`Stay active`,
      ]),
    },
    {
      key: 'background',
      legend: $localize`How long have you trained?`,
      options: words([
        $localize`New to it`,
        $localize`Under a year`,
        $localize`1 to 3 years`,
        $localize`More than 3 years`,
      ]),
    },
  ];
  /** A unit is shown picked only once the account chose one; its untouched default is no answer. */
  protected readonly picked = signal<Record<QuestionKey, string | null>>({
    unit: this.units.chosen(),
    goal: null,
    background: null,
  });
  protected readonly saving = signal(false);
  protected readonly problem = signal<string | null>(null);

  protected pick(key: QuestionKey, value: string): void {
    this.picked.update((picked) => ({ ...picked, [key]: value }));
    this.problem.set(null);
  }

  protected notNow(): void {
    if (this.saving()) return;
    closeFirstRunHere(this.kept, this.auth.user()?.id);
    this.done.emit(null);
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    const { unit, goal, background } = this.picked();
    if (unit === null && goal === null && background === null) {
      this.problem.set($localize`Pick an answer, or choose Not now.`);
      return;
    }
    return this.scope.run('save', async (owner) => {
      this.saving.set(true);
      this.problem.set(null);
      try {
        // The unit first: a failure keeps the card, and pressing Save again sends nothing it already holds.
        if (unit !== null) await owner.wait(this.units.save(unit as BodyweightUnit));
        if (goal === null && background === null) {
          closeFirstRunHere(this.kept, this.auth.user()?.id);
          this.done.emit(null);
          return;
        }
        const profile = await this.sendAnswers(owner, goal, background);
        // A save that changed nothing leaves the profile not started: the card stays away here all the same.
        if (profile.onboardingStatus === 'NotStarted')
          closeFirstRunHere(this.kept, this.auth.user()?.id);
        this.done.emit(profile);
      } catch (error) {
        if (!owner.current) return;
        const fallback = $localize`Your answers aren’t saved. Try again.`;
        this.problem.set(isConflict(error) ? fallback : apiErrorMessage(error, fallback));
      } finally {
        if (owner.current) this.saving.set(false);
      }
    });
  }

  /**
   * The two answers through the intake route. A profile saved elsewhere since Today read it is read
   * again: once it is no longer not started its answers stand and nothing is sent over them; otherwise
   * the answers go once more on the new version.
   */
  private async sendAnswers(
    owner: TenantOperation,
    goal: string | null,
    background: string | null,
  ): Promise<ClientSelfProfile> {
    let profile = this.profile();
    for (let attempt = 0; ; attempt++) {
      await owner.wait(this.csrf.refresh());
      try {
        const saved = await owner.wait(
          firstValueFrom(this.api.updateSelfIntake(firstRunRequest(profile, goal, background))),
        );
        this.self.accept(saved);
        return saved;
      } catch (error) {
        if (attempt > 0 || !isConflict(error)) throw error;
        const fresh = await owner.wait(this.self.refresh());
        if (fresh === null) throw error;
        if (fresh.onboardingStatus !== 'NotStarted') return fresh;
        profile = fresh;
      }
    }
  }
}

function words(labels: readonly string[]): Question['options'] {
  return labels.map((label) => ({ value: label, label }));
}

/** The profile changed since it was read (409 `concurrency_conflict`). */
function isConflict(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.error as { code?: unknown } | null)?.code === 'concurrency_conflict'
  );
}
