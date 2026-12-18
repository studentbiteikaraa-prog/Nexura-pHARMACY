import argon2 from 'argon2';
import { PrismaClient, Prisma } from '@prisma/client';
import { PERMISSIONS } from '@pharmacy-erp/shared';
import '../src/config/env.js';

const prisma = new PrismaClient();

async function hashPasswordArgon2id(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

async function seedSystemBaseline() {
  const branch = await prisma.branch.upsert({
    where: { code: 'MAIN-LHR' },
    update: {
      name: 'Nexura Pharmacy — Okara',
      address: 'MA Jinnah Road, Okara',
    },
    create: {
      code: 'MAIN-LHR',
      name: 'Nexura Pharmacy — Okara',
      address: 'MA Jinnah Road, Okara',
      phone: '042-35710001',
      licenseNo: 'DRAP-LHR-2026-001',
      isActive: true,
      isDefault: true,
    },
  });

  const permissionsData = [
    {
      code: PERMISSIONS.DASHBOARD_ADMIN,
      module: 'dashboard',
      description: 'Access admin dashboard',
    },
    { code: PERMISSIONS.MEDICINE_VIEW, module: 'medicine', description: 'View medicines & stock' },
    { code: PERMISSIONS.MEDICINE_CREATE, module: 'medicine', description: 'Create medicines' },
    { code: PERMISSIONS.MEDICINE_EDIT, module: 'medicine', description: 'Edit medicines & rates' },
    { code: PERMISSIONS.INVENTORY_ADJUST, module: 'inventory', description: 'Adjust batch stock' },
    { code: PERMISSIONS.PURCHASE_CREATE, module: 'purchase', description: 'Create purchases/GRN' },
    { code: PERMISSIONS.PURCHASE_COST_VIEW, module: 'purchase', description: 'View purchase cost' },
    { code: PERMISSIONS.SUPPLIERS_MANAGE, module: 'suppliers', description: 'Manage suppliers' },
    { code: PERMISSIONS.CUSTOMERS_MANAGE, module: 'customers', description: 'Manage customers' },
    { code: PERMISSIONS.SALES_CREATE, module: 'sales', description: 'Create POS sales' },
    { code: PERMISSIONS.SALES_RETURN, module: 'sales', description: 'Process authorized returns' },
    { code: PERMISSIONS.SALES_HISTORY_VIEW, module: 'sales', description: 'View sales history' },
    { code: PERMISSIONS.SHIFT_CLOSE, module: 'pos', description: 'Close own cashier shift' },
    { code: PERMISSIONS.EXPENSES_VIEW, module: 'expenses', description: 'View expenses' },
    { code: PERMISSIONS.EXPENSES_MANAGE, module: 'expenses', description: 'Manage expenses' },
    { code: PERMISSIONS.PAYROLL_VIEW, module: 'payroll', description: 'View staff payroll' },
    { code: PERMISSIONS.PAYROLL_MANAGE, module: 'payroll', description: 'Manage staff & payroll' },
    { code: PERMISSIONS.REPORTS_PROFIT, module: 'reports', description: 'View profit reports' },
    { code: PERMISSIONS.USERS_MANAGE, module: 'users', description: 'Manage user accounts' },
    { code: PERMISSIONS.ROLES_MANAGE, module: 'roles', description: 'Manage role permissions' },
    {
      code: PERMISSIONS.SETTINGS_MANAGE,
      module: 'settings',
      description: 'Configure system settings',
    },
    { code: PERMISSIONS.AUDIT_VIEW, module: 'audit', description: 'View audit logs' },
  ];

  const permissions = await Promise.all(
    permissionsData.map((p) =>
      prisma.permission.upsert({
        where: { code: p.code },
        update: { module: p.module, description: p.description },
        create: p,
      }),
    ),
  );

  const adminRole = await prisma.role.upsert({
    where: { code: 'ADMIN' },
    update: {},
    create: {
      code: 'ADMIN',
      name: 'Administrator',
      description: 'Full access to all ERP & POS modules',
      isSystem: true,
    },
  });

  const cashierRole = await prisma.role.upsert({
    where: { code: 'CASHIER' },
    update: {},
    create: {
      code: 'CASHIER',
      name: 'Cashier',
      description: 'POS billing, permitted customer records, returns, and own shift close',
      isSystem: true,
    },
  });

  for (const perm of permissions) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId: perm.id } },
      update: {},
      create: { roleId: adminRole.id, permissionId: perm.id },
    });
  }

  const cashierCodes = new Set<string>([
    PERMISSIONS.MEDICINE_VIEW,
    PERMISSIONS.CUSTOMERS_MANAGE,
    PERMISSIONS.SALES_CREATE,
    PERMISSIONS.SALES_RETURN,
    PERMISSIONS.SALES_HISTORY_VIEW,
    PERMISSIONS.SHIFT_CLOSE,
  ]);
  for (const perm of permissions.filter((p) => cashierCodes.has(p.code))) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: cashierRole.id, permissionId: perm.id } },
      update: {},
      create: { roleId: cashierRole.id, permissionId: perm.id },
    });
  }

  const units = [
    { code: 'CARTON', name: 'Carton', nameUr: 'کارٹن' },
    { code: 'BOX', name: 'Box', nameUr: 'ڈبہ' },
    { code: 'STRIP', name: 'Strip', nameUr: 'پتہ' },
    { code: 'BTL', name: 'Bottle', nameUr: 'بوتل' },
    { code: 'PACK', name: 'Pack', nameUr: 'پیک' },
    { code: 'TAB', name: 'Tablet', nameUr: 'گولی' },
    { code: 'CAP', name: 'Capsule', nameUr: 'کیپسول' },
    { code: 'PCS', name: 'Piece', nameUr: 'عدد' },
    { code: 'AMP', name: 'Ampoule', nameUr: 'ایمپول' },
    { code: 'VIAL', name: 'Vial', nameUr: 'وائیل' },
    { code: 'JAR', name: 'Jar', nameUr: 'جار' },
  ];
  for (const u of units) {
    await prisma.medicineUnit.upsert({ where: { code: u.code }, update: {}, create: u });
  }

  const baseCategories = [
    { name: 'Tablets', nameUr: 'گولیاں' },
    { name: 'Capsules', nameUr: 'کیپسول' },
    { name: 'Syrups', nameUr: 'شربت' },
    { name: 'Suspensions', nameUr: 'سسپنشن' },
    { name: 'Injections', nameUr: 'انجیکشن' },
    { name: 'Drops', nameUr: 'قطرے' },
    { name: 'Creams', nameUr: 'کریم' },
    { name: 'Ointments', nameUr: 'مرہم' },
    { name: 'Gels', nameUr: 'جیل' },
    { name: 'Eye care', nameUr: 'آنکھوں کی دیکھ بھال' },
    { name: 'Ear care', nameUr: 'کانوں کی دیکھ بھال' },
    { name: 'Medical devices', nameUr: 'طبی آلات' },
    { name: 'Surgical supplies', nameUr: 'سرجیکل سامان' },
    { name: 'First aid', nameUr: 'ابتدائی طبی امداد' },
    { name: 'Vitamins', nameUr: 'وٹامنز' },
    { name: 'Personal care', nameUr: 'ذاتی نگہداشت' },
    { name: 'Other', nameUr: 'دیگر' },
  ];
  for (const cat of baseCategories) {
    await prisma.medicineCategory.upsert({
      where: { name: cat.name },
      update: {},
      create: { name: cat.name, nameUr: cat.nameUr, isActive: true, isDemo: false },
    });
  }

  const expenseCategories = [
    { code: 'RENT', name: 'Shop Rent', nameUr: 'دکان کا کرایہ', isSystem: true },
    { code: 'ELECTRICITY', name: 'Electricity', nameUr: 'بجلی کا بل', isSystem: true },
    { code: 'GAS', name: 'Gas', nameUr: 'گیس کا بل', isSystem: true },
    { code: 'INTERNET', name: 'Internet', nameUr: 'انٹرنیٹ', isSystem: true },
    { code: 'WATER', name: 'Water', nameUr: 'پانی کا بل', isSystem: true },
    { code: 'MAINTENANCE', name: 'Maintenance', nameUr: 'مرمت و دیکھ بھال', isSystem: true },
    { code: 'TRANSPORTATION', name: 'Transportation', nameUr: 'نقل و حمل', isSystem: true },
    { code: 'PAYROLL', name: 'Staff Salaries', nameUr: 'عملے کی تنخواہیں', isSystem: true },
    { code: 'OFFICE_SUPPLIES', name: 'Office Supplies', nameUr: 'دفتری سامان', isSystem: true },
    { code: 'MARKETING', name: 'Marketing', nameUr: 'تشہیر', isSystem: true },
    { code: 'CLEANING', name: 'Cleaning', nameUr: 'صفائی ستھرائی', isSystem: true },
    { code: 'MISCELLANEOUS', name: 'Miscellaneous', nameUr: 'متفرق اخراجات', isSystem: true },
  ];
  for (const c of expenseCategories) {
    await prisma.expenseCategory.upsert({ where: { code: c.code }, update: {}, create: c });
  }

  return { branch, adminRole, cashierRole };
}

