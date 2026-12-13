using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using TB.Gym.Infrastructure.Persistence;
using TB.Gym.Modules.Training;

namespace TB.Gym.Api.IntegrationTests;

/// <summary>
/// The trainee fix plan's CX34a (TRN-058, ADR 0050) in the database, past the API: the set routes' spent keys are
/// append-only, one key a workspace (the same key in two spaces is two keys), never all zeros, and on their own space's
/// client and workout. The migration reverts.
/// </summary>
public sealed partial class Phase3TrainingWorkflowTests
{
    private const string CX34DSchemaSql = """
        SELECT
            (SELECT count(*) FROM pg_class WHERE oid = to_regclass('training."WorkoutSetCommands"'))
          + (SELECT count(*) FROM pg_trigger WHERE tgname = 'TR_WorkoutSetCommands_AppendOnly')
        """;

    private const string CX34DInsertSql = """
        INSERT INTO training."WorkoutSetCommands"
            ("Id", "TenantId", "IdempotencyKey", "Kind", "ClientProfileId", "WorkoutExecutionId", "SetPerformanceId", "Fingerprint", "RecordedAtUtc")
        VALUES (gen_random_uuid(), @tenant, @key, 'Record', @profile, @workout, gen_random_uuid(), repeat('0', 64), now())
        """;

    [TestMethod]
    public async Task CX34aDSpentSetKeysAreAppendOneKeyASpaceAndOnTheirOwnSpacesWorkout()
    {
        var today = N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx34a-d", withCoach: true, withExercise: false);
        var library = await N9b1PLibraryAsync(house.Coach!);
        using var lina = await N9a1TraineeAsync(house.TenantId, "cx34a-d-lina@example.test", "Lina", "Saad", address: "203.0.113.252");
        var workout = await N9b2ABuildAsync(lina.Client, new N9b2ALift(library.Squat.Id, [null]));
        var set = workout.Exercises.Single().Sets.Single().PerformanceId;
        var key = Guid.NewGuid();
        await N9b2AOkAsync<WorkoutSetSaveView>(CX34WriteAsync(lina.Client, workout.WorkoutExecutionId, set, workout.Version, key, 5, 80m));

        // Append-only: an update and a delete are refused, whoever runs them.
        foreach (var sql in new[]
        {
            """UPDATE training."WorkoutSetCommands" SET "Kind" = 'AddSet' WHERE "IdempotencyKey" = @key""",
            """DELETE FROM training."WorkoutSetCommands" WHERE "IdempotencyKey" = @key""",
        })
        {
            var refused = await N9a1RefusedBySqlAsync(sql, ("key", key));
            Assert.AreEqual(("55000", "WorkoutSetCommands is append-only"), (refused.SqlState, refused.MessageText), sql);
        }

        // One key a space: spent again in the house, refused by its index.
        var again = await N9a1RefusedBySqlAsync(
            CX34DInsertSql, ("tenant", house.TenantId), ("key", key), ("profile", lina.ProfileId), ("workout", workout.WorkoutExecutionId));
        Assert.AreEqual(("23505", DatabaseConstraintNames.OneWorkoutSetCommandPerKey), (again.SqlState, again.ConstraintName));

        // A key of all zeros is refused by its check.
        var zero = await N9a1RefusedBySqlAsync(
            CX34DInsertSql, ("tenant", house.TenantId), ("key", Guid.Empty), ("profile", lina.ProfileId), ("workout", workout.WorkoutExecutionId));
        Assert.AreEqual(("23514", "CK_WorkoutSetCommands_Key"), (zero.SqlState, zero.ConstraintName));

        // Another space: the same key is its own there, on its own client's workout; a row of the house naming that
        // space's workout, or its client, is refused by the composite keys.
        using var coach = CreateClient();
        var outside = await RegisterCoachAsync(coach, "cx34a-d-zeina@example.test", "Zeina Aoun", "CX34a D Gym");
        using var karim = CreateClient();
        var karimId = await InviteAndAcceptAsync(coach, karim, "cx34a-d-karim@example.test", true);
        var resources = await CreateTrainingResourcesAsync(coach, karimId, 4, 1, today);
        await AssignAsync(coach, karimId, resources, today);
        var (karims, _) = await A3StartTodayAsync(karim);
        await Phase6ExecuteAsync(CX34DInsertSql, ("tenant", outside), ("key", key), ("profile", karimId), ("workout", karims.Id));
        Assert.AreEqual(2L, await A7ScalarAsync($"""SELECT count(*) FROM training."WorkoutSetCommands" WHERE "IdempotencyKey" = '{key}'"""));
        foreach (var (profile, workoutId, because) in new[]
        {
            (lina.ProfileId, karims.Id, "another space's workout"),
            (karimId, workout.WorkoutExecutionId, "another space's client"),
        })
        {
            var crossed = await N9a1RefusedBySqlAsync(
                CX34DInsertSql, ("tenant", house.TenantId), ("key", Guid.NewGuid()), ("profile", profile), ("workout", workoutId));
            Assert.AreEqual("23503", crossed.SqlState, because);
        }
    }

    [TestMethod]
    public async Task CX34aDTheMigrationRevertsAndReapplies()
    {
        N9b1FStartAtMidday();
        using var house = await N9a1OpenHouseAsync("cx34a-d-migration");
        Assert.AreEqual(2L, await A7ScalarAsync(CX34DSchemaSql));

        await using var scope = RequiredFactory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<GymDbContext>();
        var migrations = context.Database.GetMigrations().ToArray();
        var migration = migrations.Single(item => item.EndsWith("_WorkoutSetCommands", StringComparison.Ordinal));
        var previous = migrations[Array.IndexOf(migrations, migration) - 1];
        var migrator = context.Database.GetInfrastructure().GetRequiredService<IMigrator>();

        // Back, the table and its trigger are gone; reapplied, both are back.
        await migrator.MigrateAsync(previous);
        Assert.AreEqual(0L, await A7ScalarAsync(CX34DSchemaSql));
        Assert.DoesNotContain(migration, await context.Database.GetAppliedMigrationsAsync());
        await migrator.MigrateAsync();
        Assert.Contains(migration, await context.Database.GetAppliedMigrationsAsync());
        Assert.AreEqual(2L, await A7ScalarAsync(CX34DSchemaSql));
    }
}
