import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createInMemoryPosPrisma } from './inMemoryPosPrisma.js';

export async function createInMemoryPartiesPrisma() {
  const pos = await createInMemoryPosPrisma();
  const baseDb = pos.db as unknown as Record<string, unknown>;

  const suppliers: Array<Record<string, unknown>> = [];
  const supplierLedgerEntries: Array<Record<string, unknown>> = [];
  const purchases: Array<Record<string, unknown>> = [];
  const purchaseItems: Array<Record<string, unknown>> = [];
  const purchasePayments: Array<Record<string, unknown>> = [];
  const purchaseReturns: Array<Record<string, unknown>> = [];
  const purchaseReturnItems: Array<Record<string, unknown>> = [];
  const idempotencyRecords: Array<Record<string, unknown>> = [];

  const origBatch = baseDb.medicineBatch as Record<string, (...args: unknown[]) => unknown>;
  const origMed = baseDb.medicine as Record<string, (...args: unknown[]) => unknown>;
  const origUnit = baseDb.medicineUnit as Record<string, (...args: unknown[]) => unknown>;
  const origCustLedger = baseDb.customerLedgerEntry as Record<
    string,
    (...args: unknown[]) => unknown
  >;

  async function hydratePurchase(p: Record<string, unknown>) {
    const sup = suppliers.find((s) => s.id === p.supplierId) ?? { name: 'Unknown' };
    const meds = (await origMed.findMany!()) as Array<Record<string, unknown>>;
    const units = (await origUnit.findMany!()) as Array<Record<string, unknown>>;

    const items = purchaseItems
      .filter((it) => it.purchaseId === p.id)
      .map((it) => {
        const med = meds.find((m) => m.id === it.medicineId) ?? { brandName: 'Medicine' };
        const unit = units.find((u) => u.id === it.unitId) ?? { code: 'TAB' };
        return {
          ...it,
          medicine: { brandName: med.brandName },
          unit: { code: unit.code },
        };
      });

    const returns = purchaseReturns
      .filter((r) => r.purchaseId === p.id)
      .map((r) => ({
        ...r,
        items: purchaseReturnItems.filter((ri) => ri.purchaseReturnId === r.id),
      }));

    return {
      ...p,
      supplier: sup,
      items,
      returns,
    };
  }

  Object.assign(baseDb, {
    idempotencyRecord: {
      findUnique: async ({ where }: { where: { key: string } }) =>
        idempotencyRecords.find((r) => r.key === where.key) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        idempotencyRecords.push(row);
        return row;
      },
    },
    medicineBatch: {
      ...origBatch,
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const all = (await origBatch.findMany!({
          where: { branchId: (where.branchId as string) ?? pos.branchId },
        })) as Array<Record<string, unknown>>;
        return (
          all.find((b) => {
            if (where.id && b.id !== where.id) return false;
            if (where.branchId && b.branchId !== where.branchId) return false;
            if (where.medicineId && b.medicineId !== where.medicineId) return false;
            if (where.batchNumber && b.batchNumber !== where.batchNumber) return false;
            if (
              where.purchasePrice !== undefined &&
              Number(b.purchasePrice) !== Number(where.purchasePrice)
            ) {
              return false;
            }
            return true;
          }) ?? null
        );
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const all = (await origBatch.findMany!({
          where: { branchId: pos.branchId },
        })) as Array<Record<string, unknown>>;
        return all.find((b) => b.id === where.id) ?? null;
      },
    },
    customerLedgerEntry: {
      ...origCustLedger,
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        pos.customerLedgerEntries
          .filter(
            (e) =>
              (!where.branchId || e.branchId === where.branchId) &&
              (!where.customerId || e.customerId === where.customerId),
          )
          .reverse(),
    },
    supplier: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const or = (where?.OR as Array<Record<string, { contains?: string }>> | undefined) ?? [];
        const term = (or[0]?.name?.contains ?? '').toLowerCase();
        return suppliers.filter((s) => {
          if (s.deletedAt !== null) return false;
          if (!term) return true;
          return (
            String(s.name ?? '')
              .toLowerCase()
              .includes(term) ||
            String(s.companyName ?? '')
              .toLowerCase()
              .includes(term) ||
            String(s.phone ?? '')
              .toLowerCase()
              .includes(term)
          );
        });
      },
      findUnique: async ({ where }: { where: { id: string } }) =>
        suppliers.find((s) => s.id === where.id) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          tenantId: null,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        suppliers.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = suppliers.findIndex((s) => s.id === where.id);
        suppliers[idx] = { ...suppliers[idx]!, ...data, updatedAt: new Date() };
        return suppliers[idx]!;
      },
    },
    supplierLedgerEntry: {
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        supplierLedgerEntries
          .filter(
            (e) =>
              (!where.branchId || e.branchId === where.branchId) &&
              (!where.supplierId || e.supplierId === where.supplierId) &&
              (!where.referenceType || e.referenceType === where.referenceType) &&
              (!where.referenceId || e.referenceId === where.referenceId),
          )
          .reverse(),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), entryDate: new Date(), ...data };
        supplierLedgerEntries.push(row);
        return row;
      },
    },
    purchase: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const statusFilter = where?.status as string | { in?: string[] } | undefined;
        const pd = where?.purchaseDate as { gte?: Date; lte?: Date } | undefined;
        const filtered = purchases.filter((p) => {
          if (where?.branchId && p.branchId !== where.branchId) return false;
          if (where?.supplierId && p.supplierId !== where.supplierId) return false;
          if (typeof statusFilter === 'string' && p.status !== statusFilter) return false;
          if (
            typeof statusFilter === 'object' &&
            statusFilter?.in &&
            !statusFilter.in.includes(String(p.status))
          ) {
            return false;
          }
          const d = (p.purchaseDate as Date).getTime();
          if (pd?.gte && d < pd.gte.getTime()) return false;
          if (pd?.lte && d > pd.lte.getTime()) return false;
          return true;
        });
        return Promise.all(filtered.map(hydratePurchase));
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const row = purchases.find(
          (p) =>
            (!where.id || p.id === where.id) &&
            (!where.branchId || p.branchId === where.branchId) &&
            (!where.supplierId || p.supplierId === where.supplierId) &&
            (!where.supplierInvoiceNo || p.supplierInvoiceNo === where.supplierInvoiceNo),
        );
        return row ? hydratePurchase(row) : null;
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = purchases.find((p) => p.id === where.id);
        return row ? hydratePurchase(row) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          purchaseDate: new Date(),
          createdAt: new Date(),
          ...data,
        };
        purchases.unshift(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = purchases.findIndex((p) => p.id === where.id);
        purchases[idx] = { ...purchases[idx]!, ...data };
        return purchases[idx]!;
      },
    },
    purchaseItem: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data };
        purchaseItems.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = purchaseItems.findIndex((i) => i.id === where.id);
        purchaseItems[idx] = { ...purchaseItems[idx]!, ...data };
        return purchaseItems[idx]!;
      },
    },
    purchasePayment: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), paidAt: new Date(), ...data };
        purchasePayments.push(row);
        return row;
      },
    },
    purchaseReturn: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        purchaseReturns
          .filter((r) => !where?.branchId || r.branchId === where.branchId)
          .map((r) => ({
            ...r,
            purchase: {
              invoiceNo: purchases.find((p) => p.id === r.purchaseId)?.invoiceNo ?? '-',
            },
          })),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        purchaseReturns.unshift(row);
        return row;
      },
    },
    purchaseReturnItem: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data };
        purchaseReturnItems.push(row);
        return row;
      },
    },
  });

  return {
    ...pos,
    db: baseDb as unknown as PrismaClient,
    suppliers,
    supplierLedgerEntries,
    purchases,
    purchaseItems,
    purchasePayments,
    purchaseReturns,
  };
}
