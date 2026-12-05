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
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { BodyweightUnit, ClientIntakeProfile } from '../../core/api/api.models';
import { FormAttempt } from '../../core/forms/form-attempt';
import { Button } from '../../ui/button';
import type { IsoDate } from '../../ui/calendar';
import { FormSummary } from '../../ui/form-summary';
import { Icon } from '../../ui/icon';
import { ModalFooter, modalFormId } from '../../ui/modal-footer';
import { IntakeFields } from './intake-fields';
import {
  answersAreOptional,
  answersRequired,
  followSaved,
  hasChanges,
  heightAsked,
  healthClosedRefusal,
  healthOpen,
  healthPrivacy,
  mergeSteps,
  stepErrors,
  toCompleteRequest,
  toUpdateRequest,
  valuesFromProfile,
  withSavedHealth,
  SELF_UNKNOWN,
  type IntakeCheck,
  type IntakeSaver,
  type IntakeStepId,
  type IntakeSubject,
  type IntakeValues,
} from './intake.models';

/**
 * One group of answers in a sheet (R5.3b): the same boxes as the first-run step, saved on their own.
 * The weight group is the last part of setting up, so its button finishes setting up instead of saving.
 * A refusal stays in the sheet in the server's words, in the summary, which takes focus.
 */
@Component({
  selector: 'app-intake-edit',
  imports: [Button, FormSummary, Icon, IntakeFields, ModalFooter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      @if (step() === 'start') {
        <p class="muted" i18n>
          This is the weight their progress is measured from. It is recorded once; later weigh-ins
          are added from Progress.
        </p>
      }
      @if (privacy(); as sentence) {
        <p class="privacy">
          <app-icon name="lock" />
          <span>{{ sentence }}</span>
        </p>
      }
      <app-intake-fields
        [step]="step()"
        [(values)]="values"
        [errors]="shown()"
        [today]="today()"
        [firstDay]="firstDay()"
        [subject]="subject()"
        [askHeight]="askHeight()"
        (touched)="attempt.touch($event)"
      />

      <app-form-summary>
        @if (refusal(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && problemCount() > 0) {
          <ng-container i18n>Check the fields marked above.</ng-container>
        }
      </app-form-summary>
    </form>
    <ng-template appModalFooter>
      <button appButton type="button" variant="text" (click)="closed.emit(false)" i18n>
        Not now
      </button>
      <button appButton type="submit" [attr.form]="formId" [loading]="busy()">
        @if (step() === 'start') {
          <ng-container i18n>Finish setting up</ng-container>
        } @else {
          <ng-container i18n>Save changes</ng-container>
        }
      </button>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }

    .body {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    p {
      color: var(--tb-ink);
      margin: 0;
      overflow-wrap: anywhere;
    }

    .muted {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }

    .privacy {
      align-items: flex-start;
      background: var(--tb-surface-2);
      border-radius: var(--tb-radius-control);
      display: flex;
      font-size: 0.9375rem;
      gap: 0.5rem;
      padding: 0.75rem 0.875rem;
    }

    .privacy app-icon {
      flex: none;
    }
  `,
})
export class IntakeEdit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly summary = viewChild.required(FormSummary);
  private destroyed = false;

  readonly step = input.required<IntakeStepId>();
  readonly profile = input.required<ClientIntakeProfile>();
  readonly saver = input.required<IntakeSaver>();
  readonly subject = input<IntakeSubject>(SELF_UNKNOWN);
  readonly today = input.required<IsoDate>();
  readonly firstDay = input<number | null>(null);
  readonly weightUnit = input<BodyweightUnit>('Kilogram');
  /**
   * The coaching space's name, still passed by the pages. Who sees the client's own health answers no
   * longer names it: only they and their coach do (N9d1a).
   */
  readonly spaceName = input('');
  /** Whether it was saved: the sheet closes either way. */
  readonly closed = output<boolean>();
  /** Whether something has been typed that closing would lose. */
  readonly dirtyChange = output<boolean>();

  protected readonly attempt = new FormAttempt();
  protected readonly formId = modalFormId('intake-edit');
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);
  /** The client editing their own health answers is told who sees them, as on the first run (CLIENT-18). */
  protected readonly privacy = computed(() =>
    this.step() === 'health' && this.subject().kind === 'self' ? healthPrivacy() : null,
  );

  private readonly saved = computed(() =>
    valuesFromProfile(this.profile(), { today: this.today(), weightUnit: this.weightUnit() }),
  );
  /** What is in the boxes: a profile read again under the sheet keeps what the person typed. */
  protected readonly values = linkedSignal<IntakeValues, IntakeValues>({
    source: this.saved,
    computation: (saved, previous) =>
      previous ? followSaved(previous.value, previous.source, saved) : saved,
  });
  /**
   * The health sheet of a profile whose Health step has closed under it (N9c5a): nothing typed in it
   * can be saved, so it sends nothing and holds nothing to lose.
   */
  private readonly healthClosed = computed(
    () => this.step() === 'health' && !healthOpen(this.profile()),
  );

  /**
   * The date of birth, height and a goal are asked for once a profile is finished, and on a person's own sheets
   * unless they are a trainee off Max (CX13b2), whose date of birth only stays; a coach filling in what they know of
   * a client who is still setting up may leave them empty.
   */
  private readonly check = computed<IntakeCheck>(() => ({
    today: this.today(),
    required: answersRequired(this.profile(), this.subject()),
    savedPhone: this.saved().phoneNumber,
    whose: this.subject().kind,
    birthDateStays: answersAreOptional(this.subject()),
  }));
  /** A trainee off Max is asked a height only once one is kept or the profile is set up (CX13b2). */
  protected readonly askHeight = computed(() => heightAsked(this.profile(), this.subject()));
  private readonly errors = computed(() => stepErrors(this.step(), this.values(), this.check()));
  protected readonly problemCount = computed(() => Object.keys(this.errors()).length);
  protected readonly shown = computed(() =>
    Object.fromEntries(
      Object.entries(this.errors()).filter(([field, messages]) =>
        this.attempt.shows(field, messages),
      ),
    ),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    effect(() =>
      this.dirtyChange.emit(
        !this.healthClosed() && hasChanges(this.values(), this.saved(), [this.step()]),
      ),
    );
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    // The read already says the server refuses a health answer now: say so again, send nothing.
    if (this.healthClosed()) {
      this.refusal.set(healthClosedRefusal(this.subject()));
      this.summary().focus();
      return;
    }
    if (this.problemCount() > 0) {
      this.refusal.set(null);
      this.attempt.attempt();
      afterNextRender(
        () => this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        { injector: this.injector },
      );
      return;
    }

    const sent = withSavedHealth(
      mergeSteps(this.saved(), this.values(), [this.step()]),
      this.saved(),
      this.profile(),
    );
    const version = this.profile().version;
    this.busy.set(true);
    this.refusal.set(null);
    try {
      const complete = this.step() === 'start' ? toCompleteRequest(sent, version) : null;
      const outcome = complete
        ? await this.saver().complete(complete)
        : await this.saver().save(toUpdateRequest(sent, version));
      // The page closes the sheet when the workspace changes under a save: nothing left to tell.
      if (this.destroyed) return;
      if (outcome.ok) {
        this.closed.emit(true);
        return;
      }
      if (outcome.message === '') return;
      this.refusal.set(outcome.message);
      this.summary().focus();
    } finally {
      this.busy.set(false);
    }
  }
}
