import type {
  HouseProgramPageSessionView,
  HouseProgramPageView,
  HouseSessionExerciseView,
  HouseSessionView,
  HousePlanAskView,
  HousePlanOfferView,
  HousePlansView,
  HouseProgramLastRunView,
  HouseProgramMaxView,
  HouseProgramPassView,
  HouseProgramRunningView,
  HouseProgramSampleSessionView,
  HouseProgramStartedView,
  HouseProgramsView,
  HouseProgramView,
  StarterFollowView,
  StarterSessionView,
  StarterView,
  StrengthMaxView,
} from '../app/core/api/generated';

/**
 * TB Gym's programs as a self-directed trainee of the house reads them (notes plan N9c4), read on Sat
 * 14 Nov 2026, the house's day. "Full Body Starter" needs no max, is in no run and is Start here at a gym, with
 * its promise, minutes and level (CX19), so the server lists it first. "Strength Base" is a run of two blocks:
 * block 1 runs two weeks, block 2 one; "Powerbuilding 6" runs six weeks, longer than a four-week Pro+ pass.
 * Neither has a fact. Their sample week is Day A and Day B, three days apart, with a barbell; the starter's
 * is three days with dumbbells and the body alone. "Home Starter" is its home version, read only where a test
 * adds it.
 */
export const HOUSE_TODAY = '2026-11-14';

export const SQUAT_ID = '00000000-0000-4000-8000-00000000c501';
export const ROW_ID = '00000000-0000-4000-8000-00000000c502';
export const BENCH_ID = '00000000-0000-4000-8000-00000000c503';

export const BASE_1_LISTING = '00000000-0000-4000-8000-00000000d101';
export const BASE_2_LISTING = '00000000-0000-4000-8000-00000000d102';
export const POWER_LISTING = '00000000-0000-4000-8000-00000000d103';
export const STARTER_LISTING = '00000000-0000-4000-8000-00000000d104';
export const HOME_STARTER_LISTING = '00000000-0000-4000-8000-00000000d105';

const SAMPLE_WEEK: HouseProgramSampleSessionView[] = [
  {
    sessionId: '00000000-0000-4000-8000-000000005001',
    name: 'Day A',
    dayOffset: 0,
    exercises: [
      {
        exerciseId: SQUAT_ID,
        name: 'Back squat',
        isMainLift: true,
        sets: 3,
        repetitionsMinimum: 5,
        repetitionsMaximum: 5,
      },
      {
        exerciseId: ROW_ID,
        name: 'Barbell row',
        isMainLift: false,
        sets: '2',
        repetitionsMinimum: '8',
        repetitionsMaximum: '12',
      },
    ],
  },
  {
    sessionId: '00000000-0000-4000-8000-000000005002',
    name: 'Day B',
    dayOffset: '3',
    exercises: [
      {
        exerciseId: SQUAT_ID,
        name: 'Back squat',
        isMainLift: true,
        sets: 3,
        repetitionsMinimum: 5,
        repetitionsMaximum: 5,
      },
      {
        exerciseId: ROW_ID,
        name: 'Barbell row',
        isMainLift: false,
        sets: 2,
        repetitionsMinimum: 8,
        repetitionsMaximum: 12,
      },
    ],
  },
];

/** The Back squat max a program reads: none typed yet unless a test says so. */
export function programMax(overrides: Partial<HouseProgramMaxView> = {}): HouseProgramMaxView {
  return {
    exerciseId: SQUAT_ID,
    exerciseName: 'Back squat',
    unit: 'Kilogram',
    value: null,
    from: null,
    on: null,
    ...overrides,
  };
}

/** The block CX22c's tests read as Strength Base 1's last run: started Mon 12 Oct, its last workout Fri 23 Oct. */
export const LAST_RUN_ID = '00000000-0000-4000-8000-00000000f031';

/** A run of a program that reached its end (CX22a's `lastRun`, TRN-051). */
export function lastRunView(
  overrides: Partial<HouseProgramLastRunView> = {},
): HouseProgramLastRunView {
  return {
    programId: LAST_RUN_ID,
    startDate: '2026-10-12',
    lastWorkoutOn: '2026-10-23',
    ...overrides,
  };
}

