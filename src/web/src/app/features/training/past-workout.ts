import { formatDate } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  LOCALE_ID,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import type { ClientWorkoutDetailResult } from '../../core/api/generated';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import {
  ClientSelfStore,
  type ClientVoice,
  voiceOf,
} from '../../core/client-self/client-self.store';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { Card } from '../../ui/card';
import { UiConfirm } from '../../ui/confirm';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { UiMenu, type UiMenuItem } from '../../ui/menu';
import { Skeleton } from '../../ui/skeleton';
import { CorrectSet } from './correct-set-sheet';
import { OwnWorkoutApi } from './own-workout-api';
import {
  OWN_WORKOUT_NAME,
  ownRefusal,
  shownWorkoutName,
  startRefusalWords,
} from './own-workout.models';
import {
  mapPastWorkout,
  pastWorkoutIdFrom,
  type PastExercise,
  type PastNote,
  type PastSet,
  type PastWorkoutView,
} from './past-workout.models';
import { recordMark, type RecordKind } from './record-marks';
import { startingLineRows } from './starting-lines.models';
import { mapTrainingProgram } from './training-program.models';
import { trainingReadAccessLabel } from './training-read.models';
import { RoutineNameSheet } from './routine-name-sheet';
import { countLines, startingLineHeading } from './workout-counts';
import {
  mapRoutines,
  routineLimitWords,
  withRoutine,
  type RoutineCard,
  type RoutineList,
} from './workout-routines.models';

type PageState = 'loading' | 'ready' | 'error' | 'gone' | 'closed';

/** Why the last action did not happen, said under the header; Carry on when a workout waits in the player. */
interface Problem {
  readonly text: string;
  readonly carryOn: boolean;
}

/**
 * A past workout's page (the trainee fix plan's T9c, F7, on T9a's read): any workout of the client's opens
 * from Training's history, shaped like the exercise page. Each exercise is a card of its sets as they were
 * logged, a program's with what each asked for, with its records; then the lines it started (CX42b), as its finish
 * said them, and the workout's notes. A trainee repeats
 * it with "Start from this workout", as history offers it. A finished workout of one's own may be removed from
 * the header's menu, and each logged set of it corrected from its own (T9b, D5); a program's workout only
 * reads, in every coaching space. The server's `actions` decide what is offered, and the server refuses the
 * rest; every write sends the version the page read, and a refusal reads the workout again.
 */
