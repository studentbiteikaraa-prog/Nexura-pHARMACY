import { Router } from 'express';
import {
  createUserSchema,
  PERMISSIONS,
  updateUserRolesSchema,
  updateUserStatusSchema,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { ApiError } from '../../utils/apiError.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { hashPassword } from '../../utils/password.js';

export function createUsersRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate, requirePermission(PERMISSIONS.USERS_MANAGE));

  router.get('/', async (req, res, next) => {
    try {
      const users = await db.user.findMany({
        where: { branchId: req.auth!.user.branchId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        include: {
          userRoles: { include: { role: true } },
        },
      });

      sendSuccess(
        res,
        users.map((u) => ({
          id: u.id,
          username: u.username,
          email: u.email,
          fullName: u.fullName,
          isActive: u.isActive,
          isDemo: u.isDemo,
          failedLoginAttempts: u.failedLoginAttempts,
          lockedUntil: u.lockedUntil ? u.lockedUntil.toISOString() : null,
          lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
          roles: u.userRoles.map((ur) => ({
            id: ur.role.id,
            code: ur.role.code,
            name: ur.role.name,
          })),
        })),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/', validateRequest({ body: createUserSchema }), async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createUserSchema>;
      const existing = await db.user.findFirst({
        where: { OR: [{ username: body.username }, { email: body.email.toLowerCase() }] },
      });
      if (existing) {
        next(new ApiError(409, 'USER_EXISTS', 'Username or email is already in use'));
        return;
      }

      const roles = await db.role.findMany({ where: { id: { in: body.roleIds } } });
      if (roles.length !== body.roleIds.length) {
        next(new ApiError(400, 'INVALID_ROLES', 'One or more role IDs are invalid'));
        return;
      }

      const passwordHash = await hashPassword(body.password);
      const created = await db.user.create({
        data: {
          branchId: req.auth!.user.branchId,
          username: body.username,
          email: body.email.toLowerCase(),
          fullName: body.fullName,
          passwordHash,
          preferredLang: body.preferredLang,
          mustChangePassword: body.mustChangePassword,
          userRoles: {
            create: body.roleIds.map((roleId) => ({ roleId })),
          },
        },
        include: { userRoles: { include: { role: true } } },
      });

      await recordAuditLog(
        {
          branchId: req.auth!.user.branchId,
          userId: req.auth!.user.id,
          action: 'USER_CREATED',
          entityType: 'USER',
          entityId: created.id,
          newValues: {
            username: created.username,
            email: created.email,
            roles: roles.map((r) => r.code),
          },
          ipAddress: req.ip ?? null,
          userAgent:
            typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
        },
        db,
      );

      sendSuccess(
        res,
        {
          id: created.id,
          username: created.username,
          email: created.email,
          fullName: created.fullName,
          isActive: created.isActive,
          roles: created.userRoles.map((ur) => ({
            id: ur.role.id,
            code: ur.role.code,
            name: ur.role.name,
          })),
        },
        201,
      );
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id/status',
    validateRequest({
      params: z.object({ id: uuidSchema }),
      body: updateUserStatusSchema,
    }),
    async (req, res, next) => {
      try {
        const targetId = req.params.id!;
        const { isActive, unlockAccount } = req.body as z.infer<typeof updateUserStatusSchema>;

        if (targetId === req.auth!.user.id && !isActive) {
          next(new ApiError(400, 'SELF_DEACTIVATION', 'You cannot deactivate your own account'));
          return;
        }

        const existing = await db.user.findFirst({
          where: { id: targetId, branchId: req.auth!.user.branchId, deletedAt: null },
        });
        if (!existing) {
          next(new ApiError(404, 'USER_NOT_FOUND', 'User not found'));
          return;
        }

        const updated = await db.user.update({
          where: { id: targetId },
          data: {
            isActive,
            ...(unlockAccount ? { failedLoginAttempts: 0, lockedUntil: null } : {}),
          },
        });

        // Immediately revoke active sessions if user is deactivated
        if (!isActive) {
          await db.refreshToken.updateMany({
            where: { userId: targetId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }

        await recordAuditLog(
          {
            branchId: req.auth!.user.branchId,
            userId: req.auth!.user.id,
            action: 'USER_STATUS_UPDATED',
            entityType: 'USER',
            entityId: targetId,
            oldValues: { isActive: existing.isActive, lockedUntil: existing.lockedUntil },
            newValues: { isActive: updated.isActive, unlocked: Boolean(unlockAccount) },
            ipAddress: req.ip ?? null,
            userAgent:
              typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
          },
          db,
        );

        sendSuccess(res, {
          id: updated.id,
          isActive: updated.isActive,
          failedLoginAttempts: updated.failedLoginAttempts,
          lockedUntil: updated.lockedUntil ? updated.lockedUntil.toISOString() : null,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/:id/roles',
    validateRequest({
      params: z.object({ id: uuidSchema }),
      body: updateUserRolesSchema,
    }),
    async (req, res, next) => {
      try {
        const targetId = req.params.id!;
        const { roleIds } = req.body as z.infer<typeof updateUserRolesSchema>;

        const existing = await db.user.findFirst({
          where: { id: targetId, branchId: req.auth!.user.branchId, deletedAt: null },
          include: { userRoles: { include: { role: true } } },
        });
        if (!existing) {
          next(new ApiError(404, 'USER_NOT_FOUND', 'User not found'));
          return;
        }

        const roles = await db.role.findMany({ where: { id: { in: roleIds } } });
        if (roles.length !== roleIds.length) {
          next(new ApiError(400, 'INVALID_ROLES', 'One or more role IDs are invalid'));
          return;
        }

        await db.userRole.deleteMany({ where: { userId: targetId } });
        await db.userRole.createMany({
          data: roleIds.map((roleId) => ({ userId: targetId, roleId })),
        });

        await recordAuditLog(
          {
            branchId: req.auth!.user.branchId,
            userId: req.auth!.user.id,
            action: 'USER_ROLES_UPDATED',
            entityType: 'USER',
            entityId: targetId,
            oldValues: { roles: existing.userRoles.map((ur) => ur.role.code) },
            newValues: { roles: roles.map((r) => r.code) },
            ipAddress: req.ip ?? null,
            userAgent:
              typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
          },
          db,
        );

        sendSuccess(res, {
          userId: targetId,
          roles: roles.map((r) => ({ id: r.id, code: r.code, name: r.name })),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
