export type AlternativeRelationshipType =
  'GENERIC_EQUIVALENT' | 'BRAND_ALTERNATIVE' | 'THERAPEUTIC_ALTERNATIVE';

export type SafetyWarningSeverity = 'INFO' | 'CAUTION' | 'CRITICAL';

export interface PrescriptionItemDto {
  id: string;
  medicineId: string;
  brandName: string;
  genericName: string;
  strength: string | null;
  dosage: string;
  durationDays: number | null;
  quantity: number;
  notes: string | null;
}

export interface PrescriptionDto {
  id: string;
  referenceNo: string;
  branchId: string;
  saleId: string | null;
  invoiceNo: string | null;
  customerId: string | null;
  customerName: string | null;
  patientName: string;
  doctorName: string;
  doctorLicense: string | null;
  diagnosis: string | null;
  notes: string | null;
  imageUrl: string | null;
  prescribedAt: string;
  createdAt: string;
  items: PrescriptionItemDto[];
}

export interface MedicineAlternativeDto {
  id: string;
  medicineId: string;
  alternativeMedicineId: string | null;
  alternativeBrandName: string;
  alternativeGenericName: string;
  relationshipType: AlternativeRelationshipType;
  equivalentStrength: string | null;
  dosageForm: string | null;
  manufacturerName: string | null;
  isVerified: boolean;
  verifiedByName: string | null;
  referenceNote: string | null;
  availableStockBase: number;
  retailPrice: number | null;
  createdAt: string;
}

export interface MedicineSafetyWarningDto {
  id: string;
  medicineId: string;
  medicineName: string;
  severity: SafetyWarningSeverity;
  title: string;
  details: string;
  referenceSource: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExpiryBatchRowDto {
  id: string;
  medicineId: string;
  brandName: string;
  genericName: string;
  batchNumber: string;
  expiryDate: string;
  daysToExpiry: number;
  expiryStatus: 'EXPIRED' | 'EXPIRING_30' | 'EXPIRING_60' | 'EXPIRING_90' | 'VALID';
  quantityAvailable: number;
  purchasePrice: number;
  costValue: number;
  isBlocked: boolean;
  supplierId: string | null;
  supplierName: string | null;
  purchaseInvoiceNo: string | null;
  returnEligible: boolean;
}

export interface ExpiryLossRowDto {
  id: string;
  date: string;
  batchId: string;
  batchNumber: string;
  medicineName: string;
  quantityLost: number;
  unitCost: number;
  lossValue: number;
  source: 'WRITE_OFF' | 'UNSOLD_EXPIRED';
  notes: string | null;
}

export interface ExpiryDashboardDto {
  alertPeriodDays: number;
  configuredAlertWindows: number[];
  summary: {
    expiredBatchesCount: number;
    expiredUnits: number;
    expiredStockCostValue: number;
    expiringSoonCount: number;
    expiring30Count: number;
    expiring60Count: number;
    expiring90Count: number;
    returnEligibleCount: number;
    writtenOffLossValue: number;
  };
  batches: ExpiryBatchRowDto[];
  lossReport: ExpiryLossRowDto[];
}

export interface StockReorderSuggestionDto {
  medicineId: string;
  sku: string;
  brandName: string;
  genericName: string;
  reorderLevel: number;
  availableStockBase: number;
  pendingOrderQty: number;
  suggestedOrderQty: number;
  preferredSupplierId: string | null;
  preferredSupplierName: string | null;
  estimatedUnitCost: number;
  estimatedOrderCost: number;
  hasPendingPo: boolean;
}

export interface LoyaltyConfigDto {
  enabled: boolean;
  pointsPer100Pkr: number;
  pkrPerPoint: number;
  minRedeemPoints: number;
}

export interface LoyaltyTransactionDto {
  id: string;
  customerId: string;
  customerName: string;
  saleId: string | null;
  invoiceNo: string | null;
  type: 'EARN' | 'REDEEM' | 'ADJUST';
  points: number;
  pkrValue: number;
  notes: string | null;
  createdAt: string;
}

export interface LoyaltyReportDto {
  config: LoyaltyConfigDto;
  totalPointsOutstanding: number;
  totalPointsIssued: number;
  totalPointsRedeemed: number;
  totalRedemptionValuePkr: number;
  topMembers: Array<{
    customerId: string;
    customerName: string;
    phone: string | null;
    loyaltyPoints: number;
    redeemablePkr: number;
  }>;
  recentTransactions: LoyaltyTransactionDto[];
}

export type AppNotificationType =
  | 'LOW_STOCK'
  | 'EXPIRY_WARNING'
  | 'EXPIRY_CRITICAL'
  | 'PAYMENT_DUE'
  | 'SHIFT_VARIANCE'
  | 'SYSTEM'
  | 'CUSTOMER_CREDIT_LIMIT'
  | 'PAYROLL_REMINDER'
  | 'RECURRING_EXPENSE_REMINDER'
  | 'SUPPLIER_PAYABLE';

export interface NotificationDto {
  id: string;
  type: AppNotificationType;
  title: string;
  message: string;
  isRead: boolean;
  sourceKey: string | null;
  createdAt: string;
}

export interface PharmacySettingsDto {
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  drugLicenseNo: string;
  ntnNo: string;
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'DD-MMM-YYYY';
  defaultTaxRate: number;
  expiryAlertDays: number[];
  lowStockDefaultReorder: number;
  customerCreditWarningPercent: number;
  supplierPayableAlertThreshold: number;
  loyalty: LoyaltyConfigDto;
}

export type ExportReportType =
  | 'inventory-valuation'
  | 'expiry-loss'
  | 'reorder-suggestions'
  | 'sales-summary'
  | 'expenses-summary'
  | 'profit-loss'
  | 'payroll-summary'
  | 'loyalty-report'
  | 'audit-logs';

export type ExportFormat = 'csv' | 'xlsx' | 'pdf';
