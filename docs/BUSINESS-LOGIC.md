# Business Logic Specification — Pharmacy ERP & POS

This document defines the exact mathematical, transactional, and operational rules governing the Pharmacy ERP & POS.

---

## 1. FEFO (First-Expired, First-Out) Batch Allocation

When a medicine is added to a POS sale:
1. Query `medicine_batches` where `medicine_id = X`, `branch_id = current_branch`, `quantity_available > 0`, and `expiry_date > CURRENT_DATE`.
2. Order by `expiry_date ASC`, then `created_at ASC`.
3. Allocate requested quantity across batches sequentially:
   - If Batch A has 4 units and 6 are requested, allocate 4 from Batch A and 2 from Batch B.
   - Each allocation creates a separate `sale_items` row referencing its exact `batch_id` and `unit_cost` (purchase price).
4. **Expired Batch Guard:** Batches with `expiry_date <= CURRENT_DATE` are strictly excluded from POS allocation.

---

## 2. Barcode & QR Identification

1. **Lookup Order:**
   - First check `medicine_batches.barcode` (batch-specific QR/GS1 code).
   - Second check `medicines.barcode` (product-level EAN/UPC/internal SKU).
2. If a batch-specific QR/barcode is scanned, pre-select that exact batch (still validating `expiry_date > CURRENT_DATE` and `quantity_available > 0`).
3. If a product-level barcode is scanned, trigger **FEFO** allocation automatically.

---

## 3. Purchase & Sales Stock Updates

- **Single Source of Truth:** Stock is NEVER updated by directly editing a single `stock` number on `medicines`.
- Every stock change MUST occur inside a **PostgreSQL ACID transaction**:
  1. Insert a `stock_movements` record (`IN`, `OUT`, `RETURN_IN`, `RETURN_OUT`, `ADJUSTMENT`, `EXPIRED_WRITE_OFF`) with `quantity_change`, `balance_after`, `reference_type`, and `reference_id`.
  2. Atomically update `medicine_batches.quantity_available` using `CHECK (quantity_available >= 0)` constraint to prevent negative stock.

---

## 4. Partial Sales & Unit Conversions

- Each medicine defines a **base unit** (typically `Tablet` or `Piece`) and optional **pack units** (e.g., `Strip = 10 Tablets`, `Box = 100 Tablets`).
- All `medicine_batches.quantity_available` and `stock_movements.quantity_change` are stored in **base units** (integers).
- When a cashier sells `2 Strips` (where `1 Strip = 10 Tablets`), the system converts to `20 base units` for FEFO allocation and stock deduction.
- Selling price is calculated per selected unit, while COGS is calculated from `batch.purchase_price_per_base_unit * base_units_sold`.

---

## 5. Partial Sales Returns & Purchase Returns

- **Sales Return:**
  - Cannot exceed `original_sold_qty - already_returned_qty` per `sale_item`.
  - Restores `base_units` to the original `batch_id` via `stock_movements` (`RETURN_IN`), or logs to a `DAMAGED/EXPIRED` quarantine movement if unsellable.
  - Refunds customer (Cashbook `OUT` or Customer Ledger credit).
- **Purchase Return:**
  - Cannot exceed `batch.quantity_available`.
  - Deducts `base_units` from `batch_id` via `stock_movements` (`RETURN_OUT`).
  - Reduces Supplier Payable balance.

---

## 6. Expiry Alerts

- Configurable thresholds in `settings` (default: `30`, `60`, `90` days).
- Scheduled daily job + on-login check scans `medicine_batches` where `quantity_available > 0` and `expiry_date <= CURRENT_DATE + threshold_days`.
- Generates `notifications` records categorized as `CRITICAL` (expired or <= 30 days) or `WARNING` (31–90 days).

---

## 7. Profit Calculation (Actual Inventory Cost)

- **COGS (Cost of Goods Sold):** Sum of `(sale_item.quantity_base * batch.purchase_price_per_base_unit)` for all sold items, minus COGS of returned items.
- **Gross Profit:**
  $$\text{Gross Profit} = \text{Net Sales Revenue} - \text{COGS}$$
- **Operating Expenses:** Sum of `expenses` (rent, utilities, supplies, etc.) — **excludes** payroll.
- **Payroll Expense:** Sum of finalized `payroll.net_paid` (or gross salary) for the period.
- **Net Profit:**
  $$\text{Net Profit} = \text{Gross Profit} - \text{Operating Expenses} - \text{Payroll Expense}$$
- **No Double-Counting Rule:** Payroll is posted to `payroll` and `cashbook` (category `PAYROLL`). The `expenses` module explicitly disallows/excludes `PAYROLL` category entries so salaries are never counted twice.

---

## 8. Salary & Payroll Calculations

- **Salary Structure:** `Basic Salary + Allowances (House/Medical/Transport) - Fixed Deductions`.
- **Attendance-Based Adjustment:**
  - `Per-Day Rate = Basic Salary / Working Days in Month`.
  - Unpaid leaves / absences deduct `absent_days * Per-Day Rate`.
  - Overtime adds `overtime_hours * overtime_rate`.
- **Net Payable:** `Gross Earned - Deductions - Advance/Loan Recovery`.
- Finalizing payroll locks the record, creates a `cashbook` / bank payment entry, and logs an audit event.

---

## 9. Expense Posting & Cash/Bank Reconciliation

- Every expense, sale payment, supplier payment, customer receipt, and payroll disbursement records a corresponding entry in `cashbook` (with `account_type`: `CASH` or `BANK`, `direction`: `IN` or `OUT`).
- **Shift/Daily Reconciliation:**
  - `Expected Closing Cash = Opening Cash + Cash Sales - Cash Refunds - Cash Expenses - Cash Supplier Payments`.
  - Cashier enters `Actual Counted Cash`; system computes `Variance = Actual - Expected` and logs it for Admin review.

---

## 10. Customer & Supplier Balances

- **Customer Balance (Receivable):**
  - Increases on Credit Sales (`payment_status != PAID`).
  - Decreases on Customer Payments (`payments` where `party_type = CUSTOMER`) and Sales Returns.
- **Supplier Balance (Payable):**
  - Increases on Purchases/GRN.
  - Decreases on Supplier Payments (`payments` where `party_type = SUPPLIER`) and Purchase Returns.

---

## 11. Duplicate Transaction Prevention

- Every mutating financial/stock request (POS sale, purchase, return, payment, expense) requires a client-generated **Idempotency Key** (`idempotency_key` UUID) stored with a `UNIQUE` constraint on the target table.
- If a network retry or double-click sends the same `idempotency_key`, the backend returns the original committed response without re-executing stock or ledger mutations.
