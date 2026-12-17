export interface SupplierDto {
  id: string;
  name: string;
  companyName: string | null;
  contactPerson: string | null;
  phone: string;
  email: string | null;
  address: string | null;
  ntnNumber: string | null;
  openingBalance: number;
  paymentTerms: string | null;
  currentBalance: number;
  isActive: boolean;
}

export interface PurchaseItemDto {
  id: string;
  medicineId: string;
  medicineName: string;
  batchId: string | null;
  unitId: string;
  unitCode: string;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  quantityOrdered: number;
  quantityBase: number;
  quantityReceivedBase: number;
  bonusQtyBase: number;
  unitCostBase: number;
  salePriceBase: number;
  totalCost: number;
}

export interface PurchaseInvoiceDto {
  id: string;
  invoiceNo: string;
  supplierInvoiceNo: string | null;
  supplierId: string;
  supplierName: string;
  purchaseDate: string;
  dueDate: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  freightCharges: number;
  additionalCharges: number;
  totalAmount: number;
  paidAmount: number;
  remainingPayable: number;
  status: string;
  verifiedAt: string | null;
  items: PurchaseItemDto[];
}

export interface LedgerEntryDto {
  id: string;
  entryType: 'DEBIT' | 'CREDIT';
  amount: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  description: string | null;
  entryDate: string;
}

export interface SupplierLedgerSummaryDto {
  supplier: SupplierDto;
  openingBalance: number;
  totalPurchases: number;
  totalPayments: number;
  totalReturns: number;
  outstandingPayable: number;
  entries: LedgerEntryDto[];
}

export interface CustomerLedgerSummaryDto {
  customer: {
    id: string;
    name: string;
    phone: string | null;
    address: string | null;
    customerType: string;
    openingBalance: number;
    creditLimit: number;
    currentBalance: number;
    isActive: boolean;
  };
  openingBalance: number;
  totalSales: number;
  totalPayments: number;
  totalReturns: number;
  outstandingReceivable: number;
  entries: LedgerEntryDto[];
}

export interface PurchaseReturnDto {
  id: string;
  purchaseId: string;
  invoiceNo: string;
  returnNo: string;
  refundMethod: string;
  totalDebit: number;
  reason: string;
  createdAt: string;
}
