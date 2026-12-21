// Yasal metinler (6502 sayılı Kanun, Mesafeli Sözleşmeler Yönetmeliği, 6698 sayılı KVKK).
// Bunlar örnek şablonlardır: yayına almadan önce bir hukukçuya kontrol ettirin ve
// config.js içindeki SELLER bilgilerini doldurun.
const { SELLER, APP_NAME, RETURN_DAYS, PAYMENT_METHODS } = require('../config');
const { escapeHtml: h, money, dateTR } = require('../helpers');

const LEGAL_DOCS = {
  iletisim: 'İletişim ve Satıcı Bilgileri',
  uyelik: 'Üyelik Sözleşmesi',
  kvkk: 'KVKK Aydınlatma Metni',
  gizlilik: 'Gizlilik ve Çerez Politikası',
  'on-bilgilendirme': 'Ön Bilgilendirme Formu',
  'mesafeli-satis': 'Mesafeli Satış Sözleşmesi',
  iade: 'İptal, Cayma ve İade Koşulları',
};

const legalUrl = (slug, order) => `/sayfa/${slug}${order ? `?order=${order}` : ''}`;

function sellerTable() {
  const rows = [['Unvan', SELLER.name], ['Adres', SELLER.address], ['Telefon', SELLER.phone],
    ['E-posta', SELLER.email], ['MERSİS no', SELLER.mersis], ['Vergi dairesi / no', SELLER.tax]];
  return `<table class="legal-table"><tbody>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${h(v)}</td></tr>`).join('')}</tbody></table>`;
}

/** Sipariş veya sepet bilgisinden alıcı + ürün tablosu. */
function orderBlock(ctx) {
  if (!ctx) {
    return '<p class="muted">Alıcı bilgileri, ürünler ve ödenecek toplam tutar sipariş sırasında bu forma eklenir ve sipariş onayından önce alıcıya gösterilir.</p>';
  }
  let html = '<h3>Alıcı</h3><table class="legal-table"><tbody>'
    + `<tr><th>Ad soyad</th><td>${h(ctx.name)}</td></tr>`
    + (ctx.email ? `<tr><th>E-posta</th><td>${h(ctx.email)}</td></tr>` : '')
    + `<tr><th>Telefon</th><td>${h(ctx.phone || '—')}</td></tr>`
    + `<tr><th>Teslimat adresi</th><td>${h(`${ctx.address || ''} ${ctx.city || ''}`.trim() || '—')}</td></tr>`
    + '</tbody></table>';
  html += '<h3>Sözleşme konusu ürünler</h3><table class="legal-table"><thead><tr><th>Ürün</th><th class="num">Adet</th><th class="num">Birim fiyat</th><th class="num">Tutar</th></tr></thead><tbody>';
  for (const it of ctx.items) {
    html += `<tr><td>${h(it.name)}${it.label ? ` <span class="muted">(${h(it.label)})</span>` : ''}</td>`
      + `<td class="num">${it.qty}</td><td class="num">${money(it.unit)}</td><td class="num">${money(it.unit * it.qty)}</td></tr>`;
  }
  html += '</tbody><tfoot>'
    + `<tr><td colspan="3">Ara toplam (KDV dahil)</td><td class="num">${money(ctx.subtotal)}</td></tr>`
    + (ctx.discount > 0 ? `<tr><td colspan="3">Kupon indirimi</td><td class="num">−${money(ctx.discount)}</td></tr>` : '')
    + `<tr><td colspan="3">Kargo ücreti</td><td class="num">${ctx.shipping > 0 ? money(ctx.shipping) : 'Ücretsiz'}</td></tr>`
    + `<tr><th colspan="3">Toplam (KDV dahil)</th><th class="num">${money(ctx.total)}</th></tr></tfoot></table>`;
  html += `<p><strong>Ödeme şekli:</strong> ${h(ctx.payment)} (kapıda ödeme). <strong>Teslimat:</strong> Sipariş onayından itibaren en geç 30 gün içinde; genellikle 1–3 iş günü içinde kargoya verilir.</p>`;
  if (ctx.orderId) html += `<p class="muted">Sipariş no: #${ctx.orderId} · Tarih: ${h(dateTR(ctx.date))}</p>`;
  return html;
}

function ctxFromCart(items, totals, buyer, payment) {
  return {
    name: buyer.full_name, phone: buyer.phone, address: buyer.address, city: buyer.city, email: buyer.email,
    items: items.map((i) => ({ name: i.name, label: i.variant_label, qty: i.qty, unit: i.price })),
    subtotal: totals.subtotal, discount: totals.discount, shipping: totals.shipping, total: totals.total,
    payment: PAYMENT_METHODS[payment] || PAYMENT_METHODS.cash,
  };
}

