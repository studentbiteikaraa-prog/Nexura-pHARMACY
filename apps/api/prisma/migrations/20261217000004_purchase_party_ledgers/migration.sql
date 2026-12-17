-- Phase 7: Purchase Orders, Partial Receiving, Supplier & Customer Profiles/Ledgers

ALTER TABLE "suppliers"
  ADD COLUMN "company_name" VARCHAR(180),
  ADD COLUMN "opening_balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "payment_terms" VARCHAR(120);

ALTER TABLE "customers"
  ADD COLUMN "customer_type" VARCHAR(32) NOT NULL DEFAULT 'REGULAR',
  ADD COLUMN "opening_balance" DECIMAL(14,2) NOT NULL DEFAULT 0;

ALTER TABLE "purchases"
  ADD COLUMN "due_date" DATE,
  ADD COLUMN "freight_charges" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "additional_charges" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "verified_at" TIMESTAMPTZ(6);

CREATE UNIQUE INDEX "purchases_branch_id_supplier_id_supplier_invoice_no_key"
  ON "purchases"("branch_id", "supplier_id", "supplier_invoice_no");

ALTER TABLE "purchase_items"
  ALTER COLUMN "batch_id" DROP NOT NULL,
  ADD COLUMN "batch_number" VARCHAR(64) NOT NULL DEFAULT '',
  ADD COLUMN "mfg_date" DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN "expiry_date" DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN "quantity_received_base" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "sale_price_base" DECIMAL(14,4) NOT NULL DEFAULT 0;

ALTER TABLE "purchase_returns"
  ADD COLUMN "refund_method" "PaymentMethod" NOT NULL DEFAULT 'CREDIT';
