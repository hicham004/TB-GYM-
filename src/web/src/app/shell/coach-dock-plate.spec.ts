import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
import { coachOwnTodayView } from '../../testing/coach-today-fixtures';
import { settle } from '../../testing/dom';
import { coachDayOf, type CoachDay } from '../core/coach-day/coach-day.models';
import type { CoachDayStatus } from '../core/coach-day/coach-day.store';
import { capitalsRun, COACH_RIM, CoachDockPlate, rimFits } from './coach-dock-plate';
import { coachPlateOf, type CoachPlateView } from './coach-plate';

const written = (value: number) => value.toLocaleString('en');
const capped = (value: number) => (value > 99 ? '99+' : written(value));
const plateOf = (status: CoachDayStatus, day: CoachDay | null) =>
  coachPlateOf(status, day, written, capped);

/** A day with `count` clients waiting, Maya's check-in first. */
function dayOf(count: number): CoachDay {
  return { ...coachDayOf(coachOwnTodayView()), needsCount: count };
}

/** UI plan R9.3a, §5 C0 "The phone": the rim's two lines fit their arcs, or neither is drawn. */
describe('the phone plate’s rim', () => {
  it('runs the capitals by the weight-600 face’s advances, a space a quarter of the size', () => {
    // N 719, E 600, E 600, D 689, a space 260, Y 632, O 712, U 690 at 8, and 2 after each of seven.
    expect(capitalsRun('Need you', 8, 2)).toBe(53.2);
    // T 580, O 712, D 689, A 672, Y 632 at 7, and 1.6 after each of four.
    expect(capitalsRun('Today', 7, 1.6)).toBe(29.4);
  });

  it('refuses what it cannot measure: an accent, another script, two spaces', () => {
    expect(capitalsRun('Été', 8, 2)).toBeNull();
    expect(capitalsRun('اليوم', 8, 2)).toBeNull();
    expect(capitalsRun('Need  you', 8, 2)).toBeNull();
    expect(capitalsRun(' Today', 8, 2)).toBeNull();
  });

  it('draws the build’s NEED YOU and TODAY, and neither where one runs past its arc', () => {
    expect(COACH_RIM).toEqual({ over: 'Need you', under: 'Today' });
    expect(rimFits(COACH_RIM.over, COACH_RIM.under)).toBe(true);
    expect(rimFits('Needs you now', 'Today')).toBe(false);
    expect(rimFits('Need you', 'Wednesday morning')).toBe(false);
    expect(rimFits('Need you', 'Aujourd’hui')).toBe(false);
  });
});

@Component({
  imports: [CoachDockPlate],
  template: `<app-coach-dock-plate
    [plate]="plate()"
    [current]="current()"
    [replaceUrl]="replaceUrl()"
  />`,
})
class Host {
  readonly plate = signal<CoachPlateView>(plateOf('idle', null));
  readonly current = signal<'page' | 'section' | null>(null);
  readonly replaceUrl = signal(false);
}

async function render() {
  await TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideRouter([{ path: '', children: [] }])],
  }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const link = () => host.querySelector<HTMLAnchorElement>('a.plate')!;
  return {
    fixture,
    host,
    link,
    group: () => host.querySelector<SVGGElement>('.round g.turn')!,
    async show(status: CoachDayStatus, day: CoachDay | null) {
      fixture.componentInstance.plate.set(plateOf(status, day));
      await settle(fixture);
    },
  };
}

