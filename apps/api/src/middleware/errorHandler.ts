import type { NextFunction, Request, Response } from 'express';
import type { ApiResponse } from '@pharmacy-erp/shared';
import { ApiError } from '../utils/apiError.js';
import { logger } from '../utils/logger.js';
import { env } from '../config/env.js';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = res.locals.requestId as string | undefined;

  if (err instanceof ApiError) {
    logger.warn(
      { requestId, code: err.code, statusCode: err.statusCode, path: req.originalUrl },
      err.message,
    );

    const payload: ApiResponse<null> = {
      success: false,
      data: null,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
      meta: { requestId },
    };

    res.status(err.statusCode).json(payload);
    return;
  }

  logger.error({ err, requestId, path: req.originalUrl }, 'Unhandled server error');

  const payload: ApiResponse<null> = {
    success: false,
    data: null,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message:
        env.NODE_ENV === 'production'
          ? 'An unexpected error occurred'
          : err instanceof Error
            ? err.message
            : 'Unknown error',
    },
    meta: { requestId },
  };

  res.status(500).json(payload);
}
