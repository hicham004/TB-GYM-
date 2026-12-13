using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Training;
using static TB.Gym.Infrastructure.Initialization.DemoStepFailedException;
using static TB.Gym.Infrastructure.Initialization.DemoWorkspaceCast;

namespace TB.Gym.Infrastructure.Initialization;

/// <summary>
/// The house's person for phase G (the trainee fix plan's CX48a, the lead's call L425): a trainee on Free who logs alone,
/// so a lift's page draws a line with no estimate (D10), Plank its longest hold, the walk its minutes, and Progress lists
/// twelve lifts of thirteen. Told through the same services as T24a's, on the demo's clock and counted back from the
/// build day, so it holds whatever the weekday.
/// </summary>
internal sealed partial class DemoWorkspaceGenerator
{
    /// <summary>
    /// "Just log my workouts", five exercises of their own that evening (the walk in minutes and four lifts), then the four
    /// workouts of <see cref="DemoWorkspaceCast.HouseGymFloorWorkouts"/>, each in the evening of its day.
    /// </summary>
    private void PlanGymFloor(DemoHouseTraineeState state)
    {
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        PlanSignUp(state, calendar.At(joined, 18, 0), calendar.At(joined, 18, 5));
        timeline.At(calendar.At(joined, 18, 15), $"{state.Name}: the first run", () => EndFirstRunAsync(state, null, followStarter: false));
        foreach (var (exercise, index) in HouseGymFloorOwnExercises.Select((exercise, index) => (exercise, index)))
        {
            timeline.At(calendar.At(joined, 20, index), $"{state.Name}: {exercise.Name}, their own", () => AddOwnExerciseAsync(state, exercise));
        }

        foreach (var (workout, number) in HouseGymFloorWorkouts.Select((workout, number) => (workout, number)))
        {
            timeline.At(calendar.At(workout.Day, 20, 30), $"{state.Name}: workout {number + 1}", () => TrainGymFloorAsync(state, workout, number));
        }
    }

    /// <summary>An exercise of their own, named, typed and logged as the cast says (TRN-054), kept by its key.</summary>
    private async Task AddOwnExerciseAsync(DemoHouseTraineeState state, DemoOwnExercise exercise)
    {
        var label = $"{state.Name}: {exercise.Name}, their own";
        var result = await As<IOwnExerciseService, OwnExerciseResult>(
            TraineeActor(state),
            (service, token) => service.AddAsync(new AddOwnExerciseRequest(exercise.Name, exercise.Type, exercise.Logging), token));
        var added = Require(result.Exercise, result.Status == OwnExerciseStatus.Success && result.Exercise?.Logging == exercise.Logging, label, result);
        state.OwnExerciseIds[exercise.Key] = added.ExerciseId;
    }

    /// <summary>
    /// A workout of their own built line by line as the player builds it, each line the house library's exercise or one of
    /// their own by its key, then every set logged as typed and the workout finished.
    /// </summary>
    private async Task TrainGymFloorAsync(DemoHouseTraineeState state, DemoGymFloorWorkout plan, int number)
    {
        var actor = TraineeActor(state);
        var label = $"{state.Name}: workout {number + 1}";
        var started = await As<ITrainingApplicationService, TrainingCommandResult>(
            actor,
            (service, token) => service.StartOwnWorkoutAsync(new StartOwnWorkoutRequest(), token));
        var workout = Require(started.OwnWorkout, started.Status == TrainingCommandStatus.Success, $"{label}: start", started);
        var sets = new Dictionary<Guid, IReadOnlyList<DemoOwnSet>>();
        foreach (var line in plan.Lines)
        {
            var exerciseId = state.OwnExerciseIds.TryGetValue(line.ExerciseKey, out var own) ? own : houseExerciseIds[line.ExerciseKey];
            sets[exerciseId] = line.Sets;
            var version = workout.Version;
            var added = await As<ITrainingApplicationService, TrainingCommandResult>(
                actor,
                (service, token) => service.AddOwnWorkoutExerciseAsync(
                    workout.WorkoutExecutionId,
                    new AddOwnWorkoutExerciseRequest(exerciseId, version),
                    token));
            workout = Require(added.OwnWorkout, added.Status == TrainingCommandStatus.Success, $"{label}: add an exercise", added);
        }

        await LogSetsAndFinishAsync(state, workout, label, exerciseId => sets[exerciseId]);
    }

