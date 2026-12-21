// İndirim kuponları. Kod oturumda tutulur; tutar her seferinde veritabanından yeniden doğrulanır.
const { get, value } = require('../db');
const { money, round2, nowTR } = require('../helpers');

function normalizeCode(code) {
  // Kodlar yalnızca A–Z harf içerir; Türkçe büyük harf kuralı (i → İ) burada kullanılmaz.
  return String(code || '').replace(/\s+/g, '').toUpperCase();
}

function findCoupon(code) {
  const c = normalizeCode(code);
  return c ? get('SELECT * FROM coupons WHERE code = ?', c) : undefined;
}

/** Kupon bu sepette kullanılamıyorsa nedenini, kullanılabiliyorsa null döndürür. */
function couponError(c, subtotal, userId) {
  if (!c.is_active) return 'Bu kupon artık geçerli değil.';
  if (c.expires_at && c.expires_at < nowTR()) return 'Bu kuponun süresi dolmuş.';
  if (c.max_uses !== null && c.used_count >= c.max_uses) return 'Bu kuponun kullanım limiti dolmuş.';
  if (subtotal < c.min_subtotal) return `Bu kupon en az ${money(c.min_subtotal)} tutarındaki alışverişlerde geçerlidir.`;
  if (userId && c.once_per_user && value(
    "SELECT 1 FROM orders WHERE user_id = ? AND coupon_code = ? AND status <> 'cancelled' LIMIT 1", userId, c.code,
  )) return 'Bu kuponu daha önce kullandınız.';
  return null;
}

function couponDiscount(c, subtotal) {
  const d = c.type === 'percent' ? (subtotal * Math.min(100, c.value)) / 100 : c.value;
  return round2(Math.max(0, Math.min(d, subtotal)));
}

function describeCoupon(c) {
  return c.type === 'percent' ? `%${Number(c.value).toLocaleString('tr-TR')} indirim` : `${money(c.value)} indirim`;
}

module.exports = { normalizeCode, findCoupon, couponError, couponDiscount, describeCoupon };
