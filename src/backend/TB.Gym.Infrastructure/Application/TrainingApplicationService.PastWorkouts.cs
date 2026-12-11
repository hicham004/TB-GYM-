using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A past workout's page (the trainee fix plan's T9a, ADR 0042): one of the signed-in client's workouts, running or
/// finished, a program's or one of their own, with its summary and what they may do with it now (T9b adds remove and
/// correct). It reuses the player's reads, so the page shows what the player showed.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    public async Task<ClientWorkoutDetailResult?> GetMyWorkoutAsync(
        Guid workoutExecutionId,
        int notesSkip,
        CancellationToken cancellationToken)
    {
        // Another person's, another workspace's (the tenant filter) and a discarded or removed one answer as missing alike.
        var client = await FindSelfClientAsync(cancellationToken);
        var execution = client is null
            ? null
            : await dbContext.WorkoutExecutions.AsNoTracking()
                .Include(item => item.Exercises).ThenInclude(item => item.Sets)
                .AsSplitQuery()
                .SingleOrDefaultAsync(
                    item => item.Id == workoutExecutionId &&
                            item.ClientProfileId == client.Id &&
                            item.RemovedAtUtc == null,
                    cancellationToken);
        if (client is null || execution is null)
        {
            return null;
        }

        var access = await GetTrainingAccessAsync(client.Id, cancellationToken);
        if (!access.IsAllowed)
        {
            return new ClientWorkoutDetailResult(
                false, access.Reason.ToString(), null, null, null, null, null, null, ClientWorkoutActionsView.None, null);
        }

        var skip = Math.Max(0, notesSkip);
        var summary = await BuildFinishSummaryAsync(execution, new RecordReader(client, access), cancellationToken);
        var running = execution.Status == WorkoutExecutionStatus.InProgress;
        if (execution.IsOwn)
        {
            var (own, hasMoreNotes) = await ReadOwnWorkoutAsync(execution, skip, cancellationToken);
            return new ClientWorkoutDetailResult(
                true,
                access.Reason.ToString(),
                null,
                own,
                // A coach's workout names its session's program (TRN-038); any other workout of one's own has none.
                own.Source?.ProgramName,
                execution.StartedOn,
                null,
                summary,
                // Running, it is logged, finished or discarded; finished, it is removed or its logged sets corrected (T9b).
                new ClientWorkoutActionsView(running, running, running, !running, !running),
                hasMoreNotes ? skip + WorkoutNote.NewestRead : null);
        }

        var blockId = execution.MesocycleId!.Value;
        var program = await dbContext.TrainingMesocycles.AsNoTracking()
            .Where(item => item.Id == blockId)
            .Select(item => new { item.Name, item.Status, item.EnrollmentId })
            .SingleAsync(cancellationToken);
        var detail = (await ReadWorkoutDetailsAsync([execution.Id], skip, cancellationToken, clientRead: true)).Single();
        var calendar = await CalendarAsync(cancellationToken);
        // Where the coach keeps finished programs back (TRN-031), a finished or stopped program's workout shows what was
        // done and nothing the coach wrote into it, or this page would undo that choice.
        var keptBack = (program.Status == MesocycleStatus.Cancelled ||
                        await dbContext.TrainingMesocycles.AsNoTracking()
                            .Where(item => item.Id == blockId)
                            .Where(FinishedBy(calendar.Today))
                            .AnyAsync(cancellationToken)) &&
                       !(await ReadFinishedProgramsVisibilityAsync(client.Id, cancellationToken)).CanSeeFinishedPrograms;
        // A coach's client only reads the page; in the house a running program's workout is logged while its plan
        // grants it and finished whenever (TRN-034).
        var actions = !calendar.IsHouse || !running
            ? ClientWorkoutActionsView.None
            : new ClientWorkoutActionsView(
                !await HouseProgramPlanClosedAsync(program.EnrollmentId, cancellationToken),
                true,
                false,
                false,
                false);
        return new ClientWorkoutDetailResult(
            true,
            access.Reason.ToString(),
            keptBack ? WithoutPrescription(detail.Workout) : detail.Workout,
            null,
            program.Name,
            execution.StartedOn,
            execution.ScheduledDateSnapshot,
            summary,
            actions,
            detail.HasMoreNotes ? skip + WorkoutNote.NewestRead : null);
    }

    /// <summary>
    /// A program's workout with what was done alone (TRN-031): no prescribed numbers or weight choice, no share of a max
    /// (STR-024), no coach's notes, no approved swaps, no weight note and no program's copy of how to do a lift. The
    /// workout's notes stay, as history keeps them.
    /// </summary>
    private static ClientWorkoutView WithoutPrescription(ClientWorkoutView workout) =>
        workout with
        {
            CoachNotes = null,
            Exercises =
            [
                .. workout.Exercises.Select(exercise => exercise with
                {
                    Alternatives = [],
                    CoachNotes = null,
                    WeightNote = null,
                    Instructions = null,
                    Sets =
                    [
                        .. exercise.Sets.Select(set => set with
                        {
                            PrescribedRepetitionsMinimum = null,
                            PrescribedRepetitionsMaximum = null,
                            PrescribedLoad = null,
                            PrescribedLoadUnit = null,
                            LoadStrategy = null,
                            LoadStep = null,
                            PrescribedTargetRpe = null,
                            PrescribedTargetRir = null,
                            RestSeconds = null,
                            Tempo = null,
                            CoachNotes = null,
                            MaxShare = null,
                        }),
                    ],
                }),
            ],
        };
}
