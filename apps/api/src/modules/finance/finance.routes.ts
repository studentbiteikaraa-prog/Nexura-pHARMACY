import { Router } from 'express';
import {
  approveExpenseSchema,
  cashAdjustmentSchema,
  cashTransferSchema,
  createAccountSchema,
  createCashAccountSchema,
  createExpenseCategorySchema,
  createExpenseSchema,
  createJournalEntrySchema,
  createRecurringExpenseSchema,
  otherIncomeSchema,
  PERMISSIONS,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  approveExpense,
  createCashAccount,
  createChartAccount,
  createExpense,
  createExpenseCategory,
  createManualJournalEntry,
  createRecurringExpense,
  generateDueRecurringExpenses,
  getCashAndBankBook,
  getDailyCashSummary,
  getFinancialReportsOverview,
  getProfitAndLoss,
  listCashAccounts,
  listChartOfAccounts,
  listExpenseCategories,
  listExpenses,
  listJournalEntries,
  listRecurringExpenses,
  recordCashAdjustment,
  recordCashTransfer,
  recordOtherIncome,
} from '../../services/accounting.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createFinanceRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  const actorOf = (req: import('express').Request) => ({
    userId: req.auth!.user.id,
    branchId: req.auth!.user.branchId,
    ipAddress: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  });

  // Expense Categories
  router.get(
    '/expense-categories',
    requireAnyPermission(PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_MANAGE),
    async (_req, res, next) => {
      try {
        sendSuccess(res, await listExpenseCategories(db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/expense-categories',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ body: createExpenseCategorySchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await createExpenseCategory(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  // Expenses
  router.get(
    '/expenses',
    requireAnyPermission(PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_MANAGE),
    async (req, res, next) => {
      try {
        const from = typeof req.query.from === 'string' ? req.query.from : undefined;
        const to = typeof req.query.to === 'string' ? req.query.to : undefined;
        const categoryId =
          typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
        const approvalStatus =
          typeof req.query.approvalStatus === 'string' ? req.query.approvalStatus : undefined;
        sendSuccess(
          res,
          await listExpenses(req.auth!.user.branchId, { from, to, categoryId, approvalStatus }, db),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/expenses',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ body: createExpenseSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await createExpense(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/expenses/:id/approve',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ params: z.object({ id: uuidSchema }), body: approveExpenseSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await approveExpense(req.params.id!, req.body, actorOf(req), db));
      } catch (err) {
        next(err);
      }
    },
  );

  // Recurring Expenses
  router.get(
    '/recurring-expenses',
    requireAnyPermission(PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_MANAGE),
    async (req, res, next) => {
      try {
        sendSuccess(res, await listRecurringExpenses(req.auth!.user.branchId, db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/recurring-expenses',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ body: createRecurringExpenseSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await createRecurringExpense(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/recurring-expenses/generate-due',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    async (req, res, next) => {
      try {
        const asOfDate =
          typeof req.body?.asOfDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.asOfDate)
            ? req.body.asOfDate
            : new Date().toISOString().slice(0, 10);
        sendSuccess(res, await generateDueRecurringExpenses(asOfDate, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  // Cash Accounts, Transfers, Adjustments, Cashbook & Bankbook
  router.get(
    '/accounts',
    requireAnyPermission(PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_MANAGE),
    async (req, res, next) => {
      try {
        sendSuccess(res, await listCashAccounts(req.auth!.user.branchId, db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/accounts',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ body: createCashAccountSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await createCashAccount(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/cash-transfers',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ body: cashTransferSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await recordCashTransfer(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/cash-adjustments',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ body: cashAdjustmentSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await recordCashAdjustment(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/other-income',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ body: otherIncomeSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await recordOtherIncome(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/cashbook',
    requireAnyPermission(PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_MANAGE),
    async (req, res, next) => {
      try {
        const from = typeof req.query.from === 'string' ? req.query.from : undefined;
        const to = typeof req.query.to === 'string' ? req.query.to : undefined;
        const cashAccountId =
          typeof req.query.cashAccountId === 'string' ? req.query.cashAccountId : undefined;
        const bookType =
          req.query.bookType === 'CASH' || req.query.bookType === 'BANK'
            ? req.query.bookType
            : 'ALL';
        sendSuccess(
          res,
          await getCashAndBankBook(
            req.auth!.user.branchId,
            { from, to, cashAccountId, bookType },
            db,
          ),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/daily-summary',
    requireAnyPermission(PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_MANAGE),
    async (req, res, next) => {
      try {
        const date =
          typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
            ? req.query.date
            : new Date().toISOString().slice(0, 10);
        sendSuccess(res, await getDailyCashSummary(req.auth!.user.branchId, date, db));
      } catch (err) {
        next(err);
      }
    },
  );

  // Accounting: Chart of Accounts & Journal / General Ledger
  router.get(
    '/chart-of-accounts',
    requireAnyPermission(PERMISSIONS.REPORTS_PROFIT, PERMISSIONS.EXPENSES_VIEW),
    async (req, res, next) => {
      try {
        sendSuccess(res, await listChartOfAccounts(req.auth!.user.branchId, db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/chart-of-accounts',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ body: createAccountSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await createChartAccount(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/journals',
    requireAnyPermission(PERMISSIONS.REPORTS_PROFIT, PERMISSIONS.EXPENSES_VIEW),
    async (req, res, next) => {
      try {
        const from = typeof req.query.from === 'string' ? req.query.from : undefined;
        const to = typeof req.query.to === 'string' ? req.query.to : undefined;
        const sourceType =
          typeof req.query.sourceType === 'string' ? req.query.sourceType : undefined;
        sendSuccess(
          res,
          await listJournalEntries(req.auth!.user.branchId, { from, to, sourceType }, db),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/journals',
    requirePermission(PERMISSIONS.EXPENSES_MANAGE),
    validateRequest({ body: createJournalEntrySchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await createManualJournalEntry(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  // Profit & Loss & Comprehensive Financial Reports
  router.get(
    '/reports/pnl',
    requirePermission(PERMISSIONS.REPORTS_PROFIT),
    async (req, res, next) => {
      try {
        const today = new Date().toISOString().slice(0, 10);
        const monthStart = `${today.slice(0, 7)}-01`;
        const from =
          typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
            ? req.query.from
            : monthStart;
        const to =
          typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
            ? req.query.to
            : today;
        sendSuccess(res, await getProfitAndLoss(req.auth!.user.branchId, from, to, db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/reports/overview',
    requirePermission(PERMISSIONS.REPORTS_PROFIT),
    async (req, res, next) => {
      try {
        const today = new Date().toISOString().slice(0, 10);
        const monthStart = `${today.slice(0, 7)}-01`;
        const from =
          typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
            ? req.query.from
            : monthStart;
        const to =
          typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
            ? req.query.to
            : today;
        sendSuccess(res, await getFinancialReportsOverview(req.auth!.user.branchId, from, to, db));
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
