import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createInMemoryAccountingPrisma } from './helpers/inMemoryAccountingPrisma.js';

async function loginAs(
  app: ReturnType<typeof createApp>,
  identifier: string,
  password: string,
): Promise<string[]> {
  const res = await request(app).post('/api/v1/auth/login').send({ identifier, password });
  assert.equal(res.status, 200);
  const cookies = res.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  return cookies;
}

test('Phase 10: Admin & Cashier Dashboards Reconcile with Sales, Expenses, P&L & Stock Valuation', async () => {
  const mem = await createInMemoryAccountingPrisma();
  const app = createApp(mem.db);

  const adminCookies = await loginAs(app, 'admin.test', 'AdminPass@2026');
  const cashierCookies = await loginAs(app, 'cashier.test', 'CashierPass@2026');

  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;

  // 1. Cashier MUST be blocked from Admin dashboard (403)
  assert.equal(
    (await request(app).get('/api/v1/dashboard/admin').set('Cookie', cashierCookies)).status,
    403,
  );

  // 2. Seed Medicine, Batches (1 near-expiry valid, 1 expired), Supplier, Customer, Expense & Staff
  const medRes = await request(app).post('/api/v1/medicines').set('Cookie', adminCookies).send({
    sku: 'PAN-D10',
    brandName: 'Panadol Extra',
    genericName: 'Paracetamol + Caffeine',
    categoryId: mem.categoryId,
    manufacturerId: mem.manufacturerId,
    baseUnitId: mem.tabId,
    dosageForm: 'Tablet',
    reorderLevel: 50,
    defaultPurchasePrice: 10,
    defaultRetailPrice: 20,
  });
  assert.equal(medRes.status, 201);
  const medId = medRes.body.data.id as string;

  // Batch 1: valid, near-expiry (15 days out), qty 30 @ cost 10 (= 300)
  const nearDate = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  const b1 = await request(app).post('/api/v1/batches').set('Cookie', adminCookies).send({
    medicineId: medId,
    batchNumber: 'NEAR-1',
    mfgDate: '2026-01-01',
    expiryDate: nearDate,
    purchasePrice: 10,
    salePrice: 20,
    quantityBase: 30,
    movementType: 'OPENING_STOCK',
  });
  assert.equal(b1.status, 201);

  // Batch 2: expired (10 days ago), qty 10 @ cost 10 (= 100)
  const expDate = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
  const b2 = await request(app).post('/api/v1/batches').set('Cookie', adminCookies).send({
    medicineId: medId,
    batchNumber: 'EXP-1',
    mfgDate: '2025-01-01',
    expiryDate: expDate,
    purchasePrice: 10,
    salePrice: 20,
    quantityBase: 10,
    movementType: 'OPENING_STOCK',
  });
  assert.equal(b2.status, 201);

  // Supplier with opening payable 1,200
  await request(app).post('/api/v1/suppliers').set('Cookie', adminCookies).send({
    name: 'Dashboard Pharma Dist',
    phone: '0300-1122334',
    openingBalance: 1200,
  });

  // Customer with opening receivable 500
  await request(app).post('/api/v1/customers').set('Cookie', cashierCookies).send({
    name: 'Clinic Walk-in Credit',
    phone: '0301-4455667',
    openingBalance: 500,
    creditLimit: 10000,
  });

  // Employee
  await request(app).post('/api/v1/hr/employees').set('Cookie', adminCookies).send({
    empCode: 'EMP-D10',
    fullName: 'Usman Cashier',
    phone: '0302-9988776',
    designation: 'Cashier',
    joiningDate: '2026-01-01',
    basicSalary: 30000,
  });

  // Expense: Shop Rent PKR 200
  const cats = (
    await request(app).get('/api/v1/finance/expense-categories').set('Cookie', adminCookies)
  ).body.data as Array<{ id: string; code: string }>;
  const rentCat = cats.find((c) => c.code === 'RENT')!;
  await request(app).post('/api/v1/finance/expenses').set('Cookie', adminCookies).send({
    categoryId: rentCat.id,
    amount: 200,
    expenseDate: today,
    description: 'Counter supplies',
    idempotencyKey: crypto.randomUUID(),
  });

  // Cashier opens shift, completes 1 sale (10 tabs @ 20 = 200, COGS = 100) + holds 1 invoice
  await request(app)
    .post('/api/v1/shifts/open')
    .set('Cookie', cashierCookies)
    .send({ openingCash: 1000 });
  await request(app)
    .post('/api/v1/pos/sales')
    .set('Cookie', cashierCookies)
    .send({
      items: [{ medicineId: medId, unitId: mem.tabId, quantity: 10 }],
      payments: [{ paymentMethod: 'CASH', amount: 200 }],
      idempotencyKey: crypto.randomUUID(),
    });
  await request(app)
    .post('/api/v1/pos/sales/hold')
    .set('Cookie', cashierCookies)
    .send({
      items: [{ medicineId: medId, unitId: mem.tabId, quantity: 2 }],
      idempotencyKey: crypto.randomUUID(),
    });

  // 3. Compare Admin Dashboard vs P&L and Financial Overview reports
  const [dashRes, pnlRes, ovRes] = await Promise.all([
    request(app)
      .get(`/api/v1/dashboard/admin?from=${monthStart}&to=${today}`)
      .set('Cookie', adminCookies),
    request(app)
      .get(`/api/v1/finance/reports/pnl?from=${monthStart}&to=${today}`)
      .set('Cookie', adminCookies),
    request(app)
      .get(`/api/v1/finance/reports/overview?from=${monthStart}&to=${today}`)
      .set('Cookie', adminCookies),
  ]);

  assert.equal(dashRes.status, 200);
  assert.equal(pnlRes.status, 200);
  assert.equal(ovRes.status, 200);

  const dash = dashRes.body.data;
  const pnl = pnlRes.body.data;
  const ov = ovRes.body.data;

  // Exact financial reconciliation between Dashboard and P&L / Overview
  assert.equal(dash.kpis.todaySales, 200);
  assert.equal(dash.kpis.monthlySales, pnl.netSales);
  assert.equal(dash.kpis.grossProfit, pnl.grossProfit); // 200 - 100 = 100
  assert.equal(dash.kpis.netProfit, pnl.netProfit); // 100 - 200 = -100
  assert.equal(dash.kpis.dailyExpenses, 200);
  assert.equal(dash.kpis.monthlyExpenses, pnl.operatingExpenses + pnl.payrollExpense);
  assert.equal(dash.kpis.totalStockValue, ov.stockValuationAtCost); // 20 remaining valid * 10 + 10 expired * 10 = 300
  assert.equal(dash.kpis.lowStockMedicines, 1); // 20 <= reorderLevel 50
  assert.equal(dash.kpis.nearExpiryBatches, 1);
  assert.equal(dash.kpis.expiredStock, 1);
  assert.equal(dash.kpis.customerReceivables, ov.totalCustomerReceivables); // 500
  assert.equal(dash.kpis.supplierPayables, ov.totalSupplierPayables); // 1200
  assert.equal(dash.kpis.totalStaff, 1);

  // Verify all 8 chart series exist and carry real data
  assert.ok(dash.charts.salesVsExpenses.length >= 1);
  assert.equal(dash.charts.monthlyProfitTrend.length, 6);
  assert.equal(dash.charts.expenseByCategory.length, 1);
  assert.equal(dash.charts.salesByMedicineCategory.length, 1);
  assert.equal(dash.charts.weeklySalesTrend.length, 7);
  assert.equal(dash.charts.monthlyRevenueComparison.length, 6);
  assert.equal(dash.charts.topSellingMedicines[0].name, 'Panadol Extra');
  assert.equal(dash.charts.stockByCategory[0].valueAtCost, ov.stockValuationAtCost);

  // 4. Verify Cashier Dashboard shows ONLY operational metrics and NEVER exposes profit/salary
  const cashierDashRes = await request(app)
    .get('/api/v1/dashboard/cashier')
    .set('Cookie', cashierCookies);
  assert.equal(cashierDashRes.status, 200);
  const cDash = cashierDashRes.body.data;
  assert.equal(cDash.todayPersonalSales, 200);
  assert.equal(cDash.invoiceCount, 1);
  assert.equal(cDash.heldInvoicesCount, 1);
  assert.equal(cDash.shift.openingCash, 1000);
  assert.equal(cDash.shift.expectedCash, 1200);
  assert.equal(cDash.recentTransactions.length, 1);

  const serializedCashier = JSON.stringify(cDash);
  assert.equal(serializedCashier.includes('grossProfit'), false);
  assert.equal(serializedCashier.includes('netProfit'), false);
  assert.equal(serializedCashier.includes('payroll'), false);
  assert.equal(serializedCashier.includes('purchasePrice'), false);
});
