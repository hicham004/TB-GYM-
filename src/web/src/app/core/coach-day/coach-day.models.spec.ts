import { describe, expect, it } from 'vitest';
import {
  attentionItem,
  coachTodayHouseView,
  coachTodayView,
  ELIE,
  HADI,
  HADI_BUSINESS,
  KARL,
  LINA,
  MAYA_BUSINESS,
  SARA,
} from '../../../testing/coach-today-fixtures';
import { attentionTag, checkInsToReviewOf, coachDayOf, needsCountOf } from './coach-day.models';

/** UI plan R9.2a: what the coach's day store maps, with Today's own functions. */
describe('coach day models', () => {
  it('counts each client in the queue once, as Today’s greeting does', () => {
    expect(
      needsCountOf([
        attentionItem('UnreadMessages', SARA, { count: 2 }),
        attentionItem('PlanEndingSoon', SARA, { date: '2026-10-03' }),
        attentionItem('RenewalRequested', ELIE),
      ]),
    ).toBe(2);
    expect(needsCountOf([])).toBe(0);
  });

  it('counts a trainee with an ask for a plan, said paid or not, so the house is not all clear (D14)', () => {
    expect(
      needsCountOf([
        attentionItem('PlanAskMoneySent', LINA, { date: '2026-09-30', subjectId: 'ask-lina' }),
        attentionItem('PlanAskWaiting', KARL, { date: '2026-09-28', subjectId: 'ask-karl' }),
      ]),
    ).toBe(2);
    expect(needsCountOf([attentionItem('PlanAskWaiting', KARL)])).toBe(1);
    expect(coachDayOf(coachTodayHouseView()).needsCount).toBe(9);
  });

  it('sums the check-ins waiting for the reader’s review, an item with no count being one', () => {
    expect(
      checkInsToReviewOf([
        attentionItem('CheckInToReview', SARA, { count: 2 }),
        attentionItem('CheckInToReview', ELIE),
        attentionItem('CheckInToReview', HADI, { count: '3' }),
        attentionItem('CheckInOverdue', ELIE, { count: 4 }),
        attentionItem('UnreadMessages', SARA, { count: 5 }),
      ]),
    ).toBe(6);
  });

  it('leaves out a check-in of a client the reader does not coach, which their Check-ins never lists', () => {
    expect(
      checkInsToReviewOf([
        attentionItem('CheckInToReview', MAYA_BUSINESS, { count: 1 }),
        attentionItem('CheckInToReview', HADI_BUSINESS, { count: 2 }),
        attentionItem('CheckInToReview', SARA, { count: 1 }),
      ]),
    ).toBe(1);
  });

  it('says each kind in the tag’s own word, a client without a program New for fourteen days', () => {
    const today = '2026-10-01';
    expect(attentionTag(attentionItem('CheckInToReview', SARA), today)).toBe('Check-in');
    expect(attentionTag(attentionItem('UnreadMessages', SARA), today)).toBe('Message');
    expect(attentionTag(attentionItem('RenewalRequested', SARA), today)).toBe('Renewal');
    expect(attentionTag(attentionItem('PlanEndingSoon', SARA), today)).toBe('Ending soon');
    expect(attentionTag(attentionItem('SessionsRunningOut', SARA), today)).toBe('Sessions');
    expect(attentionTag(attentionItem('WeekNotShared', SARA), today)).toBe('Program');
    expect(attentionTag(attentionItem('MissedSessions', SARA), today)).toBe('Missed');
    expect(attentionTag(attentionItem('CheckInOverdue', SARA), today)).toBe('Overdue');
    expect(attentionTag(attentionItem('NoPlan', SARA), today)).toBe('New');
    expect(attentionTag(attentionItem('WeightsToApply', SARA), today)).toBe('Weights');
    // The house's money asks (D14), whenever the trainee asked.
    expect(attentionTag(attentionItem('PlanAskMoneySent', LINA), today)).toBe('Payment');
    expect(attentionTag(attentionItem('PlanAskWaiting', LINA), today)).toBe('Plan ask');
    expect(attentionTag(attentionItem('PlanAskWaiting', LINA, { date: '2026-09-01' }), today)).toBe(
      'Plan ask',
    );
    expect(attentionTag(attentionItem('NoProgram', SARA, { date: '2026-09-18' }), today)).toBe(
      'New',
    );
    expect(attentionTag(attentionItem('NoProgram', SARA, { date: '2026-09-17' }), today)).toBe(
      'Program',
    );
    expect(attentionTag(attentionItem('NoProgram', SARA), today)).toBe('Program');
  });

  it('takes the queue’s first row as the server ranked it, whose and what', () => {
    const view = coachTodayView({
      attention: [
        attentionItem('UnreadMessages', SARA, { count: 2, subjectId: 'conv-sara' }),
        attentionItem('CheckInToReview', ELIE, { count: 1 }),
      ],
    });
    expect(coachDayOf(view).next).toEqual({
      key: 'UnreadMessages:c-sara',
      kind: 'UnreadMessages',
      clientId: 'c-sara',
      name: 'Sara Mansour',
      firstName: 'Sara',
      tag: 'Message',
      count: 2,
      withheld: false,
    });
  });

  it('takes the house’s money said sent as the first row, never withheld from the Owner (D14)', () => {
    expect(coachDayOf(coachTodayHouseView()).next).toEqual({
      key: 'PlanAskMoneySent:c-lina',
      kind: 'PlanAskMoneySent',
      clientId: 'c-lina',
      name: 'Lina Saab',
      firstName: 'Lina',
      tag: 'Payment',
      count: 0,
      withheld: false,
    });
  });
});
