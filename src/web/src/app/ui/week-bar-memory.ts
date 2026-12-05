import { Injectable } from '@angular/core';

/** What Today's bar last drew for one key: which of its pairs were done, and whether its collars were shut. */
export interface WeekBarDrawing {
  readonly done: readonly boolean[];
  readonly shut: boolean;
}

/**
 * What Today's week bar last drew, in memory for this app load (the trainee fix plan's CX14b item 7), so a pair turned
 * done since can fill and the collars can close once, and a first draw, a reload or an unchanged read draws it still.
 * Keyed by the page (space, session and the house's date), so another space, another person or another day starts
 * afresh. Nothing is kept on the device. Imported by `week-bar.ts` alone, so it loads with the bar.
 */
@Injectable({ providedIn: 'root' })
export class WeekBarMemory {
  private readonly drawn = new Map<string, WeekBarDrawing>();

  /** What was last drawn under `key`, and `now` kept in its place; undefined on the first draw. */
  swap(key: string, now: WeekBarDrawing): WeekBarDrawing | undefined {
    const before = this.drawn.get(key);
    this.drawn.set(key, now);
    return before;
  }
}
