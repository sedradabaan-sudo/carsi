// Güvenlik ara katmanları: HTTP başlıkları ve CSRF koruması.
const crypto = require('node:crypto');

/** Tarayıcıya güvenlik başlıkları gönderir. */
function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; form-action 'self'; frame-ancestors 'self'; base-uri 'self'");
  next();
}

/** Oturuma özel CSRF belirteci (formlarda gizli alan olarak gönderilir). */
function csrfToken(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
  return req.session.csrf;
}

function csrfValid(req) {
  const sent = req.body && typeof req.body._csrf === 'string' ? req.body._csrf : '';
  const expected = req.session.csrf || '';
  return sent.length === expected.length && sent.length > 0
    && crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected));
}

/**
 * Her POST isteğinde belirteci doğrular. Başka bir siteden gönderilen sahte
 * formlar (CSRF saldırısı) bu sayede reddedilir. Dosya yüklemeli formlar
 * (multipart) dosya okunduktan sonra rotada ayrıca kontrol edilir.
 */
function csrfProtection(req, res, next) {
  if (req.method !== 'POST' || req.is('multipart/form-data')) return next();
  if (csrfValid(req)) return next();
  req.flash('error', 'Oturumunuzun süresi doldu veya form geçersiz. Lütfen tekrar deneyin.');
  return res.redirect(req.get('Referer') && req.get('Referer').startsWith(`${req.protocol}://${req.get('host')}/`) ? req.get('Referer') : '/');
}

module.exports = { securityHeaders, csrfToken, csrfValid, csrfProtection };
