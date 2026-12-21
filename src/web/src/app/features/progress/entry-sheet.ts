import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormAttempt } from '../../core/forms/form-attempt';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import type { IsoDate } from '../../ui/calendar';
import { Control, Field, type FieldDensity } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { modalFormId } from '../../ui/modal-footer';
import { BodyDataYes, type BodyDataAnswer } from './body-data-yes';
import { ProgressEntriesApi } from './progress-entries-api';
import {
  BODY_DATA_CONSENT_REQUIRED,
  blockedProgressSentence,
  CLIENT_ENTERED,
  entryRefusal,
  isStale,
  REASON_LIMIT,
  refusalOf,
  type Audience,
  type ReasonPick,
  type RefusalContext,
} from './progress-entries.models';

/**
 * The part every weigh-in, measurement and photo sheet shares (R5.3c): the writes belong to the
 * workspace they started in, a refusal stays on screen in words with what was typed kept, and a
 * change that happened while the sheet was open says so and asks the page to read its list again.
 * Each sheet decides what it asks for; the server decides whether it may. A sheet holds one
 * `<app-form-summary>` above its actions, where a refusal is said (ARCHITECTURE §8).
 */
@Directive()
export abstract class EntrySheet {
  protected readonly entries = inject(ProgressEntriesApi);
  protected readonly csrf = inject(CsrfService);
  protected readonly tenants = inject(TenantStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly summary = viewChild(FormSummary);
  /** The body-data yes, in the sheets that log a new weigh-in, measurement or photo while they ask (CX43b). */
  private readonly bodyDataYes = viewChild(BodyDataYes);
  private askingYes = false;
  /** A write started in one workspace is dropped, never sent to or answered into another (ADR 0026). */
  protected readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /** The client a coach is entering for; null on the client's own page. */
  readonly clientId = input<string | null>(null);
  readonly audience = input.required<Audience>();
  /** Today in the coaching space, never the browser's. */
  readonly today = input.required<IsoDate>();
  readonly firstDay = input<number | null>(null);
  /** The entry changed under the person: the page reads its list again. */
  readonly stale = output<void>();
  /** Whether something has been typed that closing would lose. */
  readonly dirtyChange = output<boolean>();

  protected readonly attempt = new FormAttempt();
  /** The form's `id`, which the submit button in the sheet's footer names. */
  protected readonly formId = modalFormId('entry-form');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /**
   * The boxes' size: a thumb's, with text an iPhone does not zoom into, on the client's own page; the
   * coach's sheets keep the standard size their desk reads (T5b, X8).
   */
  protected readonly density = computed<FieldDensity>(() =>
    this.audience().coach ? 'standard' : 'touch',
  );
  /**
   * Whether a new entry asks the body-data yes (the trainee fix plan's CX43b, PRG-017): the person's own sheet in TB
   * Gym's own space. A coach's sheet never asks, and the house's staff read the server's sentence in its summary.
   */
  protected readonly asksBodyData = computed(
    () => this.clientId() === null && this.tenants.selectedMembership()?.isHouse === true,
  );

  protected shows(field: string, messages: readonly string[]): boolean {
    return this.attempt.shows(field, messages);
  }

  /**
   * A refused submit: every message shows, the summary points at them in place of the server's last
   * word, and the first box that is wrong takes focus; the summary does when no box is (nothing
   * entered yet, say).
   */
  protected refuse(): void {
    this.error.set(null);
    this.attempt.attempt();
    afterNextRender(
      () => {
        const wrong = this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (wrong) wrong.focus();
        else this.focusSummary();
      },
      { injector: this.injector },
    );
  }

  /** The server refused: its words are in the summary, which takes focus. */
  protected focusSummary(): void {
    this.summary()?.focus();
  }

  /** Save sits in the sheet's footer, outside the form, and names it. */
  private focusSave(): void {
    this.host.nativeElement.ownerDocument
      .querySelector<HTMLElement>(`button[type="submit"][form="${this.formId}"]`)
      ?.focus();
  }

  /**
   * What a refusal is read with: the sheet's own context and, for a coach, why a blocked client's
   * entries are refused (critique B6), so a 403 says so instead of "Try again".
   */
  protected refusalContext(context: RefusalContext = {}): RefusalContext {
    const audience = this.audience();
    return audience.coach
      ? { ...context, blocked: blockedProgressSentence(audience.firstName) }
      : context;
  }

  /**
   * Before a new entry is sent (CX43b): asks the body-data yes while this sheet asks and its read said it is due.
   * True to send. Not now or a yes that could not be recorded says so in the summary, and nothing is sent.
   */
  protected async yesBeforeSave(): Promise<boolean> {
    const yes = this.bodyDataYes();
    if (!yes || !this.asksBodyData()) return true;
    if (this.askingYes) return false;
    this.askingYes = true;
    try {
      return this.heard(await yes.beforeSave(), null);
    } finally {
      this.askingYes = false;
    }
  }

  /** Whether the server refused a new entry for want of the yes, on a sheet that may ask it now. */
  protected wantsYes(error: unknown): boolean {
    const { status, code } = refusalOf(error);
    return (
      status === 409 &&
      code === BODY_DATA_CONSENT_REQUIRED &&
      this.asksBodyData() &&
      this.bodyDataYes() !== undefined
    );
  }

  /**
   * The server refused for want of the yes (a version published while the sheet was open): asks, reading the version
   * first. True to send once more; otherwise the summary says why nothing was kept, the server's `refusal` when the
   * version could not be read.
   */
  protected async yesAfterRefusal(refusal: string): Promise<boolean> {
    const yes = this.bodyDataYes();
    if (!yes) return false;
    return this.heard(await yes.ask(), refusal);
  }

  private heard(answer: BodyDataAnswer, refusal: string | null): boolean {
    switch (answer) {
      case 'yes':
        return true;
      case 'notNow':
        this.error.set($localize`Nothing is kept until you say yes.`);
        this.focusSave();
        return false;
      case 'failed':
        this.error.set($localize`Your answer couldn’t be saved, so nothing was kept. Try again.`);
        this.focusSummary();
        return false;
      case 'unread':
        this.error.set(refusal);
        this.focusSummary();
        return false;
    }
  }

  /**
   * Sends one new weigh-in (CX43b): the body-data yes first while it is due, and on the server's 409 for want of it the
   * question, then the same entry once more after a yes. Answers true when the entry was kept.
   */
  protected async keep(
    work: (owner: TenantOperation) => Promise<void>,
    fallback: string,
    context: RefusalContext = {},
  ): Promise<boolean> {
    // A sheet that does not ask sends at once, as before.
    if (this.asksBodyData() && !(await this.yesBeforeSave())) return false;
    let wanted: unknown = null;
    const kept = await this.send(work, fallback, context, (error) => {
      if (!this.wantsYes(error)) return false;
      wanted = error;
      return true;
    });
    if (kept || wanted === null) return kept;
    if (!(await this.yesAfterRefusal(entryRefusal(wanted, fallback)))) return false;
    return this.send(work, fallback, context);
  }

  /**
   * Runs one write: a fresh CSRF token first, the answer ignored if the workspace changed, a refusal
   * kept on screen. Answers true when the write was made. A refusal `held` returns true for is left to the caller.
   */
  protected send(
    work: (owner: TenantOperation) => Promise<void>,
    fallback: string,
    context: RefusalContext = {},
    held: (error: unknown) => boolean = () => false,
  ): Promise<boolean> {
    return this.scope.run(
      'send',
      async (owner) => {
        this.busy.set(true);
        this.error.set(null);
        try {
          await owner.wait(this.csrf.refresh());
          await owner.wait(work(owner));
          return true;
        } catch (error) {
          if (!owner.current || held(error)) return false;
          this.error.set(entryRefusal(error, fallback, this.refusalContext(context)));
          // A stale list reads again: the entry changed, or the client made it theirs since (F6).
          if (isStale(error) || refusalOf(error).code === CLIENT_ENTERED) this.stale.emit();
          this.focusSummary();
          return false;
        } finally {
          if (owner.current) this.busy.set(false);
        }
      },
      false,
    );
  }
}

// The sheet's foot and look moved to the kit (R5.3d) so the nutrition sheets share them.
export { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';

let nextReasonGroup = 0;

/**
 * "What was wrong?": the commonest reasons one tap away and "Something else" typed. The server keeps
 * a reason with every correction and removal, so it is asked for once, in words, and never as a blank box.
 */
@Component({
  selector: 'app-reason-picker',
  imports: [Control, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="choices">
      <legend>{{ label() }}</legend>
      @for (option of picks(); track option.key) {
        <label class="choice" [class.chosen]="pick()?.key === option.key">
          <input
            type="radio"
            [name]="group"
            [value]="option.key"
            [checked]="pick()?.key === option.key"
            [attr.aria-invalid]="chooseError() ? 'true' : null"
            [attr.aria-describedby]="chooseError() ? errorId : null"
            (change)="choose(option)"
          />
          <span>{{ option.label }}</span>
        </label>
      }
      @if (chooseError(); as message) {
        <p class="problem" [id]="errorId">{{ message }}</p>
      }
    </fieldset>
    @if (pick()?.text === null) {
      <app-field [label]="otherLabel" [errors]="typedErrors()" [density]="density()">
        <textarea
          appControl
          rows="2"
          dir="auto"
          [attr.maxlength]="limit"
          [value]="typed()"
          (input)="typed.set($any($event.target).value)"
          (blur)="touched.emit()"
        ></textarea>
      </app-field>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    fieldset {
      border: 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin: 0;
      min-inline-size: 0;
      padding: 0;
    }

    legend {
      color: var(--tb-ink);
      font-size: 0.875rem;
      font-weight: 600;
      margin-block-end: 0.5rem;
      padding: 0;
    }

    .choice {
      align-items: center;
      background: var(--tb-surface);
      border: 1px solid var(--tb-line-strong);
      border-radius: var(--tb-radius-control);
      cursor: pointer;
      display: flex;
      gap: 0.625rem;
      min-block-size: 2.75rem;
      padding: 0.5rem 0.875rem;
    }

    .choice:hover {
      border-color: var(--tb-ink);
    }

    .choice.chosen {
      background: var(--tb-accent-soft);
      border-color: var(--tb-accent-ink);
    }

    .choice:has(input:focus-visible) {
      outline: 2px solid var(--tb-focus);
      outline-offset: 2px;
    }

    input[type='radio'] {
      accent-color: var(--tb-accent-ink);
      block-size: 1.125rem;
      flex: none;
      inline-size: 1.125rem;
      margin: 0;
    }

    span {
      overflow-wrap: anywhere;
    }

    .problem {
      color: var(--tb-danger);
      font-size: 0.875rem;
      margin: 0;
    }
  `,
})
export class ReasonPicker {
  readonly label = input.required<string>();
  readonly picks = input.required<readonly ReasonPick[]>();
  /** What the person chose, and what they typed for "Something else". */
  readonly pick = model<ReasonPick | null>(null);
  readonly typed = model('');
  /** The messages due on screen now. */
  readonly errors = input<readonly string[] | null>(null);
  /** The sheet's box size, so "Something else" matches the boxes above it (T5b). */
  readonly density = input<FieldDensity>('standard');
  readonly touched = output<void>();

  protected readonly group = `tb-reason-${++nextReasonGroup}`;
  protected readonly errorId = `${this.group}-error`;
  protected readonly limit = REASON_LIMIT;
  protected readonly otherLabel = $localize`What was wrong?`;
  protected readonly chooseError = computed(() =>
    this.pick() === null ? (this.errors()?.[0] ?? null) : null,
  );
  protected readonly typedErrors = computed(() => (this.pick() === null ? null : this.errors()));

  protected choose(option: ReasonPick): void {
    this.pick.set(option);
  }
}
