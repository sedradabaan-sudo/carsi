// Yasal sayfalar: /sayfa/kvkk, /sayfa/mesafeli-satis?order=5 ...
const express = require('express');
const { get } = require('../db');
const { int } = require('../helpers');
const { LEGAL_DOCS, legalBody, ctxFromOrder } = require('../services/legal');
const { orderItems } = require('../services/orders');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

router.get('/sayfa/:slug', (req, res, next) => {
  const { slug } = req.params;
  if (!Object.hasOwn(LEGAL_DOCS, slug)) return next(); // 404

  const orderId = int(req.query, 'order');
  const forOrder = orderId > 0 && ['mesafeli-satis', 'on-bilgilendirme'].includes(slug);
  // Bir siparişe ait sözleşme yalnızca sipariş sahibine veya yöneticiye gösterilir.
  if (forOrder && !req.user) return requireLogin(req, res, next);
  let ctx = null;
  if (forOrder) {
    const order = get('SELECT o.*, u.email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?', orderId);
    if (!order || (order.user_id !== req.user.id && req.user.role !== 'admin')) return next();
    ctx = ctxFromOrder(order, orderItems(orderId), order.email);
  }
  return res.render('shop/legal', { title: LEGAL_DOCS[slug], active: '', slug, ctx, body: legalBody(slug, ctx) });
});

module.exports = router;
