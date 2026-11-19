using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Tenancy;
using TB.Gym.SharedKernel;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's T11a (LIB-008, decision D4): an exercise of one's own is a name of 2 to 80 characters and one
/// of the library's types, owned by a client; its name rule and key, how it is changed, that the library's edit never
/// reaches it, the cap's words and the house's setting.
/// </summary>
[TestClass]
public sealed class T11aOwnExerciseDomainTests
{
    private static readonly Guid HouseId = Guid.Parse("10000000-0000-0000-0000-00000000011a");
    private static readonly Guid ProfileId = Guid.Parse("20000000-0000-0000-0000-00000000011a");

    [TestMethod]
    public void T11aANameIsTrimmedFromTwoToEightyCharactersAndKeyedWhateverItsCase()
    {
        Assert.AreEqual("Zercher carry", OwnExerciseRule.Name("  Zercher carry \t"));
        Assert.AreEqual("Ab", OwnExerciseRule.Name("Ab"));
        Assert.AreEqual(new string('a', 80), OwnExerciseRule.Name(new string('a', 80)));
        Assert.AreEqual(OwnExerciseRule.NameKey("zercher CARRY"), OwnExerciseRule.NameKey(" Zercher carry "));
        Assert.AreNotEqual(OwnExerciseRule.NameKey("Zercher carry"), OwnExerciseRule.NameKey("Zercher  carry"));

        // Counted as the database counts it: an emoji is one character, though .NET holds it in two.
        const string Flexed = "💪";
        Assert.AreEqual(Flexed + Flexed, OwnExerciseRule.Name(Flexed + Flexed));
        Assert.AreEqual(80, OwnExerciseRule.Name(string.Concat(Enumerable.Repeat(Flexed, 80))).EnumerateRunes().Count());

        foreach (var refused in new string?[] { null, "", "   ", "a", " b ", new string('a', 81), Flexed, string.Concat(Enumerable.Repeat(Flexed, 81)) })
        {
            var exception = Assert.ThrowsExactly<ArgumentException>(() => OwnExerciseRule.Name(refused));
            Assert.AreEqual("Give the exercise a name of 2 to 80 characters.", exception.PersonMessage(), refused ?? "null");
        }
    }

    [TestMethod]
    public void T11aATypeIsOneOfTheLibrarysSeven()
    {
        foreach (var type in Enum.GetValues<ExerciseClassification>())
        {
            Assert.AreEqual(type, OwnExerciseRule.Type(type));
        }

        foreach (var refused in new ExerciseClassification?[] { null, 0, (ExerciseClassification)8 })
        {
            var exception = Assert.ThrowsExactly<ArgumentException>(() => OwnExerciseRule.Type(refused));
            Assert.AreEqual("Choose the exercise's type.", exception.PersonMessage(), $"{refused}");
        }
    }

    [TestMethod]
    public void T11aAnExerciseOfOnesOwnIsANameAndATypeAloneWithItsOwner()
    {
        var exercise = Exercise.CreateOwn(HouseId, ProfileId, "  Zercher carry ", ExerciseClassification.Conditioning);

        Assert.AreEqual(
            (HouseId, (Guid?)ProfileId, true, "Zercher carry", "ZERCHER CARRY", ExerciseClassification.Conditioning),
            (exercise.TenantId, exercise.OwnerClientProfileId, exercise.IsOwn, exercise.Name, exercise.NormalizedName,
                exercise.Classification));
        Assert.AreEqual(
            (ExerciseEquipment.Other, MovementPattern.Other, (string?)null, (string?)null, false),
            (exercise.Equipment, exercise.MovementPattern, exercise.TypeName, exercise.Instructions, exercise.IsArchived));
        Assert.IsEmpty(exercise.Muscles);
        Assert.IsEmpty(exercise.Tags);
        Assert.IsEmpty(exercise.Alternatives);
        Assert.IsEmpty(exercise.Media);

        Assert.ThrowsExactly<ArgumentException>(() =>
            Exercise.CreateOwn(HouseId, Guid.Empty, "Zercher carry", ExerciseClassification.Strength));
        Assert.ThrowsExactly<ArgumentException>(() =>
            Exercise.CreateOwn(Guid.Empty, ProfileId, "Zercher carry", ExerciseClassification.Strength));
        Assert.ThrowsExactly<ArgumentException>(() =>
            Exercise.CreateOwn(HouseId, ProfileId, "Z", ExerciseClassification.Strength));
        Assert.ThrowsExactly<ArgumentException>(() =>
            Exercise.CreateOwn(HouseId, ProfileId, "Zercher carry", (ExerciseClassification)99));
    }

