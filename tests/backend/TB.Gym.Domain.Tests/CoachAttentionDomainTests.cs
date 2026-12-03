using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// Coach Today and the client list (R3.1): the training signals (TRN-021) and the attention rule
/// with the status it gives each client (CLI-018). Read on Thu 1 Oct 2026.
/// </summary>
[TestClass]
public sealed class CoachAttentionDomainTests
{
    private static readonly DateOnly Today = new(2026, 10, 1);
    private static readonly Guid Block = Guid.Parse("31000000-0000-0000-0000-000000000001");

    [TestMethod]
    public void OnlySessionsMissedAfterTheLatestWorkoutCount()
    {
        var sessions = new[]
        {
            Session(-10),
            Session(-8),
            Session(-5, WorkoutExecutionStatus.Completed),
            Session(-3),
            Session(-1),
        };

        Assert.AreEqual(2, TrainingAttentionPolicy.MissedSinceLastWorkout(sessions, Today.AddDays(-5), Today));
        // Training again, even on a day with no session, puts the client back on track.
        Assert.AreEqual(0, TrainingAttentionPolicy.MissedSinceLastWorkout(sessions, Today, Today));
    }

    [TestMethod]
    public void AClientWhoNeverTrainedIsCountedBackFourteenDays()
    {
        var sessions = new[] { Session(-15), Session(-14), Session(-7) };

        Assert.AreEqual(2, TrainingAttentionPolicy.MissedSinceLastWorkout(sessions, null, Today));
        // A workout older than the window changes nothing.
        Assert.AreEqual(2, TrainingAttentionPolicy.MissedSinceLastWorkout(sessions, Today.AddDays(-30), Today));
    }

    [TestMethod]
    public void TodayAFutureSessionAndAStartedWorkoutAreNeverMissed()
    {
        var sessions = new[]
        {
            Session(-2, WorkoutExecutionStatus.InProgress),
            Session(0),
            Session(1),
        };

        Assert.AreEqual(0, TrainingAttentionPolicy.MissedSinceLastWorkout(sessions, null, Today));
    }

    [TestMethod]
    public void AnUnsharedWeekIsFlaggedWhileItRunsOrOnceItStartsWithinTwoDays()
    {
        Assert.AreEqual(1, TrainingAttentionPolicy.WeekToShare([Week(1, -6, false)], Today)?.WeekNumber);
        Assert.AreEqual(2, TrainingAttentionPolicy.WeekToShare([Week(2, 2, false)], Today)?.WeekNumber);
        Assert.IsNull(TrainingAttentionPolicy.WeekToShare([Week(3, 3, false)], Today), "Too early to ask.");
        Assert.IsNull(TrainingAttentionPolicy.WeekToShare([Week(0, -7, false)], Today), "That week is over.");
        Assert.IsNull(TrainingAttentionPolicy.WeekToShare([Week(1, -3, true)], Today), "Already shared.");

        var earliest = TrainingAttentionPolicy.WeekToShare([Week(2, 1, false), Week(1, -6, false)], Today);
        Assert.AreEqual((Block, 1, Today.AddDays(-6)), (earliest?.MesocycleId, earliest?.WeekNumber, earliest?.StartsOn));
    }

    [TestMethod]
    public void EachSignalRaisesItsKindInRankOrder()
    {
        var everything = new ClientAttentionSignals(1, 3, null, Today, true, 2, true);

        CollectionAssert.AreEqual(
            new[]
            {
                CoachAttentionKind.CheckInToReview,
                CoachAttentionKind.UnreadMessages,
                CoachAttentionKind.PlanEndingSoon,
                CoachAttentionKind.WeekNotShared,
                CoachAttentionKind.MissedSessions,
                CoachAttentionKind.NoProgram,
            },
            CoachAttentionPolicy.Flags(everything, ClientPlanState.Running, Today).ToArray());
        Assert.IsEmpty(CoachAttentionPolicy.Flags(Quiet(), ClientPlanState.Running, Today));
        Assert.IsEmpty(CoachAttentionPolicy.Flags(Quiet() with { MissedSinceLastWorkout = 1 }, ClientPlanState.Running, Today),
            "One missed session is not yet a pattern.");
    }

