import { formatNumber } from '@angular/common';

/**
 * What the server accepts for a body weight, a height, a girth and a body fat, and how the units
 * convert (ProgressModule, ClientProfile). The screens check a typed number against the same limits in
 * words before the server has to refuse it; the server stays the authority and checks again.
 */
export type MassUnit = 'Kilogram' | 'Pound';
/** The progress API's girth units (British spelling); the profile API spells its own `Centimeter`. */
export type GirthUnit = 'Centimetre' | 'Inch';

export const POUNDS_TO_KILOGRAMS = 0.45359237;
export const CENTIMETERS_PER_INCH = 2.54;

export const HEIGHT_CM = { min: 50, max: 300 } as const;
export const WEIGHT_KG = { min: 20, max: 500 } as const;
/** A waist, chest, hip, thigh or arm. */
export const GIRTH_CM = { min: 10, max: 300 } as const;
export const BODY_FAT_PERCENT = { min: 1, max: 75 } as const;

/** Kilograms in a typed weight, for the server's 20 to 500 kg rule. */
export function weightKilograms(value: number, unit: MassUnit): number {
  return unit === 'Pound' ? value * POUNDS_TO_KILOGRAMS : value;
}

/** Centimetres in a typed length (a height or a girth), in either API's spelling of the unit. */
export function lengthCentimeters(
  value: number,
  unit: 'Centimeter' | 'Centimetre' | 'Inch',
): number {
  return unit === 'Inch' ? value * CENTIMETERS_PER_INCH : value;
}

/**
 * A body weight to the tenth a screen shows (PRG-001), half away from zero as the server rounds:
 * 78.018 is 78.0 and 81.95 is 82.0. The tenth is read from the number's decimal digits, as
 * `formatNumber` reads them, never from a float times ten (81.95 × 10 is 819.4999…).
 */
export function bodyweightTenths(value: number): number {
  return toTenth(value);
}

/** "78.0": a body weight as every screen shows it, to one decimal, in the reader's number format. */
export function bodyweightShown(value: number, locale: string): string {
  return formatNumber(bodyweightTenths(value), locale, '1.1-1');
}

/**
 * A girth or a body fat to the tenth a screen shows (PRG-009, trainee fix plan CX42d), half away from zero and read
 * from the number's digits as a body weight is: 31.5 in read in centimetres is 80.01, so "80.0".
 */
export function measurementTenths(value: number): number {
  return toTenth(value);
}

/** "80.0": a girth or a body fat as every screen shows it, to one decimal, in the reader's number format. */
export function measurementShown(value: number, locale: string): string {
  return formatNumber(measurementTenths(value), locale, '1.1-1');
}

/** The change between two values as shown, a tenth each, so the three numbers add up and "0.0" has no sign. */
export function tenthsChange(from: number, to: number): number {
  return Math.round((toTenth(to) - toTenth(from)) * 10) / 10 || 0;
}

function toTenth(value: number): number {
  const size = Math.abs(value);
  const shifted = Number(`${size}e1`);
  const tenths = Math.round(Number.isFinite(shifted) ? shifted : size * 10);
  return tenths === 0 ? 0 : (Math.sign(value) * tenths) / 10;
}

/**
 * A kilogram or centimetre range in another unit, rounded inwards to a tenth so every number it names
 * is one the server accepts.
 */
export function rangeInOtherUnit(
  range: { readonly min: number; readonly max: number },
  unitSize: number,
): { readonly low: number; readonly high: number } {
  return {
    low: Math.ceil((range.min / unitSize) * 10) / 10,
    high: Math.floor((range.max / unitSize) * 10) / 10,
  };
}
