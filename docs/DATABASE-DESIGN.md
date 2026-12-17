# Database Design — Pharmacy ERP & POS (Implemented Schema)

**Database:** PostgreSQL 16+  
**ORM:** Prisma ORM (`apps/api/prisma/schema.prisma`)  
**Migration Count:** 2 version-controlled SQL migrations (`20261216000001_init`, `20261216000002_db_constraints`)  
**Design Rules:** UUID PKs, strict foreign keys (`onDelete: Restrict` on financial/inventory history), `DECIMAL(14,2)` / `DECIMAL(14,4)`, UTC `TIMESTAMPTZ`, `branch_id` + `tenant_id` readiness, DB-level `CHECK` constraints preventing negative stock.

---

## 1. Final Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    branches ||--o{ users : has
    branches ||--o{ medicine_batches : stores
    branches ||--o{ cashier_shifts : opens
    branches ||--o{ sales : processes
    branches ||--o{ purchases : receives
    branches ||--o{ employees : employs
    branches ||--o{ cash_accounts : owns
    branches ||--o{ expenses : incurs
    branches ||--o{ audit_logs : logs

    users ||--o{ user_roles : has
    roles ||--o{ user_roles : assigned_to
    roles ||--o{ role_permissions : has
    permissions ||--o{ role_permissions : granted_in
    users ||--o{ refresh_tokens : holds

    medicine_categories ||--o{ medicines : classifies
    manufacturers ||--o{ medicines : produces
    medicine_units ||--o{ medicines : base_unit
    medicines ||--o{ medicine_unit_conversions : converts
    medicines ||--o{ medicine_barcodes : identified_by
    medicines ||--o{ medicine_batches : stocked_as
    medicine_batches ||--o{ stock_movements : tracks
    medicine_batches ||--o{ stock_adjustments : adjusted_by

    suppliers ||--o{ medicine_batches : supplies
    suppliers ||--o{ purchases : invoices
    suppliers ||--o{ supplier_ledger_entries : ledger
    purchases ||--o{ purchase_items : contains
    purchases ||--o{ purchase_payments : paid_via
    purchases ||--o{ purchase_returns : returned_via
    purchase_returns ||--o{ purchase_return_items : items

    customers ||--o{ sales : buys
    customers ||--o{ customer_ledger_entries : ledger
    cashier_shifts ||--o{ sales : groups
    sales ||--o{ sale_items : contains
    sale_items ||--o{ sale_item_batches : fefo_batches
    medicine_batches ||--o{ sale_item_batches : fulfills
    sales ||--o{ sale_payments : paid_via
    sales ||--o{ sale_returns : returned_via
    sale_returns ||--o{ sale_return_items : items
    sales ||--o{ prescriptions : linked_to
    prescriptions ||--o{ prescription_items : prescribes

    employees ||--o{ attendance : logs
    attendance_shifts ||--o{ attendance : scheduled_in
    employees ||--o{ leaves : requests
    employees ||--|| salary_structures : has
    employees ||--o{ payroll : paid_via
    employees ||--o{ salary_advances : receives
    payroll ||--o{ payroll_items : breakdown
    payroll ||--o{ salary_payments : disbursed_via

    expense_categories ||--o{ expenses : categorizes
    expense_categories ||--o{ recurring_expenses : schedules
    cash_accounts ||--o{ expenses : funds
    cash_accounts ||--o{ cash_transactions : cash_ledger
    cash_accounts ||--o{ bank_transactions : bank_ledger
```

---

## 2. Implemented Tables (54 Models)

- **Core (8):** `branches`, `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `refresh_tokens`, `settings`
- **Medicines (9):** `medicine_categories`, `manufacturers`, `medicine_units`, `medicine_unit_conversions`, `medicine_barcodes`, `medicine_batches`, `stock_movements`, `stock_adjustments`, `medicines`
- **Sales & Shifts (7):** `cashier_shifts`, `sales`, `sale_items`, `sale_item_batches`, `sale_payments`, `sale_returns`, `sale_return_items`
- **Purchases (5):** `purchases`, `purchase_items`, `purchase_payments`, `purchase_returns`, `purchase_return_items`
- **Parties (5):** `suppliers`, `customers`, `customer_ledger_entries`, `supplier_ledger_entries` (plus `Supplier`/`Customer` FKs)
- **HR & Payroll (9):** `employees`, `attendance_shifts`, `attendance`, `leaves`, `salary_structures`, `payroll`, `payroll_items`, `salary_payments`, `salary_advances`
- **Finance (7):** `expense_categories`, `expenses`, `recurring_expenses`, `cash_accounts`, `cash_transactions`, `bank_transactions`, `financial_periods`
- **System (5):** `audit_logs`, `notifications`, `prescriptions`, `prescription_items`, `idempotency_records`

---

## 3. Migrations & Rollback / Recovery Strategy

### Migrations Created
1. `apps/api/prisma/migrations/20261216000001_init/migration.sql` — Full 54-table PostgreSQL DDL generated via `prisma migrate diff`.
2. `apps/api/prisma/migrations/20261216000002_db_constraints/migration.sql` — Engine-level `CHECK` constraints (`quantity_available >= 0`, `received_quantity > 0`, `expiry_date > mfg_date`, positive quantities & non-negative totals).

### Safe Migration & Recovery Workflow
- **Never run `prisma migrate reset` on existing/production databases.**
- Use `scripts/migrate-safe.ps1`, which:
  1. Validates `schema.prisma`.
  2. Executes `scripts/backup-db.ps1` (`pg_dump --format=custom`) prior to applying DDL.
  3. Runs `prisma migrate deploy` (non-destructive forward-only migrations).
- **Rollback/Recovery:** Restore pre-migration snapshot with `pg_restore --clean --if-exists --dbname="$DATABASE_URL" backups/pharmacy_erp_<timestamp>.dump` and verify `prisma migrate status`.

---

## 4. Development-Only Seed Instructions

`apps/api/prisma/seed.ts` inserts baseline system entities (`MAIN-LHR` branch, `ADMIN`/`CASHIER` roles, permissions, units, expense categories) and **only** inserts `[DEMO]` records (`isDemo: true`) when `NODE_ENV !== 'production'` AND `ALLOW_DEMO_SEED=true`:

```powershell
# PowerShell (Development Only)
$env:ALLOW_DEMO_SEED = "true"
npm run prisma:seed --workspace=@pharmacy-erp/api
```
