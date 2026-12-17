-- Phase 11: Advanced Pharmacy Features (Prescriptions, Alternatives, Safety Warnings, Preferred Suppliers, Loyalty, Notifications)

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CUSTOMER_CREDIT_LIMIT';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PAYROLL_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'RECURRING_EXPENSE_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SUPPLIER_PAYABLE';

DO $$ BEGIN
  CREATE TYPE "AlternativeRelationshipType" AS ENUM ('GENERIC_EQUIVALENT', 'BRAND_ALTERNATIVE', 'THERAPEUTIC_ALTERNATIVE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SafetyWarningSeverity" AS ENUM ('INFO', 'CAUTION', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "LoyaltyTransactionType" AS ENUM ('EARN', 'REDEEM', 'ADJUST');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "medicines" ADD COLUMN IF NOT EXISTS "preferred_supplier_id" UUID;
ALTER TABLE "medicines" ADD CONSTRAINT "medicines_preferred_supplier_id_fkey"
  FOREIGN KEY ("preferred_supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "loyalty_points" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "source_key" VARCHAR(120);
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "is_resolved" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "notifications_branch_id_source_key_idx" ON "notifications"("branch_id", "source_key");

ALTER TABLE "prescriptions" ADD COLUMN IF NOT EXISTS "reference_no" VARCHAR(64);
ALTER TABLE "prescriptions" ADD COLUMN IF NOT EXISTS "notes" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "prescriptions_reference_no_key" ON "prescriptions"("reference_no");
CREATE INDEX IF NOT EXISTS "prescriptions_branch_id_customer_id_idx" ON "prescriptions"("branch_id", "customer_id");

CREATE TABLE IF NOT EXISTS "medicine_alternatives" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "medicine_id" UUID NOT NULL,
  "alternative_medicine_id" UUID,
  "alternative_brand_name" VARCHAR(180) NOT NULL,
  "alternative_generic_name" VARCHAR(180) NOT NULL,
  "relationship_type" "AlternativeRelationshipType" NOT NULL,
  "equivalent_strength" VARCHAR(64),
  "dosage_form" VARCHAR(64),
  "manufacturer_name" VARCHAR(150),
  "is_verified" BOOLEAN NOT NULL DEFAULT false,
  "verified_by_name" VARCHAR(150),
  "reference_note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "medicine_alternatives_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "medicine_alternatives_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "medicines"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "medicine_alternatives_alternative_medicine_id_fkey" FOREIGN KEY ("alternative_medicine_id") REFERENCES "medicines"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "medicine_alternatives_medicine_id_idx" ON "medicine_alternatives"("medicine_id");

CREATE TABLE IF NOT EXISTS "medicine_safety_warnings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "medicine_id" UUID NOT NULL,
  "severity" "SafetyWarningSeverity" NOT NULL DEFAULT 'CAUTION',
  "title" VARCHAR(180) NOT NULL,
  "details" TEXT NOT NULL,
  "reference_source" VARCHAR(180) NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "medicine_safety_warnings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "medicine_safety_warnings_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "medicines"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "medicine_safety_warnings_medicine_id_is_active_idx" ON "medicine_safety_warnings"("medicine_id", "is_active");

CREATE TABLE IF NOT EXISTS "loyalty_transactions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "branch_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "sale_id" UUID,
  "type" "LoyaltyTransactionType" NOT NULL,
  "points" INTEGER NOT NULL,
  "pkr_value" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "loyalty_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "loyalty_transactions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "loyalty_transactions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "loyalty_transactions_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "loyalty_transactions_branch_id_customer_id_created_at_idx" ON "loyalty_transactions"("branch_id", "customer_id", "created_at");
