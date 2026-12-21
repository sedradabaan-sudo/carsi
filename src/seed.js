// Örnek veriler: veritabanı boşsa (hiç kullanıcı yoksa) bir kez yüklenir.
const crypto = require('node:crypto');
const { run, get, value, transaction } = require('./db');
const { hashPassword } = require('./services/password');
const { variantLabel } = require('./services/variants');

const ago = (days) => `datetime('now', '+3 hours', '-${days} days')`;

const categories = [
  ['Elektronik', '📱'], ['Moda', '👕'], ['Ev & Yaşam', '🛋️'],
  ['Spor & Outdoor', '⚽'], ['Kozmetik', '💄'], ['Kitap & Hobi', '📚'],
];
const brands = ['Nova', 'Atlas', 'Lale', 'Pera', 'Kuzey', 'Ege', 'Toros'];

// [kategori, marka, ad, açıklama, fiyat, eski fiyat, stok, öne çıkan, kaç gün önce]
const products = [
  [1, 1, 'Akıllı Telefon X12 128 GB', '6,5 inç AMOLED ekran, 50 MP üçlü kamera ve 5000 mAh batarya. Hızlı şarj desteği ve iki yıl garanti ile.', 18999, 21499, 15, 1, 20],
  [1, 1, 'Kablosuz Kulaklık Pro', 'Aktif gürültü engelleme, 30 saate kadar pil ömrü ve suya dayanıklı şarj kutusu.', 1499.9, 1899.9, 40, 1, 18],
  [1, 2, 'Akıllı Saat Fit 3', "Nabız, uyku ve adım takibi; 100'den fazla spor modu ve 10 gün pil ömrü.", 2799, null, 25, 0, 15],
  [1, 2, 'Dizüstü Bilgisayar 15,6"', '16 GB RAM, 512 GB SSD ve Full HD ekran. İş ve okul için hafif ve güçlü.', 32499, 34999, 8, 1, 12],
  [1, 5, 'Bluetooth Hoparlör Mini', 'Cep boyutunda güçlü ses, 12 saat pil ömrü ve IPX7 su geçirmezlik.', 899.9, null, 0, 0, 30],
  [2, 3, 'Pamuklu Basic Tişört', '%100 pamuk, nefes alan kumaş. Günlük kullanım için rahat kesim.', 249.9, 299.9, 0, 0, 9],
  [2, 3, 'Slim Fit Kot Pantolon', 'Esnek denim kumaş, modern slim fit kesim ve beş cep tasarımı.', 749.9, null, 0, 1, 8],
  [2, 5, 'Kapüşonlu Kışlık Mont', 'Su itici dış yüzey, ayarlanabilir kapüşon ve sıcak tutan astar. Soğuk günlerin vazgeçilmezi.', 2199, 2899, 0, 0, 7],
  [2, 4, 'Günlük Sneaker', 'Hafif taban, ortopedik iç taban ve nefes alan file yüzey.', 1299, null, 0, 0, 6],
  [3, 6, 'Seramik Kahve Fincanı Seti', '6 kişilik el yapımı seramik fincan ve tabak seti. Bulaşık makinesinde yıkanabilir.', 449.9, null, 50, 0, 5],
  [3, 6, 'Pamuk Nevresim Takımı', 'Çift kişilik, %100 pamuk ranforce nevresim takımı. Yumuşak ve uzun ömürlü.', 1149, 1399, 22, 1, 4],
  [3, 2, 'LED Masa Lambası', '3 renk tonu, 5 parlaklık seviyesi ve USB şarj çıkışı.', 389.9, null, 45, 0, 3],
  [4, 7, 'Yoga Matı 6 mm', 'Kaymaz yüzey, taşıma askısı dahil. Yoga ve pilates için ideal.', 349.9, 429.9, 70, 0, 11],
  [4, 7, 'Futbol Topu No:5', 'Dikişsiz yüzey, maç ve antrenman için dayanıklı top.', 299.9, null, 55, 0, 10],
  [4, 5, 'Kamp Çadırı 3 Kişilik', 'Kolay kurulum, su geçirmez çift katman ve sineklikli kapı.', 2499, null, 12, 1, 2],
  [5, 4, 'Nemlendirici Yüz Kremi', 'Hyaluronik asit içeren, tüm cilt tipleri için hafif formül. 50 ml.', 279.9, 329.9, 80, 0, 14],
  [5, 4, 'Çiçeksi Parfüm 100 ml', 'Yasemin ve bergamot notalarıyla kalıcı ve ferah bir koku.', 1199, null, 30, 0, 13],
  [6, 6, 'Roman Seti (5 Kitap)', 'Türk ve dünya edebiyatından seçilmiş beş klasik roman bir arada.', 599.9, 749.9, 40, 1, 1],
  [6, 7, 'Puzzle 1000 Parça', 'İstanbul manzaralı, kalın kartondan 1000 parça yapboz.', 279.9, null, 33, 0, 16],
  [6, 3, 'Suluboya Seti 24 Renk', 'Fırça ve palet dahil, profesyonel kalitede 24 renk suluboya.', 219.9, null, 3, 0, 0],
  [1, 1, 'Tablet 11" 128 GB', '11 inç yüksek çözünürlüklü ekran, kalem desteği ve gün boyu süren batarya. Ders ve çizim için ideal.', 9999, 11499, 18, 1, 6],
  [1, 2, 'Kablosuz Mouse', 'Sessiz tıklama, 1600 DPI hassasiyet ve tek pille 12 aya kadar kullanım.', 349.9, 449.9, 60, 0, 9],
  [1, 5, 'Powerbank 20.000 mAh', 'Üç cihazı aynı anda şarj eder; 22,5 W hızlı şarj ve dijital şarj göstergesi.', 899, null, 35, 0, 4],
  [1, 1, 'Retro Dijital Fotoğraf Makinesi', '24 MP sensör, sabit lens ve klasik tasarım. Seyahat ve sokak fotoğrafçılığı için.', 15999, null, 6, 0, 3],
  [2, 4, 'Deri Sırt Çantası', 'Hakiki deri, 15,6 inç laptop bölmesi ve ayarlanabilir askılar. Her gün kullanım için şık ve dayanıklı.', 1899, 2299, 14, 1, 5],
  [2, 3, 'Güneş Gözlüğü UV400', 'Şeffaf çerçeve, kahverengi polarize cam ve %100 UV koruması. Kılıfı ile birlikte.', 649.9, null, 28, 0, 8],
  [2, 2, 'Klasik Kol Saati', 'Paslanmaz çelik kasa, hakiki deri kordon ve 3 ATM suya dayanıklılık.', 2499, 2999, 11, 1, 7],
  [2, 3, 'Örgü Kazak', 'Yumuşak yün karışımı, oversize kesim. Kış günleri için sıcak tutan örgü kazak.', 899.9, 1099.9, 0, 0, 2],
  [3, 6, 'Kokulu Mum Vanilya', 'Doğal soya mumu, 40 saate kadar yanma süresi. Vanilya ve sandal ağacı kokulu.', 199.9, null, 90, 0, 6],
  [3, 6, 'Salon Bitkisi Seti (3 Adet)', 'Bakımı kolay üç salon bitkisi, seramik saksıları ile birlikte kapınıza gelir.', 749, 899, 15, 0, 5],
  [3, 2, 'French Press 600 ml', 'Isıya dayanıklı borosilikat cam ve paslanmaz çelik filtre. Kahve ve çay için.', 329.9, null, 40, 0, 10],
  [4, 7, 'Ayarlanabilir Dambıl Seti 20 kg', 'Plakaları değiştirilebilir iki dambıl; evde antrenman için kaymaz tutma yeri.', 1599, 1899, 20, 1, 4],
  [4, 5, 'Çelik Termos Matara 750 ml', 'Çift duvarlı paslanmaz çelik; içecekleri 24 saat soğuk, 12 saat sıcak tutar.', 299.9, null, 75, 0, 12],
  [5, 4, 'C Vitamini Serum 30 ml', 'Cilt tonunu eşitlemeye yardımcı, hafif dokulu aydınlatıcı serum.', 399.9, 469.9, 55, 0, 3],
  [5, 4, 'Mat Ruj Seti (3 Renk)', 'Gün boyu kalıcı, kurutmayan mat formül. Nude, gül ve kiremit tonları.', 449.9, null, 42, 0, 9],
  [6, 6, 'Spiralli Defter Seti A5', 'Üç adet çizgisiz spiralli defter, 100 g/m² kâğıt ve sert kapak.', 149.9, null, 120, 0, 11],
  [6, 7, 'Akustik Gitar 4/4', 'Ladin ön kapak, yumuşak teller ve taşıma çantası. Yeni başlayanlar için.', 3499, 3999, 9, 1, 3],
  [6, 7, 'Ahşap Satranç Takımı', 'El yapımı ahşap tahta ve taşlar, katlanabilir kutu. 40 x 40 cm.', 799.9, null, 16, 0, 13],
];

