# System Architecture — Pharmacy ERP & POS

---

## 1. System Architecture Diagram

```mermaid
flowchart TB
    subgraph Client ["Web Client (React + TypeScript + Vite)"]
        UI["shadcn/ui + Tailwind CSS + Lucide + Motion"]
        Charts["Recharts Dashboard"]
        Scanner["QR/Barcode Scanner (HID + Camera)"]
        I18n["i18n (English LTR / Urdu RTL)"]
    end

    subgraph API ["Backend API (Node.js + Express + TypeScript)"]
        AuthMW["JWT Auth & RBAC Middleware"]
        ZodMW["Zod Request Validation"]
        Controllers["REST Controllers"]
        Services["Domain Services (FEFO, Ledger, Payroll)"]
        AuditMW["Audit Logger"]
    end

    subgraph Data ["Data & Storage Layer"]
        Prisma["Prisma ORM (ACID Transactions)"]
        PG[("PostgreSQL 16+")]
        Backups[("Encrypted Daily Backups")]
    end

    Client -->|HTTPS / REST JSON| AuthMW
    AuthMW --> ZodMW --> Controllers --> Services
    Services --> Prisma --> PG
    Services --> AuditMW --> Prisma
    PG -->|pg_dump| Backups
```

---

## 2. Frontend Folder Structure

```text
frontend/
├── public/
├── src/
│   ├── app/                  # App router, providers (Auth, Theme, i18n RTL/LTR)
│   ├── assets/               # Fonts (Urdu Nastaliq/Noto, Inter), logos
│   ├── components/
│   │   ├── ui/               # shadcn/ui primitives
│   │   ├── layout/           # Sidebar, Topbar, BranchBadge, LanguageToggle
│   │   └── shared/           # DataTable, CurrencyPKR, BarcodeInput, ConfirmDialog
│   ├── features/             # Feature-sliced modules
│   │   ├── auth/
│   │   ├── dashboard/
│   │   ├── pos/
│   │   ├── inventory/
│   │   ├── purchases/
│   │   ├── returns/
│   │   ├── parties/          # Suppliers & Customers
│   │   ├── hr-payroll/       # Employees, Attendance, Leaves, Payroll
│   │   ├── accounts/         # Expenses, Cashbook, Reconciliation
│   │   ├── reports/
│   │   ├── prescriptions/
│   │   └── settings/
│   ├── hooks/                # useBarcodeScanner, useCurrency, useDirection
│   ├── i18n/                 # en.json, ur.json
│   ├── lib/                  # apiClient (Axios/Fetch + idempotency), formatters
│   └── types/
├── index.html
└── vite.config.ts
```

---

## 3. Backend Folder Structure

```text
backend/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── config/               # env validation (Zod), logger, constants
│   ├── middleware/           # auth.middleware.ts, rbac.middleware.ts, validate.ts, errorHandler.ts
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── medicines/
│   │   ├── batches/
│   │   ├── pos/              # FEFO allocation & sale transaction
│   │   ├── purchases/
│   │   ├── returns/
│   │   ├── suppliers/
│   │   ├── customers/
│   │   ├── hr/               # employees, attendance, leaves
│   │   ├── payroll/
│   │   ├── expenses/
│   │   ├── accounts/         # cashbook, reconciliation
│   │   ├── reports/
│   │   ├── prescriptions/
│   │   ├── notifications/
│   │   ├── audit/
│   │   └── settings/
│   ├── utils/                # fefo.ts, currency.ts, idempotency.ts, password.ts
│   ├── app.ts
│   └── server.ts
└── tests/
```

---

## 4. API Endpoint Documentation (REST)

All endpoints are prefixed with `/api/v1` and return `{ success, data, error, meta }`.

