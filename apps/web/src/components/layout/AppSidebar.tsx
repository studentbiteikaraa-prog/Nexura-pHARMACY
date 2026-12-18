import { NavLink } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useLocale } from '@/contexts/LocaleContext';
import { usePreferences } from '@/contexts/PreferencesContext';

export interface SidebarNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export interface SidebarNavGroup {
  groupLabel: string;
  items: SidebarNavItem[];
}

interface AppSidebarProps {
  groups: SidebarNavGroup[];
  subtitle: string;
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function AppSidebar({
  groups,
  subtitle,
  collapsed,
  mobileOpen,
  onCloseMobile,
}: AppSidebarProps) {
  const { t } = useLocale();
  const { playSound } = usePreferences();

  const renderContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col bg-[hsl(var(--sidebar))] text-slate-200">
      <div className="flex h-[58px] items-center justify-between border-b border-white/10 px-4">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-secondary text-sm font-bold text-white">
            Rx
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-white">{t('appTitle')}</div>
              <div className="truncate text-[11px] text-slate-400">{subtitle}</div>
            </div>
          )}
        </div>
        {isMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={t('closeMenu')}
            className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3">
        {groups.map((grp) => (
          <div key={grp.groupLabel} className="mb-2">
            {(!collapsed || isMobile) && (
              <div className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {grp.groupLabel}
              </div>
            )}
            {grp.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={item.label}
                  onClick={() => {
                    playSound('navigate');
                    if (isMobile) onCloseMobile();
                  }}
                  className={({ isActive }) =>
                    `relative mb-0.5 flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors duration-150 ${
                      collapsed && !isMobile ? 'justify-center px-2' : ''
                    } ${
                      isActive
                        ? 'font-semibold text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId={isMobile ? 'sidebarActiveMobile' : 'sidebarActiveDesktop'}
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-secondary/90 shadow-sm"
                        />
                      )}
                      <Icon className="relative z-10 h-4 w-4 shrink-0" />
                      {(!collapsed || isMobile) && (
                        <motion.span
                          initial={{ opacity: 0, x: -4 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.16 }}
                          className="relative z-10 truncate"
                        >
                          {item.label}
                        </motion.span>
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop & Tablet Sidebar */}
      <aside
        className={`hidden shrink-0 border-e border-white/10 transition-[width] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:block ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex md:hidden"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="w-[260px] shrink-0 shadow-xl"
            >
              {renderContent(true)}
            </motion.div>
            <div className="flex-1 bg-slate-900/50 backdrop-blur-[1px]" onClick={onCloseMobile} aria-hidden="true" />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
