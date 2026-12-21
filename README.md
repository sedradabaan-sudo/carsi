# Çarşı — Online Alışveriş Sitesi

**Web Tasarım ve Programlama — Final Projesi**
Öğrenci: **SEDRA DABAAN** · Numara: **23040101124** · Bireysel proje

Çarşı; ürün listeleme, beden/renk seçimi, sepet, indirim kuponu, kapıda ödemeli sipariş,
favoriler, değerlendirmeler ve tam bir yönetim paneli içeren bir e-ticaret sitesidir.

## Kullanılan teknolojiler

| Katman | Teknoloji |
|---|---|
| Arayüz | HTML5, CSS3 (kendi stil dosyası), JavaScript |
| Sunucu | Node.js + Express |
| Şablon | EJS (ortak parçalar `views/partials` içinde bileşen olarak) |
| Veritabanı | SQLite (Node.js'in yerleşik `node:sqlite` modülü) |

## Çalıştırma

Node.js 22.13 veya üstü gerekir.

```bash
npm install
npm start
```

Tarayıcıda `http://localhost:3000` adresini açın. İlk çalıştırmada veritabanı
(`data/carsi.db`) örnek ürünler, siparişler ve kullanıcılarla otomatik oluşturulur.
Veritabanını sıfırlamak için: `npm run reset-db`

### Deneme hesapları

| Rol | E-posta | Şifre |
|---|---|---|
| Yönetici | admin@carsi.test | Admin123! |
| Müşteri | musteri@carsi.test | Musteri123! |

Deneme kuponları: `HOSGELDIN10` (%10), `KARGO50` (300 ₺ üzeri 50 ₺)

## Sayfalar

**Mağaza:** Ana sayfa (`/`), Ürünler (`/urunler`), Ürün detayı (`/urun/:id`), Sepet (`/sepet`),
Sipariş tamamlama (`/odeme`), Siparişlerim (`/siparislerim`), Sipariş detayı (`/siparis/:id`),
Favoriler (`/favoriler`), Giriş (`/giris`), Üye ol (`/kayit`), Hesabım (`/hesabim`),
Yasal sayfalar (`/sayfa/kvkk`, `/sayfa/mesafeli-satis`, `/sayfa/iade` …)

**Yönetim paneli (`/admin`):** Genel bakış, Siparişler, Sipariş detayı, Ürünler, Ürün ekle/düzenle,
Kategoriler, Markalar, Kuponlar, Yorumlar, Kullanıcılar

## Klasör yapısı

```
server.js              Uygulamanın giriş noktası (ara katmanlar ve rotalar)
src/
  config.js            Sabit ayarlar (kargo ücreti, sipariş durumları …)
  db.js                SQLite bağlantısı ve sorgu yardımcıları
  schema.sql           Tablolar
  seed.js              Örnek veriler
  helpers.js           Biçimlendirme ve form doğrulama yardımcıları
  middleware/          Oturum, güvenlik (CSRF, başlıklar), giriş kontrolü, görsel yükleme
  routes/              Sayfaların sunucu kodu (shop, cart, account, legal, admin)
  services/            İş kuralları (sepet, kupon, sipariş, stok, yasal metinler)
views/
  partials/            Ortak bileşenler (üst/alt kısım, ürün kartı, bildirimler)
  shop/ account/ admin/  Sayfa şablonları
public/                CSS, JavaScript ve resimler
```

## Güvenlik ve doğrulama

- Tüm SQL sorguları parametrelidir (`?`), SQL enjeksiyonuna karşı korumalıdır.
- Şifreler `scrypt` ile özetlenerek saklanır; giriş denemeleri 10 dakikada 5 ile sınırlıdır.
- Her formda CSRF belirteci vardır; oturum çerezi `HttpOnly` ve `SameSite=Lax`'tır.
- Şablonlar çıktıyı otomatik kaçırır (XSS koruması); güvenlik başlıkları (CSP vb.) gönderilir.
- Form verileri hem tarayıcıda (HTML5) hem sunucuda doğrulanır.
- Yüklenen görsellerin türü dosyanın ilk baytlarından kontrol edilir (en fazla 3 MB).
- Sipariş, stok ve kupon işlemleri tek bir veritabanı işleminde (transaction) yapılır.

## Yayın

Proje [Render](https://render.com) üzerinde ücretsiz yayınlanabilir; ayarlar `render.yaml`
dosyasındadır. Ücretsiz planda disk kalıcı değildir: sunucu yeniden başladığında veritabanı
örnek verilerle yeniden oluşturulur.
