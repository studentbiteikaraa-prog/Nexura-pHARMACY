import type {
  ApproveExpenseInput,
  CashAccountDto,
  CashAdjustmentInput,
  CashBookEntryDto,
  CashTransferInput,
  ChartAccountDto,
  CreateAccountInput,
  CreateCashAccountInput,
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  CreateJournalEntryInput,
  CreateRecurringExpenseInput,
  DailyCashSummaryDto,
  ExpenseCategoryDto,
  ExpenseDto,
  FinancialReportsOverviewDto,
  JournalEntryDto,
  OtherIncomeInput,
  ProfitAndLossReportDto,
  RecurringExpenseDto,
} from '@pharmacy-erp/shared';
import { apiClient } from './apiClient';

export const financeService = {
  async listExpenseCategories(): Promise<ExpenseCategoryDto[]> {
    const res = await apiClient.get<ExpenseCategoryDto[]>('/finance/expense-categories');
    return res.data ?? [];
  },

  async createExpenseCategory(input: CreateExpenseCategoryInput): Promise<ExpenseCategoryDto> {
    const res = await apiClient.post<ExpenseCategoryDto>('/finance/expense-categories', input);
    return res.data!;
  },

  async listExpenses(filters?: {
    from?: string;
    to?: string;
    categoryId?: string;
    approvalStatus?: string;
  }): Promise<ExpenseDto[]> {
    const q = new URLSearchParams();
    if (filters?.from) q.set('from', filters.from);
    if (filters?.to) q.set('to', filters.to);
    if (filters?.categoryId && filters.categoryId !== 'ALL')
      q.set('categoryId', filters.categoryId);
    if (filters?.approvalStatus && filters.approvalStatus !== 'ALL') {
      q.set('approvalStatus', filters.approvalStatus);
    }
    const suffix = q.toString() ? `?${q.toString()}` : '';
    const res = await apiClient.get<ExpenseDto[]>(`/finance/expenses${suffix}`);
    return res.data ?? [];
  },

  async createExpense(input: CreateExpenseInput): Promise<ExpenseDto> {
    const res = await apiClient.post<ExpenseDto>('/finance/expenses', input);
    return res.data!;
  },

  async approveExpense(id: string, input: ApproveExpenseInput): Promise<ExpenseDto> {
    const res = await apiClient.post<ExpenseDto>(`/finance/expenses/${id}/approve`, input);
    return res.data!;
  },

  async listRecurringExpenses(): Promise<RecurringExpenseDto[]> {
    const res = await apiClient.get<RecurringExpenseDto[]>('/finance/recurring-expenses');
    return res.data ?? [];
  },

  async createRecurringExpense(input: CreateRecurringExpenseInput): Promise<RecurringExpenseDto> {
    const res = await apiClient.post<RecurringExpenseDto>('/finance/recurring-expenses', input);
    return res.data!;
  },

  async generateDueRecurring(asOfDate: string): Promise<ExpenseDto[]> {
    const res = await apiClient.post<ExpenseDto[]>('/finance/recurring-expenses/generate-due', {
      asOfDate,
    });
    return res.data ?? [];
  },

  async listCashAccounts(): Promise<CashAccountDto[]> {
    const res = await apiClient.get<CashAccountDto[]>('/finance/accounts');
    return res.data ?? [];
  },

  async createCashAccount(input: CreateCashAccountInput): Promise<CashAccountDto> {
    const res = await apiClient.post<CashAccountDto>('/finance/accounts', input);
    return res.data!;
  },

  async transferCash(input: CashTransferInput) {
    const res = await apiClient.post('/finance/cash-transfers', input);
    return res.data!;
  },

  async adjustCash(input: CashAdjustmentInput) {
    const res = await apiClient.post('/finance/cash-adjustments', input);
    return res.data!;
  },

  async recordOtherIncome(input: OtherIncomeInput) {
    const res = await apiClient.post('/finance/other-income', input);
    return res.data!;
  },

  async listCashbook(filters?: {
    from?: string;
    to?: string;
    cashAccountId?: string;
    bookType?: 'ALL' | 'CASH' | 'BANK';
  }): Promise<CashBookEntryDto[]> {
    const q = new URLSearchParams();
    if (filters?.from) q.set('from', filters.from);
    if (filters?.to) q.set('to', filters.to);
    if (filters?.cashAccountId && filters.cashAccountId !== 'ALL') {
      q.set('cashAccountId', filters.cashAccountId);
    }
    if (filters?.bookType) q.set('bookType', filters.bookType);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    const res = await apiClient.get<CashBookEntryDto[]>(`/finance/cashbook${suffix}`);
    return res.data ?? [];
  },

  async getDailyCashSummary(date: string): Promise<DailyCashSummaryDto> {
    const res = await apiClient.get<DailyCashSummaryDto>(
      `/finance/daily-summary?date=${encodeURIComponent(date)}`,
    );
    return res.data!;
  },

  async listChartOfAccounts(): Promise<ChartAccountDto[]> {
    const res = await apiClient.get<ChartAccountDto[]>('/finance/chart-of-accounts');
    return res.data ?? [];
  },

  async createChartAccount(input: CreateAccountInput): Promise<ChartAccountDto> {
    const res = await apiClient.post<ChartAccountDto>('/finance/chart-of-accounts', input);
    return res.data!;
  },

  async listJournals(filters?: {
    from?: string;
    to?: string;
    sourceType?: string;
  }): Promise<JournalEntryDto[]> {
    const q = new URLSearchParams();
    if (filters?.from) q.set('from', filters.from);
    if (filters?.to) q.set('to', filters.to);
    if (filters?.sourceType) q.set('sourceType', filters.sourceType);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    const res = await apiClient.get<JournalEntryDto[]>(`/finance/journals${suffix}`);
    return res.data ?? [];
  },

  async createManualJournal(input: CreateJournalEntryInput) {
    const res = await apiClient.post('/finance/journals', input);
    return res.data!;
  },

  async getProfitAndLoss(from: string, to: string): Promise<ProfitAndLossReportDto> {
    const res = await apiClient.get<ProfitAndLossReportDto>(
      `/finance/reports/pnl?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    );
    return res.data!;
  },

  async getReportsOverview(from: string, to: string): Promise<FinancialReportsOverviewDto> {
    const res = await apiClient.get<FinancialReportsOverviewDto>(
      `/finance/reports/overview?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    );
    return res.data!;
  },
};
