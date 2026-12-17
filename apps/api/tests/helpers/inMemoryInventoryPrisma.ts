import crypto from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { createInMemoryAuthPrisma } from './inMemoryPrisma.js';

export async function createInMemoryInventoryPrisma() {
  const authCtx = await createInMemoryAuthPrisma();

  const categories: Array<{
    id: string;
    tenantId: string | null;
    parentId: string | null;
    name: string;
    nameUr: string | null;
    description: string | null;
    isActive: boolean;
    isDemo: boolean;
    createdAt: Date;
    updatedAt: Date;
  }> = [
    {
      id: crypto.randomUUID(),
      tenantId: null,
      parentId: null,
      name: 'Tablets',
      nameUr: 'گولیاں',
      description: null,
      isActive: true,
      isDemo: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const manufacturers: Array<{
    id: string;
    tenantId: string | null;
    name: string;
    country: string | null;
    contactInfo: string | null;
    isDemo: boolean;
    createdAt: Date;
    updatedAt: Date;
  }> = [
    {
      id: crypto.randomUUID(),
      tenantId: null,
      name: 'GSK Pakistan',
      country: 'Pakistan',
      contactInfo: null,
      isDemo: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const tabId = crypto.randomUUID();
  const stripId = crypto.randomUUID();
  const boxId = crypto.randomUUID();
  const units = [
    { id: tabId, code: 'TAB', name: 'Tablet', nameUr: 'گولی', createdAt: new Date() },
    { id: stripId, code: 'STRIP', name: 'Strip', nameUr: 'پتہ', createdAt: new Date() },
    { id: boxId, code: 'BOX', name: 'Box', nameUr: 'ڈبہ', createdAt: new Date() },
  ];

  const medicines: Array<Record<string, unknown>> = [];
  const barcodes: Array<{
    id: string;
    medicineId: string;
    batchId: string | null;
    barcode: string;
    format: string;
    isPrimary: boolean;
    createdAt: Date;
  }> = [];
  const unitConversions: Array<{
    id: string;
    medicineId: string;
    fromUnitId: string;
    toUnitId: string;
    conversionFactor: Prisma.Decimal;
    isDefaultSale: boolean;
    createdAt: Date;
  }> = [];
  const batches: Array<Record<string, unknown>> = [];
  const stockMovements: Array<Record<string, unknown>> = [];
  const stockAdjustments: Array<Record<string, unknown>> = [];
  const priceHistory: Array<Record<string, unknown>> = [];

  function hydrateMed(m: Record<string, unknown>) {
    const cat = categories.find((c) => c.id === m.categoryId)!;
    const sub = categories.find((c) => c.id === m.subcategoryId) ?? null;
    const mfg = manufacturers.find((x) => x.id === m.manufacturerId)!;
    const base = units.find((u) => u.id === m.baseUnitId)!;
    return {
      ...m,
      category: { name: cat.name },
      subcategory: sub ? { name: sub.name } : null,
      manufacturer: { name: mfg.name },
      baseUnit: { code: base.code },
      barcodes: barcodes.filter((b) => b.medicineId === m.id),
      batches: batches.filter((b) => b.medicineId === m.id),
      unitConversions: unitConversions
        .filter((uc) => uc.medicineId === m.id)
        .map((uc) => ({
          ...uc,
          fromUnit: units.find((u) => u.id === uc.fromUnitId)!,
          toUnit: units.find((u) => u.id === uc.toUnitId)!,
        })),
    };
  }

  function hydrateBatch(b: Record<string, unknown>) {
    const m = medicines.find((x) => x.id === b.medicineId)!;
    return {
      ...b,
      medicine: { brandName: m.brandName, genericName: m.genericName },
      supplier: null,
    };
  }

  const baseDb = authCtx.db as unknown as Record<string, unknown>;
  Object.assign(baseDb, {
    medicineCategory: {
      findMany: async () => categories,
      findUnique: async ({ where }: { where: { id?: string; name?: string } }) =>
        categories.find((c) => (where.id ? c.id === where.id : c.name === where.name)) ?? null,
      findFirst: async ({ where }: { where: { name?: { equals: string } } }) =>
        categories.find((c) => c.name.toLowerCase() === where.name?.equals.toLowerCase()) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          tenantId: null,
          parentId: (data.parentId as string | null) ?? null,
          name: data.name as string,
          nameUr: (data.nameUr as string | null) ?? null,
          description: (data.description as string | null) ?? null,
          isActive: Boolean(data.isActive ?? true),
          isDemo: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        categories.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = categories.findIndex((c) => c.id === where.id);
        categories[idx] = { ...categories[idx]!, ...data, updatedAt: new Date() };
        return categories[idx]!;
      },
    },
    manufacturer: {
      findMany: async () => manufacturers,
      findFirst: async ({ where }: { where: { name?: { equals: string } } }) =>
        manufacturers.find((m) => m.name.toLowerCase() === where.name?.equals.toLowerCase()) ??
        null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: (data.id as string) ?? crypto.randomUUID(),
          tenantId: null,
          name: data.name as string,
          country: null,
          contactInfo: null,
          isDemo: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        manufacturers.push(row);
        return row;
      },
    },
    medicineUnit: {
      findMany: async () => units,
      findFirst: async ({ where }: { where: { code?: { equals: string } } }) =>
        units.find((u) => u.code.toLowerCase() === where.code?.equals.toLowerCase()) ?? null,
    },
    medicine: {
      findMany: async () => medicines.map(hydrateMed),
      findUnique: async ({
        where,
      }: {
        where: { id?: string; sku?: string; qrIdentifier?: string };
      }) => {
        const row = medicines.find((m) =>
          where.id
            ? m.id === where.id
            : where.sku
              ? m.sku === where.sku
              : m.qrIdentifier === where.qrIdentifier,
        );
        return row ? hydrateMed(row) : null;
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const or = (where.OR as Array<Record<string, string>> | undefined) ?? [];
        const row = medicines.find((m) =>
          or.some(
            (c) =>
              (c.qrIdentifier && m.qrIdentifier === c.qrIdentifier) || (c.sku && m.sku === c.sku),
          ),
        );
        return row ? hydrateMed(row) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const id = crypto.randomUUID();
        const barcodeCreate = (
          data.barcodes as
            { create?: { barcode: string; format: string; isPrimary: boolean } } | undefined
        )?.create;
        const ucCreates =
          (data.unitConversions as { create?: Array<Record<string, unknown>> } | undefined)
            ?.create ?? [];
        const row = {
          id,
          tenantId: null,
          categoryId: data.categoryId,
          subcategoryId: data.subcategoryId ?? null,
          manufacturerId: data.manufacturerId,
          baseUnitId: data.baseUnitId,
          sku: data.sku,
          brandName: data.brandName,
          genericName: data.genericName,
          dosageForm: data.dosageForm,
          strength: data.strength ?? null,
          description: data.description ?? null,
          qrIdentifier: data.qrIdentifier ?? null,
          rackLocation: data.rackLocation ?? null,
          reorderLevel: data.reorderLevel ?? 20,
          isControlledRx: Boolean(data.isControlledRx),
          taxRate: data.taxRate ?? new Prisma.Decimal(0),
          defaultPurchasePrice: data.defaultPurchasePrice ?? new Prisma.Decimal(0),
          defaultRetailPrice: data.defaultRetailPrice ?? new Prisma.Decimal(0),
          defaultWholesalePrice: data.defaultWholesalePrice ?? new Prisma.Decimal(0),
          defaultSpecialPrice: data.defaultSpecialPrice ?? new Prisma.Decimal(0),
          isActive: Boolean(data.isActive ?? true),
          isDemo: false,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        medicines.push(row);
        if (barcodeCreate) {
          barcodes.push({
            id: crypto.randomUUID(),
            medicineId: id,
            batchId: null,
            barcode: barcodeCreate.barcode,
            format: barcodeCreate.format,
            isPrimary: barcodeCreate.isPrimary,
            createdAt: new Date(),
          });
        }
        for (const uc of ucCreates) {
          unitConversions.push({
            id: crypto.randomUUID(),
            medicineId: id,
            fromUnitId: uc.fromUnitId as string,
            toUnitId: uc.toUnitId as string,
            conversionFactor: uc.conversionFactor as Prisma.Decimal,
            isDefaultSale: Boolean(uc.isDefaultSale),
            createdAt: new Date(),
          });
        }
        return hydrateMed(row);
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = medicines.findIndex((m) => m.id === where.id);
        medicines[idx] = { ...medicines[idx]!, ...data, updatedAt: new Date() };
        return hydrateMed(medicines[idx]!);
      },
    },
    medicineBarcode: {
      findUnique: async ({ where }: { where: { barcode: string } }) => {
        const b = barcodes.find((x) => x.barcode === where.barcode);
        if (!b) return null;
        const m = medicines.find((x) => x.id === b.medicineId)!;
        return { ...b, medicine: hydrateMed(m) };
      },
      findFirst: async () => null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          medicineId: data.medicineId as string,
          batchId: null,
          barcode: data.barcode as string,
          format: 'EAN13',
          isPrimary: Boolean(data.isPrimary),
          createdAt: new Date(),
        };
        barcodes.push(row);
        return row;
      },
    },
    medicineUnitConversion: {
      deleteMany: async () => {},
    },
    medicineBatch: {
      findMany: async ({ where }: { where: { branchId: string; medicineId?: string } }) => {
        return batches
          .filter(
            (b) =>
              b.branchId === where.branchId &&
              (!where.medicineId || b.medicineId === where.medicineId),
          )
          .sort((a, b) => (a.expiryDate as Date).getTime() - (b.expiryDate as Date).getTime())
          .map(hydrateBatch);
      },
      findFirst: async ({ where }: { where: { id: string; branchId: string } }) => {
        const b = batches.find((x) => x.id === where.id && x.branchId === where.branchId);
        return b ? hydrateBatch(b) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          tenantId: null,
          branchId: data.branchId,
          medicineId: data.medicineId,
          supplierId: data.supplierId ?? null,
          purchaseId: data.purchaseId ?? null,
          batchNumber: data.batchNumber,
          mfgDate: data.mfgDate,
          expiryDate: data.expiryDate,
          purchasePrice: data.purchasePrice,
          salePrice: data.salePrice,
          wholesalePrice: data.wholesalePrice ?? new Prisma.Decimal(0),
          specialPrice: data.specialPrice ?? new Prisma.Decimal(0),
          receivedQuantity: data.receivedQuantity,
          quantityAvailable: data.quantityAvailable,
          damagedQuantity: 0,
          isBlocked: false,
          blockReason: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        batches.push(row);
        return hydrateBatch(row);
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = batches.findIndex((b) => b.id === where.id);
        batches[idx] = { ...batches[idx]!, ...data, updatedAt: new Date() };
        return hydrateBatch(batches[idx]!);
      },
    },
    stockMovement: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        stockMovements.unshift(row);
        return row;
      },
      findMany: async () =>
        stockMovements.map((sm) => {
          const b = batches.find((x) => x.id === sm.batchId)!;
          const m = medicines.find((x) => x.id === b.medicineId)!;
          return {
            ...sm,
            batch: { batchNumber: b.batchNumber, medicine: { brandName: m.brandName } },
            createdBy: { username: 'admin.test' },
          };
        }),
    },
    stockAdjustment: {
      findUnique: async ({ where }: { where: { idempotencyKey: string } }) =>
        stockAdjustments.find((a) => a.idempotencyKey === where.idempotencyKey) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        stockAdjustments.push(row);
        return row;
      },
    },
    medicinePriceHistory: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          ...data,
          createdAt: new Date(),
          changedBy: { username: 'admin.test' },
        };
        priceHistory.unshift(row);
        return row;
      },
      findMany: async ({ where }: { where: { medicineId: string } }) =>
        priceHistory.filter((p) => p.medicineId === where.medicineId),
    },
  });

  return {
    ...authCtx,
    db: baseDb as unknown as PrismaClient,
    categoryId: categories[0]!.id,
    manufacturerId: manufacturers[0]!.id,
    tabId,
    stripId,
    boxId,
    stockMovements,
    stockAdjustments,
    priceHistory,
  };
}
