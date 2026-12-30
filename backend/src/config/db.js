const path = require('path');
const fs = require('fs');

function resolveDbPath() {
  return process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.resolve(__dirname, '../../database/hotel.db');
}

function resolveTursoUrl() {
  const url = String(process.env.TURSO_DATABASE_URL || '').trim();
  if (!url) {
    return '';
  }

  const isRemote = /^(libsql|https):\/\//i.test(url);
  if (
    process.env.NODE_ENV === 'test' &&
    isRemote &&
    process.env.ALLOW_REMOTE_TURSO_IN_TEST !== 'true'
  ) {
    return '';
  }

  return url;
}

function isTursoEnabled() {
  return Boolean(rawLibsqlClient || resolveTursoUrl());
}

const DB_PATH = resolveDbPath();
const SCHEMA_PATH = path.resolve(__dirname, '../../database/schema.sql');

let dbInstance = null;
let rawLibsqlClient = null;
let txQueue = Promise.resolve();

function normalizeArgs(rest) {
  if (rest.length === 0) {
    return [];
  }
  const args = rest.length === 1 && Array.isArray(rest[0]) ? rest[0] : rest;
  return args.map((value) => (value === undefined ? null : value));
}

function toPlainRow(columns, row) {
  const obj = {};
  for (let i = 0; i < columns.length; i += 1) {
    const val = row[i];
    obj[columns[i]] = typeof val === 'bigint' ? Number(val) : val;
  }
  return obj;
}

function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        current += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (!inSingle && !inDouble) {
      if (ch === '-' && next === '-') {
        inLineComment = true;
        i += 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 1;
        continue;
      }
    }

    if (ch === "'" && !inDouble) {
      current += ch;
      if (inSingle && next === "'") {
        current += next;
        i += 1;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }

    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }

    if (ch === ';' && !inSingle && !inDouble) {
      const trimmed = current.trim();
      if (trimmed) {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail) {
    statements.push(tail);
  }
  return statements;
}

function wrapLibsqlExecutor(executor) {
  return {
    async get(sql, ...rest) {
      const rs = await executor.execute({
        sql,
        args: normalizeArgs(rest),
      });
      if (!rs.rows || rs.rows.length === 0) {
        return undefined;
      }
      return toPlainRow(rs.columns, rs.rows[0]);
    },
    async all(sql, ...rest) {
      const rs = await executor.execute({
        sql,
        args: normalizeArgs(rest),
      });
      if (!rs.rows || rs.rows.length === 0) {
        return [];
      }
      return rs.rows.map((row) => toPlainRow(rs.columns, row));
    },
    async run(sql, ...rest) {
      const rs = await executor.execute({
        sql,
        args: normalizeArgs(rest),
      });
      return {
        lastID: rs.lastInsertRowid != null ? Number(rs.lastInsertRowid) : undefined,
        changes: Number(rs.rowsAffected || 0),
      };
    },
    async exec(sql) {
      const script = String(sql || '').trim();
      if (!script) {
        return;
      }
      if (typeof executor.executeMultiple === 'function') {
        await executor.executeMultiple(script);
        return;
      }
      const statements = splitSqlStatements(script);
      for (const stmt of statements) {
        await executor.execute(stmt);
      }
    },
  };
}

