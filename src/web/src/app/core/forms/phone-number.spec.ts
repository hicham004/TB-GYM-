import { describe, expect, it } from 'vitest';
import { isPhoneNumber, phoneNumberProblems, typedPhone } from './phone-number';

const WORDS =
  'Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces or dashes between groups.';

/** The server's own table (CX45bPhoneNumberRuleDomainTests), so the two rules never part. */
describe('the phone rule (CX45b1, PhoneNumberRule v1)', () => {
  it.each([
    '+961 70 123 456',
    '70123456',
    '03 123 456',
    '(01) 234-567',
    '+1 (555) 010-2000',
    '70.123.456',
    '(+961) 70 123 456',
    '1234567',
    '123456789012345',
    '+96170000000',
  ])('accepts %s', (phone) => {
    expect(isPhoneNumber(phone)).toBe(true);
    expect(phoneNumberProblems(phone)).toEqual([]);
  });

  it.each([
    'call me maybe',
    '+',
    '123456',
    '1234567890123456',
    '70+123456',
    '++96170123456',
    '+961 +70123456',
    '70 12a 3456',
    '70/123/456',
    '70123456 ext 2',
    '٧٠١٢٣٤٥٦',
    '70\t123456',
  ])('refuses %s in the rule’s words', (phone) => {
    expect(isPhoneNumber(phone)).toBe(false);
    expect(phoneNumberProblems(phone)).toEqual([WORDS]);
  });

  it('reads a phone trimmed, and 32 characters as the longest', () => {
    const longest = '+961' + ' '.repeat(20) + '70123456';
    expect(longest).toHaveLength(32);
    expect(isPhoneNumber(longest)).toBe(true);
    expect(isPhoneNumber(` ${longest} `)).toBe(true);
    expect(isPhoneNumber('+961' + ' '.repeat(21) + '70123456')).toBe(false);
  });

  it('lets an empty box pass, since every phone box is optional', () => {
    expect(phoneNumberProblems('')).toEqual([]);
    expect(phoneNumberProblems('   ')).toEqual([]);
    expect(isPhoneNumber('')).toBe(false);
  });
});

describe('typedPhone', () => {
  const typeInto = (value: string, caret?: number, composing = false) => {
    const box = document.createElement('input');
    box.type = 'tel';
    document.body.append(box);
    box.value = value;
    if (caret !== undefined) box.setSelectionRange(caret, caret);
    let read = '';
    box.addEventListener('input', (event) => (read = typedPhone(event)));
    box.dispatchEvent(new InputEvent('input', { isComposing: composing }));
    box.remove();
    return { read, box };
  };

  it('reads Arabic-Indic, Persian and full-width digits as 0 to 9, in the box too, the caret kept', () => {
    const arabic = typeInto('+٩٦١ ٧٠ ١٢٣', 5);
    expect(arabic.read).toBe('+961 70 123');
    expect(arabic.box.value).toBe('+961 70 123');
    expect([arabic.box.selectionStart, arabic.box.selectionEnd]).toEqual([5, 5]);

    expect(typeInto('۰۳ ۱۲۳ ۴۵۶').read).toBe('03 123 456');
    expect(typeInto('０３１２３４５６').read).toBe('03123456');
  });

  it('turns only digits: anything else stays as typed for the rule to judge', () => {
    expect(typeInto('٧٠٫١٢٣، call').read).toBe('70٫123، call');
    expect(typeInto('+961 70 123 456').read).toBe('+961 70 123 456');
  });

  it('leaves the box alone while a keyboard composes', () => {
    const composing = typeInto('٧٠', 2, true);
    expect(composing.read).toBe('٧٠');
    expect(composing.box.value).toBe('٧٠');
  });
});
