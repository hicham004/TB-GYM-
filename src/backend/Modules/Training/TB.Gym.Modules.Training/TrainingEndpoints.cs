using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

public static class TrainingEndpoints
{
    /// <summary>A draft as the builder sends it, with room for the nulls it writes out in full.</summary>
    private const long MaximumDraftRequestBytes = ProgramDraftShape.MaximumContentLength * 3L;

    public static IEndpointRouteBuilder MapTrainingModule(this IEndpointRouteBuilder endpoints)
    {
        var coach = endpoints
            .MapGroup("/api/training")
            .RequireAuthorization(AuthorizationPolicies.TenantCoach)
            .WithMetadata(ClientSide.Private)
            .WithTags(TrainingModule.Name);

        coach.MapGet("/templates", async (
            int? skip,
            int? take,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var page = NormalizePage(skip, take, 25);
            return Results.Ok(await service.ListTemplatesAsync(page.Skip, page.Take, cancellationToken));
        })
            .WithName("ListProgramTemplates")
            .Produces<ProgramTemplatePage>();

        coach.MapGet("/templates/{templateId:guid}", async (
            Guid templateId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var template = await service.GetTemplateAsync(templateId, cancellationToken);
            return template is null ? Results.NotFound() : Results.Ok(template);
        })
        .WithName("GetProgramTemplate")
        .Produces<ProgramTemplateSummary>()
        .Produces(StatusCodes.Status404NotFound);

        coach.MapGet("/template-versions/{templateVersionId:guid}", async (
            Guid templateVersionId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var version = await service.GetTemplateVersionAsync(templateVersionId, cancellationToken);
            return version is null ? Results.NotFound() : Results.Ok(version);
        })
        .WithName("GetProgramTemplateVersion")
        .Produces<ProgramTemplateVersionView>()
        .Produces(StatusCodes.Status404NotFound);

        // A program and its versions are made only by publishing a draft (TRN-024): the direct template
        // writes the builder used before drafts are gone (audit INV-12).
        MapProgramDrafts(coach);

        coach.MapGet("/saved-sessions", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.ListSavedSessionsAsync(cancellationToken)))
            .WithName("ListSavedTrainingSessions")
            .Produces<SavedSessionView[]>();

