import { Router, type Response } from 'express';
import { exportQuerySchema, PERMISSIONS, type PermissionCode } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import { getProfitAndLoss } from '../../services/accounting.service.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { listBatches } from '../../services/inventory.service.js';
import {
  getExpiryDashboard,
  getLoyaltyReport,
  getStockReorderSuggestions,
} from '../../services/pharmacyOperations.service.js';
import {
  buildCsvBuffer,
  buildPdfBuffer,
  buildXlsxBuffer,
  type ExportTable,
} from '../../utils/dataExporter.js';

function sendExport(
  res: Response,
  filenameBase: string,
  format: 'csv' | 'xlsx' | 'pdf',
  table: ExportTable,
) {
  if (format === 'xlsx') {
    const buf = buildXlsxBuffer(table);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xlsx"`);
    res.send(buf);
    return;
  }

  if (format === 'pdf') {
    const buf = buildPdfBuffer(table);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.pdf"`);
    res.send(buf);
    return;
  }

  const buf = buildCsvBuffer(table);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.csv"`);
  res.send(buf);
}

export function createExportsRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  const registerExport = (
    path: string,
    permission: PermissionCode,
    reportKey: string,
    buildTable: (req: Parameters<Parameters<typeof router.get>[1]>[0]) => Promise<ExportTable>,
  ) => {
    router.get(
      path,
      requirePermission(permission),
      validateRequest({ query: exportQuerySchema }),
      async (req, res, next) => {
        try {
          const format = (req.query.format as 'csv' | 'xlsx' | 'pdf' | undefined) ?? 'csv';
          const table = await buildTable(req);
          await recordAuditLog(
            {
              branchId: req.auth!.user.branchId,
              userId: req.auth!.user.id,
              action: 'DATA_EXPORT',
              entityType: 'EXPORT',
              entityId: reportKey,
              newValues: { format, rowCount: table.rows.length },
              ipAddress: req.ip ?? null,
              userAgent: req.get('user-agent') ?? null,
            },
            db,
          );
          sendExport(res, `${reportKey}-${new Date().toISOString().slice(0, 10)}`, format, table);
        } catch (err) {
          next(err);
        }
      },
    );
  };

  registerExport(
    '/inventory-valuation',
    PERMISSIONS.PURCHASE_COST_VIEW,
    'inventory-valuation',
    async (req) => {
      const batches = await listBatches(req.auth!.user.branchId, {}, db);
      const medTotals = new Map<
        string,
        { brandName: string; batchCount: number; qty: number; cost: number; retail: number }
      >();
      let totalCost = 0;
      let totalRetail = 0;
      for (const b of batches) {
        if (b.quantityAvailable <= 0) continue;
        const retailVal = Math.round(b.quantityAvailable * b.salePrice * 100) / 100;
        totalCost += b.valuationCost;
        totalRetail += retailVal;
        const cur = medTotals.get(b.medicineId) ?? {
          brandName: b.medicineName,
          batchCount: 0,
          qty: 0,
          cost: 0,
          retail: 0,
        };
        cur.batchCount += 1;
        cur.qty += b.quantityAvailable;
        cur.cost = Math.round((cur.cost + b.valuationCost) * 100) / 100;
        cur.retail = Math.round((cur.retail + retailVal) * 100) / 100;
        medTotals.set(b.medicineId, cur);
      }
      return {
        title: 'Pharmacy Inventory Valuation Report',
        subtitle: `Total Cost Value: PKR ${totalCost.toFixed(2)} | Total Retail Value: PKR ${totalRetail.toFixed(2)}`,
        headers: ['Medicine', 'Batches', 'Qty Base', 'Cost Value (PKR)', 'Retail Value (PKR)'],
        rows: Array.from(medTotals.values()).map((m) => [
          m.brandName,
          m.batchCount,
          m.qty,
          m.cost,
          m.retail,
        ]),
      };
    },
  );

  registerExport('/expiry-loss', PERMISSIONS.PURCHASE_COST_VIEW, 'expiry-loss', async (req) => {
    const days = typeof req.query.days === 'string' ? Number(req.query.days) : undefined;
    const exp = await getExpiryDashboard(req.auth!.user.branchId, days, db);
    return {
      title: 'Expiry & Write-Off Loss Report',
      subtitle: `Expired Stock Value: PKR ${exp.summary.expiredStockCostValue.toFixed(2)} | Written Off: PKR ${exp.summary.writtenOffLossValue.toFixed(2)}`,
      headers: [
        'Date',
        'Medicine',
        'Batch',
        'Source',
        'Qty Lost',
        'Unit Cost (PKR)',
        'Loss Value (PKR)',
      ],
      rows: exp.lossReport.map((r) => [
        r.date.slice(0, 10),
        r.medicineName,
        r.batchNumber,
        r.source,
        r.quantityLost,
        r.unitCost,
        r.lossValue,
      ]),
    };
  });

  registerExport(
    '/reorder-suggestions',
    PERMISSIONS.PURCHASE_CREATE,
    'reorder-suggestions',
    async (req) => {
      const rows = await getStockReorderSuggestions(req.auth!.user.branchId, db);
      return {
        title: 'Stock Reorder Suggestions',
        headers: [
          'SKU',
          'Brand',
          'Available',
          'Reorder Level',
          'Pending PO Qty',
          'Suggested Qty',
          'Preferred Supplier',
          'Est. Cost (PKR)',
        ],
        rows: rows.map((r) => [
          r.sku,
          r.brandName,
          r.availableStockBase,
          r.reorderLevel,
          r.pendingOrderQty,
          r.suggestedOrderQty,
          r.preferredSupplierName ?? '-',
          r.estimatedOrderCost,
        ]),
      };
    },
  );

  registerExport('/sales-summary', PERMISSIONS.SALES_HISTORY_VIEW, 'sales-summary', async (req) => {
    const from =
      (req.query.from as string | undefined) ?? `${new Date().toISOString().slice(0, 7)}-01`;
    const to = (req.query.to as string | undefined) ?? new Date().toISOString().slice(0, 10);
    const sales = await db.sale.findMany({
      where: {
        branchId: req.auth!.user.branchId,
        saleDate: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T23:59:59.999Z`) },
      },
      include: { customer: { select: { name: true } } },
      orderBy: { saleDate: 'desc' },
    });
    return {
      title: 'Sales Summary Report',
      subtitle: `Period: ${from} to ${to}`,
      headers: ['Invoice No', 'Date', 'Customer', 'Status', 'Total (PKR)', 'Paid (PKR)'],
      rows: sales.map((s) => [
        s.invoiceNo,
        s.saleDate.toISOString().slice(0, 10),
        s.customer?.name ?? 'Walk-in',
        s.status,
        Number(s.totalAmount),
        Number(s.paidAmount),
      ]),
    };
  });

  registerExport('/profit-loss', PERMISSIONS.REPORTS_PROFIT, 'profit-loss', async (req) => {
    const from =
      (req.query.from as string | undefined) ?? `${new Date().toISOString().slice(0, 7)}-01`;
    const to = (req.query.to as string | undefined) ?? new Date().toISOString().slice(0, 10);
    const pnl = await getProfitAndLoss(req.auth!.user.branchId, from, to, db);
    return {
      title: 'Profit & Loss Statement',
      subtitle: `Period: ${from} to ${to}`,
      headers: ['Metric', 'Amount (PKR)'],
      rows: [
        ['Gross Sales', pnl.grossSales],
        ['Sales Returns', -pnl.salesReturns],
        ['Sales Discounts', -pnl.salesDiscounts],
        ['Net Sales', pnl.netSales],
        ['Cost of Goods Sold (COGS)', -pnl.cogs],
        ['Gross Profit', pnl.grossProfit],
        ['Operating Expenses', -pnl.operatingExpenses],
        ['Payroll Expense', -pnl.payrollExpense],
        ['Net Profit', pnl.netProfit],
      ],
    };
  });

  registerExport(
    '/expenses-summary',
    PERMISSIONS.EXPENSES_VIEW,
    'expenses-summary',
    async (req) => {
      const rows = await db.expense.findMany({
        where: { branchId: req.auth!.user.branchId },
        include: { category: { select: { name: true } } },
        orderBy: { expenseDate: 'desc' },
        take: 200,
      });
      return {
        title: 'Expenses Summary Report',
        headers: ['Date', 'Category', 'Description', 'Status', 'Method', 'Amount (PKR)'],
        rows: rows.map((e) => [
          e.expenseDate.toISOString().slice(0, 10),
          e.category?.name ?? '-',
          e.description,
          e.approvalStatus,
          e.paymentMethod,
          Number(e.amount),
        ]),
      };
    },
  );

  registerExport('/payroll-summary', PERMISSIONS.PAYROLL_VIEW, 'payroll-summary', async (req) => {
    const runs = await db.payroll.findMany({
      where: { branchId: req.auth!.user.branchId },
      include: { employee: { select: { empCode: true, fullName: true } } },
      orderBy: [{ payrollMonth: 'desc' }],
      take: 200,
    });
    return {
      title: 'Payroll Summary Report',
      headers: [
        'Month',
        'Employee',
        'Gross (PKR)',
        'Bonuses',
        'Deductions',
        'Net Payable (PKR)',
        'Paid',
        'Status',
      ],
      rows: runs.map((p) => [
        p.payrollMonth,
        `${p.employee.empCode} ${p.employee.fullName}`,
        Number(p.grossSalary),
        Number(p.bonuses) + Number(p.overtimePay),
        Number(p.totalDeductions),
        Number(p.netPayable),
        Number(p.paidAmount),
        p.status,
      ]),
    };
  });

  registerExport('/loyalty-report', PERMISSIONS.CUSTOMERS_MANAGE, 'loyalty-report', async (req) => {
    const report = await getLoyaltyReport(req.auth!.user.branchId, db);
    return {
      title: 'Customer Loyalty Program Report',
      subtitle: `Outstanding Points: ${report.totalPointsOutstanding} | Issued: ${report.totalPointsIssued} | Redeemed: ${report.totalPointsRedeemed}`,
      headers: ['Customer', 'Phone', 'Points Balance', 'Redeemable Value (PKR)'],
      rows: report.topMembers.map((m) => [
        m.customerName,
        m.phone ?? '-',
        m.loyaltyPoints,
        m.redeemablePkr,
      ]),
    };
  });

  registerExport('/audit-logs', PERMISSIONS.AUDIT_VIEW, 'audit-logs', async (req) => {
    const logs = await db.auditLog.findMany({
      where: { branchId: req.auth!.user.branchId },
      include: { user: { select: { username: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return {
      title: 'System Audit Trail Export',
      headers: ['Timestamp (UTC)', 'Action', 'Entity', 'Actor', 'IP Address'],
      rows: logs.map((l) => [
        l.createdAt.toISOString(),
        l.action,
        l.entityType,
        l.user?.username ?? 'System',
        l.ipAddress ?? '-',
      ]),
    };
  });

  return router;
}
