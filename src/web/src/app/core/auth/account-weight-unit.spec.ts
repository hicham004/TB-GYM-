import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BodyweightUnit, CurrentUser } from '../api/api.models';
import { AccountWeightUnit } from './account-weight-unit';
import { AuthStore } from './auth.store';

const rana: CurrentUser = {
  id: 'user-rana',
  email: 'rana@example.test',
  displayName: 'Rana Saleh',
  preferredCulture: 'en-LB',
  preferredThemeMode: 'system',
  preferredWeightUnit: 'Kilogram',
  weightUnitChosen: false,
  hidesWeightLine: false,
  emailConfirmed: true,
  roles: [],
};

/** An AuthStore whose save answers with the account, the unit chosen, once `answer` is called. */
function configure(account: CurrentUser | null = rana) {
  const user = signal<CurrentUser | null>(account);
  const answers: { unit: BodyweightUnit; resolve: () => void; reject: (error: unknown) => void }[] =
    [];
  const updateWeightUnit = vi.fn(
    (unit: BodyweightUnit) =>
      new Promise<void>((resolve, reject) => {
        answers.push({
          unit,
          resolve: () => {
            user.update((current) =>
              current ? { ...current, preferredWeightUnit: unit, weightUnitChosen: true } : current,
            );
            resolve();
          },
          reject,
        });
      }),
  );
  TestBed.configureTestingModule({
    providers: [{ provide: AuthStore, useValue: { user, updateWeightUnit } }],
  });
  return { user, updateWeightUnit, answers, units: TestBed.inject(AccountWeightUnit) };
}

const settle = async () => {
  for (let turn = 0; turn < 4; turn++) await Promise.resolve();
};

describe('AccountWeightUnit', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('reads no unit while the account never chose one, even on its kilograms default', () => {
    const { units } = configure();
    expect(units.chosen()).toBeNull();
  });

  it('reads the unit once it was chosen, and none while nobody is signed in', () => {
    expect(
      configure({ ...rana, preferredWeightUnit: 'Pound', weightUnitChosen: true }).units.chosen(),
    ).toBe('Pound');
    TestBed.resetTestingModule();
    expect(configure(null).units.chosen()).toBeNull();
  });

  it('saves the first pick in a workout as the account’s, once, however quickly the next tap comes', async () => {
    const { units, updateWeightUnit, answers } = configure();
    units.adopt('Pound');
    units.adopt('Kilogram');
    expect(updateWeightUnit).toHaveBeenCalledTimes(1);
    expect(updateWeightUnit).toHaveBeenCalledWith('Pound');
    answers[0].resolve();
    await settle();
    expect(units.chosen()).toBe('Pound');
    units.adopt('Kilogram');
    expect(updateWeightUnit).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for a pick once the account chose, or while nobody is signed in', () => {
    const chosen = configure({ ...rana, weightUnitChosen: true });
    chosen.units.adopt('Pound');
    expect(chosen.updateWeightUnit).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const nobody = configure(null);
    nobody.units.adopt('Pound');
    expect(nobody.updateWeightUnit).not.toHaveBeenCalled();
  });

  it('keeps a failed first save quiet and lets a later pick try again', async () => {
    const { units, updateWeightUnit, answers } = configure();
    units.adopt('Pound');
    answers[0].reject(new Error('offline'));
    await settle();
    expect(units.chosen()).toBeNull();
    units.adopt('Kilogram');
    expect(updateWeightUnit).toHaveBeenCalledTimes(2);
    expect(updateWeightUnit).toHaveBeenLastCalledWith('Kilogram');
  });

  it('sends an answered unit while none was chosen, even the kilograms the account already holds', async () => {
    const { units, updateWeightUnit, answers } = configure();
    const saved = units.save('Kilogram');
    expect(updateWeightUnit).toHaveBeenCalledWith('Kilogram');
    answers[0].resolve();
    await saved;
    expect(units.chosen()).toBe('Kilogram');
  });

  it('sends nothing for an answered unit already chosen, and a changed one goes out', async () => {
    const { units, updateWeightUnit } = configure({ ...rana, weightUnitChosen: true });
    await units.save('Kilogram');
    expect(updateWeightUnit).not.toHaveBeenCalled();
    void units.save('Pound');
    expect(updateWeightUnit).toHaveBeenCalledWith('Pound');
  });

  it('passes a failed answered save to the caller', async () => {
    const { units, answers } = configure();
    const saved = units.save('Pound');
    answers[0].reject(new Error('offline'));
    await expect(saved).rejects.toThrow('offline');
  });
});
