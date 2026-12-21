import { describe, expect, it } from 'vitest';
import type { SetPrescriptionView, TrainingSessionView } from '../../core/api/generated';
import { COACH_TODAY } from '../../../testing/coach-today-fixtures';
import {
  cancelledBlock,
  completedBlock,
  endedBlock,
  planClosedBlock,
  plannedBlock,
  programBlock,
  programWeek,
  runningBlock,
} from '../../../testing/client-program-fixtures';
import {
  blockCard,
  exerciseLines,
  focusBlockId,
  markTone,
  otherBlocks,
  programMenu,
  setLines,
  type ProgramContext,
} from './client-program.models';

const context: ProgramContext = { locale: 'en-US', today: COACH_TODAY, firstName: 'Maya' };

describe('which program the page opens on', () => {
  it('opens on the one running, whatever order they come in', () => {
    const blocks = [plannedBlock(), runningBlock(), completedBlock()];

    expect(focusBlockId(blocks)).toBe('block-lean');
  });

  it('opens on the one starting soonest when none is running', () => {
    const later = plannedBlock({ id: 'later', start: '2026-12-07' });
    const sooner = plannedBlock({ id: 'sooner', start: '2026-10-26' });

    expect(focusBlockId([later, completedBlock(), sooner])).toBe('sooner');
  });

  it('does not take a program past its last day for the one running', () => {
    // The server sends newest first; an old program that never closed is still "active" on paper.
    expect(focusBlockId([runningBlock(), endedBlock()])).toBe('block-lean');
    expect(focusBlockId([endedBlock(), completedBlock()])).toBe('block-phase-1');
  });

  it('opens on the newest that ended when nothing is running or coming', () => {
    // The server sends newest first, so the first is the newest.
    expect(focusBlockId([completedBlock(), cancelledBlock()])).toBe('block-first');
    expect(focusBlockId([])).toBeNull();
  });
});

