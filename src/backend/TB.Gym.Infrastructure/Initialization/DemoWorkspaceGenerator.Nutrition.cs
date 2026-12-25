using TB.Gym.Modules.Nutrition;
using static TB.Gym.Infrastructure.Initialization.DemoStepFailedException;

namespace TB.Gym.Infrastructure.Initialization;

internal sealed partial class DemoWorkspaceGenerator
{
    private async Task BuildMealPlanAsync()
    {
        // Fictional coach-authored values are confined to the development demo.
        var foods = new (string Key, string Name, decimal Protein, decimal Carbs, decimal Fat, PreparationBasis Basis, AllergenCode[] Allergens)[]
        {
            ("yogurt", "Greek yogurt", 10m, 4m, 2m, PreparationBasis.AsSold, [AllergenCode.Milk]),
            ("oats", "Rolled oats", 13m, 68m, 7m, PreparationBasis.AsSold, [AllergenCode.GlutenCereals]),
            ("banana", "Banana", 1m, 23m, 0m, PreparationBasis.Raw, []),
            ("chicken", "Grilled chicken breast", 31m, 0m, 4m, PreparationBasis.Cooked, []),
            ("rice", "Cooked rice", 3m, 28m, 0m, PreparationBasis.Cooked, []),
            ("egg", "Boiled egg", 13m, 1m, 11m, PreparationBasis.Cooked, [AllergenCode.Eggs]),
        };
        var versions = new Dictionary<string, (Guid Id, PreparationBasis Basis)>();
        foreach (var food in foods)
        {
            var result = await As<INutritionApplicationService, NutritionCommandResult>(OwnerActor,
                (service, token) => service.CreateFoodAsync(new CreateFoodItemRequest(
                    food.Name, FoodProvenance.CoachAuthored, null, null, null,
                    new AddFoodVersionRequest(100m, FoodQuantityUnit.Gram, food.Basis,
                        food.Protein, food.Carbs, food.Fat, 0m, 0m, 0m, null,
                        $"{people.WorkspaceName} fictional demo values", "demo-v1", food.Allergens)), token));
            var created = Require(result.Food, result.Status == NutritionCommandStatus.Success, $"demo food {food.Name}", result);
            versions[food.Key] = (created.CurrentVersion.Id, food.Basis);
        }

        // Each recipe is saved and published in one step, as the recipe editor does (R4.4b).
        async Task<Guid> RecipeAsync(string name, string method, bool publish, (int Prep, int Cook) minutes, params (string Key, decimal Grams)[] ingredients)
        {
            var lines = ingredients.Select(item => new RecipeIngredientRequest(
                versions[item.Key].Id, item.Grams, FoodQuantityUnit.Gram, versions[item.Key].Basis)).ToArray();
            var created = await As<INutritionApplicationService, NutritionCommandResult>(OwnerActor,
                (service, token) => service.CreateRecipeAsync(new CreateRecipeRequest(
                    name, method, 1m, lines, Publish: publish, PrepMinutes: minutes.Prep, CookMinutes: minutes.Cook), token));
            return Require(created.Recipe, created.Status == NutritionCommandStatus.Success, $"demo recipe {name}", created).VersionId;
        }

        var breakfast = await RecipeAsync(
            "Yogurt, oats & banana",
            "Spoon the yogurt into a bowl, stir in the oats and leave them five minutes to soften. Slice the banana on top.",
            true,
            (5, 0),
            ("yogurt", 250m), ("oats", 60m), ("banana", 100m));
        var lunch = await RecipeAsync(
            "Grilled chicken & rice",
            "Season the chicken with salt, pepper and lemon, grill it four to five minutes a side and let it rest. Slice it over the warm rice.",
            true,
            (10, 15),
            ("chicken", 170m), ("rice", 220m));
        var snack = await RecipeAsync(
            "Yogurt & banana",
            "Slice the banana into the yogurt. Eat it within the hour, or the banana browns.",
            true,
            (3, 0),
            ("yogurt", 200m), ("banana", 120m));
        var alternative = await RecipeAsync(
            "Egg & rice bowl",
            "Peel and halve the eggs and lay them over the warm rice. A pinch of salt and chilli flakes finishes it.",
            true,
            (5, 12),
            ("egg", 160m), ("rice", 180m));
        // Two more for the recipe library, not in the plan: one ready, one still a draft.
        await RecipeAsync(
            "Chicken shawarma bowl",
            "Toss the sliced chicken with shawarma spices and sear it hot. Serve it on the rice with a spoon of yogurt thinned with lemon.",
            true,
            (15, 10),
            ("chicken", 180m), ("rice", 200m), ("yogurt", 60m));
        await RecipeAsync(
            "Banana oat pancakes",
            "Mash the banana, beat in the eggs and the oats, and cook small pancakes in a dry non-stick pan, two minutes a side.",
            false,
            (5, 10),
            ("banana", 120m), ("egg", 100m), ("oats", 50m));
        const int dayCount = 7;
        // Made as the builder makes a plan (NUT-013), so it carries notes for the client (NUT-019): the clients it
        // is assigned to read them above their meals, and their coach on their Nutrition tab.
        var content = new MealPlanDraftContent(
            $"{people.ShortName} everyday meals", 2000m, 120m, 220m, 65m,
            [.. Enumerable.Range(0, dayCount).Select(_ => new MealPlanDraftDay(
            [
                new MealPlanDraftMeal("Breakfast", [new MealPlanChoiceRequest(breakfast, 1m)]),
                new MealPlanDraftMeal("Lunch", [new MealPlanChoiceRequest(lunch, 1m), new MealPlanChoiceRequest(alternative, 1m)]),
                new MealPlanDraftMeal("Afternoon snack", [new MealPlanChoiceRequest(snack, 1m)]),
                new MealPlanDraftMeal("Dinner", [new MealPlanChoiceRequest(lunch, 1m), new MealPlanChoiceRequest(alternative, 1m)]),
            ]))],
            Notes: "Drink 2 to 3 litres of water a day, more on training days.\n"
                + "Lunch and dinner are built to the same numbers, so swap them freely.\n"
                + "Hungry in the evening? Have the afternoon snack later rather than skipping it.");
        var draft = await As<INutritionApplicationService, NutritionCommandResult>(OwnerActor,
            (service, token) => service.CreateMealPlanDraftAsync(new CreateMealPlanDraftRequest(null, null, null, content), token));
        var started = Require(draft.MealPlanDraft, draft.Status == NutritionCommandStatus.Success, "start demo meal plan", draft);
        var publication = await As<INutritionApplicationService, NutritionCommandResult>(OwnerActor,
            (service, token) => service.PublishMealPlanDraftAsync(started.Id, new PublishMealPlanDraftRequest(started.Version, false), token));
        mealPlanVersionId = Require(publication.MealPlan, publication.Status == NutritionCommandStatus.Success, "publish demo meal plan", publication).VersionId;
    }

