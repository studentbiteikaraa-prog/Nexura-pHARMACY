import { Router } from 'express';
import {
  bulkImportMedicineRowSchema,
  createMedicineSchema,
  PERMISSIONS,
  updateMedicineSchema,
  updateRatesSchema,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  bulkImportMedicines,
  createMedicine,
  getPriceHistory,
  listMedicines,
  scanBarcodeOrQr,
  updateMedicine,
  updateMedicineRates,
} from '../../services/inventory.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createMedicinesRouter(db: PrismaClient = defaultPrisma): Router {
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
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const categoryId =
        typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
      const activeOnly = req.query.activeOnly === 'true';
      const items = await listMedicines(
        req.auth!.user.branchId,
        { search, categoryId, activeOnly },
        db,
      );
      sendSuccess(res, items);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/scan/:code',
    requirePermission(PERMISSIONS.MEDICINE_VIEW),
    async (req, res, next) => {
      try {
        const result = await scanBarcodeOrQr(req.auth!.user.branchId, req.params.code!, db);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.MEDICINE_CREATE),
    validateRequest({ body: createMedicineSchema }),
    async (req, res, next) => {
      try {
        const created = await createMedicine(req.body, actorOf(req), db);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/bulk-import',
    requirePermission(PERMISSIONS.MEDICINE_CREATE),
    validateRequest({
      body: z.object({ rows: z.array(bulkImportMedicineRowSchema).min(1).max(500) }),
    }),
    async (req, res, next) => {
      try {
        const result = await bulkImportMedicines(req.body.rows, actorOf(req), db);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/:id',
    requirePermission(PERMISSIONS.MEDICINE_EDIT),
    validateRequest({ params: z.object({ id: uuidSchema }), body: updateMedicineSchema }),
    async (req, res, next) => {
      try {
        const updated = await updateMedicine(req.params.id!, req.body, actorOf(req), db);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/:id/rates',
    requirePermission(PERMISSIONS.MEDICINE_EDIT),
    validateRequest({ params: z.object({ id: uuidSchema }), body: updateRatesSchema }),
    async (req, res, next) => {
      try {
        const history = await updateMedicineRates(req.params.id!, req.body, actorOf(req), db);
        sendSuccess(res, history);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id/price-history',
    requirePermission(PERMISSIONS.MEDICINE_VIEW),
    validateRequest({ params: z.object({ id: uuidSchema }) }),
    async (req, res, next) => {
      try {
        const history = await getPriceHistory(req.params.id!, db);
        sendSuccess(res, history);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
