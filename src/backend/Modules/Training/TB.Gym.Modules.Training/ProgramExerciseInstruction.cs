using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

/// <summary>
/// A program's copy of how to do one of its exercises (TRN-012, the trainee fix plan's T7): the library's instructions
/// when the exercise first came into the program, prescribed or as an approved swap. One row per program and exercise,
/// append-only, so the first copy wins and a later library edit never reaches an assigned program. An exercise that had
/// no instructions then keeps none (<see cref="Text"/> null), as its row already stands for it.
/// </summary>
public sealed class ProgramExerciseInstruction : TenantEntity
{
    /// <summary>The library's own limit on an exercise's instructions.</summary>
    public const int MaximumTextLength = 8_000;

    private ProgramExerciseInstruction()
    {
    }

    private ProgramExerciseInstruction(Guid tenantId, Guid mesocycleId, Guid exerciseId, string? text)
        : base(tenantId)
    {
        if (mesocycleId == Guid.Empty || exerciseId == Guid.Empty)
        {
            throw new ArgumentException("A program and an exercise are required.");
        }

        MesocycleId = mesocycleId;
        ExerciseId = exerciseId;
        Text = TrainingText.Optional(text, MaximumTextLength, nameof(text));
    }

    public Guid MesocycleId { get; private set; }

    public Guid ExerciseId { get; private set; }

    public string? Text { get; private set; }

    public static ProgramExerciseInstruction Copy(Guid tenantId, Guid mesocycleId, Guid exerciseId, string? text) =>
        new(tenantId, mesocycleId, exerciseId, text);
}
