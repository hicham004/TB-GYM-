import { signal } from '@angular/core';
import { vi } from 'vitest';
import { HealthCheck, type HealthCheckOptions } from '../app/features/training/health-check';

/**
 * The health self-check's gate faked for a page's spec (the trainee fix plan's CX15): it answers `answer` (go on by
 * default) and opens nothing, and its stop line belongs to no workout until a test says so. The gate's own rules are
 * `health-check.spec.ts`'s.
 */
export function fakeHealthCheck(answer: boolean | (() => Promise<boolean>) = true) {
  const stopLineFor = signal<string | null>(null);
  const fake = {
    ask: vi.fn((options?: HealthCheckOptions) => {
      void options;
      return typeof answer === 'function' ? answer() : Promise.resolve(answer);
    }),
    shown: vi.fn(),
    close: vi.fn(),
    stopLineFor: stopLineFor.asReadonly(),
    /** Gives the stop line to this workout, as the real gate does once the questions were answered. */
    owe: (workoutId: string | null) => stopLineFor.set(workoutId),
  };
  return { fake, provider: { provide: HealthCheck, useValue: fake } };
}
