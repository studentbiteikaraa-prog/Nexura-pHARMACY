import type {
  AttendanceDashboardDto,
  AttendanceRecordDto,
  AuthorizeLockedCorrectionInput,
  CreateEmployeeInput,
  EmployeeDto,
  FinalizePayrollInput,
  GeneratePayrollInput,
  HrReportsDto,
  IssueAdvanceInput,
  MarkAttendanceInput,
  PaySalaryInput,
  PayrollPolicyConfig,
  PayrollRecordDto,
  RepayAdvanceInput,
  SalaryAdvanceDto,
  UpdateEmployeeInput,
} from '@pharmacy-erp/shared';
import { apiClient } from './apiClient';

export const hrService = {
  async listEmployees(search = ''): Promise<EmployeeDto[]> {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await apiClient.get<EmployeeDto[]>(`/hr/employees${q}`);
    return res.data ?? [];
  },

  async createEmployee(input: CreateEmployeeInput): Promise<EmployeeDto> {
    const res = await apiClient.post<EmployeeDto>('/hr/employees', input);
    return res.data!;
  },

  async updateEmployee(id: string, input: UpdateEmployeeInput): Promise<EmployeeDto> {
    const res = await apiClient.patch<EmployeeDto>(`/hr/employees/${id}`, input);
    return res.data!;
  },

  async getAttendanceDashboard(date: string, month: string): Promise<AttendanceDashboardDto> {
    const res = await apiClient.get<AttendanceDashboardDto>(
      `/hr/attendance/dashboard?date=${encodeURIComponent(date)}&month=${encodeURIComponent(month)}`,
    );
    return res.data!;
  },

  async getEmployeeAttendance(employeeId: string, month?: string): Promise<AttendanceRecordDto[]> {
    const q = month ? `?month=${encodeURIComponent(month)}` : '';
    const res = await apiClient.get<AttendanceRecordDto[]>(
      `/hr/attendance/employee/${employeeId}${q}`,
    );
    return res.data ?? [];
  },

  async markAttendance(input: MarkAttendanceInput): Promise<AttendanceRecordDto> {
    const res = await apiClient.post<AttendanceRecordDto>('/hr/attendance', input);
    return res.data!;
  },

  async listAdvances(employeeId?: string): Promise<SalaryAdvanceDto[]> {
    const q = employeeId ? `?employeeId=${encodeURIComponent(employeeId)}` : '';
    const res = await apiClient.get<SalaryAdvanceDto[]>(`/hr/advances${q}`);
    return res.data ?? [];
  },

  async issueAdvance(input: IssueAdvanceInput): Promise<SalaryAdvanceDto> {
    const res = await apiClient.post<SalaryAdvanceDto>('/hr/advances', input);
    return res.data!;
  },

  async repayAdvance(id: string, input: RepayAdvanceInput): Promise<SalaryAdvanceDto> {
    const res = await apiClient.post<SalaryAdvanceDto>(`/hr/advances/${id}/repay`, input);
    return res.data!;
  },

  async getPayrollPolicy(): Promise<PayrollPolicyConfig> {
    const res = await apiClient.get<PayrollPolicyConfig>('/hr/payroll/policy');
    return res.data!;
  },

  async updatePayrollPolicy(input: PayrollPolicyConfig): Promise<PayrollPolicyConfig> {
    const res = await apiClient.put<PayrollPolicyConfig>('/hr/payroll/policy', input);
    return res.data!;
  },

  async listPayrolls(filters?: {
    month?: string;
    employeeId?: string;
  }): Promise<PayrollRecordDto[]> {
    const q = new URLSearchParams();
    if (filters?.month) q.set('month', filters.month);
    if (filters?.employeeId) q.set('employeeId', filters.employeeId);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    const res = await apiClient.get<PayrollRecordDto[]>(`/hr/payroll${suffix}`);
    return res.data ?? [];
  },

  async generatePayroll(input: GeneratePayrollInput): Promise<PayrollRecordDto[]> {
    const res = await apiClient.post<PayrollRecordDto[]>('/hr/payroll/generate', input);
    return res.data ?? [];
  },

  async finalizePayroll(input: FinalizePayrollInput): Promise<PayrollRecordDto[]> {
    const res = await apiClient.post<PayrollRecordDto[]>('/hr/payroll/finalize', input);
    return res.data ?? [];
  },

  async authorizeLockedCorrection(
    id: string,
    input: AuthorizeLockedCorrectionInput,
  ): Promise<PayrollRecordDto> {
    const res = await apiClient.post<PayrollRecordDto>(`/hr/payroll/${id}/correction`, input);
    return res.data!;
  },

  async paySalary(id: string, input: PaySalaryInput) {
    const res = await apiClient.post<{
      paymentId: string;
      payrollId: string;
      amountPaid: number;
      totalPaid: number;
      remainingPayable: number;
      status: string;
    }>(`/hr/payroll/${id}/payments`, input);
    return res.data!;
  },

  async getHrReports(month: string): Promise<HrReportsDto> {
    const res = await apiClient.get<HrReportsDto>(`/hr/reports?month=${encodeURIComponent(month)}`);
    return res.data!;
  },
};
