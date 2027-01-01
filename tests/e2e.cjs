// node tests/e2e.cjs [مجلد اللقطات]  — يحتاج playwright. يشغّل التطبيق تحت /madar-2027/ ويجرّبه بمقاس 390px
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const ROOT = path.join(__dirname, '..'), shots = process.argv[2], BASE = '/madar-2027/';
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', woff2: 'font/woff2' };
let bump = null; const log = []; // كل طلب وصل السيرفر مع ترويساته
const server = http.createServer((q, r) => {
  log.push(`${q.method} ${q.url} ${JSON.stringify(q.headers)}`);
  const u = decodeURIComponent(q.url.split('?')[0]);
  let f = u.startsWith(BASE) && path.join(ROOT, u.slice(BASE.length) || 'index.html');
  if (!f || !f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let body = fs.readFileSync(f);
  if (bump && q.headers['x-bump'] !== '0' && /(sw|config)\.js$/.test(f)) body = String(body).replace("VERSION = '1.4.0'", `VERSION = '${bump}'`);
  r.writeHead(200, { 'content-type': MIME[f.split('.').pop()] || 'text/plain', 'cache-control': 'max-age=600' }); r.end(body);
});
const results = [];
const step = async (name, f) => { try { await f(); results.push(1); console.log('ok   ' + name); } catch (e) { results.push(0); console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 12).join('\n     ')); } };

