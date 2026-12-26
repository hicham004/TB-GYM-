using System.Globalization;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Notifications;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Progress;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using static TB.Gym.Infrastructure.Initialization.DemoStepFailedException;
using static TB.Gym.Infrastructure.Initialization.DemoWorkspaceCast;

namespace TB.Gym.Infrastructure.Initialization;

/// <summary>
/// The house's trainees (the trainee fix plan's T24a item 2): each signs up through the public door, the form and then
/// the link in the email, on the demo's clock; each who gets a place gives the first run's answers and ends it, so opens
/// on Today, and then lives the story <see cref="DemoHouseStory"/> names (the one confirmed on a full week waits). Days and weeks are the house's: Asia/Beirut, from Monday.
/// The full ring and the dinner face need a workout on an earlier day of this house week, which its first day has not:
/// a demo built on a Monday says so in its summary.
/// </summary>
internal sealed partial class DemoWorkspaceGenerator
{
    private readonly List<DemoHouseTraineeState> houseStates = [];

    /// <summary>
    /// Today's workouts, planned after everyone's sign-up: a demo built just after midnight has every "earlier today"
    /// step at 00:01, run in the order planned, and a workout first could walk the clock to real now before a form
    /// could age its three seconds.
    /// </summary>
    private readonly List<(DateTimeOffset At, string Step, Func<Task> Run)> houseWorkoutsToday = [];

    /// <summary>Today's place in the house week: 0 on Monday, 6 on Sunday.</summary>
    private int HouseWeekday => ((int)calendar.Today.DayOfWeek + 6) % 7;

    /// <summary>A day of an earlier house week (0 this one), <paramref name="weekday"/> days after its Monday.</summary>
    private int HouseDay(int weeksAgo, int weekday) => -HouseWeekday - (7 * weeksAgo) + weekday;

    private void PlanHouseTrainees()
    {
        tally.HouseWeekFirstDay = HouseWeekday == 0;
        var opensIn = people.HouseTrainees.Max(trainee => trainee.JoinWeeksAgo);
        timeline.At(calendar.At(HouseDay(opensIn, 0), 7, 0), "the house opens its sign-up",
            () => SetHouseSettingAsync(HouseSetting.SignUpsPerWeek, HouseSignUpsPerWeek));

        foreach (var (trainee, index) in people.HouseTrainees.Select((trainee, index) => (trainee, index)))
        {
            var state = new DemoHouseTraineeState(
                trainee,
                calendar.Today.AddYears(-trainee.Age).AddDays(-(41 * (index + 2) % 300)),
                $"+961 71 {100 + index} {200 + index}");
            houseStates.Add(state);
            switch (trainee.Story)
            {
                case DemoHouseStory.JoinedToday: PlanJoinedToday(state); break;
                case DemoHouseStory.StartsToday: PlanStartsToday(state); break;
                case DemoHouseStory.WeekDone: PlanWeekDone(state); break;
                case DemoHouseStory.RestDay: PlanRestDay(state); break;
                case DemoHouseStory.LogsAlone: PlanLogsAlone(state); break;
                case DemoHouseStory.Pro: PlanPro(state); break;
                case DemoHouseStory.Max: PlanMax(state); break;
                case DemoHouseStory.AskSent: PlanAskSent(state); break;
                case DemoHouseStory.Waiting: PlanWaiting(state); break;
                case DemoHouseStory.Cohort: PlanCohort(state, index); break;
                case DemoHouseStory.ProgramDone: PlanProgramDone(state); break;
                case DemoHouseStory.ProgramLastDay: PlanProgramLastDay(state); break;
                case DemoHouseStory.ProgramStopped: PlanProgramStopped(state); break;
                case DemoHouseStory.ProRestDay: PlanProRestDay(state); break;
                case DemoHouseStory.LeftOpen: PlanLeftOpen(state); break;
                case DemoHouseStory.Stalled: PlanStalled(state); break;
                case DemoHouseStory.TriedDayA: PlanTriedDayA(state); break;
                case DemoHouseStory.StarterLastDay: PlanStarterLastDay(state); break;
                case DemoHouseStory.StarterFinished: PlanStarterFinished(state); break;
                case DemoHouseStory.GymFloor: PlanGymFloor(state); break;
            }
        }

        foreach (var (at, step, run) in houseWorkoutsToday)
        {
            timeline.At(at, step, run);
        }

        // The house's people read their notices when Atlas's do (R5.1c), so only the last three days stay new.
        timeline.At(calendar.At(-3, 21, 5), "the house reads its notifications", ReadHouseNotificationsAsync);
    }

