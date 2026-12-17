import crypto from 'node:crypto';
import type {
  CreateAlternativeInput,
  CreatePrescriptionInput,
  CreateSafetyWarningInput,
  MedicineAlternativeDto,
  MedicineSafetyWarningDto,
  PrescriptionDto,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';
import { classifyExpiry } from '../utils/fefo.js';
import { recordAuditLog } from './audit.service.js';
import type { ActorContext } from './inventory.service.js';

function genRxRef(): string {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RX-${d}-${rand}`;
}

function mapPrescription(row: {
  id: string;
  referenceNo: string | null;
  branchId: string;
  saleId: string | null;
  customerId: string | null;
  patientName: string;
  doctorName: string;
  doctorLicense: string | null;
  diagnosis: string | null;
  notes: string | null;
  imageUrl: string | null;
  prescribedAt: Date;
  createdAt: Date;
  sale?: { invoiceNo: string } | null;
  customer?: { name: string } | null;
  items?: Array<{
    id: string;
    medicineId: string;
    dosage: string;
    durationDays: number | null;
    quantity: number;
    notes: string | null;
    medicine?: { brandName: string; genericName: string; strength: string | null } | null;
  }>;
}): PrescriptionDto {
  return {
    id: row.id,
    referenceNo: row.referenceNo ?? `RX-${row.id.slice(0, 8).toUpperCase()}`,
    branchId: row.branchId,
    saleId: row.saleId,
    invoiceNo: row.sale?.invoiceNo ?? null,
    customerId: row.customerId,
    customerName: row.customer?.name ?? null,
    patientName: row.patientName,
    doctorName: row.doctorName,
    doctorLicense: row.doctorLicense,
    diagnosis: row.diagnosis,
    notes: row.notes,
    imageUrl: row.imageUrl,
    prescribedAt: row.prescribedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    items: (row.items ?? []).map((it) => ({
      id: it.id,
      medicineId: it.medicineId,
      brandName: it.medicine?.brandName ?? 'Medicine',
      genericName: it.medicine?.genericName ?? '',
      strength: it.medicine?.strength ?? null,
      dosage: it.dosage,
      durationDays: it.durationDays,
      quantity: it.quantity,
      notes: it.notes,
    })),
  };
}

export async function listPrescriptions(
  branchId: string,
  filters: { search?: string; customerId?: string; unattachedOnly?: boolean },
  db: PrismaClient = defaultPrisma,
): Promise<PrescriptionDto[]> {
  const rows = await db.prescription.findMany({
    where: {
      branchId,
      ...(filters.customerId ? { customerId: filters.customerId } : {}),
      ...(filters.unattachedOnly ? { saleId: null } : {}),
    },
    include: {
      sale: { select: { invoiceNo: true } },
      customer: { select: { name: true } },
      items: {
        include: {
          medicine: { select: { brandName: true, genericName: true, strength: true } },
        },
      },
    },
    orderBy: { prescribedAt: 'desc' },
    take: 100,
  });

  const q = filters.search?.trim().toLowerCase();
  const filtered = q
    ? rows.filter(
        (r) =>
          (r.referenceNo ?? '').toLowerCase().includes(q) ||
          r.patientName.toLowerCase().includes(q) ||
          r.doctorName.toLowerCase().includes(q) ||
          (r.customer?.name ?? '').toLowerCase().includes(q) ||
          (r.sale?.invoiceNo ?? '').toLowerCase().includes(q),
      )
    : rows;

  return filtered.map(mapPrescription);
}

export async function createPrescription(
  input: CreatePrescriptionInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PrescriptionDto> {
  if (input.customerId) {
    const cust = await db.customer.findUnique({ where: { id: input.customerId } });
    if (!cust) {
      throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found');
    }
  }

  for (const item of input.items) {
    const med = await db.medicine.findUnique({ where: { id: item.medicineId } });
    if (!med) {
      throw new ApiError(404, 'MEDICINE_NOT_FOUND', 'Prescribed medicine not found in catalog');
    }
  }

  const refNo = input.referenceNo?.trim() || genRxRef();
  const existingRef = await db.prescription.findUnique({ where: { referenceNo: refNo } });
  if (existingRef) {
    throw new ApiError(409, 'DUPLICATE_REFERENCE', 'Prescription reference number already exists');
  }

  const created = await db.prescription.create({
    data: {
      branchId: actor.branchId,
      referenceNo: refNo,
      customerId: input.customerId ?? null,
      patientName: input.patientName,
      doctorName: input.doctorName,
      doctorLicense: input.doctorLicense ?? null,
      diagnosis: input.diagnosis ?? null,
      notes: input.notes ?? null,
      imageUrl: input.imageUrl ?? null,
      prescribedAt: input.prescribedAt ? new Date(input.prescribedAt) : new Date(),
      items: {
        create: input.items.map((it) => ({
          medicineId: it.medicineId,
          dosage: it.dosage,
          durationDays: it.durationDays ?? null,
          quantity: it.quantity,
          notes: it.notes ?? null,
        })),
      },
    },
    include: {
      sale: { select: { invoiceNo: true } },
      customer: { select: { name: true } },
      items: {
        include: {
          medicine: { select: { brandName: true, genericName: true, strength: true } },
        },
      },
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'PRESCRIPTION_CREATE',
      entityType: 'PRESCRIPTION',
      entityId: created.id,
      newValues: {
        referenceNo: created.referenceNo,
        patientName: created.patientName,
        doctorName: created.doctorName,
        itemCount: created.items.length,
      },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return mapPrescription(created);
}

export async function attachPrescriptionToSale(
  prescriptionId: string,
  saleId: string,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PrescriptionDto> {
  const rx = await db.prescription.findFirst({
    where: { id: prescriptionId, branchId: actor.branchId },
  });
  if (!rx) {
    throw new ApiError(404, 'PRESCRIPTION_NOT_FOUND', 'Prescription not found');
  }
  if (rx.saleId && rx.saleId !== saleId) {
    throw new ApiError(
      400,
      'PRESCRIPTION_ALREADY_ATTACHED',
      'Prescription is already attached to another sale invoice',
    );
  }

  const sale = await db.sale.findFirst({
    where: { id: saleId, branchId: actor.branchId },
  });
  if (!sale || sale.status === 'VOIDED' || sale.status === 'CANCELLED' || sale.status === 'HELD') {
    throw new ApiError(400, 'INELIGIBLE_SALE', 'Sale is not eligible for prescription attachment');
  }
  if (rx.customerId && sale.customerId && rx.customerId !== sale.customerId) {
    throw new ApiError(
      400,
      'CUSTOMER_MISMATCH',
      'Prescription customer does not match the selected sale invoice customer',
    );
  }

  const updated = await db.prescription.update({
    where: { id: prescriptionId },
    data: { saleId: sale.id, customerId: rx.customerId ?? sale.customerId ?? null },
    include: {
      sale: { select: { invoiceNo: true } },
      customer: { select: { name: true } },
      items: {
        include: {
          medicine: { select: { brandName: true, genericName: true, strength: true } },
        },
      },
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'PRESCRIPTION_ATTACH',
      entityType: 'PRESCRIPTION',
      entityId: updated.id,
      newValues: { saleId: sale.id, invoiceNo: sale.invoiceNo },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return mapPrescription(updated);
}

export async function listMedicineAlternatives(
  branchId: string,
  medicineId: string | undefined,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineAlternativeDto[]> {
  const rows = await db.medicineAlternative.findMany({
    where: medicineId ? { medicineId } : undefined,
    include: {
      alternativeMedicine: {
        include: {
          manufacturer: { select: { name: true } },
          batches: { where: { branchId, isBlocked: false, quantityAvailable: { gt: 0 } } },
        },
      },
    },
    orderBy: [{ isVerified: 'desc' }, { createdAt: 'desc' }],
  });

  const now = new Date();
  return rows.map((r) => {
    const validBatches = (r.alternativeMedicine?.batches ?? []).filter(
      (b) => classifyExpiry(b.expiryDate, now).expiryStatus !== 'EXPIRED',
    );
    const availableStockBase = validBatches.reduce((sum, b) => sum + b.quantityAvailable, 0);
    return {
      id: r.id,
      medicineId: r.medicineId,
      alternativeMedicineId: r.alternativeMedicineId,
      alternativeBrandName: r.alternativeBrandName,
      alternativeGenericName: r.alternativeGenericName,
      relationshipType: r.relationshipType,
      equivalentStrength: r.equivalentStrength,
      dosageForm: r.dosageForm,
      manufacturerName: r.manufacturerName ?? r.alternativeMedicine?.manufacturer?.name ?? null,
      isVerified: r.isVerified,
      verifiedByName: r.verifiedByName,
      referenceNote: r.referenceNote,
      availableStockBase,
      retailPrice: r.alternativeMedicine ? Number(r.alternativeMedicine.defaultRetailPrice) : null,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

export async function createMedicineAlternative(
  input: CreateAlternativeInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineAlternativeDto> {
  const med = await db.medicine.findUnique({ where: { id: input.medicineId } });
  if (!med) throw new ApiError(404, 'MEDICINE_NOT_FOUND', 'Base medicine not found');

  if (input.alternativeMedicineId) {
    if (input.alternativeMedicineId === input.medicineId) {
      throw new ApiError(400, 'INVALID_ALTERNATIVE', 'A medicine cannot reference itself');
    }
    const target = await db.medicine.findUnique({ where: { id: input.alternativeMedicineId } });
    if (!target) throw new ApiError(404, 'MEDICINE_NOT_FOUND', 'Target alternative not found');
  }

  const created = await db.medicineAlternative.create({
    data: {
      medicineId: input.medicineId,
      alternativeMedicineId: input.alternativeMedicineId ?? null,
      alternativeBrandName: input.alternativeBrandName,
      alternativeGenericName: input.alternativeGenericName,
      relationshipType: input.relationshipType,
      equivalentStrength: input.equivalentStrength ?? null,
      dosageForm: input.dosageForm ?? null,
      manufacturerName: input.manufacturerName ?? null,
      isVerified: Boolean(input.isVerified),
      verifiedByName: input.isVerified ? actor.userId : null,
      referenceNote: input.referenceNote ?? null,
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'MEDICINE_ALTERNATIVE_CREATE',
      entityType: 'MEDICINE_ALTERNATIVE',
      entityId: created.id,
      newValues: {
        medicineId: input.medicineId,
        alternativeBrandName: input.alternativeBrandName,
        isVerified: Boolean(input.isVerified),
      },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  const list = await listMedicineAlternatives(actor.branchId, input.medicineId, db);
  return list.find((item) => item.id === created.id)!;
}

export async function verifyMedicineAlternative(
  id: string,
  isVerified: boolean,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineAlternativeDto> {
  const existing = await db.medicineAlternative.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Medicine alternative record not found');

  await db.medicineAlternative.update({
    where: { id },
    data: {
      isVerified,
      verifiedByName: isVerified ? actor.userId : null,
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'MEDICINE_ALTERNATIVE_VERIFY',
      entityType: 'MEDICINE_ALTERNATIVE',
      entityId: id,
      oldValues: { isVerified: existing.isVerified },
      newValues: { isVerified },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  const list = await listMedicineAlternatives(actor.branchId, existing.medicineId, db);
  return list.find((item) => item.id === id)!;
}

export async function deleteMedicineAlternative(
  id: string,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<void> {
  const existing = await db.medicineAlternative.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Medicine alternative record not found');

  await db.medicineAlternative.delete({ where: { id } });
  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'MEDICINE_ALTERNATIVE_DELETE',
      entityType: 'MEDICINE_ALTERNATIVE',
      entityId: id,
      oldValues: { alternativeBrandName: existing.alternativeBrandName },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );
}

export async function listSafetyWarnings(
  medicineId: string | undefined,
  activeOnly = false,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineSafetyWarningDto[]> {
  const rows = await db.medicineSafetyWarning.findMany({
    where: {
      ...(medicineId ? { medicineId } : {}),
      ...(activeOnly ? { isActive: true } : {}),
    },
    include: {
      medicine: { select: { brandName: true } },
    },
    orderBy: [{ severity: 'desc' }, { updatedAt: 'desc' }],
  });

  return rows.map((w) => ({
    id: w.id,
    medicineId: w.medicineId,
    medicineName: w.medicine.brandName,
    severity: w.severity,
    title: w.title,
    details: w.details,
    referenceSource: w.referenceSource,
    isActive: w.isActive,
    createdAt: w.createdAt.toISOString(),
    updatedAt: w.updatedAt.toISOString(),
  }));
}

export async function createSafetyWarning(
  input: CreateSafetyWarningInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineSafetyWarningDto> {
  const med = await db.medicine.findUnique({ where: { id: input.medicineId } });
  if (!med) throw new ApiError(404, 'MEDICINE_NOT_FOUND', 'Medicine not found');

  const created = await db.medicineSafetyWarning.create({
    data: {
      medicineId: input.medicineId,
      severity: input.severity ?? 'CAUTION',
      title: input.title,
      details: input.details,
      referenceSource: input.referenceSource,
      isActive: input.isActive ?? true,
    },
    include: { medicine: { select: { brandName: true } } },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'SAFETY_WARNING_CREATE',
      entityType: 'MEDICINE_SAFETY_WARNING',
      entityId: created.id,
      newValues: {
        medicineId: created.medicineId,
        severity: created.severity,
        title: created.title,
        referenceSource: created.referenceSource,
      },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return {
    id: created.id,
    medicineId: created.medicineId,
    medicineName: created.medicine.brandName,
    severity: created.severity,
    title: created.title,
    details: created.details,
    referenceSource: created.referenceSource,
    isActive: created.isActive,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function toggleSafetyWarning(
  id: string,
  isActive: boolean,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<MedicineSafetyWarningDto> {
  const existing = await db.medicineSafetyWarning.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Safety warning not found');

  const updated = await db.medicineSafetyWarning.update({
    where: { id },
    data: { isActive },
    include: { medicine: { select: { brandName: true } } },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'SAFETY_WARNING_TOGGLE',
      entityType: 'MEDICINE_SAFETY_WARNING',
      entityId: id,
      oldValues: { isActive: existing.isActive },
      newValues: { isActive },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return {
    id: updated.id,
    medicineId: updated.medicineId,
    medicineName: updated.medicine.brandName,
    severity: updated.severity,
    title: updated.title,
    details: updated.details,
    referenceSource: updated.referenceSource,
    isActive: updated.isActive,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}
