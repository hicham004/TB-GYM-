using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Media;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;

namespace TB.Gym.Infrastructure.Persistence;

public sealed partial class GymDbContext
{
    private void ConfigureNutrition(ModelBuilder builder)
    {
        builder.Entity<NutritionWorkspaceSettings>(entity =>
        {
            entity.ToTable("WorkspaceSettings", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.EnergyPolicyKey).HasMaxLength(100).IsRequired();
            entity.Property(item => item.EnergyPolicyVersion).HasMaxLength(50).IsRequired();
            entity.Property(item => item.ProviderCalorieTolerance).HasPrecision(9, 3);
            entity.Property(item => item.AiMonthlyCostLimit).HasPrecision(12, 2);
            entity.Property(item => item.AiCostCurrency).HasMaxLength(3).IsFixedLength().IsRequired();
            entity.HasIndex(item => item.TenantId).IsUnique();
            entity.HasOne<Tenant>().WithMany().HasForeignKey(item => item.TenantId).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_NutritionWorkspaceSettings_Tolerance", "\"ProviderCalorieTolerance\" >= 0");
                table.HasCheckConstraint("CK_NutritionWorkspaceSettings_AiLimits", "\"AiMonthlyRequestLimit\" >= 0 AND \"AiMonthlyCostLimit\" >= 0");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<FoodItem>(entity =>
        {
            entity.ToTable("FoodItems", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(300).IsRequired();
            entity.Property(item => item.NormalizedName).HasMaxLength(300).IsRequired();
            entity.Property(item => item.Provenance).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.ExternalId).HasMaxLength(100);
            entity.Property(item => item.ExternalDataType).HasMaxLength(100);
            entity.HasIndex(item => new { item.TenantId, item.NormalizedName });
            entity.HasIndex(item => new { item.TenantId, item.Provenance, item.ExternalId }).IsUnique().HasFilter("\"ExternalId\" IS NOT NULL");
            entity.HasMany(item => item.Versions).WithOne().HasForeignKey(item => new { item.TenantId, item.FoodItemId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<MediaAsset>().WithMany().HasForeignKey(item => new { item.TenantId, item.LabelMediaAssetId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint("CK_FoodItems_CurrentRevision", "\"CurrentRevision\" >= 0"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<FoodItemVersion>(entity =>
        {
            entity.ToTable("FoodItemVersions", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.BasisUnit).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.PreparationBasis).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.EnergyPolicyKey).HasMaxLength(100).IsRequired();
            entity.Property(item => item.EnergyPolicyVersion).HasMaxLength(50).IsRequired();
            entity.Property(item => item.SourceAttribution).HasMaxLength(500).IsRequired();
            entity.Property(item => item.SourceRecordVersion).HasMaxLength(100).IsRequired();
            ConfigureMacroPrecision(entity);
            entity.Property(item => item.BasisQuantity).HasPrecision(18, 6);
            entity.Property(item => item.FibreGrams).HasPrecision(18, 6);
            entity.Property(item => item.PolyolGrams).HasPrecision(18, 6);
            entity.Property(item => item.EthanolGrams).HasPrecision(18, 6);
            entity.PrimitiveCollection(item => item.UnreportedNutrients).HasDefaultValueSql("'{}'::text[]").ElementType().HasConversion<string>();
            entity.Property(item => item.ComputedCalories).HasPrecision(18, 6);
            entity.Property(item => item.ProviderCalories).HasPrecision(18, 6);
            entity.Property(item => item.ReportedCarbohydrateGrams).HasPrecision(18, 6);
            entity.Property(item => item.CalorieTolerance).HasPrecision(9, 3);
            entity.HasIndex(item => new { item.TenantId, item.FoodItemId, item.Revision }).IsUnique();
            entity.HasMany(item => item.Allergens).WithOne().HasForeignKey(item => new { item.TenantId, item.FoodItemVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint("CK_FoodItemVersions_NonNegative", "\"BasisQuantity\" > 0 AND \"ProteinGrams\" >= 0 AND \"CarbohydrateGrams\" >= 0 AND \"FatGrams\" >= 0 AND \"FibreGrams\" >= 0 AND \"PolyolGrams\" >= 0 AND \"EthanolGrams\" >= 0 AND \"ComputedCalories\" >= 0 AND (\"ProviderCalories\" IS NULL OR \"ProviderCalories\" >= 0)"));
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_FoodItemVersions_UnreportedNutrients",
                "\"UnreportedNutrients\" <@ ARRAY['Fibre', 'Polyols', 'Ethanol']::text[] AND (NOT ('Fibre' = ANY(\"UnreportedNutrients\")) OR \"FibreGrams\" = 0) AND (NOT ('Polyols' = ANY(\"UnreportedNutrients\")) OR \"PolyolGrams\" = 0) AND (NOT ('Ethanol' = ANY(\"UnreportedNutrients\")) OR \"EthanolGrams\" = 0)"));
            // A provider's carbohydrate just below zero is kept only beside the 0 g it counts as (NUT-003).
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_FoodItemVersions_ReportedCarbohydrate",
                "\"ReportedCarbohydrateGrams\" IS NULL OR (\"ReportedCarbohydrateGrams\" < 0 AND \"ReportedCarbohydrateGrams\" >= -0.5 AND \"CarbohydrateGrams\" = 0)"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<FoodItemAllergen>(entity =>
        {
            entity.ToTable("FoodItemAllergens", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Code).HasConversion<string>().HasMaxLength(40);
            entity.HasIndex(item => new { item.TenantId, item.FoodItemVersionId, item.Code }).IsUnique();
            ConfigureTenantEntity(entity);
        });

        builder.Entity<CookingFactorRecord>(entity =>
        {
            entity.ToTable("CookingFactors", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Kind).HasMaxLength(32).IsRequired();
            entity.Property(item => item.SourceKey).HasMaxLength(200).IsRequired();
            entity.Property(item => item.SourceVersion).HasMaxLength(100).IsRequired();
            entity.Property(item => item.FromBasis).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.ToBasis).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Factor).HasPrecision(12, 6);
            entity.HasIndex(item => new { item.TenantId, item.Kind, item.SourceKey, item.SourceVersion, item.FromBasis, item.ToBasis }).IsUnique();
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_CookingFactors_Factor",
                "\"Factor\" > 0 AND \"FromBasis\" <> \"ToBasis\" AND (CASE WHEN \"Kind\" = 'Retention' THEN \"Factor\" <= 1 ELSE \"Factor\" <= 5 END)"));
            ConfigureTenantEntity(entity);
        });

        ConfigureRecipes(builder);
        ConfigureCalculationSnapshots(builder);
        ConfigureMealPlans(builder);
        ConfigureAssignedPlansAndLogs(builder);
        ConfigureNutritionSafetyAndAi(builder);
        ConfigureFoodLog(builder);
        ConfigureOwnTargets(builder);
    }

    /// <summary>
    /// A trainee's own numbers (NUT-017, the trainee fix plan's CX39a): each target worked out or chosen, append-only, each
    /// week weighed for one (NUT-018, CX39b), append-only, and the one mutable numbers-off preference. The migration adds the triggers: no target is rewritten or deleted, and both
    /// are only a self-directed trainee's.
    /// </summary>
    private void ConfigureOwnTargets(ModelBuilder builder)
    {
        builder.Entity<OwnNutritionTarget>(entity =>
        {
            entity.ToTable("OwnNutritionTargets", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Kind).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.MethodKey).HasMaxLength(50).IsRequired();
            entity.Property(item => item.MethodVersion).HasMaxLength(20).IsRequired();
            entity.Property(item => item.EffectiveOn).HasColumnType("date");
            entity.Property(item => item.TargetCalories).HasPrecision(18, 6);
            entity.Property(item => item.ShownCalories).HasPrecision(18, 6);
            entity.Property(item => item.ProteinGrams).HasPrecision(18, 6);
            entity.Property(item => item.ProteinMissing).HasConversion<string>().HasMaxLength(30);
            entity.Property(item => item.FloorCalories).HasPrecision(18, 6);
            entity.Property(item => item.FloorKind).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Guard).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Goal).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.PacePercent).HasPrecision(5, 2);
            entity.Property(item => item.ProteinGramsPerKilogram).HasPrecision(4, 2);
            entity.Property(item => item.RestingCalories).HasPrecision(18, 6);
            entity.Property(item => item.Pal).HasPrecision(6, 3);
            entity.Property(item => item.BurnCalories).HasPrecision(18, 6);
            entity.Property(item => item.Bmi).HasPrecision(12, 6);
            entity.Property(item => item.GoalAdjustment).HasPrecision(18, 6);
            entity.Property(item => item.InputsJson).HasColumnName("Inputs").HasColumnType("jsonb").IsRequired();
            entity.Property(item => item.Fingerprint).HasMaxLength(64).IsFixedLength().IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.IdempotencyKey }, DatabaseConstraintNames.OneOwnTargetPerKey).IsUnique();
            // Its index also serves "the newest taking effect on or before a day" for one trainee.
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.Sequence }, DatabaseConstraintNames.OneOwnTargetPerSequence).IsUnique();
            // A number of one's own reaches the target it sits over through this key, so it stays on that trainee.
            entity.HasAlternateKey(item => new { item.TenantId, item.ClientProfileId, item.Id });
            entity.HasOne<ClientProfile>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<OwnNutritionTarget>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId, item.OverTargetId })
                .HasPrincipalKey(item => new { item.TenantId, item.ClientProfileId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_OwnNutritionTargets_Sequence", "\"Sequence\" >= 1");
                table.HasCheckConstraint(
                    "CK_OwnNutritionTargets_Numbers",
                    "\"TargetCalories\" > 0 AND \"TargetCalories\" <= 20000 AND \"ShownCalories\" > 0 AND \"ShownCalories\" <= 20000 " +
                    "AND \"FloorCalories\" > 0 AND \"TargetCalories\" >= \"FloorCalories\" AND \"ShownCalories\" >= \"FloorCalories\" " +
                    "AND (\"ProteinGrams\" IS NULL) <> (\"ProteinMissing\" IS NULL) AND (\"ProteinGrams\" IS NULL OR \"ProteinGrams\" > 0)");
                table.HasCheckConstraint(
                    "CK_OwnNutritionTargets_Kind",
                    "(\"Kind\" = 'WorkedOut' AND \"MethodKey\" = 'SelfServeTarget' AND \"OverTargetId\" IS NULL AND \"Goal\" IS NOT NULL " +
                    "AND \"ProteinGramsPerKilogram\" BETWEEN 1.6 AND 2.2 AND \"RestingCalories\" > 0 AND \"Pal\" BETWEEN 1.4 AND 2.4 " +
                    "AND \"BurnCalories\" > 0 AND \"Bmi\" > 0 AND \"GoalAdjustment\" IS NOT NULL " +
                    "AND (\"PacePercent\" IS NULL) = (\"Goal\" = 'Maintain') AND (\"PacePercent\" IS NULL OR \"PacePercent\" BETWEEN 0.25 AND 1)) " +
                    "OR (\"Kind\" = 'OwnNumber' AND \"MethodKey\" = 'PersonChosenTarget' AND \"OverTargetId\" IS NOT NULL AND \"Guard\" IS NULL " +
                    "AND \"Goal\" IS NULL AND \"PacePercent\" IS NULL AND \"ProteinGramsPerKilogram\" IS NULL AND \"RestingCalories\" IS NULL " +
                    "AND \"Pal\" IS NULL AND \"BurnCalories\" IS NULL AND \"Bmi\" IS NULL AND \"GoalAdjustment\" IS NULL " +
                    "AND \"TargetCalories\" = \"ShownCalories\" AND \"OverTargetId\" <> \"Id\")");
                table.HasCheckConstraint("CK_OwnNutritionTargets_Key", "\"IdempotencyKey\" <> '00000000-0000-0000-0000-000000000000'");
            });
            ConfigureTenantEntity(entity);
        });

        // NUT-018 (CX39b): one week weighed per worked-out target and week, append-only. The migration's trigger keeps it to
        // a worked-out target of a self-directed trainee, from the target's third week.
        builder.Entity<OwnTargetWeeklyCheck>(entity =>
        {
            entity.ToTable("OwnTargetWeeklyChecks", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.WeekStart).HasColumnType("date");
            entity.Property(item => item.Outcome).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Guard).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.BeforeCalories).HasPrecision(18, 6);
            entity.Property(item => item.AfterCalories).HasPrecision(18, 6);
            entity.Property(item => item.ShownCalories).HasPrecision(18, 6);
            entity.Property(item => item.MoveCalories).HasPrecision(18, 6);
            entity.Property(item => item.FloorCalories).HasPrecision(18, 6);
            entity.Property(item => item.MethodKey).HasMaxLength(50).IsRequired();
            entity.Property(item => item.MethodVersion).HasMaxLength(20).IsRequired();
            entity.Property(item => item.FactsJson).HasColumnName("Facts").HasColumnType("jsonb").IsRequired();
            // Its leading columns are the target key's, so it also serves "the latest week of a target on or before a day".
            entity.HasIndex(
                    item => new { item.TenantId, item.ClientProfileId, item.OwnNutritionTargetId, item.WeekStart },
                    DatabaseConstraintNames.OneOwnTargetWeeklyCheckPerWeek)
                .IsUnique();
            // Through the target's (tenant, trainee, id) key, so a check stays on its own target's trainee.
            entity.HasOne<OwnNutritionTarget>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId, item.OwnNutritionTargetId })
                .HasPrincipalKey(item => new { item.TenantId, item.ClientProfileId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_OwnTargetWeeklyChecks_Method", "\"MethodKey\" = 'SelfServeWeeklyMove'");
                table.HasCheckConstraint(
                    "CK_OwnTargetWeeklyChecks_Numbers",
                    "\"FloorCalories\" > 0 AND \"BeforeCalories\" >= \"FloorCalories\" AND \"AfterCalories\" >= \"FloorCalories\" " +
                    "AND \"ShownCalories\" >= \"FloorCalories\" AND \"BeforeCalories\" <= 20000 AND \"AfterCalories\" <= 20000 " +
                    "AND \"ShownCalories\" <= 20000 AND \"AfterCalories\" = \"BeforeCalories\" + \"MoveCalories\"");
                table.HasCheckConstraint(
                    "CK_OwnTargetWeeklyChecks_Outcome",
                    "(\"Outcome\" = 'Moved' AND abs(\"MoveCalories\") BETWEEN 50 AND 150) " +
                    "OR (\"Outcome\" IN ('Held', 'AtFloor', 'PausedWeighIns', 'PausedFood') AND \"MoveCalories\" = 0)");
                table.HasCheckConstraint(
                    "CK_OwnTargetWeeklyChecks_Guard",
                    "(\"Outcome\" IN ('PausedWeighIns', 'PausedFood') AND \"Guard\" IS NULL AND NOT \"StoppedAtFloor\") " +
                    "OR (\"Outcome\" = 'AtFloor' AND COALESCE(\"Guard\", '') IN ('SexFloor', 'RestingFloor') AND NOT \"StoppedAtFloor\") " +
                    "OR (\"Outcome\" IN ('Moved', 'Held') AND (NOT \"StoppedAtFloor\" OR COALESCE(\"Guard\", '') IN ('SexFloor', 'RestingFloor')))");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<OwnNutritionPreference>(entity =>
        {
            entity.ToTable("OwnNutritionPreferences", "nutrition");
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId }, DatabaseConstraintNames.OneOwnNutritionPreferencePerClient).IsUnique();
            entity.HasOne<ClientProfile>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });
    }

    /// <summary>
    /// The calorie log of the house's own trainees (NUT-016, ADR 0045): items, their once-only ends and the writes' keys,
    /// each append-only, each in its workspace. The migration adds the triggers: no row is rewritten or deleted, and an
    /// item is only a self-directed trainee's.
    /// </summary>
    private void ConfigureFoodLog(ModelBuilder builder)
    {
        builder.Entity<FoodLogEntry>(entity =>
        {
            entity.ToTable("FoodLogEntries", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Date).HasColumnType("date");
            entity.Property(item => item.Name).HasMaxLength(FoodLogRule.CopiedNameMaximum).IsRequired();
            entity.Property(item => item.Amount).HasPrecision(12, 6);
            entity.Property(item => item.Unit).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Calories).HasPrecision(18, 6);
            entity.Property(item => item.ProteinGrams).HasPrecision(18, 6);
            entity.Property(item => item.CarbohydrateGrams).HasPrecision(18, 6);
            entity.Property(item => item.FatGrams).HasPrecision(18, 6);
            entity.Ignore(item => item.FromList);
            entity.Ignore(item => item.HasMacros);
            // A correction reaches the item it replaces through this key, so it stays on that item's profile and day. Its
            // index leads with the profile and the day, so it is also the index every day's and week's read uses.
            entity.HasAlternateKey(item => new { item.TenantId, item.ClientProfileId, item.Date, item.Id });
            entity.HasIndex(item => new { item.TenantId, item.CorrectsEntryId }, DatabaseConstraintNames.OneCorrectionPerFoodLogEntry)
                .IsUnique()
                .HasFilter("\"CorrectsEntryId\" IS NOT NULL");
            entity.HasOne<ClientProfile>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<FoodItemVersion>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.FoodItemVersionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<FoodLogEntry>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId, item.Date, item.CorrectsEntryId })
                .HasPrincipalKey(item => new { item.TenantId, item.ClientProfileId, item.Date, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_FoodLogEntries_Name",
                    "char_length(\"Name\") BETWEEN 1 AND 300 AND (\"FoodItemVersionId\" IS NOT NULL OR char_length(\"Name\") <= 200)");
                table.HasCheckConstraint(
                    "CK_FoodLogEntries_Amount",
                    "(\"Amount\" IS NULL) = (\"Unit\" IS NULL) AND (\"Amount\" IS NULL OR (\"Amount\" > 0 AND \"Amount\" <= 100000)) " +
                    "AND (\"FoodItemVersionId\" IS NULL OR \"Amount\" IS NOT NULL)");
                table.HasCheckConstraint("CK_FoodLogEntries_Calories", "\"Calories\" >= 0 AND \"Calories\" <= 20000");
                table.HasCheckConstraint(
                    "CK_FoodLogEntries_Macros",
                    "(\"ProteinGrams\" IS NULL) = (\"CarbohydrateGrams\" IS NULL) AND (\"ProteinGrams\" IS NULL) = (\"FatGrams\" IS NULL) " +
                    "AND (\"ProteinGrams\" IS NULL OR (\"ProteinGrams\" BETWEEN 0 AND 10000 AND \"CarbohydrateGrams\" BETWEEN 0 AND 10000 " +
                    "AND \"FatGrams\" BETWEEN 0 AND 10000)) AND (\"FoodItemVersionId\" IS NULL OR \"ProteinGrams\" IS NOT NULL)");
                table.HasCheckConstraint(
                    "CK_FoodLogEntries_Correction",
                    "\"CorrectsEntryId\" IS NULL OR \"CorrectsEntryId\" <> \"Id\"");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<FoodLogEntryRemoval>(entity =>
        {
            entity.ToTable("FoodLogEntryRemovals", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Reason).HasConversion<string>().HasMaxLength(20);
            entity.HasIndex(item => new { item.TenantId, item.FoodLogEntryId }, DatabaseConstraintNames.OneEndPerFoodLogEntry).IsUnique();
            entity.HasOne<FoodLogEntry>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.FoodLogEntryId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<FoodLogCommand>(entity =>
        {
            entity.ToTable("FoodLogCommands", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Kind).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Fingerprint).HasMaxLength(64).IsFixedLength().IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.IdempotencyKey }, DatabaseConstraintNames.OneFoodLogCommandPerKey).IsUnique();
            entity.HasOne<ClientProfile>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<FoodLogEntry>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.FoodLogEntryId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint("CK_FoodLogCommands_Key", "\"IdempotencyKey\" <> '00000000-0000-0000-0000-000000000000'"));
            ConfigureTenantEntity(entity);
        });
    }

    private void ConfigureRecipes(ModelBuilder builder)
    {
        builder.Entity<Recipe>(entity =>
        {
            entity.ToTable("Recipes", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(300).IsRequired();
            entity.Property(item => item.NormalizedName).HasMaxLength(300).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.NormalizedName });
            entity.HasMany(item => item.Versions).WithOne().HasForeignKey(item => new { item.TenantId, item.RecipeId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<RecipeVersion>(entity =>
        {
            entity.ToTable("RecipeVersions", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Status).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Instructions).HasMaxLength(20_000).IsRequired();
            entity.Property(item => item.Servings).HasPrecision(12, 4);
            ConfigureMacroPrecision(entity);
            entity.Property(item => item.Calories).HasPrecision(18, 6);
            entity.HasIndex(item => new { item.TenantId, item.RecipeId, item.Revision }).IsUnique();
            entity.HasMany(item => item.Ingredients).WithOne().HasForeignKey(item => new { item.TenantId, item.RecipeVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Allergens).WithOne().HasForeignKey(item => new { item.TenantId, item.RecipeVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            // A version's photo is a media asset of this same workspace (MED-014): the key pairs the
            // workspace with the asset, so no version can point at another workspace's upload.
            entity.HasOne<MediaAsset>().WithMany().HasForeignKey(item => new { item.TenantId, item.PhotoMediaAssetId }).HasPrincipalKey(asset => new { asset.TenantId, asset.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint("CK_RecipeVersions_Macros", "\"Servings\" > 0 AND \"Calories\" >= 0 AND \"ProteinGrams\" >= 0 AND \"CarbohydrateGrams\" >= 0 AND \"FatGrams\" >= 0"));
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_RecipeVersions_Minutes",
                $"(\"PrepMinutes\" IS NULL OR \"PrepMinutes\" BETWEEN 0 AND {RecipeVersion.MaximumMinutes}) AND (\"CookMinutes\" IS NULL OR \"CookMinutes\" BETWEEN 0 AND {RecipeVersion.MaximumMinutes})"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<RecipeIngredient>(entity =>
        {
            entity.ToTable("RecipeIngredients", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.FoodName).HasMaxLength(300).IsRequired();
            entity.Property(item => item.Unit).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Basis).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Provenance).HasMaxLength(500).IsRequired();
            entity.Property(item => item.Quantity).HasPrecision(18, 6);
            ConfigureMacroPrecision(entity);
            entity.Property(item => item.Calories).HasPrecision(18, 6);
            entity.HasIndex(item => new { item.TenantId, item.RecipeVersionId, item.Order }).IsUnique();
            entity.HasOne<FoodItemVersion>().WithMany().HasForeignKey(item => new { item.TenantId, item.FoodItemVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<CookingFactorRecord>().WithMany().HasForeignKey(item => new { item.TenantId, item.YieldFactorId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<CookingFactorRecord>().WithMany().HasForeignKey(item => new { item.TenantId, item.RetentionFactorId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint("CK_RecipeIngredients_NonNegative", "\"Quantity\" > 0 AND \"Calories\" >= 0 AND \"ProteinGrams\" >= 0 AND \"CarbohydrateGrams\" >= 0 AND \"FatGrams\" >= 0"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<RecipeVersionAllergen>(entity =>
        {
            entity.ToTable("RecipeVersionAllergens", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Code).HasConversion<string>().HasMaxLength(40);
            entity.HasIndex(item => new { item.TenantId, item.RecipeVersionId, item.Code }).IsUnique();
            ConfigureTenantEntity(entity);
        });

        // A coach's working copy of a recipe (NUT-014, critique B5d): one per person and recipe, plus recipes
        // not saved yet, each belonging to a membership of its workspace. Its photo and the AI suggestion it
        // began from are this workspace's own (composite keys).
        builder.Entity<RecipeDraft>(entity =>
        {
            entity.ToTable("RecipeDrafts", "nutrition", table =>
            {
                table.HasCheckConstraint(
                    "CK_RecipeDrafts_Recipe",
                    "(\"RecipeId\" IS NULL AND \"StartedAtRevision\" = 0) OR (\"RecipeId\" IS NOT NULL AND \"StartedAtRevision\" >= 1)");
                table.HasCheckConstraint("CK_RecipeDrafts_LineCount", $"\"LineCount\" BETWEEN 0 AND {RecipeDraftShape.MaximumLines}");
                // An AI suggestion starts a new recipe only (ADR 0035).
                table.HasCheckConstraint("CK_RecipeDrafts_Suggestion", "\"AiMealDraftOperationId\" IS NULL OR \"RecipeId\" IS NULL");
            });
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(RecipeDraftShape.MaximumNameLength).IsRequired();
            entity.Property(item => item.ContentJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.OwnerUserId, item.RecipeId })
                .IsUnique()
                .HasFilter("\"RecipeId\" IS NOT NULL")
                .HasDatabaseName(DatabaseConstraintNames.OneRecipeDraftPerPersonAndRecipe);
            entity.HasIndex(item => new { item.TenantId, item.OwnerUserId, item.UpdatedAtUtc });
            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(item => item.TenantId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<TenantMembership>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.OwnerUserId })
                .HasPrincipalKey(membership => new { membership.TenantId, membership.UserId })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Recipe>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.RecipeId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<MediaAsset>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.PhotoMediaAssetId })
                .HasPrincipalKey(asset => new { asset.TenantId, asset.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<AiMealDraftOperation>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.AiMealDraftOperationId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });
    }

    private void ConfigureCalculationSnapshots(ModelBuilder builder)
    {
        builder.Entity<NutritionCalculationSnapshot>(entity =>
        {
            entity.ToTable("CalculationSnapshots", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.BmrMethodKey).HasMaxLength(100).IsRequired();
            entity.Property(item => item.BmrMethodVersion).HasMaxLength(50).IsRequired();
            entity.Property(item => item.ActivityModelKey).HasMaxLength(100).IsRequired();
            entity.Property(item => item.ActivityModelVersion).HasMaxLength(50).IsRequired();
            entity.Property(item => item.TdeeMethodKey).HasMaxLength(100).IsRequired();
            entity.Property(item => item.TdeeMethodVersion).HasMaxLength(50).IsRequired();
            entity.Property(item => item.MacroMethodKey).HasMaxLength(100).IsRequired();
            entity.Property(item => item.MacroMethodVersion).HasMaxLength(50).IsRequired();
            entity.Property(item => item.EnergyPolicyKey).HasMaxLength(100).IsRequired();
            entity.Property(item => item.EnergyPolicyVersion).HasMaxLength(50).IsRequired();
            entity.Property(item => item.InputJson).HasColumnType("jsonb").IsRequired();
            ConfigureMacroPrecision(entity);
            entity.Property(item => item.BmrEstimate).HasPrecision(18, 6);
            entity.Property(item => item.ActivityModelPal).HasPrecision(6, 3);
            entity.Property(item => item.TdeeEstimate).HasPrecision(18, 6);
            entity.Property(item => item.CoachGoalAdjustment).HasPrecision(18, 6);
            entity.Property(item => item.CalorieTarget).HasPrecision(18, 6);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.CreatedAtUtc });
            entity.HasOne<ClientProfile>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientProfileId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            // A coach's own macros name the override they came from (INV-2), one set of targets each,
            // and only those targets name one.
            entity.HasOne<MacroOverrideAudit>().WithMany().HasForeignKey(item => new { item.TenantId, item.MacroOverrideAuditId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(item => new { item.TenantId, item.MacroOverrideAuditId }).IsUnique().HasFilter("\"MacroOverrideAuditId\" IS NOT NULL");
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_CalculationSnapshots_Valid", "\"BmrEstimate\" > 0 AND \"ActivityModelPal\" >= 1.4 AND \"ActivityModelPal\" <= 2.4 AND \"TdeeEstimate\" > 0 AND \"CalorieTarget\" > 0 AND \"ProteinGrams\" >= 0 AND \"CarbohydrateGrams\" >= 0 AND \"FatGrams\" >= 0");
                table.HasCheckConstraint("CK_CalculationSnapshots_CoachMacroOverride", $"(\"MacroMethodKey\" = '{CoachMacroOverride.Key}') = (\"MacroOverrideAuditId\" IS NOT NULL)");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<MacroOverrideAudit>(entity =>
        {
            entity.ToTable("MacroOverrideAudits", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Reason).HasMaxLength(1_000).IsRequired();
            ConfigureMacroPrecision(entity);
            entity.HasIndex(item => new { item.TenantId, item.CalculationSnapshotId, item.CreatedAtUtc });
            entity.HasOne<NutritionCalculationSnapshot>().WithMany().HasForeignKey(item => new { item.TenantId, item.CalculationSnapshotId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint("CK_MacroOverrideAudits_NonNegative", "\"ProteinGrams\" >= 0 AND \"CarbohydrateGrams\" >= 0 AND \"FatGrams\" >= 0"));
            ConfigureTenantEntity(entity);
        });
    }

    private void ConfigureMealPlans(ModelBuilder builder)
    {
        builder.Entity<MealPlanTemplate>(entity =>
        {
            entity.ToTable("MealPlanTemplates", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(300).IsRequired();
            entity.Property(item => item.NormalizedName).HasMaxLength(300).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.NormalizedName });
            entity.HasMany(item => item.Versions).WithOne().HasForeignKey(item => new { item.TenantId, item.MealPlanTemplateId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<MealPlanTemplateVersion>(entity =>
        {
            entity.ToTable("MealPlanTemplateVersions", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Status).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.TargetCalories).HasPrecision(18, 6);
            entity.Property(item => item.TargetProteinGrams).HasPrecision(18, 6);
            entity.Property(item => item.TargetCarbohydrateGrams).HasPrecision(18, 6);
            entity.Property(item => item.TargetFatGrams).HasPrecision(18, 6);
            // Filled in (critique B5c2): the share the fat was worked out at and the split that did it.
            entity.Property(item => item.TargetFatPercentage).HasPrecision(7, 4);
            entity.Property(item => item.TargetMacroMethodKey).HasMaxLength(100);
            entity.Property(item => item.TargetMacroMethodVersion).HasMaxLength(50);
            // The notes for the client (NUT-019): plain text, null when there are none.
            entity.Property(item => item.Notes).HasMaxLength(MealPlanTemplateVersion.MaximumNotesLength);
            entity.HasIndex(item => new { item.TenantId, item.MealPlanTemplateId, item.Revision }).IsUnique();
            entity.HasMany(item => item.Slots).WithOne().HasForeignKey(item => new { item.TenantId, item.MealPlanTemplateVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_MealPlanTemplateVersions_Valid", "\"DayCount\" >= 1 AND \"DayCount\" <= 365 AND \"TargetCalories\" > 0 AND \"TargetProteinGrams\" >= 0 AND \"TargetCarbohydrateGrams\" >= 0 AND \"TargetFatGrams\" >= 0");
                // A share names the split that used it, or neither is there: the coach typed the grams.
                table.HasCheckConstraint(
                    "CK_MealPlanTemplateVersions_TargetSplit",
                    "(\"TargetFatPercentage\" IS NULL AND \"TargetMacroMethodKey\" IS NULL AND \"TargetMacroMethodVersion\" IS NULL) OR (\"TargetFatPercentage\" IS NOT NULL AND \"TargetFatPercentage\" >= 0 AND \"TargetFatPercentage\" <= 100 AND \"TargetMacroMethodKey\" IS NOT NULL AND \"TargetMacroMethodVersion\" IS NOT NULL)");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<MealPlanSlot>(entity =>
        {
            entity.ToTable("MealPlanSlots", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(200).IsRequired();
            entity.Property(item => item.AverageCalories).HasPrecision(18, 6);
            entity.Property(item => item.AverageProteinGrams).HasPrecision(18, 6);
            entity.Property(item => item.AverageCarbohydrateGrams).HasPrecision(18, 6);
            entity.Property(item => item.AverageFatGrams).HasPrecision(18, 6);
            entity.HasIndex(item => new { item.TenantId, item.MealPlanTemplateVersionId, item.DayOffset, item.Order }).IsUnique();
            entity.HasMany(item => item.Choices).WithOne().HasForeignKey(item => new { item.TenantId, item.MealPlanSlotId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<MealPlanChoice>(entity =>
        {
            entity.ToTable("MealPlanChoices", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.RecipeName).HasMaxLength(300).IsRequired();
            entity.Property(item => item.Servings).HasPrecision(12, 4);
            ConfigureMacroPrecision(entity);
            entity.Property(item => item.Calories).HasPrecision(18, 6);
            // A meal's options in the coach's order (NUT-005), one option to a place.
            entity.HasIndex(item => new { item.TenantId, item.MealPlanSlotId, item.Order }).IsUnique()
                .HasDatabaseName("IX_MealPlanChoices_OnePerPlace");
            entity.HasOne<RecipeVersion>().WithMany().HasForeignKey(item => new { item.TenantId, item.RecipeVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_MealPlanChoices_NonNegative", "\"Servings\" > 0 AND \"Calories\" >= 0 AND \"ProteinGrams\" >= 0 AND \"CarbohydrateGrams\" >= 0 AND \"FatGrams\" >= 0");
                table.HasCheckConstraint("CK_MealPlanChoices_Order", "\"Order\" >= 0");
            });
            ConfigureTenantEntity(entity);
        });

        // A coach's working copy of a meal plan (NUT-013): one per person and plan, plus plans not
        // published yet, each belonging to a membership of its workspace.
        builder.Entity<MealPlanDraft>(entity =>
        {
            entity.ToTable("MealPlanDrafts", "nutrition", table =>
            {
                table.HasCheckConstraint(
                    "CK_MealPlanDrafts_Plan",
                    "(\"MealPlanTemplateId\" IS NULL AND \"SourceVersionId\" IS NULL AND \"StartedAtRevision\" = 0) OR " +
                    "(\"MealPlanTemplateId\" IS NOT NULL AND \"SourceVersionId\" IS NOT NULL AND \"StartedAtRevision\" >= 1)");
                table.HasCheckConstraint("CK_MealPlanDrafts_DayCount", "\"DayCount\" BETWEEN 1 AND 365");
            });
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(300).IsRequired();
            entity.Property(item => item.ContentJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.OwnerUserId, item.MealPlanTemplateId })
                .IsUnique()
                .HasFilter("\"MealPlanTemplateId\" IS NOT NULL")
                .HasDatabaseName(DatabaseConstraintNames.OneMealPlanDraftPerPersonAndPlan);
            entity.HasIndex(item => new { item.TenantId, item.OwnerUserId, item.UpdatedAtUtc });
            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(item => item.TenantId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<TenantMembership>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.OwnerUserId })
                .HasPrincipalKey(membership => new { membership.TenantId, membership.UserId })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<MealPlanTemplate>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MealPlanTemplateId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<MealPlanTemplateVersion>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.SourceVersionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        // The house's meal plans for its trainees (NUT-020, MP4a): a mutable setting with a row version, one a plan, kept
        // in the house alone by the migration's trigger.
        builder.Entity<HouseMealPlanListing>(entity =>
        {
            entity.ToTable("HouseMealPlanListings", "nutrition", table =>
            {
                table.HasCheckConstraint(
                    "CK_HouseMealPlanListings_Suits",
                    $"length(btrim(\"Suits\")) > 0 AND length(\"Suits\") <= {HouseMealPlanRules.SuitsMaximumLength}");
                table.HasCheckConstraint(
                    "CK_HouseMealPlanListings_ShelfOrder",
                    $"\"ShelfOrder\" IS NULL OR \"ShelfOrder\" BETWEEN 1 AND {HouseMealPlanRules.MaximumShelfOrder}");
            });
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Suits).HasMaxLength(HouseMealPlanRules.SuitsMaximumLength).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.MealPlanTemplateId }, DatabaseConstraintNames.OneHouseMealPlanListing)
                .IsUnique();
            entity.HasOne<MealPlanTemplate>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MealPlanTemplateId })
                .HasPrincipalKey(template => new { template.TenantId, template.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });
    }

    private void ConfigureAssignedPlansAndLogs(ModelBuilder builder)
    {
        builder.Entity<ClientNutritionPlan>(entity =>
        {
            entity.ToTable("ClientNutritionPlans", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.StartDate).HasColumnType("date");
            entity.Property(item => item.EndDateExclusive).HasColumnType("date");
            entity.Property(item => item.Status).HasConversion<string>().HasMaxLength(20);
            // The client's copy of the version's notes (NUT-019): plain text, null when there are none.
            entity.Property(item => item.Notes).HasMaxLength(MealPlanTemplateVersion.MaximumNotesLength);
            // A picked plan's own daily target (NUT-021), as the version kept it; null on a coach's plan.
            entity.Property(item => item.TargetCalories).HasPrecision(18, 6);
            entity.Property(item => item.TargetProteinGrams).HasPrecision(18, 6);
            entity.Property(item => item.TargetCarbohydrateGrams).HasPrecision(18, 6);
            entity.Property(item => item.TargetFatGrams).HasPrecision(18, 6);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.StartDate, item.EndDateExclusive });
            entity.HasOne<ClientProfile>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientProfileId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientEnrollment>().WithMany().HasForeignKey(item => new { item.TenantId, item.EnrollmentId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<MealPlanTemplateVersion>().WithMany().HasForeignKey(item => new { item.TenantId, item.SourceMealPlanTemplateVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<NutritionCalculationSnapshot>().WithMany().HasForeignKey(item => new { item.TenantId, item.NutritionCalculationSnapshotId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Days).WithOne().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Recipes).WithOne().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_ClientNutritionPlans_Period", "\"EndDateExclusive\" > \"StartDate\"");
                // Only an active plan may reserve its date range; cancelling must release it.
                table.HasCheckConstraint("CK_ClientNutritionPlans_BlocksOverlap", "(\"Status\" = 'Active') = \"BlocksOverlap\"");
                // The day's targets come from a coach's calculation or the plan's own four (NUT-021): never both, never
                // neither. Each own target is written IS NOT NULL first, since a check passes on NULL.
                table.HasCheckConstraint(
                    DatabaseConstraintNames.ClientNutritionPlanTargets,
                    "(\"NutritionCalculationSnapshotId\" IS NOT NULL AND \"TargetCalories\" IS NULL AND \"TargetProteinGrams\" IS NULL " +
                    "AND \"TargetCarbohydrateGrams\" IS NULL AND \"TargetFatGrams\" IS NULL) OR (\"NutritionCalculationSnapshotId\" IS NULL " +
                    "AND \"TargetCalories\" IS NOT NULL AND \"TargetCalories\" > 0 AND \"TargetProteinGrams\" IS NOT NULL AND \"TargetProteinGrams\" > 0 " +
                    "AND \"TargetCarbohydrateGrams\" IS NOT NULL AND \"TargetCarbohydrateGrams\" > 0 AND \"TargetFatGrams\" IS NOT NULL AND \"TargetFatGrams\" > 0)");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<NutritionPlanLifecycleEvent>(entity =>
        {
            entity.ToTable("PlanLifecycleEvents", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.EventType).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.FromStatus).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.ToStatus).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Reason).HasMaxLength(500).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.ClientNutritionPlanId, item.OccurredAtUtc });
            entity.HasOne<ClientNutritionPlan>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ClientNutritionPlanDay>(entity =>
        {
            entity.ToTable("ClientNutritionPlanDays", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Date).HasColumnType("date");
            entity.HasIndex(item => new { item.TenantId, item.ClientNutritionPlanId, item.Date }).IsUnique();
            entity.HasMany(item => item.Slots).WithOne().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanDayId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ClientNutritionPlanSlot>(entity =>
        {
            entity.ToTable("ClientNutritionPlanSlots", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(200).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.ClientNutritionPlanDayId, item.Order }).IsUnique();
            entity.HasMany(item => item.Choices).WithOne().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanSlotId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ClientNutritionPlanChoice>(entity =>
        {
            entity.ToTable("ClientNutritionPlanChoices", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.RecipeName).HasMaxLength(300).IsRequired();
            entity.Property(item => item.Servings).HasPrecision(12, 4);
            ConfigureMacroPrecision(entity);
            entity.Property(item => item.Calories).HasPrecision(18, 6);
            entity.HasIndex(item => new { item.TenantId, item.ClientNutritionPlanSlotId, item.Order }).IsUnique()
                .HasDatabaseName("IX_ClientNutritionPlanChoices_OnePerPlace");
            entity.HasOne<RecipeVersion>().WithMany().HasForeignKey(item => new { item.TenantId, item.SourceRecipeVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_ClientNutritionPlanChoices_NonNegative", "\"Servings\" > 0 AND \"Calories\" >= 0 AND \"ProteinGrams\" >= 0 AND \"CarbohydrateGrams\" >= 0 AND \"FatGrams\" >= 0");
                table.HasCheckConstraint("CK_ClientNutritionPlanChoices_Order", "\"Order\" >= 0");
            });
            ConfigureTenantEntity(entity);
        });

        // The client's copy of each recipe a plan names (NUT-006, R4.4d), one per recipe version.
        builder.Entity<ClientNutritionPlanRecipe>(entity =>
        {
            entity.ToTable("ClientNutritionPlanRecipes", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(300).IsRequired();
            entity.Property(item => item.Instructions).HasMaxLength(20_000).IsRequired();
            entity.Property(item => item.Servings).HasPrecision(12, 4);
            entity.HasIndex(item => new { item.TenantId, item.ClientNutritionPlanId, item.SourceRecipeVersionId }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.PhotoMediaAssetId });
            entity.HasOne<RecipeVersion>().WithMany().HasForeignKey(item => new { item.TenantId, item.SourceRecipeVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<MediaAsset>().WithMany().HasForeignKey(item => new { item.TenantId, item.PhotoMediaAssetId }).HasPrincipalKey(asset => new { asset.TenantId, asset.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Ingredients).WithOne().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanRecipeId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ClientNutritionPlanRecipes_Values",
                $"\"Servings\" > 0 AND (\"PrepMinutes\" IS NULL OR \"PrepMinutes\" BETWEEN 0 AND {RecipeVersion.MaximumMinutes}) AND (\"CookMinutes\" IS NULL OR \"CookMinutes\" BETWEEN 0 AND {RecipeVersion.MaximumMinutes})"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ClientNutritionPlanRecipeIngredient>(entity =>
        {
            entity.ToTable("ClientNutritionPlanRecipeIngredients", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.FoodName).HasMaxLength(300).IsRequired();
            entity.Property(item => item.Unit).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Basis).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Quantity).HasPrecision(18, 6);
            entity.HasIndex(item => new { item.TenantId, item.ClientNutritionPlanRecipeId, item.Order }).IsUnique();
            entity.ToTable(table => table.HasCheckConstraint("CK_ClientNutritionPlanRecipeIngredients_Quantity", "\"Quantity\" > 0"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<DailyNutritionLog>(entity =>
        {
            entity.ToTable("DailyNutritionLogs", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Date).HasColumnType("date");
            entity.Property(item => item.Status).HasConversion<string>().HasMaxLength(20);
            entity.Ignore(item => item.SelectedCalories);
            entity.Ignore(item => item.SelectedProteinGrams);
            entity.Ignore(item => item.SelectedCarbohydrateGrams);
            entity.Ignore(item => item.SelectedFatGrams);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.Date }).IsUnique();
            entity.HasOne<ClientProfile>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientProfileId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientNutritionPlan>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientNutritionPlanDay>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanDayId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Entries).WithOne().HasForeignKey(item => new { item.TenantId, item.DailyNutritionLogId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.CustomFoods).WithOne().HasForeignKey(item => new { item.TenantId, item.DailyNutritionLogId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.CustomFoodReversals).WithOne().HasForeignKey(item => new { item.TenantId, item.DailyNutritionLogId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<DailyNutritionCustomFood>(entity =>
        {
            entity.ToTable("DailyNutritionCustomFoods", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(200).IsRequired();
            entity.Property(item => item.Amount).HasPrecision(12, 4);
            entity.Property(item => item.Unit).HasConversion<string>().HasMaxLength(20);
            ConfigureMacroPrecision(entity);
            entity.Property(item => item.Calories).HasPrecision(18, 6);
            entity.HasIndex(item => new { item.TenantId, item.DailyNutritionLogId, item.CreatedAtUtc });
            entity.HasAlternateKey(item => new { item.TenantId, item.DailyNutritionLogId, item.Id });
            entity.ToTable(table => table.HasCheckConstraint("CK_DailyNutritionCustomFoods_Values", "\"Amount\" > 0 AND \"Calories\" >= 0 AND \"ProteinGrams\" >= 0 AND \"CarbohydrateGrams\" >= 0 AND \"FatGrams\" >= 0"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<DailyNutritionCustomFoodReversal>(entity =>
        {
            entity.ToTable("DailyNutritionCustomFoodReversals", "nutrition");
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.CustomFoodId }).IsUnique();
            entity.HasOne<DailyNutritionCustomFood>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.DailyNutritionLogId, item.CustomFoodId })
                .HasPrincipalKey(item => new { item.TenantId, item.DailyNutritionLogId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<DailyNutritionLogEntry>(entity =>
        {
            entity.ToTable("DailyNutritionLogEntries", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.RecipeName).HasMaxLength(300).IsRequired();
            entity.Property(item => item.Servings).HasPrecision(12, 4);
            ConfigureMacroPrecision(entity);
            entity.Property(item => item.Calories).HasPrecision(18, 6);
            entity.HasIndex(item => new { item.TenantId, item.DailyNutritionLogId, item.ClientNutritionPlanSlotId }).IsUnique();
            entity.HasOne<ClientNutritionPlanSlot>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanSlotId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientNutritionPlanChoice>().WithMany().HasForeignKey(item => new { item.TenantId, item.SelectedClientNutritionPlanChoiceId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint("CK_DailyNutritionLogEntries_NonNegative", "\"Servings\" > 0 AND \"Calories\" >= 0 AND \"ProteinGrams\" >= 0 AND \"CarbohydrateGrams\" >= 0 AND \"FatGrams\" >= 0"));
            ConfigureTenantEntity(entity);
        });
    }

    private void ConfigureNutritionSafetyAndAi(ModelBuilder builder)
    {
        builder.Entity<ClientDeclaredAllergen>(entity =>
        {
            entity.ToTable("ClientDeclaredAllergens", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Code).HasConversion<string>().HasMaxLength(40);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.Code }).IsUnique().HasFilter("\"IsActive\"");
            entity.HasOne<ClientProfile>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientProfileId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<AllergenConflictRecord>(entity =>
        {
            entity.ToTable("AllergenConflictRecords", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.ConflictCodes).HasMaxLength(500).IsRequired();
            entity.Property(item => item.WarningLanguage).HasMaxLength(1_000).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.CreatedAtUtc });
            entity.HasOne<ClientProfile>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientProfileId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<RecipeVersion>().WithMany().HasForeignKey(item => new { item.TenantId, item.RecipeVersionId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientNutritionPlan>().WithMany().HasForeignKey(item => new { item.TenantId, item.ClientNutritionPlanId }).HasPrincipalKey(item => new { item.TenantId, item.Id }).OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<AiMealDraftOperation>(entity =>
        {
            entity.ToTable("AiMealDraftOperations", "nutrition");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Status).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.PromptVersion).HasMaxLength(100).IsRequired();
            entity.Property(item => item.SchemaVersion).HasMaxLength(100).IsRequired();
            entity.Property(item => item.ProviderKey).HasMaxLength(100).IsRequired();
            entity.Property(item => item.Model).HasMaxLength(100);
            entity.Property(item => item.ModelVersion).HasMaxLength(100);
            entity.Property(item => item.ValidatedDraftJson).HasColumnType("jsonb");
            entity.Property(item => item.UncertainFieldsJson).HasColumnType("jsonb");
            entity.Property(item => item.FailureCode).HasMaxLength(100);
            entity.Property(item => item.CostAmount).HasPrecision(12, 4);
            entity.Property(item => item.CostCurrency).HasMaxLength(3).IsFixedLength().IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.CreatedAtUtc });
            entity.ToTable(table => table.HasCheckConstraint("CK_AiMealDraftOperations_Cost", "\"CostAmount\" >= 0"));
            ConfigureTenantEntity(entity);
        });
    }

    private static void ConfigureMacroPrecision<TEntity>(Microsoft.EntityFrameworkCore.Metadata.Builders.EntityTypeBuilder<TEntity> entity)
        where TEntity : class
    {
        foreach (var propertyName in new[] { "ProteinGrams", "CarbohydrateGrams", "FatGrams" })
        {
            if (typeof(TEntity).GetProperty(propertyName) is not null)
            {
                entity.Property<decimal>(propertyName).HasPrecision(18, 6);
            }
        }
    }
}
