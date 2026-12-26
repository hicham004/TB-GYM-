using TB.Gym.Modules.Clients;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Initialization;

/// <summary>
/// What TB Gym's coaching space, the house, holds in the development demo (the trainee fix plan's T24a, phase C's
/// states since CX46a): a made-up platform admin who fills its settings, the library, programs, foods and plans its
/// staff make, and trainees on every plan, so the trainee screens, their passes and the owner's look have real people
/// to show. Every figure here is a sample typed as data that the House page and the house's staff can change on
/// screen, never a constant the app reads and none of them the owner's: the owner's own house stays empty until they
/// fill it. The foods' numbers are the paper's they credit, never made up here.
/// </summary>
internal static partial class DemoWorkspaceCast
{
    /// <summary>The demo's made-up platform admin, made as <c>artifacts/demo-day/house-setup/setup.mjs</c> made one.</summary>
    public static readonly DemoStaff PlatformAdmin = new("platform-admin", "Rania", "Bazzi", "admin@tbgym.example");

    /// <summary>The space the admin's account opens with: an account is only made through a coach's sign-up.</summary>
    public const string PlatformAdminSpaceName = "TB Gym admin";

    /// <summary>
    /// The settings the admin fills once, in this order; Max's places and the Whish number come later. A property: a
    /// static field here could initialise before <see cref="HouseCoach"/>, which another part of this class declares.
    /// </summary>
    public static IReadOnlyList<(HouseSetting Setting, string Value)> HouseSettingsFilled =>
    [
        (HouseSetting.MinimumSignUpAge, "18"),
        (HouseSetting.RoutinesOnFree, "3"),
        (HouseSetting.OwnExercisesPerTrainee, "7"),
        (HouseSetting.ContactWhatsApp, "+96170000000"),
        (HouseSetting.ContactWhatsAppHours, "Every day, 9:00 to 21:00"),
        // The card shows a first name (CoachCardName): "Joelle, TB Gym’s coach".
        (HouseSetting.CoachCardName, HouseCoach.FirstName),
        (HouseSetting.CoachCardLineOne, "Writes every TB Gym program, from the first session to the barbell."),
        (HouseSetting.CoachCardLineTwo, "Coaches the people on Max one to one."),
    ];

    /// <summary>Sign-ups a week when the house opens; lowered on the last day to the week's joiners, so the week is full.</summary>
    public const string HouseSignUpsPerWeek = "10";

    /// <summary>Filled only while an ask is made, and emptied after, so asks are closed and prices read "paying opens soon".</summary>
    public const string HouseWhishNumber = "+961 70 000 000";

    /// <summary>Filled only while the Max trainee asks, pays and is booked, and emptied after, so Max reads closed.</summary>
    public const string HouseMaxPlaces = "5";

