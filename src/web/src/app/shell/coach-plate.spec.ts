import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
import {
  attentionItem,
  coachOwnTodayView,
  coachTodayHouseView,
  coachTodayView,
  emptyCoachTodayView,
  JAD,
  LINA,
  MAYA,
  SARA,
} from '../../testing/coach-today-fixtures';
import { settle } from '../../testing/dom';
import type { CoachAttentionKind } from '../core/api/generated';
import { coachDayOf, coachNextOf, type CoachDay } from '../core/coach-day/coach-day.models';
import type { CoachDayStatus } from '../core/coach-day/coach-day.store';
import {
  CoachPlate,
  coachPlateMoveOf,
  coachPlateOf,
  nextLine,
  type CoachPlateView,
} from './coach-plate';

const written = (value: number) => value.toLocaleString('en');
const capped = (value: number) => (value > 99 ? '99+' : written(value));
const plateOf = (status: CoachDayStatus, day: CoachDay | null) =>
  coachPlateOf(status, day, written, capped);

/** A day with `count` clients waiting, Maya's check-in first. */
function dayOf(count: number): CoachDay {
  return {
    ...coachDayOf(coachOwnTodayView()),
    needsCount: count,
  };
}

/** UI plan R9.2b, §5 C0 "The coach's plate": what the plate says for each day. */
describe('the coach’s plate, as the day stands', () => {
  it('holds the number of clients who need the coach, with the queue’s first row beside it', () => {
    const plate = plateOf('known', dayOf(4));

    expect(plate).toEqual({
      look: 'count',
      count: 4,
      figure: '4',
      title: '4 clients need you',
      next: 'Next: Maya’s check-in',
      name: 'Today: 4 clients need you',
    });
  });

  it('says one client in the singular', () => {
    const plate = plateOf('known', dayOf(1));

    expect(plate.title).toBe('1 client needs you');
    expect(plate.name).toBe('Today: 1 client needs you');
    expect(plate.figure).toBe('1');
  });

  it('is all clear at zero: the tick, and nobody waiting', () => {
    const plate = plateOf('known', coachDayOf(emptyCoachTodayView()));

    expect(plate).toEqual({
      look: 'clear',
      count: 0,
      figure: '',
      title: 'All clear',
      next: 'Nobody is waiting on you',
      name: 'Today: all clear',
    });
  });

  it('is bare while the day is not known, being read or could not be read: never a number', () => {
    for (const status of ['idle', 'loading', 'failed'] as const) {
      expect(plateOf(status, null)).toEqual({
        look: 'bare',
        count: 0,
        figure: '',
        title: 'Today',
        next: null,
        name: 'Today',
      });
    }
    // A day still held by a status that is not known is not drawn either.
    expect(plateOf('failed', dayOf(3)).look).toBe('bare');
  });

  it('caps the disc’s figure at 99+ and says the whole number in words', () => {
    const plate = plateOf('known', dayOf(130));

    expect(plate.figure).toBe('99+');
    expect(plate.title).toBe('130 clients need you');
    expect(plate.name).toBe('Today: 130 clients need you');
  });

  it('counts every client in the queue, as Today’s greeting does, a withheld one included', () => {
    const plate = plateOf('known', coachDayOf(coachTodayView()));

    expect(plate.count).toBe(7);
    expect(plate.next).toBe('Next: Maya’s check-in');
  });

  it('leads with a trainee’s payment in the house, where it ranks first, the trainees counted (D14)', () => {
    const plate = plateOf('known', coachDayOf(coachTodayHouseView()));

    expect([plate.count, plate.title, plate.next]).toEqual([
      9,
      '9 clients need you',
      'Next: Lina’s payment',
    ]);
  });
});

