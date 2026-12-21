// Çarşı — uygulamanın giriş noktası.
// Çalıştırmak için: npm install  →  npm start  →  http://localhost:3000
const path = require('node:path');
const express = require('express');
const session = require('express-session');

const config = require('./src/config');
require('./src/db'); // veritabanını aç ve tabloları oluştur
const { seedIfEmpty } = require('./src/seed');
const { SqliteStore, DAY } = require('./src/middleware/session-store');
const { securityHeaders, csrfProtection } = require('./src/middleware/security');
const { loadUser } = require('./src/middleware/auth');
const { flash, viewLocals } = require('./src/middleware/locals');

// Veritabanı boşsa örnek verileri yükle (ilk çalıştırma).
seedIfEmpty();

const app = express();

// Görünüm motoru: EJS şablonları "views" klasöründe.
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1); // Render gibi bir proxy arkasında doğru IP ve HTTPS bilgisi için
app.disable('x-powered-by');

// 1) Güvenlik başlıkları ve statik dosyalar (CSS, JS, resimler)
app.use(securityHeaders);
app.use(express.static(path.join(__dirname, 'public'), { maxAge: config.IS_PRODUCTION ? '7d' : 0 }));

// 2) Form verilerini oku (variants[0][size] gibi iç içe alanlar için extended: true)
app.use(express.urlencoded({ extended: true, limit: '200kb', parameterLimit: 2000 }));

// 3) Oturum: çerez yalnızca HTTP ile okunabilir; yayında yalnızca HTTPS üzerinden gönderilir.
app.use(session({
  name: 'carsi.sid',
  secret: config.SESSION_SECRET,
  store: new SqliteStore(),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: config.IS_PRODUCTION, maxAge: 7 * DAY },
}));

// 4) Kullanıcı, bildirimler, CSRF koruması ve görünüm değişkenleri
app.use(flash);
app.use(loadUser);
app.use(csrfProtection);
app.use(viewLocals);

// 5) Sayfalar
app.use(require('./src/routes/shop'));
app.use(require('./src/routes/cart'));
app.use(require('./src/routes/account'));
app.use(require('./src/routes/legal'));
app.use('/admin', require('./src/routes/admin'));

// 6) Bulunamayan sayfa (404)
app.use((req, res) => {
  res.status(404).render('error', { title: 'Sayfa bulunamadı', code: 404, message: 'Aradığınız sayfa taşınmış veya hiç var olmamış olabilir.' });
});

// 7) Beklenmeyen hata (500): ayrıntı kullanıcıya gösterilmez, yalnızca sunucu kaydına yazılır.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return;
  res.status(500).render('error', { title: 'Bir hata oluştu', code: 500, message: 'Beklenmeyen bir hata oluştu. Lütfen daha sonra tekrar deneyin.' });
});

app.listen(config.PORT, () => {
  console.log(`Çarşı çalışıyor: http://localhost:${config.PORT}`);
});
