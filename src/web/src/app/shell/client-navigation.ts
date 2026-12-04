import type { CoachingFeature } from '../core/api/api.models';

export type ClientTabKey =
  'today' | 'training' | 'programs' | 'nutrition' | 'progress' | 'messages';

/** A place of the client's dock. Its drawing is the dock's own, by key (UI plan §5 M0). */
export interface ClientTab {
  readonly key: ClientTabKey;
  readonly label: string;
  readonly link: string;
  /**
   * The path every page this tab stands for sits at or under ('' is Today alone). Where one tab's path is
   * under another's, its pages are its own, never the other's: the shelf is Programs', not Training's.
   */
  readonly section: string;
  /** Hidden when this feature is not in the client's plan; Today, Programs and Progress are not features. */
  readonly feature: CoachingFeature | null;
  /**
   * Shown only to a trainee of TB Gym's own space whom Max does not coach (the trainee fix plan's CX16b):
   * who reads the dock decides it, never the plan's answer.
   */
  readonly traineeOnly: boolean;
}

/**
 * The client's places (Today 339:2140, bottom navigation 339:2142). Today is the plate in the dock's
 * middle (UI plan R7.2b), with its own words; the places either side share what the plate leaves, so
 * their labels have a budget of about eight characters. French uses "Séances" for Training.
 */
export const CLIENT_TABS: readonly ClientTab[] = [
  {
    key: 'today',
    label: $localize`:Bottom tab; about 10 characters at most:Today`,
    link: '/',
    section: '',
    feature: null,
    traineeOnly: false,
  },
  {
    key: 'training',
    label: $localize`:Bottom tab; about 8 characters at most:Training`,
    link: '/training/program',
    section: 'training',
    feature: 'Training',
    traineeOnly: false,
  },
  {
    key: 'programs',
    label: $localize`:Bottom tab; about 8 characters at most:Programs`,
    link: '/training/house-programs',
    section: 'training/house-programs',
    feature: null,
    traineeOnly: true,
  },
  {
    key: 'nutrition',
    label: $localize`:Bottom tab; about 8 characters at most:Nutrition`,
    link: '/nutrition/today',
    section: 'nutrition',
    feature: 'Nutrition',
    traineeOnly: false,
  },
  {
    key: 'progress',
    label: $localize`:Bottom tab; about 8 characters at most:Progress`,
    link: '/progress/dashboard',
    section: 'progress',
    feature: null,
    traineeOnly: false,
  },
  {
    key: 'messages',
    label: $localize`:Bottom tab; about 8 characters at most:Messages`,
    link: '/messages',
    section: 'messages',
    feature: 'Messaging',
    traineeOnly: false,
  },
];

/** The path is the section's own or under it. */
function within(path: string, section: string): boolean {
  return path === `/${section}` || path.startsWith(`/${section}/`);
}

/**
 * `page` when the open path is the tab's own link, `section` when it is another page the tab
 * stands for (such as the bodyweight page under Progress), otherwise null. Query and fragment are
 * ignored, so `/training/today?sessionId=…` still selects Training as the page. A page under a deeper
 * tab's section is that tab's alone, shown or not: the shelf never lights Training, even in a dock with
 * no Programs place.
 */
export function clientTabState(url: string, tab: ClientTab): 'page' | 'section' | null {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (path === tab.link) return 'page';
  if (tab.section === '' || !within(path, tab.section)) return null;
  const deeper = CLIENT_TABS.some(
    (other) =>
      other.section.startsWith(`${tab.section}/`) &&
      (path === other.link || within(path, other.section)),
  );
  return deeper ? null : 'section';
}

/**
 * The tabs to show: a feature outside the client's plan has none, and Programs is a trainee's alone
 * (CX16b), whatever the plan says.
 */
export function visibleClientTabs(
  notInPlan: (feature: CoachingFeature) => boolean,
  trainee: boolean,
): ClientTab[] {
  return CLIENT_TABS.filter((tab) =>
    tab.traineeOnly ? trainee : tab.feature === null || !notInPlan(tab.feature),
  );
}
