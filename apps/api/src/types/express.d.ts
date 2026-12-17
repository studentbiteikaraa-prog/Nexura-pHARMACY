import type { AuthenticatedUser } from '@pharmacy-erp/shared';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        user: AuthenticatedUser;
        sessionId: string;
      };
    }
  }
}

export {};
