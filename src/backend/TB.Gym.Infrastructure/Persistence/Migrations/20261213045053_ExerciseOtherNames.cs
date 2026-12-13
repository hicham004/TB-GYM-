using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Other names on TB Gym's exercises and the folded key its exercise library searches (LIB-009, LIB-010; the trainee
    /// fix plan's CX35a). <c>SearchNames</c> arrives empty through a constant default, which PostgreSQL keeps without
    /// rewriting a row, and is filled for the library's rows by SQL that folds as SearchFold 1.0 does; an exercise of one's
    /// own keeps it empty and keeps no other names, so its row and its version are never touched here, even when an
    /// earlier migration is reverted and applied again. The trigram index serves the library's search as the name's
    /// serves the coach's. Reverting drops the names, which the sheet loads again.
    /// </summary>
    public partial class ExerciseOtherNames : Migration
    {
        /// <summary>
        /// SearchFold 1.0 in SQL over <paramref name="text"/>: the Arabic letter forms joined (أ, إ, آ, ٱ as ا; ة as ه; ى,
        /// ی as ي; ک as ك), the Arabic-Indic digits read as 0 to 9, the marks (U+064B to U+065F, U+0670) and the tatweel
        /// dropped, since <c>translate</c> drops a letter it gives no counterpart, then each run of the six ASCII white
        /// spaces made one space, trimmed. Frozen with this migration; a test runs it against <c>SearchFold.Apply</c>
        /// over the domain tests' reference strings.
        /// </summary>
        internal static string SearchFoldSql(string text) => $$"""
            btrim(regexp_replace(translate({{text}},
                U&'\0623\0625\0622\0671\0629\0649\06CC\06A9\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669\06F0\06F1\06F2\06F3\06F4\06F5\06F6\06F7\06F8\06F9\064B\064C\064D\064E\064F\0650\0651\0652\0653\0654\0655\0656\0657\0658\0659\065A\065B\065C\065D\065E\065F\0670\0640',
                U&'\0627\0627\0627\0627\0647\064A\064A\0643' || '01234567890123456789'),
                U&'[\0020\0009\000A\000B\000C\000D]+', ' ', 'g'), ' ')
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Exercises_OwnExercise",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.AddColumn<string[]>(
                name: "OtherNames",
                schema: "exercise_library",
                table: "Exercises",
                type: "text[]",
                nullable: false,
                defaultValueSql: "'{}'::text[]");

            migrationBuilder.AddColumn<string>(
                name: "SearchNames",
                schema: "exercise_library",
                table: "Exercises",
                type: "text",
                nullable: false,
                defaultValue: "");

            // No row has other names yet, so a library row's key is its name folded; the default goes once it is filled.
            migrationBuilder.Sql(
                $"""
                UPDATE exercise_library."Exercises" SET "SearchNames" = {SearchFoldSql("\"Name\"")}
                WHERE "OwnerClientProfileId" IS NULL;
                ALTER TABLE exercise_library."Exercises" ALTER COLUMN "SearchNames" DROP DEFAULT;
                """);

            migrationBuilder.AddCheckConstraint(
                name: "CK_Exercises_OtherNames",
                schema: "exercise_library",
                table: "Exercises",
                sql: "cardinality(\"OtherNames\") <= 10");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Exercises_OwnExercise",
                schema: "exercise_library",
                table: "Exercises",
                sql: "\"OwnerClientProfileId\" IS NULL OR (char_length(\"Name\") BETWEEN 2 AND 80 AND \"Name\" = btrim(\"Name\") AND \"TypeName\" IS NULL AND \"Instructions\" IS NULL AND \"Equipment\" = 'Other' AND \"MovementPattern\" = 'Other' AND cardinality(\"OtherNames\") = 0)");

            migrationBuilder.Sql(
                """
                CREATE INDEX "IX_Exercises_SearchNames_Trgm"
                    ON exercise_library."Exercises" USING gin ("SearchNames" gin_trgm_ops);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""DROP INDEX IF EXISTS exercise_library."IX_Exercises_SearchNames_Trgm";""");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Exercises_OtherNames",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Exercises_OwnExercise",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.DropColumn(
                name: "OtherNames",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.DropColumn(
                name: "SearchNames",
                schema: "exercise_library",
                table: "Exercises");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Exercises_OwnExercise",
                schema: "exercise_library",
                table: "Exercises",
                sql: "\"OwnerClientProfileId\" IS NULL OR (char_length(\"Name\") BETWEEN 2 AND 80 AND \"Name\" = btrim(\"Name\") AND \"TypeName\" IS NULL AND \"Instructions\" IS NULL AND \"Equipment\" = 'Other' AND \"MovementPattern\" = 'Other')");
        }
    }
}