describe('the running program in coach words', () => {
  const card = blockCard(runningBlock(), context);

  it('says where it stands: the week, the dates, the workouts done and the misses', () => {
    expect(card).toMatchObject({
      name: 'Lean & Strong · Phase 2',
      eyebrow: 'Week 3 of 6',
      pill: { label: 'Week 3 of 6', tone: 'success' },
      currentWeek: 3,
      openWeek: 3,
      weekCount: 6,
      sessionCount: 24,
      doneCount: 9,
      missedCount: 1,
      terminal: false,
    });
    expect(card.facts).toEqual([
      { text: 'Mon 14 Sep – Sun 25 Oct', warm: false },
      { text: '9 of 24 workouts done', warm: false },
      { text: '1 missed', warm: true },
    ]);
  });

  it('carries the token its changes send back, and never shows a raw date', () => {
    expect(card.version).toBe(4);
    const text = JSON.stringify([card.eyebrow, card.facts, card.weeks.map((week) => week.range)]);
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it('names a week, its days and how far it has got', () => {
    const [first, second, third, fourth] = card.weeks;

    expect(first).toMatchObject({
      title: 'Week 1',
      range: '14–20 Sep',
      summary: '4 of 4 done',
      fill: 100,
    });
    expect(second).toMatchObject({ summary: '3 of 4 done', missed: 1, fill: 75 });
    // A range that crosses a month says both.
    expect(third).toMatchObject({
      title: 'Week 3',
      range: '28 Sep – 4 Oct',
      isCurrent: true,
      summary: '2 of 4 done',
      done: 2,
    });
    // A week that has not begun counts its sessions instead of "0 of 4 done".
    expect(fourth).toMatchObject({ range: '5–11 Oct', isCurrent: false, summary: '4 workouts' });
    expect(card.weeks.filter((week) => week.isCurrent).map((week) => week.number)).toEqual([3]);
  });

  it('marks each workout by what the server says, in words as well as marks', () => {
    const week = card.weeks[2];

    expect(
      week.sessions.map((session) => [session.name, session.day, session.mark, session.markLabel]),
    ).toEqual([
      ['Lower A', 'Mon 28 Sep', 'done', 'Done'],
      ['Upper A', 'Tue 29 Sep', 'done', 'Done'],
      ['Lower B', 'Thu 1 Oct', 'today', 'Today'],
      ['Upper B', 'Fri 2 Oct', 'upcoming', 'Upcoming'],
    ]);
    expect(week.sessions[0].detail).toBe('4 exercises · 12 sets');
    expect(card.weeks[1].sessions[2]).toMatchObject({ mark: 'missed', markLabel: 'Missed' });
  });

  it('keeps the workout of a session that was started, and none for one that was not', () => {
    const sessions = card.weeks[2].sessions;

    expect(sessions[0].workoutId).toBe('block-lean-w31');
    expect(sessions[2].workoutId).toBeNull();
    expect(card.started).toBe(true);
    expect(card.inProgress).toBe(false);
  });

  it('tells a week shared but still locked from one the coach has not shared', () => {
    const [, , , locked, unshared] = card.weeks;

    expect(locked).toMatchObject({ share: 'locked', shareLabel: 'Shared · opens Mon 5 Oct' });
    expect(card.weeks[0]).toMatchObject({ share: 'shared', shareLabel: 'Shared' });
    expect(unshared).toMatchObject({
      share: 'unshared',
      shareLabel: 'Not shared',
      range: '12–18 Oct',
    });
    // Nobody could train it, so its sessions are neither missed nor upcoming.
    expect(unshared.sessions.map((session) => [session.mark, session.markLabel])).toEqual(
      Array(4).fill(['unshared', 'Not shared']),
    );
  });

  it('shows a workout the client did late, with the day, and one started late (TRN-020 v2)', () => {
    const week = programWeek('late', '2026-09-14', 1, ['Completed', 'InProgress', 'Completed']);
    const late = programBlock(
      [
        {
          ...week,
          sessions: [
            { ...week.sessions[0], startedOn: '2026-09-16', isLate: true },
            { ...week.sessions[1], startedOn: '2026-09-17', isLate: true },
            { ...week.sessions[2], startedOn: '2026-09-17', isLate: false },
          ],
        },
      ],
      { id: 'late', currentWeekNumber: 1 },
    );

    const sessions = blockCard(late, context).weeks[0].sessions;
    expect(sessions.map((session) => [session.mark, session.markLabel, session.detail])).toEqual([
      ['done', 'Done late', '4 exercises · 12 sets · done Wed 16 Sep'],
      ['progress', 'In progress', '4 exercises · 12 sets · started Thu 17 Sep'],
      ['done', 'Done', '4 exercises · 12 sets'],
    ]);
  });

  it('notices a workout that is open right now', () => {
    const open = programBlock(
      [programWeek('b', '2026-09-14', 1, ['Completed', 'InProgress', 'Upcoming', 'Upcoming'])],
      { id: 'b', currentWeekNumber: 1 },
    );

    expect(blockCard(open, context)).toMatchObject({ inProgress: true, started: true });
    expect(blockCard(open, context).weeks[0].sessions[1]).toMatchObject({
      mark: 'progress',
      markLabel: 'In progress',
    });
  });
});

describe('a program that has not started, or has ended', () => {
  it('says when a planned program starts and how big it is', () => {
    const card = blockCard(plannedBlock(), context);

    expect(card).toMatchObject({
      name: 'Strength Base',
      eyebrow: 'Starts Mon 26 Oct',
      pill: { label: 'Starts Mon 26 Oct', tone: 'info' },
      currentWeek: null,
      openWeek: 1,
      started: false,
    });
    expect(card.facts.map((fact) => fact.text)).toEqual([
      'Mon 26 Oct – Sun 8 Nov',
      '2 weeks · 8 workouts',
    ]);
    // Nothing has begun, so no week claims to be this one.
    expect(card.weeks.some((week) => week.isCurrent)).toBe(false);
    expect(card.weeks[0].summary).toBe('4 workouts');
  });

  it('says a completed program is complete, with the dates it ran', () => {
    const card = blockCard(completedBlock(), context);

    expect(card).toMatchObject({
      eyebrow: 'Completed',
      pill: { label: 'Completed', tone: 'neutral' },
      terminal: true,
      currentWeek: null,
    });
    expect(card.facts.map((fact) => fact.text)).toEqual([
      'Mon 20 Jul – Sun 16 Aug',
      '16 of 16 workouts done',
    ]);
    expect(card.facts.some((fact) => fact.warm)).toBe(false);
  });

  it('says a cancelled program is cancelled, and counts only the workouts that were done', () => {
    const card = blockCard(cancelledBlock(), context);

    expect(card).toMatchObject({
      eyebrow: 'Cancelled',
      terminal: true,
      doneCount: 2,
      missedCount: 0,
    });
    expect(card.facts.map((fact) => fact.text)).toEqual([
      'Mon 4 May – Sun 17 May',
      '2 of 8 workouts done',
    ]);
    const left = card.weeks[1].sessions[0];
    expect(left).toMatchObject({ mark: 'closed', markLabel: 'Cancelled' });
  });

  it('keeps its history with the coach’s reason for the cancel, on the workspace’s days (LOST-6)', () => {
    const event = (
      id: string,
      eventType: 'Assigned' | 'Renamed' | 'Cancelled' | 'Completed',
      occurredAtUtc: string,
      reason: string,
    ) => ({
      id,
      eventType,
      fromStatus: null,
      toStatus: eventType === 'Cancelled' ? ('Cancelled' as const) : ('Active' as const),
      reason,
      occurredAtUtc,
      actorUserId: 'owner-1',
    });
    const card = blockCard(
      cancelledBlock({
        lifecycle: [
          event(
            'e1',
            'Assigned',
            '2026-05-01T09:00:00Z',
            'Assigned from a published program template.',
          ),
          event(
            'e2',
            'Renamed',
            '2026-05-02T09:00:00Z',
            'Renamed from "Summer block" to "Summer Reset".',
          ),
          // 21:30 UTC is already the 12th in Beirut.
          event('e3', 'Cancelled', '2026-05-11T21:30:00Z', '  Moved to a gym program  '),
        ],
      }),
      { ...context, timeZone: 'Asia/Beirut' },
    );

    expect(card.history).toEqual([
      { id: 'e1', what: 'Assigned', day: 'Fri 1 May', reason: null },
      { id: 'e2', what: 'Renamed from “Summer block”', day: 'Sat 2 May', reason: null },
      { id: 'e3', what: 'Cancelled', day: 'Tue 12 May', reason: 'Moved to a gym program' },
    ]);
  });

  it('says how a finished program closed, in the app’s words rather than the server’s', () => {
    const closed = (reason: string) =>
      blockCard(
        completedBlock({
          lifecycle: [
            {
              id: 'c1',
              eventType: 'Completed',
              fromStatus: 'Active',
              toStatus: 'Completed',
              reason,
              occurredAtUtc: '2026-09-28T09:00:00Z',
              actorUserId: null,
            },
          ],
        }),
        context,
      ).history[0];

    expect(closed('All programmed sessions were completed.').what).toBe(
      'Finished · every workout done',
    );
    expect(closed('Closed after its last day with 2 programmed session(s) not done.').what).toBe(
      'Closed after its last day · 2 workouts not done',
    );
    expect(closed('Closed after its last day with 1 programmed session(s) not done.').what).toBe(
      'Closed after its last day · 1 workout not done',
    );
    // A program with no recorded history shows no fold.
    expect(blockCard(completedBlock(), context).history).toEqual([]);
  });

  it('puts the year on dates that are not this year’s', () => {
    const lastYear = blockCard(completedBlock({ id: 'old', start: '2025-12-22' }), context);

    expect(lastYear.facts[0].text).toBe('22 Dec 2025 – 18 Jan 2026');
  });

  it('says a single workout in the singular', () => {
    const one = programBlock([programWeek('one', '2026-09-14', 1, ['Completed'])], {
      id: 'one',
      status: 'Completed',
    });
    const card = blockCard(one, context);

    expect(card.facts[1].text).toBe('1 of 1 workout done');
  });
});

describe('a trainee’s house program, stopped or under a closed plan (TRN-053)', () => {
  const carla: ProgramContext = { ...context, firstName: 'Carla' };

  it('says first that the trainee stopped it, on the house’s day, and keeps “Cancelled” (L322)', () => {
    const card = blockCard(cancelledBlock({ stoppedOn: '2026-05-12' }), carla);

    expect(card).toMatchObject({
      eyebrow: 'Cancelled',
      pill: { label: 'Cancelled', tone: 'neutral' },
      terminal: true,
      planClosed: false,
    });
    expect(card.facts).toEqual([
      { text: 'Carla stopped it on Tue 12 May.', warm: false },
      { text: 'Mon 4 May – Sun 17 May', warm: false },
      { text: '2 of 8 workouts done', warm: false },
    ]);
    expect(card.weeks[1].sessions[0]).toMatchObject({ mark: 'closed', markLabel: 'Cancelled' });
    // Another year's day carries its year.
    expect(blockCard(cancelledBlock({ stoppedOn: '2025-12-30' }), carla).facts[0].text).toBe(
      'Carla stopped it on 30 Dec 2025.',
    );
  });

  it('reads a program the staff cancelled, with no stop day, as built', () => {
    const card = blockCard(cancelledBlock({ stoppedOn: null }), carla);

    expect(card.eyebrow).toBe('Cancelled');
    expect(card.facts.map((fact) => fact.text)).toEqual([
      'Mon 4 May – Sun 17 May',
      '2 of 8 workouts done',
    ]);
  });

  it('says a plan-closed program is closed, that only the open workout can be finished, and closes its sessions (L323)', () => {
    const card = blockCard(planClosedBlock(), { ...context, firstName: 'Tony' });

    expect(card).toMatchObject({
      eyebrow: 'Plan closed',
      pill: { label: 'Plan closed', tone: 'neutral' },
      planClosed: true,
      terminal: false,
      ended: false,
      inProgress: true,
      currentWeek: 3,
      doneCount: 8,
      missedCount: 1,
    });
    expect(card.facts).toEqual([
      {
        text: 'Tony’s plan for this program isn’t running now, so its sessions are closed.',
        warm: true,
      },
      { text: 'Only the workout left open can be finished.', warm: true },
      { text: 'Mon 14 Sep – Sun 11 Oct', warm: false },
      { text: '8 of 16 workouts done', warm: false },
      { text: '1 missed', warm: true },
    ]);
    const week3 = card.weeks[2].sessions;
    expect(week3.map((session) => [session.mark, session.markLabel])).toEqual([
      ['done', 'Done'],
      ['progress', 'In progress'],
      ['closed', 'Closed'],
      ['closed', 'Closed'],
    ]);
    expect(markTone(week3[2].mark)).toBe('neutral');
    expect(card.weeks[3].sessions.every((session) => session.markLabel === 'Closed')).toBe(true);
    expect(card.weeks[1].sessions[2]).toMatchObject({ mark: 'missed', markLabel: 'Missed' });
  });

  it('says the second line only while a workout of it is open', () => {
    const block = planClosedBlock();
    block.weeks[2].sessions[1] = { ...block.weeks[2].sessions[1], state: 'Completed' };
    const card = blockCard(block, { ...context, firstName: 'Tony' });

    expect(card.inProgress).toBe(false);
    expect(card.facts.map((fact) => fact.text)).toEqual([
      'Tony’s plan for this program isn’t running now, so its sessions are closed.',
      'Mon 14 Sep – Sun 11 Oct',
      '8 of 16 workouts done',
      '1 missed',
    ]);
  });

  it('reads “Ended” as built for a plan-closed program past its last day', () => {
    const card = blockCard(endedBlock({ planClosed: true }), context);

    expect(card).toMatchObject({
      eyebrow: 'Ended Fri 11 Sep',
      pill: { label: 'Ended', tone: 'neutral' },
      ended: true,
      planClosed: false,
    });
    expect(card.facts.map((fact) => fact.text)).toEqual([
      'Sat 1 Aug – Fri 11 Sep',
      '22 of 24 workouts done',
      '2 missed',
    ]);
  });

  it('reads a running program as built when the plan is open or the fact is missing, unshared weeks still “Not shared”', () => {
    const open = blockCard(runningBlock({ planClosed: false }), context);
    const older = runningBlock() as Partial<ReturnType<typeof runningBlock>>;
    delete older.planClosed;
    delete older.stoppedOn;
    const missing = blockCard(older as ReturnType<typeof runningBlock>, context);

    for (const card of [open, missing]) {
      expect(card).toMatchObject({
        eyebrow: 'Week 3 of 6',
        pill: { label: 'Week 3 of 6', tone: 'success' },
        planClosed: false,
      });
      expect(card.facts[0].text).toBe('Mon 14 Sep – Sun 25 Oct');
      expect(card.weeks[4].sessions[0]).toMatchObject({
        mark: 'unshared',
        markLabel: 'Not shared',
      });
    }
  });

  it('names a plan-closed program “Plan closed” in the list of the others', () => {
    const others = otherBlocks([planClosedBlock(), completedBlock()], 'block-first', context);

    expect(others.coming.map((row) => row.pill)).toEqual([
      { label: 'Plan closed', tone: 'neutral' },
    ]);
  });
});

describe('a program past its last day that never closed', () => {
  const card = blockCard(endedBlock(), context);

  it('says it ended, not that it is in its last week', () => {
    expect(card).toMatchObject({
      eyebrow: 'Ended Fri 11 Sep',
      pill: { label: 'Ended', tone: 'neutral' },
      ended: true,
      terminal: false,
      currentWeek: null,
      doneCount: 22,
      missedCount: 2,
    });
    expect(card.facts.map((fact) => fact.text)).toEqual([
      'Sat 1 Aug – Fri 11 Sep',
      '22 of 24 workouts done',
      '2 missed',
    ]);
    expect(card.weeks.some((week) => week.isCurrent)).toBe(false);
    expect(card.openWeek).toBe(1);
  });

  it('can only be closed, or replaced by another program', () => {
    const items = programMenu(card, true, context);

    expect(items.map((item) => item.label)).toEqual([
      'Assign program',
      'Rename program',
      'Close program',
      'Cancel program',
    ]);
    // Past its last day it closes as finished, the two missed sessions kept on record (TRN-013).
    expect(items[2]).toMatchObject({ action: 'complete', hint: 'Missed workouts stay on record' });
    expect(items[2].disabled).toBeFalsy();
    expect(items[3].disabled).toBeFalsy();
  });
});

describe('the other programs', () => {
  const blocks = [
    plannedBlock({ id: 'next-1', start: '2026-12-07', name: 'Hypertrophy' }),
    plannedBlock(),
    runningBlock(),
    completedBlock(),
    cancelledBlock(),
  ];

  it('lists the ones coming soonest first and the earlier ones newest first, without the open one', () => {
    const others = otherBlocks(blocks, 'block-lean', context);

    expect(others.coming.map((row) => row.name)).toEqual(['Strength Base', 'Hypertrophy']);
    expect(others.earlier.map((row) => row.name)).toEqual(['Foundations', 'Summer Reset']);
  });

  it('files a program that ended without closing under the earlier ones, with "Ended"', () => {
    const others = otherBlocks(
      [runningBlock(), endedBlock(), completedBlock()],
      'block-lean',
      context,
    );

    expect(others.coming).toEqual([]);
    // Newest first: Phase 1 began on 1 Aug, Foundations on 20 Jul.
    expect(others.earlier.map((row) => [row.name, row.pill.label])).toEqual([
      ['Lean & Strong · Phase 1', 'Ended'],
      ['Foundations', 'Completed'],
    ]);
  });

  it('gives each row enough to recognise it', () => {
    const others = otherBlocks(blocks, 'block-lean', context);

    expect(others.coming[0]).toMatchObject({
      pill: { label: 'Starts Mon 26 Oct', tone: 'info' },
      range: 'Mon 26 Oct – Sun 8 Nov',
      summary: '8 workouts',
    });
    expect(others.earlier[0]).toMatchObject({
      pill: { label: 'Completed', tone: 'neutral' },
      range: 'Mon 20 Jul – Sun 16 Aug',
      summary: '16 of 16 workouts done',
    });
  });

  it('drops the program that is open, whichever one it is', () => {
    const others = otherBlocks(blocks, 'block-first', context);

    expect(others.earlier.map((row) => row.name)).toEqual(['Summer Reset']);
    expect(others.coming).toHaveLength(3);
  });
});

describe('what a coach can do about a program', () => {
  const labels = (items: ReturnType<typeof programMenu>) => items.map((item) => item.label);

  it('offers the whole menu for a running program, with the unavailable ones saying why', () => {
    const items = programMenu(blockCard(runningBlock(), context), true, context);

    expect(labels(items)).toEqual([
      'Assign program',
      'Rename program',
      'Build next block',
      'Edit weeks',
      'Reschedule',
      'Open every shared week now',
      'Ask how hard each set felt',
      'Close program',
      'Cancel program',
    ]);
    // The name is always the coach's to change, so renaming is never greyed out.
    expect(items[1]).toMatchObject({ action: 'rename', hint: 'Change what it is called' });
    expect(items[1].disabled).toBeFalsy();
    // The weeks still to come can change after workouts were done; those stay locked (TRN-028).
    expect(items[3]).toMatchObject({
      action: 'edit-weeks',
      hint: 'Change the workouts still to come',
    });
    expect(items[3].disabled).toBeFalsy();
    // Workouts were done, so the dates can no longer move; sessions remain, so it cannot be closed.
    expect(items[4]).toMatchObject({
      action: 'reschedule',
      disabled: true,
      hint: 'Not possible once a workout has started',
    });
    expect(items[7]).toMatchObject({
      action: 'complete',
      disabled: true,
      hint: 'Possible after its last day, Sun 25 Oct',
    });
    expect(items[8].disabled).toBeFalsy();
    expect(items[5].hint).toBe(
      'Maya sees every shared week now, not only the ones that have started',
    );
  });

  it('lets a program that has not started be rescheduled, and does not offer to complete it', () => {
    const items = programMenu(blockCard(plannedBlock(), context), true, context);

    expect(labels(items)).toEqual([
      'Assign program',
      'Rename program',
      'Build next block',
      'Edit weeks',
      'Reschedule',
      'The client sees it',
      'Ask how hard each set felt',
      'Cancel program',
    ]);
    expect(items[4]).toMatchObject({ hint: 'Move the start date' });
    expect(items[4].disabled).toBeFalsy();
  });

  it('turns the weekly opening back on when every shared week is already open', () => {
    const items = programMenu(
      blockCard(runningBlock({ revealAllWeeks: true }), context),
      false,
      context,
    );

    expect(items.find((item) => item.action === 'reveal-weekly')).toMatchObject({
      label: 'Open weeks as they start',
    });
    expect(items.some((item) => item.action === 'reveal-all')).toBe(false);
    expect(items.some((item) => item.action === 'assign')).toBe(false);
  });

  it('asks when the client sees a program that has not begun, and says the choice (critique B18)', () => {
    const keeps = programMenu(blockCard(plannedBlock(), context), false, context);
    const shows = programMenu(
      blockCard(plannedBlock({ revealAllWeeks: true }), context),
      false,
      context,
    );

    expect(keeps.find((item) => item.action === 'client-sees')).toMatchObject({
      label: 'The client sees it',
      hint: 'From its first day',
    });
    expect(shows.find((item) => item.action === 'client-sees')).toMatchObject({
      label: 'The client sees it',
      hint: 'Now',
    });
    for (const items of [keeps, shows]) {
      expect(items.some((item) => item.action?.startsWith('reveal-'))).toBe(false);
    }
  });

  it('says on a program not begun whether the client reads it yet (critique B18)', () => {
    const facts = (options: Parameters<typeof plannedBlock>[0]) =>
      blockCard(plannedBlock(options), context).facts.slice(2);

    expect(facts({})).toEqual([]);
    expect(facts({ revealAllWeeks: true, isShownEarly: true })).toEqual([
      { text: 'Maya reads its shared weeks now', warm: false },
    ]);
    expect(facts({ revealAllWeeks: true })).toEqual([
      { text: 'Maya reads it once a paid plan covers its dates', warm: true },
    ]);
    // Once it runs the shared weeks are simply open.
    expect(
      blockCard(runningBlock({ revealAllWeeks: true }), context).facts.map((fact) => fact.text),
    ).not.toContain('Maya reads its shared weeks now');
  });

  it('will not cancel a program with a workout open', () => {
    const open = programBlock(
      [programWeek('b', '2026-09-14', 1, ['InProgress', 'Upcoming', 'Upcoming', 'Upcoming'])],
      { id: 'b', currentWeekNumber: 1 },
    );

    const cancel = programMenu(blockCard(open, context), false, context).find(
      (item) => item.action === 'cancel',
    );

    expect(cancel).toMatchObject({ disabled: true, hint: 'A workout is in progress' });
  });

  it('closes everything but a new program once a program is over, or when there is none', () => {
    expect(labels(programMenu(blockCard(completedBlock(), context), true, context))).toEqual([
      'Assign program',
    ]);
    expect(labels(programMenu(blockCard(cancelledBlock(), context), true, context))).toEqual([
      'Assign program',
    ]);
    expect(labels(programMenu(null, true, context))).toEqual(['Assign program']);
    expect(programMenu(null, false, context)).toEqual([]);
  });

  it('closes a running program early only when every workout is done', () => {
    const done = programBlock(
      [programWeek('d', '2026-09-14', 1, ['Completed', 'Completed', 'Completed', 'Completed'])],
      { id: 'd', status: 'Active', currentWeekNumber: 1 },
    );

    const complete = programMenu(blockCard(done, context), false, context).find(
      (item) => item.action === 'complete',
    );

    expect(complete).toMatchObject({ label: 'Close program', hint: 'Every workout is done' });
    expect(complete?.disabled).toBeFalsy();
  });

  it('does not close a program while a workout is open, even past its last day', () => {
    const open = programBlock(
      [programWeek('o', '2026-08-03', 1, ['Completed', 'InProgress', 'Missed'])],
      { id: 'o', status: 'Active', currentWeekNumber: null },
    );

    const complete = programMenu(blockCard(open, context), false, context).find(
      (item) => item.action === 'complete',
    );

    expect(complete).toMatchObject({ disabled: true, hint: 'A workout is in progress' });
  });
});

describe('what a workout prescribes', () => {
  function set(fields: Partial<SetPrescriptionView>): SetPrescriptionView {
    return {
      id: 'set',
      position: 1,
      setType: 'Normal',
      repetitionsMinimum: null,
      repetitionsMaximum: null,
      loadStrategy: 'Direct',
      directLoad: null,
      loadUnit: null,
      percentageWorkingMax: null,
      targetRpe: null,
      targetRir: null,
      exertionDisplayPreference: 'Rpe',
      restSeconds: null,
      tempo: null,
      coachNotes: null,
      workingMaxSnapshotId: null,
      unroundedRecommendedLoad: null,
      prescribedLoad: null,
      calculationStrategyKey: null,
      calculationStrategyVersion: null,
      calculationExplanation: null,
      isManualLoadOverride: false,
      ...fields,
    } as SetPrescriptionView;
  }

  const working = {
    repetitionsMinimum: 8,
    repetitionsMaximum: 10,
    prescribedLoad: 60,
    targetRpe: 8,
  };

  it('tells equal neighbouring sets once, with how many', () => {
    expect(setLines([set(working), set(working), set(working)], 'Kilogram', 'en-US')).toEqual([
      '3 × 8–10 reps · 60 kg · RPE 8',
    ]);
  });

  it('keeps sets that differ apart, in order', () => {
    const lines = setLines(
      [
        set(working),
        set(working),
        set({ repetitionsMinimum: 5, repetitionsMaximum: 5, prescribedLoad: 70 }),
      ],
      'Kilogram',
      'en-US',
    );

    expect(lines).toEqual(['2 × 8–10 reps · 60 kg · RPE 8', '5 reps · 70 kg']);
  });

  it('reads pounds as pounds and falls back to the block’s unit for a set with none', () => {
    expect(
      setLines(
        [set({ repetitionsMinimum: 5, repetitionsMaximum: 5, directLoad: 135, loadUnit: 'Pound' })],
        'Kilogram',
        'en-US',
      ),
    ).toEqual(['5 reps · 135 lb']);
    expect(
      setLines(
        [set({ repetitionsMinimum: 5, repetitionsMaximum: 5, prescribedLoad: 62.5 })],
        'Pound',
        'en-US',
      ),
    ).toEqual(['5 reps · 62.5 lb']);
  });

  it('says a load that is a share of the training max when no weight was worked out', () => {
    expect(
      setLines(
        [set({ repetitionsMinimum: 5, repetitionsMaximum: 5, percentageWorkingMax: 75 })],
        'Kilogram',
        'en-US',
      ),
    ).toEqual(['5 reps · 75% of training max']);
  });

  it('says an older set with one end of its reps as the client’s app does', () => {
    expect(setLines([set({ repetitionsMaximum: 10 })], 'Kilogram', 'en-US')).toEqual([
      'up to 10 reps',
    ]);
    expect(setLines([set({ repetitionsMinimum: 8 })], 'Kilogram', 'en-US')).toEqual([
      'at least 8 reps',
    ]);
  });

  it('names a set with nothing prescribed rather than leaving it blank', () => {
    expect(setLines([set({})], 'Kilogram', 'en-US')).toEqual(['Set']);
  });

  it('names a last time + step set’s step after its starting weight, and counts equal ones (N6a)', () => {
    const step = {
      repetitionsMinimum: 10,
      repetitionsMaximum: 10,
      loadStrategy: 'LastTimeStep' as const,
      loadUnit: 'Kilogram' as const,
      directLoad: 7,
      prescribedLoad: 7,
      loadStep: '2',
    };
    expect(setLines([set(step), set(step), set(step)], 'Kilogram', 'en-US')).toEqual([
      '3 × 10 reps · 7 kg · last time + 2 kg',
    ]);
    // With no starting weight the client picks it, so only the step is named; then any effort.
    expect(
      setLines(
        [
          set({
            ...step,
            repetitionsMinimum: 5,
            repetitionsMaximum: 5,
            directLoad: null,
            prescribedLoad: null,
            loadStep: 2.5,
            targetRpe: 8,
          }),
        ],
        'Kilogram',
        'en-US',
      ),
    ).toEqual(['5 reps · last time + 2.5 kg · RPE 8']);
    // Pounds stay pounds, and a set with no unit of its own takes the block's.
    expect(
      setLines(
        [set({ ...step, loadUnit: 'Pound', directLoad: 45, prescribedLoad: 45, loadStep: 5 })],
        'Kilogram',
        'en-US',
      ),
    ).toEqual(['10 reps · 45 lb · last time + 5 lb']);
    expect(setLines([set({ ...step, loadUnit: null })], 'Pound', 'en-US')).toEqual([
      '10 reps · 7 lb · last time + 2 lb',
    ]);
    // A step on any other set is never said: the server keeps none there.
    expect(setLines([set({ ...step, loadStrategy: 'Direct' })], 'Kilogram', 'en-US')).toEqual([
      '10 reps · 7 kg',
    ]);
  });

  it('lists the exercises of a workout with their notes and demos', () => {
    const session = {
      id: 's1',
      exercises: [
        {
          id: 'e1',
          exerciseName: 'Back squat',
          coachNotes: 'Brace before every rep.',
          mediaAssetIds: ['squat-demo'],
          sets: [set(working), set(working)],
        },
        {
          id: 'e2',
          exerciseName: 'Leg curl',
          coachNotes: null,
          sets: [set({ repetitionsMinimum: 12, repetitionsMaximum: 12 })],
        },
      ],
    } as unknown as TrainingSessionView;

    expect(exerciseLines(session, 'Kilogram', 'en-US')).toEqual([
      {
        id: 'e1',
        name: 'Back squat',
        sets: ['2 × 8–10 reps · 60 kg · RPE 8'],
        notes: 'Brace before every rep.',
        media: ['squat-demo'],
      },
      // A program read from before demos were sent has none.
      { id: 'e2', name: 'Leg curl', sets: ['12 reps'], notes: null, media: [] },
    ]);
  });
});
