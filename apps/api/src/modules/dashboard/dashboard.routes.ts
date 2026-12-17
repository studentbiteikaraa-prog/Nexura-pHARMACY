import { Router } from 'express';
import { PERMISSIONS } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { getAdminDashboard, getCashierDashboard } from '../../services/dashboard.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createDashboardRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  router.get('/admin', requirePermission(PERMISSIONS.DASHBOARD_ADMIN), async (req, res, next) => {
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
      sendSuccess(res, await getAdminDashboard(req.auth!.user.branchId, from, to, db));
    } catch (err) {
      next(err);
    }
  });

  router.get('/cashier', requirePermission(PERMISSIONS.SALES_CREATE), async (req, res, next) => {
    try {
      sendSuccess(res, await getCashierDashboard(req.auth!.user.branchId, req.auth!.user.id, db));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
