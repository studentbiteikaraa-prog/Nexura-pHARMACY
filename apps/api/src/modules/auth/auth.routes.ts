import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  changePasswordSchema,
  loginSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
  uuidSchema,
} from '@pharmacy-erp/shared';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import { createAuthController } from './auth.controller.js';

export function createAuthRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const controller = createAuthController(db);
  const authenticate = createAuthenticateMiddleware(db);

  router.post('/login', validateRequest({ body: loginSchema }), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', authenticate, controller.logout);
  router.get('/me', authenticate, controller.me);
  router.get('/sessions', authenticate, controller.listSessions);
  router.delete(
    '/sessions/:sessionId',
    authenticate,
    validateRequest({ params: z.object({ sessionId: uuidSchema }) }),
    controller.revokeSession,
  );
  router.post(
    '/change-password',
    authenticate,
    validateRequest({ body: changePasswordSchema }),
    controller.changePassword,
  );
  router.post(
    '/forgot-password',
    validateRequest({ body: requestPasswordResetSchema }),
    controller.forgotPassword,
  );
  router.post(
    '/reset-password',
    validateRequest({ body: resetPasswordSchema }),
    controller.resetPassword,
  );

  return router;
}
