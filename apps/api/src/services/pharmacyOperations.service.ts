import type {
  AdjustLoyaltyPointsInput,
  AppNotificationType,
  ExpiryBatchRowDto,
  ExpiryDashboardDto,
  ExpiryLossRowDto,
  LoyaltyReportDto,
  LoyaltyTransactionDto,
  NotificationDto,
  StockReorderSuggestionDto,
} from '@pharmacy-erp/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';
import { recordAuditLog } from './audit.service.js';
import type { ActorContext } from './inventory.service.js';
import { getPharmacySettings } from './pharmacySettings.service.js';

function toNum(v: unknown): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function getExpiryDashboard(
  branchId: string,
  customPeriodDays: number | undefined,
  db: PrismaClient = defaultPrisma,
): Promise<ExpiryDashboardDto> {
  const settings = await getPharmacySettings(branchId, db);
  const configuredAlertWindows = settings.expiryAlertDays;
  const alertPeriodDays = customPeriodDays ?? Math.max(...configuredAlertWindows, 90);

  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const [batches, writeOffs] = await Promise.all([
    db.medicineBatch.findMany({
      where: { branchId },
      include: {
        medicine: { select: { brandName: true, genericName: true } },
        supplier: { select: { id: true, name: true } },
        purchaseItems: {
          include: {
            purchase: {
              select: {
                supplierId: true,
                supplierInvoiceNo: true,
                supplier: { select: { name: true } },
              },
            },
          },
          take: 1,
        },
      },
      orderBy: { expiryDate: 'asc' },
    }),
    db.stockMovement.findMany({
      where: { branchId, movementType: 'EXPIRED_WRITE_OFF' },
      include: {
        batch: {
          include: {
            medicine: { select: { brandName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    }),
  ]);

  let expiredBatchesCount = 0;
  let expiredUnits = 0;
  let expiredStockCostValue = 0;
  let expiringSoonCount = 0;
  let expiring30Count = 0;
  let expiring60Count = 0;
  let expiring90Count = 0;
  let returnEligibleCount = 0;

  const batchRows: ExpiryBatchRowDto[] = [];
  const unsoldExpiredLoss: ExpiryLossRowDto[] = [];

  for (const b of batches) {
    const daysToExpiry = Math.ceil((b.expiryDate.getTime() - todayStart.getTime()) / 86400000);
    const status: ExpiryBatchRowDto['expiryStatus'] =
      daysToExpiry < 0
        ? 'EXPIRED'
        : daysToExpiry <= 30
          ? 'EXPIRING_30'
          : daysToExpiry <= 60
            ? 'EXPIRING_60'
            : daysToExpiry <= 90
              ? 'EXPIRING_90'
              : 'VALID';

    const qty = b.quantityAvailable;
    const cost = toNum(b.purchasePrice);
    const costValue = round2(qty * cost);

    const linkedPo = b.purchaseItems?.[0]?.purchase;
    const supplierId = b.supplier?.id ?? linkedPo?.supplierId ?? b.supplierId ?? null;
    const supplierName = b.supplier?.name ?? linkedPo?.supplier?.name ?? null;
    const returnEligible = qty > 0 && Boolean(supplierId) && daysToExpiry <= alertPeriodDays;

    if (qty > 0) {
      if (daysToExpiry < 0) {
        expiredBatchesCount += 1;
        expiredUnits += qty;
        expiredStockCostValue = round2(expiredStockCostValue + costValue);
        unsoldExpiredLoss.push({
          id: `unsold-${b.id}`,
          date: b.expiryDate.toISOString(),
          batchId: b.id,
          batchNumber: b.batchNumber,
          medicineName: b.medicine.brandName,
          quantityLost: qty,
          unitCost: cost,
          lossValue: costValue,
          source: 'UNSOLD_EXPIRED',
          notes: 'Expired remaining stock awaiting write-off or supplier return',
        });
      } else {
        if (daysToExpiry <= alertPeriodDays) expiringSoonCount += 1;
        if (daysToExpiry <= 30) expiring30Count += 1;
        else if (daysToExpiry <= 60) expiring60Count += 1;
        else if (daysToExpiry <= 90) expiring90Count += 1;
      }
      if (returnEligible) returnEligibleCount += 1;
    }

    if (qty > 0 || daysToExpiry <= alertPeriodDays) {
      batchRows.push({
        id: b.id,
        medicineId: b.medicineId,
        brandName: b.medicine.brandName,
        genericName: b.medicine.genericName,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate.toISOString(),
        daysToExpiry,
        expiryStatus: status,
        quantityAvailable: qty,
        purchasePrice: cost,
        costValue,
        isBlocked: b.isBlocked,
        supplierId,
        supplierName,
        purchaseInvoiceNo: linkedPo?.supplierInvoiceNo ?? null,
        returnEligible,
      });
    }
  }

  let writtenOffLossValue = 0;
  const writeOffRows: ExpiryLossRowDto[] = writeOffs.map((m) => {
    const qtyLost = Math.abs(m.quantityChange);
    const unitCost = toNum(m.batch.purchasePrice);
    const lossValue = round2(qtyLost * unitCost);
    writtenOffLossValue = round2(writtenOffLossValue + lossValue);
    return {
      id: m.id,
      date: m.createdAt.toISOString(),
      batchId: m.batchId,
      batchNumber: m.batch.batchNumber,
      medicineName: m.batch.medicine.brandName,
      quantityLost: qtyLost,
      unitCost,
      lossValue,
      source: 'WRITE_OFF',
      notes: m.notes,
    };
  });

  return {
    alertPeriodDays,
    configuredAlertWindows,
    summary: {
      expiredBatchesCount,
      expiredUnits,
      expiredStockCostValue,
      expiringSoonCount,
      expiring30Count,
      expiring60Count,
      expiring90Count,
      returnEligibleCount,
      writtenOffLossValue,
    },
    batches: batchRows,
    lossReport: [...writeOffRows, ...unsoldExpiredLoss],
  };
}

export async function getStockReorderSuggestions(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<StockReorderSuggestionDto[]> {
  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const [medicines, batches, openPurchases] = await Promise.all([
    db.medicine.findMany({
      where: { deletedAt: null, isActive: true },
      include: {
        preferredSupplier: { select: { id: true, name: true } },
      },
      orderBy: { brandName: 'asc' },
    }),
    db.medicineBatch.findMany({
      where: { branchId, isBlocked: false, quantityAvailable: { gt: 0 } },
    }),
    db.purchase.findMany({
      where: {
        branchId,
        status: { in: ['DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED'] },
      },
      include: { items: true },
    }),
  ]);

  const availByMed = new Map<string, number>();
  for (const b of batches) {
    if (b.expiryDate < todayStart) continue;
    availByMed.set(b.medicineId, (availByMed.get(b.medicineId) ?? 0) + b.quantityAvailable);
  }

  const pendingByMed = new Map<string, number>();
  for (const po of openPurchases) {
    for (const item of po.items) {
      const rem = Math.max(0, item.quantityBase - item.quantityReceivedBase);
      if (rem > 0) {
        pendingByMed.set(item.medicineId, (pendingByMed.get(item.medicineId) ?? 0) + rem);
      }
    }
  }

  const suggestions: StockReorderSuggestionDto[] = [];
  for (const m of medicines) {
    const availableStockBase = availByMed.get(m.id) ?? 0;
    const pendingOrderQty = pendingByMed.get(m.id) ?? 0;
    if (availableStockBase > m.reorderLevel && pendingOrderQty === 0) continue;

    const targetStock = Math.max(m.reorderLevel * 2, m.reorderLevel + 10);
    const suggestedOrderQty = Math.max(0, targetStock - availableStockBase - pendingOrderQty);
    const unitCost = toNum(m.defaultPurchasePrice);
    suggestions.push({
      medicineId: m.id,
      sku: m.sku,
      brandName: m.brandName,
      genericName: m.genericName,
      reorderLevel: m.reorderLevel,
      availableStockBase,
      pendingOrderQty,
      suggestedOrderQty,
      preferredSupplierId: m.preferredSupplier?.id ?? m.preferredSupplierId ?? null,
      preferredSupplierName: m.preferredSupplier?.name ?? null,
      estimatedUnitCost: unitCost,
      estimatedOrderCost: round2(suggestedOrderQty * unitCost),
      hasPendingPo: pendingOrderQty > 0,
    });
  }

  return suggestions.sort((a, b) => a.availableStockBase - b.availableStockBase);
}

export async function setMedicinePreferredSupplier(
  medicineId: string,
  preferredSupplierId: string | null,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const med = await db.medicine.findUnique({ where: { id: medicineId } });
  if (!med) throw new ApiError(404, 'MEDICINE_NOT_FOUND', 'Medicine not found');

  if (preferredSupplierId) {
    const sup = await db.supplier.findUnique({ where: { id: preferredSupplierId } });
    if (!sup || sup.deletedAt !== null) {
      throw new ApiError(404, 'SUPPLIER_NOT_FOUND', 'Preferred supplier not found');
    }
  }

  const updated = await db.medicine.update({
    where: { id: medicineId },
    data: { preferredSupplierId },
    include: { preferredSupplier: { select: { id: true, name: true } } },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'MEDICINE_PREFERRED_SUPPLIER_UPDATE',
      entityType: 'MEDICINE',
      entityId: medicineId,
      oldValues: { preferredSupplierId: med.preferredSupplierId },
      newValues: { preferredSupplierId },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return updated;
}

export async function getLoyaltyReport(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<LoyaltyReportDto> {
  const settings = await getPharmacySettings(branchId, db);
  const [customers, transactions] = await Promise.all([
    db.customer.findMany({ where: { deletedAt: null, isActive: true } }),
    db.loyaltyTransaction.findMany({
      where: { branchId },
      include: {
        customer: { select: { name: true } },
        sale: { select: { invoiceNo: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
  ]);

  let totalPointsOutstanding = 0;
  const topMembers = customers
    .map((c) => {
      const pts = c.loyaltyPoints ?? 0;
      totalPointsOutstanding += pts;
      return {
        customerId: c.id,
        customerName: c.name,
        phone: c.phone,
        loyaltyPoints: pts,
        redeemablePkr: round2(pts * settings.loyalty.pkrPerPoint),
      };
    })
    .filter((c) => c.loyaltyPoints > 0)
    .sort((a, b) => b.loyaltyPoints - a.loyaltyPoints)
    .slice(0, 25);

  let totalPointsIssued = 0;
  let totalPointsRedeemed = 0;
  let totalRedemptionValuePkr = 0;

  const recentTransactions: LoyaltyTransactionDto[] = transactions.map((tx) => {
    if (tx.type === 'EARN' || (tx.type === 'ADJUST' && tx.points > 0)) {
      totalPointsIssued += tx.points;
    } else if (tx.type === 'REDEEM') {
      totalPointsRedeemed += Math.abs(tx.points);
      totalRedemptionValuePkr = round2(totalRedemptionValuePkr + toNum(tx.pkrValue));
    }
    return {
      id: tx.id,
      customerId: tx.customerId,
      customerName: tx.customer.name,
      saleId: tx.saleId,
      invoiceNo: tx.sale?.invoiceNo ?? null,
      type: tx.type,
      points: tx.points,
      pkrValue: toNum(tx.pkrValue),
      notes: tx.notes,
      createdAt: tx.createdAt.toISOString(),
    };
  });

  return {
    config: settings.loyalty,
    totalPointsOutstanding,
    totalPointsIssued,
    totalPointsRedeemed,
    totalRedemptionValuePkr,
    topMembers,
    recentTransactions,
  };
}

export async function adjustLoyaltyPoints(
  input: AdjustLoyaltyPointsInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<LoyaltyTransactionDto> {
  const settings = await getPharmacySettings(actor.branchId, db);
  const cust = await db.customer.findUnique({ where: { id: input.customerId } });
  if (!cust || cust.deletedAt !== null) {
    throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found');
  }

  const nextPoints = (cust.loyaltyPoints ?? 0) + input.pointsDelta;
  if (nextPoints < 0) {
    throw new ApiError(400, 'INSUFFICIENT_LOYALTY_POINTS', 'Customer points cannot go negative');
  }

  await db.customer.update({
    where: { id: cust.id },
    data: { loyaltyPoints: nextPoints },
  });

  const tx = await db.loyaltyTransaction.create({
    data: {
      branchId: actor.branchId,
      customerId: cust.id,
      type: 'ADJUST',
      points: input.pointsDelta,
      pkrValue: new Prisma.Decimal(
        round2(Math.abs(input.pointsDelta) * settings.loyalty.pkrPerPoint),
      ),
      notes: input.notes,
    },
    include: {
      customer: { select: { name: true } },
    },
  });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'LOYALTY_ADJUST',
      entityType: 'CUSTOMER',
      entityId: cust.id,
      oldValues: { loyaltyPoints: cust.loyaltyPoints ?? 0 },
      newValues: { loyaltyPoints: nextPoints, delta: input.pointsDelta },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return {
    id: tx.id,
    customerId: tx.customerId,
    customerName: tx.customer.name,
    saleId: tx.saleId,
    invoiceNo: null,
    type: tx.type,
    points: tx.points,
    pkrValue: toNum(tx.pkrValue),
    notes: tx.notes,
    createdAt: tx.createdAt.toISOString(),
  };
}

export async function syncAndListNotifications(
  branchId: string,
  unreadOnly = false,
  db: PrismaClient = defaultPrisma,
): Promise<NotificationDto[]> {
  const settings = await getPharmacySettings(branchId, db);
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const monthYm = todayStr.slice(0, 7);
  const todayStart = new Date(`${todayStr}T00:00:00.000Z`);
  const maxExpiryDays = Math.max(...settings.expiryAlertDays, 30);
  const expiryCutoff = new Date(todayStart.getTime() + maxExpiryDays * 86400000);
  const sevenDaysAhead = new Date(todayStart.getTime() + 7 * 86400000);
  const threeDaysAhead = new Date(todayStart.getTime() + 3 * 86400000);

  const [
    medicines,
    batches,
    purchases,
    suppliers,
    customers,
    payrolls,
    recurringExpenses,
    existingNotifs,
  ] = await Promise.all([
    db.medicine.findMany({ where: { deletedAt: null, isActive: true } }),
    db.medicineBatch.findMany({
      where: { branchId, quantityAvailable: { gt: 0 } },
      include: { medicine: { select: { brandName: true } } },
    }),
    db.purchase.findMany({
      where: {
        branchId,
        status: { in: ['RECEIVED', 'PARTIALLY_RECEIVED', 'ORDERED'] },
        dueDate: { lte: sevenDaysAhead },
      },
      include: { supplier: { select: { name: true } } },
    }),
    db.supplier.findMany({ where: { deletedAt: null, isActive: true } }),
    db.customer.findMany({ where: { deletedAt: null, isActive: true } }),
    db.payroll.findMany({ where: { branchId, payrollMonth: monthYm } }),
    db.recurringExpense.findMany({ where: { branchId, isActive: true } }),
    db.notification.findMany({ where: { branchId, isRead: false } }),
  ]);

  const activeKeys = new Set(existingNotifs.map((n) => n.sourceKey).filter(Boolean));
  const pendingCreate: Array<{
    type: AppNotificationType;
    sourceKey: string;
    title: string;
    message: string;
  }> = [];

  const enqueue = (
    type: AppNotificationType,
    sourceKey: string,
    title: string,
    message: string,
  ) => {
    if (!activeKeys.has(sourceKey)) {
      activeKeys.add(sourceKey);
      pendingCreate.push({ type, sourceKey, title, message });
    }
  };

  // 1. Expiry alerts + stock sums
  const stockByMed = new Map<string, number>();
  for (const b of batches) {
    if (b.expiryDate < todayStart) {
      enqueue(
        'EXPIRY_CRITICAL',
        `EXPIRY_EXPIRED:${b.id}`,
        `Expired Batch: ${b.medicine.brandName}`,
        `Batch ${b.batchNumber} expired on ${b.expiryDate.toISOString().slice(0, 10)} (${b.quantityAvailable} units remaining).`,
      );
    } else {
      if (!b.isBlocked) {
        stockByMed.set(b.medicineId, (stockByMed.get(b.medicineId) ?? 0) + b.quantityAvailable);
      }
      if (b.expiryDate <= expiryCutoff) {
        enqueue(
          'EXPIRY_WARNING',
          `EXPIRY_SOON:${b.id}`,
          `Expiring Soon: ${b.medicine.brandName}`,
          `Batch ${b.batchNumber} expires on ${b.expiryDate.toISOString().slice(0, 10)} (${b.quantityAvailable} units).`,
        );
      }
    }
  }

  // 2. Low stock
  for (const m of medicines) {
    const avail = stockByMed.get(m.id) ?? 0;
    if (avail <= m.reorderLevel) {
      enqueue(
        'LOW_STOCK',
        `LOW_STOCK:${m.id}`,
        `Low Stock: ${m.brandName}`,
        `Available stock (${avail}) is at or below reorder level (${m.reorderLevel}).`,
      );
    }
  }

  // 3. Purchase due dates
  for (const p of purchases) {
    const rem = round2(toNum(p.totalAmount) - toNum(p.paidAmount));
    if (rem > 0 && p.dueDate) {
      enqueue(
        'PAYMENT_DUE',
        `PURCHASE_DUE:${p.id}`,
        `Purchase Payment Due: ${p.invoiceNo}`,
        `${p.supplier.name} invoice due ${p.dueDate.toISOString().slice(0, 10)} — PKR ${rem.toLocaleString()} outstanding.`,
      );
    }
  }

  // 4. Supplier outstanding balances
  for (const s of suppliers) {
    const bal = toNum(s.currentBalance);
    if (bal >= settings.supplierPayableAlertThreshold && bal > 0) {
      enqueue(
        'SUPPLIER_PAYABLE',
        `SUPPLIER_BAL:${s.id}`,
        `Supplier Payable Alert: ${s.name}`,
        `Outstanding balance PKR ${bal.toLocaleString()} exceeds alert threshold.`,
      );
    }
  }

  // 5. Customer credit limits
  for (const c of customers) {
    const limit = toNum(c.creditLimit);
    const bal = toNum(c.currentBalance);
    if (limit > 0 && bal >= (limit * settings.customerCreditWarningPercent) / 100) {
      enqueue(
        'CUSTOMER_CREDIT_LIMIT',
        `CUST_CREDIT:${c.id}`,
        `Customer Credit Warning: ${c.name}`,
        `Receivable balance PKR ${bal.toLocaleString()} is at ${Math.round((bal / limit) * 100)}% of credit limit.`,
      );
    }
  }

  // 6. Payroll reminder
  const dayOfMonth = now.getUTCDate();
  const hasFinalizedPayroll = payrolls.some((p) => p.status === 'FINALIZED' || p.status === 'PAID');
  if (dayOfMonth >= 25 && !hasFinalizedPayroll) {
    enqueue(
      'PAYROLL_REMINDER',
      `PAYROLL_REMINDER:${monthYm}`,
      `Monthly Payroll Reminder (${monthYm})`,
      `Payroll for ${monthYm} has not been finalized yet.`,
    );
  }

  // 7. Recurring expense reminders
  for (const rec of recurringExpenses) {
    if (rec.nextDueDate <= threeDaysAhead) {
      enqueue(
        'RECURRING_EXPENSE_REMINDER',
        `REC_EXPENSE:${rec.id}:${rec.nextDueDate.toISOString().slice(0, 10)}`,
        `Recurring Expense Due: ${rec.title}`,
        `Scheduled PKR ${toNum(rec.amount).toLocaleString()} due on ${rec.nextDueDate.toISOString().slice(0, 10)}.`,
      );
    }
  }

  for (const item of pendingCreate) {
    await db.notification.create({
      data: {
        branchId,
        type: item.type,
        sourceKey: item.sourceKey,
        title: item.title,
        message: item.message,
        isRead: false,
      },
    });
  }

  const rows = await db.notification.findMany({
    where: {
      branchId,
      ...(unreadOnly ? { isRead: false } : {}),
    },
    orderBy: [{ isRead: 'asc' }, { createdAt: 'desc' }],
    take: 100,
  });

  return rows.map((n) => ({
    id: n.id,
    type: n.type as AppNotificationType,
    title: n.title,
    message: n.message,
    isRead: n.isRead,
    sourceKey: n.sourceKey,
    createdAt: n.createdAt.toISOString(),
  }));
}

export async function markNotificationRead(
  branchId: string,
  id: string,
  db: PrismaClient = defaultPrisma,
): Promise<void> {
  const row = await db.notification.findFirst({ where: { id, branchId } });
  if (!row) throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
  await db.notification.update({ where: { id }, data: { isRead: true } });
}

export async function markAllNotificationsRead(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<void> {
  await db.notification.updateMany({ where: { branchId, isRead: false }, data: { isRead: true } });
}
