import { describe, expect, it } from 'vitest';
import type { HouseSetting } from '../../core/api/generated';
import {
  emptyHouse,
  HOUSE_COACH_LINE_ONE,
  HOUSE_COACH_LINE_TWO,
  HOUSE_COACH_NAME,
  HOUSE_ID,
  HOUSE_NAME,
  HOUSE_WHATSAPP_HOURS,
  HOUSE_WHATSAPP_NUMBER,
  HOUSE_WHISH_NUMBER,
  houseAdmin,
  houseSetting,
  houseWithCoachCard,
  houseWithContact,
  houseWithEverySetting,
  noHouse,
} from '../../../testing/platform-admin-fixtures';
import {
  changedLine,
  documentsLine,
  type HouseSignUp,
  type HouseWorkspace,
  houseSettingWords,
  houseZoneLabel,
  lineForm,
  placesContext,
  settingValueText,
  signUpLine,
  signUpPill,
  signUpSettingsFilled,
  textSettingForm,
  toHouseAdmin,
  toHouseSetting,
  weekRange,
  whatsAppNumberForm,
  whishNumberForm,
} from './platform-house.models';

const LOCALE = 'en-LB';

/** The house as the page holds it: TB Gym's own space on Beirut's clock, on Thu 12 Nov 2026. */
const BEIRUT: HouseWorkspace = {
  tenantId: HOUSE_ID,
  name: HOUSE_NAME,
  timeZoneId: 'Asia/Beirut',
  currentDate: '2026-11-12',
};

/**
 * This week's sign-up: Monday 9 to Sunday 15 November, open, 8 places taken and 3 waiting, 12 exercises in
 * the library, 2 documents to accept and 5 asks for a home program.
 */
const week = (overrides: Partial<HouseSignUp> = {}): HouseSignUp => ({
  status: 'Open',
  weekStartsOn: '2026-11-09',
  weekEndsOnExclusive: '2026-11-16',
  signUpsThisWeek: 8,
  waitingForConfirmation: 3,
  exercisesInUse: 12,
  documentsToAccept: 2,
  homeProgramAsks: 5,
  ...overrides,
});

/** Sign-up's two settings filled (23 a week, age 19), and both empty, as the page holds them. */
const FILLED = toHouseAdmin(houseAdmin()).settings;
const UNFILLED = toHouseAdmin(emptyHouse()).settings;

