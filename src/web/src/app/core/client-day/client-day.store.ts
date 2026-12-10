import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { TenantAsyncScope } from '../tenancy/tenant-async-scope';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';
import {
  type DayFacts,
  dayFactsOf,
  mapUpcomingTraining,
  NO_DAY_FACTS,
  trainingCard,
  type TrainingCard,
} from './client-day.models';

/**
 * What the client's day shows (UI plan R7.2a, §5 M0 "The day's store"): the kind of Today's card on
 * the workspace's date, the workout's address and name, the sets logged of its sets, and whether today
 * is marked done (by the week's read on Today, by a workout of one's own the player saw finished, or, for a
 * trainee of TB Gym's own space, by the day read's `week`); since CX14c also the day's facts the plate reads.
 */
export interface KeptDay {
  readonly localDate: string;
  readonly kind: TrainingCard['kind'];
  /**
   * The player's address for the day's workout: a session's id, or the workout's own id for one's own; for TB Gym's
   * starter (CX14b) the session's, whose page before it starts the plate opens.
   */
  readonly sessionId: string | null;
  readonly name: string | null;
  readonly setsLogged: number;
  readonly sets: number;
  readonly markedDone: boolean;
  /**
   * The next session's day the plate may name (the trainee fix plan's CX14c): upcoming's, kept only while the day read
   * carries `week` (a trainee of TB Gym's own space), and none on a rest day with a session of this week still here.
   */
  readonly nextOn: string | null;
  /** The week's standing was reached today: the finished plate becomes the week's (CX14c). */
  readonly weekDoneToday: boolean;
  /** A workout was finished on an earlier day of this house week (for CX18's dinner face). */
  readonly trainedBefore: boolean;
  /**
   * A program's rest day with a session of this house week still here (CX14b), whose card asks for that session: the
   * dinner face never shows on it (CX18).
   */
  readonly stillHere: boolean;
}

/** `failed`: the day could not be read and nothing is kept; the plate is then bare (§5 M0, "Its looks"). */
export type ClientDayStatus = 'idle' | 'loading' | 'known' | 'failed';

/** What the workout player knows of a workout as it happens (R7.2a). */
export interface PlayerWord {
  /** The workspace's date of the player's day, as the server answered it. */
  readonly localDate: string;
  readonly sessionId: string;
  readonly own: boolean;
  readonly status: 'InProgress' | 'Completed' | 'Discarded';
  readonly setsLogged: number;
  readonly sets: number;
}

/**
 * The last count of sets logged the plate drew, with its date and workout (UI plan R7.2c): after the
 * player closes, the arc grows from it when the same workout is carried on. In memory only.
 */
export interface DrawnCount {
  readonly localDate: string;
  readonly sessionId: string;
  readonly logged: number;
}

/**
 * A rest the workout player started, as the rest's clock tells it (UI plan R7.3, §5 M0 "The rest on
 * the plate"): the dock counts down from its end time on a tick of its own, and a tap on the plate
 * opens the player on the exercise it was left on. Kept while the rest runs and through "Rest is
 * over"; in memory only, so after a reload there is no rest.
 */
export interface PlateRest {
  /** When the rest ends, in the device's milliseconds since the epoch. */
  readonly endsAt: number;
  /** The rest's whole length, in seconds, which the plate's ring is drawn against. */
  readonly total: number;
  /** The player's address of the workout it belongs to: a program's session, or a workout of one's own, by its id. */
  readonly sessionId: string;
  /** The workout's stored name: one of one's own nobody named is "Workout". */
  readonly name: string;
  /** The exercise the player showed (its performance id), or null. */
  readonly exercise: string | null;
  /** A workout of one's own (the trainee fix plan's CX12): the plate names one nobody named as its CONTINUE does. */
  readonly own: boolean;
}

/** Shown again more than a minute after the last read, as Today counts it (trainee fix plan T6, X5). */
export const DAY_REREAD_AFTER_MS = 60_000;
/** And on the fifteenth minute in view. */
export const DAY_REREAD_EVERY_MS = 15 * 60_000;

/**
 * The day a card draws, as the store keeps it, with the day's facts (CX14c): a workout finished today, as the day read
 * says it, marks the day as the week or the player does (B21).
 */
