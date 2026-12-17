# Project Scope — Pharmacy ERP & POS

**Project:** Pharmacy ERP & POS  
**Phase:** Phase 1 — Complete Software Architecture  

---

## 1. In-Scope (Full System)

The Pharmacy ERP & POS system encompasses:
1. **Core POS & Billing:** Barcode/QR scanning, FEFO batch allocation, partial unit sales (Box/Strip/Tablet), multi-tender payments, thermal receipt printing.
2. **Inventory & Batch Control:** Multi-batch per medicine, expiry tracking, stock movement ledger, unit conversions, purchase & sales returns.
3. **Procurement & Parties:** Suppliers, Purchases/GRN, Customers, Rate Management, Payable/Receivable ledgers.
4. **HR & Payroll:** Employees, Attendance, Leaves, Salary Structures, Monthly Payroll.
5. **Finance & Accounting:** Operating Expenses, Cashbook, Bank Reconciliation, Actual-Cost Profit & Loss reporting.
6. **Compliance & Operations:** Prescriptions, Notifications, Immutable Audit Logs, Settings, Bilingual UI (English LTR / Urdu RTL), PKR currency.
7. **Multi-Branch Readiness:** `branch_id` foreign keys on all transactional, inventory, and user/employee tables, with a single active default branch in Phase 2.

---

## 2. Out-of-Scope (Deferred to Future Phases)

To avoid premature complexity, the following are **explicitly excluded** from initial implementation:
- Active multi-branch UI switching, inter-branch stock transfers, and consolidated multi-branch reporting (database schema is ready, but UI/workflows are deferred).
- E-commerce / online customer ordering portal.
- Native mobile apps (iOS/Android) — web app is responsive for tablet/desktop use.
- Direct FBR/DRAP real-time API integration (unless added as a future plugin).

---

## 3. Phase 1 Gate & Deliverables

**Phase 1** is strictly limited to architecture and documentation:
- `docs/PROJECT-SRS.md`
- `docs/PROJECT-SCOPE.md`
- `docs/BUSINESS-LOGIC.md`
- `docs/DATABASE-DESIGN.md`
- `docs/ARCHITECTURE.md`
- `docs/SECURITY-AND-SCALABILITY.md`

No production code, migrations, or package installations occur until explicit owner approval of Phase 1.
