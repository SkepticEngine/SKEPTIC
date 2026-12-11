CREATE TABLE "public_scans" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"mint" text NOT NULL,
	"name" text,
	"symbol" text,
	"image" text,
	"level" text NOT NULL,
	"score" integer NOT NULL,
	"scanned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "public_scans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "public_scans_scanned_at_idx" ON "public_scans" USING btree ("scanned_at");