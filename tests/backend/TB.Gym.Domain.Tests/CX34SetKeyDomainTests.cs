using TB.Gym.Modules.Training;

namespace TB.Gym.Domain.Tests;

/// <summary>
/// The trainee fix plan's CX34a (TRN-058, ADR 0050, the lead's call L389): the command a set route's key is bound to. One
/// canonical line holds the kind, the workspace, the client, the workout and the target, and a write's values as the set
/// stores them, so a load written 80 or 80.00, RIR 2 or RPE 8, and a note with white space around it are one command; the
/// version and the key are never in it, so a resend on a newer version is the same command. Every id and figure here is
/// invented for the test.
/// </summary>
[TestClass]
public sealed class CX34SetKeyDomainTests
{
    private static readonly Guid TenantId = Guid.Parse("30000000-0000-0000-0000-000000003400");

    private static readonly Guid ProfileId = Guid.Parse("30000000-0000-0000-0000-000000003401");

    private static readonly Guid WorkoutId = Guid.Parse("30000000-0000-0000-0000-000000003402");

    private static readonly Guid SetId = Guid.Parse("30000000-0000-0000-0000-000000003403");

    private static readonly Guid ExercisePerformanceId = Guid.Parse("30000000-0000-0000-0000-000000003404");

    private static readonly DateTimeOffset Noon = new(2026, 12, 13, 10, 0, 0, TimeSpan.Zero);

