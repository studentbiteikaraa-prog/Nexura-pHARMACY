import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/contexts/LocaleContext';

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border bg-card px-6 py-12 text-center shadow-sm">
      <div className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-accent text-secondary">
        <Inbox className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-primary">{title ?? t('emptyTitle')}</h3>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">
        {description ?? t('emptyDescription')}
      </p>
      {actionLabel && onAction && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  const { t } = useLocale();
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-red-50/60 px-6 py-10 text-center"
    >
      <div className="mb-3 grid h-10 w-10 place-items-center rounded-full bg-red-100 text-red-700">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-red-800">{title ?? t('errorTitle')}</h3>
      <p className="mt-1 max-w-sm text-xs text-red-700/80">
        {description ?? t('errorDescription')}
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4 bg-white" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{t('retry')}</span>
        </Button>
      )}
    </div>
  );
}
