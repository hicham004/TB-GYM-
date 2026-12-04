using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX11a1, following TB Gym's starter (TRN-038): a follow's first day falls from the house's today
/// to six days on; a stop ends it once, with its reason beside its end; and the words a refusal uses. CX11a2's coach's
/// workouts: <see cref="SessionGuide"/> v1's fixed reference cases, and a workout started from a house session, its name,
/// its moves and their sets. CX11a3's days: a house week named by its first day, a pause this week or one of the next
/// three, a session moved from today to six days on, the first day moved in its window, each change moving the follow's
/// version, and an ended follow's days kept as they were. Every id and day is the tests' own.
/// </summary>
[TestClass]
public sealed class CX11CoachWorkoutDomainTests
{
    private static readonly Guid Tenant = Guid.Parse("0193a000-0000-7000-8000-000000000001");
    private static readonly Guid Profile = Guid.Parse("0193a000-0000-7000-8000-000000000002");
    private static readonly Guid Listing = Guid.Parse("0193a000-0000-7000-8000-000000000003");
    private static readonly Guid Template = Guid.Parse("0193a000-0000-7000-8000-000000000004");
    private static readonly Guid Version = Guid.Parse("0193a000-0000-7000-8000-000000000005");
    private static readonly Guid Key = Guid.Parse("0193a000-0000-7000-8000-000000000006");
    private static readonly Guid HouseSession = Guid.Parse("0193a000-0000-7000-8000-000000000007");
    private static readonly DateOnly Today = new(2026, 12, 4);

    [TestMethod]
    public void CX11aAFollowStartsFromTodayToSixDaysOn()
    {
        foreach (var days in new[] { 0, 1, 5, 6 })
        {
            var follow = Follow(Today.AddDays(days));
            Assert.AreEqual(
                (Today.AddDays(days), true, (DateTimeOffset?)null, (StarterFollowEndReason?)null, 0),
                (follow.StartsOn, follow.IsLive, follow.EndedAtUtc, follow.EndReason, follow.MutationSequence),
                $"{days} days on");
            Assert.IsTrue(StarterFollowRule.InWindow(Today.AddDays(days), Today));
        }

        // Seven days on and yesterday are refused, in the words the route answers with.
        foreach (var day in new[] { Today.AddDays(7), Today.AddDays(-1), DateOnly.MinValue })
        {
            Assert.IsFalse(StarterFollowRule.InWindow(day, Today), $"{day}");
            var refused = Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => Follow(day));
            StringAssert.StartsWith(refused.Message, "Pick a day from today to Thu 10 Dec 2026.");
        }

