import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { getHealth } from '../modules/health/health.controller.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createUsersRouter } from '../modules/users/users.routes.js';
import { createRolesRouter } from '../modules/roles/roles.routes.js';
import { createAuditRouter } from '../modules/audit/audit.routes.js';
import { createBatchesRouter } from '../modules/inventory/batches.routes.js';
import { createCategoriesRouter } from '../modules/inventory/categories.routes.js';
import { createMedicinesRouter } from '../modules/inventory/medicines.routes.js';
import { createUnitsRouter } from '../modules/inventory/units.routes.js';
import { createCustomersRouter } from '../modules/parties/customers.routes.js';
import { createSuppliersRouter } from '../modules/parties/suppliers.routes.js';
import { createPurchasesRouter } from '../modules/purchases/purchases.routes.js';
import { createHrRouter } from '../modules/hr/hr.routes.js';
import { createFinanceRouter } from '../modules/finance/finance.routes.js';
import { createDashboardRouter } from '../modules/dashboard/dashboard.routes.js';
import { createClinicalRouter } from '../modules/pharmacy/clinical.routes.js';
import { createOperationsRouter } from '../modules/pharmacy/operations.routes.js';
import { createExportsRouter } from '../modules/pharmacy/exports.routes.js';
import { createPosRouter } from '../modules/pos/pos.routes.js';
import { createShiftsRouter } from '../modules/pos/shifts.routes.js';
import { createProtectedGuardRouter } from '../modules/protected/protected.routes.js';
import { validateRequest } from '../middleware/validate.js';
import { healthQuerySchema } from '../validators/health.validator.js';

export function createApiRouter(db: PrismaClient = defaultPrisma): Router {
  const router = Router();

  router.get('/health', validateRequest({ query: healthQuerySchema }), getHealth);
  router.use('/auth', createAuthRouter(db));
  router.use('/users', createUsersRouter(db));
  router.use('/roles', createRolesRouter(db));
  router.use('/audit-logs', createAuditRouter(db));
  router.use('/categories', createCategoriesRouter(db));
  router.use('/medicines', createMedicinesRouter(db));
  router.use('/batches', createBatchesRouter(db));
  router.use('/pos', createPosRouter(db));
  router.use('/customers', createCustomersRouter(db));
  router.use('/suppliers', createSuppliersRouter(db));
  router.use('/', createProtectedGuardRouter(db));
  router.use('/purchases', createPurchasesRouter(db));
  router.use('/hr', createHrRouter(db));
  router.use('/finance', createFinanceRouter(db));
  router.use('/dashboard', createDashboardRouter(db));
  router.use('/pharmacy', createClinicalRouter(db));
  router.use('/pharmacy', createOperationsRouter(db));
  router.use('/exports', createExportsRouter(db));
  router.use('/shifts', createShiftsRouter(db));
  router.use('/', createUnitsRouter(db));

  return router;
}

export const apiRouter = createApiRouter();
