import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import type { HouseCoach } from '../../core/house/house-coach';
import { HOUSE_COACH_PHOTO, HOUSE_COACH_PHOTO_SOURCE } from '../../core/house/house-coach-photo';
import { settle } from '../../../testing/dom';
import { byCoach, HouseCoachCard } from './house-coach-card';

/** TB Gym's coach as the card names them; made up. */
const RAMI: HouseCoach = {
  firstName: 'Rami',
  lineOne: 'Personal trainer since 2015',
  lineTwo: 'I write every block around the lifts you already know.',
};
/** A stand-in for the photo: a file name, never a real face (CX19c). */
const PHOTO = { src: '/images/house/coach-test.webp', width: 288, height: 288 };

async function render(coach: HouseCoach, photo: typeof PHOTO | null = null) {
  TestBed.configureTestingModule({
    providers: [{ provide: HOUSE_COACH_PHOTO_SOURCE, useValue: photo }],
  });
  const fixture = TestBed.createComponent(HouseCoachCard);
  fixture.componentRef.setInput('coach', coach);
  await settle(fixture);
  return fixture.nativeElement as HTMLElement;
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The trainee fix plan's CX19c (Q2 (a)): TB Gym's coach card. */
describe('HouseCoachCard', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('ships with no photo', () => {
    expect(HOUSE_COACH_PHOTO).toBeNull();
  });

  it('names the coach as TB Gym’s and shows both lines, with no face while the build has no photo', async () => {
    const host = await render(RAMI);

    expect(textOf(host.querySelector('[data-coach-name]'))).toBe('Rami, TB Gym’s coach');
    expect([...host.querySelectorAll('[data-coach-line]')].map(textOf)).toEqual([
      'Personal trainer since 2015',
      'I write every block around the lifts you already know.',
    ]);
    expect(host.querySelector('img')).toBeNull();
    // Never initials in the photo's place.
    expect(textOf(host)).not.toMatch(/(^|\s)R(\s|$)/);
    expect(host.querySelectorAll('*').length).toBe(host.querySelectorAll('div, p, bdi').length);
  });

  it('shows the photo, round at 72 px, with an empty alt, once the build has one', async () => {
    const host = await render(RAMI, PHOTO);

    const face = host.querySelector<HTMLImageElement>('img[data-coach-photo]')!;
    expect(face.getAttribute('src')).toBe(PHOTO.src);
    expect(face.getAttribute('alt')).toBe('');
    expect(face.getAttribute('width')).toBe('288');
    expect(face.getAttribute('height')).toBe('288');
    expect(face.className).toBe('face');
    // The photo comes first, then the words.
    expect(host.firstElementChild).toBe(face);
  });

  it('leaves out an empty line', async () => {
    const host = await render({ ...RAMI, lineOne: null });

    expect([...host.querySelectorAll('[data-coach-line]')].map(textOf)).toEqual([
      'I write every block around the lifts you already know.',
    ]);
    const bare = await (async () => {
      TestBed.resetTestingModule();
      return render({ firstName: 'Rami', lineOne: null, lineTwo: null });
    })();
    expect(bare.querySelectorAll('[data-coach-line]')).toHaveLength(0);
    expect(textOf(bare)).toBe('Rami, TB Gym’s coach');
  });

  it('isolates the name and each line in its own direction', async () => {
    const host = await render({
      firstName: 'رامي',
      lineOne: 'مدرب منذ 2015',
      lineTwo: 'Strength.',
    });

    const isolated = [...host.querySelectorAll('bdi')];
    expect(isolated.map((element) => element.getAttribute('dir'))).toEqual([
      'auto',
      'auto',
      'auto',
    ]);
    expect(isolated.map(textOf)).toEqual(['رامي', 'مدرب منذ 2015', 'Strength.']);
  });
});

describe('byCoach', () => {
  it('reads "by" and the first name alone', () => {
    expect(byCoach('Rami')).toBe('by Rami');
  });
});
