using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;
using StrengthLoadUnit = TB.Gym.Modules.Strength.LoadUnit;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The house's programs for its trainees (TRN-034, notes plan N9c3; decisions 29 and 30): its staff offer published
/// programs, a self-directed trainee reads them and starts one under a Pro+ pass. Start makes the same snapshot as
/// Assign program, from today, every week shown, with no notice, since the trainee started it themselves (NOT-035).
/// </summary>
internal sealed partial class TrainingApplicationService
{
    private const string TraineeStartReason = "Started by the trainee from the house's programs.";

    /// <summary>Start's Assigned reason where the block follows the trainee's own days (TRN-044, the lead's call L179).</summary>
    private const string TraineeStartOwnDaysReason =
        "Started by the trainee from the house's programs, on their own days (HouseProgramDays 1.0).";

    /// <summary>The reason a trainee's Stop gives its Cancelled event (TRN-041); Start's closing of a block keeps its own.</summary>
    private const string TraineeStopReason = "Stopped by the trainee.";

    /// <summary>Start's words for a version no longer the latest, which a follow of the starter uses too (CX11a1).</summary>
    private const string ProgramChangedMessage =
        "TB Gym changed this program since you read it. Read it again, then start it.";

    private (Guid TenantId, long Minute, WorkspaceCalendar Calendar)? calendarCache;

    /// <summary>
    /// The request's workspace calendar (its zone, today and whether it is the house), read once a request: the house's
    /// gates and Today's date ask it many times. Keyed by the tenant and the clock's minute.
    /// </summary>
    private async Task<WorkspaceCalendar> CalendarAsync(CancellationToken cancellationToken)
    {
        var minute = clock.UtcNow.ToUnixTimeSeconds() / 60;
        if (calendarCache is { } cached && cached.TenantId == tenantContext.TenantId && cached.Minute == minute)
        {
            return cached.Calendar;
        }

        var calendar = await WorkspaceCalendarReader.ReadAsync(dbContext, clock, tenantContext.TenantId, cancellationToken);
        calendarCache = (tenantContext.TenantId, minute, calendar);
        return calendar;
    }
    private const string TraineeMaxReason = "Training max recorded for the trainee, the newest when they started the program.";

    public async Task<IReadOnlyList<HouseProgramListingView>?> ListHouseProgramsAsync(CancellationToken cancellationToken)
    {
        if (!await HousePool.IsOpenHereAsync(dbContext, tenantContext.TenantId, cancellationToken))
        {
            return null;
        }

        var listings = await dbContext.HouseProgramListings.AsNoTracking().ToListAsync(cancellationToken);
        return await ListingViewsAsync(listings, cancellationToken);
    }

    public async Task<TrainingCommandResult> OfferHouseProgramAsync(
        Guid templateId,
        OfferHouseProgramRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (!await HousePool.IsOpenHereAsync(dbContext, tenantContext.TenantId, cancellationToken))
        {
            return NotFound();
        }

        var template = await dbContext.ProgramTemplates.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == templateId, cancellationToken);
        if (template is null)
        {
            return NotFound();
        }

        var (terms, problems) = HouseProgramRules.Terms(
            request.Suits,
            request.RunName,
            request.RunPosition,
            request.LoadIncrement,
            request.LoadRoundingMode,
            request.Promise,
            request.MinutesPerSession,
            request.Level,
            request.Place,
            request.StartsHere,
            request.ShelfOrder,
            request.About);
        if (terms is null)
        {
            return new TrainingCommandResult(
                TrainingCommandStatus.Invalid,
                Errors: problems.ToDictionary(item => item.Key, item => new[] { item.Value }, StringComparer.Ordinal));
        }

        if (template.IsArchived)
        {
            return Invalid("templateId", "This program is archived, so trainees can't start it.");
        }

        var versions = await LatestPublishedVersionsAsync([templateId], cancellationToken);
        if (!versions.TryGetValue(templateId, out var version))
        {
            return Invalid("templateId", "Publish this program before offering it to trainees.");
        }

        if (UnitOf(version).IsMixed)
        {
            return Invalid(
                "templateId",
                "This program's weights mix kg and lb. Use one unit before offering it to trainees.");
        }

        // A starter is done with weights picked by feel (trainee plan CX19a): a newer version that needs a max later
        // only takes it out of the trainees' slot, with nothing written.
        if (terms.StartsHere && LiftsNeedingMax(version).Any())
        {
            return Invalid(
                "startsHere",
                "A program to start here picks its weights by feel, so it can't work them out from a max.");
        }

        var listing = await dbContext.HouseProgramListings
            .SingleOrDefaultAsync(item => item.TemplateId == templateId, cancellationToken);
        if (listing is null)
        {
            if (request.Version is > 0)
            {
                return ConcurrencyConflict();
            }

            listing = HouseProgramListing.Offer(tenantContext.TenantId, templateId, terms);
            dbContext.HouseProgramListings.Add(listing);
        }
        else
        {
            // A change names the listing as it was read, so two staff editing at once cannot both win.
            if (request.Version is not { } version0 || version0 != listing.Version)
            {
                return ConcurrencyConflict();
            }

            dbContext.Entry(listing).Property(item => item.Version).OriginalValue = version0;
            listing.Change(terms);
        }

        if (terms.RunKey is not null &&
            await OfferedAtRunPlaceAsync(terms.RunKey, terms.RunPosition!.Value, templateId, cancellationToken) is { } other)
        {
            return RunPlaceTaken(other, terms);
        }

        if (terms is { StartsHere: true, Place: { } place } &&
            await StartingHereAtAsync(place, templateId, cancellationToken) is { } starter)
        {
            return StartHereTaken(starter, place);
        }

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            // Another member of staff saved the same place at once: the index caught it, so name the one there now.
            dbContext.ChangeTracker.Clear();
            if (terms.RunKey is not null &&
                await OfferedAtRunPlaceAsync(terms.RunKey, terms.RunPosition!.Value, templateId, cancellationToken) is { } racing)
            {
                return RunPlaceTaken(racing, terms);
            }

