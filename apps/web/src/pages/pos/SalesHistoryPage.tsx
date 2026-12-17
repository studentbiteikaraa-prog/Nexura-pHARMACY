import { useCallback, useEffect, useState } from 'react';
import type { SaleInvoiceDto } from '@pharmacy-erp/shared';
import { Ban, Printer } from 'lucide-react';
import { InvoicePrintModal } from '@/components/pos/InvoicePrintModal';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { posService } from '@/services/posService';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

export function SalesHistoryPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();
  const [sales, setSales] = useState<SaleInvoiceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [printInvoice, setPrintInvoice] = useState<SaleInvoiceDto | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SaleInvoiceDto | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const loadSales = useCallback(async () => {
    setLoading(true);
    try {
      const list = await posService.listSales('ALL');
      setSales(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSales();
  }, [loadSales]);

  const handleCancel = async () => {
    if (!cancelTarget) return;
    try {
      await posService.cancelSale(cancelTarget.id, cancelReason || 'Authorized cancellation');
      setCancelTarget(null);
      setCancelReason('');
      pushToast(t('common.previewToast'), 'success');
      await loadSales();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const columns: DataTableColumn<SaleInvoiceDto>[] = [
    { key: 'inv', header: 'Invoice #', render: (r) => <strong>{r.invoiceNo}</strong> },
    { key: 'date', header: 'Date', render: (r) => formatDisplayDate(r.saleDate, lang) },
    { key: 'cust', header: t('nav.customers'), render: (r) => r.customerName },
    {
      key: 'total',
      header: t('pos.totalPayable'),
      align: 'end',
      render: (r) => formatPKR(r.totalAmount, lang),
    },
    {
      key: 'paid',
      header: t('pos.paidAmount'),
      align: 'end',
      render: (r) => formatPKR(r.paidAmount, lang),
    },
    {
      key: 'status',
      header: t('inventory.colStatus'),
      render: (r) => (
        <Badge
          variant={
            r.status === 'COMPLETED'
              ? 'success'
              : r.status === 'CANCELLED' || r.status === 'VOIDED'
                ? 'danger'
                : 'warning'
          }
        >
          {r.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (r) => (
        <div className="flex justify-end gap-1">
          <Button variant="outline" size="sm" onClick={() => setPrintInvoice(r)}>
            <Printer className="h-3.5 w-3.5" />
          </Button>
          {r.status === 'COMPLETED' && (
            <Button variant="outline" size="sm" onClick={() => setCancelTarget(r)}>
              <Ban className="h-3.5 w-3.5 text-red-600" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <DataTable columns={columns} rows={sales} rowKey={(r) => r.id} loading={loading} />
      <InvoicePrintModal invoice={printInvoice} onClose={() => setPrintInvoice(null)} />

      <ModalDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`${t('pos.cancelSale')} — ${cancelTarget?.invoiceNo ?? ''}`}
      >
        <div className="space-y-3 text-xs">
          <label className="block font-semibold text-primary">{t('pos.cancelReason')}</label>
          <input
            required
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            className="w-full rounded border px-3 py-1.5"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setCancelTarget(null)}>
              {t('cancel')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void handleCancel()}>
              {t('confirm')}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
