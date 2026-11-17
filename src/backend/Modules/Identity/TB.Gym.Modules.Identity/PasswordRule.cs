using System.Collections.Frozen;
using Microsoft.AspNetCore.Identity;

namespace TB.Gym.Modules.Identity;

/// <summary>
/// TB Gym's password rule (T2a2, the lead's call L25, CLI-019), the same for coaches, clients and trainees: at least
/// 12 characters and at most 128, no rule about kinds of character, and refused when it is one of the 10,000 most
/// common passwords of that length or holds the name of the account's own email. It follows NIST SP 800-63B-4: a
/// check against known common passwords instead of composition rules.
/// </summary>
/// <remarks>
/// Asked only when a password is set (a sign-up's confirmation, an invitation, a coach's registration, a reset, a
/// change). Signing in never asks it, so a password made under the earlier rule keeps working. Nothing here logs,
/// stores or repeats the password or the address.
/// </remarks>
public static class PasswordRule
{
    public const int MinimumLength = 12;

    public const int MaximumLength = 128;

    /// <summary>
    /// The shortest email name the rule looks for: a shorter one ("lea") sits inside ordinary words ("please").
    /// </summary>
    public const int ShortestEmailName = 4;

    public const string TooLongCode = "PasswordTooLong";

    public const string TooCommonCode = "PasswordTooCommon";

    public const string HoldsEmailNameCode = "PasswordHoldsEmailName";

    public const string TooLongWords = "Use at most 128 characters.";

    public const string TooCommonWords = "This password is too common and easy to guess. Try a few words together.";

    public const string HoldsEmailNameWords = "Your password can't contain the first part of your email address.";

    private const string ListResource = "TB.Gym.Modules.Identity.CommonPasswords.txt";

    private static readonly Lazy<FrozenSet<string>> CommonPasswords = new(LoadCommonPasswords);

    /// <summary>How many passwords the bundled list holds.</summary>
    public static int CommonPasswordCount => CommonPasswords.Value.Count;

    /// <summary>Whether the password is on the bundled list, whatever its capitals.</summary>
    public static bool IsCommon(string password)
    {
        ArgumentNullException.ThrowIfNull(password);
        return CommonPasswords.Value.Contains(password.ToLowerInvariant());
    }

    /// <summary>
    /// The name of an email the rule looks for: the part before the "@" and before any "+" tag, lower-cased, kept
    /// whole (never split on dots). Null when there is none or it is shorter than <see cref="ShortestEmailName"/>.
    /// </summary>
    public static string? EmailName(string? email)
    {
        if (string.IsNullOrWhiteSpace(email))
        {
            return null;
        }

        var at = email.LastIndexOf('@');
        if (at <= 0)
        {
            return null;
        }

        var name = email[..at];
        var tag = name.IndexOf('+', StringComparison.Ordinal);
        if (tag > 0)
        {
            name = name[..tag];
        }

        name = name.Trim().ToLowerInvariant();
        return name.Length >= ShortestEmailName ? name : null;
    }

    /// <summary>Whether the password holds the email's name, whatever its capitals.</summary>
    public static bool HoldsEmailName(string password, string? email)
    {
        ArgumentNullException.ThrowIfNull(password);
        return EmailName(email) is { } name && password.ToLowerInvariant().Contains(name, StringComparison.Ordinal);
    }

    /// <summary>
    /// The one refusal this rule adds, or null. A password shorter than <see cref="MinimumLength"/> gets none here:
    /// Identity's own length refusal is the one to show, and the screens show a refusal's first words only.
    /// </summary>
    public static PasswordRefusal? Check(string? password, string? email)
    {
        if (password is null || password.Length < MinimumLength)
        {
            return null;
        }

        if (password.Length > MaximumLength)
        {
            return PasswordRefusal.TooLong;
        }

        if (IsCommon(password))
        {
            return PasswordRefusal.TooCommon;
        }

        return HoldsEmailName(password, email) ? PasswordRefusal.HoldsEmailName : null;
    }

    /// <summary>The refusal as Identity carries it: a stable code and the app's own words.</summary>
    public static IdentityError Describe(PasswordRefusal refusal) => refusal switch
    {
        PasswordRefusal.TooLong => new IdentityError { Code = TooLongCode, Description = TooLongWords },
        PasswordRefusal.TooCommon => new IdentityError { Code = TooCommonCode, Description = TooCommonWords },
        PasswordRefusal.HoldsEmailName => new IdentityError { Code = HoldsEmailNameCode, Description = HoldsEmailNameWords },
        _ => throw new ArgumentOutOfRangeException(nameof(refusal), refusal, "Unknown password refusal."),
    };

    private static FrozenSet<string> LoadCommonPasswords()
    {
        using var stream = typeof(PasswordRule).Assembly.GetManifestResourceStream(ListResource)
            ?? throw new InvalidOperationException($"The embedded resource {ListResource} is missing.");
        using var reader = new StreamReader(stream);
        var passwords = new HashSet<string>(StringComparer.Ordinal);
        while (reader.ReadLine() is { } line)
        {
            // Trimmed, so a checkout that turned the endings into CRLF reads the same list.
            var entry = line.Trim();
            if (entry.Length > 0 && !entry.StartsWith('#'))
            {
                passwords.Add(entry);
            }
        }

        return passwords.ToFrozenSet(StringComparer.Ordinal);
    }
}

/// <summary>Why <see cref="PasswordRule"/> refused a password.</summary>
public enum PasswordRefusal
{
    TooLong = 1,
    TooCommon = 2,
    HoldsEmailName = 3,
}

/// <summary>
/// <see cref="PasswordRule"/> as one of Identity's password validators, registered in both composition roots, so every
/// path that sets a password asks it. It runs after Identity's own length check.
/// </summary>
public sealed class PasswordRuleValidator : IPasswordValidator<ApplicationUser>
{
    public Task<IdentityResult> ValidateAsync(UserManager<ApplicationUser> manager, ApplicationUser user, string? password)
    {
        ArgumentNullException.ThrowIfNull(user);
        // The address as the account holds it; Identity normalizes it only after the password is asked at creation.
        return Task.FromResult(PasswordRule.Check(password, user.Email) is { } refusal
            ? IdentityResult.Failed(PasswordRule.Describe(refusal))
            : IdentityResult.Success);
    }
}
