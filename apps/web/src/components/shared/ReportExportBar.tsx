import type { ExportFormat, ExportReportType, PermissionCode } from '@pharmacy-erp/shared';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { pharmacyService } from '@/services/pharmacyService';

interface ReportExportBarProps {
  report: ExportReportType;
  requiredPermission: PermissionCode;
  params?: { from?: string; to?: string; days?: number };
  showPrint?: boolean;
}

export function ReportExportBar({
  report,
  requiredPermission,
  params,
  showPrint = true,
}: ReportExportBarProps) {
  const { user } = useAuth();
  const { t } = useLocale();
  const { pushToast } = useToast();

  if (!user?.permissions.includes(requiredPermission)) {
    return null;
  }

  const runExport = async (format: ExportFormat) => {
    try {
      await pharmacyService.downloadExport(report, format, params);
      pushToast(t('common.previewToast'), 'success');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  return (
    <div className="print-hidden flex flex-wrap items-center gap-1.5">
      <Button type="button" variant="outline" size="sm" onClick={() => void runExport('csv')}>
        <Download className="h-3.5 w-3.5" />
        {t('exports.csv')}
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={() => void runExport('xlsx')}>
        <FileSpreadsheet className="h-3.5 w-3.5" />
        {t('exports.xlsx')}
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={() => void runExport('pdf')}>
        <FileText className="h-3.5 w-3.5" />
        {t('exports.pdf')}
      </Button>
      {showPrint && (
        <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
          <Printer className="h-3.5 w-3.5" />
          {t('common.printSummary')}
        </Button>
      )}
    </div>
  );
}
