import type { TenantMembership } from '../core/api/api.models';

/** A letter of a script whose letters join: Arabic, Syriac, N'Ko, Mandaic, Mongolian and Adlam. */
const JOINING_LETTER =
  /^(?=\p{L})[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mandaic}\p{Script=Mongolian}\p{Script=Adlam}]$/u;

/** Keeps two letters of a joining script apart, so "ن" and "خ" show as two letters, not "نخ". */
const ZERO_WIDTH_NON_JOINER = '\u200c';

/**
 * One or two initials for an avatar: the first character of the first and last words of a display
 * name. Characters are taken whole (`Array.from`), so a surrogate pair is never split. Two initials
 * from a joining script, such as Arabic, get a zero-width non-joiner between them (trainee fix plan
 * CX07a), so they read as two letters; Latin initials are unchanged. A name with no letters falls back
 * to the first character of `fallback`, normally the email address.
 */
export function initialsOf(name: string, fallback = ''): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length === 0) {
    return (Array.from(fallback.trim())[0] ?? '').toLocaleUpperCase();
  }

  const first = Array.from(words[0])[0] ?? '';
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? '') : '';
  return initialsPair(first, last);
}

/**
 * Two initials as an avatar shows them, upper-cased: with a zero-width non-joiner between two letters
 * of a joining script (CX07a), so they never join into one shape. For a page that picks the letters
 * itself, such as a client's first and last names.
 */
export function initialsPair(first: string, last: string): string {
  const apart =
    JOINING_LETTER.test(first) && JOINING_LETTER.test(last) ? ZERO_WIDTH_NON_JOINER : '';
  return `${first}${apart}${last}`.toLocaleUpperCase();
}

/**
 * A coaching space's mark where it has no logo (trainee fix plan T3, V3): "TB" for TB Gym's own space,
 * which the server marks (`isHouse`), and the space's initials otherwise, never worked out from a name.
 */
export function spaceMark(
  membership: Pick<TenantMembership, 'tenantName' | 'isHouse'> | null | undefined,
  fallback = 'TB Gym',
): string {
  return membership?.isHouse === true ? 'TB' : initialsOf(membership?.tenantName ?? fallback);
}
