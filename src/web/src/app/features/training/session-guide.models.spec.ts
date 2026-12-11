import { describe, expect, it } from 'vitest';
import {
  coachSourceView,
  gobletGuideView,
  guideSetView,
  rowGuideView,
} from '../../../testing/own-workout-fixtures';
import {
  coachWorkoutEyebrow,
  couldLiftWords,
  guideSetsCount,
  guideSetWords,
  guideWeightWords,
  repsText,
  restWords,
  setsExplained,
} from './session-guide.models';

/** A coach's workout's guide in words (`SessionGuide` v1; the trainee fix plan's CX11b1 and CX11b2). */
describe('a coach’s workout’s guide in words (CX11b2)', () => {
  it('counts a move’s sets as its guide does, warm-ups after the working sets', () => {
    expect(guideSetsCount(gobletGuideView())).toBe('2 × 10–12 + 1 warm-up set');
    expect(guideSetsCount(rowGuideView())).toBe('2 × 8');
    expect(guideSetsCount(gobletGuideView({ warmUpSetCount: 2 }))).toBe(
      '2 × 10–12 + 2 warm-up sets',
    );
    expect(guideSetsCount(gobletGuideView({ repetitionsLow: null, repetitionsHigh: null }))).toBe(
      '2 sets + 1 warm-up set',
    );
    expect(
      guideSetsCount(
        gobletGuideView({
          workingSetCount: 1,
          warmUpSetCount: 0,
          repetitionsLow: null,
          repetitionsHigh: null,
        }),
      ),
    ).toBe('1 set');
    expect(guideSetsCount(gobletGuideView({ workingSetCount: 0, warmUpSetCount: 1 }))).toBe(
      '1 warm-up set',
    );
    expect(guideSetsCount(gobletGuideView({ workingSetCount: 0, warmUpSetCount: 0 }))).toBeNull();
  });

  it('says a working set’s line in a program’s Target order, its effort in TB Gym’s own words', () => {
    expect(guideSetWords(guideSetView(), 'en-GB')).toBe(
      '10–12 reps · about 2 reps left · rest 1:30',
    );
    expect(guideSetWords(gobletGuideView().sets[0], 'en-GB')).toBe('warm-up · 10 reps · rest 1:00');
    // A typed weight shows as words, and tempo as a program's set says it.
    expect(guideSetWords(rowGuideView().sets[0], 'en-GB')).toBe(
      '8 reps · 12 kg · rest 1:00 · tempo 3-1-1',
    );
    expect(
      guideSetWords(guideSetView({ repetitionsMinimum: 1, repetitionsMaximum: 1 }), 'en-GB'),
    ).toBe('1 rep · about 2 reps left · rest 1:30');
    expect(guideSetWords(guideSetView({ repsLeft: 1 }), 'en-GB')).toBe(
      '10–12 reps · about 1 rep left · rest 1:30',
    );
    expect(guideSetWords(guideSetView({ repsLeft: 1.5 }), 'en-GB')).toBe(
      '10–12 reps · about 1.5 reps left · rest 1:30',
    );
    expect(guideSetWords(guideSetView({ repsLeft: 0 }), 'en-GB')).toBe(
      '10–12 reps · no reps left · rest 1:30',
    );
    expect(
      guideSetWords(
        guideSetView({ weight: 22.5, weightUnit: 'Pound', restSeconds: null }),
        'en-GB',
      ),
    ).toBe('10–12 reps · 22.5 lb · about 2 reps left');
  });

  it('says nothing for a set its guide gives nothing for', () => {
    expect(
      guideSetWords(
        guideSetView({
          repetitionsMinimum: null,
          repetitionsMaximum: null,
          repsLeft: null,
          restSeconds: null,
          tempo: '  ',
        }),
        'en-GB',
      ),
    ).toBeNull();
  });

  it('names the program and week over a coach’s workout, and a try as one', () => {
    expect(coachWorkoutEyebrow(coachSourceView())).toBe('Full Body Starter · Week 1');
    expect(coachWorkoutEyebrow(coachSourceView({ weekNumber: '2' }))).toBe(
      'Full Body Starter · Week 2',
    );
    expect(
      coachWorkoutEyebrow(coachSourceView({ kind: 'Try', programName: 'Strength Base 1' })),
    ).toBe('Strength Base 1 · Week 1 · Try');
  });

  it('keeps the small words the page before a session shares', () => {
    expect(couldLiftWords(14)).toBe('Pick a weight you could lift about 14 times.');
    expect(restWords(90)).toBe('rest 1:30');
    expect(guideWeightWords(20, 'Kilogram', 'en-GB')).toBe('20 kg');
    expect(guideWeightWords(20, null, 'en-GB')).toBe('20');
    expect(repsText(8, 12)).toBe('8–12');
    expect(repsText(null, null)).toBeNull();
  });
});

/** A move's sets explained once on a program's page (CX20b7, the lead's call L224). */
describe('a move’s sets explained (CX20b7)', () => {
  const sets = (working: number, low: number | null, high: number | null, warmUps = 0) =>
    setsExplained(
      gobletGuideView({
        workingSetCount: working,
        warmUpSetCount: warmUps,
        repetitionsLow: low,
        repetitionsHigh: high,
      }),
    );

  it('says one, two, three and more sets in their own words', () => {
    expect(sets(1, 10, 10)).toBe('1 × 10: lift it 10 times.');
    expect(sets(2, 10, 10)).toBe('2 × 10: lift it 10 times, rest, then 10 more.');
    expect(sets(3, 5, 5)).toBe('3 × 5: lift it 5 times, rest, then do that twice more.');
    expect(sets(4, 5, 5)).toBe('4 × 5: lift it 5 times, rest, then do that 3 more times.');
    expect(sets(5, 5, 5)).toBe('5 × 5: lift it 5 times, rest, then do that 4 more times.');
  });

  it('reads a range as “8 to 10”, and one rep as once', () => {
    expect(sets(3, 8, 10)).toBe('3 × 8–10: lift it 8 to 10 times, rest, then do that twice more.');
    expect(sets(2, 8, 10)).toBe('2 × 8–10: lift it 8 to 10 times, rest, then 8 to 10 more.');
    expect(sets(1, 1, 1)).toBe('1 × 1: lift it once.');
    expect(sets(2, 1, 1)).toBe('2 × 1: lift it once, rest, then once more.');
    expect(sets(3, null, 6)).toBe('3 × 6: lift it 6 times, rest, then do that twice more.');
  });

  it('counts working sets alone, and says nothing with no reps or no working set', () => {
    expect(sets(3, 5, 5, 2)).toBe('3 × 5: lift it 5 times, rest, then do that twice more.');
    expect(sets(3, null, null)).toBeNull();
    expect(sets(0, 5, 5, 1)).toBeNull();
  });
});