    [TestMethod]
    public void APlanEndsSoonOnlyWhileItRunsAndWithinFourteenDays()
    {
        Assert.Contains(CoachAttentionKind.PlanEndingSoon, CoachAttentionPolicy.Flags(
            Quiet() with { PlanLastDay = Today.AddDays(13) }, ClientPlanState.Running, Today));
        Assert.IsEmpty(CoachAttentionPolicy.Flags(
            Quiet() with { PlanLastDay = Today.AddDays(14) }, ClientPlanState.Running, Today));
        Assert.IsEmpty(CoachAttentionPolicy.Flags(
            Quiet() with { PlanLastDay = Today.AddDays(3) }, ClientPlanState.Paused, Today),
            "A paused plan shows as paused, not as ending.");
    }

    [TestMethod]
    public void ARenewalRequestCountsForThirtyDaysWhileThePlanIsStillEnded()
    {
        Assert.Contains(CoachAttentionKind.RenewalRequested, CoachAttentionPolicy.Flags(
            Quiet() with { RenewalRequestedOn = Today.AddDays(-29) }, ClientPlanState.Ended, Today));
        Assert.IsEmpty(CoachAttentionPolicy.Flags(
            Quiet() with { RenewalRequestedOn = Today.AddDays(-30) }, ClientPlanState.Ended, Today));
        Assert.IsEmpty(CoachAttentionPolicy.Flags(
            Quiet() with { RenewalRequestedOn = Today }, ClientPlanState.NotStarted, Today),
            "Once a renewal is waiting to start, the request has been answered.");
    }

    [TestMethod]
    public void MaxesToReviewIsGoneAndEveryOtherKindKeepsItsNumber()
    {
        // Coach attention v7 removed maxes to review on the owner's word (the notes plan's N10a, decision 19's note,
        // 7 Nov 2026). Kinds travel by name, so its number, 8, is never given to another kind.
        Assert.DoesNotContain("MaxesToReview", Enum.GetNames<CoachAttentionKind>());
        Assert.IsFalse(Enum.IsDefined((CoachAttentionKind)8), "8 stays unused.");
        Assert.AreEqual(
            "CheckInToReview 1, UnreadMessages 2, RenewalRequested 3, PlanEndingSoon 4, WeekNotShared 5, MissedSessions 6, " +
            "NoProgram 7, NoPlan 9, CheckInOverdue 10, SessionsRunningOut 11, WeightsToApply 12, PlanAskMoneySent 13, " +
            "PlanAskWaiting 14",
            string.Join(", ", Enum.GetValues<CoachAttentionKind>().Select(kind => $"{kind} {(int)kind}")));
    }

    [TestMethod]
    public void AClientWhoseOnlyItemWasMaxesToReviewKeepsThePlansOwnStatus()
    {
        // Maxes to review never made a client Needs attention, so with it gone a client who had nothing else to act on
        // reads as before: no kind at all, and the plan's own status.
        Assert.IsEmpty(CoachAttentionPolicy.Flags(Quiet(), ClientPlanState.Running, Today));
        Assert.AreEqual(ClientOverviewStatus.OnTrack, CoachAttentionPolicy.Status([], ClientPlanState.Running));
        Assert.AreEqual(ClientOverviewStatus.Paused, CoachAttentionPolicy.Status([], ClientPlanState.Paused));

        // Every other kind keeps its effect: anything to act on but a plan's end, sessions running out or weights to
        // apply (v8, the notes plan's N6d) is Needs attention.
        foreach (var kind in Enum.GetValues<CoachAttentionKind>())
        {
            Assert.AreEqual(
                kind switch
                {
                    CoachAttentionKind.PlanEndingSoon => ClientOverviewStatus.EndingSoon,
                    CoachAttentionKind.SessionsRunningOut or CoachAttentionKind.WeightsToApply
                        or CoachAttentionKind.PlanAskWaiting => ClientOverviewStatus.OnTrack,
                    _ => ClientOverviewStatus.NeedsAttention,
                },
                CoachAttentionPolicy.Status([kind], ClientPlanState.Running),
                kind.ToString());
        }
    }