    /// <summary>
    /// The house's library, as <c>setup.mjs</c> made it: ten exercises in use, with no clip or link, so no third party's
    /// video. <see cref="DemoExercise.BaseLoad"/> is a beginner's weight picked by feel, in kilograms (null: body weight).
    /// Plank is held in seconds (TRN-054, the lead's call L354); the rest are logged in reps. Since the trainee fix plan's
    /// CX48a Back Squat and Plank carry sample other names (LIB-009, the lead's call L426), so "Also called" and a search
    /// in Arabic or Arabizi show on the demo before the trainer partner's sheet holds any.
    /// </summary>
    public static readonly IReadOnlyList<DemoExercise> HouseExercises =
    [
        HouseExercise("back-squat", "Back Squat", ExerciseEquipment.Barbell, MovementPattern.Squat,
            [(MuscleGroup.Quadriceps, MuscleRole.Primary), (MuscleGroup.Glutes, MuscleRole.Secondary)],
            "Bar on the upper back, feet about shoulder width. Sit down between your hips with your chest up, then stand by pushing the floor away.",
            40m, 2.5m, otherNames: ["Squat", "سكوات", "skwat"]),
        HouseExercise("bench-press", "Bench Press", ExerciseEquipment.Barbell, MovementPattern.HorizontalPush,
            [(MuscleGroup.Chest, MuscleRole.Primary), (MuscleGroup.Triceps, MuscleRole.Secondary)],
            "Shoulder blades pinched, feet planted. Lower the bar to the lower chest under control, then press it back over the shoulders.",
            30m, 2.5m),
        HouseExercise("deadlift", "Deadlift", ExerciseEquipment.Barbell, MovementPattern.Hinge,
            [(MuscleGroup.Hamstrings, MuscleRole.Primary), (MuscleGroup.Glutes, MuscleRole.Primary), (MuscleGroup.Back, MuscleRole.Secondary)],
            "Bar over mid-foot, flat back, arms long. Push the floor away and stand tall, then lower the bar the same way it came up.",
            50m, 2.5m),
        HouseExercise("overhead-press", "Overhead Press", ExerciseEquipment.Barbell, MovementPattern.VerticalPush,
            [(MuscleGroup.Shoulders, MuscleRole.Primary), (MuscleGroup.Triceps, MuscleRole.Secondary)],
            "Squeeze your glutes, bar on the front of the shoulders. Press straight up, moving your head out of the way, and lock out overhead.",
            20m, 2.5m),
        HouseExercise("barbell-row", "Barbell Row", ExerciseEquipment.Barbell, MovementPattern.HorizontalPull,
            [(MuscleGroup.Back, MuscleRole.Primary), (MuscleGroup.Biceps, MuscleRole.Secondary)],
            "Hinge until your torso is near parallel, back flat. Pull the bar to your lower ribs and lower it under control.",
            30m, 2.5m),
        HouseExercise("pull-up", "Pull-up", ExerciseEquipment.Bodyweight, MovementPattern.VerticalPull,
            [(MuscleGroup.Back, MuscleRole.Primary), (MuscleGroup.Biceps, MuscleRole.Secondary)],
            "Hang with straight arms, hands a little wider than the shoulders. Pull your chest towards the bar, then lower all the way down.",
            null, 2.5m),
        HouseExercise("romanian-deadlift", "Romanian Deadlift", ExerciseEquipment.Barbell, MovementPattern.Hinge,
            [(MuscleGroup.Hamstrings, MuscleRole.Primary), (MuscleGroup.Glutes, MuscleRole.Secondary)],
            "Soft knees, push your hips back and slide the bar down your thighs until you feel the hamstrings stretch, then stand up.",
            35m, 2.5m),
        HouseExercise("walking-lunge", "Walking Lunge", ExerciseEquipment.Dumbbell, MovementPattern.Locomotion,
            [(MuscleGroup.Quadriceps, MuscleRole.Primary), (MuscleGroup.Glutes, MuscleRole.Secondary)],
            "Long step forward, back knee towards the floor, front knee over the foot. Push through the front foot into the next step.",
            8m, 2m),
        HouseExercise("dumbbell-curl", "Dumbbell Curl", ExerciseEquipment.Dumbbell, MovementPattern.Isolation,
            [(MuscleGroup.Biceps, MuscleRole.Primary), (MuscleGroup.Forearms, MuscleRole.Secondary)],
            "Elbows pinned to your sides. Curl the dumbbells up without swinging, squeeze, and lower slowly.",
            8m, 2m),
        HouseExercise("plank", "Plank", ExerciseEquipment.Bodyweight, MovementPattern.Other,
            [(MuscleGroup.Abdominals, MuscleRole.Primary)],
            "Forearms under the shoulders, body in one straight line from head to heels. Brace as if about to be punched and breathe.",
            null, 2.5m, ExerciseLogging.Seconds, otherNames: ["بلانك"]),
    ];

    /// <summary>
    /// A few house foods, typed by the house's coach: six of the ten Lebanese dishes the plate guide shows (CX17c),
    /// each with its numbers per 100 g from Table 2 of Hoteit M et al., "Development of a Lebanese food exchange system
    /// based on frequently consumed Eastern Mediterranean traditional dishes and Arabic sweets", F1000Research 2021,
    /// 10:12 (CC BY 4.0), as printed: carbohydrate (by difference), protein, fat and energy. The paper gives no fibre,
    /// so it goes in as 0, as the coach's Foods form sends a box left empty. The four left out of the ten (Riz a dajaj,
    /// Sayadiah, Fattoush, Tabboula) usually carry nuts, fish or wheat, which the paper declares nowhere. Development
    /// demo only: ADR 0008 seeds no Lebanese food into a real space.
    /// </summary>
    public static readonly IReadOnlyList<DemoHouseFood> HouseFoods =
    [
        new("moujadara", "Moujadara", Carbohydrate: 21.8m, Protein: 5.4m, Fat: 0.5m, Energy: 113m),
        new("foul", "Foul moudamas", Carbohydrate: 14.2m, Protein: 5.3m, Fat: 4.2m, Energy: 116m),
        new("shawarma", "Shawarma dajaj", Carbohydrate: 1.1m, Protein: 29.7m, Fat: 8.2m, Energy: 197m),
        new("kafta", "Kafta wa batata", Carbohydrate: 7m, Protein: 8.8m, Fat: 3.4m, Energy: 94m),
        new("fassoulia", "Yakhnet Fassoulia", Carbohydrate: 22.6m, Protein: 8.1m, Fat: 1.9m, Energy: 140m),
        new("bamia", "Yakhnet Bamia", Carbohydrate: 17m, Protein: 3.9m, Fat: 4.3m, Energy: 122m),
    ];

    /// <summary>Where each house food's numbers come from (its version's source).</summary>
    public const string HouseFoodSource =
        "Hoteit M et al., F1000Research 2021, 10:12, Table 2, per 100 g (CC BY 4.0)";

