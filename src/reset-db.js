// Veritabanını siler ve örnek verilerle yeniden oluşturur: npm run reset-db
// DİKKAT: tüm siparişler, kullanıcılar ve değişiklikler silinir.
const fs = require('node:fs');
const { DB_PATH } = require('./config');

for (const file of [DB_PATH, `${DB_PATH}-wal`, `${DB_PATH}-shm`]) {
  fs.rmSync(file, { force: true });
}
require('./db');
const { seedIfEmpty } = require('./seed');

seedIfEmpty();
console.log('Veritabanı sıfırlandı ve örnek veriler yüklendi.');
