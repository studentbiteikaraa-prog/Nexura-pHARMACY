import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CashierDashboardDto } from '@pharmacy-erp/shared';
import { Lock, RefreshCw, ShoppingCart } from 'lucide-react';
import { motion } from 'motion/react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/dialog';
import { DashboardSkeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { ApiClientError } from '@/services/apiClient';
import { dashboardService } from '@/services/dashboardService';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

type CashierTxRow = CashierDashboardDto['recentTransactions'][number];

export function CashierDashboardPage() {
  const { user } = useAuth();
  const { t, lang } = useLocale();
  const navigate = useNavigate();
  const [confirmShiftOpen, setConfirmShiftOpen] = useState(false);
  const [data, setData] = useState<CashierDashboardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqSeq = useRef(0);

  const loadData = useCallback(
    async (forceRefresh = false) => {
      const seq = ++reqSeq.current;
      setLoading(true);
      setError(null);
      try {
        const res = await dashboardService.getCashierDashboard(forceRefresh);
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
    [t],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const columns: DataTableColumn<CashierTxRow>[] = [
    {
      key: 'invoice',
      header: t('cashier.invoiceHeader'),
      render: (r) => <strong className="font-mono">{r.invoiceNo}</strong>,
    },
    {
      key: 'date',
      header: t('cashier.dateHeader'),
      render: (r) => formatDisplayDate(r.saleDate, lang),
    },
    { key: 'customer', header: t('nav.customers'), render: (r) => r.customerName },
    { key: 'method', header: t('cashier.methodHeader'), render: (r) => r.paymentMethod },
    {
      key: 'status',
      header: t('cashier.statusHeader'),
      render: (r) => (
        <Badge variant={r.status === 'COMPLETED' ? 'success' : 'warning'}>{r.status}</Badge>
      ),
    },
    {
      key: 'total',
      header: t('pos.totalPayable'),
      align: 'end',
      render: (r) => formatPKR(r.totalAmount, lang),
    },
  ];

  if (loading && !data) {
    return <DashboardSkeleton />;
  }

  if (error && !data) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 p-8 text-center">
          <div className="text-sm font-semibold text-red-600">{t('errorTitle')}</div>
          <div className="text-xs text-muted-foreground">{error}</div>
          <Button variant="secondary" size="sm" onClick={() => void loadData(true)}>
            {t('retry')}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-5"
    >
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-sm">
          <CardHeader className="pb-1 pt-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {t('cashier.shiftSales')} ({user?.fullName})
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4">
            <div className="text-[22px] font-bold text-primary">
              {formatPKR(data?.todayPersonalSales ?? 0, lang)}
            </div>
            <div className="text-xs text-secondary">
              {data?.invoiceCount ?? 0} {t('cashier.invoicesCountLabel')}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-1 pt-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {t('cashier.cashInDrawer')}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4">
            <div className="text-[22px] font-bold text-primary">
              {formatPKR(data?.shift.expectedCash ?? 0, lang)}
            </div>
            <div className="text-xs text-muted-foreground">
              {t('cashier.openingBalance')}: {formatPKR(data?.shift.openingCash ?? 0, lang)}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-1 pt-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {t('cashier.digitalPayments')}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4">
            <div className="text-[22px] font-bold text-primary">
              {formatPKR(data?.shift.digitalSales ?? 0, lang)}
            </div>
            <div className="text-xs text-secondary">
              {data?.shift.status === 'OPEN'
                ? t('cashier.reconciled')
                : t('cashier.shiftClosedBadge')}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-1 pt-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {t('cashier.heldInvoicesLabel')}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between pb-4">
            <div className="text-[22px] font-bold text-amber-700">
              {data?.heldInvoicesCount ?? 0}
            </div>
            <div className="flex flex-col gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => navigate('/cashier/pos')}>
                <ShoppingCart className="h-3.5 w-3.5" />
                {t('nav.newSale')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirmShiftOpen(true)}>
                <Lock className="h-3.5 w-3.5" />
                {t('nav.shiftClosing')}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between border-b py-3">
          <CardTitle className="text-sm font-bold text-primary">
            {t('cashier.recentInvoices')}
          </CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadData(true)}
            disabled={loading}
            aria-label={t('retry')}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            columns={columns}
            rows={data?.recentTransactions ?? []}
            rowKey={(r) => r.id}
            loading={loading}
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmShiftOpen}
        onClose={() => setConfirmShiftOpen(false)}
        onConfirm={() => {
          setConfirmShiftOpen(false);
          navigate('/cashier/shift-close');
        }}
        title={t('cashier.closeShiftConfirmTitle')}
        description={t('cashier.closeShiftConfirmDesc')}
      />
    </motion.div>
  );
}
