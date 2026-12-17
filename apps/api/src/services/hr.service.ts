import crypto from 'node:crypto';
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
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';
import { recordAuditLog } from './audit.service.js';
import { postJournalEntryTx } from './accounting.service.js';
import type { ActorContext } from './inventory.service.js';

export const DEFAULT_PAYROLL_POLICY: PayrollPolicyConfig = {
  workingDaysBasis: 'FIXED_DAYS',
  standardWorkingDaysPerMonth: 26,
  absenceDeductionMode: 'PER_DAY_BASIC',
  absenceDeductionMultiplier: 1,
  halfDayDeductionFactor: 0.5,
  overtimeHourlyMultiplier: 1.5,
  defaultShiftStartTime: '09:00',
  lateGraceMinutes: 15,
};

function toNum(v: Prisma.Decimal | number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseHhMmToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  return Number(hStr ?? 0) * 60 + Number(mStr ?? 0);
}

function getMonthDateBounds(month: string): { start: Date; end: Date; calendarDays: number } {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthNum = Number(monthStr);
  const calendarDays = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  return {
    start: new Date(`${month}-01T00:00:00.000Z`),
    end: new Date(`${month}-${String(calendarDays).padStart(2, '0')}T23:59:59.999Z`),
    calendarDays,
  };
}

function mapEmployee(e: {
  id: string;
  empCode: string;
  fullName: string;
  cnic: string | null;
  phone: string;
  address: string | null;
  designation: string;
  joiningDate: Date;
  salaryPaymentMethod: string;
  employmentStatus: string;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  isActive: boolean;
  salaryStructure: {
    basicSalary: Prisma.Decimal;
    houseAllowance: Prisma.Decimal;
    medicalAllowance: Prisma.Decimal;
    transportAllowance: Prisma.Decimal;
    fixedDeductions: Prisma.Decimal;
    overtimeRate: Prisma.Decimal;
  } | null;
  salaryAdvances?: Array<{
    amount: Prisma.Decimal;
    recoveredAmount: Prisma.Decimal;
    status: string;
  }>;
}): EmployeeDto {
  const ss = e.salaryStructure;
  const outstandingAdvance = (e.salaryAdvances ?? [])
    .filter((a) => a.status === 'ACTIVE')
    .reduce((sum, a) => sum + Math.max(0, toNum(a.amount) - toNum(a.recoveredAmount)), 0);

  return {
    id: e.id,
    empCode: e.empCode,
    fullName: e.fullName,
    cnic: e.cnic,
    phone: e.phone,
    address: e.address,
    designation: e.designation,
    joiningDate: e.joiningDate.toISOString().slice(0, 10),
    salaryPaymentMethod: e.salaryPaymentMethod,
    employmentStatus: e.employmentStatus,
    emergencyContactName: e.emergencyContactName,
    emergencyContactPhone: e.emergencyContactPhone,
    isActive: e.isActive,
    basicSalary: ss ? toNum(ss.basicSalary) : 0,
    houseAllowance: ss ? toNum(ss.houseAllowance) : 0,
    medicalAllowance: ss ? toNum(ss.medicalAllowance) : 0,
    transportAllowance: ss ? toNum(ss.transportAllowance) : 0,
    fixedDeductions: ss ? toNum(ss.fixedDeductions) : 0,
    overtimeRate: ss ? toNum(ss.overtimeRate) : 0,
    outstandingAdvance: round2(outstandingAdvance),
  };
}

function mapPayroll(p: {
  id: string;
  employeeId: string;
  employee: {
    empCode: string;
    fullName: string;
    designation: string;
    salaryPaymentMethod: string;
  };
  payrollMonth: string;
  workingDays: number;
  presentDays: Prisma.Decimal;
  paidLeaveDays: Prisma.Decimal;
  unpaidLeaveDays: Prisma.Decimal;
  halfDays: Prisma.Decimal;
  absentDays: Prisma.Decimal;
  overtimeHours: Prisma.Decimal;
  overtimePay: Prisma.Decimal;
  bonuses: Prisma.Decimal;
  unpaidLeaveDeduction: Prisma.Decimal;
  halfDayDeduction: Prisma.Decimal;
  advanceDeduction: Prisma.Decimal;
  otherDeductions: Prisma.Decimal;
  grossSalary: Prisma.Decimal;
  totalDeductions: Prisma.Decimal;
  netPayable: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  status: string;
  isLocked: boolean;
  expenseId: string | null;
  expensePostedAt: Date | null;
  finalizedAt: Date | null;
  items: Array<{
    id: string;
    itemType: 'EARNING' | 'DEDUCTION';
    code: string;
    description: string;
    amount: Prisma.Decimal;
  }>;
  salaryPayments: Array<{
    id: string;
    paymentMethod: string;
    amount: Prisma.Decimal;
    referenceNo: string | null;
    paidAt: Date;
  }>;
}): PayrollRecordDto {
  const netPayable = toNum(p.netPayable);
  const paidAmount = toNum(p.paidAmount);
  return {
    id: p.id,
    employeeId: p.employeeId,
    empCode: p.employee.empCode,
    employeeName: p.employee.fullName,
    designation: p.employee.designation,
    salaryPaymentMethod: p.employee.salaryPaymentMethod,
    payrollMonth: p.payrollMonth,
    workingDays: p.workingDays,
    presentDays: toNum(p.presentDays),
    paidLeaveDays: toNum(p.paidLeaveDays),
    unpaidLeaveDays: toNum(p.unpaidLeaveDays),
    halfDays: toNum(p.halfDays),
    absentDays: toNum(p.absentDays),
    overtimeHours: toNum(p.overtimeHours),
    overtimePay: toNum(p.overtimePay),
    bonuses: toNum(p.bonuses),
    unpaidLeaveDeduction: toNum(p.unpaidLeaveDeduction),
    halfDayDeduction: toNum(p.halfDayDeduction),
    advanceDeduction: toNum(p.advanceDeduction),
    otherDeductions: toNum(p.otherDeductions),
    grossSalary: toNum(p.grossSalary),
    totalDeductions: toNum(p.totalDeductions),
    netPayable,
    paidAmount,
    remainingPayable: round2(Math.max(0, netPayable - paidAmount)),
    status: p.status,
    isLocked: p.isLocked,
    expenseId: p.expenseId,
    expensePostedAt: p.expensePostedAt ? p.expensePostedAt.toISOString() : null,
    finalizedAt: p.finalizedAt ? p.finalizedAt.toISOString() : null,
    items: p.items.map((i) => ({
      id: i.id,
      itemType: i.itemType,
      code: i.code,
      description: i.description,
      amount: toNum(i.amount),
    })),
    payments: p.salaryPayments.map((sp) => ({
      id: sp.id,
      paymentMethod: sp.paymentMethod,
      amount: toNum(sp.amount),
      referenceNo: sp.referenceNo,
      paidAt: sp.paidAt.toISOString(),
    })),
  };
}

