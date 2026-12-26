import { describe, expect, it } from 'vitest';

import { houseTierLine, houseTierName, type HouseTierKey } from './house-tier-names';

describe('house tier names', () => {
  const tiers: readonly HouseTierKey[] = ['Free', 'ProPlus', 'Max'];

  it('names each plan Free, Pro and Max, never Pro+', () => {
    expect(tiers.map(houseTierName)).toEqual(['Free', 'Pro', 'Max']);
    expect(tiers.map(houseTierName).join(' ')).not.toContain('+');
  });

  it("gives each plan the owner's line", () => {
    expect(tiers.map(houseTierLine)).toEqual([
      'training with TB Gym',
      'TB Gym’s programs and meal plans',
      'coached by TB Gym',
    ]);
  });
});
