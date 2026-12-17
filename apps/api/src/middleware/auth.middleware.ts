import type { NextFunction, Request, Response } from 'express';
import type { PermissionCode } from '@pharmacy-erp/shared';
import { prisma as defaultPrisma } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';
import { ACCESS_COOKIE_NAME } from '../utils/cookies.js';
import { verifyAccessToken } from '../utils/jwt.js';

export type AuthPrismaLike = Pick<typeof defaultPrisma, 'user' | 'refreshToken'>;

export function createAuthenticateMiddleware(db: AuthPrismaLike = defaultPrisma) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
      const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME] as string | undefined;
      const rawToken = bearerToken || cookieToken;

      if (!rawToken) {
        next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required'));
        return;
      }

      let payload;
      try {
        payload = verifyAccessToken(rawToken);
      } catch (err) {
        const isExpired = err instanceof Error && err.name === 'TokenExpiredError';
        next(
          new ApiError(
            401,
            isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
            isExpired ? 'Session has expired' : 'Invalid authentication token',
          ),
        );
        return;
      }

      // Check active session revocation
      const session = await db.refreshToken.findUnique({
        where: { id: payload.sessionId },
      });

      if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
        next(new ApiError(401, 'SESSION_REVOKED', 'Session has been revoked or expired'));
        return;
      }

      const user = await db.user.findUnique({
        where: { id: payload.sub },
        include: {
          branch: { select: { id: true, name: true, isActive: true } },
          userRoles: {
            include: {
              role: {
                include: {
                  rolePermissions: {
                    include: { permission: true },
                  },
                },
              },
            },
          },
        },
      });

      if (!user || user.deletedAt !== null || !user.isActive || !user.branch.isActive) {
        next(new ApiError(401, 'ACCOUNT_DISABLED', 'User account is disabled or unavailable'));
        return;
      }

      if (user.lockedUntil && user.lockedUntil > new Date()) {
        next(new ApiError(423, 'ACCOUNT_LOCKED', 'Account is temporarily locked'));
        return;
      }

      if (user.passwordChangedAt && payload.iat) {
        const pwdChangedSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
        if (payload.iat < pwdChangedSec) {
          next(
            new ApiError(
              401,
              'PASSWORD_CHANGED',
              'Session invalidated because password was changed',
            ),
          );
          return;
        }
      }

      const roles = user.userRoles.map((ur) => ur.role.code);
      const permissionSet = new Set<PermissionCode>();
      for (const ur of user.userRoles) {
        for (const rp of ur.role.rolePermissions) {
          permissionSet.add(rp.permission.code as PermissionCode);
        }
      }

      req.auth = {
        sessionId: session.id,
        user: {
          id: user.id,
          branchId: user.branchId,
          branchName: user.branch.name,
          username: user.username,
          email: user.email,
          fullName: user.fullName,
          preferredLang: user.preferredLang === 'UR' ? 'ur' : 'en',
          isActive: user.isActive,
          mustChangePassword: user.mustChangePassword,
          roles,
          permissions: Array.from(permissionSet),
        },
      };

      next();
    } catch (error) {
      next(error);
    }
  };
}

export const authenticate = createAuthenticateMiddleware();
