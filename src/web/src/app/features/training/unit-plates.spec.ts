import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import type { TrainingLoadUnit } from '../../core/api/generated';
import { button, press, settle } from '../../../testing/dom';
import { UnitPlates } from './unit-plates';

@Component({
  imports: [UnitPlates],
  template: `<app-unit-plates (answer)="answers.update((list) => [...list, $event])" />`,
})
class Host {
  readonly answers = signal<readonly TrainingLoadUnit[]>([]);
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

const textOf = (element: Element | null) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** "kg or lb?" at the first weighted set (TRN-016, the coachless plan's CX01). */
describe('UnitPlates', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('offers two plates, each a button named by its stamp alone, between the question’s two lines', async () => {
    const { host } = await render();

    const plates = Array.from(host.querySelectorAll('button'));
    expect(plates.map((plate) => textOf(plate))).toEqual(['20 kg', '45 lb']);
    for (const plate of plates) {
      expect(plate.type).toBe('button');
      // The drawn disc is decoration: the stamp is the button's whole name.
      expect(plate.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(plate.hasAttribute('aria-label')).toBe(false);
    }
    const lines = Array.from(host.querySelectorAll('p')).map((line) => textOf(line));
    expect(lines).toEqual(['Pick what your gym’s plates say.', 'Change it any time on Me.']);
  });

  it('answers with the unit of the plate pressed', async () => {
    const { fixture, host } = await render();

    press(host, '45 lb');
    await settle(fixture);
    press(host, '20 kg');
    await settle(fixture);

    expect(fixture.componentInstance.answers()).toEqual(['Pound', 'Kilogram']);
    expect(button(host, '20 kg').dataset['unit']).toBe('Kilogram');
  });
});
