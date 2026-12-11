CREATE TABLE "discover_snapshots" (
	"tokens" integer PRIMARY KEY NOT NULL,
	"feed" jsonb NOT NULL,
	"built_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discover_snapshots" ENABLE ROW LEVEL SECURITY;