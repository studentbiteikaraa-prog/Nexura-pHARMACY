-- Enforce database-level integrity constraints (non-negative stock & financial guards)

ALTER TABLE "medicine_batches"
  ADD CONSTRAINT "chk_medicine_batches_qty_non_negative" CHECK ("quantity_available" >= 0),
  ADD CONSTRAINT "chk_medicine_batches_received_positive" CHECK ("received_quantity" > 0),
  ADD CONSTRAINT "chk_medicine_batches_purchase_price_non_negative" CHECK ("purchase_price" >= 0),
  ADD CONSTRAINT "chk_medicine_batches_sale_price_non_negative" CHECK ("sale_price" >= 0),
  ADD CONSTRAINT "chk_medicine_batches_expiry_after_mfg" CHECK ("expiry_date" > "mfg_date");

ALTER TABLE "sale_items"
  ADD CONSTRAINT "chk_sale_items_qty_positive" CHECK ("quantity_base" > 0 AND "quantity_sold" > 0);

ALTER TABLE "sale_item_batches"
  ADD CONSTRAINT "chk_sale_item_batches_qty_positive" CHECK ("quantity_base" > 0);

ALTER TABLE "purchase_items"
  ADD CONSTRAINT "chk_purchase_items_qty_non_negative" CHECK ("quantity_base" > 0 AND "bonus_qty_base" >= 0);

ALTER TABLE "sales"
  ADD CONSTRAINT "chk_sales_totals_non_negative" CHECK ("subtotal" >= 0 AND "discount" >= 0 AND "tax" >= 0 AND "total_amount" >= 0 AND "paid_amount" >= 0);

ALTER TABLE "purchases"
  ADD CONSTRAINT "chk_purchases_totals_non_negative" CHECK ("subtotal" >= 0 AND "discount" >= 0 AND "tax" >= 0 AND "total_amount" >= 0 AND "paid_amount" >= 0);

ALTER TABLE "expenses"
  ADD CONSTRAINT "chk_expenses_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "cash_transactions"
  ADD CONSTRAINT "chk_cash_transactions_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "bank_transactions"
  ADD CONSTRAINT "chk_bank_transactions_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "medicine_unit_conversions"
  ADD CONSTRAINT "chk_unit_conversion_factor_positive" CHECK ("conversion_factor" > 0);
