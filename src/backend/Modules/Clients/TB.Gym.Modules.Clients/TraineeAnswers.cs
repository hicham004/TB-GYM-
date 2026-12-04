namespace TB.Gym.Modules.Clients;

/// <summary>
/// How long a trainee has trained with weights, as they answered it (CLI-032, the trainee fix plan's CX13a). Stored by
/// name. Named apart from Training's <c>StarterExperience</c>, which the first run maps it to by name, so the API
/// document never meets two types of one name.
/// </summary>
public enum TraineeExperience
{
    NeverOrNotForYears = 1,
    UnderAYear = 2,
    OneToThreeYears = 3,
    MoreThanThreeYears = 4,
}

/// <summary>Where a trainee trains, as they answered it (CLI-032). Stored by name; mapped by name to <c>StarterPlace</c>.</summary>
public enum TraineePlace
{
    Gym = 1,
    HomeWithDumbbells = 2,
    HomeWithNothing = 3,
}

/// <summary>What a trainee trains for, as they answered it (CLI-032). Stored by name. No rule picks a program on it.</summary>
public enum TraineeGoal
{
    LoseFat = 1,
    BuildMuscle = 2,
    GetStronger = 3,
    FeelFitter = 4,
}

/// <summary>
/// A trainee's answers as a change sends them, each as it now stands (CLI-032). The days a week come as one of three:
/// <paramref name="Days"/> (two to seven weekdays), <paramref name="DaysPerWeek"/> (2 to 7, only while no days are kept)
/// or <paramref name="DaysPerWeekNotSure"/> ("Not sure yet", only while no days are kept). An empty list of days and a
/// false mark are not sent.
/// </summary>
public sealed record TraineeAnswersInput(
    TraineeExperience? Experience,
    TraineePlace? Place,
    IReadOnlyCollection<DayOfWeek>? Days,
    int? DaysPerWeek,
    bool? DaysPerWeekNotSure,
    TraineeGoal? Goal);

/// <summary>
/// A self-directed trainee's answers as their own profile and their named coach read them (CLI-032): the five, each
/// null until answered, and the days-a-week mark. <paramref name="Days"/> are the weekdays chosen, Monday first, empty
/// while none are kept; <paramref name="DaysPerWeek"/> is their count, or a count given alone.
/// </summary>
public sealed record TraineeAnswersView(
    TraineeExperience? Experience,
    TraineePlace? Place,
    IReadOnlyList<DayOfWeek> Days,
    int? DaysPerWeek,
    bool DaysPerWeekNotSure,
    TraineeGoal? Goal);

/// <summary>
/// A change of a trainee's answers was refused (CLI-032): nothing changed, and the API answers 400 on
/// <see cref="Field"/>, the request body's field, in <see cref="Exception.Message"/>'s words, which name no answer.
/// </summary>
public sealed class TraineeAnswerRefusedException(string field, string message) : Exception(message)
{
    public string Field { get; } = field;
}

/// <summary>
/// The rules and words of a trainee's answers (CLI-032): the weekdays kept as seven bits, one a day by
/// <see cref="DayOfWeek"/> (Sunday the lowest), and the refusals a change meets, each on the body's field.
/// </summary>
public static class TraineeAnswersRule
{
    public const int MinimumDays = 2;

    public const int MaximumDays = 7;

    public const string TwoDaysMessage = "Choose two days or more.";

    public const string DaysPerWeekMessage = "Choose from 2 to 7 days a week.";

    public const string OneOfThreeMessage = "Send your days, a number of days a week or Not sure yet: one of them.";

    public const string DaysKeptMessage = "You've chosen your days, so change the days themselves.";

    public const string PlaceNotAskedMessage = "Where you train isn't asked now.";

    public const string NotSelfDirectedMessage = "Only a trainee of TB Gym's own space keeps these answers.";

    /// <summary>The refusal of a change that would empty an answer already kept: an answer is changed, never emptied.</summary>
    public const string KeptMessage = "An answer you've given can be changed, not left empty.";

    /// <summary>The weekdays as seven bits, one a day by <see cref="DayOfWeek"/>; duplicates count once.</summary>
    public static int ToBits(IEnumerable<DayOfWeek> days)
    {
        ArgumentNullException.ThrowIfNull(days);
        var bits = 0;
        foreach (var day in days)
        {
            if (!Enum.IsDefined(day))
            {
                throw new ArgumentOutOfRangeException(nameof(days), day, "A day of the week the rule does not know.");
            }

            bits |= 1 << (int)day;
        }

        return bits;
    }

    /// <summary>The weekdays seven bits hold, Monday first; empty for none.</summary>
    public static IReadOnlyList<DayOfWeek> FromBits(int? bits) =>
        bits is not { } value
            ? []
            : MondayFirst.Where(day => (value & (1 << (int)day)) != 0).ToArray();

    /// <summary>How many weekdays seven bits hold.</summary>
    public static int CountOf(int bits) => System.Numerics.BitOperations.PopCount((uint)(bits & 0x7F));

    private static readonly DayOfWeek[] MondayFirst =
    [
        DayOfWeek.Monday,
        DayOfWeek.Tuesday,
        DayOfWeek.Wednesday,
        DayOfWeek.Thursday,
        DayOfWeek.Friday,
        DayOfWeek.Saturday,
        DayOfWeek.Sunday,
    ];
}