    /// <summary>Joined today, the answers given and the starter followed from tomorrow, its first session's day.</summary>
    private void PlanJoinedToday(DemoHouseTraineeState state)
    {
        PlanSignUp(state, calendar.EarlierToday(TimeSpan.FromMinutes(150)), calendar.EarlierToday(TimeSpan.FromMinutes(145)));
        timeline.At(calendar.EarlierToday(TimeSpan.FromMinutes(135)), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(TraineeExperience.NeverOrNotForYears, null, [Weekday(1), Weekday(4)], TraineeGoal.FeelFitter),
            followStarter: true));
    }

    /// <summary>Joined yesterday and follows the starter from today: Day A is due, nothing logged (START).</summary>
    private void PlanStartsToday(DemoHouseTraineeState state)
    {
        PlanSignUp(state, calendar.At(-1, 19, 0), calendar.At(-1, 19, 5));
        timeline.At(calendar.At(-1, 19, 15), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(TraineeExperience.UnderAYear, null, [Weekday(0), Weekday(3)], TraineeGoal.BuildMuscle),
            followStarter: true));
    }

    /// <summary>
    /// The starter's week 1: joined on this house week's Monday, Day A that evening and Day B, the week's last session,
    /// this morning, so the week is done today (CX14b's "Week 1 done.", CX14c's full ring). On a Monday Day A is done this
    /// morning instead.
    /// </summary>
    private void PlanWeekDone(DemoHouseTraineeState state)
    {
        if (HouseWeekday == 0)
        {
            PlanSignUp(state, calendar.EarlierToday(TimeSpan.FromMinutes(240)), calendar.EarlierToday(TimeSpan.FromMinutes(235)));
            timeline.At(calendar.EarlierToday(TimeSpan.FromMinutes(230)), $"{state.Name}: the first run", () => EndFirstRunAsync(
                state,
                new FirstRunAnswers(TraineeExperience.NeverOrNotForYears, null, [DayOfWeek.Monday, DayOfWeek.Thursday], TraineeGoal.LoseFat),
                followStarter: true));
            houseWorkoutsToday.Add((calendar.EarlierToday(TimeSpan.FromMinutes(200)), $"{state.Name}: Day A", () => TrainStarterAsync(state, 1, "Day A", 1m)));
            return;
        }

        var monday = HouseDay(0, 0);
        PlanSignUp(state, calendar.At(monday, 7, 30), calendar.At(monday, 7, 35));
        timeline.At(calendar.At(monday, 7, 45), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(TraineeExperience.NeverOrNotForYears, null, [DayOfWeek.Monday, Weekday(0)], TraineeGoal.LoseFat),
            followStarter: true));
        timeline.At(calendar.At(monday, 18, 30), $"{state.Name}: Day A", () => TrainStarterAsync(state, 1, "Day A", 1m));
        houseWorkoutsToday.Add((calendar.EarlierToday(TimeSpan.FromMinutes(180)), $"{state.Name}: Day B", () => TrainStarterAsync(state, 1, "Day B", 1m)));
    }

    /// <summary>
    /// The starter's week 2: joined last house week's Monday and did its week 1 there; this week Day A on Monday and Day
    /// B tomorrow, so today is a rest day after a session (CX18's dinner face). On a Sunday both were done earlier in the
    /// week; on a Monday Day A is due today. With three days of Food's log before today (CX17a).
    /// </summary>
    private void PlanRestDay(DemoHouseTraineeState state)
    {
        var joined = HouseDay(1, 0);
        var second = HouseWeekday is >= 1 and <= 5 ? Weekday(1) : DayOfWeek.Thursday;
        var secondAfter = ((int)second + 6) % 7;
        PlanSignUp(state, calendar.At(joined, 7, 0), calendar.At(joined, 7, 5));
        timeline.At(calendar.At(joined, 7, 15), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(TraineeExperience.UnderAYear, null, [DayOfWeek.Monday, second], TraineeGoal.FeelFitter),
            followStarter: true));
        timeline.At(calendar.At(joined, 18, 0), $"{state.Name}: week 1 Day A", () => TrainStarterAsync(state, 1, "Day A", 1.1m));
        timeline.At(calendar.At(joined + secondAfter, 18, 0), $"{state.Name}: week 1 Day B", () => TrainStarterAsync(state, 1, "Day B", 1.1m));
        if (HouseWeekday >= 1)
        {
            timeline.At(calendar.At(HouseDay(0, 0), 18, 0), $"{state.Name}: week 2 Day A", () => TrainStarterAsync(state, 2, "Day A", 1.15m));
        }

        if (HouseWeekday == 6)
        {
            timeline.At(calendar.At(HouseDay(0, secondAfter), 18, 0), $"{state.Name}: week 2 Day B", () => TrainStarterAsync(state, 2, "Day B", 1.15m));
        }

        foreach (var (day, hour, foodKey, grams) in HouseFoodLog)
        {
            timeline.At(calendar.At(day, hour, 30), $"{state.Name}: Food's log", () => LogHouseFoodAsync(state, foodKey, grams));
        }
    }

    /// <summary>
    /// No program: "Just log my workouts", an exercise of their own, then workouts of their own every two or three days
    /// over three weeks. The first three are saved as routines, and the rest start from them, a little heavier each round,
    /// which makes records (T12a). Since the trainee fix plan's CX46a six more exercises of their own, one every three
    /// days, so they hold both of Free's limits, three routines of three and seven exercises of seven (D9, D4).
    /// </summary>
    private void PlanLogsAlone(DemoHouseTraineeState state)
    {
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        PlanSignUp(state, calendar.At(joined, 12, 0), calendar.At(joined, 12, 5));
        timeline.At(calendar.At(joined, 12, 15), $"{state.Name}: the first run", () => EndFirstRunAsync(state, null, followStarter: false));
        timeline.At(calendar.At(joined, 20, 0), $"{state.Name}: an exercise of their own", () => AddOwnExerciseAsync(state));
        foreach (var (name, index) in HouseMoreOwnExercises.Select((name, index) => (name, index)))
        {
            timeline.At(calendar.At(joined + 2 + (3 * index), 21, 0), $"{state.Name}: {name}, their own", () => AddOwnExerciseAsync(state, name));
        }

        var number = 0;
        for (var day = joined + 1; day <= -1; day += number % 2 == 0 ? 3 : 2)
        {
            var workout = number++;
            timeline.At(calendar.At(day, 19, workout), $"{state.Name}: workout {workout + 1}", () => TrainAloneAsync(state, workout));
        }
    }

    /// <summary>
    /// Pro from an ask: the Whish number filled for the ask alone, the money said sent, the plan booked with its exact
    /// receipt, the maxes typed and Strength Base 1 started ten days ago, so it is in its week 2; weigh-ins over three
    /// weeks and a target worked out (CX39a). The first run answers the start day's weekday and the weekday three days on,
    /// so Start places Day A and Day B on the days the program's own offsets give them (TRN-044, trainee plan CX20a6).
    /// </summary>
    private void PlanPro(DemoHouseTraineeState state)
    {
        const int booked = -10;
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        PlanSignUp(state, calendar.At(joined, 9, 0), calendar.At(joined, 9, 5));
        timeline.At(calendar.At(joined, 9, 15), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(
                TraineeExperience.MoreThanThreeYears,
                null,
                [calendar.Day(booked).DayOfWeek, calendar.Day(booked + 3).DayOfWeek],
                TraineeGoal.GetStronger),
            followStarter: false));
        PlanWeighIns(state, HouseProWeighIns);

        PlanProBooking(state, booked);
        timeline.At(calendar.At(booked, 12, 0), $"{state.Name}: types the maxes", () => TypeMaxesAsync(state));
        timeline.At(calendar.At(booked, 12, 10), $"{state.Name}: starts Strength Base 1", () => StartStrengthBaseAsync(state));
        timeline.At(calendar.At(booked, 18, 0), $"{state.Name}: Strength Base 1 week 1 Day A", () => TrainProAsync(state, "Day A"));
        timeline.At(calendar.At(booked + 1, 20, 0), $"{state.Name}: works the target out", () => WorkOutTargetAsync(state));
        timeline.At(calendar.At(booked + 3, 18, 0), $"{state.Name}: Strength Base 1 week 1 Day B", () => TrainProAsync(state, "Day B"));
        timeline.At(calendar.At(booked + 7, 18, 0), $"{state.Name}: Strength Base 1 week 2 Day A", () => TrainProAsync(state, "Day A"));
    }

    /// <summary>
    /// Pro booked from an ask on a day of its own, as every Pro here is: the Whish number filled for the ask alone, the ask,
    /// the money said sent, the house's coach booking it with its exact receipt, and the Whish number emptied again, so
    /// asks read closed and prices "paying opens soon" once it is done.
    /// </summary>
    private void PlanProBooking(DemoHouseTraineeState state, int booked)
    {
        timeline.At(calendar.At(booked, 8, 30), "the house's Whish number for an ask",
            () => SetHouseSettingAsync(HouseSetting.WhishNumber, HouseWhishNumber));
        timeline.At(calendar.At(booked, 9, 0), $"{state.Name}: asks for {HouseTierNames.Pro}", () => AskForHousePlanAsync(state, HouseTier.ProPlus));
        timeline.At(calendar.At(booked, 9, 40), $"{state.Name}: says the money is sent", () => SayMoneySentAsync(state));
        timeline.At(calendar.At(booked, 11, 0), $"{HouseCoach.FirstName} books {state.Name}'s {HouseTierNames.Pro}", () => BookHousePlanAsync(state, HouseTier.ProPlus));
        timeline.At(calendar.At(booked, 11, 5), "the house's Whish number emptied", () => SetHouseSettingAsync(HouseSetting.WhishNumber, null));
    }

    /// <summary>
    /// Max from an ask, while still on Free once the first run ended (its routes answer 404 on Max): Max's places and
    /// the Whish number filled for the ask, the payment and the booking alone, then emptied, so Max reads closed while
    /// the plan runs. Coached by the house's coach, whom sign-up assigns, and given the house's meal plan.
    /// </summary>
    private void PlanMax(DemoHouseTraineeState state)
    {
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        PlanSignUp(state, calendar.At(joined, 10, 0), calendar.At(joined, 10, 5));
        timeline.At(calendar.At(joined, 10, 15), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(TraineeExperience.UnderAYear, null, [DayOfWeek.Tuesday, DayOfWeek.Friday], TraineeGoal.LoseFat),
            followStarter: false));
        PlanWeighIns(state, HouseMaxWeighIns);

        const int booked = -14;
        timeline.At(calendar.At(booked, 8, 30), "the house's Whish number for an ask",
            () => SetHouseSettingAsync(HouseSetting.WhishNumber, HouseWhishNumber));
        timeline.At(calendar.At(booked, 8, 31), "Max's places for an ask",
            () => SetHouseSettingAsync(HouseSetting.MaxPlaces, HouseMaxPlaces));
        timeline.At(calendar.At(booked, 9, 0), $"{state.Name}: asks for {HouseTierNames.Max}", () => AskForHousePlanAsync(state, HouseTier.Max));
        timeline.At(calendar.At(booked, 9, 30), $"{state.Name}: says the money is sent", () => SayMoneySentAsync(state));
        timeline.At(calendar.At(booked, 10, 30), $"{HouseCoach.FirstName} books {state.Name}'s {HouseTierNames.Max}", () => BookHousePlanAsync(state, HouseTier.Max));
        timeline.At(calendar.At(booked, 10, 35), "Max's places emptied", () => SetHouseSettingAsync(HouseSetting.MaxPlaces, null));
        timeline.At(calendar.At(booked, 10, 36), "the house's Whish number emptied", () => SetHouseSettingAsync(HouseSetting.WhishNumber, null));
        timeline.At(calendar.At(booked, 20, 0), $"{state.Name}: Max's three quick questions", () => AnswerMaxQuestionsAsync(state));
        // A meal plan holds its days from the day it is given, so the house's coach gives it three days ago, as Atlas's
        // coaches do, and it covers today.
        timeline.At(calendar.At(-3, 9, 0), $"{HouseCoach.FirstName} gives {state.Name} a meal plan", () => AssignHouseMealPlanAsync(state));

        // Since the trainee fix plan's CX46a the house's coach also gives Strength Base 1 a week ago, as any coach assigns a
        // program: the program's own days from the day the coach starts it (Assign program never reads a client's chosen
        // days, TRN-044), its four weeks to the Max plan's last day. Day A that day and Day B three days on are done, so
        // week 2's Day A falls today on every weekday (the lead's call L296).
        timeline.At(calendar.At(-7, 8, 0), $"{HouseCoach.FirstName} gives {state.Name} Strength Base 1", () => AssignHouseProgramAsync(state));
        timeline.At(calendar.At(-7, 18, 30), $"{state.Name}: Strength Base 1 week 1 Day A", () => TrainProAsync(state, "Day A"));
        timeline.At(calendar.At(-4, 18, 30), $"{state.Name}: Strength Base 1 week 1 Day B", () => TrainProAsync(state, "Day B"));
    }

    /// <summary>
    /// Max's Today asks three quick questions while the profile is not started (T4b, CX13c), the first run's answers on
    /// Free notwithstanding: the unit goes to the account and the goal and background to the profile through the intake
    /// route, as the card sends them, every other answer as it stands.
    /// </summary>
    private async Task AnswerMaxQuestionsAsync(DemoHouseTraineeState state)
    {
        var actor = TraineeActor(state);
        await ChooseKilogramsAsync(state);
        var read = await As<IClientProfileApplicationService, ClientSelfProfile?>(actor, (service, token) => service.GetSelfAsync(token));
        var profile = Require(read, read is { OnboardingStatus: ClientOnboardingStatus.NotStarted }, $"{state.Name}: Max's three quick questions", (object?)read ?? state.Name);
        var saved = await As<IClientProfileApplicationService, ClientCommandResult>(
            actor,
            (service, token) => service.UpdateSelfAsync(
                new UpdateClientIntakeRequest(
                    profile.FirstName,
                    profile.LastName,
                    profile.PhoneNumber,
                    profile.BirthDate,
                    profile.HeightEnteredValue,
                    profile.HeightEnteredUnit,
                    profile.WorkType,
                    profile.AverageDailySteps,
                    "Under a year",
                    profile.FoodPreferences,
                    profile.FoodAversions,
                    "Lose fat",
                    profile.Allergies,
                    profile.Medications,
                    profile.PreviousInjuries,
                    profile.Version),
                token));
        var after = Require(saved.SelfProfile, saved.Status == ClientCommandStatus.Success, $"{state.Name}: Max's three quick questions", saved);
        Require(after.OnboardingStatus != ClientOnboardingStatus.NotStarted, $"{state.Name}: Max's three quick questions", after.OnboardingStatus);
    }

    /// <summary>On Free with an open ask for Pro, the money said sent after the Whish number was emptied: Needs you holds it.</summary>
    private void PlanAskSent(DemoHouseTraineeState state)
    {
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        PlanSignUp(state, calendar.At(joined, 18, 0), calendar.At(joined, 18, 5));
        timeline.At(calendar.At(joined, 18, 15), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(TraineeExperience.OneToThreeYears, null, [DayOfWeek.Tuesday, DayOfWeek.Saturday], TraineeGoal.BuildMuscle),
            followStarter: false));
        timeline.At(calendar.At(-1, 17, 30), "the house's Whish number for an ask",
            () => SetHouseSettingAsync(HouseSetting.WhishNumber, HouseWhishNumber));
        timeline.At(calendar.At(-1, 18, 0), $"{state.Name}: asks for {HouseTierNames.Pro}", () => AskForHousePlanAsync(state, HouseTier.ProPlus));
        timeline.At(calendar.At(-1, 18, 5), "the house's Whish number emptied", () => SetHouseSettingAsync(HouseSetting.WhishNumber, null));
        timeline.At(calendar.At(-1, 19, 15), $"{state.Name}: says the money is sent", () => SayMoneySentAsync(state));
    }

    /// <summary>
    /// The form sent today while the week has room; then the platform admin sets the week's sign-ups to its joiners, as
    /// the House page keeps it, and the link confirms a sign-up on a full week, which waits for a place (D13).
    /// </summary>
    private void PlanWaiting(DemoHouseTraineeState state)
    {
        PlanForm(state, calendar.EarlierToday(TimeSpan.FromMinutes(125)));
        timeline.At(calendar.EarlierToday(TimeSpan.FromMinutes(115)), "the house's week made full", MakeTheWeekFullAsync);
        timeline.At(calendar.EarlierToday(TimeSpan.FromMinutes(105)), $"{state.Name}: the link in the email", () => FollowSignUpLinkAsync(state));
    }

    /// <summary>An earlier week's joiner (CX23a): the starter from the day they join, Day A that evening, Day B three days on.</summary>
    private void PlanCohort(DemoHouseTraineeState state, int index)
    {
        var joined = HouseDay(state.Trainee.JoinWeeksAgo, state.Trainee.JoinWeekday);
        PlanSignUp(state, calendar.At(joined, 11, index), calendar.At(joined, 11, 5 + index));
        timeline.At(calendar.At(joined, 11, 15 + index), $"{state.Name}: the first run", () => EndFirstRunAsync(
            state,
            new FirstRunAnswers(
                TraineeExperience.NeverOrNotForYears,
                null,
                [calendar.Day(joined).DayOfWeek, calendar.Day(joined + 3).DayOfWeek],
                TraineeGoal.FeelFitter),
            followStarter: true));
        timeline.At(calendar.At(joined, 19, index), $"{state.Name}: Day A", () => TrainStarterAsync(state, 1, "Day A", 0.9m));
        if (state.Trainee.CohortSessions >= 2)
        {
            timeline.At(calendar.At(joined + 3, 19, index), $"{state.Name}: Day B", () => TrainStarterAsync(state, 1, "Day B", 0.9m));
        }
    }

    private void PlanSignUp(DemoHouseTraineeState state, DateTimeOffset formAt, DateTimeOffset linkAt)
    {
        PlanForm(state, formAt);
        timeline.At(linkAt, $"{state.Name}: the link in the email", () => FollowSignUpLinkAsync(state));
    }

    /// <summary>
    /// The form opened, then sent: the status read hands out the stamp the form must age three seconds or more. A form
    /// sent today was opened the evening before, so a demo built just after midnight, whose "earlier today" steps all
    /// fall at 00:01 or at real now with no room to walk the clock, still sends each form well after its stamp.
    /// </summary>
    private void PlanForm(DemoHouseTraineeState state, DateTimeOffset sendAt)
    {
        var openAt = calendar.DateOf(sendAt) == calendar.Today ? calendar.At(-1, 23, 50) : sendAt.AddMinutes(-5);
        timeline.At(openAt, $"{state.Name}: opens the sign-up form", () => OpenSignUpFormAsync(state));
        timeline.At(sendAt, $"{state.Name}: the sign-up form", () => SendSignUpFormAsync(state));
    }

    private void PlanWeighIns(DemoHouseTraineeState state, IReadOnlyList<(int Day, decimal Kilograms)> weighIns)
    {
        foreach (var (day, kilograms) in weighIns)
        {
            timeline.At(calendar.At(day, 7, 15), $"{state.Name}: weigh-in", async () =>
            {
                var result = await As<IProgressApplicationService, ProgressCommandResult>(
                    TraineeActor(state),
                    (service, token) => service.RecordOwnAsync(new RecordBodyweightRequest(kilograms, RecordedMassUnit.Kilogram), token));
                Require(result.Status == ProgressCommandStatus.Success, $"{state.Name}: weigh-in", result);
            });
        }
    }

    /// <summary>The public form as it opens: the status read hands out its stamp.</summary>
    private async Task OpenSignUpFormAsync(DemoHouseTraineeState state)
    {
        var status = await As<ITraineeSignUpService, TraineeSignUpStatusView>(
            DemoActor.Anonymous,
            (service, token) => service.GetStatusAsync(token));
        state.FormStamp = Require(
            status.FormStamp,
            status.Status == TraineeSignUpStatus.Open && status.FormStamp is not null,
            $"{state.Name}: open the sign-up form",
            status);
    }

    /// <summary>
    /// The form sent with the stamp it opened with, longer ago than its floor. Typing it takes its own moment: an earlier
    /// step, a long workout, may have walked the clock past both the opening and the sending, which would then fall at
    /// one instant.
    /// </summary>
    private async Task SendSignUpFormAsync(DemoHouseTraineeState state)
    {
        clock.Advance(TimeSpan.FromSeconds(40));
        var trainee = state.Trainee;
        var stamp = state.FormStamp;
        var legalDocuments = await LegalDocumentsAsync(LegalAudience.Trainee);
        var sent = await As<ITraineeSignUpService, TraineeRegistrationResult>(
            DemoActor.Anonymous,
            (service, token) => service.RegisterAsync(
                new RegisterTraineeRequest(
                    trainee.FirstName,
                    trainee.LastName,
                    trainee.Email,
                    state.BirthDate,
                    stamp,
                    Website: null,
                    legalDocuments),
                token));
        Require(sent.Status == TraineeRegistrationStatus.Created, $"{state.Name}: send the form", sent);
    }

    /// <summary>The link in the email: the password chosen there, and a place taken if the week has one (D13).</summary>
    private async Task FollowSignUpLinkAsync(DemoHouseTraineeState state)
    {
        var legalDocuments = await LegalDocumentsAsync(LegalAudience.Trainee);
        state.UserId = await ConfirmEmailAsync(state.Trainee.Email, legalDocuments, state.Name);
        if (state.Trainee.Story == DemoHouseStory.Waiting)
        {
            tally.HouseWaiting++;
            return;
        }

        var self = await As<IClientProfileApplicationService, ClientSelfProfile?>(
            TraineeActor(state),
            (service, token) => service.GetSelfAsync(token));
        var profile = Require(self, self is { SelfDirected: true }, $"{state.Name}: a place in the house", state.Trainee.Email);
        state.ProfileId = profile.Id;
        tally.HouseTrainees++;
    }

    /// <summary>Ends the first run (CX13a) as its screen does: the answers kept, the starter followed or not, or "Just log my workouts".</summary>
    private async Task EndFirstRunAsync(DemoHouseTraineeState state, FirstRunAnswers? answers, bool followStarter)
    {
        var actor = TraineeActor(state);
        var read = await As<IFirstRunService, FirstRunView?>(actor, (service, token) => service.GetFirstRunAsync(token));
        var run = Require(read, read is { MayRun: true, Ended: false }, $"{state.Name}: open the first run", (object?)read ?? state.Name);
        var ended = await As<IFirstRunService, FirstRunCommandResult>(
            actor,
            (service, token) => service.EndAsync(
                new EndFirstRunRequest(
                    answers,
                    followStarter ? housePrograms["starter"].ListingId : null,
                    StartsOn: null,
                    run.Version,
                    Guid.NewGuid()),
                token));
        Require(ended.Status == FirstRunCommandStatus.Success, $"{state.Name}: end the first run", ended);
    }

    private async Task MakeTheWeekFullAsync()
    {
        var house = await As<IHouseAdminService, HouseAdminView>(
            new DemoActor(platformAdminId, houseTenantId),
            (service, token) => service.GetAsync(token));
        var signUp = Require(house.SignUp, house.SignUp is not null, "the house's week made full", house);
        var joined = signUp.SignUpsThisWeek.ToString(CultureInfo.InvariantCulture);
        Require(signUp.SignUpsThisWeek > 0 && joined != HouseSignUpsPerWeek, "the house's week made full", signUp);
        await SetHouseSettingAsync(HouseSetting.SignUpsPerWeek, joined);
        tally.HouseJoinedThisWeek = signUp.SignUpsThisWeek;
    }

    /// <summary>A coach's workout of the starter (CX11a2): the week's session started as the player starts it, every set logged.</summary>
    private Task TrainStarterAsync(DemoHouseTraineeState state, int week, string sessionName, decimal factor) =>
        TrainHouseSessionAsync(state, "starter", week, sessionName, factor);

    /// <summary>
    /// A coach's workout from a session of a house program (CX11a2): the starter's session of a follower, or a try of a
    /// program's Day A (CX46a), started as the player starts it, every set logged by feel and finished.
    /// </summary>
    private async Task TrainHouseSessionAsync(DemoHouseTraineeState state, string programKey, int week, string sessionName, decimal factor)
    {
        var program = housePrograms[programKey];
        var sessionId = program.SessionId(week, sessionName);
        var started = await As<ITrainingApplicationService, TrainingCommandResult>(
            TraineeActor(state),
            (service, token) => service.StartOwnWorkoutAsync(new StartOwnWorkoutRequest(FromHouseSessionId: sessionId), token));
        var workout = Require(started.OwnWorkout, started.Status == TrainingCommandStatus.Success, $"{state.Name}: start {sessionName}", started);
        var lifts = program.Program.Sessions.Single(session => session.Name == sessionName).Lifts
            .ToDictionary(lift => houseExerciseIds[lift.ExerciseKey]);
        await LogAndFinishAsync(state, workout, $"{state.Name}: {sessionName}", exerciseId =>
        {
            var lift = lifts[exerciseId];
            return (lift.Sets, lift.RepsMinimum, lift.RepsMaximum, HouseLoad(houseExercisesById[exerciseId], factor));
        }, name: null);
    }

    private async Task AddOwnExerciseAsync(DemoHouseTraineeState state)
    {
        var result = await As<IOwnExerciseService, OwnExerciseResult>(
            TraineeActor(state),
            (service, token) => service.AddAsync(new AddOwnExerciseRequest(HouseOwnExercise.Name, HouseOwnExercise.Classification), token));
        state.OwnExerciseId = Require(result.Exercise, result.Status == OwnExerciseStatus.Success, $"{state.Name}: an exercise of their own", result).ExerciseId;
    }

    /// <summary>Another exercise of their own, a strength one by its name alone, as the library sheet adds one (CX46a).</summary>
    private async Task AddOwnExerciseAsync(DemoHouseTraineeState state, string name)
    {
        var result = await As<IOwnExerciseService, OwnExerciseResult>(
            TraineeActor(state),
            (service, token) => service.AddAsync(new AddOwnExerciseRequest(name, ExerciseClassification.Strength), token));
        Require(result.Exercise, result.Status == OwnExerciseStatus.Success, $"{state.Name}: {name}, their own", result);
    }

    /// <summary>
    /// A workout of their own: the first of each routine built exercise by exercise and saved as a routine (T10a), the
    /// next ones started from it, each round a little heavier.
    /// </summary>
    private async Task TrainAloneAsync(DemoHouseTraineeState state, int number)
    {
        var actor = TraineeActor(state);
        var (routineName, keys) = HouseRoutines[number % HouseRoutines.Count];
        var exerciseIds = keys.Select(key => key == HouseOwnExerciseKey ? state.OwnExerciseId : houseExerciseIds[key]).ToList();
        var label = $"{state.Name}: workout {number + 1}";
        OwnWorkoutView workout;
        if (state.RoutineIds.TryGetValue(routineName, out var routineId))
        {
            var started = await As<ITrainingApplicationService, TrainingCommandResult>(
                actor,
                (service, token) => service.StartOwnWorkoutAsync(new StartOwnWorkoutRequest(FromRoutineId: routineId), token));
            workout = Require(started.OwnWorkout, started.Status == TrainingCommandStatus.Success, $"{label}: start {routineName}", started);
        }
        else
        {
            var started = await As<ITrainingApplicationService, TrainingCommandResult>(
                actor,
                (service, token) => service.StartOwnWorkoutAsync(new StartOwnWorkoutRequest(), token));
            workout = Require(started.OwnWorkout, started.Status == TrainingCommandStatus.Success, $"{label}: start", started);
            foreach (var exerciseId in exerciseIds)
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
        }

        // Two and a half per cent heavier every round of the three routines.
        var factor = 1.5m * (1m + (0.025m * (number / HouseRoutines.Count)));
        await LogAndFinishAsync(state, workout, label, exerciseId =>
        {
            var exercise = exerciseId == state.OwnExerciseId ? HouseOwnExercise : houseExercisesById[exerciseId];
            return (3, 6, 10, HouseLoad(exercise, factor));
        }, name: state.RoutineIds.ContainsKey(routineName) ? null : routineName);

        if (!state.RoutineIds.ContainsKey(routineName))
        {
            var saved = await As<ITrainingApplicationService, TrainingCommandResult>(
                actor,
                (service, token) => service.SaveMyRoutineAsync(new SaveWorkoutRoutineRequest(routineName, workout.WorkoutExecutionId), token));
            state.RoutineIds[routineName] = Require(saved.Routine, saved.Status == TrainingCommandStatus.Success, $"{label}: save {routineName}", saved).RoutineId;
        }
    }

    /// <summary>
    /// Logs every set of a workout of one's own, adding sets up to the plan's count, then finishes it. A weighted set
    /// first makes kilograms the account's unit, as the player's "kg or lb?" does the first time (CX01, T4b).
    /// </summary>
    private async Task LogAndFinishAsync(
        DemoHouseTraineeState state,
        OwnWorkoutView workout,
        string label,
        Func<Guid, (int Sets, int RepsMinimum, int RepsMaximum, decimal? Load)> plan,
        string? name)
    {
        var actor = TraineeActor(state);
        var workoutId = workout.WorkoutExecutionId;
        var version = workout.Version;
        clock.Advance(TimeSpan.FromMinutes(6));
        foreach (var performanceId in workout.Exercises.OrderBy(exercise => exercise.Position).Select(exercise => exercise.PerformanceId).ToList())
        {
            var exercise = workout.Exercises.Single(item => item.PerformanceId == performanceId);
            var (setCount, minimum, maximum, load) = plan(exercise.ExerciseId);
            while (exercise.Sets.Count < setCount)
            {
                var asOf = version;
                var added = await As<ITrainingApplicationService, TrainingCommandResult>(
                    actor,
                    (service, token) => service.AddOwnWorkoutSetAsync(workoutId, performanceId, new OwnWorkoutSetRequest(asOf), token));
                workout = Require(added.OwnWorkout, added.Status == TrainingCommandStatus.Success, $"{label}: add a set", added);
                version = workout.Version;
                exercise = workout.Exercises.Single(item => item.PerformanceId == performanceId);
            }

            if (load is not null)
            {
                await ChooseKilogramsAsync(state);
            }

            var sets = exercise.Sets.OrderBy(set => set.Position).ToList();
            for (var index = 0; index < sets.Count; index++)
            {
                var last = index == sets.Count - 1;
                var repetitions = Math.Max(minimum, maximum - index - (last ? 1 : 0));
                clock.Advance(TimeSpan.FromSeconds(load is null ? 75 : 110));
                var asOf = version;
                var saved = await As<ITrainingApplicationService, TrainingCommandResult>(
                    actor,
                    (service, token) => service.RecordSetActualAsync(
                        workoutId,
                        sets[index].PerformanceId,
                        new RecordSetActualRequest(
                            repetitions,
                            load,
                            load is null ? null : TrainingLoadUnit.Kilogram,
                            last ? 8.5m : 7.5m + (index * 0.5m),
                            Rir: null,
                            IsCompleted: true,
                            ClientNote: null,
                            asOf),
                        token));
                version = Require(saved.SetSave, saved.Status == TrainingCommandStatus.Success, $"{label}: a set", saved).ExecutionVersion;
                tally.HouseSets++;
            }
        }

        clock.Advance(TimeSpan.FromMinutes(3));
        var finishedAt = version;
        var completed = await As<ITrainingApplicationService, TrainingCommandResult>(
            actor,
            (service, token) => service.CompleteWorkoutAsync(workoutId, new CompleteWorkoutRequest(finishedAt, name), token));
        Require(completed.Status == TrainingCommandStatus.Success, $"{label}: finish", completed);
        tally.HouseWorkouts++;
    }

    /// <summary>A weight picked by feel: the library's beginner weight times the trainee's, on its plates' grid.</summary>
    private static decimal? HouseLoad(DemoExercise exercise, decimal factor) =>
        exercise.BaseLoad is { } load
            ? Math.Max(exercise.LoadStep, Math.Round(load * factor / exercise.LoadStep, MidpointRounding.AwayFromZero) * exercise.LoadStep)
            : null;

    /// <summary>
    /// The account's unit, the first time a weight is logged: the player asks "kg or lb?" and keeps the first answer as
    /// the account's (CX01, T4b). No service owns it; this is what PUT /api/auth/me/weight-unit does.
    /// </summary>
    private async Task ChooseKilogramsAsync(DemoHouseTraineeState state)
    {
        if (state.KilogramsChosen)
        {
            return;
        }

        await using var scope = services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var user = await users.FindByIdAsync(state.UserId.ToString())
            ?? throw new DemoStepFailedException($"{state.Name}: kg or lb", "The account was not found.");
        user.PreferredWeightUnit = "Kilogram";
        user.WeightUnitChosenAtUtc ??= clock.UtcNow;
        var result = await users.UpdateAsync(user);
        Require(result.Succeeded, $"{state.Name}: kg or lb", result.Errors);
        state.KilogramsChosen = true;
    }

    private async Task LogHouseFoodAsync(DemoHouseTraineeState state, string foodKey, decimal grams)
    {
        var result = await As<INutritionApplicationService, FoodLogResult>(
            TraineeActor(state),
            (service, token) => service.AddOwnFoodLogEntryAsync(
                new AddFoodLogEntryRequest(Guid.NewGuid(), FoodItemVersionId: houseFoodVersionIds[foodKey], Amount: grams),
                token));
        Require(result.Status == NutritionCommandStatus.Success, $"{state.Name}: Food's log", result);
    }

    private async Task AskForHousePlanAsync(DemoHouseTraineeState state, HouseTier tier)
    {
        var result = await As<IHousePlanAskService, HousePlanAskResult>(
            TraineeActor(state),
            (service, token) => service.AskAsync(new AskForHousePlanRequest(houseOffers[tier].OfferId), token));
        state.AskId = Require(result.Ask, result.Status == HousePlanAskStatus.Created, $"{state.Name}: ask for a plan", result).Id;
    }

    private async Task SayMoneySentAsync(DemoHouseTraineeState state)
    {
        var askId = state.AskId;
        var result = await As<IHousePlanAskService, HousePlanAskResult>(
            TraineeActor(state),
            (service, token) => service.SayMoneySentAsync(askId, new HousePlanMoneySentRequest(state.Trainee.DisplayName, state.WhishNumber), token));
        Require(result.Status == HousePlanAskStatus.Changed, $"{state.Name}: the money is sent", result);
    }

    /// <summary>The house's coach books the ask with the plan's exact price in its currency (the receipt rule).</summary>
    private async Task BookHousePlanAsync(DemoHouseTraineeState state, HouseTier tier)
    {
        var plan = houseOffers[tier].Plan;
        var (profileId, askId) = (state.ProfileId, state.AskId);
        var result = await As<IHousePlanAskService, HousePlanAskResult>(
            HouseCoachActor,
            (service, token) => service.BookAsync(profileId, askId, new BookHousePlanAskRequest(plan.Price, Currency, null, Guid.NewGuid()), token));
        var ask = Require(result.Ask, result.Status == HousePlanAskStatus.Changed, $"book {state.Name}'s {plan.Name}", result);
        state.EnrollmentId = ask.Outcome?.EnrollmentId
            ?? throw new DemoStepFailedException($"book {state.Name}'s {plan.Name}", "The booking made no plan.");
    }

    private async Task TypeMaxesAsync(DemoHouseTraineeState state)
    {
        foreach (var (key, kilograms) in HouseProMaxes)
        {
            var exerciseId = houseExerciseIds[key];
            var result = await As<IStrengthApplicationService, StrengthCommandResult>(
                TraineeActor(state),
                (service, token) => service.RecordOwnAsync(new RecordOwnMaxRequest(exerciseId, kilograms, LoadUnit.Kilogram), token));
            Require(result.Status == StrengthCommandStatus.Success, $"{state.Name}: a max", result);
        }
    }

    private async Task StartStrengthBaseAsync(DemoHouseTraineeState state)
    {
        var block = housePrograms["strength-base-1"];
        var result = await As<ITrainingApplicationService, TrainingCommandResult>(
            TraineeActor(state),
            (service, token) => service.StartHouseProgramAsync(
                block.ListingId,
                new StartHouseProgramRequest(block.Version.Id, Guid.NewGuid()),
                token));
        state.ProgramId = Require(
            result.HouseProgramStarted,
            result.Status == TrainingCommandStatus.Success,
            $"{state.Name}: start {block.Program.Name}",
            result).ProgramId;
    }

    /// <summary>
    /// A Strength Base session on its day, the one the clock's day holds, as Atlas's clients train: the main lifts at their
    /// weights, the rest by feel, the library's beginner weights times <paramref name="feelFactor"/>.
    /// </summary>
    private async Task TrainProAsync(DemoHouseTraineeState state, string sessionName, decimal feelFactor = 1.6m)
    {
        var actor = TraineeActor(state);
        var label = $"{state.Name}: {sessionName}";
        var workout = await FindHouseWorkoutAsync(state, sessionName, label);
        var started = await As<ITrainingApplicationService, TrainingCommandResult>(
            actor,
            (service, token) => service.StartWorkoutAsync(workout.SessionId, token));
        var execution = Require(started.WorkoutExecution, started.Status == TrainingCommandStatus.Success, $"{label}: start", started);
        workout = await FindHouseWorkoutAsync(state, sessionName, label);
        var version = execution.Version;
        var lifts = housePrograms["strength-base-1"].Program.Sessions.Single(session => session.Name == sessionName).Lifts
            .ToDictionary(lift => houseExerciseIds[lift.ExerciseKey]);
        clock.Advance(TimeSpan.FromMinutes(8));
        await ChooseKilogramsAsync(state);
        foreach (var exercise in workout.Exercises)
        {
            var lift = lifts[exercise.ActualExerciseId];
            var feel = HouseLoad(houseExercisesById[exercise.ActualExerciseId], feelFactor);
            var sets = exercise.Sets.OrderBy(set => set.Position).ToList();
            for (var index = 0; index < sets.Count; index++)
            {
                var set = sets[index];
                var load = lift.IsMainLift ? set.PrescribedLoad : feel;
                var repetitions = lift.IsMainLift
                    ? set.PrescribedRepetitionsMaximum ?? lift.RepsMaximum
                    : Math.Max(lift.RepsMinimum, lift.RepsMaximum - (2 * index));
                clock.Advance(TimeSpan.FromSeconds(lift.IsMainLift ? 190 : 100));
                var asOf = version;
                var saved = await As<ITrainingApplicationService, TrainingCommandResult>(
                    actor,
                    (service, token) => service.RecordSetActualAsync(
                        execution.Id,
                        set.PerformanceId!.Value,
                        new RecordSetActualRequest(
                            repetitions,
                            load,
                            load is null ? null : TrainingLoadUnit.Kilogram,
                            7m + (index * 0.5m),
                            Rir: null,
                            IsCompleted: true,
                            ClientNote: null,
                            asOf),
                        token));
                version = Require(saved.SetSave, saved.Status == TrainingCommandStatus.Success, $"{label}: a set", saved).ExecutionVersion;
                tally.HouseSets++;
            }
        }

        clock.Advance(TimeSpan.FromMinutes(4));
        var finishedAt = version;
        var completed = await As<ITrainingApplicationService, TrainingCommandResult>(
            actor,
            (service, token) => service.CompleteWorkoutAsync(execution.Id, new CompleteWorkoutRequest(finishedAt), token));
        Require(completed.Status == TrainingCommandStatus.Success, $"{label}: finish", completed);
        tally.HouseWorkouts++;
    }

    private async Task<ClientWorkoutView> FindHouseWorkoutAsync(DemoHouseTraineeState state, string sessionName, string label)
    {
        var today = await As<ITrainingApplicationService, ClientTrainingDayResult>(
            TraineeActor(state),
            (service, token) => service.GetTodayAsync(token));
        var workout = today.Workouts.SingleOrDefault(item => item.MesocycleId == state.ProgramId && item.Name == sessionName);
        return Require(workout, workout is not null, $"{label}: find today's session", today);
    }

    /// <summary>
    /// Pro's numbers (CX39a): the target worked out from a sample height, kind of work and steps, kept as it is; Sami's
    /// sample unless another is given.
    /// </summary>
    private async Task WorkOutTargetAsync(DemoHouseTraineeState state, DemoHouseBody? sample = null)
    {
        var body = sample ?? HouseProBody;
        var result = await As<INutritionApplicationService, OwnTargetResult>(
            TraineeActor(state),
            (service, token) => service.WorkOutOwnTargetAsync(
                new WorkOutOwnTargetRequest(
                    Guid.NewGuid(),
                    body.HeightCentimeters,
                    body.FormulaSex,
                    OccupationActivityType.Seated,
                    body.Steps,
                    WorkoutsPerWeek: 2,
                    OwnTargetGoal.Maintain),
                token));
        Require(result.Status == NutritionCommandStatus.Success, $"{state.Name}: work the target out", result);
    }

    /// <summary>
    /// A Pro trainee starts the meal plan the house's shelf marks closest to their target (MP4c, NUT-021), through the same
    /// read and Start Food will call; no allergen is declared for them, so nothing asks for a yes.
    /// </summary>
    private async Task StartClosestMealPlanAsync(DemoHouseTraineeState state)
    {
        var actor = TraineeActor(state);
        var read = await As<INutritionApplicationService, HouseMealPlanShelfResult>(
            actor,
            (service, token) => service.GetOwnHouseMealPlansAsync(token));
        var shelf = Require(read.Shelf, read.Status == NutritionCommandStatus.Success, $"{state.Name}: the house's meal plans", read);
        var closest = Require(
            shelf.Plans.SingleOrDefault(plan => plan.Closest),
            shelf.TargetCalories is not null,
            $"{state.Name}: the meal plan closest to the target",
            shelf);
        var started = await As<INutritionApplicationService, NutritionCommandResult>(
            actor,
            (service, token) => service.StartOwnHouseMealPlanAsync(closest.ListingId, new StartHouseMealPlanRequest(false), token));
        Require(started.HouseMealPlanStarted, started.Status == NutritionCommandStatus.Success, $"{state.Name}: start {closest.PlanName}", started);
    }

    /// <summary>The house's coach works the Max trainee's target out and gives the house's meal plan from that day.</summary>
    private async Task AssignHouseMealPlanAsync(DemoHouseTraineeState state)
    {
        var body = HouseMaxBody;
        var targets = HouseMaxTargets;
        var today = calendar.DateOf(clock.UtcNow);
        var age = today.Year - state.BirthDate.Year - (today < state.BirthDate.AddYears(today.Year - state.BirthDate.Year) ? 1 : 0);
        var model = await As<INutritionApplicationService, EnergyModelView>(
            HouseCoachActor,
            (service, _) => Task.FromResult(service.GetEnergyModel()));
        int? workouts = model.Version == (int)EnergyModelVersion.Version2 ? 2 : null;
        var profileId = state.ProfileId;
        var target = await As<INutritionApplicationService, NutritionCommandResult>(
            HouseCoachActor,
            (service, token) => service.CalculateTargetsAsync(
                profileId,
                new CalculateNutritionTargetsRequest(
                    MifflinStJeorBmrStrategy.Key,
                    body.Kilograms,
                    body.HeightCentimeters,
                    age,
                    body.FormulaSex,
                    null,
                    OccupationActivityType.Seated,
                    body.Steps,
                    targets.Adjustment,
                    null,
                    targets.ProteinGrams,
                    targets.FatPercentage,
                    true,
                    workouts),
                token));
        var calculation = Require(target.Calculation, target.Status == NutritionCommandStatus.Success, $"{state.Name}: a nutrition target", target);
        var (enrollmentId, calculationId) = (state.EnrollmentId, calculation.Id);
        var assigned = await As<INutritionApplicationService, NutritionCommandResult>(
            HouseCoachActor,
            (service, token) => service.AssignPlanAsync(
                profileId,
                new AssignNutritionPlanRequest(houseMealPlanVersionId, enrollmentId, calculationId, today, false),
                token));
        Require(assigned.ClientPlan, assigned.Status == NutritionCommandStatus.Success, $"{state.Name}: the meal plan", assigned);
    }

    private async Task ReadHouseNotificationsAsync()
    {
        var everyone = new[] { houseOwnerId, houseCoachId }
            .Concat(houseStates.Where(state => state.ProfileId != Guid.Empty).Select(state => state.UserId))
            .Where(userId => userId != Guid.Empty)
            .Distinct();
        foreach (var userId in everyone)
        {
            await As<INotificationApplicationService, NotificationReadAllResult>(
                new DemoActor(userId, houseTenantId),
                (service, token) => service.MarkAllOwnReadAsync(token));
        }
    }

    /// <summary>A weekday counted from today's: 0 today, 1 tomorrow.</summary>
    private DayOfWeek Weekday(int daysOn) => calendar.Day(daysOn).DayOfWeek;

    private DemoActor TraineeActor(DemoHouseTraineeState state) => new(state.UserId, houseTenantId);

    /// <summary>What the demo learns about a house trainee as their story runs.</summary>
    private sealed class DemoHouseTraineeState(DemoHouseTrainee trainee, DateOnly birthDate, string whishNumber)
    {
        public DemoHouseTrainee Trainee { get; } = trainee;

        public string Name => Trainee.FirstName;

        public DateOnly BirthDate { get; } = birthDate;

        /// <summary>The made-up Whish number they say they sent from.</summary>
        public string WhishNumber { get; } = whishNumber;

        public Guid UserId { get; set; }

        /// <summary>The stamp the public form opened with.</summary>
        public string? FormStamp { get; set; }

        public Guid ProfileId { get; set; }

        public Guid AskId { get; set; }

        public Guid EnrollmentId { get; set; }

        public Guid ProgramId { get; set; }

        public Guid OwnExerciseId { get; set; }

        /// <summary>The exercises of their own the cast names by key (CX48a's gym floor).</summary>
        public Dictionary<string, Guid> OwnExerciseIds { get; } = [];

        public Dictionary<string, Guid> RoutineIds { get; } = [];

        public bool KilogramsChosen { get; set; }
    }
}
