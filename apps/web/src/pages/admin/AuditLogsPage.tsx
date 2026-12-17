import { useCallback, useEffect, useState } from 'react';
import { PERMISSIONS, type AuditLogItem } from '@pharmacy-erp/shared';
import { ReportExportBar } from '@/components/shared/ReportExportBar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { adminService } from '@/services/adminService';

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.listAuditLogs(1, 100);
      setLogs(res.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const filteredLogs = logs.filter((l) => {
    if (actionFilter && !l.action.toLowerCase().includes(actionFilter.toLowerCase())) return false;
    if (entityFilter && l.entityType !== entityFilter) return false;
    return true;
  });

  const entityTypes = Array.from(new Set(logs.map((l) => l.entityType))).sort();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-3 text-xs">
        <div className="flex flex-wrap gap-2">
          <input
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            placeholder="Filter by action (e.g. PRICE, ADJUST, PAYROLL)..."
            className="w-64 rounded border px-2.5 py-1.5"
          />
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="rounded border bg-card px-2.5 py-1.5"
          >
            <option value="">All Entities</option>
            {entityTypes.map((et) => (
              <option key={et} value={et}>
                {et}
              </option>
            ))}
          </select>
        </div>
        <ReportExportBar report="audit-logs" requiredPermission={PERMISSIONS.AUDIT_VIEW} />
      </div>

      <Card>
        <CardHeader className="border-b py-3">
          <CardTitle className="text-sm font-bold text-primary">
            Immutable Security &amp; Audit Trail
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <p className="p-5 text-xs text-muted-foreground">Loading audit logs...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-muted text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Timestamp (UTC)</th>
                    <th className="px-4 py-2.5">Action</th>
                    <th className="px-4 py-2.5">Actor</th>
                    <th className="px-4 py-2.5">Entity</th>
                    <th className="px-4 py-2.5">Details</th>
                    <th className="px-4 py-2.5">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={
                            log.action.includes('FAILED') || log.action.includes('LOCKED')
                              ? 'danger'
                              : 'info'
                          }
                        >
                          {log.action}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-primary">
                        {log.user?.username ?? 'System'}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{log.entityType}</td>
                      <td className="max-w-xs truncate px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {log.newValues ? JSON.stringify(log.newValues) : '-'}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{log.ipAddress ?? '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
