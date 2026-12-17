import crypto from 'node:crypto';
import type {
  AdjustBatchStockInput,
  BulkImportMedicineRow,
  CreateBatchStockInput,
  CreateCategoryInput,
  CreateMedicineInput,
  MedicineBatchDto,
  MedicineDto,
  PriceHistoryDto,
  StockMovementDto,
  UpdateRatesInput,
} from '@pharmacy-erp/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';
import { allocateFefoBatches, calculateMarginPercent, classifyExpiry } from '../utils/fefo.js';
import { recordAuditLog } from './audit.service.js';

export interface ActorContext {
  userId: string;
  branchId: string;
  ipAddress: string | null;
  userAgent: string | null;
}

function toNum(val: Prisma.Decimal | number | string | null | undefined): number {
  if (val === null || val === undefined) return 0;
  return Number(val);
}

export async function listCategories(db: PrismaClient = defaultPrisma) {
  return db.medicineCategory.findMany({
    orderBy: [{ parentId: 'asc' }, { name: 'asc' }],
  });
}

export async function createCategory(
  input: CreateCategoryInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const existing = await db.medicineCategory.findUnique({ where: { name: input.name } });
  if (existing) {
    throw new ApiError(409, 'CATEGORY_EXISTS', `Category "${input.name}" already exists`);
  }
  const created = await db.medicineCategory.create({
    data: {
      name: input.name,
      nameUr: input.nameUr ?? null,
      parentId: input.parentId ?? null,
      description: input.description ?? null,
      isActive: input.isActive,
    },
  });
  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'CATEGORY_CREATED',
      entityType: 'MEDICINE_CATEGORY',
      entityId: created.id,
      newValues: created,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );
  return created;
}

export async function updateCategory(
  id: string,
  input: Partial<CreateCategoryInput>,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const existing = await db.medicineCategory.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'Category not found');

  const updated = await db.medicineCategory.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.nameUr !== undefined ? { nameUr: input.nameUr } : {}),
      ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'CATEGORY_UPDATED',
      entityType: 'MEDICINE_CATEGORY',
      entityId: id,
      oldValues: existing,
      newValues: updated,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );
  return updated;
}

export async function listUnits(db: PrismaClient = defaultPrisma) {
  return db.medicineUnit.findMany({ orderBy: { name: 'asc' } });
}

export async function listManufacturers(db: PrismaClient = defaultPrisma) {
  return db.manufacturer.findMany({ orderBy: { name: 'asc' } });
}

function hydrateMedicine(m: {
  id: string;
  sku: string;
  brandName: string;
  genericName: string;
  categoryId: string;
  subcategoryId: string | null;
  manufacturerId: string;
  baseUnitId: string;
  dosageForm: string;
  strength: string | null;
  description: string | null;
  qrIdentifier: string | null;
  rackLocation: string | null;
  reorderLevel: number;
  isControlledRx: boolean;
  taxRate: Prisma.Decimal;
  defaultPurchasePrice: Prisma.Decimal;
  defaultRetailPrice: Prisma.Decimal;
  defaultWholesalePrice: Prisma.Decimal;
  defaultSpecialPrice: Prisma.Decimal;
  isActive: boolean;
  category: { name: string };
  subcategory: { name: string } | null;
  manufacturer: { name: string };
  baseUnit: { code: string };
  barcodes: Array<{ barcode: string; isPrimary: boolean }>;
  batches: Array<{ quantityAvailable: number; isBlocked: boolean; expiryDate: Date }>;
  unitConversions: Array<{
    id: string;
    fromUnitId: string;
    toUnitId: string;
    conversionFactor: Prisma.Decimal;
    isDefaultSale: boolean;
    fromUnit: { code: string; name: string };
    toUnit: { code: string };
  }>;
}): MedicineDto {
  const now = new Date();
  const computedStockBase = m.batches
    .filter((b) => !b.isBlocked && classifyExpiry(b.expiryDate, now).expiryStatus !== 'EXPIRED')
    .reduce((sum, b) => sum + b.quantityAvailable, 0);

  const primaryBarcode =
    m.barcodes.find((b) => b.isPrimary)?.barcode ?? m.barcodes[0]?.barcode ?? null;
  const purchase = toNum(m.defaultPurchasePrice);
  const retail = toNum(m.defaultRetailPrice);

  return {
    id: m.id,
    sku: m.sku,
    brandName: m.brandName,
    genericName: m.genericName,
    categoryId: m.categoryId,
    categoryName: m.category.name,
    subcategoryId: m.subcategoryId,
    subcategoryName: m.subcategory?.name ?? null,
    manufacturerId: m.manufacturerId,
    manufacturerName: m.manufacturer.name,
    baseUnitId: m.baseUnitId,
    baseUnitCode: m.baseUnit.code,
    dosageForm: m.dosageForm,
    strength: m.strength,
    description: m.description,
    barcode: primaryBarcode,
    qrIdentifier: m.qrIdentifier,
    rackLocation: m.rackLocation,
    reorderLevel: m.reorderLevel,
    isControlledRx: m.isControlledRx,
    taxRate: toNum(m.taxRate),
    defaultPurchasePrice: purchase,
    defaultRetailPrice: retail,
    defaultWholesalePrice: toNum(m.defaultWholesalePrice),
    defaultSpecialPrice: toNum(m.defaultSpecialPrice),
    marginPercent: calculateMarginPercent(purchase, retail),
    computedStockBase,
    isLowStock: computedStockBase <= m.reorderLevel,
    isActive: m.isActive,
    unitConversions: m.unitConversions.map((uc) => ({
      id: uc.id,
      fromUnitId: uc.fromUnitId,
      fromUnitCode: uc.fromUnit.code,
      fromUnitName: uc.fromUnit.name,
      toUnitId: uc.toUnitId,
      toUnitCode: uc.toUnit.code,
      conversionFactor: toNum(uc.conversionFactor),
      isDefaultSale: uc.isDefaultSale,
    })),
  };
}

