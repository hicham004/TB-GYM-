import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  LOCALE_ID,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SheetForm } from '../../core/forms/sheet-form';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { SHEET_STYLES } from '../../ui/sheet-parts';
import { HouseProgramsApi } from './house-programs-api';
import {
  lastRunSentence,
  lastTimeWords,
  maxHelp,
  maxProblem,
  maxRefusal,
  TRAINEE_MAX_LIMIT,
  trainingMaxWords,
  type HouseProgram,
  type HouseProgramMax,
} from './house-programs.models';
import { MaxFromSet, workedOutLine, workOutName, type WorkedMax } from './max-from-set';
import { IntentIdempotencyKey } from './training-assignment-state';
import { unitLabel } from './training-program.models';

/** What the boxes hold for each lift: a number, or nothing (the box left empty). */
type Typed = Readonly<Record<string, number | null>>;

let nextLiftsId = 0;

/**
 * "Your best lifts" in the start sheet (the trainee fix plan's CX20b1; notes plan N9c4's typing, STR-021): T16b's
 * paragraph, then one box per lift the program reads, in the program's unit, never a kg/lb switch and never a
 * conversion. The sheet holds the form and its one button; this part says what is wrong (`problems`, `missing`, `check`)
 * and saves (`save`): only the lifts whose number changed are sent, one after the other, each under a key kept for that
 * lift and number while the sheet is open (CX20a4's STR-022), so a second tap or a retry writes one record. A box that
 * still holds the number on record is never checked, only a number typed. The server checks every number again and
 * decides whether typing is open (a Pro pass); the page reads its programs again after.
 *
 * Under each box, "Work it out from a recent set" (CX20b2, decision D18) opens `MaxFromSet` in place, one at a time: the
 * server works the set's estimate and training max out, and "Use" records both under a key kept here for that lift
 * and set, so the box then holds the training max as saved, with "Worked out today from 100 kg × 5." under it.
 *
 * For a program run to its end before (CX22c), a sentence over the boxes says whether its weights will be heavier, the
 * same or lighter than last time, and a box whose number differs from the last run's says "Last time 140 kg.". It
 * follows the boxes as they are typed. TB Gym fills in nothing and raises nothing (TRN-051): the boxes and the
 * calculator are the trainee's way to a heavier max.
 */
