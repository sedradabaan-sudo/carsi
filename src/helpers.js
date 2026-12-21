// Görünümlerde ve rotalarda kullanılan küçük yardımcı fonksiyonlar.
const { ORDER_STATUSES } = require('./config');
const { icon } = require('./icons');

/* ---------- Biçimlendirme ---------- */

/** HTML'e güvenli metin (EJS'te <%= %> zaten kaçırır; bu, HTML üreten yardımcılar için). */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const moneyFormat = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1299.9 → "1.299,90 ₺" */
function money(amount) {
  return `${moneyFormat.format(Number(amount) || 0)} ₺`;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/** '2026-12-18 14:05:00' → '18.12.2026 14:05' */
function dateTR(value, withTime = true) {
  if (!value) return '';
  const [d, t = ''] = String(value).split(' ');
  const [y, m, day] = d.split('-');
  return `${day}.${m}.${y}${withTime && t ? ' ' + t.slice(0, 5) : ''}`;
}

/** Şu anki Türkiye saati: 'YYYY-AA-GG SS:DD:ss' */
function nowTR() {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

function statusBadge(status) {
  return `<span class="status status--${escapeHtml(status)}">${escapeHtml(ORDER_STATUSES[status] || status)}</span>`;
}

/** Sipariş durum çizelgesi: Sipariş alındı → Onaylandı → Kargoya verildi → Teslim edildi */
function orderTimeline(status) {
  if (status === 'cancelled') return `<div class="timeline timeline--cancelled">${icon('x', 18)} Bu sipariş iptal edildi.</div>`;
  const steps = { pending: 'Sipariş alındı', confirmed: 'Onaylandı', shipped: 'Kargoya verildi', delivered: 'Teslim edildi' };
  let reached = true;
  let html = '<ol class="timeline">';
  for (const [key, label] of Object.entries(steps)) {
    const cls = `${reached ? 'is-done' : ''}${key === status ? ' is-current' : ''}`.trim();
    html += `<li class="${cls}"><span class="dot">${reached ? icon('check', 14) : ''}</span>${escapeHtml(label)}</li>`;
    if (key === status) reached = false;
  }
  return `${html}</ol>`;
}

function stars(rating, count = null) {
  const r = Number(rating) || 0;
  const label = r.toFixed(1).replace('.', ',');
  let html = `<span class="stars" style="--rating:${r.toFixed(2)}" role="img" aria-label="Puan: ${label} / 5">★★★★★</span>`;
  if (count !== null) html += ` <span class="muted small">(${Number(count)})</span>`;
  return html;
}

function discountPercent(p) {
  const old = Number(p.old_price) || 0;
  const price = Number(p.price);
  return old > price && old > 0 ? Math.round(((old - price) / old) * 100) : 0;
}

function productImage(image) {
  return '/' + (image || 'img/placeholder.svg');
}

/* ---------- URL ---------- */

/** url('/urunler', { category: 2 }) → '/urunler?category=2' (boş değerler atlanır) */
function url(path = '/', query = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== null && v !== undefined && v !== '' && v !== false && v !== 0) params.append(k, v);
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Yalnızca site içi göreli yolları kabul eder (açık yönlendirme saldırısını engeller). */
function safePath(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')
      || path.includes('\\') || /[\x00-\x1f]/.test(path)) {
    return null;
  }
  return path;
}

/** Sayfa numaraları (bileşen olarak kullanılır). */
function pagination(page, pages, path, query = {}) {
  if (pages <= 1) return '';
  const link = (n) => escapeHtml(url(path, { ...query, page: n }));
  let html = '<nav class="pagination" aria-label="Sayfalar">';
  if (page > 1) html += `<a href="${link(page - 1)}" aria-label="Önceki">‹</a>`;
  for (let i = 1; i <= pages; i++) {
    if (i !== 1 && i !== pages && Math.abs(i - page) > 2) {
      if (i === 2 || i === pages - 1) html += '<span class="gap">…</span>';
      continue;
    }
    html += i === page ? `<span class="current" aria-current="page">${i}</span>` : `<a href="${link(i)}">${i}</a>`;
  }
  if (page < pages) html += `<a href="${link(page + 1)}" aria-label="Sonraki">›</a>`;
  return html + '</nav>';
}

/* ---------- Form girdileri ---------- */
// İstemciden gelen her değer şüphelidir: tür, uzunluk ve biçim burada kontrol edilir.

function str(src, key, max = 1000) {
  const v = src ? src[key] : undefined;
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function int(src, key, def = 0) {
  const v = src ? src[key] : undefined;
  if (typeof v === 'number' && Number.isInteger(v)) return v;
  if (typeof v === 'string' && /^-?\d{1,9}$/.test(v.trim())) return parseInt(v, 10);
  return def;
}

/** "1.299,90", "1299.90" veya "1.000" (bin) → sayı; geçersizse null */
function price(src, key) {
  let v = str(src, key, 20).replace(/\s/g, '');
  if (v === '') return null;
  if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(v)) return null;
  return round2(parseFloat(v));
}

function normalizePhone(phone) {
  return String(phone || '').replace(/\D+/g, '');
}

/** Türkiye cep telefonu: 05xx xxx xx xx */
function validPhone(phone) {
  return /^0?5\d{9}$/.test(normalizePhone(phone));
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 190;
}

module.exports = {
  escapeHtml, money, round2, dateTR, nowTR, statusBadge, orderTimeline, stars, discountPercent, productImage,
  url, safePath, pagination, str, int, price, normalizePhone, validPhone, validEmail,
};
