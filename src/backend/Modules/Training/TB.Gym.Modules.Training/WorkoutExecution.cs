using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

public sealed class WorkoutExecution : TenantEntity
{
    private readonly List<WorkoutExercisePerformance> exercises = [];

    private WorkoutExecution()
    {
    }

    private WorkoutExecution(
        Guid tenantId,
        Guid clientProfileId,
        TrainingMesocycle mesocycle,
        TrainingSession session,
        DateTimeOffset now)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty || mesocycle.Id == Guid.Empty)
        {
            throw new ArgumentException("Client and mesocycle ids are required.");
        }

        ClientProfileId = clientProfileId;
        MesocycleId = mesocycle.Id;
        TrainingSessionId = session.Id;
        ScheduledDateSnapshot = session.ScheduledDate;
        SessionNameSnapshot = session.Name;
        SessionCoachNotesSnapshot = session.CoachNotes;
        PrescriptionVersionSnapshot = session.Version;
        Status = WorkoutExecutionStatus.InProgress;
        StartedAtUtc = now;
        StartedOn = WorkoutDayRule.Of(now, mesocycle.TimeZoneId);

        foreach (var exercise in session.Exercises.OrderBy(item => item.Position))
        {
            exercises.Add(WorkoutExercisePerformance.Create(tenantId, Id, exercise));
        }
    }

    private WorkoutExecution(
        Guid tenantId,
        Guid clientProfileId,
        string timeZoneId,
        DateTimeOffset now,
        string? name,
        Guid? sourceRoutineId)
        : base(tenantId)
    {
        if (clientProfileId == Guid.Empty)
        {
            throw new ArgumentException("A client id is required.");
        }

        if (sourceRoutineId == Guid.Empty)
        {
            throw new ArgumentException("A routine id cannot be empty.", nameof(sourceRoutineId));
        }

        // The house's day comes from the one instant the workout starts at, never from a second read of the clock (T8).
        var day = WorkoutDayRule.Of(now, timeZoneId);
        ClientProfileId = clientProfileId;
        ScheduledDateSnapshot = day;
        SessionNameSnapshot = OwnWorkoutRule.Name;
        OwnName = WorkoutRoutineRule.WorkoutName(name);
        SourceRoutineId = sourceRoutineId;
        Status = WorkoutExecutionStatus.InProgress;
        StartedAtUtc = now;
        StartedOn = day;
    }

    public Guid ClientProfileId { get; private set; }

    /// <summary>The program the workout's session sits in; null on a workout of one's own (TRN-033).</summary>
    public Guid? MesocycleId { get; private set; }

    /// <summary>The session the workout was started from; null on a workout of one's own (TRN-033).</summary>
    public Guid? TrainingSessionId { get; private set; }

    /// <summary>
    /// A workout of one's own (TRN-033, notes plan N9b2): a client of the house started it with no program behind it,
    /// so nothing in it was prescribed. Its program and session are empty together, as a database check keeps them.
    /// </summary>
    public bool IsOwn => TrainingSessionId is null;

    public DateOnly ScheduledDateSnapshot { get; private set; }

    public string SessionNameSnapshot { get; private set; } = string.Empty;

    /// <summary>
    /// The name of a workout of one's own (TRN-036, the trainee fix plan's T10a): its routine's, taken at the start, or
    /// the one given by the update that finishes it. Null reads as <see cref="SessionNameSnapshot"/>, the rule's
    /// "Workout"; always null on a program's workout, as a database check keeps it.
    /// </summary>
    public string? OwnName { get; private set; }

    /// <summary>
    /// The routine a workout of one's own was started from (TRN-036): a plain id with no foreign key, since the routine
    /// may be deleted while the workout stays. Set at the start and never changed, as the history trigger keeps it.
    /// </summary>
    public Guid? SourceRoutineId { get; private set; }

    /// <summary>
    /// The house session a coach's workout was started from (TRN-038, the trainee fix plan's CX11a2): a session of TB Gym's
    /// program, whose immutable version the workout reads live as its guide (ADR 0007). Null on every other workout. Set at
    /// the start and never changed, as the history trigger keeps it; a database check sets it with
    /// <see cref="SourceTemplateId"/> and only on a workout of one's own with no routine.
    /// </summary>
    public Guid? SourceTemplateSessionId { get; private set; }

    /// <summary>The program of <see cref="SourceTemplateSessionId"/>, set with it, so a try is counted once a program.</summary>
    public Guid? SourceTemplateId { get; private set; }

    /// <summary>The follow of TB Gym's starter a coach's workout is a session of; null on a try and on every other workout.</summary>
    public Guid? StarterFollowId { get; private set; }

    /// <summary>A coach's workout (TRN-038): a workout of one's own started from a house session.</summary>
    public bool IsCoachWorkout => SourceTemplateSessionId is not null;

    /// <summary>The name the workout reads under: its own name, else its session's (or the rule's "Workout").</summary>
    public string DisplayName => OwnName ?? SessionNameSnapshot;

    public string? SessionCoachNotesSnapshot { get; private set; }

    public uint PrescriptionVersionSnapshot { get; private set; }

    public WorkoutExecutionStatus Status { get; private set; }

    public DateTimeOffset StartedAtUtc { get; private set; }

    /// <summary>
    /// The day the workout was done (`WorkoutDay` v1, TRN-035): the day <see cref="StartedAtUtc"/> falls on in the
    /// program's snapshotted zone, or the house's for a workout of one's own, where it is also
    /// <see cref="ScheduledDateSnapshot"/>. Set at the start and never changed, as a database trigger keeps it.
    /// </summary>
    public DateOnly StartedOn { get; private set; }

    public DateTimeOffset? CompletedAtUtc { get; private set; }

    /// <summary>
    /// When the client took the workout out of their record (TRN-008, ADR 0042): set once it is discarded or removed,
    /// never cleared, so nothing about it is erased. Null on every workout still in the record.
    /// </summary>
    public DateTimeOffset? RemovedAtUtc { get; private set; }

    /// <summary>Who took the workout out of their record; set exactly when <see cref="RemovedAtUtc"/> is.</summary>
    public Guid? RemovedByUserId { get; private set; }

    /// <summary>
    /// Out of the client's record (ADR 0042), discarded or removed: every read that lists or opens workouts leaves it
    /// out, and no write reaches it again.
    /// </summary>
    public bool IsRemoved => RemovedAtUtc is not null;

    public int MutationSequence { get; private set; }

    public IReadOnlyCollection<WorkoutExercisePerformance> Exercises => exercises;

    /// <summary>
    /// Starts the workout of a program's session, its day done the day <paramref name="now"/> falls on in the program's
    /// own time zone (`WorkoutDay` v1).
    /// </summary>
    public static WorkoutExecution Start(
        Guid tenantId,
        Guid clientProfileId,
        TrainingMesocycle mesocycle,
        TrainingSession session,
        DateTimeOffset now) =>
        new(tenantId, clientProfileId, mesocycle, session, now);

    /// <summary>
    /// Starts a workout of one's own (TRN-033) on the house's day, the day <paramref name="now"/> falls on in the
    /// house's time zone: no program, no session and no exercise yet, under the rule's name unless it is started from a
    /// routine (TRN-036), whose name and id it then keeps.
    /// </summary>
    public static WorkoutExecution StartOwn(
        Guid tenantId,
        Guid clientProfileId,
        string timeZoneId,
        DateTimeOffset now,
        string? name = null,
        Guid? sourceRoutineId = null) =>
        new(tenantId, clientProfileId, timeZoneId, now, name, sourceRoutineId);

    /// <summary>
    /// Starts a coach's workout (TRN-038, the trainee fix plan's CX11a2): a workout of one's own on the house's day, named
    /// after <paramref name="session"/> (<see cref="CoachWorkoutRule.WorkoutName"/>), keeping the session, its program and,
    /// for a session of the starter, the follow. Its exercises are the session's in their order, those named in
    /// <paramref name="inUse"/> alone (the house's pool now, by the name it has there; LIB-004), each with as many empty
    /// sets as the session writes, warm-ups included, and naming the program's exercise it came from. Nothing prescribed
    /// is copied: the guide is read live from the version. The caller refuses a start with no exercise left.
    /// </summary>
    public static WorkoutExecution StartFromHouseSession(
        Guid tenantId,
        Guid clientProfileId,
        string timeZoneId,
        DateTimeOffset now,
        Guid templateId,
        ProgramTemplateSession session,
        Guid? starterFollowId,
        IReadOnlyDictionary<Guid, string> inUse)
    {
        // A follow comes only with a session, as a database check keeps it.
        ArgumentNullException.ThrowIfNull(session);
        ArgumentNullException.ThrowIfNull(inUse);
        if (templateId == Guid.Empty || session.Id == Guid.Empty)
        {
            throw new ArgumentException("A coach's workout names its session and its program.");
        }

        if (starterFollowId == Guid.Empty)
        {
            throw new ArgumentException("A follow id cannot be empty.", nameof(starterFollowId));
        }

        var execution = new WorkoutExecution(
            tenantId,
            clientProfileId,
            timeZoneId,
            now,
            CoachWorkoutRule.WorkoutName(session.Name),
            null)
        {
            SourceTemplateSessionId = session.Id,
            SourceTemplateId = templateId,
            StarterFollowId = starterFollowId,
        };
        foreach (var exercise in session.Exercises.OrderBy(item => item.Position).ThenBy(item => item.Id))
        {
            // A coach's workout logs every exercise in reps, as its session writes it (TRN-055, L361).
            if (inUse.TryGetValue(exercise.ExerciseId, out var name))
            {
                execution.AddOwnExercise(exercise.ExerciseId, name, exercise.Sets.Count, exercise.Id, SetLogging.Reps);
            }
        }

        return execution;
    }

    /// <summary>
    /// Adds an exercise to a workout of one's own, after the others, with that many empty sets (TRN-033), logged the way
    /// its exercise is logged now (TRN-055, the lead's call L357): the caller reads the way with the name, and the
    /// workout keeps it whatever the library says later. The caller has checked that it is in use in the house's pool.
    /// It is its own prescribed exercise, so no swap opens on it.
    /// </summary>
    public WorkoutExercisePerformance AddOwnExercise(
        Guid exerciseId,
        string exerciseName,
        int emptySets = 0,
        SetLogging loggedAs = SetLogging.Reps) =>
        AddOwnExercise(exerciseId, exerciseName, emptySets, null, loggedAs);

    /// <summary>
    /// <see cref="AddOwnExercise(Guid, string, int, SetLogging)"/>, naming the program's exercise of a coach's workout's
    /// session it came from (TRN-038), only at its start.
    /// </summary>
    private WorkoutExercisePerformance AddOwnExercise(
        Guid exerciseId,
        string exerciseName,
        int emptySets,
        Guid? sourceTemplateExerciseId,
        SetLogging loggedAs)
    {
        EnsureOwnInProgress();
        if (emptySets is < 0 or > OwnWorkoutRule.MaximumSetsPerExercise)
        {
            throw new ArgumentOutOfRangeException(nameof(emptySets), "An exercise holds at most 20 sets.");
        }

        if (exercises.Count >= OwnWorkoutRule.MaximumExercises)
        {
            throw new OwnWorkoutConflictException(
                OwnWorkoutConflictException.LimitCode,
                "A workout holds at most 40 exercises.");
        }

        var exercise = WorkoutExercisePerformance.CreateOwn(
            TenantId,
            Id,
            exerciseId,
            exerciseName,
            exercises.Count == 0 ? 1 : exercises.Max(item => item.Position) + 1,
            sourceTemplateExerciseId,
            loggedAs);
        for (var count = 0; count < emptySets; count++)
        {
            exercise.AddOwnSet();
        }

        exercises.Add(exercise);
        RegisterMutation();
        return exercise;
    }

    /// <summary>Adds an empty set after an exercise's others, in a workout of one's own (TRN-033).</summary>
    public WorkoutSetPerformance AddOwnSet(Guid exercisePerformanceId)
    {
        EnsureOwnInProgress();
        var set = GetExercise(exercisePerformanceId).AddOwnSet();
        RegisterMutation();
        return set;
    }

    /// <summary>
    /// Takes an exercise added by mistake out of a workout of one's own before it is finished, its sets with it
    /// (TRN-033): the rows go, as nothing in them was finished. No row of a program's workout ever goes.
    /// </summary>
    public WorkoutExercisePerformance RemoveOwnExercise(Guid exercisePerformanceId)
    {
        EnsureOwnInProgress();
        var exercise = GetExercise(exercisePerformanceId);
        exercises.Remove(exercise);
        RegisterMutation();
        return exercise;
    }

    /// <summary>
    /// Takes an exercise's last set out of a workout of one's own before it is finished (TRN-033). Only the last, so an
    /// exercise's sets stay numbered 1, 2, 3 and line up with last time's (TRN-029).
    /// </summary>
    public WorkoutSetPerformance RemoveOwnSet(Guid setPerformanceId)
    {
        EnsureOwnInProgress();
        var exercise = exercises.SingleOrDefault(item => item.Sets.Any(set => set.Id == setPerformanceId))
            ?? throw new ArgumentException("The set performance does not belong to this workout.", nameof(setPerformanceId));
        var set = exercise.RemoveLastOwnSet(setPerformanceId);
        RegisterMutation();
        return set;
    }

    /// <summary>
    /// Finishes the workout. A workout of one's own may take a name in the same change (TRN-036, T10a); nothing typed
    /// keeps the name it has, and a program's workout keeps its session's.
    /// </summary>
    public void Complete(DateTimeOffset now, string? ownName = null)
    {
        EnsureMutable();
        var named = WorkoutRoutineRule.WorkoutName(ownName);
        if (named is not null && !IsOwn)
        {
            throw new OwnWorkoutConflictException(
                OwnWorkoutConflictException.NotOwnCode,
                OwnWorkoutConflictException.NotOwnNameMessage);
        }

        RegisterMutation();
        if (named is not null)
        {
            OwnName = named;
        }

        Status = WorkoutExecutionStatus.Completed;
        CompletedAtUtc = now;
    }

    /// <summary>
    /// Discards a workout of one's own started by mistake, before it is finished (TRN-008, ADR 0042, decision D5):
    /// it leaves the client's record, and its rows stay with who discarded it and when. A program's workout is never
    /// discarded; it is finished, even empty, so its session stays done.
    /// </summary>
    public void Discard(Guid userId, DateTimeOffset now)
    {
        if (userId == Guid.Empty)
        {
            throw new ArgumentException("Who discards the workout is required.", nameof(userId));
        }

        EnsureMutable();
        if (!IsOwn)
        {
            throw new OwnWorkoutConflictException(
                OwnWorkoutConflictException.NotOwnCode,
                OwnWorkoutConflictException.NotOwnDiscardMessage);
        }

        RegisterMutation();
        Status = WorkoutExecutionStatus.Discarded;
        RemovedAtUtc = now;
        RemovedByUserId = userId;
    }

    /// <summary>
    /// Removes a finished workout of one's own from the client's record (TRN-008, ADR 0042, decision D5): it becomes
    /// <see cref="WorkoutExecutionStatus.Voided"/>, keeps when it was finished, and its rows stay with who removed it and
    /// when. A program's workout is never removed: it stays in the record as it was logged.
    /// </summary>
    public void Remove(Guid userId, DateTimeOffset now)
    {
        if (userId == Guid.Empty)
        {
            throw new ArgumentException("Who removes the workout is required.", nameof(userId));
        }

        EnsureFinishedOwn(
            OwnWorkoutConflictException.NotOwnRemoveMessage,
            OwnWorkoutConflictException.NotFinishedRemoveMessage);
        AdvanceMutation();
        Status = WorkoutExecutionStatus.Voided;
        RemovedAtUtc = now;
        RemovedByUserId = userId;
    }

    /// <summary>
    /// Corrects a logged set of a finished workout of one's own (TRN-008, ADR 0042, decision D5): its five actual values
    /// (reps, weight with its unit, effort and, since CX36a2, its time) are replaced, by its exercise's way and within the
    /// set's limits, and the database keeps the old ones. A logged set keeps its way's value (T5a, TRN-055), so a
    /// correction that sends a hold no seconds is refused. Answers false, changing nothing, when those values already
    /// stand. A program's workout stays as it was logged.
    /// </summary>
    public bool CorrectSet(
        Guid setPerformanceId,
        int? repetitions,
        decimal? load,
        TrainingLoadUnit? loadUnit,
        decimal? rpe,
        int? durationSeconds = null)
    {
        EnsureFinishedOwn(
            OwnWorkoutConflictException.NotOwnCorrectMessage,
            OwnWorkoutConflictException.NotFinishedCorrectMessage);
        var (exercise, set) = FindSet(setPerformanceId);
        if (!set.IsCompleted)
        {
            throw new OwnWorkoutConflictException(
                OwnWorkoutConflictException.SetNotLoggedCode,
                OwnWorkoutConflictException.SetNotLoggedMessage);
        }

        if (!set.CorrectActual(exercise.LoggedAs, repetitions, load, loadUnit, rpe, durationSeconds))
        {
            return false;
        }

        AdvanceMutation();
        return true;
    }

    public WorkoutExercisePerformance GetExercise(Guid performanceId)
    {
        EnsureMutable();
        return exercises.SingleOrDefault(item => item.Id == performanceId)
            ?? throw new ArgumentException("The exercise performance does not belong to this workout.", nameof(performanceId));
    }

    public WorkoutSetPerformance GetSet(Guid performanceId)
    {
        EnsureMutable();
        return exercises.SelectMany(item => item.Sets).SingleOrDefault(item => item.Id == performanceId)
            ?? throw new ArgumentException("The set performance does not belong to this workout.", nameof(performanceId));
    }

    public void SelectActuallyPerformedExercise(
        Guid performanceId,
        Guid exerciseId,
        string exerciseName)
    {
        GetExercise(performanceId).SelectActuallyPerformedExercise(exerciseId, exerciseName);
        RegisterMutation();
    }

    /// <summary>
    /// Saves a set as typed, by its exercise's way (TRN-055): a time only on a hold or cardio, which only an exercise of
    /// a workout of one's own logs, so a program's set refuses one. On a workout of one's own a tick holds its way's value
    /// (TRN-033, T5a): reps or a weight, the seconds, or the minutes; a program's mobility tick with nothing typed stays
    /// valid.
    /// </summary>
    public void RecordSetActual(
        Guid performanceId,
        int? repetitions,
        decimal? load,
        TrainingLoadUnit? loadUnit,
        decimal? rpe,
        bool isCompleted,
        string? clientNote,
        int? durationSeconds = null)
    {
        EnsureMutable();
        var (exercise, set) = FindSet(performanceId);
        set.RecordActual(
            exercise.LoggedAs,
            IsOwn && isCompleted,
            repetitions,
            load,
            loadUnit,
            rpe,
            durationSeconds,
            isCompleted,
            clientNote);
        RegisterMutation();
    }

    private (WorkoutExercisePerformance Exercise, WorkoutSetPerformance Set) FindSet(Guid setPerformanceId)
    {
        foreach (var exercise in exercises)
        {
            if (exercise.Sets.SingleOrDefault(item => item.Id == setPerformanceId) is { } set)
            {
                return (exercise, set);
            }
        }

        throw new ArgumentException("The set performance does not belong to this workout.", nameof(setPerformanceId));
    }

    public void RegisterMutation()
    {
        EnsureMutable();
        AdvanceMutation();
    }

    // The root's sequence moves with every change, its children's too, so the workout's version moves with them.
    private void AdvanceMutation() => MutationSequence = checked(MutationSequence + 1);

    /// <summary>
    /// Only a workout in progress changes in the player: a finished one is history, corrected only through
    /// <see cref="CorrectSet"/>, and a discarded or removed one is out of the record.
    /// </summary>
    private void EnsureMutable()
    {
        if (Status == WorkoutExecutionStatus.Completed)
        {
            throw new InvalidOperationException("Completed workout history is immutable.");
        }

        EnsureInRecord();
    }

    private void EnsureInRecord()
    {
        if (Status == WorkoutExecutionStatus.Voided)
        {
            throw new InvalidOperationException(VoidedRefusal);
        }

        if (Status is not (WorkoutExecutionStatus.InProgress or WorkoutExecutionStatus.Completed))
        {
            throw new InvalidOperationException(RemovedRefusal);
        }
    }

    /// <summary>A finished workout of one's own, the only one removed or corrected (ADR 0042).</summary>
    private void EnsureFinishedOwn(string notOwnMessage, string notFinishedMessage)
    {
        EnsureInRecord();
        if (!IsOwn)
        {
            throw new OwnWorkoutConflictException(OwnWorkoutConflictException.NotOwnCode, notOwnMessage);
        }

        if (Status != WorkoutExecutionStatus.Completed)
        {
            throw new OwnWorkoutConflictException(OwnWorkoutConflictException.NotFinishedCode, notFinishedMessage);
        }
    }

    /// <summary>What a change to a discarded workout answers (ADR 0042).</summary>
    public const string RemovedRefusal = "This workout was discarded, so it can't be changed.";

    /// <summary>What a change to a removed workout answers (ADR 0042, T9b).</summary>
    public const string VoidedRefusal = "This workout was removed, so it can't be changed.";

    private void EnsureOwnInProgress()
    {
        EnsureMutable();
        if (!IsOwn)
        {
            throw new OwnWorkoutConflictException(
                OwnWorkoutConflictException.NotOwnCode,
                OwnWorkoutConflictException.NotOwnMessage);
        }
    }
}

