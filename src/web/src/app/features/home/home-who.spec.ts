import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { query, settle } from '../../../testing/dom';
import { TEST_PLACEHOLDERS } from '../../../testing/placeholder-fixtures';
import { HOME_PLACEHOLDERS, type PlaceholderSet } from './home-placeholder';
import { HomeWho } from './home-who';

/**
 * The band as its page draws it. `inputs` are what the homepage passes down inside the app (notes
 * plan N2); left out, the band is the public website's: its own address, nobody signed in.
 */
async function render(
  placeholders: PlaceholderSet | null,
  inputs: { page?: string; signedIn?: boolean } = {},
) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: HOME_PLACEHOLDERS, useValue: placeholders }],
  });
  const fixture = TestBed.createComponent(HomeWho);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

/** A half's buttons as a person meets them: each one's words and where it leads. */
const buttons = (host: HTMLElement, half: 'coach' | 'gym') =>
  Array.from(host.querySelectorAll(`.half--${half} .half__button`)).map((link) => [
    link.textContent?.trim(),
    link.getAttribute('href'),
  ]);

describe('HomeWho', () => {
  it('gives each audience a half of the band with a real screen and its own button, with no stand-in on the public build', async () => {
    const { fixture, host } = await render(null);

    const halves = host.querySelectorAll('.half');
    expect(halves).toHaveLength(2);
    expect(halves[0].querySelector('h3')?.textContent).toContain('For independent coaches');
    expect(halves[0].querySelector('.half__button')?.getAttribute('href')).toBe('/auth/register');
    expect(halves[1].querySelector('h3')?.textContent).toContain('For gyms and coaching teams');
    expect(halves[1].querySelector('.half__button')?.getAttribute('href')).toBe('/#talk');
    expect(halves[0].querySelector('.half__shot img')?.getAttribute('src')).toBe(
      '/images/home/builder-week-1x.webp',
    );
    expect(halves[1].querySelector('.half__shot img')?.getAttribute('src')).toBe(
      '/images/home/team-window-1x.webp',
    );
    // Each screen is drawn at its own width until its half is narrower, and a phone gets a narrower
    // crop of the same screen.
    const windows = host.querySelectorAll<HTMLElement>('.half__window');
    expect(windows[0].style.getPropertyValue('--window-width')).toBe('520px');
    expect(windows[1].style.getPropertyValue('--window-width')).toBe('640px');
    const phoneCrop = (index: number) =>
      windows[index]
        .querySelector('source[type="image/webp"][media="(max-width: 1099px)"]')
        ?.getAttribute('srcset');
    expect(phoneCrop(0)).toContain('/images/home/builder-week-narrow-1x.webp 1x');
    expect(phoneCrop(1)).toContain('/images/home/team-window-narrow-1x.webp 1x');
    expect(host.querySelector('.half__photo')).toBeNull();
    // The band is where the dark ending begins; the page reads its top for the header's tone.
    expect(fixture.componentInstance.band()).toBe(query(host, '#for-gyms'));
  });

  it('on the private build lifts the Team screen onto the gym floor’s stand-in, and only there', async () => {
    const { host } = await render(TEST_PLACEHOLDERS);

    const halves = host.querySelectorAll('.half');
    expect(halves[0].querySelector('.half__photo')).toBeNull();
    const shot = query(halves[1], '.half__shot');
    expect(shot.classList).toContain('half__shot--photo');
    const photo = query(shot, '.half__photo');
    expect(photo.getAttribute('data-placeholder')).toBe('team');
    expect(photo.querySelector('img')?.getAttribute('src')).toBe('/placeholders/team.jpg');
    expect(photo.querySelector('img')?.getAttribute('alt')).toContain('Two coaches on a gym floor');
    // The photograph comes first and the screen after it, lifted over its lower edge.
    const order = Array.from(shot.children).map((child) => child.className.split(' ')[0]);
    expect(order).toEqual(['half__photo', 'half__window']);
  });

  it('offers a visitor Start your coaching space in the coach’s half, and Talk to us on the homepage’s own address', async () => {
    const { host } = await render(null);

    expect(buttons(host, 'coach')).toEqual([['Start your coaching space', '/auth/register']]);
    expect(buttons(host, 'gym')).toEqual([['Talk to us about your gym', '/#talk']]);
  });

  it('offers someone signed in no sign-up: the coach’s half keeps its words and its screen', async () => {
    const { host } = await render(null, { signedIn: true });

    expect(host.querySelector('[href="/auth/register"]')).toBeNull();
    expect(host.textContent).not.toContain('Start your coaching space');
    expect(buttons(host, 'coach')).toEqual([]);
    const coach = query(host, '.half--coach');
    expect(coach.querySelector('h3')?.textContent).toContain('For independent coaches');
    expect(coach.querySelector('p')?.textContent).toContain('Start alone; add a second coach');
    expect(coach.querySelector('.half__shot img')?.getAttribute('src')).toBe(
      '/images/home/builder-week-1x.webp',
    );
    // The gyms' half is as a visitor sees it.
    expect(buttons(host, 'gym')).toEqual([['Talk to us about your gym', '/#talk']]);
    // The half without a button says so, and its screen is held in line with the other half's.
    expect(coach.classList).toContain('half--plain');
    expect(query(host, '.half--gym').classList).not.toContain('half--plain');
  });

  // Trainee fix plan CX06b (Q5): the fact about joining speaks to both, and a visitor's carries the door
  // to TB Gym's own sign-up, whatever sign-up's state (/train says itself when it is closed).
  it('tells a visitor a coach sends the invitation and the way to train with TB Gym, free, and someone signed in the first half', async () => {
    const facts = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('.facts__list li')).map((fact) =>
        fact.textContent?.replace(/\s+/g, ' ').trim(),
      );
    const trainLinks = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('a[href^="/train"]')).map((link) => [
        link.textContent?.trim(),
        link.getAttribute('href'),
      ]);

    for (const inputs of [{}, { page: '/about', signedIn: false }]) {
      const { host } = await render(null, inputs);
      // Second among the facts, where the fact about joining has always stood.
      expect(facts(host)[1]).toBe(
        'Have a coach? They send you the invitation. No coach? Train with TB Gym, free.',
      );
      expect(trainLinks(host)).toEqual([['Train with TB Gym, free', '/train']]);
      expect(query(host, '.facts__list li:nth-child(2) a').getAttribute('href')).toBe('/train');
      expect(host.textContent).not.toContain('Clients join by invitation');
      expect(host.textContent?.toLowerCase()).not.toContain('public sign-up');
      TestBed.resetTestingModule();
    }

    const { fixture, host } = await render(null, { page: '/about', signedIn: true });
    const count = facts(host).length;
    expect(facts(host)[1]).toBe('Have a coach? They send you the invitation.');
    expect(trainLinks(host)).toEqual([]);
    expect(query(host, '.facts__list li:nth-child(2)').querySelector('a')).toBeNull();

    // The same fact swaps in place when the session ends: no fact is added or lost.
    fixture.componentRef.setInput('signedIn', false);
    await settle(fixture);
    expect(facts(host)).toHaveLength(count);
    expect(trainLinks(host)).toEqual([['Train with TB Gym, free', '/train']]);
  });

  it('marks neither half as missing its button for a visitor', async () => {
    const { host } = await render(null);

    expect(host.querySelector('.half--plain')).toBeNull();
  });

  it('inside the app at /about keeps Talk to us on that address, signed in or not', async () => {
    const { fixture, host } = await render(null, { page: '/about', signedIn: true });
    expect(buttons(host, 'gym')).toEqual([['Talk to us about your gym', '/about#talk']]);
    expect(buttons(host, 'coach')).toEqual([]);

    // A visitor who typed the address is offered the sign-up as on the homepage.
    fixture.componentRef.setInput('signedIn', false);
    await settle(fixture);
    expect(buttons(host, 'coach')).toEqual([['Start your coaching space', '/auth/register']]);
    expect(buttons(host, 'gym')).toEqual([['Talk to us about your gym', '/about#talk']]);
    expect(host.querySelector('[href="/#talk"]')).toBeNull();
  });
});
