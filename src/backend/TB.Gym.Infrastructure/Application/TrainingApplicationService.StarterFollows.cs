using Microsoft.EntityFrameworkCore;
using Npgsql;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Following TB Gym's starter (TRN-038, the trainee fix plan's CX11a1; D1 as the coachless plan's default 2): a current
/// self-directed trainee of the house follows the offered program its staff mark Start here, at its latest published
/// version, from a day this week, with no plan, and stops it. A follow is no mesocycle and stands on no enrollment, so
/// <see cref="TrainingCoveragePolicy"/> never weighs it and it never refuses a program's Start. No notice is raised
/// (NOT-035). Coaches' spaces never reach it: every route answers 404 outside the house, and a trigger keeps the rows
/// there.
/// </summary>
internal sealed partial class TrainingApplicationService
{
    private const string FollowKeyReused = "This idempotency key was already used for another follow.";

    public async Task<TrainingCommandResult> FollowStarterAsync(
        FollowStarterRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null ||
            !await dbContext.HouseProgramListings.AsNoTracking()
                .AnyAsync(item => item.Id == request.ListingId, cancellationToken))
        {
            return NotFound();
        }

        if (request.IdempotencyKey == Guid.Empty)
        {
            return Invalid("idempotencyKey", "A non-empty idempotency key is required.");
        }

        var tenantId = tenantContext.TenantId;
        var (_, today) = trainee.Value;
        var clientId = trainee.Value.Client.Id;
        var strategy = dbContext.Database.CreateExecutionStrategy();
        var refusal = await strategy.ExecuteAsync<TrainingCommandResult?>(async () =>
        {
            dbContext.ChangeTracker.Clear();
            await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
            // One follow at a time for a trainee, as Start's lock: the key and the live follow are read under it.
            await dbContext.Database.ExecuteSqlInterpolatedAsync(
                $"""SELECT 1 FROM clients."ClientProfiles" WHERE "TenantId" = {tenantId} AND "Id" = {clientId} FOR UPDATE /* starter-follow */""",
                cancellationToken);
            try
            {
                var (result, followed) = await FollowUnderLockAsync(request, cancellationToken);
                if (followed)
                {
                    await transaction.CommitAsync(cancellationToken);
                }

                return result;
            }
            catch (DbUpdateConcurrencyException)
            {
                // A stop of the follow ended meanwhile, as the new one was to end it: read again, then follow.
                await transaction.RollbackAsync(cancellationToken);
                dbContext.ChangeTracker.Clear();
                return ConcurrencyConflict();
            }
            catch (DbUpdateException exception) when (IsUniqueViolation(exception))
            {
                // The lock makes it rare: another trainee's follow under the same key, or a live follow the lock missed.
                await transaction.RollbackAsync(cancellationToken);
                dbContext.ChangeTracker.Clear();
                return exception.InnerException is PostgresException
                       {
                           ConstraintName: DatabaseConstraintNames.OneLiveStarterFollow,
                       } &&
                       await LiveFollowNameAsync(clientId, cancellationToken) is { } name
                    ? Conflict(StarterFollowRule.FollowedCode, StarterFollowRule.FollowedMessage(name))
                    : Conflict("idempotency_conflict", FollowKeyReused);
            }
        });

