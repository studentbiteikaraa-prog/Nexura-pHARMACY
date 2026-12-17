import crypto from 'node:crypto';
import type {
  ApproveExpenseInput,
  CashAccountDto,
  CashAdjustmentInput,
  CashBookEntryDto,
  CashTransferInput,
  ChartAccountDto,
  CreateAccountInput,
  CreateCashAccountInput,
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  CreateJournalEntryInput,
  CreateRecurringExpenseInput,
  DailyCashSummaryDto,
  ExpenseCategoryDto,
  ExpenseDto,
  FinancialReportsOverviewDto,
  JournalEntryDto,
  OtherIncomeInput,
  ProfitAndLossReportDto,
  RecurringExpenseDto,
} from '@pharmacy-erp/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';
import { recordAuditLog } from './audit.service.js';
import type { ActorContext } from './inventory.service.js';

function toNum(v: Prisma.Decimal | number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const DEFAULT_EXPENSE_CATEGORIES = [
  { code: 'RENT', name: 'Shop Rent', nameUr: 'دکان کا کرایہ', isSystem: true },
  { code: 'ELECTRICITY', name: 'Electricity', nameUr: 'بجلی کا بل', isSystem: true },
  { code: 'GAS', name: 'Gas', nameUr: 'گیس کا بل', isSystem: true },
  { code: 'INTERNET', name: 'Internet', nameUr: 'انٹرنیٹ', isSystem: true },
  { code: 'WATER', name: 'Water', nameUr: 'پانی کا بل', isSystem: true },
  { code: 'MAINTENANCE', name: 'Maintenance', nameUr: 'مرمت و دیکھ بھال', isSystem: true },
  { code: 'TRANSPORTATION', name: 'Transportation', nameUr: 'نقل و حمل', isSystem: true },
  { code: 'PAYROLL', name: 'Staff Salaries', nameUr: 'عملے کی تنخواہیں', isSystem: true },
  { code: 'OFFICE_SUPPLIES', name: 'Office Supplies', nameUr: 'دفتری سامان', isSystem: true },
  { code: 'MARKETING', name: 'Marketing', nameUr: 'تشہیر', isSystem: true },
  { code: 'CLEANING', name: 'Cleaning', nameUr: 'صفائی ستھرائی', isSystem: true },
  { code: 'MISCELLANEOUS', name: 'Miscellaneous', nameUr: 'متفرق اخراجات', isSystem: true },
] as const;

export const DEFAULT_CHART_OF_ACCOUNTS = [
  { code: '1010', name: 'Cash in Hand', accountType: 'ASSET' },
  { code: '1020', name: 'Bank Accounts', accountType: 'ASSET' },
  { code: '1100', name: 'Accounts Receivable', accountType: 'ASSET' },
  { code: '1200', name: 'Medicine Inventory', accountType: 'ASSET' },
  { code: '2010', name: 'Accounts Payable', accountType: 'LIABILITY' },
  { code: '2100', name: 'Salaries Payable', accountType: 'LIABILITY' },
  { code: '3010', name: 'Owner Equity & Opening Balances', accountType: 'EQUITY' },
  { code: '4010', name: 'Pharmacy Sales Revenue', accountType: 'REVENUE' },
  { code: '4020', name: 'Sales Discounts & Returns', accountType: 'REVENUE' },
  { code: '4090', name: 'Other Income', accountType: 'REVENUE' },
  { code: '5010', name: 'Cost of Goods Sold (COGS)', accountType: 'EXPENSE' },
  { code: '5100', name: 'Operating Expenses', accountType: 'EXPENSE' },
  { code: '5200', name: 'Staff Salaries & Payroll Expense', accountType: 'EXPENSE' },
] as const;

export async function ensureChartOfAccountsTx(
  tx: Prisma.TransactionClient | PrismaClient,
  branchId: string,
) {
  const client = tx as unknown as {
    account?: PrismaClient['account'];
  };
  if (!client.account?.findMany) return [];

  const existing = await client.account.findMany({ where: { branchId } });
  const existingCodes = new Set(existing.map((a) => a.code));

  for (const def of DEFAULT_CHART_OF_ACCOUNTS) {
    if (!existingCodes.has(def.code)) {
      const created = await client.account.create({
        data: {
          branchId,
          code: def.code,
          name: def.name,
          accountType: def.accountType,
          isSystem: true,
          isActive: true,
        },
      });
      existing.push(created);
    }
  }
  return existing;
}

export interface JournalLineInputSpec {
  accountId?: string;
  accountCode?: string;
  debit: number;
  credit: number;
  memo?: string;
}

export async function postJournalEntryTx(
  tx: Prisma.TransactionClient | PrismaClient,
  params: {
    branchId: string;
    userId: string;
    entryDate?: Date;
    sourceType: string;
    sourceId: string;
    description: string;
    lines: JournalLineInputSpec[];
  },
) {
  const client = tx as unknown as {
    account?: PrismaClient['account'];
    journalEntry?: PrismaClient['journalEntry'];
    journalLine?: PrismaClient['journalLine'];
  };
  // Gracefully skip automatic journal posting only when an older isolated test mock omits accounting delegates
  if (!client.journalEntry?.create || !client.account?.findMany || !client.journalLine?.create) {
    return null;
  }

  const validLines = params.lines.filter((l) => l.debit > 0 || l.credit > 0);
  if (validLines.length < 2) {
    throw new ApiError(400, 'INVALID_JOURNAL_LINES', 'Journal entry requires at least two lines');
  }

  const totalDebit = round2(validLines.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(validLines.reduce((s, l) => s + l.credit, 0));
  if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) >= 0.01) {
    throw new ApiError(
      400,
      'UNBALANCED_JOURNAL_ENTRY',
      `Journal entry is unbalanced (Debit: ${totalDebit}, Credit: ${totalCredit})`,
    );
  }

  const accounts = await ensureChartOfAccountsTx(tx, params.branchId);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const byCode = new Map(accounts.map((a) => [a.code, a]));

  const resolvedLines: Array<{ accountId: string; debit: number; credit: number; memo?: string }> =
    [];
  for (const l of validLines) {
    const acc = l.accountId
      ? byId.get(l.accountId)
      : l.accountCode
        ? byCode.get(l.accountCode)
        : undefined;
    if (!acc) {
      throw new ApiError(
        404,
        'ACCOUNT_NOT_FOUND',
        `Chart of Accounts entry ${l.accountCode ?? l.accountId} not found`,
      );
    }
    resolvedLines.push({
      accountId: acc.id,
      debit: round2(l.debit),
      credit: round2(l.credit),
      memo: l.memo,
    });
  }

  const entryNo = `JE-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const entry = await client.journalEntry.create({
    data: {
      branchId: params.branchId,
      entryNo,
      entryDate: params.entryDate ?? new Date(),
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      description: params.description,
      totalDebit: new Prisma.Decimal(totalDebit),
      totalCredit: new Prisma.Decimal(totalCredit),
      createdById: params.userId,
    },
  });

  const createdLines = [];
  for (const rl of resolvedLines) {
    createdLines.push(
      await client.journalLine.create({
        data: {
          journalEntryId: entry.id,
          accountId: rl.accountId,
          debit: new Prisma.Decimal(rl.debit),
          credit: new Prisma.Decimal(rl.credit),
          memo: rl.memo ?? null,
        },
      }),
    );
  }

  return { entry, lines: createdLines };
}

async function ensureExpenseCategoriesSeeded(db: PrismaClient) {
  const existing = await db.expenseCategory.findMany({ orderBy: { name: 'asc' } });
  const existingCodes = new Set(existing.map((c) => c.code));
  for (const def of DEFAULT_EXPENSE_CATEGORIES) {
    if (!existingCodes.has(def.code)) {
      const created = await db.expenseCategory.create({
        data: {
          code: def.code,
          name: def.name,
          nameUr: def.nameUr,
          isSystem: def.isSystem,
        },
      });
      existing.push(created);
    }
  }
  return existing;
}

export async function listExpenseCategories(
  db: PrismaClient = defaultPrisma,
): Promise<ExpenseCategoryDto[]> {
  const rows = await ensureExpenseCategoriesSeeded(db);
  return rows.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    nameUr: c.nameUr,
    isSystem: c.isSystem,
  }));
}

export async function createExpenseCategory(
  input: CreateExpenseCategoryInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<ExpenseCategoryDto> {
  const existing = await db.expenseCategory.findFirst({ where: { code: input.code } });
  if (existing) {
    throw new ApiError(409, 'DUPLICATE_CATEGORY', `Category code ${input.code} already exists`);
  }

  const created = await db.expenseCategory.create({
    data: {
      code: input.code,
      name: input.name,
      nameUr: input.nameUr ?? null,
      isSystem: false,
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'EXPENSE_CATEGORY_CREATED',
      entityType: 'EXPENSE_CATEGORY',
      entityId: created.id,
      newValues: { code: created.code, name: created.name },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return {
    id: created.id,
    code: created.code,
    name: created.name,
    nameUr: created.nameUr,
    isSystem: created.isSystem,
  };
}

async function resolveAndDeductCashAccountTx(
  tx: Prisma.TransactionClient,
  params: {
    branchId: string;
    userId: string;
    cashAccountId?: string | null;
    paymentMethod: string;
    amountDec: Prisma.Decimal;
    direction: 'IN' | 'OUT';
    category: string;
    referenceType: string;
    referenceId: string;
    referenceNo?: string | null;
    description: string;
    entryDate?: Date;
  },
) {
  let acc = params.cashAccountId
    ? await tx.cashAccount.findFirst({
        where: { id: params.cashAccountId, branchId: params.branchId, isActive: true },
      })
    : await tx.cashAccount.findFirst({
        where: {
          branchId: params.branchId,
          accountType:
            params.paymentMethod === 'CASH' || params.paymentMethod === 'MOBILE_WALLET'
              ? 'CASH_DRAWER'
              : 'BANK_ACCOUNT',
          isActive: true,
        },
      });

  if (!acc && !params.cashAccountId) {
    const accountType =
      params.paymentMethod === 'CASH' || params.paymentMethod === 'MOBILE_WALLET'
        ? 'CASH_DRAWER'
        : 'BANK_ACCOUNT';
    acc = await tx.cashAccount.create({
      data: {
        branchId: params.branchId,
        name: accountType === 'CASH_DRAWER' ? 'Main Counter Cash' : 'Main Pharmacy Bank',
        accountType,
        openingBalance: new Prisma.Decimal(0),
        currentBalance: new Prisma.Decimal(0),
        isActive: true,
      },
    });
  }

  if (!acc) {
    throw new ApiError(404, 'CASH_ACCOUNT_NOT_FOUND', 'Target cash or bank account not found');
  }

  const nextBal =
    params.direction === 'IN'
      ? acc.currentBalance.add(params.amountDec)
      : acc.currentBalance.sub(params.amountDec);

  await tx.cashAccount.update({ where: { id: acc.id }, data: { currentBalance: nextBal } });

  if (acc.accountType === 'BANK_ACCOUNT') {
    await tx.bankTransaction.create({
      data: {
        branchId: params.branchId,
        cashAccountId: acc.id,
        direction: params.direction,
        category: params.category,
        amount: params.amountDec,
        balanceAfter: nextBal,
        bankRefNo: params.referenceNo ?? null,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        description: params.description,
        entryDate: params.entryDate ?? new Date(),
        createdById: params.userId,
      },
    });
  } else {
    await tx.cashTransaction.create({
      data: {
        branchId: params.branchId,
        cashAccountId: acc.id,
        direction: params.direction,
        category: params.category,
        amount: params.amountDec,
        balanceAfter: nextBal,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        description: params.description,
        entryDate: params.entryDate ?? new Date(),
        createdById: params.userId,
      },
    });
  }

  return acc;
}

function mapExpense(e: {
  id: string;
  categoryId: string;
  category: { code: string; name: string };
  cashAccountId: string | null;
  cashAccount: { name: string } | null;
  recurringExpenseId: string | null;
  expenseType: string;
  paymentMethod: string;
  amount: Prisma.Decimal;
  expenseDate: Date;
  description: string;
  receiptUrl: string | null;
  approvalStatus: string;
  approvedAt: Date | null;
  createdAt: Date;
}): ExpenseDto {
  return {
    id: e.id,
    categoryId: e.categoryId,
    categoryCode: e.category.code,
    categoryName: e.category.name,
    cashAccountId: e.cashAccountId,
    cashAccountName: e.cashAccount?.name ?? null,
    recurringExpenseId: e.recurringExpenseId,
    expenseType: e.expenseType,
    paymentMethod: e.paymentMethod,
    amount: toNum(e.amount),
    expenseDate: e.expenseDate.toISOString().slice(0, 10),
    description: e.description,
    receiptUrl: e.receiptUrl,
    approvalStatus: e.approvalStatus,
    approvedAt: e.approvedAt ? e.approvedAt.toISOString() : null,
    createdAt: e.createdAt.toISOString(),
  };
}

export async function listExpenses(
  branchId: string,
  filters: { from?: string; to?: string; categoryId?: string; approvalStatus?: string },
  db: PrismaClient = defaultPrisma,
): Promise<ExpenseDto[]> {
  const rows = await db.expense.findMany({
    where: {
      branchId,
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.approvalStatus ? { approvalStatus: filters.approvalStatus } : {}),
      ...(filters.from || filters.to
        ? {
            expenseDate: {
              ...(filters.from ? { gte: new Date(`${filters.from}T00:00:00.000Z`) } : {}),
              ...(filters.to ? { lte: new Date(`${filters.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    },
    include: {
      category: { select: { code: true, name: true } },
      cashAccount: { select: { name: true } },
    },
    orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
    take: 200,
  });

  return rows.map(mapExpense);
}

