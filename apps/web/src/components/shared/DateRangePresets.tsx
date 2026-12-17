import { Button } from '@/components/ui/button';
import { useLocale } from '@/contexts/LocaleContext';

interface DateRangePresetsProps {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function DateRangePresets({ from, to, onChange }: DateRangePresetsProps) {
  const { t } = useLocale();

  const applyToday = () => {
    const today = isoDate(new Date());
    onChange(today, today);
  };

  const applyYesterday = () => {
    const y = new Date(Date.now() - 86400000);
    const s = isoDate(y);
    onChange(s, s);
  };

  const applyThisWeek = () => {
    const now = new Date();
    const day = now.getUTCDay();
    const diff = day === 0 ? 6 : day - 1;
    const monday = new Date(now.getTime() - diff * 86400000);
    onChange(isoDate(monday), isoDate(now));
  };

  const applyThisMonth = () => {
    const today = isoDate(new Date());
    onChange(`${today.slice(0, 7)}-01`, today);
  };

  const applyPrevMonth = () => {
    const now = new Date();
    const prevFirst = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const prevLast = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    onChange(isoDate(prevFirst), isoDate(prevLast));
  };

  const applyYearly = () => {
    const now = new Date();
    onChange(`${now.getUTCFullYear()}-01-01`, isoDate(now));
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-1">
        <Button type="button" variant="outline" size="sm" onClick={applyToday}>
          {t('finance.today')}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={applyYesterday}>
          {t('finance.yesterday')}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={applyThisWeek}>
          {t('finance.thisWeek')}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={applyThisMonth}>
          {t('finance.thisMonth')}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={applyPrevMonth}>
          {t('finance.prevMonth')}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={applyYearly}>
          {t('finance.yearly')}
        </Button>
      </div>
      <div className="flex items-center gap-1.5 text-xs">
        <input
          type="date"
          aria-label={t('dateFrom')}
          value={from}
          onChange={(e) => onChange(e.target.value, to)}
          className="rounded border border-border px-2 py-1"
        />
        <span className="text-muted-foreground">—</span>
        <input
          type="date"
          aria-label={t('dateTo')}
          value={to}
          onChange={(e) => onChange(from, e.target.value)}
          className="rounded border border-border px-2 py-1"
        />
      </div>
    </div>
  );
}
