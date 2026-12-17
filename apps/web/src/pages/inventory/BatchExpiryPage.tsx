import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  ExpiryDashboardDto,
  FefoAllocationResult,
  MedicineBatchDto,
  MedicineDto,
  StockMovementDto,
  StockReorderSuggestionDto,
} from '@pharmacy-erp/shared';
import { PERMISSIONS } from '@pharmacy-erp/shared';
import { Ban, CheckCircle, Download, Plus, SlidersHorizontal } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { ReportExportBar } from '@/components/shared/ReportExportBar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { inventoryService, type StockValuationSummary } from '@/services/inventoryService';
import { pharmacyService } from '@/services/pharmacyService';
import { formatNumber, formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

export function BatchExpiryPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'BATCHES' | 'MOVEMENTS' | 'FEFO' | 'EXPIRY' | 'REORDER'>(
    'BATCHES',
  );
  const [expiryFilter, setExpiryFilter] = useState('ALL');
  const [customAlertDays, setCustomAlertDays] = useState('90');
  const [expiryDashboard, setExpiryDashboard] = useState<ExpiryDashboardDto | null>(null);
  const [reorderSuggestions, setReorderSuggestions] = useState<StockReorderSuggestionDto[]>([]);
  const [batches, setBatches] = useState<MedicineBatchDto[]>([]);
  const [movements, setMovements] = useState<StockMovementDto[]>([]);
  const [medicines, setMedicines] = useState<MedicineDto[]>([]);
  const [valuation, setValuation] = useState<StockValuationSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Add stock modal
  const [addOpen, setAddOpen] = useState(false);
  const [medId, setMedId] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [mfgDate, setMfgDate] = useState('2026-01-01');
  const [expDate, setExpDate] = useState('2027-12-31');
  const [buyPrice, setBuyPrice] = useState('0');
  const [sellPrice, setSellPrice] = useState('0');
  const [qtyBase, setQtyBase] = useState('100');

  // Adjust modal
  const [adjustBatch, setAdjustBatch] = useState<MedicineBatchDto | null>(null);
  const [adjQty, setAdjQty] = useState('-10');
  const [adjKind, setAdjKind] = useState<'ADJUSTMENT' | 'DAMAGED' | 'EXPIRED'>('ADJUSTMENT');
  const [adjReason, setAdjReason] = useState('');

  // FEFO preview
  const [fefoMedId, setFefoMedId] = useState('');
  const [fefoQty, setFefoQty] = useState('10');
  const [fefoResult, setFefoResult] = useState<FefoAllocationResult | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [b, m, meds, val, expDash, reorders] = await Promise.all([
        inventoryService.listBatches({ expiryFilter }),
        inventoryService.listStockMovements(),
        inventoryService.listMedicines(),
        inventoryService.getValuation(),
        pharmacyService
          .getExpiryDashboard(Number(customAlertDays) > 0 ? Number(customAlertDays) : undefined)
          .catch(() => null),
        pharmacyService.getReorderSuggestions().catch(() => []),
      ]);
      setBatches(b);
      setMovements(m);
      setMedicines(meds);
      setValuation(val);
      setExpiryDashboard(expDash);
      setReorderSuggestions(reorders);
      if (!medId && meds[0]) setMedId(meds[0].id);
      if (!fefoMedId && meds[0]) setFefoMedId(meds[0].id);
    } finally {
      setLoading(false);
    }
  }, [customAlertDays, expiryFilter, medId, fefoMedId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleReceiveStock = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await inventoryService.receiveBatchStock({
        medicineId: medId,
        batchNumber: batchNo,
        mfgDate,
        expiryDate: expDate,
        purchasePrice: Number(buyPrice),
        salePrice: Number(sellPrice),
        wholesalePrice: 0,
        specialPrice: 0,
        quantityBase: Number(qtyBase),
        movementType: 'OPENING_STOCK',
      });
      setAddOpen(false);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleAdjustStock = async (e: FormEvent) => {
    e.preventDefault();
    if (!adjustBatch) return;
    try {
      await inventoryService.adjustBatchStock(adjustBatch.id, {
        quantityChange: Number(adjQty),
        adjustmentKind: adjKind,
        reason: adjReason,
        idempotencyKey: crypto.randomUUID(),
      });
      setAdjustBatch(null);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleRunFefo = async () => {
    if (!fefoMedId) return;
    try {
      const res = await inventoryService.allocateFefo(fefoMedId, Number(fefoQty));
      setFefoResult(res);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleExportBatches = () => {
    const headers = ['Batch', 'Medicine', 'Expiry', 'Cost', 'MRP', 'Available', 'Valuation'];
    const lines = batches.map((b) =>
      [
        b.batchNumber,
        `"${b.medicineName}"`,
        b.expiryDate,
        b.purchasePrice,
        b.salePrice,
        b.quantityAvailable,
        b.valuationCost,
      ].join(','),
    );
    const blob = new Blob([[headers.join(','), ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'batches-expiry-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const batchColumns: DataTableColumn<MedicineBatchDto>[] = [
    { key: 'batch', header: t('batches.batchNo'), render: (r) => <strong>{r.batchNumber}</strong> },
    { key: 'med', header: t('inventory.colMedicine'), render: (r) => r.medicineName },
    {
      key: 'exp',
      header: t('batches.expiryDate'),
      render: (r) => formatDisplayDate(r.expiryDate, lang),
    },
    {
      key: 'qty',
      header: t('batches.availableQty'),
      render: (r) =>
        `${formatNumber(r.quantityAvailable, lang)} / ${formatNumber(r.receivedQuantity, lang)}`,
    },
    {
      key: 'val',
      header: t('batches.valuationTotal'),
      align: 'end',
      render: (r) => formatPKR(r.valuationCost, lang),
    },
    {
      key: 'status',
      header: t('inventory.colStatus'),
      render: (r) => (
        <Badge
          variant={
            r.isBlocked || r.expiryStatus === 'EXPIRED'
              ? 'danger'
              : r.expiryStatus === 'OK'
                ? 'success'
                : 'warning'
          }
        >
          {r.isBlocked ? 'BLOCKED' : r.expiryStatus}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (r) => (
        <div className="flex justify-end gap-1">
          <Button variant="outline" size="sm" onClick={() => setAdjustBatch(r)}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void inventoryService.toggleBatchBlock(r.id, !r.isBlocked).then(loadAll)}
          >
            {r.isBlocked ? (
              <CheckCircle className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Ban className="h-3.5 w-3.5 text-red-600" />
            )}
          </Button>
        </div>
      ),
    },
  ];

  const movementColumns: DataTableColumn<StockMovementDto>[] = [
    { key: 'date', header: 'Date', render: (r) => formatDisplayDate(r.createdAt, lang) },
    {
      key: 'med',
      header: t('inventory.colMedicine'),
      render: (r) => `${r.medicineName} (${r.batchNumber})`,
    },
    {
      key: 'type',
      header: t('batches.movementType'),
      render: (r) => <Badge variant="info">{r.movementType}</Badge>,
    },
    { key: 'chg', header: t('batches.qtyChange'), render: (r) => r.quantityChange },
    { key: 'bal', header: t('batches.balanceAfter'), render: (r) => r.balanceAfter },
    { key: 'by', header: 'User', render: (r) => r.createdBy },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-sm">
          <CardHeader className="pb-1 pt-4">
            <CardTitle className="text-xs text-muted-foreground">
              {t('batches.valuationTotal')}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 text-lg font-bold text-primary">
            {formatPKR(valuation?.totalCostValuation ?? 0, lang)}
          </CardContent>
        </Card>
        <Card className="shadow-sm">
          <CardHeader className="pb-1 pt-4">
            <CardTitle className="text-xs text-muted-foreground">
              {t('batches.totalUnits')}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 text-lg font-bold text-primary">
            {formatNumber(valuation?.totalUnitsBase ?? 0, lang)}
          </CardContent>
        </Card>
        <Card className="shadow-sm">
          <CardHeader className="pb-1 pt-4">
            <CardTitle className="text-xs text-muted-foreground">
              {t('batches.near30Batches')}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 text-lg font-bold text-amber-600">
            {formatNumber(valuation?.nearExpiry30Count ?? 0, lang)}
          </CardContent>
        </Card>
        <Card className="shadow-sm">
          <CardHeader className="pb-1 pt-4">
            <CardTitle className="text-xs text-muted-foreground">
              {t('batches.expiredBatches')}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 text-lg font-bold text-red-600">
            {formatNumber(valuation?.expiredCount ?? 0, lang)}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button
            variant={tab === 'BATCHES' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('BATCHES')}
          >
            {t('batches.tabBatches')}
          </Button>
          <Button
            variant={tab === 'MOVEMENTS' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('MOVEMENTS')}
          >
            {t('batches.tabMovements')}
          </Button>
          <Button
            variant={tab === 'FEFO' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('FEFO')}
          >
            {t('batches.tabFefo')}
          </Button>
          <Button
            variant={tab === 'EXPIRY' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('EXPIRY')}
          >
            {t('pharmacy.expiryDashboard')}
          </Button>
          <Button
            variant={tab === 'REORDER' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('REORDER')}
          >
            {t('pharmacy.reorderTab')} ({reorderSuggestions.length})
          </Button>
        </div>

        <div className="flex gap-2">
          {tab === 'BATCHES' && (
            <select
              value={expiryFilter}
              onChange={(e) => setExpiryFilter(e.target.value)}
              className="rounded-md border border-input bg-card px-3 py-1.5 text-xs"
            >
              <option value="ALL">{t('batches.allExpiry')}</option>
              <option value="NEAR_30">{t('batches.near30')}</option>
              <option value="NEAR_90">{t('batches.near90')}</option>
              <option value="EXPIRED">{t('batches.expiredOnly')}</option>
              <option value="BLOCKED">{t('batches.blockedOnly')}</option>
            </select>
          )}
          <Button variant="outline" size="sm" onClick={handleExportBatches}>
            <Download className="h-3.5 w-3.5" />
            <span>{t('inventory.exportCsv')}</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>{t('batches.addStock')}</span>
          </Button>
        </div>
      </div>

      {tab === 'BATCHES' && (
        <DataTable columns={batchColumns} rows={batches} rowKey={(r) => r.id} loading={loading} />
      )}
      {tab === 'MOVEMENTS' && (
        <DataTable
          columns={movementColumns}
          rows={movements}
          rowKey={(r) => r.id}
          loading={loading}
        />
      )}
      {tab === 'FEFO' && (
        <Card className="shadow-sm">
          <CardContent className="space-y-4 p-5 text-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block font-semibold text-primary">
                  {t('inventory.colMedicine')}
                </label>
                <select
                  value={fefoMedId}
                  onChange={(e) => setFefoMedId(e.target.value)}
                  className="rounded border bg-card px-3 py-1.5"
                >
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.brandName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-primary">
                  {t('batches.requestedBaseQty')}
                </label>
                <input
                  type="number"
                  min={1}
                  value={fefoQty}
                  onChange={(e) => setFefoQty(e.target.value)}
                  className="w-36 rounded border px-3 py-1.5"
                />
              </div>
              <Button variant="secondary" size="sm" onClick={() => void handleRunFefo()}>
                {t('batches.fefoSuggest')}
              </Button>
            </div>
            {fefoResult && (
              <div className="rounded-md border bg-muted p-4 space-y-2">
                <div className="font-semibold text-primary">
                  Allocated: {fefoResult.allocatedQtyBase} / {fefoResult.requestedQtyBase}{' '}
                  (Shortfall: {fefoResult.shortfallQtyBase})
                </div>
                {fefoResult.slices.map((s) => (
                  <div key={s.batchId} className="flex justify-between border-b py-1">
                    <span>
                      {s.batchNumber} (Exp: {s.expiryDate})
                    </span>
                    <strong>{s.allocatedQtyBase} units</strong>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'EXPIRY' && expiryDashboard && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{t('pharmacy.customAlertDays')}:</span>
              {[30, 60, 90].map((d) => (
                <Button
                  key={d}
                  type="button"
                  size="sm"
                  variant={customAlertDays === String(d) ? 'default' : 'outline'}
                  onClick={() => setCustomAlertDays(String(d))}
                >
                  {d}d
                </Button>
              ))}
              <input
                type="number"
                min={1}
                max={1095}
                value={customAlertDays}
                onChange={(e) => setCustomAlertDays(e.target.value)}
                className="w-20 rounded border px-2 py-1"
              />
            </div>
            <ReportExportBar
              report="expiry-loss"
              requiredPermission={PERMISSIONS.PURCHASE_COST_VIEW}
              params={{ days: Number(customAlertDays) || 90 }}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Card>
              <CardContent className="p-3.5 text-xs">
                <div className="text-muted-foreground">Expired Cost Value</div>
                <div className="text-lg font-bold text-red-600">
                  {formatPKR(expiryDashboard.summary.expiredStockCostValue, lang)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5 text-xs">
                <div className="text-muted-foreground">
                  Expiring (&lt;= {expiryDashboard.alertPeriodDays}d)
                </div>
                <div className="text-lg font-bold text-amber-600">
                  {expiryDashboard.summary.expiringSoonCount} batches
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5 text-xs">
                <div className="text-muted-foreground">{t('pharmacy.returnEligible')}</div>
                <div className="text-lg font-bold text-secondary">
                  {expiryDashboard.summary.returnEligibleCount} batches
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5 text-xs">
                <div className="text-muted-foreground">Written-Off Loss</div>
                <div className="text-lg font-bold text-primary">
                  {formatPKR(expiryDashboard.summary.writtenOffLossValue, lang)}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="border-b py-3">
              <CardTitle className="text-sm font-bold text-primary">
                {t('pharmacy.expiryLossReport')}
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-start text-xs">
                <thead className="border-b bg-muted text-muted-foreground">
                  <tr>
                    <th className="p-2.5 text-start">Medicine / Batch</th>
                    <th className="p-2.5 text-start">Supplier</th>
                    <th className="p-2.5 text-start">Expiry</th>
                    <th className="p-2.5 text-start">Return Eligibility</th>
                    <th className="p-2.5 text-end">Qty</th>
                    <th className="p-2.5 text-end">Cost Loss (PKR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {expiryDashboard.batches.map((b) => (
                    <tr key={b.id}>
                      <td className="p-2.5 font-medium text-primary">
                        {b.brandName} ({b.batchNumber})
                      </td>
                      <td className="p-2.5 text-muted-foreground">{b.supplierName ?? '-'}</td>
                      <td className="p-2.5">
                        {formatDisplayDate(b.expiryDate, lang)} ({b.daysToExpiry}d)
                      </td>
                      <td className="p-2.5">
                        <Badge variant={b.returnEligible ? 'success' : 'info'}>
                          {b.returnEligible ? t('pharmacy.returnEligible') : 'N/A'}
                        </Badge>
                      </td>
                      <td className="p-2.5 text-end">{b.quantityAvailable}</td>
                      <td className="p-2.5 text-end font-semibold">
                        {formatPKR(b.costValue, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'REORDER' && (
        <div className="space-y-4">
          <div className="flex justify-end rounded-lg border bg-white p-3">
            <ReportExportBar
              report="reorder-suggestions"
              requiredPermission={PERMISSIONS.PURCHASE_CREATE}
            />
          </div>
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-start text-xs">
                <thead className="border-b bg-muted text-muted-foreground">
                  <tr>
                    <th className="p-2.5 text-start">Medicine</th>
                    <th className="p-2.5 text-start">{t('pharmacy.preferredSupplier')}</th>
                    <th className="p-2.5 text-end">Available</th>
                    <th className="p-2.5 text-end">Min Level</th>
                    <th className="p-2.5 text-end">Pending PO</th>
                    <th className="p-2.5 text-end">Suggested Order</th>
                    <th className="p-2.5 text-end">Est. Cost (PKR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {reorderSuggestions.map((r) => (
                    <tr key={r.medicineId}>
                      <td className="p-2.5 font-medium text-primary">
                        {r.brandName} ({r.sku})
                      </td>
                      <td className="p-2.5 text-muted-foreground">
                        {r.preferredSupplierName ?? '-'}
                      </td>
                      <td className="p-2.5 text-end font-semibold text-amber-700">
                        {r.availableStockBase}
                      </td>
                      <td className="p-2.5 text-end">{r.reorderLevel}</td>
                      <td className="p-2.5 text-end">{r.pendingOrderQty}</td>
                      <td className="p-2.5 text-end font-bold text-primary">
                        {r.suggestedOrderQty}
                      </td>
                      <td className="p-2.5 text-end">{formatPKR(r.estimatedOrderCost, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Receive / Opening Stock Modal */}
      <ModalDialog open={addOpen} onClose={() => setAddOpen(false)} title={t('batches.addStock')}>
        <form onSubmit={(e) => void handleReceiveStock(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-primary">
              {t('inventory.colMedicine')}
            </label>
            <select
              value={medId}
              onChange={(e) => setMedId(e.target.value)}
              className="w-full rounded border bg-card px-2.5 py-1.5"
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.brandName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('batches.batchNo')}
              </label>
              <input
                required
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('batches.receivedQty')}
              </label>
              <input
                required
                type="number"
                min={1}
                value={qtyBase}
                onChange={(e) => setQtyBase(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('batches.mfgDate')}
              </label>
              <input
                required
                type="date"
                value={mfgDate}
                onChange={(e) => setMfgDate(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('batches.expiryDate')}
              </label>
              <input
                required
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.purchasePrice')}
              </label>
              <input
                required
                type="number"
                step="0.01"
                value={buyPrice}
                onChange={(e) => setBuyPrice(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.retailPrice')}
              </label>
              <input
                required
                type="number"
                step="0.01"
                value={sellPrice}
                onChange={(e) => setSellPrice(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAddOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('inventory.saveChanges')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Adjust / Damaged / Expired Modal */}
      <ModalDialog
        open={Boolean(adjustBatch)}
        onClose={() => setAdjustBatch(null)}
        title={t('batches.adjustStock')}
      >
        <form onSubmit={(e) => void handleAdjustStock(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('batches.movementType')}
              </label>
              <select
                value={adjKind}
                onChange={(e) => setAdjKind(e.target.value as 'ADJUSTMENT' | 'DAMAGED' | 'EXPIRED')}
                className="w-full rounded border bg-card px-2.5 py-1.5"
              >
                <option value="ADJUSTMENT">Manual Adjustment</option>
                <option value="DAMAGED">Damaged Quarantine</option>
                <option value="EXPIRED">Expired Write-off</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('batches.qtyChange')}
              </label>
              <input
                required
                type="number"
                value={adjQty}
                onChange={(e) => setAdjQty(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-primary">{t('batches.reason')}</label>
            <input
              required
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAdjustBatch(null)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('inventory.saveChanges')}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
