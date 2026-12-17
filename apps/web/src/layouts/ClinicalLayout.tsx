import type { ReactNode } from 'react';
import { Activity, Languages, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/contexts/LocaleContext';

export function ClinicalLayout({ children }: { children: ReactNode }) {
  const { t, toggleLanguage } = useLocale();

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Locked Concept A Navy Sidebar */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-e border-white/10 bg-primary text-slate-200 md:flex">
        <div className="flex items-center gap-2.5 border-b border-white/10 px-5 py-4">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-secondary text-sm font-bold text-white">
            Rx
          </div>
          <div>
            <div className="text-sm font-bold text-white">{t('appTitle')}</div>
            <div className="text-[11px] text-slate-400">{t('appSubtitle')}</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          <div className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Foundation
          </div>
          <button
            type="button"
            className="flex w-full items-center gap-2.5 rounded-md bg-secondary px-3 py-2 text-start text-[13px] font-semibold text-white"
          >
            <Activity className="h-4 w-4" />
            <span>{t('nav.dashboard')}</span>
          </button>
          <div className="mt-4 rounded-md border border-white/10 bg-white/5 p-3 text-xs text-slate-300">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-secondary" />
              <span>Design Locked</span>
            </div>
            Concept A · Premium Clinical tokens active. Business modules begin in next phase.
          </div>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[58px] items-center justify-between border-b bg-card px-6">
          <div className="flex items-center gap-3">
            <h1 className="text-base font-bold text-primary">{t('nav.dashboard')}</h1>
            <Badge variant="info">{t('branchName')}</Badge>
          </div>
          <Button variant="outline" size="sm" onClick={toggleLanguage}>
            <Languages className="h-3.5 w-3.5" />
            <span>{t('languageToggle')}</span>
          </Button>
        </header>

        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
