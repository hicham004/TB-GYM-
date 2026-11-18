namespace TB.Gym.Modules.Identity;

/// <summary>One rendered action email. In memory only, for the duration of one transport call.</summary>
public sealed record AccountActionEmailContent(string TemplateKey, int TemplateVersion, string Subject, string Body);

/// <summary>
/// The complete, code-owned set of global account action-mail wordings.
/// </summary>
/// <remarks>
/// An allowlist compiled into the assembly: no Razor, no HTML, no database-authored markup, and no
/// format string a caller can influence. The only value composed into a body is the action URL, which
/// this application builds from its own validated configured origin and, for an action, a token it just
/// minted — never from a request header, a query string or anything a caller supplied.
/// <para>
/// The wording is deliberately generic and says the minimum the action needs. It names no workspace,
/// no coach, no client, no product, no amount and no health-adjacent fact, because a mailbox is shown
/// on lock screens, on shared computers and in a provider's storage. It also does not name the account
/// it was sent to: the recipient already knows their own address, and repeating it would put it in one
/// more place.
/// </para>
/// <para>
/// Culture <c>en</c> and template version 1 are the only published wordings, matching the notification
/// catalogue. A later wording change publishes version 2 rather than rewriting what was already sent.
/// </para>
/// </remarks>
public static class AccountActionEmailTemplates
{
    public const string DefaultCulture = "en";

    public const int CurrentVersion = 1;

    public const string ConfirmEmailKey = "account.confirm-email";

    public const string ResetPasswordKey = "account.reset-password";

    public const string SignUpAttemptedKey = "account.sign-up-attempted";

    public const string PasswordChangedKey = "account.password-changed";

    public const string RegistrationAttemptedKey = "account.registration-attempted";

    /// <summary>Every published template key, for tests and for documentation of the allowlist.</summary>
    public static IReadOnlyList<string> PublishedKeys { get; } =
        [ConfirmEmailKey, ResetPasswordKey, SignUpAttemptedKey, PasswordChangedKey, RegistrationAttemptedKey];

    /// <summary>
    /// Renders the wording for one action and one already-built action URL.
    /// </summary>
    /// <remarks>
    /// The URL is validated by the caller before it reaches here — absolute, from the configured
    /// origin, on an allowlisted host — because a template that accepted any string would be one
    /// substitution away from mailing somebody a link to somewhere else.
    /// </remarks>
    public static AccountActionEmailContent Render(AccountActionKind kind, string actionUrl)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(actionUrl);
        return kind switch
        {
            AccountActionKind.ConfirmEmail => new AccountActionEmailContent(
                ConfirmEmailKey,
                CurrentVersion,
                "Confirm your TB Gym email address",
                string.Concat(
                    "Somebody asked to confirm this email address for a TB Gym account.\n\n",
                    "Open this link to confirm it:\n\n",
                    actionUrl,
                    "\n\nThe link can be used once and expires. If you did not ask for this, ignore this\n",
                    "message: nothing changes until the link is opened.\n")),

            AccountActionKind.ResetPassword => new AccountActionEmailContent(
                ResetPasswordKey,
                CurrentVersion,
                "Reset your TB Gym password",
                string.Concat(
                    "Somebody asked to reset the password for a TB Gym account using this email address.\n\n",
                    "Open this link to choose a new password:\n\n",
                    actionUrl,
                    "\n\nThe link can be used once and expires. If you did not ask for this, ignore this\n",
                    "message: your password stays as it is and no action is needed.\n")),

            // A notice (T2a): its one link is a page, and it repeats nothing the stranger typed on the form.
            AccountActionKind.SignUpAttempted => new AccountActionEmailContent(
                SignUpAttemptedKey,
                CurrentVersion,
                "Somebody tried to sign up with your TB Gym email",
                string.Concat(
                    "Somebody tried to sign up to train with TB Gym with this email, which already has an account.\n\n",
                    "Sign in, then open Train with TB Gym:\n\n",
                    actionUrl,
                    "\n\nIf this wasn't you, ignore this message.\n")),

            // A notice (T2a2): sent after a change or a reset, never with the first password. Its link is the recovery
            // page, which asks for the address again, so the mail carries nothing that resets anything by itself.
            AccountActionKind.PasswordChanged => new AccountActionEmailContent(
                PasswordChangedKey,
                CurrentVersion,
                "Your TB Gym password was changed",
                string.Concat(
                    "If this was you, nothing else is needed. If it wasn't, reset your password now.\n\n",
                    actionUrl,
                    "\n")),

            // A notice (T2c): the coaches' form named an account that already exists. No account can open a second
            // space, so it promises none: it sends the owner to sign-in, which also offers the password reset.
            AccountActionKind.RegistrationAttempted => new AccountActionEmailContent(
                RegistrationAttemptedKey,
                CurrentVersion,
                "Somebody tried to register with your TB Gym email",
                string.Concat(
                    "Somebody tried to create a coaching space on TB Gym with this email, which already has an account.\n\n",
                    "If it was you, sign in with it, or reset its password from the sign-in page:\n\n",
                    actionUrl,
                    "\n\nIf this wasn't you, ignore this message.\n")),

            _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "Unsupported account action kind."),
        };
    }
}
