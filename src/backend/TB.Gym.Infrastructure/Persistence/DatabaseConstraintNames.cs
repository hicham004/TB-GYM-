namespace TB.Gym.Infrastructure.Persistence;

/// <summary>
/// Database object names that application-level conflict translation depends on.
/// </summary>
internal static class DatabaseConstraintNames
{
    /// <summary>One asset per YouTube or Vimeo video in a workspace (MED-015); a second add returns the first.</summary>
    public const string OneAssetPerVideoLink =
        "IX_Assets_TenantId_ExternalProvider_ExternalMediaId";

    public const string OneActiveOfferPerDurationAndCurrency =
        "IX_ProductOffers_ActiveDurationCurrency";

    /// <summary>
    /// One version of a legal document per language is in force (CLI-010). Publishes are serialized by an
    /// advisory lock, so this guards a write made past the application.
    /// </summary>
    public const string OneCurrentLegalDocumentVersion =
        "UX_LegalDocumentVersions_Current";

    /// <summary>
    /// One line per coach, space, words and day while it is not erased (CLI-021); a second add of the same
    /// line answers the first.
    /// </summary>
    public const string OneCoachCertificateLinePerWordsAndDay =
        "UX_CoachCertificateLines_OneLine";

    /// <summary>
    /// The name the <c>TR_CoachingProducts_ActiveName</c> trigger reports when a new, renamed or restored plan
    /// would share its name with another plan for sale (BILL-7). Plans that shared one before keep it.
    /// </summary>
    public const string OneActiveProductPerName =
        "UX_CoachingProducts_ActiveName";

    public const string OneOfferPriceChangePerKey =
        "IX_OfferPriceChanges_TenantId_IdempotencyKey";

    /// <summary>One Free plan in the house (SUB-019): two runs that make it at once leave one.</summary>
    public const string OneHouseFreePlan =
        "UX_CoachingProducts_OneHouseFree";

    /// <summary>One free time not cancelled after a plan (SUB-023): two given at once leave one.</summary>
    public const string OneFreeTimeAfterAPlan =
        "UX_ClientEnrollments_OneFreeTimeAfterAPlan";

    /// <summary>
    /// A trainee's Free rows never overlap (SUB-019): the exclusion the GiST one cannot be, since Free covers Training
    /// beside any other plan. Two starts or two renewals of one row racing leave one.
    /// </summary>
    public const string OneHouseFreeRowAtATime =
        "EX_ClientEnrollments_OneHouseFreeAtATime";

    /// <summary>
    /// One paid plan of the house at a time per trainee (SUB-020), whatever its features: a Pro+ or a Max row that is
    /// not cancelled never shares a day with another. Free stays underneath.
    /// </summary>
    public const string OneHousePaidPlanAtATime =
        "EX_ClientEnrollments_OneHousePaidPlanAtATime";

    /// <summary>An ask ends once, booked or closed (SUB-020): a second booking or closing of one ask is refused.</summary>
    public const string OneHousePlanAskOutcome =
        "UX_HousePlanAskOutcomes_Ask";

    /// <summary>The money of an ask is said sent once (SUB-020).</summary>
    public const string OneHousePlanTransfer =
        "UX_HousePlanTransfers_Ask";

    /// <summary>One listing a program in the house's list for trainees (TRN-034).</summary>
    public const string OneHouseProgramListing =
        "UX_HouseProgramListings_Template";

    /// <summary>One offered block at each place of a run (TRN-034); a second is refused with its own code.</summary>
    public const string OneOfferedBlockPerRunPlace =
        "UX_HouseProgramListings_OfferedRunPlace";

    /// <summary>One offered program starts here at each place (TRN-034, trainee plan CX19a); a second has its own code.</summary>
    public const string OneOfferedStartHerePerPlace =
        "UX_HouseProgramListings_OfferedStartHere";

    /// <summary>A trainee's program is started from the house's list once (TRN-034).</summary>
    public const string OneHouseProgramStartPerProgram =
        "UX_HouseProgramStarts_Mesocycle";

    /// <summary>One live follow of TB Gym's starter a trainee (TRN-038, trainee plan CX11a1); a second answers <c>starter_followed</c>.</summary>
    public const string OneLiveStarterFollow =
        "UX_StarterFollows_OneLive";

    /// <summary>A follow's idempotency key is used once in a workspace (TRN-038); another payload under it is refused.</summary>
    public const string OneStarterFollowPerKey =
        "UX_StarterFollows_Key";