async function addColumnIfMissing(db, tableName, columnName, columnDef) {
  const tableExists = await db.get(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    [tableName]
  );
  if (!tableExists) {
    return;
  }
  const cols = await db.all(`PRAGMA table_info(${tableName});`);
  if (!cols.some((col) => col.name === columnName)) {
    await db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef};`);
  }
}

/**
 * Bo sung cac cot Phase 2 vao bang cu truoc khi chay schema.sql
 * de cac cau lenh CREATE INDEX tham chieu cot moi khong bi loi tren hotel.db cu.
 */
async function ensureLegacyColumnsBeforeSchema(db) {
  await addColumnIfMissing(
    db,
    'rooms',
    'housekeeping_status',
    "TEXT NOT NULL DEFAULT 'clean'"
  );
  await addColumnIfMissing(
    db,
    'room_types',
    'gallery_images',
    "TEXT NOT NULL DEFAULT '[]'"
  );
  await addColumnIfMissing(db, 'bookings', 'voucher_id', 'INTEGER');
  await addColumnIfMissing(db, 'bookings', 'voucher_code', 'TEXT');
  await addColumnIfMissing(
    db,
    'bookings',
    'discount_amount',
    'REAL NOT NULL DEFAULT 0'
  );
  await addColumnIfMissing(db, 'bookings', 'room_subtotal', 'REAL');
  await addColumnIfMissing(db, 'payment_transactions', 'external_ref', 'TEXT');
  await addColumnIfMissing(db, 'vouchers', 'max_uses_per_user', 'INTEGER');
  await addColumnIfMissing(db, 'users', 'email_verified', 'INTEGER NOT NULL DEFAULT 0');
  await addColumnIfMissing(db, 'users', 'google_id', 'TEXT');
  await addColumnIfMissing(db, 'users', 'token_version', 'INTEGER NOT NULL DEFAULT 0');
}

/**
 * Nang cap schema mot cach idempotent cho file SQLite cu (bao toan toan bo du lieu va ID).
 */
async function migrateSchemaIfNeeded(db) {
  await ensureLegacyColumnsBeforeSchema(db);

  // 1. Tu dong bo sung cot avatar_url neu file hotel.db cu chua co
  const userCols = await db.all('PRAGMA table_info(users);');
  if (!userCols.some((col) => col.name === 'avatar_url')) {
    await db.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT;');
  }

  // 2. Nang cap bang bookings (bo sung trang thai no_show + cot thong tin khach & nguon dat)
  const bookingsTable = await db.get(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'bookings'"
  );
  const bookingsSql = bookingsTable?.sql || '';
  const bookingsCols = await db.all('PRAGMA table_info(bookings);');
  const bookingColNames = new Set(bookingsCols.map((col) => col.name));

  if (
    !bookingsSql.includes("'no_show'") ||
    !bookingColNames.has('guest_id_number') ||
    !bookingColNames.has('guest_note') ||
    !bookingColNames.has('booking_source')
  ) {
    const guestIdExpr = bookingColNames.has('guest_id_number') ? 'guest_id_number' : 'NULL';
    const guestNoteExpr = bookingColNames.has('guest_note') ? 'guest_note' : 'NULL';
    const bookingSourceExpr = bookingColNames.has('booking_source')
      ? "COALESCE(booking_source, 'online')"
      : "'online'";
    const voucherIdExpr = bookingColNames.has('voucher_id') ? 'voucher_id' : 'NULL';
    const voucherCodeExpr = bookingColNames.has('voucher_code') ? 'voucher_code' : 'NULL';
    const discountAmountExpr = bookingColNames.has('discount_amount')
      ? 'COALESCE(discount_amount, 0)'
      : '0';
    const roomSubtotalExpr = bookingColNames.has('room_subtotal')
      ? 'room_subtotal'
      : 'NULL';

    await db.exec('PRAGMA foreign_keys = OFF;');
    try {
      await db.exec('BEGIN IMMEDIATE;');
      try {
        await db.exec(`
          CREATE TABLE bookings_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            room_id INTEGER NOT NULL,
            check_in DATE NOT NULL,
            check_out DATE NOT NULL,
            guests_count INTEGER NOT NULL CHECK(guests_count >= 1),
            total_price REAL NOT NULL CHECK(total_price >= 0),
            status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')),
            guest_id_number TEXT,
            guest_note TEXT,
            booking_source TEXT NOT NULL DEFAULT 'online' CHECK(booking_source IN ('online', 'walk_in')),
            voucher_id INTEGER REFERENCES vouchers(id) ON DELETE SET NULL,
            voucher_code TEXT,
            discount_amount REAL NOT NULL DEFAULT 0 CHECK(discount_amount >= 0),
            room_subtotal REAL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
            FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT ON UPDATE CASCADE
          );

          INSERT INTO bookings_new (
            id, user_id, room_id, check_in, check_out, guests_count, total_price,
            status, guest_id_number, guest_note, booking_source,
            voucher_id, voucher_code, discount_amount, room_subtotal, created_at
          )
          SELECT
            id, user_id, room_id, check_in, check_out, guests_count, total_price,
            status, ${guestIdExpr}, ${guestNoteExpr}, ${bookingSourceExpr},
            ${voucherIdExpr}, ${voucherCodeExpr}, ${discountAmountExpr}, ${roomSubtotalExpr}, created_at
          FROM bookings;

          DROP TABLE bookings;
          ALTER TABLE bookings_new RENAME TO bookings;

          CREATE INDEX IF NOT EXISTS idx_bookings_room_dates ON bookings(room_id, status, check_in, check_out);
          CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id);
          CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
          CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at DESC);
        `);
        await db.exec('COMMIT;');
      } catch (err) {
        try {
          await db.exec('ROLLBACK;');
        } catch (_) {
          // Bo qua neu transaction da dong
        }
        throw err;
      }
    } finally {
      await db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 3. Nang cap bang payments (bo sung partial/refunded + paid_amount, refunded_amount)
  const paymentsTable = await db.get(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'payments'"
  );
  const paymentsSql = paymentsTable?.sql || '';
  const paymentsCols = await db.all('PRAGMA table_info(payments);');
  const paymentColNames = new Set(paymentsCols.map((col) => col.name));

  if (
    !paymentsSql.includes("'partial'") ||
    !paymentColNames.has('paid_amount') ||
    !paymentColNames.has('refunded_amount')
  ) {
    const paidAmountExpr = paymentColNames.has('paid_amount')
      ? 'paid_amount'
      : "CASE WHEN status = 'paid' THEN amount ELSE 0 END";
    const refundedAmountExpr = paymentColNames.has('refunded_amount')
      ? 'refunded_amount'
      : '0';

    await db.exec('PRAGMA foreign_keys = OFF;');
    try {
      await db.exec('BEGIN IMMEDIATE;');
      try {
        await db.exec(`
          CREATE TABLE payments_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            booking_id INTEGER NOT NULL UNIQUE,
            amount REAL NOT NULL CHECK(amount >= 0),
            paid_amount REAL NOT NULL DEFAULT 0 CHECK(paid_amount >= 0),
            refunded_amount REAL NOT NULL DEFAULT 0 CHECK(refunded_amount >= 0),
            method TEXT NOT NULL DEFAULT 'cash' CHECK(method IN ('cash', 'transfer', 'card')),
            status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid', 'partial', 'paid', 'refunded')),
            paid_at DATETIME,
            FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE ON UPDATE CASCADE
          );

          INSERT INTO payments_new (
            id, booking_id, amount, paid_amount, refunded_amount, method, status, paid_at
          )
          SELECT
            id, booking_id, amount, ${paidAmountExpr}, ${refundedAmountExpr}, method, status, paid_at
          FROM payments;

          DROP TABLE payments;
          ALTER TABLE payments_new RENAME TO payments;
        `);
        await db.exec('COMMIT;');
      } catch (err) {
        try {
          await db.exec('ROLLBACK;');
        } catch (_) {
          // Bo qua neu transaction da dong
        }
        throw err;
      }
    } finally {
      await db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 4. Backfill lich su giao dich cho cac don da thanh toan truoc khi co bang payment_transactions
  await db.run(`
    INSERT INTO payment_transactions (booking_id, type, amount, method, note, created_at)
    SELECT
      p.booking_id,
      'payment',
      p.paid_amount,
      p.method,
      'Đồng bộ thanh toán ban đầu',
      COALESCE(p.paid_at, CURRENT_TIMESTAMP)
    FROM payments p
    WHERE p.paid_amount > 0
      AND NOT EXISTS (
        SELECT 1 FROM payment_transactions pt WHERE pt.booking_id = p.booking_id
      )
  `);

  // 5. Backfill room_subtotal cho cac don cu (tru tong booking_charges neu co)
  await db.run(`
    UPDATE bookings
    SET room_subtotal = MAX(0, total_price - COALESCE((
      SELECT SUM(amount) FROM booking_charges WHERE booking_id = bookings.id
    ), 0))
    WHERE room_subtotal IS NULL
  `);
}

/**
 * Khoi tao va tra ve ket noi SQLite hoac Turso (libSQL) dung chung (Singleton).
 * Tu dong bat PRAGMA foreign_keys = ON, tao bang tu schema.sql va migrate neu can.
 */
async function getDb() {
  if (dbInstance) {
    return dbInstance;
  }

  const tursoUrl = resolveTursoUrl();
  let db;

  if (tursoUrl) {
    const isRemoteLibsql = /^(libsql|https?|wss?):\/\//i.test(tursoUrl);
    const { createClient } = isRemoteLibsql
      ? require('@libsql/client/web')
      : require('@libsql/client');
    const client = createClient({
      url: tursoUrl,
      authToken: process.env.TURSO_AUTH_TOKEN || undefined,
    });
    rawLibsqlClient = client;
    db = wrapLibsqlExecutor(client);

    try {
      await db.exec('PRAGMA foreign_keys = ON;');
      try {
        await db.exec('PRAGMA busy_timeout = 5000;');
      } catch (_) {
        // Remote libSQL (Turso) khong yeu cau busy_timeout cuc bo
      }

      await ensureLegacyColumnsBeforeSchema(db);

      const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
      await db.exec(schemaSql);

      await migrateSchemaIfNeeded(db);
      await reconcileRoomStatuses(db);

      dbInstance = db;
      return dbInstance;
    } catch (error) {
      try {
        client.close();
      } catch (_) {
        // Bo qua loi khi dong client khoi tao that bai
      }
      rawLibsqlClient = null;
      dbInstance = null;
      throw error;
    }
  }

  const sqlite3 = require('sqlite3');
  const { open } = require('sqlite');
  const dbPath = resolveDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  db = await open({
    filename: dbPath,
    driver: sqlite3.Database,
  });

  await db.exec('PRAGMA foreign_keys = ON;');
  await db.exec('PRAGMA busy_timeout = 5000;');

  await ensureLegacyColumnsBeforeSchema(db);

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  await db.exec(schemaSql);

  await migrateSchemaIfNeeded(db);
  await reconcileRoomStatuses(db);

  dbInstance = db;
  return dbInstance;
}

/**
 * Dong ket noi SQLite / libSQL hien tai va reset singleton (huu ich cho automated tests va seed CLI).
 */
async function closeDb() {
  await txQueue;
  if (rawLibsqlClient) {
    const toClose = rawLibsqlClient;
    rawLibsqlClient = null;
    dbInstance = null;
    toClose.close();
    return;
  }
  if (dbInstance) {
    const toClose = dbInstance;
    dbInstance = null;
    await toClose.close();
  }
}

/**
 * Doi chieu va tu dong sua lech trang thai phong theo cac don dang checked_in.
 */
async function reconcileRoomStatuses(db) {
  await db.run(`
    UPDATE rooms
    SET status = 'occupied'
    WHERE id IN (SELECT DISTINCT room_id FROM bookings WHERE status = 'checked_in')
      AND status != 'occupied'
  `);
  await db.run(`
    UPDATE rooms
    SET status = 'available'
    WHERE status = 'occupied'
      AND id NOT IN (SELECT DISTINCT room_id FROM bookings WHERE status = 'checked_in')
  `);
}

/**
 * Thuc thi callback ben trong mot transaction tuan tu hoa
 * de tranh xung dot giao dich khi co nhieu request ghi dong thoi.
 */
function withTransaction(fn) {
  const run = async () => {
    const db = await getDb();

    if (rawLibsqlClient) {
      const tx = await rawLibsqlClient.transaction('write');
      try {
        const result = await fn(wrapLibsqlExecutor(tx));
        await tx.commit();
        return result;
      } catch (error) {
        try {
          await tx.rollback();
        } catch (_) {
          // Bo qua neu transaction da duoc dong truoc do
        }
        throw error;
      } finally {
        try {
          tx.close();
        } catch (_) {
          // Bo qua loi dong tx
        }
      }
    }

    await db.exec('BEGIN IMMEDIATE;');
    try {
      const result = await fn(db);
      await db.exec('COMMIT;');
      return result;
    } catch (error) {
      try {
        await db.exec('ROLLBACK;');
      } catch (_) {
        // Bo qua neu transaction da duoc dong truoc do
      }
      throw error;
    }
  };

  const resultPromise = txQueue.then(run, run);
  txQueue = resultPromise.catch(() => {});
  return resultPromise;
}

module.exports = {
  getDb,
  closeDb,
  isTursoEnabled,
  migrateSchemaIfNeeded,
  withTransaction,
  reconcileRoomStatuses,
  DB_PATH,
  SCHEMA_PATH,
};
