// Ürün görseli yükleme: yalnızca JPG/PNG/WEBP, en fazla 3 MB, rastgele dosya adı.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');
const { UPLOAD_DIR } = require('../config');

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, `${crypto.randomBytes(12).toString('hex')}.${TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, Boolean(TYPES[file.mimetype])),
});

/** Dosyanın gerçekten resim olduğunu ilk baytlarından ("sihirli sayı") kontrol eder. */
function isRealImage(filePath) {
  const b = Buffer.alloc(12);
  const fd = fs.openSync(filePath, 'r');
  fs.readSync(fd, b, 0, 12, 0);
  fs.closeSync(fd);
  const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const webp = b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP';
  return jpg || png || webp;
}

/**
 * Tek görsel alanını işler. Rota içinde çağrılır:
 * const { file, error } = await handleImageUpload(req, res);
 */
function handleImageUpload(req, res) {
  return new Promise((resolve) => {
    upload.single('image')(req, res, (err) => {
      if (err) {
        const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Görsel en fazla 3 MB olabilir.' : 'Görsel yüklenemedi.';
        return resolve({ file: null, error: msg });
      }
      if (!req.file) return resolve({ file: null, error: null });
      if (!isRealImage(req.file.path)) {
        fs.unlink(req.file.path, () => {});
        return resolve({ file: null, error: 'Yalnızca JPG, PNG veya WEBP görseller yüklenebilir.' });
      }
      return resolve({ file: `uploads/${req.file.filename}`, error: null });
    });
  });
}

/** Yalnızca uploads klasöründeki dosyaları siler (örnek görseller korunur). */
function deleteUploaded(image) {
  if (image && /^uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(image)) {
    fs.unlink(path.join(UPLOAD_DIR, path.basename(image)), () => {});
  }
}

module.exports = { handleImageUpload, deleteUploaded };
