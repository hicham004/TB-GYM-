using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TraineeAnswers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_Anonymised",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.AddColumn<int>(
                name: "DaysPerWeek",
                schema: "clients",
                table: "ClientProfiles",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "DaysPerWeekNotSure",
                schema: "clients",
                table: "ClientProfiles",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "FirstRunEndedAtUtc",
                schema: "clients",
                table: "ClientProfiles",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "HomeProgramAskedAtUtc",
                schema: "clients",
                table: "ClientProfiles",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RunCommandId",
                schema: "clients",
                table: "ClientProfiles",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RunFingerprint",
                schema: "clients",
                table: "ClientProfiles",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "TrainingDays",
                schema: "clients",
                table: "ClientProfiles",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TrainingExperience",
                schema: "clients",
                table: "ClientProfiles",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TrainingGoal",
                schema: "clients",
                table: "ClientProfiles",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TrainingPlace",
                schema: "clients",
                table: "ClientProfiles",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ClientProfiles_TenantId_RunCommandId",
                schema: "clients",
                table: "ClientProfiles",
                columns: new[] { "TenantId", "RunCommandId" },
                unique: true,
                filter: "\"RunCommandId\" IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_Anonymised",
                schema: "clients",
                table: "ClientProfiles",
                sql: "\"AnonymisedAtUtc\" IS NULL OR (\"ReleasedAtUtc\" IS NOT NULL AND \"FirstName\" = 'Closed' AND \"LastName\" = 'account' AND \"Email\" = 'closed-' || replace(\"Id\"::text, '-', '') || '@closed.tbgym.invalid' AND \"NormalizedEmail\" = upper(\"Email\") AND \"PhoneNumber\" IS NULL AND \"BirthDate\" IS NULL AND \"HeightCentimeters\" IS NULL AND \"HeightEnteredValue\" IS NULL AND \"HeightEnteredUnit\" IS NULL AND \"WorkType\" IS NULL AND \"AverageDailySteps\" IS NULL AND \"TrainingBackground\" IS NULL AND \"FoodPreferences\" IS NULL AND \"FoodAversions\" IS NULL AND \"Goals\" IS NULL AND \"Allergies\" IS NULL AND \"Medications\" IS NULL AND \"PreviousInjuries\" IS NULL AND \"CoachNotes\" IS NULL AND \"TrainingExperience\" IS NULL AND \"TrainingPlace\" IS NULL AND \"TrainingDays\" IS NULL AND \"DaysPerWeek\" IS NULL AND NOT \"DaysPerWeekNotSure\" AND \"TrainingGoal\" IS NULL AND \"RunFingerprint\" IS NULL AND \"HomeProgramAskedAtUtc\" IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_AnswersSelfDirected",
                schema: "clients",
                table: "ClientProfiles",
                sql: "\"IsSelfDirected\" OR (\"TrainingExperience\" IS NULL AND \"TrainingPlace\" IS NULL AND \"TrainingDays\" IS NULL AND \"DaysPerWeek\" IS NULL AND NOT \"DaysPerWeekNotSure\" AND \"TrainingGoal\" IS NULL AND \"FirstRunEndedAtUtc\" IS NULL AND \"RunCommandId\" IS NULL AND \"RunFingerprint\" IS NULL AND \"HomeProgramAskedAtUtc\" IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_DaysPerWeek",
                schema: "clients",
                table: "ClientProfiles",
                sql: "\"DaysPerWeek\" IS NULL OR \"DaysPerWeek\" BETWEEN 2 AND 7");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_DaysPerWeekNotSure",
                schema: "clients",
                table: "ClientProfiles",
                sql: "NOT \"DaysPerWeekNotSure\" OR (\"TrainingDays\" IS NULL AND \"DaysPerWeek\" IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_RunKey",
                schema: "clients",
                table: "ClientProfiles",
                sql: "(\"RunCommandId\" IS NULL) = (\"FirstRunEndedAtUtc\" IS NULL) AND (\"RunFingerprint\" IS NULL OR (\"RunCommandId\" IS NOT NULL AND \"RunFingerprint\" ~ '^[0-9a-f]{64}$')) AND (\"RunCommandId\" IS NULL OR \"RunFingerprint\" IS NOT NULL OR \"AnonymisedAtUtc\" IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_TrainingDays",
                schema: "clients",
                table: "ClientProfiles",
                sql: "\"TrainingDays\" IS NULL OR (\"TrainingDays\" BETWEEN 3 AND 127 AND bit_count(\"TrainingDays\"::bit(7)) >= 2 AND \"DaysPerWeek\" IS NOT NULL AND \"DaysPerWeek\" = bit_count(\"TrainingDays\"::bit(7)))");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_TrainingExperience",
                schema: "clients",
                table: "ClientProfiles",
                sql: "\"TrainingExperience\" IS NULL OR \"TrainingExperience\" IN ('NeverOrNotForYears', 'UnderAYear', 'OneToThreeYears', 'MoreThanThreeYears')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_TrainingGoal",
                schema: "clients",
                table: "ClientProfiles",
                sql: "\"TrainingGoal\" IS NULL OR \"TrainingGoal\" IN ('LoseFat', 'BuildMuscle', 'GetStronger', 'FeelFitter')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_TrainingPlace",
                schema: "clients",
                table: "ClientProfiles",
                sql: "\"TrainingPlace\" IS NULL OR \"TrainingPlace\" IN ('Gym', 'HomeWithDumbbells', 'HomeWithNothing')");

            // CLI-027 with CLI-032: closing an account empties a trainee's answers, the last run's fingerprint and the
            // home ask (CK_ClientProfiles_Anonymised), and keeps the first run's end and the run's key, facts of use as
            // OnboardingCompletedAtUtc is, so the anonymising update keeps those two as it keeps the others.
            migrationBuilder.Sql("""
                CREATE OR REPLACE FUNCTION clients.freeze_released_client()
                RETURNS trigger LANGUAGE plpgsql AS $function$
                BEGIN
                    IF OLD."ReleasedAtUtc" IS NOT NULL THEN
                        IF TG_OP = 'UPDATE'
                           AND OLD."AnonymisedAtUtc" IS NULL
                           AND NEW."AnonymisedAtUtc" IS NOT NULL
                           AND (NEW."Id", NEW."TenantId", NEW."UserId", NEW."AssignedCoachUserId", NEW."IsCoachBlocked",
                                NEW."IsSelfDirected", NEW."OnboardingStatus", NEW."OnboardingCompletedAtUtc",
                                NEW."FirstRunEndedAtUtc", NEW."RunCommandId",
                                NEW."ReleasedAtUtc", NEW."CreatedAtUtc", NEW."CreatedByUserId")
                               IS NOT DISTINCT FROM
                               (OLD."Id", OLD."TenantId", OLD."UserId", OLD."AssignedCoachUserId", OLD."IsCoachBlocked",
                                OLD."IsSelfDirected", OLD."OnboardingStatus", OLD."OnboardingCompletedAtUtc",
                                OLD."FirstRunEndedAtUtc", OLD."RunCommandId",
                                OLD."ReleasedAtUtc", OLD."CreatedAtUtc", OLD."CreatedByUserId") THEN
                            RETURN NEW;
                        END IF;
                        RAISE EXCEPTION 'A released client''s record is read-only' USING ERRCODE = '55000';
                    END IF;
                    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
                END;
                $function$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // A trainee's answers and their first run's end are the person's facts, which the earlier schema cannot hold.
            migrationBuilder.Sql("""
                DO $migration$
                BEGIN
                    IF EXISTS (
                           SELECT 1 FROM clients."ClientProfiles"
                           WHERE "TrainingExperience" IS NOT NULL OR "TrainingPlace" IS NOT NULL OR "TrainingDays" IS NOT NULL
                              OR "DaysPerWeek" IS NOT NULL OR "DaysPerWeekNotSure" OR "TrainingGoal" IS NOT NULL
                              OR "FirstRunEndedAtUtc" IS NOT NULL OR "HomeProgramAskedAtUtc" IS NOT NULL) THEN
                        RAISE EXCEPTION 'Some trainees have answered TB Gym''s questions; roll forward instead of reverting this migration.'
                            USING ERRCODE = '55000';
                    END IF;
                END;
                $migration$;

                -- The function as AccountClosure left it.
                CREATE OR REPLACE FUNCTION clients.freeze_released_client()
                RETURNS trigger LANGUAGE plpgsql AS $function$
                BEGIN
                    IF OLD."ReleasedAtUtc" IS NOT NULL THEN
                        IF TG_OP = 'UPDATE'
                           AND OLD."AnonymisedAtUtc" IS NULL
                           AND NEW."AnonymisedAtUtc" IS NOT NULL
                           AND (NEW."Id", NEW."TenantId", NEW."UserId", NEW."AssignedCoachUserId", NEW."IsCoachBlocked",
                                NEW."IsSelfDirected", NEW."OnboardingStatus", NEW."OnboardingCompletedAtUtc",
                                NEW."ReleasedAtUtc", NEW."CreatedAtUtc", NEW."CreatedByUserId")
                               IS NOT DISTINCT FROM
                               (OLD."Id", OLD."TenantId", OLD."UserId", OLD."AssignedCoachUserId", OLD."IsCoachBlocked",
                                OLD."IsSelfDirected", OLD."OnboardingStatus", OLD."OnboardingCompletedAtUtc",
                                OLD."ReleasedAtUtc", OLD."CreatedAtUtc", OLD."CreatedByUserId") THEN
                            RETURN NEW;
                        END IF;
                        RAISE EXCEPTION 'A released client''s record is read-only' USING ERRCODE = '55000';
                    END IF;
                    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
                END;
                $function$;
                """);
            migrationBuilder.DropIndex(
                name: "IX_ClientProfiles_TenantId_RunCommandId",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_Anonymised",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_AnswersSelfDirected",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_DaysPerWeek",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_DaysPerWeekNotSure",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_RunKey",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_TrainingDays",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_TrainingExperience",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_TrainingGoal",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientProfiles_TrainingPlace",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "DaysPerWeek",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "DaysPerWeekNotSure",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "FirstRunEndedAtUtc",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "HomeProgramAskedAtUtc",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "RunCommandId",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "RunFingerprint",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "TrainingDays",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "TrainingExperience",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "TrainingGoal",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.DropColumn(
                name: "TrainingPlace",
                schema: "clients",
                table: "ClientProfiles");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientProfiles_Anonymised",
                schema: "clients",
                table: "ClientProfiles",
                sql: "\"AnonymisedAtUtc\" IS NULL OR (\"ReleasedAtUtc\" IS NOT NULL AND \"FirstName\" = 'Closed' AND \"LastName\" = 'account' AND \"Email\" = 'closed-' || replace(\"Id\"::text, '-', '') || '@closed.tbgym.invalid' AND \"NormalizedEmail\" = upper(\"Email\") AND \"PhoneNumber\" IS NULL AND \"BirthDate\" IS NULL AND \"HeightCentimeters\" IS NULL AND \"HeightEnteredValue\" IS NULL AND \"HeightEnteredUnit\" IS NULL AND \"WorkType\" IS NULL AND \"AverageDailySteps\" IS NULL AND \"TrainingBackground\" IS NULL AND \"FoodPreferences\" IS NULL AND \"FoodAversions\" IS NULL AND \"Goals\" IS NULL AND \"Allergies\" IS NULL AND \"Medications\" IS NULL AND \"PreviousInjuries\" IS NULL AND \"CoachNotes\" IS NULL)");
        }
    }
}
