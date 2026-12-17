export interface AdminDashboardDto {
  range: {
    from: string;
    to: string;
  };
  kpis: {
    todaySales: number;
    monthlySales: number;
    grossProfit: number;
    netProfit: number;
    dailyExpenses: number;
    monthlyExpenses: number;
    totalStockValue: number;
    lowStockMedicines: number;
    nearExpiryBatches: number;
    expiredStock: number;
    customerReceivables: number;
    supplierPayables: number;
    totalStaff: number;
  };
  charts: {
    salesVsExpenses: Array<{ period: string; sales: number; expenses: number }>;
    monthlyProfitTrend: Array<{ month: string; grossProfit: number; netProfit: number }>;
    expenseByCategory: Array<{ category: string; amount: number }>;
    salesByMedicineCategory: Array<{ category: string; amount: number }>;
    weeklySalesTrend: Array<{ day: string; amount: number }>;
    monthlyRevenueComparison: Array<{
      month: string;
      currentRevenue: number;
      previousRevenue: number;
    }>;
    topSellingMedicines: Array<{
      medicineId: string;
      name: string;
      quantityBase: number;
      revenue: number;
    }>;
    stockByCategory: Array<{ category: string; valueAtCost: number; units: number }>;
  };
  criticalAlerts: Array<{
    type: 'EXPIRED' | 'NEAR_EXPIRY' | 'LOW_STOCK';
    title: string;
    subtitle: string;
  }>;
}

export interface CashierDashboardDto {
  todayPersonalSales: number;
  invoiceCount: number;
  heldInvoicesCount: number;
  shift: {
    id: string | null;
    status: string;
    openingCash: number;
    expectedCash: number;
    cashSales: number;
    digitalSales: number;
    openedAt: string | null;
  };
  recentTransactions: Array<{
    id: string;
    invoiceNo: string;
    saleDate: string;
    customerName: string;
    paymentMethod: string;
    totalAmount: number;
    status: string;
  }>;
}
