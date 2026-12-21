// Veritabanı bağlantısı: Node.js'in yerleşik SQLite modülü (ek kurulum gerektirmez).
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { DB_PATH } = require('./config');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// SQLite boolean/undefined kabul etmez: 1/0 ve null'a çevir.
function clean(params) {
  return params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
}

/** Tüm satırları döndürür. Parametreler her zaman "?" ile bağlanır (SQL enjeksiyonuna karşı). */
function all(sql, ...params) {
  return db.prepare(sql).all(...clean(params));
}

/** İlk satırı (veya undefined) döndürür. */
function get(sql, ...params) {
  return db.prepare(sql).get(...clean(params));
}

/** INSERT/UPDATE/DELETE çalıştırır: { changes, lastInsertRowid } */
function run(sql, ...params) {
  const r = db.prepare(sql).run(...clean(params));
  return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
}

/** Tek bir değer döndürür (ör. COUNT(*)). */
function value(sql, ...params) {
  const row = get(sql, ...params);
  return row ? Object.values(row)[0] : undefined;
}

/**
 * Verilen fonksiyonu tek bir işlem (transaction) içinde çalıştırır.
 * Hata olursa tüm değişiklikler geri alınır. Fonksiyon senkron olmalıdır;
 * Node tek iş parçacıklı olduğu için işlem sırasında başka istek araya giremez.
 */
function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** "?, ?, ?" üretir (IN listeleri için). */
function placeholders(list) {
  return list.map(() => '?').join(', ');
}

module.exports = { db, all, get, run, value, transaction, placeholders };
