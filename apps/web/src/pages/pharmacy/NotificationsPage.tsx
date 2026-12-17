import { useCallback, useEffect, useState } from 'react';
import type { NotificationDto } from '@pharmacy-erp/shared';
import { Bell, Check, CheckCheck, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { pharmacyService } from '@/services/pharmacyService';
import { formatDisplayDate } from '@/utils/date';

const TYPE_VARIANT: Record<string, 'danger' | 'warning' | 'info'> = {
  EXPIRY_CRITICAL: 'danger',
  CUSTOMER_CREDIT_LIMIT: 'danger',
  PAYMENT_DUE: 'warning',
  LOW_STOCK: 'warning',
  EXPIRY_WARNING: 'warning',
  SUPPLIER_PAYABLE: 'warning',
  PAYROLL_REMINDER: 'info',
  RECURRING_EXPENSE_REMINDER: 'info',
};

export function NotificationsPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const list = await pharmacyService.listNotifications(unreadOnly);
      setNotifications(list);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast, t, unreadOnly]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    await pharmacyService.markNotificationRead(id);
    await loadNotifications();
  };

  const handleMarkAllRead = async () => {
    await pharmacyService.markAllNotificationsRead();
    pushToast(t('common.previewToast'), 'success');
    await loadNotifications();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button
            type="button"
            variant={!unreadOnly ? 'default' : 'outline'}
            size="sm"
            onClick={() => setUnreadOnly(false)}
          >
            All Alerts
          </Button>
          <Button
            type="button"
            variant={unreadOnly ? 'default' : 'outline'}
            size="sm"
            onClick={() => setUnreadOnly(true)}
          >
            Unread Only
          </Button>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadNotifications()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={handleMarkAllRead}>
            <CheckCheck className="h-3.5 w-3.5" />
            {t('markAllRead')}
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="border-b py-3">
          <CardTitle className="flex items-center gap-2 text-sm font-bold text-primary">
            <Bell className="h-4 w-4 text-secondary" />
            {t('nav.notifications')}
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {notifications.length === 0 ? (
            <div className="p-6">
              <EmptyState title={t('noNotifications')} />
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
                  n.isRead ? 'bg-muted/30 opacity-75' : 'bg-white'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Badge variant={TYPE_VARIANT[n.type] ?? 'info'}>
                      {n.type.replace(/_/g, ' ')}
                    </Badge>
                    <span className="font-semibold text-primary">{n.title}</span>
                  </div>
                  <p className="text-muted-foreground">{n.message}</p>
                  <div className="text-[11px] text-muted-foreground">
                    {formatDisplayDate(n.createdAt, lang)}
                  </div>
                </div>
                {!n.isRead && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleMarkRead(n.id)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Read
                  </Button>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