            return terms is { StartsHere: true, Place: { } racingPlace } &&
                   await StartingHereAtAsync(racingPlace, templateId, cancellationToken) is { } racingStarter
                ? StartHereTaken(racingStarter, racingPlace)
                : ConcurrencyConflict();
        }

        return new TrainingCommandResult(
            TrainingCommandStatus.Success,
            HouseListing: (await ListingViewsAsync([listing], cancellationToken))[0]);
    }

    public async Task<TrainingCommandResult> WithdrawHouseProgramAsync(
        Guid templateId,
        WithdrawHouseProgramRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (!await HousePool.IsOpenHereAsync(dbContext, tenantContext.TenantId, cancellationToken))
        {
            return NotFound();
        }

        var listing = await dbContext.HouseProgramListings
            .SingleOrDefaultAsync(item => item.TemplateId == templateId, cancellationToken);
        if (listing is null)
        {
            return NotFound();
        }

        if (request.Version != listing.Version)
        {
            return ConcurrencyConflict();
        }

        dbContext.Entry(listing).Property(item => item.Version).OriginalValue = request.Version;
        listing.Withdraw();
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }

        return new TrainingCommandResult(
            TrainingCommandStatus.Success,
            HouseListing: (await ListingViewsAsync([listing], cancellationToken))[0]);
    }

    public async Task<HouseProgramsView?> GetHouseProgramsAsync(CancellationToken cancellationToken)
    {
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return null;
        }

        var (client, today) = trainee.Value;
        var calendar = await CalendarAsync(cancellationToken);
        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        var pass = access.IsAllowed
            ? await HouseProgramPlans.GrantingPassAsync(dbContext, client.Id, today, cancellationToken)
            : null;
        var (shown, versions) = await ShownListingsAsync(null, cancellationToken);
        var facts = await TraineeFactsAsync(
            client.Id,
            today,
            shown.SelectMany(item => LiftsNeedingMax(versions[item.TemplateId])).Distinct().ToArray(),
            cancellationToken);
        var kinds = await EquipmentKindsAsync(shown.Select(item => versions[item.TemplateId]), cancellationToken);
        // SUB-022 (trainee plan CX20a1): the days the shortest Pro option on sale leaves, said on every tier, so Free's
        // card says them before paying and a card under a plan keeps its last day to start.
        var shortest = await HouseProgramPlans.ShortestOnSaleAsync(dbContext, cancellationToken);
        // TRN-051 (trainee plan CX22a): the caller's last run of each entry that reached its end, and its maxes.
        var lastRuns = await ShelfLastRunsAsync(client.Id, today, cancellationToken);

        // TRN-034 (trainee plan CX19a): the shelf's one order, the start-here programs first.
        var views = shown
            .Select(listing => ShelfItem(
                listing,
                versions[listing.TemplateId],
                new ShelfFacts(
                    access.IsAllowed, pass, facts, kinds, shortest, today, OwnDaysOf(client), calendar.WeekStartsOn, lastRuns)))
            .ToDictionary(view => view.ListingId);
        var programs = HouseProgramRules.OrderShelf(shown.Select(listing => ShelfEntry(listing, versions[listing.TemplateId], null)))
            .Select(entry => views[entry.ListingId])
            .ToArray();
        var standing = await ShelfStandingAsync(pass, facts, today, cancellationToken);
        return new HouseProgramsView(
            today,
            standing.Pass,
            standing.Running,
            programs,
            shortest?.OfferId,
            standing.Finished);
    }

    /// <summary>
    /// The offered listings the trainees' shelf shows (TRN-034), with each one's latest published version: offered now,
    /// its program not archived and published at least once. With <paramref name="listingId"/> that one listing alone, or
    /// none (a program's page, TRN-043, the lead's call L173), its read tagged as the page's.
    /// </summary>
    private async Task<(HouseProgramListing[] Shown, Dictionary<Guid, ProgramTemplateVersion> Versions)> ShownListingsAsync(
        Guid? listingId,
        CancellationToken cancellationToken)
    {
        var query = dbContext.HouseProgramListings.AsNoTracking().Where(item => item.IsOffered);
        if (listingId is { } id)
        {
            query = query.Where(item => item.Id == id).TagWith(HouseProgramPageTag);
        }

        var listings = await query.ToListAsync(cancellationToken);
        var templateIds = listings.Select(item => item.TemplateId).Distinct().ToArray();
        var archived = await dbContext.ProgramTemplates.AsNoTracking()
            .Where(item => templateIds.Contains(item.Id) && item.IsArchived)
            .Select(item => item.Id)
            .ToListAsync(cancellationToken);
        var versions = await LatestPublishedVersionsAsync(templateIds, cancellationToken);
        return (
            [.. listings.Where(item => !archived.Contains(item.TemplateId) && versions.ContainsKey(item.TemplateId))],
            versions);
    }

    /// <summary>
    /// One program as the shelf reads it (TRN-034): the one builder the shelf and a program's page both call (TRN-043,
    /// trainee plan CX20a5), so <c>canStart</c>, <c>refusal</c>, <c>opensOn</c>, <c>lastStartDay</c>, <c>startDays</c>,
    /// <c>maxes</c>, <c>equipment</c>, <c>timesStarted</c> and <c>description</c> cannot differ between them. Since CX22a
    /// <c>lastRun</c> and each max's <c>lastRunValue</c> too (TRN-051): what the last run used, beside the max a Start would
    /// pick, which does not change. Since CX47a <c>laterWeeks</c> too (TRN-043, L316), from the version already loaded with
    /// its sets, so the shelf asks nothing more.
    /// </summary>
    private static HouseProgramView ShelfItem(HouseProgramListing listing, ProgramTemplateVersion version, ShelfFacts shelf)
    {
        var verdict = Evaluate(listing, version, null, shelf.TrainingOpen, shelf.Pass, shelf.Facts, shelf.Today);
        var days = ProgramDaysOf(listing, version, shelf);
        var lastRun = shelf.LastRuns.GetValueOrDefault(listing.Id);
        IReadOnlyList<HouseProgramMaxView> maxes = lastRun is null
            ? verdict.Maxes
            : [.. verdict.Maxes.Select(max => max with { LastRunValue = lastRun.ValueFor(max.ExerciseId, max.Unit) })];
        return new HouseProgramView(
            listing.Id,
            listing.TemplateId,
            version.Id,
            version.NameSnapshot,
            // TRN-042 (the lead's call L160): what the house wrote for trainees, never the builder's description.
            listing.About,
            listing.Suits,
            listing.Promise,
            listing.MinutesPerSession,
            listing.Level,
            listing.Place,
            StartsHereNow(listing, version),
            listing.RunName,
            listing.RunPosition,
            version.Weeks.Count,
            verdict.Unit,
            SampleWeek(version),
            maxes,
            EquipmentOf(version, shelf.Kinds),
            verdict.Code is null,
            verdict.Code,
            verdict.OpensOn,
            verdict.LastStartDay,
            shelf.Facts.Starts.Count(start => start.ListingId == listing.Id),
            StartDaysOf(listing, version, shelf.Shortest),
            days.FirstWeek,
            days.Follows,
            days.Needed,
            lastRun?.Run,
            HouseProgramLaterWeeks.Of(version));
    }

    /// <summary>The weekdays a trainee chose (CLI-032), Monday first; none for a count of days alone, "Not sure yet" or no answer.</summary>
    private static IReadOnlyList<DayOfWeek> OwnDaysOf(ClientProfile client) => TraineeAnswersRule.FromBits(client.TrainingDays);

    /// <summary>
    /// The days a program needs and where its week 1 falls if started today (TRN-044, trainee plan CX20a6): for a program
    /// Start copies, <see cref="HouseProgramDays"/> 1.0 from today, else its own days counted from today, as Start places
    /// it; for one marked Start here, the starter's placement from the day a follow would start, as the first run's reveal
    /// places it (TRN-039). No query: the days are the profile's and the sessions the version's.
    /// </summary>
    private static (IReadOnlyList<DateOnly> FirstWeek, bool Follows, int Needed) ProgramDaysOf(
        HouseProgramListing listing,
        ProgramTemplateVersion version,
        ShelfFacts shelf)
    {
        var weeks = version.Weeks.OrderBy(week => week.WeekNumber).ToArray();
        var perWeek = weeks.Select(week => week.Sessions.Count).ToArray();
        var needed = HouseProgramDays.DaysNeeded(perWeek);
        int[] offsets = weeks.Length == 0
            ? []
            : [.. weeks[0].Sessions.OrderBy(session => session.Position).ThenBy(session => session.Id).Select(session => session.DayOffset)];
        var (today, chosen) = (shelf.Today, shelf.OwnDays);
        if (listing.StartsHere)
        {
            // The lead's call L180: its busiest week's sessions all the same, though the starter follows any days chosen.
            var startsOn = StarterWeek.StartDay(today, chosen) ?? today;
            return (StarterWeek.Place(startsOn, shelf.WeekStartsOn, chosen, offsets), chosen.Count > 0, needed);
        }

        var follows = HouseProgramDays.Follows(chosen, perWeek);
        var placed = follows ? HouseProgramDays.Offsets(today, chosen, offsets.Length) : offsets;
        return ([.. placed.Select(today.AddDays)], follows, needed);
    }

    /// <summary>
    /// The shelf's pass, running program and finished program (TRN-034), the one helper the shelf and a program's page
    /// both call. E5 (trainee plan CX20a1): a program whose every session is done is finished, never running, though it
    /// keeps its days (TRN-013).
    /// </summary>
    private async Task<(HouseProgramPassView? Pass, HouseProgramRunningView? Running, HouseProgramFinishedView? Finished)> ShelfStandingAsync(
        HouseProgramPlans.Pass? pass,
        TraineeFacts facts,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var running = facts.Holding.FirstOrDefault(item => !item.IsFinished);
        var finished = facts.Holding.FirstOrDefault(item => item.IsFinished);
        return (
            pass is null ? null : new HouseProgramPassView(pass.EnrollmentId, pass.Name, pass.StartDate, pass.EndDateExclusive),
            running is null ? null : await RunningViewAsync(running, today, cancellationToken),
            finished is null ? null : new HouseProgramFinishedView(finished.Id, finished.Name, finished.EndDateExclusive));
    }

    public async Task<TrainingCommandResult> StartHouseProgramAsync(
        Guid listingId,
        StartHouseProgramRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return NotFound();
        }

        if (request.IdempotencyKey == Guid.Empty)
        {
            return Invalid("idempotencyKey", "A non-empty idempotency key is required.");
        }

        var tenantId = tenantContext.TenantId;
        var clientId = trainee.Value.Client.Id;
        var strategy = dbContext.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            dbContext.ChangeTracker.Clear();
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            // One start at a time for a trainee: the run, the overlap and the key are all read under this lock.
            await dbContext.Database.ExecuteSqlInterpolatedAsync(
                $"""SELECT 1 FROM clients."ClientProfiles" WHERE "TenantId" = {tenantId} AND "Id" = {clientId} FOR UPDATE /* house-program-start */""",
                cancellationToken);
            try
            {
                var (result, started) = await StartUnderLockAsync(listingId, request, cancellationToken);
                if (started)
                {
                    await transaction.CommitAsync(cancellationToken);
                }

                return result;
            }
            catch (ArgumentException exception)
            {
                return Invalid("program", exception.PersonMessage());
            }
            catch (InvalidOperationException exception)
            {
                return Invalid("program", exception.PersonMessage());
            }
            catch (DbUpdateException exception) when (IsExclusionViolation(exception))
            {
                // Another start of theirs took the dates while this one was written (the lock makes it rare).
                return Conflict(
                    HouseProgramCodes.Overlap,
                    "Another program of yours holds these days. One program at a time: read your programs again.");
            }
            catch (DbUpdateException exception) when (IsUniqueViolation(exception))
            {
                return Conflict("idempotency_conflict", "This idempotency key was already used for another start.");
            }
        });
    }

    public async Task<TrainingCommandResult> StopHouseProgramAsync(
        Guid programId,
        StopHouseProgramRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return NotFound();
        }

        var tenantId = tenantContext.TenantId;
        var clientId = trainee.Value.Client.Id;
        var strategy = dbContext.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            dbContext.ChangeTracker.Clear();
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            // Start's lock (TRN-041): a Stop and a Start of the same trainee queue, so one program at most holds the days,
            // and a second Stop reads the first one's cancel.
            await dbContext.Database.ExecuteSqlInterpolatedAsync(
                $"""SELECT 1 FROM clients."ClientProfiles" WHERE "TenantId" = {tenantId} AND "Id" = {clientId} FOR UPDATE /* house-program-stop */""",
                cancellationToken);
            try
            {
                var (result, stopped) = await StopUnderLockAsync(programId, request, cancellationToken);
                if (stopped)
                {
                    await transaction.CommitAsync(cancellationToken);
                }

                return result;
            }
            catch (InvalidOperationException exception)
            {
                return Conflict("lifecycle_conflict", exception.PersonMessage());
            }
            catch (DbUpdateConcurrencyException)
            {
                // A change the staff saved to the program meanwhile (theirs takes no lock).
                return ConcurrencyConflict();
            }
        });
    }

    /// <summary>
    /// Stop's checks and write, under the trainee's row lock, in TRN-041's order (the lead's calls L157 and L163); true once
    /// the program was cancelled.
    /// </summary>
    private async Task<(TrainingCommandResult Result, bool Stopped)> StopUnderLockAsync(
        Guid programId,
        StopHouseProgramRequest request,
        CancellationToken cancellationToken)
    {
        // Read again under the lock: a leaving committed while this waited is what stands now.
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return (NotFound(), false);
        }

        // Only a program this profile started from the list: never another trainee's, a coach's on Max or an earlier
        // profile's.
        var (client, today) = trainee.Value;
        var startedHere = await dbContext.HouseProgramStarts.AsNoTracking()
            .AnyAsync(item => item.MesocycleId == programId && item.ClientProfileId == client.Id, cancellationToken);
        if (!startedHere)
        {
            return (NotFound(), false);
        }

        if (!(await GetTrainingAccessAsync(client.Id, cancellationToken)).IsAllowed)
        {
            return (new TrainingCommandResult(TrainingCommandStatus.Forbidden), false);
        }

        var block = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.Id == programId && item.ClientProfileId == client.Id)
            .Select(item => new
            {
                item.Name,
                item.Status,
                item.EndDateExclusive,
                item.Version,
                CancelledAtUtc = dbContext.MesocycleLifecycleEvents
                    .Where(item0 => item0.MesocycleId == item.Id && item0.EventType == MesocycleLifecycleEventType.Cancelled)
                    .Min(item0 => (DateTimeOffset?)item0.OccurredAtUtc),
                WorkoutOpen = dbContext.WorkoutExecutions.Any(execution =>
                    execution.MesocycleId == item.Id && execution.Status == WorkoutExecutionStatus.InProgress),
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (block is null)
        {
            return (NotFound(), false);
        }

        // What already stands writes nothing, whatever version comes: the house's day it was cancelled, by whomever.
        if (block.Status == MesocycleStatus.Cancelled)
        {
            var stoppedOn = block.CancelledAtUtc is { } cancelledAt ? await HouseDayAsync(cancelledAt, cancellationToken) : today;
            return (ProgramStopped(programId, block.Name, stoppedOn), false);
        }

        // L157: nothing is left to stop, in the trainee's words; a finished program keeps its days (TRN-013).
        if (block.EndDateExclusive <= today)
        {
            return (Conflict("lifecycle_conflict", "This program has ended, so there is nothing to stop."), false);
        }

        if (block.Status == MesocycleStatus.Completed)
        {
            return (Conflict(
                "lifecycle_conflict",
                $"You finished this program, so there is nothing to stop. It keeps its days until {HouseProgramRules.Day(block.EndDateExclusive.AddDays(-1))}."), false);
        }

        // L163: before the version, since starting a workout changes it.
        if (block.WorkoutOpen)
        {
            return (Conflict(HouseProgramCodes.WorkoutOpen, "Finish the workout you started first."), false);
        }

        if (request.Version != block.Version)
        {
            return (ConcurrencyConflict(), false);
        }

        var tracked = await LoadMesocycleAsync(programId, tracking: true, cancellationToken);
        if (tracked is null)
        {
            return (NotFound(), false);
        }

        dbContext.Entry(tracked).Property(item => item.Version).OriginalValue = request.Version;
        var previous = tracked.Cancel(clock.UtcNow);
        dbContext.MesocycleLifecycleEvents.Add(MesocycleLifecycleEvent.Record(
            tenantContext.TenantId,
            tracked.Id,
            MesocycleLifecycleEventType.Cancelled,
            previous,
            MesocycleStatus.Cancelled,
            TraineeStopReason,
            clock.UtcNow));
        await dbContext.SaveChangesAsync(cancellationToken);
        return (ProgramStopped(programId, tracked.Name, today), true);
    }

    private static TrainingCommandResult ProgramStopped(Guid programId, string name, DateOnly stoppedOn) =>
        new(TrainingCommandStatus.Success, HouseProgramStopped: new HouseProgramStoppedView(programId, name, stoppedOn));

    /// <summary>The house's calendar day of an instant, in the workspace's time zone.</summary>
    private async Task<DateOnly> HouseDayAsync(DateTimeOffset instant, CancellationToken cancellationToken)
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById((await CalendarAsync(cancellationToken)).TimeZoneId);
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, zone).DateTime);
    }

    /// <summary>Start's checks and writes, under the trainee's row lock; true once something was written.</summary>
    private async Task<(TrainingCommandResult Result, bool Started)> StartUnderLockAsync(
        Guid listingId,
        StartHouseProgramRequest request,
        CancellationToken cancellationToken)
    {
        // Read again under the lock: a leaving committed while this waited is what stands now.
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return (NotFound(), false);
        }

        var (client, today) = trainee.Value;
        var listing = await dbContext.HouseProgramListings.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == listingId, cancellationToken);
        if (listing is null)
        {
            return (NotFound(), false);
        }

        var earlier = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.AssignmentCommandId == request.IdempotencyKey)
            .Select(item => new { item.Id, item.ClientProfileId, item.Name, item.StartDate, item.EndDateExclusive })
            .SingleOrDefaultAsync(cancellationToken);
        if (earlier is not null)
        {
            // The same trainee, list entry and version replay the first program; anything else reused the key.
            var start = await dbContext.HouseProgramStarts.AsNoTracking()
                .SingleOrDefaultAsync(item => item.MesocycleId == earlier.Id, cancellationToken);
            return start is not null && earlier.ClientProfileId == client.Id && start.ListingId == listingId &&
                   start.TemplateVersionId == request.TemplateVersionId
                ? (Started(earlier.Id, listingId, earlier.Name, earlier.StartDate, earlier.EndDateExclusive), false)
                : (Conflict("idempotency_conflict", "This idempotency key was already used for another start."), false);
        }

        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (!access.IsAllowed)
        {
            return (new TrainingCommandResult(TrainingCommandStatus.Forbidden), false);
        }

        // A block whose Pro+ pass was cancelled is shut for good, its sessions following its plan, yet would still hold
        // its days: starting anew closes it, kept as cancelled with its reason, once no workout of it is open (TRN-034).
        // Saved inside this transaction, so a refusal below leaves it as it was.
        if (await CloseStrandedProgramsAsync(client.Id, today, cancellationToken) is { } stranded)
        {
            return (stranded, false);
        }

        var archived = await dbContext.ProgramTemplates.AsNoTracking()
            .AnyAsync(item => item.Id == listing.TemplateId && item.IsArchived, cancellationToken);
        var latest = archived
            ? null
            : (await LatestPublishedVersionsAsync([listing.TemplateId], cancellationToken))
                .GetValueOrDefault(listing.TemplateId);
        var version = latest is null ? null : await LoadTemplateVersionAsync(latest.Id, cancellationToken);
        var pass = await HouseProgramPlans.GrantingPassAsync(dbContext, client.Id, today, cancellationToken);
        var facts = await TraineeFactsAsync(
            client.Id,
            today,
            version is null ? [] : LiftsNeedingMax(version).ToArray(),
            cancellationToken);
        var verdict = Evaluate(listing, version, request.TemplateVersionId, true, pass, facts, today);
        if (verdict.Code is not null)
        {
            return (Conflict(verdict.Code, verdict.Message!), false);
        }

        var assignment = new AssignMesocycleRequest(
            pass!.EnrollmentId,
            version!.Id,
            today,
            MesocycleKind.Primary,
            verdict.Unit,
            listing.LoadIncrement,
            listing.LoadRoundingMode,
            verdict.Picks
                .Select(item => new WorkingMaxSelectionRequest(
                    item.ExerciseId,
                    item.Pick.Source == HouseProgramMaxSource.Typed ? item.Pick.Id : null,
                    item.Pick.Value,
                    verdict.Unit,
                    CarriedFromMaxId: item.Pick.Source == HouseProgramMaxSource.LastProgram ? item.Pick.Id : null))
                .ToArray(),
            request.IdempotencyKey,
            Name: null,
            RevealAllWeeks: true);
        var endExclusive = HouseProgramRules.EndExclusive(today, version.Weeks.Count);
        var coverage = await EvaluateCoverageAsync(client.Id, pass.EnrollmentId, today, endExclusive, cancellationToken);
        if (!coverage.Exists || !coverage.Decision.IsAuthorized)
        {
            return (Conflict(
                HouseProgramCodes.DoesNotFit,
                coverage.Decision.Reason ?? "This program does not fit inside your plan."), false);
        }

        var (mesocycle, _) = await AddMesocycleSnapshotAsync(
            client.Id,
            assignment,
            version,
            null,
            new MesocycleSnapshotTerms(
                PublishEveryWeek: true,
                LifecycleReason: TraineeStartReason,
                WorkingMaxReason: TraineeMaxReason,
                // TRN-044: the weekdays read under the lock; a count of days or "Not sure yet" keeps none.
                OwnDays: new MesocycleOwnDays(TraineeAnswersRule.FromBits(client.TrainingDays), TraineeStartOwnDaysReason)),
            cancellationToken);
        dbContext.HouseProgramStarts.Add(HouseProgramStart.Record(listing, mesocycle, version.Id));
        await dbContext.SaveChangesAsync(cancellationToken);
        return (Started(mesocycle.Id, listing.Id, mesocycle.Name, mesocycle.StartDate, mesocycle.EndDateExclusive), true);
    }

    /// <summary>
    /// Why a program cannot start today, in Start's order (TRN-034), with what the read says beside it. A null code
    /// starts it, from the picks.
    /// </summary>
    private static HouseProgramVerdict Evaluate(
        HouseProgramListing listing,
        ProgramTemplateVersion? version,
        Guid? askedVersionId,
        bool trainingOpen,
        HouseProgramPlans.Pass? pass,
        TraineeFacts facts,
        DateOnly today)
    {
        var unit = version is null ? new HouseProgramUnit(false, TrainingLoadUnit.Kilogram) : UnitOf(version);
        var weeks = version?.Weeks.Count ?? 0;
        var (maxes, picks, missing) = version is null || unit.IsMixed
            ? ([], [], [])
            : MaxesFor(version, unit.Unit, facts);
        // The last day to start inside the pass; none when the block is longer than the pass.
        DateOnly? lastStartDay = pass is null || version is null ||
                                 HouseProgramRules.LastStartDay(pass.EndDateExclusive, weeks) < pass.StartDate
            ? null
            : HouseProgramRules.LastStartDay(pass.EndDateExclusive, weeks);
        HouseProgramVerdict Refuse(string code, string message, DateOnly? opensOn = null) =>
            new(code, message, unit.Unit, maxes, picks, opensOn, lastStartDay);

        if (!trainingOpen)
        {
            return Refuse("training_closed", "Training is closed for you right now.");
        }

        if (!listing.IsOffered || version is null)
        {
            return Refuse(
                HouseProgramCodes.NotOffered,
                "TB Gym no longer offers this program. Pick another from the list.");
        }

        // TB Gym's starter is followed, never copied as a dated program (TRN-038, CX11a1). By the stored mark: one whose
        // newer version needs a max, out of the trainee's slot, is not started either.
        if (listing.StartsHere)
        {
            return Refuse(StarterFollowRule.StarterCode, StarterFollowRule.StarterMessage);
        }

        if (pass is null)
        {
            return Refuse(
                HouseProgramCodes.NeedsPass,
                $"Starting a program needs {HouseTierNames.Pro}. {HouseTierNames.Free} stays yours, with everything you logged.");
        }

        if (askedVersionId is { } asked && asked != version.Id)
        {
            return Refuse(HouseProgramCodes.Changed, ProgramChangedMessage);
        }

        if (unit.IsMixed)
        {
            return Refuse(
                HouseProgramCodes.MixedUnits,
                "This program mixes kg and lb, so it can't be started until TB Gym puts it in one unit.");
        }

        var before = listing.RunPosition is > 1
            ? facts.Offered.FirstOrDefault(item =>
                item.RunKey == listing.RunKey && item.RunPosition == listing.RunPosition - 1)
            : null;
        var opening = HouseProgramRules.Opening(
            listing.RunPosition,
            facts.Starts
                .Where(start => (before is not null && start.ListingId == before.Id) ||
                    (start.RunKey is not null && start.RunKey == listing.RunKey && start.RunPosition is not null))
                .Select(start => new HouseProgramRunBlock(
                    before is not null && start.ListingId == before.Id ? listing.RunPosition!.Value - 1 : start.RunPosition!.Value,
                    start.StartDate,
                    start.EndDateExclusive,
                    start.IsCancelled)),
            today);
        if (!opening.IsOpen)
        {
            var position = listing.RunPosition!.Value;
            return opening.BlockBeforeStarted
                ? Refuse(
                    HouseProgramCodes.BlockNotOpen,
                    $"Block {position} of {listing.RunName} opens on {HouseProgramRules.Day(opening.OpensOn!.Value)}, once block {position - 1} has ended.",
                    opening.OpensOn)
                : Refuse(
                    HouseProgramCodes.BlockNotOpen,
                    before is null
                        ? $"This is block {position} of {listing.RunName}, and block {position - 1} isn't offered now, so it can't start yet."
                        : $"This is block {position} of {listing.RunName}. Start block {position - 1} first.");
        }

        var endExclusive = HouseProgramRules.EndExclusive(today, weeks);
        var holding = facts.Holding
            .Where(item => item.StartDate < endExclusive && item.EndDateExclusive > today)
            .ToArray();
        if (holding.Length > 0)
        {
            var freeOn = holding.Max(item => item.EndDateExclusive);
            var open = holding.FirstOrDefault(item => item.HasOpenWorkoutUnderEndedPass);
            // A finished program keeps its days (TRN-013), so it is said as finished, never as running (L151).
            var inTheWay = holding[0].IsFinished
                ? $"You finished \"{holding[0].Name}\", and it keeps its days until {HouseProgramRules.Day(freeOn.AddDays(-1))}."
                : $"\"{holding[0].Name}\" runs until {HouseProgramRules.Day(freeOn.AddDays(-1))}.";
            // T16b's words for a workout left open under a cancelled plan (CX20a2), in straight quotes as Start's other
            // sentences (the lead's call L155).
            return Refuse(
                HouseProgramCodes.Overlap,
                open is not null
                    ? $"Finish the workout you started in \"{open.Name}\" first. Then you can start another program."
                    : $"{inTheWay} One program at a time" +
                      (lastStartDay is { } last && freeOn <= last
                          ? $": this one can start from {HouseProgramRules.Day(freeOn)}."
                          : "."),
                open is not null ? null : freeOn);
        }

        if (!HouseProgramRules.Fits(today, weeks, pass.StartDate, pass.EndDateExclusive))
        {
            var passDays = pass.EndDateExclusive.DayNumber - pass.StartDate.DayNumber;
            return Refuse(
                HouseProgramCodes.DoesNotFit,
                weeks * 7 > passDays
                    ? $"This block runs {weeks} weeks, longer than your plan, so it can't start on it."
                    : $"This block runs {weeks} weeks and your {HouseTierNames.Pro} plan ends on {HouseProgramRules.Day(pass.EndDateExclusive.AddDays(-1))}, so the last day to start it was {HouseProgramRules.Day(lastStartDay!.Value)}. Start it on your next plan.");
        }

        // TRN-041 (the lead's call L158): three starts a house day, a stopped one too, said only where nothing above stands
        // in the way. A key replayed is answered before this, so it never counts.
        if (!HouseProgramRules.StartsLeftToday(facts.Starts.Count(start => start.StartDate == today)))
        {
            return Refuse(
                HouseProgramCodes.DailyLimit,
                $"You have started {HouseProgramRules.MaximumStartsPerDay} programs today, the most one day holds. Start the next one tomorrow.",
                today.AddDays(1));
        }

        if (missing.Count > 0)
        {
            return Refuse(
                HouseProgramCodes.NeedsMaxes,
                $"Type your max for {HouseProgramRules.Names(missing)} first, in {UnitWord(unit.Unit)}: this program works its weights out from it.");
        }

        return new HouseProgramVerdict(null, null, unit.Unit, maxes, picks, null, lastStartDay);
    }

    private static (IReadOnlyList<HouseProgramMaxView> Maxes, IReadOnlyList<(Guid ExerciseId, HouseProgramMaxPick Pick)> Picks,
        IReadOnlyList<string> Missing) MaxesFor(ProgramTemplateVersion version, TrainingLoadUnit unit, TraineeFacts facts)
    {
        var views = new List<HouseProgramMaxView>();
        var picks = new List<(Guid, HouseProgramMaxPick)>();
        var missing = new List<string>();
        var strengthUnit = ToStrengthUnit(unit);
        foreach (var (exerciseId, name) in LiftsNeedingMaxWithNames(version))
        {
            var recorded = facts.Recorded
                .Where(item => item.ExerciseId == exerciseId && item.Unit == strengthUnit)
                .Select(item => new HouseProgramMaxCandidate(
                    item.Id,
                    item.Value,
                    item.EffectiveDate,
                    item.Kind == StrengthMaxKind.CoachWorkingMax,
                    item.CreatedAtUtc))
                .ToArray();
            HouseProgramMaxCandidate? carried = null;
            if (facts.Previous is { } previous && previous.LoadUnit == unit &&
                previous.Maxes.TryGetValue(exerciseId, out var snapshot))
            {
                carried = new HouseProgramMaxCandidate(
                    snapshot.Id,
                    snapshot.Value,
                    previous.LocalDate(snapshot.CreatedAtUtc),
                    true,
                    snapshot.CreatedAtUtc);
            }

            var pick = HouseProgramRules.PickMax(recorded, carried);
            views.Add(new HouseProgramMaxView(exerciseId, name, unit, pick?.Value, pick?.Source, pick?.On));
            if (pick is null)
            {
                missing.Add(name);
            }
            else
            {
                picks.Add((exerciseId, pick));
            }
        }

        return (views, picks, missing);
    }

    /// <summary>What a trainee's programs and maxes are, read once for the list or a Start.</summary>
    private async Task<TraineeFacts> TraineeFactsAsync(
        Guid clientProfileId,
        DateOnly today,
        IReadOnlyCollection<Guid> liftsNeedingMax,
        CancellationToken cancellationToken)
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById(await dbContext.Tenants.AsNoTracking()
            .Where(item => item.Id == tenantContext.TenantId)
            .Select(item => item.TimeZoneId)
            .SingleAsync(cancellationToken));
        var startRows = await (
            from start in dbContext.HouseProgramStarts.AsNoTracking()
            join block in dbContext.TrainingMesocycles.AsNoTracking()
                on new { start.TenantId, Id = start.MesocycleId } equals new { block.TenantId, block.Id }
            join pass in dbContext.ClientEnrollments.AsNoTracking()
                on new { start.TenantId, Id = start.EnrollmentId } equals new { pass.TenantId, pass.Id }
            where start.ClientProfileId == clientProfileId
            select new
            {
                start.ListingId,
                start.RunKey,
                start.RunPosition,
                start.StartDate,
                block.EndDateExclusive,
                ProgramCancelled = block.Status == MesocycleStatus.Cancelled,
                ProgramCancelledAtUtc = dbContext.MesocycleLifecycleEvents
                    .Where(item => item.MesocycleId == block.Id && item.EventType == MesocycleLifecycleEventType.Cancelled)
                    .Min(item => (DateTimeOffset?)item.OccurredAtUtc),
                PassCancelledAtUtc = pass.Status == EnrollmentStatus.Cancelled ? pass.CancelledAtUtc : null,
            })
            .ToListAsync(cancellationToken);
        // A block whose pass was cancelled has ended on that day, for the run, even once Start or a Stop closed it after
        // (the row's "or its pass has ended"); a block stopped by the trainee, or cancelled by the staff, while its pass ran
        // does not count, even once that pass is cancelled later: the two cancel times decide (TRN-041, the lead's call
        // L159).
        var starts = startRows
            .Select(row => row.PassCancelledAtUtc is { } cancelledAt &&
                           !(row.ProgramCancelled && row.ProgramCancelledAtUtc is { } blockCancelledAt && blockCancelledAt < cancelledAt)
                ? new TraineeStart(
                    row.ListingId,
                    row.RunKey,
                    row.RunPosition,
                    row.StartDate,
                    Earlier(row.EndDateExclusive, DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(cancelledAt, zone).DateTime)),
                    false)
                : new TraineeStart(row.ListingId, row.RunKey, row.RunPosition, row.StartDate, row.EndDateExclusive, row.ProgramCancelled))
            .ToArray();
        var holding = await HoldingProgramsAsync(clientProfileId, today, cancellationToken);
        var offered = await dbContext.HouseProgramListings.AsNoTracking()
            .Where(item => item.IsOffered)
            .Select(item => new OfferedEntry(item.Id, item.RunKey, item.RunPosition))
            .ToListAsync(cancellationToken);
        var lifts = liftsNeedingMax.ToArray();
        var recorded = lifts.Length == 0
            ? []
            : await dbContext.StrengthMaxRecords.AsNoTracking()
                .Where(item => item.ClientProfileId == clientProfileId && lifts.Contains(item.ExerciseId))
                .Select(item => new RecordedMax(
                    item.Id, item.ExerciseId, item.Kind, item.Value, item.Unit, item.EffectiveDate, item.CreatedAtUtc))
                .ToListAsync(cancellationToken);
        var previous = lifts.Length == 0 ? null : await LoadPreviousProgramAsync(clientProfileId, cancellationToken);
        return new TraineeFacts(starts, holding, recorded, previous, offered);
    }

    private static DateOnly Earlier(DateOnly first, DateOnly second) => first <= second ? first : second;

    /// <summary>
    /// The programs that hold their dates (TRN-011, TRN-013), in two queries: a cancelled one alone frees them, and Start
    /// closes a block whose pass was cancelled unless a workout of it is still open. A finished one keeps its days.
    /// </summary>
    private async Task<HoldingProgram[]> HoldingProgramsAsync(
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var stranded = await StrandedProgramsAsync(clientProfileId, today, cancellationToken);
        return (await dbContext.TrainingMesocycles.AsNoTracking()
                .Where(item => item.ClientProfileId == clientProfileId && item.Kind == MesocycleKind.Primary &&
                    item.BlocksPrimaryOverlap && item.EndDateExclusive > today)
                .OrderBy(item => item.StartDate).ThenBy(item => item.Id)
                .Select(item => new { item.Id, item.Name, item.StartDate, item.EndDateExclusive, item.Status })
                .ToListAsync(cancellationToken))
            .Where(item => !stranded.TryGetValue(item.Id, out var hasOpenWorkout) || hasOpenWorkout)
            .Select(item => new HoldingProgram(
                item.Id,
                item.Name,
                item.StartDate,
                item.EndDateExclusive,
                stranded.ContainsKey(item.Id),
                item.Status == MesocycleStatus.Completed))
            .ToArray();
    }

    /// <summary>
    /// A trainee's started blocks whose Pro+ pass was cancelled while they still hold days (not cancelled, not finished,
    /// not ended), each with whether a workout of it is still open.
    /// </summary>
    private async Task<Dictionary<Guid, bool>> StrandedProgramsAsync(
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken) =>
        await StrandedBlocks(clientProfileId, today)
            .Select(block => new
            {
                block.Id,
                Open = dbContext.WorkoutExecutions.Any(execution =>
                    execution.MesocycleId == block.Id && execution.Status == WorkoutExecutionStatus.InProgress),
            })
            .ToDictionaryAsync(item => item.Id, item => item.Open, cancellationToken);

    /// <summary>The blocks <see cref="StrandedProgramsAsync"/> names: started from the shelf, their plan cancelled, still holding days.</summary>
    private IQueryable<TrainingMesocycle> StrandedBlocks(Guid clientProfileId, DateOnly today) =>
        from start in dbContext.HouseProgramStarts.AsNoTracking()
        join block in dbContext.TrainingMesocycles.AsNoTracking()
            on new { start.TenantId, Id = start.MesocycleId } equals new { block.TenantId, block.Id }
        join pass in dbContext.ClientEnrollments.AsNoTracking()
            on new { start.TenantId, Id = start.EnrollmentId } equals new { pass.TenantId, pass.Id }
        where start.ClientProfileId == clientProfileId && pass.Status == EnrollmentStatus.Cancelled &&
              block.Status == MesocycleStatus.Planned && block.BlocksPrimaryOverlap && block.EndDateExclusive > today
        select block;

    /// <summary>
    /// Whether finishing this session leaves its block open though every session is then done (E2, the trainee plan's
    /// CX20a2, the lead's call L154): in the house, a block the trainee started from the shelf whose plan was cancelled.
    /// Completed, it would keep its days to its last day (TRN-013) and hold the next Start; left open, it holds none once
    /// no workout of it is open, and that Start closes it. A paused plan's, one ended by its date, a coach's program and
    /// every coaching space complete as before. Asked only of a self-directed trainee's session that would complete the
    /// block, so a coach's client costs no query more.
    /// </summary>
    private async Task<bool> FinishLeavesProgramOpenAsync(
        ClientProfile client,
        TrainingMesocycle mesocycle,
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        if (!client.IsSelfDirected ||
            !mesocycle.Weeks.SelectMany(week => week.Sessions).All(session => session.IsCompleted || session.Id == sessionId))
        {
            return false;
        }

        var calendar = await CalendarAsync(cancellationToken);
        return calendar.IsHouse &&
               await StrandedBlocks(mesocycle.ClientProfileId, calendar.Today)
                   .AnyAsync(block => block.Id == mesocycle.Id, cancellationToken);
    }

    /// <summary>The tag of the shelf's one read of the running program's plan and its workout left open (CX20a2).</summary>
    internal const string RunningPlanTag = "House programs: the running program's plan and its workout left open";

    /// <summary>
    /// The running program as the shelf reads it (TRN-040, the lead's calls L153 and L156): whether its own plan grants
    /// Training today and the session of its oldest workout in progress, in one query; its plan cancelled when Start would
    /// close it (a stranded block, which holds its days only while that workout is open). Since CX20a3 the same query
    /// reads its list entry and its version (TRN-041).
    /// </summary>
    private async Task<HouseProgramRunningView> RunningViewAsync(
        HoldingProgram running,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var granting = HouseProgramPlans.Granting(dbContext, today);
        var read = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(block => block.Id == running.Id)
            .Select(block => new
            {
                Granting = granting.Any(plan => plan.Id == block.EnrollmentId),
                OpenSessionId = dbContext.WorkoutExecutions
                    .Where(execution => execution.MesocycleId == block.Id &&
                        execution.Status == WorkoutExecutionStatus.InProgress && execution.TrainingSessionId != null)
                    .OrderBy(execution => execution.ScheduledDateSnapshot).ThenBy(execution => execution.Id)
                    .Select(execution => execution.TrainingSessionId)
                    .FirstOrDefault(),
                // CX20a3 (the lead's call L162): the list entry it was started from, none for a coach's program, and the
                // version Stop sends.
                ListingId = dbContext.HouseProgramStarts
                    .Where(start => start.MesocycleId == block.Id)
                    .Select(start => (Guid?)start.ListingId)
                    .FirstOrDefault(),
                block.Version,
            })
            .TagWith(RunningPlanTag)
            .SingleAsync(cancellationToken);
        var planEnded = !read.Granting;
        return new HouseProgramRunningView(
            running.Id,
            running.Name,
            running.StartDate,
            running.EndDateExclusive,
            planEnded,
            planEnded && running.HasOpenWorkoutUnderEndedPass,
            read.OpenSessionId,
            read.ListingId,
            read.Version);
    }

    /// <summary>
    /// Closes, under Start's lock, each started block whose Pro+ pass was cancelled, so its days are free for the next
    /// program; null when nothing stands in the way, or the refusal when a workout of such a block is still open.
    /// </summary>
    private async Task<TrainingCommandResult?> CloseStrandedProgramsAsync(
        Guid clientProfileId,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var stranded = await StrandedProgramsAsync(clientProfileId, today, cancellationToken);
        if (stranded.Count == 0)
        {
            return null;
        }

        foreach (var (mesocycleId, hasOpenWorkout) in stranded)
        {
            if (hasOpenWorkout)
            {
                // Evaluate names it: the trainee finishes that workout first (the finish route stays open).
                continue;
            }

            var block = await LoadMesocycleAsync(mesocycleId, tracking: true, cancellationToken);
            if (block is null)
            {
                continue;
            }

            var previous = block.Cancel(clock.UtcNow);
            dbContext.MesocycleLifecycleEvents.Add(MesocycleLifecycleEvent.Record(
                tenantContext.TenantId,
                block.Id,
                MesocycleLifecycleEventType.Cancelled,
                previous,
                MesocycleStatus.Cancelled,
                // The words are stored: rows written before CX03a keep "Its Pro+ pass was cancelled", as history does.
                $"Its {HouseTierNames.Pro} plan was cancelled; closed when the trainee started another program.",
                clock.UtcNow));
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        dbContext.ChangeTracker.Clear();
        return null;
    }

    /// <summary>The house's current self-directed trainee signed in, with the house's day; null for anyone else.</summary>
    private async Task<(ClientProfile Client, DateOnly Today)?> HouseTraineeHereAsync(CancellationToken cancellationToken)
    {
        var calendar = await CalendarAsync(cancellationToken);
        if (!calendar.IsHouse)
        {
            return null;
        }

        var client = await FindSelfClientAsync(cancellationToken);
        return client is { IsSelfDirected: true } ? (client, calendar.Today) : null;
    }

    /// <summary>
    /// In the house, whether a program's sessions are shut today: the plan it sits under no longer grants Training,
    /// whatever else does, since Free grants it beside every plan (TRN-034). Never outside the house.
    /// </summary>
    private async Task<bool> HouseProgramPlanClosedAsync(Guid enrollmentId, CancellationToken cancellationToken)
    {
        var calendar = await CalendarAsync(cancellationToken);
        return calendar.IsHouse &&
               !(await HouseProgramPlans.GrantingAsync(dbContext, [enrollmentId], calendar.Today, cancellationToken))
                   .Contains(enrollmentId);
    }

    /// <summary>
    /// Of these programs, the house's that have begun and whose plan no longer grants Training today (none outside the
    /// house). A program still to begin waits for its plan's first day, as TRN-023 shows it early.
    /// </summary>
    private async Task<IReadOnlySet<Guid>> HouseProgramsClosedAsync(
        Guid[] mesocycleIds,
        CancellationToken cancellationToken)
    {
        if (mesocycleIds.Length == 0)
        {
            return new HashSet<Guid>();
        }

        var calendar = await CalendarAsync(cancellationToken);
        if (!calendar.IsHouse)
        {
            return new HashSet<Guid>();
        }

        var ids = mesocycleIds.Distinct().ToArray();
        var plans = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => ids.Contains(item.Id) && item.StartDate <= calendar.Today)
            .Select(item => new { item.Id, item.EnrollmentId })
            .ToListAsync(cancellationToken);
        var granting = await HouseProgramPlans.GrantingAsync(
            dbContext,
            plans.Select(item => item.EnrollmentId).ToArray(),
            calendar.Today,
            cancellationToken);
        return plans.Where(item => !granting.Contains(item.EnrollmentId)).Select(item => item.Id).ToHashSet();
    }

    private static TrainingCommandResult ProgramPlanClosed() =>
        Conflict(
            HouseProgramCodes.PlanClosed,
            "This program came with a plan that isn't running now, so its sessions are closed. What you logged stays yours.");

    private async Task<IReadOnlyList<HouseProgramListingView>> ListingViewsAsync(
        IReadOnlyCollection<HouseProgramListing> listings,
        CancellationToken cancellationToken)
    {
        var templateIds = listings.Select(item => item.TemplateId).Distinct().ToArray();
        var templates = await dbContext.ProgramTemplates.AsNoTracking()
            .Where(item => templateIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        var versions = await LatestPublishedVersionsAsync(templateIds, cancellationToken);
        var listingIds = listings.Select(item => item.Id).ToArray();
        // SUB-022 (trainee plan CX20a1): the shortest Pro option on sale, read once for every listing.
        var shortest = listingIds.Length == 0 ? null : await HouseProgramPlans.ShortestOnSaleAsync(dbContext, cancellationToken);
        var started = await dbContext.HouseProgramStarts.AsNoTracking()
            .Where(item => listingIds.Contains(item.ListingId))
            .GroupBy(item => item.ListingId)
            .Select(group => new { group.Key, Count = group.Count() })
            .ToDictionaryAsync(item => item.Key, item => item.Count, cancellationToken);
        // TB Gym's starter followed (TRN-038, CX11a1), ended follows included, in one grouped count.
        var followed = await dbContext.StarterFollows.AsNoTracking()
            .Where(item => listingIds.Contains(item.ListingId))
            .GroupBy(item => item.ListingId)
            .Select(group => new { group.Key, Count = group.Count() })
            .ToDictionaryAsync(item => item.Key, item => item.Count, cancellationToken);
        string NameOf(HouseProgramListing listing) =>
            templates.TryGetValue(listing.TemplateId, out var template) ? template.Name : string.Empty;
        var views = listings
            .Select(listing =>
            {
                versions.TryGetValue(listing.TemplateId, out var version);
                var unit = version is null ? null : UnitOf(version);
                var startDays = StartDaysOf(listing, version, shortest);
                var counted = startDays is null ? null : shortest;
                return new HouseProgramListingView(
                    listing.Id,
                    listing.TemplateId,
                    NameOf(listing),
                    version?.Id,
                    version?.Weeks.Count,
                    unit is { IsMixed: false } ? unit.Unit : null,
                    unit?.IsMixed ?? false,
                    version is not null && LiftsNeedingMax(version).Any(),
                    listing.Suits,
                    listing.Promise,
                    listing.MinutesPerSession,
                    listing.Level,
                    listing.Place,
                    listing.StartsHere,
                    listing.ShelfOrder,
                    listing.RunName,
                    listing.RunPosition,
                    listing.LoadIncrement,
                    listing.LoadRoundingMode,
                    listing.IsOffered,
                    started.GetValueOrDefault(listing.Id),
                    followed.GetValueOrDefault(listing.Id),
                    listing.Version,
                    counted?.Days,
                    startDays,
                    startDays is { } days && HouseProgramRules.StartsTight(days),
                    counted?.OfferId,
                    counted?.PlanName,
                    counted?.Label,
                    listing.About);
            })
            .ToDictionary(view => view.ListingId);

        // TRN-034 (trainee plan CX19a): the offered ones in the trainees' order, then the withdrawn ones by name.
        var offered = HouseProgramRules.OrderShelf(listings
                .Where(item => item.IsOffered)
                .Select(item => ShelfEntry(item, versions.GetValueOrDefault(item.TemplateId), NameOf(item))))
            .Select(entry => views[entry.ListingId]);
        var withdrawn = views.Values
            .Where(item => !item.IsOffered)
            .OrderBy(item => item.TemplateName, StringComparer.OrdinalIgnoreCase)
            .ThenBy(item => item.ListingId);
        return [.. offered, .. withdrawn];
    }

    /// <summary>
    /// How many days the shortest Pro option on sale leaves to start a listing's latest published version (SUB-022,
    /// trainee plan CX20a1): none with no option on sale, for a program never published, and for one marked Start here,
    /// which is followed with no plan (TRN-038), by the stored mark as Start refuses it.
    /// </summary>
    private static int? StartDaysOf(
        HouseProgramListing listing,
        ProgramTemplateVersion? version,
        HouseProgramPlans.ShortestPlan? shortest) =>
        shortest is null || version is null || listing.StartsHere
            ? null
            : HouseProgramRules.StartDays(shortest.Days, version.Weeks.Count);

    /// <summary>
    /// Whether a listing starts here as a trainee reads it (trainee plan CX19a): marked, and its latest published version
    /// works no weight out from a max. A newer version that needs one takes it out of the slot with nothing written.
    /// </summary>
    private static bool StartsHereNow(HouseProgramListing listing, ProgramTemplateVersion? version) =>
        listing.StartsHere && version is not null && !LiftsNeedingMax(version).Any();

    /// <summary>
    /// A listing as the shelf's order reads it: the version's name where there is one (the name trainees read), else
    /// <paramref name="fallbackName"/>; whether it starts here now; and whether its own sets need a max, from its sets
    /// rather than the maxes a read names, which a version mixing kg and lb leaves empty (CX16a).
    /// </summary>
    private static HouseProgramShelfEntry ShelfEntry(
        HouseProgramListing listing,
        ProgramTemplateVersion? version,
        string? fallbackName) =>
        new(
            listing.Id,
            version?.NameSnapshot ?? fallbackName ?? string.Empty,
            listing.RunName,
            listing.RunKey,
            listing.RunPosition,
            listing.ShelfOrder,
            StartsHereNow(listing, version),
            listing.Place,
            version is not null && LiftsNeedingMax(version).Any());

    /// <summary>Each program's latest published version, its weeks down to its sets; programs never published are absent.</summary>
    private async Task<Dictionary<Guid, ProgramTemplateVersion>> LatestPublishedVersionsAsync(
        Guid[] templateIds,
        CancellationToken cancellationToken)
    {
        if (templateIds.Length == 0)
        {
            return [];
        }

        var ids = templateIds;
        var published = await dbContext.ProgramTemplateVersions.AsNoTracking()
            .Where(item => ids.Contains(item.TemplateId) && item.IsPublished)
            .Select(item => new { item.Id, item.TemplateId, item.VersionNumber })
            .ToListAsync(cancellationToken);
        var latestIds = published
            .GroupBy(item => item.TemplateId)
            .Select(group => group.OrderByDescending(item => item.VersionNumber).First().Id)
            .ToArray();
        if (latestIds.Length == 0)
        {
            return [];
        }

        var versions = await dbContext.ProgramTemplateVersions.AsNoTracking()
            .Include(item => item.Weeks).ThenInclude(item => item.Sessions).ThenInclude(item => item.Exercises).ThenInclude(item => item.Sets)
            .Where(item => latestIds.Contains(item.Id))
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        return versions.ToDictionary(item => item.TemplateId);
    }

    private async Task<(string Name, string RunName)?> OfferedAtRunPlaceAsync(
        string runKey,
        int runPosition,
        Guid templateId,
        CancellationToken cancellationToken) =>
        await (
            from other in dbContext.HouseProgramListings.AsNoTracking()
            join template in dbContext.ProgramTemplates.AsNoTracking()
                on new { other.TenantId, Id = other.TemplateId } equals new { template.TenantId, template.Id }
            where other.IsOffered && other.RunKey == runKey && other.RunPosition == runPosition &&
                  other.TemplateId != templateId
            select new { template.Name, other.RunName })
            .FirstOrDefaultAsync(cancellationToken) is { } other0
            ? (other0.Name, other0.RunName!)
            : null;

    private static TrainingCommandResult RunPlaceTaken((string Name, string RunName) other, HouseProgramTerms terms) =>
        Conflict(
            HouseProgramCodes.PositionTaken,
            $"\"{other.Name}\" is already block {terms.RunPosition} of {other.RunName}. Give this one another place, or withdraw that one first.");

    /// <summary>The name of another offered program marked Start here at <paramref name="place"/>, if any (CX19a).</summary>
    private async Task<string?> StartingHereAtAsync(
        HouseProgramPlace place,
        Guid templateId,
        CancellationToken cancellationToken) =>
        await (
            from other in dbContext.HouseProgramListings.AsNoTracking()
            join template in dbContext.ProgramTemplates.AsNoTracking()
                on new { other.TenantId, Id = other.TemplateId } equals new { template.TenantId, template.Id }
            where other.IsOffered && other.StartsHere && other.Place == place && other.TemplateId != templateId
            select template.Name)
            .FirstOrDefaultAsync(cancellationToken);

    private static TrainingCommandResult StartHereTaken(string otherName, HouseProgramPlace place) =>
        Conflict(
            HouseProgramCodes.StartHereTaken,
            $"\"{otherName}\" is already Start here {(place == HouseProgramPlace.Home ? "at home" : "at a gym")}. Take Start here off it first, or withdraw it.");

    private static HouseProgramUnit UnitOf(ProgramTemplateVersion version) =>
        HouseProgramRules.UnitOf(version.Weeks
            .SelectMany(week => week.Sessions)
            .SelectMany(session => session.Exercises)
            .SelectMany(exercise => exercise.Sets)
            .Select(set => (set.LoadStrategy, set.LoadUnit)));

    private static IEnumerable<Guid> LiftsNeedingMax(ProgramTemplateVersion version) =>
        LiftsNeedingMaxWithNames(version).Select(item => item.ExerciseId);

    /// <summary>
    /// The library's kind of equipment, as it is now, for every exercise the shown versions prescribe (trainee plan
    /// CX16a), in one query. The workspace's own library rows only: an archived exercise counts, a trainee's own
    /// exercise is no program's. A library edit changes what the list says, never a started program (TRN-003).
    /// </summary>
    private async Task<Dictionary<Guid, HouseProgramEquipment>> EquipmentKindsAsync(
        IEnumerable<ProgramTemplateVersion> versions,
        CancellationToken cancellationToken)
    {
        var exerciseIds = versions.SelectMany(PrescribedExerciseIds).Distinct().ToArray();
        if (exerciseIds.Length == 0)
        {
            return [];
        }

        var rows = await dbContext.Exercises.AsNoTracking()
            .Where(item => exerciseIds.Contains(item.Id))
            .Select(item => new { item.Id, item.Equipment })
            .ToListAsync(cancellationToken);
        // By name: a library kind with no twin here fails loudly (the domain tests pin the two lists as one).
        return rows.ToDictionary(item => item.Id, item => Enum.Parse<HouseProgramEquipment>(item.Equipment.ToString()));
    }

    /// <summary>
    /// What a program needs: each kind of equipment its prescribed exercises use, in every week (shown or not), never
    /// the swaps it allows; each kind once, in the library's order. An id the library no longer holds adds nothing.
    /// </summary>
    private static HouseProgramEquipment[] EquipmentOf(
        ProgramTemplateVersion version,
        Dictionary<Guid, HouseProgramEquipment> kinds) =>
        [.. PrescribedExerciseIds(version)
            .Distinct()
            .Where(kinds.ContainsKey)
            .Select(id => kinds[id])
            .Distinct()
            .Order()];

    private static IEnumerable<Guid> PrescribedExerciseIds(ProgramTemplateVersion version) =>
        version.Weeks
            .SelectMany(week => week.Sessions)
            .SelectMany(session => session.Exercises)
            .Select(exercise => exercise.ExerciseId);

    /// <summary>The lifts whose sets work their weight out from a max (STR-002), in the order the program first meets them.</summary>
    private static IEnumerable<(Guid ExerciseId, string Name)> LiftsNeedingMaxWithNames(ProgramTemplateVersion version) =>
        version.Weeks.OrderBy(week => week.WeekNumber)
            .SelectMany(week => week.Sessions.OrderBy(session => session.Position))
            .SelectMany(session => session.Exercises.OrderBy(exercise => exercise.Position))
            .Where(exercise => exercise.Sets.Any(set => HouseProgramRules.NeedsMax(set.LoadStrategy)))
            .GroupBy(exercise => exercise.ExerciseId)
            .Select(group => (group.Key, group.First().ExerciseNameSnapshot));

    /// <summary>
    /// Week 1 as a trainee reads it before starting: each session, by its id in the program (CX11a1), with its lifts, how
    /// many sets and the reps asked.
    /// </summary>
    private static HouseProgramSampleSessionView[] SampleWeek(ProgramTemplateVersion version)
    {
        var first = version.Weeks.OrderBy(week => week.WeekNumber).FirstOrDefault();
        return first is null
            ? []
            : first.Sessions.OrderBy(session => session.Position)
                .Select(session => new HouseProgramSampleSessionView(
                    session.Id,
                    session.Name,
                    session.DayOffset,
                    session.Exercises.OrderBy(exercise => exercise.Position)
                        .Select(exercise =>
                        {
                            var working = exercise.Sets.Where(set => set.SetType != TrainingSetType.WarmUp).ToArray();
                            var counted = working.Length > 0 ? working : exercise.Sets.ToArray();
                            return new HouseProgramSampleExerciseView(
                                exercise.ExerciseId,
                                exercise.ExerciseNameSnapshot,
                                exercise.IsMainLift,
                                exercise.Sets.Count,
                                counted.Min(set => set.RepetitionsMinimum),
                                counted.Max(set => set.RepetitionsMaximum ?? set.RepetitionsMinimum));
                        })
                        .ToArray()))
                .ToArray();
    }

    private static string UnitWord(TrainingLoadUnit unit) => unit == TrainingLoadUnit.Pound ? "lb" : "kg";

    private static TrainingCommandResult Started(
        Guid programId,
        Guid listingId,
        string name,
        DateOnly startDate,
        DateOnly endDateExclusive) =>
        new(
            TrainingCommandStatus.Success,
            HouseProgramStarted: new HouseProgramStartedView(programId, listingId, name, startDate, endDateExclusive));

    private sealed record HouseProgramVerdict(
        string? Code,
        string? Message,
        TrainingLoadUnit Unit,
        IReadOnlyList<HouseProgramMaxView> Maxes,
        IReadOnlyList<(Guid ExerciseId, HouseProgramMaxPick Pick)> Picks,
        DateOnly? OpensOn,
        DateOnly? LastStartDay);

    /// <summary>A trainee's start of a house program: its own start day, and the day its block ended or ends.</summary>
    private sealed record TraineeStart(
        Guid ListingId,
        string? RunKey,
        int? RunPosition,
        DateOnly StartDate,
        DateOnly EndDateExclusive,
        bool IsCancelled);

    /// <summary>A program holding its days; <c>IsFinished</c> when every session of it is done (its status Completed).</summary>
    private sealed record HoldingProgram(
        Guid Id,
        string Name,
        DateOnly StartDate,
        DateOnly EndDateExclusive,
        bool HasOpenWorkoutUnderEndedPass,
        bool IsFinished);

    private sealed record OfferedEntry(Guid Id, string? RunKey, int? RunPosition);

    private sealed record RecordedMax(
        Guid Id,
        Guid ExerciseId,
        StrengthMaxKind Kind,
        decimal Value,
        StrengthLoadUnit Unit,
        DateOnly EffectiveDate,
        DateTimeOffset CreatedAtUtc);

    private sealed record TraineeFacts(
        IReadOnlyList<TraineeStart> Starts,
        HoldingProgram[] Holding,
        IReadOnlyList<RecordedMax> Recorded,
        PreviousProgram? Previous,
        IReadOnlyList<OfferedEntry> Offered);

    /// <summary>
    /// What the shelf's builder reads beside a listing and its version: the same for every program of one read, the
    /// trainee's chosen weekdays and the house's week start among them (TRN-044), and since CX22a the caller's last run of
    /// each entry by its id (TRN-051).
    /// </summary>
    private sealed record ShelfFacts(
        bool TrainingOpen,
        HouseProgramPlans.Pass? Pass,
        TraineeFacts Facts,
        Dictionary<Guid, HouseProgramEquipment> Kinds,
        HouseProgramPlans.ShortestPlan? Shortest,
        DateOnly Today,
        IReadOnlyList<DayOfWeek> OwnDays,
        DayOfWeek WeekStartsOn,
        IReadOnlyDictionary<Guid, ShelfLastRun> LastRuns);
}