    public const string HouseFoodSourceVersion = "F1000Research 2021, 10:12, Table 2";

    /// <summary>The plates the house's coach makes of those foods for a Max meal plan: a dish and how much of it.</summary>
    public static readonly IReadOnlyList<DemoHousePlate> HouseMealPlates =
    [
        new("foul", "Foul moudamas, a bowl", "foul", 300m),
        new("moujadara", "Moujadara, a plate", "moujadara", 400m),
        new("kafta", "Kafta wa batata, a plate", "kafta", 500m),
        new("shawarma", "Shawarma dajaj, a plate", "shawarma", 150m),
        new("fassoulia", "Yakhnet Fassoulia, a plate", "fassoulia", 400m),
        new("bamia", "Yakhnet Bamia, a plate", "bamia", 450m),
    ];

    /// <summary>The house's meal plan: a week of those plates that repeats, with the coach's targets for a day.</summary>
    public static readonly DemoHouseMealPlan HouseMealPlan = new(
        "TB Gym everyday plates",
        DayCount: 7,
        Calories: 1650m,
        Protein: 115m,
        Carbohydrate: 220m,
        Fat: 35m,
        [
            new("Breakfast", ["foul"]),
            new("Lunch", ["moujadara", "kafta"]),
            new("Afternoon", ["shawarma"]),
            new("Dinner", ["fassoulia", "bamia"]),
        ]);

    /// <summary>
    /// The meal plans the house's coach offers its trainees (MP4b, NUT-021): its meal plan, and the same week of plates at
    /// other servings, each option's servings and the day's targets multiplied as Duplicate multiplies them (MP1), so the
    /// shelf holds about 1,650, 2,000 and 2,400 kcal and a trainee's target has a closest plan. A line on whom each suits
    /// and the shelf's order; samples, none the owner's.
    /// </summary>
    public static readonly IReadOnlyList<DemoHouseShelfMealPlan> HouseShelfMealPlans =
    [
        new(HouseMealPlan.Name, 1m, "Smaller appetites, or a lighter week of food.", 1),
        new("TB Gym bigger plates", 1.2m, "Most people who train two or three times a week.", 2),
        new("TB Gym biggest plates", 1.45m, "Taller frames, or long days on your feet.", 3),
    ];

    /// <summary>What the house's coach types to work out the Max trainee's target: below their burn, protein and fat.</summary>
    public static readonly DemoHouseTargets HouseMaxTargets = new(Adjustment: -300m, ProteinGrams: 115m, FatPercentage: 30m);

    /// <summary>
    /// The trainee who logs alone: three routines saved from their first three workouts, each of three exercises, one
    /// of them their own (T11a, <see cref="HouseOwnExerciseKey"/>).
    /// </summary>
    public static readonly IReadOnlyList<(string Name, IReadOnlyList<string> ExerciseKeys)> HouseRoutines =
    [
        ("Push", ["bench-press", "overhead-press", HouseOwnExerciseKey]),
        ("Pull", ["deadlift", "barbell-row", "dumbbell-curl"]),
        ("Legs", ["back-squat", "romanian-deadlift", "walking-lunge"]),
    ];

    public const string HouseOwnExerciseKey = "own";

    /// <summary>The exercise of their own, not in TB Gym's library, and its weight in kilograms.</summary>
    public static readonly DemoExercise HouseOwnExercise = HouseExercise(
        HouseOwnExerciseKey, "Cable Fly", ExerciseEquipment.Cable, MovementPattern.Isolation,
        [(MuscleGroup.Chest, MuscleRole.Primary)], "", 12m, 2.5m);

    /// <summary>The rest-day trainee's Food log on the three days before the demo: the day back, the hour, a food and grams.</summary>
    public static readonly IReadOnlyList<(int Day, int Hour, string FoodKey, decimal Grams)> HouseFoodLog =
    [
        (-3, 8, "foul", 250m), (-3, 13, "moujadara", 350m), (-3, 20, "kafta", 400m),
        (-2, 13, "shawarma", 150m), (-2, 20, "fassoulia", 350m),
        (-1, 8, "foul", 200m), (-1, 14, "bamia", 400m),
    ];

    /// <summary>The Pro trainee's weigh-ins over three weeks: the day back and kilograms.</summary>
    public static readonly IReadOnlyList<(int Day, decimal Kilograms)> HouseProWeighIns =
    [
        (-20, 82.4m), (-17, 82.1m), (-14, 82.3m), (-11, 81.9m), (-8, 81.8m), (-5, 81.6m), (-2, 81.7m),
    ];

    /// <summary>The Max trainee's weigh-ins: the day back and kilograms.</summary>
    public static readonly IReadOnlyList<(int Day, decimal Kilograms)> HouseMaxWeighIns =
    [
        (-16, 66.4m), (-9, 66.0m), (-2, 65.7m),
    ];

