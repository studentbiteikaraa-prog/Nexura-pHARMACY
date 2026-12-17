import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { Prisma, PrismaClient } from '@prisma/client';

test('Decimal precision avoids IEEE-754 float errors in PKR calculations', () => {
  const unitPrice = new Prisma.Decimal('420.15');
  const qty = new Prisma.Decimal('3');
  const discount = new Prisma.Decimal('0.45');
  const net = unitPrice.mul(qty).sub(discount);
  assert.equal(net.toFixed(2), '1260.00');
});

const hasLiveDb = Boolean(process.env.DATABASE_URL) && process.env.RUN_LIVE_DB_TESTS === 'true';

test(
  'Live PostgreSQL constraints: FK, unique, negative stock check, batch movements & idempotency',
  { skip: !hasLiveDb },
  async () => {
    const prisma = new PrismaClient();
    const suffix = crypto.randomBytes(4).toString('hex');

    try {
      // 1. Foreign key rejection
      await assert.rejects(
        () =>
          prisma.medicineBatch.create({
            data: {
              branchId: crypto.randomUUID(),
              medicineId: crypto.randomUUID(),
              batchNumber: `FK-${suffix}`,
              mfgDate: new Date('2026-01-01'),
              expiryDate: new Date('2028-01-01'),
              purchasePrice: new Prisma.Decimal('10.0000'),
              salePrice: new Prisma.Decimal('15.0000'),
              receivedQuantity: 10,
              quantityAvailable: 10,
            },
          }),
        (err: unknown) => (err as { code?: string }).code === 'P2003',
      );

      // Setup temporary records inside a rollback-safe cleanup
      const branch = await prisma.branch.create({
        data: { code: `TST-${suffix}`, name: `Test Branch ${suffix}` },
      });
      const user = await prisma.user.create({
        data: {
          branchId: branch.id,
          username: `usr_${suffix}`,
          email: `usr_${suffix}@test.local`,
          passwordHash: 'test-hash',
          fullName: 'Test User',
        },
      });
      const cat = await prisma.medicineCategory.create({ data: { name: `Cat-${suffix}` } });
      const mfg = await prisma.manufacturer.create({ data: { name: `Mfg-${suffix}` } });
      const unit = await prisma.medicineUnit.create({
        data: { code: `U${suffix.slice(0, 6)}`, name: 'Tablet' },
      });
      const med = await prisma.medicine.create({
        data: {
          sku: `SKU-${suffix}`,
          brandName: `Med ${suffix}`,
          genericName: 'Paracetamol',
          dosageForm: 'Tablet',
          categoryId: cat.id,
          manufacturerId: mfg.id,
          baseUnitId: unit.id,
        },
      });

      try {
        // 2. Unique constraint on SKU
        await assert.rejects(
          () =>
            prisma.medicine.create({
              data: {
                sku: `SKU-${suffix}`,
                brandName: 'Duplicate SKU',
                genericName: 'Paracetamol',
                dosageForm: 'Tablet',
                categoryId: cat.id,
                manufacturerId: mfg.id,
                baseUnitId: unit.id,
              },
            }),
          (err: unknown) => (err as { code?: string }).code === 'P2002',
        );

        // 3. Batch creation & negative stock CHECK constraint
        const batch = await prisma.medicineBatch.create({
          data: {
            branchId: branch.id,
            medicineId: med.id,
            batchNumber: `B-${suffix}`,
            mfgDate: new Date('2026-01-01'),
            expiryDate: new Date('2027-12-31'),
            purchasePrice: new Prisma.Decimal('35.0000'),
            salePrice: new Prisma.Decimal('45.0000'),
            receivedQuantity: 10,
            quantityAvailable: 10,
          },
        });

        await assert.rejects(() =>
          prisma.medicineBatch.update({
            where: { id: batch.id },
            data: { quantityAvailable: -1 },
          }),
        );

        // 4. Stock movement + Duplicate idempotency key prevention
        const idemKey = crypto.randomUUID();
        await prisma.stockMovement.create({
          data: {
            branchId: branch.id,
            batchId: batch.id,
            movementType: 'PURCHASE_IN',
            quantityChange: 10,
            balanceAfter: 10,
            referenceType: 'PURCHASE',
            referenceId: crypto.randomUUID(),
            createdById: user.id,
          },
        });

        await prisma.idempotencyRecord.create({
          data: {
            branchId: branch.id,
            key: idemKey,
            scope: 'POS_SALE',
            requestHash: 'abc123',
            responseCode: 201,
            responseBody: { invoiceNo: 'INV-1' },
            expiresAt: new Date(Date.now() + 86400000),
          },
        });

        await assert.rejects(
          () =>
            prisma.idempotencyRecord.create({
              data: {
                branchId: branch.id,
                key: idemKey,
                scope: 'POS_SALE',
                requestHash: 'abc123',
                responseCode: 201,
                responseBody: { invoiceNo: 'INV-1' },
                expiresAt: new Date(Date.now() + 86400000),
              },
            }),
          (err: unknown) => (err as { code?: string }).code === 'P2002',
        );
      } finally {
        await prisma.idempotencyRecord.deleteMany({ where: { branchId: branch.id } });
        await prisma.stockMovement.deleteMany({ where: { branchId: branch.id } });
        await prisma.medicineBatch.deleteMany({ where: { branchId: branch.id } });
        await prisma.medicine.deleteMany({ where: { id: med.id } });
        await prisma.medicineUnit.deleteMany({ where: { id: unit.id } });
        await prisma.manufacturer.deleteMany({ where: { id: mfg.id } });
        await prisma.medicineCategory.deleteMany({ where: { id: cat.id } });
        await prisma.user.deleteMany({ where: { id: user.id } });
        await prisma.branch.deleteMany({ where: { id: branch.id } });
      }
    } finally {
      await prisma.$disconnect();
    }
  },
);
