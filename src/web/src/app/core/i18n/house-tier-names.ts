/**
 * The house's plans by name, the owner's Q3 of 2 December 2026: Free · Pro · Max, with one line each. The code keeps
 * `ProPlus` as Pro's name. Every screen that names a plan's tier takes the word from here (trainee fix plan, CX02b
 * and the rows after it). Words only, no imports, so the lazy screens that use it share it without the first
 * download; the type below matches both the house's `HouseTier` and a trainee's `TraineeTier`. Each message has a
 * meaning, so "Free" the plan never shares a translation with "Free" the price.
 */
export type HouseTierKey = 'Free' | 'ProPlus' | 'Max';

/** The plan's name: "Free", "Pro" or "Max". */
export function houseTierName(tier: HouseTierKey): string {
  switch (tier) {
    case 'Free':
      return $localize`:house tier name|The house's free plan, its name:Free`;
    case 'ProPlus':
      return $localize`:house tier name|The house's plan with TB Gym's programs, its name:Pro`;
    case 'Max':
      return $localize`:house tier name|The house's plan coached by TB Gym, its name:Max`;
  }
}

/** The plan's line under its name: what it is, in a few words. */
export function houseTierLine(tier: HouseTierKey): string {
  switch (tier) {
    case 'Free':
      return $localize`:house tier line|The house's free plan, its line under the name:training with TB Gym`;
    case 'ProPlus':
      return $localize`:house tier line|The house's Pro plan, its line under the name:TB Gym’s programs and meal plans`;
    case 'Max':
      return $localize`:house tier line|The house's Max plan, its line under the name:coached by TB Gym`;
  }
}
