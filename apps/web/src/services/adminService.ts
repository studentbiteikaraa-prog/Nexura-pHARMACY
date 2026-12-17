import type {
  AuditLogItem,
  CreateUserInput,
  RoleSummary,
  UpdateRolePermissionsInput,
  UpdateUserRolesInput,
  UpdateUserStatusInput,
  UserSummary,
} from '@pharmacy-erp/shared';
import { apiClient } from './apiClient';

export interface PermissionRecord {
  id: string;
  code: string;
  module: string;
  description: string | null;
}

export const adminService = {
  async listUsers(): Promise<UserSummary[]> {
    const res = await apiClient.get<UserSummary[]>('/users');
    return res.data ?? [];
  },

  async createUser(input: CreateUserInput): Promise<UserSummary> {
    const res = await apiClient.post<UserSummary>('/users', input);
    return res.data!;
  },

  async updateUserStatus(userId: string, input: UpdateUserStatusInput): Promise<void> {
    await apiClient.patch(`/users/${userId}/status`, input);
  },

  async updateUserRoles(userId: string, input: UpdateUserRolesInput): Promise<void> {
    await apiClient.put(`/users/${userId}/roles`, input);
  },

  async listRoles(): Promise<RoleSummary[]> {
    const res = await apiClient.get<RoleSummary[]>('/roles');
    return res.data ?? [];
  },

  async listPermissions(): Promise<PermissionRecord[]> {
    const res = await apiClient.get<PermissionRecord[]>('/roles/permissions');
    return res.data ?? [];
  },

  async updateRolePermissions(roleId: string, input: UpdateRolePermissionsInput): Promise<void> {
    await apiClient.put(`/roles/${roleId}/permissions`, input);
  },

  async listAuditLogs(page = 1, limit = 25): Promise<{ items: AuditLogItem[]; total: number }> {
    const res = await apiClient.get<AuditLogItem[]>(`/audit-logs?page=${page}&limit=${limit}`);
    return {
      items: res.data ?? [],
      total: res.meta?.total ?? 0,
    };
  },
};