    /// <summary>
    /// A trainee's own max is written once per idempotency key in a workspace (STR-022): a retry that loses the race
    /// reads the first and answers it, and another max under the key is refused.
    /// </summary>
    public const string OneTraineeMaxPerKey =
        "UX_StrengthMaxHistory_Key";

    /// <summary>
    /// A session of a follow of TB Gym's starter is done once while its workout runs or is finished (TRN-038, trainee plan
    /// CX11a2); a second start answers <c>starter_session_done</c>, and a discarded or removed one frees the session.
    /// </summary>
    public const string OneStarterSessionWorkout =
        "UX_WorkoutExecutions_StarterSessionOnce";

    /// <summary>
    /// Try Day A once a program a trainee, whatever became of the try (TRN-038, CX11a2; the coachless plan's R15); a second
    /// answers <c>try_day_used</c>.
    /// </summary>
    public const string OneTryPerProgram =
        "UX_WorkoutExecutions_OneTryPerProgram";

    /// <summary>The guard a coach's workout's source passes at its insert (TRN-038, CX11a2), named in its refusals.</summary>
    public const string WorkoutHouseSourceGuard =
        "guard_workout_house_source";

    /// <summary>A house week is paused once in a follow of the starter (TRN-038, trainee plan CX11a3).</summary>
    public const string OneStarterPausePerWeek =
        "UX_StarterFollowPauses_OneAWeek";

    /// <summary>A session of a follow of the starter is moved once; a second move replaces the first (CX11a3).</summary>
    public const string OneStarterMovePerSession =
        "UX_StarterFollowMoves_OneASession";

    /// <summary>
    /// A trainee's "Not interested" to one offer's subject is kept once a house day (TRN-049, trainee plan CX21a): the same
    /// answer again that day, or two at once, leaves one row and answers 204.
    /// </summary>
    public const string OneTraineeOfferAnswerADay =
        "UX_TraineeOfferAnswers_OneADay";

    /// <summary>The guard a follow's paused week and moved day pass (TRN-038, CX11a3), named in its refusals.</summary>
    public const string StarterFollowDayGuard =
        "guard_starter_follow_day";

    /// <summary>
    /// One update of a program's training maxes per idempotency key (STR-002). A retry that loses the
    /// race to the first answers with the first one's result.
    /// </summary>
    public const string OneTrainingMaxUpdatePerKey =
        "IX_WorkingMaxUpdates_TenantId_IdempotencyKey";

    /// <summary>
    /// One record per lift and idempotency key of an apply (notes plan N6c, STR-020). A retry that loses the race
    /// to the first answers with the first one's result.
    /// </summary>
    public const string OneLiftWeightApplicationPerKeyAndLift =
        "IX_LiftWeightApplications_OnePerKeyAndLift";

    /// <summary>
    /// One request per idempotency key of an apply: rows of one key never hold two requests' fingerprints, even when
    /// two requests reusing a key name different lifts at the same moment (N6c).
    /// </summary>
    public const string OneLiftWeightRequestPerKey =
        "EX_LiftWeightApplications_OneRequestPerKey";

    /// <summary>
    /// One keep per max and logged set (STR-013). Nothing writes a keep since N10b; the model still names the
    /// index with it.
    /// </summary>
    public const string OneKeepPerTrainingMaxAndSet =
        "IX_WorkingMaxKeeps_OneKeepPerMaxAndSet";

    /// <summary>
    /// A training max is superseded by at most one newer one, and a lift has one first max, so the maxes
    /// of a lift in a program form a single chain (STR-002). Two updates that race to supersede the same
    /// max cannot both win.
    /// </summary>
    public const string OneSuccessorPerTrainingMax =
        "IX_WorkingMaxSnapshots_OneSuccessor";

    public const string OneFirstTrainingMaxPerLift =
        "IX_WorkingMaxSnapshots_OneRoot";

    public const string OneCheckInResponsePerAssignment =
        "IX_CheckInResponses_TenantId_AssignmentId";

    public const string OneCheckInResponseEventPerType =
        "IX_CheckInResponseEvents_TenantId_ResponseId_EventType";

    /// <summary>
    /// At most one renewal request per client in any 7 days (ADR 0029). A request refused by it lost a
    /// race to one that is already stored, and the loser answers with that one.
    /// </summary>
    public const string OneRenewalRequestPerWindow =
        "EX_RenewalRequests_OnePerWindow";

