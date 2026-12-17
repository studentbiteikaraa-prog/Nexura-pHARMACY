import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  allocateFefoBatches,
  calculateMarginPercent,
  convertToBaseUnits,
} from '../src/utils/fefo.js';
import { createInMemoryInventoryPrisma } from './helpers/inMemoryInventoryPrisma.js';

test('Unit conversions support multi-tier packaging and per-medicine independence', () => {
  // Medicine A: 1 Box = 10 Strips, 1 Strip = 10 Tablets
  const convA = [
    { fromUnitId: 'BOX', toUnitId: 'STRIP', conversionFactor: 10 },
    { fromUnitId: 'STRIP', toUnitId: 'TAB', conversionFactor: 10 },
  ];
  assert.equal(convertToBaseUnits(2, 'BOX', 'TAB', convA), 200);
  assert.equal(convertToBaseUnits(3, 'STRIP', 'TAB', convA), 30);
  assert.equal(convertToBaseUnits(5, 'TAB', 'TAB', convA), 5);

  // Medicine B: 1 Strip = 6 Tablets (independent conversion)
  const convB = [{ fromUnitId: 'STRIP', toUnitId: 'TAB', conversionFactor: 6 }];
  assert.equal(convertToBaseUnits(2, 'STRIP', 'TAB', convB), 12);
});

test('FEFO allocation selects earliest valid expiry and excludes expired/blocked batches', () => {
  const now = new Date('2026-12-17T00:00:00Z');
  const batches = [
    {
      id: 'b-expired',
      batchNumber: 'EXP-2611',
      expiryDate: new Date('2026-11-30T00:00:00Z'),
      createdAt: new Date('2026-01-01T00:00:00Z'),
      quantityAvailable: 50,
      isBlocked: false,
      purchasePrice: 10,
      salePrice: 15,
    },
    {
      id: 'b-blocked',
      batchNumber: 'BLK-2701',
      expiryDate: new Date('2027-01-15T00:00:00Z'),
      createdAt: new Date('2026-01-02T00:00:00Z'),
      quantityAvailable: 50,
      isBlocked: true,
      purchasePrice: 10,
      salePrice: 15,
    },
    {
      id: 'b-later',
      batchNumber: 'OK-2709',
      expiryDate: new Date('2027-09-01T00:00:00Z'),
      createdAt: new Date('2026-02-01T00:00:00Z'),
      quantityAvailable: 40,
      isBlocked: false,
      purchasePrice: 11,
      salePrice: 15,
    },
    {
      id: 'b-earliest',
      batchNumber: 'OK-2702',
      expiryDate: new Date('2027-02-01T00:00:00Z'),
      createdAt: new Date('2026-03-01T00:00:00Z'),
      quantityAvailable: 6,
      isBlocked: false,
      purchasePrice: 10,
      salePrice: 15,
    },
  ];

  // Allocate 10 units -> takes 6 from OK-2702 and 4 from OK-2709
  const res = allocateFefoBatches('med-1', batches, 10, { now });
  assert.equal(res.allocatedQtyBase, 10);
  assert.equal(res.shortfallQtyBase, 0);
  assert.equal(res.slices.length, 2);
  assert.equal(res.slices[0]?.batchNumber, 'OK-2702');
  assert.equal(res.slices[0]?.allocatedQtyBase, 6);
  assert.equal(res.slices[1]?.batchNumber, 'OK-2709');
  assert.equal(res.slices[1]?.allocatedQtyBase, 4);

  // Manual selection of expired or blocked batch is rejected
  assert.throws(
    () => allocateFefoBatches('med-1', batches, 1, { now, manualBatchId: 'b-expired' }),
    /expired/i,
  );
  assert.throws(
    () => allocateFefoBatches('med-1', batches, 1, { now, manualBatchId: 'b-blocked' }),
    /blocked/i,
  );
});

