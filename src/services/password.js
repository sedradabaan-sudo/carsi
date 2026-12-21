// Şifreler düz metin olarak asla saklanmaz: scrypt ile tuzlanmış özet tutulur.
const crypto = require('node:crypto');

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(plain, stored) {
  const [algo, salt, hash] = String(stored || '').split('$');
  if (algo !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(String(plain), salt, expected.length);
  return crypto.timingSafeEqual(expected, actual); // zamanlama saldırılarına karşı sabit süreli karşılaştırma
}

/** En az 8 karakter, en az bir harf ve bir rakam. */
function isStrongPassword(plain) {
  return typeof plain === 'string' && plain.length >= 8 && /\p{L}/u.test(plain) && /\d/.test(plain);
}

module.exports = { hashPassword, verifyPassword, isStrongPassword };
