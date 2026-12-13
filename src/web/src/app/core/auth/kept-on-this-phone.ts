import { isPlatformBrowser } from '@angular/common';
import { inject, Injectable, PLATFORM_ID } from '@angular/core';

/**
 * The mark (trainee fix plan CX08b, Q8): this browser holds a sign-in kept on this phone by someone who trains with
 * TB Gym. It holds "1" and nothing else: no name, id or email.
 */
export const KEPT_SIGNED_IN = 'tb.kept-signed-in';
/**
 * The queue's own mark (the trainee fix plan's CX34b1, the lead's call L392): any sign-in kept 30 days ("Keep me signed
 * in" ticked), a coach's client's too. It holds "1" and nothing else, and keeps one name alone in local storage, the sets
 * logged and not yet sent; every other name stays where the mark above puts it.
 */
export const KEPT_SETS = 'tb.kept-sets';
/** The one name the queue's mark keeps past the browser (TRN-059), which the client's bar reads to start it (CX34b2). */
export const SETS_WAITING = 'sets-waiting';
/** Everything kept about a person: `tb.me:<account id>:<name>`. */
const PERSON = 'tb.me:';
/** What earlier builds kept about a person outside this helper, never wiped: removed once (CX08b). */
const RETIRED = ['tb.first-run.not-now:'];

/**
 * The only way a page keeps something about a person in the browser (CLI-019, CX08b). It is kept under the account's
 * id, in local storage while this browser holds the mark, else in session storage, so an unticked sign-in keeps
 * nothing past the browser. The sets waiting to be sent alone are kept in local storage under the queue's own mark too
 * (CX34b1). Everything goes, with the mark, at sign-out, at Sign out everywhere, when the account
 * closes and when a session is found ended; another account's things go when someone else signs in. Display settings
 * that hold nothing about the person (the chosen workspace, the launch frame, folds, tips, motion) keep their own keys.
 *
 * Every read and write is guarded: a browser that refuses storage keeps nothing, and every page still works.
 */