    [TestMethod]
    public void OneWritesCanonicalLineAndItsHashArePinned()
    {
        var request = new RecordSetActualRequest(5, 82.50m, TrainingLoadUnit.Kilogram, null, 2m, true, " Felt quick ", 7);

        Assert.AreEqual(
            "record|30000000000000000000000000003400|30000000000000000000000000003401|30000000000000000000000000003402|" +
            "30000000000000000000000000003403|5|82.5|Kilogram|8|1|RmVsdCBxdWljaw==|-",
            WorkoutSetCommandRule.RecordLine(TenantId, ProfileId, WorkoutId, SetId, request));
        Assert.AreEqual(
            "5ac99dc37cef0caf57fc7bd3a65327d82a24f0e52f4e418fa5b12129575f92e6",
            WorkoutSetCommandRule.RecordFingerprint(TenantId, ProfileId, WorkoutId, SetId, request));

        // An added set holds its exercise and nothing more; a removal its set.
        Assert.AreEqual(
            "add-set|30000000000000000000000000003400|30000000000000000000000000003401|30000000000000000000000000003402|" +
            "30000000000000000000000000003404",
            WorkoutSetCommandRule.SetLine(WorkoutSetCommandKind.AddSet, TenantId, ProfileId, WorkoutId, ExercisePerformanceId));
        Assert.AreEqual(
            "7ca5c77e3d836ba6922063d7d0e649dbbe1976d1b08a400a3a11224edfca9c51",
            WorkoutSetCommandRule.SetFingerprint(WorkoutSetCommandKind.AddSet, TenantId, ProfileId, WorkoutId, ExercisePerformanceId));
        StringAssert.StartsWith(
            WorkoutSetCommandRule.SetLine(WorkoutSetCommandKind.RemoveSet, TenantId, ProfileId, WorkoutId, SetId), "remove-set|");

        // A write's line is written by its own method, so an add or a removal can never carry values.
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => WorkoutSetCommandRule.SetLine(WorkoutSetCommandKind.Record, TenantId, ProfileId, WorkoutId, SetId));
    }

    [TestMethod]
    public void TheSameSetWrittenAnotherWayIsOneCommand()
    {
        var first = Fingerprint(Write(load: 80m, rir: 2m, note: "good"));

        // 80, 80.0 and 80.00 are one load; RIR 2 is RPE 8; the note is trimmed.
        Assert.AreEqual(first, Fingerprint(Write(load: 80.0m, rir: 2m, note: "good")));
        Assert.AreEqual(first, Fingerprint(Write(load: 80.00m, rpe: 8m, note: " good ")));
        Assert.AreEqual(first, Fingerprint(Write(load: 80.000m, rpe: 8.0m, note: "good\n")));

        // An empty or blank note is no note.
        var noNote = Fingerprint(Write(load: 80m, rir: 2m, note: null));
        Assert.AreEqual(noNote, Fingerprint(Write(load: 80m, rir: 2m, note: string.Empty)));
        Assert.AreEqual(noNote, Fingerprint(Write(load: 80m, rir: 2m, note: "   ")));
        Assert.AreNotEqual(first, noNote);

        // A half-step load keeps its place: 82.5 and 82.50 are one, 82.5 and 82 are not.
        Assert.AreEqual(Fingerprint(Write(load: 82.5m)), Fingerprint(Write(load: 82.50m)));
        Assert.AreNotEqual(Fingerprint(Write(load: 82.5m)), Fingerprint(Write(load: 82m)));
    }

    [TestMethod]
    public void AnotherValueTargetKindOrPersonIsAnotherCommand()
    {
        var request = Write();
        var first = Fingerprint(request);
        string[] others =
        [
            Fingerprint(Write(repetitions: 6)),
            Fingerprint(Write(load: 82.5m)),
            Fingerprint(Write(unit: TrainingLoadUnit.Pound)),
            Fingerprint(Write(rpe: 9m)),
            Fingerprint(Write(completed: false)),
            Fingerprint(Write(note: "Grip slipped")),
            Fingerprint(Write(repetitions: null)),
            Fingerprint(Write(load: null, unit: null)),
            WorkoutSetCommandRule.RecordFingerprint(TenantId, ProfileId, WorkoutId, Guid.NewGuid(), request),
            WorkoutSetCommandRule.RecordFingerprint(TenantId, ProfileId, Guid.NewGuid(), SetId, request),
            WorkoutSetCommandRule.RecordFingerprint(TenantId, Guid.NewGuid(), WorkoutId, SetId, request),
            WorkoutSetCommandRule.RecordFingerprint(Guid.NewGuid(), ProfileId, WorkoutId, SetId, request),
            WorkoutSetCommandRule.SetFingerprint(WorkoutSetCommandKind.RemoveSet, TenantId, ProfileId, WorkoutId, SetId),
            WorkoutSetCommandRule.SetFingerprint(WorkoutSetCommandKind.AddSet, TenantId, ProfileId, WorkoutId, SetId),
        ];
        foreach (var other in others)
        {
            Assert.AreNotEqual(first, other);
        }

        Assert.HasCount(others.Length, others.Distinct());

        // An add and a removal of the same id, and a removal of another set, are other commands too.
        var removal = WorkoutSetCommandRule.SetFingerprint(WorkoutSetCommandKind.RemoveSet, TenantId, ProfileId, WorkoutId, SetId);
        Assert.AreEqual(removal, WorkoutSetCommandRule.SetFingerprint(WorkoutSetCommandKind.RemoveSet, TenantId, ProfileId, WorkoutId, SetId));
        Assert.AreNotEqual(removal, WorkoutSetCommandRule.SetFingerprint(WorkoutSetCommandKind.RemoveSet, TenantId, ProfileId, WorkoutId, Guid.NewGuid()));

        // RPE and RIR both given, which the write refuses, read as neither alone: the line never throws.
        var both = Fingerprint(Write(rpe: 8m, rir: 2m));
        Assert.AreNotEqual(Fingerprint(Write(rpe: 8m)), both);
        Assert.AreNotEqual(Fingerprint(Write(rir: 2m)), both);
        Assert.AreEqual(64, both.Length);
    }

    [TestMethod]
    public void ATimeChangesTheCommandAndNoneGivenIsOneCommandWithItAbsent()
    {
        var hold = Write(repetitions: null, load: 10m, duration: 45);
        Assert.AreNotEqual(Fingerprint(hold), Fingerprint(hold with { DurationSeconds = 46 }));
        Assert.AreNotEqual(Fingerprint(hold), Fingerprint(hold with { DurationSeconds = null }));
        StringAssert.EndsWith(WorkoutSetCommandRule.RecordLine(TenantId, ProfileId, WorkoutId, SetId, hold), "|45");

        // A request built before CX36's member existed, and one naming it as none, are one command.
        var before = new RecordSetActualRequest(5, 80m, TrainingLoadUnit.Kilogram, null, null, true, null, 3);
        var named = new RecordSetActualRequest(5, 80m, TrainingLoadUnit.Kilogram, null, null, true, null, 3, DurationSeconds: null);
        Assert.AreEqual(Fingerprint(before), Fingerprint(named));
    }

    [TestMethod]
    public void NeitherTheVersionNorTheKeyChangesTheCommand()
    {
        var request = Write();
        var first = Fingerprint(request);

        Assert.AreEqual(first, Fingerprint(request with { Version = 1 }));
        Assert.AreEqual(first, Fingerprint(request with { Version = uint.MaxValue }));
        Assert.AreEqual(first, Fingerprint(request with { IdempotencyKey = Guid.NewGuid() }));
        Assert.AreEqual(first, Fingerprint(request with { IdempotencyKey = null, Version = 99 }));
    }

    [TestMethod]
    public void ASpentKeyNamesItsKeyClientWorkoutSetAndALowercaseFingerprint()
    {
        var key = Guid.NewGuid();
        var fingerprint = Fingerprint(Write());
        var spent = WorkoutSetCommand.Record(TenantId, key, WorkoutSetCommandKind.Record, ProfileId, WorkoutId, SetId, fingerprint, Noon);

        Assert.AreEqual(
            (TenantId, key, WorkoutSetCommandKind.Record, ProfileId, WorkoutId, SetId, fingerprint, Noon),
            (spent.TenantId, spent.IdempotencyKey, spent.Kind, spent.ClientProfileId, spent.WorkoutExecutionId, spent.SetPerformanceId, spent.Fingerprint, spent.RecordedAtUtc));

        Action[] refused =
        [
            () => WorkoutSetCommand.Record(TenantId, Guid.Empty, WorkoutSetCommandKind.Record, ProfileId, WorkoutId, SetId, fingerprint, Noon),
            () => WorkoutSetCommand.Record(TenantId, key, WorkoutSetCommandKind.Record, Guid.Empty, WorkoutId, SetId, fingerprint, Noon),
            () => WorkoutSetCommand.Record(TenantId, key, WorkoutSetCommandKind.Record, ProfileId, Guid.Empty, SetId, fingerprint, Noon),
            () => WorkoutSetCommand.Record(TenantId, key, WorkoutSetCommandKind.Record, ProfileId, WorkoutId, Guid.Empty, fingerprint, Noon),
            () => WorkoutSetCommand.Record(TenantId, key, (WorkoutSetCommandKind)9, ProfileId, WorkoutId, SetId, fingerprint, Noon),
            () => WorkoutSetCommand.Record(TenantId, key, WorkoutSetCommandKind.Record, ProfileId, WorkoutId, SetId, fingerprint.ToUpperInvariant(), Noon),
            () => WorkoutSetCommand.Record(TenantId, key, WorkoutSetCommandKind.Record, ProfileId, WorkoutId, SetId, fingerprint[..63], Noon),
        ];
        foreach (var refusal in refused)
        {
            Assert.ThrowsExactly<ArgumentException>(refusal);
        }
    }

    // ---------- helpers ----------

    private static RecordSetActualRequest Write(
        int? repetitions = 5,
        decimal? load = 80m,
        TrainingLoadUnit? unit = TrainingLoadUnit.Kilogram,
        decimal? rpe = null,
        decimal? rir = null,
        bool completed = true,
        string? note = null,
        int? duration = null) =>
        new(repetitions, load, unit, rpe, rir, completed, note, 7, duration);

    private static string Fingerprint(RecordSetActualRequest request) =>
        WorkoutSetCommandRule.RecordFingerprint(TenantId, ProfileId, WorkoutId, SetId, request);
}