@Component({
  selector: 'app-house-program-maxes',
  imports: [Button, Control, Field, MaxFromSet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lifts" [attr.aria-labelledby]="titleId" data-lifts>
      <h3 class="lifts-title" [id]="titleId" i18n>Your best lifts</h3>
      <p class="muted" data-training-max-words>{{ words() }}</p>
      @if (lastRunWords(); as said) {
        <!-- A program run before (CX22c, L293): what its weights will be against last time, as the boxes are typed. -->
        <p data-last-run-words>{{ said }}</p>
      }
      <fieldset class="maxes">
        <legend class="tb-visually-hidden" i18n>
          Maxes for <bdi dir="auto">{{ program().name }}</bdi>
        </legend>
        @for (row of rows(); track row.max.exerciseId) {
          <div class="lift">
            <app-field
              [label]="row.max.exerciseName"
              [help]="row.help"
              [errors]="row.errors.length > 0 ? row.errors : null"
              [attr.data-max]="row.max.exerciseId"
              density="touch"
            >
              <div class="value-unit">
                <input
                  appControl
                  type="number"
                  inputmode="decimal"
                  step="any"
                  min="0"
                  [max]="limit()"
                  autocomplete="off"
                  [attr.name]="'max-' + row.max.exerciseId"
                  [value]="row.value ?? ''"
                  (input)="type(row.max.exerciseId, $any($event.target).valueAsNumber)"
                  (blur)="attempt.touch(row.key)"
                />
                <span class="unit">{{ unit() }}</span>
              </div>
            </app-field>
            <button
              appButton
              type="button"
              variant="text"
              class="work-out"
              [attr.aria-expanded]="openLift() === row.max.exerciseId"
              [attr.aria-controls]="
                openLift() === row.max.exerciseId ? panelId(row.max.exerciseId) : null
              "
              [attr.aria-label]="workOutName(row.max.exerciseName)"
              [attr.data-work-out]="row.max.exerciseId"
              (click)="toggle(row.max.exerciseId)"
              i18n
            >
              Work it out from a recent set
            </button>
            @if (openLift() === row.max.exerciseId) {
              <app-max-from-set
                [id]="panelId(row.max.exerciseId)"
                [lift]="row.max.exerciseId"
                [liftName]="row.max.exerciseName"
                [unit]="program().loadUnit"
                [key]="setKeyOf(row.max.exerciseId)"
                (used)="use(row.max.exerciseId, $event)"
                (closed)="closePanel()"
                (said)="panelSaid($event)"
                (stale)="stale.emit()"
                (busyChange)="panelBusy.set($event)"
              />
            }
          </div>
        }
      </fieldset>
    </section>
  `,
  styles: [
    SHEET_STYLES,
    `
      .lifts {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        min-inline-size: 0;
      }

      .lifts-title {
        color: var(--tb-ink);
        font-size: 1rem;
        font-weight: 600;
        margin: 0;
      }

      .maxes {
        border: 0;
        display: flex;
        flex-direction: column;
        gap: 1rem;
        margin: 0;
        min-inline-size: 0;
        padding: 0;
      }

      // The box, the text button under it, and the panel it opens, close together.
      .lift {
        align-items: start;
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        min-inline-size: 0;
      }

      .lift > app-field,
      .lift > app-max-from-set {
        align-self: stretch;
      }

      .work-out {
        max-inline-size: 100%;
        white-space: normal;
      }

      // Assign program's fixed-unit box (R2): the number, then the unit it is in, never a switch.
      .value-unit {
        align-items: center;
        grid-template-columns: minmax(0, 1fr) 2rem;
      }

      @media (max-width: 26rem) {
        .value-unit {
          grid-template-columns: minmax(0, 1fr) 2rem;
        }
      }

      .unit {
        color: var(--tb-muted);
        font-weight: 600;
      }
    `,
  ],
})
export class HouseProgramMaxes extends SheetForm {
  private readonly api = inject(HouseProgramsApi);
  private readonly locale = inject(LOCALE_ID);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly lifts = inject(Injector);

  /** The program the sheet opened with: a read again leaves the boxes alone. */
  readonly program = input.required<HouseProgram>();
  /** The house's day, never the browser's: where a max came from is said against it. */
  readonly today = input.required<string>();
  /** A lift was saved: the page's programs are out of date whatever happens next. */
  readonly savedSome = output<void>();
  /** The server said the page is out of date (no pass any more, Training closed, not the house's lift). */
  readonly stale = output<void>();
  /** A save is on its way: the sheet stays open until it answers. */
  readonly busyChange = output<boolean>();
  /** A refusal is said in the sheet's summary, which takes focus. */
  readonly refused = output<void>();

  protected readonly titleId = `house-program-lifts-${++nextLiftsId}`;
  protected readonly words = computed(() => trainingMaxWords(this.program().loadUnit));
  protected readonly unit = computed(() => unitLabel(this.program().loadUnit));
  /** The most a trainee may type in the program's unit, the number the words say too (T5b, X9). */
  protected readonly limit = computed(() => TRAINEE_MAX_LIMIT[this.program().loadUnit]);
  /** The maxes on record when the sheet opened: what the boxes start from. */
  private readonly onRecord = computed<Typed>(() =>
    Object.fromEntries(this.program().maxes.map((max) => [max.exerciseId, max.value])),
  );
  /** What the server holds for each lift, moved on as each one is saved. */
  private readonly saved = linkedSignal<Typed>(() => this.onRecord());
  private readonly typed = linkedSignal<Typed>(() => this.onRecord());
  /** The server's words for a lift it would not take, until that box is typed in again. */
  private readonly serverErrors = signal<Readonly<Record<string, string>>>({});
  /** One key per lift and number for the sheet's life: a second tap or a retry writes one record. */
  private readonly keys = new Map<string, IntentIdempotencyKey>();
  /** One key per lift and set for the sheet's life, for "Use" (CX20b2): one pair of records a set. */
  private readonly setKeys = new Map<string, IntentIdempotencyKey>();
  protected readonly workOutName = workOutName;
  /** The lift whose "Work it out from a recent set" is open; one at a time (the lead's call L194). */
  protected readonly openLift = signal<string | null>(null);
  /** The open panel's "Use" is on its way. */
  protected readonly panelBusy = signal(false);
  /** What "Use" recorded for each lift: the box's line says so while the box still holds it. */
  private readonly worked = signal<Readonly<Record<string, WorkedMax>>>({});

  protected readonly rows = computed(() =>
    this.program().maxes.map((max) => {
      const key = `max:${max.exerciseId}`;
      const value = this.typed()[max.exerciseId] ?? null;
      const kept = this.saved()[max.exerciseId] ?? null;
      const unit = this.program().loadUnit;
      // Every lift needs a number (the lead's call L186: an empty box says what a wrong one says), and only a number
      // typed is checked: the one on record, a coach's three decimals among them (STR-017), stops nothing.
      const problem =
        value === null
          ? maxProblem(Number.NaN, unit)
          : value === kept
            ? null
            : maxProblem(value, unit);
      const server = this.serverErrors()[max.exerciseId];
      const messages = problem ? [problem] : [];
      // An empty box is not yet wrong: it says so once "Start today" was pressed.
      const shown = value === null ? this.attempt.wasTried() : this.shows(key, messages);
      return {
        max,
        key,
        value,
        help: this.helpOf(max, value),
        problem,
        errors: server ? [server] : shown ? messages : [],
      };
    }),
  );
  /** What a second run's weights will be against the last run's maxes (CX22c, L293); null for a program not run before. */
  protected readonly lastRunWords = computed(() =>
    this.program().lastRun === null
      ? null
      : lastRunSentence(
          this.rows().map((row) => ({
            name: row.max.exerciseName,
            value: row.value,
            lastRunValue: row.max.lastRunValue,
          })),
        ),
  );
  /** How many lifts stop "Start today": an empty box, or a number typed the server would refuse. */
  readonly problems = computed(() => this.rows().filter((row) => row.problem !== null).length);
  /** How many lifts have no number. */
  readonly missing = computed(() => this.rows().filter((row) => row.value === null).length);
  /** "Start today" was pressed with a lift wrong: the summary points at the boxes. */
  readonly tried = this.attempt.wasTried;
  /** What a refused save said, for the sheet's summary; null while nothing was refused. */
  readonly said = computed(() => this.error());
  /** The lifts to send, in the program's order: a number typed that differs from the one on record. */
  private readonly changes = computed(() =>
    this.rows()
      .filter(
        (row) => row.value !== null && row.value !== (this.saved()[row.max.exerciseId] ?? null),
      )
      .map((row) => ({ exerciseId: row.max.exerciseId, value: row.value as number })),
  );

  constructor() {
    super();
    effect(() => this.dirtyChange.emit(this.changes().length > 0));
    effect(() => this.busyChange.emit(this.busy() || this.panelBusy()));
  }

  /** Shows every lift's sentence and puts focus on the first box that is wrong, never a field of an open panel. */
  check(): void {
    this.error.set(null);
    this.attempt.attempt();
    afterNextRender(
      () =>
        this.element.nativeElement
          .querySelector<HTMLElement>('app-field[data-max] [aria-invalid="true"]')
          ?.focus(),
      { injector: this.lifts },
    );
  }

  /**
   * Closes an open "Work it out from a recent set" (Escape closes it before the sheet), focus back on its lift's
   * button. True when one was open; a "Use" on its way keeps it open.
   */
  closePanel(): boolean {
    const open = this.openLift();
    if (open === null) return false;
    if (this.panelBusy()) return true;
    this.openLift.set(null);
    this.focusButton(open);
    return true;
  }

  /**
   * Sends each lift whose number changed, one after the other, after a fresh token. True once every one is saved (or
   * none changed); false on a refusal, which stays under its box or in `said`, and nothing more is sent.
   */
  async save(): Promise<boolean> {
    if (this.busy()) return false;
    const changes = this.changes();
    if (changes.length === 0) return true;
    const unit = this.program().loadUnit;
    let sending: string | null = null;
    return this.send(
      async (owner) => {
        for (const change of changes) {
          sending = change.exerciseId;
          const request = { exerciseId: change.exerciseId, value: change.value, unit };
          const idempotencyKey = this.keyOf(change.exerciseId).forPayload(request);
          await owner.wait(firstValueFrom(this.api.recordMax({ ...request, idempotencyKey })));
          // Saved: a second tap after a later lift's refusal never adds this one again.
          this.saved.update((saved) => ({ ...saved, [change.exerciseId]: change.value }));
          this.savedSome.emit();
        }
      },
      (error) => {
        const refused = maxRefusal(error);
        if (refused.newKey && sending !== null) this.keyOf(sending).complete();
        if (refused.stale) this.stale.emit();
        if (refused.field !== null && sending !== null) {
          this.serverErrors.update((errors) => ({
            ...errors,
            [sending as string]: refused.field!,
          }));
          return $localize`Check the max marked above.`;
        }
        return refused.message;
      },
    );
  }

  protected type(exerciseId: string, value: number): void {
    this.typed.update((typed) => ({ ...typed, [exerciseId]: Number.isNaN(value) ? null : value }));
    // The server's words were about what was there before: typing again forgets them.
    if (this.serverErrors()[exerciseId]) {
      const rest = { ...this.serverErrors() };
      delete rest[exerciseId];
      this.serverErrors.set(rest);
    }
  }

  /** The lift's button: opens its panel, closing any other (its numbers dropped), or closes its own. */
  protected toggle(exerciseId: string): void {
    if (this.panelBusy()) return;
    if (this.openLift() === exerciseId) {
      this.closePanel();
      return;
    }
    this.openLift.set(exerciseId);
  }

  /** "Use" recorded the pair: the box holds the training max as saved, and the panel closes. */
  protected use(exerciseId: string, worked: WorkedMax): void {
    this.panelBusy.set(false);
    this.saved.update((saved) => ({ ...saved, [exerciseId]: worked.value }));
    this.typed.update((typed) => ({ ...typed, [exerciseId]: worked.value }));
    this.worked.update((all) => ({ ...all, [exerciseId]: worked }));
    if (this.serverErrors()[exerciseId]) {
      const rest = { ...this.serverErrors() };
      delete rest[exerciseId];
      this.serverErrors.set(rest);
    }
    this.error.set(null);
    this.savedSome.emit();
    this.openLift.set(null);
    this.focusButton(exerciseId);
  }

  /** A refusal from the open panel is said in the sheet's summary, which takes focus, as a save's does. */
  protected panelSaid(message: string | null): void {
    this.error.set(message);
    if (message !== null) this.refused.emit();
  }

  protected panelId(exerciseId: string): string {
    return `${this.titleId}-set-${exerciseId}`;
  }

  protected setKeyOf(exerciseId: string): IntentIdempotencyKey {
    let key = this.setKeys.get(exerciseId);
    if (!key) {
      key = new IntentIdempotencyKey();
      this.setKeys.set(exerciseId, key);
    }
    return key;
  }

  private focusButton(exerciseId: string): void {
    afterNextRender(
      () =>
        this.element.nativeElement
          .querySelector<HTMLElement>(`[data-work-out="${exerciseId}"]`)
          ?.focus(),
      { injector: this.lifts },
    );
  }

  private keyOf(exerciseId: string): IntentIdempotencyKey {
    let key = this.keys.get(exerciseId);
    if (!key) {
      key = new IntentIdempotencyKey();
      this.keys.set(exerciseId, key);
    }
    return key;
  }

  /**
   * Where the box's number came from: worked out today while it still holds that number, else the record's line; then,
   * for a program run before, "Last time 140 kg." while the box holds another number than that run used (CX22c).
   */
  private helpOf(max: HouseProgramMax, value: number | null): string {
    const worked = this.worked()[max.exerciseId];
    const line =
      worked && value === worked.value
        ? workedOutLine(worked, this.program().loadUnit, this.locale)
        : maxHelp(max, this.today(), this.locale);
    const last = max.lastRunValue;
    if (this.program().lastRun === null || last === null || value === null || value === last) {
      return line;
    }
    return `${line} ${lastTimeWords(last, this.program().loadUnit, this.locale)}`;
  }
}
