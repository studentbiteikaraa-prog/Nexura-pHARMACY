import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { logger } from '../utils/logger.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'currentpassword',
  'newpassword',
  'accesstoken',
  'refreshtoken',
  'token',
  'tokenhash',
  'authorization',
  'cookie',
  'secret',
]);

export function sanitizeAuditPayload(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditPayload(item) ?? null) as Prisma.InputJsonValue;
  }
  if (typeof value === 'object') {
    const clean: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        clean[key] = '[REDACTED]';
      } else {
        clean[key] = sanitizeAuditPayload(val) ?? null;
      }
    }
    return clean as Prisma.InputJsonValue;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return String(value);
}

export interface AuditLogInput {
  branchId: string;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordAuditLog(
  input: AuditLogInput,
  db: Pick<PrismaClient, 'auditLog'> = defaultPrisma,
): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        branchId: input.branchId,
        userId: input.userId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        oldValues: sanitizeAuditPayload(input.oldValues),
        newValues: sanitizeAuditPayload(input.newValues),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  } catch (error) {
    logger.error({ error, action: input.action }, 'Failed to write audit log entry');
  }
}
