import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import type { CoachClientDetails } from '../../core/api/api.models';
import { onboardingStatusLabel } from '../../core/i18n/display-labels';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { deviceToday, isoWeekdayOfName } from '../../ui/calendar';
import { StatusLabel } from '../../ui/status-label';
import { anyAnswerKept } from '../answers/answers.models';
import { TheirAnswers } from '../answers/their-answers';
import { IntakeProfile } from '../intake/intake-profile';
import {
  healthClosedRefusal,
  isHealthStepClosed,
  type IntakeOutcome,
  type IntakeSaver,
  type IntakeSubject,
} from '../intake/intake.models';
import { ClientWorkspaceContext } from './client-workspace.context';

/**
 * A client's intake on their record (C3, R5.3b): the same answers the client sees as My profile, in
 * the same words, each group editable in a sheet unless the client has left (ADR 0027). Only the
 * client's own coach reaches it (N9d1a): the record draws why it is closed for anyone else, and the
 * server refuses their edits, so nothing here is editable for them either. A client who
 * has not finished setting up shows what is still needed and a Finish setting up for their starting
 * weight. Every write is this page's own workspace's: if the coach switches workspace while one is on
 * its way, the answer is dropped, never shown on another client. A trainee of TB Gym's own space off
 * Max has their Health step closed (N9c5a, the client's `healthStepOpen`): its card is read, not edited.
 *
 * A trainee's coded answers (CLI-032) are theirs alone: their coach reads them on one read-only card, "Their
 * answers" (CX13b), for a trainee off Max and for a Max trainee whose answers are kept. A trainee off Max has no
 * set-up (the coachless plan's R12), so their header carries no set-up status.
 */
@Component({
  selector: 'app-client-intake',
  imports: [IntakeProfile, StatusLabel, TheirAnswers],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (context.profile(); as client) {
      <div class="intake">
        <header class="head">
          <div class="head-text">
            <h2 i18n>Client details</h2>
            <p class="lede">
              @if (context.isFormer()) {
                <ng-container i18n>
                  {{ client.firstName }} is a former client, so these answers can be read but not
                  changed.
                </ng-container>
              } @else if (context.onTheirOwn()) {
                <ng-container i18n>
                  The details and answers {{ client.firstName }} gave TB Gym. Correct any of them
                  with Edit.
                </ng-container>
              } @else {
                <ng-container i18n>
                  The answers {{ client.firstName }} gave when setting up. Correct any of them with
                  Edit.
                </ng-container>
              }
            </p>
          </div>
          @if (!context.onTheirOwn()) {
            <app-status-label
              [label]="onboardingStatusLabel(client.onboardingStatus)"
              [tone]="client.onboardingStatus === 'Completed' ? 'success' : 'neutral'"
              [marker]="client.onboardingStatus === 'Completed' ? 'check' : 'dot'"
            />
          }
        </header>
        @if (theirAnswers(); as answers) {
          <app-their-answers
            [answers]="answers"
            [firstName]="client.firstName"
            [weekStartsOn]="weekStartsOn()"
          />
        }
        <app-intake-profile
          [profile]="client"
          [saver]="saver"
          [subject]="subject()"
          [today]="today()"
          [firstDay]="firstDay()"
          [editable]="!context.isFormer() && context.mayCoach()"
          [setupOptional]="context.onTheirOwn()"
        />
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .intake {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    .head {
      align-items: flex-start;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
      justify-content: space-between;
    }

    .head-text {
      min-inline-size: 0;
    }

    h2 {
      color: var(--tb-ink);
      font-size: 1.125rem;
      font-weight: 600;
      margin: 0;
    }

    .lede {
      color: var(--tb-muted);
      margin: 0.25rem 0 0;
      max-inline-size: 44rem;
    }
  `,
})
export class ClientIntake {
  private readonly api = inject(ApiClient);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  protected readonly context = inject(ClientWorkspaceContext);
  protected readonly onboardingStatusLabel = onboardingStatusLabel;

  protected readonly subject = computed<IntakeSubject>(() => ({
    kind: 'client',
    name: this.context.profile()?.firstName ?? '',
  }));
  /** The coaching space's own date and week, never the browser's. */
  protected readonly today = computed(() => this.context.workspace()?.currentDate ?? deviceToday());
  protected readonly firstDay = computed(() =>
    isoWeekdayOfName(this.context.workspace()?.weekStartsOn),
  );
  protected readonly weekStartsOn = computed(() => this.context.workspace()?.weekStartsOn ?? null);
  /**
   * The answers the server sends, which it sends only to whoever may coach a trainee of TB Gym's own space: on a
   * card for a trainee off Max, and for a Max trainee only once one is kept.
   */
  protected readonly theirAnswers = computed(() => {
    const answers = this.context.profile()?.answers ?? null;
    if (answers === null) return null;
    return this.context.onTheirOwn() || anyAnswerKept(answers) ? answers : null;
  });

  protected readonly saver: IntakeSaver = {
    save: (request) =>
      this.write(
        () => this.api.updateClientIntake(this.context.clientId(), request),
        $localize`The intake could not be saved. Try again.`,
      ),
    complete: (request) =>
      this.write(
        () => this.api.completeClientOnboarding(this.context.clientId(), request),
        $localize`Setting up could not be finished. Try again.`,
      ),
  };

  private async write(
    request: () => Observable<CoachClientDetails>,
    fallback: string,
  ): Promise<IntakeOutcome> {
    return this.scope.run<IntakeOutcome>(
      'write',
      async (owner) => {
        try {
          await owner.wait(this.csrf.refresh());
          this.context.setProfile(await owner.wait(firstValueFrom(request())));
          return { ok: true };
        } catch (error) {
          if (!owner.current) return { ok: false, message: '' };
          if (isHealthStepClosed(error)) {
            // The client's Health step closed since the page read it (their Max ended, N9c5a): read
            // the client again, without reloading the record, so the step's Edit closes.
            const name = this.context.profile()?.firstName ?? '';
            const fresh = await firstValueFrom(this.api.getClient(this.context.clientId())).catch(
              () => null,
            );
            if (!owner.current) return { ok: false, message: '' };
            if (fresh) this.context.setProfile(fresh);
            return { ok: false, message: healthClosedRefusal({ kind: 'client', name }) };
          }
          return { ok: false, message: apiErrorMessage(error, fallback) };
        }
      },
      { ok: false, message: '' },
    );
  }
}
