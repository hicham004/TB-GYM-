using Microsoft.EntityFrameworkCore;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// The house's first weeks (CLI-030, the trainee fix plan's CX23a), built like This month (<see cref="CoachMonthReader"/>):
/// it owns no table, writes nothing, copies nothing and logs nothing. Five tagged, set-based reads, one each whatever the
/// house's size, gather the twelve weeks' places and their joiners' house days; <see cref="TraineeCohortRule"/> decides
/// what counts. The route lets the house's Owner alone in (L34), so the read itself asks nothing more of the caller.
/// </summary>
internal sealed class TraineeCohortReader(GymDbContext dbContext, IClock clock, ITenantContext tenantContext)
    : ITraineeFirstWeeksService
{
    /// <summary>Names the page's reads in the SQL they send, for logs and for the test that counts them.</summary>
    internal const string CalendarTag = "Trainee first weeks: the house's calendar";

    internal const string PlacesTag = "Trainee first weeks: the places given in twelve weeks";

    internal const string WorkoutsTag = "Trainee first weeks: the days of finished workouts";

    internal const string AsksTag = "Trainee first weeks: the days of plan asks";

    internal const string PaymentsTag = "Trainee first weeks: the days of money received for Pro or Max";

    public async Task<TraineeFirstWeeksView?> GetAsync(CancellationToken cancellationToken)
    {
        var tenantId = tenantContext.TenantId;
        var calendar = await WorkspaceCalendarReader.ReadAsync(dbContext, clock, tenantId, CalendarTag, cancellationToken);
        if (!calendar.IsHouse)
        {
            return null;
        }

        var zone = TimeZoneInfo.FindSystemTimeZoneById(calendar.TimeZoneId);
        var thisWeek = TraineeSignUpRule.WeekOf(clock.UtcNow, zone, calendar.WeekStartsOn);
        // Each week's places are those given between its instants, as the House page counts the week (CLI-024).
        var weeks = TraineeCohortRule.WeekStarts(thisWeek.StartsOn)
            .Select(startsOn => new HouseWeek(
                startsOn,
                TraineeSignUpRule.StartOfDayUtc(startsOn, zone),
                TraineeSignUpRule.StartOfDayUtc(startsOn.AddDays(7), zone)))
            .ToArray();

        var placesFromUtc = weeks[^1].StartsAtUtc;
        var placesToUtc = weeks[0].EndsAtUtc;
        var places = await dbContext.TraineeSignUps.AsNoTracking()
            .Where(signUp =>
                signUp.TenantId == tenantId &&
                signUp.ConfirmedAtUtc >= placesFromUtc &&
                signUp.ConfirmedAtUtc < placesToUtc)
            .Select(signUp => new { signUp.ClientProfileId, signUp.ConfirmedAtUtc })
            .TagWith(PlacesTag)
            .ToListAsync(cancellationToken);

        // CK_TraineeSignUps_State: a place given always names the profile it made.
        var joinersByWeek = weeks.ToDictionary(week => week.StartsOn, _ => new List<Place>());
        foreach (var place in places)
        {
            var confirmedAtUtc = place.ConfirmedAtUtc!.Value;
            var week = weeks.Single(candidate => confirmedAtUtc >= candidate.StartsAtUtc && confirmedAtUtc < candidate.EndsAtUtc);
            joinersByWeek[week.StartsOn].Add(new Place(place.ClientProfileId!.Value, week.JoinDayOf(confirmedAtUtc, zone)));
        }

        // A week of one to four sends nothing more, so only the weeks counted read what their joiners did.
        var counted = joinersByWeek.Values
            .Where(joiners => joiners.Count >= TraineeCohortRule.FewestJoinersCounted)
            .SelectMany(joiners => joiners)
            .ToArray();
        var facts = counted.Length == 0
            ? JoinerFacts.None
            : await ReadFactsAsync(tenantId, counted, zone, cancellationToken);

        return new TraineeFirstWeeksView(
            TraineeCohortRule.Key,
            TraineeCohortRule.Version,
            thisWeek.Today,
            [.. weeks.Select(week => TraineeFirstWeekView.Of(TraineeCohortRule.Week(
                week.StartsOn,
                [.. joinersByWeek[week.StartsOn].Select(place => new TraineeJoiner(
                    place.JoinedOn,
                    [.. facts.Workouts[place.ClientProfileId]],
                    [.. facts.Asks[place.ClientProfileId]],
                    [.. facts.Payments[place.ClientProfileId]]))],
                thisWeek.Today)))]);
    }

    /// <summary>
    /// The counted joiners' house days within their first 28: finished workouts not discarded or removed, one per day
    /// (TRN-035's day, ADR 0042); asks for Pro or Max; and money received for a Pro or Max plan. Each read is bounded by
    /// the earliest join day and the latest window's end, and the rule trims each person to their own days.
    /// </summary>
    private async Task<JoinerFacts> ReadFactsAsync(
        Guid tenantId,
        IReadOnlyCollection<Place> counted,
        TimeZoneInfo zone,
        CancellationToken cancellationToken)
    {
        Guid[] profileIds = [.. counted.Select(place => place.ClientProfileId)];
        var from = counted.Min(place => place.JoinedOn);
        var toExclusive = counted.Max(place => place.JoinedOn).AddDays(TraineeCohortRule.WindowDays);

        var workouts = await dbContext.WorkoutExecutions.AsNoTracking()
            .Where(workout =>
                workout.TenantId == tenantId &&
                profileIds.Contains(workout.ClientProfileId) &&
                workout.Status == WorkoutExecutionStatus.Completed &&
                workout.RemovedAtUtc == null &&
                workout.StartedOn >= from &&
                workout.StartedOn < toExclusive)
            .Select(workout => new { workout.ClientProfileId, workout.StartedOn })
            .Distinct()
            .TagWith(WorkoutsTag)
            .ToListAsync(cancellationToken);

        var asks = await dbContext.HousePlanAsks.AsNoTracking()
            .Where(ask =>
                ask.TenantId == tenantId &&
                profileIds.Contains(ask.ClientProfileId) &&
                ask.AskedOn >= from &&
                ask.AskedOn < toExclusive)
            .Select(ask => new { ask.ClientProfileId, ask.AskedOn })
            .Distinct()
            .TagWith(AsksTag)
            .ToListAsync(cancellationToken);

        // A day either side, as money received reads (SUB-016): the house day of each receipt decides.
        var paidFromUtc = TraineeSignUpRule.StartOfDayUtc(from.AddDays(-1), zone);
        var paidToUtc = TraineeSignUpRule.StartOfDayUtc(toExclusive.AddDays(1), zone);
        var payments = await (
                from payment in dbContext.PaymentRecords.AsNoTracking()
                join enrollment in dbContext.ClientEnrollments.AsNoTracking()
                    on new { payment.TenantId, Id = payment.EnrollmentId }
                    equals new { enrollment.TenantId, enrollment.Id }
                where payment.TenantId == tenantId &&
                      payment.Operation == PaymentOperation.Receipt &&
                      payment.ReceivedAtUtc >= paidFromUtc &&
                      payment.ReceivedAtUtc < paidToUtc &&
                      (enrollment.HouseTier == HouseTier.ProPlus || enrollment.HouseTier == HouseTier.Max) &&
                      profileIds.Contains(enrollment.ClientProfileId)
                select new { enrollment.ClientProfileId, payment.ReceivedAtUtc })
            .TagWith(PaymentsTag)
            .ToListAsync(cancellationToken);

        return new JoinerFacts(
            workouts.ToLookup(workout => workout.ClientProfileId, workout => workout.StartedOn),
            asks.ToLookup(ask => ask.ClientProfileId, ask => ask.AskedOn),
            payments.ToLookup(payment => payment.ClientProfileId, payment => HouseDay(payment.ReceivedAtUtc, zone)));
    }

    private static DateOnly HouseDay(DateTimeOffset instant, TimeZoneInfo zone) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, zone).DateTime);

    /// <summary>A house week by its days and by the instants its places are counted between.</summary>
    private sealed record HouseWeek(DateOnly StartsOn, DateTimeOffset StartsAtUtc, DateTimeOffset EndsAtUtc)
    {
        /// <summary>
        /// Day 1 of a place given in this week: the house day of the instant, kept inside the week. Where the clocks go
        /// back across a week's first midnight, the hour after its first pass reads as the day before, yet the House page
        /// counts it in this week (CLI-024), so its day is the week's first.
        /// </summary>
        public DateOnly JoinDayOf(DateTimeOffset confirmedAtUtc, TimeZoneInfo zone)
        {
            var day = HouseDay(confirmedAtUtc, zone);
            var lastDay = StartsOn.AddDays(6);
            return day < StartsOn ? StartsOn : day > lastDay ? lastDay : day;
        }
    }

    private sealed record Place(Guid ClientProfileId, DateOnly JoinedOn);

    private sealed record JoinerFacts(
        ILookup<Guid, DateOnly> Workouts,
        ILookup<Guid, DateOnly> Asks,
        ILookup<Guid, DateOnly> Payments)
    {
        public static readonly JoinerFacts None = new(NoDays(), NoDays(), NoDays());

        private static ILookup<Guid, DateOnly> NoDays() => Array.Empty<Guid>().ToLookup(id => id, _ => default(DateOnly));
    }
}
