// Sepet: giriş yapan kullanıcı için veritabanında (cart_items), misafir için oturumda tutulur.
// Bir satır = ürün + seçenek (beden/renk). Seçeneksiz üründe variantId = 0.
// Fiyat her zaman veritabanından okunur; istemciden gelen fiyata asla güvenilmez.
const { all, get, run, value, placeholders } = require('../db');
const { MAX_QTY_PER_ITEM, FREE_SHIPPING_LIMIT, SHIPPING_FEE } = require('../config');
const { round2 } = require('../helpers');
const { variantLabel, hasVariants, findVariant } = require('./variants');
const { findCoupon, couponError, couponDiscount } = require('./coupons');

const key = (pid, vid) => `${pid}:${vid}`;
const parseKey = (k) => String(k).split(':').map((n) => parseInt(n, 10) || 0);

/** Ham satırları [[ürün, seçenek, adet]] ürün ve seçenek bilgileriyle birleştirir. */
function hydrate(lines) {
  if (!lines.length) return [];
  const pids = [...new Set(lines.map((l) => l[0]))];
  const products = new Map(all(`SELECT id, name, price, old_price, image, stock, is_active,
      EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id) AS has_variants
      FROM products p WHERE id IN (${placeholders(pids)})`, ...pids).map((p) => [p.id, p]));
  const vids = [...new Set(lines.map((l) => l[1]).filter(Boolean))];
  const variants = new Map(vids.length
    ? all(`SELECT * FROM product_variants WHERE id IN (${placeholders(vids)})`, ...vids).map((v) => [v.id, v])
    : []);

  const items = [];
  for (const [pid, vid, qty] of lines) {
    const p = products.get(pid);
    if (!p) continue;
    let v = vid ? variants.get(vid) : null;
    if (v && v.product_id !== pid) v = null;
    items.push({
      ...p,
      variant_id: vid,
      variant_label: v ? variantLabel(v) : null,
      variant_missing: vid > 0 && !v,
      stock: vid > 0 ? (v ? v.stock : 0) : p.stock,
      qty,
      key: key(pid, vid),
    });
  }
  return items;
}

function getItems(req) {
  const user = req.user;
  if (user) {
    const rows = all('SELECT product_id, variant_id, qty FROM cart_items WHERE user_id = ? ORDER BY added_at, product_id, variant_id', user.id);
    return hydrate(rows.map((r) => [r.product_id, r.variant_id, r.qty]));
  }
  const cart = req.session.cart || {};
  const items = hydrate(Object.entries(cart).map(([k, qty]) => [...parseKey(k), qty]));
  // Silinmiş ürünlerin satırlarını oturumdan temizle.
  const alive = new Set(items.map((i) => i.key));
  for (const k of Object.keys(cart)) if (!alive.has(k)) delete cart[k];
  return items;
}

function getQty(req, pid, vid = 0) {
  if (req.user) return value('SELECT qty FROM cart_items WHERE user_id = ? AND product_id = ? AND variant_id = ?', req.user.id, pid, vid) || 0;
  return (req.session.cart || {})[key(pid, vid)] || 0;
}

/** Bir ürünün tüm seçenekleriyle birlikte sepetteki toplam adedi. */
function getProductQty(req, pid) {
  if (req.user) return value('SELECT COALESCE(SUM(qty), 0) FROM cart_items WHERE user_id = ? AND product_id = ?', req.user.id, pid);
  return Object.entries(req.session.cart || {}).filter(([k]) => parseKey(k)[0] === pid).reduce((s, [, q]) => s + q, 0);
}

function count(req) {
  if (req.user) return value('SELECT COALESCE(SUM(qty), 0) FROM cart_items WHERE user_id = ?', req.user.id);
  return Object.values(req.session.cart || {}).reduce((s, q) => s + q, 0);
}

function setQty(req, pid, vid, qty) {
  if (qty <= 0) return remove(req, pid, vid);
  qty = Math.min(qty, MAX_QTY_PER_ITEM);
  if (req.user) {
    run(`INSERT INTO cart_items (user_id, product_id, variant_id, qty) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, product_id, variant_id) DO UPDATE SET qty = excluded.qty`, req.user.id, pid, vid, qty);
  } else {
    req.session.cart = { ...(req.session.cart || {}), [key(pid, vid)]: qty };
  }
}

function remove(req, pid, vid) {
  if (req.user) run('DELETE FROM cart_items WHERE user_id = ? AND product_id = ? AND variant_id = ?', req.user.id, pid, vid);
  else if (req.session.cart) delete req.session.cart[key(pid, vid)];
}

function clear(req) {
  if (req.user) run('DELETE FROM cart_items WHERE user_id = ?', req.user.id);
  delete req.session.cart;
  delete req.session.coupon;
}

