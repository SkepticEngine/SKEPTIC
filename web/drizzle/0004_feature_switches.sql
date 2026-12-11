CREATE TABLE "feature_switches" (
	"feature" text PRIMARY KEY NOT NULL,
	"disabled" boolean DEFAULT true NOT NULL,
	"reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "feature_switches" ENABLE ROW LEVEL SECURITY;