describe('the plate’s next line, in Today’s words for each kind', () => {
  const line = (kind: CoachAttentionKind, count: number | null = null, client = SARA) =>
    nextLine(coachNextOf(attentionItem(kind, client, { count }), '2026-10-01'));

  it('names the client by their first name and the row’s kind', () => {
    expect(line('CheckInToReview', 1, MAYA)).toBe('Next: Maya’s check-in');
    expect(line('CheckInToReview', 2, MAYA)).toBe('Next: Maya’s check-ins');
    expect(line('UnreadMessages', 1)).toBe('Next: Sara’s message');
    expect(line('UnreadMessages', 3)).toBe('Next: Sara’s messages');
    expect(line('RenewalRequested')).toBe('Next: Sara’s renewal request');
    expect(line('PlanEndingSoon')).toBe('Next: Sara’s renewal');
    expect(line('SessionsRunningOut')).toBe('Next: Sara’s session pack');
    expect(line('WeekNotShared')).toBe('Next: Sara’s week to share');
    expect(line('MissedSessions', 3, JAD)).toBe('Next: Jad’s missed workouts');
    expect(line('CheckInOverdue', 1)).toBe('Next: Sara’s overdue check-in');
    expect(line('CheckInOverdue', 2)).toBe('Next: Sara’s overdue check-ins');
    expect(line('NoPlan')).toBe('Next: Sara’s first plan');
    expect(line('NoProgram')).toBe('Next: Sara’s program');
    expect(line('WeightsToApply', 2)).toBe('Next: Sara’s weights');
    // The house's money asks (D14).
    expect(line('PlanAskMoneySent', null, LINA)).toBe('Next: Lina’s payment');
    expect(line('PlanAskWaiting', null, LINA)).toBe('Next: Lina’s plan ask');
  });

  it('names the client alone for a kind it has no words for', () => {
    expect(line('SomethingNew' as CoachAttentionKind)).toBe('Next: Sara');
  });
});

describe('the plate’s moves', () => {
  it('turns the tick once when the count reaches zero, and draws any arrival over nothing still', () => {
    expect(coachPlateMoveOf('count', 'clear')).toBe('finish');
    expect(coachPlateMoveOf(null, 'clear')).toBe('still');
    expect(coachPlateMoveOf('bare', 'clear')).toBe('still');
    expect(coachPlateMoveOf(null, 'count')).toBe('still');
    expect(coachPlateMoveOf('bare', 'count')).toBe('still');
    expect(coachPlateMoveOf('clear', 'count')).toBe('fade');
    expect(coachPlateMoveOf('count', 'bare')).toBe('still');
    expect(coachPlateMoveOf('clear', 'bare')).toBe('still');
  });
});

@Component({
  imports: [CoachPlate],
  template: `<app-coach-plate [plate]="plate()" [folded]="folded()" [current]="current()" />`,
})
class Host {
  readonly plate = signal<CoachPlateView>(plateOf('idle', null));
  readonly folded = signal(false);
  readonly current = signal<'page' | 'section' | null>(null);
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
    group: () => host.querySelector<SVGGElement>('g.turn')!,
    async show(status: CoachDayStatus, day: CoachDay | null) {
      fixture.componentInstance.plate.set(plateOf(status, day));
      await settle(fixture);
    },
  };
}

