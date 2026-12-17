import type {
  AuthenticatedUser,
  AuthSessionSummary,
  ChangePasswordInput,
  LoginInput,
  RequestPasswordResetInput,
  ResetPasswordInput,
} from '@pharmacy-erp/shared';
import { apiClient } from './apiClient';

export const authService = {
  async login(input: LoginInput): Promise<AuthenticatedUser> {
    const res = await apiClient.post<{ user: AuthenticatedUser }>('/auth/login', input);
    return res.data!.user;
  },

  async logout(): Promise<void> {
    await apiClient.post('/auth/logout', undefined, { skipRefresh: true });
  },

  async me(): Promise<AuthenticatedUser> {
    const res = await apiClient.get<{ user: AuthenticatedUser }>('/auth/me');
    return res.data!.user;
  },

  async listSessions(): Promise<AuthSessionSummary[]> {
    const res = await apiClient.get<{ sessions: AuthSessionSummary[] }>('/auth/sessions');
    return res.data!.sessions;
  },

  async revokeSession(sessionId: string): Promise<void> {
    await apiClient.delete(`/auth/sessions/${sessionId}`);
  },

  async changePassword(input: ChangePasswordInput): Promise<void> {
    await apiClient.post('/auth/change-password', input);
  },

  async forgotPassword(
    input: RequestPasswordResetInput,
  ): Promise<{ message: string; resetTokenPreview?: string }> {
    const res = await apiClient.post<{ message: string; resetTokenPreview?: string }>(
      '/auth/forgot-password',
      input,
    );
    return res.data!;
  },

  async resetPassword(input: ResetPasswordInput): Promise<void> {
    await apiClient.post('/auth/reset-password', input);
  },
};
