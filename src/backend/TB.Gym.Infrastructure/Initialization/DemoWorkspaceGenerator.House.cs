using Microsoft.Extensions.DependencyInjection;
using TB.Gym.Infrastructure.Application;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Invitations;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using static TB.Gym.Infrastructure.Initialization.DemoStepFailedException;
using static TB.Gym.Infrastructure.Initialization.DemoWorkspaceCast;

namespace TB.Gym.Infrastructure.Initialization;

/// <summary>
/// TB Gym's own coaching space beside the demo's (notes plan N9a2, ADR 0041): its owner opens it as a coach opens a
/// space, the platform-admin command marks it as the house (the only way a space is marked, CLI-022), and its coach
/// joins the team by invitation. Since the trainee fix plan's T24a the demo fills it as TB Gym would: a made-up
/// platform admin, granted by the same command, fills the settings (CLI-023); its coach builds the library, the
/// programs and a few foods, and its owner the Pro and Max plans; then trainees sign up through the public door on
/// every plan (<c>DemoWorkspaceGenerator.HouseTrainees.cs</c>). Every step goes through the application services as the
/// person whose job it is, so the house obeys every rule; every figure is a sample from
/// <c>DemoWorkspaceCast.House.cs</c>, none the owner's.
/// </summary>
internal sealed partial class DemoWorkspaceGenerator
{
    private readonly Dictionary<string, Guid> houseExerciseIds = [];
    private readonly Dictionary<Guid, DemoExercise> houseExercisesById = [];
    private readonly Dictionary<string, Guid> houseFoodVersionIds = [];
    private readonly Dictionary<string, DemoHouseProgramState> housePrograms = [];
    private readonly Dictionary<HouseTier, (Guid OfferId, DemoHousePlan Plan)> houseOffers = [];
    private readonly Dictionary<string, Guid> houseShelfMealPlanIds = [];
    private Guid houseTenantId;
    private Guid houseOwnerId;
    private Guid houseCoachId;
    private Guid platformAdminId;
    private Guid houseMealPlanVersionId;

    /// <summary>
    /// The morning the demo's business opens, a little before it, and the days after, when the house is made ready:
    /// nothing of Atlas depends on it. The trainees' stories follow from their own days.
    /// </summary>
    private void PlanHouse()
    {
        var day = WorkspaceCreatedDay;
        timeline.At(calendar.At(day, 9, 5), "open TB Gym's coaching space", OpenHouseAsync);
        timeline.At(calendar.At(day, 9, 10), "mark it as the house", MarkHouseAsync);
        timeline.At(calendar.At(day, 9, 15), "invite the house's coach", InviteHouseCoachAsync);
        timeline.At(calendar.At(day, 9, 30), "make the platform admin", MakePlatformAdminAsync);
        timeline.At(calendar.At(day + 1, 14, 0), "the house's library", BuildHouseLibraryAsync);
        timeline.At(calendar.At(day + 1, 15, 30), "the house's programs", BuildHouseProgramsAsync);
        timeline.At(calendar.At(day + 1, 16, 30), "the house's shelf", ListHouseProgramsAsync);
        timeline.At(calendar.At(day + 2, 10, 0), "the house's foods", TypeHouseFoodsAsync);
        timeline.At(calendar.At(day + 2, 11, 0), "the house's plans", MakeHousePlansAsync);
        timeline.At(calendar.At(day + 2, 12, 0), "the house's meal plan", BuildHouseMealPlanAsync);
        timeline.At(calendar.At(day + 2, 12, 30), "the house's meal plans for its trainees", OfferHouseMealPlansAsync);
        timeline.At(calendar.At(day + 2, 14, 0), "the house's settings", FillHouseSettingsAsync);
        PlanHouseTrainees();
    }

    private async Task OpenHouseAsync()
    {
        var legalDocuments = await LegalDocumentsAsync(LegalAudience.Owner);
        var result = await As<IWorkspaceApplicationService, WorkspaceRegistrationResult>(
            DemoActor.Anonymous,
            (service, token) => service.RegisterCoachAsync(
                new RegisterCoachRequest(
                    HouseOwner.DisplayName,
                    HouseOwner.Email,
                    HouseName,
                    TimeZoneId,
                    "en-LB",
                    Currency,
                    DayOfWeek.Monday),
                token));
        Require(result.Status == WorkspaceRegistrationStatus.Accepted, "open TB Gym's coaching space", result);

        houseOwnerId = await ConfirmEmailAsync(HouseOwner.Email, legalDocuments);
        await using var scope = services.CreateAsyncScope();
        var memberships = await scope.ServiceProvider.GetRequiredService<ITenantMembershipStore>()
            .ListForUserAsync(houseOwnerId, cancellationToken);
        houseTenantId = memberships.Single().TenantId;
        tally.House = true;
    }