public sealed class WorkoutExercisePerformance : TenantEntity
{
    private readonly List<WorkoutSetPerformance> sets = [];
    private readonly List<WorkoutExerciseAlternativeSnapshot> approvedAlternatives = [];
    private readonly List<WorkoutExerciseMediaSnapshot> media = [];

    private WorkoutExercisePerformance()
    {
    }

    private WorkoutExercisePerformance(
        Guid tenantId,
        Guid workoutExecutionId,
        ExercisePrescription prescription)
        : base(tenantId)
    {
        WorkoutExecutionId = workoutExecutionId;
        ExercisePrescriptionId = prescription.Id;
        PrescribedExerciseId = prescription.ExerciseId;
        PrescribedExerciseName = prescription.ExerciseNameSnapshot;
        ActualExerciseId = prescription.ExerciseId;
        ActualExerciseName = prescription.ExerciseNameSnapshot;
        Position = prescription.Position;
        ModificationPolicySnapshot = prescription.ModificationPolicy;
        IsMainLiftSnapshot = prescription.IsMainLift;
        CoachNotesSnapshot = prescription.CoachNotes;

        foreach (var alternative in prescription.Alternatives)
        {
            approvedAlternatives.Add(WorkoutExerciseAlternativeSnapshot.Create(
                tenantId,
                Id,
                alternative.ExerciseId));
        }

        foreach (var item in prescription.Media.OrderBy(item => item.DisplayOrder))
        {
            media.Add(WorkoutExerciseMediaSnapshot.Create(
                tenantId,
                Id,
                item.MediaAssetId,
                item.DisplayOrder));
        }

        foreach (var set in prescription.Sets.OrderBy(item => item.Position))
        {
            sets.Add(WorkoutSetPerformance.Create(tenantId, Id, set));
        }
    }

