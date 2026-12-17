import type { NextFunction, Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/database.js';
import {
  changeUserPassword,
  completePasswordReset,
  listUserSessions,
  loginWithPassword,
  logoutSession,
  refreshAuthSession,
  requestPasswordReset,
  revokeUserSession,
} from '../../services/auth.service.js';
import { ApiError } from '../../utils/apiError.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { clearAuthCookies, REFRESH_COOKIE_NAME, setAuthCookies } from '../../utils/cookies.js';

function getRequestMeta(req: Request) {
  return {
    ipAddress: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  };
}

export function createAuthController(db: PrismaClient = defaultPrisma) {
  return {
    login: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { identifier, password } = req.body as { identifier: string; password: string };
        const result = await loginWithPassword(identifier, password, getRequestMeta(req), db);
        setAuthCookies(res, result.accessToken, result.refreshToken);
        sendSuccess(res, { user: result.user }, 200);
      } catch (err) {
        next(err);
      }
    },

    refresh: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
        if (!rawRefresh) {
          next(new ApiError(401, 'MISSING_REFRESH_TOKEN', 'Refresh session cookie is missing'));
          return;
        }
        const result = await refreshAuthSession(rawRefresh, getRequestMeta(req), db);
        setAuthCookies(res, result.accessToken, result.refreshToken);
        sendSuccess(res, { user: result.user }, 200);
      } catch (err) {
        clearAuthCookies(res);
        next(err);
      }
    },

    logout: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (req.auth) {
          await logoutSession(
            req.auth.user.id,
            req.auth.user.branchId,
            req.auth.sessionId,
            getRequestMeta(req),
            db,
          );
        }
        clearAuthCookies(res);
        sendSuccess(res, { loggedOut: true }, 200);
      } catch (err) {
        next(err);
      }
    },

    me: async (req: Request, res: Response): Promise<void> => {
      sendSuccess(res, { user: req.auth?.user ?? null }, 200);
    },

    listSessions: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const sessions = await listUserSessions(req.auth!.user.id, req.auth!.sessionId, db);
        sendSuccess(res, { sessions }, 200);
      } catch (err) {
        next(err);
      }
    },

    revokeSession: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        await revokeUserSession(
          req.auth!.user.id,
          req.auth!.user.branchId,
          req.params.sessionId!,
          getRequestMeta(req),
          db,
        );
        if (req.params.sessionId === req.auth!.sessionId) {
          clearAuthCookies(res);
        }
        sendSuccess(res, { revoked: true }, 200);
      } catch (err) {
        next(err);
      }
    },

    changePassword: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { currentPassword, newPassword } = req.body as {
          currentPassword: string;
          newPassword: string;
        };
        await changeUserPassword(
          req.auth!.user.id,
          req.auth!.sessionId,
          currentPassword,
          newPassword,
          getRequestMeta(req),
          db,
        );
        sendSuccess(res, { passwordChanged: true }, 200);
      } catch (err) {
        next(err);
      }
    },

    forgotPassword: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { email } = req.body as { email: string };
        const result = await requestPasswordReset(email, getRequestMeta(req), db);
        sendSuccess(
          res,
          {
            message: 'If an active account matches that email, a password reset link was issued.',
            ...result,
          },
          200,
        );
      } catch (err) {
        next(err);
      }
    },

    resetPassword: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { token, newPassword } = req.body as { token: string; newPassword: string };
        await completePasswordReset(token, newPassword, getRequestMeta(req), db);
        clearAuthCookies(res);
        sendSuccess(res, { passwordReset: true }, 200);
      } catch (err) {
        next(err);
      }
    },
  };
}
