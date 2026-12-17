-- Phase 9: Expenses, Recurring Schedules, Cash Accounts & Double-Entry Accounting
ALTER TYPE "RecurringFrequency" ADD VALUE IF NOT EXISTS 'DAILY';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AccountType') THEN
    CREATE TYPE "AccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');
  END IF;
END $$;

ALTER TABLE "expenses"
  ADD COLUMN IF NOT EXISTS "recurring_expense_id" UUID,
  ADD COLUMN IF NOT EXISTS "expense_type" VARCHAR(24) NOT NULL DEFAULT 'ONE_TIME',
  ADD COLUMN IF NOT EXISTS "payment_method" "PaymentMethod" NOT NULL DEFAULT 'CASH',
  ADD COLUMN IF NOT EXISTS "approval_status" VARCHAR(24) NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN IF NOT EXISTS "approved_by" UUID,
  ADD COLUMN IF NOT EXISTS "approved_at" TIMESTAMPTZ(6);

ALTER TABLE "recurring_expenses"
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "payment_method" "PaymentMethod" NOT NULL DEFAULT 'CASH',
  ADD COLUMN IF NOT EXISTS "last_generated_at" TIMESTAMPTZ(6);

ALTER TABLE "cash_accounts"
  ADD COLUMN IF NOT EXISTS "opening_balance" DECIMAL(14,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_recurring_expense_id_expense_date_key') THEN
    ALTER TABLE "expenses"
      ADD CONSTRAINT "expenses_recurring_expense_id_expense_date_key"
      UNIQUE ("recurring_expense_id", "expense_date");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_recurring_expense_id_fkey') THEN
    ALTER TABLE "expenses"
      ADD CONSTRAINT "expenses_recurring_expense_id_fkey"
      FOREIGN KEY ("recurring_expense_id") REFERENCES "recurring_expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_approved_by_fkey') THEN
    ALTER TABLE "expenses"
      ADD CONSTRAINT "expenses_approved_by_fkey"
      FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "chart_of_accounts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID,
  "branch_id" UUID NOT NULL,
  "code" VARCHAR(32) NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "account_type" "AccountType" NOT NULL,
  "is_system" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "chart_of_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chart_of_accounts_branch_id_code_key" UNIQUE ("branch_id", "code"),
  CONSTRAINT "chart_of_accounts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "journal_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID,
  "branch_id" UUID NOT NULL,
  "entry_no" VARCHAR(64) NOT NULL,
  "entry_date" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "source_type" VARCHAR(48) NOT NULL,
  "source_id" UUID NOT NULL,
  "description" TEXT NOT NULL,
  "total_debit" DECIMAL(14,2) NOT NULL,
  "total_credit" DECIMAL(14,2) NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "journal_entries_branch_id_entry_no_key" UNIQUE ("branch_id", "entry_no"),
  CONSTRAINT "journal_entries_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "journal_entries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "journal_entries_branch_id_entry_date_idx" ON "journal_entries"("branch_id", "entry_date");
CREATE INDEX IF NOT EXISTS "journal_entries_source_type_source_id_idx" ON "journal_entries"("source_type", "source_id");

CREATE TABLE IF NOT EXISTS "journal_lines" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "journal_entry_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "debit" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "credit" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "memo" VARCHAR(255),
  CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "journal_lines_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "journal_lines_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "journal_lines_journal_entry_id_idx" ON "journal_lines"("journal_entry_id");
CREATE INDEX IF NOT EXISTS "journal_lines_account_id_idx" ON "journal_lines"("account_id");
