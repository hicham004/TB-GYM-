import { asciiDigits } from '../../ui/ascii-digits';

/**
 * TB Gym's phone rule, the server's `PhoneNumberRule` v1 (trainee fix plan CX45b1, CLI-006, the lead's call L37): a
 * phone, trimmed, is at most 32 characters, may have a "+" before its first digit and otherwise only digits, spaces,
 * dashes, dots and brackets, and holds 7 to 15 digits. Only 0 to 9 count: the boxes turn other scripts' digits into
 * them as they are typed (`typedPhone`). The intake asks it of a new or changed phone, Invite a client of every phone.
 */
export function isPhoneNumber(typed: string): boolean {
  const phone = typed.trim();
  if (phone === '' || phone.length > 32) return false;
  let digits = 0;
  let plus = false;
  for (const character of phone) {
    if (character >= '0' && character <= '9') digits += 1;
    else if (character === '+' && digits === 0 && !plus) plus = true;
    else if (!' -.()'.includes(character)) return false;
  }
  return digits >= 7 && digits <= 15;
}

/** The rule's one sentence for a typed phone, or nothing: an empty box passes, since every phone box is optional. */
export function phoneNumberProblems(typed: string): string[] {
  return typed.trim() === '' || isPhoneNumber(typed)
    ? []
    : [
        $localize`Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces or dashes between groups.`,
      ];
}

/**
 * A phone box's text with Arabic-Indic, Persian and full-width digits as 0 to 9, written back into the box where they
 * were typed (CX07a's `asciiDigits`), so an Arabic keyboard is never refused. Each such digit is one character, as its
 * ASCII digit is, so the caret stays where it was. Nothing that is not a digit changes: the rule judges it. While a
 * keyboard composes, the box is left alone; its `compositionend` reads it again.
 */
export function typedPhone(event: Event): string {
  const box = event.target as HTMLInputElement;
  if ((event as Partial<InputEvent>).isComposing === true) return box.value;
  const turned = asciiDigits(box.value);
  if (turned !== box.value) {
    const { selectionStart, selectionEnd, selectionDirection } = box;
    box.value = turned;
    if (selectionStart !== null && selectionEnd !== null) {
      box.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
    }
  }
  return turned;
}
