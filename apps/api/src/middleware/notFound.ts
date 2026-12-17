import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/apiError.js';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new ApiError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}
