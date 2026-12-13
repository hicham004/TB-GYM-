using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.SharedKernel;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX35a, search in plain words (LIB-009, LIB-010): SearchFold 1.0's fixed reference strings,
/// PlainSearchWords 1.0's body words, kind words, fillers and the "ال" rule, and other names on an exercise with their
/// limits and the search key they keep. Every name here is the tests' own.
/// </summary>
[TestClass]
public sealed class CX35PlainSearchDomainTests
{
    private static readonly Guid TenantId = Guid.Parse("c35c35c3-0000-0000-0000-000000000001");

    /// <summary>
    /// SearchFold 1.0's reference strings and their folds. <c>CX35PlainSearchTests</c> runs the migration's SQL fold over
    /// the same strings on PostgreSQL; a change here is a change there.
    /// </summary>
    private static readonly (string Text, string Folded)[] FoldReference =
    [
        ("أرجل", "ارجل"),
        ("ارجل", "ارجل"),
        ("إجرين", "اجرين"),
        ("آلة", "اله"),
        ("ٱلبطن", "البطن"),
        ("ب\u064Eط\u0652ن", "بطن"),
        ("س\u064Fك\u0652و\u064Eات", "سكوات"),
        ("ر\u0651\u064Bج\u0670ل", "رجل"),
        ("معدة", "معده"),
        ("م\u0640\u0640ش\u0640ي", "مشي"),
        ("ى", "ي"),
        ("ی", "ي"),
        ("ک", "ك"),
        ("٣", "3"),
        ("۳", "3"),
        ("٠١٢٣٤٥٦٧٨٩", "0123456789"),
        ("۰۱۲۳۴۵۶۷۸۹", "0123456789"),
        ("Squat", "Squat"),
        ("ra2bé", "ra2bé"),
        ("Élévations latérales", "Élévations latérales"),
        ("Back  squat", "Back squat"),
        ("  Back \t\r\n squat  ", "Back squat"),
        ("سكوات \u064B بالدمبل", "سكوات بالدمبل"),
        ("\u0640\u064B", ""),
        ("", ""),
    ];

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

    private static readonly MuscleGroup[] Abdominals = [MuscleGroup.Abdominals];

    private static readonly ExerciseClassification[] Conditioning = [ExerciseClassification.Conditioning];

    private static readonly string[] TenNames =
        ["سكوات", "skwat", "Squat arrière", "سكوات خلفي", "back squat bar", "ijrein squat", "سقوط", "sq", "Kniebeuge", "深蹲"];

    private static readonly string[] SquatForms = ["السكوات", "سكوات"];

    private static readonly string[] BellyForms = ["البطن", "بطن"];

    private static readonly string[] MarkedSquat = ["س\u064Fك\u0652و\u064Eات"];

    private static readonly string[] Skwat = ["skwat"];

    [TestMethod]
    public void CX35SearchFoldJoinsArabicFormsDropsMarksReadsDigitsAndKeepsCaseAndAccents()
    {
        Assert.AreEqual(("SearchFold", "1.0"), (SearchFold.Key, SearchFold.Version));
        foreach (var (text, folded) in FoldReference)
        {
            Assert.AreEqual(folded, SearchFold.Apply(text), text);
        }

        Assert.AreEqual(SearchFold.Apply("أرجل"), SearchFold.Apply("ارجل"), "Both alef forms fold alike.");
        Assert.AreEqual(string.Empty, SearchFold.Apply(null));
        // A space no keyboard types between words is no white space to the fold: kept as it is.
        Assert.AreEqual("Back\u00A0squat", SearchFold.Apply("Back\u00A0squat"));
        // Comparing lower-cases by the invariant culture, after the fold.
        Assert.AreEqual("back squat", SearchFold.Comparable(" BACK  Squat "));
        Assert.AreEqual("ارجل", SearchFold.Comparable("أرجل"));
    }

