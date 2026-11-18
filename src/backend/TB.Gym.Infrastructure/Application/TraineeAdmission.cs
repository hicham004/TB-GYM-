using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Tenancy;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Lets confirmed sign-ups that wait for a place into the house as places open (D13, CLI-024, T1a): the oldest
/// confirmation first, while sign-up is open and the house's week has room, each with the name and date of birth it
/// holds and the age checked again, and each told once by email. The Worker runs it on every tick.
/// </summary>
/// <remarks>
/// Each sign-up is let in in a scope and a transaction of its own, taking the locks a confirmation takes, in the same
/// order: the sign-up's row, then the house's lock (<see cref="HouseJoin"/>). Whichever of the Worker, a link tapped
/// late or the person's own signed-in tap gets there first gives the place; the others find it given. The week, the
/// settings and the clock are read again under the house's lock for every sign-up, so a tick that crosses into a
/// new week lets people in against the new week. A sign-up passed over (too young for the age in force, blocked, or
/// part of the house another way) stays waiting, and the next one in line is weighed. Logs counts only.
/// </remarks>
internal sealed class TraineeAdmission(
    GymDbContext dbContext,
    IServiceScopeFactory scopeFactory,
    ILogger<TraineeAdmission> logger)
    : ITraineeAdmission
{
    private const int BatchSize = 200;

    private static readonly Action<ILogger, int, Exception?> LogAdmitted =
        LoggerMessage.Define<int>(
            LogLevel.Information,
            new EventId(6408, "WaitingTraineesAdmitted"),
            "Trainee admission: {Admitted} sign-ups that waited for a place were let into the house.");

    private static readonly Action<ILogger, int, Exception?> LogPassedOver =
        LoggerMessage.Define<int>(
            LogLevel.Information,
            new EventId(6409, "WaitingTraineesPassedOver"),
            "Trainee admission: {Skipped} waiting sign-ups were passed over, or removed as spent.");

    public async Task<TraineeAdmissionResult> RunAsync(CancellationToken cancellationToken)
    {
        var house = await HouseReader.FindAsync(dbContext, cancellationToken);
        if (house is null ||
            !await HouseReader.IsOpenAsync(
                dbContext,
                house.Id,
                await HouseReader.SettingsAsync(dbContext, house.Id, cancellationToken),
                cancellationToken))
        {
            return new TraineeAdmissionResult(0, 0);
        }

        // Waiting for a place: not given one yet, and the account's email is confirmed. The line is the order the
        // emails were proven in; a sign-up confirmed some other way queues from its form.
        var waiting = await (
                from signUp in dbContext.TraineeSignUps.IgnoreQueryFilters().AsNoTracking()
                join user in dbContext.Users.AsNoTracking() on signUp.UserId equals user.Id
                where signUp.TenantId == house.Id &&
                      signUp.ConfirmedAtUtc == null &&
                      user.EmailConfirmed &&
                      !user.IsPlatformBlocked
                orderby signUp.EmailConfirmedAtUtc ?? signUp.RequestedAtUtc, signUp.Id
                select new { signUp.Id, user.Email })
            .ToListAsync(cancellationToken);

        // One mailbox, one place a week (T2a): only the first address of each mailbox in the line is weighed on this
        // tick, so a mailbox's other addresses at the head of the line never hold back the people behind them; each
        // keeps its turn for the weeks to come. Whether the mailbox already has this week's place is weighed by the
        // admission itself, under the house's lock.
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var line = waiting
            .Where(entry => entry.Email is not null && seen.Add(TraineeMailboxRule.KeyOf(entry.Email)))
            .Select(entry => entry.Id)
            .Take(BatchSize)
            .ToList();

        var admitted = 0;
        var skipped = 0;
        foreach (var signUpId in line)
        {
            Turn turn;
            try
            {
                turn = await AdmitAsync(house.Id, signUpId, cancellationToken);
            }
            catch (DbUpdateException)
            {
                turn = Turn.PassedOver;
            }

            if (turn == Turn.NoRoom)
            {
                // Closed or full since the line was read: nobody after this one gets a place on this tick either.
                break;
            }

            if (turn == Turn.Admitted)
            {
                admitted++;
            }
            else
            {
                skipped++;
            }
        }

        if (admitted > 0)
        {
            LogAdmitted(logger, admitted, null);
        }

        if (skipped > 0)
        {
            LogPassedOver(logger, skipped, null);
        }

        return new TraineeAdmissionResult(admitted, skipped);
    }

    private async Task<Turn> AdmitAsync(Guid houseId, Guid signUpId, CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<IMutableTenantContext>().SetTenant(houseId);
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var join = scope.ServiceProvider.GetRequiredService<HouseJoin>();
        var clock = scope.ServiceProvider.GetRequiredService<IClock>();
        return await context.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
            await context.Database.ExecuteSqlAsync(
                $"""SELECT 1 FROM tenancy."TraineeSignUps" WHERE "Id" = {signUpId} AND "ConfirmedAtUtc" IS NULL FOR UPDATE /* trainee-sign-up */""",
                cancellationToken);
            await join.LockHouseAsync(cancellationToken);

            // Everything again under the locks: the mark, the settings, the week and the clock are not the line's.
            var house = await HouseReader.FindAsync(context, cancellationToken);
            if (house is null || house.Id != houseId)
            {
                return Turn.NoRoom;
            }

            var settings = await HouseReader.SettingsAsync(context, house.Id, cancellationToken);
            var now = clock.UtcNow;
            var week = HouseJoin.WeekOf(house, now);
            if (!await HouseReader.IsOpenAsync(context, house.Id, settings, cancellationToken) ||
                await HouseReader.ConfirmedBetweenAsync(
                    context,
                    house.Id,
                    week.StartsAtUtc,
                    week.EndsAtUtc,
                    cancellationToken) >= settings.SignUpsPerWeek)
            {
                return Turn.NoRoom;
            }

            // Given its place already, by a link tapped late or the person's own tap, or removed by the sweep.
            var signUp = await context.TraineeSignUps.SingleOrDefaultAsync(
                item => item.Id == signUpId && item.ConfirmedAtUtc == null,
                cancellationToken);
            if (signUp is null)
            {
                return Turn.PassedOver;
            }

            var user = await users.FindByIdAsync(signUp.UserId.ToString());
            if (user is null || !user.EmailConfirmed || user.IsPlatformBlocked)
            {
                return Turn.PassedOver;
            }

            // A waiting sign-up belongs to an account its own form made, which had no place in the house. Any
            // membership the account has here now came another way (an invitation, say), so the sign-up is spent:
            // it is removed rather than kept, and someone who joined that way and then left is never let back in by
            // it (CLI-024: coming back after leaving is the person's own sign-up).
            if (await context.TenantMemberships.AnyAsync(
                    membership => membership.TenantId == house.Id && membership.UserId == user.Id,
                    cancellationToken))
            {
                context.TraineeSignUps.Remove(signUp);
                await context.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return Turn.PassedOver;
            }

            // The age in force today, which the admin may have raised since the form: a sign-up too young for it
            // stays waiting, and is let in once it is old enough or the age comes down. A waiting sign-up always
            // holds a date (CK_TraineeSignUps_State); it is read before the place is given, which empties it.
            var birthDate = signUp.BirthDate!.Value;
            if (TraineeSignUpRule.CheckBirthDate(
                    birthDate,
                    settings.MinimumSignUpAge!.Value,
                    week.Today) != TraineeBirthDateCheck.Valid)
            {
                return Turn.PassedOver;
            }

            // One mailbox, one place a week (T2a): another address of this mailbox took this week's place.
            if (await HouseReader.MailboxHasPlaceAsync(context, house.Id, week, user.Id, user.Email, cancellationToken))
            {
                return Turn.PassedOver;
            }

            var (membership, standing) = await join.StandingAsync(house.Id, user, cancellationToken);
            if (standing != HouseStanding.MayJoin)
            {
                return Turn.PassedOver;
            }

            var profile = await join.JoinAsync(
                house.Id,
                user,
                membership,
                signUp.FirstName!,
                signUp.LastName!,
                birthDate,
                now,
                cancellationToken);
            signUp.Confirm(profile.Id, now);
            // One email per admission, in the same commit: the notice's key is the sign-up, which is let in once.
            context.WorkspaceNoticeMailRequests.Add(
                WorkspaceNoticeMailRequest.PlaceOpened(house.Id, user.Id, signUp.Id, now));
            await context.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return Turn.Admitted;
        });
    }

    private enum Turn
    {
        Admitted,
        PassedOver,
        NoRoom,
    }
}
