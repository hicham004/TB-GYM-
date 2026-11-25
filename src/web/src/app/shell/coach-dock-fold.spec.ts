import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoachDockFold } from './coach-dock-fold';

const KEY = 'tb-gym.coach-dock';

describe('CoachDockFold (UI plan R9.1c)', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('keeps nothing until the coach chooses, so the dock follows the window', () => {
    expect(TestBed.inject(CoachDockFold).kept()).toBeNull();
  });

  it('reads the choice this device kept, open or folded', () => {
    localStorage.setItem(KEY, 'folded');
    expect(TestBed.inject(CoachDockFold).kept()).toBe('folded');
    TestBed.resetTestingModule();

    localStorage.setItem(KEY, 'open');
    expect(TestBed.inject(CoachDockFold).kept()).toBe('open');
  });

  it('takes anything else kept under its name as no choice', () => {
    localStorage.setItem(KEY, 'closed');
    expect(TestBed.inject(CoachDockFold).kept()).toBeNull();
  });

  it('keeps a new choice at once and for the next start', () => {
    const fold = TestBed.inject(CoachDockFold);

    fold.keep('folded');
    expect(fold.kept()).toBe('folded');
    expect(localStorage.getItem(KEY)).toBe('folded');

    fold.keep('open');
    expect(fold.kept()).toBe('open');
    expect(localStorage.getItem(KEY)).toBe('open');
  });

  it('starts with no choice where storage cannot be read, and never throws', () => {
    localStorage.setItem(KEY, 'folded');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    expect(TestBed.inject(CoachDockFold).kept()).toBeNull();
  });

  it('still changes the dock for this app load where storage cannot be written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    const fold = TestBed.inject(CoachDockFold);

    expect(() => fold.keep('folded')).not.toThrow();
    expect(fold.kept()).toBe('folded');
  });

  it('touches no storage in the build-time render', () => {
    const read = vi.spyOn(Storage.prototype, 'getItem');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    const fold = TestBed.inject(CoachDockFold);

    fold.keep('folded');

    expect(fold.kept()).toBe('folded');
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});
