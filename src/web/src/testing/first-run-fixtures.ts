import type {
  ClientSelfProfile as ContractClientSelfProfile,
  FirstRunAnswers,
  FirstRunPreviewRequest,
  FirstRunPreviewView,
  FirstRunProgramView,
  FirstRunView,
  TraineeExperience,
} from '../app/core/api/generated';
import { BASE_1_LISTING, starterSessionId, STARTER_LISTING } from './house-program-fixtures';

/**
 * The first run's reads as the server answers them (CLI-032, the trainee fix plan's CX13a and CX13c), for the first
 * run's specs, Vitest and Playwright alike: a house that offers Full Body Starter to start here at a gym (three
 * sessions a week, as `starterProgram` lists it) and Strength Base 1, which needs Pro, for people who've used a
 * barbell. The house's day is Wednesday 2 December 2026; its week starts on Monday.
 */

export const FIRST_RUN_TODAY = '2026-12-02';

/** Full Body Starter, free to start here: three sessions a week, weights picked by feel. */
export function starterChoice(overrides: Partial<FirstRunProgramView> = {}): FirstRunProgramView {
  return {
    listingId: STARTER_LISTING,
    name: 'Full Body Starter',
    startsHere: true,
    readsMaxes: false,
    sessionsAWeek: 3,
    ...overrides,
  };
}

/** Strength Base 1, which needs Pro: two sessions a week, weights worked out from best lifts. */
export function paidChoice(overrides: Partial<FirstRunProgramView> = {}): FirstRunProgramView {
  return {
    listingId: BASE_1_LISTING,
    name: 'Strength Base 1',
    startsHere: false,
    readsMaxes: true,
    sessionsAWeek: 2,
    ...overrides,
  };
}

const EXPERIENCES: TraineeExperience[] = [
  'NeverOrNotForYears',
  'UnderAYear',
  'OneToThreeYears',
  'MoreThanThreeYears',
];

/** A trainee off Max whose first run is due: nothing answered, the place not asked, StarterMatch's pick for each. */
export function firstRunView(overrides: Partial<FirstRunView> = {}): FirstRunView {
  return {
    due: true,
    mayRun: true,
    ended: false,
    following: null,
    askPlace: false,
    today: FIRST_RUN_TODAY,
    weekStartsOn: 'Monday',
    startsOn: null,
    freeStarter: starterChoice(),
    matches: EXPERIENCES.map((experience) => ({
      experience,
      place: null,
      program:
        experience === 'NeverOrNotForYears' || experience === 'UnderAYear'
          ? starterChoice()
          : paidChoice(),
    })),
    rule: 'StarterMatch',
    ruleVersion: '1.0',
    version: 4,
    answers: {
      experience: null,
      place: null,
      days: [],
      daysPerWeek: null,
      daysPerWeekNotSure: false,
      goal: null,
    },
    ...overrides,
  };
}

/** The day after a date, as the server writes it. */
function nextDay(date: string, days = 1): string {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/**
 * The reveal's read for answers sent as a newcomer's: Full Body Starter, matched at their level, its days against
 * theirs, and week 1 placed from `startsOn` on the days chosen (Thursday and Saturday unless the request says), A
 * and B and C in order.
 */
export function previewView(
  request: Partial<FirstRunPreviewRequest> = {},
  overrides: Partial<FirstRunPreviewView> = {},
): FirstRunPreviewView {
  const startsOn = request.startsOn ?? nextDay(FIRST_RUN_TODAY);
  const days = request.days?.length ?? 2;
  const fit = days < 3 ? 'Fewer' : days === 3 ? 'Same' : 'More';
  return {
    pick: starterChoice(),
    levelFit: 'Matched',
    placeFit: 'NotAsked',
    daysFit: fit,
    freeStarter: null,
    rule: 'StarterMatch',
    ruleVersion: '1.0',
    week: {
      listingId: request.listingId ?? STARTER_LISTING,
      startsOn,
      startTodayApplies: startsOn !== FIRST_RUN_TODAY,
      sessions: [
        { letter: 'A', sessionId: starterSessionId(1, 'Day A'), name: 'Day A', date: startsOn },
        {
          letter: 'B',
          sessionId: starterSessionId(1, 'Day B'),
          name: 'Day B',
          date: nextDay(startsOn, 2),
        },
        {
          letter: 'C',
          sessionId: starterSessionId(1, 'Day C'),
          name: 'Day C',
          date: nextDay(startsOn, 5),
        },
      ],
      placing: 'StarterWeek',
      placingVersion: '1.0',
    },
    ...overrides,
  };
}

/**
 * The reveal's read for an experienced person on Free: Strength Base 1 picked at their level, which needs Pro, with
 * Full Body Starter beside it; its week is the pick's until the starter is asked for by its listing.
 */
export function paidPreviewView(
  request: Partial<FirstRunPreviewRequest> = {},
): FirstRunPreviewView {
  const base = previewView(request);
  return {
    ...base,
    pick: paidChoice(),
    daysFit: (request.days?.length ?? 2) === 2 ? 'Same' : 'More',
    freeStarter: starterChoice(),
    week: request.listingId ? base.week : { ...base.week!, listingId: BASE_1_LISTING },
  };
}

/** The answers an end sends, whole, as a newcomer on Thursday and Saturday who wants to build muscle. */
export function endAnswers(overrides: Partial<FirstRunAnswers> = {}): FirstRunAnswers {
  return {
    experience: 'NeverOrNotForYears',
    place: null,
    days: ['Thursday', 'Saturday'],
    goal: 'BuildMuscle',
    ...overrides,
  };
}

/** The own profile after the end: the first run no longer due. */
export function endedProfile(
  profile: ContractClientSelfProfile,
  overrides: Partial<ContractClientSelfProfile> = {},
): ContractClientSelfProfile {
  return {
    ...profile,
    firstRunDue: false,
    version: Number(profile.version) + 1,
    ...overrides,
  };
}
