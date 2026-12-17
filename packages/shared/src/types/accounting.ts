export interface ExpenseCategoryDto {
  id: string;
  code: string;
  name: string;
  nameUr: string | null;
  isSystem: boolean;
}

export interface ExpenseDto {
  id: string;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  cashAccountId: string | null;
  cashAccountName: string | null;
  recurringExpenseId: string | null;
  expenseType: string;
  paymentMethod: string;
  amount: number;
  expenseDate: string;
  description: string;
  receiptUrl: string | null;
  approvalStatus: string;
  approvedAt: string | null;
  createdAt: string;
}

export interface RecurringExpenseDto {
  id: string;
  categoryId: string;
  categoryName: string;
  title: string;
  description: string | null;
  paymentMethod: string;
  amount: number;
  frequency: string;
  nextDueDate: string;
  lastGeneratedAt: string | null;
  isActive: boolean;
}

export interface CashAccountDto {
  id: string;
  name: string;
  accountType: string;
  bankName: string | null;
  accountNumber: string | null;
  openingBalance: number;
  currentBalance: number;
  isActive: boolean;
}

export interface CashBookEntryDto {
  id: string;
  bookType: 'CASH' | 'BANK';
  cashAccountId: string;
  accountName: string;
  direction: 'IN' | 'OUT';
  category: string;
  amount: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  bankRefNo: string | null;
  reconciled: boolean;
  description: string | null;
  entryDate: string;
}

export interface DailyCashSummaryDto {
  date: string;
  openingBalance: number;
  totalReceipts: number;
  totalPayments: number;
  closingBalance: number;
  accounts: Array<{
    accountId: string;
    name: string;
    accountType: string;
    openingBalance: number;
    receipts: number;
    payments: number;
    closingBalance: number;
  }>;
}

export interface ChartAccountDto {
  id: string;
  code: string;
  name: string;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  isSystem: boolean;
  isActive: boolean;
  totalDebit: number;
  totalCredit: number;
  balance: number;
}

export interface JournalEntryDto {
  id: string;
  entryNo: string;
  entryDate: string;
  sourceType: string;
  sourceId: string;
  description: string;
  totalDebit: number;
  totalCredit: number;
  lines: Array<{
    id: string;
    accountId: string;
    accountCode: string;
    accountName: string;
    debit: number;
    credit: number;
    memo: string | null;
  }>;
}

export interface ProfitAndLossReportDto {
  from: string;
  to: string;
  grossSales: number;
  salesDiscounts: number;
  salesReturns: number;
  netSales: number;
  cogs: number;
  returnedCogs: number;
  netCogs: number;
  grossProfit: number;
  operatingExpenses: number;
  operatingExpensesByCategory: Array<{ category: string; amount: number }>;
  payrollExpense: number;
  otherIncome: number;
  netProfit: number;
  inventoryPurchasesCostNote: number;
}

export interface FinancialReportsOverviewDto {
  from: string;
  to: string;
  pnl: ProfitAndLossReportDto;
  dailyIncomeVsExpense: Array<{ date: string; income: number; expense: number }>;
  cashbookSummary: {
    openingBalance: number;
    totalCashIn: number;
    totalCashOut: number;
    closingBalance: number;
  };
  bankbookSummary: {
    openingBalance: number;
    totalBankIn: number;
    totalBankOut: number;
    closingBalance: number;
  };
  totalCustomerReceivables: number;
  totalSupplierPayables: number;
  outstandingCustomerInvoices: Array<{
    customerId: string;
    name: string;
    balance: number;
  }>;
  outstandingSupplierPayables: Array<{
    supplierId: string;
    name: string;
    balance: number;
  }>;
  stockValuationAtCost: number;
  stockUnitsBase: number;
  journalBalanceCheck: {
    totalDebits: number;
    totalCredits: number;
    isBalanced: boolean;
  };
}