function ctxFromOrder(order, items, email) {
  return {
    name: order.full_name, phone: order.phone, address: order.address, city: order.city, email,
    items: items.map((i) => ({ name: i.product_name, label: i.variant_label, qty: i.qty, unit: i.unit_price })),
    subtotal: order.subtotal, discount: order.discount, shipping: order.shipping_fee, total: order.total,
    payment: PAYMENT_METHODS[order.payment_method] || '', date: order.created_at, orderId: order.id,
  };
}

function withdrawalText() {
  return `<p>Alıcı, ürünü teslim aldığı tarihten itibaren <strong>${RETURN_DAYS} gün</strong> içinde hiçbir gerekçe göstermeksizin ve cezai şart ödemeksizin sözleşmeden cayma hakkına sahiptir. Cayma hakkını kullanmak için bu süre içinde satıcıya e-posta (${h(SELLER.email)}) veya telefonla (${h(SELLER.phone)}) açık bir bildirimde bulunmak yeterlidir.</p>`
    + '<p>Cayma bildiriminin satıcıya ulaşmasından itibaren <strong>14 gün</strong> içinde ürün bedeli ve teslimat masrafları dahil tüm ödemeler alıcıya iade edilir. Alıcı, cayma bildiriminden itibaren 10 gün içinde ürünü satıcıya geri gönderir; anlaşmalı kargo ile yapılan iadelerde kargo ücreti satıcıya aittir.</p>'
    + '<p>Mesafeli Sözleşmeler Yönetmeliği md. 15 uyarınca şu ürünlerde cayma hakkı kullanılamaz: alıcının isteğine göre kişiselleştirilen ürünler; teslimattan sonra ambalajı açılmış olup sağlık ve hijyen açısından iadesi uygun olmayan ürünler (ör. ambalajı açılmış kozmetik ürünler); çabuk bozulabilen ürünler; teslimattan sonra başka ürünlerle karışan ve doğası gereği ayrıştırılamayan ürünler.</p>';
}

