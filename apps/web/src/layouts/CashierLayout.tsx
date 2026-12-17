import { useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { History, Lock, PlusCircle, RotateCcw, ShoppingCart, UserCheck } from 'lucide-react';
import { PERMISSIONS, type PermissionCode } from '@pharmacy-erp/shared';
import type { BreadcrumbItem } from '@/components/layout/Breadcrumbs';
import { AppHeader } from '@/components/layout/AppHeader';
import { AppSidebar, type SidebarNavGroup } from '@/components/layout/AppSidebar';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale, type TranslationKey } from '@/contexts/LocaleContext';

interface RawCashierItem {
  to: string;
  labelKey: TranslationKey;
  icon: typeof ShoppingCart;
  permission: PermissionCode;
  end?: boolean;
}

const rawCashierItems: RawCashierItem[] = [
  {
    to: '/cashier',
    labelKey: 'nav.pos',
    icon: ShoppingCart,
    permission: PERMISSIONS.SALES_CREATE,
    end: true,
  },
  {
    to: '/cashier/pos',
    labelKey: 'nav.newSale',
    icon: PlusCircle,
    permission: PERMISSIONS.SALES_CREATE,
  },
  {
    to: '/cashier/history',
    labelKey: 'nav.salesHistory',
    icon: History,
    permission: PERMISSIONS.SALES_HISTORY_VIEW,
  },
  {
    to: '/cashier/customers',
    labelKey: 'nav.customers',
    icon: UserCheck,
    permission: PERMISSIONS.CUSTOMERS_MANAGE,
  },
  {
    to: '/cashier/returns',
    labelKey: 'nav.salesReturns',
    icon: RotateCcw,
    permission: PERMISSIONS.SALES_RETURN,
  },
  {
    to: '/cashier/shift',
    labelKey: 'nav.shiftClosing',
    icon: Lock,
    permission: PERMISSIONS.SHIFT_CLOSE,
  },
];

export function CashierLayout({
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

  const authorizedItems = rawCashierItems
    .filter((item) => hasPermission(item.permission))
    .map((item) => ({
      to: item.to,
      label: t(item.labelKey),
      icon: item.icon,
      end: item.end,
    }));

  const groups: SidebarNavGroup[] =
    authorizedItems.length > 0
      ? [{ groupLabel: t('navGroups.counter'), items: authorizedItems }]
      : [];

  const pageTitle = t(titleKey);
  const resolvedBreadcrumbs: BreadcrumbItem[] = breadcrumbs ?? [
    { label: t('nav.pos'), to: '/cashier' },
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
          posPath="/cashier/pos"
          securityPath="/cashier/security"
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
          { to: '/cashier', label: t('nav.pos'), icon: ShoppingCart, end: true },
          { to: '/cashier/pos', label: t('nav.newSale'), icon: PlusCircle },
          { to: '/cashier/history', label: t('nav.salesHistory'), icon: History },
          { to: '/cashier/customers', label: t('nav.customers'), icon: UserCheck },
        ]}
      />
    </div>
  );
}