        coach.MapPost("/saved-sessions", async (
            SaveSessionTemplateRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SaveSessionAsync(request, cancellationToken));
        })
        .WithName("SaveTrainingSessionTemplate")
        .Produces<SavedSessionView>()
        .ProducesValidationProblem();

        coach.MapGet("/clients/{clientProfileId:guid}/mesocycles", async (
            Guid clientProfileId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var items = await service.ListClientMesocyclesAsync(clientProfileId, cancellationToken);
            return items is null ? Results.NotFound() : Results.Ok(items);
        })
        .WithName("ListClientMesocycles")
        .Produces<MesocycleSummary[]>()
        .Produces(StatusCodes.Status404NotFound);

        coach.MapPost("/clients/{clientProfileId:guid}/mesocycles", async (
            Guid clientProfileId,
            AssignMesocycleRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AssignMesocycleAsync(clientProfileId, request, cancellationToken));
        })
        .WithName("AssignClientMesocycle")
        .Produces<TrainingMesocycleView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapGet("/mesocycles/{mesocycleId:guid}", async (
            Guid mesocycleId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var item = await service.GetMesocycleAsync(mesocycleId, cancellationToken);
            return item is null ? Results.NotFound() : Results.Ok(item);
        })
        .WithName("GetTrainingMesocycle")
        .Produces<TrainingMesocycleView>()
        .Produces(StatusCodes.Status404NotFound);

        coach.MapPut("/mesocycles/{mesocycleId:guid}/visibility", async (
            Guid mesocycleId,
            UpdateMesocycleVisibilityRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.UpdateMesocycleVisibilityAsync(mesocycleId, request, cancellationToken));
        })
        .WithName("UpdateMesocycleVisibility")
        .Produces<TrainingMesocycleView>()
        .ProducesProblem(StatusCodes.Status409Conflict);

        // "Ask how hard each set felt" (TRN-023, review plan F7): reached and refused exactly as the visibility above.
        coach.MapPut("/mesocycles/{mesocycleId:guid}/set-effort", async (
            Guid mesocycleId,
            UpdateMesocycleSetEffortRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.UpdateMesocycleSetEffortAsync(mesocycleId, request, cancellationToken));
        })
        .WithName("UpdateMesocycleSetEffort")
        .Produces<TrainingMesocycleView>()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPut("/clients/{clientProfileId:guid}/finished-programs", async (
            Guid clientProfileId,
            SetFinishedProgramsVisibilityRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SetFinishedProgramsVisibilityAsync(clientProfileId, request, cancellationToken));
        })
        .WithName("SetClientFinishedProgramsVisibility")
        .Produces<FinishedProgramsVisibilityView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPut("/mesocycles/{mesocycleId:guid}/weeks/{weekId:guid}/publish", async (
            Guid mesocycleId,
            Guid weekId,
            SetWeekPublishedRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SetWeekPublishedAsync(mesocycleId, weekId, request, cancellationToken));
        })
        .WithName("SetMesocycleWeekPublished")
        .Produces<TrainingMesocycleView>()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPut("/mesocycles/{mesocycleId:guid}/schedule", async (
            Guid mesocycleId,
            RescheduleMesocycleRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RescheduleMesocycleAsync(mesocycleId, request, cancellationToken));
        })
        .WithName("RescheduleMesocycle")
        .Produces<TrainingMesocycleView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPost("/mesocycles/{mesocycleId:guid}/cancel", async (
            Guid mesocycleId,
            CancelMesocycleRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CancelMesocycleAsync(mesocycleId, request, cancellationToken));
        })
        .WithName("CancelTrainingMesocycle")
        .Produces<TrainingMesocycleView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPost("/mesocycles/{mesocycleId:guid}/complete", async (
            Guid mesocycleId,
            CompleteMesocycleRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CompleteMesocycleAsync(mesocycleId, request, cancellationToken));
        })
        .WithName("CompleteTrainingMesocycle")
        .Produces<TrainingMesocycleView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPut("/mesocycles/{mesocycleId:guid}/sessions/{sessionId:guid}", async (
            Guid mesocycleId,
            Guid sessionId,
            ReplaceTrainingSessionRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ReplaceSessionAsync(mesocycleId, sessionId, request, cancellationToken));
        })
        .WithName("ReplaceFutureTrainingSession")
        .Produces<TrainingMesocycleView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPost("/week-progression/preview", async (
            PreviewWeekProgressionRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            try
            {
                return Results.Ok(await service.PreviewWeekProgressionAsync(request, cancellationToken));
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["progression"] = [exception.PersonMessage()],
                });
            }
        })
        .WithMetadata(AllowedWhileWorkspaceReadOnly.Instance)
        .WithMetadata(new RequestSizeLimitAttribute(MaximumDraftRequestBytes))
        .WithName("PreviewWeekProgression")
        .Produces<WeekProgressionPreviewView>()
        .ProducesValidationProblem();

        coach.MapPost("/mesocycles/{mesocycleId:guid}/progression/preview", async (
            Guid mesocycleId,
            ProgressionPreviewRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            try
            {
                var preview = await service.PreviewProgressionAsync(mesocycleId, request, cancellationToken);
                return preview is null ? Results.NotFound() : Results.Ok(preview);
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["progression"] = [exception.PersonMessage()],
                });
            }
            catch (InvalidOperationException exception)
            {
                return Results.Conflict(new
                {
                    code = "progression_conflict",
                    message = exception.PersonMessage(),
                });
            }
        })
        .WithMetadata(AllowedWhileWorkspaceReadOnly.Instance)
        .WithName("PreviewTrainingProgression")
        .Produces<ProgressionPreviewView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status404NotFound);

        coach.MapPost("/mesocycles/{mesocycleId:guid}/progression/apply", async (
            Guid mesocycleId,
            ApplyProgressionRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ApplyProgressionAsync(mesocycleId, request, cancellationToken));
        })
        .WithName("ApplyTrainingProgression")
        .Produces<TrainingMesocycleView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        // Editing a client's weeks in the builder's grid (TRN-028): preview saves nothing, apply carries out
        // exactly what the coach read.
        coach.MapPost("/mesocycles/{mesocycleId:guid}/edit/preview", async (
            Guid mesocycleId,
            PreviewProgramEditRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            try
            {
                var preview = await service.PreviewProgramEditAsync(mesocycleId, request, cancellationToken);
                return preview is null ? Results.NotFound() : Results.Ok(preview);
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["edit"] = [exception.PersonMessage()],
                });
            }
            catch (InvalidOperationException exception)
            {
                return Results.Conflict(new
                {
                    code = "program_edit_conflict",
                    message = exception.PersonMessage(),
                });
            }
        })
        .WithMetadata(AllowedWhileWorkspaceReadOnly.Instance)
        .WithMetadata(new RequestSizeLimitAttribute(MaximumDraftRequestBytes))
        .WithName("PreviewProgramEdit")
        .Produces<ProgramEditPreviewView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status404NotFound);

        coach.MapPost("/mesocycles/{mesocycleId:guid}/edit/apply", async (
            Guid mesocycleId,
            ApplyProgramEditRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ApplyProgramEditAsync(mesocycleId, request, cancellationToken));
        })
        .WithMetadata(new RequestSizeLimitAttribute(MaximumDraftRequestBytes))
        .WithName("ApplyProgramEdit")
        .Produces<TrainingMesocycleView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status404NotFound);

        coach.MapGet("/mesocycles/{mesocycleId:guid}/training-maxes", async (
            Guid mesocycleId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var view = await service.GetTrainingMaxesAsync(mesocycleId, cancellationToken);
            return view is null ? Results.NotFound() : Results.Ok(view);
        })
        .WithName("GetTrainingMaxes")
        .Produces<TrainingMaxesView>()
        .Produces(StatusCodes.Status404NotFound);

        coach.MapPost("/mesocycles/{mesocycleId:guid}/training-maxes/preview", async (
            Guid mesocycleId,
            PreviewTrainingMaxesRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            try
            {
                var preview = await service.PreviewTrainingMaxesAsync(mesocycleId, request, cancellationToken);
                return preview is null ? Results.NotFound() : Results.Ok(preview);
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["maxes"] = [exception.PersonMessage()],
                });
            }
            catch (InvalidOperationException exception)
            {
                return Results.Conflict(new
                {
                    code = "training_maxes_conflict",
                    message = exception.PersonMessage(),
                });
            }
        })
        .WithMetadata(AllowedWhileWorkspaceReadOnly.Instance)
        .WithName("PreviewTrainingMaxes")
        .Produces<TrainingMaxesPreviewView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status404NotFound);

        coach.MapPost("/mesocycles/{mesocycleId:guid}/training-maxes/apply", async (
            Guid mesocycleId,
            ApplyTrainingMaxesRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ApplyTrainingMaxesAsync(mesocycleId, request, cancellationToken));
        })
        .WithName("ApplyTrainingMaxes")
        .Produces<TrainingMesocycleView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPut("/mesocycles/{mesocycleId:guid}/name", async (
            Guid mesocycleId,
            RenameMesocycleRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RenameMesocycleAsync(mesocycleId, request, cancellationToken));
        })
        .WithName("RenameMesocycle")
        .Produces<TrainingMesocycleView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapGet("/clients/{clientProfileId:guid}/exercises/{exerciseId:guid}/history", async (
            Guid clientProfileId,
            Guid exerciseId,
            int? skip,
            int? take,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var page = NormalizePage(skip, take, 50);
            var history = await service.GetExerciseHistoryAsync(
                clientProfileId,
                exerciseId,
                page.Skip,
                page.Take,
                cancellationToken);
            return history is null ? Results.NotFound() : Results.Ok(history);
        })
        .WithName("GetClientExerciseHistory")
        .Produces<ExerciseHistoryPage>()
        .Produces(StatusCodes.Status404NotFound);

        // The coach's read of what the client's own "personal records" shows (R3.3b, TRN-019).
        coach.MapGet("/clients/{clientProfileId:guid}/personal-records", async (
            Guid clientProfileId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var records = await service.GetClientPersonalRecordsAsync(clientProfileId, cancellationToken);
            return records is null ? Results.NotFound() : Results.Ok(records);
        })
        .WithName("GetClientTrainingPersonalRecords")
        .Produces<ClientPersonalRecordsResult>()
        .Produces(StatusCodes.Status404NotFound);

        // The coach's read of what the client's own Training page shows, with the weeks not yet shared
        // (R3.4a, TRN-020, TRN-022).
        coach.MapGet("/clients/{clientProfileId:guid}/program", async (
            Guid clientProfileId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var program = await service.GetClientProgramAsync(clientProfileId, cancellationToken);
            return program is null ? Results.NotFound() : Results.Ok(program);
        })
        .WithName("GetClientTrainingProgram")
        .Produces<CoachClientProgramView>()
        .Produces(StatusCodes.Status404NotFound);

        // The coach applies where the client's lifts stand, one lift or all of them (notes plan N6c, STR-020;
        // decision 21). A write like any other: never open while the workspace is read-only for an unpaid bill.
        coach.MapPost("/clients/{clientProfileId:guid}/lift-weights/apply", async (
            Guid clientProfileId,
            ApplyLiftWeightsRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ApplyLiftWeightsAsync(clientProfileId, request, cancellationToken));
        })
        .WithName("ApplyLiftWeights")
        .Produces<LiftWeightsAppliedView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound);

        // Where the client's latest program ended, for Assign program to start from (P4c, STR-014).
        coach.MapGet("/clients/{clientProfileId:guid}/previous-maxes", async (
            Guid clientProfileId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var maxes = await service.GetPreviousProgramMaxesAsync(clientProfileId, cancellationToken);
            return maxes is null ? Results.NotFound() : Results.Ok(maxes);
        })
        .WithName("GetPreviousProgramMaxes")
        .Produces<PreviousProgramMaxesView>()
        .Produces(StatusCodes.Status404NotFound);

        // The house's programs for its trainees (TRN-034, notes plan N9c3): its staff offer published programs, each
        // with whom it suits and its place in a run of blocks. Every route answers 404 outside the house.
        coach.MapGet("/house-programs", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var listings = await service.ListHouseProgramsAsync(cancellationToken);
            return listings is null ? Results.NotFound() : Results.Ok(listings);
        })
        .WithName("ListHousePrograms")
        .Produces<IReadOnlyList<HouseProgramListingView>>()
        .Produces(StatusCodes.Status404NotFound);

        coach.MapPut("/templates/{templateId:guid}/house-listing", async (
            Guid templateId,
            OfferHouseProgramRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.OfferHouseProgramAsync(templateId, request, cancellationToken));
        })
        .WithName("OfferHouseProgram")
        .Produces<HouseProgramListingView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPost("/templates/{templateId:guid}/house-listing/withdraw", async (
            Guid templateId,
            WithdrawHouseProgramRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.WithdrawHouseProgramAsync(templateId, request, cancellationToken));
        })
        .WithName("WithdrawHouseProgram")
        .Produces<HouseProgramListingView>()
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        var client = endpoints
            .MapGroup("/api/training/me")
            .RequireAuthorization(AuthorizationPolicies.TenantClient)
            .WithTags(TrainingModule.Name);

        // A self-directed trainee of the house reads its programs and starts one under a Pro+ pass (TRN-034).
        client.MapGet("/house-programs", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var programs = await service.GetHouseProgramsAsync(cancellationToken);
            return programs is null ? Results.NotFound() : Results.Ok(programs);
        })
        .WithName("GetMyHousePrograms")
        .Produces<HouseProgramsView>()
        .Produces(StatusCodes.Status404NotFound);

        // A program's page by its listing (TRN-043, trainee plan CX20a5): the shelf's own item, week 1 in full, one word on
        // the later weeks and Day A's try. Not found outside the house, for anyone but a current self-directed trainee and
        // for a listing the shelf leaves out.
        client.MapGet("/house-programs/{listingId:guid}", async (
            Guid listingId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var page = await service.GetMyHouseProgramAsync(listingId, cancellationToken);
            return page is null ? Results.NotFound() : Results.Ok(page);
        })
        .WithName("GetMyHouseProgram")
        .Produces<HouseProgramPageView>()
        .Produces(StatusCodes.Status404NotFound);

        client.MapPost("/house-programs/{listingId:guid}/start", async (
            Guid listingId,
            StartHouseProgramRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.StartHouseProgramAsync(listingId, request, cancellationToken));
        })
        .WithName("StartMyHouseProgram")
        .Produces<HouseProgramStartedView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // The trainee stops a program they started from the list, so its days are free at once (TRN-041, the trainee fix
        // plan's CX20a3). Not found outside the house, for anyone but its own self-directed trainee and for a program
        // not started from the list (a coach's on Max).
        client.MapPost("/house-programs/started/{programId:guid}/stop", async (
            Guid programId,
            StopHouseProgramRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.StopHouseProgramAsync(programId, request, cancellationToken));
        })
        .WithName("StopMyHouseProgram")
        .Produces<HouseProgramStoppedView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // TB Gym's one offer from the trainee's log and "Not interested" (TRN-047, TRN-049, the trainee fix plan's CX21a). Not
        // found outside the house and for anyone but its current self-directed trainee; the write is not found on Max too.
        client.MapGet("/offers", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var offers = await service.GetMyOffersAsync(cancellationToken);
            return offers is null ? Results.NotFound() : Results.Ok(offers);
        })
        .WithName("GetMyOffers")
        .Produces<TraineeOffersView>()
        .Produces(StatusCodes.Status404NotFound);

        client.MapPut("/offers/{kind}/{subjectId:guid}/not-interested", async (
            string kind,
            Guid subjectId,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            var result = await service.DeclineMyOfferAsync(kind, subjectId, cancellationToken);
            return result.Status == TrainingCommandStatus.Success ? Results.NoContent() : ToResult(result);
        })
        .WithName("DeclineMyOffer")
        .Produces(StatusCodes.Status204NoContent)
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // The trainee follows TB Gym's starter, the program marked Start here, with no plan, and stops it (TRN-038,
        // trainee plan CX11a1). Not found outside the house and for anyone but its own self-directed trainee. Since CX11a3
        // both answer with the starter's read, as every change of the follow's days does.
        client.MapGet("/starter", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var starter = await service.GetMyStarterAsync(cancellationToken);
            return starter is null ? Results.NotFound() : Results.Ok(starter);
        })
        .WithName("GetMyStarter")
        .Produces<StarterView>()
        .Produces(StatusCodes.Status404NotFound);

        client.MapPost("/starter", async (
            FollowStarterRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.FollowStarterAsync(request, cancellationToken));
        })
        .WithName("FollowMyStarter")
        .Produces<StarterView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPost("/starter/{followId:guid}/stop", async (
            Guid followId,
            StopStarterFollowRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.StopStarterFollowAsync(followId, request, cancellationToken));
        })
        .WithName("StopMyStarter")
        .Produces<StarterView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // The follow's days, kept as dates alone (TRN-038, trainee plan CX11a3; the coachless plan's default 10): its first
        // day, a paused house week and a moved session. Each answers with the starter's read.
        client.MapPut("/starter/{followId:guid}/starts-on", async (
            Guid followId,
            MoveStarterStartRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.MoveStarterStartAsync(followId, request, cancellationToken));
        })
        .WithName("MoveMyStarterStart")
        .Produces<StarterView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPut("/starter/{followId:guid}/pauses/{weekOf}", async (
            Guid followId,
            DateOnly weekOf,
            StarterDayChangeRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.PauseStarterWeekAsync(followId, weekOf, request, cancellationToken));
        })
        .WithName("PauseMyStarterWeek")
        .Produces<StarterView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapDelete("/starter/{followId:guid}/pauses/{weekOf}", async (
            Guid followId,
            DateOnly weekOf,
            [FromBody] StarterDayChangeRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ResumeStarterWeekAsync(followId, weekOf, request, cancellationToken));
        })
        .WithName("ResumeMyStarterWeek")
        .Produces<StarterView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPut("/starter/{followId:guid}/moves/{sessionId:guid}", async (
            Guid followId,
            Guid sessionId,
            MoveStarterSessionRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.MoveStarterSessionAsync(followId, sessionId, request, cancellationToken));
        })
        .WithName("MoveMyStarterSession")
        .Produces<StarterView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapDelete("/starter/{followId:guid}/moves/{sessionId:guid}", async (
            Guid followId,
            Guid sessionId,
            [FromBody] StarterDayChangeRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.PutBackStarterSessionAsync(followId, sessionId, request, cancellationToken));
        })
        .WithName("PutBackMyStarterSession")
        .Produces<StarterView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // A session of TB Gym's program read before it starts: the page START opens (TRN-038, trainee plan CX11a3).
        client.MapGet("/house-sessions/{sessionId:guid}", async (
            Guid sessionId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var session = await service.GetMyHouseSessionAsync(sessionId, cancellationToken);
            return session is null ? Results.NotFound() : Results.Ok(session);
        })
        .WithName("GetMyHouseSession")
        .Produces<HouseSessionView>()
        .Produces(StatusCodes.Status404NotFound);

        coach.MapGet("/clients/{clientProfileId:guid}/workouts/{workoutExecutionId:guid}", async (
            Guid clientProfileId,
            Guid workoutExecutionId,
            int? notesSkip,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.GetCoachWorkoutAsync(
                clientProfileId, workoutExecutionId, Math.Max(0, notesSkip ?? 0), cancellationToken);
            return result is null ? Results.NotFound() : Results.Ok(result);
        })
        .WithName("GetCoachWorkoutDetail")
        .Produces<CoachWorkoutDetailResult>()
        .Produces(StatusCodes.Status404NotFound);

        client.MapGet("/upcoming", async (
            int? skip,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetUpcomingAsync(Math.Max(0, skip ?? 0), cancellationToken)))
        .WithName("GetMyUpcomingTraining")
        .Produces<ClientTrainingUpcomingView>();

        client.MapGet("/today", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetTodayAsync(cancellationToken)))
            .WithName("GetMyTrainingToday")
            .Produces<ClientTrainingDayResult>();

        client.MapGet("/week", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetMyWeekAsync(cancellationToken)))
            .WithName("GetMyTrainingWeek")
             .Produces<ClientTrainingWeekView>();

        // The twelve exercises with the newest records and how many more there are, or every one with all=true (CX37a).
        client.MapGet("/personal-records", async (
            bool? all,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetMyPersonalRecordsAsync(all ?? false, cancellationToken)))
            .WithName("GetMyTrainingPersonalRecords")
            .Produces<ClientPersonalRecordsResult>();

        // A trainee of TB Gym's own sets of one lift over time, with its records (STR-028, CX37a): the coach's lift
        // history turned to the caller, the same page of 1 to 100 sets.
        client.MapGet("/exercises/{exerciseId:guid}/history", async (
            Guid exerciseId,
            int? skip,
            int? take,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var page = NormalizePage(skip, take, 50);
            var history = await service.GetMyExerciseHistoryAsync(exerciseId, page.Skip, page.Take, cancellationToken);
            return history is null ? Results.NotFound() : Results.Ok(history);
        })
        .WithName("GetMyExerciseHistory")
        .Produces<MyExerciseHistoryResult>()
        .Produces(StatusCodes.Status404NotFound);

        client.MapGet("/program", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetMyProgramAsync(cancellationToken)))
            .WithName("GetMyTrainingProgram")
            .Produces<ClientTrainingProgramView>();

        client.MapGet("/history", async (
            int? skip,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetMyWorkoutHistoryAsync(Math.Max(0, skip ?? 0), cancellationToken)))
            .WithName("GetMyWorkoutHistory")
            .Produces<ClientWorkoutHistoryPage>();

        client.MapGet("/programs/{programId:guid}/summary", async (
            Guid programId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.GetMyProgramSummaryAsync(programId, cancellationToken);
            return result is null ? Results.NotFound() : Results.Ok(result);
        })
        .WithName("GetMyProgramSummary")
        .Produces<ClientProgramSummaryResult>()
        .Produces(StatusCodes.Status404NotFound);

        // A program's and the starter's end (TRN-050, trainee plan CX22a): the house's self-directed trainee whom nobody
        // coaches reads first numbers against last and what comes next; not found for anyone else. Nothing is written.
        client.MapGet("/programs/{programId:guid}/end", async (
            Guid programId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.GetMyProgramEndAsync(programId, cancellationToken);
            return result is null ? Results.NotFound() : Results.Ok(result);
        })
        .WithName("GetMyProgramEnd")
        .Produces<ProgramEndResult>()
        .Produces(StatusCodes.Status404NotFound);

        client.MapGet("/starter/{followId:guid}/end", async (
            Guid followId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.GetMyStarterEndAsync(followId, cancellationToken);
            return result is null ? Results.NotFound() : Results.Ok(result);
        })
        .WithName("GetMyStarterEnd")
        .Produces<ProgramEndResult>()
        .Produces(StatusCodes.Status404NotFound);

        client.MapPost("/sessions/{sessionId:guid}/start", async (
            Guid sessionId,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.StartWorkoutAsync(sessionId, cancellationToken));
        })
        .WithName("StartMyWorkout")
        .Produces<WorkoutExecutionView>()
        .Produces(StatusCodes.Status403Forbidden)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPut("/workouts/{workoutExecutionId:guid}/sets/{setPerformanceId:guid}", async (
            Guid workoutExecutionId,
            Guid setPerformanceId,
            RecordSetActualRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RecordSetActualAsync(
                workoutExecutionId,
                setPerformanceId,
                request,
                cancellationToken));
        })
        .WithName("RecordMyTrainingSet")
        .Produces<WorkoutSetSaveView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPut("/workouts/{workoutExecutionId:guid}/exercises/{exercisePerformanceId:guid}/substitution", async (
            Guid workoutExecutionId,
            Guid exercisePerformanceId,
            SubstituteExerciseRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SubstituteExerciseAsync(
                workoutExecutionId,
                exercisePerformanceId,
                request,
                cancellationToken));
        })
        .WithName("SubstituteMyTrainingExercise")
        .Produces<WorkoutExecutionView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPost("/workouts/{workoutExecutionId:guid}/complete", async (
            Guid workoutExecutionId,
            CompleteWorkoutRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CompleteWorkoutAsync(workoutExecutionId, request, cancellationToken));
        })
        .WithName("CompleteMyWorkout")
        .Produces<WorkoutExecutionView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        // A workout of one's own (TRN-033, notes plan N9b2): a client of the house logs it from the pool. Its sets are
        // saved and it is finished by the two routes above, as a program's workout is.
        client.MapPost("/workouts", async (
            StartOwnWorkoutRequest? request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            // An empty start carries nothing, so its body may be left out.
            return ToResult(await service.StartOwnWorkoutAsync(request ?? new StartOwnWorkoutRequest(), cancellationToken));
        })
        .WithName("StartMyOwnWorkout")
        .Produces<OwnWorkoutView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPost("/workouts/{workoutExecutionId:guid}/exercises", async (
            Guid workoutExecutionId,
            AddOwnWorkoutExerciseRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AddOwnWorkoutExerciseAsync(workoutExecutionId, request, cancellationToken));
        })
        .WithName("AddMyOwnWorkoutExercise")
        .Produces<OwnWorkoutView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapDelete("/workouts/{workoutExecutionId:guid}/exercises/{exercisePerformanceId:guid}", async (
            Guid workoutExecutionId,
            Guid exercisePerformanceId,
            [FromBody] OwnWorkoutChangeRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RemoveOwnWorkoutExerciseAsync(
                workoutExecutionId,
                exercisePerformanceId,
                request,
                cancellationToken));
        })
        .WithName("RemoveMyOwnWorkoutExercise")
        .Produces<OwnWorkoutView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPost("/workouts/{workoutExecutionId:guid}/exercises/{exercisePerformanceId:guid}/sets", async (
            Guid workoutExecutionId,
            Guid exercisePerformanceId,
            OwnWorkoutSetRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AddOwnWorkoutSetAsync(
                workoutExecutionId,
                exercisePerformanceId,
                request,
                cancellationToken));
        })
        .WithName("AddMyOwnWorkoutSet")
        .Produces<OwnWorkoutView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapDelete("/workouts/{workoutExecutionId:guid}/sets/{setPerformanceId:guid}", async (
            Guid workoutExecutionId,
            Guid setPerformanceId,
            [FromBody] OwnWorkoutSetRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RemoveOwnWorkoutSetAsync(
                workoutExecutionId,
                setPerformanceId,
                request,
                cancellationToken));
        })
        .WithName("RemoveMyOwnWorkoutSet")
        .Produces<OwnWorkoutView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // A workout of one's own started by mistake leaves the record, its rows kept (ADR 0042, the trainee fix plan's T9a).
        client.MapPost("/workouts/{workoutExecutionId:guid}/discard", async (
            Guid workoutExecutionId,
            OwnWorkoutChangeRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            var result = await service.DiscardOwnWorkoutAsync(workoutExecutionId, request, cancellationToken);
            return result.Status == TrainingCommandStatus.Success ? Results.NoContent() : ToResult(result);
        })
        .WithName("DiscardMyOwnWorkout")
        .Produces(StatusCodes.Status204NoContent)
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // A finished workout of one's own leaves the record, its rows kept (ADR 0042, the trainee fix plan's T9b).
        client.MapPost("/workouts/{workoutExecutionId:guid}/remove", async (
            Guid workoutExecutionId,
            OwnWorkoutChangeRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            var result = await service.RemoveOwnWorkoutAsync(workoutExecutionId, request, cancellationToken);
            return result.Status == TrainingCommandStatus.Success ? Results.NoContent() : ToResult(result);
        })
        .WithName("RemoveMyOwnWorkout")
        .Produces(StatusCodes.Status204NoContent)
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // A logged set of a finished workout of one's own corrected, its old numbers kept (ADR 0042, T9b).
        client.MapPut("/workouts/{workoutExecutionId:guid}/sets/{setPerformanceId:guid}/correction", async (
            Guid workoutExecutionId,
            Guid setPerformanceId,
            CorrectWorkoutSetRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CorrectOwnWorkoutSetAsync(
                workoutExecutionId, setPerformanceId, request, cancellationToken));
        })
        .WithName("CorrectMyOwnWorkoutSet")
        .Produces<ClientWorkoutDetailResult>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // One of the client's workouts, running or finished, with what they may do with it now (the trainee fix plan's T9a).
        client.MapGet("/workouts/{workoutExecutionId:guid}", async (
            Guid workoutExecutionId,
            int? notesSkip,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.GetMyWorkoutAsync(
                workoutExecutionId, Math.Max(0, notesSkip ?? 0), cancellationToken);
            return result is null ? Results.NotFound() : Results.Ok(result);
        })
        .WithName("GetMyWorkout")
        .Produces<ClientWorkoutDetailResult>()
        .Produces(StatusCodes.Status404NotFound);

        // Routines (TRN-036, the trainee fix plan's T10a): a trainee's workouts of their own saved to start again. Not
        // found while the house's setting keeps them switched off; a start from one is the start route above.
        client.MapGet("/routines", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
            ToResult(await service.GetMyRoutinesAsync(cancellationToken)))
        .WithName("GetMyRoutines")
        .Produces<WorkoutRoutinesView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound);

        client.MapPost("/routines", async (
            SaveWorkoutRoutineRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SaveMyRoutineAsync(request, cancellationToken));
        })
        .WithName("SaveMyRoutine")
        .Produces<WorkoutRoutineView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPut("/routines/{routineId:guid}", async (
            Guid routineId,
            ChangeWorkoutRoutineRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ChangeMyRoutineAsync(routineId, request, cancellationToken));
        })
        .WithName("ChangeMyRoutine")
        .Produces<WorkoutRoutineView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        // A routine is a template, so it is deleted outright; the workouts started from it stay (TRN-036).
        client.MapDelete("/routines/{routineId:guid}", async (
            Guid routineId,
            [FromBody] RemoveWorkoutRoutineRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            var result = await service.RemoveMyRoutineAsync(routineId, request, cancellationToken);
            return result.Status == TrainingCommandStatus.Success ? Results.NoContent() : ToResult(result);
        })
        .WithName("RemoveMyRoutine")
        .Produces(StatusCodes.Status204NoContent)
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        var member = endpoints
            .MapGroup("/api/training/workouts")
            .RequireAuthorization(AuthorizationPolicies.TenantMember)
            .WithTags(TrainingModule.Name);

        member.MapPost("/{workoutExecutionId:guid}/notes", async (
            Guid workoutExecutionId,
            AddWorkoutNoteRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AddWorkoutNoteAsync(workoutExecutionId, request, cancellationToken));
        })
        .WithName("AddWorkoutNote")
        .Produces<WorkoutExecutionView>()
        .ProducesValidationProblem();

        return endpoints;
    }

    /// <summary>
    /// A coach's working copies of programs in the builder (TRN-024): each person reads and writes only
    /// their own, and a draft becomes a version only through publish.
    /// </summary>
    private static void MapProgramDrafts(RouteGroupBuilder coach)
    {
        coach.MapGet("/program-drafts", async (
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.ListProgramDraftsAsync(cancellationToken)))
            .WithName("ListProgramDrafts")
            .Produces<ProgramDraftSummary[]>();

        coach.MapGet("/program-drafts/{draftId:guid}", async (
            Guid draftId,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var draft = await service.GetProgramDraftAsync(draftId, cancellationToken);
            return draft is null ? Results.NotFound() : Results.Ok(draft);
        })
        .WithName("GetProgramDraft")
        .Produces<ProgramDraftView>()
        .Produces(StatusCodes.Status404NotFound);

        coach.MapPost("/program-drafts", async (
            CreateProgramDraftRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CreateProgramDraftAsync(request, cancellationToken));
        })
        .WithName("CreateProgramDraft")
        .WithMetadata(new RequestSizeLimitAttribute(MaximumDraftRequestBytes))
        .Produces<ProgramDraftSaveView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPut("/program-drafts/{draftId:guid}", async (
            Guid draftId,
            SaveProgramDraftRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SaveProgramDraftAsync(draftId, request, cancellationToken));
        })
        .WithName("SaveProgramDraft")
        .WithMetadata(new RequestSizeLimitAttribute(MaximumDraftRequestBytes))
        .Produces<ProgramDraftSaveView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPost("/program-drafts/{draftId:guid}/discard", async (
            Guid draftId,
            DiscardProgramDraftRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            var result = await service.DiscardProgramDraftAsync(draftId, request, cancellationToken);
            return result.Status == TrainingCommandStatus.Success ? Results.NoContent() : ToResult(result);
        })
        .WithName("DiscardProgramDraft")
        .Produces(StatusCodes.Status204NoContent)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPost("/program-drafts/{draftId:guid}/publish", async (
            Guid draftId,
            PublishProgramDraftRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            ITrainingApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.PublishProgramDraftAsync(draftId, request, cancellationToken));
        })
        .WithName("PublishProgramDraft")
        .Produces<ProgramTemplateVersionView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);
    }

    private static IResult ToResult(TrainingCommandResult result) =>
        result.Status switch
        {
            TrainingCommandStatus.Success => Results.Ok(
                (object?)result.TemplateVersion ??
                result.Mesocycle ??
                (object?)result.SavedSession ??
                (object?)result.SetSave ??
                (object?)result.Draft ??
                (object?)result.FinishedPrograms ??
                (object?)result.LiftWeights ??
                (object?)result.OwnWorkout ??
                (object?)result.HouseListing ??
                (object?)result.HouseProgramStarted ??
                (object?)result.WorkoutDetail ??
                (object?)result.Routine ??
                (object?)result.Routines ??
                (object?)result.Starter ??
                (object?)result.HouseProgramStopped ??
                result.WorkoutExecution),
            TrainingCommandStatus.NotFound => Results.NotFound(),
            TrainingCommandStatus.Forbidden => Results.Forbid(),
            TrainingCommandStatus.Invalid => Results.ValidationProblem(
                result.Errors ?? new Dictionary<string, string[]>()),
            _ => Results.Conflict(new
            {
                code = result.Code ?? "training_conflict",
                message = result.Message ?? "Training state changed or conflicts with another request.",
            }),
        };

    private static (int Skip, int Take) NormalizePage(int? skip, int? take, int defaultTake) =>
        (Math.Max(skip ?? 0, 0), Math.Clamp(take ?? defaultTake, 1, 100));
}
