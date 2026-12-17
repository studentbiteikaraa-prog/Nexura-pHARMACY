import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { CashierShiftDto } from '@pharmacy-erp/shared';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { posService } from '@/services/posService';
import { formatPKR } from '@/utils/currency';

export function ShiftClosingPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();
  const [shift, setShift] = useState<CashierShiftDto | null>(null);
  const [lastClosed, setLastClosed] = useState<CashierShiftDto | null>(null);
  const [openingCash, setOpeningCash] = useState('10000');
  const [actualCash, setActualCash] = useState('0');
  const [notes, setNotes] = useState('');

  const loadShift = useCallback(async () => {
    const s = await posService.getCurrentShift();
    setShift(s);
  }, []);

  useEffect(() => {
    void loadShift();
  }, [loadShift]);

  const handleOpenShift = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const opened = await posService.openShift(Number(openingCash || 0));
      setShift(opened);
      setLastClosed(null);
      pushToast(t('common.previewToast'), 'success');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleCloseShift = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const closed = await posService.closeShift(Number(actualCash || 0), notes || undefined);
      setLastClosed(closed);
      setShift(null);
      pushToast(t('common.previewToast'), 'success');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  return (
    <Card className="max-w-lg shadow-sm">
      <CardHeader className="border-b py-3">
        <CardTitle className="flex items-center gap-2 text-sm font-bold text-primary">
          <Lock className="h-4 w-4 text-secondary" />
          <span>{t('nav.shiftClosing')}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 p-5 text-xs">
        {shift ? (
          <form onSubmit={(e) => void handleCloseShift(e)} className="space-y-3">
            <div className="flex justify-between rounded bg-muted p-3">
              <span>{t('pos.openingCash')}</span>
              <strong>{formatPKR(shift.openingCash, lang)}</strong>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('pos.actualCountedCash')}
              </label>
              <input
                required
                type="number"
                min={0}
                step="0.01"
                value={actualCash}
                onChange={(e) => setActualCash(e.target.value)}
                className="w-full rounded border px-3 py-1.5"
              />
            </div>
            <input
              placeholder="Handover notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded border px-3 py-1.5"
            />
            <Button type="submit" variant="secondary" size="sm">
              {t('pos.closeShiftSubmit')}
            </Button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleOpenShift(e)} className="space-y-3">
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('pos.openingCash')}
              </label>
              <input
                required
                type="number"
                min={0}
                step="0.01"
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="w-full rounded border px-3 py-1.5"
              />
            </div>
            <Button type="submit" variant="secondary" size="sm">
              {t('pos.openShift')}
            </Button>
          </form>
        )}

        {lastClosed && (
          <div className="space-y-1 rounded border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
            <div className="flex justify-between">
              <span>{t('pos.expectedCash')}</span>
              <strong>{formatPKR(lastClosed.expectedCash ?? 0, lang)}</strong>
            </div>
            <div className="flex justify-between">
              <span>{t('pos.actualCountedCash')}</span>
              <strong>{formatPKR(lastClosed.actualCountedCash ?? 0, lang)}</strong>
            </div>
            <div className="flex justify-between">
              <span>{t('pos.variance')}</span>
              <strong>{formatPKR(lastClosed.variance ?? 0, lang)}</strong>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
