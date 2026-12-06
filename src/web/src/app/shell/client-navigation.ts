import type { CoachingFeature } from '../core/api/api.models';
import type { ClientVoice } from '../core/client-self/client-self.store';

export type ClientTabKey =
  'today' | 'training' | 'programs' | 'nutrition' | 'food' | 'progress' | 'messages';

/** A place of the client's dock. Its drawing is the dock's own, by key (UI plan §5 M0). */
export interface ClientTab {
  readonly key: ClientTabKey;
  readonly label: string;
  readonly link: string;
  /**
   * The paths every page this tab stands for sits at or under (none for Today, which is its link alone). Where
   * one tab's path is under another's, its pages are its own, never the other's: the shelf is Programs', not
   * Training's. Food stands for its own pages and Nutrition's, since no dock holds both (CX17b1).
   */
  readonly sections: readonly string[];
  /** Hidden when this feature is not in the client's plan; Today, Programs, Food and Progress are not features. */
  readonly feature: CoachingFeature | null;
  /**
   * Who reads the dock for it to show, whatever the plan says (the trainee fix plan's CX16b and CX17b1); null for
   * every reader, by the plan.
   */
  readonly voices: readonly ClientVoice[] | null;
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
    sections: [],
    feature: null,
    voices: null,
  },
  {
    key: 'training',
    label: $localize`:Bottom tab; about 8 characters at most:Training`,
    link: '/training/program',
    sections: ['training'],
    feature: 'Training',
    voices: null,
  },
  {
    key: 'programs',
    label: $localize`:Bottom tab; about 8 characters at most:Programs`,
    link: '/training/house-programs',
    sections: ['training/house-programs'],
    feature: null,
    // A trainee of TB Gym's own space whom Max does not coach (CX16b).
    voices: ['trainee'],
  },
  {
    key: 'nutrition',
    label: $localize`:Bottom tab; about 8 characters at most:Nutrition`,
    link: '/nutrition/today',
    sections: ['nutrition'],
    feature: 'Nutrition',
    // A coach's client, or a reader not known yet: a trainee of TB Gym's own space has Food instead (CX17b1).
    voices: ['client', 'unknown'],
  },
  {
    key: 'food',
    label: $localize`:Bottom tab; about 8 characters at most:Food`,
    link: '/food',
    // A Max trainee's meal plan opens from Food, so its pages light Food (CX17b1).
    sections: ['food', 'nutrition'],
    feature: null,
    // Every trainee of TB Gym's own space, Free, Pro and Max: never a feature, so the plan never hides it.
    voices: ['trainee', 'max'],
  },
  {
    key: 'progress',
    label: $localize`:Bottom tab; about 8 characters at most:Progress`,
    link: '/progress/dashboard',
    sections: ['progress'],
    feature: null,
    voices: null,
  },
  {
    key: 'messages',
    label: $localize`:Bottom tab; about 8 characters at most:Messages`,
    link: '/messages',
    sections: ['messages'],
    feature: 'Messaging',
    voices: null,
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
  const lit = tab.sections.some(
    (section) =>
      within(path, section) &&
      !CLIENT_TABS.some((other) =>
        other.sections.some(
          (deeper) =>
            deeper.startsWith(`${section}/`) && (path === other.link || within(path, deeper)),
        ),
      ),
  );
  return lit ? 'section' : null;
}

/**
 * The tabs to show for who reads the dock: a feature outside the client's plan has none; Programs is a trainee's
 * alone (CX16b); Food is every trainee's of TB Gym's own space, Max's included, in place of Nutrition, whatever the
 * plan says (CX17b1); Nutrition is a coach's client's, or a reader's not known yet, by the plan.
 */
export function visibleClientTabs(
  notInPlan: (feature: CoachingFeature) => boolean,
  voice: ClientVoice,
): ClientTab[] {
  return CLIENT_TABS.filter(
    (tab) =>
      (tab.voices === null || tab.voices.includes(voice)) &&
      (tab.feature === null || !notInPlan(tab.feature)),
  );
}
