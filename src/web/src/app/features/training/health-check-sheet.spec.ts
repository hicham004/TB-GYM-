import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { settle } from '../../../testing/dom';
import { HealthCheckSheet } from './health-check-sheet';

@Component({
  imports: [HealthCheckSheet],
  template: `<app-health-check-sheet (done)="done = done + 1" />`,
})
class Host {
  done = 0;
}

async function render() {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  document.body.appendChild(fixture.nativeElement);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const groups = () => Array.from(host.querySelectorAll<HTMLFieldSetElement>('fieldset'));
  const answer = async (index: number, value: 'yes' | 'no') => {
    groups()[index].querySelector<HTMLInputElement>(`input[value="${value}"]`)!.click();
    await settle(fixture);
  };
  const buttons = () => Array.from(host.querySelectorAll<HTMLButtonElement>('button'));
  const press = async (label: string) => {
    const target = buttons().find((button) => textOf(button) === label);
    if (!target) throw new Error(`No "${label}" button.`);
    target.click();
    await settle(fixture);
  };
  return { fixture, host, groups, answer, buttons, press };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('HealthCheckSheet (the trainee fix plan’s CX15)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    TestBed.resetTestingModule();
  });

  it('says plan-final’s words in order, each question a group of Yes and No with nothing picked', async () => {
    const { host, groups, buttons } = await render();

    expect(textOf(host.querySelector('.lede'))).toBe(
      'Three questions. Only the date stays on this phone.',
    );
    expect(groups().map((group) => textOf(group.querySelector('legend')))).toEqual([
      'Has a doctor told you to exercise only with medical supervision, or to be careful because of your heart, blood pressure, diabetes or kidneys?',
      'Do you get chest pain, dizziness, fainting or unusual breathlessness when you’re active?',
      'Are you pregnant, or recovering from an illness, injury or operation?',
    ]);
    for (const group of groups()) {
      const radios = Array.from(group.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
      expect(radios.map((radio) => textOf(radio.closest('label')))).toEqual(['Yes', 'No']);
      expect(radios.every((radio) => !radio.checked)).toBe(true);
      expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
    }
    expect(new Set(groups().map((group) => group.querySelector('input')!.name)).size).toBe(3);
    expect(buttons().map(textOf)).toEqual(['Continue']);
    expect(host.textContent).not.toContain('PAR-Q');
  });

  it('says “Answer all three questions first.” under the first left, and puts focus there', async () => {
    const { fixture, host, groups, answer, press } = await render();

    await answer(0, 'no');
    await press('Continue');

    const missing = host.querySelectorAll('.missing');
    expect(missing).toHaveLength(1);
    expect(textOf(missing[0])).toBe('Answer all three questions first.');
    expect(groups()[1].contains(missing[0])).toBe(true);
    expect(groups()[1].getAttribute('aria-describedby')).toBe(missing[0].id);
    expect(document.activeElement).toBe(groups()[1].querySelector('input[value="yes"]'));
    expect(fixture.componentInstance.done).toBe(0);

    await answer(1, 'no');
    expect(host.querySelector('.missing')).toBeNull();
    await press('Continue');
    expect(textOf(host.querySelector('.missing'))).toBe('Answer all three questions first.');
    expect(groups()[2].contains(host.querySelector('.missing'))).toBe(true);
  });

  it('goes on with three No', async () => {
    const { fixture, answer, press } = await render();
    for (const index of [0, 1, 2]) await answer(index, 'no');
    await press('Continue');
    expect(fixture.componentInstance.done).toBe(1);
  });

  it('stops on Yes to the second question, whatever the others say: only “My doctor has cleared me” goes on', async () => {
    const { fixture, host, answer, buttons, press } = await render();
    await answer(0, 'yes');
    await answer(1, 'yes');
    await answer(2, 'yes');
    await press('Continue');

    const state = host.querySelector<HTMLElement>('.state')!;
    expect(textOf(state)).toBe(
      'Please don’t start yet. Chest pain, dizziness or fainting when you’re active needs a doctor’s check before any exercise, even an easy one. When your doctor says you can train, tap My doctor has cleared me. Your week will be here.',
    );
    expect(textOf(state.querySelector('strong'))).toBe('My doctor has cleared me');
    expect(state.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(state);
    expect(buttons().map(textOf)).toEqual(['My doctor has cleared me']);
    expect(fixture.componentInstance.done).toBe(0);

    await press('My doctor has cleared me');
    expect(fixture.componentInstance.done).toBe(1);
  });

  it('stops on Yes to the second question alone too', async () => {
    const { host, answer, buttons, press } = await render();
    await answer(0, 'no');
    await answer(1, 'yes');
    await answer(2, 'no');
    await press('Continue');
    expect(textOf(host.querySelector('.state'))).toContain('Please don’t start yet.');
    expect(buttons().map(textOf)).toEqual(['My doctor has cleared me']);
  });

  for (const yes of [0, 2]) {
    it(`asks for a doctor’s word on Yes to question ${yes + 1} alone: “My doctor said yes”`, async () => {
      const { fixture, host, answer, buttons, press } = await render();
      for (const index of [0, 1, 2]) await answer(index, index === yes ? 'yes' : 'no');
      await press('Continue');

      const state = host.querySelector<HTMLElement>('.state')!;
      expect(textOf(state)).toBe(
        'Check with your doctor before you start. If they say yes, start at an easy pace and build up slowly.',
      );
      expect(document.activeElement).toBe(state);
      expect(buttons().map(textOf)).toEqual(['My doctor said yes']);
      await press('My doctor said yes');
      expect(fixture.componentInstance.done).toBe(1);
    });
  }

  it('takes the state away and brings Continue back when an answer changes', async () => {
    const { host, answer, buttons, press } = await render();
    for (const index of [0, 1, 2]) await answer(index, index === 1 ? 'yes' : 'no');
    await press('Continue');
    expect(host.querySelector('.state')).not.toBeNull();

    await answer(1, 'no');
    expect(host.querySelector('.state')).toBeNull();
    expect(buttons().map(textOf)).toEqual(['Continue']);
  });

  it('draws Continue filled and the doctor’s buttons outlined, all 48 px; each answer at least 48 px', async () => {
    const { host, answer, buttons, press } = await render();
    expect(buttons()[0].classList).toContain('tb-button--filled');
    expect(buttons()[0].classList).toContain('tb-button--touch');

    for (const index of [0, 1, 2]) await answer(index, index === 0 ? 'yes' : 'no');
    await press('Continue');
    expect(buttons()[0].classList).toContain('tb-button--outlined');
    expect(buttons()[0].classList).not.toContain('tb-button--filled');
    expect(buttons()[0].classList).toContain('tb-button--touch');

    for (const index of [0, 1, 2]) await answer(index, index === 1 ? 'yes' : 'no');
    await press('Continue');
    expect(buttons()[0].classList).toContain('tb-button--outlined');
    expect(buttons()[0].classList).toContain('tb-button--touch');

    const label = host.querySelector<HTMLElement>('label.answer')!;
    expect(getComputedStyle(label).minBlockSize || getComputedStyle(label).minHeight).toBe('48px');
  });
});