        // A follow, or its key replayed, answers with the starter's read as it stands once committed (CX11a3).
        return refusal ?? FollowedNow(await StarterReadAsync(clientId, today, cancellationToken));
    }

    public async Task<TrainingCommandResult> StopStarterFollowAsync(
        Guid followId,
        StopStarterFollowRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return NotFound();
        }

        var (_, today) = trainee.Value;
        var clientId = trainee.Value.Client.Id;
        var follow = await dbContext.StarterFollows
            .SingleOrDefaultAsync(item => item.Id == followId && item.ClientProfileId == clientId, cancellationToken);
        if (follow is null)
        {
            return NotFound();
        }

        // What already stands writes nothing, whatever version comes, so a repeated stop answers as the first did.
        if (!follow.IsLive)
        {
            return FollowedNow(await StarterReadAsync(clientId, today, cancellationToken));
        }

        if (!(await GetTrainingAccessAsync(clientId, cancellationToken)).IsAllowed)
        {
            return new TrainingCommandResult(TrainingCommandStatus.Forbidden);
        }

        await coachClientScope.EnsureNotReleasedAsync(clientId, cancellationToken);
        if (request.Version != follow.Version)
        {
            return ConcurrencyConflict();
        }

        dbContext.Entry(follow).Property(item => item.Version).OriginalValue = request.Version;
        follow.Stop(clock.UtcNow);
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            // A stop sent twice at once: the first ended it, and an ended follow answers as it stands.
            dbContext.ChangeTracker.Clear();
            var now = await dbContext.StarterFollows.AsNoTracking()
                .SingleOrDefaultAsync(item => item.Id == followId, cancellationToken);
            return now is { IsLive: false }
                ? FollowedNow(await StarterReadAsync(clientId, today, cancellationToken))
                : ConcurrencyConflict();
        }

        return FollowedNow(await StarterReadAsync(clientId, today, cancellationToken));
    }

    /// <summary>
    /// A follow's checks and write, under the trainee's row lock: the refusal, or null once it stands (written, or its key
    /// replayed); true once it was written, with the live follow it ends when every session of that one is done (CX11a2).
    /// </summary>
    private async Task<(TrainingCommandResult? Refusal, bool Followed)> FollowUnderLockAsync(
        FollowStarterRequest request,
        CancellationToken cancellationToken)
    {
        // Read again under the lock: a leaving committed while this waited is what stands now.
        var trainee = await HouseTraineeHereAsync(cancellationToken);
        if (trainee is null)
        {
            return (NotFound(), false);
        }

        var (client, today) = trainee.Value;
        var earlier = await dbContext.StarterFollows.AsNoTracking()
            .SingleOrDefaultAsync(item => item.IdempotencyKey == request.IdempotencyKey, cancellationToken);
        if (earlier is not null)
        {
            // The same trainee, listing, version and day replay the first follow, answered as the starter's read stands
            // (CX11a3); anything else reused it. The day is the follow's own, which may have moved since (CX11a3): a retry
            // comes before the follow's answer gives a version to move it with, so a later one is refused, never kept.
            return earlier.ClientProfileId == client.Id && earlier.ListingId == request.ListingId &&
                   earlier.TemplateVersionId == request.TemplateVersionId && earlier.StartsOn == request.StartsOn
                ? (null, false)
                : (Conflict("idempotency_conflict", FollowKeyReused), false);
        }

        if (!(await GetTrainingAccessAsync(client.Id, cancellationToken)).IsAllowed)
        {
            return (new TrainingCommandResult(TrainingCommandStatus.Forbidden), false);
        }

        await coachClientScope.EnsureNotReleasedAsync(client.Id, cancellationToken);
        if (!StarterFollowRule.InWindow(request.StartsOn, today))
        {
            return (Invalid("startsOn", StarterFollowRule.DayRefusal(today)), false);
        }

        var listing = await dbContext.HouseProgramListings.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == request.ListingId, cancellationToken);
        if (listing is null)
        {
            return (NotFound(), false);
        }

        // The starter as the trainee's slot reads it (CX19a): offered, marked, its program neither archived nor
        // unpublished, and its latest version working no weight out from a max.
        var archived = await dbContext.ProgramTemplates.AsNoTracking()
            .AnyAsync(item => item.Id == listing.TemplateId && item.IsArchived, cancellationToken);
        var latest = archived
            ? null
            : (await LatestPublishedVersionsAsync([listing.TemplateId], cancellationToken))
                .GetValueOrDefault(listing.TemplateId);
        if (!listing.IsOffered || !StartsHereNow(listing, latest))
        {
            return (Conflict(StarterFollowRule.NotOfferedCode, StarterFollowRule.NotOfferedMessage), false);
        }

        if (request.TemplateVersionId != latest!.Id)
        {
            return (Conflict(HouseProgramCodes.Changed, ProgramChangedMessage), false);
        }

        // A live follow refuses another while one of its sessions is not done. Once every one is, the new follow ends it
        // in this transaction (`FollowedAgain`, CX11a2): the starter run again, as the coachless plan's week 3 offer has it.
        var live = await dbContext.StarterFollows
            .SingleOrDefaultAsync(item => item.ClientProfileId == client.Id && item.EndedAtUtc == null, cancellationToken);
        if (live is not null)
        {
            if (!await EveryStarterSessionDoneAsync(live, cancellationToken))
            {
                return (
                    Conflict(
                        StarterFollowRule.FollowedCode,
                        StarterFollowRule.FollowedMessage(await FollowedProgramNameAsync(live, cancellationToken))),
                    false);
            }

            // Saved first, so the one live follow a trainee is free for the new one.
            live.EndFollowedAgain(clock.UtcNow);
            await dbContext.SaveChangesAsync(cancellationToken);
        }

        var follow = StarterFollow.Follow(
            tenantContext.TenantId,
            client.Id,
            listing.Id,
            listing.TemplateId,
            latest.Id,
            request.StartsOn,
            today,
            request.IdempotencyKey);
        dbContext.StarterFollows.Add(follow);
        await dbContext.SaveChangesAsync(cancellationToken);
        return (null, true);
    }

    /// <summary>The program's name, as its followed version has it, of the trainee's live follow; null with none.</summary>
    private Task<string?> LiveFollowNameAsync(Guid clientProfileId, CancellationToken cancellationToken) =>
        (from follow in dbContext.StarterFollows.AsNoTracking()
         join version in dbContext.ProgramTemplateVersions.AsNoTracking()
             on new { follow.TenantId, Id = follow.TemplateVersionId } equals new { version.TenantId, version.Id }
         where follow.ClientProfileId == clientProfileId && follow.EndedAtUtc == null
         select version.NameSnapshot)
        .SingleOrDefaultAsync(cancellationToken);

    /// <summary>The program's name as the follow's version has it.</summary>
    private Task<string> FollowedProgramNameAsync(StarterFollow follow, CancellationToken cancellationToken) =>
        dbContext.ProgramTemplateVersions.AsNoTracking()
            .Where(item => item.Id == follow.TemplateVersionId)
            .Select(item => item.NameSnapshot)
            .SingleAsync(cancellationToken);

    private static StarterFollowView FollowView(StarterFollow follow, string programName) =>
        new(
            follow.Id,
            follow.Version,
            follow.ListingId,
            follow.TemplateId,
            follow.TemplateVersionId,
            programName,
            follow.StartsOn,
            follow.EndedAtUtc,
            follow.EndReason);

    /// <summary>Success, answered with the starter's read (CX11a3).</summary>
    private static TrainingCommandResult FollowedNow(StarterView view) =>
        new(TrainingCommandStatus.Success, Starter: view);
}
