using TB.Gym.Modules.ExerciseLibrary;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The notes plan's N9b6: the sheet the house library's loader reads (LIB-007), TB Gym's own form until a library is
/// bought. Every name in these sheets is the tests' own.
/// </summary>
[TestClass]
public sealed class N9b6ExerciseSheetDomainTests
{
    private const string Header = "name,type,equipment,movement,muscles,instructions,clip";

    private static readonly string[] CX10aBothRead = ["goblet.mp4 | vimeo.com/76979871", " | youtu.be/dQw4w9WgXcQ", "plank.mp4 | "];

    private static readonly string[] CX35OtherNamesRead =
    [
        "2 Back squat | سكوات, skwat",
        "3 Front squat | none",
        "4 Goblet squat | none",
        "5 Box squat | Other names hold at most 10 names of 2 to 80 characters, each once.",
        "6 Hack squat | Other names hold at most 10 names of 2 to 80 characters, each once.",
        "8 Zercher squat | Other names hold at most 10 names of 2 to 80 characters, each once.",
        "9 Sissy squat | Other names hold at most 10 names of 2 to 80 characters, each once.",
    ];

    private static readonly string[] CX10aNeitherSaid =
    [
        "2 Hollow hold | ",
        "3 Plank | It names no muscle: the first one named is the main muscle.",
        "4 Side plank | ",
    ];

    [TestMethod]
    public void N9b6TheSheetReadsItsColumnsInAnyOrderAndKeepsQuotedLineBreaks()
    {
        var reading = Read(
            "﻿Clip, MUSCLES ,Name,type,Equipment,movement,instructions,\r\n" +
            "clips/goblet.mp4,Quadriceps; Glutes,Goblet squat,Strength,Kettlebell,Squat,\"Hold the bell high.\r\nSit, then \"\"drive\"\" up.\",\r\n" +
            "\r\n" +
            "clips/dead-bug.webm,Abdominals,  Dead bug  ,Mobility and flexibility,No equipment,Rotation,,\r\n");

        Assert.IsNull(reading.Refusal);
        Assert.HasCount(2, reading.Entries);
        var goblet = reading.Entries[0];
        Assert.AreEqual(2, goblet.Line);
        Assert.IsNull(goblet.Refusal);
        Assert.AreEqual(
            new ExerciseSheetLine(
                "Goblet squat",
                ExerciseClassification.Strength,
                ExerciseEquipment.Kettlebell,
                MovementPattern.Squat,
                goblet.Exercise!.Muscles,
                "Hold the bell high.\nSit, then \"drive\" up.",
                "clips/goblet.mp4"),
            goblet.Exercise);
        CollectionAssert.AreEqual(
            new[]
            {
                new ExerciseMuscleDefinition(MuscleGroup.Quadriceps, MuscleRole.Primary),
                new ExerciseMuscleDefinition(MuscleGroup.Glutes, MuscleRole.Secondary),
            },
            goblet.Exercise.Muscles.ToArray());

        // A quoted line break counts as a line of the file, so the next exercise is named by the line it starts on.
        var deadBug = reading.Entries[1];
        Assert.AreEqual(5, deadBug.Line);
        Assert.AreEqual("Dead bug", deadBug.Exercise!.Name);
        Assert.AreEqual(ExerciseClassification.Mobility, deadBug.Exercise.Type);
        Assert.AreEqual(ExerciseEquipment.None, deadBug.Exercise.Equipment);
        Assert.IsNull(deadBug.Exercise.Instructions, "An empty instructions cell is none.");
    }

