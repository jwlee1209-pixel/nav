// 검색 결과를 가까운 순으로(v6.7) 시험(가짜 네트워크): node test/e2e-near.js
//  · 지점이 많은 가게(지어낸 ‘가온커피’ 122곳): 가까운 순, 둘레를 더 찾는 요청, 잘 맞는 순으로 바꾸기, 지도의 점, 카드에서 돌아오기
//  · 브이월드 키가 있을 때, 한 곳뿐인 이름, 주소, 위치를 모르거나 늦게 알 때, 움직인 뒤, 서버가 되지 않을 때, 예전 판이 저장해 둔 결과
const { chromium } = require('playwright');
const assert = require('assert');
const path = require('path');
const mock = require('./mocknet');
const F = require('./fixtures');
const G = require('./load')(['01-geo', '00-util']);
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 10).join(' ')); } };
const shot = (p, n) => p.screenshot({ path: path.join(__dirname, 'out', `near-${n}.png`) });

// late: 첫 위치가 이만큼 늦게 온다(ms). gps: false 면 권한 없음
async function open(browser, { w = 390, h = 844, key = '', theme = 'day', gps = true, late = 0, raw = {} } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', hasTouch: true, isMobile: true });
  const log = await mock.install(c, {});
  await mock.site(c);
  await c.addInitScript(([key, theme, me, gps, late, raw]) => {
    if (!localStorage.getItem('gilnavi.v1')) localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme, vworldKey: key }, meta: { ko: 1 }, ...raw }));
    let cb = null;
    const at = m => ({ coords: { longitude: m[0], latitude: m[1], accuracy: 6, speed: 0, heading: null }, timestamp: Date.now() });
    window.__gps = m => cb && cb(at(m));
    const g = { watchPosition: (f, bad) => { cb = f; setTimeout(() => (gps ? f(at(me)) : bad({ code: 1, message: 'denied' })), late); return 1; }, clearWatch() {}, getCurrentPosition: (f, bad) => (gps ? f(at(me)) : bad && bad({ code: 1 })) };
    Object.defineProperty(navigator, 'geolocation', { get: () => g });
  }, [key, theme, F.P.A, gps, late, raw]);
  const p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(mock.SITE);
  await p.waitForFunction(st => window.__navi && !document.getElementById('boot') && (!st || window.__navi.S.gps === st), late ? '' : gps ? 'ok' : 'denied', { timeout: 20000 });
  await p.waitForTimeout(80);
  return { c, p, log, errs };
}
const find = async (p, q) => {
  await p.click('#q'); await p.fill('#q', q);
  await p.evaluate(() => { window.__navi.S.results = null; });      // 앞에 찾은 것이 남아 있으면 새 결과를 기다리지 않고 넘어간다
  await p.press('#q', 'Enter');
  await p.waitForFunction(() => !window.__navi.S.searching && window.__navi.S.results, null, { timeout: 20000 });
  await p.waitForTimeout(60);
  return look(p);
};
const look = p => p.evaluate(() => {
  const r = window.__navi.S.results, one = s => { const e = document.querySelector(s); return e ? e.textContent : null; };
  return {
    title: one('#sheetBody .sec-head h2'), say: one('#hitSay'), warn: one('#sheetBody .warnline'),
    seg: [...document.querySelectorAll('#hitOrder button')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' '),
    L: [...document.querySelectorAll('#sheetBody .list .item')].map(e => ({ name: e.querySelector('.item__name').textContent, sub: e.querySelector('.item__addr').textContent, d: (e.querySelector('.item__dist') || {}).textContent })),
    m: r ? r.items.map(x => Math.round(x.dist)) : [],
  };
});
const rising = a => a.every((d, i) => !i || d >= a[i - 1]);
const asks = (log, from, kind) => log.slice(from).filter(x => x.startsWith(kind + ' ')).map(x => new URL(x.slice(kind.length + 1)).searchParams);

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const done = async (x, name) => { t(`${name}: 화면 오류 없음`, () => assert.deepStrictEqual(x.errs, [])); await x.c.close(); };
  let x, p, log, v, n0;

  console.log('지점이 많은 가게 — 키 없이');
  x = await open(browser); ({ p, log } = x);
  n0 = log.length; v = await find(p, '가온커피'); await p.waitForTimeout(900); await shot(p, '1-nokey');
  t('가까운 곳부터: 400m · 710m · 980m · 1.1km …', () => { assert.deepStrictEqual(v.L.slice(0, 4).map(r => r.d), ['400m', '710m', '980m', '1.1km']); assert(rising(v.m), v.m.join()); assert(v.m[v.m.length - 1] <= 5000, v.m.join()); });
  t('5km 안의 지점이 하나도 빠지지 않음', () => {
    const near = [...F.CHAIN.filter(c => c.osm).map(c => [c.lon + 0.0002, c.lat]), [F.CHAIN_NEW.lon, F.CHAIN_NEW.lat]].filter(c => G.hav(c, F.P.A) <= 5000).length;
    assert.strictEqual(v.L.length, near);
  });
  t('차례를 고르는 칸: ‘가까운 순’이 눌려 있음', () => { assert.strictEqual(v.seg, '가까운 순* 잘 맞는 순'); assert.strictEqual(v.title, `‘가온커피’ 검색 결과 ${v.L.length}곳`); assert.strictEqual(v.say, null); });
  t('전국에서 한 번, 내 둘레 네모 안에서 한 번 묻는다', () => {
    const a = asks(log, n0, 'photon'); assert.strictEqual(a.length, 2);
    assert.deepStrictEqual([a[0].get('limit'), a[0].get('bbox'), a[0].get('zoom')], ['12', '124.4,32.9,132.1,38.9', null]);
    const [w, s, e, n] = a[1].get('bbox').split(',').map(Number);
    assert.deepStrictEqual([a[1].get('limit'), a[1].get('zoom'), a[1].get('lang')], ['50', '18', 'default']);
    assert(Math.abs(G.hav([w, s], [w, n]) - 10000) < 80 && Math.abs(G.hav([w, s], [e, s]) - 10000) < 80, a[1].get('bbox'));
  });
  const dots = () => p.evaluate(() => { const s = window.__navi.MV.map.getSource('hits'), d = s._data; return (d.geojson || d).features.map(f => f.geometry.coordinates.join()); });
  const same = async () => { const a = await dots(), b = await p.evaluate(() => window.__navi.S.results.items.map(q => [q.lon, q.lat].join())); return a.length > 0 && a.join('|') === b.join('|'); };
  const bounds = () => p.evaluate(() => { const b = window.__navi.MV.map.getBounds(); return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]; });
  let ok = await same(), b1 = await bounds();
  t('지도의 점도 같은 차례, 지도는 가까운 여덟 곳이 보이는 크기', () => { assert(ok); assert(G.hav([b1[0], b1[1]], [b1[2], b1[1]]) < 40000, b1.join()); });
  await p.click('#hitOrder button:nth-child(2)'); await p.waitForTimeout(900); v = await look(p); ok = await same(); await shot(p, '2-match');
  t('‘잘 맞는 순’: 검색 서버가 준 차례 그대로(예전 목록)', () => { assert.strictEqual(v.seg, '가까운 순 잘 맞는 순*'); assert.strictEqual(v.L.length, 12); assert(!rising(v.m)); assert(ok); });
  await p.click('#sheetBody .list .item:nth-child(3)'); await p.waitForTimeout(300);
  const third = await p.evaluate(() => [window.__navi.S.screen, Math.round(window.__navi.S.place.dist)]);
  await p.evaluate(() => window.history.back()); await p.waitForTimeout(300);
  const back = await look(p);
  t('누른 줄의 카드가 열리고, 돌아오면 고른 차례 그대로', () => { assert.deepStrictEqual(third, ['place', v.m[2]]); assert.strictEqual(back.seg, '가까운 순 잘 맞는 순*'); });
  await p.click('#hitOrder button:nth-child(1)'); v = await look(p);
  t('다시 ‘가까운 순’', () => { assert.strictEqual(v.seg, '가까운 순* 잘 맞는 순'); assert(rising(v.m)); assert.strictEqual(v.L[0].d, '400m'); });
  n0 = log.length; v = await find(p, '가온커피');
  t('같은 자리에서 다시 찾으면 묻지 않고 바로', () => { assert.strictEqual(asks(log, n0, 'photon').length, 0); assert.strictEqual(v.L[0].d, '400m'); });
  // 북쪽으로 4km 움직임
  const moved = [F.P.A[0], F.P.A[1] + 4 / 111.2];
  await p.evaluate(m => window.__gps(m), moved); await p.waitForTimeout(100);
  n0 = log.length; v = await find(p, '가온커피');
  const want = [...F.CHAIN.filter(c => c.osm).map(c => [c.lon + 0.0002, c.lat]), [F.CHAIN_NEW.lon, F.CHAIN_NEW.lat]].map(c => G.hav(c, moved)).sort((a, b) => a - b);
  t('움직인 뒤에는 새 자리에서 다시 찾아 가까운 순', () => { assert(asks(log, n0, 'photon').length >= 2); assert(rising(v.m)); assert(Math.abs(v.m[0] - want[0]) < 3 && Math.abs(v.m[5] - want[5]) < 3, `${v.m.slice(0, 6)} / ${want.slice(0, 6).map(Math.round)}`); });
  await done(x, '키 없이');

  console.log('지점이 많은 가게 — 브이월드 키가 있을 때');
  x = await open(browser, { key: 'TESTKEY' }); ({ p, log } = x);
  n0 = log.length; v = await find(p, '가온커피'); await p.waitForTimeout(900); await shot(p, '3-key');
  t('강릉·광주가 아니라 가까운 지점부터, 지점 이름까지', () => { assert.deepStrictEqual(v.L.slice(0, 5).map(r => `${r.name} ${r.d}`), ['가온커피 하늘1점 400m', '가온커피 하늘2점 700m', '가온커피 980m', '가온커피 하늘3점 1.1km', '가온커피 하늘4점 1.3km']); assert(rising(v.m)); });
  t('스무 곳까지: 제목은 ‘가까운 20곳’', () => { assert.strictEqual(v.L.length, 20); assert.strictEqual(v.title, '‘가온커피’ 가까운 20곳'); });
  t('두 자료에 다 있는 지점은 한 줄, 지도 자료에만 있는 새 지점도 나옴', () => { assert.strictEqual(new Set(v.L.map(r => r.name)).size, 20); assert.strictEqual(v.L.filter(r => r.name === '가온커피').length, 1); });
  t('브이월드: 전국 15곳, 이어서 둘레 네모 안 100곳까지', () => {
    const a = asks(log, n0, 'vworld'); assert.strictEqual(a.length, 2);
    assert.deepStrictEqual([a[0].get('size'), a[0].get('bbox')], ['15', null]); assert.deepStrictEqual([a[1].get('size'), a[1].get('type'), a[1].get('crs')], ['100', 'place', 'EPSG:4326']);
    const [w, s, e, n] = a[1].get('bbox').split(',').map(Number); assert(w < F.P.A[0] && e > F.P.A[0] && s < F.P.A[1] && n > F.P.A[1] && Math.abs(G.hav([w, s], [w, n]) - 20000) < 150, a[1].get('bbox'));
  });
  await p.click('#hitOrder button:nth-child(2)'); v = await look(p);
  t('‘잘 맞는 순’에는 전국 목록이 그대로 남아 있음', () => { assert.match(v.L[0].name, /강릉/); assert.strictEqual(v.L.length, 27); assert.strictEqual(v.title, '‘가온커피’ 검색 결과 27곳'); });
  n0 = log.length; v = await find(p, '나래서점');
  t('전국에 세 곳뿐이라 한 번에 다 받았으면 더 묻지 않고 줄만 세움', () => { assert.deepStrictEqual(v.L.map(r => r.name), ['나래서점 라온점', '나래서점 다솜점', '나래서점 먼들점']); assert.strictEqual(asks(log, n0, 'vworld').length, 1); });
  // 경유지로 고르기: 한 곳을 정하고 경유지를 찾는다
  await p.evaluate(d => window.__navi.startTrip(d), { name: '시험극장', addr: '', lat: F.P.G[1], lon: F.P.G[0] }); await p.waitForSelector('.rcard', { timeout: 8000 });
  await p.click('text=경유지 추가'); await p.waitForFunction(() => document.activeElement.id === 'q');
  v = await find(p, '가온커피');
  t('경유지를 찾을 때도 가까운 순', () => { assert.strictEqual(v.L[0].name, '가온커피 하늘1점'); assert(rising(v.m)); });
  await p.click('#sheetBody .list .item'); await p.waitForTimeout(200); await p.click('.place__acts .btn--primary, .acts .btn--primary'); await p.waitForTimeout(300);
  const st = await p.evaluate(() => window.__navi.S.trip.stops.map(q => q.name));
  t('고른 지점이 경유지로 들어감', () => assert.deepStrictEqual(st, ['가온커피 하늘1점']));
  await done(x, '키 있음');

  console.log('한 곳뿐인 이름 · 주소');
  x = await open(browser); ({ p, log } = x);
  n0 = log.length; v = await find(p, '대학로'); await shot(p, '4-one');
  t('가장 잘 맞는 곳이 맨 위, 나머지는 가까운 순. 둘레를 더 찾지 않는다', () => { assert.deepStrictEqual(v.L.map(r => r.name), ['대학로 테스트 목적지', '대학로 주차장', '대학로 공원']); assert.strictEqual(v.say, '맨 위는 이름이 가장 맞는 곳, 아래는 가까운 순입니다.'); assert.strictEqual(asks(log, n0, 'photon').length, 1); });
  v = await find(p, '가온포구종합어시장');
  t('결과가 하나면 차례를 고르는 칸이 없음', () => { assert.strictEqual(v.L.length, 1); assert.strictEqual(v.seg, ''); assert.strictEqual(v.say, null); });
  v = await find(p, '서울 가상구 가온로3가길 7');
  t('주소로 찾으면 차례를 바꾸지 않음', () => { assert.match(v.L[0].name, /^가온로3가길/); assert.strictEqual(v.seg, ''); });
  await done(x, '한 곳뿐인 이름');

  console.log('위치를 모를 때 · 늦게 알 때');
  x = await open(browser, { gps: false }); ({ p, log } = x);
  v = await find(p, '가온커피');
  t('위치 권한이 없으면 지도 가운데에서 잰 거리라고 알림', () => { assert.strictEqual(v.say, '현재 위치를 몰라 지도 가운데에서 잰 거리입니다.'); assert.strictEqual(v.L[0].d, '400m'); assert(rising(v.m)); });
  await done(x, '위치 권한 없음');
  // 지난번에 본 지도는 부산. 앱을 켜자마자 찾으면 위치가 올 때까지 잠깐 기다린다
  x = await open(browser, { late: 1500, raw: { view: { c: [129.075, 35.18], z: 13 } } }); ({ p, log } = x);
  const g0 = await p.evaluate(() => [window.__navi.S.gps, !!window.__navi.S.me]); const t0 = Date.now(); v = await find(p, '가온커피');
  t('켜자마자 찾아도 부산이 아니라 내 위치에서 가까운 순', () => { assert.deepStrictEqual(g0, ['wait', false]); assert.strictEqual(v.L[0].d, '400m'); assert.strictEqual(v.say, null); assert(Date.now() - t0 < 6000); });
  await done(x, '위치가 늦게 옴');

  console.log('서버가 되지 않을 때 · 예전에 저장된 결과');
  x = await open(browser); ({ p, log } = x);
  log.nearDown = true; v = await find(p, '가온커피');
  t('둘레 찾기만 안 되면 먼저 받은 곳들을 가까운 순으로', () => { assert.strictEqual(v.L.length, 12); assert(rising(v.m)); assert.strictEqual(v.seg, '가까운 순* 잘 맞는 순'); });
  log.nearDown = false; n0 = log.length; v = await find(p, '가온커피');
  t('그 결과는 저장하지 않아, 다시 찾으면 제대로 나옴', () => { assert.strictEqual(asks(log, n0, 'photon').length, 2); assert.deepStrictEqual(v.L.slice(0, 3).map(r => r.d), ['400m', '710m', '980m']); });
  await done(x, '둘레 찾기가 안 됨');
  x = await open(browser); ({ p, log } = x);
  log.photonDown = true; n0 = log.length; v = await find(p, '가온커피');
  t('Photon 이 안 되면 Nominatim 으로 둘레를 찾음', () => { const a = asks(log, n0, 'nominatim'); assert.deepStrictEqual([a.length, a[0].get('bounded'), a[1].get('bounded'), a[1].get('limit')], [2, null, '1', '40']); assert.deepStrictEqual(v.L.slice(0, 4).map(r => r.d), ['400m', '710m', '980m', '1.1km']); assert(rising(v.m)); });
  log.photonDown = false; n0 = log.length; v = await find(p, '가온커피');
  t('Photon 이 돌아오면 다시 찾음(저장해 둔 것을 쓰지 않음)', () => { assert.strictEqual(asks(log, n0, 'photon').length, 2); assert.strictEqual(v.L[0].d, '400m'); });
  await done(x, 'Photon 이 안 됨');
  const old = F.CHAIN.slice(-5).map(c => ({ name: '가온커피', addr: '제주', lat: c.lat, lon: c.lon, cat: '카페', src: 'photon' }));
  x = await open(browser, { raw: { scache: [['ko|가온커피|37.6,127.0', Date.now() - 3600e3, { items: old, note: '' }], ['ko|가온커피|37.6,127.0', Date.now() - 3600e3, old]] } }); ({ p, log } = x);
  v = await find(p, '가온커피');
  t('예전 판이 저장해 둔 먼 곳 목록은 쓰지 않음', () => { assert.strictEqual(v.L[0].d, '400m'); assert(rising(v.m)); });
  await done(x, '예전 결과');

  console.log('좁은 화면 · 밤 · 가로');
  for (const [name, o] of [['320 밤', { w: 320, h: 640, theme: 'night', gps: false }], ['가로', { w: 844, h: 390, key: 'TESTKEY' }]]) {
    x = await open(browser, o); ({ p } = x);
    v = await find(p, '가온커피'); await p.waitForTimeout(700); await shot(p, name === '가로' ? '6-land' : '5-night');
    const over = await p.evaluate(() => { const b = document.querySelector('#hitOrder'), s = document.querySelector('#sheetBody'), r = b.getBoundingClientRect(); return [document.documentElement.scrollWidth - innerWidth, s.scrollWidth - s.clientWidth, [...b.querySelectorAll('button')].every(e => e.scrollWidth <= e.clientWidth + 1 && e.offsetHeight >= 36), r.width > 200]; });
    t(`${name}: 넘치지 않고 단추 글자가 다 보임`, () => assert.deepStrictEqual(over, [0, 0, true, true]));
    await done(x, name);
  }

  await browser.close();
  console.log(fails ? `\n${fails}개 실패` : '\n가까운 순 화면 시험 통과');
  process.exitCode = fails ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
