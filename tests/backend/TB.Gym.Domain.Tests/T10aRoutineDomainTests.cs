using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T10a (TRN-036, decision D9): a routine's name rule, how many routines a trainee keeps by tier
/// (the house's number on Free, 50 under a paid plan, none while the setting is empty), what a routine holds and how it
/// is renamed and replaced, the house's setting, and a workout of one's own taking a routine's name at its start or a
/// name at its finish.
/// </summary>
[TestClass]
public sealed class T10aRoutineDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-00000000010a");
    private static readonly Guid ProfileId = Guid.Parse("20000000-0000-0000-0000-00000000010a");
    private static readonly Guid SquatId = Guid.Parse("30000000-0000-0000-0000-00000000010a");
    private static readonly Guid PressId = Guid.Parse("30000000-0000-0000-0000-00000000020a");
    private static readonly Guid RowId = Guid.Parse("30000000-0000-0000-0000-00000000030a");
    private static readonly DateTimeOffset Now = new(2026, 11, 19, 9, 0, 0, TimeSpan.Zero);

    [TestMethod]
    public void T10aARoutinesNameIsTrimmedFromOneToSixtyCharactersAndComparedWhateverItsCase()
    {
        Assert.AreEqual("Leg day", WorkoutRoutineRule.Name("  Leg day \t"));
        Assert.AreEqual(new string('a', 60), WorkoutRoutineRule.Name(new string('a', 60)));
        Assert.AreEqual(WorkoutRoutineRule.NameKey("leg DAY"), WorkoutRoutineRule.NameKey("  Leg day "));
        Assert.AreNotEqual(WorkoutRoutineRule.NameKey("Leg day"), WorkoutRoutineRule.NameKey("Leg  day"));

        foreach (var empty in new string?[] { null, "", "   ", "\t\n" })
        {
            var refused = Assert.ThrowsExactly<ArgumentException>(() => WorkoutRoutineRule.Name(empty));
            Assert.AreEqual("Give the routine a name.", refused.PersonMessage(), empty ?? "null");
        }

        Assert.AreEqual(
            "A routine's name is at most 60 characters.",
            Assert.ThrowsExactly<ArgumentException>(() => WorkoutRoutineRule.Name(new string('a', 61))).PersonMessage());
    }

    [TestMethod]
    public void T10aAWorkoutsNameAtItsFinishIsOptionalAndAtMostSixtyCharacters()
    {
        Assert.IsNull(WorkoutRoutineRule.WorkoutName(null));
        Assert.IsNull(WorkoutRoutineRule.WorkoutName("   "));
        Assert.AreEqual("Push day", WorkoutRoutineRule.WorkoutName(" Push day "));
        Assert.AreEqual(
            "A workout's name is at most 60 characters.",
            Assert.ThrowsExactly<ArgumentException>(() => WorkoutRoutineRule.WorkoutName(new string('b', 61))).PersonMessage());
    }

    [TestMethod]
    public void T10aTheCapIsTheHousesNumberOnFreeFiftyUnderAPlanAndNoneWhileTheSettingIsEmpty()
    {
        // Empty (or nothing above zero) keeps routines switched off for everyone.
        foreach (var onFree in new[] { true, false })
        {
            Assert.IsNull(WorkoutRoutineRule.Ceiling(null, onFree));
            Assert.IsNull(WorkoutRoutineRule.Ceiling(0, onFree));
        }

        Assert.AreEqual((int?)3, WorkoutRoutineRule.Ceiling(3, onFree: true));
        Assert.AreEqual((int?)50, WorkoutRoutineRule.Ceiling(3, onFree: false));
        Assert.AreEqual((int?)50, WorkoutRoutineRule.Ceiling(50, onFree: true));
        Assert.AreEqual((int?)50, WorkoutRoutineRule.Ceiling(80, onFree: true), "Free never keeps more than a paid plan.");

        // CX21a (the lead's call L259): Free's words end with what a paid plan keeps; the paid sentence is unchanged.
        Assert.AreEqual(
            "Free keeps 3 routines. Remove one to save another. Pro keeps 50.",
            WorkoutRoutineRule.LimitRefusal(3, onFree: true));
        Assert.AreEqual(
            "Free keeps 1 routine. Remove it to save another. Pro keeps 50.",
            WorkoutRoutineRule.LimitRefusal(1, onFree: true));
        Assert.AreEqual("You can keep 50 routines. Remove one to save another.", WorkoutRoutineRule.LimitRefusal(50, onFree: false));
        Assert.AreEqual(
            (50, 40, 20),
            (WorkoutRoutineRule.MaximumPerTrainee, WorkoutRoutineRule.MaximumExercises, WorkoutRoutineRule.MaximumSetsPerExercise));
    }

    [TestMethod]
    public void T10aARoutineHoldsItsExercisesInOrderEachWithOneToTwentySets()
    {
        var routine = WorkoutRoutine.Save(HouseId, ProfileId, " Push day ", [new(SquatId, 3), new(PressId, 1), new(SquatId, 2)]);

        Assert.AreEqual(("Push day", "PUSH DAY", 0), (routine.Name, routine.NormalizedName, routine.MutationSequence));
        Assert.AreEqual(
            "1 30000000-0000-0000-0000-00000000010a 3, 2 30000000-0000-0000-0000-00000000020a 1, 3 30000000-0000-0000-0000-00000000010a 2",
            Steps(routine));
        Assert.IsTrue(routine.Exercises.All(item => item.RoutineId == routine.Id && item.TenantId == HouseId));

        Assert.ThrowsExactly<ArgumentException>(() => WorkoutRoutine.Save(HouseId, ProfileId, "Empty", []));
        Assert.ThrowsExactly<ArgumentException>(() => WorkoutRoutine.Save(HouseId, ProfileId, "Zero", [new(SquatId, 0)]));
        Assert.ThrowsExactly<ArgumentException>(() => WorkoutRoutine.Save(HouseId, ProfileId, "Many", [new(SquatId, 21)]));
        Assert.ThrowsExactly<ArgumentException>(() => WorkoutRoutine.Save(HouseId, ProfileId, "None", [new(Guid.Empty, 1)]));
        Assert.ThrowsExactly<ArgumentException>(() => WorkoutRoutine.Save(HouseId, Guid.Empty, "Nobody", [new(SquatId, 1)]));
        Assert.ThrowsExactly<ArgumentException>(() => WorkoutRoutine.Save(HouseId, ProfileId, " ", [new(SquatId, 1)]));
        Assert.ThrowsExactly<ArgumentException>(
            () => WorkoutRoutine.Save(HouseId, ProfileId, "Too long", [.. Enumerable.Repeat(new WorkoutRoutineStep(SquatId, 1), 41)]));
        Assert.HasCount(
            40,
            WorkoutRoutine.Save(HouseId, ProfileId, "Forty", [.. Enumerable.Repeat(new WorkoutRoutineStep(SquatId, 20), 40)]).Exercises);
    }

    [TestMethod]
    public void T10aARenameOrReplaceThatChangesNothingLeavesTheRoutineAsItWas()
    {
        var routine = WorkoutRoutine.Save(HouseId, ProfileId, "Push day", [new(SquatId, 3), new(PressId, 1)]);

        Assert.IsFalse(routine.Rename(" Push day "));
        var (changed, added, removed) = routine.Replace([new(SquatId, 3), new(PressId, 1)]);
        Assert.AreEqual((false, 0, 0, 0), (changed, added.Count, removed.Count, routine.MutationSequence));

        // A change of case alone is a new name, compared as the same one.
        Assert.IsTrue(routine.Rename("push DAY"));
        Assert.AreEqual(("push DAY", "PUSH DAY", 1), (routine.Name, routine.NormalizedName, routine.MutationSequence));
        Assert.ThrowsExactly<ArgumentException>(() => routine.Rename(""));
        Assert.AreEqual(("push DAY", 1), (routine.Name, routine.MutationSequence));
    }

    [TestMethod]
    public void T10aAReplaceKeepsEachPlaceGivesBackThoseAfterTheNewLastAndAddsNewOnes()
    {
        var routine = WorkoutRoutine.Save(HouseId, ProfileId, "Pull day", [new(SquatId, 3), new(PressId, 1), new(RowId, 2)]);
        var first = routine.Exercises.Single(item => item.Position == 1);
        var third = routine.Exercises.Single(item => item.Position == 3);

        var (changed, added, removed) = routine.Replace([new(RowId, 4), new(PressId, 1)]);

        Assert.IsTrue(changed);
        Assert.HasCount(0, added);
        Assert.AreSame(third, removed.Single());
        Assert.AreEqual("1 30000000-0000-0000-0000-00000000030a 4, 2 30000000-0000-0000-0000-00000000020a 1", Steps(routine));
        Assert.AreSame(first, routine.Exercises.Single(item => item.Position == 1), "The first place keeps its row.");
        Assert.AreEqual(1, routine.MutationSequence);

        (changed, added, removed) = routine.Replace([new(RowId, 4), new(PressId, 1), new(SquatId, 5), new(SquatId, 1)]);
        Assert.AreEqual((true, 2, 0, 2), (changed, added.Count, removed.Count, routine.MutationSequence));
        Assert.AreEqual(
            "1 30000000-0000-0000-0000-00000000030a 4, 2 30000000-0000-0000-0000-00000000020a 1, " +
            "3 30000000-0000-0000-0000-00000000010a 5, 4 30000000-0000-0000-0000-00000000010a 1",
            Steps(routine));
        Assert.IsTrue(added.All(item => item.RoutineId == routine.Id && item.Position > 2));

        // Nothing at all is refused, and the routine stays as it was.
        Assert.ThrowsExactly<ArgumentException>(() => routine.Replace([]));
        Assert.AreEqual(2, routine.MutationSequence);
        Assert.HasCount(4, routine.Exercises);
    }

    [TestMethod]
    public void T10aAWorkoutStartedFromARoutineTakesItsNameAndKeepsItsId()
    {
        var routine = WorkoutRoutine.Save(HouseId, ProfileId, "Push day", [new(SquatId, 3)]);
        var fromRoutine = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now, routine.Name, routine.Id);
        var plain = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);

        Assert.AreEqual(
            ("Push day", (Guid?)routine.Id, "Push day", OwnWorkoutRule.Name),
            (fromRoutine.OwnName, fromRoutine.SourceRoutineId, fromRoutine.DisplayName, fromRoutine.SessionNameSnapshot));
        Assert.AreEqual(((string?)null, (Guid?)null, "Workout"), (plain.OwnName, plain.SourceRoutineId, plain.DisplayName));
        Assert.ThrowsExactly<ArgumentException>(
            () => WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now, "Push day", Guid.Empty));
    }

    [TestMethod]
    public void T10aAWorkoutOfOnesOwnTakesANameAsItIsFinishedAndAProgramsWorkoutTakesNone()
    {
        var named = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now, "Push day", Guid.NewGuid());
        named.Complete(Now.AddMinutes(30), "  Heavy push ");
        Assert.AreEqual(("Heavy push", WorkoutExecutionStatus.Completed), (named.DisplayName, named.Status));

        // Nothing typed keeps the name it has.
        var kept = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now, "Push day", Guid.NewGuid());
        kept.Complete(Now.AddMinutes(30), "   ");
        Assert.AreEqual("Push day", kept.DisplayName);

        // Too long: refused before anything changes.
        var tooLong = WorkoutExecution.StartOwn(HouseId, ProfileId, "Asia/Beirut", Now);
        var sequence = tooLong.MutationSequence;
        Assert.ThrowsExactly<ArgumentException>(() => tooLong.Complete(Now.AddMinutes(30), new string('c', 61)));
        Assert.AreEqual(
            (WorkoutExecutionStatus.InProgress, (string?)null, sequence),
            (tooLong.Status, tooLong.OwnName, tooLong.MutationSequence));

        var program = N9b2OwnWorkoutDomainTests.StartProgram();
        var refused = Assert.ThrowsExactly<OwnWorkoutConflictException>(() => program.Complete(Now.AddMinutes(30), "Leg day"));
        Assert.AreEqual(
            (OwnWorkoutConflictException.NotOwnCode, "Only a workout of your own takes a name. A program's workout keeps its session's name."),
            (refused.Code, refused.Message));
        Assert.AreEqual((WorkoutExecutionStatus.InProgress, (string?)null), (program.Status, program.OwnName));
        program.Complete(Now.AddMinutes(30), " ");
        Assert.AreEqual(("Lower A", WorkoutExecutionStatus.Completed), (program.DisplayName, program.Status));
    }

    [TestMethod]
    public void T10aTheHousesRoutinesSettingIsAWholeNumberFromOneToFiftyAndEmptyKeepsThemOff()
    {
        const string Sentence =
            "Enter a whole number of routines from 1 to 50, or leave it empty. Empty keeps routines switched off.";
        Assert.AreEqual((50, Sentence), (HouseSettingRule.MaximumRoutines, HouseSettingRule.RoutinesOnFreeRefusal));
        Assert.AreEqual(
            (int?)HouseSettingRule.MaximumRoutines,
            WorkoutRoutineRule.Ceiling(1, onFree: false),
            "The setting's top and a paid plan's ceiling are one figure, held by two modules.");
        Assert.AreEqual("1", HouseSettingRule.Normalize(HouseSetting.RoutinesOnFree, "1").Value);
        Assert.AreEqual("3", HouseSettingRule.Normalize(HouseSetting.RoutinesOnFree, " 003 ").Value);
        Assert.AreEqual("50", HouseSettingRule.Normalize(HouseSetting.RoutinesOnFree, "50").Value);
        Assert.AreEqual(HouseSettingValue.Empty, HouseSettingRule.Normalize(HouseSetting.RoutinesOnFree, "  "));

        foreach (var refused in new[] { "0", "51", "-1", "2.5", "three", "+3", "999999999" })
        {
            var value = HouseSettingRule.Normalize(HouseSetting.RoutinesOnFree, refused);
            Assert.AreEqual((false, (string?)null, (string?)Sentence), (value.IsValid, value.Value, value.Error), refused);
        }

        Assert.AreEqual(
            (int?)3,
            HouseSettings.From([KeyValuePair.Create(HouseSetting.RoutinesOnFree, (string?)"3")]).RoutinesOnFree);
        Assert.IsNull(HouseSettings.Empty.RoutinesOnFree);
    }

    private static string Steps(WorkoutRoutine routine) => string.Join(
        ", ",
        routine.Exercises.OrderBy(item => item.Position).Select(item => $"{item.Position} {item.ExerciseId} {item.SetCount}"));
}
