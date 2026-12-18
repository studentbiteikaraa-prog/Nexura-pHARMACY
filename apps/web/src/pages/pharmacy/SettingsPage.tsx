import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { PharmacySettingsDto } from '@pharmacy-erp/shared';
import { Save } from 'lucide-react';
import { AppearanceSettingsCard } from '@/components/settings/AppearanceSettingsCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { pharmacyService } from '@/services/pharmacyService';

export function SettingsPage() {
  const { t } = useLocale();
  const { pushToast } = useToast();

  const [form, setForm] = useState<PharmacySettingsDto | null>(null);
  const [expiryInput, setExpiryInput] = useState('30, 60, 90');
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const s = await pharmacyService.getSettings();
      setForm(s);
      setExpiryInput(s.expiryAlertDays.join(', '));
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  }, [pushToast, t]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const parsedDays = expiryInput
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isFinite(n) && n > 0)
        .map((n) => Math.floor(n));
      const updated = await pharmacyService.updateSettings({
        ...form,
        expiryAlertDays: parsedDays.length > 0 ? parsedDays : [30, 60, 90],
      });
      setForm(updated);
      setExpiryInput(updated.expiryAlertDays.join(', '));
      pushToast(t('common.previewToast'), 'success');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return <div className="p-6 text-xs text-muted-foreground">{t('loadingData')}</div>;
  }

  return (
    <form onSubmit={handleSave} className="space-y-4 text-xs">
      <Card>
        <CardHeader className="border-b py-3">
          <CardTitle className="text-sm font-bold text-primary">
            {t('settingsPage.shopDetails')}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium">Shop Name *</label>
            <input
              required
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Phone</label>
            <input
              value={form.shopPhone}
              onChange={(e) => setForm({ ...form, shopPhone: e.target.value })}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Drug License No</label>
            <input
              value={form.drugLicenseNo}
              onChange={(e) => setForm({ ...form, drugLicenseNo: e.target.value })}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">NTN No</label>
            <input
              value={form.ntnNo}
              onChange={(e) => setForm({ ...form, ntnNo: e.target.value })}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-medium">Address</label>
            <input
              value={form.shopAddress}
              onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Date Format</label>
            <select
              value={form.dateFormat}
              onChange={(e) =>
                setForm({
                  ...form,
                  dateFormat: e.target.value as PharmacySettingsDto['dateFormat'],
                })
              }
              className="w-full rounded border px-2.5 py-1.5"
            >
              <option value="DD-MMM-YYYY">DD-MMM-YYYY</option>
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium">Default Tax Rate (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={form.defaultTaxRate}
              onChange={(e) => setForm({ ...form, defaultTaxRate: Number(e.target.value) })}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b py-3">
          <CardTitle className="text-sm font-bold text-primary">
            {t('settingsPage.alertsAndLoyalty')}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium">{t('settingsPage.expiryAlertDays')}</label>
            <input
              value={expiryInput}
              onChange={(e) => setExpiryInput(e.target.value)}
              placeholder="30, 60, 90"
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">{t('settingsPage.creditWarnPct')}</label>
            <input
              type="number"
              min={10}
              max={100}
              value={form.customerCreditWarningPercent}
              onChange={(e) =>
                setForm({ ...form, customerCreditWarningPercent: Number(e.target.value) })
              }
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">
              {t('settingsPage.supplierAlertThreshold')}
            </label>
            <input
              type="number"
              min={0}
              value={form.supplierPayableAlertThreshold}
              onChange={(e) =>
                setForm({ ...form, supplierPayableAlertThreshold: Number(e.target.value) })
              }
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input
              id="loyalty-toggle"
              type="checkbox"
              checked={form.loyalty.enabled}
              onChange={(e) =>
                setForm({ ...form, loyalty: { ...form.loyalty, enabled: e.target.checked } })
              }
            />
            <label htmlFor="loyalty-toggle" className="font-medium">
              {t('settingsPage.enableLoyalty')}
            </label>
          </div>
          <div>
            <label className="mb-1 block font-medium">{t('settingsPage.pointsPer100')}</label>
            <input
              type="number"
              min={0}
              step="0.5"
              value={form.loyalty.pointsPer100Pkr}
              onChange={(e) =>
                setForm({
                  ...form,
                  loyalty: { ...form.loyalty, pointsPer100Pkr: Number(e.target.value) },
                })
              }
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">{t('settingsPage.pkrPerPoint')}</label>
            <input
              type="number"
              min={0}
              step="0.1"
              value={form.loyalty.pkrPerPoint}
              onChange={(e) =>
                setForm({
                  ...form,
                  loyalty: { ...form.loyalty, pkrPerPoint: Number(e.target.value) },
                })
              }
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">{t('settingsPage.minRedeem')}</label>
            <input
              type="number"
              min={0}
              value={form.loyalty.minRedeemPoints}
              onChange={(e) =>
                setForm({
                  ...form,
                  loyalty: { ...form.loyalty, minRedeemPoints: Number(e.target.value) },
                })
              }
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          <Save className="h-4 w-4" />
          {t('settingsPage.saveSettings')}
        </Button>
      </div>

      <AppearanceSettingsCard />
    </form>
  );
}
