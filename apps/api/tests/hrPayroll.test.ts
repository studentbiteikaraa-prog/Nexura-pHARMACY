import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createInMemoryHrPrisma } from './helpers/inMemoryHrPrisma.js';

async function loginAs(
  app: ReturnType<typeof createApp>,
  identifier: string,
  password: string,
): Promise<string[]> {
  const res = await request(app).post('/api/v1/auth/login').send({ identifier, password });
  assert.equal(res.status, 200);
  const cookies = res.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  return cookies;
}

test('Phase 8: Employees, Attendance, Configurable Payroll, Advances, Expense Guard & Partial Salary Payments', async () => {
  const mem = await createInMemoryHrPrisma();
  const app = createApp(mem.db);

  const adminCookies = await loginAs(app, 'admin.test', 'AdminPass@2026');
  const cashierCookies = await loginAs(app, 'cashier.test', 'CashierPass@2026');

  // 1. Cashier must be blocked from HR/Payroll endpoints
  const blockedHr = await request(app).get('/api/v1/hr/employees').set('Cookie', cashierCookies);
  assert.equal(blockedHr.status, 403);

  // 2. Configure Payroll Policy: 26 working days, PER_DAY_BASIC absence deduction, 0.5 half-day factor
  const policyRes = await request(app)
    .put('/api/v1/hr/payroll/policy')
    .set('Cookie', adminCookies)
    .send({
      workingDaysBasis: 'FIXED_DAYS',
      standardWorkingDaysPerMonth: 26,
      absenceDeductionMode: 'PER_DAY_BASIC',
      absenceDeductionMultiplier: 1,
      halfDayDeductionFactor: 0.5,
      overtimeHourlyMultiplier: 1.5,
      defaultShiftStartTime: '09:00',
      lateGraceMinutes: 15,
    });
  assert.equal(policyRes.status, 200);

  // 3. Create 2 Employees:
  // Emp A (Full attendance + overtime + advance): Basic 26,000, OT rate 200/hr
  const empARes = await request(app).post('/api/v1/hr/employees').set('Cookie', adminCookies).send({
    empCode: 'EMP-101',
    fullName: 'Dr. Ayesha Khan',
    phone: '0300-1112233',
    address: 'Model Town, Lahore',
    designation: 'Lead Pharmacist',
    joiningDate: '2026-01-10',
    salaryPaymentMethod: 'BANK_TRANSFER',
    employmentStatus: 'ACTIVE',
    emergencyContactName: 'Hamza Khan',
    emergencyContactPhone: '0300-9998877',
    basicSalary: 26000,
    overtimeRate: 200,
  });
  assert.equal(empARes.status, 201);
  const empAId = empARes.body.data.id as string;

  // Emp B (Absences, Half-days, Paid & Unpaid Leaves, Weekly Off, Holiday): Basic 26,000 (1,000/day)
  const empBRes = await request(app).post('/api/v1/hr/employees').set('Cookie', adminCookies).send({
    empCode: 'EMP-102',
    fullName: 'Salman Ahmed',
    phone: '0321-4445566',
    designation: 'Pharmacy Assistant',
    joiningDate: '2026-03-01',
    salaryPaymentMethod: 'CASH',
    basicSalary: 26000,
  });
  assert.equal(empBRes.status, 201);
  const empBId = empBRes.body.data.id as string;

  // 4. Mark Attendance in 2026-11
  // Emp A: Present + late check-in (09:30 -> isLate=true) + 3 hrs overtime; then correct OT from 3 to 4 hrs (audit log)
  const attA1 = await request(app).post('/api/v1/hr/attendance').set('Cookie', adminCookies).send({
    employeeId: empAId,
    workDate: '2026-11-02',
    status: 'PRESENT',
    checkIn: '2026-11-02T09:30:00.000Z',
    checkOut: '2026-11-02T20:00:00.000Z',
    overtimeHours: 3,
  });
  assert.equal(attA1.status, 200);
  assert.equal(attA1.body.data.isLate, true);

  const attACorr = await request(app)
    .post('/api/v1/hr/attendance')
    .set('Cookie', adminCookies)
    .send({
      employeeId: empAId,
      workDate: '2026-11-02',
      status: 'PRESENT',
      overtimeHours: 4,
      correctionReason: 'Approved 1 extra evening inventory hour',
    });
  assert.equal(attACorr.status, 200);
  assert.equal(attACorr.body.data.overtimeHours, 4);
  assert.ok(mem.auditLogs.some((a) => a.action === 'ATTENDANCE_CORRECTED'));

  // Emp B: 1 ABSENT, 1 UNPAID_LEAVE (= 2 unpaid days * 1000 = 2000 ded), 1 HALF_DAY (500 ded), 1 PAID_LEAVE (0 ded), 1 WEEKLY_OFF, 1 HOLIDAY
  for (const [date, st] of [
    ['2026-11-02', 'ABSENT'],
    ['2026-11-03', 'UNPAID_LEAVE'],
    ['2026-11-04', 'HALF_DAY'],
    ['2026-11-05', 'PAID_LEAVE'],
    ['2026-11-06', 'WEEKLY_OFF'],
    ['2026-11-07', 'HOLIDAY'],
  ] as const) {
    const r = await request(app)
      .post('/api/v1/hr/attendance')
      .set('Cookie', adminCookies)
      .send({ employeeId: empBId, workDate: date, status: st });
    assert.equal(r.status, 200);
  }

  const dashRes = await request(app)
    .get('/api/v1/hr/attendance/dashboard?date=2026-11-02&month=2026-11')
    .set('Cookie', adminCookies);
  assert.equal(dashRes.status, 200);
  assert.equal(dashRes.body.data.presentCount, 1);
  assert.equal(dashRes.body.data.absentCount, 1);
  assert.equal(dashRes.body.data.lateCount, 1);

  // 5. Issue Salary Advance PKR 5,000 to Emp A (monthly deduction PKR 2,000)
  const advRes = await request(app).post('/api/v1/hr/advances').set('Cookie', adminCookies).send({
    employeeId: empAId,
    amount: 5000,
    monthlyDeduction: 2000,
    paymentMethod: 'CASH',
    notes: 'Medical emergency advance',
    idempotencyKey: crypto.randomUUID(),
  });
  assert.equal(advRes.status, 201);
  assert.equal(advRes.body.data.remainingBalance, 5000);

  // 6. Generate Payroll for 2026-11 (with PKR 1,200 bonus for Emp A)
  const genRes = await request(app)
    .post('/api/v1/hr/payroll/generate')
    .set('Cookie', adminCookies)
    .send({
      payrollMonth: '2026-11',
      adjustments: [{ employeeId: empAId, bonuses: 1200, otherDeductions: 0 }],
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(genRes.status, 201);
  const payrolls = genRes.body.data as Array<{
    id: string;
    employeeId: string;
    overtimePay: number;
    unpaidLeaveDeduction: number;
    halfDayDeduction: number;
    advanceDeduction: number;
    netPayable: number;
  }>;
  const pA = payrolls.find((p) => p.employeeId === empAId)!;
  const pB = payrolls.find((p) => p.employeeId === empBId)!;

  // Emp A: 26,000 basic + 1,200 bonus + (4 * 200 = 800 OT) - 2,000 advance = 26,000 net
  assert.equal(pA.overtimePay, 800);
  assert.equal(pA.advanceDeduction, 2000);
  assert.equal(pA.netPayable, 26000);

  // Emp B: 26,000 basic - 2,000 absence/unpaid - 500 half-day = 23,500 net (paid leave & holiday/off = 0 deduction)
  assert.equal(pB.unpaidLeaveDeduction, 2000);
  assert.equal(pB.halfDayDeduction, 500);
  assert.equal(pB.netPayable, 23500);

  // 7. Approve / Finalize Payroll -> posts Expense ONCE per employee (2 expenses), recovers advance, locks payroll
  const finRes = await request(app)
    .post('/api/v1/hr/payroll/finalize')
    .set('Cookie', adminCookies)
    .send({ payrollMonth: '2026-11', idempotencyKey: crypto.randomUUID() });
  assert.equal(finRes.status, 200);
  assert.equal(mem.expenses.length, 2);

  // Check advance balance dropped from 5000 -> 3000
  const advListRes = await request(app)
    .get(`/api/v1/hr/advances?employeeId=${empAId}`)
    .set('Cookie', adminCookies);
  assert.equal(advListRes.body.data[0].remainingBalance, 3000);

  // Duplicate salary posting attempt (even with fresh idempotencyKey) MUST fail with 409 and NOT add Expenses
  const dupFinRes = await request(app)
    .post('/api/v1/hr/payroll/finalize')
    .set('Cookie', adminCookies)
    .send({ payrollMonth: '2026-11', idempotencyKey: crypto.randomUUID() });
  assert.equal(dupFinRes.status, 409);
  assert.equal(mem.expenses.length, 2);

  // 8. Partial & Full Salary Payments for Emp A -> records BankTransaction OUT, NEVER adds duplicate Expense
  const pay1Res = await request(app)
    .post(`/api/v1/hr/payroll/${pA.id}/payments`)
    .set('Cookie', adminCookies)
    .send({
      paymentMethod: 'BANK_TRANSFER',
      amount: 10000,
      referenceNo: 'SAL-NOV-1',
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(pay1Res.status, 201);
  assert.equal(pay1Res.body.data.status, 'FINALIZED');
  assert.equal(pay1Res.body.data.remainingPayable, 16000);

  // Overpayment must fail with 400
  const overPayRes = await request(app)
    .post(`/api/v1/hr/payroll/${pA.id}/payments`)
    .set('Cookie', adminCookies)
    .send({
      paymentMethod: 'BANK_TRANSFER',
      amount: 17000,
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(overPayRes.status, 400);

  const pay2Res = await request(app)
    .post(`/api/v1/hr/payroll/${pA.id}/payments`)
    .set('Cookie', adminCookies)
    .send({
      paymentMethod: 'BANK_TRANSFER',
      amount: 16000,
      referenceNo: 'SAL-NOV-2',
      idempotencyKey: crypto.randomUUID(),
    });
  assert.equal(pay2Res.status, 201);
  assert.equal(pay2Res.body.data.status, 'PAID');
  assert.equal(pay2Res.body.data.remainingPayable, 0);

  // Still ONLY 2 Expense records total (no double-counting!) and 2 BankTransaction PAYROLL outflows
  assert.equal(mem.expenses.length, 2);
  assert.equal(mem.bankTransactions.filter((b) => b.category === 'PAYROLL').length, 2);

  // 9. Authorized post-finalization correction on Emp B updates netPayable + single linked Expense + AuditLog
  const corrRes = await request(app)
    .post(`/api/v1/hr/payroll/${pB.id}/correction`)
    .set('Cookie', adminCookies)
    .send({
      bonuses: 500,
      reason: 'Festival performance bonus approved by owner',
    });
  assert.equal(corrRes.status, 200);
  assert.equal(corrRes.body.data.netPayable, 24000);
  assert.ok(mem.auditLogs.some((a) => a.action === 'PAYROLL_LOCKED_CORRECTION'));

  // 10. HR Reports check
  const repRes = await request(app)
    .get('/api/v1/hr/reports?month=2026-11')
    .set('Cookie', adminCookies);
  assert.equal(repRes.status, 200);
  assert.equal(repRes.body.data.monthlyPayrollTotal, 50000); // 26,000 + 24,000
  assert.equal(repRes.body.data.totalPaid, 26000);
  assert.equal(repRes.body.data.totalOutstanding, 24000);
  assert.equal(repRes.body.data.totalAbsenceDeductions, 2500);
  assert.equal(repRes.body.data.totalOvertimePay, 800);
});
