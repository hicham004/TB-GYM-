using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

public sealed class TrainingMesocycle : TenantEntity
{
    private readonly List<MesocycleWeek> weeks = [];

    private TrainingMesocycle()
    {
    }

    private TrainingMesocycle(
        Guid tenantId,
        Guid clientProfileId,
        Guid enrollmentId,
        Guid sourceTemplateId,
        Guid sourceTemplateVersionId,
        string name,
        DateOnly startDate,
        string timeZoneId,
        MesocycleKind kind,
        TrainingLoadUnit loadUnit,
        decimal loadIncrement,
        TrainingLoadRoundingMode loadRoundingMode,
        Guid assignmentCommandId,
        ProgramBlueprint snapshot,
        Guid? id,
        bool revealAllWeeks,
        bool askSetEffort)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty || enrollmentId == Guid.Empty ||
            sourceTemplateId == Guid.Empty || sourceTemplateVersionId == Guid.Empty || assignmentCommandId == Guid.Empty)
        {
            throw new ArgumentException("Client, enrollment, and source template ids are required.");
        }

        if (kind != MesocycleKind.Primary)
        {
            throw new ArgumentException("Phase 3 supports primary mesocycles only.", nameof(kind));
        }

        if (id is { } suppliedId)
        {
            if (suppliedId == Guid.Empty)
            {
                throw new ArgumentException("A supplied mesocycle id cannot be empty.", nameof(id));
            }

            Id = suppliedId;
        }

        _ = TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
        if (!Enum.IsDefined(loadUnit) || !Enum.IsDefined(loadRoundingMode) || loadIncrement is <= 0m or > 50m)
        {
            throw new ArgumentException("The load-rounding policy is invalid.");
        }

        ClientProfileId = clientProfileId;
        EnrollmentId = enrollmentId;
        SourceTemplateId = sourceTemplateId;
        SourceTemplateVersionId = sourceTemplateVersionId;
        Name = TrainingText.Required(name, 160, nameof(name));
        StartDate = startDate;
        TimeZoneId = timeZoneId;
        Kind = kind;
        Status = MesocycleStatus.Planned;
        BlocksPrimaryOverlap = true;
        RevealAllWeeks = revealAllWeeks;
        AskSetEffort = askSetEffort;
        LoadUnit = loadUnit;
        LoadIncrement = decimal.Round(loadIncrement, 3, MidpointRounding.AwayFromZero);
        LoadRoundingMode = loadRoundingMode;
        AssignmentCommandId = assignmentCommandId;

        AppendWeeks(snapshot.Weeks);
    }

    public Guid ClientProfileId { get; private set; }

    public Guid EnrollmentId { get; private set; }

    public Guid SourceTemplateId { get; private set; }

    public Guid SourceTemplateVersionId { get; private set; }

    public string Name { get; private set; } = string.Empty;

    public DateOnly StartDate { get; private set; }

    public DateOnly EndDateExclusive { get; private set; }

    public string TimeZoneId { get; private set; } = string.Empty;

    public MesocycleKind Kind { get; private set; }

    public MesocycleStatus Status { get; private set; }

    public bool BlocksPrimaryOverlap { get; private set; }

    public bool RevealAllWeeks { get; private set; }

    /// <summary>
    /// "Ask how hard each set felt" (TRN-023, review plan F7): the player puts its effort boxes on every set of this
    /// program's workouts instead of under More options. Off by default; it hides nothing and the boxes stay optional.
    /// </summary>
    public bool AskSetEffort { get; private set; }

    public TrainingLoadUnit LoadUnit { get; private set; }

    public decimal LoadIncrement { get; private set; }

    public TrainingLoadRoundingMode LoadRoundingMode { get; private set; }

    public Guid AssignmentCommandId { get; private set; }

    public int MutationSequence { get; private set; }

    public IReadOnlyCollection<MesocycleWeek> Weeks => weeks;

    public MesocycleStatus GetEffectiveStatus(DateTimeOffset now)
    {
        if (Status is MesocycleStatus.Completed or MesocycleStatus.Cancelled)
        {
            return Status;
        }

        var localNow = TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(TimeZoneId));
        return DateOnly.FromDateTime(localNow.DateTime) < StartDate
            ? MesocycleStatus.Planned
            : MesocycleStatus.Active;
    }

    /// <summary>Whether the block's last day is behind it in its own time zone.</summary>
    public bool HasEnded(DateTimeOffset now) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(TimeZoneId)).DateTime) >=
        EndDateExclusive;

    public static TrainingMesocycle CreateSnapshot(
        Guid tenantId,
        Guid clientProfileId,
        Guid enrollmentId,
        Guid sourceTemplateId,
        Guid sourceTemplateVersionId,
        string name,
        DateOnly startDate,
        string timeZoneId,
        MesocycleKind kind,
        TrainingLoadUnit loadUnit,
        decimal loadIncrement,
        TrainingLoadRoundingMode loadRoundingMode,
        Guid assignmentCommandId,
        ProgramBlueprint snapshot,
        Guid? id = null,
        bool revealAllWeeks = false,
        bool askSetEffort = false) =>
        new(
            tenantId,
            clientProfileId,
            enrollmentId,
            sourceTemplateId,
            sourceTemplateVersionId,
            name,
            startDate,
            timeZoneId,
            kind,
            loadUnit,
            loadIncrement,
            loadRoundingMode,
            assignmentCommandId,
            snapshot,
            id,
            revealAllWeeks,
            askSetEffort);

    public void SetRevealAllWeeks(bool reveal)
    {
        EnsureNonTerminal();
        if (RevealAllWeeks != reveal)
        {
            RevealAllWeeks = reveal;
            RegisterMutation();
        }
    }

    /// <summary>Changes "Ask how hard each set felt" as <see cref="SetRevealAllWeeks"/> changes what the client sees.</summary>
    public void SetAskSetEffort(bool ask)
    {
        EnsureNonTerminal();
        if (AskSetEffort != ask)
        {
            AskSetEffort = ask;
            RegisterMutation();
        }
    }

    public void SetWeekPublished(Guid weekId, bool isPublished)
    {
        EnsureNonTerminal();
        var week = weeks.SingleOrDefault(item => item.Id == weekId)
            ?? throw new ArgumentException("The week does not belong to this mesocycle.", nameof(weekId));
        week.SetPublished(isPublished);
        RegisterMutation();
    }

    public MesocycleStatus Cancel(DateTimeOffset now)
    {
        EnsureNonTerminal();
        if (weeks.SelectMany(item => item.Sessions).Any(session => session.HasStarted && !session.IsCompleted))
        {
            throw new InvalidOperationException("A mesocycle with a workout in progress cannot be cancelled.");
        }

        var previous = GetEffectiveStatus(now);
        Status = MesocycleStatus.Cancelled;
        BlocksPrimaryOverlap = false;
        RegisterMutation();
        return previous;
    }

    public MesocycleStatus Complete(DateTimeOffset now)
    {
        EnsureNonTerminal();
        var previous = GetEffectiveStatus(now);
        if (previous != MesocycleStatus.Active)
        {
            throw new InvalidOperationException("A planned mesocycle cannot be completed before it starts.");
        }

        var sessions = weeks.SelectMany(item => item.Sessions).ToArray();
        if (sessions.Any(session => session.HasStarted && !session.IsCompleted))
        {
            throw new InvalidOperationException("A mesocycle with a workout in progress cannot be completed.");
        }

        // After its last day a block may close with sessions never done (TRN-013); they stay on record
        // as missed, and closing stops them being started late.
        if (sessions.Any(session => !session.IsCompleted) && !HasEnded(now))
        {
            throw new InvalidOperationException(
                "Every programmed session must be completed, or the last day must have passed, before the mesocycle closes.");
        }

        Status = MesocycleStatus.Completed;
        RegisterMutation();
        return previous;
    }

    public void Reschedule(DateOnly newStartDate)
    {
        EnsureNonTerminal();
        if (weeks.SelectMany(item => item.Sessions).Any(session => session.HasStarted))
        {
            throw new InvalidOperationException("A mesocycle cannot be rescheduled after a workout starts.");
        }

        StartDate = newStartDate;
        foreach (var week in weeks)
        {
            week.Reschedule(newStartDate.AddDays((week.WeekNumber - 1) * 7));
        }

        RecalculateEndDate();
        RegisterMutation();
    }

    /// <summary>
    /// Swaps what a session that has not started prescribes (TRN-004). It keeps its own day, whichever day the
    /// replacement was written for: a swap changes the content, never the date (moving one is Edit weeks', TRN-028).
    /// </summary>
    public void ReplaceFutureSession(Guid sessionId, TrainingSessionBlueprint blueprint)
    {
        EnsureNonTerminal();
        ArgumentNullException.ThrowIfNull(blueprint);
        var session = weeks.SelectMany(item => item.Sessions).SingleOrDefault(item => item.Id == sessionId)
            ?? throw new ArgumentException("The session does not belong to this mesocycle.", nameof(sessionId));
        session.ReplacePrescription(blueprint with { DayOffset = session.DayOffset });
        RegisterMutation();
    }

    /// <summary>
    /// Renames the program (TRN-002). Where it came from and when it runs never change, and a finished or
    /// cancelled program keeps its name with the rest of its history. Returns false when the name is the same.
    /// </summary>
    public bool Rename(string name)
    {
        EnsureNonTerminal();
        var normalized = TrainingText.Required(name, 160, nameof(name));
        if (string.Equals(normalized, Name, StringComparison.Ordinal))
        {
            return false;
        }

        Name = normalized;
        RegisterMutation();
        return true;
    }

    /// <summary>
    /// Stores the recalculated loads of sets whose program's training max changed (STR-002). A set of a
    /// started session is refused, so started and finished programming stays as it was (TRN-004).
    /// </summary>
    public (int Sessions, int Sets) ApplyRecalculatedLoads(IReadOnlyDictionary<Guid, SetLoadCalculation> calculations)
    {
        EnsureNonTerminal();
        ArgumentNullException.ThrowIfNull(calculations);
        var sessions = new HashSet<Guid>();
        var applied = 0;
        foreach (var session in weeks.SelectMany(item => item.Sessions))
        {
            foreach (var set in session.Exercises.SelectMany(item => item.Sets))
            {
                if (!calculations.TryGetValue(set.Id, out var calculation))
                {
                    continue;
                }

                if (session.HasStarted)
                {
                    throw new InvalidOperationException("Started or completed programming is immutable.");
                }

                set.ApplyCalculation(calculation);
                sessions.Add(session.Id);
                applied++;
            }
        }

        if (applied != calculations.Count)
        {
            throw new ArgumentException("Every recalculated set must belong to this mesocycle.", nameof(calculations));
        }

        RegisterMutation();
        return (sessions.Count, applied);
    }

    /// <summary>
    /// Stores the weights a coach applied from where each lift stood (notes plan N6c, STR-020): only on "Last time +
    /// step" sets of sessions still open (not started, not before <paramref name="today"/>, TRN-028's line), each in
    /// its set's unit, never worked out from a max, rounded or converted. The step itself stays as it is. Returns the
    /// sessions and sets it changed; the program's version moves on, so a start, an edit or another apply that read
    /// it before conflicts.
    /// </summary>
    public (int Sessions, int Sets) ApplyLiftWeights(
        IReadOnlyDictionary<Guid, AppliedLiftWeight> weights,
        DateOnly today)
    {
        EnsureNonTerminal();
        ArgumentNullException.ThrowIfNull(weights);
        if (weights.Count == 0)
        {
            throw new ArgumentException("Applying a weight needs at least one set.", nameof(weights));
        }

        var sessions = new HashSet<Guid>();
        var applied = 0;
        foreach (var session in weeks.SelectMany(item => item.Sessions))
        {
            foreach (var set in session.Exercises.SelectMany(item => item.Sets))
            {
                if (!weights.TryGetValue(set.Id, out var weight))
                {
                    continue;
                }

                if (!ProgramEditRules.IsOpen(session, today))
                {
                    throw new InvalidOperationException(
                        "That workout has started or its day has passed, so its weights stay as they are.");
                }

                set.ApplyLiftWeight(weight);
                sessions.Add(session.Id);
                applied++;
            }
        }

        if (applied != weights.Count)
        {
            throw new ArgumentException("Every applied set must belong to this mesocycle.", nameof(weights));
        }

        RegisterMutation();
        return (sessions.Count, applied);
    }

    /// <summary>
    /// Carries out a planned edit of the weeks (TRN-028): open sessions are replaced, added, moved or taken out,
    /// and weeks after the last one that has started or passed are added, moved or removed. Anything that has
    /// started, finished or passed is refused whoever built the plan, so that history is never rewritten.
    /// <paramref name="blueprints"/> holds the calculated prescription of every planned session that is not kept
    /// as it is, by its key. Returns the rows made or taken away, for the context to track.
    /// </summary>
    public ProgramEditApplied ApplyProgramEdit(
        ProgramEditPlan plan,
        IReadOnlyDictionary<int, TrainingSessionBlueprint> blueprints)
    {
        EnsureNonTerminal();
        ArgumentNullException.ThrowIfNull(plan);
        ArgumentNullException.ThrowIfNull(blueprints);
        if (plan.Weeks.Count is < 1 or > ProgramEditRules.MaximumWeeks)
        {
            throw new ArgumentOutOfRangeException(nameof(plan), "A mesocycle supports 1 to 52 weeks.");
        }

        if (plan.RemovedSessions.Any(session => !ProgramEditRules.IsOpen(session, plan.Today)) ||
            plan.RemovedWeeks.Any(week => week.Sessions.Any(session => !ProgramEditRules.IsOpen(session, plan.Today))))
        {
            throw new InvalidOperationException("Started or completed programming is immutable.");
        }

        var removedSessions = plan.RemovedSessions;
        var removedWeeks = plan.RemovedWeeks;
        var addedWeeks = new List<MesocycleWeek>();
        var addedSessions = new List<TrainingSession>();
        var replacedSessions = new List<TrainingSession>();
        foreach (var session in removedSessions)
        {
            weeks.Single(week => week.Id == session.MesocycleWeekId).RemoveSession(session);
        }

        foreach (var week in removedWeeks)
        {
            weeks.Remove(week);
        }

        foreach (var planned in plan.Weeks)
        {
            if (!planned.KeepsRow)
            {
                // A new week, or one that moved: built afresh at its new place, its sessions numbered in order.
                var created = MesocycleWeek.Create(
                    TenantId,
                    Id,
                    planned.Number,
                    StartDate.AddDays(checked((planned.Number - 1) * 7)),
                    new TrainingWeekBlueprint(
                        planned.Label,
                        planned.IsPublished,
                        planned.Sessions.OrderBy(item => item.Position).Select(item => blueprints[item.Key]).ToArray()));
                weeks.Add(created);
                addedWeeks.Add(created);
                continue;
            }

            var week = planned.Source!;
            week.Edit(planned.Label, planned.IsPublished);
            foreach (var item in planned.Sessions)
            {
                switch (item.Disposition)
                {
                    case ProgramEditDisposition.Keep:
                        break;
                    case ProgramEditDisposition.Replace:
                        item.Existing!.ReplacePrescription(blueprints[item.Key]);
                        replacedSessions.Add(item.Existing);
                        break;
                    default:
                        var session = TrainingSession.Create(
                            TenantId,
                            week.Id,
                            week.StartsOn,
                            item.Position,
                            blueprints[item.Key]);
                        week.AddSession(session);
                        addedSessions.Add(session);
                        break;
                }
            }
        }

        RecalculateEndDate();
        RegisterMutation();
        return new ProgramEditApplied(addedWeeks, removedWeeks, addedSessions, removedSessions, replacedSessions);
    }

    public void MarkSessionStarted(Guid sessionId)
    {
        EnsureNonTerminal();
        var session = weeks.SelectMany(item => item.Sessions).SingleOrDefault(item => item.Id == sessionId)
            ?? throw new ArgumentException("The session does not belong to this mesocycle.", nameof(sessionId));
        session.MarkStarted();
        RegisterMutation();
    }

    /// <summary>
    /// Marks a started session done and, by default, completes the block once every session is (TRN-015). With
    /// <paramref name="completeWhenAllDone"/> false the block is left as it is, whatever is done: a block a trainee started
    /// whose plan was cancelled, which the next Start closes instead (TRN-013, the trainee plan's CX20a2, E2).
    /// </summary>
    public bool MarkSessionCompleted(Guid sessionId, DateTimeOffset now, bool completeWhenAllDone = true)
    {
        EnsureNonTerminal();
        var session = weeks.SelectMany(item => item.Sessions).SingleOrDefault(item => item.Id == sessionId)
            ?? throw new ArgumentException("The session does not belong to this mesocycle.", nameof(sessionId));
        session.MarkCompleted();
        RegisterMutation();
        if (completeWhenAllDone && weeks.SelectMany(item => item.Sessions).All(item => item.IsCompleted))
        {
            Complete(now);
            return true;
        }

        return false;
    }

    public void AppendWeeks(IReadOnlyList<TrainingWeekBlueprint> newWeeks)
    {
        EnsureNonTerminal();
        if (newWeeks.Count == 0 || weeks.Count + newWeeks.Count > 52)
        {
            throw new ArgumentOutOfRangeException(nameof(newWeeks), "A mesocycle supports 1 to 52 weeks.");
        }

        foreach (var blueprint in newWeeks)
        {
            var weekNumber = weeks.Count + 1;
            weeks.Add(MesocycleWeek.Create(
                TenantId,
                Id,
                weekNumber,
                StartDate.AddDays((weekNumber - 1) * 7),
                blueprint));
        }

        RecalculateEndDate();
        RegisterMutation();
    }

    private void RecalculateEndDate() => EndDateExclusive = StartDate.AddDays(checked(weeks.Count * 7));

    private void RegisterMutation() => MutationSequence = checked(MutationSequence + 1);

    private void EnsureNonTerminal()
    {
        if (Status is MesocycleStatus.Completed or MesocycleStatus.Cancelled)
        {
            throw new InvalidOperationException("Completed or cancelled mesocycle history is immutable.");
        }
    }
}

