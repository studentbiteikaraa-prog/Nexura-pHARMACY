import { Router } from 'express';
import {
  adjustLoyaltyPointsSchema,
  PERMISSIONS,
  setPreferredSupplierSchema,
  updatePharmacySettingsSchema,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  adjustLoyaltyPoints,
  getExpiryDashboard,
  getLoyaltyReport,
  getStockReorderSuggestions,
  markAllNotificationsRead,
  markNotificationRead,
  setMedicinePreferredSupplier,
  syncAndListNotifications,
} from '../../services/pharmacyOperations.service.js';
import {
  getPharmacySettings,
  updatePharmacySettings,
} from '../../services/pharmacySettings.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createOperationsRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  const actorFromReq = (req: Parameters<Parameters<typeof router.get>[1]>[0]) => ({
    userId: req.auth!.user.id,
    branchId: req.auth!.user.branchId,
    ipAddress: req.ip ?? null,
    userAgent: req.get('user-agent') ?? null,
  });

  // Expiry Dashboard & Loss Report
  router.get(
    '/expiry-dashboard',
    requirePermission(PERMISSIONS.MEDICINE_VIEW),
    async (req, res, next) => {
      try {
        const rawDays = typeof req.query.days === 'string' ? Number(req.query.days) : undefined;
        const customDays =
          rawDays && Number.isFinite(rawDays) && rawDays > 0 ? Math.floor(rawDays) : undefined;
        const data = await getExpiryDashboard(req.auth!.user.branchId, customDays, db);
        sendSuccess(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  // Stock Reorder Suggestions & Preferred Supplier
  router.get(
    '/reorder-suggestions',
    requireAnyPermission(PERMISSIONS.MEDICINE_VIEW, PERMISSIONS.PURCHASE_CREATE),
    async (req, res, next) => {
      try {
        const rows = await getStockReorderSuggestions(req.auth!.user.branchId, db);
        sendSuccess(res, rows);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/medicines/:id/preferred-supplier',
    requirePermission(PERMISSIONS.MEDICINE_EDIT),
    validateRequest({
      params: z.object({ id: uuidSchema }),
      body: setPreferredSupplierSchema,
    }),
    async (req, res, next) => {
      try {
        const updated = await setMedicinePreferredSupplier(
          req.params.id!,
          req.body.preferredSupplierId,
          actorFromReq(req),
          db,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  // Customer Loyalty
  router.get(
    '/loyalty/report',
    requirePermission(PERMISSIONS.CUSTOMERS_MANAGE),
    async (req, res, next) => {
      try {
        const report = await getLoyaltyReport(req.auth!.user.branchId, db);
        sendSuccess(res, report);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/loyalty/adjust',
    requirePermission(PERMISSIONS.CUSTOMERS_MANAGE),
    validateRequest({ body: adjustLoyaltyPointsSchema }),
    async (req, res, next) => {
      try {
        const tx = await adjustLoyaltyPoints(req.body, actorFromReq(req), db);
        sendSuccess(res, tx, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  // Notifications
  router.get(
    '/notifications',
    requireAnyPermission(PERMISSIONS.DASHBOARD_ADMIN, PERMISSIONS.SALES_CREATE),
    async (req, res, next) => {
      try {
        const unreadOnly = req.query.unreadOnly === 'true';
        const rows = await syncAndListNotifications(req.auth!.user.branchId, unreadOnly, db);
        sendSuccess(res, rows);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/notifications/:id/read',
    requireAnyPermission(PERMISSIONS.DASHBOARD_ADMIN, PERMISSIONS.SALES_CREATE),
    validateRequest({ params: z.object({ id: uuidSchema }) }),
    async (req, res, next) => {
      try {
        await markNotificationRead(req.auth!.user.branchId, req.params.id!, db);
        sendSuccess(res, { read: true });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/notifications/read-all',
    requireAnyPermission(PERMISSIONS.DASHBOARD_ADMIN, PERMISSIONS.SALES_CREATE),
    async (req, res, next) => {
      try {
        await markAllNotificationsRead(req.auth!.user.branchId, db);
        sendSuccess(res, { readAll: true });
      } catch (err) {
        next(err);
      }
    },
  );

  // Pharmacy Settings (Loyalty, Expiry Windows, Alert Thresholds)
  router.get(
    '/settings',
    requireAnyPermission(
      PERMISSIONS.SETTINGS_MANAGE,
      PERMISSIONS.MEDICINE_VIEW,
      PERMISSIONS.SALES_CREATE,
    ),
    async (req, res, next) => {
      try {
        const settings = await getPharmacySettings(req.auth!.user.branchId, db);
        sendSuccess(res, settings);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/settings',
    requirePermission(PERMISSIONS.SETTINGS_MANAGE),
    validateRequest({ body: updatePharmacySettingsSchema }),
    async (req, res, next) => {
      try {
        const updated = await updatePharmacySettings(req.body, actorFromReq(req), db);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