    [TestMethod]
    public void T11aChangingOneSaysWhetherAnythingChangedAndTheLibrarysEditNeverReachesIt()
    {
        var exercise = Exercise.CreateOwn(HouseId, ProfileId, "Zercher carry", ExerciseClassification.Strength);

        Assert.IsFalse(exercise.ChangeOwn(" Zercher carry ", ExerciseClassification.Strength));
        Assert.IsTrue(exercise.ChangeOwn("zercher Carry", ExerciseClassification.Strength), "A change of case is a change.");
        Assert.AreEqual(("zercher Carry", "ZERCHER CARRY"), (exercise.Name, exercise.NormalizedName));
        Assert.IsTrue(exercise.ChangeOwn("zercher Carry", ExerciseClassification.Conditioning));
        Assert.AreEqual(ExerciseClassification.Conditioning, exercise.Classification);

        Assert.ThrowsExactly<ArgumentException>(() => exercise.ChangeOwn(" ", ExerciseClassification.Strength));
        Assert.AreEqual("zercher Carry", exercise.Name, "A refused change leaves the exercise as it was.");

        var libraryEdit = Assert.ThrowsExactly<InvalidOperationException>(() => exercise.Update(new ExerciseDefinition(
            "Zercher carry",
            null,
            ExerciseEquipment.Barbell,
            MovementPattern.Carry,
            ExerciseClassification.Strength,
            [new ExerciseMuscleDefinition(MuscleGroup.FullBody, MuscleRole.Primary)],
            ["grip"],
            [],
            [])));
        Assert.AreEqual("An exercise of one's own is not edited as the library's.", libraryEdit.Message);

        exercise.Archive();
        Assert.ThrowsExactly<InvalidOperationException>(() =>
            exercise.ChangeOwn("Zercher carry", ExerciseClassification.Strength));

        var library = Exercise.Create(HouseId, new ExerciseDefinition(
            "Back Squat",
            null,
            ExerciseEquipment.Barbell,
            MovementPattern.Squat,
            ExerciseClassification.Strength,
            [new ExerciseMuscleDefinition(MuscleGroup.Quadriceps, MuscleRole.Primary)],
            [],
            [],
            []));
        Assert.AreEqual(((Guid?)null, false), (library.OwnerClientProfileId, library.IsOwn));
        Assert.ThrowsExactly<InvalidOperationException>(() =>
            library.ChangeOwn("Back Squat", ExerciseClassification.Strength));
    }

    [TestMethod]
    public void T11aTheCapsWordsSayTheHousesNumber()
    {
        Assert.AreEqual(
            "You can keep 7 exercises of your own. Remove one to add another.",
            OwnExerciseRule.LimitRefusal(7));
        Assert.AreEqual(
            "You can keep 1 exercise of your own. Remove it to add another.",
            OwnExerciseRule.LimitRefusal(1));
        Assert.AreEqual(
            ("own_exercise_limit", "own_exercise_name_taken", "own_exercise_type_locked"),
            (OwnExerciseRule.LimitCode, OwnExerciseRule.NameTakenCode, OwnExerciseRule.TypeLockedCode));
    }

    [TestMethod]
    public void T11aTheHousesSettingIsAWholeNumberFromOneToFiftyAndEmptyKeepsThemOff()
    {
        const string Sentence =
            "Enter a whole number of exercises from 1 to 50, or leave it empty. Empty keeps exercises of one's own switched off.";
        Assert.AreEqual(
            (50, Sentence),
            (HouseSettingRule.MaximumOwnExercises, HouseSettingRule.OwnExercisesPerTraineeRefusal));
        Assert.AreEqual(
            HouseSettingRule.MaximumOwnExercises,
            Figure(OwnExerciseRule.MaximumPerTrainee),
            "The setting's top is one figure, held by two modules.");
        Assert.AreEqual("1", HouseSettingRule.Normalize(HouseSetting.OwnExercisesPerTrainee, "1").Value);
        Assert.AreEqual("7", HouseSettingRule.Normalize(HouseSetting.OwnExercisesPerTrainee, " 007 ").Value);
        Assert.AreEqual("50", HouseSettingRule.Normalize(HouseSetting.OwnExercisesPerTrainee, "50").Value);
        Assert.AreEqual(HouseSettingValue.Empty, HouseSettingRule.Normalize(HouseSetting.OwnExercisesPerTrainee, " "));

        foreach (var refused in new[] { "0", "51", "-1", "2.5", "seven", "+7" })
        {
            var value = HouseSettingRule.Normalize(HouseSetting.OwnExercisesPerTrainee, refused);
            Assert.AreEqual((false, (string?)null, (string?)Sentence), (value.IsValid, value.Value, value.Error), refused);
        }

        Assert.AreEqual(
            (int?)7,
            HouseSettings.From([KeyValuePair.Create(HouseSetting.OwnExercisesPerTrainee, (string?)"7")])
                .OwnExercisesPerTrainee);
        Assert.IsNull(HouseSettings.Empty.OwnExercisesPerTrainee);
    }

    private static int Figure(int value) => value;
}
