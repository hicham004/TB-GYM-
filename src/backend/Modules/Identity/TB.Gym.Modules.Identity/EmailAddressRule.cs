using System.Net.Mail;

namespace TB.Gym.Modules.Identity;

/// <summary>
/// TB Gym's rule for the address a new account is made with (trainee fix plan CX07a, CLI-024, CLI-029; the owner's
/// D19 gives coaches the same rule): an address <see cref="MailAddress"/> reads as exactly itself, so no display name
/// and nothing it tidied away, at most 320 characters, whose domain holds a dot with at least two characters after the
/// last one. "rami@gmail" passes <see cref="MailAddress"/> and can never receive the link a sign-up sends; this refuses it.
/// </summary>
/// <remarks>
/// Asked only where an address is chosen for a new account: the trainees' form and the coaches' registration. An address
/// an account already holds is taken as it is wherever it is typed again (sign-in, recovery, a signed-in sign-up), and
/// the invitation sheet and a client's profile keep <see cref="MailAddress"/>'s reading (section 3 of the plan). A
/// domain written as an address in brackets is refused: it is no domain a person's mailbox lives at. Nothing here logs
/// or repeats the address.
/// </remarks>
public static class EmailAddressRule
{
    /// <summary>The rule's version, named wherever it is explained (CLI-024).</summary>
    public const int Version = 1;

    public const int MaximumLength = 320;

    /// <summary>The fewest characters after the domain's last dot: no top-level domain is shorter.</summary>
    public const int ShortestTopLevelDomain = 2;

    /// <summary>The words every refusal of a new address carries, the same for every address.</summary>
    public const string RefusedWords = "A valid email address is required.";

    /// <summary>Whether <paramref name="address"/>, as the form sends it once trimmed, may make a new account.</summary>
    public static bool Accepts(string? address)
    {
        if (string.IsNullOrEmpty(address) || address.Length > MaximumLength)
        {
            return false;
        }

        if (!MailAddress.TryCreate(address, out var parsed) ||
            parsed.DisplayName.Length > 0 ||
            !string.Equals(parsed.Address, address, StringComparison.Ordinal))
        {
            return false;
        }

        var domain = parsed.Host;
        if (domain.StartsWith('['))
        {
            return false;
        }

        var lastDot = domain.LastIndexOf('.');
        return lastDot > 0 && domain.Length - lastDot - 1 >= ShortestTopLevelDomain;
    }
}