    [TestMethod]
    public void N9b6EveryWordIsReadAsTheApiSpellsItOrAsTheScreensSayIt()
    {
        foreach (var (word, type) in new[]
                 {
                     ("Strength", ExerciseClassification.Strength),
                     ("power", ExerciseClassification.Power),
                     ("Mobility", ExerciseClassification.Mobility),
                     ("Mobility and flexibility", ExerciseClassification.Mobility),
                     ("Balance and coordination", ExerciseClassification.Balance),
                     ("WarmUp", ExerciseClassification.WarmUp),
                     ("warm-up", ExerciseClassification.WarmUp),
                     ("Warm up", ExerciseClassification.WarmUp),
                     ("Warm-up and activation", ExerciseClassification.WarmUp),
                     ("OTHER", ExerciseClassification.Other),
                 })
        {
            Assert.IsTrue(ExerciseSheetWords.TryType(word, out var read), word);
            Assert.AreEqual(type, read, word);
        }

        foreach (var (word, equipment) in new[]
                 {
                     ("None", ExerciseEquipment.None),
                     ("No equipment", ExerciseEquipment.None),
                     ("Specialty bar", ExerciseEquipment.SpecialtyBar),
                     ("SPECIALTY_BAR", ExerciseEquipment.SpecialtyBar),
                     ("SpecialtyBar", ExerciseEquipment.SpecialtyBar),
                     ("bodyweight", ExerciseEquipment.Bodyweight),
                 })
        {
            Assert.IsTrue(ExerciseSheetWords.TryEquipment(word, out var read), word);
            Assert.AreEqual(equipment, read, word);
        }

        foreach (var (word, movement) in new[]
                 {
                     ("Horizontal push", MovementPattern.HorizontalPush),
                     ("horizontal-push", MovementPattern.HorizontalPush),
                     ("VerticalPull", MovementPattern.VerticalPull),
                     ("Mobility", MovementPattern.Mobility),
                 })
        {
            Assert.IsTrue(ExerciseSheetWords.TryMovement(word, out var read), word);
            Assert.AreEqual(movement, read, word);
        }

        Assert.IsTrue(ExerciseSheetWords.TryMuscle("Full body", out var fullBody));
        Assert.AreEqual(MuscleGroup.FullBody, fullBody);
        Assert.IsTrue(ExerciseSheetWords.TryMuscle("fullbody", out fullBody));
        Assert.AreEqual(MuscleGroup.FullBody, fullBody);
    }

    [TestMethod]
    public void N9b6ANumberOrAListIsNeverAWord()
    {
        // Enum.TryParse would read "3" as a value and "Squat, Hinge" as Squat | Hinge, which is HorizontalPush.
        foreach (var word in new[] { "3", "0", "99", "Squat, Hinge", "Squat|Hinge", "1, 2", string.Empty, " " })
        {
            Assert.IsFalse(ExerciseSheetWords.TryMovement(word, out _), word);
            Assert.IsFalse(ExerciseSheetWords.TryType(word, out _), word);
            Assert.IsFalse(ExerciseSheetWords.TryEquipment(word, out _), word);
            Assert.IsFalse(ExerciseSheetWords.TryMuscle(word, out _), word);
        }

        var reading = Read($"{Header}\nPush-up,Strength,Bodyweight,3,Chest,,push-up.mp4\n");
        Assert.AreEqual(
            "The movement \"3\" is not one of: Squat, Hinge, Horizontal push, Vertical push, Horizontal pull, Vertical pull, Carry, Rotation, Locomotion, Isolation, Mobility, Other.",
            reading.Entries.Single().Refusal);
    }

    [TestMethod]
    public void N9b6TheFirstMuscleIsTheMainOneAndARepeatIsDropped()
    {
        var reading = Read($"{Header}\nRow,Strength,Cable,Horizontal pull,\"Back, Biceps; back ;; forearms , Biceps\",,row.mp4\n");

        CollectionAssert.AreEqual(
            new[]
            {
                new ExerciseMuscleDefinition(MuscleGroup.Back, MuscleRole.Primary),
                new ExerciseMuscleDefinition(MuscleGroup.Biceps, MuscleRole.Secondary),
                new ExerciseMuscleDefinition(MuscleGroup.Forearms, MuscleRole.Secondary),
            },
            reading.Entries.Single().Exercise!.Muscles.ToArray());
    }

