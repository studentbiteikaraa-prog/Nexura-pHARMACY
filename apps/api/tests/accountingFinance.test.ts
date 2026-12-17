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

test('Phase 9: Expenses, Recurring, Cashbook, Double-Entry Journals, P&L & COGS Verification', async () => {
  const mem = await createInMemoryAccountingPrisma();
  const app = createApp(mem.db);

  const adminCookies = await loginAs(app, 'admin.test', 'AdminPass@2026');
  const cashierCookies = await loginAs(app, 'cashier.test', 'CashierPass@2026');

  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  // 1. Cashier blocked from Finance & P&L routes
  assert.equal(
    (await request(app).get('/api/v1/finance/expenses').set('Cookie', cashierCookies)).status,
    403,
  );
  assert.equal(
    (await request(app).get('/api/v1/finance/reports/pnl').set('Cookie', cashierCookies)).status,
    403,
  );

  // 2. Verify all 12 default expense categories + add custom category + block PAYROLL manual expense
  const catRes = await request(app)
    .get('/api/v1/finance/expense-categories')
    .set('Cookie', adminCookies);
  assert.equal(catRes.status, 200);
  const categories = catRes.body.data as Array<{ id: string; code: string; name: string }>;
  assert.ok(categories.length >= 12);
  const rentCat = categories.find((c) => c.code === 'RENT')!;
  const elecCat = categories.find((c) => c.code === 'ELECTRICITY')!;
  const payrollCat = categories.find((c) => c.code === 'PAYROLL')!;

  const customCatRes = await request(app)
    .post('/api/v1/finance/expense-categories')
    .set('Cookie', adminCookies)
    .send({ code: 'GENERATOR_FUEL', name: 'Generator Fuel' });
  assert.equal(customCatRes.status, 201);

  const blockedPayrollExp = await request(app)
    .post('/api/v1/finance/expenses')
    .set('Cookie', adminCookies)
    .send({
      categoryId: payrollCat.id,
      amount: 5000,
      expenseDate: today,
      description: 'Attempt manual salary entry',
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(blockedPayrollExp.status, 400);

  // 3. Create Cash in Hand (opening 50,000) & Bank Account (opening 100,000) + Transfer 10,000 + Adj IN 500 + Other Income 1,500
  const cashAccRes = await request(app)
    .post('/api/v1/finance/accounts')
    .set('Cookie', adminCookies)
    .send({ name: 'Main Counter Cash', accountType: 'CASH_DRAWER', openingBalance: 50000 });
  assert.equal(cashAccRes.status, 201);
  const cashAccId = cashAccRes.body.data.id as string;

  const bankAccRes = await request(app)
    .post('/api/v1/finance/accounts')
    .set('Cookie', adminCookies)
    .send({
      name: 'Meezan Bank Current',
      accountType: 'BANK_ACCOUNT',
      bankName: 'Meezan Bank',
      accountNumber: 'PK12MEZN0001',
      openingBalance: 100000,
    });
  assert.equal(bankAccRes.status, 201);
  const bankAccId = bankAccRes.body.data.id as string;

  const trRes = await request(app)
    .post('/api/v1/finance/cash-transfers')
    .set('Cookie', adminCookies)
    .send({
      fromAccountId: cashAccId,
      toAccountId: bankAccId,
      amount: 10000,
      description: 'Daily bank deposit',
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(trRes.status, 201);

  const adjRes = await request(app)
    .post('/api/v1/finance/cash-adjustments')
    .set('Cookie', adminCookies)
    .send({
      cashAccountId: cashAccId,
      direction: 'IN',
      amount: 500,
      reason: 'Drawer float count reconciliation',
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(adjRes.status, 201);

  const otherIncRes = await request(app)
    .post('/api/v1/finance/other-income')
    .set('Cookie', adminCookies)
    .send({
      cashAccountId: cashAccId,
      paymentMethod: 'CASH',
      amount: 1500,
      entryDate: today,
      description: 'Supplier shelf display rebate',
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(otherIncRes.status, 201);

  // 4. Recurring Expense (Monthly Rent PKR 20,000 due today): generates PENDING without paying cash; second run does NOT duplicate
  const recSchedRes = await request(app)
    .post('/api/v1/finance/recurring-expenses')
    .set('Cookie', adminCookies)
    .send({
      categoryId: rentCat.id,
      title: 'Shop Rent Gulberg',
      paymentMethod: 'CASH',
      amount: 20000,
      frequency: 'MONTHLY',
      nextDueDate: today,
    });
  assert.equal(recSchedRes.status, 201);

  const gen1Res = await request(app)
    .post('/api/v1/finance/recurring-expenses/generate-due')
    .set('Cookie', adminCookies)
    .send({ asOfDate: today });
  assert.equal(gen1Res.status, 201);
  assert.equal(gen1Res.body.data.length, 1);
  assert.equal(gen1Res.body.data[0].approvalStatus, 'PENDING');
  const pendingRentId = gen1Res.body.data[0].id as string;

  // Running again MUST NOT duplicate
  const gen2Res = await request(app)
    .post('/api/v1/finance/recurring-expenses/generate-due')
    .set('Cookie', adminCookies)
    .send({ asOfDate: today });
  assert.equal(gen2Res.status, 201);
  assert.equal(gen2Res.body.data.length, 0);

  // Before approval, cash balance is 50,000 - 10,000 + 500 + 1,500 = 42,000 (not paid yet!)
  const preApproveAccounts = await request(app)
    .get('/api/v1/finance/accounts')
    .set('Cookie', adminCookies);
  const cashBeforeApprove = preApproveAccounts.body.data.find(
    (a: { id: string }) => a.id === cashAccId,
  );
  assert.equal(cashBeforeApprove.currentBalance, 42000);

  // Approve & pay recurring rent (20,000) + record electricity expense (3,000) = 23,000 Operating Expenses
  const appRentRes = await request(app)
    .post(`/api/v1/finance/expenses/${pendingRentId}/approve`)
    .set('Cookie', adminCookies)
    .send({ action: 'APPROVED', cashAccountId: cashAccId, paymentMethod: 'CASH' });
  assert.equal(appRentRes.status, 200);

  const elecExpRes = await request(app)
    .post('/api/v1/finance/expenses')
    .set('Cookie', adminCookies)
    .send({
      categoryId: elecCat.id,
      cashAccountId: cashAccId,
      expenseType: 'MONTHLY',
      paymentMethod: 'CASH',
      amount: 3000,
      expenseDate: today,
      description: 'LESCO Electricity Bill',
      approvalStatus: 'APPROVED',
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(elecExpRes.status, 201);

  // 5. Known Inventory Purchase + POS Sale + Discount + Return + Payroll Transactions for exact P&L
  // Create medicine
  const medRes = await request(app).post('/api/v1/medicines').set('Cookie', adminCookies).send({
    sku: 'AUG-625-P9',
    brandName: 'Augmentin 625mg',
    genericName: 'Co-Amoxiclav',
    categoryId: mem.categoryId,
    manufacturerId: mem.manufacturerId,
    baseUnitId: mem.tabId,
    dosageForm: 'Tablet',
    defaultPurchasePrice: 100,
    defaultRetailPrice: 200,
  });
  assert.equal(medRes.status, 201);
  const medId = medRes.body.data.id as string;

  // Create Supplier + Purchase 20 tabs @ 100 = 2,000 (Asset, NOT an expense!)
  const supRes = await request(app)
    .post('/api/v1/suppliers')
    .set('Cookie', adminCookies)
    .send({ name: 'GSK Distributor', phone: '0300-8889900' });
  assert.equal(supRes.status, 201);

  const purRes = await request(app)
    .post('/api/v1/purchases')
    .set('Cookie', adminCookies)
    .send({
      supplierId: supRes.body.data.id,
      receiveImmediately: true,
      items: [
        {
          medicineId: medId,
          unitId: mem.tabId,
          batchNumber: 'AUG-P9',
          mfgDate: '2026-01-01',
          expiryDate: '2028-01-01',
          quantityOrdered: 20,
          unitCostBase: 100,
          salePriceBase: 200,
        },
      ],
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(purRes.status, 201);

  // POS Sale: 10 tabs @ 200 = Gross 2,000, Invoice Discount 200 -> Cash Paid 1,800, Batch COGS = 1,000
  await request(app)
    .post('/api/v1/shifts/open')
    .set('Cookie', cashierCookies)
    .send({ openingCash: 0 });
  const saleRes = await request(app)
    .post('/api/v1/pos/sales')
    .set('Cookie', cashierCookies)
    .send({
      items: [{ medicineId: medId, unitId: mem.tabId, quantity: 10 }],
      invoiceDiscount: 200,
      payments: [{ paymentMethod: 'CASH', amount: 1800 }],
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(saleRes.status, 201);
  const saleId = saleRes.body.data.id as string;
  const saleItemId = saleRes.body.data.items[0].id as string;
  const batchId = saleRes.body.data.items[0].batches[0].batchId as string;

  // POS Return: 2 tabs (restocked), Refund = 2 * (1800/10) = 360 Cash, Returned COGS = 200
  const retRes = await request(app)
    .post('/api/v1/pos/returns')
    .set('Cookie', cashierCookies)
    .send({
      saleId,
      refundMethod: 'CASH',
      reason: 'Customer returned unopened pack',
      idempotencyKey: crypto.randomUUID(),
      items: [{ saleItemId, batchId, quantityBase: 2, restocked: true }],
    });
  assert.equal(retRes.status, 201);

  // Payroll: 1 employee Basic 15,000 -> Generate, Finalize (15,000 expense), Pay Bank 15,000 (0 extra expense!)
  await request(app).post('/api/v1/hr/employees').set('Cookie', adminCookies).send({
    empCode: 'EMP-P9',
    fullName: 'Bilal Pharmacist',
    phone: '0301-1234567',
    designation: 'Pharmacist',
    joiningDate: '2026-01-01',
    salaryPaymentMethod: 'BANK_TRANSFER',
    basicSalary: 15000,
  });
  const genPr = await request(app)
    .post('/api/v1/hr/payroll/generate')
    .set('Cookie', adminCookies)
    .send({ payrollMonth: month, idempotencyKey: crypto.randomUUID() });
  assert.equal(genPr.status, 201);
  const payrollId = genPr.body.data[0].id as string;

  const finPr = await request(app)
    .post('/api/v1/hr/payroll/finalize')
    .set('Cookie', adminCookies)
    .send({ payrollId, idempotencyKey: crypto.randomUUID() });
  assert.equal(finPr.status, 200);

  const payPr = await request(app)
    .post(`/api/v1/hr/payroll/${payrollId}/payments`)
    .set('Cookie', adminCookies)
    .send({ paymentMethod: 'BANK_TRANSFER', amount: 15000, idempotencyKey: crypto.randomUUID() });
  assert.equal(payPr.status, 201);

  // 6. Unbalanced manual journal entry MUST fail with 400
  const coaRes = await request(app)
    .get('/api/v1/finance/chart-of-accounts')
    .set('Cookie', adminCookies);
  const coaList = coaRes.body.data as Array<{ id: string; code: string }>;
  const cashCoa = coaList.find((a) => a.code === '1010')!;
  const bankCoa = coaList.find((a) => a.code === '1020')!;

  const badJournal = await request(app)
    .post('/api/v1/finance/journals')
    .set('Cookie', adminCookies)
    .send({
      description: 'Unbalanced test entry',
      lines: [
        { accountId: cashCoa.id, debit: 500, credit: 0 },
        { accountId: bankCoa.id, debit: 0, credit: 400 },
      ],
    });
  assert.equal(badJournal.status, 400);

  // 7. Verify P&L, Stock Valuation, Cash Balance & Journal Balance against exact underlying formulas
  const ovRes = await request(app)
    .get(`/api/v1/finance/reports/overview?from=${month}-01&to=${today}`)
    .set('Cookie', adminCookies);
  assert.equal(ovRes.status, 200);
  const ov = ovRes.body.data;

  assert.equal(ov.pnl.grossSales, 2000);
  assert.equal(ov.pnl.salesDiscounts, 200);
  assert.equal(ov.pnl.salesReturns, 400);
  assert.equal(ov.pnl.netSales, 1400); // 2000 - 400 - 200
  assert.equal(ov.pnl.cogs, 1000);
  assert.equal(ov.pnl.returnedCogs, 200);
  assert.equal(ov.pnl.netCogs, 800);
  assert.equal(ov.pnl.grossProfit, 600); // 1400 - 800
  assert.equal(ov.pnl.operatingExpenses, 23000); // 20000 rent + 3000 electricity
  assert.equal(ov.pnl.payrollExpense, 15000); // NOT double-counted!
  assert.equal(ov.pnl.otherIncome, 2000); // 1500 rebate + 500 adj IN
  assert.equal(ov.pnl.netProfit, -35400); // 600 - 23000 - 15000 + 2000
  assert.equal(ov.pnl.inventoryPurchasesCostNote, 2000); // Not deducted from Net Profit

  assert.equal(ov.stockValuationAtCost, 1200); // 12 remaining tabs * 100
  assert.equal(ov.stockUnitsBase, 12);
  assert.equal(ov.totalSupplierPayables, 2000);

  // Cash balance: 50,000 - 10,000 (transfer) + 500 (adj) + 1,500 (other inc) - 20,000 (rent) - 3,000 (elec) + 1,800 (sale) - 400 (refund) = 20,400
  assert.equal(ov.cashbookSummary.closingBalance, 20400);
  // Bank balance: 100,000 + 10,000 (transfer) - 15,000 (salary paid) = 95,000
  assert.equal(ov.bankbookSummary.closingBalance, 95000);

  // All double-entry journal lines must strictly balance
  assert.equal(ov.journalBalanceCheck.isBalanced, true);
  assert.equal(ov.journalBalanceCheck.totalDebits, ov.journalBalanceCheck.totalCredits);
  assert.ok(ov.journalBalanceCheck.totalDebits > 0);
});
