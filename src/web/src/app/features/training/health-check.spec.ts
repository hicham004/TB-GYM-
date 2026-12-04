import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientSelfProfile } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { WorkspaceCalendar } from '../../core/tenancy/workspace-calendar';
import { deviceToday } from '../../ui/calendar';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { HealthCheck } from './health-check';

const ACCOUNT = 'account-1';
const KEY = `tb.me:${ACCOUNT}:health-check`;
const TODAY = '2026-11-20';

interface Setup {
  /** The reader's own profile; null for a read that failed. A trainee of the house on Free unless told. */
  readonly profile?: ClientSelfProfile | null;
  /** Whether the open space is TB Gym's own. */
  readonly house?: boolean;
  readonly today?: string;
}

function setup(options: Setup = {}) {
  const tenant = signal<string | null>('tenant-house');
  const membership = signal({ tenantId: 'tenant-house', isHouse: options.house ?? true });
  const profile =
    options.profile === undefined ? finishedProfile({ selfDirected: true }) : options.profile;
  const self = { read: vi.fn(() => Promise.resolve(profile)) };
  const calendar = { resolveToday: vi.fn(() => Promise.resolve(options.today ?? TODAY)) };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: TenantStore,
        useValue: { selectedTenantId: tenant, selectedMembership: membership },
      },
      { provide: ClientSelfStore, useValue: self },
      { provide: WorkspaceCalendar, useValue: calendar },
      { provide: AuthStore, useValue: { user: signal({ id: ACCOUNT }) } },
    ],
  });
  const gate = TestBed.inject(HealthCheck);
  return { gate, self, calendar, tenant, http: TestBed.inject(HttpTestingController) };
}

/** Lets the sheet open, draw and answer. */
async function flush(): Promise<void> {
  for (let round = 0; round < 3; round++) {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.inject(ApplicationRef).tick();
  }
}

const sheet = () => document.querySelector<HTMLElement>('[role="dialog"]');
const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function answerAll(answer: 'yes' | 'no', ...[first, second, third]: ('yes' | 'no')[]) {
  const answers = [first ?? answer, second ?? answer, third ?? answer];
  sheet()!
    .querySelectorAll('fieldset')
    .forEach((group, index) => {
      group.querySelector<HTMLInputElement>(`input[value="${answers[index]}"]`)!.click();
    });
  await flush();
}

function pressIn(container: HTMLElement, label: string): void {
  const target = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) => textOf(button) === label || button.getAttribute('aria-label') === label,
  );
  if (!target) throw new Error(`No "${label}" button.`);
  target.click();
}

/** Every key and value either storage holds. */
function stored(): string {
  const all: string[] = [];
  for (const store of [localStorage, sessionStorage]) {
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index)!;
      all.push(`${key}=${store.getItem(key)}`);
    }
  }
  return all.join('\n');
}