    private WorkoutExercisePerformance(
        Guid tenantId,
        Guid workoutExecutionId,
        Guid exerciseId,
        string exerciseName,
        int position,
        Guid? sourceTemplateExerciseId,
        SetLogging loggedAs)
        : base(tenantId)
    {
        if (workoutExecutionId == Guid.Empty || exerciseId == Guid.Empty || position < 1 ||
            sourceTemplateExerciseId == Guid.Empty)
        {
            throw new ArgumentException("The workout, the exercise and a position are required.");
        }

        // A coach's workout's exercise logs reps, as its session writes it (TRN-055, L361).
        if (!Enum.IsDefined(loggedAs) || (sourceTemplateExerciseId is not null && loggedAs != SetLogging.Reps))
        {
            throw new ArgumentOutOfRangeException(nameof(loggedAs), "How the exercise is logged is not one this workout takes.");
        }

        SourceTemplateExerciseId = sourceTemplateExerciseId;
        LoggedAs = loggedAs;
        var name = TrainingText.Required(exerciseName, 160, nameof(exerciseName));
        WorkoutExecutionId = workoutExecutionId;
        PrescribedExerciseId = exerciseId;
        PrescribedExerciseName = name;
        ActualExerciseId = exerciseId;
        ActualExerciseName = name;
        Position = position;
        ModificationPolicySnapshot = PrescriptionModificationPolicy.Locked;
    }