    [TestMethod]
    public void TheStatusPutsAnythingToActOnFirstAndAPlanEndingAloneAsEndingSoon()
    {
        Assert.AreEqual(ClientOverviewStatus.NeedsAttention, CoachAttentionPolicy.Status(
            [CoachAttentionKind.PlanEndingSoon, CoachAttentionKind.UnreadMessages], ClientPlanState.Running));
        Assert.AreEqual(ClientOverviewStatus.NeedsAttention, CoachAttentionPolicy.Status(
            [CoachAttentionKind.RenewalRequested], ClientPlanState.Ended));
        Assert.AreEqual(ClientOverviewStatus.EndingSoon, CoachAttentionPolicy.Status(
            [CoachAttentionKind.PlanEndingSoon], ClientPlanState.Running));
        Assert.AreEqual(ClientOverviewStatus.Paused, CoachAttentionPolicy.Status([], ClientPlanState.Paused));
        Assert.AreEqual(ClientOverviewStatus.OnTrack, CoachAttentionPolicy.Status([], ClientPlanState.Running));
        foreach (var state in new[]
        {
            ClientPlanState.PaymentDue, ClientPlanState.NotStarted, ClientPlanState.Ended,
            ClientPlanState.None, ClientPlanState.Blocked,
        })
        {
            Assert.AreEqual(ClientOverviewStatus.NoActivePlan, CoachAttentionPolicy.Status([], state), state.ToString());
        }
    }

    [TestMethod]
    public void ThePlanStateIsReadFromTheFeatureDecisions()
    {
        Assert.AreEqual(ClientPlanState.Running, CoachAttentionPolicy.PlanState(
            [Decision(CoachingFeature.Training, FeatureAccessReason.Granted),
             Decision(CoachingFeature.Nutrition, FeatureAccessReason.Paused)]));
        Assert.AreEqual(ClientPlanState.Paused, CoachAttentionPolicy.PlanState(
            [Decision(CoachingFeature.Training, FeatureAccessReason.Paused),
             Decision(CoachingFeature.Nutrition, FeatureAccessReason.PaymentRequired)]));
        Assert.AreEqual(ClientPlanState.PaymentDue, CoachAttentionPolicy.PlanState(
            [Decision(CoachingFeature.Training, FeatureAccessReason.Expired),
             Decision(CoachingFeature.Nutrition, FeatureAccessReason.PaymentRequired)]));
        Assert.AreEqual(ClientPlanState.NotStarted, CoachAttentionPolicy.PlanState(
            [Decision(CoachingFeature.Training, FeatureAccessReason.NotStarted)]));
        Assert.AreEqual(ClientPlanState.Ended, CoachAttentionPolicy.PlanState(
            [Decision(CoachingFeature.Training, FeatureAccessReason.Cancelled),
             Decision(CoachingFeature.Nutrition, FeatureAccessReason.NoEntitlement)]));
        Assert.AreEqual(ClientPlanState.Blocked, CoachAttentionPolicy.PlanState(
            [Decision(CoachingFeature.Training, FeatureAccessReason.RelationshipBlocked)]));
        Assert.AreEqual(ClientPlanState.None, CoachAttentionPolicy.PlanState(
            [Decision(CoachingFeature.Training, FeatureAccessReason.NoEntitlement)]));
    }