    [TestMethod]
    public void N9b6ARefusedLineSaysWhyAndTheOtherLinesAreStillRead()
    {
        var reading = Read(
            $"{Header}\n" +
            "Back squat,Strength,Barbell,Squat,Quadriceps,,back-squat.mp4\n" +
            ",Strength,Barbell,Squat,Quadriceps,,no-name.mp4\n" +
            "Rope climb,Strenght,Rope,Climb,Lats,,rope.mp4\n" +
            "Hollow hold,Strength,None,Isolation,,,\n" +
            "Short line,Strength,None\n" +
            "Too long,Strength,None,Isolation,Abdominals,,too-long.mp4,surprise\n" +
            "Trailing,Strength,None,Isolation,Abdominals,,trailing.mp4,, \n" +
            "Nul\0name,Strength,None,Isolation,Abdominals,,nul.mp4\n" +
            "  BACK SQUAT ,Power,Barbell,Squat,Quadriceps,,again.mp4\n" +
            "Front squat,Strength,Barbell,Squat,Quadriceps,,front-squat.mp4");

        Assert.IsNull(reading.Refusal);
        var said = reading.Entries.Select(entry => $"{entry.Line} {entry.Name} | {entry.Refusal}").ToArray();
        CollectionAssert.AreEqual(
            new[]
            {
                "2 Back squat | ",
                "3  | It has no name.",
                "4 Rope climb | The type \"Strenght\" is not one of: Strength, Power, Conditioning, Mobility and flexibility, Balance and coordination, Warm-up and activation, Other. " +
                    "The equipment \"Rope\" is not one of: None, Barbell, Dumbbell, Kettlebell, Machine, Cable, Band, Bodyweight, Specialty bar, Other. " +
                    "The movement \"Climb\" is not one of: Squat, Hinge, Horizontal push, Vertical push, Horizontal pull, Vertical pull, Carry, Rotation, Locomotion, Isolation, Mobility, Other. " +
                    "The muscle \"Lats\" is not one of: Chest, Back, Shoulders, Biceps, Triceps, Forearms, Quadriceps, Hamstrings, Glutes, Calves, Abdominals, Adductors, Abductors, Full body, Other.",
                "5 Hollow hold | It names no muscle: the first one named is the main muscle.",
                "6 Short line | It has 3 cells where the first line names 7.",
                "7 Too long | It has 8 cells where the first line names 7.",
                "8 Trailing | ",
                "9 Nulname | It holds a NUL character, which the app cannot store.",
                "10 BACK SQUAT | It names the same exercise as line 2.",
                "11 Front squat | ",
            },
            said);
        Assert.IsNull(reading.Entries[8].Exercise, "A second line for the same exercise is never read as one.");
        Assert.AreEqual("front-squat.mp4", reading.Entries[9].Exercise!.Clip, "The last line needs no line break.");
    }

    [TestMethod]
    public void N9b6TheWholeSheetIsRefusedWhenItsFirstLineCannotBeRead()
    {
        // Since CX10a the first line names the clip, the link or both, so every refusal of it names the columns so; since
        // CX35a it says the other names are optional, and since CX36a1 the way of logging too.
        const string Columns = "name, type, equipment, movement, muscles, instructions, and clip, link or both (other names and logged are optional)";
        foreach (var (text, refusal) in new[]
                 {
                     (string.Empty, $"The sheet is empty. Its first line names the columns: {Columns}."),
                     ("\r\n \r\n", $"The sheet is empty. Its first line names the columns: {Columns}."),
                     ("name,type,equipment,movement,muscles,clip\n", $"The sheet's first line does not name the column instructions. Its columns are {Columns}."),
                     ("name,type\n", $"The sheet's first line does not name the columns equipment, movement, muscles, instructions, clip or link. Its columns are {Columns}."),
                     ("name,type,equipment,movement,muscles,instructions\n", $"The sheet's first line does not name the column clip or link. Its columns are {Columns}."),
                     ($"{Header},tags\n", $"The sheet's first line names a column the loader does not know: \"tags\". Its columns are {Columns}."),
                     ($"{Header},Name\n", "The sheet's first line names the column name twice."),
                     ($"{Header},link,LINK\n", "The sheet's first line names the column link twice."),
                     ("name;type;equipment;movement;muscles;instructions;clip\n", "The sheet's cells are separated by semicolons. Save it as CSV with commas (CSV UTF-8)."),
                     ($"{Header}\nPlank,Strength,None,Isolation,Abdominals,\"Hold it.\nKeep going,plank.mp4\n", "Line 2 opens a quoted cell that never closes, so the sheet cannot be read past it."),
                 })
        {
            var reading = Read(text);
            Assert.AreEqual(refusal, reading.Refusal, text);
            Assert.IsEmpty(reading.Entries, text);
        }
    }

