using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using TB.Gym.Modules.CheckIns;
using TB.Gym.Modules.Clients;
using TB.Gym.Modules.ExerciseLibrary;
using TB.Gym.Modules.Identity;
using TB.Gym.Modules.Invitations;
using TB.Gym.Modules.Media;
using TB.Gym.Modules.Messaging;
using TB.Gym.Modules.Notifications;
using TB.Gym.Modules.Nutrition;
using TB.Gym.Modules.PlatformBilling;
using TB.Gym.Modules.Progress;
using TB.Gym.Modules.Strength;
using TB.Gym.Modules.Subscriptions;
using TB.Gym.Modules.Tenancy;
using TB.Gym.Modules.Training;
using TB.Gym.SharedKernel;

namespace TB.Gym.Infrastructure.Persistence;

public sealed partial class GymDbContext(
    DbContextOptions<GymDbContext> options,
    IClock clock,
    ICurrentUser currentUser,
    ITenantContext tenantContext)
    : IdentityDbContext<ApplicationUser, IdentityRole<Guid>, Guid>(options)
{
    public DbSet<Tenant> Tenants => Set<Tenant>();

    public DbSet<TenantMembership> TenantMemberships => Set<TenantMembership>();

    public DbSet<ClientProfile> ClientProfiles => Set<ClientProfile>();

    public DbSet<ClientProfileChange> ClientProfileChanges => Set<ClientProfileChange>();

    public DbSet<ClientRelationshipEvent> ClientRelationshipEvents => Set<ClientRelationshipEvent>();

    public DbSet<ClientCoachAssignment> ClientCoachAssignments => Set<ClientCoachAssignment>();

    public DbSet<ClientInvitation> ClientInvitations => Set<ClientInvitation>();

    /// <summary>
    /// Every high-entropy invitation token this deployment has ever minted, as a one-way hash.
    /// </summary>
    /// <remarks>
    /// Append-only evidence, committed before the provider is invoked, so a link a provider accepted
    /// can never become invalid because a later commit acknowledgement was lost.
    /// </remarks>
    public DbSet<InvitationTokenIssue> InvitationTokenIssues => Set<InvitationTokenIssue>();

    public DbSet<InvitationActionMailRequest> InvitationActionMailRequests =>
        Set<InvitationActionMailRequest>();

    public DbSet<InvitationActionMailAttempt> InvitationActionMailAttempts =>
        Set<InvitationActionMailAttempt>();

    /// <summary>
    /// The global Identity action-mail queue: account confirmation and password reset.
    /// </summary>
    /// <remarks>
    /// Deliberately without a tenant. These mails belong to an account rather than to a workspace, and
    /// ADR 0021 refuses giving them a fabricated one to make them fit the tenant outbox.
    /// </remarks>
    public DbSet<AccountActionMailRequest> AccountActionMailRequests => Set<AccountActionMailRequest>();

    public DbSet<AccountActionMailAttempt> AccountActionMailAttempts => Set<AccountActionMailAttempt>();

    /// <summary>The tenant-owned queue of plain notices to a current or former member (ADR 0027).</summary>
    public DbSet<WorkspaceNoticeMailRequest> WorkspaceNoticeMailRequests => Set<WorkspaceNoticeMailRequest>();

    public DbSet<WorkspaceNoticeMailAttempt> WorkspaceNoticeMailAttempts => Set<WorkspaceNoticeMailAttempt>();

    public DbSet<BodyweightObservation> BodyweightObservations => Set<BodyweightObservation>();

    public DbSet<BodyweightCorrection> BodyweightCorrections => Set<BodyweightCorrection>();

    public DbSet<BodyweightObservationVoid> BodyweightObservationVoids => Set<BodyweightObservationVoid>();

    /// <summary>One starting weight per client profile, beside the daily weigh-ins (critique B6, PRG-014).</summary>
    public DbSet<StartingWeight> StartingWeights => Set<StartingWeight>();

    public DbSet<StartingWeightCorrection> StartingWeightCorrections => Set<StartingWeightCorrection>();

    public DbSet<BodyMeasurement> BodyMeasurements => Set<BodyMeasurement>();

    public DbSet<BodyMeasurementCorrection> BodyMeasurementCorrections => Set<BodyMeasurementCorrection>();

    public DbSet<ProgressPhoto> ProgressPhotos => Set<ProgressPhoto>();

    public DbSet<ProgressPhotoRemoval> ProgressPhotoRemovals => Set<ProgressPhotoRemoval>();

    public DbSet<ProgressPhotoExport> ProgressPhotoExports => Set<ProgressPhotoExport>();

    public DbSet<CoachingProduct> CoachingProducts => Set<CoachingProduct>();

    public DbSet<ProductOffer> ProductOffers => Set<ProductOffer>();

    public DbSet<OfferPriceChange> OfferPriceChanges => Set<OfferPriceChange>();

    public DbSet<OfferEntitlement> OfferEntitlements => Set<OfferEntitlement>();

    public DbSet<ClientEnrollment> ClientEnrollments => Set<ClientEnrollment>();

    public DbSet<EnrollmentEntitlement> EnrollmentEntitlements => Set<EnrollmentEntitlement>();

    public DbSet<RenewalRequest> RenewalRequests => Set<RenewalRequest>();

    public DbSet<PaymentRecord> PaymentRecords => Set<PaymentRecord>();

    public DbSet<SessionLedgerEntry> SessionLedgerEntries => Set<SessionLedgerEntry>();

    public DbSet<NotificationOutboxItem> NotificationOutboxItems => Set<NotificationOutboxItem>();

    public DbSet<Notification> Notifications => Set<Notification>();

    public DbSet<NotificationChannelDelivery> NotificationChannelDeliveries =>
        Set<NotificationChannelDelivery>();

    public DbSet<NotificationDeliveryAttempt> NotificationDeliveryAttempts => Set<NotificationDeliveryAttempt>();

    public DbSet<NotificationChannelPreference> NotificationChannelPreferences =>
        Set<NotificationChannelPreference>();

    public DbSet<NotificationConsentEvent> NotificationConsentEvents => Set<NotificationConsentEvent>();

    public DbSet<NotificationProviderMessage> NotificationProviderMessages =>
        Set<NotificationProviderMessage>();

    public DbSet<NotificationProviderEvent> NotificationProviderEvents => Set<NotificationProviderEvent>();

    public DbSet<NotificationEmailSuppression> NotificationEmailSuppressions =>
        Set<NotificationEmailSuppression>();

    public DbSet<NotificationPreferenceCommandRecord> NotificationPreferenceCommandRecords =>
        Set<NotificationPreferenceCommandRecord>();

    public DbSet<LegalDocumentVersion> LegalDocumentVersions => Set<LegalDocumentVersion>();

    public DbSet<LegalConsentAcceptance> LegalConsentAcceptances => Set<LegalConsentAcceptance>();

    public DbSet<Exercise> Exercises => Set<Exercise>();

    public DbSet<ExerciseMuscle> ExerciseMuscles => Set<ExerciseMuscle>();

    public DbSet<ExerciseTag> ExerciseTags => Set<ExerciseTag>();

    public DbSet<ExerciseAlternative> ExerciseAlternatives => Set<ExerciseAlternative>();

    public DbSet<ExerciseMediaLink> ExerciseMediaLinks => Set<ExerciseMediaLink>();

    public DbSet<MediaAsset> MediaAssets => Set<MediaAsset>();

    public DbSet<MediaAssetDerivative> MediaAssetDerivatives => Set<MediaAssetDerivative>();

    public DbSet<MediaIngestObject> MediaIngestObjects => Set<MediaIngestObject>();

    public DbSet<MediaInventoryRun> MediaInventoryRuns => Set<MediaInventoryRun>();

    public DbSet<MediaInventoryFinding> MediaInventoryFindings => Set<MediaInventoryFinding>();

    public DbSet<StrengthMaxRecord> StrengthMaxRecords => Set<StrengthMaxRecord>();

    public DbSet<MesocycleWorkingMaxSnapshot> MesocycleWorkingMaxSnapshots => Set<MesocycleWorkingMaxSnapshot>();

    public DbSet<WorkingMaxUpdate> WorkingMaxUpdates => Set<WorkingMaxUpdate>();

    public DbSet<WorkingMaxKeep> WorkingMaxKeeps => Set<WorkingMaxKeep>();

    public DbSet<ProgramTemplate> ProgramTemplates => Set<ProgramTemplate>();

    public DbSet<ProgramTemplateVersion> ProgramTemplateVersions => Set<ProgramTemplateVersion>();

    public DbSet<ProgramTemplateWeek> ProgramTemplateWeeks => Set<ProgramTemplateWeek>();

    public DbSet<ProgramTemplateSession> ProgramTemplateSessions => Set<ProgramTemplateSession>();

    public DbSet<ProgramTemplateExercise> ProgramTemplateExercises => Set<ProgramTemplateExercise>();

    public DbSet<ProgramTemplateExerciseAlternative> ProgramTemplateExerciseAlternatives => Set<ProgramTemplateExerciseAlternative>();

    public DbSet<ProgramTemplateSet> ProgramTemplateSets => Set<ProgramTemplateSet>();

    public DbSet<SavedSessionTemplate> SavedSessionTemplates => Set<SavedSessionTemplate>();

    public DbSet<ProgramDraft> ProgramDrafts => Set<ProgramDraft>();

    public DbSet<TrainingMesocycle> TrainingMesocycles => Set<TrainingMesocycle>();

    public DbSet<ClientProgramVisibility> ClientProgramVisibilities => Set<ClientProgramVisibility>();

    public DbSet<MesocycleLifecycleEvent> MesocycleLifecycleEvents => Set<MesocycleLifecycleEvent>();

    public DbSet<MesocycleWeek> MesocycleWeeks => Set<MesocycleWeek>();

    public DbSet<TrainingSession> TrainingSessions => Set<TrainingSession>();

    public DbSet<ExercisePrescription> ExercisePrescriptions => Set<ExercisePrescription>();

    public DbSet<ExercisePrescriptionAlternative> ExercisePrescriptionAlternatives => Set<ExercisePrescriptionAlternative>();

    public DbSet<ExercisePrescriptionMediaSnapshot> ExercisePrescriptionMediaSnapshots => Set<ExercisePrescriptionMediaSnapshot>();

    public DbSet<ProgramExerciseInstruction> ProgramExerciseInstructions => Set<ProgramExerciseInstruction>();

    public DbSet<SetPrescription> SetPrescriptions => Set<SetPrescription>();

    public DbSet<WorkoutExecution> WorkoutExecutions => Set<WorkoutExecution>();

    public DbSet<WorkoutExercisePerformance> WorkoutExercisePerformances => Set<WorkoutExercisePerformance>();

    public DbSet<WorkoutExerciseAlternativeSnapshot> WorkoutExerciseAlternativeSnapshots => Set<WorkoutExerciseAlternativeSnapshot>();

    public DbSet<WorkoutExerciseMediaSnapshot> WorkoutExerciseMediaSnapshots => Set<WorkoutExerciseMediaSnapshot>();

    public DbSet<WorkoutSetPerformance> WorkoutSetPerformances => Set<WorkoutSetPerformance>();

    public DbSet<WorkoutSetCorrection> WorkoutSetCorrections => Set<WorkoutSetCorrection>();
    public DbSet<WorkoutSetCommand> WorkoutSetCommands => Set<WorkoutSetCommand>();

    public DbSet<WorkoutRoutine> WorkoutRoutines => Set<WorkoutRoutine>();

    public DbSet<WorkoutRoutineExercise> WorkoutRoutineExercises => Set<WorkoutRoutineExercise>();

    public DbSet<WorkoutNote> WorkoutNotes => Set<WorkoutNote>();

    public DbSet<ProgressionApplication> ProgressionApplications => Set<ProgressionApplication>();

    public DbSet<ProgramEdit> ProgramEdits => Set<ProgramEdit>();

    public DbSet<LiftWeightApplication> LiftWeightApplications => Set<LiftWeightApplication>();

    public DbSet<NutritionWorkspaceSettings> NutritionWorkspaceSettings => Set<NutritionWorkspaceSettings>();

    public DbSet<FoodItem> FoodItems => Set<FoodItem>();

    public DbSet<FoodItemVersion> FoodItemVersions => Set<FoodItemVersion>();

    public DbSet<FoodItemAllergen> FoodItemAllergens => Set<FoodItemAllergen>();

    public DbSet<CookingFactorRecord> CookingFactorRecords => Set<CookingFactorRecord>();

    public DbSet<Recipe> Recipes => Set<Recipe>();

    public DbSet<RecipeVersion> RecipeVersions => Set<RecipeVersion>();

    public DbSet<RecipeIngredient> RecipeIngredients => Set<RecipeIngredient>();

    public DbSet<RecipeVersionAllergen> RecipeVersionAllergens => Set<RecipeVersionAllergen>();

    public DbSet<RecipeDraft> RecipeDrafts => Set<RecipeDraft>();

    public DbSet<NutritionCalculationSnapshot> NutritionCalculationSnapshots => Set<NutritionCalculationSnapshot>();

    public DbSet<MacroOverrideAudit> MacroOverrideAudits => Set<MacroOverrideAudit>();

    public DbSet<MealPlanTemplate> MealPlanTemplates => Set<MealPlanTemplate>();

    public DbSet<MealPlanTemplateVersion> MealPlanTemplateVersions => Set<MealPlanTemplateVersion>();

    public DbSet<MealPlanSlot> MealPlanSlots => Set<MealPlanSlot>();

    public DbSet<MealPlanChoice> MealPlanChoices => Set<MealPlanChoice>();

    public DbSet<MealPlanDraft> MealPlanDrafts => Set<MealPlanDraft>();

    public DbSet<HouseMealPlanListing> HouseMealPlanListings => Set<HouseMealPlanListing>();

    public DbSet<ClientNutritionPlan> ClientNutritionPlans => Set<ClientNutritionPlan>();

    public DbSet<ClientNutritionPlanDay> ClientNutritionPlanDays => Set<ClientNutritionPlanDay>();

    public DbSet<ClientNutritionPlanSlot> ClientNutritionPlanSlots => Set<ClientNutritionPlanSlot>();

    public DbSet<ClientNutritionPlanChoice> ClientNutritionPlanChoices => Set<ClientNutritionPlanChoice>();

    public DbSet<ClientNutritionPlanRecipe> ClientNutritionPlanRecipes => Set<ClientNutritionPlanRecipe>();

    public DbSet<ClientNutritionPlanRecipeIngredient> ClientNutritionPlanRecipeIngredients => Set<ClientNutritionPlanRecipeIngredient>();

    public DbSet<DailyNutritionLog> DailyNutritionLogs => Set<DailyNutritionLog>();

    public DbSet<DailyNutritionLogEntry> DailyNutritionLogEntries => Set<DailyNutritionLogEntry>();

    public DbSet<DailyNutritionCustomFood> DailyNutritionCustomFoods => Set<DailyNutritionCustomFood>();

    public DbSet<DailyNutritionCustomFoodReversal> DailyNutritionCustomFoodReversals => Set<DailyNutritionCustomFoodReversal>();

    public DbSet<FoodLogEntry> FoodLogEntries => Set<FoodLogEntry>();

    public DbSet<FoodLogEntryRemoval> FoodLogEntryRemovals => Set<FoodLogEntryRemoval>();

    public DbSet<FoodLogCommand> FoodLogCommands => Set<FoodLogCommand>();

    public DbSet<OwnNutritionTarget> OwnNutritionTargets => Set<OwnNutritionTarget>();

    public DbSet<OwnNutritionPreference> OwnNutritionPreferences => Set<OwnNutritionPreference>();

    public DbSet<OwnTargetWeeklyCheck> OwnTargetWeeklyChecks => Set<OwnTargetWeeklyCheck>();

    public DbSet<NutritionPlanLifecycleEvent> NutritionPlanLifecycleEvents => Set<NutritionPlanLifecycleEvent>();

    public DbSet<AllergenConflictRecord> AllergenConflictRecords => Set<AllergenConflictRecord>();

    public DbSet<ClientDeclaredAllergen> ClientDeclaredAllergens => Set<ClientDeclaredAllergen>();

    public DbSet<AiMealDraftOperation> AiMealDraftOperations => Set<AiMealDraftOperation>();

    public DbSet<CheckInForm> CheckInForms => Set<CheckInForm>();

    public DbSet<CheckInFormVersion> CheckInFormVersions => Set<CheckInFormVersion>();

    public DbSet<CheckInQuestion> CheckInQuestions => Set<CheckInQuestion>();

    public DbSet<CheckInQuestionOption> CheckInQuestionOptions => Set<CheckInQuestionOption>();

    public DbSet<CheckInAssignment> CheckInAssignments => Set<CheckInAssignment>();

    public DbSet<CheckInLifecycleEvent> CheckInLifecycleEvents => Set<CheckInLifecycleEvent>();

    public DbSet<CheckInResponse> CheckInResponses => Set<CheckInResponse>();

    public DbSet<CheckInAnswer> CheckInAnswers => Set<CheckInAnswer>();

    public DbSet<CheckInAnswerChoice> CheckInAnswerChoices => Set<CheckInAnswerChoice>();

    public DbSet<CheckInResponseEvent> CheckInResponseEvents => Set<CheckInResponseEvent>();

    public DbSet<Conversation> Conversations => Set<Conversation>();

    public DbSet<ConversationParticipant> ConversationParticipants => Set<ConversationParticipant>();

    public DbSet<Message> Messages => Set<Message>();

    public DbSet<MessageRevision> MessageRevisions => Set<MessageRevision>();

    public DbSet<MessageDeletionEvent> MessageDeletionEvents => Set<MessageDeletionEvent>();

    public DbSet<MessagingCommandRecord> MessagingCommandRecords => Set<MessagingCommandRecord>();

    public DbSet<SavedReply> SavedReplies => Set<SavedReply>();

    public DbSet<MessagingRealtimeEvent> MessagingRealtimeEvents => Set<MessagingRealtimeEvent>();

    public DbSet<MessagingRealtimeRecipient> MessagingRealtimeRecipients =>
        Set<MessagingRealtimeRecipient>();

    public DbSet<MessagingRealtimeAttempt> MessagingRealtimeAttempts => Set<MessagingRealtimeAttempt>();

    public DbSet<MessagingRealtimeAcknowledgement> MessagingRealtimeAcknowledgements =>
        Set<MessagingRealtimeAcknowledgement>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        ConfigureIdentity(builder);
        ConfigureTenancy(builder);
        ConfigureClients(builder);
        ConfigureHouse(builder);
        ConfigureInvitations(builder);
        ConfigureAccountClosure(builder);
        ConfigureActionMail(builder);
        ConfigureProgress(builder);
        ConfigureCommercial(builder);
        ConfigureHousePlanAsks(builder);
        ConfigureNotifications(builder);
        ConfigureLegalConsent(builder);
        ConfigureCoachCertificates(builder);
        ConfigureExerciseLibrary(builder);
        ConfigureMedia(builder);
        ConfigureMediaInventory(builder);
        ConfigureStrength(builder);
        ConfigureTraining(builder);
        ConfigureHousePrograms(builder);
        ConfigureNutrition(builder);
        ConfigureCheckIns(builder);
        ConfigureMessaging(builder);
        ConfigureSavedReplies(builder);
        ConfigureMessagingRealtime(builder);
        ConfigurePlatformBilling(builder);
        ConfigureWebsite(builder);
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        ApplyPersistenceRules();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(
        bool acceptAllChangesOnSuccess,
        CancellationToken cancellationToken = default)
    {
        ApplyPersistenceRules();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    private static void ConfigureIdentity(ModelBuilder builder)
    {
        builder.Entity<ApplicationUser>(entity =>
        {
            entity.ToTable("Users", "identity", table => table.HasCheckConstraint(
                "CK_Users_PreferredWeightUnit",
                "\"PreferredWeightUnit\" IN ('Kilogram', 'Pound')"));
            entity.Property(user => user.DisplayName).HasMaxLength(200);
            entity.Property(user => user.PreferredCulture).HasMaxLength(20).HasDefaultValue("en-LB");
            entity.Property(user => user.PreferredThemeMode).HasMaxLength(6).HasDefaultValue("system");
            entity.Property(user => user.PreferredWeightUnit).HasMaxLength(8).HasDefaultValue("Kilogram");
            entity.Property(user => user.CreatedAtUtc).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(user => user.UpdatedAtUtc).HasDefaultValueSql("CURRENT_TIMESTAMP");
        });

        builder.Entity<IdentityRole<Guid>>().ToTable("Roles", "identity");
        builder.Entity<IdentityUserRole<Guid>>().ToTable("UserRoles", "identity");
        builder.Entity<IdentityUserClaim<Guid>>().ToTable("UserClaims", "identity");
        builder.Entity<IdentityUserLogin<Guid>>().ToTable("UserLogins", "identity");
        builder.Entity<IdentityRoleClaim<Guid>>().ToTable("RoleClaims", "identity");
        builder.Entity<IdentityUserToken<Guid>>().ToTable("UserTokens", "identity");
    }

    private static void ConfigureTenancy(ModelBuilder builder)
    {
        builder.Entity<Tenant>(entity =>
        {
            entity.ToTable("Tenants", "tenancy");
            entity.HasKey(tenant => tenant.Id);
            entity.Property(tenant => tenant.Name).HasMaxLength(200).IsRequired();
            entity.Property(tenant => tenant.Slug).HasMaxLength(100).IsRequired();
            entity.Property(tenant => tenant.TimeZoneId)
                .HasMaxLength(100)
                .HasDefaultValue("Asia/Beirut")
                .IsRequired();
            entity.Property(tenant => tenant.DefaultCulture)
                .HasMaxLength(20)
                .HasDefaultValue("en-LB")
                .IsRequired();
            entity.Property(tenant => tenant.DefaultCurrencyCode)
                .HasMaxLength(3)
                .IsFixedLength()
                .HasDefaultValue("USD")
                .IsRequired();
            entity.Property(tenant => tenant.WeekStartsOn)
                .HasConversion<string>()
                .HasMaxLength(16)
                .HasDefaultValue(DayOfWeek.Monday)
                .HasSentinel((DayOfWeek)(-1));
            entity.HasIndex(tenant => tenant.Slug).IsUnique();
            entity.Property(tenant => tenant.BrandColor).HasMaxLength(7);
            entity.Property(tenant => tenant.AccentColor).HasMaxLength(7);
            // The logo is a media asset of this same workspace (MED-013): the key pairs the workspace
            // with the asset, so no row can ever point at another workspace's upload.
            entity.HasOne<MediaAsset>()
                .WithMany()
                .HasForeignKey(tenant => new { tenant.Id, tenant.LogoMediaAssetId })
                .HasPrincipalKey(asset => new { asset.TenantId, asset.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_Tenants_DefaultCurrencyCode",
                    "\"DefaultCurrencyCode\" ~ '^[A-Z]{3}$'");
                // Both brand colours or neither, each only a lower-case #rrggbb (GAM-005): the values
                // are written into style properties, so no other shape may ever be stored.
                table.HasCheckConstraint(
                    "CK_Tenants_Brand",
                    "(\"BrandColor\" IS NULL) = (\"AccentColor\" IS NULL) AND " +
                    "(\"BrandColor\" IS NULL OR \"BrandColor\" ~ '^#[0-9a-f]{6}$') AND " +
                    "(\"AccentColor\" IS NULL OR \"AccentColor\" ~ '^#[0-9a-f]{6}$')");
            });
            ConfigureAuditable(entity);
        });

        builder.Entity<TenantMembership>(entity =>
        {
            entity.ToTable("Memberships", "tenancy");
            entity.HasKey(membership => membership.Id);
            // Tenant-owned dependants use this principal key so a user who exists globally but is not
            // a member of this workspace cannot acquire workspace-scoped rows through direct SQL.
            entity.HasAlternateKey(membership => new { membership.TenantId, membership.UserId });
            entity.Property(membership => membership.Role).HasConversion<string>().HasMaxLength(32);
            entity.Property(membership => membership.Status).HasConversion<string>().HasMaxLength(32);
            entity.HasIndex(membership => new { membership.UserId, membership.Status });
            // One owner per workspace. A removed coach's clients move to "the owner", which is only a
            // well-defined destination while there is exactly one.
            entity.HasIndex(membership => membership.TenantId, "IX_Memberships_TenantId_ActiveOwner")
                .IsUnique()
                .HasFilter("\"Role\" = 'Owner' AND \"Status\" = 'Active'");
            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(membership => membership.TenantId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(membership => membership.UserId)
                .OnDelete(DeleteBehavior.Restrict);
            ConfigureAuditable(entity);
        });
    }

    private void ConfigureClients(ModelBuilder builder)
    {
        builder.Entity<ClientProfile>(entity =>
        {
            entity.ToTable("ClientProfiles", "clients");
            entity.HasKey(client => client.Id);
            entity.HasAlternateKey(client => new { client.TenantId, client.Id });
            entity.Property(client => client.FirstName).HasMaxLength(100).IsRequired();
            entity.Property(client => client.LastName).HasMaxLength(100).IsRequired();
            entity.Property(client => client.Email).HasMaxLength(320).IsRequired();
            entity.Property(client => client.NormalizedEmail).HasMaxLength(320).IsRequired();
            entity.Property(client => client.PhoneNumber).HasMaxLength(32);
            entity.Property(client => client.BirthDate).HasColumnType("date");
            entity.Property(client => client.HeightCentimeters).HasPrecision(6, 2);
            entity.Property(client => client.HeightEnteredValue).HasPrecision(7, 2);
            entity.Property(client => client.HeightEnteredUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(client => client.WorkType).HasMaxLength(200);
            entity.Property(client => client.TrainingBackground).HasMaxLength(4_000);
            entity.Property(client => client.FoodPreferences).HasMaxLength(4_000);
            entity.Property(client => client.FoodAversions).HasMaxLength(4_000);
            entity.Property(client => client.Goals).HasMaxLength(4_000);
            entity.Property(client => client.Allergies).HasMaxLength(4_000);
            entity.Property(client => client.Medications).HasMaxLength(4_000);
            entity.Property(client => client.PreviousInjuries).HasMaxLength(4_000);
            entity.Property(client => client.CoachNotes).HasMaxLength(8_000);
            entity.Property(client => client.OnboardingStatus)
                .HasConversion<string>()
                .HasMaxLength(32)
                .HasDefaultValue(ClientOnboardingStatus.NotStarted)
                .HasSentinel((ClientOnboardingStatus)0);
            // Self-directed is the house's alone (CLI-026); a trigger refuses the mark in any other workspace.
            entity.Property(client => client.IsSelfDirected).HasDefaultValue(false);
            // A trainee's answers (CLI-032, trainee plan CX13a), by name; the days as seven bits, Sunday the lowest.
            entity.Property(client => client.TrainingExperience).HasConversion<string>().HasMaxLength(32);
            entity.Property(client => client.TrainingPlace).HasConversion<string>().HasMaxLength(32);
            entity.Property(client => client.TrainingGoal).HasConversion<string>().HasMaxLength(32);
            entity.Property(client => client.DaysPerWeekNotSure).HasDefaultValue(false);
            entity.Property(client => client.RunFingerprint).HasMaxLength(64);
            // A run's key is unique in the tenant, so a key replayed always finds the one profile that kept it.
            entity.HasIndex(client => new { client.TenantId, client.RunCommandId })
                .IsUnique()
                .HasFilter("\"RunCommandId\" IS NOT NULL");
            // One current profile per person and address. An ended profile no longer counts, so a
            // former client invited back gets a new one beside it (ADR 0027).
            entity.HasIndex(client => new { client.TenantId, client.NormalizedEmail })
                .IsUnique()
                .HasFilter("\"ReleasedAtUtc\" IS NULL");
            entity.HasIndex(client => new { client.TenantId, client.UserId })
                .IsUnique()
                .HasFilter("\"UserId\" IS NOT NULL AND \"ReleasedAtUtc\" IS NULL");
            // The owner's "Former clients" list.
            entity.HasIndex(client => new { client.TenantId, client.ReleasedAtUtc })
                .HasFilter("\"ReleasedAtUtc\" IS NOT NULL");
            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(client => client.TenantId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(client => client.UserId)
                .OnDelete(DeleteBehavior.Restrict);
            // The assigned coach is a member of this same workspace, or nobody while the client waits for a
            // coach (CLI-012). Active Owner/Coach status is a deferred trigger, because it depends on the
            // membership row's current state.
            entity.HasIndex(client => new { client.TenantId, client.AssignedCoachUserId });
            entity.HasOne<TenantMembership>()
                .WithMany()
                .HasForeignKey(client => new { client.TenantId, client.AssignedCoachUserId })
                .HasPrincipalKey(membership => new { membership.TenantId, membership.UserId })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(client =>
                tenantContext.HasTenant && client.TenantId == tenantContext.TenantId);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_ClientProfiles_HeightCentimeters",
                    "\"HeightCentimeters\" IS NULL OR (\"HeightCentimeters\" >= 50 AND \"HeightCentimeters\" <= 300)");
                table.HasCheckConstraint(
                    "CK_ClientProfiles_AverageDailySteps",
                    "\"AverageDailySteps\" IS NULL OR (\"AverageDailySteps\" >= 0 AND \"AverageDailySteps\" <= 100000)");
                table.HasCheckConstraint(
                    "CK_ClientProfiles_CompletedOnboarding",
                    "\"OnboardingStatus\" <> 'Completed' OR \"AnonymisedAtUtc\" IS NOT NULL OR (\"BirthDate\" IS NOT NULL AND \"HeightCentimeters\" IS NOT NULL AND \"Goals\" IS NOT NULL AND \"OnboardingCompletedAtUtc\" IS NOT NULL)");
                // A released record always keeps the Owner as its keeper (ADR 0027), never nobody.
                table.HasCheckConstraint(
                    "CK_ClientProfiles_ReleasedHasKeeper",
                    "\"ReleasedAtUtc\" IS NULL OR \"AssignedCoachUserId\" IS NOT NULL");
                // T1a. A house trainee keeps the date of birth sign-up checked until their account is closed
                // (CLI-024). Added NOT VALID by TraineeSignUpWaitingLine, so a row blanked before it does not stop
                // the migration; every later write of such a row is held to it.
                table.HasCheckConstraint(
                    "CK_ClientProfiles_TraineeBirthDate",
                    "NOT \"IsSelfDirected\" OR \"AnonymisedAtUtc\" IS NOT NULL OR \"BirthDate\" IS NOT NULL");
                // CLI-032 (trainee plan CX13a): a trainee's answers, each from its list, the days two to seven weekdays
                // with their count, the count 2 to 7, and the mark only while neither is kept.
                table.HasCheckConstraint(
                    "CK_ClientProfiles_TrainingExperience",
                    "\"TrainingExperience\" IS NULL OR \"TrainingExperience\" IN ('NeverOrNotForYears', 'UnderAYear', 'OneToThreeYears', 'MoreThanThreeYears')");
                table.HasCheckConstraint(
                    "CK_ClientProfiles_TrainingPlace",
                    "\"TrainingPlace\" IS NULL OR \"TrainingPlace\" IN ('Gym', 'HomeWithDumbbells', 'HomeWithNothing')");
                table.HasCheckConstraint(
                    "CK_ClientProfiles_TrainingGoal",
                    "\"TrainingGoal\" IS NULL OR \"TrainingGoal\" IN ('LoseFat', 'BuildMuscle', 'GetStronger', 'FeelFitter')");
                table.HasCheckConstraint("CK_ClientProfiles_TrainingDays", TrainingDaysSql);
                table.HasCheckConstraint(
                    "CK_ClientProfiles_DaysPerWeek",
                    "\"DaysPerWeek\" IS NULL OR \"DaysPerWeek\" BETWEEN 2 AND 7");
                table.HasCheckConstraint(
                    "CK_ClientProfiles_DaysPerWeekNotSure",
                    "NOT \"DaysPerWeekNotSure\" OR (\"TrainingDays\" IS NULL AND \"DaysPerWeek\" IS NULL)");
                // Every run kept has its key and fingerprint, and the first one kept ended the first run; closing an
                // account empties the fingerprint and keeps the key and the end.
                table.HasCheckConstraint(
                    "CK_ClientProfiles_RunKey",
                    "(\"RunCommandId\" IS NULL) = (\"FirstRunEndedAtUtc\" IS NULL)"
                    + " AND (\"RunFingerprint\" IS NULL OR (\"RunCommandId\" IS NOT NULL AND \"RunFingerprint\" ~ '^[0-9a-f]{64}$'))"
                    + " AND (\"RunCommandId\" IS NULL OR \"RunFingerprint\" IS NOT NULL OR \"AnonymisedAtUtc\" IS NOT NULL)");
                // A coach's client, and a client the house invited, never hold any of it.
                table.HasCheckConstraint("CK_ClientProfiles_AnswersSelfDirected", AnswersSelfDirectedSql);
            });
            ConfigureAuditable(entity);
        });

        builder.Entity<ClientProfileChange>(entity =>
        {
            entity.ToTable("ClientProfileChanges", "clients");
            entity.HasKey(change => change.Id);
            entity.Property(change => change.Source).HasConversion<string>().HasMaxLength(32);
            entity.Property(change => change.ChangedFields).HasMaxLength(1_000).IsRequired();
            entity.HasIndex(change => new { change.TenantId, change.ClientProfileId, change.CreatedAtUtc });
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(change => new { change.TenantId, change.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasQueryFilter(change =>
                tenantContext.HasTenant && change.TenantId == tenantContext.TenantId);
            ConfigureAuditable(entity);
        });

        builder.Entity<ClientCoachAssignment>(entity =>
        {
            entity.ToTable("ClientCoachAssignments", "clients");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Reason).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.Note).HasMaxLength(ClientCoachAssignment.NoteMaximumLength);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.Sequence }).IsUnique();
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<TenantMembership>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.CoachUserId })
                .HasPrincipalKey(membership => new { membership.TenantId, membership.UserId })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<TenantMembership>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.PreviousCoachUserId })
                .HasPrincipalKey(membership => new { membership.TenantId, membership.UserId })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            entity.ToTable(table =>
            {
                // Entry 1 is where a client started and names no predecessor: with a coach, or waiting for one
                // when nobody could take them (an invitation whose coach had left, a house sign-up with no
                // Coach). Every later entry names the coach it replaced, never the one it names: a coach
                // leaving names them and leaves the client waiting (nobody), while a reassignment, a release
                // and a leave always name somebody and may follow a wait (CLI-012). Every term is total, so
                // no NULL lets a row through. A trigger checks that each entry names the coach of the one
                // before it, nobody included.
                table.HasCheckConstraint(
                    "CK_ClientCoachAssignments_Chain",
                    "(\"Sequence\" = 1 AND \"PreviousCoachUserId\" IS NULL AND (\"Reason\" IN ('Invitation', 'SignUp') OR (\"Reason\" = 'Migration' AND \"CoachUserId\" IS NOT NULL))) OR " +
                    "(\"Sequence\" > 1 AND \"PreviousCoachUserId\" IS DISTINCT FROM \"CoachUserId\" AND " +
                    "((\"Reason\" IN ('CoachRemoved', 'CoachResigned') AND \"PreviousCoachUserId\" IS NOT NULL) OR " +
                    "(\"Reason\" IN ('Reassigned', 'Released', 'ClientLeft') AND \"CoachUserId\" IS NOT NULL)))");
            });
            ConfigureAuditable(entity);
        });

        builder.Entity<ClientRelationshipEvent>(entity =>
        {
            entity.ToTable("ClientRelationshipEvents", "clients");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.EventType).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.Reason).HasMaxLength(500).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.OccurredAtUtc });
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            ConfigureAuditable(entity);
        });
    }

    private void ConfigureInvitations(ModelBuilder builder)
    {
        builder.Entity<ClientInvitation>(entity =>
        {
            entity.ToTable("ClientInvitations", "invitations");
            entity.HasKey(invitation => invitation.Id);
            entity.HasAlternateKey(invitation => new { invitation.TenantId, invitation.Id });
            entity.Property(invitation => invitation.Email).HasMaxLength(320).IsRequired();
            entity.Property(invitation => invitation.NormalizedEmail).HasMaxLength(320).IsRequired();
            entity.Property(invitation => invitation.FirstName).HasMaxLength(100).IsRequired();
            entity.Property(invitation => invitation.LastName).HasMaxLength(100).IsRequired();
            entity.Property(invitation => invitation.PhoneNumber).HasMaxLength(32);
            entity.Property(invitation => invitation.BirthDate).HasColumnType("date");
            entity.Property(invitation => invitation.Status).HasConversion<string>().HasMaxLength(32);
            entity.Property(invitation => invitation.Kind)
                .HasConversion<string>()
                .HasMaxLength(16)
                .HasDefaultValue(InvitationKind.Client)
                .HasSentinel((InvitationKind)0);
            entity.HasIndex(invitation => new { invitation.TenantId, invitation.NormalizedEmail })
                .IsUnique()
                .HasFilter("\"Status\" = 'Pending'");
            entity.HasIndex(invitation => new { invitation.TenantId, invitation.AssignedCoachUserId });
            entity.HasOne<TenantMembership>()
                .WithMany()
                .HasForeignKey(invitation => new { invitation.TenantId, invitation.AssignedCoachUserId })
                .HasPrincipalKey(membership => new { membership.TenantId, membership.UserId })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(invitation => invitation.TenantId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(invitation => invitation.AcceptedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(invitation =>
                tenantContext.HasTenant && invitation.TenantId == tenantContext.TenantId);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_ClientInvitations_SendCount",
                    "\"SendCount\" >= 1");
                table.HasCheckConstraint(
                    "CK_ClientInvitations_AcceptedState",
                    "\"Status\" <> 'Accepted' OR (\"AcceptedByUserId\" IS NOT NULL AND \"AcceptedAtUtc\" IS NOT NULL)");
                // A generation starts at 1 and, going forward, only ever moves by exactly one through a
                // deliberate resend. The trigger enforces the transition; this refuses the nonsensical
                // value outright.
                table.HasCheckConstraint(
                    "CK_ClientInvitations_LogicalSendGeneration",
                    "\"LogicalSendGeneration\" >= 1 AND \"LogicalSendGeneration\" <= \"SendCount\"");
                // The invited address and its normalized form must agree. Direct SQL that changes one
                // without the other is how an invitation would quietly point at a different mailbox
                // than the one every uniqueness rule was evaluated against.
                table.HasCheckConstraint(
                    "CK_ClientInvitations_NormalizedEmail",
                    "\"NormalizedEmail\" = upper(\"Email\")");
                // A coach invitation carries no client prefill and nobody to be assigned to.
                table.HasCheckConstraint(
                    "CK_ClientInvitations_Kind",
                    "\"Kind\" = 'Client' OR (\"Kind\" = 'Coach' AND \"AssignedCoachUserId\" IS NULL AND \"PhoneNumber\" IS NULL AND \"BirthDate\" IS NULL)");
            });
            ConfigureAuditable(entity);
        });

    }

    private void ConfigureProgress(ModelBuilder builder)
    {
        builder.Entity<BodyweightObservation>(entity =>
        {
            entity.ToTable("BodyweightObservations", "progress");
            entity.HasKey(observation => observation.Id);
            entity.HasAlternateKey(observation => new { observation.TenantId, observation.Id });
            entity.Property(observation => observation.MeasurementDate).HasColumnType("date");
            entity.Property(observation => observation.ValueKilograms).HasPrecision(7, 3);
            entity.Property(observation => observation.EnteredValue).HasPrecision(8, 3);
            entity.Property(observation => observation.EnteredUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(observation => observation.Source).HasConversion<string>().HasMaxLength(32);
            entity.Property(observation => observation.Status).HasConversion<string>().HasMaxLength(16);

            // Partial on the active predicate: one weight per client per local date holds for current
            // truth, while a voided row keeps its date without reserving it, so the date can be
            // logged again after a mis-dated entry is corrected away from it.
            entity.HasIndex(observation => new
            {
                observation.TenantId,
                observation.ClientProfileId,
                observation.MeasurementDate,
            }).IsUnique().HasFilter("\"IsActive\"");
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(observation => new { observation.TenantId, observation.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(observation =>
                tenantContext.HasTenant && observation.TenantId == tenantContext.TenantId);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_BodyweightObservations_ValueKilograms",
                    "\"ValueKilograms\" >= 20 AND \"ValueKilograms\" <= 500");
                table.HasCheckConstraint(
                    "CK_BodyweightObservations_IsActive",
                    "(\"Status\" = 'Active') = \"IsActive\"");
            });
            ConfigureAuditable(entity);
        });

        builder.Entity<BodyweightObservationVoid>(entity =>
        {
            entity.ToTable("BodyweightObservationVoids", "progress");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.MeasurementDate).HasColumnType("date");
            entity.Property(item => item.ValueKilograms).HasPrecision(7, 3);
            entity.Property(item => item.EnteredValue).HasPrecision(8, 3);
            entity.Property(item => item.EnteredUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Source).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.Reason).HasMaxLength(500).IsRequired();

            // One void per observation, so a voided row can never accumulate conflicting reasons.
            entity.HasIndex(item => new { item.TenantId, item.ObservationId }).IsUnique();
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.VoidedAtUtc });
            entity.HasOne<BodyweightObservation>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ObservationId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<BodyweightObservation>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ReplacementObservationId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_BodyweightObservationVoids_ValueKilograms",
                "\"ValueKilograms\" >= 20 AND \"ValueKilograms\" <= 500"));
            ConfigureAuditable(entity);
        });

        builder.Entity<BodyweightCorrection>(entity =>
        {
            entity.ToTable("BodyweightCorrections", "progress");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.MeasurementDate).HasColumnType("date");
            entity.Property(item => item.ValueKilograms).HasPrecision(7, 3);
            entity.Property(item => item.EnteredValue).HasPrecision(8, 3);
            entity.Property(item => item.EnteredUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Source).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.Reason).HasMaxLength(500).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.ObservationId, item.SupersededAtUtc });
            entity.HasOne<BodyweightObservation>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ObservationId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_BodyweightCorrections_ValueKilograms",
                "\"ValueKilograms\" >= 20 AND \"ValueKilograms\" <= 500"));
            ConfigureAuditable(entity);
        });

        builder.Entity<StartingWeight>(entity =>
        {
            entity.ToTable("StartingWeights", "progress");
            entity.HasKey(item => item.Id);
            entity.HasAlternateKey(item => new { item.TenantId, item.ClientProfileId, item.Id });
            entity.Property(item => item.MeasurementDate).HasColumnType("date");
            entity.Property(item => item.ValueKilograms).HasPrecision(7, 3);
            entity.Property(item => item.EnteredValue).HasPrecision(8, 3);
            entity.Property(item => item.EnteredUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Origin).HasConversion<string>().HasMaxLength(16);

            // One start per profile; a returning client's new profile has its own (CLI-016).
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId }).IsUnique();
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_StartingWeights_ValueKilograms",
                    "\"ValueKilograms\" >= 20 AND \"ValueKilograms\" <= 500");
                table.HasCheckConstraint(
                    "CK_StartingWeights_EnteredUnit",
                    "\"EnteredUnit\" IN ('Kilogram', 'Pound')");
                table.HasCheckConstraint(
                    "CK_StartingWeights_Origin",
                    "\"Origin\" IN ('Intake', 'FirstWeighIn')");
            });
            ConfigureAuditable(entity);
        });

        builder.Entity<StartingWeightCorrection>(entity =>
        {
            entity.ToTable("StartingWeightCorrections", "progress");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.MeasurementDate).HasColumnType("date");
            entity.Property(item => item.ValueKilograms).HasPrecision(7, 3);
            entity.Property(item => item.EnteredValue).HasPrecision(8, 3);
            entity.Property(item => item.EnteredUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Reason).HasMaxLength(500).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.StartingWeightId, item.SupersededAtUtc });
            // A correction names its start's own workspace and profile, never another's.
            entity.HasOne<StartingWeight>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId, item.StartingWeightId })
                .HasPrincipalKey(item => new { item.TenantId, item.ClientProfileId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            entity.ToTable(table => table.HasCheckConstraint(
                "CK_StartingWeightCorrections_ValueKilograms",
                "\"ValueKilograms\" >= 20 AND \"ValueKilograms\" <= 500"));
            ConfigureAuditable(entity);
        });

        builder.Entity<BodyMeasurement>(entity =>
        {
            entity.ToTable("BodyMeasurements", "progress");
            entity.HasKey(item => item.Id);
            entity.HasAlternateKey(item => new { item.TenantId, item.Id });
            entity.Property(item => item.MeasurementDate).HasColumnType("date");
            entity.Property(item => item.MeasurementType).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.CanonicalValue).HasPrecision(7, 3);
            entity.Property(item => item.EnteredValue).HasPrecision(8, 3);
            entity.Property(item => item.EnteredUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Source).HasConversion<string>().HasMaxLength(16);
            entity.HasIndex(item => new
            {
                item.TenantId,
                item.ClientProfileId,
                item.MeasurementDate,
                item.MeasurementType,
            }).IsUnique();
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_BodyMeasurements_CanonicalValue",
                    "(\"MeasurementType\" = 'BodyFatPercentage' AND \"CanonicalValue\" BETWEEN 1 AND 75) OR " +
                    "(\"MeasurementType\" <> 'BodyFatPercentage' AND \"CanonicalValue\" BETWEEN 10 AND 300)");
                table.HasCheckConstraint(
                    "CK_BodyMeasurements_EnteredUnit",
                    "(\"MeasurementType\" = 'BodyFatPercentage' AND \"EnteredUnit\" = 'Percent') OR " +
                    "(\"MeasurementType\" <> 'BodyFatPercentage' AND \"EnteredUnit\" IN ('Centimetre', 'Inch'))");
            });
            ConfigureAuditable(entity);
        });

        builder.Entity<BodyMeasurementCorrection>(entity =>
        {
            entity.ToTable("BodyMeasurementCorrections", "progress");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.MeasurementDate).HasColumnType("date");
            entity.Property(item => item.MeasurementType).HasConversion<string>().HasMaxLength(32);
            entity.Property(item => item.CanonicalValue).HasPrecision(7, 3);
            entity.Property(item => item.EnteredValue).HasPrecision(8, 3);
            entity.Property(item => item.EnteredUnit).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Source).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Reason).HasMaxLength(500).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.MeasurementId, item.SupersededAtUtc });
            entity.HasOne<BodyMeasurement>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MeasurementId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(item => new { item.TenantId, item.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_BodyMeasurementCorrections_CanonicalValue",
                    "(\"MeasurementType\" = 'BodyFatPercentage' AND \"CanonicalValue\" BETWEEN 1 AND 75) OR " +
                    "(\"MeasurementType\" <> 'BodyFatPercentage' AND \"CanonicalValue\" BETWEEN 10 AND 300)");
                table.HasCheckConstraint(
                    "CK_BodyMeasurementCorrections_EnteredUnit",
                    "(\"MeasurementType\" = 'BodyFatPercentage' AND \"EnteredUnit\" = 'Percent') OR " +
                    "(\"MeasurementType\" <> 'BodyFatPercentage' AND \"EnteredUnit\" IN ('Centimetre', 'Inch'))");
            });
            ConfigureAuditable(entity);
        });

        builder.Entity<ProgressPhoto>(entity =>
        {
            entity.ToTable("ProgressPhotos", "progress");
            entity.HasKey(item => item.Id);
            entity.HasAlternateKey(item => new { item.TenantId, item.Id });
            // What a photo export points at (PRG-013): the photo with its client and pose, so the database
            // itself refuses an export of another client's photo or of two poses.
            entity.HasAlternateKey(item => new { item.TenantId, item.ClientProfileId, item.Pose, item.Id });
            entity.Property(item => item.PhotoDate).HasColumnType("date");
            entity.Property(item => item.Pose).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Status).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Source).HasConversion<string>().HasMaxLength(16);
            // One ACTIVE photo per client, date and pose: a removed photo keeps its row but frees its
            // slot, so a wrong shot can be retaken the same day (PRG-012, as PRG-011 frees a voided date).
            entity.HasIndex(item => new
            {
                item.TenantId,
                item.ClientProfileId,
                item.PhotoDate,
                item.Pose,
            })
                .IsUnique()
                .HasFilter("\"Status\" = 'Active'")
                .HasDatabaseName(DatabaseConstraintNames.OneProgressPhotoPerDateAndPose);
            entity.HasIndex(item => new { item.TenantId, item.MediaAssetId }).IsUnique();
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<MediaAsset>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.MediaAssetId })
                .HasPrincipalKey(asset => new { asset.TenantId, asset.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            ConfigureAuditable(entity);
        });

        builder.Entity<ProgressPhotoRemoval>(entity =>
        {
            entity.ToTable("ProgressPhotoRemovals", "progress");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.PhotoDate).HasColumnType("date");
            entity.Property(item => item.Pose).HasConversion<string>().HasMaxLength(16);
            entity.Property(item => item.Reason).HasMaxLength(500).IsRequired();
            entity.HasIndex(item => new { item.TenantId, item.ProgressPhotoId, item.RemovedAtUtc });
            entity.HasOne<ProgressPhoto>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ProgressPhotoId })
                .HasPrincipalKey(photo => new { photo.TenantId, photo.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            ConfigureAuditable(entity);
        });

        // A before-and-after a client made (R6.1b, PRG-013): who, when and which two photos, never the
        // picture. Both photos are the record's own client's, in its pose (the composite keys); the insert
        // trigger checks they are active and in order, and the rows are append-only.
        builder.Entity<ProgressPhotoExport>(entity =>
        {
            entity.ToTable("ProgressPhotoExports", "progress", table =>
                table.HasCheckConstraint(
                    "CK_ProgressPhotoExports_TwoPhotos",
                    "\"BeforePhotoId\" <> \"AfterPhotoId\""));
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Pose).HasConversion<string>().HasMaxLength(16);
            entity.HasIndex(item => new { item.TenantId, item.ClientProfileId, item.ExportedAtUtc });
            entity.HasOne<ProgressPhoto>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId, item.Pose, item.BeforePhotoId })
                .HasPrincipalKey(photo => new { photo.TenantId, photo.ClientProfileId, photo.Pose, photo.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ProgressPhoto>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId, item.Pose, item.AfterPhotoId })
                .HasPrincipalKey(photo => new { photo.TenantId, photo.ClientProfileId, photo.Pose, photo.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ClientProfile>()
                .WithMany()
                .HasForeignKey(item => new { item.TenantId, item.ClientProfileId })
                .HasPrincipalKey(client => new { client.TenantId, client.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(item =>
                tenantContext.HasTenant && item.TenantId == tenantContext.TenantId);
            ConfigureAuditable(entity);
        });
    }

    private static void ConfigureAuditable<TEntity>(
        Microsoft.EntityFrameworkCore.Metadata.Builders.EntityTypeBuilder<TEntity> entity)
        where TEntity : AuditableEntity
    {
        entity.Property(item => item.CreatedAtUtc).HasDefaultValueSql("CURRENT_TIMESTAMP");
        entity.Property(item => item.UpdatedAtUtc).HasDefaultValueSql("CURRENT_TIMESTAMP");
        entity.Property(item => item.Version).IsRowVersion();
    }

    private void ApplyPersistenceRules()
    {
        RejectContactRequestFactMutations();
        RejectAppendOnlyMutations<PaymentRecord>("Payment records are append-only.");
        RejectAppendOnlyMutations<OfferPriceChange>("Price changes are append-only.");
        RejectCoverageMutations();
        RejectAppendOnlyMutations<ClientProfileChange>("Client profile change history is append-only.");
        RejectAppendOnlyMutations<ClientRelationshipEvent>("Client relationship events are append-only.");
        RejectAppendOnlyMutations<ClientCoachAssignment>("Client coach assignment history is append-only.");
        RejectAppendOnlyMutations<LegalConsentAcceptance>("Legal consent acceptances are append-only.");
        RejectAppendOnlyMutations<AccountClosure>("Account closures are append-only.");
        RejectAppendOnlyMutations<HouseProgramStart>("Programs started from the house's list are append-only.");
        RejectAppendOnlyMutations<TraineeOfferAnswer>("Answers to TB Gym's offers are append-only.");
        RejectLegalDocumentWordChanges();
        RejectCoachCertificateLineMutations();
        RejectAppendOnlyMutations<StrengthMaxRecord>("Strength max history is append-only.");
        RejectAppendOnlyMutations<MesocycleWorkingMaxSnapshot>("Working-max snapshots are append-only.");
        RejectAppendOnlyMutations<WorkingMaxUpdate>("Training max updates are append-only.");
        RejectAppendOnlyMutations<WorkingMaxKeep>("Kept training maxes are append-only.");
        RejectAppendOnlyMutations<WorkoutNote>("Workout notes are append-only.");
        RejectAppendOnlyMutations<WorkoutSetCommand>("Spent set keys are append-only.");
        RejectAppendOnlyMutations<ProgressionApplication>("Progression applications are append-only.");
        RejectAppendOnlyMutations<ProgramEdit>("Program edits are append-only.");
        RejectAppendOnlyMutations<LiftWeightApplication>("Applied weights are append-only.");
        RejectAppendOnlyMutations<MesocycleLifecycleEvent>("Mesocycle lifecycle events are append-only.");
        RejectAppendOnlyMutations<ProgramExerciseInstruction>("A program's copy of how to do an exercise never changes (TRN-012).");
        RejectAppendOnlyMutations<FoodItemVersion>("Food item versions are immutable.");
        RejectAppendOnlyMutations<CookingFactorRecord>("Cooking factors are versioned and immutable.");
        RejectAppendOnlyMutations<NutritionCalculationSnapshot>("Nutrition calculation snapshots are append-only.");
        RejectAppendOnlyMutations<MacroOverrideAudit>("Macro override audits are append-only.");
        RejectAppendOnlyMutations<DailyNutritionCustomFood>("Custom food entries are append-only.");
        RejectAppendOnlyMutations<DailyNutritionCustomFoodReversal>("Custom food reversals are append-only.");
        RejectAppendOnlyMutations<AllergenConflictRecord>("Allergen conflict records are append-only.");
        RejectAppendOnlyMutations<ClientNutritionPlanRecipe>("A client's recipe copy never changes (NUT-006).");
        RejectAppendOnlyMutations<ClientNutritionPlanRecipeIngredient>("A client's recipe copy never changes (NUT-006).");
        RejectAppendOnlyMutations<BodyweightCorrection>("Bodyweight correction history is append-only.");
        RejectAppendOnlyMutations<BodyweightObservationVoid>("Bodyweight void history is append-only.");
        RejectAppendOnlyMutations<StartingWeightCorrection>("Starting weight correction history is append-only.");
        RejectAppendOnlyMutations<BodyMeasurementCorrection>("Body measurement correction history is append-only.");

        // Platform billing (ADR 0028). A plan version, an issued invoice, a void and a payment are facts
        // that are never rewritten; a correction is a void plus a new invoice. Database triggers are the
        // guarantee; these name the mistake in the code path that made it.
        RejectAppendOnlyMutations<PlatformPricePlan>("Price plan versions are immutable; publish a new version.");
        RejectAppendOnlyMutations<PlatformInvoice>("Issued invoices are immutable; void and reissue instead.");
        RejectAppendOnlyMutations<PlatformInvoiceVoid>("Invoice voids are append-only.");
        RejectAppendOnlyMutations<PlatformPayment>("Platform payments are append-only.");
        RejectAppendOnlyMutations<FoundingTerms>("Founding badge terms are immutable; publish a new version.");
        RejectAppendOnlyMutations<HouseSettingChange>("House setting changes are append-only; record a new change.");
        if (ChangeTracker.Entries<MembershipStatusChange>().Any(item => item.State != EntityState.Unchanged))
        {
            throw new InvalidOperationException("Membership history is written by the database, never by the application.");
        }

        if (ChangeTracker.Entries<EnrollmentStatusChange>().Any(item => item.State != EntityState.Unchanged))
        {
            throw new InvalidOperationException("Enrollment history is written by the database, never by the application.");
        }

        // A set's old numbers are kept by its own trigger when it is corrected (ADR 0042), never written here.
        if (ChangeTracker.Entries<WorkoutSetCorrection>().Any(item => item.State != EntityState.Unchanged))
        {
            throw new InvalidOperationException("Set corrections are written by the database, never by the application.");
        }

        if (ChangeTracker.Entries<WorkspaceDiscount>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException("Discounts are never deleted; revoke one instead.");
        }

        foreach (var entry in ChangeTracker.Entries<WorkspaceDiscount>().Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<DateTimeOffset?>(nameof(WorkspaceDiscount.RevokedAtUtc)) is not null ||
                entry.Properties.Any(property =>
                    property.IsModified &&
                    property.Metadata.Name is not (nameof(WorkspaceDiscount.RevokedAtUtc)
                        or nameof(WorkspaceDiscount.RevokedByUserId)
                        or nameof(WorkspaceDiscount.UpdatedAtUtc)
                        or nameof(WorkspaceDiscount.UpdatedByUserId))))
            {
                throw new InvalidOperationException("A discount is never edited; it can only be revoked, once.");
            }
        }

        // Extra included clients (notes plan N11a) follow the discount's rule: revoked once, never edited.
        if (ChangeTracker.Entries<IncludedClientGrant>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException("Extra included clients are never deleted; revoke the grant instead.");
        }

        foreach (var entry in ChangeTracker.Entries<IncludedClientGrant>().Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<DateTimeOffset?>(nameof(IncludedClientGrant.RevokedAtUtc)) is not null ||
                entry.Properties.Any(property =>
                    property.IsModified &&
                    property.Metadata.Name is not (nameof(IncludedClientGrant.RevokedAtUtc)
                        or nameof(IncludedClientGrant.RevokedByUserId)
                        or nameof(IncludedClientGrant.UpdatedAtUtc)
                        or nameof(IncludedClientGrant.UpdatedByUserId))))
            {
                throw new InvalidOperationException("A grant of extra included clients is never edited; it can only be revoked, once.");
            }
        }

        RejectFoundingStatusMutations();

        if (ChangeTracker.Entries<BodyweightObservation>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException("Bodyweight observations cannot be deleted; corrections preserve history.");
        }

        if (ChangeTracker.Entries<StartingWeight>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException("A starting weight is never deleted; a correction keeps the old value.");
        }

        if (ChangeTracker.Entries<BodyMeasurement>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException("Body measurements cannot be deleted; corrections preserve history.");
        }

        RejectAppendOnlyMutations<ProgressPhotoRemoval>("Progress photo removal history is append-only.");
        RejectAppendOnlyMutations<ProgressPhotoExport>("Progress photo exports are append-only.");

        if (ChangeTracker.Entries<ProgressPhoto>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException("Progress photos cannot be deleted; removal preserves history.");
        }

        RejectAppendOnlyMutations<CheckInLifecycleEvent>("Check-in lifecycle events are append-only.");

        if (ChangeTracker.Entries<CheckInAssignment>().Any(item => item.State is EntityState.Modified or EntityState.Deleted))
        {
            throw new InvalidOperationException(
                "A check-in assignment records what a client was asked and cannot be changed or deleted.");
        }

        // A published version is frozen. The database trigger is the guarantee, because a migration or
        // a future background job would not pass through the domain; this catches the mistake earlier
        // and with a message that names the intended operation.
        foreach (var entry in ChangeTracker.Entries<CheckInFormVersion>()
                     .Where(item => item.State is EntityState.Modified or EntityState.Deleted))
        {
            if (entry.State == EntityState.Deleted ||
                entry.OriginalValues.GetValue<CheckInFormVersionStatus>(nameof(CheckInFormVersion.Status))
                    == CheckInFormVersionStatus.Published)
            {
                throw new InvalidOperationException(
                    "A published check-in form version is immutable; derive a new draft version instead.");
            }
        }

        RejectAppendOnlyMutations<CheckInResponseEvent>("Check-in response events are append-only.");

        // Notification consent evidence and spent preference keys. A withdrawal appends a row; it
        // never rewrites the grant it withdraws, because the question a consent record has to answer
        // afterwards is what was true at a given moment and not what is true now. Database triggers
        // are the guarantee; these catch the mistake in the code path that made it.
        RejectAppendOnlyMutations<NotificationConsentEvent>("Notification consent evidence is append-only.");
        RejectAppendOnlyMutations<NotificationPreferenceCommandRecord>(
            "Notification preference command records are append-only.");

        // What a provider said, and which mailboxes stopped accepting mail because of it. A later
        // event never rewrites an earlier one — the facts it establishes accumulate write-once on the
        // provider message instead — and a suppression is never edited or cleared by this
        // application, because a control that un-suppresses a mailbox needs its own decision about
        // who may press it.
        RejectAppendOnlyMutations<NotificationProviderEvent>("Provider event evidence is append-only.");
        RejectAppendOnlyMutations<NotificationEmailSuppression>(
            "Email suppressions are append-only; there is no override or clearing surface.");

        if (ChangeTracker.Entries<NotificationProviderMessage>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException(
                "Provider message relationships are never deleted; they are what a provider event resolves through.");
        }

        // Action-mail evidence. An issued invitation token is a fact about a credential that may be
        // sitting in somebody's mailbox right now, so the row is written once and afterwards only ever
        // gains one of two write-once facts: that it was revoked, or that it was redeemed. Database
        // triggers are the guarantee; these catch the mistake in the code path that made it, with a
        // message that names the intended operation.
        if (ChangeTracker.Entries<InvitationTokenIssue>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException(
                "Issued invitation tokens are never deleted; revocation and redemption are recorded state.");
        }

        foreach (var entry in ChangeTracker.Entries<InvitationTokenIssue>()
                     .Where(item => item.State == EntityState.Modified))
        {
            if (entry.Property(item => item.TokenHash).IsModified ||
                entry.Property(item => item.TenantId).IsModified ||
                entry.Property(item => item.InvitationId).IsModified ||
                entry.Property(item => item.LogicalSendGeneration).IsModified ||
                entry.Property(item => item.ActionMailRequestId).IsModified ||
                entry.Property(item => item.ActionMailAttemptId).IsModified ||
                entry.Property(item => item.AttemptNumber).IsModified ||
                entry.Property(item => item.IssuedAtUtc).IsModified ||
                entry.Property(item => item.ExpiresAtUtc).IsModified)
            {
                throw new InvalidOperationException(
                    "Issued invitation token evidence is immutable; only revocation and redemption may be recorded.");
            }

            if (entry.OriginalValues.GetValue<DateTimeOffset?>(nameof(InvitationTokenIssue.RevokedAtUtc)) is not null &&
                entry.Property(item => item.RevokedAtUtc).IsModified)
            {
                throw new InvalidOperationException("An invitation token revocation is recorded once.");
            }

            if (entry.OriginalValues.GetValue<DateTimeOffset?>(nameof(InvitationTokenIssue.RedeemedAtUtc)) is not null &&
                entry.Property(item => item.RedeemedAtUtc).IsModified)
            {
                throw new InvalidOperationException("An invitation token is single-use.");
            }
        }

        // Action-mail request state and attempt history explain afterwards why a confirmation, a reset
        // or an invitation did or did not reach somebody. Neither is ever deleted, and a completed
        // attempt is a historical fact rather than a row to correct.
        if (ChangeTracker.Entries<AccountActionMailRequest>().Any(item => item.State == EntityState.Deleted) ||
            ChangeTracker.Entries<AccountActionMailAttempt>().Any(item => item.State == EntityState.Deleted) ||
            ChangeTracker.Entries<InvitationActionMailRequest>().Any(item => item.State == EntityState.Deleted) ||
            ChangeTracker.Entries<InvitationActionMailAttempt>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException(
                "Action mail request state and attempt history are never deleted; a terminal outcome is recorded state.");
        }

        foreach (var entry in ChangeTracker.Entries<AccountActionMailAttempt>()
                     .Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<ActionMailAttemptOutcome>(nameof(AccountActionMailAttempt.Outcome))
                != ActionMailAttemptOutcome.Started)
            {
                throw new InvalidOperationException("A completed account action mail attempt is immutable.");
            }
        }

        foreach (var entry in ChangeTracker.Entries<InvitationActionMailAttempt>()
                     .Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<InvitationActionMailOutcome>(nameof(InvitationActionMailAttempt.Outcome))
                != InvitationActionMailOutcome.Started)
            {
                throw new InvalidOperationException("A completed invitation action mail attempt is immutable.");
            }
        }

        // A logical-send generation moves by exactly one, only forward, and only through a deliberate
        // resend. A skipped generation would orphan tokens that are still in mailboxes; a repeated one
        // would resurrect links a coach deliberately killed.
        foreach (var entry in ChangeTracker.Entries<ClientInvitation>()
                     .Where(item => item.State == EntityState.Modified))
        {
            var previous = entry.OriginalValues.GetValue<int>(nameof(ClientInvitation.LogicalSendGeneration));
            var current = entry.Entity.LogicalSendGeneration;
            if (current != previous && current != previous + 1)
            {
                throw new InvalidOperationException(
                    "An invitation logical-send generation advances by exactly one deliberate resend at a time.");
            }
        }

        // Delivery history. A channel delivery's terminal outcome and its attempts are what explain
        // afterwards why somebody was or was not told something.
        if (ChangeTracker.Entries<NotificationChannelDelivery>().Any(item => item.State == EntityState.Deleted) ||
            ChangeTracker.Entries<NotificationDeliveryAttempt>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException(
                "Channel delivery state and attempt history are never deleted; a terminal outcome is recorded state.");
        }

        // A completed attempt is a historical fact. Rewriting one is how a dead letter turns into a
        // success nobody can contradict afterwards.
        foreach (var entry in ChangeTracker.Entries<NotificationDeliveryAttempt>()
                     .Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<NotificationDeliveryOutcome>(nameof(NotificationDeliveryAttempt.Outcome))
                != NotificationDeliveryOutcome.Started)
            {
                throw new InvalidOperationException("A completed notification delivery attempt is immutable.");
            }
        }

        // Messaging history. A revision is what a message said at one point, a deletion event is the
        // fact that somebody removed it, and a command record is a spent idempotency key: all three
        // are written once and never rewritten. Database triggers are the guarantee; these catch the
        // mistake in the code path that made it, with a message that names the intended operation.
        RejectAppendOnlyMutations<MessageRevision>("Message revisions are immutable.");
        RejectAppendOnlyMutations<MessageDeletionEvent>("Message deletion events are append-only.");
        RejectAppendOnlyMutations<MessagingCommandRecord>("Messaging command records are append-only.");

        // Realtime delivery history. A realtime event is what happened; an acknowledgement is that
        // somebody's application accepted it. Neither is ever rewritten or removed, because the two
        // things they are used for afterwards — resuming a client from a cursor, and explaining why
        // a message was or was not delivered — both depend on the record being complete.
        RejectAppendOnlyMutations<MessagingRealtimeEvent>("Realtime messaging events are immutable.");
        RejectAppendOnlyMutations<MessagingRealtimeAcknowledgement>(
            "Realtime acknowledgements are append-only.");

        if (ChangeTracker.Entries<MessagingRealtimeRecipient>().Any(item => item.State == EntityState.Deleted) ||
            ChangeTracker.Entries<MessagingRealtimeAttempt>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException(
                "Realtime publication state and attempt history are never deleted; a terminal outcome is recorded state.");
        }

        // A completed attempt is a historical fact. Rewriting one is how a dead letter turns into a
        // success nobody can contradict afterwards.
        foreach (var entry in ChangeTracker.Entries<MessagingRealtimeAttempt>()
                     .Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<MessagingRealtimeOutcome>(nameof(MessagingRealtimeAttempt.Outcome))
                != MessagingRealtimeOutcome.Started)
            {
                throw new InvalidOperationException("A completed realtime attempt is immutable.");
            }
        }

        if (ChangeTracker.Entries<Conversation>().Any(item => item.State == EntityState.Deleted) ||
            ChangeTracker.Entries<ConversationParticipant>().Any(item => item.State == EntityState.Deleted) ||
            ChangeTracker.Entries<Message>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException(
                "Conversations, participants and messages are never deleted; removal is recorded state.");
        }

        // Removal is one-way. Restoring a message would republish something somebody deliberately
        // took back, or reverse a moderation without any record that it was reversed.
        foreach (var entry in ChangeTracker.Entries<Message>().Where(item => item.State == EntityState.Modified))
        {
            var wasDeleted = entry.OriginalValues.GetValue<DateTimeOffset?>(nameof(Message.DeletedAtUtc));
            if (wasDeleted is null)
            {
                continue;
            }

            if (entry.Entity.DeletedAtUtc is null)
            {
                throw new InvalidOperationException("A removed message cannot be restored.");
            }

            if (entry.Property(item => item.CurrentRevisionNumber).IsModified)
            {
                throw new InvalidOperationException("A removed message cannot be edited.");
            }
        }

        // A cursor is one participant's own progress and only ever moves forward.
        foreach (var entry in ChangeTracker.Entries<ConversationParticipant>()
                     .Where(item => item.State == EntityState.Modified))
        {
            if (entry.Entity.LastReadSequence <
                entry.OriginalValues.GetValue<long>(nameof(ConversationParticipant.LastReadSequence)))
            {
                throw new InvalidOperationException("A conversation read cursor cannot move backwards.");
            }
        }

        // A rendered notification is a historical snapshot of what somebody was told. Only read
        // state may change after it is written, and it is never removed.
        if (ChangeTracker.Entries<Notification>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException("Notifications are never deleted.");
        }

        foreach (var entry in ChangeTracker.Entries<Notification>()
                     .Where(item => item.State == EntityState.Modified))
        {
            if (entry.Property(item => item.Title).IsModified ||
                entry.Property(item => item.Body).IsModified ||
                entry.Property(item => item.TargetWeeks).IsModified ||
                entry.Property(item => item.TemplateKey).IsModified ||
                entry.Property(item => item.TemplateVersion).IsModified ||
                entry.Property(item => item.Culture).IsModified ||
                entry.Property(item => item.Kind).IsModified ||
                entry.Property(item => item.RecipientUserId).IsModified ||
                entry.Property(item => item.SourceOutboxItemId).IsModified)
            {
                throw new InvalidOperationException(
                    "A delivered notification is a snapshot; only its read state can change.");
            }
        }

        if (ChangeTracker.Entries<CheckInResponse>().Any(item => item.State == EntityState.Deleted))
        {
            throw new InvalidOperationException(
                "A check-in response records what a client answered and cannot be deleted.");
        }

        // A submitted response is frozen, and so is everything beneath it. The database trigger is the
        // guarantee; this catches the mistake in the code path that made it, with a message that says
        // which response refused.
        foreach (var entry in ChangeTracker.Entries<CheckInResponse>()
                     .Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<CheckInResponseStatus>(nameof(CheckInResponse.Status))
                == CheckInResponseStatus.Reviewed)
            {
                throw new InvalidOperationException("A reviewed check-in response is immutable.");
            }
        }

        if (ChangeTracker.Entries<CheckInAnswer>().Any(IsAnswerOfFrozenResponse) ||
            ChangeTracker.Entries<CheckInAnswerChoice>().Any(IsChoiceOfFrozenAnswer))
        {
            throw new InvalidOperationException(
                "A submitted check-in response is frozen; its answers can no longer be changed.");
        }

        foreach (var entry in ChangeTracker.Entries<RecipeVersion>().Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<PublicationStatus>(nameof(RecipeVersion.Status)) == PublicationStatus.Published)
            {
                throw new InvalidOperationException("Published recipe versions are immutable.");
            }
        }

        foreach (var entry in ChangeTracker.Entries<MealPlanTemplateVersion>().Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<PublicationStatus>(nameof(MealPlanTemplateVersion.Status)) == PublicationStatus.Published)
            {
                throw new InvalidOperationException("Published meal-plan versions are immutable.");
            }
        }

        foreach (var entry in ChangeTracker.Entries<DailyNutritionLog>().Where(item => item.State == EntityState.Modified))
        {
            if (entry.OriginalValues.GetValue<DailyNutritionLogStatus>(nameof(DailyNutritionLog.Status)) == DailyNutritionLogStatus.Completed)
            {
                throw new InvalidOperationException("Completed daily nutrition logs are immutable.");
            }
        }

        foreach (var entry in ChangeTracker.Entries<ProductOffer>().Where(item => item.State == EntityState.Modified))
        {
            if (entry.Property(item => item.PriceAmount).IsModified ||
                entry.Property(item => item.PriceCurrency).IsModified ||
                entry.Property(item => item.DurationCount).IsModified ||
                entry.Property(item => item.DurationUnit).IsModified ||
                entry.Property(item => item.BillingModel).IsModified)
            {
                throw new InvalidOperationException("Published offer terms are immutable; create a new offer instead.");
            }
        }

        foreach (var entry in ChangeTracker.Entries<ClientEnrollment>().Where(item => item.State == EntityState.Modified))
        {
            if (entry.Property(item => item.ProductId).IsModified ||
                entry.Property(item => item.OfferId).IsModified ||
                entry.Property(item => item.PriceAmount).IsModified ||
                entry.Property(item => item.PriceCurrency).IsModified ||
                entry.Property(item => item.StartDate).IsModified ||
                entry.Property(item => item.EndDateExclusive).IsModified ||
                entry.Property(item => item.HouseTier).IsModified)
            {
                throw new InvalidOperationException("Enrollment commercial snapshots are immutable.");
            }
        }

        foreach (var entry in ChangeTracker.Entries<CoachingProduct>().Where(item => item.State == EntityState.Modified))
        {
            if (entry.Property(item => item.HouseTier).IsModified)
            {
                throw new InvalidOperationException("A plan's house tier never changes (SUB-019).");
            }
        }

        var now = clock.UtcNow;
        var userId = currentUser.UserId;

        foreach (var entry in ChangeTracker.Entries<AuditableEntity>())
        {
            if (entry.State == EntityState.Added)
            {
                entry.Entity.StampCreation(now, userId);
            }
            else if (entry.State == EntityState.Modified)
            {
                entry.Entity.StampUpdate(now, userId);
            }
        }

        foreach (var entry in ChangeTracker.Entries<ITenantOwnedEntity>()
                     .Where(item => item.State is EntityState.Added or EntityState.Modified or EntityState.Deleted))
        {
            if (!tenantContext.HasTenant || entry.Entity.TenantId != tenantContext.TenantId)
            {
                throw new InvalidOperationException("A tenant-owned record cannot be written outside the active tenant scope.");
            }
        }
    }

    /// <summary>
    /// A founding status (notes plan N3a) is never deleted and its mark never changes; the badge's earned
    /// facts are written once, the owner's switch changes while it is open, and ending is written once,
    /// after which nothing changes. The trigger is the guarantee; this names the mistake in the code path
    /// that made it.
    /// </summary>
    private void RejectFoundingStatusMutations()
    {
        foreach (var entry in ChangeTracker.Entries<FoundingStatus>())
        {
            if (entry.State == EntityState.Deleted)
            {
                throw new InvalidOperationException("Founding statuses are never deleted; end one instead.");
            }

            if (entry.State != EntityState.Modified)
            {
                continue;
            }

            var wasEarned = entry.OriginalValues.GetValue<DateOnly?>(nameof(FoundingStatus.EarnedOn)) is not null;
            if (entry.OriginalValues.GetValue<DateTimeOffset?>(nameof(FoundingStatus.EndedAtUtc)) is not null ||
                entry.Properties.Any(property =>
                    property.IsModified &&
                    property.Metadata.Name switch
                    {
                        nameof(FoundingStatus.EarnedOn)
                            or nameof(FoundingStatus.EarnedUnderTermsVersion)
                            or nameof(FoundingStatus.EarnedClientCount)
                            or nameof(FoundingStatus.EarnedUnderRule) => wasEarned,
                        nameof(FoundingStatus.BadgeHidden)
                            or nameof(FoundingStatus.EndedAtUtc)
                            or nameof(FoundingStatus.EndedByUserId)
                            or nameof(FoundingStatus.EndReason)
                            or nameof(FoundingStatus.UpdatedAtUtc)
                            or nameof(FoundingStatus.UpdatedByUserId) => false,
                        _ => true,
                    }))
            {
                throw new InvalidOperationException(
                    "A founding status is never edited: its badge is recorded once, and it can only be ended, once.");
            }
        }
    }

    private void RejectAppendOnlyMutations<TEntity>(string message)
        where TEntity : class
    {
        if (ChangeTracker.Entries<TEntity>().Any(item => item.State is EntityState.Modified or EntityState.Deleted))
        {
            throw new InvalidOperationException(message);
        }
    }

    /// <summary>
    /// A client's paid coverage rows (SEC-5) are never deleted or re-dated; cancelling their plan releases the
    /// overlap lock, true to false, and that is the one change. The trigger is the guarantee; this names the
    /// mistake in the code path that made it.
    /// </summary>
    private void RejectCoverageMutations()
    {
        foreach (var entry in ChangeTracker.Entries<EnrollmentEntitlement>())
        {
            if (entry.State == EntityState.Deleted ||
                (entry.State == EntityState.Modified &&
                 (entry.Properties.Any(property =>
                      property.IsModified &&
                      property.Metadata.Name is not (nameof(EnrollmentEntitlement.BlocksOverlap)
                          or nameof(EnrollmentEntitlement.UpdatedAtUtc)
                          or nameof(EnrollmentEntitlement.UpdatedByUserId))) ||
                  entry.Entity.BlocksOverlap)))
            {
                throw new InvalidOperationException(
                    "Enrollment coverage is append-only; cancelling its plan only releases the overlap lock.");
            }
        }
    }

    /// <summary>
    /// A legal document version's words are what people accepted (CLI-010): once stored, only its publishing
    /// and its retiring are written, and a published version is never deleted. The trigger is the guarantee;
    /// this names the mistake in the code path that made it.
    /// </summary>
    private void RejectLegalDocumentWordChanges()
    {
        foreach (var entry in ChangeTracker.Entries<LegalDocumentVersion>())
        {
            if ((entry.State == EntityState.Deleted &&
                 entry.OriginalValues.GetValue<DateTimeOffset?>(nameof(LegalDocumentVersion.PublishedAtUtc)) is not null) ||
                (entry.State == EntityState.Modified &&
                 entry.Properties.Any(property =>
                     property.IsModified &&
                     property.Metadata.Name is not (nameof(LegalDocumentVersion.PublishedAtUtc)
                         or nameof(LegalDocumentVersion.RetiredAtUtc)
                         or nameof(LegalDocumentVersion.ReviewStatus)
                         or nameof(LegalDocumentVersion.UpdatedAtUtc)
                         or nameof(LegalDocumentVersion.UpdatedByUserId)))))
            {
                throw new InvalidOperationException(
                    "A legal document version's words never change and a published version is kept; publish a new version.");
            }
        }
    }

    private bool IsAnswerOfFrozenResponse(EntityEntry<CheckInAnswer> entry)
    {
        if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted))
        {
            return false;
        }

        var responseId = entry.State == EntityState.Deleted
            ? entry.OriginalValues.GetValue<Guid>(nameof(CheckInAnswer.ResponseId))
            : entry.Entity.ResponseId;
        var response = ChangeTracker.Entries<CheckInResponse>()
            .FirstOrDefault(item => item.Entity.Id == responseId);

        // An untracked response is not a pass: it simply cannot be judged here, and the trigger is
        // what refuses it. A response being added is a new draft and always writable.
        return response is not null &&
            response.State != EntityState.Added &&
            response.OriginalValues.GetValue<CheckInResponseStatus>(nameof(CheckInResponse.Status))
                != CheckInResponseStatus.Draft;
    }

    private bool IsChoiceOfFrozenAnswer(EntityEntry<CheckInAnswerChoice> entry)
    {
        if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted))
        {
            return false;
        }

        var answerId = entry.State == EntityState.Deleted
            ? entry.OriginalValues.GetValue<Guid>(nameof(CheckInAnswerChoice.AnswerId))
            : entry.Entity.AnswerId;
        var answer = ChangeTracker.Entries<CheckInAnswer>()
            .FirstOrDefault(item => item.Entity.Id == answerId);
        return answer is not null && IsAnswerOfFrozenResponse(answer);
    }
}