    /// <summary>
    /// The weigh-ins of the Pro trainee on a rest day, who works a target out and starts a meal plan from the shelf (MP4c):
    /// the day back and kilograms.
    /// </summary>
    public static readonly IReadOnlyList<(int Day, decimal Kilograms)> HousePickWeighIns =
    [
        (-5, 76.4m), (-2, 76.1m),
    ];

    /// <summary>
    /// The working maxes the house's coach types when giving the Max trainee Strength Base 1 (the trainee fix plan's
    /// CX46a), in kilograms: a coach's numbers for a client, as Atlas's coaches type theirs.
    /// </summary>
    public static readonly IReadOnlyList<(string ExerciseKey, decimal Kilograms)> HouseMaxWorkingMaxes =
    [
        ("back-squat", 60m), ("bench-press", 35m), ("deadlift", 80m), ("overhead-press", 25m),
    ];

    /// <summary>
    /// The six exercises the trainee who logs alone adds beside <see cref="HouseOwnExercise"/> (CX46a), so they hold
    /// Free's seven: names the house's library does not use, each with no figure of its own.
    /// </summary>
    public static readonly IReadOnlyList<string> HouseMoreOwnExercises =
    [
        "Incline Dumbbell Press", "Lat Pulldown", "Leg Press", "Face Pull", "Hammer Curl", "Calf Raise",
    ];

    /// <summary>Why the house's owner cancels the Pro of the trainee who left a workout open (CX46a): a sample reason.</summary>
    public const string HouseCancelReason = "Asked to stop for now";

    /// <summary>
    /// The trainee whose bench press stalls (CX46a): five workouts of their own, the day back, then the bench press, the
    /// barbell row and the overhead press in kilograms, three sets of six each. The bench press takes the coachless
    /// plan's figures, a record at 65 kg × 6 in the second workout and the same set in the three after it (`LiftStall`
    /// 1.0); the other two go up a step every workout.
    /// </summary>
    public static readonly IReadOnlyList<(int Day, decimal Bench, decimal Row, decimal Press)> HouseStallWorkouts =
    [
        (-16, 62.5m, 45m, 30m),
        (-13, 65m, 47.5m, 32.5m),
        (-9, 65m, 50m, 35m),
        (-5, 65m, 52.5m, 37.5m),
        (-2, 65m, 55m, 40m),
    ];

    /// <summary>The starter's weights by its week for the two who reach its end (CX46a): the library's beginner weights times these.</summary>
    public static readonly IReadOnlyList<decimal> HouseStarterWeekFactors = [1.0m, 1.1m, 1.25m, 1.4m];

    /// <summary>The gym floor's walk (CX48a): an exercise of the trainee's own, since the house's library gains none (L354).</summary>
    public const string HouseGymFloorWalkKey = "incline-walk";

    /// <summary>
    /// The five exercises the trainee of the gym floor adds (CX48a), within Free's seven (D4): the walk in minutes
    /// (TRN-054) and four lifts in reps and a weight, sample names the house's library does not use.
    /// </summary>
    public static readonly IReadOnlyList<DemoOwnExercise> HouseGymFloorOwnExercises =
    [
        new(HouseGymFloorWalkKey, "Incline Walk", ExerciseClassification.Conditioning, ExerciseLogging.Minutes),
        new("hip-thrust", "Hip Thrust", ExerciseClassification.Strength, ExerciseLogging.Reps),
        new("leg-curl", "Seated Leg Curl", ExerciseClassification.Strength, ExerciseLogging.Reps),
        new("chest-press", "Chest Press Machine", ExerciseClassification.Strength, ExerciseLogging.Reps),
        new("cable-row", "Seated Cable Row", ExerciseClassification.Strength, ExerciseLogging.Reps),
    ];

    /// <summary>
    /// The gym floor's four workouts of one's own (CX48a), the day back and each line's sets as typed, no effort logged
    /// (L438): Plank three holds, the longest 30, 40, 45 then 60 seconds, the last workout's with 5 kg added (L437); the
    /// walk once, 15, 20, 20 then 25 minutes; Back Squat three sets of eight a step heavier each time; and the library's
    /// eight other lifts in reps and the four of the trainee's own, each once, so thirteen lifts hold records and a hold
    /// or a walk none (TRN-019, TRN-055).
    /// </summary>
    public static readonly IReadOnlyList<DemoGymFloorWorkout> HouseGymFloorWorkouts =
    [
        new(-19, [Hold(null, 30, 30, 30), Walk(15), Lift("back-squat", 40m, 8), Lift("bench-press", 30m, 10), Lift("barbell-row", 30m, 10), Lift("hip-thrust", 40m, 10)]),
        new(-12, [Hold(null, 40, 40, 40), Walk(20), Lift("back-squat", 42.5m, 8), Lift("deadlift", 50m, 8), Lift("overhead-press", 20m, 10), Lift("leg-curl", 25m, 12)]),
        new(-5, [Hold(null, 45, 45, 45), Walk(20), Lift("back-squat", 45m, 8), Lift("pull-up", null, 6), Lift("romanian-deadlift", 35m, 10), Lift("chest-press", 30m, 10)]),
        new(-2, [Hold(5m, 60, 45, 45), Walk(25), Lift("back-squat", 47.5m, 8), Lift("walking-lunge", 8m, 10), Lift("dumbbell-curl", 8m, 12), Lift("cable-row", 35m, 10)]),
    ];