    [TestMethod]
    public void CX10aTheFirstLineNamesTheClipTheLinkOrBoth()
    {
        const string Line = "Goblet squat,Strength,Kettlebell,Squat,Quadriceps,,";

        // The clip alone reads as before CX10a: no link column, and the clip named.
        var clips = Read($"{Header}\n{Line}goblet.mp4\n");
        Assert.IsNull(clips.Refusal);
        Assert.AreEqual(("goblet.mp4", (string?)null), (clips.Entries.Single().Exercise!.Clip, clips.Entries.Single().Exercise!.Link));
        Assert.AreEqual((false, true), (clips.HasLinkColumn, clips.NamesClip));

        // The link alone: kept as the cell's text, which the loader reads; no line names a clip.
        var links = Read($"name,type,equipment,movement,muscles,instructions,LINK\n{Line}\"https://youtu.be/dQw4w9WgXcQ?t=3\"\n");
        Assert.IsNull(links.Refusal);
        Assert.AreEqual(((string?)null, "https://youtu.be/dQw4w9WgXcQ?t=3"), (links.Entries.Single().Exercise!.Clip, links.Entries.Single().Exercise!.Link));
        Assert.AreEqual((true, false), (links.HasLinkColumn, links.NamesClip));

        // Both, in any order: a line may name a clip, a link or both.
        var both = Read(
            "link,name,type,equipment,movement,muscles,instructions,clip\n" +
            $"vimeo.com/76979871,{Line}goblet.mp4\n" +
            "youtu.be/dQw4w9WgXcQ,Dead bug,Mobility,None,Rotation,Abdominals,,\n" +
            ",Plank,Strength,Bodyweight,Isolation,Abdominals,,plank.mp4\n");
        Assert.IsNull(both.Refusal);
        Assert.AreEqual((true, true), (both.HasLinkColumn, both.NamesClip));
        CollectionAssert.AreEqual(
            CX10aBothRead,
            both.Entries.Select(entry => $"{entry.Exercise!.Clip} | {entry.Exercise.Link}").ToArray());

        // An empty clip cell is no clip, so a sheet of links under a clip column needs no uploads either.
        var emptyClips = Read($"{Header},link\n{Line},youtu.be/dQw4w9WgXcQ\n");
        Assert.AreEqual((true, false), (emptyClips.HasLinkColumn, emptyClips.NamesClip));
    }