    public Guid WorkoutExecutionId { get; private set; }

    /// <summary>The prescription it was started from; null on a workout of one's own, where nothing is prescribed.</summary>
    public Guid? ExercisePrescriptionId { get; private set; }

    /// <summary>
    /// On a coach's workout (TRN-038, CX11a2), the program's exercise of its session this one came from, whose guide it
    /// reads; null on an exercise added later and on every other workout. Never changed, as the exercise trigger keeps it.
    /// </summary>
    public Guid? SourceTemplateExerciseId { get; private set; }

    public Guid PrescribedExerciseId { get; private set; }

    public string PrescribedExerciseName { get; private set; } = string.Empty;

    /// <summary>
    /// How its sets are logged (TRN-055, the trainee fix plan's CX36a2): the library's way when it was added to a workout
    /// of one's own, kept as its name is (L357); reps on a program's exercise and a coach's workout's (L361). Never
    /// changed, as the exercise trigger keeps it.
    /// </summary>
    public SetLogging LoggedAs { get; private set; } = SetLogging.Reps;

    public Guid ActualExerciseId { get; private set; }

    public string ActualExerciseName { get; private set; } = string.Empty;

    public bool WasSubstituted { get; private set; }

    public int Position { get; private set; }

    public PrescriptionModificationPolicy ModificationPolicySnapshot { get; private set; }

