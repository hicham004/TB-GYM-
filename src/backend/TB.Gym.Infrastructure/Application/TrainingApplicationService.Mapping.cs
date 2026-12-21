using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Media;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Training;
using LibraryLogging = TB.Gym.Modules.ExerciseLibrary.ExerciseLogging;
using StrengthLoadRoundingMode = TB.Gym.Modules.Strength.LoadRoundingMode;
using StrengthLoadUnit = TB.Gym.Modules.Strength.LoadUnit;

namespace TB.Gym.Infrastructure.Application;

internal sealed partial class TrainingApplicationService
{
    private async Task<ProgramBlueprint> BuildProgramBlueprintAsync(
        SaveProgramTemplateRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(request.Weeks);
        var sessions = request.Weeks.SelectMany(item => item.Sessions ?? []).ToArray();
        var exerciseRequests = sessions.SelectMany(item => item.Exercises ?? []).ToArray();
        var exerciseIds = exerciseRequests
            .SelectMany(item => item.ApprovedAlternativeExerciseIds.Prepend(item.ExerciseId))
            .Distinct()
            .ToArray();
        var names = await dbContext.Exercises.AsNoTracking()
            .Where(item => exerciseIds.Contains(item.Id) && !item.IsArchived)
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        if (names.Count != exerciseIds.Length)
        {
            throw new ArgumentException("Every prescribed exercise and alternative must be active in this workspace.");
        }

        return new ProgramBlueprint(
            request.Name,
            request.Description,
            request.Weeks.Select(week => new TrainingWeekBlueprint(
                week.Label,
                week.IsPublished,
                (week.Sessions ?? []).Select(session => ToBlueprint(session, names)).ToArray())).ToArray());
    }

    private async Task<TrainingSessionBlueprint> BuildSessionBlueprintAsync(
        TrainingSessionRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(request.Exercises);
        var ids = request.Exercises
            .SelectMany(item => item.ApprovedAlternativeExerciseIds.Prepend(item.ExerciseId))
            .Distinct()
            .ToArray();
        var names = await dbContext.Exercises.AsNoTracking()
            .Where(item => ids.Contains(item.Id) && !item.IsArchived)
            .ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        if (names.Count != ids.Length)
        {
            throw new ArgumentException("Every prescribed exercise and alternative must be active in this workspace.");
        }

        return await AttachCurrentMediaAsync(ToBlueprint(request, names), cancellationToken);
    }

    private static TrainingSessionBlueprint ToBlueprint(
        TrainingSessionRequest request,
        Dictionary<Guid, string> names) =>
        new(
            request.Name,
            request.DayOffset,
            request.CoachNotes,
            request.Exercises.Select(item => new ExercisePrescriptionBlueprint(
                item.ExerciseId,
                names[item.ExerciseId],
                item.Position,
                item.IsMainLift,
                item.ModificationPolicy,
                item.CoachNotes,
                item.ApprovedAlternativeExerciseIds,
                [],
                item.Sets.Select(ToBlueprint).ToArray())).ToArray());

    private static SetPrescriptionBlueprint ToBlueprint(SetPrescriptionRequest request)
    {
        if (request.ManualLoadOverride is not null && request.LoadStrategy == TrainingLoadStrategy.LastTimeStep)
        {
            throw new ArgumentException("A last time + step set takes no fixed load instead; type its starting weight.");
        }

        if (request.TargetRpe is not null && request.TargetRir is not null)
        {
            throw new ArgumentException("Specify RPE or RIR, not both, for a set.");
        }

        var targetRpe = request.TargetRpe ?? (request.TargetRir is { } rir
            ? TrainingExertion.RpeFromRir(rir)
            : null);
        if (targetRpe is { } rpe)
        {
            TrainingExertion.ValidateRpe(rpe);
        }

        if (request.ManualLoadOverride is { } manual)
        {
            if (manual is <= 0m or > 2_000m || request.LoadUnit is null)
            {
                throw new ArgumentException("A manual load override requires a positive load and unit.");
            }

            return new SetPrescriptionBlueprint(
                request.Position,
                request.SetType,
                request.RepetitionsMinimum,
                request.RepetitionsMaximum,
                TrainingLoadStrategy.Direct,
                manual,
                request.LoadUnit,
                PercentageWorkingMax: null,
                LoadStep: null,
                targetRpe,
                request.ExertionDisplayPreference,
                request.RestSeconds,
                request.Tempo,
                request.CoachNotes,
                IsManualLoadOverride: true);
        }

        if (request.LoadStrategy == TrainingLoadStrategy.RpeChart &&
            request.RepetitionsMaximum is { } chartRepetitions &&
            targetRpe is { } chartRpe &&
            !RtsRpeChart.Covers(chartRepetitions, chartRpe))
        {
            // The chart is never extrapolated (STR-010): the set must use a typed weight or another formula.
            throw new ArgumentException(
                $"{chartRepetitions} reps at RPE {chartRpe:0.#} is outside the chart. {RtsRpeChart.CoverageMessage}");
        }

        return new SetPrescriptionBlueprint(
            request.Position,
            request.SetType,
            request.RepetitionsMinimum,
            request.RepetitionsMaximum,
            request.LoadStrategy,
            request.DirectLoad,
            request.LoadUnit,
            request.PercentageWorkingMax,
            request.LoadStrategy == TrainingLoadStrategy.LastTimeStep ? request.LoadStep : null,
            targetRpe,
            request.ExertionDisplayPreference,
            request.RestSeconds,
            request.Tempo,
            request.CoachNotes);
    }