describe('CoachPlate', () => {
  afterEach(() => {
    localStorage.removeItem('tb-motion-off');
    TestBed.resetTestingModule();
  });

  it('is one link to Today, named in full, its second line describing it', async () => {
    const { link, show } = await render();
    await show('known', dayOf(4));

    expect(link().getAttribute('href')).toBe('/');
    expect(link().getAttribute('aria-label')).toBe('Today: 4 clients need you');
    expect(link().querySelector('text.p-figure')?.textContent).toBe('4');
    expect(link().querySelector('.title')?.textContent?.trim()).toBe('4 clients need you');
    const next = link().querySelector('.next')!;
    expect(next.textContent?.trim()).toBe('Next: Maya’s check-in');
    expect(link().getAttribute('aria-describedby')).toBe(next.id);
    // The picture is never read.
    expect(link().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(link().dataset['look']).toBe('count');
  });

  it('draws the tick on the night at zero, and the bare disc with no number while not known', async () => {
    const { link, show } = await render();

    expect(link().dataset['look']).toBe('bare');
    expect(link().querySelector('circle.p-bare')).not.toBeNull();
    expect(link().querySelector('text')).toBeNull();
    expect(link().getAttribute('aria-label')).toBe('Today');
    expect(link().querySelector('.next')).toBeNull();
    expect(link().hasAttribute('aria-describedby')).toBe(false);

    await show('known', dayOf(0));
    expect(link().querySelector('circle.p-clear')).not.toBeNull();
    expect(link().querySelector('path.p-tick')).not.toBeNull();
    expect(link().getAttribute('aria-label')).toBe('Today: all clear');
    expect(link().querySelector('.next')?.textContent?.trim()).toBe('Nobody is waiting on you');

    await show('failed', null);
    expect(link().dataset['look']).toBe('bare');
    expect(link().querySelector('text')).toBeNull();
  });

  it('sets a three-character figure smaller and higher, so it stays inside the disc', async () => {
    const { link, show } = await render();
    await show('known', dayOf(12));
    expect(link().querySelector('text.p-figure')?.classList.contains('p-long')).toBe(false);

    await show('known', dayOf(140));
    const figure = link().querySelector('text.p-figure')!;
    expect(figure.textContent).toBe('99+');
    expect(figure.classList.contains('p-long')).toBe(true);
    expect(figure.getAttribute('y')).toBe('36.3');
  });

  it('marks Today’s page and its section, as a current row, and nothing elsewhere', async () => {
    const { fixture, link } = await render();

    expect(link().hasAttribute('aria-current')).toBe(false);
    expect(link().classList.contains('selected')).toBe(false);

    fixture.componentInstance.current.set('page');
    await settle(fixture);
    expect(link().getAttribute('aria-current')).toBe('page');
    expect(link().classList.contains('selected')).toBe(true);

    fixture.componentInstance.current.set('section');
    await settle(fixture);
    expect(link().getAttribute('aria-current')).toBe('true');
  });

  it('folds with the dock, its words kept and still read', async () => {
    const { fixture, link, show } = await render();
    await show('known', dayOf(4));

    fixture.componentInstance.folded.set(true);
    await settle(fixture);

    expect(link().classList.contains('folded')).toBe(true);
    expect(link().querySelector('.title')?.textContent?.trim()).toBe('4 clients need you');
    expect(link().getAttribute('aria-label')).toBe('Today: 4 clients need you');
  });

  it('turns the tick once when the count it showed reaches zero, never again on a fold', async () => {
    const { fixture, group, show } = await render();
    await show('known', dayOf(2));
    expect(group().classList.contains('m-finish')).toBe(false);

    await show('known', dayOf(1));
    // The number changes in place: no new picture, no move.
    expect(group().classList.contains('m-fade')).toBe(false);
    const counting = group();

    await show('known', dayOf(0));
    const ticking = group();
    expect(ticking).not.toBe(counting);
    expect(ticking.classList.contains('m-finish')).toBe(true);

    // The turn ends: the picture rests, and folding the dock replays nothing.
    const ended = new Event('animationend', { bubbles: true });
    ticking.dispatchEvent(ended);
    await settle(fixture);
    expect(group().classList.contains('m-finish')).toBe(false);
    fixture.componentInstance.folded.set(true);
    await settle(fixture);
    expect(group()).toBe(ticking);
    expect(group().classList.contains('m-finish')).toBe(false);

    // Read again at zero: still the same picture, still at rest.
    await show('known', dayOf(0));
    expect(group()).toBe(ticking);
    expect(group().classList.contains('m-finish')).toBe(false);
  });

  it('draws zero still when it was never seen counting: first drawn, or after the bare plate', async () => {
    const { group, show } = await render();
    await show('known', dayOf(0));
    expect(group().classList.contains('m-finish')).toBe(false);

    await show('failed', null);
    await show('known', dayOf(3));
    expect(group().classList.contains('m-fade')).toBe(false);
    await show('idle', null);
    await show('known', dayOf(0));
    expect(group().classList.contains('m-finish')).toBe(false);
  });

  it('fades a count in over the tick when a client comes to need the coach', async () => {
    const { group, show } = await render();
    await show('known', dayOf(0));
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