    public bool IsMainLiftSnapshot { get; private set; }

    public string? CoachNotesSnapshot { get; private set; }

    public IReadOnlyCollection<WorkoutSetPerformance> Sets => sets;

    public IReadOnlyCollection<WorkoutExerciseAlternativeSnapshot> ApprovedAlternatives => approvedAlternatives;

    public IReadOnlyCollection<WorkoutExerciseMediaSnapshot> Media => media;

    internal static WorkoutExercisePerformance Create(
        Guid tenantId,
        Guid workoutExecutionId,
        ExercisePrescription prescription) =>
        new(tenantId, workoutExecutionId, prescription);

    /// <summary>
    /// An exercise of a workout of one's own (TRN-033): its own prescribed exercise, locked, with no coach's notes, no
    /// approved swap and no demo snapshot (its demos are the house pool's, MED-017), logged the way it was added with
    /// (TRN-055).
    /// </summary>
    internal static WorkoutExercisePerformance CreateOwn(
        Guid tenantId,
        Guid workoutExecutionId,
        Guid exerciseId,
        string exerciseName,
        int position,
        Guid? sourceTemplateExerciseId = null,
        SetLogging loggedAs = SetLogging.Reps) =>
        new(tenantId, workoutExecutionId, exerciseId, exerciseName, position, sourceTemplateExerciseId, loggedAs);

    internal WorkoutSetPerformance AddOwnSet()
    {
        if (sets.Count >= OwnWorkoutRule.MaximumSetsPerExercise)
        {
            throw new OwnWorkoutConflictException(
                OwnWorkoutConflictException.LimitCode,
                "An exercise holds at most 20 sets.");
        }

        var set = WorkoutSetPerformance.CreateOwn(
            TenantId,
            Id,
            sets.Count == 0 ? 1 : sets.Max(item => item.Position) + 1);
        sets.Add(set);
        return set;
    }

