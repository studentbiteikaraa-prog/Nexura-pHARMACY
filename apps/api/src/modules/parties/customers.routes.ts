import { Router } from 'express';
import {
  createCustomerSchema,
  PERMISSIONS,
  recordPartyPaymentSchema,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  createCustomer,
  getCustomerLedger,
  getCustomerPurchaseHistory,
  listCustomers,
  recordCustomerPayment,
} from '../../services/customerShift.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createCustomersRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate, requirePermission(PERMISSIONS.CUSTOMERS_MANAGE));

  const actorOf = (req: import('express').Request) => ({
    userId: req.auth!.user.id,
    branchId: req.auth!.user.branchId,
    ipAddress: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  });

  router.get('/', async (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const customers = await listCustomers(search, db);
      sendSuccess(res, customers);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', validateRequest({ body: createCustomerSchema }), async (req, res, next) => {
    try {
      const created = await createCustomer(req.body, actorOf(req), db);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/:id/history',
    requirePermission(PERMISSIONS.SALES_HISTORY_VIEW),
    validateRequest({ params: z.object({ id: uuidSchema }) }),
    async (req, res, next) => {
      try {
        const history = await getCustomerPurchaseHistory(
          req.auth!.user.branchId,
          req.params.id!,
          db,
        );
        sendSuccess(res, history);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id/ledger',
    validateRequest({ params: z.object({ id: uuidSchema }) }),
    async (req, res, next) => {
      try {
        const from = typeof req.query.from === 'string' ? req.query.from : undefined;
        const to = typeof req.query.to === 'string' ? req.query.to : undefined;
        const ledger = await getCustomerLedger(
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
    validateRequest({ params: z.object({ id: uuidSchema }), body: recordPartyPaymentSchema }),
    async (req, res, next) => {
      try {
        const result = await recordCustomerPayment(req.params.id!, req.body, actorOf(req), db);
        sendSuccess(res, result, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
