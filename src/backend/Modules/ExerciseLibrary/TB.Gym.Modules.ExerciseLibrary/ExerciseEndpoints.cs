using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.ExerciseLibrary;

public static class ExerciseEndpoints
{
    public static IEndpointRouteBuilder MapExerciseLibraryModule(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints
            .MapGroup("/api/exercises")
            .RequireAuthorization(AuthorizationPolicies.TenantCoach)
            .WithTags(ExerciseLibraryModule.Name);

        // movementPattern and ids repeat: ?movementPattern=HorizontalPush&movementPattern=VerticalPush;
        // patterns=true adds the library's count per pattern, facets=true the library page's filters, and
        // status reads the exercises in use (the default), the archived ones or both (critique B9).
        group.MapGet("/", async (
            string? query,
            ExerciseEquipment? equipment,
            MovementPattern[]? movementPattern,
            MuscleGroup? muscle,
            ExerciseClassification? classification,
            string? typeName,
            string? tag,
            ExerciseListStatus? status,
            Guid[]? ids,
            bool? patterns,
            bool? facets,
            int? skip,
            int? take,
            IExerciseLibraryApplicationService service,
            CancellationToken cancellationToken) =>
        {
            if (ids is { Length: > ExerciseSearchRequest.MaximumIds })
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["ids"] = [$"Ask for at most {ExerciseSearchRequest.MaximumIds} exercises at once."],
                });
            }

