import { Router } from 'express';
import { closeShiftSchema, openShiftSchema, PERMISSIONS } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import { closeShift, getCurrentShift, openShift } from '../../services/customerShift.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createShiftsRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate, requirePermission(PERMISSIONS.SHIFT_CLOSE));

  const actorOf = (req: import('express').Request) => ({
    userId: req.auth!.user.id,
    branchId: req.auth!.user.branchId,
    ipAddress: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  });

  router.get('/current', async (req, res, next) => {
    try {
      const shift = await getCurrentShift(req.auth!.user.branchId, req.auth!.user.id, db);
      sendSuccess(res, shift);
    } catch (err) {
      next(err);
    }
  });

  router.post('/open', validateRequest({ body: openShiftSchema }), async (req, res, next) => {
    try {
      const shift = await openShift(
        (req.body as { openingCash: number }).openingCash,
        actorOf(req),
        db,
      );
      sendSuccess(res, shift, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/close', validateRequest({ body: closeShiftSchema }), async (req, res, next) => {
    try {
      const { actualCountedCash, notes } = req.body as {
        actualCountedCash: number;
        notes?: string;
      };
      const shift = await closeShift(actualCountedCash, notes, actorOf(req), db);
      sendSuccess(res, shift);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