    private void PlanNutrition(DemoClientState state)
    {
        timeline.At(calendar.At(-3, 8, 0), $"{state.Client.FirstName}: meal plan", () => AssignMealPlanAsync(state));
        foreach (var day in new[] { -2, -1 })
            timeline.At(calendar.At(day, 13, 0), $"{state.Client.FirstName}: meals {day}", () => LogMealsAsync(state, day, complete: true));
        timeline.At(calendar.EarlierToday(TimeSpan.FromHours(1)), $"{state.Client.FirstName}: meals today",
            () => LogMealsAsync(state, 0, complete: false));
    }

    private async Task AssignMealPlanAsync(DemoClientState state)
    {
        var client = state.Client;
        // Worked out by the energy model in force (critique B8b, NUT-015): version 2, development's, also takes the
        // workouts a week their program holds, so no demo calculation reads version 1's 1.80. Both demo clients with
        // a meal plan sit at a desk or work from home.
        var model = await As<INutritionApplicationService, EnergyModelView>(CoachOf(state),
            (service, _) => Task.FromResult(service.GetEnergyModel()));
        var workouts = model.Version == (int)EnergyModelVersion.Version2 ? WorkoutsPerWeekOn(client, -3) : (int?)null;
        var target = await As<INutritionApplicationService, NutritionCommandResult>(CoachOf(state),
            (service, token) => service.CalculateTargetsAsync(state.ClientProfileId,
                new CalculateNutritionTargetsRequest(MifflinStJeorBmrStrategy.Key,
                    client.StartWeight, client.HeightCentimeters, client.Age, FormulaSex.Female,
                    null, OccupationActivityType.Seated, client.Steps, -250m, null, 120m, 25m, true, workouts), token));
        var calculation = Require(target.Calculation, target.Status == NutritionCommandStatus.Success, $"{client.FirstName}: nutrition target", target);
        var assigned = await As<INutritionApplicationService, NutritionCommandResult>(CoachOf(state),
            (service, token) => service.AssignPlanAsync(state.ClientProfileId,
                new AssignNutritionPlanRequest(mealPlanVersionId, state.EnrollmentIds[^1], calculation.Id,
                    calendar.Day(-3), false), token));
        Require(assigned.ClientPlan, assigned.Status == NutritionCommandStatus.Success, $"{client.FirstName}: assign meals", assigned);
    }