public sealed class MesocycleWeek : TenantEntity
{
    private readonly List<TrainingSession> sessions = [];

    private MesocycleWeek()
    {
    }

    private MesocycleWeek(
        Guid tenantId,
        Guid mesocycleId,
        int weekNumber,
        DateOnly startsOn,
        TrainingWeekBlueprint blueprint)
        : base(tenantId)
    {
        if (blueprint.Sessions.Count > 14)
        {
            throw new ArgumentOutOfRangeException(nameof(blueprint), "Each week supports at most 14 sessions.");
        }

        MesocycleId = mesocycleId;
        WeekNumber = weekNumber;
        StartsOn = startsOn;
        Label = TrainingText.Optional(blueprint.Label, 120, nameof(blueprint));
        IsPublished = blueprint.IsPublished;

        for (var index = 0; index < blueprint.Sessions.Count; index++)
        {
            sessions.Add(TrainingSession.Create(
                tenantId,
                Id,
                startsOn,
                index,
                blueprint.Sessions[index]));
        }
    }

    public Guid MesocycleId { get; private set; }

    public int WeekNumber { get; private set; }

    public DateOnly StartsOn { get; private set; }

    public string? Label { get; private set; }

    public bool IsPublished { get; private set; }

    public IReadOnlyCollection<TrainingSession> Sessions => sessions;