/**
 * Strength Base 1 under Pro, run to its end before (CX22c): the Back squat's max typed Thu 12 Nov, 100 kg, the one that
 * run used, so a Start today would run it at the same weights.
 */
export function ranBeforeProgram(overrides: Partial<HouseProgramView> = {}): HouseProgramView {
  return houseProgram({
    canStart: true,
    refusal: null,
    lastStartDay: '2026-11-27',
    maxes: [programMax({ value: 100, from: 'Typed', on: '2026-11-12', lastRunValue: 100 })],
    lastRun: lastRunView(),
    ...overrides,
  });
}

/** Strength Base 1 on Free: Pro+ is needed, and its Back squat has no max yet. */
export function houseProgram(overrides: Partial<HouseProgramView> = {}): HouseProgramView {
  return {
    listingId: BASE_1_LISTING,
    templateId: '00000000-0000-4000-8000-00000000e101',
    templateVersionId: '00000000-0000-4000-8000-00000000f101',
    name: 'Strength Base 1',
    description: 'Squat and row twice a week, adding a little each week.',
    suits: 'New to the barbell, two days a week.',
    promise: null,
    minutesPerSession: null,
    level: null,
    place: null,
    startsHere: false,
    runName: 'Strength Base',
    runPosition: 1,
    weeks: 2,
    loadUnit: 'Kilogram',
    sampleWeek: SAMPLE_WEEK,
    maxes: [programMax()],
    equipment: ['Barbell', 'Bodyweight'],
    canStart: false,
    refusal: 'house_program_needs_pass',
    opensOn: null,
    lastStartDay: null,
    timesStarted: 3,
    startDays: null,
    // Started today, week 1's Day A and Day B fall on Sat 14 and Tue 17 Nov, the program's own days (CX20a6).
    firstWeekDays: [HOUSE_TODAY, '2026-11-17'],
    followsOwnDays: false,
    daysNeeded: 2,
    // The demo's answer for every house program, the starter's too (CX47a): its later weeks are the same lifts, no
    // heavier, so the first run's reveal promises nothing heavier (CX47b, L321, L325).
    laterWeeks: 'SameLifts',
    ...overrides,
  };
}

/** Block 2 of Strength Base, one week long, which opens once block 1 has run. */
export function secondBlock(overrides: Partial<HouseProgramView> = {}): HouseProgramView {
  return houseProgram({
    listingId: BASE_2_LISTING,
    templateId: '00000000-0000-4000-8000-00000000e102',
    templateVersionId: '00000000-0000-4000-8000-00000000f102',
    name: 'Strength Base 2',
    description: null,
    suits: 'After block 1.',
    runPosition: '2',
    weeks: '1',
    ...overrides,
  });
}

/** Six weeks with no run, longer than a four-week pass. */
export function powerbuilding(overrides: Partial<HouseProgramView> = {}): HouseProgramView {
  return houseProgram({
    listingId: POWER_LISTING,
    templateId: '00000000-0000-4000-8000-00000000e103',
    templateVersionId: '00000000-0000-4000-8000-00000000f103',
    name: 'Powerbuilding 6',
    description: null,
    suits: 'Lifters with a year behind them.',
    runName: null,
    runPosition: null,
    weeks: 6,
    maxes: [programMax(), programMax({ exerciseId: BENCH_ID, exerciseName: 'Bench press' })],
    ...overrides,
  });
}

/**
 * Three weeks for a beginner, in no run and with no max: three days a week, dumbbells and the body alone, about
 * 45 minutes a session, for people new to the gym, Start here at a gym.
 */
