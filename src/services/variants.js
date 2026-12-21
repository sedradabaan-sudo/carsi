// Ürün seçenekleri (beden / renk) ve stok işlemleri.
// Seçeneği olan bir ürünün stoğu her zaman seçenek stoklarının toplamıdır.
const { all, get, run, value } = require('../db');

/** { size: 'M', color: 'Siyah' } → "Siyah · Beden M" */
function variantLabel(v) {
  const parts = [];
  if (String(v.color || '').trim()) parts.push(v.color.trim());
  if (String(v.size || '').trim()) parts.push(`Beden ${v.size.trim()}`);
  return parts.join(' · ');
}

function productVariants(productId) {
  return all('SELECT * FROM product_variants WHERE product_id = ? ORDER BY sort_order, id', productId);
}

function hasVariants(productId) {
  return Boolean(value('SELECT 1 FROM product_variants WHERE product_id = ? LIMIT 1', productId));
}

/** Seçenekli ürünün toplam stoğunu yeniden hesaplar. */
function syncProductStock(productId) {
  run(`UPDATE products SET stock = (SELECT COALESCE(SUM(stock), 0) FROM product_variants WHERE product_id = products.id)
       WHERE id = ? AND EXISTS (SELECT 1 FROM product_variants WHERE product_id = products.id)`, productId);
}

/** Sipariş verilince stoğu düşer (işlem/transaction içinde çağrılır). */
function stockTake(productId, variantId, qty) {
  if (variantId) run('UPDATE product_variants SET stock = stock - ? WHERE id = ? AND product_id = ?', qty, variantId, productId);
  run('UPDATE products SET stock = stock - ? WHERE id = ?', qty, productId);
}

/** İptalde stoğu geri ekler. Seçenek silinmişse toplam bozulmasın diye eklenmez. */
function stockReturn(productId, variantId, qty) {
  if (variantId) {
    const r = run('UPDATE product_variants SET stock = stock + ? WHERE id = ? AND product_id = ?', qty, variantId, productId);
    if (r.changes > 0) syncProductStock(productId);
    return;
  }
  if (!hasVariants(productId)) run('UPDATE products SET stock = stock + ? WHERE id = ?', qty, productId);
}

function findVariant(variantId, productId) {
  return get('SELECT * FROM product_variants WHERE id = ? AND product_id = ?', variantId, productId);
}

module.exports = { variantLabel, productVariants, hasVariants, syncProductStock, stockTake, stockReturn, findVariant };
