using System.Globalization;
using System.Text;

namespace TB.Gym.Modules.ExerciseLibrary;

/// <summary>
/// The sheet the house library's loader reads (LIB-007, notes plan N9b6): TB Gym's own form, kept here because no
/// library is bought yet; a bought library's file list is fitted to it the day its files are in hand.
/// </summary>
/// <remarks>
/// A CSV file in UTF-8 (a byte-order mark is allowed). Its first line names the columns, in any order and any case:
/// <c>name</c>, <c>type</c>, <c>equipment</c>, <c>movement</c>, <c>muscles</c>, <c>instructions</c>, and <c>clip</c>,
/// <c>link</c> or both (the trainee fix plan's CX10a), and <c>other names</c> (CX35a) and <c>logged</c> (CX36a1) if the
/// sheet has them; a column with an empty heading is ignored. Every other line is one
/// exercise, which names a clip, a link, both or neither: one with neither loads with no demo, which a later run of the
/// sheet adds (the owner, 12 December 2026, so the trainer partner's whole library loads before its demos are found).
/// Cells are separated by commas; a cell holding a comma, a quote or a line break is put in double quotes, with a quote
/// inside written twice.
/// <list type="bullet">
/// <item><c>name</c>: the exercise's name, up to 160 characters. It matches the house's exercise of the same name, in
/// any case; two lines may not name the same exercise.</item>
/// <item><c>type</c>, <c>equipment</c>, <c>movement</c>: one word each, as the coach's screens say it or as the API
/// spells it, in any case, spaces and hyphens ignored ("Horizontal push", "HorizontalPush", "horizontal-push").</item>
/// <item><c>muscles</c>: one or more muscles separated by semicolons or commas; the first is the main muscle, the
/// rest are the ones it also works.</item>
/// <item><c>instructions</c>: how to do it, up to 8,000 characters, line breaks kept; empty leaves the house's
/// instructions as they are.</item>
/// <item><c>clip</c>: the clip's file, an MP4 or WebM, named from the sheet's own folder (a sub-folder may be
/// named, never a folder outside it).</item>
/// <item><c>link</c>: a YouTube or Vimeo video's address as staff paste one, kept here as text: this module cannot
/// reach the Media module's types, so the loader reads the address (<c>ExternalVideoLink</c>).</item>
/// <item><c>other names</c>: the names people also call the exercise (LIB-009), separated by semicolons, each trimmed;
/// empty leaves the house's other names as they are. A line whose names break <see cref="ExerciseOtherNames"/>' limits
/// is refused on its own.</item>
/// <item><c>logged</c>: how a set of the exercise is logged (TRN-054): <c>reps</c> (reps and a weight), <c>seconds</c>
/// (a hold) or <c>minutes</c> (cardio), read as the other words are. Empty, or no column, gives a new exercise reps and
/// leaves the house's way as it is (the lead's call L352); another word refuses its line alone.</item>
/// </list>
/// </remarks>
public static class ExerciseSheet
{
    public const string NameColumn = "name";
    public const string TypeColumn = "type";
    public const string EquipmentColumn = "equipment";
    public const string MovementColumn = "movement";
    public const string MusclesColumn = "muscles";
    public const string InstructionsColumn = "instructions";
    public const string ClipColumn = "clip";
    public const string LinkColumn = "link";

    /// <summary>The optional column of other names (LIB-009, the trainee fix plan's CX35a); a sheet without it loads as before.</summary>
    public const string OtherNamesColumn = "other names";

    /// <summary>
    /// The optional column of how an exercise is logged (TRN-054, the trainee fix plan's CX36a1); a sheet without it loads
    /// as before.
    /// </summary>
    public const string LoggedColumn = "logged";

    /// <summary>The six columns every sheet names, in the order the loader's words name them.</summary>
    public static IReadOnlyList<string> WordColumns { get; } =
        [NameColumn, TypeColumn, EquipmentColumn, MovementColumn, MusclesColumn, InstructionsColumn];

