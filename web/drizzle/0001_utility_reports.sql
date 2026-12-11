CREATE TABLE "utility_artifacts" (
	"name" text PRIMARY KEY NOT NULL,
	"bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "utility_artifacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "utility_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"target_key" text NOT NULL,
	"classification" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"report" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "utility_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "utility_reports_target_created" ON "utility_reports" USING btree ("target_key","created_at");