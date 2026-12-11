import type { DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  LOCALE_ID,
  output,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import type { ClientSelfProfile } from '../../core/api/api.models';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import { Button } from '../../ui/button';
import { FormSummary } from '../../ui/form-summary';
import { modalFormId } from '../../ui/modal-footer';
import type { ModalSurface } from '../../ui/modal-surface';
import { UiSheet } from '../../ui/sheet';
import { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';
import { UiToast } from '../../ui/toast';
import { AnswerSheet, type AnswerSheetResult } from '../answers/answer-sheet';
import { questionWords } from '../answers/answers.models';
import { overFortyFiveLine, overFortyFiveWords } from './health-check.models';
import { HouseProgramMaxes } from './house-program-maxes-sheet';
import {
  lastStartLine,
  startDaysLine,
  type HouseProgram,
  type StartDays,
} from './house-programs.models';

/**
 * The start sheet (the trainee fix plan's CX20b1; the coachless plan's 3.5 "Starting a paid program" and 4.3 step 6),
 * opened from a card's "Start {program}" in place of Start's question. From the top: the days a start today would take
 * ("Your days: Thu and Sat", or the program's own with how many days it needs) with "Change", which opens the days
 * question in a sheet of its own over this one; the last day to start inside the plan; for a program worked out from
 * maxes, "Your best lifts" with T16b's paragraph and one box a lift, each with "Work it out from a recent set" (CX20b2);
 * the over-45 line (CX15); then "Start today" and "Not now". "Start today" saves each changed max under its key, then closes with `true`: the page's start goes on as
 * built (`HouseProgramStart`). Nothing here is a rule kept in the browser: the server decides whether a program can
 * start, which days it falls on, what a max may be and when its plan ends; the sheet prints what the read says.
 */
@Component({
  selector: 'app-house-program-start',
  imports: [AnswerSheet, Button, EntryActions, FormSummary, HouseProgramMaxes],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form
      [id]="formId"
      class="body"
      novalidate
      (submit)="$event.preventDefault(); go()"
      (keydown.escape)="escapeLifts($event)"
    >
      @if (daysLine(); as line) {
        <div class="days" data-start-days>
          <div class="days-row">
            <p class="days-line" data-days-line>{{ line.text }}</p>
            @if (line.change && profile()) {
              <button
                appButton
                type="button"
                variant="text"
                class="change"
                (click)="changeDays()"
                data-change-days
              >
                <ng-container i18n>Change</ng-container>
                <span class="tb-visually-hidden"> {{ changeName }}</span>
              </button>
            }
          </div>
          @if (line.sentence; as sentence) {
            <p class="muted" data-days-sentence>{{ sentence }}</p>
          }
        </div>
      }
      @if (lastLine(); as last) {
        <p data-last-start-line>{{ last }}</p>
      }
      @if (program().maxes.length > 0) {
        <app-house-program-maxes
          [program]="program()"
          [today]="today()"
          (dirtyChange)="dirtyChange.emit($event)"
          (busyChange)="setBusy($event)"
          (savedSome)="savedSome.emit()"
          (stale)="stale.emit()"
          (refused)="summary().focus()"
        />
      }
      @if (overFortyFive(); as note) {
        <p class="note" data-over-45>{{ note }}</p>
      }
      <app-form-summary>
        @if (lifts()?.said(); as said) {
          {{ said }}
        } @else if (lifts()?.tried() && (lifts()?.problems() ?? 0) > 0) {
          <ng-container i18n>Check the max marked above.</ng-container>
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="startLabel"
        [busyLabel]="savingLabel"
        [busy]="busy()"
        (notNow)="closed.emit(null)"
      />
    </form>

    <ng-template #daysSheet>
      @if (profile(); as own) {
        <app-answer-sheet
          key="days"
          [profile]="own"
          [weekStartsOn]="weekStartsOn()"
          (reread)="hold($event)"
          (busyChange)="daysBusy.set($event)"
          (closed)="daysClosed($event)"
        />
      }
    </ng-template>
  `,
  styles: [
    SHEET_STYLES,
    `
      .days {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
      }

      // The line takes the room and "Change" sits at its end; at 200% text or on a narrow phone "Change" wraps under it.
      .days-row {
        align-items: center;
        display: flex;
        flex-wrap: wrap;
        gap: 0.25rem 0.75rem;
        justify-content: space-between;
      }

      .days-line {
        flex: 1 1 12rem;
        font-weight: 600;
        min-inline-size: 0;
      }

      .note {
        border-inline-start: 3px solid var(--tb-line-strong);
        padding-inline-start: 0.75rem;
      }
    `,
  ],
})
export class HouseProgramStartSheet {
  private readonly self = inject(ClientSelfStore);
  private readonly sheets = inject(UiSheet);
  private readonly toast = inject(UiToast);
  private readonly locale = inject(LOCALE_ID);
  protected readonly summary = viewChild.required(FormSummary);
  private readonly daysTemplate = viewChild.required<TemplateRef<unknown>>('daysSheet');
  protected readonly lifts = viewChild(HouseProgramMaxes);
  private daysRef: DialogRef<unknown, ModalSurface> | null = null;
  private destroyed = false;

  /** The program the sheet opened with: its lifts stay as typed whatever the page reads again. */
  readonly program = input.required<HouseProgram>();
  /** The house's day the page read. */
  readonly today = input.required<string>();
  /** The newest read's days for this program; null after a read that failed, which would say the old days. */
  readonly days = input<StartDays | null>(null);
  /** The house week's first day, which orders the days question's letters; null starts them on Monday. */
  readonly weekStartsOn = input<string | null>(null);
  /** True to start now, every changed max saved; null when the trainee closed it with Not now. */
  readonly closed = output<true | null>();
  /** Whether a number is typed and not saved, which closing would lose. */
  readonly dirtyChange = output<boolean>();
  /** A save is on its way: the sheet stays open until it answers. */
  readonly busyChange = output<boolean>();
  /** A max was saved: the page's programs are out of date whatever happens next. */
  readonly savedSome = output<void>();
  /** The server said the page is out of date. */
  readonly stale = output<void>();
  /** The trainee's days changed through "Change": the page reads its programs again. */
  readonly daysChanged = output<void>();

  protected readonly formId = modalFormId('house-program-start');
  protected readonly startLabel = $localize`Start today`;
  protected readonly savingLabel = $localize`Saving…`;
  /** "Change your days", as Your answers names its own. */
  protected readonly changeName = $localize`your days`;
  protected readonly busy = signal(false);
  protected readonly daysBusy = signal(false);
  /** The own profile, read once for the space; null while not read or when the read failed. */
  protected readonly profile = signal<ClientSelfProfile | null>(null);

  protected readonly daysLine = computed(() => {
    const days = this.days();
    return days ? startDaysLine(days, this.locale) : null;
  });
  protected readonly lastLine = computed(() =>
    lastStartLine(this.program(), this.today(), this.locale),
  );
  /**
   * The over-45 line (CX15, the coachless plan's 3.10), under CX15's rule as the shelf applied it: a program worked out
   * from maxes, for a trainee the self-check asks, from their birth date and how long they trained.
   */
  protected readonly overFortyFive = computed(() => {
    const profile = this.profile();
    if (this.program().maxes.length === 0 || voiceOf(profile) !== 'trainee') return null;
    const history = {
      experience: profile?.answers?.experience ?? null,
      trainingBackground: profile?.trainingBackground ?? null,
    };
    return overFortyFiveLine(profile?.birthDate, history, this.today(), true)
      ? overFortyFiveWords()
      : null;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      // The days question closes with the sheet it was opened from.
      this.daysRef?.close();
    });
    void this.self
      .read()
      .catch(() => null)
      .then((profile) => {
        if (!this.destroyed && profile !== null) this.profile.set(profile);
      });
  }

  protected setBusy(busy: boolean): void {
    this.busy.set(busy);
    this.busyChange.emit(busy);
  }

  /** "Start today": every lift needs a number, each changed one is saved, then the sheet closes to start. */
  protected async go(): Promise<void> {
    if (this.busy()) return;
    const lifts = this.lifts();
    if (lifts) {
      if (lifts.problems() > 0) {
        lifts.check();
        return;
      }
      if (!(await lifts.save())) {
        if (!this.destroyed) this.summary().focus();
        return;
      }
    }
    if (!this.destroyed) this.closed.emit(true);
  }

  /** Escape closes an open "Work it out from a recent set" first; with none open the sheet asks as it does. */
  protected escapeLifts(event: Event): void {
    if (!this.lifts()?.closePanel()) return;
    event.stopPropagation();
    event.preventDefault();
  }

  /** "Change": the days question in a sheet of its own over this one (the lead's call L189). */
  protected changeDays(): void {
    if (this.profile() === null) return;
    this.daysRef?.close();
    this.daysBusy.set(false);
    const ref = this.sheets.open(this.daysTemplate(), {
      title: questionWords('days'),
      closeLabel: $localize`Close`,
      // A save on its way answers into the open sheet; it holds only taps, so otherwise it closes at once.
      canClose: () => !this.daysBusy(),
    });
    this.daysRef = ref;
    ref.closed.subscribe(() => {
      if (this.daysRef === ref) this.daysRef = null;
      this.daysBusy.set(false);
    });
  }

  /** A profile read again after a conflict in the days question: the space's shared read holds it. */
  protected hold(profile: ClientSelfProfile): void {
    this.self.accept(profile);
    this.profile.set(profile);
  }

  protected daysClosed(result: AnswerSheetResult): void {
    this.daysRef?.close();
    if (!result.saved || result.profile === null) return;
    this.hold(result.profile);
    this.toast.show($localize`Your answer was saved.`, { tone: 'success' });
    this.daysChanged.emit();
  }
}