export function starterProgram(overrides: Partial<HouseProgramView> = {}): HouseProgramView {
  const session = (name: string, dayOffset: number) => ({
    sessionId: starterSessionId(1, name),
    name,
    dayOffset,
    exercises: [
      {
        exerciseId: '00000000-0000-4000-8000-00000000c504',
        name: 'Goblet squat',
        isMainLift: false,
        sets: 3,
        repetitionsMinimum: 10,
        repetitionsMaximum: 12,
      },
      {
        exerciseId: '00000000-0000-4000-8000-00000000c505',
        name: 'Push-up',
        isMainLift: false,
        sets: 3,
        repetitionsMinimum: null,
        repetitionsMaximum: null,
      },
    ],
  });
  return houseProgram({
    listingId: STARTER_LISTING,
    templateId: '00000000-0000-4000-8000-00000000e104',
    templateVersionId: '00000000-0000-4000-8000-00000000f104',
    name: 'Full Body Starter',
    description: 'Three short full-body days to learn the moves.',
    suits: 'Anyone starting out.',
    promise: 'Your first 3 weeks in a gym, three days a week.',
    minutesPerSession: 45,
    level: 'NewToTheGym',
    place: 'Gym',
    startsHere: true,
    runName: null,
    runPosition: null,
    weeks: 3,
    sampleWeek: [session('Day A', 0), session('Day B', 2), session('Day C', 4)],
    firstWeekDays: [HOUSE_TODAY, '2026-11-16', '2026-11-18'],
    daysNeeded: 3,
    maxes: [],
    equipment: ['Dumbbell', 'Bodyweight'],
    ...overrides,
  });
}

/** The starter's home version: Start here at home, with the body alone and no minutes typed. */
export function homeStarter(overrides: Partial<HouseProgramView> = {}): HouseProgramView {
  return starterProgram({
    listingId: HOME_STARTER_LISTING,
    templateId: '00000000-0000-4000-8000-00000000e105',
    templateVersionId: '00000000-0000-4000-8000-00000000f105',
    name: 'Home Starter',
    description: null,
    promise: 'Three weeks at home with nothing to buy.',
    minutesPerSession: null,
    place: 'Home',
    equipment: ['Bodyweight'],
    ...overrides,
  });
}

/** A four-week Pro+ pass from the house's day: its last day is Fri 11 Dec. */
export function proPass(overrides: Partial<HouseProgramPassView> = {}): HouseProgramPassView {
  return {
    enrollmentId: '00000000-0000-4000-8000-00000000aa01',
    name: 'Pro+ Programs',
    startDate: HOUSE_TODAY,
    endDateExclusive: '2026-12-12',
    ...overrides,
  };
}

/** Strength Base 1 started on the house's day: it runs to Fri 27 Nov. */
export function runningBlock(
  overrides: Partial<HouseProgramRunningView> = {},
): HouseProgramRunningView {
  return {
    programId: '00000000-0000-4000-8000-00000000bb01',
    name: 'Strength Base 1',
    startDate: HOUSE_TODAY,
    endDateExclusive: '2026-11-28',
    ...overrides,
  };
}

/** The read on Free: the four programs in the server's order, the starter first, each needing Pro+. */
export function housePrograms(overrides: Partial<HouseProgramsView> = {}): HouseProgramsView {
  return {
    today: HOUSE_TODAY,
    pass: null,
    running: null,
    programs: [starterProgram(), houseProgram(), secondBlock(), powerbuilding()],
    startDaysOfferId: null,
    finished: null,
    ...overrides,
  };
}

/**
 * The read under a pass with a Back squat max typed: block 1 can start until Fri 27 Nov, block 2 waits for
 * block 1, and Powerbuilding 6 is longer than the pass.
 */
export function underPass(overrides: Partial<HouseProgramsView> = {}): HouseProgramsView {
  const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-12' });
  return housePrograms({
    pass: proPass(),
    programs: [
      houseProgram({
        maxes: [typed],
        canStart: true,
        refusal: null,
        lastStartDay: '2026-11-27',
      }),
      secondBlock({
        maxes: [typed],
        refusal: 'house_program_block_not_open',
        lastStartDay: '2026-12-05',
      }),
      powerbuilding({
        maxes: [typed, programMax({ exerciseId: BENCH_ID, exerciseName: 'Bench press' })],
        refusal: 'house_program_does_not_fit',
      }),
    ],
    ...overrides,
  });
}

export function startedView(
  overrides: Partial<HouseProgramStartedView> = {},
): HouseProgramStartedView {
  return {
    programId: '00000000-0000-4000-8000-00000000bb01',
    listingId: BASE_1_LISTING,
    name: 'Strength Base 1',
    startDate: HOUSE_TODAY,
    endDateExclusive: '2026-11-28',
    ...overrides,
  };
}