/** Belgenin HTML gövdesi. */
function legalBody(slug, ctx = null) {
  const S = SELLER;
  switch (slug) {
    case 'iletisim':
      return `<p>${APP_NAME}, aşağıda bilgileri yer alan satıcı tarafından işletilmektedir. Soru, öneri ve şikâyetleriniz için bize her zaman ulaşabilirsiniz.</p>${sellerTable()}`
        + '<p>Şikâyetlerinizi ayrıca ikametgâhınızın bulunduğu yerdeki Tüketici Hakem Heyetine veya Tüketici Mahkemesine iletebilirsiniz.</p>';

    case 'uyelik':
      return `<h2>1. Taraflar</h2><p>Bu sözleşme, ${h(S.name)} (“Çarşı”) ile ${APP_NAME} internet sitesine üye olan kişi (“Üye”) arasında, üyelik formunun onaylanmasıyla elektronik ortamda kurulmuştur.</p>`
        + '<h2>2. Konu</h2><p>Sözleşmenin konusu, Üyenin siteden yararlanma koşullarının ve tarafların hak ve yükümlülüklerinin belirlenmesidir.</p>'
        + '<h2>3. Üyenin yükümlülükleri</h2><ul><li>Üye, kayıt sırasında verdiği bilgilerin doğru ve güncel olduğunu kabul eder.</li>'
        + '<li>Üye, şifresinin gizliliğinden sorumludur; hesabında yapılan işlemlerden kendisi sorumlu tutulur.</li>'
        + '<li>Üye, siteyi hukuka ve genel ahlaka aykırı amaçlarla kullanmayacağını, sistemin işleyişini bozacak girişimlerde bulunmayacağını kabul eder.</li>'
        + '<li>Ürün değerlendirmelerinde hakaret, kişisel veri veya reklam içeren içerikler yayımlanmaz; Çarşı bu içerikleri kaldırabilir.</li></ul>'
        + `<h2>4. Çarşı’nın hak ve yükümlülükleri</h2><p>Çarşı, sitede sunulan ürün, fiyat ve kampanyaları önceden bildirmeksizin değiştirebilir. Sözleşmeye aykırı davranan üyelerin hesabını askıya alabilir veya kapatabilir. Üyenin kişisel verileri <a href="${legalUrl('kvkk')}">KVKK Aydınlatma Metni</a> kapsamında işlenir.</p>`
        + `<h2>5. Sözleşmenin sona ermesi</h2><p>Üye dilediği zaman ${h(S.email)} adresine yazarak üyeliğini sonlandırabilir. Yasal saklama yükümlülüğü bulunan sipariş kayıtları, ilgili süre boyunca saklanır.</p>`
        + '<h2>6. Uyuşmazlıklar</h2><p>Bu sözleşmeden doğan uyuşmazlıklarda Türk hukuku uygulanır; Tüketici Hakem Heyetleri ve Tüketici Mahkemeleri yetkilidir.</p>';

    case 'kvkk':
      return `<p>6698 sayılı Kişisel Verilerin Korunması Kanunu (“KVKK”) uyarınca, veri sorumlusu sıfatıyla ${h(S.name)} olarak kişisel verilerinizi aşağıda açıklanan kapsamda işliyoruz.</p>`
        + '<h2>İşlenen kişisel veriler</h2><ul><li><strong>Kimlik ve iletişim:</strong> ad soyad, e-posta, telefon, teslimat adresi.</li>'
        + '<li><strong>Müşteri işlem:</strong> sipariş, sepet, favori ve değerlendirme bilgileri.</li>'
        + '<li><strong>İşlem güvenliği:</strong> şifrenizin geri döndürülemez özeti (şifrenin kendisi saklanmaz), oturum ve güvenlik kayıtları.</li></ul>'
        + '<h2>İşleme amaçları ve hukuki sebepler</h2><ul><li>Siparişlerinizin alınması, teslimatı, iade ve faturalandırılması — sözleşmenin kurulması ve ifası (KVKK md. 5/2-c).</li>'
        + '<li>Yasal saklama ve bildirim yükümlülüklerinin yerine getirilmesi — hukuki yükümlülük (md. 5/2-ç).</li>'
        + '<li>Hesap ve işlem güvenliğinin sağlanması, dolandırıcılığın önlenmesi — meşru menfaat (md. 5/2-f).</li>'
        + '<li>Kampanya ve tanıtım iletileri — yalnızca açık rızanız olması hâlinde (md. 5/1).</li></ul>'
        + '<h2>Aktarım</h2><p>Kişisel verileriniz yalnızca yukarıdaki amaçlarla ve gerektiği ölçüde; kargo şirketlerine (teslimat için), yetkili kamu kurumlarına (yasal zorunluluk hâlinde) ve hizmet aldığımız barındırma sağlayıcılarına aktarılabilir.</p>'
        + `<h2>Haklarınız (KVKK md. 11)</h2><p>Verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini veya silinmesini isteme, aktarıldığı üçüncü kişileri bilme, otomatik analiz sonucu aleyhinize bir sonuca itiraz etme ve zarara uğramanız hâlinde tazminat talep etme haklarına sahipsiniz. Başvurularınızı ${h(S.email)} adresine veya ${h(S.address)} adresine yazılı olarak iletebilirsiniz; en geç 30 gün içinde yanıtlanır.</p>`;

    case 'gizlilik':
      return `<p>${APP_NAME} olarak gizliliğinize önem veriyoruz. Kişisel verilerinizin nasıl işlendiği <a href="${legalUrl('kvkk')}">KVKK Aydınlatma Metni</a>’nde ayrıntılı olarak açıklanmıştır.</p>`
        + '<h2>Çerezler</h2><p>Sitemiz yalnızca sitenin çalışması için <strong>zorunlu</strong> olan bir oturum çerezi kullanır (<code>carsi.sid</code>). Bu çerez; oturumunuzu açık tutmak, sepetinizi hatırlamak ve formları sahte isteklere karşı korumak için gereklidir, tarayıcı kapatıldığında silinir.</p>'
        + '<p>Reklam, analiz veya üçüncü taraf takip çerezi kullanılmamaktadır. İleride bu tür çerezler eklenirse, kullanılmadan önce onayınız alınacaktır.</p>'
        + '<h2>Güvenlik</h2><ul><li>Şifreler güçlü bir algoritmayla (scrypt) tek yönlü olarak saklanır.</li><li>Ödeme kapıda yapılır; sitede kart bilgisi istenmez ve saklanmaz.</li><li>Tüm veriler şifreli (HTTPS) bağlantı üzerinden iletilir.</li></ul>';

    case 'on-bilgilendirme':
      return '<p>Bu form, 6502 sayılı Kanun ve Mesafeli Sözleşmeler Yönetmeliği uyarınca, sipariş onayından önce alıcıyı bilgilendirmek amacıyla düzenlenmiştir.</p>'
        + `<h2>1. Satıcı bilgileri</h2>${sellerTable()}`
        + `<h2>2. Ürün, fiyat ve ödeme</h2>${orderBlock(ctx)}`
        + '<p>Ürünlerin temel nitelikleri ilgili ürün sayfasında yer almaktadır. Fiyatlara KDV dahildir; kargo ücreti yukarıda ayrıca gösterilmiştir.</p>'
        + `<h2>3. Cayma hakkı</h2>${withdrawalText()}`
        + `<h2>4. Şikâyet ve itirazlar</h2><p>Alıcı, şikâyet ve itirazlarını satıcıya ${h(S.email)} adresinden iletebilir; ayrıca her yıl Ticaret Bakanlığınca belirlenen parasal sınırlar dahilinde Tüketici Hakem Heyetine veya Tüketici Mahkemesine başvurabilir.</p>`;

    case 'mesafeli-satis':
      return `<h2>Madde 1 — Taraflar</h2><h3>Satıcı</h3>${sellerTable()}`
        + `<h2>Madde 2 — Konu</h2><p>Bu sözleşmenin konusu, alıcının ${APP_NAME} internet sitesi üzerinden elektronik ortamda sipariş verdiği aşağıda nitelikleri ve satış fiyatı belirtilen ürünlerin satışı ve teslimi ile ilgili olarak 6502 sayılı Kanun ve Mesafeli Sözleşmeler Yönetmeliği hükümleri gereğince tarafların hak ve yükümlülüklerinin belirlenmesidir.</p>`
        + `<h2>Madde 3 — Alıcı, ürünler ve bedel</h2>${orderBlock(ctx)}`
        + '<h2>Madde 4 — Genel hükümler</h2><ul>'
        + '<li>Alıcı, ürünlerin temel nitelikleri, satış fiyatı, ödeme şekli ve teslimata ilişkin ön bilgileri okuyup bilgi sahibi olduğunu ve elektronik ortamda gerekli teyidi verdiğini kabul eder.</li>'
        + '<li>Ürün, siparişin onaylanmasından itibaren yasal 30 günlük süreyi aşmamak kaydıyla alıcının belirttiği adrese teslim edilir. Satıcı, siparişin ifasının imkânsızlaştığı hâllerde bunu öğrendiği tarihten itibaren 3 gün içinde alıcıya bildirir ve varsa ödenen bedeli 14 gün içinde iade eder.</li>'
        + '<li>Teslimat sırasında ürünün hasarlı olduğu fark edilirse alıcı, kargo görevlisine tutanak tutturarak ürünü teslim almamalıdır.</li>'
        + '<li>Ödeme, teslimat anında kuryeye nakit veya kartla yapılır.</li></ul>'
        + `<h2>Madde 5 — Cayma hakkı</h2>${withdrawalText()}`
        + '<h2>Madde 6 — Yetkili merci</h2><p>Bu sözleşmeden doğan uyuşmazlıklarda, Ticaret Bakanlığınca ilan edilen değere kadar alıcının yerleşim yerindeki Tüketici Hakem Heyetleri, bu değerin üzerindeki uyuşmazlıklarda Tüketici Mahkemeleri yetkilidir.</p>'
        + '<h2>Madde 7 — Yürürlük</h2><p>Alıcı, siparişi onaylamakla bu sözleşmenin tüm koşullarını kabul etmiş sayılır. Sözleşme, siparişin onaylandığı anda yürürlüğe girer ve bir kopyası alıcının “Siparişlerim” sayfasında saklanır.</p>';

    case 'iade':
      return `<h2>Cayma hakkı</h2>${withdrawalText()}`
        + `<h2>İade nasıl yapılır?</h2><ol><li>Sipariş numaranızla birlikte bize ${h(S.email)} adresinden yazın veya ${h(S.phone)} numaralı hattı arayın.</li>`
        + '<li>Ürünü, mümkünse orijinal kutusu ve faturasıyla birlikte paketleyin.</li>'
        + '<li>Size iletilen iade kodu ile anlaşmalı kargo şubesine ücretsiz olarak teslim edin.</li>'
        + '<li>Ürün depomuza ulaşıp kontrol edildikten sonra ödemeniz en geç 14 gün içinde iade edilir. Kapıda nakit ödemelerde iade, bildireceğiniz IBAN’a yapılır.</li></ol>'
        + '<h2>Sipariş iptali</h2><p>“Beklemede” durumundaki siparişlerinizi “Siparişlerim” sayfasından tek tıkla iptal edebilirsiniz. Onaylanmış veya kargoya verilmiş siparişlerde bizimle iletişime geçin ya da ürünü teslim aldıktan sonra cayma hakkınızı kullanın.</p>'
        + '<h2>Ayıplı ürün</h2><p>Teslim aldığınız ürün ayıplı ise 6502 sayılı Kanun md. 11 uyarınca; sözleşmeden dönme, bedelden indirim, ücretsiz onarım veya ayıpsız misli ile değişim haklarından birini kullanabilirsiniz. Bu durumda tüm kargo masrafları satıcıya aittir.</p>';
    default:
      return '';
  }
}

module.exports = { LEGAL_DOCS, legalUrl, legalBody, ctxFromCart, ctxFromOrder };