    /// <summary>
    /// <see cref="LogAndFinishAsync"/>'s sibling for sets planned one by one (CX48a): it adds each exercise's sets up to the
    /// plan's count, then logs each as typed through the set route, reps with a weight or none, a hold's seconds with a
    /// weight or none, or a walk's whole minutes as seconds (TRN-055, as CX36a2 built it), no effort, and finishes the
    /// workout. A weighted set first makes kilograms the account's unit, as the player's "kg or lb?" does.
    /// </summary>
    private async Task LogSetsAndFinishAsync(
        DemoHouseTraineeState state,
        OwnWorkoutView workout,
        string label,
        Func<Guid, IReadOnlyList<DemoOwnSet>> plan)
    {
        var actor = TraineeActor(state);
        var workoutId = workout.WorkoutExecutionId;
        var version = workout.Version;
        clock.Advance(TimeSpan.FromMinutes(5));
        foreach (var performanceId in workout.Exercises.OrderBy(exercise => exercise.Position).Select(exercise => exercise.PerformanceId).ToList())
        {
            var exercise = workout.Exercises.Single(item => item.PerformanceId == performanceId);
            var planned = plan(exercise.ExerciseId);
            while (exercise.Sets.Count < planned.Count)
            {
                var asOf = version;
                var added = await As<ITrainingApplicationService, TrainingCommandResult>(
                    actor,
                    (service, token) => service.AddOwnWorkoutSetAsync(workoutId, performanceId, new OwnWorkoutSetRequest(asOf), token));
                workout = Require(added.OwnWorkout, added.Status == TrainingCommandStatus.Success, $"{label}: add a set", added);
                version = workout.Version;
                exercise = workout.Exercises.Single(item => item.PerformanceId == performanceId);
            }

            if (planned.Any(set => set.Kilograms is not null))
            {
                await ChooseKilogramsAsync(state);
            }

            var sets = exercise.Sets.OrderBy(set => set.Position).ToList();
            for (var index = 0; index < sets.Count; index++)
            {
                var set = planned[index];
                // The set's own time, or a lift's, then the rest after it.
                clock.Advance(TimeSpan.FromSeconds((set.Seconds ?? 40) + 60));
                var asOf = version;
                var saved = await As<ITrainingApplicationService, TrainingCommandResult>(
                    actor,
                    (service, token) => service.RecordSetActualAsync(
                        workoutId,
                        sets[index].PerformanceId,
                        new RecordSetActualRequest(
                            set.Repetitions,
                            set.Kilograms,
                            set.Kilograms is null ? null : TrainingLoadUnit.Kilogram,
                            Rpe: null,
                            Rir: null,
                            IsCompleted: true,
                            ClientNote: null,
                            asOf,
                            DurationSeconds: set.Seconds),
                        token));
                version = Require(saved.SetSave, saved.Status == TrainingCommandStatus.Success, $"{label}: a set", saved).ExecutionVersion;
                tally.HouseSets++;
            }
        }

        clock.Advance(TimeSpan.FromMinutes(3));
        var finishedAt = version;
        var completed = await As<ITrainingApplicationService, TrainingCommandResult>(
            actor,
            (service, token) => service.CompleteWorkoutAsync(workoutId, new CompleteWorkoutRequest(finishedAt), token));
        Require(completed.Status == TrainingCommandStatus.Success, $"{label}: finish", completed);
        tally.HouseWorkouts++;
    }
}
