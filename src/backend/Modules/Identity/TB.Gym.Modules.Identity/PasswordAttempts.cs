using Microsoft.AspNetCore.Identity;

namespace TB.Gym.Modules.Identity;

/// <summary>What a password typed to prove who is asking came to.</summary>
public enum PasswordAttemptOutcome
{
    Right = 1,

    /// <summary>Wrong, and counted towards the lock; the lock has not started.</summary>
    Wrong = 2,

    /// <summary>The account is locked: before this attempt, or because this wrong one started the lock.</summary>
    Locked = 3,
}

/// <param name="LockedUntil">When a lock ends, on the system clock Identity stamps it with; null otherwise.</param>
public sealed record PasswordAttempt(PasswordAttemptOutcome Outcome, DateTimeOffset? LockedUntil = null);

/// <summary>
/// A password checked the way sign-in checks it (CLI-019), for the routes that ask a signed-in person for it again
/// (T2a2, E19): closing the account and changing the password. Without it, either route was a way to try passwords
/// with no lock and no count.
/// </summary>
public static class PasswordAttempts
{
    /// <summary>
    /// A locked account is refused whatever is typed; a wrong password counts towards the lock and may start it; a
    /// right one clears the count. Every count is saved at once, so the caller runs this outside any transaction of its
    /// own: a count written inside one that then rolled back would never have counted.
    /// </summary>
    /// <remarks>
    /// As sign-in (<c>SignInManager.CheckPasswordSignInAsync</c>) does, a write that loses a race with another write of
    /// the account (Identity answers ConcurrencyFailure) makes the attempt wrong: a wrong password whose count was not
    /// saved never reads a lock that was not saved either, and a right password whose clearing was not saved is answered
    /// as wrong, so a burst of guesses sent at once cannot tell the right one from the others. Nothing here logs the
    /// account or the password.
    /// </remarks>
    public static async Task<PasswordAttempt> CheckAsync(
        UserManager<ApplicationUser> users,
        ApplicationUser user,
        string password)
    {
        ArgumentNullException.ThrowIfNull(users);
        ArgumentNullException.ThrowIfNull(user);
        if (await users.IsLockedOutAsync(user))
        {
            return new PasswordAttempt(PasswordAttemptOutcome.Locked, await users.GetLockoutEndDateAsync(user));
        }

        if (!await users.CheckPasswordAsync(user, password))
        {
            if (!(await users.AccessFailedAsync(user)).Succeeded)
            {
                return new PasswordAttempt(PasswordAttemptOutcome.Wrong);
            }

            return await users.IsLockedOutAsync(user)
                ? new PasswordAttempt(PasswordAttemptOutcome.Locked, await users.GetLockoutEndDateAsync(user))
                : new PasswordAttempt(PasswordAttemptOutcome.Wrong);
        }

        if (await users.GetAccessFailedCountAsync(user) > 0 &&
            !(await users.ResetAccessFailedCountAsync(user)).Succeeded)
        {
            return new PasswordAttempt(PasswordAttemptOutcome.Wrong);
        }

        return new PasswordAttempt(PasswordAttemptOutcome.Right);
    }
}
