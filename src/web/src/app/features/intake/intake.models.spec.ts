import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import {
  finishedProfile,
  halfwayProfile,
  newProfile,
  TODAY,
} from '../../../testing/intake-fixtures';
import {
  allErrors,
  answerRows,
  answersAreOptional,
  answersRequired,
  firstOpenStep,
  firstRunRequest,
  followSaved,
  groupTitle,
  hasChanges,
  healthClosedNote,
  healthClosedRefusal,
  healthOpen,
  heightAsked,
  heightCentimeters,
  intakeGroups,
  intakeSteps,
  isHealthStepClosed,
  isStepDone,
  listWords,
  mergeSteps,
  missingForSetup,
  setupItemLabel,
  shownGroups,
  stepAfter,
  stepErrors,
  stepLede,
  stepName,
  stepShown,
  toCompleteRequest,
  toUpdateRequest,
  valuesFromProfile,
  weightKilograms,
  withSavedHealth,
  type IntakeSubject,
  type IntakeValues,
} from './intake.models';

const LOCALE = 'en-US';
const DEFAULTS = { today: TODAY, weightUnit: 'Kilogram' } as const;
const PHONE = '+96170123456';
const STRICT = { today: TODAY, required: true, savedPhone: PHONE, whose: 'self' } as const;
const LENIENT = { today: TODAY, required: false, savedPhone: '', whose: 'client' } as const;
const PHONE_WORDS =
  'Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces or dashes between groups.';

const blank = () => valuesFromProfile(newProfile(), DEFAULTS);
const finished = () => valuesFromProfile(finishedProfile(), DEFAULTS);
const typed = (patch: Partial<IntakeValues>, base: IntakeValues = finished()): IntakeValues => ({
  ...base,
  ...patch,
});

describe('the boxes of a profile', () => {
  it('starts a new client empty, in centimeters and their own weight unit, weighed today', () => {
    expect(valuesFromProfile(newProfile(), { today: TODAY, weightUnit: 'Pound' })).toEqual({
      firstName: 'Rana',
      lastName: 'Haddad',
      phoneNumber: '',
      birthDate: '',
      birthStatus: 'empty',
      heightValue: null,
      heightUnit: 'Centimeter',
      workType: '',
      averageDailySteps: null,
      goals: '',
      trainingBackground: '',
      foodPreferences: '',
      foodAversions: '',
      allergies: '',
      medications: '',
      previousInjuries: '',
      weightValue: null,
      weightUnit: 'Pound',
      weighedOn: TODAY,
    });
  });

  it('holds what a finished client answered, height in the unit they typed it in', () => {
    const values = valuesFromProfile(
      finishedProfile({
        heightEnteredValue: 66,
        heightEnteredUnit: 'Inch',
        heightCentimeters: 167.64,
      }),
      DEFAULTS,
    );

    expect(values.birthDate).toBe('1996-04-02');
    expect(values.birthStatus).toBe('valid');
    expect(values.heightValue).toBe(66);
    expect(values.heightUnit).toBe('Inch');
    expect(values.averageDailySteps).toBe(6500);
    expect(values.trainingBackground).toBe(
      'Ran on and off for years.\nGym twice a week since January.',
    );
  });
});

describe('what has changed', () => {
  it('ignores a stray space and notices a real change, step by step', () => {
    const saved = finished();

    expect(hasChanges(saved, saved)).toBe(false);
    expect(hasChanges(typed({ goals: '  Run a 10k in under an hour by June.  ' }), saved)).toBe(
      false,
    );
    expect(hasChanges(typed({ goals: 'Run a half marathon.' }), saved)).toBe(true);
    expect(hasChanges(typed({ goals: 'Run a half marathon.' }), saved, ['about'])).toBe(false);
    expect(hasChanges(typed({ goals: 'Run a half marathon.' }), saved, ['goal'])).toBe(true);
  });

  it('counts a half-typed date of birth, a number and the weight as typing', () => {
    const saved = blank();

    expect(hasChanges(typed({ birthStatus: 'incomplete' }, saved), saved, ['about'])).toBe(true);
    expect(hasChanges(typed({ averageDailySteps: 8000 }, saved), saved, ['life'])).toBe(true);
    expect(hasChanges(typed({ weightValue: 70 }, saved), saved, ['start'])).toBe(true);
  });

  it('sends one step’s answers on top of what the server holds, nothing else', () => {
    const saved = finished();
    const typedAll = typed({ goals: 'A new goal.', allergies: 'Shellfish', workType: 'Teacher' });

    const sent = mergeSteps(saved, typedAll, ['goal']);

    expect(sent.goals).toBe('A new goal.');
    expect(sent.allergies).toBe('Peanuts');
    expect(sent.workType).toBe(saved.workType);
  });

  it('lets a fresh profile reach the steps nobody has typed in, and keeps the typing', () => {
    const before = finished();
    const after = typed({ phoneNumber: '+96171000000', allergies: 'Shellfish' }, before);
    const current = typed({ goals: 'Typing right now' }, before);

    const merged = followSaved(current, before, after);

    expect(merged.goals).toBe('Typing right now');
    expect(merged.phoneNumber).toBe('+96171000000');
    expect(merged.allergies).toBe('Shellfish');
  });
});

