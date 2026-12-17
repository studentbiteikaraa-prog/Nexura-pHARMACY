import type {
  CashierShiftDto,
  CreateCustomerInput,
  CustomerDto,
  CustomerLedgerSummaryDto,
  HoldInvoiceInput,
  PosCatalogItemDto,
  PosCheckoutInput,
  RecordPartyPaymentInput,
  SaleInvoiceDto,
  SaleReturnDto,
  SalesReturnInput,
} from '@pharmacy-erp/shared';
import { apiClient } from './apiClient';

export const posService = {
  async searchCatalog(q = ''): Promise<PosCatalogItemDto[]> {
    const query = q ? `?q=${encodeURIComponent(q)}` : '';
    const res = await apiClient.get<PosCatalogItemDto[]>(`/pos/catalog${query}`);
    return res.data ?? [];
  },

  async checkout(input: PosCheckoutInput): Promise<SaleInvoiceDto> {
    const res = await apiClient.post<SaleInvoiceDto>('/pos/sales', input);
    return res.data!;
  },

  async holdInvoice(input: HoldInvoiceInput): Promise<SaleInvoiceDto> {
    const res = await apiClient.post<SaleInvoiceDto>('/pos/sales/hold', input);
    return res.data!;
  },

  async listSales(status = 'ALL'): Promise<SaleInvoiceDto[]> {
    const q = status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
    const res = await apiClient.get<SaleInvoiceDto[]>(`/pos/sales${q}`);
    return res.data ?? [];
  },

  async getInvoice(id: string): Promise<SaleInvoiceDto> {
    const res = await apiClient.get<SaleInvoiceDto>(`/pos/sales/${id}`);
    return res.data!;
  },

  async cancelSale(id: string, reason: string): Promise<SaleInvoiceDto> {
    const res = await apiClient.post<SaleInvoiceDto>(`/pos/sales/${id}/cancel`, { reason });
    return res.data!;
  },

  async processReturn(input: SalesReturnInput): Promise<SaleReturnDto> {
    const res = await apiClient.post<SaleReturnDto>('/pos/returns', input);
    return res.data!;
  },

  async listCustomers(search = ''): Promise<CustomerDto[]> {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await apiClient.get<CustomerDto[]>(`/customers${q}`);
    return res.data ?? [];
  },

  async createCustomer(input: CreateCustomerInput): Promise<CustomerDto> {
    const res = await apiClient.post<CustomerDto>('/customers', input);
    return res.data!;
  },

  async getCustomerHistory(customerId: string) {
    const res = await apiClient.get<
      Array<{
        id: string;
        invoiceNo: string;
        saleDate: string;
        totalAmount: number;
        paidAmount: number;
        status: string;
      }>
    >(`/customers/${customerId}/history`);
    return res.data ?? [];
  },

  async getCustomerLedger(
    customerId: string,
    filters?: { from?: string; to?: string },
  ): Promise<CustomerLedgerSummaryDto> {
    const q = new URLSearchParams();
    if (filters?.from) q.set('from', filters.from);
    if (filters?.to) q.set('to', filters.to);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    const res = await apiClient.get<CustomerLedgerSummaryDto>(
      `/customers/${customerId}/ledger${suffix}`,
    );
    return res.data!;
  },

  async recordCustomerPayment(customerId: string, input: RecordPartyPaymentInput) {
    const res = await apiClient.post<{
      paymentId: string;
      customerId: string;
      amountPaid: number;
      remainingReceivable: number;
    }>(`/customers/${customerId}/payments`, input);
    return res.data!;
  },

  async getCurrentShift(): Promise<CashierShiftDto | null> {
    const res = await apiClient.get<CashierShiftDto | null>('/shifts/current');
    return res.data;
  },

  async openShift(openingCash: number): Promise<CashierShiftDto> {
    const res = await apiClient.post<CashierShiftDto>('/shifts/open', { openingCash });
    return res.data!;
  },

  async closeShift(actualCountedCash: number, notes?: string): Promise<CashierShiftDto> {
    const res = await apiClient.post<CashierShiftDto>('/shifts/close', {
      actualCountedCash,
      notes,
    });
    return res.data!;
  },
};
