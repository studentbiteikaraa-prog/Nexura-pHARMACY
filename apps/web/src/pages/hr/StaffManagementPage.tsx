import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { EmployeeDto, SalaryAdvanceDto } from '@pharmacy-erp/shared';
import { Banknote, Edit3, Plus, Search } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { hrService } from '@/services/hrService';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

const EMP_STATUSES = ['ACTIVE', 'ON_PROBATION', 'ON_LEAVE', 'RESIGNED', 'TERMINATED'] as const;
const PAY_METHODS = ['BANK_TRANSFER', 'CASH', 'MOBILE_WALLET', 'CARD'] as const;

export function StaffManagementPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const [employees, setEmployees] = useState<EmployeeDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeDto | null>(null);
  const [empCode, setEmpCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [cnic, setCnic] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [designation, setDesignation] = useState('');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().slice(0, 10));
  const [salaryPaymentMethod, setSalaryPaymentMethod] =
    useState<(typeof PAY_METHODS)[number]>('BANK_TRANSFER');
  const [employmentStatus, setEmploymentStatus] = useState<(typeof EMP_STATUSES)[number]>('ACTIVE');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [basicSalary, setBasicSalary] = useState('45000');
  const [houseAllowance, setHouseAllowance] = useState('0');
  const [medicalAllowance, setMedicalAllowance] = useState('0');
  const [transportAllowance, setTransportAllowance] = useState('0');
  const [fixedDeductions, setFixedDeductions] = useState('0');
  const [overtimeRate, setOvertimeRate] = useState('0');

  const [advEmp, setAdvEmp] = useState<EmployeeDto | null>(null);
  const [advances, setAdvances] = useState<SalaryAdvanceDto[]>([]);
  const [advAmount, setAdvAmount] = useState('');
  const [advMonthly, setAdvMonthly] = useState('');
  const [advMethod, setAdvMethod] = useState<(typeof PAY_METHODS)[number]>('CASH');
  const [advNotes, setAdvNotes] = useState('');
  const [repayAmounts, setRepayAmounts] = useState<Record<string, string>>({});

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      setEmployees(await hrService.listEmployees(search));
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast, search, t]);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  const openCreate = () => {
    setEditing(null);
    setEmpCode(`EMP-${String(employees.length + 1).padStart(3, '0')}`);
    setFullName('');
    setCnic('');
    setPhone('');
    setAddress('');
    setDesignation('');
    setJoiningDate(new Date().toISOString().slice(0, 10));
    setSalaryPaymentMethod('BANK_TRANSFER');
    setEmploymentStatus('ACTIVE');
    setEmergencyContactName('');
    setEmergencyContactPhone('');
    setBasicSalary('45000');
    setHouseAllowance('0');
    setMedicalAllowance('0');
    setTransportAllowance('0');
    setFixedDeductions('0');
    setOvertimeRate('0');
    setFormOpen(true);
  };

  const openEdit = (emp: EmployeeDto) => {
    setEditing(emp);
    setEmpCode(emp.empCode);
    setFullName(emp.fullName);
    setCnic(emp.cnic ?? '');
    setPhone(emp.phone);
    setAddress(emp.address ?? '');
    setDesignation(emp.designation);
    setJoiningDate(emp.joiningDate);
    setSalaryPaymentMethod(emp.salaryPaymentMethod as (typeof PAY_METHODS)[number]);
    setEmploymentStatus(emp.employmentStatus as (typeof EMP_STATUSES)[number]);
    setEmergencyContactName(emp.emergencyContactName ?? '');
    setEmergencyContactPhone(emp.emergencyContactPhone ?? '');
    setBasicSalary(String(emp.basicSalary));
    setHouseAllowance(String(emp.houseAllowance));
    setMedicalAllowance(String(emp.medicalAllowance));
    setTransportAllowance(String(emp.transportAllowance));
    setFixedDeductions(String(emp.fixedDeductions));
    setOvertimeRate(String(emp.overtimeRate));
    setFormOpen(true);
  };

  const handleSaveEmployee = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        empCode,
        fullName,
        cnic: cnic || null,
        phone,
        address: address || null,
        designation,
        joiningDate,
        salaryPaymentMethod,
        employmentStatus,
        emergencyContactName: emergencyContactName || null,
        emergencyContactPhone: emergencyContactPhone || null,
        basicSalary: Number(basicSalary || 0),
        houseAllowance: Number(houseAllowance || 0),
        medicalAllowance: Number(medicalAllowance || 0),
        transportAllowance: Number(transportAllowance || 0),
        fixedDeductions: Number(fixedDeductions || 0),
        overtimeRate: Number(overtimeRate || 0),
      };
      if (editing) {
        await hrService.updateEmployee(editing.id, payload);
      } else {
        await hrService.createEmployee(payload);
      }
      setFormOpen(false);
      pushToast(t('common.previewToast'), 'success');
      await loadEmployees();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const openAdvances = async (emp: EmployeeDto) => {
    setAdvEmp(emp);
    setAdvAmount('');
    setAdvMonthly('');
    setAdvNotes('');
    try {
      setAdvances(await hrService.listAdvances(emp.id));
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleIssueAdvance = async (e: FormEvent) => {
    e.preventDefault();
    if (!advEmp) return;
    try {
      await hrService.issueAdvance({
        employeeId: advEmp.id,
        amount: Number(advAmount),
        monthlyDeduction: Number(advMonthly),
        paymentMethod: advMethod,
        notes: advNotes || null,
        idempotencyKey: crypto.randomUUID(),
      });
      setAdvAmount('');
      setAdvMonthly('');
      setAdvNotes('');
      pushToast(t('common.previewToast'), 'success');
      setAdvances(await hrService.listAdvances(advEmp.id));
      await loadEmployees();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleRepayAdvance = async (advId: string) => {
    if (!advEmp) return;
    const amt = Number(repayAmounts[advId] || 0);
    if (amt <= 0) return;
    try {
      await hrService.repayAdvance(advId, {
        amount: amt,
        paymentMethod: 'CASH',
        idempotencyKey: crypto.randomUUID(),
      });
      setRepayAmounts((prev) => ({ ...prev, [advId]: '' }));
      pushToast(t('common.previewToast'), 'success');
      setAdvances(await hrService.listAdvances(advEmp.id));
      await loadEmployees();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const columns: DataTableColumn<EmployeeDto>[] = [
    {
      key: 'code',
      header: t('hr.empCode'),
      render: (r) => <span className="font-mono">{r.empCode}</span>,
    },
    {
      key: 'name',
      header: t('hr.fullName'),
      render: (r) => (
        <div>
          <div className="font-semibold text-foreground">{r.fullName}</div>
          <div className="text-[11px] text-muted-foreground">{r.designation}</div>
        </div>
      ),
    },
    { key: 'phone', header: t('hr.phone'), render: (r) => r.phone },
    {
      key: 'join',
      header: t('hr.joiningDate'),
      render: (r) => formatDisplayDate(r.joiningDate, lang),
    },
    {
      key: 'basic',
      header: t('hr.basicSalary'),
      align: 'end',
      render: (r) => formatPKR(r.basicSalary, lang),
    },
    { key: 'method', header: t('hr.paymentMethod'), render: (r) => r.salaryPaymentMethod },
    {
      key: 'adv',
      header: t('hr.remainingAdvance'),
      align: 'end',
      render: (r) => (
        <span className={r.outstandingAdvance > 0 ? 'font-bold text-amber-700' : ''}>
          {formatPKR(r.outstandingAdvance, lang)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('hr.employmentStatus'),
      render: (r) => (
        <Badge variant={r.isActive ? 'success' : 'warning'}>{r.employmentStatus}</Badge>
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
          <Button variant="secondary" size="sm" onClick={() => void openAdvances(r)}>
            <Banknote className="h-3.5 w-3.5" />
            <span>{t('hr.advances')}</span>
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
          <span>{t('hr.addEmployee')}</span>
        </Button>
      </div>

      <DataTable columns={columns} rows={employees} rowKey={(r) => r.id} loading={loading} />

      <ModalDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? t('hr.editEmployee') : t('hr.addEmployee')}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={(e) => void handleSaveEmployee(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.empCode')}</span>
              <input
                required
                disabled={Boolean(editing)}
                value={empCode}
                onChange={(e) => setEmpCode(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.fullName')}</span>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.designation')}</span>
              <input
                required
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.phone')}</span>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.cnic')}</span>
              <input
                value={cnic}
                onChange={(e) => setCnic(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.joiningDate')}</span>
              <input
                required
                type="date"
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.paymentMethod')}</span>
              <select
                value={salaryPaymentMethod}
                onChange={(e) =>
                  setSalaryPaymentMethod(e.target.value as (typeof PAY_METHODS)[number])
                }
                className="w-full rounded border border-border px-2.5 py-1.5"
              >
                {PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.employmentStatus')}</span>
              <select
                value={employmentStatus}
                onChange={(e) =>
                  setEmploymentStatus(e.target.value as (typeof EMP_STATUSES)[number])
                }
                className="w-full rounded border border-border px-2.5 py-1.5"
              >
                {EMP_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.emergencyName')}</span>
              <input
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.emergencyPhone')}</span>
              <input
                value={emergencyContactPhone}
                onChange={(e) => setEmergencyContactPhone(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="col-span-1 space-y-1 sm:col-span-2">
              <span className="text-muted-foreground">{t('hr.address')}</span>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded border border-border bg-muted/20 p-3 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="font-semibold text-foreground">{t('hr.basicSalary')}</span>
              <input
                required
                type="number"
                min={0}
                step="0.01"
                value={basicSalary}
                onChange={(e) => setBasicSalary(e.target.value)}
                className="w-full rounded border border-border bg-white px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.houseAllowance')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={houseAllowance}
                onChange={(e) => setHouseAllowance(e.target.value)}
                className="w-full rounded border border-border bg-white px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.medicalAllowance')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={medicalAllowance}
                onChange={(e) => setMedicalAllowance(e.target.value)}
                className="w-full rounded border border-border bg-white px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.transportAllowance')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={transportAllowance}
                onChange={(e) => setTransportAllowance(e.target.value)}
                className="w-full rounded border border-border bg-white px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.fixedDeductions')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={fixedDeductions}
                onChange={(e) => setFixedDeductions(e.target.value)}
                className="w-full rounded border border-border bg-white px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.overtimeRate')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={overtimeRate}
                onChange={(e) => setOvertimeRate(e.target.value)}
                className="w-full rounded border border-border bg-white px-2.5 py-1.5"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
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
        open={Boolean(advEmp)}
        onClose={() => setAdvEmp(null)}
        title={advEmp ? `${t('hr.advances')} — ${advEmp.fullName}` : t('hr.advances')}
        maxWidthClass="max-w-3xl"
      >
        {advEmp && (
          <div className="space-y-4 text-xs">
            <form
              onSubmit={(e) => void handleIssueAdvance(e)}
              className="grid grid-cols-2 items-end gap-2 rounded border border-border bg-muted/20 p-3 sm:grid-cols-5"
            >
              <label className="space-y-1">
                <span className="text-muted-foreground">{t('hr.advanceAmount')}</span>
                <input
                  required
                  type="number"
                  min={1}
                  step="0.01"
                  value={advAmount}
                  onChange={(e) => setAdvAmount(e.target.value)}
                  className="w-full rounded border border-border bg-white px-2 py-1"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted-foreground">{t('hr.monthlyDeduction')}</span>
                <input
                  required
                  type="number"
                  min={1}
                  step="0.01"
                  value={advMonthly}
                  onChange={(e) => setAdvMonthly(e.target.value)}
                  className="w-full rounded border border-border bg-white px-2 py-1"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted-foreground">{t('hr.paymentMethod')}</span>
                <select
                  value={advMethod}
                  onChange={(e) => setAdvMethod(e.target.value as (typeof PAY_METHODS)[number])}
                  className="w-full rounded border border-border bg-white px-2 py-1"
                >
                  {PAY_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-muted-foreground">{t('parties.description')}</span>
                <input
                  value={advNotes}
                  onChange={(e) => setAdvNotes(e.target.value)}
                  className="w-full rounded border border-border bg-white px-2 py-1"
                />
              </label>
              <Button type="submit" variant="secondary" size="sm">
                {t('hr.issueAdvance')}
              </Button>
            </form>

            <table className="w-full">
              <thead className="bg-muted/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="p-2 text-start">{t('parties.entryDate')}</th>
                  <th className="p-2 text-end">{t('hr.advanceAmount')}</th>
                  <th className="p-2 text-end">{t('hr.monthlyDeduction')}</th>
                  <th className="p-2 text-end">{t('hr.recoveredAmount')}</th>
                  <th className="p-2 text-end">{t('hr.remainingAdvance')}</th>
                  <th className="p-2 text-start">{t('hr.attendanceStatus')}</th>
                  <th className="p-2 text-end">{t('hr.repayAdvance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {advances.map((a) => (
                  <tr key={a.id}>
                    <td className="p-2">{formatDisplayDate(a.issuedAt, lang)}</td>
                    <td className="p-2 text-end">{formatPKR(a.amount, lang)}</td>
                    <td className="p-2 text-end">{formatPKR(a.monthlyDeduction, lang)}</td>
                    <td className="p-2 text-end">{formatPKR(a.recoveredAmount, lang)}</td>
                    <td className="p-2 text-end font-bold">
                      {formatPKR(a.remainingBalance, lang)}
                    </td>
                    <td className="p-2">
                      <Badge variant={a.status === 'ACTIVE' ? 'warning' : 'success'}>
                        {a.status}
                      </Badge>
                    </td>
                    <td className="p-2 text-end">
                      {a.status === 'ACTIVE' && (
                        <div className="flex justify-end gap-1">
                          <input
                            type="number"
                            min={1}
                            max={a.remainingBalance}
                            value={repayAmounts[a.id] ?? ''}
                            onChange={(e) =>
                              setRepayAmounts((prev) => ({ ...prev, [a.id]: e.target.value }))
                            }
                            className="w-20 rounded border border-border px-1.5 py-0.5 text-end"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleRepayAdvance(a.id)}
                          >
                            {t('hr.repayAdvance')}
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