export async function createExpense(
  input: CreateExpenseInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<ExpenseDto> {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody as unknown as ExpenseDto;

  const category = await db.expenseCategory.findUnique({ where: { id: input.categoryId } });
  if (!category) {
    throw new ApiError(404, 'EXPENSE_CATEGORY_NOT_FOUND', 'Expense category not found');
  }
  if (category.code === 'PAYROLL') {
    throw new ApiError(
      400,
      'PAYROLL_CATEGORY_RESERVED',
      'Staff salaries must be posted through Payroll finalization to avoid double-counting',
    );
  }

  const approvalStatus = input.approvalStatus ?? 'APPROVED';
  const paymentMethod = input.paymentMethod ?? 'CASH';
  const expenseDateObj = new Date(`${input.expenseDate}T00:00:00.000Z`);
  const amountDec = new Prisma.Decimal(input.amount);

  const dto = await db.$transaction(async (tx) => {
    const expenseId = crypto.randomUUID();
    let paidAccount: { id: string; name: string; accountType: string } | null = null;

    if (approvalStatus === 'APPROVED') {
      paidAccount = await resolveAndDeductCashAccountTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        cashAccountId: input.cashAccountId ?? null,
        paymentMethod,
        amountDec,
        direction: 'OUT',
        category: 'EXPENSE',
        referenceType: 'EXPENSE',
        referenceId: expenseId,
        description: `${category.name}: ${input.description}`,
        entryDate: new Date(`${input.expenseDate}T12:00:00.000Z`),
      });
    }

    const created = await tx.expense.create({
      data: {
        id: expenseId,
        branchId: actor.branchId,
        categoryId: category.id,
        cashAccountId: paidAccount?.id ?? null,
        expenseType: input.expenseType ?? 'ONE_TIME',
        paymentMethod,
        amount: amountDec,
        expenseDate: expenseDateObj,
        description: input.description,
        receiptUrl: input.receiptUrl ?? null,
        approvalStatus,
        approvedById: approvalStatus === 'APPROVED' ? actor.userId : null,
        approvedAt: approvalStatus === 'APPROVED' ? new Date() : null,
        idempotencyKey: input.idempotencyKey,
        createdById: actor.userId,
      },
    });

    if (approvalStatus === 'APPROVED' && paidAccount) {
      const cashOrBankCode = paidAccount.accountType === 'BANK_ACCOUNT' ? '1020' : '1010';
      await postJournalEntryTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        entryDate: new Date(`${input.expenseDate}T12:00:00.000Z`),
        sourceType: 'EXPENSE',
        sourceId: created.id,
        description: `Operating expense (${category.name}): ${input.description}`,
        lines: [
          { accountCode: '5100', debit: input.amount, credit: 0, memo: category.name },
          { accountCode: cashOrBankCode, debit: 0, credit: input.amount, memo: paidAccount.name },
        ],
      });
    }

    const result = mapExpense({
      ...created,
      category: { code: category.code, name: category.name },
      cashAccount: paidAccount ? { name: paidAccount.name } : null,
    });

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'EXPENSE_CREATE',
        requestHash: created.id,
        responseCode: 201,
        responseBody: result as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'EXPENSE_CREATED',
        entityType: 'EXPENSE',
        entityId: created.id,
        newValues: result as unknown as Record<string, unknown>,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return result;
  });

  return dto;
}

