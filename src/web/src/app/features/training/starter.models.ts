import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api/api-error';
import type {
  StarterFollowView,
  StarterSessionState,
  StarterSessionView,
  StarterView,
} from '../../core/api/generated';
import { ownTrainingClosedWords } from './own-workout.models';
import { programDay } from './house-programs.models';

/**
 * TB Gym's starter as its trainee follows it (TRN-038, trainee fix plan CX11b1, on CX11a1 to CX11a3's reads): the
 * live follow, its sessions with what became of each, the next one and the counts. Pure functions of the server's
 * answer, so every line has a fixed test; nothing is worked out from the browser's clock (`today` is the house's).
 */

export interface StarterFollow {
  readonly followId: string;
  /** The follow's version, which a stop sends back. */
  readonly version: number;
  readonly listingId: string;
  readonly programName: string;
  readonly startsOn: string;
}

export interface StarterSession {
  readonly sessionId: string;
  readonly weekNumber: number;
  readonly name: string;
  readonly state: StarterSessionState;
  /** The workout that runs it or did it; null while not started. */
  readonly workoutExecutionId: string | null;
  readonly doneOn: string | null;
}

/** What `GET /api/training/me/starter` says: the live follow, or none. */
export interface Starter {
  readonly isAllowed: boolean;
  readonly accessReason: string;
  readonly today: string;
  readonly follow: StarterFollow | null;
  readonly sessions: readonly StarterSession[];
  readonly nextSessionId: string | null;
  readonly doneCount: number;
  readonly sessionCount: number;
  readonly isFinished: boolean;
  readonly finishedOn: string | null;
}

function toFollow(view: StarterFollowView): StarterFollow {
  return {
    followId: view.followId,
    version: Number(view.version),
    listingId: view.listingId,
    programName: view.programName,
    startsOn: view.startsOn,
  };
}

function toSession(view: StarterSessionView): StarterSession {
  return {
    sessionId: view.sessionId,
    weekNumber: Number(view.weekNumber),
    name: view.name,
    state: view.state,
    workoutExecutionId: view.workoutExecutionId,
    doneOn: view.doneOn,
  };
}

export function toStarter(view: StarterView): Starter {
  // An ended follow is no live follow: the server sends none, and this keeps it so if one ever came.
  const follow = view.follow && !view.follow.endedAtUtc ? toFollow(view.follow) : null;
  return {
    isAllowed: view.isAllowed,
    accessReason: view.accessReason,
    today: view.today,
    follow,
    sessions: follow ? view.sessions.map(toSession) : [],
    nextSessionId: follow ? view.nextSessionId : null,
    doneCount: follow ? Number(view.doneCount) : 0,
    sessionCount: follow ? Number(view.sessionCount) : 0,
    isFinished: follow !== null && view.isFinished,
    finishedOn: follow ? view.finishedOn : null,
  };
}

/**
 * What a start-here card shows (CX11b1), from the starter's read alone:
 * - `start`: not followed, "Free" and "Start today";
 * - `following`: "{done} of {total} sessions done", the next session to open, or the workout running;
 * - `finished`: every session done, and "Run it again, a little heavier";
 * - `elsewhere`: the trainee follows another start-here program, which is not finished, so no button.
 * A finished follow of another program leaves this card to start: a new follow ends a finished one (CX11a2).
 */
export type StarterCard =
  | { readonly kind: 'start' }
  | {
      readonly kind: 'following';
      readonly follow: StarterFollow;
      readonly done: number;
      readonly total: number;
      /** The first session not done, which "Open {session}" opens; null when none is left to open. */
      readonly next: StarterSession | null;
      /** A session whose workout runs: "Carry on" opens the player on it. */
      readonly running: StarterSession | null;
    }
  | {
      readonly kind: 'finished';
      readonly total: number;
      readonly finishedOn: string | null;
    }
  | { readonly kind: 'elsewhere'; readonly programName: string };

export function starterCard(listingId: string, starter: Starter): StarterCard {
  const follow = starter.follow;
  if (follow === null) return { kind: 'start' };
  if (follow.listingId !== listingId) {
    return starter.isFinished
      ? { kind: 'start' }
      : { kind: 'elsewhere', programName: follow.programName };
  }
  if (starter.isFinished) {
    return { kind: 'finished', total: starter.sessionCount, finishedOn: starter.finishedOn };
  }
  const running =
    starter.sessions.find(
      (session) => session.state === 'InProgress' && session.workoutExecutionId !== null,
    ) ?? null;
  const next =
    starter.sessions.find((session) => session.sessionId === starter.nextSessionId) ?? null;
  return {
    kind: 'following',
    follow,
    done: starter.doneCount,
    total: starter.sessionCount,
    next,
    running,
  };
}

/** "2 of 9 sessions done"; "1 of 1 session done" for a program of one. */
export function doneLine(done: number, total: number): string {
  return total === 1
    ? $localize`${done}:done: of 1 session done`
    : $localize`${done}:done: of ${total}:total: sessions done`;
}

/** "All 9 sessions done on Thu 26 Nov." ("The 1 session done on …" never: a program of one says it plainly.) */
export function finishedLine(
  total: number,
  finishedOn: string | null,
  today: string,
  locale: string,
): string {
  if (finishedOn === null) {
    return total === 1
      ? $localize`Its 1 session is done.`
      : $localize`All ${total}:total: sessions done.`;
  }
  const day = programDay(finishedOn, today, locale);
  return total === 1
    ? $localize`Its 1 session was done on ${day}:day:.`
    : $localize`All ${total}:total: sessions done on ${day}:day:.`;
}

