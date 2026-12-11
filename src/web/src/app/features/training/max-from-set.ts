import { formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import type {
  OneRepMaxEstimateView,
  PreviewOwnMaxFromSetRequest,
  TrainingLoadUnit,
} from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { SHEET_STYLES } from '../../ui/sheet-parts';
import { HouseProgramsApi } from './house-programs-api';
import { maxProblem, maxRefusal, maxValue, TRAINEE_MAX_LIMIT } from './house-programs.models';
import type { IntentIdempotencyKey } from './training-assignment-state';
import { unitLabel } from './training-program.models';

/** How long typing pauses before the server is asked, as the coach's "Record a max" waits (`record-max-sheet.ts`). */
export const FROM_SET_PAUSE_MS = 300;

/** The most reps a set may hold to give a max (STR-017): past 10 an estimate from reps is too rough. */
const MOST_REPS = 10;

/** What "Use" recorded: the training max the box then holds, and the set it was worked out from. */
export interface WorkedMax {
  readonly value: number;
  readonly load: number;
  readonly repetitions: number;
}

/**
 * "Work it out from a recent set, Back squat": the lift's button and its panel are named alike, the button's visible words
 * first (the lead's call L190).
 */
export function workOutName(lift: string): string {
  return $localize`Work it out from a recent set, ${lift}:lift:`;
}

/** A training max written whole, three decimals at most, since it is the number the box then holds: "107.625 kg". */
export function wholeMax(value: number, unit: TrainingLoadUnit, locale: string): string {
  return `${formatNumber(value, locale, '1.0-3')} ${unitLabel(unit)}`;
}

/**
 * T16b's sentence from the server's answer, in the program's unit whatever the answer holds (STR-021): "Estimated max
 * 116.67 kg. Training max at 90%: 105 kg." Both numbers and the percent are the server's; the browser works out none.
 */
export function fromSetSentence(
  view: OneRepMaxEstimateView,
  unit: TrainingLoadUnit,
  locale: string,
): string | null {
  const share = view.trainingMax;
  if (!share) return null;
  const estimate = maxValue(Number(view.estimate), unit, locale);
  const percent = formatNumber(Number(share.percent), locale, '1.0-2');
  const max = wholeMax(Number(share.value), unit, locale);
  return $localize`Estimated max ${estimate}:estimate:. Training max at ${percent}:percent:%: ${max}:trainingMax:.`;
}

/** The line under a box "Use" filled (the lead's call L192): "Worked out today from 100 kg × 5." */
export function workedOutLine(worked: WorkedMax, unit: TrainingLoadUnit, locale: string): string {
  const load = maxValue(worked.load, unit, locale);
  return $localize`Worked out today from ${load}:load: × ${worked.repetitions}:reps:.`;
}

/** What is wrong with a set's weight, checked as the server checks it, in its own words; null when it may be sent. */
export function setLoadProblem(
  load: number | null,
  unit: TrainingLoadUnit,
  locale: string,
): string | null {
  if (load === null || maxProblem(load, unit) === null) return null;
  const most = maxValue(TRAINEE_MAX_LIMIT[unit], unit, locale);
  return $localize`Enter a weight above 0 and at most ${most}:most:, with two decimals at most.`;
}

/** A whole count from 1 to 10 (the lead's call L193); null when it may be sent or nothing is typed. */
export function setRepsProblem(repetitions: number | null): string | null {
  if (repetitions === null) return null;
  return Number.isInteger(repetitions) && repetitions >= 1 && repetitions <= MOST_REPS
    ? null
    : $localize`Enter 1 to 10 reps.`;
}

/** The server's words for a field it would not take (400), under the field they name. */
interface FieldWords {
  readonly load: string | null;
  readonly repetitions: string | null;
}

function firstWords(errors: Record<string, unknown>, ...names: string[]): string | null {
  for (const name of names) {
    const value = errors[name];
    const first = Array.isArray(value) ? (value as unknown[])[0] : null;
    if (typeof first === 'string' && first.trim()) return first;
  }
  return null;
}

/** A 400 whose words belong under "Weight" or "Reps"; null for any other refusal. */
function fieldWordsOf(error: unknown): FieldWords | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return null;
  const body = (error.error ?? null) as { errors?: unknown } | null;
  if (typeof body?.errors !== 'object' || body.errors === null) return null;
  const errors = body.errors as Record<string, unknown>;
  const words = {
    load: firstWords(errors, 'load', 'Load'),
    repetitions: firstWords(errors, 'repetitions', 'Repetitions'),
  };
  return words.load || words.repetitions ? words : null;
}

