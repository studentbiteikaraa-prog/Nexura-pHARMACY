import { z } from 'zod';
import { uuidSchema } from './index.js';

export const medicineUnitConversionInputSchema = z.object({
  fromUnitId: uuidSchema,
  toUnitId: uuidSchema,
  conversionFactor: z.coerce.number().positive('Conversion factor must be greater than 0'),
  isDefaultSale: z.boolean().default(false),
});

export const createMedicineSchema = z.object({
  sku: z.string().trim().min(2).max(64),
  brandName: z.string().trim().min(2).max(180),
  genericName: z.string().trim().min(2).max(180),
  categoryId: uuidSchema,
  subcategoryId: uuidSchema.nullable().optional(),
  manufacturerId: uuidSchema,
  baseUnitId: uuidSchema,
  strength: z.string().trim().max(64).optional().nullable(),
  dosageForm: z.string().trim().min(2).max(64),
  description: z.string().trim().max(1000).optional().nullable(),
  barcode: z.string().trim().min(3).max(128).optional().nullable(),
  qrIdentifier: z.string().trim().min(3).max(128).optional().nullable(),
  rackLocation: z.string().trim().max(64).optional().nullable(),
  reorderLevel: z.coerce.number().int().min(0).default(20),
  isControlledRx: z.boolean().default(false),
  taxRate: z.coerce.number().min(0).max(100).default(0),
  defaultPurchasePrice: z.coerce.number().min(0).default(0),
  defaultRetailPrice: z.coerce.number().min(0).default(0),
  defaultWholesalePrice: z.coerce.number().min(0).default(0),
  defaultSpecialPrice: z.coerce.number().min(0).default(0),
  isActive: z.boolean().default(true),
  unitConversions: z.array(medicineUnitConversionInputSchema).optional(),
});

export const updateMedicineSchema = createMedicineSchema.partial();

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  nameUr: z.string().trim().max(120).optional().nullable(),
  parentId: uuidSchema.nullable().optional(),
  description: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const createBatchStockSchema = z.object({
  medicineId: uuidSchema,
  supplierId: uuidSchema.nullable().optional(),
  purchaseId: uuidSchema.nullable().optional(),
  batchNumber: z.string().trim().min(1).max(64),
  mfgDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'mfgDate must be YYYY-MM-DD'),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expiryDate must be YYYY-MM-DD'),
  purchasePrice: z.coerce.number().min(0),
  salePrice: z.coerce.number().min(0),
  wholesalePrice: z.coerce.number().min(0).default(0),
  specialPrice: z.coerce.number().min(0).default(0),
  quantityBase: z.coerce.number().int().positive('Quantity must be greater than 0'),
  movementType: z.enum(['OPENING_STOCK', 'PURCHASE_IN']).default('OPENING_STOCK'),
  notes: z.string().trim().max(300).optional(),
});

export const adjustBatchStockSchema = z.object({
  quantityChange: z.coerce
    .number()
    .int()
    .refine((n) => n !== 0, 'Quantity change cannot be zero'),
  adjustmentKind: z
    .enum(['ADJUSTMENT', 'DAMAGED', 'EXPIRED', 'RETURN_IN', 'RETURN_OUT'])
    .default('ADJUSTMENT'),
  reason: z.string().trim().min(3).max(255),
  idempotencyKey: uuidSchema,
});

export const blockBatchSchema = z.object({
  isBlocked: z.boolean(),
  blockReason: z.string().trim().max(255).optional().nullable(),
});

export const updateRatesSchema = z.object({
  batchId: uuidSchema.nullable().optional(),
  purchasePrice: z.coerce.number().min(0),
  retailPrice: z.coerce.number().min(0),
  wholesalePrice: z.coerce.number().min(0).default(0),
  specialPrice: z.coerce.number().min(0).default(0),
  reason: z.string().trim().min(2).max(255),
});

export const fefoAllocateRequestSchema = z.object({
  medicineId: uuidSchema,
  requestedQtyBase: z.coerce.number().int().positive(),
  manualBatchId: uuidSchema.optional(),
});

export const bulkImportMedicineRowSchema = z.object({
  sku: z.string().trim().min(2).max(64),
  brandName: z.string().trim().min(2).max(180),
  genericName: z.string().trim().min(2).max(180),
  categoryName: z.string().trim().min(2).max(120),
  manufacturerName: z.string().trim().min(2).max(150),
  baseUnitCode: z.string().trim().min(1).max(32),
  dosageForm: z.string().trim().min(2).max(64),
  strength: z.string().trim().max(64).optional(),
  barcode: z.string().trim().min(3).max(128).optional(),
  qrIdentifier: z.string().trim().min(3).max(128).optional(),
  rackLocation: z.string().trim().max(64).optional(),
  isControlledRx: z.boolean().default(false),
  defaultPurchasePrice: z.coerce.number().min(0).default(0),
  defaultRetailPrice: z.coerce.number().min(0).default(0),
});

export type CreateMedicineInput = z.infer<typeof createMedicineSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type CreateBatchStockInput = z.infer<typeof createBatchStockSchema>;
export type AdjustBatchStockInput = z.infer<typeof adjustBatchStockSchema>;
export type UpdateRatesInput = z.infer<typeof updateRatesSchema>;
export type FefoAllocateRequest = z.infer<typeof fefoAllocateRequestSchema>;
export type BulkImportMedicineRow = z.infer<typeof bulkImportMedicineRowSchema>;
