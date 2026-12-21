// Kimlik doğrulama: oturumdaki kullanıcıyı yükleme, giriş zorunluluğu, yönetici kontrolü.
const { get } = require('../db');
const cart = require('../services/cart');

/** Her istekte oturumdaki kullanıcıyı req.user olarak yükler. */
function loadUser(req, res, next) {
  req.user = null;
  if (req.session.userId) {
    req.user = get('SELECT id, name, email, phone, city, address, role, password_hash FROM users WHERE id = ?', req.session.userId) || null;
    if (!req.user) delete req.session.userId; // silinmiş kullanıcı
  }
  next();
}

function requireLogin(req, res, next) {
  if (req.user) return next();
  req.flash('info', 'Devam etmek için lütfen giriş yapın.');
  return res.redirect(`/giris?next=${encodeURIComponent(req.originalUrl)}`);
}

function requireAdmin(req, res, next) {
  if (!req.user) return requireLogin(req, res, next);
  if (req.user.role !== 'admin') {
    return res.status(403).render('error', { title: 'Erişim engellendi', code: 403, message: 'Bu sayfayı görüntüleme yetkiniz yok.' });
  }
  return next();
}

/**
 * Oturumu açar. Oturum kimliği yenilenir (oturum sabitleme saldırısına karşı)
 * ve misafir sepeti kullanıcının sepetine aktarılır.
 */
function loginUser(req, userId, done) {
  const guestCart = req.session.cart;
  const coupon = req.session.coupon;
  req.session.regenerate((err) => {
    if (err) return done(err);
    req.session.userId = userId;
    req.session.coupon = coupon;
    cart.mergeGuestCart({ cart: guestCart }, userId);
    return req.session.save(done);
  });
}

/* ---------- Kaba kuvvet koruması: 10 dakikada 5 hatalı giriş → bekleme ---------- */
const attempts = new Map(); // anahtar: "ip|e-posta" → { count, first }
const WINDOW = 10 * 60 * 1000;
const MAX_FAILS = 5;

function lockKey(req, email) {
  return `${req.ip}|${String(email).toLowerCase()}`;
}

function lockedSeconds(req, email) {
  const a = attempts.get(lockKey(req, email));
  if (!a || Date.now() - a.first > WINDOW) return 0;
  return a.count >= MAX_FAILS ? Math.ceil((a.first + WINDOW - Date.now()) / 1000) : 0;
}

function recordFailure(req, email) {
  const k = lockKey(req, email);
  const a = attempts.get(k);
  if (!a || Date.now() - a.first > WINDOW) attempts.set(k, { count: 1, first: Date.now() });
  else a.count += 1;
}

function clearFailures(req, email) {
  attempts.delete(lockKey(req, email));
}

module.exports = { loadUser, requireLogin, requireAdmin, loginUser, lockedSeconds, recordFailure, clearFailures };
