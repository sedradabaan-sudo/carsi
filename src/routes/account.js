// Hesap işlemleri: giriş, kayıt, çıkış, hesap bilgileri, siparişler.
const express = require('express');
const { all, get, run, value } = require('../db');
const { str, int, safePath, validPhone, validEmail, normalizePhone } = require('../helpers');
const { hashPassword, verifyPassword, isStrongPassword } = require('../services/password');
const { orderItems, changeStatus } = require('../services/orders');
const { requireLogin, loginUser, lockedSeconds, recordFailure, clearFailures } = require('../middleware/auth');

const router = express.Router();

/* ---------- Giriş ---------- */
router.get('/giris', (req, res) => {
  const next = safePath(req.query.next);
  if (req.user) return res.redirect(next || '/');
  return res.render('account/login', { title: 'Giriş yap', active: 'login', email: '', error: '', next });
});

router.post('/giris', (req, res, nextFn) => {
  const next = safePath(req.body.next);
  const email = str(req.body, 'email', 190).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const fail = (error) => res.status(401).render('account/login', { title: 'Giriş yap', active: 'login', email, error, next });

  const locked = lockedSeconds(req, email);
  if (locked > 0) return fail(`Çok fazla hatalı deneme yapıldı. Lütfen ${Math.ceil(locked / 60)} dakika sonra tekrar deneyin.`);

  const user = get('SELECT id, password_hash, role FROM users WHERE email = ?', email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    recordFailure(req, email);
    return fail('E-posta adresi veya şifre hatalı.'); // hangisinin yanlış olduğu söylenmez
  }
  clearFailures(req, email);
  return loginUser(req, user.id, (err) => {
    if (err) return nextFn(err);
    req.flash('success', 'Hoş geldiniz! Başarıyla giriş yaptınız.');
    return res.redirect(next || (user.role === 'admin' ? '/admin' : '/'));
  });
});

/* ---------- Kayıt ---------- */
router.get('/kayit', (req, res) => {
  const next = safePath(req.query.next);
  if (req.user) return res.redirect(next || '/');
  return res.render('account/register', { title: 'Üye ol', active: 'login', form: { name: '', email: '', phone: '', terms: false }, errors: {}, next });
});

router.post('/kayit', (req, res, nextFn) => {
  const next = safePath(req.body.next);
  const form = {
    name: str(req.body, 'name', 100),
    email: str(req.body, 'email', 190).toLowerCase(),
    phone: str(req.body, 'phone', 20),
    terms: Boolean(req.body.terms),
  };
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const confirm = typeof req.body.password_confirm === 'string' ? req.body.password_confirm : '';

  const errors = {};
  if (form.name.length < 3) errors.name = 'Ad soyad en az 3 karakter olmalıdır.';
  if (!validEmail(form.email)) errors.email = 'Geçerli bir e-posta adresi girin.';
  else if (value('SELECT 1 FROM users WHERE email = ?', form.email)) errors.email = 'Bu e-posta adresiyle zaten bir hesap var.';
  if (form.phone && !validPhone(form.phone)) errors.phone = 'Geçerli bir cep telefonu girin veya boş bırakın.';
  if (!isStrongPassword(password)) errors.password = 'Şifre en az 8 karakter olmalı ve harf ile rakam içermelidir.';
  else if (password !== confirm) errors.password_confirm = 'Şifreler eşleşmiyor.';
  if (!form.terms) errors.terms = 'Devam etmek için Üyelik Sözleşmesi’ni kabul etmelisiniz.';
  if (Object.keys(errors).length) {
    return res.status(422).render('account/register', { title: 'Üye ol', active: 'login', form, errors, next });
  }

  const id = run('INSERT INTO users (name, email, password_hash, phone) VALUES (?, ?, ?, ?)',
    form.name, form.email, hashPassword(password), form.phone ? normalizePhone(form.phone) : null).lastInsertRowid;
  return loginUser(req, id, (err) => {
    if (err) return nextFn(err);
    req.flash('success', `Aramıza hoş geldiniz, ${form.name}! Hesabınız oluşturuldu.`);
    return res.redirect(next || '/');
  });
});

/* ---------- Çıkış (yalnızca POST: bağlantıyla istemeden çıkış yapılmasın) ---------- */
router.post('/cikis', (req, res, nextFn) => {
  req.session.regenerate((err) => {
    if (err) return nextFn(err);
    req.flash('success', 'Güvenle çıkış yaptınız.');
    return res.redirect('/');
  });
});

