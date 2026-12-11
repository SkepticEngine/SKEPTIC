CREATE TABLE "credit_accounts" (
	"wallet" text PRIMARY KEY NOT NULL,
	"balance" integer DEFAULT 0 NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_balance_nonneg" CHECK ("credit_accounts"."balance" >= 0),
	CONSTRAINT "credit_reserved_nonneg" CHECK ("credit_accounts"."reserved" >= 0)
);
--> statement-breakpoint
ALTER TABLE "credit_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "credit_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet" text NOT NULL,
	"service" text NOT NULL,
	"target" text,
	"list_price" integer NOT NULL,
	"discount_pct" integer NOT NULL,
	"price" integer NOT NULL,
	"status" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"result_ref" text,
	"failure" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone,
	CONSTRAINT "credit_operations_status" CHECK ("credit_operations"."status" in ('reserved', 'charged', 'released'))
);
--> statement-breakpoint
ALTER TABLE "credit_operations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "credit_transactions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"wallet" text NOT NULL,
	"type" text NOT NULL,
	"amount" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"description" text NOT NULL,
	"operation_id" uuid,
	"payment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_transactions_type" CHECK ("credit_transactions"."type" in ('purchase', 'charge', 'refund', 'adjustment'))
);
--> statement-breakpoint
ALTER TABLE "credit_transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet" text NOT NULL,
	"package_id" text NOT NULL,
	"credits" integer NOT NULL,
	"usd_cents" integer NOT NULL,
	"usdc_amount" bigint NOT NULL,
	"cluster" text NOT NULL,
	"usdc_mint" text NOT NULL,
	"recipient" text NOT NULL,
	"reference" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"tx_signature" text,
	"failure" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "payments_reference_unique" UNIQUE("reference"),
	CONSTRAINT "payments_tx_signature_unique" UNIQUE("tx_signature"),
	CONSTRAINT "payments_status" CHECK ("payments"."status" in ('pending', 'confirmed', 'expired', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usage_events" (
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"period" text NOT NULL,
	"subject" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_events_key_kind_period_subject_pk" PRIMARY KEY("key","kind","period","subject"),
	CONSTRAINT "usage_events_kind" CHECK ("usage_events"."kind" in ('scan', 'utility_check'))
);
--> statement-breakpoint
ALTER TABLE "usage_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "case_files" DROP CONSTRAINT "case_files_kind";--> statement-breakpoint
ALTER TABLE "credit_accounts" ADD CONSTRAINT "credit_accounts_wallet_users_wallet_fk" FOREIGN KEY ("wallet") REFERENCES "public"."users"("wallet") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_operations" ADD CONSTRAINT "credit_operations_wallet_users_wallet_fk" FOREIGN KEY ("wallet") REFERENCES "public"."users"("wallet") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_transactions" ADD CONSTRAINT "credit_transactions_wallet_users_wallet_fk" FOREIGN KEY ("wallet") REFERENCES "public"."users"("wallet") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_wallet_users_wallet_fk" FOREIGN KEY ("wallet") REFERENCES "public"."users"("wallet") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_operations_idem" ON "credit_operations" USING btree ("wallet","idempotency_key");--> statement-breakpoint
CREATE INDEX "credit_operations_wallet_created" ON "credit_operations" USING btree ("wallet","created_at");--> statement-breakpoint
CREATE INDEX "credit_transactions_wallet_created" ON "credit_transactions" USING btree ("wallet","created_at");--> statement-breakpoint
CREATE INDEX "payments_wallet_created" ON "payments" USING btree ("wallet","created_at");--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_kind" CHECK ("case_files"."kind" in ('investigation', 'utility', 'combined'));