describe('where a person picks up', () => {
  it('starts a new client at the first step, and a half-done one at the first step not done', () => {
    expect(firstOpenStep(newProfile())).toBe('about');
    expect(firstOpenStep(halfwayProfile())).toBe('life');
    expect(firstOpenStep(halfwayProfile({ workType: 'Teacher' }))).toBe('health');
    expect(firstOpenStep(halfwayProfile({ workType: 'Teacher', allergies: 'None' }))).toBe('start');
    expect(firstOpenStep(newProfile({ birthDate: '1996-04-02' }))).toBe('about');
    expect(firstOpenStep(halfwayProfile({ goals: '   ' }))).toBe('goal');
  });

  it('says a step is done by what the saved profile holds', () => {
    const halfway = halfwayProfile();

    expect(isStepDone('about', halfway)).toBe(true);
    expect(isStepDone('goal', halfway)).toBe(true);
    expect(isStepDone('life', halfway)).toBe(false);
    expect(isStepDone('health', halfway)).toBe(false);
    expect(isStepDone('start', halfway)).toBe(false);
    expect(isStepDone('start', finishedProfile())).toBe(true);
  });

  it('lists what is still needed to finish, and nothing once it is finished', () => {
    expect(missingForSetup(newProfile())).toEqual(['birthDate', 'height', 'goals', 'weight']);
    expect(missingForSetup(halfwayProfile())).toEqual(['weight']);
    expect(missingForSetup(finishedProfile())).toEqual([]);
    expect(missingForSetup(halfwayProfile({ goals: ' ' }))).toEqual(['goals', 'weight']);
    expect(listWords(['date of birth', 'a goal', 'starting weight'], LOCALE)).toBe(
      'date of birth, a goal, and starting weight',
    );
    expect(setupItemLabel('weight')).toBe('starting weight');
  });
});