/** The max `POST /api/strength/me/maxes` answers: a training max the trainee typed, dated the house's day. */
export function typedMaxView(overrides: Partial<StrengthMaxView> = {}): StrengthMaxView {
  return {
    id: '00000000-0000-4000-8000-00000000cc01',
    clientProfileId: '00000000-0000-4000-8000-00000000cc00',
    exerciseId: SQUAT_ID,
    exerciseName: 'Back squat',
    kind: 'CoachWorkingMax',
    value: 140,
    unit: 'Kilogram',
    effectiveDate: HOUSE_TODAY,
    source: 'Manual',
    methodKey: 'TraineeTyped',
    methodVersion: '1.0',
    sourceWorkoutExecutionId: null,
    note: null,
    createdAtUtc: '2026-11-14T09:00:00Z',
    ...overrides,
  };
}

/** One option of the house's Pro+ plan on sale, as `GET /api/house-plans/me` lists it. */
export function proPlusOffer(overrides: Partial<HousePlanOfferView> = {}): HousePlanOfferView {
  return {
    offerId: '00000000-0000-4000-8000-0000000000e1',
    productId: '00000000-0000-4000-8000-0000000000e0',
    tier: 'ProPlus',
    name: 'Pro+ Programs',
    description: 'TB Gym’s programs, one at a time.',
    optionLabel: '4 weeks',
    priceAmount: '47.5',
    priceCurrency: 'USD',
    durationCount: 4,
    durationUnit: 'Week',
    features: ['Training'],
    ...overrides,
  };
}

/** An ask of the Pro+ option, waiting on TB Gym. */
export function proPlusAsk(overrides: Partial<HousePlanAskView> = {}): HousePlanAskView {
  return {
    id: '00000000-0000-4000-8000-0000000000a1',
    offerId: '00000000-0000-4000-8000-0000000000e1',
    tier: 'ProPlus',
    planName: 'Pro+ Programs',
    optionLabel: '4 weeks',
    priceAmount: '47.5',
    priceCurrency: 'USD',
    durationCount: 4,
    durationUnit: 'Week',
    askedOn: '2026-11-13',
    state: 'Asked',
    moneySent: null,
    outcome: null,
    ...overrides,
  };
}

/** What the house sells, with asks open and Pro+ on sale unless a test says otherwise. */
export function housePlansView(overrides: Partial<HousePlansView> = {}): HousePlansView {
  return {
    today: HOUSE_TODAY,
    asksOpen: true,
    whishNumber: '+961 70 123456',
    plans: [proPlusOffer()],
    asks: [],
    ...overrides,
  };
}

// ---------- TB Gym's starter as its trainee follows it (TRN-038, trainee fix plan CX11b1) ----------

/** Full Body Starter's session of a week by its letter: week 1's Day A is `…000005111`. */
export function starterSessionId(week: number, name: string): string {
  const letter = { 'Day A': 1, 'Day B': 2, 'Day C': 3 }[name] ?? 9;
  return `00000000-0000-4000-8000-0000000051${week}${letter}`;
}

export const STARTER_FOLLOW_ID = '00000000-0000-4000-8000-00000000f011';
export const HOME_FOLLOW_ID = '00000000-0000-4000-8000-00000000f012';
export const RUNNING_WORKOUT_ID = '00000000-0000-4000-8000-00000000f021';

/** A live follow of Full Body Starter from the house's day, at version 4. */
export function starterFollowView(overrides: Partial<StarterFollowView> = {}): StarterFollowView {
  return {
    followId: STARTER_FOLLOW_ID,
    version: 4,
    listingId: STARTER_LISTING,
    templateId: '00000000-0000-4000-8000-00000000e104',
    templateVersionId: '00000000-0000-4000-8000-00000000f104',
    programName: 'Full Body Starter',
    startsOn: '2026-11-02',
    endedAtUtc: null,
    endReason: null,
    ...overrides,
  };
}

/**
 * Full Body Starter's nine sessions (three weeks of Day A, Day B and Day C), the first `done` of them done on
 * days before the house's, and the next one running when `running` is set.
 */