    /// <summary>
    /// The house's three programs, written by its coach. Full Body Starter is the Start here program a new trainee may
    /// follow on Free (CX11a1): two full-body days a week, weights picked by feel, no pull-ups on Day A. Strength Base is
    /// a run of two four-week blocks on Pro, by percentages of the trainee's maxes.
    /// </summary>
    public static readonly IReadOnlyList<DemoHouseProgram> HousePrograms =
    [
        new(
            "starter",
            "Full Body Starter",
            "Two full-body days a week to learn six lifts. No maxes needed: pick a weight you could lift twice more.",
            [null, null, null, null],
            [
                new("Day A", 0, "Warm up for five minutes first. Pick a weight you could lift twice more on every set.",
                [
                    new("walking-lunge", false, 3, 8, 10, "A light dumbbell in each hand, or none on your first day."),
                    new("bench-press", false, 3, 8, 10, null),
                    new("barbell-row", false, 3, 8, 12, null),
                ]),
                new("Day B", 3, "Warm up for five minutes first. Pick a weight you could lift twice more on every set.",
                [
                    new("romanian-deadlift", false, 3, 8, 10, "Stop where your back would round."),
                    new("overhead-press", false, 3, 8, 10, null),
                    new("dumbbell-curl", false, 2, 10, 12, null),
                ]),
            ],
            new("New to the gym, two days a week.", "Learn six lifts and the habit of two sessions a week.", 45,
                HouseProgramLevel.NewToTheGym, StartsHere: true, ShelfOrder: 1)),
        StrengthBase(1, [70m, 75m, 80m, 65m], "Some barbell experience, two days a week.", shelfOrder: 2),
        StrengthBase(2, [75m, 80m, 85m, 70m], "After Strength Base 1.", shelfOrder: null),
    ];

    /// <summary>
    /// Pro and Max, made by the house's owner and named as every screen names them (<see cref="HouseTierNames"/>):
    /// five weeks each, a week longer than the programs (D2), at the coachless plan's sample prices (its 3.7). Since MP4b
    /// Pro covers Nutrition too, so its trainees pick a meal plan from the house's shelf (NUT-021).
    /// </summary>
    public static readonly IReadOnlyList<DemoHousePlan> HousePlans =
    [
        new(HouseTier.ProPlus, HouseTierNames.Pro,
            "TB Gym’s programs, one block at a time, meal plans you pick yourself, and your numbers on Food.",
            "5 weeks", 5, 10m, [CoachingFeature.Training, CoachingFeature.Nutrition]),
        new(HouseTier.Max, HouseTierNames.Max,
            "TB Gym coaches you: a program and a meal plan picked for you, check-ins and messages.",
            "5 weeks", 5, 60m,
            [CoachingFeature.Training, CoachingFeature.Nutrition, CoachingFeature.CheckIns, CoachingFeature.Messaging]),
    ];

    /// <summary>The Pro trainee's maxes, typed before Strength Base 1 starts, in kilograms.</summary>
    public static readonly IReadOnlyList<(string ExerciseKey, decimal Kilograms)> HouseProMaxes =
    [
        ("back-squat", 100m), ("bench-press", 80m), ("deadlift", 120m), ("overhead-press", 50m),
    ];

    /// <summary>What the Pro trainee types to work their target out (CX39a): a sample height, kind of work and steps.</summary>
    public static readonly DemoHouseBody HouseProBody = new(178m, 82m, FormulaSex: FormulaSex.Male, Steps: 7000);

    /// <summary>What the Pro trainee on a rest day types to work their target out before picking a meal plan (MP4c).</summary>
    public static readonly DemoHouseBody HousePickBody = new(175m, 76m, FormulaSex: FormulaSex.Male, Steps: 9000);

    /// <summary>The Max trainee's numbers, as the house's coach types them to work out the meal plan's target.</summary>
    public static readonly DemoHouseBody HouseMaxBody = new(165m, 66m, FormulaSex: FormulaSex.Female, Steps: 6000);

