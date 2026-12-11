using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// TB Gym's offers from a trainee's log (TRN-047 to TRN-049, the trainee fix plan's CX21a; the coachless plan's 3.4): one
/// offer at most, read when Today opens (`TraineeOffers` 1.0): Pro on with no program chosen, the program after the
/// starter, or a stalled lift (`LiftStall` 1.0). Only the house's current self-directed trainee reaches it; a coach's
/// client and every coaching space ask nothing here. The read asks only what the trainee's standing needs, writes nothing
/// and logs nothing; "Not interested" is one append-only row of a kind, a subject and the house's day. An offer is never a
/// notice, an email or a line in the bell (NOT-006, NOT-010), and the staff are told nothing.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>The tag of the read of a trainee's answers kept, the one query of the read in Free's quiet time.</summary>
    internal const string OfferAnswersTag = "Trainee offers: the answers kept";

    /// <summary>The tag of the stall's read of the trainee's ten most recent finished workouts with their sets.</summary>
    internal const string OfferStallWorkoutsTag = "Trainee offers: the ten most recent finished workouts";

    /// <summary>The tag of the stall's read of the lifts that count among the newest workout's.</summary>
    internal const string OfferStallLiftsTag = "Trainee offers: the lifts that count";

    /// <summary>The tag of the write's look at whether the subject is the trainee's to answer.</summary>
    internal const string OfferSubjectTag = "Trainee offers: whether the subject is theirs to answer";

    /// <summary>The tag of the write's look at the same answer kept that day.</summary>
    internal const string OfferAnsweredTag = "Trainee offers: the same answer that day";

    public async Task<TraineeOffersView?> GetMyOffersAsync(CancellationToken cancellationToken)
    {
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return null;
        }

        var (client, today) = trainee.Value;
        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (!access.IsAllowed)
        {
            return OffersView(false, access.Reason.ToString(), today, null);
        }

        // The lead's call L258: on Max, and on no tier, nothing is offered; a Max trainee's programs are their coach's.
        var standing = await houseTiers.TierAsync(client.Id, cancellationToken) switch
        {
            HouseTier.Free => TraineeOfferStanding.Free,
            HouseTier.ProPlus => TraineeOfferStanding.Pro,
            _ => TraineeOfferStanding.None,
        };
        if (standing == TraineeOfferStanding.None)
        {
            return OffersView(true, access.Reason.ToString(), today, null);
        }

        var answers = await dbContext.TraineeOfferAnswers.AsNoTracking()
            .Where(item => item.ClientProfileId == client.Id)
            .Select(item => new TraineeOfferAnswerFact(item.Kind, item.SubjectId, item.AnsweredOn))
            .TagWith(OfferAnswersTag)
            .ToListAsync(cancellationToken);
        var offer = standing == TraineeOfferStanding.Pro
            ? await ProOnOfferAsync(client.Id, today, answers, cancellationToken)
            : await FreeOfferAsync(client, today, answers, cancellationToken);
        return OffersView(true, access.Reason.ToString(), today, offer);
    }

    public async Task<TrainingCommandResult> DeclineMyOfferAsync(
        string kind,
        Guid subjectId,
        CancellationToken cancellationToken)
    {
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        var offerKind = TraineeOfferRule.KindOf(kind);
        if (trainee is null || offerKind is null)
        {
            return NotFound();
        }

        var (client, today) = trainee.Value;
        if (await houseTiers.TierAsync(client.Id, cancellationToken) == HouseTier.Max)
        {
            return NotFound();
        }

        if (!(await GetTrainingAccessAsync(client.Id, cancellationToken)).IsAllowed)
        {
            return new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        // ADR 0027: a release that lands between the tenant check and this write answers client_released.
        await coachClientScope.EnsureNotReleasedAsync(client.Id, cancellationToken);
        if (!await OfferSubjectIsTheirsAsync(client.Id, offerKind.Value, subjectId, cancellationToken))
        {
            return NotFound();
        }

        // An end-state write (the lead's call L256): the same answer that day is one row, whatever answers first.
        if (await SameAnswerTodayAsync(client.Id, offerKind.Value, subjectId, today, cancellationToken))
        {
            return new TrainingCommandResult(TrainingCommandStatus.Success);
        }

        dbContext.TraineeOfferAnswers.Add(
            TraineeOfferAnswer.Record(tenantContext.TenantId, client.Id, offerKind.Value, subjectId, today));
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException
                                                  {
                                                      SqlState: PostgresErrorCodes.UniqueViolation,
                                                      ConstraintName: DatabaseConstraintNames.OneTraineeOfferAnswerADay,
                                                  })
        {
            // Two at once: the loser reads again, and the answer the winner kept is its own.
            dbContext.ChangeTracker.Clear();
            return await SameAnswerTodayAsync(client.Id, offerKind.Value, subjectId, today, cancellationToken)
                ? new TrainingCommandResult(TrainingCommandStatus.Success)
                : ConcurrencyConflict();
        }

        return new TrainingCommandResult(TrainingCommandStatus.Success);
    }

    private static TraineeOffersView OffersView(bool isAllowed, string reason, DateOnly today, TraineeOfferView? offer) =>
        new(isAllowed, reason, today, TraineeOfferRule.Key, TraineeOfferRule.Version, offer);

    /// <summary>On Pro: the plan granting today and the programs holding days, nothing of the starter or the log.</summary>
    private async Task<TraineeOfferView?> ProOnOfferAsync(
        Guid clientProfileId,
        DateOnly today,
        IReadOnlyCollection<TraineeOfferAnswerFact> answers,
        CancellationToken cancellationToken)
    {
        var pass = await HouseProgramPlans.GrantingPassAsync(dbContext, clientProfileId, today, cancellationToken);
        if (pass is null)
        {
            return null;
        }

        var holding = await HoldingProgramsAsync(clientProfileId, today, cancellationToken);
        var next = TraineeOfferRule.Next(new TraineeOfferFacts(
            today,
            TraineeOfferStanding.Pro,
            pass.EnrollmentId,
            holding.Length > 0,
            TraineeStarterStanding.None,
            null,
            false,
            answers));
        return next is { Kind: TraineeOfferKind.ProOn }
            ? new TraineeOfferView(
                TraineeOfferKind.ProOn,
                pass.EnrollmentId,
                new TraineeProOnOfferView(pass.EndDateExclusive.AddDays(-1)),
                null,
                null)
            : null;
    }

    /// <summary>
    /// On Free: nothing more than the answers in the quiet time; the starter's facts only after it; the shelf only when the
    /// rule can use it; and the stall's reads only when the rule says a stall is to be read.
    /// </summary>
    private async Task<TraineeOfferView?> FreeOfferAsync(
        ClientProfile client,
        DateOnly today,
        IReadOnlyCollection<TraineeOfferAnswerFact> answers,
        CancellationToken cancellationToken)
    {
        if (TraineeOfferRule.IsQuiet(answers, today))
        {
            return null;
        }

        var calendar = await CalendarAsync(cancellationToken);
        var live = await LiveStarterFollowAsync(client.Id, cancellationToken);
        var starter = live is null
            ? null
            : await StarterTodayAsync(live, client, today, calendar.WeekStartsOn, cancellationToken);
        var starterStanding = TraineeOfferRule.StarterStanding(starter?.Reading, today);
        if (!TraineeOfferRule.ReadsShelf(starterStanding))
        {
            return null;
        }

        var (shown, versions) = await ShownListingsAsync(null, cancellationToken);
        // The shelf's one order (TRN-034); a listing marked Start here whose newer version needs a max is out of the
        // starter's slot yet cannot be started either (Start refuses it by its mark), so it is never the program offered.
        var marked = shown.Where(item => item.StartsHere).Select(item => item.Id).ToHashSet();
        var shelf = HouseProgramRules.OrderShelf(shown.Select(item => ShelfEntry(item, versions[item.TemplateId], null)))
            .Select(entry => marked.Contains(entry.ListingId) ? entry with { StartsHere = true } : entry)
            .ToArray();
        var after = HouseProgramRules.AfterStarter(shelf, live?.Place);
        var next = TraineeOfferRule.Next(new TraineeOfferFacts(
            today,
            TraineeOfferStanding.Free,
            null,
            false,
            starterStanding,
            after?.ListingId,
            shelf.Any(entry => !entry.StartsHere),
            answers));
        switch (next?.Kind)
        {
            case TraineeOfferKind.AfterStarter:
                var listing = shown.Single(item => item.Id == next.SubjectId);
                var version = versions[listing.TemplateId];
                var firstWeek = version.Weeks.OrderBy(week => week.WeekNumber).FirstOrDefault();
                return new TraineeOfferView(
                    TraineeOfferKind.AfterStarter,
                    listing.Id,
                    null,
                    new TraineeAfterStarterOfferView(
                        starterStanding == TraineeStarterStanding.Finished,
                        listing.Id,
                        version.NameSnapshot,
                        version.Weeks.Count,
                        firstWeek?.Sessions.Select(session => session.DayOffset).Distinct().Count() ?? 0,
                        listing.Level),
                    null);
            case TraineeOfferKind.Stall:
                return await StallOfferAsync(client.Id, cancellationToken);
            default:
                return null;
        }
    }

    /// <summary>
    /// `LiftStall` 1.0 over the trainee's ten most recent finished workouts in history's order, with their marks read through
    /// the one reader (TRN-019), whatever the history's length: the same tagged commands for three workouts and for forty.
    /// The lifts that count are the house's library exercises in use (the lead's call L250), named as the library names
    /// them now.
    /// </summary>
    private async Task<TraineeOfferView?> StallOfferAsync(Guid clientProfileId, CancellationToken cancellationToken)
    {
        var workouts = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId && item.Status == WorkoutExecutionStatus.Completed &&
                item.CompletedAtUtc != null)
            .OrderByDescending(item => item.StartedOn)
            .ThenByDescending(item => item.CompletedAtUtc)
            .ThenByDescending(item => item.Id)
            .Take(LiftStall.Window)
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .AsSplitQuery()
            .TagWith(OfferStallWorkoutsTag)
            .ToListAsync(cancellationToken);
        if (workouts.Count == 0)
        {
            return null;
        }

        var newest = StrengthRecords.CompletedSetsInOrder(workouts[0]);
        var weighted = newest.Select(StrengthRecords.LineOf)
            .OfType<RecordLine>()
            .Where(line => line.IsWeighted)
            .Select(line => line.ExerciseId)
            .Distinct()
            .ToArray();
        if (weighted.Length == 0)
        {
            return null;
        }

        var lifts = await HousePool.InUse(dbContext)
            .Where(item => weighted.Contains(item.Id))
            .Select(item => new { item.Id, item.Name })
            .TagWith(OfferStallLiftsTag)
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        if (lifts.Count == 0)
        {
            return null;
        }

        var marks = await WorkoutRecordsReader.ReadMarksAsync(dbContext, RecordWorkouts(workouts), cancellationToken);
        var reading = LiftStall.Read(
            [
                .. workouts.Select(item => new LiftStallWorkout(
                    item.Id,
                    StrengthRecords.CompletedSetsInOrder(item),
                    marks[item.Id].Records,
                    marks[item.Id].StartingLines)),
            ],
            lifts.Keys.ToHashSet());
        return reading is null
            ? null
            : new TraineeOfferView(
                TraineeOfferKind.Stall,
                reading.Line.ExerciseId,
                null,
                null,
                new TraineeStallOfferView(
                    reading.Line.ExerciseId,
                    lifts[reading.Line.ExerciseId],
                    reading.Repetitions,
                    reading.Load,
                    reading.Line.Unit!.Value,
                    LiftStall.Key,
                    LiftStall.Version));
    }

    /// <summary>
    /// Whether the subject is the trainee's to answer: their own Pro plan for Pro on, a listing of the house for the program
    /// after the starter, an exercise of the house's library for a stall (never another trainee's own). A listing since
    /// withdrawn, or an exercise since taken out of use, is still answered.
    /// </summary>
    private Task<bool> OfferSubjectIsTheirsAsync(
        Guid clientProfileId,
        TraineeOfferKind kind,
        Guid subjectId,
        CancellationToken cancellationToken) =>
        kind switch
        {
            TraineeOfferKind.ProOn => dbContext.ClientEnrollments.AsNoTracking()
                .Where(item => item.Id == subjectId && item.ClientProfileId == clientProfileId &&
                    item.HouseTier == HouseTier.ProPlus)
                .TagWith(OfferSubjectTag)
                .AnyAsync(cancellationToken),
            TraineeOfferKind.AfterStarter => dbContext.HouseProgramListings.AsNoTracking()
                .Where(item => item.Id == subjectId)
                .TagWith(OfferSubjectTag)
                .AnyAsync(cancellationToken),
            _ => dbContext.Exercises.AsNoTracking()
                .Where(item => item.Id == subjectId)
                .TagWith(OfferSubjectTag)
                .AnyAsync(cancellationToken),
        };

    private Task<bool> SameAnswerTodayAsync(
        Guid clientProfileId,
        TraineeOfferKind kind,
        Guid subjectId,
        DateOnly today,
        CancellationToken cancellationToken) =>
        dbContext.TraineeOfferAnswers.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId && item.Kind == kind && item.SubjectId == subjectId &&
                item.AnsweredOn == today)
            .TagWith(OfferAnsweredTag)
            .AnyAsync(cancellationToken);
}
