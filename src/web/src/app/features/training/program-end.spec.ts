import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
import { settle } from '../../../testing/dom';
import { endLine, starterEndView } from '../../../testing/program-end-fixtures';
import type { ProgramEndView } from '../../core/api/generated';
import { ProgramEndPart } from './program-end';
import { mapProgramEnd } from './program-end.models';

const words = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function render(
  view: ProgramEndView,
  options: { coach?: string | null; today?: string | null } = {},
) {
  await TestBed.configureTestingModule({
    imports: [ProgramEndPart],
    providers: [provideRouter([])],
  }).compileComponents();
  const fixture = TestBed.createComponent(ProgramEndPart);
  fixture.componentRef.setInput('end', mapProgramEnd(view)!);
  fixture.componentRef.setInput('coach', options.coach ?? null);
  fixture.componentRef.setInput('today', options.today ?? '2026-09-20');
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

/** The trainee fix plan's CX22b: the starter's end, said under its last finish and on Today that day. */
describe('a program’s end, said (CX22b)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('says the marked lift’s first numbers against today’s, {Coach}’s sentence with their name, and the program after it', async () => {
    const { host } = await render(starterEndView(), { coach: 'Joelle' });

    const line = host.querySelector('[data-end-line]')!;
    expect(words(line)).toBe('Goblet squat: 8 kg × 10 on day 1, 14 kg × 10 today');
    expect(line.querySelector('bdi')!.getAttribute('dir')).toBe('auto');
    expect(words(line.querySelector('bdi'))).toBe('Goblet squat');
    // The lift said twice is one line alone: the one the server marks.
    expect(host.querySelectorAll('[data-end-line]')).toHaveLength(1);

    const coach = host.querySelector('figure[data-end-coach]')!;
    expect(words(coach.querySelector('blockquote'))).toBe(
      'Three weeks ago these moves were new. Now they’re yours.',
    );
    expect(coach.querySelector('.coach-quote')).not.toBeNull();
    expect(words(coach.querySelector('figcaption'))).toBe('— Joelle, to everyone who finishes it');

    const next = host.querySelector<HTMLAnchorElement>('a[data-end-next]')!;
    expect(words(next)).toBe('See Strength Base 1');
    expect(next.getAttribute('href')).toBe('/training/house-programs/listing-strength-base-1');
    expect(next.classList).toContain('tb-button--outlined');
    expect(next.querySelector('bdi')!.getAttribute('dir')).toBe('auto');
    // One child, so the button's gap never parts "See" from the name.
    expect(next.children).toHaveLength(1);
    expect(next.children[0].tagName).toBe('SPAN');
  });

  it('leaves {Coach}’s sentence unlabelled while the card names nobody or could not be read', async () => {
    const { host } = await render(starterEndView({ weeksTaken: 1 }), { coach: null });

    const coach = host.querySelector('[data-end-coach]')!;
    expect(words(coach.querySelector('blockquote'))).toBe(
      'These moves were new this week. Now they’re yours.',
    );
    expect(coach.querySelector('figcaption')).toBeNull();
  });

  it('stands without a line when no lift ended stronger, and without a link when nothing comes after', async () => {
    const { host } = await render(
      starterEndView({
        lines: [endLine({ headline: false, stronger: false })],
        next: null,
      }),
      { coach: 'Joelle' },
    );

    expect(host.querySelector('[data-end-line]')).toBeNull();
    expect(host.querySelector('[data-end-next]')).toBeNull();
    expect(host.querySelector('[data-end-coach]')).not.toBeNull();
  });

  it('names a last day before today, and counts nothing up, marks nothing and offers no share', async () => {
    const { host } = await render(
      starterEndView({
        lines: [endLine({ last: { on: '2026-09-17', repetitions: 10, load: 14 } })],
      }),
      { today: '2026-09-20' },
    );

    expect(words(host.querySelector('[data-end-line]'))).toBe(
      'Goblet squat: 8 kg × 10 on day 1, 14 kg × 10 on Thu 17 Sep',
    );
    // Said, never marked (ADR 0043): no badge, arrow or count, and no share control of its own (M9).
    expect(host.querySelector('button')).toBeNull();
    expect(host.querySelectorAll('a')).toHaveLength(1);
    expect(words(host)).not.toMatch(/share|↑|↗|\+|%/i);
    expect(host.querySelector('app-share-teaser, [data-share]')).toBeNull();
  });
});