const medicineInclude = (branchId: string) => ({
  category: { select: { name: true } },
  subcategory: { select: { name: true } },
  manufacturer: { select: { name: true } },
  baseUnit: { select: { code: true } },
  barcodes: { select: { barcode: true, isPrimary: true } },
  batches: {
    where: { branchId },
    select: { quantityAvailable: true, isBlocked: true, expiryDate: true },
  },
  unitConversions: {
    include: {
      fromUnit: { select: { code: true, name: true } },
      toUnit: { select: { code: true } },
    },
  },
});

export async function listMedicines(
  branchId: string,
  filters: { search?: string; categoryId?: string; activeOnly?: boolean },
  db: PrismaClient = defaultPrisma,
): Promise<MedicineDto[]> {
  const rows = await db.medicine.findMany({
    where: {
      deletedAt: null,
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.activeOnly ? { isActive: true } : {}),
      ...(filters.search
        ? {
            OR: [
              { brandName: { contains: filters.search, mode: 'insensitive' } },
              { genericName: { contains: filters.search, mode: 'insensitive' } },
              { sku: { contains: filters.search, mode: 'insensitive' } },
              { qrIdentifier: { contains: filters.search, mode: 'insensitive' } },
              {
                barcodes: { some: { barcode: { contains: filters.search, mode: 'insensitive' } } },
              },
            ],
          }
        : {}),
    },
    orderBy: { brandName: 'asc' },
    include: medicineInclude(branchId),
  });

  return rows.map(hydrateMedicine);
}

export async function scanBarcodeOrQr(
  branchId: string,
  code: string,
  db: PrismaClient = defaultPrisma,
) {
  const normalized = code.trim();
  const barcodeMatch = await db.medicineBarcode.findUnique({
    where: { barcode: normalized },
    include: {
      medicine: { include: medicineInclude(branchId) },
    },
  });

  const medicine =
    barcodeMatch?.medicine ??
    (await db.medicine.findFirst({
      where: {
        deletedAt: null,
        OR: [{ qrIdentifier: normalized }, { sku: normalized }],
      },
      include: medicineInclude(branchId),
    }));

  if (!medicine) {
    throw new ApiError(404, 'MEDICINE_NOT_FOUND', `No medicine matches barcode/QR "${normalized}"`);
  }

  const batches = await db.medicineBatch.findMany({
    where: { branchId, medicineId: medicine.id },
    orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
  });

  const fefo = allocateFefoBatches(
    medicine.id,
    batches.map((b) => ({
      id: b.id,
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate,
      createdAt: b.createdAt,
      quantityAvailable: b.quantityAvailable,
      isBlocked: b.isBlocked,
      purchasePrice: toNum(b.purchasePrice),
      salePrice: toNum(b.salePrice),
    })),
    1,
    barcodeMatch?.batchId ? { manualBatchId: barcodeMatch.batchId } : {},
  );

  return {
    medicine: hydrateMedicine(medicine),
    matchedBatchId: barcodeMatch?.batchId ?? null,
    suggestedFefoBatch: fefo.slices[0] ?? null,
  };
}

