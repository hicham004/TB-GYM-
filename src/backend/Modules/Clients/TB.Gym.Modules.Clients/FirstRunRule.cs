using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace TB.Gym.Modules.Clients;

/// <summary>
/// The first run's rules and words (CLI-032, the trainee fix plan's CX13a): the whole answers a run of the questions
/// keeps, the refusals of its end, and the fingerprint binding a run's key to its normalized payload, as Messaging's is.
/// No word repeats an answer.
/// </summary>
public static class FirstRunRule
{
    public const string NotOfferedCode = "first_run_not_offered";

    public const string NotOfferedMessage = "That program isn't on offer for your answers. Read your week again.";

    public const string StartDayCode = "first_run_start_day";

    public const string StartDayMessage = "That day isn't on offer any more. Read your week again.";

    public const string ClosedCode = "first_run_closed";

    public const string ClosedMessage = "You already follow a program. You can change your answers on Me.";

    public const string KeyReusedCode = "idempotency_conflict";

    public const string KeyReusedMessage = "This idempotency key was already used for another run of the questions.";

    public const string EmptyKeyMessage = "A non-empty idempotency key is required.";

    public const string ExperienceMissingMessage = "Choose how long you've trained.";

    public const string PlaceMissingMessage = "Choose where you train.";

    public const string GoalMissingMessage = "Choose what you're training for.";

    public const string UnknownAnswerMessage = "Choose one of the answers given.";

    /// <summary>The reveal's refusal of a program that is neither the pick nor the free starter beside it.</summary>
    public const string ListingNotOfferedMessage = "That program isn't on offer for your answers.";

    /// <summary>The reveal's refusal of a start day that is neither the day offered nor today.</summary>
    public const string StartsOnNotOfferedMessage = "Start on the day offered, or today.";

    public const string StarterNeedsAnswersMessage = "Answer the questions to start a program.";

    public const string StartsOnNeedsStarterMessage = "A start day comes with a program.";

    /// <summary>
    /// Whole answers, as a run of the questions keeps them: an experience, a goal, two days or more, and a place while it
    /// is asked or once kept (and never otherwise). A refusal names the body's field, in words that repeat no answer.
    /// </summary>
    /// <exception cref="TraineeAnswerRefusedException">An answer is missing, unknown or not asked.</exception>
    public static void EnsureWhole(
        TraineeExperience? experience,
        TraineePlace? place,
        IReadOnlyCollection<DayOfWeek>? days,
        TraineeGoal? goal,
        bool placeAsked,
        bool placeKept)
    {
        if (experience is not { } given)
        {
            throw new TraineeAnswerRefusedException("experience", ExperienceMissingMessage);
        }

        if (!Enum.IsDefined(given))
        {
            throw new TraineeAnswerRefusedException("experience", UnknownAnswerMessage);
        }

        if (place is { } where)
        {
            if (!Enum.IsDefined(where))
            {
                throw new TraineeAnswerRefusedException("place", UnknownAnswerMessage);
            }

            if (!placeAsked && !placeKept)
            {
                throw new TraineeAnswerRefusedException("place", TraineeAnswersRule.PlaceNotAskedMessage);
            }
        }
        else if (placeAsked || placeKept)
        {
            throw new TraineeAnswerRefusedException("place", PlaceMissingMessage);
        }

        if (days is not null && days.Any(day => !Enum.IsDefined(day)))
        {
            throw new TraineeAnswerRefusedException("days", UnknownAnswerMessage);
        }

        if (days is null || TraineeAnswersRule.CountOf(TraineeAnswersRule.ToBits(days)) < TraineeAnswersRule.MinimumDays)
        {
            throw new TraineeAnswerRefusedException("days", TraineeAnswersRule.TwoDaysMessage);
        }

        if (goal is not { } aim)
        {
            throw new TraineeAnswerRefusedException("goal", GoalMissingMessage);
        }

        if (!Enum.IsDefined(aim))
        {
            throw new TraineeAnswerRefusedException("goal", UnknownAnswerMessage);
        }
    }

    /// <summary>
    /// The SHA-256, in lower-case hex, of a run's normalized payload (as Messaging's <c>PayloadFingerprint</c>): the
    /// workspace, the profile, the way (neither, the answers alone, or with a starter), each answer by its code, the days
    /// as one set whatever their order, the starter and the start day as sent. The profile's version is no part of it, so
    /// a retry that read the profile again is still the same run. Nothing here is checked: a payload the rules refuse
    /// still has its fingerprint, so a reused key is told apart before any answer is weighed.
    /// </summary>
    public static string Fingerprint(
        Guid tenantId,
        Guid clientProfileId,
        FirstRunAnswers? answers,
        Guid? starterListingId,
        DateOnly? startsOn)
    {
        var way = answers is null ? "neither" : starterListingId is null ? "answers" : "starter";
        var days = answers?.Days is { } chosen
            ? string.Join(',', chosen.Select(day => (int)day).Distinct().Order())
            : "-";
        var canonical = string.Join(
            '|',
            "first-run",
            tenantId.ToString("N"),
            clientProfileId.ToString("N"),
            way,
            answers?.Experience?.ToString() ?? "-",
            answers?.Place?.ToString() ?? "-",
            days,
            answers?.Goal?.ToString() ?? "-",
            starterListingId?.ToString("N") ?? "-",
            startsOn?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "-");
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }
}
