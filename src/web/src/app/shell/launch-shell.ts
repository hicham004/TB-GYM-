import { isPlatformBrowser } from '@angular/common';
import { inject, Injectable, InjectionToken, PLATFORM_ID } from '@angular/core';

/** A shell the launch screen can draw the frame of. */
export type LaunchShell = 'coach' | 'client';

const storageKey = 'tb-gym.launch-shell';

/**
 * Fetches a shell's own files: the client's bar (UI plan R7.1a), and the coach's shell (R9.1a) with the
 * coach's phone dock (R9.3a), are files of their own, outside the first download, which App draws in
 * deferred blocks. App asks for the ones this device remembers as it starts, beside the session's
 * requests, so the shell is there when the session answers. A token, so a test can see the request
 * without fetching anything.
 */
export const FETCH_SHELL_FILE = new InjectionToken<(shell: LaunchShell) => Promise<unknown>>(
  'FETCH_SHELL_FILE',
  {
    providedIn: 'root',
    factory: () => (shell) =>
      shell === 'coach'
        ? Promise.all([import('./coach-shell'), import('./coach-dock')])
        : import('./client-tabs'),
  },
);

/**
 * Which shell this device last drew for a signed-in person, so that while the session is checked
 * the launch screen draws that shell's empty frame and the page arrives in its place (audit UIQ-5).
 * A hint for the picture only, never a credential: it grants and withholds nothing, the session's
 * answer decides which shell is drawn, and it is forgotten when the person signs out or the session
 * is found ended.
 */
@Injectable({ providedIn: 'root' })
export class LaunchShellHint {
  /** Only a browser remembers it; the build-time render of the homepage has no storage. */
  private readonly storage = isPlatformBrowser(inject(PLATFORM_ID)) ? localStorage : null;

  /** What this device remembered when the app started; it does not change while the app runs. */
  readonly remembered: LaunchShell | null = this.read();

  /** Keeps the shell drawn now for the next start, or forgets it when there is none. */
  remember(shell: LaunchShell | null): void {
    try {
      if (shell === null) {
        this.storage?.removeItem(storageKey);
      } else {
        this.storage?.setItem(storageKey, shell);
      }
    } catch {
      // Storage that is full or switched off only costs the frame on the next start.
    }
  }

  private read(): LaunchShell | null {
    try {
      const value = this.storage?.getItem(storageKey) ?? null;
      return value === 'coach' || value === 'client' ? value : null;
    } catch {
      return null;
    }
  }
}
