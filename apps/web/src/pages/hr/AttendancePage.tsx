import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  AttendanceDashboardDto,
  AttendanceRecordDto,
  EmployeeDto,
} from '@pharmacy-erp/shared';
import { CalendarCheck2, History, Plus } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { hrService } from '@/services/hrService';
import { formatDisplayDate } from '@/utils/date';

const ATTENDANCE_STATUSES = [
  'PRESENT',
  'ABSENT',
  'HALF_DAY',
  'PAID_LEAVE',
  'UNPAID_LEAVE',
  'WEEKLY_OFF',
  'HOLIDAY',
  'LATE',
] as const;

export function AttendancePage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7));
  const [tab, setTab] = useState<'today' | 'monthly'>('today');
  const [dashboard, setDashboard] = useState<AttendanceDashboardDto | null>(null);
  const [employees, setEmployees] = useState<EmployeeDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [markOpen, setMarkOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [workDate, setWorkDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<(typeof ATTENDANCE_STATUSES)[number]>('PRESENT');
  const [checkInTime, setCheckInTime] = useState('09:00');
  const [checkOutTime, setCheckOutTime] = useState('17:00');
  const [overtimeHours, setOvertimeHours] = useState('0');
  const [notes, setNotes] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyName, setHistoryName] = useState('');
  const [historyRows, setHistoryRows] = useState<AttendanceRecordDto[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dash, empList] = await Promise.all([
        hrService.getAttendanceDashboard(selectedDate, selectedMonth),
        hrService.listEmployees(),
      ]);
      setDashboard(dash);
      setEmployees(empList);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast, selectedDate, selectedMonth, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openMarkModal = (rec?: AttendanceRecordDto) => {
    setEmployeeId(rec?.employeeId ?? employees[0]?.id ?? '');
    setWorkDate(rec?.workDate ?? selectedDate);
    setStatus((rec?.status as (typeof ATTENDANCE_STATUSES)[number]) ?? 'PRESENT');
    setCheckInTime(rec?.checkIn ? rec.checkIn.slice(11, 16) : '09:00');
    setCheckOutTime(rec?.checkOut ? rec.checkOut.slice(11, 16) : '17:00');
    setOvertimeHours(String(rec?.overtimeHours ?? 0));
    setNotes(rec?.notes ?? '');
    setCorrectionReason('');
    setMarkOpen(true);
  };

  const handleMarkAttendance = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const useTimes = status === 'PRESENT' || status === 'LATE' || status === 'HALF_DAY';
      await hrService.markAttendance({
        employeeId,
        workDate,
        status,
        checkIn: useTimes && checkInTime ? `${workDate}T${checkInTime}:00.000Z` : null,
        checkOut: useTimes && checkOutTime ? `${workDate}T${checkOutTime}:00.000Z` : null,
        overtimeHours: Number(overtimeHours || 0),
        isManual: true,
        notes: notes || null,
        correctionReason: correctionReason || null,
      });
      setMarkOpen(false);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const openEmployeeHistory = async (empId: string, empName: string) => {
    try {
      setHistoryRows(await hrService.getEmployeeAttendance(empId, selectedMonth));
      setHistoryName(empName);
      setHistoryOpen(true);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const statusBadge = (st: string) => {
    if (st === 'PRESENT' || st === 'PAID_LEAVE' || st === 'WEEKLY_OFF' || st === 'HOLIDAY') {
      return 'success' as const;
    }
    if (st === 'ABSENT' || st === 'UNPAID_LEAVE') return 'danger' as const;
    return 'warning' as const;
  };

  const todayCols: DataTableColumn<AttendanceRecordDto>[] = [
    { key: 'code', header: t('hr.empCode'), render: (r) => r.empCode },
    {
      key: 'name',
      header: t('hr.fullName'),
      render: (r) => (
        <div>
          <div className="font-semibold">{r.employeeName}</div>
          <div className="text-[11px] text-muted-foreground">{r.designation}</div>
        </div>
      ),
    },
    {
      key: 'in',
      header: t('hr.checkIn'),
      render: (r) => (r.checkIn ? r.checkIn.slice(11, 16) : '-'),
    },
    {
      key: 'out',
      header: t('hr.checkOut'),
      render: (r) => (r.checkOut ? r.checkOut.slice(11, 16) : '-'),
    },
    {
      key: 'ot',
      header: t('hr.overtimeHours'),
      align: 'end',
      render: (r) => `${r.overtimeHours}h`,
    },
    {
      key: 'st',
      header: t('hr.attendanceStatus'),
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <Badge variant={statusBadge(r.status)}>{r.status}</Badge>
          {r.isLate && <Badge variant="warning">{t('hr.lateArrivals')}</Badge>}
        </div>
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'end',
      render: (r) => (
        <Button variant="outline" size="sm" onClick={() => openMarkModal(r)}>
          {t('hr.markAttendance')}
        </Button>
      ),
    },
  ];

  const monthlyCols: DataTableColumn<AttendanceDashboardDto['monthlySummary'][number]>[] = [
    { key: 'code', header: t('hr.empCode'), render: (r) => r.empCode },
    { key: 'name', header: t('hr.fullName'), render: (r) => r.employeeName },
    { key: 'p', header: t('hr.presentStaff'), align: 'end', render: (r) => r.presentDays },
    { key: 'a', header: t('hr.absentStaff'), align: 'end', render: (r) => r.absentDays },
    { key: 'hd', header: t('hr.halfDays'), align: 'end', render: (r) => r.halfDays },
    {
      key: 'lv',
      header: t('hr.leavesCount'),
      align: 'end',
      render: (r) => `${r.paidLeaveDays} / ${r.unpaidLeaveDays}`,
    },
    { key: 'lt', header: t('hr.lateArrivals'), align: 'end', render: (r) => r.lateDays },
    {
      key: 'ot',
      header: t('hr.overtimeHours'),
      align: 'end',
      render: (r) => `${r.overtimeHours}h`,
    },
    {
      key: 'hist',
      header: '',
      align: 'end',
      render: (r) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void openEmployeeHistory(r.employeeId, r.employeeName)}
        >
          <History className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {dashboard && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('hr.attendanceToday')}</div>
              <div className="text-lg font-bold text-primary">{dashboard.totalActiveStaff}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('hr.presentStaff')}</div>
              <div className="text-lg font-bold text-emerald-700">{dashboard.presentCount}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('hr.absentStaff')}</div>
              <div className="text-lg font-bold text-red-600">{dashboard.absentCount}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('hr.lateArrivals')}</div>
              <div className="text-lg font-bold text-amber-600">{dashboard.lateCount}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('hr.halfDays')}</div>
              <div className="text-lg font-bold text-amber-700">{dashboard.halfDayCount}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="text-[11px] text-muted-foreground">{t('hr.leavesCount')}</div>
              <div className="text-lg font-bold text-secondary">{dashboard.leaveCount}</div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={tab === 'today' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('today')}
          >
            <CalendarCheck2 className="h-3.5 w-3.5" />
            <span>{t('hr.attendanceToday')}</span>
          </Button>
          <Button
            variant={tab === 'monthly' ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setTab('monthly')}
          >
            <span>{t('hr.monthlySummary')}</span>
          </Button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded border border-border px-2.5 py-1 text-xs"
          />
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded border border-border px-2.5 py-1 text-xs"
          />
        </div>
        <Button variant="secondary" size="sm" onClick={() => openMarkModal()}>
          <Plus className="h-3.5 w-3.5" />
          <span>{t('hr.markAttendance')}</span>
        </Button>
      </div>

      {tab === 'today' ? (
        <DataTable
          columns={todayCols}
          rows={dashboard?.todayRecords ?? []}
          rowKey={(r) => r.id}
          loading={loading}
        />
      ) : (
        <DataTable
          columns={monthlyCols}
          rows={dashboard?.monthlySummary ?? []}
          rowKey={(r) => r.employeeId}
          loading={loading}
        />
      )}

      <ModalDialog
        open={markOpen}
        onClose={() => setMarkOpen(false)}
        title={t('hr.markAttendance')}
      >
        <form onSubmit={(e) => void handleMarkAttendance(e)} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-muted-foreground">{t('hr.fullName')}</span>
            <select
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="w-full rounded border border-border px-2.5 py-1.5"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.empCode} — {emp.fullName}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.workDate')}</span>
              <input
                required
                type="date"
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.attendanceStatus')}</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as (typeof ATTENDANCE_STATUSES)[number])}
                className="w-full rounded border border-border px-2.5 py-1.5"
              >
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.checkIn')}</span>
              <input
                type="time"
                value={checkInTime}
                onChange={(e) => setCheckInTime(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.checkOut')}</span>
              <input
                type="time"
                value={checkOutTime}
                onChange={(e) => setCheckOutTime(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.overtimeHours')}</span>
              <input
                type="number"
                step="0.5"
                min={0}
                max={24}
                value={overtimeHours}
                onChange={(e) => setOvertimeHours(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{t('hr.correctionReason')}</span>
              <input
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                className="w-full rounded border border-border px-2.5 py-1.5"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-muted-foreground">{t('parties.description')}</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded border border-border px-2.5 py-1.5"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setMarkOpen(false)}>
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
        title={`${t('hr.employeeHistory')} — ${historyName}`}
        maxWidthClass="max-w-3xl"
      >
        <div className="max-h-80 overflow-y-auto text-xs">
          <table className="w-full">
            <thead className="bg-muted/40 text-[11px] text-muted-foreground">
              <tr>
                <th className="p-2 text-start">{t('hr.workDate')}</th>
                <th className="p-2 text-start">{t('hr.attendanceStatus')}</th>
                <th className="p-2 text-start">{t('hr.checkIn')}</th>
                <th className="p-2 text-start">{t('hr.checkOut')}</th>
                <th className="p-2 text-end">{t('hr.overtimeHours')}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {historyRows.map((h) => (
                <tr key={h.id}>
                  <td className="p-2">{formatDisplayDate(h.workDate, lang)}</td>
                  <td className="p-2">
                    <Badge variant={statusBadge(h.status)}>{h.status}</Badge>
                  </td>
                  <td className="p-2">{h.checkIn ? h.checkIn.slice(11, 16) : '-'}</td>
                  <td className="p-2">{h.checkOut ? h.checkOut.slice(11, 16) : '-'}</td>
                  <td className="p-2 text-end">{h.overtimeHours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ModalDialog>
    </div>
  );
}
