import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SaleInvoiceDto } from '@pharmacy-erp/shared';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { posService } from '@/services/posService';
import { formatPKR } from '@/utils/currency';

export function SalesReturnsPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();
  const [sales, setSales] = useState<SaleInvoiceDto[]>([]);
  const [selectedSaleId, setSelectedSaleId] = useState('');
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>({});
  const [restockMap, setRestockMap] = useState<Record<string, boolean>>({});
  const [refundMethod, setRefundMethod] = useState<'CASH' | 'CREDIT'>('CASH');
  const [reason, setReason] = useState('');

  const loadInvoices = useCallback(async () => {
    const rows = await posService.listSales('ALL');
    const eligible = rows.filter(
      (s) => s.status === 'COMPLETED' || s.status === 'PARTIALLY_RETURNED',
    );
    setSales(eligible);
    if (!selectedSaleId && eligible[0]) setSelectedSaleId(eligible[0].id);
  }, [selectedSaleId]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  const selectedSale = sales.find((s) => s.id === selectedSaleId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSale) return;

    const itemsToReturn = selectedSale.items
      .filter((item) => (returnQtyMap[item.id] ?? 0) > 0 && item.batches[0])
      .map((item) => ({
        saleItemId: item.id,
        batchId: item.batches[0]!.batchId,
        quantityBase: returnQtyMap[item.id]!,
        restocked: restockMap[item.id] ?? true,
      }));

    if (itemsToReturn.length === 0) return;

    try {
      await posService.processReturn({
        saleId: selectedSale.id,
        refundMethod,
        reason,
        idempotencyKey: crypto.randomUUID(),
        items: itemsToReturn,
      });
      pushToast(t('common.previewToast'), 'success');
      setReturnQtyMap({});
      setReason('');
      await loadInvoices();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  return (
    <Card className="shadow-sm">
      <CardHeader className="border-b py-3">
        <CardTitle className="flex items-center gap-2 text-sm font-bold text-primary">
          <RotateCcw className="h-4 w-4 text-secondary" />
          <span>{t('nav.salesReturns')}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-primary">Original Invoice</label>
            <select
              value={selectedSaleId}
              onChange={(e) => setSelectedSaleId(e.target.value)}
              className="w-full max-w-md rounded border bg-card px-3 py-1.5"
            >
              {sales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.invoiceNo} · {s.customerName} ({formatPKR(s.totalAmount, lang)})
                </option>
              ))}
            </select>
          </div>

          {selectedSale && (
            <div className="divide-y rounded border">
              {selectedSale.items.map((item) => {
                const maxReturnable = item.quantityBase - item.returnedQtyBase;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3"
                  >
                    <div>
                      <div className="font-semibold text-primary">{item.medicineName}</div>
                      <div className="text-muted-foreground">
                        Sold: {item.quantityBase} · Returnable: {maxReturnable}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={restockMap[item.id] ?? true}
                          onChange={(e) =>
                            setRestockMap((p) => ({ ...p, [item.id]: e.target.checked }))
                          }
                        />
                        <span>{t('pos.restockItem')}</span>
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={maxReturnable}
                        placeholder={t('pos.returnQty')}
                        value={returnQtyMap[item.id] ?? 0}
                        onChange={(e) =>
                          setReturnQtyMap((p) => ({ ...p, [item.id]: Number(e.target.value || 0) }))
                        }
                        className="w-24 rounded border px-2 py-1 text-end"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('pos.refundMethod')}
              </label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as 'CASH' | 'CREDIT')}
                className="w-full rounded border bg-card px-3 py-1.5"
              >
                <option value="CASH">Cash Refund</option>
                <option value="CREDIT">Customer Ledger Credit</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('pos.returnReason')}
              </label>
              <input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded border px-3 py-1.5"
              />
            </div>
          </div>

          <Button type="submit" variant="secondary" size="sm" disabled={!selectedSale}>
            {t('pos.processReturn')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