@Component({
  selector: 'app-past-workout',
  imports: [
    Button,
    ButtonLink,
    Card,
    CorrectSet,
    EmptyState,
    Icon,
    RouterLink,
    RoutineNameSheet,
    Skeleton,
    UiConfirm,
    UiMenu,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './past-workout.html',
  styleUrl: './past-workout.scss',
})
export class PastWorkoutPage extends GuardedSheets {
  private readonly ownApi = inject(OwnWorkoutApi);
  private readonly api = inject(ApiClient);
  private readonly self = inject(ClientSelfStore);
  /** The client's day in one place, which the dock's plate reads (UI plan R7.2a). */
  private readonly days = inject(ClientDayStore);
  private readonly csrf = inject(CsrfService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmTemplate');
  private readonly removeQuestion = viewChild.required<TemplateRef<unknown>>('removeQuestion');
  private readonly correctSheet = viewChild.required<TemplateRef<unknown>>('correctSheet');
  private readonly saveRoutineSheet = viewChild.required<TemplateRef<unknown>>('saveRoutineSheet');

  private readonly workoutId = toSignal(
    this.route.paramMap.pipe(map((params) => pastWorkoutIdFrom(params.get('workoutId')))),
    { initialValue: pastWorkoutIdFrom(this.route.snapshot.paramMap.get('workoutId')) },
  );

  protected readonly loadingLabel = $localize`Loading the workout…`;
  protected readonly recordMark = recordMark;
  protected readonly state = signal<PageState>('loading');
  protected readonly workout = signal<PastWorkoutView | null>(null);
  private readonly closedReason = signal('');
  /** Who reads: the words of the notes' authors and of closed Training, and whether a start is offered. */
  protected readonly voice = signal<ClientVoice>('unknown');
  /** Whether history would offer a start beside the program the trainee has (TRN-033): false until read. */
  private readonly ownOffered = signal(false);
  protected readonly working = signal(false);
  protected readonly starting = signal(false);
  protected readonly problem = signal<Problem | null>(null);
  /**
   * The trainee's routines (T10b), read for a finished workout of their own; null while the house keeps them
   * switched off, when Save as a routine never shows.
   */
  private readonly routines = signal<RoutineList | null>(null);
  /** The set the correction sheet is open on, with its exercise's name. */
  protected readonly correcting = signal<{ set: PastSet; exerciseName: string } | null>(null);

  protected readonly workoutMenu: readonly UiMenuItem[] = [
    { label: $localize`Remove workout`, action: 'remove', danger: true },
  ];
  protected readonly setMenu: readonly UiMenuItem[] = [
    { label: $localize`Correct this set`, action: 'correct' },
  ];
  protected readonly removeMessage = $localize`It leaves your history, and its sets stop counting for your records and last time.`;
  protected readonly removeConfirm = $localize`Remove workout`;
  protected readonly removeCancel = $localize`Keep it`;

  protected readonly closedWords = computed(() =>
    trainingReadAccessLabel(this.closedReason(), this.voice()),
  );
  /** The page's heading; a workout of one's own nobody named reads "Your workout" (CX03b2). */
  protected readonly heading = computed(() => {
    const workout = this.workout();
    return workout ? shownWorkoutName(workout.name, workout.own) : '';
  });
  /** "Sun 15 Nov · 3 min", with the program's day when it was done on another (T8, T9a). */
  protected readonly whenLine = computed(() => {
    const workout = this.workout();
    if (!workout) return '';
    const parts: string[] = [];
    if (workout.doneOn) parts.push(this.day(workout.doneOn));
    if (workout.plannedFor) parts.push($localize`planned for ${this.day(workout.plannedFor)}:day:`);
    if (workout.minutes !== null) parts.push($localize`${workout.minutes}:minutes: min`);
    return parts.join(' · ');
  });
  /**
   * The lines the workout started (TRN-019, CX42b), each said as the finish says it (CX04): "3 sets · best 60 kg ×
   * 8". No "Next time" line: the page may be weeks old.
   */
  protected readonly startingRows = computed(() =>
    startingLineRows(this.workout()?.startingLines ?? [], this.locale),
  );
  /**
   * Their heading with the counts in TB Gym's own space, as the finish heads them (CX14d): "Your starting line: 4
   * moves, 8 sets."; null for a coach's client and an unknown reader, whose heading is the plain "Your starting line".
   */
  protected readonly startingCounted = computed(() => {
    const voice = this.voice();
    return voice === 'trainee' || voice === 'max'
      ? startingLineHeading(countLines(this.workout()?.startingLines ?? []))
      : null;
  });
  /** The page's one filled action, for a trainee, where history offers it too. */
  protected readonly startOffered = computed(() => {
    const workout = this.workout();
    const voice = this.voice();
    return (
      (voice === 'trainee' || voice === 'max') &&
      this.ownOffered() &&
      workout !== null &&
      !workout.running &&
      workout.exercises.length > 0
    );
  });

  /**
   * Save as a routine (T10b, D9): under the start, for a finished workout of one's own with an exercise in it.
   * At the limit its place says how many may be kept; the server decides either way.
   */
  protected readonly saveOffered = computed(() => {
    const workout = this.workout();
    return (
      this.routines() !== null &&
      workout !== null &&
      workout.actions.canRemove &&
      !workout.running &&
      workout.exercises.length > 0
    );
  });
  protected readonly saveLimitWords = computed(() => {
    const list = this.routines();
    return list && !list.canSave ? routineLimitWords(list) : null;
  });
  /** The routine's name to start from: the workout's own, unless it is only "Workout". */
  protected readonly suggestedName = computed(() => {
    const name = this.workout()?.name ?? '';
    return name === OWN_WORKOUT_NAME ? '' : name;
  });

  constructor() {
    super();
    // Another workspace starts from nothing, and the effect below reads it again.
    this.scope.onReset(() => {
      this.closeSheets();
      this.routines.set(null);
      this.state.set('loading');
      this.workout.set(null);
      this.closedReason.set('');
      this.voice.set('unknown');
      this.ownOffered.set(false);
      this.working.set(false);
      this.starting.set(false);
      this.problem.set(null);
      this.correcting.set(null);
    });
    effect(() => {
      this.scope.epoch();
      this.workoutId();
      if (this.tenants.selectedTenantId()) untracked(() => void this.load());
    });
  }

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  /**
   * The workout, with who reads beside it, and for a trainee whether a start would sit beside a running
   * program. `quiet` reads it again in place, after a refusal, without the skeleton.
   */
  protected async load(quiet = false): Promise<void> {
    const id = this.workoutId();
    return this.scope.run('load', async (owner) => {
      if (!quiet) {
        this.state.set('loading');
        this.workout.set(null);
        this.problem.set(null);
      }
      if (id === null) {
        this.state.set('gone');
        return;
      }
      const voice = this.readVoice();
      let result: ClientWorkoutDetailResult;
      try {
        result = await owner.wait(firstValueFrom(this.ownApi.get(id)));
      } catch (error) {
        if (!owner.current) return;
        // A 404 is no failure: the workout is another person's, discarded or removed, or never was.
        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.closeSheets();
          this.state.set('gone');
        } else if (!quiet || this.workout() === null) {
          // A read again that fails keeps the page as it was shown; the action said why it failed.
          this.state.set('error');
        }
        return;
      }
      const who = await owner.wait(voice);
      this.voice.set(who);
      const read = mapPastWorkout(result, this.locale);
      if (read === null) {
        this.state.set('gone');
        return;
      }
      if (!read.allowed) {
        this.closedReason.set(read.reason);
        this.state.set('closed');
        return;
      }
      if ((who === 'trainee' || who === 'max') && !read.workout.running) {
        const [offered, routines] = await owner.wait(
          Promise.all([
            this.readOwnOffered(),
            read.workout.actions.canRemove ? this.readRoutines() : Promise.resolve(null),
          ]),
        );
        this.ownOffered.set(offered);
        this.routines.set(routines);
      }
      this.workout.set(read.workout);
      this.state.set('ready');
    });
  }

  private async readVoice(): Promise<ClientVoice> {
    try {
      return voiceOf(await this.self.refresh());
    } catch {
      return 'unknown';
    }
  }

  /**
   * As Training's history decides it (TRN-033): a start of one's own is offered unless a program runs and
   * its plan grants, which then leads. When that cannot be read the page offers it, and the server decides.
   */
  private async readOwnOffered(): Promise<boolean> {
    try {
      const read = mapTrainingProgram(await firstValueFrom(this.api.getMyTrainingProgram()));
      if (read.program?.phase !== 'Current') return true;
      const upcoming = await firstValueFrom(this.api.getMyUpcomingTraining());
      return upcoming.isAllowed && !upcoming.hasAssignedProgram;
    } catch {
      return true;
    }
  }

  /** The trainee's routines; null when the house keeps them switched off (404) or they cannot be read. */
  private async readRoutines(): Promise<RoutineList | null> {
    try {
      return mapRoutines(await firstValueFrom(this.ownApi.routines()));
    } catch {
      return null;
    }
  }

  protected saveAsRoutine(): void {
    if (!this.saveOffered() || this.working() || this.starting()) return;
    this.problem.set(null);
    this.show(this.saveRoutineSheet(), $localize`Save as a routine`);
  }

  /** The routine saved: a toast says where it starts; closed without one, it asks first when a name was typed. */
  protected savedRoutine(routine: RoutineCard | null, sheet: Closable): void {
    if (routine === null) {
      void this.closeAsking(sheet);
      return;
    }
    this.routines.update((list) => (list ? withRoutine(list, routine) : list));
    this.done(sheet, $localize`Routine saved. Start it from Today or Training.`);
  }

  /** The routines moved on under the sheet (the limit reached on another phone, routines closed): read again. */
  protected async routinesStale(): Promise<void> {
    this.routines.set(await this.readRoutines());
  }

  protected day(date: string): string {
    return formatDate(`${date}T12:00:00`, 'EEE d MMM', this.locale);
  }

  /** Who wrote a note, as history names them (T3b). */
  protected author(note: PastNote): string {
    if (!note.fromCoach) return $localize`You`;
    switch (this.voice()) {
      case 'trainee':
        return $localize`TB Gym`;
      case 'unknown':
        return $localize`Coach`;
      default:
        return $localize`Your coach`;
    }
  }

  protected setMenuLabel(set: PastSet, exercise: PastExercise): string {
    return $localize`More for set ${set.number}:number: of ${exercise.name}:exercise:`;
  }

  protected setName(set: PastSet): string {
    return $localize`Set ${set.number}:number:`;
  }

  /** What a screen reader hears after the set: ", personal record", ", heaviest weight", ", most reps" (T12b). */
  protected spokenRecord(kind: RecordKind): string {
    switch (kind) {
      case 'HeaviestWeight':
        return $localize`heaviest weight`;
      case 'MostReps':
        return $localize`most reps`;
      default:
        return $localize`personal record`;
    }
  }

  /** History's start (TRN-033): the exercises still in the pool, in their order, with empty sets. */
  protected async startFrom(): Promise<void> {
    const workout = this.workout();
    if (!workout || this.starting() || this.working()) return;
    return this.scope.run('start', async (owner) => {
      this.starting.set(true);
      this.problem.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const view = await owner.wait(firstValueFrom(this.ownApi.start(workout.id)));
        this.days.changed();
        await this.router.navigate(['/training/today'], {
          queryParams: { sessionId: view.workoutExecutionId },
        });
      } catch (error) {
        if (owner.current) {
          this.problem.set({
            text: startRefusalWords(error),
            carryOn: ownRefusal(error) === 'in-progress',
          });
        }
      } finally {
        if (owner.current) this.starting.set(false);
      }
    });
  }

  protected workoutAction(action: string): void {
    if (action === 'remove') void this.requestRemove();
  }

  /**
   * "Remove this workout?" in the danger colour (D5): it leaves history, records and last time, and nothing is
   * erased on the server. Removed, the page goes to Training, where a toast says so.
   */
  private async requestRemove(): Promise<void> {
    const workout = this.workout();
    if (!workout?.actions.canRemove || this.working()) return;
    const dialog = this.dialogs.open<boolean>(this.removeQuestion(), {
      title: $localize`Remove this workout?`,
      closeLabel: $localize`Close`,
    });
    if ((await firstValueFrom(dialog.closed)) !== true) return;
    return this.scope.run('write', async (owner) => {
      this.working.set(true);
      this.problem.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        await owner.wait(firstValueFrom(this.ownApi.remove(workout.id, workout.version)));
        this.days.changed();
        await this.router.navigate(['/training/program']);
        this.toast.show($localize`Workout removed.`, { tone: 'success' });
      } catch (error) {
        if (!owner.current) return;
        this.problem.set({ text: removeRefusalWords(error), carryOn: false });
        // The workout moved on elsewhere, or Training closed: read it again, so it shows as it is.
        if (ownRefusal(error) !== null) await owner.wait(this.load(true));
      } finally {
        if (owner.current) this.working.set(false);
      }
    });
  }

  protected setAction(action: string, exercise: PastExercise, set: PastSet): void {
    if (action !== 'correct' || !this.workout()?.actions.canCorrect || !set.logged || !set.id) {
      return;
    }
    this.problem.set(null);
    this.correcting.set({ set, exerciseName: exercise.name });
    this.show(this.correctSheet(), $localize`Correct this set`);
  }

  /** The sheet's answer: the workout read again, its records with it; null when closed without saving. */
  protected corrected(result: ClientWorkoutDetailResult | null, sheet: Closable): void {
    if (result === null) {
      void this.closeAsking(sheet);
      return;
    }
    // The answer is the page read again: drawn as a load draws it, whatever the page showed meanwhile.
    const read = mapPastWorkout(result, this.locale);
    if (read?.allowed) {
      this.workout.set(read.workout);
      this.state.set('ready');
    } else if (read) {
      this.closedReason.set(read.reason);
      this.state.set('closed');
    }
    this.done(sheet, $localize`Set corrected.`);
  }

  /**
   * The sheet's workout moved on: the page reads it again, and the sheet takes the new version and the set as it
   * now stands (its "Was" line and what counts as unchanged), keeping what was typed. A set no longer there,
   * or no longer to be corrected, closes the sheet.
   */
  protected async stale(): Promise<void> {
    await this.load(true);
    const open = this.correcting();
    if (!open) return;
    const workout = this.workout();
    const fresh = workout?.exercises
      .flatMap((exercise) => exercise.sets)
      .find((set) => set.id === open.set.id);
    if (this.state() === 'ready' && workout?.actions.canCorrect && fresh?.logged) {
      this.correcting.set({ ...open, set: fresh });
    } else {
      this.closeSheets();
    }
  }
}

/** A refused remove, in words the trainee can act on. */
function removeRefusalWords(error: unknown): string {
  switch (ownRefusal(error)) {
    case 'changed':
      return $localize`This workout changed on another phone or tab. It’s up to date now, so try again.`;
    case 'gone':
      return $localize`This workout isn’t in your history anymore.`;
    case 'closed':
      return $localize`Training isn’t open for you right now, so this workout can’t be removed.`;
    default:
      return apiErrorMessage(error, $localize`The workout couldn’t be removed. Try again.`);
  }
}