export function starterSessions(done: number, running = false): StarterSessionView[] {
  const sessions: StarterSessionView[] = [];
  for (let week = 1; week <= 3; week++) {
    ['Day A', 'Day B', 'Day C'].forEach((name, position) => {
      const index = sessions.length;
      const isDone = index < done;
      const isRunning = running && index === done;
      sessions.push({
        sessionId: starterSessionId(week, name),
        weekNumber: week,
        position,
        name,
        dayOffset: position * 2,
        exerciseCount: 2,
        state: isDone ? 'Done' : isRunning ? 'InProgress' : 'NotStarted',
        workoutExecutionId: isDone
          ? `00000000-0000-4000-8000-0000000052${String(index).padStart(2, '0')}`
          : isRunning
            ? RUNNING_WORKOUT_ID
            : null,
        doneOn: isDone ? `2026-11-${String(2 + index).padStart(2, '0')}` : null,
        movedTo: null,
      });
    });
  }
  return sessions;
}

/** The starter's read with no live follow: the trainee follows no start-here program. */
export function starterView(overrides: Partial<StarterView> = {}): StarterView {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    today: HOUSE_TODAY,
    follow: null,
    sessions: [],
    nextSessionId: null,
    doneCount: 0,
    sessionCount: 0,
    isFinished: false,
    finishedOn: null,
    pausedWeeks: [],
    ...overrides,
  };
}

/** Full Body Starter followed, `done` of its nine sessions done (the next one running when told). */
export function followedStarter(
  done = 0,
  options: { readonly running?: boolean; readonly follow?: Partial<StarterFollowView> } = {},
): StarterView {
  const sessions = starterSessions(done, options.running ?? false);
  return starterView({
    follow: starterFollowView(options.follow),
    sessions,
    nextSessionId: sessions[done]?.sessionId ?? null,
    doneCount: done,
    sessionCount: sessions.length,
  });
}

/** Every session of Full Body Starter done, the last on Fri 13 Nov. */
export function finishedStarter(overrides: Partial<StarterView> = {}): StarterView {
  return {
    ...followedStarter(9),
    isFinished: true,
    finishedOn: '2026-11-13',
    ...overrides,
  };
}

/** Home Starter followed instead, two of its sessions done: Full Body Starter's card names it. */
export function followingHomeStarter(): StarterView {
  return followedStarter(2, {
    follow: {
      followId: HOME_FOLLOW_ID,
      listingId: HOME_STARTER_LISTING,
      templateId: '00000000-0000-4000-8000-00000000e105',
      templateVersionId: '00000000-0000-4000-8000-00000000f105',
      programName: 'Home Starter',
    },
  });
}

// ---------- a session before it starts (CX11b1, on CX11a3's read) ----------

export const GOBLET_ID = '00000000-0000-4000-8000-00000000c504';
export const DB_ROW_ID = '00000000-0000-4000-8000-00000000c506';

/** One move of a house session: 3 × 10–12 at RPE 8, rest 1:30, so "could lift about 14". */
export function sessionMove(
  overrides: Partial<HouseSessionExerciseView> = {},
  guide: Partial<HouseSessionExerciseView['guide']> = {},
): HouseSessionExerciseView {
  return {
    exerciseId: GOBLET_ID,
    name: 'Goblet squat',
    inUse: true,
    mediaAssetIds: ['00000000-0000-4000-8000-00000000ad01'],
    instructions: 'Hold the bell at your chest.\nSit between your heels.',
    previousPerformance: null,
    guide: {
      programExerciseId: '00000000-0000-4000-8000-00000000ab01',
      note: null,
      workingSetCount: 3,
      warmUpSetCount: 0,
      repetitionsLow: 10,
      repetitionsHigh: 12,
      restSeconds: 90,
      weight: null,
      weightUnit: null,
      couldLiftAbout: 14,
      sets: [],
      ...guide,
    },
    ...overrides,
  };
}

/**
 * Week 1's Day A of the followed Full Body Starter, read before it starts: a goblet squat with a warm-up set and a
 * dumbbell row, both 3 × 10–12 with "could lift about 14", and a start that would go through.
 */
