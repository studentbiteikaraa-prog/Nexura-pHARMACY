import crypto from 'node:crypto';
import type {
  CashierShiftDto,
  CreateCustomerInput,
  CustomerDto,
  CustomerLedgerSummaryDto,
  RecordPartyPaymentInput,
} from '@pharmacy-erp/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';
import { recordAuditLog } from './audit.service.js';
import { postJournalEntryTx } from './accounting.service.js';
import type { ActorContext } from './inventory.service.js';

function toNum(v: Prisma.Decimal | number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

export async function listCustomers(
  search?: string,
  db: PrismaClient = defaultPrisma,
): Promise<CustomerDto[]> {
  const rows = await db.customer.findMany({
    where: {
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: { name: 'asc' },
    take: 100,
  });

  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email,
    address: c.address,
    customerType: c.customerType,
    openingBalance: toNum(c.openingBalance),
    creditLimit: toNum(c.creditLimit),
    currentBalance: toNum(c.currentBalance),
    isActive: c.isActive,
  }));
}

export async function createCustomer(
  input: CreateCustomerInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<CustomerDto> {
  const opening = new Prisma.Decimal(input.openingBalance ?? 0);
  const created = await db.customer.create({
    data: {
      name: input.name,
      phone: input.phone ?? null,
      email: input.email ?? null,
      address: input.address ?? null,
      customerType: input.customerType ?? 'REGULAR',
      openingBalance: opening,
      creditLimit: new Prisma.Decimal(input.creditLimit ?? 0),
      currentBalance: opening,
      isActive: input.isActive ?? true,
    },
  });

  if (!opening.eq(0)) {
    await db.customerLedgerEntry.create({
      data: {
        branchId: actor.branchId,
        customerId: created.id,
        entryType: opening.gt(0) ? 'DEBIT' : 'CREDIT',
        amount: opening.abs(),
        balanceAfter: opening,
        referenceType: 'OPENING_BALANCE',
        referenceId: created.id,
        description: 'Customer opening balance',
      },
    });
  }

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'CUSTOMER_CREATED',
      entityType: 'CUSTOMER',
      entityId: created.id,
      newValues: { name: created.name, phone: created.phone, customerType: created.customerType },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return {
    id: created.id,
    name: created.name,
    phone: created.phone,
    email: created.email,
    address: created.address,
    customerType: created.customerType,
    openingBalance: toNum(created.openingBalance),
    creditLimit: toNum(created.creditLimit),
    currentBalance: toNum(created.currentBalance),
    isActive: created.isActive,
  };
}

export async function getCustomerPurchaseHistory(
  branchId: string,
  customerId: string,
  db: PrismaClient = defaultPrisma,
) {
  const sales = await db.sale.findMany({
    where: { branchId, customerId, status: { not: 'HELD' } },
    orderBy: { saleDate: 'desc' },
    take: 25,
    select: {
      id: true,
      invoiceNo: true,
      saleDate: true,
      totalAmount: true,
      paidAmount: true,
      status: true,
      paymentStatus: true,
    },
  });
  return sales.map((s) => ({
    id: s.id,
    invoiceNo: s.invoiceNo,
    saleDate: s.saleDate.toISOString(),
    totalAmount: toNum(s.totalAmount),
    paidAmount: toNum(s.paidAmount),
    status: s.status,
    paymentStatus: s.paymentStatus,
  }));
}

export async function getCustomerLedger(
  branchId: string,
  customerId: string,
  filters: { from?: string; to?: string },
  db: PrismaClient = defaultPrisma,
): Promise<CustomerLedgerSummaryDto> {
  const cust = await db.customer.findUnique({ where: { id: customerId } });
  if (!cust || cust.deletedAt !== null) {
    throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found');
  }

  const entries = await db.customerLedgerEntry.findMany({
    where: {
      branchId,
      customerId,
      ...(filters.from || filters.to
        ? {
            entryDate: {
              ...(filters.from ? { gte: new Date(`${filters.from}T00:00:00.000Z`) } : {}),
              ...(filters.to ? { lte: new Date(`${filters.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    },
    orderBy: { entryDate: 'desc' },
  });

  const totalSales = entries
    .filter((e) => e.referenceType === 'SALE')
    .reduce((s, e) => s + toNum(e.amount), 0);
  const totalPayments = entries
    .filter((e) => e.referenceType === 'CUSTOMER_PAYMENT')
    .reduce((s, e) => s + toNum(e.amount), 0);
  const totalReturns = entries
    .filter((e) => e.referenceType === 'SALE_RETURN')
    .reduce((s, e) => s + toNum(e.amount), 0);

  return {
    customer: {
      id: cust.id,
      name: cust.name,
      phone: cust.phone,
      address: cust.address,
      customerType: cust.customerType,
      openingBalance: toNum(cust.openingBalance),
      creditLimit: toNum(cust.creditLimit),
      currentBalance: toNum(cust.currentBalance),
      isActive: cust.isActive,
    },
    openingBalance: toNum(cust.openingBalance),
    totalSales: Number(totalSales.toFixed(2)),
    totalPayments: Number(totalPayments.toFixed(2)),
    totalReturns: Number(totalReturns.toFixed(2)),
    outstandingReceivable: toNum(cust.currentBalance),
    entries: entries.map((e) => ({
      id: e.id,
      entryType: e.entryType,
      amount: toNum(e.amount),
      balanceAfter: toNum(e.balanceAfter),
      referenceType: e.referenceType,
      referenceId: e.referenceId,
      description: e.description,
      entryDate: e.entryDate.toISOString(),
    })),
  };
}

export async function recordCustomerPayment(
  customerId: string,
  input: RecordPartyPaymentInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const existing = await db.idempotencyRecord.findUnique({ where: { key: input.idempotencyKey } });
  if (existing) return existing.responseBody;

  const cust = await db.customer.findUnique({ where: { id: customerId } });
  if (!cust || cust.deletedAt !== null) {
    throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found');
  }

  const amountDec = new Prisma.Decimal(input.amount);
  const nextBal = cust.currentBalance.sub(amountDec);
  const paymentId = crypto.randomUUID();

  await db.customer.update({
    where: { id: cust.id },
    data: { currentBalance: nextBal },
  });

  await db.customerLedgerEntry.create({
    data: {
      branchId: actor.branchId,
      customerId: cust.id,
      entryType: 'CREDIT',
      amount: amountDec,
      balanceAfter: nextBal,
      referenceType: 'CUSTOMER_PAYMENT',
      referenceId: paymentId,
      description: `Customer receipt (${input.paymentMethod})${input.referenceNo ? ` Ref: ${input.referenceNo}` : ''}`,
    },
  });

  if (input.saleId) {
    const sale = await db.sale.findUnique({ where: { id: input.saleId } });
    if (sale) {
      const nextPaid = Prisma.Decimal.min(sale.totalAmount, sale.paidAmount.add(amountDec));
      await db.sale.update({
        where: { id: sale.id },
        data: {
          paidAmount: nextPaid,
          paymentStatus: nextPaid.gte(sale.totalAmount) ? 'PAID' : 'PARTIAL',
        },
      });
    }
  }

  const accountType =
    input.paymentMethod === 'CASH' || input.paymentMethod === 'MOBILE_WALLET'
      ? 'CASH_DRAWER'
      : 'BANK_ACCOUNT';
  let acc = await db.cashAccount.findFirst({ where: { branchId: actor.branchId, accountType } });
  if (!acc) {
    acc = await db.cashAccount.create({
      data: {
        branchId: actor.branchId,
        name: accountType === 'CASH_DRAWER' ? 'Main Counter Cash' : 'Main Pharmacy Bank',
        accountType,
        currentBalance: new Prisma.Decimal(0),
        isActive: true,
      },
    });
  }
  const nextAccBal = acc.currentBalance.add(amountDec);
  await db.cashAccount.update({ where: { id: acc.id }, data: { currentBalance: nextAccBal } });

  if (accountType === 'CASH_DRAWER') {
    await db.cashTransaction.create({
      data: {
        branchId: actor.branchId,
        cashAccountId: acc.id,
        direction: 'IN',
        category: 'CUSTOMER_PAYMENT',
        amount: amountDec,
        balanceAfter: nextAccBal,
        referenceType: 'CUSTOMER_PAYMENT',
        referenceId: paymentId,
        description: `Payment from ${cust.name}`,
        createdById: actor.userId,
      },
    });
  } else {
    await db.bankTransaction.create({
      data: {
        branchId: actor.branchId,
        cashAccountId: acc.id,
        direction: 'IN',
        category: 'CUSTOMER_PAYMENT',
        amount: amountDec,
        balanceAfter: nextAccBal,
        bankRefNo: input.referenceNo ?? null,
        referenceType: 'CUSTOMER_PAYMENT',
        referenceId: paymentId,
        description: `Bank payment from ${cust.name}`,
        createdById: actor.userId,
      },
    });
  }

  await postJournalEntryTx(db, {
    branchId: actor.branchId,
    userId: actor.userId,
    sourceType: 'CUSTOMER_PAYMENT',
    sourceId: paymentId,
    description: `Customer receipt from ${cust.name}`,
    lines: [
      {
        accountCode: accountType === 'CASH_DRAWER' ? '1010' : '1020',
        debit: input.amount,
        credit: 0,
      },
      { accountCode: '1100', debit: 0, credit: input.amount },
    ],
  });

  const result = {
    paymentId,
    customerId: cust.id,
    amountPaid: input.amount,
    remainingReceivable: toNum(nextBal),
  };

  await db.idempotencyRecord.create({
    data: {
      branchId: actor.branchId,
      key: input.idempotencyKey,
      scope: 'CUSTOMER_PAYMENT',
      requestHash: paymentId,
      responseCode: 201,
      responseBody: result,
      expiresAt: new Date(Date.now() + 86400000),
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'CUSTOMER_PAYMENT_RECEIVED',
      entityType: 'CUSTOMER',
      entityId: cust.id,
      newValues: result,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return result;
}

export async function getCurrentShift(
  branchId: string,
  cashierId: string,
  db: PrismaClient = defaultPrisma,
): Promise<CashierShiftDto | null> {
  const shift = await db.cashierShift.findFirst({
    where: { branchId, cashierId, status: 'OPEN' },
    include: { cashier: { select: { fullName: true } } },
  });
  if (!shift) return null;
  return {
    id: shift.id,
    cashierId: shift.cashierId,
    cashierName: shift.cashier.fullName,
    openedAt: shift.openedAt.toISOString(),
    closedAt: shift.closedAt ? shift.closedAt.toISOString() : null,
    openingCash: toNum(shift.openingCash),
    expectedCash: shift.expectedCash !== null ? toNum(shift.expectedCash) : null,
    actualCountedCash: shift.actualCountedCash !== null ? toNum(shift.actualCountedCash) : null,
    variance: shift.variance !== null ? toNum(shift.variance) : null,
    status: shift.status,
  };
}

export async function openShift(
  openingCash: number,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<CashierShiftDto> {
  const existing = await db.cashierShift.findFirst({
    where: { branchId: actor.branchId, cashierId: actor.userId, status: 'OPEN' },
  });
  if (existing) {
    throw new ApiError(409, 'SHIFT_ALREADY_OPEN', 'You already have an open shift');
  }

  const created = await db.cashierShift.create({
    data: {
      branchId: actor.branchId,
      cashierId: actor.userId,
      openingCash: new Prisma.Decimal(openingCash),
      status: 'OPEN',
    },
    include: { cashier: { select: { fullName: true } } },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'CASHIER_SHIFT_OPENED',
      entityType: 'CASHIER_SHIFT',
      entityId: created.id,
      newValues: { openingCash },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return {
    id: created.id,
    cashierId: created.cashierId,
    cashierName: created.cashier.fullName,
    openedAt: created.openedAt.toISOString(),
    closedAt: null,
    openingCash: toNum(created.openingCash),
    expectedCash: null,
    actualCountedCash: null,
    variance: null,
    status: 'OPEN',
  };
}

export async function closeShift(
  actualCountedCash: number,
  notes: string | undefined,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<CashierShiftDto> {
  const shift = await db.cashierShift.findFirst({
    where: { branchId: actor.branchId, cashierId: actor.userId, status: 'OPEN' },
    include: {
      cashier: { select: { fullName: true } },
      sales: {
        where: { status: { notIn: ['HELD', 'CANCELLED', 'VOIDED'] } },
        include: { payments: true },
      },
    },
  });

  if (!shift) {
    throw new ApiError(404, 'NO_OPEN_SHIFT', 'No open shift found for this cashier');
  }

  const cashSales = shift.sales.reduce((sum, s) => {
    const cashPay = s.payments
      .filter((p) => p.paymentMethod === 'CASH')
      .reduce((ps, p) => ps.add(p.amount), new Prisma.Decimal(0));
    return sum.add(cashPay);
  }, new Prisma.Decimal(0));

  const expectedCash = shift.openingCash.add(cashSales);
  const actualDec = new Prisma.Decimal(actualCountedCash);
  const variance = actualDec.sub(expectedCash);

  const updated = await db.cashierShift.update({
    where: { id: shift.id },
    data: {
      closedAt: new Date(),
      expectedCash,
      actualCountedCash: actualDec,
      variance,
      status: 'CLOSED',
      notes: notes ?? null,
    },
    include: { cashier: { select: { fullName: true } } },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'CASHIER_SHIFT_CLOSED',
      entityType: 'CASHIER_SHIFT',
      entityId: updated.id,
      newValues: {
        openingCash: toNum(shift.openingCash),
        expectedCash: toNum(expectedCash),
        actualCountedCash,
        variance: toNum(variance),
      },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return {
    id: updated.id,
    cashierId: updated.cashierId,
    cashierName: updated.cashier.fullName,
    openedAt: updated.openedAt.toISOString(),
    closedAt: updated.closedAt!.toISOString(),
    openingCash: toNum(updated.openingCash),
    expectedCash: toNum(updated.expectedCash),
    actualCountedCash: toNum(updated.actualCountedCash),
    variance: toNum(updated.variance),
    status: 'CLOSED',
  };
}
