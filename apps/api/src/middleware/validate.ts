import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { ApiError } from '../utils/apiError.js';

interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export function validateRequest(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const issues: Record<string, unknown> = {};

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        issues.params = parsed.error.flatten().fieldErrors;
      } else {
        req.params = parsed.data;
      }
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        issues.query = parsed.error.flatten().fieldErrors;
      } else {
        req.query = parsed.data;
      }
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        issues.body = parsed.error.flatten().fieldErrors;
      } else {
        req.body = parsed.data;
      }
    }

    if (Object.keys(issues).length > 0) {
      next(new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', issues));
      return;
    }

    next();
  };
}
