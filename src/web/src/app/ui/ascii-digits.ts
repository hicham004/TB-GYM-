/**
 * The digits a phone's keyboard may type in another script, as ASCII 0 to 9: Arabic-Indic (٠ to ٩), Persian (۰ to ۹)
 * and full-width (０ to ９). Nothing else changes, so a box that takes digits reads "١٤" as "14" and decides itself
 * what to do with any other character (trainee fix plan CX07a; the time, date and phone boxes share it).
 */
export function asciiDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - 0xff10));
}