    [TestMethod]
    public void CX35BodyWordsInEnglishArabicAndArabiziFindTheMainMusclesTheyName()
    {
        Assert.AreEqual(("PlainSearchWords", "1.0", 8), (PlainSearchWords.Key, PlainSearchWords.Version, PlainSearchWords.MaximumWords));
        foreach (var word in new[] { "legs", "LEGS", "Leg", "thighs", "ارجل", "أرجل", "إجرين", "اجرين", "فخذ", "ijrein", "ijr" })
        {
            CollectionAssert.AreEquivalent(LegMuscles, PlainSearchWords.Read(word).MainMuscles.ToArray(), word);
        }

        foreach (var word in new[] { "belly", "abs", "Core", "بطن", "البطن", "ب\u064Eط\u0652ن", "معدة", "batn", "ba6n", "me3de" })
        {
            CollectionAssert.AreEquivalent(Abdominals, PlainSearchWords.Read(word).MainMuscles.ToArray(), word);
        }

        foreach (var word in new[] { "arms", "arm", "إيدين", "زند", "zned", "znoud" })
        {
            CollectionAssert.AreEquivalent(ArmMuscles, PlainSearchWords.Read(word).MainMuscles.ToArray(), word);
        }

        foreach (var (word, muscle) in new[]
                 {
                     ("back", MuscleGroup.Back), ("ضهر", MuscleGroup.Back), ("zahr", MuscleGroup.Back),
                     ("chest", MuscleGroup.Chest), ("صدر", MuscleGroup.Chest), ("sedr", MuscleGroup.Chest),
                     ("shoulders", MuscleGroup.Shoulders), ("أكتاف", MuscleGroup.Shoulders), ("ktaf", MuscleGroup.Shoulders),
                     ("glutes", MuscleGroup.Glutes), ("أرداف", MuscleGroup.Glutes), ("ardaf", MuscleGroup.Glutes),
                     ("calves", MuscleGroup.Calves), ("سمانة", MuscleGroup.Calves),
                 })
        {
            CollectionAssert.AreEqual(new[] { muscle }, PlainSearchWords.Read(word).MainMuscles.ToArray(), word);
        }

        // "cardio" finds the Conditioning kind and no muscle; words the list does not hold say nothing more.
        foreach (var word in new[] { "cardio", "CARDIO", "كارديو" })
        {
            var cardio = PlainSearchWords.Read(word);
            Assert.AreEqual((false, 0), (cardio.IsFiller, cardio.MainMuscles.Count), word);
            CollectionAssert.AreEqual(Conditioning, cardio.Kinds.ToArray(), word);
        }

        foreach (var word in new[] { "treadmill", "lose", "weight", "squat", "legsx", "" })
        {
            var nothing = PlainSearchWords.Read(word);
            Assert.AreEqual((false, 0, 0), (nothing.IsFiller, nothing.MainMuscles.Count, nothing.Kinds.Count), word);
        }
    }

    [TestMethod]
    public void CX35FillersAreDroppedAndASearchOfFillersAloneIsASearchOfNoWords()
    {
        foreach (var word in new[] { "تمارين", "التمارين", "تمرين", "عضلات", "exercises", "Exercise", "workout", "for", "THE", "my", "tamarin" })
        {
            Assert.IsTrue(PlainSearchWords.Read(word).IsFiller, word);
        }

        Assert.IsEmpty(PlainSearchWords.Terms("exercises for the"));
        Assert.IsEmpty(PlainSearchWords.Terms("  "));
        Assert.IsEmpty(PlainSearchWords.Terms(null));
        // A word the fold empties (the tatweel and a mark alone) is no word.
        Assert.IsEmpty(PlainSearchWords.Terms("\u0640\u064B"));

        var belly = PlainSearchWords.Terms("تمارين البطن").Single();
        CollectionAssert.AreEqual(BellyForms, belly.Forms.ToArray());
        CollectionAssert.AreEqual(Abdominals, belly.MainMuscles.ToArray());

        var legs = PlainSearchWords.Terms("legs for dumbbell");
        Assert.AreEqual("legs | dumbbell", string.Join(" | ", legs.Select(term => term.Forms.Single())));
        CollectionAssert.AreEquivalent(LegMuscles, legs[0].MainMuscles.ToArray());
        Assert.AreEqual((0, 0), (legs[1].MainMuscles.Count, legs[1].Kinds.Count));

        // Up to eight words once the fillers are dropped; the rest are left out.
        var many = PlainSearchWords.Terms("the a b c for d e f g h i j");
        Assert.AreEqual("a b c d e f g h", string.Join(" ", many.Select(term => term.Forms[0])));
    }