        Assert.AreEqual(Today.AddDays(6), StarterFollowRule.LastStartDay(Today));
        Assert.AreEqual("Pick a day from today to Thu 10 Dec 2026.", StarterFollowRule.DayRefusal(Today));
    }

    [TestMethod]
    public void CX11aAFollowNamesItsTraineeListingProgramVersionAndKey()
    {
        foreach (var (profile, listing, template, version, key) in new[]
        {
            (Guid.Empty, Listing, Template, Version, Key),
            (Profile, Guid.Empty, Template, Version, Key),
            (Profile, Listing, Guid.Empty, Version, Key),
            (Profile, Listing, Template, Guid.Empty, Key),
            (Profile, Listing, Template, Version, Guid.Empty),
        })
        {
            Assert.ThrowsExactly<ArgumentException>(
                () => StarterFollow.Follow(Tenant, profile, listing, template, version, Today, Today, key));
        }

        Assert.ThrowsExactly<ArgumentException>(
            () => StarterFollow.Follow(Guid.Empty, Profile, Listing, Template, Version, Today, Today, Key));
        var follow = Follow(Today);
        Assert.AreEqual(
            (Tenant, Profile, Listing, Template, Version, Key),
            (follow.TenantId, follow.ClientProfileId, follow.ListingId, follow.TemplateId, follow.TemplateVersionId, follow.IdempotencyKey));
    }

    [TestMethod]
    public void CX11aAStopEndsAFollowOnceWithItsReasonBesideItsEnd()
    {
        var follow = Follow(Today.AddDays(2));
        var stoppedAt = new DateTimeOffset(2026, 12, 4, 10, 30, 0, TimeSpan.Zero);
        Assert.IsTrue(follow.Stop(stoppedAt));
        Assert.AreEqual(
            (false, (DateTimeOffset?)stoppedAt, (StarterFollowEndReason?)StarterFollowEndReason.Stopped, 1),
            (follow.IsLive, follow.EndedAtUtc, follow.EndReason, follow.MutationSequence));

        // Stopped twice: nothing changes, the first end and its reason stand, and following again ends nothing more.
        Assert.IsFalse(follow.Stop(stoppedAt.AddMinutes(5)));
        Assert.IsFalse(follow.EndFollowedAgain(stoppedAt.AddMinutes(6)));
        Assert.AreEqual(
            ((DateTimeOffset?)stoppedAt, (StarterFollowEndReason?)StarterFollowEndReason.Stopped, 1),
            (follow.EndedAtUtc, follow.EndReason, follow.MutationSequence));

        // Ended by a new follow (CX11a2's): its own reason, beside its own end.
        var again = Follow(Today);
        Assert.IsTrue(again.EndFollowedAgain(stoppedAt));
        Assert.AreEqual(
            ((DateTimeOffset?)stoppedAt, (StarterFollowEndReason?)StarterFollowEndReason.FollowedAgain),
            (again.EndedAtUtc, again.EndReason));
        Assert.IsFalse(again.Stop(stoppedAt.AddMinutes(1)));
        Assert.AreEqual(StarterFollowEndReason.FollowedAgain, again.EndReason);
    }

    [TestMethod]
    public void CX11aTheRefusalsSayWhatToDoInPlainWords()
    {
        Assert.AreEqual(
            ("house_program_starter", "TB Gym's starter is free: start it from its card, no plan needed."),
            (StarterFollowRule.StarterCode, StarterFollowRule.StarterMessage));
        Assert.AreEqual(
            ("starter_not_offered", "TB Gym's starter isn't offered now. Pick a program from the list."),
            (StarterFollowRule.NotOfferedCode, StarterFollowRule.NotOfferedMessage));
        Assert.AreEqual(
            ("starter_followed", "You've started Full Body Starter already. Carry on with it, or stop it to start again from week 1."),
            (StarterFollowRule.FollowedCode, StarterFollowRule.FollowedMessage("Full Body Starter")));
    }

    // ---------- CX11a2: SessionGuide v1 ----------

    private static readonly Guid Squat = Guid.Parse("0193a000-0000-7000-8000-000000000011");
    private static readonly Guid Row = Guid.Parse("0193a000-0000-7000-8000-000000000012");
    private static readonly Guid Press = Guid.Parse("0193a000-0000-7000-8000-000000000013");
    private static readonly DateTimeOffset Now = new(2026, 12, 4, 10, 0, 0, TimeSpan.Zero);

    [TestMethod]
    public void CX11a2TheGuideGivesATypedWeightAloneOfEveryWeightChoice()
    {
        // One set of each weight choice: only a weight the coach typed shows, with its unit.
        var guide = SessionGuide.Of(Exercise(
            Squat,
            "Keep your chest up.",
            Set(1, TrainingLoadStrategy.Direct, 8, 8, direct: 60m),
            Set(2, TrainingLoadStrategy.PercentageWorkingMax, 5, 5, percentage: 75m),
            Set(3, TrainingLoadStrategy.RpeBasedEpley, 5, 5, rpe: 8m),
            Set(4, TrainingLoadStrategy.RpeChart, 5, 5, rpe: 8m),
            Set(5, TrainingLoadStrategy.LastTimeStep, 8, 8, direct: 50m, step: 2.5m),
            Set(6, TrainingLoadStrategy.None, 8, 8)));
        CollectionAssert.AreEqual(
            new (decimal?, TrainingLoadUnit?)[]
            {
                (60m, TrainingLoadUnit.Kilogram), (null, null), (null, null), (null, null), (null, null), (null, null),
            },
            guide.Sets.Select(set => (set.Weight, set.WeightUnit)).ToArray());
        Assert.AreEqual(
            ("Keep your chest up.", 6, 0, (int?)5, (int?)8, (decimal?)null, (TrainingLoadUnit?)null),
            (guide.Note, guide.WorkingSetCount, guide.WarmUpSetCount, guide.RepetitionsLow, guide.RepetitionsHigh, guide.Weight,
                guide.WeightUnit),
            "Mixed weights give the exercise none.");

        // A share of a max alone gives no weight anywhere, even when every set agrees.
        var share = SessionGuide.Of(Exercise(
            Squat,
            null,
            Set(1, TrainingLoadStrategy.PercentageWorkingMax, 5, 5, percentage: 70m),
            Set(2, TrainingLoadStrategy.PercentageWorkingMax, 5, 5, percentage: 70m)));
        Assert.AreEqual(((decimal?)null, (TrainingLoadUnit?)null), (share.Weight, share.WeightUnit));
        Assert.IsTrue(share.Sets.All(set => set.Weight is null && set.WeightUnit is null));

        // A typed weight with its unit, every working set alike: the exercise gives it too.
        var pounds = SessionGuide.Of(Exercise(
            Press,
            null,
            Set(1, TrainingLoadStrategy.Direct, 10, 10, direct: 45m, unit: TrainingLoadUnit.Pound),
            Set(2, TrainingLoadStrategy.Direct, 10, 10, direct: 45m, unit: TrainingLoadUnit.Pound)));
        Assert.AreEqual(((decimal?)45m, (TrainingLoadUnit?)TrainingLoadUnit.Pound), (pounds.Weight, pounds.WeightUnit));
    }

    [TestMethod]
    public void CX11a2TheGuideCountsWarmUpsApartAndReadsTheRepsAndRestOfTheWorkingSets()
    {
        // A warm-up of 40 kg × 8, then 3 working sets of 8 to 12 resting 90 s: the warm-up is counted apart and keeps its
        // own lines; the range and the rest are the working sets'.
        var guide = SessionGuide.Of(Exercise(
            Row,
            null,
            Set(1, TrainingLoadStrategy.Direct, 8, 8, direct: 40m, warmUp: true, rest: 60, tempo: "2-0-1", note: "Easy."),
            Set(2, TrainingLoadStrategy.Direct, 8, 12, direct: 50m, rest: 90),
            Set(3, TrainingLoadStrategy.Direct, 10, 12, direct: 50m, rest: 90),
            Set(4, TrainingLoadStrategy.Direct, 8, 10, direct: 50m, rest: 90)));
        Assert.AreEqual(
            (3, 1, (int?)8, (int?)12, (int?)90, (decimal?)50m, (TrainingLoadUnit?)TrainingLoadUnit.Kilogram, (int?)null),
            (guide.WorkingSetCount, guide.WarmUpSetCount, guide.RepetitionsLow, guide.RepetitionsHigh, guide.RestSeconds,
                guide.Weight, guide.WeightUnit, guide.CouldLiftAbout));
        var warmUp = guide.Sets[0];
        Assert.AreEqual(
            (1, true, (int?)8, (int?)8, (decimal?)40m, (int?)60, "2-0-1", "Easy."),
            (warmUp.Position, warmUp.IsWarmUp, warmUp.RepetitionsMinimum, warmUp.RepetitionsMaximum, warmUp.Weight,
                warmUp.RestSeconds, warmUp.Tempo, warmUp.Note));
        Assert.IsFalse(guide.Sets[1].IsWarmUp);

        // Rests that differ give the exercise none; each set keeps its own.
        var mixedRest = SessionGuide.Of(Exercise(
            Row,
            null,
            Set(1, TrainingLoadStrategy.None, 8, 8, rest: 60),
            Set(2, TrainingLoadStrategy.None, 8, 8, rest: 120)));
        Assert.IsNull(mixedRest.RestSeconds);
        CollectionAssert.AreEqual(new int?[] { 60, 120 }, mixedRest.Sets.Select(set => set.RestSeconds).ToArray());

        // Only warm-ups: read as the sample week reads them, every set counted.
        var warmUpsOnly = SessionGuide.Of(Exercise(Row, null, Set(1, TrainingLoadStrategy.None, 10, 15, warmUp: true)));
        Assert.AreEqual((0, 1, (int?)10, (int?)15), (warmUpsOnly.WorkingSetCount, warmUpsOnly.WarmUpSetCount, warmUpsOnly.RepetitionsLow, warmUpsOnly.RepetitionsHigh));
    }

    [TestMethod]
    public void CX11a2CouldLiftAboutIsTheTopOfTheRepsPlusTheRepsLeftRoundedDown()
    {
        // 10 reps at RPE 8 could be about 12; at RPE 7.5 about 12.5, so 12; a range's top is read.
        Assert.AreEqual(12, SessionGuide.Of(Exercise(Squat, null, Set(1, TrainingLoadStrategy.None, 10, 10, rpe: 8m))).CouldLiftAbout);
        Assert.AreEqual(12, SessionGuide.Of(Exercise(Squat, null, Set(1, TrainingLoadStrategy.None, 10, 10, rpe: 7.5m))).CouldLiftAbout);
        Assert.AreEqual(12, SessionGuide.Of(Exercise(Squat, null, Set(1, TrainingLoadStrategy.None, 8, 10, rpe: 8m))).CouldLiftAbout);
        Assert.AreEqual(
            ((decimal?)7.5m, (decimal?)2.5m),
            (SessionGuide.Of(Exercise(Squat, null, Set(1, TrainingLoadStrategy.None, 10, 10, rpe: 7.5m))).Sets[0].Rpe,
                SessionGuide.Of(Exercise(Squat, null, Set(1, TrainingLoadStrategy.None, 10, 10, rpe: 7.5m))).Sets[0].RepsLeft));

        // Every working set giving the same: the exercise says it, the warm-up left out.
        var alike = SessionGuide.Of(Exercise(
            Squat,
            null,
            Set(1, TrainingLoadStrategy.None, 5, 5, warmUp: true),
            Set(2, TrainingLoadStrategy.None, 10, 10, rpe: 8m),
            Set(3, TrainingLoadStrategy.None, 9, 9, rpe: 7m)));
        Assert.AreEqual(12, alike.CouldLiftAbout, "10 at 8 and 9 at 7 both say 12.");

        // Mixed efforts: no exercise line; each set keeps its RPE and reps left. No RPE: none.
        var mixed = SessionGuide.Of(Exercise(
            Squat,
            null,
            Set(1, TrainingLoadStrategy.None, 10, 10, rpe: 8m),
            Set(2, TrainingLoadStrategy.None, 10, 10, rpe: 9m)));
        Assert.IsNull(mixed.CouldLiftAbout);
        CollectionAssert.AreEqual(
            new (decimal?, decimal?)[] { (8m, 2m), (9m, 1m) },
            mixed.Sets.Select(set => (set.Rpe, set.RepsLeft)).ToArray());
        Assert.IsNull(SessionGuide.Of(Exercise(Squat, null, Set(1, TrainingLoadStrategy.None, 10, 10))).CouldLiftAbout);
        Assert.AreEqual(("SessionGuide", 1), (SessionGuide.Key, SessionGuide.Version));
    }

    // ---------- CX11a2: a workout started from a house session ----------

    [TestMethod]
    public void CX11a2AWorkoutFromAHouseSessionIsNamedAfterItAndTakesItsMovesInUseWithTheirSets()
    {
        var session = Session(
            "Day A",
            Lift(Squat, null, Set(1, TrainingLoadStrategy.Direct, 8, 8, direct: 40m, warmUp: true), Set(2, TrainingLoadStrategy.None, 5, 5), Set(3, TrainingLoadStrategy.None, 5, 5)),
            Lift(Row, null, Set(1, TrainingLoadStrategy.None, 10, 12)),
            Lift(Press, null, Set(1, TrainingLoadStrategy.None, 8, 8), Set(2, TrainingLoadStrategy.None, 8, 8)));
        var follow = Guid.Parse("0193a000-0000-7000-8000-000000000021");

        // The press left the library: left out. The rest keep their order, the library's names and the sets written,
        // warm-ups included, each naming the program's exercise it came from; nothing is prescribed.
        var workout = WorkoutExecution.StartFromHouseSession(
            Tenant,
            Profile,
            "Asia/Beirut",
            Now,
            Template,
            session,
            follow,
            new Dictionary<Guid, string> { [Squat] = "Back Squat", [Row] = "Seated Row" });
        var program = session.Exercises.OrderBy(item => item.Position).ToArray();
        Assert.AreEqual(
            ("Day A", (Guid?)session.Id, (Guid?)Template, (Guid?)follow, true, true),
            (workout.DisplayName, workout.SourceTemplateSessionId, workout.SourceTemplateId, workout.StarterFollowId,
                workout.IsOwn, workout.IsCoachWorkout));
        CollectionAssert.AreEqual(
            new[] { ("Back Squat", 1, 3, (Guid?)program[0].Id), ("Seated Row", 2, 1, (Guid?)program[1].Id) },
            workout.Exercises.Select(item => (item.ActualExerciseName, item.Position, item.Sets.Count, item.SourceTemplateExerciseId)).ToArray());
        Assert.IsTrue(workout.Exercises.SelectMany(item => item.Sets).All(set =>
            set.SetPrescriptionId is null && set.PrescribedRepetitionsMinimum is null && set.PrescribedLoad is null &&
            set.PrescribedTargetRpe is null && !set.IsCompleted));
        Assert.AreEqual((new DateOnly(2026, 12, 4), WorkoutExecutionStatus.InProgress), (workout.StartedOn, workout.Status));

        // A try names no follow; an exercise added later names no session's exercise.
        var tried = WorkoutExecution.StartFromHouseSession(Tenant, Profile, "Asia/Beirut", Now, Template, session, null, new Dictionary<Guid, string> { [Row] = "Seated Row" });
        Assert.IsNull(tried.StarterFollowId);
        Assert.IsNull(tried.AddOwnExercise(Press, "Overhead Press").SourceTemplateExerciseId);

        // None in use: an empty workout, which the start refuses before anything is stored.
        Assert.IsEmpty(WorkoutExecution.StartFromHouseSession(Tenant, Profile, "Asia/Beirut", Now, Template, session, follow, new Dictionary<Guid, string>()).Exercises);
    }

    [TestMethod]
    public void CX11a2AWorkoutsNameIsItsSessionsCutAtSixtyWithAnEllipsis()
    {
        Assert.AreEqual("Day A", CoachWorkoutRule.WorkoutName("  Day A  "));
        var sixty = new string('a', 60);
        Assert.AreEqual(sixty, CoachWorkoutRule.WorkoutName(sixty));
        var long0 = "Full body strength day " + new string('b', 100);
        var cut = CoachWorkoutRule.WorkoutName(long0);
        Assert.AreEqual((60, true, long0[..59] + "…"), (cut.Length, cut.EndsWith('…'), cut));

        // A space at the cut is trimmed before the ellipsis; a character of two halves is never split.
        Assert.AreEqual(new string('c', 58) + "…", CoachWorkoutRule.WorkoutName(new string('c', 58) + " " + new string('d', 20)));
        var emoji = new string('e', 58) + "🏋" + new string('f', 10);
        Assert.AreEqual(new string('e', 58) + "…", CoachWorkoutRule.WorkoutName(emoji));

        // Named so, a workout carries it whole, as the database's 60 keeps it.
        var session = Session(long0, Lift(Squat, null, Set(1, TrainingLoadStrategy.None, 5, 5)));
        Assert.AreEqual(cut, WorkoutExecution.StartFromHouseSession(Tenant, Profile, "Asia/Beirut", Now, Template, session, null, new Dictionary<Guid, string> { [Squat] = "Squat" }).OwnName);
    }

    [TestMethod]
    public void CX11a2AFollowComesOnlyWithASessionAndTheRefusalsSayWhatHappened()
    {
        var follow = Guid.Parse("0193a000-0000-7000-8000-000000000021");
        Assert.ThrowsExactly<ArgumentNullException>(() => WorkoutExecution.StartFromHouseSession(
            Tenant, Profile, "Asia/Beirut", Now, Template, null!, follow, new Dictionary<Guid, string>()));
        var session = Session("Day A", Lift(Squat, null, Set(1, TrainingLoadStrategy.None, 5, 5)));
        Assert.ThrowsExactly<ArgumentException>(() => WorkoutExecution.StartFromHouseSession(
            Tenant, Profile, "Asia/Beirut", Now, Guid.Empty, session, follow, new Dictionary<Guid, string>()));
        Assert.ThrowsExactly<ArgumentException>(() => WorkoutExecution.StartFromHouseSession(
            Tenant, Profile, "Asia/Beirut", Now, Template, session, Guid.Empty, new Dictionary<Guid, string>()));

        Assert.AreEqual(
            "You did Day A already. Your next one is Day B.",
            CoachWorkoutRule.SessionDoneMessage("Day A", "Day B", "Full Body Starter"));
        Assert.AreEqual(
            "You did Day C of week 6 already, and every session of Full Body Starter is done.",
            CoachWorkoutRule.SessionDoneMessage(CoachWorkoutRule.SessionLabel("Day C", 6, true), null, "Full Body Starter"));
        Assert.AreEqual(
            "You tried Day A of Strength Base 1 already. The whole program comes with Pro.",
            CoachWorkoutRule.TryUsedMessage("Day A", "Strength Base 1", "Pro"));
        Assert.AreEqual("Start Full Body Starter from its card first.", CoachWorkoutRule.NotFollowedMessage("Full Body Starter"));
        Assert.AreEqual(
            "None of Day A's moves is in TB Gym's exercise library now, so there is nothing to start.",
            CoachWorkoutRule.EmptyMessage("Day A"));
        Assert.AreEqual(("Day A", "Day A of week 2"), (CoachWorkoutRule.SessionLabel("Day A", 1, false), CoachWorkoutRule.SessionLabel("Day A", 2, true)));
    }

    [TestMethod]
    public void CX11a3AHouseWeekIsNamedByItsFirstDayAndAPauseIsThisWeekOrOneOfTheNextThree()
    {
        // Fri 4 Dec 2026 falls in the Monday week of Mon 30 Nov, the Sunday week of the 29th, the Saturday week of the
        // 28th, and the Friday week that starts today.
        var monday = new DateOnly(2026, 11, 30);
        Assert.AreEqual(
            (monday, new DateOnly(2026, 11, 29), new DateOnly(2026, 11, 28), Today),
            (StarterDaysRule.WeekOf(Today, DayOfWeek.Monday), StarterDaysRule.WeekOf(Today, DayOfWeek.Sunday),
                StarterDaysRule.WeekOf(Today, DayOfWeek.Saturday), StarterDaysRule.WeekOf(Today, DayOfWeek.Friday)));

        // This week and the next three; not the fourth, not last week.
        foreach (var weeks in new[] { 0, 1, 2, 3 })
        {
            Assert.IsNull(StarterDaysRule.PauseRefusal(monday.AddDays(7 * weeks), Today, Today, DayOfWeek.Monday), $"{weeks} weeks on");
        }

        foreach (var weekOf in new[] { monday.AddDays(28), monday.AddDays(-7) })
        {
            Assert.AreEqual(
                "Pause this week or one of the next three.",
                StarterDaysRule.PauseRefusal(weekOf, Today, Today, DayOfWeek.Monday),
                $"{weekOf}");
        }

        // A follow starting Wed 9 Dec pauses neither this week nor any before its own, and its own week and on.
        var startsOn = new DateOnly(2026, 12, 9);
        Assert.AreEqual(
            StarterDaysRule.PauseWindowMessage,
            StarterDaysRule.PauseRefusal(monday, startsOn, Today, DayOfWeek.Monday));
        Assert.IsNull(StarterDaysRule.PauseRefusal(monday.AddDays(7), startsOn, Today, DayOfWeek.Monday));

        // A day that is no week's first, in the house's words for its first weekday.
        Assert.AreEqual(
            ("Name the week by its first day, a Monday.", "Name the week by its first day, a Saturday."),
            (StarterDaysRule.PauseRefusal(Today, Today, Today, DayOfWeek.Monday),
                StarterDaysRule.PauseRefusal(monday, Today, Today, DayOfWeek.Saturday)));

        // A week is over once its seventh day is past.
        Assert.AreEqual(
            (false, false, true),
            (StarterDaysRule.WeekIsOver(monday, Today), StarterDaysRule.WeekIsOver(monday, new DateOnly(2026, 12, 6)),
                StarterDaysRule.WeekIsOver(monday, new DateOnly(2026, 12, 7))));
    }

    [TestMethod]
    public void CX11a3ASessionMovesFromTodayToSixDaysOnAndEachChangeMovesTheFollowsVersion()
    {
        foreach (var (days, inWindow) in new[] { (0, true), (6, true), (7, false), (-1, false) })
        {
            Assert.AreEqual(inWindow, StarterDaysRule.MoveInWindow(Today.AddDays(days), Today), $"{days} days on");
        }

        Assert.AreEqual("Move it to a day from today to Thu 10 Dec 2026.", StarterDaysRule.MoveWindowMessage(Today));

        // Moved, moved again to the same day (nothing), then to another (replaced): the follow's sequence moves with each.
        var follow = Follow(Today);
        var move = StarterFollowMove.Move(follow, HouseSession, Today.AddDays(6), Today);
        Assert.AreEqual(
            (follow.Id, HouseSession, Today.AddDays(6), 1L),
            (move.StarterFollowId, move.TemplateSessionId, move.MovedTo, (long)follow.MutationSequence));
        Assert.IsFalse(move.MoveTo(follow, Today.AddDays(6), Today));
        Assert.IsTrue(move.MoveTo(follow, Today, Today));
        Assert.AreEqual((Today, 2L), (move.MovedTo, (long)follow.MutationSequence));

        // Out of its window, or under another follow: refused, nothing changed.
        var late = Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => move.MoveTo(follow, Today.AddDays(7), Today));
        StringAssert.StartsWith(late.Message, StarterDaysRule.MoveWindowMessage(Today));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => StarterFollowMove.Move(follow, HouseSession, Today.AddDays(-1), Today));
        Assert.ThrowsExactly<ArgumentException>(() => move.MoveTo(Follow(Today), Today.AddDays(1), Today));
        Assert.ThrowsExactly<ArgumentException>(() => StarterFollowMove.Move(follow, Guid.Empty, Today, Today));
        Assert.AreEqual((Today, 2L), (move.MovedTo, (long)follow.MutationSequence));

        // A week paused; one that is no week's first refused in its words.
        var monday = new DateOnly(2026, 11, 30);
        var pause = StarterFollowPause.Pause(follow, monday, Today, DayOfWeek.Monday);
        Assert.AreEqual((follow.Id, monday, 3L), (pause.StarterFollowId, pause.WeekOf, (long)follow.MutationSequence));
        var notFirst = Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => StarterFollowPause.Pause(follow, Today, Today, DayOfWeek.Monday));
        StringAssert.StartsWith(notFirst.Message, "Name the week by its first day, a Monday.");

        // A pause taken back or a move put back is recorded on the follow alone.
        follow.RecordDayChange();
        Assert.AreEqual(4L, (long)follow.MutationSequence);
    }

    [TestMethod]
    public void CX11a3AStartDayMovesInItsWindowAndAnEndedFollowKeepsItsDays()
    {
        var follow = Follow(Today.AddDays(1));
        Assert.IsFalse(follow.MoveStart(Today.AddDays(1), Today));
        Assert.AreEqual(0L, (long)follow.MutationSequence);
        Assert.IsTrue(follow.MoveStart(Today.AddDays(6), Today));
        Assert.AreEqual((Today.AddDays(6), 1L), (follow.StartsOn, (long)follow.MutationSequence));
        foreach (var day in new[] { Today.AddDays(7), Today.AddDays(-1) })
        {
            var refused = Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => follow.MoveStart(day, Today));
            StringAssert.StartsWith(refused.Message, "Pick a day from today to Thu 10 Dec 2026.");
        }

        Assert.AreEqual((Today.AddDays(6), 1L), (follow.StartsOn, (long)follow.MutationSequence));

        // The words the routes answer with.
        Assert.AreEqual(
            ("You've begun Full Body Starter, so its first day stays.",
                "You've begun Day A of week 2, so its day stays.",
                "You stopped Full Body Starter, so its days stay as they were."),
            (StarterDaysRule.BegunMessage("Full Body Starter"),
                StarterDaysRule.SessionBegunMessage(CoachWorkoutRule.SessionLabel("Day A", 2, true)),
                StarterDaysRule.EndedMessage("Full Body Starter")));

        // Ended, nothing of its days changes.
        var move = StarterFollowMove.Move(follow, HouseSession, Today, Today);
        follow.Stop(Now);
        foreach (var (what, change) in new (string, Action)[]
        {
            ("its first day", () => follow.MoveStart(Today, Today)),
            ("a change recorded", follow.RecordDayChange),
            ("a pause", () => StarterFollowPause.Pause(follow, new DateOnly(2026, 12, 7), Today, DayOfWeek.Monday)),
            ("a move", () => StarterFollowMove.Move(follow, Template, Today, Today)),
            ("a move again", () => move.MoveTo(follow, Today.AddDays(1), Today)),
        })
        {
            Assert.ThrowsExactly<InvalidOperationException>(change, what);
        }

        Assert.AreEqual((Today.AddDays(6), 3L, Today), (follow.StartsOn, (long)follow.MutationSequence, move.MovedTo));
    }

    private static StarterFollow Follow(DateOnly startsOn) =>
        StarterFollow.Follow(Tenant, Profile, Listing, Template, Version, startsOn, Today, Key);

    /// <summary>The first session of a published one-week program holding these exercises, in their order.</summary>
    private static ProgramTemplateSession Session(string name, params ExercisePrescriptionBlueprint[] exercises) =>
        ProgramTemplateVersion.Create(
                Tenant,
                Template,
                1,
                new ProgramBlueprint(
                    "Full Body Starter",
                    null,
                    [new TrainingWeekBlueprint("Week 1", true, [new TrainingSessionBlueprint(name, 0, "Go steady.", [.. exercises.Select((item, index) => item with { Position = index + 1 })])])]),
                true,
                Now)
            .Weeks.Single().Sessions.Single();

    /// <summary>One exercise of a published program, read as the server reads a session's.</summary>
    private static ProgramTemplateExercise Exercise(Guid exerciseId, string? note, params SetPrescriptionBlueprint[] sets) =>
        Session("Day A", Lift(exerciseId, note, sets)).Exercises.Single();

    private static ExercisePrescriptionBlueprint Lift(Guid exerciseId, string? note, params SetPrescriptionBlueprint[] sets) =>
        new(exerciseId, "Program's name", 1, false, PrescriptionModificationPolicy.Locked, note, [], [], sets);

    private static SetPrescriptionBlueprint Set(
        int position,
        TrainingLoadStrategy strategy,
        int repsMin,
        int repsMax,
        decimal? direct = null,
        decimal? percentage = null,
        decimal? rpe = null,
        decimal? step = null,
        TrainingLoadUnit unit = TrainingLoadUnit.Kilogram,
        bool warmUp = false,
        int? rest = null,
        string? tempo = null,
        string? note = null) =>
        new(
            position,
            warmUp ? TrainingSetType.WarmUp : TrainingSetType.Normal,
            repsMin,
            repsMax,
            strategy,
            direct,
            strategy == TrainingLoadStrategy.None ? null : unit,
            percentage,
            step,
            rpe,
            ExertionDisplayPreference.Rpe,
            rest,
            tempo,
            note);
}
