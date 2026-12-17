import { z } from 'zod';
import { uuidSchema } from './index.js';

export const createSupplierSchema = z.object({
  name: z.string().trim().min(2).max(180),
  companyName: z.string().trim().max(180).optional().nullable(),
  contactPerson: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().min(5).max(32),
  email: z.string().trim().email().optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  ntnNumber: z.string().trim().max(64).optional().nullable(),
  openingBalance: z.coerce.number().default(0),
  paymentTerms: z.string().trim().max(120).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const updateSupplierSchema = createSupplierSchema.partial();

export const purchaseLineInputSchema = z.object({
  medicineId: uuidSchema,
  unitId: uuidSchema,
  batchNumber: z.string().trim().min(1).max(64),
  mfgDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  quantityOrdered: z.coerce.number().positive(),
  bonusQtyBase: z.coerce.number().int().min(0).default(0),
  unitCostBase: z.coerce.number().min(0),
  salePriceBase: z.coerce.number().min(0),
});

export const createPurchaseSchema = z.object({
  supplierId: uuidSchema,
  supplierInvoiceNo: z.string().trim().min(1).max(64).optional().nullable(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  discount: z.coerce.number().min(0).default(0),
  tax: z.coerce.number().min(0).default(0),
  freightCharges: z.coerce.number().min(0).default(0),
  additionalCharges: z.coerce.number().min(0).default(0),
  receiveImmediately: z.boolean().default(false),
  initialPayment: z
    .object({
      paymentMethod: z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_WALLET']),
      amount: z.coerce.number().positive(),
      referenceNo: z.string().trim().max(100).optional(),
    })
    .optional(),
  items: z.array(purchaseLineInputSchema).min(1, 'At least one medicine item is required'),
  idempotencyKey: uuidSchema,
});

export const receivePurchaseGoodsSchema = z.object({
  idempotencyKey: uuidSchema,
  items: z
    .array(
      z.object({
        purchaseItemId: uuidSchema,
        quantityReceiveBase: z.coerce.number().int().positive(),
      }),
    )
    .min(1),
});

export const recordPartyPaymentSchema = z.object({
  purchaseId: uuidSchema.optional().nullable(),
  saleId: uuidSchema.optional().nullable(),
  paymentMethod: z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_WALLET']),
  amount: z.coerce.number().positive('Payment amount must be positive'),
  referenceNo: z.string().trim().max(100).optional(),
  idempotencyKey: uuidSchema,
});

export const purchaseReturnSchema = z.object({
  purchaseId: uuidSchema,
  refundMethod: z.enum(['CREDIT', 'CASH', 'BANK_TRANSFER']).default('CREDIT'),
  reason: z.string().trim().min(3).max(255),
  idempotencyKey: uuidSchema,
  items: z
    .array(
      z.object({
        purchaseItemId: uuidSchema,
        quantityBase: z.coerce.number().int().positive(),
      }),
    )
    .min(1),
});

export type CreateSupplierInput = z.input<typeof createSupplierSchema>;
export type CreatePurchaseInput = z.input<typeof createPurchaseSchema>;
export type ReceivePurchaseGoodsInput = z.input<typeof receivePurchaseGoodsSchema>;
export type RecordPartyPaymentInput = z.input<typeof recordPartyPaymentSchema>;
export type PurchaseReturnInput = z.input<typeof purchaseReturnSchema>;
