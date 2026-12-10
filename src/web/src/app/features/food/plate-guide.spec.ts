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
  await TestBed.configureTestingModule({
    imports: [Host],
    providers: [
      fakeFasting(options.fasting ? '2027-02-10' : null).provider,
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
  return { fixture, host, text, goalLines };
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
