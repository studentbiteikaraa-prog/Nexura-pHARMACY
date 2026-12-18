import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { PERMISSIONS } from '@pharmacy-erp/shared';
import { hashPassword } from '../../src/utils/password.js';

export interface SeededTestContext {
  db: PrismaClient;
  branchId: string;
  adminUserId: string;
  cashierUserId: string;
  adminRoleId: string;
  cashierRoleId: string;
  auditLogs: Array<{
    id: string;
    branchId: string;
    userId: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    oldValues: unknown;
    newValues: unknown;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: Date;
  }>;
}

export async function createInMemoryAuthPrisma(): Promise<SeededTestContext> {
  const branchId = crypto.randomUUID();
  const adminRoleId = crypto.randomUUID();
  const cashierRoleId = crypto.randomUUID();
  const adminUserId = crypto.randomUUID();
  const cashierUserId = crypto.randomUUID();

  const branch = { id: branchId, code: 'MAIN-LHR', name: 'Nexra Pharmacy — Okara', isActive: true };

  const allPermCodes = Object.values(PERMISSIONS);
  const permissions = allPermCodes.map((code) => ({
    id: crypto.randomUUID(),
    code,
    module: code.split('.')[0] ?? 'general',
    description: code,
    createdAt: new Date(),
  }));

  const roles = [
    {
      id: adminRoleId,
      code: 'ADMIN',
      name: 'Administrator',
      description: 'Full access',
      isSystem: true,
    },
    {
      id: cashierRoleId,
      code: 'CASHIER',
      name: 'Cashier',
      description: 'POS only',
      isSystem: true,
    },
  ];

  const cashierAllowed = new Set<string>([
    PERMISSIONS.MEDICINE_VIEW,
    PERMISSIONS.CUSTOMERS_MANAGE,
    PERMISSIONS.SALES_CREATE,
    PERMISSIONS.SALES_RETURN,
    PERMISSIONS.SALES_HISTORY_VIEW,
    PERMISSIONS.SHIFT_CLOSE,
  ]);

  let rolePermissions: Array<{ roleId: string; permissionId: string; grantedAt: Date }> = [
    ...permissions.map((p) => ({ roleId: adminRoleId, permissionId: p.id, grantedAt: new Date() })),
    ...permissions
      .filter((p) => cashierAllowed.has(p.code))
      .map((p) => ({ roleId: cashierRoleId, permissionId: p.id, grantedAt: new Date() })),
  ];

  interface InMemoryUserRow {
    id: string;
    tenantId: string | null;
    branchId: string;
    username: string;
    email: string;
    passwordHash: string;
    fullName: string;
    preferredLang: 'EN' | 'UR';
    isActive: boolean;
    isDemo: boolean;
    failedLoginAttempts: number;
    lockedUntil: Date | null;
    passwordChangedAt: Date | null;
    mustChangePassword: boolean;
    lastLoginAt: Date | null;
    deletedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }

  const users: InMemoryUserRow[] = [
    {
      id: adminUserId,
      tenantId: null,
      branchId,
      username: 'admin.test',
      email: 'admin@test.local',
      passwordHash: await hashPassword('AdminPass@2026'),
      fullName: 'Admin Tester',
      preferredLang: 'EN',
      isActive: true,
      isDemo: false,
      failedLoginAttempts: 0,
      lockedUntil: null,
      passwordChangedAt: null,
      mustChangePassword: false,
      lastLoginAt: null,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: cashierUserId,
      tenantId: null,
      branchId,
      username: 'cashier.test',
      email: 'cashier@test.local',
      passwordHash: await hashPassword('CashierPass@2026'),
      fullName: 'Cashier Tester',
      preferredLang: 'EN',
      isActive: true,
      isDemo: false,
      failedLoginAttempts: 0,
      lockedUntil: null,
      passwordChangedAt: null,
      mustChangePassword: false,
      lastLoginAt: null,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  let userRoles: Array<{ userId: string; roleId: string; assignedAt: Date }> = [
    { userId: adminUserId, roleId: adminRoleId, assignedAt: new Date() },
    { userId: cashierUserId, roleId: cashierRoleId, assignedAt: new Date() },
  ];

  const refreshTokens: Array<{
    id: string;
    userId: string;
    tokenHash: string;
    ipAddress: string | null;
    userAgent: string | null;
    expiresAt: Date;
    lastUsedAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
  }> = [];

  const passwordResetTokens: Array<{
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    usedAt: Date | null;
    createdAt: Date;
  }> = [];

  const auditLogs: SeededTestContext['auditLogs'] = [];

  function hydrateUser(u: (typeof users)[number]) {
    return {
      ...u,
      branch,
      userRoles: userRoles
        .filter((ur) => ur.userId === u.id)
        .map((ur) => {
          const role = roles.find((r) => r.id === ur.roleId)!;
          return {
            ...ur,
            role: {
              ...role,
              rolePermissions: rolePermissions
                .filter((rp) => rp.roleId === role.id)
                .map((rp) => ({
                  ...rp,
                  permission: permissions.find((p) => p.id === rp.permissionId)!,
                })),
            },
          };
        }),
    };
  }

  const db = {
    user: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const or = (where.OR as Array<Record<string, string>> | undefined) ?? [];
        const match = users.find((u) => {
          if (where.deletedAt === null && u.deletedAt !== null) return false;
          if (where.id && u.id !== where.id) return false;
          if (where.branchId && u.branchId !== where.branchId) return false;
          if (where.isActive !== undefined && u.isActive !== where.isActive) return false;
          if (where.email && u.email !== where.email) return false;
          if (or.length > 0) {
            return or.some(
              (cond) =>
                (cond.username && u.username === cond.username) ||
                (cond.email && u.email === cond.email),
            );
          }
          return true;
        });
        return match ? hydrateUser(match) : null;
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const match = users.find((u) => u.id === where.id);
        return match ? hydrateUser(match) : null;
      },
      findMany: async () => users.filter((u) => u.deletedAt === null).map(hydrateUser),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const id = crypto.randomUUID();
        const roleCreates =
          (data.userRoles as { create?: Array<{ roleId: string }> } | undefined)?.create ?? [];
        const row = {
          id,
          tenantId: null,
          branchId: data.branchId as string,
          username: data.username as string,
          email: data.email as string,
          passwordHash: data.passwordHash as string,
          fullName: data.fullName as string,
          preferredLang: (data.preferredLang as 'EN' | 'UR') ?? 'EN',
          isActive: true,
          isDemo: false,
          failedLoginAttempts: 0,
          lockedUntil: null,
          passwordChangedAt: null,
          mustChangePassword: Boolean(data.mustChangePassword),
          lastLoginAt: null,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        users.push(row);
        for (const rc of roleCreates) {
          userRoles.push({ userId: id, roleId: rc.roleId, assignedAt: new Date() });
        }
        return hydrateUser(row);
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = users.findIndex((u) => u.id === where.id);
        if (idx === -1) throw new Error('User not found');
        users[idx] = { ...users[idx]!, ...data, updatedAt: new Date() };
        return hydrateUser(users[idx]!);
      },
    },
    role: {
      findMany: async ({ where }: { where?: { id?: { in: string[] } } } = {}) => {
        const filtered = where?.id?.in ? roles.filter((r) => where.id!.in.includes(r.id)) : roles;
        return filtered.map((r) => ({
          ...r,
          rolePermissions: rolePermissions
            .filter((rp) => rp.roleId === r.id)
            .map((rp) => ({
              ...rp,
              permission: permissions.find((p) => p.id === rp.permissionId)!,
            })),
        }));
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const r = roles.find((x) => x.id === where.id);
        if (!r) return null;
        return {
          ...r,
          rolePermissions: rolePermissions
            .filter((rp) => rp.roleId === r.id)
            .map((rp) => ({
              ...rp,
              permission: permissions.find((p) => p.id === rp.permissionId)!,
            })),
        };
      },
    },
    permission: {
      findMany: async ({ where }: { where?: { code?: { in: string[] } } } = {}) => {
        if (where?.code?.in) {
          return permissions.filter((p) => where.code!.in.includes(p.code));
        }
        return permissions;
      },
    },
    userRole: {
      deleteMany: async ({ where }: { where: { userId: string } }) => {
        userRoles = userRoles.filter((ur) => ur.userId !== where.userId);
      },
      createMany: async ({ data }: { data: Array<{ userId: string; roleId: string }> }) => {
        for (const item of data) {
          userRoles.push({ ...item, assignedAt: new Date() });
        }
      },
    },
    rolePermission: {
      deleteMany: async ({ where }: { where: { roleId: string } }) => {
        rolePermissions = rolePermissions.filter((rp) => rp.roleId !== where.roleId);
      },
      createMany: async ({ data }: { data: Array<{ roleId: string; permissionId: string }> }) => {
        for (const item of data) {
          rolePermissions.push({ ...item, grantedAt: new Date() });
        }
      },
    },
    refreshToken: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: (data.id as string) ?? crypto.randomUUID(),
          userId: data.userId as string,
          tokenHash: data.tokenHash as string,
          ipAddress: (data.ipAddress as string | null) ?? null,
          userAgent: (data.userAgent as string | null) ?? null,
          expiresAt: data.expiresAt as Date,
          lastUsedAt: (data.lastUsedAt as Date | null) ?? null,
          revokedAt: null,
          createdAt: new Date(),
        };
        refreshTokens.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = refreshTokens.find((rt) => rt.id === where.id);
        if (!row) return null;
        const u = users.find((x) => x.id === row.userId)!;
        return { ...row, user: hydrateUser(u) };
      },
      findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
        return refreshTokens.find((rt) => rt.id === where.id && rt.userId === where.userId) ?? null;
      },
      findMany: async ({ where }: { where: { userId: string } }) => {
        return refreshTokens.filter(
          (rt) => rt.userId === where.userId && rt.revokedAt === null && rt.expiresAt > new Date(),
        );
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = refreshTokens.findIndex((rt) => rt.id === where.id);
        if (idx === -1) throw new Error('Session not found');
        refreshTokens[idx] = { ...refreshTokens[idx]!, ...data };
        return refreshTokens[idx]!;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id?: string | { not: string }; userId: string; revokedAt?: null };
        data: { revokedAt: Date };
      }) => {
        for (const rt of refreshTokens) {
          if (rt.userId !== where.userId) continue;
          if (where.revokedAt === null && rt.revokedAt !== null) continue;
          if (typeof where.id === 'string' && rt.id !== where.id) continue;
          if (typeof where.id === 'object' && rt.id === where.id.not) continue;
          rt.revokedAt = data.revokedAt;
        }
      },
    },
    passwordResetToken: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          userId: data.userId as string,
          tokenHash: data.tokenHash as string,
          expiresAt: data.expiresAt as Date,
          usedAt: null,
          createdAt: new Date(),
        };
        passwordResetTokens.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { tokenHash: string } }) => {
        const row = passwordResetTokens.find((t) => t.tokenHash === where.tokenHash);
        if (!row) return null;
        const user = users.find((u) => u.id === row.userId)!;
        return { ...row, user };
      },
      update: async ({ where, data }: { where: { id: string }; data: { usedAt: Date } }) => {
        const row = passwordResetTokens.find((t) => t.id === where.id)!;
        row.usedAt = data.usedAt;
        return row;
      },
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          branchId: data.branchId as string,
          userId: (data.userId as string | null) ?? null,
          action: data.action as string,
          entityType: data.entityType as string,
          entityId: (data.entityId as string | null) ?? null,
          oldValues: data.oldValues ?? null,
          newValues: data.newValues ?? null,
          ipAddress: (data.ipAddress as string | null) ?? null,
          userAgent: (data.userAgent as string | null) ?? null,
          createdAt: new Date(),
        };
        auditLogs.unshift(row);
        return row;
      },
      findMany: async () =>
        auditLogs.map((l) => {
          const u = users.find((x) => x.id === l.userId);
          return {
            ...l,
            user: u ? { id: u.id, username: u.username, fullName: u.fullName } : null,
          };
        }),
      count: async () => auditLogs.length,
    },
  } as unknown as PrismaClient;

  return { db, branchId, adminUserId, cashierUserId, adminRoleId, cashierRoleId, auditLogs };
}
