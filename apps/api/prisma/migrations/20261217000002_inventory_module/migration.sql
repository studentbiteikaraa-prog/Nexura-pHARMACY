-- Phase 5: Medicine Inventory, Subcategories, Units, Rates & Price History

ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'OPENING_STOCK';
ALTER TYPE "StockReferenceType" ADD VALUE IF NOT EXISTS 'OPENING';
ALTER TYPE "StockReferenceType" ADD VALUE IF NOT EXISTS 'DAMAGE_WRITE_OFF';

ALTER TABLE "medicine_categories"
  ADD COLUMN "parent_id" UUID,
  ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX "medicine_categories_parent_id_idx" ON "medicine_categories"("parent_id");
ALTER TABLE "medicine_categories"
  ADD CONSTRAINT "medicine_categories_parent_id_fkey"
  FOREIGN KEY ("parent_id") REFERENCES "medicine_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "medicines"
  ADD COLUMN "subcategory_id" UUID,
  ADD COLUMN "description" TEXT,
  ADD COLUMN "qr_identifier" VARCHAR(128),
  ADD COLUMN "rack_location" VARCHAR(64),
  ADD COLUMN "default_purchase_price" DECIMAL(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN "default_retail_price" DECIMAL(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN "default_wholesale_price" DECIMAL(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN "default_special_price" DECIMAL(14,4) NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX "medicines_qr_identifier_key" ON "medicines"("qr_identifier");
ALTER TABLE "medicines"
  ADD CONSTRAINT "medicines_subcategory_id_fkey"
  FOREIGN KEY ("subcategory_id") REFERENCES "medicine_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "medicine_batches"
  ADD COLUMN "purchase_id" UUID,
  ADD COLUMN "wholesale_price" DECIMAL(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN "special_price" DECIMAL(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN "damaged_quantity" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "is_blocked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "block_reason" VARCHAR(255),
  ADD CONSTRAINT "chk_medicine_batches_damaged_non_negative" CHECK ("damaged_quantity" >= 0);

ALTER TABLE "medicine_batches"
  ADD CONSTRAINT "medicine_batches_purchase_id_fkey"
  FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "medicine_price_history" (
  "id" UUID NOT NULL,
  "medicine_id" UUID NOT NULL,
  "batch_id" UUID,
  "old_purchase_price" DECIMAL(14,4) NOT NULL,
  "new_purchase_price" DECIMAL(14,4) NOT NULL,
  "old_retail_price" DECIMAL(14,4) NOT NULL,
  "new_retail_price" DECIMAL(14,4) NOT NULL,
  "old_wholesale_price" DECIMAL(14,4) NOT NULL,
  "new_wholesale_price" DECIMAL(14,4) NOT NULL,
  "old_special_price" DECIMAL(14,4) NOT NULL,
  "new_special_price" DECIMAL(14,4) NOT NULL,
  "margin_percent" DECIMAL(7,2) NOT NULL,
  "reason" VARCHAR(255),
  "changed_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "medicine_price_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "medicine_price_history_medicine_id_created_at_idx" ON "medicine_price_history"("medicine_id", "created_at");

ALTER TABLE "medicine_price_history"
  ADD CONSTRAINT "medicine_price_history_medicine_id_fkey"
  FOREIGN KEY ("medicine_id") REFERENCES "medicines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "medicine_price_history"
  ADD CONSTRAINT "medicine_price_history_batch_id_fkey"
  FOREIGN KEY ("batch_id") REFERENCES "medicine_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "medicine_price_history"
  ADD CONSTRAINT "medicine_price_history_changed_by_fkey"
  FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