describe('a closed Health step (a trainee of TB Gym’s own space off Max, N9c5a)', () => {
  const closed = (overrides: Parameters<typeof finishedProfile>[0] = {}) =>
    finishedProfile({ selfDirected: true, healthStepOpen: false, ...overrides });
  const nothingSaved = { allergies: null, medications: null, previousInjuries: null };

  it('reads open unless the read says closed, so an older answer without the field stays open', () => {
    expect(healthOpen(newProfile())).toBe(true);
    expect(healthOpen(closed())).toBe(false);
    const older = { ...newProfile() } as Partial<ReturnType<typeof newProfile>>;
    delete older.healthStepOpen;
    expect(healthOpen(older as ReturnType<typeof newProfile>)).toBe(true);
  });

  it('has five steps while open and four without Health while closed', () => {
    expect(intakeSteps(true)).toEqual(['about', 'goal', 'life', 'health', 'start']);
    expect(intakeSteps(false)).toEqual(['about', 'goal', 'life', 'start']);
  });

  it('keeps the Health card while open, or closed with answers saved, and drops it with none', () => {
    expect(intakeGroups(finishedProfile())).toEqual(['about', 'goal', 'life', 'health']);
    expect(intakeGroups(finishedProfile(nothingSaved))).toEqual([
      'about',
      'goal',
      'life',
      'health',
    ]);
    expect(intakeGroups(closed())).toEqual(['about', 'goal', 'life', 'health']);
    expect(intakeGroups(closed({ ...nothingSaved, medications: 'Ventolin' }))).toEqual([
      'about',
      'goal',
      'life',
      'health',
    ]);
    expect(intakeGroups(closed(nothingSaved))).toEqual(['about', 'goal', 'life']);
    // A blank answer is nothing saved.
    expect(intakeGroups(closed({ ...nothingSaved, allergies: '  ' }))).toEqual([
      'about',
      'goal',
      'life',
    ]);
  });

  it('picks up past Health while it is closed', () => {
    const halfway = (overrides: Parameters<typeof halfwayProfile>[0] = {}) =>
      halfwayProfile({ selfDirected: true, healthStepOpen: false, ...overrides });

    expect(firstOpenStep(halfway())).toBe('life');
    expect(firstOpenStep(halfway({ workType: 'Teacher' }))).toBe('start');
    expect(firstOpenStep(newProfile({ healthStepOpen: false }))).toBe('about');
    // On Max the step is open again, and an empty one is where they pick up.
    expect(firstOpenStep(halfwayProfile({ selfDirected: true, workType: 'Teacher' }))).toBe(
      'health',
    );
  });

  it('moves on from a step that has gone, never to one that is not there', () => {
    const four = intakeSteps(false);
    const five = intakeSteps(true);

    expect(stepShown('health', four)).toBe('start');
    expect(stepShown('life', four)).toBe('life');
    expect(stepShown('health', five)).toBe('health');
    expect(stepAfter('life', four)).toBe('start');
    expect(stepAfter('life', five)).toBe('health');
    expect(stepAfter('health', four)).toBe('start');
    expect(stepAfter('start', four)).toBeNull();
  });

  it('sends the saved health answers back as they are, never emptied and never what was typed', () => {
    const profile = closed();
    const saved = valuesFromProfile(profile, DEFAULTS);
    const emptied = typed({ allergies: '', previousInjuries: '', medications: 'Typed' }, saved);

    // Whatever step is saved, the health boxes are the server's: Peanuts stays, nothing stays nothing.
    for (const step of ['about', 'goal', 'life', 'health', 'start'] as const) {
      const sent = withSavedHealth(mergeSteps(saved, emptied, [step]), saved, profile);
      const request = toUpdateRequest(sent, profile.version);
      expect(request.allergies).toBe('Peanuts');
      expect(request.medications).toBeNull();
      expect(request.previousInjuries).toBe('Left knee, 2023');
    }
    // While open, the health step sends what was typed, as before.
    const open = finishedProfile();
    const sentOpen = withSavedHealth(mergeSteps(saved, emptied, ['health']), saved, open);
    expect(toUpdateRequest(sentOpen, 9)).toMatchObject({
      allergies: null,
      medications: 'Typed',
      previousInjuries: null,
    });
  });

  it('knows the server’s refusal by its code alone', () => {
    const refusal = (body: unknown, status = 409) => new HttpErrorResponse({ status, error: body });

    expect(
      isHealthStepClosed(
        refusal({
          code: 'health_step_closed',
          message: "Health answers open on Max, TB Gym's coaching.",
        }),
      ),
    ).toBe(true);
    expect(isHealthStepClosed(refusal({ code: 'concurrency_conflict' }))).toBe(false);
    expect(isHealthStepClosed(refusal({ title: 'health_step_closed' }))).toBe(false);
    expect(isHealthStepClosed(refusal(null, 500))).toBe(false);
    expect(isHealthStepClosed(new Error('health_step_closed'))).toBe(false);
  });

  it('says why in the app’s own words, to the person and to their coach', () => {
    expect(healthClosedRefusal({ kind: 'self', voice: 'client' })).toBe(
      'Health answers open on Max, TB Gym’s coaching. Your other answers can still be saved.',
    );
    expect(healthClosedRefusal({ kind: 'client', name: 'Rana' })).toBe(
      'Health answers open on Max, TB Gym’s coaching. Rana’s other answers can still be saved.',
    );
    expect(healthClosedNote()).toBe(
      'Health answers open on Max, TB Gym’s coaching, so these can’t be changed now.',
    );
  });
});