    internal static MesocycleWeek Create(
        Guid tenantId,
        Guid mesocycleId,
        int weekNumber,
        DateOnly startsOn,
        TrainingWeekBlueprint blueprint) =>
        new(tenantId, mesocycleId, weekNumber, startsOn, blueprint);

    internal void SetPublished(bool value) => IsPublished = value;

    /// <summary>A week's name and whether the client sees it, as the grid sets them (TRN-028).</summary>
    internal void Edit(string? label, bool isPublished)
    {
        Label = TrainingText.Optional(label, ProgramEditRules.MaximumLabelLength, nameof(label));
        IsPublished = isPublished;
    }

    internal void AddSession(TrainingSession session)
    {
        if (sessions.Count >= ProgramEditRules.MaximumSessionsPerWeek)
        {
            throw new ArgumentOutOfRangeException(nameof(session), "Each week supports at most 14 sessions.");
        }

        sessions.Add(session);
    }

    internal void RemoveSession(TrainingSession session)
    {
        if (session.HasStarted)
        {
            throw new InvalidOperationException("Started or completed programming is immutable.");
        }

        sessions.Remove(session);
    }

    internal void Reschedule(DateOnly startsOn)
    {
        StartsOn = startsOn;
        foreach (var session in sessions.Where(item => !item.HasStarted))
        {
            session.Reschedule(startsOn.AddDays(session.DayOffset));
        }
    }
}

