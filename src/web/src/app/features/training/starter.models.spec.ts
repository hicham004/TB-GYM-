import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import {
  finishedStarter,
  followedStarter,
  followingHomeStarter,
  HOME_STARTER_LISTING,
  STARTER_LISTING,
  starterFollowView,
  starterSessionId,
  starterView,
} from '../../../testing/house-program-fixtures';
import {
  doneLine,
  finishedLine,
  followRefusal,
  sessionLabel,
  starterCard,
  starterFoot,
  stopRefusal,
  toStarter,
} from './starter.models';

const FULL_BODY = { listingId: STARTER_LISTING, name: 'Full Body Starter' };
const HOME = { listingId: HOME_STARTER_LISTING, name: 'Home Starter' };
const conflict = (code: string, message = 'The server’s own words.') =>
  new HttpErrorResponse({ status: 409, error: { code, message } });

describe('the starter as its trainee follows it (CX11b1)', () => {
  describe('toStarter', () => {
    it('keeps no follow, sessions or counts when none is live', () => {
      const starter = toStarter(starterView());
      expect(starter.follow).toBeNull();
      expect(starter.sessions).toEqual([]);
      expect(starter.isFinished).toBe(false);
    });

    it('treats an ended follow as none', () => {
      const starter = toStarter(
        followedStarter(2, {
          follow: { endedAtUtc: '2026-11-14T10:00:00Z', endReason: 'Stopped' },
        }),
      );
      expect(starter.follow).toBeNull();
      expect(starter.nextSessionId).toBeNull();
    });
  });

  describe('a start-here card’s state', () => {
    it('offers a start with no follow', () => {
      expect(starterCard(STARTER_LISTING, toStarter(starterView()))).toEqual({ kind: 'start' });
    });

    it('counts the sessions done and names the next one to open', () => {
      const card = starterCard(STARTER_LISTING, toStarter(followedStarter(4)));
      expect(card.kind).toBe('following');
      if (card.kind !== 'following') return;
      expect([card.done, card.total]).toEqual([4, 9]);
      expect(card.next?.sessionId).toBe(starterSessionId(2, 'Day B'));
      expect(card.running).toBeNull();
    });

    it('carries on the session whose workout runs', () => {
      const card = starterCard(STARTER_LISTING, toStarter(followedStarter(1, { running: true })));
      if (card.kind !== 'following') throw new Error('not following');
      expect(card.running?.sessionId).toBe(starterSessionId(1, 'Day B'));
    });

    it('says every session done once the follow is finished', () => {
      expect(starterCard(STARTER_LISTING, toStarter(finishedStarter()))).toEqual({
        kind: 'finished',
        total: 9,
        finishedOn: '2026-11-13',
      });
    });

    it('names the other start-here program followed, and offers a start once that one is finished', () => {
      const home = toStarter(followingHomeStarter());
      expect(starterCard(STARTER_LISTING, home)).toEqual({
        kind: 'elsewhere',
        programName: 'Home Starter',
      });
      expect(starterCard(HOME_STARTER_LISTING, home).kind).toBe('following');
      const finished = toStarter({ ...followingHomeStarter(), isFinished: true });
      expect(starterCard(STARTER_LISTING, finished)).toEqual({ kind: 'start' });
    });
  });

  describe('a card’s words', () => {
    it('says the counts and the day it was finished', () => {
      expect(doneLine(0, 9)).toBe('0 of 9 sessions done');
      expect(doneLine(1, 1)).toBe('1 of 1 session done');
      expect(finishedLine(9, '2026-11-13', '2026-11-14', 'en-GB')).toBe(
        'All 9 sessions done on Fri 13 Nov.',
      );
      expect(finishedLine(9, '2025-12-30', '2026-01-02', 'en-GB')).toBe(
        'All 9 sessions done on Tue 30 Dec 2025.',
      );
    });

    it('names a later week’s session by its week, as the server does', () => {
      expect(sessionLabel({ name: 'Day A', weekNumber: 1 })).toBe('Day A');
      expect(sessionLabel({ name: 'Day A', weekNumber: 2 })).toBe('Day A of week 2');
    });

    it('writes each state’s foot from the read alone', () => {
      expect(starterFoot(FULL_BODY, toStarter(starterView()), 'en-GB')).toEqual({
        kind: 'start',
        line: null,
        startName: 'Start Full Body Starter today',
        startsLater: null,
        open: null,
        carryOn: null,
        stopLabel: 'Stop Full Body Starter',
      });
      const following = starterFoot(FULL_BODY, toStarter(followedStarter(2)), 'en-GB');
      expect(following.line).toBe('2 of 9 sessions done');
      expect(following.open).toEqual({
        sessionId: starterSessionId(1, 'Day C'),
        label: 'Open Day C',
      });
      const running = starterFoot(
        FULL_BODY,
        toStarter(followedStarter(2, { running: true })),
        'en-GB',
      );
      expect(running.open).toBeNull();
      expect(running.carryOn).toBe('00000000-0000-4000-8000-00000000f021');
      expect(starterFoot(FULL_BODY, toStarter(finishedStarter()), 'en-GB').line).toBe(
        'All 9 sessions done on Fri 13 Nov.',
      );
      expect(starterFoot(FULL_BODY, toStarter(followingHomeStarter()), 'en-GB').line).toBe(
        'You follow Home Starter.',
      );
      expect(starterFoot(HOME, toStarter(followingHomeStarter()), 'en-GB').kind).toBe('following');
    });

    it('names the day a later start falls on, from the first run’s day (CX13c)', () => {
      const later = starterFoot(FULL_BODY, toStarter(starterView()), 'en-GB', '2026-12-03');
      expect(later.startName).toBe('Start Full Body Starter on Thursday');
      expect(later.startsLater).toEqual({ date: '2026-12-03', weekday: 'Thursday' });
      expect(
        starterFoot(FULL_BODY, toStarter(starterView()), 'en-GB', null).startsLater,
      ).toBeNull();
    });

    it('reads the follow’s version as a number', () => {
      const starter = toStarter(
        starterView({ follow: starterFollowView({ version: '7' }), sessions: [] }),
      );
      expect(starter.follow?.version).toBe(7);
    });
  });

  describe('refusals', () => {
    it('says the server’s words for a follow already live, not offered or changed, and reads again', () => {
      for (const code of ['starter_followed', 'starter_not_offered', 'house_program_changed']) {
        expect(followRefusal(conflict(code, `Words for ${code}.`))).toEqual({
          message: `Words for ${code}.`,
          stale: true,
          newKey: false,
        });
      }
    });

    it('asks for a new key once the key was spent, and says a lost connection where the press was', () => {
      expect(followRefusal(conflict('idempotency_conflict')).newKey).toBe(true);
      expect(followRefusal(new HttpErrorResponse({ status: 0 }))).toEqual({
        message: 'Couldn’t start it. Check your connection and try again.',
        stale: false,
        newKey: false,
      });
      expect(followRefusal(new HttpErrorResponse({ status: 403 })).stale).toBe(true);
      expect(followRefusal(new HttpErrorResponse({ status: 404 })).message).toBe(
        'TB Gym no longer offers this program. Pick another from the list.',
      );
    });

    it('reads the shelf again after a stop refused as changed elsewhere', () => {
      expect(stopRefusal(conflict('concurrency_conflict'))).toEqual({
        message: 'Your program changed on another phone or tab. Here it is again.',
        stale: true,
        newKey: false,
      });
      expect(stopRefusal(new HttpErrorResponse({ status: 0 })).stale).toBe(false);
      expect(stopRefusal(new HttpErrorResponse({ status: 503 })).message).toBe(
        'Couldn’t stop it. Try again.',
      );
    });
  });
});
