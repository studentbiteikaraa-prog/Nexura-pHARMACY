import { Router } from 'express';
import {
  createPurchaseSchema,
  PERMISSIONS,
  purchaseReturnSchema,
  receivePurchaseGoodsSchema,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  createPurchase,
  getPurchaseById,
  listPurchaseReturns,
  listPurchases,
  processPurchaseReturn,
  receivePurchaseGoods,
  verifyPurchaseInvoice,
} from '../../services/purchase.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createPurchasesRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  const actorOf = (req: import('express').Request) => ({
    userId: req.auth!.user.id,
    branchId: req.auth!.user.branchId,
    ipAddress: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  });

  router.get(
    '/',
    requireAnyPermission(PERMISSIONS.PURCHASE_CREATE, PERMISSIONS.PURCHASE_COST_VIEW),
    async (req, res, next) => {
      try {
        const supplierId =
          typeof req.query.supplierId === 'string' ? req.query.supplierId : undefined;
        const status = typeof req.query.status === 'string' ? req.query.status : undefined;
        const rows = await listPurchases(req.auth!.user.branchId, { supplierId, status }, db);
        sendSuccess(res, rows);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/returns',
    requireAnyPermission(PERMISSIONS.PURCHASE_CREATE, PERMISSIONS.PURCHASE_COST_VIEW),
    async (req, res, next) => {
      try {
        const rows = await listPurchaseReturns(req.auth!.user.branchId, db);
        sendSuccess(res, rows);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id',
    requireAnyPermission(PERMISSIONS.PURCHASE_CREATE, PERMISSIONS.PURCHASE_COST_VIEW),
    validateRequest({ params: z.object({ id: uuidSchema }) }),
    async (req, res, next) => {
      try {
        const row = await getPurchaseById(req.auth!.user.branchId, req.params.id!, db);
        sendSuccess(res, row);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.PURCHASE_CREATE),
    validateRequest({ body: createPurchaseSchema }),
    async (req, res, next) => {
      try {
        const created = await createPurchase(req.body, actorOf(req), db);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/verify',
    requirePermission(PERMISSIONS.PURCHASE_CREATE),
    validateRequest({ params: z.object({ id: uuidSchema }) }),
    async (req, res, next) => {
      try {
        const updated = await verifyPurchaseInvoice(req.params.id!, actorOf(req), db);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/receive',
    requirePermission(PERMISSIONS.PURCHASE_CREATE),
    validateRequest({ params: z.object({ id: uuidSchema }), body: receivePurchaseGoodsSchema }),
    async (req, res, next) => {
      try {
        const updated = await receivePurchaseGoods(req.params.id!, req.body, actorOf(req), db);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/returns',
    requirePermission(PERMISSIONS.PURCHASE_CREATE),
    validateRequest({ body: purchaseReturnSchema }),
    async (req, res, next) => {
      try {
        const created = await processPurchaseReturn(req.body, actorOf(req), db);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