    /// <summary>The workouts a week of the program a client is on that day, as the targets sheet fills them in.</summary>
    internal static int WorkoutsPerWeekOn(DemoClient client, int day)
    {
        var block = client.Blocks.Where(item => item.StartDay <= day).MaxBy(item => item.StartDay);
        return block is null
            ? 0
            : Math.Min(DemoWorkspaceCast.Program(block.ProgramKey).Sessions.Count, OccupationStepsActivityModelVersion2.MaximumWorkoutsPerWeek);
    }

    private async Task LogMealsAsync(DemoClientState state, int offset, bool complete)
    {
        var date = calendar.Day(offset);
        var actor = ClientActor(state);
        var day = await As<INutritionApplicationService, ClientNutritionDayView?>(actor,
            (service, token) => service.GetOwnDayAsync(date, token));
        var current = Require(day, day is not null, $"{state.Client.FirstName}: open meals {date}", date);
        foreach (var slot in current.Slots.Where(slot => complete || slot.Order == 0))
        {
            var selected = slot.Choices[slot.Order == 1 && offset == -1 ? 1 : 0];
            var result = await As<INutritionApplicationService, NutritionCommandResult>(actor,
                (service, token) => service.RecordOwnChoiceAsync(new RecordNutritionChoiceRequest(
                    current.PlanDayId, slot.Id, selected.Id, 1m, current.DailyLogVersion), token));
            current = Require(result.Day, result.Status == NutritionCommandStatus.Success, $"{state.Client.FirstName}: log {slot.Name}", result);
        }

        if (offset == 0 && state.Client.Key == "maya")
        {
            var extra = await As<INutritionApplicationService, NutritionCommandResult>(actor,
                (service, token) => service.AddOwnCustomFoodAsync(new AddNutritionCustomFoodRequest(
                    current.PlanDayId, "Afternoon coffee", 1m, FoodQuantityUnit.Serving,
                    95m, 3m, 12m, 4m, current.DailyLogVersion), token));
            current = Require(extra.Day, extra.Status == NutritionCommandStatus.Success, "Maya: extra food", extra);
        }

        if (complete)
        {
            var finished = await As<INutritionApplicationService, NutritionCommandResult>(actor,
                (service, token) => service.CompleteOwnLogAsync(current.DailyLogId!.Value,
                    new CompleteNutritionLogRequest(current.DailyLogVersion!.Value), token));
            Require(finished.Status == NutritionCommandStatus.Success, $"{state.Client.FirstName}: finish meals {date}", finished);
        }
    }
}