    private async Task MarkHouseAsync()
    {
        using var said = new StringWriter();
        var exit = await PlatformAdminCommand.RunAsync(
            services,
            [PlatformAdminCommand.Name, "house", "set", houseTenantId.ToString()],
            said);
        Require(exit == 0, "mark it as the house", said.ToString());
    }

    private async Task InviteHouseCoachAsync()
    {
        var result = await As<IInvitationApplicationService, InvitationCommandResult>(
            HouseOwnerActor,
            (service, token) => service.CreateCoachAsync(
                new CreateCoachInvitationRequest(HouseCoach.Email, HouseCoach.FirstName, HouseCoach.LastName),
                token));
        var invitation = Require(
            result.Invitation,
            result.Status == InvitationCommandStatus.Success,
            $"invite {HouseCoach.FirstName}",
            result);
        var link = InvitationToken(invitation);
        timeline.At(calendar.At(WorkspaceCreatedDay + 1, 10, 0), $"{HouseCoach.FirstName} joins TB Gym's team", async () =>
        {
            var legalDocuments = await LegalDocumentsAsync(LegalAudience.Coach);
            var accepted = await As<IInvitationApplicationService, InvitationAcceptanceResult>(
                DemoActor.Anonymous,
                (service, token) => service.AcceptAsync(
                    new AcceptClientInvitationRequest(link, HouseCoach.DisplayName, password, legalDocuments),
                    token));
            Require(accepted.Status == InvitationAcceptanceStatus.Accepted, $"{HouseCoach.FirstName} accepts", accepted);
            houseCoachId = await FindUserIdAsync(HouseCoach.Email);
        });
    }

    /// <summary>
    /// The made-up platform admin, made as <c>setup.mjs</c> made one: an account comes only from a sign-up, so a
    /// coach's sign-up with a space of its own, then the grant through the same command an operator runs.
    /// </summary>
    private async Task MakePlatformAdminAsync()
    {
        var legalDocuments = await LegalDocumentsAsync(LegalAudience.Owner);
        var result = await As<IWorkspaceApplicationService, WorkspaceRegistrationResult>(
            DemoActor.Anonymous,
            (service, token) => service.RegisterCoachAsync(
                new RegisterCoachRequest(
                    PlatformAdmin.DisplayName,
                    PlatformAdmin.Email,
                    PlatformAdminSpaceName,
                    TimeZoneId,
                    "en-LB",
                    Currency,
                    DayOfWeek.Monday),
                token));
        Require(result.Status == WorkspaceRegistrationStatus.Accepted, "make the platform admin", result);
        platformAdminId = await ConfirmEmailAsync(PlatformAdmin.Email, legalDocuments, "the platform admin");

        using var said = new StringWriter();
        var exit = await PlatformAdminCommand.RunAsync(
            services,
            [PlatformAdminCommand.Name, "grant", PlatformAdmin.Email],
            said);
        Require(exit == 0, "grant the platform admin", said.ToString());
    }

