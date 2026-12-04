namespace TB.Gym.Modules.Clients;

/// <summary>
/// TB Gym's rule for a phone typed on a client's intake or on Invite a client (trainee fix plan CX45b1, CLI-006, the
/// lead's call L37): at most 32 characters once trimmed, a "+" only before the first digit, otherwise only digits,
/// spaces, dashes, dots and brackets, and 7 to 15 digits (E.164's longest is 15; Talk to us reads a number the same
/// way). A phone that passes is stored trimmed, as typed: nothing is reformatted and no country is assumed.
/// </summary>
/// <remarks>
/// Asked only of a new or changed phone. A stored phone that breaks the rule (typed before it, or copied from an
/// invitation made before it) stays until someone edits it, and never stops a save of another answer. Only 0 to 9
/// count as digits: the screens turn other scripts' digits into them as they are typed. The refusal names no value, so
/// nothing typed reaches a log (CLI-008).
/// </remarks>
public static class PhoneNumberRule
{
    /// <summary>The rule's version, named wherever it is explained (CLI-006).</summary>
    public const int Version = 1;

    public const int MaximumLength = 32;

    public const int MinimumDigits = 7;

    public const int MaximumDigits = 15;

    /// <summary>The words every refusal carries, the same for every phone.</summary>
    public const string RefusedWords =
        "Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces or dashes between groups.";

    /// <summary>Whether <paramref name="phone"/>, as the form sends it once trimmed, is a phone number.</summary>
    public static bool Accepts(string? phone)
    {
        if (string.IsNullOrEmpty(phone) || phone.Length > MaximumLength)
        {
            return false;
        }

        var digits = 0;
        var plus = false;
        foreach (var character in phone)
        {
            if (char.IsAsciiDigit(character))
            {
                digits++;
            }
            else if (character == '+' && digits == 0 && !plus)
            {
                plus = true;
            }
            else if (character is not (' ' or '-' or '.' or '(' or ')'))
            {
                return false;
            }
        }

        return digits is >= MinimumDigits and <= MaximumDigits;
    }
}
