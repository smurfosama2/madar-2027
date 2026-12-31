// يولّد الأيقونات: node tools/make-icons.cjs (يحتاج playwright)
const { chromium } = require('playwright'), path = require('path');
const art = k => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#0f172a"/><g transform="translate(256 256) scale(${k}) rotate(-35)" fill="none" stroke-linecap="round"><circle r="165" stroke="#33425f" stroke-width="34"/><path d="M165 0A165 165 0 1 1 -82.5 -142.9" stroke="#34d399" stroke-width="34"/><circle cx="-82.5" cy="-142.9" r="36" fill="#fbbf24"/><circle r="62" fill="#eef2f9"/></g></svg>`;
(async () => {
  const b = await chromium.launch();
  for (const [name, size, k] of [['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-maskable-512', 512, 0.78], ['apple-touch-icon', 180, 0.92]]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${art(k)}`);
    await p.screenshot({ path: path.join(__dirname, '../icons', name + '.png') });
  }
  await b.close();
})();
