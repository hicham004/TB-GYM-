using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A self-directed trainee's answers and their first run (CLI-032, the trainee fix plan's CX13a): Clients' answers on the
/// trainee's profile composed with Training's <see cref="StarterMatch"/> 1.0 and <see cref="StarterWeek"/> 1.0, read
/// through Training's own listing read, and CX11a1's follow of the starter, so the modules still reference only the
/// SharedKernel. Only a current trainee of the house whom Max does not coach reaches it; anyone else, a coach's client in
/// their own space and a Max trainee included, reads 404. The answers are the person's own (ADR 0004): no staff route
/// writes them. Nothing here logs, and an answer never reaches a log line, a notice or analytics; the profile's history
/// names fields alone.
/// </summary>
internal sealed class FirstRunService(
    GymDbContext dbContext,
    IClock clock,
    ICurrentUser currentUser,
    ITenantContext tenantContext,
    HouseTierReader houseTiers,
    ClientProfileApplicationService profiles,
    TrainingApplicationService training)
    : IFirstRunService
{
    /// <summary>How many times the home ask is tried when another change of the profile commits first.</summary>
    private const int HomeAskAttempts = 3;

    private const string ConcurrencyMessage = "The client profile was changed by another request.";

    public async Task<ClientCommandResult> ChangeAnswersAsync(
        ChangeTraineeAnswersRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (await TraineeAsync(cancellationToken) is not ({ } profile, var tier, var today))
        {
            return new ClientCommandResult(ClientCommandStatus.NotFound);
        }

        // The answers change under the version the screen read, as the intake does: a stale one changes nothing.
        if (profile.Version != request.Version)
        {
            return new ClientCommandResult(ClientCommandStatus.Conflict);
        }

        try
        {
            // A place not yet kept is taken only while the first run asks it: an offered start-here program at home
            // (StarterMatch's homeOffered). Read only then, so most changes cost no read of the shelf.
            var placeAsked = request.Place is not null &&
                profile.TrainingPlace is null &&
                StarterMatch.HomeOffered(await training.StarterMatchCandidatesAsync(cancellationToken));
            dbContext.Entry(profile).Property(client => client.Version).OriginalValue = request.Version;
            var changed = profile.ChangeAnswers(request.ToInput(), placeAsked);
            if (changed.Count > 0)
            {
                dbContext.ClientProfileChanges.Add(ClientProfileChange.Create(
                    profile.TenantId,
                    profile.Id,
                    ClientChangeSource.Client,
                    changed));
                await dbContext.SaveChangesAsync(cancellationToken);
            }

            return new ClientCommandResult(
                ClientCommandStatus.Success,
                SelfProfile: await profiles.SelfProfileAsync(profile, tier, today, cancellationToken));
        }
        catch (TraineeAnswerRefusedException exception)
        {
            return InvalidChange(exception.Field, exception.Message);
        }
        catch (ArgumentException exception)
        {
            return InvalidChange("answers", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            dbContext.ChangeTracker.Clear();
            return new ClientCommandResult(ClientCommandStatus.Conflict);
        }
    }

    public async Task<ClientCommandResult> AskForHomeProgramAsync(CancellationToken cancellationToken)
    {
        // No version comes with a tap: when another change of the profile commits first, the tap is read again on the
        // profile as it now stands, so it is never lost and never kept twice.
        for (var attempt = 1; ; attempt++)
        {
            if (await TraineeAsync(cancellationToken) is not ({ } profile, _, _))
            {
                return new ClientCommandResult(ClientCommandStatus.NotFound);
            }

            if (!profile.AskForHomeProgram(clock.UtcNow))
            {
                return new ClientCommandResult(ClientCommandStatus.Success);
            }

            dbContext.ClientProfileChanges.Add(ClientProfileChange.Create(
                profile.TenantId,
                profile.Id,
                ClientChangeSource.Client,
                [nameof(ClientProfile.HomeProgramAskedAtUtc)]));
            try
            {
                await dbContext.SaveChangesAsync(cancellationToken);
                return new ClientCommandResult(ClientCommandStatus.Success);
            }
            catch (DbUpdateConcurrencyException) when (attempt < HomeAskAttempts)
            {
                dbContext.ChangeTracker.Clear();
            }
            catch (DbUpdateConcurrencyException)
            {
                dbContext.ChangeTracker.Clear();
                return new ClientCommandResult(ClientCommandStatus.Conflict);
            }
        }
    }

    public async Task<FirstRunView?> GetFirstRunAsync(CancellationToken cancellationToken)
    {
        if (await TraineeAsync(cancellationToken) is not ({ } profile, var tier, _))
        {
            return null;
        }

        var calendar = await WorkspaceCalendarReader.ReadAsync(dbContext, clock, tenantContext.TenantId, cancellationToken);
        var programs = await training.FirstRunProgramsAsync(cancellationToken);
        var candidates = Candidates(programs);
        var standing = await FirstRunStandingReader.ReadAsync(dbContext, profile.Id, calendar.Today, cancellationToken);
        var ended = profile.FirstRunEndedAtUtc is not null;
        var mayRun = tier is not null && standing.Open;
        var answers = profile.TraineeAnswers()!;
        var askPlace = StarterMatch.HomeOffered(candidates);
        TraineePlace?[] places = askPlace ? [.. Enum.GetValues<TraineePlace>().Select(place => (TraineePlace?)place)] : [null];
        FirstRunMatchView[] matches =
        [
            .. Enum.GetValues<TraineeExperience>().SelectMany(experience => places.Select(place =>
                new FirstRunMatchView(
                    experience,
                    place,
                    View(
                        programs,
                        StarterMatch.Match(
                                new StarterMatchAnswers(ToStarterExperience(experience), ToStarterPlace(place)),
                                candidates)
                            .Program ?? FreeStarterAt(candidates, place))))),
        ];
        return new FirstRunView(
            Due: mayRun && !ended && !standing.FinishedWorkout,
            MayRun: mayRun,
            Ended: ended,
            Following: standing.FollowId is { } followId
                ? new FirstRunFollowingView(followId, standing.FollowListingId!.Value, standing.FollowName ?? string.Empty)
                : null,
            AskPlace: askPlace,
            Today: calendar.Today,
            WeekStartsOn: calendar.WeekStartsOn,
            StartsOn: StarterWeek.StartDay(calendar.Today, answers.Days),
            FreeStarter: View(programs, FreeStarterAt(candidates, profile.TrainingPlace)),
            Matches: matches,
            Rule: StarterMatch.Key,
            RuleVersion: StarterMatch.Version,
            Version: profile.Version,
            Answers: answers);
    }

    public async Task<FirstRunCommandResult> PreviewAsync(
        FirstRunPreviewRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (await TraineeAsync(cancellationToken) is not ({ } profile, _, _))
        {
            return NotFound();
        }

        var calendar = await WorkspaceCalendarReader.ReadAsync(dbContext, clock, tenantContext.TenantId, cancellationToken);
        var programs = await training.FirstRunProgramsAsync(cancellationToken);
        var candidates = Candidates(programs);
        try
        {
            FirstRunRule.EnsureWhole(
                request.Experience,
                request.Place,
                request.Days,
                request.Goal,
                StarterMatch.HomeOffered(candidates),
                placeKept: profile.TrainingPlace is not null);
        }
        catch (TraineeAnswerRefusedException exception)
        {
            return Invalid(exception.Field, exception.Message);
        }

        var days = request.Days!;
        var reveal = Reveal(candidates, request.Experience!.Value, request.Place, days);
        Guid? target = request.ListingId is { } asked
            ? asked == reveal.Pick?.ListingId || asked == reveal.Beside?.ListingId ? asked : null
            : reveal.Pick?.ListingId;
        if (request.ListingId is not null && target is null)
        {
            return Invalid("listingId", FirstRunRule.ListingNotOfferedMessage);
        }

        // The day offered by the days chosen, or today ("Start today instead"); nothing else.
        var offered = StarterWeek.StartDay(calendar.Today, days)!.Value;
        if (request.StartsOn is { } startsOn && startsOn != offered && startsOn != calendar.Today)
        {
            return Invalid("startsOn", FirstRunRule.StartsOnNotOfferedMessage);
        }

        var week = target is { } listingId
            ? Week(Program(programs, listingId), request.StartsOn ?? offered, offered != calendar.Today, calendar.WeekStartsOn, days)
            : null;
        return new FirstRunCommandResult(
            FirstRunCommandStatus.Success,
            Preview: new FirstRunPreviewView(
                View(programs, reveal.Pick),
                reveal.Match.LevelFit is { } level ? Enum.Parse<FirstRunLevelFit>(level.ToString()) : null,
                reveal.Match.PlaceFit is { } place ? Enum.Parse<FirstRunPlaceFit>(place.ToString()) : null,
                reveal.Match.DaysFit is { } fit ? Enum.Parse<FirstRunDaysFit>(fit.ToString()) : null,
                View(programs, reveal.Beside),
                StarterMatch.Key,
                StarterMatch.Version,
                week));
    }

    public async Task<FirstRunCommandResult> EndAsync(EndFirstRunRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (await TraineeAsync(cancellationToken) is not ({ } found, var tier, var tierToday) ||
            currentUser.UserId is not { } userId)
        {
            return NotFound();
        }

        if (request.IdempotencyKey == Guid.Empty)
        {
            return Invalid("idempotencyKey", FirstRunRule.EmptyKeyMessage);
        }

        if (request.StarterListingId is not null && request.Answers is null)
        {
            return Invalid("answers", FirstRunRule.StarterNeedsAnswersMessage);
        }

        if (request.StartsOn is not null && request.StarterListingId is null)
        {
            return Invalid("startsOn", FirstRunRule.StartsOnNeedsStarterMessage);
        }

        var tenantId = tenantContext.TenantId;
        var profileId = found.Id;
        var fingerprint = FirstRunRule.Fingerprint(
            tenantId,
            profileId,
            request.Answers,
            request.StarterListingId,
            request.StartsOn);
        var calendar = await WorkspaceCalendarReader.ReadAsync(dbContext, clock, tenantId, cancellationToken);
        var programs = request.Answers is null ? [] : await training.FirstRunProgramsAsync(cancellationToken);
        var strategy = dbContext.Database.CreateExecutionStrategy();
        var outcome = await strategy.ExecuteAsync(async () =>
        {
            dbContext.ChangeTracker.Clear();
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            // One run at a time for a trainee, as Start and the follow lock it: the key, the version and the follow are
            // read under it, and the follow's own core runs under it too.
            await dbContext.Database.ExecuteSqlInterpolatedAsync(
                $"""SELECT 1 FROM clients."ClientProfiles" WHERE "TenantId" = {tenantId} AND "Id" = {profileId} FOR UPDATE /* first-run */""",
                cancellationToken);
            try
            {
                var ended = await EndUnderLockAsync(request, userId, profileId, fingerprint, calendar, programs, cancellationToken);
                if (ended.Written)
                {
                    await dbContext.SaveChangesAsync(cancellationToken);
                    await transaction.CommitAsync(cancellationToken);
                }
                else if (ended.Refusal is not null)
                {
                    // Nothing is kept: no answer, no end, no follow.
                    await transaction.RollbackAsync(cancellationToken);
                    dbContext.ChangeTracker.Clear();
                }

                return ended;
            }
            catch (TraineeAnswerRefusedException exception)
            {
                await transaction.RollbackAsync(cancellationToken);
                dbContext.ChangeTracker.Clear();
                return new EndOutcome(Invalid(exception.Field, exception.Message), null, false);
            }
            catch (DbUpdateConcurrencyException)
            {
                await transaction.RollbackAsync(cancellationToken);
                dbContext.ChangeTracker.Clear();
                return new EndOutcome(ConcurrencyConflict(), null, false);
            }
            catch (DbUpdateException exception) when (exception.InnerException is PostgresException
                       {
                           SqlState: PostgresErrorCodes.UniqueViolation,
                       })
            {
                // The lock makes it rare: the key already spent by another trainee's run or follow.
                await transaction.RollbackAsync(cancellationToken);
                dbContext.ChangeTracker.Clear();
                return new EndOutcome(Conflict(FirstRunRule.KeyReusedCode, FirstRunRule.KeyReusedMessage), null, false);
            }
        });

        return outcome.Refusal ?? new FirstRunCommandResult(
            FirstRunCommandStatus.Success,
            SelfProfile: await profiles.SelfProfileAsync(outcome.Profile!, tier, tierToday, cancellationToken));
    }

    /// <summary>
    /// An end's checks and changes under the trainee's row lock, in this order: the key (a replay answers as it stands; a
    /// reused key with another payload 409), the version, the answers, and with a starter the closed, offered and day
    /// checks, then CX11a1's follow. The profile's changes stay in memory until the caller saves them, or the follow's own
    /// write saves them with it in this transaction.
    /// </summary>
    private async Task<EndOutcome> EndUnderLockAsync(
        EndFirstRunRequest request,
        Guid userId,
        Guid profileId,
        string fingerprint,
        WorkspaceCalendar calendar,
        IReadOnlyList<FirstRunProgram> programs,
        CancellationToken cancellationToken)
    {
        // Read again under the lock: a leaving or another run committed while this waited is what stands now.
        var profile = await dbContext.ClientProfiles.CurrentFor(userId).SingleOrDefaultAsync(cancellationToken);
        if (profile is not { IsSelfDirected: true } || profile.Id != profileId)
        {
            return new EndOutcome(NotFound(), null, false);
        }

        if (profile.RunCommandId == request.IdempotencyKey)
        {
            return string.Equals(profile.RunFingerprint, fingerprint, StringComparison.Ordinal)
                ? new EndOutcome(null, profile, false)
                : new EndOutcome(Conflict(FirstRunRule.KeyReusedCode, FirstRunRule.KeyReusedMessage), null, false);
        }

        // A new key under a stale version changes nothing, so a late retry of an earlier run never undoes a later one.
        if (profile.Version != request.Version)
        {
            return new EndOutcome(ConcurrencyConflict(), null, false);
        }

        var now = clock.UtcNow;
        var changed = new List<string>();
        if (request.Answers is not { } answers)
        {
            // "Just log my workouts": it ends the first run, and after an end it changes nothing.
            if (profile.FirstRunEndedAtUtc is not null)
            {
                return new EndOutcome(null, profile, false);
            }

            changed.AddRange(profile.KeepRun(request.IdempotencyKey, fingerprint, now));
            AddHistory(profile, changed);
            return new EndOutcome(null, profile, true);
        }

        var candidates = Candidates(programs);
        var placeAsked = StarterMatch.HomeOffered(candidates);
        FirstRunRule.EnsureWhole(
            answers.Experience,
            answers.Place,
            answers.Days,
            answers.Goal,
            placeAsked,
            placeKept: profile.TrainingPlace is not null);
        var days = answers.Days!;
        FollowStarterRequest? follow = null;
        if (request.StarterListingId is { } listingId)
        {
            var standing = await FirstRunStandingReader.ReadAsync(dbContext, profile.Id, calendar.Today, cancellationToken);
            if (standing.BlockRunsOrComes || standing.UnfinishedFollow)
            {
                return new EndOutcome(Conflict(FirstRunRule.ClosedCode, FirstRunRule.ClosedMessage), null, false);
            }

            if (Reveal(candidates, answers.Experience!.Value, answers.Place, days).Free is not { } free ||
                free.ListingId != listingId)
            {
                return new EndOutcome(Conflict(FirstRunRule.NotOfferedCode, FirstRunRule.NotOfferedMessage), null, false);
            }

            var offered = StarterWeek.StartDay(calendar.Today, days)!.Value;
            var startsOn = request.StartsOn ?? offered;
            if (startsOn != offered && startsOn != calendar.Today)
            {
                return new EndOutcome(Conflict(FirstRunRule.StartDayCode, FirstRunRule.StartDayMessage), null, false);
            }

            follow = new FollowStarterRequest(listingId, Program(programs, listingId).TemplateVersionId, startsOn, request.IdempotencyKey);
        }

        changed.AddRange(profile.ChangeAnswers(
            new TraineeAnswersInput(answers.Experience, answers.Place, days, null, null, answers.Goal),
            placeAsked));
        changed.AddRange(profile.KeepRun(request.IdempotencyKey, fingerprint, now));
        AddHistory(profile, changed);
        if (follow is not null &&
            await training.FollowStarterUnderCallersLockAsync(follow, cancellationToken) is { } refusal)
        {
            return new EndOutcome(FromTraining(refusal), null, false);
        }

        return new EndOutcome(null, profile, true);
    }

    private void AddHistory(ClientProfile profile, List<string> changed)
    {
        if (changed.Count > 0)
        {
            dbContext.ClientProfileChanges.Add(ClientProfileChange.Create(
                profile.TenantId,
                profile.Id,
                ClientChangeSource.Client,
                changed));
        }
    }

    /// <summary>Training's code for an experience, by name (CX19a's small detail; a domain test pins every pair).</summary>
    internal static StarterExperience ToStarterExperience(TraineeExperience experience) =>
        Enum.Parse<StarterExperience>(experience.ToString());

    /// <summary>Training's code for a place, by name.</summary>
    internal static StarterPlace ToStarterPlace(TraineePlace place) => Enum.Parse<StarterPlace>(place.ToString());

    private static StarterPlace? ToStarterPlace(TraineePlace? place) => place is { } where ? ToStarterPlace(where) : null;

    private static StarterMatchCandidate[] Candidates(IReadOnlyList<FirstRunProgram> programs) =>
        [.. programs.Select(program => program.Candidate)];

    private static FirstRunProgram Program(IReadOnlyList<FirstRunProgram> programs, Guid listingId) =>
        programs.Single(program => program.Candidate.ListingId == listingId);

    /// <summary>
    /// The free starter at <paramref name="place"/>: StarterMatch's pick among the start-here programs alone, a gym's when
    /// no place is given, the other place's for want of one there; null with none offered.
    /// </summary>
    private static StarterMatchCandidate? FreeStarterAt(IReadOnlyList<StarterMatchCandidate> candidates, TraineePlace? place) =>
        StarterMatch.Match(
                new StarterMatchAnswers(StarterExperience.NeverOrNotForYears, ToStarterPlace(place)),
                candidates.Where(candidate => candidate.StartsHere))
            .Program;

    /// <summary>
    /// StarterMatch's answer for whole answers, and beside a pick that needs Pro (one that does not start here) the free
    /// starter at the place asked; <see cref="FirstRunReveal.Free"/> is the one program a run may follow.
    /// </summary>
    private static FirstRunReveal Reveal(
        IReadOnlyList<StarterMatchCandidate> candidates,
        TraineeExperience experience,
        TraineePlace? place,
        IReadOnlyCollection<DayOfWeek> days)
    {
        var match = StarterMatch.Match(
            new StarterMatchAnswers(
                ToStarterExperience(experience),
                ToStarterPlace(place),
                TraineeAnswersRule.CountOf(TraineeAnswersRule.ToBits(days))),
            candidates);
        var beside = match.Program is { StartsHere: false } ? FreeStarterAt(candidates, place) : null;
        return new FirstRunReveal(match, match.Program, beside);
    }

    private static FirstRunWeekView Week(
        FirstRunProgram program,
        DateOnly startsOn,
        bool startTodayApplies,
        DayOfWeek weekStartsOn,
        IReadOnlyCollection<DayOfWeek> days)
    {
        var dates = StarterWeek.Place(startsOn, weekStartsOn, days, [.. program.WeekOne.Select(session => session.DayOffset)]);
        return new FirstRunWeekView(
            program.Candidate.ListingId,
            startsOn,
            startTodayApplies,
            [
                .. program.WeekOne.Select((session, index) =>
                    new FirstRunSessionView(StarterWeek.Letter(index), session.SessionId, session.Name, dates[index])),
            ],
            StarterWeek.Key,
            StarterWeek.Version);
    }

    private static FirstRunProgramView? View(IReadOnlyList<FirstRunProgram> programs, StarterMatchCandidate? candidate)
    {
        if (candidate is null)
        {
            return null;
        }

        var program = Program(programs, candidate.ListingId);
        return new FirstRunProgramView(
            candidate.ListingId,
            candidate.Name,
            candidate.StartsHere,
            program.ReadsMaxes,
            program.WeekOne.Count);
    }

    /// <summary>
    /// The current trainee of the house signed in, tracked for a change, with their tier and the house's day it was read
    /// on; null for anyone else and for a trainee Max coaches. A self-directed profile exists only in the house (a
    /// trigger), so a coach's client, a client the house invited and a member of another space read null with no tier
    /// read.
    /// </summary>
    private async Task<(ClientProfile Profile, HouseTier? Tier, DateOnly? Today)?> TraineeAsync(
        CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId)
        {
            return null;
        }

        var profile = await dbContext.ClientProfiles.CurrentFor(userId).SingleOrDefaultAsync(cancellationToken);
        if (profile is not { IsSelfDirected: true })
        {
            return null;
        }

        var (tier, today) = await houseTiers.TraineeTierTodayAsync(profile.Id, isSelfDirected: true, cancellationToken);
        return HouseTierRule.CoachesTheTrainee(tier) ? null : (profile, tier, today);
    }

    private static FirstRunCommandResult FromTraining(TrainingCommandResult refusal) =>
        refusal.Status switch
        {
            TrainingCommandStatus.NotFound => NotFound(),
            TrainingCommandStatus.Forbidden => new FirstRunCommandResult(FirstRunCommandStatus.Forbidden),
            TrainingCommandStatus.Invalid => new FirstRunCommandResult(FirstRunCommandStatus.Invalid, Errors: refusal.Errors),
            _ => Conflict(refusal.Code ?? "training_conflict", refusal.Message ?? ConcurrencyMessage),
        };

    private static FirstRunCommandResult NotFound() => new(FirstRunCommandStatus.NotFound);

    private static FirstRunCommandResult Conflict(string code, string message) =>
        new(FirstRunCommandStatus.Conflict, Code: code, Message: message);

    private static FirstRunCommandResult ConcurrencyConflict() => Conflict("concurrency_conflict", ConcurrencyMessage);

    private static FirstRunCommandResult Invalid(string field, string message) =>
        new(FirstRunCommandStatus.Invalid, Errors: new Dictionary<string, string[]> { [field] = [message] });

    private static ClientCommandResult InvalidChange(string field, string message) =>
        new(ClientCommandStatus.Invalid, Errors: new Dictionary<string, string[]> { [field] = [message] });

    /// <summary>StarterMatch's answer, its pick, and the free starter beside a pick that needs Pro.</summary>
    private sealed record FirstRunReveal(
        StarterMatchResult Match,
        StarterMatchCandidate? Pick,
        StarterMatchCandidate? Beside)
    {
        /// <summary>The program a run may follow: the pick when it starts here, else the free starter beside it.</summary>
        public StarterMatchCandidate? Free => Pick is { StartsHere: true } ? Pick : Beside;
    }

    /// <summary>An end under the lock: its refusal, or the profile as it stands and whether this run wrote it.</summary>
    private sealed record EndOutcome(FirstRunCommandResult? Refusal, ClientProfile? Profile, bool Written);
}
