import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminDashboardDto } from '@pharmacy-erp/shared';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Package,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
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
import { AnimatedCounter } from '@/components/ui/animated-counter';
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
  const [breakdownView, setBreakdownView] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('MONTHLY');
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
      raw: data.kpis.todaySales,
      isCurrency: true,
      tone: 'text-primary',
      icon: Banknote,
      iconBg: 'bg-teal-50 text-secondary',
    },
    {
      label: t('dashboard.monthlySales'),
      raw: data.kpis.monthlySales,
      isCurrency: true,
      tone: 'text-primary',
      icon: TrendingUp,
      iconBg: 'bg-slate-100 text-primary',
    },
    {
      label: t('dashboard.grossProfit'),
      raw: data.kpis.grossProfit,
      isCurrency: true,
      tone: 'text-secondary',
      icon: Wallet,
      iconBg: 'bg-teal-50 text-secondary',
    },
    {
      label: t('dashboard.netProfitMtd'),
      raw: data.kpis.netProfit,
      isCurrency: true,
      tone: data.kpis.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600',
      icon: TrendingUp,
      iconBg: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: t('dashboard.dailyExpenses'),
      raw: data.kpis.dailyExpenses,
      isCurrency: true,
      tone: 'text-primary',
      icon: Wallet,
      iconBg: 'bg-slate-100 text-primary',
    },
    {
      label: t('dashboard.monthlyExpenses'),
      raw: data.kpis.monthlyExpenses,
      isCurrency: true,
      tone: 'text-primary',
      icon: Wallet,
      iconBg: 'bg-slate-100 text-primary',
    },
    {
      label: t('dashboard.totalStockValue'),
      raw: data.kpis.totalStockValue,
      isCurrency: true,
      tone: 'text-primary',
      icon: Package,
      iconBg: 'bg-teal-50 text-secondary',
    },
    {
      label: t('dashboard.lowStockMedicines'),
      raw: data.kpis.lowStockMedicines,
      isCurrency: false,
      tone: data.kpis.lowStockMedicines > 0 ? 'text-amber-700' : 'text-primary',
      icon: AlertTriangle,
      iconBg: 'bg-amber-50 text-amber-700',
    },
    {
      label: t('dashboard.expiringSoon'),
      raw: data.kpis.nearExpiryBatches,
      isCurrency: false,
      tone: data.kpis.nearExpiryBatches > 0 ? 'text-amber-700' : 'text-primary',
      icon: AlertTriangle,
      iconBg: 'bg-amber-50 text-amber-700',
    },
    {
      label: t('dashboard.expiredStock'),
      raw: data.kpis.expiredStock,
      isCurrency: false,
      tone: data.kpis.expiredStock > 0 ? 'text-red-600' : 'text-primary',
      icon: AlertTriangle,
      iconBg: 'bg-red-50 text-red-600',
    },
    {
      label: t('dashboard.customerReceivables'),
      raw: data.kpis.customerReceivables,
      isCurrency: true,
      tone: 'text-amber-700',
      icon: Users,
      iconBg: 'bg-amber-50 text-amber-700',
    },
    {
      label: t('dashboard.supplierPayables'),
      raw: data.kpis.supplierPayables,
      isCurrency: true,
      tone: 'text-amber-700',
      icon: Building2,
      iconBg: 'bg-amber-50 text-amber-700',
    },
    {
      label: t('dashboard.totalStaff'),
      raw: data.kpis.totalStaff,
      isCurrency: false,
      tone: 'text-secondary',
      icon: Users,
      iconBg: 'bg-teal-50 text-secondary',
    },
  ];

  const breakdownData =
    breakdownView === 'WEEKLY'
      ? data.charts.weeklySalesTrend.map((d) => ({
          label: d.day,
          primary: d.amount,
          secondary: 0,
        }))
      : breakdownView === 'DAILY'
        ? data.charts.salesVsExpenses.map((d) => ({
            label: d.period,
            primary: d.sales,
            secondary: d.expenses,
          }))
        : data.charts.monthlyProfitTrend.map((d) => ({
            label: d.month,
            primary: d.grossProfit,
            secondary: d.netProfit,
          }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-5"
    >
      {/* TailAdmin-style Overview Header + Date Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-primary">{t('nav.dashboard')}</h2>
            <p className="text-xs text-muted-foreground">{t('appSubtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
        </div>

        {/* 13 KPI Cards Grid */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">{card.label}</span>
                  <span className={`grid h-8 w-8 place-items-center rounded-lg ${card.iconBg}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <div className={`mt-2 text-xl font-bold ${card.tone}`}>
                  <AnimatedCounter
                    value={card.raw}
                    formatter={(n) => (card.isCurrency ? formatPKR(n, lang) : String(Math.round(n)))}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Revenue & Profit Breakdown Area Chart (Daily / Weekly / Monthly) */}
      <Card className="shadow-sm">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div>
            <CardTitle className="text-sm font-bold text-primary">
              {t('dashboard.monthlyProfitLine')}
            </CardTitle>
            <p className="text-[11px] text-muted-foreground">{t('dashboard.afterOpexPayroll')}</p>
          </div>
          <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs">
            {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBreakdownView(mode)}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  breakdownView === mode
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-muted-foreground hover:text-primary'
                }`}
              >
                {mode === 'DAILY' ? 'Daily' : mode === 'WEEKLY' ? 'Weekly' : 'Monthly'}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-[250px] w-full" aria-label={t('dashboard.monthlyProfitLine')}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={breakdownData}>
                <defs>
                  <linearGradient id="nexuraTealGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0d9488" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#0d9488" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="nexuraNavyGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0f2942" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0f2942" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                <Tooltip formatter={(v) => pkrTick(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  type="monotone"
                  dataKey="primary"
                  name={breakdownView === 'MONTHLY' ? t('dashboard.grossProfit') : t('nav.sales')}
                  stroke="#0d9488"
                  strokeWidth={2}
                  fill="url(#nexuraTealGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="secondary"
                  name={
                    breakdownView === 'MONTHLY' ? t('dashboard.netProfitMtd') : t('nav.expenses')
                  }
                  stroke="#0f2942"
                  strokeWidth={2}
                  fill="url(#nexuraNavyGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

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