/** The trainee fix plan's CX22c: a house program's end, said on the finish that completes it. */
describe('a house program’s end, said (CX22c)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const programEnd = (overrides: Partial<ProgramEndView> = {}) =>
    starterEndView({
      kind: 'Program',
      id: 'program-1',
      name: 'Strength Base 1',
      again: { listingId: 'listing-strength-base-1', name: 'Strength Base 1' },
      next: { listingId: 'listing-strength-base-2', name: 'Strength Base 2' },
      ...overrides,
    });

  it('says the marked lift’s line, then "Run it again, heavier" and "Next: {program}" as text links', async () => {
    const { host } = await render(programEnd(), { coach: 'Joelle' });

    expect(host.querySelector('[data-program-end="program"]')).not.toBeNull();
    expect(words(host.querySelector('[data-end-line]'))).toBe(
      'Goblet squat: 8 kg × 10 on day 1, 14 kg × 10 today',
    );
    // No {Coach}'s sentence and no "See {program}" button: those are the starter's.
    expect(host.querySelector('[data-end-coach]')).toBeNull();
    expect(host.querySelector('[data-end-next]')).toBeNull();
    expect(host.querySelector('.tb-button')).toBeNull();

    const again = host.querySelector<HTMLAnchorElement>('a[data-end-again]')!;
    expect(words(again)).toBe('Run it again, heavier');
    expect(again.getAttribute('aria-label')).toBe('Run Strength Base 1 again, heavier');
    expect(again.getAttribute('href')).toBe('/training/house-programs/listing-strength-base-1');

    const next = host.querySelector<HTMLAnchorElement>('a[data-end-next-program]')!;
    expect(words(next)).toBe('Next: Strength Base 2');
    expect(next.getAttribute('href')).toBe('/training/house-programs/listing-strength-base-2');
    expect(next.querySelector('bdi')!.getAttribute('dir')).toBe('auto');
    // Said, never marked (ADR 0043), and nothing to share in the part: the finish offers the program's card.
    expect(words(host)).not.toMatch(/↑|↗|\+|%/);
    expect(host.querySelector('button')).toBeNull();
  });

  it('names the last day where it is not this finish’s, and stands without a line when no lift ended stronger', async () => {
    const named = await render(
      programEnd({ lines: [endLine({ last: { on: '2026-09-17', repetitions: 10, load: 14 } })] }),
    );
    expect(words(named.host.querySelector('[data-end-line]'))).toBe(
      'Goblet squat: 8 kg × 10 on day 1, 14 kg × 10 on Thu 17 Sep',
    );
    TestBed.resetTestingModule();

    const { host } = await render(
      programEnd({ lines: [endLine({ headline: false, stronger: false })] }),
    );
    expect(host.querySelector('[data-end-line]')).toBeNull();
    expect(host.querySelector('[data-end-again]')).not.toBeNull();
    expect(host.querySelector('[data-end-next-program]')).not.toBeNull();
  });

  it('offers each way only when the server gives it, and nothing at all with neither', async () => {
    const againOnly = await render(programEnd({ next: null }));
    expect(againOnly.host.querySelector('[data-end-again]')).not.toBeNull();
    expect(againOnly.host.querySelector('[data-end-next-program]')).toBeNull();
    TestBed.resetTestingModule();

    const nextOnly = await render(programEnd({ again: null }));
    expect(nextOnly.host.querySelector('[data-end-again]')).toBeNull();
    expect(nextOnly.host.querySelector('[data-end-next-program]')).not.toBeNull();
    TestBed.resetTestingModule();

    const { host } = await render(programEnd({ again: null, next: null }));
    expect(host.querySelector('.end-ways')).toBeNull();
    expect(host.querySelector('[data-end-line]')).not.toBeNull();
  });
});
