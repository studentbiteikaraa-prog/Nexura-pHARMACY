import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createInMemoryPartiesPrisma } from './helpers/inMemoryPartiesPrisma.js';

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

test('Phase 7: Suppliers, Partial Purchases, GRN, Duplicate Invoices, Returns & Party Ledgers', async () => {
  const mem = await createInMemoryPartiesPrisma();
  const app = createApp(mem.db);

  const adminCookies = await loginAs(app, 'admin.test', 'AdminPass@2026');
  const cashierCookies = await loginAs(app, 'cashier.test', 'CashierPass@2026');

  // 1. Seed a medicine with Strip (10 tabs) conversion via Admin API
  const medRes = await request(app)
    .post('/api/v1/medicines')
    .set('Cookie', adminCookies)
    .send({
      sku: 'AMOX-500-P7',
      brandName: 'Amoxil 500mg',
      genericName: 'Amoxicillin',
      categoryId: mem.categoryId,
      manufacturerId: mem.manufacturerId,
      baseUnitId: mem.tabId,
      dosageForm: 'Capsule',
      strength: '500mg',
      defaultPurchasePrice: 12,
      defaultRetailPrice: 18,
      unitConversions: [{ fromUnitId: mem.stripId, toUnitId: mem.tabId, conversionFactor: 10 }],
    });
  assert.equal(medRes.status, 201);
  const medId = medRes.body.data.id as string;

  // 2. Cashier must be blocked from Supplier and Purchase endpoints
  const blockedSup = await request(app).get('/api/v1/suppliers').set('Cookie', cashierCookies);
  assert.equal(blockedSup.status, 403);
  const blockedPur = await request(app).get('/api/v1/purchases').set('Cookie', cashierCookies);
  assert.equal(blockedPur.status, 403);

  // 3. Create supplier with PKR 5,000 opening balance
  const supRes = await request(app).post('/api/v1/suppliers').set('Cookie', adminCookies).send({
    name: 'Muller & Phipps Distributors',
    companyName: 'M&P Healthcare Pvt Ltd',
    contactPerson: 'Tariq Mahmood',
    phone: '0300-5551122',
    address: 'Industrial Area, Lahore',
    ntnNumber: 'NTN-881234-1',
    openingBalance: 5000,
    paymentTerms: 'Net 30 Days',
  });
  assert.equal(supRes.status, 201);
  const supplierId = supRes.body.data.id as string;
  assert.equal(supRes.body.data.currentBalance, 5000);

  // 4. Create Purchase Order (receiveImmediately = false) with 2 batches + discount/tax/freight
  // Line 1: 5 strips = 50 tabs @ 10 = 500 + bonus 5 tabs
  // Line 2: 20 tabs @ 12 = 240
  // Subtotal = 740; -20 discount + 30 tax + 50 freight = 800 totalAmount
  const poPayload = {
    supplierId,
    supplierInvoiceNo: 'MP-INV-9001',
    dueDate: '2027-01-15',
    discount: 20,
    tax: 30,
    freightCharges: 50,
    additionalCharges: 0,
    receiveImmediately: false,
    items: [
      {
        medicineId: medId,
        unitId: mem.stripId,
        batchNumber: 'AMX-B1',
        mfgDate: '2026-01-01',
        expiryDate: '2028-01-01',
        quantityOrdered: 5,
        bonusQtyBase: 5,
        unitCostBase: 10,
        salePriceBase: 18,
      },
      {
        medicineId: medId,
        unitId: mem.tabId,
        batchNumber: 'AMX-B2',
        mfgDate: '2026-02-01',
        expiryDate: '2028-06-01',
        quantityOrdered: 20,
        bonusQtyBase: 0,
        unitCostBase: 12,
        salePriceBase: 18,
      },
    ],
    idempotencyKey: crypto.randomUUID(),
  };

  const poRes = await request(app)
    .post('/api/v1/purchases')
    .set('Cookie', adminCookies)
    .send(poPayload);
  assert.equal(poRes.status, 201);
  assert.equal(poRes.body.data.status, 'ORDERED');
  assert.equal(poRes.body.data.totalAmount, 800);
  const purchaseId = poRes.body.data.id as string;
  const item1Id = poRes.body.data.items[0].id as string;
  const item2Id = poRes.body.data.items[1].id as string;

  // Duplicate supplierInvoiceNo for same supplier must fail with 409
  const dupRes = await request(app)
    .post('/api/v1/purchases')
    .set('Cookie', adminCookies)
    .send({ ...poPayload, idempotencyKey: crypto.randomUUID() });
  assert.equal(dupRes.status, 409);

  // Stock and supplier payable MUST NOT increase before goods are received
  const batchesBeforeGrn = await request(app)
    .get(`/api/v1/batches?medicineId=${medId}`)
    .set('Cookie', adminCookies);
  assert.equal(batchesBeforeGrn.body.data.length, 0);

  const ledgerBeforeGrn = await request(app)
    .get(`/api/v1/suppliers/${supplierId}/ledger`)
    .set('Cookie', adminCookies);
  assert.equal(ledgerBeforeGrn.body.data.outstandingPayable, 5000);

  // 5. Verify invoice, then Partial Receive #1 (30 of 50 tabs of Batch 1 + 5 bonus = 35 units)
  const verifyRes = await request(app)
    .post(`/api/v1/purchases/${purchaseId}/verify`)
    .set('Cookie', adminCookies);
  assert.equal(verifyRes.status, 200);
  assert.ok(verifyRes.body.data.verifiedAt);

  const grn1Res = await request(app)
    .post(`/api/v1/purchases/${purchaseId}/receive`)
    .set('Cookie', adminCookies)
    .send({
      idempotencyKey: crypto.randomUUID(),
      items: [{ purchaseItemId: item1Id, quantityReceiveBase: 30 }],
    });
  assert.equal(grn1Res.status, 200);
  assert.equal(grn1Res.body.data.status, 'PARTIALLY_RECEIVED');

  const batchesAfterGrn1 = await request(app)
    .get(`/api/v1/batches?medicineId=${medId}`)
    .set('Cookie', adminCookies);
  assert.equal(batchesAfterGrn1.body.data.length, 1);
  assert.equal(batchesAfterGrn1.body.data[0].quantityAvailable, 35); // 30 + 5 bonus

  // Partial ledger credit: 30 * 10 = 300 -> 5000 + 300 = 5300
  const ledgerAfterGrn1 = await request(app)
    .get(`/api/v1/suppliers/${supplierId}/ledger`)
    .set('Cookie', adminCookies);
  assert.equal(ledgerAfterGrn1.body.data.outstandingPayable, 5300);

  // 6. Partial Receive #2 (remaining 20 of item1 + 20 of item2) -> status becomes RECEIVED, total payable increases to 5800
  const grn2Res = await request(app)
    .post(`/api/v1/purchases/${purchaseId}/receive`)
    .set('Cookie', adminCookies)
    .send({
      idempotencyKey: crypto.randomUUID(),
      items: [
        { purchaseItemId: item1Id, quantityReceiveBase: 20 },
        { purchaseItemId: item2Id, quantityReceiveBase: 20 },
      ],
    });
  assert.equal(grn2Res.status, 200);
  assert.equal(grn2Res.body.data.status, 'RECEIVED');

  const batchesAfterGrn2 = await request(app)
    .get(`/api/v1/batches?medicineId=${medId}`)
    .set('Cookie', adminCookies);
  assert.equal(batchesAfterGrn2.body.data.length, 2);
  const b1 = batchesAfterGrn2.body.data.find(
    (b: { batchNumber: string }) => b.batchNumber === 'AMX-B1',
  );
  const b2 = batchesAfterGrn2.body.data.find(
    (b: { batchNumber: string }) => b.batchNumber === 'AMX-B2',
  );
  assert.equal(b1.quantityAvailable, 55); // 50 ordered + 5 bonus
  assert.equal(b2.quantityAvailable, 20);

  const ledgerAfterGrn2 = await request(app)
    .get(`/api/v1/suppliers/${supplierId}/ledger`)
    .set('Cookie', adminCookies);
  assert.equal(ledgerAfterGrn2.body.data.totalPurchases, 800);
  assert.equal(ledgerAfterGrn2.body.data.outstandingPayable, 5800);

  // 7. Record partial supplier payment of PKR 500 against purchaseId + reject overpayment
  const payRes = await request(app)
    .post(`/api/v1/suppliers/${supplierId}/payments`)
    .set('Cookie', adminCookies)
    .send({
      purchaseId,
      paymentMethod: 'BANK_TRANSFER',
      amount: 500,
      referenceNo: 'FT-7721',
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(payRes.status, 201);
  assert.equal(payRes.body.data.remainingPayable, 5300);

  const overpayRes = await request(app)
    .post(`/api/v1/suppliers/${supplierId}/payments`)
    .set('Cookie', adminCookies)
    .send({
      purchaseId,
      paymentMethod: 'CASH',
      amount: 400, // remaining on this invoice is 300!
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(overpayRes.status, 400);

  // 8. Purchase Return: return 10 tabs from item2 (ordered/received 20 @ 12 = 120 debit), then block excessive return
  const excessRet = await request(app)
    .post('/api/v1/purchases/returns')
    .set('Cookie', adminCookies)
    .send({
      purchaseId,
      refundMethod: 'CREDIT',
      reason: 'Near short expiry batch',
      idempotencyKey: crypto.randomUUID(),
      items: [{ purchaseItemId: item2Id, quantityBase: 25 }],
    });
  assert.equal(excessRet.status, 400);

  const retRes = await request(app)
    .post('/api/v1/purchases/returns')
    .set('Cookie', adminCookies)
    .send({
      purchaseId,
      refundMethod: 'CREDIT',
      reason: 'Damaged outer packs',
      idempotencyKey: crypto.randomUUID(),
      items: [{ purchaseItemId: item2Id, quantityBase: 10 }],
    });
  assert.equal(retRes.status, 201);
  assert.equal(retRes.body.data.totalDebit, 120);

  const batchesAfterRet = await request(app)
    .get(`/api/v1/batches?medicineId=${medId}`)
    .set('Cookie', adminCookies);
  const b2After = batchesAfterRet.body.data.find(
    (b: { batchNumber: string }) => b.batchNumber === 'AMX-B2',
  );
  assert.equal(b2After.quantityAvailable, 10);

  const supLedgerFinal = await request(app)
    .get(`/api/v1/suppliers/${supplierId}/ledger`)
    .set('Cookie', adminCookies);
  // Opening 5000 + Purchase 800 - Payment 500 - Return 120 = 5180
  assert.equal(supLedgerFinal.body.data.outstandingPayable, 5180);

  // 9. Customer creation with opening balance + Credit Sale + Partial Receipt + Customer Ledger verification
  const custRes = await request(app).post('/api/v1/customers').set('Cookie', cashierCookies).send({
    name: 'Bilal Clinic',
    phone: '0321-7778899',
    address: 'Gulberg III, Lahore',
    customerType: 'CREDIT',
    openingBalance: 1000,
    creditLimit: 50000,
  });
  assert.equal(custRes.status, 201);
  const customerId = custRes.body.data.id as string;

  // Open cashier shift & make credit sale of 10 tabs * 18 = PKR 180 (paid 80 cash, 100 credit)
  const shiftRes = await request(app)
    .post('/api/v1/shifts/open')
    .set('Cookie', cashierCookies)
    .send({ openingCash: 2000 });
  assert.equal(shiftRes.status, 201);

  const saleRes = await request(app)
    .post('/api/v1/pos/sales')
    .set('Cookie', cashierCookies)
    .send({
      customerId,
      items: [{ medicineId: medId, unitId: mem.tabId, quantity: 10 }],
      payments: [
        { paymentMethod: 'CASH', amount: 80 },
        { paymentMethod: 'CREDIT', amount: 100 },
      ],
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(saleRes.status, 201);

  // Record customer partial payment of PKR 400
  const custPayRes = await request(app)
    .post(`/api/v1/customers/${customerId}/payments`)
    .set('Cookie', cashierCookies)
    .send({
      paymentMethod: 'CASH',
      amount: 400,
      referenceNo: 'RCPT-101',
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(custPayRes.status, 201);
  // 1000 opening + 100 credit sale - 400 payment = 700 receivable
  assert.equal(custPayRes.body.data.remainingReceivable, 700);

  const custLedgerRes = await request(app)
    .get(`/api/v1/customers/${customerId}/ledger`)
    .set('Cookie', cashierCookies);
  assert.equal(custLedgerRes.status, 200);
  assert.equal(custLedgerRes.body.data.openingBalance, 1000);
  assert.equal(custLedgerRes.body.data.totalSales, 100);
  assert.equal(custLedgerRes.body.data.totalPayments, 400);
  assert.equal(custLedgerRes.body.data.outstandingReceivable, 700);
});