export async function createMedicine(
  input: CreateMedicineInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineDto> {
  const dupSku = await db.medicine.findUnique({ where: { sku: input.sku } });
  if (dupSku) {
    throw new ApiError(409, 'DUPLICATE_SKU', `SKU "${input.sku}" already exists`);
  }

  if (input.barcode) {
    const dupBarcode = await db.medicineBarcode.findUnique({ where: { barcode: input.barcode } });
    if (dupBarcode) {
      throw new ApiError(
        409,
        'DUPLICATE_BARCODE',
        `Barcode "${input.barcode}" is already assigned`,
      );
    }
  }

  if (input.qrIdentifier) {
    const dupQr = await db.medicine.findUnique({ where: { qrIdentifier: input.qrIdentifier } });
    if (dupQr) {
      throw new ApiError(
        409,
        'DUPLICATE_QR',
        `QR identifier "${input.qrIdentifier}" is already assigned`,
      );
    }
  }

  const created = await db.medicine.create({
    data: {
      sku: input.sku,
      brandName: input.brandName,
      genericName: input.genericName,
      categoryId: input.categoryId,
      subcategoryId: input.subcategoryId ?? null,
      manufacturerId: input.manufacturerId,
      baseUnitId: input.baseUnitId,
      dosageForm: input.dosageForm,
      strength: input.strength ?? null,
      description: input.description ?? null,
      qrIdentifier: input.qrIdentifier ?? null,
      rackLocation: input.rackLocation ?? null,
      reorderLevel: input.reorderLevel,
      isControlledRx: input.isControlledRx,
      taxRate: new Prisma.Decimal(input.taxRate),
      defaultPurchasePrice: new Prisma.Decimal(input.defaultPurchasePrice),
      defaultRetailPrice: new Prisma.Decimal(input.defaultRetailPrice),
      defaultWholesalePrice: new Prisma.Decimal(input.defaultWholesalePrice),
      defaultSpecialPrice: new Prisma.Decimal(input.defaultSpecialPrice),
      isActive: input.isActive,
      ...(input.barcode
        ? {
            barcodes: {
              create: { barcode: input.barcode, format: 'EAN13', isPrimary: true },
            },
          }
        : {}),
      ...(input.unitConversions && input.unitConversions.length > 0
        ? {
            unitConversions: {
              create: input.unitConversions.map((uc) => ({
                fromUnitId: uc.fromUnitId,
                toUnitId: uc.toUnitId,
                conversionFactor: new Prisma.Decimal(uc.conversionFactor),
                isDefaultSale: uc.isDefaultSale,
              })),
            },
          }
        : {}),
    },
    include: medicineInclude(actor.branchId),
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'MEDICINE_CREATED',
      entityType: 'MEDICINE',
      entityId: created.id,
      newValues: { sku: created.sku, brandName: created.brandName, barcode: input.barcode },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return hydrateMedicine(created);
}

export async function updateMedicine(
  medicineId: string,
  input: Partial<CreateMedicineInput>,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineDto> {
  const existing = await db.medicine.findUnique({ where: { id: medicineId } });
  if (!existing || existing.deletedAt !== null) {
    throw new ApiError(404, 'MEDICINE_NOT_FOUND', 'Medicine not found');
  }

  if (input.barcode) {
    const dupBarcode = await db.medicineBarcode.findUnique({ where: { barcode: input.barcode } });
    if (dupBarcode && dupBarcode.medicineId !== medicineId) {
      throw new ApiError(
        409,
        'DUPLICATE_BARCODE',
        `Barcode "${input.barcode}" is already assigned`,
      );
    }
  }

  if (input.qrIdentifier) {
    const dupQr = await db.medicine.findUnique({ where: { qrIdentifier: input.qrIdentifier } });
    if (dupQr && dupQr.id !== medicineId) {
      throw new ApiError(
        409,
        'DUPLICATE_QR',
        `QR identifier "${input.qrIdentifier}" is already assigned`,
      );
    }
  }

  if (input.unitConversions) {
    await db.medicineUnitConversion.deleteMany({ where: { medicineId } });
  }

  const updated = await db.medicine.update({
    where: { id: medicineId },
    data: {
      ...(input.brandName !== undefined ? { brandName: input.brandName } : {}),
      ...(input.genericName !== undefined ? { genericName: input.genericName } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.subcategoryId !== undefined ? { subcategoryId: input.subcategoryId } : {}),
      ...(input.manufacturerId !== undefined ? { manufacturerId: input.manufacturerId } : {}),
      ...(input.baseUnitId !== undefined ? { baseUnitId: input.baseUnitId } : {}),
      ...(input.dosageForm !== undefined ? { dosageForm: input.dosageForm } : {}),
      ...(input.strength !== undefined ? { strength: input.strength } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.qrIdentifier !== undefined ? { qrIdentifier: input.qrIdentifier } : {}),
      ...(input.rackLocation !== undefined ? { rackLocation: input.rackLocation } : {}),
      ...(input.reorderLevel !== undefined ? { reorderLevel: input.reorderLevel } : {}),
      ...(input.isControlledRx !== undefined ? { isControlledRx: input.isControlledRx } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.unitConversions
        ? {
            unitConversions: {
              create: input.unitConversions.map((uc) => ({
                fromUnitId: uc.fromUnitId,
                toUnitId: uc.toUnitId,
                conversionFactor: new Prisma.Decimal(uc.conversionFactor),
                isDefaultSale: uc.isDefaultSale,
              })),
            },
          }
        : {}),
    },
    include: medicineInclude(actor.branchId),
  });

  if (input.barcode) {
    const existingPrimary = await db.medicineBarcode.findFirst({
      where: { medicineId, isPrimary: true },
    });
    if (existingPrimary) {
      await db.medicineBarcode.update({
        where: { id: existingPrimary.id },
        data: { barcode: input.barcode },
      });
    } else {
      await db.medicineBarcode.create({
        data: { medicineId, barcode: input.barcode, format: 'EAN13', isPrimary: true },
      });
    }
  }

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'MEDICINE_UPDATED',
      entityType: 'MEDICINE',
      entityId: medicineId,
      oldValues: { brandName: existing.brandName, isActive: existing.isActive },
      newValues: input,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return hydrateMedicine(updated);
}

export async function updateMedicineRates(
  medicineId: string,
  input: UpdateRatesInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PriceHistoryDto> {
  const med = await db.medicine.findUnique({ where: { id: medicineId } });
  if (!med || med.deletedAt !== null) {
    throw new ApiError(404, 'MEDICINE_NOT_FOUND', 'Medicine not found');
  }

  const margin = calculateMarginPercent(input.purchasePrice, input.retailPrice);

  const history = await db.medicinePriceHistory.create({
    data: {
      medicineId,
      batchId: input.batchId ?? null,
      oldPurchasePrice: med.defaultPurchasePrice,
      newPurchasePrice: new Prisma.Decimal(input.purchasePrice),
      oldRetailPrice: med.defaultRetailPrice,
      newRetailPrice: new Prisma.Decimal(input.retailPrice),
      oldWholesalePrice: med.defaultWholesalePrice,
      newWholesalePrice: new Prisma.Decimal(input.wholesalePrice),
      oldSpecialPrice: med.defaultSpecialPrice,
      newSpecialPrice: new Prisma.Decimal(input.specialPrice),
      marginPercent: new Prisma.Decimal(margin),
      reason: input.reason,
      changedById: actor.userId,
    },
    include: { changedBy: { select: { username: true } } },
  });

  await db.medicine.update({
    where: { id: medicineId },
    data: {
      defaultPurchasePrice: new Prisma.Decimal(input.purchasePrice),
      defaultRetailPrice: new Prisma.Decimal(input.retailPrice),
      defaultWholesalePrice: new Prisma.Decimal(input.wholesalePrice),
      defaultSpecialPrice: new Prisma.Decimal(input.specialPrice),
    },
  });

  if (input.batchId) {
    await db.medicineBatch.update({
      where: { id: input.batchId },
      data: {
        purchasePrice: new Prisma.Decimal(input.purchasePrice),
        salePrice: new Prisma.Decimal(input.retailPrice),
        wholesalePrice: new Prisma.Decimal(input.wholesalePrice),
        specialPrice: new Prisma.Decimal(input.specialPrice),
      },
    });
  }

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'PRICE_RATE_UPDATED',
      entityType: 'MEDICINE',
      entityId: medicineId,
      oldValues: {
        purchasePrice: toNum(med.defaultPurchasePrice),
        retailPrice: toNum(med.defaultRetailPrice),
      },
      newValues: {
        purchasePrice: input.purchasePrice,
        retailPrice: input.retailPrice,
        wholesalePrice: input.wholesalePrice,
        specialPrice: input.specialPrice,
        marginPercent: margin,
        reason: input.reason,
      },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return {
    id: history.id,
    medicineId: history.medicineId,
    batchId: history.batchId,
    oldPurchasePrice: toNum(history.oldPurchasePrice),
    newPurchasePrice: toNum(history.newPurchasePrice),
    oldRetailPrice: toNum(history.oldRetailPrice),
    newRetailPrice: toNum(history.newRetailPrice),
    oldWholesalePrice: toNum(history.oldWholesalePrice),
    newWholesalePrice: toNum(history.newWholesalePrice),
    oldSpecialPrice: toNum(history.oldSpecialPrice),
    newSpecialPrice: toNum(history.newSpecialPrice),
    marginPercent: toNum(history.marginPercent),
    reason: history.reason,
    changedBy: history.changedBy.username,
    createdAt: history.createdAt.toISOString(),
  };
}

export async function getPriceHistory(
  medicineId: string,
  db: PrismaClient = defaultPrisma,
): Promise<PriceHistoryDto[]> {
  const rows = await db.medicinePriceHistory.findMany({
    where: { medicineId },
    orderBy: { createdAt: 'desc' },
    include: { changedBy: { select: { username: true } } },
  });
  return rows.map((h) => ({
    id: h.id,
    medicineId: h.medicineId,
    batchId: h.batchId,
    oldPurchasePrice: toNum(h.oldPurchasePrice),
    newPurchasePrice: toNum(h.newPurchasePrice),
    oldRetailPrice: toNum(h.oldRetailPrice),
    newRetailPrice: toNum(h.newRetailPrice),
    oldWholesalePrice: toNum(h.oldWholesalePrice),
    newWholesalePrice: toNum(h.newWholesalePrice),
    oldSpecialPrice: toNum(h.oldSpecialPrice),
    newSpecialPrice: toNum(h.newSpecialPrice),
    marginPercent: toNum(h.marginPercent),
    reason: h.reason,
    changedBy: h.changedBy.username,
    createdAt: h.createdAt.toISOString(),
  }));
}

export async function receiveOrOpeningBatchStock(
  input: CreateBatchStockInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineBatchDto> {
  const mfgDate = new Date(`${input.mfgDate}T00:00:00.000Z`);
  const expiryDate = new Date(`${input.expiryDate}T00:00:00.000Z`);
  if (expiryDate <= mfgDate) {
    throw new ApiError(400, 'INVALID_EXPIRY_DATE', 'Expiry date must be after manufacturing date');
  }

  const med = await db.medicine.findUnique({ where: { id: input.medicineId } });
  if (!med || med.deletedAt !== null) {
    throw new ApiError(404, 'MEDICINE_NOT_FOUND', 'Medicine not found');
  }

  const batch = await db.medicineBatch.create({
    data: {
      branchId: actor.branchId,
      medicineId: input.medicineId,
      supplierId: input.supplierId ?? null,
      purchaseId: input.purchaseId ?? null,
      batchNumber: input.batchNumber,
      mfgDate,
      expiryDate,
      purchasePrice: new Prisma.Decimal(input.purchasePrice),
      salePrice: new Prisma.Decimal(input.salePrice),
      wholesalePrice: new Prisma.Decimal(input.wholesalePrice),
      specialPrice: new Prisma.Decimal(input.specialPrice),
      receivedQuantity: input.quantityBase,
      quantityAvailable: input.quantityBase,
    },
    include: {
      medicine: { select: { brandName: true, genericName: true } },
      supplier: { select: { name: true } },
    },
  });

  await db.stockMovement.create({
    data: {
      branchId: actor.branchId,
      batchId: batch.id,
      movementType: input.movementType,
      quantityChange: input.quantityBase,
      balanceAfter: input.quantityBase,
      referenceType: input.movementType === 'OPENING_STOCK' ? 'OPENING' : 'PURCHASE',
      referenceId: input.purchaseId ?? batch.id,
      notes: input.notes ?? `${input.movementType} batch ${batch.batchNumber}`,
      createdById: actor.userId,
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'BATCH_STOCK_RECEIVED',
      entityType: 'MEDICINE_BATCH',
      entityId: batch.id,
      newValues: {
        batchNumber: batch.batchNumber,
        quantityBase: input.quantityBase,
        movementType: input.movementType,
      },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  const { daysToExpiry, expiryStatus } = classifyExpiry(batch.expiryDate);
  return {
    id: batch.id,
    branchId: batch.branchId,
    medicineId: batch.medicineId,
    medicineName: batch.medicine.brandName,
    genericName: batch.medicine.genericName,
    supplierId: batch.supplierId,
    supplierName: batch.supplier?.name ?? null,
    purchaseId: batch.purchaseId,
    batchNumber: batch.batchNumber,
    mfgDate: batch.mfgDate.toISOString().slice(0, 10),
    expiryDate: batch.expiryDate.toISOString().slice(0, 10),
    daysToExpiry,
    expiryStatus,
    purchasePrice: toNum(batch.purchasePrice),
    salePrice: toNum(batch.salePrice),
    wholesalePrice: toNum(batch.wholesalePrice),
    specialPrice: toNum(batch.specialPrice),
    receivedQuantity: batch.receivedQuantity,
    quantityAvailable: batch.quantityAvailable,
    damagedQuantity: batch.damagedQuantity,
    isBlocked: batch.isBlocked,
    blockReason: batch.blockReason,
    valuationCost: Number((batch.quantityAvailable * toNum(batch.purchasePrice)).toFixed(2)),
  };
}

export async function adjustBatchStock(
  batchId: string,
  input: AdjustBatchStockInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineBatchDto> {
  const dup = await db.stockAdjustment.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (dup) {
    throw new ApiError(409, 'DUPLICATE_ADJUSTMENT', 'Duplicate stock adjustment request');
  }

  const batch = await db.medicineBatch.findFirst({
    where: { id: batchId, branchId: actor.branchId },
    include: {
      medicine: { select: { brandName: true, genericName: true } },
      supplier: { select: { name: true } },
    },
  });
  if (!batch) throw new ApiError(404, 'BATCH_NOT_FOUND', 'Batch not found');

  const nextQty = batch.quantityAvailable + input.quantityChange;
  if (nextQty < 0) {
    throw new ApiError(
      400,
      'NEGATIVE_STOCK_PREVENTED',
      `Adjustment would cause negative stock (${nextQty}) for batch ${batch.batchNumber}`,
    );
  }

  const isDamaged = input.adjustmentKind === 'DAMAGED';
  const isExpired = input.adjustmentKind === 'EXPIRED';

  const movementType = isDamaged
    ? 'DAMAGED_QUARANTINE'
    : isExpired
      ? 'EXPIRED_WRITE_OFF'
      : input.adjustmentKind === 'RETURN_IN'
        ? 'SALE_RETURN_IN'
        : input.adjustmentKind === 'RETURN_OUT'
          ? 'PURCHASE_RETURN_OUT'
          : input.quantityChange > 0
            ? 'ADJUSTMENT_IN'
            : 'ADJUSTMENT_OUT';

  const referenceType = isDamaged
    ? 'DAMAGE_WRITE_OFF'
    : isExpired
      ? 'EXPIRY_WRITE_OFF'
      : input.adjustmentKind === 'RETURN_IN'
        ? 'SALE_RETURN'
        : input.adjustmentKind === 'RETURN_OUT'
          ? 'PURCHASE_RETURN'
          : 'ADJUSTMENT';

  const updated = await db.medicineBatch.update({
    where: { id: batchId },
    data: {
      quantityAvailable: nextQty,
      ...(isDamaged && input.quantityChange < 0
        ? { damagedQuantity: batch.damagedQuantity + Math.abs(input.quantityChange) }
        : {}),
    },
    include: {
      medicine: { select: { brandName: true, genericName: true } },
      supplier: { select: { name: true } },
    },
  });

  const adj = await db.stockAdjustment.create({
    data: {
      branchId: actor.branchId,
      medicineId: batch.medicineId,
      batchId,
      quantityChange: input.quantityChange,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
      adjustedById: actor.userId,
    },
  });

  await db.stockMovement.create({
    data: {
      branchId: actor.branchId,
      batchId,
      movementType,
      quantityChange: input.quantityChange,
      balanceAfter: nextQty,
      referenceType,
      referenceId: adj.id,
      notes: input.reason,
      createdById: actor.userId,
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'STOCK_ADJUSTED',
      entityType: 'MEDICINE_BATCH',
      entityId: batchId,
      oldValues: { quantityAvailable: batch.quantityAvailable },
      newValues: {
        quantityAvailable: nextQty,
        quantityChange: input.quantityChange,
        kind: input.adjustmentKind,
        reason: input.reason,
      },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  const { daysToExpiry, expiryStatus } = classifyExpiry(updated.expiryDate);
  return {
    id: updated.id,
    branchId: updated.branchId,
    medicineId: updated.medicineId,
    medicineName: updated.medicine.brandName,
    genericName: updated.medicine.genericName,
    supplierId: updated.supplierId,
    supplierName: updated.supplier?.name ?? null,
    purchaseId: updated.purchaseId,
    batchNumber: updated.batchNumber,
    mfgDate: updated.mfgDate.toISOString().slice(0, 10),
    expiryDate: updated.expiryDate.toISOString().slice(0, 10),
    daysToExpiry,
    expiryStatus,
    purchasePrice: toNum(updated.purchasePrice),
    salePrice: toNum(updated.salePrice),
    wholesalePrice: toNum(updated.wholesalePrice),
    specialPrice: toNum(updated.specialPrice),
    receivedQuantity: updated.receivedQuantity,
    quantityAvailable: updated.quantityAvailable,
    damagedQuantity: updated.damagedQuantity,
    isBlocked: updated.isBlocked,
    blockReason: updated.blockReason,
    valuationCost: Number((updated.quantityAvailable * toNum(updated.purchasePrice)).toFixed(2)),
  };
}

export async function toggleBatchBlock(
  batchId: string,
  isBlocked: boolean,
  blockReason: string | null | undefined,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const existing = await db.medicineBatch.findFirst({
    where: { id: batchId, branchId: actor.branchId },
  });
  if (!existing) throw new ApiError(404, 'BATCH_NOT_FOUND', 'Batch not found');

  const updated = await db.medicineBatch.update({
    where: { id: batchId },
    data: { isBlocked, blockReason: isBlocked ? (blockReason ?? 'Blocked by Admin') : null },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: isBlocked ? 'BATCH_BLOCKED' : 'BATCH_UNBLOCKED',
      entityType: 'MEDICINE_BATCH',
      entityId: batchId,
      oldValues: { isBlocked: existing.isBlocked },
      newValues: { isBlocked: updated.isBlocked, blockReason: updated.blockReason },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return updated;
}

export async function listBatches(
  branchId: string,
  filters: { medicineId?: string; expiryFilter?: string },
  db: PrismaClient = defaultPrisma,
): Promise<MedicineBatchDto[]> {
  const rows = await db.medicineBatch.findMany({
    where: {
      branchId,
      ...(filters.medicineId ? { medicineId: filters.medicineId } : {}),
    },
    orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
    include: {
      medicine: { select: { brandName: true, genericName: true } },
      supplier: { select: { name: true } },
    },
  });

  const now = new Date();
  const mapped = rows.map((b) => {
    const { daysToExpiry, expiryStatus } = classifyExpiry(b.expiryDate, now);
    return {
      id: b.id,
      branchId: b.branchId,
      medicineId: b.medicineId,
      medicineName: b.medicine.brandName,
      genericName: b.medicine.genericName,
      supplierId: b.supplierId,
      supplierName: b.supplier?.name ?? null,
      purchaseId: b.purchaseId,
      batchNumber: b.batchNumber,
      mfgDate: b.mfgDate.toISOString().slice(0, 10),
      expiryDate: b.expiryDate.toISOString().slice(0, 10),
      daysToExpiry,
      expiryStatus,
      purchasePrice: toNum(b.purchasePrice),
      salePrice: toNum(b.salePrice),
      wholesalePrice: toNum(b.wholesalePrice),
      specialPrice: toNum(b.specialPrice),
      receivedQuantity: b.receivedQuantity,
      quantityAvailable: b.quantityAvailable,
      damagedQuantity: b.damagedQuantity,
      isBlocked: b.isBlocked,
      blockReason: b.blockReason,
      valuationCost: Number((b.quantityAvailable * toNum(b.purchasePrice)).toFixed(2)),
    };
  });

  if (!filters.expiryFilter || filters.expiryFilter === 'ALL') return mapped;
  if (filters.expiryFilter === 'EXPIRED') {
    return mapped.filter((b) => b.expiryStatus === 'EXPIRED');
  }
  if (filters.expiryFilter === 'NEAR_30') {
    return mapped.filter((b) => b.expiryStatus === 'CRITICAL_30');
  }
  if (filters.expiryFilter === 'NEAR_90') {
    return mapped.filter((b) => ['CRITICAL_30', 'NEAR_60', 'NEAR_90'].includes(b.expiryStatus));
  }
  if (filters.expiryFilter === 'BLOCKED') {
    return mapped.filter((b) => b.isBlocked);
  }
  return mapped;
}

export async function listStockMovements(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<StockMovementDto[]> {
  const rows = await db.stockMovement.findMany({
    where: { branchId },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: {
      batch: {
        select: {
          batchNumber: true,
          medicine: { select: { brandName: true } },
        },
      },
      createdBy: { select: { username: true } },
    },
  });

  return rows.map((m) => ({
    id: m.id,
    batchId: m.batchId,
    batchNumber: m.batch.batchNumber,
    medicineName: m.batch.medicine.brandName,
    movementType: m.movementType,
    quantityChange: m.quantityChange,
    balanceAfter: m.balanceAfter,
    referenceType: m.referenceType,
    notes: m.notes,
    createdBy: m.createdBy.username,
    createdAt: m.createdAt.toISOString(),
  }));
}

export async function allocateFefoForMedicine(
  branchId: string,
  medicineId: string,
  requestedQtyBase: number,
  manualBatchId?: string,
  db: PrismaClient = defaultPrisma,
) {
  const batches = await db.medicineBatch.findMany({
    where: { branchId, medicineId },
    orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
  });

  return allocateFefoBatches(
    medicineId,
    batches.map((b) => ({
      id: b.id,
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate,
      createdAt: b.createdAt,
      quantityAvailable: b.quantityAvailable,
      isBlocked: b.isBlocked,
      purchasePrice: toNum(b.purchasePrice),
      salePrice: toNum(b.salePrice),
    })),
    requestedQtyBase,
    { manualBatchId },
  );
}

export async function bulkImportMedicines(
  rows: BulkImportMedicineRow[],
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const imported: MedicineDto[] = [];
  const errors: Array<{ row: number; sku: string; message: string }> = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    try {
      const cat = await db.medicineCategory.findFirst({
        where: { name: { equals: row.categoryName, mode: 'insensitive' } },
      });
      if (!cat) throw new Error(`Unknown category "${row.categoryName}"`);

      const unit = await db.medicineUnit.findFirst({
        where: { code: { equals: row.baseUnitCode, mode: 'insensitive' } },
      });
      if (!unit) throw new Error(`Unknown unit code "${row.baseUnitCode}"`);

      let mfg = await db.manufacturer.findFirst({
        where: { name: { equals: row.manufacturerName, mode: 'insensitive' } },
      });
      if (!mfg) {
        mfg = await db.manufacturer.create({
          data: { id: crypto.randomUUID(), name: row.manufacturerName },
        });
      }

      const med = await createMedicine(
        {
          sku: row.sku,
          brandName: row.brandName,
          genericName: row.genericName,
          categoryId: cat.id,
          manufacturerId: mfg.id,
          baseUnitId: unit.id,
          dosageForm: row.dosageForm,
          strength: row.strength ?? null,
          barcode: row.barcode ?? null,
          qrIdentifier: row.qrIdentifier ?? null,
          rackLocation: row.rackLocation ?? null,
          reorderLevel: 20,
          isControlledRx: row.isControlledRx,
          taxRate: 0,
          defaultPurchasePrice: row.defaultPurchasePrice,
          defaultRetailPrice: row.defaultRetailPrice,
          defaultWholesalePrice: 0,
          defaultSpecialPrice: 0,
          isActive: true,
        },
        actor,
        db,
      );
      imported.push(med);
    } catch (err) {
      errors.push({
        row: i + 1,
        sku: row.sku,
        message: err instanceof Error ? err.message : 'Validation failed',
      });
    }
  }

  return { importedCount: imported.length, errorCount: errors.length, imported, errors };
}
