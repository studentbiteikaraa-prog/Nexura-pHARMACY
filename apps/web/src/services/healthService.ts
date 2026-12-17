import type { ApiResponse, HealthStatus } from '@pharmacy-erp/shared';
import { apiClient } from './apiClient';

export async function fetchHealthStatus(): Promise<ApiResponse<HealthStatus>> {
  return apiClient.get<HealthStatus>('/health');
}
