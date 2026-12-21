// Çarşı: küçük arayüz yardımcıları. Site JavaScript olmadan da çalışır.
(function () {
  'use strict';

  // Kaydırınca üst bilgiye gölge
  var header = document.querySelector('.site-header');
  if (header) {
    var onScroll = function () { header.classList.toggle('is-scrolled', window.scrollY > 8); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // Mobil kategori menüsü
  document.querySelectorAll('[data-nav-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  // Yönetim paneli kenar çubuğu (mobil)
  document.querySelectorAll('[data-admin-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () { document.body.classList.toggle('sidebar-open'); });
  });

  // Mobil filtre paneli
  document.querySelectorAll('[data-filters-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () { document.body.classList.toggle('filters-open'); });
  });

  // Hesap menüsü: dışarı tıklayınca kapan
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.account-menu[open]').forEach(function (d) {
      if (!d.contains(e.target)) d.removeAttribute('open');
    });
  });

  // Adet seçici (+ / −)
  document.querySelectorAll('[data-qty]').forEach(function (box) {
    var input = box.querySelector('input');
    var auto = box.hasAttribute('data-autosubmit');
    var timer;
    function commit() {
      if (!auto) return;
      clearTimeout(timer);
      timer = setTimeout(function () { box.closest('form').submit(); }, 450);
    }
    box.querySelectorAll('[data-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (input.disabled) return;
        var min = parseInt(input.min || '1', 10);
        var max = parseInt(input.max || '99', 10);
        var v = (parseInt(input.value, 10) || min) + parseInt(btn.dataset.step, 10);
        input.value = Math.max(min, Math.min(max, v));
        commit();
      });
    });
    input.addEventListener('change', commit);
  });

  // Seçim değişince formu gönder (sıralama vb.)
  document.querySelectorAll('select[data-autosubmit]').forEach(function (sel) {
    sel.addEventListener('change', function () { sel.form.submit(); });
  });

  // Onay isteyen formlar
  document.querySelectorAll('form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (!window.confirm(form.dataset.confirm)) e.preventDefault();
    });
  });

  // Bildirimleri kapat
  document.querySelectorAll('[data-dismiss]').forEach(function (btn) {
    btn.addEventListener('click', function () { btn.closest('.flash').remove(); });
  });
  setTimeout(function () {
    document.querySelectorAll('.flashes .flash--success').forEach(function (el) {
      el.classList.add('is-leaving');
      setTimeout(function () { el.remove(); }, 400);
    });
  }, 5000);

  // Yüklenecek görseli önizle
  var fileInput = document.querySelector('[data-preview-input]');
  var preview = document.querySelector('[data-preview]');
  if (fileInput && preview) {
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (f) preview.src = URL.createObjectURL(f);
    });
  }

  // Çift gönderimi engelle
  document.querySelectorAll('form[method="post"]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      if (form.dataset.submitting) { e.preventDefault(); return; }
      form.dataset.submitting = '1';
      setTimeout(function () { delete form.dataset.submitting; }, 3000);
    });
  });

  // Yazdır düğmesi
  document.querySelectorAll('[data-print]').forEach(function (btn) {
    btn.addEventListener('click', function () { window.print(); });
  });

  // Beden / renk seçimi: adet sınırını ve ipucunu seçeneğin stoğuna göre güncelle
  document.querySelectorAll('[data-variant-picker]').forEach(function (picker) {
    var form = picker.closest('form');
    var qty = form && form.querySelector('input[name="qty"]');
    var hint = picker.querySelector('[data-variant-hint]');
    picker.addEventListener('change', function (ev) {
      var r = ev.target;
      if (!r || r.name !== 'variant_id') return;
      var stock = parseInt(r.getAttribute('data-stock'), 10) || 0;
      picker.querySelectorAll('.variant-option').forEach(function (o) { o.classList.toggle('is-selected', o.contains(r)); });
      if (qty) {
        qty.max = String(Math.max(1, Math.min(stock, 20)));
        if (parseInt(qty.value, 10) > stock) qty.value = String(Math.max(1, stock));
      }
      if (hint) {
        hint.textContent = stock <= 5 ? 'Bu seçenekte son ' + stock + ' ürün kaldı!' : 'Seçenek stokta, sepete ekleyebilirsiniz.';
        hint.classList.toggle('is-low', stock <= 5);
      }
    });
  });

  // Yönetim: seçenek tablosuna yeni satır
  document.querySelectorAll('[data-add-variant]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var tbody = document.querySelector('[data-variants] tbody');
      if (!tbody) return;
      var i = parseInt(btn.getAttribute('data-next'), 10) || 0;
      btn.setAttribute('data-next', String(i + 1));
      var tr = document.createElement('tr');
      tr.innerHTML = '<td><input type="hidden" name="variants[' + i + '][id]" value="0">' +
        '<input class="input" name="variants[' + i + '][size]" maxlength="20" placeholder="Örn. M veya 42"></td>' +
        '<td><input class="input" name="variants[' + i + '][color]" maxlength="30" placeholder="Örn. Siyah"></td>' +
        '<td class="num"><input class="input" type="number" min="0" name="variants[' + i + '][stock]" value="0"></td><td></td>';
      tbody.appendChild(tr);
      tr.querySelector('input[name$="[size]"]').focus();
    });
  });
})();