public sealed class TrainingSession : TenantEntity
{
    private readonly List<ExercisePrescription> exercises = [];

    private TrainingSession()
    {
    }

    private TrainingSession(
        Guid tenantId,
        Guid mesocycleWeekId,
        DateOnly weekStartsOn,
        int position,
        TrainingSessionBlueprint blueprint)
        : base(tenantId)
    {
        MesocycleWeekId = mesocycleWeekId;
        Position = position;
        ApplyBlueprint(blueprint, weekStartsOn);
    }

    public Guid MesocycleWeekId { get; private set; }

    public int Position { get; private set; }

    public int DayOffset { get; private set; }

    public DateOnly ScheduledDate { get; private set; }

    public string Name { get; private set; } = string.Empty;

    public string? CoachNotes { get; private set; }

    public bool HasStarted { get; private set; }

    public bool IsCompleted { get; private set; }

    public IReadOnlyCollection<ExercisePrescription> Exercises => exercises;

    internal static TrainingSession Create(
        Guid tenantId,
        Guid mesocycleWeekId,
        DateOnly weekStartsOn,
        int position,
        TrainingSessionBlueprint blueprint) =>
        new(tenantId, mesocycleWeekId, weekStartsOn, position, blueprint);

    internal void MarkStarted()
    {
        if (HasStarted)
        {
            throw new InvalidOperationException("The session was already started.");
        }

        HasStarted = true;
    }

