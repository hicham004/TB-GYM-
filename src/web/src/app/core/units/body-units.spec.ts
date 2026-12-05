import { describe, expect, it } from 'vitest';
import {
  BODY_FAT_PERCENT,
  bodyweightShown,
  bodyweightTenths,
  GIRTH_CM,
  HEIGHT_CM,
  lengthCentimeters,
  measurementShown,
  measurementTenths,
  POUNDS_TO_KILOGRAMS,
  rangeInOtherUnit,
  tenthsChange,
  WEIGHT_KG,
  weightKilograms,
} from './body-units';

describe('body units', () => {
  it('keeps the server’s own limits', () => {
    expect(WEIGHT_KG).toEqual({ min: 20, max: 500 });
    expect(HEIGHT_CM).toEqual({ min: 50, max: 300 });
    expect(GIRTH_CM).toEqual({ min: 10, max: 300 });
    expect(BODY_FAT_PERCENT).toEqual({ min: 1, max: 75 });
  });

  it('turns pounds into kilograms exactly as the server does, and leaves kilograms alone', () => {
    expect(weightKilograms(100, 'Pound')).toBeCloseTo(45.359237, 6);
    expect(weightKilograms(80.2, 'Kilogram')).toBe(80.2);
  });

  it('turns inches into centimetres, in either spelling of centimetre', () => {
    expect(lengthCentimeters(10, 'Inch')).toBeCloseTo(25.4, 6);
    expect(lengthCentimeters(80, 'Centimetre')).toBe(80);
    expect(lengthCentimeters(80, 'Centimeter')).toBe(80);
  });

  it('names a range in another unit by rounding inwards, so every number it names is accepted', () => {
    const pounds = rangeInOtherUnit(WEIGHT_KG, POUNDS_TO_KILOGRAMS);

    expect(pounds).toEqual({ low: 44.1, high: 1102.3 });
    expect(weightKilograms(pounds.low, 'Pound')).toBeGreaterThanOrEqual(WEIGHT_KG.min);
    expect(weightKilograms(pounds.high, 'Pound')).toBeLessThanOrEqual(WEIGHT_KG.max);
    expect(rangeInOtherUnit(GIRTH_CM, 2.54)).toEqual({ low: 4, high: 118.1 });
  });

  it('shows a body weight to one decimal, half away from zero, from its decimal digits', () => {
    expect(bodyweightShown(78.018, 'en-US')).toBe('78.0');
    expect(bodyweightShown(81.95, 'en-US')).toBe('82.0');
    expect(bodyweightShown(172, 'en-US')).toBe('172.0');
    expect(bodyweightShown(176.37, 'en-US')).toBe('176.4');
    expect(bodyweightShown(1102.25, 'en-US')).toBe('1,102.3');
    expect(bodyweightTenths(81.95)).toBe(82);
    expect(bodyweightTenths(-3.85)).toBe(-3.9);
    expect(Object.is(bodyweightTenths(-0.04), 0)).toBe(true);
  });

  it('shows a girth or a body fat to one decimal, half away from zero, from its decimal digits (CX42d)', () => {
    // 31.5 in read in centimetres is 80.01.
    expect(measurementShown(80.01, 'en-US')).toBe('80.0');
    expect(measurementShown(18.25, 'en-US')).toBe('18.3');
    expect(measurementShown(31.5, 'en-US')).toBe('31.5');
    expect(measurementShown(90, 'en-US')).toBe('90.0');
    expect(measurementTenths(0.05)).toBe(0.1);
    expect(measurementTenths(-1.25)).toBe(-1.3);
  });

  it('works a change out from the two values as shown, with no sign beside nothing', () => {
    expect(tenthsChange(80.01, 80.26)).toBe(0.3);
    expect(tenthsChange(91, 90)).toBe(-1);
    expect(tenthsChange(77.96, 78.018)).toBe(0);
    expect(Object.is(tenthsChange(78.04, 77.96), 0)).toBe(true);
  });
});
