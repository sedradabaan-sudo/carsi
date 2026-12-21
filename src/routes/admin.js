// Yönetim paneli. Tüm rotalar yalnızca yöneticilere açıktır (requireAdmin).
const express = require('express');
const { all, get, run, value, transaction } = require('../db');
const { ORDER_STATUSES, ORDER_TRANSITIONS, COUPON_TYPES } = require('../config');
const { str, int, price, safePath, nowTR } = require('../helpers');
const { fetchProducts, allCategories, allBrands, likePattern } = require('../services/products');
const { productVariants, syncProductStock } = require('../services/variants');
const { orderItems, changeStatus } = require('../services/orders');
const { normalizeCode } = require('../services/coupons');
const { requireAdmin } = require('../middleware/auth');
const { csrfValid } = require('../middleware/security');
const { handleImageUpload, deleteUploaded } = require('../middleware/upload');

const router = express.Router();
router.use(requireAdmin);

// Kenar çubuğundaki "bekleyen sipariş" rozeti için.
router.use((req, res, next) => {
  res.locals.pendingCount = value("SELECT COUNT(*) FROM orders WHERE status = 'pending'");
  next();
});

const back = (req, fallback) => safePath(req.body.back) || fallback;

/* ---------- Genel bakış ---------- */
router.get('/', (req, res) => {
  const today = nowTR().slice(0, 10);
  const kpi = get(`SELECT COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total END), 0) AS revenue,
                          COUNT(*) AS orders,
                          COALESCE(SUM(status = 'pending'), 0) AS pending,
                          COALESCE(SUM(CASE WHEN status <> 'cancelled' AND date(created_at) = ? THEN total END), 0) AS today
                   FROM orders`, today);
  // Son 7 günün satış grafiği
  const byDay = Object.fromEntries(all(`SELECT date(created_at) AS d, SUM(total) AS t FROM orders
      WHERE status <> 'cancelled' AND date(created_at) >= date(?, '-6 days') GROUP BY date(created_at)`, today).map((r) => [r.d, r.t]));
  const dayNames = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i);
    const iso = d.toISOString().slice(0, 10);
    days.push({ label: dayNames[d.getUTCDay()], date: `${iso.slice(8, 10)}.${iso.slice(5, 7)}`, total: byDay[iso] || 0 });
  }
  res.render('admin/dashboard', {
    title: 'Genel bakış', active: 'dashboard', kpi, days,
    maxDay: Math.max(1, ...days.map((d) => d.total)),
    customers: value("SELECT COUNT(*) FROM users WHERE role = 'customer'"),
    activeProducts: value('SELECT COUNT(*) FROM products WHERE is_active = 1'),
    recent: all('SELECT o.*, u.email FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC, o.id DESC LIMIT 6'),
    lowStock: all('SELECT id, name, stock FROM products WHERE is_active = 1 AND stock <= 5 ORDER BY stock, name LIMIT 6'),
    best: all(`SELECT oi.product_name, SUM(oi.qty) AS qty, SUM(oi.qty * oi.unit_price) AS amount
               FROM order_items oi JOIN orders o ON o.id = oi.order_id AND o.status <> 'cancelled'
               GROUP BY oi.product_id, oi.product_name ORDER BY qty DESC LIMIT 5`),
  });
});

/* ---------- Siparişler ---------- */
router.get('/siparisler', (req, res) => {
  const statusIn = str(req.query, 'status', 20);
  const status = ORDER_STATUSES[statusIn] ? statusIn : '';
  const search = str(req.query, 'q', 100);
  const perPage = 20;
  const where = ['1 = 1'];
  const params = [];
  if (status) { where.push('o.status = ?'); params.push(status); }
  if (search) {
    const like = likePattern(search);
    where.push("(o.full_name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR o.phone LIKE ? ESCAPE '\\' OR o.id = ?)");
    params.push(like, like, like, parseInt(search.replace('#', ''), 10) || 0);
  }
  const whereSql = where.join(' AND ');
  const total = value(`SELECT COUNT(*) FROM orders o JOIN users u ON u.id = o.user_id WHERE ${whereSql}`, ...params);
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, int(req.query, 'page', 1)), pages);
  const orders = all(`SELECT o.*, u.email, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) AS item_count
                      FROM orders o JOIN users u ON u.id = o.user_id WHERE ${whereSql}
                      ORDER BY o.created_at DESC, o.id DESC LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`, ...params);
  const counts = Object.fromEntries(all('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').map((r) => [r.status, r.n]));
  res.render('admin/orders', { title: 'Siparişler', active: 'orders', orders, counts, status, search, page, pages });
});

