import type { WaitingDrop } from './sets-waiting';

// The words of sets waiting for a signal (the trainee fix plan's CX34b1 and CX34b2, the lead's call L396), said by the
// player and by Today's line.

/** The line under the workout's heading while its sets wait (item 6, the lead's call L396). */
export function waitingLineWords(sets: number): string {
  return sets === 1
    ? $localize`1 set is waiting for a signal. It’s sent by itself.`
    : $localize`${sets}:count: sets are waiting for a signal. They’re sent by themselves.`;
}

/** Finish with sets still waiting after the sender ran (L394). */
export function finishWaitingWords(sets: number): string {
  return sets === 1
    ? $localize`A set is still waiting for a signal. Finish once it’s saved.`
    : $localize`${sets}:count: sets are still waiting for a signal. Finish once they’re saved.`;
}

/** Sets saved in one run of the sender, said once with no moment (L395). */
export function savedLateWords(sets: number): string {
  return sets === 1 ? $localize`Set saved.` : $localize`${sets}:count: sets saved.`;
}

/** The leave question's sentence at a sign-out or an ended session while sets wait (item 6). */
export function leavingWaitingWords(sets: number): string {
  return sets === 1
    ? $localize`1 set you logged hasn’t reached TB Gym yet. If you leave now, it’s lost.`
    : $localize`${sets}:count: sets you logged haven’t reached TB Gym yet. If you leave now, they’re lost.`;
}

/**
 * Why writes were dropped for good, said once on the page's line (item 6); a set refused alone says the set's own words.
 * A plan that stopped starts with TB Gym's own sentence (CX20b3).
 */
export function dropWords(drop: WaitingDrop): string {
  const count = drop.sets;
  switch (drop.reason) {
    case 'finished':
      return count === 1
        ? $localize`This workout was finished on another phone or tab, so 1 set waiting here wasn’t saved.`
        : $localize`This workout was finished on another phone or tab, so ${count}:count: sets waiting here weren’t saved.`;
    case 'plan-closed': {
      const lost =
        count === 1
          ? $localize`1 set waiting here wasn’t saved.`
          : $localize`${count}:count: sets waiting here weren’t saved.`;
      return drop.message ? `${drop.message} ${lost}` : lost;
    }
    case 'closed':
      return count === 1
        ? $localize`You can’t log training in this space now, so 1 set waiting here wasn’t saved.`
        : $localize`You can’t log training in this space now, so ${count}:count: sets waiting here weren’t saved.`;
    case 'removed':
      return count === 1
        ? $localize`This workout was removed, so 1 set waiting here wasn’t saved.`
        : $localize`This workout was removed, so ${count}:count: sets waiting here weren’t saved.`;
    case 'refused':
      return $localize`This set wasn’t saved. Check its numbers and log it again.`;
    // A set added or removed with no signal that TB Gym refused for good (CX34b3 item 6, the lead's call L406).
    case 'not-added': {
      const number = drop.change?.setNumber ?? 1;
      const exercise = drop.change?.exerciseName ?? '';
      return $localize`Set ${number}:number: of ${exercise}:exercise: wasn’t added. The workout changed on another phone or tab.`;
    }
    case 'not-removed': {
      const number = drop.change?.setNumber ?? 1;
      const exercise = drop.change?.exerciseName ?? '';
      return $localize`Set ${number}:number: of ${exercise}:exercise: wasn’t removed. The workout changed on another phone or tab.`;
    }
  }
}

export const tooManyWaitingWords = () =>
  $localize`Too many sets are waiting for a signal. Find a signal so they’re saved, then log this one.`;

export const swapWaitingWords = () =>
  $localize`Sets are still waiting for a signal. Try again once they’re saved.`;

export const unkeptWords = () =>
  $localize`This phone isn’t keeping sets, so keep this page open until they’re saved.`;