    /// <summary>
    /// Every column a sheet may name: the six, then the clip and the link, one of which at least, then the other names
    /// and the way of logging, which a sheet may leave out.
    /// </summary>
    public static IReadOnlyList<string> Columns { get; } =
        [.. WordColumns, ClipColumn, LinkColumn, OtherNamesColumn, LoggedColumn];

    /// <summary>
    /// The columns as one sentence's list: "name, type, …, instructions, and clip, link or both (other names and logged
    /// are optional)".
    /// </summary>
    public static string ColumnList =>
        $"{string.Join(", ", WordColumns)}, and {ClipColumn}, {LinkColumn} or both ({OtherNamesColumn} and {LoggedColumn} are optional)";

    /// <summary>
    /// Reads a whole sheet: either a refusal of the whole sheet (its first line, or a quote never closed), or one
    /// entry per line that names anything, each an exercise or a refusal with its reason.
    /// </summary>
    public static ExerciseSheetReading Read(TextReader reader)
    {
        ArgumentNullException.ThrowIfNull(reader);
        var text = reader.ReadToEnd();
        if (text.Length > 0 && text[0] == '﻿')
        {
            text = text[1..];
        }

        var records = Records(text, out var unclosed);
        if (unclosed is { } openedOn)
        {
            return Refused($"Line {openedOn} opens a quoted cell that never closes, so the sheet cannot be read past it.");
        }

        var rows = records.Where(record => !record.IsBlank).ToList();
        if (rows.Count == 0)
        {
            return Refused($"The sheet is empty. Its first line names the columns: {ColumnList}.");
        }

        var header = rows[0];
        var (refusal, columns) = Header(header);
        if (refusal is not null || columns is null)
        {
            return Refused(refusal ?? $"The sheet's first line names the columns: {ColumnList}.");
        }

        var entries = new List<ExerciseSheetEntry>();
        var named = new Dictionary<string, int>(StringComparer.Ordinal);
        var namesClip = false;
        foreach (var row in rows.Skip(1))
        {
            namesClip |= columns.TryGetValue(ClipColumn, out var clipIndex) &&
                         clipIndex < row.Cells.Count &&
                         row.Cells[clipIndex].Trim().Length > 0;
            var entry = Entry(row, header.Cells.Count, columns);
            if (entry.Exercise is { } exercise)
            {
                var key = NameKey(exercise.Name);
                if (named.TryGetValue(key, out var firstLine))
                {
                    entry = entry with
                    {
                        Exercise = null,
                        Refusal = $"It names the same exercise as line {firstLine.ToString(CultureInfo.InvariantCulture)}.",
                    };
                }
                else
                {
                    named.Add(key, row.Line);
                }
            }

            entries.Add(entry);
        }

        return new ExerciseSheetReading(null, entries, columns.ContainsKey(LinkColumn), namesClip);
    }

    /// <summary>The key a name is matched by: the library's own (a trimmed name in capitals, LIB-007).</summary>
    public static string NameKey(string name) => name.Trim().ToUpperInvariant();

    private static ExerciseSheetReading Refused(string refusal) => new(refusal, []);

    private static (string? Refusal, IReadOnlyDictionary<string, int>? Columns) Header(SheetRecord header)
    {
        var columns = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var index = 0; index < header.Cells.Count; index++)
        {
            var heading = header.Cells[index].Trim().ToLowerInvariant();
            if (heading.Length == 0)
            {
                continue;
            }

            if (!Columns.Contains(heading))
            {
                return (header.Cells.Count == 1 && heading.Contains(';', StringComparison.Ordinal)
                    ? "The sheet's cells are separated by semicolons. Save it as CSV with commas (CSV UTF-8)."
                    : $"The sheet's first line names a column the loader does not know: \"{header.Cells[index].Trim()}\". Its columns are {ColumnList}.", null);
            }

            if (!columns.TryAdd(heading, index))
            {
                return ($"The sheet's first line names the column {heading} twice.", null);
            }
        }

