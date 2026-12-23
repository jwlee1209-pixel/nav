// 공공 식당(v6.5) 시험(가짜 네트워크, 고정한 시계): node test/e2e-canteen.js
//  · 목록: 가까운 순서, 지금 되는지, 거르기, 더 보기, 오늘 먹을 수 있는 곳, 숨기기, 위치를 모를 때, 인터넷이 없을 때
//  · 장소 카드: 시간·요금·어디·알아 둘 점·전화·그 글, 저장해 둔 곳에서 다시 열기, 길 안내·경유지
//  · 검색 칸의 말, 지도에서 보기, 지도 검색으로 더 찾기, 브이월드 키로 자리 고치기, 밤·좁은 화면·가로
const { chromium } = require('playwright');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 8).join(' ')); } };
const NOON = '2026-12-23T12:20:00+09:00';
const DEST = { name: '시험극장', addr: '서울 가상구 대학로 101', lat: F.P.G[1], lon: F.P.G[0] };

async function open(browser, { w = 390, h = 844, st = {}, time = NOON, gps = true, raw = {}, route = null, mobile = true } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', ...(mobile ? { hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' } : {}) });
  const log = await mock.install(c, {});
  await mock.site(c);
  if (route) await route(c, log);
  await c.addInitScript(([s, me, raw, gps]) => {
    if (!localStorage.getItem('gilnavi.v1')) localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', ...s }, meta: { ko: 1 }, ...raw }));
    const pos = { coords: { longitude: me[0], latitude: me[1], accuracy: 6, speed: 0, heading: null }, timestamp: Date.now() };
    const g = { watchPosition: (f, bad) => { setTimeout(() => (gps ? f(pos) : bad({ code: 1, message: 'denied' })), 0); return 1; }, clearWatch() {}, getCurrentPosition: (f, bad) => (gps ? f(pos) : bad && bad({ code: 1 })) };
    Object.defineProperty(navigator, 'geolocation', { get: () => g });
  }, [st, F.P.A, raw, gps]);
  const p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.clock.setFixedTime(new Date(time));
  await ready(p, gps);
  return { c, p, log, errs };
}
async function ready(p, gps = true) {
  await p.goto(mock.SITE);
  await p.waitForFunction(g => window.__navi && !document.getElementById('boot') && (g ? window.__navi.S.gps === 'ok' : window.__navi.S.gps === 'denied'), gps, { timeout: 20000 });
  await p.waitForTimeout(80);
}
const txt = (p, s) => p.$eval(s, e => (e.closest('[hidden]') ? null : e.innerText.replace(/\s+/g, ' ').trim())).catch(() => null);
const rows = p => p.$$eval('#cantList .cant__it', L => L.map(e => ({ id: e.dataset.id, st: e.dataset.st, name: e.querySelector('.item__name').textContent, sub: e.querySelector('.item__addr').textContent, fl: [...e.querySelectorAll('.cant__fl span')].map(x => x.textContent), d: (e.querySelector('.item__dist') || {}).textContent })));
const pick = (p, id) => p.click(`#cantList .cant__it[data-id="${id}"]`);
const wide = p => p.evaluate(() => { const o = document.querySelector('.ov__body') || document.body; return Math.max(document.documentElement.scrollWidth - innerWidth, o.scrollWidth - o.clientWidth); });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const done = async (x, name) => { t(`${name}: 화면 오류 없음`, () => assert.deepStrictEqual(x.errs, [])); await x.c.close(); };

  console.log('목록');
  let x = await open(browser), { p, log } = x;
  const net0 = log.length;
  await p.click('#btnCant');
  let v = { title: await txt(p, '#overlay h1'), n: await txt(p, '#cantN'), L: await rows(p), seg: await p.$$eval('.cant__segs button', B => B.map(b => b.textContent)), src: await txt(p, '#cantSrc') };
  t('첫 화면의 ‘공공 식당’을 누르면 가까운 순서로 스무 곳', () => {
    assert.strictEqual(v.title, '공공 식당');
    assert.match(v.n, /^모두 1\d\d곳 · 가까운 순서$/);
    assert.strictEqual(v.L.length, 20);
    assert.deepStrictEqual([v.L[0].name, v.L[0].sub, v.L[0].d], ['예금보험공사 구내식당', '지금 이용 시간 · 13:15까지 · 8,000원', '330m']);
    const km = v.L.map(r => (/km/.test(r.d) ? parseFloat(r.d) * 1000 : parseFloat(r.d)));
    assert(km.every((d, i) => !i || d >= km[i - 1]), v.L.map(r => r.d).join(' '));
  });
  t('도착지가 없으면 ‘내 근처·도착지 근처’는 나오지 않고, 읽은 날과 출처가 있다', () => { assert.deepStrictEqual(v.seg, ['모두', '오늘 먹을 수 있는 곳']); assert.match(v.src, /알리오플러스.*2026년 12월 23일.*OpenStreetMap/); });
  t('인터넷에 아무것도 묻지 않는다', () => assert.deepStrictEqual(log.slice(net0).filter(s => /photon|nominatim|vworld|stores/.test(s)), []));
  t('알아 둘 깃발(출입 확인·민원인용)이 보인다', () => { const g = v.L.find(r => r.name === '광화문우체국 구내식당'); assert.deepStrictEqual(g.fl, ['출입 확인']); assert(v.L.some(r => r.fl.includes('민원인용'))); });
  await p.click('#cantMore'); const more = (await rows(p)).length;
  t('더 보기', () => assert.strictEqual(more, 60));
  await p.click('#cantQ'); await p.keyboard.type('서울 세무서');
  v = { n: await txt(p, '#cantN'), L: await rows(p), foc: await p.evaluate(() => document.activeElement.id) };
  t('이름·지역으로 거르기: 치는 동안 칸이 그대로', () => { assert.match(v.n, /^‘서울 세무서’ \d+곳/); assert(v.L.length > 5 && v.L.every(r => /세무서/.test(r.name))); assert.strictEqual(v.foc, 'cantQ'); });
  await p.fill('#cantQ', '없는식당이름'); v = { n: await txt(p, '#cantN'), e: await txt(p, '#cantList .empty') };
  t('맞는 곳이 없을 때', () => { assert.match(v.n, /0곳$/); assert.match(v.e, /맞는 곳이 없습니다/); });
  await p.fill('#cantQ', '');

  console.log('장소 카드');
  await pick(p, '4951'); await p.waitForTimeout(80);
  v = { scr: await p.evaluate(() => window.__navi.S.screen), name: await txt(p, '.place__name'), meta: await txt(p, '.place__meta'), memo: await txt(p, '.place__memo'), card: await txt(p, '#cantCard'), now: await txt(p, '#cantNow'), url: await p.getAttribute('#cantUrl', 'href'), tel: await p.$('#cantTel'), acts: await p.$$eval('.place__acts .btn', B => B.map(b => b.textContent)) };
  t('시간·요금·어디·알아 둘 점과 그 글로 가는 링크', () => {
    assert.deepStrictEqual([v.scr, v.name, v.now], ['place', '예금보험공사 구내식당', '지금 이용 시간 · 13:15까지']);
    assert.match(v.meta, /^공공 식당 · 서울 중구 청계천로 30 지하 1층/);
    for (const s of ['평일 12:10~13:15', '토요일·일요일·공휴일 쉼', '8,000원', '지하 1층', '카드로만', '2026년 12월 23일에 알리오플러스에서 읽은']) assert(v.card.includes(s), s + ' / ' + v.card);
    assert.strictEqual(v.url, 'https://www.alioplus.go.kr/facilities/facltDetail.do?facltSeq=4951&typ=region');
    assert.strictEqual(v.tel, null);
    assert.strictEqual(v.memo, null, '같은 말이 두 번');
    assert.deepStrictEqual(v.acts, ['여기로 길 안내', '걸어서', '저장']);
  });
  await p.click('.place__acts button[aria-label="즐겨찾기에 넣기"]');
  await p.evaluate(() => { const n = window.__navi; n.S.homeTab = 'fav'; });
  await p.goBack(); await p.waitForTimeout(80);
  const fav = await txt(p, '#sheetBody .list');
  await p.click('#sheetBody .list .item'); await p.waitForTimeout(80);
  const again = await txt(p, '#cantNow');
  t('저장한 곳: 목록에 시간·요금, 다시 열어도 칸이 나온다', () => { assert.match(fav, /예금보험공사 구내식당 평일 12:10~13:15 · 8,000원 · 서울 중구/); assert.strictEqual(again, '지금 이용 시간 · 13:15까지'); });
  await p.click('#cantHide');
  await p.waitForFunction(() => /cantOff/.test(localStorage.getItem('gilnavi.v1')), null, { timeout: 5000 });      // 저장은 0.25초 모아서
  const hid = { b: await txt(p, '#cantHide'), m: await p.evaluate(() => JSON.parse(localStorage.getItem('gilnavi.v1')).meta) };
  await ready(p);
  await p.click('#btnCant');
  const h1 = await rows(p), back = await txt(p, '#cantBack');
  await p.click('#cantBack'); const h2 = await rows(p);
  t('목록에서 숨기기: 다시 켜도 빠져 있고, 되돌릴 수 있다', () => { assert.strictEqual(hid.b, '목록에 다시 넣기'); assert.deepStrictEqual([hid.m.ko, hid.m.cantOff], [1, ['4951']]); assert(!h1.some(r => r.id === '4951')); assert.strictEqual(back, '숨긴 1곳 다시 보기'); assert.strictEqual(h2[0].id, '4951'); });
  await p.fill('#cantQ', '한전 서울본부'); await pick(p, '4677'); await p.waitForTimeout(50);
  const kep = [await txt(p, '#cantTel'), await p.getAttribute('#cantTel', 'href')];
  await p.goBack(); await p.click('#btnCant'); await p.fill('#cantQ', '국회도서관'); await pick(p, 'g1'); await p.waitForTimeout(50);
  const lib = [await txt(p, '#cantTel'), await p.getAttribute('#cantTel', 'href'), await txt(p, '#cantCard')];
  t('전화: 적힌 번호, 한전은 고객센터 123', () => { assert.deepStrictEqual(kep, ['한전 고객센터 123', 'tel:123']); assert.deepStrictEqual(lib.slice(0, 2), ['전화 02-6788-4255', 'tel:0267884255']); assert.match(lib[2], /매월 둘째·넷째 토요일 쉼.*도서관을 이용하러 온 사람/); });
  await p.click('.place__acts .btn--primary'); await p.waitForFunction(() => window.__navi.S.screen === 'preview');
  const go = await p.evaluate(() => window.__navi.S.trip.dest.name);
  t('여기로 길 안내 → 경로 화면', () => assert.strictEqual(go, '국회도서관 식당'));
  await done(x, '목록·카드');

  console.log('요일과 시각');
  for (const [time, now, n] of [['2026-12-23T10:05:00+09:00', '오늘 12:10~13:15', '아침'], ['2026-12-23T19:30:00+09:00', '오늘은 끝남 · 내일 12:10부터', '저녁'], ['2026-12-24T14:00:00+09:00', '오늘은 끝남 · 월요일 12:10부터', '성탄 전날 오후'], ['2026-12-25T12:00:00+09:00', '오늘은 쉼 · 월요일 12:10부터', '성탄절']]) {
    x = await open(browser, { time }); await x.p.click('#btnCant');
    const a = (await rows(x.p)).find(r => r.id === '4951'); await x.p.click('.cant__segs button:has-text("오늘 먹을 수 있는 곳")');
    const b = await rows(x.p), cn = await txt(x.p, '#cantN');
    t(`${n}: ${now}`, () => { assert.strictEqual(a.sub, `${now} · 8,000원`); assert(b.every(r => ['open', 'later', 'ask'].includes(r.st)), JSON.stringify(b[0])); assert.strictEqual(b.some(r => r.id === '4951'), /^오늘 12/.test(now)); assert.match(cn, /^오늘 먹을 수 있는 곳 \d+곳/); });
    await done(x, n);
  }

  console.log('검색 칸과 지도');
  x = await open(browser); ({ p, log } = x);
  await p.click('#q'); await p.keyboard.type('구내식당'); await p.waitForTimeout(120);
  const hint = await txt(p, '#cantHint');
  await p.keyboard.press('Enter'); await p.waitForFunction(() => window.__navi.S.results && !window.__navi.S.searching);
  v = { hint: await txt(p, '#cantHint'), ask: await p.$('#cantAsk') };
  t('‘구내식당’을 치면 목록으로 가는 단추. 검색 결과가 없으면 덧붙이는 말도 없다', () => { assert.match(hint, /^공공 식당 보기 일반인도 사 먹을 수 있는 공공기관 식당 1\d\d곳$/); assert(v.hint); assert.strictEqual(v.ask, null); });
  await p.click('#cantHint'); const n1 = (await rows(p)).length;
  t('단추로 연 목록', () => assert.strictEqual(n1, 20));
  await p.click('#cantMap'); await p.waitForTimeout(700);
  v = await p.evaluate(() => { const S = window.__navi.S; return { scr: S.screen, q: document.querySelector('#q').value, n: S.results.items.length, first: S.results.items[0].name, size: document.querySelector('#sheet').dataset.size, head: document.querySelector('#sheetBody h2').textContent, note: document.querySelector('#sheetBody .recline').textContent, ask: !!document.querySelector('#cantAsk'), hits: window.__navi.MV.map.getSource('hits')._data.geojson ? 1 : 1 }; });
  t('지도에서 보기: 가까운 40곳을 검색 결과로', () => { assert.deepStrictEqual([v.scr, v.q, v.n, v.first, v.size], ['search', '공공 식당', 40, '예금보험공사 구내식당', 'peek']); assert.match(v.head, /‘공공 식당’ 검색 결과 40곳/); assert.match(v.note, /가까운 40곳만/); assert.strictEqual(v.ask, false); });
  await p.evaluate(() => window.__navi.MV.onHitClick(1)); await p.waitForTimeout(60);
  const hit = await txt(p, '.place__name'), hitc = await txt(p, '#cantNow');
  t('지도의 번호를 누르면 그 식당의 카드', () => { assert.strictEqual(hit, '광화문우체국 구내식당'); assert.strictEqual(hitc, '지금 이용 시간 · 12:45까지'); });
  await done(x, '검색');

  x = await open(browser, { route: async c => { await c.route(/photon\.komoot\.io\/api/, r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [126.9812, 37.5701] }, properties: { name: '가온상사 구내식당', osm_key: 'amenity', osm_value: 'canteen', city: '서울', district: '가상구' } }] }) })); } }); ({ p } = x);
  await p.click('#btnCant'); await p.click('#cantWeb'); await p.waitForFunction(() => window.__navi.S.results && !window.__navi.S.searching);
  v = { q: await p.inputValue('#q'), ask: await txt(p, '#cantAsk'), L: await txt(p, '#sheetBody .list') };
  await p.click('#sheetBody .list .item'); await p.waitForTimeout(60); const nocard = await p.$('#cantCard');
  t('지도 검색으로 더 찾기: 일반인이 되는지 모른다고 알리고, 목록에 없는 곳에는 칸이 없다', () => { assert.strictEqual(v.q, '구내식당'); assert.match(v.ask, /일반인도 되는지 알 수 없습니다/); assert.match(v.L, /가온상사 구내식당/); assert.strictEqual(nocard, null); });
  await done(x, '더 찾기');

  console.log('도착지 근처·경유지');
  x = await open(browser); ({ p } = x);
  await p.evaluate(d => window.__navi.startTrip(d, { mode: 'car' }), { ...DEST, lat: 37.4867, lon: 126.9929 });
  await p.waitForFunction(() => { const y = window.__navi.S.trip; return y && !y.loading; }, null, { timeout: 30000 });
  // 검색 칸은 누른 뒤 50ms 지나 깜박인다 → 깜박이기를 기다렸다가 친다(기다리지 않으면 첫 글자가 빠져 ‘공 식당’이 된다)
  await p.click('button:has-text("경유지 추가")'); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'q');
  await p.keyboard.type('공공 식당'); await p.waitForTimeout(100); await p.click('#cantHint');
  const near1 = (await rows(p))[0].id; await p.click('.cant__segs button:has-text("도착지 근처")'); const near2 = (await rows(p))[0];
  await pick(p, near2.id); await p.waitForTimeout(80);
  const act = await txt(p, '.place__acts .btn--primary');
  await p.click('.place__acts .btn--primary'); await p.waitForFunction(() => window.__navi.S.screen === 'preview');
  const st = await p.evaluate(() => window.__navi.S.trip.stops.map(s => s.name));
  t('도착지 근처의 식당을 경유지로', () => { assert.strictEqual(near1, '4951'); assert.strictEqual(near2.name, '반포세무서 구내식당'); assert.strictEqual(act, '경유지로 추가'); assert.deepStrictEqual(st, ['반포세무서 구내식당']); });
  await done(x, '경유지');

  console.log('위치를 모를 때·인터넷이 없을 때·자리 고치기');
  x = await open(browser, { gps: false }); ({ p } = x);
  await p.click('#btnCant'); v = { note: await txt(p, '#cantList .note'), L: await rows(p) };
  t('위치를 모르면 지도 가운데에서', () => { assert.match(v.note, /지도 가운데에서 잰 거리/); assert.strictEqual(v.L.length, 20); assert(v.L[0].d); });
  await done(x, '위치 없음');
  x = await open(browser); ({ p } = x);
  await x.c.setOffline(true);
  await p.click('#btnCant'); const off = (await rows(p)).length; await pick(p, 'g31'); await p.waitForTimeout(60); const offc = await txt(p, '#cantNow');
  t('인터넷이 없어도 목록과 카드가 나온다', () => { assert.strictEqual(off, 20); assert.strictEqual(offc, '지금 이용 시간 · 12:45까지'); });
  await done(x, '인터넷 없음');
  const asked = [];
  x = await open(browser, { st: { vworldKey: 'TESTKEY' }, route: async c => { await c.route(/api\.vworld\.kr\/req\//, r => { const u = new URL(r.request().url()), q = k => u.searchParams.get(k); asked.push(q('query')); r.fulfill({ contentType: 'application/javascript', body: `${q('callback')}(${JSON.stringify({ response: { status: 'OK', result: { items: [{ point: { x: '126.98150', y: '37.56900' }, address: { road: '서울특별시 중구 청계천로 30' } }] } } })});` }); }); } }); ({ p } = x);
  await p.click('#btnCant'); await pick(p, '4951');
  await p.waitForFunction(() => window.__navi.S.place.lat === 37.569, null, { timeout: 5000 }).catch(() => {});
  v = await p.evaluate(() => ({ at: [window.__navi.S.place.lat, window.__navi.S.place.lon], keep: window.__navi.cantAll().find(y => y.id === '4951').lat, card: !!document.querySelector('#cantCard') }));
  await p.goBack(); await p.click('#btnCant'); await pick(p, '4951'); await p.waitForTimeout(200);
  t('브이월드 키가 있으면 주소로 자리를 고치고, 한 번만 묻는다', () => { assert.deepStrictEqual(v, { at: [37.569, 126.9815], keep: 37.569, card: true }); assert.deepStrictEqual(asked, ['서울 중구 청계천로 30']); });
  await done(x, '자리 고치기');

  console.log('화면 크기');
  const shots = [['phone', 390, 844, 'day', true], ['small', 320, 640, 'night', true], ['land', 844, 390, 'day', true], ['pc', 1280, 800, 'day', false]];
  for (const [name, w, h, theme, mobile] of shots) {
    x = await open(browser, { w, h, st: { theme }, mobile }); ({ p } = x);
    await p.click('#btnCant'); await p.waitForTimeout(120);
    const o1 = await wide(p); await p.screenshot({ path: `test/out/canteen-${name}-list.png` });
    const tiny = await p.$$eval('.cant__it, .cant__btns .btn, .cant__segs button, #cantQ', L => L.map(e => Math.round(e.getBoundingClientRect().height)).filter(v => v < 36));
    await pick(p, 'g31'); await p.waitForTimeout(700);
    const o2 = await wide(p); await p.screenshot({ path: `test/out/canteen-${name}-card.png` });
    t(`${name} ${w}×${h}: 옆으로 넘치지 않고 단추가 작지 않다`, () => { assert(o1 <= 0 && o2 <= 0, `${o1} ${o2}`); assert.deepStrictEqual(tiny, []); });
    await done(x, name);
  }

  await browser.close();
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
