import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createInMemoryPartiesPrisma } from './inMemoryPartiesPrisma.js';

export async function createInMemoryHrPrisma() {
  const parties = await createInMemoryPartiesPrisma();
  const baseDb = parties.db as unknown as Record<string, unknown>;

  const settings: Array<Record<string, unknown>> = [];
  const employees: Array<Record<string, unknown>> = [];
  const salaryStructures: Array<Record<string, unknown>> = [];
  const attendanceShifts: Array<Record<string, unknown>> = [];
  const attendances: Array<Record<string, unknown>> = [];
  const salaryAdvances: Array<Record<string, unknown>> = [];
  const payrolls: Array<Record<string, unknown>> = [];
  const payrollItems: Array<Record<string, unknown>> = [];
  const salaryPayments: Array<Record<string, unknown>> = [];
  const expenseCategories: Array<Record<string, unknown>> = [
    {
      id: crypto.randomUUID(),
      code: 'PAYROLL',
      name: 'Staff Salaries & Payroll',
      nameUr: 'عملے کی تنخواہیں',
      isSystem: true,
      createdAt: new Date(),
    },
  ];
  const expenses: Array<Record<string, unknown>> = [];

  function hydrateEmployee(e: Record<string, unknown>) {
    return {
      ...e,
      salaryStructure: salaryStructures.find((ss) => ss.employeeId === e.id) ?? null,
      salaryAdvances: salaryAdvances.filter((sa) => sa.employeeId === e.id),
    };
  }

  function hydratePayroll(p: Record<string, unknown>) {
    const emp = employees.find((e) => e.id === p.employeeId) ?? {
      empCode: '-',
      fullName: 'Unknown',
      designation: '-',
      salaryPaymentMethod: 'CASH',
    };
    return {
      ...p,
      employee: emp,
      items: payrollItems.filter((it) => it.payrollId === p.id),
      salaryPayments: salaryPayments.filter((sp) => sp.payrollId === p.id),
    };
  }

  Object.assign(baseDb, {
    setting: {
      findFirst: async ({ where }: { where: { branchId?: string; key: string } }) =>
        settings.find(
          (s) => (!where.branchId || s.branchId === where.branchId) && s.key === where.key,
        ) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), updatedAt: new Date(), ...data };
        settings.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = settings.findIndex((s) => s.id === where.id);
        settings[idx] = { ...settings[idx]!, ...data, updatedAt: new Date() };
        return settings[idx]!;
      },
    },
    employee: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const or = (where?.OR as Array<Record<string, { contains?: string }>> | undefined) ?? [];
        const term = (or[0]?.fullName?.contains ?? '').toLowerCase();
        return employees
          .filter((e) => {
            if (e.deletedAt !== null) return false;
            if (where?.isActive !== undefined && e.isActive !== where.isActive) return false;
            if (!term) return true;
            return (
              String(e.fullName ?? '')
                .toLowerCase()
                .includes(term) ||
              String(e.empCode ?? '')
                .toLowerCase()
                .includes(term) ||
              String(e.designation ?? '')
                .toLowerCase()
                .includes(term)
            );
          })
          .map(hydrateEmployee);
      },
      findUnique: async ({
        where,
      }: {
        where: { id?: string; empCode?: string; cnic?: string };
      }) => {
        const row = employees.find((e) =>
          where.id
            ? e.id === where.id
            : where.empCode
              ? e.empCode === where.empCode
              : e.cnic === where.cnic,
        );
        return row ? hydrateEmployee(row) : null;
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const row = employees.find(
          (e) =>
            (!where.id || e.id === where.id) &&
            (!where.branchId || e.branchId === where.branchId) &&
            e.deletedAt === null,
        );
        return row ? hydrateEmployee(row) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          tenantId: null,
          userId: null,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        employees.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = employees.findIndex((e) => e.id === where.id);
        employees[idx] = { ...employees[idx]!, ...data, updatedAt: new Date() };
        return employees[idx]!;
      },
    },
    salaryStructure: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), updatedAt: new Date(), ...data };
        salaryStructures.push(row);
        return row;
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { employeeId: string };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const idx = salaryStructures.findIndex((s) => s.employeeId === where.employeeId);
        if (idx === -1) {
          const row = { id: crypto.randomUUID(), updatedAt: new Date(), ...create };
          salaryStructures.push(row);
          return row;
        }
        salaryStructures[idx] = { ...salaryStructures[idx]!, ...update, updatedAt: new Date() };
        return salaryStructures[idx]!;
      },
    },
    attendanceShift: {
      findMany: async () => attendanceShifts,
      findUnique: async ({ where }: { where: { id: string } }) =>
        attendanceShifts.find((s) => s.id === where.id) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), isActive: true, createdAt: new Date(), ...data };
        attendanceShifts.push(row);
        return row;
      },
    },
    attendance: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const wd = where?.workDate as { gte?: Date; lte?: Date } | undefined;
        return attendances.filter((a) => {
          if (where?.branchId && a.branchId !== where.branchId) return false;
          if (where?.employeeId && a.employeeId !== where.employeeId) return false;
          const t = (a.workDate as Date).getTime();
          if (wd?.gte && t < wd.gte.getTime()) return false;
          if (wd?.lte && t > wd.lte.getTime()) return false;
          return true;
        });
      },
      findFirst: async ({ where }: { where: { employeeId: string; workDate: Date } }) =>
        attendances.find(
          (a) =>
            a.employeeId === where.employeeId &&
            (a.workDate as Date).toISOString().slice(0, 10) ===
              where.workDate.toISOString().slice(0, 10),
        ) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        attendances.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = attendances.findIndex((a) => a.id === where.id);
        attendances[idx] = { ...attendances[idx]!, ...data, updatedAt: new Date() };
        return attendances[idx]!;
      },
    },
    salaryAdvance: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        salaryAdvances
          .filter(
            (sa) =>
              (!where?.employeeId || sa.employeeId === where.employeeId) &&
              (!where?.status || sa.status === where.status),
          )
          .map((sa) => {
            const emp = employees.find((e) => e.id === sa.employeeId) ?? {
              empCode: '-',
              fullName: 'Unknown',
            };
            return { ...sa, employee: emp };
          }),
      findUnique: async ({ where }: { where: { id: string } }) => {
        const sa = salaryAdvances.find((x) => x.id === where.id);
        if (!sa) return null;
        const emp = employees.find((e) => e.id === sa.employeeId)!;
        return { ...sa, employee: emp };
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), issuedAt: new Date(), ...data };
        salaryAdvances.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = salaryAdvances.findIndex((sa) => sa.id === where.id);
        salaryAdvances[idx] = { ...salaryAdvances[idx]!, ...data };
        return salaryAdvances[idx]!;
      },
    },
    payroll: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        payrolls
          .filter(
            (p) =>
              (!where?.branchId || p.branchId === where.branchId) &&
              (!where?.payrollMonth || p.payrollMonth === where.payrollMonth) &&
              (!where?.employeeId || p.employeeId === where.employeeId) &&
              (!where?.id || p.id === where.id),
          )
          .map(hydratePayroll),
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const row = payrolls.find(
          (p) =>
            (!where.id || p.id === where.id) && (!where.branchId || p.branchId === where.branchId),
        );
        return row ? hydratePayroll(row) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          expenseId: null,
          expensePostedAt: null,
          finalizedById: null,
          finalizedAt: null,
          createdAt: new Date(),
          ...data,
        };
        payrolls.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = payrolls.findIndex((p) => p.id === where.id);
        payrolls[idx] = { ...payrolls[idx]!, ...data };
        return payrolls[idx]!;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const idx = payrolls.findIndex((p) => p.id === where.id);
        if (idx >= 0) payrolls.splice(idx, 1);
      },
    },
    payrollItem: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data };
        payrollItems.push(row);
        return row;
      },
    },
    salaryPayment: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), paidAt: new Date(), ...data };
        salaryPayments.push(row);
        return row;
      },
    },
    expenseCategory: {
      findFirst: async ({ where }: { where: { code: string } }) =>
        expenseCategories.find((c) => c.code === where.code) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        expenseCategories.push(row);
        return row;
      },
    },
    expense: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        expenses.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = expenses.findIndex((e) => e.id === where.id);
        expenses[idx] = { ...expenses[idx]!, ...data };
        return expenses[idx]!;
      },
    },
  });

  return {
    ...parties,
    db: baseDb as unknown as PrismaClient,
    employees,
    attendances,
    salaryAdvances,
    payrolls,
    expenses,
  };
}
