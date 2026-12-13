using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Media;

namespace TB.Gym.Infrastructure.Persistence;

public sealed partial class GymDbContext
{
    private void ConfigureExerciseLibrary(ModelBuilder builder)
    {
        builder.Entity<Exercise>(entity =>
        {
            entity.ToTable("Exercises", "exercise_library");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(160).IsRequired();
            entity.Property(item => item.NormalizedName).HasMaxLength(160).IsRequired();
            entity.Property(item => item.Instructions).HasMaxLength(8_000);
            entity.Property(item => item.Equipment).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.MovementPattern).HasConversion<string>().HasMaxLength(40);
            entity.Property(item => item.Classification).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.TypeName).HasMaxLength(ExerciseTypes.MaximumOwnNameLength);
            // How a set of it is logged (TRN-054); every exercise written before CX36a1 reads reps.
            entity.Property(item => item.Logging)
                .HasConversion<string>()
                .HasMaxLength(16)
                .HasDefaultValue(ExerciseLogging.Reps)
                .HasSentinel(default(ExerciseLogging));
            // Other names (LIB-009) and the search key the house's exercise library reads (LIB-010; the trigram index
            // on it is the migration ExerciseOtherNames' own SQL, as the name's is).
            entity.PrimitiveCollection(item => item.OtherNames).HasDefaultValueSql("'{}'::text[]").IsRequired();
            entity.Property(item => item.SearchNames).IsRequired();
            // The seven types (critique B9; General became Other), and Other's own name on Other alone.
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_Exercises_Classification",
                    "\"Classification\" IN ('Strength', 'Power', 'Conditioning', 'Mobility', 'Balance', 'WarmUp', 'Other')");
                table.HasCheckConstraint(
                    "CK_Exercises_TypeName",
                    "\"TypeName\" IS NULL OR (\"Classification\" = 'Other' AND \"TypeName\" = btrim(\"TypeName\") AND \"TypeName\" <> '')");
                // An exercise of one's own (LIB-008) is a name of 2 to 80 characters and a type, nothing more.
                table.HasCheckConstraint(
                    "CK_Exercises_OwnExercise",
                    "\"OwnerClientProfileId\" IS NULL OR (char_length(\"Name\") BETWEEN 2 AND 80 AND \"Name\" = btrim(\"Name\") " +
                    "AND \"TypeName\" IS NULL AND \"Instructions\" IS NULL AND \"Equipment\" = 'Other' AND \"MovementPattern\" = 'Other' " +
                    "AND cardinality(\"OtherNames\") = 0)");
                table.HasCheckConstraint(
                    "CK_Exercises_OtherNames",
                    $"cardinality(\"OtherNames\") <= {ExerciseOtherNames.MostNames}");
                table.HasCheckConstraint(
                    "CK_Exercises_Logging",
                    "\"Logging\" IN ('Reps', 'Seconds', 'Minutes')");
            });
            // A library name once per workspace among the library's rows alone: a trainee's own exercise may share one.
            entity.HasIndex(item => new { item.TenantId, item.NormalizedName })
                .IsUnique()
                .HasFilter("\"OwnerClientProfileId\" IS NULL");
            // One name per trainee among the exercises of their own still kept, whatever its case (LIB-008).
            entity.HasIndex(item => new { item.TenantId, item.OwnerClientProfileId, item.NormalizedName })
                .IsUnique()
                .HasDatabaseName(DatabaseConstraintNames.OneOwnExerciseNamePerClient)
                .HasFilter("\"OwnerClientProfileId\" IS NOT NULL AND NOT \"IsArchived\"");
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.OwnerClientProfileId })
                .HasPrincipalKey(profile => new { profile.TenantId, profile.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(item => new
            {
                item.TenantId,
                item.IsArchived,
                item.Classification,
                item.Equipment,
                item.MovementPattern,
            });
            entity.HasMany(item => item.Muscles)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(item => item.Tags)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(item => item.Alternatives)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(item => item.Media)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            ConfigureTenantEntity(entity, TenantFilter);
            entity.HasQueryFilter(LibraryOnlyFilter, item => item.OwnerClientProfileId == null);
        });

        builder.Entity<ExerciseMuscle>(entity =>
        {
            entity.ToTable("ExerciseMuscles", "exercise_library");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Muscle).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.Role).HasConversion<string>().HasMaxLength(16);
            entity.HasIndex(item => new { item.TenantId, item.ExerciseId, item.Muscle, item.Role }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.Muscle, item.Role });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ExerciseTag>(entity =>
        {
            entity.ToTable("ExerciseTags", "exercise_library");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Value).HasMaxLength(60).IsRequired();
            entity.Property(item => item.NormalizedValue).HasMaxLength(60).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.ExerciseId, item.NormalizedValue }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.NormalizedValue });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ExerciseAlternative>(entity =>
        {
            entity.ToTable("ExerciseAlternatives", "exercise_library");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Note).HasMaxLength(500);
            entity.HasIndex(item => new { item.TenantId, item.ExerciseId, item.AlternativeExerciseId }).IsUnique();
            entity.HasOne<Exercise>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.AlternativeExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ExerciseAlternatives_DifferentExercise",
                "\"ExerciseId\" <> \"AlternativeExerciseId\""));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ExerciseMediaLink>(entity =>
        {
            entity.ToTable("ExerciseMediaLinks", "exercise_library");
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.ExerciseId, item.MediaAssetId }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.MediaAssetId });
            entity.HasOne<MediaAsset>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MediaAssetId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ExerciseMediaLinks_DisplayOrder",
                "\"DisplayOrder\" >= 0"));
            ConfigureTenantEntity(entity);
        });
    }
}
