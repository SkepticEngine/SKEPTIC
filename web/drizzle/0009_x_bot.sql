CREATE TABLE "x_bot_replies" (
	"post_id" text PRIMARY KEY NOT NULL,
	"author_id" text NOT NULL,
	"kind" text NOT NULL,
	"mint" text,
	"status" text DEFAULT 'sending' NOT NULL,
	"reply_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "x_bot_replies_kind" CHECK ("x_bot_replies"."kind" in ('scan', 'no_ca', 'not_a_token', 'limit', 'unavailable', 'verify', 'verify_limit', 'verify_busy')),
	CONSTRAINT "x_bot_replies_status" CHECK ("x_bot_replies"."status" in ('sending', 'posted', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "x_bot_replies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "x_bot_state" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "x_bot_state" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "x_bot_replies_created_at_idx" ON "x_bot_replies" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "x_bot_replies_author_idx" ON "x_bot_replies" USING btree ("author_id","created_at");