describe('what each step says', () => {
  const CLIENT = { kind: 'self', voice: 'client' } as const;
  const TRAINEE = { kind: 'self', voice: 'trainee' } as const;
  const MAX = { kind: 'self', voice: 'max' } as const;
  const UNKNOWN = { kind: 'self', voice: 'unknown' } as const;
  const ledes = (subject: Parameters<typeof stepLede>[1]) =>
    (['about', 'goal', 'life'] as const).map((step) => stepLede(step, subject));

  it('names a step for the person and for their coach', () => {
    expect(groupTitle('about', CLIENT)).toBe('About you');
    expect(groupTitle('life', TRAINEE)).toBe('Your day and food');
    expect(groupTitle('about', { kind: 'client', name: 'Rana' })).toBe('About Rana');
    expect(groupTitle('goal', { kind: 'client', name: 'Rana' })).toBe('Rana’s goal');
    expect(groupTitle('start', { kind: 'client', name: 'Rana' })).toBe('Starting weight');
    expect(stepName('life')).toBe('Day and food');
    expect(stepLede('health', CLIENT)).toContain('Leave a box empty if nothing applies.');
  });

  it('gives a coach’s client, and a trainee Max coaches, their coach’s reasons as before', () => {
    const coached = [
      'So your coach knows who they are working with.',
      'What do you want out of coaching? Your coach builds your plan around it.',
      'So your plan fits the way you live and eat. All of this is optional.',
    ];
    expect(ledes(CLIENT)).toEqual(coached);
    expect(ledes(MAX)).toEqual(coached);
  });

  it('gives a trainee TB Gym’s reasons, with no coach (T3)', () => {
    expect(ledes(TRAINEE)).toEqual([
      'So TB Gym knows who you are.',
      'What do you want out of training?',
      'All of this is optional.',
    ]);
  });

  it('says what is true for anyone before the profile says who reads, never a coach’s words nor TB Gym’s', () => {
    const words = ledes(UNKNOWN);
    expect(words).toEqual([
      'A few details about you.',
      'What do you want out of training?',
      'All of this is optional.',
    ]);
    for (const line of words) {
      // Neither a coach, nor a coaching space a trainee never reads of (section 1).
      expect(line).not.toContain('your coach');
      expect(line).not.toContain('TB Gym');
    }
  });

  it('keeps the health and weight steps’ reasons for every voice', () => {
    for (const subject of [CLIENT, TRAINEE, MAX, UNKNOWN]) {
      expect(stepLede('health', subject)).toBe(stepLede('health', CLIENT));
      expect(stepLede('start', subject)).toBe(
        'Your starting weight is where your progress is measured from.',
      );
    }
  });
});