export function keptDayOf(
  card: TrainingCard,
  localDate: string,
  markedDone: boolean,
  facts: DayFacts = NO_DAY_FACTS,
): KeptDay {
  const base = {
    localDate,
    kind: card.kind,
    markedDone: markedDone || facts.trainedToday,
    // A session still here is the day's to do, so its plate never points to a later day.
    nextOn: card.kind === 'rest-day' && card.stillHere !== null ? null : facts.nextOn,
    weekDoneToday: facts.weekDoneToday,
    trainedBefore: facts.trainedBefore,
    stillHere: card.kind === 'rest-day' && card.stillHere !== null,
  };
  switch (card.kind) {
    case 'scheduled':
    case 'in-progress':
    case 'completed':
      return {
        ...base,
        sessionId: card.workout.sessionId,
        name: card.workout.name,
        setsLogged: card.summary.setsLogged,
        sets: card.summary.sets,
      };
    case 'own-in-progress':
      return {
        ...base,
        sessionId: card.workout.workoutExecutionId ?? null,
        name: card.workout.name,
        setsLogged: card.summary.setsLogged,
        sets: card.summary.sets,
      };
    // TB Gym's starter (CX14b): the session due opens its page from the plate; the others keep theirs for the name.
    case 'starter-due':
      return {
        ...base,
        sessionId: card.due.sessionId,
        name: card.due.name,
        setsLogged: 0,
        sets: 0,
      };
    case 'starter-done':
      return {
        ...base,
        sessionId: card.done.sessionId,
        name: card.done.name,
        setsLogged: 0,
        sets: 0,
      };
    case 'starter-rest':
      return {
        ...base,
        sessionId: card.next?.sessionId ?? null,
        name: card.next?.name ?? null,
        setsLogged: 0,
        sets: 0,
      };
    default:
      return { ...base, sessionId: null, name: null, setsLogged: 0, sets: 0 };
  }
}

/**
 * The client's day in one place (UI plan R7.2a), per coaching space and session: forgotten in the turn
 * either changes, a late reply from the space left dropped, nothing kept on the device. On Today the
 * page reads as it does and hands the store what its card draws; the store never reads while Today is
 * the page. On any other page the dock asks (`visit`), and the store reads `GET /api/training/me/today`
 * and `/upcoming` itself, deciding with the card's own function, whenever no known day is kept; then
 * again when the dock comes back after the player, after a write elsewhere that changes the day, and by
 * Today's quiet rules, never on a move between places while a day is kept. The day is always the
 * answers' `localDate`, never the browser's date. Imported only from lazy files.
 */
@Injectable({ providedIn: 'root' })
export class ClientDayStore {
  private readonly api = inject(ApiClient);
  private readonly tenants = inject(TenantStore);
  private readonly context = inject(TenantContext);
  private readonly document = inject(DOCUMENT);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly dayState = signal<KeptDay | null>(null);
  private readonly statusState = signal<ClientDayStatus>('idle');
  private key: string | null = null;
  private request = 0;
  private readAt = 0;
  private onToday = false;
  /** The dock has asked for the day: until then the store makes no request of its own (R7.2a). */
  private asked = false;
  /**
   * The date a workout of one's own was seen finished: a coach's client's two reads never say it (a trainee's
   * day read does, CX14c).
   */
  private ownFinishedOn: string | null = null;
  /** The player's word that the workout it showed finished, with the day's date; taken once (R7.2c). */
  private finishedOn: string | null = null;
  private drawn: DrawnCount | null = null;
  /** The house day the dinner face was first drawn on in this app load (CX18): its turn plays once a day. */
  private faceOn: string | null = null;
  private everyTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly answersState = signal(0);
  private readonly restState = signal<PlateRest | null>(null);

  readonly day = this.dayState.asReadonly();
  /** The rest running, or just over, as the rest's clock last told it (R7.3); null when none. */
  readonly rest = this.restState.asReadonly();
  readonly status = this.statusState.asReadonly();
  /**
   * Counts each time the day is settled: Today's hand-over or its failure, and a read of the store's
   * own answered or failed. A dock drawn as the player closes keeps its plate bare until the next one
   * (UI plan R7.2c, §5 M0 "Motion").
   */
  readonly answers = this.answersState.asReadonly();

