export interface EmployeeDto {
  id: string;
  empCode: string;
  fullName: string;
  cnic: string | null;
  phone: string;
  address: string | null;
  designation: string;
  joiningDate: string;
  salaryPaymentMethod: string;
  employmentStatus: string;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  isActive: boolean;
  basicSalary: number;
  houseAllowance: number;
  medicalAllowance: number;
  transportAllowance: number;
  fixedDeductions: number;
  overtimeRate: number;
  outstandingAdvance: number;
}

export interface AttendanceRecordDto {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  designation: string;
  workDate: string;
  checkIn: string | null;
  checkOut: string | null;
  status: string;
  isLate: boolean;
  isManual: boolean;
  overtimeHours: number;
  notes: string | null;
}

export interface AttendanceDashboardDto {
  date: string;
  month: string;
  totalActiveStaff: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  halfDayCount: number;
  leaveCount: number;
  offOrHolidayCount: number;
  todayRecords: AttendanceRecordDto[];
  monthlySummary: Array<{
    employeeId: string;
    empCode: string;
    employeeName: string;
    designation: string;
    presentDays: number;
    absentDays: number;
    halfDays: number;
    paidLeaveDays: number;
    unpaidLeaveDays: number;
    lateDays: number;
    weeklyOffAndHolidayDays: number;
    overtimeHours: number;
  }>;
}

export interface SalaryAdvanceDto {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  amount: number;
  recoveredAmount: number;
  remainingBalance: number;
  monthlyDeduction: number;
  paymentMethod: string;
  status: string;
  issuedAt: string;
  notes: string | null;
}

export interface PayrollItemDto {
  id: string;
  itemType: 'EARNING' | 'DEDUCTION';
  code: string;
  description: string;
  amount: number;
}

export interface PayrollRecordDto {
  id: string;
  employeeId: string;
  empCode: string;
  employeeName: string;
  designation: string;
  salaryPaymentMethod: string;
  payrollMonth: string;
  workingDays: number;
  presentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  halfDays: number;
  absentDays: number;
  overtimeHours: number;
  overtimePay: number;
  bonuses: number;
  unpaidLeaveDeduction: number;
  halfDayDeduction: number;
  advanceDeduction: number;
  otherDeductions: number;
  grossSalary: number;
  totalDeductions: number;
  netPayable: number;
  paidAmount: number;
  remainingPayable: number;
  status: string;
  isLocked: boolean;
  expenseId: string | null;
  expensePostedAt: string | null;
  finalizedAt: string | null;
  items: PayrollItemDto[];
  payments: Array<{
    id: string;
    paymentMethod: string;
    amount: number;
    referenceNo: string | null;
    paidAt: string;
  }>;
}

export interface HrReportsDto {
  month: string;
  monthlyPayrollTotal: number;
  totalPaid: number;
  totalOutstanding: number;
  totalAbsenceDeductions: number;
  totalOvertimePay: number;
  outstandingSalaries: Array<{
    payrollId: string;
    employeeName: string;
    empCode: string;
    netPayable: number;
    paidAmount: number;
    remainingPayable: number;
    status: string;
  }>;
  paymentHistory: Array<{
    paymentId: string;
    payrollMonth: string;
    employeeName: string;
    paymentMethod: string;
    amount: number;
    referenceNo: string | null;
    paidAt: string;
  }>;
}