    /// <summary>
    /// The house's trainees, each with first names nobody in Atlas has. Who joins when, and what each one shows, is
    /// <see cref="DemoHouseStory"/>'s; a cohort trainee's week and weekday make CX23a's first weeks. A property, for
    /// <see cref="Atlas"/> reads it from another part of this class.
    /// </summary>
    private static IReadOnlyList<DemoHouseTrainee> HouseTrainees =>
    [
        new("lara", "Lara", "Nehme", 27, DemoHouseStory.JoinedToday, "Free: joined today, the first session tomorrow"),
        new("fadi", "Fadi", "Mrad", 31, DemoHouseStory.StartsToday, "Free: follows Full Body Starter, Day A today, nothing logged"),
        new("hiba", "Hiba", "Jaber", 24, DemoHouseStory.WeekDone, "Free: Full Body Starter's week 1 done today, the full ring"),
        new("rima", "Rima", "Aboud", 29, DemoHouseStory.RestDay, "Free: Full Body Starter's week 2, a rest day after a session, Food's log"),
        new("wael", "Wael", "Saab", 34, DemoHouseStory.LogsAlone, "Free: no program, workouts of their own, records, and both of Free's limits: three routines and seven exercises of their own", 3, 2),
        new("sami", "Sami", "Chidiac", 33, DemoHouseStory.Pro, "Pro: Strength Base 1's week 2, weigh-ins and a target", 3, 0),
        new("mira", "Mira", "Sleiman", 30, DemoHouseStory.Max, "Max: coached by Joelle, a meal plan, and Strength Base 1 from Joelle with week 2's Day A today", 3, 1),
        new("joe", "Joe", "Bitar", 26, DemoHouseStory.AskSent, "Free: asked for Pro and said the money is sent, in Needs you", 1, 3),
        new("tala", "Tala", "Azzi", 23, DemoHouseStory.Waiting, "confirmed on a full week, waiting for a place (no profile yet)"),
        new("ali", "Ali", "Hamieh", 38, DemoHouseStory.Cohort, "Free: joined three weeks ago, two sessions", 3, 3, 2),
        new("dalia", "Dalia", "Fares", 28, DemoHouseStory.Cohort, "Free: joined three weeks ago, one session", 3, 4, 1),
        new("kamal", "Kamal", "Daou", 41, DemoHouseStory.Cohort, "Free: joined three weeks ago, two sessions", 3, 5, 2),
        new("dima", "Dima", "Ghosn", 25, DemoHouseStory.Cohort, "Free: joined two weeks ago, two sessions", 2, 1, 2),
        new("bassel", "Bassel", "Hajj", 36, DemoHouseStory.Cohort, "Free: joined two weeks ago, one session", 2, 3, 1),
        // Phase C's states (the trainee fix plan's CX46a). Each joins in an earlier house week, early enough for every
        // step of the story whatever the build's weekday: the first booking is 40, 24, 5, 6 and 12 days back.
        new("marwan", "Marwan", "Harb", 35, DemoHouseStory.ProgramDone, "Pro: Strength Base 1 finished two weeks ago, a second Pro booked and nothing started", 6, 0),
        new("roula", "Roula", "Khoury", 32, DemoHouseStory.ProgramLastDay, "Pro: Strength Base 1's last session today", 4, 1),
        new("carla", "Carla", "Tohme", 29, DemoHouseStory.ProgramStopped, "Pro: stopped Strength Base 1 yesterday, can start it again", 3, 2),
        new("ghadi", "Ghadi", "Nassar", 37, DemoHouseStory.ProRestDay, "Pro: Strength Base 1's week 2, a rest day today, a target and the meal plan closest to it, started yesterday", 1, 0),
        new("tony", "Tony", "Frem", 40, DemoHouseStory.LeftOpen, "Free: Pro cancelled yesterday, a Strength Base 1 workout left open", 2, 0),
        new("jana", "Jana", "Saliba", 27, DemoHouseStory.Stalled, "Free: workouts of their own, the bench press stuck for three workouts", 4, 2),
        new("zeina", "Zeina", "Eid", 31, DemoHouseStory.TriedDayA, "Free: tried Strength Base 1's Day A yesterday", 2, 4),
        new("rawad", "Rawad", "Assaf", 26, DemoHouseStory.StarterLastDay, "Free: Full Body Starter's last session today", 3, 0),
        new("yara", "Yara", "Maalouf", 24, DemoHouseStory.StarterFinished, "Free: finished Full Body Starter last week", 4, 0),
        // Phase G's state (the trainee fix plan's CX48a, the lead's call L425): joins in a week of three joiners, so that
        // week stays under five on First weeks and far under its ten sign-ups (L436).
        new("layal", "Layal", "Haddad", 28, DemoHouseStory.GymFloor, "Free: four workouts of their own, Plank in seconds, an incline walk in minutes, Back Squat rising, 13 lifts with records", 4, 3),
    ];

