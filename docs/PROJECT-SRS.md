# Software Requirements Specification (SRS) — Pharmacy ERP & POS

**Project:** Pharmacy ERP & POS  
**Currency:** PKR (Pakistani Rupee)  
**Languages:** English (LTR) & Urdu (RTL)  
**Platform:** Web Application  
**Branch Model:** Single active branch initially, multi-branch-ready architecture  

---

## 1. Introduction

### 1.1 Purpose
This document defines the functional and non-functional requirements for the **Pharmacy ERP & POS** system. It serves as the authoritative reference for system architecture, database design, and Phase 2+ implementation.

### 1.2 System Overview
The system is an enterprise-grade web application for retail and clinical pharmacies operating in Pakistan, supporting PKR currency, bilingual English/Urdu interfaces, strict batch-level inventory control (FEFO), POS billing with QR/barcode scanning, procurement, HR/payroll, accounting, and comprehensive auditability.

---

## 2. Functional Requirements by Module

### 2.1 Admin
- Full system configuration, user & role management, permission assignment, branch configuration, and master data oversight.
- Access to all financial, inventory, HR, and audit reports.

### 2.2 Cashier
- Restricted to POS billing, customer lookup/creation, sales returns (within policy/approval), cash drawer/shift open & close, and viewing personal shift summaries.
- Cannot alter purchase prices, delete audit logs, or modify system settings.

### 2.3 Dashboard
- Real-time KPIs: Today's Sales (PKR), Gross Profit, Net Profit, Low Stock Alerts, Expiring Soon Batches, Pending Payables/Receivables.
- Interactive charts (Recharts): Daily/Monthly sales trends, top-selling medicines, category breakdown.

### 2.4 Medicine Inventory
- Master catalog of medicines: Generic name, brand name, category, manufacturer, dosage form, strength, unit conversion rules (e.g., 1 Box = 10 Strips, 1 Strip = 10 Tablets), reorder level, and tax/discount rules.
- **No single manually editable stock quantity field**; stock is strictly derived from `medicine_batches` and `stock_movements`.

### 2.5 Batch Management
- Every medicine supports multiple batches, each with: Batch Number, Manufacturing Date, Expiry Date, Purchase Price (cost), Selling Price (MRP/retail), Quantity Available, and Branch ID.
- Batch-level traceability for every inbound and outbound movement.

### 2.6 Expiry Management
- Automated tracking of near-expiry batches (configurable thresholds: e.g., 30, 60, 90 days) and expired batches.
- Expired batches are automatically blocked from POS sale.
- Expiry write-off / return-to-supplier workflows.

### 2.7 POS (Point of Sale)
- Fast keyboard-and-scanner-driven billing screen.
- Supports partial sales (e.g., selling individual tablets or strips from a box).
- Automatic FEFO (First-Expired, First-Out) batch selection.
- Multiple payment methods: Cash, Card, Bank Transfer, JazzCash/Easypaisa, Credit (for registered customers).
- Thermal receipt printing (80mm/58mm) in English or Urdu.

### 2.8 QR / Barcode Scanner
- Supports USB/Bluetooth HID barcode scanners and camera-based QR/barcode scanning.
- Resolves product/batch codes, GS1/DRAP barcodes, or internal SKU barcodes to exact medicine and batch records.

### 2.9 Purchases
- Purchase Order (PO) and Goods Received Note (GRN) / Direct Purchase entry.
- Captures supplier, invoice number, batch details, expiry dates, purchase price, bonus/free quantities, and tax/discount.
- Atomically creates/updates batches and records `stock_movements` within a database transaction.

### 2.10 Suppliers
- Supplier directory (name, NTN/STRN, contact, address, payment terms).
- Supplier ledger tracking invoices, payments, purchase returns, and outstanding payable balances.

### 2.11 Customers
- Customer directory (walk-in, registered, credit/corporate customers).
- Customer ledger tracking credit sales, payments received, sales returns, and outstanding receivable balances.

### 2.12 Rate Management
- Centralized management of purchase rates, retail/MRP rates, wholesale rates, and customer/category-specific discount rules.
- Price change history logged for auditability.

### 2.13 Sales Returns
- Full or partial return against an original sale invoice.
- Validates returned quantity against sold quantity.
- Restores stock to the original batch (or marks as damaged/expired) via `stock_movements` and adjusts customer/cashier ledger.

### 2.14 Purchase Returns
- Return of damaged, expired, or excess stock to suppliers.
- Deducts quantity from the specific batch via `stock_movements` and creates a debit note / reduces supplier payable balance.

### 2.15 Attendance
- Daily employee check-in / check-out tracking, shift schedules, late/early-out flags, and leave management (annual, sick, casual).

### 2.16 Payroll
- Salary structures (basic salary, allowances, deductions).
- Monthly payroll generation based on attendance, approved leaves, overtime, and advances.
- **Strict accounting rule:** Payroll expenses are posted to dedicated salary/payroll ledger accounts and are **never double-counted** in general operating expenses.

### 2.17 Expenses
- Recording non-payroll operating expenses (rent, utilities, maintenance, marketing, etc.) with categories, receipts, and payment accounts.

### 2.18 Accounts
- Cashbook (Cash-in-Hand) and Bank accounts.
- Cash & bank reconciliation, shift-end cash handover, and double-entry-aligned ledger tracking for sales, purchases, expenses, payroll, and customer/supplier payments.

### 2.19 Reports
- **Sales Reports:** Daily, monthly, cashier-wise, medicine-wise, category-wise.
- **Inventory Reports:** Current stock valuation (at actual batch cost), low stock, dead stock, expiry report, stock movement ledger.
- **Financial Reports:** Profit & Loss (Gross Profit − Operating Expenses − Payroll = Net Profit), Cashbook, Supplier Aging, Customer Aging.
- Exportable to PDF and CSV/Excel.

### 2.20 Prescriptions
- Capture and link doctor/patient prescription details (doctor name, patient name, diagnosis/notes, prescription image/scan) to POS sales for controlled/Rx medicines.

### 2.21 Notifications
- Real-time and persistent in-app alerts for: Low stock, Near-expiry / Expired batches, Pending supplier payments, Shift discrepancies, and System events.

### 2.22 Audit Logs
- Immutable, append-only log of all critical actions: logins, failed logins, price changes, stock adjustments, voided sales, returns, payroll runs, and settings changes (who, what, when, old value, new value, IP/device).

### 2.23 Settings
- Pharmacy profile (name, license/DRAP number, address, logo), tax rates, currency (PKR), language default (EN/UR), date format, receipt footer, expiry alert thresholds, and backup schedules.

---

## 3. Non-Functional Requirements

- **Performance:** POS barcode scan-to-cart response < 150ms; API p95 latency < 300ms.
- **Security:** JWT authentication, Argon2/bcrypt password hashing, strict RBAC, parameterized queries via Prisma, HTTPS/TLS.
- **Localization:** Full English (LTR) and Urdu (RTL) UI support, PKR formatting (`Rs. 1,250.00` / `PKR 1,250`), configurable date formats (`DD/MM/YYYY`, `YYYY-MM-DD`).
- **Reliability:** ACID-compliant PostgreSQL transactions for all financial and stock operations; automated daily backups with point-in-time recovery capability.
