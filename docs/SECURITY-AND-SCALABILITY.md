# Security, Localization & Future Scalability — Pharmacy ERP & POS

---

## 1. Security Architecture

### 1.1 Authentication & Password Security
- **Password Hashing:** `Argon2id` (or `bcrypt` with cost factor 12) for all user passwords.
- **Session Management:**
  - Short-lived JWT Access Token (15 minutes) + HTTP-only, `Secure`, `SameSite=Strict` Refresh Token (7 days).
  - Account lockout / rate-limiting after 5 consecutive failed login attempts.

### 1.2 Backend Authorization (RBAC)
- Every API route enforces `authenticateJWT` followed by `requirePermission('<module>.<action>')`.
- Branch scoping middleware (`scopeToBranch`) injects `req.user.branchId` into all database queries so users cannot access or mutate data outside their authorized branch.

### 1.3 Financial Transaction Integrity
- All stock and financial mutations execute inside `prisma.$transaction(...)` with PostgreSQL `READ COMMITTED` / `SERIALIZABLE` isolation where needed.
- `CHECK (quantity_available >= 0)` on `medicine_batches` prevents race-condition negative stock.
- `idempotency_key` (`UNIQUE`) prevents duplicate billing, payments, or payroll runs.

### 1.4 Audit Logs
- Append-only `audit_logs` table (no `UPDATE` or `DELETE` endpoints exposed).
- Captures `user_id`, `action`, `entity_type`, `entity_id`, `old_values`, `new_values`, `ip_address`, and `timestamp` for all sensitive operations.

### 1.5 Database Backup & Restore Strategy
- **Automated Daily Backups:** Scheduled `pg_dump --format=custom` compressed & encrypted (AES-256) to off-machine/cloud storage.
- **Retention:** 7 daily, 4 weekly, 12 monthly snapshots.
- **Restore Drill:** Monthly verification restore to a staging PostgreSQL instance using `pg_restore` to guarantee RPO <= 24h and RTO <= 1h.

---

## 2. Localization (English & Urdu)

- **Languages:** Full UI translation dictionaries (`en.json`, `ur.json`) via `i18next`.
- **Directional Layout:**
  - English: `dir="ltr"`, Inter/Roboto font.
  - Urdu: `dir="rtl"` dynamically applied to `<html>`, using Tailwind logical properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`) and Noto Nastaliq Urdu / Noto Sans Arabic.
- **Currency Formatting (PKR):**
  - Standardized helper `formatPKR(amount)` outputting `Rs. 1,250.00` (or `PKR 1,250` on compact POS views).
- **Configurable Date Formats:**
  - Stored in UTC in PostgreSQL (`TIMESTAMPTZ`), formatted in UI per `settings.date_format` (e.g., `DD/MM/YYYY`, `YYYY-MM-DD`, `DD-MMM-YYYY`) in `Asia/Karachi` (PKT, UTC+5) timezone.

---

## 3. Future Scalability (Multi-Branch Readiness)

The system launches with **one active default branch**, but is architected so multi-branch expansion requires **zero schema rewrites**:
1. **Branch-Wise Stock:** `medicine_batches`, `stock_movements`, `sales`, `purchases`, `expenses`, and `cashbook` all carry `branch_id`.
2. **Centralized & Consolidated Reporting:** Queries can aggregate across `branch_id IN (...)` for consolidated P&L, stock valuation, and sales comparisons.
3. **Branch Transfers (Future Phase):** Adding a `stock_transfers` table will simply create an `OUT` `stock_movement` on `source_branch_id` and an `IN` `stock_movement` on `target_branch_id` preserving batch cost and expiry.
4. **No Premature Complexity:** Phase 2 UI will automatically bind to the single active branch without exposing branch-switcher clutter until enabled.
