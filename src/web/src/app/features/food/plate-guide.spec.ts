import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClientSelfProfile, TraineeGoal } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { settle } from '../../../testing/dom';
import { fakeFasting } from '../../../testing/fasting';
import { PlateGuide } from './plate-guide';
import { CEDAR_GUIDE_URL, cedarLead, HOTEIT_URL, plateGoalLines } from './plate-guide.models';

const LOSING = 'Losing fat? Start each meal with the vegetables and the protein.';
const BUILDING = 'Building muscle? Have a palm or two of protein at every meal.';
const STRENGTH = 'Keep your strength this month';

@Component({
  imports: [PlateGuide],
  template: `<app-plate-guide today="2026-12-03" [numbers]="numbers()" />`,
})
class Host {
  readonly numbers = signal(true);
}

async function render(options: { goal?: TraineeGoal | null; fasting?: boolean } = {}) {
  const profile = {
    selfDirected: true,
    houseTier: 'ProPlus',
    answers: { goal: options.goal ?? null },
  } as unknown as ClientSelfProfile;
  const fasting = fakeFasting(options.fasting ? '2027-02-10' : null);
  await TestBed.configureTestingModule({
    imports: [Host],
    providers: [
      fasting.provider,
      { provide: ClientSelfStore, useValue: { profile: signal(profile) } },
      { provide: AuthStore, useValue: { user: signal({ id: 'account-sami' }) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const text = () => (host.textContent ?? '').replace(/\s+/g, ' ').replaceAll('\u00a0', ' ');
  const goalLines = () =>
    [...host.querySelectorAll('[data-goal-line]')].map((line) => line.textContent?.trim());
  return { fixture, host, text, goalLines, fasting: fasting.fake };
}

/** The trainee fix plan's CX17c: the plate guide's own words, drawings and sources. */
describe('the plate guide', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  it('draws “Your plate.” with the hand line, a plate hidden from screen readers and its parts as real text', async () => {
    const { host, text } = await render();
    expect(host.querySelector('#plate-heading')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Your plate.',
    );
    expect(text()).toContain('Use your hand to size a meal: it’s always with you.');
    expect(text()).not.toContain('No counting');
    const plate = host.querySelector('[data-plate]')!;
    expect(plate.getAttribute('aria-hidden')).toBe('true');
    expect(
      [...host.querySelectorAll('svg')].every((svg) => svg.getAttribute('aria-hidden') === 'true'),
    ).toBe(true);
    expect(
      [...host.querySelectorAll('[data-plate-labels] li')].map((label) =>
        label.textContent?.trim(),
      ),
    ).toEqual([
      'Vegetables · half',
      'Protein · a quarter',
      'Rice, bread or potato · a quarter',
      'Oil, nuts or cheese · a little',
    ]);
    expect(host.querySelector('[data-plate-how]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Fill half your plate with vegetables, a quarter with protein (a palm or two), a quarter with rice, bread or potato (a cupped hand or two), and add a little oil, nuts or cheese (a thumb or two). Eat until you’re comfortably full. Don’t skip meals.',
    );
  });

  it('draws in the page’s tokens, never a colour of its own', async () => {
    const { host } = await render();
    const drawn = [...host.querySelectorAll('svg *')];
    expect(drawn.length).toBeGreaterThan(10);
    for (const part of drawn) {
      expect(part.getAttribute('fill')).toBeNull();
      expect(part.getAttribute('stroke')).toBeNull();
      expect(part.getAttribute('style')).toBeNull();
    }
  });

  it('gives both goal lines, losing fat first, and the reader’s own goal first', async () => {
    expect((await render()).goalLines()).toEqual([LOSING, BUILDING]);
    TestBed.resetTestingModule();
    expect((await render({ goal: 'BuildMuscle' })).goalLines()).toEqual([BUILDING, LOSING]);
    TestBed.resetTestingModule();
    expect((await render({ goal: 'LoseFat' })).goalLines()).toEqual([LOSING, BUILDING]);
    TestBed.resetTestingModule();
    expect((await render({ goal: 'GetStronger' })).goalLines()).toEqual([LOSING, BUILDING]);
  });

  it('says “Keep your strength this month” once while fasting, and no “Losing fat?”', async () => {
    const { goalLines, text } = await render({ goal: 'LoseFat', fasting: true });
    expect(goalLines()).toEqual([STRENGTH]);
    expect(text()).not.toMatch(/Losing fat\?|Building muscle\?/i);
    // The pregnancy line keeps its words.
    expect(text()).toContain(
      'Pregnant or breastfeeding? Don’t aim to lose fat now; ask your doctor.',
    );
  });

  it('holds the palms for the house’s day', async () => {
    const { host } = await render();
    expect(host.querySelectorAll('app-protein-palms [data-palm]')).toHaveLength(4);
  });

  it('lists the ten dishes with their numbers while numbers show, the note, and the paper linked', async () => {
    const { host, text } = await render();
    const dishes = host.querySelectorAll('[data-dish]');
    expect(dishes).toHaveLength(10);
    expect(
      [...dishes[0].querySelectorAll('p')].map((line) =>
        line.textContent?.replaceAll('\u00a0', ' ').trim(),
      ),
    ).toEqual([
      'Moujadara',
      'A serving: 1/2 cup (100 g)',
      '113 kcal · protein 5.4 g · carbs 21.8 g · fat 0.5 g',
    ]);
    expect(text()).toContain(
      'Typical numbers for one serving, from dishes made in a Beirut kitchen and analysed in a laboratory. Home cooking varies.',
    );
    const source = host.querySelector<HTMLAnchorElement>('[data-dishes-source]')!;
    expect(source.textContent?.trim()).toBe(
      'From Hoteit M et al., F1000Research 2021, 10:12 (CC BY 4.0)',
    );
    expect(source.getAttribute('href')).toBe(HOTEIT_URL);
    expect(source.target).toBe('_blank');
    expect(source.rel).toBe('noopener noreferrer');
  });

  it('shows no number while Food’s numbers are off: the servings and the guide stay, under the adult’s lead', async () => {
    const { host, text, fixture } = await render();
    fixture.componentInstance.numbers.set(false);
    await settle(fixture);
    expect(host.querySelectorAll('[data-dish]')).toHaveLength(10);
    expect(host.querySelector('[data-dish-numbers]')).toBeNull();
    expect(host.querySelector('[data-dishes-note]')).toBeNull();
    expect(text()).not.toMatch(/kcal|calorie/i);
    expect(text()).toContain('A serving: 1/2 cup (100 g)');
    expect(host.querySelector('[data-cedar-lead]')?.textContent?.trim()).toBe(
      'For an adult’s day, Lebanon’s Cedar Food Guide suggests:',
    );
    expect(host.querySelectorAll('[data-cedar-lines] li')).toHaveLength(7);
    expect(host.querySelector('[data-dishes-source]')).not.toBeNull();
  });

  it('gives the Cedar guide’s lines as the source says them, credited, with Read the guide outside the app', async () => {
    const { host } = await render();
    expect(host.querySelector('#cedar-heading')?.textContent?.trim()).toBe('Lebanon’s food guide');
    expect(host.querySelector('[data-cedar-lead]')?.textContent?.trim()).toBe(
      'For a 2,000-calorie day, Lebanon’s Cedar Food Guide suggests:',
    );
    expect(
      [...host.querySelectorAll('[data-cedar-lines] li')].map((line) => line.textContent?.trim()),
    ).toEqual([
      'Low-fat milk and dairy: 3 servings',
      'Lean meats, eggs, legumes and unsalted nuts and seeds: 5 to 6.5 servings',
      'Fruit: 2 servings',
      'Vegetables: 2 to 3 servings',
      'Cereals: at least 6 servings, at least half of them whole grain',
      'Solid fats, oils, sugar and salt: limit them',
      'Safe water: around 8 to 12 cups a day',
    ]);
    const cedar = host.querySelector('[data-cedar]')!;
    expect(cedar.textContent?.replace(/\s+/g, ' ')).toContain(
      'From the Lebanese Cedar Food Guide (2013), adopted by the Ministry of Public Health. Read the guide',
    );
    const link = host.querySelector<HTMLAnchorElement>('[data-cedar-source]')!;
    expect(link.textContent?.trim()).toBe('Read the guide');
    expect(link.getAttribute('href')).toBe(CEDAR_GUIDE_URL);
    expect(link.target).toBe('_blank');
  });

  it('ends with the pregnancy and diabetes lines', async () => {
    const { host } = await render();
    expect(
      [...host.querySelectorAll('[data-plate-cautions] p')].map((line) => line.textContent?.trim()),
    ).toEqual([
      'Pregnant or breastfeeding? Don’t aim to lose fat now; ask your doctor.',
      'Have diabetes? Ask your doctor or dietitian how this plate fits your treatment.',
    ]);
  });

  it('names no coach and shows no face', async () => {
    const { host, text } = await render({ goal: 'BuildMuscle' });
    expect(text()).not.toMatch(/coach|Rami/i);
    expect(host.querySelector('img')).toBeNull();
  });
});

/** The trainee fix plan's CX38b: the plate at iftar and suhoor while “I’m fasting” is on (Q14 (a), L141). */
describe('the plate guide while fasting', () => {
  const SOURCES =
    'Sources: Aspetar’s Ramadan guidelines (opens in a new tab) · The British Dietetic Association (opens in a new tab)';
  const part = (host: HTMLElement) => host.querySelector('[data-plate-fasting]');
  const words = (element: Element | null) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').replaceAll('\u00a0', ' ').trim();

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  it('heads a part “While you fast” above the plate, with its three lines and no number', async () => {
    const { host } = await render({ goal: 'LoseFat', fasting: true });
    const fasting = part(host)!;
    expect(fasting).not.toBeNull();
    expect(fasting.getAttribute('aria-labelledby')).toBe('plate-fasting-heading');
    expect(words(fasting.querySelector('#plate-fasting-heading'))).toBe('While you fast');
    expect(
      [...fasting.querySelectorAll('[data-plate-fasting-lines] li')].map((line) => words(line)),
    ).toEqual([
      'Iftar: break your fast, then fill your plate as usual.',
      'Suhoor: the same plate, with protein. Try not to miss it.',
      'Drink water through the evening, between iftar and suhoor.',
    ]);
    expect(words(fasting)).not.toMatch(/\d/);
    // Above the plate: the part comes before “Your plate.” in the page's order.
    const plate = host.querySelector('[data-plate-guide]')!;
    expect(fasting.compareDocumentPosition(plate) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('links Aspetar’s guidelines and the BDA as CX38a’s switch does, outside the app', async () => {
    const { host } = await render({ fasting: true });
    const sources = host.querySelector('[data-plate-fasting-sources]')!;
    expect(words(sources)).toBe(SOURCES);
    const links = [...sources.querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://pubmed.ncbi.nlm.nih.gov/37682254/',
      'https://www.bda.uk.com/resource/sport-and-exercise-during-ramadan.html',
    ]);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it('keeps the plate, its hand ranges, the palms and the ten dishes as they are', async () => {
    const off = await render();
    const before = {
      labels: off.host.querySelectorAll('[data-plate-labels] li').length,
      how: words(off.host.querySelector('[data-plate-how]')),
      palms: off.host.querySelectorAll('app-protein-palms [data-palm]').length,
      dishes: [...off.host.querySelectorAll('[data-dish]')].map((dish) => words(dish)),
    };
    TestBed.resetTestingModule();
    const on = await render({ fasting: true });
    expect(on.host.querySelectorAll('[data-plate-labels] li')).toHaveLength(before.labels);
    expect(words(on.host.querySelector('[data-plate-how]'))).toBe(before.how);
    expect(on.host.querySelectorAll('app-protein-palms [data-palm]')).toHaveLength(before.palms);
    expect([...on.host.querySelectorAll('[data-dish]')].map((dish) => words(dish))).toEqual(
      before.dishes,
    );
    expect(before.dishes).toHaveLength(10);
  });

  it('gives the goal’s lines way to “Keep your strength this month”, and keeps the pregnancy line (L141)', async () => {
    for (const goal of ['LoseFat', 'BuildMuscle', null] as const) {
      const { goalLines, text } = await render({ goal, fasting: true });
      expect(goalLines()).toEqual([STRENGTH]);
      expect(text()).not.toMatch(/Losing fat|Building muscle/i);
      expect(text()).toContain(
        'Pregnant or breastfeeding? Don’t aim to lose fat now; ask your doctor.',
      );
      TestBed.resetTestingModule();
    }
  });

  it('shows nothing of it while the switch is off, and follows the switch at once', async () => {
    const { fixture, host, fasting, goalLines } = await render({ goal: 'BuildMuscle' });
    expect(part(host)).toBeNull();
    expect((host.textContent ?? '').toLowerCase()).not.toMatch(/iftar|suhoor/);
    await fasting.turnOn('2027-02-10');
    await settle(fixture);
    expect(part(host)).not.toBeNull();
    expect(goalLines()).toEqual([STRENGTH]);
    fasting.turnOff();
    await settle(fixture);
    expect(part(host)).toBeNull();
    expect(goalLines()).toEqual([BUILDING, LOSING]);
  });

  it('stays the same with Food’s numbers off: it holds none', async () => {
    const { fixture, host } = await render({ fasting: true });
    const shown = words(part(host));
    (fixture.componentInstance as Host).numbers.set(false);
    await settle(fixture);
    expect(words(part(host))).toBe(shown);
  });

  it('names no coach', async () => {
    const { host } = await render({ fasting: true });
    expect(words(part(host))).not.toMatch(/coach/i);
  });
});

describe('the plate guide’s words', () => {
  it('orders the goal’s lines by the reader’s goal, and gives one line while fasting', () => {
    expect(plateGoalLines(null, false)).toEqual([LOSING, BUILDING]);
    expect(plateGoalLines('BuildMuscle', false)).toEqual([BUILDING, LOSING]);
    expect(plateGoalLines('FeelFitter', false)).toEqual([LOSING, BUILDING]);
    expect(plateGoalLines('BuildMuscle', true)).toEqual([STRENGTH]);
    expect(plateGoalLines(null, true)).toEqual([STRENGTH]);
  });

  it('leads the Cedar guide with its calories only while numbers show', () => {
    expect(cedarLead(true)).toBe('For a 2,000-calorie day, Lebanon’s Cedar Food Guide suggests:');
    expect(cedarLead(false)).toBe('For an adult’s day, Lebanon’s Cedar Food Guide suggests:');
  });
});
