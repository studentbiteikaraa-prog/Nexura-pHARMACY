import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { PrismaClient } from '@prisma/client';
import { corsOptions } from './config/cors.js';
import { prisma as defaultPrisma } from './config/database.js';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { requestLogger } from './middleware/requestLogger.js';
import { getLiveness } from './modules/health/health.controller.js';
import { createApiRouter } from './routes/index.js';

export function createApp(db: PrismaClient = defaultPrisma) {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors(corsOptions));
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(requestLogger);

  // Root fast liveness probe
  app.get('/health', getLiveness);

  // Versioned REST API with rate limiting
  app.use(env.API_PREFIX, createRateLimiter({ windowMs: 60_000, maxRequests: 600 }));
  app.use(env.API_PREFIX, createApiRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
