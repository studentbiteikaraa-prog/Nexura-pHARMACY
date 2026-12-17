import crypto from 'node:crypto';
import type {
  CreatePurchaseInput,
  CreateSupplierInput,
  PurchaseInvoiceDto,
  PurchaseReturnDto,
  PurchaseReturnInput,
  ReceivePurchaseGoodsInput,
  RecordPartyPaymentInput,
  SupplierDto,
  SupplierLedgerSummaryDto,
} from '@pharmacy-erp/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';
import { convertToBaseUnits } from '../utils/fefo.js';
import { recordAuditLog } from './audit.service.js';
import { postJournalEntryTx } from './accounting.service.js';
import type { ActorContext } from './inventory.service.js';

function toNum(v: Prisma.Decimal | number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

function mapSupplier(s: {
  id: string;
  name: string;
  companyName: string | null;
  contactPerson: string | null;
  phone: string;
  email: string | null;
  address: string | null;
  ntnNumber: string | null;
  openingBalance: Prisma.Decimal;
  paymentTerms: string | null;
  currentBalance: Prisma.Decimal;
  isActive: boolean;
}): SupplierDto {
  return {
    id: s.id,
    name: s.name,
    companyName: s.companyName,
    contactPerson: s.contactPerson,
    phone: s.phone,
    email: s.email,
    address: s.address,
    ntnNumber: s.ntnNumber,
    openingBalance: toNum(s.openingBalance),
    paymentTerms: s.paymentTerms,
    currentBalance: toNum(s.currentBalance),
    isActive: s.isActive,
  };
}

function mapPurchase(p: {
  id: string;
  invoiceNo: string;
  supplierInvoiceNo: string | null;
  supplierId: string;
  supplier: { name: string };
  purchaseDate: Date;
  dueDate: Date | null;
  subtotal: Prisma.Decimal;
  discount: Prisma.Decimal;
  tax: Prisma.Decimal;
  freightCharges: Prisma.Decimal;
  additionalCharges: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  status: string;
  verifiedAt: Date | null;
  items: Array<{
    id: string;
    medicineId: string;
    medicine: { brandName: string };
    batchId: string | null;
    unitId: string;
    unit: { code: string };
    batchNumber: string;
    mfgDate: Date;
    expiryDate: Date;
    quantityOrdered: Prisma.Decimal;
    quantityBase: number;
    quantityReceivedBase: number;
    bonusQtyBase: number;
    unitCostBase: Prisma.Decimal;
    salePriceBase: Prisma.Decimal;
    totalCost: Prisma.Decimal;
  }>;
}): PurchaseInvoiceDto {
  const totalAmount = toNum(p.totalAmount);
  const paidAmount = toNum(p.paidAmount);
  return {
    id: p.id,
    invoiceNo: p.invoiceNo,
    supplierInvoiceNo: p.supplierInvoiceNo,
    supplierId: p.supplierId,
    supplierName: p.supplier.name,
    purchaseDate: p.purchaseDate.toISOString(),
    dueDate: p.dueDate ? p.dueDate.toISOString().slice(0, 10) : null,
    subtotal: toNum(p.subtotal),
    discount: toNum(p.discount),
    tax: toNum(p.tax),
    freightCharges: toNum(p.freightCharges),
    additionalCharges: toNum(p.additionalCharges),
    totalAmount,
    paidAmount,
    remainingPayable: Number(Math.max(0, totalAmount - paidAmount).toFixed(2)),
    status: p.status,
    verifiedAt: p.verifiedAt ? p.verifiedAt.toISOString() : null,
    items: p.items.map((item) => ({
      id: item.id,
      medicineId: item.medicineId,
      medicineName: item.medicine.brandName,
      batchId: item.batchId,
      unitId: item.unitId,
      unitCode: item.unit.code,
      batchNumber: item.batchNumber,
      mfgDate: item.mfgDate.toISOString().slice(0, 10),
      expiryDate: item.expiryDate.toISOString().slice(0, 10),
      quantityOrdered: toNum(item.quantityOrdered),
      quantityBase: item.quantityBase,
      quantityReceivedBase: item.quantityReceivedBase,
      bonusQtyBase: item.bonusQtyBase,
      unitCostBase: toNum(item.unitCostBase),
      salePriceBase: toNum(item.salePriceBase),
      totalCost: toNum(item.totalCost),
    })),
  };
}

async function applyPurchasePaymentTx(
  tx: Prisma.TransactionClient,
  params: {
    branchId: string;
    userId: string;
    supplierId: string;
    supplierName: string;
    purchaseId: string | null;
    paymentMethod: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET';
    amountDec: Prisma.Decimal;
    referenceNo: string | null;
    idempotencyKey: string;
    currentSupplierBalance: Prisma.Decimal;
  },
) {
  const payment = await tx.purchasePayment.create({
    data: {
      purchaseId: params.purchaseId,
      supplierId: params.supplierId,
      paymentMethod: params.paymentMethod,
      amount: params.amountDec,
      referenceNo: params.referenceNo,
      idempotencyKey: params.idempotencyKey,
      paidById: params.userId,
    },
  });

  if (params.purchaseId) {
    const purchase = await tx.purchase.findUnique({ where: { id: params.purchaseId } });
    if (!purchase) {
      throw new ApiError(404, 'PURCHASE_NOT_FOUND', 'Purchase invoice not found');
    }
    const nextPaid = purchase.paidAmount.add(params.amountDec);
    if (nextPaid.gt(purchase.totalAmount)) {
      throw new ApiError(
        400,
        'OVERPAYMENT_NOT_ALLOWED',
        'Payment exceeds remaining payable for this purchase invoice',
      );
    }
    await tx.purchase.update({
      where: { id: purchase.id },
      data: { paidAmount: nextPaid },
    });
  }

  const nextSupplierBal = params.currentSupplierBalance.sub(params.amountDec);
  await tx.supplier.update({
    where: { id: params.supplierId },
    data: { currentBalance: nextSupplierBal },
  });

  await tx.supplierLedgerEntry.create({
    data: {
      branchId: params.branchId,
      supplierId: params.supplierId,
      entryType: 'DEBIT',
      amount: params.amountDec,
      balanceAfter: nextSupplierBal,
      referenceType: 'PURCHASE_PAYMENT',
      referenceId: payment.id,
      description: `Supplier payment (${params.paymentMethod})${params.referenceNo ? ` Ref: ${params.referenceNo}` : ''}`,
    },
  });

  const accountType =
    params.paymentMethod === 'CASH' || params.paymentMethod === 'MOBILE_WALLET'
      ? 'CASH_DRAWER'
      : 'BANK_ACCOUNT';

  let acc = await tx.cashAccount.findFirst({ where: { branchId: params.branchId, accountType } });
  if (!acc) {
    acc = await tx.cashAccount.create({
      data: {
        branchId: params.branchId,
        name: accountType === 'CASH_DRAWER' ? 'Main Counter Cash' : 'Main Pharmacy Bank',
        accountType,
        currentBalance: new Prisma.Decimal(0),
        isActive: true,
      },
    });
  }

  const nextAccBal = acc.currentBalance.sub(params.amountDec);
  await tx.cashAccount.update({ where: { id: acc.id }, data: { currentBalance: nextAccBal } });

  if (accountType === 'CASH_DRAWER') {
    await tx.cashTransaction.create({
      data: {
        branchId: params.branchId,
        cashAccountId: acc.id,
        direction: 'OUT',
        category: 'SUPPLIER_PAYMENT',
        amount: params.amountDec,
        balanceAfter: nextAccBal,
        referenceType: 'PURCHASE_PAYMENT',
        referenceId: payment.id,
        description: `Payment to ${params.supplierName}`,
        createdById: params.userId,
      },
    });
  } else {
    await tx.bankTransaction.create({
      data: {
        branchId: params.branchId,
        cashAccountId: acc.id,
        direction: 'OUT',
        category: 'SUPPLIER_PAYMENT',
        amount: params.amountDec,
        balanceAfter: nextAccBal,
        bankRefNo: params.referenceNo,
        referenceType: 'PURCHASE_PAYMENT',
        referenceId: payment.id,
        description: `Bank payment to ${params.supplierName}`,
        createdById: params.userId,
      },
    });
  }

  await postJournalEntryTx(tx, {
    branchId: params.branchId,
    userId: params.userId,
    sourceType: 'SUPPLIER_PAYMENT',
    sourceId: payment.id,
    description: `Supplier payment to ${params.supplierName}`,
    lines: [
      { accountCode: '2010', debit: toNum(params.amountDec), credit: 0 },
      {
        accountCode: accountType === 'CASH_DRAWER' ? '1010' : '1020',
        debit: 0,
        credit: toNum(params.amountDec),
      },
    ],
  });

  return { payment, nextSupplierBal };
}

async function receiveBatchInTx(
  tx: Prisma.TransactionClient,
  params: {
    branchId: string;
    supplierId: string;
    purchaseId: string;
    medicineId: string;
    batchNumber: string;
    mfgDate: Date;
    expiryDate: Date;
    unitCostBase: Prisma.Decimal;
    salePriceBase: Prisma.Decimal;
    addQtyBase: number;
    actorUserId: string;
  },
) {
  let batch = await tx.medicineBatch.findFirst({
    where: {
      branchId: params.branchId,
      medicineId: params.medicineId,
      batchNumber: params.batchNumber,
      purchasePrice: params.unitCostBase,
    },
  });

  if (!batch) {
    batch = await tx.medicineBatch.create({
      data: {
        branchId: params.branchId,
        medicineId: params.medicineId,
        supplierId: params.supplierId,
        purchaseId: params.purchaseId,
        batchNumber: params.batchNumber,
        mfgDate: params.mfgDate,
        expiryDate: params.expiryDate,
        purchasePrice: params.unitCostBase,
        salePrice: params.salePriceBase,
        receivedQuantity: params.addQtyBase,
        quantityAvailable: params.addQtyBase,
      },
    });
  } else {
    batch = await tx.medicineBatch.update({
      where: { id: batch.id },
      data: {
        receivedQuantity: batch.receivedQuantity + params.addQtyBase,
        quantityAvailable: batch.quantityAvailable + params.addQtyBase,
        ...(params.salePriceBase.gt(0) ? { salePrice: params.salePriceBase } : {}),
      },
    });
  }

  await tx.stockMovement.create({
    data: {
      branchId: params.branchId,
      batchId: batch.id,
      movementType: 'PURCHASE_IN',
      quantityChange: params.addQtyBase,
      balanceAfter: batch.quantityAvailable,
      referenceType: 'PURCHASE',
      referenceId: params.purchaseId,
      notes: `GRN batch ${params.batchNumber}`,
      createdById: params.actorUserId,
    },
  });

  return batch;
}

export async function listSuppliers(
  search?: string,
  db: PrismaClient = defaultPrisma,
): Promise<SupplierDto[]> {
  const rows = await db.supplier.findMany({
    where: {
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { companyName: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: { name: 'asc' },
    take: 150,
  });

  return rows.map(mapSupplier);
}

export async function createSupplier(
  input: CreateSupplierInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<SupplierDto> {
  const opening = new Prisma.Decimal(input.openingBalance ?? 0);

  const created = await db.$transaction(async (tx) => {
    const supplier = await tx.supplier.create({
      data: {
        name: input.name,
        companyName: input.companyName ?? null,
        contactPerson: input.contactPerson ?? null,
        phone: input.phone,
        email: input.email ?? null,
        address: input.address ?? null,
        ntnNumber: input.ntnNumber ?? null,
        openingBalance: opening,
        paymentTerms: input.paymentTerms ?? null,
        currentBalance: opening,
        isActive: input.isActive ?? true,
      },
    });

    if (!opening.eq(0)) {
      await tx.supplierLedgerEntry.create({
        data: {
          branchId: actor.branchId,
          supplierId: supplier.id,
          entryType: opening.gt(0) ? 'CREDIT' : 'DEBIT',
          amount: opening.abs(),
          balanceAfter: opening,
          referenceType: 'OPENING_BALANCE',
          referenceId: supplier.id,
          description: 'Supplier opening balance',
        },
      });
    }

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'SUPPLIER_CREATED',
        entityType: 'SUPPLIER',
        entityId: supplier.id,
        newValues: { name: supplier.name, phone: supplier.phone, openingBalance: toNum(opening) },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return supplier;
  });

  return mapSupplier(created);
}

export async function updateSupplier(
  id: string,
  input: Partial<CreateSupplierInput>,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<SupplierDto> {
  const existing = await db.supplier.findUnique({ where: { id } });
  if (!existing || existing.deletedAt !== null) {
    throw new ApiError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found');
  }

  const updated = await db.supplier.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.companyName !== undefined ? { companyName: input.companyName } : {}),
      ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.ntnNumber !== undefined ? { ntnNumber: input.ntnNumber } : {}),
      ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'SUPPLIER_UPDATED',
      entityType: 'SUPPLIER',
      entityId: id,
      oldValues: { name: existing.name, phone: existing.phone, isActive: existing.isActive },
      newValues: { name: updated.name, phone: updated.phone, isActive: updated.isActive },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return mapSupplier(updated);
}

export async function getSupplierLedger(
  branchId: string,
  supplierId: string,
  filters: { from?: string; to?: string },
  db: PrismaClient = defaultPrisma,
): Promise<SupplierLedgerSummaryDto> {
  const supplier = await db.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier || supplier.deletedAt !== null) {
    throw new ApiError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found');
  }

  const entries = await db.supplierLedgerEntry.findMany({
    where: {
      branchId,
      supplierId,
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

  const totalPurchases = entries
    .filter((e) => e.referenceType === 'PURCHASE')
    .reduce((sum, e) => sum + toNum(e.amount), 0);
  const totalPayments = entries
    .filter((e) => e.referenceType === 'PURCHASE_PAYMENT')
    .reduce((sum, e) => sum + toNum(e.amount), 0);
  const totalReturns = entries
    .filter((e) => e.referenceType === 'PURCHASE_RETURN')
    .reduce((sum, e) => sum + toNum(e.amount), 0);

  return {
    supplier: mapSupplier(supplier),
    openingBalance: toNum(supplier.openingBalance),
    totalPurchases: Number(totalPurchases.toFixed(2)),
    totalPayments: Number(totalPayments.toFixed(2)),
    totalReturns: Number(totalReturns.toFixed(2)),
    outstandingPayable: toNum(supplier.currentBalance),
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

export async function recordSupplierPayment(
  supplierId: string,
  input: RecordPartyPaymentInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody;

  const result = await db.$transaction(async (tx) => {
    const supplier = await tx.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier || supplier.deletedAt !== null) {
      throw new ApiError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found');
    }

    const amountDec = new Prisma.Decimal(input.amount);
    const { payment, nextSupplierBal } = await applyPurchasePaymentTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      supplierId: supplier.id,
      supplierName: supplier.name,
      purchaseId: input.purchaseId ?? null,
      paymentMethod: input.paymentMethod,
      amountDec,
      referenceNo: input.referenceNo ?? null,
      idempotencyKey: input.idempotencyKey,
      currentSupplierBalance: supplier.currentBalance,
    });

    const payload = {
      paymentId: payment.id,
      supplierId: supplier.id,
      amountPaid: input.amount,
      remainingPayable: toNum(nextSupplierBal),
    };

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'SUPPLIER_PAYMENT',
        requestHash: payment.id,
        responseCode: 201,
        responseBody: payload,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'SUPPLIER_PAYMENT_RECORDED',
        entityType: 'SUPPLIER',
        entityId: supplier.id,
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

export async function listPurchases(
  branchId: string,
  filters: { supplierId?: string; status?: string },
  db: PrismaClient = defaultPrisma,
): Promise<PurchaseInvoiceDto[]> {
  const rows = await db.purchase.findMany({
    where: {
      branchId,
      ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
      ...(filters.status ? { status: filters.status as 'ORDERED' } : {}),
    },
    include: {
      supplier: { select: { name: true } },
      items: {
        include: {
          medicine: { select: { brandName: true } },
          unit: { select: { code: true } },
        },
      },
    },
    orderBy: { purchaseDate: 'desc' },
    take: 100,
  });

  return rows.map(mapPurchase);
}

export async function getPurchaseById(
  branchId: string,
  id: string,
  db: PrismaClient = defaultPrisma,
): Promise<PurchaseInvoiceDto> {
  const row = await db.purchase.findFirst({
    where: { id, branchId },
    include: {
      supplier: { select: { name: true } },
      items: {
        include: {
          medicine: { select: { brandName: true } },
          unit: { select: { code: true } },
        },
      },
    },
  });
  if (!row) {
    throw new ApiError(404, 'PURCHASE_NOT_FOUND', 'Purchase invoice not found');
  }
  return mapPurchase(row);
}

export async function createPurchase(
  input: CreatePurchaseInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PurchaseInvoiceDto> {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) {
    return existingIdem.responseBody as unknown as PurchaseInvoiceDto;
  }

  const supplier = await db.supplier.findUnique({ where: { id: input.supplierId } });
  if (!supplier || supplier.deletedAt !== null || !supplier.isActive) {
    throw new ApiError(404, 'SUPPLIER_NOT_FOUND', 'Active supplier not found');
  }

  if (input.supplierInvoiceNo) {
    const dupInvoice = await db.purchase.findFirst({
      where: {
        branchId: actor.branchId,
        supplierId: supplier.id,
        supplierInvoiceNo: input.supplierInvoiceNo,
      },
    });
    if (dupInvoice) {
      throw new ApiError(
        409,
        'DUPLICATE_SUPPLIER_INVOICE',
        `Supplier invoice ${input.supplierInvoiceNo} already exists for this supplier`,
      );
    }
  }

  const preparedLines: Array<{
    medicineId: string;
    unitId: string;
    batchNumber: string;
    mfgDate: Date;
    expiryDate: Date;
    quantityOrdered: Prisma.Decimal;
    quantityBase: number;
    bonusQtyBase: number;
    unitCostBase: Prisma.Decimal;
    salePriceBase: Prisma.Decimal;
    totalCost: Prisma.Decimal;
  }> = [];

  let subtotalDec = new Prisma.Decimal(0);

  for (const line of input.items) {
    const mfgDate = new Date(`${line.mfgDate}T00:00:00.000Z`);
    const expiryDate = new Date(`${line.expiryDate}T00:00:00.000Z`);
    if (expiryDate <= mfgDate) {
      throw new ApiError(400, 'INVALID_EXPIRY_DATE', 'Expiry date must be after mfg date');
    }

    const med = await db.medicine.findUnique({
      where: { id: line.medicineId },
      include: { unitConversions: true },
    });
    if (!med || med.deletedAt !== null) {
      throw new ApiError(404, 'MEDICINE_NOT_FOUND', `Medicine ${line.medicineId} not found`);
    }

    let quantityBase: number;
    try {
      quantityBase = convertToBaseUnits(
        line.quantityOrdered,
        line.unitId,
        med.baseUnitId,
        med.unitConversions.map((c) => ({
          fromUnitId: c.fromUnitId,
          toUnitId: c.toUnitId,
          conversionFactor: toNum(c.conversionFactor),
        })),
      );
    } catch {
      throw new ApiError(
        400,
        'INVALID_UNIT_CONVERSION',
        `No unit conversion found to base unit for ${med.brandName}`,
      );
    }

    if (quantityBase <= 0) {
      throw new ApiError(400, 'INVALID_QUANTITY', 'Quantity in base units must be positive');
    }

    const unitCostDec = new Prisma.Decimal(line.unitCostBase);
    const totalLineCost = unitCostDec.mul(quantityBase);
    subtotalDec = subtotalDec.add(totalLineCost);

    preparedLines.push({
      medicineId: line.medicineId,
      unitId: line.unitId,
      batchNumber: line.batchNumber,
      mfgDate,
      expiryDate,
      quantityOrdered: new Prisma.Decimal(line.quantityOrdered),
      quantityBase,
      bonusQtyBase: line.bonusQtyBase ?? 0,
      unitCostBase: unitCostDec,
      salePriceBase: new Prisma.Decimal(line.salePriceBase),
      totalCost: totalLineCost,
    });
  }

  const discountDec = new Prisma.Decimal(input.discount ?? 0);
  const taxDec = new Prisma.Decimal(input.tax ?? 0);
  const freightDec = new Prisma.Decimal(input.freightCharges ?? 0);
  const additionalDec = new Prisma.Decimal(input.additionalCharges ?? 0);

  const totalAmountDec = subtotalDec
    .sub(discountDec)
    .add(taxDec)
    .add(freightDec)
    .add(additionalDec);

  if (totalAmountDec.lt(0)) {
    throw new ApiError(400, 'INVALID_TOTAL', 'Purchase total cannot be negative');
  }

  if (input.initialPayment && new Prisma.Decimal(input.initialPayment.amount).gt(totalAmountDec)) {
    throw new ApiError(
      400,
      'OVERPAYMENT_NOT_ALLOWED',
      'Initial payment cannot exceed purchase invoice total',
    );
  }

  const invoiceNo = `PUR-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const createdDto = await db.$transaction(async (tx) => {
    const purchase = await tx.purchase.create({
      data: {
        branchId: actor.branchId,
        supplierId: supplier.id,
        invoiceNo,
        supplierInvoiceNo: input.supplierInvoiceNo ?? null,
        dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : null,
        subtotal: subtotalDec,
        discount: discountDec,
        tax: taxDec,
        freightCharges: freightDec,
        additionalCharges: additionalDec,
        totalAmount: totalAmountDec,
        paidAmount: new Prisma.Decimal(0),
        status: input.receiveImmediately ? 'RECEIVED' : 'ORDERED',
        verifiedAt: input.receiveImmediately ? new Date() : null,
        idempotencyKey: input.idempotencyKey,
        createdById: actor.userId,
      },
    });

    for (const line of preparedLines) {
      let batchId: string | null = null;
      if (input.receiveImmediately) {
        const batch = await receiveBatchInTx(tx, {
          branchId: actor.branchId,
          supplierId: supplier.id,
          purchaseId: purchase.id,
          medicineId: line.medicineId,
          batchNumber: line.batchNumber,
          mfgDate: line.mfgDate,
          expiryDate: line.expiryDate,
          unitCostBase: line.unitCostBase,
          salePriceBase: line.salePriceBase,
          addQtyBase: line.quantityBase + line.bonusQtyBase,
          actorUserId: actor.userId,
        });
        batchId = batch.id;
      }

      await tx.purchaseItem.create({
        data: {
          purchaseId: purchase.id,
          medicineId: line.medicineId,
          batchId,
          unitId: line.unitId,
          batchNumber: line.batchNumber,
          mfgDate: line.mfgDate,
          expiryDate: line.expiryDate,
          quantityOrdered: line.quantityOrdered,
          quantityBase: line.quantityBase,
          quantityReceivedBase: input.receiveImmediately ? line.quantityBase : 0,
          bonusQtyBase: line.bonusQtyBase,
          unitCostBase: line.unitCostBase,
          salePriceBase: line.salePriceBase,
          totalCost: line.totalCost,
        },
      });
    }

    let currentBal = supplier.currentBalance;
    if (input.receiveImmediately && totalAmountDec.gt(0)) {
      currentBal = currentBal.add(totalAmountDec);
      await tx.supplier.update({
        where: { id: supplier.id },
        data: { currentBalance: currentBal },
      });

      await tx.supplierLedgerEntry.create({
        data: {
          branchId: actor.branchId,
          supplierId: supplier.id,
          entryType: 'CREDIT',
          amount: totalAmountDec,
          balanceAfter: currentBal,
          referenceType: 'PURCHASE',
          referenceId: purchase.id,
          description: `Purchase invoice ${invoiceNo} received`,
        },
      });

      await postJournalEntryTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        sourceType: 'PURCHASE',
        sourceId: purchase.id,
        description: `Inventory GRN ${invoiceNo}`,
        lines: [
          { accountCode: '1200', debit: toNum(totalAmountDec), credit: 0 },
          { accountCode: '2010', debit: 0, credit: toNum(totalAmountDec) },
        ],
      });
    }

    if (input.receiveImmediately && input.initialPayment) {
      await applyPurchasePaymentTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        supplierId: supplier.id,
        supplierName: supplier.name,
        purchaseId: purchase.id,
        paymentMethod: input.initialPayment.paymentMethod,
        amountDec: new Prisma.Decimal(input.initialPayment.amount),
        referenceNo: input.initialPayment.referenceNo ?? null,
        idempotencyKey: crypto.randomUUID(),
        currentSupplierBalance: currentBal,
      });
    }

    const fullPurchase = await tx.purchase.findUnique({
      where: { id: purchase.id },
      include: {
        supplier: { select: { name: true } },
        items: {
          include: {
            medicine: { select: { brandName: true } },
            unit: { select: { code: true } },
          },
        },
      },
    });

    const dto = mapPurchase(fullPurchase!);

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'PURCHASE_CREATE',
        requestHash: purchase.id,
        responseCode: 201,
        responseBody: dto as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'PURCHASE_CREATED',
        entityType: 'PURCHASE',
        entityId: purchase.id,
        newValues: {
          invoiceNo,
          supplierId: supplier.id,
          status: purchase.status,
          totalAmount: toNum(totalAmountDec),
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return dto;
  });

  return createdDto;
}

export async function verifyPurchaseInvoice(
  purchaseId: string,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PurchaseInvoiceDto> {
  const purchase = await db.purchase.findFirst({
    where: { id: purchaseId, branchId: actor.branchId },
  });
  if (!purchase) {
    throw new ApiError(404, 'PURCHASE_NOT_FOUND', 'Purchase invoice not found');
  }
  if (purchase.status === 'CANCELLED') {
    throw new ApiError(400, 'PURCHASE_CANCELLED', 'Cancelled purchase cannot be verified');
  }

  await db.purchase.update({
    where: { id: purchase.id },
    data: { verifiedAt: purchase.verifiedAt ?? new Date() },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'PURCHASE_VERIFIED',
      entityType: 'PURCHASE',
      entityId: purchase.id,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return getPurchaseById(actor.branchId, purchase.id, db);
}

export async function receivePurchaseGoods(
  purchaseId: string,
  input: ReceivePurchaseGoodsInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PurchaseInvoiceDto> {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) {
    return existingIdem.responseBody as unknown as PurchaseInvoiceDto;
  }

  const dto = await db.$transaction(async (tx) => {
    const purchase = await tx.purchase.findFirst({
      where: { id: purchaseId, branchId: actor.branchId },
      include: {
        supplier: true,
        items: true,
      },
    });
    if (!purchase) {
      throw new ApiError(404, 'PURCHASE_NOT_FOUND', 'Purchase invoice not found');
    }
    if (purchase.status === 'CANCELLED' || purchase.status === 'RECEIVED') {
      throw new ApiError(
        400,
        'INVALID_PURCHASE_STATUS',
        `Cannot receive goods for purchase in status ${purchase.status}`,
      );
    }

    let linesCostDelta = new Prisma.Decimal(0);
    const updatedCounts = new Map<string, number>();

    for (const item of purchase.items) {
      updatedCounts.set(item.id, item.quantityReceivedBase);
    }

    for (const recv of input.items) {
      const item = purchase.items.find((i) => i.id === recv.purchaseItemId);
      if (!item) {
        throw new ApiError(404, 'PURCHASE_ITEM_NOT_FOUND', 'Purchase item not found on invoice');
      }
      const remaining = item.quantityBase - item.quantityReceivedBase;
      if (recv.quantityReceiveBase > remaining) {
        throw new ApiError(
          400,
          'EXCEEDS_ORDERED_QUANTITY',
          `Cannot receive ${recv.quantityReceiveBase}; only ${remaining} base units remaining`,
        );
      }

      // Include bonus units on first receipt of this line
      const bonusToAdd = item.quantityReceivedBase === 0 ? item.bonusQtyBase : 0;
      const batch = await receiveBatchInTx(tx, {
        branchId: actor.branchId,
        supplierId: purchase.supplierId,
        purchaseId: purchase.id,
        medicineId: item.medicineId,
        batchNumber: item.batchNumber,
        mfgDate: item.mfgDate,
        expiryDate: item.expiryDate,
        unitCostBase: item.unitCostBase,
        salePriceBase: item.salePriceBase,
        addQtyBase: recv.quantityReceiveBase + bonusToAdd,
        actorUserId: actor.userId,
      });

      const nextReceived = item.quantityReceivedBase + recv.quantityReceiveBase;
      updatedCounts.set(item.id, nextReceived);

      await tx.purchaseItem.update({
        where: { id: item.id },
        data: {
          batchId: batch.id,
          quantityReceivedBase: nextReceived,
        },
      });

      linesCostDelta = linesCostDelta.add(item.unitCostBase.mul(recv.quantityReceiveBase));
    }

    const allFullyReceived = purchase.items.every(
      (i) => (updatedCounts.get(i.id) ?? 0) >= i.quantityBase,
    );
    const nextStatus = allFullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';

    await tx.purchase.update({
      where: { id: purchase.id },
      data: {
        status: nextStatus,
        verifiedAt: purchase.verifiedAt ?? new Date(),
      },
    });

    const priorLedgerEntries = await tx.supplierLedgerEntry.findMany({
      where: {
        branchId: actor.branchId,
        supplierId: purchase.supplierId,
        referenceType: 'PURCHASE',
        referenceId: purchase.id,
      },
    });
    const alreadyCredited = priorLedgerEntries.reduce(
      (sum, entry) => sum.add(entry.amount),
      new Prisma.Decimal(0),
    );

    const creditAmount = allFullyReceived
      ? Prisma.Decimal.max(new Prisma.Decimal(0), purchase.totalAmount.sub(alreadyCredited))
      : linesCostDelta;

    if (creditAmount.gt(0)) {
      const nextSupplierBal = purchase.supplier.currentBalance.add(creditAmount);
      await tx.supplier.update({
        where: { id: purchase.supplierId },
        data: { currentBalance: nextSupplierBal },
      });

      await tx.supplierLedgerEntry.create({
        data: {
          branchId: actor.branchId,
          supplierId: purchase.supplierId,
          entryType: 'CREDIT',
          amount: creditAmount,
          balanceAfter: nextSupplierBal,
          referenceType: 'PURCHASE',
          referenceId: purchase.id,
          description: `GRN ${purchase.invoiceNo} (${nextStatus})`,
        },
      });

      await postJournalEntryTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        sourceType: 'PURCHASE',
        sourceId: purchase.id,
        description: `Inventory GRN ${purchase.invoiceNo} (${nextStatus})`,
        lines: [
          { accountCode: '1200', debit: toNum(creditAmount), credit: 0 },
          { accountCode: '2010', debit: 0, credit: toNum(creditAmount) },
        ],
      });
    }

    const fullPurchase = await tx.purchase.findUnique({
      where: { id: purchase.id },
      include: {
        supplier: { select: { name: true } },
        items: {
          include: {
            medicine: { select: { brandName: true } },
            unit: { select: { code: true } },
          },
        },
      },
    });
    const resultDto = mapPurchase(fullPurchase!);

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'PURCHASE_RECEIVE',
        requestHash: purchase.id,
        responseCode: 200,
        responseBody: resultDto as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'PURCHASE_GOODS_RECEIVED',
        entityType: 'PURCHASE',
        entityId: purchase.id,
        newValues: { status: nextStatus, creditAmount: toNum(creditAmount) },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return resultDto;
  });

  return dto;
}

export async function processPurchaseReturn(
  input: PurchaseReturnInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PurchaseReturnDto> {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) {
    return existingIdem.responseBody as unknown as PurchaseReturnDto;
  }

  const dto = await db.$transaction(async (tx) => {
    const purchase = await tx.purchase.findFirst({
      where: { id: input.purchaseId, branchId: actor.branchId },
      include: {
        supplier: true,
        items: true,
        returns: { include: { items: true } },
      },
    });
    if (!purchase) {
      throw new ApiError(404, 'PURCHASE_NOT_FOUND', 'Original purchase invoice not found');
    }

    const priorReturnedByBatch = new Map<string, number>();
    for (const ret of purchase.returns) {
      for (const rItem of ret.items) {
        priorReturnedByBatch.set(
          rItem.batchId,
          (priorReturnedByBatch.get(rItem.batchId) ?? 0) + rItem.quantityBase,
        );
      }
    }

    const returnNo = `PRT-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const returnItemsData: Array<{
      batchId: string;
      quantityBase: number;
      debitAmount: Prisma.Decimal;
      batchNumber: string;
      currentAvail: number;
    }> = [];

    let totalDebitDec = new Prisma.Decimal(0);

    for (const reqItem of input.items) {
      const pItem = purchase.items.find((i) => i.id === reqItem.purchaseItemId);
      if (!pItem || !pItem.batchId) {
        throw new ApiError(
          400,
          'ITEM_NOT_RECEIVED',
          'Cannot return purchase item that has not been received into stock',
        );
      }

      const alreadyReturned = priorReturnedByBatch.get(pItem.batchId) ?? 0;
      const eligibleQty = pItem.quantityReceivedBase - alreadyReturned;
      if (reqItem.quantityBase > eligibleQty) {
        throw new ApiError(
          400,
          'EXCEEDS_ELIGIBLE_RETURN',
          `Return quantity (${reqItem.quantityBase}) exceeds eligible received quantity (${eligibleQty})`,
        );
      }

      const batch = await tx.medicineBatch.findUnique({ where: { id: pItem.batchId } });
      if (!batch || batch.quantityAvailable < reqItem.quantityBase) {
        throw new ApiError(
          409,
          'INSUFFICIENT_BATCH_STOCK',
          `Available batch stock (${batch?.quantityAvailable ?? 0}) is lower than return quantity (${reqItem.quantityBase})`,
        );
      }

      const lineDebit = pItem.unitCostBase.mul(reqItem.quantityBase);
      totalDebitDec = totalDebitDec.add(lineDebit);
      returnItemsData.push({
        batchId: batch.id,
        quantityBase: reqItem.quantityBase,
        debitAmount: lineDebit,
        batchNumber: batch.batchNumber,
        currentAvail: batch.quantityAvailable,
      });
    }

    const refundMethod = input.refundMethod ?? 'CREDIT';
    const createdReturn = await tx.purchaseReturn.create({
      data: {
        branchId: actor.branchId,
        purchaseId: purchase.id,
        supplierId: purchase.supplierId,
        returnNo,
        refundMethod,
        totalDebit: totalDebitDec,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        createdById: actor.userId,
      },
    });

    for (const rItem of returnItemsData) {
      await tx.purchaseReturnItem.create({
        data: {
          purchaseReturnId: createdReturn.id,
          batchId: rItem.batchId,
          quantityBase: rItem.quantityBase,
          debitAmount: rItem.debitAmount,
        },
      });

      const nextAvail = rItem.currentAvail - rItem.quantityBase;
      await tx.medicineBatch.update({
        where: { id: rItem.batchId },
        data: { quantityAvailable: nextAvail },
      });

      await tx.stockMovement.create({
        data: {
          branchId: actor.branchId,
          batchId: rItem.batchId,
          movementType: 'PURCHASE_RETURN_OUT',
          quantityChange: -rItem.quantityBase,
          balanceAfter: nextAvail,
          referenceType: 'PURCHASE_RETURN',
          referenceId: createdReturn.id,
          notes: `Purchase return ${returnNo}: ${input.reason}`,
          createdById: actor.userId,
        },
      });
    }

    if (refundMethod === 'CREDIT') {
      const nextSupplierBal = purchase.supplier.currentBalance.sub(totalDebitDec);
      await tx.supplier.update({
        where: { id: purchase.supplierId },
        data: { currentBalance: nextSupplierBal },
      });

      await tx.supplierLedgerEntry.create({
        data: {
          branchId: actor.branchId,
          supplierId: purchase.supplierId,
          entryType: 'DEBIT',
          amount: totalDebitDec,
          balanceAfter: nextSupplierBal,
          referenceType: 'PURCHASE_RETURN',
          referenceId: createdReturn.id,
          description: `Purchase return ${returnNo} credited to supplier account`,
        },
      });
    } else {
      const afterReturnBal = purchase.supplier.currentBalance.sub(totalDebitDec);
      await tx.supplierLedgerEntry.create({
        data: {
          branchId: actor.branchId,
          supplierId: purchase.supplierId,
          entryType: 'DEBIT',
          amount: totalDebitDec,
          balanceAfter: afterReturnBal,
          referenceType: 'PURCHASE_RETURN',
          referenceId: createdReturn.id,
          description: `Purchase return ${returnNo} (${input.refundMethod})`,
        },
      });
      await tx.supplierLedgerEntry.create({
        data: {
          branchId: actor.branchId,
          supplierId: purchase.supplierId,
          entryType: 'CREDIT',
          amount: totalDebitDec,
          balanceAfter: purchase.supplier.currentBalance,
          referenceType: 'PURCHASE_RETURN_REFUND',
          referenceId: createdReturn.id,
          description: `Refund received from supplier (${input.refundMethod}) for ${returnNo}`,
        },
      });

      const accountType = input.refundMethod === 'CASH' ? 'CASH_DRAWER' : 'BANK_ACCOUNT';
      let acc = await tx.cashAccount.findFirst({
        where: { branchId: actor.branchId, accountType },
      });
      if (!acc) {
        acc = await tx.cashAccount.create({
          data: {
            branchId: actor.branchId,
            name: accountType === 'CASH_DRAWER' ? 'Main Counter Cash' : 'Main Pharmacy Bank',
            accountType,
            currentBalance: new Prisma.Decimal(0),
            isActive: true,
          },
        });
      }
      const nextAccBal = acc.currentBalance.add(totalDebitDec);
      await tx.cashAccount.update({ where: { id: acc.id }, data: { currentBalance: nextAccBal } });

      if (accountType === 'CASH_DRAWER') {
        await tx.cashTransaction.create({
          data: {
            branchId: actor.branchId,
            cashAccountId: acc.id,
            direction: 'IN',
            category: 'PURCHASE_RETURN_REFUND',
            amount: totalDebitDec,
            balanceAfter: nextAccBal,
            referenceType: 'PURCHASE_RETURN',
            referenceId: createdReturn.id,
            description: `Cash refund from ${purchase.supplier.name} (${returnNo})`,
            createdById: actor.userId,
          },
        });
      } else {
        await tx.bankTransaction.create({
          data: {
            branchId: actor.branchId,
            cashAccountId: acc.id,
            direction: 'IN',
            category: 'PURCHASE_RETURN_REFUND',
            amount: totalDebitDec,
            balanceAfter: nextAccBal,
            bankRefNo: returnNo,
            referenceType: 'PURCHASE_RETURN',
            referenceId: createdReturn.id,
            description: `Bank refund from ${purchase.supplier.name} (${returnNo})`,
            createdById: actor.userId,
          },
        });
      }
    }

    const resultDto: PurchaseReturnDto = {
      id: createdReturn.id,
      purchaseId: purchase.id,
      invoiceNo: purchase.invoiceNo,
      returnNo,
      refundMethod,
      totalDebit: toNum(totalDebitDec),
      reason: input.reason,
      createdAt: createdReturn.createdAt.toISOString(),
    };

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'PURCHASE_RETURN',
        requestHash: createdReturn.id,
        responseCode: 201,
        responseBody: resultDto as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'PURCHASE_RETURN_PROCESSED',
        entityType: 'PURCHASE_RETURN',
        entityId: createdReturn.id,
        newValues: resultDto as unknown as Record<string, unknown>,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return resultDto;
  });

  return dto;
}

export async function listPurchaseReturns(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<PurchaseReturnDto[]> {
  const rows = await db.purchaseReturn.findMany({
    where: { branchId },
    include: { purchase: { select: { invoiceNo: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return rows.map((r) => ({
    id: r.id,
    purchaseId: r.purchaseId,
    invoiceNo: r.purchase.invoiceNo,
    returnNo: r.returnNo,
    refundMethod: r.refundMethod,
    totalDebit: toNum(r.totalDebit),
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
  }));
}
