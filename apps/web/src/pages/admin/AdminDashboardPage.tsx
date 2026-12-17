import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminDashboardDto } from '@pharmacy-erp/shared';
import { RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DateRangePresets } from '@/components/shared/DateRangePresets';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { DashboardSkeleton } from '@/components/ui/skeleton';
import { useLocale } from '@/contexts/LocaleContext';
import { ApiClientError } from '@/services/apiClient';
import { dashboardService } from '@/services/dashboardService';
import { formatPKR } from '@/utils/currency';

const PIE_COLORS = ['#0f2942', '#0d9488', '#334155', '#14b8a6', '#475569', '#0284c7', '#f59e0b'];

export function AdminDashboardPage() {
  const { t, lang } = useLocale();
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<AdminDashboardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqSeq = useRef(0);

  const loadDashboard = useCallback(
    async (forceRefresh = false) => {
      const seq = ++reqSeq.current;
      setLoading(true);
      setError(null);
      try {
        const res = await dashboardService.getAdminDashboard(from, to, forceRefresh);
        if (seq === reqSeq.current) {
          setData(res);
        }
      } catch (err) {
        if (seq === reqSeq.current) {
          setError(err instanceof ApiClientError ? err.message : t('errorDescription'));
        }
      } finally {
        if (seq === reqSeq.current) {
          setLoading(false);
        }
      }
    },
    [from, t, to],
  );

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return <DashboardSkeleton />;
  }

  if (error && !data) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 p-8 text-center">
          <div className="text-sm font-semibold text-red-600">{t('errorTitle')}</div>
          <div className="text-xs text-muted-foreground">{error}</div>
          <Button variant="secondary" size="sm" onClick={() => void loadDashboard(true)}>
            {t('retry')}
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const pkrTick = (v: number) => formatPKR(v, lang);

  const kpiCards = [
    {
      label: t('dashboard.todaysSales'),
      value: formatPKR(data.kpis.todaySales, lang),
      tone: 'text-primary',
    },
    {
      label: t('dashboard.monthlySales'),
      value: formatPKR(data.kpis.monthlySales, lang),
      tone: 'text-primary',
    },
    {
      label: t('dashboard.grossProfit'),
      value: formatPKR(data.kpis.grossProfit, lang),
      tone: 'text-secondary',
    },
    {
      label: t('dashboard.netProfitMtd'),
      value: formatPKR(data.kpis.netProfit, lang),
      tone: data.kpis.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600',
    },
    {
      label: t('dashboard.dailyExpenses'),
      value: formatPKR(data.kpis.dailyExpenses, lang),
      tone: 'text-primary',
    },
    {
      label: t('dashboard.monthlyExpenses'),
      value: formatPKR(data.kpis.monthlyExpenses, lang),
      tone: 'text-primary',
    },
    {
      label: t('dashboard.totalStockValue'),
      value: formatPKR(data.kpis.totalStockValue, lang),
      tone: 'text-primary',
    },
    {
      label: t('dashboard.lowStockMedicines'),
      value: String(data.kpis.lowStockMedicines),
      tone: data.kpis.lowStockMedicines > 0 ? 'text-amber-700' : 'text-primary',
    },
    {
      label: t('dashboard.expiringSoon'),
      value: String(data.kpis.nearExpiryBatches),
      tone: data.kpis.nearExpiryBatches > 0 ? 'text-amber-700' : 'text-primary',
    },
    {
      label: t('dashboard.expiredStock'),
      value: String(data.kpis.expiredStock),
      tone: data.kpis.expiredStock > 0 ? 'text-red-600' : 'text-primary',
    },
    {
      label: t('dashboard.customerReceivables'),
      value: formatPKR(data.kpis.customerReceivables, lang),
      tone: 'text-amber-700',
    },
    {
      label: t('dashboard.supplierPayables'),
      value: formatPKR(data.kpis.supplierPayables, lang),
      tone: 'text-amber-700',
    },
    {
      label: t('dashboard.totalStaff'),
      value: String(data.kpis.totalStaff),
      tone: 'text-secondary',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-5"
    >
      {/* Date Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-white p-3">
        <DateRangePresets
          from={from}
          to={to}
          onChange={(f, tVal) => {
            setFrom(f);
            setTo(tVal);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadDashboard(true)}
          disabled={loading}
          aria-label={t('retry')}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {/* 13 KPI Cards Grid */}
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {kpiCards.map((card) => (
          <Card key={card.label} className="shadow-sm">
            <CardHeader className="pb-1 pt-3.5">
              <CardTitle className="text-[11px] font-medium text-muted-foreground">
                {card.label}
              </CardTitle>
            </CardHeader>
            <CardContent className="pb-3.5">
              <div className={`text-lg font-bold ${card.tone}`}>{card.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Row 1: Sales vs Expenses Bar Chart & Monthly Profit Line Chart */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.salesVsExpenses')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.charts.salesVsExpenses.length === 0 ? (
              <EmptyState title={t('dashboard.noChartData')} />
            ) : (
              <div className="h-[240px] w-full" aria-label={t('dashboard.salesVsExpenses')}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.salesVsExpenses}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fill: '#64748b', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                    <Tooltip formatter={(v) => pkrTick(Number(v))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="sales"
                      name={t('nav.sales')}
                      fill="#0d9488"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="expenses"
                      name={t('nav.expenses')}
                      fill="#0f2942"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.monthlyProfitLine')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[240px] w-full" aria-label={t('dashboard.monthlyProfitLine')}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.charts.monthlyProfitTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fill: '#64748b', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                  <Tooltip formatter={(v) => pkrTick(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line
                    type="monotone"
                    dataKey="grossProfit"
                    name={t('dashboard.grossProfit')}
                    stroke="#0d9488"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="netProfit"
                    name={t('dashboard.netProfitMtd')}
                    stroke="#0f2942"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Expense Category Pie Chart & Medicine Category Sales Pie Chart */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.expenseCategoryPie')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.charts.expenseByCategory.length === 0 ? (
              <EmptyState title={t('dashboard.noChartData')} />
            ) : (
              <div className="h-[240px] w-full" aria-label={t('dashboard.expenseCategoryPie')}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.charts.expenseByCategory}
                      dataKey="amount"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      outerRadius={78}
                    >
                      {data.charts.expenseByCategory.map((entry, idx) => (
                        <Cell key={entry.category} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => pkrTick(Number(v))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.medicineCategoryPie')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.charts.salesByMedicineCategory.length === 0 ? (
              <EmptyState title={t('dashboard.noChartData')} />
            ) : (
              <div className="h-[240px] w-full" aria-label={t('dashboard.medicineCategoryPie')}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.charts.salesByMedicineCategory}
                      dataKey="amount"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      outerRadius={78}
                    >
                      {data.charts.salesByMedicineCategory.map((entry, idx) => (
                        <Cell key={entry.category} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => pkrTick(Number(v))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Weekly Sales Trend & Monthly Revenue Comparison */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.weeklySalesTrend')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[220px] w-full" aria-label={t('dashboard.weeklySalesTrend')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.weeklySalesTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fill: '#64748b', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                  <Tooltip formatter={(v) => pkrTick(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="amount"
                    name={t('nav.sales')}
                    fill="#0d9488"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.monthlyRevenueComparison')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[220px] w-full" aria-label={t('dashboard.monthlyRevenueComparison')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.monthlyRevenueComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fill: '#64748b', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                  <Tooltip formatter={(v) => pkrTick(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="currentRevenue"
                    name={t('dashboard.currentPeriod')}
                    fill="#0f2942"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="previousRevenue"
                    name={t('dashboard.previousPeriod')}
                    fill="#94a3b8"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 4: Top-Selling Medicines, Stock Category Distribution & Critical Alerts */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.topSellingMedicines')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.charts.topSellingMedicines.length === 0 ? (
              <EmptyState title={t('dashboard.noChartData')} />
            ) : (
              <div className="h-[220px] w-full" aria-label={t('dashboard.topSellingMedicines')}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.topSellingMedicines} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} />
                    <YAxis
                      dataKey="name"
                      type="category"
                      width={90}
                      tick={{ fill: '#334155', fontSize: 10 }}
                    />
                    <Tooltip formatter={(v) => pkrTick(Number(v))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="revenue"
                      name={t('nav.sales')}
                      fill="#0d9488"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.stockCategoryDistribution')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.charts.stockByCategory.length === 0 ? (
              <EmptyState title={t('dashboard.noChartData')} />
            ) : (
              <div
                className="h-[220px] w-full"
                aria-label={t('dashboard.stockCategoryDistribution')}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.stockByCategory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="category" tick={{ fill: '#64748b', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                    <Tooltip formatter={(v) => pkrTick(Number(v))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="valueAtCost"
                      name={t('dashboard.totalStockValue')}
                      fill="#0f2942"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.criticalAlerts')}
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y text-xs">
            {data.criticalAlerts.length === 0 ? (
              <div className="py-6 text-center text-muted-foreground">{t('noNotifications')}</div>
            ) : (
              data.criticalAlerts.map((alert, idx) => (
                <div
                  key={`${alert.title}-${idx}`}
                  className="flex items-center justify-between py-2"
                >
                  <div>
                    <div className="font-medium text-foreground">{alert.title}</div>
                    <div className="text-[11px] text-muted-foreground">{alert.subtitle}</div>
                  </div>
                  <Badge
                    variant={
                      alert.type === 'EXPIRED'
                        ? 'danger'
                        : alert.type === 'NEAR_EXPIRY'
                          ? 'warning'
                          : 'info'
                    }
                  >
                    {alert.type === 'EXPIRED'
                      ? t('dashboard.expired')
                      : alert.type === 'NEAR_EXPIRY'
                        ? t('dashboard.expiringLt30')
                        : t('dashboard.lowStock')}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </motion.div>
  );
}
