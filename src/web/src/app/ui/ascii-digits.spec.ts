import { describe, expect, it } from 'vitest';
import { asciiDigits } from './ascii-digits';

describe('asciiDigits', () => {
  it.each([
    ['Arabic-Indic', '٠١٢٣٤٥٦٧٨٩'],
    ['Persian', '۰۱۲۳۴۵۶۷۸۹'],
    ['full-width', '０１２３４５６７８９'],
  ])('reads %s digits as 0 to 9', (_script, digits) => {
    expect(asciiDigits(digits)).toBe('0123456789');
  });

  it('reads a date typed on an Arabic keyboard as the same date in 0 to 9', () => {
    expect(asciiDigits('١٤ ٣ ١٩٩٦')).toBe('14 3 1996');
    expect(asciiDigits('۱۴/۰۳/۱۹۹۶')).toBe('14/03/1996');
  });

  it.each([
    '',
    '0123456789',
    'Ma 14/3-1996.',
    // Arabic letters stay as they are.
    'نور خليل',
    // The Arabic decimal separator and comma, and the full-width colon: the time box turns them itself.
    '٫،：',
  ])('leaves everything but those digits unchanged: %j', (text) => {
    expect(asciiDigits(text)).toBe(text);
  });

  it('turns only the digits of a mixed text', () => {
    expect(asciiDigits('٢٢٫٣٠')).toBe('22٫30');
    expect(asciiDigits('２２：００')).toBe('22：00');
  });
});
