using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TB.Gym.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// What a message answers (review fix plan F8, MSG-024): a kind, an id and a day, together or not at all, set
    /// when the message is sent and then as fixed as its sender, so an edit keeps it.
    /// </summary>
    public partial class MessageReplyTo : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "ReplyToDate",
                schema: "messaging",
                table: "Messages",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReplyToId",
                schema: "messaging",
                table: "Messages",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReplyToKind",
                schema: "messaging",
                table: "Messages",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_Messages_ReplyTo",
                schema: "messaging",
                table: "Messages",
                sql: "(\"ReplyToKind\" IS NULL) = (\"ReplyToId\" IS NULL) AND (\"ReplyToKind\" IS NULL) = (\"ReplyToDate\" IS NULL) AND (\"ReplyToKind\" IS NULL OR \"ReplyToKind\" = 'CheckIn')");

            // The message protection as AcknowledgementLeavesMessageVersion wrote it, with what the message
            // answers joining its immutable identity.
            migrationBuilder.Sql(ProtectMessage(withReplyTo: true));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(ProtectMessage(withReplyTo: false));

            migrationBuilder.DropCheckConstraint(
                name: "CK_Messages_ReplyTo",
                schema: "messaging",
                table: "Messages");

            migrationBuilder.DropColumn(
                name: "ReplyToDate",
                schema: "messaging",
                table: "Messages");

            migrationBuilder.DropColumn(
                name: "ReplyToId",
                schema: "messaging",
                table: "Messages");

            migrationBuilder.DropColumn(
                name: "ReplyToKind",
                schema: "messaging",
                table: "Messages");
        }

        private static string ProtectMessage(bool withReplyTo)
        {
            var replyTo = withReplyTo
                ? """

                       OR OLD."ReplyToKind" IS DISTINCT FROM NEW."ReplyToKind"
                       OR OLD."ReplyToId" IS DISTINCT FROM NEW."ReplyToId"
                       OR OLD."ReplyToDate" IS DISTINCT FROM NEW."ReplyToDate"
                """
                : string.Empty;
            return $$"""
                CREATE OR REPLACE FUNCTION messaging.protect_message()
                RETURNS trigger LANGUAGE plpgsql AS $function$
                BEGIN
                    IF TG_OP = 'DELETE' THEN
                        RAISE EXCEPTION 'Messages are never deleted; removal is recorded state' USING ERRCODE = '23514';
                    END IF;
                    IF TG_OP = 'INSERT' THEN
                        IF NEW."ProviderAcknowledgedAtUtc" IS NOT NULL THEN
                            RAISE EXCEPTION 'No provider channel exists to have acknowledged a message' USING ERRCODE = '23514';
                        END IF;
                        RETURN NEW;
                    END IF;
                    IF OLD."Id" <> NEW."Id"
                       OR OLD."TenantId" <> NEW."TenantId"
                       OR OLD."ConversationId" <> NEW."ConversationId"
                       OR OLD."SenderUserId" <> NEW."SenderUserId"
                       OR OLD."Sequence" <> NEW."Sequence"
                       OR OLD."SentAtUtc" <> NEW."SentAtUtc"
                       OR OLD."AvailableAtUtc" <> NEW."AvailableAtUtc"{{replyTo}} THEN
                        RAISE EXCEPTION 'A message identity is immutable' USING ERRCODE = '23514';
                    END IF;
                    IF NEW."CurrentRevisionNumber" < OLD."CurrentRevisionNumber" THEN
                        RAISE EXCEPTION 'A message revision number cannot move backwards' USING ERRCODE = '23514';
                    END IF;
                    IF NEW."ProviderAcknowledgedAtUtc" IS NOT NULL THEN
                        RAISE EXCEPTION 'No provider channel exists to have acknowledged a message' USING ERRCODE = '23514';
                    END IF;
                    IF OLD."DeletedAtUtc" IS NOT NULL THEN
                        IF NEW."DeletedAtUtc" IS NULL
                           OR NEW."DeletedAtUtc" <> OLD."DeletedAtUtc"
                           OR NEW."DeletionKind" <> OLD."DeletionKind"
                           OR NEW."DeletedByUserId" IS DISTINCT FROM OLD."DeletedByUserId"
                           OR NEW."ModerationReason" IS DISTINCT FROM OLD."ModerationReason" THEN
                            RAISE EXCEPTION 'Message removal is one way and its record is immutable' USING ERRCODE = '23514';
                        END IF;
                        IF NEW."CurrentRevisionNumber" <> OLD."CurrentRevisionNumber" THEN
                            RAISE EXCEPTION 'A removed message cannot be edited' USING ERRCODE = '23514';
                        END IF;
                    END IF;
                    RETURN NEW;
                END;
                $function$;
                """;
        }
    }
}
