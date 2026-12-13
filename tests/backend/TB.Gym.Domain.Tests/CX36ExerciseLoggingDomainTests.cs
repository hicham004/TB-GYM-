using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.SharedKernel;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX36a1 (TRN-054): how a set of an exercise is logged, reps and a weight, the seconds of a hold or
/// the minutes of cardio, as a fact of the exercise. The library's definition sets it, an update with none keeps it, an
/// exercise of one's own takes one, and the house library's sheet reads it from its optional <c>logged</c> column. Every
/// name here is the tests' own.
/// </summary>
[TestClass]
public sealed class CX36ExerciseLoggingDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-0000000c36a1");
    private static readonly Guid ProfileId = Guid.Parse("20000000-0000-0000-0000-0000000c36a1");

    private static readonly string[] CX36Ways = ["Reps 1", "Seconds 2", "Minutes 3"];

    private static readonly string[] CX36SheetRead =
    [
        "2 Plank | Seconds",
        "3 Treadmill walk | Minutes",
        "4 Hollow hold | Seconds",
        "5 Back squat | Reps",
        "6 Cycling | Minutes",
        "7 Goblet squat | none",
        "8 Bike sprint | The logged \"walk\" is not one of: reps, seconds, minutes.",
        "9 Wall sit | The logged \"2\" is not one of: reps, seconds, minutes.",
        "10 Dead hang | The logged \"seconds;minutes\" is not one of: reps, seconds, minutes.",
    ];

    [TestMethod]
    public void CX36ANewExerciseIsLoggedInRepsAndADefinitionSetsSecondsOrMinutes()
    {
        Assert.AreEqual(ExerciseLogging.Reps, Exercise.Create(HouseId, Definition("Back squat")).Logging);
        Assert.AreEqual(ExerciseLogging.Reps, Exercise.Create(HouseId, Definition("Front squat", ExerciseLogging.Reps)).Logging);
        Assert.AreEqual(ExerciseLogging.Seconds, Exercise.Create(HouseId, Definition("Plank", ExerciseLogging.Seconds)).Logging);
        Assert.AreEqual(ExerciseLogging.Minutes, Exercise.Create(HouseId, Definition("Treadmill walk", ExerciseLogging.Minutes)).Logging);

        // The numbers are the wire's and the column's order; the column holds the name.
        CollectionAssert.AreEqual(
            CX36Ways,
            Enum.GetValues<ExerciseLogging>().Select(way => $"{way} {(int)way}").ToArray());
    }

    [TestMethod]
    public void CX36AnUpdateWithNoWayKeepsTheWayAndAnotherWayReplacesIt()
    {
        var plank = Exercise.Create(HouseId, Definition("Plank", ExerciseLogging.Seconds));

        plank.Update(Definition("Plank", instructions: "Brace and breathe."));
        Assert.AreEqual((ExerciseLogging.Seconds, "Brace and breathe."), (plank.Logging, plank.Instructions));

        plank.Update(Definition("Plank", ExerciseLogging.Minutes));
        Assert.AreEqual(ExerciseLogging.Minutes, plank.Logging);
        plank.Update(Definition("Plank", ExerciseLogging.Reps));
        Assert.AreEqual(ExerciseLogging.Reps, plank.Logging);
    }

    [TestMethod]
    public void CX36AWayOutsideTheThreeIsRefusedWithItsWords()
    {
        foreach (var refused in new ExerciseLogging?[] { 0, (ExerciseLogging)4 })
        {
            var created = Assert.ThrowsExactly<ArgumentException>(() => Exercise.Create(HouseId, Definition("Plank", refused)));
            Assert.AreEqual("Choose how the exercise is logged: reps, seconds or minutes.", created.PersonMessage(), $"{refused}");
            var own = Assert.ThrowsExactly<ArgumentException>(() =>
                Exercise.CreateOwn(HouseId, ProfileId, "Sled push", ExerciseClassification.Strength, refused));
            Assert.AreEqual(created.PersonMessage(), own.PersonMessage(), $"{refused}");
        }

        Assert.ThrowsExactly<ArgumentException>(() => ExerciseLoggingRule.Logging(null));
        foreach (var way in Enum.GetValues<ExerciseLogging>())
        {
            Assert.AreEqual(way, ExerciseLoggingRule.Logging(way));
        }
    }

    [TestMethod]
    public void CX36OnlyRepsOrNoneIsTakenOutsideTheHouse()
    {
        Assert.IsTrue(ExerciseLoggingRule.AnySpaceTakes(null));
        Assert.IsTrue(ExerciseLoggingRule.AnySpaceTakes(ExerciseLogging.Reps));
        Assert.IsFalse(ExerciseLoggingRule.AnySpaceTakes(ExerciseLogging.Seconds));
        Assert.IsFalse(ExerciseLoggingRule.AnySpaceTakes(ExerciseLogging.Minutes));
        Assert.AreEqual(
            ("logging", "Only TB Gym’s own exercise library logs holds and cardio."),
            (ExerciseLoggingRule.Field, ExerciseLoggingRule.HouseOnlyMessage));
    }

    [TestMethod]
    public void CX36AnExerciseOfOnesOwnIsCreatedWithEachWayAndChangesItsWay()
    {
        Assert.AreEqual(
            ExerciseLogging.Reps,
            Exercise.CreateOwn(HouseId, ProfileId, "Sled push", ExerciseClassification.Strength).Logging);
        foreach (var way in Enum.GetValues<ExerciseLogging>())
        {
            Assert.AreEqual(way, Exercise.CreateOwn(HouseId, ProfileId, "Incline walk", ExerciseClassification.Conditioning, way).Logging);
        }

        var walk = Exercise.CreateOwn(HouseId, ProfileId, "Incline walk", ExerciseClassification.Conditioning);

        // Another way changes it; the same way, or none, with the same name and type changes nothing.
        Assert.IsTrue(walk.ChangeOwn("Incline walk", ExerciseClassification.Conditioning, ExerciseLogging.Minutes));
        Assert.AreEqual(ExerciseLogging.Minutes, walk.Logging);
        Assert.IsFalse(walk.ChangeOwn("Incline walk", ExerciseClassification.Conditioning, ExerciseLogging.Minutes));
        Assert.IsFalse(walk.ChangeOwn("Incline walk", ExerciseClassification.Conditioning));
        Assert.AreEqual(ExerciseLogging.Minutes, walk.Logging);

        // A name, a type and a way in one change; a rename alone keeps the way.
        Assert.IsTrue(walk.ChangeOwn("Wall sit", ExerciseClassification.Strength, ExerciseLogging.Seconds));
        Assert.AreEqual(("Wall sit", ExerciseClassification.Strength, ExerciseLogging.Seconds), (walk.Name, walk.Classification, walk.Logging));
        Assert.IsTrue(walk.ChangeOwn("Weighted wall sit", ExerciseClassification.Strength));
        Assert.AreEqual(ExerciseLogging.Seconds, walk.Logging);

        // Its equipment and pattern stay Other whatever its way: the way is the one fact it gains.
        Assert.AreEqual((ExerciseEquipment.Other, MovementPattern.Other), (walk.Equipment, walk.MovementPattern));
        Assert.AreEqual(
            ("own_exercise_logging_locked", "Sets are logged on this exercise, so how it’s logged stays as it is."),
            (OwnExerciseRule.LoggingLockedCode, OwnExerciseRule.LoggingLockedMessage));
    }

    [TestMethod]
    public void CX36TheSheetReadsLoggedInAnyCaseAndRefusesAWrongWordOnItsLineAlone()
    {
        var reading = Read(
            "name,type,equipment,movement,muscles,instructions,clip,Logged\n" +
            "Plank,Strength,Bodyweight,Other,Abdominals,,,SECONDS\n" +
            "Treadmill walk,Conditioning,Machine,Locomotion,Full body,,, minutes \n" +
            "Hollow hold,Strength,None,Other,Abdominals,,,sec-onds\n" +
            "Back squat,Strength,Barbell,Squat,Quadriceps,,,Re ps\n" +
            "Cycling,Conditioning,Machine,Locomotion,Quadriceps,,,min_utes\n" +
            "Goblet squat,Strength,Kettlebell,Squat,Quadriceps,,,\n" +
            "Bike sprint,Conditioning,Machine,Locomotion,Quadriceps,,,walk\n" +
            "Wall sit,Strength,None,Other,Quadriceps,,,2\n" +
            "Dead hang,Strength,None,Other,Back,,,seconds;minutes\n");

        Assert.IsNull(reading.Refusal);
        CollectionAssert.AreEqual(
            CX36SheetRead,
            reading.Entries.Select(entry => $"{entry.Line} {entry.Name} | {entry.Refusal ?? entry.Exercise!.Logging?.ToString() ?? "none"}").ToArray());

        // A sheet without the column reads as before: no line says how it is logged.
        var without = Read(
            "name,type,equipment,movement,muscles,instructions,clip\n" +
            "Plank,Strength,Bodyweight,Other,Abdominals,,\n");
        Assert.IsNull(without.Refusal);
        Assert.IsNull(without.Entries.Single().Exercise!.Logging);
        Assert.AreEqual("reps, seconds, minutes", ExerciseSheetWords.LoggingList);
        CollectionAssert.Contains(ExerciseSheet.Columns.ToArray(), "logged");
    }

    private static ExerciseDefinition Definition(string name, ExerciseLogging? logging = null, string? instructions = null) =>
        new(
            name,
            instructions,
            ExerciseEquipment.Bodyweight,
            MovementPattern.Other,
            ExerciseClassification.Strength,
            [new ExerciseMuscleDefinition(MuscleGroup.Abdominals, MuscleRole.Primary)],
            [],
            [],
            [],
            Logging: logging);

    private static ExerciseSheetReading Read(string text)
    {
        using var reader = new StringReader(text);
        return ExerciseSheet.Read(reader);
    }
}
