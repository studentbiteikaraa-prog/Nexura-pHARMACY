import { Router } from 'express';
import {
  createSupplierSchema,
  PERMISSIONS,
  recordPartyPaymentSchema,
  updateSupplierSchema,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  createSupplier,
  getSupplierLedger,
  listSuppliers,
  recordSupplierPayment,
  updateSupplier,
} from '../../services/purchase.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createSuppliersRouter(db: PrismaClient = defaultPrisma): Router {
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
    requireAnyPermission(PERMISSIONS.SUPPLIERS_MANAGE, PERMISSIONS.PURCHASE_CREATE),
    async (req, res, next) => {
      try {
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const rows = await listSuppliers(search, db);
        sendSuccess(res, rows);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
    validateRequest({ body: createSupplierSchema }),
    async (req, res, next) => {
      try {
        const created = await createSupplier(req.body, actorOf(req), db);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id',
    requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
    validateRequest({ params: z.object({ id: uuidSchema }), body: updateSupplierSchema }),
    async (req, res, next) => {
      try {
        const updated = await updateSupplier(req.params.id!, req.body, actorOf(req), db);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id/ledger',
    requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
    validateRequest({ params: z.object({ id: uuidSchema }) }),
    async (req, res, next) => {
      try {
        const from = typeof req.query.from === 'string' ? req.query.from : undefined;
        const to = typeof req.query.to === 'string' ? req.query.to : undefined;
        const ledger = await getSupplierLedger(
          req.auth!.user.branchId,
          req.params.id!,
          { from, to },
          db,
        );
        sendSuccess(res, ledger);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/payments',
    requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
    validateRequest({ params: z.object({ id: uuidSchema }), body: recordPartyPaymentSchema }),
    async (req, res, next) => {
      try {
        const result = await recordSupplierPayment(req.params.id!, req.body, actorOf(req), db);
        sendSuccess(res, result, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
