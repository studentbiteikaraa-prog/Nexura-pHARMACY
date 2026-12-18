import type { PharmacySettingsDto, UpdatePharmacySettingsInput } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { recordAuditLog } from './audit.service.js';
import type { ActorContext } from './inventory.service.js';

const SETTINGS_KEY = 'pharmacy_config';

export const DEFAULT_PHARMACY_SETTINGS: PharmacySettingsDto = {
  shopName: 'Nexura Pharmacy',
  shopPhone: '+92-42-35761234',
  shopAddress: 'MA Jinnah Road, Okara',
  drugLicenseNo: 'DL-LHR-2026-0842',
  ntnNo: 'NTN-4481920-7',
  dateFormat: 'DD-MMM-YYYY',
  defaultTaxRate: 0,
  expiryAlertDays: [30, 60, 90],
  lowStockDefaultReorder: 20,
  customerCreditWarningPercent: 80,
  supplierPayableAlertThreshold: 50000,
  loyalty: {
    enabled: true,
    pointsPer100Pkr: 1,
    pkrPerPoint: 1,
    minRedeemPoints: 50,
  },
};

export async function getPharmacySettings(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<PharmacySettingsDto> {
  if (!db.setting || typeof db.setting.findUnique !== 'function') {
    return DEFAULT_PHARMACY_SETTINGS;
  }

  const row = await db.setting.findUnique({
    where: { branchId_key: { branchId, key: SETTINGS_KEY } },
  });

  if (!row || typeof row.value !== 'object' || row.value === null) {
    return DEFAULT_PHARMACY_SETTINGS;
  }

  const raw = row.value as Partial<PharmacySettingsDto>;
  return {
    ...DEFAULT_PHARMACY_SETTINGS,
    ...raw,
    expiryAlertDays:
      Array.isArray(raw.expiryAlertDays) && raw.expiryAlertDays.length > 0
        ? [...raw.expiryAlertDays].sort((a, b) => a - b)
        : DEFAULT_PHARMACY_SETTINGS.expiryAlertDays,
    loyalty: {
      ...DEFAULT_PHARMACY_SETTINGS.loyalty,
      ...(raw.loyalty ?? {}),
    },
  };
}

export async function updatePharmacySettings(
  input: UpdatePharmacySettingsInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PharmacySettingsDto> {
  const prev = await getPharmacySettings(actor.branchId, db);
  const nextValue: PharmacySettingsDto = {
    shopName: input.shopName,
    shopPhone: input.shopPhone ?? '',
    shopAddress: input.shopAddress ?? '',
    drugLicenseNo: input.drugLicenseNo ?? '',
    ntnNo: input.ntnNo ?? '',
    dateFormat: input.dateFormat ?? 'DD-MMM-YYYY',
    defaultTaxRate: input.defaultTaxRate ?? 0,
    expiryAlertDays: [...new Set(input.expiryAlertDays)].sort((a, b) => a - b),
    lowStockDefaultReorder: input.lowStockDefaultReorder ?? 20,
    customerCreditWarningPercent: input.customerCreditWarningPercent ?? 80,
    supplierPayableAlertThreshold: input.supplierPayableAlertThreshold ?? 50000,
    loyalty: input.loyalty,
  };

  await db.setting.upsert({
    where: { branchId_key: { branchId: actor.branchId, key: SETTINGS_KEY } },
    create: {
      branchId: actor.branchId,
      key: SETTINGS_KEY,
      value: nextValue as unknown as object,
    },
    update: {
      value: nextValue as unknown as object,
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'SETTINGS_UPDATE',
      entityType: 'SETTING',
      entityId: actor.branchId,
      oldValues: prev,
      newValues: nextValue,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return nextValue;
}