describe('checking the first step', () => {
  it('asks for names, the date of birth and the height when they are required', () => {
    const errors = stepErrors('about', typed({ firstName: ' ', lastName: '' }, blank()), STRICT);

    expect(errors['firstName']).toEqual(['Enter a first name.']);
    expect(errors['lastName']).toEqual(['Enter a last name.']);
    expect(errors['birthDate']).toEqual(['Enter a date of birth: day, month and year.']);
    expect(errors['heightValue']).toEqual(['Enter a height.']);
  });

  it('lets a coach save what they know of a client who is still setting up', () => {
    expect(stepErrors('about', blank(), LENIENT)).toEqual({});
    // A half-typed date is wrong whoever types it.
    expect(
      stepErrors('about', typed({ birthStatus: 'incomplete' }, blank()), LENIENT)['birthDate'],
    ).toEqual(['Enter the day, month and year, or leave all three empty.']);
  });

  it('holds the date of birth to an adult of a possible age', () => {
    const born = (birthDate: string) =>
      stepErrors('about', typed({ birthDate, birthStatus: 'valid' }), STRICT)['birthDate'];

    expect(born('2008-10-10')).toBeUndefined();
    expect(born('2008-10-11')).toEqual(['You have to be 18 or older.']);
    expect(born('1906-10-10')).toBeUndefined();
    expect(born('1906-10-09')).toEqual(['Check the year: that is more than 120 years ago.']);
    expect(
      stepErrors('about', typed({ birthStatus: 'invalid', birthDate: '' }), STRICT)['birthDate'],
    ).toEqual(['That day does not exist. Check the day and the month.']);
  });

  it('says the age to its reader: the person themselves, or the staff about a client (CX45b1)', () => {
    const young = typed({ birthDate: '2008-10-11', birthStatus: 'valid' });

    expect(stepErrors('about', young, STRICT)['birthDate']).toEqual([
      'You have to be 18 or older.',
    ]);
    expect(stepErrors('about', young, { ...STRICT, whose: 'client' })['birthDate']).toEqual([
      'Clients have to be 18 or older.',
    ]);
    expect(stepErrors('about', young, LENIENT)['birthDate']).toEqual([
      'Clients have to be 18 or older.',
    ]);
  });

  it('holds the height to the server’s 50 to 300 cm, whichever unit it is typed in', () => {
    const tall = (heightValue: number, heightUnit: 'Centimeter' | 'Inch') =>
      stepErrors('about', typed({ heightValue, heightUnit }), STRICT)['heightValue'];

    expect(tall(50, 'Centimeter')).toBeUndefined();
    expect(tall(300, 'Centimeter')).toBeUndefined();
    expect(tall(49.9, 'Centimeter')).toEqual(['Height has to be between 50 and 300 cm.']);
    expect(tall(301, 'Centimeter')).toEqual(['Height has to be between 50 and 300 cm.']);
    expect(tall(19.7, 'Inch')).toBeUndefined();
    expect(tall(118.1, 'Inch')).toBeUndefined();
    expect(tall(19.68, 'Inch')).toEqual(['Height has to be between 19.7 and 118.1 inches.']);
    expect(tall(118.2, 'Inch')).toEqual(['Height has to be between 19.7 and 118.1 inches.']);
    expect(heightCentimeters(66, 'Inch')).toBeCloseTo(167.64, 2);
  });

  it('keeps names, the phone number and the text within the server’s limits', () => {
    const errors = stepErrors(
      'about',
      typed({ firstName: 'a'.repeat(101), lastName: 'b'.repeat(101), phoneNumber: '7'.repeat(33) }),
      STRICT,
    );

    expect(errors['firstName']).toEqual(['Keep it to 100 characters.']);
    expect(errors['lastName']).toEqual(['Keep it to 100 characters.']);
    expect(errors['phoneNumber']).toEqual(['Keep it to 32 characters.']);
    // Within 32 characters, a new phone of 32 digits breaks the phone rule (CX45b1).
    expect(
      stepErrors('about', typed({ phoneNumber: '7'.repeat(32) }), STRICT)['phoneNumber'],
    ).toEqual([PHONE_WORDS]);
  });

  it('holds a new or changed phone to the rule, and lets a stored or emptied one pass (CX45b1)', () => {
    const phone = (phoneNumber: string, savedPhone: string) =>
      stepErrors('about', typed({ phoneNumber }), { ...STRICT, savedPhone })['phoneNumber'];

    // New, and changed.
    expect(phone('call me maybe', '')).toEqual([PHONE_WORDS]);
    expect(phone('+96170123456 or 03', PHONE)).toEqual([PHONE_WORDS]);
    expect(phone('123456', '')).toEqual([PHONE_WORDS]);
    expect(phone('+961 70 123 456', '')).toBeUndefined();
    expect(phone('(01) 234-567', PHONE)).toBeUndefined();
    // Stored and unchanged, even one that breaks the rule, so another answer can still be saved.
    expect(phone('call me maybe', 'call me maybe')).toBeUndefined();
    expect(phone(' call me maybe ', 'call me maybe')).toBeUndefined();
    expect(phone(PHONE, PHONE)).toBeUndefined();
    // Emptied.
    expect(phone('', 'call me maybe')).toBeUndefined();
    expect(phone('   ', PHONE)).toBeUndefined();
    // The staff's sheet holds a changed phone to the same rule.
    expect(
      stepErrors('about', typed({ phoneNumber: 'call me maybe' }), {
        ...LENIENT,
        savedPhone: PHONE,
      })['phoneNumber'],
    ).toEqual([PHONE_WORDS]);
  });
});

