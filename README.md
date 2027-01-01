# مدار 2027

مخطط شخصي بالعربي (PWA) يشتغل بدون نت. ملفات ثابتة، بدون بناء ولا مكتبات. البيانات تبقى في `localStorage` على الجهاز، وما فيه تحليلات. الحساب اختياري: اللي يسجّل تنحفظ بياناته في Firestore عشان تتزامن بين أجهزته، واللي ما يسجّل ما يطلع من جهازه أي طلب يحمل بيانات. يبدأ فاضي، وكل شخص يختار عاداته من أمثلة عامة أو يكتبها بنفسه.

## التشغيل

```
python3 -m http.server 8000
```

وافتح `http://localhost:8000`. فتح `index.html` مباشرة كملف ما يشتغل، لأن الكود وحدات JS.

## الاختبارات

```
node --test tests/unit.test.mjs     # المنطق: Node 22+
node tests/e2e.cjs [مجلد-اللقطات]   # المتصفح: يحتاج playwright
```

## النشر على GitHub Pages

1. غيّر `VERSION` في `sw.js` و`js/config.js` (نفس الرقم). بدونها ما يوصل التحديث للجوال.
2. أي ملف جديد لازم ينضاف لقائمة `FILES` في `sw.js`. الاختبارات تنبّهك لو نسيت.
3. شغّل الاختبارات، وتأكد ما فيه نسخ احتياطية ضمن الملفات، ثم ارفع على `main`.
4. أول مرة فقط: Settings ثم Pages، واختر `main` و`/ (root)`.

كل المسارات نسبية، فيشتغل تحت `/madar-2027/`.

## المزامنة (Firebase)

الإعداد في `FIREBASE` داخل `js/config.js`. يحتاج Email/Password مفعّل، وهذي القواعد في Firestore:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

كل حساب له مستند واحد مضغوط. لو تعدّلت البيانات من جهازين، `js/merge.js` يدمجها، ولو نفس الحقل تغيّر في الاثنين ياخذ الأحدث.

## ملاحظات

- تغيير الاسم: `APP_NAME` في `js/config.js`، ومعه `manifest.webmanifest`.
- تغيير شكل البيانات: زِد `SCHEMA` وأضف خطوة في `MIGRATIONS` داخل `js/core.js`.
- الخط Readex Pro برخصة OFL، ونصها في `fonts/OFL.txt`.