    /// <summary>
    /// One working copy per person and program (TRN-024). A second tab that starts one loses the race
    /// and is told to reload, to continue the one already stored.
    /// </summary>
    public const string OneProgramDraftPerPersonAndProgram =
        "IX_ProgramDrafts_TenantId_OwnerUserId_TemplateId";

    /// <summary>
    /// One working copy per person and meal plan (NUT-013), as for programs: a second tab that starts
    /// one loses the race and is told to reload.
    /// </summary>
    public const string OneMealPlanDraftPerPersonAndPlan =
        "IX_MealPlanDrafts_TenantId_OwnerUserId_MealPlanTemplateId";

    /// <summary>One listing a meal plan in the house's list for trainees (NUT-020, MP4a).</summary>
    public const string OneHouseMealPlanListing =
        "UX_HouseMealPlanListings_Plan";

    /// <summary>A client's plan takes its targets from a coach's calculation or carries its own four (NUT-021, MP4c).</summary>
    public const string ClientNutritionPlanTargets =
        "CK_ClientNutritionPlans_Targets";

    /// <summary>One active meal plan a day per client (NUT-006): a second start over the same days loses the race.</summary>
    public const string OneClientNutritionPlanPerDay =
        "EX_ClientNutritionPlans_Client_Period";

    /// <summary>
    /// A pick ended early keeps every day its daily logs name (NUT-021, MP4d): the plan trigger's refusal of an end before one,
    /// raised under this name.
    /// </summary>
    public const string ClientNutritionPlanKeepsLoggedDays =
        "CK_ClientNutritionPlans_KeepsLoggedDays";

    /// <summary>A daily log falls on a day its plan holds (NUT-021, MP4d): the log trigger's refusal, raised under this name.</summary>
    public const string DailyNutritionLogInsidePlan =
        "CK_DailyNutritionLogs_InsidePlan";

    /// <summary>
    /// One working copy per person and recipe (NUT-014, critique B5d), as for meal plans: a second tab that
    /// starts one loses the race and is told to reload.
    /// </summary>
    public const string OneRecipeDraftPerPersonAndRecipe =
        "IX_RecipeDrafts_TenantId_OwnerUserId_RecipeId";

    /// <summary>
    /// One recipe version per revision: two saves of a recipe racing for the same next revision
    /// (R4.4b) leave the second told to reload.
    /// </summary>
    public const string OneRecipeVersionPerRevision =
        "IX_RecipeVersions_TenantId_RecipeId_Revision";

    public const string OneProgressPhotoPerDateAndPose =
        "IX_ProgressPhotos_TenantId_ClientProfileId_PhotoDate_Pose";

    /// <summary>
    /// A photo export names two active photos, the earlier one first (PRG-013). Raised by the insert
    /// trigger, which locks both photos, so an export that loses a race with a removal is told so.
    /// </summary>
    public const string ProgressPhotoExportNamesActivePhotos =
        "CK_ProgressPhotoExports_ActivePhotos";

    /// <summary>
    /// One in-app notification per outbox intent. The dispatcher reads this name to recognise a
    /// replay it lost the race for, rather than parsing a PostgreSQL message.
    /// </summary>
    public const string OneNotificationPerOutboxItem =
        "IX_Notifications_TenantId_SourceOutboxItemId";

    public const string OneNotificationAttemptPerNumber =
        "IX_DeliveryAttempts_TenantId_ChannelDeliveryId_AttemptNumber";

    /// <summary>
    /// At most one delivery per intent and channel. Channel planning reads this name to recognise a
    /// race it lost rather than reporting a server error for a row that already says what it wanted.
    /// </summary>
    public const string OneChannelDeliveryPerIntent =
        "IX_ChannelDeliveries_TenantId_OutboxItemId_Channel";

    /// <summary>
    /// One durable relationship per provider message identifier, across every workspace.
    /// </summary>
    /// <remarks>
    /// Deliberately not scoped by tenant. The public webhook route resolves a workspace *from* this
    /// identifier, so an identifier that could exist in two workspaces would be an identifier that
    /// resolves to two answers — and the route would have to pick one.
    /// </remarks>
    public const string OneNotificationProviderMessagePerProviderId =
        "IX_ProviderMessages_Adapter_ProviderMessageId";

