import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  CashAccountDto,
  ExpenseCategoryDto,
  ExpenseDto,
  RecurringExpenseDto,
} from '@pharmacy-erp/shared';
import { CalendarSync, Check, Plus, X } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DateRangePresets } from '@/components/shared/DateRangePresets';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { financeService } from '@/services/financeService';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

const PAY_METHODS = ['CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_WALLET'] as const;
const EXP_TYPES = ['DAILY', 'MONTHLY', 'ONE_TIME'] as const;
const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;

export function ExpensesPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [tab, setTab] = useState<'expenses' | 'recurring' | 'categories'>('expenses');
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [categories, setCategories] = useState<ExpenseCategoryDto[]>([]);
  const [recurring, setRecurring] = useState<RecurringExpenseDto[]>([]);
  const [accounts, setAccounts] = useState<CashAccountDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [expOpen, setExpOpen] = useState(false);
  const [expCatId, setExpCatId] = useState('');
  const [expAccId, setExpAccId] = useState('');
  const [expType, setExpType] = useState<(typeof EXP_TYPES)[number]>('ONE_TIME');
  const [expMethod, setExpMethod] = useState<(typeof PAY_METHODS)[number]>('CASH');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(today);
  const [expDesc, setExpDesc] = useState('');
  const [expReceipt, setExpReceipt] = useState('');
  const [expStatus, setExpStatus] = useState<'APPROVED' | 'PENDING'>('APPROVED');

  const [recOpen, setRecOpen] = useState(false);
  const [recCatId, setRecCatId] = useState('');
  const [recTitle, setRecTitle] = useState('');
  const [recDesc, setRecDesc] = useState('');
  const [recMethod, setRecMethod] = useState<(typeof PAY_METHODS)[number]>('CASH');
  const [recAmount, setRecAmount] = useState('');
  const [recFreq, setRecFreq] = useState<(typeof FREQUENCIES)[number]>('MONTHLY');
  const [recNextDue, setRecNextDue] = useState(today);

  const [catOpen, setCatOpen] = useState(false);
  const [catCode, setCatCode] = useState('');
  const [catName, setCatName] = useState('');
  const [catNameUr, setCatNameUr] = useState('');

  const nonPayrollCategories = categories.filter((c) => c.code !== 'PAYROLL');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [expList, catList, recList, accList] = await Promise.all([
        financeService.listExpenses({
          from,
          to,
          categoryId: catFilter,
          approvalStatus: statusFilter,
        }),
        financeService.listExpenseCategories(),
        financeService.listRecurringExpenses(),
        financeService.listCashAccounts(),
      ]);
      setExpenses(expList);
      setCategories(catList);
      setRecurring(recList);
      setAccounts(accList);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [catFilter, from, pushToast, statusFilter, t, to]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCreateExpense = () => {
    setExpCatId(nonPayrollCategories[0]?.id ?? '');
    setExpAccId('');
    setExpType('ONE_TIME');
    setExpMethod('CASH');
    setExpAmount('');
    setExpDate(today);
    setExpDesc('');
    setExpReceipt('');
    setExpStatus('APPROVED');
    setExpOpen(true);
  };

  const handleCreateExpense = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await financeService.createExpense({
        categoryId: expCatId,
        cashAccountId: expAccId || null,
        expenseType: expType,
        paymentMethod: expMethod,
        amount: Number(expAmount),
        expenseDate: expDate,
        description: expDesc,
        receiptUrl: expReceipt || null,
        approvalStatus: expStatus,
        idempotencyKey: crypto.randomUUID(),
      });
      setExpOpen(false);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleApproveExpense = async (id: string, action: 'APPROVED' | 'REJECTED') => {
    try {
      await financeService.approveExpense(id, { action });
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleCreateRecurring = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await financeService.createRecurringExpense({
        categoryId: recCatId || nonPayrollCategories[0]?.id || '',
        title: recTitle,
        description: recDesc || null,
        paymentMethod: recMethod,
        amount: Number(recAmount),
        frequency: recFreq,
        nextDueDate: recNextDue,
      });
      setRecOpen(false);
      setRecTitle('');
      setRecDesc('');
      setRecAmount('');
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleGenerateDue = async () => {
    try {
      await financeService.generateDueRecurring(today);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await financeService.createExpenseCategory({
        code: catCode,
        name: catName,
        nameUr: catNameUr || null,
      });
      setCatOpen(false);
      setCatCode('');
      setCatName('');
      setCatNameUr('');
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const expenseColumns: DataTableColumn<ExpenseDto>[] = [
    {
      key: 'date',
      header: t('parties.entryDate'),
      render: (r) => formatDisplayDate(r.expenseDate, lang),
    },
    {
      key: 'cat',
      header: t('finance.category'),
      render: (r) => (
        <div>
          <div className="font-semibold text-foreground">{r.categoryName}</div>
          <div className="text-[11px] text-muted-foreground">{r.expenseType}</div>
        </div>
      ),
    },
    { key: 'desc', header: t('parties.description'), render: (r) => r.description },
    {
      key: 'method',
      header: t('parties.paymentMethod'),
      render: (r) => r.cashAccountName ?? r.paymentMethod,
    },
    {
      key: 'amt',
      header: t('parties.amount'),
      align: 'end',
      render: (r) => <strong>{formatPKR(r.amount, lang)}</strong>,
    },
    {
      key: 'status',
      header: t('finance.approvalStatus'),
      render: (r) => (
        <Badge
          variant={
            r.approvalStatus === 'APPROVED'
              ? 'success'
              : r.approvalStatus === 'REJECTED'
                ? 'danger'
                : 'warning'
          }
        >
          {r.approvalStatus}
        </Badge>
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'end',
      render: (r) =>
        r.approvalStatus === 'PENDING' ? (
          <div className="flex justify-end gap-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleApproveExpense(r.id, 'APPROVED')}
            >
              <Check className="h-3.5 w-3.5" />
              <span>{t('finance.approvePay')}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleApproveExpense(r.id, 'REJECTED')}
            >
              <X className="h-3.5 w-3.5 text-red-600" />
            </Button>
          </div>
        ) : null,
    },
  ];

  const recurringColumns: DataTableColumn<RecurringExpenseDto>[] = [
    { key: 'title', header: t('finance.scheduleTitle'), render: (r) => r.title },
    { key: 'cat', header: t('finance.category'), render: (r) => r.categoryName },
    {
      key: 'freq',
      header: t('finance.frequency'),
      render: (r) => <Badge variant="info">{r.frequency}</Badge>,
    },
    {
      key: 'due',
      header: t('finance.nextDueDate'),
      render: (r) => formatDisplayDate(r.nextDueDate, lang),
    },
    { key: 'method', header: t('parties.paymentMethod'), render: (r) => r.paymentMethod },
    {
      key: 'amt',
      header: t('parties.amount'),
      align: 'end',
      render: (r) => formatPKR(r.amount, lang),
    },
  ];

  const categoryColumns: DataTableColumn<ExpenseCategoryDto>[] = [
    {
      key: 'code',
      header: t('finance.accountCode'),
      render: (r) => <span className="font-mono">{r.code}</span>,
    },
    { key: 'name', header: t('finance.category'), render: (r) => r.name },
    { key: 'ur', header: t('categoriesPage.categoryNameUr'), render: (r) => r.nameUr ?? '-' },
    {
      key: 'sys',
      header: t('finance.expenseType'),
      render: (r) => (
        <Badge variant={r.isSystem ? 'info' : 'success'}>{r.isSystem ? 'SYSTEM' : 'CUSTOM'}</Badge>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={tab === 'expenses' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('expenses')}
          >
            {t('finance.tabExpenses')}
          </Button>
          <Button
            variant={tab === 'recurring' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('recurring')}
          >
            {t('finance.tabRecurring')}
          </Button>
          <Button
            variant={tab === 'categories' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('categories')}
          >
            {t('finance.tabCategories')}
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          {tab === 'expenses' && (
            <Button variant="secondary" size="sm" onClick={openCreateExpense}>
              <Plus className="h-3.5 w-3.5" />
              <span>{t('finance.addExpense')}</span>
            </Button>
          )}
          {tab === 'recurring' && (
            <>
              <Button variant="outline" size="sm" onClick={() => void handleGenerateDue()}>
                <CalendarSync className="h-3.5 w-3.5" />
                <span>{t('finance.generateDue')}</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setRecCatId(nonPayrollCategories[0]?.id ?? '');
                  setRecOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('finance.addRecurring')}</span>
              </Button>
            </>
          )}
          {tab === 'categories' && (
            <Button variant="secondary" size="sm" onClick={() => setCatOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              <span>{t('finance.addCategory')}</span>
            </Button>
          )}
        </div>
      </div>

      {tab === 'expenses' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white p-3">
          <DateRangePresets
            from={from}
            to={to}
            onChange={(f, tVal) => {
              setFrom(f);
              setTo(tVal);
            }}
          />
          <div className="flex gap-2 text-xs">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded border border-border px-2 py-1"
            >
              <option value="ALL">{t('inventory.allCategories')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded border border-border px-2 py-1"
            >
              <option value="ALL">{t('purchases.allStatuses')}</option>
              <option value="APPROVED">APPROVED</option>
              <option value="PENDING">PENDING</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </div>
        </div>
      )}

      {tab === 'expenses' && (
        <DataTable
          columns={expenseColumns}
          rows={expenses}
          rowKey={(r) => r.id}
          loading={loading}
        />
      )}
      {tab === 'recurring' && (
        <DataTable
          columns={recurringColumns}
          rows={recurring}
          rowKey={(r) => r.id}
          loading={loading}
        />
      )}
      {tab === 'categories' && (
        <DataTable
          columns={categoryColumns}
          rows={categories}
          rowKey={(r) => r.id}
          loading={loading}
        />
      )}

      <ModalDialog open={expOpen} onClose={() => setExpOpen(false)} title={t('finance.addExpense')}>
        <form onSubmit={(e) => void handleCreateExpense(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('finance.category')}</span>
              <select
                required
                value={expCatId}
                onChange={(e) => setExpCatId(e.target.value)}
                className="w-full rounded border border-border px-2 py-1.5"
              >
                {nonPayrollCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('finance.expenseType')}</span>
              <select
                value={expType}
                onChange={(e) => setExpType(e.target.value as (typeof EXP_TYPES)[number])}
                className="w-full rounded border border-border px-2 py-1.5"
              >
                {EXP_TYPES.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('parties.amount')}</span>
              <input
                required
                type="number"
                step="0.01"
                min={1}
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="w-full rounded border border-border px-2 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('parties.entryDate')}</span>
              <input
                required
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full rounded border border-border px-2 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('parties.paymentMethod')}</span>
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as (typeof PAY_METHODS)[number])}
                className="w-full rounded border border-border px-2 py-1.5"
              >
                {PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('finance.approvalStatus')}</span>
              <select
                value={expStatus}
                onChange={(e) => setExpStatus(e.target.value as 'APPROVED' | 'PENDING')}
                className="w-full rounded border border-border px-2 py-1.5"
              >
                <option value="APPROVED">APPROVED</option>
                <option value="PENDING">PENDING</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-muted-foreground">{t('finance.accountName')}</span>
            <select
              value={expAccId}
              onChange={(e) => setExpAccId(e.target.value)}
              className="w-full rounded border border-border px-2 py-1.5"
            >
              <option value="">{t('parties.paymentMethod')}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatPKR(a.currentBalance, lang)})
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">{t('parties.description')}</span>
            <input
              required
              minLength={3}
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              className="w-full rounded border border-border px-2 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">{t('finance.receiptRef')}</span>
            <input
              value={expReceipt}
              onChange={(e) => setExpReceipt(e.target.value)}
              className="w-full rounded border border-border px-2 py-1.5"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setExpOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={recOpen}
        onClose={() => setRecOpen(false)}
        title={t('finance.addRecurring')}
      >
        <form onSubmit={(e) => void handleCreateRecurring(e)} className="space-y-3 text-xs">
          <input
            required
            placeholder={t('finance.scheduleTitle')}
            value={recTitle}
            onChange={(e) => setRecTitle(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={recCatId}
              onChange={(e) => setRecCatId(e.target.value)}
              className="rounded border border-border px-2 py-1.5"
            >
              {nonPayrollCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={recFreq}
              onChange={(e) => setRecFreq(e.target.value as (typeof FREQUENCIES)[number])}
              className="rounded border border-border px-2 py-1.5"
            >
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <input
              required
              type="number"
              min={1}
              step="0.01"
              placeholder={t('parties.amount')}
              value={recAmount}
              onChange={(e) => setRecAmount(e.target.value)}
              className="rounded border border-border px-2 py-1.5"
            />
            <input
              required
              type="date"
              value={recNextDue}
              onChange={(e) => setRecNextDue(e.target.value)}
              className="rounded border border-border px-2 py-1.5"
            />
          </div>
          <select
            value={recMethod}
            onChange={(e) => setRecMethod(e.target.value as (typeof PAY_METHODS)[number])}
            className="w-full rounded border border-border px-2 py-1.5"
          >
            {PAY_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <input
            placeholder={t('parties.description')}
            value={recDesc}
            onChange={(e) => setRecDesc(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setRecOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={catOpen}
        onClose={() => setCatOpen(false)}
        title={t('finance.addCategory')}
      >
        <form onSubmit={(e) => void handleCreateCategory(e)} className="space-y-3 text-xs">
          <input
            required
            placeholder={t('finance.accountCode')}
            value={catCode}
            onChange={(e) => setCatCode(e.target.value.toUpperCase())}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <input
            required
            placeholder={t('finance.category')}
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <input
            placeholder={t('categoriesPage.categoryNameUr')}
            value={catNameUr}
            onChange={(e) => setCatNameUr(e.target.value)}
            className="w-full rounded border border-border px-2.5 py-1.5"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setCatOpen(false)}>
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
