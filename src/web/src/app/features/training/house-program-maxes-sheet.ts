import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  LOCALE_ID,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SheetForm } from '../../core/forms/sheet-form';
import { Control, Field } from '../../ui/field';
import { SHEET_STYLES } from '../../ui/sheet-parts';
import { HouseProgramsApi } from './house-programs-api';
import {
  maxHelp,
  maxProblem,
  maxRefusal,
  TRAINEE_MAX_LIMIT,
  trainingMaxWords,
  type HouseProgram,
  type HouseProgramMax,
} from './house-programs.models';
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
 */
@Component({
  selector: 'app-house-program-maxes',
  imports: [Control, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lifts" [attr.aria-labelledby]="titleId" data-lifts>
      <h3 class="lifts-title" [id]="titleId" i18n>Your best lifts</h3>
      <p class="muted" data-training-max-words>{{ words() }}</p>
      <fieldset class="maxes">
        <legend class="tb-visually-hidden" i18n>
          Maxes for <bdi dir="auto">{{ program().name }}</bdi>
        </legend>
        @for (row of rows(); track row.max.exerciseId) {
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
        help: this.helpOf(max),
        problem,
        errors: server ? [server] : shown ? messages : [],
      };
    }),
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
    effect(() => this.busyChange.emit(this.busy()));
  }

  /** Shows every lift's sentence and puts focus on the first box that is wrong. */
  check(): void {
    this.refuse();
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

  private keyOf(exerciseId: string): IntentIdempotencyKey {
    let key = this.keys.get(exerciseId);
    if (!key) {
      key = new IntentIdempotencyKey();
      this.keys.set(exerciseId, key);
    }
    return key;
  }

  private helpOf(max: HouseProgramMax): string {
    return maxHelp(max, this.today(), this.locale);
  }
}
