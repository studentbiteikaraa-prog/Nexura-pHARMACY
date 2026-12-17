import type { PermissionCode } from '../constants/index.js';

export type SupportedLanguage = 'en' | 'ur';
export type TextDirection = 'ltr' | 'rtl';

export type UserRole = 'ADMIN' | 'CASHIER' | 'PHARMACIST' | 'MANAGER';

export type PaymentMethod = 'CASH' | 'CARD' | 'BANK' | 'MOBILE_WALLET' | 'CREDIT';

export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  requestId?: string;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T | null;
  error: ApiErrorDetail | null;
  meta?: ApiMeta;
}

export interface HealthStatus {
  status: 'ok' | 'degraded';
  service: string;
  environment: string;
  version: string;
  timestamp: string;
  uptimeSeconds: number;
  database: {
    status: 'connected' | 'disconnected';
    engine: 'postgresql';
    latencyMs?: number;
  };
}

export interface AuthenticatedUser {
  id: string;
  branchId: string;
  branchName: string;
  username: string;
  email: string;
  fullName: string;
  preferredLang: SupportedLanguage;
  isActive: boolean;
  mustChangePassword: boolean;
  roles: string[];
  permissions: PermissionCode[];
}

export interface AuthSessionSummary {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  isCurrent: boolean;
}

export interface UserSummary {
  id: string;
  username: string;
  email: string;
  fullName: string;
  isActive: boolean;
  isDemo: boolean;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  roles: { id: string; code: string; name: string }[];
}

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  createdAt: string;
  user: { id: string; username: string; fullName: string } | null;
  oldValues: unknown;
  newValues: unknown;
}
