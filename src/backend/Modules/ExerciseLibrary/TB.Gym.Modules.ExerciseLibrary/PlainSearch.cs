using System.Globalization;
using System.Text;

namespace TB.Gym.Modules.ExerciseLibrary;

/// <summary>
/// SearchFold 1.0 (LIB-009, LIB-010; the trainee fix plan's CX35a, the lead's call L339): how a name and a typed word are
/// made alike before TB Gym's exercise library compares them. It joins the Arabic letter forms people type one for
/// another (أ, إ, آ and ٱ as ا; ة as ه; ى and ی as ي; ک as ك), drops the Arabic marks (U+064B to U+065F, U+0670) and the
/// tatweel (U+0640), reads Arabic-Indic digits as 0 to 9, and turns each run of white space into one space, trimmed. It
/// changes no case, since <c>ILIKE</c> ignores it, and keeps Latin accents, which LIB-003 counts.
/// </summary>
/// <remarks>
/// The migration <c>ExerciseOtherNames</c> filled <see cref="Exercise.SearchNames"/> for the rows already there with SQL
/// that folds the same way (<c>translate</c> and <c>regexp_replace</c>), and a test runs both over the reference strings.
/// White space here is the six ASCII ones (space, tab, line feed, vertical tab, form feed, carriage return), so the SQL
/// folds the same whatever the database's locale; a typed word never holds white space, so no match turns on another.
/// A new version of the rule needs a migration that folds the rows again.
/// </remarks>
public static class SearchFold
{
    public const string Key = "SearchFold";

    public const string Version = "1.0";

    /// <summary>The text folded; empty for none.</summary>
    public static string Apply(string? text)
    {
        if (string.IsNullOrEmpty(text))
        {
            return string.Empty;
        }

        var folded = new StringBuilder(text.Length);
        var space = false;
        foreach (var character in text)
        {
            if (character is ' ' or '\t' or '\n' or '\v' or '\f' or '\r')
            {
                space = folded.Length > 0;
                continue;
            }

            if (Letter(character) is not { } kept)
            {
                continue;
            }

            if (space)
            {
                folded.Append(' ');
                space = false;
            }

            folded.Append(kept);
        }

        return folded.ToString();
    }

    /// <summary>
    /// The text folded, then lower-cased by the invariant culture: how a word is looked up in <see cref="PlainSearchWords"/>
    /// and how two names are found alike.
    /// </summary>
    public static string Comparable(string? text) => Apply(text).ToLowerInvariant();

    /// <summary>The character as the fold keeps it, or null for a mark it drops.</summary>
    private static char? Letter(char character) => character switch
    {
        '\u0623' or '\u0625' or '\u0622' or '\u0671' => '\u0627',
        '\u0629' => '\u0647',
        '\u0649' or '\u06CC' => '\u064A',
        '\u06A9' => '\u0643',
        (>= '\u064B' and <= '\u065F') or '\u0670' or '\u0640' => null,
        >= '\u0660' and <= '\u0669' => (char)('0' + (character - '\u0660')),
        >= '\u06F0' and <= '\u06F9' => (char)('0' + (character - '\u06F0')),
        _ => character,
    };
}

/// <summary>The parts TB Gym's exercise library filters by (LIB-010, the lead's call L341): each gathers several muscles.</summary>
public enum BodyPart
{
    Legs = 1,
    Arms = 2,
}

/// <summary>What one typed word says to TB Gym's exercise library: nothing more than its letters, a filler, or body words.</summary>
/// <param name="MainMuscles">The muscles an exercise's main muscle is one of to be found by the word alone.</param>
/// <param name="Kinds">The kinds (LIB-005) an exercise is one of to be found by the word alone.</param>
public sealed record PlainWord(
    bool IsFiller,
    IReadOnlyList<MuscleGroup> MainMuscles,
    IReadOnlyList<ExerciseClassification> Kinds);

/// <summary>
/// One word of a search as TB Gym's exercise library matches it (LIB-010): an exercise whose name or other name holds
/// one of its <see cref="Forms"/>, whose main muscle is one of <see cref="MainMuscles"/>, or whose kind is one of
/// <see cref="Kinds"/>.
/// </summary>
/// <param name="Forms">The word folded, then without its "ال" when the rule tries it so (never more than two).</param>
public sealed record PlainSearchTerm(
    IReadOnlyList<string> Forms,
    IReadOnlyList<MuscleGroup> MainMuscles,
    IReadOnlyList<ExerciseClassification> Kinds);

/// <summary>
/// PlainSearchWords 1.0 (LIB-010; the trainee fix plan's CX35a, the lead's calls L333 to L336 and L341): the plain words
/// a trainee types for a body part ("legs", "belly", "arms"), in English, Arabic and Arabizi, each finding the exercises
/// whose main muscle it names; "cardio", finding the Conditioning kind; and the filler words a search drops. A start for
/// the owner and the trainer partner to read and correct: each change is a new version.
/// </summary>
/// <remarks>
/// The words are written here as people type them and kept folded and lower-cased (<see cref="SearchFold.Comparable"/>).
/// A body word is a whole word of the list: "leg" inside "Leg press" still finds it, by the name. An Arabic word that
/// starts with "ال" and holds more than three letters is tried as typed and without it, for names and words alike, so
/// "البطن" finds the belly and "السكوات" finds "سكوات".
/// </remarks>
public static class PlainSearchWords
{
    public const string Key = "PlainSearchWords";

