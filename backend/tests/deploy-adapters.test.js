const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const bcrypt = require('bcryptjs');

const TEMP_LIBSQL_PATH = path.join(
  os.tmpdir(),
  `hotel-manager-libsql-test-${process.pid}-${Date.now()}.db`
);
process.env.NODE_ENV = 'test';
process.env.TURSO_DATABASE_URL = pathToFileURL(TEMP_LIBSQL_PATH).href;
process.env.TURSO_AUTH_TOKEN = '';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
process.env.CLIENT_URL = 'http://localhost:5173';
delete process.env.CLOUDINARY_URL;
delete process.env.CLOUDINARY_CLOUD_NAME;
delete process.env.CLOUDINARY_API_KEY;
delete process.env.CLOUDINARY_API_SECRET;

const app = require('../src/server');
const dbModule = require('../src/config/db');
const { getDb, closeDb, isTursoEnabled, withTransaction } = dbModule;
const { isCloudinaryConfigured } = require('../src/utils/cloudinaryUpload');
const { getSmtpStatus } = require('../src/utils/emailService');

let server;
let baseUrl;
let userToken;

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
  return { status: res.status, data };
}

describe('Deploy adapters (libSQL/Turso, Cloudinary config, avatar URL validation)', () => {
  before(async () => {
    assert.equal(isTursoEnabled(), true);
    const db = await getDb();
    const hash = await bcrypt.hash('password123', 6);
    const insertRes = await db.run(
      `INSERT INTO users (full_name, email, password_hash, role, is_active, email_verified)
       VALUES (?, ?, ?, 'guest', 1, 1)`,
      ['Adapter User', 'adapter@test.local', hash]
    );
    assert.equal(typeof insertRes.lastID, 'number');
    assert.ok(insertRes.lastID > 0);
    assert.equal(insertRes.changes, 1);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const loginRes = await api('POST', '/api/auth/login', {
      body: { email: 'adapter@test.local', password: 'password123' },
    });
    assert.equal(loginRes.status, 200);
    userToken = loginRes.data.token;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await closeDb();
    for (const suffix of ['', '-journal', '-wal', '-shm']) {
      const target = `${TEMP_LIBSQL_PATH}${suffix}`;
      if (fs.existsSync(target)) {
        try {
          fs.rmSync(target, { force: true, maxRetries: 5, retryDelay: 50 });
        } catch (err) {
          if (!['EBUSY', 'EPERM', 'ENOENT'].includes(err.code)) {
            throw err;
          }
        }
      }
    }
  });

  it('1. runs get/all/run and withTransaction commit & rollback cleanly via libSQL adapter', async () => {
    const db = await getDb();

    const committed = await withTransaction(async (tx) => {
      const rt = await tx.run(
        `INSERT INTO room_types (name, description, base_price, capacity, amenities)
         VALUES (?, ?, ?, ?, ?)`,
        ['LibSQL Deluxe', 'Test room type', 1200000, 2, '["Wi-Fi"]']
      );
      assert.equal(typeof rt.lastID, 'number');
      assert.equal(rt.changes, 1);
      return rt.lastID;
    });

    const found = await db.get('SELECT id, name, base_price FROM room_types WHERE id = ?', [
      committed,
    ]);
    assert.equal(found.name, 'LibSQL Deluxe');
    assert.equal(found.base_price, 1200000);

    await assert.rejects(
      () =>
        withTransaction(async (tx) => {
          await tx.run(
            `INSERT INTO room_types (name, description, base_price, capacity, amenities)
             VALUES (?, ?, ?, ?, ?)`,
            ['Should Rollback', 'Temp', 900000, 2, '[]']
          );
          throw new Error('force rollback');
        }),
      /force rollback/
    );

    const rows = await db.all('SELECT name FROM room_types WHERE name = ?', ['Should Rollback']);
    assert.equal(rows.length, 0);
  });

  it('2. reports storage mode on /api/health without exposing secrets', async () => {
    const res = await api('GET', '/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.database, 'turso');
    assert.equal(res.data.uploads, 'local');
  });

  it('3. validates PUT /api/auth/profile avatar_url for Cloudinary, Google, local, and rejects unsafe URLs', async () => {
    const cloudinaryUrl =
      'https://res.cloudinary.com/demo-cloud/image/upload/v1234/hotel-manager/avatars/a.jpg';
    const okCloud = await api('PUT', '/api/auth/profile', {
      token: userToken,
      body: { avatar_url: cloudinaryUrl },
    });
    assert.equal(okCloud.status, 200);
    assert.equal(okCloud.data.user.avatar_url, cloudinaryUrl);

    const googleUrl = 'https://lh3.googleusercontent.com/a/example-photo';
    const okGoogle = await api('PUT', '/api/auth/profile', {
      token: userToken,
      body: { avatar_url: googleUrl },
    });
    assert.equal(okGoogle.status, 200);
    assert.equal(okGoogle.data.user.avatar_url, googleUrl);

    const okLocal = await api('PUT', '/api/auth/profile', {
      token: userToken,
      body: { avatar_url: '/uploads/avatars/avatar-1-123.jpg' },
    });
    assert.equal(okLocal.status, 200);

    for (const badUrl of [
      'http://evil.com/a.jpg',
      'https://evil.com/res.cloudinary.com/a.jpg',
      'javascript:alert(1)',
      'http://res.cloudinary.com/demo/a.jpg',
    ]) {
      const badRes = await api('PUT', '/api/auth/profile', {
        token: userToken,
        body: { avatar_url: badUrl },
      });
      assert.equal(badRes.status, 400, `Expected 400 for ${badUrl}`);
    }
  });

  it('4. detects Cloudinary configuration from 3 env vars or CLOUDINARY_URL', () => {
    const prevUrl = process.env.CLOUDINARY_URL;
    const prevName = process.env.CLOUDINARY_CLOUD_NAME;
    const prevKey = process.env.CLOUDINARY_API_KEY;
    const prevSecret = process.env.CLOUDINARY_API_SECRET;

    try {
      delete process.env.CLOUDINARY_URL;
      delete process.env.CLOUDINARY_CLOUD_NAME;
      delete process.env.CLOUDINARY_API_KEY;
      delete process.env.CLOUDINARY_API_SECRET;
      assert.equal(isCloudinaryConfigured(), false);

      process.env.CLOUDINARY_CLOUD_NAME = 'demo';
      process.env.CLOUDINARY_API_KEY = '12345';
      assert.equal(isCloudinaryConfigured(), false);

      process.env.CLOUDINARY_API_SECRET = 'secret';
      assert.equal(isCloudinaryConfigured(), true);

      delete process.env.CLOUDINARY_CLOUD_NAME;
      delete process.env.CLOUDINARY_API_KEY;
      delete process.env.CLOUDINARY_API_SECRET;
      process.env.CLOUDINARY_URL = 'cloudinary://12345:secret@demo';
      assert.equal(isCloudinaryConfigured(), true);

      process.env.CLOUDINARY_URL = 'not-a-valid-url';
      assert.equal(isCloudinaryConfigured(), false);
    } finally {
      if (prevUrl === undefined) delete process.env.CLOUDINARY_URL;
      else process.env.CLOUDINARY_URL = prevUrl;
      if (prevName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
      else process.env.CLOUDINARY_CLOUD_NAME = prevName;
      if (prevKey === undefined) delete process.env.CLOUDINARY_API_KEY;
      else process.env.CLOUDINARY_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
      else process.env.CLOUDINARY_API_SECRET = prevSecret;
    }
  });

  it('5. prioritizes email provider status: brevo > gas > resend > smtp without leaking keys', () => {
    const keys = [
      'BREVO_API_KEY',
      'BREVO_SENDER_EMAIL',
      'BREVO_SENDER_NAME',
      'GAS_EMAIL_WEBHOOK_URL',
      'GAS_EMAIL_SECRET',
      'GAS_SENDER_NAME',
      'GAS_SENDER_EMAIL',
      'RESEND_API_KEY',
      'RESEND_FROM',
      'SMTP_HOST',
      'SMTP_USER',
      'SMTP_PASS',
    ];
    const backup = Object.fromEntries(keys.map((k) => [k, process.env[k]]));

    try {
      for (const k of keys) delete process.env[k];
      assert.equal(getSmtpStatus().mode, 'console_preview');
      assert.equal(getSmtpStatus().configured, false);

      process.env.SMTP_HOST = 'smtp.gmail.com';
      process.env.SMTP_USER = 'demo@gmail.com';
      process.env.SMTP_PASS = 'secret-pass';
      assert.equal(getSmtpStatus().mode, 'smtp');

      process.env.RESEND_API_KEY = 're_test_secret';
      const resendStatus = getSmtpStatus();
      assert.equal(resendStatus.mode, 'resend');
      assert.equal(resendStatus.host, 'api.resend.com');
      assert.equal(resendStatus.port, 443);
      assert.ok(!JSON.stringify(resendStatus).includes('re_test_secret'));

      // Invalid non-https GAS URL should be ignored
      process.env.GAS_EMAIL_WEBHOOK_URL = 'http://script.google.com/macros/s/fake-id/exec';
      assert.equal(getSmtpStatus().mode, 'resend');

      process.env.GAS_EMAIL_WEBHOOK_URL = 'https://script.google.com/macros/s/fake-id/exec';
      process.env.GAS_EMAIL_SECRET = 'gas_secret_value';
      const gasStatus = getSmtpStatus();
      assert.equal(gasStatus.mode, 'gas');
      assert.equal(gasStatus.host, 'script.google.com');
      assert.equal(gasStatus.port, 443);
      assert.ok(!JSON.stringify(gasStatus).includes('fake-id'));
      assert.ok(!JSON.stringify(gasStatus).includes('gas_secret_value'));

      process.env.BREVO_API_KEY = 'xkeysib_test_secret';
      process.env.BREVO_SENDER_EMAIL = 'sender@gmail.com';
      const brevoStatus = getSmtpStatus();
      assert.equal(brevoStatus.mode, 'brevo');
      assert.equal(brevoStatus.host, 'api.brevo.com');
      assert.equal(brevoStatus.port, 443);
      assert.ok(!JSON.stringify(brevoStatus).includes('xkeysib_test_secret'));
    } finally {
      for (const k of keys) {
        if (backup[k] === undefined) delete process.env[k];
        else process.env[k] = backup[k];
      }
    }
  });
});
