import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  announced,
  button,
  chooseOption,
  field,
  fill,
  fold,
  formSummary,
  press,
  segment,
  selectOptionsOf,
  settle,
  tick,
  toggleFold,
} from '../../../testing/dom';
import { houseListing, templateSummary } from '../../../testing/program-builder-fixtures';
import type { OfferHouseProgramRequest, ProgramTemplateSummary } from '../../core/api/generated';
import { HouseListingSheet } from './house-listing-sheet';
import { HouseListingsApi } from './house-listings-api';
import { toHouseListing, type HouseListing } from './house-listings.models';

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The words under the field captioned `label`: its error, or its help when it has none. */
const under = (host: HTMLElement, label: string) =>
  textOf(field(host, label).closest('app-field')?.querySelector('.tb-field__support'));

const TEMPLATES: ProgramTemplateSummary[] = [
  templateSummary(),
  templateSummary({ id: 'template-2', name: 'Upper lower' }),
  templateSummary({ id: 'template-3', name: 'Old block', isArchived: true }),
];
const LISTED = toHouseListing(houseListing());
/** The six facts of CX19 as a listing with none set sends them, and nothing written for trainees (CX20b9). */
const NO_FACTS = {
  promise: null,
  minutesPerSession: null,
  level: null,
  place: null,
  startsHere: false,
  shelfOrder: null,
  about: null,
};
const ABOUT = 'What trainees read about it (optional)';
/** The shortest Pro option leaves the booking day alone to start Strength base (CX20a1's facts). */
const TIGHT = {
  startDays: 1,
  startsTight: true,
  shortestPassDays: 28,
  shortestPassOfferId: 'offer-pro-4',
  shortestPassPlanName: 'Pro',
  shortestPassLabel: '4 weeks',
};
const ONE_DAY =
  'With Pro, 4 weeks, a trainee can start Strength base only on the day the plan is booked. Sell a plan at least a week longer than the block.';
const START_HERE = 'Start here: the first program someone new sees at this place';
/** The words under the Start here box: its reason, or its help. */
const underStartHere = (host: HTMLElement) =>
  textOf(field(host, START_HERE).closest('.choice')?.querySelector('p'));

interface Options {
  fixed?: string | null;
  listings?: HouseListing[];
  offer?: (templateId: string, body: OfferHouseProgramRequest) => Observable<HouseListing>;
}

async function render(options: Options = {}) {
  const offer = vi.fn(
    options.offer ??
      ((templateId: string, body: OfferHouseProgramRequest) =>
        of(
          toHouseListing(
            houseListing({
              listingId: `listing-${templateId}`,
              templateId,
              suits: body.suits ?? '',
              version: 1,
            }),
          ),
        )),
  );
  const csrf = { refresh: vi.fn().mockResolvedValue(undefined) };
  TestBed.configureTestingModule({
    imports: [HouseListingSheet],
    providers: [
      { provide: HouseListingsApi, useValue: { offer } },
      { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-house') } },
      { provide: CsrfService, useValue: csrf },
    ],
  });
  const fixture = TestBed.createComponent(HouseListingSheet);
  fixture.componentRef.setInput('templates', TEMPLATES);
  fixture.componentRef.setInput('listings', options.listings ?? [LISTED]);
  fixture.componentRef.setInput('fixed', options.fixed ?? null);
  const closed = vi.fn();
  const dirty = vi.fn();
  const busy = vi.fn();
  const stale = vi.fn();
  fixture.componentInstance.closed.subscribe(closed);
  fixture.componentInstance.dirtyChange.subscribe(dirty);
  fixture.componentInstance.busyChange.subscribe(busy);
  fixture.componentInstance.stale.subscribe(stale);
  await settle(fixture);
  document.body.appendChild(fixture.nativeElement);
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, offer, csrf, closed, dirty, busy, stale };
}