export async function approveExpense(
  expenseId: string,
  input: ApproveExpenseInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<ExpenseDto> {
  const dto = await db.$transaction(async (tx) => {
    const exp = await tx.expense.findFirst({
      where: { id: expenseId, branchId: actor.branchId },
      include: { category: true, cashAccount: true },
    });
    if (!exp) throw new ApiError(404, 'EXPENSE_NOT_FOUND', 'Expense not found');
    if (exp.approvalStatus !== 'PENDING') {
      throw new ApiError(
        400,
        'EXPENSE_ALREADY_PROCESSED',
        `Expense is already ${exp.approvalStatus}`,
      );
    }

    if (input.action === 'REJECTED') {
      const updated = await tx.expense.update({
        where: { id: exp.id },
        data: { approvalStatus: 'REJECTED', approvedById: actor.userId, approvedAt: new Date() },
      });
      await recordAuditLog(
        {
          branchId: actor.branchId,
          userId: actor.userId,
          action: 'EXPENSE_REJECTED',
          entityType: 'EXPENSE',
          entityId: exp.id,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx as unknown as PrismaClient,
      );
      return mapExpense({ ...updated, category: exp.category, cashAccount: exp.cashAccount });
    }

    const method = input.paymentMethod ?? exp.paymentMethod;
    const paidAccount = await resolveAndDeductCashAccountTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      cashAccountId: input.cashAccountId ?? exp.cashAccountId ?? null,
      paymentMethod: method,
      amountDec: exp.amount,
      direction: 'OUT',
      category: 'EXPENSE',
      referenceType: 'EXPENSE',
      referenceId: exp.id,
      description: `${exp.category.name}: ${exp.description}`,
      entryDate: new Date(`${exp.expenseDate.toISOString().slice(0, 10)}T12:00:00.000Z`),
    });

    const updated = await tx.expense.update({
      where: { id: exp.id },
      data: {
        approvalStatus: 'APPROVED',
        paymentMethod: method,
        cashAccountId: paidAccount.id,
        approvedById: actor.userId,
        approvedAt: new Date(),
      },
    });

    const cashOrBankCode = paidAccount.accountType === 'BANK_ACCOUNT' ? '1020' : '1010';
    await postJournalEntryTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      entryDate: new Date(`${exp.expenseDate.toISOString().slice(0, 10)}T12:00:00.000Z`),
      sourceType: 'EXPENSE',
      sourceId: exp.id,
      description: `Approved recurring/pending expense (${exp.category.name}): ${exp.description}`,
      lines: [
        { accountCode: '5100', debit: toNum(exp.amount), credit: 0, memo: exp.category.name },
        {
          accountCode: cashOrBankCode,
          debit: 0,
          credit: toNum(exp.amount),
          memo: paidAccount.name,
        },
      ],
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'EXPENSE_APPROVED',
        entityType: 'EXPENSE',
        entityId: exp.id,
        newValues: { amount: toNum(exp.amount), cashAccountId: paidAccount.id },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return mapExpense({ ...updated, category: exp.category, cashAccount: paidAccount });
  });

  return dto;
}

