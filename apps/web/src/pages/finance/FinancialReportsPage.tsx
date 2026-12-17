import { useCallback, useEffect, useState } from 'react';
import { PERMISSIONS, type FinancialReportsOverviewDto } from '@pharmacy-erp/shared';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DateRangePresets } from '@/components/shared/DateRangePresets';
import { ReportExportBar } from '@/components/shared/ReportExportBar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { financeService } from '@/services/financeService';
import { formatPKR } from '@/utils/currency';

export function FinancialReportsPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [overview, setOverview] = useState<FinancialReportsOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      setOverview(await financeService.getReportsOverview(from, to));
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [from, pushToast, t, to]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white p-3">
        <DateRangePresets
          from={from}
          to={to}
          onChange={(f, tVal) => {
            setFrom(f);
            setTo(tVal);
          }}
        />
        <ReportExportBar
          report="profit-loss"
          requiredPermission={PERMISSIONS.REPORTS_PROFIT}
          params={{ from, to }}
        />
      </div>
      <div className="print-hidden flex flex-wrap gap-2 rounded-lg border border-border bg-white px-3 py-2 text-xs">
        <span className="self-center font-semibold text-primary">Additional Exports:</span>
        <ReportExportBar
          report="sales-summary"
          requiredPermission={PERMISSIONS.SALES_HISTORY_VIEW}
          params={{ from, to }}
          showPrint={false}
        />
        <ReportExportBar
          report="expenses-summary"
          requiredPermission={PERMISSIONS.EXPENSES_VIEW}
          params={{ from, to }}
          showPrint={false}
        />
        <ReportExportBar
          report="inventory-valuation"
          requiredPermission={PERMISSIONS.PURCHASE_COST_VIEW}
          showPrint={false}
        />
        <ReportExportBar
          report="payroll-summary"
          requiredPermission={PERMISSIONS.PAYROLL_VIEW}
          showPrint={false}
        />
      </div>

      {loading && <div className="text-xs text-muted-foreground">{t('loadingData')}</div>}

      {overview && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Card>
              <CardContent className="p-3">
                <div className="text-[11px] text-muted-foreground">{t('finance.netSales')}</div>
                <div className="text-base font-bold text-primary">
                  {formatPKR(overview.pnl.netSales, lang)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3">
                <div className="text-[11px] text-muted-foreground">{t('finance.grossProfit')}</div>
                <div className="text-base font-bold text-secondary">
                  {formatPKR(overview.pnl.grossProfit, lang)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3">
                <div className="text-[11px] text-muted-foreground">{t('finance.netProfit')}</div>
                <div
                  className={`text-base font-bold ${overview.pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}
                >
                  {formatPKR(overview.pnl.netProfit, lang)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3">
                <div className="text-[11px] text-muted-foreground">
                  {t('finance.stockValuation')}
                </div>
                <div className="text-base font-bold">
                  {formatPKR(overview.stockValuationAtCost, lang)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3">
                <div className="text-[11px] text-muted-foreground">
                  {t('finance.journalStatus')}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <Badge variant={overview.journalBalanceCheck.isBalanced ? 'success' : 'danger'}>
                    {overview.journalBalanceCheck.isBalanced
                      ? t('finance.balanced')
                      : t('finance.unbalanced')}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="space-y-2 p-4 text-xs">
                <h3 className="text-sm font-bold text-primary">{t('finance.pnlStatement')}</h3>
                <div className="divide-y">
                  <div className="flex justify-between py-1.5">
                    <span>{t('finance.grossSales')}</span>
                    <strong>{formatPKR(overview.pnl.grossSales, lang)}</strong>
                  </div>
                  <div className="flex justify-between py-1.5 text-muted-foreground">
                    <span>(-) {t('finance.salesDiscounts')}</span>
                    <span>{formatPKR(overview.pnl.salesDiscounts, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 text-muted-foreground">
                    <span>(-) {t('finance.salesReturns')}</span>
                    <span>{formatPKR(overview.pnl.salesReturns, lang)}</span>
                  </div>
                  <div className="flex justify-between bg-muted/20 py-1.5 font-semibold">
                    <span>{t('finance.netSales')}</span>
                    <span>{formatPKR(overview.pnl.netSales, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 text-muted-foreground">
                    <span>(-) {t('finance.cogs')}</span>
                    <span>{formatPKR(overview.pnl.netCogs, lang)}</span>
                  </div>
                  <div className="flex justify-between bg-muted/20 py-1.5 font-bold text-secondary">
                    <span>{t('finance.grossProfit')}</span>
                    <span>{formatPKR(overview.pnl.grossProfit, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 text-muted-foreground">
                    <span>(-) {t('finance.operatingExpenses')}</span>
                    <span>{formatPKR(overview.pnl.operatingExpenses, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 text-muted-foreground">
                    <span>(-) {t('finance.payrollExpense')}</span>
                    <span>{formatPKR(overview.pnl.payrollExpense, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 text-emerald-700">
                    <span>(+) {t('finance.otherIncome')}</span>
                    <span>{formatPKR(overview.pnl.otherIncome, lang)}</span>
                  </div>
                  <div className="flex justify-between bg-primary/5 px-2 py-2 text-sm font-bold text-primary">
                    <span>{t('finance.netProfit')}</span>
                    <span>{formatPKR(overview.pnl.netProfit, lang)}</span>
                  </div>
                  <div className="flex justify-between pt-2 text-[11px] text-muted-foreground">
                    <span>{t('finance.inventoryAssetNote')}</span>
                    <span>{formatPKR(overview.pnl.inventoryPurchasesCostNote, lang)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4 text-xs">
                <h3 className="mb-3 text-sm font-bold text-primary">{t('finance.dailyTrend')}</h3>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.dailyIncomeVsExpense}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="income" fill="#0d9488" name={t('finance.netSales')} />
                      <Bar dataKey="expense" fill="#0f2942" name={t('finance.operatingExpenses')} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="p-4 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-bold text-primary">{t('finance.receivablesTotal')}</h3>
                  <strong>{formatPKR(overview.totalCustomerReceivables, lang)}</strong>
                </div>
                <div className="divide-y">
                  {overview.outstandingCustomerInvoices.map((c) => (
                    <div key={c.customerId} className="flex justify-between py-1.5">
                      <span>{c.name}</span>
                      <span className="font-semibold text-amber-700">
                        {formatPKR(c.balance, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-bold text-primary">{t('finance.payablesTotal')}</h3>
                  <strong>{formatPKR(overview.totalSupplierPayables, lang)}</strong>
                </div>
                <div className="divide-y">
                  {overview.outstandingSupplierPayables.map((s) => (
                    <div key={s.supplierId} className="flex justify-between py-1.5">
                      <span>{s.name}</span>
                      <span className="font-semibold text-amber-700">
                        {formatPKR(s.balance, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
