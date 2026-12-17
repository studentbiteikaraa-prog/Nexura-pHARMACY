import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/contexts/LocaleContext';
import { HealthStatusPanel } from '@/features/health/HealthStatusPanel';

const foundationTelemetrySample = [
  { label: 'API', score: 100 },
  { label: 'Zod', score: 100 },
  { label: 'CORS', score: 100 },
  { label: 'Tokens', score: 100 },
  { label: 'RTL', score: 100 },
];

export function FoundationPage() {
  const { t } = useLocale();

  return (
    <div className="space-y-5">
      <HealthStatusPanel />

      <Card>
        <CardHeader>
          <CardTitle>Foundation Verification Overview</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t('appSubtitle')}</p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={foundationTelemetrySample}>
                <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 12 }} />
                <YAxis hide domain={[0, 100]} />
                <Tooltip />
                <Bar dataKey="score" fill="#0d9488" radius={[4, 4, 0, 0]} barSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
