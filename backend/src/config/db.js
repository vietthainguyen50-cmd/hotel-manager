const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

const DB_PATH = path.resolve(__dirname, '../../database/hotel.db');
const SCHEMA_PATH = path.resolve(__dirname, '../../database/schema.sql');

let dbInstance = null;
let txQueue = Promise.resolve();

/**
 * Khoi tao va tra ve ket noi SQLite dung chung (Singleton).
 * Tu dong bat PRAGMA foreign_keys = ON va tao bang tu schema.sql.
 */
async function getDb() {
  if (dbInstance) {
    return dbInstance;
  }

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

  const db = await open({
    filename: DB_PATH,
    driver: sqlite3.Database,
  });

  await db.exec('PRAGMA foreign_keys = ON;');
  await db.exec('PRAGMA busy_timeout = 5000;');

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  await db.exec(schemaSql);

  // Tu dong bo sung cot avatar_url neu file hotel.db cu chua co
  try {
    const userCols = await db.all('PRAGMA table_info(users);');
    if (!userCols.some((col) => col.name === 'avatar_url')) {
      await db.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT;');
    }
  } catch (err) {
    console.warn('Khong the kiem tra/bo sung cot avatar_url:', err.message);
  }

  await reconcileRoomStatuses(db);

  dbInstance = db;
  return dbInstance;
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
 * Thuc thi callback ben trong mot transaction SQLite tuan tu hoa
 * de tranh xung dot giao dich khi co nhieu request ghi dong thoi.
 */
function withTransaction(fn) {
  const run = async () => {
    const db = await getDb();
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

module.exports = { getDb, withTransaction, reconcileRoomStatuses, DB_PATH, SCHEMA_PATH };
