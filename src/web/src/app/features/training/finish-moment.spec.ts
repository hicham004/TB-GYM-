import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutFinishSummaryView, WorkoutStartingLineView } from '../../core/api/generated';
import type { Motion } from '../../core/motion/motion';
import {
  FINISH_MOMENT,
  finishLine,
  finishNext,
  finishRecordLines,
  finishSetsFigure,
  finishStartingHeading,
  finishStartingLines,
  finishTimeWords,
  movesLogged,
  planFinishCounts,
  playFinishMoment,
  type FinishFormats,
} from './finish-moment';

const formats: FinishFormats = {
  time: (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
  volume: (value) => value.toLocaleString('en-US', { maximumFractionDigits: 1 }),
};

function summary(overrides: Partial<WorkoutFinishSummaryView> = {}): WorkoutFinishSummaryView {
  return {
    durationSeconds: '3000',
    completedSetCount: 11,
    totalSetCount: '12',
    volume: [{ unit: 'Kilogram', loadTimesRepetitions: '2187.5' }],
    personalRecords: [
      {
        setPerformanceId: 's1',
        exerciseName: 'Back squat',
        kind: 'StrongestSet',
        load: 52.5,
        unit: 'Kilogram',
        repetitions: 5,
      },
      {
        setPerformanceId: 's3',
        exerciseName: 'Pull-up',
        kind: 'MostReps',
        load: null,
        unit: null,
        repetitions: 12,
      },
    ],
    ...overrides,
  } as unknown as WorkoutFinishSummaryView;
}

describe('finishRecordLines (T12b item 2)', () => {
  it('lists one line a kind an exercise, the best set of it, and counts those lines', () => {
    const records = summary({
      personalRecords: [
        // The owner example after 100 kg × 10: 110 × 15 is a PR, then 120 × 5 the heaviest weight.
        { setPerformanceId: 'a', kind: 'StrongestSet', load: 100, repetitions: 11 },
        { setPerformanceId: 'b', kind: 'StrongestSet', load: 110, repetitions: 15 },
        { setPerformanceId: 'c', kind: 'HeaviestWeight', load: 120, repetitions: 5 },
      ].map((record) => ({ ...record, exerciseName: 'Back squat', unit: 'Kilogram' })),
    } as unknown as Partial<WorkoutFinishSummaryView>);
    const lines = finishRecordLines(records, 'en-US');
    expect(lines.map((line) => [line.mark, line.spoken, line.exercise, line.figures])).toEqual([
      ['PR', 'Personal record', 'Back squat', '110 kg × 15'],
      ['Heaviest weight', 'Heaviest weight', 'Back squat', '120 kg × 5'],
    ]);
    expect(lines.map((line) => line.record.setPerformanceId)).toEqual(['b', 'c']);
    expect(planFinishCounts(records, formats).find((count) => count.stat === 'records')?.to).toBe(
      2,
    );
  });

  it('says most reps as a count, never as a weight', () => {
    const [line] = finishRecordLines(summary(), 'en-US').slice(1);
    expect([line.mark, line.figures]).toEqual(['Most reps', '12']);
  });
});

/** A line a workout started, as the server sends it: kilograms unless said otherwise. */
function line(
  exerciseName: string,
  setCount: number | string,
  repetitions: number | string,
  load: number | string | null,
  unit: WorkoutStartingLineView['unit'] = load === null ? null : 'Kilogram',
): WorkoutStartingLineView {
  return { exerciseId: `id-${exerciseName}`, exerciseName, unit, setCount, repetitions, load };
}

describe('finishStartingLines (trainee fix plan CX04)', () => {
  it('says each line a first workout started: its sets, and its best set to beat next time', () => {
    const lines = finishStartingLines(
      summary({
        startingLines: [
          line('Back squat', 3, 8, 60),
          line('Bench press', 1, 8, '60'),
          line('Back squat', '2', 5, 135, 'Pound'),
          line('Pull-up', 2, 12, null),
          line('Plank', 1, 12, null),
          line('Dip', 3, 1, null),
          line('Deadlift', 1, 1, 102.5),
        ],
      }),
      'en-US',
    );
    expect(lines.map((item) => [item.exercise, item.figures])).toEqual([
      ['Back squat', '3 sets · best 60 kg × 8'],
      ['Bench press', '1 set · 60 kg × 8'],
      ['Back squat', '2 sets · best 135 lb × 5'],
      ['Pull-up', '2 sets · best 12 reps'],
      ['Plank', '1 set · 12 reps'],
      ['Dip', '3 sets · best 1 rep'],
      ['Deadlift', '1 set · 102.5 kg × 1'],
    ]);
    // One lift in kilograms and in pounds is two rows, each keyed by its unit.
    expect(new Set(lines.map((item) => item.key)).size).toBe(lines.length);
  });

  it('says nothing when every line was logged before, and reads a summary sent without them', () => {
    expect(finishStartingLines(summary({ startingLines: [] }), 'en-US')).toEqual([]);
    expect(finishStartingLines(summary(), 'en-US')).toEqual([]);
  });

  it('plans a records count of 0 with no record, which no tile takes: a first workout is a starting line', () => {
    const first = summary({ personalRecords: [], startingLines: [line('Back squat', 3, 8, 60)] });
    expect(finishRecordLines(first, 'en-US')).toEqual([]);
    expect(planFinishCounts(first, formats).find((count) => count.stat === 'records')?.to).toBe(0);
  });
});

describe('planFinishCounts', () => {
  it('reads the four numbers from the summary, number or string, and draws the way to each', () => {
    const counts = planFinishCounts(summary(), formats);
    expect(counts.map((count) => [count.stat, count.to, count.duration])).toEqual([
      ['time', 3000, 900],
      ['sets', 11, 900],
      ['records', 2, 900],
      ['volume', 2187.5, 1300],
    ]);
    const [time, sets, records, volume] = counts;
    expect(time.format(1234.4)).toBe('20:34');
    expect(sets.format(5.4)).toBe('5 / 12');
    expect(records.format(0.6)).toBe('1');
    expect(volume.format(1234.56)).toBe('1,234.6');
  });

  it('counts one volume per unit, and none without one', () => {
    expect(planFinishCounts(summary({ volume: [] }), formats).map((count) => count.stat)).toEqual([
      'time',
      'sets',
      'records',
    ]);
    const two = planFinishCounts(
      summary({
        volume: [
          { unit: 'Kilogram', loadTimesRepetitions: 100 },
          { unit: 'Pound', loadTimesRepetitions: 220 },
        ],
      }),
      formats,
    );
    expect(two.filter((count) => count.stat === 'volume').map((count) => count.to)).toEqual([
      100, 220,
    ]);
  });

  /** Trainee fix plan T5a: every set of a workout of one's own was the person's own, so no "of". */
  it('counts a workout of one’s own sets as one number, a program’s as n / m (T5a)', () => {
    const sets = (own?: boolean) =>
      planFinishCounts(summary(), formats, own).find((count) => count.stat === 'sets')!;
    expect(sets(true).format(5.4)).toBe('5');
    expect(sets(true).format(11)).toBe('11');
    expect(sets(true).to).toBe(11);
    expect(sets(false).format(5.4)).toBe('5 / 12');
    expect(sets().format(5.4)).toBe('5 / 12');
  });
});

describe('finishSetsFigure (T5a)', () => {
  it('writes the sets logged as "3" after one’s own workout and "3 / 3" after a program’s', () => {
    expect(finishSetsFigure(3, 3, true)).toBe('3');
    expect(finishSetsFigure(0, 1, true)).toBe('0');
    expect(finishSetsFigure(3, 3, false)).toBe('3 / 3');
    expect(finishSetsFigure(0, 1, false)).toBe('0 / 1');
  });
});

describe('the finish in TB Gym’s own space (trainee fix plan CX14d)', () => {
  it('writes the time in whole minutes, under a minute and past an hour', () => {
    expect(finishTimeWords(0)).toBe('under a minute');
    expect(finishTimeWords('59')).toBe('under a minute');
    expect(finishTimeWords(60)).toBe('1 min');
    expect(finishTimeWords(119)).toBe('1 min');
    expect(finishTimeWords(2040)).toBe('34 min');
    expect(finishTimeWords(3599)).toBe('59 min');
    expect(finishTimeWords(3600)).toBe('1 h');
    expect(finishTimeWords('4320')).toBe('1 h 12 min');
    expect(finishTimeWords(7260)).toBe('2 h 1 min');
  });

  it('makes the tiles one line, the sets and moves with their plurals, with no volume', () => {
    expect(finishLine(summary({ durationSeconds: 2050, completedSetCount: '8' }), 4)).toBe(
      '34 min · 8 sets · 4 moves',
    );
    expect(finishLine(summary({ durationSeconds: 30, completedSetCount: 1 }), 1)).toBe(
      'under a minute · 1 set · 1 move',
    );
    expect(finishLine(summary({ durationSeconds: 4330 }), 6)).toBe(
      '1 h 12 min · 11 sets · 6 moves',
    );
  });

  it('leaves the time out of a workout started on an earlier day, as built otherwise (CX47c2, L332)', () => {
    const days = summary({ durationSeconds: 134540, completedSetCount: '8' });
    expect(finishLine(days, 4, true)).toBe('8 sets · 4 moves');
    expect(finishLine(days, 4, false)).toBe('37 h 22 min · 8 sets · 4 moves');
    expect(finishLine(days, 4)).toBe('37 h 22 min · 8 sets · 4 moves');
  });

  it('counts the moves with a set logged, an exercise once however many rows it took', () => {
    const set = (isCompleted: boolean) => ({ isCompleted });
    expect(
      movesLogged([
        { actualExerciseId: 'squat', sets: [set(true), set(false)] },
        { actualExerciseId: 'squat', sets: [set(true)] },
        { actualExerciseId: 'row', sets: [set(false)] },
        { actualExerciseId: 'press', sets: [set(true)] },
      ]),
    ).toBe(2);
    expect(movesLogged([])).toBe(0);
  });

  it('heads the starting line with its moves and sets, an exercise in two units counted once', () => {
    expect(
      finishStartingHeading(
        summary({
          startingLines: [
            line('Back squat', 3, 8, 60),
            line('Back squat', '2', 5, 135, 'Pound'),
            line('Pull-up', 2, 12, null),
            line('Goblet squat', 1, 10, 14),
          ],
        }),
      ),
    ).toBe('Your starting line: 3 moves, 8 sets.');
    expect(finishStartingHeading(summary({ startingLines: [line('Plank', 1, 1, null)] }))).toBe(
      'Your starting line: 1 move, 1 set.',
    );
  });

  it('says what comes next: Today, the weekday within six days, else the date; Day B or the session', () => {
    const today = '2026-12-03';
    expect(finishNext(null, today, 'en-US')).toBeNull();
    expect(finishNext(undefined, today, 'en-US')).toBeNull();
    expect(
      finishNext({ date: '2026-12-05', name: 'Full Body Starter', letter: 'B' }, today, 'en-US'),
    ).toEqual({ day: 'Saturday', session: 'Day B' });
    expect(
      finishNext({ date: '2026-12-03', name: 'Full Body Starter', letter: 'B' }, today, 'en-US'),
    ).toEqual({ day: 'Today', session: 'Day B' });
    expect(
      finishNext({ date: '2026-12-04', name: 'Lower B', letter: null }, today, 'en-US'),
    ).toEqual({
      day: 'Friday',
      session: 'Lower B',
    });
    expect(
      finishNext({ date: '2026-12-10', name: 'Lower B', letter: null }, today, 'en-US'),
    ).toEqual({
      day: 'Thu 10 Dec',
      session: 'Lower B',
    });
  });
});

describe('playFinishMoment', () => {
  const host = document.createElement('div');
  const animate = vi.fn(() => ({ finished: Promise.resolve(), cancel: vi.fn() }));

  /**
   * The summary as the player draws it; one's own has no eyebrow, no name line and no "of" (T5a). A first workout
   * (CX04) has no records tile and no share card, and says its starting line instead.
   */
  function page(own = false, first = false): void {
    host.innerHTML = `
      <section class="finish-summary">
        ${own ? '' : '<p class="eyebrow">SESSION COMPLETE</p>'}
        <h2>Workout <em>done.</em></h2>
        ${own ? '' : '<p>Lower A</p>'}
        <div class="summary-stats">
          <div data-stat="time"><strong>50:00</strong><span>time</span></div>
          <div data-stat="sets"><strong>${own ? '11' : '11 / 12'}</strong><span>sets logged</span></div>
          ${first ? '' : '<div data-stat="records"><strong>2</strong><span>records</span></div>'}
          <div data-stat="volume"><strong>2,187.5</strong><span>kg lifted</span></div>
        </div>
        ${
          first
            ? `<h3>Your starting line</h3>
               <ul class="start-list"><li>Back squat</li><li>Pull-up</li></ul>
               <p class="start-next">Next time, these are the numbers to beat.</p>`
            : `<h3>New records</h3>
               <ul class="pr-list"><li>Back squat</li><li>Pull-up</li></ul>
               <app-share-teaser><div class="card"></div><button>Share your record</button></app-share-teaser>`
        }
        <a class="finish-home">Back to Today</a>
      </section>`;
    document.body.append(host);
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: animate,
    });
  }

  afterEach(() => {
    host.remove();
    animate.mockClear();
    delete (Element.prototype as { animate?: unknown }).animate;
    vi.useRealTimers();
  });

  const motion = (allowed: boolean) =>
    ({ allowed: vi.fn(() => allowed), countUp: vi.fn() }) as unknown as Motion & {
      countUp: ReturnType<typeof vi.fn>;
    };

  const name = (element: Element) =>
    `${element.tagName.toLowerCase()}${element.className ? `.${element.className}` : ''}`;

  it('does nothing where motion is not allowed: the template already drew the final state', () => {
    page();
    const stub = motion(false);
    playFinishMoment(host, summary(), stub, formats);
    expect(stub.allowed).toHaveBeenCalledWith(FINISH_MOMENT);
    expect(animate).not.toHaveBeenCalled();
    expect(stub.countUp).not.toHaveBeenCalled();
  });

  it('rises the panel, then its parts and each record in turn, leaving the share card its own landing', () => {
    page();
    host.scrollTop = 40;
    (host.firstElementChild as HTMLElement).scrollTop = 12;
    const stub = motion(true);
    playFinishMoment(host, summary(), stub, formats);
    expect((animate.mock.contexts as Element[]).map(name)).toEqual([
      'section.finish-summary',
      'p.eyebrow',
      'h2',
      'p',
      'div.summary-stats',
      'h3',
      'li',
      'li',
      'button',
      'a.finish-home',
    ]);
    const calls = animate.mock.calls as unknown as [Keyframe[], KeyframeAnimationOptions][];
    expect(calls[0][0][0]).toEqual({ opacity: 0, transform: 'translateY(30px)' });
    // Shown from its top first, wherever the player was scrolled.
    expect(host.scrollTop).toBe(0);
    expect(calls[0][1]).toMatchObject({ duration: 500 });
    expect(calls[1][0][0]).toEqual({ opacity: 0, transform: 'translateY(18px)' });
    expect(calls[1][1]).toMatchObject({ duration: 500, delay: 150, fill: 'backwards' });
    expect(calls.slice(1).map((call) => call[1].delay)).toEqual([
      150, 210, 270, 330, 390, 450, 510, 570, 630,
    ]);
  });

  it('counts each number up through the strong that shows it, to the server’s own figure', () => {
    page();
    const stub = motion(true);
    playFinishMoment(host, summary(), stub, formats);
    expect(
      stub.countUp.mock.calls.map((call) => [(call[0] as Element).textContent, call[1], call[3]]),
    ).toEqual([
      ['50:00', 3000, { moment: FINISH_MOMENT, duration: 900 }],
      ['11 / 12', 11, { moment: FINISH_MOMENT, duration: 900 }],
      ['2', 2, { moment: FINISH_MOMENT, duration: 900 }],
      ['2,187.5', 2187.5, { moment: FINISH_MOMENT, duration: 1300 }],
    ]);
  });

  it('counts a workout of one’s own sets up to its own figure, never putting n / m back (T5a)', () => {
    page(true);
    const stub = motion(true);
    playFinishMoment(host, summary(), stub, formats, true);

    const calls = stub.countUp.mock.calls as unknown as [
      Element,
      number,
      (value: number) => string,
      unknown,
    ][];
    const sets = calls.find(([element]) => element.closest('[data-stat="sets"]'))!;
    expect(sets[0].textContent).toBe('11');
    expect(sets[1]).toBe(11);
    // Every step of the count, and where it ends, reads one number.
    expect(sets[2](4.6)).toBe('5');
    expect(sets[2](sets[1])).toBe('11');
    // Its parts still rise in turn, with no eyebrow or name line to rise.
    expect((animate.mock.contexts as Element[]).map(name)).toEqual([
      'section.finish-summary',
      'h2',
      'div.summary-stats',
      'h3',
      'li',
      'li',
      'button',
      'a.finish-home',
    ]);
  });

  it('ends a program’s count on n / m, as before (T5a)', () => {
    page();
    const stub = motion(true);
    playFinishMoment(host, summary(), stub, formats);

    const calls = stub.countUp.mock.calls as unknown as [
      Element,
      number,
      (value: number) => string,
      unknown,
    ][];
    const sets = calls.find(([element]) => element.closest('[data-stat="sets"]'))!;
    expect(sets[2](sets[1])).toBe('11 / 12');
  });

  it('rises a first workout’s starting lines row by row, and counts the numbers it shows (CX04)', () => {
    page(false, true);
    const stub = motion(true);
    const first = summary({ personalRecords: [], startingLines: [line('Back squat', 3, 8, 60)] });
    playFinishMoment(host, first, stub, formats);
    expect((animate.mock.contexts as Element[]).map(name)).toEqual([
      'section.finish-summary',
      'p.eyebrow',
      'h2',
      'p',
      'div.summary-stats',
      'h3',
      'li',
      'li',
      'p.start-next',
      'a.finish-home',
    ]);
    // No records tile is drawn, so nothing counts to "0 records"; the others count as before.
    expect(
      stub.countUp.mock.calls.map((call) => [(call[0] as Element).textContent, call[1]]),
    ).toEqual([
      ['50:00', 3000],
      ['11 / 12', 11],
      ['2,187.5', 2187.5],
    ]);
  });

  it('rises the house’s one line with the other parts and counts nothing up (CX14d)', () => {
    page(true, true);
    host.querySelector('.summary-stats')!.replaceWith(
      Object.assign(document.createElement('p'), {
        className: 'finish-line',
        textContent: '50 min · 11 sets · 2 moves',
      }),
    );
    const stub = motion(true);
    playFinishMoment(host, summary(), stub, formats, true);
    expect((animate.mock.contexts as Element[]).map(name)).toContain('p.finish-line');
    expect(stub.countUp).not.toHaveBeenCalled();
  });

  it('holds each number at its final size while the digits run, then lets it go', () => {
    vi.useFakeTimers();
    page();
    for (const strong of host.querySelectorAll('strong')) {
      strong.getBoundingClientRect = () => ({ width: 120, height: 40 }) as DOMRect;
    }
    playFinishMoment(host, summary(), motion(true), formats);
    const time = host.querySelector<HTMLElement>('[data-stat="time"] strong')!;
    const volume = host.querySelector<HTMLElement>('[data-stat="volume"] strong')!;
    expect(time.style.minWidth).toBe('120px');
    expect(time.style.minHeight).toBe('40px');
    vi.advanceTimersByTime(1000);
    expect(time.style.minWidth).toBe('');
    expect(volume.style.minWidth).toBe('120px');
    vi.advanceTimersByTime(400);
    expect(volume.style.minWidth).toBe('');
    expect(volume.style.minHeight).toBe('');
  });
});
