import type { CoachingFeature } from '../core/api/api.models';

export type ClientTabKey = 'today' | 'training' | 'nutrition' | 'progress' | 'messages';

/** A place of the client's dock. Its drawing is the dock's own, by key (UI plan §5 M0). */
export interface ClientTab {
  readonly key: ClientTabKey;
  readonly label: string;
  readonly link: string;
  /** The first path segment of every page this tab stands for ('' is Today alone). */
  readonly section: string;
  /** Hidden when this feature is not in the client's plan; Today and Progress always show. */
  readonly feature: CoachingFeature | null;
}

/**
 * The client's five destinations (Today 339:2140, bottom navigation 339:2142). Today is the plate in
 * the dock's middle (UI plan R7.2b), with its own words; the four places either side share what the
 * plate leaves, so their labels have a budget of about eight characters. French uses "Séances" for
 * Training.
 */
export const CLIENT_TABS: readonly ClientTab[] = [
  {
    key: 'today',
    label: $localize`:Bottom tab; about 10 characters at most:Today`,
    link: '/',
    section: '',
    feature: null,
  },
  {
    key: 'training',
    label: $localize`:Bottom tab; about 8 characters at most:Training`,
    link: '/training/program',
    section: 'training',
    feature: 'Training',
  },
  {
    key: 'nutrition',
    label: $localize`:Bottom tab; about 8 characters at most:Nutrition`,
    link: '/nutrition/today',
    section: 'nutrition',
    feature: 'Nutrition',
  },
  {
    key: 'progress',
    label: $localize`:Bottom tab; about 8 characters at most:Progress`,
    link: '/progress/dashboard',
    section: 'progress',
    feature: null,
  },
  {
    key: 'messages',
    label: $localize`:Bottom tab; about 8 characters at most:Messages`,
    link: '/messages',
    section: 'messages',
    feature: 'Messaging',
  },
];

/**
 * `page` when the open path is the tab's own link, `section` when it is another page the tab
 * stands for (such as the bodyweight page under Progress), otherwise null. Query and fragment are
 * ignored, so `/training/today?sessionId=…` still selects Training as the page.
 */
export function clientTabState(url: string, tab: ClientTab): 'page' | 'section' | null {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (path === tab.link) return 'page';
  const segment = path.split('/')[1] ?? '';
  return tab.section !== '' && segment === tab.section ? 'section' : null;
}

/** The tabs to show: a feature outside the client's plan has none. */
export function visibleClientTabs(notInPlan: (feature: CoachingFeature) => boolean): ClientTab[] {
  return CLIENT_TABS.filter((tab) => tab.feature === null || !notInPlan(tab.feature));
}