async function seedDemoData(branchId: string, adminRoleId: string, cashierRoleId: string) {
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_DEMO_SEED !== 'true') {
    console.log(
      'ℹ️ Skipping demo seed (requires NODE_ENV !== production and ALLOW_DEMO_SEED=true).',
    );
    return;
  }

  const demoAdminHash = await hashPasswordArgon2id('DemoAdmin@2026!');
  const demoAdmin = await prisma.user.upsert({
    where: { username: 'demo.admin' },
    update: {},
    create: {
      branchId,
      username: 'demo.admin',
      email: 'demo.admin@pharmacy-erp.local',
      passwordHash: demoAdminHash,
      fullName: '[DEMO] Admin User',
      preferredLang: 'EN',
      isDemo: true,
    },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: demoAdmin.id, roleId: adminRoleId } },
    update: {},
    create: { userId: demoAdmin.id, roleId: adminRoleId },
  });

  const demoCashierHash = await hashPasswordArgon2id('DemoCashier@2026!');
  const demoCashier = await prisma.user.upsert({
    where: { username: 'demo.cashier' },
    update: {},
    create: {
      branchId,
      username: 'demo.cashier',
      email: 'demo.cashier@pharmacy-erp.local',
      passwordHash: demoCashierHash,
      fullName: '[DEMO] Bilal Cashier',
      preferredLang: 'EN',
      isDemo: true,
    },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: demoCashier.id, roleId: cashierRoleId } },
    update: {},
    create: { userId: demoCashier.id, roleId: cashierRoleId },
  });

  const catAntibiotic = await prisma.medicineCategory.upsert({
    where: { name: '[DEMO] Antibiotic' },
    update: {},
    create: { name: '[DEMO] Antibiotic', nameUr: 'اینٹی بائیوٹک', isDemo: true },
  });
  const catAnalgesic = await prisma.medicineCategory.upsert({
    where: { name: '[DEMO] Analgesic' },
    update: {},
    create: { name: '[DEMO] Analgesic', nameUr: 'درد کش', isDemo: true },
  });
  const catGastro = await prisma.medicineCategory.upsert({
    where: { name: '[DEMO] Gastro' },
    update: {},
    create: { name: '[DEMO] Gastro', nameUr: 'معدہ', isDemo: true },
  });

  const mfgGsk = await prisma.manufacturer.upsert({
    where: { name: '[DEMO] GSK Pakistan' },
    update: {},
    create: { name: '[DEMO] GSK Pakistan', country: 'Pakistan', isDemo: true },
  });
  const mfgGetz = await prisma.manufacturer.upsert({
    where: { name: '[DEMO] Getz Pharma' },
    update: {},
    create: { name: '[DEMO] Getz Pharma', country: 'Pakistan', isDemo: true },
  });

  const tabUnit = await prisma.medicineUnit.findUniqueOrThrow({ where: { code: 'TAB' } });
  const capUnit = await prisma.medicineUnit.findUniqueOrThrow({ where: { code: 'CAP' } });
  const stripUnit = await prisma.medicineUnit.findUniqueOrThrow({ where: { code: 'STRIP' } });

  const medAugmentin = await prisma.medicine.upsert({
    where: { sku: 'DEMO-AUG-625' },
    update: {},
    create: {
      sku: 'DEMO-AUG-625',
      brandName: '[DEMO] Augmentin 625mg',
      genericName: 'Co-Amoxiclav',
      dosageForm: 'Tablet',
      strength: '625mg',
      categoryId: catAntibiotic.id,
      manufacturerId: mfgGsk.id,
      baseUnitId: tabUnit.id,
      reorderLevel: 60,
      isControlledRx: true,
      taxRate: new Prisma.Decimal('0.00'),
      isDemo: true,
    },
  });

  await prisma.medicineUnitConversion.upsert({
    where: {
      medicineId_fromUnitId_toUnitId: {
        medicineId: medAugmentin.id,
        fromUnitId: stripUnit.id,
        toUnitId: tabUnit.id,
      },
    },
    update: {},
    create: {
      medicineId: medAugmentin.id,
      fromUnitId: stripUnit.id,
      toUnitId: tabUnit.id,
      conversionFactor: new Prisma.Decimal('6.0000'),
      isDefaultSale: true,
    },
  });

  await prisma.medicine.upsert({
    where: { sku: 'DEMO-PAN-500' },
    update: {},
    create: {
      sku: 'DEMO-PAN-500',
      brandName: '[DEMO] Panadol 500mg',
      genericName: 'Paracetamol',
      dosageForm: 'Tablet',
      strength: '500mg',
      categoryId: catAnalgesic.id,
      manufacturerId: mfgGsk.id,
      baseUnitId: tabUnit.id,
      reorderLevel: 200,
      isDemo: true,
    },
  });

  await prisma.medicine.upsert({
    where: { sku: 'DEMO-RSK-20' },
    update: {},
    create: {
      sku: 'DEMO-RSK-20',
      brandName: '[DEMO] Risek 20mg',
      genericName: 'Omeprazole',
      dosageForm: 'Capsule',
      strength: '20mg',
      categoryId: catGastro.id,
      manufacturerId: mfgGetz.id,
      baseUnitId: capUnit.id,
      reorderLevel: 70,
      isDemo: true,
    },
  });

  const existingSupplier = await prisma.supplier.findFirst({
    where: { name: '[DEMO] Muller & Phipps Pakistan' },
  });
  if (!existingSupplier) {
    await prisma.supplier.create({
      data: {
        name: '[DEMO] Muller & Phipps Pakistan',
        contactPerson: 'Kamran Siddiqui',
        phone: '042-35712200',
        ntnNumber: '1234567-8',
        isDemo: true,
      },
    });
  }

  const existingCustomer = await prisma.customer.findFirst({
    where: { name: '[DEMO] Walk-in Regular Customer' },
  });
  if (!existingCustomer) {
    await prisma.customer.create({
      data: {
        name: '[DEMO] Walk-in Regular Customer',
        phone: '0300-1234567',
        customerType: 'REGULAR',
        creditLimit: 10000,
        loyaltyPoints: 50,
        isDemo: true,
      },
    });
  }

  const demoMeds = await prisma.medicine.findMany({
    where: { sku: { in: ['DEMO-AUG-625', 'DEMO-PAN-500', 'DEMO-RSK-20'] } },
  });
  for (const med of demoMeds) {
    const existingBatch = await prisma.medicineBatch.findFirst({
      where: { branchId, medicineId: med.id },
    });
    if (!existingBatch) {
      await prisma.medicineBatch.create({
        data: {
          branchId,
          medicineId: med.id,
          batchNumber: `B-${med.sku.slice(-3)}-26`,
          mfgDate: new Date('2026-01-01T00:00:00.000Z'),
          expiryDate: new Date('2027-12-31T00:00:00.000Z'),
          purchasePrice: 18,
          salePrice: 30,
          wholesalePrice: 25,
          specialPrice: 28,
          receivedQuantity: 120,
          quantityAvailable: 120,
        },
      });
    }
  }

  const boxUnit = await prisma.medicineUnit.findUniqueOrThrow({ where: { code: 'BOX' } });
  const btlUnit = await prisma.medicineUnit.findUniqueOrThrow({ where: { code: 'BTL' } });
  const vialUnit = await prisma.medicineUnit.findUniqueOrThrow({ where: { code: 'VIAL' } });
  const packUnit = await prisma.medicineUnit.findUniqueOrThrow({ where: { code: 'PACK' } });

  const extraMeds = [
    { sku: 'DEMO-BRF-400', brandName: '[DEMO] Brufen 400mg', genericName: 'Ibuprofen', dosageForm: 'Tablet', strength: '400mg', unitId: tabUnit.id, buy: 6, sell: 10, hasStrip: true },
    { sku: 'DEMO-GLC-500', brandName: '[DEMO] Glucophage 500mg', genericName: 'Metformin HCl', dosageForm: 'Tablet', strength: '500mg', unitId: tabUnit.id, buy: 4, sell: 7, hasStrip: true },
    { sku: 'DEMO-FLG-400', brandName: '[DEMO] Flagyl 400mg', genericName: 'Metronidazole', dosageForm: 'Tablet', strength: '400mg', unitId: tabUnit.id, buy: 3.5, sell: 6, hasStrip: true },
    { sku: 'DEMO-DSP-300', brandName: '[DEMO] Disprin 300mg', genericName: 'Aspirin', dosageForm: 'Tablet', strength: '300mg', unitId: tabUnit.id, buy: 2, sell: 4, hasStrip: true },
    { sku: 'DEMO-CPL-SYR', brandName: '[DEMO] Calpol Syrup 120ml', genericName: 'Paracetamol', dosageForm: 'Syrup', strength: '120mg/5ml', unitId: btlUnit.id, buy: 95, sell: 135, hasStrip: false },
    { sku: 'DEMO-INS-MIX', brandName: '[DEMO] Mixtard 30/70 Vial', genericName: 'Insulin Human', dosageForm: 'Injection', strength: '100 IU/ml', unitId: vialUnit.id, buy: 850, sell: 1050, hasStrip: false },
    { sku: 'DEMO-PLF-OINT', brandName: '[DEMO] Polyfax Skin Ointment', genericName: 'Polymyxin B + Bacitracin', dosageForm: 'Ointment', strength: '20g', unitId: packUnit.id, buy: 75, sell: 110, hasStrip: false },
  ];

  for (const em of extraMeds) {
    const m = await prisma.medicine.upsert({
      where: { sku: em.sku },
      update: {},
      create: {
        sku: em.sku,
        brandName: em.brandName,
        genericName: em.genericName,
        dosageForm: em.dosageForm,
        strength: em.strength,
        categoryId: catAnalgesic.id,
        manufacturerId: mfgGsk.id,
        baseUnitId: em.unitId,
        reorderLevel: 30,
        defaultPurchasePrice: em.buy,
        defaultRetailPrice: em.sell,
        isDemo: true,
      },
    });

    if (em.hasStrip) {
      await prisma.medicineUnitConversion.upsert({
        where: {
          medicineId_fromUnitId_toUnitId: {
            medicineId: m.id,
            fromUnitId: stripUnit.id,
            toUnitId: em.unitId,
          },
        },
        update: {},
        create: {
          medicineId: m.id,
          fromUnitId: stripUnit.id,
          toUnitId: em.unitId,
          conversionFactor: 10,
          isDefaultSale: false,
        },
      });
      await prisma.medicineUnitConversion.upsert({
        where: {
          medicineId_fromUnitId_toUnitId: {
            medicineId: m.id,
            fromUnitId: boxUnit.id,
            toUnitId: em.unitId,
          },
        },
        update: {},
        create: {
          medicineId: m.id,
          fromUnitId: boxUnit.id,
          toUnitId: em.unitId,
          conversionFactor: 100,
          isDefaultSale: false,
        },
      });
    }

    const hasBatch = await prisma.medicineBatch.findFirst({ where: { branchId, medicineId: m.id } });
    if (!hasBatch) {
      await prisma.medicineBatch.create({
        data: {
          branchId,
          medicineId: m.id,
          batchNumber: `B-${em.sku.slice(-3)}-26`,
          mfgDate: new Date('2026-01-01T00:00:00.000Z'),
          expiryDate: new Date('2027-12-31T00:00:00.000Z'),
          purchasePrice: em.buy,
          salePrice: em.sell,
          wholesalePrice: em.buy,
          specialPrice: em.sell,
          receivedQuantity: 200,
          quantityAvailable: 200,
        },
      });
    }
  }

  const jarUnit = await prisma.medicineUnit.findUniqueOrThrow({ where: { code: 'JAR' } });

  const jarMed = await prisma.medicine.upsert({
    where: { sku: 'DEMO-JAR-CAL' },
    update: {},
    create: {
      sku: 'DEMO-JAR-CAL',
      brandName: '[DEMO] Calcium + Vit D Jar 100s',
      genericName: 'Calcium Carbonate + Cholecalciferol',
      dosageForm: 'Tablet',
      strength: '500mg',
      categoryId: catAnalgesic.id,
      manufacturerId: mfgGsk.id,
      baseUnitId: tabUnit.id,
      reorderLevel: 50,
      defaultPurchasePrice: 5,
      defaultRetailPrice: 9,
      isDemo: true,
    },
  });
  await prisma.medicineUnitConversion.upsert({
    where: {
      medicineId_fromUnitId_toUnitId: {
        medicineId: jarMed.id,
        fromUnitId: jarUnit.id,
        toUnitId: tabUnit.id,
      },
    },
    update: {},
    create: {
      medicineId: jarMed.id,
      fromUnitId: jarUnit.id,
      toUnitId: tabUnit.id,
      conversionFactor: 100,
      isDefaultSale: false,
    },
  });
  const hasJarBatch = await prisma.medicineBatch.findFirst({
    where: { branchId, medicineId: jarMed.id },
  });
  if (!hasJarBatch) {
    await prisma.medicineBatch.create({
      data: {
        branchId,
        medicineId: jarMed.id,
        batchNumber: 'B-JAR-26',
        mfgDate: new Date('2026-01-01T00:00:00.000Z'),
        expiryDate: new Date('2027-12-31T00:00:00.000Z'),
        purchasePrice: 5,
        salePrice: 9,
        wholesalePrice: 5,
        specialPrice: 8,
        receivedQuantity: 300,
        quantityAvailable: 300,
      },
    });
  }

  console.log('✅ Development-only [DEMO] seed records inserted safely (Argon2id hashed).');
}

async function main() {
  const { branch, adminRole, cashierRole } = await seedSystemBaseline();
  await seedDemoData(branch.id, adminRole.id, cashierRole.id);
}

main()
  .catch((err) => {
    console.error('❌ Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
