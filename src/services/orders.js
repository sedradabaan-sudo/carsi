// Sipariş oluşturma ve durum değişikliği.
const { all, get, run, transaction, placeholders } = require('../db');
const { ORDER_TRANSITIONS, FREE_SHIPPING_LIMIT, SHIPPING_FEE } = require('../config');
const { round2, normalizePhone, nowTR } = require('../helpers');
const { variantLabel, stockTake, stockReturn } = require('./variants');
const { findCoupon, couponError, couponDiscount } = require('./coupons');

/** Kullanıcının göreceği türden bir hata (ör. stok bitti). */
class OrderError extends Error {}

function orderItems(orderId) {
  return all(`SELECT oi.*, p.image, p.is_active FROM order_items oi
              LEFT JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ? ORDER BY oi.id`, orderId);
}

/**
 * Sepetten sipariş oluşturur. Her şey tek bir işlem içinde yapılır:
 * stok ve kupon yeniden kontrol edilir, stok düşülür, sepet boşaltılır.
 * Bir sorun olursa OrderError fırlatılır ve hiçbir değişiklik kaydedilmez.
 */
function placeOrder(user, items, form, couponCode) {
  return transaction(() => {
    const ids = [...new Set(items.map((i) => i.id))];
    const products = new Map(all(`SELECT id, name, price, stock, is_active FROM products WHERE id IN (${placeholders(ids)})`, ...ids).map((p) => [p.id, p]));
    const vids = items.map((i) => i.variant_id).filter(Boolean);
    const variants = new Map(vids.length ? all(`SELECT * FROM product_variants WHERE id IN (${placeholders(vids)})`, ...vids).map((v) => [v.id, v]) : []);

    let subtotal = 0;
    const lines = items.map((it) => {
      const p = products.get(it.id);
      const v = it.variant_id ? variants.get(it.variant_id) : null;
      const available = it.variant_id ? (v ? v.stock : 0) : (p ? p.stock : 0);
      if (!p || !p.is_active || (it.variant_id && (!v || v.product_id !== p.id)) || available < it.qty) {
        throw new OrderError(`“${p ? p.name : it.name}” için yeterli stok kalmadı.`);
      }
      subtotal += p.price * it.qty;
      return { pid: p.id, vid: it.variant_id || null, label: v ? variantLabel(v) : null, name: p.name, price: p.price, qty: it.qty };
    });
    subtotal = round2(subtotal);

    // Kuponu güncel koşullarla yeniden doğrula ve kullanım sayısını artır.
    let discount = 0;
    let code = null;
    if (couponCode) {
      const c = findCoupon(couponCode);
      const err = c ? couponError(c, subtotal, user.id) : 'Kupon bulunamadı.';
      if (err) throw new OrderError(`Kupon uygulanamadı: ${err}`);
      discount = couponDiscount(c, subtotal);
      code = c.code;
      run('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?', c.id);
    }
    const afterDiscount = round2(subtotal - discount);
    const shipping = afterDiscount >= FREE_SHIPPING_LIMIT ? 0 : SHIPPING_FEE;

    const orderId = run(`INSERT INTO orders (user_id, full_name, phone, city, address, note, payment_method,
                         subtotal, shipping_fee, discount, coupon_code, total, terms_accepted_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    user.id, form.full_name, normalizePhone(form.phone), form.city, form.address, form.note || null, form.payment,
    subtotal, shipping, discount, code, round2(afterDiscount + shipping), nowTR()).lastInsertRowid;

    for (const l of lines) {
      run(`INSERT INTO order_items (order_id, product_id, product_name, variant_id, variant_label, unit_price, qty)
           VALUES (?, ?, ?, ?, ?, ?, ?)`, orderId, l.pid, l.name, l.vid, l.label, l.price, l.qty);
      stockTake(l.pid, l.vid, l.qty);
    }

    // Adresi sonraki siparişler için hatırla ve sepeti boşalt.
    run('UPDATE users SET phone = ?, city = ?, address = ? WHERE id = ?', normalizePhone(form.phone), form.city, form.address, user.id);
    run('DELETE FROM cart_items WHERE user_id = ?', user.id);
    return orderId;
  });
}

/**
 * Sipariş durumunu değiştirir. İptalde stok ve kupon kullanımı geri alınır.
 * onlyFrom verilirse yalnızca bu durumlardan değişiklik yapılabilir (müşteri iptali için).
 */
function changeStatus(orderId, newStatus, onlyFrom = null) {
  return transaction(() => {
    const order = get('SELECT id, status, coupon_code FROM orders WHERE id = ?', orderId);
    if (!order || !(ORDER_TRANSITIONS[order.status] || []).includes(newStatus)
        || (onlyFrom && !onlyFrom.includes(order.status))) {
      return false;
    }
    if (newStatus === 'cancelled') {
      for (const l of all('SELECT product_id, variant_id, qty FROM order_items WHERE order_id = ? AND product_id IS NOT NULL', orderId)) {
        stockReturn(l.product_id, l.variant_id, l.qty);
      }
      if (order.coupon_code) run('UPDATE coupons SET used_count = MAX(used_count - 1, 0) WHERE code = ?', order.coupon_code);
    }
    run('UPDATE orders SET status = ? WHERE id = ?', newStatus, orderId);
    return true;
  });
}

module.exports = { OrderError, orderItems, placeOrder, changeStatus };
