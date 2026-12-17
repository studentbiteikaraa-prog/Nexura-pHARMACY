export interface MedicineCategoryDto {
  id: string;
  name: string;
  nameUr: string | null;
  parentId: string | null;
  description: string | null;
  isActive: boolean;
}

export interface MedicineUnitDto {
  id: string;
  code: string;
  name: string;
  nameUr: string | null;
}

export interface ManufacturerDto {
  id: string;
  name: string;
  country: string | null;
}

export interface MedicineUnitConversionDto {
  id: string;
  fromUnitId: string;
  fromUnitCode: string;
  fromUnitName: string;
  toUnitId: string;
  toUnitCode: string;
  conversionFactor: number;
  isDefaultSale: boolean;
}

export interface MedicineDto {
  id: string;
  sku: string;
  brandName: string;
  genericName: string;
  categoryId: string;
  categoryName: string;
  subcategoryId: string | null;
  subcategoryName: string | null;
  manufacturerId: string;
  manufacturerName: string;
  baseUnitId: string;
  baseUnitCode: string;
  dosageForm: string;
  strength: string | null;
  description: string | null;
  barcode: string | null;
  qrIdentifier: string | null;
  rackLocation: string | null;
  reorderLevel: number;
  isControlledRx: boolean;
  taxRate: number;
  defaultPurchasePrice: number;
  defaultRetailPrice: number;
  defaultWholesalePrice: number;
  defaultSpecialPrice: number;
  marginPercent: number;
  computedStockBase: number;
  isLowStock: boolean;
  isActive: boolean;
  unitConversions: MedicineUnitConversionDto[];
}

export interface MedicineBatchDto {
  id: string;
  branchId: string;
  medicineId: string;
  medicineName: string;
  genericName: string;
  supplierId: string | null;
  supplierName: string | null;
  purchaseId: string | null;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  daysToExpiry: number;
  expiryStatus: 'OK' | 'NEAR_90' | 'NEAR_60' | 'CRITICAL_30' | 'EXPIRED';
  purchasePrice: number;
  salePrice: number;
  wholesalePrice: number;
  specialPrice: number;
  receivedQuantity: number;
  quantityAvailable: number;
  damagedQuantity: number;
  isBlocked: boolean;
  blockReason: string | null;
  valuationCost: number;
}

export interface FefoAllocationSlice {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  allocatedQtyBase: number;
  purchasePrice: number;
  salePrice: number;
}

export interface FefoAllocationResult {
  medicineId: string;
  requestedQtyBase: number;
  allocatedQtyBase: number;
  shortfallQtyBase: number;
  slices: FefoAllocationSlice[];
}

export interface StockMovementDto {
  id: string;
  batchId: string;
  batchNumber: string;
  medicineName: string;
  movementType: string;
  quantityChange: number;
  balanceAfter: number;
  referenceType: string;
  notes: string | null;
  createdBy: string;
  createdAt: string;
}

export interface PriceHistoryDto {
  id: string;
  medicineId: string;
  batchId: string | null;
  oldPurchasePrice: number;
  newPurchasePrice: number;
  oldRetailPrice: number;
  newRetailPrice: number;
  oldWholesalePrice: number;
  newWholesalePrice: number;
  oldSpecialPrice: number;
  newSpecialPrice: number;
  marginPercent: number;
  reason: string | null;
  changedBy: string;
  createdAt: string;
}
