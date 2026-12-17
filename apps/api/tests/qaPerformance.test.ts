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

test('Phase 12 QA: Security Hardening, Input Sanitization & Large-Scale Performance', async () => {
  const mem = await createInMemoryPhase11Prisma();
  const app = createApp(mem.db);

  const adminCookies = await loginAs(app, 'admin.test', 'AdminPass@2026');
  const cashierCookies = await loginAs(app, 'cashier.test', 'CashierPass@2026');

  // 1. Security Headers & Rate-Limit Headers
  const livenessRes = await request(app).get('/health');
  assert.equal(livenessRes.status, 200);
  assert.equal(livenessRes.headers['x-content-type-options'], 'nosniff');

  const rateRes = await request(app).get('/api/v1/medicines').set('Cookie', adminCookies);
  assert.equal(rateRes.status, 200);
  assert.ok(rateRes.headers['x-ratelimit-limit']);

  // 2. Invalid/Tampered Session Token Rejection
  const tamperedRes = await request(app)
    .get('/api/v1/dashboard/admin')
    .set('Cookie', ['pharmacy_access_token=invalid.jwt.token']);
  assert.equal(tamperedRes.status, 401);

  // 3. SQLi-style & XSS-style Input Sanitization
  const sqliSearch = await request(app)
    .get("/api/v1/medicines?search='; DROP TABLE medicines; --")
    .set('Cookie', adminCookies);
  assert.equal(sqliSearch.status, 200);
  assert.ok(Array.isArray(sqliSearch.body.data));

  const xssCust = await request(app).post('/api/v1/customers').set('Cookie', cashierCookies).send({
    name: '<script>alert("xss")</script> Patient',
    phone: '0300-0001122',
    openingBalance: 0,
    creditLimit: 5000,
  });
  assert.equal(xssCust.status, 201);

  // 4. Scale & Performance: 250 Medicines + 250 Batches + Concurrent POS Checkouts
  const medIds: string[] = [];
  const tSeedStart = performance.now();
  for (let i = 0; i < 250; i++) {
    const medRes = await request(app)
      .post('/api/v1/medicines')
      .set('Cookie', adminCookies)
      .send({
        sku: `PERF-${String(i).padStart(4, '0')}`,
        brandName: `PerfMed ${i}`,
        genericName: `Generic ${i % 25}`,
        categoryId: mem.categoryId,
        manufacturerId: mem.manufacturerId,
        baseUnitId: mem.tabId,
        dosageForm: 'Tablet',
        reorderLevel: 10,
        defaultPurchasePrice: 10,
        defaultRetailPrice: 20,
      });
    assert.equal(medRes.status, 201);
    const id = medRes.body.data.id as string;
    medIds.push(id);

    await request(app)
      .post('/api/v1/batches')
      .set('Cookie', adminCookies)
      .send({
        medicineId: id,
        batchNumber: `B-${i}`,
        mfgDate: '2026-01-01',
        expiryDate: '2028-12-31',
        purchasePrice: 10,
        salePrice: 20,
        quantityBase: 100,
        movementType: 'OPENING_STOCK',
      });
  }
  const seedMs = performance.now() - tSeedStart;
  assert.ok(seedMs < 15000, `Seeding 250 medicines took ${seedMs.toFixed(0)}ms`);

  // POS Catalog search latency
  const tSearchStart = performance.now();
  const catRes = await request(app)
    .get('/api/v1/pos/catalog?q=PerfMed 24')
    .set('Cookie', cashierCookies);
  const searchMs = performance.now() - tSearchStart;
  assert.equal(catRes.status, 200);
  assert.ok(catRes.body.data.length > 0);
  assert.ok(searchMs < 500, `Catalog search took ${searchMs.toFixed(0)}ms`);

  // Concurrent POS checkouts
  await request(app)
    .post('/api/v1/shifts/open')
    .set('Cookie', cashierCookies)
    .send({ openingCash: 500 });

  const tPosStart = performance.now();
  const checkouts = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      request(app)
        .post('/api/v1/pos/sales')
        .set('Cookie', cashierCookies)
        .send({
          items: [{ medicineId: medIds[idx]!, unitId: mem.tabId, quantity: 2, lineDiscount: 0 }],
          payments: [{ paymentMethod: 'CASH', amount: 40 }],
          idempotencyKey: crypto.randomUUID(),
        }),
    ),
  );
  const posMs = performance.now() - tPosStart;
  for (const r of checkouts) {
    assert.equal(r.status, 201);
  }
  assert.ok(posMs < 2000, `10 concurrent checkouts took ${posMs.toFixed(0)}ms`);

  // Admin Dashboard aggregation latency under 250 medicines & batches
  const today = new Date().toISOString().slice(0, 10);
  const tDashStart = performance.now();
  const dashRes = await request(app)
    .get(`/api/v1/dashboard/admin?from=${today}&to=${today}`)
    .set('Cookie', adminCookies);
  const dashMs = performance.now() - tDashStart;
  assert.equal(dashRes.status, 200);
  assert.ok(dashMs < 500, `Admin dashboard query took ${dashMs.toFixed(0)}ms`);
});