router.get('/siparis/:id', (req, res, next) => {
  const order = get('SELECT o.*, u.email, u.name AS account_name FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?', int(req.params, 'id'));
  if (!order) return next();
  return res.render('admin/order', {
    title: `Sipariş #${order.id}`, active: 'orders', order, items: orderItems(order.id), nextStatuses: ORDER_TRANSITIONS[order.status],
  });
});

router.post('/siparis/:id', (req, res) => {
  const id = int(req.params, 'id');
  const status = str(req.body, 'status', 20);
  if (changeStatus(id, status)) {
    req.flash('success', `Sipariş durumu “${ORDER_STATUSES[status]}” olarak güncellendi${status === 'cancelled' ? ' ve ürünler stoğa geri eklendi.' : '.'}`);
  } else {
    req.flash('error', 'Bu durum değişikliği yapılamaz.');
  }
  res.redirect(`/admin/siparis/${id}`);
});

/* ---------- Ürünler ---------- */
router.get('/urunler', (req, res) => {
  const search = str(req.query, 'q', 100);
  const category = int(req.query, 'category');
  const brand = int(req.query, 'brand');
  const low = req.query.stock === 'low';
  const perPage = 15;
  const where = ['1 = 1'];
  const params = [];
  if (search) { where.push("p.name LIKE ? ESCAPE '\\'"); params.push(likePattern(search)); }
  if (category > 0) { where.push('p.category_id = ?'); params.push(category); }
  if (brand > 0) { where.push('p.brand_id = ?'); params.push(brand); }
  if (low) where.push('p.stock <= 5');
  const whereSql = where.join(' AND ');
  const total = value(`SELECT COUNT(*) FROM products p WHERE ${whereSql}`, ...params);
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, int(req.query, 'page', 1)), pages);
  res.render('admin/products', {
    title: 'Ürünler', active: 'products', search, category, brand, low, page, pages,
    products: fetchProducts(whereSql, params, 'p.id DESC', perPage, (page - 1) * perPage),
    filterQuery: { q: search, category: category || null, brand: brand || null, stock: low ? 'low' : null },
  });
});

router.post('/urunler', (req, res) => {
  const pid = int(req.body, 'product_id');
  const p = get('SELECT id, name, image, is_active FROM products WHERE id = ?', pid);
  if (p && req.body.action === 'toggle') {
    run('UPDATE products SET is_active = 1 - is_active WHERE id = ?', pid);
    req.flash('success', `“${p.name}” ${p.is_active ? 'satıştan kaldırıldı.' : 'yeniden satışa açıldı.'}`);
  } else if (p && req.body.action === 'delete') {
    run('DELETE FROM products WHERE id = ?', pid);
    deleteUploaded(p.image);
    req.flash('success', `“${p.name}” silindi. Geçmiş siparişlerdeki kayıtlar korunur.`);
  }
  res.redirect(back(req, '/admin/urunler'));
});

/* ---------- Ürün ekle / düzenle (görsel ve beden/renk seçenekleriyle) ---------- */
function productFormPage(res, product, form, variantRows, errors = {}) {
  res.status(Object.keys(errors).length ? 422 : 200).render('admin/product-form', {
    title: product ? 'Ürünü düzenle' : 'Yeni ürün', active: 'products', product, form, variantRows, errors,
    brands: allBrands(),
  });
}

router.get(['/urun/yeni', '/urun/:id'], (req, res, next) => {
  const id = int(req.params, 'id');
  const product = id ? get('SELECT * FROM products WHERE id = ?', id) : null;
  if (id && !product) return next();
  const form = product || { name: '', description: '', category_id: '', brand_id: '', price: '', old_price: '', stock: 10, image: null, is_featured: 0, is_active: 1 };
  const variantRows = product ? productVariants(id).map((v) => ({ id: v.id, size: v.size, color: v.color, stock: v.stock, delete: false })) : [];
  return productFormPage(res, product, form, variantRows);
});