    [TestMethod]
    public void AClientIsNewForFourteenDays()
    {
        Assert.IsTrue(CoachAttentionPolicy.IsNew(Today.AddDays(-13), Today));
        Assert.IsFalse(CoachAttentionPolicy.IsNew(Today.AddDays(-14), Today));
    }

    [TestMethod]
    public void TheQueueRanksByKindThenMoreMissedThenLongestWaiting()
    {
        var maya = Client("Maya", "Rahman");
        var omar = Client("Omar", "Nasser");
        var sara = Client("Sara", "Haddad");
        var ranked = CoachAttentionPolicy.Rank(
        [
            Item(CoachAttentionKind.MissedSessions, maya, count: 2),
            Item(CoachAttentionKind.MissedSessions, omar, count: 4),
            Item(CoachAttentionKind.CheckInToReview, sara, since: At(-1)),
            Item(CoachAttentionKind.CheckInToReview, maya, since: At(-5)),
            Item(CoachAttentionKind.NoProgram, omar, date: Today.AddDays(-2)),
            Item(CoachAttentionKind.UnreadMessages, omar, since: At(-9)),
        ]);

        Assert.AreEqual(
            "CheckInToReview Maya, CheckInToReview Sara, UnreadMessages Omar, MissedSessions Omar, " +
            "MissedSessions Maya, NoProgram Omar",
            string.Join(", ", ranked.Select(item => $"{item.Kind} {item.Client.FirstName}")));
    }

    // ---- Coach attention v10 (CLI-018, CLI-020, the trainee fix plan's CX02a, decision D14): the house's money asks ----

    [TestMethod]
    public void VersionTenPutsMoneySaidSentFirstOfAllAndAnAskStillWaitingRightAfterNoPlan()
    {
        Assert.AreEqual(0, CoachAttentionPolicy.RankOf(CoachAttentionKind.PlanAskMoneySent), "First of all.");
        Assert.AreEqual(
            CoachAttentionPolicy.RankOf(CoachAttentionKind.NoPlan) + 1,
            CoachAttentionPolicy.RankOf(CoachAttentionKind.PlanAskWaiting),
            "Right after a client with no plan.");
        Assert.AreEqual(
            CoachAttentionPolicy.RankOf(CoachAttentionKind.PlanAskWaiting) + 1,
            CoachAttentionPolicy.RankOf(CoachAttentionKind.PlanEndingSoon));

        // One kind for an open ask, never both: its money said sent, or not yet.
        var sent = Quiet() with { HasOpenPlanAsk = true, PlanAskMoneySaidSent = true };
        var waiting = Quiet() with { HasOpenPlanAsk = true };
        foreach (var state in Enum.GetValues<ClientPlanState>())
        {
            CollectionAssert.AreEqual(
                new[] { CoachAttentionKind.PlanAskMoneySent }, CoachAttentionPolicy.Flags(sent, state, Today).ToArray(), state.ToString());
            CollectionAssert.AreEqual(
                new[] { CoachAttentionKind.PlanAskWaiting }, CoachAttentionPolicy.Flags(waiting, state, Today).ToArray(), state.ToString());

            // Money said sent waits for the staff, so the client is Needs attention, a trainee nobody coaches too; an
            // ask still waiting for money never is, and the plan's own status stands.
            foreach (var selfDirected in new[] { false, true })
            {
                var sentFlags = CoachAttentionPolicy.Flags(sent with { SelfDirected = selfDirected }, state, Today);
                var waitingFlags = CoachAttentionPolicy.Flags(waiting with { SelfDirected = selfDirected }, state, Today);
                Assert.AreEqual(ClientOverviewStatus.NeedsAttention, CoachAttentionPolicy.Status(sentFlags, state), $"{state} {selfDirected}");
                Assert.AreEqual(
                    CoachAttentionPolicy.Status([], state),
                    CoachAttentionPolicy.Status(waitingFlags, state),
                    $"{state} {selfDirected}");
                Assert.AreEqual(
                    CoachAttentionPolicy.PlanStatus([], state),
                    CoachAttentionPolicy.PlanStatus(sentFlags, state),
                    "The plan's own status is the plan's, whatever the ask.");
            }
        }

        // On Max the trainee is coached (the reader passes SelfDirected false): the ask joins what a coach's client raises.
        var maxTrainee = Quiet() with { UnreadMessages = 2, HasNoProgram = true, HasOpenPlanAsk = true };
        CollectionAssert.AreEqual(
            new[] { CoachAttentionKind.UnreadMessages, CoachAttentionKind.PlanAskWaiting, CoachAttentionKind.NoProgram },
            CoachAttentionPolicy.Flags(maxTrainee, ClientPlanState.Running, Today).ToArray());
        CollectionAssert.AreEqual(
            new[] { CoachAttentionKind.PlanAskMoneySent, CoachAttentionKind.UnreadMessages, CoachAttentionKind.NoProgram },
            CoachAttentionPolicy.Flags(maxTrainee with { PlanAskMoneySaidSent = true }, ClientPlanState.Running, Today).ToArray());
    }