        var missing = WordColumns.Where(column => !columns.ContainsKey(column)).ToList();
        if (!columns.ContainsKey(ClipColumn) && !columns.ContainsKey(LinkColumn))
        {
            missing.Add($"{ClipColumn} or {LinkColumn}");
        }

        return missing.Count == 0
            ? (null, columns)
            : ($"The sheet's first line does not name the column{(missing.Count == 1 ? string.Empty : "s")} {string.Join(", ", missing)}. Its columns are {ColumnList}.", null);
    }

    private static ExerciseSheetEntry Entry(SheetRecord row, int width, IReadOnlyDictionary<string, int> columns)
    {
        string Cell(string column) => row.Cells[columns[column]].Trim();

        var extra = row.Cells.Skip(width).Any(cell => cell.Trim().Length > 0);
        if (row.Cells.Count < width || extra)
        {
            var given = row.Cells.Count;
            return new ExerciseSheetEntry(
                row.Line,
                given > columns[NameColumn] ? NullIfEmpty(Cell(NameColumn)) : null,
                null,
                $"It has {given.ToString(CultureInfo.InvariantCulture)} cells where the first line names {width.ToString(CultureInfo.InvariantCulture)}.");
        }

        var name = NullIfEmpty(Cell(NameColumn));
        if (row.Cells.Any(cell => cell.Contains('\0', StringComparison.Ordinal)))
        {
            return new ExerciseSheetEntry(row.Line, name?.Replace("\0", string.Empty, StringComparison.Ordinal), null,
                "It holds a NUL character, which the app cannot store.");
        }

        var problems = new List<string>();
        if (name is null)
        {
            problems.Add("It has no name.");
        }

        var type = Word<ExerciseClassification>(Cell(TypeColumn), TypeColumn, ExerciseSheetWords.TryType, ExerciseSheetWords.TypeList, problems);
        var equipment = Word<ExerciseEquipment>(Cell(EquipmentColumn), EquipmentColumn, ExerciseSheetWords.TryEquipment, ExerciseSheetWords.EquipmentList, problems);
        var movement = Word<MovementPattern>(Cell(MovementColumn), MovementColumn, ExerciseSheetWords.TryMovement, ExerciseSheetWords.MovementList, problems);
        var muscles = Muscles(Cell(MusclesColumn), problems);
        // A line that names neither is read too: its exercise loads with no demo, and a later run adds one.
        var clip = columns.ContainsKey(ClipColumn) ? NullIfEmpty(Cell(ClipColumn)) : null;
        var link = columns.ContainsKey(LinkColumn) ? NullIfEmpty(Cell(LinkColumn)) : null;
        var otherNames = columns.ContainsKey(OtherNamesColumn)
            ? OtherNames(Cell(OtherNamesColumn), name ?? string.Empty, problems)
            : null;
        // An empty cell, or no column, says nothing: the loader gives a new exercise reps and keeps an existing one's way.
        var logging = columns.ContainsKey(LoggedColumn) && Cell(LoggedColumn) is { Length: > 0 } logged
            ? Word<ExerciseLogging>(logged, LoggedColumn, ExerciseSheetWords.TryLogging, ExerciseSheetWords.LoggingList, problems)
            : (ExerciseLogging?)null;

        if (problems.Count > 0)
        {
            return new ExerciseSheetEntry(row.Line, name, null, string.Join(" ", problems));
        }

        return new ExerciseSheetEntry(
            row.Line,
            name,
            new ExerciseSheetLine(
                name!,
                type,
                equipment,
                movement,
                muscles,
                NullIfEmpty(Cell(InstructionsColumn)),
                clip,
                link,
                otherNames,
                logging),
            null);
    }

    private delegate bool TryWord<T>(string word, out T value);

    private static T Word<T>(string word, string column, TryWord<T> tryWord, string list, List<string> problems)
        where T : struct
    {
        if (word.Length == 0)
        {
            problems.Add($"It has no {column}.");
            return default;
        }

        if (tryWord(word, out var value))
        {
            return value;
        }

        problems.Add($"The {column} \"{word}\" is not one of: {list}.");
        return default;
    }

    private static List<ExerciseMuscleDefinition> Muscles(string cell, List<string> problems)
    {
        var words = cell
            .Split([';', ','], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (words.Length == 0)
        {
            problems.Add("It names no muscle: the first one named is the main muscle.");
            return [];
        }

        var muscles = new List<MuscleGroup>();
        foreach (var word in words)
        {
            if (!ExerciseSheetWords.TryMuscle(word, out var muscle))
            {
                problems.Add($"The muscle \"{word}\" is not one of: {ExerciseSheetWords.MuscleList}.");
                continue;
            }

            if (!muscles.Contains(muscle))
            {
                muscles.Add(muscle);
            }
        }

        return
        [
            .. muscles.Select((muscle, index) =>
                new ExerciseMuscleDefinition(muscle, index == 0 ? MuscleRole.Primary : MuscleRole.Secondary)),
        ];
    }

    /// <summary>
    /// A cell of other names (LIB-009): names separated by semicolons, each trimmed, empty ones dropped; null for none, so
    /// the house's names stay as they are. Names that break the limits are the line's problem.
    /// </summary>
    private static string[]? OtherNames(string cell, string exerciseName, List<string> problems)
    {
        var names = cell.Split(';', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (names.Length == 0)
        {
            return null;
        }

        try
        {
            return ExerciseOtherNames.Read(names, exerciseName);
        }
        catch (ArgumentException)
        {
            problems.Add(ExerciseOtherNames.Message);
            return null;
        }
    }

    private static string? NullIfEmpty(string value) => value.Length == 0 ? null : value;

    /// <summary>
    /// Splits the text into records (RFC 4180, read leniently): a record starts on a physical line and may span several
    /// inside quotes; a line break inside a cell is kept as one line feed.
    /// </summary>
    private static List<SheetRecord> Records(string text, out int? unclosedOnLine)
    {
        var records = new List<SheetRecord>();
        var cells = new List<string>();
        var cell = new StringBuilder();
        var quoted = false;
        var line = 1;
        var recordLine = 1;
        for (var index = 0; index < text.Length; index++)
        {
            var character = text[index];
            if (quoted)
            {
                if (character == '"')
                {
                    if (index + 1 < text.Length && text[index + 1] == '"')
                    {
                        cell.Append('"');
                        index++;
                    }
                    else
                    {
                        quoted = false;
                    }
                }
                else if (character is '\r' or '\n')
                {
                    if (character == '\r' && index + 1 < text.Length && text[index + 1] == '\n')
                    {
                        index++;
                    }

                    cell.Append('\n');
                    line++;
                }
                else
                {
                    cell.Append(character);
                }

                continue;
            }

            switch (character)
            {
                case '"' when string.IsNullOrWhiteSpace(cell.ToString()):
                    cell.Clear();
                    quoted = true;
                    break;
                case ',':
                    cells.Add(cell.ToString());
                    cell.Clear();
                    break;
                case '\r' or '\n':
                    if (character == '\r' && index + 1 < text.Length && text[index + 1] == '\n')
                    {
                        index++;
                    }

                    cells.Add(cell.ToString());
                    cell.Clear();
                    records.Add(new SheetRecord(recordLine, cells));
                    cells = [];
                    line++;
                    recordLine = line;
                    break;
                default:
                    cell.Append(character);
                    break;
            }
        }

        unclosedOnLine = quoted ? recordLine : null;
        if (cells.Count > 0 || cell.Length > 0)
        {
            cells.Add(cell.ToString());
            records.Add(new SheetRecord(recordLine, cells));
        }

        return records;
    }

    private sealed record SheetRecord(int Line, IReadOnlyList<string> Cells)
    {
        public bool IsBlank => Cells.All(cell => cell.Trim().Length == 0);
    }
}

/// <summary>A whole sheet read: <see cref="Refusal"/> when the sheet cannot be read at all, else its entries.</summary>
/// <param name="HasLinkColumn">Whether the first line names the <c>link</c> column (CX10a).</param>
/// <param name="NamesClip">Whether a line's <c>clip</c> cell names a clip, read or refused: only then does a run need uploads.</param>
public sealed record ExerciseSheetReading(
    string? Refusal,
    IReadOnlyList<ExerciseSheetEntry> Entries,
    bool HasLinkColumn = false,
    bool NamesClip = false);

/// <summary>
/// One line of the sheet: <see cref="Line"/> is the physical line it starts on (the first line is 1), and it is either
/// an exercise or a refusal saying why.
/// </summary>
public sealed record ExerciseSheetEntry(int Line, string? Name, ExerciseSheetLine? Exercise, string? Refusal);

/// <summary>
/// An exercise as one line of the sheet gives it, every word read into the library's own terms. It names a
/// <see cref="Clip"/>, a <see cref="Link"/> or both; the link is the cell's text, which the loader reads.
/// </summary>
/// <param name="OtherNames">
/// Its other names in order (CX35a), or null where the sheet has no such column or the cell is empty, which leaves the
/// house's as they are.
/// </param>
/// <param name="Logging">
/// How a set of it is logged (CX36a1), or null where the sheet has no such column or the cell is empty: a new exercise
/// is then logged in reps, and an existing one keeps its way.
/// </param>
public sealed record ExerciseSheetLine(
    string Name,
    ExerciseClassification Type,
    ExerciseEquipment Equipment,
    MovementPattern Movement,
    IReadOnlyList<ExerciseMuscleDefinition> Muscles,
    string? Instructions,
    string? Clip,
    string? Link = null,
    IReadOnlyList<string>? OtherNames = null,
    ExerciseLogging? Logging = null);

/// <summary>
/// The words a sheet may use for a type, an equipment, a movement, a muscle and a way of logging: each value as the API
/// spells it and as the coach's screens say it, in any case, with spaces, hyphens and underscores ignored. A number or a
/// list is never a word (the trap of reading these with <c>Enum.TryParse</c>).
/// </summary>
public static class ExerciseSheetWords
{
    private static readonly (ExerciseClassification Value, string Label)[] Types =
    [
        (ExerciseClassification.Strength, "Strength"),
        (ExerciseClassification.Power, "Power"),
        (ExerciseClassification.Conditioning, "Conditioning"),
        (ExerciseClassification.Mobility, "Mobility and flexibility"),
        (ExerciseClassification.Balance, "Balance and coordination"),
        (ExerciseClassification.WarmUp, "Warm-up and activation"),
        (ExerciseClassification.Other, "Other"),
    ];

    private static readonly (ExerciseEquipment Value, string Label)[] EquipmentWords =
    [
        (ExerciseEquipment.None, "None"),
        (ExerciseEquipment.Barbell, "Barbell"),
        (ExerciseEquipment.Dumbbell, "Dumbbell"),
        (ExerciseEquipment.Kettlebell, "Kettlebell"),
        (ExerciseEquipment.Machine, "Machine"),
        (ExerciseEquipment.Cable, "Cable"),
        (ExerciseEquipment.Band, "Band"),
        (ExerciseEquipment.Bodyweight, "Bodyweight"),
        (ExerciseEquipment.SpecialtyBar, "Specialty bar"),
        (ExerciseEquipment.Other, "Other"),
    ];

    private static readonly (MovementPattern Value, string Label)[] Movements =
    [
        (MovementPattern.Squat, "Squat"),
        (MovementPattern.Hinge, "Hinge"),
        (MovementPattern.HorizontalPush, "Horizontal push"),
        (MovementPattern.VerticalPush, "Vertical push"),
        (MovementPattern.HorizontalPull, "Horizontal pull"),
        (MovementPattern.VerticalPull, "Vertical pull"),
        (MovementPattern.Carry, "Carry"),
        (MovementPattern.Rotation, "Rotation"),
        (MovementPattern.Locomotion, "Locomotion"),
        (MovementPattern.Isolation, "Isolation"),
        (MovementPattern.Mobility, "Mobility"),
        (MovementPattern.Other, "Other"),
    ];

    private static readonly (MuscleGroup Value, string Label)[] MuscleWords =
    [
        (MuscleGroup.Chest, "Chest"),
        (MuscleGroup.Back, "Back"),
        (MuscleGroup.Shoulders, "Shoulders"),
        (MuscleGroup.Biceps, "Biceps"),
        (MuscleGroup.Triceps, "Triceps"),
        (MuscleGroup.Forearms, "Forearms"),
        (MuscleGroup.Quadriceps, "Quadriceps"),
        (MuscleGroup.Hamstrings, "Hamstrings"),
        (MuscleGroup.Glutes, "Glutes"),
        (MuscleGroup.Calves, "Calves"),
        (MuscleGroup.Abdominals, "Abdominals"),
        (MuscleGroup.Adductors, "Adductors"),
        (MuscleGroup.Abductors, "Abductors"),
        (MuscleGroup.FullBody, "Full body"),
        (MuscleGroup.Other, "Other"),
    ];

    /// <summary>A way of logging as the sheet writes it (CX36a1), the API's names in small letters.</summary>
    private static readonly (ExerciseLogging Value, string Label)[] LoggingWords =
    [
        (ExerciseLogging.Reps, "reps"),
        (ExerciseLogging.Seconds, "seconds"),
        (ExerciseLogging.Minutes, "minutes"),
    ];

    private static readonly Dictionary<string, ExerciseClassification> TypeTable = Table(Types);

    private static readonly Dictionary<string, ExerciseEquipment> EquipmentTable =
        Table(EquipmentWords, ("No equipment", ExerciseEquipment.None));

    private static readonly Dictionary<string, MovementPattern> MovementTable = Table(Movements);

    private static readonly Dictionary<string, MuscleGroup> MuscleTable = Table(MuscleWords);

    private static readonly Dictionary<string, ExerciseLogging> LoggingTable = Table(LoggingWords);

    public static string TypeList { get; } = List(Types);

    public static string EquipmentList { get; } = List(EquipmentWords);

    public static string MovementList { get; } = List(Movements);

    public static string MuscleList { get; } = List(MuscleWords);

    /// <summary>"reps, seconds, minutes".</summary>
    public static string LoggingList { get; } = List(LoggingWords);

    public static bool TryType(string word, out ExerciseClassification type) => TypeTable.TryGetValue(Key(word), out type);

    public static bool TryEquipment(string word, out ExerciseEquipment equipment) =>
        EquipmentTable.TryGetValue(Key(word), out equipment);

    public static bool TryMovement(string word, out MovementPattern movement) =>
        MovementTable.TryGetValue(Key(word), out movement);

    public static bool TryMuscle(string word, out MuscleGroup muscle) => MuscleTable.TryGetValue(Key(word), out muscle);

    public static bool TryLogging(string word, out ExerciseLogging logging) =>
        LoggingTable.TryGetValue(Key(word), out logging);

    private static string Key(string word)
    {
        var key = new StringBuilder(word.Length);
        foreach (var character in word.Trim())
        {
            if (character is not (' ' or '-' or '_'))
            {
                key.Append(char.ToLowerInvariant(character));
            }
        }

        return key.ToString();
    }

    private static Dictionary<string, T> Table<T>((T Value, string Label)[] words, params (string Word, T Value)[] aliases)
        where T : struct, Enum
    {
        var table = new Dictionary<string, T>(StringComparer.Ordinal);
        foreach (var (value, label) in words)
        {
            table[Key(value.ToString())] = value;
            table[Key(label)] = value;
        }

        foreach (var (word, value) in aliases)
        {
            table[Key(word)] = value;
        }

        return table;
    }

    private static string List<T>((T Value, string Label)[] words) => string.Join(", ", words.Select(word => word.Label));
}
