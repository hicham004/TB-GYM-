using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Subscriptions;

public readonly record struct SubscriptionPeriod
{
    public SubscriptionPeriod(DateOnly start, DateOnly endExclusive)
    {
        if (endExclusive <= start)
        {
            throw new ArgumentOutOfRangeException(nameof(endExclusive), "End must be after start.");
        }

        Start = start;
        EndExclusive = endExclusive;
    }

    public DateOnly Start { get; }

    public DateOnly EndExclusive { get; }

    public DateOnly LastActiveDate => EndExclusive.AddDays(-1);

    public bool Overlaps(SubscriptionPeriod other) =>
        Start < other.EndExclusive && other.Start < EndExclusive;
}

public sealed class SubscriptionsModule : IModuleMarker
{
    public const string Name = "Subscriptions";
}
