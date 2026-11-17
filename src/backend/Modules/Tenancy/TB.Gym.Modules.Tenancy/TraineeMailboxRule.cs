namespace TB.Gym.Modules.Tenancy;

/// <summary>
/// Trainee mailbox v1 (CLI-024, T2a, L20): one mailbox takes one place of a house week, however its address is
/// written. The key it gives is only compared with the keys of the week's other places, under the house's lock: it is
/// never stored, logged or mailed to, and every email still goes to the address as typed (OWASP's rule for email).
/// </summary>
/// <remarks>
/// A provider enters this rule only on its own help page's word that two spellings reach one mailbox. Google says
/// dots and a "+" tag reach the same Gmail mailbox, and that googlemail.com is Gmail; Proton and Fastmail say a "+"
/// tag does. Everyone else stays as typed, Outlook, Hotmail, Live, iCloud and Yahoo included: Exchange can give a "+"
/// address a mailbox of its own, Yahoo's aliases use "-", and iCloud's page could not be read. Stripping tags
/// for every domain would merge mailboxes that are not one (the plan's L20).
/// </remarks>
public static class TraineeMailboxRule
{
    public const string Key = "TraineeMailbox";

    public const int Version = 1;

    private static readonly HashSet<string> Gmail = new(StringComparer.Ordinal) { "gmail.com", "googlemail.com" };

    private static readonly HashSet<string> TagOnly = new(StringComparer.Ordinal)
    {
        "proton.me",
        "protonmail.com",
        "protonmail.ch",
        "pm.me",
        "fastmail.com",
        "fastmail.fm",
    };

    /// <summary>
    /// The mailbox an address reaches, for comparing two addresses and nothing else. Lower-cased; for Gmail the
    /// dots and anything from the first "+" leave the name and googlemail.com reads as gmail.com; for Proton and
    /// Fastmail anything from the first "+" leaves the name; any other address is itself.
    /// </summary>
    public static string KeyOf(string email)
    {
        ArgumentNullException.ThrowIfNull(email);
        var address = email.Trim().ToLowerInvariant();
        var at = address.LastIndexOf('@');
        if (at <= 0 || at == address.Length - 1)
        {
            return address;
        }

        var name = address[..at];
        var domain = address[(at + 1)..];
        if (Gmail.Contains(domain))
        {
            var mailbox = WithoutTag(name).Replace(".", string.Empty, StringComparison.Ordinal);
            return mailbox.Length == 0 ? address : string.Concat(mailbox, "@gmail.com");
        }

        if (TagOnly.Contains(domain))
        {
            var mailbox = WithoutTag(name);
            return mailbox.Length == 0 ? address : string.Concat(mailbox, "@", domain);
        }

        return address;
    }

    /// <summary>Whether two addresses reach one mailbox under this rule.</summary>
    public static bool SameMailbox(string first, string second) =>
        string.Equals(KeyOf(first), KeyOf(second), StringComparison.Ordinal);

    private static string WithoutTag(string name)
    {
        var plus = name.IndexOf('+', StringComparison.Ordinal);
        return plus < 0 ? name : name[..plus];
    }
}
