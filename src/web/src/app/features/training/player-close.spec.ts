import { DefaultUrlSerializer } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { backToToday, playerCloseTarget } from './player-close';

const url = (address: string) => new DefaultUrlSerializer().parse(address);
const serialized = (link: unknown) =>
  typeof link === 'string' ? link : new DefaultUrlSerializer().serialize(link as never);

describe('playerCloseTarget (trainee fix plan T5b, E16)', () => {
  it('goes back to Training, its address kept', () => {
    const target = playerCloseTarget(url('/training/program?week=2'));
    expect(serialized(target.link)).toBe('/training/program?week=2');
    expect(target.label).toBe('Back to Training');
  });

  it('goes back to the exercise page it came from', () => {
    const target = playerCloseTarget(url('/training/pool/exercise-9'));
    expect(serialized(target.link)).toBe('/training/pool/exercise-9');
    expect(target.label).toBe('Back to the exercise');
  });

  it('goes to Today from Today, from every other page, and with nothing before it', () => {
    for (const from of [
      url('/'),
      url('/messages'),
      url('/training/pool'),
      url('/training/today?sessionId=s'),
      url('/training/programs/abc'),
      url('/sign-in'),
      null,
      undefined,
    ]) {
      expect(playerCloseTarget(from)).toEqual(backToToday());
    }
    expect(backToToday()).toEqual({ link: '/', label: 'Back to Today' });
  });
});
