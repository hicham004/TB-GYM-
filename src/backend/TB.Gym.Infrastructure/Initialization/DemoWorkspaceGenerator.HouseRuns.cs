using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Training;
using static TB.Gym.Infrastructure.Initialization.DemoStepFailedException;
using static TB.Gym.Infrastructure.Initialization.DemoWorkspaceCast;

namespace TB.Gym.Infrastructure.Initialization;

/// <summary>
/// The house's people for phase C (the trainee fix plan's CX46a): a program run to its end and a second plan, a program's
/// last session due, a program stopped, Pro on a rest day, a workout left open under a plan the house cancelled, a lift
/// stalled, Day A tried, the starter's last session due and the starter finished. Each story is told through the same
/// services as T24a's, on the demo's clock and counted back from the build day, so its state holds whatever the weekday.
/// A program a trainee starts falls on the weekdays they chose (TRN-044): each Pro story chooses the start day's weekday
/// and the one three days on, where Strength Base 1 writes its Day A and Day B, so its days hold every week.
/// </summary>
internal sealed partial class DemoWorkspaceGenerator
{
    /// <summary>
    /// Pro booked 40 days ago and Strength Base 1 run to its end on its days, the last session 16 days ago, under a plan
    /// whose last day was 6 days ago; then a second Pro, asked for and booked 2 days ago, with nothing started under it.
    /// Its days are the weekdays of five and two days ago, so a run started today waits two days for its Day A.
    /// </summary>
    private void PlanProgramDone(DemoHouseTraineeState state)
    {
        const int booked = -40;
        PlanStrengthBase(state, booked, sessionsDone: 8);
        PlanProBooking(state, -2);
    }

    /// <summary>
    /// Pro booked 24 days ago and Strength Base 1's seven sessions done on their days: week 4's Day B, its last, falls today
    /// on the weekday chosen as today's (the lead's call L299).
    /// </summary>
    private void PlanProgramLastDay(DemoHouseTraineeState state) => PlanStrengthBase(state, -24, sessionsDone: 7);

    /// <summary>
    /// Pro booked 5 days ago, Strength Base 1's Day A that day and Day B two days ago, then Stop yesterday (TRN-041): Pro
    /// with no program, and Strength Base 1 able to start again from week 1 until the day after tomorrow.
    /// </summary>
    private void PlanProgramStopped(DemoHouseTraineeState state)
    {
        PlanStrengthBase(state, -5, sessionsDone: 2);
        timeline.At(calendar.At(-1, 10, 0), $"{state.Name}: stops Strength Base 1", () => StopHouseProgramAsync(state));
    }

    /// <summary>
    /// Pro booked 6 days ago, Strength Base 1's week 1 done; its days are tomorrow's weekday and the one three days after,
    /// so today is a rest day on every weekday and week 2's Day A is tomorrow. Since MP4c also two weigh-ins, a target
    /// worked out two days ago and the meal plan of the house's shelf closest to it started yesterday, so a copy shows a
    /// plan a trainee picked running (NUT-021). Not Sami's story: the live journeys read his Food's own numbers.
    /// </summary>
    private void PlanProRestDay(DemoHouseTraineeState state)
    {
        PlanStrengthBase(state, -6, sessionsDone: 2);
        PlanWeighIns(state, HousePickWeighIns);
        timeline.At(calendar.At(-2, 20, 0), $"{state.Name}: works the target out", () => WorkOutTargetAsync(state, HousePickBody));
        timeline.At(calendar.At(-1, 20, 30), $"{state.Name}: starts the closest meal plan", () => StartClosestMealPlanAsync(state));
    }

    /// <summary>
    /// Pro booked 12 days ago, Strength Base 1's week 1 and week 2's Day A done; week 2's Day B started on its day, two days
    /// ago, with its first set logged and never finished; then the house's owner cancels the plan yesterday with a sample
    /// reason (the lead's call L298). Back on Free, the block holds its days under a plan that no longer grants, and the
    /// workout can only be finished (TRN-040). Finishing it ends nothing: it is not the program's last session.
    /// </summary>
    private void PlanLeftOpen(DemoHouseTraineeState state)
    {
        const int booked = -12;
        PlanStrengthBase(state, booked, sessionsDone: 3);
        timeline.At(calendar.At(booked + 10, 18, 0), $"{state.Name}: Strength Base 1 week 2 Day B, left open", () => LeaveHouseWorkoutOpenAsync(state, "Day B"));
        timeline.At(calendar.At(-1, 10, 0), $"{HouseOwner.FirstName} cancels {state.Name}'s {HouseTierNames.Pro}", () => CancelHousePlanAsync(state, HouseCancelReason));
    }