describe('Offer to trainees (notes plan N9c4)', () => {
  afterEach(() => {
    document.querySelectorAll('app-house-listing-sheet').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  it('offers a choice of published programs not archived and not listed, and says what trainees get', async () => {
    const { fixture, host } = await render();

    expect(await selectOptionsOf(fixture, host, 'Program')).toEqual(['Upper lower']);
    // Trainees read what the house writes for them, never the builder's description (CX20b9).
    expect(textOf(host.querySelector('.copy-note'))).toBe(
      'A trainee’s copy shows every week, even weeks not shared with clients.',
    );
    const suits = field(host, 'Whom it suits');
    expect(suits.maxLength).toBe(200);
    expect(under(host, 'Whom it suits')).toBe(
      'For example: Beginners who can train three days a week.',
    );
    expect(field(host, 'Run (optional)').maxLength).toBe(80);
    expect(under(host, 'Run (optional)')).toBe(
      'Programs that follow each other share a run’s name.',
    );
    const block = field(host, 'Block number');
    expect([block.type, block.min, block.max, block.step, block.getAttribute('inputmode')]).toEqual(
      ['number', '1', '52', '1', 'numeric'],
    );
    // The rounding waits folded at its defaults.
    const rounding = fold(host, 'Rounding');
    expect(rounding.open).toBe(false);
    expect(textOf(rounding.querySelector('summary .hint'))).toBe('rounded to the nearest 2.5');
    expect(textOf(button(host, 'Offer to trainees'))).toBe('Offer to trainees');
    expect(announced(host)).toBe('');
  });

  it('refuses a save with no program and no line, saying where, and sends nothing', async () => {
    const { fixture, host, offer } = await render();

    press(host, 'Offer to trainees');
    await settle(fixture);

    expect(offer).not.toHaveBeenCalled();
    expect(textOf(host.querySelector('app-select .tb-field__support--error'))).toBe(
      'Choose the program to offer.',
    );
    expect(under(host, 'Whom it suits')).toBe('Say in one line whom this program suits.');
    expect(textOf(formSummary(host))).toBe('Check the fields marked above.');
  });

  it('offers a chosen program with its run single-spaced, its block and the default rounding', async () => {
    const { fixture, host, offer, csrf, closed, dirty } = await render();

    await chooseOption(fixture, host, 'Program', 'Upper lower');
    fill(host, 'Whom it suits', '  Two days a week, any level. ');
    fill(host, 'Run (optional)', '  Strength   Base ');
    fill(host, 'Block number', '2');
    await settle(fixture);
    expect(dirty).toHaveBeenLastCalledWith(true);
    press(host, 'Offer to trainees');
    await settle(fixture);

    expect(csrf.refresh).toHaveBeenCalledTimes(1);
    expect(csrf.refresh.mock.invocationCallOrder[0]).toBeLessThan(
      offer.mock.invocationCallOrder[0],
    );
    expect(offer).toHaveBeenCalledWith('template-2', {
      suits: 'Two days a week, any level.',
      runName: 'Strength Base',
      runPosition: 2,
      loadIncrement: 2.5,
      loadRoundingMode: 'Nearest',
      version: null,
      ...NO_FACTS,
    });
    expect(closed).toHaveBeenCalledWith(expect.objectContaining({ templateId: 'template-2' }));
  });

  it('asks for a whole block number beside a run, and a run beside a block number', async () => {
    const { fixture, host, offer } = await render();
    await chooseOption(fixture, host, 'Program', 'Upper lower');
    fill(host, 'Whom it suits', 'Beginners');
    fill(host, 'Run (optional)', 'Foundations');
    await settle(fixture);

    press(host, 'Offer to trainees');
    await settle(fixture);
    expect(under(host, 'Block number')).toBe(
      'Say which block of the run this is: 1 for the first.',
    );
    expect(document.activeElement).toBe(field(host, 'Block number'));

    fill(host, 'Block number', '1.5');
    await settle(fixture);
    expect(under(host, 'Block number')).toBe(
      'A block’s place in its run is a whole number from 1 to 52.',
    );

    fill(host, 'Run (optional)', '   ');
    await settle(fixture);
    expect(under(host, 'Run (optional)')).toBe(
      'Name the run this block belongs to, or leave its place empty.',
    );
    expect(offer).not.toHaveBeenCalled();
  });

  it('opens the rounding to say a step it refuses, and sends Down by its name', async () => {
    const { fixture, host, offer } = await render();
    await chooseOption(fixture, host, 'Program', 'Upper lower');
    fill(host, 'Whom it suits', 'Beginners');
    await toggleFold(fixture, host, 'Rounding');
    fill(host, 'Round loads to', '1.255');
    await toggleFold(fixture, host, 'Rounding', false);

    press(host, 'Offer to trainees');
    await settle(fixture);
    expect(fold(host, 'Rounding').open).toBe(true);
    expect(under(host, 'Round loads to')).toBe(
      'Round loads to a step above 0 and at most 50, with two decimals at most.',
    );
    expect(offer).not.toHaveBeenCalled();

    fill(host, 'Round loads to', '1.25');
    segment(host, 'Round', 'Down').click();
    await settle(fixture);
    expect(textOf(fold(host, 'Rounding').querySelector('summary .hint'))).toBe('rounded down 1.25');
    press(host, 'Offer to trainees');
    await settle(fixture);
    expect(offer).toHaveBeenCalledWith(
      'template-2',
      expect.objectContaining({ loadIncrement: 1.25, loadRoundingMode: 'Down' }),
    );
  });

  it('changes an offered program’s terms from its row, with its version, and says Save', async () => {
    const { fixture, host, offer } = await render({ fixed: 'template-1' });

    expect(host.querySelector('app-select')).toBeNull();
    expect(textOf(host.querySelector('.program-line'))).toBe('Strength base 2 weeks · kg');
    expect(field(host, 'Whom it suits').value).toBe('New to the barbell, two days a week.');
    expect(field(host, 'Run (optional)').value).toBe('Foundations');
    expect(field(host, 'Block number').value).toBe('1');
    expect(textOf(fold(host, 'Rounding').querySelector('summary .hint'))).toBe(
      'kg · rounded to the nearest 2.5',
    );
    await toggleFold(fixture, host, 'Rounding');
    expect(textOf(host.querySelector('.value-unit .unit'))).toBe('kg');

    fill(host, 'Block number', '3');
    press(host, 'Save');
    await settle(fixture);

    expect(offer).toHaveBeenCalledWith('template-1', {
      suits: 'New to the barbell, two days a week.',
      runName: 'Foundations',
      runPosition: 3,
      loadIncrement: 2.5,
      loadRoundingMode: 'Nearest',
      version: 3,
      ...NO_FACTS,
    });
  });

  it('asks the six facts after whom it suits, in order, each with its help (CX19b)', async () => {
    const { host } = await render();

    const names = [...host.querySelectorAll('form input[name], form legend')].map(
      (control) => control.getAttribute('name') ?? textOf(control),
    );
    const order = [
      'suits',
      'promise',
      'Level',
      'Where',
      'minutesPerSession',
      'startsHere',
      'shelfOrder',
      'runName',
      'runPosition',
    ];
    expect(names.filter((name) => order.includes(name))).toEqual(order);
    const promise = field(host, 'What it promises (optional)');
    expect([promise.type, promise.maxLength, promise.dir]).toEqual(['text', 120, 'auto']);
    expect(under(host, 'What it promises (optional)')).toBe(
      'One line trainees read under the name, such as “Your first 3 weeks in a gym, two days a week.”',
    );
    expect(
      [...host.querySelectorAll('app-segmented-control')].map((group) =>
        [...group.querySelectorAll('label')].map(textOf),
      ),
    ).toEqual([
      ['Not set', 'New to the gym', 'Has used a barbell'],
      ['Not set', 'A gym', 'At home'],
    ]);
    expect(segment(host, 'Level', 'Not set').checked).toBe(true);
    expect(segment(host, 'Where', 'Not set').checked).toBe(true);
    expect(textOf(host.querySelector('.choice .help'))).toBe(
      'The first questions match people to a program by its level and where it is done. With either not set, it is left out of the match.',
    );
    const minutes = field(host, 'Minutes a session (optional)');
    expect([minutes.type, minutes.min, minutes.max, minutes.step]).toEqual([
      'number',
      '10',
      '180',
      '1',
    ]);
    expect(under(host, 'Minutes a session (optional)')).toBe(
      'About how long one session takes, rests included, from 10 to 180.',
    );
    const box = field(host, START_HERE);
    expect([box.type, box.checked]).toEqual(['checkbox', false]);
    expect(underStartHere(host)).toBe(
      'One a place, for people new to the gym, with weights picked by feel. Trainees start it free on any plan and do each session as a workout of their own, with its sets and reps shown as a guide.',
    );
    expect(box.getAttribute('aria-describedby')).toContain(
      host.querySelector('.choice .help[id]')?.id,
    );
    const order1 = field(host, 'Order (optional)');
    expect([order1.min, order1.max]).toEqual(['1', '99']);
    expect(under(host, 'Order (optional)')).toBe(
      'Trainees see the Start here programs first, then 1, 2 and on; programs with no number come after.',
    );
  });

  it('sends the six facts, and starts an existing listing at its own', async () => {
    const { fixture, host, offer, dirty } = await render({
      fixed: 'template-1',
      listings: [
        toHouseListing(
          houseListing({
            runName: null,
            runPosition: null,
            promise: 'Old promise.',
            minutesPerSession: 60,
            level: 'UsedABarbell',
            place: 'Home',
            shelfOrder: 5,
          }),
        ),
      ],
    });
    expect(field(host, 'What it promises (optional)').value).toBe('Old promise.');
    expect(segment(host, 'Level', 'Has used a barbell').checked).toBe(true);
    expect(segment(host, 'Where', 'At home').checked).toBe(true);
    expect(field(host, 'Minutes a session (optional)').value).toBe('60');
    expect(field(host, 'Order (optional)').value).toBe('5');
    expect(dirty).toHaveBeenLastCalledWith(false);

    fill(host, 'What it promises (optional)', '  Your first 3 weeks in a gym, two days a week. ');
    segment(host, 'Level', 'New to the gym').click();
    segment(host, 'Where', 'A gym').click();
    fill(host, 'Minutes a session (optional)', '45');
    tick(host, START_HERE);
    fill(host, 'Order (optional)', '1');
    await settle(fixture);
    expect(dirty).toHaveBeenLastCalledWith(true);
    press(host, 'Save');
    await settle(fixture);

    expect(offer).toHaveBeenCalledWith('template-1', {
      suits: 'New to the barbell, two days a week.',
      runName: null,
      runPosition: null,
      loadIncrement: 2.5,
      loadRoundingMode: 'Nearest',
      version: 3,
      promise: 'Your first 3 weeks in a gym, two days a week.',
      minutesPerSession: 45,
      level: 'NewToTheGym',
      place: 'Gym',
      startsHere: true,
      shelfOrder: 1,
      about: null,
    });

    // "Not set" clears a level again.
    segment(host, 'Level', 'Not set').click();
    await settle(fixture);
    expect(segment(host, 'Level', 'Not set').checked).toBe(true);
  });

  it('asks what trainees read about it between the promise and the level, with no help, up to 600 characters (CX20b9)', async () => {
    const { host } = await render();

    const names = [...host.querySelectorAll('form [name], form legend')].map(
      (control) => control.getAttribute('name') ?? textOf(control),
    );
    const order = ['promise', 'about', 'Level'];
    expect(names.filter((name) => order.includes(name))).toEqual(order);
    const about = field<HTMLTextAreaElement>(host, ABOUT);
    expect([about.tagName, about.maxLength, about.dir, about.value]).toEqual([
      'TEXTAREA',
      600,
      'auto',
      '',
    ]);
    expect(under(host, ABOUT)).toBe('');
  });

  it('sends what trainees read about it trimmed with its line breaks, and starts from what is kept (CX20b9)', async () => {
    const { fixture, host, offer, dirty } = await render({
      fixed: 'template-1',
      listings: [toHouseListing(houseListing({ about: 'Old words.' }))],
    });
    expect(field<HTMLTextAreaElement>(host, ABOUT).value).toBe('Old words.');
    expect(dirty).toHaveBeenLastCalledWith(false);

    fill(host, ABOUT, '  Two days a week.\nNo max needed.\n ');
    await settle(fixture);
    expect(dirty).toHaveBeenLastCalledWith(true);
    press(host, 'Save');
    await settle(fixture);

    expect(offer).toHaveBeenCalledWith(
      'template-1',
      expect.objectContaining({ about: 'Two days a week.\nNo max needed.' }),
    );
  });

  it('refuses more than 600 characters under the field, and sends nothing (CX20b9)', async () => {
    const { fixture, host, offer } = await render({ fixed: 'template-1' });

    fill(host, ABOUT, 'a'.repeat(601));
    press(host, 'Save');
    await settle(fixture);

    expect(under(host, ABOUT)).toBe('Keep what trainees read about it to 600 characters or fewer.');
    expect(offer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field(host, ABOUT));
  });

  it('puts the server’s word on what trainees read under the field, until it is changed (CX20b9)', async () => {
    const { fixture, host } = await render({
      fixed: 'template-1',
      offer: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { errors: { About: ['Use plain text for what trainees read about it.'] } },
            }),
        ),
    });

    fill(host, ABOUT, 'Words.');
    press(host, 'Save');
    await settle(fixture);
    expect(under(host, ABOUT)).toBe('Use plain text for what trainees read about it.');

    fill(host, ABOUT, 'Other words.');
    await settle(fixture);
    expect(under(host, ABOUT)).toBe('');
  });

  it('warns under the program’s line when the shortest Pro option leaves few days, and saves anyway (CX20b9)', async () => {
    const { fixture, host, offer, closed } = await render({
      fixed: 'template-1',
      listings: [toHouseListing(houseListing(TIGHT))],
    });

    const warning = host.querySelector('[data-start-warning]');
    expect(textOf(warning)).toBe(ONE_DAY);
    expect(warning?.previousElementSibling?.classList.contains('program-line')).toBe(true);
    expect(warning?.getAttribute('role')).toBeNull();

    press(host, 'Save');
    await settle(fixture);
    expect(offer).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('warns when a withdrawn program is offered again, and never for a new offer (CX20b9)', async () => {
    const withdrawn = toHouseListing(houseListing({ ...TIGHT, isOffered: false }));
    const again = await render({ fixed: 'template-1', listings: [withdrawn] });
    expect(textOf(again.host.querySelector('[data-start-warning]'))).toBe(ONE_DAY);
    again.fixture.destroy();
    document.querySelectorAll('app-house-listing-sheet').forEach((node) => node.remove());
    TestBed.resetTestingModule();

    const fresh = await render({ listings: [toHouseListing(houseListing(TIGHT))] });
    await chooseOption(fresh.fixture, fresh.host, 'Program', 'Upper lower');
    await settle(fresh.fixture);
    expect(fresh.host.querySelector('[data-start-warning]')).toBeNull();
  });

  it('mirrors the server’s checks on the facts, in its words, and sends nothing', async () => {
    const { fixture, host, offer } = await render({ fixed: 'template-1' });

    fill(host, 'Minutes a session (optional)', '181');
    fill(host, 'Order (optional)', '100');
    press(host, 'Save');
    await settle(fixture);
    expect(under(host, 'Minutes a session (optional)')).toBe(
      'A session’s minutes are a whole number from 10 to 180.',
    );
    expect(under(host, 'Order (optional)')).toBe('The order is a whole number from 1 to 99.');
    expect(offer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field(host, 'Minutes a session (optional)'));
  });

  it('says why a program can’t start here under the box as it is ticked, in the server’s words', async () => {
    const { fixture, host, offer } = await render({ fixed: 'template-1' });

    tick(host, START_HERE);
    await settle(fixture);
    const box = field(host, START_HERE);
    expect(underStartHere(host)).toBe(
      'A program to start here is for people new to the gym. Set its level first.',
    );
    expect(box.getAttribute('aria-invalid')).toBe('true');
    segment(host, 'Level', 'New to the gym').click();
    await settle(fixture);
    expect(underStartHere(host)).toBe('Say whether it is done at a gym or at home.');
    segment(host, 'Where', 'A gym').click();
    await settle(fixture);
    // Strength base is block 1 of Foundations: a program in a run can't start here.
    expect(underStartHere(host)).toBe(
      'A program to start here stands on its own. Take it out of its run first.',
    );
    expect(box.getAttribute('aria-describedby')).toContain(
      host.querySelector('.choice p.refused')?.id,
    );
    press(host, 'Save');
    await settle(fixture);
    expect(offer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(box);

    fill(host, 'Run (optional)', '');
    fill(host, 'Block number', '');
    await settle(fixture);
    expect(underStartHere(host)).toBe(
      'One a place, for people new to the gym, with weights picked by feel. Trainees start it free on any plan and do each session as a workout of their own, with its sets and reps shown as a guide.',
    );
    expect(box.getAttribute('aria-invalid')).toBeNull();
  });

  it('says another program already Start here at the place under the box until a term of it changes', async () => {
    const message =
      '"Full Body Starter" is already Start here at a gym. Take Start here off it first, or withdraw it.';
    const { fixture, host, stale, closed } = await render({
      fixed: 'template-1',
      listings: [
        toHouseListing(
          houseListing({
            runName: null,
            runPosition: null,
            level: 'NewToTheGym',
            place: 'Gym',
          }),
        ),
      ],
      offer: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { code: 'house_program_start_here_taken', message },
            }),
        ),
    });

    tick(host, START_HERE);
    press(host, 'Save');
    await settle(fixture);
    expect(underStartHere(host)).toBe(message);
    expect(textOf(formSummary(host))).toBe('Check the fields marked above.');
    expect([stale, closed].map((spy) => spy.mock.calls.length)).toEqual([0, 0]);

    segment(host, 'Where', 'At home').click();
    await settle(fixture);
    expect(underStartHere(host)).toBe(
      'One a place, for people new to the gym, with weights picked by feel. Trainees start it free on any plan and do each session as a workout of their own, with its sets and reps shown as a guide.',
    );
  });

  it('hides Order on a run’s later block and sends none, and shows it on block 1', async () => {
    const { fixture, host, offer } = await render({
      fixed: 'template-1',
      listings: [toHouseListing(houseListing({ shelfOrder: 3 }))],
    });
    expect(field(host, 'Order (optional)').value).toBe('3');

    fill(host, 'Block number', '2');
    await settle(fixture);
    expect(host.querySelector('input[name="shelfOrder"]')).toBeNull();
    press(host, 'Save');
    await settle(fixture);
    expect(offer).toHaveBeenLastCalledWith(
      'template-1',
      expect.objectContaining({ runPosition: 2, shelfOrder: null }),
    );

    fill(host, 'Block number', '1');
    await settle(fixture);
    expect(field(host, 'Order (optional)').value).toBe('3');
  });

  it('offers a withdrawn program again with its version', async () => {
    const withdrawn = toHouseListing(houseListing({ isOffered: false, version: 5 }));
    const { fixture, host, offer } = await render({ fixed: 'template-1', listings: [withdrawn] });

    press(host, 'Offer to trainees');
    await settle(fixture);

    expect(offer).toHaveBeenCalledWith('template-1', expect.objectContaining({ version: 5 }));
  });

  it('says a place already taken under Block number until it is changed', async () => {
    const message =
      '"Upper lower" is already block 1 of Foundations. Give this one another place, or withdraw that one first.';
    const { fixture, host, stale, closed } = await render({
      fixed: 'template-1',
      offer: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { code: 'house_program_run_position_taken', message },
            }),
        ),
    });

    fill(host, 'Whom it suits', 'Beginners');
    press(host, 'Save');
    await settle(fixture);
    expect(under(host, 'Block number')).toBe(message);
    expect(textOf(formSummary(host))).toBe('Check the fields marked above.');
    expect([stale, closed].map((spy) => spy.mock.calls.length)).toEqual([0, 0]);

    fill(host, 'Block number', '2');
    await settle(fixture);
    expect(under(host, 'Block number')).toBe(
      'Its place in the run: 1 for the first block. Empty for a program on its own.',
    );
  });

  it('puts the server’s word on a field under it, and forgets it once that field is changed', async () => {
    const { fixture, host } = await render({
      fixed: 'template-1',
      offer: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { errors: { suits: ['Keep whom it suits to one line.'] } },
            }),
        ),
    });

    press(host, 'Save');
    await settle(fixture);
    expect(under(host, 'Whom it suits')).toBe('Keep whom it suits to one line.');

    fill(host, 'Whom it suits', 'Beginners');
    await settle(fixture);
    expect(under(host, 'Whom it suits')).toBe(
      'For example: Beginners who can train three days a week.',
    );
  });

  it('says a refused program in the summary when it is fixed', async () => {
    const { fixture, host } = await render({
      fixed: 'template-1',
      offer: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: {
                errors: { templateId: ['This program is archived, so trainees can’t start it.'] },
              },
            }),
        ),
    });

    press(host, 'Save');
    await settle(fixture);
    expect(textOf(formSummary(host))).toBe('This program is archived, so trainees can’t start it.');
  });

  it('says a change made meanwhile in its own words and asks for a fresh read', async () => {
    const { fixture, host, stale, closed } = await render({
      fixed: 'template-1',
      offer: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: 'concurrency_conflict',
                message: 'Training data was changed by another request.',
              },
            }),
        ),
    });

    press(host, 'Save');
    await settle(fixture);
    expect(textOf(formSummary(host))).toBe(
      'Someone changed this program’s terms meanwhile. Read them again.',
    );
    expect(stale).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(formSummary(host));
  });

  it('takes the fresh version and terms once the list is read again, keeping what was typed', async () => {
    const { fixture, host, offer } = await render({ fixed: 'template-1' });
    fill(host, 'Run (optional)', 'Strength Base');
    await settle(fixture);

    fixture.componentRef.setInput('listings', [
      toHouseListing(houseListing({ suits: 'After block 1.', version: 4 })),
    ]);
    await settle(fixture);
    expect(field(host, 'Whom it suits').value).toBe('After block 1.');
    expect(field(host, 'Run (optional)').value).toBe('Strength Base');

    press(host, 'Save');
    await settle(fixture);
    expect(offer).toHaveBeenCalledWith(
      'template-1',
      expect.objectContaining({ suits: 'After block 1.', runName: 'Strength Base', version: 4 }),
    );
  });

  it('says a read-only space in the summary', async () => {
    const { fixture, host } = await render({
      fixed: 'template-1',
      offer: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 403,
              error: { code: 'workspace_read_only', message: 'Read only.' },
            }),
        ),
    });

    press(host, 'Save');
    await settle(fixture);
    expect(textOf(formSummary(host))).toBe(
      'Your coaching space is read-only until its TB Gym bill is paid. You can still view everything.',
    );
  });

  it('stays busy while the save is on its way: one save, and Not now waits', async () => {
    const answer = new Subject<HouseListing>();
    const { fixture, host, offer, busy, closed } = await render({
      fixed: 'template-1',
      offer: () => answer,
    });

    press(host, 'Save');
    await settle(fixture);
    expect(busy).toHaveBeenLastCalledWith(true);
    const saving = button(host, 'Saving…');
    expect(saving.getAttribute('aria-disabled') ?? String(saving.disabled)).toMatch(/true/);
    saving.click();
    expect(button(host, 'Not now').disabled).toBe(true);
    await settle(fixture);
    expect(offer).toHaveBeenCalledTimes(1);

    answer.next(LISTED);
    answer.complete();
    await settle(fixture);
    expect(busy).toHaveBeenLastCalledWith(false);
    expect(closed).toHaveBeenCalledWith(LISTED);
  });

  it('closes on Not now with nothing saved', async () => {
    const { fixture, host, closed, dirty } = await render({ fixed: 'template-1' });

    expect(dirty).toHaveBeenLastCalledWith(false);
    press(host, 'Not now');
    await settle(fixture);
    expect(closed).toHaveBeenCalledWith(null);
  });
});
