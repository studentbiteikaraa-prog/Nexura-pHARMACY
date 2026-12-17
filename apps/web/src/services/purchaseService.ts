import type {
  CreatePurchaseInput,
  CreateSupplierInput,
  PurchaseInvoiceDto,
  PurchaseReturnDto,
  PurchaseReturnInput,
  ReceivePurchaseGoodsInput,
  RecordPartyPaymentInput,
  SupplierDto,
  SupplierLedgerSummaryDto,
} from '@pharmacy-erp/shared';
import { apiClient } from './apiClient';

export const purchaseService = {
  async listSuppliers(search = ''): Promise<SupplierDto[]> {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await apiClient.get<SupplierDto[]>(`/suppliers${q}`);
    return res.data ?? [];
  },

  async createSupplier(input: CreateSupplierInput): Promise<SupplierDto> {
    const res = await apiClient.post<SupplierDto>('/suppliers', input);
    return res.data!;
  },

  async updateSupplier(id: string, input: Partial<CreateSupplierInput>): Promise<SupplierDto> {
    const res = await apiClient.patch<SupplierDto>(`/suppliers/${id}`, input);
    return res.data!;
  },

  async getSupplierLedger(
    supplierId: string,
    filters?: { from?: string; to?: string },
  ): Promise<SupplierLedgerSummaryDto> {
    const q = new URLSearchParams();
    if (filters?.from) q.set('from', filters.from);
    if (filters?.to) q.set('to', filters.to);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    const res = await apiClient.get<SupplierLedgerSummaryDto>(
      `/suppliers/${supplierId}/ledger${suffix}`,
    );
    return res.data!;
  },

  async recordSupplierPayment(
    supplierId: string,
    input: RecordPartyPaymentInput,
  ): Promise<{
    paymentId: string;
    supplierId: string;
    amountPaid: number;
    remainingPayable: number;
  }> {
    const res = await apiClient.post<{
      paymentId: string;
      supplierId: string;
      amountPaid: number;
      remainingPayable: number;
    }>(`/suppliers/${supplierId}/payments`, input);
    return res.data!;
  },

  async listPurchases(filters?: {
    supplierId?: string;
    status?: string;
  }): Promise<PurchaseInvoiceDto[]> {
    const q = new URLSearchParams();
    if (filters?.supplierId) q.set('supplierId', filters.supplierId);
    if (filters?.status && filters.status !== 'ALL') q.set('status', filters.status);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    const res = await apiClient.get<PurchaseInvoiceDto[]>(`/purchases${suffix}`);
    return res.data ?? [];
  },

  async createPurchase(input: CreatePurchaseInput): Promise<PurchaseInvoiceDto> {
    const res = await apiClient.post<PurchaseInvoiceDto>('/purchases', input);
    return res.data!;
  },

  async verifyPurchase(id: string): Promise<PurchaseInvoiceDto> {
    const res = await apiClient.post<PurchaseInvoiceDto>(`/purchases/${id}/verify`, {});
    return res.data!;
  },

  async receiveGoods(id: string, input: ReceivePurchaseGoodsInput): Promise<PurchaseInvoiceDto> {
    const res = await apiClient.post<PurchaseInvoiceDto>(`/purchases/${id}/receive`, input);
    return res.data!;
  },

  async listPurchaseReturns(): Promise<PurchaseReturnDto[]> {
    const res = await apiClient.get<PurchaseReturnDto[]>('/purchases/returns');
    return res.data ?? [];
  },

  async processPurchaseReturn(input: PurchaseReturnInput): Promise<PurchaseReturnDto> {
    const res = await apiClient.post<PurchaseReturnDto>('/purchases/returns', input);
    return res.data!;
  },
};