function advanceDueDate(d: Date, frequency: string): Date {
  const next = new Date(d.getTime());
  if (frequency === 'DAILY') next.setUTCDate(next.getUTCDate() + 1);
  else if (frequency === 'WEEKLY') next.setUTCDate(next.getUTCDate() + 7);
  else if (frequency === 'MONTHLY') next.setUTCMonth(next.getUTCMonth() + 1);
  else if (frequency === 'QUARTERLY') next.setUTCMonth(next.getUTCMonth() + 3);
  else if (frequency === 'YEARLY') next.setUTCFullYear(next.getUTCFullYear() + 1);
  return next;
}

export async function listRecurringExpenses(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<RecurringExpenseDto[]> {
  const rows = await db.recurringExpense.findMany({
    where: { branchId },
    include: { category: { select: { name: true } } },
    orderBy: { nextDueDate: 'asc' },
  });

  return rows.map((r) => ({
    id: r.id,
    categoryId: r.categoryId,
    categoryName: r.category.name,
    title: r.title,
    description: r.description,
    paymentMethod: r.paymentMethod,
    amount: toNum(r.amount),
    frequency: r.frequency,
    nextDueDate: r.nextDueDate.toISOString().slice(0, 10),
    lastGeneratedAt: r.lastGeneratedAt ? r.lastGeneratedAt.toISOString() : null,
    isActive: r.isActive,
  }));
}

export async function createRecurringExpense(
  input: CreateRecurringExpenseInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<RecurringExpenseDto> {
  const cat = await db.expenseCategory.findUnique({ where: { id: input.categoryId } });
  if (!cat) throw new ApiError(404, 'EXPENSE_CATEGORY_NOT_FOUND', 'Expense category not found');
  if (cat.code === 'PAYROLL') {
    throw new ApiError(
      400,
      'PAYROLL_CATEGORY_RESERVED',
      'Payroll cannot be scheduled as recurring expense',
    );
  }

  const created = await db.recurringExpense.create({
    data: {
      branchId: actor.branchId,
      categoryId: cat.id,
      title: input.title,
      description: input.description ?? null,
      paymentMethod: input.paymentMethod ?? 'CASH',
      amount: new Prisma.Decimal(input.amount),
      frequency: input.frequency,
      nextDueDate: new Date(`${input.nextDueDate}T00:00:00.000Z`),
      isActive: true,
    },
  });

  return {
    id: created.id,
    categoryId: created.categoryId,
    categoryName: cat.name,
    title: created.title,
    description: created.description,
    paymentMethod: created.paymentMethod,
    amount: toNum(created.amount),
    frequency: created.frequency,
    nextDueDate: created.nextDueDate.toISOString().slice(0, 10),
    lastGeneratedAt: null,
    isActive: created.isActive,
  };
}

export async function generateDueRecurringExpenses(
  asOfDateStr: string,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<ExpenseDto[]> {
  const asOfDate = new Date(`${asOfDateStr}T23:59:59.999Z`);
  const generated: ExpenseDto[] = [];

  await db.$transaction(async (tx) => {
    const schedules = await tx.recurringExpense.findMany({
      where: { branchId: actor.branchId, isActive: true, nextDueDate: { lte: asOfDate } },
      include: { category: { select: { code: true, name: true } } },
    });

    for (const sched of schedules) {
      let due = new Date(sched.nextDueDate.getTime());
      let safety = 0;
      while (due <= asOfDate && safety < 12) {
        safety += 1;
        const dueDateOnly = new Date(`${due.toISOString().slice(0, 10)}T00:00:00.000Z`);
        const dup = await tx.expense.findFirst({
          where: { recurringExpenseId: sched.id, expenseDate: dueDateOnly },
        });
        if (!dup) {
          // Generated as PENDING with cashAccountId=null so cash is NEVER paid automatically merely from schedule
          const exp = await tx.expense.create({
            data: {
              branchId: actor.branchId,
              categoryId: sched.categoryId,
              cashAccountId: null,
              recurringExpenseId: sched.id,
              expenseType: 'RECURRING',
              paymentMethod: sched.paymentMethod,
              amount: sched.amount,
              expenseDate: dueDateOnly,
              description: sched.description
                ? `${sched.title} — ${sched.description}`
                : sched.title,
              approvalStatus: 'PENDING',
              idempotencyKey: crypto.randomUUID(),
              createdById: actor.userId,
            },
          });
          generated.push(
            mapExpense({
              ...exp,
              category: sched.category,
              cashAccount: null,
            }),
          );
        }
        due = advanceDueDate(due, sched.frequency);
      }

      await tx.recurringExpense.update({
        where: { id: sched.id },
        data: { nextDueDate: due, lastGeneratedAt: new Date() },
      });
    }
  });

  return generated;
}

export async function listCashAccounts(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<CashAccountDto[]> {
  const rows = await db.cashAccount.findMany({
    where: { branchId },
    orderBy: { name: 'asc' },
  });
  return rows.map((a) => ({
    id: a.id,
    name: a.name,
    accountType: a.accountType,
    bankName: a.bankName,
    accountNumber: a.accountNumber,
    openingBalance: toNum(a.openingBalance),
    currentBalance: toNum(a.currentBalance),
    isActive: a.isActive,
  }));
}

export async function createCashAccount(
  input: CreateCashAccountInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<CashAccountDto> {
  const existing = await db.cashAccount.findFirst({
    where: { branchId: actor.branchId, name: input.name },
  });
  if (existing) {
    throw new ApiError(409, 'DUPLICATE_ACCOUNT', `Account "${input.name}" already exists`);
  }

  const openingDec = new Prisma.Decimal(input.openingBalance ?? 0);

  const created = await db.$transaction(async (tx) => {
    const acc = await tx.cashAccount.create({
      data: {
        branchId: actor.branchId,
        name: input.name,
        accountType: input.accountType,
        bankName: input.bankName ?? null,
        accountNumber: input.accountNumber ?? null,
        openingBalance: openingDec,
        currentBalance: openingDec,
        isActive: true,
      },
    });

    if (openingDec.gt(0)) {
      if (acc.accountType === 'BANK_ACCOUNT') {
        await tx.bankTransaction.create({
          data: {
            branchId: actor.branchId,
            cashAccountId: acc.id,
            direction: 'IN',
            category: 'OPENING_BALANCE',
            amount: openingDec,
            balanceAfter: openingDec,
            referenceType: 'OPENING_BALANCE',
            referenceId: acc.id,
            description: `Opening balance — ${acc.name}`,
            createdById: actor.userId,
          },
        });
      } else {
        await tx.cashTransaction.create({
          data: {
            branchId: actor.branchId,
            cashAccountId: acc.id,
            direction: 'IN',
            category: 'OPENING_BALANCE',
            amount: openingDec,
            balanceAfter: openingDec,
            referenceType: 'OPENING_BALANCE',
            referenceId: acc.id,
            description: `Opening balance — ${acc.name}`,
            createdById: actor.userId,
          },
        });
      }

      await postJournalEntryTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        sourceType: 'OPENING_BALANCE',
        sourceId: acc.id,
        description: `Opening balance for ${acc.name}`,
        lines: [
          {
            accountCode: acc.accountType === 'BANK_ACCOUNT' ? '1020' : '1010',
            debit: toNum(openingDec),
            credit: 0,
            memo: acc.name,
          },
          { accountCode: '3010', debit: 0, credit: toNum(openingDec), memo: 'Opening Equity' },
        ],
      });
    }

    return acc;
  });

  return {
    id: created.id,
    name: created.name,
    accountType: created.accountType,
    bankName: created.bankName,
    accountNumber: created.accountNumber,
    openingBalance: toNum(created.openingBalance),
    currentBalance: toNum(created.currentBalance),
    isActive: created.isActive,
  };
}

export async function recordCashTransfer(
  input: CashTransferInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  if (input.fromAccountId === input.toAccountId) {
    throw new ApiError(400, 'SAME_ACCOUNT_TRANSFER', 'Source and destination accounts must differ');
  }
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody;

  const result = await db.$transaction(async (tx) => {
    const transferId = crypto.randomUUID();
    const amountDec = new Prisma.Decimal(input.amount);

    const fromAcc = await resolveAndDeductCashAccountTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      cashAccountId: input.fromAccountId,
      paymentMethod: 'CASH',
      amountDec,
      direction: 'OUT',
      category: 'CASH_TRANSFER',
      referenceType: 'CASH_TRANSFER',
      referenceId: transferId,
      referenceNo: input.referenceNo ?? null,
      description: `Transfer out: ${input.description}`,
    });

    const toAcc = await resolveAndDeductCashAccountTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      cashAccountId: input.toAccountId,
      paymentMethod: 'CASH',
      amountDec,
      direction: 'IN',
      category: 'CASH_TRANSFER',
      referenceType: 'CASH_TRANSFER',
      referenceId: transferId,
      referenceNo: input.referenceNo ?? null,
      description: `Transfer in: ${input.description}`,
    });

    await postJournalEntryTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      sourceType: 'CASH_TRANSFER',
      sourceId: transferId,
      description: `Cash/Bank transfer (${fromAcc.name} -> ${toAcc.name}): ${input.description}`,
      lines: [
        {
          accountCode: toAcc.accountType === 'BANK_ACCOUNT' ? '1020' : '1010',
          debit: input.amount,
          credit: 0,
          memo: toAcc.name,
        },
        {
          accountCode: fromAcc.accountType === 'BANK_ACCOUNT' ? '1020' : '1010',
          debit: 0,
          credit: input.amount,
          memo: fromAcc.name,
        },
      ],
    });

    const payload = {
      transferId,
      fromAccountId: fromAcc.id,
      toAccountId: toAcc.id,
      amount: input.amount,
    };

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'CASH_TRANSFER',
        requestHash: transferId,
        responseCode: 201,
        responseBody: payload,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'CASH_TRANSFER_RECORDED',
        entityType: 'CASH_ACCOUNT',
        entityId: transferId,
        newValues: payload,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return payload;
  });

  return result;
}

