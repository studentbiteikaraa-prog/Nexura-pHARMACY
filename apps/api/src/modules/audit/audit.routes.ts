import { Router } from 'express';
import { paginationQuerySchema, PERMISSIONS } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createAuditRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.get(
    '/',
    authenticate,
    requirePermission(PERMISSIONS.AUDIT_VIEW),
    validateRequest({ query: paginationQuerySchema }),
    async (req, res, next) => {
      try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 20);
        const skip = (page - 1) * limit;
        const action =
          typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
        const entityType =
          typeof req.query.entityType === 'string' && req.query.entityType
            ? req.query.entityType
            : undefined;

        const where = {
          branchId: req.auth!.user.branchId,
          ...(action ? { action } : {}),
          ...(entityType ? { entityType } : {}),
        };

        const [logs, total] = await Promise.all([
          db.auditLog.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip,
            include: {
              user: { select: { id: true, username: true, fullName: true } },
            },
          }),
          db.auditLog.count({ where }),
        ]);

        sendSuccess(
          res,
          logs.map((l) => ({
            id: l.id,
            action: l.action,
            entityType: l.entityType,
            entityId: l.entityId,
            ipAddress: l.ipAddress,
            createdAt: l.createdAt.toISOString(),
            user: l.user,
            oldValues: l.oldValues,
            newValues: l.newValues,
          })),
          200,
          { page, limit, total },
        );
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
