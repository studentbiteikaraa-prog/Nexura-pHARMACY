import { Router } from 'express';
import { PERMISSIONS } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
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

  router.post(
    '/manufacturers',
    requirePermission(PERMISSIONS.MEDICINE_CREATE),
    validateRequest({
      body: z.object({
        name: z.string().trim().min(2).max(150),
        country: z.string().trim().max(80).optional(),
      }),
    }),
    async (req, res, next) => {
      try {
        const { name, country } = req.body as { name: string; country?: string };
        const created = await db.manufacturer.upsert({
          where: { name },
          update: {},
          create: { name, country: country ?? 'Pakistan' },
        });
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