/** Bir satır için satılabilir stok: { product, stock, error } */
function lineStock(pid, vid) {
  const p = get('SELECT id, name, stock, is_active FROM products WHERE id = ?', pid);
  if (!p || !p.is_active) return { product: null, stock: 0, error: 'Ürün bulunamadı.' };
  if (vid === 0 && hasVariants(pid)) return { product: p, stock: 0, error: `Lütfen “${p.name}” için beden/renk seçin.`, needsVariant: true };
  if (vid > 0) {
    const v = findVariant(vid, pid);
    if (!v) return { product: p, stock: 0, error: 'Seçtiğiniz seçenek bulunamadı.' };
    return { product: { ...p, name: `${p.name} (${variantLabel(v)})` }, stock: v.stock, error: null };
  }
  return { product: p, stock: p.stock, error: null };
}

/** Sepete ürün ekler: { ok, message, needsVariant } */
function add(req, pid, vid, qty = 1) {
  const { product, stock, error, needsVariant } = lineStock(pid, vid);
  if (error) return { ok: false, message: error, needsVariant };
  if (stock <= 0) return { ok: false, message: `“${product.name}” şu anda stokta yok.` };
  const current = getQty(req, pid, vid);
  const limit = Math.min(stock, MAX_QTY_PER_ITEM);
  if (current >= limit) return { ok: false, message: `Bu üründen sepetinize en fazla ${limit} adet ekleyebilirsiniz.` };
  const newQty = Math.min(current + Math.max(1, qty), limit);
  setQty(req, pid, vid, newQty);
  const note = newQty < current + qty ? ` (stok nedeniyle ${newQty} adet ile sınırlandı)` : '';
  return { ok: true, message: `“${product.name}” sepetinize eklendi${note}.` };
}

/** Girişte misafir sepetini kullanıcının sepetine aktarır. */
function mergeGuestCart(session, userId) {
  const guest = session.cart || {};
  delete session.cart;
  for (const [k, qty] of Object.entries(guest)) {
    const [pid, vid] = parseKey(k);
    const { stock, error } = lineStock(pid, vid);
    if (error || stock <= 0) continue;
    const existing = value('SELECT qty FROM cart_items WHERE user_id = ? AND product_id = ? AND variant_id = ?', userId, pid, vid) || 0;
    const newQty = Math.min(existing + qty, stock, MAX_QTY_PER_ITEM);
    run(`INSERT INTO cart_items (user_id, product_id, variant_id, qty) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, product_id, variant_id) DO UPDATE SET qty = excluded.qty`, userId, pid, vid, newQty);
  }
}

/** Sorunlu satırlar: { satırAnahtarı: mesaj } */
function problems(items) {
  const out = {};
  for (const it of items) {
    if (!it.is_active) out[it.key] = 'Bu ürün artık satışta değil.';
    else if (it.variant_missing) out[it.key] = 'Seçtiğiniz beden/renk artık mevcut değil. Lütfen ürünü kaldırıp yeniden ekleyin.';
    else if (it.has_variants && it.variant_id === 0) out[it.key] = 'Lütfen ürünü kaldırıp beden/renk seçerek yeniden ekleyin.';
    else if (it.stock <= 0) out[it.key] = 'Stokta yok.';
    else if (it.qty > it.stock) out[it.key] = `Stokta yalnızca ${it.stock} adet var.`;
  }
  return out;
}

function subtotal(items) {
  return round2(items.filter((i) => i.is_active).reduce((s, i) => s + i.price * i.qty, 0));
}

/** Toplamlar. Ücretsiz kargo sınırı kupon indirimi düşüldükten sonraki tutara göre hesaplanır. */
function totals(items, coupon = null) {
  const sub = subtotal(items);
  const savings = items.filter((i) => i.is_active && i.old_price > i.price)
    .reduce((s, i) => s + (i.old_price - i.price) * i.qty, 0);
  const discount = coupon ? couponDiscount(coupon, sub) : 0;
  const afterDiscount = round2(sub - discount);
  const shipping = sub <= 0 || afterDiscount >= FREE_SHIPPING_LIMIT ? 0 : SHIPPING_FEE;
  return {
    subtotal: sub,
    discount,
    coupon: coupon ? coupon.code : null,
    shipping,
    total: round2(afterDiscount + shipping),
    savings: round2(savings),
    toFree: sub > 0 && afterDiscount < FREE_SHIPPING_LIMIT ? round2(FREE_SHIPPING_LIMIT - afterDiscount) : 0,
  };
}

/** Oturumdaki kuponu sepete göre doğrular; geçersizse kaldırır. { coupon, error } */
function sessionCoupon(req, items) {
  const code = req.session.coupon;
  if (!code) return { coupon: null, error: null };
  const c = findCoupon(code);
  const error = c ? couponError(c, subtotal(items), req.user ? req.user.id : null) : 'Kupon bulunamadı.';
  if (error) {
    delete req.session.coupon;
    return { coupon: null, error: `“${code}” kuponu kaldırıldı: ${error}` };
  }
  return { coupon: c, error: null };
}

module.exports = {
  getItems, getQty, getProductQty, count, setQty, remove, clear, lineStock, add, mergeGuestCart,
  problems, subtotal, totals, sessionCoupon,
};
