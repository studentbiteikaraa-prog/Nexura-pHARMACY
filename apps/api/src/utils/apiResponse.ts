import type { Response } from 'express';
import type { ApiMeta, ApiResponse } from '@pharmacy-erp/shared';

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  meta?: ApiMeta,
): Response<ApiResponse<T>> {
  const payload: ApiResponse<T> = {
    success: true,
    data,
    error: null,
    meta: {
      ...meta,
      requestId: res.locals.requestId as string | undefined,
    },
  };
  return res.status(statusCode).json(payload);
}