describe('checking the other steps', () => {
  it('asks for a goal only when one is required, and limits the text', () => {
    expect(stepErrors('goal', blank(), STRICT)['goals']).toEqual([
      'Write at least one goal, even a short one.',
    ]);
    expect(stepErrors('goal', blank(), LENIENT)).toEqual({});
    expect(stepErrors('goal', typed({ goals: 'x'.repeat(4001) }), STRICT)['goals']).toEqual([
      'Keep it to 4,000 characters.',
    ]);
    expect(
      stepErrors('goal', typed({ trainingBackground: 'x'.repeat(4001) }), STRICT)[
        'trainingBackground'
      ],
    ).toEqual(['Keep it to 4,000 characters.']);
  });

  it('takes daily steps as a whole number from 0 to 100,000, or nothing', () => {
    const steps = (averageDailySteps: number | null) =>
      stepErrors('life', typed({ averageDailySteps }), STRICT)['averageDailySteps'];

    expect(steps(null)).toBeUndefined();
    expect(steps(0)).toBeUndefined();
    expect(steps(100000)).toBeUndefined();
    expect(steps(100001)).toEqual(['Use a whole number from 0 to 100,000, or leave it empty.']);
    expect(steps(-1)).toEqual(['Use a whole number from 0 to 100,000, or leave it empty.']);
    expect(steps(7.5)).toEqual(['Use a whole number from 0 to 100,000, or leave it empty.']);
    expect(stepErrors('life', typed({ workType: 'w'.repeat(201) }), STRICT)['workType']).toEqual([
      'Keep it to 200 characters.',
    ]);
  });

  it('asks for nothing on the health step but keeps each answer to 4,000 characters', () => {
    expect(stepErrors('health', blank(), STRICT)).toEqual({});
    expect(
      stepErrors('health', typed({ medications: 'm'.repeat(4001) }), STRICT)['medications'],
    ).toEqual(['Keep it to 4,000 characters.']);
  });

  it('asks for the starting weight within 20 to 500 kg, and a real day that has happened', () => {
    const weighed = (patch: Partial<IntakeValues>) => stepErrors('start', typed(patch), STRICT);

    expect(weighed({ weightValue: null })['weightValue']).toEqual(['Enter a weight.']);
    expect(weighed({ weightValue: 70 })).toEqual({});
    expect(weighed({ weightValue: 19.9 })['weightValue']).toEqual([
      'Weight has to be between 20 and 500 kg.',
    ]);
    expect(weighed({ weightValue: 501 })['weightValue']).toEqual([
      'Weight has to be between 20 and 500 kg.',
    ]);
    expect(weighed({ weightValue: 44.1, weightUnit: 'Pound' })['weightValue']).toBeUndefined();
    expect(weighed({ weightValue: 1102.3, weightUnit: 'Pound' })['weightValue']).toBeUndefined();
    expect(weighed({ weightValue: 44, weightUnit: 'Pound' })['weightValue']).toEqual([
      'Weight has to be between 44.1 and 1,102.3 lb.',
    ]);
    expect(weighed({ weightValue: 1102.4, weightUnit: 'Pound' })['weightValue']).toEqual([
      'Weight has to be between 44.1 and 1,102.3 lb.',
    ]);
    expect(weightKilograms(100, 'Pound')).toBeCloseTo(45.359237, 6);

    expect(weighed({ weightValue: 70, weighedOn: TODAY })).toEqual({});
    expect(weighed({ weightValue: 70, weighedOn: '2026-10-11' })['weighedOn']).toEqual([
      'That day has not happened yet. Choose today or an earlier day.',
    ]);
    expect(weighed({ weightValue: 70, weighedOn: '' })['weighedOn']).toEqual([
      'Choose the day you weighed.',
    ]);
  });

  it('checks every step of a sheet or a whole profile at once', () => {
    const errors = allErrors(['about', 'goal'], blank(), STRICT);

    expect(Object.keys(errors).sort()).toEqual(['birthDate', 'goals', 'heightValue']);
  });
});

