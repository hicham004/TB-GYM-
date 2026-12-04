import type {
  TraineeCohortCountView,
  TraineeFirstWeeksView,
  TraineeFirstWeekView,
} from '../app/core/api/generated';

/**
 * The house's first weeks (CX23b) on Friday 4 December 2026, house time: twelve house weeks from Monday,
 * newest first. This week six joined and two trained so far; the week before, one to four did (fewer than
 * five); eight in the week of 16 November, its first week closed and the rest still counting (the
 * server's rule: a count is "so far" through its last day for the week's last joiner); nobody in the rest. A week of
 * none or of fewer than five carries no count, as the server sends it.
 */
export function cohortCount(count: number, soFar = false): TraineeCohortCountView {
  return { count, soFar };
}

export function countedWeek(
  startsOn: string,
  endsOnExclusive: string,
  joined: number,
  counts: Partial<
    Pick<
      TraineeFirstWeekView,
      'trainedWeekOne' | 'twoDaysWeekOne' | 'trainedWeekTwo' | 'everyWeekOfFour' | 'asked' | 'paid'
    >
  > = {},
): TraineeFirstWeekView {
  return {
    startsOn,
    endsOnExclusive,
    joined,
    fewerThanFive: false,
    trainedWeekOne: cohortCount(0, true),
    twoDaysWeekOne: cohortCount(0, true),
    trainedWeekTwo: cohortCount(0, true),
    everyWeekOfFour: cohortCount(0, true),
    asked: cohortCount(0, true),
    paid: cohortCount(0, true),
    ...counts,
  };
}

export function fewerWeek(startsOn: string, endsOnExclusive: string): TraineeFirstWeekView {
  return { startsOn, endsOnExclusive, joined: null, fewerThanFive: true };
}

export function quietWeek(startsOn: string, endsOnExclusive: string): TraineeFirstWeekView {
  return { startsOn, endsOnExclusive, joined: 0, fewerThanFive: false };
}

/** The twelve house weeks ending this one, Monday to Monday, newest first, each with nobody. */
export function twelveQuietWeeks(): TraineeFirstWeekView[] {
  const weeks: TraineeFirstWeekView[] = [];
  const start = Date.UTC(2026, 10, 30);
  for (let index = 0; index < 12; index++) {
    const from = new Date(start - index * 7 * 86_400_000).toISOString().slice(0, 10);
    const to = new Date(start - (index - 1) * 7 * 86_400_000).toISOString().slice(0, 10);
    weeks.push(quietWeek(from, to));
  }
  return weeks;
}

export function firstWeeksView(
  overrides: Partial<TraineeFirstWeeksView> = {},
): TraineeFirstWeeksView {
  const weeks = twelveQuietWeeks();
  weeks[0] = countedWeek('2026-11-30', '2026-12-07', 6, {
    trainedWeekOne: cohortCount(2, true),
  });
  weeks[1] = fewerWeek('2026-11-23', '2026-11-30');
  weeks[2] = countedWeek('2026-11-16', '2026-11-23', 8, {
    trainedWeekOne: cohortCount(5),
    twoDaysWeekOne: cohortCount(3),
    trainedWeekTwo: cohortCount(4, true),
    everyWeekOfFour: cohortCount(2, true),
    asked: cohortCount(1, true),
    paid: cohortCount(1, true),
  });
  return { rule: 'TraineeCohorts', version: 1, today: '2026-12-04', weeks, ...overrides };
}

/** Nobody in twelve weeks: the page's empty state. */
export function emptyFirstWeeksView(): TraineeFirstWeeksView {
  return { rule: 'TraineeCohorts', version: 1, today: '2026-12-04', weeks: twelveQuietWeeks() };
}
