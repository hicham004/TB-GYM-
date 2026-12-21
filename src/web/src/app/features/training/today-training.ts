import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { ClientDayStore, type PlayerWord } from '../../core/client-day/client-day.store';
import { DatePipe, DecimalPipe, NgTemplateOutlet, formatDate, formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  TemplateRef,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import type { DialogRef } from '@angular/cdk/dialog';
import {
  ActivatedRoute,
  NavigationCancel,
  NavigationError,
  Router,
  RouterLink,
} from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, type Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import {
  ClientSelfStore,
  type ClientVoice,
  voiceOf,
} from '../../core/client-self/client-self.store';
import { apiErrorMessage } from '../../core/api/api-error';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import { AuthStore } from '../../core/auth/auth.store';
import type {
  ClientExerciseView,
  ClientSetView,
  ClientTrainingDayResult,
  ClientWorkoutView,
  DayOfWeek,
  MediaAccessView,
  OwnWorkoutView,
  PreviousExercisePerformanceView,
  PreviousSetPerformanceView,
  SetLogging,
  TrainingLoadUnit,
  WorkoutExecutionView,
  WorkoutFinishSummaryView,
  WorkoutSetSaveView,
} from '../../core/api/generated';
import type { HoldsUnsavedWork, LeaveReason } from '../../core/forms/leave-guard';
import { UnsavedWork } from '../../core/forms/unsaved-work';
import { workoutStatusLabel } from '../../core/i18n/display-labels';
import { Motion } from '../../core/motion/motion';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { UiDialog } from '../../ui/dialog';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { EmptyState } from '../../ui/empty-state';
import { UiMenu, type UiMenuItem } from '../../ui/menu';
import type { ModalSurface } from '../../ui/modal-surface';
import { SegmentedControl, type SegmentOption } from '../../ui/segmented-control';
import { UiSheet } from '../../ui/sheet';
import { StatusLabel } from '../../ui/status-label';
import { UiToast } from '../../ui/toast';
import { shareableRecords, type ShareFact } from '../share-cards/share-card.models';
import { ShareTeaser } from '../share-cards/share-teaser';
import { PoolPicker, type PickedExercise } from './pool-picker';
import { DemoClip } from './demo-clip';
import { type ClipDemo, DemoClips } from './demo-clips';
import { externalVideo } from './external-video';
import { VideoPlayer } from './video-player';
import { OwnWorkoutApi } from './own-workout-api';
import {
  changeRefusalWords,
  coachWorkoutSource,
  exerciseGuide,
  exerciseHasNote,
  isOwnWorkout,
  landingExerciseIndex,
  OWN_EXERCISE_LIMIT,
  OWN_SET_LIMIT,
  OWN_WORKOUT_NAME,
  discardRefusalWords,
  ownExerciseEquipment,
  ownRefusal,
  ownWorkoutAsPlayed,
  setGuide,
  shownWorkoutName,
  startRefusalWords,
  type OwnPlayedWorkout,
} from './own-workout.models';
import {
  coachWorkoutEyebrow,
  couldLiftWords,
  guideSetsCount,
  guideSetWords,
} from './session-guide.models';
import { PlatesSheet } from './plates-sheet';
import { FinishQuestion, type FinishAnswer } from './finish-question';
import { FinishRoutine } from './finish-routine';
import { mapRoutines, type RoutineList } from './workout-routines.models';
import { backToToday, playerCloseTarget } from './player-close';
import {
  type FinishFormats,
  finishLine,
  finishNext,
  finishRecordLines,
  finishStartingHeading,
  finishStartingLines,
  finishSetsFigure,
  movesLogged,
  playFinishMoment,
} from './finish-moment';
import { FinishDays } from './finish-days';
import { FinishCalendar, type CalendarAnswer } from './finish-calendar';
import { calendarAsked, defaultSessionTime } from './finish-calendar.models';
import { InstallCard } from '../install/install-card';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { DRAWN_TOGETHER_PATIENCE_MS } from '../../ui/drawn-together';
import { ProgramEndPart } from './program-end';
import { mapProgramEnd, type ProgramEnd } from './program-end.models';
import { playPlayerMoment } from './player-moment';
import { weightNoteLine, type WeightNoteLine } from './weight-note-words';
import { setFigures } from './past-workout.models';
import { RestClock } from './rest-clock';
import { startedOnEarlierDay } from './workout-clock';
import { REST_CHOICES, RestLengths } from './rest-lengths';
import { Fasting } from '../fasting/fasting';
import { HealthCheck } from './health-check';
import { handedOver, stopLineWords } from './health-check.models';
import { type KeptWorkout, WorkoutMemory } from './workout-memory';
import { RestTimer } from './rest-timer';
import { buzzSet, planSetMoment, playSetMoment, recordToast, savedRecordKind } from './set-moment';
import { recordMark, type RecordKind } from './record-marks';
import { nullableNumeric, numeric } from './training-builder.models';
import {
  mapUpcomingTraining,
  trainingReadAccessLabel,
  workoutNoteTime,
  type UpcomingTraining,
} from './training-read.models';
import {
  applyWorkoutSetSave,
  applyWorkoutSetSaveToDay,
  CARDIO_MINUTES_MAX,
  copiedSetNumber,
  effortOutOfRange,
  farAboveLastTime,
  hasLoadUnitForActualLoad,
  HOLD_SECONDS_MAX,
  keepsLoggedUnit,
  nothingTyped,
  previousSetFor,
  reconcileWorkoutSetDrafts,
  repsMissing,
  setLoggingOf,
  snapshotWorkoutSetDraft,
  startingWorkoutUnit,
  startsWithoutReps,
  timeOutOfRange,
  updateWorkoutSetDraft,
  wantsLoadUnit,
  withWorkoutUnit,
  type WorkoutSetDraft,
  type WorkoutSetDrafts,
} from './workout-set-drafts';
import { UnitPlates } from './unit-plates';
import {
  SetsWaiting,
  type WaitingChange,
  type WaitingDrop,
  type WaitingEvent,
  type WaitingOutcome,
} from './sets-waiting';
import {
  drawWaiting,
  dropWords,
  finishWaitingWords,
  leavingWaitingWords,
  savedLateWords,
  swapWaitingWords,
  tooManyWaitingWords,
  unkeptWords,
  waitingAsSaved,
  waitingBody,
  waitingLineWords,
} from './waiting-sets.models';
import {
  isPlayerTimeout,
  newestOwnNote,
  PlayerDeadline,
  playerTimeoutWords,
  rowsOf,
  SAVING_SHOWN_AFTER_MS,
  setsOf,
  withinLimit,
} from './player-limit';

/**
 * The workout's kg or lb choice (TRN-029 v3): neither is chosen until the workout, last time or the
 * unit the person chose for their account names one (TRN-016).
 */
const UNIT_OPTIONS: readonly SegmentOption[] = [
  { value: 'Kilogram', label: 'kg' },
  { value: 'Pound', label: 'lb' },
];

/** The unit switch of a finish-only workout (CX20b3): both plates shown, neither pressed. */
const LOCKED_UNIT_OPTIONS: readonly SegmentOption[] = UNIT_OPTIONS.map((option) => ({
  ...option,
  disabled: true,
}));

const unitWord = (unit: TrainingLoadUnit | null | undefined) =>
  unit === 'Kilogram' ? 'kg' : unit === 'Pound' ? 'lb' : '';

/** "1:30": a rest's length as the rest card writes it (CX12). */
const restLength = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** A set's words: its column head, its boxes' captions and names, and the effort's hint and refusals. */
interface SetWords {
  readonly loadHead: string;
  readonly loadName: string;
  readonly rpeCaption: string;
  readonly rpeHint: string;
  readonly rpeName: string;
  readonly rpeRefusal: string;
  readonly rirCaption: string;
  readonly rirName: string;
  readonly rirRefusal: string;
}

/** A hold's or cardio's box (CX36b1): its caption, which is its name too, its steppers' names and its most. */
interface TimeBoxWords {
  readonly caption: string;
  readonly fewer: string;
  readonly more: string;
  readonly max: number;
}

/** The server kept the lift because a set is already logged under it (CLIENT-2). */
function isSwapLocked(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 409 &&
    (error.error as { code?: string } | null)?.code === 'substitution_after_logged_set'
  );
}

/**
 * The workout's program of TB Gym's lost its plan (TRN-034, TRN-040): nothing more is logged and finishing stays
 * open, so the workout turns finish-only at once, with no read (CX20b3).
 */
function isPlanClosed(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 409 &&
    (error.error as { code?: string } | null)?.code === 'program_plan_closed'
  );
}

/** Another tab or phone changed or finished this workout since this page read it. */
function isConflict(error: unknown): error is HttpErrorResponse {
  return error instanceof HttpErrorResponse && error.status === 409 && !isPlanClosed(error);
}

/** The same demos in the same order: a reload that reads them again changes nothing in the clip. */
function sameDemos(a: readonly ClipDemo[], b: readonly ClipDemo[]): boolean {
  return (
    a.length === b.length &&
    a.every((demo, index) => demo.id === b[index].id && demo.kind === b[index].kind)
  );
}

/**
 * How a write queued on a workout ended (CX05a): one whose wait ran out takes those queued behind it with it,
 * so nothing goes out after a time-out without a new tap.
 */
type WriteEnd = 'saved' | 'failed' | 'timed-out';

/** A read of the day: whether it was shown, and why not when it failed (CX05a's read before writing again). */
interface DayRead {
  readonly read: boolean;
  readonly failed: boolean;
  readonly failure?: unknown;
}

/** How a ✓ ended for the player (CX34b1): answered in its eight seconds, waiting for a signal, or not logged. */
type SetEnd = 'saved' | 'waiting' | 'failed';

const NOT_READ: DayRead = { read: false, failed: false };

/** What the calendar ask at a first finish draws from (CX29b1). */
interface FinishCalendarAsk {
  readonly days: readonly DayOfWeek[];
  readonly today: string;
  readonly zone: string;
  readonly time: string;
}