export async function listEmployees(
  branchId: string,
  search?: string,
  db: PrismaClient = defaultPrisma,
): Promise<EmployeeDto[]> {
  const rows = await db.employee.findMany({
    where: {
      branchId,
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { empCode: { contains: search, mode: 'insensitive' } },
              { designation: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      salaryStructure: true,
      salaryAdvances: { where: { status: 'ACTIVE' } },
    },
    orderBy: { empCode: 'asc' },
  });

  return rows.map(mapEmployee);
}

export async function createEmployee(
  input: CreateEmployeeInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<EmployeeDto> {
  const existingCode = await db.employee.findUnique({ where: { empCode: input.empCode } });
  if (existingCode) {
    throw new ApiError(409, 'DUPLICATE_EMP_CODE', `Employee ID ${input.empCode} already exists`);
  }

  if (input.cnic) {
    const existingCnic = await db.employee.findUnique({ where: { cnic: input.cnic } });
    if (existingCnic) {
      throw new ApiError(409, 'DUPLICATE_CNIC', 'CNIC is already registered to another employee');
    }
  }

  const employmentStatus = input.employmentStatus ?? 'ACTIVE';
  const isActive =
    employmentStatus === 'ACTIVE' ||
    employmentStatus === 'ON_PROBATION' ||
    employmentStatus === 'ON_LEAVE';

  const dto = await db.$transaction(async (tx) => {
    const emp = await tx.employee.create({
      data: {
        branchId: actor.branchId,
        empCode: input.empCode,
        fullName: input.fullName,
        cnic: input.cnic ?? null,
        phone: input.phone,
        address: input.address ?? null,
        designation: input.designation,
        joiningDate: new Date(`${input.joiningDate}T00:00:00.000Z`),
        salaryPaymentMethod: input.salaryPaymentMethod ?? 'BANK_TRANSFER',
        employmentStatus,
        emergencyContactName: input.emergencyContactName ?? null,
        emergencyContactPhone: input.emergencyContactPhone ?? null,
        isActive,
      },
    });

    const ss = await tx.salaryStructure.create({
      data: {
        employeeId: emp.id,
        basicSalary: new Prisma.Decimal(input.basicSalary),
        houseAllowance: new Prisma.Decimal(input.houseAllowance ?? 0),
        medicalAllowance: new Prisma.Decimal(input.medicalAllowance ?? 0),
        transportAllowance: new Prisma.Decimal(input.transportAllowance ?? 0),
        fixedDeductions: new Prisma.Decimal(input.fixedDeductions ?? 0),
        overtimeRate: new Prisma.Decimal(input.overtimeRate ?? 0),
        effectiveFrom: new Date(`${input.joiningDate}T00:00:00.000Z`),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'EMPLOYEE_CREATED',
        entityType: 'EMPLOYEE',
        entityId: emp.id,
        newValues: {
          empCode: emp.empCode,
          fullName: emp.fullName,
          designation: emp.designation,
          basicSalary: input.basicSalary,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return mapEmployee({ ...emp, salaryStructure: ss, salaryAdvances: [] });
  });

  return dto;
}

export async function updateEmployee(
  id: string,
  input: UpdateEmployeeInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<EmployeeDto> {
  const existing = await db.employee.findFirst({
    where: { id, branchId: actor.branchId, deletedAt: null },
    include: { salaryStructure: true, salaryAdvances: { where: { status: 'ACTIVE' } } },
  });
  if (!existing) {
    throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');
  }

  const nextStatus = input.employmentStatus ?? existing.employmentStatus;
  const nextActive =
    nextStatus === 'ACTIVE' || nextStatus === 'ON_PROBATION' || nextStatus === 'ON_LEAVE';

  const dto = await db.$transaction(async (tx) => {
    const updated = await tx.employee.update({
      where: { id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.cnic !== undefined ? { cnic: input.cnic } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.designation !== undefined ? { designation: input.designation } : {}),
        ...(input.joiningDate !== undefined
          ? { joiningDate: new Date(`${input.joiningDate}T00:00:00.000Z`) }
          : {}),
        ...(input.salaryPaymentMethod !== undefined
          ? { salaryPaymentMethod: input.salaryPaymentMethod }
          : {}),
        ...(input.employmentStatus !== undefined
          ? { employmentStatus: nextStatus, isActive: nextActive }
          : {}),
        ...(input.emergencyContactName !== undefined
          ? { emergencyContactName: input.emergencyContactName }
          : {}),
        ...(input.emergencyContactPhone !== undefined
          ? { emergencyContactPhone: input.emergencyContactPhone }
          : {}),
      },
    });

    const hasSalaryChanges =
      input.basicSalary !== undefined ||
      input.houseAllowance !== undefined ||
      input.medicalAllowance !== undefined ||
      input.transportAllowance !== undefined ||
      input.fixedDeductions !== undefined ||
      input.overtimeRate !== undefined;

    let ss = existing.salaryStructure;
    if (hasSalaryChanges) {
      ss = await tx.salaryStructure.upsert({
        where: { employeeId: id },
        create: {
          employeeId: id,
          basicSalary: new Prisma.Decimal(input.basicSalary ?? 0),
          houseAllowance: new Prisma.Decimal(input.houseAllowance ?? 0),
          medicalAllowance: new Prisma.Decimal(input.medicalAllowance ?? 0),
          transportAllowance: new Prisma.Decimal(input.transportAllowance ?? 0),
          fixedDeductions: new Prisma.Decimal(input.fixedDeductions ?? 0),
          overtimeRate: new Prisma.Decimal(input.overtimeRate ?? 0),
          effectiveFrom: new Date(),
        },
        update: {
          ...(input.basicSalary !== undefined
            ? { basicSalary: new Prisma.Decimal(input.basicSalary) }
            : {}),
          ...(input.houseAllowance !== undefined
            ? { houseAllowance: new Prisma.Decimal(input.houseAllowance) }
            : {}),
          ...(input.medicalAllowance !== undefined
            ? { medicalAllowance: new Prisma.Decimal(input.medicalAllowance) }
            : {}),
          ...(input.transportAllowance !== undefined
            ? { transportAllowance: new Prisma.Decimal(input.transportAllowance) }
            : {}),
          ...(input.fixedDeductions !== undefined
            ? { fixedDeductions: new Prisma.Decimal(input.fixedDeductions) }
            : {}),
          ...(input.overtimeRate !== undefined
            ? { overtimeRate: new Prisma.Decimal(input.overtimeRate) }
            : {}),
        },
      });
    }

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'EMPLOYEE_UPDATED',
        entityType: 'EMPLOYEE',
        entityId: id,
        oldValues: {
          designation: existing.designation,
          employmentStatus: existing.employmentStatus,
          basicSalary: existing.salaryStructure ? toNum(existing.salaryStructure.basicSalary) : 0,
        },
        newValues: {
          designation: updated.designation,
          employmentStatus: updated.employmentStatus,
          basicSalary: ss ? toNum(ss.basicSalary) : 0,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return mapEmployee({
      ...updated,
      salaryStructure: ss,
      salaryAdvances: existing.salaryAdvances,
    });
  });

  return dto;
}

export async function getPayrollPolicy(
  branchId: string,
  db: PrismaClient = defaultPrisma,
): Promise<PayrollPolicyConfig> {
  const row = await db.setting.findFirst({ where: { branchId, key: 'PAYROLL_POLICY' } });
  if (!row || typeof row.value !== 'object' || row.value === null) {
    return { ...DEFAULT_PAYROLL_POLICY };
  }
  return {
    ...DEFAULT_PAYROLL_POLICY,
    ...(row.value as Partial<PayrollPolicyConfig>),
  };
}

export async function updatePayrollPolicy(
  input: PayrollPolicyConfig,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PayrollPolicyConfig> {
  const prev = await getPayrollPolicy(actor.branchId, db);
  const existing = await db.setting.findFirst({
    where: { branchId: actor.branchId, key: 'PAYROLL_POLICY' },
  });

  if (existing) {
    await db.setting.update({
      where: { id: existing.id },
      data: { value: input as unknown as Prisma.InputJsonValue },
    });
  } else {
    await db.setting.create({
      data: {
        branchId: actor.branchId,
        key: 'PAYROLL_POLICY',
        value: input as unknown as Prisma.InputJsonValue,
      },
    });
  }

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: 'PAYROLL_POLICY_UPDATED',
      entityType: 'SETTING',
      entityId: existing?.id ?? null,
      oldValues: prev as unknown as Record<string, unknown>,
      newValues: input as unknown as Record<string, unknown>,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return input;
}

export async function listAttendanceShifts(branchId: string, db: PrismaClient = defaultPrisma) {
  return db.attendanceShift.findMany({
    where: { branchId, isActive: true },
    orderBy: { name: 'asc' },
  });
}

export async function createAttendanceShift(
  input: { name: string; startTime: string; endTime: string; gracePeriodMinutes?: number },
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  return db.attendanceShift.create({
    data: {
      branchId: actor.branchId,
      name: input.name,
      startTime: input.startTime,
      endTime: input.endTime,
      gracePeriodMinutes: input.gracePeriodMinutes ?? 15,
    },
  });
}

export async function markAttendance(
  input: MarkAttendanceInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<AttendanceRecordDto> {
  const emp = await db.employee.findFirst({
    where: { id: input.employeeId, branchId: actor.branchId, deletedAt: null },
  });
  if (!emp) {
    throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');
  }

  const policy = await getPayrollPolicy(actor.branchId, db);
  const shift = input.shiftId
    ? await db.attendanceShift.findUnique({ where: { id: input.shiftId } })
    : null;

  const startMins = parseHhMmToMinutes(shift?.startTime ?? policy.defaultShiftStartTime);
  const grace = shift?.gracePeriodMinutes ?? policy.lateGraceMinutes;

  const checkInDate = input.checkIn ? new Date(input.checkIn) : null;
  const checkOutDate = input.checkOut ? new Date(input.checkOut) : null;
  const workDateObj = new Date(`${input.workDate}T00:00:00.000Z`);
  const existing = await db.attendance.findFirst({
    where: { employeeId: emp.id, workDate: workDateObj },
  });

  const effectiveCheckIn = checkInDate ?? existing?.checkIn ?? null;
  const effectiveCheckOut = checkOutDate ?? existing?.checkOut ?? null;
  if (effectiveCheckIn && effectiveCheckOut && effectiveCheckOut < effectiveCheckIn) {
    throw new ApiError(400, 'INVALID_ATTENDANCE_TIMES', 'Check-out cannot be before check-in');
  }

  let isLate = input.status === 'LATE';
  if (effectiveCheckIn && (input.status === 'PRESENT' || input.status === 'LATE')) {
    const checkInMins = effectiveCheckIn.getUTCHours() * 60 + effectiveCheckIn.getUTCMinutes();
    if (checkInMins > startMins + grace) {
      isLate = true;
    }
  }

  const saved = existing
    ? await db.attendance.update({
        where: { id: existing.id },
        data: {
          shiftId: input.shiftId ?? existing.shiftId,
          checkIn: checkInDate ?? existing.checkIn,
          checkOut: checkOutDate ?? existing.checkOut,
          status: input.status,
          isLate,
          isManual: input.isManual ?? true,
          overtimeHours: new Prisma.Decimal(input.overtimeHours ?? 0),
          notes: input.notes ?? existing.notes,
        },
      })
    : await db.attendance.create({
        data: {
          branchId: actor.branchId,
          employeeId: emp.id,
          shiftId: input.shiftId ?? null,
          workDate: workDateObj,
          checkIn: checkInDate,
          checkOut: checkOutDate,
          status: input.status,
          isLate,
          isManual: input.isManual ?? true,
          overtimeHours: new Prisma.Decimal(input.overtimeHours ?? 0),
          notes: input.notes ?? null,
        },
      });

  await recordAuditLog(
    {
      branchId: actor.branchId,
      userId: actor.userId,
      action: existing ? 'ATTENDANCE_CORRECTED' : 'ATTENDANCE_RECORDED',
      entityType: 'ATTENDANCE',
      entityId: saved.id,
      oldValues: existing
        ? {
            status: existing.status,
            isLate: existing.isLate,
            overtimeHours: toNum(existing.overtimeHours),
            checkIn: existing.checkIn?.toISOString() ?? null,
            checkOut: existing.checkOut?.toISOString() ?? null,
          }
        : null,
      newValues: {
        employeeId: emp.id,
        workDate: input.workDate,
        status: saved.status,
        isLate: saved.isLate,
        overtimeHours: toNum(saved.overtimeHours),
        correctionReason: input.correctionReason ?? null,
      },
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    db,
  );

  return {
    id: saved.id,
    employeeId: emp.id,
    empCode: emp.empCode,
    employeeName: emp.fullName,
    designation: emp.designation,
    workDate: saved.workDate.toISOString().slice(0, 10),
    checkIn: saved.checkIn ? saved.checkIn.toISOString() : null,
    checkOut: saved.checkOut ? saved.checkOut.toISOString() : null,
    status: saved.status,
    isLate: saved.isLate,
    isManual: saved.isManual,
    overtimeHours: toNum(saved.overtimeHours),
    notes: saved.notes,
  };
}

export async function getAttendanceDashboard(
  branchId: string,
  dateStr: string,
  monthStr: string,
  db: PrismaClient = defaultPrisma,
): Promise<AttendanceDashboardDto> {
  const employees = await db.employee.findMany({
    where: { branchId, deletedAt: null, isActive: true },
    orderBy: { empCode: 'asc' },
  });

  const targetDate = new Date(`${dateStr}T00:00:00.000Z`);
  const { start, end } = getMonthDateBounds(monthStr);

  const monthRecords = await db.attendance.findMany({
    where: {
      branchId,
      workDate: { gte: start, lte: end },
    },
    orderBy: { workDate: 'asc' },
  });

  const empMap = new Map(employees.map((e) => [e.id, e]));
  const todayList = monthRecords.filter(
    (r) => r.workDate.toISOString().slice(0, 10) === targetDate.toISOString().slice(0, 10),
  );

  const todayRecords: AttendanceRecordDto[] = todayList.map((r) => {
    const emp = empMap.get(r.employeeId);
    return {
      id: r.id,
      employeeId: r.employeeId,
      empCode: emp?.empCode ?? '-',
      employeeName: emp?.fullName ?? '-',
      designation: emp?.designation ?? '-',
      workDate: r.workDate.toISOString().slice(0, 10),
      checkIn: r.checkIn ? r.checkIn.toISOString() : null,
      checkOut: r.checkOut ? r.checkOut.toISOString() : null,
      status: r.status,
      isLate: r.isLate,
      isManual: r.isManual,
      overtimeHours: toNum(r.overtimeHours),
      notes: r.notes,
    };
  });

  const presentCount = todayList.filter(
    (r) => r.status === 'PRESENT' || r.status === 'LATE',
  ).length;
  const absentCount = todayList.filter((r) => r.status === 'ABSENT').length;
  const lateCount = todayList.filter((r) => r.isLate || r.status === 'LATE').length;
  const halfDayCount = todayList.filter((r) => r.status === 'HALF_DAY').length;
  const leaveCount = todayList.filter(
    (r) => r.status === 'PAID_LEAVE' || r.status === 'UNPAID_LEAVE' || r.status === 'ON_LEAVE',
  ).length;
  const offOrHolidayCount = todayList.filter(
    (r) => r.status === 'WEEKLY_OFF' || r.status === 'HOLIDAY',
  ).length;

  const monthlySummary = employees.map((emp) => {
    const recs = monthRecords.filter((r) => r.employeeId === emp.id);
    return {
      employeeId: emp.id,
      empCode: emp.empCode,
      employeeName: emp.fullName,
      designation: emp.designation,
      presentDays: recs.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length,
      absentDays: recs.filter((r) => r.status === 'ABSENT').length,
      halfDays: recs.filter((r) => r.status === 'HALF_DAY').length,
      paidLeaveDays: recs.filter((r) => r.status === 'PAID_LEAVE' || r.status === 'ON_LEAVE')
        .length,
      unpaidLeaveDays: recs.filter((r) => r.status === 'UNPAID_LEAVE').length,
      lateDays: recs.filter((r) => r.isLate || r.status === 'LATE').length,
      weeklyOffAndHolidayDays: recs.filter(
        (r) => r.status === 'WEEKLY_OFF' || r.status === 'HOLIDAY',
      ).length,
      overtimeHours: round2(recs.reduce((s, r) => s + toNum(r.overtimeHours), 0)),
    };
  });

  return {
    date: dateStr,
    month: monthStr,
    totalActiveStaff: employees.length,
    presentCount,
    absentCount,
    lateCount,
    halfDayCount,
    leaveCount,
    offOrHolidayCount,
    todayRecords,
    monthlySummary,
  };
}

export async function listEmployeeAttendance(
  branchId: string,
  employeeId: string,
  monthStr?: string,
  db: PrismaClient = defaultPrisma,
): Promise<AttendanceRecordDto[]> {
  const emp = await db.employee.findFirst({ where: { id: employeeId, branchId } });
  if (!emp) {
    throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');
  }
  const bounds = monthStr ? getMonthDateBounds(monthStr) : null;
  const rows = await db.attendance.findMany({
    where: {
      branchId,
      employeeId,
      ...(bounds ? { workDate: { gte: bounds.start, lte: bounds.end } } : {}),
    },
    orderBy: { workDate: 'desc' },
  });
  return rows.map((r) => ({
    id: r.id,
    employeeId: emp.id,
    empCode: emp.empCode,
    employeeName: emp.fullName,
    designation: emp.designation,
    workDate: r.workDate.toISOString().slice(0, 10),
    checkIn: r.checkIn ? r.checkIn.toISOString() : null,
    checkOut: r.checkOut ? r.checkOut.toISOString() : null,
    status: r.status,
    isLate: r.isLate,
    isManual: r.isManual,
    overtimeHours: toNum(r.overtimeHours),
    notes: r.notes,
  }));
}

async function postCashOrBankTx(
  tx: Prisma.TransactionClient,
  params: {
    branchId: string;
    userId: string;
    direction: 'IN' | 'OUT';
    paymentMethod: string;
    amountDec: Prisma.Decimal;
    category: string;
    referenceType: string;
    referenceId: string;
    referenceNo?: string | null;
    description: string;
  },
) {
  const accountType =
    params.paymentMethod === 'CASH' || params.paymentMethod === 'MOBILE_WALLET'
      ? 'CASH_DRAWER'
      : 'BANK_ACCOUNT';

  let acc = await tx.cashAccount.findFirst({ where: { branchId: params.branchId, accountType } });
  if (!acc) {
    acc = await tx.cashAccount.create({
      data: {
        branchId: params.branchId,
        name: accountType === 'CASH_DRAWER' ? 'Main Counter Cash' : 'Main Pharmacy Bank',
        accountType,
        currentBalance: new Prisma.Decimal(0),
        isActive: true,
      },
    });
  }

  const nextBal =
    params.direction === 'IN'
      ? acc.currentBalance.add(params.amountDec)
      : acc.currentBalance.sub(params.amountDec);

  await tx.cashAccount.update({ where: { id: acc.id }, data: { currentBalance: nextBal } });

  if (accountType === 'CASH_DRAWER') {
    await tx.cashTransaction.create({
      data: {
        branchId: params.branchId,
        cashAccountId: acc.id,
        direction: params.direction,
        category: params.category,
        amount: params.amountDec,
        balanceAfter: nextBal,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        description: params.description,
        createdById: params.userId,
      },
    });
  } else {
    await tx.bankTransaction.create({
      data: {
        branchId: params.branchId,
        cashAccountId: acc.id,
        direction: params.direction,
        category: params.category,
        amount: params.amountDec,
        balanceAfter: nextBal,
        bankRefNo: params.referenceNo ?? null,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        description: params.description,
        createdById: params.userId,
      },
    });
  }
}

export async function listSalaryAdvances(
  branchId: string,
  employeeId?: string,
  db: PrismaClient = defaultPrisma,
): Promise<SalaryAdvanceDto[]> {
  const rows = await db.salaryAdvance.findMany({
    where: {
      employee: { branchId, deletedAt: null },
      ...(employeeId ? { employeeId } : {}),
    },
    include: { employee: { select: { empCode: true, fullName: true } } },
    orderBy: { issuedAt: 'desc' },
  });

  return rows.map((r) => {
    const amount = toNum(r.amount);
    const recoveredAmount = toNum(r.recoveredAmount);
    return {
      id: r.id,
      employeeId: r.employeeId,
      empCode: r.employee.empCode,
      employeeName: r.employee.fullName,
      amount,
      recoveredAmount,
      remainingBalance: round2(Math.max(0, amount - recoveredAmount)),
      monthlyDeduction: toNum(r.monthlyDeduction),
      paymentMethod: r.paymentMethod,
      status: r.status,
      issuedAt: r.issuedAt.toISOString(),
      notes: r.notes,
    };
  });
}

export async function issueSalaryAdvance(
  input: IssueAdvanceInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<SalaryAdvanceDto> {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody as unknown as SalaryAdvanceDto;

  const dto = await db.$transaction(async (tx) => {
    const emp = await tx.employee.findFirst({
      where: { id: input.employeeId, branchId: actor.branchId, deletedAt: null },
    });
    if (!emp) throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');

    const amountDec = new Prisma.Decimal(input.amount);
    const adv = await tx.salaryAdvance.create({
      data: {
        employeeId: emp.id,
        amount: amountDec,
        recoveredAmount: new Prisma.Decimal(0),
        monthlyDeduction: new Prisma.Decimal(input.monthlyDeduction),
        paymentMethod: input.paymentMethod ?? 'CASH',
        status: 'ACTIVE',
        notes: input.notes ?? null,
      },
    });

    await postCashOrBankTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      direction: 'OUT',
      paymentMethod: input.paymentMethod ?? 'CASH',
      amountDec,
      category: 'SALARY_ADVANCE',
      referenceType: 'SALARY_ADVANCE',
      referenceId: adv.id,
      description: `Salary advance issued to ${emp.fullName} (${emp.empCode})`,
    });

    const result: SalaryAdvanceDto = {
      id: adv.id,
      employeeId: emp.id,
      empCode: emp.empCode,
      employeeName: emp.fullName,
      amount: toNum(adv.amount),
      recoveredAmount: 0,
      remainingBalance: toNum(adv.amount),
      monthlyDeduction: toNum(adv.monthlyDeduction),
      paymentMethod: adv.paymentMethod,
      status: adv.status,
      issuedAt: adv.issuedAt.toISOString(),
      notes: adv.notes,
    };

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'SALARY_ADVANCE_ISSUE',
        requestHash: adv.id,
        responseCode: 201,
        responseBody: result as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'SALARY_ADVANCE_ISSUED',
        entityType: 'SALARY_ADVANCE',
        entityId: adv.id,
        newValues: result as unknown as Record<string, unknown>,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return result;
  });

  return dto;
}

export async function repaySalaryAdvance(
  advanceId: string,
  input: RepayAdvanceInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<SalaryAdvanceDto> {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody as unknown as SalaryAdvanceDto;

  const dto = await db.$transaction(async (tx) => {
    const adv = await tx.salaryAdvance.findUnique({
      where: { id: advanceId },
      include: { employee: true },
    });
    if (!adv || adv.employee.branchId !== actor.branchId) {
      throw new ApiError(404, 'ADVANCE_NOT_FOUND', 'Salary advance not found');
    }
    if (adv.status !== 'ACTIVE') {
      throw new ApiError(400, 'ADVANCE_NOT_ACTIVE', 'Salary advance is already settled');
    }

    const remaining = adv.amount.sub(adv.recoveredAmount);
    const repayDec = new Prisma.Decimal(input.amount);
    if (repayDec.gt(remaining)) {
      throw new ApiError(
        400,
        'OVERPAYMENT_NOT_ALLOWED',
        `Repayment exceeds remaining advance balance (${toNum(remaining)})`,
      );
    }

    const nextRec = adv.recoveredAmount.add(repayDec);
    const nextStatus = nextRec.gte(adv.amount) ? 'SETTLED' : 'ACTIVE';

    const updated = await tx.salaryAdvance.update({
      where: { id: adv.id },
      data: { recoveredAmount: nextRec, status: nextStatus },
    });

    await postCashOrBankTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      direction: 'IN',
      paymentMethod: input.paymentMethod ?? 'CASH',
      amountDec: repayDec,
      category: 'SALARY_ADVANCE_REPAYMENT',
      referenceType: 'SALARY_ADVANCE',
      referenceId: adv.id,
      description: `Advance repayment from ${adv.employee.fullName}`,
    });

    const result: SalaryAdvanceDto = {
      id: updated.id,
      employeeId: updated.employeeId,
      empCode: adv.employee.empCode,
      employeeName: adv.employee.fullName,
      amount: toNum(updated.amount),
      recoveredAmount: toNum(updated.recoveredAmount),
      remainingBalance: round2(Math.max(0, toNum(updated.amount) - toNum(updated.recoveredAmount))),
      monthlyDeduction: toNum(updated.monthlyDeduction),
      paymentMethod: updated.paymentMethod,
      status: updated.status,
      issuedAt: updated.issuedAt.toISOString(),
      notes: updated.notes,
    };

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'SALARY_ADVANCE_REPAY',
        requestHash: adv.id,
        responseCode: 200,
        responseBody: result as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'SALARY_ADVANCE_REPAID',
        entityType: 'SALARY_ADVANCE',
        entityId: adv.id,
        newValues: { repaid: input.amount, remaining: result.remainingBalance, status: nextStatus },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return result;
  });

  return dto;
}

export async function generatePayroll(
  input: GeneratePayrollInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PayrollRecordDto[]> {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody as unknown as PayrollRecordDto[];

  const policy = await getPayrollPolicy(actor.branchId, db);
  const { start, end, calendarDays } = getMonthDateBounds(input.payrollMonth);
  const workingDays =
    input.workingDaysOverride ??
    (policy.workingDaysBasis === 'CALENDAR_MONTH_DAYS'
      ? calendarDays
      : policy.standardWorkingDaysPerMonth);

  const existingMonthPayrolls = await db.payroll.findMany({
    where: { branchId: actor.branchId, payrollMonth: input.payrollMonth },
  });
  if (existingMonthPayrolls.some((p) => p.isLocked || p.status !== 'DRAFT')) {
    throw new ApiError(
      409,
      'PAYROLL_PERIOD_LOCKED',
      `Payroll for ${input.payrollMonth} already has finalized or paid records`,
    );
  }

  const employees = await db.employee.findMany({
    where: { branchId: actor.branchId, deletedAt: null, isActive: true },
    include: {
      salaryStructure: true,
      salaryAdvances: { where: { status: 'ACTIVE' } },
    },
    orderBy: { empCode: 'asc' },
  });

  const attendanceRows = await db.attendance.findMany({
    where: { branchId: actor.branchId, workDate: { gte: start, lte: end } },
  });

  const adjMap = new Map((input.adjustments ?? []).map((a) => [a.employeeId, a]));

  const createdList = await db.$transaction(async (tx) => {
    // Clear existing DRAFT rows for clean re-calculation
    for (const draft of existingMonthPayrolls) {
      await tx.payroll.delete({ where: { id: draft.id } });
    }

    const results: PayrollRecordDto[] = [];

    for (const emp of employees) {
      const ss = emp.salaryStructure;
      const basicSalary = ss ? toNum(ss.basicSalary) : 0;
      const allowances = ss
        ? toNum(ss.houseAllowance) + toNum(ss.medicalAllowance) + toNum(ss.transportAllowance)
        : 0;
      const fixedDeductions = ss ? toNum(ss.fixedDeductions) : 0;
      const overtimeRate = ss ? toNum(ss.overtimeRate) : 0;

      const empAtt = attendanceRows.filter((a) => a.employeeId === emp.id);
      const presentDays = empAtt.filter(
        (a) => a.status === 'PRESENT' || a.status === 'LATE',
      ).length;
      const paidLeaveDays = empAtt.filter(
        (a) => a.status === 'PAID_LEAVE' || a.status === 'ON_LEAVE',
      ).length;
      const unpaidLeaveDays = empAtt.filter((a) => a.status === 'UNPAID_LEAVE').length;
      const halfDays = empAtt.filter((a) => a.status === 'HALF_DAY').length;
      const absentDays = empAtt.filter((a) => a.status === 'ABSENT').length;
      const overtimeHours = round2(empAtt.reduce((s, a) => s + toNum(a.overtimeHours), 0));

      let perDayRate = 0;
      if (policy.absenceDeductionMode === 'PER_DAY_BASIC') {
        perDayRate = basicSalary / workingDays;
      } else if (policy.absenceDeductionMode === 'PER_DAY_GROSS') {
        perDayRate = (basicSalary + allowances) / workingDays;
      } else if (policy.absenceDeductionMode === 'MULTIPLIER') {
        perDayRate = (basicSalary / workingDays) * policy.absenceDeductionMultiplier;
      }

      const unpaidLeaveDeduction = round2((absentDays + unpaidLeaveDays) * perDayRate);
      const halfDayDeduction = round2(halfDays * perDayRate * policy.halfDayDeductionFactor);

      const effectiveOtRate =
        overtimeRate > 0
          ? overtimeRate
          : (basicSalary / (workingDays * 8)) * policy.overtimeHourlyMultiplier;
      const overtimePay = round2(overtimeHours * effectiveOtRate);

      const adj = adjMap.get(emp.id);
      const bonuses = round2(adj?.bonuses ?? 0);
      const otherDeductions = round2(fixedDeductions + (adj?.otherDeductions ?? 0));

      const maxAdvanceRemaining = round2(
        emp.salaryAdvances.reduce(
          (s, adv) => s + Math.max(0, toNum(adv.amount) - toNum(adv.recoveredAmount)),
          0,
        ),
      );
      const scheduledAdvance = round2(
        emp.salaryAdvances.reduce(
          (s, adv) =>
            s +
            Math.min(
              toNum(adv.monthlyDeduction),
              Math.max(0, toNum(adv.amount) - toNum(adv.recoveredAmount)),
            ),
          0,
        ),
      );
      const advanceDeduction = round2(
        Math.min(maxAdvanceRemaining, adj?.advanceDeductionOverride ?? scheduledAdvance),
      );

      const grossSalary = round2(basicSalary + allowances + bonuses + overtimePay);
      const totalDeductions = round2(
        unpaidLeaveDeduction + halfDayDeduction + advanceDeduction + otherDeductions,
      );
      const netPayable = round2(Math.max(0, grossSalary - totalDeductions));

      const payroll = await tx.payroll.create({
        data: {
          branchId: actor.branchId,
          employeeId: emp.id,
          payrollMonth: input.payrollMonth,
          workingDays,
          presentDays: new Prisma.Decimal(presentDays),
          paidLeaveDays: new Prisma.Decimal(paidLeaveDays),
          unpaidLeaveDays: new Prisma.Decimal(unpaidLeaveDays),
          halfDays: new Prisma.Decimal(halfDays),
          absentDays: new Prisma.Decimal(absentDays),
          overtimeHours: new Prisma.Decimal(overtimeHours),
          overtimePay: new Prisma.Decimal(overtimePay),
          bonuses: new Prisma.Decimal(bonuses),
          unpaidLeaveDeduction: new Prisma.Decimal(unpaidLeaveDeduction),
          halfDayDeduction: new Prisma.Decimal(halfDayDeduction),
          advanceDeduction: new Prisma.Decimal(advanceDeduction),
          otherDeductions: new Prisma.Decimal(otherDeductions),
          grossSalary: new Prisma.Decimal(grossSalary),
          totalDeductions: new Prisma.Decimal(totalDeductions),
          netPayable: new Prisma.Decimal(netPayable),
          paidAmount: new Prisma.Decimal(0),
          status: 'DRAFT',
          isLocked: false,
          idempotencyKey: crypto.randomUUID(),
        },
      });

      const itemsToCreate: Array<{
        payrollId: string;
        itemType: 'EARNING' | 'DEDUCTION';
        code: string;
        description: string;
        amount: Prisma.Decimal;
      }> = [
        {
          payrollId: payroll.id,
          itemType: 'EARNING',
          code: 'BASIC',
          description: 'Basic Monthly Salary',
          amount: new Prisma.Decimal(basicSalary),
        },
      ];
      if (allowances > 0) {
        itemsToCreate.push({
          payrollId: payroll.id,
          itemType: 'EARNING',
          code: 'ALLOWANCES',
          description: 'House / Medical / Transport Allowances',
          amount: new Prisma.Decimal(allowances),
        });
      }
      if (overtimePay > 0) {
        itemsToCreate.push({
          payrollId: payroll.id,
          itemType: 'EARNING',
          code: 'OVERTIME',
          description: `Overtime (${overtimeHours} hrs)`,
          amount: new Prisma.Decimal(overtimePay),
        });
      }
      if (bonuses > 0) {
        itemsToCreate.push({
          payrollId: payroll.id,
          itemType: 'EARNING',
          code: 'BONUS',
          description: 'Authorized Bonus',
          amount: new Prisma.Decimal(bonuses),
        });
      }
      if (unpaidLeaveDeduction > 0) {
        itemsToCreate.push({
          payrollId: payroll.id,
          itemType: 'DEDUCTION',
          code: 'UNPAID_ABSENCE',
          description: `Absences & Unpaid Leaves (${absentDays + unpaidLeaveDays} days)`,
          amount: new Prisma.Decimal(unpaidLeaveDeduction),
        });
      }
      if (halfDayDeduction > 0) {
        itemsToCreate.push({
          payrollId: payroll.id,
          itemType: 'DEDUCTION',
          code: 'HALF_DAY',
          description: `Half Days (${halfDays} days)`,
          amount: new Prisma.Decimal(halfDayDeduction),
        });
      }
      if (advanceDeduction > 0) {
        itemsToCreate.push({
          payrollId: payroll.id,
          itemType: 'DEDUCTION',
          code: 'ADVANCE_RECOVERY',
          description: 'Salary Advance Recovery',
          amount: new Prisma.Decimal(advanceDeduction),
        });
      }
      if (otherDeductions > 0) {
        itemsToCreate.push({
          payrollId: payroll.id,
          itemType: 'DEDUCTION',
          code: 'OTHER_DEDUCTION',
          description: 'Fixed / Authorized Deductions',
          amount: new Prisma.Decimal(otherDeductions),
        });
      }

      const createdItems = [];
      for (const it of itemsToCreate) {
        createdItems.push(await tx.payrollItem.create({ data: it }));
      }

      results.push(
        mapPayroll({
          ...payroll,
          employee: emp,
          items: createdItems,
          salaryPayments: [],
        }),
      );
    }

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'PAYROLL_GENERATE',
        requestHash: input.payrollMonth,
        responseCode: 201,
        responseBody: results as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'PAYROLL_GENERATED',
        entityType: 'PAYROLL',
        newValues: { payrollMonth: input.payrollMonth, count: results.length, workingDays },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return results;
  });

  return createdList;
}

export async function finalizePayroll(
  input: FinalizePayrollInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PayrollRecordDto[]> {
  if (!input.payrollId && !input.payrollMonth) {
    throw new ApiError(400, 'TARGET_REQUIRED', 'Specify payrollId or payrollMonth to finalize');
  }

  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody as unknown as PayrollRecordDto[];

  const finalized = await db.$transaction(async (tx) => {
    const targets = await tx.payroll.findMany({
      where: {
        branchId: actor.branchId,
        ...(input.payrollId ? { id: input.payrollId } : { payrollMonth: input.payrollMonth! }),
      },
      include: { employee: true, items: true, salaryPayments: true },
    });

    if (targets.length === 0) {
      throw new ApiError(404, 'PAYROLL_NOT_FOUND', 'No generated payroll records found');
    }

    if (targets.some((p) => p.isLocked || p.status !== 'DRAFT' || p.expenseId !== null)) {
      throw new ApiError(
        409,
        'DUPLICATE_PAYROLL_POSTING',
        'Payroll has already been finalized and posted to expenses',
      );
    }

    let payrollCategory = await tx.expenseCategory.findFirst({ where: { code: 'PAYROLL' } });
    if (!payrollCategory) {
      payrollCategory = await tx.expenseCategory.create({
        data: {
          code: 'PAYROLL',
          name: 'Staff Salaries & Payroll',
          nameUr: 'عملے کی تنخواہیں',
          isSystem: true,
        },
      });
    }

    const updatedDtos: PayrollRecordDto[] = [];

    for (const p of targets) {
      // Recover scheduled advances once on finalization
      let toRecover = toNum(p.advanceDeduction);
      if (toRecover > 0) {
        const activeAdvs = await tx.salaryAdvance.findMany({
          where: { employeeId: p.employeeId, status: 'ACTIVE' },
          orderBy: { issuedAt: 'asc' },
        });
        for (const adv of activeAdvs) {
          if (toRecover <= 0) break;
          const remaining = Math.max(0, toNum(adv.amount) - toNum(adv.recoveredAmount));
          const take = Math.min(toRecover, remaining);
          if (take > 0) {
            const nextRec = round2(toNum(adv.recoveredAmount) + take);
            await tx.salaryAdvance.update({
              where: { id: adv.id },
              data: {
                recoveredAmount: new Prisma.Decimal(nextRec),
                status: nextRec >= toNum(adv.amount) ? 'SETTLED' : 'ACTIVE',
              },
            });
            toRecover = round2(toRecover - take);
          }
        }
      }

      // Post salary expense ONCE (no cash deduction yet — cash moves on SalaryPayment)
      const expense = await tx.expense.create({
        data: {
          branchId: actor.branchId,
          categoryId: payrollCategory.id,
          cashAccountId: null,
          amount: p.netPayable,
          expenseDate: new Date(`${p.payrollMonth}-01T00:00:00.000Z`),
          description: `Payroll ${p.payrollMonth} — ${p.employee.fullName} (${p.employee.empCode})`,
          idempotencyKey: crypto.randomUUID(),
          createdById: actor.userId,
        },
      });

      const now = new Date();
      const updated = await tx.payroll.update({
        where: { id: p.id },
        data: {
          status: 'FINALIZED',
          isLocked: true,
          finalizedById: actor.userId,
          finalizedAt: now,
          expenseId: expense.id,
          expensePostedAt: now,
        },
      });

      if (toNum(p.netPayable) > 0) {
        await postJournalEntryTx(tx, {
          branchId: actor.branchId,
          userId: actor.userId,
          sourceType: 'PAYROLL_FINALIZE',
          sourceId: p.id,
          description: `Payroll accrued ${p.payrollMonth} — ${p.employee.fullName}`,
          lines: [
            { accountCode: '5200', debit: toNum(p.netPayable), credit: 0 },
            { accountCode: '2100', debit: 0, credit: toNum(p.netPayable) },
          ],
        });
      }

      updatedDtos.push(
        mapPayroll({
          ...updated,
          employee: p.employee,
          items: p.items,
          salaryPayments: p.salaryPayments,
        }),
      );
    }

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'PAYROLL_FINALIZE',
        requestHash: input.payrollId ?? input.payrollMonth!,
        responseCode: 200,
        responseBody: updatedDtos as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'PAYROLL_FINALIZED',
        entityType: 'PAYROLL',
        newValues: {
          payrollMonth: input.payrollMonth ?? updatedDtos[0]?.payrollMonth,
          finalizedCount: updatedDtos.length,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return updatedDtos;
  });

  return finalized;
}

export async function authorizeLockedCorrection(
  payrollId: string,
  input: AuthorizeLockedCorrectionInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
): Promise<PayrollRecordDto> {
  const dto = await db.$transaction(async (tx) => {
    const p = await tx.payroll.findFirst({
      where: { id: payrollId, branchId: actor.branchId },
      include: { employee: true, items: true, salaryPayments: true },
    });
    if (!p) throw new ApiError(404, 'PAYROLL_NOT_FOUND', 'Payroll record not found');
    if (!p.isLocked) {
      throw new ApiError(
        400,
        'PAYROLL_NOT_LOCKED',
        'Draft payroll does not require locked override',
      );
    }

    const basicAndAllowances = toNum(p.grossSalary) - toNum(p.bonuses) - toNum(p.overtimePay);
    const nextBonuses = input.bonuses ?? toNum(p.bonuses);
    const nextOtPay = input.overtimePay ?? toNum(p.overtimePay);
    const nextOtherDed = input.otherDeductions ?? toNum(p.otherDeductions);

    const nextGross = round2(basicAndAllowances + nextBonuses + nextOtPay);
    const nextTotalDed = round2(
      toNum(p.unpaidLeaveDeduction) +
        toNum(p.halfDayDeduction) +
        toNum(p.advanceDeduction) +
        nextOtherDed,
    );
    const nextNet = round2(Math.max(0, nextGross - nextTotalDed));

    if (nextNet < toNum(p.paidAmount)) {
      throw new ApiError(
        400,
        'INVALID_CORRECTION',
        'Corrected net payable cannot be less than already paid salary',
      );
    }

    const nextStatus = toNum(p.paidAmount) >= nextNet && nextNet > 0 ? 'PAID' : 'FINALIZED';

    const updated = await tx.payroll.update({
      where: { id: p.id },
      data: {
        bonuses: new Prisma.Decimal(nextBonuses),
        overtimePay: new Prisma.Decimal(nextOtPay),
        otherDeductions: new Prisma.Decimal(nextOtherDed),
        grossSalary: new Prisma.Decimal(nextGross),
        totalDeductions: new Prisma.Decimal(nextTotalDed),
        netPayable: new Prisma.Decimal(nextNet),
        status: nextStatus,
      },
    });

    if (p.expenseId) {
      await tx.expense.update({
        where: { id: p.expenseId },
        data: { amount: new Prisma.Decimal(nextNet) },
      });
    }

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'PAYROLL_LOCKED_CORRECTION',
        entityType: 'PAYROLL',
        entityId: p.id,
        oldValues: {
          bonuses: toNum(p.bonuses),
          overtimePay: toNum(p.overtimePay),
          otherDeductions: toNum(p.otherDeductions),
          netPayable: toNum(p.netPayable),
        },
        newValues: {
          bonuses: nextBonuses,
          overtimePay: nextOtPay,
          otherDeductions: nextOtherDed,
          netPayable: nextNet,
          reason: input.reason,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return mapPayroll({
      ...updated,
      employee: p.employee,
      items: p.items,
      salaryPayments: p.salaryPayments,
    });
  });

  return dto;
}

export async function recordSalaryPayment(
  payrollId: string,
  input: PaySalaryInput,
  actor: ActorContext,
  db: PrismaClient = defaultPrisma,
) {
  const existingIdem = await db.idempotencyRecord.findUnique({
    where: { key: input.idempotencyKey },
  });
  if (existingIdem) return existingIdem.responseBody;

  const result = await db.$transaction(async (tx) => {
    const p = await tx.payroll.findFirst({
      where: { id: payrollId, branchId: actor.branchId },
      include: { employee: true },
    });
    if (!p) throw new ApiError(404, 'PAYROLL_NOT_FOUND', 'Payroll record not found');
    if (p.status !== 'FINALIZED' && p.status !== 'PAID') {
      throw new ApiError(
        400,
        'PAYROLL_NOT_FINALIZED',
        'Payroll must be finalized by Admin before recording salary payments',
      );
    }

    const amountDec = new Prisma.Decimal(input.amount);
    const nextPaid = p.paidAmount.add(amountDec);
    if (nextPaid.gt(p.netPayable)) {
      throw new ApiError(
        400,
        'OVERPAYMENT_NOT_ALLOWED',
        'Payment amount exceeds remaining unpaid salary',
      );
    }

    const payment = await tx.salaryPayment.create({
      data: {
        payrollId: p.id,
        paymentMethod: input.paymentMethod,
        amount: amountDec,
        referenceNo: input.referenceNo ?? null,
        idempotencyKey: input.idempotencyKey,
        paidById: actor.userId,
      },
    });

    const nextStatus = nextPaid.gte(p.netPayable) ? 'PAID' : 'FINALIZED';
    await tx.payroll.update({
      where: { id: p.id },
      data: { paidAmount: nextPaid, status: nextStatus },
    });

    // Cash / Bank outflow ONLY (never create a second Expense row)
    await postCashOrBankTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      direction: 'OUT',
      paymentMethod: input.paymentMethod,
      amountDec,
      category: 'PAYROLL',
      referenceType: 'SALARY_PAYMENT',
      referenceId: payment.id,
      referenceNo: input.referenceNo ?? null,
      description: `Salary payment ${p.payrollMonth} — ${p.employee.fullName}`,
    });

    const payAccCode =
      input.paymentMethod === 'CASH' || input.paymentMethod === 'MOBILE_WALLET' ? '1010' : '1020';
    await postJournalEntryTx(tx, {
      branchId: actor.branchId,
      userId: actor.userId,
      sourceType: 'SALARY_PAYMENT',
      sourceId: payment.id,
      description: `Salary disbursement ${p.payrollMonth} — ${p.employee.fullName}`,
      lines: [
        { accountCode: '2100', debit: input.amount, credit: 0 },
        { accountCode: payAccCode, debit: 0, credit: input.amount },
      ],
    });

    const payload = {
      paymentId: payment.id,
      payrollId: p.id,
      amountPaid: input.amount,
      totalPaid: toNum(nextPaid),
      remainingPayable: round2(toNum(p.netPayable.sub(nextPaid))),
      status: nextStatus,
    };

    await tx.idempotencyRecord.create({
      data: {
        branchId: actor.branchId,
        key: input.idempotencyKey,
        scope: 'SALARY_PAYMENT',
        requestHash: payment.id,
        responseCode: 201,
        responseBody: payload,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    await recordAuditLog(
      {
        branchId: actor.branchId,
        userId: actor.userId,
        action: 'SALARY_PAYMENT_RECORDED',
        entityType: 'PAYROLL',
        entityId: p.id,
        newValues: payload,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx as unknown as PrismaClient,
    );

    return payload;
  });

  return result;
}

export async function listPayrolls(
  branchId: string,
  filters: { month?: string; employeeId?: string },
  db: PrismaClient = defaultPrisma,
): Promise<PayrollRecordDto[]> {
  const rows = await db.payroll.findMany({
    where: {
      branchId,
      ...(filters.month ? { payrollMonth: filters.month } : {}),
      ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
    },
    include: {
      employee: {
        select: {
          empCode: true,
          fullName: true,
          designation: true,
          salaryPaymentMethod: true,
        },
      },
      items: true,
      salaryPayments: { orderBy: { paidAt: 'desc' } },
    },
    orderBy: [{ payrollMonth: 'desc' }, { createdAt: 'desc' }],
  });

  return rows.map(mapPayroll);
}

export async function getHrReports(
  branchId: string,
  month: string,
  db: PrismaClient = defaultPrisma,
): Promise<HrReportsDto> {
  const payrolls = await listPayrolls(branchId, { month }, db);
  const monthlyPayrollTotal = round2(payrolls.reduce((s, p) => s + p.netPayable, 0));
  const totalPaid = round2(payrolls.reduce((s, p) => s + p.paidAmount, 0));
  const totalOutstanding = round2(payrolls.reduce((s, p) => s + p.remainingPayable, 0));
  const totalAbsenceDeductions = round2(
    payrolls.reduce((s, p) => s + p.unpaidLeaveDeduction + p.halfDayDeduction, 0),
  );
  const totalOvertimePay = round2(payrolls.reduce((s, p) => s + p.overtimePay, 0));

  const outstandingSalaries = payrolls
    .filter((p) => p.remainingPayable > 0 && p.status !== 'VOIDED')
    .map((p) => ({
      payrollId: p.id,
      employeeName: p.employeeName,
      empCode: p.empCode,
      netPayable: p.netPayable,
      paidAmount: p.paidAmount,
      remainingPayable: p.remainingPayable,
      status: p.status,
    }));

  const paymentHistory = payrolls.flatMap((p) =>
    p.payments.map((sp) => ({
      paymentId: sp.id,
      payrollMonth: p.payrollMonth,
      employeeName: p.employeeName,
      paymentMethod: sp.paymentMethod,
      amount: sp.amount,
      referenceNo: sp.referenceNo,
      paidAt: sp.paidAt,
    })),
  );

  return {
    month,
    monthlyPayrollTotal,
    totalPaid,
    totalOutstanding,
    totalAbsenceDeductions,
    totalOvertimePay,
    outstandingSalaries,
    paymentHistory,
  };
}