    [TestMethod]
    public void CX35AnArabicWordStartingWithTheArticleIsTriedWithAndWithoutIt()
    {
        CollectionAssert.AreEqual(SquatForms, PlainSearchWords.Terms("السكوات").Single().Forms.ToArray());
        CollectionAssert.AreEqual(SquatForms, PlainSearchWords.Terms("ألسكوات").Single().Forms.ToArray(), "Folded first.");
        CollectionAssert.AreEquivalent(Abdominals, PlainSearchWords.Read("البطن").MainMuscles.ToArray());
        // Three letters or fewer, or the article inside a word, is the word alone.
        Assert.AreEqual("الم", PlainSearchWords.Terms("الم").Single().Forms.Single());
        Assert.AreEqual("سالم", PlainSearchWords.Terms("سالم").Single().Forms.Single());
        Assert.AreEqual("Alfa", PlainSearchWords.Terms("Alfa").Single().Forms.Single());
    }

    [TestMethod]
    public void CX35ThePartsAreLegsAndArmsAndTheListIsKeptFolded()
    {
        Assert.AreEqual("Legs, Arms", string.Join(", ", Enum.GetNames<BodyPart>()));
        CollectionAssert.AreEquivalent(new[] { BodyPart.Legs, BodyPart.Arms }, PlainSearchWords.Parts.Keys.ToArray());
        CollectionAssert.AreEquivalent(LegMuscles, PlainSearchWords.Parts[BodyPart.Legs].ToArray());
        CollectionAssert.AreEquivalent(ArmMuscles, PlainSearchWords.Parts[BodyPart.Arms].ToArray());

        Assert.HasCount(76, PlainSearchWords.Words, "61 body words, 2 kind words and 13 fillers in version 1.0.");
        foreach (var word in PlainSearchWords.Words)
        {
            Assert.AreEqual(SearchFold.Comparable(word), word, "Each word is kept folded and lower-cased.");
        }

        CollectionAssert.Contains(PlainSearchWords.Words.ToArray(), "ارجل");
        CollectionAssert.DoesNotContain(PlainSearchWords.Words.ToArray(), "أرجل");
    }

    [TestMethod]
    public void CX35AnExerciseKeepsTenOtherNamesInOrderAndItsSearchKeyFollowsThem()
    {
        var exercise = Exercise.Create(TenantId, Squat("Back Squat"));
        Assert.AreEqual((0, "Back Squat"), (exercise.OtherNames.Length, exercise.SearchNames));

        Assert.IsTrue(exercise.SetOtherNames([.. TenNames.Select(name => $"  {name} ")]));
        CollectionAssert.AreEqual(TenNames, exercise.OtherNames);
        Assert.AreEqual(string.Join("\n", TenNames.Prepend("Back Squat").Select(SearchFold.Apply)), exercise.SearchNames);
        Assert.IsFalse(exercise.SetOtherNames(TenNames), "The same names in the same order change nothing.");

        // Names typed with marks are kept as typed and searched folded.
        exercise.SetOtherNames(["س\u064Fك\u0652و\u064Eات", "Squat arrière"]);
        Assert.AreEqual("Back Squat\nسكوات\nSquat arrière", exercise.SearchNames);

        // A staff edit or a rename keeps the names and refreshes the key.
        exercise.Update(Squat("Barbell back squat"));
        Assert.HasCount(2, exercise.OtherNames);
        Assert.AreEqual("Barbell back squat\nسكوات\nSquat arrière", exercise.SearchNames);

        // A rename alike one of the names drops that name, which the name now says.
        exercise.Update(Squat("SQUAT ARRIÈRE"));
        CollectionAssert.AreEqual(MarkedSquat, exercise.OtherNames);
        Assert.AreEqual("SQUAT ARRIÈRE\nسكوات", exercise.SearchNames);

        // None empties them.
        Assert.IsTrue(exercise.SetOtherNames([]));
        Assert.AreEqual((0, "SQUAT ARRIÈRE"), (exercise.OtherNames.Length, exercise.SearchNames));

        // A name of 80 characters outside the basic plane is 80, though .NET holds it in 160.
        exercise.SetOtherNames([string.Concat(Enumerable.Repeat("💪", 80)), "💪💪"]);
        Assert.HasCount(2, exercise.OtherNames);
    }

