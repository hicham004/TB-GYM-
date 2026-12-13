using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Media;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Persistence;

public sealed partial class GymDbContext
{
    private void ConfigureTraining(ModelBuilder builder)
    {
        ConfigureProgramTemplates(builder);
        ConfigureMesocycles(builder);
        ConfigureWorkoutExecution(builder);
        ConfigureWorkoutRoutines(builder);
    }

    private void ConfigureProgramTemplates(ModelBuilder builder)
    {
        builder.Entity<ProgramTemplate>(entity =>
        {
            entity.ToTable("ProgramTemplates", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(160).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.IsArchived, item.Name });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ProgramTemplateVersion>(entity =>
        {
            entity.ToTable("ProgramTemplateVersions", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.NameSnapshot).HasMaxLength(160).IsRequired();
            entity.Property(item => item.DescriptionSnapshot).HasMaxLength(4_000);
            entity.HasIndex(item => new { item.TenantId, item.TemplateId, item.VersionNumber }).IsUnique();
            entity.HasOne<ProgramTemplate>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.TemplateId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Weeks)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.TemplateVersionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ProgramTemplateVersions_Number",
                "\"VersionNumber\" >= 1"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ProgramTemplateWeek>(entity =>
        {
            entity.ToTable("ProgramTemplateWeeks", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Label).HasMaxLength(120);
            entity.HasIndex(item => new { item.TenantId, item.TemplateVersionId, item.WeekNumber }).IsUnique();
            entity.HasMany(item => item.Sessions)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.TemplateWeekId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ProgramTemplateWeeks_Number",
                "\"WeekNumber\" >= 1 AND \"WeekNumber\" <= 52"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ProgramTemplateSession>(entity =>
        {
            entity.ToTable("ProgramTemplateSessions", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(160).IsRequired();
            entity.Property(item => item.CoachNotes).HasMaxLength(4_000);
            entity.HasIndex(item => new { item.TenantId, item.TemplateWeekId, item.Position }).IsUnique();
            entity.HasMany(item => item.Exercises)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.TemplateSessionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_ProgramTemplateSessions_Position", "\"Position\" >= 0");
                table.HasCheckConstraint("CK_ProgramTemplateSessions_DayOffset", "\"DayOffset\" >= 0 AND \"DayOffset\" <= 6");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ProgramTemplateExercise>(entity =>
        {
            entity.ToTable("ProgramTemplateExercises", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.ExerciseNameSnapshot).HasMaxLength(160).IsRequired();
            entity.Property(item => item.ModificationPolicy).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.CoachNotes).HasMaxLength(2_000);
            entity.HasIndex(item => new { item.TenantId, item.TemplateSessionId, item.Position }).IsUnique();
            entity.HasOne<Exercise>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Sets)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.TemplateExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(item => item.Alternatives)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.TemplateExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ProgramTemplateExercises_MainLiftPolicy",
                "NOT \"IsMainLift\" OR \"ModificationPolicy\" = 'Locked'"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ProgramTemplateExerciseAlternative>(entity =>
        {
            entity.ToTable("ProgramTemplateExerciseAlternatives", "training");
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.TemplateExerciseId, item.ExerciseId }).IsUnique();
            entity.HasOne<Exercise>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ProgramTemplateSet>(entity =>
        {
            entity.ToTable("ProgramTemplateSets", "training");
            entity.HasKey(item => item.Id);
            ConfigureTemplateSetProperties(entity);
            entity.HasIndex(item => new { item.TenantId, item.TemplateExerciseId, item.Position }).IsUnique();
            ConfigureTenantEntity(entity);
        });

        builder.Entity<SavedSessionTemplate>(entity =>
        {
            entity.ToTable("SavedSessionTemplates", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(160).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.IsArchived, item.Name });
            entity.HasIndex(item => new { item.TenantId, item.SourceTemplateVersionId, item.SourceTemplateSessionId });
            entity.HasOne<ProgramTemplateVersion>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.SourceTemplateVersionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgramTemplateSession>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.SourceTemplateSessionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        // A coach's working copy of a program (TRN-024): one per person and program, plus programs
        // not published yet, each belonging to a membership of its workspace.
        builder.Entity<ProgramDraft>(entity =>
        {
            entity.ToTable("ProgramDrafts", "training", table =>
            {
                table.HasCheckConstraint(
                    "CK_ProgramDrafts_Program",
                    "(\"TemplateId\" IS NULL AND \"SourceVersionId\" IS NULL AND \"StartedAtVersionNumber\" = 0) OR " +
                    "(\"TemplateId\" IS NOT NULL AND \"SourceVersionId\" IS NOT NULL AND \"StartedAtVersionNumber\" >= 1)");
                table.HasCheckConstraint("CK_ProgramDrafts_WeekCount", "\"WeekCount\" BETWEEN 1 AND 52");
            });
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(160).IsRequired();
            entity.Property(item => item.ContentJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.OwnerUserId, item.TemplateId })
                .IsUnique()
                .HasFilter("\"TemplateId\" IS NOT NULL")
                .HasDatabaseName(DatabaseConstraintNames.OneProgramDraftPerPersonAndProgram);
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
            entity.HasOne<ProgramTemplate>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.TemplateId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgramTemplateVersion>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.SourceVersionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });
    }

    private void ConfigureMesocycles(ModelBuilder builder)
    {
        builder.Entity<ClientProgramVisibility>(entity =>
        {
            entity.ToTable("ClientProgramVisibilities", "training");
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId }).IsUnique();
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<TrainingMesocycle>(entity =>
        {
            entity.ToTable("Mesocycles", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(160).IsRequired();
            entity.Property(item => item.StartDate).HasColumnType("date");
            entity.Property(item => item.EndDateExclusive).HasColumnType("date");
            entity.Property(item => item.TimeZoneId).HasMaxLength(100).IsRequired();
            entity.Property(item => item.Kind).HasConversion<string>().HasMaxLength(24);
            entity.Property(item => item.Status).HasConversion<string>().HasMaxLength(24);
            entity.Property(item => item.LoadUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.LoadIncrement).HasPrecision(8, 3);
            entity.Property(item => item.LoadRoundingMode).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.MutationSequence);
            entity.HasIndex(item => new { item.TenantId, item.AssignmentCommandId }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.StartDate, item.EndDateExclusive });
            entity.HasIndex(item => new { item.TenantId, item.EnrollmentId });
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientEnrollment>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.EnrollmentId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgramTemplate>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.SourceTemplateId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgramTemplateVersion>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.SourceTemplateVersionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Weeks)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.MesocycleId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_Mesocycles_Period", "\"EndDateExclusive\" > \"StartDate\"");
                table.HasCheckConstraint("CK_Mesocycles_LoadIncrement", "\"LoadIncrement\" > 0 AND \"LoadIncrement\" <= 50");
                table.HasCheckConstraint("CK_Mesocycles_Phase3Kind", "\"Kind\" = 'Primary'");
                table.HasCheckConstraint(
                    "CK_Mesocycles_StoredStatus",
                    "\"Status\" IN ('Planned', 'Completed', 'Cancelled')");
                table.HasCheckConstraint("CK_Mesocycles_MutationSequence", "\"MutationSequence\" >= 0");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<MesocycleLifecycleEvent>(entity =>
        {
            entity.ToTable("MesocycleLifecycleEvents", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.EventType).HasConversion<string>().HasMaxLength(24);
            entity.Property(item => item.FromStatus).HasConversion<string>().HasMaxLength(24);
            entity.Property(item => item.ToStatus).HasConversion<string>().HasMaxLength(24);
            entity.Property(item => item.Reason).HasMaxLength(500).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.MesocycleId, item.OccurredAtUtc });
            entity.HasOne<TrainingMesocycle>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MesocycleId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<MesocycleWeek>(entity =>
        {
            entity.ToTable("MesocycleWeeks", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.StartsOn).HasColumnType("date");
            entity.Property(item => item.Label).HasMaxLength(120);
            entity.HasIndex(item => new { item.TenantId, item.MesocycleId, item.WeekNumber }).IsUnique();
            entity.HasMany(item => item.Sessions)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.MesocycleWeekId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_MesocycleWeeks_Number",
                "\"WeekNumber\" >= 1 AND \"WeekNumber\" <= 52"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<TrainingSession>(entity =>
        {
            entity.ToTable("Sessions", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.ScheduledDate).HasColumnType("date");
            entity.Property(item => item.Name).HasMaxLength(160).IsRequired();
            entity.Property(item => item.CoachNotes).HasMaxLength(4_000);
            entity.HasIndex(item => new { item.TenantId, item.MesocycleWeekId, item.Position }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.ScheduledDate });
            entity.HasMany(item => item.Exercises)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.TrainingSessionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_TrainingSessions_Position", "\"Position\" >= 0");
                table.HasCheckConstraint("CK_TrainingSessions_DayOffset", "\"DayOffset\" >= 0 AND \"DayOffset\" <= 6");
                table.HasCheckConstraint(
                    "CK_TrainingSessions_ExecutionState",
                    "NOT \"IsCompleted\" OR \"HasStarted\"");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ExercisePrescription>(entity =>
        {
            entity.ToTable("ExercisePrescriptions", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.ExerciseNameSnapshot).HasMaxLength(160).IsRequired();
            entity.Property(item => item.ModificationPolicy).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.CoachNotes).HasMaxLength(2_000);
            entity.HasIndex(item => new { item.TenantId, item.TrainingSessionId, item.Position }).IsUnique();
            entity.HasOne<Exercise>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Sets)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.ExercisePrescriptionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(item => item.Alternatives)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.ExercisePrescriptionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(item => item.Media)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.ExercisePrescriptionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ExercisePrescriptions_MainLiftPolicy",
                "NOT \"IsMainLift\" OR \"ModificationPolicy\" = 'Locked'"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ExercisePrescriptionMediaSnapshot>(entity =>
        {
            entity.ToTable("ExercisePrescriptionMediaSnapshots", "training");
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.ExercisePrescriptionId, item.DisplayOrder }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.MediaAssetId });
            entity.HasOne<MediaAsset>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MediaAssetId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ExercisePrescriptionMediaSnapshots_DisplayOrder",
                "\"DisplayOrder\" >= 0"));
            ConfigureTenantEntity(entity);
        });

        // How to do each of a program's exercises (TRN-012, the trainee fix plan's T7): one append-only copy per program
        // and exercise, the first one winning; null text when the library had none then.
        builder.Entity<ProgramExerciseInstruction>(entity =>
        {
            entity.ToTable("ProgramExerciseInstructions", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Text).HasMaxLength(ProgramExerciseInstruction.MaximumTextLength);
            entity.HasIndex(item => new { item.TenantId, item.MesocycleId, item.ExerciseId }).IsUnique();
            entity.HasOne<TrainingMesocycle>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MesocycleId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Exercise>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ProgramExerciseInstructions_Text",
                "\"Text\" IS NULL OR length(btrim(\"Text\")) > 0"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ExercisePrescriptionAlternative>(entity =>
        {
            entity.ToTable("ExercisePrescriptionAlternatives", "training");
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.ExercisePrescriptionId, item.ExerciseId }).IsUnique();
            entity.HasOne<Exercise>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<SetPrescription>(entity =>
        {
            entity.ToTable("SetPrescriptions", "training");
            entity.HasKey(item => item.Id);
            ConfigureSetProperties(entity);
            entity.Property(item => item.UnroundedRecommendedLoad).HasPrecision(8, 3);
            entity.Property(item => item.PrescribedLoad).HasPrecision(8, 3);
            entity.Property(item => item.CalculationStrategyKey).HasMaxLength(80);
            entity.Property(item => item.CalculationStrategyVersion).HasMaxLength(40);
            entity.Property(item => item.CalculationExplanation).HasMaxLength(1_000);
            entity.HasIndex(item => new { item.TenantId, item.ExercisePrescriptionId, item.Position }).IsUnique();
            entity.HasOne<MesocycleWorkingMaxSnapshot>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.WorkingMaxSnapshotId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });
    }

    private void ConfigureWorkoutExecution(ModelBuilder builder)
    {
        builder.Entity<WorkoutExecution>(entity =>
        {
            entity.ToTable("WorkoutExecutions", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.ScheduledDateSnapshot).HasColumnType("date");
            // The day the workout was done (`WorkoutDay` v1, TRN-035), set at its start and kept by the history trigger.
            entity.Property(item => item.StartedOn).HasColumnType("date");
            entity.Property(item => item.SessionNameSnapshot).HasMaxLength(160).IsRequired();
            entity.Property(item => item.SessionCoachNotesSnapshot).HasMaxLength(4_000);
            // The name of a workout of one's own (TRN-036): its routine's, or the one given at its finish. Its routine is
            // a plain id with no foreign key, since a routine is deleted outright and the workout stays.
            entity.Property(item => item.OwnName).HasMaxLength(WorkoutRoutineRule.MaximumNameLength);
            entity.Property(item => item.Status).HasConversion<string>().HasMaxLength(24);
            entity.Property(item => item.MutationSequence);
            entity.HasIndex(item => new { item.TenantId, item.TrainingSessionId }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.ScheduledDateSnapshot });
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.StartedOn });
            // One unfinished workout of one's own at a time (TRN-033), so two starts at once leave one.
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId }, "UX_WorkoutExecutions_OneOwnInProgress")
                .IsUnique()
                .HasFilter("\"TrainingSessionId\" IS NULL AND \"Status\" = 'InProgress'");
            // A coach's workout (TRN-038, CX11a2): a session of a follow is done once while it runs or is finished, so a
            // discarded or removed one frees it; a try is once a program, every status counted (the coachless plan's R15).
            entity.HasIndex(
                    item => new { item.TenantId, item.StarterFollowId, item.SourceTemplateSessionId },
                    DatabaseConstraintNames.OneStarterSessionWorkout)
                .IsUnique()
                .HasFilter("\"StarterFollowId\" IS NOT NULL AND \"Status\" IN ('InProgress', 'Completed')");
            entity.HasIndex(
                    item => new { item.TenantId, item.ClientProfileId, item.SourceTemplateId },
                    DatabaseConstraintNames.OneTryPerProgram)
                .IsUnique()
                .HasFilter("\"SourceTemplateSessionId\" IS NOT NULL AND \"StarterFollowId\" IS NULL");
            entity.HasIndex(item => new { item.TenantId, item.SourceTemplateSessionId });
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<TrainingMesocycle>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MesocycleId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<TrainingSession>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.TrainingSessionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            // The house session a coach's workout came from, its program and its follow (TRN-038, CX11a2).
            entity.HasOne<ProgramTemplateSession>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.SourceTemplateSessionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgramTemplate>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.SourceTemplateId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<StarterFollow>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.StarterFollowId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Exercises)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.WorkoutExecutionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_WorkoutExecutions_CompletedState",
                    "\"Status\" <> 'Completed' OR \"CompletedAtUtc\" IS NOT NULL");
                table.HasCheckConstraint("CK_WorkoutExecutions_MutationSequence", "\"MutationSequence\" >= 0");
                // A program's workout names its program and session; a workout of one's own (TRN-033) names neither,
                // and carries no coach's notes or prescription version, since nothing in it was prescribed.
                table.HasCheckConstraint(
                    "CK_WorkoutExecutions_ProgramOrOwn",
                    "(\"MesocycleId\" IS NOT NULL AND \"TrainingSessionId\" IS NOT NULL) OR (\"MesocycleId\" IS NULL AND \"TrainingSessionId\" IS NULL AND \"SessionCoachNotesSnapshot\" IS NULL AND \"PrescriptionVersionSnapshot\" = 0)");
                // A workout of one's own has no planned day: its day is the house's day it was started (TRN-033, TRN-035).
                table.HasCheckConstraint(
                    "CK_WorkoutExecutions_OwnWorkoutDay",
                    "\"TrainingSessionId\" IS NOT NULL OR \"StartedOn\" = \"ScheduledDateSnapshot\"");
                // A workout is in progress, finished, discarded by its client before it was finished, or removed by
                // them after (ADR 0042).
                table.HasCheckConstraint(
                    "CK_WorkoutExecutions_Status",
                    "\"Status\" IN ('InProgress', 'Completed', 'Discarded', 'Voided')");
                // Who took a workout out of the record, and when, are set exactly when it is out, and only on a workout
                // of one's own: a program's workout is never removed (ADR 0042). A discarded one was never finished; a
                // removed one was, and keeps when.
                table.HasCheckConstraint(
                    "CK_WorkoutExecutions_Removal",
                    "(\"Status\" IN ('Discarded', 'Voided')) = (\"RemovedAtUtc\" IS NOT NULL) AND (\"RemovedAtUtc\" IS NULL) = (\"RemovedByUserId\" IS NULL) AND (\"RemovedAtUtc\" IS NULL OR \"TrainingSessionId\" IS NULL) AND (\"Status\" <> 'Discarded' OR \"CompletedAtUtc\" IS NULL) AND (\"Status\" <> 'Voided' OR \"CompletedAtUtc\" IS NOT NULL)");
                // Only a workout of one's own has a name of its own or a routine behind it (TRN-036), and the name is
                // trimmed and never empty.
                table.HasCheckConstraint(
                    "CK_WorkoutExecutions_OwnName",
                    $"(\"TrainingSessionId\" IS NULL OR (\"OwnName\" IS NULL AND \"SourceRoutineId\" IS NULL)) AND (\"OwnName\" IS NULL OR (char_length(\"OwnName\") BETWEEN 1 AND {WorkoutRoutineRule.MaximumNameLength} AND \"OwnName\" = btrim(\"OwnName\")))");
                // A coach's workout (TRN-038, CX11a2) names its session and program together, a follow only with them, and
                // is a workout of one's own with no routine behind it.
                table.HasCheckConstraint(
                    "CK_WorkoutExecutions_HouseSource",
                    "(\"SourceTemplateSessionId\" IS NULL) = (\"SourceTemplateId\" IS NULL) AND (\"StarterFollowId\" IS NULL OR \"SourceTemplateSessionId\" IS NOT NULL) AND (\"SourceTemplateSessionId\" IS NULL OR (\"TrainingSessionId\" IS NULL AND \"SourceRoutineId\" IS NULL))");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<WorkoutExercisePerformance>(entity =>
        {
            entity.ToTable("WorkoutExercisePerformances", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.PrescribedExerciseName).HasMaxLength(160).IsRequired();
            entity.Property(item => item.ActualExerciseName).HasMaxLength(160).IsRequired();
            entity.Property(item => item.ModificationPolicySnapshot).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.CoachNotesSnapshot).HasMaxLength(2_000);
            // How its sets are logged (TRN-055, CX36a2); every exercise written before it reads reps.
            entity.Property(item => item.LoggedAs)
                .HasConversion<string>()
                .HasMaxLength(16)
                .HasDefaultValue(SetLogging.Reps)
                .HasSentinel(default(SetLogging));
            entity.HasIndex(item => new { item.TenantId, item.WorkoutExecutionId, item.Position }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.ActualExerciseId, item.WorkoutExecutionId });
            // The program's exercise a coach's workout's exercise came from (TRN-038, CX11a2), whose guide it reads.
            entity.HasOne<ProgramTemplateExercise>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.SourceTemplateExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Sets)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.WorkoutExercisePerformanceId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(item => item.ApprovedAlternatives)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.WorkoutExercisePerformanceId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(item => item.Media)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.WorkoutExercisePerformanceId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_WorkoutExercisePerformances_Substitution",
                    "(NOT \"WasSubstituted\" AND \"ActualExerciseId\" = \"PrescribedExerciseId\") OR (\"WasSubstituted\" AND \"ActualExerciseId\" <> \"PrescribedExerciseId\" AND \"ModificationPolicySnapshot\" = 'CoachApprovedSwap')");
                // An exercise of a workout of one's own (TRN-033) is its own prescribed one, locked, with nothing a
                // coach wrote.
                table.HasCheckConstraint(
                    "CK_WorkoutExercisePerformances_OwnIsItsOwnPrescription",
                    "\"ExercisePrescriptionId\" IS NOT NULL OR (NOT \"WasSubstituted\" AND \"ActualExerciseId\" = \"PrescribedExerciseId\" AND \"ModificationPolicySnapshot\" = 'Locked' AND NOT \"IsMainLiftSnapshot\" AND \"CoachNotesSnapshot\" IS NULL)");
                // Only an exercise of one's own names a house session's exercise (TRN-038, CX11a2).
                table.HasCheckConstraint(
                    "CK_WorkoutExercisePerformances_SourceIsOwn",
                    "\"SourceTemplateExerciseId\" IS NULL OR \"ExercisePrescriptionId\" IS NULL");
                // One of the three ways, and reps on a program's exercise and on a coach's workout's (TRN-055, L361).
                table.HasCheckConstraint(
                    "CK_WorkoutExercisePerformances_LoggedAs",
                    "\"LoggedAs\" IN ('Reps', 'Seconds', 'Minutes') AND (\"LoggedAs\" = 'Reps' OR (\"ExercisePrescriptionId\" IS NULL AND \"SourceTemplateExerciseId\" IS NULL))");
            });
            ConfigureTenantEntity(entity);
        });

        builder.Entity<WorkoutExerciseMediaSnapshot>(entity =>
        {
            entity.ToTable("WorkoutExerciseMediaSnapshots", "training");
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.WorkoutExercisePerformanceId, item.DisplayOrder }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.MediaAssetId });
            entity.HasOne<MediaAsset>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MediaAssetId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_WorkoutExerciseMediaSnapshots_DisplayOrder",
                "\"DisplayOrder\" >= 0"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<WorkoutExerciseAlternativeSnapshot>(entity =>
        {
            entity.ToTable("WorkoutExerciseAlternativeSnapshots", "training");
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.WorkoutExercisePerformanceId, item.ExerciseId }).IsUnique();
            ConfigureTenantEntity(entity);
        });

        builder.Entity<WorkoutSetPerformance>(entity =>
        {
            entity.ToTable("WorkoutSetPerformances", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.SetTypeSnapshot).HasConversion<string>().HasMaxLength(24);
            entity.Property(item => item.PrescribedLoad).HasPrecision(8, 3);
            entity.Property(item => item.PrescribedLoadUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.LoadStrategySnapshot).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.PrescribedLoadStep).HasPrecision(8, 3);
            entity.Property(item => item.PrescribedTargetRpe).HasPrecision(3, 1);
            entity.Property(item => item.PrescribedTempo).HasMaxLength(32);
            entity.Property(item => item.CoachNotesSnapshot).HasMaxLength(1_000);
            entity.Property(item => item.CalculationStrategyKeySnapshot).HasMaxLength(80);
            entity.Property(item => item.CalculationStrategyVersionSnapshot).HasMaxLength(40);
            entity.Property(item => item.UnroundedRecommendedLoadSnapshot).HasPrecision(8, 3);
            entity.Property(item => item.ActualLoad).HasPrecision(8, 3);
            entity.Property(item => item.ActualLoadUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.ActualRpe).HasPrecision(3, 1);
            entity.Property(item => item.ClientNote).HasMaxLength(1_000);
            entity.HasIndex(item => new { item.TenantId, item.WorkoutExercisePerformanceId, item.Position }).IsUnique();
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_WorkoutSetPerformances_ActualReps", "\"ActualRepetitions\" IS NULL OR (\"ActualRepetitions\" >= 0 AND \"ActualRepetitions\" <= 200)");
                table.HasCheckConstraint("CK_WorkoutSetPerformances_ActualLoad", "\"ActualLoad\" IS NULL OR (\"ActualLoad\" >= 0 AND \"ActualLoad\" <= 2000)");
                // A logged load always names its unit (TRN-016, T4); a unit with no load stays allowed, as the domain allows it.
                table.HasCheckConstraint("CK_WorkoutSetPerformances_ActualLoadHasUnit", "\"ActualLoad\" IS NULL OR \"ActualLoadUnit\" IS NOT NULL");
                table.HasCheckConstraint("CK_WorkoutSetPerformances_ActualRpe", "\"ActualRpe\" IS NULL OR (\"ActualRpe\" >= 5 AND \"ActualRpe\" <= 10 AND mod(\"ActualRpe\" * 2, 1) = 0)");
                // A time is a hold's or cardio's, in a workout of one's own, never beside reps (TRN-055); the set guard
                // reads each way's limits from the exercise.
                table.HasCheckConstraint(
                    "CK_WorkoutSetPerformances_ActualDuration",
                    "\"ActualDurationSeconds\" IS NULL OR (\"ActualDurationSeconds\" >= 1 AND \"ActualDurationSeconds\" <= 36000 AND \"SetPrescriptionId\" IS NULL AND \"ActualRepetitions\" IS NULL)");
                // A snapshot keeps its step exactly when it was started from a last time + step set (N6a).
                table.HasCheckConstraint(
                    "CK_WorkoutSetPerformances_LoadStep",
                    "(\"LoadStrategySnapshot\" IS DISTINCT FROM 'LastTimeStep' AND \"PrescribedLoadStep\" IS NULL) OR (\"LoadStrategySnapshot\" IS NOT DISTINCT FROM 'LastTimeStep' AND \"PrescribedLoadStep\" IS NOT NULL AND \"PrescribedLoadStep\" > 0 AND \"PrescribedLoadStep\" <= 50 AND \"PrescribedLoadUnit\" IS NOT NULL)");
                // A set of a workout of one's own (TRN-033) holds typed weights only: nothing prescribed or worked out.
                table.HasCheckConstraint(
                    "CK_WorkoutSetPerformances_OwnHasNothingPrescribed",
                    "\"SetPrescriptionId\" IS NOT NULL OR (\"PrescribedRepetitionsMinimum\" IS NULL AND \"PrescribedRepetitionsMaximum\" IS NULL AND \"PrescribedLoad\" IS NULL AND \"PrescribedLoadUnit\" IS NULL AND \"LoadStrategySnapshot\" IS NULL AND \"PrescribedLoadStep\" IS NULL AND \"PrescribedTargetRpe\" IS NULL AND \"PrescribedRestSeconds\" IS NULL AND \"PrescribedTempo\" IS NULL AND \"CoachNotesSnapshot\" IS NULL AND \"CalculationStrategyKeySnapshot\" IS NULL AND \"CalculationStrategyVersionSnapshot\" IS NULL AND \"UnroundedRecommendedLoadSnapshot\" IS NULL)");
            });
            ConfigureTenantEntity(entity);
        });

        // What a logged set held before each correction (ADR 0042, T9b): written by the set's own trigger, append-only.
        builder.Entity<WorkoutSetCorrection>(entity =>
        {
            entity.ToTable("WorkoutSetCorrections", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.PreviousLoad).HasPrecision(8, 3);
            entity.Property(item => item.PreviousLoadUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.PreviousRpe).HasPrecision(3, 1);
            entity.HasIndex(item => new { item.TenantId, item.WorkoutSetPerformanceId, item.CorrectedAtUtc });
            entity.HasIndex(item => new { item.TenantId, item.WorkoutExecutionId });
            entity.HasOne<WorkoutExecution>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.WorkoutExecutionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<WorkoutSetPerformance>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.WorkoutSetPerformanceId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        // The set routes' spent keys (TRN-058, ADR 0050): written with the command they answer, never changed or deleted.
        // The set is a plain id, since a removed set's row is deleted; a discarded or removed workout keeps its keys.
        builder.Entity<WorkoutSetCommand>(entity =>
        {
            entity.ToTable("WorkoutSetCommands", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Kind).HasConversion<string>().HasMaxLength(20);
            entity.Property(item => item.Fingerprint).HasMaxLength(64).IsFixedLength().IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.IdempotencyKey }, DatabaseConstraintNames.OneWorkoutSetCommandPerKey).IsUnique();
            entity.HasOne<ClientProfile>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<WorkoutExecution>().WithMany()
                .HasForeignKey(item => new { item.TenantId, item.WorkoutExecutionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint("CK_WorkoutSetCommands_Key", "\"IdempotencyKey\" <> '00000000-0000-0000-0000-000000000000'"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<WorkoutNote>(entity =>
        {
            entity.ToTable("WorkoutNotes", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.AuthorRole).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Text).HasMaxLength(2_000).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.WorkoutExecutionId, item.CreatedAtUtc });
            entity.HasOne<WorkoutExecution>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.WorkoutExecutionId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<WorkoutExercisePerformance>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.WorkoutExercisePerformanceId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(item => item.AuthorUserId)
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ProgressionApplication>(entity =>
        {
            entity.ToTable("ProgressionApplications", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.TransformKey).HasMaxLength(80).IsRequired();
            entity.Property(item => item.TransformVersion).HasMaxLength(40).IsRequired();
            entity.Property(item => item.PreviewHash).HasMaxLength(64).IsFixedLength().IsRequired();
            entity.Property(item => item.RequestJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.MesocycleId, item.PreviewHash }).IsUnique();
            entity.HasOne<TrainingMesocycle>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MesocycleId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_ProgressionApplications_Hash",
                "\"PreviewHash\" ~ '^[0-9a-f]{64}$'"));
            ConfigureTenantEntity(entity);
        });

        builder.Entity<ProgramEdit>(entity =>
        {
            entity.ToTable("ProgramEdits", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.RuleKey).HasMaxLength(80).IsRequired();
            entity.Property(item => item.RuleVersion).HasMaxLength(40).IsRequired();
            entity.Property(item => item.PreviewHash).HasMaxLength(64).IsFixedLength().IsRequired();
            entity.Property(item => item.ResultingEndDateExclusive).HasColumnType("date");
            entity.Property(item => item.ChangesJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.MesocycleId, item.PreviewHash }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.MesocycleId, item.CreatedAtUtc });
            entity.HasOne<TrainingMesocycle>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MesocycleId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_ProgramEdits_Hash", "\"PreviewHash\" ~ '^[0-9a-f]{64}$'");
                table.HasCheckConstraint(
                    "CK_ProgramEdits_Counts",
                    "\"WeeksAdded\" >= 0 AND \"WeeksMoved\" >= 0 AND \"WeeksRemoved\" >= 0 AND \"SessionsAdded\" >= 0 AND \"SessionsEdited\" >= 0 AND \"SessionsMoved\" >= 0 AND \"SessionsRemoved\" >= 0 AND \"ResultingWeekCount\" >= 1 AND \"ResultingWeekCount\" <= 52");
            });
            ConfigureTenantEntity(entity);
        });

        // Applied weights (notes plan N6c, STR-020): one row per lift and apply, append-only. Sets and sessions are
        // named by id with no foreign key, since Edit weeks replaces a changed session's rows.
        builder.Entity<LiftWeightApplication>(entity =>
        {
            entity.ToTable("LiftWeightApplications", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.SessionName).HasMaxLength(160).IsRequired();
            entity.Property(item => item.SessionDate).HasColumnType("date");
            entity.Property(item => item.ExerciseName).HasMaxLength(160).IsRequired();
            entity.Property(item => item.RuleKey).HasMaxLength(80).IsRequired();
            entity.Property(item => item.Outcome).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.ReasonKind).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.LastTimeDay).HasColumnType("date");
            entity.Property(item => item.JudgedOn).HasColumnType("date");
            entity.Property(item => item.RequestFingerprint).HasMaxLength(64).IsFixedLength().IsRequired();
            entity.Property(item => item.StandingJson).HasColumnType("jsonb").IsRequired();
            entity.Property(item => item.AppliedSetsJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.IdempotencyKey, item.ExercisePrescriptionId })
                .IsUnique()
                .HasDatabaseName(DatabaseConstraintNames.OneLiftWeightApplicationPerKeyAndLift);
            entity.HasIndex(item => new { item.TenantId, item.ExercisePrescriptionId, item.CreatedAtUtc });
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.CreatedAtUtc });
            entity.HasOne<TrainingMesocycle>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MesocycleId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_LiftWeightApplications_Fingerprint",
                    "\"RequestFingerprint\" ~ '^[0-9a-f]{64}$'");
                table.HasCheckConstraint(
                    "CK_LiftWeightApplications_Counts",
                    "\"Occurrence\" >= 1 AND \"SetCount\" >= 1 AND \"SetCount\" <= 20 AND \"RuleVersion\" >= 1");
            });
            ConfigureTenantEntity(entity);
        });
    }

    private static void ConfigureTemplateSetProperties(
        Microsoft.EntityFrameworkCore.Metadata.Builders.EntityTypeBuilder<ProgramTemplateSet> entity)
    {
        entity.Property(item => item.SetType).HasConversion<string>().HasMaxLength(24);
        entity.Property(item => item.LoadStrategy).HasConversion<string>().HasMaxLength(32);
        entity.Property(item => item.DirectLoad).HasPrecision(8, 3);
        entity.Property(item => item.LoadUnit).HasConversion<string>().HasMaxLength(16);
        entity.Property(item => item.PercentageWorkingMax).HasPrecision(6, 3);
        entity.Property(item => item.LoadStep).HasPrecision(8, 3);
        entity.Property(item => item.TargetRpe).HasPrecision(3, 1);
        entity.Property(item => item.ExertionDisplayPreference).HasConversion<string>().HasMaxLength(16);
        entity.Property(item => item.Tempo).HasMaxLength(32);
        entity.Property(item => item.CoachNotes).HasMaxLength(1_000);
        entity.ToTable(table => ConfigureSetChecks(table, "ProgramTemplateSets"));
    }

    private static void ConfigureSetProperties(
        Microsoft.EntityFrameworkCore.Metadata.Builders.EntityTypeBuilder<SetPrescription> entity)
    {
        entity.Property(item => item.SetType).HasConversion<string>().HasMaxLength(24);
        entity.Property(item => item.LoadStrategy).HasConversion<string>().HasMaxLength(32);
        entity.Property(item => item.DirectLoad).HasPrecision(8, 3);
        entity.Property(item => item.LoadUnit).HasConversion<string>().HasMaxLength(16);
        entity.Property(item => item.PercentageWorkingMax).HasPrecision(6, 3);
        entity.Property(item => item.LoadStep).HasPrecision(8, 3);
        entity.Property(item => item.TargetRpe).HasPrecision(3, 1);
        entity.Property(item => item.ExertionDisplayPreference).HasConversion<string>().HasMaxLength(16);
        entity.Property(item => item.Tempo).HasMaxLength(32);
        entity.Property(item => item.CoachNotes).HasMaxLength(1_000);
        entity.ToTable(table => ConfigureSetChecks(table, "SetPrescriptions"));
    }

    private static void ConfigureSetChecks(
        Microsoft.EntityFrameworkCore.Metadata.Builders.TableBuilder table,
        string prefix)
    {
        table.HasCheckConstraint($"CK_{prefix}_Position", "\"Position\" >= 0");
        table.HasCheckConstraint(
            $"CK_{prefix}_Repetitions",
            "(\"RepetitionsMinimum\" IS NULL OR (\"RepetitionsMinimum\" >= 1 AND \"RepetitionsMinimum\" <= 100)) AND (\"RepetitionsMaximum\" IS NULL OR (\"RepetitionsMaximum\" >= 1 AND \"RepetitionsMaximum\" <= 100)) AND (\"RepetitionsMinimum\" IS NULL OR \"RepetitionsMaximum\" IS NULL OR \"RepetitionsMinimum\" <= \"RepetitionsMaximum\")");
        table.HasCheckConstraint(
            $"CK_{prefix}_TargetRpe",
            "\"TargetRpe\" IS NULL OR (\"TargetRpe\" >= 5 AND \"TargetRpe\" <= 10 AND mod(\"TargetRpe\" * 2, 1) = 0)");
        table.HasCheckConstraint(
            $"CK_{prefix}_Rest",
            "\"RestSeconds\" IS NULL OR (\"RestSeconds\" >= 0 AND \"RestSeconds\" <= 3600)");
        table.HasCheckConstraint(
            $"CK_{prefix}_LoadStrategy",
            "(\"LoadStrategy\" = 'None') OR (\"LoadStrategy\" = 'Direct' AND \"DirectLoad\" > 0 AND \"LoadUnit\" IS NOT NULL) OR (\"LoadStrategy\" = 'PercentageWorkingMax' AND \"PercentageWorkingMax\" > 0 AND \"PercentageWorkingMax\" <= 150 AND \"LoadUnit\" IS NOT NULL) OR (\"LoadStrategy\" IN ('RpeBasedEpley', 'RpeChart') AND \"TargetRpe\" IS NOT NULL AND \"RepetitionsMaximum\" IS NOT NULL AND \"LoadUnit\" IS NOT NULL) OR (\"LoadStrategy\" = 'LastTimeStep' AND \"LoadStep\" IS NOT NULL AND \"LoadStep\" > 0 AND \"LoadStep\" <= 50 AND mod(\"LoadStep\" * 100, 1) = 0 AND \"LoadUnit\" IS NOT NULL AND \"RepetitionsMaximum\" IS NOT NULL AND (\"DirectLoad\" IS NULL OR \"DirectLoad\" > 0))");
        // A step rides on no other weight choice (N6a).
        table.HasCheckConstraint(
            $"CK_{prefix}_LoadStep",
            "\"LoadStep\" IS NULL OR \"LoadStrategy\" = 'LastTimeStep'");
    }

    /// <summary>
    /// A client's routines (TRN-036, the trainee fix plan's T10a): templates of workouts of one's own, each name once per
    /// client whatever its case, each exercise one of the workspace's library at a place from 1. Deleted outright, with
    /// their exercises, since nothing was done in them.
    /// </summary>
    private void ConfigureWorkoutRoutines(ModelBuilder builder)
    {
        builder.Entity<WorkoutRoutine>(entity =>
        {
            entity.ToTable("WorkoutRoutines", "training", table =>
            {
                table.HasCheckConstraint(
                    "CK_WorkoutRoutines_Name",
                    $"char_length(\"Name\") BETWEEN 1 AND {WorkoutRoutineRule.MaximumNameLength} AND \"Name\" = btrim(\"Name\") AND \"NormalizedName\" <> ''");
                table.HasCheckConstraint("CK_WorkoutRoutines_MutationSequence", "\"MutationSequence\" >= 0");
            });
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(WorkoutRoutineRule.MaximumNameLength).IsRequired();
            entity.Property(item => item.NormalizedName).HasMaxLength(WorkoutRoutineRule.MaximumNameLength).IsRequired();
            entity.Property(item => item.MutationSequence);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.NormalizedName })
                .IsUnique()
                .HasDatabaseName(DatabaseConstraintNames.OneRoutineNamePerClient);
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(item => item.Exercises)
                .WithOne()
                .HasForeignKey(item => new { item.TenantId, item.RoutineId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Cascade);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<WorkoutRoutineExercise>(entity =>
        {
            entity.ToTable("WorkoutRoutineExercises", "training", table =>
            {
                table.HasCheckConstraint(
                    "CK_WorkoutRoutineExercises_Position",
                    $"\"Position\" BETWEEN 1 AND {WorkoutRoutineRule.MaximumExercises}");
                table.HasCheckConstraint(
                    "CK_WorkoutRoutineExercises_SetCount",
                    $"\"SetCount\" BETWEEN 1 AND {WorkoutRoutineRule.MaximumSetsPerExercise}");
            });
            entity.HasKey(item => item.Id);
            entity.HasIndex(item => new { item.TenantId, item.RoutineId, item.Position }).IsUnique();
            entity.HasOne<Exercise>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ExerciseId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });
    }
}
