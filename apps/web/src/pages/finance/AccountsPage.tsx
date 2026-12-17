import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  CashAccountDto,
  CashBookEntryDto,
  ChartAccountDto,
  DailyCashSummaryDto,
  JournalEntryDto,
} from '@pharmacy-erp/shared';
import { ArrowLeftRight, Landmark, Plus, Scale, SlidersHorizontal } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { financeService } from '@/services/financeService';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

const ACC_TYPES = ['CASH_DRAWER', 'PETTY_CASH', 'BANK_ACCOUNT'] as const;

export function AccountsPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const today = new Date().toISOString().slice(0, 10);
  const [tab, setTab] = useState<'accounts' | 'cashbook' | 'coa' | 'journals'>('accounts');
  const [accounts, setAccounts] = useState<CashAccountDto[]>([]);
  const [dailySummary, setDailySummary] = useState<DailyCashSummaryDto | null>(null);
  const [cashbook, setCashbook] = useState<CashBookEntryDto[]>([]);
  const [bookFilter, setBookFilter] = useState<'ALL' | 'CASH' | 'BANK'>('ALL');
  const [coa, setCoa] = useState<ChartAccountDto[]>([]);
  const [journals, setJournals] = useState<JournalEntryDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [accOpen, setAccOpen] = useState(false);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<(typeof ACC_TYPES)[number]>('CASH_DRAWER');
  const [bankName, setBankName] = useState('');
  const [accNumber, setAccNumber] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');

  const [trOpen, setTrOpen] = useState(false);
  const [fromAcc, setFromAcc] = useState('');
  const [toAcc, setToAcc] = useState('');
  const [trAmt, setTrAmt] = useState('');
  const [trDesc, setTrDesc] = useState('');

  const [adjOpen, setAdjOpen] = useState(false);
  const [adjAcc, setAdjAcc] = useState('');
  const [adjDir, setAdjDir] = useState<'IN' | 'OUT'>('IN');
  const [adjAmt, setAdjAmt] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const [incOpen, setIncOpen] = useState(false);
  const [incAmt, setIncAmt] = useState('');
  const [incDesc, setIncDesc] = useState('');

  const [jeOpen, setJeOpen] = useState(false);
  const [jeDesc, setJeDesc] = useState('');
  const [jeDebitAcc, setJeDebitAcc] = useState('');
  const [jeCreditAcc, setJeCreditAcc] = useState('');
  const [jeAmount, setJeAmount] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [accList, summary, cbList, coaList, jeList] = await Promise.all([
        financeService.listCashAccounts(),
        financeService.getDailyCashSummary(today),
        financeService.listCashbook({ bookType: bookFilter }),
        financeService.listChartOfAccounts(),
        financeService.listJournals(),
      ]);
      setAccounts(accList);
      setDailySummary(summary);
      setCashbook(cbList);
      setCoa(coaList);
      setJournals(jeList);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [bookFilter, pushToast, t, today]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateAccount = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await financeService.createCashAccount({
        name: accName,
        accountType: accType,
        bankName: bankName || null,
        accountNumber: accNumber || null,
        openingBalance: Number(openingBalance || 0),
      });
      setAccOpen(false);
      setAccName('');
      setBankName('');
      setAccNumber('');
      setOpeningBalance('0');
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleTransfer = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await financeService.transferCash({
        fromAccountId: fromAcc,
        toAccountId: toAcc,
        amount: Number(trAmt),
        description: trDesc,
        idempotencyKey: crypto.randomUUID(),
      });
      setTrOpen(false);
      setTrAmt('');
      setTrDesc('');
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleAdjustment = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await financeService.adjustCash({
        cashAccountId: adjAcc,
        direction: adjDir,
        amount: Number(adjAmt),
        reason: adjReason,
        idempotencyKey: crypto.randomUUID(),
      });
      setAdjOpen(false);
      setAdjAmt('');
      setAdjReason('');
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleOtherIncome = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await financeService.recordOtherIncome({
        paymentMethod: 'CASH',
        amount: Number(incAmt),
        description: incDesc,
        idempotencyKey: crypto.randomUUID(),
      });
      setIncOpen(false);
      setIncAmt('');
      setIncDesc('');
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleManualJournal = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(jeAmount);
    try {
      await financeService.createManualJournal({
        description: jeDesc,
        lines: [
          { accountId: jeDebitAcc, debit: amt, credit: 0 },
          { accountId: jeCreditAcc, debit: 0, credit: amt },
        ],
      });
      setJeOpen(false);
      setJeDesc('');
      setJeAmount('');
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const accountCols: DataTableColumn<CashAccountDto>[] = [
    { key: 'name', header: t('finance.accountName'), render: (r) => <strong>{r.name}</strong> },
    {
      key: 'type',
      header: t('finance.accountType'),
      render: (r) => <Badge variant="info">{r.accountType}</Badge>,
    },
    { key: 'bank', header: t('finance.bankName'), render: (r) => r.bankName ?? '-' },
    {
      key: 'open',
      header: t('parties.openingBalance'),
      align: 'end',
      render: (r) => formatPKR(r.openingBalance, lang),
    },
    {
      key: 'cur',
      header: t('finance.balance'),
      align: 'end',
      render: (r) => <strong className="text-primary">{formatPKR(r.currentBalance, lang)}</strong>,
    },
  ];

  const bookCols: DataTableColumn<CashBookEntryDto>[] = [
    {
      key: 'date',
      header: t('parties.entryDate'),
      render: (r) => formatDisplayDate(r.entryDate, lang),
    },
    {
      key: 'book',
      header: t('finance.accountType'),
      render: (r) => <Badge variant="info">{r.bookType}</Badge>,
    },
    { key: 'acc', header: t('finance.accountName'), render: (r) => r.accountName },
    {
      key: 'dir',
      header: t('finance.direction'),
      render: (r) => (
        <Badge variant={r.direction === 'IN' ? 'success' : 'warning'}>{r.direction}</Badge>
      ),
    },
    { key: 'cat', header: t('finance.category'), render: (r) => r.category },
    { key: 'desc', header: t('parties.description'), render: (r) => r.description ?? '-' },
    {
      key: 'amt',
      header: t('parties.amount'),
      align: 'end',
      render: (r) => formatPKR(r.amount, lang),
    },
    {
      key: 'bal',
      header: t('parties.balanceAfter'),
      align: 'end',
      render: (r) => formatPKR(r.balanceAfter, lang),
    },
  ];

  const coaCols: DataTableColumn<ChartAccountDto>[] = [
    {
      key: 'code',
      header: t('finance.accountCode'),
      render: (r) => <span className="font-mono">{r.code}</span>,
    },
    { key: 'name', header: t('finance.accountName'), render: (r) => <strong>{r.name}</strong> },
    {
      key: 'type',
      header: t('finance.accountType'),
      render: (r) => <Badge variant="info">{r.accountType}</Badge>,
    },
    {
      key: 'dr',
      header: t('finance.debit'),
      align: 'end',
      render: (r) => formatPKR(r.totalDebit, lang),
    },
    {
      key: 'cr',
      header: t('finance.credit'),
      align: 'end',
      render: (r) => formatPKR(r.totalCredit, lang),
    },
    {
      key: 'bal',
      header: t('finance.balance'),
      align: 'end',
      render: (r) => <strong>{formatPKR(r.balance, lang)}</strong>,
    },
  ];

  const journalCols: DataTableColumn<JournalEntryDto>[] = [
    {
      key: 'no',
      header: t('finance.entryNo'),
      render: (r) => <span className="font-mono">{r.entryNo}</span>,
    },
    {
      key: 'date',
      header: t('parties.entryDate'),
      render: (r) => formatDisplayDate(r.entryDate, lang),
    },
    {
      key: 'src',
      header: t('finance.source'),
      render: (r) => <Badge variant="info">{r.sourceType}</Badge>,
    },
    {
      key: 'desc',
      header: t('parties.description'),
      render: (r) => (
        <div>
          <div className="font-medium">{r.description}</div>
          <div className="text-[11px] text-muted-foreground">
            {r.lines
              .map(
                (l) =>
                  `${l.accountCode} ${l.debit > 0 ? `Dr ${formatPKR(l.debit, lang)}` : `Cr ${formatPKR(l.credit, lang)}`}`,
              )
              .join(' · ')}
          </div>
        </div>
      ),
    },
    {
      key: 'dr',
      header: t('finance.debit'),
      align: 'end',
      render: (r) => formatPKR(r.totalDebit, lang),
    },
    {
      key: 'cr',
      header: t('finance.credit'),
      align: 'end',
      render: (r) => formatPKR(r.totalCredit, lang),
    },
  ];

  return (
    <div className="space-y-4">
      {dailySummary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('finance.dailyOpening')}</div>
              <div className="text-base font-bold">
                {formatPKR(dailySummary.openingBalance, lang)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('finance.dailyReceipts')}</div>
              <div className="text-base font-bold text-emerald-700">
                {formatPKR(dailySummary.totalReceipts, lang)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('finance.dailyPayments')}</div>
              <div className="text-base font-bold text-amber-700">
                {formatPKR(dailySummary.totalPayments, lang)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('finance.dailyClosing')}</div>
              <div className="text-base font-bold text-primary">
                {formatPKR(dailySummary.closingBalance, lang)}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white p-3">
        <div className="flex flex-wrap gap-2">
          <Button
            variant={tab === 'accounts' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('accounts')}
          >
            <Landmark className="h-3.5 w-3.5" />
            <span>{t('finance.tabAccounts')}</span>
          </Button>
          <Button
            variant={tab === 'cashbook' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('cashbook')}
          >
            <span>{t('finance.tabCashbook')}</span>
          </Button>
          <Button
            variant={tab === 'coa' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('coa')}
          >
            <span>{t('finance.tabCoa')}</span>
          </Button>
          <Button
            variant={tab === 'journals' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('journals')}
          >
            <Scale className="h-3.5 w-3.5" />
            <span>{t('finance.tabJournals')}</span>
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setIncOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>{t('finance.otherIncome')}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFromAcc(accounts[0]?.id ?? '');
              setToAcc(accounts[1]?.id ?? accounts[0]?.id ?? '');
              setTrOpen(true);
            }}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>{t('finance.transfer')}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setAdjAcc(accounts[0]?.id ?? '');
              setAdjOpen(true);
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{t('finance.adjustment')}</span>
          </Button>
          {tab === 'journals' ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setJeDebitAcc(coa[0]?.id ?? '');
                setJeCreditAcc(coa[1]?.id ?? '');
                setJeOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('finance.postJournal')}</span>
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setAccOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              <span>{t('finance.newAccount')}</span>
            </Button>
          )}
        </div>
      </div>

      {tab === 'cashbook' && (
        <div className="flex gap-2">
          {(['ALL', 'CASH', 'BANK'] as const).map((bt) => (
            <Button
              key={bt}
              variant={bookFilter === bt ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setBookFilter(bt)}
            >
              {bt}
            </Button>
          ))}
        </div>
      )}

      {tab === 'accounts' && (
        <DataTable columns={accountCols} rows={accounts} rowKey={(r) => r.id} loading={loading} />
      )}
      {tab === 'cashbook' && (
        <DataTable columns={bookCols} rows={cashbook} rowKey={(r) => r.id} loading={loading} />
      )}
      {tab === 'coa' && (
        <DataTable columns={coaCols} rows={coa} rowKey={(r) => r.id} loading={loading} />
      )}
      {tab === 'journals' && (
        <DataTable columns={journalCols} rows={journals} rowKey={(r) => r.id} loading={loading} />
      )}

      <ModalDialog open={accOpen} onClose={() => setAccOpen(false)} title={t('finance.newAccount')}>
        <form onSubmit={(e) => void handleCreateAccount(e)} className="space-y-3 text-xs">
          <input
            required
            placeholder={t('finance.accountName')}
            value={accName}
            onChange={(e) => setAccName(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <select
            value={accType}
            onChange={(e) => setAccType(e.target.value as (typeof ACC_TYPES)[number])}
            className="w-full rounded border border-border px-2.5 py-1.5"
          >
            {ACC_TYPES.map((tp) => (
              <option key={tp} value={tp}>
                {tp}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              placeholder={t('finance.bankName')}
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="rounded border border-border px-2.5 py-1.5"
            />
            <input
              placeholder={t('finance.accountNumber')}
              value={accNumber}
              onChange={(e) => setAccNumber(e.target.value)}
              className="rounded border border-border px-2.5 py-1.5"
            />
          </div>
          <input
            type="number"
            min={0}
            step="0.01"
            placeholder={t('parties.openingBalance')}
            value={openingBalance}
            onChange={(e) => setOpeningBalance(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAccOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={trOpen} onClose={() => setTrOpen(false)} title={t('finance.transfer')}>
        <form onSubmit={(e) => void handleTransfer(e)} className="space-y-3 text-xs">
          <select
            value={fromAcc}
            onChange={(e) => setFromAcc(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {t('finance.fromAccount')}: {a.name}
              </option>
            ))}
          </select>
          <select
            value={toAcc}
            onChange={(e) => setToAcc(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {t('finance.toAccount')}: {a.name}
              </option>
            ))}
          </select>
          <input
            required
            type="number"
            min={1}
            step="0.01"
            placeholder={t('parties.amount')}
            value={trAmt}
            onChange={(e) => setTrAmt(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <input
            required
            minLength={3}
            placeholder={t('parties.description')}
            value={trDesc}
            onChange={(e) => setTrDesc(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setTrOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={adjOpen} onClose={() => setAdjOpen(false)} title={t('finance.adjustment')}>
        <form onSubmit={(e) => void handleAdjustment(e)} className="space-y-3 text-xs">
          <select
            value={adjAcc}
            onChange={(e) => setAdjAcc(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <select
            value={adjDir}
            onChange={(e) => setAdjDir(e.target.value as 'IN' | 'OUT')}
            className="w-full rounded border border-border px-2.5 py-1.5"
          >
            <option value="IN">IN</option>
            <option value="OUT">OUT</option>
          </select>
          <input
            required
            type="number"
            min={1}
            step="0.01"
            placeholder={t('parties.amount')}
            value={adjAmt}
            onChange={(e) => setAdjAmt(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <input
            required
            minLength={3}
            placeholder={t('parties.description')}
            value={adjReason}
            onChange={(e) => setAdjReason(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAdjOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={incOpen}
        onClose={() => setIncOpen(false)}
        title={t('finance.otherIncome')}
      >
        <form onSubmit={(e) => void handleOtherIncome(e)} className="space-y-3 text-xs">
          <input
            required
            type="number"
            min={1}
            step="0.01"
            placeholder={t('parties.amount')}
            value={incAmt}
            onChange={(e) => setIncAmt(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <input
            required
            minLength={3}
            placeholder={t('parties.description')}
            value={incDesc}
            onChange={(e) => setIncDesc(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIncOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={jeOpen} onClose={() => setJeOpen(false)} title={t('finance.postJournal')}>
        <form onSubmit={(e) => void handleManualJournal(e)} className="space-y-3 text-xs">
          <input
            required
            minLength={3}
            placeholder={t('parties.description')}
            value={jeDesc}
            onChange={(e) => setJeDesc(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <select
            value={jeDebitAcc}
            onChange={(e) => setJeDebitAcc(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          >
            {coa.map((a) => (
              <option key={a.id} value={a.id}>
                {t('finance.debit')}: {a.code} — {a.name}
              </option>
            ))}
          </select>
          <select
            value={jeCreditAcc}
            onChange={(e) => setJeCreditAcc(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          >
            {coa.map((a) => (
              <option key={a.id} value={a.id}>
                {t('finance.credit')}: {a.code} — {a.name}
              </option>
            ))}
          </select>
          <input
            required
            type="number"
            min={1}
            step="0.01"
            placeholder={t('parties.amount')}
            value={jeAmount}
            onChange={(e) => setJeAmount(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setJeOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
