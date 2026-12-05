using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Identity;

namespace TB.Gym.Infrastructure.Application;

/// <summary>
/// Whether a trainee of the house must say yes to the body-data consent before a new weigh-in, measurement, photo or
/// set-up's start is kept (PRG-017, ADR 0044, the trainee fix plan's CX43a). The yes is asked only of a self-directed
/// trainee, so a coach's client and a client the house invited never are; only while the platform admin has a version
/// of the kind in force, so nothing changes until the owner publishes one (L103); and only until the trainee's own
/// account accepted that version, once per person or in the house, whoever types the entry (L105, L106). Staff
/// accepting the document never stand for the trainee.
/// </summary>
/// <remarks>
/// Unlike <see cref="LegalAcceptanceGate"/> it takes no lock with publishing: a write that reads the state just before a
/// version is published keeps that one entry, and the next one asks.
/// </remarks>
internal sealed class BodyDataConsentGate(GymDbContext dbContext, ILogger<BodyDataConsentGate> logger)
{
    /// <summary>What a refused write answers with, 409, on Progress's routes and the set-up's finish.</summary>
    public const string Code = "body_data_consent_required";

    /// <summary>
    /// The refusal a trainee reads. It names Progress, where the question is, since the check-in's photo step and Max's
    /// set-up show it with no question of their own until the rows that ask there (CX40, CX41).
    /// </summary>
    public const string TraineeSentence =
        "TB Gym keeps weigh-ins, measurements and photos only after you say yes. Add one on Progress to be asked.";

    /// <summary>The refusal the house's staff read when they enter a trainee's body data.</summary>
    public const string StaffSentence =
        "This trainee hasn’t said yes yet to TB Gym keeping their weigh-ins, measurements and photos. They are asked at their first one.";

    /// <summary>Names the gate's one query in the SQL it sends.</summary>
    public const string QueryTag = "body-data-consent";

    private static readonly Action<ILogger, Guid, string, Exception?> LogRefused =
        LoggerMessage.Define<Guid, string>(
            LogLevel.Information,
            new EventId(6601, "BodyDataConsentRequired"),
            "Body data for client profile {ClientProfileId} was refused until the trainee's yes: {Code}.");

    /// <summary>
    /// The version the trainee behind <paramref name="clientProfileId"/> must accept, or null. Outside the house
    /// (<paramref name="inTheHouse"/> false, the workspace calendar's) the answer is null without a query.
    /// </summary>
    public Task<BodyDataConsentDocument?> DueAsync(
        Guid clientProfileId,
        bool inTheHouse,
        CancellationToken cancellationToken) =>
        inTheHouse ? ReadAsync(clientProfileId, cancellationToken) : Task.FromResult<BodyDataConsentDocument?>(null);

    /// <summary>
    /// The version the profile's trainee must accept, or null. A profile that is not self-directed answers null without a
    /// query; a self-directed one is in the house, which a trigger makes sure of (CLI-026).
    /// </summary>
    public Task<BodyDataConsentDocument?> DueAsync(ClientProfile profile, CancellationToken cancellationToken) =>
        profile.IsSelfDirected ? ReadAsync(profile.Id, cancellationToken) : Task.FromResult<BodyDataConsentDocument?>(null);

    /// <summary>One line for a refused write: the profile's id and the code, never a value typed.</summary>
    public void Refused(Guid clientProfileId) => LogRefused(logger, clientProfileId, Code, null);

    /// <summary>
    /// One tagged query: the profile while self-directed, each version of the kind in force, and whether the profile's
    /// account accepted it in its context (a platform acceptance, or one in the profile's own workspace). A replaced
    /// version's acceptance never matches the version in force.
    /// </summary>
    private async Task<BodyDataConsentDocument?> ReadAsync(Guid clientProfileId, CancellationToken cancellationToken)
    {
        var versions = await (
                from profile in dbContext.ClientProfiles.AsNoTracking()
                where profile.Id == clientProfileId && profile.IsSelfDirected
                from document in dbContext.LegalDocumentVersions.AsNoTracking()
                where document.Kind == LegalDocumentKind.BodyDataConsent &&
                      document.ReviewStatus == LegalReviewStatus.Approved &&
                      document.PublishedAtUtc != null &&
                      document.RetiredAtUtc == null
                select new
                {
                    document.Id,
                    document.VersionLabel,
                    document.Culture,
                    document.Context,
                    document.AcceptanceStatement,
                    document.ContentUri,
                    Accepted = dbContext.LegalConsentAcceptances.Any(acceptance =>
                        acceptance.UserId == profile.UserId &&
                        acceptance.DocumentVersionId == document.Id &&
                        acceptance.Context == document.Context &&
                        (acceptance.Context == LegalConsentContext.Platform || acceptance.TenantId == profile.TenantId)),
                })
            .TagWith(QueryTag)
            .ToListAsync(cancellationToken);
        if (versions.Count == 0 || versions.Any(version => version.Accepted))
        {
            return null;
        }

        // One version is in force per language (CLI-010), and only English is published today.
        var shown = versions
            .OrderBy(version => version.Culture == "en" ? 0 : 1)
            .ThenBy(version => version.Culture, StringComparer.Ordinal)
            .First();
        return new BodyDataConsentDocument(
            shown.Id,
            shown.VersionLabel,
            shown.AcceptanceStatement,
            shown.ContentUri,
            shown.Context == LegalConsentContext.Workspace);
    }
}

/// <summary>
/// The body-data consent a trainee is asked: the version's id, its name, the sentence beside the yes and its page, and
/// whether it is asked in each space, so the acceptance names the house.
/// </summary>
internal sealed record BodyDataConsentDocument(
    Guid Id,
    string Version,
    string AcceptanceStatement,
    string ContentUri,
    bool InTheHouse);
