import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  UrlTree,
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
} from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import type { ClientSelfProfile } from '../../core/api/api.models';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { FULL_SCREEN, REDESIGNED } from '../../core/theme/redesigned-route';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { FirstRunPage } from './first-run';
import { firstRunGuard, firstRunRoutes } from './first-run.routes';

async function guard(profile: ClientSelfProfile | null): Promise<true | string> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ClientSelfStore, useValue: { read: vi.fn(() => Promise.resolve(profile)) } },
    ],
  });
  const answer = await TestBed.runInInjectionContext(() =>
    firstRunGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  );
  return answer instanceof UrlTree ? answer.toString() : (answer as true);
}

describe('the first run’s route (CX13c)', () => {
  it('is full screen, follows the person’s mode and is titled for their first week', async () => {
    expect(firstRunRoutes).toHaveLength(1);
    const [page] = firstRunRoutes;
    expect(page.path).toBe('');
    expect(page.canActivate).toEqual([firstRunGuard]);
    expect(page.data).toEqual({ ...FULL_SCREEN, ...REDESIGNED });
    expect(page.title).toBe('Your first week | TB Gym');
    expect(await (page.loadComponent as () => Promise<unknown>)()).toBe(FirstRunPage);
  });

  it('lets in a trainee of TB Gym’s own space whom Max does not coach', async () => {
    expect(await guard(finishedProfile({ selfDirected: true }))).toBe(true);
  });

  it('sends a Max trainee, a coach’s client and an unread profile to Today', async () => {
    expect(await guard(finishedProfile({ selfDirected: true, coachedByTheHouse: true }))).toBe('/');
    expect(await guard(finishedProfile())).toBe('/');
    expect(await guard(null)).toBe('/');
  });
});