export async function recordCashAdjustment(
  input: CashAdjustmentInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody;

  const result = await db.$transaction(async (tx) => {
    const adjId = crypto.randomUUID();
    const amountDec = new Prisma.Decimal(input.amount);
    const acc = await resolveAndDeductCashAccountTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      cashAccountId: input.cashAccountId,
      paymentMethod: 'CASH',
      amountDec,
      direction: input.direction,
      category: 'CASH_ADJUSTMENT',
      referenceType: 'CASH_ADJUSTMENT',
      referenceId: adjId,
      description: `Adjustment (${input.direction}): ${input.reason}`,
    });

    const cashCode = acc.accountType === 'BANK_ACCOUNT' ? '1020' : '1010';
    await postJournalEntryTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      sourceType: 'CASH_ADJUSTMENT',
      sourceId: adjId,
      description: `Cash adjustment (${input.direction}): ${input.reason}`,
      lines:
        input.direction === 'IN'
          ? [
              { accountCode: cashCode, debit: input.amount, credit: 0, memo: acc.name },
              {
                accountCode: '4090',
                debit: 0,
                credit: input.amount,
                memo: 'Cash overage / adjustment',
              },
            ]
          : [
              {
                accountCode: '5100',
                debit: input.amount,
                credit: 0,
                memo: 'Cash shortage / adjustment',
              },
              { accountCode: cashCode, debit: 0, credit: input.amount, memo: acc.name },
            ],
    });

    const payload = {
      adjustmentId: adjId,
      cashAccountId: acc.id,
      direction: input.direction,
      amount: input.amount,
    };
    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'CASH_ADJUSTMENT',
        requestHash: adjId,
        responseCode: 201,
        responseBody: payload,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'CASH_ADJUSTMENT_RECORDED',
        entityType: 'CASH_ACCOUNT',
        entityId: acc.id,
        newValues: payload,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return payload;
  });

  return result;
}

export async function recordOtherIncome(
  input: OtherIncomeInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody;

  const result = await db.$transaction(async (tx) => {
    const incomeId = crypto.randomUUID();
    const entryDate = input.entryDate ? new Date(`${input.entryDate}T12:00:00.000Z`) : new Date();
    const acc = await resolveAndDeductCashAccountTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      cashAccountId: input.cashAccountId ?? null,
      paymentMethod: input.paymentMethod ?? 'CASH',
      amountDec: new Prisma.Decimal(input.amount),
      direction: 'IN',
      category: 'OTHER_INCOME',
      referenceType: 'OTHER_INCOME',
      referenceId: incomeId,
      description: input.description,
      entryDate,
    });

    await postJournalEntryTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      entryDate,
      sourceType: 'OTHER_INCOME',
      sourceId: incomeId,
      description: `Other income: ${input.description}`,
      lines: [
        {
          accountCode: acc.accountType === 'BANK_ACCOUNT' ? '1020' : '1010',
          debit: input.amount,
          credit: 0,
          memo: acc.name,
        },
        { accountCode: '4090', debit: 0, credit: input.amount, memo: input.description },
      ],
    });

    const payload = { incomeId, cashAccountId: acc.id, amount: input.amount };
    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'OTHER_INCOME',
        requestHash: incomeId,
        responseCode: 201,
        responseBody: payload,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    return payload;
  });

  return result;
}