    private static ProgramBlueprint ToBlueprint(ProgramTemplateVersion version) =>
        new(
            version.NameSnapshot,
            version.DescriptionSnapshot,
            version.Weeks.OrderBy(item => item.WeekNumber).Select(week => new TrainingWeekBlueprint(
                week.Label,
                week.IsPublishedByDefault,
                week.Sessions.OrderBy(item => item.Position).Select(ToBlueprint).ToArray())).ToArray());

    private static TrainingSessionBlueprint ToBlueprint(ProgramTemplateSession session) =>
        new(
            session.Name,
            session.DayOffset,
            session.CoachNotes,
            session.Exercises.OrderBy(item => item.Position).Select(exercise => new ExercisePrescriptionBlueprint(
                exercise.ExerciseId,
                exercise.ExerciseNameSnapshot,
                exercise.Position,
                exercise.IsMainLift,
                exercise.ModificationPolicy,
                exercise.CoachNotes,
                exercise.Alternatives.Select(item => item.ExerciseId).ToArray(),
                [],
                exercise.Sets.OrderBy(item => item.Position).Select(ToBlueprint).ToArray())).ToArray());

    private static SetPrescriptionBlueprint ToBlueprint(ProgramTemplateSet set) =>
        new(
            set.Position,
            set.SetType,
            set.RepetitionsMinimum,
            set.RepetitionsMaximum,
            set.LoadStrategy,
            set.DirectLoad,
            set.LoadUnit,
            set.PercentageWorkingMax,
            set.LoadStep,
            set.TargetRpe,
            set.ExertionDisplayPreference,
            set.RestSeconds,
            set.Tempo,
            set.CoachNotes,
            IsManualLoadOverride: set.IsManualLoadOverride);

    private async Task<ProgramBlueprint> BuildAssignmentBlueprintAsync(
        ProgramTemplateVersion version,
        AssignMesocycleRequest request,
        IReadOnlyDictionary<Guid, MesocycleWorkingMaxSnapshot> workingMaxes,
        CancellationToken cancellationToken)
    {
        var source = ToBlueprint(version);
        var policy = CreateRoundingPolicy(request.LoadUnit, request.LoadIncrement, request.LoadRoundingMode);
        var calculated = source with
        {
            Weeks = source.Weeks.Select((week, weekIndex) => week with
            {
                Sessions = week.Sessions.Select(session => Located(
                    $"Week {weekIndex + 1}, {session.Name}",
                    () => CalculateSessionBlueprint(session, request.LoadUnit, policy, workingMaxes))).ToArray(),
            }).ToArray(),
        };
        return await AttachCurrentMediaAsync(calculated, cancellationToken);
    }

    private async Task<ProgramBlueprint> AttachCurrentMediaAsync(
        ProgramBlueprint blueprint,
        CancellationToken cancellationToken)
    {
        var exerciseIds = blueprint.Weeks.SelectMany(item => item.Sessions)
            .SelectMany(item => item.Exercises)
            .Select(item => item.ExerciseId)
            .Distinct()
            .ToArray();
        var rows = await (
            from link in dbContext.ExerciseMediaLinks.AsNoTracking()
            join asset in dbContext.MediaAssets.AsNoTracking()
                on new { link.TenantId, Id = link.MediaAssetId }
                equals new { asset.TenantId, asset.Id }
            where exerciseIds.Contains(link.ExerciseId) && asset.Status == MediaAssetStatus.Ready
            orderby link.DisplayOrder
            select new { link.ExerciseId, link.MediaAssetId })
            .ToListAsync(cancellationToken);
        var byExercise = rows.ToLookup(item => item.ExerciseId, item => item.MediaAssetId);
        return blueprint with
        {
            Weeks = blueprint.Weeks.Select(week => week with
            {
                Sessions = week.Sessions.Select(session => session with
                {
                    Exercises = session.Exercises.Select(exercise => exercise with
                    {
                        MediaAssetIds = byExercise[exercise.ExerciseId].ToArray(),
                    }).ToArray(),
                }).ToArray(),
            }).ToArray(),
        };
    }

    private async Task<TrainingSessionBlueprint> AttachCurrentMediaAsync(
        TrainingSessionBlueprint session,
        CancellationToken cancellationToken)
    {
        var wrapper = new ProgramBlueprint(
            "Session media snapshot",
            null,
            [new TrainingWeekBlueprint(null, true, [session])]);
        return (await AttachCurrentMediaAsync(wrapper, cancellationToken)).Weeks[0].Sessions[0];
    }

    private TrainingSessionBlueprint CalculateSessionBlueprint(
        TrainingSessionBlueprint session,
        TrainingMesocycle mesocycle,
        IReadOnlyDictionary<Guid, MesocycleWorkingMaxSnapshot> workingMaxes) =>
        CalculateSessionBlueprint(
            session,
            mesocycle.LoadUnit,
            CreateRoundingPolicy(
                mesocycle.LoadUnit,
                mesocycle.LoadIncrement,
                mesocycle.LoadRoundingMode),
            workingMaxes);