describe('HealthCheck (the trainee fix plan’s CX15)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('asks a trainee with no date kept; three No go on and keep only the house’s today', async () => {
    const { gate, http } = setup();

    const asked = gate.ask();
    await flush();
    expect(textOf(sheet()!.querySelector('.tb-modal__title'))).toBe('Before you start');
    await answerAll('no');
    pressIn(sheet()!, 'Continue');
    await flush();

    await expect(asked).resolves.toBe(true);
    expect(sheet()).toBeNull();
    expect(stored()).toBe(`${KEY}=${TODAY}`);
    http.verify();
  });

  it('stops when the sheet is closed, keeping nothing', async () => {
    const { gate, http } = setup();

    const asked = gate.ask();
    await flush();
    await answerAll('no');
    pressIn(sheet()!, 'Close');
    await flush();

    await expect(asked).resolves.toBe(false);
    expect(stored()).toBe('');
    http.verify();
  });

  it('goes on after a doctor’s word, keeping the date and no word of the answers', async () => {
    const { gate } = setup();

    const asked = gate.ask();
    await flush();
    await answerAll('no', 'yes', 'yes', 'no');
    pressIn(sheet()!, 'Continue');
    await flush();
    pressIn(sheet()!, 'My doctor has cleared me');
    await flush();

    await expect(asked).resolves.toBe(true);
    expect(stored()).toBe(`${KEY}=${TODAY}`);
    expect(stored().split('=')[1]).not.toMatch(/yes|no\b|chest|doctor|stop|check/i);
  });

  it('lets a coach’s client and a Max trainee go on at once, with nothing opened', async () => {
    const client = setup({ profile: finishedProfile({ selfDirected: false }) });
    await expect(client.gate.ask()).resolves.toBe(true);
    expect(sheet()).toBeNull();
    TestBed.resetTestingModule();

    const max = setup({
      profile: finishedProfile({ selfDirected: true, coachedByTheHouse: true }),
    });
    await expect(max.gate.ask()).resolves.toBe(true);
    expect(sheet()).toBeNull();
    expect(max.calendar.resolveToday).not.toHaveBeenCalled();
    expect(stored()).toBe('');
  });

  it('asks a reader whose profile could not be read in TB Gym’s own space, and reads nothing in a coach’s', async () => {
    const house = setup({ profile: null });
    void house.gate.ask();
    await flush();
    expect(sheet()).not.toBeNull();
    pressIn(sheet()!, 'Close');
    await flush();
    TestBed.resetTestingModule();

    const coach = setup({ profile: null, house: false });
    await expect(coach.gate.ask()).resolves.toBe(true);
    expect(sheet()).toBeNull();
    expect(coach.self.read).not.toHaveBeenCalled();
    expect(coach.calendar.resolveToday).not.toHaveBeenCalled();
  });

  describe('the date kept on this phone', () => {
    async function asksWith(kept: string, today: string): Promise<boolean> {
      sessionStorage.setItem(KEY, kept);
      const { gate } = setup({ today });
      const asked = gate.ask();
      await flush();
      const opened = sheet() !== null;
      if (opened) pressIn(sheet()!, 'Close');
      await flush();
      await asked;
      TestBed.resetTestingModule();
      document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
      sessionStorage.clear();
      return opened;
    }

    it('goes on for a date kept 364 days ago, and asks from a year to the day', async () => {
      expect(await asksWith('2025-11-21', TODAY)).toBe(false);
      expect(await asksWith('2025-11-20', TODAY)).toBe(true);
    });

    it('asks for a date after today, or one that is not a day', async () => {
      expect(await asksWith('2026-11-21', TODAY)).toBe(true);
      expect(await asksWith('2026-02-30', TODAY)).toBe(true);
      expect(await asksWith('yes', TODAY)).toBe(true);
    });

    it('asks again from 28 February of the next year for a date kept on 29 February', async () => {
      expect(await asksWith('2028-02-29', '2029-02-27')).toBe(false);
      expect(await asksWith('2028-02-29', '2029-02-28')).toBe(true);
    });

    it('reads it in local storage too, where a kept sign-in keeps it', async () => {
      localStorage.setItem('tb.kept-signed-in', '1');
      localStorage.setItem(KEY, '2026-06-01');
      const { gate } = setup();
      await expect(gate.ask()).resolves.toBe(true);
      expect(sheet()).toBeNull();
    });
  });

  it('asks every time, throws nothing and keeps nothing where the browser refuses storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { gate } = setup();

    for (let round = 0; round < 2; round++) {
      const asked = gate.ask();
      await flush();
      expect(sheet()).not.toBeNull();
      await answerAll('no');
      pressIn(sheet()!, 'Continue');
      await flush();
      await expect(asked).resolves.toBe(true);
    }
    vi.restoreAllMocks();
    expect(stored()).toBe('');
  });

  it('counts a read that runs out as failed: asked, and the phone’s day kept', async () => {
    const { gate } = setup();
    const ranOut = <T>(pending: Promise<T>): Promise<T> => {
      void pending;
      return Promise.reject(new Error('ran out'));
    };

    const asked = gate.ask({ within: ranOut });
    await flush();
    await answerAll('no');
    pressIn(sheet()!, 'Continue');
    await flush();

    await expect(asked).resolves.toBe(true);
    expect(stored()).toBe(`${KEY}=${deviceToday()}`);
  });

  it('draws the sheet dark when asked over the player', async () => {
    const { gate } = setup();
    void gate.ask({ mode: 'dark', closeOnNavigation: false });
    await flush();
    expect(sheet()!.closest('.cdk-overlay-pane')!.getAttribute('data-mode')).toBe('dark');
  });

  describe('the stop line', () => {
    it('is owed after the questions and taken by the next workout handed over, and by no other', async () => {
      const { gate } = setup();
      const asked = gate.ask();
      await flush();
      await answerAll('no');
      pressIn(sheet()!, 'Continue');
      await flush();
      await asked;

      expect(gate.stopLineFor()).toBeNull();
      gate.shown('workout-1');
      expect(gate.stopLineFor()).toBe('workout-1');
      gate.shown('workout-2');
      expect(gate.stopLineFor()).toBe('workout-1');
    });

    it('is not owed after a kept date, nor after the sheet was closed', async () => {
      sessionStorage.setItem(KEY, '2026-06-01');
      const { gate } = setup();
      await gate.ask();
      gate.shown('workout-1');
      expect(gate.stopLineFor()).toBeNull();

      sessionStorage.clear();
      const asked = gate.ask();
      await flush();
      pressIn(sheet()!, 'Close');
      await flush();
      await asked;
      gate.shown('workout-1');
      expect(gate.stopLineFor()).toBeNull();
    });

    it('is forgotten on a space switch and a sign-out', async () => {
      const { gate, tenant } = setup();
      const answer = async () => {
        sessionStorage.clear();
        const asked = gate.ask();
        await flush();
        await answerAll('no');
        pressIn(sheet()!, 'Continue');
        await flush();
        await asked;
        gate.shown('workout-1');
        expect(gate.stopLineFor()).toBe('workout-1');
      };

      await answer();
      tenant.set('tenant-other');
      TestBed.inject(ApplicationRef).tick();
      expect(gate.stopLineFor()).toBeNull();

      tenant.set('tenant-house');
      TestBed.inject(ApplicationRef).tick();
      await answer();
      TestBed.inject(TenantContext).invalidate();
      TestBed.inject(ApplicationRef).tick();
      expect(gate.stopLineFor()).toBeNull();
    });
  });

  it('closes its sheet on a space switch, which stops the start', async () => {
    const { gate, tenant } = setup();
    const asked = gate.ask();
    await flush();
    expect(sheet()).not.toBeNull();

    tenant.set('tenant-other');
    TestBed.inject(ApplicationRef).tick();
    await flush();

    await expect(asked).resolves.toBe(false);
    expect(sheet()).toBeNull();
    expect(stored()).toBe('');
  });
});