export async function getCashAndBankBook(
  branchId: string,
  filters: {
    from?: string;
    to?: string;
    cashAccountId?: string;
    bookType?: 'ALL' | 'CASH' | 'BANK';
  },
  db: PrismaClient = defaultPrisma,
): Promise<CashBookEntryDto[]> {
  const dateFilter =
    filters.from || filters.to
      ? {
          entryDate: {
            ...(filters.from ? { gte: new Date(`${filters.from}T00:00:00.000Z`) } : {}),
            ...(filters.to ? { lte: new Date(`${filters.to}T23:59:59.999Z`) } : {}),
          },
        }
      : {};

  const accounts = await db.cashAccount.findMany({ where: { branchId } });
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));

  const entries: CashBookEntryDto[] = [];

  if (filters.bookType !== 'BANK') {
    const cashRows = await db.cashTransaction.findMany({
      where: {
        branchId,
        ...(filters.cashAccountId ? { cashAccountId: filters.cashAccountId } : {}),
        ...dateFilter,
      },
      orderBy: { entryDate: 'desc' },
      take: 250,
    });
    for (const c of cashRows) {
      entries.push({
        id: c.id,
        bookType: 'CASH',
        cashAccountId: c.cashAccountId,
        accountName: accMap.get(c.cashAccountId) ?? 'Cash',
        direction: c.direction,
        category: c.category,
        amount: toNum(c.amount),
        balanceAfter: toNum(c.balanceAfter),
        referenceType: c.referenceType,
        referenceId: c.referenceId,
        bankRefNo: null,
        reconciled: true,
        description: c.description,
        entryDate: c.entryDate.toISOString(),
      });
    }
  }

  if (filters.bookType !== 'CASH') {
    const bankRows = await db.bankTransaction.findMany({
      where: {
        branchId,
        ...(filters.cashAccountId ? { cashAccountId: filters.cashAccountId } : {}),
        ...dateFilter,
      },
      orderBy: { entryDate: 'desc' },
      take: 250,
    });
    for (const b of bankRows) {
      entries.push({
        id: b.id,
        bookType: 'BANK',
        cashAccountId: b.cashAccountId,
        accountName: accMap.get(b.cashAccountId) ?? 'Bank',
        direction: b.direction,
        category: b.category,
        amount: toNum(b.amount),
        balanceAfter: toNum(b.balanceAfter),
        referenceType: b.referenceType,
        referenceId: b.referenceId,
        bankRefNo: b.bankRefNo,
        reconciled: b.reconciled,
        description: b.description,
        entryDate: b.entryDate.toISOString(),
      });
    }
  }

  entries.sort((a, b) => new Date(b.entryDate).getTime() - new Date(a.entryDate).getTime());
  return entries;
}

export async function getDailyCashSummary(
  branchId: string,
  dateStr: string,
  db: PrismaClient = defaultPrisma,
): Promise<DailyCashSummaryDto> {
  const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
  const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);

  const accounts = await db.cashAccount.findMany({ where: { branchId } });
  const cashTx = await db.cashTransaction.findMany({ where: { branchId } });
  const bankTx = await db.bankTransaction.findMany({ where: { branchId } });
  const allTx = [...cashTx, ...bankTx];

  const accountSummaries = accounts.map((acc) => {
    const accTx = allTx.filter((t) => t.cashAccountId === acc.id);
    const beforeDayNet = accTx
      .filter((t) => t.entryDate < dayStart && t.category !== 'OPENING_BALANCE')
      .reduce((s, t) => s + (t.direction === 'IN' ? toNum(t.amount) : -toNum(t.amount)), 0);

    const openingBalance = round2(toNum(acc.openingBalance) + beforeDayNet);
    const dayTx = accTx.filter(
      (t) => t.entryDate >= dayStart && t.entryDate <= dayEnd && t.category !== 'OPENING_BALANCE',
    );
    const receipts = round2(
      dayTx.filter((t) => t.direction === 'IN').reduce((s, t) => s + toNum(t.amount), 0),
    );
    const payments = round2(
      dayTx.filter((t) => t.direction === 'OUT').reduce((s, t) => s + toNum(t.amount), 0),
    );
    const closingBalance = round2(openingBalance + receipts - payments);

    return {
      accountId: acc.id,
      name: acc.name,
      accountType: acc.accountType,
      openingBalance,
      receipts,
      payments,
      closingBalance,
    };
  });

  return {
    date: dateStr,
    openingBalance: round2(accountSummaries.reduce((s, a) => s + a.openingBalance, 0)),
    totalReceipts: round2(accountSummaries.reduce((s, a) => s + a.receipts, 0)),
    totalPayments: round2(accountSummaries.reduce((s, a) => s + a.payments, 0)),
    closingBalance: round2(accountSummaries.reduce((s, a) => s + a.closingBalance, 0)),
    accounts: accountSummaries,
  };
}