    /// <summary>A session's sets with their weights worked out; a refusal names the exercise and the set.</summary>
    private TrainingSessionBlueprint CalculateSessionBlueprint(
        TrainingSessionBlueprint session,
        TrainingLoadUnit loadUnit,
        LoadRoundingPolicy roundingPolicy,
        IReadOnlyDictionary<Guid, MesocycleWorkingMaxSnapshot> workingMaxes) =>
        session with
        {
            Exercises = session.Exercises.Select(exercise => exercise with
            {
                // Numbered by place, as the coach reads them, whatever positions the sets were stored at.
                Sets = exercise.Sets.Select(set => Located(
                    $"{exercise.ExerciseNameSnapshot}, set {exercise.Sets.Count(other => other.Position < set.Position) + 1}",
                    () => CalculateSetBlueprint(exercise.ExerciseId, set, loadUnit, roundingPolicy, workingMaxes)))
                    .ToArray(),
            }).ToArray(),
        };

    private SetPrescriptionBlueprint CalculateSetBlueprint(
        Guid exerciseId,
        SetPrescriptionBlueprint set,
        TrainingLoadUnit loadUnit,
        LoadRoundingPolicy roundingPolicy,
        IReadOnlyDictionary<Guid, MesocycleWorkingMaxSnapshot> workingMaxes)
    {
        if (set.LoadStrategy == TrainingLoadStrategy.None)
        {
            return set with
            {
                WorkingMaxSnapshotId = null,
                UnroundedRecommendedLoad = null,
                PrescribedLoad = null,
                CalculationStrategyKey = null,
                CalculationStrategyVersion = null,
                CalculationExplanation = null,
            };
        }

        if (set.LoadUnit != loadUnit)
        {
            throw new ArgumentException("Set load units must match the mesocycle load unit in Training Engine v1.");
        }

        if (set.LoadStrategy == TrainingLoadStrategy.Direct)
        {
            var value = set.DirectLoad ?? throw new ArgumentException("A direct set requires a load.");
            return set with
            {
                WorkingMaxSnapshotId = null,
                UnroundedRecommendedLoad = value,
                PrescribedLoad = value,
                CalculationStrategyKey = set.IsManualLoadOverride ? "ManualCoachOverride" : "CoachDirect",
                CalculationStrategyVersion = "1.0",
                CalculationExplanation = set.IsManualLoadOverride
                    ? "Manual coach override; no automatic rounding was applied."
                    : "Direct coach-prescribed load; no automatic rounding was applied.",
            };
        }

        if (set.LoadStrategy == TrainingLoadStrategy.LastTimeStep)
        {
            // Never worked out from a max or rounded (TRN-032, decision 22): the coach's starting weight, or none.
            var starting = set.DirectLoad is not null;
            return set with
            {
                WorkingMaxSnapshotId = null,
                UnroundedRecommendedLoad = set.DirectLoad,
                PrescribedLoad = set.DirectLoad,
                CalculationStrategyKey = starting ? "CoachStartingWeight" : null,
                CalculationStrategyVersion = starting ? "1.0" : null,
                CalculationExplanation = starting
                    ? "Starting weight typed by the coach; no automatic rounding was applied."
                    : null,
            };
        }

        if (!workingMaxes.TryGetValue(exerciseId, out var workingMax))
        {
            throw new ArgumentException($"Exercise {exerciseId} requires a selected working max.");
        }

        if (ToTrainingUnit(workingMax.Unit) != loadUnit)
        {
            throw new ArgumentException("Working-max and mesocycle load units must match.");
        }

        var strategy = set.LoadStrategy switch
        {
            TrainingLoadStrategy.PercentageWorkingMax => PrescriptionLoadStrategy.PercentageWorkingMax,
            TrainingLoadStrategy.RpeBasedEpley => PrescriptionLoadStrategy.RpeBasedEpley,
            TrainingLoadStrategy.RpeChart => PrescriptionLoadStrategy.RpeChart,
            _ => throw new ArgumentOutOfRangeException(nameof(set)),
        };
        var input = new LoadRecommendationInput(
            strategy,
            null,
            set.PercentageWorkingMax,
            workingMax.Value,
            set.RepetitionsMaximum,
            set.TargetRpe,
            ToStrengthUnit(loadUnit));
        var recommendation = strategy == PrescriptionLoadStrategy.RpeChart
            ? rpeChartRecommendation.Recommend(input)
            : loadRecommendation.Recommend(input);
        var prescribed = roundingPolicy.Round(recommendation.Value);
        return set with
        {
            WorkingMaxSnapshotId = workingMax.Id,
            UnroundedRecommendedLoad = recommendation.Value,
            PrescribedLoad = prescribed,
            CalculationStrategyKey = recommendation.StrategyKey,
            CalculationStrategyVersion = recommendation.StrategyVersion,
            CalculationExplanation = $"{recommendation.Explanation} {roundingPolicy.Describe(prescribed)}",
        };
    }

