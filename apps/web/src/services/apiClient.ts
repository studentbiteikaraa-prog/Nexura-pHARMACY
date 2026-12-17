import type { ApiResponse } from '@pharmacy-erp/shared';
import { webEnv } from '@/utils/env';

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  idempotencyKey?: string;
  skipRefresh?: boolean;
}

class ApiClient {
  private readonly baseUrl: string;
  private refreshPromise: Promise<boolean> | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async tryRefresh(): Promise<boolean> {
    if (!this.refreshPromise) {
      this.refreshPromise = fetch(`${this.baseUrl}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
        .then((res) => res.ok)
        .catch(() => false)
        .finally(() => {
          this.refreshPromise = null;
        });
    }
    return this.refreshPromise;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const { body, headers, idempotencyKey, skipRefresh, ...rest } = options;
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;

    const requestHeaders = new Headers(headers);
    requestHeaders.set('Accept', 'application/json');

    if (body !== undefined) {
      requestHeaders.set('Content-Type', 'application/json');
    }

    if (idempotencyKey) {
      requestHeaders.set('X-Idempotency-Key', idempotencyKey);
    }

    const response = await fetch(`${this.baseUrl}${normalizedPath}`, {
      ...rest,
      headers: requestHeaders,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const json = (await response.json()) as ApiResponse<T>;

    if (
      response.status === 401 &&
      !skipRefresh &&
      normalizedPath !== '/auth/login' &&
      normalizedPath !== '/auth/refresh'
    ) {
      const refreshed = await this.tryRefresh();
      if (refreshed) {
        return this.request<T>(path, { ...options, skipRefresh: true });
      }
    }

    if (!response.ok) {
      throw new ApiClientError(
        response.status,
        json?.error?.code ?? 'HTTP_ERROR',
        json?.error?.message ?? `Request failed with status ${response.status}`,
        json?.error?.details,
      );
    }

    return json;
  }

  get<T>(path: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, { ...options, method: 'GET' });
  }

  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, { ...options, method: 'POST', body });
  }

  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, { ...options, method: 'PUT', body });
  }

  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, { ...options, method: 'PATCH', body });
  }

  delete<T>(path: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>(path, { ...options, method: 'DELETE' });
  }
}

export const apiClient = new ApiClient(webEnv.VITE_API_BASE_URL);
