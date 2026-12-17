import { useCallback, useEffect, useState } from 'react';
import type { NotificationDto } from '@pharmacy-erp/shared';
import { Bell, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useLocale } from '@/contexts/LocaleContext';
import { pharmacyService } from '@/services/pharmacyService';

const TYPE_VARIANT: Record<string, 'danger' | 'warning' | 'info'> = {
  EXPIRY_CRITICAL: 'danger',
  CUSTOMER_CREDIT_LIMIT: 'danger',
  PAYMENT_DUE: 'warning',
  LOW_STOCK: 'warning',
  EXPIRY_WARNING: 'warning',
  SUPPLIER_PAYABLE: 'warning',
};

export function NotificationCenter() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<NotificationDto[]>([]);

  const loadAlerts = useCallback(async () => {
    try {
      const list = await pharmacyService.listNotifications(false);
      setAlerts(list.slice(0, 12));
    } catch {
      // Silently ignore header poll errors if user lacks permission
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const unreadCount = alerts.filter((a) => !a.isRead).length;

  const markAllRead = async () => {
    await pharmacyService.markAllNotificationsRead();
    setAlerts((prev) => prev.map((a) => ({ ...a, isRead: true })));
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t('notifications')}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadAlerts();
        }}
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-md border bg-card text-primary hover:bg-muted"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -end-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute end-0 top-10 z-40 max-h-80 w-80 overflow-y-auto rounded-lg border bg-card shadow-lg">
          <div className="flex items-center justify-between border-b px-3.5 py-2.5">
            <span className="text-xs font-bold text-primary">{t('notifications')}</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-secondary hover:underline"
              >
                <Check className="h-3 w-3" />
                {t('markAllRead')}
              </button>
            )}
          </div>
          <div className="divide-y">
            {alerts.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">
                {t('noNotifications')}
              </p>
            ) : (
              alerts.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-start justify-between gap-2 px-3.5 py-2.5 text-xs ${
                    item.isRead ? 'opacity-60' : 'bg-white'
                  }`}
                >
                  <div>
                    <div className="font-medium text-primary">{item.title}</div>
                    <div className="text-[11px] text-muted-foreground">{item.message}</div>
                  </div>
                  <Badge variant={TYPE_VARIANT[item.type] ?? 'info'}>
                    {item.type.split('_')[0]}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
