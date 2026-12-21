// Tek seferlik bildirim mesajları (flash) ve tüm görünümlerin ortak değişkenleri.
const config = require('../config');
const helpers = require('../helpers');
const { icon } = require('../icons');
const { allCategories, favoriteIds } = require('../services/products');
const cart = require('../services/cart');
const { csrfToken } = require('./security');
const { LEGAL_DOCS, legalUrl } = require('../services/legal');

/** req.flash('success', 'Kaydedildi') → bir sonraki sayfada bir kez gösterilir. */
function flash(req, res, next) {
  req.flash = (type, message) => {
    req.session.flash = [...(req.session.flash || []), [type, message]];
  };
  next();
}

/** Görünümlerde kullanılan değişkenler ve yardımcılar. */
function viewLocals(req, res, next) {
  // Mesajlar yalnızca bir sayfa gerçekten çizildiğinde tüketilir (yönlendirmelerde kaybolmaz).
  Object.defineProperty(res.locals, 'flashes', {
    enumerable: true, // Express görünüm değişkenlerini kopyalarken yalnızca görünür alanları alır
    get() {
      const list = req.session.flash || [];
      delete req.session.flash;
      return list;
    },
  });
  Object.assign(res.locals, helpers, {
    icon,
    config,
    title: '',
    active: '',
    favorites: favoriteIds(req.user && req.user.id),
    user: req.user,
    isAdmin: Boolean(req.user && req.user.role === 'admin'),
    csrf: csrfToken(req),
    currentUrl: req.originalUrl,
    query: req.query,
    categories: allCategories(),
    cartCount: cart.count(req),
    LEGAL_DOCS,
    legalUrl,
  });
  next();
}

module.exports = { flash, viewLocals };