describe('what is sent', () => {
  it('sends the whole intake with blanks as nothing, names trimmed and the version it read', () => {
    const request = toUpdateRequest(
      typed({
        firstName: ' Rana ',
        phoneNumber: '   ',
        medications: '',
        goals: ' Run a 10k. ',
      }),
      9,
    );

    expect(request).toEqual({
      firstName: 'Rana',
      lastName: 'Haddad',
      phoneNumber: null,
      birthDate: '1996-04-02',
      heightValue: 168,
      heightUnit: 'Centimeter',
      workType: 'Desk job, two days a week on site',
      averageDailySteps: 6500,
      trainingBackground: 'Ran on and off for years.\nGym twice a week since January.',
      foodPreferences: 'Rice, chicken, labneh',
      foodAversions: 'Okra',
      goals: 'Run a 10k.',
      allergies: 'Peanuts',
      medications: null,
      previousInjuries: 'Left knee, 2023',
      version: 9,
    });
  });

  it('sends the height value and unit together or not at all, and no date for an empty one', () => {
    const request = toUpdateRequest(blank(), 4);

    expect(request.heightValue).toBeNull();
    expect(request.heightUnit).toBeNull();
    expect(request.birthDate).toBeNull();
    expect(request.averageDailySteps).toBeNull();
  });

  it('sends the first run’s two answers as their words, with every other answer as the profile holds it (T4b)', () => {
    // A trainee of TB Gym's own space on Free: the Health step is closed and the date of birth may not be emptied.
    const profile = newProfile({
      selfDirected: true,
      healthStepOpen: false,
      phoneNumber: '+96170123456',
      birthDate: '1996-04-02',
      heightCentimeters: 168,
      heightEnteredValue: 168,
      heightEnteredUnit: 'Centimeter',
      workType: 'Desk job',
      averageDailySteps: 6500,
      foodPreferences: 'Rice, chicken, labneh',
      allergies: 'Peanuts',
      previousInjuries: 'Left knee, 2023',
    });

    expect(firstRunRequest(profile, 'Build muscle', 'Under a year')).toEqual({
      firstName: 'Rana',
      lastName: 'Haddad',
      phoneNumber: '+96170123456',
      birthDate: '1996-04-02',
      heightValue: 168,
      heightUnit: 'Centimeter',
      workType: 'Desk job',
      averageDailySteps: 6500,
      trainingBackground: 'Under a year',
      foodPreferences: 'Rice, chicken, labneh',
      foodAversions: null,
      goals: 'Build muscle',
      allergies: 'Peanuts',
      medications: null,
      previousInjuries: 'Left knee, 2023',
      version: 4,
    });
  });

  it('keeps the saved answer of the question the first run left unpicked, and the version it read', () => {
    const profile = halfwayProfile();

    expect(firstRunRequest(profile, null, 'New to it')).toEqual(
      toUpdateRequest(
        { ...valuesFromProfile(profile, DEFAULTS), trainingBackground: 'New to it' },
        6,
      ),
    );
    expect(firstRunRequest(profile, null, 'New to it').goals).toBe(
      'Run a 10k in under an hour by June.',
    );
    expect(firstRunRequest(finishedProfile(), 'Stay active', null)).toMatchObject({
      goals: 'Stay active',
      trainingBackground: 'Ran on and off for years.\nGym twice a week since January.',
      version: 9,
    });
  });

  it('finishes setting up only with a weight, and sends it with its unit and day', () => {
    expect(toCompleteRequest(finished(), 9)).toBeNull();

    const request = toCompleteRequest(
      typed({ weightValue: 154.5, weightUnit: 'Pound', weighedOn: '2026-10-09' }),
      9,
    );

    expect(request).toEqual({
      intake: expect.objectContaining({ firstName: 'Rana', version: 9 }),
      initialBodyweightValue: 154.5,
      initialBodyweightUnit: 'Pound',
      measurementDate: '2026-10-09',
    });
  });
});

describe('the answers as a person reads them', () => {
  it('lists a finished profile in plain words, long answers on their own line', () => {
    const rows = (group: 'about' | 'goal' | 'life' | 'health') =>
      answerRows(finishedProfile(), group, LOCALE).map((row) => [row.label, row.value]);

    expect(rows('about')).toEqual([
      ['Name', 'Rana Haddad'],
      ['Email', 'rana@example.test'],
      ['Phone number', '+96170123456'],
      ['Date of birth', '2 Apr 1996'],
      ['Height', '168 cm'],
    ]);
    expect(rows('life')).toEqual([
      ['Work', 'Desk job, two days a week on site'],
      ['Average daily steps', '6,500'],
      ['Favorite foods', 'Rice, chicken, labneh'],
      ['Foods to avoid', 'Okra'],
    ]);
    expect(rows('health')).toEqual([
      ['Allergies', 'Peanuts'],
      ['Medications', null],
      ['Previous injuries', 'Left knee, 2023'],
    ]);
    expect(answerRows(finishedProfile(), 'goal', LOCALE).map((row) => row.longText)).toEqual([
      true,
      true,
    ]);
    expect(answerRows(finishedProfile(), 'about', LOCALE)[0].longText).toBe(false);
  });

  it('says the age beside the date of birth, for the coaching space’s today (critique B6)', () => {
    const birth = (today: string | null) =>
      answerRows(finishedProfile({ birthDate: '1983-12-24' }), 'about', LOCALE, today).find(
        (row) => row.key === 'birthDate',
      )?.value;

    expect(birth('2026-10-30')).toBe('24 Dec 1983 (42)');
    expect(birth('2026-12-23')).toBe('24 Dec 1983 (42)');
    expect(birth('2026-12-24')).toBe('24 Dec 1983 (43)');
    // Without a day to count to, only the date.
    expect(birth(null)).toBe('24 Dec 1983');
  });

  it('shows a height in the unit it was typed in, and nothing as nothing', () => {
    const inches = answerRows(
      finishedProfile({ heightEnteredValue: 66.5, heightEnteredUnit: 'Inch' }),
      'about',
      LOCALE,
    );

    expect(inches.find((row) => row.key === 'height')?.value).toBe('66.5 in');
    expect(answerRows(newProfile(), 'about', LOCALE).map((row) => row.value)).toEqual([
      'Rana Haddad',
      'rana@example.test',
      null,
      null,
      null,
    ]);
  });
});

