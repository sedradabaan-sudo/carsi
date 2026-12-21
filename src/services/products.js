// Ürün sorguları: puan, yorum sayısı ve satış adediyle birlikte.
const { all, get, value } = require('../db');

const PRODUCT_SELECT = `
  SELECT p.*, b.name AS brand_name, c.name AS category_name,
         COALESCE(r.avg_rating, 0) AS avg_rating, COALESCE(r.cnt, 0) AS review_count,
         COALESCE(s.sold, 0) AS sold,
         EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id) AS has_variants
  FROM products p
  LEFT JOIN brands b ON b.id = p.brand_id
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN (SELECT product_id, AVG(rating) AS avg_rating, COUNT(*) AS cnt FROM reviews GROUP BY product_id) r
         ON r.product_id = p.id
  LEFT JOIN (SELECT oi.product_id, SUM(oi.qty) AS sold
             FROM order_items oi JOIN orders o ON o.id = oi.order_id AND o.status <> 'cancelled'
             GROUP BY oi.product_id) s
         ON s.product_id = p.id`;

/**
 * where ve orderBy yalnızca kod içinden verilir (kullanıcı girdisi değil);
 * kullanıcı değerleri params ile "?" olarak bağlanır.
 */
function fetchProducts(where, params, orderBy, limit, offset = 0) {
  const sql = `${PRODUCT_SELECT} WHERE ${where} ORDER BY ${orderBy} LIMIT ${Math.max(1, limit | 0)} OFFSET ${Math.max(0, offset | 0)}`;
  return all(sql, ...params);
}

function findProduct(id, onlyActive = true) {
  return get(`${PRODUCT_SELECT} WHERE p.id = ?${onlyActive ? ' AND p.is_active = 1' : ''}`, id);
}

function allCategories() {
  return all('SELECT * FROM categories ORDER BY sort_order, name');
}

function allBrands() {
  return all('SELECT * FROM brands ORDER BY name');
}

/** Kullanıcının favori ürün numaraları (Set). */
function favoriteIds(userId) {
  if (!userId) return new Set();
  return new Set(all('SELECT product_id FROM favorites WHERE user_id = ?', userId).map((r) => r.product_id));
}

/** Kullanıcı bu ürünü teslim alınmış bir siparişte satın aldı mı? (Yorum yazma şartı) */
function userBoughtProduct(userId, productId) {
  return Boolean(value(`SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                        WHERE o.user_id = ? AND oi.product_id = ? AND o.status = 'delivered' LIMIT 1`, userId, productId));
}

/** LIKE araması için % ve _ karakterlerini kaçırır. */
function likePattern(text) {
  return `%${text.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
}

module.exports = { PRODUCT_SELECT, fetchProducts, findProduct, allCategories, allBrands, favoriteIds, userBoughtProduct, likePattern };