describe('The house as the platform admin reads it (notes plan N9a2)', () => {
  describe('read from the API', () => {
    it('keeps the house, its settings in the server’s order and this week’s sign-up', () => {
      expect(toHouseAdmin(houseAdmin())).toEqual({
        house: BEIRUT,
        settings: [
          {
            setting: 'SignUpsPerWeek',
            value: '23',
            version: 3,
            changedAtUtc: '2026-10-08T21:30:00Z',
            changedByName: 'Samir Aoun',
          },
          {
            setting: 'MinimumSignUpAge',
            value: '19',
            version: 1,
            changedAtUtc: '2026-11-12T07:15:00Z',
            changedByName: 'Samir Aoun',
          },
        ],
        signUp: week(),
      });
    });

    it('reads the numbers the API may send as text as numbers', () => {
      const read = toHouseAdmin(
        houseAdmin({
          settings: [houseSetting({ version: '12' })],
          signUp: {
            ...houseAdmin().signUp!,
            signUpsThisWeek: '8',
            waitingForConfirmation: '0',
            exercisesInUse: '0',
            documentsToAccept: '1',
            homeProgramAsks: '0',
          },
        }),
      );

      expect(read.settings[0].version).toBe(12);
      expect(read.signUp).toEqual(
        week({
          waitingForConfirmation: 0,
          exercisesInUse: 0,
          documentsToAccept: 1,
          homeProgramAsks: 0,
        }),
      );
    });

    it('reads a setting never changed as empty at version 0, with no day and no name', () => {
      expect(toHouseSetting({ setting: 'MinimumSignUpAge', value: null, version: 0 })).toEqual({
        setting: 'MinimumSignUpAge',
        value: null,
        version: 0,
        changedAtUtc: null,
        changedByName: null,
      });
      expect(
        toHouseAdmin(emptyHouse()).settings.map((row) => [row.setting, row.value, row.version]),
      ).toEqual([
        ['SignUpsPerWeek', null, 0],
        ['MinimumSignUpAge', null, 0],
      ]);
    });

    it('leaves off a setting the server names before this page has words for it', () => {
      const house = houseAdmin();
      const read = toHouseAdmin({
        ...house,
        settings: [
          ...house.settings,
          { ...house.settings[0], setting: 'SomethingNew' as HouseSetting, value: '7' },
        ],
      });

      expect(read.settings.map((row) => row.setting)).toEqual([
        'SignUpsPerWeek',
        'MinimumSignUpAge',
      ]);
    });

    it('keeps the house’s Whish number with the other settings, as the server keeps it (N9c2)', () => {
      const read = toHouseAdmin(houseWithEverySetting());

      expect(read.settings.map((row) => row.setting)).toEqual([
        'SignUpsPerWeek',
        'MinimumSignUpAge',
        'FreeProgressDays',
        'MediaStorageGigabytes',
        'WhishNumber',
      ]);
      expect(read.settings[4]).toEqual({
        setting: 'WhishNumber',
        value: HOUSE_WHISH_NUMBER,
        version: 1,
        changedAtUtc: '2026-11-12T08:00:00Z',
        changedByName: 'Samir Aoun',
      });
    });

    it('keeps Max’s places last, in the server’s order, now that the page has words for it (N9c5b)', () => {
      const house = houseWithEverySetting();
      const read = toHouseAdmin({
        ...house,
        settings: [
          ...house.settings,
          {
            ...house.settings[0],
            setting: 'MaxPlaces',
            value: null,
            version: 0,
            changedAtUtc: null,
            changedByUserId: null,
            changedByName: null,
          },
        ],
      });

      expect(read.settings.map((row) => row.setting)).toEqual([
        'SignUpsPerWeek',
        'MinimumSignUpAge',
        'FreeProgressDays',
        'MediaStorageGigabytes',
        'WhishNumber',
        'MaxPlaces',
      ]);
      expect(read.settings[5]).toEqual({
        setting: 'MaxPlaces',
        value: null,
        version: 0,
        changedAtUtc: null,
        changedByName: null,
      });
    });

    it('keeps the WhatsApp number and its hours last, in the server’s order, now that the page has words for them (CX02b)', () => {
      const read = toHouseAdmin(houseWithContact());

      expect(read.settings.map((row) => row.setting)).toEqual([
        'SignUpsPerWeek',
        'MinimumSignUpAge',
        'FreeProgressDays',
        'MediaStorageGigabytes',
        'WhishNumber',
        'MaxPlaces',
        'RoutinesOnFree',
        'OwnExercisesPerTrainee',
        'ContactWhatsApp',
        'ContactWhatsAppHours',
      ]);
      expect(read.settings.slice(-2).map((row) => [row.setting, row.value, row.version])).toEqual([
        ['ContactWhatsApp', HOUSE_WHATSAPP_NUMBER, 1],
        ['ContactWhatsAppHours', HOUSE_WHATSAPP_HOURS, 1],
      ]);
    });

    it('keeps the coach card’s first name and two lines last, in the server’s order, now that the page has words for them (CX19c)', () => {
      const read = toHouseAdmin(houseWithCoachCard());

      expect(read.settings.map((row) => row.setting).slice(-4)).toEqual([
        'ContactWhatsAppHours',
        'CoachCardName',
        'CoachCardLineOne',
        'CoachCardLineTwo',
      ]);
      expect(read.settings.slice(-3).map((row) => [row.setting, row.value, row.version])).toEqual([
        ['CoachCardName', HOUSE_COACH_NAME, 1],
        ['CoachCardLineOne', HOUSE_COACH_LINE_ONE, 1],
        ['CoachCardLineTwo', HOUSE_COACH_LINE_TWO, 1],
      ]);
    });

    it('has no house, no settings and no sign-up while no space is marked', () => {
      expect(toHouseAdmin(noHouse())).toEqual({ house: null, settings: [], signUp: null });
    });
  });

  describe('each setting’s words', () => {
    it('has words for every setting the API names, with the server’s own bounds (CLI-023)', () => {
      const words = houseSettingWords();

      expect(Object.keys(words).sort()).toEqual([
        'CoachCardLineOne',
        'CoachCardLineTwo',
        'CoachCardName',
        'ContactWhatsApp',
        'ContactWhatsAppHours',
        'FreeProgressDays',
        'MaxPlaces',
        'MediaStorageGigabytes',
        'MinimumSignUpAge',
        'OwnExercisesPerTrainee',
        'RoutinesOnFree',
        'SignUpsPerWeek',
        'WhishNumber',
      ]);
      expect(words.SignUpsPerWeek).toEqual({
        kind: 'number',
        label: 'New sign-ups a week',
        inSentence: 'new sign-ups a week',
        help: 'A whole number from 0 to 10,000. Empty or 0 keeps sign-up closed.',
        reason: 'Enter a whole number from 0 to 10,000, or leave it empty.',
        min: 0,
        max: 10_000,
        unit: 'count',
      });
      expect(words.MinimumSignUpAge).toEqual({
        kind: 'number',
        label: 'Youngest age that may sign up',
        inSentence: 'the youngest age that may sign up',
        help: 'From 18 to 100. Empty keeps sign-up closed. TB Gym is for adults, so it can’t be under 18.',
        reason: 'Enter an age from 18 to 100, or leave it empty.',
        min: 18,
        max: 100,
        unit: 'count',
      });
      // Notes plan N9b5: Free's window in days, empty meaning no limit, and the house's storage in gigabytes.
      expect(words.FreeProgressDays).toEqual({
        kind: 'number',
        label: 'How far back Free’s Progress reaches',
        inSentence: 'how far back Free’s Progress reaches',
        help: 'Days, from 1 to 3,650. Empty means no limit. Everything a trainee logs is kept, and a paid plan shows all of it.',
        reason: 'Enter a whole number of days from 1 to 3,650, or leave it empty.',
        min: 1,
        max: 3_650,
        unit: 'days',
      });
      expect(words.MediaStorageGigabytes).toEqual({
        kind: 'number',
        label: 'The house’s media storage',
        inSentence: 'the house’s media storage',
        help: 'Whole gigabytes, from 1 to 10,240. Empty gives the house the platform’s allowance, the same as every coaching space’s.',
        reason: 'Enter a whole number of gigabytes from 1 to 10,240, or leave it empty.',
        min: 1,
        max: 10_240,
        unit: 'gigabytes',
      });
      // Notes plan N9c2: the house's Whish number is text, with the server's longest form and no bounds.
      expect(words.WhishNumber).toEqual({
        kind: 'text',
        form: 'whish',
        label: 'Whish number for plans',
        inSentence: 'the Whish number for plans',
        help: 'The number trainees send a plan’s money to by Whish: 6 to 20 digits, with a + in front if you like and spaces between groups. Empty keeps asks for a paid plan closed.',
        reason:
          'Enter 6 to 20 digits, with a + in front if you like and spaces between groups, or leave it empty.',
        maxLength: 40,
      });
      // Notes plan N9c5b: Max's places, never called "places" in its name, which the sign-up card uses.
      expect(words.MaxPlaces).toEqual({
        kind: 'number',
        label: 'Trainees on Max at a time',
        inSentence: 'the number of trainees on Max at a time',
        help: 'A whole number from 0 to 1,000. Empty or 0 keeps Max closed. A booked Max plan keeps its place until it ends.',
        reason: 'Enter a whole number from 0 to 1,000, or leave it empty.',
        min: 0,
        max: 1_000,
        unit: 'count',
      });
      expect(words.MaxPlaces.label).not.toMatch(/place/i);
      // The trainee fix plan's T10a and T10b (D9): Free's routines, 1 to 50, empty keeping them switched off.
      expect(words.RoutinesOnFree).toEqual({
        kind: 'number',
        label: 'Routines on Free',
        inSentence: 'the number of routines on Free',
        help: 'Routines a trainee on Free may keep, a whole number from 1 to 50. Empty keeps routines switched off for every trainee. A paid plan keeps up to 50.',
        reason: 'Enter a whole number of routines from 1 to 50, or leave it empty.',
        min: 1,
        max: 50,
        unit: 'count',
      });
      // The trainee fix plan's T11a and T11b (D4): exercises of one's own, the same number on every plan.
      expect(words.OwnExercisesPerTrainee).toEqual({
        kind: 'number',
        label: 'Exercises of one’s own',
        inSentence: 'the number of exercises of one’s own',
        help: 'How many exercises of their own a trainee keeps, a whole number from 1 to 50, the same on every plan. Empty keeps them switched off for every trainee.',
        reason: 'Enter a whole number of exercises from 1 to 50, or leave it empty.',
        min: 1,
        max: 50,
        unit: 'count',
      });
      // The trainee fix plan's CX02a and CX02b (D11): the number trainees reach TB Gym on, in the website's
      // international form, with room in its box for the spaces the server drops; and its hours, one line of 80.
      expect(words.ContactWhatsApp).toEqual({
        kind: 'text',
        form: 'whatsApp',
        label: 'TB Gym’s WhatsApp number',
        inSentence: 'TB Gym’s WhatsApp number',
        help: 'The number people see on /train while sign-up is open or full, and every trainee sees on Membership, the plan sheets, Me and Get help, for questions about joining and paying. Use TB Gym’s WhatsApp Business number, never a personal phone, in international form, such as +96170123456. Empty shows it nowhere.',
        reason:
          'Enter the WhatsApp number in international form, such as +96170123456, or leave it empty, which shows it nowhere.',
        maxLength: 24,
      });
      expect(words.ContactWhatsAppHours).toEqual({
        kind: 'text',
        form: 'line',
        label: 'WhatsApp hours',
        inSentence: 'the WhatsApp hours',
        help: 'When TB Gym answers there, as people read it beside the number, such as “Mon to Sat, 9:00 to 18:00”. One line, 80 characters at most. Empty shows the number alone.',
        reason:
          'Enter when TB Gym answers on WhatsApp, on one line of 80 characters at most, or leave it empty.',
        maxLength: 80,
      });
      // The trainee fix plan's CX19c (Q2 (a)): TB Gym's coach on the card, a first name of 40 and two lines of 120.
      expect(words.CoachCardName).toEqual({
        kind: 'text',
        form: 'line',
        label: 'Coach on the card: first name',
        inSentence: 'the coach’s first name on the card',
        help: 'The first name trainees read on TB Gym’s coach card and as “by {name}” under each program. Fill it only once the coach has agreed to a public photo and name. Empty shows no card.',
        reason:
          'Enter the coach’s first name on one line, 40 characters at most, or leave it empty, which shows no card.',
        maxLength: 40,
      });
      expect(words.CoachCardLineOne).toEqual({
        kind: 'text',
        form: 'line',
        label: 'Coach on the card: first line',
        inSentence: 'the card’s first line',
        help: 'True qualifications and years, such as “Personal trainer since 2015”. Empty leaves it out.',
        reason: 'Enter one line of 120 characters at most, or leave it empty.',
        maxLength: 120,
      });
      expect(words.CoachCardLineTwo).toEqual({
        kind: 'text',
        form: 'line',
        label: 'Coach on the card: second line',
        inSentence: 'the card’s second line',
        help: 'A sentence in the coach’s own words. Empty leaves it out.',
        reason: 'Enter one line of 120 characters at most, or leave it empty.',
        maxLength: 120,
      });
    });

    it('keeps a number setting’s bounds and unit, and a text setting’s form and longest form, by its kind', () => {
      const bounds = Object.values(houseSettingWords()).map((words) =>
        words.kind === 'number'
          ? [words.min, words.max, words.unit]
          : [words.form, words.maxLength],
      );

      expect(bounds).toEqual([
        [0, 10_000, 'count'],
        [18, 100, 'count'],
        [1, 3_650, 'days'],
        [1, 10_240, 'gigabytes'],
        ['whish', 40],
        [0, 1_000, 'count'],
        [1, 50, 'count'],
        [1, 50, 'count'],
        ['whatsApp', 24],
        ['line', 80],
        ['line', 40],
        ['line', 120],
        ['line', 120],
      ]);
    });

    it('shows a value as a number, and an empty one as Empty', () => {
      expect(settingValueText('23', LOCALE)).toBe('23');
      expect(settingValueText('0', LOCALE)).toBe('0');
      expect(settingValueText('10000', LOCALE)).toBe('10,000');
      expect(settingValueText(null, LOCALE)).toBe('Empty');
      expect(settingValueText('', LOCALE)).toBe('Empty');
      expect(settingValueText('   ', LOCALE)).toBe('Empty');
      // Something that is not a number is shown as the server keeps it, never as 0.
      expect(settingValueText('soon', LOCALE)).toBe('soon');
    });

    it('names a number of days or gigabytes with its unit, and an empty one as Empty (N9b5)', () => {
      const {
        FreeProgressDays: days,
        MediaStorageGigabytes: storage,
        SignUpsPerWeek: count,
      } = houseSettingWords();

      expect(settingValueText('90', LOCALE, days)).toBe('90 days');
      expect(settingValueText('1', LOCALE, days)).toBe('1 day');
      expect(settingValueText('3650', LOCALE, days)).toBe('3,650 days');
      expect(settingValueText('50', LOCALE, storage)).toBe('50 GB');
      expect(settingValueText('10240', LOCALE, storage)).toBe('10,240 GB');
      expect(settingValueText(null, LOCALE, days)).toBe('Empty');
      expect(settingValueText('', LOCALE, storage)).toBe('Empty');
      expect(settingValueText('23', LOCALE, count)).toBe('23');
    });

    it('shows Max’s places as a plain count, and an empty one as Empty (N9c5b)', () => {
      const max = houseSettingWords().MaxPlaces;

      expect(settingValueText('0', LOCALE, max)).toBe('0');
      expect(settingValueText('6', LOCALE, max)).toBe('6');
      expect(settingValueText('1000', LOCALE, max)).toBe('1,000');
      expect(settingValueText(null, LOCALE, max)).toBe('Empty');
      expect(settingValueText('', LOCALE, max)).toBe('Empty');
    });

    it('shows the Whish number exactly as the server keeps it, never as a number (N9c2)', () => {
      const whish = houseSettingWords().WhishNumber;

      expect(settingValueText('+961 70 123 456', LOCALE, whish)).toBe('+961 70 123 456');
      // As numbers these would read "123,456" and "96,170,123,456".
      expect(settingValueText('123456', LOCALE, whish)).toBe('123456');
      expect(settingValueText('+96170123456', LOCALE, whish)).toBe('+96170123456');
      expect(settingValueText(null, LOCALE, whish)).toBe('Empty');
      expect(settingValueText('  ', LOCALE, whish)).toBe('Empty');
    });

    it('shows the WhatsApp number and its hours exactly as the server keeps them (CX02b)', () => {
      const { ContactWhatsApp: number, ContactWhatsAppHours: hours } = houseSettingWords();

      // As a number this would read "96,170,123,456".
      expect(settingValueText(HOUSE_WHATSAPP_NUMBER, LOCALE, number)).toBe('+96170123456');
      expect(settingValueText(HOUSE_WHATSAPP_HOURS, LOCALE, hours)).toBe(
        'Mon to Sat, 9:00 to 18:00',
      );
      expect(settingValueText('24', LOCALE, hours)).toBe('24');
      expect(settingValueText(null, LOCALE, number)).toBe('Empty');
      expect(settingValueText(null, LOCALE, hours)).toBe('Empty');
    });
  });

  describe('a typed Whish number, in the server’s one form (N9c2, CLI-023)', () => {
    it('takes digits in groups with an optional + in front, each run of spaces made one', () => {
      expect(whishNumberForm('+961 70 123 456')).toBe('+961 70 123 456');
      expect(whishNumberForm('  +961   70 123456 ')).toBe('+961 70 123456');
      expect(whishNumberForm('+ 961 71 234')).toBe('+961 71 234');
      expect(whishNumberForm('+961\t70\n123 456')).toBe('+961 70 123 456');
      expect(whishNumberForm('70123456')).toBe('70123456');
      // 6 and 20 digits, the bounds themselves.
      expect(whishNumberForm('123456')).toBe('123456');
      expect(whishNumberForm('1'.repeat(20))).toBe('1'.repeat(20));
    });

    it('takes 40 characters with their spaces, and no more', () => {
      const twenty = '1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0';

      expect(`+${twenty}`).toHaveLength(40);
      expect(whishNumberForm(`+${twenty}`)).toBe(`+${twenty}`);
      // 41 once its spaces are made one: the server counts before it drops the space after the +.
      expect(`+ ${twenty}`).toHaveLength(41);
      expect(whishNumberForm(`+ ${twenty}`)).toBeNull();
    });

    it('refuses anything but digits and spaces, and fewer than 6 or more than 20 digits', () => {
      expect(whishNumberForm('70-123-456')).toBeNull();
      expect(whishNumberForm('12345')).toBeNull();
      expect(whishNumberForm('1'.repeat(21))).toBeNull();
      expect(whishNumberForm('++961 70 123 456')).toBeNull();
      expect(whishNumberForm('961 70 123 456+')).toBeNull();
      expect(whishNumberForm('+')).toBeNull();
      expect(whishNumberForm('(961) 70 123 456')).toBeNull();
      // Only the digits 0 to 9, as the server: not Arabic-Indic ones.
      expect(whishNumberForm('٧٠١٢٣٤٥٦')).toBeNull();
    });

    it('reads an empty box as empty, which clears the number', () => {
      expect(whishNumberForm('')).toBe('');
      expect(whishNumberForm('   ')).toBe('');
    });
  });

  describe('a typed WhatsApp number, in the website’s international form (CX02a, D11)', () => {
    it('drops every space, tab and line break, and keeps a + and 7 to 15 digits', () => {
      expect(whatsAppNumberForm('+961 70 123 456')).toBe('+96170123456');
      expect(whatsAppNumberForm('  +961\t70\n123 456 ')).toBe('+96170123456');
      expect(whatsAppNumberForm('+ 961 70 123 456')).toBe('+96170123456');
      // 7 and 15 digits, the bounds themselves.
      expect(whatsAppNumberForm('+1234567')).toBe('+1234567');
      expect(whatsAppNumberForm(`+${'1'.repeat(15)}`)).toBe(`+${'1'.repeat(15)}`);
    });

    it('refuses a number with no +, a first digit of 0, too few or too many digits, or anything but digits', () => {
      expect(whatsAppNumberForm('96170123456')).toBeNull();
      expect(whatsAppNumberForm('+0961 70 123 456')).toBeNull();
      expect(whatsAppNumberForm('+123456')).toBeNull();
      expect(whatsAppNumberForm(`+${'1'.repeat(16)}`)).toBeNull();
      expect(whatsAppNumberForm('+961-70-123456')).toBeNull();
      expect(whatsAppNumberForm('+961 (70) 123 456')).toBeNull();
      expect(whatsAppNumberForm('++96170123456')).toBeNull();
      expect(whatsAppNumberForm('+')).toBeNull();
      // Only the digits 0 to 9, as the server: not Arabic-Indic ones.
      expect(whatsAppNumberForm('+٩٦١٧٠١٢٣٤٥٦')).toBeNull();
    });

    it('reads an empty box as empty, which shows trainees no number', () => {
      expect(whatsAppNumberForm('')).toBe('');
      expect(whatsAppNumberForm('   ')).toBe('');
    });
  });

  describe('a typed line of words, such as the WhatsApp hours (CX02a)', () => {
    it('keeps the words as typed once trimmed', () => {
      expect(lineForm('  Mon to Sat, 9:00 to 18:00  ', 80)).toBe('Mon to Sat, 9:00 to 18:00');
      // A line break at either end is trimmed away, as the server trims.
      expect(lineForm('Mon to Sat\n', 80)).toBe('Mon to Sat');
      expect(lineForm('من الاثنين إلى السبت', 80)).toBe('من الاثنين إلى السبت');
    });

    it('takes the setting’s length once trimmed, and no more', () => {
      expect(lineForm('a'.repeat(80), 80)).toBe('a'.repeat(80));
      expect(lineForm(` ${'a'.repeat(80)} `, 80)).toBe('a'.repeat(80));
      expect(lineForm('a'.repeat(81), 80)).toBeNull();
    });

    it('refuses a line break, a tab, another control character or a line or paragraph separator inside', () => {
      expect(lineForm('Mon to Sat\n9:00 to 18:00', 80)).toBeNull();
      expect(lineForm('Mon to Sat\t9:00 to 18:00', 80)).toBeNull();
      expect(lineForm(`Mon to Sat${String.fromCharCode(0x7)}`, 80)).toBeNull();
      expect(lineForm(`Mon to Sat${String.fromCharCode(0x2028)}9:00 to 18:00`, 80)).toBeNull();
      expect(lineForm(`Mon to Sat${String.fromCharCode(0x2029)}9:00 to 18:00`, 80)).toBeNull();
    });

    it('reads an empty box as empty, which shows the number alone', () => {
      expect(lineForm('', 80)).toBe('');
      expect(lineForm('  ', 80)).toBe('');
    });
  });

  describe('a text setting, each by its own rule (CX02b)', () => {
    const text = (
      setting:
        | 'WhishNumber'
        | 'ContactWhatsApp'
        | 'ContactWhatsAppHours'
        | 'CoachCardName'
        | 'CoachCardLineOne'
        | 'CoachCardLineTwo',
    ) => {
      const words = houseSettingWords()[setting];
      if (words.kind !== 'text') throw new Error(`${setting} is not a text setting.`);
      return words;
    };

    it('keeps the Whish number’s groups, as its own rule always has', () => {
      expect(textSettingForm(text('WhishNumber'), '  +961   70 123 456 ')).toBe('+961 70 123 456');
      expect(textSettingForm(text('WhishNumber'), '70123456')).toBe('70123456');
      expect(textSettingForm(text('WhishNumber'), '70-123-456')).toBeNull();
    });

    it('joins the WhatsApp number’s groups, and asks for its +', () => {
      expect(textSettingForm(text('ContactWhatsApp'), '+961 70 123 456')).toBe('+96170123456');
      expect(textSettingForm(text('ContactWhatsApp'), '70123456')).toBeNull();
    });

    it('takes the hours as words, which neither number would', () => {
      expect(textSettingForm(text('ContactWhatsAppHours'), 'Mon to Sat, 9:00 to 18:00')).toBe(
        'Mon to Sat, 9:00 to 18:00',
      );
      expect(textSettingForm(text('ContactWhatsAppHours'), 'a'.repeat(81))).toBeNull();
      expect(textSettingForm(text('ContactWhatsApp'), 'Mon to Sat')).toBeNull();
      expect(textSettingForm(text('WhishNumber'), 'Mon to Sat')).toBeNull();
    });

    it('takes the coach’s first name on one line of 40 and each card line on one of 120, trimmed (CX19c)', () => {
      expect(textSettingForm(text('CoachCardName'), '  Rami  ')).toBe('Rami');
      expect(textSettingForm(text('CoachCardName'), 'a'.repeat(40))).toBe('a'.repeat(40));
      expect(textSettingForm(text('CoachCardName'), 'a'.repeat(41))).toBeNull();
      expect(textSettingForm(text('CoachCardName'), 'Rami\nKhoury')).toBeNull();
      expect(textSettingForm(text('CoachCardName'), '')).toBe('');
      for (const line of ['CoachCardLineOne', 'CoachCardLineTwo'] as const) {
        expect(textSettingForm(text(line), ` ${HOUSE_COACH_LINE_ONE} `)).toBe(HOUSE_COACH_LINE_ONE);
        expect(textSettingForm(text(line), 'a'.repeat(120))).toBe('a'.repeat(120));
        expect(textSettingForm(text(line), 'a'.repeat(121))).toBeNull();
        const separated = `Since 2015${String.fromCharCode(0x2029)}Barbell`;
        expect(textSettingForm(text(line), separated)).toBeNull();
        expect(textSettingForm(text(line), '')).toBe('');
      }
    });

    it('reads an empty box as empty, whatever the setting', () => {
      expect(textSettingForm(text('WhishNumber'), '')).toBe('');
      expect(textSettingForm(text('ContactWhatsApp'), '')).toBe('');
      expect(textSettingForm(text('ContactWhatsAppHours'), '')).toBe('');
    });
  });

  describe('who changed a setting, and when', () => {
    const row = toHouseSetting(houseSetting());

    it('names who changed it and the day, on the house’s clock', () => {
      // 21:30 UTC on Thu 8 Oct is already 00:30 on Fri 9 Oct in Beirut.
      expect(changedLine(row, BEIRUT, LOCALE)).toBe('Changed by Samir Aoun on Fri 9 Oct');
    });

    it('reads the day on the house’s clock wherever the device is', () => {
      const on = (timeZoneId: string) => changedLine(row, { ...BEIRUT, timeZoneId }, LOCALE);

      // Two clocks a day apart for the same moment, so one of them is never the device's.
      expect(on('Pacific/Kiritimati')).toBe('Changed by Samir Aoun on Fri 9 Oct');
      expect(on('America/Los_Angeles')).toBe('Changed by Samir Aoun on Thu 8 Oct');
      expect(on('UTC')).toBe('Changed by Samir Aoun on Thu 8 Oct');
    });

    it('gives the year only for a day outside the house’s current year, on its clock', () => {
      const at = (changedAtUtc: string) => changedLine({ ...row, changedAtUtc }, BEIRUT, LOCALE);

      expect(at('2025-12-30T10:00:00Z')).toBe('Changed by Samir Aoun on 30 Dec 2025');
      // 22:30 UTC on 31 December 2025 is past midnight in Beirut: the house's new year.
      expect(at('2025-12-31T22:30:00Z')).toBe('Changed by Samir Aoun on Thu 1 Jan');
      expect(
        changedLine(
          { ...row, changedAtUtc: '2025-12-31T22:30:00Z' },
          { ...BEIRUT, timeZoneId: 'UTC' },
          LOCALE,
        ),
      ).toBe('Changed by Samir Aoun on 31 Dec 2025');
    });

    it('names no one when the server sends no name', () => {
      expect(changedLine({ ...row, changedByName: null }, BEIRUT, LOCALE)).toBe(
        'Changed on Fri 9 Oct',
      );
      expect(changedLine({ ...row, changedByName: '' }, BEIRUT, LOCALE)).toBe(
        'Changed on Fri 9 Oct',
      );
    });

    it('says Never set for a setting no one has changed', () => {
      expect(changedLine(toHouseSetting(emptyHouse().settings[0]), BEIRUT, LOCALE)).toBe(
        'Never set',
      );
      expect(changedLine({ ...row, changedAtUtc: null }, BEIRUT, LOCALE)).toBe('Never set');
    });
  });

  describe('the house’s week and clock', () => {
    it('names the week from its first day to its last, the end being exclusive', () => {
      expect(weekRange(week(), LOCALE)).toBe('Mon 9 Nov – Sun 15 Nov');
      expect(
        weekRange(week({ weekStartsOn: '2026-12-28', weekEndsOnExclusive: '2027-01-04' }), LOCALE),
      ).toBe('Mon 28 Dec – Sun 3 Jan');
      // A house whose week starts on Saturday.
      expect(
        weekRange(week({ weekStartsOn: '2026-11-07', weekEndsOnExclusive: '2026-11-14' }), LOCALE),
      ).toBe('Sat 7 Nov – Fri 13 Nov');
    });

    it('names the clock by its city and area, as Settings › Name and region does', () => {
      expect(houseZoneLabel(BEIRUT, LOCALE)).toBe('Beirut, Asia');
      expect(
        houseZoneLabel({ ...BEIRUT, timeZoneId: 'America/Argentina/Buenos_Aires' }, LOCALE),
      ).toBe('Buenos Aires, America');
      expect(houseZoneLabel({ ...BEIRUT, timeZoneId: 'UTC' }, LOCALE)).toBe('UTC');
    });
  });

  describe('where sign-up stands this week', () => {
    it('draws the server’s answer as a pill: Open, Full this week or Closed', () => {
      expect(signUpPill('Open')).toEqual({ label: 'Open', tone: 'success' });
      expect(signUpPill('Full')).toEqual({ label: 'Full this week', tone: 'warning' });
      expect(signUpPill('Closed')).toEqual({ label: 'Closed', tone: 'neutral' });
    });

    it('says what the answer means in one sentence, with the day a full week opens again', () => {
      expect(signUpLine(week(), FILLED, LOCALE)).toBe(
        'People can sign up on the Train with TB Gym page now.',
      );
      expect(signUpLine(week({ status: 'Full' }), FILLED, LOCALE)).toBe(
        'This week’s places are taken. Sign-up opens again on Monday.',
      );
      expect(
        signUpLine(
          week({ status: 'Full', weekStartsOn: '2026-11-07', weekEndsOnExclusive: '2026-11-14' }),
          FILLED,
          LOCALE,
        ),
      ).toBe('This week’s places are taken. Sign-up opens again on Saturday.');
      expect(signUpLine(week({ status: 'Closed' }), UNFILLED, LOCALE)).toBe(
        'Sign-up opens once new sign-ups a week is above 0 and the youngest age is filled.',
      );
    });

    it('names the empty exercise library as what keeps a closed sign-up closed, and only then (T4)', () => {
      const library = 'The exercise library is empty, so sign-up stays closed.';
      const settings =
        'Sign-up opens once new sign-ups a week is above 0 and the youngest age is filled.';

      // Both settings filled: the library alone keeps it closed.
      expect(signUpLine(week({ status: 'Closed', exercisesInUse: 0 }), FILLED, LOCALE)).toBe(
        library,
      );
      // The settings and the library both: each is said.
      expect(signUpLine(week({ status: 'Closed', exercisesInUse: 0 }), UNFILLED, LOCALE)).toBe(
        `${settings} ${library}`,
      );
      // One setting filled is not both.
      expect(
        signUpLine(week({ status: 'Closed', exercisesInUse: 0 }), [FILLED[0], UNFILLED[1]], LOCALE),
      ).toBe(`${settings} ${library}`);
      // A library with an exercise in it is never named.
      expect(signUpLine(week({ status: 'Closed', exercisesInUse: 1 }), UNFILLED, LOCALE)).toBe(
        settings,
      );
      // Open and Full are the server's answer whatever the count reads.
      expect(signUpLine(week({ exercisesInUse: 0 }), FILLED, LOCALE)).toBe(
        'People can sign up on the Train with TB Gym page now.',
      );
    });

    it('reads sign-up’s settings as filled only with a week above 0 and an age', () => {
      const perWeek = (value: string | null) => [{ ...FILLED[0], value }, FILLED[1]];

      expect(signUpSettingsFilled(FILLED)).toBe(true);
      expect(signUpSettingsFilled(UNFILLED)).toBe(false);
      expect(signUpSettingsFilled(perWeek('0'))).toBe(false);
      expect(signUpSettingsFilled(perWeek('  '))).toBe(false);
      expect(signUpSettingsFilled(perWeek(null))).toBe(false);
      expect(signUpSettingsFilled(perWeek('1'))).toBe(true);
      expect(signUpSettingsFilled([FILLED[0], { ...FILLED[1], value: null }])).toBe(false);
      // A setting the server did not send is not filled.
      expect(signUpSettingsFilled([FILLED[0]])).toBe(false);
      expect(signUpSettingsFilled([])).toBe(false);
    });

    it('says how many documents someone signing up is asked to accept, and when none is published', () => {
      expect(documentsLine(week({ documentsToAccept: 0 }), LOCALE)).toBe(
        'No document is published for people who sign up, so they are asked for none.',
      );
      expect(documentsLine(week({ documentsToAccept: 1 }), LOCALE)).toBe(
        'People who sign up are asked to accept 1 document.',
      );
      expect(documentsLine(week(), LOCALE)).toBe(
        'People who sign up are asked to accept 2 documents.',
      );
      expect(documentsLine(week({ documentsToAccept: 1200 }), LOCALE)).toBe(
        'People who sign up are asked to accept 1,200 documents.',
      );
    });

    it('says how many places the week has under Places taken, only while there are some', () => {
      expect(placesContext('23', LOCALE)).toBe('of 23 this week');
      expect(placesContext('10000', LOCALE)).toBe('of 10,000 this week');
      expect(placesContext('0', LOCALE)).toBe('this week');
      expect(placesContext('', LOCALE)).toBe('this week');
      expect(placesContext(null, LOCALE)).toBe('this week');
    });
  });
});
