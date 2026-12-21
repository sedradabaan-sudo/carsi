// Uygulama genelindeki sabit ayarlar.
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

module.exports = {
  APP_NAME: 'Çarşı',
  PORT: Number(process.env.PORT) || 3000,
  IS_PRODUCTION: process.env.NODE_ENV === 'production',
  SESSION_SECRET: process.env.SESSION_SECRET || 'carsi-gelistirme-anahtari-degistirin',

  DB_PATH: process.env.DB_PATH || path.join(ROOT, 'data', 'carsi.db'),
  UPLOAD_DIR: path.join(ROOT, 'public', 'uploads'),

  FREE_SHIPPING_LIMIT: 500,
  SHIPPING_FEE: 49.9,
  MAX_QTY_PER_ITEM: 20,
  RETURN_DAYS: 14,
  PER_PAGE: 12,

  ORDER_STATUSES: {
    pending: 'Beklemede',
    confirmed: 'Onaylandı',
    shipped: 'Kargoda',
    delivered: 'Teslim edildi',
    cancelled: 'İptal edildi',
  },

  // Hangi durumdan hangisine geçilebilir? İptal ve teslim kesin durumlardır.
  ORDER_TRANSITIONS: {
    pending: ['confirmed', 'shipped', 'delivered', 'cancelled'],
    confirmed: ['shipped', 'delivered', 'cancelled'],
    shipped: ['delivered', 'cancelled'],
    delivered: [],
    cancelled: [],
  },

  PAYMENT_METHODS: {
    cash: 'Kapıda nakit ödeme',
    card: 'Kapıda kredi kartı ile ödeme',
  },

  PRODUCT_SORTS: {
    new: ['En yeniler', 'p.created_at DESC, p.id DESC'],
    popular: ['En çok satanlar', 'sold DESC, p.id DESC'],
    rating: ['En yüksek puan', 'avg_rating DESC, review_count DESC, p.id DESC'],
    price_asc: ['Fiyat: Düşükten yükseğe', 'p.price ASC, p.id ASC'],
    price_desc: ['Fiyat: Yüksekten düşüğe', 'p.price DESC, p.id DESC'],
  },

  COUPON_TYPES: { percent: 'Yüzde (%)', fixed: 'Sabit tutar (₺)' },

  // Satıcı bilgileri (yasal sayfalarda kullanılır). Yayına almadan önce gerçek bilgilerle değiştirin.
  SELLER: {
    name: process.env.SELLER_NAME || 'Çarşı E-Ticaret Ltd. Şti.',
    address: process.env.SELLER_ADDRESS || 'Örnek Mah. Çarşı Cad. No: 1, 34000 Kadıköy / İstanbul',
    phone: process.env.SELLER_PHONE || '0850 000 00 00',
    email: process.env.SELLER_EMAIL || 'destek@carsi.test',
    mersis: process.env.SELLER_MERSIS || '0000000000000000',
    tax: process.env.SELLER_TAX || 'Kadıköy V.D. 0000000000',
  },
};