    [TestMethod]
    public void MoneyAsksRankByWhenTheMoneyWasSaidSentOrAskedThenByName()
    {
        var amal = Client("Amal", "Haddad");
        var bilal = Client("Bilal", "Haddad");
        var carla = Client("Carla", "Aoun");
        var dina = Client("Dina", "Zein");
        var ranked = CoachAttentionPolicy.Rank(
        [
            Item(CoachAttentionKind.PlanAskWaiting, dina, since: At(-30), date: Today.AddDays(-2)),
            Item(CoachAttentionKind.NoPlan, dina, date: Today),
            Item(CoachAttentionKind.CheckInToReview, carla, since: At(-50)),
            Item(CoachAttentionKind.PlanAskMoneySent, bilal, since: At(-2), date: Today),
            Item(CoachAttentionKind.PlanAskMoneySent, amal, since: At(-2), date: Today),
            Item(CoachAttentionKind.PlanAskMoneySent, carla, since: At(-1), date: Today),
            Item(CoachAttentionKind.PlanEndingSoon, amal, date: Today.AddDays(2)),
            Item(CoachAttentionKind.PlanAskWaiting, carla, since: At(-40), date: Today.AddDays(-3)),
        ]);

        Assert.AreEqual(
            "PlanAskMoneySent Amal, PlanAskMoneySent Bilal, PlanAskMoneySent Carla, CheckInToReview Carla, NoPlan Dina, " +
            "PlanAskWaiting Carla, PlanAskWaiting Dina, PlanEndingSoon Amal",
            string.Join(", ", ranked.Select(item => $"{item.Kind} {item.Client.FirstName}")),
            "Money said sent leads, the longest waiting first and a tie by name; an ask still waiting follows no plan.");
    }

    private static AttentionSession Session(int dayOffset, WorkoutExecutionStatus? workout = null) =>
        new(Today.AddDays(dayOffset), workout);

    private static AttentionWeek Week(int number, int startOffset, bool isPublished) =>
        new(Block, number, Today.AddDays(startOffset), isPublished);

    private static ClientAttentionSignals Quiet() => new(0, 0, null, null, false, 0, false);

    private static FeatureAccessDecision Decision(CoachingFeature feature, FeatureAccessReason reason) =>
        new(feature, reason == FeatureAccessReason.Granted, reason);

    private static CoachClientRef Client(string firstName, string lastName) =>
        new(Guid.NewGuid(), firstName, lastName, Guid.Empty, "Coach");

    private static DateTimeOffset At(int hours) =>
        new DateTimeOffset(2026, 10, 1, 12, 0, 0, TimeSpan.Zero).AddHours(hours);

    private static CoachAttentionItemView Item(
        CoachAttentionKind kind,
        CoachClientRef client,
        DateTimeOffset? since = null,
        DateOnly? date = null,
        int? count = null) =>
        new(kind, client, since, date, count, null, null);
}
