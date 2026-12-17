# Implementation Tracker — Pharmacy ERP & POS

**Current Stage:** Phase 12 — Complete System Testing & QA Complete (Awaiting Owner Deployment Approval; see [FINAL-QA-REPORT.md](file:///d:/Pharmacy%20Nexura%20POS/docs/FINAL-QA-REPORT.md))  
**Approved UI System:** Concept A — Premium Clinical ([DESIGN-LOCK.md](file:///d:/Pharmacy%20Nexura%20POS/docs/DESIGN-LOCK.md))  

---

## Phase Roadmap & Status

| Phase | Scope | Dependencies | Acceptance Criteria | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1** | Architecture & SRS Documentation | None | 6 architecture docs in `docs/` reviewed | ✅ Completed |
| **Phase 2** | 3 Independent UX/UI Prototypes | Phase 1 | `/concept-a`, `/concept-b`, `/concept-c` + visual previews; Concept A selected | ✅ Completed |
| **Phase 0** | Project Audit & Design Lock | Phase 2 | Audit report, Design Lock, Architecture Validation issues & Tracker approved by owner | ✅ Completed |
| **Foundation** | Monorepo, Config, API Health, Design Tokens, Shared Types | Phase 0 | `apps/web`, `apps/api`, `packages/shared`, `scripts/`, TS/ESLint/Build/Health passing | ✅ Completed |
| **Phase 2 (DB)** | Prisma Schema (54 Tables), SQL Migrations, Safe Backup/Migrate Scripts, Dev Seed, DB Test Suite | Foundation | Schema validated, Prisma Client generated, 3 migrations authored; awaiting target DB URL to run `migrate deploy` & live DB tests | 🟡 Ready for DB URL |
| **Phase 3** | Auth, RBAC, Users, Roles & Session Security | Phase 2 (DB) | Argon2id auth, HttpOnly cookies, JWT + revocable refresh sessions, 5-attempt lockout, password reset, granular RBAC backend guards, separate Admin & Cashier layouts, immutable audit logs, security tests passing | ✅ Completed (Verified via Supertest) |
| **Phase 4 (UI)** | Premium Clinical UI Implementation (Concept A) | Phase 3 | Locked Concept A design system, Admin (20 items) & Cashier (6 items) layouts, collapsible sidebar + mobile drawer, breadcrumbs, notifications, user menu, skeletons, empty/error states, modals/confirms/toasts, EN (LTR) + UR (RTL), Desktop/Tablet/Mobile verified | ✅ Completed |
| **Phase 5** | Medicine Inventory, Categories, Units, Batches, FEFO & Rate Management | Phase 3 & 4 | Full medicine registration, 17 categories + subcategories, 10 units + multi-tier conversions, multi-batch + expiry + block/adjust/write-off + valuation, FEFO engine, rate management + price history, bulk CSV import/export, tests passing | ✅ Completed (Verified via Supertest) |
| **Phase 6** | Professional POS, Billing, Printing, Customers, Shifts & Sales Returns | Phase 5 | HID Barcode & Camera QR scan, generic/brand/mfg search, FEFO atomic checkout + rollback, split/partial/credit payments, hold/resume/cancel, 58mm/80mm/A4 print CSS, keyboard shortcuts, customers, shifts & returns, tests passing | ✅ Completed (Verified via Supertest) |
| **Phase 7** | Purchase & Party Management (Suppliers, Purchases/GRN, Ledgers & Purchase Returns) | Phase 6 | Supplier management & opening balances, Purchase Orders (`ORDERED`), Goods Receiving & Partial Receiving (`GRN`), multi-batch receiving, duplicate invoice prevention, Purchase payments & returns, Customer types/opening balances & Customer Ledger + receipts, tests passing | ✅ Completed (Verified via Supertest) |
| **Phase 8** | Staff Attendance & Payroll (Employees, Attendance, Advances, Payroll & HR Reports) | Phase 7 | Employee profiles & salary structures, Daily/monthly attendance + late detection + audited corrections, Configurable payroll rules, Salary advances & recovery, Admin finalize/lock + single expense posting (no double-counting), Partial salary payments & cash/bank outflows, Printable salary slips, tests passing | ✅ Completed (Verified via Supertest) |
| **Phase 9** | Expenses & Financial Accounting (Expenses, Recurring Schedules, Cashbook, Double-Entry Journals, Actual-Cost COGS & P&L) | Phase 8 | 12 default + custom expense categories, Daily/monthly/one-time/recurring expenses (unpaid pending until approved), Cash/bank accounts, transfers & adjustments, Chart of Accounts & balanced double-entry journals, Actual-batch-cost P&L (without inventory-purchase expensing or payroll double-counting), tests passing | ✅ Completed (Verified via Supertest) |
| **Phase 10** | Dashboard & Business Analytics (Admin 13 KPIs, 8 Recharts Visualizations, Cashier Dashboard) | Phase 9 | Real-data Admin dashboard (13 KPIs, 8 interactive Recharts charts, Daily/Weekly/Monthly/Yearly/Custom filters, Motion transitions, PKR formatting, EN/UR) reconciled with P&L & Stock Valuation, operational Cashier dashboard (no profit/salary leakage), tests passing | ✅ Completed (Verified via Supertest) |
| **Phase 11** | Advanced Pharmacy Features (Prescriptions, Medicine Alternatives, Safety Warnings, Expiry Loss & Reorder, Loyalty, Notifications, Audit Trail, Settings & Data Export) | Phase 10 | Prescription CRUD + POS attachment (non-diagnostic), Verified vs Unverified medicine alternatives, Reference safety warnings + disclaimer, Configurable expiry alert periods + return eligibility + loss report, Preferred suppliers + pending PO reorder suggestions, Customer loyalty earn/redeem/reports, Deduplicated multi-trigger notifications, Audited change history, Settings UI, Permission-gated CSV/XLSX/PDF/Print exports, tests passing | ✅ Completed (Verified via Supertest) |

---

## Pre-Phase 3 Architectural Decisions Requiring Owner Sign-Off

1. Resolve `DATABASE-DESIGN.md` missing tables (`cashier_shifts`, `refresh_tokens`, `medicine_units`, `price_history`, `employee_advances`, `sale_payments`).
2. Confirm **Single-Tenant Multi-Branch** (`branch_id` only) vs **Multi-Tenant SaaS** (`tenant_id` + `branch_id`).
3. Confirm Payroll P&L rule (`gross_salary` as P&L expense vs `net_paid` as cash outflow) and Bonus Stock costing formula.
4. Confirm FEFO pessimistic locking (`SELECT ... FOR UPDATE`) and controlled-Rx prescription enforcement at checkout.
