import { Router } from 'express';
import {
  cancelSaleSchema,
  holdInvoiceSchema,
  PERMISSIONS,
  posCheckoutSchema,
  salesReturnSchema,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  cancelSale,
  checkoutSale,
  getSaleInvoice,
  holdInvoice,
  listSales,
  processSalesReturn,
  searchPosCatalog,
} from '../../services/pos.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createPosRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  const actorOf = (req: import('express').Request) => ({
    userId: req.auth!.user.id,
    branchId: req.auth!.user.branchId,
    ipAddress: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  });

  router.get('/catalog', requirePermission(PERMISSIONS.SALES_CREATE), async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const items = await searchPosCatalog(req.auth!.user.branchId, q, db);
      sendSuccess(res, items);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/sales',
    requirePermission(PERMISSIONS.SALES_HISTORY_VIEW),
    async (req, res, next) => {
      try {
        const status = typeof req.query.status === 'string' ? req.query.status : undefined;
        const sales = await listSales(req.auth!.user.branchId, status, db);
        sendSuccess(res, sales);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/sales/:id',
    requirePermission(PERMISSIONS.SALES_HISTORY_VIEW),
    validateRequest({ params: z.object({ id: uuidSchema }) }),
    async (req, res, next) => {
      try {
        const invoice = await getSaleInvoice(req.auth!.user.branchId, req.params.id!, db);
        sendSuccess(res, invoice);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/sales',
    requirePermission(PERMISSIONS.SALES_CREATE),
    validateRequest({ body: posCheckoutSchema }),
    async (req, res, next) => {
      try {
        const invoice = await checkoutSale(req.body, actorOf(req), db);
        sendSuccess(res, invoice, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/sales/hold',
    requirePermission(PERMISSIONS.SALES_CREATE),
    validateRequest({ body: holdInvoiceSchema }),
    async (req, res, next) => {
      try {
        const held = await holdInvoice(req.body, actorOf(req), db);
        sendSuccess(res, held, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/sales/:id/cancel',
    requirePermission(PERMISSIONS.SALES_RETURN),
    validateRequest({ params: z.object({ id: uuidSchema }), body: cancelSaleSchema }),
    async (req, res, next) => {
      try {
        const cancelled = await cancelSale(
          req.params.id!,
          (req.body as { reason: string }).reason,
          actorOf(req),
          db,
        );
        sendSuccess(res, cancelled);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/returns',
    requirePermission(PERMISSIONS.SALES_RETURN),
    validateRequest({ body: salesReturnSchema }),
    async (req, res, next) => {
      try {
        const ret = await processSalesReturn(req.body, actorOf(req), db);
        sendSuccess(res, ret, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