describe('a trainee off Max, whose answers are their profile (CX13b2)', () => {
  const TRAINEE: IntakeSubject = { kind: 'self', voice: 'trainee' };
  const MAX: IntakeSubject = { kind: 'self', voice: 'max' };
  const CLIENT: IntakeSubject = { kind: 'self', voice: 'client' };
  const UNKNOWN: IntakeSubject = { kind: 'self', voice: 'unknown' };
  const STAFF: IntakeSubject = { kind: 'client', name: 'Rana' };

  it('is only a trainee off Max reading their own answers', () => {
    expect([TRAINEE, MAX, CLIENT, UNKNOWN, STAFF].map(answersAreOptional)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it('holds a sheet to the date of birth, height and a goal once set up, or on one’s own unless off Max', () => {
    const notStarted = newProfile();
    const halfway = halfwayProfile();
    const done = finishedProfile();
    expect(answersRequired(notStarted, TRAINEE)).toBe(false);
    expect(answersRequired(halfway, TRAINEE)).toBe(false);
    // A finished profile keeps its height and goal required for everyone (CLI-004, SEC-3).
    expect(answersRequired(done, TRAINEE)).toBe(true);
    expect(answersRequired(notStarted, MAX)).toBe(true);
    expect(answersRequired(notStarted, CLIENT)).toBe(true);
    expect(answersRequired(notStarted, UNKNOWN)).toBe(true);
    expect(answersRequired(notStarted, STAFF)).toBe(false);
    expect(answersRequired(done, STAFF)).toBe(true);
  });

  it('lets a name be fixed with no height, and keeps the date of birth by its own check', () => {
    const lenientTrainee = {
      today: TODAY,
      required: false,
      savedPhone: '',
      whose: 'self',
      birthDateStays: true,
    } as const;
    const kept = valuesFromProfile(newProfile({ birthDate: '1996-04-02' }), DEFAULTS);
    expect(stepErrors('about', typed({ firstName: 'Rania' }, kept), lenientTrainee)).toEqual({});

    // Emptied: refused in the server's own words (T1a), the height still free.
    const emptied = typed({ birthDate: '', birthStatus: 'empty' }, kept);
    expect(stepErrors('about', emptied, lenientTrainee)).toEqual({
      birthDate: ['Your date of birth stays on your profile. Change it if it is wrong.'],
    });
    // Without the flag nothing holds it (the staff's sheet of a client setting up).
    expect(stepErrors('about', emptied, LENIENT)).toEqual({});
    // A required one still reads the required words.
    expect(
      stepErrors('about', emptied, { ...lenientTrainee, required: true })['birthDate'],
    ).toEqual(['Enter a date of birth: day, month and year.']);
  });

  it('asks a height only once one is kept or the profile is set up', () => {
    expect(heightAsked(newProfile(), TRAINEE)).toBe(false);
    expect(heightAsked(newProfile({ onboardingStatus: 'InProgress' }), TRAINEE)).toBe(false);
    expect(heightAsked(halfwayProfile(), TRAINEE)).toBe(true);
    expect(
      heightAsked(finishedProfile({ heightEnteredValue: null, heightEnteredUnit: null }), TRAINEE),
    ).toBe(true);
    expect(heightAsked(newProfile(), MAX)).toBe(true);
    expect(heightAsked(newProfile(), STAFF)).toBe(true);
  });

  it('shows Your goal and Your day and food only while they hold an answer', () => {
    const closed = {
      healthStepOpen: false,
      allergies: null,
      medications: null,
      previousInjuries: null,
    };
    expect(shownGroups(newProfile(closed), TRAINEE)).toEqual(['about']);
    expect(
      shownGroups(newProfile({ ...closed, trainingBackground: 'Ran before.' }), TRAINEE),
    ).toEqual(['about', 'goal']);
    expect(shownGroups(newProfile({ ...closed, averageDailySteps: 4000 }), TRAINEE)).toEqual([
      'about',
      'life',
    ]);
    // Held health answers stay readable, as for everyone (N9c5a).
    expect(shownGroups(finishedProfile({ healthStepOpen: false }), TRAINEE)).toEqual([
      'about',
      'goal',
      'life',
      'health',
    ]);
    // Everyone else keeps every card.
    expect(shownGroups(newProfile(), MAX)).toEqual(['about', 'goal', 'life', 'health']);
    expect(shownGroups(newProfile(closed), STAFF)).toEqual(intakeGroups(newProfile(closed)));
  });
});
