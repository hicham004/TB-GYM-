import { describe, expect, it } from 'vitest';
import {
  mostRepsRecord,
  personalRecord,
  programSummary,
  progressPhotos,
} from '../../../testing/share-card-fixtures';
import {
  bylineOf,
  dateRange,
  firstNameOf,
  photosCard,
  programCard,
  recordCard,
  shareableRecords,
  shareCards,
  timeBetween,
  type ShareIdentity,
} from './share-card.models';

const maya: ShareIdentity = { firstName: 'Maya', spaceName: 'Atlas Performance', voice: 'client' };

describe('share card words', () => {
  it('tells a PR as lifted: the load in its own unit, the reps, the lift, its estimate and who lifted it', () => {
    expect(recordCard(personalRecord(), maya, 'en-LB')).toEqual({
      id: 'record-set-bench',
      kind: 'record',
      choice: 'Barbell bench press',
      kicker: 'New PR',
      headline: '62.5 kg × 6',
      title: 'Barbell bench press',
      // Maya is a coach's client: the server sends her the estimate (T12a).
      facts: ['About 75 kg estimated max'],
      byline: 'Maya · coached by Atlas Performance',
      description:
        'New PR. Barbell bench press, 62.5 kg × 6. About 75 kg estimated max. Maya · coached by Atlas Performance',
      fileName: 'barbell-bench-press-personal-record.png',
    });
  });

  it('shows the estimate only where the server sent it, and never on a heaviest weight (T12b)', () => {
    // A trainee on Free: the mark, and no number.
    const free = recordCard(personalRecord({ estimatedMax: null }), maya, 'en-LB');
    expect([free.kicker, free.facts]).toEqual(['New PR', []]);
    expect(free.description).not.toContain('estimated');
    const heaviest = recordCard(
      // An estimate on another kind is never shown: a card says it under a PR alone.
      personalRecord({ kind: 'HeaviestWeight', load: 120, repetitions: 5, estimatedMax: 140 }),
      maya,
      'en-LB',
    );
    expect(heaviest).toMatchObject({
      kicker: 'Heaviest weight',
      headline: '120 kg × 5',
      facts: [],
      fileName: 'barbell-bench-press-heaviest-weight.png',
    });
    expect(heaviest.description).toBe(
      'Heaviest weight. Barbell bench press, 120 kg × 5. Maya · coached by Atlas Performance',
    );
  });

  it('makes a card of a PR or a heaviest weight, and none of most reps', () => {
    const records = shareableRecords([
      personalRecord(),
      mostRepsRecord(),
      personalRecord({ setPerformanceId: 'set-heavy', kind: 'HeaviestWeight' }),
    ]);
    expect(records.map((record) => record.setPerformanceId)).toEqual(['set-bench', 'set-heavy']);
  });

  it('never converts a unit, and reads numbers the server sent as text', () => {
    const card = recordCard(
      personalRecord({ load: '135', unit: 'Pound', repetitions: '5' }),
      maya,
      'en-LB',
    );
    expect(card.headline).toBe('135 lb × 5');
    expect(recordCard(personalRecord({ load: 102.25 }), maya, 'en-LB').headline).toBe(
      '102.25 kg × 6',
    );
  });

  it('tells a finished program by its weeks, workouts and the records they set', () => {
    const card = programCard(programSummary(), maya);
    expect(card).toMatchObject({
      id: 'program-block-1',
      kind: 'program',
      choice: 'Your program',
      kicker: 'Program complete',
      headline: '8 weeks',
      title: 'Strength Foundations',
      facts: ['30 workouts', '7 records'],
      fileName: 'strength-foundations-complete.png',
    });
    expect(card.description).toBe(
      'Program complete. Strength Foundations, 8 weeks. 30 workouts, 7 records. ' +
        'Maya · coached by Atlas Performance',
    );
  });

  it('says one of each in the singular, and leaves out records when there were none', () => {
    const one = programCard(
      programSummary({ weekCount: 1, workoutCount: 1, personalRecordCount: 1 }),
      maya,
    );
    expect([one.headline, ...one.facts]).toEqual(['1 week', '1 workout', '1 record']);
    expect(programCard(programSummary({ personalRecordCount: 0 }), maya).facts).toEqual([
      '30 workouts',
    ]);
  });

  it('names the coaching space alone when the client has no name on their account', () => {
    expect(bylineOf({ ...maya, firstName: '' })).toBe('Coached by Atlas Performance');
    expect(firstNameOf('  Maya   Fakhoury ')).toBe('Maya');
    expect(firstNameOf(null)).toBe('');
  });

  it('says a trainee trains with TB Gym and Max is coached by it, whatever the space is called (T3)', () => {
    const house = { ...maya, spaceName: 'TB Gym coaching space' };

    expect(bylineOf({ ...house, voice: 'trainee' })).toBe('Maya · trains with TB Gym');
    expect(bylineOf({ ...house, voice: 'trainee', firstName: '' })).toBe('Trains with TB Gym');
    expect(bylineOf({ ...house, voice: 'max' })).toBe('Maya · coached by TB Gym');
    expect(bylineOf({ ...house, voice: 'max', firstName: '' })).toBe('Coached by TB Gym');
    // A coach's client keeps their space's name.
    expect(bylineOf(maya)).toBe('Maya · coached by Atlas Performance');
    expect(recordCard(personalRecord(), { ...house, voice: 'trainee' }, 'en-LB').description).toBe(
      'New PR. Barbell bench press, 62.5 kg × 6. About 75 kg estimated max. Maya · trains with TB Gym',
    );
  });

  it('claims no coach while it is not known who reads', () => {
    expect(bylineOf({ ...maya, voice: 'unknown' })).toBe('Maya · trains with Atlas Performance');
    expect(bylineOf({ ...maya, voice: 'unknown', firstName: '' })).toBe(
      'Trains with Atlas Performance',
    );
  });

  it('keeps the order given, and tells two records on one lift apart by their numbers', () => {
    // A lift's PR and its heaviest weight (T12b), as the finish summary lists them.
    const cards = shareCards(
      [
        { kind: 'program', program: programSummary() },
        { kind: 'record', record: personalRecord() },
        {
          kind: 'record',
          record: personalRecord({
            setPerformanceId: 'set-bench-heavy',
            kind: 'HeaviestWeight',
            load: 70,
            repetitions: 2,
          }),
        },
        {
          kind: 'record',
          record: personalRecord({ setPerformanceId: 'set-row', exerciseName: 'Barbell row' }),
        },
      ],
      maya,
      'en-LB',
    );
    expect(cards.map((card) => card.choice)).toEqual([
      'Your program',
      'Barbell bench press, 62.5 kg × 6',
      'Barbell bench press, 70 kg × 2',
      'Barbell row',
    ]);
  });

  it('names the file after a lift written in Latin letters, and plainly otherwise', () => {
    expect(
      recordCard(personalRecord({ exerciseName: 'Développé couché' }), maya, 'en-LB').fileName,
    ).toBe('developpe-couche-personal-record.png');
    expect(recordCard(personalRecord({ exerciseName: 'سكوات' }), maya, 'en-LB').fileName).toBe(
      'record-personal-record.png',
    );
  });
});

