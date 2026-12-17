import { Router } from 'express';
import {
  authorizeLockedCorrectionSchema,
  createEmployeeSchema,
  createShiftSchema,
  finalizePayrollSchema,
  generatePayrollSchema,
  issueAdvanceSchema,
  markAttendanceSchema,
  paySalarySchema,
  payrollPolicySchema,
  PERMISSIONS,
  repayAdvanceSchema,
  updateEmployeeSchema,
  uuidSchema,
} from '@pharmacy-erp/shared';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/database.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.middleware.js';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  authorizeLockedCorrection,
  createAttendanceShift,
  createEmployee,
  finalizePayroll,
  generatePayroll,
  getAttendanceDashboard,
  getHrReports,
  getPayrollPolicy,
  issueSalaryAdvance,
  listAttendanceShifts,
  listEmployeeAttendance,
  listEmployees,
  listPayrolls,
  listSalaryAdvances,
  markAttendance,
  recordSalaryPayment,
  repaySalaryAdvance,
  updateEmployee,
  updatePayrollPolicy,
} from '../../services/hr.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export function createHrRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(db);

  router.use(authenticate);

  const actorOf = (req: import('express').Request) => ({
    userId: req.auth!.user.id,
    branchId: req.auth!.user.branchId,
    ipAddress: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  });

  // Employees
  router.get(
    '/employees',
    requireAnyPermission(PERMISSIONS.PAYROLL_VIEW, PERMISSIONS.PAYROLL_MANAGE),
    async (req, res, next) => {
      try {
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const rows = await listEmployees(req.auth!.user.branchId, search, db);
        sendSuccess(res, rows);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/employees',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ body: createEmployeeSchema }),
    async (req, res, next) => {
      try {
        const created = await createEmployee(req.body, actorOf(req), db);
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/employees/:id',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ params: z.object({ id: uuidSchema }), body: updateEmployeeSchema }),
    async (req, res, next) => {
      try {
        const updated = await updateEmployee(req.params.id!, req.body, actorOf(req), db);
        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  // Shifts & Attendance
  router.get(
    '/shifts',
    requireAnyPermission(PERMISSIONS.PAYROLL_VIEW, PERMISSIONS.PAYROLL_MANAGE),
    async (req, res, next) => {
      try {
        sendSuccess(res, await listAttendanceShifts(req.auth!.user.branchId, db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/shifts',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ body: createShiftSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await createAttendanceShift(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/attendance/dashboard',
    requireAnyPermission(PERMISSIONS.PAYROLL_VIEW, PERMISSIONS.PAYROLL_MANAGE),
    async (req, res, next) => {
      try {
        const today = new Date().toISOString().slice(0, 10);
        const date =
          typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
            ? req.query.date
            : today;
        const month =
          typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
            ? req.query.month
            : date.slice(0, 7);
        sendSuccess(res, await getAttendanceDashboard(req.auth!.user.branchId, date, month, db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/attendance/employee/:employeeId',
    requireAnyPermission(PERMISSIONS.PAYROLL_VIEW, PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ params: z.object({ employeeId: uuidSchema }) }),
    async (req, res, next) => {
      try {
        const month =
          typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
            ? req.query.month
            : undefined;
        sendSuccess(
          res,
          await listEmployeeAttendance(req.auth!.user.branchId, req.params.employeeId!, month, db),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/attendance',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ body: markAttendanceSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await markAttendance(req.body, actorOf(req), db));
      } catch (err) {
        next(err);
      }
    },
  );

  // Advances
  router.get(
    '/advances',
    requireAnyPermission(PERMISSIONS.PAYROLL_VIEW, PERMISSIONS.PAYROLL_MANAGE),
    async (req, res, next) => {
      try {
        const employeeId =
          typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined;
        sendSuccess(res, await listSalaryAdvances(req.auth!.user.branchId, employeeId, db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/advances',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ body: issueAdvanceSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await issueSalaryAdvance(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/advances/:id/repay',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ params: z.object({ id: uuidSchema }), body: repayAdvanceSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await repaySalaryAdvance(req.params.id!, req.body, actorOf(req), db));
      } catch (err) {
        next(err);
      }
    },
  );

  // Payroll Policy & Processing
  router.get(
    '/payroll/policy',
    requireAnyPermission(PERMISSIONS.PAYROLL_VIEW, PERMISSIONS.PAYROLL_MANAGE),
    async (req, res, next) => {
      try {
        sendSuccess(res, await getPayrollPolicy(req.auth!.user.branchId, db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/payroll/policy',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ body: payrollPolicySchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await updatePayrollPolicy(req.body, actorOf(req), db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/payroll',
    requireAnyPermission(PERMISSIONS.PAYROLL_VIEW, PERMISSIONS.PAYROLL_MANAGE),
    async (req, res, next) => {
      try {
        const month =
          typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
            ? req.query.month
            : undefined;
        const employeeId =
          typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined;
        sendSuccess(res, await listPayrolls(req.auth!.user.branchId, { month, employeeId }, db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/payroll/generate',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ body: generatePayrollSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await generatePayroll(req.body, actorOf(req), db), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/payroll/finalize',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ body: finalizePayrollSchema }),
    async (req, res, next) => {
      try {
        sendSuccess(res, await finalizePayroll(req.body, actorOf(req), db));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/payroll/:id/correction',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({
      params: z.object({ id: uuidSchema }),
      body: authorizeLockedCorrectionSchema,
    }),
    async (req, res, next) => {
      try {
        sendSuccess(
          res,
          await authorizeLockedCorrection(req.params.id!, req.body, actorOf(req), db),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/payroll/:id/payments',
    requirePermission(PERMISSIONS.PAYROLL_MANAGE),
    validateRequest({ params: z.object({ id: uuidSchema }), body: paySalarySchema }),
    async (req, res, next) => {
      try {
        sendSuccess(
          res,
          await recordSalaryPayment(req.params.id!, req.body, actorOf(req), db),
          201,
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/reports',
    requireAnyPermission(PERMISSIONS.PAYROLL_VIEW, PERMISSIONS.PAYROLL_MANAGE),
    async (req, res, next) => {
      try {
        const defaultMonth = new Date().toISOString().slice(0, 7);
        const month =
          typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
            ? req.query.month
            : defaultMonth;
        sendSuccess(res, await getHrReports(req.auth!.user.branchId, month, db));
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
