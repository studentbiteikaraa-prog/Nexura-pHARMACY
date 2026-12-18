import { Monitor, Moon, Sparkles, Sun, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { usePreferences, type ThemeMode } from '@/contexts/PreferencesContext';
import type { SoundEffectName } from '@/utils/soundManager';

const SOUND_LABELS: Array<{ key: SoundEffectName; label: string }> = [
  { key: 'click', label: 'Button Click' },
  { key: 'navigate', label: 'Sidebar & Tab Navigation' },
  { key: 'success', label: 'Save & Update Success' },
  { key: 'delete', label: 'Delete Confirmation' },
  { key: 'clear', label: 'Clear / Reset Actions' },
  { key: 'print', label: 'Print Command Initiated' },
  { key: 'checkout', label: 'POS Checkout Success' },
  { key: 'scan', label: 'Barcode / QR Scan' },
  { key: 'error', label: 'Error & Warning Alerts' },
  { key: 'modal', label: 'Modal Open / Confirm' },
];

export function AppearanceSettingsCard() {
  const { prefs, updatePrefs, toggleSoundEffect, previewSound } = usePreferences();

  const themes: Array<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
    { mode: 'light', label: 'Light Mode', icon: Sun },
    { mode: 'dark', label: 'Dark Mode', icon: Moon },
    { mode: 'system', label: 'System Default', icon: Monitor },
  ];

  return (
    <Card>
      <CardHeader className="border-b py-3">
        <CardTitle className="flex items-center gap-2 text-sm font-bold text-primary">
          <Sparkles className="h-4 w-4 text-secondary" />
          Appearance &amp; Sounds
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5 pt-4 text-xs">
        {/* Theme Selector */}
        <div className="space-y-2">
          <div className="font-semibold text-primary">Theme Mode</div>
          <div className="flex flex-wrap gap-2">
            {themes.map((item) => {
              const Icon = item.icon;
              const active = prefs.theme === item.mode;
              return (
                <Button
                  key={item.mode}
                  type="button"
                  size="sm"
                  variant={active ? 'secondary' : 'outline'}
                  onClick={() => updatePrefs({ theme: item.mode })}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Button>
              );
            })}
          </div>
        </div>

        {/* Animations & Reduced Motion */}
        <div className="grid gap-3 border-t pt-4 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between rounded-lg border p-3">
            <div>
              <div className="font-semibold text-primary">UI Animations</div>
              <div className="text-[11px] text-muted-foreground">
                Smooth page, modal, chart &amp; KPI transitions
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.animationsEnabled}
              onChange={(e) => updatePrefs({ animationsEnabled: e.target.checked })}
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between rounded-lg border p-3">
            <div>
              <div className="font-semibold text-primary">Reduced Motion</div>
              <div className="text-[11px] text-muted-foreground">
                Minimize motion (also respects OS setting)
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.reducedMotion}
              onChange={(e) => updatePrefs({ reducedMotion: e.target.checked })}
            />
          </label>
        </div>

        {/* Master Sound & Volume */}
        <div className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 font-semibold text-primary">
              <input
                type="checkbox"
                checked={prefs.soundEnabled}
                onChange={(e) => updatePrefs({ soundEnabled: e.target.checked })}
              />
              {prefs.soundEnabled ? (
                <Volume2 className="h-4 w-4 text-secondary" />
              ) : (
                <VolumeX className="h-4 w-4 text-muted-foreground" />
              )}
              <span>Master Sound Effects</span>
            </label>

            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">
                Volume ({Math.round(prefs.soundVolume * 100)}%)
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(prefs.soundVolume * 100)}
                disabled={!prefs.soundEnabled}
                onChange={(e) => updatePrefs({ soundVolume: Number(e.target.value) / 100 })}
                className="w-28 accent-teal-600"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!prefs.soundEnabled}
                onClick={() => previewSound('checkout')}
              >
                Preview
              </Button>
            </div>
          </div>

          {/* Individual Sound Effects */}
          <div className="grid gap-2 sm:grid-cols-2">
            {SOUND_LABELS.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between rounded-lg border px-3 py-2"
              >
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!prefs.soundEnabled}
                    checked={prefs.soundEffects[item.key]}
                    onChange={(e) => toggleSoundEffect(item.key, e.target.checked)}
                  />
                  <span>{item.label}</span>
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={!prefs.soundEnabled}
                  onClick={() => previewSound(item.key)}
                  className="h-6 px-2 text-[11px]"
                >
                  Test
                </Button>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
