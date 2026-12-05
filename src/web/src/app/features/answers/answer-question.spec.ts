import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import type { TraineeAnswers } from '../../core/api/api.models';
import { settle } from '../../../testing/dom';
import { AnswerQuestion } from './answer-question';
import { NO_ANSWERS, type AnswerQuestionKey } from './answers.models';

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function render(
  question: AnswerQuestionKey,
  answers: TraineeAnswers = NO_ANSWERS,
  options: { weekStartsOn?: string; label?: string } = {},
) {
  TestBed.configureTestingModule({ imports: [AnswerQuestion] });
  const fixture = TestBed.createComponent(AnswerQuestion);
  fixture.componentRef.setInput('question', question);
  fixture.componentRef.setInput('answers', answers);
  if (options.weekStartsOn) fixture.componentRef.setInput('weekStartsOn', options.weekStartsOn);
  if (options.label) fixture.componentRef.setInput('label', options.label);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    /** The draft as the host holds it now. */
    answers: () => fixture.componentInstance.answers(),
    choices: () => Array.from(host.querySelectorAll<HTMLButtonElement>('button.choice')),
    letters: () => Array.from(host.querySelectorAll<HTMLButtonElement>('button.letter')),
  };
}

describe('AnswerQuestion', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('lists how long they trained as large rows, the current one pressed, a tap writing the draft', async () => {
    const view = await render('experience', { ...NO_ANSWERS, experience: 'UnderAYear' });

    expect(view.choices().map(textOf)).toEqual([
      'Never, or not for years',
      'Under a year',
      'One to three years',
      'More than three years',
    ]);
    expect(view.choices().map((choice) => choice.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
      'false',
    ]);
    const group = view.host.querySelector('[role="group"]')!;
    expect(group.getAttribute('aria-label')).toBe('How long have you trained?');

    view.choices()[3].click();
    await settle(view.fixture);
    expect(view.answers().experience).toBe('MoreThanThreeYears');
    expect(view.choices()[3].getAttribute('aria-pressed')).toBe('true');
    expect(view.choices()[1].getAttribute('aria-pressed')).toBe('false');
    // The other answers are left as they were.
    expect(view.answers()).toEqual({ ...NO_ANSWERS, experience: 'MoreThanThreeYears' });
  });

  it('lists where they train and what they want, nothing pressed while unanswered', async () => {
    const place = await render('place');
    expect(place.choices().map(textOf)).toEqual([
      'A gym',
      'At home, with dumbbells',
      'At home, with nothing',
    ]);
    expect(place.choices().every((choice) => choice.getAttribute('aria-pressed') === 'false')).toBe(
      true,
    );
    place.choices()[2].click();
    await settle(place.fixture);
    expect(place.answers().place).toBe('HomeWithNothing');
    TestBed.resetTestingModule();

    const goal = await render(
      'goal',
      { ...NO_ANSWERS, goal: 'GetStronger' },
      { label: 'You want' },
    );
    expect(goal.choices().map(textOf)).toEqual([
      'Lose fat',
      'Build muscle',
      'Get stronger',
      'Feel fitter',
    ]);
    expect(goal.host.querySelector('[role="group"]')!.getAttribute('aria-label')).toBe('You want');
    goal.choices()[0].click();
    await settle(goal.fixture);
    expect(goal.answers().goal).toBe('LoseFat');
  });

  it('asks the days on the week’s bar, its letters in the house’s order and picked by tap', async () => {
    const view = await render('days', NO_ANSWERS, { weekStartsOn: 'Saturday' });

    expect(textOf(view.host.querySelector('.help'))).toBe(
      'Tap two or more. You can move them any week.',
    );
    expect(view.letters().map((letter) => letter.getAttribute('aria-label'))).toEqual([
      'Saturday',
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
    ]);
    expect(view.host.querySelector('[role="toolbar"]')!.getAttribute('aria-label')).toBe(
      'Which days suit you?',
    );
    expect(view.host.querySelectorAll('.plate')).toHaveLength(0);
    expect(view.host.querySelector('.line')!.textContent).toBe('');

    view.letters()[5].click();
    await settle(view.fixture);
    expect(view.answers().days).toEqual(['Thursday']);
    expect(textOf(view.host.querySelector('.line'))).toBe('Pick a second day: two days at least.');

    view.letters()[0].click();
    await settle(view.fixture);
    // The week's order, Saturday first, with a pair of plates a day picked.
    expect(view.answers().days).toEqual(['Saturday', 'Thursday']);
    expect(textOf(view.host.querySelector('.line'))).toBe('Saturday and Thursday.');
    expect(view.host.querySelectorAll('.plate')).toHaveLength(4);
    expect(view.letters()[0].getAttribute('aria-pressed')).toBe('true');
    expect(view.host.querySelector('.line')!.getAttribute('aria-live')).toBe('polite');
  });

  it('starts the bar from the days kept, and a tap takes one off', async () => {
    const view = await render('days', {
      ...NO_ANSWERS,
      days: ['Monday', 'Wednesday', 'Friday'],
      daysPerWeek: 3,
    });
    expect(
      view.letters().filter((letter) => letter.getAttribute('aria-pressed') === 'true'),
    ).toHaveLength(3);
    expect(textOf(view.host.querySelector('.line'))).toBe('Monday, Wednesday, and Friday.');

    view.letters()[2].click();
    await settle(view.fixture);
    expect(view.answers().days).toEqual(['Monday', 'Friday']);
  });
});
