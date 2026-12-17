import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createInMemoryAccountingPrisma } from './inMemoryAccountingPrisma.js';

export async function createInMemoryPhase11Prisma() {
  const base = await createInMemoryAccountingPrisma();
  const baseDb = base.db as unknown as Record<
    string,
    Record<string, (...args: unknown[]) => unknown>
  >;

  const settings = new Map<string, Record<string, unknown>>();
  const prescriptions: Array<Record<string, unknown>> = [];
  const prescriptionItems: Array<Record<string, unknown>> = [];
  const alternatives: Array<Record<string, unknown>> = [];
  const warnings: Array<Record<string, unknown>> = [];
  const loyaltyTxs: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];

  const origMed = baseDb.medicine!;
  const origCust = baseDb.customer!;
  const origSup = baseDb.supplier!;
  const origBatch = baseDb.medicineBatch!;
  const origSale = baseDb.sale!;
  const origAudit = baseDb.auditLog!;

  const hydrateMedRelations = async (m: Record<string, unknown>) => {
    const supId = (m.preferredSupplierId as string | null | undefined) ?? null;
    const preferredSupplier = supId
      ? ((await origSup.findUnique!({ where: { id: supId } })) as Record<string, unknown> | null)
      : null;
    return { ...m, preferredSupplierId: supId, preferredSupplier };
  };

  const extendedDb: Record<string, unknown> = {
    ...baseDb,
    $transaction: async <T>(fn: (tx: PrismaClient) => Promise<T>): Promise<T> =>
      (base.db.$transaction as unknown as (cb: (tx: PrismaClient) => Promise<T>) => Promise<T>)(
        () => fn(extendedDb as unknown as PrismaClient),
      ),
    setting: {
      findUnique: async ({
        where,
      }: {
        where: { branchId_key: { branchId: string; key: string } };
      }) => settings.get(`${where.branchId_key.branchId}:${where.branchId_key.key}`) ?? null,
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { branchId_key: { branchId: string; key: string } };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const k = `${where.branchId_key.branchId}:${where.branchId_key.key}`;
        const existing = settings.get(k);
        const row = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: crypto.randomUUID(), updatedAt: new Date(), ...create };
        settings.set(k, row);
        return row;
      },
    },
    medicine: {
      ...origMed,
      findMany: async (args?: Record<string, unknown>) => {
        const list = (await origMed.findMany!(args)) as Array<Record<string, unknown>>;
        return Promise.all(list.map(hydrateMedRelations));
      },
      findUnique: async (args: { where: { id: string } }) => {
        const found = (await origMed.findUnique!(args)) as Record<string, unknown> | null;
        return found ? hydrateMedRelations(found) : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const updated = (await origMed.update!({ where, data })) as Record<string, unknown>;
        return hydrateMedRelations(updated);
      },
    },
    medicineBatch: {
      ...origBatch,
      findMany: async (args?: Record<string, unknown>) => {
        const list = (await origBatch.findMany!(args)) as Array<Record<string, unknown>>;
        const out = [];
        for (const b of list) {
          const supId = (b.supplierId as string | null | undefined) ?? null;
          const supplier = supId
            ? ((await origSup.findUnique!({ where: { id: supId } })) as Record<
                string,
                unknown
              > | null)
            : null;
          out.push({
            ...b,
            supplier,
            purchaseItems: [],
          });
        }
        return out;
      },
    },
    customer: {
      ...origCust,
      findMany: async (args?: Record<string, unknown>) => {
        const list = (await origCust.findMany!(args)) as Array<Record<string, unknown>>;
        return list.map((c) => ({ ...c, loyaltyPoints: Number(c.loyaltyPoints ?? 0) }));
      },
      findUnique: async (args: { where: { id: string } }) => {
        const c = (await origCust.findUnique!(args)) as Record<string, unknown> | null;
        return c ? { ...c, loyaltyPoints: Number(c.loyaltyPoints ?? 0) } : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const c = (await origCust.update!({ where, data })) as Record<string, unknown>;
        return { ...c, loyaltyPoints: Number(c.loyaltyPoints ?? 0) };
      },
    },
    prescription: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const list = prescriptions.filter((p) => {
          if (where?.branchId && p.branchId !== where.branchId) return false;
          if (where?.customerId && p.customerId !== where.customerId) return false;
          if (where && 'saleId' in where && where.saleId === null && p.saleId !== null)
            return false;
          return true;
        });
        const out = [];
        for (const p of list) {
          const sale = p.saleId
            ? ((await origSale.findUnique!({ where: { id: p.saleId } })) as Record<
                string,
                unknown
              > | null)
            : null;
          const customer = p.customerId
            ? ((await origCust.findUnique!({ where: { id: p.customerId } })) as Record<
                string,
                unknown
              > | null)
            : null;
          const rxItems = [];
          for (const it of prescriptionItems.filter((i) => i.prescriptionId === p.id)) {
            const medicine = (await origMed.findUnique!({
              where: { id: it.medicineId },
            })) as Record<string, unknown> | null;
            rxItems.push({ ...it, medicine });
          }
          out.push({ ...p, sale, customer, items: rxItems });
        }
        return out;
      },
      findUnique: async ({ where }: { where: { id?: string; referenceNo?: string } }) =>
        prescriptions.find(
          (p) =>
            (where.id && p.id === where.id) ||
            (where.referenceNo && p.referenceNo === where.referenceNo),
        ) ?? null,
      findFirst: async ({ where }: { where?: Record<string, unknown> }) =>
        prescriptions.find(
          (p) =>
            (!where?.id || p.id === where.id) &&
            (!where?.branchId || p.branchId === where.branchId),
        ) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const itemsWrap = data.items as { create?: Array<Record<string, unknown>> } | undefined;
        const rest = { ...data };
        delete rest.items;
        const row = {
          id: crypto.randomUUID(),
          referenceNo: null,
          saleId: null,
          customerId: null,
          doctorLicense: null,
          diagnosis: null,
          notes: null,
          imageUrl: null,
          prescribedAt: new Date(),
          createdAt: new Date(),
          ...rest,
        };
        prescriptions.unshift(row);
        const createdItems: Array<Record<string, unknown>> = [];
        for (const it of itemsWrap?.create ?? []) {
          const itemRow = { id: crypto.randomUUID(), prescriptionId: row.id, ...it };
          prescriptionItems.push(itemRow);
          const medicine = await origMed.findUnique!({ where: { id: it.medicineId } });
          createdItems.push({ ...itemRow, medicine });
        }
        const customer = row.customerId
          ? await origCust.findUnique!({ where: { id: row.customerId } })
          : null;
        return { ...row, sale: null, customer, items: createdItems };
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = prescriptions.findIndex((p) => p.id === where.id);
        if (idx === -1) throw new Error('Prescription not found');
        prescriptions[idx] = { ...prescriptions[idx], ...data };
        const p = prescriptions[idx]!;
        const sale = p.saleId ? await origSale.findUnique!({ where: { id: p.saleId } }) : null;
        const customer = p.customerId
          ? await origCust.findUnique!({ where: { id: p.customerId } })
          : null;
        const rxItems = [];
        for (const it of prescriptionItems.filter((i) => i.prescriptionId === p.id)) {
          const medicine = await origMed.findUnique!({ where: { id: it.medicineId } });
          rxItems.push({ ...it, medicine });
        }
        return { ...p, sale, customer, items: rxItems };
      },
    },
    medicineAlternative: {
      findMany: async ({ where }: { where?: { medicineId?: string } } = {}) => {
        const rows = alternatives.filter(
          (a) => !where?.medicineId || a.medicineId === where.medicineId,
        );
        const out = [];
        for (const a of rows) {
          const altMed = a.alternativeMedicineId
            ? ((await origMed.findUnique!({
                where: { id: a.alternativeMedicineId },
              })) as Record<string, unknown> | null)
            : null;
          out.push({ ...a, alternativeMedicine: altMed });
        }
        return out;
      },
      findUnique: async ({ where }: { where: { id: string } }) =>
        alternatives.find((a) => a.id === where.id) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        alternatives.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = alternatives.findIndex((a) => a.id === where.id);
        alternatives[idx] = { ...alternatives[idx], ...data };
        return alternatives[idx];
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const idx = alternatives.findIndex((a) => a.id === where.id);
        if (idx >= 0) alternatives.splice(idx, 1);
      },
    },
    medicineSafetyWarning: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const rows = warnings.filter((w) => {
          if (where?.medicineId && w.medicineId !== where.medicineId) return false;
          if (typeof where?.isActive === 'boolean' && w.isActive !== where.isActive) return false;
          return true;
        });
        const out = [];
        for (const w of rows) {
          const medicine = await origMed.findUnique!({ where: { id: w.medicineId } });
          out.push({ ...w, medicine });
        }
        return out;
      },
      findUnique: async ({ where }: { where: { id: string } }) =>
        warnings.find((w) => w.id === where.id) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const row: Record<string, unknown> = {
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        warnings.push(row);
        const medicine = await origMed.findUnique!({ where: { id: row.medicineId } });
        return { ...row, medicine };
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = warnings.findIndex((w) => w.id === where.id);
        warnings[idx] = { ...warnings[idx], ...data, updatedAt: new Date() };
        const medicine = await origMed.findUnique!({ where: { id: warnings[idx]!.medicineId } });
        return { ...warnings[idx], medicine };
      },
    },
    loyaltyTransaction: {
      findMany: async ({ where }: { where?: { branchId?: string } } = {}) => {
        const rows = loyaltyTxs.filter((t) => !where?.branchId || t.branchId === where.branchId);
        const out = [];
        for (const t of rows) {
          const customer = await origCust.findUnique!({ where: { id: t.customerId } });
          const sale = t.saleId ? await origSale.findUnique!({ where: { id: t.saleId } }) : null;
          out.push({ ...t, customer, sale });
        }
        return out;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row: Record<string, unknown> = {
          id: crypto.randomUUID(),
          createdAt: new Date(),
          ...data,
        };
        loyaltyTxs.unshift(row);
        const customer = await origCust.findUnique!({ where: { id: row.customerId } });
        return { ...row, customer };
      },
    },
    notification: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        notifications.filter((n) => {
          if (where?.branchId && n.branchId !== where.branchId) return false;
          if (typeof where?.isRead === 'boolean' && n.isRead !== where.isRead) return false;
          return true;
        }),
      findFirst: async ({ where }: { where?: Record<string, unknown> }) =>
        notifications.find(
          (n) =>
            (!where?.id || n.id === where.id) &&
            (!where?.branchId || n.branchId === where.branchId),
        ) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          isRead: false,
          isResolved: false,
          sourceKey: null,
          createdAt: new Date(),
          ...data,
        };
        notifications.unshift(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = notifications.findIndex((n) => n.id === where.id);
        notifications[idx] = { ...notifications[idx], ...data };
        return notifications[idx];
      },
      updateMany: async ({
        where,
        data,
      }: {
        where?: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        for (let i = 0; i < notifications.length; i++) {
          const n = notifications[i]!;
          if (
            (!where?.branchId || n.branchId === where.branchId) &&
            (where?.isRead === undefined || n.isRead === where.isRead)
          ) {
            notifications[i] = { ...n, ...data };
          }
        }
        return { count: notifications.length };
      },
    },
    auditLog: {
      ...origAudit,
      findMany: async (args?: { where?: Record<string, unknown> }) => {
        const rows = (await origAudit.findMany!(args)) as Array<Record<string, unknown>>;
        const w = args?.where;
        if (!w) return rows;
        return rows.filter((l) => {
          if (w.action && l.action !== w.action) return false;
          if (w.entityType && l.entityType !== w.entityType) return false;
          return true;
        });
      },
      count: async (args?: { where?: Record<string, unknown> }) => {
        const rows = (await origAudit.findMany!(args)) as Array<Record<string, unknown>>;
        const w = args?.where;
        if (!w) return rows.length;
        return rows.filter((l) => {
          if (w.action && l.action !== w.action) return false;
          if (w.entityType && l.entityType !== w.entityType) return false;
          return true;
        }).length;
      },
    },
  };

  return {
    ...base,
    db: extendedDb as unknown as PrismaClient,
  };
}
