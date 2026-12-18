import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import type {
  CustomerDto,
  MedicineSafetyWarningDto,
  PosCatalogItemDto,
  PrescriptionDto,
  SaleInvoiceDto,
} from '@pharmacy-erp/shared';
import {
  Camera,
  Clock,
  History,
  Minus,
  PauseCircle,
  Plus,
  Printer,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { BarcodeQrScannerModal } from '@/components/pos/BarcodeQrScannerModal';
import { InvoicePrintModal } from '@/components/pos/InvoicePrintModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog, ModalDialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { useLocale } from '@/contexts/LocaleContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { posService } from '@/services/posService';
import { pharmacyService } from '@/services/pharmacyService';
import { formatNumber, formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

interface CartLine {
  medicine: PosCatalogItemDto;
  unitId: string;
  unitCode: string;
  factorToBase: number;
  qty: number;
  lineDiscount: number;
  manualBatchId?: string;
}

interface PaymentLineDraft {
  paymentMethod: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET' | 'CREDIT';
  amount: string;
  referenceNo: string;
}

export function PosWorkspacePage() {
  const { t, lang } = useLocale();
  const { playSound } = usePreferences();
  const { pushToast } = useToast();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [catalog, setCatalog] = useState<PosCatalogItemDto[]>([]);
  const [customers, setCustomers] = useState<CustomerDto[]>([]);
  const [heldInvoices, setHeldInvoices] = useState<SaleInvoiceDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [customerId, setCustomerId] = useState<string>('');
  const [invoiceDiscount, setInvoiceDiscount] = useState<string>('0');
  const [taxRatePercent, setTaxRatePercent] = useState<string>('0');
  const [payments, setPayments] = useState<PaymentLineDraft[]>([
    { paymentMethod: 'CASH', amount: '0', referenceNo: '' },
  ]);
  const [heldSaleId, setHeldSaleId] = useState<string | undefined>(undefined);
  const [prescriptionId, setPrescriptionId] = useState<string>('');
  const [redeemPoints, setRedeemPoints] = useState<string>('0');
  const [openPrescriptions, setOpenPrescriptions] = useState<PrescriptionDto[]>([]);
  const [cartWarnings, setCartWarnings] = useState<MedicineSafetyWarningDto[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [heldModalOpen, setHeldModalOpen] = useState(false);
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [custHistoryOpen, setCustHistoryOpen] = useState(false);
  const [custHistory, setCustHistory] = useState<
    Array<{ id: string; invoiceNo: string; saleDate: string; totalAmount: number; status: string }>
  >([]);
  const [printedInvoice, setPrintedInvoice] = useState<SaleInvoiceDto | null>(null);
  const [lastInvoice, setLastInvoice] = useState<SaleInvoiceDto | null>(null);

  // Quick customer fields
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustCreditLimit, setNewCustCreditLimit] = useState('25000');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [items, custs, held, rxOpen] = await Promise.all([
        posService.searchCatalog(search),
        posService.listCustomers(),
        posService.listSales('HELD'),
        pharmacyService.listPrescriptions({ unattachedOnly: true }).catch(() => []),
      ]);
      setCatalog(items);
      setCustomers(custs);
      setHeldInvoices(held);
      setOpenPrescriptions(rxOpen);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [search, pushToast, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const addCatalogItemToCart = useCallback(
    (item: PosCatalogItemDto) => {
      if (item.totalAvailableBase <= 0 || item.batches.length === 0) {
        pushToast(`Out of stock: ${item.brandName}`, 'warning');
        return;
      }
      const defaultUnit = item.units.find((u) => u.isDefaultSale) ?? item.units[0]!;
      setCart((prev) => {
        const idx = prev.findIndex(
          (c) => c.medicine.id === item.id && c.unitId === defaultUnit.unitId,
        );
        if (idx >= 0) {
          setSelectedIdx(idx);
          return prev.map((c, i) => (i === idx ? { ...c, qty: c.qty + 1 } : c));
        }
        setSelectedIdx(prev.length);
        return [
          ...prev,
          {
            medicine: item,
            unitId: defaultUnit.unitId,
            unitCode: defaultUnit.code,
            factorToBase: defaultUnit.factorToBase,
            qty: 1,
            lineDiscount: 0,
          },
        ];
      });
    },
    [pushToast],
  );

  // HID Barcode/QR Enter submission
  const handleScanEnter = (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    const exact = catalog.find(
      (m) =>
        m.barcode?.toLowerCase() === trimmed.toLowerCase() ||
        m.qrIdentifier?.toLowerCase() === trimmed.toLowerCase() ||
        m.sku.toLowerCase() === trimmed.toLowerCase(),
    );
    if (exact) {
      addCatalogItemToCart(exact);
      setSearch('');
    }
  };

  // Totals math
  const subtotal = cart.reduce((sum, line) => {
    const batch =
      (line.manualBatchId && line.medicine.batches.find((b) => b.id === line.manualBatchId)) ||
      line.medicine.batches[0];
    const baseRate = batch?.salePrice ?? 0;
    return sum + line.qty * line.factorToBase * baseRate;
  }, 0);
  const lineDiscountTotal = cart.reduce((s, l) => s + l.lineDiscount, 0);
  const totalDiscount = lineDiscountTotal + Number(invoiceDiscount || 0);
  const taxable = Math.max(0, subtotal - totalDiscount);
  const taxAmount = (taxable * Number(taxRatePercent || 0)) / 100;
  const totalPayable = Number((taxable + taxAmount).toFixed(2));

  const cashDigitalPaid = payments
    .filter((p) => p.paymentMethod !== 'CREDIT')
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  const remainingCredit = Number(Math.max(0, totalPayable - cashDigitalPaid).toFixed(2));

  // Keep single payment synced to total when unchanged
  useEffect(() => {
    if (payments.length === 1 && payments[0]?.paymentMethod !== 'CREDIT') {
      setPayments([{ ...payments[0]!, amount: String(totalPayable) }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalPayable]);

  useEffect(() => {
    const medIds = Array.from(new Set(cart.map((c) => c.medicine.id)));
    if (medIds.length === 0) {
      setCartWarnings([]);
      return;
    }
    void pharmacyService
      .listWarnings(undefined, true)
      .then((all) => setCartWarnings(all.filter((w) => medIds.includes(w.medicineId))))
      .catch(() => setCartWarnings([]));
  }, [cart]);

  const handleCheckout = useCallback(async () => {
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const invoice = await posService.checkout({
        customerId: customerId || null,
        items: cart.map((c) => ({
          medicineId: c.medicine.id,
          unitId: c.unitId,
          quantity: c.qty,
          lineDiscount: c.lineDiscount,
          manualBatchId: c.manualBatchId,
        })),
        invoiceDiscount: Number(invoiceDiscount || 0),
        taxRatePercent: Number(taxRatePercent || 0),
        payments: payments.map((p) => ({
          paymentMethod: p.paymentMethod,
          amount: Number(p.amount || 0),
          referenceNo: p.referenceNo || undefined,
        })),
        idempotencyKey: crypto.randomUUID(),
        heldSaleId,
        prescriptionId: prescriptionId || undefined,
        loyaltyRedeemPoints: Number(redeemPoints || 0) > 0 ? Number(redeemPoints) : undefined,
      });
      pushToast(t('pos.saleCompletedToast'), 'success');
      playSound('checkout');
      setCart([]);
      setInvoiceDiscount('0');
      setRedeemPoints('0');
      setPrescriptionId('');
      setHeldSaleId(undefined);
      setLastInvoice(invoice);
      setPrintedInvoice(invoice);
      await loadData();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setSubmitting(false);
    }
  }, [
    cart,
    submitting,
    customerId,
    invoiceDiscount,
    taxRatePercent,
    payments,
    heldSaleId,
    prescriptionId,
    redeemPoints,
    playSound,
    pushToast,
    t,
    loadData,
  ]);

  const handleHoldInvoice = useCallback(async () => {
    if (cart.length === 0) return;
    try {
      await posService.holdInvoice({
        customerId: customerId || null,
        items: cart.map((c) => ({
          medicineId: c.medicine.id,
          unitId: c.unitId,
          quantity: c.qty,
          lineDiscount: c.lineDiscount,
          manualBatchId: c.manualBatchId,
        })),
        invoiceDiscount: Number(invoiceDiscount || 0),
        taxRatePercent: Number(taxRatePercent || 0),
        idempotencyKey: crypto.randomUUID(),
      });
      pushToast(t('pos.heldToast'), 'info');
      setCart([]);
      setHeldSaleId(undefined);
      await loadData();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  }, [cart, customerId, invoiceDiscount, taxRatePercent, pushToast, t, loadData]);

  // Browser-safe keyboard shortcuts (F2, F4, F6, F8, F9, F10)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F8' && cart[selectedIdx]) {
        e.preventDefault();
        setCart((prev) => prev.map((c, i) => (i === selectedIdx ? { ...c, qty: c.qty + 1 } : c)));
      } else if (e.key === 'F4' && cart[selectedIdx]) {
        e.preventDefault();
        setCart((prev) => prev.filter((_, i) => i !== selectedIdx));
      } else if (e.key === 'F6') {
        e.preventDefault();
        void handleHoldInvoice();
      } else if (e.key === 'F9') {
        e.preventDefault();
        void handleCheckout();
      } else if (e.key === 'F10' && lastInvoice) {
        e.preventDefault();
        setPrintedInvoice(lastInvoice);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cart, selectedIdx, handleHoldInvoice, handleCheckout, lastInvoice]);

  const handleQuickCreateCustomer = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const cust = await posService.createCustomer({
        name: newCustName,
        phone: newCustPhone || null,
        creditLimit: Number(newCustCreditLimit || 0),
      });
      setCustomers((prev) => [...prev, cust]);
      setCustomerId(cust.id);
      setQuickCustOpen(false);
      setNewCustName('');
      setNewCustPhone('');
      pushToast(t('common.previewToast'), 'success');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleOpenCustomerHistory = async () => {
    if (!customerId) return;
    const rows = await posService.getCustomerHistory(customerId);
    setCustHistory(rows);
    setCustHistoryOpen(true);
  };

  const handleResumeHeld = (held: SaleInvoiceDto) => {
    const restored: CartLine[] = [];
    for (const hi of held.items) {
      const med = catalog.find((m) => m.id === hi.medicineId);
      if (!med) continue;
      const unit = med.units.find((u) => u.unitId === hi.unitId) ?? med.units[0]!;
      restored.push({
        medicine: med,
        unitId: unit.unitId,
        unitCode: unit.code,
        factorToBase: unit.factorToBase,
        qty: hi.quantitySold,
        lineDiscount: hi.discount,
      });
    }
    setCart(restored);
    setCustomerId(held.customerId ?? '');
    setHeldSaleId(held.id);
    setHeldModalOpen(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{t('pos.shortcutsHint')}</span>
        <div className="flex gap-2">
          {lastInvoice && (
            <Button variant="outline" size="sm" onClick={() => setPrintedInvoice(lastInvoice)}>
              <Printer className="h-3.5 w-3.5" />
              <span>{t('pos.printInvoice')}</span>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setHeldModalOpen(true)}>
            <Clock className="h-3.5 w-3.5" />
            <span>
              {t('pos.resumeHeld')} ({heldInvoices.length})
            </span>
          </Button>
        </div>
      </div>

      {/* Preserved Concept A 7:5 Split Layout */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Search / Scan & Catalog Grid */}
        <Card className="shadow-sm lg:col-span-7">
          <CardContent className="p-4">
            <div className="mb-3 flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleScanEnter(search);
                    }
                  }}
                  placeholder={t('pos.scanSearchPlaceholder')}
                  className="w-full rounded-md border border-input bg-card py-2 pe-3 ps-9 text-[13px] focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <Button variant="outline" size="sm" onClick={() => setScannerOpen(true)}>
                <Camera className="h-4 w-4" />
                <span className="hidden sm:inline">{t('pos.cameraScan')}</span>
              </Button>
            </div>

            {loading && catalog.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">{t('loadingData')}</p>
            ) : catalog.length === 0 ? (
              <EmptyState onAction={() => setSearch('')} actionLabel={t('clearFilters')} />
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {catalog.map((item) => {
                  const fefoBatch = item.batches[0];
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ duration: 0.12 }}
                      onClick={() => addCatalogItemToCart(item)}
                      className="rounded-xl border bg-card p-3 text-start shadow-sm transition-colors hover:border-secondary hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-semibold text-primary">
                          {item.brandName}
                        </span>
                        {item.isControlledRx && <Badge variant="danger">Rx</Badge>}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {item.genericName} · {item.manufacturerName}
                      </div>
                      {fefoBatch && (
                        <div className="mt-1 text-[10px] text-muted-foreground">
                          {t('pos.batchLabel')}: {fefoBatch.batchNumber} · {t('pos.expiryLabel')}{' '}
                          {fefoBatch.expiryDate}
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-[13px] font-bold text-secondary">
                          {formatPKR(fefoBatch?.salePrice ?? 0, lang)}
                        </span>
                        <Badge variant={item.totalAvailableBase > 0 ? 'info' : 'danger'}>
                          {t('pos.stockLabel')}: {formatNumber(item.totalAvailableBase, lang)}
                        </Badge>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: Current Bill, Customer, Split Payments & Actions */}
        <Card className="shadow-sm lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between border-b px-4 py-3">
            <CardTitle className="text-sm font-bold text-primary">{t('pos.currentBill')}</CardTitle>
            {cart.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setConfirmClearOpen(true)}>
                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                <span className="text-xs text-red-600">{t('pos.clearCart')}</span>
              </Button>
            )}
          </CardHeader>

          <CardContent className="space-y-3 p-4">
            {/* Customer Selection + Quick Create + History */}
            <div className="flex items-center gap-1.5">
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="flex-1 rounded-md border border-input bg-card px-2.5 py-1.5 text-xs"
              >
                <option value="">{t('pos.walkInCustomer')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>
              <Button variant="outline" size="sm" onClick={() => setQuickCustOpen(true)}>
                <UserPlus className="h-3.5 w-3.5" />
                <span>{t('pos.quickAddCustomer')}</span>
              </Button>
              {customerId && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleOpenCustomerHistory()}
                >
                  <History className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>

            {cart.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">{t('pos.emptyCart')}</p>
            ) : (
              <div className="max-h-60 divide-y overflow-y-auto">
                {cart.map((line, idx) => {
                  const activeBatch =
                    (line.manualBatchId &&
                      line.medicine.batches.find((b) => b.id === line.manualBatchId)) ||
                    line.medicine.batches[0];
                  const unitRate = (activeBatch?.salePrice ?? 0) * line.factorToBase;
                  const lineTotal = Math.max(0, line.qty * unitRate - line.lineDiscount);

                  return (
                    <div
                      key={`${line.medicine.id}-${idx}`}
                      onClick={() => setSelectedIdx(idx)}
                      className={`cursor-pointer space-y-1.5 py-2.5 text-xs ${
                        selectedIdx === idx ? 'bg-slate-50/70' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-primary">
                            {line.medicine.brandName}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {activeBatch
                              ? `${activeBatch.batchNumber} · Exp ${activeBatch.expiryDate} · ${t('pos.stockLabel')}: ${activeBatch.quantityAvailable}`
                              : 'FEFO'}
                          </div>
                        </div>
                        <div className="font-bold text-primary">{formatPKR(lineTotal, lang)}</div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1">
                          {line.medicine.units.map((u) => {
                            const active = u.unitId === line.unitId;
                            return (
                              <button
                                key={u.unitId}
                                type="button"
                                onClick={() =>
                                  setCart((p) =>
                                    p.map((c, i) =>
                                      i === idx
                                        ? {
                                            ...c,
                                            unitId: u.unitId,
                                            unitCode: u.code,
                                            factorToBase: u.factorToBase,
                                          }
                                        : c,
                                    ),
                                  )
                                }
                                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                  active
                                    ? 'border-secondary bg-secondary text-white'
                                    : 'border-input bg-card text-muted-foreground hover:border-secondary hover:text-primary'
                                }`}
                              >
                                {u.factorToBase === 1 ? `1 ${u.code}` : `${u.code} (×${u.factorToBase})`}
                              </button>
                            );
                          })}

                          {line.medicine.batches.length > 1 && (
                            <select
                              value={line.manualBatchId ?? ''}
                              onChange={(e) =>
                                setCart((p) =>
                                  p.map((c, i) =>
                                    i === idx
                                      ? { ...c, manualBatchId: e.target.value || undefined }
                                      : c,
                                  ),
                                )
                              }
                              className="rounded border bg-card px-1.5 py-1 text-[11px]"
                            >
                              <option value="">FEFO Auto</option>
                              {line.medicine.batches.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.batchNumber} ({b.quantityAvailable})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            step="1"
                            aria-label={t('pos.lineDiscount')}
                            title={t('pos.lineDiscount')}
                            value={line.lineDiscount}
                            onChange={(e) =>
                              setCart((p) =>
                                p.map((c, i) =>
                                  i === idx
                                    ? { ...c, lineDiscount: Number(e.target.value || 0) }
                                    : c,
                                ),
                              )
                            }
                            className="w-14 rounded border px-1.5 py-0.5 text-end text-[11px]"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setCart((p) =>
                                p
                                  .map((c, i) => (i === idx ? { ...c, qty: c.qty - 1 } : c))
                                  .filter((c) => c.qty > 0),
                              )
                            }
                          >
                            <Minus className="h-3 w-3" />
                          </Button>
                          <span className="w-5 text-center font-semibold">{line.qty}</span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setCart((p) =>
                                p.map((c, i) => (i === idx ? { ...c, qty: c.qty + 1 } : c)),
                              )
                            }
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Optional Prescription Attachment & Loyalty Redemption */}
            <div className="space-y-2 rounded border bg-muted/30 p-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{t('nav.prescriptions')}</span>
                <select
                  value={prescriptionId}
                  onChange={(e) => setPrescriptionId(e.target.value)}
                  className="max-w-[200px] rounded border bg-card px-2 py-1 text-[11px]"
                >
                  <option value="">{t('pharmacy.unattached')}</option>
                  {openPrescriptions.map((rx) => (
                    <option key={rx.id} value={rx.id}>
                      {rx.referenceNo} · {rx.patientName}
                    </option>
                  ))}
                </select>
              </div>
              {customerId &&
                (customers.find((c) => c.id === customerId)?.loyaltyPoints ?? 0) > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {t('pharmacy.redeemPoints')} (Avail:{' '}
                      {customers.find((c) => c.id === customerId)?.loyaltyPoints ?? 0})
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={customers.find((c) => c.id === customerId)?.loyaltyPoints ?? 0}
                      value={redeemPoints}
                      onChange={(e) => setRedeemPoints(e.target.value)}
                      className="w-20 rounded border px-2 py-0.5 text-end text-xs"
                    />
                  </div>
                )}
            </div>

            {cartWarnings.length > 0 && (
              <div className="space-y-1 rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950">
                <div className="font-semibold">{t('pharmacy.safetyDisclaimer')}</div>
                {cartWarnings.map((w) => (
                  <div key={w.id}>
                    <strong>
                      [{w.severity}] {w.medicineName}:
                    </strong>{' '}
                    {w.title} — {w.details} ({w.referenceSource})
                  </div>
                ))}
              </div>
            )}

            {/* Invoice Discount, Tax & Totals */}
            <div className="space-y-1.5 border-t pt-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{t('pos.invoiceDiscount')}</span>
                <input
                  type="number"
                  min={0}
                  value={invoiceDiscount}
                  onChange={(e) => setInvoiceDiscount(e.target.value)}
                  className="w-24 rounded border px-2 py-1 text-end text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{t('pos.taxPercent')}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={taxRatePercent}
                  onChange={(e) => setTaxRatePercent(e.target.value)}
                  className="w-24 rounded border px-2 py-1 text-end text-xs"
                />
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('pos.subtotal')}</span>
                <span>{formatPKR(subtotal, lang)}</span>
              </div>
              <div className="flex justify-between border-t pt-1.5 text-base font-bold text-primary">
                <span>{t('pos.totalPayable')}</span>
                <span>{formatPKR(totalPayable, lang)}</span>
              </div>
            </div>

            {/* Split / Partial / Credit Payments */}
            <div className="space-y-1.5 border-t pt-2 text-xs">
              {payments.map((pay, pIdx) => (
                <div key={pIdx} className="flex items-center gap-1.5">
                  <select
                    value={pay.paymentMethod}
                    onChange={(e) =>
                      setPayments((p) =>
                        p.map((row, i) =>
                          i === pIdx
                            ? {
                                ...row,
                                paymentMethod: e.target.value as PaymentLineDraft['paymentMethod'],
                              }
                            : row,
                        ),
                      )
                    }
                    className="rounded border bg-card px-2 py-1 text-xs"
                  >
                    <option value="CASH">Cash</option>
                    <option value="CARD">Card</option>
                    <option value="BANK_TRANSFER">Bank</option>
                    <option value="MOBILE_WALLET">Mobile Wallet</option>
                    <option value="CREDIT">Credit</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={pay.amount}
                    onChange={(e) =>
                      setPayments((p) =>
                        p.map((row, i) => (i === pIdx ? { ...row, amount: e.target.value } : row)),
                      )
                    }
                    className="w-24 rounded border px-2 py-1 text-end text-xs"
                  />
                  {payments.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setPayments((p) => p.filter((_, i) => i !== pIdx))}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  )}
                </div>
              ))}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setPayments((p) => [
                      ...p,
                      { paymentMethod: 'CARD', amount: '0', referenceNo: '' },
                    ])
                  }
                  className="text-[11px] font-medium text-secondary hover:underline"
                >
                  {t('pos.addPaymentRow')}
                </button>
                {remainingCredit > 0 && (
                  <span className="text-[11px] font-semibold text-amber-700">
                    {t('pos.remainingBalance')}: {formatPKR(remainingCredit, lang)}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                disabled={cart.length === 0}
                onClick={() => void handleHoldInvoice()}
              >
                <PauseCircle className="h-3.5 w-3.5" />
                <span>{t('pos.holdInvoice')}</span>
              </Button>
              <Button
                variant="secondary"
                className="col-span-2"
                disabled={cart.length === 0 || submitting}
                onClick={() => void handleCheckout()}
              >
                {t('pos.completeSale')}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <BarcodeQrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setSearch(code);
          handleScanEnter(code);
        }}
      />

      <InvoicePrintModal invoice={printedInvoice} onClose={() => setPrintedInvoice(null)} />

      <ConfirmDialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={() => setCart([])}
        title={t('pos.clearCart')}
        description={t('pos.emptyCart')}
      />

      {/* Held Invoices Modal */}
      <ModalDialog
        open={heldModalOpen}
        onClose={() => setHeldModalOpen(false)}
        title={t('pos.resumeHeld')}
      >
        <div className="divide-y text-xs">
          {heldInvoices.length === 0 ? (
            <p className="py-4 text-center text-muted-foreground">{t('emptyTitle')}</p>
          ) : (
            heldInvoices.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-2.5">
                <div>
                  <div className="font-semibold text-primary">{h.invoiceNo}</div>
                  <div className="text-muted-foreground">
                    {h.customerName} · {h.items.length} items
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={() => handleResumeHeld(h)}>
                  Resume
                </Button>
              </div>
            ))
          )}
        </div>
      </ModalDialog>

      {/* Quick Create Customer Modal */}
      <ModalDialog
        open={quickCustOpen}
        onClose={() => setQuickCustOpen(false)}
        title={t('pos.quickAddCustomer')}
      >
        <form onSubmit={(e) => void handleQuickCreateCustomer(e)} className="space-y-3 text-xs">
          <input
            required
            placeholder="Customer Name"
            value={newCustName}
            onChange={(e) => setNewCustName(e.target.value)}
            className="w-full rounded border px-3 py-1.5"
          />
          <input
            placeholder="Phone (03xx-xxxxxxx)"
            value={newCustPhone}
            onChange={(e) => setNewCustPhone(e.target.value)}
            className="w-full rounded border px-3 py-1.5"
          />
          <input
            type="number"
            min={0}
            placeholder="Credit Limit (PKR)"
            value={newCustCreditLimit}
            onChange={(e) => setNewCustCreditLimit(e.target.value)}
            className="w-full rounded border px-3 py-1.5"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setQuickCustOpen(false)}
            >
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Customer Purchase History Modal */}
      <ModalDialog
        open={custHistoryOpen}
        onClose={() => setCustHistoryOpen(false)}
        title={t('pos.customerHistory')}
      >
        <div className="divide-y text-xs">
          {custHistory.length === 0 ? (
            <p className="py-4 text-center text-muted-foreground">{t('emptyTitle')}</p>
          ) : (
            custHistory.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-2">
                <div>
                  <div className="font-semibold text-primary">{h.invoiceNo}</div>
                  <div className="text-muted-foreground">{formatDisplayDate(h.saleDate, lang)}</div>
                </div>
                <div className="text-end">
                  <div className="font-bold">{formatPKR(h.totalAmount, lang)}</div>
                  <Badge variant="info">{h.status}</Badge>
                </div>
              </div>
            ))
          )}
        </div>
      </ModalDialog>
    </div>
  );
}
