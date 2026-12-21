namespace TB.Gym.Modules.Training;

public interface ITrainingApplicationService
{
    Task<ProgramTemplatePage> ListTemplatesAsync(
        int skip,
        int take,
        CancellationToken cancellationToken);

    /// <summary>One program with its versions, newest first, as the list shows it; null when absent.</summary>
    Task<ProgramTemplateSummary?> GetTemplateAsync(
        Guid templateId,
        CancellationToken cancellationToken);

    Task<ProgramTemplateVersionView?> GetTemplateVersionAsync(
        Guid templateVersionId,
        CancellationToken cancellationToken);

    /// <summary>
    /// A program and its version 1 in one step, for the demo workspace generator. No route calls it:
    /// people make programs by publishing a draft (TRN-024, audit INV-12).
    /// </summary>
    Task<TrainingCommandResult> CreateTemplateAsync(
        SaveProgramTemplateRequest request,
        CancellationToken cancellationToken);

    /// <summary>The caller's own program drafts in this workspace, newest change first (TRN-024).</summary>
    Task<IReadOnlyList<ProgramDraftSummary>> ListProgramDraftsAsync(CancellationToken cancellationToken);

    /// <summary>One of the caller's own drafts with its content; null for anyone else's or none.</summary>
    Task<ProgramDraftView?> GetProgramDraftAsync(Guid draftId, CancellationToken cancellationToken);

