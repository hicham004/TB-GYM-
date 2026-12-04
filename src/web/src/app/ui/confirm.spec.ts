import { Component, inject, TemplateRef, viewChild, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { press, query, settle } from '../../testing/dom';
import { UiConfirm } from './confirm';
import { UiDialog } from './dialog';

@Component({
  imports: [UiConfirm],
  template: `
    <app-confirm
      message="Cancel this program? Maya keeps the workouts she has done."
      confirmLabel="Cancel program"
      cancelLabel="Keep program"
      (answer)="answers.push($event)"
    />
  `,
})
class Inline {
  readonly answers: boolean[] = [];
}

@Component({
  imports: [UiConfirm],
  template: `
    <app-confirm
      size="touch"
      message="It runs 2 weeks, from today until Fri 27 Nov."
      note="You’re over 45 and new to hard training."
      confirmLabel="Start program"
      cancelLabel="Not now"
    />
  `,
})
class WithNote {}

@Component({
  imports: [UiConfirm],
  template: `
    <app-confirm
      size="touch"
      message="3 of 4 sets logged. You can’t change this workout afterwards."
      confirmLabel="Confirm finish"
      cancelLabel="Keep training"
    />
  `,
})
class Touch {}

@Component({
  imports: [UiConfirm],
  template: `
    <app-confirm
      size="touch"
      tone="danger"
      message="Its 3 logged sets go with it. It won’t be in your history."
      confirmLabel="Discard workout"
      cancelLabel="Keep training"
      (answer)="answers.push($event)"
    />
  `,
})
class Danger {
  readonly answers: boolean[] = [];
}

@Component({
  imports: [UiConfirm],
  template: `
    <button type="button" (click)="ask()">Remove Lea</button>
    <ng-template #question let-dialog>
      <app-confirm
        message="Remove Lea from the team? Her clients move to you."
        confirmLabel="Remove"
        cancelLabel="Keep Lea"
        (answer)="dialog.close($event)"
      />
    </ng-template>
  `,
})
class Asking {
  private readonly dialogs = inject(UiDialog);
  private readonly question = viewChild.required<TemplateRef<unknown>>('question');
  /** What each dialog resolved to, in order. */
  readonly results: unknown[] = [];

  ask(): void {
    this.dialogs
      .open<boolean>(this.question(), { title: 'Remove Lea?' })
      .closed.subscribe((answer) => this.results.push(answer));
  }
}

async function render<T>(component: Type<T>) {
  await TestBed.configureTestingModule({ imports: [component] }).compileComponents();
  const fixture = TestBed.createComponent(component);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

const words = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim();

describe('UiConfirm', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  it('says what will happen in one sentence, the safe answer first as text and the one that acts last, filled', async () => {
    const { host } = await render(Inline);

    const message = query<HTMLElement>(host, 'p.message');
    expect(words(message)).toBe('Cancel this program? Maya keeps the workouts she has done.');
    // A name in another script reads in its own direction.
    expect(message.getAttribute('dir')).toBe('auto');
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>('.actions button'));
    expect(buttons.map(words)).toEqual(['Keep program', 'Cancel program']);
    expect(buttons.map((button) => button.type)).toEqual(['button', 'button']);
    expect(buttons[0].classList).toContain('tb-button--text');
    expect(buttons[1].classList).toContain('tb-button--filled');
  });

  it('draws an optional second line under the message, and none where it is not set (CX15)', async () => {
    const { host } = await render(WithNote);
    expect(Array.from(host.querySelectorAll('.message')).map(words)).toEqual([
      'It runs 2 weeks, from today until Fri 27 Nov.',
      'You’re over 45 and new to hard training.',
    ]);

    TestBed.resetTestingModule();
    const { host: plain } = await render(Inline);
    expect(Array.from(plain.querySelectorAll('.message')).map(words)).toEqual([
      'Cancel this program? Maya keeps the workouts she has done.',
    ]);
    expect(plain.querySelector('.note')).toBeNull();
  });

  it('draws both answers 48 px high with size touch, on a client’s screen, and keeps the pointer size by default (T5b)', async () => {
    const { host } = await render(Inline);
    const pointer = Array.from(host.querySelectorAll<HTMLButtonElement>('.actions button'));
    expect(pointer.some((answer) => answer.classList.contains('tb-button--touch'))).toBe(false);

    TestBed.resetTestingModule();
    const { host: touchHost } = await render(Touch);
    const answers = Array.from(touchHost.querySelectorAll<HTMLButtonElement>('.actions button'));
    expect(answers.map(words)).toEqual(['Keep training', 'Confirm finish']);
    expect(answers.every((answer) => answer.classList.contains('tb-button--touch'))).toBe(true);
    expect(answers[1].classList).toContain('tb-button--filled');
  });

  it('draws the answer that takes something away in the danger colour, outlined, only when asked (T9c)', async () => {
    const { fixture, host } = await render(Danger);
    const answers = Array.from(host.querySelectorAll<HTMLButtonElement>('.actions button'));
    expect(answers.map(words)).toEqual(['Keep training', 'Discard workout']);
    expect(answers[0].classList).toContain('tb-button--text');
    expect(answers[1].classList).toContain('tb-button--outlined');
    expect(answers[1].classList).toContain('danger');
    expect(answers[1].classList).not.toContain('tb-button--filled');
    expect(answers.every((answer) => answer.classList.contains('tb-button--touch'))).toBe(true);

    press(host, 'Keep training');
    await settle(fixture);
    press(host, 'Discard workout');
    await settle(fixture);
    expect(fixture.componentInstance.answers).toEqual([false, true]);

    // Every other confirmation keeps the filled look.
    TestBed.resetTestingModule();
    const { host: plain } = await render(Inline);
    expect(plain.querySelector('.actions .danger')).toBeNull();
  });

  it('answers false for the safe answer and true for the one that acts', async () => {
    const { fixture, host } = await render(Inline);

    press(host, 'Keep program');
    await settle(fixture);
    press(host, 'Cancel program');
    await settle(fixture);

    expect(fixture.componentInstance.answers).toEqual([false, true]);
  });

  it('resolves its dialog to true or false, and to nothing when the cross closes it', async () => {
    const { fixture, host } = await render(Asking);
    const dialog = () => query<HTMLElement>(document, '[role="dialog"]');

    press(host, 'Remove Lea');
    await settle(fixture);
    expect(words(query(dialog(), 'h2'))).toBe('Remove Lea?');
    press(dialog(), 'Remove');
    await settle(fixture);

    press(host, 'Remove Lea');
    await settle(fixture);
    press(dialog(), 'Keep Lea');
    await settle(fixture);

    press(host, 'Remove Lea');
    await settle(fixture);
    query<HTMLButtonElement>(dialog(), 'button[aria-label="Close"]').click();
    await settle(fixture);

    // The page reads anything but true as the safe answer.
    expect(fixture.componentInstance.results).toEqual([true, false, undefined]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
