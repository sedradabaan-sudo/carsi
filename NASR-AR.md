# نشر الموقع مجاناً على Render (خطوة بخطوة)

الدكتورة طالبة يكون الموقع منشور على منصة مجانية، والرابط يكون **بخط عريض** بعد الاسم بملف الـ Word.
هاي الخطوات لازم الطالب يعملها بحسابه هو (حساب GitHub وحساب Render).

## 1) رفع المشروع على GitHub

1. افتح حساب على https://github.com (إذا ما في).
2. اعمل مستودع جديد (New repository) باسم `carsi`، خليه **Public**، ولا تضيف README.
3. من داخل مجلد المشروع شغّل:

```
git init
git add .
git commit -m "Çarşı final projesi"
git branch -M main
git remote add origin https://github.com/اسم-حسابك/carsi.git
git push -u origin main
```

ملف `.gitignore` بيمنع رفع `node_modules` وقاعدة البيانات، وهيك الصح.

## 2) النشر على Render

1. افتح https://render.com وسجّل دخول بحساب GitHub.
2. اضغط **New → Blueprint**، واختار مستودع `carsi`.
3. Render بيقرأ ملف `render.yaml` لحاله (خطة مجانية، Node 24، مفتاح جلسة عشوائي).
4. اضغط **Apply** واستنى كم دقيقة لحتى يصير الحالة **Live**.
5. الرابط لازم يطلع `https://carsi-sedra-dabaan.onrender.com` — هاد المكتوب بالـ Word. إذا Render عطاك اسم تاني، خبّرني لأغيّره بالتقرير.

## ملاحظات مهمة

- بالخطة المجانية الموقع **بينام** إذا ما حدا فتحه 15 دقيقة؛ أول فتحة بعدها بتاخد ~50 ثانية. افتحه قبل التسجيل أو العرض بدقيقة.
- القرص مو دائم: لما السيرفر يعيد التشغيل، قاعدة البيانات بترجع للبيانات التجريبية. هاد طبيعي لمشروع جامعي.
- حسابات التجربة: `admin@carsi.test / Admin123!` و `musteri@carsi.test / Musteri123!`