/** A session as the starter names it: "Day A", and "Day A of week 2" past its first week, as the server says it. */
export function sessionLabel(session: Pick<StarterSession, 'name' | 'weekNumber'>): string {
  return session.weekNumber > 1
    ? $localize`${session.name}:session: of week ${session.weekNumber}:week:`
    : session.name;
}

/** Everything a start-here card's foot says (CX11b1), worked out once per read. */
export interface StarterFoot {
  readonly kind: StarterCard['kind'];
  /** "2 of 9 sessions done", "All 9 sessions done on Thu 26 Nov.", "You follow Home Starter."; null to start. */
  readonly line: string | null;
  /**
   * "Start today", for a screen reader "Start Full Body Starter today"; once the first run keeps days that start it
   * later (CX13c item 11), "Start Full Body Starter on Thursday".
   */
  readonly startName: string;
  /** The day the follow starts on and its weekday ("Thursday"), when later than today; null starts it today. */
  readonly startsLater: { readonly date: string; readonly weekday: string } | null;
  /** The next session's page, "Open Day B"; null while its workout runs or none is left. */
  readonly open: { readonly sessionId: string; readonly label: string } | null;
  /** The workout running, which "Carry on" opens in the player. */
  readonly carryOn: string | null;
  /** "Stop Full Body Starter". */
  readonly stopLabel: string;
}

export function starterFoot(
  program: { readonly listingId: string; readonly name: string },
  starter: Starter,
  locale: string,
  laterDay: string | null = null,
): StarterFoot {
  const card = starterCard(program.listingId, starter);
  const weekday = laterDay === null ? null : weekdayOfDate(laterDay, locale);
  const base = {
    kind: card.kind,
    line: null,
    startName:
      weekday === null
        ? $localize`Start ${program.name}:program: today`
        : $localize`Start ${program.name}:program: on ${weekday}:day:`,
    startsLater: laterDay !== null && weekday !== null ? { date: laterDay, weekday } : null,
    open: null,
    carryOn: null,
    stopLabel: $localize`Stop ${program.name}:program:`,
  } satisfies StarterFoot;
  switch (card.kind) {
    case 'start':
      return base;
    case 'elsewhere':
      return { ...base, line: $localize`You follow ${card.programName}:program:.` };
    case 'finished':
      return { ...base, line: finishedLine(card.total, card.finishedOn, starter.today, locale) };
    case 'following':
      return {
        ...base,
        line: doneLine(card.done, card.total),
        carryOn: card.running?.workoutExecutionId ?? null,
        open:
          card.running === null && card.next !== null
            ? {
                sessionId: card.next.sessionId,
                label: $localize`Open ${sessionLabel(card.next)}:session:`,
              }
            : null,
      };
  }
}

/** A house date's weekday, in full, in the reader's language: "Thursday". */
function weekdayOfDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );
}

/** A follow or a stop the server refused: its words, and whether the shelf reads again. */
export interface StarterRefusal {
  readonly message: string;
  /** The shelf's read is out of date: it reads again and says this above the list. */
  readonly stale: boolean;
  /** The key was spent on another follow: the next tap makes a new one. */
  readonly newKey: boolean;
}

/**
 * The words for a follow ("Start today", "Run it again") the server refused (TRN-038). `starter_followed`,
 * `starter_not_offered` and a version no longer the latest say the server's own words, and the shelf reads again.
 */
export function followRefusal(error: unknown): StarterRefusal {
  const said = (message: string, stale = false, newKey = false): StarterRefusal => ({
    message,
    stale,
    newKey,
  });
  if (!(error instanceof HttpErrorResponse) || error.status === 0) {
    return said($localize`Couldn’t start it. Check your connection and try again.`);
  }
  if (error.status === 403) return said(ownTrainingClosedWords(''), true);
  if (error.status === 404) {
    return said($localize`TB Gym no longer offers this program. Pick another from the list.`, true);
  }
  const code = codeOf(error);
  switch (code) {
    case 'starter_followed':
    case 'starter_not_offered':
    case 'house_program_changed':
      return said(
        apiErrorMessage(error, $localize`Your programs changed since you read them.`),
        true,
      );
    case 'idempotency_conflict':
      return said($localize`Couldn’t start it. Press it again.`, false, true);
    default:
      if (error.status === 400)
        return said(apiErrorMessage(error, $localize`Couldn’t start it.`), true);
      return said(
        error.status >= 500
          ? $localize`Couldn’t start it. Try again.`
          : apiErrorMessage(error, $localize`This program can’t start right now.`),
      );
  }
}

/** The words for a stop the server refused: anything but a lost connection reads the shelf again. */
export function stopRefusal(error: unknown): StarterRefusal {
  if (!(error instanceof HttpErrorResponse) || error.status === 0) {
    return {
      message: $localize`Couldn’t stop it. Check your connection and try again.`,
      stale: false,
      newKey: false,
    };
  }
  if (error.status === 403)
    return { message: ownTrainingClosedWords(''), stale: true, newKey: false };
  if (error.status >= 500) {
    return { message: $localize`Couldn’t stop it. Try again.`, stale: false, newKey: false };
  }
  // Changed on another phone or tab (409 concurrency_conflict), or no longer theirs (404): read again.
  return {
    message: $localize`Your program changed on another phone or tab. Here it is again.`,
    stale: true,
    newKey: false,
  };
}

function codeOf(error: HttpErrorResponse): string | null {
  const body = (error.error ?? null) as { code?: unknown } | null;
  return typeof body?.code === 'string' ? body.code : null;
}