@Component({
  selector: 'app-today-training',
  imports: [
    Button,
    DemoClip,
    FinishCalendar,
    FinishDays,
    InstallCard,
    FinishQuestion,
    FinishRoutine,
    PoolPicker,
    ProgramEndPart,
    FormsModule,
    DatePipe,
    DecimalPipe,
    NgTemplateOutlet,
    EmptyState,
    RestTimer,
    RouterLink,
    SegmentedControl,
    ShareTeaser,
    StatusLabel,
    UiConfirm,
    UiDisclosure,
    UiDisclosureContent,
    UiMenu,
    PlatesSheet,
    UnitPlates,
    VideoPlayer,
  ],
  templateUrl: './today-training.html',
  // The set rows, the demo overlay's link panel, the shown exercise's clip and a workout of one's own
  // have their own sheets: the main one sits near the 8 kB style budget.
  styleUrls: [
    './today-training.scss',
    './today-training-sets.scss',
    './today-training-media.scss',
    './today-training-clip.scss',
    './today-training-moments.scss',
    './today-training-note.scss',
    './today-training-own.scss',
    './today-training-short.scss',
    './today-training-waiting.scss',
  ],
  // The player is always drawn on the night colour, so the kit pieces inside it read the dark tokens.
  host: { 'data-mode': 'dark', '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class TodayTraining implements HoldsUnsavedWork {
  private readonly api = inject(ApiClient);
  private readonly self = inject(ClientSelfStore);
  private readonly ownApi = inject(OwnWorkoutApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly dialogs = inject(UiDialog);
  private readonly sheets = inject(UiSheet);
  private readonly toast = inject(UiToast);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly locale = inject(LOCALE_ID);
  private readonly motion = inject(Motion);
  /** The one pause every demo clip follows; the overlay's bigger view starts as the clips do (N9b4). */
  protected readonly clips = inject(DemoClips);
  private loadedTenantId: string | null = null;
  private contextGeneration = 0;
  private loadGeneration = 0;
  private upcomingSkip = 0;
  private readonly workoutSaveQueues = new Map<string, Promise<WriteEnd>>();
  /**
   * A wait ran out (CX05a): what the page shows may be behind TB Gym, so the next write or start first reads the
   * day again and goes out on what TB Gym holds. A read that shows the day clears it.
   */
  private readFirst = false;
  /**
   * Every ✓ waits here, on the page and on the phone, until TB Gym answers it, and is sent again by itself under its key
   * when the signal returns (the trainee fix plan's CX34b1, TRN-059); the queue outlives the player.
   */
  private readonly sets = inject(SetsWaiting);
  /** The writes whose ✓ still waits within its tap's eight seconds: their answers are its own to show. */
  private readonly awaitedKeys = new Set<string>();
  /** Sets saved late in the sender's run under way, said in one line when it ends (the lead's call L395). */
  private lateSaved = 0;
  /** Whether the waiting line and the phone's refusal were already heard: each is read once, not at every change. */
  private waitingHeard = false;
  private unkeptHeard = false;
  protected readonly waitingWords = $localize`Waiting for a signal. It’s sent by itself.`;
  /** The notes whose wait ran out since the last read, by workout: the next read shows whether each landed. */
  private readonly timedOutNotes = new Map<string, string>();
  /** The queue read a workout another phone or tab had written to: the day is read again once its run ends. */
  private readAfterRun = false;
  private readonly readAgainFor = new Set<string>();
  /** The sets whose ✓ has been out a second: their line says "Saving…" (CX05a). */
  protected readonly slowSetIds = signal<ReadonlySet<string>>(new Set());
  private readonly slowSetTimers = new Map<string, ReturnType<typeof setTimeout>>();
  protected readonly savingWords = $localize`Saving…`;
  private mediaTrigger: HTMLElement | null = null;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private timerHandle: ReturnType<typeof setInterval> | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private wakeLockPending = false;
  /** Where a touch began on the player, so only a sideways swipe changes exercise (E13). */
  private touchOrigin: { readonly x: number; readonly y: number } | null = null;
  private unitSessionId: string | null = null;
  /** The kg or lb the client chose, per workout, kept through every reload of the day (CLIENT-1). */
  private readonly chosenUnits = new Map<string, TrainingLoadUnit>();
  private readonly accountUnit = inject(AccountWeightUnit);
  private readonly auth = inject(AuthStore);
  /** Typed numbers and the note's words wait here while the person is on another page of TB Gym (CX05b2). */
  private readonly memory = inject(WorkoutMemory);
  /**
   * The workouts this player took back from the memory, or handed to it: taken once, so a read again never brings back
   * what this page held, even when a leave the guard let go then fails and the page stays (CX05b2).
   */
  private readonly takenIds = new Set<string>();
  /** The router's guard let the player go: until the page goes, or the leave fails, nothing is taken back. */
  private leaving = false;
  private readonly leaveDialog = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  /** Each change to a workout of one's own has a lane of its own, so a second press queues, never cancels. */
  private ownChanges = 0;
  // A workout of one's own (notes plan N9b3): the pool's picker in the kit's sheet, and the question
  // before an exercise or a set with something logged is taken away.
  private readonly pickerSheet = viewChild<TemplateRef<unknown>>('pickerSheet');
  private pickerRef: DialogRef<unknown, ModalSurface> | null = null;
  /**
   * The question open over the player (Remove, kg or lb?, a far-off load, Finish workout?), closed quietly
   * when the space switches or the page goes.
   */
  private questionRef: { close(): void } | null = null;
  private readonly removeDialog = viewChild.required<TemplateRef<unknown>>('removeDialog');
  private readonly finishOwnDialog = viewChild.required<TemplateRef<unknown>>('finishOwnDialog');
  private readonly unitDialog = viewChild.required<TemplateRef<unknown>>('unitDialog');
  /** The name "Finish workout?" starts its box with, for a workout of one's own (T10b). */
  protected readonly finishName = signal('');
  /** The exercises added since the picker opened, and those on their way, so a second press adds none. */
  protected readonly pickerAdded = signal<ReadonlyMap<string, number>>(new Map());
  private readonly pickerPending = new Set<string>();
  /** Each sentence counted, so the same words said twice are heard twice. */
  protected readonly pickerAnnouncement = signal<{
    readonly text: string;
    readonly version: number;
  } | null>(null);
  private announcements = 0;
  protected readonly pickerProblem = signal<string | null>(null);
  protected readonly removeMessage = signal('');
  protected readonly removeConfirm = signal('');
  protected readonly removeCancel = signal('');
  /** A question whose answer takes something away for good draws it in the danger colour (T9c). */
  protected readonly removeTone = signal<'default' | 'danger'>('default');
  /**
   * "More for this workout" on a running workout of one's own (trainee fix plan T9c, D5): its one item
   * discards it. A program's workout has no menu: it is finished, even empty, and stays in history.
   */
  protected readonly workoutMenu: readonly UiMenuItem[] = [
    { label: $localize`Discard workout`, action: 'discard', danger: true },
  ];
  /** The player's menus (More for this workout, Choose workout, Swap exercise), which Back closes first (CX05b). */
  private readonly menus = viewChildren(UiMenu);
  /** The workout on its way out, so a second press asks nothing. */
  private discarding: string | null = null;
  /**
   * Who reads the player, asked once on each arrival (T3b) and set before the page is drawn: the words of
   * its notes, its loads and its closed access follow it, and with nothing to train a trainee of TB Gym's
   * own space starts a workout of their own (CLI-026) while a coach's client reads why there is nothing.
   * 'unknown' when the profile could not say, which gets words true for anyone.
   */
  protected readonly voice = signal<ClientVoice>('unknown');
  /** This arrival's read of who reads; every load waits for it, so no word is drawn on a guess. */
  private voiceRead: Promise<void> = Promise.resolve();
  /** Any trainee of TB Gym's own space, Max included: nothing to train offers a workout of their own. */
  protected readonly houseTrainee = computed(
    () => this.voice() === 'trainee' || this.voice() === 'max',
  );
  /** A coach's client, or a trainee Max coaches: a program's workout is their coach's, and its notes reach them. */
  private readonly hasCoach = computed(() => this.voice() === 'client' || this.voice() === 'max');
  /**
   * TB Gym's own space (the membership's isHouse, known before the player draws): a set's words are plain
   * there (trainee fix plan CX03b2), while a coach's client keeps a coach's terms.
   */
  protected readonly plainWords = computed(
    () => this.tenants.selectedMembership()?.isHouse === true,
  );
  /** "Feel faint, shaky or confused?" while "I'm fasting" is on (CX38a item 4), in TB Gym's own space alone (L97). */
  protected readonly fastingLine = computed(() => this.plainWords() && this.fasting.on());
  private readonly coachSetWords: SetWords = {
    loadHead: $localize`Load`,
    loadName: $localize`Actual load`,
    rpeCaption: $localize`RPE (optional)`,
    rpeHint: $localize`5 to 10, in half steps`,
    rpeName: $localize`Actual RPE`,
    rpeRefusal: $localize`RPE is a number from 5 to 10 in half steps, like 8 or 8.5.`,
    rirCaption: $localize`Reps left (optional)`,
    rirName: $localize`Actual reps left`,
    rirRefusal: $localize`Reps left is a number from 0 to 5 in half steps, like 2 or 1.5.`,
  };
  private readonly plainSetWords: SetWords = {
    loadHead: $localize`Weight`,
    loadName: $localize`Actual weight`,
    rpeCaption: $localize`How hard (optional)`,
    rpeHint: $localize`RPE, 5 to 10 in half steps`,
    rpeName: $localize`How hard`,
    rpeRefusal: $localize`How hard is a number from 5 to 10 in half steps, like 8 or 8.5.`,
    rirCaption: $localize`Reps you had left (optional)`,
    rirName: $localize`Reps you had left`,
    rirRefusal: $localize`Reps you had left is a number from 0 to 5 in half steps, like 2 or 1.5.`,
  };
  /** In the house each box's name follows the words beside it, so a voice user says what they read. */
  protected readonly setWords = computed(() =>
    this.plainWords() ? this.plainSetWords : this.coachSetWords,
  );
  protected readonly isOwn = isOwnWorkout;
  protected readonly exerciseLimit = OWN_EXERCISE_LIMIT;
  protected readonly setLimit = OWN_SET_LIMIT;
  /** The exercises whose last set or whole is being taken away: a second press waits for nothing. */
  private readonly removing = new Set<string>();
  protected readonly ownNoteLabel = $localize`Workout note`;
  protected readonly coachNoteLabel = $localize`Note for your coach`;
  private readonly traineeNoteHint = $localize`Kept with this workout. Nobody at TB Gym is told.`;
  private readonly maxOwnNoteHint = $localize`Your coach isn’t told about notes on your own workouts.`;

  /** The day as TB Gym last read or answered it; only this is written. */
  private readonly heldDay = signal<ClientTrainingDayResult | null>(null);
  /**
   * The day as drawn (CX34b1 item 7): TB Gym's, with each set still waiting on this phone drawn logged with its queued
   * numbers, in the space chosen; a set whose ✓ is within its eight seconds stays as TB Gym holds it. A write that is
   * saved or dropped leaves it by itself. In a workout of one's own a set added on this phone is drawn at once under its
   * stand-in id, and one whose removal waits is drawn gone (CX34b3).
   */
  protected readonly day = computed(() => {
    const tenant = this.tenants.selectedTenantId();
    return drawWaiting(
      this.heldDay(),
      this.sets.waitingIn(tenant),
      this.savingSetIds(),
      this.sets.changesIn(tenant),
    );
  });
  /**
   * The first id each set added on this phone was drawn under, by TB Gym's id once its add is answered (CX34b3): the set
   * keeps its place on screen, focus and typing included, when its stand-in takes TB Gym's id.
   */
  private readonly drawnAs = new Map<string, string>();
  /** The chosen space's sets drawn waiting: queued, and past their ✓'s eight seconds ("Saving…" until then). */
  protected readonly waitingSetIds = computed(() => {
    const saving = this.savingSetIds();
    return new Set(
      this.sets
        .waitingIn(this.tenants.selectedTenantId())
        .map((write) => write.setPerformanceId)
        .filter((id) => !saving.has(id)),
    );
  });
  /** The line under the heading of the workout shown, held while any of its sets waits (CX34b1 item 6). */
  protected readonly waitingLine = computed(() => {
    const workout = this.activeWorkout();
    const id = workout?.workoutExecutionId;
    if (!workout || !id || workout.status === 'Completed') return null;
    const waiting = this.waitingSetIds();
    const count = new Set(
      this.sets
        .waitingIn(this.tenants.selectedTenantId())
        .filter((write) => write.workoutExecutionId === id && waiting.has(write.setPerformanceId))
        .map((write) => write.setPerformanceId),
    ).size;
    return count > 0 ? waitingLineWords(count) : null;
  });
  /** The browser refused to keep them (a private window, a full store): they wait in the page alone (item 8). */
  protected readonly unkeptLine = computed(() =>
    this.waitingLine() !== null && this.sets.unkept() ? unkeptWords() : null,
  );
  /** The client's day in one place, which the dock's plate reads (UI plan R7.2a). */
  private readonly days = inject(ClientDayStore);
  /** What the player last told the day's store of each workout, by address. */
  private readonly toldDays = new Map<string, PlayerWord>();
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  /** The sentence is for screen readers alone: a confirmation the screen already shows (V12, CX45a). */
  private readonly noticeQuiet = signal(false);
  /** Counts every sentence said, so each is a new span and the same words are heard twice (W3). */
  private readonly noticeVersion = signal(0);
  protected readonly noticeLines = computed(() => {
    const text = this.notice();
    return text === null
      ? []
      : [{ version: this.noticeVersion(), text, quiet: this.noticeQuiet() }];
  });
  protected readonly upcoming = signal<UpcomingTraining | null>(null);
  protected readonly setErrors = signal<Readonly<Record<string, string>>>({});
  protected readonly editingSetIds = signal<ReadonlySet<string>>(new Set());
  protected readonly finishSummary = signal<WorkoutFinishSummaryView | null>(null);
  /**
   * The finish summary's records (T12b item 2): for each exercise, one line a kind, the best set of that kind in the
   * workout, as the summary lists and counts them.
   */
  protected readonly summaryRecords = computed(() => {
    const summary = this.finishSummary();
    return summary ? finishRecordLines(summary, this.locale) : [];
  });
  /** The lines the workout started (TRN-019, CX04): "Your starting line", said and never marked. */
  protected readonly summaryStartingLines = computed(() => {
    const summary = this.finishSummary();
    return summary ? finishStartingLines(summary, this.locale) : [];
  });
  /**
   * What the finish summary offers to share (M9): the program this workout finished, then its records as the summary
   * lists them, a PR or a heaviest weight each (T12b item 5).
   */
  protected readonly shareFacts = computed<ShareFact[]>(() => {
    const summary = this.finishSummary();
    if (!summary) return [];
    return [
      ...(summary.finishedProgram
        ? [{ kind: 'program' as const, program: summary.finishedProgram }]
        : []),
      ...shareableRecords(this.summaryRecords().map((line) => line.record)).map((record) => ({
        kind: 'record' as const,
        record,
      })),
    ];
  });
  protected readonly finishedWorkoutName = signal('');
  /**
   * The trainee's routines (the trainee fix plan's T10b, D9), read once a workout of one's own is first shown:
   * the finish question then asks its name, and the finish screen offers to save it or to update the routine
   * it came from. Null while the house keeps routines switched off (the read's 404), when none of it shows.
   */
  protected readonly routines = signal<RoutineList | null>(null);
  /** The workout of one's own whose routines were read, so a read again of the day never asks twice. */
  private routinesReadFor: string | null = null;
  /** The routines' read under way, which "Finish workout?" waits for. */
  private routinesPending: Promise<void> | null = null;
  /** The workout of one's own as it was finished, with the name it took: the finish screen's routine reads it. */
  protected readonly finishedWorkout = signal<OwnPlayedWorkout | null>(null);
  /** The finished workout was one's own: its summary has no eyebrow, and counts sets without "of" (T5a). */
  protected readonly finishedOwn = signal(false);
  /** The name under "Workout done.", left out where it would only say "Workout" again (T5a). */
  protected readonly finishedNameLine = computed(() =>
    this.finishedOwn() && this.finishedWorkoutName() === OWN_WORKOUT_NAME
      ? null
      : this.finishedWorkoutName(),
  );
  /** The moves the finished workout logged a set of, which the finish's one line counts in the house (CX14d). */
  protected readonly finishedMoves = signal(0);
  /**
   * The finished workout began on an earlier day (CX47c2, the lead's call L332): its summary leaves its time out, the
   * house's one line starting at its sets and a coach's space drawing no time tile.
   */
  protected readonly finishedEarlier = signal(false);
  /**
   * A logger's days a week are asked at this finish (CX14d item 2, CLI-032): settled when the workout is finished, so
   * the question stays to become its line once answered.
   */
  protected readonly daysAsked = signal(false);
  /**
   * The calendar ask at a trainee's first finish (CX29b1, NOT-038): its days, the house's today and zone and the box's
   * first time, settled when the workout is finished; null where nothing is asked, and once "Not now" closes it.
   */
  protected readonly calendarAsk = signal<FinishCalendarAsk | null>(null);
  /**
   * The install moment at a first finish in TB Gym's own space, Max included (CX29b2, NOT-038, the lead's call L421):
   * true at once where no calendar ask shows, and once the ask is answered where one does. The card itself draws nothing
   * where the browser cannot install or the app already is.
   */
  protected readonly installAsked = signal(false);
  /**
   * The finish of a coach's workout says its day (CX14d): "Day A done." from the starter session it was started from,
   * in TB Gym's own space only.
   */
  protected readonly finishedLetter = computed(() =>
    this.plainWords() ? (this.finishSummary()?.starterLetter ?? null) : null,
  );
  /** "Next: Saturday · Day B" after a finish in TB Gym's own space (CX14d), the day as Today writes it. */
  protected readonly finishedNext = computed(() => {
    const summary = this.finishSummary();
    const today = this.day()?.localDate;
    if (!this.plainWords() || !summary || !today) return null;
    return finishNext(summary.next, today, this.locale);
  });
  /** "Back at it. That's what counts." after a session done later than planned (CX14d). */
  protected readonly cameBack = computed(
    () => this.plainWords() && this.finishSummary()?.cameBack === true,
  );
  /**
   * The starter's end at the finish of its last session (TRN-050, the trainee fix plan's CX22b), in TB Gym's own space:
   * "{program} finished." in the day's place, and the end's part under the one line. A house program's end is CX22c's;
   * a coach's client's finish carries none.
   */
  protected readonly finishedStarter = computed(() => this.starterEndOf(this.finishSummary()));
  /**
   * The end of a house program at the finish that completes it (TRN-050, the trainee fix plan's CX22c), in TB Gym's own
   * space: "PROGRAM COMPLETE" over the finish, and the end's program face under the one line. The server carries it to
   * the house's self-directed trainees alone (L283), so a coach's client and a trainee Max coaches read the finish as
   * built.
   */
  protected readonly finishedProgramEnd = computed(() => {
    const end = this.endOf(this.finishSummary());
    return end?.kind === 'Program' ? end : null;
  });
  /** {Coach}'s first name for the end's sentence, read with the finish that ends the starter; null unlabels it. */
  protected readonly endCoach = signal<string | null>(null);
  /** How the summary writes its time and its volume, so the count ends on the page's own strings (W4). */
  private readonly finishFormats: FinishFormats = {
    time: (seconds) => this.clockLabel(seconds),
    volume: (value) => formatNumber(value, this.locale, '1.0-1'),
  };
  protected readonly activeExerciseIndex = signal(0);
  protected readonly workoutUnit = signal<TrainingLoadUnit | null>(null);
  /** The sets this visit's saves marked, and the mark each made (T12b): a PR, a heaviest weight or most reps. */
  protected readonly setRecords = signal<ReadonlyMap<string, RecordKind>>(new Map());
  protected readonly recordMark = recordMark;
  protected readonly now = signal(Date.now());
  /** The rest between sets, which outlives the player (UI plan R7.3): only Finish and Discard end it here. */
  private readonly rests = inject(RestClock);
  /** How long each exercise of one's own rests, kept on this phone (the trainee fix plan's CX12). */
  private readonly restLengths = inject(RestLengths);
  /** The health self-check before a program's session starts, and the stop line it leaves owed (CX15). */
  private readonly healthCheck = inject(HealthCheck);
  /** "I'm fasting" (CX38a), kept on this phone. */
  private readonly fasting = inject(Fasting);
  /** The self-check is open over Start workout: a second press opens no second one. */
  private askingHealth = false;
  protected readonly stopLineWords = stopLineWords();
  protected readonly unitOptions = UNIT_OPTIONS;
  protected readonly lockedUnitOptions = LOCKED_UNIT_OPTIONS;
  /**
   * The program's workouts left open when their plan stopped (TRN-040, CX20b3), by session: those Upcoming's read marks
   * `finishOnly`, and one whose write was refused with `program_plan_closed` since. Each read replaces them.
   */
  private readonly finishOnlyIds = signal<ReadonlySet<string>>(new Set());
  protected readonly selectedSession = signal(
    this.route?.snapshot.queryParamMap.get('sessionId') ?? null,
  );
  /** The row the exercise page just added (`?exercise=`), which the player opens on once (T5a). */
  private landingExercise = this.route?.snapshot.queryParamMap.get('exercise') ?? null;
  /** The workout the player last chose an exercise to open on, so a read again never moves it. */
  private landedSessionId: string | null = null;
  /**
   * Where × goes (E16): the page the player was opened from, read while the router builds it, since the
   * player's own address change (T5a's `?exercise=`) is the last navigation afterwards.
   */
  protected readonly closeTarget = signal(
    playerCloseTarget(this.router?.currentNavigation()?.previousNavigation?.finalUrl),
  );
  protected readonly shownWorkouts = computed(() => {
    const workouts = this.day()?.workouts ?? [];
    const selected = workouts.find((item) => item.sessionId === this.selectedSession());
    return selected ? [selected] : workouts.slice(0, 1);
  });
  protected readonly activeWorkout = computed(() => this.shownWorkouts()[0] ?? null);
  /** The player's title: the workout's name as a trainee reads it (CX03b2), the stored one compared elsewhere. */
  protected readonly workoutTitle = computed(() => {
    const workout = this.activeWorkout();
    return workout ? this.workoutName(workout) : $localize`Your workout`;
  });
  protected readonly activeExercise = computed(
    () => this.activeWorkout()?.exercises[this.activeExerciseIndex()] ?? null,
  );
  /**
   * The shown exercise's demos as its looping clip reads them (notes plan N9b4): the ids alone, as a
   * workout's read names them, each one's kind learnt from its grant. The panel drawn is the shown
   * exercise's, and a reload that reads the same ids keeps this list, so the clip asks nothing again.
   */
  protected readonly shownDemos = computed<readonly ClipDemo[]>(
    () => (this.activeExercise()?.mediaAssetIds ?? []).map((id) => ({ id, kind: null })),
    { equal: sameDemos },
  );
  /** The exercises already in the workout shown, which the picker marks. */
  protected readonly pickerInWorkout = computed<ReadonlySet<string>>(
    () =>
      new Set((this.activeWorkout()?.exercises ?? []).map((exercise) => exercise.actualExerciseId)),
  );
  /** Today's workouts and the unfinished earlier ones, for Choose workout. */
  protected readonly workoutChoices = computed<UiMenuItem[]>(() => {
    const startedFor = new Map(
      (this.upcoming()?.unfinishedWorkouts ?? []).map((item) => [
        item.workout.sessionId,
        item.date,
      ]),
    );
    return (this.day()?.workouts ?? []).map((workout) => ({
      label: this.workoutName(workout),
      hint: this.workoutHint(workout, startedFor.get(workout.sessionId)),
      action: workout.sessionId,
    }));
  });
  protected readonly activeMedia = signal<MediaAccessView | null>(null);
  /** The exercise whose demo the overlay shows: a link's player names it where its video has no title. */
  protected readonly activeMediaName = signal('');
  protected readonly setDrafts = signal<WorkoutSetDrafts>({});
  protected readonly savingSetIds = signal<ReadonlySet<string>>(new Set());
  protected readonly savingWorkoutIds = signal<ReadonlySet<string>>(new Set());
  /** The sets whose More options is open; a refused effort opens it on its box (critique B2b). */
  private readonly optionsOpen = signal<ReadonlySet<string>>(new Set());
  protected readonly workoutNotes: Record<string, string> = {};
  /** The workouts, by session, whose note fold is open: one holding words kept while the app was open opens (CX05b2). */
  private readonly notesOpen = signal<ReadonlySet<string>>(new Set());
  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  protected readonly mediaDialog = viewChild<ElementRef<HTMLElement>>('mediaDialog');
  // The barbell (W11): a reading of a set's draft weight as plates, in the kit's sheet over the player.
  private readonly platesSheet = viewChild<TemplateRef<unknown>>('platesSheet');
  protected readonly platesWeight = signal<number | null>(null);
  protected readonly platesUnit = signal<TrainingLoadUnit | null>(null);
  private platesRef: DialogRef<unknown, ModalSurface> | null = null;
  protected readonly mediaCloseButton = viewChild<ElementRef<HTMLButtonElement>>('mediaClose');
  protected readonly externalVideo = externalVideo;
  protected readonly workoutStatusLabel = workoutStatusLabel;
  protected readonly unitWord = unitWord;
  protected readonly startsWithoutReps = startsWithoutReps;
  /** What ✓ says on a last time + step set whose reps box is empty (TRN-029 v2). */
  private readonly repsFirst = $localize`Type your reps first.`;
  /** What ✓ says on a hold or cardio with no time typed (L368). */
  private readonly secondsFirst = $localize`Type the seconds first.`;
  private readonly minutesFirst = $localize`Type the minutes first.`;
  protected readonly leaveMessage = signal('');
  protected readonly leaveConfirm = $localize`Leave without saving`;
  protected readonly leaveCancel = $localize`Stay`;
  /**
   * The unit a set's load box is in: a logged set's own (E12), which neither a switch of the workout's
   * unit nor an edit changes, as nothing is converted; any other set's, the workout's.
   */
  protected loadUnitOf(set: ClientSetView): TrainingLoadUnit | null {
    return keepsLoggedUnit(set) ? set.actualLoadUnit : this.workoutUnit();
  }

  /**
   * The unit sits far above the sets, so each load says which one it is in: its own when logged. On an exercise of a
   * workout of one's own done with the body's own weight, logged in reps or seconds, the box asks for an added weight
   * (L365): "Added weight (kg)", "Bodyweight" showing while it is empty. A program's box keeps its words.
   */
  protected loadCaption(
    set: ClientSetView,
    workout?: ClientWorkoutView,
    exercise?: ClientExerciseView,
  ): string {
    const unit = this.loadUnitOf(set);
    if (workout && exercise && this.addsWeight(workout, exercise)) {
      return unit === 'Kilogram'
        ? $localize`Added weight (kg)`
        : unit === 'Pound'
          ? $localize`Added weight (lb)`
          : $localize`Added weight`;
    }
    if (this.plainWords()) {
      return unit === 'Kilogram'
        ? $localize`Weight (kg)`
        : unit === 'Pound'
          ? $localize`Weight (lb)`
          : $localize`Weight`;
    }
    return unit === 'Kilogram'
      ? $localize`Load (kg)`
      : unit === 'Pound'
        ? $localize`Load (lb)`
        : $localize`Load`;
  }

  /** How an exercise's sets are logged (TRN-055): reps, seconds or minutes; a program's are always reps. */
  protected wayOf(exercise: ClientExerciseView): SetLogging {
    return setLoggingOf(exercise);
  }

  /** An exercise of one's own done with the body's weight, whose box takes a weight on top (L365). */
  protected addsWeight(workout: ClientWorkoutView, exercise: ClientExerciseView): boolean {
    return (
      ownExerciseEquipment(workout, exercise)?.bodyweight === true &&
      setLoggingOf(exercise) !== 'Minutes'
    );
  }

  /** The weight box's name for a screen reader: "Added weight" there (L365), else the box's usual name. */
  protected loadName(workout: ClientWorkoutView, exercise: ClientExerciseView): string {
    return this.addsWeight(workout, exercise) ? $localize`Added weight` : this.setWords().loadName;
  }

  /** What the weight box shows while empty: "Bodyweight" where it takes an added weight, else nothing. */
  protected loadPlaceholder(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
  ): string | null {
    return this.addsWeight(workout, exercise) ? $localize`Bodyweight` : null;
  }

  /**
   * A hold's box and cardio's (CX36b1, L363, L364): "Seconds" in the reps box's place, stepping by 5 up to 3,600;
   * "Minutes" alone, stepping by 1 up to 600. Their names follow the words beside them, as the house's boxes do.
   */
  protected timeWords(way: SetLogging): TimeBoxWords {
    return way === 'Minutes' ? this.minutesBox : this.secondsBox;
  }
  private readonly secondsBox: TimeBoxWords = {
    caption: $localize`Seconds`,
    fewer: $localize`Fewer seconds`,
    more: $localize`More seconds`,
    max: HOLD_SECONDS_MAX,
  };
  private readonly minutesBox: TimeBoxWords = {
    caption: $localize`Minutes`,
    fewer: $localize`Fewer minutes`,
    more: $localize`More minutes`,
    max: CARDIO_MINUTES_MAX,
  };

  /** The time box's number: seconds as they are, or minutes from the seconds the draft keeps. */
  protected timeShown(draft: WorkoutSetDraft | null, way: SetLogging): number | null {
    const seconds = draft?.actualDurationSeconds;
    if (seconds === null || seconds === undefined || seconds === '') return null;
    return way === 'Minutes' ? Number(seconds) / 60 : Number(seconds);
  }

  /** A number typed in the time box, kept in seconds; an empty box keeps none. */
  protected typeTime(set: ClientSetView, way: SetLogging, value: number | string | null): void {
    const typed = value === null || value === '' ? null : Number(value);
    this.updateSetDraft(set, {
      actualDurationSeconds:
        typed === null || !Number.isFinite(typed) ? null : way === 'Minutes' ? typed * 60 : typed,
    });
  }

  /**
   * Plates (W11) belongs on a set of reps alone (L367): a program's player keeps it as built; in a workout of one's
   * own only where the equipment takes plates, so not on a dumbbell, a pull-up, a plank or a walk.
   */
  protected platesShown(workout: ClientWorkoutView, exercise: ClientExerciseView): boolean {
    if (setLoggingOf(exercise) !== 'Reps') return false;
    return isOwnWorkout(workout)
      ? ownExerciseEquipment(workout, exercise)?.takesPlates === true
      : true;
  }

  /**
   * A set as the player writes it (L366, CX36b1), in the past workout's page's words: "60 kg × 5", "8 reps", "60 kg",
   * "45 s · 10 kg", "25 min", "Done" for a set ticked with nothing typed; a dash for one never logged.
   */
  protected loggedFigures(set: ClientSetView): string {
    const reps = nullableNumeric(set.actualRepetitions);
    const load = nullableNumeric(set.actualLoad);
    const time = nullableNumeric(set.actualDurationSeconds ?? null);
    if (!set.isCompleted && reps === null && load === null && time === null) return '—';
    return setFigures(reps, load, set.actualLoadUnit, this.locale, time);
  }

  /** The exercise's "Last time · {date}" line, its best set in the same words. */
  protected previousFigures(previous: PreviousExercisePerformanceView): string {
    return setFigures(
      nullableNumeric(previous.repetitions),
      nullableNumeric(previous.bestLoad),
      previous.unit,
      this.locale,
      nullableNumeric(previous.durationSeconds ?? null),
    );
  }
  /**
   * Why loads are empty after choosing the other unit than the coach's: nothing is converted, so the
   * client types what they lift (CLIENT-1).
   */
  protected readonly unitNote = computed(() => {
    const workout = this.activeWorkout();
    const chosen = this.workoutUnit();
    if (!workout?.workoutExecutionId || workout.status === 'Completed' || !chosen) return null;
    const coachUnit = workout.exercises
      .filter((exercise) => !exercise.wasSubstituted)
      .flatMap((exercise) => exercise.sets)
      .find(
        (set) =>
          !set.isCompleted &&
          set.prescribedLoad !== null &&
          set.prescribedLoadUnit &&
          set.prescribedLoadUnit !== chosen,
      )?.prescribedLoadUnit;
    if (!coachUnit) return null;
    // Only someone with a coach reads that a coach set them (T3b).
    return this.hasCoach()
      ? $localize`Your coach set these loads in ${unitWord(coachUnit)}:coachUnit:. Type what you lift in ${unitWord(chosen)}:chosenUnit:.`
      : $localize`This program’s loads are in ${unitWord(coachUnit)}:programUnit:. Type what you lift in ${unitWord(chosen)}:chosenUnit:.`;
  });

  constructor() {
    // The player tells the day's store what it knows as it happens (UI plan R7.2a): a start and sets
    // logged at once; a finish or a discard, after which the day is read again. Only a change is told: a
    // workout already finished when the player opened is in the day's reads, and a set logged in one
    // workout tells nothing of the others.
    effect(() => {
      const day = this.day();
      // No day: the page is reading it, or its space or session ended. Nothing there was discarded.
      if (day === null) {
        this.toldDays.clear();
        return;
      }
      const seen = new Set<string>();
      for (const workout of day.workouts) {
        const own = this.isOwn(workout);
        const address = own ? workout.workoutExecutionId : workout.sessionId;
        if (!address || workout.status === null) continue;
        seen.add(address);
        const sets = workout.exercises.flatMap((exercise) => exercise.sets);
        const word: PlayerWord = {
          localDate: day.localDate,
          sessionId: address,
          own,
          status:
            workout.status === 'InProgress' || workout.status === 'Completed'
              ? workout.status
              : 'Discarded',
          setsLogged: sets.filter((set) => set.isCompleted).length,
          sets: sets.length,
        };
        const told = this.toldDays.get(address);
        this.toldDays.set(address, word);
        const nothingNew =
          told === undefined
            ? word.status !== 'InProgress'
            : told.status === word.status &&
              told.setsLogged === word.setsLogged &&
              told.sets === word.sets;
        if (!nothingNew) this.days.fromPlayer(word);
      }
      // A workout the player told of as started and no longer holds was discarded.
      for (const [address, told] of [...this.toldDays]) {
        if (seen.has(address)) continue;
        this.toldDays.delete(address);
        if (told.status === 'InProgress')
          this.days.fromPlayer({ ...told, status: 'Discarded', setsLogged: 0, sets: 0 });
      }
    });
    // A rest of the workout on screen belongs to the exercise shown, so the plate opens the player
    // where it was left (UI plan R7.3): a program's workout, or one's own, whose sets rest too (CX12).
    effect(() => {
      const workout = this.activeWorkout();
      const exercise = this.activeExercise();
      if (workout === null) return;
      this.rests.showing(workout.sessionId, exercise?.performanceId ?? null);
    });
    // The first workout TB Gym hands over that the player shows in progress after the self-check takes its stop line
    // (CX15): a program's session, or a coach's workout; a workout of one's own with no source never does.
    effect(() => {
      const workout = this.activeWorkout();
      const id = workout?.workoutExecutionId;
      if (!workout || !id || workout.status !== 'InProgress' || !handedOver(workout)) return;
      untracked(() => this.healthCheck.shown(id));
    });
    // The exercise shown in a running workout, of one's own or a program's, is kept while the app is open, so the
    // player comes back to it (CX45a). Only once the workout's opening exercise has been picked: a read's first frame
    // never writes another exercise over the place kept.
    effect(() => {
      const workout = this.activeWorkout();
      const exercise = this.activeExercise()?.performanceId;
      const id = workout?.workoutExecutionId;
      if (!workout || !id || !exercise || workout.status !== 'InProgress') return;
      if (workout.sessionId !== this.landedSessionId) return;
      this.memory.show(id, exercise, this.isOwn(workout));
    });
    // A sign-out or a space switch would drop what is typed, so it asks; the router's leave keeps it (CX05b2). A
    // sign-out drops the sets waiting too, and a switch keeps them (CX34b1).
    const unregister = inject(UnsavedWork).register({
      canLeave: (why?: LeaveReason) => this.confirmLosingWork(why ?? 'switch'),
    });
    // Its question names the waiting sets, so the queue's own question off the player asks nothing over it (CX34b2).
    this.destroyRef.onDestroy(this.sets.playerAsks());
    // The queue's answers and refusals reach the page while it shows the space they belong to (CX34b1).
    const unlisten = this.sets.listen((event) => this.onWaiting(event));
    this.destroyRef.onDestroy(unlisten);
    // The queue sends each write on the newest version known: the one TB Gym gave the page, whatever wrote it.
    effect(() => {
      for (const workout of this.heldDay()?.workouts ?? []) {
        const id = workout.workoutExecutionId;
        if (id && workout.executionVersion !== null)
          untracked(() => this.sets.saw(id, numeric(workout.executionVersion!)));
      }
    });
    // The workout's waiting line, and the phone's refusal to keep sets, are heard once each, politely (item 6, 8).
    effect(() => {
      const line = this.waitingLine();
      const unkept = this.unkeptLine();
      untracked(() => {
        const heard = [
          line !== null && !this.waitingHeard ? line : null,
          unkept !== null && !this.unkeptHeard ? unkept : null,
        ].filter((words) => words !== null);
        if (heard.length > 0) this.say(heard.join(' '), true);
        this.waitingHeard = line !== null;
        this.unkeptHeard = this.unkeptHeard || unkept !== null;
      });
    });
    // A leave the guard let go that is then cancelled, or fails (a page that couldn't be fetched offline), keeps the
    // player on screen: from then on it may take back again what waits for workouts it never held.
    const leaves = this.router?.events.subscribe((event) => {
      if (event instanceof NavigationCancel || event instanceof NavigationError)
        this.leaving = false;
    });
    this.destroyRef.onDestroy(() => leaves?.unsubscribe());
    this.destroyRef.onDestroy(unregister);
    this.timerHandle = setInterval(() => this.now.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => {
      if (this.timerHandle) clearInterval(this.timerHandle);
      this.releaseScreen();
      this.platesRef?.close();
      this.closePickerQuietly();
      this.closeQuestionQuietly();
      this.forgetSlowSaves();
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    });
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.scope.onReset(() => this.resetTenantState());
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      if (tenantId === this.loadedTenantId) {
        return;
      }

      this.loadedTenantId = tenantId;
      ++this.contextGeneration;
      this.resetForTenant();
      if (tenantId !== null) {
        // Asked here, once per arrival, and not in load(), which runs again after every write.
        this.askVoice();
        void this.load();
      }
    });
    effect(() => {
      const closeButton = this.mediaCloseButton()?.nativeElement;
      if (this.activeMedia() && closeButton) {
        queueMicrotask(() => closeButton.focus());
      }
    });
  }

  /**
   * Whether this workout carries the self-check's stop line (CX15): the one that took it, while it runs. A finish-only
   * workout has none, since nothing is trained in it (the lead's call L197).
   */
  protected stopLineShown(workout: ClientWorkoutView): boolean {
    const id = workout.workoutExecutionId;
    return (
      id !== null &&
      workout.status === 'InProgress' &&
      handedOver(workout) &&
      this.healthCheck.stopLineFor() === id &&
      !this.isFinishOnly(workout)
    );
  }

  /**
   * A program's workout left open when its plan stopped (TRN-040, CX20b3): started, not finished, and marked by the read
   * or by a refused write. Nothing more is logged in it; Finish keeps what was logged.
   */
  protected isFinishOnly(workout: ClientWorkoutView): boolean {
    return (
      workout.workoutExecutionId !== null &&
      workout.status !== 'Completed' &&
      this.finishOnlyIds().has(workout.sessionId)
    );
  }

  /**
   * The share of the max a target's weight came from (STR-024, CX20b3), said after the weight: "70% of your 140 kg
   * max", the percent as sent and the max as the weight beside it is, in its own unit. None for a swapped lift, nor
   * where the read sends none, which is outside a program the trainee started from TB Gym's shelf (L178, L198).
   */
  protected maxShareWords(set: ClientSetView, exercise: ClientExerciseView): string | null {
    const share = set.maxShare;
    if (!share || exercise.wasSubstituted || set.prescribedLoad === null) return null;
    const percent = numeric(share.percent);
    const max = numeric(share.max);
    const unit = unitWord(share.unit);
    if (!Number.isFinite(percent) || !Number.isFinite(max) || !unit) return null;
    // No-break spaces keep "140 kg max" on one line (CX20b3).
    return $localize`${percent}:percent:% of your ${max}:max:\u00A0${unit}:unit:\u00A0max`;
  }

  /**
   * Start workout on a program's session: the health self-check for a trainee first (CX15), dark over the player and
   * through its Back, each read inside the player's limit; closed, nothing starts. Then the start, as one write.
   */
  protected async start(workout: ClientWorkoutView): Promise<void> {
    if (this.busy() || this.askingHealth) return;
    this.askingHealth = true;
    try {
      const goOn = await this.healthCheck.ask({
        mode: 'dark',
        closeOnNavigation: false,
        within: (pending) => new PlayerDeadline().settle(pending),
        until: this.destroyRef,
      });
      if (!goOn) return;
    } finally {
      this.askingHealth = false;
    }
    return this.scope.run('start', async (owner) => {
      await owner.wait(
        this.runWrite(async (generation, limit, reread) => {
          // A start whose wait ran out had landed: the read before it shows the workout running (CX05a).
          const shown = reread
            ? this.day()?.workouts.find((item) => item.sessionId === workout.sessionId)
            : null;
          if (!shown || shown.status === null) {
            await owner.wait(limit.answer(this.api.startMyWorkout(workout.sessionId)));
            if (!this.ownsContext(generation)) {
              return;
            }
            await owner.wait(this.load(false));
          }
          if (this.ownsContext(generation)) {
            this.say($localize`Workout started.`, true);
            void this.keepScreenAwake();
          }
        }, playerTimeoutWords.start),
      );
    });
  }

  /**
   * A workout of one's own, started here when nothing is in progress (TRN-033): it opens empty, for its
   * first exercise. A refusal says why; one started on another phone or tab meanwhile is shown instead.
   */
  protected async startOwn(): Promise<void> {
    // Asked before the lane is taken: a second press would otherwise cancel the first start.
    if (this.busy()) return;
    return this.scope.run('startOwn', async (owner) => {
      await owner.wait(
        this.runWrite(async (generation, limit, reread) => {
          try {
            // A start whose wait ran out had landed: the read before it shows the workout running, which is shown
            // as started, with no "Carry on" refusal for the page's own start (CX05a).
            const running = reread
              ? this.day()?.workouts.find(
                  (item): item is OwnPlayedWorkout =>
                    isOwnWorkout(item) && item.status === 'InProgress',
                )
              : undefined;
            const played =
              running ?? this.applyOwnWorkout(await owner.wait(limit.answer(this.ownApi.start())));
            if (!this.ownsContext(generation)) return;
            this.showOwn(played);
            this.readRoutinesFor(played);
            this.say($localize`Workout started.`, true);
            void this.keepScreenAwake();
            // The Start button is gone with the empty state: focus goes to the first thing to do.
            this.focusSoon('[data-add-exercise]');
          } catch (error) {
            if (!owner.current || !this.ownsContext(generation)) return;
            if (isPlayerTimeout(error)) throw error;
            if (ownRefusal(error) === 'in-progress') await owner.wait(this.load(false));
            if (this.ownsContext(generation)) this.reportError(startRefusalWords(error), true);
          }
        }, playerTimeoutWords.start),
      );
    });
  }

  /** The picker over TB Gym's pool, in the kit's sheet, dark over the player; it stays open for more. */
  protected openPicker(): void {
    const template = this.pickerSheet();
    if (!template) return;
    this.closePickerQuietly();
    this.pickerAdded.set(new Map());
    this.pickerAnnouncement.set(null);
    this.pickerProblem.set(null);
    const ref = this.sheets.open(template, {
      title: $localize`Add an exercise`,
      closeLabel: $localize`Close`,
      closeOnNavigation: false,
      mode: 'dark',
    });
    this.pickerRef = ref;
    ref.closed.subscribe(() => {
      if (this.pickerRef !== ref) return;
      this.pickerRef = null;
      // However it closed (Done, × or Escape), focus is back on Add an exercise, also where a tapped button
      // took none to give back (a phone's Safari).
      this.focusSoon('[data-add-exercise]');
    });
  }

  protected closePicker(): void {
    this.pickerRef?.close();
  }

  /** The picker closed by the page itself (it goes, or the workspace changes): focus is not put anywhere. */
  private closePickerQuietly(): void {
    const ref = this.pickerRef;
    this.pickerRef = null;
    ref?.close();
  }

  /**
   * An exercise from the pool, or one of the trainee's own (T11b), shown at once with one empty set to type into
   * (the server adds none); a second press on the same row while the first is on its way adds nothing.
   */
  protected async addExercise(exercise: PickedExercise): Promise<void> {
    const workout = this.activeWorkout();
    const workoutId = workout?.workoutExecutionId;
    if (!workout || !workoutId || !isOwnWorkout(workout) || workout.status === 'Completed') return;
    if (this.pickerPending.has(exercise.id)) return;
    this.pickerPending.add(exercise.id);
    this.pickerProblem.set(null);
    try {
      const before = new Set(workout.exercises.map((item) => item.performanceId));
      const rows = rowsOf(workout, exercise.id);
      // This pick's own row: another pick queued before it may have answered with a new row of its own.
      const freshIn = (now: ClientWorkoutView) =>
        now.exercises
          .filter(
            (item) => item.actualExerciseId === exercise.id && !before.has(item.performanceId),
          )
          .at(-1);
      const added = await this.changeOwn(
        workoutId,
        (version) => this.ownApi.addExercise(workoutId, exercise.id, version),
        $localize`${exercise.name}:exercise: couldn’t be added. Try again.`,
        (now) => rowsOf(now, exercise.id) > rows,
        (now) => {
          // Its first set goes through the queue as Add set does (CX34b3): drawn at once, sent by itself, and kept
          // before the change lets go, so a change picked after it waits for it.
          const fresh = freshIn(now);
          if (fresh?.performanceId && fresh.sets.length === 0) this.queueAddSet(now, fresh);
        },
      );
      const fresh = added ? freshIn(added) : undefined;
      if (!added || !fresh?.performanceId) return;
      // The player shows the first exercise this visit added, so the picker closes on where to start (T5a).
      const first = this.pickerAdded().size === 0;
      this.pickerAdded.update((counts) =>
        new Map(counts).set(exercise.id, (counts.get(exercise.id) ?? 0) + 1),
      );
      if (first) this.showExercise(added.exercises.indexOf(fresh));
      this.tell(
        (this.pickerAdded().get(exercise.id) ?? 0) > 1
          ? $localize`${exercise.name}:exercise: added again.`
          : $localize`${exercise.name}:exercise: added.`,
      );
    } finally {
      this.pickerPending.delete(exercise.id);
    }
  }

  /**
   * Add set (TRN-033) goes through the phone's queue (CX34b3, the lead's call L403), signal or none: the new set is drawn
   * at once, empty, its boxes ready, and "Set added." is said as before; its ✓ waits behind the add.
   */
  protected addSet(workout: ClientWorkoutView, exercise: ClientExerciseView): void {
    if (this.queueAddSet(workout, exercise)) this.say($localize`Set added.`, true);
  }

  /**
   * An empty set at an exercise's end, kept and sent by the queue (CX34b3 item 2): drawn under a stand-in id until TB
   * Gym answers the add with its own, its first numbers set as a set TB Gym added would start (TRN-029). The 20-set
   * limit counts the sets drawn, stand-ins included. False, with nothing drawn, when the phone holds the most it keeps.
   */
  private queueAddSet(workout: ClientWorkoutView, exercise: ClientExerciseView): boolean {
    const workoutId = workout.workoutExecutionId;
    const performanceId = exercise.performanceId;
    const tenantId = this.tenants.selectedTenantId();
    if (!workoutId || !performanceId || tenantId === null || !isOwnWorkout(workout)) return false;
    const drawn =
      this.day()
        ?.workouts.find((item) => item.workoutExecutionId === workoutId)
        ?.exercises.find((item) => item.performanceId === performanceId) ?? exercise;
    if (workout.status === 'Completed' || drawn.sets.length >= OWN_SET_LIMIT) return false;
    const standIn = this.sets.enqueueAdd({
      tenantId,
      workoutExecutionId: workoutId,
      sessionId: workout.sessionId,
      exercisePerformanceId: performanceId,
      version: numeric(this.versionOf(workoutId) ?? workout.executionVersion ?? 0),
      setNumber: drawn.sets.length + 1,
      exerciseName: exercise.actualExerciseName,
    });
    if (!standIn) {
      this.reportChangeProblem(tooManyWaitingWords());
      return false;
    }
    this.clearMessages();
    this.followChanges(workoutId);
    return true;
  }

  /**
   * Only the last set goes, so the sets stay numbered as last time's (TRN-033); a logged one is asked about. It goes
   * through the phone's queue (CX34b3 item 3): drawn gone at once, "Set removed." said as before, and sent by itself, a
   * set added here after its add; a set added here whose add was never sent goes with nothing sent (L404).
   */
  protected async removeLastSet(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
  ): Promise<void> {
    const workoutId = workout.workoutExecutionId;
    const performanceId = exercise.performanceId;
    const last = exercise.sets.at(-1);
    const setId = last?.performanceId;
    const tenantId = this.tenants.selectedTenantId();
    if (!workoutId || !performanceId || !last || !setId || tenantId === null) return;
    if (!isOwnWorkout(workout) || this.removing.has(performanceId)) return;
    this.removing.add(performanceId);
    try {
      if (
        this.loggedOrLogging(last) &&
        !(await this.ask(
          $localize`Remove set ${exercise.sets.length}:number:?`,
          $localize`It’s logged. Once it’s removed, it’s gone from this workout.`,
          $localize`Remove set`,
        ))
      ) {
        return;
      }
      // The question may have stood while the set's add was answered: it goes under TB Gym's id then, if still last.
      const id = this.sets.pairedId(setId);
      const now = this.day()
        ?.workouts.find((item) => item.workoutExecutionId === workoutId)
        ?.exercises.find((item) => item.performanceId === performanceId);
      if (!now || now.sets.at(-1)?.performanceId !== id) return;
      const queued = this.sets.enqueueRemove({
        tenantId,
        workoutExecutionId: workoutId,
        sessionId: workout.sessionId,
        exercisePerformanceId: performanceId,
        setPerformanceId: id,
        version: numeric(this.versionOf(workoutId) ?? workout.executionVersion ?? 0),
        setNumber: now.sets.length,
        exerciseName: exercise.actualExerciseName,
      });
      if (!queued) {
        this.reportChangeProblem(tooManyWaitingWords());
        return;
      }
      this.clearMessages();
      this.followChanges(workoutId);
      this.say($localize`Set removed.`, true);
      // With no set left its Remove button is gone: focus stays in the row, on Add set.
      const left = this.day()
        ?.workouts.find((item) => item.workoutExecutionId === workoutId)
        ?.exercises.find((item) => item.performanceId === performanceId)?.sets.length;
      if (!left) this.focusSoon('[data-add-set]');
    } finally {
      this.removing.delete(performanceId);
    }
  }

  /**
   * The sets as drawn after an add or a removal of this phone's (CX34b3): a set added starts its numbers as a set TB Gym
   * added would (TRN-029), one removed takes its draft away, and the workout's unit holds, as `applyOwnWorkout` does.
   */
  private followChanges(workoutId: string): void {
    const day = this.day();
    if (!day) return;
    this.setDrafts.update((drafts) => reconcileWorkoutSetDrafts(day, drafts, this.chosenUnits));
    this.settleOwnUnit(day.workouts.find((item) => item.workoutExecutionId === workoutId));
  }

  /**
   * An exercise taken away with its sets, before the workout is finished (TRN-033). One a note names
   * stays, and the page says why; one with logged sets is asked about first.
   */
  protected async removeExercise(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
  ): Promise<void> {
    const workoutId = workout.workoutExecutionId;
    const performanceId = exercise.performanceId;
    if (!workoutId || !performanceId || !isOwnWorkout(workout)) return;
    const name = exercise.actualExerciseName;
    if (exerciseHasNote(workout, performanceId)) {
      this.reportError($localize`This exercise has a note, so it stays in this workout.`, true);
      return;
    }
    if (this.removing.has(performanceId)) return;
    this.removing.add(performanceId);
    try {
      const logged = exercise.sets.filter((set) => this.loggedOrLogging(set)).length;
      if (
        logged > 0 &&
        !(await this.ask(
          $localize`Remove ${name}:exercise:?`,
          logged === 1
            ? $localize`Its logged set goes with it.`
            : $localize`Its ${logged}:count: logged sets go with it.`,
          $localize`Remove exercise`,
        ))
      ) {
        return;
      }
      const index = this.activeExerciseIndex();
      const after = await this.changeOwn(
        workoutId,
        (version) => this.ownApi.removeExercise(workoutId, performanceId, version),
        $localize`${name}:exercise: couldn’t be removed. Try again.`,
        (now) => setsOf(now, performanceId) === null,
      );
      if (!after) return;
      this.activeExerciseIndex.set(Math.max(0, Math.min(index, after.exercises.length - 1)));
      this.say($localize`${name}:exercise: removed.`, true);
      // Its button went with it: focus moves to Add an exercise, always there while the workout runs.
      this.focusSoon('[data-add-exercise]');
    } finally {
      this.removing.delete(performanceId);
    }
  }

  /** Logged, or on its way to being logged: a ✓ still saving counts, so taking it away is asked about. */
  private loggedOrLogging(set: ClientSetView): boolean {
    return (
      set.isCompleted ||
      this.setDraft(set)?.isCompleted === true ||
      (set.performanceId !== null && this.savingSetIds().has(set.performanceId))
    );
  }

  protected hasNote(workout: ClientWorkoutView, exercise: ClientExerciseView): boolean {
    return exercise.performanceId !== null && exerciseHasNote(workout, exercise.performanceId);
  }

  /** The set buttons' group, named for its exercise, since each exercise has its own. */
  protected setsLabel(exercise: ClientExerciseView): string {
    return $localize`Sets of ${exercise.actualExerciseName}:exercise:`;
  }

  /** Focus on the player's control once the next render has drawn it, unless focus went elsewhere. */
  private focusSoon(selector: string): void {
    afterNextRender(
      () => {
        const active = document.activeElement;
        if (active && active !== document.body && this.host.nativeElement.contains(active)) return;
        (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)?.focus();
      },
      { injector: this.injector },
    );
  }

  /**
   * The kit's question, dark over the player, before something logged is taken away or a far-off load is
   * logged; closing it is the safe answer.
   */
  private async ask(
    title: string,
    message: string,
    confirm: string,
    cancel = $localize`Keep it`,
    tone: 'default' | 'danger' = 'default',
  ): Promise<boolean> {
    this.removeMessage.set(message);
    this.removeConfirm.set(confirm);
    this.removeCancel.set(cancel);
    this.removeTone.set(tone);
    const dialog = this.dialogs.open<boolean>(this.removeDialog(), {
      title,
      closeLabel: $localize`Close`,
      closeOnNavigation: false,
      mode: 'dark',
    });
    this.questionRef = dialog;
    const answer = await firstValueFrom(dialog.closed);
    if (this.questionRef === dialog) this.questionRef = null;
    return answer === true;
  }

  /** A space switch or the page going takes the open question away; its answer is the safe one. */
  private closeQuestionQuietly(): void {
    const ref = this.questionRef;
    this.questionRef = null;
    ref?.close();
  }

  /**
   * "kg or lb?" at a set whose load names no unit (TRN-016, CX01), dark over the player as its other
   * questions: the unit picked, or null when it was closed (×, Escape, the space or the page going).
   */
  private async askUnit(): Promise<TrainingLoadUnit | null> {
    const dialog = this.dialogs.open<TrainingLoadUnit>(this.unitDialog(), {
      title: $localize`kg or lb?`,
      closeLabel: $localize`Close`,
      closeOnNavigation: false,
      mode: 'dark',
    });
    this.questionRef = dialog;
    const answer = await firstValueFrom(dialog.closed);
    if (this.questionRef === dialog) this.questionRef = null;
    return answer === 'Kilogram' || answer === 'Pound' ? answer : null;
  }

  /** What a change did: in the picker while it is open over the page, else on the page's own line. */
  private tell(text: string): void {
    if (this.pickerRef) this.pickerAnnouncement.set({ text, version: ++this.announcements });
    else this.say(text, true);
  }

  /**
   * One change to a workout of one's own (an exercise added or removed), queued behind any set still saving to it
   * (each moves the version), sent on the version the page holds then. The answer is the whole workout, put in place.
   * A refusal says why; when the workout moved on elsewhere it is read again first, so it shows as it is.
   * Never sent twice by itself: adding is not idempotent. What waits on the phone for the workout (✓s, sets added or
   * removed) goes first, within the change's eight seconds; still waiting, nothing is sent and CX34b1's sentence says
   * why (CX34b3 item 4, the lead's call L405). `then` runs on the workout changed before the next change may start.
   */
  private async changeOwn(
    workoutId: string,
    send: (version: number) => Observable<OwnWorkoutView>,
    fallback: string,
    landed: (workout: ClientWorkoutView) => boolean,
    then?: (workout: OwnPlayedWorkout) => void,
  ): Promise<OwnPlayedWorkout | null> {
    return this.scope.run(
      `own:${++this.ownChanges}`,
      async (owner) => {
        const generation = this.contextGeneration;
        let changed: OwnPlayedWorkout | null = null;
        const previous =
          this.workoutSaveQueues.get(workoutId) ?? Promise.resolve<WriteEnd>('saved');
        const operation = previous.then(async (ahead): Promise<WriteEnd> => {
          if (!this.ownsContext(generation)) return 'failed';
          // Queued behind a write TB Gym never answered: it gives up with it, and nothing is sent (CX05a).
          if (ahead === 'timed-out') {
            this.reportChangeProblem(playerTimeoutWords.change());
            return 'timed-out';
          }
          this.busy.set(true);
          this.clearMessages();
          const slow = this.sayWhileSlow();
          try {
            if (!(await this.queueSent(owner, workoutId, generation, true))) return 'failed';
            const behind = this.readFirst ? await owner.wait(this.readDay(false)) : NOT_READ;
            if (!this.ownsContext(generation)) return 'failed';
            if (behind.failed) throw behind.failure;
            const current = this.day()?.workouts.find(
              (item) => item.workoutExecutionId === workoutId,
            );
            if (!current || current.status === 'Completed' || current.executionVersion == null) {
              return 'failed';
            }
            // The change whose wait ran out had landed: shown done, and nothing is sent for it again (CX05a).
            if (behind.read && isOwnWorkout(current) && landed(current)) {
              changed = current;
              then?.(current);
              return 'saved';
            }
            const limit = new PlayerDeadline();
            await owner.wait(limit.settle(this.csrf.refresh()));
            // Held from the queue, after any ✓ out for the workout, on the version TB Gym gave last (CX34b1).
            const view = await owner.wait(
              this.sets.hold(workoutId, () =>
                limit.answer(send(numeric(this.versionOf(workoutId) ?? current.executionVersion!))),
              ),
            );
            if (!this.ownsContext(generation)) return 'failed';
            changed = this.applyOwnWorkout(view);
            then?.(changed);
            return 'saved';
          } catch (error) {
            if (!owner.current || !this.ownsContext(generation)) return 'failed';
            if (isPlayerTimeout(error)) {
              this.readFirst = true;
              this.reportChangeProblem(playerTimeoutWords.change());
              return 'timed-out';
            }
            const refusal = ownRefusal(error);
            if (refusal === 'closed') {
              await this.refreshAccess(generation);
            } else if (refusal !== null && refusal !== 'limit') {
              await owner.wait(this.load(false));
            }
            if (this.ownsContext(generation)) {
              this.reportChangeProblem(changeRefusalWords(error, fallback));
            }
            return 'failed';
          } finally {
            slow();
            if (owner.current && this.ownsContext(generation)) this.busy.set(false);
          }
        });
        this.workoutSaveQueues.set(workoutId, operation);
        await owner.wait(operation);
        if (this.workoutSaveQueues.get(workoutId) === operation) {
          this.workoutSaveQueues.delete(workoutId);
        }
        return changed;
      },
      null,
    );
  }

  /**
   * Why a change did not go: while the picker is open its own line says why, and focus stays in it, since the page's
   * line is behind the sheet, hidden from a screen reader.
   */
  private reportChangeProblem(words: string): void {
    this.reportError(words, !this.pickerRef);
    if (this.pickerRef) this.pickerProblem.set(words);
  }

  /**
   * Before an exercise is added or removed, or the workout discarded (CX34b3 item 4, L405): what waits on the phone for
   * it is sent first, within eight seconds, as a swap and Finish wait (CX34b1). True once nothing of it waits; else
   * "Sets are still waiting for a signal. Try again once they're saved." is said and the change sends nothing.
   */
  private async queueSent(
    owner: TenantOperation,
    workoutId: string,
    generation: number,
    change: boolean,
  ): Promise<boolean> {
    if (this.sets.setsWaiting(workoutId) === 0) return true;
    const left = await owner.wait(this.sets.flush(workoutId));
    if (!this.ownsContext(generation)) return false;
    if (left === 0) return true;
    if (change) this.reportChangeProblem(swapWaitingWords());
    else this.reportError(swapWaitingWords(), true);
    return false;
  }

  /** The workout of one's own as the server answered it, in its place in the day, typed work kept (TRN-017). */
  private applyOwnWorkout(view: OwnWorkoutView): OwnPlayedWorkout {
    const played = ownWorkoutAsPlayed(view);
    // Told at once, not on the next render: a set added during the change goes out on its version (CX34b3).
    this.sets.saw(view.workoutExecutionId, numeric(view.version));
    this.heldDay.update((day) => {
      if (!day) return day;
      const at = day.workouts.findIndex(
        (item) => item.workoutExecutionId === played.workoutExecutionId,
      );
      return {
        ...day,
        workouts:
          at >= 0
            ? day.workouts.map((item, index) => (index === at ? played : item))
            : [played, ...day.workouts],
      };
    });
    const day = this.day();
    if (day) {
      this.setDrafts.update((drafts) => reconcileWorkoutSetDrafts(day, drafts, this.chosenUnits));
    }
    this.settleOwnUnit(played);
    return played;
  }

  /**
   * A workout of one's own shows one unit, and its sets follow it (TRN-029 v3, TRN-016). With nothing
   * prescribed, the choice starts where a load logged in it or last time's loads put it; once known,
   * chosen or started so, it holds for every set as a chosen unit does, so a set whose last time is in
   * the other unit starts empty rather than under a label it is not in, and a load typed before takes
   * the unit shown. The account's unit is never held so, only shown: an exercise added later and last
   * done in the other unit still opens in that unit.
   */
  private settleOwnUnit(workout: ClientWorkoutView | null | undefined): void {
    if (!isOwnWorkout(workout) || workout.status === 'Completed') return;
    const unit = this.unitFor(workout, null);
    if (!unit) return;
    if (this.activeWorkout()?.sessionId === workout.sessionId) {
      this.workoutUnit.set(unit);
      this.unitSessionId = workout.sessionId;
    }
    this.chosenUnits.set(workout.sessionId, unit);
    this.setDrafts.update((drafts) => withWorkoutUnit(drafts, workout, unit));
  }

  /** A workout of one's own just started: it is the one shown, from its first exercise. */
  private showOwn(played: OwnPlayedWorkout): void {
    this.selectedSession.set(played.sessionId);
    this.activeExerciseIndex.set(0);
    this.landedSessionId = played.sessionId;
    this.workoutUnit.set(this.unitFor(played));
    this.unitSessionId = played.sessionId;
    this.settleOwnUnit(played);
  }

  /** Training closed meanwhile: the page says so, as it does when a set is refused for it. */
  private async refreshAccess(generation: number): Promise<void> {
    try {
      const access = await withinLimit(this.api.getMyUpcomingTraining());
      if (!this.ownsContext(generation) || access.isAllowed) return;
      this.heldDay.update((day) =>
        day ? { ...day, isAllowed: false, accessReason: access.accessReason } : day,
      );
    } catch {
      /* The refusal's own words still say what happened. */
    }
  }

  /**
   * The ✓'s write goes into the queue (CX34b1, the lead's call L391), never straight out: kept on the phone before it is
   * sent, and taken off when TB Gym answers it. Its checks come first, as before. "Saving…" shows from the first second
   * and the ✓'s eight seconds count from the tap (CX05a): answered in them, the set, its record, the moment and the
   * buzz, as before; not answered in them, or with no signal, the set is drawn logged in the muted colour with its line,
   * "Waiting for a signal. It's sent by itself.", and the next set can be logged at once. Nothing gives up behind
   * another write any more.
   */
  protected async saveSet(
    workout: ClientWorkoutView,
    set: ClientSetView,
    way: SetLogging = 'Reps',
  ): Promise<SetEnd> {
    return this.scope.run(
      `set:${set.performanceId}`,
      async (owner): Promise<SetEnd> => {
        const tenantId = this.tenants.selectedTenantId();
        if (
          !workout.workoutExecutionId ||
          !set.performanceId ||
          workout.executionVersion === null ||
          tenantId === null
        ) {
          return 'failed';
        }

        const workoutId = workout.workoutExecutionId;
        const setId = set.performanceId;
        const generation = this.contextGeneration;
        const snapshot = snapshotWorkoutSetDraft(this.setDrafts(), setId);
        if (!snapshot || this.savingSetIds().has(setId)) {
          return 'failed';
        }
        if (way !== 'Minutes' && !hasLoadUnitForActualLoad(snapshot, set.prescribedLoadUnit)) {
          this.reportSetError(setId, $localize`Select kg or lb before saving a load.`, true);
          return 'failed';
        }
        // A time the server would refuse is said before the round trip, as an effort is (TRN-055, CLIENT-5).
        if (timeOutOfRange(snapshot, way)) {
          this.reportSetError(
            setId,
            way === 'Minutes'
              ? $localize`Type whole minutes from 1 to ${formatNumber(CARDIO_MINUTES_MAX, this.locale)}:most:.`
              : $localize`Type whole seconds from 1 to ${formatNumber(HOLD_SECONDS_MAX, this.locale)}:most:.`,
            true,
          );
          return 'failed';
        }
        // The server's own refusal would cost a round trip and read like a system (CLIENT-5). Cardio sends no effort.
        const effort = way === 'Minutes' ? null : effortOutOfRange(snapshot);
        if (effort) {
          // The wrong box is shown: on the row when the program asks how hard each set felt (F7), else under More options.
          if (!this.asksEffort(workout)) this.optionsToggled(set, true);
          const words = this.setWords();
          this.reportSetError(setId, effort === 'rpe' ? words.rpeRefusal : words.rirRefusal, true);
          return 'failed';
        }

        // A ✓'s eight seconds count from the tap (CX05a): its time behind another write included.
        const tapLimit = new PlayerDeadline();
        const current =
          this.day()?.workouts.find((item) => item.workoutExecutionId === workoutId) ?? workout;
        const queued = this.sets.enqueue({
          tenantId,
          workoutExecutionId: workoutId,
          sessionId: workout.sessionId,
          setPerformanceId: setId,
          body: waitingBody(snapshot, set.prescribedLoadUnit, way),
          version: numeric(current.executionVersion ?? workout.executionVersion),
          optionsOpen: this.optionsOpen().has(setId),
        });
        // The phone holds the most it keeps (L398): this set is not logged, and its numbers stay in its boxes.
        if (!queued) {
          this.reportSetError(setId, tooManyWaitingWords(), true);
          return 'failed';
        }
        this.clearMessages();
        this.setErrors.update((errors) => ({ ...errors, [setId]: '' }));
        this.awaitedKeys.add(queued.key);
        this.markSaving(setId, workoutId, true);
        let outcome: WaitingOutcome;
        try {
          outcome = await owner.wait(tapLimit.settle(queued.outcome));
        } catch {
          // The tap's eight seconds ran out with the write still on its way: it is sent on by itself.
          outcome = { kind: 'waiting' };
        } finally {
          this.awaitedKeys.delete(queued.key);
          // A set added here may have taken TB Gym's id while its ✓ waited (CX34b3).
          if (owner.current && this.ownsContext(generation))
            this.markSaving(this.sets.pairedId(setId), workoutId, false);
        }
        if (!owner.current || !this.ownsContext(generation)) return 'failed';
        if (outcome.kind === 'dropped' || outcome.kind === 'replaced') return 'failed';
        const nowId = this.sets.pairedId(setId);
        // Removed while its ✓ was out (CX34b3): TB Gym's answer is kept, but no rest, word or moment for a set gone.
        const removed = !this.day()?.workouts.some((item) =>
          item.exercises.some((exercise) =>
            exercise.sets.some((row) => row.performanceId === nowId),
          ),
        );
        if (removed) {
          if (outcome.kind === 'saved')
            this.heldDay.update((day) =>
              day ? applyWorkoutSetSaveToDay(day, outcome.answer) : day,
            );
          return 'failed';
        }
        if (outcome.kind === 'waiting') {
          // Drawn logged with its queued numbers (the day draws them); its draft holds them too, so Edit set opens on
          // them and Finish and leaving wait for nothing typed.
          const write = this.sets.waitingIn(tenantId).find((item) => item.key === queued.key);
          if (write) {
            this.setDrafts.update((drafts) =>
              applyWorkoutSetSave(drafts, waitingAsSaved(write, 0), snapshot.revision),
            );
          }
          this.editingSetIds.update((ids) => new Set([...ids].filter((id) => id !== nowId)));
          this.followLoggedSet(workoutId);
          return 'waiting';
        }
        const recorded = outcome.answer;
        // Read before the page updates: what the answer changes is the moment (W3).
        const moment = planSetMoment(this.day(), recorded, this.setRecords());
        this.heldDay.update((day) => (day ? applyWorkoutSetSaveToDay(day, recorded) : day));
        this.setDrafts.update((drafts) => applyWorkoutSetSave(drafts, recorded, snapshot.revision));
        this.followLoggedSet(workoutId);
        const record = savedRecordKind(recorded);
        this.markRecord(recorded.setPerformanceId, record);
        this.say(record ? recordToast(recorded, record, this.locale) : $localize`Set saved.`, true);
        buzzSet(record !== null, navigator);
        this.editingSetIds.update((ids) => new Set([...ids].filter((id) => id !== nowId)));
        if (moment) {
          afterNextRender(() => playSetMoment(this.host.nativeElement, moment, this.motion), {
            injector: this.injector,
          });
        }
        return 'saved';
      },
      'failed',
    );
  }

  /** A set's record mark from its save: a PR, a heaviest weight, most reps, or none (T12b). */
  private markRecord(setId: string, record: RecordKind | null): void {
    this.setRecords.update((records) => {
      const next = new Map(records);
      if (record) next.set(setId, record);
      else next.delete(setId);
      return next;
    });
  }

  /**
   * What the queue tells the page (CX34b1): a late answer applied quietly, a refusal for good said once, a read of the
   * workout's version kept, and at a run's end one line for the sets it saved late (L395).
   */
  private onWaiting(event: WaitingEvent): void {
    const tenant = this.tenants.selectedTenantId();
    switch (event.kind) {
      case 'saved':
        // A ✓ still within its eight seconds shows its own answer, moment and all.
        if (this.awaitedKeys.has(event.write.key) || event.write.tenantId !== tenant) return;
        // Counted whether or not the page shows its workout now (a read that failed with no signal shows none).
        this.applyLate(event.answer);
        this.lateSaved++;
        return;
      case 'dropped':
        if (event.drop.tenantId === tenant) void this.sayDrops();
        return;
      case 'read': {
        const read = event.read.program ?? null;
        const own = event.read.own ?? null;
        const version = read?.executionVersion ?? own?.version ?? null;
        const status = read?.status ?? own?.status ?? null;
        if (version === null || status !== 'InProgress') return;
        const shown = this.heldDay()?.workouts.find(
          (item) => item.workoutExecutionId === event.workoutExecutionId,
        );
        if (!shown) return;
        const moved = numeric(version) > numeric(shown.executionVersion ?? 0);
        this.takeVersion(event.workoutExecutionId, numeric(version));
        // Written to from another phone or tab meanwhile: once the run ends, after its own writes, the day is read
        // again, so what was logged there shows here too (CLIENT-3), typed numbers kept as on every read (TRN-017).
        // Once a version: a day read that lags the workout's own read never starts another.
        const key = `${event.workoutExecutionId}@${version}`;
        if (moved && !this.readAgainFor.has(key)) {
          this.readAgainFor.add(key);
          this.readAfterRun = true;
        }
        return;
      }
      case 'ended':
        if (this.lateSaved > 0) this.say(savedLateWords(this.lateSaved), true);
        this.lateSaved = 0;
        if (this.readAfterRun) {
          this.readAfterRun = false;
          void this.load(false);
        }
        return;
      case 'changed':
        if (event.change.tenantId === tenant)
          this.applyChange(event.change, event.view, event.setPerformanceId);
        return;
    }
  }

  /**
   * An add or a removal TB Gym answered (CX34b3): a set added here takes TB Gym's id, its typed numbers, unit, open
   * options and place on screen moving with it from the stand-in (item 2), then the workout takes the answer as a change
   * of one's own does. Nothing is said: "Set added." and "Set removed." were said at the tap.
   */
  private applyChange(change: WaitingChange, view: OwnWorkoutView, setId: string | null): void {
    if (change.kind === 'add' && setId) this.moveStandIn(change.setPerformanceId, setId);
    const held = this.heldDay()?.workouts.find(
      (item) => item.workoutExecutionId === change.workoutExecutionId,
    );
    // Shown only where the page holds the workout, and never over a newer read of it.
    if (!held || numeric(view.version) < numeric(held.executionVersion ?? 0)) return;
    this.applyOwnWorkout(view);
  }

  /** What the page holds of a set under its stand-in's id, moved to TB Gym's (CX34b3 item 2). */
  private moveStandIn(from: string, to: string): void {
    this.drawnAs.set(to, this.drawnAs.get(from) ?? from);
    this.setDrafts.update((drafts) => {
      const draft = drafts[from];
      if (!draft) return drafts;
      const moved: Record<string, WorkoutSetDraft> = { ...drafts, [to]: draft };
      delete moved[from];
      return moved;
    });
    const move = (ids: ReadonlySet<string>): ReadonlySet<string> =>
      ids.has(from) ? new Set([...ids].map((id) => (id === from ? to : id))) : ids;
    this.optionsOpen.update(move);
    this.editingSetIds.update(move);
    this.savingSetIds.update(move);
    this.slowSetIds.update(move);
    // "Saving…" not yet shown keeps counting its second under the new id.
    if (this.slowSetTimers.has(from)) {
      clearTimeout(this.slowSetTimers.get(from));
      this.slowSetTimers.delete(from);
      this.slowSet(to, true);
    }
    this.setErrors.update((errors) => {
      if (!(from in errors)) return errors;
      const moved: Record<string, string> = { ...errors, [to]: errors[from] };
      delete moved[from];
      return moved;
    });
  }

  /** What tells a set apart on screen: the first id it was drawn under, so a stand-in keeps its place (CX34b3). */
  protected setTrack(set: ClientSetView): string {
    return this.drawnAs.get(set.prescriptionId) ?? set.prescriptionId;
  }

  /**
   * A late answer, when it comes (item 5): if the page holds that workout, the set takes TB Gym's numbers and its record
   * mark, and loses its line; no moment, no buzz. Its draft follows unless the person is changing the set again.
   */
  private applyLate(answer: WorkoutSetSaveView): void {
    const workoutId = answer.workoutExecutionId;
    if (!this.heldDay()?.workouts.some((item) => item.workoutExecutionId === workoutId)) return;
    this.heldDay.update((day) => (day ? applyWorkoutSetSaveToDay(day, answer) : day));
    const setId = answer.setPerformanceId;
    const draft = this.setDrafts()[setId];
    if (draft && !draft.dirty && !this.waitingSetIds().has(setId)) {
      this.setDrafts.update((drafts) => applyWorkoutSetSave(drafts, answer, draft.revision));
    }
    this.markRecord(setId, savedRecordKind(answer));
    this.setErrors.update((errors) => ({ ...errors, [setId]: '' }));
    this.followLoggedSet(workoutId);
  }

  /**
   * Waiting writes dropped for good, said once each on the page's line (item 6), for the workouts this page holds; one
   * that came while the player was not on screen is said when it next shows that workout. A set refused alone gets its
   * numbers back in its boxes, unticked; a workout's refusal reads the day again first, so the page shows what TB Gym
   * holds, save a stopped plan's, which turns the workout finish-only.
   */
  private async sayDrops(): Promise<void> {
    const generation = this.contextGeneration;
    const held = new Set(
      (this.heldDay()?.workouts ?? [])
        .map((item) => item.workoutExecutionId)
        .filter((id): id is string => id !== null),
    );
    const drops = this.sets
      .takeDrops(this.tenants.selectedTenantId())
      .filter((drop) => held.has(drop.workoutExecutionId));
    if (drops.length === 0) return;
    for (const drop of drops) if (drop.reason === 'refused') this.restoreRefused(drop);
    const whole = drops.filter((drop) => drop.reason !== 'refused');
    if (whole.some((drop) => drop.reason === 'closed')) await this.refreshAccess(generation);
    // A plan that stopped leaves the workout open, finish-only, with no read (CX20b3).
    if (whole.some((drop) => drop.reason !== 'plan-closed')) await this.load(false);
    if (!this.ownsContext(generation)) return;
    for (const drop of whole) {
      if (drop.reason === 'plan-closed') this.markFinishOnly(drop.workoutExecutionId);
    }
    const last = drops.at(-1)!;
    if (last.reason === 'refused' && last.setPerformanceId) {
      this.reportSetError(last.setPerformanceId, dropWords(last), true);
    } else {
      this.reportError(dropWords(last), true);
    }
  }

  /** A set TB Gym refused (a 400, a key clash): its queued numbers back in its boxes, unticked, its options as left. */
  private restoreRefused(drop: WaitingDrop): void {
    const write = drop.last;
    const setId = drop.setPerformanceId;
    if (!write || !setId || !this.setDrafts()[setId]) return;
    const saved = waitingAsSaved(write, 0);
    this.setDrafts.update((drafts) =>
      updateWorkoutSetDraft(drafts, setId, {
        actualRepetitions: saved.actualRepetitions,
        actualLoad: saved.actualLoad,
        actualLoadUnit: saved.actualLoadUnit,
        actualDurationSeconds: saved.actualDurationSeconds ?? null,
        actualRpe: saved.actualRpe,
        actualRir: saved.actualRir,
        clientNote: saved.clientNote,
        isCompleted: false,
      }),
    );
    if (write.optionsOpen) this.optionsOpen.update((ids) => new Set([...ids, setId]));
  }

  /**
   * The workout's program lost its plan (TRN-034, TRN-040): no set of it can be logged any more, so it turns
   * finish-only at once, with no read (CX20b3). The numbers typed stay in their boxes, switched off (L195), and Finish
   * and leaving wait for none of them.
   */
  private markFinishOnly(workoutId: string): void {
    const sessionId = this.day()?.workouts.find(
      (item) => item.workoutExecutionId === workoutId,
    )?.sessionId;
    if (!sessionId || this.finishOnlyIds().has(sessionId)) return;
    this.finishOnlyIds.update((ids) => new Set([...ids, sessionId]));
  }

  /**
   * In a workout of one's own the sets below a set just logged, untouched and with nothing last time,
   * start from it (TRN-029, trainee fix plan T5a), as a read again would start them; typed ones stay. Its
   * unit, once logged, holds for the workout as on every read.
   */
  private followLoggedSet(workoutId: string): void {
    const day = this.day();
    const workout = day?.workouts.find((item) => item.workoutExecutionId === workoutId);
    if (!day || !isOwnWorkout(workout) || workout.status === 'Completed') return;
    this.setDrafts.update((drafts) => ({
      ...drafts,
      ...reconcileWorkoutSetDrafts({ ...day, workouts: [workout] }, drafts, this.chosenUnits),
    }));
    this.settleOwnUnit(workout);
  }

  protected async logSet(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
    set: ClientSetView,
    event: Event,
  ): Promise<void> {
    // One lane per set: a second set ticked while the first saves must not cancel the first set's
    // rest timer and focus return (WEA-11).
    return this.scope.run(`logSet:${set.performanceId}`, async (owner) => {
      const cannotLog = () =>
        !this.day()?.isAllowed ||
        this.busy() ||
        this.isFinishOnly(workout) ||
        (set.performanceId !== null && this.savingSetIds().has(set.performanceId));
      if (cannotLog()) return;
      // A last time + step set counts only with the reps done (TRN-029 v2), and a set of one's own with
      // reps or a weight (TRN-033, T5a). Asked before the set is marked logged, so it stays untouched:
      // nothing is sent, no rest starts, Finish and leaving wait for nothing.
      let draft = this.setDraft(set);
      const nudge = this.nudgeOf(workout, exercise, set, draft);
      if (set.performanceId && nudge) {
        this.reportSetError(set.performanceId, nudge, true);
        return;
      }
      const way = setLoggingOf(exercise);
      // Read inside the tap: once a question below has been answered the event is gone.
      const trigger = event.currentTarget as HTMLElement | null;
      const restoreFocus = trigger !== null && document.activeElement === trigger;
      // A load nothing names a unit for is asked "kg or lb?", never refused (TRN-016, CX01). The pick is a
      // tap on the unit at the top, and the same tap then goes on; closing the question logs nothing.
      // Cardio holds no weight, so it is never asked (L368).
      if (set.performanceId && way !== 'Minutes' && wantsLoadUnit(draft, set.prescribedLoadUnit)) {
        const shown = this.loadUnitOf(set);
        if (shown) {
          // Typed before a read named the workout's unit: the box already shows it, so it is not asked.
          this.updateSetDraft(set, { actualLoadUnit: shown });
        } else {
          const unit = await owner.wait(this.askUnit());
          if (!unit) {
            if (trigger?.isConnected) trigger.focus();
            return;
          }
          if (cannotLog() || this.activeWorkout()?.sessionId !== workout.sessionId) return;
          this.chooseUnit(unit);
        }
        draft = this.setDraft(set);
      }
      // A load far above last time on a set of one's own is asked about first (TRN-033, T5a); Fix it,
      // or closing the question, leaves the set untouched with its weight ready to change.
      const far =
        isOwnWorkout(workout) && way !== 'Minutes' ? farAboveLastTime(exercise, draft) : null;
      if (far && set.performanceId) {
        const confirmed = await owner.wait(
          this.ask(
            $localize`Is that right?`,
            $localize`${this.loadWords(far.load, far.unit)}:load: is far above your last ${this.loadWords(far.heaviest, far.unit)}:lastLoad:.`,
            $localize`Log it`,
            $localize`Fix it`,
          ),
        );
        if (!confirmed) {
          this.focusLoad(set.performanceId);
          return;
        }
        if (cannotLog()) return;
      }
      // A set of one's own rests too (CX12), though it carries no rest: a coach's workout's guided set on its guide
      // (CX11b2) until a choice is made there, any other at the exercise's length kept on this phone (1:30 until
      // chosen, or none). A program's set rests as prescribed. Each is owned as a program's rest is.
      const own = isOwnWorkout(workout);
      const rest = own
        ? this.restLengths.restAfter(workout, exercise, set)
        : Number(set.restSeconds ?? 0);
      // Still inside the tap: a phone plays the rest's closing tone only once a tap allowed sound.
      if (rest > 0) this.rests.prepareSound();
      this.updateSetDraft(set, { isCompleted: true });
      // A set waiting for a signal is logged on this phone: it rests and moves on as a saved one does (CX34b1).
      const ended = await owner.wait(this.saveSet(workout, set, way));
      if (ended !== 'failed' && set.performanceId) {
        if (rest > 0) {
          this.rests.start(rest, {
            sessionId: workout.sessionId,
            name: workout.name,
            exercise: exercise.performanceId,
            own,
          });
        }
        // A set added here may have taken TB Gym's id meanwhile (CX34b3).
        this.restoreSetFocus(this.sets.pairedId(set.performanceId), 'edit', trigger, restoreFocus);
      } else if (set.performanceId) {
        // The ✓ was disabled while it saved, which leaves focus on the page: it goes back to the ✓ (CX05a). A refusal
        // that took focus to the page's line keeps it there.
        this.restoreSetFocus(this.sets.pairedId(set.performanceId), 'tick', trigger, restoreFocus);
      }
    });
  }

  /**
   * Enter in a box of the set does what ✓ does (CX45a): the same `logSet`, its checks in the same order, with the box
   * as its trigger. Angular's `keydown.enter` matches a bare Enter alone; a held key's repeats and an input method
   * still composing do nothing. Where ✓ is disabled nothing is sent, and nothing reaches `logSet`: a second call on the
   * set's lane would cut off the first one's rest and focus.
   */
  protected logSetByEnter(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
    set: ClientSetView,
    event: Event,
  ): void {
    const key = event as KeyboardEvent;
    if (key.isComposing || key.keyCode === 229) return;
    key.preventDefault();
    const id = set.performanceId;
    if (
      key.repeat ||
      !id ||
      !workout.workoutExecutionId ||
      workout.status === 'Completed' ||
      this.isFinishOnly(workout) ||
      !this.day()?.isAllowed ||
      this.busy() ||
      this.savingSetIds().has(id)
    ) {
      return;
    }
    void this.logSet(workout, exercise, set, event);
  }

  /**
   * Edit set takes focus once Enter has logged its set; the same key still held would press it on its next repeat
   * and open the set again (CX45a review). A held Enter's repeats do nothing there; a fresh press still edits.
   */
  protected ignoreHeldEnter(event: Event): void {
    if ((event as KeyboardEvent).repeat) event.preventDefault();
  }

  /** "800 kg", in the page's locale, for the question about a far-off load. */
  private loadWords(load: number, unit: TrainingLoadUnit): string {
    return `${formatNumber(load, this.locale, '1.0-2')} ${unitWord(unit)}`;
  }

  /**
   * The set's weight box, focused with its number selected so it can be typed over (Fix it, T5a). Called
   * once the question has closed, which has already given focus back to ✓, so nothing moves it again.
   */
  private focusLoad(setId: string): void {
    const box = (this.host.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      `input[data-set-focus="input"][data-set-id="${setId}"]`,
    );
    box?.focus();
    box?.select();
  }

  protected editSet(set: ClientSetView, event: Event): void {
    if (!set.performanceId) {
      return;
    }

    const trigger = event.currentTarget as HTMLElement | null;
    const restoreFocus = trigger !== null && document.activeElement === trigger;
    this.editingSetIds.update((ids) => new Set([...ids, set.performanceId!]));
    this.restoreSetFocus(set.performanceId, 'input', trigger, restoreFocus);
  }

  protected collapsed(set: ClientSetView): boolean {
    return (
      set.isCompleted &&
      !this.setDraft(set)?.dirty &&
      (!set.performanceId || !this.editingSetIds().has(set.performanceId))
    );
  }

  protected setTypeLabel(type: ClientSetView['setType']): string {
    const labels: Record<string, string> = {
      Normal: $localize`Working set`,
      WarmUp: $localize`Warm-up`,
      Warmup: $localize`Warm-up`,
      TopSet: $localize`Top set`,
      BackOff: $localize`Back-off set`,
      Backoff: $localize`Back-off set`,
      DropSet: $localize`Drop set`,
      Amrap: $localize`As many reps as prescribed`,
      AMRAP: $localize`As many reps as prescribed`,
      Top: $localize`Top set`,
      Drop: $localize`Drop set`,
      Failure: $localize`To failure`,
    };
    return labels[type] ?? $localize`Set`;
  }

  protected restLabel(seconds: number | string): string {
    const value = Number(seconds);
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  }

  protected clockLabel(seconds: number | string): string {
    const safe = Math.max(0, Math.floor(Number(seconds)));
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
  }

  protected elapsed(workout: ClientWorkoutView): number {
    return workout.startedAtUtc
      ? Math.max(0, Math.floor((this.now() - Date.parse(workout.startedAtUtc)) / 1000))
      : 0;
  }

  /**
   * The header's time: counting from the start while the workout runs, and once it is finished the
   * time it took, as its finish summary says, which stays put (UIQ-1). Null when there is none, and for a
   * workout started on an earlier day, running or finished: its "Started for {day}" says enough (CX47c2, L332).
   */
  protected workoutSeconds(workout: ClientWorkoutView): number | null {
    if (this.startedEarlier(workout)) return null;
    if (workout.status === 'Completed') {
      return workout.durationSeconds == null ? null : numeric(workout.durationSeconds);
    }
    return workout.startedAtUtc ? this.elapsed(workout) : null;
  }

  /** The rest after an exercise's last set is the rest before the next, so it keeps running. */
  protected showExercise(index: number): void {
    const workout = this.activeWorkout();
    if (!workout || index < 0 || index >= workout.exercises.length) return;
    this.activeExerciseIndex.set(index);
  }

  protected touchStart(event: TouchEvent): void {
    const touch = event.changedTouches[0];
    this.touchOrigin = touch ? { x: touch.clientX, y: touch.clientY } : null;
  }

  /** A swipe more sideways than up or down changes exercise; a scroll that drifts never does (E13). */
  protected touchEnd(event: TouchEvent): void {
    const origin = this.touchOrigin;
    this.touchOrigin = null;
    const touch = event.changedTouches[0];
    if (!origin || !touch) return;
    const across = touch.clientX - origin.x;
    const down = touch.clientY - origin.y;
    if (Math.abs(across) < 70 || Math.abs(across) <= Math.abs(down)) return;
    this.showExercise(this.activeExerciseIndex() + (across < 0 ? 1 : -1));
  }

  protected touchCancel(): void {
    this.touchOrigin = null;
  }

  /**
   * Choosing kg or lb is not an edit: it relabels typed loads and restarts untouched sets (CLIENT-1).
   * While the account never chose a unit, the first one picked becomes the account's (TRN-029 v3).
   */
  protected chooseUnit(value: string): void {
    const unit = (value || null) as TrainingLoadUnit | null;
    this.workoutUnit.set(unit);
    const workout = this.activeWorkout();
    if (!workout) return;
    this.unitSessionId = workout.sessionId;
    if (!unit) return;
    this.accountUnit.adopt(unit);
    this.chosenUnits.set(workout.sessionId, unit);
    this.setDrafts.update((drafts) => withWorkoutUnit(drafts, workout, unit));
  }

  protected selectWorkout(sessionId: string): void {
    if (sessionId === this.activeWorkout()?.sessionId) return;
    this.selectedSession.set(sessionId);
    const workout = this.day()?.workouts.find((item) => item.sessionId === sessionId);
    this.activeExerciseIndex.set(workout ? this.landingIndex(workout) : 0);
    this.landedSessionId = sessionId;
    this.workoutUnit.set(workout ? this.unitFor(workout) : null);
    this.unitSessionId = sessionId;
    this.settleOwnUnit(workout);
    if (workout?.status === 'InProgress') void this.keepScreenAwake();
    else this.releaseScreen();
  }

  /**
   * The unit a workout shows: the one the client chose for it, else where TRN-029 v3 starts it, with
   * the account's chosen unit last (`null` leaves it out).
   */
  private unitFor(
    workout: ClientWorkoutView,
    account: TrainingLoadUnit | null = this.accountUnit.chosen(),
  ): TrainingLoadUnit | null {
    return (
      this.chosenUnits.get(workout.sessionId) ??
      startingWorkoutUnit(workout, this.setDrafts(), account)
    );
  }

  /** A workout's name as drawn: one's own nobody named reads "Your workout" (CX03b2). */
  protected workoutName(workout: ClientWorkoutView): string {
    return shownWorkoutName(workout.name, isOwnWorkout(workout));
  }

  /** A coach's workout's eyebrow (CX11b2): "Full Body Starter · Week 1", over its session's name. */
  protected readonly coachEyebrow = computed(() => {
    const source = coachWorkoutSource(this.activeWorkout());
    return source ? coachWorkoutEyebrow(source) : null;
  });

  /**
   * A guided exercise's lines under its name (CX11b2): "3 × 10–12" and "Pick a weight you could lift about 14 times.",
   * each where its guide gives it; null on any other exercise.
   */
  protected guideLines(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
  ): { readonly sets: string | null; readonly couldLift: string | null } | null {
    const guide = exerciseGuide(workout, exercise);
    if (!guide) return null;
    const times = nullableNumeric(guide.couldLiftAbout);
    const sets = guideSetsCount(guide);
    const couldLift = times === null ? null : couldLiftWords(times);
    return sets || couldLift ? { sets, couldLift } : null;
  }

  /** A guided set's line, read after "Guide:" (CX11b2); null on a set beyond the guide or one it says nothing of. */
  protected guideLine(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
    set: ClientSetView,
  ): string | null {
    const guide = setGuide(workout, exercise, set);
    return guide ? guideSetWords(guide, this.locale) : null;
  }

  /** The rest chip's choices (CX12): no timer, then the lengths as the rest card writes them. */
  protected readonly restChoices: readonly UiMenuItem[] = REST_CHOICES.map((seconds) => ({
    label:
      seconds === 0
        ? $localize`:an exercise's rest chip, a choice|No rest timer after this exercise's sets:No timer`
        : restLength(seconds),
    action: String(seconds),
  }));

  /**
   * What an exercise's rest chip reads in a running workout of one's own (CX12): the rest its next set starts, "Rest
   * 1:30" or "No rest timer", and the choice it matches, if any (a guide's 1:15 matches none).
   */
  protected restChipOf(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
  ): { readonly label: string; readonly current: string | null } {
    const seconds = isOwnWorkout(workout) ? this.restLengths.nextRest(workout, exercise) : 0;
    return {
      label:
        seconds > 0
          ? $localize`:an exercise's rest chip|The rest each set of this exercise starts, as the rest card writes it:Rest ${restLength(seconds)}:time:`
          : $localize`:an exercise's rest chip|No rest timer after this exercise's sets:No rest timer`,
      current: REST_CHOICES.includes(seconds) ? String(seconds) : null,
    };
  }

  /** A length chosen on the chip holds from the exercise's next set; a rest already counting keeps its time (CX12). */
  protected chooseRest(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
    action: string,
  ): void {
    if (!isOwnWorkout(workout) || workout.status === 'Completed') return;
    this.restLengths.chooseFor(workout, exercise, Number(action));
  }

  private workoutHint(workout: ClientWorkoutView, startedFor: string | undefined): string {
    if (isOwnWorkout(workout)) {
      return workout.status === 'Completed'
        ? $localize`Your own · done`
        : $localize`Your own · in progress`;
    }
    if (startedFor) {
      return $localize`Started for ${formatDate(startedFor, 'EEE d MMM', this.locale)}`;
    }
    if (workout.status === 'Completed') return $localize`Today · done`;
    return workout.status === 'InProgress'
      ? $localize`Today · in progress`
      : $localize`Today · not started`;
  }

  /**
   * The exercise the coach prescribed, then the alternatives they approved at assignment. Once a set
   * is logged, the lift it was done as stays for this workout (CLIENT-2): the others are still listed,
   * closed, saying why.
   */
  protected swapChoices(exercise: ClientExerciseView): UiMenuItem[] {
    const logged = exercise.sets.some((set) => set.isCompleted);
    const closed = (exerciseId: string) => logged && exerciseId !== exercise.actualExerciseId;
    const why = $localize`Not this workout: a set is logged as ${exercise.actualExerciseName}:exercise:`;
    return [
      {
        label: exercise.prescribedExerciseName,
        hint: closed(exercise.prescribedExerciseId)
          ? why
          : this.hasCoach()
            ? $localize`The one your coach prescribed`
            : $localize`The one the program lists`,
        action: exercise.prescribedExerciseId,
        disabled: closed(exercise.prescribedExerciseId),
      },
      ...exercise.alternatives.map((alternative) => ({
        label: alternative.name,
        hint: closed(alternative.exerciseId) ? why : undefined,
        action: alternative.exerciseId,
        disabled: closed(alternative.exerciseId),
      })),
    ];
  }

  /** Last time's numbers on this set, by position, as the drafts read them (TRN-029). */
  /**
   * Why the coach set this lift's weight (notes plan N6c): "Up 2 kg · all 3 × 10 done on Tue", from the day's own
   * date. None on a swap, as the Target line leaves the coach's weight out there (TRN-029).
   */
  protected weightNote(exercise: ClientExerciseView): WeightNoteLine | null {
    const note = exercise.weightNote;
    const today = this.day()?.localDate;
    return note && today && !exercise.wasSubstituted
      ? weightNoteLine(note, today, this.locale)
      : null;
  }

  /** How to do the lift shown (trainee fix plan T7): its words, or none, which draws no fold. */
  protected howToDo(exercise: ClientExerciseView): string | null {
    return exercise.instructions?.trim() || null;
  }

  protected previousSet(exercise: ClientExerciseView, set: ClientSetView) {
    return previousSetFor(exercise, set);
  }

  /**
   * "57.5 kg × 7", in the unit it was lifted in, "20 reps", "45 s · 10 kg" (L366), or a dash when this set has no last
   * time.
   */
  protected previousLabel(prior: PreviousSetPerformanceView | null): string {
    if (!prior) return '—';
    return setFigures(
      nullableNumeric(prior.repetitions),
      nullableNumeric(prior.load),
      prior.loadUnit,
      this.locale,
      nullableNumeric(prior.durationSeconds ?? null),
    );
  }

  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible' && this.activeWorkout()?.status === 'InProgress') {
      void this.keepScreenAwake();
    }
  };

  /**
   * A stepper's tap: a weight by 2.5 kg or 5 lb, reps by one, a hold by 5 seconds and cardio by a minute (L364). A time
   * stays within its box's limits, and an empty time box's − leaves it empty.
   */
  protected stepSet(
    set: ClientSetView,
    field: 'load' | 'reps' | 'seconds' | 'minutes',
    direction: number,
  ): void {
    const draft = this.setDraft(set);
    if (!draft) return;
    if (field === 'seconds' || field === 'minutes') {
      const typed = draft.actualDurationSeconds;
      const empty = typed === null || typed === '' || !Number.isFinite(Number(typed));
      if (empty && direction < 0) return;
      const step = field === 'seconds' ? 5 : 60;
      const most = field === 'seconds' ? HOLD_SECONDS_MAX : CARDIO_MINUTES_MAX * 60;
      const from = empty ? 0 : Number(typed);
      this.updateSetDraft(set, {
        actualDurationSeconds: Math.min(
          most,
          Math.max(step === 5 ? 1 : 60, from + step * direction),
        ),
      });
      return;
    }
    if (field === 'load') {
      const unit = this.loadUnitOf(set);
      const step = unit === 'Pound' ? 5 : 2.5;
      this.updateSetDraft(set, {
        actualLoad: Math.max(0, Number(draft.actualLoad ?? 0) + step * direction),
        actualLoadUnit: unit,
      });
    } else {
      this.updateSetDraft(set, {
        actualRepetitions: Math.max(0, Number(draft.actualRepetitions ?? 0) + direction),
      });
    }
  }

  /**
   * Keeps the screen on while a workout is in progress (X3). The phone releases the lock whenever it locks
   * or the tab is hidden, so a released one is asked for again; one ask at a time, and a lock that arrives
   * after the workout was finished, or in another space, is given back.
   */
  private async keepScreenAwake(): Promise<void> {
    if (!('wakeLock' in navigator) || this.wakeLockPending) return;
    if (this.wakeLock && !this.wakeLock.released) return;
    const generation = this.contextGeneration;
    this.wakeLockPending = true;
    let lock: WakeLockSentinel | null = null;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      // The workout remains usable when the browser or device refuses Wake Lock.
    } finally {
      this.wakeLockPending = false;
    }
    if (!lock) return;
    if (this.ownsContext(generation) && this.activeWorkout()?.status === 'InProgress') {
      this.wakeLock = lock;
      return;
    }
    void lock.release();
    // A space switched while the ask was out: the space now shown may have a workout of its own running.
    if (!this.ownsContext(generation) && this.activeWorkout()?.status === 'InProgress') {
      void this.keepScreenAwake();
    }
  }

  /** Lets the screen sleep again: the workout shown is finished, or the page is going. */
  private releaseScreen(): void {
    void this.wakeLock?.release();
    this.wakeLock = null;
  }

  /** The finish's one line in TB Gym's own space (CX14d): "34 min · 8 sets · 4 moves", from its sets when begun earlier. */
  protected finishLineOf(summary: WorkoutFinishSummaryView): string {
    return finishLine(summary, this.finishedMoves(), this.finishedEarlier());
  }

  /** "Your starting line: 4 moves, 8 sets." in TB Gym's own space (CX14d). */
  protected startingHeadingOf(summary: WorkoutFinishSummaryView): string {
    return finishStartingHeading(summary);
  }

  /**
   * A logger is asked their days a week at the finish (CX14d item 2): a trainee of the house whom Max does not coach,
   * following no starter, with no program, whose answers hold no days, no count and no "Not sure yet".
   */
  private asksDays(): boolean {
    if (!this.plainWords() || this.voice() !== 'trainee') return false;
    if (this.day()?.starter || this.upcoming()?.hasAssignedProgram !== false) return false;
    const answers = this.self.profile()?.answers;
    return (
      answers != null &&
      answers.days.length === 0 &&
      answers.daysPerWeek === null &&
      !answers.daysPerWeekNotSure
    );
  }

  /**
   * The calendar ask at this finish (CX29b1, the lead's calls L414, L415 and L419): a first finish in TB Gym's own space
   * for a trainee whom Max does not coach, whose answers keep weekdays, with no next session or one on a chosen day. The
   * box starts at when the workout started, to the nearest half hour in the house's zone; without the house's today or
   * zone nothing is asked.
   */
  private calendarAskFor(response: WorkoutExecutionView): FinishCalendarAsk | null {
    const summary = response.finishSummary ?? null;
    const answers = this.self.profile()?.answers;
    const today = this.day()?.localDate;
    const zone = this.upcoming()?.timeZoneId;
    if (!summary || !answers || !today || !zone) return null;
    if (!calendarAsked(summary, this.voice(), answers, this.plainWords())) return null;
    return {
      days: answers.days,
      today,
      zone,
      time: defaultSessionTime(
        response.completedAtUtc ?? new Date().toISOString(),
        Number(summary.durationSeconds),
        zone,
      ),
    };
  }

  /**
   * An answered ask lets the install card in (CX29b2, L421). "Not now" closes the ask and focus goes on to the card's
   * heading when it shows, else to Back to Today; after the press the ask keeps its line, which keeps focus (L417).
   */
  protected calendarAnswered(answer: CalendarAnswer): void {
    this.installAsked.set(true);
    if (answer !== 'not-now') return;
    this.calendarAsk.set(null);
    afterNextRender(
      () => {
        const host: HTMLElement = this.host.nativeElement;
        const next =
          host.querySelector<HTMLElement>('app-install-card h3') ??
          host.querySelector<HTMLElement>('.finish-home');
        next?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The install card's "Not now", or an install the browser answered: focus goes on to Back to Today (CX29b2). */
  protected installClosed(): void {
    afterNextRender(
      () => {
        const host: HTMLElement = this.host.nativeElement;
        host.querySelector<HTMLElement>('.finish-home')?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The summary's sets logged: "3 / 3" after a program's workout, "3" after one's own (T5a). */
  protected setsFigure(summary: WorkoutFinishSummaryView): string {
    return finishSetsFigure(
      Number(summary.completedSetCount),
      Number(summary.totalSetCount),
      this.finishedOwn(),
    );
  }

  protected loggedSetCount(workout: ClientWorkoutView): number {
    return workout.exercises.flatMap((exercise) => exercise.sets).filter((set) => set.isCompleted)
      .length;
  }

  protected totalSetCount(workout: ClientWorkoutView): number {
    return workout.exercises.reduce((total, exercise) => total + exercise.sets.length, 0);
  }

  protected exerciseCompletion(exercise: ClientExerciseView): number {
    return exercise.sets.length
      ? (100 * exercise.sets.filter((set) => set.isCompleted).length) / exercise.sets.length
      : 0;
  }

  /**
   * "Finish workout?" in the kit's dialog (E14): focus moves into it and its question is read out, as
   * Remove exercise's is; closing it keeps training. The workout finished is the one shown once answered.
   */
  protected async requestFinish(shownWorkout: ClientWorkoutView): Promise<void> {
    this.clearMessages();
    const generation = this.contextGeneration;
    let workout = shownWorkout;
    // Sets waiting for a signal go first: Finish runs the queue for the workout and waits for it within its eight
    // seconds; with sets still waiting it finishes nothing and says so (CX34b1, the lead's call L394).
    const workoutId = workout.workoutExecutionId;
    if (workoutId && this.sets.setsWaiting(workoutId) > 0) {
      this.busy.set(true);
      const slow = this.sayWhileSlow();
      let left: number;
      try {
        left = await this.sets.flush(workoutId);
      } finally {
        slow();
        if (this.ownsContext(generation)) this.busy.set(false);
      }
      if (!this.ownsContext(generation)) return;
      if (left > 0) {
        this.reportError(finishWaitingWords(left), true);
        return;
      }
      const read = this.day()?.workouts.find((item) => item.sessionId === workout.sessionId);
      if (!read || read.status === 'Completed') return;
      workout = read;
    }
    if (this.finishWaits(workout)) return;
    const logged = this.loggedSetCount(workout);
    const total = this.totalSetCount(workout);
    // A workout of one's own with nothing logged may be finished empty or discarded (T9c). Once finished it can
    // still be removed and its logged sets corrected from its page, so its question promises nothing about
    // afterwards but what stays true: a set left empty is never logged later (T9b). A program's stays frozen.
    const counted = !isOwnWorkout(workout)
      ? $localize`${logged}:logged: of ${total}:total: sets logged. You can’t change this workout afterwards.`
      : logged === 0
        ? $localize`Nothing is logged yet. Finish it empty, or discard it.`
        : logged < total
          ? $localize`${logged}:logged: of ${total}:total: sets logged. The empty ones can’t be logged afterwards.`
          : $localize`${logged}:logged: of ${total}:total: sets logged.`;
    // A note typed and not yet saved goes with the finish (TRN-017), so the question says where it goes (D11).
    const message = this.noteAtFinish(workout)
      ? `${counted} ${
          this.notesReachCoach(workout)
            ? $localize`Your note is sent to your coach.`
            : $localize`Your note is saved with the workout.`
        }`
      : counted;
    // While the house keeps routines, a workout of one's own is named as it is finished (T10b, T10a's item 4); a
    // read of them still under way is waited for, so a quick Finish never asks without the name. A coach's workout
    // keeps its session's name, so it asks none (CX11b2).
    const nameable = isOwnWorkout(workout) && !workout.source;
    if (nameable && this.routinesPending) await this.routinesPending;
    if (!this.ownsContext(generation)) return;
    const named = nameable && this.routines() !== null;
    let name: string | null = null;
    if (named) {
      const answer = await this.askFinishOwn(message, workout.name);
      if (answer === null) return;
      name = answer.name;
    } else {
      const confirmed = await this.ask(
        $localize`Finish workout?`,
        message,
        $localize`Confirm finish`,
        $localize`Keep training`,
      );
      if (!confirmed) return;
    }
    if (!this.ownsContext(generation) || this.busy()) return;
    const current = this.activeWorkout();
    if (current?.sessionId !== workout.sessionId || current.status === 'Completed') return;
    await this.complete(current, name && name !== current.name ? name : null);
  }

  /**
   * "Finish workout?" with "Name this workout (optional)" (T10b), dark over the player as every question of
   * its; closing it keeps training. The box starts from the workout's name, unless it is only "Workout".
   */
  private async askFinishOwn(message: string, current: string): Promise<FinishAnswer> {
    this.removeMessage.set(message);
    this.removeConfirm.set($localize`Confirm finish`);
    this.removeCancel.set($localize`Keep training`);
    this.finishName.set(current === OWN_WORKOUT_NAME ? '' : current);
    const dialog = this.dialogs.open<FinishAnswer>(this.finishOwnDialog(), {
      title: $localize`Finish workout?`,
      closeLabel: $localize`Close`,
      closeOnNavigation: false,
      mode: 'dark',
    });
    this.questionRef = dialog;
    const answer = await firstValueFrom(dialog.closed);
    if (this.questionRef === dialog) this.questionRef = null;
    return answer ?? null;
  }

  /** Reads the routines once for a running workout of one's own, however it came to be shown (T10b). */
  private readRoutinesFor(workout: ClientWorkoutView): void {
    if (
      !isOwnWorkout(workout) ||
      !workout.workoutExecutionId ||
      workout.status === 'Completed' ||
      workout.workoutExecutionId === this.routinesReadFor
    ) {
      return;
    }
    this.routinesReadFor = workout.workoutExecutionId;
    void this.loadRoutines();
  }

  /** The trainee's routines; a 404 says the house keeps them switched off, and any failure shows none. */
  private loadRoutines(): Promise<void> {
    const read = this.scope.run('routines', async (owner) => {
      try {
        // Finish waits for this read, so it has the player's limit too (CX05a): none read shows none.
        const list = mapRoutines(await owner.wait(withinLimit(this.ownApi.routines())));
        this.routines.set(list);
      } catch {
        if (owner.current) this.routines.set(null);
      }
    });
    const pending = read
      .then(() => undefined)
      .finally(() => {
        if (this.routinesPending === pending) this.routinesPending = null;
      });
    this.routinesPending = pending;
    return pending;
  }

  /** The finish screen's routine moved on elsewhere: the routines are read again. */
  protected routinesStale(): void {
    void this.loadRoutines();
  }

  /** The workout's menu (T9c): its one item discards a running workout of one's own. */
  protected workoutAction(action: string, workout: ClientWorkoutView): void {
    if (action === 'discard') void this.requestDiscard(workout);
  }

  /**
   * "Discard this workout?" (trainee fix plan T9c, D5): a running workout of one's own, started by mistake,
   * is taken out; the server keeps its rows with who and when, and it leaves every read. Its logged sets are
   * counted as Remove exercise counts them, a ✓ still saving included. Discarded, the player goes to Today
   * and a toast says so. Sets typed and not logged go with it, so nothing is asked about them.
   */
  protected async requestDiscard(workout: ClientWorkoutView): Promise<void> {
    const workoutId = workout.workoutExecutionId;
    if (!workoutId || !isOwnWorkout(workout) || workout.status === 'Completed') return;
    if (this.discarding !== null) return;
    this.discarding = workoutId;
    try {
      this.clearMessages();
      const generation = this.contextGeneration;
      const logged = workout.exercises
        .flatMap((exercise) => exercise.sets)
        .filter((set) => this.loggedOrLogging(set)).length;
      const message =
        logged === 0
          ? $localize`Nothing in it is kept.`
          : logged === 1
            ? $localize`Its logged set goes with it. It won’t be in your history.`
            : $localize`Its ${logged}:count: logged sets go with it. It won’t be in your history.`;
      const confirmed = await this.ask(
        $localize`Discard this workout?`,
        message,
        $localize`Discard workout`,
        $localize`Keep training`,
        'danger',
      );
      if (!confirmed || !this.ownsContext(generation)) return;
      if (!(await this.discardOwn(workoutId)) || !this.ownsContext(generation)) return;
      this.forgetWorkout(workoutId);
      await this.router?.navigate(['/']);
      this.toast.show($localize`Workout discarded.`, { tone: 'success' });
    } finally {
      this.discarding = null;
    }
  }

  /**
   * The discard itself, queued behind any set still saving to the workout (each moves the version) and sent
   * on the version the page holds then. A refusal reads the workout again and says why, as every change to
   * a workout of one's own does; asked again after it went, the server answers as done. What waits on the phone for the
   * workout goes first, and while it still waits nothing is sent (CX34b3 item 4, L405).
   */
  private async discardOwn(workoutId: string): Promise<boolean> {
    return this.scope.run(
      `own:${++this.ownChanges}`,
      async (owner) => {
        const generation = this.contextGeneration;
        const previous =
          this.workoutSaveQueues.get(workoutId) ?? Promise.resolve<WriteEnd>('saved');
        const operation = previous.then(async (ahead): Promise<WriteEnd> => {
          if (!this.ownsContext(generation)) return 'failed';
          // Queued behind a write TB Gym never answered: it gives up with it (CX05a).
          if (ahead === 'timed-out') {
            this.reportError(playerTimeoutWords.change(), true);
            return 'timed-out';
          }
          this.busy.set(true);
          this.clearMessages();
          const slow = this.sayWhileSlow();
          try {
            if (!(await this.queueSent(owner, workoutId, generation, false))) return 'failed';
            const behind = this.readFirst ? await owner.wait(this.readDay(false)) : NOT_READ;
            if (!this.ownsContext(generation)) return 'failed';
            if (behind.failed) throw behind.failure;
            const current = this.day()?.workouts.find(
              (item) => item.workoutExecutionId === workoutId,
            );
            // A discard whose wait ran out had landed: the read finds it gone (its own read's 404), so it is done.
            if (behind.read && !current) return 'saved';
            if (!current || current.status === 'Completed' || current.executionVersion == null) {
              return 'failed';
            }
            const limit = new PlayerDeadline();
            await owner.wait(limit.settle(this.csrf.refresh()));
            await owner.wait(
              this.sets.hold(workoutId, () =>
                limit.answer(
                  this.ownApi.discard(
                    workoutId,
                    numeric(this.versionOf(workoutId) ?? current.executionVersion!),
                  ),
                ),
              ),
            );
            return this.ownsContext(generation) ? 'saved' : 'failed';
          } catch (error) {
            if (!owner.current || !this.ownsContext(generation)) return 'failed';
            if (isPlayerTimeout(error)) {
              this.readFirst = true;
              this.reportError(playerTimeoutWords.change(), true);
              return 'timed-out';
            }
            const refusal = ownRefusal(error);
            if (refusal === 'closed') await this.refreshAccess(generation);
            else if (refusal !== null) await owner.wait(this.load(false));
            if (this.ownsContext(generation)) this.reportError(discardRefusalWords(error), true);
            return 'failed';
          } finally {
            slow();
            if (owner.current && this.ownsContext(generation)) this.busy.set(false);
          }
        });
        this.workoutSaveQueues.set(workoutId, operation);
        const done = await owner.wait(operation);
        if (this.workoutSaveQueues.get(workoutId) === operation) {
          this.workoutSaveQueues.delete(workoutId);
        }
        return done === 'saved';
      },
      false,
    );
  }

  /**
   * A workout gone from the record (discarded here or elsewhere) leaves the day with what this page held for
   * it: its drafts, its typed note and its screen lock, so leaving asks about nothing it took with it.
   */
  private forgetWorkout(workoutId: string): void {
    const gone = this.day()?.workouts.find((item) => item.workoutExecutionId === workoutId);
    if (!gone) return;
    this.heldDay.update((day) =>
      day
        ? { ...day, workouts: day.workouts.filter((item) => item.workoutExecutionId !== workoutId) }
        : day,
    );
    const day = this.day();
    if (day) {
      this.setDrafts.update((drafts) => reconcileWorkoutSetDrafts(day, drafts, this.chosenUnits));
    }
    delete this.workoutNotes[gone.sessionId];
    this.chosenUnits.delete(gone.sessionId);
    this.memory.forget(workoutId);
    this.rests.stop();
    this.releaseScreen();
  }

  /**
   * The phone's Back with something open over the player closes that one alone and the player stays at its
   * address (CX05b, the coachless review's L44): an open menu, else the kit's newest sheet or question, closed
   * as its × closes it (a sheet holding typed work asks first; a question closed is its safe answer), else
   * the demo. Every modal the player opens stays through Back (`closeOnNavigation: false`) for this. With
   * nothing open, Back leaves the player as it leaves any page.
   */
  closeTopOnBack(): boolean {
    const menu = this.menus().find((item) => item.isOpen());
    if (menu) return menu.dismiss();
    if (this.dialogs.closeTop()) return true;
    if (this.activeMedia()) {
      this.closeMedia();
      return true;
    }
    return false;
  }

  /**
   * The router takes the person to another page of TB Gym (×, Back, a link): sets changed and not logged, and the
   * note's words, wait in memory for when the player shows the workout again, and nothing is asked (CX05b2). An
   * ended session's way to sign-in passes here too, and there they would go, so it asks as a sign-out does.
   */
  async canLeave(): Promise<boolean> {
    if (this.auth.ended()) return this.confirmLosingWork('ended');
    this.keepTypedWork();
    return true;
  }

  /**
   * Asks before a workspace switch, a sign-out or an ended session takes the client away from sets they changed
   * but did not log, or a note they did not send (WEA-1): those would go with the session. Nothing is logged for
   * them on the way out: a set is logged only by its ✓. A sign-out or an ended session drops the sets waiting for a
   * signal too, so the question names them in one more sentence; a space switch keeps them, and asks nothing for them
   * (CX34b1, L393).
   */
  private async confirmLosingWork(why: LeaveReason | 'ended'): Promise<boolean> {
    const { sets, note, kept } = this.unsavedWork();
    const waiting = why === 'switch' ? 0 : this.sets.setsWaitingAnywhere();
    if (!sets && !note && waiting === 0) return true;
    const typed = !sets && !note ? null : this.typedLossWords(sets, note, kept);
    const lost = waiting > 0 ? leavingWaitingWords(waiting) : null;
    this.leaveMessage.set([typed, lost].filter((line) => line !== null).join(' '));
    const dialog = this.dialogs.open<boolean>(this.leaveDialog(), {
      title: $localize`Leave without saving?`,
      closeLabel: $localize`Close`,
      closeOnNavigation: false,
      mode: 'dark',
    });
    return (await firstValueFrom(dialog.closed)) === true;
  }

  /** What leaving loses of what is typed here (WEA-1, CX05b2). */
  private typedLossWords(sets: boolean, note: boolean, kept: boolean): string {
    // A note that reaches no coach is saved, not sent: one's own workout's (TRN-033), a trainee's (D11).
    return sets && note
      ? kept
        ? $localize`Sets you changed aren’t logged and your note isn’t saved. If you leave now, they are lost.`
        : $localize`Sets you changed aren’t logged and your note isn’t sent. If you leave now, they are lost.`
      : sets
        ? $localize`Sets you changed aren’t logged. If you leave now, the changes are lost.`
        : kept
          ? $localize`Your workout note isn’t saved. If you leave now, it is lost.`
          : $localize`Your note to your coach isn’t sent. If you leave now, it is lost.`;
  }

  /**
   * A reload or a closed tab cannot be held for a question in the page, so the browser asks: for typed work, and for
   * sets waiting anywhere but local storage (session storage, or the page alone), which a closed tab would lose; with a
   * kept sign-in they outlast the tab, so it asks nothing for them (CX34b1 item 6).
   */
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    const { sets, note } = this.unsavedWork();
    const waiting = this.sets.setsWaitingAnywhere() > 0 && !this.sets.keptPastBrowser();
    if (sets || note || waiting) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  /**
   * Work only this page holds, in workouts still open: a finished one can take neither, and a finish-only one neither
   * (CX20b3), so leaving asks nothing for it.
   */
  private unsavedWork(): { sets: boolean; note: boolean; kept: boolean } {
    const open = (this.day()?.workouts ?? []).filter(
      (workout) =>
        workout.workoutExecutionId && workout.status !== 'Completed' && !this.isFinishOnly(workout),
    );
    const drafts = this.setDrafts();
    const noted = open.filter((workout) => Boolean(this.workoutNotes[workout.sessionId]?.trim()));
    return {
      sets: open.some((workout) =>
        workout.exercises.some((exercise) =>
          exercise.sets.some((set) => set.performanceId && drafts[set.performanceId]?.dirty),
        ),
      ),
      note: noted.length > 0,
      kept: noted.length > 0 && noted.every((workout) => !this.notesReachCoach(workout)),
    };
  }

  /**
   * Hands the memory what this page holds of each workout it shows (CX05b2): a running one's sets changed and not
   * logged, its note's words, its tapped unit and what was still on its way to TB Gym; a finished one, or one
   * holding nothing typed, is forgotten. Workouts this page never read stay as they were kept.
   */
  private keepTypedWork(): void {
    this.leaving = true;
    const drafts = this.setDrafts();
    for (const workout of this.day()?.workouts ?? []) {
      const workoutId = workout.workoutExecutionId;
      if (!workoutId) continue;
      // This page holds the newest of it: should the leave fail, the copy handed over never comes back over it.
      this.takenIds.add(workoutId);
      if (workout.status === 'Completed') {
        this.memory.forget(workoutId);
        continue;
      }
      const held: Record<string, WorkoutSetDraft> = {};
      // A set the queue holds is drawn from it on the next page, so its numbers are not kept twice (CX34b1).
      const waiting = new Set(
        this.sets.waitingIn(this.tenants.selectedTenantId()).map((write) => write.setPerformanceId),
      );
      for (const set of workout.exercises.flatMap((exercise) => exercise.sets)) {
        const draft = set.performanceId ? drafts[set.performanceId] : undefined;
        if (draft?.dirty && !waiting.has(set.performanceId!)) held[set.performanceId!] = draft;
      }
      const note = this.workoutNotes[workout.sessionId] ?? '';
      const ids = Object.keys(held);
      // Nothing typed: nothing waits, but the exercise last shown stays kept (CX45a).
      if (ids.length === 0 && !note.trim()) {
        this.memory.keep(workoutId, null);
        continue;
      }
      // A note still out, or out of time, may land after the page goes: the read that takes it back shows whether
      // it did, so it is never sent twice (CX05a). A ✓ out is the queue's, which outlives the page (CX34b1).
      const noteOut = this.busy() || this.timedOutNotes.has(workoutId);
      this.memory.keep(workoutId, {
        workoutExecutionId: workoutId,
        sessionId: workout.sessionId,
        own: isOwnWorkout(workout),
        drafts: held,
        note,
        unit: this.chosenUnits.get(workout.sessionId) ?? null,
        optionsOpen: ids.filter((id) => this.optionsOpen().has(id)),
        unsettledNote: noteOut && note.trim() ? note.trim() : null,
      });
    }
  }

  /**
   * The first read showing a workout takes back what was kept for it (CX05b2): still running, its typed numbers go
   * back in their boxes, unticked, with its note's words, its unit and its open folds, and a note that was on its way
   * is settled by this read as after a time-out (a ✓ on its way is the queue's, CX34b1). A workout the read shows finished, or one of one's own today's read
   * no longer carries (finished or discarded elsewhere), is forgotten. One this read does not show stays kept.
   */
  private takeKeptWork(day: ClientTrainingDayResult, ownRunning: string | null): void {
    // A read landing while the page goes would take what waits and leave with it: the next player takes it instead.
    if (this.leaving) return;
    for (const { workoutExecutionId: workoutId, own } of this.memory.kept()) {
      if (this.takenIds.has(workoutId)) continue;
      const workout = day.workouts.find((item) => item.workoutExecutionId === workoutId);
      // Only one's own is told ended by its absence; a program's may be on a page of workouts not read.
      if (!workout) {
        if (own && workoutId !== ownRunning) this.memory.forget(workoutId);
        continue;
      }
      this.takenIds.add(workoutId);
      const kept = this.memory.take(workoutId);
      if (!kept || workout.status === 'Completed' || (own && workoutId !== ownRunning)) continue;
      this.restoreKept(workout, kept);
    }
  }

  /**
   * The exercise last shown goes with a workout a read shows ended (CX45a): finished, or one of one's own today's
   * read no longer carries. A program's workout the read does not show keeps its place, as its typed numbers do.
   */
  private forgetEndedPlaces(day: ClientTrainingDayResult, ownRunning: string | null): void {
    for (const { workoutExecutionId: workoutId, own } of this.memory.shownWorkouts()) {
      const workout = day.workouts.find((item) => item.workoutExecutionId === workoutId);
      const ended = workout ? workout.status !== 'InProgress' : own && workoutId !== ownRunning;
      if (ended) this.memory.forget(workoutId);
    }
  }

  private restoreKept(workout: ClientWorkoutView, kept: KeptWorkout): void {
    const present = new Set(
      workout.exercises.flatMap((exercise) => exercise.sets.map((set) => set.performanceId)),
    );
    // A set added here that TB Gym answered while the page was away is found under TB Gym's id (CX34b3).
    const drafts = Object.entries(kept.drafts)
      .map(([id, draft]) => [this.sets.pairedId(id), draft] as const)
      .filter(([id]) => present.has(id));
    if (drafts.length > 0) {
      this.setDrafts.update((current) => ({ ...current, ...Object.fromEntries(drafts) }));
    }
    if (kept.unit) this.chosenUnits.set(workout.sessionId, kept.unit);
    if (kept.optionsOpen.length > 0) {
      const open = kept.optionsOpen.map((id) => this.sets.pairedId(id));
      this.optionsOpen.update((ids) => new Set([...ids, ...open]));
    }
    if (kept.note.trim()) {
      this.workoutNotes[workout.sessionId] = kept.note;
      this.notesOpen.update((ids) => new Set([...ids, workout.sessionId]));
      if (kept.unsettledNote) this.timedOutNotes.set(kept.workoutExecutionId, kept.unsettledNote);
    }
  }

  /**
   * Where a workout opens (T5a): after the exercise the address names, on the first holding typed numbers (CX05b2),
   * else on the exercise last shown while the app is open (CX45a).
   */
  private landingIndex(workout: ClientWorkoutView, named: string | null = null): number {
    const drafts = this.setDrafts();
    const id = workout.workoutExecutionId;
    return landingExerciseIndex(
      workout,
      named,
      (set) => Boolean(set.performanceId && drafts[set.performanceId]?.dirty),
      id ? this.memory.lastShown(id) : null,
    );
  }

  protected noteShown(workout: ClientWorkoutView): boolean {
    return this.notesOpen().has(workout.sessionId);
  }

  protected noteToggled(workout: ClientWorkoutView, open: boolean): void {
    this.notesOpen.update((ids) => {
      const next = new Set(ids);
      if (open) next.add(workout.sessionId);
      else next.delete(workout.sessionId);
      return next;
    });
  }

  /**
   * Whether a workout's notes go to a coach (D11): a program's workout of someone with a coach. One's own
   * workout's notes are kept for oneself, and so are a trainee's: the server tells nobody of either.
   */
  protected notesReachCoach(workout: ClientWorkoutView): boolean {
    return !isOwnWorkout(workout) && this.hasCoach();
  }

  /**
   * Whether the effort boxes sit on each set's row (TRN-023, review plan F7): the coach's program asks how hard each
   * set felt. One's own workout never does; elsewhere they stay under More options.
   */
  protected asksEffort(workout: ClientWorkoutView): boolean {
    return !isOwnWorkout(workout) && workout.askSetEffort === true;
  }

  /** The line under a workout's note box, where who is told is worth saying (D11); none elsewhere. */
  protected noteHint(workout: ClientWorkoutView): string | null {
    if (isOwnWorkout(workout)) return this.voice() === 'max' ? this.maxOwnNoteHint : null;
    return this.voice() === 'trainee' ? this.traineeNoteHint : null;
  }

  /** Why Training is closed, in the words of who reads the player (T3b). */
  protected accessReasonLabel(reason: string): string {
    return trainingReadAccessLabel(reason, this.voice());
  }

  /**
   * A set card's name, translatable (E15). An i18n-aria-label interpolation is set as a DOM property,
   * which leaves no aria-label attribute, so the template binds this through attr.aria-label.
   */
  protected setLabel(setIndex: number): string {
    return $localize`Set ${setIndex + 1}:setNumber:`;
  }

  /** When a note was left, in the app's locale (E15). */
  protected noteTime(value: string, timeZone?: string): string {
    return workoutNoteTime(value, this.locale, timeZone);
  }

  /**
   * The workout began on a day before the house's today (CX47c2, the lead's call L332): today is the day read's, the
   * zone the listed workout's own, else Upcoming's, else the device's. Today moves only when the page reads again, so a
   * workout started today keeps its clock past midnight.
   */
  protected startedEarlier(workout: ClientWorkoutView): boolean {
    return startedOnEarlierDay(
      workout.startedAtUtc,
      this.day()?.localDate ?? this.upcoming()?.localDate,
      this.noteTimeZone(workout.sessionId),
    );
  }

  protected noteTimeZone(sessionId: string): string | undefined {
    return (
      this.upcoming()?.unfinishedWorkouts.find((item) => item.workout.sessionId === sessionId)
        ?.timeZoneId ?? this.upcoming()?.timeZoneId
    );
  }

  protected async moreUnfinished(): Promise<void> {
    return this.scope.run('moreUnfinished', async (owner) => {
      const skip = this.upcoming()?.nextSkip;
      if (skip == null || this.loading()) {
        return;
      }
      if (
        this.day()?.workouts.some(
          (workout) => this.hasUnsavedSets(workout) || this.isWorkoutSaving(workout),
        )
      ) {
        this.reportError(
          $localize`Save every edited set before opening another page of workouts.`,
          true,
        );
        return;
      }
      this.upcomingSkip = skip;
      this.selectedSession.set(null);
      await owner.wait(this.load());
    });
  }

  protected setDraft(set: ClientSetView): WorkoutSetDraft | null {
    return set.performanceId ? (this.setDrafts()[set.performanceId] ?? null) : null;
  }

  /** The effort field whose number the server would refuse, so its hint says so at once. */
  protected effortProblem(draft: WorkoutSetDraft | null): 'rpe' | 'rir' | null {
    return draft ? effortOutOfRange(draft) : null;
  }

  /**
   * The box ✓ asked for (TRN-029 v2, TRN-033), marked until a number is in it: the reps box, or a weight for a set of
   * one's own; a hold's seconds or cardio's minutes (CX36b1).
   */
  protected valueAsked(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
    set: ClientSetView,
    draft: WorkoutSetDraft | null,
  ): boolean {
    const nudge = this.nudgeOf(workout, exercise, set, draft);
    return (
      set.performanceId !== null && nudge !== null && this.setErrors()[set.performanceId] === nudge
    );
  }

  /**
   * What ✓ asks for before anything is sent, or null: the reps on a last time + step set with its reps box empty
   * (TRN-029 v2), the reps on a set of one's own with neither reps nor a weight (TRN-033, trainee fix plan T5a), and on
   * a hold or cardio of one's own with no time, the seconds or the minutes (L368).
   */
  private nudgeOf(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
    set: ClientSetView,
    draft: WorkoutSetDraft | null,
  ): string | null {
    if (repsMissing(set, draft)) return this.repsFirst;
    const way = setLoggingOf(exercise);
    if (!isOwnWorkout(workout) || !nothingTyped(draft, way)) return null;
    return way === 'Seconds'
      ? this.secondsFirst
      : way === 'Minutes'
        ? this.minutesFirst
        : this.repsFirst;
  }

  /** "Same as set 1" while a set of one's own holds the numbers of the set logged above (T5a). */
  protected copiedFrom(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
    set: ClientSetView,
    draft: WorkoutSetDraft | null,
  ): string | null {
    const number = copiedSetNumber(workout, exercise, set, draft);
    return number === null ? null : $localize`Same as set ${number}:setNumber:`;
  }

  protected optionsShown(set: ClientSetView): boolean {
    return set.performanceId !== null && this.optionsOpen().has(set.performanceId);
  }

  protected optionsToggled(set: ClientSetView, open: boolean): void {
    const id = set.performanceId;
    if (!id) return;
    this.optionsOpen.update((ids) => {
      const next = new Set(ids);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected updateSetDraft(
    set: ClientSetView,
    changes: Partial<Omit<WorkoutSetDraft, 'revision' | 'dirty'>>,
  ): void {
    if (!set.performanceId) {
      return;
    }
    this.setDrafts.update((drafts) => updateWorkoutSetDraft(drafts, set.performanceId!, changes));
  }

  protected isWorkoutSaving(workout: ClientWorkoutView): boolean {
    return Boolean(
      workout.workoutExecutionId && this.savingWorkoutIds().has(workout.workoutExecutionId),
    );
  }

  /** Numbers typed and not logged, which wait for their tick; a finish-only workout's never can (CX20b3). */
  protected hasUnsavedSets(workout: ClientWorkoutView): boolean {
    if (this.isFinishOnly(workout)) return false;
    return workout.exercises.some((exercise) =>
      exercise.sets.some((set) => set.performanceId && this.setDrafts()[set.performanceId]?.dirty),
    );
  }

  protected async substitute(
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
    exerciseId: string,
  ): Promise<void> {
    return this.scope.run('substitute', async (owner) => {
      if (
        !exerciseId ||
        exerciseId === exercise.actualExerciseId ||
        !workout.workoutExecutionId ||
        !exercise.performanceId ||
        workout.executionVersion === null
      ) {
        return;
      }
      const name =
        this.swapChoices(exercise).find((choice) => choice.action === exerciseId)?.label ?? '';
      const generation = this.contextGeneration;
      const workoutId = workout.workoutExecutionId;
      // A swap moves the workout's version, so sets waiting for a signal go first, within its eight seconds; still
      // waiting, it sends nothing and says so (CX34b1).
      if (this.sets.setsWaiting(workoutId) > 0) {
        const left = await owner.wait(this.sets.flush(workoutId));
        if (!this.ownsContext(generation)) return;
        if (left > 0) {
          this.reportError(swapWaitingWords());
          return;
        }
      }
      await owner.wait(
        this.sets.hold(workoutId, () => this.swapOnce(owner, workout, exercise, exerciseId, name)),
      );
    });
  }

  /** The swap itself, with the workout held from the queue (CX34b1). */
  private swapOnce(
    owner: TenantOperation,
    workout: ClientWorkoutView,
    exercise: ClientExerciseView,
    exerciseId: string,
    name: string,
  ): Promise<void> {
    const workoutId = workout.workoutExecutionId!;
    return owner.wait(
      this.runWrite(async (writeGeneration, limit, reread) => {
        // Read here, after any read before writing (CX05a): the swap goes out on the version TB Gym holds.
        const currentWorkout = this.day()?.workouts.find(
          (item) => item.workoutExecutionId === workoutId,
        );
        if (currentWorkout?.executionVersion == null) {
          return;
        }
        const shown = currentWorkout.exercises.find(
          (item) => item.performanceId === exercise.performanceId,
        );
        // A swap whose wait ran out had landed: the read shows the lift swapped, and nothing is sent again.
        if (reread && shown?.actualExerciseId === exerciseId) {
          this.say($localize`Swapped to ${name}.`, true);
          return;
        }
        try {
          await owner.wait(
            limit.answer(
              this.api.substituteMyTrainingExercise(workoutId, exercise.performanceId!, {
                exerciseId,
                version: numeric(this.versionOf(workoutId) ?? currentWorkout.executionVersion),
              }),
            ),
          );
        } catch (error) {
          // The plan stopped (TRN-040): the workout turns finish-only at once, with no read (CX20b3).
          if (isPlanClosed(error)) this.markFinishOnly(workoutId);
          if (!isSwapLocked(error)) throw error;
          // A set was logged under this lift somewhere else (another tab or phone): show the
          // workout as it is now, then say why the lift stays.
          await owner.wait(this.load(false));
          if (this.ownsContext(writeGeneration)) {
            const now = this.day()
              ?.workouts.flatMap((item) => item.exercises)
              .find((item) => item.performanceId === exercise.performanceId);
            const name = now?.actualExerciseName ?? exercise.actualExerciseName;
            this.reportError(
              $localize`You logged a set as ${name}:exercise:, so this exercise stays ${name}:exercise: for this workout.`,
            );
          }
          return;
        }
        if (!this.ownsContext(writeGeneration)) {
          return;
        }
        await owner.wait(this.load(false));
        if (this.ownsContext(writeGeneration)) {
          this.say($localize`Swapped to ${name}.`, true);
        }
      }),
    );
  }

  protected async addNote(workout: ClientWorkoutView): Promise<void> {
    return this.scope.run('addNote', async (owner) => {
      const text = this.workoutNotes[workout.sessionId]?.trim();
      if (!workout.workoutExecutionId || !text) {
        return;
      }
      await owner.wait(
        this.runWrite(
          async (generation, limit, reread) => {
            // A note whose wait ran out had landed when the read shows the person's newest note in these words: it
            // is not sent twice (CX05a).
            const landed = reread && this.noteLanded(workout, text);
            if (!landed) {
              try {
                await owner.wait(
                  limit.answer(
                    this.api.addWorkoutNote(workout.workoutExecutionId!, {
                      exercisePerformanceId: null,
                      text,
                    }),
                  ),
                );
              } catch (error) {
                if (isPlayerTimeout(error)) this.noteTimedOut(workout.workoutExecutionId!, text);
                // The plan stopped (TRN-040): finish-only at once, the note's words kept in its box (CX20b3).
                if (isPlanClosed(error)) this.markFinishOnly(workout.workoutExecutionId!);
                throw error;
              }
              if (!this.ownsContext(generation)) {
                return;
              }
            }
            this.workoutNotes[workout.sessionId] = '';
            // A trainee's note on a program's workout is kept, not sent (D11); one's own keeps its words.
            const said =
              isOwnWorkout(workout) || this.notesReachCoach(workout)
                ? $localize`Workout note added.`
                : $localize`Note saved.`;
            if (!landed) await owner.wait(this.load(false));
            if (this.ownsContext(generation)) {
              this.say(said, true);
            }
          },
          () => playerTimeoutWords.note(this.notesReachCoach(workout)),
        ),
      );
    });
  }

  /** The workout note typed in the box and not yet saved, trimmed; empty when there is none. */
  private typedNote(workout: ClientWorkoutView): string {
    return this.workoutNotes[workout.sessionId]?.trim() ?? '';
  }

  /**
   * The note Finish sends first (TRN-017): the typed one, but none from a finish-only workout, whose server refuses
   * every write but the finish, so a note would hold the finish back for good (the lead's call L196).
   */
  private noteAtFinish(workout: ClientWorkoutView): string {
    return this.isFinishOnly(workout) ? '' : this.typedNote(workout);
  }

  /** A note whose wait ran out: the next read shows whether it landed (CX05a). */
  private noteTimedOut(workoutId: string, text: string): void {
    this.readFirst = true;
    this.timedOutNotes.set(workoutId, text);
  }

  /**
   * After a note whose wait ran out, the next read, whichever write or read it came before, shows whether it landed
   * (CX05a): when the person's newest note on the workout is those words and the box still holds them, the box empties
   * as after Save note, so neither Save note nor Finish sends it again.
   */
  private settleTimedOutNotes(day: ClientTrainingDayResult): void {
    for (const [workoutId, text] of this.timedOutNotes) {
      const now = day.workouts.find((item) => item.workoutExecutionId === workoutId);
      if (now && newestOwnNote(now) === text && this.typedNote(now) === text) {
        this.workoutNotes[now.sessionId] = '';
      }
    }
    this.timedOutNotes.clear();
  }

  /** Whether the day as read holds the workout's newest note of the person's own in these words (CX05a). */
  private noteLanded(workout: ClientWorkoutView, text: string): boolean {
    const now = this.day()?.workouts.find(
      (item) => item.workoutExecutionId === workout.workoutExecutionId,
    );
    return now !== undefined && newestOwnNote(now) === text;
  }

  /** Why Finish stopped at the note (TRN-017): nothing is finished, then the server's own reason. */
  private noteRefusal(workout: ClientWorkoutView, error: unknown): string {
    const lead = this.notesReachCoach(workout)
      ? $localize`Your note isn’t sent, so the workout isn’t finished yet.`
      : $localize`Your note isn’t saved, so the workout isn’t finished yet.`;
    const reason = apiErrorMessage(error, '');
    return reason ? `${lead} ${reason}` : lead;
  }

  /**
   * Finishes the workout; `name` is what a workout of one's own takes as it finishes (T10b), else its own stays. A note
   * typed and not yet saved goes first through its own route (TRN-017): refused, nothing is finished and the box keeps
   * its words; in, the box empties as after Save note.
   */
  protected async complete(workout: ClientWorkoutView, name: string | null = null): Promise<void> {
    return this.scope.run('complete', async (owner) => {
      if (!workout.workoutExecutionId || workout.executionVersion === null) {
        return;
      }
      if (this.finishWaits(workout)) return;
      const workoutId = workout.workoutExecutionId;
      // A set queued since the question was asked holds the finish back too (CX34b1).
      const waiting = this.sets.setsWaiting(workoutId);
      if (waiting > 0) {
        this.reportError(finishWaitingWords(waiting), true);
        return;
      }
      await owner.wait(this.sets.hold(workoutId, () => this.finishOnce(owner, workout, name)));
    });
  }

  /** The finish itself, with the workout held from the queue (CX34b1). */
  private finishOnce(
    owner: TenantOperation,
    workout: ClientWorkoutView,
    name: string | null,
  ): Promise<void> {
    const workoutId = workout.workoutExecutionId!;
    return owner.wait(
      this.runWrite(async (generation, limit, reread) => {
        // After a wait ran out the workout is as the read before this showed it (CX05a): its version, its notes.
        const shown = reread
          ? this.day()?.workouts.find((item) => item.workoutExecutionId === workoutId)
          : workout;
        if (!shown) return;
        // A Finish whose wait ran out had landed: the read before this one shows it finished, so its finish opens
        // from the workout's own read and nothing is sent (CX05a).
        const finishedBefore = reread && shown.status === 'Completed';
        const landed = finishedBefore ? await owner.wait(this.finishedThere(workoutId)) : null;
        if (!this.ownsContext(generation)) return;
        if (finishedBefore && !landed) {
          this.say($localize`Workout completed.`);
          return;
        }
        if (!landed && (shown.status === 'Completed' || shown.executionVersion == null)) return;
        const note = landed ? '' : this.noteAtFinish(shown);
        // A note sent at a Finish whose wait ran out is not sent again when it landed: the person's newest note
        // on the workout is these words (CX05a).
        const sendNote = note !== '' && !(reread && this.noteLanded(shown, note));
        if (sendNote) {
          try {
            await owner.wait(
              limit.answer(
                this.api.addWorkoutNote(workoutId, {
                  exercisePerformanceId: null,
                  text: note,
                }),
              ),
            );
          } catch (error) {
            if (!owner.current || !this.ownsContext(generation)) throw error;
            if (isPlayerTimeout(error)) {
              this.readFirst = true;
              this.noteTimedOut(workoutId, note);
              this.reportError(playerTimeoutWords.noteAtFinish(this.notesReachCoach(shown)), true);
            } else {
              // Refused because the plan stopped (TRN-040): the workout turns finish-only, the note's words stay
              // in its box, and the next Finish sends none (L196, CX20b3).
              if (isPlanClosed(error)) this.markFinishOnly(workoutId);
              this.reportError(this.noteRefusal(shown, error), true);
            }
            return;
          }
          if (!this.ownsContext(generation)) {
            return;
          }
        }
        if (note) this.workoutNotes[shown.sessionId] = '';
        let response: WorkoutExecutionView;
        if (landed) {
          response = landed;
        } else {
          try {
            response = await owner.wait(
              (sendNote ? new PlayerDeadline() : limit).answer(
                this.api.completeMyWorkout(workoutId, {
                  version: numeric(this.versionOf(workoutId) ?? shown.executionVersion!),
                  ...(name ? { name } : {}),
                }),
              ),
            );
          } catch (error) {
            if (!owner.current || !this.ownsContext(generation)) throw error;
            if (isConflict(error) && this.isFinishOnly(shown)) {
              // Changed on another phone or tab since this page read it (CX20b3): the server's sentence is said, and
              // the workout's own read gives the version TB Gym holds, so the next Finish goes through; finished
              // there, its finish opens from that read.
              const there = await owner.wait(this.workoutThere(workoutId));
              if (!this.ownsContext(generation)) return;
              if (!there?.finished) {
                if (there?.version != null) this.takeVersion(workoutId, there.version);
                throw error;
              }
              response = there.finished;
            } else if (!isPlayerTimeout(error)) {
              // The note is in but the finish was refused: the workout shows it among its notes, and the refusal is
              // said after that read, which clears the page's line.
              if (note) await owner.wait(this.load(false));
              throw error;
            } else {
              // TB Gym may have finished it: the workout's own read says (CX05a). Finished there, the finish screen
              // opens from that read's summary as if the answer had come; still running, Finish works again.
              this.readFirst = true;
              const finished = await owner.wait(this.finishedThere(workoutId));
              if (!this.ownsContext(generation)) return;
              if (!finished) {
                if (note) await owner.wait(this.load(false));
                if (this.ownsContext(generation)) this.reportError(playerTimeoutWords.finish());
                return;
              }
              response = finished;
            }
          }
        }
        if (!this.ownsContext(generation)) {
          return;
        }
        // The starter's end says {Coach}'s sentence: their card is read as the end arrives, as Today reads it, so the
        // label lands with the summary (CX22b); a read that fails or outlasts the page's patience leaves it unlabelled.
        const coach = this.starterEndOf(response.finishSummary)
          ? await owner.wait(this.endCoachName())
          : null;
        if (!this.ownsContext(generation)) return;
        this.heldDay.update((day) =>
          day
            ? {
                ...day,
                workouts: day.workouts.map((item) =>
                  item.workoutExecutionId === workoutId
                    ? {
                        ...item,
                        ...(name ? { name } : {}),
                        status: response.status,
                        executionVersion: response.version,
                        durationSeconds: response.finishSummary?.durationSeconds ?? null,
                      }
                    : item,
                ),
              }
            : day,
        );
        this.memory.forget(workoutId);
        const own = isOwnWorkout(shown);
        this.finishedOwn.set(own);
        this.finishedMoves.set(movesLogged(shown.exercises));
        this.finishedEarlier.set(this.startedEarlier(shown));
        this.daysAsked.set(this.asksDays());
        const calendarAsk = this.calendarAskFor(response);
        this.calendarAsk.set(calendarAsk);
        this.installAsked.set(
          this.plainWords() &&
            response.finishSummary?.firstWorkout === true &&
            calendarAsk === null,
        );
        this.finishedWorkoutName.set(name ?? shown.name);
        this.finishedWorkout.set(
          isOwnWorkout(shown) ? { ...shown, name: name ?? shown.name } : null,
        );
        this.endCoach.set(coach);
        this.finishSummary.set(response.finishSummary ?? null);
        this.rests.stop();
        this.releaseScreen();
        if (response.finishSummary?.personalRecords.length && 'vibrate' in navigator) {
          navigator.vibrate([80, 40, 80]);
        }
        this.say($localize`Workout completed.`);
        const summary = response.finishSummary;
        if (summary) {
          // The summary is complete in this render; its moment runs after it (W4). Finish workout went with the
          // player, so "Workout done." takes focus and a keyboard or a screen reader goes on from the summary.
          afterNextRender(
            () => {
              const host: HTMLElement = this.host.nativeElement;
              playFinishMoment(host, summary, this.motion, this.finishFormats, own);
              host.querySelector<HTMLElement>('.finish-summary h2')?.focus({ preventScroll: true });
            },
            { injector: this.injector },
          );
        }
      }),
    );
  }

  /**
   * Whether Finish has to wait, said honestly (CX05a, the coachless review's L43): a ✓ still out, or a set holding
   * numbers not logged, named, with the player opened on its exercise.
   */
  private finishWaits(workout: ClientWorkoutView): boolean {
    if (this.isWorkoutSaving(workout)) {
      this.reportError($localize`A set is still saving. Finish once it has saved.`, true);
      return true;
    }
    // Numbers that can no longer be logged hold nothing back (TRN-040, CX20b3).
    if (this.isFinishOnly(workout)) return false;
    const drafts = this.setDrafts();
    for (const [index, exercise] of workout.exercises.entries()) {
      const at = exercise.sets.findIndex(
        (set) => set.performanceId !== null && drafts[set.performanceId]?.dirty,
      );
      if (at < 0) continue;
      if (this.activeWorkout()?.sessionId === workout.sessionId) this.showExercise(index);
      this.reportError(
        $localize`Set ${at + 1}:setNumber: of ${exercise.actualExerciseName}:exercise: has numbers you haven’t logged. Log it with its tick, then finish.`,
        true,
      );
      return true;
    }
    return false;
  }

  /** The starter's end a finish carries (CX22b), in TB Gym's own space alone; null for any other finish. */
  private starterEndOf(summary: WorkoutFinishSummaryView | null | undefined): ProgramEnd | null {
    const end = this.endOf(summary);
    return end?.kind === 'Starter' ? end : null;
  }

  /** The end a finish carries (CX22a), the starter's or a house program's, in TB Gym's own space alone. */
  private endOf(summary: WorkoutFinishSummaryView | null | undefined): ProgramEnd | null {
    return this.plainWords() ? mapProgramEnd(summary?.programEnd) : null;
  }

  /**
   * {Coach}'s first name from the coach card (CX19c), for the starter's end (CX22b): the store shared with Today, asked
   * for only here, so a coach's client's player never builds it. Null when the card names nobody, when the read fails,
   * and when it outlasts the page's patience, as Today's card stops waiting for a part still out.
   */
  private async endCoachName(): Promise<string | null> {
    const read = this.injector
      .get(HouseCoachStore)
      .read()
      .then(
        (card) => card?.firstName ?? null,
        () => null,
      );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const patience = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), DRAWN_TOGETHER_PATIENCE_MS);
    });
    try {
      return await Promise.race([read, patience]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * The workout read by its own address after a Finish whose wait ran out (CX05a; T9a's read, open to any client for
   * their own workout): its finish as the answer would have carried it, or null while it still runs or the read fails.
   */
  private async finishedThere(workoutId: string): Promise<WorkoutExecutionView | null> {
    return (await this.workoutThere(workoutId))?.finished ?? null;
  }

  /**
   * The workout read by its own address (T9a's read): its finish when the read shows it finished, else the version
   * TB Gym holds (CX20b3's Finish after a 409); null when the read fails.
   */
  private async workoutThere(workoutId: string): Promise<{
    readonly finished: WorkoutExecutionView | null;
    readonly version: number | null;
  } | null> {
    try {
      const read = await withinLimit(this.ownApi.get(workoutId));
      const status = read.program?.status ?? read.own?.status ?? null;
      const version = read.program?.executionVersion ?? read.own?.version ?? null;
      const finished =
        status === 'Completed' && version !== null && read.summary
          ? {
              id: workoutId,
              status,
              startedAtUtc: read.program?.startedAtUtc ?? read.own?.startedAtUtc ?? '',
              completedAtUtc: read.own?.completedAtUtc ?? null,
              version,
              finishSummary: read.summary,
            }
          : null;
      return { finished, version: version === null ? null : numeric(version) };
    } catch {
      return null;
    }
  }

  /** The version the page holds of a workout now, or null. */
  /**
   * The version a change of one's own goes out on: the page's, or a newer one the queue heard from a ✓'s answer that
   * has not reached the page yet (CX34b1).
   */
  private versionOf(workoutId: string): number | string | null {
    const shown =
      this.heldDay()?.workouts.find((item) => item.workoutExecutionId === workoutId)
        ?.executionVersion ?? null;
    const heard = this.sets.version(workoutId);
    if (heard === null) return shown;
    return shown === null || heard > numeric(shown) ? heard : shown;
  }

  /** The version TB Gym holds of a workout, taken from its own read, so the next write goes out on it (CX20b3). */
  private takeVersion(workoutId: string, version: number): void {
    this.heldDay.update((day) =>
      day
        ? {
            ...day,
            workouts: day.workouts.map((item) =>
              item.workoutExecutionId === workoutId ? { ...item, executionVersion: version } : item,
            ),
          }
        : day,
    );
  }

  /** The set being entered in this exercise, whose draft weight the Plates sheet reads; null once all are logged. */
  protected editableSet(exercise: ClientExerciseView): ClientSetView | null {
    return exercise.sets.find((set) => set.performanceId && !this.collapsed(set)) ?? null;
  }

  /**
   * Opens the Plates sheet (W11) on the exercise's draft weight in the client's own unit, or on the
   * target weight tapped. A reading and a guide: it changes nothing in the set.
   */
  protected openPlates(
    exercise: ClientExerciseView,
    weight?: string | number | null,
    unit?: TrainingLoadUnit | null,
  ): void {
    const set = this.editableSet(exercise);
    const draft = set ? this.setDraft(set) : null;
    const load =
      weight !== undefined ? weight : draft ? draft.actualLoad : (set?.prescribedLoad ?? null);
    const loadUnit =
      unit ?? draft?.actualLoadUnit ?? this.workoutUnit() ?? set?.prescribedLoadUnit ?? null;
    this.platesWeight.set(plateWeight(load));
    this.platesUnit.set(loadUnit);
    const template = this.platesSheet();
    if (!template) return;
    this.platesRef?.close();
    const ref = this.sheets.open(template, {
      title: $localize`Plates`,
      closeLabel: $localize`Close`,
      closeOnNavigation: false,
      mode: 'dark',
    });
    this.platesRef = ref;
    ref.closed.subscribe(() => {
      if (this.platesRef === ref) this.platesRef = null;
    });
  }

  protected async showMedia(assetId: string, event: Event, exerciseName = ''): Promise<void> {
    return this.scope.run('showMedia', async (owner) => {
      const trigger = event.currentTarget as HTMLElement | null;
      const generation = this.contextGeneration;
      this.busy.set(true);
      this.clearMessages();
      try {
        // The token and the grant share the player's limit (CX05a); one that ran out says the media couldn't open.
        const limit = new PlayerDeadline();
        await owner.wait(limit.settle(this.csrf.refresh()));
        if (!this.ownsContext(generation)) {
          return;
        }
        const access = await owner.wait(limit.answer(this.api.createMediaAccess(assetId)));
        if (!this.ownsContext(generation)) {
          return;
        }
        // A YouTube or Vimeo demo opens in the same overlay, in a player that waits for a press (R8.1).
        this.mediaTrigger = trigger;
        this.activeMediaName.set(exerciseName);
        this.activeMedia.set(access);
      } catch (error) {
        if (!owner.current) return;
        if (this.ownsContext(generation)) {
          this.reportError(apiErrorMessage(error, $localize`Exercise media could not be opened.`));
        }
      } finally {
        if (owner.current) {
          if (this.ownsContext(generation)) {
            this.busy.set(false);
          }
        }
      }
    });
  }

  protected closeMedia(): void {
    this.activeMedia.set(null);
    const trigger = this.mediaTrigger;
    this.mediaTrigger = null;
    setTimeout(() => trigger?.focus());
  }

  protected mediaDialogKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeMedia();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }

    const dialog = this.mediaDialog()?.nativeElement;
    if (!dialog) {
      return;
    }
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), video[controls], iframe',
      ),
    );
    if (focusable.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable.at(-1)!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  protected prescribedReps(set: ClientSetView): string {
    const minimum = nullableNumeric(set.prescribedRepetitionsMinimum);
    const maximum = nullableNumeric(set.prescribedRepetitionsMaximum);
    if (minimum === null && maximum === null) {
      return '-';
    }
    if (minimum === null) {
      return `${maximum}`;
    }
    return minimum === maximum || maximum === null ? `${minimum}` : `${minimum}-${maximum}`;
  }

  protected prescribedEffort(set: ClientSetView): string {
    if (set.prescribedTargetRpe !== null) {
      const rpe = numeric(set.prescribedTargetRpe);
      return $localize`RPE ${rpe} · about ${10 - rpe} reps left`;
    }
    if (set.prescribedTargetRir !== null) {
      return `RIR ${numeric(set.prescribedTargetRir)}`;
    }
    return '-';
  }

  protected async load(showLoading = true): Promise<void> {
    await this.readDay(showLoading);
  }

  /** The day's reads, each within the player's limit (CX05a), saying whether the day was shown and why not. */
  private async readDay(showLoading: boolean): Promise<DayRead> {
    return this.scope.run(
      'load',
      async (owner): Promise<DayRead> => {
        const generation = this.contextGeneration;
        const request = ++this.loadGeneration;
        if (showLoading) {
          this.loading.set(true);
        }
        this.clearMessages();
        try {
          const [day, upcomingView] = await owner.wait(
            Promise.all([
              withinLimit(this.api.getMyTrainingToday()),
              withinLimit(this.api.getMyUpcomingTraining(this.upcomingSkip)),
            ]),
          );
          if (!this.ownsLoad(generation, request)) return NOT_READ;
          const upcoming = mapUpcomingTraining(upcomingView);
          const allowed = day.isAllowed && upcoming.isAllowed;
          // A workout of one's own in progress comes first (TRN-033). Today's read carries only an
          // unfinished one, so one shown here that the read no longer carries was finished on another
          // phone or tab: it stays, read only, as a finished program's workout does. Or it was discarded
          // there (T9c): its own read answers 404 then, and it leaves the player instead.
          const own = day.ownWorkout ? ownWorkoutAsPlayed(day.ownWorkout) : null;
          const vanished = (this.heldDay()?.workouts ?? [])
            .filter(isOwnWorkout)
            .filter((item) => item.workoutExecutionId !== own?.workoutExecutionId);
          const discarded = await owner.wait(this.discardedElsewhere(vanished));
          if (!this.ownsLoad(generation, request)) return NOT_READ;
          const finishedElsewhere = vanished
            .filter((item) => !discarded.has(item.workoutExecutionId ?? ''))
            .map((item) =>
              item.status === 'Completed' ? item : { ...item, status: 'Completed' as const },
            );
          const combined: ClientTrainingDayResult = {
            ...day,
            ownWorkout: null,
            isAllowed: allowed,
            accessReason: !day.isAllowed ? day.accessReason : upcoming.accessReason,
            workouts: allowed
              ? [
                  ...(own ? [own] : []),
                  ...day.workouts,
                  ...upcoming.unfinishedWorkouts.map((item) => item.workout),
                  ...finishedElsewhere,
                ]
              : (this.heldDay()?.workouts ?? []),
          };
          // Who reads the player decides its words, and with nothing to train what it offers (CLI-026):
          // this arrival's one read, answered by now or soon after the day's reads (T3b).
          await owner.wait(this.voiceRead);
          if (!this.ownsLoad(generation, request)) return NOT_READ;
          this.upcoming.set(upcoming);
          // The read decides what is finish-only (TRN-040): a plan that runs again clears it, and the page holds a
          // refused write's mark only until it reads (CX20b3).
          this.finishOnlyIds.set(
            new Set(
              upcoming.unfinishedWorkouts
                .filter((item) => item.finishOnly === true)
                .map((item) => item.workout.sessionId),
            ),
          );
          this.heldDay.set(combined);
          if (allowed) {
            this.takeKeptWork(combined, own?.workoutExecutionId ?? null);
            this.forgetEndedPlaces(combined, own?.workoutExecutionId ?? null);
          }
          // Drafts follow the day as drawn, so a set still waiting on this phone keeps its queued numbers (CX34b1).
          const drawn = this.day() ?? combined;
          this.setDrafts.update((drafts) =>
            reconcileWorkoutSetDrafts(drawn, drafts, this.chosenUnits),
          );
          const active =
            combined.workouts.find((item) => item.sessionId === this.selectedSession()) ??
            combined.workouts[0];
          // A workout of one's own reads the trainee's routines once (T10b), before its finish asks for a name.
          if (active) this.readRoutinesFor(active);
          // A unit nobody tapped is worked out again on every read: Start and a swap bring last time's loads
          // into the sets, which outrank the account's unit (TRN-029 v3), so the label follows the drafts.
          if (
            active &&
            (this.unitSessionId !== active.sessionId || !this.chosenUnits.has(active.sessionId))
          ) {
            this.workoutUnit.set(this.unitFor(active));
            this.unitSessionId = active.sessionId;
          }
          this.settleOwnUnit(active);
          // Every arrival at a workout in progress keeps the screen on, not only a start here (X3); a workout
          // shown that is not running, finished on another phone say, lets it sleep again.
          if (active?.status === 'InProgress') void this.keepScreenAwake();
          else this.releaseScreen();
          if (showLoading) {
            // The skeleton goes in this render; the player's parts rise in after it (W7).
            afterNextRender(() => playPlayerMoment(this.host.nativeElement, this.motion), {
              injector: this.injector,
            });
          }
          this.settleTimedOutNotes(combined);
          // A workout shown for the first time opens where work is left (T5a); a read again keeps the place. Chosen
          // once this read has settled what landed, so a ✓ that went in while the person was away holds no typed
          // numbers (CX05b2).
          if (active && active.sessionId !== this.landedSessionId) {
            this.activeExerciseIndex.set(this.landingIndex(active, this.landingExercise));
            if (this.landingExercise) this.forgetLandingInAddress();
            this.landingExercise = null;
            this.landedSessionId = active.sessionId;
          }
          // The page shows what TB Gym holds again: the next write goes out without reading first.
          this.readFirst = false;
          // A read of the workout sends what waits for it, and says what was refused while the page was away (CX34b1).
          if (this.sets.anyWaitingIn(this.tenants.selectedTenantId())) void this.sets.run();
          void this.sayDrops();
          return { read: true, failed: false };
        } catch (error) {
          if (!owner.current) return NOT_READ;
          // A read that ran out keeps what is shown, as a failed read does; the next write reads first (CX05a).
          if (isPlayerTimeout(error)) this.readFirst = true;
          if (this.ownsLoad(generation, request))
            this.error.set(
              apiErrorMessage(error, $localize`Today's training could not be loaded.`),
            );
          return { read: false, failed: true, failure: error };
        } finally {
          if (owner.current) {
            if (this.ownsLoad(generation, request)) this.loading.set(false);
          }
        }
      },
      NOT_READ,
    );
  }

  /**
   * Which running workouts of one's own that today's read no longer carries were discarded on another
   * phone or tab (T9c): their own read answers 404. Any other answer, or none, keeps the old reading,
   * finished elsewhere. Asked only when one vanished, so a usual read costs nothing more.
   */
  private async discardedElsewhere(
    vanished: readonly ClientWorkoutView[],
  ): Promise<ReadonlySet<string>> {
    const running = vanished.filter(
      (item) => item.status !== 'Completed' && item.workoutExecutionId,
    );
    if (!running.length) return new Set();
    const gone = await Promise.all(
      running.map(async (item) => {
        try {
          await withinLimit(this.ownApi.get(item.workoutExecutionId!));
          return null;
        } catch (error) {
          return error instanceof HttpErrorResponse && error.status === 404
            ? item.workoutExecutionId!
            : null;
        }
      }),
    );
    return new Set(gone.filter((id): id is string => id !== null));
  }

  /**
   * The exercise page's row is followed once (T5a): it leaves the address, in place, so a reload or Back
   * opens where work is left. Only the query changes, so the leave question is not asked.
   */
  private forgetLandingInAddress(): void {
    if (!this.router || !this.route) return;
    try {
      void this.router
        .navigate([], {
          relativeTo: this.route,
          queryParams: { exercise: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        })
        .catch(() => undefined);
    } catch {
      /* An address the router did not build (a test's) has nothing to take it out of. */
    }
  }

  /**
   * Who reads the player, asked through the space's shared read (T3), whose answer every load then waits
   * for; 'unknown' when the profile could not say.
   */
  private askVoice(again = false): void {
    const generation = this.contextGeneration;
    // The first read waits for it, so it has the player's limit (CX05a): one that ran out reads as unknown, whose
    // screen says the workout couldn't be loaded and offers Try again, which sends a new read (`again`) rather
    // than waiting on the one still out.
    this.voiceRead = new PlayerDeadline().settle(this.self.refresh(again)).then(
      (profile) => {
        if (this.ownsContext(generation)) this.voice.set(voiceOf(profile));
      },
      () => {
        if (this.ownsContext(generation)) this.voice.set('unknown');
      },
    );
  }

  /**
   * Try again after the profile could not be read (T3): it is asked again with the day's reads, and focus
   * moves to what replaced the button (Start a workout, or Try again once more).
   */
  protected async retryProfile(): Promise<void> {
    this.askVoice(true);
    await this.load();
    setTimeout(() => {
      const host = this.host.nativeElement as HTMLElement;
      const target = ['[data-start-own]', '[data-retry-profile]', 'h1']
        .map((selector) => host.querySelector<HTMLElement>(selector))
        .find((element) => element !== null);
      target?.focus({ preventScroll: true });
    });
  }

  /**
   * One write that holds the page (a start, a swap, the note, Finish). After a wait ran out the day is read first, and
   * the command learns it (`reread`), so it can show what landed and send nothing for it (CX05a). The token and the
   * command's first request share the player's limit; one that runs out says `timedOut`'s words.
   */
  private async runWrite(
    command: (generation: number, limit: PlayerDeadline, reread: boolean) => Promise<void>,
    timedOut: () => string = playerTimeoutWords.change,
  ): Promise<void> {
    return this.scope.run('runWrite', async (owner) => {
      const generation = this.contextGeneration;
      this.busy.set(true);
      this.clearMessages();
      const slow = this.sayWhileSlow();
      try {
        const behind = this.readFirst ? await owner.wait(this.readDay(false)) : NOT_READ;
        if (!this.ownsContext(generation)) {
          return;
        }
        if (behind.failed) throw behind.failure;
        const limit = new PlayerDeadline();
        await owner.wait(limit.settle(this.csrf.refresh()));
        if (!this.ownsContext(generation)) {
          return;
        }
        await owner.wait(command(generation, limit, behind.read));
      } catch (error) {
        if (!owner.current) return;
        if (this.ownsContext(generation)) {
          if (isPlayerTimeout(error)) {
            this.readFirst = true;
            this.reportError(timedOut());
          } else {
            // Refused because the plan stopped, the workout is finish-only now and the control pressed is off (CX20b3),
            // so the summary saying why takes focus.
            this.reportError(
              apiErrorMessage(error, $localize`The workout change could not be saved.`),
              isPlanClosed(error),
            );
          }
        }
      } finally {
        slow();
        if (owner.current) {
          if (this.ownsContext(generation)) {
            this.busy.set(false);
          }
        }
      }
    });
  }

  private resetForTenant(): void {
    ++this.loadGeneration;
    this.heldDay.set(null);
    this.loading.set(false);
    this.busy.set(false);
    this.upcoming.set(null);
    this.finishOnlyIds.set(new Set());
    this.setDrafts.set({});
    this.setErrors.set({});
    this.editingSetIds.set(new Set());
    this.savingSetIds.set(new Set());
    this.savingWorkoutIds.set(new Set());
    this.workoutSaveQueues.clear();
    this.readFirst = false;
    this.timedOutNotes.clear();
    this.awaitedKeys.clear();
    this.readAfterRun = false;
    this.lateSaved = 0;
    this.takenIds.clear();
    this.leaving = false;
    this.notesOpen.set(new Set());
    this.forgetSlowSaves();
    this.finishSummary.set(null);
    this.endCoach.set(null);
    this.finishedWorkoutName.set('');
    this.finishedOwn.set(false);
    this.finishedWorkout.set(null);
    this.finishedMoves.set(0);
    this.finishedEarlier.set(false);
    this.daysAsked.set(false);
    this.calendarAsk.set(null);
    this.installAsked.set(false);
    this.routines.set(null);
    this.routinesReadFor = null;
    this.routinesPending = null;
    this.activeExerciseIndex.set(0);
    // The exercise asked for in the address (T5a) stays for the first read, which comes after this.
    this.landedSessionId = null;
    this.workoutUnit.set(null);
    this.unitSessionId = null;
    this.chosenUnits.clear();
    this.setRecords.set(new Map());
    // A rest runs on (UI plan R7.3): the clock follows the space and the session itself.
    this.releaseScreen();
    this.activeMedia.set(null);
    this.mediaTrigger = null;
    this.upcomingSkip = 0;
    this.resetOwn();
    this.clearMessages();
  }

  /** A workout of one's own: the picker and its marks, and who the page was for, start again. */
  private resetOwn(): void {
    this.closePickerQuietly();
    this.closeQuestionQuietly();
    this.pickerAdded.set(new Map());
    this.pickerPending.clear();
    this.pickerAnnouncement.set(null);
    this.pickerProblem.set(null);
    this.voice.set('unknown');
  }

  private ownsContext(generation: number): boolean {
    return this.contextGeneration === generation;
  }

  private ownsLoad(generation: number, request: number): boolean {
    return this.ownsContext(generation) && this.loadGeneration === request;
  }

  private reportSetError(setId: string, message: string, focus = false): void {
    this.setErrors.update((errors) => ({ ...errors, [setId]: message }));
    this.reportError(message, focus);
  }

  private reportError(message: string, focus = false): void {
    this.error.set(message);
    if (focus) {
      afterNextRender(
        () => {
          if (this.error() === message) {
            this.errorSummary()?.nativeElement.focus();
          }
        },
        { injector: this.injector },
      );
    }
  }

  private restoreSetFocus(
    setId: string,
    target: 'edit' | 'input' | 'tick',
    trigger: HTMLElement | null,
    shouldRestore: boolean,
  ): void {
    if (!shouldRestore) {
      return;
    }

    afterNextRender(
      () => {
        const active = document.activeElement;
        if (active !== trigger && active !== document.body) {
          return;
        }

        const controls = Array.from(
          (this.host.nativeElement as HTMLElement).querySelectorAll(`[data-set-focus="${target}"]`),
        ) as HTMLElement[];
        const control = controls.find((element) => element.dataset['setId'] === setId);
        control?.focus();
      },
      { injector: this.injector },
    );
  }

  private clearMessages(): void {
    this.error.set(null);
    this.say(null);
  }

  /** The status line's sentence; each one is counted, so it is a new span, heard again for the same words (W3). */
  private say(text: string | null, quiet = false): void {
    this.notice.set(text);
    this.noticeQuiet.set(quiet);
    this.noticeVersion.update((version) => version + 1);
  }

  private markSaving(setId: string, workoutId: string, saving: boolean): void {
    this.savingSetIds.update((ids) => {
      const next = new Set(ids);
      if (saving) {
        next.add(setId);
      } else {
        next.delete(setId);
      }
      return next;
    });
    this.savingWorkoutIds.update((ids) => {
      const next = new Set(ids);
      const workoutStillSaving =
        saving ||
        this.day()
          ?.workouts.find((workout) => workout.workoutExecutionId === workoutId)
          ?.exercises.some((exercise) =>
            exercise.sets.some(
              (set) => set.performanceId && this.savingSetIds().has(set.performanceId),
            ),
          );
      if (workoutStillSaving) {
        next.add(workoutId);
      } else {
        next.delete(workoutId);
      }
      return next;
    });
    this.slowSet(setId, saving);
  }

  /**
   * A ✓ still out after a second says "Saving…" on its set's own line, and once, politely, on the page's status line
   * for a screen reader (CX05a); a fast save never shows it, and it goes when the save ends.
   */
  private slowSet(setId: string, saving: boolean): void {
    clearTimeout(this.slowSetTimers.get(setId));
    this.slowSetTimers.delete(setId);
    if (saving) {
      this.slowSetTimers.set(
        setId,
        setTimeout(() => {
          this.slowSetTimers.delete(setId);
          if (!this.savingSetIds().has(setId)) return;
          this.slowSetIds.update((ids) => new Set(ids).add(setId));
          if (this.notice() !== this.savingWords) this.say(this.savingWords, true);
        }, SAVING_SHOWN_AFTER_MS),
      );
      return;
    }
    if (!this.slowSetIds().has(setId)) return;
    const left = new Set(this.slowSetIds());
    left.delete(setId);
    this.slowSetIds.set(left);
    if (left.size === 0 && this.notice() === this.savingWords) this.say(null);
  }

  /**
   * Any other write still out after a second says "Saving…" on the page's line (CX05a); the returned call ends it,
   * taking the words away unless the write said something since.
   */
  private sayWhileSlow(): () => void {
    // With the picker open over the page, its own live line says it, as `tell` does: the page's is hidden behind it.
    let pickerVersion: number | null = null;
    const timer = setTimeout(() => {
      if (this.pickerRef) {
        pickerVersion = ++this.announcements;
        this.pickerAnnouncement.set({ text: this.savingWords, version: pickerVersion });
      } else if (this.notice() === null) {
        this.say(this.savingWords);
      }
    }, SAVING_SHOWN_AFTER_MS);
    return () => {
      clearTimeout(timer);
      if (pickerVersion !== null && this.pickerAnnouncement()?.version === pickerVersion) {
        this.pickerAnnouncement.set(null);
      }
      if (this.notice() === this.savingWords && this.slowSetIds().size === 0) this.say(null);
    };
  }

  /** The timers of "Saving…" go with the page's state (a space switch, a sign-out, the page going). */
  private forgetSlowSaves(): void {
    for (const timer of this.slowSetTimers.values()) clearTimeout(timer);
    this.slowSetTimers.clear();
    this.slowSetIds.set(new Set());
  }

  private resetTenantState(): void {
    this.loadedTenantId = null;
    ++this.contextGeneration;
    ++this.loadGeneration;
    this.upcomingSkip = 0;
    this.workoutSaveQueues.clear();
    this.mediaTrigger = null;
    this.heldDay.set(null);
    this.loading.set(false);
    this.busy.set(false);
    this.error.set(null);
    this.say(null);
    this.upcoming.set(null);
    this.finishOnlyIds.set(new Set());
    this.setErrors.set({});
    this.editingSetIds.set(new Set());
    this.finishSummary.set(null);
    this.endCoach.set(null);
    this.finishedWorkoutName.set('');
    this.finishedOwn.set(false);
    this.finishedWorkout.set(null);
    this.finishedMoves.set(0);
    this.finishedEarlier.set(false);
    this.daysAsked.set(false);
    this.calendarAsk.set(null);
    this.installAsked.set(false);
    this.routines.set(null);
    this.routinesReadFor = null;
    this.routinesPending = null;
    this.activeExerciseIndex.set(0);
    this.landedSessionId = null;
    this.landingExercise = null;
    // The page it came from belongs to the space left behind; the exercise page is only the house's.
    this.closeTarget.set(backToToday());
    this.workoutUnit.set(null);
    this.unitSessionId = null;
    this.chosenUnits.clear();
    this.setRecords.set(new Map());
    // Leaving the player, too, keeps a rest running (R7.3); a space switch and a sign-out end it in
    // the clock itself.
    this.releaseScreen();
    this.selectedSession.set(null);
    this.activeMedia.set(null);
    this.setDrafts.set({});
    this.savingSetIds.set(new Set());
    this.savingWorkoutIds.set(new Set());
    this.readFirst = false;
    this.timedOutNotes.clear();
    this.awaitedKeys.clear();
    this.readAfterRun = false;
    this.lateSaved = 0;
    this.takenIds.clear();
    this.leaving = false;
    this.notesOpen.set(new Set());
    this.forgetSlowSaves();
    for (const key of Object.keys(this.workoutNotes)) delete this.workoutNotes[key];
    this.resetOwn();
  }
}

/** A load as the sheet reads it: the API hands decimals as strings too; nothing numeric is null. */
function plateWeight(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
