import { useNavigate } from 'react-router-dom';
import { Languages, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { Breadcrumbs, type BreadcrumbItem } from './Breadcrumbs';
import { NotificationCenter } from './NotificationCenter';
import { UserMenu } from './UserMenu';

interface AppHeaderProps {
  title: string;
  breadcrumbs: BreadcrumbItem[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobileMenu: () => void;
  posPath: string;
  securityPath: string;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}

export function AppHeader({
  title,
  breadcrumbs,
  collapsed,
  onToggleCollapse,
  onOpenMobileMenu,
  posPath,
  securityPath,
  searchQuery = '',
  onSearchChange,
}: AppHeaderProps) {
  const { user } = useAuth();
  const { t, toggleLanguage } = useLocale();
  const { resolvedTheme, updatePrefs, playSound } = usePreferences();
  const navigate = useNavigate();

  return (
    <header className="sticky top-0 z-30 flex min-h-[58px] flex-wrap items-center justify-between gap-3 border-b bg-[hsl(var(--header))] px-4 py-2 md:px-6">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            playSound('click');
            onOpenMobileMenu();
          }}
          aria-label={t('openMenu')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border bg-card text-primary hover:bg-muted md:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            playSound('click');
            onToggleCollapse();
          }}
          aria-label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
          className="hidden h-8 w-8 items-center justify-center rounded-md border bg-card text-primary hover:bg-muted md:inline-flex"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>

        <div className="flex flex-col">
          <div className="flex items-center gap-2.5">
            <h1 className="text-[15px] font-bold text-primary md:text-base">{title}</h1>
            <Badge variant="info" className="hidden sm:inline-flex">
              {user?.branchName ?? t('branchName')}
            </Badge>
          </div>
          <Breadcrumbs items={breadcrumbs} />
        </div>
      </div>

      <div className="flex items-center gap-2">
        {onSearchChange && (
          <div className="relative hidden lg:block">
            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="h-8 w-56 rounded-md border border-input bg-background pe-3 ps-8 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        )}

        <Button
          variant="outline"
          size="sm"
          aria-label="Toggle theme"
          onClick={() => {
            playSound('click');
            updatePrefs({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' });
          }}
        >
          {resolvedTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            playSound('click');
            toggleLanguage();
          }}
        >
          <Languages className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t('languageToggle')}</span>
        </Button>

        <NotificationCenter />

        <UserMenu securityPath={securityPath} />

        <Button variant="secondary" size="sm" onClick={() => navigate(posPath)}>
          {t('openPos')}
        </Button>
      </div>
    </header>
  );
}