    public const string Version = "1.0";

    /// <summary>The words of a search read, fillers left out (LIB-003's eight); any after them are left out too.</summary>
    public const int MaximumWords = 8;

    private const string ArabicArticle = "\u0627\u0644";

    private static readonly MuscleGroup[] LegMuscles =
    [
        MuscleGroup.Quadriceps,
        MuscleGroup.Hamstrings,
        MuscleGroup.Glutes,
        MuscleGroup.Calves,
        MuscleGroup.Adductors,
        MuscleGroup.Abductors,
    ];

    private static readonly MuscleGroup[] ArmMuscles = [MuscleGroup.Biceps, MuscleGroup.Triceps, MuscleGroup.Forearms];

    /// <summary>Each group of body words with the main muscles it finds, in English, then Arabic, then Arabizi.</summary>
    private static readonly (MuscleGroup[] Muscles, string[] Words)[] BodyWords =
    [
        (LegMuscles,
        [
            "legs", "leg", "thighs", "thigh",
            "أرجل", "رجلين", "إجرين", "إجر", "فخذ", "أفخاذ",
            "ijrein", "ijrayn", "ejrein", "ijr",
        ]),
        (ArmMuscles,
        [
            "arms", "arm",
            "ذراع", "ذراعين", "إيدين", "زند", "زنود",
            "iden", "ideyn", "zned", "znoud",
        ]),
        ([MuscleGroup.Abdominals],
        [
            "belly", "abs", "stomach", "tummy", "core",
            "بطن", "معدة", "كرش",
            "batn", "ba6n", "kersh", "me3de",
        ]),
        ([MuscleGroup.Back], ["back", "ظهر", "ضهر", "dahr", "zahr"]),
        ([MuscleGroup.Chest], ["chest", "صدر", "sadr", "sedr"]),
        ([MuscleGroup.Shoulders], ["shoulders", "shoulder", "كتف", "كتاف", "أكتاف", "ktef", "ktaf"]),
        ([MuscleGroup.Glutes], ["glutes", "bum", "butt", "أرداف", "ardaf"]),
        ([MuscleGroup.Calves], ["calves", "calf", "سمانة"]),
    ];

    /// <summary>The kind words (the lead's call L335): "cardio" finds the Conditioning kind.</summary>
    private static readonly (ExerciseClassification Kind, string[] Words)[] KindWords =
    [
        (ExerciseClassification.Conditioning, ["cardio", "كارديو"]),
    ];

    /// <summary>The words a search drops (the lead's call L336); a search of these alone is a search of no words.</summary>
    private static readonly string[] FillerWords =
    [
        "exercise", "exercises", "workout", "workouts", "for", "the", "my",
        "تمرين", "تمارين", "عضلة", "عضلات",
        "tamrin", "tamarin",
    ];

    private static readonly Dictionary<string, MuscleGroup[]> MusclesByWord = BodyWords
        .SelectMany(group => group.Words.Select(word => (Word: SearchFold.Comparable(word), group.Muscles)))
        .GroupBy(item => item.Word, StringComparer.Ordinal)
        .ToDictionary(
            group => group.Key,
            group => group.SelectMany(item => item.Muscles).Distinct().Order().ToArray(),
            StringComparer.Ordinal);

    private static readonly Dictionary<string, ExerciseClassification[]> KindsByWord = KindWords
        .SelectMany(group => group.Words.Select(word => (Word: SearchFold.Comparable(word), group.Kind)))
        .GroupBy(item => item.Word, StringComparer.Ordinal)
        .ToDictionary(
            group => group.Key,
            group => group.Select(item => item.Kind).Distinct().Order().ToArray(),
            StringComparer.Ordinal);

    private static readonly HashSet<string> Fillers =
        new(FillerWords.Select(SearchFold.Comparable), StringComparer.Ordinal);

    /// <summary>The two parts the library's <c>part</c> filter knows, each with the muscles an exercise's main muscle is one of.</summary>
    public static IReadOnlyDictionary<BodyPart, IReadOnlyList<MuscleGroup>> Parts { get; } =
        new Dictionary<BodyPart, IReadOnlyList<MuscleGroup>>
        {
            [BodyPart.Legs] = LegMuscles,
            [BodyPart.Arms] = ArmMuscles,
        };

    /// <summary>Every word of the list as it is kept: folded and lower-cased.</summary>
    public static IReadOnlyCollection<string> Words { get; } =
        [.. MusclesByWord.Keys.Concat(KindsByWord.Keys).Concat(Fillers).Distinct(StringComparer.Ordinal)];

