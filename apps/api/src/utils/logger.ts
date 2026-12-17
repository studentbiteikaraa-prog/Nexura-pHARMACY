import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.LOG_LEVEL,
  base: {
    service: 'pharmacy-erp-api',
    env: env.NODE_ENV,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'passwordHash',
      'currentPassword',
      'newPassword',
      'accessToken',
      'refreshToken',
      'token',
    ],
    censor: '[REDACTED]',
  },
});
