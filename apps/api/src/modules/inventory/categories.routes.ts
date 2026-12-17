import { Router } from 'express';
import { createCategorySchema, PERMISSIONS, uuidSchema } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  createCategory,
  listCategories,
  updateCategory,
} from '../../services/inventory.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createCategoriesRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  router.get('/', requirePermission(PERMISSIONS.MEDICINE_VIEW), async (_req, res, next) => {
    try {
      const categories = await listCategories(db);
      sendSuccess(res, categories);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    requirePermission(PERMISSIONS.MEDICINE_CREATE),
    validateRequest({ body: createCategorySchema }),
    async (req, res, next) => {
      try {
        const created = await createCategory(
          req.body,
          {
            userId: req.auth!.user.id,
            branchId: req.auth!.user.branchId,
            ipAddress: req.ip ?? null,
            userAgent:
              typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
          },
          db,
        );
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/:id',
    requirePermission(PERMISSIONS.MEDICINE_EDIT),
    validateRequest({
      params: z.object({ id: uuidSchema }),
      body: createCategorySchema.partial(),
    }),
    async (req, res, next) => {
      try {
        const updated = await updateCategory(
          req.params.id!,
          req.body,
          {
            userId: req.auth!.user.id,
            branchId: req.auth!.user.branchId,
            ipAddress: req.ip ?? null,
            userAgent:
              typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
          },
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