/** Formdan gelen seçenek satırlarını okur ve doğrular. */
function readVariants(body, existing) {
  const existingIds = existing.map((v) => v.id);
  const raw = body.variants && typeof body.variants === 'object' ? Object.values(body.variants).slice(0, 100) : [];
  const rows = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const row = { id: int(r, 'id'), size: str(r, 'size', 20), color: str(r, 'color', 30), stock: int(r, 'stock', -1), delete: Boolean(r.delete) };
    if (row.id && !existingIds.includes(row.id)) continue; // başka ürüne ait kimlik
    if (!row.id && !row.size && !row.color) continue; // boş yeni satır
    rows.push(row);
  }
  // Formda gelmeyen mevcut seçenekler olduğu gibi korunur.
  for (const v of existing) {
    if (!rows.some((r) => r.id === v.id)) rows.push({ id: v.id, size: v.size, color: v.color, stock: v.stock, delete: false });
  }
  let error = null;
  const seen = new Set();
  for (const r of rows.filter((x) => !x.delete)) {
    if (!r.size && !r.color) error = 'Her seçenek için beden veya renk girin (ya da “Sil” işaretleyin).';
    else if (r.stock < 0 || r.stock > 100000) error = 'Seçenek stokları 0 veya daha büyük tam sayı olmalıdır.';
    const k = `${r.size}|${r.color}`.toLocaleLowerCase('tr-TR');
    if (seen.has(k)) error = `Aynı beden/renk birden fazla kez girilmiş: ${`${r.color} ${r.size}`.trim()}.`;
    seen.add(k);
  }
  return { rows, error };
}

