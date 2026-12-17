export interface PosCatalogBatchDto {
  id: string;
  batchNumber: string;
  expiryDate: string;
  quantityAvailable: number;
  purchasePrice: number;
  salePrice: number;
  wholesalePrice: number;
  specialPrice: number;
}

export interface PosCatalogItemDto {
  id: string;
  sku: string;
  brandName: string;
  genericName: string;
  manufacturerName: string;
  dosageForm: string;
  strength: string | null;
  barcode: string | null;
  qrIdentifier: string | null;
  baseUnitId: string;
  baseUnitCode: string;
  isControlledRx: boolean;
  taxRate: number;
  totalAvailableBase: number;
  units: Array<{
    unitId: string;
    code: string;
    name: string;
    factorToBase: number;
    isDefaultSale: boolean;
  }>;
  batches: PosCatalogBatchDto[];
}

export interface SaleInvoiceBatchLineDto {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantityBase: number;
  unitCost: number;
}

export interface SaleInvoiceItemDto {
  id: string;
  medicineId: string;
  medicineName: string;
  genericName: string;
  unitId: string;
  unitCode: string;
  quantitySold: number;
  quantityBase: number;
  unitPrice: number;
  discount: number;
  tax: number;
  totalPrice: number;
  returnedQtyBase: number;
  batches: SaleInvoiceBatchLineDto[];
}

export interface SaleInvoiceDto {
  id: string;
  invoiceNo: string;
  saleDate: string;
  branchName: string;
  branchAddress: string | null;
  branchPhone: string | null;
  branchLicenseNo: string | null;
  cashierName: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  totalAmount: number;
  paidAmount: number;
  remainingBalance: number;
  status: string;
  paymentStatus: string;
  notes: string | null;
  items: SaleInvoiceItemDto[];
  payments: Array<{
    id: string;
    paymentMethod: string;
    amount: number;
    referenceNo: string | null;
    paidAt: string;
  }>;
}

export interface CustomerDto {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  customerType: string;
  openingBalance: number;
  creditLimit: number;
  currentBalance: number;
  loyaltyPoints?: number;
  isActive: boolean;
}

export interface SaleReturnDto {
  id: string;
  saleId: string;
  invoiceNo: string;
  returnNo: string;
  refundMethod: string;
  totalRefund: number;
  reason: string;
  createdAt: string;
  items: Array<{
    id: string;
    saleItemId: string;
    batchId: string;
    quantityBase: number;
    refundAmount: number;
    restocked: boolean;
  }>;
}

export interface CashierShiftDto {
  id: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  expectedCash: number | null;
  actualCountedCash: number | null;
  variance: number | null;
  status: 'OPEN' | 'CLOSED';
}
