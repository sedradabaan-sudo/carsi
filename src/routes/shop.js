// Mağaza sayfaları: ana sayfa, ürün listesi, ürün detayı, yorumlar, favoriler.
const express = require('express');
const { all, get, run, value } = require('../db');
const { PRODUCT_SORTS, PER_PAGE } = require('../config');
const { str, int, price, safePath } = require('../helpers');
const { PRODUCT_SELECT, fetchProducts, findProduct, allBrands, favoriteIds, userBoughtProduct, likePattern } = require('../services/products');
const { productVariants } = require('../services/variants');
const cart = require('../services/cart');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

/* ---------- Ana sayfa ---------- */
router.get('/', (req, res) => {
  const catCounts = Object.fromEntries(
    all('SELECT category_id, COUNT(*) AS n FROM products WHERE is_active = 1 GROUP BY category_id').map((r) => [r.category_id, r.n]),
  );
  res.render('shop/home', {
    title: '',
    active: 'home',
    featured: fetchProducts('p.is_active = 1 AND p.is_featured = 1', [], 'p.created_at DESC', 8),
    newest: fetchProducts('p.is_active = 1', [], 'p.created_at DESC, p.id DESC', 8),
    deals: fetchProducts('p.is_active = 1 AND p.old_price > p.price', [], '(p.old_price - p.price) / p.old_price DESC', 4),
    maxDeal: value('SELECT COALESCE(MAX(ROUND((old_price - price) / old_price * 100)), 0) FROM products WHERE is_active = 1 AND old_price > price'),
    catCounts,
    favorites: favoriteIds(req.user && req.user.id),
  });
});

/* ---------- Ürün listesi: arama, filtre, sıralama, sayfalama ---------- */
router.get('/urunler', (req, res) => {
  const q = str(req.query, 'q', 100);
  const category = int(req.query, 'category');
  const brand = int(req.query, 'brand');
  const minPrice = price(req.query, 'min');
  const maxPrice = price(req.query, 'max');
  const inStock = Boolean(req.query.stock);
  const deals = Boolean(req.query.deals);
  const sortIn = str(req.query, 'sort', 20);
  const sort = PRODUCT_SORTS[sortIn] ? sortIn : (q ? 'popular' : 'new');

  // Koşullar kod içinde yazılır; kullanıcı değerleri her zaman "?" parametresiyle eklenir.
  const where = ['p.is_active = 1'];
  const params = [];
  if (q) {
    const like = likePattern(q);
    where.push("(p.name LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\' OR b.name LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')");
    params.push(like, like, like, like);
  }
  if (category > 0) { where.push('p.category_id = ?'); params.push(category); }
  if (brand > 0) { where.push('p.brand_id = ?'); params.push(brand); }
  if (minPrice !== null) { where.push('p.price >= ?'); params.push(minPrice); }
  if (maxPrice !== null) { where.push('p.price <= ?'); params.push(maxPrice); }
  if (inStock) where.push('p.stock > 0');
  if (deals) where.push('p.old_price > p.price');
  const whereSql = where.join(' AND ');

  const total = value(`SELECT COUNT(*) FROM products p LEFT JOIN brands b ON b.id = p.brand_id
                       LEFT JOIN categories c ON c.id = p.category_id WHERE ${whereSql}`, ...params);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const page = Math.min(Math.max(1, int(req.query, 'page', 1)), pages);
  const products = total ? fetchProducts(whereSql, params, PRODUCT_SORTS[sort][1], PER_PAGE, (page - 1) * PER_PAGE) : [];

  const cat = res.locals.categories.find((c) => c.id === category);
  const title = q ? `“${q}” için sonuçlar` : (cat ? cat.name : (deals ? 'İndirimli ürünler' : 'Tüm ürünler'));
  const filterQuery = {
    q, category: category || null, brand: brand || null, min: str(req.query, 'min', 20), max: str(req.query, 'max', 20),
    stock: inStock ? 1 : null, deals: deals ? 1 : null, sort,
  };

  res.render('shop/products', {
    title, active: 'products', q, category, brand, sort, inStock, deals, total, page, pages, products,
    cat, filterQuery, brands: allBrands(),
    hasFilters: Boolean(category || brand || minPrice !== null || maxPrice !== null || inStock || deals),
    favorites: favoriteIds(req.user && req.user.id),
  });
});