/** A set the server may be asked about: a weight and reps it would take, in the program's unit. */
type SetAsk = PreviewOwnMaxFromSetRequest & { readonly load: number; readonly repetitions: number };

/** The numbers asked, as one key: an answer counts only for the numbers on screen. */
const askKey = (ask: SetAsk) => `${ask.load}|${ask.repetitions}|${ask.unit}`;

/**
 * "Work it out from a recent set" (the trainee fix plan's CX20b2; decision D18, STR-023): a panel in place under a lift
 * of the start sheet (the lead's call L194). The trainee types a set's weight, in the program's unit, and its reps; once
 * typing pauses the server's preview works the estimate and the training max at 90% out (Epley v1, TrainingMaxShare
 * v1) and records nothing. "Use {max}" records both under a key kept for that lift and set (STR-022), so a second tap or
 * a retry writes one pair, and gives the box the training max as saved. The numbers here are scratch: closing drops
 * them. Every number shown is the server's; the browser checks only what it would refuse to send.
 */
@Component({
  selector: 'app-max-from-set',
  imports: [Button, Control, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'group',
    '[attr.aria-label]': 'groupName()',
    '(keydown.escape)': 'escape($event)',
    'data-from-set': '',
  },
  template: `
    <div class="fields">
      <app-field [label]="weightLabel" [errors]="loadErrors()" density="touch">
        <div class="value-unit">
          <input
            #weight
            appControl
            type="number"
            inputmode="decimal"
            step="any"
            min="0"
            autocomplete="off"
            [attr.name]="'set-load-' + lift()"
            [value]="load() ?? ''"
            (input)="typeLoad($any($event.target).valueAsNumber)"
            (keydown.enter)="$event.preventDefault()"
          />
          <span class="unit">{{ unitWord() }}</span>
        </div>
      </app-field>
      <app-field [label]="repsLabel" [help]="repsHelp" [errors]="repsErrors()" density="touch">
        <input
          appControl
          type="number"
          inputmode="numeric"
          step="1"
          min="1"
          max="10"
          autocomplete="off"
          class="reps"
          [attr.name]="'set-reps-' + lift()"
          [value]="repetitions() ?? ''"
          (input)="typeReps($any($event.target).valueAsNumber)"
          (keydown.enter)="$event.preventDefault()"
        />
      </app-field>
    </div>
    <p class="worked" aria-live="polite" data-from-set-result>
      @switch (state()) {
        @case ('working') {
          <span class="muted" i18n>Working it out…</span>
        }
        @case ('ready') {
          {{ sentence() }}
        }
        @case ('failed') {
          {{ failed() }}
        }
      }
    </p>
    <div class="actions">
      @if (useLabel(); as label) {
        <button
          appButton
          type="button"
          variant="outlined"
          class="use"
          [loading]="busy()"
          (click)="use()"
          data-use-max
        >
          {{ label }}
        </button>
      }
      <button appButton type="button" variant="text" (click)="close()" data-close-from-set>
        <ng-container i18n>Close</ng-container>
      </button>
    </div>
  `,
  styles: [
    SHEET_STYLES,
    `
      :host {
        background: var(--tb-surface-2);
        border-radius: var(--tb-radius-control);
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        min-inline-size: 0;
        // Narrower sides on a small phone, so the Weight box keeps its digits clear of the arrows at 200% text.
        padding: 0.75rem min(0.875rem, 3vw);
      }

      // Side by side on a phone; at 200% text each field takes the row.
      .fields {
        display: grid;
        gap: 0.75rem;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
      }

      // The unit stays beside its box, even on a phone.
      .value-unit {
        align-items: center;
        grid-template-columns: minmax(0, 1fr) auto;
      }

      .unit {
        color: var(--tb-muted);
        font-weight: 600;
      }

      // Empty, the live region takes no room but stays in the accessibility tree, registered before anything lands in
      // it (as the form summary does).
      .worked:empty {
        block-size: 1px;
        clip-path: inset(50%);
        inline-size: 1px;
        overflow: hidden;
        position: absolute;
        white-space: nowrap;
      }

      .worked {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
      }

      .actions {
        align-items: center;
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem 0.75rem;
      }

      .use {
        max-inline-size: 100%;
      }
    `,
  ],
})
export class MaxFromSet {
  private readonly api = inject(HouseProgramsApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly weight = viewChild.required<ElementRef<HTMLInputElement>>('weight');

  /** The lift the set is for, by id. */
  readonly lift = input.required<string>();
  /** Its name, which names the panel. */
  readonly liftName = input.required<string>();
  /** The program's unit: both fields and every sentence are in it, never converted. */
  readonly unit = input.required<TrainingLoadUnit>();
  /** The key the start sheet keeps for this lift's sets: one pair of records a set, whatever is tapped. */
  readonly key = input.required<IntentIdempotencyKey>();
  /** "Use" was recorded: the box takes the training max as saved. */
  readonly used = output<WorkedMax>();
  /** Close, or Escape inside the panel. */
  readonly closed = output<void>();
  /** Words for the sheet's summary (a refusal that is not about a field), or null to clear it. */
  readonly said = output<string | null>();
  /** The server said the page's programs are out of date. */
  readonly stale = output<void>();
  /** "Use" is on its way: the sheet stays open and Start today waits. */
  readonly busyChange = output<boolean>();

  protected readonly weightLabel = $localize`Weight`;
  protected readonly repsLabel = $localize`Reps`;
  protected readonly repsHelp = $localize`A set of 1 to 10 reps.`;
  protected readonly groupName = computed(() => workOutName(this.liftName()));
  protected readonly unitWord = computed(() => unitLabel(this.unit()));

  protected readonly load = signal<number | null>(null);
  protected readonly repetitions = signal<number | null>(null);
  protected readonly busy = signal(false);

  private readonly loadProblem = computed(() =>
    setLoadProblem(this.load(), this.unit(), this.locale),
  );
  private readonly repsProblem = computed(() => setRepsProblem(this.repetitions()));
  /** What the server is asked now, or null while a field is empty or holds what it would refuse. */
  private readonly ask = computed<SetAsk | null>(() => {
    const load = this.load();
    const repetitions = this.repetitions();
    if (load === null || repetitions === null || this.loadProblem() || this.repsProblem()) {
      return null;
    }
    return { load, repetitions, unit: this.unit() };
  });
  private readonly askedKey = computed(() => {
    const ask = this.ask();
    return ask ? askKey(ask) : null;
  });

  /** The server's last answer, kept with the numbers it answered, so changed numbers never show an old one. */
  private readonly answered = signal<{ key: string; view: OneRepMaxEstimateView } | null>(null);
  /** The server's words for a field, for the numbers it answered. */
  private readonly refusedFields = signal<{ key: string; words: FieldWords } | null>(null);
  /** A preview that failed for the numbers on screen: a lost connection or a server fault, in words. */
  private readonly failure = signal<{ key: string; message: string } | null>(null);
  /** A refusal said in the sheet's summary for the numbers on screen: nothing more is said here. */
  private readonly toldAbove = signal<string | null>(null);

  private readonly current = computed(() => {
    const answer = this.answered();
    return answer && answer.key === this.askedKey() ? answer.view : null;
  });
  private readonly fieldsRefused = computed(() => {
    const refused = this.refusedFields();
    return refused && refused.key === this.askedKey() ? refused.words : null;
  });
  protected readonly state = computed<'idle' | 'working' | 'ready' | 'failed'>(() => {
    const key = this.askedKey();
    if (key === null || this.fieldsRefused() || this.toldAbove() === key) return 'idle';
    if (this.current()) return 'ready';
    return this.failure()?.key === key ? 'failed' : 'working';
  });
  protected readonly sentence = computed(() => {
    const view = this.current();
    return view ? fromSetSentence(view, this.unit(), this.locale) : null;
  });
  protected readonly failed = computed(() => this.failure()?.message ?? null);
  /** "Use 105 kg": only for an answer with a training max, and none while a field is refused. */
  protected readonly useLabel = computed(() => {
    const share = this.state() === 'ready' ? this.current()?.trainingMax : null;
    return share
      ? $localize`Use ${wholeMax(Number(share.value), this.unit(), this.locale)}:max:`
      : null;
  });
  protected readonly loadErrors = computed(() => {
    const words = this.fieldsRefused()?.load ?? this.loadProblem();
    return words ? [words] : null;
  });
  protected readonly repsErrors = computed(() => {
    const words = this.fieldsRefused()?.repetitions ?? this.repsProblem();
    return words ? [words] : null;
  });

  constructor() {
    effect(() => this.busyChange.emit(this.busy()));
    // Asks the server once typing pauses; newer numbers replace an answer still on its way (one lane).
    effect((onCleanup) => {
      const ask = this.ask();
      const key = this.askedKey();
      if (ask === null || key === null || untracked(() => this.answered()?.key) === key) return;
      const timer = setTimeout(() => void this.preview(ask, key), FROM_SET_PAUSE_MS);
      onCleanup(() => clearTimeout(timer));
    });
    afterNextRender(() => this.weight().nativeElement.focus(), { injector: this.injector });
  }

  protected typeLoad(value: number): void {
    this.load.set(Number.isNaN(value) ? null : value);
    this.forgetFailure();
  }

  protected typeReps(value: number): void {
    this.repetitions.set(Number.isNaN(value) ? null : value);
    this.forgetFailure();
  }

  /** What failed was about the numbers before: typing asks again, even for the same numbers typed back. */
  private forgetFailure(): void {
    this.failure.set(null);
    this.toldAbove.set(null);
  }

  /** Escape closes the panel before the sheet around it, as the kit's select closes its list first. */
  protected escape(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.close();
  }

  /** Closes the panel, dropping its numbers; a "Use" on its way is answered first. */
  protected close(): void {
    if (this.busy()) return;
    this.closed.emit();
  }

  private preview(ask: SetAsk, key: string): Promise<void> {
    return this.scope.run('preview', async (owner) => {
      try {
        // The preview is a POST like every other and checks the token (audit SEC-4).
        await owner.wait(this.csrf.refresh());
        const view = await owner.wait(firstValueFrom(this.api.previewFromSet(ask)));
        this.answered.set({ key, view });
      } catch (error) {
        if (!owner.current) return;
        this.refuse(error, key, $localize`The estimate could not be worked out. Try again.`);
      }
    });
  }

  /** "Use {max}": records the estimate and the training max from the set, under the lift's key for that set. */
  protected async use(): Promise<void> {
    const ask = this.ask();
    const key = this.askedKey();
    if (this.busy() || ask === null || key === null || this.state() !== 'ready') return;
    const request = {
      exerciseId: this.lift(),
      load: ask.load,
      repetitions: ask.repetitions,
      unit: ask.unit,
    };
    await this.scope.run('use', async (owner) => {
      this.busy.set(true);
      this.said.emit(null);
      try {
        await owner.wait(this.csrf.refresh());
        const idempotencyKey = this.key().forPayload(request);
        const answer = await owner.wait(
          firstValueFrom(this.api.recordFromSet({ ...request, idempotencyKey })),
        );
        if (!answer.trainingMax) {
          throw new Error('A max from a set came back without its training max.');
        }
        this.used.emit({
          value: Number(answer.trainingMax.value),
          load: request.load,
          repetitions: request.repetitions,
        });
      } catch (error) {
        if (!owner.current) return;
        this.refuse(error, key, null);
      } finally {
        if (owner.current) this.busy.set(false);
      }
    });
  }

  /**
   * A refusal where it belongs: a field's words under that field; a lost plan, Training closed or a lift no longer the
   * house's in the sheet's summary, as typing a max says them (`maxRefusal`), with the page's read out of date; a key
   * spent on another set as a lost connection, the next tap under a new key. `fallback` is the preview's own failure,
   * said here in the panel; a "Use" that failed is said in the summary, with the panel and its numbers kept.
   */
  private refuse(error: unknown, key: string, fallback: string | null): void {
    const fields = fieldWordsOf(error);
    if (fields) {
      this.refusedFields.set({ key, words: fields });
      return;
    }
    const refused = maxRefusal(error);
    if (refused.newKey) this.key().complete();
    if (refused.stale) this.stale.emit();
    if (fallback !== null && !refused.stale && !refused.newKey) {
      this.failure.set({ key, message: apiErrorMessage(error, fallback) });
      return;
    }
    this.toldAbove.set(refused.stale ? key : null);
    this.said.emit(refused.message);
  }
}
