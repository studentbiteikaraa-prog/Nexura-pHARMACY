import crypto from 'node:crypto';
import type { AuthenticatedUser, AuthSessionSummary, PermissionCode } from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';
import {
  generateOpaqueToken,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { recordAuditLog } from './audit.service.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

function mapUserToAuthenticated(user: {
  id: string;
  branchId: string;
  username: string;
  email: string;
  fullName: string;
  preferredLang: 'EN' | 'UR';
  isActive: boolean;
  mustChangePassword: boolean;
  branch: { name: string };
  userRoles: {
    role: {
      code: string;
      rolePermissions: { permission: { code: string } }[];
    };
  }[];
}): AuthenticatedUser {
  const roles = user.userRoles.map((ur) => ur.role.code);
  const permSet = new Set<PermissionCode>();
  for (const ur of user.userRoles) {
    for (const rp of ur.role.rolePermissions) {
      permSet.add(rp.permission.code as PermissionCode);
    }
  }
  return {
    id: user.id,
    branchId: user.branchId,
    branchName: user.branch.name,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    preferredLang: user.preferredLang === 'UR' ? 'ur' : 'en',
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    roles,
    permissions: Array.from(permSet),
  };
}

export async function loginWithPassword(
  identifier: string,
  password: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const normalized = identifier.trim();
  const user = await db.user.findFirst({
    where: {
      deletedAt: null,
      OR: [{ username: normalized }, { email: normalized.toLowerCase() }],
    },
    include: {
      branch: { select: { id: true, name: true, isActive: true } },
      userRoles: {
        include: {
          role: {
            include: {
              rolePermissions: { include: { permission: true } },
            },
          },
        },
      },
    },
  });

  if (!user) {
    // Constant-time mitigation: still run verify against a dummy hash
    await verifyPassword(
      '$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      password,
    );
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid username/email or password');
  }

  if (!user.isActive || !user.branch.isActive) {
    await recordAuditLog(
      {
        branchId: user.branchId,
        userId: user.id,
        action: 'AUTH_LOGIN_FAILED_DISABLED',
        entityType: 'USER',
        entityId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      db,
    );
    throw new ApiError(
      403,
      'ACCOUNT_DISABLED',
      'Your account has been deactivated by an administrator',
    );
  }

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) {
    await recordAuditLog(
      {
        branchId: user.branchId,
        userId: user.id,
        action: 'AUTH_LOGIN_BLOCKED_LOCKED',
        entityType: 'USER',
        entityId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      db,
    );
    throw new ApiError(
      423,
      'ACCOUNT_LOCKED',
      'Account temporarily locked due to too many failed login attempts. Try again later.',
    );
  }

  const passwordValid = await verifyPassword(user.passwordHash, password);
  if (!passwordValid) {
    const nextAttempts = user.failedLoginAttempts + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
    const lockedUntil = shouldLock ? new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000) : null;

    await db.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil,
      },
    });

    await recordAuditLog(
      {
        branchId: user.branchId,
        userId: user.id,
        action: shouldLock ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED',
        entityType: 'USER',
        entityId: user.id,
        newValues: { failedLoginAttempts: nextAttempts, locked: shouldLock },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      db,
    );

    if (shouldLock) {
      throw new ApiError(
        423,
        'ACCOUNT_LOCKED',
        'Account locked for 15 minutes after 5 failed login attempts',
      );
    }

    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid username/email or password');
  }

  // Successful login: reset lockouts, create session & tokens
  const sessionId = crypto.randomUUID();
  const refreshToken = signRefreshToken({ sub: user.id, sessionId });
  const accessToken = signAccessToken({ sub: user.id, branchId: user.branchId, sessionId });

  await db.refreshToken.create({
    data: {
      id: sessionId,
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      expiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
      lastUsedAt: now,
    },
  });

  await db.user.update({
    where: { id: user.id },
    data: {
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: now,
    },
  });

  await recordAuditLog(
    {
      branchId: user.branchId,
      userId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'USER',
      entityId: user.id,
      newValues: { sessionId },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    db,
  );

  return {
    user: mapUserToAuthenticated(user),
    sessionId,
    accessToken,
    refreshToken,
  };
}