    private async Task<Dictionary<Guid, MesocycleWorkingMaxSnapshot>> CreateWorkingMaxSnapshotsAsync(
        Guid mesocycleId,
        Guid clientProfileId,
        AssignMesocycleRequest request,
        ProgramTemplateVersion templateVersion,
        string selectedReason,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request.WorkingMaxes);
        var relevantExerciseIds = templateVersion.Weeks
            .SelectMany(item => item.Sessions)
            .SelectMany(item => item.Exercises)
            .Where(item => item.Sets.Any(set =>
                set.LoadStrategy is TrainingLoadStrategy.PercentageWorkingMax or TrainingLoadStrategy.RpeBasedEpley
                    or TrainingLoadStrategy.RpeChart))
            .Select(item => item.ExerciseId)
            .Distinct()
            .ToHashSet();
        var selections = request.WorkingMaxes.ToArray();
        if (selections.Select(item => item.ExerciseId).Distinct().Count() != selections.Length ||
            selections.Any(item => !relevantExerciseIds.Contains(item.ExerciseId)) ||
            relevantExerciseIds.Any(id => selections.All(item => item.ExerciseId != id)))
        {
            throw new ArgumentException("Provide exactly one working max for every exercise that uses calculated loading.");
        }

        var sourceIds = selections.Where(item => item.StrengthMaxRecordId is not null)
            .Select(item => item.StrengthMaxRecordId!.Value)
            .ToArray();
        var sourceRecords = await dbContext.StrengthMaxRecords.AsNoTracking()
            .Where(item => sourceIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        if (sourceRecords.Count != sourceIds.Distinct().Count())
        {
            throw new ArgumentException("A selected strength-max source was not found in this workspace.");
        }

        TrainingWeekBlueprint? weekOne = null;
        if (selections.Any(item => item.WeekOneWeight is not null))
        {
            var blueprintWeeks = ToBlueprint(templateVersion).Weeks;
            weekOne = blueprintWeeks.Count > 0 ? blueprintWeeks[0] : null;
        }

        var exerciseNames = templateVersion.Weeks
            .SelectMany(item => item.Sessions)
            .SelectMany(item => item.Exercises)
            .GroupBy(item => item.ExerciseId)
            .ToDictionary(group => group.Key, group => group.First().ExerciseNameSnapshot);

        // Read once, and only when a max is carried over from the client's latest program (STR-014).
        var previous = selections.Any(item => item.CarriedFromMaxId is not null)
            ? await LoadPreviousProgramAsync(clientProfileId, cancellationToken)
            : null;
        var result = new Dictionary<Guid, MesocycleWorkingMaxSnapshot>();
        foreach (var selection in selections)
        {
            if (selection.Unit != request.LoadUnit)
            {
                throw new ArgumentException("Working-max units must match the mesocycle load unit.");
            }

            if ((selection.Value is null) == (selection.WeekOneWeight is null))
            {
                throw new ArgumentException("Give each training max either a number or week 1's weight.");
            }

            var exerciseName = exerciseNames.GetValueOrDefault(selection.ExerciseId, "This lift");
            if (selection.CarriedFromMaxId is not null)
            {
                if (selection.StrengthMaxRecordId is not null || selection.WeekOneWeight is not null)
                {
                    throw new ArgumentException("A max carried over from the previous program has no other source.");
                }

                result.Add(selection.ExerciseId, CarryMax(
                    tenantContext.TenantId,
                    mesocycleId,
                    clientProfileId,
                    selection,
                    previous,
                    exerciseName));
                continue;
            }

            if (selection.WeekOneWeight is { } weekOneWeight)
            {
                if (selection.StrengthMaxRecordId is not null)
                {
                    throw new ArgumentException("A max worked out from week 1's weight has no saved max behind it.");
                }

                var estimate = EstimateFromWeekOne(
                    weekOne,
                    selection.ExerciseId,
                    exerciseNames.GetValueOrDefault(selection.ExerciseId, "This lift"),
                    weekOneWeight,
                    selection.Unit,
                    out var anchor);
                result.Add(selection.ExerciseId, MesocycleWorkingMaxSnapshot.CaptureFromWeekOneWeight(
                    tenantContext.TenantId,
                    mesocycleId,
                    clientProfileId,
                    selection.ExerciseId,
                    estimate,
                    weekOneWeight,
                    anchor.Repetitions,
                    anchor.Rpe,
                    1,
                    null,
                    string.Create(
                        System.Globalization.CultureInfo.InvariantCulture,
                        $"Assignment training max worked out from week 1's weight: {weekOneWeight:0.###} {UnitName(selection.Unit)} for {anchor.Repetitions} reps at RPE {anchor.Rpe:0.#}.")));
                continue;
            }

            if (selection.StrengthMaxRecordId is { } sourceId)
            {
                var source = sourceRecords[sourceId];
                if (source.ClientProfileId != clientProfileId || source.ExerciseId != selection.ExerciseId ||
                    source.Unit != ToStrengthUnit(selection.Unit))
                {
                    throw new ArgumentException("A working-max source must belong to the same client, exercise, and unit.");
                }
            }

            result.Add(selection.ExerciseId, MesocycleWorkingMaxSnapshot.Capture(
                tenantContext.TenantId,
                mesocycleId,
                clientProfileId,
                selection.ExerciseId,
                selection.StrengthMaxRecordId,
                selection.Value!.Value,
                ToStrengthUnit(selection.Unit),
                1,
                null,
                selectedReason));
        }

        return result;
    }