    internal void MarkCompleted()
    {
        if (!HasStarted || IsCompleted)
        {
            throw new InvalidOperationException("Only an active session can be completed.");
        }

        IsCompleted = true;
    }

    internal void Reschedule(DateOnly date)
    {
        if (!IsCompleted)
        {
            ScheduledDate = date;
        }
    }

    internal void ReplacePrescription(TrainingSessionBlueprint blueprint)
    {
        if (HasStarted)
        {
            throw new InvalidOperationException("Started or completed programming is immutable.");
        }

        var weekStartsOn = ScheduledDate.AddDays(-DayOffset);
        exercises.Clear();
        ApplyBlueprint(blueprint, weekStartsOn);
    }

    private void ApplyBlueprint(TrainingSessionBlueprint blueprint, DateOnly weekStartsOn)
    {
        if (blueprint.DayOffset is < 0 or > 6 || blueprint.Exercises.Count > 40)
        {
            throw new ArgumentOutOfRangeException(nameof(blueprint), "A session day or exercise count is invalid.");
        }

        DayOffset = blueprint.DayOffset;
        ScheduledDate = weekStartsOn.AddDays(DayOffset);
        Name = TrainingText.Required(blueprint.Name, 160, nameof(blueprint));
        CoachNotes = TrainingText.Optional(blueprint.CoachNotes, 4_000, nameof(blueprint));
        foreach (var exercise in blueprint.Exercises.OrderBy(item => item.Position))
        {
            exercises.Add(ExercisePrescription.Create(TenantId, Id, exercise));
        }
    }
}