describe('before-and-after words (R6.1b)', () => {
  it('tells two photos by the time between them and their dates, and names the picture after the pose', () => {
    const card = photosCard(progressPhotos(), maya, 'en-LB');
    expect(card).toMatchObject({
      id: 'photos-export-1',
      kind: 'photos',
      choice: 'Before and after',
      kicker: 'Before and after',
      headline: '4 weeks',
      title: '',
      facts: ['Before: 5 September 2026', 'After: 3 October 2026'],
      byline: 'Maya · coached by Atlas Performance',
      fileName: 'front-before-and-after.png',
      photos: {
        before: { label: 'Before', imageUrl: '/api/media/asset-Front-2026-09-05/content' },
        after: { label: 'After', imageUrl: '/api/media/asset-Front-2026-10-03/content' },
      },
    });
    expect(card.description).toBe(
      'Before and after. Front photos from 5 September to 3 October 2026, 4 weeks apart. ' +
        'Maya · coached by Atlas Performance',
    );
    expect(shareCards([{ kind: 'photos', photos: progressPhotos() }], maya, 'en-LB')).toEqual([
      card,
    ]);
  });

  it('counts whole days, weeks, months and years and never rounds up', () => {
    expect(timeBetween('2026-10-02', '2026-10-03')).toBe('1 day');
    expect(timeBetween('2026-09-20', '2026-10-03')).toBe('13 days');
    expect(timeBetween('2026-09-19', '2026-10-03')).toBe('2 weeks');
    expect(timeBetween('2026-08-08', '2026-10-03')).toBe('8 weeks');
    // Just short of four months is still weeks; four whole months is months.
    expect(timeBetween('2026-06-04', '2026-10-03')).toBe('17 weeks');
    expect(timeBetween('2026-06-03', '2026-10-03')).toBe('4 months');
    expect(timeBetween('2025-10-04', '2026-10-03')).toBe('11 months');
    expect(timeBetween('2024-10-04', '2026-10-03')).toBe('23 months');
    expect(timeBetween('2024-10-03', '2026-10-03')).toBe('2 years');
    // A clock change between the dates moves nothing: dates are days, not instants.
    expect(timeBetween('2026-10-20', '2026-11-03')).toBe('2 weeks');
  });

  it('says the year once when both photos share it', () => {
    expect(dateRange('2026-09-05', '2026-10-03', 'en-LB')).toBe('5 September to 3 October 2026');
    expect(dateRange('2025-12-28', '2026-03-01', 'en-LB')).toBe('28 December 2025 to 1 March 2026');
  });

  it('names the picture after a side or back pose too', () => {
    expect(photosCard(progressPhotos({ pose: 'Back' }), maya, 'en-LB').fileName).toBe(
      'back-before-and-after.png',
    );
  });
});
