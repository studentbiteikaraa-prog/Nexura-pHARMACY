import type { NextFunction, Request, Response } from 'express';
import { getSystemHealth } from '../../services/health.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export async function getHealth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawIncludeDb = req.query.includeDb as unknown;
    const includeDb = rawIncludeDb !== false && rawIncludeDb !== 'false';
    const health = await getSystemHealth(includeDb);
    const statusCode = health.status === 'ok' ? 200 : 503;
    sendSuccess(res, health, statusCode);
  } catch (error) {
    next(error);
  }
}

export async function getLiveness(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const health = await getSystemHealth(false);
    sendSuccess(res, health, 200);
  } catch (error) {
    next(error);
  }
}
