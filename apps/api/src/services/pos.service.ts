import crypto from 'node:crypto';
import type {
  HoldInvoiceInput,
  PosCatalogItemDto,
  PosCheckoutInput,
  SaleInvoiceDto,
  SaleReturnDto,
  SalesReturnInput,
} from '@pharmacy-erp/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';
import {
  allocateFefoBatches,
  classifyExpiry,
  convertToBaseUnits,
  type ConversionEdge,
} from '../utils/fefo.js';
import { recordAuditLog } from './audit.service.js';
import { postJournalEntryTx } from './accounting.service.js';
import { getPharmacySettings } from './pharmacySettings.service.js';
import type { ActorContext } from './inventory.service.js';

function toNum(v: Prisma.Decimal | number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

function generateDocNumber(prefix: string): string {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${d}-${rand}`;
}

async function runInTx<T>(db: PrismaClient, fn: (tx: PrismaClient) => Promise<T>): Promise<T> {
  if (typeof db.$transaction === 'function') {
    return db.$transaction(async (tx) => fn(tx as unknown as PrismaClient));
  }
  return fn(db);
}

async function ensureCashAccount(
  branchId: string,
  accountType: 'CASH_DRAWER' | 'BANK_ACCOUNT',
  tx: PrismaClient,
) {
  const name = accountType === 'CASH_DRAWER' ? 'Main Counter Cash' : 'Main Pharmacy Bank';
  const existing = await tx.cashAccount.findFirst({
    where: { branchId, accountType },
  });
  if (existing) return existing;
  return tx.cashAccount.create({
    data: {
      branchId,
      name,
      accountType,
      currentBalance: new Prisma.Decimal(0),
      isActive: true,
    },
  });
}

export async function searchPosCatalog(
  branchId: string,
  query: string,
  db: PrismaClient = defaultPrisma,
): Promise<PosCatalogItemDto[]> {
  const q = query.trim();
  const rows = await db.medicine.findMany({
    where: {
      deletedAt: null,
      isActive: true,
      ...(q
        ? {
            OR: [
              { brandName: { contains: q, mode: 'insensitive' } },
              { genericName: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
              { qrIdentifier: { contains: q, mode: 'insensitive' } },
              { manufacturer: { name: { contains: q, mode: 'insensitive' } } },
              { barcodes: { some: { barcode: { contains: q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    },
    take: 40,
    orderBy: { brandName: 'asc' },
    include: {
      manufacturer: { select: { name: true } },
      baseUnit: { select: { id: true, code: true, name: true } },
      barcodes: { select: { barcode: true, isPrimary: true } },
      unitConversions: {
        include: {
          fromUnit: { select: { id: true, code: true, name: true } },
          toUnit: { select: { id: true, code: true } },
        },
      },
      batches: {
        where: { branchId, isBlocked: false, quantityAvailable: { gt: 0 } },
        orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
      },
    },
  });

  const now = new Date();
  return rows.map((m) => {
    const validBatches = m.batches.filter(
      (b) => classifyExpiry(b.expiryDate, now).expiryStatus !== 'EXPIRED',
    );
    const totalAvailableBase = validBatches.reduce((s, b) => s + b.quantityAvailable, 0);

    const edges: ConversionEdge[] = m.unitConversions.map((uc) => ({
      fromUnitId: uc.fromUnitId,
      toUnitId: uc.toUnitId,
      conversionFactor: toNum(uc.conversionFactor),
    }));

    const units: PosCatalogItemDto['units'] = [
      {
        unitId: m.baseUnit.id,
        code: m.baseUnit.code,
        name: m.baseUnit.name,
        factorToBase: 1,
        isDefaultSale: !m.unitConversions.some((u) => u.isDefaultSale),
      },
    ];

    for (const uc of m.unitConversions) {
      try {
        const factor = convertToBaseUnits(1, uc.fromUnitId, m.baseUnitId, edges);
        if (!units.some((u) => u.unitId === uc.fromUnitId)) {
          units.push({
            unitId: uc.fromUnitId,
            code: uc.fromUnit.code,
            name: uc.fromUnit.name,
            factorToBase: factor,
            isDefaultSale: uc.isDefaultSale,
          });
        }
      } catch {
        // Ignore incomplete conversion chains in catalog preview
      }
    }

    return {
      id: m.id,
      sku: m.sku,
      brandName: m.brandName,
      genericName: m.genericName,
      manufacturerName: m.manufacturer.name,
      dosageForm: m.dosageForm,
      strength: m.strength,
      barcode: m.barcodes.find((b) => b.isPrimary)?.barcode ?? m.barcodes[0]?.barcode ?? null,
      qrIdentifier: m.qrIdentifier,
      baseUnitId: m.baseUnitId,
      baseUnitCode: m.baseUnit.code,
      isControlledRx: m.isControlledRx,
      taxRate: toNum(m.taxRate),
      totalAvailableBase,
      units,
      batches: validBatches.map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate.toISOString().slice(0, 10),
        quantityAvailable: b.quantityAvailable,
        purchasePrice: toNum(b.purchasePrice),
        salePrice: toNum(b.salePrice),
        wholesalePrice: toNum(b.wholesalePrice),
        specialPrice: toNum(b.specialPrice),
      })),
    };
  });
}

async function hydrateSaleInvoice(saleId: string, db: PrismaClient): Promise<SaleInvoiceDto> {
  const sale = await db.sale.findUnique({
    where: { id: saleId },
    include: {
      branch: true,
      customer: true,
      cashier: { select: { fullName: true } },
      items: {
        include: {
          medicine: { select: { brandName: true, genericName: true } },
          unit: { select: { code: true } },
          batches: {
            include: {
              batch: { select: { batchNumber: true, expiryDate: true } },
            },
          },
          returnItems: true,
        },
      },
      payments: true,
    },
  });

  if (!sale) throw new ApiError(404, 'SALE_NOT_FOUND', 'Invoice not found');

  const totalAmount = toNum(sale.totalAmount);
  const paidAmount = toNum(sale.paidAmount);

  return {
    id: sale.id,
    invoiceNo: sale.invoiceNo,
    saleDate: sale.saleDate.toISOString(),
    branchName: sale.branch.name,
    branchAddress: sale.branch.address,
    branchPhone: sale.branch.phone,
    branchLicenseNo: sale.branch.licenseNo,
    cashierName: sale.cashier.fullName,
    customerId: sale.customerId,
    customerName: sale.customer?.name ?? 'Walk-in Customer',
    customerPhone: sale.customer?.phone ?? null,
    subtotal: toNum(sale.subtotal),
    discount: toNum(sale.discount),
    tax: toNum(sale.tax),
    totalAmount,
    paidAmount,
    remainingBalance: Number(Math.max(0, totalAmount - paidAmount).toFixed(2)),
    status: sale.status,
    paymentStatus: sale.paymentStatus,
    notes: sale.notes,
    items: sale.items.map((item) => ({
      id: item.id,
      medicineId: item.medicineId,
      medicineName: item.medicine.brandName,
      genericName: item.medicine.genericName,
      unitId: item.unitId,
      unitCode: item.unit.code,
      quantitySold: toNum(item.quantitySold),
      quantityBase: item.quantityBase,
      unitPrice: toNum(item.unitPrice),
      discount: toNum(item.discount),
      tax: toNum(item.tax),
      totalPrice: toNum(item.totalPrice),
      returnedQtyBase: item.returnItems.reduce((s, r) => s + r.quantityBase, 0),
      batches: item.batches.map((b) => ({
        batchId: b.batchId,
        batchNumber: b.batch.batchNumber,
        expiryDate: b.batch.expiryDate.toISOString().slice(0, 10),
        quantityBase: b.quantityBase,
        unitCost: toNum(b.unitCost),
      })),
    })),
    payments: sale.payments.map((p) => ({
      id: p.id,
      paymentMethod: p.paymentMethod,
      amount: toNum(p.amount),
      referenceNo: p.referenceNo,
      paidAt: p.paidAt.toISOString(),
    })),
  };
}

export async function checkoutSale(
  input: PosCheckoutInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<SaleInvoiceDto> {
  // Duplicate checkout prevention via idempotency key
  const existingSale = await db.sale.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (existingSale) {
    return hydrateSaleInvoice(existingSale.id, db);
  }

  const saleId = await runInTx(db, async (tx) => {
    const activeShift = await tx.cashierShift.findFirst({
      where: { branchId: actor.branchId, cashierId: actor.userId, status: 'OPEN' },
    });

    // Lock batches in PostgreSQL when $queryRaw is available to prevent concurrent FEFO races
    if (typeof (tx as unknown as { $queryRaw?: unknown }).$queryRaw === 'function') {
      const medIds = Array.from(new Set(input.items.map((i) => i.medicineId)));
      if (medIds.length > 0) {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM medicine_batches WHERE branch_id = ${actor.branchId}::uuid AND medicine_id IN (${Prisma.join(medIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
        );
      }
    }

    let subtotalDec = new Prisma.Decimal(0);
    let lineDiscountSum = new Prisma.Decimal(0);

    const preparedItems: Array<{
      medicineId: string;
      unitId: string;
      quantitySold: Prisma.Decimal;
      quantityBase: number;
      unitPriceBase: Prisma.Decimal;
      discount: Prisma.Decimal;
      totalPrice: Prisma.Decimal;
      slices: Array<{
        batchId: string;
        quantityBase: number;
        unitCost: Prisma.Decimal;
        totalCost: Prisma.Decimal;
      }>;
    }> = [];

    // Track in-tx batch deductions in case same medicine appears twice in one cart
    const inTxDeducted = new Map<string, number>();

    for (const line of input.items) {
      const med = await tx.medicine.findUnique({
        where: { id: line.medicineId },
        include: { unitConversions: true },
      });
      if (!med || med.deletedAt !== null || !med.isActive) {
        throw new ApiError(404, 'MEDICINE_UNAVAILABLE', 'Selected medicine is unavailable');
      }

      const edges: ConversionEdge[] = med.unitConversions.map((uc) => ({
        fromUnitId: uc.fromUnitId,
        toUnitId: uc.toUnitId,
        conversionFactor: toNum(uc.conversionFactor),
      }));

      const qtyBase = convertToBaseUnits(line.quantity, line.unitId, med.baseUnitId, edges);

      const batches = await tx.medicineBatch.findMany({
        where: { branchId: actor.branchId, medicineId: med.id },
        orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
      });

      const candidates = batches.map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate,
        createdAt: b.createdAt,
        quantityAvailable: Math.max(0, b.quantityAvailable - (inTxDeducted.get(b.id) ?? 0)),
        isBlocked: b.isBlocked,
        purchasePrice: toNum(b.purchasePrice),
        salePrice: toNum(b.salePrice),
      }));

      const allocation = allocateFefoBatches(med.id, candidates, qtyBase, {
        manualBatchId: line.manualBatchId,
      });

      if (allocation.shortfallQtyBase > 0) {
        throw new ApiError(
          400,
          'INSUFFICIENT_STOCK',
          `Insufficient valid non-expired stock for ${med.brandName} (requested ${qtyBase}, available ${allocation.allocatedQtyBase})`,
        );
      }

      let grossLineDec = new Prisma.Decimal(0);
      const itemSlices = allocation.slices.map((s) => {
        inTxDeducted.set(s.batchId, (inTxDeducted.get(s.batchId) ?? 0) + s.allocatedQtyBase);
        const unitSell = new Prisma.Decimal(s.salePrice);
        const unitCost = new Prisma.Decimal(s.purchasePrice);
        grossLineDec = grossLineDec.add(unitSell.mul(s.allocatedQtyBase));
        return {
          batchId: s.batchId,
          quantityBase: s.allocatedQtyBase,
          unitCost,
          totalCost: unitCost.mul(s.allocatedQtyBase),
        };
      });

      const lineDiscDec = new Prisma.Decimal(line.lineDiscount);
      const netLineDec = Prisma.Decimal.max(new Prisma.Decimal(0), grossLineDec.sub(lineDiscDec));
      const effectiveUnitPrice = grossLineDec.div(line.quantity);

      subtotalDec = subtotalDec.add(grossLineDec);
      lineDiscountSum = lineDiscountSum.add(lineDiscDec);

      preparedItems.push({
        medicineId: med.id,
        unitId: line.unitId,
        quantitySold: new Prisma.Decimal(line.quantity),
        quantityBase: qtyBase,
        unitPriceBase: effectiveUnitPrice,
        discount: lineDiscDec,
        totalPrice: netLineDec,
        slices: itemSlices,
      });
    }

    const pharmacySettings = await getPharmacySettings(actor.branchId, tx);
    let loyaltyDiscountDec = new Prisma.Decimal(0);
    const redeemPoints = input.loyaltyRedeemPoints ?? 0;

    if (redeemPoints > 0) {
      if (!input.customerId) {
        throw new ApiError(400, 'CUSTOMER_REQUIRED', 'Select a customer to redeem loyalty points');
      }
      if (!pharmacySettings.loyalty.enabled) {
        throw new ApiError(400, 'LOYALTY_DISABLED', 'Customer loyalty program is disabled');
      }
      if (redeemPoints < pharmacySettings.loyalty.minRedeemPoints) {
        throw new ApiError(
          400,
          'MIN_LOYALTY_POINTS',
          `Minimum ${pharmacySettings.loyalty.minRedeemPoints} points required for redemption`,
        );
      }
      const loyaltyCust = await tx.customer.findUnique({ where: { id: input.customerId } });
      if (!loyaltyCust || loyaltyCust.deletedAt !== null || !loyaltyCust.isActive) {
        throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found or inactive');
      }
      const currentPts = (loyaltyCust as unknown as { loyaltyPoints?: number }).loyaltyPoints ?? 0;
      if (currentPts < redeemPoints) {
        throw new ApiError(
          400,
          'INSUFFICIENT_LOYALTY_POINTS',
          `Customer only has ${currentPts} loyalty points available`,
        );
      }
      loyaltyDiscountDec = new Prisma.Decimal(
        Math.round(redeemPoints * pharmacySettings.loyalty.pkrPerPoint * 100) / 100,
      );
    }

    const totalDiscountDec = lineDiscountSum
      .add(new Prisma.Decimal(input.invoiceDiscount))
      .add(loyaltyDiscountDec);
    const taxableBase = Prisma.Decimal.max(
      new Prisma.Decimal(0),
      subtotalDec.sub(totalDiscountDec),
    );
    const taxDec = taxableBase.mul(new Prisma.Decimal(input.taxRatePercent)).div(100);
    const totalAmountDec = taxableBase.add(taxDec);

    const cashAndDigitalPaid = input.payments
      .filter((p) => p.paymentMethod !== 'CREDIT')
      .reduce((sum, p) => sum.add(new Prisma.Decimal(p.amount)), new Prisma.Decimal(0));

    const remainingCredit = Prisma.Decimal.max(
      new Prisma.Decimal(0),
      totalAmountDec.sub(cashAndDigitalPaid),
    );

    if (remainingCredit.gt(0) && !input.customerId) {
      throw new ApiError(
        400,
        'CUSTOMER_REQUIRED_FOR_CREDIT',
        'A registered customer must be selected for partial payment or credit balance',
      );
    }

    if (input.customerId && remainingCredit.gt(0)) {
      const cust = await tx.customer.findUnique({ where: { id: input.customerId } });
      if (!cust || cust.deletedAt !== null || !cust.isActive) {
        throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found or inactive');
      }
      const nextBal = cust.currentBalance.add(remainingCredit);
      if (cust.creditLimit.gt(0) && nextBal.gt(cust.creditLimit)) {
        throw new ApiError(
          400,
          'CREDIT_LIMIT_EXCEEDED',
          `Customer credit limit (${toNum(cust.creditLimit)}) exceeded`,
        );
      }
    }

    const paymentStatus = cashAndDigitalPaid.gte(totalAmountDec)
      ? 'PAID'
      : cashAndDigitalPaid.gt(0)
        ? 'PARTIAL'
        : 'UNPAID';

    const sale = await tx.sale.create({
      data: {
        branchId: actor.branchId,
        customerId: input.customerId ?? null,
        cashierId: actor.userId,
        shiftId: activeShift?.id ?? null,
        invoiceNo: generateDocNumber('INV'),
        subtotal: subtotalDec,
        discount: totalDiscountDec,
        tax: taxDec,
        totalAmount: totalAmountDec,
        paidAmount: Prisma.Decimal.min(totalAmountDec, cashAndDigitalPaid),
        status: 'COMPLETED',
        paymentStatus,
        idempotencyKey: input.idempotencyKey,
        notes: input.notes ?? null,
      },
    });

    for (const item of preparedItems) {
      const saleItem = await tx.saleItem.create({
        data: {
          saleId: sale.id,
          medicineId: item.medicineId,
          unitId: item.unitId,
          quantitySold: item.quantitySold,
          quantityBase: item.quantityBase,
          unitPrice: item.unitPriceBase,
          discount: item.discount,
          tax: new Prisma.Decimal(0),
          totalPrice: item.totalPrice,
        },
      });

      for (const slice of item.slices) {
        await tx.saleItemBatch.create({
          data: {
            saleItemId: saleItem.id,
            batchId: slice.batchId,
            quantityBase: slice.quantityBase,
            unitCost: slice.unitCost,
            totalCost: slice.totalCost,
          },
        });

        const currentBatch = await tx.medicineBatch.findUniqueOrThrow({
          where: { id: slice.batchId },
        });
        const balanceAfter = currentBatch.quantityAvailable - slice.quantityBase;
        if (balanceAfter < 0) {
          throw new ApiError(400, 'INSUFFICIENT_STOCK', 'Concurrent stock depletion detected');
        }

        await tx.medicineBatch.update({
          where: { id: slice.batchId },
          data: { quantityAvailable: balanceAfter },
        });

        await tx.stockMovement.create({
          data: {
            branchId: actor.branchId,
            batchId: slice.batchId,
            movementType: 'SALE_OUT',
            quantityChange: -slice.quantityBase,
            balanceAfter,
            referenceType: 'SALE',
            referenceId: sale.id,
            notes: `POS Sale ${sale.invoiceNo}`,
            createdById: actor.userId,
          },
        });
      }
    }

    // Payments & Cash/Bank Accounting Entries
    for (const pay of input.payments) {
      if (pay.amount <= 0) continue;
      await tx.salePayment.create({
        data: {
          saleId: sale.id,
          paymentMethod: pay.paymentMethod,
          amount: new Prisma.Decimal(pay.amount),
          referenceNo: pay.referenceNo ?? null,
          idempotencyKey: crypto.randomUUID(),
          receivedById: actor.userId,
        },
      });

      if (pay.paymentMethod === 'CASH' || pay.paymentMethod === 'MOBILE_WALLET') {
        const cashAcc = await ensureCashAccount(actor.branchId, 'CASH_DRAWER', tx);
        const nextCashBal = cashAcc.currentBalance.add(new Prisma.Decimal(pay.amount));
        await tx.cashAccount.update({
          where: { id: cashAcc.id },
          data: { currentBalance: nextCashBal },
        });
        await tx.cashTransaction.create({
          data: {
            branchId: actor.branchId,
            cashAccountId: cashAcc.id,
            direction: 'IN',
            category: 'SALE',
            amount: new Prisma.Decimal(pay.amount),
            balanceAfter: nextCashBal,
            referenceType: 'SALE',
            referenceId: sale.id,
            description: `POS Receipt ${sale.invoiceNo} (${pay.paymentMethod})`,
            createdById: actor.userId,
          },
        });
      } else if (pay.paymentMethod === 'CARD' || pay.paymentMethod === 'BANK_TRANSFER') {
        const bankAcc = await ensureCashAccount(actor.branchId, 'BANK_ACCOUNT', tx);
        const nextBankBal = bankAcc.currentBalance.add(new Prisma.Decimal(pay.amount));
        await tx.cashAccount.update({
          where: { id: bankAcc.id },
          data: { currentBalance: nextBankBal },
        });
        await tx.bankTransaction.create({
          data: {
            branchId: actor.branchId,
            cashAccountId: bankAcc.id,
            direction: 'IN',
            category: 'SALE',
            amount: new Prisma.Decimal(pay.amount),
            balanceAfter: nextBankBal,
            bankRefNo: pay.referenceNo ?? null,
            referenceType: 'SALE',
            referenceId: sale.id,
            description: `POS ${pay.paymentMethod} ${sale.invoiceNo}`,
            createdById: actor.userId,
          },
        });
      }
    }

    // Customer Credit Balance & Ledger Entry
    if (input.customerId && remainingCredit.gt(0)) {
      const cust = await tx.customer.findUniqueOrThrow({ where: { id: input.customerId } });
      const nextCustBal = cust.currentBalance.add(remainingCredit);
      await tx.customer.update({
        where: { id: cust.id },
        data: { currentBalance: nextCustBal },
      });
      await tx.customerLedgerEntry.create({
        data: {
          branchId: actor.branchId,
          customerId: cust.id,
          entryType: 'DEBIT',
          amount: remainingCredit,
          balanceAfter: nextCustBal,
          referenceType: 'SALE',
          referenceId: sale.id,
          description: `Credit balance for ${sale.invoiceNo}`,
        },
      });
    }

    // Optional Prescription record or attach existing prescription
    if (input.prescriptionId) {
      const existingRx = await tx.prescription.findFirst({
        where: { id: input.prescriptionId, branchId: actor.branchId },
      });
      if (!existingRx) {
        throw new ApiError(404, 'PRESCRIPTION_NOT_FOUND', 'Selected prescription not found');
      }
      if (existingRx.saleId) {
        throw new ApiError(
          400,
          'PRESCRIPTION_ALREADY_ATTACHED',
          'Selected prescription is already attached to a sale',
        );
      }
      await tx.prescription.update({
        where: { id: existingRx.id },
        data: { saleId: sale.id, customerId: existingRx.customerId ?? input.customerId ?? null },
      });
    } else if (input.prescription) {
      await tx.prescription.create({
        data: {
          branchId: actor.branchId,
          saleId: sale.id,
          customerId: input.customerId ?? null,
          patientName: input.prescription.patientName,
          doctorName: input.prescription.doctorName,
          doctorLicense: input.prescription.doctorLicense ?? null,
          diagnosis: input.prescription.notes ?? null,
        },
      });
    }

    // Optional Customer Loyalty Redemption & Accrual
    if (
      input.customerId &&
      tx.loyaltyTransaction &&
      typeof tx.loyaltyTransaction.create === 'function'
    ) {
      const custRecord = await tx.customer.findUnique({ where: { id: input.customerId } });
      if (custRecord) {
        let updatedPts = (custRecord as unknown as { loyaltyPoints?: number }).loyaltyPoints ?? 0;

        if (redeemPoints > 0) {
          updatedPts = Math.max(0, updatedPts - redeemPoints);
          await tx.loyaltyTransaction.create({
            data: {
              branchId: actor.branchId,
              customerId: input.customerId,
              saleId: sale.id,
              type: 'REDEEM',
              points: -redeemPoints,
              pkrValue: loyaltyDiscountDec,
              notes: `Redeemed on invoice ${sale.invoiceNo}`,
            },
          });
        }

        if (pharmacySettings.loyalty.enabled && pharmacySettings.loyalty.pointsPer100Pkr > 0) {
          const earnedPts = Math.floor(
            (toNum(totalAmountDec) / 100) * pharmacySettings.loyalty.pointsPer100Pkr,
          );
          if (earnedPts > 0) {
            updatedPts += earnedPts;
            await tx.loyaltyTransaction.create({
              data: {
                branchId: actor.branchId,
                customerId: input.customerId,
                saleId: sale.id,
                type: 'EARN',
                points: earnedPts,
                pkrValue: new Prisma.Decimal(
                  Math.round(earnedPts * pharmacySettings.loyalty.pkrPerPoint * 100) / 100,
                ),
                notes: `Earned from invoice ${sale.invoiceNo}`,
              },
            });
          }
        }

        await tx.customer.update({
          where: { id: input.customerId },
          data: { loyaltyPoints: updatedPts },
        });
      }
    }

    // Remove held draft if resuming
    if (input.heldSaleId) {
      await tx.sale.deleteMany({
        where: { id: input.heldSaleId, branchId: actor.branchId, status: 'HELD' },
      });
    }

    // Balanced Double-Entry Journal Posting (Revenue, Discounts, Cash/Bank/AR & Batch COGS)
    const cashPaidRaw = input.payments
      .filter((p) => p.paymentMethod === 'CASH' || p.paymentMethod === 'MOBILE_WALLET')
      .reduce((s, p) => s + p.amount, 0);
    const bankPaidRaw = input.payments
      .filter((p) => p.paymentMethod === 'CARD' || p.paymentMethod === 'BANK_TRANSFER')
      .reduce((s, p) => s + p.amount, 0);
    const netSaleNum = toNum(totalAmountDec);
    const cashPortion = Math.min(netSaleNum, cashPaidRaw);
    const bankPortion = Math.max(0, Math.min(netSaleNum - cashPortion, bankPaidRaw));
    const arPortion = toNum(remainingCredit);
    const discountNum = toNum(totalDiscountDec);
    const revCredit = Math.round((toNum(subtotalDec) + toNum(taxDec)) * 100) / 100;

    if (revCredit > 0) {
      await postJournalEntryTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        sourceType: 'SALE',
        sourceId: sale.id,
        description: `POS Sale ${sale.invoiceNo}`,
        lines: [
          ...(cashPortion > 0 ? [{ accountCode: '1010', debit: cashPortion, credit: 0 }] : []),
          ...(bankPortion > 0 ? [{ accountCode: '1020', debit: bankPortion, credit: 0 }] : []),
          ...(arPortion > 0 ? [{ accountCode: '1100', debit: arPortion, credit: 0 }] : []),
          ...(discountNum > 0 ? [{ accountCode: '4020', debit: discountNum, credit: 0 }] : []),
          { accountCode: '4010', debit: 0, credit: revCredit },
        ],
      });
    }

    const totalBatchCogs = preparedItems.reduce(
      (s, it) => s + it.slices.reduce((bs, sl) => bs + toNum(sl.totalCost), 0),
      0,
    );
    if (totalBatchCogs > 0) {
      await postJournalEntryTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        sourceType: 'SALE',
        sourceId: sale.id,
        description: `POS COGS ${sale.invoiceNo}`,
        lines: [
          { accountCode: '5010', debit: totalBatchCogs, credit: 0 },
          { accountCode: '1200', debit: 0, credit: totalBatchCogs },
        ],
      });
    }

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'POS_SALE_COMPLETED',
        entityType: 'SALE',
        entityId: sale.id,
        newValues: {
          invoiceNo: sale.invoiceNo,
          totalAmount: toNum(totalAmountDec),
          paidAmount: toNum(cashAndDigitalPaid),
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return sale.id;
  });

  return hydrateSaleInvoice(saleId, db);
}

export async function holdInvoice(
  input: HoldInvoiceInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<SaleInvoiceDto> {
  const existing = await db.sale.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) return hydrateSaleInvoice(existing.id, db);

  const sale = await db.sale.create({
    data: {
      branchId: actor.branchId,
      customerId: input.customerId ?? null,
      cashierId: actor.userId,
      invoiceNo: generateDocNumber('HOLD'),
      subtotal: new Prisma.Decimal(0),
      discount: new Prisma.Decimal(input.invoiceDiscount),
      tax: new Prisma.Decimal(0),
      totalAmount: new Prisma.Decimal(0),
      paidAmount: new Prisma.Decimal(0),
      status: 'HELD',
      paymentStatus: 'UNPAID',
      idempotencyKey: input.idempotencyKey,
      notes: input.notes ?? null,
      items: {
        create: input.items.map((item) => ({
          medicineId: item.medicineId,
          unitId: item.unitId,
          quantitySold: new Prisma.Decimal(item.quantity),
          quantityBase: Math.max(1, Math.round(item.quantity)),
          unitPrice: new Prisma.Decimal(0),
          discount: new Prisma.Decimal(item.lineDiscount),
          tax: new Prisma.Decimal(0),
          totalPrice: new Prisma.Decimal(0),
        })),
      },
    },
  });

  return hydrateSaleInvoice(sale.id, db);
}

export async function listSales(
  branchId: string,
  statusFilter?: string,
  db: PrismaClient = defaultPrisma,
): Promise<SaleInvoiceDto[]> {
  const rows = await db.sale.findMany({
    where: {
      branchId,
      ...(statusFilter && statusFilter !== 'ALL' ? { status: statusFilter as never } : {}),
    },
    orderBy: { saleDate: 'desc' },
    take: 50,
  });
  return Promise.all(rows.map((r) => hydrateSaleInvoice(r.id, db)));
}

export async function getSaleInvoice(
  branchId: string,
  saleId: string,
  db: PrismaClient = defaultPrisma,
): Promise<SaleInvoiceDto> {
  const sale = await db.sale.findFirst({ where: { id: saleId, branchId } });
  if (!sale) throw new ApiError(404, 'SALE_NOT_FOUND', 'Invoice not found');
  return hydrateSaleInvoice(sale.id, db);
}

export async function cancelSale(
  saleId: string,
  reason: string,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<SaleInvoiceDto> {
  await runInTx(db, async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, branchId: actor.branchId },
      include: { items: { include: { batches: true } }, payments: true },
    });
    if (!sale) throw new ApiError(404, 'SALE_NOT_FOUND', 'Invoice not found');
    if (sale.status === 'CANCELLED' || sale.status === 'VOIDED') {
      throw new ApiError(400, 'ALREADY_CANCELLED', 'Invoice is already cancelled');
    }

    if (sale.status !== 'HELD') {
      for (const item of sale.items) {
        for (const sib of item.batches) {
          const batch = await tx.medicineBatch.findUniqueOrThrow({ where: { id: sib.batchId } });
          const nextQty = batch.quantityAvailable + sib.quantityBase;
          await tx.medicineBatch.update({
            where: { id: sib.batchId },
            data: { quantityAvailable: nextQty },
          });
          await tx.stockMovement.create({
            data: {
              branchId: actor.branchId,
              batchId: sib.batchId,
              movementType: 'SALE_RETURN_IN',
              quantityChange: sib.quantityBase,
              balanceAfter: nextQty,
              referenceType: 'SALE_RETURN',
              referenceId: sale.id,
              notes: `Invoice cancelled: ${reason}`,
              createdById: actor.userId,
            },
          });
        }
      }
    }

    await tx.sale.update({
      where: { id: sale.id },
      data: { status: 'CANCELLED', cancelReason: reason, cancelledAt: new Date() },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'POS_SALE_CANCELLED',
        entityType: 'SALE',
        entityId: sale.id,
        oldValues: { status: sale.status },
        newValues: { status: 'CANCELLED', reason },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });

  return hydrateSaleInvoice(saleId, db);
}

export async function processSalesReturn(
  input: SalesReturnInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<SaleReturnDto> {
  const existingReturn = await db.saleReturn.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    include: { sale: { select: { invoiceNo: true } }, items: true },
  });
  if (existingReturn) {
    return {
      id: existingReturn.id,
      saleId: existingReturn.saleId,
      invoiceNo: existingReturn.sale.invoiceNo,
      returnNo: existingReturn.returnNo,
      refundMethod: existingReturn.refundMethod,
      totalRefund: toNum(existingReturn.totalRefund),
      reason: existingReturn.reason,
      createdAt: existingReturn.createdAt.toISOString(),
      items: existingReturn.items.map((it) => ({
        id: it.id,
        saleItemId: it.saleItemId,
        batchId: it.batchId,
        quantityBase: it.quantityBase,
        refundAmount: toNum(it.refundAmount),
        restocked: it.restocked,
      })),
    };
  }

  const returnId = await runInTx(db, async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: input.saleId, branchId: actor.branchId },
      include: {
        items: {
          include: { batches: true, returnItems: true },
        },
      },
    });
    if (!sale) throw new ApiError(404, 'SALE_NOT_FOUND', 'Original invoice not found');
    if (sale.status === 'HELD' || sale.status === 'CANCELLED' || sale.status === 'VOIDED') {
      throw new ApiError(
        400,
        'INVALID_SALE_STATUS',
        'Cannot process return for this invoice status',
      );
    }

    let totalRefundDec = new Prisma.Decimal(0);
    const preparedLines: Array<{
      saleItemId: string;
      batchId: string;
      quantityBase: number;
      refundAmount: Prisma.Decimal;
      restocked: boolean;
    }> = [];

    for (const reqItem of input.items) {
      const saleItem = sale.items.find((i) => i.id === reqItem.saleItemId);
      if (!saleItem) {
        throw new ApiError(404, 'SALE_ITEM_NOT_FOUND', 'Sale item does not belong to this invoice');
      }

      const alreadyReturned = saleItem.returnItems.reduce((s, r) => s + r.quantityBase, 0);
      const returnable = saleItem.quantityBase - alreadyReturned;
      if (reqItem.quantityBase > returnable) {
        throw new ApiError(
          400,
          'RETURN_QUANTITY_EXCEEDED',
          `Cannot return ${reqItem.quantityBase} base units; only ${returnable} remaining returnable`,
        );
      }

      const batchAllocated = saleItem.batches.find((b) => b.batchId === reqItem.batchId);
      if (!batchAllocated) {
        throw new ApiError(400, 'INVALID_RETURN_BATCH', 'Batch was not part of original sale item');
      }

      const unitRefund = saleItem.totalPrice.div(saleItem.quantityBase);
      const lineRefund = unitRefund.mul(reqItem.quantityBase);
      totalRefundDec = totalRefundDec.add(lineRefund);

      preparedLines.push({
        saleItemId: saleItem.id,
        batchId: reqItem.batchId,
        quantityBase: reqItem.quantityBase,
        refundAmount: lineRefund,
        restocked: reqItem.restocked,
      });
    }

    const saleReturn = await tx.saleReturn.create({
      data: {
        branchId: actor.branchId,
        saleId: sale.id,
        returnNo: generateDocNumber('RET'),
        refundMethod: input.refundMethod,
        totalRefund: totalRefundDec,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        createdById: actor.userId,
      },
    });

    for (const line of preparedLines) {
      await tx.saleReturnItem.create({
        data: {
          saleReturnId: saleReturn.id,
          saleItemId: line.saleItemId,
          batchId: line.batchId,
          quantityBase: line.quantityBase,
          refundAmount: line.refundAmount,
          restocked: line.restocked,
        },
      });

      const batch = await tx.medicineBatch.findUniqueOrThrow({ where: { id: line.batchId } });
      if (line.restocked) {
        const nextQty = batch.quantityAvailable + line.quantityBase;
        await tx.medicineBatch.update({
          where: { id: line.batchId },
          data: { quantityAvailable: nextQty },
        });
        await tx.stockMovement.create({
          data: {
            branchId: actor.branchId,
            batchId: line.batchId,
            movementType: 'SALE_RETURN_IN',
            quantityChange: line.quantityBase,
            balanceAfter: nextQty,
            referenceType: 'SALE_RETURN',
            referenceId: saleReturn.id,
            notes: `Sales return ${saleReturn.returnNo}: ${input.reason}`,
            createdById: actor.userId,
          },
        });
      } else {
        await tx.medicineBatch.update({
          where: { id: line.batchId },
          data: { damagedQuantity: batch.damagedQuantity + line.quantityBase },
        });
        await tx.stockMovement.create({
          data: {
            branchId: actor.branchId,
            batchId: line.batchId,
            movementType: 'DAMAGED_QUARANTINE',
            quantityChange: 0,
            balanceAfter: batch.quantityAvailable,
            referenceType: 'SALE_RETURN',
            referenceId: saleReturn.id,
            notes: `Damaged return ${saleReturn.returnNo}: ${input.reason}`,
            createdById: actor.userId,
          },
        });
      }
    }

    // Check if all items are now fully returned
    const totalSoldBase = sale.items.reduce((s, i) => s + i.quantityBase, 0);
    const totalReturnedPreviously = sale.items.reduce(
      (s, i) => s + i.returnItems.reduce((rs, r) => rs + r.quantityBase, 0),
      0,
    );
    const totalReturnedNow = preparedLines.reduce((s, l) => s + l.quantityBase, 0);
    const nextSaleStatus =
      totalReturnedPreviously + totalReturnedNow >= totalSoldBase
        ? 'FULLY_RETURNED'
        : 'PARTIALLY_RETURNED';

    await tx.sale.update({
      where: { id: sale.id },
      data: { status: nextSaleStatus },
    });

    if (input.refundMethod === 'CASH') {
      const cashAcc = await ensureCashAccount(actor.branchId, 'CASH_DRAWER', tx);
      const nextCashBal = cashAcc.currentBalance.sub(totalRefundDec);
      await tx.cashAccount.update({
        where: { id: cashAcc.id },
        data: { currentBalance: nextCashBal },
      });
      await tx.cashTransaction.create({
        data: {
          branchId: actor.branchId,
          cashAccountId: cashAcc.id,
          direction: 'OUT',
          category: 'REFUND',
          amount: totalRefundDec,
          balanceAfter: nextCashBal,
          referenceType: 'SALE_RETURN',
          referenceId: saleReturn.id,
          description: `Refund for ${sale.invoiceNo} (${saleReturn.returnNo})`,
          createdById: actor.userId,
        },
      });
    } else if (input.refundMethod === 'CREDIT' && sale.customerId) {
      const cust = await tx.customer.findUniqueOrThrow({ where: { id: sale.customerId } });
      const nextCustBal = cust.currentBalance.sub(totalRefundDec);
      await tx.customer.update({
        where: { id: cust.id },
        data: { currentBalance: nextCustBal },
      });
      await tx.customerLedgerEntry.create({
        data: {
          branchId: actor.branchId,
          customerId: cust.id,
          entryType: 'CREDIT',
          amount: totalRefundDec,
          balanceAfter: nextCustBal,
          referenceType: 'SALE_RETURN',
          referenceId: saleReturn.id,
          description: `Credit refund ${saleReturn.returnNo}`,
        },
      });
    }

    const refundCreditCode =
      input.refundMethod === 'CASH' || input.refundMethod === 'MOBILE_WALLET'
        ? '1010'
        : input.refundMethod === 'CREDIT'
          ? '1100'
          : '1020';
    if (totalRefundDec.gt(0)) {
      await postJournalEntryTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        sourceType: 'SALE_RETURN',
        sourceId: saleReturn.id,
        description: `Sales return ${saleReturn.returnNo} (${sale.invoiceNo})`,
        lines: [
          { accountCode: '4020', debit: toNum(totalRefundDec), credit: 0 },
          { accountCode: refundCreditCode, debit: 0, credit: toNum(totalRefundDec) },
        ],
      });
    }

    const restockCogs = preparedLines.reduce((sum, l) => {
      if (!l.restocked) return sum;
      const saleItem = sale.items.find((i) => i.id === l.saleItemId);
      const batchSlice = saleItem?.batches.find((b) => b.batchId === l.batchId);
      return sum + (batchSlice ? l.quantityBase * toNum(batchSlice.unitCost) : 0);
    }, 0);
    if (restockCogs > 0) {
      await postJournalEntryTx(tx, {
        branchId: actor.branchId,
        userId: actor.userId,
        sourceType: 'SALE_RETURN',
        sourceId: saleReturn.id,
        description: `COGS reversal ${saleReturn.returnNo}`,
        lines: [
          { accountCode: '1200', debit: restockCogs, credit: 0 },
          { accountCode: '5010', debit: 0, credit: restockCogs },
        ],
      });
    }

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'POS_SALES_RETURN_PROCESSED',
        entityType: 'SALE_RETURN',
        entityId: saleReturn.id,
        newValues: {
          returnNo: saleReturn.returnNo,
          totalRefund: toNum(totalRefundDec),
          reason: input.reason,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return saleReturn.id;
  });

  const full = await db.saleReturn.findUniqueOrThrow({
    where: { id: returnId },
    include: { sale: { select: { invoiceNo: true } }, items: true },
  });

  return {
    id: full.id,
    saleId: full.saleId,
    invoiceNo: full.sale.invoiceNo,
    returnNo: full.returnNo,
    refundMethod: full.refundMethod,
    totalRefund: toNum(full.totalRefund),
    reason: full.reason,
    createdAt: full.createdAt.toISOString(),
    items: full.items.map((it) => ({
      id: it.id,
      saleItemId: it.saleItemId,
      batchId: it.batchId,
      quantityBase: it.quantityBase,
      refundAmount: toNum(it.refundAmount),
      restocked: it.restocked,
    })),
  };
}