public sealed class ExercisePrescription : TenantEntity
{
    private readonly List<SetPrescription> sets = [];
    private readonly List<ExercisePrescriptionAlternative> alternatives = [];
    private readonly List<ExercisePrescriptionMediaSnapshot> media = [];

    private ExercisePrescription()
    {
    }

    private ExercisePrescription(Guid tenantId, Guid trainingSessionId, ExercisePrescriptionBlueprint blueprint)
        : base(tenantId)
    {
        if (blueprint.ExerciseId == Guid.Empty || blueprint.Sets.Count is < 1 or > 20)
        {
            throw new ArgumentException("An exercise and 1 to 20 sets are required.", nameof(blueprint));
        }

        TrainingSessionId = trainingSessionId;
        ExerciseId = blueprint.ExerciseId;
        ExerciseNameSnapshot = TrainingText.Required(blueprint.ExerciseNameSnapshot, 160, nameof(blueprint));
        Position = blueprint.Position;
        IsMainLift = blueprint.IsMainLift;
        ModificationPolicy = IsMainLift
            ? PrescriptionModificationPolicy.Locked
            : blueprint.ModificationPolicy;
        CoachNotes = TrainingText.Optional(blueprint.CoachNotes, 2_000, nameof(blueprint));

        ArgumentNullException.ThrowIfNull(blueprint.MediaAssetIds);
        var mediaPosition = 0;
        foreach (var mediaAssetId in blueprint.MediaAssetIds.Distinct().Take(10))
        {
            media.Add(ExercisePrescriptionMediaSnapshot.Create(TenantId, Id, mediaAssetId, mediaPosition++));
        }

        foreach (var alternative in blueprint.ApprovedAlternativeExerciseIds.Distinct().Take(20))
        {
            alternatives.Add(ExercisePrescriptionAlternative.Create(TenantId, Id, alternative));
        }

        foreach (var set in blueprint.Sets.OrderBy(item => item.Position))
        {
            sets.Add(SetPrescription.Create(TenantId, Id, set));
        }
    }

    public Guid TrainingSessionId { get; private set; }

    public Guid ExerciseId { get; private set; }

    public string ExerciseNameSnapshot { get; private set; } = string.Empty;

    public int Position { get; private set; }

    public bool IsMainLift { get; private set; }

    public PrescriptionModificationPolicy ModificationPolicy { get; private set; }

    public string? CoachNotes { get; private set; }

    public IReadOnlyCollection<SetPrescription> Sets => sets;

    public IReadOnlyCollection<ExercisePrescriptionAlternative> Alternatives => alternatives;

    public IReadOnlyCollection<ExercisePrescriptionMediaSnapshot> Media => media;

    internal static ExercisePrescription Create(
        Guid tenantId,
        Guid trainingSessionId,
        ExercisePrescriptionBlueprint blueprint) =>
        new(tenantId, trainingSessionId, blueprint);
}

public sealed class ExercisePrescriptionMediaSnapshot : TenantEntity
{
    private ExercisePrescriptionMediaSnapshot()
    {
    }

    private ExercisePrescriptionMediaSnapshot(
        Guid tenantId,
        Guid exercisePrescriptionId,
        Guid mediaAssetId,
        int displayOrder)
        : base(tenantId)
    {
        if (exercisePrescriptionId == Guid.Empty || mediaAssetId == Guid.Empty || displayOrder < 0)
        {
            throw new ArgumentException("Prescription media snapshot metadata is invalid.");
        }

        ExercisePrescriptionId = exercisePrescriptionId;
        MediaAssetId = mediaAssetId;
        DisplayOrder = displayOrder;
    }

    public Guid ExercisePrescriptionId { get; private set; }

    public Guid MediaAssetId { get; private set; }

    public int DisplayOrder { get; private set; }

    internal static ExercisePrescriptionMediaSnapshot Create(
        Guid tenantId,
        Guid exercisePrescriptionId,
        Guid mediaAssetId,
        int displayOrder) =>
        new(tenantId, exercisePrescriptionId, mediaAssetId, displayOrder);
}

