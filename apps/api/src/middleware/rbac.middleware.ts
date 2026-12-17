import type { NextFunction, Request, Response } from 'express';
import type { PermissionCode } from '@pharmacy-erp/shared';
import { ApiError } from '../utils/apiError.js';

export function requirePermission(...required: PermissionCode[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    const userPerms = new Set(req.auth.user.permissions);
    const missing = required.filter((perm) => !userPerms.has(perm));

    if (missing.length > 0) {
      next(
        new ApiError(403, 'FORBIDDEN', 'You do not have permission to perform this action', {
          missingPermissions: missing,
        }),
      );
      return;
    }

    next();
  };
}

export function requireAnyPermission(...allowed: PermissionCode[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    const userPerms = new Set(req.auth.user.permissions);
    const hasOne = allowed.some((perm) => userPerms.has(perm));

    if (!hasOne) {
      next(
        new ApiError(403, 'FORBIDDEN', 'You do not have permission to access this resource', {
          requiredAnyOf: allowed,
        }),
      );
      return;
    }

    next();
  };
}