export function houseSessionView(overrides: Partial<HouseSessionView> = {}): HouseSessionView {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    kind: 'Starter',
    sessionId: starterSessionId(1, 'Day A'),
    listingId: STARTER_LISTING,
    programName: 'Full Body Starter',
    weekNumber: 1,
    name: 'Day A',
    note: 'Easy does it: the first week teaches the moves.',
    guideRule: 'SessionGuide',
    guideVersion: 1,
    exercises: [
      sessionMove({}, { warmUpSetCount: 1, note: 'Sit back, chest up.' }),
      sessionMove(
        {
          exerciseId: DB_ROW_ID,
          name: 'Dumbbell row',
          mediaAssetIds: [],
          instructions: null,
          previousPerformance: {
            date: '2026-11-10',
            bestLoad: '22.5',
            unit: 'Kilogram',
            repetitions: 10,
            rpe: null,
          },
        },
        { programExerciseId: '00000000-0000-4000-8000-00000000ab02' },
      ),
    ],
    workout: null,
    tried: false,
    canStart: true,
    refusal: null,
    ...overrides,
  };
}

// ---------- a program's page (CX20b7, on CX20a5's read) ----------

export const SQUAT_DEMO_ID = '00000000-0000-4000-8000-00000000ad11';

/**
 * Strength Base 1's week 1 in full, as its page reads it: Day A, a back squat 3 × 5 with its demo and steps and a
 * barbell row 2 × 8–12 with neither, each with its own "could lift" number; Day B, the same two moves, which share one,
 * with a note.
 */
export function pageWeekOne(): HouseProgramPageSessionView[] {
  const squat = (guide: Partial<HouseSessionExerciseView['guide']> = {}) =>
    sessionMove(
      {
        exerciseId: SQUAT_ID,
        name: 'Back squat',
        mediaAssetIds: [SQUAT_DEMO_ID],
        instructions: 'Bar on your upper back.\nSit down between your heels.',
      },
      {
        programExerciseId: '00000000-0000-4000-8000-00000000ab11',
        workingSetCount: 3,
        warmUpSetCount: 1,
        repetitionsLow: 5,
        repetitionsHigh: 5,
        restSeconds: 180,
        couldLiftAbout: 7,
        ...guide,
      },
    );
  const row = (guide: Partial<HouseSessionExerciseView['guide']> = {}) =>
    sessionMove(
      { exerciseId: ROW_ID, name: 'Barbell row', mediaAssetIds: [], instructions: null },
      {
        programExerciseId: '00000000-0000-4000-8000-00000000ab12',
        workingSetCount: 2,
        repetitionsLow: 8,
        repetitionsHigh: 12,
        restSeconds: 120,
        couldLiftAbout: 14,
        ...guide,
      },
    );
  return [
    {
      sessionId: '00000000-0000-4000-8000-000000005001',
      name: 'Day A',
      note: null,
      dayOffset: 0,
      exercises: [squat(), row()],
    },
    {
      sessionId: '00000000-0000-4000-8000-000000005002',
      name: 'Day B',
      note: 'Same lifts, a touch heavier than Day A.',
      dayOffset: 3,
      exercises: [squat({ couldLiftAbout: 10 }), row({ couldLiftAbout: 10 })],
    },
  ];
}

/**
 * Strength Base 1's page on Free, read on the house's day: the shelf's item, a week that starts on Monday, week 1 in
 * full, the later weeks the same lifts a little heavier, and Day A's try not taken.
 */
export function houseProgramPageView(
  overrides: Partial<HouseProgramPageView> = {},
): HouseProgramPageView {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    today: HOUSE_TODAY,
    weekStartsOn: 'Monday',
    pass: null,
    running: null,
    finished: null,
    startDaysOfferId: null,
    program: houseProgram(),
    weekOne: pageWeekOne(),
    laterWeeks: 'SameLiftsHeavier',
    guideRule: 'SessionGuide',
    guideVersion: 1,
    tryDay: {
      sessionId: '00000000-0000-4000-8000-000000005001',
      name: 'Day A',
      triedOn: null,
      workout: null,
    },
    ...overrides,
  };
}