| Module | Method & Endpoint | Description |
| :--- | :--- | :--- |
| **Auth** | `POST /auth/login` | Authenticate user, issue JWT access & refresh tokens |
| | `POST /auth/logout` | Revoke refresh token, log audit event |
| | `GET /auth/me` | Get current user profile, role, permissions, branch |
| **Medicines** | `GET /medicines` | List medicines with computed stock & search/filter |
| | `POST /medicines` | Create medicine master record |
| | `GET /medicines/scan/:code` | Resolve barcode/QR to medicine & FEFO batches |
| **Batches** | `GET /batches/expiring` | List near-expiry and expired batches |
| | `POST /batches/write-off` | Write off expired batch via `stock_movements` |
| **POS / Sales** | `POST /sales` | Create sale with FEFO allocation & `idempotency_key` |
| | `GET /sales/:id` | Get sale invoice + items + prescription |
| | `POST /sales/:id/return` | Process partial/full sales return |
| **Purchases** | `POST /purchases` | Record purchase/GRN, create batches & `stock_movements` |
| | `POST /purchases/:id/return` | Process purchase return to supplier |
| **Parties** | `GET /suppliers`, `POST /suppliers` | Manage suppliers & view payable ledger |
| | `GET /customers`, `POST /customers` | Manage customers & view receivable ledger |
| | `POST /payments` | Record customer receipt or supplier payment |
| **HR & Payroll** | `POST /attendance/check-in` | Log employee attendance |
| | `POST /payroll/generate` | Calculate monthly payroll from attendance & salary structure |
| | `POST /payroll/:id/finalize` | Finalize payroll & post to cashbook |
| **Accounts** | `GET /expenses`, `POST /expenses` | Manage non-payroll operating expenses |
| | `GET /cashbook` | View cash/bank ledger entries |
| | `POST /cashbook/reconcile` | Submit shift/daily cash reconciliation |
| **Reports** | `GET /reports/pnl` | Profit & Loss (Gross Profit, OpEx, Payroll, Net Profit) |
| | `GET /reports/stock-valuation` | Inventory valuation at actual batch cost |
| **System** | `GET /audit-logs` | Query immutable audit trail |
| | `GET /settings`, `PUT /settings` | Read/update pharmacy settings |

---

## 5. Role Permission Matrix

| Permission / Module | Admin | Cashier |
| :--- | :---: | :---: |
| **POS Billing & Barcode Scan** | ✅ | ✅ |
| **Sales Returns** | ✅ | ⚠️ (Within policy/limit) |
| **View Medicines & Batches** | ✅ | ✅ (Read-only) |
| **Create/Edit Medicines & Rates** | ✅ | ❌ |
| **Purchases & Purchase Returns** | ✅ | ❌ |
| **Suppliers & Payments** | ✅ | ❌ |
| **Customers (View/Create)** | ✅ | ✅ |
| **HR, Attendance & Payroll** | ✅ | ❌ |
| **Expenses & Cashbook** | ✅ | ❌ (Own shift close only) |
| **Financial Reports (P&L)** | ✅ | ❌ |
| **Audit Logs & Settings** | ✅ | ❌ |

---

## 6. Deployment Architecture

- **Reverse Proxy:** Nginx / Caddy handling HTTPS (TLS 1.3), gzip/brotli, and static serving of Vite `dist/` build.
- **Application Server:** Node.js (PM2 / Docker container) running Express API.
- **Database:** PostgreSQL 16+ on dedicated volume with automated daily `pg_dump` + WAL archiving.
- **Environment:** `.env` secrets managed outside source control; strict `NODE_ENV=production` hardening.

---

## 7. Testing Strategy

1. **Unit Tests (Vitest / Jest):** FEFO allocation algorithm, unit conversions (Box/Strip/Tablet), COGS & P&L calculations, payroll math, PKR formatting.
2. **Integration Tests (Supertest + Test PostgreSQL):** Full ACID transaction tests for POS sales, concurrent stock deduction (preventing negative stock), idempotency key duplicate prevention, and RBAC enforcement.
3. **E2E Tests (Playwright):** Critical POS checkout flow, barcode scan simulation, Urdu RTL layout rendering, and purchase-to-sale lifecycle.