router.post(['/urun/yeni', '/urun/:id'], async (req, res, next) => {
  try {
    const id = int(req.params, 'id');
    const product = id ? get('SELECT * FROM products WHERE id = ?', id) : null;
    if (id && !product) return next();

    // Dosya yüklemeli form: önce dosya okunur, sonra CSRF belirteci kontrol edilir.
    const { file, error: uploadError } = await handleImageUpload(req, res);
    if (!csrfValid(req)) {
      deleteUploaded(file);
      req.flash('error', 'Oturumunuzun süresi doldu veya form geçersiz. Lütfen tekrar deneyin.');
      return res.redirect(req.originalUrl);
    }

    const b = req.body;
    const priceVal = price(b, 'price');
    const oldPrice = price(b, 'old_price');
    const form = {
      ...(product || {}),
      name: str(b, 'name', 160),
      description: str(b, 'description', 5000),
      category_id: int(b, 'category_id') || null,
      brand_id: int(b, 'brand_id') || null,
      price: str(b, 'price', 20),
      old_price: str(b, 'old_price', 20),
      stock: int(b, 'stock', -1),
      image: product ? product.image : null,
      is_featured: b.is_featured ? 1 : 0,
      is_active: b.is_active ? 1 : 0,
    };
    const { rows: variantRows, error: variantError } = readVariants(b, product ? productVariants(id) : []);
    const kept = variantRows.filter((r) => !r.delete);

    const errors = {};
    if (form.name.length < 3) errors.name = 'Ürün adı en az 3 karakter olmalıdır.';
    if (form.description.length < 10) errors.description = 'Açıklama en az 10 karakter olmalıdır.';
    if (priceVal === null || priceVal <= 0) errors.price = 'Geçerli bir satış fiyatı girin.';
    if (form.old_price !== '' && (oldPrice === null || (priceVal !== null && oldPrice <= priceVal))) {
      errors.old_price = 'İndirim öncesi fiyat, satış fiyatından yüksek olmalıdır (veya boş bırakın).';
    }
    if (kept.length) form.stock = kept.reduce((s, r) => s + Math.max(0, r.stock), 0); // seçenekli üründe stok = toplam
    else if (form.stock < 0 || form.stock > 100000) errors.stock = 'Stok 0 veya daha büyük bir tam sayı olmalıdır.';
    if (form.category_id && !value('SELECT 1 FROM categories WHERE id = ?', form.category_id)) errors.category_id = 'Geçersiz kategori.';
    if (form.brand_id && !value('SELECT 1 FROM brands WHERE id = ?', form.brand_id)) errors.brand_id = 'Geçersiz marka.';
    if (variantError) errors.variants = variantError;
    if (uploadError) errors.image = uploadError;

    if (Object.keys(errors).length) {
      deleteUploaded(file);
      return productFormPage(res, product, form, variantRows, errors);
    }

    let image = file || (product ? product.image : null);
    if (b.remove_image && !file) image = null;
    const values = [form.category_id, form.brand_id, form.name, form.description, priceVal,
      form.old_price !== '' ? oldPrice : null, form.stock, image, form.is_featured, form.is_active];

    const savedId = transaction(() => {
      let pid = id;
      if (product) {
        run(`UPDATE products SET category_id = ?, brand_id = ?, name = ?, description = ?, price = ?, old_price = ?,
             stock = ?, image = ?, is_featured = ?, is_active = ? WHERE id = ?`, ...values, id);
      } else {
        pid = run(`INSERT INTO products (category_id, brand_id, name, description, price, old_price, stock, image, is_featured, is_active)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ...values).lastInsertRowid;
      }
      variantRows.filter((r) => r.id && r.delete).forEach((r) => run('DELETE FROM product_variants WHERE id = ? AND product_id = ?', r.id, pid));
      // Beden adları yer değiştirirse benzersizlik kuralı çakışmasın diye önce geçici ad ver.
      kept.filter((r) => r.id).forEach((r) => run("UPDATE product_variants SET size = '~' || id WHERE id = ?", r.id));
      kept.forEach((r, i) => {
        if (r.id) run('UPDATE product_variants SET size = ?, color = ?, stock = ?, sort_order = ? WHERE id = ? AND product_id = ?', r.size, r.color, r.stock, i, r.id, pid);
        else run('INSERT INTO product_variants (product_id, size, color, stock, sort_order) VALUES (?, ?, ?, ?, ?)', pid, r.size, r.color, r.stock, i);
      });
      syncProductStock(pid);
      return pid;
    });
    if (product && image !== product.image) deleteUploaded(product.image);
    req.flash('success', product ? 'Ürün güncellendi.' : 'Ürün eklendi.');
    return res.redirect(`/admin/urun/${savedId}`);
  } catch (err) {
    return next(err);
  }
});

/* ---------- Kategoriler ve markalar (ortak sayfa) ---------- */
const TAXONOMY = {
  kategoriler: { table: 'categories', fk: 'category_id', noun: 'Kategori', title: 'Kategoriler', active: 'categories' },
  markalar: { table: 'brands', fk: 'brand_id', noun: 'Marka', title: 'Markalar', active: 'brands' },
};

router.get(['/kategoriler', '/markalar'], (req, res) => {
  const t = TAXONOMY[req.path.slice(1)];
  const order = t.table === 'categories' ? 't.sort_order, t.name' : 't.name';
  const rows = all(`SELECT t.*, (SELECT COUNT(*) FROM products p WHERE p.${t.fk} = t.id) AS product_count FROM ${t.table} t ORDER BY ${order}`);
  res.render('admin/taxonomy', { ...t, rows, isCat: t.table === 'categories', formAction: `/admin${req.path}` });
});

router.post(['/kategoriler', '/markalar'], (req, res) => {
  const t = TAXONOMY[req.path.slice(1)];
  const isCat = t.table === 'categories';
  const id = int(req.body, 'id');
  const name = str(req.body, 'name', 80);
  const self = `/admin${req.path}`;

  if (req.body.action === 'save') {
    if (name.length < 2) {
      req.flash('error', `${t.noun} adı en az 2 karakter olmalıdır.`);
      return res.redirect(self);
    }
    if (value(`SELECT 1 FROM ${t.table} WHERE name = ? AND id <> ?`, name, id)) {
      req.flash('error', `“${name}” adında bir ${t.noun.toLocaleLowerCase('tr-TR')} zaten var.`);
      return res.redirect(self);
    }
    const iconVal = [...str(req.body, 'icon', 16)].slice(0, 4).join('') || '🛍️';
    const sort = int(req.body, 'sort_order');
    if (id > 0) {
      if (isCat) run('UPDATE categories SET name = ?, icon = ?, sort_order = ? WHERE id = ?', name, iconVal, sort, id);
      else run('UPDATE brands SET name = ? WHERE id = ?', name, id);
      req.flash('success', `${t.noun} güncellendi.`);
    } else {
      if (isCat) run('INSERT INTO categories (name, icon, sort_order) VALUES (?, ?, ?)', name, iconVal, sort);
      else run('INSERT INTO brands (name) VALUES (?)', name);
      req.flash('success', `${t.noun} eklendi.`);
    }
  } else if (req.body.action === 'delete') {
    const used = value(`SELECT COUNT(*) FROM products WHERE ${t.fk} = ?`, id);
    if (used > 0) {
      req.flash('error', `Bu ${t.noun.toLocaleLowerCase('tr-TR')} ${used} üründe kullanılıyor. Önce ürünleri başka bir ${isCat ? 'kategoriye' : 'markaya'} taşıyın.`);
    } else {
      run(`DELETE FROM ${t.table} WHERE id = ?`, id);
      req.flash('success', `${t.noun} silindi.`);
    }
  }
  return res.redirect(self);
});

/* ---------- Kuponlar ---------- */
const blankCoupon = { id: 0, code: '', type: 'percent', value: '', min_subtotal: '', max_uses: '', once_per_user: 1, expires_at: '', is_active: 1 };

function couponsPage(req, res, form, errors = {}) {
  const coupons = all(`SELECT c.*, (SELECT COALESCE(SUM(o.discount), 0) FROM orders o
                       WHERE o.coupon_code = c.code AND o.status <> 'cancelled') AS total_discount
                       FROM coupons c ORDER BY c.is_active DESC, c.created_at DESC`);
  res.status(Object.keys(errors).length ? 422 : 200)
    .render('admin/coupons', { title: 'Kuponlar', active: 'coupons', coupons, form, errors, COUPON_TYPES, now: nowTR() });
}

router.get('/kuponlar', (req, res, next) => {
  const editId = int(req.query, 'edit');
  const form = editId ? get('SELECT * FROM coupons WHERE id = ?', editId) : blankCoupon;
  if (!form) return next();
  return couponsPage(req, res, form);
});

router.post('/kuponlar', (req, res) => {
  const id = int(req.body, 'id');
  const action = str(req.body, 'action', 20);

  if (action === 'toggle' || action === 'delete') {
    const c = get('SELECT * FROM coupons WHERE id = ?', id);
    if (c && action === 'toggle') {
      run('UPDATE coupons SET is_active = 1 - is_active WHERE id = ?', id);
      req.flash('success', `“${c.code}” ${c.is_active ? 'pasif hâle getirildi.' : 'yeniden aktif.'}`);
    } else if (c) {
      const used = value('SELECT COUNT(*) FROM orders WHERE coupon_code = ?', c.code);
      if (used > 0) req.flash('error', `Bu kupon ${used} siparişte kullanıldı; silmek yerine pasif hâle getirin.`);
      else {
        run('DELETE FROM coupons WHERE id = ?', id);
        req.flash('success', `“${c.code}” kuponu silindi.`);
      }
    }
    return res.redirect('/admin/kuponlar');
  }

  const form = {
    id,
    code: normalizeCode(str(req.body, 'code', 30)),
    type: str(req.body, 'type', 10),
    value: str(req.body, 'value', 20),
    min_subtotal: str(req.body, 'min_subtotal', 20),
    max_uses: str(req.body, 'max_uses', 10),
    once_per_user: req.body.once_per_user ? 1 : 0,
    expires_at: str(req.body, 'expires_at', 10),
    is_active: req.body.is_active ? 1 : 0,
  };
  const val = price(req.body, 'value');
  const min = form.min_subtotal === '' ? 0 : price(req.body, 'min_subtotal');
  const maxUses = form.max_uses === '' ? null : (/^\d+$/.test(form.max_uses) ? parseInt(form.max_uses, 10) : -1);
  const errors = {};

  const old = id > 0 ? get('SELECT code FROM coupons WHERE id = ?', id) : null;
  if (old && old.code !== form.code && value('SELECT 1 FROM orders WHERE coupon_code = ? LIMIT 1', old.code)) {
    errors.code = 'Bu kupon siparişlerde kullanıldığı için kodu değiştirilemez.';
  } else if (!/^[A-Z0-9_-]{3,30}$/.test(form.code)) {
    errors.code = 'Kod 3–30 karakter olmalı; yalnızca harf (A–Z), rakam, - ve _ kullanılabilir.';
  } else if (value('SELECT 1 FROM coupons WHERE code = ? AND id <> ?', form.code, id)) {
    errors.code = 'Bu kodla bir kupon zaten var.';
  }
  if (!COUPON_TYPES[form.type]) errors.type = 'Geçersiz indirim türü.';
  if (val === null || val <= 0 || (form.type === 'percent' && val > 90)) {
    errors.value = form.type === 'percent' ? 'Yüzde 1 ile 90 arasında olmalıdır.' : 'Geçerli bir tutar girin.';
  }
  if (min === null || min < 0) errors.min_subtotal = 'Geçerli bir tutar girin veya boş bırakın.';
  if (maxUses !== null && maxUses < 1) errors.max_uses = 'Pozitif bir tam sayı girin veya sınırsız için boş bırakın.';
  let expires = null;
  if (form.expires_at) {
    const d = new Date(`${form.expires_at}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expires_at) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== form.expires_at) {
      errors.expires_at = 'Geçerli bir tarih seçin.';
    } else {
      expires = `${form.expires_at} 23:59:59`;
    }
  }
  if (Object.keys(errors).length) return couponsPage(req, res, form, errors);

  const vals = [form.code, form.type, val, min, maxUses, form.once_per_user, expires, form.is_active];
  if (old) {
    run('UPDATE coupons SET code = ?, type = ?, value = ?, min_subtotal = ?, max_uses = ?, once_per_user = ?, expires_at = ?, is_active = ? WHERE id = ?', ...vals, id);
    req.flash('success', 'Kupon güncellendi.');
  } else {
    run('INSERT INTO coupons (code, type, value, min_subtotal, max_uses, once_per_user, expires_at, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ...vals);
    req.flash('success', `“${form.code}” kuponu oluşturuldu.`);
  }
  return res.redirect('/admin/kuponlar');
});

/* ---------- Yorumlar ---------- */
router.get('/yorumlar', (req, res) => {
  const rating = int(req.query, 'rating');
  const valid = rating >= 1 && rating <= 5;
  const perPage = 20;
  const total = value(`SELECT COUNT(*) FROM reviews r WHERE ${valid ? 'r.rating = ?' : '1 = 1'}`, ...(valid ? [rating] : []));
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, int(req.query, 'page', 1)), pages);
  const reviews = all(`SELECT r.*, u.name AS user_name, u.email, p.name AS product_name
                       FROM reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
                       WHERE ${valid ? 'r.rating = ?' : '1 = 1'} ORDER BY r.created_at DESC
                       LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`, ...(valid ? [rating] : []));
  res.render('admin/reviews', { title: 'Yorumlar', active: 'reviews', reviews, rating: valid ? rating : 0, page, pages });
});

router.post('/yorumlar', (req, res) => {
  if (req.body.action === 'delete') {
    run('DELETE FROM reviews WHERE id = ?', int(req.body, 'id'));
    req.flash('success', 'Yorum silindi.');
  }
  res.redirect(back(req, '/admin/yorumlar'));
});

/* ---------- Kullanıcılar ---------- */
router.get('/kullanicilar', (req, res) => {
  const search = str(req.query, 'q', 100);
  const perPage = 20;
  const where = search ? "(u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\')" : '1 = 1';
  const params = search ? Array(3).fill(likePattern(search)) : [];
  const total = value(`SELECT COUNT(*) FROM users u WHERE ${where}`, ...params);
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, int(req.query, 'page', 1)), pages);
  const users = all(`SELECT u.*, (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
                     (SELECT COALESCE(SUM(total), 0) FROM orders o WHERE o.user_id = u.id AND o.status <> 'cancelled') AS spent
                     FROM users u WHERE ${where} ORDER BY u.created_at DESC, u.id DESC
                     LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`, ...params);
  res.render('admin/users', { title: 'Kullanıcılar', active: 'users', users, search, page, pages });
});

router.post('/kullanicilar', (req, res) => {
  const uid = int(req.body, 'id');
  if (req.body.action === 'toggle_role') {
    if (uid === req.user.id) req.flash('error', 'Kendi yönetici yetkinizi kaldıramazsınız.');
    else {
      run("UPDATE users SET role = CASE role WHEN 'admin' THEN 'customer' ELSE 'admin' END WHERE id = ?", uid);
      req.flash('success', 'Kullanıcının yetkisi güncellendi.');
    }
  }
  res.redirect(back(req, '/admin/kullanicilar'));
});

module.exports = router;
