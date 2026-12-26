using System.Text;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Nutrition;

public static class NutritionEndpoints
{
    /// <summary>A draft as the builder sends it, with room for the nulls it writes out in full.</summary>
    private const long MaximumDraftRequestBytes = MealPlanDraftShape.MaximumContentLength * 3L;

    private const long MaximumRecipeDraftRequestBytes = RecipeDraftShape.MaximumContentLength * 3L;

    public static IEndpointRouteBuilder MapNutritionModule(this IEndpointRouteBuilder endpoints)
    {
        var coach = endpoints.MapGroup("/api/nutrition")
            .RequireAuthorization(AuthorizationPolicies.TenantCoach)
            .WithMetadata(ClientSide.Private)
            .WithTags(NutritionModule.Name);

        coach.MapGet("/ai-drafts/availability", (INutritionApplicationService service) => Results.Ok(service.GetAiAvailability()))
            .WithName("GetAiMealDraftAvailability").Produces<AiMealDraftAvailabilityView>();

        coach.MapGet("/settings", async (INutritionApplicationService service, CancellationToken token) => Results.Ok(await service.GetSettingsAsync(token))).WithName("GetNutritionSettings").Produces<NutritionWorkspaceSettingsView>();
        coach.MapPut("/settings", async (UpdateNutritionSettingsRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.UpdateSettingsAsync(request, token));
        }).WithName("UpdateNutritionSettings").Produces<NutritionWorkspaceSettingsView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict)
            // Workspace-wide calculation defaults and the AI allowance are a Settings page (R4.4c).
            .RequireAuthorization(AuthorizationPolicies.TenantOwner);

        // The workspace's foods, or with archived=true only those archived (R4.4c).
        coach.MapGet("/foods", async (string? query, bool? archived, int? skip, int? take, INutritionApplicationService service, CancellationToken token) =>
        {
            var page = Page(skip, take);
            return Results.Ok(await service.ListFoodsAsync(query, archived ?? false, page.Skip, page.Take, token));
        }).WithName("ListFoodItems").Produces<FoodItemPage>();
        coach.MapPost("/foods", async (CreateFoodItemRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CreateFoodAsync(request, token));
        }).WithName("CreateFoodItem").Produces<FoodItemView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPost("/foods/{foodItemId:guid}/versions", async (Guid foodItemId, AddFoodVersionRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AddFoodVersionAsync(foodItemId, request, token));
        }).WithName("AddFoodItemVersion").Produces<FoodItemView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPut("/foods/{foodItemId:guid}/archive", async (Guid foodItemId, SetFoodArchivedRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SetFoodArchivedAsync(foodItemId, request, token));
        }).WithName("SetFoodItemArchived").Produces<FoodItemView>().ProducesProblem(StatusCodes.Status409Conflict).Produces(StatusCodes.Status404NotFound);
        coach.MapGet("/providers/usda/search", async (string query, FoodSearchKind? kind, int? skip, int? take, INutritionApplicationService service, CancellationToken token) =>
        {
            var page = Page(skip, take);
            return Results.Ok(await service.SearchUsdaAsync(query, kind ?? FoodSearchKind.Basic, page.Skip, page.Take, token));
        }).WithName("SearchUsdaFoodDataCentral").Produces<ProviderFoodSearchPage>();
        coach.MapPost("/providers/usda/import", async (ImportUsdaFoodRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ImportUsdaFoodAsync(request, token));
        }).WithName("ImportUsdaFoodDataCentralFood").Produces<FoodItemView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status503ServiceUnavailable);
        // Raw-to-cooked conversions, each a yield and a retention factor (NUT-001, audit INV-6): the recipe
        // editor weighs a raw food cooked through one. They replace the single-factor routes no screen called.
        coach.MapGet("/cooking-conversions", async (string? query, int? skip, int? take, INutritionApplicationService service, CancellationToken token) =>
        {
            var page = Page(skip, take);
            return Results.Ok(await service.ListCookingConversionsAsync(query, page.Skip, page.Take, token));
        }).WithName("ListCookingConversions").Produces<CookingConversionPage>();
        coach.MapPost("/cooking-conversions", async (CreateCookingConversionRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CreateCookingConversionAsync(request, token));
        }).WithName("CreateCookingConversion").Produces<CookingConversionView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict);

        // published=true is the meal-plan builder's panel; status is the Recipes page's filter (critique B5c2).
        coach.MapGet("/recipes", async (string? query, int? skip, int? take, bool? published, RecipeListStatus? status, INutritionApplicationService service, CancellationToken token) =>
        {
            var page = Page(skip, take);
            return Results.Ok(await service.ListRecipesAsync(query, page.Skip, page.Take, published == true, status ?? RecipeListStatus.All, token));
        }).WithName("ListRecipes").Produces<RecipePage>();
        coach.MapGet("/recipes/{recipeId:guid}", async (Guid recipeId, INutritionApplicationService service, CancellationToken token) =>
        {
            var recipe = await service.GetRecipeAsync(recipeId, token);
            return recipe is null ? Results.NotFound() : Results.Ok(recipe);
        }).WithName("GetRecipe").Produces<RecipeDetail>().Produces(StatusCodes.Status404NotFound);
        coach.MapPost("/recipes", async (CreateRecipeRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CreateRecipeAsync(request, token));
        }).WithName("CreateRecipe").Produces<RecipeSummary>().ProducesValidationProblem();
        coach.MapPost("/recipes/{recipeId:guid}/versions", async (Guid recipeId, AddRecipeVersionRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AddRecipeVersionAsync(recipeId, request, token));
        }).WithName("AddRecipeVersion").Produces<RecipeSummary>().ProducesValidationProblem().Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPost("/recipe-versions/{recipeVersionId:guid}/publish", async (Guid recipeVersionId, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.PublishRecipeVersionAsync(recipeVersionId, token));
        }).WithName("PublishRecipeVersion").Produces<RecipeSummary>().ProducesProblem(StatusCodes.Status409Conflict);

        // The recipe editor's working copies (NUT-014, critique B5d), kept as the builders keep theirs.
        coach.MapGet("/recipe-drafts", async (string? query, INutritionApplicationService service, CancellationToken token) =>
            Results.Ok(await service.ListRecipeDraftsAsync(query, token)))
            .WithName("ListRecipeDrafts").Produces<RecipeDraftSummary[]>();
        coach.MapGet("/recipe-drafts/{draftId:guid}", async (Guid draftId, INutritionApplicationService service, CancellationToken token) =>
        {
            var draft = await service.GetRecipeDraftAsync(draftId, token);
            return draft is null ? Results.NotFound() : Results.Ok(draft);
        }).WithName("GetRecipeDraft").Produces<RecipeDraftView>().Produces(StatusCodes.Status404NotFound);
        coach.MapPost("/recipe-drafts", async (CreateRecipeDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CreateRecipeDraftAsync(request, token));
        }).WithName("CreateRecipeDraft").WithMetadata(new RequestSizeLimitAttribute(MaximumRecipeDraftRequestBytes))
            .Produces<RecipeDraftSaveView>().ProducesValidationProblem().Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPut("/recipe-drafts/{draftId:guid}", async (Guid draftId, SaveRecipeDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SaveRecipeDraftAsync(draftId, request, token));
        }).WithName("SaveRecipeDraft").WithMetadata(new RequestSizeLimitAttribute(MaximumRecipeDraftRequestBytes))
            .Produces<RecipeDraftSaveView>().ProducesValidationProblem().Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPost("/recipe-drafts/{draftId:guid}/discard", async (Guid draftId, DiscardRecipeDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            var result = await service.DiscardRecipeDraftAsync(draftId, request, token);
            return result.Status == NutritionCommandStatus.Success ? Results.NoContent() : ToResult(result);
        }).WithName("DiscardRecipeDraft").Produces(StatusCodes.Status204NoContent).Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPost("/recipe-drafts/{draftId:guid}/publish", async (Guid draftId, PublishRecipeDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.PublishRecipeDraftAsync(draftId, request, token));
        }).WithName("PublishRecipeDraft").Produces<RecipeSummary>().ProducesValidationProblem().Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapGet("/meal-plans", async (int? skip, int? take, INutritionApplicationService service, CancellationToken token) =>
        {
            var page = Page(skip, take);
            return Results.Ok(await service.ListMealPlansAsync(page.Skip, page.Take, token));
        }).WithName("ListMealPlanTemplates").Produces<MealPlanTemplatePage>();
        // A meal plan and its versions are made only by publishing a draft (NUT-013): the direct create,
        // version and publish routes are gone (audit INV-12).

        coach.MapGet("/meal-plans/{mealPlanTemplateId:guid}", async (Guid mealPlanTemplateId, INutritionApplicationService service, CancellationToken token) =>
        {
            var plan = await service.GetMealPlanAsync(mealPlanTemplateId, token);
            return plan is null ? Results.NotFound() : Results.Ok(plan);
        }).WithName("GetMealPlanTemplate").Produces<MealPlanTemplateDetail>().Produces(StatusCodes.Status404NotFound);
        coach.MapGet("/meal-plan-versions/{mealPlanVersionId:guid}", async (Guid mealPlanVersionId, INutritionApplicationService service, CancellationToken token) =>
        {
            var version = await service.GetMealPlanVersionAsync(mealPlanVersionId, token);
            return version is null ? Results.NotFound() : Results.Ok(version);
        }).WithName("GetMealPlanTemplateVersion").Produces<MealPlanVersionView>().Produces(StatusCodes.Status404NotFound);

        // The house's meal plans for its trainees (NUT-020, MP4a): its staff offer a published plan with whom it suits
        // and an optional order, by the listing's version. Every route answers 404 outside the house.
        coach.MapGet("/house-meal-plans", async (INutritionApplicationService service, CancellationToken token) =>
        {
            var listings = await service.ListHouseMealPlansAsync(token);
            return listings is null ? Results.NotFound() : Results.Ok(listings);
        }).WithName("ListHouseMealPlans").Produces<IReadOnlyList<HouseMealPlanListingView>>().Produces(StatusCodes.Status404NotFound);
        coach.MapPut("/meal-plans/{mealPlanTemplateId:guid}/house-listing", async (Guid mealPlanTemplateId, OfferHouseMealPlanRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.OfferHouseMealPlanAsync(mealPlanTemplateId, request, token));
        }).WithName("OfferHouseMealPlan").Produces<HouseMealPlanListingView>().ProducesValidationProblem().Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPost("/meal-plans/{mealPlanTemplateId:guid}/house-listing/withdraw", async (Guid mealPlanTemplateId, WithdrawHouseMealPlanRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.WithdrawHouseMealPlanAsync(mealPlanTemplateId, request, token));
        }).WithName("WithdrawHouseMealPlan").Produces<HouseMealPlanListingView>().Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        // The meal-plan builder's working copies (NUT-013, R4.4a), as the program builder keeps them.
        coach.MapGet("/meal-plan-drafts", async (INutritionApplicationService service, CancellationToken token) =>
            Results.Ok(await service.ListMealPlanDraftsAsync(token)))
            .WithName("ListMealPlanDrafts").Produces<MealPlanDraftSummary[]>();
        coach.MapGet("/meal-plan-drafts/{draftId:guid}", async (Guid draftId, INutritionApplicationService service, CancellationToken token) =>
        {
            var draft = await service.GetMealPlanDraftAsync(draftId, token);
            return draft is null ? Results.NotFound() : Results.Ok(draft);
        }).WithName("GetMealPlanDraft").Produces<MealPlanDraftView>().Produces(StatusCodes.Status404NotFound);
        coach.MapPost("/meal-plan-drafts", async (CreateMealPlanDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CreateMealPlanDraftAsync(request, token));
        }).WithName("CreateMealPlanDraft").WithMetadata(new RequestSizeLimitAttribute(MaximumDraftRequestBytes))
            .Produces<MealPlanDraftSaveView>().ProducesValidationProblem().Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPut("/meal-plan-drafts/{draftId:guid}", async (Guid draftId, SaveMealPlanDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SaveMealPlanDraftAsync(draftId, request, token));
        }).WithName("SaveMealPlanDraft").WithMetadata(new RequestSizeLimitAttribute(MaximumDraftRequestBytes))
            .Produces<MealPlanDraftSaveView>().ProducesValidationProblem().Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPost("/meal-plan-drafts/{draftId:guid}/discard", async (Guid draftId, DiscardMealPlanDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            var result = await service.DiscardMealPlanDraftAsync(draftId, request, token);
            return result.Status == NutritionCommandStatus.Success ? Results.NoContent() : ToResult(result);
        }).WithName("DiscardMealPlanDraft").Produces(StatusCodes.Status204NoContent).Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);
        coach.MapPost("/meal-plan-drafts/{draftId:guid}/publish", async (Guid draftId, PublishMealPlanDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.PublishMealPlanDraftAsync(draftId, request, token));
        }).WithName("PublishMealPlanDraft").Produces<MealPlanTemplateSummary>().ProducesValidationProblem().Produces(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        // The meal-plan builder's daily target (critique B5c2): the macro split worked out, recorded
        // nowhere, and the caller's clients' latest targets to start from (ADR 0026).
        coach.MapGet("/macro-split", (decimal? calorieTarget, decimal? proteinGrams, decimal? fatPercentage, decimal? bodyweightKilograms, bool? isEnergyDeficit, INutritionApplicationService service) =>
            ToResult(service.PreviewMacroSplit(calorieTarget, proteinGrams, fatPercentage, bodyweightKilograms, isEnergyDeficit == true)))
            .WithName("PreviewMacroSplit").Produces<MacroSplitView>().ProducesValidationProblem();
        coach.MapGet("/client-targets", async (INutritionApplicationService service, CancellationToken token) =>
            Results.Ok(await service.ListClientTargetsAsync(token)))
            .WithName("ListClientTargets").Produces<ClientTargetsList>();

        // Energy version 2 (critique B8a, NUT-015): what new calculations take, and the targets sheet's numbers worked
        // out as the coach types, recorded nowhere. The preview is a POST, so a client's body stays out of addresses,
        // and checks the token like every other (audit SEC-4).
        coach.MapGet("/energy-model", (INutritionApplicationService service) => Results.Ok(service.GetEnergyModel()))
            .WithName("GetNutritionEnergyModel").Produces<EnergyModelView>();
        coach.MapPost("/energy-preview", async (PreviewEnergyRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(service.PreviewEnergy(request));
        }).WithMetadata(AllowedWhileWorkspaceReadOnly.Instance)
            .WithName("PreviewNutritionEnergy").Produces<EnergyPreviewView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict);

        // A client that is not in the workspace is 404 on every route that names one (SEC-8), as in the
        // other modules; a client whose Nutrition is closed is 403.
        coach.MapPost("/clients/{clientProfileId:guid}/calculations", async (Guid clientProfileId, CalculateNutritionTargetsRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CalculateTargetsAsync(clientProfileId, request, token));
        }).WithName("CalculateClientNutritionTargets").Produces<NutritionCalculationView>().ProducesValidationProblem().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        // The coach's own macros (NUT-008, INV-2): recorded with why, as new targets for the next plan.
        coach.MapPost("/clients/{clientProfileId:guid}/calculations/{calculationSnapshotId:guid}/macro-overrides", async (Guid clientProfileId, Guid calculationSnapshotId, CreateMacroOverrideRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.OverrideMacrosAsync(clientProfileId, calculationSnapshotId, request, token));
        }).WithName("OverrideClientNutritionMacros").Produces<NutritionCalculationRecord>().ProducesValidationProblem().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        coach.MapPut("/clients/{clientProfileId:guid}/allergens", async (Guid clientProfileId, ReplaceClientAllergensRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ReplaceClientAllergensAsync(clientProfileId, request, token));
        }).WithName("ReplaceClientDeclaredAllergens").Produces(StatusCodes.Status200OK).ProducesValidationProblem().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        coach.MapGet("/clients/{clientProfileId:guid}/allergens", async (Guid clientProfileId, INutritionApplicationService service, CancellationToken token) =>
            ToReadResult(await service.GetClientAllergensAsync(clientProfileId, token)))
            .WithName("GetClientDeclaredAllergens").Produces<ClientAllergensView>().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        coach.MapGet("/clients/{clientProfileId:guid}/calculations", async (Guid clientProfileId, int? take, INutritionApplicationService service, CancellationToken token) =>
            ToReadResult(await service.ListCalculationsAsync(clientProfileId, Math.Clamp(take ?? 5, 1, 20), token)))
            .WithName("ListClientNutritionCalculations").Produces<NutritionCalculationRecord[]>().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        coach.MapGet("/clients/{clientProfileId:guid}/plans", async (Guid clientProfileId, INutritionApplicationService service, CancellationToken token) =>
            ToReadResult(await service.ListClientPlansAsync(clientProfileId, token)))
            .WithName("ListClientNutritionPlans").Produces<ClientNutritionPlanSummary[]>().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        coach.MapPost("/clients/{clientProfileId:guid}/plans", async (Guid clientProfileId, AssignNutritionPlanRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AssignPlanAsync(clientProfileId, request, token));
        }).WithName("AssignClientNutritionPlan").Produces<ClientNutritionPlanSummary>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict).Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);

        coach.MapPost("/clients/{clientProfileId:guid}/plans/{planId:guid}/cancel", async (Guid clientProfileId, Guid planId, CancelNutritionPlanRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CancelPlanAsync(clientProfileId, planId, request, token));
        }).WithName("CancelClientNutritionPlan").Produces<ClientNutritionPlanSummary>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict).Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);

        coach.MapPost("/ai-drafts", async (GenerateAiMealDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.GenerateAiDraftAsync(request, token));
        }).WithName("GenerateAiMealDraft").Produces<AiMealDraftView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict).ProducesProblem(StatusCodes.Status503ServiceUnavailable);
        coach.MapPost("/ai-drafts/{operationId:guid}/review", async (Guid operationId, ReviewAiMealDraftRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ReviewAiDraftAsync(operationId, request, token));
        }).WithName("ReviewAiMealDraft").Produces<AiMealDraftView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict);

        var client = endpoints.MapGroup("/api/nutrition/me").RequireAuthorization(AuthorizationPolicies.TenantClient).WithTags(NutritionModule.Name);
        // A date with no meal plan, or none the client may see now, answers JSON null: "nothing here" is an
        // answer, and a 404 was a console error for every day a client without a plan opened (AUTH-12). Why
        // there is none is the access answer's to say (GET /api/client-access/me).
        client.MapGet("/day", async (DateOnly? localDate, INutritionApplicationService service, CancellationToken token) =>
        {
            var day = await service.GetOwnDayAsync(localDate, token);
            return day is null ? Results.Text("null", "application/json", Encoding.UTF8) : Results.Ok(day);
        }).WithName("GetOwnNutritionDay")
            .WithDescription("The client's nutrition day, or JSON null when there is none for that date.")
            .Produces<ClientNutritionDayView>();
        client.MapGet("/recipes/{recipeId:guid}", async (Guid recipeId, INutritionApplicationService service, CancellationToken token) =>
        {
            var recipe = await service.GetOwnRecipeAsync(recipeId, token);
            return recipe is null ? Results.NotFound() : Results.Ok(recipe);
        }).WithName("GetOwnPlanRecipe").Produces<ClientPlanRecipeView>().Produces(StatusCodes.Status404NotFound);
        client.MapPut("/choices", async (RecordNutritionChoiceRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RecordOwnChoiceAsync(request, token));
        }).WithName("RecordOwnNutritionChoice").Produces<ClientNutritionDayView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict).Produces(StatusCodes.Status403Forbidden);
        client.MapPost("/custom-foods", async (AddNutritionCustomFoodRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AddOwnCustomFoodAsync(request, token));
        }).WithName("AddOwnNutritionCustomFood").Produces<ClientNutritionDayView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict).Produces(StatusCodes.Status403Forbidden);
        client.MapPost("/custom-foods/{foodId:guid}/reverse", async (Guid foodId, ReverseNutritionCustomFoodRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ReverseOwnCustomFoodAsync(foodId, request, token));
        }).WithName("ReverseOwnNutritionCustomFood").Produces<ClientNutritionDayView>().ProducesProblem(StatusCodes.Status409Conflict).Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        client.MapPost("/logs/{dailyLogId:guid}/complete", async (Guid dailyLogId, CompleteNutritionLogRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CompleteOwnLogAsync(dailyLogId, request, token));
        }).WithName("CompleteOwnNutritionLog").Produces<ClientNutritionDayView>().ProducesProblem(StatusCodes.Status409Conflict).Produces(StatusCodes.Status403Forbidden);

        // The calorie log of the house's own trainees (NUT-016, ADR 0045): 404 outside the house and to anyone who is not
        // its self-directed trainee, 403 on no tier. Each write answers with the day as the read does.
        client.MapGet("/food-log", async (DateOnly? date, INutritionApplicationService service, CancellationToken token) =>
            ToFoodLogResult(await service.GetOwnFoodLogAsync(date, token)))
            .WithName("GetOwnFoodLog").Produces<FoodLogDayView>().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        client.MapPost("/food-log/entries", async (AddFoodLogEntryRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToFoodLogResult(await service.AddOwnFoodLogEntryAsync(request, token));
        }).WithName("AddOwnFoodLogEntry").Produces<FoodLogDayView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        client.MapPost("/food-log/entries/{entryId:guid}/correct", async (Guid entryId, CorrectFoodLogEntryRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToFoodLogResult(await service.CorrectOwnFoodLogEntryAsync(entryId, request, token));
        }).WithName("CorrectOwnFoodLogEntry").Produces<FoodLogDayView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        client.MapPost("/food-log/entries/{entryId:guid}/remove", async (Guid entryId, RemoveFoodLogEntryRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToFoodLogResult(await service.RemoveOwnFoodLogEntryAsync(entryId, request, token));
        }).WithName("RemoveOwnFoodLogEntry").Produces<FoodLogDayView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        client.MapGet("/foods", async (string? query, int? skip, int? take, INutritionApplicationService service, CancellationToken token) =>
        {
            var page = Page(skip, take);
            return ToFoodLogResult(await service.ListOwnFoodLogFoodsAsync(query, page.Skip, page.Take, token));
        }).WithName("ListOwnFoodLogFoods").Produces<FoodLogFoodPage>().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);

        // The house's shelf of meal plans (NUT-021, MP4b): behind the calorie log's door, read on every tier; a listing off
        // the shelf answers 404.
        client.MapGet("/meal-plans", async (INutritionApplicationService service, CancellationToken token) =>
            ToShelfResult(await service.GetOwnHouseMealPlansAsync(token)))
            .WithName("ListOwnHouseMealPlans").Produces<HouseMealPlanShelfView>().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        client.MapGet("/meal-plans/{listingId:guid}", async (Guid listingId, INutritionApplicationService service, CancellationToken token) =>
            ToShelfResult(await service.GetOwnHouseMealPlanAsync(listingId, token)))
            .WithName("GetOwnHouseMealPlan").Produces<HouseMealPlanPageView>().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        // A trainee starts a plan of the shelf as their own (NUT-021, MP4c): no key, since the plan that runs answers a retry.
        client.MapPost("/meal-plans/{listingId:guid}/start", async (Guid listingId, StartHouseMealPlanRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.StartOwnHouseMealPlanAsync(listingId, request, token));
        }).WithName("StartOwnHouseMealPlan").Produces<HouseMealPlanStartedView>().ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        // A trainee stops the plan they picked that runs (NUT-021, MP4d), at the version they read; a stop already made answers
        // again, so no key.
        client.MapPost("/meal-plans/running/stop", async (StopHouseMealPlanRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.StopOwnHouseMealPlanAsync(request, token));
        }).WithName("StopOwnHouseMealPlan").Produces<HouseMealPlanStoppedView>().ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);

        // A trainee's own numbers (NUT-017): behind the calorie log's door, then Pro and Max alone (403 to read on Free, 409
        // to write); numbers off on every tier. Each target write answers with the numbers as the read does.
        client.MapGet("/target", async (INutritionApplicationService service, CancellationToken token) =>
            ToOwnTargetResult(await service.GetOwnTargetAsync(token)))
            .WithName("GetOwnTarget").Produces<OwnNumbersView>().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        client.MapPost("/target", async (WorkOutOwnTargetRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToOwnTargetResult(await service.WorkOutOwnTargetAsync(request, token));
        }).WithName("WorkOutOwnTarget").Produces<OwnNumbersView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        client.MapPost("/target/own", async (ChooseOwnTargetRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToOwnTargetResult(await service.ChooseOwnTargetAsync(request, token));
        }).WithName("ChooseOwnTarget").Produces<OwnNumbersView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        client.MapPut("/numbers", async (SetOwnNumbersRequest request, HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToOwnTargetResult(await service.SetOwnNumbersAsync(request, token));
        }).WithName("SetOwnNumbers").Produces<OwnNumbersPreferenceView>().ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);

        // The weekly move (NUT-018, L122): this house week weighed once when Food asks, no key needed since the server names
        // the week; a second call answers with the check already kept.
        client.MapPost("/target/weekly-check", async (HttpContext context, IAntiforgery antiforgery, INutritionApplicationService service, CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToOwnTargetResult(await service.WeighOwnTargetWeekAsync(token));
        }).WithName("WeighOwnTargetWeek").Produces<OwnNumbersView>().ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);

        return endpoints;
    }

    private static IResult ToResult(NutritionCommandResult result) => result.Status switch
    {
        NutritionCommandStatus.Success => Results.Ok((object?)result.Settings ?? result.Food ?? (object?)result.Recipe ?? result.MealPlan ?? (object?)result.Calculation ?? result.CookingConversion ?? (object?)result.CalculationRecord ?? result.ClientPlan ?? (object?)result.Day ?? (object?)result.AiDraft ?? (object?)result.MealPlanDraft ?? (object?)result.MacroSplit ?? result.RecipeDraft ?? (object?)result.EnergyPreview ?? result.HouseMealPlan ?? (object?)result.HouseMealPlanStarted ?? result.HouseMealPlanStopped),
        NutritionCommandStatus.NotFound => Results.NotFound(),
        NutritionCommandStatus.Forbidden => Results.Forbid(),
        NutritionCommandStatus.Invalid => Results.ValidationProblem(result.Errors ?? new Dictionary<string, string[]>()),
        NutritionCommandStatus.ProviderUnavailable => Results.Problem(
            result.Message,
            statusCode: StatusCodes.Status503ServiceUnavailable,
            title: result.Code ?? "nutrition_provider_unavailable",
            extensions: new Dictionary<string, object?> { ["code"] = result.Code ?? "nutrition_provider_unavailable", ["message"] = result.Message }),
        _ => Results.Conflict(new { code = result.Code ?? "nutrition_conflict", message = result.Message ?? "Nutrition state changed or conflicts with another request." }),
    };

    private static IResult ToFoodLogResult(FoodLogResult result) => result.Status switch
    {
        NutritionCommandStatus.Success => Results.Ok((object?)result.Day ?? result.Foods),
        NutritionCommandStatus.NotFound => Results.NotFound(),
        NutritionCommandStatus.Forbidden => Results.Forbid(),
        NutritionCommandStatus.Invalid => Results.ValidationProblem(result.Errors ?? new Dictionary<string, string[]>()),
        _ => Results.Conflict(new { code = result.Code ?? "food_log_conflict", message = result.Message ?? "Your day changed. Reload it and try again." }),
    };

    private static IResult ToShelfResult(HouseMealPlanShelfResult result) => result.Status switch
    {
        NutritionCommandStatus.Success => Results.Ok((object?)result.Shelf ?? result.Page),
        NutritionCommandStatus.NotFound => Results.NotFound(),
        _ => Results.Forbid(),
    };

    private static IResult ToOwnTargetResult(OwnTargetResult result) => result.Status switch
    {
        NutritionCommandStatus.Success => Results.Ok((object?)result.Numbers ?? result.Preference),
        NutritionCommandStatus.NotFound => Results.NotFound(),
        NutritionCommandStatus.Forbidden => Results.Forbid(),
        NutritionCommandStatus.Invalid => Results.ValidationProblem(result.Errors ?? new Dictionary<string, string[]>()),
        _ => Results.Conflict(new { code = result.Code ?? "own_target_conflict", message = result.Message ?? "Your numbers changed. Reload them and try again." }),
    };

    private static IResult ToReadResult<T>(ClientNutritionRead<T> read) where T : class => read.Reach switch
    {
        ClientNutritionReach.Allowed => Results.Ok(read.Value),
        ClientNutritionReach.NotFound => Results.NotFound(),
        _ => Results.Forbid(),
    };

    private static (int Skip, int Take) Page(int? skip, int? take) => (Math.Max(skip ?? 0, 0), Math.Clamp(take ?? 25, 1, 100));
}