    /// <summary>What <paramref name="word"/>, typed alone, says: a filler, body words, a kind word, or nothing more.</summary>
    public static PlainWord Read(string word)
    {
        ArgumentNullException.ThrowIfNull(word);
        return Meaning(Forms(SearchFold.Apply(word.Trim())));
    }

    /// <summary>
    /// A search's words as TB Gym's exercise library matches them (LIB-010): split at white space, each folded, the
    /// fillers and any word the fold empties dropped, then the first <see cref="MaximumWords"/> of those left.
    /// </summary>
    public static IReadOnlyList<PlainSearchTerm> Terms(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return [];
        }

        var terms = new List<PlainSearchTerm>();
        foreach (var typed in text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
        {
            var forms = Forms(SearchFold.Apply(typed));
            if (forms.Count == 0)
            {
                continue;
            }

            var meaning = Meaning(forms);
            if (meaning.IsFiller)
            {
                continue;
            }

            terms.Add(new PlainSearchTerm(forms, meaning.MainMuscles, meaning.Kinds));
            if (terms.Count == MaximumWords)
            {
                break;
            }
        }

        return terms;
    }

    /// <summary>
    /// A folded word as it is tried: as typed, then, for an Arabic word that starts with "ال" and holds more than three
    /// letters, without it. None for an empty word.
    /// </summary>
    private static IReadOnlyList<string> Forms(string folded)
    {
        if (folded.Length == 0)
        {
            return [];
        }

        return folded.Length > 3 && folded.StartsWith(ArabicArticle, StringComparison.Ordinal)
            ? [folded, folded[ArabicArticle.Length..]]
            : [folded];
    }

    private static PlainWord Meaning(IReadOnlyList<string> forms)
    {
        var keys = forms.Select(form => form.ToLowerInvariant()).ToArray();
        if (keys.Length == 0)
        {
            return new PlainWord(false, [], []);
        }

        if (keys.Any(Fillers.Contains))
        {
            return new PlainWord(true, [], []);
        }

        return new PlainWord(
            false,
            [.. keys.SelectMany(key => MusclesByWord.GetValueOrDefault(key, [])).Distinct().Order()],
            [.. keys.SelectMany(key => KindsByWord.GetValueOrDefault(key, [])).Distinct().Order()]);
    }
}

/// <summary>
/// Other names on an exercise of TB Gym's library (LIB-009; the trainee fix plan's CX35a): the names people also call it,
/// in Arabic, Arabizi or English, which the library's search reads beside its name. At most 10, kept in order, each 2 to
/// 80 characters once trimmed, one line with no control or direction-override mark, no two alike by
/// <see cref="SearchFold"/> (case aside) and none alike the exercise's name. Two exercises may share one.
/// </summary>
public static class ExerciseOtherNames
{
    public const int MostNames = 10;

    public const int MinimumLength = 2;

    public const int MaximumLength = 80;

    public const string Message = "Other names hold at most 10 names of 2 to 80 characters, each once.";

    /// <summary>The names as they are kept: each trimmed, in the order given.</summary>
    /// <exception cref="ArgumentException">They break a limit; the message is <see cref="Message"/>.</exception>
    public static string[] Read(IReadOnlyList<string> names, string exerciseName)
    {
        ArgumentNullException.ThrowIfNull(names);
        if (names.Count > MostNames)
        {
            throw new ArgumentException(Message, nameof(names));
        }

        var seen = new HashSet<string>(StringComparer.Ordinal) { SearchFold.Comparable(exerciseName) };
        var kept = new string[names.Count];
        for (var index = 0; index < names.Count; index++)
        {
            var name = names[index]?.Trim() ?? string.Empty;
            // Counted as the database counts characters: an emoji is one, though .NET holds it in two.
            var length = name.EnumerateRunes().Count();
            if (length is < MinimumLength or > MaximumLength ||
                name.Any(IsRefusedMark) ||
                !seen.Add(SearchFold.Comparable(name)) ||
                SearchFold.Apply(name).Length == 0)
            {
                throw new ArgumentException(Message, nameof(names));
            }

            kept[index] = name;
        }

        return kept;
    }

    /// <summary>
    /// The key the library's search reads (<see cref="Exercise.SearchNames"/>): the fold of the name and of each other
    /// name, one a line.
    /// </summary>
    public static string SearchNames(string name, IReadOnlyList<string> otherNames)
    {
        ArgumentNullException.ThrowIfNull(otherNames);
        return string.Join('\n', otherNames.Prepend(name).Select(SearchFold.Apply));
    }

    /// <summary>
    /// A control character (a line break or a tab among them), a line or paragraph separator, or a mark that overrides or
    /// isolates a line's direction, which could make a name read as something else.
    /// </summary>
    private static bool IsRefusedMark(char character) =>
        char.IsControl(character) ||
        CharUnicodeInfo.GetUnicodeCategory(character) is UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator ||
        character is (>= '\u202A' and <= '\u202E') or (>= '\u2066' and <= '\u2069');
}
