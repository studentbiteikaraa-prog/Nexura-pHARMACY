import type {
  AdjustBatchStockInput,
  BulkImportMedicineRow,
  CreateBatchStockInput,
  CreateCategoryInput,
  CreateMedicineInput,
  FefoAllocationResult,
  ManufacturerDto,
  MedicineBatchDto,
  MedicineCategoryDto,
  MedicineDto,
  MedicineUnitDto,
  PriceHistoryDto,
  StockMovementDto,
  UpdateRatesInput,
} from '@pharmacy-erp/shared';
import { apiClient } from './apiClient';

export interface StockValuationSummary {
  totalCostValuation: number;
  totalUnitsBase: number;
  expiredCount: number;
  nearExpiry30Count: number;
}

export const inventoryService = {
  async listCategories(): Promise<MedicineCategoryDto[]> {
    const res = await apiClient.get<MedicineCategoryDto[]>('/categories');
    return res.data ?? [];
  },

  async createCategory(input: CreateCategoryInput): Promise<MedicineCategoryDto> {
    const res = await apiClient.post<MedicineCategoryDto>('/categories', input);
    return res.data!;
  },

  async updateCategory(
    id: string,
    input: Partial<CreateCategoryInput>,
  ): Promise<MedicineCategoryDto> {
    const res = await apiClient.put<MedicineCategoryDto>(`/categories/${id}`, input);
    return res.data!;
  },

  async listUnits(): Promise<MedicineUnitDto[]> {
    const res = await apiClient.get<MedicineUnitDto[]>('/units');
    return res.data ?? [];
  },

  async listManufacturers(): Promise<ManufacturerDto[]> {
    const res = await apiClient.get<ManufacturerDto[]>('/manufacturers');
    return res.data ?? [];
  },

  async createManufacturer(name: string, country = 'Pakistan'): Promise<ManufacturerDto> {
    const res = await apiClient.post<ManufacturerDto>('/manufacturers', { name, country });
    return res.data!;
  },

  async listMedicines(params?: { search?: string; categoryId?: string }): Promise<MedicineDto[]> {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.categoryId && params.categoryId !== 'ALL') q.set('categoryId', params.categoryId);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    const res = await apiClient.get<MedicineDto[]>(`/medicines${suffix}`);
    return res.data ?? [];
  },

  async createMedicine(input: CreateMedicineInput): Promise<MedicineDto> {
    const res = await apiClient.post<MedicineDto>('/medicines', input);
    return res.data!;
  },

  async updateMedicine(id: string, input: Partial<CreateMedicineInput>): Promise<MedicineDto> {
    const res = await apiClient.put<MedicineDto>(`/medicines/${id}`, input);
    return res.data!;
  },

  async bulkImportMedicines(rows: BulkImportMedicineRow[]) {
    const res = await apiClient.post<{
      importedCount: number;
      errorCount: number;
      errors: Array<{ row: number; sku: string; message: string }>;
    }>('/medicines/bulk-import', { rows });
    return res.data!;
  },

  async updateRates(medicineId: string, input: UpdateRatesInput): Promise<PriceHistoryDto> {
    const res = await apiClient.put<PriceHistoryDto>(`/medicines/${medicineId}/rates`, input);
    return res.data!;
  },

  async getPriceHistory(medicineId: string): Promise<PriceHistoryDto[]> {
    const res = await apiClient.get<PriceHistoryDto[]>(`/medicines/${medicineId}/price-history`);
    return res.data ?? [];
  },

  async scanCode(code: string) {
    const res = await apiClient.get<{
      medicine: MedicineDto;
      matchedBatchId: string | null;
      suggestedFefoBatch: { batchId: string; batchNumber: string; expiryDate: string } | null;
    }>(`/medicines/scan/${encodeURIComponent(code)}`);
    return res.data!;
  },

  async listBatches(params?: {
    medicineId?: string;
    expiryFilter?: string;
  }): Promise<MedicineBatchDto[]> {
    const q = new URLSearchParams();
    if (params?.medicineId) q.set('medicineId', params.medicineId);
    if (params?.expiryFilter && params.expiryFilter !== 'ALL') {
      q.set('expiryFilter', params.expiryFilter);
    }
    const suffix = q.toString() ? `?${q.toString()}` : '';
    const res = await apiClient.get<MedicineBatchDto[]>(`/batches${suffix}`);
    return res.data ?? [];
  },

  async getValuation(): Promise<StockValuationSummary> {
    const res = await apiClient.get<StockValuationSummary>('/batches/valuation');
    return res.data!;
  },

  async listStockMovements(): Promise<StockMovementDto[]> {
    const res = await apiClient.get<StockMovementDto[]>('/batches/movements');
    return res.data ?? [];
  },

  async receiveBatchStock(input: CreateBatchStockInput): Promise<MedicineBatchDto> {
    const res = await apiClient.post<MedicineBatchDto>('/batches', input);
    return res.data!;
  },

  async adjustBatchStock(batchId: string, input: AdjustBatchStockInput): Promise<MedicineBatchDto> {
    const res = await apiClient.post<MedicineBatchDto>(`/batches/${batchId}/adjust`, input);
    return res.data!;
  },

  async toggleBatchBlock(batchId: string, isBlocked: boolean, blockReason?: string) {
    await apiClient.patch(`/batches/${batchId}/block`, { isBlocked, blockReason });
  },

  async allocateFefo(
    medicineId: string,
    requestedQtyBase: number,
    manualBatchId?: string,
  ): Promise<FefoAllocationResult> {
    const res = await apiClient.post<FefoAllocationResult>('/batches/fefo-allocate', {
      medicineId,
      requestedQtyBase,
      manualBatchId,
    });
    return res.data!;
  },
};