@Injectable({ providedIn: 'root' })
export class KeptOnThisPhone {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    for (const store of this.stores()) {
      removeWhere(store, (key) => RETIRED.some((prefix) => key.startsWith(prefix)));
    }
  }

  /** What was kept for this account under `name`, or null. */
  read(accountId: string | null | undefined, name: string): string | null {
    if (!accountId) return null;
    const key = personKey(accountId, name);
    for (const store of this.stores()) {
      const value = guarded(() => store.getItem(key), null);
      if (value !== null) return value;
    }
    return null;
  }

  /**
   * Keeps `value` for this account under `name`, where this browser keeps things now; whether the browser took it (a
   * private window or a full store refuses), which only the queue of waiting sets reads (CX34b1).
   */
  keep(accountId: string | null | undefined, name: string, value: string): boolean {
    if (!accountId) return false;
    const key = personKey(accountId, name);
    const [here, there] = this.keepsLocally(name)
      ? [this.local(), this.session()]
      : [this.session(), this.local()];
    const took =
      here !== null &&
      guarded(() => {
        here.setItem(key, value);
        return true;
      }, false);
    if (there) guarded(() => there.removeItem(key), undefined);
    return took;
  }

  /** Whether `name` is kept past the browser here: everything with the mark, the waiting sets under their own too. */
  keepsLocally(name: string): boolean {
    return this.marked() || (name === SETS_WAITING && this.setsMarked());
  }

  /** Drops what was kept for this account under `name`, from both storages; nothing else (CX17b1's food check). */
  forget(accountId: string | null | undefined, name: string): void {
    if (!accountId) return;
    const key = personKey(accountId, name);
    for (const store of this.stores()) guarded(() => store.removeItem(key), undefined);
  }

  /** Whether this browser holds the mark. */
  marked(): boolean {
    const local = this.local();
    return local !== null && guarded(() => local.getItem(KEPT_SIGNED_IN), null) === '1';
  }

  /**
   * Someone signed in to this account. Another account's things go. The mark is set when the sign-in is kept on this
   * phone by someone who trains with TB Gym, and removed after any other sign-in; the queue's own mark is set for any
   * kept sign-in (`kept`, CX34b1) and removed after an unticked one. This account's own things move to the storage
   * that now holds them.
   */
  signedIn(accountId: string, keptByTrainee: boolean, kept = keptByTrainee): void {
    this.forgetOthers(accountId);
    const local = this.local();
    const session = this.session();
    if (local) {
      guarded(
        () =>
          keptByTrainee ? local.setItem(KEPT_SIGNED_IN, '1') : local.removeItem(KEPT_SIGNED_IN),
        undefined,
      );
      guarded(
        () => (kept ? local.setItem(KEPT_SETS, '1') : local.removeItem(KEPT_SETS)),
        undefined,
      );
    }
    const own = `${PERSON}${accountId}:`;
    for (const [from, to] of [
      [session, local],
      [local, session],
    ] as const) {
      if (!from) continue;
      for (const key of keysOf(from).filter((key) => key.startsWith(own))) {
        const there = this.keepsLocally(key.slice(own.length)) ? local : session;
        if (there === from) continue;
        const value = guarded(() => from.getItem(key), null);
        if (value !== null && to) guarded(() => to.setItem(key, value), undefined);
        guarded(() => from.removeItem(key), undefined);
      }
    }
  }

  /**
   * The person asked not to be greeted on this phone (the bar at `/`, CX08b): the mark goes, and what is kept about
   * them moves to session storage, since local storage holds it only while the mark is there.
   */
  unmark(): void {
    const local = this.local();
    if (!local) return;
    guarded(() => local.removeItem(KEPT_SIGNED_IN), undefined);
    guarded(() => local.removeItem(KEPT_SETS), undefined);
    const session = this.session();
    for (const key of keysOf(local).filter((key) => key.startsWith(PERSON))) {
      const value = guarded(() => local.getItem(key), null);
      if (value !== null && session) guarded(() => session.setItem(key, value), undefined);
      guarded(() => local.removeItem(key), undefined);
    }
  }

  /** The browser is signed in to this account: whatever is kept for another account goes. */
  forgetOthers(accountId: string): void {
    const own = `${PERSON}${accountId}:`;
    for (const store of this.stores()) {
      removeWhere(store, (key) => key.startsWith(PERSON) && !key.startsWith(own));
    }
  }

  /** Removes everything kept about a person, and both marks. */
  wipe(): void {
    for (const store of this.stores()) removeWhere(store, (key) => key.startsWith(PERSON));
    const local = this.local();
    if (local) guarded(() => local.removeItem(KEPT_SIGNED_IN), undefined);
    if (local) guarded(() => local.removeItem(KEPT_SETS), undefined);
  }

  private setsMarked(): boolean {
    const local = this.local();
    return local !== null && guarded(() => local.getItem(KEPT_SETS), null) === '1';
  }

  private stores(): Storage[] {
    return [this.local(), this.session()].filter((store): store is Storage => store !== null);
  }

  // Reading the storage object itself throws where the browser blocks it.
  private local(): Storage | null {
    return this.browser ? guarded(() => globalThis.localStorage ?? null, null) : null;
  }

  private session(): Storage | null {
    return this.browser ? guarded(() => globalThis.sessionStorage ?? null, null) : null;
  }
}

function personKey(accountId: string, name: string): string {
  return `${PERSON}${accountId}:${name}`;
}

function keysOf(store: Storage): string[] {
  return guarded(() => {
    const keys: string[] = [];
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (key !== null) keys.push(key);
    }
    return keys;
  }, []);
}

function removeWhere(store: Storage, matches: (key: string) => boolean): void {
  for (const key of keysOf(store).filter(matches)) {
    guarded(() => store.removeItem(key), undefined);
  }
}

function guarded<T>(act: () => T, fallback: T): T {
  try {
    return act();
  } catch {
    return fallback;
  }
}