public sealed class ExercisePrescriptionAlternative : TenantEntity
{
    private ExercisePrescriptionAlternative()
    {
    }

    private ExercisePrescriptionAlternative(Guid tenantId, Guid exercisePrescriptionId, Guid exerciseId)
        : base(tenantId)
    {
        if (exerciseId == Guid.Empty)
        {
            throw new ArgumentException("An alternative exercise is required.", nameof(exerciseId));
        }

        ExercisePrescriptionId = exercisePrescriptionId;
        ExerciseId = exerciseId;
    }

    public Guid ExercisePrescriptionId { get; private set; }

    public Guid ExerciseId { get; private set; }

    internal static ExercisePrescriptionAlternative Create(
        Guid tenantId,
        Guid exercisePrescriptionId,
        Guid exerciseId) =>
        new(tenantId, exercisePrescriptionId, exerciseId);
}

public sealed class SetPrescription : TenantEntity
{
    private SetPrescription()
    {
    }

    private SetPrescription(Guid tenantId, Guid exercisePrescriptionId, SetPrescriptionBlueprint blueprint)
        : base(tenantId)
    {
        SetPrescriptionRules.Validate(blueprint);
        ExercisePrescriptionId = exercisePrescriptionId;
        Position = blueprint.Position;
        SetType = blueprint.SetType;
        RepetitionsMinimum = blueprint.RepetitionsMinimum;
        RepetitionsMaximum = blueprint.RepetitionsMaximum;
        LoadStrategy = blueprint.LoadStrategy;
        DirectLoad = blueprint.DirectLoad;
        LoadUnit = blueprint.LoadUnit;
        PercentageWorkingMax = blueprint.PercentageWorkingMax;
        LoadStep = blueprint.LoadStep;
        TargetRpe = blueprint.TargetRpe;
        ExertionDisplayPreference = blueprint.ExertionDisplayPreference;
        RestSeconds = blueprint.RestSeconds;
        Tempo = TrainingText.Optional(blueprint.Tempo, 32, nameof(blueprint));
        CoachNotes = TrainingText.Optional(blueprint.CoachNotes, 1_000, nameof(blueprint));
        WorkingMaxSnapshotId = blueprint.WorkingMaxSnapshotId;
        UnroundedRecommendedLoad = blueprint.UnroundedRecommendedLoad;
        PrescribedLoad = blueprint.PrescribedLoad;
        CalculationStrategyKey = TrainingText.Optional(blueprint.CalculationStrategyKey, 80, nameof(blueprint));
        CalculationStrategyVersion = TrainingText.Optional(blueprint.CalculationStrategyVersion, 40, nameof(blueprint));
        CalculationExplanation = TrainingText.Optional(blueprint.CalculationExplanation, 1_000, nameof(blueprint));
        IsManualLoadOverride = blueprint.IsManualLoadOverride;
    }

    public Guid ExercisePrescriptionId { get; private set; }

    public int Position { get; private set; }

    public TrainingSetType SetType { get; private set; }

    public int? RepetitionsMinimum { get; private set; }

    public int? RepetitionsMaximum { get; private set; }

    public TrainingLoadStrategy LoadStrategy { get; private set; }

    public decimal? DirectLoad { get; private set; }

    public TrainingLoadUnit? LoadUnit { get; private set; }

    public decimal? PercentageWorkingMax { get; private set; }

    /// <summary>A last time + step set's step, in the set's unit (N6a); null on every other set.</summary>
    public decimal? LoadStep { get; private set; }

    public decimal? TargetRpe { get; private set; }

    public ExertionDisplayPreference ExertionDisplayPreference { get; private set; }

    public int? RestSeconds { get; private set; }

    public string? Tempo { get; private set; }

    public string? CoachNotes { get; private set; }

    public Guid? WorkingMaxSnapshotId { get; private set; }

    public decimal? UnroundedRecommendedLoad { get; private set; }

    public decimal? PrescribedLoad { get; private set; }

    public string? CalculationStrategyKey { get; private set; }

    public string? CalculationStrategyVersion { get; private set; }

    public string? CalculationExplanation { get; private set; }

    public bool IsManualLoadOverride { get; private set; }

    internal static SetPrescription Create(
        Guid tenantId,
        Guid exercisePrescriptionId,
        SetPrescriptionBlueprint blueprint) =>
        new(tenantId, exercisePrescriptionId, blueprint);

