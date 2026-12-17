import { Router } from 'express';
import { PERMISSIONS, updateRolePermissionsSchema, uuidSchema } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { ApiError } from '../../utils/apiError.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createRolesRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(
    authenticate,
    requireAnyPermission(PERMISSIONS.ROLES_MANAGE, PERMISSIONS.USERS_MANAGE),
  );

  router.get('/', async (_req, res, next) => {
    try {
      const roles = await db.role.findMany({
        orderBy: { code: 'asc' },
        include: {
          rolePermissions: { include: { permission: true } },
        },
      });

      sendSuccess(
        res,
        roles.map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          description: r.description,
          isSystem: r.isSystem,
          permissions: r.rolePermissions.map((rp) => rp.permission.code),
        })),
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/permissions', async (_req, res, next) => {
    try {
      const permissions = await db.permission.findMany({
        orderBy: [{ module: 'asc' }, { code: 'asc' }],
      });
      sendSuccess(res, permissions);
    } catch (err) {
      next(err);
    }
  });

  router.put(
    '/:id/permissions',
    requirePermission(PERMISSIONS.ROLES_MANAGE),
    validateRequest({
      params: z.object({ id: uuidSchema }),
      body: updateRolePermissionsSchema,
    }),
    async (req, res, next) => {
      try {
        const roleId = req.params.id!;
        const { permissionCodes } = req.body as z.infer<typeof updateRolePermissionsSchema>;

        const role = await db.role.findUnique({
          where: { id: roleId },
          include: { rolePermissions: { include: { permission: true } } },
        });
        if (!role) {
          next(new ApiError(404, 'ROLE_NOT_FOUND', 'Role not found'));
          return;
        }

        const matchedPerms = await db.permission.findMany({
          where: { code: { in: permissionCodes } },
        });
        if (matchedPerms.length !== new Set(permissionCodes).size) {
          next(
            new ApiError(400, 'INVALID_PERMISSIONS', 'One or more permission codes are invalid'),
          );
          return;
        }

        const oldPerms = role.rolePermissions.map((rp) => rp.permission.code);
        await db.rolePermission.deleteMany({ where: { roleId } });
        if (matchedPerms.length > 0) {
          await db.rolePermission.createMany({
            data: matchedPerms.map((p) => ({ roleId, permissionId: p.id })),
          });
        }

        await recordAuditLog(
          {
            branchId: req.auth!.user.branchId,
            userId: req.auth!.user.id,
            action: 'ROLE_PERMISSIONS_UPDATED',
            entityType: 'ROLE',
            entityId: roleId,
            oldValues: { role: role.code, permissions: oldPerms },
            newValues: { role: role.code, permissions: matchedPerms.map((p) => p.code) },
            ipAddress: req.ip ?? null,
            userAgent:
              typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
          },
          db,
        );

        sendSuccess(res, {
          roleId,
          code: role.code,
          permissions: matchedPerms.map((p) => p.code),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
