using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Http.Headers;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Progress;

public static class ProgressEndpoints
{
    // Progress photos are images only. The multipart reader is bounded well below the exercise
    // media limit so an oversized body is rejected while streaming rather than after buffering.
    private const long MaximumPhotoBytes = 15L * 1024L * 1024L;
    private const long MaximumPhotoRequestBytes = MaximumPhotoBytes + (1L * 1024L * 1024L);

    public static IEndpointRouteBuilder MapProgressModule(this IEndpointRouteBuilder endpoints)
    {
        var client = endpoints.MapGroup("/api/progress/me")
            .RequireAuthorization(AuthorizationPolicies.TenantClient)
            .WithTags(ProgressModule.Name);

        client.MapGet("/span", async (
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            var span = await service.GetOwnBodyweightSpanAsync(token);
            return span is null ? Results.NotFound() : Results.Ok(span);
        }).WithName("GetOwnBodyweightSpan").Produces<BodyweightHistorySpanView>()
            .Produces(StatusCodes.Status404NotFound);

        client.MapGet("", async (
            DateOnly? from,
            DateOnly? to,
            RecordedMassUnit? displayUnit,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            try
            {
                var view = await service.GetOwnAsync(from, to, displayUnit ?? RecordedMassUnit.Kilogram, token);
                return view is null ? Results.NotFound() : Results.Ok(view);
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["range"] = [exception.PersonMessage()],
                });
            }
        }).WithName("GetOwnProgress").Produces<ProgressView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound);

        client.MapPost("/bodyweight", async (
            RecordBodyweightRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RecordOwnAsync(request, token));
        }).WithName("RecordOwnBodyweight").Produces<BodyweightObservationView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPut("/bodyweight/{observationId:guid}", async (
            Guid observationId,
            CorrectBodyweightRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CorrectOwnAsync(observationId, request, token));
        }).WithName("CorrectOwnBodyweight").Produces<BodyweightHistoryView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPost("/bodyweight/{observationId:guid}/replace-date", async (
            Guid observationId,
            ReplaceBodyweightDateRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ReplaceOwnBodyweightDateAsync(observationId, request, token));
        }).WithName("ReplaceOwnBodyweightDate").Produces<BodyweightDateCorrectionView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        client.MapGet("/bodyweight/{observationId:guid}/history", async (
            Guid observationId,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            var view = await service.GetOwnHistoryAsync(observationId, token);
            return view is null ? Results.NotFound() : Results.Ok(view);
        }).WithName("GetOwnBodyweightHistory").Produces<BodyweightHistoryView>().ProducesProblem(StatusCodes.Status404NotFound);

        client.MapGet("/measurements", async (
            DateOnly? from,
            DateOnly? to,
            MeasurementUnit? displayUnit,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            try
            {
                var view = await service.GetOwnMeasurementsAsync(
                    from,
                    to,
                    displayUnit ?? MeasurementUnit.Centimetre,
                    token);
                return view is null ? Results.NotFound() : Results.Ok(view);
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["range"] = [exception.PersonMessage()],
                });
            }
        }).WithName("GetOwnBodyMeasurements").Produces<BodyMeasurementsView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound);

        client.MapPost("/measurements", async (
            RecordBodyMeasurementRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToMeasurementResult(await service.RecordOwnMeasurementAsync(request, token));
        }).WithName("RecordOwnBodyMeasurement").Produces<BodyMeasurementView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status409Conflict);

        client.MapPut("/measurements/{measurementId:guid}", async (
            Guid measurementId,
            CorrectBodyMeasurementRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToMeasurementResult(await service.CorrectOwnMeasurementAsync(
                measurementId,
                request,
                token));
        }).WithName("CorrectOwnBodyMeasurement").Produces<BodyMeasurementHistoryView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        client.MapGet("/measurements/{measurementId:guid}/history", async (
            Guid measurementId,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            var view = await service.GetOwnMeasurementHistoryAsync(measurementId, token);
            return view is null ? Results.NotFound() : Results.Ok(view);
        }).WithName("GetOwnBodyMeasurementHistory").Produces<BodyMeasurementHistoryView>().ProducesProblem(StatusCodes.Status404NotFound);

        client.MapPost("/photos", async (
            DateOnly? photoDate,
            ProgressPhotoPose? pose,
            HttpRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return await StreamPhotoAsync(
                request,
                photoDate,
                pose,
                (upload, cancellation) => service.RecordOwnPhotoAsync(upload, cancellation),
                token);
        })
        .WithName("RecordOwnProgressPhoto")
        .Accepts<IFormFile>("multipart/form-data")
        .Produces<ProgressPhotoView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status429TooManyRequests)
        .RequireRateLimiting(RateLimitPolicies.MediaUpload)
        .WithMetadata(new RequestSizeLimitAttribute(MaximumPhotoRequestBytes));

        client.MapGet("/photos", async (
            DateOnly? from,
            DateOnly? to,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            try
            {
                var view = await service.GetOwnPhotosAsync(from, to, token);
                return view is null ? Results.NotFound() : Results.Ok(view);
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["range"] = [exception.PersonMessage()],
                });
            }
        }).WithName("GetOwnProgressPhotos").Produces<ProgressPhotosView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound);

        client.MapPost("/photos/{photoId:guid}/remove", async (
            Guid photoId,
            RemoveProgressPhotoRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToPhotoResult(await service.RemoveOwnPhotoAsync(photoId, request, token));
        }).WithName("RemoveOwnProgressPhoto").Produces<ProgressPhotoView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        // A before-and-after the client confirmed (R6.1b, PRG-013): recorded before the picture is made on
        // their device. Only the client makes one, so there is no coach route.
        client.MapPost("/photo-exports", async (
            ExportProgressPhotosRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToExportResult(await service.ExportOwnPhotosAsync(request, token));
        })
        .WithName("ExportOwnProgressPhotos")
        .Produces<ProgressPhotoExportView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status404NotFound)
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status429TooManyRequests)
        .RequireRateLimiting(RateLimitPolicies.SensitiveWrite);

        client.MapGet("/dashboard", async (
            DateOnly? from,
            DateOnly? to,
            RecordedMassUnit? displayUnit,
            MeasurementUnit? measurementDisplayUnit,
            IProgressApplicationService service,
            CancellationToken token) =>
            await DashboardAsync(token => service.GetOwnDashboardAsync(
                from,
                to,
                displayUnit ?? RecordedMassUnit.Kilogram,
                measurementDisplayUnit ?? MeasurementUnit.Centimetre,
                token),
                token))
        .WithName("GetOwnProgressDashboard")
        .Produces<ProgressDashboardView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status404NotFound);

        // Whether the next weigh-in, measurement or photo asks the trainee's yes first (PRG-017), and the version to accept.
        client.MapGet("/body-data-consent", async (
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            var view = await service.GetOwnBodyDataConsentAsync(token);
            return view is null ? Results.NotFound() : Results.Ok(view);
        }).WithName("GetOwnBodyDataConsent").Produces<BodyDataConsentView>().ProducesProblem(StatusCodes.Status404NotFound);

        var coach = endpoints.MapGroup("/api/progress/clients/{clientProfileId:guid}")
            .RequireAuthorization(AuthorizationPolicies.TenantCoach)
            .WithMetadata(ClientSide.Private)
            .WithTags(ProgressModule.Name);

        coach.MapGet("/span", async (
            Guid clientProfileId,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            var span = await service.GetClientBodyweightSpanAsync(clientProfileId, token);
            return span is null ? Results.NotFound() : Results.Ok(span);
        }).WithName("GetClientBodyweightSpan").Produces<BodyweightHistorySpanView>()
            .Produces(StatusCodes.Status404NotFound);

        coach.MapGet("", async (
            Guid clientProfileId,
            DateOnly? from,
            DateOnly? to,
            RecordedMassUnit? displayUnit,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            try
            {
                var view = await service.GetClientAsync(clientProfileId, from, to, displayUnit ?? RecordedMassUnit.Kilogram, token);
                return view is null ? Results.NotFound() : Results.Ok(view);
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["range"] = [exception.PersonMessage()],
                });
            }
        }).WithName("GetClientProgress").Produces<ProgressView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound);

        coach.MapPost("/bodyweight", async (
            Guid clientProfileId,
            RecordBodyweightRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.RecordForClientAsync(clientProfileId, request, token));
        }).WithName("RecordClientBodyweight").Produces<BodyweightObservationView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status403Forbidden).ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPut("/bodyweight/{observationId:guid}", async (
            Guid clientProfileId,
            Guid observationId,
            CorrectBodyweightRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.CorrectForClientAsync(clientProfileId, observationId, request, token));
        }).WithName("CorrectClientBodyweight").Produces<BodyweightHistoryView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status403Forbidden).ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPost("/bodyweight/{observationId:guid}/replace-date", async (
            Guid clientProfileId,
            Guid observationId,
            ReplaceBodyweightDateRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToResult(await service.ReplaceBodyweightDateForClientAsync(
                clientProfileId,
                observationId,
                request,
                token));
        }).WithName("ReplaceClientBodyweightDate").Produces<BodyweightDateCorrectionView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status403Forbidden).ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapGet("/bodyweight/{observationId:guid}/history", async (
            Guid clientProfileId,
            Guid observationId,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            var view = await service.GetClientHistoryAsync(clientProfileId, observationId, token);
            return view is null ? Results.NotFound() : Results.Ok(view);
        }).WithName("GetClientBodyweightHistory").Produces<BodyweightHistoryView>().ProducesProblem(StatusCodes.Status404NotFound);

        coach.MapGet("/measurements", async (
            Guid clientProfileId,
            DateOnly? from,
            DateOnly? to,
            MeasurementUnit? displayUnit,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            try
            {
                var view = await service.GetClientMeasurementsAsync(
                    clientProfileId,
                    from,
                    to,
                    displayUnit ?? MeasurementUnit.Centimetre,
                    token);
                return view is null ? Results.NotFound() : Results.Ok(view);
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["range"] = [exception.PersonMessage()],
                });
            }
        }).WithName("GetClientBodyMeasurements").Produces<BodyMeasurementsView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound);

        coach.MapPost("/measurements", async (
            Guid clientProfileId,
            RecordBodyMeasurementRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToMeasurementResult(await service.RecordMeasurementForClientAsync(
                clientProfileId,
                request,
                token));
        }).WithName("RecordClientBodyMeasurement").Produces<BodyMeasurementView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status403Forbidden).ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapPut("/measurements/{measurementId:guid}", async (
            Guid clientProfileId,
            Guid measurementId,
            CorrectBodyMeasurementRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToMeasurementResult(await service.CorrectMeasurementForClientAsync(
                clientProfileId,
                measurementId,
                request,
                token));
        }).WithName("CorrectClientBodyMeasurement").Produces<BodyMeasurementHistoryView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status403Forbidden).ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapGet("/measurements/{measurementId:guid}/history", async (
            Guid clientProfileId,
            Guid measurementId,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            var view = await service.GetClientMeasurementHistoryAsync(
                clientProfileId,
                measurementId,
                token);
            return view is null ? Results.NotFound() : Results.Ok(view);
        }).WithName("GetClientBodyMeasurementHistory").Produces<BodyMeasurementHistoryView>().ProducesProblem(StatusCodes.Status404NotFound);

        coach.MapPost("/photos", async (
            Guid clientProfileId,
            DateOnly? photoDate,
            ProgressPhotoPose? pose,
            HttpRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return await StreamPhotoAsync(
                request,
                photoDate,
                pose,
                (upload, cancellation) => service.RecordPhotoForClientAsync(clientProfileId, upload, cancellation),
                token);
        })
        .WithName("RecordClientProgressPhoto")
        .Accepts<IFormFile>("multipart/form-data")
        .Produces<ProgressPhotoView>()
        .ProducesValidationProblem()
        .Produces(StatusCodes.Status403Forbidden)
        .ProducesProblem(StatusCodes.Status409Conflict)
        .Produces(StatusCodes.Status429TooManyRequests)
        .RequireRateLimiting(RateLimitPolicies.MediaUpload)
        .WithMetadata(new RequestSizeLimitAttribute(MaximumPhotoRequestBytes));

        coach.MapGet("/photos", async (
            Guid clientProfileId,
            DateOnly? from,
            DateOnly? to,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            try
            {
                var view = await service.GetClientPhotosAsync(clientProfileId, from, to, token);
                return view is null ? Results.NotFound() : Results.Ok(view);
            }
            catch (ArgumentException exception)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["range"] = [exception.PersonMessage()],
                });
            }
        }).WithName("GetClientProgressPhotos").Produces<ProgressPhotosView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status404NotFound);

        coach.MapPost("/photos/{photoId:guid}/remove", async (
            Guid clientProfileId,
            Guid photoId,
            RemoveProgressPhotoRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToPhotoResult(await service.RemovePhotoForClientAsync(clientProfileId, photoId, request, token));
        }).WithName("RemoveClientProgressPhoto").Produces<ProgressPhotoView>().ProducesValidationProblem().ProducesProblem(StatusCodes.Status403Forbidden).ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        coach.MapGet("/dashboard", async (
            Guid clientProfileId,
            DateOnly? from,
            DateOnly? to,
            RecordedMassUnit? displayUnit,
            MeasurementUnit? measurementDisplayUnit,
            IProgressApplicationService service,
            CancellationToken token) =>
            await DashboardAsync(token => service.GetClientDashboardAsync(
                clientProfileId,
                from,
                to,
                displayUnit ?? RecordedMassUnit.Kilogram,
                measurementDisplayUnit ?? MeasurementUnit.Centimetre,
                token),
                token))
        .WithName("GetClientProgressDashboard")
        .Produces<ProgressDashboardView>()
        .ProducesValidationProblem()
        .ProducesProblem(StatusCodes.Status404NotFound);

        // The start is read with the dashboard; only staff correct it (critique B6, PRG-014).
        coach.MapPut("/start", async (
            Guid clientProfileId,
            CorrectStartingWeightRequest request,
            HttpContext context,
            IAntiforgery antiforgery,
            IProgressApplicationService service,
            CancellationToken token) =>
        {
            await antiforgery.ValidateRequestAsync(context);
            return ToStartResult(await service.CorrectStartingWeightForClientAsync(clientProfileId, request, token));
        }).WithName("CorrectClientStartingWeight").Produces<StartingWeightView>().ProducesValidationProblem().Produces(StatusCodes.Status403Forbidden).ProducesProblem(StatusCodes.Status404NotFound).ProducesProblem(StatusCodes.Status409Conflict);

        return endpoints;
    }

    private static IResult ToStartResult(StartingWeightCommandResult result) => result.Status switch
    {
        ProgressCommandStatus.Success => Results.Ok(result.Start),
        ProgressCommandStatus.NotFound => Results.NotFound(),
        ProgressCommandStatus.Invalid => Results.ValidationProblem(result.Errors ?? new Dictionary<string, string[]>()),
        ProgressCommandStatus.Conflict => Results.Problem(statusCode: StatusCodes.Status409Conflict, title: result.Message ?? "The starting weight conflicts with current state.", extensions: result.Code is null ? null : new Dictionary<string, object?> { ["code"] = result.Code }),
        ProgressCommandStatus.Forbidden => Results.Forbid(),
        _ => Results.Problem(statusCode: StatusCodes.Status500InternalServerError),
    };

    /// <summary>
    /// Shares the existing progress range handling so an invalid window is a 400 here exactly as it
    /// is on every other progress read, rather than a second convention.
    /// </summary>
    private static async Task<IResult> DashboardAsync(
        Func<CancellationToken, Task<ProgressDashboardView?>> read,
        CancellationToken cancellationToken)
    {
        try
        {
            var view = await read(cancellationToken);
            return view is null ? Results.NotFound() : Results.Ok(view);
        }
        catch (ArgumentException exception)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["range"] = [exception.PersonMessage()],
            });
        }
    }

    private static IResult ToResult(ProgressCommandResult result) => result.Status switch
    {
        ProgressCommandStatus.Success when result.DateCorrection is not null => Results.Ok(result.DateCorrection),
        ProgressCommandStatus.Success when result.History is not null => Results.Ok(result.History),
        ProgressCommandStatus.Success => Results.Ok(result.Observation),
        ProgressCommandStatus.NotFound => Results.NotFound(),
        ProgressCommandStatus.Invalid => Results.ValidationProblem(result.Errors ?? new Dictionary<string, string[]>()),
        ProgressCommandStatus.Conflict => Results.Problem(statusCode: StatusCodes.Status409Conflict, title: result.Message ?? "The bodyweight entry conflicts with current state.", extensions: result.Code is null ? null : new Dictionary<string, object?> { ["code"] = result.Code }),
        ProgressCommandStatus.Forbidden => Forbidden(result.Code, result.Message),
        _ => Results.Problem(statusCode: StatusCodes.Status500InternalServerError),
    };

    private static IResult ToMeasurementResult(BodyMeasurementCommandResult result) => result.Status switch
    {
        ProgressCommandStatus.Success when result.History is not null => Results.Ok(result.History),
        ProgressCommandStatus.Success => Results.Ok(result.Measurement),
        ProgressCommandStatus.NotFound => Results.NotFound(),
        ProgressCommandStatus.Invalid => Results.ValidationProblem(result.Errors ?? new Dictionary<string, string[]>()),
        ProgressCommandStatus.Conflict => Results.Problem(statusCode: StatusCodes.Status409Conflict, title: result.Message ?? "The body measurement conflicts with current state.", extensions: result.Code is null ? null : new Dictionary<string, object?> { ["code"] = result.Code }),
        ProgressCommandStatus.Forbidden => Forbidden(result.Code, result.Message),
        _ => Results.Problem(statusCode: StatusCodes.Status500InternalServerError),
    };

    /// <summary>
    /// A blocked relationship is a bare 403 on purpose (PRG-008). A refusal with a code is the entry's own rule, the
    /// client's alone to change (F6, <c>client_entered</c>), and says so in its sentence.
    /// </summary>
    private static IResult Forbidden(string? code, string? message) =>
        code is null
            ? Results.Forbid()
            : Results.Problem(
                statusCode: StatusCodes.Status403Forbidden,
                title: message,
                extensions: new Dictionary<string, object?> { ["code"] = code });

    private static IResult ToExportResult(ProgressPhotoExportCommandResult result) => result.Status switch
    {
        ProgressCommandStatus.Success => Results.Ok(result.Export),
        ProgressCommandStatus.NotFound => Results.NotFound(),
        ProgressCommandStatus.Invalid => Results.ValidationProblem(result.Errors ?? new Dictionary<string, string[]>()),
        ProgressCommandStatus.Conflict => Results.Problem(statusCode: StatusCodes.Status409Conflict, title: result.Message ?? "The photo export conflicts with current state.", extensions: result.Code is null ? null : new Dictionary<string, object?> { ["code"] = result.Code }),
        ProgressCommandStatus.Forbidden => Results.Forbid(),
        _ => Results.Problem(statusCode: StatusCodes.Status500InternalServerError),
    };

    private static async Task<IResult> StreamPhotoAsync(
        HttpRequest request,
        DateOnly? photoDate,
        ProgressPhotoPose? pose,
        Func<ProgressPhotoUpload, CancellationToken, Task<ProgressPhotoCommandResult>> record,
        CancellationToken cancellationToken)
    {
        if (pose is not { } requestedPose || !Enum.IsDefined(requestedPose))
        {
            return InvalidPhoto("pose", "A supported progress photo pose is required.");
        }

        if (request.ContentLength > MaximumPhotoRequestBytes ||
            !MediaTypeHeaderValue.TryParse(request.ContentType, out var mediaType) ||
            !string.Equals(mediaType.MediaType.Value, "multipart/form-data", StringComparison.OrdinalIgnoreCase))
        {
            return InvalidPhoto("file", "A multipart image within the configured size limit is required.");
        }

        var boundary = HeaderUtilities.RemoveQuotes(mediaType.Boundary).Value;
        if (string.IsNullOrWhiteSpace(boundary) || boundary.Length > FormOptions.DefaultMultipartBoundaryLengthLimit)
        {
            return InvalidPhoto("file", "The multipart boundary is missing or invalid.");
        }

        try
        {
            var reader = new MultipartReader(boundary, request.Body)
            {
                BodyLengthLimit = MaximumPhotoBytes,
            };
            while (await reader.ReadNextSectionAsync(cancellationToken) is { } section)
            {
                if (!ContentDispositionHeaderValue.TryParse(section.ContentDisposition, out var disposition))
                {
                    return InvalidPhoto("file", "A multipart section has invalid content disposition.");
                }

                var fieldName = HeaderUtilities.RemoveQuotes(disposition.Name).Value;
                var fileName = HeaderUtilities.RemoveQuotes(
                    disposition.FileNameStar.HasValue ? disposition.FileNameStar : disposition.FileName).Value;
                if (!string.Equals(fieldName, "file", StringComparison.Ordinal) || string.IsNullOrWhiteSpace(fileName))
                {
                    return InvalidPhoto("file", "Exactly one image file field is accepted.");
                }

                var upload = new ProgressPhotoUpload(
                    photoDate,
                    requestedPose,
                    Path.GetFileName(fileName),
                    section.ContentType ?? "application/octet-stream",
                    section.Body);
                return ToPhotoResult(await record(upload, cancellationToken));
            }
        }
        catch (InvalidDataException exception)
        {
            return InvalidPhoto("file", exception.PersonMessage());
        }

        return InvalidPhoto("file", "An image file is required.");
    }

    private static IResult InvalidPhoto(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    private static IResult ToPhotoResult(ProgressPhotoCommandResult result) => result.Status switch
    {
        ProgressPhotoCommandStatus.Success => Results.Ok(result.Photo),
        ProgressPhotoCommandStatus.NotFound => Results.NotFound(),
        ProgressPhotoCommandStatus.Invalid => Results.ValidationProblem(result.Errors ?? new Dictionary<string, string[]>()),
        ProgressPhotoCommandStatus.Forbidden => Forbidden(result.Code, result.Message),
        ProgressPhotoCommandStatus.RateLimited => Results.Problem(statusCode: StatusCodes.Status429TooManyRequests, title: result.Message ?? "Too many progress photo uploads."),
        // Nothing was stored and nothing was recorded, so the same date and pose remain free. The
        // scanner's own verdict stays server-side; only the fact of unavailability travels.
        ProgressPhotoCommandStatus.Unavailable => Results.Problem(statusCode: StatusCodes.Status503ServiceUnavailable, title: result.Message ?? "Progress photo uploads are unavailable.", extensions: result.Code is null ? null : new Dictionary<string, object?> { ["code"] = result.Code }),
        ProgressPhotoCommandStatus.Conflict => Results.Problem(statusCode: StatusCodes.Status409Conflict, title: result.Message ?? "The progress photo conflicts with current state.", extensions: result.Code is null ? null : new Dictionary<string, object?> { ["code"] = result.Code }),
        _ => Results.Problem(statusCode: StatusCodes.Status500InternalServerError),
    };
}
