import { Router } from 'express';
import { PERMISSIONS } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createProtectedGuardRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.get(
    '/pos/context',
    authenticate,
    requirePermission(PERMISSIONS.SALES_CREATE),
    (req, res) => {
      sendSuccess(res, {
        module: 'pos',
        branchId: req.auth!.user.branchId,
        cashier: req.auth!.user.username,
      });
    },
  );

  // Admin-restricted endpoints (Cashier MUST receive 403 Forbidden)
  router.get(
    '/reports/profit',
    authenticate,
    requirePermission(PERMISSIONS.REPORTS_PROFIT),
    (_req, res) => {
      sendSuccess(res, { module: 'reports.profit', access: 'granted' });
    },
  );

  router.get('/payroll', authenticate, requirePermission(PERMISSIONS.PAYROLL_VIEW), (_req, res) => {
    sendSuccess(res, { module: 'payroll', access: 'granted' });
  });

  router.get(
    '/expenses',
    authenticate,
    requirePermission(PERMISSIONS.EXPENSES_VIEW),
    (_req, res) => {
      sendSuccess(res, { module: 'expenses', access: 'granted' });
    },
  );

  router.get(
    '/purchases/costs',
    authenticate,
    requirePermission(PERMISSIONS.PURCHASE_COST_VIEW),
    (_req, res) => {
      sendSuccess(res, { module: 'purchases.costs', access: 'granted' });
    },
  );

  router.get(
    '/settings',
    authenticate,
    requirePermission(PERMISSIONS.SETTINGS_MANAGE),
    (_req, res) => {
      sendSuccess(res, { module: 'settings', access: 'granted' });
    },
  );

  return router;
}
