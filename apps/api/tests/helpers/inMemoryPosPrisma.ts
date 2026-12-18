import crypto from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { createInMemoryInventoryPrisma } from './inMemoryInventoryPrisma.js';

export async function createInMemoryPosPrisma() {
  const inv = await createInMemoryInventoryPrisma();

  const customers: Array<Record<string, unknown>> = [];
  const customerLedgerEntries: Array<Record<string, unknown>> = [];
  const cashierShifts: Array<Record<string, unknown>> = [];
  const sales: Array<Record<string, unknown>> = [];
  const saleItems: Array<Record<string, unknown>> = [];
  const saleItemBatches: Array<Record<string, unknown>> = [];
  const salePayments: Array<Record<string, unknown>> = [];
  const saleReturns: Array<Record<string, unknown>> = [];
  const saleReturnItems: Array<Record<string, unknown>> = [];
  const cashAccounts: Array<Record<string, unknown>> = [];
  const cashTransactions: Array<Record<string, unknown>> = [];
  const bankTransactions: Array<Record<string, unknown>> = [];
  const prescriptions: Array<Record<string, unknown>> = [];

  const baseDb = inv.db as unknown as Record<string, unknown>;

  // Add missing medicine / batch query behaviors for POS search & checkout
  const origMed = baseDb.medicine as Record<string, (...args: unknown[]) => unknown>;
  const origBatch = baseDb.medicineBatch as Record<string, (...args: unknown[]) => unknown>;

  const allMedsRef = async () => (await origMed.findMany!()) as Array<Record<string, unknown>>;

  const posMed = {
    ...origMed,
    findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
      const list = await allMedsRef();
      const or = (where?.OR as Array<Record<string, unknown>> | undefined) ?? [];
      if (or.length === 0) return list;
      const term = (
        (or[0]?.brandName as { contains?: string } | undefined)?.contains ?? ''
      ).toLowerCase();
      return list.filter((m) => {
        const brand = String(m.brandName ?? '').toLowerCase();
        const gen = String(m.genericName ?? '').toLowerCase();
        const sku = String(m.sku ?? '').toLowerCase();
        const qr = String(m.qrIdentifier ?? '').toLowerCase();
        const mfg = String((m.manufacturer as { name?: string })?.name ?? '').toLowerCase();
        const bcs = ((m.barcodes as Array<{ barcode: string }>) ?? []).map((b) =>
          b.barcode.toLowerCase(),
        );
        return (
          brand.includes(term) ||
          gen.includes(term) ||
          sku.includes(term) ||
          qr.includes(term) ||
          mfg.includes(term) ||
          bcs.some((b) => b.includes(term))
        );
      });
    },
  };

  const posBatch = {
    ...origBatch,
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
      const row = (await origBatch.findFirst!({
        where: { id: where.id, branchId: inv.branchId },
      })) as Record<string, unknown> | null;
      if (!row) throw new Error('Batch not found');
      return row;
    },
  };

  function hydrateSale(s: Record<string, unknown>) {
    const cust = customers.find((c) => c.id === s.customerId) ?? null;
    const items = saleItems
      .filter((it) => it.saleId === s.id)
      .map((it) => {
        const med = { brandName: 'Medicine', genericName: 'Generic' };
        return {
          ...it,
          medicine: med,
          unit: { code: it.unitId === inv.stripId ? 'STRIP' : 'TAB' },
          batches: saleItemBatches
            .filter((sib) => sib.saleItemId === it.id)
            .map((sib) => ({
              ...sib,
              batch: { batchNumber: 'BATCH', expiryDate: new Date('2027-06-01') },
            })),
          returnItems: saleReturnItems.filter((ri) => ri.saleItemId === it.id),
        };
      });
    return {
      ...s,
      branch: {
        id: inv.branchId,
        name: 'Nexra Pharmacy — Okara',
        address: 'Lahore',
        phone: '042-35710001',
        licenseNo: 'DRAP-001',
      },
      customer: cust,
      cashier: { fullName: 'Cashier Tester' },
      items,
      payments: salePayments.filter((p) => p.saleId === s.id),
    };
  }

  // Transaction mutex for testing concurrent cashier serialization + rollback snapshot
  let txQueue = Promise.resolve();

  Object.assign(baseDb, {
    medicine: posMed,
    medicineBatch: posBatch,
    $transaction: async <T>(fn: (tx: PrismaClient) => Promise<T>): Promise<T> => {
      let release!: () => void;
      const prev = txQueue;
      txQueue = new Promise<void>((resolve) => {
        release = resolve;
      });
      await prev;
      try {
        // Snapshot batch quantities to simulate atomic rollback on failure
        const batchesList = (await origBatch.findMany!({
          where: { branchId: inv.branchId },
        })) as Array<{ id: string; quantityAvailable: number }>;
        const snapshot = new Map(batchesList.map((b) => [b.id, b.quantityAvailable]));
        const salesLen = sales.length;
        try {
          return await fn(baseDb as unknown as PrismaClient);
        } catch (err) {
          for (const [id, qty] of snapshot.entries()) {
            await origBatch.update!({ where: { id }, data: { quantityAvailable: qty } });
          }
          sales.length = salesLen;
          throw err;
        }
      } finally {
        release();
      }
    },
    customer: {
      findMany: async () => customers,
      findUnique: async ({ where }: { where: { id: string } }) =>
        customers.find((c) => c.id === where.id) ?? null,
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
        const c = customers.find((x) => x.id === where.id);
        if (!c) throw new Error('Customer not found');
        return c;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          tenantId: null,
          ...data,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        customers.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = customers.findIndex((c) => c.id === where.id);
        customers[idx] = { ...customers[idx]!, ...data, updatedAt: new Date() };
        return customers[idx]!;
      },
    },
    customerLedgerEntry: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data, entryDate: new Date() };
        customerLedgerEntries.push(row);
        return row;
      },
    },
    cashierShift: {
      findFirst: async ({ where }: { where: { cashierId: string; status: string } }) => {
        const s = cashierShifts.find(
          (x) => x.cashierId === where.cashierId && x.status === where.status,
        );
        if (!s) return null;
        return {
          ...s,
          cashier: { fullName: 'Cashier Tester' },
          sales: sales
            .filter((sl) => sl.shiftId === s.id)
            .map((sl) => ({
              ...sl,
              payments: salePayments.filter((p) => p.saleId === sl.id),
            })),
        };
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          openedAt: new Date(),
          closedAt: null,
          expectedCash: null,
          actualCountedCash: null,
          variance: null,
          ...data,
        };
        cashierShifts.push(row);
        return { ...row, cashier: { fullName: 'Cashier Tester' } };
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = cashierShifts.findIndex((s) => s.id === where.id);
        cashierShifts[idx] = { ...cashierShifts[idx]!, ...data };
        return { ...cashierShifts[idx]!, cashier: { fullName: 'Cashier Tester' } };
      },
    },
    sale: {
      findUnique: async ({ where }: { where: { id?: string; idempotencyKey?: string } }) => {
        const s = sales.find((x) =>
          where.id ? x.id === where.id : x.idempotencyKey === where.idempotencyKey,
        );
        return s ? hydrateSale(s) : null;
      },
      findFirst: async ({ where }: { where: { id: string; branchId: string } }) => {
        const s = sales.find((x) => x.id === where.id && x.branchId === where.branchId);
        return s ? hydrateSale(s) : null;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        return sales
          .filter(
            (s) =>
              (!where?.status || s.status === where.status) &&
              (!where?.customerId || s.customerId === where.customerId),
          )
          .map(hydrateSale);
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const id = crypto.randomUUID();
        const nestedItems =
          (data.items as { create?: Array<Record<string, unknown>> } | undefined)?.create ?? [];
        const row = {
          id,
          ...data,
          saleDate: new Date(),
          createdAt: new Date(),
        };
        delete (row as Record<string, unknown>).items;
        sales.unshift(row);
        for (const it of nestedItems) {
          saleItems.push({ id: crypto.randomUUID(), saleId: id, ...it });
        }
        return hydrateSale(row);
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = sales.findIndex((s) => s.id === where.id);
        sales[idx] = { ...sales[idx]!, ...data };
        return hydrateSale(sales[idx]!);
      },
      deleteMany: async ({ where }: { where: { id: string } }) => {
        const idx = sales.findIndex((s) => s.id === where.id);
        if (idx >= 0) sales.splice(idx, 1);
      },
    },
    saleItem: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data };
        saleItems.push(row);
        return row;
      },
    },
    saleItemBatch: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data };
        saleItemBatches.push(row);
        return row;
      },
    },
    salePayment: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), paidAt: new Date(), ...data };
        salePayments.push(row);
        return row;
      },
    },
    saleReturn: {
      findUnique: async ({ where }: { where: { id?: string; idempotencyKey?: string } }) => {
        const r = saleReturns.find((x) =>
          where.id ? x.id === where.id : x.idempotencyKey === where.idempotencyKey,
        );
        if (!r) return null;
        const s = sales.find((x) => x.id === r.saleId)!;
        return {
          ...r,
          sale: { invoiceNo: s.invoiceNo },
          items: saleReturnItems.filter((it) => it.saleReturnId === r.id),
        };
      },
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
        const r = saleReturns.find((x) => x.id === where.id)!;
        const s = sales.find((x) => x.id === r.saleId)!;
        return {
          ...r,
          sale: { invoiceNo: s.invoiceNo },
          items: saleReturnItems.filter((it) => it.saleReturnId === r.id),
        };
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        saleReturns.push(row);
        return row;
      },
    },
    saleReturnItem: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data };
        saleReturnItems.push(row);
        return row;
      },
    },
    cashAccount: {
      findFirst: async ({ where }: { where: { branchId: string; accountType: string } }) =>
        cashAccounts.find(
          (a) => a.branchId === where.branchId && a.accountType === where.accountType,
        ) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          currentBalance: new Prisma.Decimal(0),
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        cashAccounts.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = cashAccounts.findIndex((a) => a.id === where.id);
        cashAccounts[idx] = { ...cashAccounts[idx]!, ...data };
        return cashAccounts[idx]!;
      },
    },
    cashTransaction: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), entryDate: new Date(), ...data };
        cashTransactions.push(row);
        return row;
      },
    },
    bankTransaction: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), entryDate: new Date(), ...data };
        bankTransactions.push(row);
        return row;
      },
    },
    prescription: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), prescribedAt: new Date(), ...data };
        prescriptions.push(row);
        return row;
      },
    },
  });

  return {
    ...inv,
    db: baseDb as unknown as PrismaClient,
    sales,
    cashTransactions,
    bankTransactions,
    customerLedgerEntries,
  };
}
