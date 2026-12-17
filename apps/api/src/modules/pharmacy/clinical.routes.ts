import { Router } from 'express';
import {
  attachPrescriptionSaleSchema,
  createAlternativeSchema,
  createPrescriptionSchema,
  createSafetyWarningSchema,
  PERMISSIONS,
  uuidSchema,
  verifyAlternativeSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  attachPrescriptionToSale,
  createMedicineAlternative,
  createPrescription,
  createSafetyWarning,
  deleteMedicineAlternative,
  listMedicineAlternatives,
  listPrescriptions,
  listSafetyWarnings,
  toggleSafetyWarning,
  verifyMedicineAlternative,
} from '../../services/pharmacyClinical.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createClinicalRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  const actorFromReq = (req: Parameters<Parameters<typeof router.get>[1]>[0]) => ({
    userId: req.auth!.user.id,
    branchId: req.auth!.user.branchId,
    ipAddress: req.ip ?? null,
    userAgent: req.get('user-agent') ?? null,
  });

  // Prescriptions
  router.get(
    '/prescriptions',
    requireAnyPermission(PERMISSIONS.MEDICINE_VIEW, PERMISSIONS.SALES_CREATE),
    async (req, res, next) => {
      try {
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const customerId =
          typeof req.query.customerId === 'string' ? req.query.customerId : undefined;
        const unattachedOnly = req.query.unattachedOnly === 'true';
        const rows = await listPrescriptions(
          req.auth!.user.branchId,
          { search, customerId, unattachedOnly },
          db,
        );
        sendSuccess(res, rows);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/prescriptions',
    requireAnyPermission(
      PERMISSIONS.MEDICINE_EDIT,
      PERMISSIONS.MEDICINE_CREATE,
      PERMISSIONS.SALES_CREATE,
    ),
    validateRequest({ body: createPrescriptionSchema }),
    async (req, res, next) => {
      try {
        const created = await createPrescription(req.body, actorFromReq(req), db);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/prescriptions/:id/attach-sale',
    requireAnyPermission(PERMISSIONS.SALES_CREATE, PERMISSIONS.MEDICINE_EDIT),
    validateRequest({
      params: z.object({ id: uuidSchema }),
      body: attachPrescriptionSaleSchema,
    }),
    async (req, res, next) => {
      try {
        const updated = await attachPrescriptionToSale(
          req.params.id!,
          req.body.saleId,
          actorFromReq(req),
          db,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  // Medicine Alternatives
  router.get(
    '/alternatives',
    requireAnyPermission(PERMISSIONS.MEDICINE_VIEW, PERMISSIONS.SALES_CREATE),
    async (req, res, next) => {
      try {
        const medicineId =
          typeof req.query.medicineId === 'string' ? req.query.medicineId : undefined;
        const rows = await listMedicineAlternatives(req.auth!.user.branchId, medicineId, db);
        sendSuccess(res, rows);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/alternatives',
    requirePermission(PERMISSIONS.MEDICINE_EDIT),
    validateRequest({ body: createAlternativeSchema }),
    async (req, res, next) => {
      try {
        const created = await createMedicineAlternative(req.body, actorFromReq(req), db);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/alternatives/:id/verify',
    requirePermission(PERMISSIONS.MEDICINE_EDIT),
    validateRequest({
      params: z.object({ id: uuidSchema }),
      body: verifyAlternativeSchema,
    }),
    async (req, res, next) => {
      try {
        const updated = await verifyMedicineAlternative(
          req.params.id!,
          req.body.isVerified,
          actorFromReq(req),
          db,
        );
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/alternatives/:id',
    requirePermission(PERMISSIONS.MEDICINE_EDIT),
    validateRequest({ params: z.object({ id: uuidSchema }) }),
    async (req, res, next) => {
      try {
        await deleteMedicineAlternative(req.params.id!, actorFromReq(req), db);
        sendSuccess(res, { deleted: true });
      } catch (err) {
        next(err);
      }
    },
  );

  // Medicine Safety Warnings
  router.get(
    '/warnings',
    requireAnyPermission(PERMISSIONS.MEDICINE_VIEW, PERMISSIONS.SALES_CREATE),
    async (req, res, next) => {
      try {
        const medicineId =
          typeof req.query.medicineId === 'string' ? req.query.medicineId : undefined;
        const activeOnly = req.query.activeOnly === 'true';
        const rows = await listSafetyWarnings(medicineId, activeOnly, db);
        sendSuccess(res, rows);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/warnings',
    requirePermission(PERMISSIONS.MEDICINE_EDIT),
    validateRequest({ body: createSafetyWarningSchema }),
    async (req, res, next) => {
      try {
        const created = await createSafetyWarning(req.body, actorFromReq(req), db);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/warnings/:id/toggle',
    requirePermission(PERMISSIONS.MEDICINE_EDIT),
    validateRequest({
      params: z.object({ id: uuidSchema }),
      body: z.object({ isActive: z.boolean() }),
    }),
    async (req, res, next) => {
      try {
        const updated = await toggleSafetyWarning(
          req.params.id!,
          req.body.isActive,
          actorFromReq(req),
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
