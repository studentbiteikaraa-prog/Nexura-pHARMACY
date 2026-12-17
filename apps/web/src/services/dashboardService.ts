import type { AdminDashboardDto, CashierDashboardDto } from '@pharmacy-erp/shared';
import { apiClient } from './apiClient';

const SHORT_CACHE_TTL_MS = 10_000;

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const adminCache = new Map<string, CacheEntry<AdminDashboardDto>>();
const adminInFlight = new Map<string, Promise<AdminDashboardDto>>();
let cashierCache: CacheEntry<CashierDashboardDto> | null = null;
let cashierInFlight: Promise<CashierDashboardDto> | null = null;

export const dashboardService = {
  invalidateCache(): void {
    adminCache.clear();
    cashierCache = null;
  },

  async getAdminDashboard(
    from: string,
    to: string,
    forceRefresh = false,
  ): Promise<AdminDashboardDto> {
    const key = `${from}:${to}`;
    const now = Date.now();
    if (!forceRefresh) {
      const cached = adminCache.get(key);
      if (cached && cached.expiresAt > now) {
        return cached.data;
      }
      const pending = adminInFlight.get(key);
      if (pending) {
        return pending;
      }
    }

    const request = apiClient
      .get<AdminDashboardDto>(
        `/dashboard/admin?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
      .then((res) => {
        const payload = res.data!;
        adminCache.set(key, { data: payload, expiresAt: Date.now() + SHORT_CACHE_TTL_MS });
        return payload;
      })
      .finally(() => {
        adminInFlight.delete(key);
      });

    adminInFlight.set(key, request);
    return request;
  },

  async getCashierDashboard(forceRefresh = false): Promise<CashierDashboardDto> {
    const now = Date.now();
    if (!forceRefresh) {
      if (cashierCache && cashierCache.expiresAt > now) {
        return cashierCache.data;
      }
      if (cashierInFlight) {
        return cashierInFlight;
      }
    }

    const request = apiClient
      .get<CashierDashboardDto>('/dashboard/cashier')
      .then((res) => {
        const payload = res.data!;
        cashierCache = { data: payload, expiresAt: Date.now() + SHORT_CACHE_TTL_MS };
        return payload;
      })
      .finally(() => {
        cashierInFlight = null;
      });

    cashierInFlight = request;
    return request;
  },
};
