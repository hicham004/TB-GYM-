using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.CheckIns;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Messaging;
using TB.Gym.Modules.Progress;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Read-side composition of Coach Today and the client list (R3.1), built like the progress
/// dashboard (ADR 0013): it owns no table, writes nothing and copies nothing.
/// </summary>
/// <remarks>
/// The Clients module owns the shape and the attention rule (CLI-018) and Training owns what a missed
/// session is (TRN-021); this class only reads. Each read is one set-based query over every client in
/// scope, so a coach with sixty clients costs what a coach with one does. Rows of a feature are read
/// only for clients whose plan includes it, decided once for all of them by the shared access
/// service, so a lapsed plan's training or check-ins never surface here when the screens that own them
/// would refuse.
/// </remarks>
internal sealed class CoachOverviewReader(
    GymDbContext dbContext,
    IClock clock,
    ICurrentUser currentUser,
    ITenantContext tenantContext,
    CoachClientScope coachClientScope,
    ICoachingFeatureAccessService featureAccessService,
    HouseTierReader houseTiers)
    : ICoachOverviewService
{
    /// <summary>
    /// Names the three record reads in the SQL they send, for logs and for the test that counts their rows: the sets of
    /// the workouts shown, then the record reader's two grouped reads (<see cref="WorkoutRecordsReader"/>).
    /// </summary>
    internal const string RecordSetsTag = "Coach overview: the sets of the workouts shown";

    internal const string EarlierBestTag = WorkoutRecordsReader.EarlierBestTag;

    internal const string RecentSetsTag = WorkoutRecordsReader.RecentSetsTag;

    /// <summary>Names This month's two reads (critique B4b) in the SQL they send, for logs and for the tests that count them.</summary>
    internal const string MoneyReceivedTag = "Coach overview: money received this month";

    internal const string CoachesTag = "Coach overview: the owner's team";

    /// <summary>Names the read of This month's 1-on-1 sessions (critique B10c), for logs and for the test that counts it.</summary>
    internal const string SessionsHeldTag = "Coach overview: 1-on-1 sessions held this month";

    /// <summary>Names the read of which clients with a pack had a coaching plan run out (critique B13).</summary>
    internal const string CoachingPlansRunOutTag = "Coach overview: coaching plans that ran out, for clients with a pack";

    /// <summary>Names the read of each client's latest program, which No program names (N10a), for the test that counts it.</summary>
    internal const string LatestProgramsTag = "Coach overview: each client's latest program";

    /// <summary>Names the read of when each of the Owner's waiting clients began to wait (notes plan N9d1b).</summary>
    internal const string WaitingForCoachTag = "Coach overview: the clients waiting for a coach";

    /// <summary>
    /// Names the read of the house's open asks for a plan (the trainee fix plan's CX02a, decision D14), for logs and for
    /// the tests that count it.
    /// </summary>
    internal const string OpenPlanAsksTag = "Coach overview: the house's open asks for a plan";

    /// <summary>
    /// Names the reads of the trainees' weeks on the list and a trainee's page (the trainee fix plan's CX14e): their
    /// workouts finished, then the starters of those the caller may coach. Both carry it, for logs and for the tests that
    /// count them.
    /// </summary>
    internal const string TraineeWeekTag = "Coach overview: the trainees' weeks";

    public async Task<CoachTodayView> GetTodayAsync(CancellationToken cancellationToken)
    {
        var scope = await LoadScopeAsync(null, cancellationToken);
        var today = scope.Calendar.Today;
        // Critique B4b took the week's sessions off Today: missed sessions look back from today alone, and the plans
        // that ran out lately come with the plans read for their ends.
        var states = await LoadStatesAsync(
            scope,
            today.AddDays(-TrainingAttentionPolicy.MissedLookbackDays),
            today.AddDays(1),
            CoachAttentionPolicy.EndedLatelyFrom(today),
            cancellationToken);
        var activityFromUtc = clock.UtcNow.AddDays(-CoachAttentionPolicy.ActivityDays);
        var activity = await LoadActivityAsync(scope, activityFromUtc, cancellationToken);
        var month = await LoadMonthAsync(scope, states, cancellationToken);

        return new CoachTodayView(
            today,
            scope.Calendar.TimeZoneId,
            scope.Clients.Count,
            states.Count(state => state.Flags.Contains(CoachAttentionKind.PlanEndingSoon)),
            states.Count(state => state.Flags.Contains(CoachAttentionKind.RenewalRequested)),
            month,
            PlansEndingSoon(states),
            PlansEndedNotRenewed(scope, states),
            CoachAttentionPolicy.Rank(states.SelectMany(Items)),
            activityFromUtc,
            activity,
            CoachAttentionPolicy.Key,
            CoachAttentionPolicy.Version,
            TrainingAttentionPolicy.Key,
            TrainingAttentionPolicy.Version,
            await ReadWaitingForCoachAsync(scope, cancellationToken));
    }

    /// <summary>
    /// The Owner's clients waiting for a coach (CLI-012, CLI-020; notes plan N9d1b), longest waiting first, from the
    /// scope already read and, only when somebody waits, one read of when each wait began and who it followed. Null
    /// for a Coach. A self-directed trainee is left out while they train as their own coach (CLI-026); one on Max is
    /// coached while Max grants (notes plan N9c5), so with no coach they wait like a coach's client.
    /// </summary>
    private async Task<IReadOnlyList<CoachWaitingClientView>?> ReadWaitingForCoachAsync(
        Scope scope,
        CancellationToken cancellationToken)
    {
        if (!scope.IsOwner)
        {
            return null;
        }

        Guid[] waiting = [.. scope.Clients
            .Where(client => client.CoachUserId is null && !client.OwnCoachToday)
            .Select(client => client.Id)];
        if (waiting.Length == 0)
        {
            return [];
        }

        // Each waiting client's newest entry, the one that names nobody, and the coach it followed.
        var rows = await (
                from entry in dbContext.ClientCoachAssignments.AsNoTracking()
                where waiting.Contains(entry.ClientProfileId) &&
                      !dbContext.ClientCoachAssignments.Any(later =>
                          later.ClientProfileId == entry.ClientProfileId && later.Sequence > entry.Sequence)
                join user in dbContext.Users.AsNoTracking() on entry.PreviousCoachUserId equals user.Id into previous
                from before in previous.DefaultIfEmpty()
                select new
                {
                    entry.ClientProfileId,
                    entry.AssignedAtUtc,
                    PreviousCoachName = before == null ? null : before.DisplayName,
                })
            .TagWith(WaitingForCoachTag)
            .ToListAsync(cancellationToken);
        return [.. rows
            .Select(row => new CoachWaitingClientView(
                scope.Client(row.ClientProfileId).Ref,
                row.AssignedAtUtc,
                string.IsNullOrWhiteSpace(row.PreviousCoachName) ? null : row.PreviousCoachName,
                scope.Client(row.ClientProfileId).Version))
            .OrderBy(row => row.WaitingSinceUtc)
            .ThenBy(row => row.Client.LastName, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(row => row.Client.FirstName, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(row => row.Client.ClientProfileId)];
    }

    public async Task<ClientOverviewView> ListAsync(CancellationToken cancellationToken)
    {
        var scope = await LoadScopeAsync(null, cancellationToken);
        var today = scope.Calendar.Today;
        var recentFrom = today.AddDays(1 - CoachAttentionPolicy.RecentDays);
        var states = await LoadStatesAsync(
            scope,
            Earliest(today.AddDays(-TrainingAttentionPolicy.MissedLookbackDays), recentFrom),
            today.AddDays(1),
            endedFrom: null,
            cancellationToken);
        // List-only reads, kept out of LoadStatesAsync so Today and a client's page pay nothing for them.
        var (lastActivity, lastCheckIns) = await LoadLastActivityAsync(scope, cancellationToken);
        var plans = await ReadPlanSummariesAsync(
            [.. states.Select(state => state.PlanEnrollmentId).OfType<Guid>()],
            cancellationToken);
        var traineeWeeks = await ReadTraineeWeeksAsync(scope, states, recentFrom, today.AddDays(1), cancellationToken);

        var rows = states.Select(state =>
        {
            // The goals, the birth date and the last activity are the private side (C8): the Owner reads them on their
            // own clients alone.
            var mayCoach = state.Client.MayCoach;
            var last = mayCoach ? lastActivity.GetValueOrDefault(state.Client.Id) : null;
            var plan = state.PlanEnrollmentId is { } enrollmentId ? plans.GetValueOrDefault(enrollmentId) : null;
            return new ClientOverviewRow(
                state.Client.Ref,
                mayCoach ? state.Client.Goals : null,
                state.JoinedOn,
                CoachAttentionPolicy.IsNew(state.JoinedOn, today),
                state.Client.OnboardingStatus,
                CoachAttentionPolicy.Status(state.Flags, state.PlanState),
                state.PlanState,
                // Free names no end on staff screens (SUB-019, T15), though it runs a year and renews.
                plan is { IsHouseFree: true } ? null : state.PlanEndsOn,
                state.Flags,
                last?.Kind,
                last?.AtUtc,
                state.TrainingIncluded ? Days(state.Sessions, recentFrom, CoachAttentionPolicy.RecentDays) : null,
                mayCoach ? state.Client.BirthDate : null,
                CoachAttentionPolicy.PlanStatus(state.Flags, state.PlanState),
                plan,
                state.OtherPlanCount,
                state.PlanPausedSince,
                scope.FeaturesToday(state.Client.Id),
                CoachAttentionPolicy.Rank(Items(state)),
                last?.Title,
                lastCheckIns.TryGetValue(state.Client.Id, out var sentAtUtc) ? sentAtUtc : null,
                state.Signals.SessionsLeft,
                state.Client.OwnCoachToday,
                state.Client.Trainee,
                HouseTierReader.ToTraineeTier(state.Client.Tier),
                traineeWeeks.GetValueOrDefault(state.Client.Id));
        }).ToArray();
        return new ClientOverviewView(
            today,
            recentFrom,
            today.AddDays(1),
            rows,
            CoachAttentionPolicy.Key,
            CoachAttentionPolicy.Version,
            TrainingAttentionPolicy.Key,
            TrainingAttentionPolicy.Version);
    }

    /// <summary>
    /// One client's page (C3): the same state, status and attention items the list and Today derive,
    /// for the one client, plus the workspace calendar week's sessions, scheduled and completed, day by
    /// day, while training is in the plan (Today no longer counts the week, critique B4b).
    /// </summary>
    public async Task<ClientProfileOverviewView?> GetClientAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        var scope = await LoadScopeAsync(clientProfileId, cancellationToken);
        if (scope.Clients.Count == 0)
        {
            return null;
        }

        var today = scope.Calendar.Today;
        var weekFrom = StartOfWeek(today, scope.Calendar.WeekStartsOn);
        var states = await LoadStatesAsync(
            scope,
            Earliest(today.AddDays(-TrainingAttentionPolicy.MissedLookbackDays), weekFrom),
            Latest(today.AddDays(1), weekFrom.AddDays(7)),
            endedFrom: null,
            cancellationToken);
        var state = states.Single();
        // The last activity and the last workout are the private side (C8): the Owner reads another coach's client's
        // plan, attention counts and week of sessions, not what they did.
        LastActivity? last = null;
        if (state.Client.MayCoach)
        {
            var (lastActivity, _) = await LoadLastActivityAsync(scope, cancellationToken);
            last = lastActivity.GetValueOrDefault(state.Client.Id);
        }

        var planName = state.RunningPlanName ?? await ReadPlanNameAsync(state.EndedPlan?.EnrollmentId, cancellationToken);
        var lastWorkout = state.TrainingIncluded && state.Client.MayCoach
            ? await LoadLastWorkoutAsync(scope, state.Client.Id, cancellationToken)
            : null;

        var days = Days(state.Sessions, weekFrom, 7);
        var traineeWeeks = await ReadTraineeWeeksAsync(scope, states, weekFrom, weekFrom.AddDays(7), cancellationToken);
        return new ClientProfileOverviewView(
            today,
            state.Client.Ref,
            state.JoinedOn,
            CoachAttentionPolicy.IsNew(state.JoinedOn, today),
            CoachAttentionPolicy.Status(state.Flags, state.PlanState),
            state.PlanState,
            state.PlanEndsOn,
            planName,
            CoachAttentionPolicy.Rank(Items(state)),
            last?.Kind,
            last?.AtUtc,
            lastWorkout,
            state.TrainingIncluded
                ? new CoachWeekView(
                    weekFrom,
                    weekFrom.AddDays(7),
                    days.Sum(day => day.Scheduled),
                    days.Sum(day => day.Completed),
                    days)
                : null,
            CoachAttentionPolicy.Key,
            CoachAttentionPolicy.Version,
            TrainingAttentionPolicy.Key,
            TrainingAttentionPolicy.Version,
            traineeWeeks.GetValueOrDefault(state.Client.Id));
    }

    /// <summary>
    /// Each listed trainee's week (CLI-013, the trainee fix plan's CX14e), for the trainees whose plan includes Training
    /// today, as the row's sessions are read: how many workouts they finished on <c>[from, toExclusive)</c>, each on the day
    /// it was done (TRN-035), for any staff who reads the row (an activity count, the business side); and the starter they
    /// follow, its sessions done and in all, for those the caller may coach alone (the private side). One read counts every
    /// trainee's workouts, and one reads the starters only when the caller may coach one of them, whatever their number;
    /// none outside the house, where nobody is a trainee, and none with no trainee listed.
    /// </summary>
    private async Task<Dictionary<Guid, TraineeWeekView>> ReadTraineeWeeksAsync(
        Scope scope,
        IReadOnlyList<ClientState> states,
        DateOnly from,
        DateOnly toExclusive,
        CancellationToken cancellationToken)
    {
        Guid[] trainees = [.. states
            .Where(state => state.Client.Trainee && state.TrainingIncluded)
            .Select(state => state.Client.Id)];
        if (trainees.Length == 0)
        {
            return [];
        }

        // A workout discarded or removed (ADR 0042) is out of the trainee's record, and of the count with it.
        var workouts = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => trainees.Contains(item.ClientProfileId) &&
                           item.Status == WorkoutExecutionStatus.Completed &&
                           item.RemovedAtUtc == null &&
                           item.StartedOn >= from &&
                           item.StartedOn < toExclusive)
            .GroupBy(item => item.ClientProfileId)
            .Select(group => new { ClientProfileId = group.Key, Count = group.Count() })
            .TagWith(TraineeWeekTag)
            .ToDictionaryAsync(item => item.ClientProfileId, item => item.Count, cancellationToken);

        // The live follow (one a trainee at most, UX_StarterFollows_OneLive), named as its version is, with the version's
        // sessions in all and those a finished workout of this follow did, as the trainee's own starter read counts them.
        var coached = scope.MayCoach(trainees);
        var starters = coached.Length == 0
            ? []
            : await (
                    from follow in dbContext.StarterFollows.AsNoTracking()
                    join version in dbContext.ProgramTemplateVersions.AsNoTracking()
                        on new { follow.TenantId, Id = follow.TemplateVersionId } equals new { version.TenantId, version.Id }
                    where coached.Contains(follow.ClientProfileId) && follow.EndedAtUtc == null
                    select new
                    {
                        follow.ClientProfileId,
                        version.NameSnapshot,
                        SessionCount = dbContext.ProgramTemplateSessions.Count(session =>
                            dbContext.ProgramTemplateWeeks.Any(week =>
                                week.TenantId == session.TenantId &&
                                week.Id == session.TemplateWeekId &&
                                week.TemplateVersionId == follow.TemplateVersionId)),
                        DoneCount = dbContext.ProgramTemplateSessions.Count(session =>
                            dbContext.ProgramTemplateWeeks.Any(week =>
                                week.TenantId == session.TenantId &&
                                week.Id == session.TemplateWeekId &&
                                week.TemplateVersionId == follow.TemplateVersionId) &&
                            dbContext.WorkoutExecutions.Any(workout =>
                                workout.StarterFollowId == follow.Id &&
                                workout.SourceTemplateSessionId == session.Id &&
                                workout.Status == WorkoutExecutionStatus.Completed)),
                    })
                .TagWith(TraineeWeekTag)
                .ToDictionaryAsync(
                    item => item.ClientProfileId,
                    item => new TraineeWeekStarterView(item.NameSnapshot, item.DoneCount, item.SessionCount),
                    cancellationToken);
        return trainees.ToDictionary(
            id => id,
            id => new TraineeWeekView(starters.GetValueOrDefault(id), workouts.GetValueOrDefault(id)));
    }

    // ---------- scope and per-client state ----------

    /// <summary>
    /// The caller's clients (ADR 0026: a Coach's own, every one for the Owner; never a former client),
    /// or just <paramref name="onlyClientProfileId"/> when that one is among them, the workspace
    /// calendar, and every client's access decisions from one batched evaluation.
    /// </summary>
    private async Task<Scope> LoadScopeAsync(Guid? onlyClientProfileId, CancellationToken cancellationToken)
    {
        var calendar = await WorkspaceCalendarReader.ReadAsync(
            dbContext,
            clock,
            tenantContext.TenantId,
            cancellationToken);
        var query = dbContext.ClientProfiles.AsNoTracking().Where(client => client.ReleasedAtUtc == null);
        if (onlyClientProfileId is { } clientProfileId)
        {
            query = query.Where(client => client.Id == clientProfileId);
        }

        if (await coachClientScope.RestrictedCoachUserIdAsync(cancellationToken) is { } coachUserId)
        {
            query = query.Where(client => client.AssignedCoachUserId == coachUserId);
        }

        // Whom the caller coaches (C8): a Coach every client here, the Owner their own. Of the others the Owner reads
        // the business side alone: the plan, payments, renewals, sessions and the counts, never what opens the private side.
        // A left join keeps a client waiting for a coach (CLI-012) in the Owner's scope, coached by nobody: with no
        // caller, nobody's equality must not match them either, as a null on both sides would.
        var staffUserId = await coachClientScope.StaffUserIdAsync(cancellationToken);
        var clients = await (
            from client in query
            join coach in dbContext.Users.AsNoTracking() on client.AssignedCoachUserId equals coach.Id into coaches
            from coach in coaches.DefaultIfEmpty()
            orderby client.LastName, client.FirstName, client.Id
            select new ScopedClient(
                client.Id,
                client.FirstName,
                client.LastName,
                client.Goals,
                client.AssignedCoachUserId,
                coach == null ? null : coach.DisplayName,
                client.CreatedAtUtc,
                client.IsCoachBlocked,
                client.OnboardingStatus,
                client.BirthDate,
                client.Version,
                client.IsSelfDirected,
                staffUserId != null && client.AssignedCoachUserId == staffUserId))
            .ToListAsync(cancellationToken);
        var access = await featureAccessService.EvaluateManyAsync(
            tenantContext.TenantId,
            [.. clients.Select(client => client.Id)],
            cancellationToken);
        // A trainee on Max is coached while Max grants (CLI-026 as notes plan N9c5 amends it), and their own coach again
        // the house's day it stops: one read of the house's plans for every trainee in scope, from the decisions just
        // made, and none outside the house or with no trainee in scope. Each trainee keeps the tier read (T15), which
        // the list row and This month's trainees' line say.
        Guid[] trainees = calendar.IsHouse
            ? [.. clients.Where(client => client.IsSelfDirected).Select(client => client.Id)]
            : [];
        if (trainees.Length > 0)
        {
            var tiers = await houseTiers.TiersAsync(trainees, access, calendar.Today, cancellationToken);
            clients = [.. clients.Select(client => client.IsSelfDirected
                ? client with
                {
                    Trainee = true,
                    Tier = tiers.GetValueOrDefault(client.Id),
                    OwnCoachToday = !HouseTierRule.CoachesTheTrainee(tiers.GetValueOrDefault(client.Id)),
                }
                : client)];
        }

        return new Scope(
            calendar,
            TimeZoneInfo.FindSystemTimeZoneById(calendar.TimeZoneId),
            currentUser.UserId ?? Guid.Empty,
            await coachClientScope.IsOwnerAsync(cancellationToken),
            clients,
            access);
    }

    /// <summary>
    /// Everything the attention rule and the status read about each client, with the sessions of
    /// <c>[sessionsFrom, sessionsTo)</c> for clients whose plan includes training. With
    /// <paramref name="endedFrom"/> (Today's alone), also each lapsed client's plan that ran out on or after that
    /// day, for Ended, not renewed (critique B4b), read with the plans' ends at no extra query.
    /// </summary>
    private async Task<IReadOnlyList<ClientState>> LoadStatesAsync(
        Scope scope,
        DateOnly sessionsFrom,
        DateOnly sessionsTo,
        DateOnly? endedFrom,
        CancellationToken cancellationToken)
    {
        var today = scope.Calendar.Today;
        var training = scope.Allowed(CoachingFeature.Training);
        var checkIns = scope.Allowed(CoachingFeature.CheckIns);
        var messaging = scope.Allowed(CoachingFeature.Messaging);
        var sessionsOpen = scope.Allowed(CoachingFeature.Sessions).ToHashSet();

        // What the plan reads as (SES-010): beside a coaching plan that ran out, as it would with no pack.
        var coachingPlanRanOut = await ReadCoachingPlansRunOutAsync(scope, today, cancellationToken);
        var planDecisions = scope.Clients.ToDictionary(
            client => client.Id,
            client => CoachingPlanRunOut.PlanDecisions(scope.Access[client.Id], coachingPlanRanOut.Contains(client.Id)));
        var endedPlans = scope.Clients
            .Select(client => (client.Id, Plan: RenewalEligibility.EndedPlan(planDecisions[client.Id])))
            .Where(item => item.Plan is not null)
            .ToDictionary(item => item.Id, item => item.Plan!);

        var checkInRows = await ReadCheckInsAsync(checkIns, today, cancellationToken);
        var chats = await ReadChatsAsync(scope.CallerUserId, messaging, cancellationToken);
        var renewals = await ReadRenewalRequestsAsync([.. endedPlans.Keys], today, cancellationToken);
        var planAsks = await ReadOpenPlanAsksAsync(scope, cancellationToken);
        var plans = await ReadPlanEndsAsync(scope.Ids, today, endedFrom, cancellationToken);
        // The program, its weeks and where the lifts stand are the private side (C8): read for the clients the caller
        // coaches alone, so Week not shared, No program and Weights to apply are raised only for them.
        var coachedTraining = scope.MayCoach(training);
        var blocks = await ReadOpenBlocksAsync(coachedTraining, today, cancellationToken);
        var sessions = await ReadSessionsAsync(training, sessionsFrom, sessionsTo, cancellationToken);
        var lastStarts = await ReadLastWorkoutStartsAsync(training, cancellationToken);
        var latestPrograms = await ReadLatestProgramsAsync(coachedTraining, cancellationToken);
        // Weights to apply (notes plan N6d): the answers the client's Training tab lists, for every client at once, from
        // the lifts' last weeks (the workouts before them too only where those cannot settle the typo guard).
        var standings = await LiftStandingsReader.ReadRecentAsync(dbContext, clock.UtcNow, coachedTraining, cancellationToken);

        return scope.Clients.Select(client =>
        {
            var decisions = planDecisions[client.Id];
            var planState = CoachAttentionPolicy.PlanState(decisions);
            var trainingIncluded = training.Contains(client.Id);
            var clientSessions = sessions[client.Id].ToArray();
            DateOnly? lastWorkoutOn = lastStarts.TryGetValue(client.Id, out var startedAtUtc)
                ? scope.LocalDate(startedAtUtc)
                : null;
            var missed = trainingIncluded
                ? TrainingAttentionPolicy.MissedSinceLastWorkout(
                    clientSessions.Select(session => new AttentionSession(session.ScheduledDate, session.Workout)),
                    lastWorkoutOn,
                    today)
                : 0;
            var clientBlocks = blocks[client.Id].ToArray();
            var weekToShare = TrainingAttentionPolicy.WeekToShare(
                clientBlocks.Where(row => row.Week is not null).Select(row => row.Week!),
                today);
            var clientCheckIns = checkInRows[client.Id].ToArray();
            var checkIn = clientCheckIns
                .Where(item => item.Status == CheckInResponseStatus.Submitted && item.SubmittedAtUtc is not null)
                .Select(item => new WaitingCheckIn(item.ClientProfileId, item.AssignmentId, item.SubmittedAtUtc!.Value))
                .OrderBy(item => item.SubmittedAtUtc)
                .ToArray();
            var late = clientCheckIns
                .Where(item => CheckInAttentionPolicy.IsOverdue(item.DueDate, item.Status, checkIns.Contains(client.Id), today))
                .OrderBy(item => item.DueDate)
                .ThenBy(item => item.AssignmentId)
                .ToArray();
            var clientChats = chats[client.Id].ToArray();
            var conversations = clientChats
                .Where(item => item.UnreadCount > 0 && item.OldestUnreadAtUtc is not null)
                .Select(item => new UnreadConversation(
                    item.ClientProfileId,
                    item.ConversationId,
                    item.UnreadCount,
                    item.OldestUnreadAtUtc!.Value))
                .OrderBy(item => item.OldestUnreadAtUtc)
                .ToArray();
            // Only the client's own coach messages them, while messaging is in the plan (CLI-013, ADR 0026).
            var canMessage = client.CoachUserId == scope.CallerUserId && messaging.Contains(client.Id);
            endedPlans.TryGetValue(client.Id, out var endedPlan);
            var renewal = endedPlan is null
                ? null
                : renewals[client.Id]
                    .Where(item => item.RequestedOn >= endedPlan.AskOpenedOn)
                    .MaxBy(item => item.RequestedAtUtc);
            // BEB-7 (the owner's decision of 2026-10-19): only a paid plan covers days, so a renewal still
            // waiting for payment neither moves the plan's end nor quiets Ending soon; it is counted instead,
            // for the item to ask for the payment. With nothing paid, the unpaid plan still names the plan.
            var livePlans = plans[client.Id].Where(item => !item.Ended).ToArray();

            // A pack runs beside a plan (ADR 0038): it says when the client's plan ends only with no coaching plan
            // left, so 90 days of sessions never hide a plan ending soon, and never once one ran out (SES-010).
            // The house's Free runs beside every plan (SUB-019): it names the plan only with nothing else left, a pack
            // included, so a year of Free never hides a plan or a pack that ends sooner.
            var coachingPlans = livePlans.Where(item => item is { IsSessionPack: false, IsHouseFree: false }).ToArray();
            var besideFree = livePlans.Where(item => !item.IsHouseFree).ToArray();
            var namingPlans = coachingPlans.Length > 0 || planState == ClientPlanState.Ended
                ? coachingPlans
                : besideFree.Length > 0 ? besideFree : livePlans;
            var runningPlan = namingPlans.Where(item => item.Paid).MaxBy(item => item.EndDateExclusive)
                ?? namingPlans.MaxBy(item => item.EndDateExclusive);
            var unpaidRenewals = runningPlan is { Paid: true }
                ? namingPlans
                    .Where(item => !item.Paid && item.EndDateExclusive > runningPlan.EndDateExclusive)
                    .OrderBy(item => item.StartDate)
                    .ToArray()
                : [];
            // A pause has no end of its own (SUB-006), so the list says since when the plan covering today was
            // paused, and only while the plan is paused: another plan's pause is not this client's status.
            var pausedAtUtc = planState == ClientPlanState.Paused
                ? livePlans.Where(item => item.StartDate <= today).Min(item => item.PausedAtUtc)
                : null;

            // The client's balance (SES-008), said only while sessions are in today's plan: what is left on the packs
            // paid for and not over, one still to come included, so a pack already paid for quiets the item. A paused
            // pack takes no session (SES-006), and one waiting for payment holds none until it is paid.
            var paidPacks = sessionsOpen.Contains(client.Id)
                ? livePlans.Where(item => item is { IsSessionPack: true, Paid: true, PausedAtUtc: null }).ToArray()
                : [];
            var lastPack = paidPacks.MaxBy(item => item.EndDateExclusive);
            var unpaidPacks = paidPacks.Length > 0
                ? livePlans
                    .Where(item => item is { IsSessionPack: true, Paid: false })
                    .OrderBy(item => item.StartDate)
                    .ThenBy(item => item.EnrollmentId)
                    .ToArray()
                : [];
            // Between programs, No program names the latest one not cancelled (CLI-018).
            Guid? lastProgramId = clientBlocks.Length == 0 && latestPrograms.TryGetValue(client.Id, out var latest)
                ? latest
                : null;
            var joinedOn = scope.LocalDate(client.CreatedAtUtc);
            // A lift counts while its answer still writes a weight (STR-020), as the Training tab's Weights to apply
            // lists it: once applied, or held at each set's own weight (a running workout, a likely typo, last done more
            // than 14 days ago), it writes nothing and goes; a session that starts hands the lift to its next one.
            var toApply = trainingIncluded
                ? standings[client.Id].Where(view => LastTimeStepRule.SetsToApply(view.Standing).Count > 0).ToArray()
                : [];

            // Ended, not renewed (critique B4b, CLI-020): the whole plan has lapsed and its plan that ran out last did
            // so lately; SUB-014's ended plan when there is one, as the client's Ask to renew and Needs you name it.
            // A plan booked after it and waiting for payment is named to record its payment instead of renewing.
            // Beside a coaching plan that ran out a pack names neither (SES-010), unless the coaching plan is too old
            // to list and no pack is left: a client between packs still shows for the one that just ended.
            // A self-directed trainee raises nothing on Today (CLI-026): no line here either, on Max included. A pass of
            // the house is asked for by the trainee, never chased by its staff.
            EndedNotRenewed? notRenewed = null;
            if (endedFrom is not null && !client.IsSelfDirected && CoachAttentionPolicy.IsLapsed(decisions))
            {
                var beside = coachingPlanRanOut.Contains(client.Id);
                var ranOut = plans[client.Id].Where(item => item.Ended).ToArray();
                var counted = beside ? ranOut.Where(item => !item.IsSessionPack).ToArray() : ranOut;
                var lapsed = endedPlan is { } ended
                    ? counted.FirstOrDefault(item => item.EnrollmentId == ended.EnrollmentId)
                    : counted.MaxBy(item => (item.EndDateExclusive, item.EnrollmentId));
                if (lapsed is null && beside && !livePlans.Any(item => item.IsSessionPack))
                {
                    lapsed = ranOut.MaxBy(item => (item.EndDateExclusive, item.EnrollmentId));
                }

                if (lapsed is not null && CoachAttentionPolicy.EndedLately(lapsed.EndDateExclusive.AddDays(-1), today))
                {
                    notRenewed = new EndedNotRenewed(
                        lapsed.EnrollmentId,
                        lapsed.PlanName,
                        lapsed.EndDateExclusive.AddDays(-1),
                        (beside ? coachingPlans : livePlans)
                            .Where(item => !item.Paid)
                            .OrderBy(item => item.StartDate)
                            .ThenBy(item => item.EnrollmentId)
                            .FirstOrDefault()?.EnrollmentId);
                }
            }

            // A trainee on Max raises what a coach's client does (notes plan N9c5), but a plan of the house is never
            // chased on Today, whatever the tier: no house trainee's plan end or renewal ask reaches the rule, so Plan
            // ending soon, whose Renew is the staff's generic route, never asks the staff to book Max outside its places.
            var signals = new ClientAttentionSignals(
                checkIn.Length,
                conversations.Sum(item => item.Count),
                client.IsSelfDirected ? null : renewal?.RequestedOn,
                client.IsSelfDirected ? null : runningPlan?.EndDateExclusive.AddDays(-1),
                weekToShare is not null,
                missed,
                trainingIncluded && client.MayCoach && clientBlocks.Length == 0,
                joinedOn,
                late.Length,
                lastPack is null ? null : paidPacks.Sum(item => item.SessionsLeft),
                lastPack?.EndDateExclusive.AddDays(-1),
                toApply.Length,
                client.OwnCoachToday,
                planAsks.TryGetValue(client.Id, out var planAsk),
                planAsk?.MoneySentAtUtc is not null);
            return new ClientState(
                client,
                joinedOn,
                planState,
                runningPlan?.EndDateExclusive.AddDays(-1) ?? endedPlan?.LastDay,
                runningPlan?.EnrollmentId,
                runningPlan?.PlanName,
                unpaidRenewals.Length,
                unpaidRenewals.FirstOrDefault()?.EnrollmentId,
                endedPlan,
                CoachAttentionPolicy.Flags(signals, planState, today),
                signals,
                checkIn.FirstOrDefault(),
                checkIn.LastOrDefault(),
                conversations.FirstOrDefault(),
                renewal,
                weekToShare,
                lastWorkoutOn,
                trainingIncluded,
                clientSessions,
                lastProgramId,
                late.FirstOrDefault(),
                canMessage,
                canMessage
                    ? clientChats.OrderBy(item => item.ConversationId).Select(item => (Guid?)item.ConversationId).FirstOrDefault()
                    : null,
                pausedAtUtc is { } pausedAt ? scope.LocalDate(pausedAt) : null,
                livePlans.Count(item => item.EnrollmentId != runningPlan?.EnrollmentId && !item.IsHouseFree),
                notRenewed,
                runningPlan is { IsSessionPack: true },
                unpaidPacks.Length,
                unpaidPacks.FirstOrDefault()?.EnrollmentId ?? lastPack?.EnrollmentId,
                toApply.Count(view => view.Standing.Outcome == LiftStandingOutcome.StepUp),
                toApply.Length == 0 ? null : toApply.Min(view => view.SessionDate),
                planAsk);
        }).ToArray();
    }

    /// <summary>One queue item for each kind the client raised, with what its one-tap action needs.</summary>
    private static IEnumerable<CoachAttentionItemView> Items(ClientState state) =>
        state.Flags.Where(kind => kind != CoachAttentionKind.SessionsRunningOut || !state.PackEndsAsPlan).Select(kind => kind switch
        {
            // The oldest waiting sets the rank; the newest is what the coach may not have seen yet (CLIENT-19).
            CoachAttentionKind.CheckInToReview => Item(kind, state, since: state.OldestCheckIn?.SubmittedAtUtc,
                count: state.Signals.CheckInsToReview,
                subjectId: state.Client.MayCoach ? state.OldestCheckIn?.AssignmentId : null,
                newestAt: state.NewestCheckIn?.SubmittedAtUtc),
            CoachAttentionKind.UnreadMessages => Item(kind, state, since: state.OldestUnread?.OldestUnreadAtUtc,
                count: (int)Math.Min(int.MaxValue, state.Signals.UnreadMessages),
                subjectId: state.OldestUnread?.ConversationId),
            CoachAttentionKind.RenewalRequested => Item(kind, state, since: state.Renewal?.RequestedAtUtc,
                date: state.EndedPlan?.LastDay, subjectId: state.EndedPlan?.EnrollmentId),
            CoachAttentionKind.PlanEndingSoon => Item(kind, state, date: state.PlanEndsOn,
                count: state.UnpaidRenewals > 0 ? state.UnpaidRenewals : null,
                subjectId: state.FirstUnpaidRenewalId ?? state.RunningEnrollmentId,
                sessionsLeft: state.PackEndsAsPlan ? state.Signals.SessionsLeft : null),
            CoachAttentionKind.SessionsRunningOut => Item(kind, state, date: state.Signals.SessionsLastDay,
                count: state.UnpaidPacks > 0 ? state.UnpaidPacks : null,
                subjectId: state.PackToActOn,
                sessionsLeft: state.Signals.SessionsLeft),
            CoachAttentionKind.WeekNotShared => Item(kind, state, date: state.WeekToShare?.StartsOn,
                weekNumber: state.WeekToShare?.WeekNumber, subjectId: state.WeekToShare?.MesocycleId),
            // The count is business (C8's sessions done); the day of the last workout is the private side.
            CoachAttentionKind.MissedSessions => Item(kind, state,
                date: state.Client.MayCoach ? state.LastWorkoutOn : null,
                count: state.Signals.MissedSinceLastWorkout),
            CoachAttentionKind.NoProgram => Item(kind, state, date: state.JoinedOn, subjectId: state.LastProgramId),
            CoachAttentionKind.NoPlan => Item(kind, state, date: state.JoinedOn),
            // The oldest overdue sets the day; Remind opens the caller's own chat, which only their own coach has
            // while messaging is in the plan (decided once, as CanMessage).
            CoachAttentionKind.CheckInOverdue => Item(kind, state, date: state.OldestOverdue?.DueDate,
                count: state.Signals.CheckInsOverdue, subjectId: state.CanMessage ? state.ChatId : null),
            // The soonest workout a weight waits for sets the order among clients (CoachAttentionPolicy.Rank).
            CoachAttentionKind.WeightsToApply => Item(kind, state, date: state.WeightsNextOn,
                count: state.Signals.WeightsToApply, stepUps: state.WeightsStepUp),
            // A plan's money is the business side (CLI-013): every caller who reaches the trainee acts on it.
            CoachAttentionKind.PlanAskMoneySent or CoachAttentionKind.PlanAskWaiting => Item(kind, state,
                since: state.PlanAsk?.MoneySentAtUtc ?? state.PlanAsk?.AskedAtUtc,
                date: state.PlanAsk?.AskedOn,
                subjectId: state.PlanAsk?.AskId),
            _ => throw new InvalidOperationException($"Unknown attention kind {kind}."),
        });

    private static CoachAttentionItemView Item(
        CoachAttentionKind kind,
        ClientState state,
        DateTimeOffset? since = null,
        DateOnly? date = null,
        int? count = null,
        int? weekNumber = null,
        Guid? subjectId = null,
        DateTimeOffset? newestAt = null,
        int? sessionsLeft = null,
        int? stepUps = null) =>
        new(kind, state.Client.Ref, since, date, count, weekNumber, subjectId, newestAt, state.CanMessage, sessionsLeft,
            stepUps);

    private static SessionDayCountView[] Days(IEnumerable<SessionRow> sessions, DateOnly from, int dayCount)
    {
        var byDate = sessions
            .Where(session => session.ScheduledDate >= from && session.ScheduledDate < from.AddDays(dayCount))
            .ToLookup(session => session.ScheduledDate);
        return Enumerable.Range(0, dayCount)
            .Select(offset => from.AddDays(offset))
            .Select(date => new SessionDayCountView(
                date,
                byDate[date].Count(),
                byDate[date].Count(session => session.Workout == WorkoutExecutionStatus.Completed)))
            .ToArray();
    }

    // ---------- Today's This month and plan lists (critique B4b, CLI-020) ----------

    /// <summary>Each client whose running plan raised the ending-soon flag, the soonest end first.</summary>
    private static CoachPlanEndingView[] PlansEndingSoon(IEnumerable<ClientState> states) =>
        [.. states
            .Where(state => state.Flags.Contains(CoachAttentionKind.PlanEndingSoon) &&
                            state.RunningEnrollmentId is not null &&
                            state.PlanEndsOn is not null)
            .Select(state => new CoachPlanEndingView(
                state.Client.Ref,
                state.RunningEnrollmentId!.Value,
                state.RunningPlanName ?? string.Empty,
                state.PlanEndsOn!.Value,
                state.FirstUnpaidRenewalId,
                state.CanMessage,
                state.ChatId))
            .OrderBy(row => row.LastDay)
            .ThenBy(row => row.Client.LastName, StringComparer.OrdinalIgnoreCase)
            .ThenBy(row => row.Client.FirstName, StringComparer.OrdinalIgnoreCase)
            .ThenBy(row => row.Client.ClientProfileId)];

    /// <summary>
    /// Each lapsed client whose plan ran out lately, the latest end first. Only the owner ends a client's coaching
    /// (ADR 0027), so only the owner's rows carry the client's version it asks for.
    /// </summary>
    private static CoachPlanEndedView[] PlansEndedNotRenewed(Scope scope, IEnumerable<ClientState> states) =>
        [.. states
            .Where(state => state.NotRenewed is not null)
            .Select(state => new CoachPlanEndedView(
                state.Client.Ref,
                state.NotRenewed!.EnrollmentId,
                state.NotRenewed.PlanName,
                state.NotRenewed.LastDay,
                state.NotRenewed.UnpaidPlanId,
                state.Renewal?.RequestedOn,
                scope.IsOwner ? state.Client.Version : null))
            .OrderByDescending(row => row.LastDay)
            .ThenBy(row => row.Client.LastName, StringComparer.OrdinalIgnoreCase)
            .ThenBy(row => row.Client.FirstName, StringComparer.OrdinalIgnoreCase)
            .ThenBy(row => row.Client.ClientProfileId)];

    /// <summary>
    /// This month: money received by money received v1 (SUB-016) in the workspace's calendar month, the clients
    /// whose plan runs today, the 1-on-1 sessions held (SES-008), and for the owner alone the team with each member's
    /// clients. The owner reads every receipt and session of the workspace; anyone else only the receipts that count
    /// for them and the sessions they held, and no team.
    /// </summary>
    private async Task<CoachMonthView> LoadMonthAsync(
        Scope scope,
        IReadOnlyList<ClientState> states,
        CancellationToken cancellationToken)
    {
        var (from, toExclusive) = MoneyReceivedPolicy.MonthOf(scope.Calendar.Today);
        Guid? countsFor = scope.IsOwner ? null : scope.CallerUserId;
        var (readFromUtc, readToUtc) = MoneyReceivedPolicy.ReadWindowUtc(from, toExclusive, scope.TimeZone);
        var payments = await MonthReads.ReceiptsAsync(
            dbContext,
            countsFor,
            readFromUtc,
            readToUtc,
            MoneyReceivedTag,
            cancellationToken);
        var received = MoneyReceivedPolicy.Totals(payments, from, toExclusive, scope.TimeZone, countsFor);

        // Any feature granted, a pack's included: SES-010 changes what a plan reads as, not who is being coached today.
        var active = states
            .Where(state => scope.FeaturesToday(state.Client.Id).Length > 0)
            .Select(state => state.Client.Id)
            .ToHashSet();
        var held = await MonthReads.SessionsHeld(dbContext, countsFor, from, toExclusive)
            .TagWith(SessionsHeldTag)
            .CountAsync(cancellationToken);
        return new CoachMonthView(
            from,
            toExclusive,
            [.. received.Select(total => new CoachMoneyReceivedView(total.CurrencyCode, total.Amount, total.PaymentCount))],
            active.Count,
            scope.IsOwner ? await ReadCoachesAsync(scope, active, cancellationToken) : null,
            MoneyReceivedPolicy.Key,
            MoneyReceivedPolicy.Version,
            held > 0 || scope.Allowed(CoachingFeature.Sessions).Length > 0 ? held : null,
            CoachTraineeCountsView.Of(
                [.. scope.Clients.Where(client => client.Trainee).Select(client => HouseTierReader.ToTraineeTier(client.Tier))]));
    }

    /// <summary>
    /// The owner's team on This month: every active owner and coach, the owner first, each with their current
    /// clients and how many have a plan running today, counted from the clients already in scope.
    /// </summary>
    private async Task<CoachClientCountView[]> ReadCoachesAsync(
        Scope scope,
        HashSet<Guid> active,
        CancellationToken cancellationToken)
    {
        var tenantId = tenantContext.TenantId;
        var staff = await (
            from membership in dbContext.TenantMemberships.AsNoTracking()
            join user in dbContext.Users.AsNoTracking() on membership.UserId equals user.Id
            where membership.TenantId == tenantId &&
                  membership.Status == MembershipStatus.Active &&
                  (membership.Role == TenantRole.Owner || membership.Role == TenantRole.Coach)
            select new { membership.UserId, user.DisplayName, membership.Role })
            .TagWith(CoachesTag)
            .ToListAsync(cancellationToken);
        var clients = scope.Clients.ToLookup(client => client.CoachUserId);
        return [.. staff
            .OrderBy(member => member.Role == TenantRole.Owner ? 0 : 1)
            .ThenBy(member => member.DisplayName, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(member => member.UserId)
            .Select(member => new CoachClientCountView(
                member.UserId,
                member.DisplayName,
                member.UserId == scope.CallerUserId,
                clients[member.UserId].Count(client => active.Contains(client.Id)),
                clients[member.UserId].Count()))];
    }

    // ---------- signal reads: one query each, over every client in scope ----------

    /// <summary>
    /// The open asks for a plan of the house (SUB-020: no outcome yet) of the trainees in scope (CX02a, D14), each with
    /// when it was asked and when its money was said sent; no Whish name or number. Read in the house alone and only
    /// with a self-directed trainee in scope, blocked ones included, whose ask still waits for a booking's refusal or
    /// a close: one command however many, and none in a coach's space.
    /// </summary>
    private async Task<Dictionary<Guid, OpenPlanAsk>> ReadOpenPlanAsksAsync(
        Scope scope,
        CancellationToken cancellationToken)
    {
        Guid[] trainees = scope.Calendar.IsHouse
            ? [.. scope.Clients.Where(client => client.IsSelfDirected).Select(client => client.Id)]
            : [];
        if (trainees.Length == 0)
        {
            return [];
        }

        var rows = await dbContext.HousePlanAsks.AsNoTracking()
            .Where(ask =>
                trainees.Contains(ask.ClientProfileId) &&
                !dbContext.HousePlanAskOutcomes.Any(outcome => outcome.AskId == ask.Id))
            .Select(ask => new OpenPlanAsk(
                ask.ClientProfileId,
                ask.Id,
                ask.AskedOn,
                ask.AskedAtUtc,
                dbContext.HousePlanTransfers
                    .Where(transfer => transfer.AskId == ask.Id)
                    .Select(transfer => (DateTimeOffset?)transfer.SentAtUtc)
                    .FirstOrDefault()))
            .TagWith(OpenPlanAsksTag)
            .ToListAsync(cancellationToken);
        // A trainee has one open ask at a time (SUB-020, under their record's lock); the newest stands should that break.
        return rows
            .GroupBy(row => row.ClientProfileId)
            .ToDictionary(
                group => group.Key,
                group => group.OrderByDescending(row => row.AskedAtUtc).ThenByDescending(row => row.AskId).First());
    }

    /// <summary>
    /// Which clients with a pack, running or over, had a coaching plan run out (SES-010). Only they can read otherwise,
    /// so a workspace selling no packs pays nothing for it. An access decision cannot say: a renewal booked after the
    /// plan hides its Expired behind PaymentRequired or NotStarted.
    /// </summary>
    private async Task<HashSet<Guid>> ReadCoachingPlansRunOutAsync(
        Scope scope,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        Guid[] withPacks = [.. scope.Clients.Where(client => CoachingPlanRunOut.HasPack(scope.Access[client.Id])).Select(client => client.Id)];
        return withPacks.Length == 0
            ? []
            : await CoachingPlanRunOut.Among(dbContext.ClientEnrollments.AsNoTracking(), today)
                .Where(item => withPacks.Contains(item.ClientProfileId))
                .Select(item => item.ClientProfileId)
                .TagWith(CoachingPlansRunOutTag)
                .ToHashSetAsync(cancellationToken);
    }

    /// <summary>
    /// In one read, the check-ins the attention rule weighs: every sent one waiting for its review, as the
    /// coach's review screen counts them, and every one due in the overdue window (CHK-015) with its response's
    /// status, or none. Only whether and when a response was sent is read, never an answer or what a draft
    /// holds (CHK-012, CHK-013); <see cref="CheckInAttentionPolicy.IsOverdue"/> decides which are overdue.
    /// </summary>
    private async Task<ILookup<Guid, CheckInRow>> ReadCheckInsAsync(
        Guid[] clientIds,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        if (clientIds.Length == 0)
        {
            return Empty<CheckInRow>();
        }

        var (firstDueDay, lastDueDay) = CheckInAttentionPolicy.OverdueDueDays(today);
        var waiting =
            from response in dbContext.CheckInResponses.AsNoTracking()
            join assignment in dbContext.CheckInAssignments.AsNoTracking()
                on new { response.TenantId, Id = response.AssignmentId }
                equals new { assignment.TenantId, assignment.Id }
            where clientIds.Contains(response.ClientProfileId) &&
                  response.Status == CheckInResponseStatus.Submitted &&
                  response.SubmittedAtUtc != null
            select new
            {
                assignment.ClientProfileId,
                AssignmentId = assignment.Id,
                assignment.DueDate,
                Status = (CheckInResponseStatus?)response.Status,
                response.SubmittedAtUtc,
            };
        var due =
            from assignment in dbContext.CheckInAssignments.AsNoTracking()
            where clientIds.Contains(assignment.ClientProfileId) &&
                  assignment.DueDate >= firstDueDay &&
                  assignment.DueDate <= lastDueDay
            from response in dbContext.CheckInResponses.AsNoTracking()
                .Where(response => response.TenantId == assignment.TenantId && response.AssignmentId == assignment.Id)
                .DefaultIfEmpty()
            select new
            {
                assignment.ClientProfileId,
                AssignmentId = assignment.Id,
                assignment.DueDate,
                Status = response == null ? null : (CheckInResponseStatus?)response.Status,
                SubmittedAtUtc = response == null ? null : response.SubmittedAtUtc,
            };

        // A sent check-in due in the window comes from both halves; it is the same row.
        return (await waiting.Concat(due).ToListAsync(cancellationToken))
            .DistinctBy(item => item.AssignmentId)
            .Select(item => new CheckInRow(
                item.ClientProfileId,
                item.AssignmentId,
                item.DueDate,
                item.Status,
                item.SubmittedAtUtc))
            .ToLookup(item => item.ClientProfileId);
    }

    /// <summary>
    /// The caller's own chats with these clients, each with its unread messages counted as the Messages badge
    /// counts messages: written by the client, past the caller's read cursor and not removed, in a thread the
    /// caller still coaches. A chat with nothing unread is here too, for Remind to open (critique B4a). A chat
    /// the caller marked unread (MSG-022) counts in the badge but holds no message to tell of, so it counts
    /// none here. Chats stay private (ADR 0026), so an Owner never sees another coach's conversation here,
    /// nor their own old thread with a client they handed to a coach (COACH-13).
    /// </summary>
    private async Task<ILookup<Guid, CallerChat>> ReadChatsAsync(
        Guid callerUserId,
        Guid[] clientIds,
        CancellationToken cancellationToken) =>
        clientIds.Length == 0
            ? Empty<CallerChat>()
            : (await (
                from participant in dbContext.ConversationParticipants.AsNoTracking()
                join conversation in dbContext.Conversations.AsNoTracking()
                    on new { participant.TenantId, Id = participant.ConversationId }
                    equals new { conversation.TenantId, conversation.Id }
                where participant.UserId == callerUserId &&
                      participant.Role == ConversationParticipantRole.Coach &&
                      conversation.CoachUserId == callerUserId &&
                      clientIds.Contains(conversation.ClientProfileId) &&
                      dbContext.ClientProfiles.Any(client =>
                          client.Id == conversation.ClientProfileId &&
                          client.AssignedCoachUserId == callerUserId)
                select new CallerChat(
                    conversation.ClientProfileId,
                    conversation.Id,
                    dbContext.Messages.LongCount(message =>
                        message.TenantId == participant.TenantId &&
                        message.ConversationId == participant.ConversationId &&
                        message.SenderUserId != callerUserId &&
                        message.DeletedAtUtc == null &&
                        message.Sequence > participant.LastReadSequence),
                    dbContext.Messages
                        .Where(message =>
                            message.TenantId == participant.TenantId &&
                            message.ConversationId == participant.ConversationId &&
                            message.SenderUserId != callerUserId &&
                            message.DeletedAtUtc == null &&
                            message.Sequence > participant.LastReadSequence)
                        .Min(message => (DateTimeOffset?)message.SentAtUtc)))
                .ToListAsync(cancellationToken))
            .ToLookup(item => item.ClientProfileId);

    /// <summary>Renewal requests of clients whose whole plan is still ended (ADR 0029), within the rule's window.</summary>
    private async Task<ILookup<Guid, RenewalAsk>> ReadRenewalRequestsAsync(
        Guid[] clientIds,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        if (clientIds.Length == 0)
        {
            return Empty<RenewalAsk>();
        }

        var floor = today.AddDays(-CoachAttentionPolicy.RenewalRequestDays);
        return (await dbContext.RenewalRequests.AsNoTracking()
                .Where(item => clientIds.Contains(item.ClientProfileId) && item.RequestedOn > floor)
                .Select(item => new RenewalAsk(item.ClientProfileId, item.RequestedOn, item.RequestedAtUtc))
                .ToListAsync(cancellationToken))
            .ToLookup(item => item.ClientProfileId);
    }

    /// <summary>
    /// Plans running now or still to come, each marked paid or not; the latest end of a paid one is the plan's
    /// last covered day (BEB-7). With <paramref name="endedFrom"/>, in the same query, also the plans that ran out
    /// with a last day on or after it, unless cancelled, marked <see cref="PlanEnd.Ended"/> (critique B4b). A pack
    /// carries what is left on it (critique B10c), summed here so a client's balance costs no query of its own.
    /// </summary>
    private async Task<ILookup<Guid, PlanEnd>> ReadPlanEndsAsync(
        Guid[] clientIds,
        DateOnly today,
        DateOnly? endedFrom,
        CancellationToken cancellationToken)
    {
        if (clientIds.Length == 0)
        {
            return Empty<PlanEnd>();
        }

        var plans = dbContext.ClientEnrollments.AsNoTracking().Where(item => clientIds.Contains(item.ClientProfileId));
        plans = endedFrom is { } from
            ? plans.Where(item =>
                (item.EndDateExclusive > today &&
                 (item.Status == EnrollmentStatus.Active ||
                  item.Status == EnrollmentStatus.PendingPayment ||
                  item.Status == EnrollmentStatus.Paused)) ||
                (item.EndDateExclusive <= today &&
                 item.EndDateExclusive > from &&
                 item.Status != EnrollmentStatus.Cancelled))
            : plans.Where(item =>
                item.EndDateExclusive > today &&
                (item.Status == EnrollmentStatus.Active ||
                 item.Status == EnrollmentStatus.PendingPayment ||
                 item.Status == EnrollmentStatus.Paused));
        return (await plans
                .Select(item => new PlanEnd(
                    item.ClientProfileId,
                    item.Id,
                    item.StartDate,
                    item.EndDateExclusive,
                    item.ProductNameSnapshot,
                    item.Status != EnrollmentStatus.PendingPayment,
                    item.Status == EnrollmentStatus.Paused ? item.PausedAtUtc : null,
                    item.EndDateExclusive <= today,
                    item.SessionCountSnapshot != null,
                    item.HouseTier == HouseTier.Free,
                    item.SessionCountSnapshot == null
                        ? 0
                        : dbContext.SessionLedgerEntries
                            .Where(entry => entry.TenantId == item.TenantId && entry.EnrollmentId == item.Id)
                            .Sum(SessionLedger.SignedCount)))
                .ToListAsync(cancellationToken))
            .ToLookup(item => item.ClientProfileId);
    }

    /// <summary>
    /// Blocks running or still to come, each with the weeks the unshared-week rule could flag (a row
    /// with no week when none falls near today). A client with no row has no program.
    /// </summary>
    private async Task<ILookup<Guid, OpenBlockWeek>> ReadOpenBlocksAsync(
        Guid[] clientIds,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        if (clientIds.Length == 0)
        {
            return Empty<OpenBlockWeek>();
        }

        // The rule flags a week with StartsOn + 7 > today and StartsOn <= today + lead.
        var earliestStart = today.AddDays(-6);
        var latestStart = today.AddDays(TrainingAttentionPolicy.UnsharedWeekLeadDays);
        var rows = await (
            from block in dbContext.TrainingMesocycles.AsNoTracking()
            where clientIds.Contains(block.ClientProfileId) &&
                  block.EndDateExclusive > today &&
                  block.Status != MesocycleStatus.Cancelled &&
                  block.Status != MesocycleStatus.Completed
            from week in dbContext.MesocycleWeeks.AsNoTracking()
                .Where(week => week.TenantId == block.TenantId &&
                               week.MesocycleId == block.Id &&
                               week.StartsOn >= earliestStart &&
                               week.StartsOn <= latestStart)
                .DefaultIfEmpty()
            select new
            {
                block.ClientProfileId,
                BlockId = block.Id,
                WeekNumber = (int?)week!.WeekNumber,
                StartsOn = (DateOnly?)week.StartsOn,
                IsPublished = (bool?)week.IsPublished,
            })
            .ToListAsync(cancellationToken);
        return rows.ToLookup(
            row => row.ClientProfileId,
            row => new OpenBlockWeek(row.BlockId, row.WeekNumber is { } number
                ? new AttentionWeek(row.BlockId, number, row.StartsOn!.Value, row.IsPublished!.Value)
                : null));
    }

    /// <summary>
    /// The sessions a client could see in the span: shared weeks of blocks that were not cancelled
    /// (TRN-006, TRN-020), plus any session with a workout, which a later change never withdraws
    /// (ADR 0013). A session in a week not shared yet is neither scheduled nor missed here.
    /// </summary>
    private async Task<ILookup<Guid, SessionRow>> ReadSessionsAsync(
        Guid[] clientIds,
        DateOnly fromDate,
        DateOnly toExclusive,
        CancellationToken cancellationToken) =>
        clientIds.Length == 0
            ? Empty<SessionRow>()
            : (await (
                from session in dbContext.TrainingSessions.AsNoTracking()
                join week in dbContext.MesocycleWeeks.AsNoTracking()
                    on new { session.TenantId, Id = session.MesocycleWeekId }
                    equals new { week.TenantId, week.Id }
                join block in dbContext.TrainingMesocycles.AsNoTracking()
                    on new { week.TenantId, Id = week.MesocycleId }
                    equals new { block.TenantId, block.Id }
                join execution in dbContext.WorkoutExecutions.AsNoTracking()
                    on new { session.TenantId, Id = (Guid?)session.Id }
                    equals new { execution.TenantId, Id = execution.TrainingSessionId }
                    into executions
                from execution in executions.DefaultIfEmpty()
                where clientIds.Contains(block.ClientProfileId) &&
                      session.ScheduledDate >= fromDate &&
                      session.ScheduledDate < toExclusive &&
                      (execution != null || (block.Status != MesocycleStatus.Cancelled && week.IsPublished))
                select new SessionRow(
                    block.ClientProfileId,
                    session.ScheduledDate,
                    execution == null ? null : (WorkoutExecutionStatus?)execution.Status))
                .ToListAsync(cancellationToken))
            .ToLookup(item => item.ClientProfileId);

    /// <summary>
    /// Each client's latest program not cancelled, whatever its dates: the one No program names for a client between
    /// programs (CLI-018), one read for every client at once. Every program is primary (CK_Mesocycles_Phase3Kind) and
    /// two primary programs not cancelled never overlap (EX_Mesocycles_NoPrimaryOverlap), so they never share a start
    /// date and the latest is the one no other starts after; the id only keeps the pick stable.
    /// </summary>
    private async Task<Dictionary<Guid, Guid>> ReadLatestProgramsAsync(
        Guid[] clientIds,
        CancellationToken cancellationToken)
    {
        if (clientIds.Length == 0)
        {
            return [];
        }

        var latest = await (
            from block in dbContext.TrainingMesocycles.AsNoTracking()
            where clientIds.Contains(block.ClientProfileId) &&
                  block.Status != MesocycleStatus.Cancelled &&
                  !dbContext.TrainingMesocycles.Any(later =>
                      later.TenantId == block.TenantId &&
                      later.ClientProfileId == block.ClientProfileId &&
                      later.Status != MesocycleStatus.Cancelled &&
                      later.StartDate > block.StartDate)
            select new { block.ClientProfileId, block.Id, block.StartDate })
            .TagWith(LatestProgramsTag)
            .ToListAsync(cancellationToken);
        return latest
            .GroupBy(item => item.ClientProfileId)
            .ToDictionary(group => group.Key, group => group.MaxBy(item => (item.StartDate, item.Id))!.Id);
    }

    private async Task<Dictionary<Guid, DateTimeOffset>> ReadLastWorkoutStartsAsync(
        Guid[] clientIds,
        CancellationToken cancellationToken) =>
        clientIds.Length == 0
            ? []
            : await dbContext.WorkoutExecutions.AsNoTracking()
                // A workout the client took out of their record (ADR 0042) is no workout to the coach either.
                .Where(item => clientIds.Contains(item.ClientProfileId) && item.RemovedAtUtc == null)
                .GroupBy(item => item.ClientProfileId)
                .Select(group => new { ClientProfileId = group.Key, StartedAtUtc = group.Max(item => item.StartedAtUtc) })
                .ToDictionaryAsync(item => item.ClientProfileId, item => item.StartedAtUtc, cancellationToken);

    // ---------- activity ----------

    /// <summary>
    /// The newest finished workouts and sent check-ins since <paramref name="fromUtc"/>, each read only
    /// while the plan includes it. Weigh-ins stay out: most clients log one every morning, and on the
    /// demo workspace they filled 14 of 20 lines.
    /// </summary>
    private async Task<IReadOnlyList<CoachActivityItemView>> LoadActivityAsync(
        Scope scope,
        DateTimeOffset fromUtc,
        CancellationToken cancellationToken)
    {
        var limit = CoachAttentionPolicy.ActivityLimit;
        // What a self-directed trainee logs is theirs alone (CLI-026): the house's feed would otherwise fill
        // with the workouts of people nobody coaches; one on Max is in their coach's feed while Max grants (notes plan
        // N9c5). The feed is the private side (C8): the Owner reads their own clients' workouts and check-ins, not
        // another coach's.
        var training = scope.CoachedByCaller(scope.Allowed(CoachingFeature.Training));
        var checkIns = scope.CoachedByCaller(scope.Allowed(CoachingFeature.CheckIns));
        var items = new List<CoachActivityItemView>();

        if (training.Length > 0)
        {
            var workouts = await dbContext.WorkoutExecutions.AsNoTracking()
                .Where(item => training.Contains(item.ClientProfileId) &&
                               item.Status == WorkoutExecutionStatus.Completed &&
                               item.CompletedAtUtc >= fromUtc)
                .OrderByDescending(item => item.CompletedAtUtc).ThenByDescending(item => item.Id)
                .Take(limit)
                .Select(item => new FinishedWorkout(
                    item.Id,
                    item.ClientProfileId,
                    // A workout of one's own under its own name, else its session's (TRN-036).
                    item.OwnName ?? item.SessionNameSnapshot,
                    item.StartedAtUtc,
                    item.CompletedAtUtc!.Value))
                .ToListAsync(cancellationToken);
            var records = await ReadRecordsAsync(workouts, cancellationToken);
            items.AddRange(workouts.Select(workout => new CoachActivityItemView(
                CoachActivityKind.WorkoutCompleted,
                scope.Client(workout.ClientProfileId).Ref,
                workout.CompletedAtUtc,
                workout.Id,
                workout.SessionName,
                (int)Math.Max(0, Math.Floor((workout.CompletedAtUtc - workout.StartedAtUtc).TotalSeconds)),
                records[workout.Id].ToArray())));
        }

        if (checkIns.Length > 0)
        {
            var sent = await (
                from response in dbContext.CheckInResponses.AsNoTracking()
                join version in dbContext.CheckInFormVersions.AsNoTracking()
                    on new { response.TenantId, Id = response.FormVersionId }
                    equals new { version.TenantId, version.Id }
                join form in dbContext.CheckInForms.AsNoTracking()
                    on new { version.TenantId, Id = version.FormId }
                    equals new { form.TenantId, form.Id }
                where checkIns.Contains(response.ClientProfileId) &&
                      response.SubmittedAtUtc != null &&
                      response.SubmittedAtUtc >= fromUtc
                orderby response.SubmittedAtUtc descending, response.Id descending
                select new { response.ClientProfileId, response.AssignmentId, response.SubmittedAtUtc, form.Title })
                .Take(limit)
                .ToListAsync(cancellationToken);
            items.AddRange(sent.Select(item => new CoachActivityItemView(
                CoachActivityKind.CheckInSubmitted,
                scope.Client(item.ClientProfileId).Ref,
                item.SubmittedAtUtc!.Value,
                item.AssignmentId,
                item.Title,
                null,
                [])));
        }

        return items
            .OrderByDescending(item => item.OccurredAtUtc)
            .ThenByDescending(item => item.SubjectId)
            .Take(limit)
            .ToArray();
    }

    /// <summary>
    /// The records each workout set (TRN-019), against that client's workouts finished before it
    /// started: the same comparison the client's own history makes.
    /// </summary>
    /// <remarks>
    /// Each workout's records (`StrengthRecords` v2, TRN-019) come from <see cref="WorkoutRecordsReader"/>, the reader the
    /// client's own history uses: the history before the workouts shown is grouped by the database, so the rows read
    /// grow with the feed, never with a client's history (BEB-2), and there is no date floor: a record is the best ever
    /// lifted (ADR 0043). Staff always read a PR's estimate (D6).
    /// </remarks>
    private async Task<ILookup<Guid, CoachActivityRecordView>> ReadRecordsAsync(
        IReadOnlyList<FinishedWorkout> workouts,
        CancellationToken cancellationToken)
    {
        if (workouts.Count == 0)
        {
            return Empty<CoachActivityRecordView>();
        }

        var workoutIds = workouts.Select(item => item.Id).ToArray();
        var sets = await (
            from set in dbContext.WorkoutSetPerformances.AsNoTracking()
            join exercise in dbContext.WorkoutExercisePerformances.AsNoTracking()
                on new { set.TenantId, Id = set.WorkoutExercisePerformanceId }
                equals new { exercise.TenantId, exercise.Id }
            where workoutIds.Contains(exercise.WorkoutExecutionId) && set.IsCompleted
            orderby exercise.Position, exercise.Id, set.Position, set.Id
            select new
            {
                exercise.WorkoutExecutionId,
                exercise.ActualExerciseName,
                Set = new PerformedSet(set.Id, exercise.ActualExerciseId, set.ActualRepetitions,
                    set.ActualLoad, set.ActualLoadUnit, true),
            })
            .TagWith(RecordSetsTag)
            .ToListAsync(cancellationToken);
        if (sets.Count == 0)
        {
            return Empty<CoachActivityRecordView>();
        }

        var setsByWorkout = sets.ToLookup(item => item.WorkoutExecutionId);
        var records = await WorkoutRecordsReader.ReadAsync(
            dbContext,
            workouts.Select(workout => new WorkoutRecordsReader.RecordWorkout(
                    workout.Id, workout.ClientProfileId, workout.StartedAtUtc,
                    setsByWorkout[workout.Id].Select(item => item.Set).ToArray()))
                .ToArray(),
            cancellationToken);
        return workouts
            .SelectMany(workout =>
            {
                var bySet = setsByWorkout[workout.Id].ToDictionary(item => item.Set.SetId);
                return records[workout.Id].Select(record =>
                {
                    var item = bySet[record.SetId];
                    var weighted = record.Kind != WorkoutRecordKind.MostReps;
                    return (workout.Id, Record: new CoachActivityRecordView(
                        item.ActualExerciseName,
                        Kind(record.Kind),
                        item.Set.Repetitions!.Value,
                        weighted ? item.Set.Load : null,
                        weighted ? Unit(item.Set.Unit!.Value) : null,
                        record.Strength));
                });
            })
            .ToLookup(item => item.Id, item => item.Record);
    }

    /// <summary>
    /// One client's newest finished workout, with its duration and records, shaped as a line of Today's
    /// feed. The caller asks only for a client whose plan includes training.
    /// </summary>
    private async Task<CoachActivityItemView?> LoadLastWorkoutAsync(
        Scope scope,
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        var workout = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId &&
                           item.Status == WorkoutExecutionStatus.Completed &&
                           item.CompletedAtUtc != null)
            .OrderByDescending(item => item.CompletedAtUtc).ThenByDescending(item => item.Id)
            .Select(item => new FinishedWorkout(
                item.Id,
                item.ClientProfileId,
                item.OwnName ?? item.SessionNameSnapshot,
                item.StartedAtUtc,
                item.CompletedAtUtc!.Value))
            .FirstOrDefaultAsync(cancellationToken);
        if (workout is null)
        {
            return null;
        }

        var records = await ReadRecordsAsync([workout], cancellationToken);
        return new CoachActivityItemView(
            CoachActivityKind.WorkoutCompleted,
            scope.Client(workout.ClientProfileId).Ref,
            workout.CompletedAtUtc,
            workout.Id,
            workout.SessionName,
            (int)Math.Max(0, Math.Floor((workout.CompletedAtUtc - workout.StartedAtUtc).TotalSeconds)),
            records[workout.Id].ToArray());
    }

    /// <summary>
    /// What each plan includes, its length as it was sold and its price, exact, in its own currency (critique B4a),
    /// in one read: the enrollment's own snapshots and entitlements (SUB-003), and the length of its offer, whose
    /// terms never change (SUB-002). A label such as "Student rate" is not a length, so the offer's is read.
    /// </summary>
    private async Task<Dictionary<Guid, ClientPlanSummary>> ReadPlanSummariesAsync(
        Guid[] enrollmentIds,
        CancellationToken cancellationToken)
    {
        if (enrollmentIds.Length == 0)
        {
            return [];
        }

        var plans = await (
            from enrollment in dbContext.ClientEnrollments.AsNoTracking()
            join offer in dbContext.ProductOffers.AsNoTracking()
                on new { enrollment.TenantId, Id = enrollment.OfferId }
                equals new { offer.TenantId, offer.Id }
            where enrollmentIds.Contains(enrollment.Id)
            select new
            {
                enrollment.Id,
                enrollment.ProductNameSnapshot,
                Features = enrollment.Entitlements.Select(item => item.Feature).ToList(),
                offer.DurationCount,
                offer.DurationUnit,
                enrollment.PriceAmount,
                enrollment.PriceCurrency,
                IsHouseFree = enrollment.HouseTier == HouseTier.Free,
            })
            .ToListAsync(cancellationToken);
        return plans.ToDictionary(
            plan => plan.Id,
            plan => new ClientPlanSummary(
                plan.Id,
                plan.ProductNameSnapshot,
                [.. plan.Features.Distinct().Order()],
                plan.DurationCount,
                Length(plan.DurationUnit),
                plan.PriceAmount,
                plan.PriceCurrency,
                plan.IsHouseFree));
    }

    /// <summary>The name a plan was sold under, kept on the enrollment when it was booked.</summary>
    private async Task<string?> ReadPlanNameAsync(Guid? enrollmentId, CancellationToken cancellationToken) =>
        enrollmentId is not { } id
            ? null
            : await dbContext.ClientEnrollments.AsNoTracking()
                .Where(item => item.Id == id)
                .Select(item => item.ProductNameSnapshot)
                .SingleOrDefaultAsync(cancellationToken);

    /// <summary>
    /// When each client last did something the coach may see: finished a workout, named by its session, or sent a
    /// check-in (while the plan includes it), or logged a weigh-in (while the relationship is not blocked); and,
    /// apart, when each last sent a check-in.
    /// </summary>
    private async Task<(Dictionary<Guid, LastActivity> Last, Dictionary<Guid, DateTimeOffset> LastCheckIns)>
        LoadLastActivityAsync(Scope scope, CancellationToken cancellationToken)
    {
        var training = scope.Allowed(CoachingFeature.Training);
        var checkIns = scope.Allowed(CoachingFeature.CheckIns);
        var unblocked = scope.Unblocked;
        var candidates = new List<(Guid ClientProfileId, LastActivity Activity)>();
        if (training.Length > 0)
        {
            candidates.AddRange((await dbContext.WorkoutExecutions.AsNoTracking()
                    .Where(item => training.Contains(item.ClientProfileId) &&
                                   item.Status == WorkoutExecutionStatus.Completed &&
                                   item.CompletedAtUtc != null)
                    .GroupBy(item => item.ClientProfileId)
                    .Select(group => group
                        .OrderByDescending(item => item.CompletedAtUtc)
                        .ThenByDescending(item => item.Id)
                        .Select(item => new
                        {
                            item.ClientProfileId,
                            item.CompletedAtUtc,
                            Name = item.OwnName ?? item.SessionNameSnapshot,
                        })
                        .First())
                    .ToListAsync(cancellationToken))
                .Select(item => (item.ClientProfileId, new LastActivity(
                    CoachActivityKind.WorkoutCompleted,
                    item.CompletedAtUtc!.Value,
                    item.Name))));
        }

        var lastCheckIns = new Dictionary<Guid, DateTimeOffset>();
        if (checkIns.Length > 0)
        {
            lastCheckIns = (await dbContext.CheckInResponses.AsNoTracking()
                    .Where(item => checkIns.Contains(item.ClientProfileId) && item.SubmittedAtUtc != null)
                    .GroupBy(item => item.ClientProfileId)
                    .Select(group => new { group.Key, At = group.Max(item => item.SubmittedAtUtc) })
                    .ToListAsync(cancellationToken))
                .Where(item => item.At is not null)
                .ToDictionary(item => item.Key, item => item.At!.Value);
            candidates.AddRange(lastCheckIns.Select(item =>
                (item.Key, new LastActivity(CoachActivityKind.CheckInSubmitted, item.Value))));
        }

        if (unblocked.Length > 0)
        {
            candidates.AddRange((await dbContext.BodyweightObservations.AsNoTracking()
                    .Where(item => unblocked.Contains(item.ClientProfileId) &&
                                   item.IsActive &&
                                   item.Source != BodyweightSource.Coach)
                    .GroupBy(item => item.ClientProfileId)
                    .Select(group => new { group.Key, At = group.Max(item => item.CreatedAtUtc) })
                    .ToListAsync(cancellationToken))
                .Select(item => (item.Key, new LastActivity(CoachActivityKind.WeighInLogged, item.At))));
        }

        var last = candidates
            .GroupBy(item => item.ClientProfileId)
            .ToDictionary(group => group.Key, group => group.MaxBy(item => item.Activity.AtUtc).Activity);
        return (last, lastCheckIns);
    }

    // ---------- helpers ----------

    private static DateOnly StartOfWeek(DateOnly date, DayOfWeek weekStartsOn) =>
        date.AddDays(-(((int)date.DayOfWeek - (int)weekStartsOn + 7) % 7));

    private static DateOnly Earliest(DateOnly left, DateOnly right) => left < right ? left : right;

    private static DateOnly Latest(DateOnly left, DateOnly right) => left > right ? left : right;

    private static ILookup<Guid, T> Empty<T>() => Array.Empty<(Guid Key, T Value)>().ToLookup(item => item.Key, item => item.Value);

    private static CoachActivityRecordKind Kind(WorkoutRecordKind kind) => kind switch
    {
        WorkoutRecordKind.StrongestSet => CoachActivityRecordKind.StrongestSet,
        WorkoutRecordKind.HeaviestWeight => CoachActivityRecordKind.HeaviestWeight,
        WorkoutRecordKind.MostReps => CoachActivityRecordKind.MostReps,
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "Unknown record kind."),
    };

    private static CoachActivityLoadUnit Unit(TrainingLoadUnit unit) => unit switch
    {
        TrainingLoadUnit.Kilogram => CoachActivityLoadUnit.Kilogram,
        TrainingLoadUnit.Pound => CoachActivityLoadUnit.Pound,
        _ => throw new InvalidOperationException($"Unknown load unit {unit}."),
    };

    private static ClientPlanLengthUnit Length(OfferDurationUnit unit) => unit switch
    {
        OfferDurationUnit.Day => ClientPlanLengthUnit.Day,
        OfferDurationUnit.Week => ClientPlanLengthUnit.Week,
        _ => throw new InvalidOperationException($"Unknown offer duration unit {unit}."),
    };

    /// <param name="IsOwner">The caller is the workspace's active Owner, who reads the workspace's money and team.</param>
    private sealed record Scope(
        WorkspaceCalendar Calendar,
        TimeZoneInfo TimeZone,
        Guid CallerUserId,
        bool IsOwner,
        IReadOnlyList<ScopedClient> Clients,
        IReadOnlyDictionary<Guid, IReadOnlyList<FeatureAccessDecision>> Access)
    {
        private readonly Dictionary<Guid, ScopedClient> byId = Clients.ToDictionary(client => client.Id);

        public Guid[] Ids => [.. Clients.Select(client => client.Id)];

        /// <summary>Clients whose plan includes the feature today.</summary>
        public Guid[] Allowed(CoachingFeature feature) =>
            [.. Clients
                .Where(client => Access[client.Id].Any(decision => decision.Feature == feature && decision.IsAllowed))
                .Select(client => client.Id)];

        /// <summary>
        /// Those of <paramref name="clientIds"/> the caller coaches (C8): a Coach's every one, the Owner's own, and never a
        /// self-directed trainee while they train as their own coach (CLI-026; one on Max is coached, notes plan N9c5).
        /// What opens the private side is read for these alone.
        /// </summary>
        public Guid[] CoachedByCaller(Guid[] clientIds) =>
            [.. clientIds.Where(id => byId[id] is { OwnCoachToday: false, MayCoach: true })];

        /// <summary>Those of <paramref name="clientIds"/> whose private side the caller may open (C8).</summary>
        public Guid[] MayCoach(Guid[] clientIds) => [.. clientIds.Where(id => byId[id].MayCoach)];

        /// <summary>Clients whose progress the coach may read: any relationship that is not blocked.</summary>
        public Guid[] Unblocked => [.. Clients.Where(client => !client.IsCoachBlocked).Select(client => client.Id)];

        /// <summary>The features the client's plan grants today, in the features' own order.</summary>
        public CoachingFeature[] FeaturesToday(Guid clientId) =>
            [.. Access[clientId].Where(decision => decision.IsAllowed).Select(decision => decision.Feature).Distinct().Order()];

        public ScopedClient Client(Guid id) => byId[id];

        public DateOnly LocalDate(DateTimeOffset instant) =>
            DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, TimeZone).DateTime);
    }

    /// <param name="IsSelfDirected">
    /// The stored mark of a trainee who signed up into the house (ADR 0041), kept on Max: what is the house's alone, such
    /// as never chasing its plans, reads it.
    /// </param>
    private sealed record ScopedClient(
        Guid Id,
        string FirstName,
        string LastName,
        string? Goals,
        Guid? CoachUserId,
        string? CoachName,
        DateTimeOffset CreatedAtUtc,
        bool IsCoachBlocked,
        ClientOnboardingStatus OnboardingStatus,
        DateOnly? BirthDate,
        uint Version,
        bool IsSelfDirected,
        bool MayCoach)
    {
        /// <summary>
        /// The trainee trains as their own coach today (CLI-026): self-directed, and not on Max, which coaches them while
        /// it grants (notes plan N9c5). Attention, the waiting list, the feed and the list row read this; until the
        /// scope reads the house's tiers it is the stored mark.
        /// </summary>
        public bool OwnCoachToday { get; init; } = IsSelfDirected;

        /// <summary>
        /// A trainee of the house (CLI-026), on Max too, once the scope has read the house's tiers (T15): false in a
        /// coach's space, where the read is never made.
        /// </summary>
        public bool Trainee { get; init; }

        /// <summary>The tier the house's read found today; null when none grants, as for a blocked trainee.</summary>
        public HouseTier? Tier { get; init; }

        public CoachClientRef Ref => new(
            Id,
            FirstName,
            LastName,
            CoachUserId,
            string.IsNullOrWhiteSpace(CoachName) ? null : CoachName,
            MayCoach);
    }

    private sealed record ClientState(
        ScopedClient Client,
        DateOnly JoinedOn,
        ClientPlanState PlanState,
        DateOnly? PlanEndsOn,
        Guid? RunningEnrollmentId,
        string? RunningPlanName,
        int UnpaidRenewals,
        Guid? FirstUnpaidRenewalId,
        EndedPlan? EndedPlan,
        IReadOnlyList<CoachAttentionKind> Flags,
        ClientAttentionSignals Signals,
        WaitingCheckIn? OldestCheckIn,
        WaitingCheckIn? NewestCheckIn,
        UnreadConversation? OldestUnread,
        RenewalAsk? Renewal,
        AttentionWeek? WeekToShare,
        DateOnly? LastWorkoutOn,
        bool TrainingIncluded,
        IReadOnlyList<SessionRow> Sessions,
        Guid? LastProgramId,
        CheckInRow? OldestOverdue,
        bool CanMessage,
        Guid? ChatId,
        DateOnly? PlanPausedSince,
        int OtherPlanCount,
        EndedNotRenewed? NotRenewed,
        bool PlanIsSessionPack,
        int UnpaidPacks,
        Guid? PackToActOn,
        int WeightsStepUp,
        DateOnly? WeightsNextOn,
        OpenPlanAsk? PlanAsk)
    {
        /// <summary>The plan the client's page names (R3.5b), whose last day is <see cref="PlanEndsOn"/>.</summary>
        public Guid? PlanEnrollmentId => RunningEnrollmentId ?? EndedPlan?.EnrollmentId;

        /// <summary>
        /// A pack standing as the client's plan is ending (ADR 0038), so it says so once: on the plan's own item, which
        /// the client's page and the chat's panel read, with the sessions left.
        /// </summary>
        public bool PackEndsAsPlan => PlanIsSessionPack &&
            Flags.Contains(CoachAttentionKind.PlanEndingSoon) &&
            Flags.Contains(CoachAttentionKind.SessionsRunningOut);
    }

    /// <summary>A lapsed client's plan that ran out lately, and any plan after it waiting for payment (critique B4b).</summary>
    private sealed record EndedNotRenewed(Guid EnrollmentId, string PlanName, DateOnly LastDay, Guid? UnpaidPlanId);

    private sealed record WaitingCheckIn(Guid ClientProfileId, Guid AssignmentId, DateTimeOffset SubmittedAtUtc);

    /// <summary>A check-in as the attention rule reads it: its due day and its response's status, if any.</summary>
    private sealed record CheckInRow(
        Guid ClientProfileId,
        Guid AssignmentId,
        DateOnly DueDate,
        CheckInResponseStatus? Status,
        DateTimeOffset? SubmittedAtUtc);

    private sealed record UnreadConversation(
        Guid ClientProfileId,
        Guid ConversationId,
        long Count,
        DateTimeOffset OldestUnreadAtUtc);

    /// <summary>The caller's own chat with a client, with what is unread in it.</summary>
    private sealed record CallerChat(
        Guid ClientProfileId,
        Guid ConversationId,
        long UnreadCount,
        DateTimeOffset? OldestUnreadAtUtc);

    private sealed record RenewalAsk(Guid ClientProfileId, DateOnly RequestedOn, DateTimeOffset RequestedAtUtc);

    /// <summary>A trainee's open ask for a plan of the house (CX02a): when it was asked, and when its money was said sent.</summary>
    private sealed record OpenPlanAsk(
        Guid ClientProfileId,
        Guid AskId,
        DateOnly AskedOn,
        DateTimeOffset AskedAtUtc,
        DateTimeOffset? MoneySentAtUtc);

    /// <param name="Ended">The plan ran out (read for Today's Ended, not renewed alone); otherwise it runs or is to come.</param>
    private sealed record PlanEnd(
        Guid ClientProfileId,
        Guid EnrollmentId,
        DateOnly StartDate,
        DateOnly EndDateExclusive,
        string PlanName,
        bool Paid,
        DateTimeOffset? PausedAtUtc,
        bool Ended,
        bool IsSessionPack,
        bool IsHouseFree,
        int SessionsLeft);

    private sealed record OpenBlockWeek(Guid BlockId, AttentionWeek? Week);

    private sealed record SessionRow(Guid ClientProfileId, DateOnly ScheduledDate, WorkoutExecutionStatus? Workout);

    private sealed record FinishedWorkout(
        Guid Id,
        Guid ClientProfileId,
        string SessionName,
        DateTimeOffset StartedAtUtc,
        DateTimeOffset CompletedAtUtc);

    private sealed record LastActivity(CoachActivityKind Kind, DateTimeOffset AtUtc, string? Title = null);
}