    /// <summary>
    /// Stores a load worked out again from a changed training max. Only a set that is calculated from a
    /// max takes one; a typed weight, and a manual override, always win.
    /// </summary>
    internal void ApplyCalculation(SetLoadCalculation calculation)
    {
        ArgumentNullException.ThrowIfNull(calculation);
        if (LoadStrategy is not (TrainingLoadStrategy.PercentageWorkingMax or TrainingLoadStrategy.RpeBasedEpley
            or TrainingLoadStrategy.RpeChart))
        {
            throw new InvalidOperationException("Only a set calculated from a training max takes a recalculated load.");
        }

        if (calculation.WorkingMaxSnapshotId == Guid.Empty ||
            calculation.UnroundedRecommendedLoad <= 0m ||
            calculation.PrescribedLoad is <= 0m or > 10_000m)
        {
            throw new ArgumentException("A recalculated load needs its training max and a positive load.", nameof(calculation));
        }

        WorkingMaxSnapshotId = calculation.WorkingMaxSnapshotId;
        UnroundedRecommendedLoad = calculation.UnroundedRecommendedLoad;
        PrescribedLoad = calculation.PrescribedLoad;
        CalculationStrategyKey = TrainingText.Required(calculation.StrategyKey, 80, nameof(calculation));
        CalculationStrategyVersion = TrainingText.Required(calculation.StrategyVersion, 40, nameof(calculation));
        CalculationExplanation = TrainingText.Required(calculation.Explanation, 1_000, nameof(calculation));
    }

    /// <summary>
    /// Stores a weight the coach applied on a "Last time + step" set (N6c, STR-020) as the set's own weight, the way
    /// a typed starting weight is kept (TRN-032), so Edit weeks, Build next block and the workout's snapshot carry it
    /// on; the calculation fields name <see cref="LastTimeStepRule"/> instead of the coach's starting weight. The step
    /// stays; the weight is never rounded or converted (decision 22).
    /// </summary>
    internal void ApplyLiftWeight(AppliedLiftWeight applied)
    {
        ArgumentNullException.ThrowIfNull(applied);
        if (LoadStrategy != TrainingLoadStrategy.LastTimeStep)
        {
            throw new InvalidOperationException("Only a last time + step set takes an applied weight.");
        }

        if (applied.Unit != LoadUnit)
        {
            throw new ArgumentException(
                "An applied weight keeps its set's unit; kilograms and pounds are never converted.",
                nameof(applied));
        }

        // What the coach read is what changes: a set another apply or edit moved meanwhile is read again first.
        if ((PrescribedLoad ?? DirectLoad) != applied.From)
        {
            throw new InvalidOperationException(
                "This set's weight changed since it was read. Read it again, then apply.");
        }

        // Judged to the gram, as the database keeps a weight (numeric(8,3)), so nothing rounds it to 0 on the way.
        if (applied.Weight <= 0m ||
            applied.Weight > LastTimeStepRule.MaximumWeight ||
            decimal.Round(applied.Weight, 3, MidpointRounding.AwayFromZero) != applied.Weight)
        {
            throw new ArgumentException(
                "An applied weight is more than 0 and at most 2,000, to three decimals.",
                nameof(applied));
        }

        DirectLoad = applied.Weight;
        UnroundedRecommendedLoad = applied.Weight;
        PrescribedLoad = applied.Weight;
        WorkingMaxSnapshotId = null;
        CalculationStrategyKey = LastTimeStepRule.Key;
        CalculationStrategyVersion = LastTimeStepRule.VersionName;
        CalculationExplanation = TrainingText.Required(applied.Explanation, 1_000, nameof(applied));
    }
}

public static class TrainingCalendarPolicy
{
    public static WeekAvailability GetWeekAvailability(
        DateOnly mesocycleStartDate,
        int weekNumber,
        string timeZoneId,
        DateTimeOffset now,
        bool revealAllWeeks,
        bool isPublished)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(weekNumber, 1);

        var localNow = TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(timeZoneId));
        var tenantToday = DateOnly.FromDateTime(localNow.DateTime);
        var unlockDate = mesocycleStartDate.AddDays((weekNumber - 1) * 7);
        var unlockedByDate = tenantToday >= unlockDate;
        return new WeekAvailability(
            isPublished && (revealAllWeeks || unlockedByDate),
            isPublished,
            unlockDate,
            revealAllWeeks,
            unlockedByDate);
    }
}

public sealed record WeekAvailability(
    bool IsVisible,
    bool IsPublished,
    DateOnly UnlockDate,
    bool RevealedByCoach,
    bool UnlockedByDate);

public enum MesocycleKind
{
    Primary = 1,
    Supplemental = 2,
}

public enum MesocycleStatus
{
    Planned = 1,
    Active = 2,
    Completed = 3,
    Cancelled = 4,
}

public enum TrainingLoadRoundingMode
{
    Nearest = 1,
    Down = 2,
    Up = 3,
}
