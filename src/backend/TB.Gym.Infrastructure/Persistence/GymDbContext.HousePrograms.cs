using Microsoft.EntityFrameworkCore;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Training;

namespace TB.Gym.Infrastructure.Persistence;

public sealed partial class GymDbContext
{
    public DbSet<HouseProgramListing> HouseProgramListings => Set<HouseProgramListing>();

    public DbSet<HouseProgramStart> HouseProgramStarts => Set<HouseProgramStart>();

    public DbSet<StarterFollow> StarterFollows => Set<StarterFollow>();

    public DbSet<StarterFollowPause> StarterFollowPauses => Set<StarterFollowPause>();

    public DbSet<StarterFollowMove> StarterFollowMoves => Set<StarterFollowMove>();

    public DbSet<TraineeOfferAnswer> TraineeOfferAnswers => Set<TraineeOfferAnswer>();

    /// <summary>
    /// The house's programs for its trainees (TRN-034, notes plan N9c3): the Training module's, tenant-owned like any
    /// other row and kept in the house alone by a trigger. A listing is a mutable setting with a row version; a start
    /// is append-only and checked by a trigger to name the trainee's own program under their own Pro+ plan. A follow of
    /// TB Gym's starter (TRN-038, trainee plan CX11a1) names an offered start-here listing and a published version of its
    /// program; a trigger keeps it in the house, lets a live one change only its first day and its end, and freezes an
    /// ended one. A follow's paused weeks and moved days (trainee plan CX11a3) are kept beside it as dates alone, one a week
    /// and one a session; a trigger keeps them in the house and freezes them once the follow ends. A trainee's "Not
    /// interested" to one of TB Gym's offers (TRN-049, trainee plan CX21a) is an append-only row of a kind, a subject and a
    /// house day, one a day for each, kept in the house by a trigger.
    /// </summary>
    private void ConfigureHousePrograms(ModelBuilder builder)
    {
        builder.Entity<HouseProgramListing>(entity =>
        {
            entity.ToTable("HouseProgramListings", "training", table =>
            {
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_Run",
                    "(\"RunName\" IS NULL AND \"RunKey\" IS NULL AND \"RunPosition\" IS NULL) OR " +
                    "(\"RunName\" IS NOT NULL AND \"RunKey\" IS NOT NULL AND \"RunPosition\" IS NOT NULL AND \"RunPosition\" BETWEEN 1 AND 52)");
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_Suits",
                    "length(btrim(\"Suits\")) > 0");
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_LoadIncrement",
                    "\"LoadIncrement\" > 0 AND \"LoadIncrement\" <= 50");
                // Trainee plan CX19a's facts: what needs no version is held here too.
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_Promise",
                    "\"Promise\" IS NULL OR length(btrim(\"Promise\")) > 0");
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_MinutesPerSession",
                    "\"MinutesPerSession\" IS NULL OR \"MinutesPerSession\" BETWEEN 10 AND 180");
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_Level",
                    "\"Level\" IS NULL OR \"Level\" IN ('NewToTheGym', 'UsedABarbell')");
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_Place",
                    "\"Place\" IS NULL OR \"Place\" IN ('Gym', 'Home')");
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_StartsHere",
                    "NOT \"StartsHere\" OR (\"Level\" = 'NewToTheGym' AND \"Place\" IS NOT NULL AND \"RunKey\" IS NULL)");
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_ShelfOrder",
                    "\"ShelfOrder\" IS NULL OR (\"ShelfOrder\" BETWEEN 1 AND 99 AND (\"RunPosition\" IS NULL OR \"RunPosition\" = 1))");
                // Trainee plan CX20a3 (TRN-042): what trainees read about a program is never blank, as the promise.
                table.HasCheckConstraint(
                    "CK_HouseProgramListings_About",
                    "\"About\" IS NULL OR length(btrim(\"About\")) > 0");
            });
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Suits).HasMaxLength(HouseProgramRules.SuitsMaximumLength);
            entity.Property(item => item.RunName).HasMaxLength(HouseProgramRules.RunNameMaximumLength);
            entity.Property(item => item.RunKey).HasMaxLength(HouseProgramRules.RunNameMaximumLength);
            entity.Property(item => item.LoadIncrement).HasPrecision(8, 3);
            entity.Property(item => item.LoadRoundingMode).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Promise).HasMaxLength(HouseProgramRules.PromiseMaximumLength);
            entity.Property(item => item.About).HasMaxLength(HouseProgramRules.AboutMaximumLength);
            entity.Property(item => item.Level).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Place).HasConversion<string>().HasMaxLength(16);
            entity.HasIndex(item => new { item.TenantId, item.TemplateId }, DatabaseConstraintNames.OneHouseProgramListing)
                .IsUnique();
            // Two blocks offered at one place of a run would leave the next block ambiguous (TRN-034).
            entity.HasIndex(
                    item => new { item.TenantId, item.RunKey, item.RunPosition },
                    DatabaseConstraintNames.OneOfferedBlockPerRunPlace)
                .IsUnique()
                .HasFilter("\"IsOffered\" AND \"RunKey\" IS NOT NULL");
            // One offered program starts here at each place (trainee plan CX19a); a second is refused with its own code.
            entity.HasIndex(item => new { item.TenantId, item.Place }, DatabaseConstraintNames.OneOfferedStartHerePerPlace)
                .IsUnique()
                .HasFilter("\"IsOffered\" AND \"StartsHere\"");
            entity.HasOne<ProgramTemplate>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.TemplateId })
                .HasPrincipalKey(template => new { template.TenantId, template.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<HouseProgramStart>(entity =>
        {
            entity.ToTable("HouseProgramStarts", "training", table =>
                table.HasCheckConstraint(
                    "CK_HouseProgramStarts_Run",
                    "(\"RunName\" IS NULL AND \"RunKey\" IS NULL AND \"RunPosition\" IS NULL) OR " +
                    "(\"RunName\" IS NOT NULL AND \"RunKey\" IS NOT NULL AND \"RunPosition\" IS NOT NULL AND \"RunPosition\" BETWEEN 1 AND 52)"));
            entity.HasKey(item => item.Id);
            entity.Property(item => item.RunName).HasMaxLength(HouseProgramRules.RunNameMaximumLength);
            entity.Property(item => item.RunKey).HasMaxLength(HouseProgramRules.RunNameMaximumLength);
            entity.Property(item => item.StartDate).HasColumnType("date");
            entity.HasIndex(item => new { item.TenantId, item.MesocycleId }, DatabaseConstraintNames.OneHouseProgramStartPerProgram)
                .IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.RunKey, item.RunPosition });
            entity.HasIndex(item => new { item.TenantId, item.ListingId });
            entity.HasOne<TrainingMesocycle>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MesocycleId })
                .HasPrincipalKey(mesocycle => new { mesocycle.TenantId, mesocycle.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<HouseProgramListing>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ListingId })
                .HasPrincipalKey(listing => new { listing.TenantId, listing.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgramTemplateVersion>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.TemplateVersionId })
                .HasPrincipalKey(version => new { version.TenantId, version.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientEnrollment>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.EnrollmentId })
                .HasPrincipalKey(enrollment => new { enrollment.TenantId, enrollment.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<StarterFollow>(entity =>
        {
            entity.ToTable("StarterFollows", "training", table =>
            {
                table.HasCheckConstraint(
                    "CK_StarterFollows_End",
                    "(\"EndedAtUtc\" IS NULL AND \"EndReason\" IS NULL) OR " +
                    "(\"EndedAtUtc\" IS NOT NULL AND \"EndReason\" IS NOT NULL AND \"EndReason\" IN ('Stopped', 'FollowedAgain'))");
                table.HasCheckConstraint("CK_StarterFollows_MutationSequence", "\"MutationSequence\" >= 0");
            });
            entity.HasKey(item => item.Id);
            entity.Ignore(item => item.IsLive);
            entity.Property(item => item.StartsOn).HasColumnType("date");
            entity.Property(item => item.EndReason).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.MutationSequence);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId }, DatabaseConstraintNames.OneLiveStarterFollow)
                .IsUnique()
                .HasFilter("\"EndedAtUtc\" IS NULL");
            entity.HasIndex(item => new { item.TenantId, item.IdempotencyKey }, DatabaseConstraintNames.OneStarterFollowPerKey)
                .IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.ListingId });
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<HouseProgramListing>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ListingId })
                .HasPrincipalKey(listing => new { listing.TenantId, listing.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgramTemplate>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.TemplateId })
                .HasPrincipalKey(template => new { template.TenantId, template.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgramTemplateVersion>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.TemplateVersionId })
                .HasPrincipalKey(version => new { version.TenantId, version.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<StarterFollowPause>(entity =>
        {
            entity.ToTable("StarterFollowPauses", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.WeekOf).HasColumnType("date");
            entity.HasIndex(
                    item => new { item.TenantId, item.StarterFollowId, item.WeekOf },
                    DatabaseConstraintNames.OneStarterPausePerWeek)
                .IsUnique();
            entity.HasOne<StarterFollow>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.StarterFollowId })
                .HasPrincipalKey(follow => new { follow.TenantId, follow.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<TraineeOfferAnswer>(entity =>
        {
            entity.ToTable("TraineeOfferAnswers", "training", table =>
                table.HasCheckConstraint(
                    "CK_TraineeOfferAnswers_Kind",
                    "\"Kind\" IN ('ProOn', 'AfterStarter', 'Stall')"));
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Kind).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.AnsweredOn).HasColumnType("date");
            entity.HasIndex(
                    item => new { item.TenantId, item.ClientProfileId, item.Kind, item.SubjectId, item.AnsweredOn },
                    DatabaseConstraintNames.OneTraineeOfferAnswerADay)
                .IsUnique();
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });

        builder.Entity<StarterFollowMove>(entity =>
        {
            entity.ToTable("StarterFollowMoves", "training");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.MovedTo).HasColumnType("date");
            entity.HasIndex(
                    item => new { item.TenantId, item.StarterFollowId, item.TemplateSessionId },
                    DatabaseConstraintNames.OneStarterMovePerSession)
                .IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.TemplateSessionId });
            entity.HasOne<StarterFollow>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.StarterFollowId })
                .HasPrincipalKey(follow => new { follow.TenantId, follow.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgramTemplateSession>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.TemplateSessionId })
                .HasPrincipalKey(session => new { session.TenantId, session.Id })
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureTenantEntity(entity);
        });
    }
}
