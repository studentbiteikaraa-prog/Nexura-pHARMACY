import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { HrReportsDto, PayrollPolicyConfig, PayrollRecordDto } from '@pharmacy-erp/shared';
import {
  Banknote,
  Calculator,
  CheckCircle2,
  FileText,
  Lock,
  Printer,
  Settings2,
  ShieldAlert,
} from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { hrService } from '@/services/hrService';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

const PAY_METHODS = ['BANK_TRANSFER', 'CASH', 'MOBILE_WALLET', 'CARD'] as const;

export function PayrollPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [tab, setTab] = useState<'payroll' | 'reports'>('payroll');
  const [payrolls, setPayrolls] = useState<PayrollRecordDto[]>([]);
  const [reports, setReports] = useState<HrReportsDto | null>(null);
  const [loading, setLoading] = useState(true);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policy, setPolicy] = useState<PayrollPolicyConfig>({
    workingDaysBasis: 'FIXED_DAYS',
    standardWorkingDaysPerMonth: 26,
    absenceDeductionMode: 'PER_DAY_BASIC',
    absenceDeductionMultiplier: 1,
    halfDayDeductionFactor: 0.5,
    overtimeHourlyMultiplier: 1.5,
    defaultShiftStartTime: '09:00',
    lateGraceMinutes: 15,
  });

  const [payTarget, setPayTarget] = useState<PayrollRecordDto | null>(null);
  const [payMethod, setPayMethod] = useState<(typeof PAY_METHODS)[number]>('BANK_TRANSFER');
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');

  const [slipTarget, setSlipTarget] = useState<PayrollRecordDto | null>(null);

  const [corrTarget, setCorrTarget] = useState<PayrollRecordDto | null>(null);
  const [corrBonuses, setCorrBonuses] = useState('0');
  const [corrOtherDed, setCorrOtherDed] = useState('0');
  const [corrOtPay, setCorrOtPay] = useState('0');
  const [corrReason, setCorrReason] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pr, rep, pol] = await Promise.all([
        hrService.listPayrolls({ month }),
        hrService.getHrReports(month),
        hrService.getPayrollPolicy(),
      ]);
      setPayrolls(pr);
      setReports(rep);
      setPolicy(pol);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [month, pushToast, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleGenerateDraft = async () => {
    try {
      await hrService.generatePayroll({
        payrollMonth: month,
        idempotencyKey: crypto.randomUUID(),
      });
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleFinalizeMonth = async () => {
    try {
      await hrService.finalizePayroll({
        payrollMonth: month,
        idempotencyKey: crypto.randomUUID(),
      });
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleSavePolicy = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await hrService.updatePayrollPolicy(policy);
      setPolicyOpen(false);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const openPayModal = (pr: PayrollRecordDto) => {
    setPayTarget(pr);
    setPayMethod(pr.salaryPaymentMethod as (typeof PAY_METHODS)[number]);
    setPayAmount(String(pr.remainingPayable));
    setPayRef('');
  };

  const handlePaySalary = async (e: FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    try {
      await hrService.paySalary(payTarget.id, {
        paymentMethod: payMethod,
        amount: Number(payAmount),
        referenceNo: payRef || undefined,
        idempotencyKey: crypto.randomUUID(),
      });
      setPayTarget(null);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const openCorrection = (pr: PayrollRecordDto) => {
    setCorrTarget(pr);
    setCorrBonuses(String(pr.bonuses));
    setCorrOtherDed(String(pr.otherDeductions));
    setCorrOtPay(String(pr.overtimePay));
    setCorrReason('');
  };

  const handleLockedCorrection = async (e: FormEvent) => {
    e.preventDefault();
    if (!corrTarget) return;
    try {
      await hrService.authorizeLockedCorrection(corrTarget.id, {
        bonuses: Number(corrBonuses),
        otherDeductions: Number(corrOtherDed),
        overtimePay: Number(corrOtPay),
        reason: corrReason,
      });
      setCorrTarget(null);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const hasDrafts = payrolls.some((p) => p.status === 'DRAFT');

  const columns: DataTableColumn<PayrollRecordDto>[] = [
    {
      key: 'emp',
      header: t('hr.fullName'),
      render: (r) => (
        <div>
          <div className="font-semibold text-foreground">{r.employeeName}</div>
          <div className="text-[11px] text-muted-foreground">
            {r.empCode} · {r.designation}
          </div>
        </div>
      ),
    },
    {
      key: 'att',
      header: t('hr.monthlySummary'),
      render: (r) => (
        <span className="font-mono text-[11px]">
          P:{r.presentDays} A:{r.absentDays + r.unpaidLeaveDays} H:{r.halfDays} OT:{r.overtimeHours}
          h
        </span>
      ),
    },
    {
      key: 'gross',
      header: t('hr.grossSalary'),
      align: 'end',
      render: (r) => formatPKR(r.grossSalary, lang),
    },
    {
      key: 'ded',
      header: t('hr.otherDeductions'),
      align: 'end',
      render: (r) => formatPKR(r.totalDeductions, lang),
    },
    {
      key: 'net',
      header: t('hr.netPayable'),
      align: 'end',
      render: (r) => <strong>{formatPKR(r.netPayable, lang)}</strong>,
    },
    {
      key: 'rem',
      header: t('hr.remainingPayable'),
      align: 'end',
      render: (r) => (
        <span className={r.remainingPayable > 0 ? 'font-bold text-amber-700' : ''}>
          {formatPKR(r.remainingPayable, lang)}
        </span>
      ),
    },
    {
      key: 'st',
      header: t('hr.attendanceStatus'),
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <Badge
            variant={
              r.status === 'PAID' ? 'success' : r.status === 'FINALIZED' ? 'info' : 'warning'
            }
          >
            {r.status}
          </Badge>
          {r.isLocked && <Lock className="h-3 w-3 text-muted-foreground" />}
          {r.expenseId && <Badge variant="success">{t('hr.expensePosted')}</Badge>}
        </div>
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'end',
      render: (r) => (
        <div className="flex justify-end gap-1">
          <Button variant="outline" size="sm" onClick={() => setSlipTarget(r)}>
            <FileText className="h-3.5 w-3.5" />
          </Button>
          {(r.status === 'FINALIZED' || r.status === 'PAID') && r.remainingPayable > 0 && (
            <Button variant="secondary" size="sm" onClick={() => openPayModal(r)}>
              <Banknote className="h-3.5 w-3.5" />
              <span>{t('hr.recordSalaryPayment')}</span>
            </Button>
          )}
          {r.isLocked && (
            <Button variant="outline" size="sm" onClick={() => openCorrection(r)}>
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={tab === 'payroll' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('payroll')}
          >
            {t('hr.payrollTab')}
          </Button>
          <Button
            variant={tab === 'reports' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('reports')}
          >
            {t('hr.reportsTab')}
          </Button>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded border border-border px-2.5 py-1 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setPolicyOpen(true)}>
            <Settings2 className="h-3.5 w-3.5" />
            <span>{t('hr.payrollPolicy')}</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => void handleGenerateDraft()}>
            <Calculator className="h-3.5 w-3.5" />
            <span>{t('hr.generatePayroll')}</span>
          </Button>
          {hasDrafts && (
            <Button variant="secondary" size="sm" onClick={() => void handleFinalizeMonth()}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{t('hr.finalizeMonth')}</span>
            </Button>
          )}
        </div>
      </div>

      {tab === 'payroll' ? (
        <DataTable columns={columns} rows={payrolls} rowKey={(r) => r.id} loading={loading} />
      ) : (
        reports && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Card>
                <CardContent className="p-3">
                  <div className="text-[11px] text-muted-foreground">{t('hr.totalPayroll')}</div>
                  <div className="text-base font-bold text-primary">
                    {formatPKR(reports.monthlyPayrollTotal, lang)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3">
                  <div className="text-[11px] text-muted-foreground">{t('hr.paidAmount')}</div>
                  <div className="text-base font-bold text-emerald-700">
                    {formatPKR(reports.totalPaid, lang)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3">
                  <div className="text-[11px] text-muted-foreground">
                    {t('hr.outstandingSalaries')}
                  </div>
                  <div className="text-base font-bold text-amber-700">
                    {formatPKR(reports.totalOutstanding, lang)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3">
                  <div className="text-[11px] text-muted-foreground">
                    {t('hr.totalAbsenceDeductions')}
                  </div>
                  <div className="text-base font-bold">
                    {formatPKR(reports.totalAbsenceDeductions, lang)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3">
                  <div className="text-[11px] text-muted-foreground">{t('hr.totalOvertime')}</div>
                  <div className="text-base font-bold text-secondary">
                    {formatPKR(reports.totalOvertimePay, lang)}
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card>
                <CardContent className="p-4 text-xs">
                  <h3 className="mb-2 font-bold text-primary">{t('hr.outstandingSalaries')}</h3>
                  <table className="w-full">
                    <thead className="bg-muted/40 text-[11px] text-muted-foreground">
                      <tr>
                        <th className="p-2 text-start">{t('hr.fullName')}</th>
                        <th className="p-2 text-end">{t('hr.netPayable')}</th>
                        <th className="p-2 text-end">{t('hr.remainingPayable')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {reports.outstandingSalaries.map((o) => (
                        <tr key={o.payrollId}>
                          <td className="p-2">
                            {o.empCode} — {o.employeeName}
                          </td>
                          <td className="p-2 text-end">{formatPKR(o.netPayable, lang)}</td>
                          <td className="p-2 text-end font-bold text-amber-700">
                            {formatPKR(o.remainingPayable, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4 text-xs">
                  <h3 className="mb-2 font-bold text-primary">{t('hr.paymentHistory')}</h3>
                  <table className="w-full">
                    <thead className="bg-muted/40 text-[11px] text-muted-foreground">
                      <tr>
                        <th className="p-2 text-start">{t('hr.fullName')}</th>
                        <th className="p-2 text-start">{t('hr.paymentMethod')}</th>
                        <th className="p-2 text-end">{t('parties.amount')}</th>
                        <th className="p-2 text-end">{t('parties.entryDate')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {reports.paymentHistory.map((ph) => (
                        <tr key={ph.paymentId}>
                          <td className="p-2">{ph.employeeName}</td>
                          <td className="p-2">{ph.paymentMethod}</td>
                          <td className="p-2 text-end font-semibold">
                            {formatPKR(ph.amount, lang)}
                          </td>
                          <td className="p-2 text-end">{formatDisplayDate(ph.paidAt, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </div>
          </div>
        )
      )}

      <ModalDialog
        open={policyOpen}
        onClose={() => setPolicyOpen(false)}
        title={t('hr.payrollPolicy')}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSavePolicy(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.workingDaysBasis')}</span>
              <select
                value={policy.workingDaysBasis}
                onChange={(e) =>
                  setPolicy({
                    ...policy,
                    workingDaysBasis: e.target.value as 'FIXED_DAYS' | 'CALENDAR_MONTH_DAYS',
                  })
                }
                className="w-full rounded border border-border px-2.5 py-1.5"
              >
                <option value="FIXED_DAYS">FIXED_DAYS</option>
                <option value="CALENDAR_MONTH_DAYS">CALENDAR_MONTH_DAYS</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.standardWorkingDays')}</span>
              <input
                type="number"
                min={20}
                max={31}
                value={policy.standardWorkingDaysPerMonth}
                onChange={(e) =>
                  setPolicy({ ...policy, standardWorkingDaysPerMonth: Number(e.target.value) })
                }
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.absenceMode')}</span>
              <select
                value={policy.absenceDeductionMode}
                onChange={(e) =>
                  setPolicy({
                    ...policy,
                    absenceDeductionMode: e.target
                      .value as PayrollPolicyConfig['absenceDeductionMode'],
                  })
                }
                className="w-full rounded border border-border px-2.5 py-1.5"
              >
                <option value="PER_DAY_BASIC">PER_DAY_BASIC</option>
                <option value="PER_DAY_GROSS">PER_DAY_GROSS</option>
                <option value="MULTIPLIER">MULTIPLIER</option>
                <option value="NONE">NONE</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.halfDayFactor')}</span>
              <input
                type="number"
                step="0.1"
                min={0}
                max={1}
                value={policy.halfDayDeductionFactor}
                onChange={(e) =>
                  setPolicy({ ...policy, halfDayDeductionFactor: Number(e.target.value) })
                }
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.otMultiplier')}</span>
              <input
                type="number"
                step="0.1"
                min={1}
                max={4}
                value={policy.overtimeHourlyMultiplier}
                onChange={(e) =>
                  setPolicy({ ...policy, overtimeHourlyMultiplier: Number(e.target.value) })
                }
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.shiftStartTime')}</span>
              <input
                type="time"
                value={policy.defaultShiftStartTime}
                onChange={(e) => setPolicy({ ...policy, defaultShiftStartTime: e.target.value })}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPolicyOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('confirm')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={payTarget ? `${t('hr.recordSalaryPayment')} — ${payTarget.employeeName}` : ''}
      >
        {payTarget && (
          <form onSubmit={(e) => void handlePaySalary(e)} className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="text-muted-foreground">{t('hr.paymentMethod')}</span>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as (typeof PAY_METHODS)[number])}
                className="w-full rounded border border-border px-2.5 py-1.5"
              >
                {PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">{t('parties.amount')}</span>
              <input
                required
                type="number"
                step="0.01"
                min={1}
                max={payTarget.remainingPayable}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">{t('parties.referenceNo')}</span>
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setPayTarget(null)}>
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
        open={Boolean(corrTarget)}
        onClose={() => setCorrTarget(null)}
        title={corrTarget ? `${t('hr.lockedCorrection')} — ${corrTarget.employeeName}` : ''}
      >
        {corrTarget && (
          <form onSubmit={(e) => void handleLockedCorrection(e)} className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-muted-foreground">{t('hr.bonuses')}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={corrBonuses}
                  onChange={(e) => setCorrBonuses(e.target.value)}
                  className="w-full rounded border border-border px-2 py-1"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted-foreground">{t('hr.overtimePay')}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={corrOtPay}
                  onChange={(e) => setCorrOtPay(e.target.value)}
                  className="w-full rounded border border-border px-2 py-1"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted-foreground">{t('hr.otherDeductions')}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={corrOtherDed}
                  onChange={(e) => setCorrOtherDed(e.target.value)}
                  className="w-full rounded border border-border px-2 py-1"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-muted-foreground">{t('hr.correctionReason')}</span>
              <input
                required
                minLength={5}
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCorrTarget(null)}>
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
        open={Boolean(slipTarget)}
        onClose={() => setSlipTarget(null)}
        title={t('hr.salarySlip')}
        maxWidthClass="max-w-2xl"
      >
        {slipTarget && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <div className="text-sm font-bold text-primary">{t('appTitle')}</div>
                <div className="text-muted-foreground">
                  {slipTarget.employeeName} ({slipTarget.empCode}) · {slipTarget.designation}
                </div>
              </div>
              <div className="text-end">
                <div className="font-semibold">
                  {t('hr.payrollMonth')}: {slipTarget.payrollMonth}
                </div>
                <Badge variant={slipTarget.status === 'PAID' ? 'success' : 'info'}>
                  {slipTarget.status}
                </Badge>
              </div>
            </div>

            <div className="divide-y rounded border border-border">
              {slipTarget.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between px-3 py-2">
                  <span>
                    <Badge variant={item.itemType === 'EARNING' ? 'success' : 'warning'}>
                      {item.itemType}
                    </Badge>{' '}
                    {item.description}
                  </span>
                  <strong className={item.itemType === 'DEDUCTION' ? 'text-red-600' : ''}>
                    {item.itemType === 'DEDUCTION' ? '-' : ''}
                    {formatPKR(item.amount, lang)}
                  </strong>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between rounded bg-muted/30 p-3 font-bold">
              <span>{t('hr.netPayable')}</span>
              <span className="text-base text-primary">
                {formatPKR(slipTarget.netPayable, lang)}
              </span>
            </div>

            <div className="flex justify-end gap-2 print:hidden">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                <span>{t('hr.printSlip')}</span>
              </Button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
