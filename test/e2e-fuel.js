// 주유소·가스충전소 찾기(v6.8) 시험(가짜 네트워크, 지어낸 주유소): node test/e2e-fuel.js
//  · 목록: 첫 화면의 칩, 가까운 순서, 앱에 든 것과 지도 자료 합치기, 가스충전소로 바꾸고 기억하기, 고속도로 안, 영업 확인, 더 보기
//  · 장소 카드(지도 앱에서 값·영업시간), 지도에서 보기, 검색 칸의 말, 가는 길에서 골라 경유지로
//  · 차량 안내 중: 주유기 단추 → 지나는 순서·어느 쪽 → 들렀다 가기, 지나친 곳, 모의 주행, 도보에는 없음
//  · 서버에 닿지 않을 때, 위치를 모를 때, 파일로 연 화면, 브이월드 키, 밤·좁은 화면·가로
const { chromium } = require('playwright');
const path = require('path'), assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 14).join(' ')); } };
const DEST = { name: '시험극장', addr: '서울 가상구 대학로 101', lat: F.P.G[1], lon: F.P.G[0] };
const FILE = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');

async function open(browser, { w = 390, h = 844, st = {}, gps = true, file = false, mobile = true, ios = false, db = F.FUEL_DB, prep = null, late = false } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', ...(mobile ? { hasTouch: true, isMobile: true, userAgent: ios ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' : 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36' } : {}) });
  const log = await mock.install(c, {});
  await mock.site(c);
  await c.route(mock.SITE + 'fuel.json', r => { log.push('fuel.json'); return db ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(db) }) : r.abort(); });
  if (prep) prep(log);
  await c.addInitScript(([s, me, gps, late]) => {
    try { if (!localStorage.getItem('gilnavi.v1')) localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false, ...s }, meta: { ko: 1 } })); } catch (e) { /* 무시 */ }
    const pos = { coords: { longitude: me[0], latitude: me[1], accuracy: 6, speed: 0, heading: null }, timestamp: Date.now() };
    const g = { watchPosition: (f, bad) => { if (late) window.__gps = () => f(pos); else setTimeout(() => (gps ? f(pos) : bad({ code: 1, message: 'denied' })), 0); return 1; }, clearWatch() {}, getCurrentPosition: (f, bad) => (late ? null : gps ? f(pos) : bad && bad({ code: 1 })) };
    Object.defineProperty(navigator, 'geolocation', { get: () => g });
  }, [st, F.P.A, gps, late]);
  const p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  if (late) { await p.goto(mock.SITE); await p.waitForFunction(() => window.__navi && !document.getElementById('boot'), null, { timeout: 20000 }); } else await ready(p, gps, file ? FILE : mock.SITE);
  return { c, p, log, errs };
}
async function ready(p, gps = true, url = mock.SITE) {
  await p.goto(url);
  await p.waitForFunction(g => window.__navi && !document.getElementById('boot') && (g ? window.__navi.S.gps === 'ok' : ['denied', 'localfile'].includes(window.__navi.S.gps)), gps, { timeout: 20000 });
  await p.waitForTimeout(80);
}
const txt = (p, s) => p.$eval(s, e => (e.closest('[hidden]') ? null : e.innerText.replace(/\s+/g, ' ').trim())).catch(() => null);
const rows = (p, at = '#fuelList > ul') => p.$$eval(at + ' .fuel__it', L => L.map(e => ({ name: e.querySelector('.item__name').textContent, sub: e.querySelector('.item__addr').textContent.trim(), b: (e.querySelector('.fuel__b') || {}).textContent || '', d: e.querySelector('.item__dist').textContent })));
const calm = p => p.waitForFunction(() => document.querySelector('#fuelN') && window.__navi.FU.busy === false && !document.querySelector('.fuel__wait'), null, { timeout: 15000 });      // 다 찾을 때까지
const pick = (p, name) => p.click(`#fuelBox .fuel__it:has(.item__name:text-is("${name}"))`);
const seg = (p, s) => p.click(`#fuelBox .seg button:text-is("${s}")`);
const wide = p => p.evaluate(() => { const o = document.querySelector('.ov__body') || document.body; return Math.max(document.documentElement.scrollWidth - innerWidth, o.scrollWidth - o.clientWidth); });
const route = async (p, o = {}) => { await p.evaluate(([d, m]) => window.__navi.startTrip(d, { mode: m }), [DEST, o.mode || 'car']); await p.waitForFunction(() => { const y = window.__navi.S.trip; return y && !y.loading && y.routes.length; }, null, { timeout: 30000 }); };
// 현재 위치를 길 위의 그 자리로(안내 중)
const move = (p, lon, lat, brg = 0, v = 11) => p.evaluate(([lon, lat, b, v]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 5, speed: v, heading: b }, timestamp: Date.now() }), [lon, lat, brg, v]);

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const done = async (x, name) => { t(`${name}: 화면 오류 없음`, () => assert.deepStrictEqual(x.errs, [])); await x.c.close(); };

  console.log('목록');
  let x = await open(browser), { p, log } = x, v;
  t('여는 것만으로는 목록도 서버도 부르지 않는다', () => assert.deepStrictEqual(log.filter(s => /fuel/.test(s)), []));
  const chip = await txt(p, '#chipFuel');
  await p.click('#chipFuel'); await calm(p);
  v = { title: await txt(p, '#overlay h1'), n: await txt(p, '#fuelN'), L: await rows(p), seg: await p.$$eval('#fuelBox .seg button', B => B.map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))), src: await txt(p, '#fuelSrc'), X: await rows(p, '#fuelXway'), price: await txt(p, '#fuelPrice'), op: await p.getAttribute('#fuelOpinet', 'href') };
  t('첫 화면 위의 ‘주유소’ 칩 → 가까운 순서', () => {
    assert.strictEqual(chip, '주유소'); assert.strictEqual(v.title, '주유소·가스충전소'); assert.strictEqual(v.n, '가까운 주유소 15곳');
    assert.deepStrictEqual(v.L.slice(0, 4).map(r => [r.name, r.b]), [['라온주유소', '알뜰'], ['가온주유소', 'SK'], ['주유소', ''], ['다솜주유소/충전소', '현대']]);
    const m = v.L.map(r => (/km/.test(r.d) ? parseFloat(r.d) * 1000 : parseFloat(r.d))); assert(m.every((d, i) => !i || d >= m[i - 1]), v.L.map(r => r.d).join(' '));
  });
  t('지도 자료의 같은 곳은 하나로, 이름 없는 곳은 길 이름을 주소로, 수소충전소는 없다', () => { assert(!v.L.some(r => r.name === 'SK에너지')); assert.match(v.L[2].sub, /이름없는길/); assert(!v.L.some(r => /수소/.test(r.name))); });
  t('영업하는지 모르는 곳은 표시', () => assert.match(v.L[0].sub, /^영업 확인 필요 · 서울 가상구 라온로 1$/));
  t('도착지가 없으면 종류만 고른다', () => assert.deepStrictEqual(v.seg, ['주유소*', '가스충전소(LPG)']));
  t('고속도로 휴게소 안은 아래에 따로', () => assert.deepStrictEqual(v.X.map(r => r.name), ['마루(서울방향)주유소']));
  t('값은 오피넷 앱으로(플레이 스토어의 그 앱), 자료의 출처', () => { assert.match(v.price, /값 비교는 오피넷 앱에서/); assert(v.op.startsWith('intent://details?id=com.lge.opinet#Intent;scheme=market;'), v.op); assert.match(v.src, /앱에 든 주유소 29곳: 지방자치단체 「전국주유소표준데이터」\(2026년 10월 기준, 자료를 낸 시·군·구만\)\. 지도 자료: OpenStreetMap\(Photon\)/); });
  t('지도 자료는 한 번(둘레 5km), 목록 파일도 한 번', () => assert.deepStrictEqual(log.filter(s => /^fuel/.test(s)), ['fuel.json', 'fuel 37.56650,126.97800 r=5 n=50']));
  await p.click('#fuelMore'); const more = (await rows(p)).length;
  t('더 보기', () => assert(more > 25, String(more)));
  await seg(p, '가스충전소(LPG)'); await calm(p);
  v = { n: await txt(p, '#fuelN'), L: await rows(p), src: await txt(p, '#fuelSrc') };
  t('가스충전소(LPG): 이름으로 가려낸 곳과 ‘주유소/충전소’', () => { assert.strictEqual(v.n, '가까운 가스충전소 2곳'); assert.deepStrictEqual(v.L.map(r => [r.name, r.b]), [['E1 하늘충전소', 'E1'], ['다솜주유소/충전소', '현대']]); assert.match(v.src, /이름을 보고 가려내므로 빠진 곳/); });
  await p.goBack(); await p.waitForTimeout(400);
  const bk = await p.evaluate(() => (window.__navi ? [window.__navi.S.screen, document.querySelector('#overlay').hidden, document.querySelector('#chipFuel').innerText.trim()] : '앱이 닫힘'));
  t('휴대폰의 ‘뒤로’를 누르면 목록만 닫힌다', () => assert.deepStrictEqual(bk, ['home', true, '가스충전소']));
  await ready(p); const chip2 = await txt(p, '#chipFuel'); await p.click('#chipFuel'); await calm(p); const n2 = await txt(p, '#fuelN');
  t('마지막에 고른 종류를 기억한다(다시 켜도)', () => { assert.strictEqual(chip2, '가스충전소'); assert.match(n2, /^가까운 가스충전소 2곳/); });

  console.log('장소 카드·지도');
  await seg(p, '주유소'); await calm(p); await pick(p, '가온주유소'); await p.waitForTimeout(80);
  v = { scr: await p.evaluate(() => window.__navi.S.screen), name: await txt(p, '.place__name'), meta: await txt(p, '.place__meta'), card: await txt(p, '#fuelCard'), k: await p.getAttribute('#fuelKakao', 'href'), nv: !!await p.$('button#fuelNaver'), acts: await p.$$eval('.place__acts .btn', B => B.map(b => b.textContent.trim())) };
  t('이름·상표·주소와 지도 앱 단추', () => { assert.deepStrictEqual([v.scr, v.name], ['place', '가온주유소']); assert.match(v.meta, /^SK 주유소 · 서울 가상구 가온로 12 · 여기서 340m/); assert.match(v.card, /값과 영업시간은 지도 앱에서/); assert(v.k.startsWith(`intent://search?q=${encodeURIComponent('가온주유소 가상구')}&p=37.569500,126.978350#Intent;scheme=kakaomap;`), v.k); assert(v.nv); assert.deepStrictEqual(v.acts, ['여기로 길 안내', '저장']); });
  await p.goBack(); await p.click('#chipFuel'); await calm(p); await pick(p, '라온주유소'); await p.waitForTimeout(60); const q1 = await txt(p, '#fuelCard .warnline');
  await p.goBack(); await p.click('#chipFuel'); await calm(p); await pick(p, '마루(서울방향)주유소'); await p.waitForTimeout(60); const q2 = await txt(p, '#fuelCard .warnline');
  t('영업 확인·고속도로 안이라는 말이 카드에도', () => { assert.match(q1, /영업하는지 확인되지 않은 곳/); assert.match(q2, /고속도로를 달리고 있을 때만/); });
  await p.click('.place__acts .btn--primary'); await p.waitForFunction(() => window.__navi.S.screen === 'preview'); const go = await p.evaluate(() => window.__navi.S.trip.dest.name);
  t('여기로 길 안내', () => assert.strictEqual(go, '마루(서울방향)주유소'));
  await p.evaluate(() => { window.__navi.S.trip = null; }); await ready(p);
  await p.click('#chipFuel'); await calm(p); await p.click('#fuelMap'); await p.waitForTimeout(700);
  v = await p.evaluate(() => { const S = window.__navi.S; return { scr: S.screen, q: document.querySelector('#q').value, n: S.results.items.length, first: S.results.items[0].name, hint: !!document.querySelector('#fuelHint') }; });
  t('지도에서 보기: 검색 결과로, 목록으로 돌아가는 단추', () => assert.deepStrictEqual(v, { scr: 'search', q: '주유소', n: 30, first: '라온주유소', hint: true }));
  await p.evaluate(() => window.__navi.MV.onHitClick(1)); await p.waitForTimeout(60); const hit = [await txt(p, '.place__name'), !!await p.$('#fuelCard')];
  t('지도의 번호를 누르면 그 주유소의 카드', () => assert.deepStrictEqual(hit, ['가온주유소', true]));
  await done(x, '목록·카드');

  console.log('검색 칸');
  x = await open(browser); ({ p, log } = x);
  const type = async s => { await p.click('#q'); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'q'); await p.fill('#q', ''); await p.keyboard.type(s); await p.waitForTimeout(100); };
  await type('주유소'); const h0 = await txt(p, '#fuelHint'); await p.keyboard.press('Enter'); await calm(p);
  v = { title: await txt(p, '#overlay h1'), n: await txt(p, '#fuelN'), ph: log.filter(s => /^photon /.test(s)).length };
  t('‘주유소’를 치면 단추가 나오고, 엔터를 누르면 바로 목록(이름 검색은 하지 않는다)', () => { assert.strictEqual(h0, '주유소 보기 가까운 순서로'); assert.deepStrictEqual([v.title, v.ph], ['주유소·가스충전소', 0]); assert.match(v.n, /^가까운 주유소/); });
  await p.goBack(); await type('LPG 충전소'); await p.keyboard.press('Enter'); await calm(p); const n3 = await txt(p, '#fuelN');
  t('‘LPG 충전소’는 가스충전소 목록', () => assert.match(n3, /^가까운 가스충전소 2곳/));
  await p.goBack(); await p.evaluate(() => { window.__navi.S.results = null; }); await type('가온주유소'); await p.keyboard.press('Enter'); await p.waitForFunction(() => window.__navi.S.results && !window.__navi.S.searching, null, { timeout: 20000 });
  v = { ov: await p.$eval('#overlay', e => e.hidden), hint: !!await p.$('#fuelHint') };
  t('이름이 붙은 ‘가온주유소’는 보통 검색, 단추는 그대로', () => assert.deepStrictEqual(v, { ov: true, hint: true }));
  await done(x, '검색 칸');

  console.log('가는 길에서 골라 경유지로');
  x = await open(browser); ({ p, log } = x);
  await route(p);
  await p.click('button:has-text("경유지 추가")'); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'q');
  const h1 = await txt(p, '#fuelStop'); await p.click('#fuelStop'); await calm(p);
  v = { seg: await p.$$eval('#fuelBox .seg button', B => B.map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))), n: await txt(p, '#fuelN'), L: await rows(p) };
  t('경유지를 찾는 빈 칸에 ‘가는 길 주유소·가스충전소’ → 지나는 순서와 어느 쪽', () => {
    assert.match(h1, /^가는 길 주유소·가스충전소/); assert.deepStrictEqual(v.seg, ['주유소*', '가스충전소(LPG)', '내 근처', '가는 길*', '도착지 근처']);
    assert.strictEqual(v.n, '가는 길 주유소 4곳 · 지나는 순서'); assert.deepStrictEqual(v.L.map(r => r.name), ['가온주유소', '다솜주유소/충전소', '나래셀프주유소', '새별주유소']);
    assert.deepStrictEqual(v.L.map(r => (r.sub.match(/^길 (오른쪽|왼쪽)/) || [])[1]), ['오른쪽', '오른쪽', '왼쪽', '왼쪽']); assert(v.L.every(r => / 앞$/.test(r.d)), v.L.map(r => r.d).join());
  });
  await seg(p, '도착지 근처'); await calm(p); const nd = (await rows(p))[0].name; await seg(p, '가는 길'); await calm(p);
  await pick(p, '나래셀프주유소'); await p.waitForTimeout(80); const act = await txt(p, '.place__acts .btn--primary');
  await p.click('.place__acts .btn--primary'); await p.waitForFunction(() => window.__navi.S.screen === 'preview' && !window.__navi.S.trip.loading);
  const st = await p.evaluate(() => window.__navi.S.trip.stops.map(s => s.name));
  t('도착지 근처, 경유지로 추가', () => { assert.strictEqual(nd, '새별주유소'); assert.strictEqual(act, '경유지로 추가'); assert.deepStrictEqual(st, ['나래셀프주유소']); });
  await done(x, '경유지');
  // 이미 경유지가 있을 때: 지나는 차례에 맞는 자리에(뒤에 붙이면 갔던 길을 되돌아간다)
  const withStop = (p, where) => p.evaluate(w => { const n = window.__navi.S, r = w === 'nav' ? n.nav.route : n.trip.routes[n.trip.sel], q = { name: '라온공원', addr: '', lat: 37.5745, lon: 126.984 }, at = 1500; if (w === 'nav') n.nav.stops = [q]; else n.trip.stops = [q]; const i = r.steps.findIndex(s => s.at > at), a = r.steps[i - 1]; r.steps.splice(i, 0, { ...a, kind: 'waypoint', at, voice: true, name: '', leg: 0 }); }, where);
  for (const [name, want] of [['가온주유소', ['가온주유소', '라온공원']], ['나래셀프주유소', ['라온공원', '나래셀프주유소']]]) {
    x = await open(browser); ({ p } = x);
    await route(p); await withStop(p, 'trip');
    await p.evaluate(() => { window.__navi.S.pick = 'stop'; window.__navi.openFuel('gas', 'way'); }); await calm(p); await pick(p, name); await p.waitForTimeout(80);
    await p.click('.place__acts .btn--primary'); await p.waitForFunction(() => window.__navi.S.screen === 'preview'); const a = await p.evaluate(() => window.__navi.S.trip.stops.map(s => s.name));
    await done(x, `경로 화면 ${name}`);
    x = await open(browser); ({ p } = x);
    await route(p); await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.lastSt); await withStop(p, 'nav');
    await p.click('#gFuel'); await calm(p); await pick(p, name); await p.click('#dialog .btn:has-text("들렀다 가기")'); await p.waitForFunction(() => window.__navi.S.nav.stops.length === 2, null, { timeout: 8000 }); const b = await p.evaluate(() => window.__navi.S.nav.stops.map(s => s.name));
    t(`경유지가 있을 때 ${name}: 지나는 차례에 맞게`, () => assert.deepStrictEqual([a, b], [want, want]));
    await done(x, `안내 ${name}`);
  }

  console.log('차량 안내 중');
  x = await open(browser); ({ p, log } = x);
  await route(p); await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.lastSt); await p.waitForTimeout(300);
  const vis = await p.$eval('#gFuel', e => ({ show: getComputedStyle(e).display !== 'none', h: Math.round(e.getBoundingClientRect().height), l: e.getAttribute('aria-label') }));
  await p.click('#gFuel'); await calm(p);
  v = { L: await rows(p), n: await txt(p, '#fuelN'), price: await p.$('#fuelPrice'), map: await p.$('#fuelMap'), size: await p.$eval('#fuelBox .item__name', e => parseFloat(getComputedStyle(e).fontSize)) };
  await p.screenshot({ path: 'test/out/fuel-guide-list.png' });
  t('아래 막대의 주유기 단추 → 가는 길 목록(글자가 크고, 다른 앱으로 나가는 단추는 없다)', () => { assert(vis.show && vis.h >= 48, JSON.stringify(vis)); assert.strictEqual(vis.l, '가는 길 주유소·가스충전소'); assert.strictEqual(v.n, '가는 길 주유소 4곳 · 지나는 순서'); assert.strictEqual(v.L[0].name, '가온주유소'); assert(!v.price && !v.map); assert(v.size >= 18); });
  await p.click('#fuelBox .fuel__it'); await p.waitForSelector('#dialog:not([hidden])'); const ask = await txt(p, '#dialog'); await p.click('#dialog .btn:has-text("취소")'); await p.waitForTimeout(80);
  const still = await p.evaluate(() => [window.__navi.S.nav.stops.length, document.querySelector('#overlay').hidden]);
  t('누르면 먼저 묻는다. 취소하면 그대로', () => { assert.match(ask, /‘가온주유소’에 들렀다 갈까요\? 3\d\dm 앞입니다/); assert.deepStrictEqual(still, [0, false]); });
  await p.evaluate(() => { document.querySelector('#overlay .ov__head button').click(); });
  for (let i = 0; i <= 9; i++) { await move(p, F.P.A[0], F.P.A[1] + 0.0004 * i); await p.waitForTimeout(60); }      // 400m 를 지나감
  await p.click('#gFuel'); await calm(p); const after = (await rows(p)).map(r => r.name);
  t('지나친 곳은 빠진다', () => assert.deepStrictEqual(after, ['다솜주유소/충전소', '나래셀프주유소', '새별주유소']));
  const n0 = log.filter(s => /^valhalla-costing/.test(s)).length;
  await pick(p, '다솜주유소/충전소'); await p.click('#dialog .btn:has-text("들렀다 가기")'); await p.waitForFunction(k => window.__navi.S.nav && window.__navi.S.nav.stops.length === 1 && document.querySelector('#overlay').hidden, null, { timeout: 8000 }); await p.waitForTimeout(1500);
  v = await p.evaluate(() => ({ stops: window.__navi.S.nav.stops.map(s => s.name), scr: window.__navi.S.screen, dest: window.__navi.S.nav.dest.name })); const n1 = log.filter(s => /^valhalla-costing/.test(s)).length;
  t('들렀다 가기: 경유지로 넣고 길을 다시 찾는다', () => { assert.deepStrictEqual(v, { stops: ['다솜주유소/충전소'], scr: 'guide', dest: '시험극장' }); assert(n1 > n0, `${n0} ${n1}`); });
  await done(x, '안내');

  x = await open(browser); ({ p } = x);
  await route(p); await p.click('.go .btn:has-text("모의")'); await p.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.lastSt); await p.click('#gFuel'); await calm(p);
  await p.click('#fuelBox .fuel__it:last-child'); await p.waitForTimeout(150); const sim = [await txt(p, '#toast'), await p.evaluate(() => window.__navi.S.nav.stops.length)];
  t('모의 주행에서는 보기만', () => assert.deepStrictEqual(sim, ['모의 주행에서는 들를 곳을 넣을 수 없습니다', 0]));
  await done(x, '모의 주행');
  x = await open(browser); ({ p } = x);
  await route(p, { mode: 'walk' }); await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav); await p.waitForTimeout(200);
  const walk = await p.$eval('#gFuel', e => getComputedStyle(e).display);
  t('걸어가는 안내에는 주유기 단추가 없다', () => assert.strictEqual(walk, 'none'));
  await done(x, '도보');

  console.log('되지 않을 때');
  x = await open(browser, { prep: l => { l.fuelDown = true; } }); ({ p } = x);
  await p.click('#chipFuel'); await calm(p); v = { L: (await rows(p)).length, e: await txt(p, '#fuelErr') };
  await seg(p, '가스충전소(LPG)'); await calm(p); const e2 = [(await rows(p)).map(r => r.name), await txt(p, '#fuelErr')];
  t('지도 자료에 닿지 않으면 앱에 든 목록만, 까닭을 적는다', () => { assert.strictEqual(v.L, 15); assert.match(v.e, /앱에 든 목록만 보여 줍니다/); assert.deepStrictEqual(e2[0], ['다솜주유소/충전소']); });
  await done(x, '서버 없음');
  x = await open(browser, { db: null }); ({ p, log } = x);
  await p.click('#chipFuel'); await calm(p); v = { L: (await rows(p)).map(r => r.name), e: await p.$('#fuelErr'), src: await txt(p, '#fuelSrc') };
  t('목록 파일을 못 받으면 지도 자료로', () => { assert.deepStrictEqual(v.L, ['SK에너지', '주유소', '새별주유소']); assert(!v.e); assert.match(v.src, /^지도 자료: /); });
  await done(x, '목록 없음');
  x = await open(browser, { gps: false }); ({ p } = x);
  await p.click('#chipFuel'); await calm(p); v = { note: await txt(p, '#fuelList .note'), n: (await rows(p)).length };
  t('위치를 모르면 지도 가운데에서', () => { assert.match(v.note, /지도 가운데에서 잰 거리/); assert(v.n > 0); });
  await done(x, '위치 없음');
  // 켜자마자 열어 위치가 늦게 잡힐 때: 목록을 연 지 1초 뒤 · 5초 뒤(그 사이에는 지도 가운데에서)
  for (const late of [1000, 5000]) {
    x = await open(browser, { late: true }); ({ p, log } = x);
    await p.click('#chipFuel'); await p.waitForTimeout(120); const g0 = await txt(p, '#fuelGps');
    await p.waitForTimeout(late); await p.evaluate(() => window.__gps());
    await p.waitForFunction(() => window.__navi.S.me, null, { timeout: 15000 }); await p.waitForTimeout(700); await calm(p);
    v = { L: (await rows(p)).slice(0, 2).map(r => [r.name, r.d]), note: await p.$('#fuelList .note') };
    t(`위치가 ${late / 1000}초 뒤에 잡히면 그 자리에서`, () => { assert.strictEqual(g0, '현재 위치를 찾는 중입니다…'); assert.deepStrictEqual(v.L, [['라온주유소', '100m'], ['가온주유소', '340m']]); assert(!v.note); });
    await done(x, `늦은 위치 ${late / 1000}초`);
  }
  x = await open(browser, { gps: false, file: true }); ({ p, log } = x);
  await p.click('#chipFuel'); await calm(p); v = { L: (await rows(p)).map(r => r.name), j: log.filter(s => s === 'fuel.json').length };
  t('파일로 연 화면(PC용 html)에서도 지도 자료로 찾는다', () => { assert(v.L.length >= 2, v.L.join()); assert.strictEqual(v.j, 0); });
  await done(x, '파일');
  x = await open(browser, { st: { vworldKey: 'TESTKEY' } }); ({ p, log } = x);
  await p.click('#chipFuel'); await calm(p); const a1 = await rows(p); await seg(p, '가스충전소(LPG)'); await calm(p); const a2 = (await rows(p)).map(r => r.name), src = await txt(p, '#fuelSrc');
  t('브이월드 키가 있으면 거기서도. 전기차 충전소는 없다', () => { assert(a1.some(r => r.name === '샛별주유소')); assert.deepStrictEqual(a2, ['샛별LPG충전소', 'E1 하늘충전소', '다솜주유소/충전소']); assert.match(src, /지도 자료: 브이월드 · OpenStreetMap/); });
  await done(x, '브이월드');

  console.log('화면 크기');
  for (const [name, w, h, theme, mobile] of [['phone', 390, 844, 'day', true], ['small', 320, 640, 'night', true], ['land', 844, 390, 'day', true], ['pc', 1280, 800, 'day', false]]) {
    x = await open(browser, { w, h, st: { theme }, mobile, ios: name === 'small' }); ({ p } = x);
    await p.screenshot({ path: `test/out/fuel-${name}-home.png` });
    await p.click('#chipFuel'); await calm(p); await p.waitForTimeout(100);
    const o1 = await wide(p); await p.screenshot({ path: `test/out/fuel-${name}-list.png` });
    const tiny = await p.$$eval('#fuelBox .fuel__it, #fuelBox .btn, #fuelBox .seg button', L => L.map(e => Math.round(e.getBoundingClientRect().height)).filter(q => q < 36));
    await p.$eval('#fuelSrc', e => e.scrollIntoView()); await p.waitForTimeout(60); await p.screenshot({ path: `test/out/fuel-${name}-end.png` });
    await pick(p, '가온주유소'); await p.waitForTimeout(700); const o2 = await wide(p); await p.screenshot({ path: `test/out/fuel-${name}-card.png` });
    await p.evaluate(() => { window.__navi.S.place = null; }); await ready(p); await route(p); await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.lastSt); await p.waitForTimeout(900);
    const bar = await p.evaluate(() => { const g = document.querySelector('#gbar').getBoundingClientRect(), B = [...document.querySelectorAll('.gbar__btns .gbtn')].filter(b => b.offsetWidth).map(b => b.getBoundingClientRect()); return { out: B.some(r => r.right > g.right + 0.5 || r.left < g.left - 0.5 || r.bottom > innerHeight + 0.5), rows: new Set(B.map(r => Math.round(r.top))).size, n: B.length, min: Math.round(Math.min(...B.map(r => Math.min(r.width, r.height)))) }; });
    await p.screenshot({ path: `test/out/fuel-${name}-guide.png` });
    t(`${name} ${w}×${h}: 옆으로 넘치지 않고, 안내 막대의 단추 넷이 한 줄에`, () => { assert(o1 <= 0 && o2 <= 0, `${o1} ${o2}`); assert.deepStrictEqual(tiny, []); assert.deepStrictEqual([bar.out, bar.rows, bar.n], [false, 1, 4], JSON.stringify(bar)); assert(bar.min >= 40, JSON.stringify(bar)); });
    await done(x, name);
  }

  // 안내 글자 ‘보통’: 막대는 예전처럼 한 줄(주유기를 빼도 높이가 같다), 주유기는 막대 밖에 떠 있고 다른 칸을 가리지 않는다
  for (const [name, w, h, mobile] of [['phone', 390, 844, true], ['small', 320, 640, true], ['land', 844, 390, true], ['pc', 1280, 800, false]]) {
    x = await open(browser, { w, h, st: { guideText: 'm' }, mobile }); ({ p } = x);
    await route(p); await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.lastSt); await p.waitForTimeout(500);
    v = await p.evaluate(() => {
      const $ = id => document.getElementById(id), H = () => $('gbar').offsetHeight, g = $('gFuel'), a = H(); g.style.display = 'none'; const b = H(); g.style.display = '';
      // 함께 보일 수 있는 것을 모두 띄워 놓고 겹치는지 본다
      $('facbox').hidden = false; $('facbox').textContent = '가온산휴게소 12km'; $('app').classList.add('facon'); $('btnRecenter').hidden = false; $('cambox').hidden = false; $('camTitle').textContent = '신호·과속 단속'; $('camDist').textContent = '300m 앞'; $('nexthint').hidden = false; $('nexthint').textContent = '그 다음 우회전 600m';
      const r = g.getBoundingClientRect(), hit = ['mpanel', 'nexthint', 'speed', 'facbox', 'btnRecenter', 'cambox', 'gbar', 'batpill'].filter(id => { const e = $(id); if (e.hidden || getComputedStyle(e).display === 'none') return false; const q = e.getBoundingClientRect(); return q.width && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top; });
      return { same: a === b, hit, size: [Math.round(r.width), Math.round(r.height)], in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('#gFuel') === g };
    });
    await p.screenshot({ path: `test/out/fuel-${name}-m.png` });
    await p.click('#gFuel'); await calm(p); const open1 = await txt(p, '#fuelN');
    t(`‘보통’ 글자 ${name}: 막대 높이는 그대로, 주유기는 따로 떠서 눌린다`, () => { assert.deepStrictEqual([v.same, v.hit, v.in, v.top], [true, [], true, true], JSON.stringify(v)); assert(v.size[0] >= 40 && v.size[1] >= 40, JSON.stringify(v)); assert.match(open1, /^가는 길 주유소/); });
    await done(x, `보통 글자 ${name}`);
  }

  await browser.close();
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
