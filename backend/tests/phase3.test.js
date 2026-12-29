const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const bcrypt = require('bcryptjs');

const TEMP_DB_PATH = path.join(
  os.tmpdir(),
  `hotel-manager-phase3-test-${process.pid}-${Date.now()}.db`
);
process.env.DB_PATH = TEMP_DB_PATH;
process.env.TURSO_DATABASE_URL = '';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.BREVO_API_KEY = '';
process.env.RESEND_API_KEY = '';
process.env.CLIENT_URL = 'http://localhost:5173';

const app = require('../src/server');
const dbModule = require('../src/config/db');
const { getDb } = dbModule;
const { escapeHtml, getSmtpStatus } = require('../src/utils/emailService');
const googleAuth = require('../src/utils/googleAuth');

let server;
let baseUrl;
let adminToken;
let staffToken;
let guestToken;
let room101Id;

async function api(method, urlPath, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, headers: res.headers, data };
}

describe('Aurora Hotel Phase 3 Email & Verification integration tests', () => {
  before(async () => {
    const db = await getDb();
    const hash = await bcrypt.hash('123456', 6);
    await db.run(
      `INSERT INTO users (full_name, email, password_hash, phone, role, is_active, email_verified)
       VALUES (?, ?, ?, ?, 'admin', 1, 1),
              (?, ?, ?, ?, 'staff', 1, 1)`,
      ['Admin P3', 'admin3@test.local', hash, '0901000011', 'Staff P3', 'staff3@test.local', hash, '0902000022']
    );

    const rt = await db.run(
      `INSERT INTO room_types (name, description, base_price, capacity, amenities)
       VALUES ('Standard', 'Standard room', 1000000, 2, '["Wi-Fi"]')`
    );
    const r = await db.run(
      `INSERT INTO rooms (room_number, room_type_id, floor, status)
       VALUES ('101', ?, 1, 'available')`,
      [rt.lastID]
    );
    room101Id = r.lastID;

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const login = async (email) => {
      const res = await api('POST', '/api/auth/login', {
        body: { email, password: '123456' },
      });
      assert.equal(res.status, 200);
      return res.data.token;
    };
    adminToken = await login('admin3@test.local');
    staffToken = await login('staff3@test.local');
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await dbModule.closeDb();
    for (const suffix of ['', '-journal', '-wal']) {
      const target = `${TEMP_DB_PATH}${suffix}`;
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
  });

  it('1. registers unverified user (soft mode allows login/booking), resends, verifies, and blocks token reuse', async () => {
    const regRes = await api('POST', '/api/auth/register', {
      body: {
        full_name: 'Khach <script>alert(1)</script>',
        email: 'verifyuser@test.local',
        password: 'password123',
        phone: '0912345678',
      },
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.data.user.email_verified, false);
    assert.ok(regRes.data.dev_verify_token);
    assert.ok(regRes.data.dev_verify_url.includes('/verify-email?token='));
    guestToken = regRes.data.token;

    // Soft mode: unverified user can still access /me and book rooms
    const meBefore = await api('GET', '/api/auth/me', { token: guestToken });
    assert.equal(meBefore.status, 200);
    assert.equal(meBefore.data.user.email_verified, false);

    const tomorrow = new Date(Date.now() + 86400000 * 5).toISOString().slice(0, 10);
    const later = new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10);
    const bookingRes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: tomorrow,
        check_out: later,
        guests_count: 1,
        payment_method: 'cash',
      },
    });
    assert.equal(bookingRes.status, 201);

    // Resend invalidates previous token and issues a fresh one
    const oldToken = regRes.data.dev_verify_token;
    const resendRes = await api('POST', '/api/auth/send-verification', { token: guestToken });
    assert.equal(resendRes.status, 200);
    assert.ok(resendRes.data.dev_verify_token);
    assert.notEqual(resendRes.data.dev_verify_token, oldToken);

    // Old invalidated token fails
    const oldVerify = await api('POST', '/api/auth/verify-email', {
      body: { token: oldToken },
    });
    assert.equal(oldVerify.status, 400);

    // Latest token verifies email
    const newToken = resendRes.data.dev_verify_token;
    const verifyRes = await api('POST', '/api/auth/verify-email', {
      body: { token: newToken },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.user.email_verified, true);

    // Reusing verified token fails
    const reuseRes = await api('POST', '/api/auth/verify-email', {
      body: { token: newToken },
    });
    assert.equal(reuseRes.status, 400);

    // Resending on already-verified user reports already_verified
    const alreadyRes = await api('POST', '/api/auth/send-verification', { token: guestToken });
    assert.equal(alreadyRes.status, 200);
    assert.equal(alreadyRes.data.already_verified, true);
  });

  it('2. escapes HTML safely and reports SMTP status without leaking secrets', () => {
    const escaped = escapeHtml('<img src=x onerror="alert(1)">');
    assert.equal(escaped, '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');

    const status = getSmtpStatus();
    assert.equal(status.configured, false);
    assert.equal(status.mode, 'console_preview');
    assert.equal(status.pass, undefined);
  });

  it('3. enforces admin-only RBAC on email status/test endpoints and returns clear error when SMTP unconfigured', async () => {
    assert.equal((await api('GET', '/api/admin/email/status', { token: guestToken })).status, 403);
    assert.equal((await api('GET', '/api/admin/email/status', { token: staffToken })).status, 403);
    assert.equal(
      (await api('POST', '/api/admin/email/test', { token: staffToken, body: { to: 'x@test.local' } })).status,
      403
    );

    const statusRes = await api('GET', '/api/admin/email/status', { token: adminToken });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.configured, false);

    const badEmailRes = await api('POST', '/api/admin/email/test', {
      token: adminToken,
      body: { to: 'not-an-email' },
    });
    assert.equal(badEmailRes.status, 400);

    const testRes = await api('POST', '/api/admin/email/test', {
      token: adminToken,
      body: { to: 'admin3@test.local' },
    });
    assert.equal(testRes.status, 400);
    assert.equal(testRes.data.delivered, false);
    assert.ok(testRes.data.message.includes('SMTP'));
  });

  it('4. reports Google auth config and handles unconfigured, missing credential, and invalid token', async () => {
    const prevClientId = process.env.GOOGLE_CLIENT_ID;
    try {
      delete process.env.GOOGLE_CLIENT_ID;
      const cfgOff = await api('GET', '/api/auth/google-config');
      assert.equal(cfgOff.status, 200);
      assert.deepEqual(cfgOff.data, { enabled: false, client_id: null });

      const unconfigured = await api('POST', '/api/auth/google', {
        body: { credential: 'dummy-token' },
      });
      assert.equal(unconfigured.status, 503);

      process.env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
      const cfgOn = await api('GET', '/api/auth/google-config');
      assert.equal(cfgOn.status, 200);
      assert.deepEqual(cfgOn.data, {
        enabled: true,
        client_id: 'test-google-client-id.apps.googleusercontent.com',
      });

      const missingCred = await api('POST', '/api/auth/google', { body: {} });
      assert.equal(missingCred.status, 400);

      const blankCred = await api('POST', '/api/auth/google', { body: { credential: '   ' } });
      assert.equal(blankCred.status, 400);

      const invalidToken = await api('POST', '/api/auth/google', {
        body: { credential: 'not-a-valid-google-id-token' },
      });
      assert.equal(invalidToken.status, 401);
    } finally {
      if (prevClientId === undefined) {
        delete process.env.GOOGLE_CLIENT_ID;
      } else {
        process.env.GOOGLE_CLIENT_ID = prevClientId;
      }
    }
  });

  it('5. logs in new Google users, avoids duplicates, auto-links existing email users, and blocks locked accounts', async () => {
    const prevClientId = process.env.GOOGLE_CLIENT_ID;
    const origVerify = googleAuth.verifyGoogleIdToken;
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';

    try {
      const db = await getDb();

      // (a) Brand-new Google user created as guest with email_verified: true & google_linked: true
      googleAuth.verifyGoogleIdToken = async () => ({
        googleId: 'google-sub-new-1001',
        email: 'newgoogle@test.local',
        fullName: 'Google Guest',
        avatarUrl: 'https://lh3.googleusercontent.com/a/example-avatar',
      });

      const firstLogin = await api('POST', '/api/auth/google', {
        body: { credential: 'valid-stub-token-1' },
      });
      assert.equal(firstLogin.status, 200);
      assert.ok(firstLogin.data.token);
      assert.equal(firstLogin.data.user.role, 'guest');
      assert.equal(firstLogin.data.user.email, 'newgoogle@test.local');
      assert.equal(firstLogin.data.user.full_name, 'Google Guest');
      assert.equal(firstLogin.data.user.email_verified, true);
      assert.equal(firstLogin.data.user.google_linked, true);
      assert.equal(firstLogin.data.user.google_id, undefined);
      assert.equal(
        firstLogin.data.user.avatar_url,
        'https://lh3.googleusercontent.com/a/example-avatar'
      );

      const meRes = await api('GET', '/api/auth/me', { token: firstLogin.data.token });
      assert.equal(meRes.status, 200);
      assert.equal(meRes.data.user.id, firstLogin.data.user.id);
      assert.equal(meRes.data.user.google_linked, true);
      assert.equal(meRes.data.user.google_id, undefined);

      // (b) Second Google login reuses the same user ID (no duplicate)
      const secondLogin = await api('POST', '/api/auth/google', {
        body: { credential: 'valid-stub-token-2' },
      });
      assert.equal(secondLogin.status, 200);
      assert.equal(secondLogin.data.user.id, firstLogin.data.user.id);
      const countRow = await db.get(
        'SELECT COUNT(*) AS cnt FROM users WHERE LOWER(email) = ?',
        ['newgoogle@test.local']
      );
      assert.equal(countRow.cnt, 1);

      // (c) Existing email user auto-links google_id and becomes email_verified: true
      const hash = await bcrypt.hash('password123', 6);
      const existingRes = await db.run(
        `INSERT INTO users (full_name, email, password_hash, role, is_active, email_verified)
         VALUES ('Existing Local', 'autolink@test.local', ?, 'guest', 1, 0)`,
        [hash]
      );
      googleAuth.verifyGoogleIdToken = async () => ({
        googleId: 'google-sub-link-2002',
        email: 'autolink@test.local',
        fullName: 'Existing Google Name',
        avatarUrl: 'https://lh3.googleusercontent.com/a/linked-avatar',
      });

      const linkedLogin = await api('POST', '/api/auth/google', {
        body: { credential: 'valid-stub-token-3' },
      });
      assert.equal(linkedLogin.status, 200);
      assert.equal(linkedLogin.data.user.id, existingRes.lastID);
      assert.equal(linkedLogin.data.user.email_verified, true);
      assert.equal(linkedLogin.data.user.google_linked, true);
      assert.equal(linkedLogin.data.user.google_id, undefined);
      assert.equal(
        linkedLogin.data.user.avatar_url,
        'https://lh3.googleusercontent.com/a/linked-avatar'
      );

      // (d) Locked user gets 403
      await db.run('UPDATE users SET is_active = 0 WHERE id = ?', [existingRes.lastID]);
      const lockedLogin = await api('POST', '/api/auth/google', {
        body: { credential: 'valid-stub-token-4' },
      });
      assert.equal(lockedLogin.status, 403);
    } finally {
      googleAuth.verifyGoogleIdToken = origVerify;
      if (prevClientId === undefined) {
        delete process.env.GOOGLE_CLIENT_ID;
      } else {
        process.env.GOOGLE_CLIENT_ID = prevClientId;
      }
    }
  });
});
