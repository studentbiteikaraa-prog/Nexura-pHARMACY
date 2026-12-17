import { Activity, Database, RefreshCw, Server } from 'lucide-react';
import { motion } from 'motion/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/contexts/LocaleContext';
import { useHealthStatus } from '@/hooks/useHealthStatus';
import { formatPKR } from '@/utils/currency';

export function HealthStatusPanel() {
  const { t } = useLocale();
  const { health, loading, error, refresh } = useHealthStatus();

  const apiBadge = loading ? (
    <Badge variant="info">Checking...</Badge>
  ) : error ? (
    <Badge variant="danger">{t('common.statusOffline')}</Badge>
  ) : health?.status === 'ok' ? (
    <Badge variant="success">{t('common.statusHealthy')}</Badge>
  ) : (
    <Badge variant="warning">{t('common.statusDegraded')}</Badge>
  );

  const dbConnected = health?.database.status === 'connected';

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="grid gap-4 md:grid-cols-3"
    >
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-xs font-medium text-muted-foreground">API Service</CardTitle>
          <Server className="h-4 w-4 text-secondary" />
        </CardHeader>
        <CardContent>
          <div className="mb-2 text-lg font-bold text-primary">
            {health?.service ?? 'pharmacy-erp-api'}
          </div>
          {apiBadge}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-xs font-medium text-muted-foreground">PostgreSQL</CardTitle>
          <Database className="h-4 w-4 text-secondary" />
        </CardHeader>
        <CardContent>
          <div className="mb-2 text-lg font-bold text-primary">
            {dbConnected ? t('common.dbConnected') : t('common.dbDisconnected')}
          </div>
          <Badge variant={dbConnected ? 'success' : 'warning'}>
            {health?.database.latencyMs !== undefined
              ? `${health.database.latencyMs} ms`
              : 'postgresql'}
          </Badge>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-xs font-medium text-muted-foreground">
            PKR Locale Check
          </CardTitle>
          <Activity className="h-4 w-4 text-secondary" />
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <div>
            <div className="text-lg font-bold text-primary">{formatPKR(184500)}</div>
            <div className="text-xs text-muted-foreground">ISO Currency: PKR</div>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refreshHealth')}
          </Button>
        </CardContent>
      </Card>
    </motion.div>
  );
}
