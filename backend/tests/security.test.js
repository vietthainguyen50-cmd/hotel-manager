const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const bcrypt = require('bcryptjs');

const TEMP_DB_PATH = path.join(
  os.tmpdir(),
  `hotel-manager-security-test-${process.pid}-${Date.now()}.db`
);
const TEMP_UPLOADS_DIR = path.join(
  os.tmpdir(),
  `hotel-manager-uploads-test-${process.pid}-${Date.now()}`
);

process.env.DB_PATH = TEMP_DB_PATH;
process.env.UPLOADS_DIR = TEMP_UPLOADS_DIR;
process.env.TURSO_DATABASE_URL = '';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
process.env.PAYMENT_WEBHOOK_SECRET = 'sec-webhook-secret-999';
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.BREVO_API_KEY = '';
process.env.RESEND_API_KEY = '';
delete process.env.CLOUDINARY_URL;
delete process.env.CLOUDINARY_CLOUD_NAME;
delete process.env.CLOUDINARY_API_KEY;
delete process.env.CLOUDINARY_API_SECRET;

const app = require('../src/server');
const dbModule = require('../src/config/db');
const { getDb, closeDb } = dbModule;
const { createRateLimiter } = require('../src/middlewares/rateLimitMiddleware');

// Minimal valid 1x1 PNG buffer (real PNG magic bytes)
const VALID_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function isoOffset(days) {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

let server;
let baseUrl;
let adminToken;
let guestToken;
let guestId;
let room101Id;
let room102Id;

async function api(method, urlPath, { token, body, headers: extraHeaders } = {}) {
  const headers = { ...(extraHeaders || {}) };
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

async function uploadImage(urlPath, { token, filename, mimeType, buffer }) {
  const form = new FormData();
  form.append('image', new Blob([buffer], { type: mimeType }), filename);

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, data };
}

describe('Aurora Hotel security hardening tests', () => {
  before(async () => {
    const db = await getDb();
    const hash = await bcrypt.hash('Password123', 6);
    await db.run(
      `INSERT INTO users (full_name, email, password_hash, phone, role, is_active, email_verified)
       VALUES (?, ?, ?, ?, 'admin', 1, 1),
              (?, ?, ?, ?, 'guest', 1, 1)`,
      [
        'Admin Sec',
        'admin@sec.local',
        hash,
        '0901111111',
        'Guest Sec',
        'guest@sec.local',
        hash,
        '0902222222',
      ]
    );
    const guestRow = await db.get('SELECT id FROM users WHERE email = ?', ['guest@sec.local']);
    guestId = guestRow.id;

    const stdType = await db.run(
      `INSERT INTO room_types (name, description, base_price, capacity, amenities)
       VALUES ('Standard Sec', 'Room', 1000000, 2, '["Wi-Fi"]')`
    );
    const r101 = await db.run(
      `INSERT INTO rooms (room_number, room_type_id, floor, status) VALUES ('101', ?, 1, 'available')`,
      [stdType.lastID]
    );
    const r102 = await db.run(
      `INSERT INTO rooms (room_number, room_type_id, floor, status) VALUES ('102', ?, 1, 'available')`,
      [stdType.lastID]
    );
    room101Id = r101.lastID;
    room102Id = r102.lastID;

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const login = async (email, password = 'Password123') => {
      const res = await api('POST', '/api/auth/login', {
        body: { email, password },
      });
      assert.equal(res.status, 200);
      return res.data.token;
    };

    adminToken = await login('admin@sec.local');
    guestToken = await login('guest@sec.local');
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeDb();
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      fs.rmSync(`${TEMP_DB_PATH}${suffix}`, { force: true });
    }
    fs.rmSync(TEMP_UPLOADS_DIR, { recursive: true, force: true });
  });

  it('1. revokes old JWTs on change-password, reset-password, and logout', async () => {
    // Register a fresh user for token revocation flow
    const reg = await api('POST', '/api/auth/register', {
      body: {
        full_name: 'Token User',
        email: 'token@sec.local',
        password: 'Password123',
      },
    });
    assert.equal(reg.status, 201);
    const initialToken = reg.data.token;

    // Initial token works
    assert.equal((await api('GET', '/api/auth/me', { token: initialToken })).status, 200);

    // Change password rotates token and revokes old token
    const changeRes = await api('PUT', '/api/auth/change-password', {
      token: initialToken,
      body: {
        currentPassword: 'Password123',
        newPassword: 'NewPassword456',
      },
    });
    assert.equal(changeRes.status, 200);
    assert.ok(changeRes.data.token);

    assert.equal((await api('GET', '/api/auth/me', { token: initialToken })).status, 401);
    const rotatedToken = changeRes.data.token;
    assert.equal((await api('GET', '/api/auth/me', { token: rotatedToken })).status, 200);

    // Reset password revokes existing token
    const forgotRes = await api('POST', '/api/auth/forgot-password', {
      body: { email: 'token@sec.local' },
    });
    assert.equal(forgotRes.status, 200);
    assert.ok(forgotRes.data.dev_reset_token);

    const resetRes = await api('POST', '/api/auth/reset-password', {
      body: {
        token: forgotRes.data.dev_reset_token,
        newPassword: 'ResetPassword789',
      },
    });
    assert.equal(resetRes.status, 200);
    assert.equal((await api('GET', '/api/auth/me', { token: rotatedToken })).status, 401);

    // Login again and logout -> revokes token server-side
    const loginAgain = await api('POST', '/api/auth/login', {
      body: { email: 'token@sec.local', password: 'ResetPassword789' },
    });
    assert.equal(loginAgain.status, 200);
    const logoutToken = loginAgain.data.token;

    assert.equal((await api('POST', '/api/auth/logout', { token: logoutToken })).status, 200);
    assert.equal((await api('GET', '/api/auth/me', { token: logoutToken })).status, 401);
  });

  it('2. enforces password length 8..128 on register, change-password, reset-password, and admin createUser', async () => {
    // Register too short (7) and too long (129)
    assert.equal(
      (
        await api('POST', '/api/auth/register', {
          body: { full_name: 'Short', email: 'short@sec.local', password: '1234567' },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await api('POST', '/api/auth/register', {
          body: { full_name: 'Long', email: 'long@sec.local', password: 'a'.repeat(129) },
        })
      ).status,
      400
    );

    // Change password too short / too long
    assert.equal(
      (
        await api('PUT', '/api/auth/change-password', {
          token: guestToken,
          body: { currentPassword: 'Password123', newPassword: '1234567' },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await api('PUT', '/api/auth/change-password', {
          token: guestToken,
          body: { currentPassword: 'Password123', newPassword: 'a'.repeat(129) },
        })
      ).status,
      400
    );

    // Reset password too short / too long
    assert.equal(
      (
        await api('POST', '/api/auth/reset-password', {
          body: { token: 'dummy-token', newPassword: '1234567' },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await api('POST', '/api/auth/reset-password', {
          body: { token: 'dummy-token', newPassword: 'a'.repeat(129) },
        })
      ).status,
      400
    );

    // Admin create user too short / too long
    assert.equal(
      (
        await api('POST', '/api/admin/users', {
          token: adminToken,
          body: {
            full_name: 'Staff Short',
            email: 'staffshort@sec.local',
            password: '1234567',
            role: 'staff',
          },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await api('POST', '/api/admin/users', {
          token: adminToken,
          body: {
            full_name: 'Staff Long',
            email: 'stafflong@sec.local',
            password: 'a'.repeat(129),
            role: 'staff',
          },
        })
      ).status,
      400
    );
  });

  it('3. rejects spoofed image uploads via magic bytes and cleans up replaced/removed local avatars', async () => {
    const fakePayload = Buffer.from('<script>alert(1)</script>not-a-real-image', 'utf8');

    const badAvatar = await uploadImage('/api/upload/avatar', {
      token: guestToken,
      filename: 'evil.jpg',
      mimeType: 'image/jpeg',
      buffer: fakePayload,
    });
    assert.equal(badAvatar.status, 400);

    const badRoomImg = await uploadImage('/api/upload/room-type-image', {
      token: adminToken,
      filename: 'evil.png',
      mimeType: 'image/png',
      buffer: fakePayload,
    });
    assert.equal(badRoomImg.status, 400);

    // Upload valid 1x1 PNG avatar #1
    const okAvatar1 = await uploadImage('/api/upload/avatar', {
      token: guestToken,
      filename: 'avatar1.png',
      mimeType: 'image/png',
      buffer: VALID_PNG_BUFFER,
    });
    assert.equal(okAvatar1.status, 201);
    const url1 = okAvatar1.data.image_url;
    assert.match(url1, new RegExp(`^/uploads/avatars/avatar-${guestId}-\\d+\\.png$`));
    const file1Path = path.join(TEMP_UPLOADS_DIR, 'avatars', path.basename(url1));
    assert.equal(fs.existsSync(file1Path), true);

    assert.equal(
      (await api('PUT', '/api/auth/profile', { token: guestToken, body: { avatar_url: url1 } }))
        .status,
      200
    );

    // Wait briefly so Date.now() produces a distinct filename for avatar #2
    await new Promise((r) => setTimeout(r, 15));

    const okAvatar2 = await uploadImage('/api/upload/avatar', {
      token: guestToken,
      filename: 'avatar2.png',
      mimeType: 'image/png',
      buffer: VALID_PNG_BUFFER,
    });
    assert.equal(okAvatar2.status, 201);
    const url2 = okAvatar2.data.image_url;
    const file2Path = path.join(TEMP_UPLOADS_DIR, 'avatars', path.basename(url2));
    assert.equal(fs.existsSync(file2Path), true);

    // Replacing avatar deletes avatar #1 asynchronously
    assert.equal(
      (await api('PUT', '/api/auth/profile', { token: guestToken, body: { avatar_url: url2 } }))
        .status,
      200
    );
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(fs.existsSync(file1Path), false);

    // Removing avatar deletes avatar #2 asynchronously
    assert.equal(
      (await api('PUT', '/api/auth/profile', { token: guestToken, body: { avatar_url: null } }))
        .status,
      200
    );
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(fs.existsSync(file2Path), false);
  });

  it('4. enforces max 3 concurrent pending bookings per user and frees slot on cancel', async () => {
    const createdIds = [];
    for (let i = 0; i < 3; i += 1) {
      const res = await api('POST', '/api/bookings', {
        token: guestToken,
        body: {
          room_id: room101Id,
          check_in: isoOffset(10 + i * 5),
          check_out: isoOffset(12 + i * 5),
          guests_count: 1,
          payment_method: 'cash',
        },
      });
      assert.equal(res.status, 201, `Booking ${i + 1} should succeed`);
      createdIds.push(res.data.booking.id);
    }

    // 4th pending booking should be rejected
    const fourth = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room102Id,
        check_in: isoOffset(30),
        check_out: isoOffset(32),
        guests_count: 1,
        payment_method: 'cash',
      },
    });
    assert.equal(fourth.status, 400);

    // Cancel 1 -> 4th booking succeeds
    assert.equal(
      (await api('PATCH', `/api/bookings/${createdIds[0]}/cancel`, { token: guestToken })).status,
      200
    );

    const retry = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room102Id,
        check_in: isoOffset(30),
        check_out: isoOffset(32),
        guests_count: 1,
        payment_method: 'cash',
      },
    });
    assert.equal(retry.status, 201);
  });

  it('5. requires external transaction reference on payment webhook', async () => {
    const missingRef = await api('POST', '/api/webhooks/payment', {
      headers: { 'x-webhook-secret': 'sec-webhook-secret-999' },
      body: {
        content: 'DATPHONG1',
        transferAmount: 1000000,
      },
    });
    assert.equal(missingRef.status, 400);
  });

  it('6. rejects unsafe image_url and gallery_images on room type create/update', async () => {
    for (const badUrl of [
      'javascript:alert(1)',
      'http://evil.com/a.jpg',
      '/uploads/room-types/../avatars/avatar-1-123.jpg',
      'data:image/svg+xml;base64,PHN2Zz4=',
    ]) {
      const badCreate = await api('POST', '/api/admin/room-types', {
        token: adminToken,
        body: {
          name: `Bad URL ${Math.random()}`,
          base_price: 900000,
          capacity: 2,
          image_url: badUrl,
        },
      });
      assert.equal(badCreate.status, 400, `Expected 400 for image_url=${badUrl}`);
    }

    const okCreate = await api('POST', '/api/admin/room-types', {
      token: adminToken,
      body: {
        name: 'Safe URL Type',
        base_price: 900000,
        capacity: 2,
        image_url: '/uploads/room-types/room-101.jpg',
        gallery_images: ['https://res.cloudinary.com/demo/image/upload/v1/room.jpg'],
      },
    });
    assert.equal(okCreate.status, 201);

    const badUpdate = await api('PUT', `/api/admin/room-types/${okCreate.data.room_type.id}`, {
      token: adminToken,
      body: {
        name: 'Safe URL Type',
        base_price: 900000,
        capacity: 2,
        image_url: '/uploads/room-types/room-101.jpg',
        gallery_images: ['http://insecure.example.com/x.jpg'],
      },
    });
    assert.equal(badUpdate.status, 400);
  });

  it('7. hides infrastructure metadata on /api/health in production mode', async () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const res = await api('GET', '/api/health');
      assert.equal(res.status, 200);
      assert.equal(res.data.status, 'ok');
      assert.equal(res.data.database, undefined);
      assert.equal(res.data.uploads, undefined);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('8. rate limiter returns 429 with Retry-After header when threshold is exceeded', () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const limiter = createRateLimiter({
        windowMs: 60 * 1000,
        maxRequests: 2,
        message: 'Too many requests',
      });

      const makeMock = () => {
        const headers = {};
        let statusCode = null;
        let payload = null;
        return {
          req: { ip: '203.0.113.10', socket: { remoteAddress: '203.0.113.10' } },
          res: {
            set(k, v) {
              headers[k] = v;
            },
            status(code) {
              statusCode = code;
              return this;
            },
            json(body) {
              payload = body;
              return this;
            },
          },
          getStatus: () => statusCode,
          getPayload: () => payload,
          getHeaders: () => headers,
        };
      };

      let nextCalls = 0;
      const m1 = makeMock();
      limiter(m1.req, m1.res, () => {
        nextCalls += 1;
      });
      const m2 = makeMock();
      limiter(m2.req, m2.res, () => {
        nextCalls += 1;
      });
      const m3 = makeMock();
      limiter(m3.req, m3.res, () => {
        nextCalls += 1;
      });

      assert.equal(nextCalls, 2);
      assert.equal(m3.getStatus(), 429);
      assert.ok(Number(m3.getHeaders()['Retry-After']) >= 1);
      assert.equal(m3.getPayload().message, 'Too many requests');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