    [TestMethod]
    public void CX35OtherNamesPastTheLimitsAreRefusedAndChangeNothing()
    {
        var exercise = Exercise.Create(TenantId, Squat("Back Squat"));
        exercise.SetOtherNames(["skwat"]);
        foreach (var (names, why) in new (string[] Names, string Why)[]
                 {
                     ([.. TenNames, "eleven"], "eleven names"),
                     (["s"], "one character"),
                     (["   "], "nothing once trimmed"),
                     ([new string('s', 81)], "81 characters"),
                     ([string.Concat(Enumerable.Repeat("💪", 81))], "81 characters outside the basic plane"),
                     (["squat\nbar"], "a line break"),
                     (["squat\tbar"], "a tab"),
                     (["squat\u2028bar"], "a line separator"),
                     (["\u202Etauqs"], "a direction override"),
                     (["sq\u2066uat"], "a direction isolate"),
                     (["سكوات", "س\u064Fك\u0652و\u064Eات"], "two alike by the fold"),
                     (["Skwat", "SKWAT"], "two alike but for case"),
                     (["back squat"], "alike the exercise's name"),
                     (["\u0640\u064B"], "a name the fold empties"),
                 })
        {
            var refused = Assert.ThrowsExactly<ArgumentException>(() => exercise.SetOtherNames(names), why);
            Assert.AreEqual("Other names hold at most 10 names of 2 to 80 characters, each once.", refused.PersonMessage(), why);
            CollectionAssert.AreEqual(Skwat, exercise.OtherNames, why);
            Assert.AreEqual("Back Squat\nskwat", exercise.SearchNames, why);
        }

        Assert.ThrowsExactly<ArgumentNullException>(() => exercise.SetOtherNames(null!));
    }

    [TestMethod]
    public void CX35AnExerciseOfOnesOwnKeepsNoOtherNamesAndAnArchivedOneIsNotEdited()
    {
        var own = Exercise.CreateOwn(TenantId, Guid.NewGuid(), "  Sled push ", ExerciseClassification.Conditioning);
        Assert.AreEqual((string.Empty, 0), (own.SearchNames, own.OtherNames.Length));
        Assert.ThrowsExactly<InvalidOperationException>(() => own.SetOtherNames(["push"]));
        own.ChangeOwn("Sled push heavy", ExerciseClassification.Conditioning);
        Assert.AreEqual(string.Empty, own.SearchNames, "The library's search never reads one's own, so it keeps no key.");

        var archived = Exercise.Create(TenantId, Squat("Front Squat"));
        archived.Archive();
        Assert.ThrowsExactly<InvalidOperationException>(() => archived.SetOtherNames(["skwat"]));
        Assert.IsEmpty(archived.OtherNames);
    }

    private static ExerciseDefinition Squat(string name) =>
        new(
            name,
            null,
            ExerciseEquipment.Barbell,
            MovementPattern.Squat,
            ExerciseClassification.Strength,
            [new ExerciseMuscleDefinition(MuscleGroup.Quadriceps, MuscleRole.Primary)],
            [],
            [],
            []);
}
