using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// A self-directed trainee's answers and their first run (CLI-032, the trainee fix plan's CX13a): Clients' answers on the
/// trainee's profile composed with Training's <see cref="StarterMatch"/> 1.0, read through Training's own listing read, so
/// the modules still reference only the SharedKernel. Only a current trainee of the house whom Max does not coach
/// reaches it; anyone else, a coach's client in their own space and a Max trainee included, reads 404. The answers are
/// the person's own (ADR 0004): no staff route writes them. Nothing here logs, and an answer never reaches a log line, a
/// notice or analytics; the profile's history names fields alone.
/// </summary>
internal sealed class FirstRunService(
    GymDbContext dbContext,
    IClock clock,
    ICurrentUser currentUser,
    HouseTierReader houseTiers,
    ClientProfileApplicationService profiles,
    TrainingApplicationService training)
    : IFirstRunService
{
    /// <summary>How many times the home ask is tried when another change of the profile commits first.</summary>
    private const int HomeAskAttempts = 3;

    public async Task<ClientCommandResult> ChangeAnswersAsync(
        ChangeTraineeAnswersRequest request,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (await TraineeAsync(cancellationToken) is not ({ } profile, var tier))
        {
            return new ClientCommandResult(ClientCommandStatus.NotFound);
        }

        // The answers change under the version the screen read, as the intake does: a stale one changes nothing.
        if (profile.Version != request.Version)
        {
            return new ClientCommandResult(ClientCommandStatus.Conflict);
        }

        try
        {
            // A place not yet kept is taken only while the first run asks it: an offered start-here program at home
            // (StarterMatch's homeOffered). Read only then, so most changes cost no read of the shelf.
            var placeAsked = request.Place is not null &&
                profile.TrainingPlace is null &&
                StarterMatch.HomeOffered(await training.StarterMatchCandidatesAsync(cancellationToken));
            dbContext.Entry(profile).Property(client => client.Version).OriginalValue = request.Version;
            var changed = profile.ChangeAnswers(request.ToInput(), placeAsked);
            if (changed.Count > 0)
            {
                dbContext.ClientProfileChanges.Add(ClientProfileChange.Create(
                    profile.TenantId,
                    profile.Id,
                    ClientChangeSource.Client,
                    changed));
                await dbContext.SaveChangesAsync(cancellationToken);
            }

            return new ClientCommandResult(
                ClientCommandStatus.Success,
                SelfProfile: await profiles.SelfProfileAsync(profile, tier, cancellationToken));
        }
        catch (TraineeAnswerRefusedException exception)
        {
            return Invalid(exception.Field, exception.Message);
        }
        catch (ArgumentException exception)
        {
            return Invalid("answers", exception.PersonMessage());
        }
        catch (DbUpdateConcurrencyException)
        {
            dbContext.ChangeTracker.Clear();
            return new ClientCommandResult(ClientCommandStatus.Conflict);
        }
    }

    public async Task<ClientCommandResult> AskForHomeProgramAsync(CancellationToken cancellationToken)
    {
        // No version comes with a tap: when another change of the profile commits first, the tap is read again on the
        // profile as it now stands, so it is never lost and never kept twice.
        for (var attempt = 1; ; attempt++)
        {
            if (await TraineeAsync(cancellationToken) is not ({ } profile, _))
            {
                return new ClientCommandResult(ClientCommandStatus.NotFound);
            }

            if (!profile.AskForHomeProgram(clock.UtcNow))
            {
                return new ClientCommandResult(ClientCommandStatus.Success);
            }

            dbContext.ClientProfileChanges.Add(ClientProfileChange.Create(
                profile.TenantId,
                profile.Id,
                ClientChangeSource.Client,
                [nameof(ClientProfile.HomeProgramAskedAtUtc)]));
            try
            {
                await dbContext.SaveChangesAsync(cancellationToken);
                return new ClientCommandResult(ClientCommandStatus.Success);
            }
            catch (DbUpdateConcurrencyException) when (attempt < HomeAskAttempts)
            {
                dbContext.ChangeTracker.Clear();
            }
            catch (DbUpdateConcurrencyException)
            {
                dbContext.ChangeTracker.Clear();
                return new ClientCommandResult(ClientCommandStatus.Conflict);
            }
        }
    }

    /// <summary>Training's code for an experience, by name (CX19a's small detail; a domain test pins every pair).</summary>
    internal static StarterExperience ToStarterExperience(TraineeExperience experience) =>
        Enum.Parse<StarterExperience>(experience.ToString());

    /// <summary>Training's code for a place, by name.</summary>
    internal static StarterPlace ToStarterPlace(TraineePlace place) => Enum.Parse<StarterPlace>(place.ToString());

    /// <summary>
    /// The current trainee of the house signed in, tracked for a change, with their tier today; null for anyone else and
    /// for a trainee Max coaches. A self-directed profile exists only in the house (a trigger), so a coach's client, a
    /// client the house invited and a member of another space read null with no tier read.
    /// </summary>
    private async Task<(ClientProfile Profile, HouseTier? Tier)?> TraineeAsync(CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId)
        {
            return null;
        }

        var profile = await dbContext.ClientProfiles.CurrentFor(userId).SingleOrDefaultAsync(cancellationToken);
        if (profile is not { IsSelfDirected: true })
        {
            return null;
        }

        var tier = await houseTiers.TraineeTierAsync(profile.Id, isSelfDirected: true, cancellationToken);
        return HouseTierRule.CoachesTheTrainee(tier) ? null : (profile, tier);
    }

    private static ClientCommandResult Invalid(string field, string message) =>
        new(
            ClientCommandStatus.Invalid,
            Errors: new Dictionary<string, string[]> { [field] = [message] });
}
