import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AuthSessionSummary } from '@pharmacy-erp/shared';
import { KeyRound, Laptop, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiClientError } from '@/services/apiClient';
import { authService } from '@/services/authService';

export function SecuritySettingsPage() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sessions, setSessions] = useState<AuthSessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const list = await authService.listSessions();
      setSessions(list);
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    try {
      await authService.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwdMsg({ type: 'ok', text: 'Password updated. Other device sessions were revoked.' });
      await loadSessions();
    } catch (err) {
      setPwdMsg({
        type: 'err',
        text: err instanceof ApiClientError ? err.message : 'Unable to change password',
      });
    }
  };

  const handleRevoke = async (sessionId: string) => {
    await authService.revokeSession(sessionId);
    await loadSessions();
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader className="border-b">
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-secondary" />
            Change Password
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <form onSubmit={(e) => void handlePasswordChange(e)} className="space-y-4">
            {pwdMsg && (
              <div
                className={`rounded-md border p-3 text-xs ${
                  pwdMsg.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {pwdMsg.text}
              </div>
            )}
            <div className="space-y-1">
              <label htmlFor="curPwd" className="block text-xs font-semibold text-primary">
                Current Password
              </label>
              <input
                id="curPwd"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-md border border-input px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="newPwd" className="block text-xs font-semibold text-primary">
                New Strong Password
              </label>
              <input
                id="newPwd"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-md border border-input px-3 py-2 text-sm"
              />
            </div>
            <Button type="submit" variant="secondary">
              Update Password
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b">
          <CardTitle className="flex items-center gap-2">
            <Laptop className="h-4 w-4 text-secondary" />
            Active Sessions
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y p-5 pt-2">
          {loadingSessions ? (
            <p className="py-4 text-xs text-muted-foreground">Loading active sessions...</p>
          ) : sessions.length === 0 ? (
            <p className="py-4 text-xs text-muted-foreground">No active sessions found.</p>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between py-3 text-xs">
                <div>
                  <div className="flex items-center gap-2 font-semibold text-primary">
                    <span>{s.ipAddress ?? 'Unknown IP'}</span>
                    {s.isCurrent && <Badge variant="success">Current</Badge>}
                  </div>
                  <div className="max-w-xs truncate text-muted-foreground">
                    {s.userAgent ?? 'Browser Session'}
                  </div>
                </div>
                {!s.isCurrent && (
                  <Button variant="outline" size="sm" onClick={() => void handleRevoke(s.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    Revoke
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
