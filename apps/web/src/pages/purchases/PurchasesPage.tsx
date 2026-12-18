import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  MedicineDto,
  MedicineUnitDto,
  PurchaseInvoiceDto,
  PurchaseReturnDto,
  SupplierDto,
} from '@pharmacy-erp/shared';
import { Camera, CheckCircle2, PackageCheck, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { BarcodeQrScannerModal } from '@/components/pos/BarcodeQrScannerModal';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { inventoryService } from '@/services/inventoryService';
import { purchaseService } from '@/services/purchaseService';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

interface DraftLine {
  medicineId: string;
  unitId: string;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  quantityOrdered: string;
  bonusQtyBase: string;
  unitCostBase: string;
  salePriceBase: string;
}

export function PurchasesPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'invoices' | 'returns'>('invoices');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [purchases, setPurchases] = useState<PurchaseInvoiceDto[]>([]);
  const [returns, setReturns] = useState<PurchaseReturnDto[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [medicines, setMedicines] = useState<MedicineDto[]>([]);
  const [units, setUnits] = useState<MedicineUnitDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [discount, setDiscount] = useState('0');
  const [tax, setTax] = useState('0');
  const [freightCharges, setFreightCharges] = useState('0');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [receiveImmediately, setReceiveImmediately] = useState(false);
  const [initialPayAmount, setInitialPayAmount] = useState('');
  const [initialPayMethod, setInitialPayMethod] = useState<
    'CASH' | 'BANK_TRANSFER' | 'CARD' | 'MOBILE_WALLET'
  >('CASH');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [grnBoxBreakdowns, setGrnBoxBreakdowns] = useState<
    Record<string, { boxes: string; perBox: string; openQty: string }>
  >({});

  const handlePurchaseScan = (code: string) => {
    const q = code.trim().toLowerCase();
    const med = medicines.find(
      (m) =>
        m.sku.toLowerCase() === q ||
        (m.barcode ?? '').toLowerCase() === q ||
        (m.qrIdentifier ?? '').toLowerCase() === q,
    );
    if (!med) {
      pushToast(`No medicine found for code: ${code.trim()}`, 'warning');
      return;
    }
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.medicineId === med.id);
      if (idx >= 0) {
        return prev.map((l, i) =>
          i === idx ? { ...l, quantityOrdered: String(Number(l.quantityOrdered || 0) + 1) } : l,
        );
      }
      return [
        ...prev,
        {
          medicineId: med.id,
          unitId: med.baseUnitId,
          batchNumber: `B-${med.sku.slice(-3)}-${new Date().getFullYear().toString().slice(-2)}`,
          mfgDate: '2026-01-01',
          expiryDate: '2027-12-31',
          quantityOrdered: '1',
          bonusQtyBase: '0',
          unitCostBase: String(med.defaultPurchasePrice),
          salePriceBase: String(med.defaultRetailPrice),
        },
      ];
    });
    pushToast(`Added ${med.brandName} to Purchase`, 'success');
  };

  const [receiveTarget, setReceiveTarget] = useState<PurchaseInvoiceDto | null>(null);
  const [receiveQtys, setReceiveQtys] = useState<Record<string, string>>({});

  const [returnTarget, setReturnTarget] = useState<PurchaseInvoiceDto | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<'CREDIT' | 'CASH' | 'BANK_TRANSFER'>('CREDIT');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [purList, retList, supList, medList, unitList] = await Promise.all([
        purchaseService.listPurchases({ status: statusFilter }),
        purchaseService.listPurchaseReturns(),
        purchaseService.listSuppliers(),
        inventoryService.listMedicines(),
        inventoryService.listUnits(),
      ]);
      setPurchases(purList);
      setReturns(retList);
      setSuppliers(supList);
      setMedicines(medList);
      setUnits(unitList);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast, statusFilter, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const makeBlankLine = useCallback((): DraftLine => {
    const firstMed = medicines[0];
    return {
      medicineId: firstMed?.id ?? '',
      unitId: firstMed?.baseUnitId ?? units[0]?.id ?? '',
      batchNumber: '',
      mfgDate: new Date().toISOString().slice(0, 10),
      expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
      quantityOrdered: '10',
      bonusQtyBase: '0',
      unitCostBase: firstMed ? String(firstMed.defaultPurchasePrice) : '0',
      salePriceBase: firstMed ? String(firstMed.defaultRetailPrice) : '0',
    };
  }, [medicines, units]);

  const openCreateModal = () => {
    setSupplierId(suppliers[0]?.id ?? '');
    setSupplierInvoiceNo('');
    setDueDate('');
    setDiscount('0');
    setTax('0');
    setFreightCharges('0');
    setAdditionalCharges('0');
    setReceiveImmediately(false);
    setInitialPayAmount('');
    setLines([makeBlankLine()]);
    setCreateOpen(true);
  };

  const estimatedTotal = useMemo(() => {
    const linesSum = lines.reduce(
      (s, l) => s + Number(l.quantityOrdered || 0) * Number(l.unitCostBase || 0),
      0,
    );
    return (
      linesSum -
      Number(discount || 0) +
      Number(tax || 0) +
      Number(freightCharges || 0) +
      Number(additionalCharges || 0)
    );
  }, [additionalCharges, discount, freightCharges, lines, tax]);

  const handleCreatePurchase = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await purchaseService.createPurchase({
        supplierId,
        supplierInvoiceNo: supplierInvoiceNo || null,
        dueDate: dueDate || null,
        discount: Number(discount || 0),
        tax: Number(tax || 0),
        freightCharges: Number(freightCharges || 0),
        additionalCharges: Number(additionalCharges || 0),
        receiveImmediately,
        ...(receiveImmediately && Number(initialPayAmount) > 0
          ? {
              initialPayment: {
                paymentMethod: initialPayMethod,
                amount: Number(initialPayAmount),
              },
            }
          : {}),
        items: lines.map((l) => ({
          medicineId: l.medicineId,
          unitId: l.unitId,
          batchNumber: l.batchNumber,
          mfgDate: l.mfgDate,
          expiryDate: l.expiryDate,
          quantityOrdered: Number(l.quantityOrdered),
          bonusQtyBase: Number(l.bonusQtyBase || 0),
          unitCostBase: Number(l.unitCostBase),
          salePriceBase: Number(l.salePriceBase),
        })),
        idempotencyKey: crypto.randomUUID(),
      });
      setCreateOpen(false);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleVerify = async (id: string) => {
    try {
      await purchaseService.verifyPurchase(id);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const openReceiveModal = (p: PurchaseInvoiceDto) => {
    const initial: Record<string, string> = {};
    for (const item of p.items) {
      const rem = Math.max(0, item.quantityBase - item.quantityReceivedBase);
      if (rem > 0) initial[item.id] = String(rem);
    }
    setReceiveQtys(initial);
    setReceiveTarget(p);
  };

  const handleReceiveGoods = async (e: FormEvent) => {
    e.preventDefault();
    if (!receiveTarget) return;
    const itemsPayload = Object.entries(receiveQtys)
      .map(([purchaseItemId, qty]) => ({ purchaseItemId, quantityReceiveBase: Number(qty) }))
      .filter((x) => x.quantityReceiveBase > 0);

    if (itemsPayload.length === 0) return;

    try {
      await purchaseService.receiveGoods(receiveTarget.id, {
        idempotencyKey: crypto.randomUUID(),
        items: itemsPayload,
      });
      setReceiveTarget(null);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const openReturnModal = (p: PurchaseInvoiceDto) => {
    const initial: Record<string, string> = {};
    for (const item of p.items) {
      if (item.quantityReceivedBase > 0) initial[item.id] = '0';
    }
    setReturnQtys(initial);
    setReturnReason('');
    setRefundMethod('CREDIT');
    setReturnTarget(p);
  };

  const handleProcessReturn = async (e: FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    const itemsPayload = Object.entries(returnQtys)
      .map(([purchaseItemId, qty]) => ({ purchaseItemId, quantityBase: Number(qty) }))
      .filter((x) => x.quantityBase > 0);

    if (itemsPayload.length === 0) return;

    try {
      await purchaseService.processPurchaseReturn({
        purchaseId: returnTarget.id,
        refundMethod,
        reason: returnReason,
        idempotencyKey: crypto.randomUUID(),
        items: itemsPayload,
      });
      setReturnTarget(null);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const statusVariant = (status: string) => {
    if (status === 'RECEIVED') return 'success' as const;
    if (status === 'PARTIALLY_RECEIVED') return 'warning' as const;
    return 'info' as const;
  };

  const purchaseColumns: DataTableColumn<PurchaseInvoiceDto>[] = [
    {
      key: 'inv',
      header: t('purchases.supplierInvoiceNo'),
      render: (r) => (
        <div>
          <div className="font-mono font-semibold text-foreground">{r.invoiceNo}</div>
          <div className="text-[11px] text-muted-foreground">{r.supplierInvoiceNo ?? '-'}</div>
        </div>
      ),
    },
    { key: 'sup', header: t('purchases.supplier'), render: (r) => r.supplierName },
    {
      key: 'date',
      header: t('parties.entryDate'),
      render: (r) => (
        <div>
          <div>{formatDisplayDate(r.purchaseDate, lang)}</div>
          {r.dueDate && (
            <div className="text-[11px] text-muted-foreground">
              {t('purchases.dueDate')}: {formatDisplayDate(r.dueDate, lang)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'tot',
      header: t('purchases.invoiceTotal'),
      align: 'end',
      render: (r) => formatPKR(r.totalAmount, lang),
    },
    {
      key: 'rem',
      header: t('purchases.remainingPayable'),
      align: 'end',
      render: (r) => (
        <span className={r.remainingPayable > 0 ? 'font-bold text-amber-700' : ''}>
          {formatPKR(r.remainingPayable, lang)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('purchases.status'),
      render: (r) => <Badge variant={statusVariant(r.status)}>{r.status}</Badge>,
    },
    {
      key: 'act',
      header: '',
      align: 'end',
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          {!r.verifiedAt && r.status !== 'CANCELLED' && (
            <Button variant="outline" size="sm" onClick={() => void handleVerify(r.id)}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{t('purchases.verifyInvoice')}</span>
            </Button>
          )}
          {(r.status === 'ORDERED' || r.status === 'PARTIALLY_RECEIVED') && (
            <Button variant="secondary" size="sm" onClick={() => openReceiveModal(r)}>
              <PackageCheck className="h-3.5 w-3.5" />
              <span>{t('purchases.receiveGoods')}</span>
            </Button>
          )}
          {(r.status === 'RECEIVED' || r.status === 'PARTIALLY_RECEIVED') && (
            <Button variant="outline" size="sm" onClick={() => openReturnModal(r)}>
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('purchases.processReturn')}</span>
            </Button>
          )}
        </div>
      ),
    },
  ];

  const returnColumns: DataTableColumn<PurchaseReturnDto>[] = [
    { key: 'retNo', header: t('purchases.returnNo'), render: (r) => r.returnNo },
    { key: 'invNo', header: t('purchases.supplierInvoiceNo'), render: (r) => r.invoiceNo },
    {
      key: 'method',
      header: t('purchases.refundMethod'),
      render: (r) => <Badge variant="info">{r.refundMethod}</Badge>,
    },
    { key: 'reason', header: t('purchases.returnReason'), render: (r) => r.reason },
    {
      key: 'amt',
      header: t('parties.amount'),
      align: 'end',
      render: (r) => formatPKR(r.totalDebit, lang),
    },
    {
      key: 'date',
      header: t('parties.entryDate'),
      render: (r) => formatDisplayDate(r.createdAt, lang),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white p-3">
        <div className="flex items-center gap-2">
          <Button
            variant={tab === 'invoices' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('invoices')}
          >
            {t('purchases.tabInvoices')}
          </Button>
          <Button
            variant={tab === 'returns' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('returns')}
          >
            {t('purchases.tabReturns')}
          </Button>
          {tab === 'invoices' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">{t('purchases.allStatuses')}</option>
              <option value="ORDERED">ORDERED</option>
              <option value="PARTIALLY_RECEIVED">PARTIALLY_RECEIVED</option>
              <option value="RECEIVED">RECEIVED</option>
            </select>
          )}
        </div>
        <Button variant="secondary" size="sm" onClick={openCreateModal}>
          <Plus className="h-3.5 w-3.5" />
          <span>{t('purchases.newPurchase')}</span>
        </Button>
      </div>

      {tab === 'invoices' ? (
        <DataTable
          columns={purchaseColumns}
          rows={purchases}
          rowKey={(r) => r.id}
          loading={loading}
        />
      ) : (
        <DataTable columns={returnColumns} rows={returns} rowKey={(r) => r.id} loading={loading} />
      )}

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('purchases.newPurchase')}
        maxWidthClass="max-w-5xl"
      >
        <form onSubmit={(e) => void handleCreatePurchase(e)} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">{t('purchases.supplier')}</span>
              <select
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">
                {t('purchases.supplierInvoiceNo')}
              </span>
              <input
                value={supplierInvoiceNo}
                onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">{t('purchases.dueDate')}</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
          </div>

          <div className="space-y-2 rounded border border-border p-3">
            <div className="flex items-center justify-between">
              <strong className="text-foreground">{t('purchases.medicine')}</strong>
              <div className="flex gap-1.5">
                <Button type="button" variant="outline" size="sm" onClick={() => setScannerOpen(true)}>
                  <Camera className="h-3.5 w-3.5" />
                  <span>Scan QR</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setLines((prev) => [...prev, makeBlankLine()])}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('purchases.addLineItem')}</span>
                </Button>
              </div>
            </div>
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {lines.map((line, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-2 items-end gap-2 rounded bg-muted/25 p-2 sm:grid-cols-9"
                >
                  <label className="col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">
                      {t('purchases.medicine')}
                    </span>
                    <select
                      value={line.medicineId}
                      onChange={(e) => {
                        const med = medicines.find((m) => m.id === e.target.value);
                        setLines((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  medicineId: e.target.value,
                                  unitId: med?.baseUnitId ?? item.unitId,
                                  unitCostBase: med
                                    ? String(med.defaultPurchasePrice)
                                    : item.unitCostBase,
                                  salePriceBase: med
                                    ? String(med.defaultRetailPrice)
                                    : item.salePriceBase,
                                }
                              : item,
                          ),
                        );
                      }}
                      className="w-full rounded border border-border px-2 py-1"
                    >
                      {medicines.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.brandName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">{t('purchases.unit')}</span>
                    <select
                      value={line.unitId}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, unitId: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-full rounded border border-border px-2 py-1"
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.code}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">
                      {t('purchases.batchNumber')}
                    </span>
                    <input
                      required
                      value={line.batchNumber}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, batchNumber: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-full rounded border border-border px-2 py-1"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">
                      {t('purchases.mfgDate')}
                    </span>
                    <input
                      required
                      type="date"
                      value={line.mfgDate}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, mfgDate: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-full rounded border border-border px-2 py-1"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">
                      {t('purchases.expiryDate')}
                    </span>
                    <input
                      required
                      type="date"
                      value={line.expiryDate}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, expiryDate: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-full rounded border border-border px-2 py-1"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">
                      {t('purchases.quantityOrdered')}
                    </span>
                    <input
                      required
                      type="number"
                      min={1}
                      value={line.quantityOrdered}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, quantityOrdered: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-full rounded border border-border px-2 py-1"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">
                      {t('purchases.unitCostBase')}
                    </span>
                    <input
                      required
                      type="number"
                      step="0.01"
                      min={0}
                      value={line.unitCostBase}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, unitCostBase: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-full rounded border border-border px-2 py-1"
                    />
                  </label>
                  <div className="flex items-center gap-1">
                    <label className="flex-1 space-y-1">
                      <span className="text-[11px] text-muted-foreground">
                        {t('purchases.salePriceBase')}
                      </span>
                      <input
                        required
                        type="number"
                        step="0.01"
                        min={0}
                        value={line.salePriceBase}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, salePriceBase: e.target.value } : item,
                            ),
                          )
                        }
                        className="w-full rounded border border-border px-2 py-1"
                      />
                    </label>
                    {lines.length > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('purchases.discount')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full rounded border border-border px-2 py-1"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('purchases.tax')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={tax}
                onChange={(e) => setTax(e.target.value)}
                className="w-full rounded border border-border px-2 py-1"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('purchases.freightCharges')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={freightCharges}
                onChange={(e) => setFreightCharges(e.target.value)}
                className="w-full rounded border border-border px-2 py-1"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('purchases.additionalCharges')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={additionalCharges}
                onChange={(e) => setAdditionalCharges(e.target.value)}
                className="w-full rounded border border-border px-2 py-1"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border bg-muted/20 p-3">
            <div className="space-y-2">
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={receiveImmediately}
                  onChange={(e) => setReceiveImmediately(e.target.checked)}
                />
                <span>{t('purchases.receiveImmediately')}</span>
              </label>
              {receiveImmediately && (
                <div className="flex items-center gap-2">
                  <select
                    value={initialPayMethod}
                    onChange={(e) =>
                      setInitialPayMethod(
                        e.target.value as 'CASH' | 'BANK_TRANSFER' | 'CARD' | 'MOBILE_WALLET',
                      )
                    }
                    className="rounded border border-border px-2 py-1"
                  >
                    <option value="CASH">CASH</option>
                    <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                    <option value="CARD">CARD</option>
                    <option value="MOBILE_WALLET">MOBILE_WALLET</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder={t('purchases.initialPayment')}
                    value={initialPayAmount}
                    onChange={(e) => setInitialPayAmount(e.target.value)}
                    className="w-44 rounded border border-border px-2 py-1"
                  />
                </div>
              )}
            </div>
            <div className="text-end">
              <div className="text-[11px] text-muted-foreground">{t('purchases.invoiceTotal')}</div>
              <div className="text-base font-bold text-primary">
                {formatPKR(estimatedTotal, lang)}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(receiveTarget)}
        onClose={() => setReceiveTarget(null)}
        title={t('purchases.receiveTitle')}
        maxWidthClass="max-w-3xl"
      >
        {receiveTarget && (
          <form onSubmit={(e) => void handleReceiveGoods(e)} className="space-y-3 text-xs">
            <table className="w-full">
              <thead className="bg-muted/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="p-2 text-start">{t('purchases.medicine')}</th>
                  <th className="p-2 text-start">{t('purchases.batchNumber')}</th>
                  <th className="p-2 text-end">{t('purchases.orderedBase')}</th>
                  <th className="p-2 text-end">{t('purchases.receivedBase')}</th>
                  <th className="p-2 text-end">{t('purchases.receiveNowBase')}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {receiveTarget.items.map((item) => {
                  const remaining = item.quantityBase - item.quantityReceivedBase;
                  const bd = grnBoxBreakdowns[item.id] ?? { boxes: '0', perBox: '10', openQty: '0' };
                  const updateBreakdown = (patch: Partial<typeof bd>) => {
                    const next = { ...bd, ...patch };
                    setGrnBoxBreakdowns((prev) => ({ ...prev, [item.id]: next }));
                    const total = Math.min(
                      remaining,
                      Math.max(
                        0,
                        Number(next.boxes || 0) * Number(next.perBox || 0) +
                          Number(next.openQty || 0),
                      ),
                    );
                    setReceiveQtys((prev) => ({ ...prev, [item.id]: String(total) }));
                  };
                  return (
                    <tr key={item.id}>
                      <td className="p-2 font-medium">{item.medicineName}</td>
                      <td className="p-2 font-mono">{item.batchNumber}</td>
                      <td className="p-2 text-end">{item.quantityBase}</td>
                      <td className="p-2 text-end">{item.quantityReceivedBase}</td>
                      <td className="p-2 text-end">
                        <div className="flex flex-col items-end gap-1">
                          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                            <input
                              type="number"
                              min={0}
                              placeholder="Boxes"
                              disabled={remaining <= 0}
                              value={bd.boxes}
                              onChange={(e) => updateBreakdown({ boxes: e.target.value })}
                              className="w-12 rounded border px-1 py-0.5 text-end"
                              title="Boxes"
                            />
                            <span>×</span>
                            <input
                              type="number"
                              min={1}
                              placeholder="Per Box"
                              disabled={remaining <= 0}
                              value={bd.perBox}
                              onChange={(e) => updateBreakdown({ perBox: e.target.value })}
                              className="w-12 rounded border px-1 py-0.5 text-end"
                              title="Units per Box"
                            />
                            <span>+</span>
                            <input
                              type="number"
                              min={0}
                              placeholder="Open"
                              disabled={remaining <= 0}
                              value={bd.openQty}
                              onChange={(e) => updateBreakdown({ openQty: e.target.value })}
                              className="w-12 rounded border px-1 py-0.5 text-end"
                              title="Open Strips / Pieces"
                            />
                          </div>
                          <input
                            type="number"
                            min={0}
                            max={remaining}
                            disabled={remaining <= 0}
                            value={receiveQtys[item.id] ?? '0'}
                            onChange={(e) =>
                              setReceiveQtys((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="w-24 rounded border border-border px-2 py-1 text-end font-semibold"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReceiveTarget(null)}
              >
                {t('cancel')}
              </Button>
              <Button type="submit" variant="secondary" size="sm">
                {t('confirm')}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>

      <ModalDialog
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={t('purchases.processReturn')}
        maxWidthClass="max-w-3xl"
      >
        {returnTarget && (
          <form onSubmit={(e) => void handleProcessReturn(e)} className="space-y-3 text-xs">
            <table className="w-full">
              <thead className="bg-muted/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="p-2 text-start">{t('purchases.medicine')}</th>
                  <th className="p-2 text-start">{t('purchases.batchNumber')}</th>
                  <th className="p-2 text-end">{t('purchases.eligibleReturnBase')}</th>
                  <th className="p-2 text-end">{t('purchases.returnQtyBase')}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {returnTarget.items
                  .filter((i) => i.quantityReceivedBase > 0)
                  .map((item) => (
                    <tr key={item.id}>
                      <td className="p-2 font-medium">{item.medicineName}</td>
                      <td className="p-2 font-mono">{item.batchNumber}</td>
                      <td className="p-2 text-end">{item.quantityReceivedBase}</td>
                      <td className="p-2 text-end">
                        <input
                          type="number"
                          min={0}
                          max={item.quantityReceivedBase}
                          value={returnQtys[item.id] ?? '0'}
                          onChange={(e) =>
                            setReturnQtys((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="w-24 rounded border border-border px-2 py-1 text-end"
                        />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-muted-foreground">{t('purchases.refundMethod')}</span>
                <select
                  value={refundMethod}
                  onChange={(e) =>
                    setRefundMethod(e.target.value as 'CREDIT' | 'CASH' | 'BANK_TRANSFER')
                  }
                  className="w-full rounded border border-border px-2.5 py-1.5"
                >
                  <option value="CREDIT">CREDIT</option>
                  <option value="CASH">CASH</option>
                  <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-muted-foreground">{t('purchases.returnReason')}</span>
                <input
                  required
                  minLength={3}
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  className="w-full rounded border border-border px-2.5 py-1.5"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReturnTarget(null)}
              >
                {t('cancel')}
              </Button>
              <Button type="submit" variant="secondary" size="sm">
                {t('confirm')}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>

      <BarcodeQrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handlePurchaseScan}
      />
    </div>
  );
}
