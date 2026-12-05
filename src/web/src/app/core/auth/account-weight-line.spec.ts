import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountWeightLine } from './account-weight-line';
import { AuthStore } from './auth.store';

/** Hide my weight line (trainee fix plan CX42d, PRG-016): read from the account in the session, saved through it. */
describe('AccountWeightLine', () => {
  afterEach(() => TestBed.resetTestingModule());

  function configure(user: { id: string; hidesWeightLine: boolean } | null) {
    const account = signal(user);
    const updateWeightLine = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
      providers: [{ provide: AuthStore, useValue: { user: account, updateWeightLine } }],
    });
    return { account, updateWeightLine, line: TestBed.inject(AccountWeightLine) };
  }

  it('reads the account’s wish, and shows the line while nobody is signed in', () => {
    const { account, line } = configure(null);
    expect(line.hidden()).toBe(false);

    account.set({ id: 'user-nour', hidesWeightLine: true });
    expect(line.hidden()).toBe(true);
    account.set({ id: 'user-nour', hidesWeightLine: false });
    expect(line.hidden()).toBe(false);
  });

  it('saves through the account’s one queue for personal settings, and a refusal reaches the caller', async () => {
    const { updateWeightLine, line } = configure({ id: 'user-nour', hidesWeightLine: false });

    await line.save(true);
    expect(updateWeightLine).toHaveBeenCalledWith(true);

    updateWeightLine.mockImplementationOnce(() => Promise.reject(new Error('refused')));
    await expect(line.save(false)).rejects.toThrow('refused');
  });
});
