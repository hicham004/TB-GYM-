import { describe, expect, it } from 'vitest';
import { initialsOf, initialsPair, spaceMark } from './initials';

/** The zero-width non-joiner that keeps two letters of a joining script apart. */
const ZWNJ = '‌';

describe('initialsOf', () => {
  it('takes the first letters of the first and last words, upper-cased', () => {
    expect(initialsOf('Maya Rahman')).toBe('MR');
    expect(initialsOf('maya el rahman')).toBe('MR');
    expect(initialsOf('  Maya  ')).toBe('M');
  });

  it('keeps the two letters of an Arabic name apart, so ن and خ do not join into one shape', () => {
    expect(initialsOf('نور خليل')).toBe('ن' + ZWNJ + 'خ');
  });

  it('keeps two Syriac letters apart too', () => {
    // ܐܒ ܒܐ: alaph and beth.
    expect(initialsOf('ܐܒ ܒܐ')).toBe('ܐ' + ZWNJ + 'ܒ');
  });

  it('puts nothing between an Arabic letter and a Latin one, which never join', () => {
    expect(initialsOf('نور Khalil')).toBe('نK');
  });

  it('shows one letter for a one-word Arabic name', () => {
    expect(initialsOf('نور')).toBe('ن');
  });

  it('puts nothing between two Hebrew letters, which do not join', () => {
    expect(initialsOf('אבי כהן')).toBe('אכ');
  });

  it('falls back to the first character of the email address for a name with no letters', () => {
    expect(initialsOf('', 'maya@x')).toBe('M');
    expect(initialsOf('   ', ' maya@x')).toBe('M');
    expect(initialsOf('', '')).toBe('');
  });

  it('keeps a character outside the basic plane whole', () => {
    // 𠮷田 太郎: 𠮷 is two UTF-16 units.
    expect(initialsOf('\u{20bb7}田 太郎')).toBe('\u{20bb7}太');
  });
});

describe('initialsPair', () => {
  it('upper-cases two Latin letters and puts nothing between them', () => {
    expect(initialsPair('m', 'r')).toBe('MR');
  });

  it('keeps two Arabic letters apart', () => {
    expect(initialsPair('ن', 'خ')).toBe('ن' + ZWNJ + 'خ');
  });

  it('shows one Arabic letter alone when there is no last name', () => {
    expect(initialsPair('ن', '')).toBe('ن');
  });

  it('puts nothing between Arabic-Indic digits, which are not letters', () => {
    expect(initialsPair('١', '٢')).toBe('١٢');
  });
});

describe('spaceMark', () => {
  it('marks TB Gym’s own space "TB", whatever its name', () => {
    expect(spaceMark({ tenantName: 'TB Gym House', isHouse: true })).toBe('TB');
  });

  it('marks another space with its initials', () => {
    expect(spaceMark({ tenantName: 'Atlas Performance', isHouse: false })).toBe('AP');
    expect(spaceMark({ tenantName: 'نادي بيروت' })).toBe('ن' + ZWNJ + 'ب');
  });
});
