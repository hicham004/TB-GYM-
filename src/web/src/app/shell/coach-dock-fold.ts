import { isPlatformBrowser } from '@angular/common';
import { inject, Injectable, PLATFORM_ID, signal } from '@angular/core';

/** How the coach's laptop dock stands: open with its words, or folded into the 72 px rail. */
export type DockFold = 'open' | 'folded';

/**
 * The width from which the dock is open when this device keeps no choice (UI plan §5 C0, "Folding");
 * below it the dock starts folded. app.scss draws the launch frame by the same width.
 */
export const DOCK_OPEN_QUERY = '(min-width: 1280px)';

const storageKey = 'tb-gym.coach-dock';

/**
 * Whether the coach chose to keep the dock open or folded on this device. A picture only: it is read
 * and written in try/catch, and storage that is switched off or full only means the dock follows the
 * window's width again. It starts with the app, so the launch frame draws the dock's width before the
 * shell's own file arrives (App), and the shell reads and changes it.
 */
@Injectable({ providedIn: 'root' })
export class CoachDockFold {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  /** The choice kept on this device, or null when none is. */
  readonly kept = signal<DockFold | null>(this.read());

  /** Keeps the coach's choice for this app load and, where storage allows, the next ones. */
  keep(fold: DockFold): void {
    this.kept.set(fold);
    if (!this.browser) return;
    try {
      localStorage.setItem(storageKey, fold);
    } catch {
      // Full or switched off: the choice lasts until the page is loaded again.
    }
  }

  private read(): DockFold | null {
    if (!this.browser) return null;
    try {
      // Reading the storage object itself throws where the browser blocks it.
      const value = localStorage.getItem(storageKey);
      return value === 'open' || value === 'folded' ? value : null;
    } catch {
      return null;
    }
  }
}
