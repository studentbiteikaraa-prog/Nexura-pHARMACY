import { useState } from 'react';
import { DateRangeFilter } from '@/components/shared/DateRangeFilter';
import { EmptyState } from '@/components/ui/empty-state';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale, type TranslationKey } from '@/contexts/LocaleContext';

export function ModulePlaceholderPage({ titleKey }: { titleKey: TranslationKey }) {
  const { t } = useLocale();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <DateRangeFilter
          from={dateFrom}
          to={dateTo}
          onFromChange={setDateFrom}
          onToChange={setDateTo}
          onClear={() => {
            setDateFrom('');
            setDateTo('');
          }}
        />
      </div>
      <Card className="shadow-sm">
        <CardHeader className="border-b py-3">
          <CardTitle className="text-sm font-bold text-primary">{t(titleKey)}</CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <EmptyState title={t(titleKey)} description={t('emptyDescription')} />
        </CardContent>
      </Card>
    </div>
  );
}
