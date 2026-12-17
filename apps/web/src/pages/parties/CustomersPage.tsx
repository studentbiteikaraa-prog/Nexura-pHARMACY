import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  PERMISSIONS,
  type CustomerDto,
  type CustomerLedgerSummaryDto,
  type LoyaltyReportDto,
} from '@pharmacy-erp/shared';
import { Award, BookOpen, History, Search, UserPlus } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { ReportExportBar } from '@/components/shared/ReportExportBar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { pharmacyService } from '@/services/pharmacyService';
import { posService } from '@/services/posService';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_WALLET'] as const;

export function CustomersPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();
  const [customers, setCustomers] = useState<CustomerDto[]>([]);
  const [tab, setTab] = useState<'CUSTOMERS' | 'LOYALTY'>('CUSTOMERS');
  const [loyaltyReport, setLoyaltyReport] = useState<LoyaltyReportDto | null>(null);
  const [adjustCustId, setAdjustCustId] = useState('');
  const [adjustDelta, setAdjustDelta] = useState('50');
  const [adjustNotes, setAdjustNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [customerType, setCustomerType] = useState<'REGULAR' | 'CREDIT' | 'WALK_IN' | 'CORPORATE'>(
    'REGULAR',
  );
  const [openingBalance, setOpeningBalance] = useState('0');
  const [creditLimit, setCreditLimit] = useState('25000');

  const [historyRows, setHistoryRows] = useState<
    Array<{ id: string; invoiceNo: string; saleDate: string; totalAmount: number; status: string }>
  >([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledger, setLedger] = useState<CustomerLedgerSummaryDto | null>(null);
  const [ledgerCustomerId, setLedgerCustomerId] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [payMethod, setPayMethod] = useState<(typeof PAYMENT_METHODS)[number]>('CASH');
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [custList, loyReport] = await Promise.all([
        posService.listCustomers(search),
        pharmacyService.getLoyaltyReport().catch(() => null),
      ]);
      setCustomers(custList);
      setLoyaltyReport(loyReport);
      if (custList[0] && !adjustCustId) setAdjustCustId(custList[0].id);
    } finally {
      setLoading(false);
    }
  }, [adjustCustId, search]);

  const handleAdjustLoyalty = async (e: FormEvent) => {
    e.preventDefault();
    if (!adjustCustId) return;
    try {
      await pharmacyService.adjustLoyaltyPoints({
        customerId: adjustCustId,
        pointsDelta: Number(adjustDelta),
        notes: adjustNotes || 'Manual loyalty points adjustment',
      });
      setAdjustNotes('');
      pushToast(t('common.previewToast'), 'success');
      await loadData();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await posService.createCustomer({
        name,
        phone: phone || null,
        address: address || null,
        customerType,
        openingBalance: Number(openingBalance || 0),
        creditLimit: Number(creditLimit || 0),
        isActive: true,
      });
      setCreateOpen(false);
      setName('');
      setPhone('');
      setAddress('');
      setOpeningBalance('0');
      pushToast(t('common.previewToast'), 'success');
      await loadData();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const openHistory = async (custId: string) => {
    const rows = await posService.getCustomerHistory(custId);
    setHistoryRows(rows);
    setHistoryOpen(true);
  };

  const loadLedger = useCallback(
    async (customerId: string, from = fromDate, to = toDate) => {
      try {
        const res = await posService.getCustomerLedger(customerId, {
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        });
        setLedger(res);
        setLedgerCustomerId(customerId);
        setLedgerOpen(true);
      } catch (err) {
        pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
      }
    },
    [fromDate, pushToast, t, toDate],
  );

  const handleRecordReceipt = async (e: FormEvent) => {
    e.preventDefault();
    if (!ledgerCustomerId || !payAmount) return;
    try {
      await posService.recordCustomerPayment(ledgerCustomerId, {
        paymentMethod: payMethod,
        amount: Number(payAmount),
        referenceNo: payRef || undefined,
        idempotencyKey: crypto.randomUUID(),
      });
      setPayAmount('');
      setPayRef('');
      pushToast(t('common.previewToast'), 'success');
      await loadLedger(ledgerCustomerId);
      await loadData();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const columns: DataTableColumn<CustomerDto>[] = [
    {
      key: 'name',
      header: t('nav.customers'),
      render: (r) => (
        <div>
          <strong>{r.name}</strong>
          <div className="text-[11px] text-muted-foreground">{r.address ?? '-'}</div>
        </div>
      ),
    },
    { key: 'phone', header: t('parties.phone'), render: (r) => r.phone ?? '-' },
    {
      key: 'type',
      header: t('parties.customerType'),
      render: (r) => <Badge variant="info">{r.customerType}</Badge>,
    },
    {
      key: 'limit',
      header: t('parties.creditLimit'),
      align: 'end',
      render: (r) => formatPKR(r.creditLimit, lang),
    },
    {
      key: 'bal',
      header: t('parties.receivableBalance'),
      align: 'end',
      render: (r) => (
        <span className={r.currentBalance > 0 ? 'font-bold text-amber-700' : ''}>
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
      key: 'act',
      header: '',
      align: 'end',
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          <Button variant="outline" size="sm" onClick={() => void openHistory(r.id)}>
            <History className="h-3.5 w-3.5" />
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button
            type="button"
            variant={tab === 'CUSTOMERS' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('CUSTOMERS')}
          >
            {t('nav.customers')}
          </Button>
          <Button
            type="button"
            variant={tab === 'LOYALTY' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('LOYALTY')}
          >
            <Award className="h-3.5 w-3.5" />
            {t('pharmacy.loyaltyTab')}
          </Button>
        </div>
        {tab === 'LOYALTY' && (
          <ReportExportBar
            report="loyalty-report"
            requiredPermission={PERMISSIONS.CUSTOMERS_MANAGE}
          />
        )}
      </div>

      {tab === 'CUSTOMERS' && (
        <>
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
            <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
              <UserPlus className="h-3.5 w-3.5" />
              <span>{t('pos.quickAddCustomer')}</span>
            </Button>
          </div>
          <DataTable columns={columns} rows={customers} rowKey={(r) => r.id} loading={loading} />
        </>
      )}

      {tab === 'LOYALTY' && loyaltyReport && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Card>
              <CardContent className="p-3.5 text-xs">
                <div className="text-muted-foreground">Outstanding Points</div>
                <div className="text-lg font-bold text-primary">
                  {loyaltyReport.totalPointsOutstanding}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5 text-xs">
                <div className="text-muted-foreground">Points Issued</div>
                <div className="text-lg font-bold text-secondary">
                  {loyaltyReport.totalPointsIssued}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5 text-xs">
                <div className="text-muted-foreground">Points Redeemed</div>
                <div className="text-lg font-bold text-primary">
                  {loyaltyReport.totalPointsRedeemed}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5 text-xs">
                <div className="text-muted-foreground">Redemption Value</div>
                <div className="text-lg font-bold text-emerald-700">
                  {formatPKR(loyaltyReport.totalRedemptionValuePkr, lang)}
                </div>
              </CardContent>
            </Card>
          </div>

          <form
            onSubmit={(e) => void handleAdjustLoyalty(e)}
            className="flex flex-wrap items-end gap-2 rounded-lg border bg-white p-3 text-xs"
          >
            <div className="min-w-[180px] flex-1">
              <label className="mb-1 block font-medium">{t('nav.customers')}</label>
              <select
                value={adjustCustId}
                onChange={(e) => setAdjustCustId(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.loyaltyPoints ?? 0} pts)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Points (+/-)</label>
              <input
                type="number"
                required
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                className="w-28 rounded border px-2.5 py-1.5"
              />
            </div>
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block font-medium">Reason</label>
              <input
                required
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                placeholder="Bonus / Correction reason"
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <Button type="submit" size="sm">
              {t('pharmacy.adjustPoints')}
            </Button>
          </form>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="p-4 text-xs">
                <div className="mb-2 font-bold text-primary">Top Loyalty Members</div>
                <div className="divide-y">
                  {loyaltyReport.topMembers.map((m) => (
                    <div key={m.customerId} className="flex justify-between py-1.5">
                      <span>{m.customerName}</span>
                      <span className="font-semibold text-primary">
                        {m.loyaltyPoints} pts ({formatPKR(m.redeemablePkr, lang)})
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-xs">
                <div className="mb-2 font-bold text-primary">Recent Reward History</div>
                <div className="divide-y">
                  {loyaltyReport.recentTransactions.slice(0, 15).map((tx) => (
                    <div key={tx.id} className="flex justify-between py-1.5">
                      <div>
                        <span className="font-medium">{tx.customerName}</span> ·{' '}
                        <Badge variant={tx.type === 'REDEEM' ? 'warning' : 'success'}>
                          {tx.type}
                        </Badge>
                      </div>
                      <span className="font-mono font-semibold">
                        {tx.points > 0 ? `+${tx.points}` : tx.points} pts
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('pos.quickAddCustomer')}
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-3 text-xs">
          <input
            required
            placeholder={t('nav.customers')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded border border-border px-3 py-1.5"
          />
          <input
            placeholder={t('parties.phone')}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded border border-border px-3 py-1.5"
          />
          <input
            placeholder={t('parties.address')}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded border border-border px-3 py-1.5"
          />
          <select
            value={customerType}
            onChange={(e) =>
              setCustomerType(e.target.value as 'REGULAR' | 'CREDIT' | 'WALK_IN' | 'CORPORATE')
            }
            className="w-full rounded border border-border px-3 py-1.5"
          >
            <option value="REGULAR">{t('parties.regular')}</option>
            <option value="CREDIT">{t('parties.credit')}</option>
            <option value="WALK_IN">{t('parties.walkIn')}</option>
            <option value="CORPORATE">{t('parties.corporate')}</option>
          </select>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('parties.openingBalance')}</span>
              <input
                type="number"
                step="0.01"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                className="w-full rounded border border-border px-3 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('parties.creditLimit')}</span>
              <input
                type="number"
                min={0}
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                className="w-full rounded border border-border px-3 py-1.5"
              />
            </label>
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
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={t('pos.customerHistory')}
      >
        <div className="divide-y text-xs">
          {historyRows.map((h) => (
            <div key={h.id} className="flex items-center justify-between py-2">
              <span>
                {h.invoiceNo} ({formatDisplayDate(h.saleDate, lang)})
              </span>
              <div className="flex items-center gap-2">
                <strong>{formatPKR(h.totalAmount, lang)}</strong>
                <Badge variant="info">{h.status}</Badge>
              </div>
            </div>
          ))}
        </div>
      </ModalDialog>

      <ModalDialog
        open={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        title={
          ledger
            ? `${t('parties.customerLedgerTitle')} — ${ledger.customer.name}`
            : t('parties.customerLedgerTitle')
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
                <div className="text-[11px] text-muted-foreground">{t('parties.totalSales')}</div>
                <div className="font-bold">{formatPKR(ledger.totalSales, lang)}</div>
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
                <div className="text-[11px] text-amber-800">
                  {t('parties.outstandingReceivable')}
                </div>
                <div className="font-bold text-amber-900">
                  {formatPKR(ledger.outstandingReceivable, lang)}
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
                  onClick={() => ledgerCustomerId && void loadLedger(ledgerCustomerId)}
                >
                  {t('confirm')}
                </Button>
              </div>

              <form
                onSubmit={(e) => void handleRecordReceipt(e)}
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
                  {t('parties.recordReceipt')}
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
                        <Badge variant={entry.entryType === 'DEBIT' ? 'warning' : 'success'}>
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
