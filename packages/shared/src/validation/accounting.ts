import { z } from 'zod';
import { uuidSchema } from './index.js';

export const createExpenseCategorySchema = z.object({
  code: z.string().trim().min(2).max(48).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  nameUr: z.string().trim().max(120).optional().nullable(),
});

export const expensePaymentMethodEnum = z.enum(['CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_WALLET']);

export const createExpenseSchema = z.object({
  categoryId: uuidSchema,
  cashAccountId: uuidSchema.optional().nullable(),
  expenseType: z.enum(['DAILY', 'MONTHLY', 'ONE_TIME', 'RECURRING']).default('ONE_TIME'),
  paymentMethod: expensePaymentMethodEnum.default('CASH'),
  amount: z.coerce.number().positive(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().min(3).max(500),
  receiptUrl: z.string().trim().max(500).optional().nullable(),
  approvalStatus: z.enum(['PENDING', 'APPROVED']).default('APPROVED'),
  idempotencyKey: uuidSchema,
});

export const approveExpenseSchema = z.object({
  action: z.enum(['APPROVED', 'REJECTED']),
  cashAccountId: uuidSchema.optional().nullable(),
  paymentMethod: expensePaymentMethodEnum.optional(),
});

export const createRecurringExpenseSchema = z.object({
  categoryId: uuidSchema,
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(500).optional().nullable(),
  paymentMethod: expensePaymentMethodEnum.default('CASH'),
  amount: z.coerce.number().positive(),
  frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const createCashAccountSchema = z.object({
  name: z.string().trim().min(2).max(120),
  accountType: z.enum(['CASH_DRAWER', 'PETTY_CASH', 'BANK_ACCOUNT']),
  bankName: z.string().trim().max(120).optional().nullable(),
  accountNumber: z.string().trim().max(64).optional().nullable(),
  openingBalance: z.coerce.number().min(0).default(0),
});

export const cashTransferSchema = z.object({
  fromAccountId: uuidSchema,
  toAccountId: uuidSchema,
  amount: z.coerce.number().positive(),
  description: z.string().trim().min(3).max(300),
  referenceNo: z.string().trim().max(100).optional(),
  idempotencyKey: uuidSchema,
});

export const cashAdjustmentSchema = z.object({
  cashAccountId: uuidSchema,
  direction: z.enum(['IN', 'OUT']),
  amount: z.coerce.number().positive(),
  reason: z.string().trim().min(3).max(300),
  idempotencyKey: uuidSchema,
});

export const otherIncomeSchema = z.object({
  cashAccountId: uuidSchema.optional().nullable(),
  paymentMethod: expensePaymentMethodEnum.default('CASH'),
  amount: z.coerce.number().positive(),
  entryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  description: z.string().trim().min(3).max(300),
  idempotencyKey: uuidSchema,
});

export const createAccountSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(150),
  accountType: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
});

export const createJournalEntrySchema = z.object({
  entryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  description: z.string().trim().min(3).max(400),
  lines: z
    .array(
      z.object({
        accountId: uuidSchema,
        debit: z.coerce.number().min(0).default(0),
        credit: z.coerce.number().min(0).default(0),
        memo: z.string().trim().max(255).optional(),
      }),
    )
    .min(2),
});

export type CreateExpenseCategoryInput = z.input<typeof createExpenseCategorySchema>;
export type CreateExpenseInput = z.input<typeof createExpenseSchema>;
export type ApproveExpenseInput = z.input<typeof approveExpenseSchema>;
export type CreateRecurringExpenseInput = z.input<typeof createRecurringExpenseSchema>;
export type CreateCashAccountInput = z.input<typeof createCashAccountSchema>;
export type CashTransferInput = z.input<typeof cashTransferSchema>;
export type CashAdjustmentInput = z.input<typeof cashAdjustmentSchema>;
export type OtherIncomeInput = z.input<typeof otherIncomeSchema>;
export type CreateAccountInput = z.input<typeof createAccountSchema>;
export type CreateJournalEntryInput = z.input<typeof createJournalEntrySchema>;
