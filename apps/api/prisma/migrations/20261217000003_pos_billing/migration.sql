-- Phase 6: POS Hold/Resume & Cancellation Metadata

ALTER TYPE "SaleStatus" ADD VALUE IF NOT EXISTS 'HELD';
ALTER TYPE "SaleStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

ALTER TABLE "sales"
  ADD COLUMN "cancel_reason" VARCHAR(255),
  ADD COLUMN "cancelled_at" TIMESTAMPTZ(6);