    Task<TrainingCommandResult> CreateProgramDraftAsync(
        CreateProgramDraftRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> SaveProgramDraftAsync(
        Guid draftId,
        SaveProgramDraftRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> DiscardProgramDraftAsync(
        Guid draftId,
        DiscardProgramDraftRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// Checks the draft as any save is checked, creates the program's next version (or the program
    /// and its first version) published, and removes the draft, in one transaction.
    /// </summary>
    Task<TrainingCommandResult> PublishProgramDraftAsync(
        Guid draftId,
        PublishProgramDraftRequest request,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<SavedSessionView>> ListSavedSessionsAsync(CancellationToken cancellationToken);

    Task<TrainingCommandResult> SaveSessionAsync(
        SaveSessionTemplateRequest request,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<MesocycleSummary>?> ListClientMesocyclesAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken);

    Task<TrainingMesocycleView?> GetMesocycleAsync(Guid mesocycleId, CancellationToken cancellationToken);

    Task<TrainingCommandResult> AssignMesocycleAsync(
        Guid clientProfileId,
        AssignMesocycleRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> UpdateMesocycleVisibilityAsync(
        Guid mesocycleId,
        UpdateMesocycleVisibilityRequest request,
        CancellationToken cancellationToken);

    /// <summary>"Ask how hard each set felt" (TRN-023, review plan F7): the program's coach, as its visibility.</summary>
    Task<TrainingCommandResult> UpdateMesocycleSetEffortAsync(
        Guid mesocycleId,
        UpdateMesocycleSetEffortRequest request,
        CancellationToken cancellationToken);

    /// <summary>"Can see finished programs" (TRN-031): the coach's choice for one client, on by default.</summary>
    Task<TrainingCommandResult> SetFinishedProgramsVisibilityAsync(
        Guid clientProfileId,
        SetFinishedProgramsVisibilityRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> SetWeekPublishedAsync(
        Guid mesocycleId,
        Guid weekId,
        SetWeekPublishedRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> RescheduleMesocycleAsync(
        Guid mesocycleId,
        RescheduleMesocycleRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> CancelMesocycleAsync(
        Guid mesocycleId,
        CancelMesocycleRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> CompleteMesocycleAsync(
        Guid mesocycleId,
        CompleteMesocycleRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> ReplaceSessionAsync(
        Guid mesocycleId,
        Guid sessionId,
        ReplaceTrainingSessionRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// The builder's "Duplicate with progression" (TRN-025): the copies of one week the coach would
    /// add, calculated but not saved. Nothing is persisted; the coach adds the weeks to their own
    /// draft after reading them, and Publish checks them like any save.
    /// </summary>
    Task<WeekProgressionPreviewView> PreviewWeekProgressionAsync(
        PreviewWeekProgressionRequest request,
        CancellationToken cancellationToken);

    Task<ProgressionPreviewView?> PreviewProgressionAsync(
        Guid mesocycleId,
        ProgressionPreviewRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> ApplyProgressionAsync(
        Guid mesocycleId,
        ApplyProgressionRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// What editing a client's weeks in the builder's grid would do (TRN-028): the sessions and weeks added,
    /// edited, moved or removed, every new weight, and whether the result stays inside the plan. Nothing is
    /// saved. Throws <see cref="ArgumentException"/> for a grid the rule refuses and
    /// <see cref="InvalidOperationException"/> when the program changed after the version the request carries.
    /// </summary>
    Task<ProgramEditPreviewView?> PreviewProgramEditAsync(
        Guid mesocycleId,
        PreviewProgramEditRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> ApplyProgramEditAsync(
        Guid mesocycleId,
        ApplyProgramEditRequest request,
        CancellationToken cancellationToken);

    /// <summary>A program's training maxes, the one in use for each lift and the ones before it (STR-002).</summary>
    Task<TrainingMaxesView?> GetTrainingMaxesAsync(Guid mesocycleId, CancellationToken cancellationToken);

    /// <summary>
    /// What updating the maxes would change, calculated and not saved (STR-002, STR-009). Throws
    /// <see cref="ArgumentException"/> for a request that is wrong and <see cref="InvalidOperationException"/>
    /// when the program changed after the version the request carries.
    /// </summary>
    Task<TrainingMaxesPreviewView?> PreviewTrainingMaxesAsync(
        Guid mesocycleId,
        PreviewTrainingMaxesRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> ApplyTrainingMaxesAsync(
        Guid mesocycleId,
        ApplyTrainingMaxesRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// The maxes the client's latest program uses now, for the next program to start from (STR-014). Null for a
    /// client who is missing or another coach's (ADR 0026).
    /// </summary>
    Task<PreviousProgramMaxesView?> GetPreviousProgramMaxesAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> RenameMesocycleAsync(
        Guid mesocycleId,
        RenameMesocycleRequest request,
        CancellationToken cancellationToken);

    Task<ExerciseHistoryPage?> GetExerciseHistoryAsync(
        Guid clientProfileId,
        Guid exerciseId,
        int skip,
        int take,
        CancellationToken cancellationToken);

    /// <summary>
    /// The signed-in trainee's own sets of one lift over time, with that lift's standing records (STR-028, the trainee
    /// fix plan's CX37a). Null outside TB Gym's own space, for no current client there, and for an exercise that is
    /// neither the library's nor one of the caller's own.
    /// </summary>
    Task<MyExerciseHistoryResult?> GetMyExerciseHistoryAsync(
        Guid exerciseId,
        int skip,
        int take,
        CancellationToken cancellationToken);

    Task<ClientTrainingDayResult> GetTodayAsync(CancellationToken cancellationToken);

    Task<ClientTrainingWeekView> GetMyWeekAsync(CancellationToken cancellationToken);

    /// <summary>
    /// The signed-in client's records list (TRN-019): the twelve exercises with the newest records, or every one when
    /// <paramref name="all"/> is true (the trainee fix plan's CX37a).
    /// </summary>
    Task<ClientPersonalRecordsResult> GetMyPersonalRecordsAsync(bool all, CancellationToken cancellationToken);

    /// <summary>
    /// A client's personal records for their coach (R3.3b), by the same rule as their own read
    /// (TRN-019). Null when the client is not in this workspace.
    /// </summary>
    Task<ClientPersonalRecordsResult?> GetClientPersonalRecordsAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken);

    Task<ClientTrainingProgramView> GetMyProgramAsync(CancellationToken cancellationToken);

    /// <summary>
    /// A client's programs for their coach (R3.4a): every block with its weeks, shared or not, and the
    /// state of each session by the client's own rule (TRN-020). Null when the client is not in this
    /// workspace.
    /// </summary>
    Task<CoachClientProgramView?> GetClientProgramAsync(
        Guid clientProfileId,
        CancellationToken cancellationToken);

    /// <summary>
    /// Applies the weights where the client's lifts stand names (notes plan N6c, STR-020): for each lift, the sets
    /// <c>LastTimeStep</c> v1 moves in its coming session, exactly as the coach read them, else a conflict that asks
    /// for a fresh read. One request per client, a lift or "Apply all"; the coach applies, never the app or the client.
    /// </summary>
    Task<TrainingCommandResult> ApplyLiftWeightsAsync(
        Guid clientProfileId,
        ApplyLiftWeightsRequest request,
        CancellationToken cancellationToken);

    Task<ClientWorkoutHistoryPage> GetMyWorkoutHistoryAsync(int skip, CancellationToken cancellationToken);

    /// <summary>
    /// One of the signed-in client's finished programs, for their share card (R6.1a, TRN-030). Null when
    /// it is not theirs in this workspace, not finished yet, or cancelled.
    /// </summary>
    Task<ClientProgramSummaryResult?> GetMyProgramSummaryAsync(
        Guid programId,
        CancellationToken cancellationToken);

    /// <summary>
    /// A finished program's end for the house's self-directed trainee whom nobody coaches (TRN-050, the trainee fix plan's
    /// CX22a): first numbers against last and what comes next. Null outside the house, for a coach's client, a trainee Max
    /// coaches, and a program that is not theirs, not finished, cancelled or kept back (TRN-031).
    /// </summary>
    Task<ProgramEndResult?> GetMyProgramEndAsync(Guid programId, CancellationToken cancellationToken);

    /// <summary>
    /// The starter's end for the same trainee (TRN-050, CX22a): a follow of theirs, live or ended, whose every session holds
    /// a finished workout of it. Null otherwise, as <see cref="GetMyProgramEndAsync"/>.
    /// </summary>
    Task<ProgramEndResult?> GetMyStarterEndAsync(Guid followId, CancellationToken cancellationToken);

    Task<ClientTrainingUpcomingView> GetUpcomingAsync(int skip, CancellationToken cancellationToken);

    Task<CoachWorkoutDetailResult?> GetCoachWorkoutAsync(
        Guid clientProfileId,
        Guid workoutExecutionId,
        int notesSkip,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> StartWorkoutAsync(Guid sessionId, CancellationToken cancellationToken);

    Task<TrainingCommandResult> RecordSetActualAsync(
        Guid workoutExecutionId,
        Guid setPerformanceId,
        RecordSetActualRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> SubstituteExerciseAsync(
        Guid workoutExecutionId,
        Guid exercisePerformanceId,
        SubstituteExerciseRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> CompleteWorkoutAsync(
        Guid workoutExecutionId,
        CompleteWorkoutRequest request,
        CancellationToken cancellationToken);

    Task<TrainingCommandResult> AddWorkoutNoteAsync(
        Guid workoutExecutionId,
        AddWorkoutNoteRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// Starts a workout of one's own (TRN-033, notes plan N9b2) for the signed-in client of the house: empty, or from
    /// one of their finished workouts, its exercises still in the pool in their order with empty sets.
    /// </summary>
    Task<TrainingCommandResult> StartOwnWorkoutAsync(
        StartOwnWorkoutRequest request,
        CancellationToken cancellationToken);

    /// <summary>Adds an exercise in use in the house's pool to the client's workout of their own (TRN-033).</summary>
    Task<TrainingCommandResult> AddOwnWorkoutExerciseAsync(
        Guid workoutExecutionId,
        AddOwnWorkoutExerciseRequest request,
        CancellationToken cancellationToken);

    /// <summary>Takes an exercise, with its sets, out of the client's unfinished workout of their own (TRN-033).</summary>
    Task<TrainingCommandResult> RemoveOwnWorkoutExerciseAsync(
        Guid workoutExecutionId,
        Guid exercisePerformanceId,
        OwnWorkoutChangeRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// Adds an empty set after an exercise's others in the client's workout of their own (TRN-033), naming it in the answer;
    /// under a key, once (TRN-058).
    /// </summary>
    Task<TrainingCommandResult> AddOwnWorkoutSetAsync(
        Guid workoutExecutionId,
        Guid exercisePerformanceId,
        OwnWorkoutSetRequest request,
        CancellationToken cancellationToken);

    /// <summary>Takes an exercise's last set out of the client's unfinished workout of their own (TRN-033); under a key, once (TRN-058).</summary>
    Task<TrainingCommandResult> RemoveOwnWorkoutSetAsync(
        Guid workoutExecutionId,
        Guid setPerformanceId,
        OwnWorkoutSetRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// Discards the client's unfinished workout of their own (ADR 0042): out of their record, its rows kept. Success
    /// again once it is discarded.
    /// </summary>
    Task<TrainingCommandResult> DiscardOwnWorkoutAsync(
        Guid workoutExecutionId,
        OwnWorkoutChangeRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// Removes the client's finished workout of their own (ADR 0042, the trainee fix plan's T9b): out of their record,
    /// its rows kept. Success again once it is removed.
    /// </summary>
    Task<TrainingCommandResult> RemoveOwnWorkoutAsync(
        Guid workoutExecutionId,
        OwnWorkoutChangeRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// Corrects a logged set of the client's finished workout of their own (ADR 0042, T9b): its four actual values are
    /// replaced and the database keeps the old ones. Success carries the workout's page read again
    /// (<see cref="TrainingCommandResult.WorkoutDetail"/>); numbers that already stand write nothing.
    /// </summary>
    Task<TrainingCommandResult> CorrectOwnWorkoutSetAsync(
        Guid workoutExecutionId,
        Guid setPerformanceId,
        CorrectWorkoutSetRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// The signed-in trainee's routines (TRN-036, the trainee fix plan's T10a) and how many they may keep now. Not found
    /// outside the house, for no current client, and while the house's setting keeps routines switched off.
    /// </summary>
    Task<TrainingCommandResult> GetMyRoutinesAsync(CancellationToken cancellationToken);

    /// <summary>Saves a routine from one of the trainee's finished workouts of their own (TRN-036).</summary>
    Task<TrainingCommandResult> SaveMyRoutineAsync(
        SaveWorkoutRoutineRequest request,
        CancellationToken cancellationToken);

    /// <summary>Renames one of the trainee's routines, or replaces what it holds, or both (TRN-036).</summary>
    Task<TrainingCommandResult> ChangeMyRoutineAsync(
        Guid routineId,
        ChangeWorkoutRoutineRequest request,
        CancellationToken cancellationToken);

    /// <summary>Deletes one of the trainee's routines (TRN-036): the workouts started from it stay as they are.</summary>
    Task<TrainingCommandResult> RemoveMyRoutineAsync(
        Guid routineId,
        RemoveWorkoutRoutineRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// One of the signed-in client's workouts, running or finished (the trainee fix plan's T9a); null for another
    /// person's, another workspace's or a discarded or removed one.
    /// </summary>
    Task<ClientWorkoutDetailResult?> GetMyWorkoutAsync(
        Guid workoutExecutionId,
        int notesSkip,
        CancellationToken cancellationToken);

    /// <summary>The house's programs for trainees, offered or withdrawn, for its staff (TRN-034); null outside the house.</summary>
    Task<IReadOnlyList<HouseProgramListingView>?> ListHouseProgramsAsync(CancellationToken cancellationToken);

    /// <summary>Offers a published program to the house's trainees, or changes its terms (TRN-034).</summary>
    Task<TrainingCommandResult> OfferHouseProgramAsync(
        Guid templateId,
        OfferHouseProgramRequest request,
        CancellationToken cancellationToken);

    /// <summary>Stops offering a program to the house's trainees; what they started stays theirs (TRN-034).</summary>
    Task<TrainingCommandResult> WithdrawHouseProgramAsync(
        Guid templateId,
        WithdrawHouseProgramRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// The house's programs as a self-directed trainee reads them (TRN-034): each with whom it suits, a sample week,
    /// the maxes it needs and whether it can be started today. Null outside the house and for anyone else.
    /// </summary>
    Task<HouseProgramsView?> GetHouseProgramsAsync(CancellationToken cancellationToken);

    /// <summary>
    /// A program's page (TRN-043, the trainee fix plan's CX20a5): the shelf's own item for one listing with the shelf's
    /// pass, running and finished program, week 1 in full, one word on the later weeks and the caller's try of Day A. Null
    /// outside the house, for anyone but a current self-directed trainee and for a listing the shelf leaves out.
    /// </summary>
    Task<HouseProgramPageView?> GetMyHouseProgramAsync(Guid listingId, CancellationToken cancellationToken);

    /// <summary>
    /// TB Gym's one offer from the trainee's log (TRN-047, the trainee fix plan's CX21a): Pro on, the program after the
    /// starter, or a stalled lift (`TraineeOffers` 1.0). Null outside the house and for anyone but its current self-directed
    /// trainee.
    /// </summary>
    Task<TraineeOffersView?> GetMyOffersAsync(CancellationToken cancellationToken);

    /// <summary>
    /// "Not interested" to one of TB Gym's offers (TRN-049, the trainee fix plan's CX21a), kept as a kind, a subject and the
    /// house's day; the same answer again that day writes nothing more.
    /// </summary>
    Task<TrainingCommandResult> DeclineMyOfferAsync(
        string kind,
        Guid subjectId,
        CancellationToken cancellationToken);

    /// <summary>A self-directed trainee starts one of the house's programs under their Pro+ pass (TRN-034).</summary>
    Task<TrainingCommandResult> StartHouseProgramAsync(
        Guid listingId,
        StartHouseProgramRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// A self-directed trainee stops a program they started from the house's list, so its days are free at once (TRN-041,
    /// the trainee fix plan's CX20a3); one already cancelled answers as it stands.
    /// </summary>
    Task<TrainingCommandResult> StopHouseProgramAsync(
        Guid programId,
        StopHouseProgramRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// A self-directed trainee of the house follows TB Gym's starter, an offered program marked Start here, from a day
    /// this week, with no plan (TRN-038, the trainee fix plan's CX11a1).
    /// </summary>
    Task<TrainingCommandResult> FollowStarterAsync(
        FollowStarterRequest request,
        CancellationToken cancellationToken);

    /// <summary>The trainee stops following the starter; a follow already ended answers as it stands (TRN-038).</summary>
    Task<TrainingCommandResult> StopStarterFollowAsync(
        Guid followId,
        StopStarterFollowRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// The starter as its self-directed trainee follows it (TRN-038, the trainee fix plan's CX11a3): the live follow, its
    /// version's sessions with what became of each, its paused weeks and its moved days. Null outside the house and for
    /// anyone else.
    /// </summary>
    Task<StarterView?> GetMyStarterAsync(CancellationToken cancellationToken);

    /// <summary>The follow's first day moved, before any session of it is begun (TRN-038, CX11a3).</summary>
    Task<TrainingCommandResult> MoveStarterStartAsync(
        Guid followId,
        MoveStarterStartRequest request,
        CancellationToken cancellationToken);

    /// <summary>A house week paused in the follow (TRN-038, CX11a3; the coachless plan's default 10).</summary>
    Task<TrainingCommandResult> PauseStarterWeekAsync(
        Guid followId,
        DateOnly weekOf,
        StarterDayChangeRequest request,
        CancellationToken cancellationToken);

    /// <summary>A paused week taken back while it is not over (TRN-038, CX11a3).</summary>
    Task<TrainingCommandResult> ResumeStarterWeekAsync(
        Guid followId,
        DateOnly weekOf,
        StarterDayChangeRequest request,
        CancellationToken cancellationToken);

    /// <summary>A session of the follow moved to another day, before it is begun (TRN-038, CX11a3).</summary>
    Task<TrainingCommandResult> MoveStarterSessionAsync(
        Guid followId,
        Guid sessionId,
        MoveStarterSessionRequest request,
        CancellationToken cancellationToken);

    /// <summary>A moved session put back on its own day (TRN-038, CX11a3).</summary>
    Task<TrainingCommandResult> PutBackStarterSessionAsync(
        Guid followId,
        Guid sessionId,
        StarterDayChangeRequest request,
        CancellationToken cancellationToken);

    /// <summary>
    /// A session of TB Gym's program read before it starts (TRN-038, CX11a3): a session of the trainee's follow, a try's
    /// Day A, or a session of an offered start-here program they do not follow, with its guide, and whether a start would
    /// go through now. Null outside the house, for anyone but a self-directed trainee and for a session of neither kind.
    /// </summary>
    Task<HouseSessionView?> GetMyHouseSessionAsync(Guid sessionId, CancellationToken cancellationToken);
}

/// <summary>
/// A listing's terms (TRN-034). <c>Version</c> is the listing's as read; absent or 0 for a new listing. The six facts
/// after the rounding are trainee plan CX19a's, each optional: a one-line promise, minutes a session (10 to 180), the
/// level and place <see cref="StarterMatch"/> reads, Start here (one offered a place) and the order trainees read
/// (1 to 99). <c>About</c> is what trainees read about the program (trainee plan CX20a3, TRN-042: at most 600
/// characters, line breaks kept). A change sends every term again, so a fact left out is cleared.
/// </summary>
public sealed record OfferHouseProgramRequest(
    string? Suits,
    string? RunName = null,
    int? RunPosition = null,
    decimal? LoadIncrement = null,
    TrainingLoadRoundingMode? LoadRoundingMode = null,
    uint? Version = null,
    string? Promise = null,
    int? MinutesPerSession = null,
    HouseProgramLevel? Level = null,
    HouseProgramPlace? Place = null,
    bool StartsHere = false,
    int? ShelfOrder = null,
    string? About = null);

public sealed record WithdrawHouseProgramRequest(uint Version);

/// <summary>
/// A program the house offers its trainees, as its staff read it (TRN-034). <c>TemplateVersionId</c>, <c>Weeks</c>
/// and <c>LoadUnit</c> are the latest published version's, which a trainee's Start copies; <c>MixesUnits</c> says its
/// loaded sets mix kilograms and pounds, so it cannot be started. <c>NeedsMax</c> says that version works a weight out
/// from a max, which keeps a start-here program out of the trainees' slot (trainee plan CX19a); <c>StartsHere</c> is
/// the mark as stored. <c>TimesStarted</c> counts the programs trainees started from it, <c>TimesFollowed</c> the
/// follows of it as TB Gym's starter, ended ones included (TRN-038, trainee plan CX11a1).
/// Since the trainee plan's CX20a1 (SUB-022) it says how many days the shortest Pro option on sale leaves to start it:
/// <c>ShortestPassDays</c> that option's days, <c>StartDays</c> the days it can start on
/// (<see cref="HouseProgramRules.StartDays"/>), <c>StartsTight</c> whether those are few
/// (<see cref="HouseProgramRules.StartsTight"/>), and the option by its id, its plan's name and its own label. All null,
/// and <c>StartsTight</c> false, with no option on sale, for a listing marked Start here (followed with no plan) and
/// for a program never published. A withdrawn listing carries them, so a sheet offering it again can warn.
/// <c>About</c> is what trainees read about the program (trainee plan CX20a3, TRN-042), or none.
/// </summary>
public sealed record HouseProgramListingView(
    Guid ListingId,
    Guid TemplateId,
    string TemplateName,
    Guid? TemplateVersionId,
    int? Weeks,
    TrainingLoadUnit? LoadUnit,
    bool MixesUnits,
    bool NeedsMax,
    string Suits,
    string? Promise,
    int? MinutesPerSession,
    HouseProgramLevel? Level,
    HouseProgramPlace? Place,
    bool StartsHere,
    int? ShelfOrder,
    string? RunName,
    int? RunPosition,
    decimal LoadIncrement,
    TrainingLoadRoundingMode LoadRoundingMode,
    bool IsOffered,
    int TimesStarted,
    int TimesFollowed,
    uint Version,
    int? ShortestPassDays,
    int? StartDays,
    bool StartsTight,
    Guid? ShortestPassOfferId,
    string? ShortestPassPlanName,
    string? ShortestPassLabel,
    string? About);

/// <summary>Start: the version the trainee read, and a key bound to the trainee, the listing and that version.</summary>
public sealed record StartHouseProgramRequest(Guid TemplateVersionId, Guid IdempotencyKey);

/// <summary>
/// Stop (TRN-041, the trainee fix plan's CX20a3): the program's version as the trainee read it in <c>running</c>. It
/// carries no key: the program's state answers a retry.
/// </summary>
public sealed record StopHouseProgramRequest(uint Version);

/// <summary>A program the trainee stopped: its id, its name and the house's day it was stopped on.</summary>
public sealed record HouseProgramStoppedView(
    Guid ProgramId,
    string Name,
    DateOnly StoppedOn);

public sealed record HouseProgramStartedView(
    Guid ProgramId,
    Guid ListingId,
    string Name,
    DateOnly StartDate,
    DateOnly EndDateExclusive);

/// <summary>
/// Follow TB Gym's starter (TRN-038): the listing marked Start here, the version the trainee read, the house's day they
/// start on (today to six days on), and a key bound to the trainee, the listing, that version and that day.
/// </summary>
public sealed record FollowStarterRequest(
    Guid ListingId,
    Guid TemplateVersionId,
    DateOnly StartsOn,
    Guid IdempotencyKey);

/// <summary>Stop following the starter: the follow's version as read.</summary>
public sealed record StopStarterFollowRequest(uint Version);

/// <summary>
/// A follow of TB Gym's starter (TRN-038): the listing, the program and the version followed, kept for good, the
/// program's name as that version has it, the house's day it starts on, and its end once ended.
/// </summary>
public sealed record StarterFollowView(
    Guid FollowId,
    uint Version,
    Guid ListingId,
    Guid TemplateId,
    Guid TemplateVersionId,
    string ProgramName,
    DateOnly StartsOn,
    DateTimeOffset? EndedAtUtc,
    StarterFollowEndReason? EndReason);

/// <summary>
/// The starter as its trainee follows it (TRN-038, the trainee fix plan's CX11a3): facts, not the week's look. Which day each
/// session falls on, and what a paused week or a moved day shows and counts, are CX14a's <c>StarterWeek</c>. With
/// Training closed it carries the reason and nothing else; with no live follow its lists are empty. Follow, stop and every
/// change of a follow's days answer with it.
/// </summary>
/// <param name="Today">The house's day.</param>
/// <param name="Follow">The live follow; null with none.</param>
/// <param name="Sessions">The followed version's sessions, by week and then place in the week.</param>
/// <param name="NextSessionId">The first session not done; null once every one is.</param>
/// <param name="FinishedOn">The day the last session was done, once every one is.</param>
/// <param name="PausedWeeks">Each paused house week's first day, earliest first.</param>
public sealed record StarterView(
    bool IsAllowed,
    string AccessReason,
    DateOnly Today,
    StarterFollowView? Follow,
    IReadOnlyList<StarterSessionView> Sessions,
    Guid? NextSessionId,
    int DoneCount,
    int SessionCount,
    bool IsFinished,
    DateOnly? FinishedOn,
    IReadOnlyList<DateOnly> PausedWeeks);

/// <summary>A session of the followed version and what became of it in this follow (TRN-038, CX11a3).</summary>
/// <param name="DayOffset">The program's own day for it, counted from its week's first day.</param>
/// <param name="ExerciseCount">The exercises a start would take now: those in use in the house's library (LIB-004).</param>
/// <param name="State">Decided by a workout of this follow, as on Training (TRN-020); a discarded or removed one counts nothing.</param>
/// <param name="WorkoutExecutionId">The workout that runs it or did it; null while not started.</param>
/// <param name="DoneOn">The house day it was done (TRN-035).</param>
/// <param name="MovedTo">The day the trainee moved it to; null when not moved.</param>
public sealed record StarterSessionView(
    Guid SessionId,
    int WeekNumber,
    int Position,
    string Name,
    int DayOffset,
    int ExerciseCount,
    StarterSessionState State,
    Guid? WorkoutExecutionId,
    DateOnly? DoneOn,
    DateOnly? MovedTo);

/// <summary>The follow's first day moved: today to six days on, before a session of it is begun.</summary>
/// <param name="Version">The follow's version as read.</param>
public sealed record MoveStarterStartRequest(DateOnly StartsOn, uint Version);

/// <summary>A session of the follow moved to a day from today to six days on, outside a paused week.</summary>
/// <param name="Version">The follow's version as read.</param>
public sealed record MoveStarterSessionRequest(DateOnly MovedTo, uint Version);

/// <summary>A week paused or taken back, or a session put back.</summary>
/// <param name="Version">The follow's version as read.</param>
public sealed record StarterDayChangeRequest(uint Version);

/// <summary>
/// A session of TB Gym's program before it starts (TRN-038, the trainee fix plan's CX11a3; the coachless review's L29): its
/// moves with the library's demos and words, last time and its guide (<c>SessionGuide</c>), so the page can show the sets,
/// reps and rest and say why a start would be refused before a tap. Nothing is written. With Training closed it carries the
/// reason and no session.
/// </summary>
/// <param name="Kind">A session of the starter (followed or not) or a try's Day A.</param>
/// <param name="ListingId">The program's listing: the follow's, or the offered one's.</param>
/// <param name="Note">The session's own note.</param>
/// <param name="Workout">
/// This follow's workout of the session that runs or is finished, or the try's while it is in the record; null with none.
/// </param>
/// <param name="Tried">A try of the program is held, whatever became of it (the coachless plan's R15).</param>
/// <param name="Refusal">The code a start would answer now, in the start's order; null when it would go through.</param>
public sealed record HouseSessionView(
    bool IsAllowed,
    string AccessReason,
    CoachWorkoutKind? Kind,
    Guid? SessionId,
    Guid? ListingId,
    string? ProgramName,
    int? WeekNumber,
    string? Name,
    string? Note,
    string? GuideRule,
    int? GuideVersion,
    IReadOnlyList<HouseSessionExerciseView> Exercises,
    HouseSessionWorkoutView? Workout,
    bool Tried,
    bool CanStart,
    string? Refusal);

/// <summary>An exercise of a house session before it starts (TRN-038, CX11a3), in the session's order.</summary>
/// <param name="Name">The library's name for it now, else the program's.</param>
/// <param name="InUse">Still in use in the house's library (LIB-004); a start leaves one that is not out.</param>
/// <param name="MediaAssetIds">Its demos that open now (MED-017), as a workout of one's own reads them.</param>
/// <param name="Instructions">How to do it as the library reads now (TRN-012); null when it has none or is not in use.</param>
/// <param name="PreviousPerformance">Last time (TRN-029), before the house's today.</param>
/// <param name="Guide">What the session writes for it (<c>SessionGuide</c>).</param>
public sealed record HouseSessionExerciseView(
    Guid ExerciseId,
    string Name,
    bool InUse,
    IReadOnlyList<Guid> MediaAssetIds,
    string? Instructions,
    PreviousExercisePerformanceView? PreviousPerformance,
    SessionGuideExerciseView Guide);

/// <param name="StartedOn">The house day it was started, which is the day it is done (TRN-035).</param>
public sealed record HouseSessionWorkoutView(Guid WorkoutExecutionId, WorkoutExecutionStatus Status, DateOnly StartedOn);

/// <summary>
/// A program's page (TRN-043, the trainee fix plan's CX20a5; the coachless plan's 3.5): one read by listing for a current
/// self-directed trainee of the house. <c>Program</c> is the shelf's own item for the listing, built by the same code, and
/// <c>Pass</c>, <c>Running</c>, <c>Finished</c> and <c>StartDaysOfferId</c> are the shelf's (TRN-034), so nothing here can
/// differ from it. <c>WeekOne</c> is every session of week 1 of the latest published version, by place, each move as the
/// page before a session reads it; <c>LaterWeeks</c> is <c>HouseProgramLaterWeeks</c> 1.0's word on the weeks after it
/// (null for a program of one week); <c>TryDay</c> is Day A and the caller's try of it (null for a start-here program,
/// which is followed and never tried). With Training closed it carries the reason and nothing else (the lead's call L170).
/// </summary>
/// <param name="Today">The house's day.</param>
/// <param name="WeekStartsOn">The first day of the house's week.</param>
/// <param name="GuideRule">The guide each move carries (<c>SessionGuide</c>), as the page before a session sends it.</param>
public sealed record HouseProgramPageView(
    bool IsAllowed,
    string AccessReason,
    DateOnly? Today,
    DayOfWeek? WeekStartsOn,
    HouseProgramPassView? Pass,
    HouseProgramRunningView? Running,
    HouseProgramFinishedView? Finished,
    Guid? StartDaysOfferId,
    HouseProgramView? Program,
    IReadOnlyList<HouseProgramPageSessionView> WeekOne,
    HouseProgramLaterWeeksAnswer? LaterWeeks,
    string? GuideRule,
    int? GuideVersion,
    HouseProgramTryView? TryDay);

/// <summary>A session of week 1 on a program's page (TRN-043), its moves as the page before a session reads them.</summary>
/// <param name="Note">The session's own note.</param>
/// <param name="DayOffset">The program's own day for it, counted from its week's first day.</param>
public sealed record HouseProgramPageSessionView(
    Guid SessionId,
    string Name,
    string? Note,
    int DayOffset,
    IReadOnlyList<HouseSessionExerciseView> Exercises);

/// <summary>
/// Day A of a program and the caller's try of it (TRN-043, the lead's call L172): the facts alone. Whether a try can
/// start now stays the page before a session's answer and the start's own.
/// </summary>
/// <param name="SessionId">Week 1's first session, the one a try starts from.</param>
/// <param name="TriedOn">The house day the caller's earliest try of this program was started, whatever became of it.</param>
/// <param name="Workout">The try's workout while it is in progress or finished, as the page before a session sends it.</param>
public sealed record HouseProgramTryView(
    Guid SessionId,
    string Name,
    DateOnly? TriedOn,
    HouseSessionWorkoutView? Workout);

/// <summary>
/// The house's programs for a self-directed trainee (TRN-034). <c>Pass</c> is the Pro+ plan that grants today (none
/// on Free); <c>Running</c> the program of theirs that holds today or a later day, which a Start must wait for, and
/// never one whose every session is done (trainee plan CX20a1); <c>Finished</c> the first such finished program that
/// still holds its days (TRN-013). <c>Programs</c> come in the shelf's order (<see cref="HouseProgramRules.OrderShelf"/>,
/// trainee plan CX19a). <c>StartDaysOfferId</c> is the shortest Pro option on sale, which each program's
/// <c>StartDays</c> is counted against (SUB-022), or null when none is.
/// </summary>
public sealed record HouseProgramsView(
    DateOnly Today,
    HouseProgramPassView? Pass,
    HouseProgramRunningView? Running,
    IReadOnlyList<HouseProgramView> Programs,
    Guid? StartDaysOfferId,
    HouseProgramFinishedView? Finished);

/// <summary>
/// TB Gym's one offer from the trainee's log (TRN-047, the trainee fix plan's CX21a), as Today reads it when it opens:
/// <c>Rule</c> and <c>RuleVersion</c> are `TraineeOffers` 1.0, and <c>Offer</c> is null or the one offer that stands. With
/// Training closed to them <c>IsAllowed</c> is false and no offer is sent; on Max, and on no tier, no offer either. The read
/// writes nothing and logs nothing.
/// </summary>
public sealed record TraineeOffersView(
    bool IsAllowed,
    string AccessReason,
    DateOnly Today,
    string Rule,
    string RuleVersion,
    TraineeOfferView? Offer);

/// <summary>
/// One offer: its kind, the subject "Not interested" names (the Pro plan's enrollment, the program's listing, or the
/// exercise) and the one part its kind fills.
/// </summary>
public sealed record TraineeOfferView(
    TraineeOfferKind Kind,
    Guid SubjectId,
    TraineeProOnOfferView? ProOn,
    TraineeAfterStarterOfferView? AfterStarter,
    TraineeStallOfferView? Stall);

/// <param name="LastDay">The Pro plan's last day: its exclusive end less a day.</param>
public sealed record TraineeProOnOfferView(DateOnly LastDay);

/// <param name="StarterFinished">The followed starter is finished, so it may be run again (CX21b1 links it only then).</param>
/// <param name="ListingId">The program's listing, for its page.</param>
/// <param name="ProgramName">Its name as the shelf reads it (its latest published version's).</param>
/// <param name="DaysAWeek">The distinct days of its week 1 that hold a session.</param>
public sealed record TraineeAfterStarterOfferView(
    bool StarterFinished,
    Guid ListingId,
    string ProgramName,
    int Weeks,
    int DaysAWeek,
    HouseProgramLevel? Level);

/// <param name="ExerciseName">The lift under the library's name now.</param>
/// <param name="Repetitions">The set `LiftStall` named: its reps.</param>
/// <param name="Load">That set's load, in <paramref name="Unit"/>.</param>
/// <param name="Rule">`LiftStall`.</param>
public sealed record TraineeStallOfferView(
    Guid ExerciseId,
    string ExerciseName,
    int Repetitions,
    decimal Load,
    TrainingLoadUnit Unit,
    string Rule,
    string RuleVersion);

public sealed record HouseProgramPassView(
    Guid EnrollmentId,
    string Name,
    DateOnly StartDate,
    DateOnly EndDateExclusive);

/// <summary>
/// The trainee's program still running. Since the trainee plan's CX20a2 (TRN-040, the lead's calls L153 and L156):
/// <c>PlanEnded</c> when its own plan does not grant Training today (paused, cancelled or ended), <c>PlanCancelled</c>
/// when that plan was cancelled, so finishing its workout left open lets another program start (never under a paused plan
/// or for a coach's program), and <c>OpenWorkoutSessionId</c> the session of its workout in progress, the oldest of
/// several, whether its plan grants or not. Since CX20a3 (TRN-041, the lead's call L162): <c>ListingId</c> the list entry
/// it was started from (null for a program not started from the shelf, such as a coach's on Max), and <c>Version</c>
/// the program's own, which Stop sends.
/// </summary>
public sealed record HouseProgramRunningView(
    Guid ProgramId,
    string Name,
    DateOnly StartDate,
    DateOnly EndDateExclusive,
    bool PlanEnded = false,
    bool PlanCancelled = false,
    Guid? OpenWorkoutSessionId = null,
    Guid? ListingId = null,
    uint Version = 0);

/// <summary>A program of the trainee's whose every session is done and which still holds its days until its end.</summary>
public sealed record HouseProgramFinishedView(
    Guid ProgramId,
    string Name,
    DateOnly EndDateExclusive);

/// <summary>
/// The caller's newest run of a list entry that reached its end (TRN-034, TRN-051, the trainee fix plan's CX22a, the lead's
/// call L280): a start of the entry whose program is finished (TRN-030's sense) and holds a finished workout.
/// </summary>
/// <param name="LastWorkoutOn">The house day that run's last finished workout was done (TRN-035).</param>
public sealed record HouseProgramLastRunView(
    Guid ProgramId,
    DateOnly StartDate,
    DateOnly LastWorkoutOn);

/// <summary>
/// One program on the house's list. <c>Refusal</c> is the code Start would answer today (null when it can start),
/// <c>OpensOn</c> the day a block before it or a running program frees it, <c>LastStartDay</c> the last day it can
/// start inside the pass that grants today. <c>Maxes</c> lists each lift that works its weight out from a max, with
/// the max it would start from in the program's unit, or none yet. <c>Equipment</c> names each kind of equipment the
/// exercises it prescribes use, in any week, never a swap: each kind once, in the library's order, as the library says
/// now (trainee plan CX16a). <c>Promise</c>, <c>MinutesPerSession</c>, <c>Level</c> and <c>Place</c> are the staff's
/// facts, and <c>StartsHere</c> marks the program someone new starts with at its place, false while its latest
/// version works a weight out from a max (trainee plan CX19a). <c>StartDays</c> is how many days the shortest Pro option
/// on sale leaves to start it (SUB-022, trainee plan CX20a1), on Free, Pro and Max alike; null for a program marked
/// Start here and with no option on sale. <c>Description</c> is what the house wrote for trainees about it, the
/// listing's About (trainee plan CX20a3, TRN-042, the lead's call L160), never the template's description; null while
/// the house wrote none. <c>FirstWeekDays</c> are the house's dates week 1's sessions fall on if the program started
/// today, in the sessions' order; <c>FollowsOwnDays</c> whether those are the trainee's own chosen weekdays; and
/// <c>DaysNeeded</c> the sessions of the latest published version's busiest week, the same for every trainee
/// (<c>HouseProgramDays</c> 1.0, TRN-044, trainee plan CX20a6). A start-here program reads the starter's placement
/// (<c>StarterWeek</c>, TRN-039) from the day a follow would start. <c>LastRun</c> is the caller's newest run of the entry
/// that reached its end (TRN-051, trainee plan CX22a), null with none; <c>TimesStarted</c> counts every start.
/// <c>LaterWeeks</c> is the program page's own word on the weeks after the first (<c>HouseProgramLaterWeeks</c> 1.0,
/// TRN-043, trainee plan CX47a, the lead's call L316), read from the version the shelf already loads: null for one week.
/// </summary>
public sealed record HouseProgramView(
    Guid ListingId,
    Guid TemplateId,
    Guid TemplateVersionId,
    string Name,
    string? Description,
    string Suits,
    string? Promise,
    int? MinutesPerSession,
    HouseProgramLevel? Level,
    HouseProgramPlace? Place,
    bool StartsHere,
    string? RunName,
    int? RunPosition,
    int Weeks,
    TrainingLoadUnit LoadUnit,
    IReadOnlyList<HouseProgramSampleSessionView> SampleWeek,
    IReadOnlyList<HouseProgramMaxView> Maxes,
    IReadOnlyList<HouseProgramEquipment> Equipment,
    bool CanStart,
    string? Refusal,
    DateOnly? OpensOn,
    DateOnly? LastStartDay,
    int TimesStarted,
    int? StartDays,
    IReadOnlyList<DateOnly> FirstWeekDays,
    bool FollowsOwnDays,
    int DaysNeeded,
    HouseProgramLastRunView? LastRun = null,
    HouseProgramLaterWeeksAnswer? LaterWeeks = null);

/// <summary>
/// A kind of equipment a house program needs (TRN-034, trainee plan CX16a). Training references no other module, so
/// these are the exercise library's ten kinds under the same names and numbers, the numbers giving the library's
/// order; Infrastructure maps the library's kind to this one by name.
/// </summary>
public enum HouseProgramEquipment
{
    None = 1,
    Barbell = 2,
    Dumbbell = 3,
    Kettlebell = 4,
    Machine = 5,
    Cable = 6,
    Band = 7,
    Bodyweight = 8,
    SpecialtyBar = 9,
    Other = 10,
}

/// <summary>A session of week 1: <c>SessionId</c> is the program's session, so a screen can open Day A (CX11a1).</summary>
public sealed record HouseProgramSampleSessionView(
    Guid SessionId,
    string Name,
    int DayOffset,
    IReadOnlyList<HouseProgramSampleExerciseView> Exercises);

public sealed record HouseProgramSampleExerciseView(
    Guid ExerciseId,
    string Name,
    bool IsMainLift,
    int Sets,
    int? RepetitionsMinimum,
    int? RepetitionsMaximum);

/// <summary>A lift that works its weight out from a max, with the max a Start would pick for it.</summary>
/// <param name="LastRunValue">
/// The max the entry's last run (<see cref="HouseProgramView.LastRun"/>) used for the lift at its end, its working max in use,
/// in the program's unit (TRN-051, trainee plan CX22a); null with no run, for a lift it did not read and in another unit.
/// </param>
public sealed record HouseProgramMaxView(
    Guid ExerciseId,
    string ExerciseName,
    TrainingLoadUnit Unit,
    decimal? Value,
    HouseProgramMaxSource? From,
    DateOnly? On,
    decimal? LastRunValue = null);

public sealed record ProgramTemplatePage(
    int Total,
    int Skip,
    int Take,
    IReadOnlyList<ProgramTemplateSummary> Items);

/// <param name="Draft">The caller's own unpublished changes to this program, if any (TRN-024).</param>
public sealed record ProgramTemplateSummary(
    Guid Id,
    string Name,
    int CurrentVersionNumber,
    bool IsArchived,
    uint Version,
    IReadOnlyList<ProgramTemplateVersionSummary> Versions,
    ProgramDraftSummary? Draft = null);

public sealed record ProgramTemplateVersionSummary(
    Guid Id,
    int VersionNumber,
    string Name,
    bool IsPublished,
    int WeekCount,
    DateTimeOffset CreatedAtUtc);

public sealed record ProgramTemplateVersionView(
    Guid Id,
    Guid TemplateId,
    int VersionNumber,
    string Name,
    string? Description,
    bool IsPublished,
    IReadOnlyList<TrainingWeekView> Weeks);

/// <summary>
/// A version's content as publishing a draft, and the demo workspace generator, hand it to the checks
/// every version passes (TRN-005). No route accepts it since the direct template writes went (audit INV-12).
/// </summary>
public sealed record SaveProgramTemplateRequest(
    string Name,
    string? Description,
    bool Publish,
    IReadOnlyList<TrainingWeekRequest> Weeks);

public sealed record TrainingWeekRequest(
    string? Label,
    bool IsPublished,
    IReadOnlyList<TrainingSessionRequest> Sessions);

public sealed record TrainingSessionRequest(
    string Name,
    int DayOffset,
    string? CoachNotes,
    IReadOnlyList<ExercisePrescriptionRequest> Exercises);

public sealed record ExercisePrescriptionRequest(
    Guid ExerciseId,
    int Position,
    bool IsMainLift,
    PrescriptionModificationPolicy ModificationPolicy,
    string? CoachNotes,
    IReadOnlyList<Guid> ApprovedAlternativeExerciseIds,
    IReadOnlyList<SetPrescriptionRequest> Sets);

/// <param name="LoadStep">
/// A last time + step set's step, in the set's unit (N6a); ignored on any other set. Not the week copies'
/// weight a week, <see cref="ProgressionPreviewRequest.LoadStep"/>.
/// </param>
public sealed record SetPrescriptionRequest(
    int Position,
    TrainingSetType SetType,
    int? RepetitionsMinimum,
    int? RepetitionsMaximum,
    TrainingLoadStrategy LoadStrategy,
    decimal? DirectLoad,
    TrainingLoadUnit? LoadUnit,
    decimal? PercentageWorkingMax,
    decimal? LoadStep,
    decimal? TargetRpe,
    decimal? TargetRir,
    ExertionDisplayPreference ExertionDisplayPreference,
    int? RestSeconds,
    string? Tempo,
    string? CoachNotes,
    decimal? ManualLoadOverride = null);

/// <summary>
/// The builder's program as it stands mid-edit (TRN-024): the shape of a save, whose values are
/// checked only when it is published.
/// </summary>
public sealed record ProgramDraftContent(
    string Name,
    string? Description,
    IReadOnlyList<TrainingWeekRequest> Weeks);

/// <param name="TemplateId">The program it changes; null for a new program.</param>
/// <param name="SourceVersionId">The version the builder opened; null for a new program.</param>
/// <param name="TemplateVersionNumber">The program's newest version number when the builder read it.</param>
public sealed record CreateProgramDraftRequest(
    Guid? TemplateId,
    Guid? SourceVersionId,
    int? TemplateVersionNumber,
    ProgramDraftContent Content);

public sealed record SaveProgramDraftRequest(ProgramDraftContent Content, uint Version);

public sealed record DiscardProgramDraftRequest(uint Version);

/// <param name="ReplaceNewer">
/// Publish even though someone published a version after this draft began; theirs stays in the
/// program's versions.
/// </param>
public sealed record PublishProgramDraftRequest(uint Version, bool ReplaceNewer);

public sealed record ProgramDraftSummary(
    Guid Id,
    Guid? TemplateId,
    string Name,
    int WeekCount,
    DateTimeOffset UpdatedAtUtc);

/// <param name="Exercises">Every exercise the content names, archived ones included, for its names.</param>
public sealed record ProgramDraftView(
    Guid Id,
    Guid? TemplateId,
    Guid? SourceVersionId,
    int StartedAtVersionNumber,
    DateTimeOffset UpdatedAtUtc,
    uint Version,
    ProgramDraftContent Content,
    IReadOnlyList<ProgramDraftExerciseView> Exercises);

public sealed record ProgramDraftExerciseView(Guid Id, string Name, bool IsArchived);

/// <summary>What a draft save answers: small, since the builder already holds the content.</summary>
public sealed record ProgramDraftSaveView(Guid Id, DateTimeOffset UpdatedAtUtc, uint Version);

public static class ProgramDraftConflictCodes
{
    /// <summary>The caller already has a draft of this program, made in another tab or device.</summary>
    public const string AlreadyExists = "program_draft_exists";

    public const string LimitReached = "program_draft_limit";

    /// <summary>The draft was changed or removed in another tab or device since this one read it.</summary>
    public const string Stale = "program_draft_stale";

    /// <summary>Someone published a version of the program after this draft began.</summary>
    public const string NewerVersionPublished = "newer_version_published";
}

public sealed record SavedSessionView(
    Guid Id,
    string Name,
    Guid SourceTemplateVersionId,
    Guid SourceTemplateSessionId,
    TrainingSessionView Session);

public sealed record SaveSessionTemplateRequest(
    string Name,
    Guid SourceTemplateVersionId,
    Guid SourceTemplateSessionId);

/// <param name="Name">The program's name for this client; the template's own name when left out (TRN-002).</param>
/// <param name="RevealAllWeeks">
/// "The client sees it: Now": every shared week is read now, before the program's first day once a paid plan
/// covers its dates (TRN-023). Left out, weeks open from their first day.
/// </param>
/// <param name="AskSetEffort">
/// "Ask how hard each set felt" (TRN-023, review plan F7): the effort boxes sit on every set of the program's workouts.
/// Left out, they stay under More options.
/// </param>
public sealed record AssignMesocycleRequest(
    Guid EnrollmentId,
    Guid TemplateVersionId,
    DateOnly StartDate,
    MesocycleKind Kind,
    TrainingLoadUnit LoadUnit,
    decimal LoadIncrement,
    TrainingLoadRoundingMode LoadRoundingMode,
    IReadOnlyList<WorkingMaxSelectionRequest> WorkingMaxes,
    Guid IdempotencyKey,
    string? Name = null,
    bool RevealAllWeeks = false,
    bool AskSetEffort = false);

/// <summary>
/// The training max for one exercise: a number the coach typed or picked from the client's saved maxes
/// (<paramref name="Value"/>), or the weight of week 1's working set, from which the server works the max out on
/// the RTS chart (<paramref name="WeekOneWeight"/>, STR-011). Exactly one of the two is given. A
/// <paramref name="Value"/> may name the latest program's max it carries over (<paramref name="CarriedFromMaxId"/>,
/// STR-014), and must then equal it.
/// </summary>
public sealed record WorkingMaxSelectionRequest(
    Guid ExerciseId,
    Guid? StrengthMaxRecordId,
    decimal? Value,
    TrainingLoadUnit Unit,
    decimal? WeekOneWeight = null,
    Guid? CarriedFromMaxId = null);

/// <param name="AskSetEffort">"Ask how hard each set felt" (TRN-023, review plan F7), beside "The client sees it".</param>
public sealed record MesocycleSummary(
    Guid Id,
    Guid EnrollmentId,
    string Name,
    DateOnly StartDate,
    DateOnly EndDateExclusive,
    MesocycleKind Kind,
    MesocycleStatus Status,
    bool RevealAllWeeks,
    uint Version,
    bool AskSetEffort = false);

public sealed record TrainingMesocycleView(
    Guid Id,
    Guid ClientProfileId,
    Guid EnrollmentId,
    Guid SourceTemplateId,
    Guid SourceTemplateVersionId,
    string Name,
    DateOnly StartDate,
    DateOnly EndDateExclusive,
    string TimeZoneId,
    MesocycleKind Kind,
    MesocycleStatus Status,
    bool RevealAllWeeks,
    TrainingLoadUnit LoadUnit,
    decimal LoadIncrement,
    TrainingLoadRoundingMode LoadRoundingMode,
    IReadOnlyList<WorkingMaxSnapshotView> WorkingMaxes,
    IReadOnlyList<TrainingWeekView> Weeks,
    IReadOnlyList<MesocycleLifecycleEventView> Lifecycle,
    uint Version,
    IReadOnlyList<LiftStandingView>? LiftStandings = null,
    bool AskSetEffort = false);

/// <summary>
/// Where one writing of a lift with "Last time + step" sets stands for its coming session (<c>LastTimeStep</c> v1,
/// STR-019, notes plan N6b): the coach's reads alone carry it, and only while the read is open (TRN-023).
/// <c>SessionId</c> is the lift's coming session, the earliest one not started and not before today in an open
/// block that writes it with a step; <c>Occurrence</c> says which writing of the lift there it is (the first by
/// position is 1); <c>ExertionDisplay</c> is how the coach wrote the set's effort, RPE or RIR.
/// </summary>
public sealed record LiftStandingView(
    string RuleKey,
    int RuleVersion,
    Guid MesocycleId,
    Guid SessionId,
    string SessionName,
    DateOnly SessionDate,
    Guid ExercisePrescriptionId,
    Guid ExerciseId,
    string ExerciseName,
    int Occurrence,
    ExertionDisplayPreference ExertionDisplay,
    LiftStanding Standing);

public sealed record MesocycleLifecycleEventView(
    Guid Id,
    MesocycleLifecycleEventType EventType,
    MesocycleStatus? FromStatus,
    MesocycleStatus ToStatus,
    string Reason,
    DateTimeOffset OccurredAtUtc,
    Guid? ActorUserId);

public sealed record WorkingMaxSnapshotView(
    Guid Id,
    Guid ExerciseId,
    string ExerciseName,
    Guid? SourceMaxRecordId,
    decimal Value,
    TrainingLoadUnit Unit,
    int EffectiveFromWeek,
    Guid? SupersedesSnapshotId,
    string Reason,
    TrainingMaxSource Source);

/// <summary>Where a training max came from; the Strength module's source, in this module's words.</summary>
public enum TrainingMaxSource
{
    Typed = 1,
    SavedMax = 2,
    WeekOneWeight = 3,
    LoggedSet = 4,
    PreviousProgram = 5,
}

/// <summary>
/// The set, weight and method a max was worked out from: week 1's prescribed set, or a set the client logged
/// (<paramref name="LoggedSet"/> then says which and when).
/// </summary>
public sealed record TrainingMaxBasisView(
    decimal Load,
    int Repetitions,
    decimal Rpe,
    string MethodKey,
    string MethodVersion,
    TrainingMaxLoggedSetView? LoggedSet);

/// <summary>Where a logged set behind a max sits: its program week, the day the workout was finished and the session.</summary>
public sealed record TrainingMaxLoggedSetView(
    Guid SetPerformanceId,
    int WeekNumber,
    DateOnly PerformedOn,
    string SessionName);

/// <summary>One training max as it was set: its value, source, the week it applies from and why.</summary>
public sealed record TrainingMaxEntryView(
    Guid Id,
    decimal Value,
    TrainingLoadUnit Unit,
    TrainingMaxSource Source,
    TrainingMaxBasisView? Basis,
    int EffectiveFromWeek,
    DateOnly SetOn,
    string Reason);

/// <summary>The set of week 1 that "from week 1's weight" would read for a lift, and the weight it has now.</summary>
public sealed record TrainingMaxWeekOneSetView(int Repetitions, decimal Rpe, decimal? Load);

/// <summary>One lift's training max in use, the week 1 set it could be worked out from, and its earlier values.</summary>
public sealed record TrainingMaxView(
    Guid ExerciseId,
    string ExerciseName,
    TrainingMaxEntryView Current,
    TrainingMaxWeekOneSetView? WeekOneSet,
    IReadOnlyList<TrainingMaxEntryView> Earlier);

/// <summary>
/// The client's latest program (not cancelled) and the max each of its lifts uses now, so a new program can start
/// where it ended (STR-014). Empty, with no program, when the client has none. Values stay in that program's unit;
/// a new program in the other unit starts without them.
/// </summary>
public sealed record PreviousProgramMaxesView(
    Guid? MesocycleId,
    string? ProgramName,
    DateOnly? LastDay,
    TrainingLoadUnit? LoadUnit,
    IReadOnlyList<PreviousProgramMaxView> Maxes);

/// <param name="MaxId">The max in use, which an assignment names to carry it over.</param>
/// <param name="SetOn">The workspace day that max was set.</param>
public sealed record PreviousProgramMaxView(
    Guid ExerciseId,
    string ExerciseName,
    Guid MaxId,
    decimal Value,
    TrainingLoadUnit Unit,
    DateOnly SetOn);

/// <param name="LoadIncrement">The program's rounding step (STR-008), the step its calculated weights are rounded to.</param>
/// <param name="IsClosed">True once the program is finished or cancelled; its maxes are then history.</param>
public sealed record TrainingMaxesView(
    Guid MesocycleId,
    uint Version,
    TrainingLoadUnit LoadUnit,
    decimal LoadIncrement,
    bool IsClosed,
    IReadOnlyList<TrainingMaxView> Maxes);

/// <summary>
/// One lift's new max: a typed number, or the weight of week 1's set to work it out from (STR-011). Exactly one
/// of the two is given.
/// </summary>
public sealed record TrainingMaxChangeRequest(Guid ExerciseId, decimal? Value, decimal? WeekOneWeight);

public sealed record PreviewTrainingMaxesRequest(
    uint MesocycleVersion,
    IReadOnlyList<TrainingMaxChangeRequest> Changes);

/// <param name="Reason">Why, in the coach's words; recorded with the new maxes. Optional.</param>
public sealed record ApplyTrainingMaxesRequest(
    uint MesocycleVersion,
    IReadOnlyList<TrainingMaxChangeRequest> Changes,
    string? Reason,
    string PreviewHash,
    Guid IdempotencyKey);

public sealed record RenameMesocycleRequest(string Name, uint Version);

public sealed record TrainingMaxLiftChangeView(
    Guid ExerciseId,
    string ExerciseName,
    decimal PreviousValue,
    decimal NewValue,
    TrainingLoadUnit Unit,
    TrainingMaxSource Source,
    TrainingMaxBasisView? Basis,
    string Explanation);

public sealed record TrainingMaxSetChangeView(
    Guid SetId,
    int WeekNumber,
    DateOnly ScheduledDate,
    Guid SessionId,
    string SessionName,
    Guid ExerciseId,
    string ExerciseName,
    int SetPosition,
    int? Repetitions,
    decimal? TargetRpe,
    decimal? PercentageWorkingMax,
    decimal? PreviousLoad,
    decimal NewLoad,
    string Explanation);

/// <summary>
/// What updating a program's training maxes would do. <paramref name="Sets"/> lists the sets whose weight
/// changes, in the order they come up; sets only re-pointed to the new max with the same weight are counted,
/// and sessions that are started or in the past are left as they were (TRN-004).
/// </summary>
public sealed record TrainingMaxesPreviewView(
    string PreviewHash,
    TrainingLoadUnit LoadUnit,
    int EffectiveFromWeek,
    IReadOnlyList<TrainingMaxLiftChangeView> Lifts,
    IReadOnlyList<TrainingMaxSetChangeView> Sets,
    int ChangedSetCount,
    int UnchangedSetCount,
    int SessionCount,
    int KeptSessionCount);

public sealed record TrainingWeekView(
    Guid Id,
    int WeekNumber,
    string? Label,
    DateOnly? StartsOn,
    bool IsPublished,
    bool? IsVisible,
    DateOnly? UnlockDate,
    IReadOnlyList<TrainingSessionView> Sessions);

public sealed record TrainingSessionView(
    Guid Id,
    int Position,
    int DayOffset,
    DateOnly? ScheduledDate,
    string Name,
    string? CoachNotes,
    bool HasStarted,
    bool IsCompleted,
    Guid? WorkoutExecutionId,
    IReadOnlyList<ExercisePrescriptionView> Exercises);

/// <param name="MediaAssetIds">
/// The exercise's demo media as the client was given it (MED-002), in display order; empty for a program
/// template, whose media is the library's.
/// </param>
public sealed record ExercisePrescriptionView(
    Guid Id,
    Guid ExerciseId,
    string ExerciseName,
    int Position,
    bool IsMainLift,
    PrescriptionModificationPolicy ModificationPolicy,
    string? CoachNotes,
    IReadOnlyList<Guid> ApprovedAlternativeExerciseIds,
    IReadOnlyList<SetPrescriptionView> Sets,
    IReadOnlyList<Guid> MediaAssetIds);

/// <param name="LoadStep">A last time + step set's step, in the set's unit (N6a); null on every other set.</param>
public sealed record SetPrescriptionView(
    Guid Id,
    int Position,
    TrainingSetType SetType,
    int? RepetitionsMinimum,
    int? RepetitionsMaximum,
    TrainingLoadStrategy LoadStrategy,
    decimal? DirectLoad,
    TrainingLoadUnit? LoadUnit,
    decimal? PercentageWorkingMax,
    decimal? LoadStep,
    decimal? TargetRpe,
    decimal? TargetRir,
    ExertionDisplayPreference ExertionDisplayPreference,
    int? RestSeconds,
    string? Tempo,
    string? CoachNotes,
    Guid? WorkingMaxSnapshotId,
    decimal? UnroundedRecommendedLoad,
    decimal? PrescribedLoad,
    string? CalculationStrategyKey,
    string? CalculationStrategyVersion,
    string? CalculationExplanation,
    bool IsManualLoadOverride);

public sealed record UpdateMesocycleVisibilityRequest(bool RevealAllWeeks, uint Version);

/// <summary>"Ask how hard each set felt" for one program (TRN-023, review plan F7), changed as its visibility is.</summary>
public sealed record UpdateMesocycleSetEffortRequest(bool AskSetEffort, uint Version);

/// <summary><c>Version</c> is the one the coach's program read gave: 0 until a coach has first chosen.</summary>
public sealed record SetFinishedProgramsVisibilityRequest(bool CanSeeFinishedPrograms, uint Version);

/// <summary>"Can see finished programs" for one client (TRN-031), and the version a change sends back.</summary>
public sealed record FinishedProgramsVisibilityView(bool CanSeeFinishedPrograms, uint Version);

public sealed record SetWeekPublishedRequest(bool IsPublished, uint Version);

public sealed record RescheduleMesocycleRequest(DateOnly StartDate, uint Version);

public sealed record CancelMesocycleRequest(string Reason, uint Version);

public sealed record CompleteMesocycleRequest(uint Version);

public sealed record ReplaceTrainingSessionRequest(TrainingSessionRequest Session, uint Version);

/// <param name="SourceWeek">The week as the builder holds it, values as typed.</param>
/// <param name="Copies">1 to 12 copies, each moved a further step from the source.</param>
/// <param name="WeeksInProgram">How many weeks the program has now, so the 52-week limit is checked.</param>
public sealed record PreviewWeekProgressionRequest(
    TrainingWeekRequest SourceWeek,
    int Copies,
    WeekProgressionSteps Steps,
    int WeeksInProgram);

public sealed record WeekProgressionPreviewView(
    string TransformKey,
    string TransformVersion,
    IReadOnlyList<TrainingWeekRequest> Weeks);

/// <summary>
/// Build next block (STR-006, TRN-025): <paramref name="Iterations"/> copies of each chosen week, each a
/// further step from its source. The four steps are WeekStep v1's; <paramref name="RpeIncrement"/> is the
/// RPE step, kept under its first name, and the others may be left out (no change).
/// </summary>
public sealed record ProgressionPreviewRequest(
    IReadOnlyList<Guid> SourceWeekIds,
    int Iterations,
    decimal RpeIncrement,
    uint MesocycleVersion,
    int RepetitionsStep = 0,
    decimal PercentageStep = 0m,
    decimal LoadStep = 0m)
{
    public WeekProgressionSteps ToSteps() => new(RpeIncrement, RepetitionsStep, PercentageStep, LoadStep);
}

public sealed record ApplyProgressionRequest(
    IReadOnlyList<Guid> SourceWeekIds,
    int Iterations,
    decimal RpeIncrement,
    string PreviewHash,
    uint MesocycleVersion,
    int RepetitionsStep = 0,
    decimal PercentageStep = 0m,
    decimal LoadStep = 0m)
{
    public WeekProgressionSteps ToSteps() => new(RpeIncrement, RepetitionsStep, PercentageStep, LoadStep);
}

/// <param name="OverlapMessage">
/// Set when the new weeks would run into another of the client's programs (TRN-011): it names that program and
/// how many new weeks fit before it. Apply refuses such weeks, as it refuses weeks outside the coverage.
/// </param>
public sealed record ProgressionPreviewView(
    string PreviewHash,
    string TransformKey,
    string TransformVersion,
    int ResultingWeekCount,
    DateOnly ResultingEndDateExclusive,
    bool IsInsideTrainingCoverage,
    string? CoverageMessage,
    string? OverlapMessage,
    IReadOnlyList<TrainingWeekView> GeneratedWeeks);

/// <summary>
/// One session as the grid sends it when a client's weeks are edited (TRN-028). Only sessions that are still
/// open are sent; the others are never touched.
/// </summary>
/// <param name="SessionId">The stored session this one is; null for a session added in the grid.</param>
public sealed record ProgramEditSessionRequest(Guid? SessionId, TrainingSessionRequest Session);

/// <param name="WeekId">The stored week this one is; null for a week added in the grid.</param>
public sealed record ProgramEditWeekRequest(
    Guid? WeekId,
    string? Label,
    bool IsPublished,
    IReadOnlyList<ProgramEditSessionRequest> Sessions);

/// <summary>The program's weeks as the coach wants them, with the version they were read at.</summary>
public sealed record PreviewProgramEditRequest(uint MesocycleVersion, IReadOnlyList<ProgramEditWeekRequest> Weeks);

public sealed record ApplyProgramEditRequest(
    uint MesocycleVersion,
    IReadOnlyList<ProgramEditWeekRequest> Weeks,
    string PreviewHash);

/// <param name="WeekNumber">Where the session lands (where it was, for a removed one).</param>
/// <param name="PreviousWeekNumber">Where an edited or moved session was, when its date changes.</param>
/// <param name="WeekIsShared">Whether the client sees that week; an unshared week reaches nobody.</param>
/// <param name="After">The session as it will be, weights worked out; null for a removed or moved-only session.</param>
public sealed record ProgramEditSessionChangeView(
    ProgramEditChangeKind Kind,
    Guid? SessionId,
    int WeekNumber,
    DateOnly Date,
    int? PreviousWeekNumber,
    DateOnly? PreviousDate,
    string Name,
    bool WeekIsShared,
    TrainingSessionView? After);

public sealed record ProgramEditWeekChangeView(
    ProgramEditChangeKind Kind,
    int WeekNumber,
    int? PreviousWeekNumber,
    string? Label,
    bool IsShared);

/// <summary>
/// What an edit would do (TRN-028). <paramref name="Problems"/> are reasons it cannot be applied, in plain
/// words: the result leaving the plan, or colliding with another program of the client.
/// </summary>
public sealed record ProgramEditPreviewView(
    string PreviewHash,
    string RuleKey,
    string RuleVersion,
    DateOnly Today,
    int FrozenWeekCount,
    int ResultingWeekCount,
    DateOnly CurrentEndDateExclusive,
    DateOnly ResultingEndDateExclusive,
    bool IsInsideTrainingCoverage,
    IReadOnlyList<string> Problems,
    int WeeksAdded,
    int WeeksMoved,
    int WeeksRemoved,
    int SessionsAdded,
    int SessionsEdited,
    int SessionsMoved,
    int SessionsRemoved,
    IReadOnlyList<ProgramEditWeekChangeView> WeekChanges,
    IReadOnlyList<ProgramEditSessionChangeView> SessionChanges);

/// <param name="OwnWorkout">
/// The client's unfinished workout of their own (TRN-033), whichever day it was started, so Today can offer to carry
/// on with it; null when there is none or training is closed. <c>Workouts</c> stays the program's sessions of the day.
/// </param>
/// <param name="Starter">
/// TB Gym's starter as its follower's day holds it (TRN-039, the trainee fix plan's CX14a), for a trainee of the house who
/// follows it and whom no program block covers today (a running program comes first); null for anyone else, and from the
/// day after its last session was finished.
/// </param>
/// <param name="Week">
/// This house week's workouts as the plate reads them (CX14a), for every trainee of the house (Free, Pro and Max); null
/// for anyone else.
/// </param>
public sealed record ClientTrainingDayResult(
    bool IsAllowed,
    string AccessReason,
    DateOnly LocalDate,
    IReadOnlyList<ClientWorkoutView> Workouts,
    OwnWorkoutView? OwnWorkout = null,
    ClientStarterDayView? Starter = null,
    ClientDayWeekView? Week = null);

/// <summary>A trainee's house week on the day read (TRN-035, CX14a): what the plate needs without the week read.</summary>
/// <param name="TrainedToday">Workouts finished that were done today (`WorkoutDay` v1), a program's and one's own.</param>
/// <param name="TrainedBeforeToday">One was finished that was done on an earlier day of this house week.</param>
/// <param name="WeekDoneOn">The day the week's standing was reached (<see cref="ClientWeekStandingView.DoneOn"/>); null until then.</param>
public sealed record ClientDayWeekView(int TrainedToday, bool TrainedBeforeToday, DateOnly? WeekDoneOn);

/// <summary>
/// The followed starter on the follower's day (TRN-039, `StarterWeek` 2.0, CX14a): the facts Today and the plate read.
/// Nothing in it counts a miss.
/// </summary>
/// <param name="ProgramName">The followed version's name.</param>
/// <param name="FollowId">The follow, which CX11a3's writes name.</param>
/// <param name="Version">The follow's version, which CX11a3's writes send.</param>
/// <param name="WeekOf">This house week's first day, which a pause names.</param>
/// <param name="ProgramWeek">The program week this house week holds.</param>
/// <param name="WeekCount">The program's weeks.</param>
/// <param name="WeekSessionCount">The sessions of that program week.</param>
/// <param name="WeekDoneCount">Those finished, whenever they were.</param>
/// <param name="DoneCount">The starter's sessions finished of all.</param>
/// <param name="StartsOn">The follow's start day.</param>
/// <param name="Paused">This house week is paused.</param>
/// <param name="NewWeek">Today is the house week's first day and the week places a session after today.</param>
/// <param name="MinutesPerSession">The listing's minutes a session; null when not typed (TRN-034).</param>
/// <param name="Due">The session placed today, else the earliest placed earlier this week and not finished (still here).</param>
/// <param name="DoneToday">A session finished today.</param>
/// <param name="WeekDoneToday">That session finished its program week.</param>
/// <param name="Next">The first session placed after today, at most eight weeks on.</param>
/// <param name="FirstDoneOn">The day its first session ever was finished.</param>
/// <param name="Finished">Every session is finished (today: the day after, the starter is gone from the day).</param>
public sealed record ClientStarterDayView(
    string ProgramName,
    Guid FollowId,
    uint Version,
    DateOnly WeekOf,
    string Rule,
    string RuleVersion,
    int ProgramWeek,
    int WeekCount,
    int WeekSessionCount,
    int WeekDoneCount,
    int DoneCount,
    int SessionCount,
    DateOnly StartsOn,
    bool Paused,
    bool NewWeek,
    int? MinutesPerSession,
    ClientStarterDueView? Due,
    ClientStarterSessionView? DoneToday,
    bool WeekDoneToday,
    ClientStarterSessionView? Next,
    DateOnly? FirstDoneOn,
    bool Finished);

/// <summary>A session of the followed starter on a day (CX14a).</summary>
/// <param name="Letter">A, B, … by its place in its program week.</param>
/// <param name="Name">The session's name, as the page before a session names it ("Day A").</param>
/// <param name="WeekNumber">Its program week, so a screen can say "Day A of week 2".</param>
/// <param name="Day">The day it is placed on; the day it was done once done.</param>
/// <param name="ExerciseCount">The exercises a start would take now: those in use in the house's library (LIB-004).</param>
public sealed record ClientStarterSessionView(
    Guid SessionId,
    string Letter,
    string Name,
    int WeekNumber,
    DateOnly Day,
    int ExerciseCount);

/// <summary>The starter's session due (CX14a), with what a start would take.</summary>
/// <param name="StillHere">Placed on an earlier day of this week and not finished: due until the week ends (L83).</param>
/// <param name="Exercises">The moves a start would take, in order.</param>
/// <param name="MoveTo">
/// While it is still here, the first day after today, within the next six days, outside a paused week, with no other
/// session, this week or the next: the day "Move it to" names and CX11a3's move sends; null when there is none.
/// </param>
public sealed record ClientStarterDueView(
    Guid SessionId,
    string Letter,
    string Name,
    int WeekNumber,
    DateOnly Day,
    int ExerciseCount,
    bool StillHere,
    IReadOnlyList<ClientStarterExerciseView> Exercises,
    DateOnly? MoveTo);

/// <summary>A move of the session due: the library's name, its guide (`SessionGuide`) and last time (TRN-029).</summary>
/// <param name="LastTime">The trainee's own last sets of it before today, in the unit they were logged in; null the first time.</param>
public sealed record ClientStarterExerciseView(
    Guid ExerciseId,
    string Name,
    SessionGuideExerciseView Guide,
    PreviousExercisePerformanceView? LastTime);

/// <param name="Standing">
/// How a trainee of the house stands against their own target this house week, for the bar (CX14a, PRG-009); null for
/// anyone else.
/// </param>
public sealed record ClientTrainingWeekView(
    bool IsAllowed,
    string AccessReason,
    DateOnly LocalDate,
    DateOnly WeekStart,
    IReadOnlyList<ClientTrainingWeekDayView> Days,
    ClientWeekStandingView? Standing = null);

/// <summary>Whose week the bar counts (CX14a): a program running today comes first, then the starter, else the logger's own.</summary>
public enum WeekStandingKind
{
    /// <summary>TB Gym's starter, the program week this house week holds (`StarterWeek`).</summary>
    Starter = 1,

    /// <summary>A program running today, or one done before its last day: this house week's sessions the trainee can see.</summary>
    Program = 2,

    /// <summary>Neither: the days of the week with a finished workout against their days a week.</summary>
    Logger = 3,
}

/// <summary>
/// A trainee's house week against a target of their own (CX14a, PRG-009, R11): never a score, a percentage or a streak,
/// and nothing in it counts a miss.
/// </summary>
/// <param name="Target">
/// The starter's program week's sessions, a program's sessions this week, or a logger's days a week (null with "not sure
/// yet" or none).
/// </param>
/// <param name="Done">Those finished (whenever they were), or a logger's days of this week with a finished workout.</param>
/// <param name="DoneOn">The day the week's last needed workout was finished, once done reaches the target; never with no target, or in a week that places nothing.</param>
/// <param name="Paused">The starter's week is paused.</param>
/// <param name="ProgramName">The starter's or the program's name; null for a logger.</param>
/// <param name="Week">The program week; null for a logger.</param>
/// <param name="Weeks">The program's weeks; null for a logger.</param>
/// <param name="Pairs">One per planned session, in order; none for a logger.</param>
/// <param name="Rule">`StarterWeek`'s key for a starter, which placed the pairs; null otherwise.</param>
public sealed record ClientWeekStandingView(
    WeekStandingKind Kind,
    int? Target,
    int Done,
    DateOnly? DoneOn,
    bool Paused,
    string? ProgramName,
    int? Week,
    int? Weeks,
    IReadOnlyList<ClientWeekPairView> Pairs,
    string? Rule = null,
    string? RuleVersion = null);

/// <summary>A planned session on the bar (CX14a).</summary>
/// <param name="Letter">A, B, … by its order in the week.</param>
/// <param name="Day">Its day this week (after moves; the day it was done once done); null when done in an earlier week or not placed this week.</param>
/// <param name="Moved">The trainee moved it to that day.</param>
public sealed record ClientWeekPairView(string Letter, DateOnly? Day, bool Done, bool Moved);

/// <param name="Scheduled">The program's sessions of the day the client can see.</param>
/// <param name="Completed">Those of them finished.</param>
/// <param name="OwnCompleted">
/// The client's workouts of their own finished that were started on the day (TRN-033), which no program planned and
/// <c>Scheduled</c> never counts.
/// </param>
/// <param name="Trained">
/// Every workout finished that was done on the day (`WorkoutDay` v1, trainee fix plan T8), a program's and one's own:
/// a session done early or late counts here on the day it was done, and in <c>Completed</c> on its planned day.
/// </param>
public sealed record ClientTrainingWeekDayView(
    DateOnly Date,
    int Scheduled,
    int Completed,
    int OwnCompleted = 0,
    int Trained = 0);

/// <param name="NextSession">
/// The next session not started on a later day: a program's, or for a trainee the starter is the day's for, the starter's
/// next placed session (CX14a).
/// </param>
/// <param name="StillHere">
/// For a trainee of the house with a program: the earliest session of this house week planned before today and not started
/// that a late start would take (TRN-020 v2, TRN-034); null when there is none, and for anyone else (CX14a).
/// </param>
public sealed record ClientTrainingUpcomingView(
    bool IsAllowed,
    string AccessReason,
    DateOnly LocalDate,
    string TimeZoneId,
    bool HasAssignedProgram,
    bool HasVisibleSessions,
    DateOnly SearchThrough,
    UpcomingTrainingSessionView? NextSession,
    IReadOnlyList<DatedWorkoutView> UnfinishedWorkouts,
    int? NextSkip,
    TodayTrainingCoverageView? TodayCoverage,
    UpcomingTrainingSessionView? StillHere = null);

/// <param name="Date">Its day: the day planned, or for the starter the day placed.</param>
/// <param name="Letter">The starter's session's letter (A, B, …, CX14a); null for a program's.</param>
public sealed record UpcomingTrainingSessionView(Guid SessionId, DateOnly Date, string Name, string? Letter = null);

/// <summary>
/// Which block, if any, covers the workspace's today, so the client's Today can tell a rest day from
/// a week that is not shared yet and from a gap between blocks. Null when training is not allowed.
/// </summary>
public sealed record TodayTrainingCoverageView(ActiveTrainingBlockView? ActiveBlock, DateOnly? NextBlockStartDate);

public sealed record ActiveTrainingBlockView(
    Guid Id,
    string Name,
    int WeekNumber,
    int WeekCount,
    bool IsCurrentWeekPublished);

/// <param name="FinishOnly">
/// In the house, a program's workout left open when that program's own plan stopped granting: it takes no more sets
/// and is finished by the trainee, with no deadline (TRN-040, the trainee plan's CX20a2). Only Upcoming's first page
/// sets it.
/// </param>
/// <param name="ProgramName">The program's name, on a finish-only item alone (the lead's call L152).</param>
public sealed record DatedWorkoutView(
    DateOnly Date,
    string TimeZoneId,
    ClientWorkoutView Workout,
    bool HasMoreNotes,
    bool FinishOnly = false,
    string? ProgramName = null);

/// <param name="LiftStandings">
/// Where each lift done in the workout stands for its coming session (STR-019): the coach's read alone carries it,
/// never the client's (whose reads share <c>DatedWorkoutView</c>), and a closed read none.
/// </param>
public sealed record CoachWorkoutDetailResult(
    bool IsAllowed,
    string AccessReason,
    DatedWorkoutView? Detail,
    int? NextNotesSkip,
    IReadOnlyList<LiftStandingView>? LiftStandings = null);

/// <summary>
/// One of the client's own workouts, running or finished, as its page reads it (TRN-015, the trainee fix plan's T9a):
/// a program's workout or a workout of one's own, its summary, and what the client may do with it now. While their
/// Training is closed it carries the reason and no workout.
/// </summary>
/// <param name="Program">
/// A program's workout as the player reads it, notes paged from <c>notesSkip</c>; with actuals alone (no prescribed
/// numbers, no coach's notes, no swaps or weight note) once the coach keeps the client's finished programs back
/// (TRN-031) and the program is finished or stopped.
/// </param>
/// <param name="Own">A workout of one's own (TRN-033), notes paged from <c>notesSkip</c>.</param>
/// <param name="ProgramName">The program's name; null for a workout of one's own.</param>
/// <param name="StartedOn">The day the workout was done (`WorkoutDay` v1, TRN-035), which history dates it by.</param>
/// <param name="PlannedOn">A program's workout's own session day, which history shows beside it when the two differ.</param>
/// <param name="Summary">Its time, sets, volume and records, as history and the finish screen count them.</param>
/// <param name="NextNotesSkip">The <c>notesSkip</c> that reads the notes older than these; null when none are left.</param>
public sealed record ClientWorkoutDetailResult(
    bool IsAllowed,
    string AccessReason,
    ClientWorkoutView? Program,
    OwnWorkoutView? Own,
    string? ProgramName,
    DateOnly? StartedOn,
    DateOnly? PlannedOn,
    WorkoutFinishSummaryView? Summary,
    ClientWorkoutActionsView Actions,
    int? NextNotesSkip);

/// <summary>
/// What the client may do with a workout now (ADR 0042): a coach's client reads theirs only, so every action is false
/// for them; in the house a running workout is logged and finished, a program's whose plan has closed only finished,
/// only a running workout of one's own is discarded, and only a finished workout of one's own is removed or has its
/// logged sets corrected (the trainee fix plan's T9b).
/// </summary>
public sealed record ClientWorkoutActionsView(
    bool CanLog,
    bool CanFinish,
    bool CanDiscard,
    bool CanRemove,
    bool CanCorrect)
{
    public static ClientWorkoutActionsView None { get; } = new(false, false, false, false, false);
}

/// <param name="DurationSeconds">
/// Set once the workout is finished: its finish summary's duration, so a finished workout shows the time it took
/// instead of a clock still counting from its start (audit UIQ-1).
/// </param>
/// <param name="AskSetEffort">
/// Its program asks how hard each set felt (TRN-023, review plan F7): the player shows the effort boxes on every set.
/// </param>
public sealed record ClientWorkoutView(
    Guid SessionId,
    Guid MesocycleId,
    Guid? WorkoutExecutionId,
    string Name,
    string? CoachNotes,
    WorkoutExecutionStatus? Status,
    IReadOnlyList<ClientExerciseView> Exercises,
    IReadOnlyList<WorkoutNoteView> Notes,
    uint? ExecutionVersion,
    DateTimeOffset? StartedAtUtc = null,
    int? DurationSeconds = null,
    bool AskSetEffort = false);

/// <param name="Instructions">
/// How to do the lift actually done, the swapped one after a swap: the program's copy taken when the lift came into it
/// (TRN-012, the trainee fix plan's T7), so a later library edit never shows; null when it had none.
/// </param>
/// <param name="LoggedAs">
/// How its sets are logged (TRN-055): always reps on a program's workout, which no hold or cardio enters; the player
/// reads a workout of one's own in this one shape.
/// </param>
public sealed record ClientExerciseView(
    Guid PrescriptionId,
    Guid? PerformanceId,
    Guid PrescribedExerciseId,
    string PrescribedExerciseName,
    Guid ActualExerciseId,
    string ActualExerciseName,
    bool WasSubstituted,
    PrescriptionModificationPolicy ModificationPolicy,
    IReadOnlyList<ExerciseAlternativeOptionView> Alternatives,
    string? CoachNotes,
    IReadOnlyList<Guid> MediaAssetIds,
    PreviousExercisePerformanceView? PreviousPerformance,
    IReadOnlyList<ClientSetView> Sets,
    ClientWeightNoteView? WeightNote = null,
    string? Instructions = null,
    SetLogging LoggedAs = SetLogging.Reps);

/// <summary>
/// Why the coach set this lift's weight (notes plan N6c, STR-020): the latest weight a coach applied from where the
/// lift stood, on a workout still to do or running, while every set it set still holds that weight. Only the
/// client's own numbers: who applied it and when stay on the coach's reads.
/// </summary>
/// <param name="Move"><c>StepUp</c> when a set went up by its step; <c>SameAsLastTime</c> when last time's weight was kept.</param>
/// <param name="Increases">Each stepped set's rise over last time, in set order; empty when last time's weight was kept.</param>
/// <param name="LastTimeDay">The day of the workout the rule read as last time, in the program's calendar.</param>
/// <param name="WorkingSets">Last time's working sets of the lift (never its warm-ups).</param>
/// <param name="RepetitionsAsked">The reps each of those sets asked, when they all asked the same.</param>
/// <param name="Reason">Why last time's weight was kept (STR-019's hold); null on a step up.</param>
/// <param name="ExertionDisplay">How the coach wrote the set's effort, RPE or RIR, for a reason that names one.</param>
public sealed record ClientWeightNoteView(
    SetStandingMove Move,
    IReadOnlyList<decimal> Increases,
    TrainingLoadUnit Unit,
    DateOnly LastTimeDay,
    int WorkingSets,
    int? RepetitionsAsked,
    LiftStandingReasonDetail? Reason,
    ExertionDisplayPreference ExertionDisplay);

/// <summary>
/// The weights a coach applies for a client (notes plan N6c, STR-020): per lift, the sets its standing moves, each
/// with the weight it had and the weight it goes to, as the coach's read gave them. The key makes a retry safe.
/// </summary>
public sealed record ApplyLiftWeightsRequest(IReadOnlyList<LiftWeightRequest> Lifts, Guid IdempotencyKey);

/// <param name="ExercisePrescriptionId">The writing of the lift in its coming session (<c>LiftStandingView</c>).</param>
public sealed record LiftWeightRequest(Guid ExercisePrescriptionId, IReadOnlyList<SetWeightRequest> Sets);

/// <param name="CurrentWeight">The set's weight as the coach read it; null when the client picks.</param>
/// <param name="Weight">The weight the standing names for the set.</param>
public sealed record SetWeightRequest(Guid SetPrescriptionId, decimal? CurrentWeight, decimal Weight);

/// <summary>What an apply wrote, lift by lift (the first answer again on a retry with the same key).</summary>
public sealed record LiftWeightsAppliedView(Guid ClientProfileId, IReadOnlyList<AppliedLiftWeightView> Lifts);

public sealed record AppliedLiftWeightView(
    Guid ApplicationId,
    Guid MesocycleId,
    Guid SessionId,
    string SessionName,
    DateOnly SessionDate,
    Guid ExercisePrescriptionId,
    Guid ExerciseId,
    string ExerciseName,
    IReadOnlyList<AppliedLiftSetView> Sets,
    DateTimeOffset AppliedAtUtc);

/// <param name="WeightBefore">The set's weight before; null when the client picked it.</param>
public sealed record AppliedLiftSetView(
    Guid SetPrescriptionId,
    int SetNumber,
    SetStandingMove Move,
    decimal? WeightBefore,
    decimal WeightAfter,
    TrainingLoadUnit Unit,
    decimal Step);

public sealed record ExerciseAlternativeOptionView(Guid ExerciseId, string Name);

/// <param name="LoadStrategy">
/// The set's weight choice; null only for a workout started before N6a, whose snapshot kept no choice.
/// </param>
/// <param name="LoadStep">The set's step, in its unit: present exactly on a "Last time + step" set (N6a).</param>
/// <param name="MaxShare">
/// The share of the max the set's weight was worked out from, and that max (STR-024, trainee plan CX20a6): sent on the
/// client's own reads in the house alone, for a program the trainee started from the shelf; null on every other set.
/// </param>
/// <param name="ActualDurationSeconds">A hold's or a cardio set's time (TRN-055); always null on a program's set.</param>
public sealed record ClientSetView(
    Guid PrescriptionId,
    Guid? PerformanceId,
    int Position,
    TrainingSetType SetType,
    int? PrescribedRepetitionsMinimum,
    int? PrescribedRepetitionsMaximum,
    decimal? PrescribedLoad,
    TrainingLoadUnit? PrescribedLoadUnit,
    TrainingLoadStrategy? LoadStrategy,
    decimal? LoadStep,
    decimal? PrescribedTargetRpe,
    decimal? PrescribedTargetRir,
    int? RestSeconds,
    string? Tempo,
    string? CoachNotes,
    int? ActualRepetitions,
    decimal? ActualLoad,
    TrainingLoadUnit? ActualLoadUnit,
    decimal? ActualRpe,
    decimal? ActualRir,
    bool IsCompleted,
    string? ClientNote,
    ClientSetMaxShareView? MaxShare = null,
    int? ActualDurationSeconds = null);

/// <summary>
/// Where a set's weight came from (STR-024): <paramref name="Percent"/> of the block's max for the lift as it stood for
/// that set, as stored (70, or 72.5). The set's weight is the rounded one, so 70% of 140 kg reads 97.5 kg beside it.
/// </summary>
/// <param name="Unit">The set's unit, which is the max's: a max in another unit sends no share.</param>
public sealed record ClientSetMaxShareView(decimal Percent, decimal Max, TrainingLoadUnit Unit);

/// <param name="DurationSeconds">
/// The best set's time on a hold or cardio (TRN-029, TRN-055): its longest, then the heavier, then the first; else null.
/// </param>
public sealed record PreviousExercisePerformanceView(
    DateOnly Date,
    decimal? BestLoad,
    TrainingLoadUnit? Unit,
    int? Repetitions,
    decimal? Rpe,
    IReadOnlyList<PreviousSetPerformanceView>? Sets = null,
    int? DurationSeconds = null);

/// <param name="DurationSeconds">The set's time on a hold or cardio (TRN-055); else null.</param>
public sealed record PreviousSetPerformanceView(
    int Position,
    int? Repetitions,
    decimal? Load,
    TrainingLoadUnit? LoadUnit,
    decimal? Rpe,
    int? DurationSeconds = null);

/// <summary>A set that set a record in its workout, of one kind (`StrengthRecords` v2, TRN-019).</summary>
/// <param name="Load">The load lifted; null on a Most reps record, a set with no weight.</param>
/// <param name="Unit">The load's unit; null on a Most reps record.</param>
/// <param name="EstimatedMax">
/// A PR's strength (`SetStrength` v1), the estimate of the most one could lift once, sent only to someone who may see
/// it: staff, a coach's client, and a trainee while a paid plan of the house grants today. Null on Free, and on the
/// other kinds.
/// </param>
public sealed record WorkoutPersonalRecordView(
    Guid SetPerformanceId,
    string ExerciseName,
    WorkoutRecordKind Kind,
    int Repetitions,
    decimal? Load,
    TrainingLoadUnit? Unit,
    decimal? EstimatedMax,
    string RuleKey,
    int RuleVersion);

/// <summary>
/// One standing record of an exercise (TRN-019): its PR in a unit, its heaviest weight in that unit when that is
/// another set, or its most reps with no weight, with the day its workout was first done.
/// </summary>
/// <param name="Load">The load lifted; null on a Most reps record.</param>
/// <param name="Unit">The load's unit; null on a Most reps record.</param>
/// <param name="EstimatedMax">A PR's strength, to the same readers as a workout's records; else null.</param>
public sealed record ClientPersonalRecordView(
    Guid ExerciseId,
    string ExerciseName,
    WorkoutRecordKind Kind,
    DateOnly Date,
    int Repetitions,
    decimal? Load,
    TrainingLoadUnit? Unit,
    decimal? EstimatedMax,
    string RuleKey,
    int RuleVersion);

/// <param name="StartingLineOnly">
/// True while every set the rule counts for this client belongs to one workout (CX42a, TRN-019): the list is that
/// workout's starting line, nothing on it beaten yet. False with no record and from the second workout holding a
/// counted set.
/// </param>
/// <param name="MoreExercises">
/// How many exercises with a standing record the list leaves out (the trainee fix plan's CX37a, TRN-019): 0 when it
/// holds every one, as it does when the person asks for them all.
/// </param>
public sealed record ClientPersonalRecordsResult(
    bool IsAllowed,
    string AccessReason,
    IReadOnlyList<ClientPersonalRecordView> Items,
    bool StartingLineOnly,
    int MoreExercises = 0);

/// <summary>
/// The client's Training page (R2.5b): the program it describes (the one covering today, else the
/// next, else the last one finished while the coach lets them see it, TRN-031) and, separately, the
/// start of a later program. With training closed today (<c>IsAllowed</c> false) <c>Program</c> is empty
/// unless the coach shows a program before its first day (TRN-023). <c>NextProgram</c> is a program shown
/// early that <c>Program</c> is not.
/// </summary>
public sealed record ClientTrainingProgramView(
    bool IsAllowed,
    string AccessReason,
    DateOnly LocalDate,
    ClientProgramView? Program,
    DateOnly? NextProgramStartDate,
    string SessionStateRuleKey,
    int SessionStateRuleVersion,
    ClientProgramView? NextProgram);

public enum ClientProgramPhase
{
    Upcoming = 1,
    Current = 2,
    Finished = 3,
}

/// <summary>Counts cover only the weeks the client can see.</summary>
/// <param name="PlanClosed">
/// In the house, the program covering today whose own plan does not grant Training today, so its sessions are shut
/// (TRN-034, the trainee plan's CX20a2); false for a program still to begin, a finished one, the next one and outside the
/// house.
/// </param>
public sealed record ClientProgramView(
    Guid Id,
    string Name,
    DateOnly StartDate,
    DateOnly EndDateExclusive,
    ClientProgramPhase Phase,
    int WeekCount,
    int? CurrentWeekNumber,
    int SessionCount,
    int CompletedCount,
    int MissedCount,
    IReadOnlyList<ClientProgramWeekView> Weeks,
    bool PlanClosed = false);

/// <summary>
/// A week the client cannot see yet (TRN-006) carries no sessions: <c>IsShared</c> says whether the
/// coach has shared it, and a shared week opens on its <c>StartDate</c>.
/// </summary>
public sealed record ClientProgramWeekView(
    int WeekNumber,
    DateOnly StartDate,
    bool IsVisible,
    bool IsShared,
    IReadOnlyList<ClientProgramSessionView> Sessions);

/// <param name="StartedOn">The day the session's workout was started, in the program's time zone; null before.</param>
/// <param name="IsLate">The workout was started on a day after the session's own (TRN-020 v2, "Do it now").</param>
public sealed record ClientProgramSessionView(
    Guid SessionId,
    string Name,
    DateOnly ScheduledDate,
    ClientSessionState State,
    Guid? WorkoutExecutionId,
    int ExerciseCount,
    int SetCount,
    DateOnly? StartedOn = null,
    bool IsLate = false,
    bool CanStartEarly = false);

/// <summary>
/// A client's programs as their coach reads them (R3.4a, TRN-022): the newest blocks first, each with
/// every week, shared or not, and the state of each session. A closed feature carries its reason and
/// no blocks, never an empty list, and no <c>FinishedPrograms</c>: that choice opens with the read (TRN-031).
/// <c>LiftStandings</c> says where each lift with a step stands for its coming session (STR-019); a closed read
/// carries none.
/// </summary>
public sealed record CoachClientProgramView(
    bool IsAllowed,
    string AccessReason,
    DateOnly LocalDate,
    IReadOnlyList<CoachProgramBlockView> Blocks,
    string SessionStateRuleKey,
    int SessionStateRuleVersion,
    FinishedProgramsVisibilityView? FinishedPrograms,
    IReadOnlyList<LiftStandingView>? LiftStandings = null);

/// <summary>
/// Counts cover every session of the block, shared or not. <c>CurrentWeekNumber</c> is set only while
/// the block is running; an active block past its last day (a missed session keeps it from closing)
/// has none. <c>Version</c> is the concurrency token the block's changes (share a week, reschedule,
/// complete, cancel, add weeks) must send back. <c>Lifecycle</c> is the block's audited history, oldest
/// first: assigned, renamed, cancelled with the coach's reason, completed (audit LOST-6).
/// <c>IsShownEarly</c> says the client reads it now, before its first day (TRN-023): the coach chose Now
/// (<c>RevealAllWeeks</c>) and a paid plan covers its dates. Set in the house alone (TRN-053, trainee plan CX47a):
/// <c>StoppedOn</c>, the house day the trainee stopped the block themselves (TRN-041), null for any other cancel; and
/// <c>PlanClosed</c>, a running block whose plan no longer grants Training today (TRN-034, TRN-040), whose sessions never
/// started from today on then have no state. A coach's client reads neither.
/// </summary>
public sealed record CoachProgramBlockView(
    Guid Id,
    Guid EnrollmentId,
    string Name,
    DateOnly StartDate,
    DateOnly EndDateExclusive,
    MesocycleStatus Status,
    bool RevealAllWeeks,
    uint Version,
    int WeekCount,
    int? CurrentWeekNumber,
    int SessionCount,
    int CompletedCount,
    int MissedCount,
    IReadOnlyList<CoachProgramWeekView> Weeks,
    IReadOnlyList<MesocycleLifecycleEventView> Lifecycle,
    bool IsShownEarly,
    DateOnly? StoppedOn = null,
    bool PlanClosed = false,
    bool AskSetEffort = false);

/// <summary>
/// <c>IsShared</c> is the coach's choice; <c>IsVisible</c> is what the client can open today (shared
/// and unlocked, or all shared weeks revealed). A shared week the client cannot open yet opens on
/// <c>UnlockDate</c>.
/// </summary>
public sealed record CoachProgramWeekView(
    Guid Id,
    int WeekNumber,
    string? Label,
    DateOnly StartDate,
    bool IsShared,
    bool IsVisible,
    DateOnly UnlockDate,
    IReadOnlyList<CoachProgramSessionView> Sessions);

/// <summary>
/// <c>State</c> is null for a session never started in a week that is not shared, in a cancelled
/// block, or from today on in a block whose plan is closed (TRN-053): the client could not train it, so
/// it is neither missed nor still to come. <c>StartedOn</c> and
/// <c>IsLate</c> say when its workout was started and whether that was after the session's day, so a
/// coach sees a session done late (TRN-020 v2).
/// </summary>
public sealed record CoachProgramSessionView(
    Guid SessionId,
    string Name,
    DateOnly ScheduledDate,
    ClientSessionState? State,
    Guid? WorkoutExecutionId,
    int ExerciseCount,
    int SetCount,
    DateOnly? StartedOn = null,
    bool IsLate = false);

/// <summary>Finished workouts, newest first, each with the records it set (TRN-019).</summary>
public sealed record ClientWorkoutHistoryPage(
    bool IsAllowed,
    string AccessReason,
    IReadOnlyList<ClientWorkoutHistoryItemView> Items,
    int? NextSkip,
    string PersonalRecordRuleKey,
    int PersonalRecordRuleVersion);

/// <param name="ProgramName">
/// The program's name; on a coach's workout (TRN-038) the name its program's version has; empty on any other workout of
/// one's own, which no program holds.
/// </param>
/// <param name="Date">The session's planned day; on a workout of one's own the day it was started.</param>
/// <param name="StartedOn">
/// The day the workout was done (`WorkoutDay` v1, TRN-035, trainee fix plan T8), by which the history is ordered, newest
/// first. A session done early or late shows it beside <c>Date</c>.
/// </param>
/// <param name="Notes">
/// The newest notes on the workout, the client's and the coach's, oldest first (TRN-009), so a coach's note on a
/// finished workout reaches the client after its day (P4).
/// </param>
/// <param name="StartingLines">
/// The lines this workout started (TRN-019, CX42a), as its finish summary names them, in the rule's order; empty when
/// every line it holds was logged before.
/// </param>
/// <param name="IsOwnWorkout">A workout of one's own (TRN-033), started with no program behind it.</param>
public sealed record ClientWorkoutHistoryItemView(
    Guid WorkoutExecutionId,
    string Name,
    string ProgramName,
    DateOnly Date,
    DateOnly StartedOn,
    DateTimeOffset CompletedAtUtc,
    int DurationSeconds,
    int CompletedSetCount,
    int TotalSetCount,
    IReadOnlyList<WorkoutVolumeView> Volume,
    IReadOnlyList<WorkoutPersonalRecordView> PersonalRecords,
    IReadOnlyList<WorkoutNoteView> Notes,
    IReadOnlyList<WorkoutStartingLineView> StartingLines,
    bool IsOwnWorkout = false);

public sealed record WorkoutVolumeView(TrainingLoadUnit Unit, decimal LoadTimesRepetitions);

/// <param name="StartingLines">
/// The lines this workout started (TRN-019), in the rule's order: nothing on them is a record, and the finish says
/// them as "Your starting line". Empty when every line it holds was logged before.
/// </param>
/// <param name="FinishedProgram">
/// Set only when this workout finished its program, every session done (TRN-013): the program's facts
/// for the client's share card (R6.1a, TRN-030).
/// </param>
/// <param name="StarterLetter">
/// At a trainee's finish of a coach's workout (TRN-038, CX14a): the letter of the starter session it was started from.
/// </param>
/// <param name="Next">
/// At a trainee's finish (CX14a): what comes next, the starter's session (today's if still to do, else the first placed
/// after today) or the program's first session not started from today on; null for a logger, for anyone else and on the
/// past workout's read.
/// </param>
/// <param name="CameBack">
/// At a trainee's finish (CX14a): the session was done on a later day than placed or planned, or carried from an earlier
/// house week; false for a workout of one's own; null for anyone else and on the past workout's read.
/// </param>
/// <param name="ProgramEnd">
/// At the finish that ends a program or the starter, for the house's self-directed trainee whom nobody coaches (TRN-050,
/// the trainee fix plan's CX22a): the end's facts, as its read gives them; null on any other finish, for anyone else and
/// on the past workout's read.
/// </param>
/// <param name="FirstWorkout">
/// At a finish of the house's self-directed trainee, Max included (NOT-038, the trainee fix plan's CX29a): true when their
/// current profile holds no other finished workout, this one set aside, else false; null for anyone else and on the past
/// workout's read.
/// </param>
public sealed record WorkoutFinishSummaryView(
    int DurationSeconds,
    int CompletedSetCount,
    int TotalSetCount,
    IReadOnlyList<WorkoutVolumeView> Volume,
    IReadOnlyList<WorkoutPersonalRecordView> PersonalRecords,
    IReadOnlyList<WorkoutStartingLineView> StartingLines,
    ClientProgramSummaryView? FinishedProgram = null,
    string? StarterLetter = null,
    WorkoutFinishNextView? Next = null,
    bool? CameBack = null,
    ProgramEndView? ProgramEnd = null,
    bool? FirstWorkout = null);

/// <summary>The session after a finish (CX14a).</summary>
/// <param name="Letter">The starter's session's letter; null for a program's.</param>
public sealed record WorkoutFinishNextView(DateOnly Date, string Name, string? Letter);

/// <summary>
/// A line a workout started (TRN-019): an exercise in one unit, or with no weight, that no earlier finished workout
/// holds. It carries no estimate, on any plan.
/// </summary>
/// <param name="ExerciseName">The exercise as the workout's records name it.</param>
/// <param name="Unit">The line's unit; null on a line with no weight.</param>
/// <param name="SetCount">The line's counted sets in this workout.</param>
/// <param name="Repetitions">The strongest set's reps; with no weight, the most reps.</param>
/// <param name="Load">The strongest set's load; null on a line with no weight.</param>
public sealed record WorkoutStartingLineView(
    Guid ExerciseId,
    string ExerciseName,
    TrainingLoadUnit? Unit,
    int SetCount,
    int Repetitions,
    decimal? Load);

/// <summary>
/// A finished program as the client's share card tells it (R6.1a, TRN-030). A closed feature carries its
/// reason and no program, never an empty one.
/// </summary>
public sealed record ClientProgramSummaryResult(
    bool IsAllowed,
    string AccessReason,
    ClientProgramSummaryView? Program);

/// <summary>
/// One finished program's facts (TRN-030): its weeks, the workouts the client finished in it, and the
/// personal records those workouts set, each counted as the finish summary and history showed it
/// (TRN-019), so a record beaten twice in the program counts twice.
/// </summary>
public sealed record ClientProgramSummaryView(
    Guid Id,
    string Name,
    DateOnly StartDate,
    DateOnly EndDateExclusive,
    int WeekCount,
    int WorkoutCount,
    int PersonalRecordCount,
    string PersonalRecordRuleKey,
    int PersonalRecordRuleVersion);

/// <summary>What ended (TRN-050, the trainee fix plan's CX22a).</summary>
public enum ProgramEndKind
{
    /// <summary>A program block: its last session was done, or its last day has passed.</summary>
    Program = 1,

    /// <summary>A follow of TB Gym's starter: every session of its version is done (the coachless plan's R14).</summary>
    Starter = 2,
}

/// <summary>
/// A program's or the starter's end as its read answers it (TRN-050, CX22a). Training closed carries its reason and no end,
/// as the share facts answer.
/// </summary>
public sealed record ProgramEndResult(
    bool IsAllowed,
    string AccessReason,
    ProgramEndView? End);

/// <summary>
/// The end's facts (TRN-050, the trainee fix plan's CX22a; the coachless plan's 3.5 "After" and 3.4 "Sixth session"):
/// what ended, its counts and days, its lines by `ProgramProgress` v1, and what comes next from the shelf. Every day is the
/// house's.
/// </summary>
/// <param name="Id">The program's id, or the follow's.</param>
/// <param name="Today">The house's day.</param>
/// <param name="WeekCount">The weeks of the version it ran.</param>
/// <param name="DoneCount">
/// A program: its sessions completed. The starter: its sessions holding a finished workout of the follow.
/// </param>
/// <param name="FirstWorkoutOn">The day the run's first finished workout was done (TRN-035); null with none.</param>
/// <param name="LastWorkoutOn">The day its last finished workout was done; null with none.</param>
/// <param name="WeeksTaken">
/// House weeks by the house's first weekday, from the week holding the first finished workout to the week holding the last,
/// both counted (the lead's call L282); null with none.
/// </param>
/// <param name="Lines">The run's lines in the order it first met them; empty when no lift was done twice.</param>
/// <param name="Again">The entry it came from, to run again; null when it cannot be read from the shelf.</param>
/// <param name="Next">The program that comes after it on the shelf; null with none.</param>
public sealed record ProgramEndView(
    ProgramEndKind Kind,
    Guid Id,
    string Name,
    DateOnly Today,
    int WeekCount,
    int SessionCount,
    int DoneCount,
    DateOnly? FirstWorkoutOn,
    DateOnly? LastWorkoutOn,
    int? WeeksTaken,
    IReadOnlyList<ProgramProgressLineView> Lines,
    ProgramEndLinkView? Again,
    ProgramEndLinkView? Next,
    string ProgressRuleKey,
    int ProgressRuleVersion);

/// <summary>
/// One lift's first numbers against its last in a run (`ProgramProgress` v1): <c>Best</c> only when it is stronger than both
/// (the lead's call L279), <c>Stronger</c> when the last stands above the first, <c>Headline</c> on the one line a finish
/// says (L281). Said, never marked (ADR 0043).
/// </summary>
/// <param name="ExerciseName">The lift as the line's last workout names it.</param>
/// <param name="Unit">The line's unit; null on a line with no weight.</param>
public sealed record ProgramProgressLineView(
    Guid ExerciseId,
    string ExerciseName,
    TrainingLoadUnit? Unit,
    ProgramProgressMarkView First,
    ProgramProgressMarkView Last,
    ProgramProgressMarkView? Best,
    bool Stronger,
    bool Headline);

/// <summary>A workout's strongest set on a line, and the house day it was done; <c>Load</c> null with no weight.</summary>
public sealed record ProgramProgressMarkView(DateOnly On, int Repetitions, decimal? Load);

/// <summary>A program on the shelf an end points to: no date and no refusal, which are the shelf's and the page's to say.</summary>
public sealed record ProgramEndLinkView(Guid ListingId, string Name);

public sealed record WorkoutExecutionView(
    Guid Id,
    WorkoutExecutionStatus Status,
    DateTimeOffset StartedAtUtc,
    DateTimeOffset? CompletedAtUtc,
    uint Version,
    WorkoutFinishSummaryView? FinishSummary = null);

/// <param name="IsPersonalRecord">The saved set set a record of any kind, as the finish summary will say (TRN-019).</param>
/// <param name="RecordKind">Which record: PR, Heaviest weight or Most reps; null when none.</param>
/// <param name="EstimatedMax">A PR's strength, to the same readers as the finish summary's; else null.</param>
/// <param name="ActualDurationSeconds">A hold's or a cardio set's time in whole seconds (TRN-055); else null.</param>
public sealed record WorkoutSetSaveView(
    Guid WorkoutExecutionId,
    uint ExecutionVersion,
    Guid SetPerformanceId,
    int? ActualRepetitions,
    decimal? ActualLoad,
    TrainingLoadUnit? ActualLoadUnit,
    decimal? ActualRpe,
    decimal? ActualRir,
    bool IsCompleted,
    string? ClientNote,
    bool IsPersonalRecord = false,
    string PersonalRecordRuleKey = StrengthRecords.Key,
    int PersonalRecordRuleVersion = StrengthRecords.Version,
    WorkoutRecordKind? RecordKind = null,
    decimal? EstimatedMax = null,
    int? ActualDurationSeconds = null);

/// <param name="DurationSeconds">
/// A hold's or a cardio set's time in whole seconds (TRN-055, the trainee fix plan's CX36a2), by the way its exercise was
/// added with: a hold 1 to 3,600, cardio whole minutes (25 minutes is 1500). Only a workout of one's own logs one; a set
/// logged in reps, a program's included, refuses it. Null on every other set.
/// </param>
/// <param name="IdempotencyKey">
/// The phone's key for this write (TRN-058, the trainee fix plan's CX34a), in every coaching space: the same command sent
/// again under it is answered with the set as it stands, whatever version it carries; another command under it is
/// refused. Null writes as before, with nothing kept; an all-zero key is refused.
/// </param>
public sealed record RecordSetActualRequest(
    int? Repetitions,
    decimal? Load,
    TrainingLoadUnit? LoadUnit,
    decimal? Rpe,
    decimal? Rir,
    bool IsCompleted,
    string? ClientNote,
    uint Version,
    int? DurationSeconds = null,
    Guid? IdempotencyKey = null);

public sealed record SubstituteExerciseRequest(Guid ExerciseId, uint Version);

/// <param name="Version">The workout's version as last read.</param>
/// <param name="Name">
/// A name for a workout of one's own (TRN-036, the trainee fix plan's T10a), up to 60 characters, written by the
/// change that finishes it. Null or blank keeps the name it has; a program's workout takes none.
/// </param>
public sealed record CompleteWorkoutRequest(uint Version, string? Name = null);

/// <param name="FromWorkoutId">
/// One of the client's finished workouts to start from (TRN-033): its exercises still in the pool, in their order, each
/// with as many empty sets as were done there. Null for an empty workout.
/// </param>
/// <param name="FromRoutineId">
/// One of the client's routines to start from (TRN-036): its exercises still in the library, in their order, each with
/// its sets, empty; the workout takes the routine's name. Never sent with <paramref name="FromWorkoutId"/>.
/// </param>
/// <param name="FromHouseSessionId">
/// A session of TB Gym's program to start a coach's workout from (TRN-038, the trainee fix plan's CX11a2): one of the
/// self-directed trainee's followed starter, or a try of an offered program's Day A. Its moves still in the library come in
/// its order, each with as many empty sets as the session writes, and the workout takes the session's name. Never sent
/// with another source (400 <c>fromHouseSessionId</c>).
/// </param>
public sealed record StartOwnWorkoutRequest(
    Guid? FromWorkoutId = null,
    Guid? FromRoutineId = null,
    Guid? FromHouseSessionId = null);

/// <summary>A routine saved from a finished workout of one's own (TRN-036, the trainee fix plan's T10a).</summary>
/// <param name="Name">Its name, 1 to 60 characters, once per client whatever its case.</param>
/// <param name="FromWorkoutId">
/// A finished workout of one's own: its exercises still in the library, in their order, each with the sets done there
/// (at least one).
/// </param>
public sealed record SaveWorkoutRoutineRequest(string? Name, Guid? FromWorkoutId);

/// <summary>
/// A routine renamed, or given the exercises of a finished workout of one's own in place of what it holds, or both
/// (TRN-036). Nothing changes, whatever version comes, when it already holds what is sent.
/// </summary>
/// <param name="Version">The routine's version as last read.</param>
public sealed record ChangeWorkoutRoutineRequest(uint Version, string? Name = null, Guid? FromWorkoutId = null);

/// <param name="Version">The routine's version as last read.</param>
public sealed record RemoveWorkoutRoutineRequest(uint Version);

/// <summary>
/// The signed-in trainee's routines (TRN-036), in the order they were saved, with how many they may keep now.
/// </summary>
/// <param name="Limit">The most they may keep now: the house's number on Free, 50 under a paid plan.</param>
/// <param name="IsFreeLimit">The limit is Free's, so a screen can say "Free keeps {n} routines".</param>
/// <param name="CanSave">Another routine may be saved now: fewer are kept than the limit.</param>
/// <param name="PaidLimit">
/// What a paid plan keeps (the trainee fix plan's CX21a, the lead's call L259), on every plan, so a screen says "Pro keeps
/// 50" without typing a number.
/// </param>
public sealed record WorkoutRoutinesView(
    IReadOnlyList<WorkoutRoutineView> Routines,
    int Limit,
    bool IsFreeLimit,
    bool CanSave,
    int PaidLimit);

/// <param name="LastStartedOn">
/// The house's day a workout was last started from it (TRN-035's day), one discarded or removed left out; null when none.
/// </param>
/// <param name="Version">The version a change or removal sends back.</param>
/// <param name="Best">
/// The strongest set of the routine's first exercise in use that the trainee lifted with a weight, in the unit lifted
/// most recently (the trainee fix plan's CX21a, the lead's call L260); null with none.
/// </param>
public sealed record WorkoutRoutineView(
    Guid RoutineId,
    string Name,
    uint Version,
    IReadOnlyList<WorkoutRoutineExerciseView> Exercises,
    DateOnly? LastStartedOn,
    WorkoutRoutineBestView? Best);

/// <summary>
/// A routine's best (TRN-036, TRN-019): one counted weighted set, the strongest by `SetStrength` 1, the heavier on a tie,
/// under the library's name now.
/// </summary>
public sealed record WorkoutRoutineBestView(
    Guid ExerciseId,
    string ExerciseName,
    int Repetitions,
    decimal Load,
    TrainingLoadUnit Unit);

/// <param name="ExerciseName">The library's name for it now.</param>
/// <param name="Sets">The empty sets it starts with.</param>
/// <param name="InUse">
/// Still in use in the library (LIB-004); a start leaves an exercise taken out of the library out of the workout.
/// </param>
public sealed record WorkoutRoutineExerciseView(
    Guid ExerciseId,
    string ExerciseName,
    int Position,
    int Sets,
    bool InUse);

/// <param name="ExerciseId">An exercise in use in the house's pool (LIB-006).</param>
/// <param name="Version">The workout's version as last read.</param>
public sealed record AddOwnWorkoutExerciseRequest(Guid ExerciseId, uint Version);

/// <param name="Version">The workout's version as last read.</param>
public sealed record OwnWorkoutChangeRequest(uint Version);

/// <summary>Add set or Remove set of a workout of one's own (TRN-033), with the phone's key (TRN-058, CX34a).</summary>
/// <param name="Version">The workout's version as last read.</param>
/// <param name="IdempotencyKey">
/// The same change sent again under it is answered with the workout as it reads now, whatever version it carries; another
/// change under it is refused. Null changes as before, with nothing kept; an all-zero key is refused.
/// </param>
public sealed record OwnWorkoutSetRequest(uint Version, Guid? IdempotencyKey = null);

/// <summary>
/// A logged set's five actual values, all of them, as they should have been (ADR 0042, T9b; the time since CX36a2): what
/// is not sent is cleared, so a page that changes only the weight sends the reps, effort and time back as they stand,
/// and a hold's correction sent with no seconds is refused. RPE or RIR, never both (TRN-016's limits).
/// </summary>
/// <param name="Version">The workout's version as last read (its page's <c>own.version</c>).</param>
/// <param name="DurationSeconds">A hold's or a cardio set's time in whole seconds (TRN-055); null on any other set.</param>
public sealed record CorrectWorkoutSetRequest(
    int? Repetitions,
    decimal? Load,
    TrainingLoadUnit? LoadUnit,
    decimal? Rpe,
    decimal? Rir,
    uint Version,
    int? DurationSeconds = null);

/// <summary>
/// A workout of one's own as its player reads it (TRN-033, notes plan N9b2): the exercises from the house's pool in
/// their order, each set as it was typed, and nothing prescribed.
/// </summary>
/// <param name="Name">
/// Its own name (TRN-036): its routine's, or the one given at its finish; else the rule's (<c>OwnWorkoutRule.Name</c>).
/// </param>
/// <param name="Date">The house's day it was started on, which history, records and last time read as its day.</param>
/// <param name="Version">The version every change to it sends back.</param>
/// <param name="Source">
/// The house session a coach's workout was started from (TRN-038, CX11a2), read live from its immutable version; null on
/// every other workout of one's own.
/// </param>
/// <param name="AddedSetPerformanceId">
/// The set Add set made (TRN-033, TRN-058, the lead's call L390), on its answer and on its replay, even once that set was
/// removed since; null on every other answer and read.
/// </param>
public sealed record OwnWorkoutView(
    Guid WorkoutExecutionId,
    string Name,
    DateOnly Date,
    WorkoutExecutionStatus Status,
    DateTimeOffset StartedAtUtc,
    DateTimeOffset? CompletedAtUtc,
    uint Version,
    IReadOnlyList<OwnWorkoutExerciseView> Exercises,
    IReadOnlyList<WorkoutNoteView> Notes,
    Guid? SourceRoutineId = null,
    CoachWorkoutSourceView? Source = null,
    Guid? AddedSetPerformanceId = null);

/// <summary>
/// Where a coach's workout came from (TRN-038, the trainee fix plan's CX11a2): its session, by the session's own name and
/// note, in its program's week, as the program's version names them. Nothing of it is stored in the workout.
/// </summary>
/// <param name="FollowId">The follow of the starter it is a session of; null on a try.</param>
/// <param name="GuideRule">The rule its exercises' guides follow (<c>SessionGuide</c>).</param>
public sealed record CoachWorkoutSourceView(
    CoachWorkoutKind Kind,
    Guid SessionId,
    string SessionName,
    string? SessionNote,
    string ProgramName,
    int WeekNumber,
    Guid? FollowId,
    string GuideRule,
    int GuideVersion);

/// <summary>
/// <c>SessionGuide</c> v1's guide to one exercise of a house session (TRN-038): what the session writes for it, never
/// stored, never worked out from a max.
/// </summary>
/// <param name="ProgramExerciseId">The program's exercise the workout's exercise came from.</param>
/// <param name="RepetitionsLow">The lowest reps of its working sets (every set when none is a working set).</param>
/// <param name="RepetitionsHigh">The highest reps of those sets.</param>
/// <param name="RestSeconds">The rest, when every one of those sets gives the same.</param>
/// <param name="Weight">A typed weight, when every one of those sets gives the same; never one worked out from a max.</param>
/// <param name="CouldLiftAbout">
/// The top of the reps plus the reps left (10 − RPE), rounded down, when every one of those sets gives the same.
/// </param>
public sealed record SessionGuideExerciseView(
    Guid ProgramExerciseId,
    string? Note,
    int WorkingSetCount,
    int WarmUpSetCount,
    int? RepetitionsLow,
    int? RepetitionsHigh,
    int? RestSeconds,
    decimal? Weight,
    TrainingLoadUnit? WeightUnit,
    int? CouldLiftAbout,
    IReadOnlyList<SessionGuideSetView> Sets);

/// <summary>One set of a house session as <c>SessionGuide</c> v1 reads it (TRN-038).</summary>
/// <param name="Weight">A typed weight alone; null for one worked out from a max, a last time + step set's, or none.</param>
/// <param name="RepsLeft">The reps the RPE leaves (10 − RPE, STR-003); null with no RPE.</param>
public sealed record SessionGuideSetView(
    int Position,
    bool IsWarmUp,
    int? RepetitionsMinimum,
    int? RepetitionsMaximum,
    decimal? Weight,
    TrainingLoadUnit? WeightUnit,
    decimal? Rpe,
    decimal? RepsLeft,
    int? RestSeconds,
    string? Tempo,
    string? Note);

/// <param name="MediaAssetIds">The exercise's demos in the pool that open now (MED-017), in the house's order.</param>
/// <param name="PreviousPerformance">
/// Last time (TRN-029): the latest earlier day the client logged a set of the exercise, by the day each workout was done.
/// </param>
/// <param name="Instructions">
/// How to do the exercise as the pool reads it now, as its demos are (MED-017, TRN-012); null when it has none or is no
/// longer in use.
/// </param>
/// <param name="Guide">
/// On a coach's workout (TRN-038), what its session writes for the exercise (<c>SessionGuide</c> v1); null on an exercise
/// added later and on every other workout of one's own.
/// </param>
/// <param name="LoggedAs">
/// How its sets are logged (TRN-055): the way it was added with, kept whatever the library says now; reps on a coach's
/// workout. Its last time is only an earlier workout that logged it the same way.
/// </param>
/// <param name="TakesPlates">
/// Whether the Plates sheet belongs on its sets (the coachless review's L29, TRN-055): logged in reps, and equipment
/// Barbell, SpecialtyBar or Other as the library reads now (an exercise of one's own is Other).
/// </param>
/// <param name="Bodyweight">Its equipment is Bodyweight or None as the library reads now, so a weight on it is added weight.</param>
public sealed record OwnWorkoutExerciseView(
    Guid PerformanceId,
    Guid ExerciseId,
    string ExerciseName,
    int Position,
    IReadOnlyList<Guid> MediaAssetIds,
    PreviousExercisePerformanceView? PreviousPerformance,
    IReadOnlyList<OwnWorkoutSetView> Sets,
    string? Instructions = null,
    SessionGuideExerciseView? Guide = null,
    SetLogging LoggedAs = SetLogging.Reps,
    bool TakesPlates = false,
    bool Bodyweight = false);

/// <param name="IsCorrected">
/// The set was corrected after its workout was finished (ADR 0042, T9b), so its page can say so; false on a running
/// workout.
/// </param>
/// <param name="ActualDurationSeconds">A hold's or a cardio set's time in whole seconds (TRN-055); else null.</param>
public sealed record OwnWorkoutSetView(
    Guid PerformanceId,
    int Position,
    int? ActualRepetitions,
    decimal? ActualLoad,
    TrainingLoadUnit? ActualLoadUnit,
    decimal? ActualRpe,
    decimal? ActualRir,
    bool IsCompleted,
    string? ClientNote,
    bool IsCorrected = false,
    int? ActualDurationSeconds = null);

public sealed record AddWorkoutNoteRequest(Guid? ExercisePerformanceId, string Text);

public sealed record WorkoutNoteView(
    Guid Id,
    Guid? ExercisePerformanceId,
    Guid AuthorUserId,
    WorkoutNoteAuthorRole AuthorRole,
    string Text,
    DateTimeOffset CreatedAtUtc);

/// <param name="EstimateMethodKey">
/// The formula behind <paramref name="EstimatedOneRepMax"/>: <c>RpeChart</c> for a set with an RPE the RTS chart
/// covers, <c>Epley</c> for any other set of 1 to 12 reps with a weight; null with no estimate. A trainee's own read
/// (STR-028) sends <c>SetStrength</c> for a weighted set of reps instead, or null where D10 keeps the estimate back.
/// </param>
/// <param name="DurationSeconds">
/// A hold's or a cardio set's time in whole seconds (TRN-055, STR-016): such a set has no estimate and no volume.
/// </param>
/// <param name="LoggedAs">How the set's exercise was logged in its workout (TRN-055).</param>
public sealed record ExerciseHistoryItem(
    Guid WorkoutExecutionId,
    DateOnly Date,
    Guid PrescribedExerciseId,
    Guid ActualExerciseId,
    bool WasSubstituted,
    int? Repetitions,
    decimal? Load,
    TrainingLoadUnit? LoadUnit,
    decimal? Rpe,
    decimal? Rir,
    decimal? EstimatedOneRepMax,
    string? EstimateMethodKey,
    decimal? Volume,
    string? Note,
    int? DurationSeconds = null,
    SetLogging LoggedAs = SetLogging.Reps);

public sealed record ExerciseHistoryPage(
    int Total,
    int Skip,
    int Take,
    IReadOnlyList<ExerciseHistoryItem> Items);

/// <summary>
/// A trainee of TB Gym's own sets of one lift over time (STR-028, the trainee fix plan's CX37a): every set counted under
/// the lift done, newest first, a page of 1 to 100, and the lift's standing records as the records list gives them. A
/// set's estimate is `SetStrength` v1's, sent only to a reader D10 lets see it.
/// </summary>
/// <param name="ExerciseName">The library's name, or the trainee's own for an exercise of theirs.</param>
/// <param name="IsOwnExercise">True for an exercise of the trainee's own, which has no exercise page (LIB-008).</param>
/// <param name="Records">The lift's standing records, every unit and kind; empty while Training is closed.</param>
/// <param name="History">The lift's sets; an empty page while Training is closed.</param>
public sealed record MyExerciseHistoryResult(
    bool IsAllowed,
    string AccessReason,
    Guid ExerciseId,
    string ExerciseName,
    bool IsOwnExercise,
    IReadOnlyList<ClientPersonalRecordView> Records,
    ExerciseHistoryPage History);

public sealed record TrainingCommandResult(
    TrainingCommandStatus Status,
    ProgramTemplateVersionView? TemplateVersion = null,
    TrainingMesocycleView? Mesocycle = null,
    SavedSessionView? SavedSession = null,
    WorkoutExecutionView? WorkoutExecution = null,
    WorkoutSetSaveView? SetSave = null,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    string? Code = null,
    string? Message = null,
    ProgramDraftSaveView? Draft = null,
    FinishedProgramsVisibilityView? FinishedPrograms = null,
    LiftWeightsAppliedView? LiftWeights = null,
    OwnWorkoutView? OwnWorkout = null,
    HouseProgramListingView? HouseListing = null,
    HouseProgramStartedView? HouseProgramStarted = null,
    ClientWorkoutDetailResult? WorkoutDetail = null,
    WorkoutRoutineView? Routine = null,
    WorkoutRoutinesView? Routines = null,
    StarterView? Starter = null,
    HouseProgramStoppedView? HouseProgramStopped = null);

public enum TrainingCommandStatus
{
    Success = 1,
    NotFound = 2,
    Forbidden = 3,
    Invalid = 4,
    Conflict = 5,
}