describe('CoachDockPlate', () => {
  afterEach(() => {
    localStorage.removeItem('tb-motion-off');
    TestBed.resetTestingModule();
  });

  it('is one link to Today, named in full, the number on the disc with NEED YOU over it and TODAY under it', async () => {
    const { link, show } = await render();
    await show('known', dayOf(4));

    expect(link().getAttribute('href')).toBe('/');
    expect(link().getAttribute('aria-label')).toBe('Today: 4 clients need you');
    expect(link().dataset['look']).toBe('count');
    expect(link().querySelector('.round text.p-figure')?.textContent).toBe('4');
    const rim = Array.from(link().querySelectorAll('.round text.p-word')).map((word) =>
      word.textContent?.trim(),
    );
    expect(rim).toEqual(['Need you', 'Today']);
    // Each line on an arc of its own, the last letter apart, so its tracking never shifts the line.
    for (const word of link().querySelectorAll('.round text.p-word textPath')) {
      const target = word.getAttribute('href')!.slice(1);
      expect(link().querySelector(`path[id="${target}"]`)).not.toBeNull();
      expect(word.querySelector('tspan')?.textContent).toHaveLength(1);
    }
    // Flat, the same number on a small disc, and the place's label; the link's name says the rest.
    expect(link().querySelector('.flat text.f-figure')?.textContent).toBe('4');
    expect(link().querySelector('.flat .label')?.textContent?.trim()).toBe('Today');
    // No picture or label is read: the name is.
    for (const hidden of link().querySelectorAll('svg, .label')) {
      expect(hidden.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('draws the tick on the night at zero, and the bare plate with no number or rim while not known', async () => {
    const { link, show } = await render();

    expect(link().dataset['look']).toBe('bare');
    expect(link().querySelector('circle.p-bare')).not.toBeNull();
    expect(link().querySelector('.round text')).toBeNull();
    expect(link().querySelector('.round defs')).toBeNull();
    expect(link().getAttribute('aria-label')).toBe('Today');

    await show('known', dayOf(0));
    expect(link().querySelector('circle.p-clear')).not.toBeNull();
    expect(link().querySelector('path.p-tick')).not.toBeNull();
    expect(link().querySelector('.round text')).toBeNull();
    expect(link().getAttribute('aria-label')).toBe('Today: all clear');

    await show('failed', null);
    expect(link().dataset['look']).toBe('bare');
    expect(link().querySelector('.round text')).toBeNull();
  });

  it('sets a three-character figure smaller and higher, so it stays inside the disc', async () => {
    const { link, show } = await render();
    await show('known', dayOf(12));
    expect(link().querySelector('text.p-figure')?.classList.contains('p-long')).toBe(false);

    await show('known', dayOf(140));
    const figure = link().querySelector('text.p-figure')!;
    expect(figure.textContent).toBe('99+');
    expect(figure.classList.contains('p-long')).toBe(true);
    expect(figure.getAttribute('y')).toBe('52');
    expect(link().querySelector('text.f-figure')?.classList.contains('f-long')).toBe(true);
  });

  it('marks Today’s page and its section, and nothing elsewhere', async () => {
    const { fixture, link } = await render();
    expect(link().hasAttribute('aria-current')).toBe(false);

    fixture.componentInstance.current.set('page');
    await settle(fixture);
    expect(link().getAttribute('aria-current')).toBe('page');

    fixture.componentInstance.current.set('section');
    await settle(fixture);
    expect(link().getAttribute('aria-current')).toBe('true');
  });

  it('turns the tick once when the count it showed reaches zero, and rests after', async () => {
    const { fixture, group, show } = await render();
    await show('known', dayOf(2));
    await show('known', dayOf(1));
    // The number changes in place: no new picture, no move.
    expect(group().classList.contains('m-fade')).toBe(false);
    const counting = group();

    await show('known', dayOf(0));
    const ticking = group();
    expect(ticking).not.toBe(counting);
    expect(ticking.classList.contains('m-finish')).toBe(true);

    ticking.dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(fixture);
    expect(group()).toBe(ticking);
    expect(group().classList.contains('m-finish')).toBe(false);
  });

  it('draws zero still when it was never seen counting, and fades a count in over the tick', async () => {
    const { group, show } = await render();
    await show('known', dayOf(0));
    expect(group().classList.contains('m-finish')).toBe(false);

    await show('known', dayOf(1));
    expect(group().classList.contains('m-fade')).toBe(true);
  });

  it('leaves its moves off when the motion switch names R9.2', async () => {
    const moving = await render();
    expect(moving.link().classList.contains('moves')).toBe(true);
    TestBed.resetTestingModule();

    localStorage.setItem('tb-motion-off', 'R9.2');
    const still = await render();
    expect(still.link().classList.contains('moves')).toBe(false);
  });
});