(async () => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}${BASE}`, browser = await chromium.launch();
  const errors = [];
  const open = async (time, state, opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true, locale: 'ar-SA', timezoneId: 'America/New_York', ...opts });
    const p = await ctx.newPage(); p.setDefaultTimeout(2500);
    p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
    if (time) await p.clock.install({ time: new Date(time + '+03:00') });
    if (state) await p.addInitScript(s => { if (!localStorage.getItem('madar2027:data')) localStorage.setItem('madar2027:data', s); }, JSON.stringify(state));
    await p.goto(url); await p.waitForSelector('#nav button');
    return p;
  };
  const S = p => p.evaluate(() => JSON.parse(localStorage.getItem('madar2027:data')));
  const b = (p, name, exact = true) => p.getByRole('button', { name, exact });
  const shot = async (p, n) => { if (shots) { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(350); await p.screenshot({ path: path.join(shots, n + '.png') }); } };
  const tab = (p, n) => p.locator('#nav button', { hasText: n }).click();
  const sheetGone = p => p.waitForFunction(() => !document.querySelector('dialog'));
  const noOverflow = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'تمرير أفقي في الصفحة');

  const side = [
  step('بيانات تالفة: تنحفظ نسخة منها وما تضيع', async () => {
    const q = await open(null); await q.evaluate(() => localStorage.setItem('madar2027:data', '{oops')); await q.reload(); await q.waitForSelector('.banner'); assert.equal(await q.evaluate(() => localStorage.getItem('madar2027:corrupt')), '{oops');
    await q.evaluate(() => localStorage.setItem('madar2027:data', '{"schema":99}')); await q.reload(); await q.waitForSelector('.banner'); await b(q, 'تخطّي').click(); assert.equal(await q.evaluate(() => localStorage.getItem('madar2027:data')), '{"schema":99}'); await q.context().close();
  }),
  step('الخصوصية: متصفح جديد يفتح فاضي، وما يطلع من الجهاز أي شي مكتوب', async () => {
    const secret = 'SECRET-77-سري', seen = [], q = await open(null, null, { serviceWorkers: 'allow' }), ctx = q.context(), cdp = await ctx.newCDPSession(q);
    await cdp.send('Network.enable'); ctx.on('request', r => seen.push([r.method(), r.url(), r.postData(), JSON.stringify(r.headers())]));
    const from = log.length; await q.evaluate(() => navigator.serviceWorker.ready); await q.reload(); await q.waitForSelector('.setup');
    await q.getByLabel('عادة من عندك').fill(secret); await b(q, 'ابدأ').click(); await tab(q, 'المزيد'); await q.locator('.link-row', { hasText: 'المحاور' }).click(); await q.getByLabel('المحاور: اسم جديد').fill(secret + 'م'); await b(q, 'أضف إلى المحاور').click(); await tab(q, 'اليوم'); await q.locator('.habit').click();
    await q.getByLabel('مهمة جديدة').fill(secret); await q.keyboard.press('Enter'); await b(q, 'أضف أول أولوية').click(); await q.getByLabel('إيش أهم شي اليوم؟').fill(secret); await b(q, 'احفظ').click(); await sheetGone(q);
    await tab(q, 'المحاسبة'); await q.locator('details.card').evaluate(d => { d.open = true; }); await q.locator('textarea').first().fill(secret); await b(q, 'احفظ المراجعة').click(); await tab(q, 'المزيد'); await Promise.all([q.waitForEvent('download'), b(q, 'صدّر نسخة').click()]); await q.reload(); await q.waitForSelector('.habit'); await q.waitForTimeout(500);
    assert.ok(JSON.stringify(await S(q)).split(secret).length > 5); assert.ok(seen.length > 5);
    const raw = [secret, encodeURIComponent(secret), 'SECRET-77'];
    for (const r of seen) { assert.equal(r[0], 'GET'); assert.ok(r[1].startsWith(url) || r[1].startsWith('blob:' + new URL(url).origin), r[1]); assert.equal(r[2], null); assert.ok(!raw.some(x => r.join(' ').includes(x))); }
    for (const l of log.slice(from)) { assert.ok(l.startsWith('GET ' + BASE) && !l.split(' ')[1].includes('?'), l.slice(0, 80)); assert.ok(!raw.some(x => l.includes(x)) && !/cookie/i.test(l)); }
    assert.equal(await q.evaluate(() => fetch('/leak', { method: 'POST', body: 'x' }).then(() => 'sent', () => 'blocked')), 'blocked'); errors.splice(0, errors.length, ...errors.filter(e => !e.includes('/leak') && !e.includes('connect-src')));
    const n = await open(null); assert.equal(await n.locator('.setup').count(), 1); assert.ok(!(await n.content()).includes('SECRET-77')); const s = await S(n); assert.ok(!JSON.stringify(s).includes('SECRET-77')); assert.deepEqual([s.habits, s.goals, s.pillars, s.tasks, s.schedule.series], [[], [], [], [], []]); await b(n, 'تخطّي').click(); assert.equal(await n.locator('.habit').count(), 0); await shot(n, '19-empty'); await n.context().close(); await ctx.close();
  }),
  step('أوفلاين + قابل للتثبيت + تحديث من نسخة سابقة بدون فقد بيانات', async () => {
    const q = await open(null, null, { serviceWorkers: 'allow' }), ctx = q.context();
    await q.evaluate(async () => { await navigator.serviceWorker.ready; await caches.open('other-app-v1'); await caches.open('madar2027-0.9.0'); localStorage.setItem('other', '1'); });
    const c = await ctx.newCDPSession(q); assert.deepEqual((await c.send('Page.getInstallabilityErrors')).installabilityErrors.filter(e => e.errorId !== 'in-incognito'), []);
    await q.getByLabel('عادة من عندك').fill('عادة تجريبية'); await b(q, 'ابدأ').click(); await q.locator('.habit').first().click(); const before = await S(q);
    await ctx.setOffline(true); await q.reload(); await q.waitForSelector('.habit'); assert.ok(await q.evaluate(() => document.fonts.load('16px Readex', 'س').then(f => f.length > 0))); assert.deepEqual(await S(q), before); await ctx.setOffline(false);
    bump = '1.4.1'; await q.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update())); await q.getByText('يوجد تحديث').waitFor(); assert.match(await q.evaluate(() => caches.keys().then(k => k.join())), /madar2027-1\.4\.0/);
    if (shots) await q.screenshot({ path: path.join(shots, '17-update.png') });
    await Promise.all([q.waitForEvent('load'), b(q, 'حدّث الحين').click()]); await q.waitForSelector('.habit'); await tab(q, 'المزيد'); assert.match(await q.locator('main').innerText(), /نسخة 1\.4\.1/);
    assert.deepEqual(await S(q), before); assert.deepEqual((await q.evaluate(() => caches.keys())).sort(), ['madar2027-1.4.1', 'other-app-v1']); await ctx.close();
  }),
  step('حساب ومزامنة بين جهازين: رفع، سحب، دمج بدون نت، خروج يمسح الجهاز، وحذف الحساب', async () => {
    // بديل محلي لـ Firebase بنفس المسارات وشروط الكتابة
    const users = {}, docs = {}, calls = []; let v = 0, revoked = false;
    const fake = async ctx => ctx.route(/googleapis\.com/, async r => {
      const q = r.request(), u = new URL(q.url()), m = q.method(), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const send = (status, body) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) }), bad = (c, message, status) => send(c, { error: { code: c, message, status } });
      if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); calls.push(m + ' ' + u.host + u.pathname);
      const tok = x => ({ idToken: 'id-' + x, refreshToken: 'rf-' + x, expiresIn: '3600', localId: x, email: Object.keys(users).find(k => users[k].uid === x) });
      if (u.host.startsWith('identity')) {
        const o = q.postDataJSON(), act = u.pathname.split(':')[1];
        if (act === 'signUp') { if (users[o.email]) return bad(400, 'EMAIL_EXISTS'); users[o.email] = { uid: 'u' + ++v, pw: o.password }; return send(200, tok(users[o.email].uid)); }
        if (act === 'signInWithPassword') { const x = users[o.email]; return x?.pw === o.password ? (revoked = false, send(200, tok(x.uid))) : bad(400, 'INVALID_LOGIN_CREDENTIALS'); }
        if (act === 'delete') { for (const k in users) if ('id-' + users[k].uid === o.idToken) delete users[k]; return send(200, {}); }
        return send(200, { email: o.email });
      }
      if (u.host.startsWith('securetoken')) { const x = new URLSearchParams(q.postData()).get('refresh_token').slice(3); return revoked ? bad(400, 'TOKEN_EXPIRED') : send(200, { id_token: 'id-' + x, refresh_token: 'rf-' + x, expires_in: '3600', user_id: x }); }
      const uid = u.pathname.split('/').pop(), cur = docs[uid]; if (q.headers().authorization !== 'Bearer id-' + uid) return bad(403, 'Missing or insufficient permissions.', 'PERMISSION_DENIED');
      if (m === 'GET') return cur ? send(200, cur) : bad(404, 'Document not found.', 'NOT_FOUND');
      if (m === 'DELETE') { delete docs[uid]; return send(200, {}); }
      const want = u.searchParams.get('currentDocument.updateTime'); if (want ? cur?.updateTime !== want : cur) return want ? bad(400, 'the stored version does not match', 'FAILED_PRECONDITION') : bad(409, 'Document already exists', 'ALREADY_EXISTS');
      docs[uid] = { ...q.postDataJSON(), updateTime: 't' + ++v }; return send(200, docs[uid]);
    });
    const ready = async q => { await fake(q.context()); q.setDefaultTimeout(6000); return q; }, A = await ready(await open(null)), B = await ready(await open(null));
    const login = async (q, how, pw) => { await q.getByLabel('الإيميل').fill('a@example.com'); await q.getByLabel('كلمة السر').fill(pw); await b(q, how === 'new' ? 'أنشئ الحساب' : 'دخول').last().click(); };
    const meta = q => q.evaluate(() => JSON.parse(localStorage.getItem('madar2027:cloud'))), clean = q => q.waitForFunction(() => JSON.parse(localStorage.getItem('madar2027:cloud'))?.dirty === false), pull = q => q.evaluate(() => dispatchEvent(new Event('online')));
    const task = async (q, t) => { await tab(q, 'اليوم'); await q.getByLabel('مهمة جديدة').fill(t); await q.keyboard.press('Enter'); await q.evaluate(() => document.activeElement.blur()); }, has = (q, t) => q.waitForFunction(t => localStorage.getItem('madar2027:data').includes(t), t);
    await A.getByLabel('عادة من عندك').fill('عادة أ'); await b(A, 'ابدأ').click(); assert.equal(calls.length, 0, 'بدون حساب ما يطلع طلب');
    await tab(A, 'المزيد'); await b(A, 'سجّل أو ادخل').click(); await login(A, 'new', '123'); assert.match(await A.locator('dialog .error').innerText(), /8 خانات/); await shot(A, '27-login'); await login(A, 'new', 'correct-horse'); await sheetGone(A); await clean(A); await A.getByText('كل شي متزامن.').waitFor(); await shot(A, '28-account');
    assert.ok(!JSON.stringify(docs).includes('correct-horse') && !JSON.stringify(await meta(A)).includes('correct-horse'));
    await b(B, 'عندك حساب؟ سجّل دخول').click(); await b(B, 'دخول').first().click(); await login(B, 'in', 'wrong-pass'); await B.getByText('الإيميل أو كلمة السر غلط.').waitFor(); await login(B, 'in', 'correct-horse'); await sheetGone(B); await has(B, 'عادة أ'); await B.locator('.habit').waitFor(); assert.equal((await meta(B)).dirty, false);
    await task(B, 'من ب'); await clean(B); await pull(A); await has(A, 'من ب');
    await A.context().setOffline(true); await A.context().unroute(/googleapis\.com/); await task(A, 'أوفلاين أ'); await A.locator('.habit').click(); await task(B, 'متصل ب'); await clean(B); await A.waitForTimeout(1800); assert.equal((await meta(A)).dirty, true);
    await A.context().setOffline(false); await fake(A.context()); await pull(A); await has(A, 'متصل ب'); await clean(A); await pull(B); await has(B, 'أوفلاين أ'); const sa = await S(A), sb = await S(B); assert.deepEqual(sa.tasks.map(t => t.text).sort(), ['أوفلاين أ', 'متصل ب', 'من ب'].sort()); assert.deepEqual(sb.tasks.map(t => t.text).sort(), sa.tasks.map(t => t.text).sort()); assert.deepEqual(sb.days, sa.days);
    revoked = true; await B.reload(); await B.getByText('المزامنة وقفت').waitFor(); await task(B, 'بعد الانقطاع'); await b(B, 'سجّل دخول').first().click(); await login(B, 'in', 'correct-horse'); await sheetGone(B); await clean(B); await pull(A); await has(A, 'بعد الانقطاع');
    await tab(B, 'المزيد'); await b(B, 'سجّل خروج').click(); await b(B, 'سجّل خروج').last().click(); await B.waitForFunction(() => !localStorage.getItem('madar2027:cloud')); await tab(B, 'اليوم'); await B.locator('.setup').waitFor(); assert.ok(!(await B.evaluate(() => JSON.stringify(localStorage))).includes('من ب')); await pull(A); await A.waitForTimeout(300); assert.equal((await S(A)).tasks.length, 4);
    await B.getByLabel('عادة من عندك').fill('عادة ثانية'); await b(B, 'ابدأ').click(); await tab(B, 'المزيد'); await b(B, 'سجّل أو ادخل').click(); await b(B, 'دخول').first().click(); await login(B, 'in', 'correct-horse'); await b(B, 'بيانات الحساب').click(); await sheetGone(B); await has(B, 'من ب'); assert.equal((await S(B)).habits.length, 1); assert.ok((await B.evaluate(() => localStorage.getItem('madar2027:other'))).includes('عادة ثانية'));
    await tab(A, 'المزيد'); await b(A, 'احذف الحساب').click(); await A.getByLabel('كلمة السر').fill('correct-horse'); await b(A, 'احذف الحساب').last().click(); await sheetGone(A); assert.deepEqual([docs, users], [{}, {}]); assert.equal((await S(A)).tasks.length, 4);
    errors.splice(0, errors.length, ...errors.filter(e => !/Failed to load resource|googleapis/.test(e))); await A.context().close(); await B.context().close();
  }),
  ];
  let p = await open('2027-01-04T10:07:00'); // الاثنين
  await step('أول تشغيل: 5 عادات يومية، النسبة والسلسلة تتحدث', async () => {
    assert.equal(await p.title(), 'مدار 2027');
    assert.equal(await p.locator('.habit').count(), 0); assert.equal(await p.locator('.setup input').evaluateAll(l => l.every(i => i.value === '' && (!i.placeholder || i.placeholder.startsWith('مثال: ')))), true); await shot(p, '0-setup');
    await b(p, 'نادي').click(); await b(p, 'ورد القرآن').click(); await p.getByLabel('وقت ورد القرآن').fill('21:15'); await shot(p, '0-setup2'); await b(p, 'شيل نادي').click(); assert.equal(await b(p, 'نادي').getAttribute('aria-pressed'), 'false'); await b(p, 'ورد القرآن').click(); assert.equal(await p.locator('.pick-row').count(), 0);
    for (let i = 1; i <= 5; i++) { await p.getByLabel('عادة من عندك').fill('عادة تجريبية ' + i); await p.keyboard.press('Enter'); } await b(p, 'المال').click(); await b(p, 'ابدأ').click();
    assert.deepEqual((await S(p)).pillars, ['المال']);
    await tab(p, 'المزيد'); await p.locator('.link-row', { hasText: 'العادات' }).click(); for (const n of ['أسبوعية أ', 'أسبوعية ب']) { await b(p, 'أضف عادة').click(); await p.getByLabel('العادة', { exact: true }).fill(n); await b(p, 'أسبوعية').click(); await p.getByLabel('كم مرة بالأسبوع').fill('3'); await p.getByLabel('إلى (اختياري)').fill('4'); await b(p, 'احفظ').click(); await sheetGone(p); }
    await p.locator('.link-row', { hasText: 'تجريبية 1' }).click(); await p.getByLabel('النسخة الصغيرة').fill('نسخة مختصرة'); await b(p, 'احفظ').click(); await sheetGone(p); await tab(p, 'اليوم');
    assert.equal(await p.locator('.habit').count(), 5);
    for (let i = 0; i < 4; i++) await p.locator('.habit').nth(i).click();
    assert.match(await p.locator('.ring').innerText(), /80%/); assert.equal(await p.locator('.streak b').innerText(), '1');
    await b(p, 'زِد أسبوعية أ').click(); assert.match(await p.locator('.ring').innerText(), /80%/); await b(p, 'نقّص أسبوعية أ').click();
    await p.getByRole('switch').click(); assert.match(await p.locator('.habit').first().innerText(), /نسخة مختصرة/); await p.getByRole('switch').click();
  });
  await step('هدف جديد وأولوية مرتبطة ومهام، ونص HTML ينعرض كنص', async () => {
    await tab(p, 'الأهداف'); await b(p, 'أضف هدف').click();
    await p.getByLabel('الهدف', { exact: true }).fill('هدف أ'); await p.getByLabel('المستهدف').fill('30'); await p.getByLabel('الوحدة').fill('صفحة'); await p.getByLabel('الموعد (اختياري)').fill('2027-03-01'); await b(p, 'التالي: النظام').click(); await b(p, 'إغلاق').click(); await sheetGone(p);
    await b(p, 'أضف هدف').click(); await p.getByLabel('الهدف', { exact: true }).fill('هدف ب'); await p.getByLabel('المستهدف').fill('abc'); await b(p, 'التالي: النظام').click();
    assert.match(await p.locator('dialog .error').innerText(), /أرقام/); await p.getByLabel('المستهدف').fill('60'); await b(p, 'التالي: النظام').click(); await b(p, 'إغلاق').click(); await sheetGone(p);
    await p.locator('.link-row', { hasText: 'هدف أ' }).click(); await b(p, 'نزّل هدف أ').click(); await b(p, 'إغلاق').click(); await sheetGone(p); assert.match(await p.locator('.item').first().innerText(), /هدف ب/);
    await tab(p, 'اليوم'); await b(p, 'أضف أول أولوية').click(); await p.getByLabel('إيش أهم شي اليوم؟').fill('<img src=x onerror=alert(1)>'); await p.locator('dialog select').selectOption({ label: 'هدف أ' }); await b(p, 'احفظ').click(); await sheetGone(p);
    assert.equal(await p.locator('main img').count(), 0); assert.match(await p.locator('.check').first().innerText(), /<img[\s\S]*هدف أ/);
    await p.locator('.check-text').first().click(); await p.getByLabel('إيش أهم شي اليوم؟').fill('أولوية أ'); await b(p, 'احفظ').click(); await sheetGone(p);
    for (const t of ['أولوية ب', 'أولوية ج']) { await b(p, /أضف أولوية/, false).click(); await p.getByLabel('إيش أهم شي اليوم؟').fill(t); await b(p, 'احفظ').click(); await sheetGone(p); }
    assert.equal(await b(p, /أضف أولوية/, false).count(), 0);
    for (const t of ['مهمة أ', 'مهمة ب']) { await p.getByLabel('مهمة جديدة').fill(t); await p.keyboard.press('Enter'); }
    await p.getByRole('checkbox', { name: 'مهمة أ' }).click(); assert.equal((await S(p)).tasks.filter(t => t.done).length, 1);
    await p.getByRole('checkbox', { name: 'أولوية ب' }).click();
    await noOverflow(p); await p.locator('#toast').evaluate(e => e.replaceChildren()); await p.evaluate(() => scrollTo(0, 0)); await shot(p, '1-today');
    await p.evaluate(() => scrollTo(0, 620)); await shot(p, '2-today-lower');
  });

  const plan = () => tab(p, 'التقويم'), view = v => p.getByRole('group', { name: 'العرض' }).getByRole('button', { name: v, exact: true }).click();
  const tapAt = async (min, pg = p, date) => { // ضغطة على وقت معيّن في الشبكة
    const pos = await pg.evaluate(([m, d]) => { const w = document.querySelector('.grid'), c = document.querySelector(d ? `.col[data-date="${d}"]` : '.col'); w.scrollTop = m - 200; const r = c.getBoundingClientRect(); return { x: r.left + 12, y: r.top + m }; }, [min, date]);
    return pos;
  };
  const evBox = async t => { await p.evaluate(x => { const e = [...document.querySelectorAll('.ev')].find(n => n.textContent.includes(x)), w = document.querySelector('.grid'); w.scrollTop += e.getBoundingClientRect().top - w.getBoundingClientRect().top - 200; }, t); await p.waitForTimeout(80); return p.locator('.ev', { hasText: t }).first().boundingBox(); };
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const longDrag = async (x, y, dx, dy) => { await touch('touchStart', x, y); await p.clock.runFor(450); for (let i = 1; i <= 6; i++) { await touch('touchMove', x + dx * i / 6, y + dy * i / 6); await p.waitForTimeout(20); } await touch('touchEnd'); await p.clock.runFor(100); };
  const series = async t => (await S(p)).schedule.series.find(x => x.title === t);

  await step('جدولي: إنشاء بالضغط على وقت فاضي، ساعة وحدة افتراضي', async () => {
    await plan(); assert.equal(await p.locator('#nav button').count(), 5);
    const c = await tapAt(13 * 60 + 10); await p.touchscreen.tap(c.x, c.y);
    await p.getByLabel('العنوان').fill('عنصر تجريبي'); await b(p, 'احفظ').click(); await sheetGone(p);
    const s = await series('عنصر تجريبي'); assert.deepEqual([s.timing, s.dur, s.from, s.repeat], [{ start: 780 }, 60, '2027-01-04', 'once']);
  });
  await step('السحب المطوّل ينقل ويثبت على 15 دقيقة، والتراجع يرجّعه', async () => {
    const r = await evBox('عنصر تجريبي'); await longDrag(r.x + 60, r.y + 15, 0, 75); // كل بكسل دقيقة
    assert.equal((await series('عنصر تجريبي')).timing.start, 855);
    await b(p, 'تراجع').click(); assert.equal((await series('عنصر تجريبي')).timing.start, 780);
  });
  await step('سحب الحافة السفلية يغيّر المدة', async () => {
    const r = await evBox('عنصر تجريبي'); await longDrag(r.x + 60, r.y + r.height - 6, 0, 30);
    const s = await series('عنصر تجريبي'); assert.deepEqual([s.timing.start, s.dur], [780, 90]);
  });
  await step('السحب السريع فوق عنصر يمرّر الشبكة وما ينقله', async () => {
    const r = await evBox('عنصر تجريبي'), before = await p.evaluate(() => document.querySelector('.grid').scrollTop);
    await touch('touchStart', r.x + 60, r.y + 40); for (let i = 1; i <= 8; i++) { await touch('touchMove', r.x + 60, r.y + 40 - i * 15); await p.waitForTimeout(16); } await touch('touchEnd'); await p.waitForTimeout(300);
    assert.ok(await p.evaluate(() => document.querySelector('.grid').scrollTop) > before + 50); assert.equal((await series('عنصر تجريبي')).timing.start, 780);
  });
  await step('الحذف مع تراجع', async () => {
    await evBox('عنصر تجريبي'); await p.locator('.ev', { hasText: 'عنصر تجريبي' }).click(); await b(p, 'حذف').click(); await sheetGone(p); assert.equal(await series('عنصر تجريبي'), undefined);
    await b(p, 'تراجع').click(); assert.ok(await series('عنصر تجريبي'));
  });
  await step('فصل جديد ومحاضرة بأيام محددة، والتعارض ينبّه ويسمح', async () => {
    await b(p, 'أضف للجدول').click(); await shot(p, '6-presets'); await p.locator('.scroller').getByRole('button', { name: 'محاضرة' }).click(); await p.getByLabel('العنوان').fill('محاضرة تجريبية');
    await p.locator('input[type=time]').first().fill('08:00'); await p.locator('input[type=time]').nth(1).fill('09:30');     await p.locator('dialog').getByRole('button', { name: 'الأربعاء', exact: true }).click(); await p.locator('summary').click();
    await b(p, 'أضف فصل').click(); const d2 = p.locator('dialog').last(); await d2.getByLabel('الاسم').fill('الفصل الثاني'); await d2.getByLabel('إلى').fill('2027-05-20'); await d2.getByRole('button', { name: 'احفظ' }).click(); await p.waitForFunction(() => document.querySelectorAll('dialog').length === 1);
    await p.getByLabel('المكان').fill('مكان تجريبي'); await shot(p, '7-form'); await b(p, 'احفظ').click(); await sheetGone(p);
    const s = await series('محاضرة تجريبية'), sem = (await S(p)).schedule.semesters[0]; assert.deepEqual([s.days, s.semesterId, s.location], [[1, 3], sem.id, 'مكان تجريبي']);
    const c = await tapAt(8 * 60 + 10); await p.touchscreen.tap(c.x + 2, c.y - 50); await p.getByLabel('العنوان').fill('موعد تجريبي'); await p.locator('input[type=time]').first().fill('09:00'); await p.locator('input[type=time]').first().dispatchEvent('change'); await b(p, 'احفظ').click();
    assert.match(await p.locator('dialog .warn').innerText(), /يتعارض مع «محاضرة تجريبية»/); await b(p, 'احفظ برضو').click(); await sheetGone(p); assert.ok(await series('موعد تجريبي'));
  });
  await step('قراءة بعد المغرب يوميًا من قالب، ونادي يعبر منتصف الليل', async () => {
    await b(p, 'أضف للجدول').click(); await b(p, 'قراءة').click(); await p.locator('summary').click(); await b(p, 'بعد صلاة').click(); await b(p, 'كل يوم').click(); await b(p, 'احفظ').click(); await sheetGone(p);
    assert.deepEqual((await series('قراءة')).timing, { prayer: 'maghrib', offset: 15 });
    await b(p, 'أضف للجدول').click(); await b(p, 'نادي').click(); await p.locator('summary').click(); await p.getByLabel('ربط بعادة أو هدف').selectOption({ label: 'عادة: أسبوعية أ' }); await p.locator('input[type=time]').first().fill('23:15'); await p.locator('input[type=time]').nth(1).fill('00:30'); await p.locator('input[type=time]').nth(1).dispatchEvent('input'); assert.match(await p.locator('dialog').innerText(), /ينتهي بكرة/); await b(p, 'احفظ').click(); await sheetGone(p);
    await b(p, 'التالي').click(); assert.equal(await p.locator('.ev', { hasText: 'نادي' }).count(), 1); await b(p, 'ارجع لليوم الحالي').click();
  });
  await step('عنصر الصلاة يبقى مربوط بعد السحب، والمتكرر يسأل عن النطاق', async () => {
    const r = await evBox('قراءة'); await longDrag(r.x + 60, r.y + 8, 0, 30); await b(p, 'هذي المرة بس').click(); await sheetGone(p);
    const s = await series('قراءة'); assert.deepEqual(s.ex['2027-01-04'].timing, { prayer: 'maghrib', offset: 45 }); assert.equal(s.timing.offset, 15);
  });
  await step('الوقت الفاضي: أحط فيه مهمة، وما ينعبّى لحاله', async () => {
    const n = (await S(p)).schedule.series.length; await tab(p, 'اليوم'); await p.locator('.free').first().click(); await shot(p, '8-gap'); await b(p, 'مهمة ب').click(); await b(p, 'احفظ').click(); await sheetGone(p);
    const s = await S(p); assert.equal(s.schedule.series.length, n + 1); assert.equal(s.schedule.series.at(-1).link.type, 'task'); await plan();
    await evBox('مهمة ب'); await p.locator('.ev', { hasText: 'مهمة ب' }).click(); await p.locator('dialog').getByRole('button', { name: 'تمّت', exact: true }).click(); await sheetGone(p); assert.ok((await S(p)).tasks.find(t => t.text === 'مهمة ب').done);
  });
  await step('عرض اليوم والأسبوع: 7 أيام من الأحد، والتمرير الأفقي داخل الشبكة بس', async () => {
    await p.clock.runFor(10000); await p.locator('.grid').evaluate(e => { e.scrollTop = 7.6 * 60; }); await shot(p, '3-day');
    await view('أسبوع'); assert.equal(await p.locator('.col').count(), 7); assert.match(await p.locator('.grid-head button').first().innerText(), /أحد\s+3/); await noOverflow(p);
    assert.ok(await p.locator('.col[data-date="2027-01-04"]').evaluate(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= 390; }));
    await p.locator('.grid').evaluate(e => { e.scrollTop = 7.6 * 60; }); await p.waitForTimeout(100); await shot(p, '4-week');
    const r = await evBox('عنصر تجريبي'); await longDrag(r.x + 24, r.y + 15, -49, 0); assert.equal((await series('عنصر تجريبي')).from, '2027-01-05'); // يوم الثلاثاء على اليسار
    await b(p, 'تراجع').click(); for (const [v, n] of [['3 أيام', 3], ['يوم', 1]]) { await view(v); assert.equal(await p.locator('.col').count(), n); }
    await view('شهر'); assert.match(await p.locator('.month').innerText(), /محاضرة/); await shot(p, '4-month'); await p.locator('.month button', { hasText: /^5/ }).first().click(); assert.equal(await p.locator('.col').getAttribute('data-date'), '2027-01-05');
    await b(p, 'ارجع لليوم الحالي').click(); const swipe = async dx => { await touch('touchStart', 195, 600); for (let i = 1; i <= 5; i++) await touch('touchMove', 195 + dx * i / 5, 600); await touch('touchEnd'); await p.waitForTimeout(60); };
    await swipe(120); assert.equal(await p.locator('.col').getAttribute('data-date'), '2027-01-05'); await swipe(-120); assert.equal(await p.locator('.col').getAttribute('data-date'), '2027-01-04'); assert.equal(await p.locator('dialog').count(), 0);
    await view('3 أيام'); await p.reload(); await plan(); assert.equal(await p.locator('.col').count(), 3, 'يتذكر آخر عرض'); await view('يوم');
  });
  await step('العنصر الفايت: لاحقًا اليوم / بكرة / تخطّي، والمذاكرة تفتح المؤقت بالوسم', async () => {
    const mk = async (t, hm) => { await b(p, 'أضف للجدول').click(); await b(p, 'مذاكرة').click(); await p.getByLabel('العنوان').fill(t); await p.locator('input[type=time]').first().fill(hm); await p.locator('input[type=time]').first().dispatchEvent('change'); await b(p, 'احفظ').click(); if (await b(p, 'احفظ برضو').count()) await b(p, 'احفظ برضو').click(); await sheetGone(p); };
    await mk('مذاكرة أ', '10:30'); await p.clock.setFixedTime(new Date('2027-01-04T14:40:00+03:00')); await p.reload();
    assert.match(await p.locator('.missed').innerText(), /خلص وقت/); const txt = await p.locator('.missed').innerText(); assert.ok(!/فشل|كسل|ضيّعت/.test(txt)); await shot(p, '5-missed');
    for (let i = 0; i < 4 && !(await p.locator('.missed').innerText()).includes('مذاكرة أ'); i++) await p.locator('.missed').getByRole('button', { name: 'تخطّي' }).click();
    await p.locator('.missed').getByRole('button', { name: /لاحقًا اليوم/ }).click(); const s = await series('مذاكرة أ'); assert.ok(s.timing.start >= 885, 'انتقل لبعد الحين'); await plan();
    await evBox('مذاكرة أ'); await p.locator('.ev', { hasText: 'مذاكرة أ' }).click(); await b(p, /ابدأ التركيز/, false).click(); await sheetGone(p);
    assert.deepEqual([(await S(p)).focus.current.tag, (await S(p)).focus.current.work], ['مذاكرة', 50]); await shot(p, '9-focus');
    await b(p, 'وقّف مؤقتًا').click(); await b(p, 'كمّل').click();
  });
  await step('المؤقت يكمل بعد إعادة التحميل وتنحسب الدقايق مرة وحدة', async () => {
    await p.clock.setFixedTime(new Date('2027-01-04T15:31:00+03:00')); await p.reload(); await p.reload(); await p.waitForTimeout(200);
    assert.deepEqual((await S(p)).focus.sessions.map(x => x.min), [50]); await tab(p, 'اليوم'); await b(p, 'جلسة التركيز شغّالة، ارجع لها').click(); await b(p, 'تخطي الراحة').click(); assert.equal((await S(p)).focus.current, null);
    await b(p, 'قراءة').click(); await b(p, '25 / 5').click(); await b(p, 'ابدأ التركيز').click(); await b(p, 'إنهاء').click(); assert.equal((await S(p)).focus.sessions.length, 1);
  });
  await step('نادي مربوط: تمّت تزيد العدّاد مرة، والإلغاء يرجّعه', async () => {
    await p.clock.setFixedTime(new Date('2027-01-05T00:40:00+03:00')); await p.reload(); assert.match(await p.locator('.date').innerText(), /الاثنين[\s\S]*الفجر/);
    await plan(); const gym = async () => ((await S(p)).days['2027-01-04'].marks[(await S(p)).habits.find(x => x.title === 'أسبوعية أ').id] || []).length, ev = () => p.locator('.ev', { hasText: 'نادي' });
    await evBox('نادي'); await ev().click(); await p.locator('dialog').getByRole('button', { name: 'تمّت', exact: true }).click(); await sheetGone(p); assert.equal(await gym(), 1);
    await evBox('نادي'); await ev().click(); await shot(p, '10-details'); await b(p, 'إلغاء علامة تمّت').click(); await sheetGone(p); assert.equal(await gym(), 0);
  });
  await step('تصحيح أمس، والسلسلة ما تعتمد على اليوم', async () => {
    await p.clock.setFixedTime(new Date('2027-01-05T09:00:00+03:00')); await p.reload(); await tab(p, 'المحاسبة'); await p.getByRole('checkbox', { name: 'عادة تجريبية 5، اثنين' }).click(); assert.match(await p.locator('.board-row').last().innerText(), /1 من 2/); assert.equal(await p.getByRole('checkbox', { name: 'عادة تجريبية 5، سبت' }).isDisabled(), true); await shot(p, '11-board'); await tab(p, 'اليوم'); assert.match(await p.locator('.ring').innerText(), /0%/); assert.equal(await p.locator('.streak b').innerText(), '1');
  });
  await step('محاسبة أمس: أختار سبب أو أكتبه، ويطلع في ملخص الأسبوع', async () => {
    await tab(p, 'المحاسبة'); await b(p, 'أمس').click(); await p.locator('.duty', { hasText: 'قراءة' }).getByRole('button').click(); await b(p, 'ما كان عندي وقت').click(); await sheetGone(p);
    await b(p, 'اليوم').first().click(); await b(p, 'ليش ما سويت: عادة تجريبية 2').click(); await p.getByLabel('أو اكتب السبب').fill('سبب <b>خاص</b>'); await shot(p, '20-why'); await b(p, 'احفظ السبب').click(); await sheetGone(p);
    assert.match(await p.locator('.duty', { hasText: 'تجريبية 2' }).innerText(), /السبب: سبب <b>خاص/); assert.match(await p.locator('main').innerText(), /وش عطّلك هذا الأسبوع[\s\S]*ما كان عندي وقت/); await p.evaluate(() => scrollTo(0, 0)); await shot(p, '21-day-review');
  });
  await step('التذكيرات: وقت لعادة وملف تقويم بتنبيهات', async () => {
    await tab(p, 'المزيد'); await p.locator('.link-row', { hasText: 'التذكيرات' }).click(); await p.getByLabel('عادة تجريبية 2', { exact: true }).fill('19:30'); await b(p, 'قبل 30 د').click(); assert.equal((await S(p)).habits.find(x => x.title === 'عادة تجريبية 2').remind, '19:30');
    await p.evaluate(() => { navigator.canShare = undefined; }); await shot(p, '22-remind'); const [d] = await Promise.all([p.waitForEvent('download'), b(p, 'أضفها لتقويم جوالي').click()]); assert.equal(d.suggestedFilename(), 'madar-reminders.ics'); assert.match(fs.readFileSync(await d.path(), 'utf8'), /BEGIN:VALARM/); await tab(p, 'اليوم');
  });
  await step('المراجعة: الأسئلة حرفيًا، والمسودة ما تضيع، والأولوية تظهر الأسبوع الجاي', async () => {
    await p.clock.setFixedTime(new Date('2027-01-08T17:00:00+03:00')); await p.reload(); assert.match(await p.locator('main').innerText(), /تذكير الجمعة/); await b(p, 'ابدأ المراجعة').click();
    const q = await p.locator('.question').allInnerTexts(); assert.deepEqual(q, ['إيش الأشياء اللي نجحت فيها هذا الأسبوع؟', 'وين صار التقصير أو "الزناوة"؟', 'إيش أهم أولوية واحدة للأسبوع الجاي؟']);
    await p.locator('textarea').nth(0).fill('إجابة تجريبية أ'); await p.reload(); await tab(p, 'المحاسبة'); assert.equal(await p.locator('textarea').nth(0).inputValue(), 'إجابة تجريبية أ');
    await p.locator('textarea').nth(1).fill('إجابة تجريبية ب'); await p.locator('textarea').nth(2).fill('أولوية أسبوعية تجريبية'); await p.evaluate(() => scrollTo(0, 0)); await shot(p, '11-review'); await b(p, 'احفظ المراجعة').click();
    await p.clock.setFixedTime(new Date('2027-01-10T09:00:00+03:00')); await p.reload(); assert.match(await p.locator('.focus-week').innerText(), /أولوية هذا الأسبوع\s+أولوية أسبوعية تجريبية/);
  });
  await step('الهدف المتأخر: 4 خيارات، والتوقيف مع سبب', async () => {
    await p.clock.setFixedTime(new Date('2027-01-24T09:00:00+03:00')); await p.reload(); await tab(p, 'الأهداف'); await shot(p, '12-goals');
    const o = p.locator('.offer'); assert.equal(await o.locator('button').count(), 4); await o.getByRole('button', { name: 'خفّف المستهدف' }).click(); await b(p, 'إغلاق').click(); await sheetGone(p); await o.getByRole('button', { name: 'خلّه زي ما هو' }).click(); assert.equal(await p.locator('.offer').count(), 0);
    await p.locator('.item .link-row').first().click(); await b(p, 'وقّف مؤقتًا').click(); await p.getByLabel('السبب (اختياري)').fill('سبب تجريبي'); await b(p, 'تأكيد').click(); await sheetGone(p); const l = (await S(p)).log.at(-1); assert.deepEqual([l.from, l.to, l.reason], ['active', 'paused', 'سبب تجريبي']); await p.locator('.link-row', { hasText: 'هدف ' }).last().click(); await b(p, 'رجّع التشغيل').click();
  });
  await step('العادات: إضافة، تفعيل من المكتبة، توقيف، سجل', async () => {
    await tab(p, 'المزيد'); await p.locator('.link-row', { hasText: 'العادات' }).click(); await shot(p, '13-habits');
    await b(p, 'اختر عادات جاهزة').click(); assert.equal(await b(p, 'ورد القرآن').count(), 1); await b(p, 'أذكار الصباح').click(); await p.getByLabel('وقت أذكار الصباح').fill('06:00'); await shot(p, '23-pick'); await b(p, 'أضف اللي اخترته').click(); await sheetGone(p); assert.deepEqual((({ title, kind, remind }) => [title, kind, remind])((await S(p)).habits.at(-1)), ['أذكار الصباح', 'daily', '06:00']);
    await p.locator('.link-row', { hasText: 'أذكار الصباح' }).click(); await b(p, 'احذف العادة').click(); await b(p, 'احذف').click(); await sheetGone(p);
    await b(p, 'أضف عادة').click(); await b(p, 'احفظ').click(); assert.match(await p.locator('dialog .error').innerText(), /اسم العادة/); await p.getByLabel('العادة', { exact: true }).fill('عادة تجريبية 6'); await b(p, 'احفظ').click(); await sheetGone(p);
    await p.locator('.link-row', { hasText: 'تجريبية 6' }).click(); await b(p, 'احذف العادة').click(); await b(p, 'احذف').click(); await sheetGone(p); await p.locator('.link-row', { hasText: 'أسبوعية ب' }).click(); await b(p, 'أرشف').click(); await b(p, 'تأكيد').click(); await sheetGone(p);
    const s = await S(p); assert.equal(s.habits.length, 7); assert.equal(s.habits.find(x => x.title === 'أسبوعية ب').status, 'archived'); assert.equal(s.days['2027-01-04'].habits.length, 7);
    await p.locator('.link-row', { hasText: 'أسبوعية ب' }).click(); assert.match(await p.locator('dialog').innerText(), /سجل التغييرات/); await b(p, 'إغلاق').click();
  });
  await step('الهدف: نتيجة من مثال، ونظام من عادة حالية وعادة جديدة، والعلامة وحدة في كل مكان', async () => {
    await tab(p, 'الأهداف'); await b(p, 'أضف هدف').click(); await b(p, 'أقرأ 10 كتب').click(); await shot(p, '24-goal'); await b(p, 'التالي: النظام').click(); assert.equal(await p.getByLabel('مين تبغى تصير؟ (اختياري)').inputValue(), 'شخص يقرأ كل يوم');
    await b(p, 'قراءة 20 دقيقة').click(); await p.getByLabel('وقت قراءة 20 دقيقة').fill('18:30'); await b(p, 'عادة تجريبية 1').click(); await p.evaluate(() => { document.querySelector('dialog').scrollTop = 0; }); await shot(p, '25-system'); await b(p, 'احفظ النظام').click(); await sheetGone(p);
    let s = await S(p), g = s.goals.at(-1); const made = s.habits.at(-1); assert.deepEqual([g.title, g.target, g.system], ['أقرأ 10 كتب', 10, [s.habits.find(x => x.title === 'عادة تجريبية 1').id, made.id].sort((a, c) => g.system.indexOf(a) - g.system.indexOf(c))]); assert.deepEqual([made.title, made.remind], ['قراءة 20 دقيقة', '18:30']);
    const c = p.locator('.goal', { hasText: 'أقرأ 10 كتب' }); await c.getByRole('checkbox', { name: 'قراءة 20 دقيقة' }).click(); assert.match(await c.innerText(), /1 من 1 يوم/); await p.getByLabel('حدّث نتيجة أقرأ 10 كتب').click(); await p.locator('dialog input').fill('3'); await b(p, 'احفظ').click(); await sheetGone(p); assert.match(await c.innerText(), /30%/); await c.scrollIntoViewIfNeeded(); await shot(p, '26-goals');
    await tab(p, 'اليوم'); assert.equal(await p.getByRole('checkbox', { name: 'قراءة 20 دقيقة' }).getAttribute('aria-checked'), 'true'); assert.match(await p.locator('.wisdom').innerText(), /[a-z]/i);
    await tab(p, 'الأهداف'); await b(p, 'أضف هدف').click(); await b(p, 'أعدّل جسمي').click(); await b(p, 'التالي: النظام').click(); await b(p, 'إغلاق').click(); await sheetGone(p); await b(p, 'حدّث نتيجة أعدّل جسمي').click(); s = await S(p); assert.deepEqual([s.goals.at(-1).target, s.goals.at(-1).current], [1, 1]);
    for (const t of ['أقرأ 10 كتب', 'أعدّل جسمي']) { await p.locator('.link-row', { hasText: t }).click(); await b(p, 'احذف الهدف').click(); await b(p, 'احذف').click(); await sheetGone(p); } await tab(p, 'المزيد'); await p.locator('.link-row', { hasText: 'العادات' }).click();
  });
  await step('المحاور والوسوم: إضافة وتغيير اسم وحذف', async () => {
    await b(p, 'رجوع').click(); await p.locator('.link-row', { hasText: 'المحاور' }).click(); await p.getByLabel('المحاور: اسم جديد').fill('محور ثاني'); await b(p, 'أضف إلى المحاور').click(); await p.getByLabel('وسوم التركيز: اسم جديد').fill('constructor'); await b(p, 'أضف إلى وسوم التركيز').click(); assert.equal((await S(p)).tags.length, 2);
    await p.locator('.item', { hasText: 'محور ثاني' }).getByRole('button', { name: 'تعديل' }).click(); await p.getByLabel('الاسم', { exact: true }).fill('محور ثالث'); await b(p, 'احفظ').click(); await sheetGone(p); await shot(p, '18-lists'); await p.locator('.item', { hasText: 'محور ثالث' }).getByRole('button', { name: 'حذف' }).click(); assert.deepEqual((await S(p)).pillars, ['المال']);
  });
  await step('الإجازة تخفي المحاضرات، والقوالب تتعدل', async () => {
    await b(p, 'رجوع').click(); await p.locator('.link-row', { hasText: 'الفصول' }).click(); await b(p, 'أضف إجازة').click(); await p.getByLabel('من').fill('2027-01-24'); await p.getByLabel('إلى').fill('2027-01-30'); await b(p, 'احفظ').click(); await sheetGone(p); await shot(p, '14-sched-setup');
    await p.locator('.item', { hasText: 'اجتماع' }).getByRole('button', { name: 'تعديل' }).click(); await p.getByLabel('الاسم').fill('اجتماع تجريبي'); await b(p, 'احفظ').click(); await sheetGone(p); assert.equal((await S(p)).schedule.presets[0].title, 'اجتماع تجريبي');
    await tab(p, 'اليوم'); await plan(); await b(p, 'التالي').click(); assert.equal(await p.locator('.ev', { hasText: 'محاضرة تجريبية' }).count(), 0); await tab(p, 'اليوم');
  });
  let file;
  await step('التصدير والاستيراد والمسح بتأكيدين، ورفض الملف الخربان بدون لمس البيانات', async () => {
    await tab(p, 'المزيد'); if (await b(p, 'رجوع').count()) await b(p, 'رجوع').click();
    await p.locator('summary').click(); await b(p, 'أخّر الفجر دقيقة').click(); await p.evaluate(() => scrollTo(0, 0)); await shot(p, '15-settings');
    const [d] = await Promise.all([p.waitForEvent('download'), b(p, 'صدّر نسخة').click()]); assert.equal(d.suggestedFilename(), 'madar2027-backup-2027-01-24.json'); file = await d.path();
    const before = await S(p); assert.equal(before.settings.lastBackup, '2027-01-24');
    const imp = async f => { const [c] = await Promise.all([p.waitForEvent('filechooser'), b(p, 'استورد نسخة').click()]); await c.setFiles(f); };
    await imp({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"madar2027","data":{"schema":1}}') }); assert.match(await p.locator('dialog').innerText(), /ما قدرنا/); await b(p, 'إغلاق').click(); await sheetGone(p); assert.deepEqual(await S(p), before);
    await b(p, 'امسح كل شي').click(); await b(p, 'كمّل').click(); await b(p, 'رجوع').click(); await sheetGone(p); assert.deepEqual(await S(p), before);
    await b(p, 'امسح كل شي').click(); await b(p, 'كمّل').click(); await b(p, 'امسح نهائيًا').click(); await sheetGone(p); assert.equal((await S(p)).goals.length, 0);
    await tab(p, 'اليوم'); assert.equal(await p.locator('.setup').count(), 1); await tab(p, 'المزيد'); await imp({ name: 'b.json', mimeType: 'application/json', buffer: fs.readFileSync(file) }); assert.match(await p.locator('dialog table').innerText(), /أهداف\s+2\s+0/); await b(p, 'استبدل الحالي').click(); await sheetGone(p); assert.deepEqual(await S(p), before);
  });
  await step('الثيم الفاتح', async () => { await b(p, 'فاتح').click(); await p.locator('#toast').evaluate(e => e.replaceChildren()); await tab(p, 'اليوم'); await shot(p, '16-light'); assert.equal(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(241, 245, 249)'); });
  await step('فشل الحفظ يطلع تنبيه', async () => {
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('x', 'QuotaExceededError'); }; }); await p.locator('.habit').first().click(); assert.match(await p.locator('.banner').innerText(), /ما قدرنا نحفظ/); await noOverflow(p);
  });
  await step('كل الأزرار 44px على الأقل ولها اسم، وما فيه تمرير أفقي', async () => {
    const small = []; const scan = async n => { small.push(...await p.evaluate(n => [...document.querySelectorAll('button, select, input, textarea, summary')].filter(e => e.checkVisibility()).flatMap(e => { const r = e.getBoundingClientRect(); return e.matches('.ev') ? [] : (r.height < 43.5 || r.width < 43 || !(e.getAttribute('aria-label') || e.innerText || e.labels?.length)) ? [`${n}: ${e.className} ${e.innerText?.slice(0, 20)} ${r.width | 0}x${r.height | 0}`] : []; }), n)); await noOverflow(p); };
    for (const t of ['اليوم', 'الأهداف', 'المحاسبة', 'المزيد']) { await tab(p, t); await scan(t); } await p.locator('.link-row', { hasText: 'مؤقت' }).click(); await scan('التركيز'); await tab(p, 'المزيد'); for (const x of ['العادات', 'التذكيرات', 'المحاور', 'الفصول']) { await p.locator('.link-row', { hasText: x }).click(); await scan(x); await b(p, 'رجوع').click(); }
    await tab(p, 'اليوم'); await plan(); await scan('يوم'); await view('شهر'); await scan('شهر'); await view('أسبوع'); await scan('أسبوع'); await b(p, 'أضف للجدول').click(); await b(p, 'نادي').click(); await scan('نموذج'); assert.deepEqual(small, []);
  });
  await p.context().close();

  await Promise.all(side);
  await step('ما فيه أخطاء في الكونسول', async () => assert.deepEqual(errors, []));
  await browser.close(); server.close();
  console.log(`${results.filter(Boolean).length}/${results.length} نجح`); process.exit(results.every(Boolean) ? 0 : 1);
})();
