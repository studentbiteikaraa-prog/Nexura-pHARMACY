import { Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/contexts/LocaleContext';

interface DateRangeFilterProps {
  from: string;
  to: string;
  onFromChange: (val: string) => void;
  onToChange: (val: string) => void;
  onClear?: () => void;
}

export function DateRangeFilter({
  from,
  to,
  onFromChange,
  onToChange,
  onClear,
}: DateRangeFilterProps) {
  const { t } = useLocale();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-xs">
        <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
        <label htmlFor="date-from" className="text-muted-foreground">
          {t('dateFrom')}
        </label>
        <input
          id="date-from"
          type="date"
          value={from}
          onChange={(e) => onFromChange(e.target.value)}
          className="bg-transparent text-xs text-primary focus:outline-none"
        />
      </div>

      <div className="flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-xs">
        <label htmlFor="date-to" className="text-muted-foreground">
          {t('dateTo')}
        </label>
        <input
          id="date-to"
          type="date"
          value={to}
          onChange={(e) => onToChange(e.target.value)}
          className="bg-transparent text-xs text-primary focus:outline-none"
        />
      </div>

      {(from || to) && onClear && (
        <Button variant="ghost" size="sm" onClick={onClear}>
          {t('clearFilters')}
        </Button>
      )}
    </div>
  );
}
