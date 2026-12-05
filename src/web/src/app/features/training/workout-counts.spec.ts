import { countLines, movesWords, setsWords, startingLineHeading } from './workout-counts';

describe('workout counts (CX14d)', () => {
  it('says moves and sets with their plurals', () => {
    expect(movesWords(1)).toBe('1 move');
    expect(movesWords(4)).toBe('4 moves');
    expect(movesWords(0)).toBe('0 moves');
    expect(setsWords(1)).toBe('1 set');
    expect(setsWords(8)).toBe('8 sets');
  });

  it('counts an exercise once whatever its units, and every set of every line', () => {
    expect(
      countLines([
        { exerciseId: 'squat', setCount: 3 },
        { exerciseId: 'squat', setCount: '2' },
        { exerciseId: 'row', setCount: 3 },
      ]),
    ).toEqual({ moves: 2, sets: 8 });
    expect(countLines([])).toEqual({ moves: 0, sets: 0 });
  });

  it('heads the starting line with its counts', () => {
    expect(startingLineHeading({ moves: 4, sets: 8 })).toBe('Your starting line: 4 moves, 8 sets.');
    expect(startingLineHeading({ moves: 1, sets: 1 })).toBe('Your starting line: 1 move, 1 set.');
  });
});
