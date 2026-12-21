// Sepet, kupon ve sipariş tamamlama (ödeme) sayfaları.
const express = require('express');
const { str, int, safePath, validPhone } = require('../helpers');
const { PAYMENT_METHODS } = require('../config');
const cart = require('../services/cart');
const { normalizeCode, findCoupon, couponError, describeCoupon } = require('../services/coupons');
const { placeOrder, OrderError } = require('../services/orders');
const { legalBody, ctxFromCart } = require('../services/legal');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

/* ---------- Sepet ---------- */
router.get('/sepet', (req, res) => {
  const items = cart.getItems(req);
  const { coupon, error } = cart.sessionCoupon(req, items);
  if (error) req.flash('info', error);
  res.render('shop/cart', {
    title: 'Sepetim', active: 'cart', items, coupon, problems: cart.problems(items), totals: cart.totals(items, coupon),
  });
});

router.post('/sepet', (req, res) => {
  const action = str(req.body, 'action', 20);
  const pid = int(req.body, 'product_id');
  const vid = Math.max(0, int(req.body, 'variant_id'));

  switch (action) {
    case 'add': {
      const r = cart.add(req, pid, vid, Math.max(1, int(req.body, 'qty', 1)));
      req.flash(r.ok ? 'success' : 'error', r.message);
      if (r.needsVariant) return res.redirect(`/urun/${pid}`);
      return res.redirect(safePath(req.body.back) || '/sepet');
    }
    case 'update': {
      let qty = int(req.body, 'qty', 1);
      const { stock, error } = cart.lineStock(pid, vid);
      if (!error && qty > 0 && stock > 0 && qty > stock) {
        qty = stock;
        req.flash('info', `Stokta yalnızca ${stock} adet bulunduğu için miktar güncellendi.`);
      }
      if (cart.getQty(req, pid, vid) > 0) cart.setQty(req, pid, vid, qty);
      break;
    }
    case 'remove':
      cart.remove(req, pid, vid);
      req.flash('success', 'Ürün sepetinizden çıkarıldı.');
      break;
    case 'clear':
      cart.clear(req);
      req.flash('success', 'Sepetiniz boşaltıldı.');
      break;
    case 'coupon': {
      const code = normalizeCode(str(req.body, 'code', 30));
      const c = code ? findCoupon(code) : null;
      const error = !code ? 'Lütfen bir kupon kodu girin.'
        : (!c ? 'Bu kupon kodu geçerli değil.' : couponError(c, cart.subtotal(cart.getItems(req)), req.user && req.user.id));
      if (error) {
        req.flash('error', error);
      } else {
        req.session.coupon = c.code;
        req.flash('success', `“${c.code}” kuponu uygulandı: ${describeCoupon(c)}.`);
      }
      break;
    }
    case 'coupon_remove':
      delete req.session.coupon;
      req.flash('success', 'Kupon kaldırıldı.');
      break;
    default:
      break;
  }
  return res.redirect('/sepet');
});

/* ---------- Sipariş tamamlama ---------- */
function checkoutPage(req, res, form, errors = {}) {
  const items = cart.getItems(req);
  if (!items.length) {
    req.flash('info', 'Sepetiniz boş.');
    return res.redirect('/sepet');
  }
  if (Object.keys(cart.problems(items)).length) {
    req.flash('error', 'Sepetinizdeki bazı ürünlerde sorun var. Lütfen kontrol edin.');
    return res.redirect('/sepet');
  }
  const { coupon, error } = cart.sessionCoupon(req, items);
  if (error) {
    req.flash('error', error);
    return res.redirect('/sepet');
  }
  const totals = cart.totals(items, coupon);
  const preInfo = ctxFromCart(items, totals, { ...form, email: req.user.email }, form.payment);
  return res.status(Object.keys(errors).length ? 422 : 200).render('shop/checkout', {
    title: 'Siparişi tamamla', active: 'cart', items, totals, form, errors,
    onBilgilendirme: legalBody('on-bilgilendirme', preInfo),
    mesafeliSatis: legalBody('mesafeli-satis', preInfo),
  });
}

router.get('/odeme', requireLogin, (req, res) => {
  const u = req.user;
  return checkoutPage(req, res, {
    full_name: u.name, phone: u.phone || '', city: u.city || '', address: u.address || '', note: '', payment: 'cash', terms: false,
  });
});

router.post('/odeme', requireLogin, (req, res) => {
  const form = {
    full_name: str(req.body, 'full_name', 100),
    phone: str(req.body, 'phone', 20),
    city: str(req.body, 'city', 60),
    address: str(req.body, 'address', 500),
    note: str(req.body, 'note', 500),
    payment: str(req.body, 'payment', 10),
    terms: Boolean(req.body.terms),
  };
  // Sunucu tarafı doğrulama (tarayıcıdaki kontroller atlatılabilir).
  const errors = {};
  if (form.full_name.length < 3) errors.full_name = 'Ad soyad en az 3 karakter olmalıdır.';
  if (!validPhone(form.phone)) errors.phone = 'Geçerli bir cep telefonu girin (örn. 0532 123 45 67).';
  if (form.city.length < 2) errors.city = 'Lütfen şehir girin.';
  if (form.address.length < 10) errors.address = 'Lütfen açık adresinizi girin (en az 10 karakter).';
  if (!PAYMENT_METHODS[form.payment]) errors.payment = 'Lütfen bir ödeme yöntemi seçin.';
  if (!form.terms) errors.terms = 'Siparişi tamamlamak için ön bilgilendirme formunu ve mesafeli satış sözleşmesini onaylamalısınız.';
  if (Object.keys(errors).length) return checkoutPage(req, res, form, errors);

  const items = cart.getItems(req);
  if (!items.length || Object.keys(cart.problems(items)).length) return res.redirect('/sepet');
  try {
    const orderId = placeOrder(req.user, items, form, req.session.coupon || null);
    delete req.session.coupon;
    req.flash('success', `Siparişiniz alındı! Sipariş numaranız: #${orderId}`);
    return res.redirect(`/siparis/${orderId}?new=1`);
  } catch (err) {
    if (!(err instanceof OrderError)) throw err;
    if (err.message.startsWith('Kupon')) delete req.session.coupon;
    req.flash('error', `${err.message} Lütfen sepetinizi kontrol edin.`);
    return res.redirect('/sepet');
  }
});

module.exports = router;
