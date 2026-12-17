import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createInMemoryHrPrisma } from './inMemoryHrPrisma.js';

export async function createInMemoryAccountingPrisma() {
  const hr = await createInMemoryHrPrisma();
  const baseDb = hr.db as unknown as Record<string, unknown>;

  const recurringExpenses: Array<Record<string, unknown>> = [];
  const accounts: Array<Record<string, unknown>> = [];
  const journalEntries: Array<Record<string, unknown>> = [];
  const journalLines: Array<Record<string, unknown>> = [];

  // Re-wire expenseCategories/expenses arrays exposed by hr so accounting.service reads/writes them seamlessly
  const origExpCat = baseDb.expenseCategory as Record<string, (...args: unknown[]) => unknown>;
  const origExp = baseDb.expense as Record<string, (...args: unknown[]) => unknown>;
  const origCashTx = baseDb.cashTransaction as Record<string, (...args: unknown[]) => unknown>;
  const origBankTx = baseDb.bankTransaction as Record<string, (...args: unknown[]) => unknown>;
  const origCashAcc = baseDb.cashAccount as Record<string, (...args: unknown[]) => unknown>;
  const origSale = baseDb.sale as Record<string, (...args: unknown[]) => unknown>;
  const origSaleItem = baseDb.saleItem as Record<string, (...args: unknown[]) => unknown>;
  const origSaleItemBatch = baseDb.saleItemBatch as Record<string, (...args: unknown[]) => unknown>;
  const origSaleReturn = baseDb.saleReturn as Record<string, (...args: unknown[]) => unknown>;
  const origSaleReturnItem = baseDb.saleReturnItem as Record<
    string,
    (...args: unknown[]) => unknown
  >;

  const expenseCategoriesList: Array<Record<string, unknown>> = [];
  const seedPayroll = await origExpCat.findFirst!({ where: { code: 'PAYROLL' } });
  if (seedPayroll) expenseCategoriesList.push(seedPayroll as Record<string, unknown>);

  const cashAccountList: Array<Record<string, unknown>> = [];
  const cashTxList: Array<Record<string, unknown>> = [];
  const bankTxList: Array<Record<string, unknown>> = [];
  const localSaleItems: Array<Record<string, unknown>> = [];
  const localSaleItemBatches: Array<Record<string, unknown>> = [];
  const localSaleReturns: Array<Record<string, unknown>> = [];
  const localSaleReturnItems: Array<Record<string, unknown>> = [];

  function hydrateExpense(e: Record<string, unknown>) {
    const cat = expenseCategoriesList.find((c) => c.id === e.categoryId) ?? {
      code: 'OTHER',
      name: 'Other',
    };
    const acc = cashAccountList.find((a) => a.id === e.cashAccountId) ?? null;
    return {
      ...e,
      category: cat,
      cashAccount: acc,
    };
  }

  Object.assign(baseDb, {
    sale: {
      ...origSale,
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const statusFilter = where?.status as string | { in?: string[] } | undefined;
        const sd = where?.saleDate as { gte?: Date; lte?: Date } | undefined;
        const hydrated = await Promise.all(
          hr.sales.map((s) => origSale.findUnique!({ where: { id: s.id } })),
        );
        return (hydrated as Array<Record<string, unknown>>).filter((s) => {
          if (!s) return false;
          if (where?.branchId && s.branchId !== where.branchId) return false;
          if (where?.cashierId && s.cashierId !== where.cashierId) return false;
          if (typeof statusFilter === 'string' && s.status !== statusFilter) return false;
          if (
            typeof statusFilter === 'object' &&
            statusFilter?.in &&
            !statusFilter.in.includes(String(s.status))
          ) {
            return false;
          }
          const d = (s.saleDate as Date).getTime();
          if (sd?.gte && d < sd.gte.getTime()) return false;
          if (sd?.lte && d > sd.lte.getTime()) return false;
          return true;
        });
      },
    },
    saleItem: {
      ...origSaleItem,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = (await origSaleItem.create!({ data })) as Record<string, unknown>;
        localSaleItems.push(row);
        return row;
      },
    },
    saleItemBatch: {
      ...origSaleItemBatch,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = (await origSaleItemBatch.create!({ data })) as Record<string, unknown>;
        localSaleItemBatches.push(row);
        return row;
      },
    },
    saleReturn: {
      ...origSaleReturn,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = (await origSaleReturn.create!({ data })) as Record<string, unknown>;
        localSaleReturns.push(row);
        return row;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const ca = where?.createdAt as { gte?: Date; lte?: Date } | undefined;
        return localSaleReturns
          .filter((r) => {
            if (where?.branchId && r.branchId !== where.branchId) return false;
            const d = (r.createdAt as Date).getTime();
            if (ca?.gte && d < ca.gte.getTime()) return false;
            if (ca?.lte && d > ca.lte.getTime()) return false;
            return true;
          })
          .map((r) => ({
            ...r,
            items: localSaleReturnItems
              .filter((ri) => ri.saleReturnId === r.id)
              .map((ri) => ({
                ...ri,
                saleItem: {
                  ...(localSaleItems.find((si) => si.id === ri.saleItemId) ?? {}),
                  batches: localSaleItemBatches.filter((sib) => sib.saleItemId === ri.saleItemId),
                },
              })),
          }));
      },
    },
    saleReturnItem: {
      ...origSaleReturnItem,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = (await origSaleReturnItem.create!({ data })) as Record<string, unknown>;
        localSaleReturnItems.push(row);
        return row;
      },
    },
    expenseCategory: {
      findMany: async () => expenseCategoriesList,
      findFirst: async ({ where }: { where: { code: string } }) =>
        expenseCategoriesList.find((c) => c.code === where.code) ?? null,
      findUnique: async ({ where }: { where: { id: string } }) =>
        expenseCategoriesList.find((c) => c.id === where.id) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        expenseCategoriesList.push(row);
        return row;
      },
    },
    expense: {
      ...origExp,
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const ed = where?.expenseDate as { gte?: Date; lte?: Date } | undefined;
        return hr.expenses
          .filter((e) => {
            if (where?.branchId && e.branchId !== where.branchId) return false;
            if (where?.categoryId && e.categoryId !== where.categoryId) return false;
            if (where?.approvalStatus && e.approvalStatus !== where.approvalStatus) return false;
            const d = (e.expenseDate as Date).getTime();
            if (ed?.gte && d < ed.gte.getTime()) return false;
            if (ed?.lte && d > ed.lte.getTime()) return false;
            return true;
          })
          .map(hydrateExpense);
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const row = hr.expenses.find((e) => {
          if (where.id && e.id !== where.id) return false;
          if (where.branchId && e.branchId !== where.branchId) return false;
          if (where.recurringExpenseId && e.recurringExpenseId !== where.recurringExpenseId) {
            return false;
          }
          if (
            where.expenseDate instanceof Date &&
            (e.expenseDate as Date).toISOString().slice(0, 10) !==
              where.expenseDate.toISOString().slice(0, 10)
          ) {
            return false;
          }
          return true;
        });
        return row ? hydrateExpense(row) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: (data.id as string) ?? crypto.randomUUID(),
          approvalStatus: 'APPROVED',
          approvedAt: null,
          recurringExpenseId: null,
          expenseType: 'ONE_TIME',
          paymentMethod: 'CASH',
          receiptUrl: null,
          createdAt: new Date(),
          ...data,
        };
        hr.expenses.push(row);
        return row;
      },
    },
    recurringExpense: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const nd = where?.nextDueDate as { lte?: Date } | undefined;
        return recurringExpenses
          .filter((r) => {
            if (where?.branchId && r.branchId !== where.branchId) return false;
            if (where?.isActive !== undefined && r.isActive !== where.isActive) return false;
            if (nd?.lte && (r.nextDueDate as Date).getTime() > nd.lte.getTime()) return false;
            return true;
          })
          .map((r) => {
            const cat = expenseCategoriesList.find((c) => c.id === r.categoryId) ?? {
              code: 'OTHER',
              name: 'Other',
            };
            return { ...r, category: cat };
          });
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          lastGeneratedAt: null,
          createdAt: new Date(),
          ...data,
        };
        recurringExpenses.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = recurringExpenses.findIndex((r) => r.id === where.id);
        recurringExpenses[idx] = { ...recurringExpenses[idx]!, ...data };
        return recurringExpenses[idx]!;
      },
    },
    cashAccount: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        cashAccountList.filter((a) => !where?.branchId || a.branchId === where.branchId),
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        cashAccountList.find(
          (a) =>
            (!where.id || a.id === where.id) &&
            (!where.branchId || a.branchId === where.branchId) &&
            (!where.name || a.name === where.name) &&
            (!where.accountType || a.accountType === where.accountType) &&
            (where.isActive === undefined || a.isActive === where.isActive),
        ) ??
        ((await origCashAcc.findFirst?.({ where })) as Record<string, unknown> | null) ??
        null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          openingBalance: data.openingBalance ?? data.currentBalance ?? 0,
          bankName: null,
          accountNumber: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        cashAccountList.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = cashAccountList.findIndex((a) => a.id === where.id);
        if (idx >= 0) {
          cashAccountList[idx] = { ...cashAccountList[idx]!, ...data, updatedAt: new Date() };
          return cashAccountList[idx]!;
        }
        return origCashAcc.update!({ where, data });
      },
    },
    cashTransaction: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const ed = where?.entryDate as { gte?: Date; lte?: Date } | undefined;
        const catIn = (where?.category as { in?: string[] } | undefined)?.in;
        return cashTxList.filter((t) => {
          if (where?.branchId && t.branchId !== where.branchId) return false;
          if (where?.cashAccountId && t.cashAccountId !== where.cashAccountId) return false;
          if (where?.direction && t.direction !== where.direction) return false;
          if (catIn && !catIn.includes(String(t.category))) return false;
          const d = (t.entryDate as Date).getTime();
          if (ed?.gte && d < ed.gte.getTime()) return false;
          if (ed?.lte && d > ed.lte.getTime()) return false;
          return true;
        });
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), entryDate: new Date(), ...data };
        cashTxList.push(row);
        await origCashTx.create?.({ data });
        return row;
      },
    },
    bankTransaction: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const ed = where?.entryDate as { gte?: Date; lte?: Date } | undefined;
        const catIn = (where?.category as { in?: string[] } | undefined)?.in;
        return bankTxList.filter((t) => {
          if (where?.branchId && t.branchId !== where.branchId) return false;
          if (where?.cashAccountId && t.cashAccountId !== where.cashAccountId) return false;
          if (where?.direction && t.direction !== where.direction) return false;
          if (catIn && !catIn.includes(String(t.category))) return false;
          const d = (t.entryDate as Date).getTime();
          if (ed?.gte && d < ed.gte.getTime()) return false;
          if (ed?.lte && d > ed.lte.getTime()) return false;
          return true;
        });
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          reconciled: false,
          reconciledAt: null,
          entryDate: new Date(),
          ...data,
        };
        bankTxList.push(row);
        await origBankTx.create?.({ data });
        return row;
      },
    },
    account: {
      findMany: async ({ where }: { where?: { branchId?: string } } = {}) =>
        accounts.filter((a) => !where?.branchId || a.branchId === where.branchId),
      findFirst: async ({ where }: { where: { branchId: string; code: string } }) =>
        accounts.find((a) => a.branchId === where.branchId && a.code === where.code) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        accounts.push(row);
        return row;
      },
    },
    journalEntry: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const ed = where?.entryDate as { gte?: Date; lte?: Date } | undefined;
        return journalEntries
          .filter((e) => {
            if (where?.branchId && e.branchId !== where.branchId) return false;
            if (where?.sourceType && e.sourceType !== where.sourceType) return false;
            const d = (e.entryDate as Date).getTime();
            if (ed?.gte && d < ed.gte.getTime()) return false;
            if (ed?.lte && d > ed.lte.getTime()) return false;
            return true;
          })
          .map((e) => ({
            ...e,
            lines: journalLines
              .filter((l) => l.journalEntryId === e.id)
              .map((l) => {
                const acc = accounts.find((a) => a.id === l.accountId) ?? {
                  code: '0000',
                  name: 'Unknown',
                };
                return { ...l, account: acc };
              }),
          }));
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        journalEntries.unshift(row);
        return row;
      },
    },
    journalLine: {
      findMany: async () => journalLines,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data };
        journalLines.push(row);
        return row;
      },
    },
  });

  return {
    ...hr,
    db: baseDb as unknown as PrismaClient,
    accounts,
    journalEntries,
    journalLines,
    cashAccountList,
  };
}
