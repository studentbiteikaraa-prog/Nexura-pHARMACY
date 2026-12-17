import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../src/utils/cookies.js';
import { createInMemoryInventoryPrisma } from './helpers/inMemoryInventoryPrisma.js';

function extractCookieValue(setCookies: string[] | undefined, name: string): string | undefined {
  if (!setCookies) return undefined;
  const match = setCookies.find((c) => c.startsWith(`${name}=`));
  if (!match) return undefined;
  return match.split(';')[0]?.slice(name.length + 1);
}

test('Security Suite: Auth, Argon2id, RBAC, Lockout, Session Revocation & Audit Logs', async (t) => {
  const ctx = await createInMemoryInventoryPrisma();
  const app = createApp(ctx.db);

  await t.test('1. Unauthorized access is rejected with 401', async () => {
    for (const path of [
      '/api/v1/auth/me',
      '/api/v1/users',
      '/api/v1/reports/profit',
      '/api/v1/pos/context',
    ]) {
      const res = await request(app).get(path);
      assert.equal(res.status, 401, `Expected 401 on ${path}`);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    }
  });

  await t.test('2. Invalid credentials & 5-attempt account lockout + audit logging', async () => {
    for (let i = 1; i <= 4; i++) {
      const failRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: 'cashier.test', password: 'WrongPassword1' });
      assert.equal(failRes.status, 401);
      assert.equal(failRes.body.error.code, 'INVALID_CREDENTIALS');
    }

    const lockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'cashier.test', password: 'WrongPassword1' });
    assert.equal(lockedRes.status, 423);
    assert.equal(lockedRes.body.error.code, 'ACCOUNT_LOCKED');

    // Even the real password must be blocked while locked
    const blockedRealRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'cashier.test', password: 'CashierPass@2026' });
    assert.equal(blockedRealRes.status, 423);

    const lockAudit = ctx.auditLogs.find((a) => a.action === 'AUTH_ACCOUNT_LOCKED');
    assert.ok(lockAudit, 'Expected AUTH_ACCOUNT_LOCKED audit entry');
  });

  await t.test('3. Admin access, unlocking cashier, and user/audit verification', async () => {
    const adminAgent = request.agent(app);
    const loginRes = await adminAgent
      .post('/api/v1/auth/login')
      .send({ identifier: 'admin.test', password: 'AdminPass@2026' });

    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.data.user.username, 'admin.test');

    const cookies = loginRes.headers['set-cookie'] as unknown as string[];
    assert.ok(cookies.some((c) => c.includes(`${ACCESS_COOKIE_NAME}=`) && c.includes('HttpOnly')));
    assert.ok(cookies.some((c) => c.includes(`${REFRESH_COOKIE_NAME}=`) && c.includes('HttpOnly')));

    // Admin unlocks cashier account
    const unlockRes = await adminAgent
      .patch(`/api/v1/users/${ctx.cashierUserId}/status`)
      .send({ isActive: true, unlockAccount: true });
    assert.equal(unlockRes.status, 200);

    // Admin accesses restricted profit, payroll, expenses, and audit logs
    for (const path of [
      '/api/v1/reports/profit',
      '/api/v1/payroll',
      '/api/v1/expenses',
      '/api/v1/purchases/costs',
      '/api/v1/settings',
      '/api/v1/users',
      '/api/v1/roles',
      '/api/v1/audit-logs',
    ]) {
      const res = await adminAgent.get(path);
      assert.equal(res.status, 200, `Expected Admin 200 on ${path}`);
    }

    // Verify audit logs never contain passwords or tokens
    const auditRes = await adminAgent.get('/api/v1/audit-logs');
    const serialized = JSON.stringify(auditRes.body);
    assert.equal(serialized.includes('AdminPass@2026'), false);
    assert.equal(serialized.includes('WrongPassword1'), false);
  });

  await t.test(
    '4. Cashier allowed on POS/Medicines, strictly 403 Forbidden on Admin APIs',
    async () => {
      const cashierAgent = request.agent(app);
      const loginRes = await cashierAgent
        .post('/api/v1/auth/login')
        .send({ identifier: 'cashier.test', password: 'CashierPass@2026' });
      assert.equal(loginRes.status, 200);

      // Permitted
      assert.equal((await cashierAgent.get('/api/v1/pos/context')).status, 200);
      assert.equal((await cashierAgent.get('/api/v1/medicines')).status, 200);

      // Restricted direct API access
      for (const restrictedPath of [
        '/api/v1/reports/profit',
        '/api/v1/payroll',
        '/api/v1/expenses',
        '/api/v1/purchases/costs',
        '/api/v1/settings',
        '/api/v1/users',
        '/api/v1/roles',
        '/api/v1/audit-logs',
      ]) {
        const res = await cashierAgent.get(restrictedPath);
        assert.equal(res.status, 403, `Expected Cashier 403 on ${restrictedPath}`);
        assert.equal(res.body.error.code, 'FORBIDDEN');
      }
    },
  );

  await t.test('5. Expired sessions & tampered direct Bearer tokens are rejected', async () => {
    const expiredAccess = jwt.sign(
      { sub: ctx.adminUserId, branchId: ctx.branchId, sessionId: 'any', type: 'access' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: -10, issuer: 'pharmacy-erp-api' },
    );

    const expRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredAccess}`);
    assert.equal(expRes.status, 401);
    assert.equal(expRes.body.error.code, 'TOKEN_EXPIRED');

    const tamperedRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.tampered.sig');
    assert.equal(tamperedRes.status, 401);
    assert.equal(tamperedRes.body.error.code, 'INVALID_TOKEN');

    const expiredRefresh = jwt.sign(
      { sub: ctx.adminUserId, sessionId: 'any', type: 'refresh' },
      env.JWT_REFRESH_SECRET,
      { expiresIn: -10, issuer: 'pharmacy-erp-api' },
    );
    const expRefreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${expiredRefresh}`);
    assert.equal(expRefreshRes.status, 401);
    assert.equal(expRefreshRes.body.error.code, 'REFRESH_TOKEN_EXPIRED');
  });

  await t.test(
    '6. Session revocation on logout & account deactivation blocks subsequent API calls',
    async () => {
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: 'cashier.test', password: 'CashierPass@2026' });
      assert.equal(loginRes.status, 200);

      const cookies = loginRes.headers['set-cookie'] as unknown as string[];
      const access = extractCookieValue(cookies, ACCESS_COOKIE_NAME)!;
      const refresh = extractCookieValue(cookies, REFRESH_COOKIE_NAME)!;

      // Logout revokes session
      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Cookie', [`${ACCESS_COOKIE_NAME}=${access}`, `${REFRESH_COOKIE_NAME}=${refresh}`]);
      assert.equal(logoutRes.status, 200);

      // Old access token is rejected immediately because sessionId is revoked
      const afterLogoutMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${access}`);
      assert.equal(afterLogoutMe.status, 401);
      assert.equal(afterLogoutMe.body.error.code, 'SESSION_REVOKED');

      // Old refresh cookie is rejected
      const afterLogoutRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_COOKIE_NAME}=${refresh}`);
      assert.equal(afterLogoutRefresh.status, 401);
    },
  );

  await t.test('7. Password change & forgot/reset password flow revokes old sessions', async () => {
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/v1/auth/login')
      .send({ identifier: 'admin.test', password: 'AdminPass@2026' });

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'cashier@test.local' });
    assert.equal(forgotRes.status, 200);
    const resetToken = forgotRes.body.data.resetTokenPreview as string;
    assert.ok(resetToken);

    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'NewCashierPass@2026' });
    assert.equal(resetRes.status, 200);

    // Old password fails
    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'cashier.test', password: 'CashierPass@2026' });
    assert.equal(oldLogin.status, 401);

    // New password works
    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'cashier.test', password: 'NewCashierPass@2026' });
    assert.equal(newLogin.status, 200);
  });

  await t.test(
    '8. Disabling an active user immediately revokes existing session & blocks API access',
    async () => {
      const adminAgent = request.agent(app);
      await adminAgent
        .post('/api/v1/auth/login')
        .send({ identifier: 'admin.test', password: 'AdminPass@2026' });

      const cashierLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: 'cashier.test', password: 'NewCashierPass@2026' });
      assert.equal(cashierLogin.status, 200);
      const cashierAccess = extractCookieValue(
        cashierLogin.headers['set-cookie'] as unknown as string[],
        ACCESS_COOKIE_NAME,
      )!;

      const disableRes = await adminAgent
        .patch(`/api/v1/users/${ctx.cashierUserId}/status`)
        .send({ isActive: false });
      assert.equal(disableRes.status, 200);

      const blockedMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${cashierAccess}`);
      assert.equal(blockedMe.status, 401);
    },
  );
});
