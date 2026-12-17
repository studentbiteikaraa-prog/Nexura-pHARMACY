export const CURRENCY_CONFIG = {
  code: 'PKR',
  symbol: 'Rs.',
  locale: 'en-PK',
  decimalPlaces: 2,
} as const;

export const SUPPORTED_LANGUAGES = {
  en: { code: 'en', label: 'English', dir: 'ltr' },
  ur: { code: 'ur', label: 'اردو', dir: 'rtl' },
} as const;

export const DEFAULT_EXPIRY_ALERT_DAYS = [30, 60, 90] as const;

export const USER_ROLES = ['ADMIN', 'CASHIER', 'PHARMACIST', 'MANAGER'] as const;

export const PERMISSIONS = {
  DASHBOARD_ADMIN: 'dashboard.admin',
  MEDICINE_VIEW: 'medicine.view',
  MEDICINE_CREATE: 'medicine.create',
  MEDICINE_EDIT: 'medicine.edit',
  INVENTORY_ADJUST: 'inventory.adjust',
  PURCHASE_CREATE: 'purchase.create',
  PURCHASE_COST_VIEW: 'purchase.cost.view',
  SUPPLIERS_MANAGE: 'suppliers.manage',
  CUSTOMERS_MANAGE: 'customers.manage',
  SALES_CREATE: 'sales.create',
  SALES_RETURN: 'sales.return',
  SALES_HISTORY_VIEW: 'sales.history.view',
  SHIFT_CLOSE: 'shift.close',
  EXPENSES_VIEW: 'expenses.view',
  EXPENSES_MANAGE: 'expenses.manage',
  PAYROLL_VIEW: 'payroll.view',
  PAYROLL_MANAGE: 'payroll.manage',
  REPORTS_PROFIT: 'reports.profit',
  USERS_MANAGE: 'users.manage',
  ROLES_MANAGE: 'roles.manage',
  SETTINGS_MANAGE: 'settings.manage',
  AUDIT_VIEW: 'audit.view',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