    internal WorkoutSetPerformance RemoveLastOwnSet(Guid setPerformanceId)
    {
        var set = sets.Single(item => item.Id == setPerformanceId);
        if (set.Position != sets.Max(item => item.Position))
        {
            throw new OwnWorkoutConflictException(
                OwnWorkoutConflictException.NotLastSetCode,
                "Only an exercise's last set can be taken away.");
        }

        sets.Remove(set);
        return set;
    }

    /// <summary>
    /// Records which lift is done (TRN-010). A completed set belongs to the lift it was done as (TRN-012), so
    /// once one is logged the choice stays, and a set and its record are never credited to a lift not done.
    /// Choosing the lift already chosen changes nothing.
    /// </summary>
    internal void SelectActuallyPerformedExercise(Guid exerciseId, string exerciseName)
    {
        if (exerciseId == ActualExerciseId)
        {
            return;
        }

        var backToPrescribed = exerciseId == PrescribedExerciseId;
        if (!backToPrescribed &&
            (ModificationPolicySnapshot != PrescriptionModificationPolicy.CoachApprovedSwap ||
             approvedAlternatives.All(item => item.ExerciseId != exerciseId)))
        {
            throw new InvalidOperationException("This prescription does not authorize the selected substitution.");
        }

        if (sets.Any(set => set.IsCompleted))
        {
            throw new WorkoutExerciseSwapLockedException(ActualExerciseName);
        }

        if (backToPrescribed)
        {
            ActualExerciseId = PrescribedExerciseId;
            ActualExerciseName = PrescribedExerciseName;
            WasSubstituted = false;
            return;
        }

        ActualExerciseId = exerciseId;
        ActualExerciseName = TrainingText.Required(exerciseName, 160, nameof(exerciseName));
        WasSubstituted = true;
    }
}

public sealed class WorkoutExerciseMediaSnapshot : TenantEntity
{
    private WorkoutExerciseMediaSnapshot()
    {
    }

    private WorkoutExerciseMediaSnapshot(
        Guid tenantId,
        Guid workoutExercisePerformanceId,
        Guid mediaAssetId,
        int displayOrder)
        : base(tenantId)
    {
        if (workoutExercisePerformanceId == Guid.Empty || mediaAssetId == Guid.Empty || displayOrder < 0)
        {
            throw new ArgumentException("Workout media snapshot metadata is invalid.");
        }

        WorkoutExercisePerformanceId = workoutExercisePerformanceId;
        MediaAssetId = mediaAssetId;
        DisplayOrder = displayOrder;
    }

    public Guid WorkoutExercisePerformanceId { get; private set; }

    public Guid MediaAssetId { get; private set; }

    public int DisplayOrder { get; private set; }

    internal static WorkoutExerciseMediaSnapshot Create(
        Guid tenantId,
        Guid workoutExercisePerformanceId,
        Guid mediaAssetId,
        int displayOrder) =>
        new(tenantId, workoutExercisePerformanceId, mediaAssetId, displayOrder);
}

public sealed class WorkoutExerciseAlternativeSnapshot : TenantEntity
{
    private WorkoutExerciseAlternativeSnapshot()
    {
    }

    private WorkoutExerciseAlternativeSnapshot(
        Guid tenantId,
        Guid workoutExercisePerformanceId,
        Guid exerciseId)
        : base(tenantId)
    {
        WorkoutExercisePerformanceId = workoutExercisePerformanceId;
        ExerciseId = exerciseId;
    }

    public Guid WorkoutExercisePerformanceId { get; private set; }

    public Guid ExerciseId { get; private set; }

    internal static WorkoutExerciseAlternativeSnapshot Create(
        Guid tenantId,
        Guid workoutExercisePerformanceId,
        Guid exerciseId) =>
        new(tenantId, workoutExercisePerformanceId, exerciseId);
}

public sealed class WorkoutSetPerformance : TenantEntity
{
    private WorkoutSetPerformance()
    {
    }

    private WorkoutSetPerformance(
        Guid tenantId,
        Guid workoutExercisePerformanceId,
        SetPrescription prescription)
        : base(tenantId)
    {
        WorkoutExercisePerformanceId = workoutExercisePerformanceId;
        SetPrescriptionId = prescription.Id;
        Position = prescription.Position;
        SetTypeSnapshot = prescription.SetType;
        PrescribedRepetitionsMinimum = prescription.RepetitionsMinimum;
        PrescribedRepetitionsMaximum = prescription.RepetitionsMaximum;
        PrescribedLoad = prescription.PrescribedLoad ?? prescription.DirectLoad;
        PrescribedLoadUnit = prescription.LoadUnit;
        LoadStrategySnapshot = prescription.LoadStrategy;
        PrescribedLoadStep = prescription.LoadStep;
        PrescribedTargetRpe = prescription.TargetRpe;
        PrescribedRestSeconds = prescription.RestSeconds;
        PrescribedTempo = prescription.Tempo;
        CoachNotesSnapshot = prescription.CoachNotes;
        CalculationStrategyKeySnapshot = prescription.CalculationStrategyKey;
        CalculationStrategyVersionSnapshot = prescription.CalculationStrategyVersion;
        UnroundedRecommendedLoadSnapshot = prescription.UnroundedRecommendedLoad;
    }

