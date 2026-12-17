import type { AdminDashboardDto, CashierDashboardDto } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { getProfitAndLoss } from './accounting.service.js';
import { getCurrentShift } from './customerShift.service.js';

function toNum(v: unknown): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addMonthsIso(monthStr: string, delta: number): string {
  const [yStr, mStr] = monthStr.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export async function getAdminDashboard(
  branchId: string,
  fromStr: string,
  toStr: string,
  db: PrismaClient = defaultPrisma,
): Promise<AdminDashboardDto> {
  const todayStr = isoDate(new Date());
  const monthStartStr = `${todayStr.slice(0, 7)}-01`;

  const rangeStart = new Date(`${fromStr}T00:00:00.000Z`);
  const rangeEnd = new Date(`${toStr}T23:59:59.999Z`);
  const todayStart = new Date(`${todayStr}T00:00:00.000Z`);
  const near30Cutoff = new Date(todayStart.getTime() + 30 * 86400000);

  const rangePnl = await getProfitAndLoss(branchId, fromStr, toStr, db);
  const todayPnl =
    fromStr === todayStr && toStr === todayStr
      ? rangePnl
      : await getProfitAndLoss(branchId, todayStr, todayStr, db);
  const monthPnl =
    fromStr === monthStartStr && toStr === todayStr
      ? rangePnl
      : await getProfitAndLoss(branchId, monthStartStr, todayStr, db);

  // Fetch multi-month window once for 6-month trend & YoY comparison
  const endMonth = toStr.slice(0, 7);
  const last6Months = Array.from({ length: 6 }, (_, i) => addMonthsIso(endMonth, i - 5));
  const twelveMonthsStart = new Date(`${addMonthsIso(endMonth, -17)}-01T00:00:00.000Z`);

  const [
    medicines,
    batches,
    customers,
    suppliers,
    employees,
    windowSales,
    windowReturns,
    windowExpenses,
  ] = await Promise.all([
    db.medicine.findMany({
      where: { deletedAt: null, isActive: true },
      include: { category: { select: { name: true } } },
    }),
    db.medicineBatch.findMany({ where: { branchId } }),
    db.customer.findMany({ where: { deletedAt: null } }),
    db.supplier.findMany({ where: { deletedAt: null } }),
    db.employee.findMany({ where: { branchId, deletedAt: null, isActive: true } }),
    db.sale.findMany({
      where: {
        branchId,
        saleDate: { gte: twelveMonthsStart, lte: rangeEnd },
        status: { in: ['COMPLETED', 'PARTIALLY_RETURNED', 'FULLY_RETURNED'] },
      },
      include: { items: { include: { batches: true } } },
    }),
    db.saleReturn.findMany({
      where: { branchId, createdAt: { gte: twelveMonthsStart, lte: rangeEnd } },
      include: { items: { include: { saleItem: { include: { batches: true } } } } },
    }),
    db.expense.findMany({
      where: {
        branchId,
        approvalStatus: 'APPROVED',
        expenseDate: { gte: twelveMonthsStart, lte: rangeEnd },
      },
      include: { category: { select: { code: true, name: true } } },
    }),
  ]);

  const medMap = new Map(medicines.map((m) => [m.id, m]));

  // Inventory & Stock Valuation KPIs
  let totalStockValue = 0;
  let nearExpiryBatches = 0;
  let expiredStock = 0;
  const stockByMed = new Map<string, number>();
  const stockCatMap = new Map<string, { valueAtCost: number; units: number }>();
  const criticalAlerts: AdminDashboardDto['criticalAlerts'] = [];

  for (const b of batches) {
    const qty = b.quantityAvailable;
    if (qty <= 0) continue;
    const val = qty * toNum(b.purchasePrice);
    totalStockValue += val;

    const med = medMap.get(b.medicineId);
    const catName = med?.category?.name ?? 'Other';
    const curCat = stockCatMap.get(catName) ?? { valueAtCost: 0, units: 0 };
    curCat.valueAtCost = round2(curCat.valueAtCost + val);
    curCat.units += qty;
    stockCatMap.set(catName, curCat);

    if (b.expiryDate < todayStart) {
      expiredStock += 1;
      if (criticalAlerts.length < 8) {
        criticalAlerts.push({
          type: 'EXPIRED',
          title: `${med?.brandName ?? 'Medicine'} (${b.batchNumber})`,
          subtitle: `${qty} units · Exp ${isoDate(b.expiryDate)}`,
        });
      }
    } else if (!b.isBlocked) {
      stockByMed.set(b.medicineId, (stockByMed.get(b.medicineId) ?? 0) + qty);
      if (b.expiryDate <= near30Cutoff) {
        nearExpiryBatches += 1;
        if (criticalAlerts.length < 8) {
          criticalAlerts.push({
            type: 'NEAR_EXPIRY',
            title: `${med?.brandName ?? 'Medicine'} (${b.batchNumber})`,
            subtitle: `${qty} units · Exp ${isoDate(b.expiryDate)}`,
          });
        }
      }
    }
  }

  let lowStockMedicines = 0;
  for (const m of medicines) {
    const avail = stockByMed.get(m.id) ?? 0;
    if (avail <= m.reorderLevel) {
      lowStockMedicines += 1;
      if (criticalAlerts.length < 8) {
        criticalAlerts.push({
          type: 'LOW_STOCK',
          title: m.brandName,
          subtitle: `${avail} / min ${m.reorderLevel}`,
        });
      }
    }
  }

  const customerReceivables = round2(
    customers
      .filter((c) => toNum(c.currentBalance) > 0)
      .reduce((s, c) => s + toNum(c.currentBalance), 0),
  );
  const supplierPayables = round2(
    suppliers
      .filter((s) => toNum(s.currentBalance) > 0)
      .reduce((sum, s) => sum + toNum(s.currentBalance), 0),
  );

  // Filter sales/expenses inside selected [fromStr..toStr]
  const rangeSales = windowSales.filter((s) => s.saleDate >= rangeStart && s.saleDate <= rangeEnd);
  const rangeExpenses = windowExpenses.filter(
    (e) => e.expenseDate >= rangeStart && e.expenseDate <= rangeEnd,
  );

  // 1. Sales vs Expenses bar chart
  const daySpan = Math.max(1, Math.ceil((rangeEnd.getTime() - rangeStart.getTime()) / 86400000));
  const useMonthlyBuckets = daySpan > 45;
  const svMap = new Map<string, { sales: number; expenses: number }>();
  for (const s of rangeSales) {
    const key = useMonthlyBuckets ? isoDate(s.saleDate).slice(0, 7) : isoDate(s.saleDate);
    const cur = svMap.get(key) ?? { sales: 0, expenses: 0 };
    cur.sales = round2(cur.sales + toNum(s.totalAmount));
    svMap.set(key, cur);
  }
  for (const e of rangeExpenses) {
    const key = useMonthlyBuckets ? isoDate(e.expenseDate).slice(0, 7) : isoDate(e.expenseDate);
    const cur = svMap.get(key) ?? { sales: 0, expenses: 0 };
    cur.expenses = round2(cur.expenses + toNum(e.amount));
    svMap.set(key, cur);
  }
  const salesVsExpenses = Array.from(svMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([period, val]) => ({ period, ...val }));

  // 2. Monthly profit trend (last 6 months) & 6. Monthly revenue comparison
  const monthlyProfitTrend = last6Months.map((ym) => {
    const mSales = windowSales.filter((s) => isoDate(s.saleDate).slice(0, 7) === ym);
    const mReturns = windowReturns.filter((r) => isoDate(r.createdAt).slice(0, 7) === ym);
    const mExp = windowExpenses.filter((e) => isoDate(e.expenseDate).slice(0, 7) === ym);

    const gross = mSales.reduce((s, x) => s + toNum(x.subtotal), 0);
    const disc = mSales.reduce((s, x) => s + toNum(x.discount), 0);
    const retAmt = mReturns.reduce((s, r) => s + toNum(r.totalRefund), 0);
    const netSalesM = gross - retAmt - disc;
    const cogsM = mSales.reduce(
      (s, x) =>
        s +
        x.items.reduce(
          (is, it) => is + it.batches.reduce((bs, b) => bs + toNum(b.totalCost), 0),
          0,
        ),
      0,
    );
    const retCogsM = mReturns.reduce(
      (s, r) =>
        s +
        r.items.reduce((is, ri) => {
          if (!ri.restocked) return is;
          const b = ri.saleItem.batches.find((x) => x.batchId === ri.batchId);
          return is + ri.quantityBase * (b ? toNum(b.unitCost) : 0);
        }, 0),
      0,
    );
    const gp = round2(netSalesM - Math.max(0, cogsM - retCogsM));
    const totalExpM = mExp.reduce((s, e) => s + toNum(e.amount), 0);
    return { month: ym, grossProfit: gp, netProfit: round2(gp - totalExpM) };
  });

  const monthlyRevenueComparison = last6Months.map((ym) => {
    const prevYm = addMonthsIso(ym, -12);
    const curRev = round2(
      windowSales
        .filter((s) => isoDate(s.saleDate).slice(0, 7) === ym)
        .reduce((s, x) => s + toNum(x.totalAmount), 0),
    );
    const prevRev = round2(
      windowSales
        .filter((s) => isoDate(s.saleDate).slice(0, 7) === prevYm)
        .reduce((s, x) => s + toNum(x.totalAmount), 0),
    );
    return { month: ym, currentRevenue: curRev, previousRevenue: prevRev };
  });

  // 3. Expense category pie chart
  const expenseByCategory = [
    ...rangePnl.operatingExpensesByCategory,
    ...(rangePnl.payrollExpense > 0
      ? [{ category: 'Staff Salaries', amount: rangePnl.payrollExpense }]
      : []),
  ];

  // 4. Medicine category sales pie chart & 7. Top-selling medicines
  const catSalesMap = new Map<string, number>();
  const topMedMap = new Map<string, { name: string; quantityBase: number; revenue: number }>();

  for (const s of rangeSales) {
    for (const item of s.items) {
      const med = medMap.get(item.medicineId);
      const catName = med?.category?.name ?? 'Other';
      const rev = toNum(item.totalPrice);
      catSalesMap.set(catName, round2((catSalesMap.get(catName) ?? 0) + rev));

      const prevTop = topMedMap.get(item.medicineId) ?? {
        name: med?.brandName ?? 'Medicine',
        quantityBase: 0,
        revenue: 0,
      };
      prevTop.quantityBase += item.quantityBase;
      prevTop.revenue = round2(prevTop.revenue + rev);
      topMedMap.set(item.medicineId, prevTop);
    }
  }

  const salesByMedicineCategory = Array.from(catSalesMap.entries()).map(([category, amount]) => ({
    category,
    amount,
  }));
  const topSellingMedicines = Array.from(topMedMap.entries())
    .map(([medicineId, val]) => ({ medicineId, ...val }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 7);

  // 5. Weekly sales trend (7 days ending at toStr)
  const weeklySalesTrend: Array<{ day: string; amount: number }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const dStr = isoDate(new Date(rangeEnd.getTime() - i * 86400000));
    const dayAmt = round2(
      windowSales
        .filter((s) => isoDate(s.saleDate) === dStr)
        .reduce((sum, s) => sum + toNum(s.totalAmount), 0),
    );
    weeklySalesTrend.push({ day: dStr, amount: dayAmt });
  }

  // 8. Stock category distribution
  const stockByCategory = Array.from(stockCatMap.entries()).map(([category, val]) => ({
    category,
    ...val,
  }));

  return {
    range: { from: fromStr, to: toStr },
    kpis: {
      todaySales: todayPnl.netSales,
      monthlySales: monthPnl.netSales,
      grossProfit: rangePnl.grossProfit,
      netProfit: rangePnl.netProfit,
      dailyExpenses: round2(todayPnl.operatingExpenses + todayPnl.payrollExpense),
      monthlyExpenses: round2(monthPnl.operatingExpenses + monthPnl.payrollExpense),
      totalStockValue: round2(totalStockValue),
      lowStockMedicines,
      nearExpiryBatches,
      expiredStock,
      customerReceivables,
      supplierPayables,
      totalStaff: employees.length,
    },
    charts: {
      salesVsExpenses,
      monthlyProfitTrend,
      expenseByCategory,
      salesByMedicineCategory,
      weeklySalesTrend,
      monthlyRevenueComparison,
      topSellingMedicines,
      stockByCategory,
    },
    criticalAlerts,
  };
}

export async function getCashierDashboard(
  branchId: string,
  cashierId: string,
  db: PrismaClient = defaultPrisma,
): Promise<CashierDashboardDto> {
  const todayStr = isoDate(new Date());

  const [sales, shift] = await Promise.all([
    db.sale.findMany({
      where: { branchId, cashierId },
      include: {
        customer: { select: { name: true } },
        payments: true,
      },
      orderBy: { saleDate: 'desc' },
      take: 100,
    }),
    getCurrentShift(branchId, cashierId, db),
  ]);

  const heldInvoicesCount = sales.filter((s) => s.status === 'HELD').length;
  const completedToday = sales.filter(
    (s) =>
      isoDate(s.saleDate) === todayStr &&
      (s.status === 'COMPLETED' ||
        s.status === 'PARTIALLY_RETURNED' ||
        s.status === 'FULLY_RETURNED'),
  );

  const todayPersonalSales = round2(
    completedToday.reduce((sum, s) => sum + toNum(s.totalAmount), 0),
  );

  let cashSales = 0;
  let digitalSales = 0;
  for (const s of completedToday) {
    for (const p of s.payments) {
      if (p.paymentMethod === 'CASH') cashSales += toNum(p.amount);
      else if (p.paymentMethod !== 'CREDIT') digitalSales += toNum(p.amount);
    }
  }

  return {
    todayPersonalSales,
    invoiceCount: completedToday.length,
    heldInvoicesCount,
    shift: {
      id: shift?.id ?? null,
      status: shift?.status ?? 'CLOSED',
      openingCash: shift?.openingCash ?? 0,
      expectedCash: shift?.expectedCash ?? round2((shift?.openingCash ?? 0) + cashSales),
      cashSales: round2(cashSales),
      digitalSales: round2(digitalSales),
      openedAt: shift?.openedAt ?? null,
    },
    recentTransactions: sales
      .filter((s) => s.status !== 'HELD')
      .slice(0, 15)
      .map((s) => ({
        id: s.id,
        invoiceNo: s.invoiceNo,
        saleDate: s.saleDate.toISOString(),
        customerName: s.customer?.name ?? 'Walk-in Customer',
        paymentMethod: s.payments[0]?.paymentMethod ?? 'CREDIT',
        totalAmount: toNum(s.totalAmount),
        status: s.status,
      })),
  };
}
