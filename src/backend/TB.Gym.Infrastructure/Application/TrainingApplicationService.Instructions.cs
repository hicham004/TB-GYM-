using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// How to do a program's exercises (TRN-012, the trainee fix plan's T7): copied from the library once per program and
/// exercise, the first copy winning, and read back for the lift actually done.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    /// <summary>
    /// Adds, unsaved, the library's instructions of every exercise of the program, prescribed or an approved swap, that
    /// the program holds no copy of yet: all of them for a new program, only those new to it after Edit weeks, Replace
    /// session or Build next block. An exercise with no instructions gets its row too, so a later library edit never
    /// reaches the program.
    /// </summary>
    private async Task AddProgramInstructionsAsync(
        TrainingMesocycle mesocycle,
        bool isNew,
        CancellationToken cancellationToken)
    {
        var lifts = mesocycle.Weeks
            .SelectMany(week => week.Sessions)
            .SelectMany(session => session.Exercises)
            .SelectMany(exercise => exercise.Alternatives.Select(item => item.ExerciseId).Prepend(exercise.ExerciseId))
            .Distinct()
            .ToArray();
        if (lifts.Length == 0)
        {
            return;
        }

        var copied = isNew
            ? []
            : await dbContext.ProgramExerciseInstructions.AsNoTracking()
                .Where(item => item.MesocycleId == mesocycle.Id && lifts.Contains(item.ExerciseId))
                .Select(item => item.ExerciseId)
                .ToListAsync(cancellationToken);
        var missing = lifts.Except(copied).ToArray();
        if (missing.Length == 0)
        {
            return;
        }

        // An archived exercise a program still holds is copied too: the program names it already.
        var texts = await dbContext.Exercises.AsNoTracking()
            .Where(item => missing.Contains(item.Id))
            .Select(item => new { item.Id, item.Instructions })
            .ToListAsync(cancellationToken);
        dbContext.ProgramExerciseInstructions.AddRange(texts.Select(item =>
            ProgramExerciseInstruction.Copy(tenantContext.TenantId, mesocycle.Id, item.Id, item.Instructions)));
    }

    /// <summary>The programs' copies that hold words, by program and exercise; a lift with none is simply absent.</summary>
    private async Task<IReadOnlyDictionary<(Guid MesocycleId, Guid ExerciseId), string>> ReadProgramInstructionsAsync(
        (Guid MesocycleId, Guid ExerciseId)[] lifts,
        CancellationToken cancellationToken)
    {
        if (lifts.Length == 0)
        {
            return new Dictionary<(Guid, Guid), string>();
        }

        var programIds = lifts.Select(item => item.MesocycleId).Distinct().ToArray();
        var exerciseIds = lifts.Select(item => item.ExerciseId).Distinct().ToArray();
        var rows = await dbContext.ProgramExerciseInstructions.AsNoTracking()
            .Where(item => programIds.Contains(item.MesocycleId) &&
                           exerciseIds.Contains(item.ExerciseId) &&
                           item.Text != null)
            .Select(item => new { item.MesocycleId, item.ExerciseId, item.Text })
            .ToListAsync(cancellationToken);
        return rows.ToDictionary(item => (item.MesocycleId, item.ExerciseId), item => item.Text!);
    }

    /// <summary>The lifts a not-yet-started session shows: each prescribed exercise, under its program.</summary>
    private static IEnumerable<(Guid MesocycleId, Guid ExerciseId)> InstructionLifts(Guid mesocycleId, TrainingSession session) =>
        session.Exercises.Select(exercise => (mesocycleId, exercise.ExerciseId));

    /// <summary>The lifts a program's started workout shows: each one actually done, the swapped lift after a swap.</summary>
    private static IEnumerable<(Guid MesocycleId, Guid ExerciseId)> InstructionLifts(WorkoutExecution execution) =>
        execution.MesocycleId is { } mesocycleId
            ? execution.Exercises.Select(exercise => (mesocycleId, exercise.ActualExerciseId))
            : [];
}
