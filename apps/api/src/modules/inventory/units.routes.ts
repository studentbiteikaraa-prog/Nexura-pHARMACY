import { Router } from 'express';
import { PERMISSIONS } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { listManufacturers, listUnits } from '../../services/inventory.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createUnitsRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate, requirePermission(PERMISSIONS.MEDICINE_VIEW));

  router.get('/units', async (_req, res, next) => {
    try {
      const units = await listUnits(db);
      sendSuccess(res, units);
    } catch (err) {
      next(err);
    }
  });

  router.get('/manufacturers', async (_req, res, next) => {
    try {
      const mfgs = await listManufacturers(db);
      sendSuccess(res, mfgs);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