export async function refreshAuthSession(
  rawRefreshToken: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  let payload;
  try {
    payload = verifyRefreshToken(rawRefreshToken);
  } catch (err) {
    const isExpired = err instanceof Error && err.name === 'TokenExpiredError';
    throw new ApiError(
      401,
      isExpired ? 'REFRESH_TOKEN_EXPIRED' : 'INVALID_REFRESH_TOKEN',
      'Refresh session is invalid or expired',
    );
  }

  const tokenHash = hashToken(rawRefreshToken);
  const session = await db.refreshToken.findUnique({
    where: { id: payload.sessionId },
    include: {
      user: {
        include: {
          branch: { select: { id: true, name: true, isActive: true } },
          userRoles: {
            include: {
              role: {
                include: {
                  rolePermissions: { include: { permission: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt <= new Date() ||
    session.tokenHash !== tokenHash
  ) {
    throw new ApiError(401, 'SESSION_REVOKED', 'Session has been revoked or expired');
  }

  if (!session.user.isActive || session.user.deletedAt !== null || !session.user.branch.isActive) {
    throw new ApiError(401, 'ACCOUNT_DISABLED', 'User account is disabled');
  }

  const now = new Date();
  const nextRefreshToken = signRefreshToken({ sub: session.userId, sessionId: session.id });
  const nextAccessToken = signAccessToken({
    sub: session.userId,
    branchId: session.user.branchId,
    sessionId: session.id,
  });

  await db.refreshToken.update({
    where: { id: session.id },
    data: {
      tokenHash: hashToken(nextRefreshToken),
      lastUsedAt: now,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  return {
    user: mapUserToAuthenticated(session.user),
    accessToken: nextAccessToken,
    refreshToken: nextRefreshToken,
  };
}

export async function logoutSession(
  userId: string,
  branchId: string,
  sessionId: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
): Promise<void> {
  await db.refreshToken.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  await recordAuditLog(
    {
      branchId,
      userId,
      action: 'AUTH_LOGOUT',
      entityType: 'SESSION',
      entityId: sessionId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    db,
  );
}

export async function listUserSessions(
  userId: string,
  currentSessionId: string,
  db: PrismaClient = defaultPrisma,
): Promise<AuthSessionSummary[]> {
  const rows = await db.refreshToken.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map((r) => ({
    id: r.id,
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    createdAt: r.createdAt.toISOString(),
    lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
    expiresAt: r.expiresAt.toISOString(),
    isCurrent: r.id === currentSessionId,
  }));
}

export async function revokeUserSession(
  userId: string,
  branchId: string,
  targetSessionId: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
): Promise<void> {
  const session = await db.refreshToken.findFirst({
    where: { id: targetSessionId, userId },
  });

  if (!session) {
    throw new ApiError(404, 'SESSION_NOT_FOUND', 'Session not found');
  }

  await db.refreshToken.update({
    where: { id: targetSessionId },
    data: { revokedAt: new Date() },
  });

  await recordAuditLog(
    {
      branchId,
      userId,
      action: 'AUTH_SESSION_REVOKED',
      entityType: 'SESSION',
      entityId: targetSessionId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    db,
  );
}

export async function changeUserPassword(
  userId: string,
  currentSessionId: string,
  currentPassword: string,
  newPassword: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
): Promise<void> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt !== null) {
    throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const valid = await verifyPassword(user.passwordHash, currentPassword);
  if (!valid) {
    await recordAuditLog(
      {
        branchId: user.branchId,
        userId: user.id,
        action: 'AUTH_PASSWORD_CHANGE_FAILED',
        entityType: 'USER',
        entityId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      db,
    );
    throw new ApiError(401, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect');
  }

  const newHash = await hashPassword(newPassword);
  const now = new Date();

  await db.user.update({
    where: { id: user.id },
    data: {
      passwordHash: newHash,
      passwordChangedAt: now,
      mustChangePassword: false,
    },
  });

  // Revoke all sessions except the current one (or force re-auth on other devices)
  await db.refreshToken.updateMany({
    where: { userId: user.id, id: { not: currentSessionId }, revokedAt: null },
    data: { revokedAt: now },
  });

  await recordAuditLog(
    {
      branchId: user.branchId,
      userId: user.id,
      action: 'AUTH_PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    db,
  );
}

export async function requestPasswordReset(
  email: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
): Promise<{ resetTokenPreview?: string }> {
  const user = await db.user.findFirst({
    where: { email: email.trim().toLowerCase(), deletedAt: null, isActive: true },
  });

  // Never leak whether email exists
  if (!user) {
    return {};
  }

  const rawToken = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await db.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawToken),
      expiresAt,
    },
  });

  await recordAuditLog(
    {
      branchId: user.branchId,
      userId: user.id,
      action: 'AUTH_PASSWORD_RESET_REQUESTED',
      entityType: 'USER',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    db,
  );

  // Only expose preview token in non-production environments (never in production or logs)
  return env.NODE_ENV === 'production' ? {} : { resetTokenPreview: rawToken };
}

export async function completePasswordReset(
  rawToken: string,
  newPassword: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const record = await db.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!record || record.usedAt !== null || record.expiresAt <= now) {
    throw new ApiError(400, 'INVALID_RESET_TOKEN', 'Password reset token is invalid or expired');
  }

  const newHash = await hashPassword(newPassword);

  await db.passwordResetToken.update({
    where: { id: record.id },
    data: { usedAt: now },
  });

  await db.user.update({
    where: { id: record.userId },
    data: {
      passwordHash: newHash,
      passwordChangedAt: now,
      failedLoginAttempts: 0,
      lockedUntil: null,
      mustChangePassword: false,
    },
  });

  // Revoke all existing sessions after password reset
  await db.refreshToken.updateMany({
    where: { userId: record.userId, revokedAt: null },
    data: { revokedAt: now },
  });

  await recordAuditLog(
    {
      branchId: record.user.branchId,
      userId: record.userId,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      entityType: 'USER',
      entityId: record.userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    db,
  );
}