    private WorkoutSetPerformance(
        Guid tenantId,
        Guid workoutExercisePerformanceId,
        int position)
        : base(tenantId)
    {
        if (workoutExercisePerformanceId == Guid.Empty || position < 1)
        {
            throw new ArgumentException("The exercise and a position are required.");
        }

        WorkoutExercisePerformanceId = workoutExercisePerformanceId;
        Position = position;
        SetTypeSnapshot = TrainingSetType.Normal;
    }

    public Guid WorkoutExercisePerformanceId { get; private set; }

    /// <summary>The prescription it was started from; null on a workout of one's own, where nothing is prescribed.</summary>
    public Guid? SetPrescriptionId { get; private set; }

    public int Position { get; private set; }

    public TrainingSetType SetTypeSnapshot { get; private set; }

    public int? PrescribedRepetitionsMinimum { get; private set; }

    public int? PrescribedRepetitionsMaximum { get; private set; }

    public decimal? PrescribedLoad { get; private set; }

    public TrainingLoadUnit? PrescribedLoadUnit { get; private set; }

    /// <summary>The set's weight choice when the workout started; null on a workout started before N6a.</summary>
    public TrainingLoadStrategy? LoadStrategySnapshot { get; private set; }

    /// <summary>A last time + step set's step when the workout started (N6a); null on every other set.</summary>
    public decimal? PrescribedLoadStep { get; private set; }

    public decimal? PrescribedTargetRpe { get; private set; }

    public int? PrescribedRestSeconds { get; private set; }

    public string? PrescribedTempo { get; private set; }

    public string? CoachNotesSnapshot { get; private set; }

    public string? CalculationStrategyKeySnapshot { get; private set; }

    public string? CalculationStrategyVersionSnapshot { get; private set; }

    public decimal? UnroundedRecommendedLoadSnapshot { get; private set; }

    public int? ActualRepetitions { get; private set; }

    public decimal? ActualLoad { get; private set; }

    public TrainingLoadUnit? ActualLoadUnit { get; private set; }

    public decimal? ActualRpe { get; private set; }

    /// <summary>
    /// A hold's or a cardio set's time, in whole seconds (TRN-055, the lead's call L358): a hold 1 to 3,600, cardio whole
    /// minutes, 60 to 36,000. Null on a set logged in reps and a weight, so always null on a program's set.
    /// </summary>
    public int? ActualDurationSeconds { get; private set; }

    public bool IsCompleted { get; private set; }

    public string? ClientNote { get; private set; }

    internal static WorkoutSetPerformance Create(
        Guid tenantId,
        Guid workoutExercisePerformanceId,
        SetPrescription prescription) =>
        new(tenantId, workoutExercisePerformanceId, prescription);

    /// <summary>
    /// An empty set of a workout of one's own (TRN-033): an ordinary set with nothing prescribed, no weight choice and
    /// no calculation, so it holds only what is typed into it.
    /// </summary>
    internal static WorkoutSetPerformance CreateOwn(
        Guid tenantId,
        Guid workoutExercisePerformanceId,
        int position) =>
        new(tenantId, workoutExercisePerformanceId, position);

    /// <summary>
    /// Saves what was typed, by the exercise's way (TRN-055); <paramref name="logged"/> asks a tick of one's own for its
    /// way's value. A cardio set keeps no unit, since it holds no weight.
    /// </summary>
    internal void RecordActual(
        SetLogging loggedAs,
        bool logged,
        int? repetitions,
        decimal? load,
        TrainingLoadUnit? loadUnit,
        decimal? rpe,
        int? durationSeconds,
        bool isCompleted,
        string? clientNote)
    {
        var roundedLoad = CheckedActual(loggedAs, logged, repetitions, load, loadUnit, rpe, durationSeconds);
        ActualRepetitions = repetitions;
        ActualLoad = roundedLoad;
        ActualLoadUnit = loggedAs == SetLogging.Minutes ? null : loadUnit;
        ActualRpe = rpe;
        ActualDurationSeconds = durationSeconds;
        IsCompleted = isCompleted;
        ClientNote = TrainingText.Optional(clientNote, 1_000, nameof(clientNote));
    }

    /// <summary>
    /// Replaces a logged set's five actual values (ADR 0042, T9b; the time since CX36a2) by the exercise's way, within the
    /// limits every set keeps, keeping its way's value (TRN-055); its tick and note stay. A unit with no weight means
    /// nothing, so none is kept. Answers false, changing nothing, when the values already stand (80 kg is 80.000 kg).
    /// </summary>
    internal bool CorrectActual(
        SetLogging loggedAs,
        int? repetitions,
        decimal? load,
        TrainingLoadUnit? loadUnit,
        decimal? rpe,
        int? durationSeconds)
    {
        var roundedLoad = CheckedActual(loggedAs, true, repetitions, load, loadUnit, rpe, durationSeconds);
        var unit = roundedLoad is null ? null : loadUnit;
        if (repetitions == ActualRepetitions &&
            roundedLoad == ActualLoad &&
            (roundedLoad is null || unit == ActualLoadUnit) &&
            rpe == ActualRpe &&
            durationSeconds == ActualDurationSeconds)
        {
            return false;
        }

        ActualRepetitions = repetitions;
        ActualLoad = roundedLoad;
        ActualLoadUnit = unit;
        ActualRpe = rpe;
        ActualDurationSeconds = durationSeconds;
        return true;
    }