            if (status is { } asked && !Enum.IsDefined(asked))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["status"] = ["Ask for Active, Archived or Both."],
                });
            }

            return Results.Ok(await service.SearchAsync(
                new ExerciseSearchRequest(
                    query,
                    equipment,
                    movementPattern,
                    muscle,
                    classification,
                    tag,
                    status ?? ExerciseListStatus.Active,
                    skip ?? 0,
                    take is null or 0 ? 50 : take.Value,
                    ids,
                    patterns ?? false,
                    typeName,
                    facets ?? false),
                cancellationToken));
        })
            .WithName("SearchExercises")
            .Produces<ExerciseSearchResult>()
            .ProducesValidationProblem();

        group.MapGet("/{exerciseId:guid}", async (
            Guid exerciseId,
            IExerciseLibraryApplicationService service,
            CancellationToken cancellationToken) =>
        {
            var exercise = await service.GetAsync(exerciseId, cancellationToken);
            return exercise is null ? Results.NotFound() : Results.Ok(exercise);
        })
        .WithName("GetExercise")
        .Produces<ExerciseView>()
        .Produces(StatusCodes.Status404NotFound);

        group.MapPost("/", async (
            CreateExerciseRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IExerciseLibraryApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CreateAsync(request, cancellationToken));
        })
        .WithName("CreateExercise")
        .Produces<ExerciseView>(StatusCodes.Status201Created)
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPut("/{exerciseId:guid}", async (
            Guid exerciseId,
            UpdateExerciseRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IExerciseLibraryApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.UpdateAsync(exerciseId, request, cancellationToken));
        })
        .WithName("UpdateExercise")
        .Produces<ExerciseView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPut("/{exerciseId:guid}/archive", async (
            Guid exerciseId,
            SetExerciseArchivedRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IExerciseLibraryApplicationService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.SetArchivedAsync(exerciseId, request, cancellationToken));
        })
        .WithName("SetExerciseArchived")
        .Produces<ExerciseView>()
        .ProducesProblem(StatusCodes.Status409Conflict);

        // The house's pool (LIB-006): a group of its own, since a client never passes the library's TenantCoach group.
        // Reads only; a trainee writes nothing to the pool.
        var pool = endpoints
            .MapGroup("/api/exercise-pool")
            .RequireAuthorization(AuthorizationPolicies.TenantClient)
            .WithTags(ExerciseLibraryModule.Name);

        // movementPattern repeats as the library's does; nothing reads archived exercises here. The query is read in
        // plain words and part is Legs or Arms (LIB-010); a part it does not know answers 400, as a muscle does.
        pool.MapGet("/", async (
            string? query,
            ExerciseEquipment? equipment,
            MovementPattern[]? movementPattern,
            MuscleGroup? muscle,
            ExerciseClassification? classification,
            string? typeName,
            BodyPart? part,
            int? skip,
            int? take,
            IExercisePoolService service,
            CancellationToken cancellationToken) =>
        {
            if (part is { } asked && !PlainSearchWords.Parts.ContainsKey(asked))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["part"] = ["Ask for Legs or Arms."],
                });
            }

            var page = await service.SearchAsync(
                new ExercisePoolSearchRequest(
                    query,
                    equipment,
                    movementPattern,
                    muscle,
                    classification,
                    typeName,
                    skip ?? 0,
                    take is null or 0 ? 50 : take.Value,
                    part),
                cancellationToken);
            return page is null ? Results.NotFound() : Results.Ok(page);
        })
        .WithName("SearchExercisePool")
        .Produces<ExercisePoolPage>()
        .Produces(StatusCodes.Status404NotFound)
        .ProducesValidationProblem();

        pool.MapGet("/{exerciseId:guid}", async (
            Guid exerciseId,
            IExercisePoolService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.GetAsync(exerciseId, cancellationToken);
            return result is null ? Results.NotFound() : Results.Ok(result);
        })
        .WithName("GetExercisePoolExercise")
        .Produces<ExercisePoolExerciseResult>()
        .Produces(StatusCodes.Status404NotFound);

        // Exercises of one's own (LIB-008, T11a): a current client of the house adds, renames and removes their own,
        // private to them. Every route answers as missing while the house's setting is empty.
        var own = endpoints
            .MapGroup("/api/exercise-library/me/own")
            .RequireAuthorization(AuthorizationPolicies.TenantClient)
            .WithTags(ExerciseLibraryModule.Name);

        own.MapGet("/", async (IOwnExerciseService service, CancellationToken cancellationToken) =>
            ToResult(await service.ListAsync(cancellationToken)))
        .WithName("GetOwnExercises")
        .Produces<OwnExercisesView>()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound);

        own.MapPost("/", async (
            AddOwnExerciseRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IOwnExerciseService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.AddAsync(request, cancellationToken));
        })
        .WithName("AddOwnExercise")
        .Produces<OwnExerciseView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        own.MapPut("/{exerciseId:guid}", async (
            Guid exerciseId,
            ChangeOwnExerciseRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IOwnExerciseService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ChangeAsync(exerciseId, request, cancellationToken));
        })
        .WithName("ChangeOwnExercise")
        .Produces<OwnExerciseView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        own.MapDelete("/{exerciseId:guid}", async (
            Guid exerciseId,
            [FromBody] RemoveOwnExerciseRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IOwnExerciseService service,
            CancellationToken cancellationToken) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RemoveAsync(exerciseId, request, cancellationToken));
        })
        .WithName("RemoveOwnExercise")
        .Produces(StatusCodes.Status204NoContent)
        .Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict);

        return endpoints;
    }

    private static IResult ToResult(OwnExerciseResult result) =>
        result.Status switch
        {
            OwnExerciseStatus.Success when result.List is { } list => Results.Ok(list),
            OwnExerciseStatus.Success => Results.Ok(result.Exercise),
            OwnExerciseStatus.Removed => Results.NoContent(),
            OwnExerciseStatus.NotFound => Results.NotFound(),
            OwnExerciseStatus.Forbidden => Results.Forbid(),
            OwnExerciseStatus.Invalid => Results.ValidationProblem(
                result.Errors ?? new Dictionary<string, string[]>()),
            _ => Results.Conflict(new
            {
                code = result.Code ?? "own_exercise_conflict",
                message = result.Message ?? "The exercise changed or conflicts with what you keep.",
            }),
        };

    private static IResult ToResult(ExerciseCommandResult result) =>
        result.Status switch
        {
            ExerciseCommandStatus.Success => Results.Ok(result.Exercise),
            ExerciseCommandStatus.NotFound => Results.NotFound(),
            ExerciseCommandStatus.Invalid => Results.ValidationProblem(
                result.Errors ?? new Dictionary<string, string[]>()),
            _ => Results.Conflict(new
            {
                code = result.Code ?? "exercise_conflict",
                message = result.Message ?? "The exercise changed or conflicts with existing data.",
            }),
        };
}
