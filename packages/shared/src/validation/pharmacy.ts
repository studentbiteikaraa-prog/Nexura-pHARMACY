import { z } from 'zod';
import { uuidSchema } from './index.js';

export const createPrescriptionSchema = z.object({
  referenceNo: z.string().trim().max(64).optional(),
  customerId: uuidSchema.nullable().optional(),
  patientName: z.string().trim().min(2).max(150),
  doctorName: z.string().trim().min(2).max(150),
  doctorLicense: z.string().trim().max(80).optional().nullable(),
  diagnosis: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  imageUrl: z.string().trim().max(250000).optional().nullable(),
  prescribedAt: z.string().trim().min(10).optional(),
  items: z
    .array(
      z.object({
        medicineId: uuidSchema,
        dosage: z.string().trim().min(1).max(120),
        durationDays: z.coerce.number().int().positive().max(365).optional().nullable(),
        quantity: z.coerce.number().int().positive().max(10000),
        notes: z.string().trim().max(300).optional().nullable(),
      }),
    )
    .min(1, 'At least one medicine must be included in a prescription'),
});

export const attachPrescriptionSaleSchema = z.object({
  saleId: uuidSchema,
});

export const createAlternativeSchema = z.object({
  medicineId: uuidSchema,
  alternativeMedicineId: uuidSchema.nullable().optional(),
  alternativeBrandName: z.string().trim().min(2).max(180),
  alternativeGenericName: z.string().trim().min(2).max(180),
  relationshipType: z.enum(['GENERIC_EQUIVALENT', 'BRAND_ALTERNATIVE', 'THERAPEUTIC_ALTERNATIVE']),
  equivalentStrength: z.string().trim().max(64).optional().nullable(),
  dosageForm: z.string().trim().max(64).optional().nullable(),
  manufacturerName: z.string().trim().max(150).optional().nullable(),
  isVerified: z.boolean().default(false),
  referenceNote: z.string().trim().max(400).optional().nullable(),
});

export const verifyAlternativeSchema = z.object({
  isVerified: z.boolean(),
});

export const createSafetyWarningSchema = z.object({
  medicineId: uuidSchema,
  severity: z.enum(['INFO', 'CAUTION', 'CRITICAL']).default('CAUTION'),
  title: z.string().trim().min(3).max(180),
  details: z.string().trim().min(5).max(1200),
  referenceSource: z.string().trim().min(2).max(180),
  isActive: z.boolean().default(true),
});

export const adjustLoyaltyPointsSchema = z.object({
  customerId: uuidSchema,
  pointsDelta: z.coerce
    .number()
    .int()
    .refine((v) => v !== 0, 'Points delta cannot be zero'),
  notes: z.string().trim().min(3).max(255),
});

export const setPreferredSupplierSchema = z.object({
  preferredSupplierId: uuidSchema.nullable(),
});

export const updatePharmacySettingsSchema = z.object({
  shopName: z.string().trim().min(2).max(180),
  shopPhone: z.string().trim().max(40).default(''),
  shopAddress: z.string().trim().max(400).default(''),
  drugLicenseNo: z.string().trim().max(80).default(''),
  ntnNo: z.string().trim().max(80).default(''),
  dateFormat: z.enum(['YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MMM-YYYY']).default('DD-MMM-YYYY'),
  defaultTaxRate: z.coerce.number().min(0).max(100).default(0),
  expiryAlertDays: z
    .array(z.coerce.number().int().positive().max(1095))
    .min(1)
    .max(6)
    .default([30, 60, 90]),
  lowStockDefaultReorder: z.coerce.number().int().min(0).max(100000).default(20),
  customerCreditWarningPercent: z.coerce.number().min(10).max(100).default(80),
  supplierPayableAlertThreshold: z.coerce.number().min(0).default(50000),
  loyalty: z.object({
    enabled: z.boolean(),
    pointsPer100Pkr: z.coerce.number().min(0).max(100),
    pkrPerPoint: z.coerce.number().min(0).max(1000),
    minRedeemPoints: z.coerce.number().int().min(0).max(100000),
  }),
});

export const exportQuerySchema = z.object({
  format: z.enum(['csv', 'xlsx', 'pdf']).default('csv'),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  days: z.coerce.number().int().positive().max(1095).optional(),
});

export type CreatePrescriptionInput = z.input<typeof createPrescriptionSchema>;
export type CreateAlternativeInput = z.input<typeof createAlternativeSchema>;
export type CreateSafetyWarningInput = z.input<typeof createSafetyWarningSchema>;
export type AdjustLoyaltyPointsInput = z.input<typeof adjustLoyaltyPointsSchema>;
export type UpdatePharmacySettingsInput = z.input<typeof updatePharmacySettingsSchema>;
