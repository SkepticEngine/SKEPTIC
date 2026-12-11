ALTER TABLE "public_scans" ADD COLUMN "line" text;--> statement-breakpoint
ALTER TABLE "public_scans" ADD COLUMN "price_usd" double precision;--> statement-breakpoint
CREATE INDEX "public_scans_mint_idx" ON "public_scans" USING btree ("mint","scanned_at");