    /// <summary>
    /// One record per provider event identifier, across every workspace. This is what makes an
    /// at-least-once provider's repeat delivery a no-op, and it is global for the same reason: an
    /// event identifier replayed against a different workspace must collide, not succeed twice.
    /// </summary>
    public const string OneNotificationProviderEventPerProviderId =
        "IX_ProviderEvents_Adapter_ProviderEventId";

    /// <summary>
    /// One suppression per workspace, member and address fingerprint. The ingestion path reads this
    /// name to recognise a concurrent second event that suppressed the same mailbox first.
    /// </summary>
    public const string OneEmailSuppressionPerAddress =
        "IX_EmailSuppressions_TenantId_UserId_AddressFingerprint";

    /// <summary>
    /// One durable request per invitation and logical-send generation.
    /// </summary>
    /// <remarks>
    /// The structural half of the resend-versus-retry rule. A transport retry re-enters an existing
    /// row and therefore cannot rotate a generation; only a deliberate resend creates the next one, and
    /// two concurrent resends collide here rather than both succeeding.
    /// </remarks>
    public const string OneInvitationRequestPerGeneration =
        "IX_InvitationActionMailRequests_TenantId_InvitationId_Generation";

    /// <summary>
    /// One spent invitation-command idempotency key per workspace. The create and resend paths read
    /// this name to recognise a concurrent identical retry and replay the winner's result.
    /// </summary>
    public const string OneInvitationActionCommandPerKey =
        "IX_InvitationActionMailRequests_TenantId_IdempotencyKey";

    public const string OneInvitationActionAttemptPerNumber =
        "IX_InvitationActionMailAttempts_TenantId_RequestId_AttemptNumber";

    public const string OneAccountActionAttemptPerNumber =
        "IX_AccountActionMailAttempts_RequestId_AttemptNumber";

    /// <summary>
    /// One provider idempotency key per action-mail attempt, across the whole deployment.
    /// </summary>
    /// <remarks>
    /// This is what makes "one provider key, one tokenized payload" a property of the schema rather
    /// than of a code path. An action email's body contains a freshly minted token, so a later
    /// materialization is a different message and must present a different key; reusing one is the
    /// single shape a provider answers with a conflict instead of a send.
    /// </remarks>
    public const string OneAccountActionProviderKey =
        "IX_AccountActionMailAttempts_ProviderIdempotencyKey";

    public const string OneInvitationActionProviderKey =
        "IX_InvitationActionMailAttempts_ProviderIdempotencyKey";

    /// <summary>
    /// One invitation token per hash, across every workspace.
    /// </summary>
    /// <remarks>
    /// Deliberately not tenant-scoped: the anonymous acceptance route resolves a workspace *from* the
    /// hash, so a hash that could exist twice would be one that resolves to two answers.
    /// </remarks>
    public const string OneInvitationTokenPerHash = "IX_InvitationTokenIssues_TokenHash";

    /// <summary>One settings row per member and workspace.</summary>
    public const string OneNotificationPreferencePerMember =
        "IX_ChannelPreferences_TenantId_UserId";

    /// <summary>
    /// One spent preference idempotency key per workspace. The update path reads this name to
    /// recognise a concurrent identical retry and replay the winner's result.
    /// </summary>
    public const string OneNotificationPreferenceCommandPerKey =
        "IX_PreferenceCommandRecords_TenantId_IdempotencyKey";

    /// <summary>
    /// One direct conversation per workspace, client and coach. The creation path reads this name to
    /// recognise a race it lost and return the winner's conversation rather than a failure.
    /// </summary>
    public const string OneDirectConversationPerCoachAndClient =
        "IX_Conversations_TenantId_ClientProfileId_CoachUserId";

    /// <summary>Exactly one Coach-side and one Client-side identity per direct conversation.</summary>
    public const string OneParticipantPerConversationSide =
        "IX_ConversationParticipants_TenantId_ConversationId_Role";

    /// <summary>The ordering invariant: one message per conversation sequence.</summary>
    public const string OneMessageSequencePerConversation =
        "IX_Messages_TenantId_ConversationId_Sequence";

    public const string OneMessageRevisionPerNumber =
        "IX_MessageRevisions_TenantId_MessageId_RevisionNumber";

    public const string OneMessageDeletionEvent =
        "IX_MessageDeletionEvents_TenantId_MessageId";

    /// <summary>
    /// One spent messaging idempotency key per workspace, across every messaging command. The send,
    /// edit, delete and moderate paths read this name to recognise a concurrent identical retry.
    /// </summary>
    public const string OneMessagingCommandPerKey =
        "IX_CommandRecords_TenantId_IdempotencyKey";