    private static DemoExercise HouseExercise(
        string key,
        string name,
        ExerciseEquipment equipment,
        MovementPattern pattern,
        IReadOnlyList<(MuscleGroup Muscle, MuscleRole Role)> muscles,
        string instructions,
        decimal? load,
        decimal step,
        ExerciseLogging logging = ExerciseLogging.Reps,
        IReadOnlyList<string>? otherNames = null) =>
        new(key, name, equipment, pattern, ExerciseClassification.Strength, muscles, [], instructions, [], load, step, logging, otherNames ?? []);

    /// <summary>Three sets of one lift at one weight in kilograms (null: body weight), each of the same reps.</summary>
    private static DemoOwnLine Lift(string key, decimal? kilograms, int repetitions) =>
        new(key, [new(repetitions, kilograms), new(repetitions, kilograms), new(repetitions, kilograms)]);

    /// <summary>Plank held for these seconds, each a set, with a weight in kilograms added (null: none).</summary>
    private static DemoOwnLine Hold(decimal? kilograms, params int[] seconds) =>
        new("plank", [.. seconds.Select(held => new DemoOwnSet(null, kilograms, held))]);

    /// <summary>The walk, one set of whole minutes, kept as seconds as the set route takes it (TRN-055).</summary>
    private static DemoOwnLine Walk(int minutes) => new(HouseGymFloorWalkKey, [new(null, null, minutes * 60)]);

    private static DemoHouseProgram StrengthBase(int block, IReadOnlyList<decimal?> percents, string suits, int? shelfOrder) =>
        new(
            $"strength-base-{block}",
            $"Strength Base {block}",
            $"Strength Base {block}: squat, bench, deadlift and press, two days a week, by percentages of your maxes.",
            percents,
            [
                new("Day A", 0, null,
                [
                    new("back-squat", true, 3, 5, 5, null),
                    new("bench-press", true, 3, 5, 5, null),
                    new("barbell-row", false, 3, 8, 12, null),
                ]),
                new("Day B", 3, null,
                [
                    new("deadlift", true, 3, 5, 5, null),
                    new("overhead-press", true, 3, 5, 5, null),
                    new("pull-up", false, 3, 5, 8, null),
                ]),
            ],
            new(suits, "Stronger on the four barbell lifts in four weeks.", 60,
                HouseProgramLevel.UsedABarbell, StartsHere: false, shelfOrder, "Strength Base", block));
}

/// <summary>What a house trainee's story shows on the day the demo is built (T24a item 2).</summary>
internal enum DemoHouseStory
{
    /// <summary>Signed up today, the first run's answers given, the starter followed from tomorrow.</summary>
    JoinedToday,

    /// <summary>Joined yesterday and follows the starter: Day A is placed today and nothing is logged (START).</summary>
    StartsToday,

    /// <summary>The starter's week 1: Day A on an earlier day of this house week, Day B this morning (the full ring).</summary>
    WeekDone,

    /// <summary>The starter's week 2: a session on an earlier day of this house week, none today (the dinner face).</summary>
    RestDay,

    /// <summary>No program: workouts of their own over three weeks, three routines, records and an exercise of their own.</summary>
    LogsAlone,

    /// <summary>On Pro from an ask, Strength Base 1 in its week 2, weigh-ins over three weeks and a target.</summary>
    Pro,

    /// <summary>On Max from an ask, coached by the house's coach, with a meal plan.</summary>
    Max,

    /// <summary>On Free with an open ask for Pro, the money said sent.</summary>
    AskSent,

    /// <summary>Confirmed on a full house week: waits for a place, with no profile (D13).</summary>
    Waiting,

    /// <summary>One of the earlier weeks' joiners, with a workout or two (CX23a's first weeks).</summary>
    Cohort,

    /// <summary>
    /// Pro, Strength Base 1 run to its end two weeks ago under a plan that has since ended, and a second Pro booked two
    /// days ago with nothing started: the program's end, "Run it again, heavier" and the next block (CX46a).
    /// </summary>
    ProgramDone,

    /// <summary>Pro, Strength Base 1's seven sessions done and its last one placed today, not started (CX46a).</summary>
    ProgramLastDay,

    /// <summary>Pro, Strength Base 1 stopped yesterday after two sessions, so it can start again (CX46a).</summary>
    ProgramStopped,

    /// <summary>Pro, Strength Base 1's week 1 done and its week 2 from tomorrow: a Pro trainee's rest day (CX46a).</summary>
    ProRestDay,

    /// <summary>
    /// Pro cancelled yesterday by the house's owner, while Strength Base 1's week 2 Day B was left open with a set
    /// logged: back on Free, a workout that can only be finished (CX46a).
    /// </summary>
    LeftOpen,

    /// <summary>Free, workouts of their own, the bench press the same set for three workouts: the offer of a stall (CX46a).</summary>
    Stalled,

    /// <summary>Free, Strength Base 1's Day A tried yesterday and finished, so the try is used (CX46a).</summary>
    TriedDayA,