    /// <summary>
    /// "Just log my workouts", then five workouts of their own, the bench press first in each, then the barbell row and the
    /// overhead press: the bench press reaches 65 kg × 6 in the second and stays there for the three after it, while the
    /// other two go up a step every workout, so the bench press alone has stalled (`LiftStall` 1.0, TRN-048).
    /// </summary>
    private void PlanStalled(DemoHouseTraineeState state)
    {
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        PlanSignUp(state, calendar.At(joined, 13, 0), calendar.At(joined, 13, 5));
        timeline.At(calendar.At(joined, 13, 15), $"{state.Name}: the first run", () => EndFirstRunAsync(state, null, followStarter: false));
        foreach (var (workout, number) in HouseStallWorkouts.Select((workout, number) => (workout, number)))
        {
            timeline.At(calendar.At(workout.Day, 19, 30), $"{state.Name}: workout {number + 1}", () => TrainStalledAsync(state, workout, number));
        }
    }

    /// <summary>
    /// The first run ended with answers and no starter; yesterday Strength Base 1's Day A tried (Q7 (a), CX11a2) and
    /// finished, every set by feel, so the try is used.
    /// </summary>
    private void PlanTriedDayA(DemoHouseTraineeState state)
    {
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        PlanSignUp(state, calendar.At(joined, 17, 0), calendar.At(joined, 17, 5));
        timeline.At(calendar.At(joined, 17, 15), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(TraineeExperience.UnderAYear, null, [DayOfWeek.Tuesday, DayOfWeek.Friday], TraineeGoal.GetStronger),
            followStarter: false));
        timeline.At(calendar.At(-1, 18, 0), $"{state.Name}: tries Strength Base 1's Day A",
            () => TrainHouseSessionAsync(state, "strength-base-1", 1, "Day A", 1.6m));
    }

    /// <summary>
    /// Joined on the Monday three house weeks back and follows the starter on Mondays and on today's weekday: each week's
    /// Day A on its Monday and Day B on today's weekday, a little heavier each week, and this week's Day A on Monday, so
    /// Day B, the starter's last session, is placed today. A Monday has no earlier day in its week: built on one, the days
    /// are Monday and Thursday and week 4's Day A is done the Saturday before (a session done before its day counts,
    /// TRN-039), so `StarterWeek` 2.0 places Day B, the week's one session left, on its first chosen day, today.
    /// </summary>
    private void PlanStarterLastDay(DemoHouseTraineeState state)
    {
        var monday = HouseWeekday == 0;
        var second = monday ? DayOfWeek.Thursday : Weekday(0);
        var secondAfter = monday ? 3 : HouseWeekday;
        PlanStarterFollower(state, second);
        for (var week = 1; week <= 3; week++)
        {
            PlanStarterWeek(state, week, HouseDay(4 - week, 0), HouseDay(4 - week, secondAfter));
        }

        var factor = HouseStarterWeekFactors[3];
        var dayA = monday ? HouseDay(1, 5) : HouseDay(0, 0);
        timeline.At(calendar.At(dayA, 18, 15), $"{state.Name}: Full Body Starter week 4 Day A", () => TrainStarterAsync(state, 4, "Day A", factor));
    }

    /// <summary>
    /// Joined on the Monday four house weeks back, follows the starter on Mondays and Thursdays and does all eight sessions
    /// on their days, a little heavier each week, the last on last week's Thursday: the starter finished.
    /// </summary>
    private void PlanStarterFinished(DemoHouseTraineeState state)
    {
        PlanStarterFollower(state, DayOfWeek.Thursday);
        for (var week = 1; week <= 4; week++)
        {
            PlanStarterWeek(state, week, HouseDay(5 - week, 0), HouseDay(5 - week, 3));
        }
    }

    /// <summary>Signed up on their join week's Monday, the first run ended there following the starter on Mondays and <paramref name="second"/>.</summary>
    private void PlanStarterFollower(DemoHouseTraineeState state, DayOfWeek second)
    {
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        PlanSignUp(state, calendar.At(joined, 7, 20), calendar.At(joined, 7, 25));
        timeline.At(calendar.At(joined, 7, 40), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(TraineeExperience.NeverOrNotForYears, null, [DayOfWeek.Monday, second], TraineeGoal.FeelFitter),
            followStarter: true));
    }

    /// <summary>The starter's week: Day A and Day B on the days given, at the week's weight.</summary>
    private void PlanStarterWeek(DemoHouseTraineeState state, int week, int dayA, int dayB)
    {
        var factor = HouseStarterWeekFactors[week - 1];
        timeline.At(calendar.At(dayA, 18, 15), $"{state.Name}: Full Body Starter week {week} Day A", () => TrainStarterAsync(state, week, "Day A", factor));
        timeline.At(calendar.At(dayB, 18, 15), $"{state.Name}: Full Body Starter week {week} Day B", () => TrainStarterAsync(state, week, "Day B", factor));
    }

    /// <summary>
    /// A Pro story's start: signed up in their join week and the first run ended with the start day's weekday and the one
    /// three days on; Pro booked from an ask on <paramref name="booked"/> as every Pro here is, the sample maxes typed and
    /// Strength Base 1 started that day; then its first <paramref name="sessionsDone"/> sessions done on their days, Day A
    /// on the start day's weekday and Day B three days on, the lifts picked by feel a step heavier each week.
    /// </summary>
    private void PlanStrengthBase(DemoHouseTraineeState state, int booked, int sessionsDone)
    {
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        if (joined >= booked)
        {
            throw new DemoStepFailedException($"{state.Name}: the story", $"Joins on day {joined}, not before booking on day {booked}.");
        }

        PlanSignUp(state, calendar.At(joined, 9, 30), calendar.At(joined, 9, 35));
        timeline.At(calendar.At(joined, 9, 45), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(
                TraineeExperience.OneToThreeYears,
                null,
                [calendar.Day(booked).DayOfWeek, calendar.Day(booked + 3).DayOfWeek],
                TraineeGoal.GetStronger),
            followStarter: false));
        PlanProBooking(state, booked);
        timeline.At(calendar.At(booked, 12, 0), $"{state.Name}: types the maxes", () => TypeMaxesAsync(state));
        timeline.At(calendar.At(booked, 12, 10), $"{state.Name}: starts Strength Base 1", () => StartStrengthBaseAsync(state));
        for (var session = 0; session < sessionsDone; session++)
        {
            var week = session / 2;
            var name = session % 2 == 0 ? "Day A" : "Day B";
            var feel = 1.6m + (0.1m * week);
            timeline.At(
                calendar.At(booked + (7 * week) + (session % 2 == 0 ? 0 : 3), 18, 0),
                $"{state.Name}: Strength Base 1 week {week + 1} {name}",
                () => TrainProAsync(state, name, feel));
        }
    }

    /// <summary>
    /// The program's session the clock's day holds, started as the player starts it and its first set logged at its
    /// weight, then left: a workout in progress (CX46a's Tony).
    /// </summary>
    private async Task LeaveHouseWorkoutOpenAsync(DemoHouseTraineeState state, string sessionName)
    {
        var actor = TraineeActor(state);
        var label = $"{state.Name}: {sessionName}, left open";
        var workout = await FindHouseWorkoutAsync(state, sessionName, label);
        var started = await As<ITrainingApplicationService, TrainingCommandResult>(
            actor,
            (service, token) => service.StartWorkoutAsync(workout.SessionId, token));
        var execution = Require(started.WorkoutExecution, started.Status == TrainingCommandStatus.Success, $"{label}: start", started);
        workout = await FindHouseWorkoutAsync(state, sessionName, label);
        var set = workout.Exercises[0].Sets.OrderBy(item => item.Position).First();
        clock.Advance(TimeSpan.FromMinutes(11));
        var (version, load) = (execution.Version, set.PrescribedLoad);
        var saved = await As<ITrainingApplicationService, TrainingCommandResult>(
            actor,
            (service, token) => service.RecordSetActualAsync(
                execution.Id,
                set.PerformanceId!.Value,
                new RecordSetActualRequest(
                    set.PrescribedRepetitionsMaximum ?? 5,
                    load,
                    load is null ? null : TrainingLoadUnit.Kilogram,
                    7m,
                    Rir: null,
                    IsCompleted: true,
                    ClientNote: null,
                    version),
                token));
        Require(saved.SetSave, saved.Status == TrainingCommandStatus.Success, $"{label}: the first set", saved);
        tally.HouseSets++;
    }

    /// <summary>The house's owner cancels the trainee's paid plan from their page with a reason, as Service &amp; access does (SUB-006).</summary>
    private async Task CancelHousePlanAsync(DemoHouseTraineeState state, string reason)
    {
        var label = $"{HouseOwner.FirstName} cancels {state.Name}'s plan";
        var (profileId, enrollmentId) = (state.ProfileId, state.EnrollmentId);
        var overview = await As<ICommercialApplicationService, ClientCommercialOverview?>(
            HouseOwnerActor,
            (service, token) => service.GetClientOverviewAsync(profileId, token));
        var plan = Require(overview, overview is not null, label, state.Name).Enrollments.Single(item => item.Id == enrollmentId);
        var result = await As<ICommercialApplicationService, CommercialCommandResult>(
            HouseOwnerActor,
            (service, token) => service.CancelAsync(plan.Id, new ChangeEnrollmentStatusRequest(reason, plan.Version), token));
        Require(result.Status == CommercialCommandStatus.Success, label, result);
    }

    /// <summary>Stop on the trainee's running program, as Programs' Stop sends it: the running program's own version (TRN-041).</summary>
    private async Task StopHouseProgramAsync(DemoHouseTraineeState state)
    {
        var actor = TraineeActor(state);
        var label = $"{state.Name}: stop Strength Base 1";
        var shelf = await As<ITrainingApplicationService, HouseProgramsView?>(actor, (service, token) => service.GetHouseProgramsAsync(token));
        var running = Require(shelf?.Running, shelf?.Running?.ProgramId == state.ProgramId, label, (object?)shelf ?? state.Name);
        var result = await As<ITrainingApplicationService, TrainingCommandResult>(
            actor,
            (service, token) => service.StopHouseProgramAsync(running.ProgramId, new StopHouseProgramRequest(running.Version), token));
        Require(result.Status == TrainingCommandStatus.Success, label, result);
    }

    /// <summary>A workout of their own: the bench press, the barbell row and the overhead press, three sets of six each at the day's weights.</summary>
    private async Task TrainStalledAsync(DemoHouseTraineeState state, (int Day, decimal Bench, decimal Row, decimal Press) day, int number)
    {
        var actor = TraineeActor(state);
        var label = $"{state.Name}: workout {number + 1}";
        // In this order: the bench press is the newest workout's first line, the one `LiftStall` reads first.
        (Guid ExerciseId, decimal Load)[] lifts =
        [
            (houseExerciseIds["bench-press"], day.Bench),
            (houseExerciseIds["barbell-row"], day.Row),
            (houseExerciseIds["overhead-press"], day.Press),
        ];
        var loads = lifts.ToDictionary(lift => lift.ExerciseId, lift => lift.Load);
        var started = await As<ITrainingApplicationService, TrainingCommandResult>(
            actor,
            (service, token) => service.StartOwnWorkoutAsync(new StartOwnWorkoutRequest(), token));
        var workout = Require(started.OwnWorkout, started.Status == TrainingCommandStatus.Success, $"{label}: start", started);
        foreach (var (exerciseId, _) in lifts)
        {
            var version = workout.Version;
            var added = await As<ITrainingApplicationService, TrainingCommandResult>(
                actor,
                (service, token) => service.AddOwnWorkoutExerciseAsync(
                    workout.WorkoutExecutionId,
                    new AddOwnWorkoutExerciseRequest(exerciseId, version),
                    token));
            workout = Require(added.OwnWorkout, added.Status == TrainingCommandStatus.Success, $"{label}: add an exercise", added);
        }

        await LogAndFinishAsync(state, workout, label, exerciseId => (3, 6, 6, loads[exerciseId]), name: null);
    }

    /// <summary>
    /// The house's coach gives the Max trainee Strength Base 1's published version from today, as a coach assigns a program
    /// to a client (TRN-011): the Max plan's enrollment, the working maxes the coach types, kilograms rounded to 2.5.
    /// </summary>
    private async Task AssignHouseProgramAsync(DemoHouseTraineeState state)
    {
        var block = housePrograms["strength-base-1"];
        var workingMaxes = HouseMaxWorkingMaxes
            .Select(max => new WorkingMaxSelectionRequest(houseExerciseIds[max.ExerciseKey], StrengthMaxRecordId: null, max.Kilograms, TrainingLoadUnit.Kilogram))
            .ToList();
        var (profileId, enrollmentId, today) = (state.ProfileId, state.EnrollmentId, calendar.DateOf(clock.UtcNow));
        var result = await As<ITrainingApplicationService, TrainingCommandResult>(
            HouseCoachActor,
            (service, token) => service.AssignMesocycleAsync(
                profileId,
                new AssignMesocycleRequest(
                    enrollmentId,
                    block.Version.Id,
                    today,
                    MesocycleKind.Primary,
                    TrainingLoadUnit.Kilogram,
                    2.5m,
                    TrainingLoadRoundingMode.Nearest,
                    workingMaxes,
                    Guid.CreateVersion7()),
                token));
        state.ProgramId = Require(result.Mesocycle, result.Status == TrainingCommandStatus.Success, $"{state.Name}: {block.Program.Name}", result).Id;
    }
}