  constructor() {
    this.scope.onReset(() => this.clear());
    const view = this.document.defaultView;
    const shown = () => {
      if (this.document.visibilityState !== 'visible') return;
      if (Date.now() - this.readAt >= DAY_REREAD_AFTER_MS) this.quietRead();
    };
    const restored = (event: Event) => {
      if ((event as PageTransitionEvent).persisted) shown();
    };
    this.document.addEventListener('visibilitychange', shown);
    view?.addEventListener('pageshow', restored);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('visibilitychange', shown);
      view?.removeEventListener('pageshow', restored);
      this.stopEvery();
    });
  }

  /**
   * The dock tells the store which page is open, once the navigation has ended. On Today the store never
   * reads; elsewhere it reads whenever no known day is kept for this space, and, when the dock is back
   * after the workout player (`afterPlayer`), once more unless a read of its own is already out: the
   * player may have told it a start or sets logged, never what the day shows next.
   */
  visit(todayIsThePage: boolean, afterPlayer = false): void {
    untracked(() => {
      this.follow();
      this.onToday = todayIsThePage;
      this.asked = true;
      if (todayIsThePage || this.key === null) return;
      const status = this.statusState();
      if (status === 'loading') return;
      if (afterPlayer || status !== 'known') void this.read();
    });
  }

  /**
   * Today hands over what its card draws, in the frame it is drawn, with the day's facts its reads hold
   * (CX14c): from then on the plate and the card cannot differ. A read of the store's own still out is dropped.
   */
  fromToday(
    card: TrainingCard,
    localDate: string,
    weekMarksDone: boolean,
    facts: DayFacts = NO_DAY_FACTS,
  ): void {
    untracked(() => {
      this.follow();
      if (this.key === null) return;
      ++this.request;
      if (this.ownFinishedOn !== null && this.ownFinishedOn !== localDate)
        this.ownFinishedOn = null;
      this.keep(
        keptDayOf(card, localDate, weekMarksDone || this.ownFinishedOn === localDate, facts),
      );
    });
  }

  /** Today could not read the day: nothing is known, and the plate is bare. */
  todayCouldNotRead(): void {
    untracked(() => {
      this.follow();
      if (this.key === null) return;
      ++this.request;
      this.dayState.set(null);
      this.statusState.set('failed');
      this.settled();
    });
  }

  /**
   * The workout player tells what it knows as it happens. Started and sets logged change what is kept
   * at once, when it is the same workout. Finished and discarded cannot say what the day shows next, so
   * they clear what is kept and the day is read again; a workout of one's own finished is kept as the
   * mark of the player's date, since a coach's client's two reads never say it. A read of the store's own
   * still out may have been answered before the word, so any word drops it.
   */
  fromPlayer(word: PlayerWord): void {
    untracked(() => {
      this.follow();
      if (this.key === null) return;
      ++this.request;
      const kept = this.dayState();
      if (word.status === 'InProgress') {
        // Nothing kept to change, and the read dropped: not known, so the next asker reads again.
        if (kept === null) {
          if (this.statusState() === 'loading') this.statusState.set('idle');
          return;
        }
        if (kept.sessionId !== word.sessionId) return;
        this.dayState.set({
          ...kept,
          kind: word.own ? 'own-in-progress' : 'in-progress',
          setsLogged: word.setsLogged,
          sets: word.sets,
        });
        return;
      }
      if (word.status === 'Completed' && word.own) this.ownFinishedOn = word.localDate;
      this.finishedOn = word.status === 'Completed' ? word.localDate : null;
      this.forget();
    });
  }

  /**
   * Whether the player said, in this app load, that the workout it showed finished on `localDate`. The
   * word is taken by the first look that follows it, whatever that look is (R7.2c): the tick turns once,
   * and never after the first of two sessions, a later visit to the player or a reload.
   */
  takeFinished(localDate: string | null): boolean {
    const finished = localDate !== null && this.finishedOn === localDate;
    this.finishedOn = null;
    return finished;
  }

  /** The plate drew this count of the workout's sets (R7.2c): START and a begun workout's looks. */
  drew(count: DrawnCount): void {
    this.drawn = count;
  }

  /** The last count the plate drew, which the arc grows from when the same workout is carried on. */
  lastDrawn(): DrawnCount | null {
    return this.drawn;
  }

  /**
   * The dock draws the dinner face on this house day (the trainee fix plan's CX18, the lead's call L139): true the first
   * time in this app load and space, when the plate turns over to it, and false after, in memory only.
   */
  firstFace(localDate: string): boolean {
    if (this.faceOn === localDate) return false;
    this.faceOn = localDate;
    return true;
  }

  /** Whether the dock drew the dinner face on this house day in this app load and space (CX18). */
  faceDrawn(localDate: string): boolean {
    return this.faceOn === localDate;
  }

  /**
   * The rest's clock tells the store of its rest (R7.3): its end time, the workout and the exercise,
   * or null once it was stopped or its "Rest is over" has gone. The store never imports the clock; a
   * rest told for no space is dropped, and the space's or the session's end forgets it.
   */
  resting(rest: PlateRest | null): void {
    untracked(() => {
      this.follow();
      this.restState.set(this.key === null ? null : rest);
    });
  }

  /** A write elsewhere changed the day (a start from Training, a removal, a program started). */
  changed(): void {
    untracked(() => {
      this.follow();
      if (this.key !== null) this.forget();
    });
  }

  private keep(day: KeptDay): void {
    this.readAt = Date.now();
    this.dayState.set(day);
    this.statusState.set('known');
    this.settled();
    this.startEvery();
  }

  private settled(): void {
    this.answersState.update((count) => count + 1);
  }

  /** Clears what is kept so the next asker reads again; the read happens at once off Today. */
  private forget(): void {
    ++this.request;
    this.dayState.set(null);
    this.statusState.set('idle');
    if (this.asked && !this.onToday) void this.read();
  }

  private quietRead(): void {
    if (!this.asked || this.onToday || this.key === null || this.statusState() === 'loading')
      return;
    if (this.statusState() !== 'known') return;
    void this.read();
  }

  private async read(): Promise<void> {
    const request = ++this.request;
    if (this.statusState() !== 'known') this.statusState.set('loading');
    try {
      const [day, upcoming] = await Promise.all([
        firstValueFrom(this.api.getMyTrainingToday()),
        firstValueFrom(this.api.getMyUpcomingTraining()),
      ]);
      if (this.request !== request) return;
      const localDate = day.localDate;
      const kept = this.dayState();
      if (kept !== null && kept.localDate !== localDate) this.ownFinishedOn = null;
      if (this.ownFinishedOn !== null && this.ownFinishedOn !== localDate)
        this.ownFinishedOn = null;
      // Off Today the quiet plate stands for both a hidden card and nothing assigned.
      const mapped = mapUpcomingTraining(upcoming);
      const card = trainingCard(day, mapped, false);
      const sameDayMark = kept !== null && kept.localDate === localDate && kept.markedDone;
      // A trainee's day read says a workout was finished today, so a reload here keeps the tick (B21, CX14c).
      this.keep(
        keptDayOf(
          card,
          localDate,
          sameDayMark || this.ownFinishedOn === localDate,
          dayFactsOf(day, mapped),
        ),
      );
    } catch {
      if (this.request !== request) return;
      // A failed quiet read keeps what is shown.
      if (this.dayState() === null) this.statusState.set('failed');
      this.settled();
    }
  }

  private startEvery(): void {
    this.stopEvery();
    const view = this.document.defaultView;
    if (!view) return;
    this.everyTimer = view.setTimeout(() => {
      this.everyTimer = null;
      if (this.document.visibilityState === 'visible') this.quietRead();
    }, DAY_REREAD_EVERY_MS);
  }

  private stopEvery(): void {
    if (this.everyTimer !== null) {
      this.document.defaultView?.clearTimeout(this.everyTimer);
      this.everyTimer = null;
    }
  }

  /** Forgets a day kept for another space or session, whichever reset ran first. */
  private follow(): void {
    const tenant = this.tenants.selectedTenantId();
    const key = tenant === null ? null : `${tenant}|${this.context.epoch()}`;
    if (key !== this.key) {
      this.clear();
      this.key = key;
    }
  }

  private clear(): void {
    ++this.request;
    this.key = null;
    this.onToday = false;
    this.asked = false;
    this.ownFinishedOn = null;
    this.finishedOn = null;
    this.drawn = null;
    this.faceOn = null;
    this.readAt = 0;
    this.stopEvery();
    this.dayState.set(null);
    this.statusState.set('idle');
    this.restState.set(null);
  }
}