    /// <summary>
    /// A set's shape by its exercise's way (TRN-055), then, when <paramref name="logged"/>, its way's value (T5a), then
    /// the limits every set keeps, which the database checks too: reps 0 to 200, a weight 0 to 2,000 with its unit,
    /// RPE 5 to 10, a hold 1 to 3,600 seconds and cardio 1 to 600 whole minutes.
    /// </summary>
    private static decimal? CheckedActual(
        SetLogging loggedAs,
        bool logged,
        int? repetitions,
        decimal? load,
        TrainingLoadUnit? loadUnit,
        decimal? rpe,
        int? durationSeconds)
    {
        switch (loggedAs)
        {
            case SetLogging.Reps:
                if (durationSeconds is not null)
                {
                    throw new ArgumentException(OwnWorkoutRule.RepsOnlyRefusal, nameof(durationSeconds));
                }

                if (logged && repetitions is null && load is null)
                {
                    throw new ArgumentException(OwnWorkoutRule.NothingTypedRefusal);
                }

                break;
            case SetLogging.Seconds:
                if (repetitions is not null)
                {
                    throw new ArgumentException(OwnWorkoutRule.HoldRepsRefusal, nameof(repetitions));
                }

                if (logged && durationSeconds is null)
                {
                    throw new ArgumentException(OwnWorkoutRule.SecondsMissingRefusal, nameof(durationSeconds));
                }

                if (durationSeconds is < 1 or > OwnWorkoutRule.MaximumHoldSeconds)
                {
                    throw new ArgumentOutOfRangeException(nameof(durationSeconds), OwnWorkoutRule.HoldRangeRefusal);
                }

                break;
            case SetLogging.Minutes:
                if (repetitions is not null || load is not null || rpe is not null)
                {
                    throw new ArgumentException(OwnWorkoutRule.CardioAloneRefusal);
                }

                if (logged && durationSeconds is null)
                {
                    throw new ArgumentException(OwnWorkoutRule.MinutesMissingRefusal, nameof(durationSeconds));
                }

                if (durationSeconds is { } seconds &&
                    (seconds < 60 || seconds > OwnWorkoutRule.MaximumCardioSeconds || seconds % 60 != 0))
                {
                    throw new ArgumentOutOfRangeException(nameof(durationSeconds), OwnWorkoutRule.CardioRangeRefusal);
                }

                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(loggedAs), "How the exercise is logged is not one this workout takes.");
        }

        if (repetitions is < 0 or > 200 || load is < 0m or > 2_000m)
        {
            throw new ArgumentOutOfRangeException(nameof(repetitions), "Actual repetitions or load are outside the supported range.");
        }

        if (load is not null && loadUnit is null)
        {
            throw new ArgumentException("A load unit is required when actual load is recorded.", nameof(loadUnit));
        }

        if (rpe is { } actualRpe)
        {
            TrainingExertion.ValidateRpe(actualRpe);
        }

        return load is null ? null : decimal.Round(load.Value, 3, MidpointRounding.AwayFromZero);
    }
}

public sealed class WorkoutNote : TenantEntity
{
    /// <summary>
    /// The most notes one side writes on one workout (trainee fix plan T8, TRN-009): the client's notes and the coaches'
    /// are counted apart, so a client cannot use up the coach's room. Past it a note answers 409 <see cref="LimitCode"/>.
    /// </summary>
    public const int MaximumPerAuthorRole = 30;

    /// <summary>How many notes a client's read of a workout carries: its newest, shown oldest first.</summary>
    public const int NewestRead = 60;

    public const string LimitCode = "workout_note_limit";

    private WorkoutNote()
    {
    }

    private WorkoutNote(
        Guid tenantId,
        Guid workoutExecutionId,
        Guid? workoutExercisePerformanceId,
        Guid authorUserId,
        WorkoutNoteAuthorRole authorRole,
        string text)
        : base(tenantId)
    {
        if (workoutExecutionId == Guid.Empty || authorUserId == Guid.Empty || !Enum.IsDefined(authorRole))
        {
            throw new ArgumentException("Workout, author, and role are required.");
        }

        WorkoutExecutionId = workoutExecutionId;
        WorkoutExercisePerformanceId = workoutExercisePerformanceId;
        AuthorUserId = authorUserId;
        AuthorRole = authorRole;
        Text = TrainingText.Required(text, 2_000, nameof(text));
    }

    public Guid WorkoutExecutionId { get; private set; }

    public Guid? WorkoutExercisePerformanceId { get; private set; }

    public Guid AuthorUserId { get; private set; }

    public WorkoutNoteAuthorRole AuthorRole { get; private set; }

    public string Text { get; private set; } = string.Empty;

    public static WorkoutNote Create(
        Guid tenantId,
        Guid workoutExecutionId,
        Guid? workoutExercisePerformanceId,
        Guid authorUserId,
        WorkoutNoteAuthorRole authorRole,
        string text) =>
        new(
            tenantId,
            workoutExecutionId,
            workoutExercisePerformanceId,
            authorUserId,
            authorRole,
            text);
}

/// <summary>
/// A set is already logged under the lift being done, so the client cannot swap it for this workout (CLIENT-2):
/// the set would otherwise become another lift's set, and its record with it.
/// </summary>
public sealed class WorkoutExerciseSwapLockedException(string exerciseName)
    : InvalidOperationException(
        $"You logged a set as {exerciseName}, so this exercise stays {exerciseName} for this workout.")
{
    public const string Code = "substitution_after_logged_set";
}

public enum WorkoutExecutionStatus
{
    InProgress = 1,
    Completed = 2,

    /// <summary>A workout of one's own the client discarded before finishing it (ADR 0042): out of their record.</summary>
    Discarded = 3,

    /// <summary>
    /// A finished workout of one's own the client removed (ADR 0042, T9b): out of their record, when it was finished
    /// kept.
    /// </summary>
    Voided = 4,
}

public enum WorkoutNoteAuthorRole
{
    Coach = 1,
    Client = 2,
}
