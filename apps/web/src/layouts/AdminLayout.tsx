import { useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarCheck,
  ClipboardList,
  CreditCard,
  FileText,
  FolderTree,
  Landmark,
  LayoutDashboard,
  Package,
  Pill,
  Receipt,
  Settings,
  Shield,
  ShoppingCart,
  Truck,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { PERMISSIONS, type PermissionCode } from '@pharmacy-erp/shared';
import type { BreadcrumbItem } from '@/components/layout/Breadcrumbs';
import { AppHeader } from '@/components/layout/AppHeader';
import { AppSidebar, type SidebarNavGroup } from '@/components/layout/AppSidebar';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale, type TranslationKey } from '@/contexts/LocaleContext';

interface RawAdminItem {
  to: string;
  labelKey: TranslationKey;
  icon: typeof LayoutDashboard;
  permission?: PermissionCode;
  end?: boolean;
}

const rawAdminGroups: { groupKey: TranslationKey; items: RawAdminItem[] }[] = [
  {
    groupKey: 'navGroups.overview',
    items: [
      {
        to: '/admin',
        labelKey: 'nav.dashboard',
        icon: LayoutDashboard,
        permission: PERMISSIONS.DASHBOARD_ADMIN,
        end: true,
      },
    ],
  },
  {
    groupKey: 'navGroups.operations',
    items: [
      {
        to: '/admin/medicines',
        labelKey: 'nav.medicines',
        icon: Pill,
        permission: PERMISSIONS.MEDICINE_VIEW,
      },
      {
        to: '/admin/categories',
        labelKey: 'nav.categories',
        icon: FolderTree,
        permission: PERMISSIONS.MEDICINE_VIEW,
      },
      {
        to: '/admin/inventory',
        labelKey: 'nav.inventory',
        icon: Package,
        permission: PERMISSIONS.MEDICINE_VIEW,
      },
      {
        to: '/admin/batches-expiry',
        labelKey: 'nav.batchesExpiry',
        icon: Activity,
        permission: PERMISSIONS.MEDICINE_VIEW,
      },
      {
        to: '/admin/pos',
        labelKey: 'nav.pos',
        icon: ShoppingCart,
        permission: PERMISSIONS.SALES_CREATE,
      },
      {
        to: '/admin/sales',
        labelKey: 'nav.sales',
        icon: Receipt,
        permission: PERMISSIONS.SALES_HISTORY_VIEW,
      },
    ],
  },
  {
    groupKey: 'navGroups.procurement',
    items: [
      {
        to: '/admin/purchases',
        labelKey: 'nav.purchases',
        icon: Receipt,
        permission: PERMISSIONS.PURCHASE_CREATE,
      },
      {
        to: '/admin/suppliers',
        labelKey: 'nav.suppliers',
        icon: Truck,
        permission: PERMISSIONS.SUPPLIERS_MANAGE,
      },
      {
        to: '/admin/customers',
        labelKey: 'nav.customers',
        icon: UserCheck,
        permission: PERMISSIONS.CUSTOMERS_MANAGE,
      },
    ],
  },
  {
    groupKey: 'navGroups.finance',
    items: [
      {
        to: '/admin/expenses',
        labelKey: 'nav.expenses',
        icon: Wallet,
        permission: PERMISSIONS.EXPENSES_VIEW,
      },
      {
        to: '/admin/accounts',
        labelKey: 'nav.accounts',
        icon: Landmark,
        permission: PERMISSIONS.EXPENSES_VIEW,
      },
      {
        to: '/admin/staff',
        labelKey: 'nav.staff',
        icon: Users,
        permission: PERMISSIONS.PAYROLL_VIEW,
      },
      {
        to: '/admin/attendance',
        labelKey: 'nav.attendance',
        icon: CalendarCheck,
        permission: PERMISSIONS.PAYROLL_VIEW,
      },
      {
        to: '/admin/payroll',
        labelKey: 'nav.payroll',
        icon: CreditCard,
        permission: PERMISSIONS.PAYROLL_VIEW,
      },
      {
        to: '/admin/reports',
        labelKey: 'nav.reports',
        icon: BarChart3,
        permission: PERMISSIONS.REPORTS_PROFIT,
      },
    ],
  },
  {
    groupKey: 'navGroups.system',
    items: [
      {
        to: '/admin/prescriptions',
        labelKey: 'nav.prescriptions',
        icon: FileText,
        permission: PERMISSIONS.MEDICINE_VIEW,
      },
      {
        to: '/admin/notifications',
        labelKey: 'nav.notifications',
        icon: Bell,
        permission: PERMISSIONS.DASHBOARD_ADMIN,
      },
      {
        to: '/admin/users',
        labelKey: 'nav.users',
        icon: Shield,
        permission: PERMISSIONS.USERS_MANAGE,
      },
      {
        to: '/admin/audit-logs',
        labelKey: 'nav.auditLogs',
        icon: ClipboardList,
        permission: PERMISSIONS.AUDIT_VIEW,
      },
      {
        to: '/admin/settings',
        labelKey: 'nav.settings',
        icon: Settings,
        permission: PERMISSIONS.SETTINGS_MANAGE,
      },
    ],
  },
];

export function AdminLayout({
  titleKey,
  breadcrumbs,
  children,
}: {
  titleKey: TranslationKey;
  breadcrumbs?: BreadcrumbItem[];
  children: ReactNode;
}) {
  const { hasPermission } = useAuth();
  const { t } = useLocale();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const groups: SidebarNavGroup[] = rawAdminGroups
    .map((grp) => ({
      groupLabel: t(grp.groupKey),
      items: grp.items
        .filter((item) => !item.permission || hasPermission(item.permission))
        .map((item) => ({
          to: item.to,
          label: t(item.labelKey),
          icon: item.icon,
          end: item.end,
        })),
    }))
    .filter((g) => g.items.length > 0);

  const pageTitle = t(titleKey);
  const resolvedBreadcrumbs: BreadcrumbItem[] = breadcrumbs ?? [
    { label: t('nav.dashboard'), to: '/admin' },
    { label: pageTitle },
  ];

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <AppSidebar
        groups={groups}
        subtitle={t('appSubtitle')}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          title={pageTitle}
          breadcrumbs={resolvedBreadcrumbs}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          onOpenMobileMenu={() => setMobileOpen(true)}
          posPath="/admin/pos"
          securityPath="/admin/security"
          searchQuery={globalSearch}
          onSearchChange={setGlobalSearch}
        />

        <motion.main
          key={titleKey}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="flex-1 p-4 pb-20 md:p-6 md:pb-6"
        >
          {children}
        </motion.main>
      </div>
      <MobileBottomNav
        items={[
          { to: '/admin', label: t('nav.dashboard'), icon: LayoutDashboard, end: true },
          { to: '/admin/pos', label: t('nav.pos'), icon: ShoppingCart },
          { to: '/admin/medicines', label: t('nav.medicines'), icon: Pill },
          { to: '/admin/batches-expiry', label: t('nav.batchesExpiry'), icon: Activity },
        ]}
      />
    </div>
  );
}