    /// <summary>Free, Full Body Starter's seven sessions done and its last one placed today (CX46a).</summary>
    StarterLastDay,

    /// <summary>Free, every session of Full Body Starter done, the last one last week (CX46a).</summary>
    StarterFinished,

    /// <summary>
    /// Free, "Just log my workouts", then four workouts of their own over three weeks: Plank held in seconds, an incline
    /// walk of their own in minutes, Back Squat a step heavier each time, and thirteen lifts with records (CX48a).
    /// </summary>
    GymFloor,
}

/// <param name="JoinWeeksAgo">The house week they join in, counted back from this one (cohort and older stories).</param>
/// <param name="JoinWeekday">Days after that week's Monday.</param>
/// <param name="CohortSessions">A cohort trainee's starter sessions done: Day A on the day they join, Day B three days on.</param>
internal sealed record DemoHouseTrainee(
    string Key,
    string FirstName,
    string LastName,
    int Age,
    DemoHouseStory Story,
    string Shows,
    int JoinWeeksAgo = 0,
    int JoinWeekday = 0,
    int CohortSessions = 0)
{
    /// <summary>Made as an Atlas client's address is: letters only, so the sample cast's "N." makes a valid one.</summary>
    public string Email => $"{FirstName}.{new string([.. LastName.Where(char.IsLetter)])}@mail.example".ToLowerInvariant();

    public string DisplayName => $"{FirstName} {LastName}";
}

/// <summary>A food's numbers per 100 g as the paper prints them.</summary>
internal sealed record DemoHouseFood(string Key, string Name, decimal Carbohydrate, decimal Protein, decimal Fat, decimal Energy);

/// <param name="WeekPercents">One entry a week: a main lift's percentage of the trainee's max, or null where none is.</param>
internal sealed record DemoHouseProgram(
    string Key,
    string Name,
    string Description,
    IReadOnlyList<decimal?> WeekPercents,
    IReadOnlyList<DemoHouseSession> Sessions,
    DemoHouseListing Listing);

internal sealed record DemoHouseSession(string Name, int DayOffset, string? CoachNotes, IReadOnlyList<DemoHouseLift> Lifts);

internal sealed record DemoHouseLift(
    string ExerciseKey,
    bool IsMainLift,
    int Sets,
    int RepsMinimum,
    int RepsMaximum,
    string? CoachNotes);

/// <summary>A program's listing on the house's shelf, with CX19a's facts; every program here is for a gym.</summary>
internal sealed record DemoHouseListing(
    string Suits,
    string Promise,
    int MinutesPerSession,
    HouseProgramLevel Level,
    bool StartsHere,
    int? ShelfOrder,
    string? RunName = null,
    int? RunPosition = null);

internal sealed record DemoHousePlan(
    HouseTier Tier,
    string Name,
    string Description,
    string Label,
    int Weeks,
    decimal Price,
    IReadOnlyList<CoachingFeature> Features);

internal sealed record DemoHouseBody(decimal HeightCentimeters, decimal Kilograms, FormulaSex FormulaSex, int Steps);

internal sealed record DemoHousePlate(string Key, string Name, string FoodKey, decimal Grams);

internal sealed record DemoHouseMealPlan(
    string Name,
    int DayCount,
    decimal Calories,
    decimal Protein,
    decimal Carbohydrate,
    decimal Fat,
    IReadOnlyList<DemoHouseMealSlot> Slots);

internal sealed record DemoHouseMealSlot(string Name, IReadOnlyList<string> PlateKeys);

/// <summary>A meal plan on the house's shelf: its name, the house's plan multiplied by this, whom it suits and its order.</summary>
internal sealed record DemoHouseShelfMealPlan(string Name, decimal Multiplier, string Suits, int ShelfOrder);

internal sealed record DemoHouseTargets(decimal Adjustment, decimal ProteinGrams, decimal FatPercentage);

/// <summary>An exercise of a trainee's own (CX48a): its name, its type and how a set of it is logged (TRN-054).</summary>
internal sealed record DemoOwnExercise(string Key, string Name, ExerciseClassification Type, ExerciseLogging Logging);

/// <summary>A workout of one's own on a day back, its lines in the order they are added.</summary>
internal sealed record DemoGymFloorWorkout(int Day, IReadOnlyList<DemoOwnLine> Lines);

/// <summary>An exercise of the workout, the house library's or the trainee's own by its key, and its sets as typed.</summary>
internal sealed record DemoOwnLine(string ExerciseKey, IReadOnlyList<DemoOwnSet> Sets);

/// <summary>A set as typed: reps, a weight in kilograms (null: none), and a hold's or a walk's time in seconds (null: none).</summary>
internal sealed record DemoOwnSet(int? Repetitions, decimal? Kilograms, int? Seconds = null);
