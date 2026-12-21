using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

internal sealed partial class TrainingApplicationService : ITrainingApplicationService
{
    private readonly GymDbContext dbContext;
    private readonly IClock clock;
    private readonly ICurrentUser currentUser;
    private readonly ITenantContext tenantContext;
    private readonly ICoachingFeatureAccessService featureAccessService;
    private readonly CoachClientScope coachClientScope;
    private readonly HouseTierReader houseTiers;
    private readonly StrengthLoadRecommendationStrategy loadRecommendation = new();
    private readonly RpeChartLoadStrategy rpeChartRecommendation = new();

    public TrainingApplicationService(
        GymDbContext dbContext,
        IClock clock,
        ICurrentUser currentUser,
        ITenantContext tenantContext,
        ICoachingFeatureAccessService featureAccessService,
        CoachClientScope coachClientScope,
        HouseTierReader houseTiers)
    {
        this.dbContext = dbContext;
        this.clock = clock;
        this.currentUser = currentUser;
        this.tenantContext = tenantContext;
        this.featureAccessService = featureAccessService;
        this.coachClientScope = coachClientScope;
        this.houseTiers = houseTiers;
    }

    public async Task<ProgramTemplatePage> ListTemplatesAsync(
        int skip,
        int take,
        CancellationToken cancellationToken)
    {
        var query = dbContext.ProgramTemplates.AsNoTracking();
        var total = await query.CountAsync(cancellationToken);
        var templates = await query
            .OrderBy(item => item.Name)
            .ThenBy(item => item.Id)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);
        var items = await SummarizeTemplatesAsync(templates, cancellationToken);
        return new ProgramTemplatePage(total, skip, take, items);
    }

    public async Task<ProgramTemplateSummary?> GetTemplateAsync(
        Guid templateId,
        CancellationToken cancellationToken)
    {
        var template = await dbContext.ProgramTemplates.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == templateId, cancellationToken);
        return template is null
            ? null
            : (await SummarizeTemplatesAsync([template], cancellationToken)).Single();
    }

    private async Task<ProgramTemplateSummary[]> SummarizeTemplatesAsync(
        IReadOnlyList<ProgramTemplate> templates,
        CancellationToken cancellationToken)
    {
        var templateIds = templates.Select(item => item.Id).ToArray();
        var versions = await dbContext.ProgramTemplateVersions.AsNoTracking()
            .Where(item => templateIds.Contains(item.TemplateId))
            .Include(item => item.Weeks)
            .OrderByDescending(item => item.VersionNumber)
            .ToListAsync(cancellationToken);
        var byTemplate = versions.ToLookup(item => item.TemplateId);
        var drafts = await OwnDraftsByProgramAsync(templateIds, cancellationToken);
        return templates.Select(item => new ProgramTemplateSummary(
            item.Id,
            item.Name,
            item.CurrentVersionNumber,
            item.IsArchived,
            item.Version,
            byTemplate[item.Id].Select(version => new ProgramTemplateVersionSummary(
                version.Id,
                version.VersionNumber,
                version.NameSnapshot,
                version.IsPublished,
                version.Weeks.Count,
                version.CreatedAtUtc)).ToArray(),
            drafts.GetValueOrDefault(item.Id))).ToArray();
    }

    public async Task<ProgramTemplateVersionView?> GetTemplateVersionAsync(
        Guid templateVersionId,
        CancellationToken cancellationToken)
    {
        var version = await LoadTemplateVersionAsync(templateVersionId, cancellationToken);
        return version is null ? null : ToView(version);
    }

    public async Task<TrainingCommandResult> CreateTemplateAsync(
        SaveProgramTemplateRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var blueprint = await BuildProgramBlueprintAsync(request, cancellationToken);
            var template = ProgramTemplate.Create(tenantContext.TenantId, request.Name);
            var number = template.CreateNextVersion(request.Name);
            var version = ProgramTemplateVersion.Create(
                tenantContext.TenantId,
                template.Id,
                number,
                blueprint,
                request.Publish,
                clock.UtcNow);
            dbContext.ProgramTemplates.Add(template);
            dbContext.ProgramTemplateVersions.Add(version);
            await dbContext.SaveChangesAsync(cancellationToken);
            return SuccessTemplate(ToView(version));
        }
        catch (ArgumentException exception)
        {
            return Invalid("program", exception.PersonMessage());
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            return Conflict("template_conflict", "A conflicting program template was saved.");
        }
    }

    public async Task<IReadOnlyList<SavedSessionView>> ListSavedSessionsAsync(
        CancellationToken cancellationToken)
    {
        var saved = await dbContext.SavedSessionTemplates.AsNoTracking()
            .Where(item => !item.IsArchived)
            .OrderBy(item => item.Name)
            .ToListAsync(cancellationToken);
        var sessionIds = saved.Select(item => item.SourceTemplateSessionId).ToArray();
        var sessions = await LoadTemplateSessionsAsync(sessionIds, cancellationToken);
        return saved.Where(item => sessions.ContainsKey(item.SourceTemplateSessionId))
            .Select(item => new SavedSessionView(
                item.Id,
                item.Name,
                item.SourceTemplateVersionId,
                item.SourceTemplateSessionId,
                ToView(sessions[item.SourceTemplateSessionId])))
            .ToArray();
    }

    public async Task<TrainingCommandResult> SaveSessionAsync(
        SaveSessionTemplateRequest request,
        CancellationToken cancellationToken)
    {
        var session = await dbContext.ProgramTemplateSessions.AsNoTracking()
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .Include(item => item.Exercises).ThenInclude(item => item.Alternatives)
            .AsSplitQuery()
            .SingleOrDefaultAsync(item => item.Id == request.SourceTemplateSessionId, cancellationToken);
        if (session is null)
        {
            return NotFound();
        }

        var belongsToVersion = await dbContext.ProgramTemplateWeeks.AsNoTracking().AnyAsync(
            item => item.Id == session.TemplateWeekId && item.TemplateVersionId == request.SourceTemplateVersionId,
            cancellationToken);
        if (!belongsToVersion)
        {
            return Invalid("sourceTemplateVersionId", "The session does not belong to the selected immutable version.");
        }

        try
        {
            var saved = SavedSessionTemplate.Create(
                tenantContext.TenantId,
                request.Name,
                request.SourceTemplateVersionId,
                request.SourceTemplateSessionId);
            dbContext.SavedSessionTemplates.Add(saved);
            await dbContext.SaveChangesAsync(cancellationToken);
            return new TrainingCommandResult(
                TrainingCommandStatus.Success,
                SavedSession: new SavedSessionView(
                    saved.Id,
                    saved.Name,
                    saved.SourceTemplateVersionId,
                    saved.SourceTemplateSessionId,
                    ToView(session)));
        }
        catch (ArgumentException exception)
        {
            return Invalid("savedSession", exception.PersonMessage());
        }
    }

    public async Task<IReadOnlyList<MesocycleSummary>?> ListClientMesocyclesAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken)
    {
        if (!await dbContext.ClientProfiles.AsNoTracking()
                .AnyAsync(item => item.Id == clientProfileId, cancellationToken))
        {
            return null;
        }

        var items = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId)
            .OrderByDescending(item => item.StartDate)
            .ThenByDescending(item => item.Id)
            .ToListAsync(cancellationToken);
        return items.Select(item => new MesocycleSummary(
                item.Id,
                item.EnrollmentId,
                item.Name,
                item.StartDate,
                item.EndDateExclusive,
                item.Kind,
                item.GetEffectiveStatus(clock.UtcNow),
                item.RevealAllWeeks,
                item.Version,
                item.AskSetEffort))
            .ToArray();
    }

    public async Task<TrainingMesocycleView?> GetMesocycleAsync(
        Guid mesocycleId,
        CancellationToken cancellationToken)
    {
        var item = await LoadMesocycleAsync(mesocycleId, tracking: false, cancellationToken);
        if (item is null)
        {
            return null;
        }

        var view = await ToViewAsync(item, cancellationToken);
        // Where each lift stands (STR-019) rides this read alone, never a write's answer, and only while the coach's
        // read of the client's training is open (TRN-023); the block itself reads as before.
        if (!(await GetCoachTrainingAccessAsync(item.ClientProfileId, cancellationToken)).IsAllowed)
        {
            return view;
        }

        var standings = await ReadLiftStandingsAsync(item.ClientProfileId, cancellationToken);
        return view with { LiftStandings = standings.Where(standing => standing.MesocycleId == item.Id).ToArray() };
    }

    public async Task<TrainingCommandResult> AssignMesocycleAsync(
        Guid clientProfileId,
        AssignMesocycleRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            ArgumentNullException.ThrowIfNull(request.WorkingMaxes);
            if (request.IdempotencyKey == Guid.Empty)
            {
                return Invalid("idempotencyKey", "A non-empty idempotency key is required.");
            }

            var existing = await LoadMesocycleByCommandAsync(request.IdempotencyKey, cancellationToken);
            if (existing is not null)
            {
                return await IsSameAssignmentAsync(existing, clientProfileId, request, cancellationToken)
                    ? SuccessMesocycle(await ToViewAsync(existing, cancellationToken))
                    : Conflict("idempotency_conflict", "This idempotency key was already used for another assignment.");
            }

            if (!await dbContext.ClientProfiles.AsNoTracking()
                    .AnyAsync(item => item.Id == clientProfileId, cancellationToken))
            {
                return NotFound();
            }

            var templateVersion = await LoadTemplateVersionAsync(request.TemplateVersionId, cancellationToken);
            if (templateVersion is null || !templateVersion.IsPublished)
            {
                return Invalid("templateVersionId", "A published template version is required.");
            }

            var endDate = request.StartDate.AddDays(checked(templateVersion.Weeks.Count * 7));
            var coverage = await EvaluateCoverageAsync(
                clientProfileId,
                request.EnrollmentId,
                request.StartDate,
                endDate,
                cancellationToken);
            if (!coverage.Exists)
            {
                return NotFound();
            }

            if (!coverage.Decision.IsAuthorized)
            {
                return Invalid(
                    "enrollmentId",
                    coverage.Decision.Reason ?? "The enrollment does not authorize this mesocycle.");
            }

            if (request.Kind != MesocycleKind.Primary)
            {
                return Invalid("kind", "Phase 3 supports primary mesocycles only.");
            }

            var name = request.Name?.Trim();
            if (name is { Length: > ProgramNameMaximumLength })
            {
                return Invalid("name", $"Keep the name to {ProgramNameMaximumLength} characters or fewer.");
            }

            if (await HasPrimaryOverlapAsync(clientProfileId, request.StartDate, endDate, null, cancellationToken))
            {
                return await PrimaryOverlapConflictAsync(clientProfileId, request.StartDate, endDate, null, cancellationToken);
            }

            var (mesocycle, timeZoneId) = await AddMesocycleSnapshotAsync(
                clientProfileId,
                request,
                templateVersion,
                name,
                new MesocycleSnapshotTerms(
                    PublishEveryWeek: false,
                    LifecycleReason: "Assigned from a published program template.",
                    WorkingMaxReason: "Assignment working-max snapshot selected by coach."),
                cancellationToken);
            // The client hears of it in-app (ADR 0036), in the same transaction as the program itself; a trainee whom
            // nobody coaches hears that TB Gym set it up (CLI-026, NOT-006).
            if (await dbContext.ClientProfiles.AsNoTracking()
                    .Where(item => item.Id == clientProfileId)
                    .Select(item => new { item.UserId, item.IsSelfDirected })
                    .SingleOrDefaultAsync(cancellationToken) is { UserId: { } clientUserId } recipient)
            {
                TrainingNotices.ProgramAssigned(dbContext, tenantContext.TenantId, timeZoneId, clientUserId,
                    clientProfileId, mesocycle.Id,
                    await houseTiers.UncoachedTraineeAsync(clientProfileId, recipient.IsSelfDirected, cancellationToken),
                    clock.UtcNow);
            }

            await dbContext.SaveChangesAsync(cancellationToken);
            return SuccessMesocycle(await ToViewAsync(mesocycle, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("assignment", exception.PersonMessage());
        }
        catch (InvalidOperationException exception)
        {
            return Invalid("assignment", exception.PersonMessage());
        }
        catch (DbUpdateException exception) when (IsExclusionViolation(exception))
        {
            dbContext.ChangeTracker.Clear();
            var version = await dbContext.ProgramTemplateVersions.AsNoTracking()
                .Where(item => item.Id == request.TemplateVersionId)
                .Select(item => (int?)item.Weeks.Count).SingleOrDefaultAsync(cancellationToken);
            return await PrimaryOverlapConflictAsync(clientProfileId, request.StartDate,
                request.StartDate.AddDays((version ?? 1) * 7), null, cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            return Conflict("assignment_conflict", "The assignment conflicts with an existing request.");
        }
    }

    /// <summary>
    /// Adds a client's program, its first maxes, its copy of how to do each exercise and its Assigned event to the
    /// context, unsaved: the snapshot of a published version both Assign program and a trainee's Start make (TRN-001,
    /// TRN-003, TRN-012, TRN-034).
    /// </summary>
    private async Task<(TrainingMesocycle Mesocycle, string TimeZoneId)> AddMesocycleSnapshotAsync(
        Guid clientProfileId,
        AssignMesocycleRequest request,
        ProgramTemplateVersion templateVersion,
        string? name,
        MesocycleSnapshotTerms terms,
        CancellationToken cancellationToken)
    {
        var timeZoneId = await dbContext.Tenants.AsNoTracking()
            .Where(item => item.Id == tenantContext.TenantId)
            .Select(item => item.TimeZoneId)
            .SingleAsync(cancellationToken);
        var mesocycleId = Guid.CreateVersion7();
        var workingMaxes = await CreateWorkingMaxSnapshotsAsync(
            mesocycleId,
            clientProfileId,
            request,
            templateVersion,
            terms.WorkingMaxReason,
            cancellationToken);
        var snapshot = await BuildAssignmentBlueprintAsync(
            templateVersion,
            request,
            workingMaxes,
            cancellationToken);
        if (terms.PublishEveryWeek)
        {
            snapshot = snapshot with
            {
                Weeks = snapshot.Weeks.Select(week => week with { IsPublished = true }).ToArray(),
            };
        }

        // TRN-044 (trainee plan CX20a6, the lead's calls L174 and L175): a trainee's Start places every week's sessions, by
        // place, on the weekdays they chose, all or nothing for the block; the block's dates do not move.
        var followed = terms.OwnDays is { } own &&
                       HouseProgramDays.Follows(own.Chosen, snapshot.Weeks.Select(week => week.Sessions.Count));
        if (followed)
        {
            var chosen = terms.OwnDays!.Chosen;
            snapshot = snapshot with
            {
                Weeks = snapshot.Weeks.Select(week =>
                {
                    var offsets = HouseProgramDays.Offsets(request.StartDate, chosen, week.Sessions.Count);
                    return week with
                    {
                        Sessions = week.Sessions.Select((session, place) => session with { DayOffset = offsets[place] }).ToArray(),
                    };
                }).ToArray(),
            };
        }

        var mesocycle = TrainingMesocycle.CreateSnapshot(
            tenantContext.TenantId,
            clientProfileId,
            request.EnrollmentId,
            templateVersion.TemplateId,
            templateVersion.Id,
            string.IsNullOrEmpty(name) ? templateVersion.NameSnapshot : name,
            request.StartDate,
            timeZoneId,
            request.Kind,
            request.LoadUnit,
            request.LoadIncrement,
            request.LoadRoundingMode,
            request.IdempotencyKey,
            snapshot,
            mesocycleId,
            request.RevealAllWeeks,
            request.AskSetEffort);

        dbContext.MesocycleWorkingMaxSnapshots.AddRange(workingMaxes.Values);
        dbContext.TrainingMesocycles.Add(mesocycle);
        await AddProgramInstructionsAsync(mesocycle, isNew: true, cancellationToken);
        dbContext.MesocycleLifecycleEvents.Add(MesocycleLifecycleEvent.Record(
            tenantContext.TenantId,
            mesocycle.Id,
            MesocycleLifecycleEventType.Assigned,
            null,
            mesocycle.GetEffectiveStatus(clock.UtcNow),
            followed ? terms.OwnDays!.Reason : terms.LifecycleReason,
            clock.UtcNow));
        return (mesocycle, timeZoneId);
    }

    /// <summary>
    /// How a program's snapshot is made: every week shown, the words its records keep, and the trainee's own days to place
    /// it on (TRN-044), none for Assign program.
    /// </summary>
    private sealed record MesocycleSnapshotTerms(
        bool PublishEveryWeek,
        string LifecycleReason,
        string WorkingMaxReason,
        MesocycleOwnDays? OwnDays = null);

    /// <summary>The weekdays a trainee chose, and the Assigned event's reason where the block follows them (the lead's call L179).</summary>
    private sealed record MesocycleOwnDays(IReadOnlyCollection<DayOfWeek> Chosen, string Reason);

    public Task<TrainingCommandResult> UpdateMesocycleVisibilityAsync(
        Guid mesocycleId,
        UpdateMesocycleVisibilityRequest request,
        CancellationToken cancellationToken) =>
        MutateMesocycleAsync(
            mesocycleId,
            request.Version,
            item => item.SetRevealAllWeeks(request.RevealAllWeeks),
            cancellationToken);

    public Task<TrainingCommandResult> UpdateMesocycleSetEffortAsync(
        Guid mesocycleId,
        UpdateMesocycleSetEffortRequest request,
        CancellationToken cancellationToken) =>
        MutateMesocycleAsync(
            mesocycleId,
            request.Version,
            item => item.SetAskSetEffort(request.AskSetEffort),
            cancellationToken);

    public Task<TrainingCommandResult> SetWeekPublishedAsync(
        Guid mesocycleId,
        Guid weekId,
        SetWeekPublishedRequest request,
        CancellationToken cancellationToken) =>
        MutateMesocycleAsync(
            mesocycleId,
            request.Version,
            item => item.SetWeekPublished(weekId, request.IsPublished),
            cancellationToken);

    public async Task<TrainingCommandResult> RescheduleMesocycleAsync(
        Guid mesocycleId,
        RescheduleMesocycleRequest request,
        CancellationToken cancellationToken)
    {
        var mesocycle = await LoadMesocycleAsync(mesocycleId, tracking: true, cancellationToken);
        if (mesocycle is null)
        {
            return NotFound();
        }

        try
        {
            var newEnd = request.StartDate.AddDays(mesocycle.Weeks.Count * 7);
            var coverage = await EvaluateCoverageAsync(
                mesocycle.ClientProfileId,
                mesocycle.EnrollmentId,
                request.StartDate,
                newEnd,
                cancellationToken);
            if (!coverage.Exists || !coverage.Decision.IsAuthorized)
            {
                return Invalid(
                    "startDate",
                    coverage.Decision.Reason ?? "The rescheduled mesocycle is outside training coverage.");
            }

            if (await HasPrimaryOverlapAsync(
                    mesocycle.ClientProfileId,
                    request.StartDate,
                    newEnd,
                    mesocycle.Id,
                    cancellationToken))
            {
                return await PrimaryOverlapConflictAsync(mesocycle.ClientProfileId, request.StartDate, newEnd, mesocycle.Id, cancellationToken);
            }

            dbContext.Entry(mesocycle).Property(item => item.Version).OriginalValue = request.Version;
            var visibleBefore = await ClientVisibleWeeksAsync(mesocycle, cancellationToken);
            mesocycle.Reschedule(request.StartDate);
            await QueueClientWeekNoticesAsync(mesocycle, visibleBefore, cancellationToken);
            await dbContext.SaveChangesAsync(cancellationToken);
            return SuccessMesocycle(await ToViewAsync(mesocycle, cancellationToken));
        }
        catch (InvalidOperationException exception)
        {
            // A workout started (the screen stops offering it then, so a race or an API caller), or the
            // program is finished or cancelled (TRN-004, TRN-013).
            return Conflict("lifecycle_conflict", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
        catch (DbUpdateException exception) when (IsExclusionViolation(exception))
        {
            dbContext.ChangeTracker.Clear();
            return await PrimaryOverlapConflictAsync(mesocycle.ClientProfileId, request.StartDate,
                request.StartDate.AddDays(mesocycle.Weeks.Count * 7), mesocycle.Id, cancellationToken);
        }
    }

    public async Task<TrainingCommandResult> CancelMesocycleAsync(
        Guid mesocycleId,
        CancelMesocycleRequest request,
        CancellationToken cancellationToken)
    {
        var mesocycle = await LoadMesocycleAsync(mesocycleId, tracking: true, cancellationToken);
        if (mesocycle is null)
        {
            return NotFound();
        }

        try
        {
            dbContext.Entry(mesocycle).Property(item => item.Version).OriginalValue = request.Version;
            var previous = mesocycle.Cancel(clock.UtcNow);
            dbContext.MesocycleLifecycleEvents.Add(MesocycleLifecycleEvent.Record(
                tenantContext.TenantId,
                mesocycle.Id,
                MesocycleLifecycleEventType.Cancelled,
                previous,
                MesocycleStatus.Cancelled,
                request.Reason,
                clock.UtcNow));
            await dbContext.SaveChangesAsync(cancellationToken);
            return SuccessMesocycle(await ToViewAsync(mesocycle, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("reason", exception.PersonMessage());
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("lifecycle_conflict", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    public async Task<TrainingCommandResult> CompleteMesocycleAsync(
        Guid mesocycleId,
        CompleteMesocycleRequest request,
        CancellationToken cancellationToken)
    {
        var mesocycle = await LoadMesocycleAsync(mesocycleId, tracking: true, cancellationToken);
        if (mesocycle is null)
        {
            return NotFound();
        }

        try
        {
            dbContext.Entry(mesocycle).Property(item => item.Version).OriginalValue = request.Version;
            var notDone = mesocycle.Weeks.SelectMany(item => item.Sessions).Count(session => !session.IsCompleted);
            var previous = mesocycle.Complete(clock.UtcNow);
            dbContext.MesocycleLifecycleEvents.Add(MesocycleLifecycleEvent.Record(
                tenantContext.TenantId,
                mesocycle.Id,
                MesocycleLifecycleEventType.Completed,
                previous,
                MesocycleStatus.Completed,
                notDone == 0
                    ? "All programmed sessions were completed."
                    : $"Closed after its last day with {notDone} programmed session(s) not done.",
                clock.UtcNow));
            await dbContext.SaveChangesAsync(cancellationToken);
            return SuccessMesocycle(await ToViewAsync(mesocycle, cancellationToken));
        }
        catch (InvalidOperationException exception)
        {
            return Conflict("lifecycle_conflict", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    public async Task<TrainingCommandResult> ReplaceSessionAsync(
        Guid mesocycleId,
        Guid sessionId,
        ReplaceTrainingSessionRequest request,
        CancellationToken cancellationToken)
    {
        var mesocycle = await LoadMesocycleAsync(mesocycleId, tracking: true, cancellationToken);
        if (mesocycle is null)
        {
            return NotFound();
        }

        try
        {
            var session = mesocycle.Weeks.SelectMany(item => item.Sessions)
                .SingleOrDefault(item => item.Id == sessionId);
            if (session is null)
            {
                return NotFound();
            }

            if (session.ScheduledDate < await GetTenantTodayAsync(cancellationToken))
            {
                return Invalid("session", "Historical sessions cannot be reprogrammed.");
            }

            var baseBlueprint = await BuildSessionBlueprintAsync(request.Session, cancellationToken);
            var workingMaxes = await LoadWorkingMaxDictionaryAsync(mesocycle.Id, cancellationToken);
            var calculated = CalculateSessionBlueprint(baseBlueprint, mesocycle, workingMaxes);
            dbContext.Entry(mesocycle).Property(item => item.Version).OriginalValue = request.Version;
            var visibleBefore = await ClientVisibleWeeksAsync(mesocycle, cancellationToken);
            mesocycle.ReplaceFutureSession(sessionId, calculated);
            dbContext.ExercisePrescriptions.AddRange(session.Exercises);
            await AddProgramInstructionsAsync(mesocycle, isNew: false, cancellationToken);
            await QueueClientWeekNoticesAsync(mesocycle, visibleBefore, cancellationToken);
            await dbContext.SaveChangesAsync(cancellationToken);
            return SuccessMesocycle(await ToViewAsync(mesocycle, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("session", exception.PersonMessage());
        }
        catch (InvalidOperationException exception)
        {
            return Invalid("session", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            // Two changes at once each copied how to do a lift new to the program (TRN-012): the other one won.
            return ConcurrencyConflict();
        }
    }

    private async Task<TrainingCommandResult> MutateMesocycleAsync(
        Guid mesocycleId,
        uint version,
        Action<TrainingMesocycle> mutation,
        CancellationToken cancellationToken)
    {
        var mesocycle = await LoadMesocycleAsync(mesocycleId, tracking: true, cancellationToken);
        if (mesocycle is null)
        {
            return NotFound();
        }

        try
        {
            dbContext.Entry(mesocycle).Property(item => item.Version).OriginalValue = version;
            var visibleBefore = await ClientVisibleWeeksAsync(mesocycle, cancellationToken);
            mutation(mesocycle);
            await QueueClientWeekNoticesAsync(mesocycle, visibleBefore, cancellationToken);
            await dbContext.SaveChangesAsync(cancellationToken);
            return SuccessMesocycle(await ToViewAsync(mesocycle, cancellationToken));
        }
        catch (ArgumentException exception)
        {
            return Invalid("mesocycle", exception.PersonMessage());
        }
        catch (InvalidOperationException exception)
        {
            return Invalid("mesocycle", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

    private static bool IsExclusionViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.ExclusionViolation };

    private async Task<CoverageLookup> EvaluateCoverageAsync(
        Guid clientProfileId,
        Guid enrollmentId,
        DateOnly startDate,
        DateOnly endDateExclusive,
        CancellationToken cancellationToken)
    {
        var enrollment = await dbContext.ClientEnrollments.AsNoTracking()
            .Where(item => item.Id == enrollmentId && item.ClientProfileId == clientProfileId)
            .Select(item => new
            {
                item.Id,
                item.ClientProfileId,
                item.StartDate,
                item.EndDateExclusive,
                item.Status,
                item.HouseTier,
                IncludesTraining = item.Entitlements.Any(
                    entitlement => entitlement.Feature == CoachingFeature.Training),
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (enrollment is null)
        {
            return new CoverageLookup(false, new TrainingCoverageDecision(false, "The enrollment was not found."));
        }

        // Free holds a trainee's own workouts and never a program (SUB-019, TRN-011): programs start at Pro+.
        if (enrollment.HouseTier == HouseTier.Free)
        {
            return new CoverageLookup(
                true,
                new TrainingCoverageDecision(
                    false,
                    $"{HouseTierNames.Free} covers a trainee's own workouts, never a program. Choose another plan."));
        }

        var authorization = new TrainingCoverageAuthorization(
            enrollment.Id,
            enrollment.ClientProfileId,
            enrollment.StartDate,
            enrollment.EndDateExclusive,
            enrollment.IncludesTraining,
            enrollment.Status is EnrollmentStatus.Cancelled or EnrollmentStatus.Expired);
        return new CoverageLookup(
            true,
            TrainingCoveragePolicy.Evaluate(clientProfileId, startDate, endDateExclusive, authorization));
    }

    private static TrainingCommandResult SuccessTemplate(ProgramTemplateVersionView view) =>
        new(TrainingCommandStatus.Success, TemplateVersion: view);

    private static TrainingCommandResult SuccessMesocycle(TrainingMesocycleView view) =>
        new(TrainingCommandStatus.Success, Mesocycle: view);

    private static TrainingCommandResult NotFound() => new(TrainingCommandStatus.NotFound);

    private static TrainingCommandResult Invalid(string field, string message) =>
        new(
            TrainingCommandStatus.Invalid,
            Errors: new Dictionary<string, string[]> { [field] = [message] });

    private static TrainingCommandResult Conflict(string code, string message) =>
        new(TrainingCommandStatus.Conflict, Code: code, Message: message);

    private static TrainingCommandResult ConcurrencyConflict() =>
        Conflict("concurrency_conflict", "Training data was changed by another request.");

    private sealed record CoverageLookup(bool Exists, TrainingCoverageDecision Decision);
}
