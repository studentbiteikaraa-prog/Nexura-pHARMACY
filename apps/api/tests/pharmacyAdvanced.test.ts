import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createInMemoryPhase11Prisma } from './helpers/inMemoryPhase11Prisma.js';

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

test('Phase 11: Prescriptions, Alternatives, Safety Warnings, Expiry, Reorder, Loyalty, Notifications & Permission-Gated Exports', async () => {
  const mem = await createInMemoryPhase11Prisma();
  const app = createApp(mem.db);

  const adminCookies = await loginAs(app, 'admin.test', 'AdminPass@2026');
  const cashierCookies = await loginAs(app, 'cashier.test', 'CashierPass@2026');

  const today = new Date().toISOString().slice(0, 10);

  // 1. Seed Supplier, Medicine (reorder 50), Batches (near-expiry 20d & expired), Customer (near credit limit)
  const supRes = await request(app).post('/api/v1/suppliers').set('Cookie', adminCookies).send({
    name: 'Phase11 Medico Supply',
    phone: '0300-7788990',
    openingBalance: 60000,
  });
  assert.equal(supRes.status, 201);
  const supplierId = supRes.body.data.id as string;

  const medRes = await request(app).post('/api/v1/medicines').set('Cookie', adminCookies).send({
    sku: 'AUG-625',
    brandName: 'Augmentin 625mg',
    genericName: 'Amoxicillin + Clavulanic Acid',
    categoryId: mem.categoryId,
    manufacturerId: mem.manufacturerId,
    baseUnitId: mem.tabId,
    dosageForm: 'Tablet',
    strength: '625mg',
    reorderLevel: 50,
    defaultPurchasePrice: 20,
    defaultRetailPrice: 35,
  });
  assert.equal(medRes.status, 201);
  const medId = medRes.body.data.id as string;

  // Set Preferred Supplier
  const prefRes = await request(app)
    .patch(`/api/v1/pharmacy/medicines/${medId}/preferred-supplier`)
    .set('Cookie', adminCookies)
    .send({ preferredSupplierId: supplierId });
  assert.equal(prefRes.status, 200);

  // Batch 1: valid 20 days out, qty 30 (low stock <= 50, expiring <= 30d)
  const nearDate = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  await request(app).post('/api/v1/batches').set('Cookie', adminCookies).send({
    medicineId: medId,
    batchNumber: 'AUG-N20',
    mfgDate: '2026-01-01',
    expiryDate: nearDate,
    purchasePrice: 20,
    salePrice: 35,
    quantityBase: 30,
    supplierId,
    movementType: 'OPENING_STOCK',
  });

  // Batch 2: expired 5 days ago, qty 10 -> cost loss 200
  const expDate = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
  await request(app).post('/api/v1/batches').set('Cookie', adminCookies).send({
    medicineId: medId,
    batchNumber: 'AUG-EXP',
    mfgDate: '2025-01-01',
    expiryDate: expDate,
    purchasePrice: 20,
    salePrice: 35,
    quantityBase: 10,
    supplierId,
    movementType: 'OPENING_STOCK',
  });

  // Customer near credit limit (9,000 / 10,000 = 90% >= 80%)
  const custRes = await request(app).post('/api/v1/customers').set('Cookie', cashierCookies).send({
    name: 'Bilal Loyalty Member',
    phone: '0321-5551122',
    openingBalance: 9000,
    creditLimit: 10000,
  });
  assert.equal(custRes.status, 201);
  const customerId = custRes.body.data.id as string;

  // 2. Medicine Alternatives (Verified vs Unverified) & Safety Warnings
  const altUnverified = await request(app)
    .post('/api/v1/pharmacy/alternatives')
    .set('Cookie', adminCookies)
    .send({
      medicineId: medId,
      alternativeBrandName: 'Calamox 625mg',
      alternativeGenericName: 'Amoxicillin + Clavulanic Acid',
      relationshipType: 'BRAND_ALTERNATIVE',
      equivalentStrength: '625mg',
      dosageForm: 'Tablet',
      manufacturerName: 'Bosch Pharma',
      isVerified: false,
    });
  assert.equal(altUnverified.status, 201);
  assert.equal(altUnverified.body.data.isVerified, false);

  const altVerified = await request(app)
    .post('/api/v1/pharmacy/alternatives')
    .set('Cookie', adminCookies)
    .send({
      medicineId: medId,
      alternativeBrandName: 'Amoxiclav 625mg',
      alternativeGenericName: 'Amoxicillin + Clavulanic Acid',
      relationshipType: 'GENERIC_EQUIVALENT',
      equivalentStrength: '625mg',
      dosageForm: 'Tablet',
      manufacturerName: 'Sandoz',
      isVerified: true,
    });
  assert.equal(altVerified.status, 201);
  assert.equal(altVerified.body.data.isVerified, true);

  const warnRes = await request(app)
    .post('/api/v1/pharmacy/warnings')
    .set('Cookie', adminCookies)
    .send({
      medicineId: medId,
      severity: 'CRITICAL',
      title: 'Penicillin hypersensitivity caution',
      details: 'Verify patient has no beta-lactam allergy before dispensing.',
      referenceSource: 'BNF / DRAP Monogram',
      isActive: true,
    });
  assert.equal(warnRes.status, 201);

  // 3. Prescription Creation & Attachment to POS Checkout + Loyalty Earn & Redeem
  const rxRes = await request(app)
    .post('/api/v1/pharmacy/prescriptions')
    .set('Cookie', adminCookies)
    .send({
      referenceNo: 'RX-LHR-2026-001',
      customerId,
      patientName: 'Bilal Loyalty Member',
      doctorName: 'Dr. Ayesha Tariq',
      doctorLicense: 'PMDC-44512-P',
      prescribedAt: today,
      notes: 'Dispense exact course; verify allergy status',
      items: [{ medicineId: medId, dosage: '1+0+1', durationDays: 5, quantity: 10 }],
    });
  assert.equal(rxRes.status, 201);
  const rxId = rxRes.body.data.id as string;

  // Adjust loyalty points to test immediate redemption in POS (give 60 pts; minRedeem=50)
  const adjRes = await request(app)
    .post('/api/v1/pharmacy/loyalty/adjust')
    .set('Cookie', adminCookies)
    .send({ customerId, pointsDelta: 60, notes: 'Welcome member bonus' });
  assert.equal(adjRes.status, 201);

  // Open cashier shift & sell 10 tabs (@35 = 350 gross), redeem 50 points (= 50 PKR off => 300 net!)
  await request(app)
    .post('/api/v1/shifts/open')
    .set('Cookie', cashierCookies)
    .send({ openingCash: 1000 });

  const saleRes = await request(app)
    .post('/api/v1/pos/sales')
    .set('Cookie', cashierCookies)
    .send({
      customerId,
      prescriptionId: rxId,
      loyaltyRedeemPoints: 50,
      items: [{ medicineId: medId, unitId: mem.tabId, quantity: 10, lineDiscount: 0 }],
      payments: [{ paymentMethod: 'CASH', amount: 300 }],
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(saleRes.status, 201);
  assert.equal(saleRes.body.data.totalAmount, 300);

  // Verify prescription is now attached to the sale invoice
  const rxList = await request(app)
    .get('/api/v1/pharmacy/prescriptions?search=RX-LHR-2026-001')
    .set('Cookie', adminCookies);
  assert.equal(rxList.status, 200);
  assert.equal(rxList.body.data[0].saleId, saleRes.body.data.id);

  // Loyalty report should reflect +60 adjust, -50 redeem, +3 earned (300 / 100 * 1) = 13 outstanding
  const loyaltyRep = await request(app)
    .get('/api/v1/pharmacy/loyalty/report')
    .set('Cookie', adminCookies);
  assert.equal(loyaltyRep.status, 200);
  assert.equal(loyaltyRep.body.data.totalPointsOutstanding, 13);
  assert.equal(loyaltyRep.body.data.totalPointsRedeemed, 50);

  // 4. Expiry Dashboard (Custom period 25d) & Stock Reorder Suggestions
  const expDash = await request(app)
    .get('/api/v1/pharmacy/expiry-dashboard?days=25')
    .set('Cookie', adminCookies);
  assert.equal(expDash.status, 200);
  assert.equal(expDash.body.data.alertPeriodDays, 25);
  assert.equal(expDash.body.data.summary.expiredStockCostValue, 200);
  assert.equal(expDash.body.data.summary.expiringSoonCount, 1);

  const reorderRes = await request(app)
    .get('/api/v1/pharmacy/reorder-suggestions')
    .set('Cookie', adminCookies);
  assert.equal(reorderRes.status, 200);
  // Available after 10 sold = 20; reorderLevel=50 -> target=100 -> suggested=80
  const augReorder = reorderRes.body.data.find((r: { sku: string }) => r.sku === 'AUG-625');
  assert.ok(augReorder);
  assert.equal(augReorder.preferredSupplierName, 'Phase11 Medico Supply');
  assert.equal(augReorder.availableStockBase, 20);
  assert.equal(augReorder.suggestedOrderQty, 80);

  // 5. Notifications (low stock, expiry, supplier payable, customer credit warning) + deduplication
  const notif1 = await request(app)
    .get('/api/v1/pharmacy/notifications')
    .set('Cookie', adminCookies);
  assert.equal(notif1.status, 200);
  const types = new Set(notif1.body.data.map((n: { type: string }) => n.type));
  assert.ok(types.has('LOW_STOCK'));
  assert.ok(types.has('EXPIRY_CRITICAL'));
  assert.ok(types.has('CUSTOMER_CREDIT_LIMIT'));
  assert.ok(types.has('SUPPLIER_PAYABLE'));

  const firstCount = notif1.body.data.length;
  const notif2 = await request(app)
    .get('/api/v1/pharmacy/notifications')
    .set('Cookie', adminCookies);
  assert.equal(notif2.body.data.length, firstCount);

  // 6. Settings Update
  const putSettings = await request(app)
    .put('/api/v1/pharmacy/settings')
    .set('Cookie', adminCookies)
    .send({
      shopName: 'Al-Shifa Clinical Pharmacy',
      shopPhone: '+92-42-35761234',
      shopAddress: 'Gulberg III, Lahore',
      drugLicenseNo: 'DL-LHR-2026-0842',
      ntnNo: 'NTN-4481920-7',
      dateFormat: 'DD-MMM-YYYY',
      defaultTaxRate: 0,
      expiryAlertDays: [30, 60, 90],
      lowStockDefaultReorder: 20,
      customerCreditWarningPercent: 80,
      supplierPayableAlertThreshold: 50000,
      loyalty: { enabled: true, pointsPer100Pkr: 2, pkrPerPoint: 1, minRedeemPoints: 25 },
    });
  assert.equal(putSettings.status, 200);

  // 7. Permission-Gated Exports (CSV, XLSX, PDF)
  // Cashier blocked from confidential financial/cost/audit exports
  assert.equal(
    (await request(app).get('/api/v1/exports/profit-loss?format=pdf').set('Cookie', cashierCookies))
      .status,
    403,
  );
  assert.equal(
    (
      await request(app)
        .get('/api/v1/exports/expiry-loss?format=xlsx')
        .set('Cookie', cashierCookies)
    ).status,
    403,
  );
  assert.equal(
    (await request(app).get('/api/v1/exports/audit-logs?format=csv').set('Cookie', cashierCookies))
      .status,
    403,
  );

  // Admin downloads valid CSV, XLSX (ZIP signature PK), and PDF (%PDF-1.4 header)
  const csvExp = await request(app)
    .get('/api/v1/exports/expiry-loss?format=csv')
    .set('Cookie', adminCookies);
  assert.equal(csvExp.status, 200);
  assert.match(String(csvExp.headers['content-type']), /text\/csv/);
  assert.ok(csvExp.text.includes('Augmentin 625mg'));

  const xlsxExp = await request(app)
    .get('/api/v1/exports/reorder-suggestions?format=xlsx')
    .set('Cookie', adminCookies)
    .buffer(true)
    .parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
  assert.equal(xlsxExp.status, 200);
  assert.equal((xlsxExp.body as Buffer).subarray(0, 2).toString('ascii'), 'PK');

  const pdfExp = await request(app)
    .get(`/api/v1/exports/profit-loss?format=pdf&from=${today}&to=${today}`)
    .set('Cookie', adminCookies)
    .buffer(true)
    .parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
  assert.equal(pdfExp.status, 200);
  assert.equal((pdfExp.body as Buffer).subarray(0, 8).toString('ascii'), '%PDF-1.4');

  // 8. Audit Log filtering
  const auditRes = await request(app)
    .get('/api/v1/audit-logs?action=DATA_EXPORT')
    .set('Cookie', adminCookies);
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.body.data.length >= 3);
});
