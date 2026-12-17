import { Router } from 'express';
import {
  adjustBatchStockSchema,
  blockBatchSchema,
  createBatchStockSchema,
  fefoAllocateRequestSchema,
  PERMISSIONS,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  adjustBatchStock,
  allocateFefoForMedicine,
  listBatches,
  listStockMovements,
  receiveOrOpeningBatchStock,
  toggleBatchBlock,
} from '../../services/inventory.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createBatchesRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  const actorOf = (req: import('express').Request) => ({
    userId: req.auth!.user.id,
    branchId: req.auth!.user.branchId,
    ipAddress: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  });

  router.get('/', requirePermission(PERMISSIONS.MEDICINE_VIEW), async (req, res, next) => {
    try {
      const medicineId =
        typeof req.query.medicineId === 'string' ? req.query.medicineId : undefined;
      const expiryFilter =
        typeof req.query.expiryFilter === 'string' ? req.query.expiryFilter : undefined;
      const batches = await listBatches(req.auth!.user.branchId, { medicineId, expiryFilter }, db);
      sendSuccess(res, batches);
    } catch (err) {
      next(err);
    }
  });

  router.get('/movements', requirePermission(PERMISSIONS.MEDICINE_VIEW), async (req, res, next) => {
    try {
      const movements = await listStockMovements(req.auth!.user.branchId, db);
      sendSuccess(res, movements);
    } catch (err) {
      next(err);
    }
  });

  router.get('/valuation', requirePermission(PERMISSIONS.MEDICINE_VIEW), async (req, res, next) => {
    try {
      const batches = await listBatches(req.auth!.user.branchId, {}, db);
      const totalCostValuation = batches.reduce((s, b) => s + b.valuationCost, 0);
      const totalUnitsBase = batches.reduce((s, b) => s + b.quantityAvailable, 0);
      const expiredCount = batches.filter((b) => b.expiryStatus === 'EXPIRED').length;
      const nearExpiry30Count = batches.filter((b) => b.expiryStatus === 'CRITICAL_30').length;
      sendSuccess(res, {
        totalCostValuation: Number(totalCostValuation.toFixed(2)),
        totalUnitsBase,
        expiredCount,
        nearExpiry30Count,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    requirePermission(PERMISSIONS.INVENTORY_ADJUST),
    validateRequest({ body: createBatchStockSchema }),
    async (req, res, next) => {
      try {
        const created = await receiveOrOpeningBatchStock(req.body, actorOf(req), db);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/fefo-allocate',
    requirePermission(PERMISSIONS.MEDICINE_VIEW),
    validateRequest({ body: fefoAllocateRequestSchema }),
    async (req, res, next) => {
      try {
        const { medicineId, requestedQtyBase, manualBatchId } = req.body as {
          medicineId: string;
          requestedQtyBase: number;
          manualBatchId?: string;
        };
        const allocation = await allocateFefoForMedicine(
          req.auth!.user.branchId,
          medicineId,
          requestedQtyBase,
          manualBatchId,
          db,
        );
        sendSuccess(res, allocation);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/adjust',
    requirePermission(PERMISSIONS.INVENTORY_ADJUST),
    validateRequest({ params: z.object({ id: uuidSchema }), body: adjustBatchStockSchema }),
    async (req, res, next) => {
      try {
        const updated = await adjustBatchStock(req.params.id!, req.body, actorOf(req), db);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/block',
    requirePermission(PERMISSIONS.INVENTORY_ADJUST),
    validateRequest({ params: z.object({ id: uuidSchema }), body: blockBatchSchema }),
    async (req, res, next) => {
      try {
        const { isBlocked, blockReason } = req.body as {
          isBlocked: boolean;
          blockReason?: string | null;
        };
        const updated = await toggleBatchBlock(
          req.params.id!,
          isBlocked,
          blockReason,
          actorOf(req),
          db,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
