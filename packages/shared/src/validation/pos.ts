import { z } from 'zod';
import { uuidSchema } from './index.js';

export const posLineItemInputSchema = z.object({
  medicineId: uuidSchema,
  unitId: uuidSchema,
  quantity: z.coerce.number().positive('Quantity must be greater than 0'),
  lineDiscount: z.coerce.number().min(0).default(0),
  manualBatchId: uuidSchema.optional(),
});

export const posPaymentLineSchema = z.object({
  paymentMethod: z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_WALLET', 'CREDIT']),
  amount: z.coerce.number().min(0),
  referenceNo: z.string().trim().max(100).optional(),
});

export const posCheckoutSchema = z.object({
  customerId: uuidSchema.nullable().optional(),
  items: z.array(posLineItemInputSchema).min(1, 'At least one medicine is required'),
  invoiceDiscount: z.coerce.number().min(0).default(0),
  taxRatePercent: z.coerce.number().min(0).max(100).default(0),
  payments: z.array(posPaymentLineSchema).min(1, 'At least one payment entry is required'),
  idempotencyKey: uuidSchema,
  heldSaleId: uuidSchema.optional(),
  prescriptionId: uuidSchema.optional(),
  loyaltyRedeemPoints: z.coerce.number().int().min(0).optional(),
  notes: z.string().trim().max(300).optional(),
  prescription: z
    .object({
      patientName: z.string().trim().min(2).max(150),
      doctorName: z.string().trim().min(2).max(150),
      doctorLicense: z.string().trim().max(80).optional(),
      notes: z.string().trim().max(500).optional(),
    })
    .optional(),
});

export const holdInvoiceSchema = z.object({
  customerId: uuidSchema.nullable().optional(),
  items: z.array(posLineItemInputSchema).min(1),
  invoiceDiscount: z.coerce.number().min(0).default(0),
  taxRatePercent: z.coerce.number().min(0).max(100).default(0),
  idempotencyKey: uuidSchema,
  notes: z.string().trim().max(300).optional(),
});

export const cancelSaleSchema = z.object({
  reason: z.string().trim().min(3).max(255),
});

export const salesReturnSchema = z.object({
  saleId: uuidSchema,
  refundMethod: z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_WALLET', 'CREDIT']),
  reason: z.string().trim().min(3).max(255),
  idempotencyKey: uuidSchema,
  items: z
    .array(
      z.object({
        saleItemId: uuidSchema,
        batchId: uuidSchema,
        quantityBase: z.coerce.number().int().positive(),
        restocked: z.boolean().default(true),
      }),
    )
    .min(1, 'At least one return item is required'),
});

export const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(180),
  phone: z.string().trim().min(5).max(32).optional().nullable(),
  email: z.string().trim().email().optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  customerType: z.enum(['WALK_IN', 'REGULAR', 'CREDIT', 'CORPORATE']).default('REGULAR'),
  openingBalance: z.coerce.number().default(0),
  creditLimit: z.coerce.number().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const openShiftSchema = z.object({
  openingCash: z.coerce.number().min(0),
});

export const closeShiftSchema = z.object({
  actualCountedCash: z.coerce.number().min(0),
  notes: z.string().trim().max(300).optional(),
});

export type PosCheckoutInput = z.infer<typeof posCheckoutSchema>;
export type HoldInvoiceInput = z.infer<typeof holdInvoiceSchema>;
export type SalesReturnInput = z.infer<typeof salesReturnSchema>;
export type CreateCustomerInput = z.input<typeof createCustomerSchema>;
