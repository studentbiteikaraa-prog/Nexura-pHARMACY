import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Languages, Lock, ShieldAlert } from 'lucide-react';
import { PERMISSIONS } from '@pharmacy-erp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { ApiClientError } from '@/services/apiClient';

export function LoginPage() {
  const { user, login } = useAuth();
  const { t, toggleLanguage } = useLocale();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    const dest = user.permissions.includes(PERMISSIONS.DASHBOARD_ADMIN) ? '/admin' : '/cashier';
    return <Navigate to={dest} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const loggedIn = await login({ identifier, password });
      const dest = loggedIn.permissions.includes(PERMISSIONS.DASHBOARD_ADMIN)
        ? '/admin'
        : '/cashier';
      navigate(dest, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to reach authentication server');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <div className="mb-4 flex w-full max-w-md justify-end">
        <Button variant="outline" size="sm" onClick={toggleLanguage}>
          <Languages className="h-3.5 w-3.5" />
          <span>{t('languageToggle')}</span>
        </Button>
      </div>

      <Card className="w-full max-w-md border-border shadow-sm">
        <CardHeader className="space-y-2 border-b bg-primary text-white rounded-t-lg">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-md bg-secondary text-base font-bold text-white">
              Rx
            </div>
            <div>
              <CardTitle className="text-base text-white">{t('appTitle')}</CardTitle>
              <p className="text-xs text-slate-300">{t('appSubtitle')}</p>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-6">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="identifier" className="block text-xs font-semibold text-primary">
                {t('usernameOrEmail')}
              </label>
              <input
                id="identifier"
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="demo.admin"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-xs font-semibold text-primary">
                {t('password')}
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            <div className="flex items-center justify-between text-xs">
              <Link to="/forgot-password" className="font-medium text-secondary hover:underline">
                {t('forgotPassword')}
              </Link>
              <span className="text-muted-foreground">Argon2id · HttpOnly Session</span>
            </div>

            <Button type="submit" variant="secondary" className="w-full" disabled={submitting}>
              <Lock className="h-4 w-4" />
              <span>{submitting ? t('signingIn') : t('signIn')}</span>
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