    private async Task BuildHouseLibraryAsync()
    {
        foreach (var exercise in HouseExercises)
        {
            var result = await As<IExerciseLibraryApplicationService, ExerciseCommandResult>(
                HouseCoachActor,
                (service, token) => service.CreateAsync(
                    new CreateExerciseRequest(
                        exercise.Name,
                        exercise.Instructions,
                        exercise.Equipment,
                        exercise.Pattern,
                        exercise.Classification,
                        [.. exercise.Muscles.Select(muscle => new ExerciseMuscleRequest(muscle.Muscle, muscle.Role))],
                        exercise.Tags,
                        [],
                        [],
                        Logging: exercise.Logging),
                    token));
            var created = Require(result.Exercise, result.Status == ExerciseCommandStatus.Success, $"the house's {exercise.Name}", result);
            houseExerciseIds[exercise.Key] = created.Id;
            houseExercisesById[created.Id] = exercise;
            if (exercise.OtherNames is { Count: > 0 } otherNames)
            {
                // The sample other names (the trainee fix plan's CX48a, L426) through the library's internal write the
                // house-library loader uses (LIB-009): no route and no staff field gives an exercise its other names.
                var (exerciseId, version) = (created.Id, created.Version);
                var named = await As<IExerciseLibraryApplicationService, ExerciseCommandResult>(
                    HouseCoachActor,
                    (service, token) => ((ExerciseLibraryApplicationService)service).SetOtherNamesAsync(exerciseId, otherNames, version, token));
                Require(named.Status == ExerciseCommandStatus.Success, $"the house's {exercise.Name}: its other names", named);
            }
        }
    }

    private async Task BuildHouseProgramsAsync()
    {
        foreach (var program in HousePrograms)
        {
            var result = await As<ITrainingApplicationService, TrainingCommandResult>(
                HouseCoachActor,
                (service, token) => service.CreateTemplateAsync(HouseTemplateRequest(program), token));
            var version = Require(
                result.TemplateVersion,
                result.Status == TrainingCommandStatus.Success,
                $"write {program.Name}",
                result);
            housePrograms[program.Key] = new DemoHouseProgramState(program, version);
        }
    }

    private SaveProgramTemplateRequest HouseTemplateRequest(DemoHouseProgram program) =>
        new(
            program.Name,
            program.Description,
            Publish: true,
            [.. program.WeekPercents.Select((percent, index) => new TrainingWeekRequest(
                $"Week {index + 1}",
                IsPublished: true,
                [.. program.Sessions.Select(session => new TrainingSessionRequest(
                    session.Name,
                    session.DayOffset,
                    session.CoachNotes,
                    [.. session.Lifts.Select((lift, position) => HousePrescription(lift, position, percent))]))]))]);

    /// <summary>
    /// A main lift is sets of a percentage of the trainee's max; anything else is a weight picked by feel, a rep range
    /// and an RPE of 8, which the session's guide reads as "could lift about" two more (CX11a2).
    /// </summary>
    private ExercisePrescriptionRequest HousePrescription(DemoHouseLift lift, int position, decimal? percent)
    {
        var sets = Enumerable.Range(0, lift.Sets).Select(index => lift.IsMainLift && percent is { } share
            ? new SetPrescriptionRequest(
                index,
                TrainingSetType.Normal,
                lift.RepsMinimum,
                lift.RepsMaximum,
                TrainingLoadStrategy.PercentageWorkingMax,
                DirectLoad: null,
                TrainingLoadUnit.Kilogram,
                share,
                LoadStep: null,
                TargetRpe: null,
                TargetRir: null,
                ExertionDisplayPreference.Rpe,
                RestSeconds: 180,
                Tempo: null,
                CoachNotes: null)
            : new SetPrescriptionRequest(
                index,
                TrainingSetType.Normal,
                lift.RepsMinimum,
                lift.RepsMaximum,
                TrainingLoadStrategy.None,
                DirectLoad: null,
                LoadUnit: null,
                PercentageWorkingMax: null,
                LoadStep: null,
                TargetRpe: 8m,
                TargetRir: null,
                ExertionDisplayPreference.Rpe,
                RestSeconds: 90,
                Tempo: null,
                CoachNotes: null));
        return new ExercisePrescriptionRequest(
            houseExerciseIds[lift.ExerciseKey],
            position,
            lift.IsMainLift && percent is not null,
            PrescriptionModificationPolicy.Locked,
            lift.CoachNotes,
            [],
            [.. sets]);
    }

    /// <summary>The shelf (CX16a, CX19a): each program listed with its facts, the starter as Start here (CX11a1).</summary>
    private async Task ListHouseProgramsAsync()
    {
        foreach (var program in housePrograms.Values)
        {
            var listing = program.Program.Listing;
            var result = await As<ITrainingApplicationService, TrainingCommandResult>(
                HouseCoachActor,
                (service, token) => service.OfferHouseProgramAsync(
                    program.Version.TemplateId,
                    new OfferHouseProgramRequest(
                        listing.Suits,
                        listing.RunName,
                        listing.RunPosition,
                        Promise: listing.Promise,
                        MinutesPerSession: listing.MinutesPerSession,
                        Level: listing.Level,
                        Place: HouseProgramPlace.Gym,
                        StartsHere: listing.StartsHere,
                        ShelfOrder: listing.ShelfOrder),
                    token));
            program.ListingId = Require(
                result.HouseListing,
                result.Status == TrainingCommandStatus.Success,
                $"list {program.Program.Name}",
                result).ListingId;
        }
    }