/* ---------- Ürün detayı ---------- */
function productPage(req, res, reviewErrors = [], reviewForm = null) {
  const id = int(req.params, 'id');
  const product = findProduct(id);
  if (!product) return res.status(404).render('error', { title: 'Ürün bulunamadı', code: 404, message: 'Bu ürün bulunamadı veya artık satışta değil.' });

  const user = req.user;
  const reviews = all(`SELECT r.*, u.name AS user_name FROM reviews r JOIN users u ON u.id = r.user_id
                       WHERE r.product_id = ? ORDER BY r.created_at DESC`, id);
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  reviews.forEach((r) => { dist[r.rating] += 1; });
  const variants = productVariants(id);
  // Seçenekleri renge göre grupla: { 'Siyah': [...], '': [...] }
  const variantGroups = {};
  variants.forEach((v) => { (variantGroups[v.color] = variantGroups[v.color] || []).push(v); });

  return res.render('shop/product', {
    title: product.name,
    active: 'products',
    product,
    reviews,
    dist,
    variants,
    variantGroups,
    similar: product.category_id
      ? fetchProducts('p.is_active = 1 AND p.category_id = ? AND p.id <> ?', [product.category_id, id], 'sold DESC, p.id DESC', 4)
      : [],
    isFav: favoriteIds(user && user.id).has(id),
    favorites: favoriteIds(user && user.id),
    inCart: cart.getProductQty(req, id),
    canReview: Boolean(user && userBoughtProduct(user.id, id)),
    myReview: user ? get('SELECT * FROM reviews WHERE product_id = ? AND user_id = ?', id, user.id) : null,
    reviewErrors,
    reviewForm,
  });
}

router.get('/urun/:id', (req, res) => productPage(req, res));

/* ---------- Değerlendirme yazma / silme ---------- */
router.post('/urun/:id/yorum', requireLogin, (req, res) => {
  const id = int(req.params, 'id');
  if (!findProduct(id)) return res.redirect('/urunler');
  const user = req.user;
  const myReview = get('SELECT id FROM reviews WHERE product_id = ? AND user_id = ?', id, user.id);

  if (req.body.action === 'delete') {
    run('DELETE FROM reviews WHERE product_id = ? AND user_id = ?', id, user.id);
    req.flash('success', 'Değerlendirmeniz silindi.');
    return res.redirect(`/urun/${id}#reviews`);
  }

  const rating = int(req.body, 'rating');
  const comment = str(req.body, 'comment', 1000);
  const errors = [];
  if (!userBoughtProduct(user.id, id)) errors.push('Yalnızca bu ürünü satın alıp teslim alan müşteriler değerlendirme yapabilir.');
  if (rating < 1 || rating > 5) errors.push('Lütfen 1 ile 5 arasında bir puan seçin.');
  if (comment.length < 10) errors.push('Yorumunuz en az 10 karakter olmalıdır.');
  if (errors.length) return productPage(req, res, errors, { rating, comment });

  run(`INSERT INTO reviews (product_id, user_id, rating, comment) VALUES (?, ?, ?, ?)
       ON CONFLICT (product_id, user_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment,
       created_at = datetime('now', '+3 hours')`, id, user.id, rating, comment);
  req.flash('success', myReview ? 'Değerlendirmeniz güncellendi.' : 'Değerlendirmeniz için teşekkürler!');
  return res.redirect(`/urun/${id}#reviews`);
});

/* ---------- Favoriler ---------- */
router.post('/favoriler', (req, res) => {
  const back = safePath(req.body.back) || '/favoriler';
  if (!req.user) {
    req.flash('info', 'Favorilerinizi kaydetmek için lütfen giriş yapın.');
    return res.redirect(`/giris?next=${encodeURIComponent(back)}`);
  }
  const pid = int(req.body, 'product_id');
  if (value('SELECT 1 FROM favorites WHERE user_id = ? AND product_id = ?', req.user.id, pid)) {
    run('DELETE FROM favorites WHERE user_id = ? AND product_id = ?', req.user.id, pid);
    req.flash('success', 'Ürün favorilerinizden çıkarıldı.');
  } else if (value('SELECT 1 FROM products WHERE id = ? AND is_active = 1', pid)) {
    run('INSERT INTO favorites (user_id, product_id) VALUES (?, ?)', req.user.id, pid);
    req.flash('success', 'Ürün favorilerinize eklendi.');
  }
  return res.redirect(back);
});

router.get('/favoriler', requireLogin, (req, res) => {
  const products = all(`${PRODUCT_SELECT} JOIN favorites f ON f.product_id = p.id AND f.user_id = ?
                        WHERE p.is_active = 1 ORDER BY f.created_at DESC`, req.user.id);
  res.render('shop/favorites', { title: 'Favorilerim', active: 'favorites', products, favorites: favoriteIds(req.user.id) });
});

module.exports = router;
