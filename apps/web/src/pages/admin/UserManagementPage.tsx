import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { RoleSummary, UserSummary } from '@pharmacy-erp/shared';
import { Shield, UserPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { adminService, type PermissionRecord } from '@/services/adminService';
import { ApiClientError } from '@/services/apiClient';

export function UserManagementPage() {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [permissions, setPermissions] = useState<PermissionRecord[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [newRoleId, setNewRoleId] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [u, r, p] = await Promise.all([
        adminService.listUsers(),
        adminService.listRoles(),
        adminService.listPermissions(),
      ]);
      setUsers(u);
      setRoles(r);
      setPermissions(p);
      if (!selectedRoleId && r[0]) setSelectedRoleId(r[0].id);
      if (!newRoleId && r[0]) setNewRoleId(r[0].id);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load users and roles');
    }
  }, [selectedRoleId, newRoleId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await adminService.createUser({
        username,
        email,
        fullName,
        password,
        roleIds: [newRoleId],
        preferredLang: 'EN',
        mustChangePassword: false,
      });
      setUsername('');
      setEmail('');
      setFullName('');
      setPassword('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create user');
    }
  };

  const handleToggleStatus = async (user: UserSummary) => {
    setError(null);
    try {
      await adminService.updateUserStatus(user.id, {
        isActive: !user.isActive,
        unlockAccount: Boolean(user.lockedUntil),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update status');
    }
  };

  const selectedRole = roles.find((r) => r.id === selectedRoleId);

  const handleToggleRolePermission = async (code: string) => {
    if (!selectedRole) return;
    const current = new Set(selectedRole.permissions);
    if (current.has(code)) current.delete(code);
    else current.add(code);
    await adminService.updateRolePermissions(selectedRole.id, {
      permissionCodes: Array.from(current),
    });
    await loadData();
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="border-b">
            <CardTitle>Staff Accounts &amp; Status</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-muted text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">User</th>
                    <th className="px-4 py-2.5">Roles</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-primary">{u.fullName}</div>
                        <div className="text-muted-foreground">
                          {u.username} · {u.email}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {u.roles.map((r) => (
                          <Badge key={r.id} variant="info" className="me-1">
                            {r.code}
                          </Badge>
                        ))}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant={u.isActive ? 'success' : 'danger'}>
                          {u.isActive ? 'Active' : 'Disabled'}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleToggleStatus(u)}
                        >
                          {u.isActive ? 'Disable' : 'Activate'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b">
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-secondary" />
              Create User
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={(e) => void handleCreateUser(e)} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-md border border-input px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-md border border-input px-3 py-1.5 text-xs"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-input px-3 py-1.5 text-xs"
              />
              <input
                type="password"
                required
                placeholder="Strong Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-input px-3 py-1.5 text-xs"
              />
              <select
                value={newRoleId}
                onChange={(e) => setNewRoleId(e.target.value)}
                className="w-full rounded-md border border-input bg-card px-3 py-1.5 text-xs"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
              <Button type="submit" variant="secondary" size="sm" className="w-full">
                Create Account
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b">
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-secondary" />
            Granular Role Permission Matrix
          </CardTitle>
          <select
            value={selectedRoleId}
            onChange={(e) => setSelectedRoleId(e.target.value)}
            className="rounded-md border border-input bg-card px-3 py-1.5 text-xs"
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.code})
              </option>
            ))}
          </select>
        </CardHeader>
        <CardContent className="grid gap-2 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {permissions.map((perm) => {
            const checked = selectedRole?.permissions.includes(perm.code) ?? false;
            return (
              <label
                key={perm.id}
                className="flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-xs hover:bg-muted"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => void handleToggleRolePermission(perm.code)}
                  className="mt-0.5 accent-secondary"
                />
                <div>
                  <div className="font-semibold text-primary">{perm.code}</div>
                  <div className="text-muted-foreground">{perm.description}</div>
                </div>
              </label>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