// [ürün no, beden, renk, stok]
const variants = [
  ...['S', 'M', 'L', 'XL'].flatMap((s, i) => [[6, s, 'Beyaz', [15, 20, 15, 10][i]], [6, s, 'Siyah', [15, 20, 15, 10][i]]]),
  [7, '28', '', 10], [7, '30', '', 15], [7, '32', '', 15], [7, '34', '', 12], [7, '36', '', 8],
  [8, 'S', '', 4], [8, 'M', '', 6], [8, 'L', '', 5], [8, 'XL', '', 3],
  [9, '39', '', 5], [9, '40', '', 7], [9, '41', '', 8], [9, '42', '', 7], [9, '43', '', 5], [9, '44', '', 0],
  [28, 'S', 'Kahverengi', 6], [28, 'M', 'Kahverengi', 9], [28, 'L', 'Kahverengi', 7], [28, 'XL', 'Kahverengi', 0],
];

function seedIfEmpty() {
  if (value('SELECT COUNT(*) FROM users') > 0) return false;

  transaction(() => {
    categories.forEach(([name, icon], i) =>
      run('INSERT INTO categories (name, icon, sort_order, image) VALUES (?, ?, ?, ?)', name, icon, i + 1, `img/categories/c${i + 1}.jpg`));
    brands.forEach((name) => run('INSERT INTO brands (name) VALUES (?)', name));

    products.forEach(([cat, brand, name, desc, price, old, stock, featured, days], i) => {
      const image = `img/products/p${String(i + 1).padStart(2, '0')}.jpg`;
      run(`INSERT INTO products (category_id, brand_id, name, description, price, old_price, stock, image, is_featured, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ${ago(days)})`, cat, brand, name, desc, price, old, stock, image, featured);
    });
    variants.forEach(([pid, size, color, stock], i) =>
      run('INSERT INTO product_variants (product_id, size, color, stock, sort_order) VALUES (?, ?, ?, ?, ?)', pid, size, color, stock, i));
    run('UPDATE products SET stock = (SELECT SUM(stock) FROM product_variants v WHERE v.product_id = products.id) WHERE id IN (6, 7, 8, 9, 28)');

    run("INSERT INTO coupons (code, type, value, min_subtotal, max_uses, once_per_user, expires_at) VALUES ('HOSGELDIN10', 'percent', 10, 0, NULL, 1, NULL)");
    run(`INSERT INTO coupons (code, type, value, min_subtotal, max_uses, once_per_user, expires_at)
         VALUES ('KARGO50', 'fixed', 50, 300, 500, 0, datetime('now', '+3 hours', '+90 days'))`);

    const users = {
      admin: ['Yönetici', 'admin@carsi.test', 'Admin123!', null, null, null, 'admin'],
      demo: ['Demo Müşteri', 'musteri@carsi.test', 'Musteri123!', '05321234567', 'İstanbul', 'Caferağa Mah. Moda Cad. No:12 D:3, Kadıköy', 'customer'],
      ayse: ['Ayşe Yılmaz', 'ayse@carsi.test', crypto.randomBytes(12).toString('hex'), '05331112233', 'Ankara', 'Kızılay Mah. 5. Sok. No:8, Çankaya', 'customer'],
      mehmet: ['Mehmet Demir', 'mehmet@carsi.test', crypto.randomBytes(12).toString('hex'), '05442223344', 'İzmir', 'Alsancak Mah. 1453 Sok. No:4, Konak', 'customer'],
    };
    const ids = {};
    for (const [key, [name, email, pass, phone, city, address, role]] of Object.entries(users)) {
      ids[key] = run(`INSERT INTO users (name, email, password_hash, phone, city, address, role, created_at)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ${ago(40)})`, name, email, hashPassword(pass), phone, city, address, role).lastInsertRowid;
    }

    // items: [ürün, adet, beden?, renk?]
    const makeOrder = (userKey, items, status, days, payment = 'cash') => {
      let subtotal = 0;
      const lines = items.map(([pid, qty, size, color]) => {
        const p = get('SELECT name, price FROM products WHERE id = ?', pid);
        const v = size !== undefined ? get('SELECT * FROM product_variants WHERE product_id = ? AND size = ? AND color = ?', pid, size, color || '') : null;
        subtotal += p.price * qty;
        return [pid, p.name, v ? v.id : null, v ? variantLabel(v) : null, p.price, qty];
      });
      const shipping = subtotal >= 500 ? 0 : 49.9;
      const [name, , , phone, city, address] = users[userKey];
      const orderId = run(`INSERT INTO orders (user_id, full_name, phone, city, address, payment_method, status, subtotal, shipping_fee, total, created_at, terms_accepted_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${ago(days)}, ${ago(days)})`,
      ids[userKey], name, phone, city, address, payment, status, subtotal, shipping, Math.round((subtotal + shipping) * 100) / 100).lastInsertRowid;
      lines.forEach((l) => run('INSERT INTO order_items (order_id, product_id, product_name, variant_id, variant_label, unit_price, qty) VALUES (?, ?, ?, ?, ?, ?, ?)', orderId, ...l));
    };
    makeOrder('ayse', [[1, 1], [2, 1], [16, 2]], 'delivered', 25, 'card');
    makeOrder('mehmet', [[2, 1], [4, 1], [15, 1], [18, 1]], 'delivered', 22);
    makeOrder('demo', [[2, 1], [7, 1, '32']], 'delivered', 10);
    makeOrder('demo', [[13, 2]], 'shipped', 2, 'card');
    makeOrder('demo', [[10, 1]], 'pending', 0);
    makeOrder('ayse', [[6, 3, 'M', 'Siyah'], [9, 1, '42']], 'confirmed', 1);
    makeOrder('ayse', [[25, 1], [29, 2]], 'delivered', 4, 'card');
    makeOrder('mehmet', [[37, 1], [33, 1]], 'delivered', 3);

    const reviews = [
      [1, 'ayse', 5, 'Kamerası gerçekten çok iyi, pil bir günü rahatlıkla çıkarıyor.', 20],
      [2, 'ayse', 4, 'Ses kalitesi harika, gürültü engelleme beklediğimden iyi.', 19],
      [16, 'ayse', 5, 'Cildimi kurutmadı, kokusu da çok hafif. Tekrar alırım.', 18],
      [2, 'mehmet', 5, 'Fiyat/performans ürünü, kesinlikle tavsiye ederim.', 17],
      [4, 'mehmet', 4, 'Hızlı ve sessiz çalışıyor. Ekran parlaklığı biraz daha iyi olabilirdi.', 16],
      [15, 'mehmet', 5, 'Kurulumu 10 dakika sürdü, yağmurda hiç su almadı.', 15],
      [18, 'mehmet', 4, 'Kitapların baskı kalitesi güzel, paketleme özenliydi.', 15],
      [7, 'demo', 5, 'Kalıbı tam oldu, kumaşı esnek ve rahat.', 6],
      [25, 'ayse', 5, 'Deri kalitesi çok iyi, laptop rahatça sığıyor.', 3],
      [37, 'mehmet', 4, 'Yeni başlayan biri için sesi gayet güzel, çantası da kaliteli.', 2],
    ];
    reviews.forEach(([pid, userKey, rating, comment, days]) =>
      run(`INSERT INTO reviews (product_id, user_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ${ago(days)})`, pid, ids[userKey], rating, comment));

    [4, 15, 17].forEach((pid) => run('INSERT INTO favorites (user_id, product_id) VALUES (?, ?)', ids.demo, pid));
  });
  return true;
}

module.exports = { seedIfEmpty };
