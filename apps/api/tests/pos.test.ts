import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createInMemoryPosPrisma } from './helpers/inMemoryPosPrisma.js';

test('POS & Billing Suite: Scan, Search, Multi-Product, Split/Partial, Concurrency, Idempotency, Print & Returns', async () => {
  const ctx = await createInMemoryPosPrisma();
  const app = createApp(ctx.db);
  const admin = request.agent(app);
  const cashier = request.agent(app);

  await admin
    .post('/api/v1/auth/login')
    .send({ identifier: 'admin.test', password: 'AdminPass@2026' });
  await cashier
    .post('/api/v1/auth/login')
    .send({ identifier: 'cashier.test', password: 'CashierPass@2026' });

  // Setup 2 medicines with barcodes, QR identifiers, unit conversions, and batches
  const med1Res = await admin.post('/api/v1/medicines').send({
    sku: 'PAN-500',
    brandName: 'Panadol 500mg',
    genericName: 'Paracetamol',
    categoryId: ctx.categoryId,
    manufacturerId: ctx.manufacturerId,
    baseUnitId: ctx.tabId,
    dosageForm: 'Tablet',
    barcode: '896100112233',
    qrIdentifier: 'QR-PAN-500',
    defaultPurchasePrice: 3,
    defaultRetailPrice: 5,
    unitConversions: [
      { fromUnitId: ctx.stripId, toUnitId: ctx.tabId, conversionFactor: 10, isDefaultSale: true },
    ],
  });
  assert.equal(med1Res.status, 201);
  const panId = med1Res.body.data.id as string;

  const med2Res = await admin.post('/api/v1/medicines').send({
    sku: 'RSK-20',
    brandName: 'Risek 20mg',
    genericName: 'Omeprazole',
    categoryId: ctx.categoryId,
    manufacturerId: ctx.manufacturerId,
    baseUnitId: ctx.tabId,
    dosageForm: 'Capsule',
    barcode: '896100998877',
    qrIdentifier: 'QR-RSK-20',
    defaultPurchasePrice: 18,
    defaultRetailPrice: 25,
  });
  assert.equal(med2Res.status, 201);
  const rskId = med2Res.body.data.id as string;

  // Add batches (Panadol: 25 tabs valid; Risek: 10 tabs valid + 50 expired)
  const bPan = await admin.post('/api/v1/batches').send({
    medicineId: panId,
    batchNumber: 'PAN-2705',
    mfgDate: '2026-01-01',
    expiryDate: '2027-05-01',
    purchasePrice: 3,
    salePrice: 5,
    quantityBase: 25,
    movementType: 'OPENING_STOCK',
  });
  assert.equal(bPan.status, 201);
  const panBatchId = bPan.body.data.id as string;

  await admin.post('/api/v1/batches').send({
    medicineId: rskId,
    batchNumber: 'RSK-EXP',
    mfgDate: '2025-01-01',
    expiryDate: '2026-01-01',
    purchasePrice: 18,
    salePrice: 25,
    quantityBase: 50,
    movementType: 'OPENING_STOCK',
  });

  await admin.post('/api/v1/batches').send({
    medicineId: rskId,
    batchNumber: 'RSK-2708',
    mfgDate: '2026-02-01',
    expiryDate: '2027-08-01',
    purchasePrice: 18,
    salePrice: 25,
    quantityBase: 10,
    movementType: 'OPENING_STOCK',
  });

  // 1 & 2 & 3. Barcode scan, QR scan & manual search by generic / manufacturer
  const byBarcode = await cashier.get('/api/v1/pos/catalog?q=896100112233');
  assert.equal(byBarcode.status, 200);
  assert.equal(byBarcode.body.data[0].brandName, 'Panadol 500mg');

  const byQr = await cashier.get('/api/v1/pos/catalog?q=QR-RSK-20');
  assert.equal(byQr.status, 200);
  assert.equal(byQr.body.data[0].totalAvailableBase, 10); // Excludes the 50 expired tabs

  const byGeneric = await cashier.get('/api/v1/pos/catalog?q=Omeprazole');
  assert.equal(byGeneric.body.data.length, 1);

  const byMfg = await cashier.get('/api/v1/pos/catalog?q=GSK%20Pakistan');
  assert.equal(byMfg.body.data.length, 2);

  // Quick customer creation from POS
  const custRes = await cashier.post('/api/v1/customers').send({
    name: 'Tariq Mahmood',
    phone: '0300-4112233',
    creditLimit: 5000,
  });
  assert.equal(custRes.status, 201);
  const customerId = custRes.body.data.id as string;

  // 4, 5, 6, 9, 10. Multi-product checkout with unit conversion, discounts, tax, split/partial payment & idempotency
  // 1 Strip Panadol (10 tabs * 5 = 50) + 2 Risek (2 * 25 = 50) = Subtotal 100
  // Line disc 5 + Invoice disc 5 => Net 90 + 10% tax (9) => Total 99
  // Split partial payment: 40 Cash + 30 Card => Remaining 29 on customer credit!
  const checkoutKey = crypto.randomUUID();
  const payload = {
    customerId,
    items: [
      { medicineId: panId, unitId: ctx.stripId, quantity: 1, lineDiscount: 5 },
      { medicineId: rskId, unitId: ctx.tabId, quantity: 2, lineDiscount: 0 },
    ],
    invoiceDiscount: 5,
    taxRatePercent: 10,
    payments: [
      { paymentMethod: 'CASH', amount: 40 },
      { paymentMethod: 'CARD', amount: 30, referenceNo: 'AUTH-991' },
    ],
    idempotencyKey: checkoutKey,
  };

  const saleRes = await cashier.post('/api/v1/pos/sales').send(payload);
  assert.equal(saleRes.status, 201);
  assert.equal(saleRes.body.data.subtotal, 100);
  assert.equal(saleRes.body.data.totalAmount, 99);
  assert.equal(saleRes.body.data.paidAmount, 70);
  assert.equal(saleRes.body.data.remainingBalance, 29);
  assert.equal(saleRes.body.data.paymentStatus, 'PARTIAL');
  assert.equal(saleRes.body.data.branchName, 'Nexra Pharmacy — Okara');

  // 9. Duplicate checkout with same idempotencyKey returns original invoice without re-deducting stock
  const dupRes = await cashier.post('/api/v1/pos/sales').send(payload);
  assert.equal(dupRes.status, 201);
  assert.equal(dupRes.body.data.id, saleRes.body.data.id);

  // Remaining Panadol stock must be 25 - 10 = 15 (not 5!)
  const afterDupCatalog = await cashier.get('/api/v1/pos/catalog?q=PAN-500');
  assert.equal(afterDupCatalog.body.data[0].totalAvailableBase, 15);

  // 7. Concurrent cashier sales racing for last 15 Panadol tabs (each tries to buy 10 tabs = 1 Strip)
  const [race1, race2] = await Promise.all([
    cashier.post('/api/v1/pos/sales').send({
      items: [{ medicineId: panId, unitId: ctx.stripId, quantity: 1, lineDiscount: 0 }],
      payments: [{ paymentMethod: 'CASH', amount: 50 }],
      idempotencyKey: crypto.randomUUID(),
    }),
    cashier.post('/api/v1/pos/sales').send({
      items: [{ medicineId: panId, unitId: ctx.stripId, quantity: 1, lineDiscount: 0 }],
      payments: [{ paymentMethod: 'CASH', amount: 50 }],
      idempotencyKey: crypto.randomUUID(),
    }),
  ]);
  const statuses = [race1.status, race2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 400]); // Exactly one succeeds, one fails with INSUFFICIENT_STOCK

  // 8. Insufficient stock & full transaction rollback (remaining Panadol = 5, Risek = 8; request 2 Panadol + 99 Risek -> rolls back Panadol too!)
  const rollbackRes = await cashier.post('/api/v1/pos/sales').send({
    items: [
      { medicineId: panId, unitId: ctx.tabId, quantity: 2, lineDiscount: 0 },
      { medicineId: rskId, unitId: ctx.tabId, quantity: 99, lineDiscount: 0 },
    ],
    payments: [{ paymentMethod: 'CASH', amount: 100 }],
    idempotencyKey: crypto.randomUUID(),
  });
  assert.equal(rollbackRes.status, 400);
  assert.equal(rollbackRes.body.error.code, 'INSUFFICIENT_STOCK');
  const postRollbackPan = await cashier.get('/api/v1/pos/catalog?q=PAN-500');
  assert.equal(postRollbackPan.body.data[0].totalAvailableBase, 5);

  // 11. Partial sales return restores stock & updates sale status
  const saleItemId = saleRes.body.data.items[0].id as string;
  const returnRes = await cashier.post('/api/v1/pos/returns').send({
    saleId: saleRes.body.data.id,
    refundMethod: 'CASH',
    reason: 'Customer returned 4 tablets',
    idempotencyKey: crypto.randomUUID(),
    items: [{ saleItemId, batchId: panBatchId, quantityBase: 4, restocked: true }],
  });
  assert.equal(returnRes.status, 201);

  const afterReturnPan = await cashier.get('/api/v1/pos/catalog?q=PAN-500');
  assert.equal(afterReturnPan.body.data[0].totalAvailableBase, 9);

  // 10. Verify thermal (58mm/80mm) & A4 print CSS rules exist in globals.css
  const css = await fs.readFile('../web/src/styles/globals.css', 'utf-8');
  assert.ok(css.includes('@media print'));
  assert.ok(css.includes('.print-58mm'));
  assert.ok(css.includes('.print-80mm'));
  assert.ok(css.includes('.print-a4'));
});