    /// <summary>
    /// The paper's dishes, typed by the house's coach through the Foods service as a coach-authored food, crediting the paper
    /// in each food's source. Its energy goes in as the provider's calories, so the app compares it with its own sum.
    /// </summary>
    private async Task TypeHouseFoodsAsync()
    {
        foreach (var food in HouseFoods)
        {
            var result = await As<INutritionApplicationService, NutritionCommandResult>(
                HouseCoachActor,
                (service, token) => service.CreateFoodAsync(
                    new CreateFoodItemRequest(
                        food.Name,
                        FoodProvenance.CoachAuthored,
                        null,
                        null,
                        null,
                        new AddFoodVersionRequest(
                            100m,
                            FoodQuantityUnit.Gram,
                            PreparationBasis.Prepared,
                            food.Protein,
                            food.Carbohydrate,
                            food.Fat,
                            FibreGrams: 0m,
                            PolyolGrams: 0m,
                            EthanolGrams: 0m,
                            ProviderCalories: food.Energy,
                            HouseFoodSource,
                            HouseFoodSourceVersion,
                            [])),
                    token));
            var created = Require(result.Food, result.Status == NutritionCommandStatus.Success, $"the house's {food.Name}", result);
            houseFoodVersionIds[food.Key] = created.CurrentVersion.Id;
        }
    }

    private async Task MakeHousePlansAsync()
    {
        foreach (var plan in HousePlans)
        {
            var result = await As<ICommercialApplicationService, CommercialCommandResult>(
                HouseOwnerActor,
                (service, token) => service.CreateProductAsync(
                    new CreateCoachingProductRequest(
                        plan.Name,
                        plan.Description,
                        new CreateProductOfferRequest(
                            plan.Label,
                            plan.Weeks,
                            OfferDurationUnit.Week,
                            plan.Price,
                            Currency,
                            [.. plan.Features.Select(feature => new OfferFeatureRequest(feature))]),
                        ProductKind.CoachingPlan,
                        plan.Tier),
                    token));
            var created = Require(result.Product, result.Status == CommercialCommandStatus.Success, $"the house's {plan.Name}", result);
            houseOffers[plan.Tier] = (created.Offers.Single().Id, plan);
        }
    }

