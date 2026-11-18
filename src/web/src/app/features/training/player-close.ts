import { PRIMARY_OUTLET, type UrlTree } from '@angular/router';

/** Where the player's × goes, and what it says to a screen reader. */
export interface PlayerClose {
  readonly link: string | UrlTree;
  readonly label: string;
}

/** The × of a player opened from anywhere else, or from nowhere (a reload, a link, sign-in). */
export function backToToday(): PlayerClose {
  return { link: '/', label: $localize`Back to Today` };
}

/**
 * The player's × goes back to the page it was opened from (trainee fix plan T5b, E16): Training, or the
 * exercise page with its address as it was; every other page, and none, is Today, as before.
 */
export function playerCloseTarget(from: UrlTree | null | undefined): PlayerClose {
  const path = from?.root.children[PRIMARY_OUTLET]?.segments.map((segment) => segment.path) ?? [];
  if (!from || path[0] !== 'training') return backToToday();
  if (path.length === 2 && path[1] === 'program') {
    return { link: from, label: $localize`Back to Training` };
  }
  if (path.length === 3 && path[1] === 'pool') {
    return { link: from, label: $localize`Back to the exercise` };
  }
  return backToToday();
}