    /// <summary>
    /// The max in use for each lift of a program: the one in its chain that nothing supersedes (STR-002).
    /// A replaced session and a program's next weeks are calculated from these.
    /// </summary>
    private async Task<Dictionary<Guid, MesocycleWorkingMaxSnapshot>> LoadWorkingMaxDictionaryAsync(
        Guid mesocycleId,
        CancellationToken cancellationToken) =>
        CurrentWorkingMaxes(await dbContext.MesocycleWorkingMaxSnapshots.AsNoTracking()
            .Where(item => item.MesocycleId == mesocycleId)
            .ToListAsync(cancellationToken));

    private static Dictionary<Guid, MesocycleWorkingMaxSnapshot> CurrentWorkingMaxes(
        IReadOnlyCollection<MesocycleWorkingMaxSnapshot> snapshots)
    {
        var superseded = snapshots
            .Where(item => item.SupersedesSnapshotId is not null)
            .Select(item => item.SupersedesSnapshotId!.Value)
            .ToHashSet();
        return snapshots
            .Where(item => !superseded.Contains(item.Id))
            .ToDictionary(item => item.ExerciseId);
    }

    private async Task<ProgramTemplateVersion?> LoadTemplateVersionAsync(
        Guid id,
        CancellationToken cancellationToken) =>
        await dbContext.ProgramTemplateVersions
            .AsNoTracking()
            .Include(item => item.Weeks).ThenInclude(item => item.Sessions).ThenInclude(item => item.Exercises).ThenInclude(item => item.Sets)
            .Include(item => item.Weeks).ThenInclude(item => item.Sessions).ThenInclude(item => item.Exercises).ThenInclude(item => item.Alternatives)
            .AsSplitQuery()
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken);

    private async Task<Dictionary<Guid, ProgramTemplateSession>> LoadTemplateSessionsAsync(
        IReadOnlyList<Guid> ids,
        CancellationToken cancellationToken) =>
        await dbContext.ProgramTemplateSessions.AsNoTracking()
            .Where(item => ids.Contains(item.Id))
            .Include(item => item.Exercises).ThenInclude(item => item.Sets)
            .Include(item => item.Exercises).ThenInclude(item => item.Alternatives)
            .AsSplitQuery()
            .ToDictionaryAsync(item => item.Id, cancellationToken);

    private async Task<TrainingMesocycle?> LoadMesocycleAsync(
        Guid id,
        bool tracking,
        CancellationToken cancellationToken)
    {
        // Every mesocycle-by-id route comes through here. A programme is the private side (C8): staff other than the
        // client's own coach, the Owner included, reach it only as a missing one (ADR 0026); the client passes.
        var clientProfileId = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.Id == id)
            .Select(item => (Guid?)item.ClientProfileId)
            .SingleOrDefaultAsync(cancellationToken);
        if (clientProfileId is null ||
            await coachClientScope.ExcludesFromCoachingAsync(clientProfileId.Value, cancellationToken))
        {
            return null;
        }

        // A tracked load is always a write, and a released client's programme is read-only (ADR 0027).
        if (tracking)
        {
            await coachClientScope.EnsureNotReleasedAsync(clientProfileId.Value, cancellationToken);
        }

        var query = dbContext.TrainingMesocycles
            .Include(item => item.Weeks).ThenInclude(item => item.Sessions).ThenInclude(item => item.Exercises).ThenInclude(item => item.Sets)
            .Include(item => item.Weeks).ThenInclude(item => item.Sessions).ThenInclude(item => item.Exercises).ThenInclude(item => item.Alternatives)
            .Include(item => item.Weeks).ThenInclude(item => item.Sessions).ThenInclude(item => item.Exercises).ThenInclude(item => item.Media)
            .AsSplitQuery();
        return tracking
            ? await query.SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            : await query.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
    }

    private async Task<TrainingMesocycle?> LoadMesocycleByCommandAsync(
        Guid commandId,
        CancellationToken cancellationToken)
    {
        var id = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.AssignmentCommandId == commandId)
            .Select(item => (Guid?)item.Id)
            .SingleOrDefaultAsync(cancellationToken);
        return id is null ? null : await LoadMesocycleAsync(id.Value, tracking: false, cancellationToken);
    }

    private async Task<bool> HasPrimaryOverlapAsync(
        Guid clientProfileId,
        DateOnly start,
        DateOnly endExclusive,
        Guid? excludedId,
        CancellationToken cancellationToken) =>
        await dbContext.TrainingMesocycles.AsNoTracking().AnyAsync(
            item =>
                item.ClientProfileId == clientProfileId &&
                item.Kind == MesocycleKind.Primary &&
                item.BlocksPrimaryOverlap &&
                item.Id != excludedId &&
                item.StartDate < endExclusive &&
                item.EndDateExclusive > start,
            cancellationToken);

    private async Task<TrainingCommandResult> PrimaryOverlapConflictAsync(
        Guid clientProfileId, DateOnly start, DateOnly endExclusive, Guid? excludedId,
        CancellationToken cancellationToken)
    {
        var overlap = await FindPrimaryOverlapAsync(clientProfileId, start, endExclusive, excludedId, cancellationToken);
        if (overlap is null)
        {
            return Conflict("mesocycle_overlap", "Another program already covers some of these dates. Reload the client to check its dates.");
        }

        var name = await ClientFirstNameAsync(clientProfileId, cancellationToken);
        return Conflict("mesocycle_overlap",
            $"{name} already has {overlap.Name} from {LongDay(overlap.StartDate)} to {LongDay(overlap.EndDateExclusive.AddDays(-1))}. Start on {LongDay(overlap.EndDateExclusive)} or later, or cancel that program first.");
    }

    /// <summary>
    /// Why Build next block cannot add weeks that would run into the client's next program (TRN-011), naming
    /// that program and how many new weeks still fit before it; null when nothing is in the way.
    /// </summary>
    private async Task<string?> NextBlockOverlapAsync(
        TrainingMesocycle mesocycle,
        DateOnly resultingEndExclusive,
        CancellationToken cancellationToken)
    {
        var overlap = await FindPrimaryOverlapAsync(
            mesocycle.ClientProfileId, mesocycle.StartDate, resultingEndExclusive, mesocycle.Id, cancellationToken);
        if (overlap is null)
        {
            return null;
        }

        var name = await ClientFirstNameAsync(mesocycle.ClientProfileId, cancellationToken);
        var said = $"{name} already has {overlap.Name} from {LongDay(overlap.StartDate)} to {LongDay(overlap.EndDateExclusive.AddDays(-1))}";
        var room = Math.Max(0, (overlap.StartDate.DayNumber - mesocycle.EndDateExclusive.DayNumber) / 7);
        return room switch
        {
            0 => $"{said}, right after this program, so no new week fits. Move or cancel that program first.",
            1 => $"{said}, so 1 new week fits before it. Choose fewer copies, or move or cancel that program first.",
            _ => $"{said}, so {room} new weeks fit before it. Choose fewer copies, or move or cancel that program first.",
        };
    }

    /// <summary>The client's first program, by start, that blocks primary overlap on these dates (TRN-011).</summary>
    private async Task<OverlappingProgram?> FindPrimaryOverlapAsync(
        Guid clientProfileId, DateOnly start, DateOnly endExclusive, Guid? excludedId,
        CancellationToken cancellationToken) =>
        await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.ClientProfileId == clientProfileId && item.Kind == MesocycleKind.Primary &&
                           item.BlocksPrimaryOverlap && item.Id != excludedId && item.StartDate < endExclusive &&
                           start < item.EndDateExclusive)
            .OrderBy(item => item.StartDate).ThenBy(item => item.Id)
            .Select(item => new OverlappingProgram(item.Name, item.StartDate, item.EndDateExclusive))
            .FirstOrDefaultAsync(cancellationToken);

    private async Task<string> ClientFirstNameAsync(Guid clientProfileId, CancellationToken cancellationToken) =>
        await dbContext.ClientProfiles.AsNoTracking()
            .Where(item => item.Id == clientProfileId).Select(item => item.FirstName).SingleAsync(cancellationToken);

    private static string LongDay(DateOnly date) =>
        date.ToString("ddd d MMM yyyy", System.Globalization.CultureInfo.InvariantCulture);

    private sealed record OverlappingProgram(string Name, DateOnly StartDate, DateOnly EndDateExclusive);

    private async Task<bool> IsSameAssignmentAsync(
        TrainingMesocycle existing,
        Guid clientProfileId,
        AssignMesocycleRequest request,
        CancellationToken cancellationToken)
    {
        if (existing.ClientProfileId != clientProfileId ||
            existing.EnrollmentId != request.EnrollmentId ||
            existing.SourceTemplateVersionId != request.TemplateVersionId ||
            existing.StartDate != request.StartDate ||
            existing.Kind != request.Kind ||
            existing.LoadUnit != request.LoadUnit ||
            existing.LoadIncrement != decimal.Round(request.LoadIncrement, 3, MidpointRounding.AwayFromZero) ||
            existing.LoadRoundingMode != request.LoadRoundingMode ||
            existing.RevealAllWeeks != request.RevealAllWeeks ||
            existing.AskSetEffort != request.AskSetEffort ||
            (!string.IsNullOrWhiteSpace(request.Name) && existing.Name != request.Name.Trim()))
        {
            return false;
        }

        // The first max of each lift is the assignment's own, even after later updates superseded it.
        var snapshots = await dbContext.MesocycleWorkingMaxSnapshots.AsNoTracking()
            .Where(item => item.MesocycleId == existing.Id && item.SupersedesSnapshotId == null)
            .ToListAsync(cancellationToken);
        return snapshots.Count == request.WorkingMaxes.Count && request.WorkingMaxes.All(selection =>
            snapshots.Any(snapshot =>
                snapshot.ExerciseId == selection.ExerciseId &&
                snapshot.SourceMaxRecordId == selection.StrengthMaxRecordId &&
                snapshot.CarriedFromSnapshotId == selection.CarriedFromMaxId &&
                snapshot.Unit == ToStrengthUnit(selection.Unit) &&
                (selection.WeekOneWeight is { } weight
                    ? snapshot.Source == WorkingMaxSource.WeekOneWeight &&
                      snapshot.BasisLoad == decimal.Round(weight, 3, MidpointRounding.AwayFromZero)
                    // A typed max never replays onto a first max estimated from a set, even one stored before N10b.
                    : selection.Value is { } value &&
                      snapshot.Source is not (WorkingMaxSource.WeekOneWeight or WorkingMaxSource.LoggedSet) &&
                      snapshot.Value == decimal.Round(value, 3, MidpointRounding.AwayFromZero))));
    }

    private async Task<DateOnly> GetTenantTodayAsync(CancellationToken cancellationToken) =>
        (await CalendarAsync(cancellationToken)).Today;

    private static LoadRoundingPolicy CreateRoundingPolicy(
        TrainingLoadUnit unit,
        decimal increment,
        TrainingLoadRoundingMode mode) =>
        new(
            ToStrengthUnit(unit),
            increment,
            mode switch
            {
                TrainingLoadRoundingMode.Nearest => StrengthLoadRoundingMode.Nearest,
                TrainingLoadRoundingMode.Down => StrengthLoadRoundingMode.Down,
                TrainingLoadRoundingMode.Up => StrengthLoadRoundingMode.Up,
                _ => throw new ArgumentOutOfRangeException(nameof(mode)),
            });

    private static StrengthLoadUnit ToStrengthUnit(TrainingLoadUnit unit) => unit switch
    {
        TrainingLoadUnit.Kilogram => StrengthLoadUnit.Kilogram,
        TrainingLoadUnit.Pound => StrengthLoadUnit.Pound,
        _ => throw new ArgumentOutOfRangeException(nameof(unit)),
    };

    private static TrainingLoadUnit ToTrainingUnit(StrengthLoadUnit unit) => unit switch
    {
        StrengthLoadUnit.Kilogram => TrainingLoadUnit.Kilogram,
        StrengthLoadUnit.Pound => TrainingLoadUnit.Pound,
        _ => throw new ArgumentOutOfRangeException(nameof(unit)),
    };

    /// <summary>
    /// The library's way of logging an exercise (TRN-054) as Training's (TRN-055, ADR 0049): the two modules never read
    /// each other's, so the composition maps one to the other, as it maps load units for Strength.
    /// </summary>
    private static SetLogging ToSetLogging(LibraryLogging logging) => logging switch
    {
        LibraryLogging.Reps => SetLogging.Reps,
        LibraryLogging.Seconds => SetLogging.Seconds,
        LibraryLogging.Minutes => SetLogging.Minutes,
        _ => throw new ArgumentOutOfRangeException(nameof(logging)),
    };

    private static ProgramTemplateVersionView ToView(ProgramTemplateVersion version) =>
        new(
            version.Id,
            version.TemplateId,
            version.VersionNumber,
            version.NameSnapshot,
            version.DescriptionSnapshot,
            version.IsPublished,
            version.Weeks.OrderBy(item => item.WeekNumber).Select(week => new TrainingWeekView(
                week.Id,
                week.WeekNumber,
                week.Label,
                null,
                week.IsPublishedByDefault,
                null,
                null,
                week.Sessions.OrderBy(item => item.Position).Select(ToView).ToArray())).ToArray());

    private static TrainingSessionView ToView(ProgramTemplateSession session) =>
        new(
            session.Id,
            session.Position,
            session.DayOffset,
            null,
            session.Name,
            session.CoachNotes,
            false,
            false,
            null,
            session.Exercises.OrderBy(item => item.Position).Select(exercise => new ExercisePrescriptionView(
                exercise.Id,
                exercise.ExerciseId,
                exercise.ExerciseNameSnapshot,
                exercise.Position,
                exercise.IsMainLift,
                exercise.ModificationPolicy,
                exercise.CoachNotes,
                exercise.Alternatives.Select(item => item.ExerciseId).ToArray(),
                exercise.Sets.OrderBy(item => item.Position).Select(ToView).ToArray(),
                [])).ToArray());

    private static SetPrescriptionView ToView(ProgramTemplateSet set) =>
        new(
            set.Id,
            set.Position,
            set.SetType,
            set.RepetitionsMinimum,
            set.RepetitionsMaximum,
            set.LoadStrategy,
            set.DirectLoad,
            set.LoadUnit,
            set.PercentageWorkingMax,
            set.LoadStep,
            set.TargetRpe,
            set.TargetRpe is null ? null : TrainingExertion.RirFromRpe(set.TargetRpe.Value),
            set.ExertionDisplayPreference,
            set.RestSeconds,
            set.Tempo,
            set.CoachNotes,
            null,
            null,
            null,
            null,
            null,
            null,
            set.IsManualLoadOverride);

    private async Task<TrainingMesocycleView> ToViewAsync(
        TrainingMesocycle mesocycle,
        CancellationToken cancellationToken)
    {
        // A program's workouts each name their session; the CHECK keeps a program and a session together.
        var executionIds = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(item => item.MesocycleId == mesocycle.Id && item.TrainingSessionId != null)
            .ToDictionaryAsync(item => item.TrainingSessionId!.Value, item => item.Id, cancellationToken);
        var maxRows = await (
            from snapshot in dbContext.MesocycleWorkingMaxSnapshots.AsNoTracking()
            join exercise in dbContext.Exercises.AsNoTracking()
                on new { snapshot.TenantId, Id = snapshot.ExerciseId }
                equals new { exercise.TenantId, exercise.Id }
            where snapshot.MesocycleId == mesocycle.Id
            orderby snapshot.EffectiveFromWeek, exercise.Name
            select new { Snapshot = snapshot, exercise.Name })
            .ToListAsync(cancellationToken);
        var lifecycle = await dbContext.MesocycleLifecycleEvents.AsNoTracking()
            .Where(item => item.MesocycleId == mesocycle.Id)
            .OrderBy(item => item.OccurredAtUtc)
            .ThenBy(item => item.Id)
            .ToListAsync(cancellationToken);

        var revealed = await RevealCountsAsync(mesocycle, cancellationToken);
        return new TrainingMesocycleView(
            mesocycle.Id,
            mesocycle.ClientProfileId,
            mesocycle.EnrollmentId,
            mesocycle.SourceTemplateId,
            mesocycle.SourceTemplateVersionId,
            mesocycle.Name,
            mesocycle.StartDate,
            mesocycle.EndDateExclusive,
            mesocycle.TimeZoneId,
            mesocycle.Kind,
            mesocycle.GetEffectiveStatus(clock.UtcNow),
            mesocycle.RevealAllWeeks,
            mesocycle.LoadUnit,
            mesocycle.LoadIncrement,
            mesocycle.LoadRoundingMode,
            maxRows.Select(item => new WorkingMaxSnapshotView(
                item.Snapshot.Id,
                item.Snapshot.ExerciseId,
                item.Name,
                item.Snapshot.SourceMaxRecordId,
                item.Snapshot.Value,
                ToTrainingUnit(item.Snapshot.Unit),
                item.Snapshot.EffectiveFromWeek,
                item.Snapshot.SupersedesSnapshotId,
                item.Snapshot.Reason,
                ToTrainingSource(item.Snapshot.Source))).ToArray(),
            mesocycle.Weeks.OrderBy(item => item.WeekNumber)
                .Select(week => ToView(mesocycle, week, executionIds, clock.UtcNow, revealed)).ToArray(),
            lifecycle.Select(item => new MesocycleLifecycleEventView(
                item.Id,
                item.EventType,
                item.FromStatus,
                item.ToStatus,
                item.Reason,
                item.OccurredAtUtc,
                item.CreatedByUserId)).ToArray(),
            mesocycle.Version,
            AskSetEffort: mesocycle.AskSetEffort);
    }

    private static TrainingWeekView ToView(
        TrainingMesocycle mesocycle,
        MesocycleWeek week,
        IReadOnlyDictionary<Guid, Guid> executionIds,
        DateTimeOffset now,
        bool revealed)
    {
        var availability = TrainingCalendarPolicy.GetWeekAvailability(
            mesocycle.StartDate,
            week.WeekNumber,
            mesocycle.TimeZoneId,
            now,
            revealed,
            week.IsPublished);
        return new TrainingWeekView(
            week.Id,
            week.WeekNumber,
            week.Label,
            week.StartsOn,
            week.IsPublished,
            availability.IsVisible,
            availability.UnlockDate,
            week.Sessions.OrderBy(item => item.Position).Select(session => new TrainingSessionView(
                session.Id,
                session.Position,
                session.DayOffset,
                session.ScheduledDate,
                session.Name,
                session.CoachNotes,
                session.HasStarted,
                session.IsCompleted,
                executionIds.GetValueOrDefault(session.Id) is { } executionId && executionId != Guid.Empty
                    ? executionId
                    : null,
                session.Exercises.OrderBy(item => item.Position).Select(ToView).ToArray())).ToArray());
    }

    private static ExercisePrescriptionView ToView(ExercisePrescription exercise) =>
        new(
            exercise.Id,
            exercise.ExerciseId,
            exercise.ExerciseNameSnapshot,
            exercise.Position,
            exercise.IsMainLift,
            exercise.ModificationPolicy,
            exercise.CoachNotes,
            exercise.Alternatives.Select(item => item.ExerciseId).ToArray(),
            exercise.Sets.OrderBy(item => item.Position).Select(ToView).ToArray(),
            exercise.Media.OrderBy(item => item.DisplayOrder).Select(item => item.MediaAssetId).ToArray());

    private static SetPrescriptionView ToView(SetPrescription set) =>
        new(
            set.Id,
            set.Position,
            set.SetType,
            set.RepetitionsMinimum,
            set.RepetitionsMaximum,
            set.LoadStrategy,
            set.DirectLoad,
            set.LoadUnit,
            set.PercentageWorkingMax,
            set.LoadStep,
            set.TargetRpe,
            set.TargetRpe is null ? null : TrainingExertion.RirFromRpe(set.TargetRpe.Value),
            set.ExertionDisplayPreference,
            set.RestSeconds,
            set.Tempo,
            set.CoachNotes,
            set.WorkingMaxSnapshotId,
            set.UnroundedRecommendedLoad,
            set.PrescribedLoad,
            set.CalculationStrategyKey,
            set.CalculationStrategyVersion,
            set.CalculationExplanation,
            set.IsManualLoadOverride);
}
