import { z } from 'zod';
import { uuidSchema } from './index.js';

export const employmentStatusEnum = z.enum([
  'ACTIVE',
  'ON_PROBATION',
  'ON_LEAVE',
  'RESIGNED',
  'TERMINATED',
]);

export const salaryPaymentMethodEnum = z.enum(['CASH', 'BANK_TRANSFER', 'MOBILE_WALLET', 'CARD']);

export const createEmployeeSchema = z.object({
  empCode: z.string().trim().min(2).max(32),
  fullName: z.string().trim().min(2).max(150),
  cnic: z.string().trim().max(20).optional().nullable(),
  phone: z.string().trim().min(5).max(32),
  address: z.string().trim().max(300).optional().nullable(),
  designation: z.string().trim().min(2).max(100),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  salaryPaymentMethod: salaryPaymentMethodEnum.default('BANK_TRANSFER'),
  employmentStatus: employmentStatusEnum.default('ACTIVE'),
  emergencyContactName: z.string().trim().max(120).optional().nullable(),
  emergencyContactPhone: z.string().trim().max(32).optional().nullable(),
  basicSalary: z.coerce.number().min(0),
  houseAllowance: z.coerce.number().min(0).default(0),
  medicalAllowance: z.coerce.number().min(0).default(0),
  transportAllowance: z.coerce.number().min(0).default(0),
  fixedDeductions: z.coerce.number().min(0).default(0),
  overtimeRate: z.coerce.number().min(0).default(0),
});

export const updateEmployeeSchema = createEmployeeSchema.partial();

export const attendanceStatusEnum = z.enum([
  'PRESENT',
  'ABSENT',
  'LATE',
  'HALF_DAY',
  'ON_LEAVE',
  'PAID_LEAVE',
  'UNPAID_LEAVE',
  'WEEKLY_OFF',
  'HOLIDAY',
]);

export const markAttendanceSchema = z.object({
  employeeId: uuidSchema,
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: attendanceStatusEnum,
  checkIn: z.string().datetime().optional().nullable(),
  checkOut: z.string().datetime().optional().nullable(),
  overtimeHours: z.coerce.number().min(0).max(24).default(0),
  isManual: z.boolean().default(true),
  shiftId: uuidSchema.optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  correctionReason: z.string().trim().max(255).optional().nullable(),
});

export const createShiftSchema = z.object({
  name: z.string().trim().min(2).max(80),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  gracePeriodMinutes: z.coerce.number().int().min(0).max(120).default(15),
});

export const issueAdvanceSchema = z.object({
  employeeId: uuidSchema,
  amount: z.coerce.number().positive(),
  monthlyDeduction: z.coerce.number().positive(),
  paymentMethod: salaryPaymentMethodEnum.default('CASH'),
  notes: z.string().trim().max(300).optional().nullable(),
  idempotencyKey: uuidSchema,
});

export const repayAdvanceSchema = z.object({
  amount: z.coerce.number().positive(),
  paymentMethod: salaryPaymentMethodEnum.default('CASH'),
  idempotencyKey: uuidSchema,
});

export const payrollPolicySchema = z.object({
  workingDaysBasis: z.enum(['FIXED_DAYS', 'CALENDAR_MONTH_DAYS']).default('FIXED_DAYS'),
  standardWorkingDaysPerMonth: z.coerce.number().int().min(20).max(31).default(26),
  absenceDeductionMode: z
    .enum(['PER_DAY_BASIC', 'PER_DAY_GROSS', 'MULTIPLIER', 'NONE'])
    .default('PER_DAY_BASIC'),
  absenceDeductionMultiplier: z.coerce.number().min(0).max(3).default(1),
  halfDayDeductionFactor: z.coerce.number().min(0).max(1).default(0.5),
  overtimeHourlyMultiplier: z.coerce.number().min(1).max(4).default(1.5),
  defaultShiftStartTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default('09:00'),
  lateGraceMinutes: z.coerce.number().int().min(0).max(120).default(15),
});

export const generatePayrollSchema = z.object({
  payrollMonth: z.string().regex(/^\d{4}-\d{2}$/),
  workingDaysOverride: z.coerce.number().int().min(1).max(31).optional(),
  adjustments: z
    .array(
      z.object({
        employeeId: uuidSchema,
        bonuses: z.coerce.number().min(0).default(0),
        otherDeductions: z.coerce.number().min(0).default(0),
        advanceDeductionOverride: z.coerce.number().min(0).optional(),
      }),
    )
    .optional(),
  idempotencyKey: uuidSchema,
});

export const finalizePayrollSchema = z.object({
  payrollMonth: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  payrollId: uuidSchema.optional(),
  idempotencyKey: uuidSchema,
});

export const authorizeLockedCorrectionSchema = z.object({
  bonuses: z.coerce.number().min(0).optional(),
  otherDeductions: z.coerce.number().min(0).optional(),
  overtimePay: z.coerce.number().min(0).optional(),
  reason: z.string().trim().min(5).max(300),
});

export const paySalarySchema = z.object({
  paymentMethod: salaryPaymentMethodEnum,
  amount: z.coerce.number().positive(),
  referenceNo: z.string().trim().max(100).optional(),
  idempotencyKey: uuidSchema,
});

export type CreateEmployeeInput = z.input<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.input<typeof updateEmployeeSchema>;
export type MarkAttendanceInput = z.input<typeof markAttendanceSchema>;
export type IssueAdvanceInput = z.input<typeof issueAdvanceSchema>;
export type RepayAdvanceInput = z.input<typeof repayAdvanceSchema>;
export type PayrollPolicyConfig = z.infer<typeof payrollPolicySchema>;
export type GeneratePayrollInput = z.input<typeof generatePayrollSchema>;
export type FinalizePayrollInput = z.input<typeof finalizePayrollSchema>;
export type AuthorizeLockedCorrectionInput = z.input<typeof authorizeLockedCorrectionSchema>;
export type PaySalaryInput = z.input<typeof paySalarySchema>;
