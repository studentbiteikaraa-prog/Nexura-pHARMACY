import type { HealthStatus } from '@pharmacy-erp/shared';
import { checkDatabaseConnection } from '../config/database.js';
import { env } from '../config/env.js';

export async function getSystemHealth(includeDb = true): Promise<HealthStatus> {
  const dbCheck = includeDb
    ? await checkDatabaseConnection()
    : { connected: false, latencyMs: undefined };

  return {
    status: !includeDb || dbCheck.connected ? 'ok' : 'degraded',
    service: 'pharmacy-erp-api',
    environment: env.NODE_ENV,
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: {
      status: dbCheck.connected ? 'connected' : 'disconnected',
      engine: 'postgresql',
      latencyMs: dbCheck.latencyMs,
    },
  };
}