/* ---------- Hesabım ---------- */
function accountPage(req, res, form, errors = {}) {
  const stats = get(`SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total END), 0) AS spent
                     FROM orders WHERE user_id = ?`, req.user.id);
  const favCount = value('SELECT COUNT(*) FROM favorites WHERE user_id = ?', req.user.id);
  res.status(Object.keys(errors).length ? 422 : 200)
    .render('account/account', { title: 'Hesabım', active: 'account', form, errors, stats, favCount });
}

router.get('/hesabim', requireLogin, (req, res) => accountPage(req, res, req.user));

router.post('/hesabim', requireLogin, (req, res) => {
  const user = req.user;
  const errors = {};

  if (req.body.action === 'profile') {
    const form = {
      ...user,
      name: str(req.body, 'name', 100),
      phone: str(req.body, 'phone', 20),
      city: str(req.body, 'city', 60),
      address: str(req.body, 'address', 500),
    };
    if (form.name.length < 3) errors.name = 'Ad soyad en az 3 karakter olmalıdır.';
    if (form.phone && !validPhone(form.phone)) errors.phone = 'Geçerli bir cep telefonu girin.';
    if (Object.keys(errors).length) return accountPage(req, res, form, errors);
    run('UPDATE users SET name = ?, phone = ?, city = ?, address = ? WHERE id = ?',
      form.name, form.phone ? normalizePhone(form.phone) : null, form.city || null, form.address || null, user.id);
    req.flash('success', 'Bilgileriniz güncellendi.');
    return res.redirect('/hesabim');
  }

  if (req.body.action === 'password') {
    const current = typeof req.body.current_password === 'string' ? req.body.current_password : '';
    const fresh = typeof req.body.new_password === 'string' ? req.body.new_password : '';
    const confirm = typeof req.body.new_password_confirm === 'string' ? req.body.new_password_confirm : '';
    if (!verifyPassword(current, user.password_hash)) errors.current_password = 'Mevcut şifreniz hatalı.';
    else if (!isStrongPassword(fresh)) errors.new_password = 'Yeni şifre en az 8 karakter olmalı ve harf ile rakam içermelidir.';
    else if (fresh !== confirm) errors.new_password_confirm = 'Şifreler eşleşmiyor.';
    if (Object.keys(errors).length) return accountPage(req, res, user, errors);
    run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(fresh), user.id);
    req.flash('success', 'Şifreniz değiştirildi.');
    return res.redirect('/hesabim');
  }
  return res.redirect('/hesabim');
});

/* ---------- Siparişlerim ---------- */
router.get('/siparislerim', requireLogin, (req, res) => {
  const orders = all(`SELECT o.*, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) AS item_count
                      FROM orders o WHERE o.user_id = ? ORDER BY o.created_at DESC, o.id DESC`, req.user.id)
    .map((o) => ({ ...o, items: orderItems(o.id) }));
  res.render('account/orders', { title: 'Siparişlerim', active: 'orders', orders });
});

/** Müşteri yalnızca kendi siparişini görebilir; başkasınınki için 404 döner. */
function ownOrder(req) {
  return get('SELECT * FROM orders WHERE id = ? AND user_id = ?', int(req.params, 'id'), req.user.id);
}

router.get('/siparis/:id', requireLogin, (req, res) => {
  const order = ownOrder(req);
  if (!order) return res.status(404).render('error', { title: 'Sipariş bulunamadı', code: 404, message: 'Sipariş bulunamadı.' });
  return res.render('account/order', {
    title: `Sipariş #${order.id}`, active: 'orders', order, items: orderItems(order.id), isNew: Boolean(req.query.new),
  });
});

router.post('/siparis/:id/iptal', requireLogin, (req, res) => {
  const order = ownOrder(req);
  if (!order) return res.redirect('/siparislerim');
  // Müşteri yalnızca henüz onaylanmamış siparişi iptal edebilir.
  if (changeStatus(order.id, 'cancelled', ['pending'])) req.flash('success', 'Siparişiniz iptal edildi.');
  else req.flash('error', 'Bu sipariş artık iptal edilemez. Lütfen müşteri hizmetleriyle iletişime geçin.');
  return res.redirect(`/siparis/${order.id}`);
});

module.exports = router;
