using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using TB.Gym.SharedKernel;

namespace TB.Gym.Modules.Training;

/// <summary>Which set route spent a key (TRN-058): a set's write, or an added or removed set of a workout of one's own.</summary>
public enum WorkoutSetCommandKind
{
    Record = 1,
    AddSet = 2,
    RemoveSet = 3,
}

/// <summary>
/// One keyed command of the set routes (TRN-058, ADR 0050, the trainee fix plan's CX34a): the key, which route spent it,
/// whose, on which workout, the set it wrote, added or removed, and the fingerprint of its normalized command. Written
/// once with the command it answers and never changed, so a phone sending the same command again is answered with what
/// the first one did. The set is named by id alone, since a removed set's row is deleted.
/// </summary>
public sealed class WorkoutSetCommand : TenantEntity
{
    private WorkoutSetCommand()
    {
    }

    private WorkoutSetCommand(
        Guid tenantId,
        Guid idempotencyKey,
        WorkoutSetCommandKind kind,
        Guid clientProfileId,
        Guid workoutExecutionId,
        Guid setPerformanceId,
        string fingerprint,
        DateTimeOffset now)
        : base(tenantId)
    {
        if (idempotencyKey == Guid.Empty ||
            clientProfileId == Guid.Empty ||
            workoutExecutionId == Guid.Empty ||
            setPerformanceId == Guid.Empty)
        {
            throw new ArgumentException("A set command names its key, its client, its workout and its set.");
        }

        if (!Enum.IsDefined(kind))
        {
            throw new ArgumentException("An unknown set command cannot be recorded.", nameof(kind));
        }

        if (fingerprint is not { Length: 64 } || fingerprint.Any(character => !char.IsAsciiHexDigitLower(character)))
        {
            throw new ArgumentException("A set command's fingerprint is a lowercase SHA-256.", nameof(fingerprint));
        }

        IdempotencyKey = idempotencyKey;
        Kind = kind;
        ClientProfileId = clientProfileId;
        WorkoutExecutionId = workoutExecutionId;
        SetPerformanceId = setPerformanceId;
        Fingerprint = fingerprint;
        RecordedAtUtc = now;
    }

    public Guid IdempotencyKey { get; private set; }

    public WorkoutSetCommandKind Kind { get; private set; }

    public Guid ClientProfileId { get; private set; }

    public Guid WorkoutExecutionId { get; private set; }

    /// <summary>The set written, added or removed: a plain id, kept after a removed set's row is gone.</summary>
    public Guid SetPerformanceId { get; private set; }

    public string Fingerprint { get; private set; } = string.Empty;

    public DateTimeOffset RecordedAtUtc { get; private set; }

    public static WorkoutSetCommand Record(
        Guid tenantId,
        Guid idempotencyKey,
        WorkoutSetCommandKind kind,
        Guid clientProfileId,
        Guid workoutExecutionId,
        Guid setPerformanceId,
        string fingerprint,
        DateTimeOffset now) =>
        new(tenantId, idempotencyKey, kind, clientProfileId, workoutExecutionId, setPerformanceId, fingerprint, now);
}

/// <summary>
/// The command a set route's key is bound to (TRN-058, the lead's call L389): one canonical line and its SHA-256. The
/// line holds the kind, the workspace, the client, the workout and the command's target (the set for a write and a
/// removal, the exercise for an add), and for a write each value as the set stores it: a load with no trailing zeros, RIR
/// as its RPE, the note trimmed. The workout's version is never in it, so a resend on a newer version is the same command.
/// </summary>
public static class WorkoutSetCommandRule
{
    private const string None = "-";

    /// <summary>The canonical line of a set's write (<see cref="WorkoutSetCommandKind.Record"/>).</summary>
    public static string RecordLine(
        Guid tenantId,
        Guid clientProfileId,
        Guid workoutExecutionId,
        Guid setPerformanceId,
        RecordSetActualRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        var note = string.IsNullOrWhiteSpace(request.ClientNote) ? null : request.ClientNote.Trim();
        return new StringBuilder(Head(WorkoutSetCommandKind.Record, tenantId, clientProfileId, workoutExecutionId, setPerformanceId))
            .Append('|').Append(Number(request.Repetitions))
            .Append('|').Append(Number(request.Load))
            .Append('|').Append(request.LoadUnit?.ToString() ?? None)
            .Append('|').Append(Effort(request.Rpe, request.Rir))
            .Append('|').Append(request.IsCompleted ? '1' : '0')
            .Append('|').Append(note is null ? None : Convert.ToBase64String(Encoding.UTF8.GetBytes(note)))
            .Append('|').Append(Number(request.DurationSeconds))
            .ToString();
    }

    /// <summary>The canonical line of an added set (its exercise) or a removed one (the set).</summary>
    public static string SetLine(
        WorkoutSetCommandKind kind,
        Guid tenantId,
        Guid clientProfileId,
        Guid workoutExecutionId,
        Guid targetId) =>
        kind is WorkoutSetCommandKind.AddSet or WorkoutSetCommandKind.RemoveSet
            ? Head(kind, tenantId, clientProfileId, workoutExecutionId, targetId)
            : throw new ArgumentOutOfRangeException(nameof(kind), "A set's write carries its values.");

    public static string RecordFingerprint(
        Guid tenantId,
        Guid clientProfileId,
        Guid workoutExecutionId,
        Guid setPerformanceId,
        RecordSetActualRequest request) =>
        Hash(RecordLine(tenantId, clientProfileId, workoutExecutionId, setPerformanceId, request));

    public static string SetFingerprint(
        WorkoutSetCommandKind kind,
        Guid tenantId,
        Guid clientProfileId,
        Guid workoutExecutionId,
        Guid targetId) =>
        Hash(SetLine(kind, tenantId, clientProfileId, workoutExecutionId, targetId));

    private static string Head(
        WorkoutSetCommandKind kind,
        Guid tenantId,
        Guid clientProfileId,
        Guid workoutExecutionId,
        Guid targetId) =>
        new StringBuilder()
            .Append(kind switch
            {
                WorkoutSetCommandKind.Record => "record",
                WorkoutSetCommandKind.AddSet => "add-set",
                WorkoutSetCommandKind.RemoveSet => "remove-set",
                _ => throw new ArgumentOutOfRangeException(nameof(kind)),
            })
            .Append('|').Append(tenantId.ToString("N"))
            .Append('|').Append(clientProfileId.ToString("N"))
            .Append('|').Append(workoutExecutionId.ToString("N"))
            .Append('|').Append(targetId.ToString("N"))
            .ToString();

    /// <summary>
    /// The effort as the set keeps it: an RPE as given, an RIR as its RPE (RIR 2 is RPE 8). Both given, which the write
    /// refuses, stay two numbers, so the line never throws and no valid command reads the same.
    /// </summary>
    private static string Effort(decimal? rpe, decimal? rir) => (rpe, rir) switch
    {
        (null, null) => None,
        ({ } direct, null) => Number(direct),
        (null, { } reserve) => Number(10m - reserve),
        ({ } direct, { } reserve) => $"{Number(direct)}/{Number(reserve)}",
    };

    private static string Number(int? value) => value?.ToString(CultureInfo.InvariantCulture) ?? None;

    // 80, 80.0 and 80.00 are one number: written in invariant form with no trailing zeros (a decimal holds 28 places).
    private static string Number(decimal? value) =>
        value?.ToString("0.############################", CultureInfo.InvariantCulture) ?? None;

    private static string Hash(string line) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(line)));
}