    /// <summary>
    /// One realtime event per conversation event position. The catch-up cursor is only resumable
    /// because this is unique and, with the deferred tip trigger, gap-free.
    /// </summary>
    public const string OneRealtimeEventPerConversationSequence =
        "IX_RealtimeEvents_TenantId_ConversationId_EventSequence";

    /// <summary>
    /// One realtime event per source mutation. A settled idempotent replay returns the original
    /// result and cannot allocate a second event; this is the database saying so.
    /// </summary>
    public const string OneRealtimeEventPerSourceCommand =
        "IX_RealtimeEvents_TenantId_SourceCommandRecordId";

    public const string OneRealtimeAttemptPerNumber =
        "IX_RealtimeAttempts_TenantId_RecipientId_AttemptNumber";

    /// <summary>
    /// One acknowledgement per event and participant.
    /// </summary>
    /// <remarks>
    /// Abbreviated deliberately. PostgreSQL truncates an identifier at 63 characters, so the name
    /// this convention would otherwise produce is not the name the database ends up with — and a
    /// constant that does not match the object it names is worse than no constant, because the next
    /// person to compare against it gets a silent miss rather than an error.
    /// </remarks>
    public const string OneRealtimeAcknowledgementPerRecipient =
        "IX_RealtimeAcks_TenantId_RealtimeEventId_AcknowledgedByUserId";

    /// <summary>The acknowledgement read path, abbreviated for the same reason.</summary>
    public const string RealtimeAcknowledgementsByConversation =
        "IX_RealtimeAcks_TenantId_ConversationId_AcknowledgedAtUtc";

    /// <summary>
    /// One routine per client and name, whatever its case or the spaces around it (TRN-036); a second save or a rename
    /// to a name in use answers <c>routine_name_taken</c>.
    /// </summary>
    public const string OneRoutineNamePerClient =
        "UX_WorkoutRoutines_OneNamePerClient";

    /// <summary>
    /// One exercise of one's own per client and name among those still kept, whatever its case (LIB-008, T11a); a second
    /// add or a rename to a name in use answers <c>own_exercise_name_taken</c>. A removed one frees its name.
    /// </summary>
    public const string OneOwnExerciseNamePerClient =
        "UX_Exercises_OneOwnNamePerClient";

    /// <summary>
    /// One end per item of the calorie log (NUT-016, CX17a): a correction and a removal of one item at once keep one, and
    /// the other answers <c>food_log_entry_changed</c>.
    /// </summary>
    public const string OneEndPerFoodLogEntry =
        "UX_FoodLogEntryRemovals_OneEndPerEntry";

    /// <summary>One correction per item of the calorie log (NUT-016, CX17a).</summary>
    public const string OneCorrectionPerFoodLogEntry =
        "UX_FoodLogEntries_OneCorrectionPerEntry";

    /// <summary>One calorie log write per key in a workspace (NUT-016, CX17a): another write under it is refused.</summary>
    public const string OneFoodLogCommandPerKey =
        "UX_FoodLogCommands_OneCommandPerKey";

    /// <summary>
    /// One set route command per key in a workspace (TRN-058, CX34a): a write, an add and a removal share it, so a key
    /// spent on one is never honoured by another.
    /// </summary>
    public const string OneWorkoutSetCommandPerKey =
        "UX_WorkoutSetCommands_OneCommandPerKey";

    /// <summary>
    /// One target write per key in a workspace (NUT-017, CX39a): a worked-out target and a number of one's own share it,
    /// so a key spent on one is never honoured by the other.
    /// </summary>
    public const string OneOwnTargetPerKey =
        "UX_OwnNutritionTargets_OnePerKey";

    /// <summary>A trainee's targets are numbered once each, in the order they were set (NUT-017, CX39a).</summary>
    public const string OneOwnTargetPerSequence =
        "UX_OwnNutritionTargets_OnePerSequence";

    /// <summary>One numbers preference per trainee (NUT-017, CX39a).</summary>
    public const string OneOwnNutritionPreferencePerClient =
        "UX_OwnNutritionPreferences_OnePerClient";

    /// <summary>One check per worked-out target and house week (NUT-018, CX39b): a second call answers with the first.</summary>
    public const string OneOwnTargetWeeklyCheckPerWeek =
        "UX_OwnTargetWeeklyChecks_OnePerWeek";
}
