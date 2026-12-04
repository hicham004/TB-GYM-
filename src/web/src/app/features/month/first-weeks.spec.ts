import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TraineeFirstWeeksView } from '../../core/api/generated';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { press, settle, toggleFold } from '../../../testing/dom';
import { emptyFirstWeeksView, firstWeeksView } from '../../../testing/first-weeks-fixtures';
import { FirstWeeks } from './first-weeks';
import { FirstWeeksApi } from './first-weeks-api';

async function render(getFirstWeeks: () => unknown = () => of(firstWeeksView())) {
  const tenant = signal<string | null>('house');
  const api = { getFirstWeeks: vi.fn(getFirstWeeks) };
  await TestBed.configureTestingModule({
    imports: [FirstWeeks],
    providers: [
      provideRouter([]),
      { provide: FirstWeeksApi, useValue: api },
      { provide: TenantStore, useValue: { selectedTenantId: tenant } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FirstWeeks);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, api, tenant };
}

const squash = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();
const lines = (host: ParentNode, selector: string) =>
  [...host.querySelectorAll(selector)].map((node) => squash(node.textContent));

describe('FirstWeeks', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('says what the page is, back to This month', async () => {
    const { host } = await render();

    expect(squash(host.querySelector('h1')?.textContent)).toBe('First weeks');
    expect(squash(host.querySelector('.lede')?.textContent)).toBe(
      'The people who joined TB Gym each week, and what they did in their first four weeks. Counts only, on TB Gym’s calendar.',
    );
    const back = host.querySelector('a.back');
    expect(back?.getAttribute('href')).toBe('/month');
    expect(squash(back?.textContent)).toBe('This month');
  });

  it('draws a row a week, newest first, under the eight columns', async () => {
    const { host } = await render();

    expect(lines(host, 'thead th')).toEqual([
      'Week',
      'Joined',
      'Trained in week 1',
      'Trained on 2 days in week 1',
      'Trained in week 2',
      'Trained in each of weeks 1 to 4',
      'Asked for a plan',
      'Paid',
    ]);
    expect(lines(host, 'tbody th')).toHaveLength(12);
    expect(lines(host, 'tbody th').slice(0, 3)).toEqual([
      'Week of Mon 30 Nov',
      'Week of Mon 23 Nov',
      'Week of Mon 16 Nov',
    ]);
    const counted = host.querySelector('tr[data-week="2026-11-16"]') as HTMLElement;
    expect(lines(counted, 'td')).toEqual([
      '8',
      '5',
      '3',
      '4 so far',
      '2 so far',
      '1 so far',
      '1 so far',
    ]);
    expect(lines(host.querySelector('tr[data-week="2026-11-30"]') as HTMLElement, 'td')).toEqual([
      '6',
      '2 so far',
      '0 so far',
      '0 so far',
      '0 so far',
      '0 so far',
      '0 so far',
    ]);
  });

  it('labels each number for the card it becomes on a phone', async () => {
    const { host } = await render();

    const cells = [...host.querySelectorAll('tr[data-week="2026-11-16"] td')];
    expect(cells.map((cell) => cell.getAttribute('data-label'))).toEqual([
      'Joined',
      'Trained in week 1',
      'Trained on 2 days in week 1',
      'Trained in week 2',
      'Trained in each of weeks 1 to 4',
      'Asked for a plan',
      'Paid',
    ]);
    expect(host.querySelector('table')?.getAttribute('role')).toBe('table');
    expect(host.querySelector('table')?.getAttribute('aria-labelledby')).toBe(
      'first-weeks-heading',
    );
  });

  it('says only "Fewer than 5 joined" or "Nobody joined" across a quiet week', async () => {
    const { host } = await render();

    const fewer = host.querySelector('tr[data-week="2026-11-23"]') as HTMLElement;
    expect(lines(fewer, 'td')).toEqual(['Fewer than 5 joined']);
    expect(fewer.querySelector('td')?.getAttribute('colspan')).toBe('7');
    expect(fewer.querySelector('td')?.hasAttribute('data-label')).toBe(false);
    expect(lines(host.querySelector('tr[data-week="2026-11-09"]') as HTMLElement, 'td')).toEqual([
      'Nobody joined',
    ]);
    expect(squash(host.textContent)).not.toMatch(/%|percent/i);
  });

  it('shows a week’s year when it is not the house’s year', async () => {
    const view = firstWeeksView({ today: '2027-01-02' });
    const { host } = await render(() => of(view));

    expect(lines(host, 'tbody th')[0]).toBe('Week of 30 Nov 2026');
  });

  it('says nobody has joined yet when no week holds anyone', async () => {
    const { host } = await render(() => of(emptyFirstWeeksView()));

    expect(squash(host.querySelector('app-empty-state')?.textContent)).toContain(
      'Nobody has joined yet',
    );
    expect(squash(host.textContent)).toContain(
      'Each week’s new trainees show here once sign-up is open.',
    );
    expect(host.querySelector('table')).toBeNull();
  });

  it('folds how each number is counted, Pro and Max by their one name', async () => {
    const { fixture, host } = await render();

    await toggleFold(fixture, host, 'How these are counted');

    expect(lines(host, '.how dt')).toEqual([
      'Joined',
      'Weeks 1 to 4',
      'Asked for a plan and Paid',
      'So far',
      'Fewer than 5',
      'Nothing else',
    ]);
    const how = squash(host.querySelector('.how')?.textContent);
    expect(how).toContain(
      'An ask for Pro or Max, and money received for one, in their first 28 days.',
    );
    expect(how).toContain(
      'Someone who comes back after leaving counts again in their new week. Someone who left or closed their account stays in theirs.',
    );
    expect(how).toContain(
      'A week with fewer than 5 people shows nothing more, so nobody can be picked out.',
    );
    expect(how).toContain('Only counts. No names, answers, weights, check-ins or notes.');
  });

  it('shows a skeleton while it reads, and offers another try when it fails', async () => {
    const pending = new Subject<TraineeFirstWeeksView>();
    const first = await render(() => pending);
    expect(first.host.querySelector('app-skeleton')).not.toBeNull();
    pending.next(firstWeeksView());
    pending.complete();
    await settle(first.fixture);
    expect(first.host.querySelector('app-skeleton')).toBeNull();
    TestBed.resetTestingModule();

    let calls = 0;
    const { fixture, host, api } = await render(() =>
      calls++ === 0 ? throwError(() => new Error('offline')) : of(firstWeeksView()),
    );
    expect(squash(host.querySelector('[role="alert"]')?.textContent)).toBe(
      'These numbers couldn’t be loaded.',
    );
    expect(host.querySelector('table')).toBeNull();
    press(host, 'Try again');
    await settle(fixture);
    expect(api.getFirstWeeks).toHaveBeenCalledTimes(2);
    expect(host.querySelector('table')).not.toBeNull();
  });

  it('reads the new workspace’s weeks when it changes, dropping a late reply', async () => {
    const late = new Subject<TraineeFirstWeeksView>();
    const answers = [late, of(emptyFirstWeeksView())];
    const { fixture, host, api, tenant } = await render(() => answers.shift());

    tenant.set('other');
    await settle(fixture);
    late.next(firstWeeksView());
    await settle(fixture);

    expect(api.getFirstWeeks).toHaveBeenCalledTimes(2);
    expect(squash(host.textContent)).toContain('Nobody has joined yet');
  });
});