export async function listChartOfAccounts(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<ChartAccountDto[]> {
  const accounts = await ensureChartOfAccountsTx(db, branchId);
  const lines = await db.journalLine.findMany({
    where: { journalEntry: { branchId } },
  });

  const totals = new Map<string, { debit: number; credit: number }>();
  for (const l of lines) {
    const prev = totals.get(l.accountId) ?? { debit: 0, credit: 0 };
    prev.debit += toNum(l.debit);
    prev.credit += toNum(l.credit);
    totals.set(l.accountId, prev);
  }

  return accounts
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((a) => {
      const t = totals.get(a.id) ?? { debit: 0, credit: 0 };
      const debit = round2(t.debit);
      const credit = round2(t.credit);
      const isDebitNormal = a.accountType === 'ASSET' || a.accountType === 'EXPENSE';
      const balance = round2(isDebitNormal ? debit - credit : credit - debit);
      return {
        id: a.id,
        code: a.code,
        name: a.name,
        accountType: a.accountType,
        isSystem: a.isSystem,
        isActive: a.isActive,
        totalDebit: debit,
        totalCredit: credit,
        balance,
      };
    });
}

export async function createChartAccount(
  input: CreateAccountInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<ChartAccountDto> {
  await ensureChartOfAccountsTx(db, actor.branchId);
  const existing = await db.account.findFirst({
    where: { branchId: actor.branchId, code: input.code },
  });
  if (existing) {
    throw new ApiError(409, 'DUPLICATE_ACCOUNT_CODE', `Account code ${input.code} already exists`);
  }
  const created = await db.account.create({
    data: {
      branchId: actor.branchId,
      code: input.code,
      name: input.name,
      accountType: input.accountType,
      isSystem: false,
      isActive: true,
    },
  });
  return {
    id: created.id,
    code: created.code,
    name: created.name,
    accountType: created.accountType,
    isSystem: created.isSystem,
    isActive: created.isActive,
    totalDebit: 0,
    totalCredit: 0,
    balance: 0,
  };
}

export async function listJournalEntries(
  branchId: string,
  filters: { from?: string; to?: string; sourceType?: string },
  db: PrismaClient = defaultPrisma,
): Promise<JournalEntryDto[]> {
  const rows = await db.journalEntry.findMany({
    where: {
      branchId,
      ...(filters.sourceType ? { sourceType: filters.sourceType } : {}),
      ...(filters.from || filters.to
        ? {
            entryDate: {
              ...(filters.from ? { gte: new Date(`${filters.from}T00:00:00.000Z`) } : {}),
              ...(filters.to ? { lte: new Date(`${filters.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    },
    include: {
      lines: {
        include: { account: { select: { code: true, name: true } } },
      },
    },
    orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
    take: 200,
  });

  return rows.map((e) => ({
    id: e.id,
    entryNo: e.entryNo,
    entryDate: e.entryDate.toISOString(),
    sourceType: e.sourceType,
    sourceId: e.sourceId,
    description: e.description,
    totalDebit: toNum(e.totalDebit),
    totalCredit: toNum(e.totalCredit),
    lines: e.lines.map((l) => ({
      id: l.id,
      accountId: l.accountId,
      accountCode: l.account.code,
      accountName: l.account.name,
      debit: toNum(l.debit),
      credit: toNum(l.credit),
      memo: l.memo,
    })),
  }));
}

export async function createManualJournalEntry(
  input: CreateJournalEntryInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const manualId = crypto.randomUUID();
  const entryDate = input.entryDate ? new Date(`${input.entryDate}T12:00:00.000Z`) : new Date();

  const res = await db.$transaction(async (tx) => {
    return postJournalEntryTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      entryDate,
      sourceType: 'MANUAL',
      sourceId: manualId,
      description: input.description,
      lines: input.lines.map((l) => ({
        accountId: l.accountId,
        debit: l.debit ?? 0,
        credit: l.credit ?? 0,
        memo: l.memo,
      })),
    });
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'MANUAL_JOURNAL_POSTED',
      entityType: 'JOURNAL_ENTRY',
      entityId: res?.entry.id ?? null,
      newValues: { description: input.description },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return res;
}

export async function getProfitAndLoss(
  branchId: string,
  fromStr: string,
  toStr: string,
  db: PrismaClient = defaultPrisma,
): Promise<ProfitAndLossReportDto> {
  const start = new Date(`${fromStr}T00:00:00.000Z`);
  const end = new Date(`${toStr}T23:59:59.999Z`);

  const sales = await db.sale.findMany({
    where: {
      branchId,
      saleDate: { gte: start, lte: end },
      status: { in: ['COMPLETED', 'PARTIALLY_RETURNED', 'FULLY_RETURNED'] },
    },
    include: {
      items: { include: { batches: true } },
    },
  });

  const saleReturns = await db.saleReturn.findMany({
    where: { branchId, createdAt: { gte: start, lte: end } },
    include: {
      items: {
        include: {
          saleItem: { include: { batches: true } },
        },
      },
    },
  });

  const grossSales = round2(sales.reduce((s, row) => s + toNum(row.subtotal), 0));
  const salesDiscounts = round2(sales.reduce((s, row) => s + toNum(row.discount), 0));
  const salesReturnsAmt = round2(saleReturns.reduce((s, r) => s + toNum(r.totalRefund), 0));
  const netSales = round2(grossSales - salesReturnsAmt - salesDiscounts);

  const cogs = round2(
    sales.reduce(
      (s, row) =>
        s +
        row.items.reduce(
          (is, item) => is + item.batches.reduce((bs, b) => bs + toNum(b.totalCost), 0),
          0,
        ),
      0,
    ),
  );

  const returnedCogs = round2(
    saleReturns.reduce(
      (s, sr) =>
        s +
        sr.items.reduce((is, ri) => {
          if (!ri.restocked) return is;
          const batchSlice = ri.saleItem.batches.find((b) => b.batchId === ri.batchId);
          const unitCost = batchSlice ? toNum(batchSlice.unitCost) : 0;
          return is + ri.quantityBase * unitCost;
        }, 0),
      0,
    ),
  );

  const netCogs = round2(Math.max(0, cogs - returnedCogs));
  const grossProfit = round2(netSales - netCogs);

  const approvedExpenses = await db.expense.findMany({
    where: {
      branchId,
      approvalStatus: 'APPROVED',
      expenseDate: { gte: start, lte: end },
    },
    include: { category: { select: { code: true, name: true } } },
  });

  const operatingMap = new Map<string, number>();
  let operatingExpenses = 0;
  let payrollFromExpense = 0;

  for (const exp of approvedExpenses) {
    const amt = toNum(exp.amount);
    if (exp.category.code === 'PAYROLL') {
      payrollFromExpense += amt;
    } else {
      operatingExpenses += amt;
      operatingMap.set(exp.category.name, (operatingMap.get(exp.category.name) ?? 0) + amt);
    }
  }

  operatingExpenses = round2(operatingExpenses);
  const payrollExpense = round2(payrollFromExpense);

  const cashTxIn = await db.cashTransaction.findMany({
    where: {
      branchId,
      direction: 'IN',
      entryDate: { gte: start, lte: end },
      category: { in: ['OTHER_INCOME', 'CASH_ADJUSTMENT'] },
    },
  });
  const bankTxIn = await db.bankTransaction.findMany({
    where: {
      branchId,
      direction: 'IN',
      entryDate: { gte: start, lte: end },
      category: { in: ['OTHER_INCOME', 'CASH_ADJUSTMENT'] },
    },
  });
  const otherIncome = round2([...cashTxIn, ...bankTxIn].reduce((s, t) => s + toNum(t.amount), 0));

  const netProfit = round2(grossProfit - operatingExpenses - payrollExpense + otherIncome);

  // Track received inventory purchase costs strictly as informational asset inflow (not P&L expense)
  const purchases = await db.purchase.findMany({
    where: {
      branchId,
      purchaseDate: { gte: start, lte: end },
      status: { in: ['RECEIVED', 'PARTIALLY_RECEIVED'] },
    },
  });
  const inventoryPurchasesCostNote = round2(
    purchases.reduce((s, p) => s + toNum(p.totalAmount), 0),
  );

  return {
    from: fromStr,
    to: toStr,
    grossSales,
    salesDiscounts,
    salesReturns: salesReturnsAmt,
    netSales,
    cogs,
    returnedCogs,
    netCogs,
    grossProfit,
    operatingExpenses,
    operatingExpensesByCategory: Array.from(operatingMap.entries()).map(([category, amount]) => ({
      category,
      amount: round2(amount),
    })),
    payrollExpense,
    otherIncome,
    netProfit,
    inventoryPurchasesCostNote,
  };
}

export async function getFinancialReportsOverview(
  branchId: string,
  fromStr: string,
  toStr: string,
  db: PrismaClient = defaultPrisma,
): Promise<FinancialReportsOverviewDto> {
  const pnl = await getProfitAndLoss(branchId, fromStr, toStr, db);
  const start = new Date(`${fromStr}T00:00:00.000Z`);
  const end = new Date(`${toStr}T23:59:59.999Z`);

  const accounts = await db.cashAccount.findMany({ where: { branchId } });
  const cashAccIds = new Set(
    accounts.filter((a) => a.accountType !== 'BANK_ACCOUNT').map((a) => a.id),
  );
  const cashOpening = round2(
    accounts
      .filter((a) => a.accountType !== 'BANK_ACCOUNT')
      .reduce((s, a) => s + toNum(a.openingBalance), 0),
  );
  const bankOpening = round2(
    accounts
      .filter((a) => a.accountType === 'BANK_ACCOUNT')
      .reduce((s, a) => s + toNum(a.openingBalance), 0),
  );

  const cashTx = await db.cashTransaction.findMany({
    where: { branchId, entryDate: { gte: start, lte: end } },
  });
  const bankTx = await db.bankTransaction.findMany({
    where: { branchId, entryDate: { gte: start, lte: end } },
  });

  const totalCashIn = round2(
    cashTx
      .filter((t) => t.direction === 'IN' && t.category !== 'OPENING_BALANCE')
      .reduce((s, t) => s + toNum(t.amount), 0),
  );
  const totalCashOut = round2(
    cashTx.filter((t) => t.direction === 'OUT').reduce((s, t) => s + toNum(t.amount), 0),
  );
  const totalBankIn = round2(
    bankTx
      .filter((t) => t.direction === 'IN' && t.category !== 'OPENING_BALANCE')
      .reduce((s, t) => s + toNum(t.amount), 0),
  );
  const totalBankOut = round2(
    bankTx.filter((t) => t.direction === 'OUT').reduce((s, t) => s + toNum(t.amount), 0),
  );

  // Daily income vs expense series
  const dailyMap = new Map<string, { income: number; expense: number }>();
  const sales = await db.sale.findMany({
    where: {
      branchId,
      saleDate: { gte: start, lte: end },
      status: { in: ['COMPLETED', 'PARTIALLY_RETURNED', 'FULLY_RETURNED'] },
    },
  });
  for (const s of sales) {
    const key = s.saleDate.toISOString().slice(0, 10);
    const cur = dailyMap.get(key) ?? { income: 0, expense: 0 };
    cur.income = round2(cur.income + toNum(s.totalAmount));
    dailyMap.set(key, cur);
  }
  const exps = await db.expense.findMany({
    where: { branchId, approvalStatus: 'APPROVED', expenseDate: { gte: start, lte: end } },
  });
  for (const e of exps) {
    const key = e.expenseDate.toISOString().slice(0, 10);
    const cur = dailyMap.get(key) ?? { income: 0, expense: 0 };
    cur.expense = round2(cur.expense + toNum(e.amount));
    dailyMap.set(key, cur);
  }
  const dailyIncomeVsExpense = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, val]) => ({ date, ...val }));

  const customers = await db.customer.findMany({ where: { deletedAt: null } });
  const outstandingCustomerInvoices = customers
    .filter((c) => toNum(c.currentBalance) > 0)
    .map((c) => ({ customerId: c.id, name: c.name, balance: toNum(c.currentBalance) }));
  const totalCustomerReceivables = round2(
    outstandingCustomerInvoices.reduce((s, c) => s + c.balance, 0),
  );

  const suppliers = await db.supplier.findMany({ where: { deletedAt: null } });
  const outstandingSupplierPayables = suppliers
    .filter((s) => toNum(s.currentBalance) > 0)
    .map((s) => ({ supplierId: s.id, name: s.name, balance: toNum(s.currentBalance) }));
  const totalSupplierPayables = round2(
    outstandingSupplierPayables.reduce((s, x) => s + x.balance, 0),
  );

  const batches = await db.medicineBatch.findMany({ where: { branchId } });
  const stockValuationAtCost = round2(
    batches.reduce((s, b) => s + b.quantityAvailable * toNum(b.purchasePrice), 0),
  );
  const stockUnitsBase = batches.reduce((s, b) => s + b.quantityAvailable, 0);

  const cashClosing = round2(
    accounts.filter((a) => cashAccIds.has(a.id)).reduce((s, a) => s + toNum(a.currentBalance), 0),
  );
  const bankClosing = round2(
    accounts.filter((a) => !cashAccIds.has(a.id)).reduce((s, a) => s + toNum(a.currentBalance), 0),
  );

  const jLines = await db.journalLine.findMany({ where: { journalEntry: { branchId } } });
  const totalDebits = round2(jLines.reduce((s, l) => s + toNum(l.debit), 0));
  const totalCredits = round2(jLines.reduce((s, l) => s + toNum(l.credit), 0));

  return {
    from: fromStr,
    to: toStr,
    pnl,
    dailyIncomeVsExpense,
    cashbookSummary: {
      openingBalance: cashOpening,
      totalCashIn,
      totalCashOut,
      closingBalance: cashClosing,
    },
    bankbookSummary: {
      openingBalance: bankOpening,
      totalBankIn,
      totalBankOut,
      closingBalance: bankClosing,
    },
    totalCustomerReceivables,
    totalSupplierPayables,
    outstandingCustomerInvoices,
    outstandingSupplierPayables,
    stockValuationAtCost,
    stockUnitsBase,
    journalBalanceCheck: {
      totalDebits,
      totalCredits,
      isBalanced: Math.abs(totalDebits - totalCredits) < 0.01,
    },
  };
}