    [TestMethod]
    public void CX10aALineWithNeitherAClipNorALinkReadsAsAnExerciseWithNoDemo()
    {
        // The owner's answer of 12 December 2026 to CX10a's waiting line: such a line loads now and gets its demo later,
        // so only its words can refuse it.
        var withLinks = Read(
            $"{Header},link\n" +
            "Hollow hold,Strength,None,Isolation,Abdominals,,,\n" +
            "Plank,Strength,None,Isolation,,,, \n" +
            "Side plank,Strength,None,Isolation,Abdominals,,,not a link\n");
        CollectionAssert.AreEqual(
            CX10aNeitherSaid,
            withLinks.Entries.Select(entry => $"{entry.Line} {entry.Name} | {entry.Refusal}").ToArray());
        Assert.AreEqual(((string?)null, (string?)null), (withLinks.Entries[0].Exercise!.Clip, withLinks.Entries[0].Exercise!.Link));
        Assert.AreEqual("not a link", withLinks.Entries[2].Exercise!.Link, "The sheet keeps the text; the loader reads the address.");

        // The same under a sheet of links alone, and under a sheet of clips alone.
        foreach (var text in new[]
                 {
                     "name,type,equipment,movement,muscles,instructions,link\nHollow hold,Strength,None,Isolation,Abdominals,,\n",
                     $"{Header}\nHollow hold,Strength,None,Isolation,Abdominals,,\n",
                 })
        {
            var entry = Read(text).Entries.Single();
            Assert.IsNull(entry.Refusal, text);
            Assert.AreEqual(((string?)null, (string?)null), (entry.Exercise!.Clip, entry.Exercise.Link), text);
        }
    }

    [TestMethod]
    public void CX35AnOtherNamesColumnIsReadWithItsNamesAndASheetWithoutItReadsAsBefore()
    {
        Assert.AreEqual(
            "name, type, equipment, movement, muscles, instructions, and clip, link or both (other names and logged are optional)",
            ExerciseSheet.ColumnList);
        var eleven = string.Join(';', Enumerable.Range(1, 11).Select(number => $"box {number}"));
        var reading = Read(
            "name,type,equipment,movement,muscles,instructions,clip,Other Names\n" +
            "Back squat,Strength,Barbell,Squat,Quadriceps,,, سكوات ; skwat ;\n" +
            "Front squat,Strength,Barbell,Squat,Quadriceps,,,\n" +
            "Goblet squat,Strength,Kettlebell,Squat,Quadriceps,,, ; \n" +
            $"Box squat,Strength,Barbell,Squat,Quadriceps,,,{eleven}\n" +
            "Hack squat,Strength,Machine,Squat,Quadriceps,,,\"hack\nsquat\"\n" +
            "Zercher squat,Strength,Barbell,Squat,Quadriceps,,,ZERCHER SQUAT\n" +
            "Sissy squat,Strength,Bodyweight,Squat,Quadriceps,,,s;sissy\n");

        // Each name trimmed and in order, an empty one dropped; an empty cell, or one of empty names alone, is none (null),
        // which leaves the house's names as they are; names outside the limits refuse their line alone.
        Assert.IsNull(reading.Refusal);
        CollectionAssert.AreEqual(
            CX35OtherNamesRead,
            reading.Entries
                .Select(entry => $"{entry.Line} {entry.Name} | {entry.Refusal ?? (entry.Exercise!.OtherNames is { } names ? string.Join(", ", names) : "none")}")
                .ToArray());

        // A sheet without the column reads as before: no other names on any line.
        var without = Read($"{Header}\nBack squat,Strength,Barbell,Squat,Quadriceps,,back-squat.mp4\n");
        Assert.IsNull(without.Refusal);
        Assert.IsNull(without.Entries.Single().Exercise!.OtherNames);
    }

    [TestMethod]
    public void N9b6ANameIsMatchedAsTheLibraryKeepsItTrimmedInCapitals()
    {
        Assert.AreEqual("BACK SQUAT", ExerciseSheet.NameKey("  back Squat "));
        Assert.AreEqual(ExerciseSheet.NameKey("Back squat"), ExerciseSheet.NameKey("BACK SQUAT"));
        Assert.AreNotEqual(ExerciseSheet.NameKey("Back squat"), ExerciseSheet.NameKey("Back  squat"));
    }

    private static ExerciseSheetReading Read(string text)
    {
        using var reader = new StringReader(text);
        return ExerciseSheet.Read(reader);
    }
}
