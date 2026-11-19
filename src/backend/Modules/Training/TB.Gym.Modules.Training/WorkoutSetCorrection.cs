using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

/// <summary>
/// What a logged set held before a correction (TRN-008, ADR 0042, the trainee fix plan's T9b): the old reps, weight with
/// its unit and effort, who corrected it and when. Only the database writes it, from the set's own change, and it is
/// append-only, so the first numbers a trainee logged are never lost.
/// </summary>
public sealed class WorkoutSetCorrection : TenantEntity
{
    private WorkoutSetCorrection()
    {
    }

    public Guid WorkoutExecutionId { get; private set; }

    public Guid WorkoutSetPerformanceId { get; private set; }

    public int? PreviousRepetitions { get; private set; }

    public decimal? PreviousLoad { get; private set; }

    public TrainingLoadUnit? PreviousLoadUnit { get; private set; }

    public decimal? PreviousRpe { get; private set; }

    public DateTimeOffset CorrectedAtUtc { get; private set; }

    public Guid CorrectedByUserId { get; private set; }
}
