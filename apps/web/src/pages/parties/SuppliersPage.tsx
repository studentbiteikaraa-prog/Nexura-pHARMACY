import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SupplierDto, SupplierLedgerSummaryDto } from '@pharmacy-erp/shared';
import { BookOpen, Edit3, Plus, Search } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { purchaseService } from '@/services/purchaseService';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_WALLET'] as const;

export function SuppliersPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierDto | null>(null);
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [ntnNumber, setNtnNumber] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [paymentTerms, setPaymentTerms] = useState('Net 30 Days');
  const [isActive, setIsActive] = useState(true);

  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledger, setLedger] = useState<SupplierLedgerSummaryDto | null>(null);
  const [ledgerSupplierId, setLedgerSupplierId] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [payMethod, setPayMethod] = useState<(typeof PAYMENT_METHODS)[number]>('BANK_TRANSFER');
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    try {
      setSuppliers(await purchaseService.listSuppliers(search));
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast, search, t]);

  useEffect(() => {
    void loadSuppliers();
  }, [loadSuppliers]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCompanyName('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setAddress('');
    setNtnNumber('');
    setOpeningBalance('0');
    setPaymentTerms('Net 30 Days');
    setIsActive(true);
    setFormOpen(true);
  };

  const openEdit = (sup: SupplierDto) => {
    setEditing(sup);
    setName(sup.name);
    setCompanyName(sup.companyName ?? '');
    setContactPerson(sup.contactPerson ?? '');
    setPhone(sup.phone);
    setEmail(sup.email ?? '');
    setAddress(sup.address ?? '');
    setNtnNumber(sup.ntnNumber ?? '');
    setOpeningBalance(String(sup.openingBalance));
    setPaymentTerms(sup.paymentTerms ?? '');
    setIsActive(sup.isActive);
    setFormOpen(true);
  };

  const handleSaveSupplier = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await purchaseService.updateSupplier(editing.id, {
          name,
          companyName: companyName || null,
          contactPerson: contactPerson || null,
          phone,
          email: email || null,
          address: address || null,
          ntnNumber: ntnNumber || null,
          paymentTerms: paymentTerms || null,
          isActive,
        });
      } else {
        await purchaseService.createSupplier({
          name,
          companyName: companyName || null,
          contactPerson: contactPerson || null,
          phone,
          email: email || null,
          address: address || null,
          ntnNumber: ntnNumber || null,
          openingBalance: Number(openingBalance || 0),
          paymentTerms: paymentTerms || null,
          isActive,
        });
      }
      setFormOpen(false);
      pushToast(t('common.previewToast'), 'success');
      await loadSuppliers();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const loadLedger = useCallback(
    async (supplierId: string, from = fromDate, to = toDate) => {
      try {
        const res = await purchaseService.getSupplierLedger(supplierId, {
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        });
        setLedger(res);
        setLedgerSupplierId(supplierId);
        setLedgerOpen(true);
      } catch (err) {
        pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
      }
    },
    [fromDate, pushToast, t, toDate],
  );

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!ledgerSupplierId || !payAmount) return;
    try {
      await purchaseService.recordSupplierPayment(ledgerSupplierId, {
        paymentMethod: payMethod,
        amount: Number(payAmount),
        referenceNo: payRef || undefined,
        idempotencyKey: crypto.randomUUID(),
      });
      setPayAmount('');
      setPayRef('');
      pushToast(t('common.previewToast'), 'success');
      await loadLedger(ledgerSupplierId);
      await loadSuppliers();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const columns: DataTableColumn<SupplierDto>[] = [
    {
      key: 'name',
      header: t('parties.supplierName'),
      render: (r) => (
        <div>
          <div className="font-semibold text-foreground">{r.name}</div>
          <div className="text-[11px] text-muted-foreground">
            {r.companyName || r.contactPerson || '-'}
          </div>
        </div>
      ),
    },
    { key: 'phone', header: t('parties.phone'), render: (r) => r.phone },
    { key: 'terms', header: t('parties.paymentTerms'), render: (r) => r.paymentTerms ?? '-' },
    { key: 'ntn', header: t('parties.ntnNumber'), render: (r) => r.ntnNumber ?? '-' },
    {
      key: 'bal',
      header: t('parties.payableBalance'),
      align: 'end',
      render: (r) => (
        <span className={r.currentBalance > 0 ? 'font-bold text-amber-700' : 'text-foreground'}>
          {formatPKR(r.currentBalance, lang)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('inventory.colStatus'),
      render: (r) => (
        <Badge variant={r.isActive ? 'success' : 'warning'}>
          {r.isActive ? t('parties.active') : t('parties.inactive')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          <Button variant="outline" size="sm" onClick={() => openEdit(r)}>
            <Edit3 className="h-3.5 w-3.5" />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void loadLedger(r.id)}>
            <BookOpen className="h-3.5 w-3.5" />
            <span>{t('parties.viewLedger')}</span>
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white p-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full rounded-md border border-border bg-background py-1.5 pe-3 ps-9 text-xs outline-none focus:border-primary"
          />
        </div>
        <Button variant="secondary" size="sm" onClick={openCreate}>
          <Plus className="h-3.5 w-3.5" />
          <span>{t('parties.addSupplier')}</span>
        </Button>
      </div>

      <DataTable columns={columns} rows={suppliers} rowKey={(r) => r.id} loading={loading} />

      <ModalDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? t('parties.editSupplier') : t('parties.addSupplier')}
      >
        <form onSubmit={(e) => void handleSaveSupplier(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">{t('parties.supplierName')}</span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">{t('parties.companyName')}</span>
              <input
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">
                {t('parties.contactPerson')}
              </span>
              <input
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">{t('parties.phone')}</span>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">{t('parties.email')}</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">{t('parties.ntnNumber')}</span>
              <input
                value={ntnNumber}
                onChange={(e) => setNtnNumber(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-muted-foreground">{t('parties.paymentTerms')}</span>
              <input
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            {!editing && (
              <label className="space-y-1">
                <span className="font-medium text-muted-foreground">
                  {t('parties.openingBalance')}
                </span>
                <input
                  type="number"
                  step="0.01"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  className="w-full rounded border border-border px-2.5 py-1.5"
                />
              </label>
            )}
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-muted-foreground">{t('parties.address')}</span>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded border border-border px-2.5 py-1.5"
            />
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>{t('parties.active')}</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        title={
          ledger
            ? `${t('parties.supplierLedgerTitle')} — ${ledger.supplier.name}`
            : t('parties.supplierLedgerTitle')
        }
        maxWidthClass="max-w-4xl"
      >
        {ledger && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div className="rounded border border-border bg-muted/30 p-2.5">
                <div className="text-[11px] text-muted-foreground">
                  {t('parties.openingBalance')}
                </div>
                <div className="font-bold">{formatPKR(ledger.openingBalance, lang)}</div>
              </div>
              <div className="rounded border border-border bg-muted/30 p-2.5">
                <div className="text-[11px] text-muted-foreground">
                  {t('parties.totalPurchases')}
                </div>
                <div className="font-bold">{formatPKR(ledger.totalPurchases, lang)}</div>
              </div>
              <div className="rounded border border-border bg-muted/30 p-2.5">
                <div className="text-[11px] text-muted-foreground">
                  {t('parties.totalPayments')}
                </div>
                <div className="font-bold text-emerald-700">
                  {formatPKR(ledger.totalPayments, lang)}
                </div>
              </div>
              <div className="rounded border border-border bg-muted/30 p-2.5">
                <div className="text-[11px] text-muted-foreground">{t('parties.totalReturns')}</div>
                <div className="font-bold">{formatPKR(ledger.totalReturns, lang)}</div>
              </div>
              <div className="rounded border border-amber-200 bg-amber-50 p-2.5">
                <div className="text-[11px] text-amber-800">{t('parties.outstandingPayable')}</div>
                <div className="font-bold text-amber-900">
                  {formatPKR(ledger.outstandingPayable, lang)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3 rounded border border-border p-3">
              <div className="flex flex-wrap items-end gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] text-muted-foreground">
                    {t('parties.fromDate')}
                  </span>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="rounded border border-border px-2 py-1"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-muted-foreground">
                    {t('parties.toDate')}
                  </span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="rounded border border-border px-2 py-1"
                  />
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => ledgerSupplierId && void loadLedger(ledgerSupplierId)}
                >
                  {t('confirm')}
                </Button>
              </div>

              <form
                onSubmit={(e) => void handleRecordPayment(e)}
                className="flex flex-wrap items-end gap-2"
              >
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as (typeof PAYMENT_METHODS)[number])}
                  className="rounded border border-border px-2 py-1"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={1}
                  placeholder={t('parties.amount')}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-28 rounded border border-border px-2 py-1"
                />
                <input
                  placeholder={t('parties.referenceNo')}
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="w-32 rounded border border-border px-2 py-1"
                />
                <Button type="submit" variant="secondary" size="sm">
                  {t('parties.recordPayment')}
                </Button>
              </form>
            </div>

            <div className="max-h-72 overflow-y-auto rounded border border-border">
              <table className="w-full text-start">
                <thead className="bg-muted/50 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="p-2 text-start">{t('parties.entryDate')}</th>
                    <th className="p-2 text-start">{t('parties.reference')}</th>
                    <th className="p-2 text-start">{t('parties.entryType')}</th>
                    <th className="p-2 text-start">{t('parties.description')}</th>
                    <th className="p-2 text-end">{t('parties.amount')}</th>
                    <th className="p-2 text-end">{t('parties.balanceAfter')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ledger.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="p-2">{formatDisplayDate(entry.entryDate, lang)}</td>
                      <td className="p-2 font-mono text-[11px]">{entry.referenceType}</td>
                      <td className="p-2">
                        <Badge variant={entry.entryType === 'CREDIT' ? 'warning' : 'success'}>
                          {entry.entryType}
                        </Badge>
                      </td>
                      <td className="p-2">{entry.description ?? '-'}</td>
                      <td className="p-2 text-end font-semibold">
                        {formatPKR(entry.amount, lang)}
                      </td>
                      <td className="p-2 text-end font-bold">
                        {formatPKR(entry.balanceAfter, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