test('Inventory API: duplicate barcodes, multi-batch, FEFO, negative stock, adjustments & price history', async () => {
  const ctx = await createInMemoryInventoryPrisma();
  const app = createApp(ctx.db);
  const admin = request.agent(app);

  const loginRes = await admin
    .post('/api/v1/auth/login')
    .send({ identifier: 'admin.test', password: 'AdminPass@2026' });
  assert.equal(loginRes.status, 200);

  // 1. Register medicine with barcode, QR, unit conversions, and rates
  const medRes = await admin.post('/api/v1/medicines').send({
    sku: 'AUG-625',
    brandName: 'Augmentin 625mg',
    genericName: 'Co-Amoxiclav',
    categoryId: ctx.categoryId,
    manufacturerId: ctx.manufacturerId,
    baseUnitId: ctx.tabId,
    dosageForm: 'Tablet',
    strength: '625mg',
    barcode: '896100001234',
    qrIdentifier: 'QR-AUG-625',
    rackLocation: 'RACK-A2',
    isControlledRx: true,
    defaultPurchasePrice: 340,
    defaultRetailPrice: 420,
    unitConversions: [
      { fromUnitId: ctx.boxId, toUnitId: ctx.stripId, conversionFactor: 10, isDefaultSale: false },
      { fromUnitId: ctx.stripId, toUnitId: ctx.tabId, conversionFactor: 6, isDefaultSale: true },
    ],
  });
  assert.equal(medRes.status, 201);
  const medId = medRes.body.data.id as string;

  // 2. Duplicate barcode & duplicate QR rejected with 409
  const dupBarcodeRes = await admin.post('/api/v1/medicines').send({
    sku: 'OTHER-SKU',
    brandName: 'Other Med',
    genericName: 'Amoxicillin',
    categoryId: ctx.categoryId,
    manufacturerId: ctx.manufacturerId,
    baseUnitId: ctx.tabId,
    dosageForm: 'Tablet',
    barcode: '896100001234',
  });
  assert.equal(dupBarcodeRes.status, 409);
  assert.equal(dupBarcodeRes.body.error.code, 'DUPLICATE_BARCODE');

  // 3. Multiple batches (one expired, two valid)
  const expBatchRes = await admin.post('/api/v1/batches').send({
    medicineId: medId,
    batchNumber: 'AUG-OLD-EXP',
    mfgDate: '2025-01-01',
    expiryDate: '2026-01-15',
    purchasePrice: 300,
    salePrice: 400,
    quantityBase: 20,
    movementType: 'OPENING_STOCK',
  });
  assert.equal(expBatchRes.status, 201);

  const b1Res = await admin.post('/api/v1/batches').send({
    medicineId: medId,
    batchNumber: 'AUG-2703',
    mfgDate: '2026-03-01',
    expiryDate: '2027-03-15',
    purchasePrice: 340,
    salePrice: 420,
    quantityBase: 12,
    movementType: 'OPENING_STOCK',
  });
  assert.equal(b1Res.status, 201);
  const b1Id = b1Res.body.data.id as string;

  const b2Res = await admin.post('/api/v1/batches').send({
    medicineId: medId,
    batchNumber: 'AUG-2709',
    mfgDate: '2026-06-01',
    expiryDate: '2027-09-15',
    purchasePrice: 350,
    salePrice: 430,
    quantityBase: 30,
    movementType: 'PURCHASE_IN',
  });
  assert.equal(b2Res.status, 201);

  // 4. Scan barcode -> resolves medicine & suggests earliest non-expired FEFO batch (AUG-2703)
  const scanRes = await admin.get('/api/v1/medicines/scan/896100001234');
  assert.equal(scanRes.status, 200);
  assert.equal(scanRes.body.data.suggestedFefoBatch.batchNumber, 'AUG-2703');

  // 5. Negative stock prevention on batch adjustment
  const negRes = await admin.post(`/api/v1/batches/${b1Id}/adjust`).send({
    quantityChange: -999,
    adjustmentKind: 'ADJUSTMENT',
    reason: 'Attempt over-deduction',
    idempotencyKey: crypto.randomUUID(),
  });
  assert.equal(negRes.status, 400);
  assert.equal(negRes.body.error.code, 'NEGATIVE_STOCK_PREVENTED');

  // 6. Valid damaged adjustment -> creates stock_adjustment, stock_movement & audit_log
  const adjKey = crypto.randomUUID();
  const adjRes = await admin.post(`/api/v1/batches/${b1Id}/adjust`).send({
    quantityChange: -2,
    adjustmentKind: 'DAMAGED',
    reason: 'Water damaged strip',
    idempotencyKey: adjKey,
  });
  assert.equal(adjRes.status, 200);
  assert.equal(adjRes.body.data.quantityAvailable, 10);
  assert.equal(adjRes.body.data.damagedQuantity, 2);
  assert.ok(ctx.auditLogs.some((a) => a.action === 'STOCK_ADJUSTED'));

  // 7. Rate update records price history + margin + audit log
  const rateRes = await admin.put(`/api/v1/medicines/${medId}/rates`).send({
    purchasePrice: 360,
    retailPrice: 450,
    wholesalePrice: 400,
    specialPrice: 430,
    reason: 'Manufacturer price revision',
  });
  assert.equal(rateRes.status, 200);
  assert.equal(rateRes.body.data.marginPercent, calculateMarginPercent(360, 450));
  assert.ok(ctx.auditLogs.some((a) => a.action === 'PRICE_RATE_UPDATED'));

  const histRes = await admin.get(`/api/v1/medicines/${medId}/price-history`);
  assert.equal(histRes.status, 200);
  assert.equal(histRes.body.data.length, 1);
});