    /// <summary>
    /// The meal plan the house's coach gives a trainee on Max: the paper's dishes as plates, a week that repeats; and since
    /// MP4b two more of the same plates at other servings for the trainees' shelf (<see cref="HouseShelfMealPlans"/>).
    /// </summary>
    private async Task BuildHouseMealPlanAsync()
    {
        async Task<Guid> PlateAsync(string name, string foodKey, decimal grams)
        {
            var created = await As<INutritionApplicationService, NutritionCommandResult>(
                HouseCoachActor,
                (service, token) => service.CreateRecipeAsync(
                    new CreateRecipeRequest(
                        name,
                        "Serve one plate.",
                        1m,
                        [new RecipeIngredientRequest(houseFoodVersionIds[foodKey], grams, FoodQuantityUnit.Gram, PreparationBasis.Prepared)],
                        Publish: true),
                    token));
            return Require(created.Recipe, created.Status == NutritionCommandStatus.Success, $"the house's {name}", created).VersionId;
        }

        var plates = new Dictionary<string, Guid>();
        foreach (var plate in HouseMealPlates)
        {
            plates[plate.Key] = await PlateAsync(plate.Name, plate.FoodKey, plate.Grams);
        }

        // The house's meal plan, then the same week at other servings for the trainees' shelf (MP4b): every option's
        // servings and the day's targets multiplied, the targets to whole numbers, as Duplicate multiplies them (MP1).
        var meals = HouseMealPlan;
        static decimal Times(decimal value, decimal multiplier, int decimals) =>
            Math.Round(value * multiplier, decimals, MidpointRounding.AwayFromZero);
        foreach (var shelfPlan in HouseShelfMealPlans)
        {
            var multiplier = shelfPlan.Multiplier;
            var slots = Enumerable.Range(0, meals.DayCount).SelectMany(day => meals.Slots.Select((slot, order) =>
                new MealPlanSlotRequest(
                    day,
                    order,
                    slot.Name,
                    [.. slot.PlateKeys.Select(key => new MealPlanChoiceRequest(plates[key], Times(1m, multiplier, 2)))])))
                .ToArray();
            var created = await As<INutritionApplicationService, NutritionCommandResult>(
                HouseCoachActor,
                (service, token) => service.CreateMealPlanAsync(
                    new CreateMealPlanRequest(
                        shelfPlan.Name,
                        meals.DayCount,
                        Times(meals.Calories, multiplier, 0),
                        Times(meals.Protein, multiplier, 0),
                        Times(meals.Carbohydrate, multiplier, 0),
                        Times(meals.Fat, multiplier, 0),
                        slots),
                    token));
            var draft = Require(created.MealPlan, created.Status == NutritionCommandStatus.Success, $"the house's {shelfPlan.Name}", created);
            var published = await As<INutritionApplicationService, NutritionCommandResult>(
                HouseCoachActor,
                (service, token) => service.PublishMealPlanVersionAsync(draft.VersionId, token));
            var plan = Require(
                published.MealPlan,
                published.Status == NutritionCommandStatus.Success,
                $"publish the house's {shelfPlan.Name}",
                published);
            houseShelfMealPlanIds[shelfPlan.Name] = plan.Id;
            if (shelfPlan.Name == meals.Name)
            {
                houseMealPlanVersionId = plan.VersionId;
            }
        }
    }

    /// <summary>The house's coach offers the three meal plans to its trainees, each with whom it suits and its order (MP4b).</summary>
    private async Task OfferHouseMealPlansAsync()
    {
        foreach (var shelfPlan in HouseShelfMealPlans)
        {
            var offered = await As<INutritionApplicationService, NutritionCommandResult>(
                HouseCoachActor,
                (service, token) => service.OfferHouseMealPlanAsync(
                    houseShelfMealPlanIds[shelfPlan.Name],
                    new OfferHouseMealPlanRequest(shelfPlan.Suits, shelfPlan.ShelfOrder),
                    token));
            Require(offered.HouseMealPlan, offered.Status == NutritionCommandStatus.Success, $"offer the house's {shelfPlan.Name}", offered);
        }
    }

    private async Task FillHouseSettingsAsync()
    {
        foreach (var (setting, value) in HouseSettingsFilled)
        {
            await SetHouseSettingAsync(setting, value);
        }
    }

    /// <summary>
    /// One setting changed by the platform admin, as the House page sends it: the version just read, so a change is
    /// kept beside the earlier ones with who made it. An empty value empties the setting.
    /// </summary>
    private async Task SetHouseSettingAsync(HouseSetting setting, string? value)
    {
        var admin = new DemoActor(platformAdminId, houseTenantId);
        var house = await As<IHouseAdminService, HouseAdminView>(admin, (service, token) => service.GetAsync(token));
        var current = house.Settings.Single(item => item.Setting == setting);
        var result = await As<IHouseAdminService, HouseSettingResult>(
            admin,
            (service, token) => service.ChangeSettingAsync(setting, new ChangeHouseSettingRequest(value, current.Version), token));
        Require(result.Status == HouseSettingStatus.Changed, $"the house's {setting}", result);
    }

    private DemoActor HouseOwnerActor => new(houseOwnerId, houseTenantId);

    private DemoActor HouseCoachActor => new(houseCoachId, houseTenantId);

    /// <summary>A house program as published, and its shelf listing once listed.</summary>
    private sealed class DemoHouseProgramState(DemoHouseProgram program, ProgramTemplateVersionView version)
    {
        public DemoHouseProgram Program { get; } = program;

        public ProgramTemplateVersionView Version { get; } = version;

        public Guid ListingId { get; set; }

        /// <summary>A session of the published version by its program week and name.</summary>
        public Guid SessionId(int week, string name) =>
            Version.Weeks.Single(item => item.WeekNumber == week).Sessions.Single(item => item.Name == name).Id;
    }
}
