import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/contexts/LocaleContext';
import { authService } from '@/services/authService';

export function ForgotPasswordPage() {
  const { t } = useLocale();
  const [email, setEmail] = useState('');
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [devPreview, setDevPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await authService.forgotPassword({ email });
      setResultMsg(res.message);
      setDevPreview(res.resetTokenPreview ?? null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="border-b">
          <CardTitle>Reset Password Request</CardTitle>
        </CardHeader>
        <CardContent className="p-6">
          {resultMsg ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{resultMsg}</span>
              </div>
              {devPreview && (
                <div className="rounded-md border bg-muted p-3 text-xs">
                  <div className="font-semibold text-primary">Development Reset Token:</div>
                  <code className="break-all text-secondary">{devPreview}</code>
                  <div className="mt-2">
                    <Link
                      to={`/reset-password?token=${encodeURIComponent(devPreview)}`}
                      className="font-semibold text-secondary underline"
                    >
                      Proceed to Reset Password →
                    </Link>
                  </div>
                </div>
              )}
              <Link to="/login" className="inline-flex items-center gap-1 text-xs text-secondary">
                <ArrowLeft className="h-3.5 w-3.5" />
                {t('backToLogin')}
              </Link>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-xs font-semibold text-primary">
                  Account Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="user@pharmacy-erp.local"
                />
              </div>
              <Button type="submit" variant="secondary" className="w-full" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Request Reset Token'}
              </Button>
              <Link
                to="/login"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t('backToLogin')}
              </Link>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
