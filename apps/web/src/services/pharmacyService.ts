import type {
  AdjustLoyaltyPointsInput,
  CreateAlternativeInput,
  CreatePrescriptionInput,
  CreateSafetyWarningInput,
  ExpiryDashboardDto,
  ExportFormat,
  ExportReportType,
  LoyaltyReportDto,
  LoyaltyTransactionDto,
  MedicineAlternativeDto,
  MedicineSafetyWarningDto,
  NotificationDto,
  PharmacySettingsDto,
  PrescriptionDto,
  StockReorderSuggestionDto,
  UpdatePharmacySettingsInput,
} from '@pharmacy-erp/shared';
import { webEnv } from '@/utils/env';
import { apiClient, ApiClientError } from './apiClient';

export const pharmacyService = {
  async listPrescriptions(params?: {
    search?: string;
    customerId?: string;
    unattachedOnly?: boolean;
  }): Promise<PrescriptionDto[]> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.customerId) qs.set('customerId', params.customerId);
    if (params?.unattachedOnly) qs.set('unattachedOnly', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiClient.get<PrescriptionDto[]>(`/pharmacy/prescriptions${suffix}`);
    return res.data!;
  },

  async createPrescription(input: CreatePrescriptionInput): Promise<PrescriptionDto> {
    const res = await apiClient.post<PrescriptionDto>('/pharmacy/prescriptions', input);
    return res.data!;
  },

  async attachPrescriptionToSale(prescriptionId: string, saleId: string): Promise<PrescriptionDto> {
    const res = await apiClient.post<PrescriptionDto>(
      `/pharmacy/prescriptions/${prescriptionId}/attach-sale`,
      { saleId },
    );
    return res.data!;
  },

  async listAlternatives(medicineId?: string): Promise<MedicineAlternativeDto[]> {
    const qs = medicineId ? `?medicineId=${encodeURIComponent(medicineId)}` : '';
    const res = await apiClient.get<MedicineAlternativeDto[]>(`/pharmacy/alternatives${qs}`);
    return res.data!;
  },

  async createAlternative(input: CreateAlternativeInput): Promise<MedicineAlternativeDto> {
    const res = await apiClient.post<MedicineAlternativeDto>('/pharmacy/alternatives', input);
    return res.data!;
  },

  async verifyAlternative(id: string, isVerified: boolean): Promise<MedicineAlternativeDto> {
    const res = await apiClient.patch<MedicineAlternativeDto>(
      `/pharmacy/alternatives/${id}/verify`,
      { isVerified },
    );
    return res.data!;
  },

  async deleteAlternative(id: string): Promise<void> {
    await apiClient.delete(`/pharmacy/alternatives/${id}`);
  },

  async listWarnings(medicineId?: string, activeOnly = false): Promise<MedicineSafetyWarningDto[]> {
    const qs = new URLSearchParams();
    if (medicineId) qs.set('medicineId', medicineId);
    if (activeOnly) qs.set('activeOnly', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiClient.get<MedicineSafetyWarningDto[]>(`/pharmacy/warnings${suffix}`);
    return res.data!;
  },

  async createWarning(input: CreateSafetyWarningInput): Promise<MedicineSafetyWarningDto> {
    const res = await apiClient.post<MedicineSafetyWarningDto>('/pharmacy/warnings', input);
    return res.data!;
  },

  async toggleWarning(id: string, isActive: boolean): Promise<MedicineSafetyWarningDto> {
    const res = await apiClient.patch<MedicineSafetyWarningDto>(`/pharmacy/warnings/${id}/toggle`, {
      isActive,
    });
    return res.data!;
  },

  async getExpiryDashboard(days?: number): Promise<ExpiryDashboardDto> {
    const qs = days ? `?days=${days}` : '';
    const res = await apiClient.get<ExpiryDashboardDto>(`/pharmacy/expiry-dashboard${qs}`);
    return res.data!;
  },

  async getReorderSuggestions(): Promise<StockReorderSuggestionDto[]> {
    const res = await apiClient.get<StockReorderSuggestionDto[]>('/pharmacy/reorder-suggestions');
    return res.data!;
  },

  async setPreferredSupplier(
    medicineId: string,
    preferredSupplierId: string | null,
  ): Promise<void> {
    await apiClient.patch(`/pharmacy/medicines/${medicineId}/preferred-supplier`, {
      preferredSupplierId,
    });
  },

  async getLoyaltyReport(): Promise<LoyaltyReportDto> {
    const res = await apiClient.get<LoyaltyReportDto>('/pharmacy/loyalty/report');
    return res.data!;
  },

  async adjustLoyaltyPoints(input: AdjustLoyaltyPointsInput): Promise<LoyaltyTransactionDto> {
    const res = await apiClient.post<LoyaltyTransactionDto>('/pharmacy/loyalty/adjust', input);
    return res.data!;
  },

  async listNotifications(unreadOnly = false): Promise<NotificationDto[]> {
    const qs = unreadOnly ? '?unreadOnly=true' : '';
    const res = await apiClient.get<NotificationDto[]>(`/pharmacy/notifications${qs}`);
    return res.data!;
  },

  async markNotificationRead(id: string): Promise<void> {
    await apiClient.post(`/pharmacy/notifications/${id}/read`);
  },

  async markAllNotificationsRead(): Promise<void> {
    await apiClient.post('/pharmacy/notifications/read-all');
  },

  async getSettings(): Promise<PharmacySettingsDto> {
    const res = await apiClient.get<PharmacySettingsDto>('/pharmacy/settings');
    return res.data!;
  },

  async updateSettings(input: UpdatePharmacySettingsInput): Promise<PharmacySettingsDto> {
    const res = await apiClient.put<PharmacySettingsDto>('/pharmacy/settings', input);
    return res.data!;
  },

  async downloadExport(
    report: ExportReportType,
    format: ExportFormat,
    params?: { from?: string; to?: string; days?: number },
  ): Promise<void> {
    const qs = new URLSearchParams({ format });
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.days) qs.set('days', String(params.days));

    const url = `${webEnv.VITE_API_BASE_URL.replace(/\/+$/, '')}/exports/${report}?${qs.toString()}`;
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) {
      throw new ApiClientError(res.status, 'EXPORT_FAILED', 'Permission denied or export failed');
    }

    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `${report}-${new Date().toISOString().slice(0, 10)}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objUrl);
  },
};
