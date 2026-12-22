// 택시 부르기(v4.4) 시험(가짜 네트워크, 시계 고정): node test/e2e-taxi.js
//  · 지도를 길게 누른 곳의 장소 카드 → ‘택시’ → 경로 화면(이동 방법 택시): 걸리는 시간·도착 시각·거리·어림 요금(서울 중형, 낮·심야 할증)
//  · 경로 옵션·경유지 줄·안내 시작 없음, 차량 길 하나(Valhalla 차량, 출발·도착만)를 지도에
//  · 카카오 T: 컴퓨터는 누를 수 없음(휴대폰), 안드로이드 intent(taxi/set 출발·도착 좌표, 앱이 없으면 플레이 스토어). 우버 공식 딥링크(지금 위치면 my_location)
//  · 부르면 최근 목적지에, 차량 ↔ 택시 바꾸기, 경유지가 있으면 빼고 부른다는 알림, 기본 이동 방법 ‘택시’, 320px 에서 이동 방법 다섯(v6.3 자전거까지)이 한 줄
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const WEB = path.join(__dirname, '..', 'dist', 'web', 'navi');
const BASE = 'https://jwlee1209-pixel.github.io/nav/';
const TYPES = { html: 'text/html; charset=utf-8', json: 'application/json', js: 'application/javascript', png: 'image/png' };
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
// 서울 중형 택시 어림 요금(05d-taxi.js 와 같은 셈)
const fare = (d, night = 0) => { const [b, u] = night === 40 ? [6700, 140] : night === 20 ? [5800, 120] : [4800, 100]; return (Math.round((b + Math.max(0, Math.floor((d - 1600) / 131)) * u) / 10) * 10).toLocaleString('ko-KR') + '원~'; };

async function newPage(browser, { width = 390, ua = null, time = '2026-12-02T14:00:00+09:00', settings = {} } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'], ...(ua ? { userAgent: ua, isMobile: true } : {}) });
  await context.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html';
    const fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }, body: fs.readFileSync(fp) });
  });
  await context.route(/^https:\/\/m\.uber\.com\//, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>uber</title>' }));
  const log = await mock.install(context, {});
  await context.addInitScript(st => {
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', ...st }, meta: { ko: 1 } }));
  }, settings);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(time));
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 15000 });
  await page.waitForTimeout(500);
  return { context, page, log, errors };
}
// 지도에서 ll 을 길게 누른다(오른쪽 클릭) → 장소 카드(주소를 찾을 때까지)
async function pressAt(page, ll) {
  await page.evaluate(ll => window.__navi.MV.map.jumpTo({ center: ll, zoom: 15, offset: [0, -150] }), ll);
  await page.waitForTimeout(400);
  const p = await page.evaluate(ll => { const M = window.__navi.MV.map, q = M.project(ll), r = M.getCanvas().getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; }, ll);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.waitForFunction(() => window.__navi.S.screen === 'place' && !/주소를 찾는 중/.test(document.querySelector('.place__meta').textContent), null, { timeout: 8000 });
}
const card = page => page.evaluate(() => {
  const c = document.querySelector('.taxicard');
  if (!c) return null;
  const k = document.querySelector('#btnKakaoT'), u = document.querySelector('#btnUber');
  return { time: c.querySelector('#taxiTime').textContent, sub: c.querySelector('.taxicard__sum span').textContent, fare: c.querySelector('#taxiFare').textContent,
    night: (c.querySelector('.taxicard__night') || {}).textContent || '', kakao: { tag: k.tagName, text: k.textContent, href: k.getAttribute('href'), disabled: k.disabled }, uber: u.getAttribute('href'),
    route: c.querySelector('.taxicard__route').textContent, warn: (document.querySelector('#sheetBody .warnline') || {}).textContent || '' };
});
const lastValhalla = log => log.filter(x => x.startsWith('valhalla')).slice(-2);

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const { context, page, log, errors } = await newPage(browser);

  // 1. 길게 누른 곳 → 장소 카드 ‘택시’ → 경로 화면(택시)
  await pressAt(page, F.P.G);
  const more = await page.$$eval('.place__more .btn', bs => bs.map(b => b.textContent));
  t('장소 카드 아래 줄 맨 앞에 ‘택시’', () => assert.strictEqual(more[0], '택시'));
  const destName = await page.textContent('.place__name');
  const nv = log.length;
  await page.click('#btnTaxi');
  await page.waitForFunction(() => window.__navi.S.screen === 'preview' && document.querySelector('.taxicard #taxiTime') && document.querySelector('#taxiTime').textContent !== '—', null, { timeout: 8000 });
  const T1 = await card(page);
  const tr = await page.evaluate(() => { const t = window.__navi.S.trip; return { mode: t.mode, n: t.routes.length, d: t.routes[0].distance, dest: [t.dest.lat, t.dest.lon, t.dest.name], me: [window.__navi.S.me.lat, window.__navi.S.me.lon] }; });
  const plan = await page.evaluate(() => ({ pressed: document.querySelector('#mode-taxi').getAttribute('aria-pressed'), prefs: !!document.querySelector('#plan .prefs'), stopBtn: /경유지 추가/.test(document.querySelector('#plan').innerText), start: !!document.querySelector('#btnStart'), rcards: document.querySelectorAll('.rcard').length }));
  t('이동 방법 ‘택시’, 경로 옵션·경유지 추가·안내 시작·경로 후보 카드 없음', () => assert.deepStrictEqual(plan, { pressed: 'true', prefs: false, stopBtn: false, start: false, rcards: 0 }));
  t('차량 길 하나(Valhalla 차량, 출발·도착만)', () => {
    assert.deepStrictEqual([tr.mode, tr.n], ['taxi', 1]);
    const v = log.slice(nv).filter(x => x.startsWith('valhalla'));
    assert(v.some(x => x === 'valhalla-costing auto'), v.join(' | '));
    assert(v.filter(x => / locs=/.test(x)).every(x => / locs=2 /.test(x + ' ')), v.join(' | '));
  });
  t('걸리는 시간·도착 시각·거리', () => { assert(/^(\d+시간 )?\d+분$/.test(T1.time), T1.time); assert(/^(오전|오후) \d{1,2}:\d{2} 도착 · [\d.,]+\s?k?m$/.test(T1.sub), T1.sub); });
  t('어림 요금(낮): 4,800원 + 131m마다 100원', () => { assert.strictEqual(T1.fare, fare(tr.d)); assert.strictEqual(T1.night, ''); });
  t('컴퓨터: 카카오 T 는 누를 수 없음(휴대폰)', () => assert.deepStrictEqual([T1.kakao.tag, T1.kakao.disabled, T1.kakao.text], ['BUTTON', true, '카카오 T(휴대폰)']));
  t('우버: 지금 위치(my_location) → 도착 좌표·이름', () => assert.strictEqual(T1.uber, `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${tr.dest[0].toFixed(6)}&dropoff[longitude]=${tr.dest[1].toFixed(6)}&dropoff[nickname]=${encodeURIComponent(tr.dest[2])}`));
  t('출발 → 도착 줄', () => assert.strictEqual(T1.route, `현재 위치 → ${destName}`));
  const drawn = await page.evaluate(() => window.__navi.MV.map.getSource('routes').serialize().data.features.length);
  t('지도에 그 길', () => assert(drawn >= 1, drawn));
  await page.screenshot({ path: path.join(OUT, 'taxi-1.png') });

  // 2. 우버로 부르면 최근 목적지에
  const [popup] = await Promise.all([context.waitForEvent('page'), page.click('#btnUber')]);
  await popup.waitForLoadState().catch(() => {});
  t('우버 단추는 새 창으로 우버 주소', () => assert(popup.url().startsWith('https://m.uber.com/ul/?action=setPickup'), popup.url()));
  await popup.close();
  const rec = await page.evaluate(() => window.__navi.store.recents[0] && window.__navi.store.recents[0].name);
  t('부른 곳은 최근 목적지에', () => assert.strictEqual(rec, destName));

  // 3. 차량 ↔ 택시
  await page.click('#mode-car');
  await page.waitForSelector('.rcard', { timeout: 8000 });
  const car = await page.evaluate(() => [!!document.querySelector('#btnStart'), !!document.querySelector('.taxicard'), !!document.querySelector('#plan .prefs')]);
  t('차량으로: 경로 후보·안내 시작·경로 옵션(택시 칸 없음)', () => assert.deepStrictEqual(car, [true, false, true]));
  // 경유지가 있으면 택시는 빼고 부른다
  await page.evaluate(G => { window.__navi.S.trip.stops.push({ name: '가온경유지', lat: G[1] + 0.002, lon: G[0] - 0.01 }); }, F.P.G);
  const nv2 = log.length;
  await page.click('#mode-taxi');
  await page.waitForFunction(() => document.querySelector('#taxiTime') && document.querySelector('#taxiTime').textContent !== '—', null, { timeout: 8000 });
  const T3 = await card(page);
  t('경유지가 있으면 ‘택시는 경유지 1곳을 빼고…’, 길은 출발·도착만', () => {
    assert(/택시는 경유지 1곳을 빼고/.test(T3.warn), T3.warn);
    const v = log.slice(nv2).filter(x => / locs=/.test(x));
    assert(v.length && v.every(x => / locs=2 /.test(x + ' ')), v.join(' | '));
  });
  await page.evaluate(() => { window.__navi.S.trip.stops.length = 0; });

  // 4. 심야(23:30) 40% 할증
  await page.clock.setFixedTime(new Date('2026-12-02T23:30:00+09:00'));
  await page.evaluate(() => window.__navi.renderSheet());
  const T4 = await card(page);
  t('밤 11시 반: 6,700원 + 131m마다 140원, ‘심야 할증 40%’', () => { assert.strictEqual(T4.fare, fare(tr.d, 40)); assert.strictEqual(T4.night, '심야 할증 40%'); });
  t('오류 없음', () => assert.deepStrictEqual(errors, []));
  await context.close();

  // 5. 안드로이드: 카카오 T intent(지금 위치·도착 좌표, 앱이 없으면 플레이 스토어), 기본 이동 방법 ‘택시’
  const a = await newPage(browser, { ua: ANDROID, settings: { mode: 'taxi' } });
  await pressAt(a.page, F.P.G);
  await a.page.click('.place__acts .btn--primary');      // 여기로 길 안내 → 기본 이동 방법(택시)
  await a.page.waitForFunction(() => document.querySelector('#taxiTime') && document.querySelector('#taxiTime').textContent !== '—', null, { timeout: 8000 });
  const A1 = await card(a.page);
  const am = await a.page.evaluate(() => { const t = window.__navi.S.trip; return { mode: t.mode, me: [window.__navi.S.me.lat, window.__navi.S.me.lon], dest: [t.dest.lat, t.dest.lon] }; });
  t('기본 이동 방법이 택시면 ‘여기로 길 안내’도 택시로', () => assert.strictEqual(am.mode, 'taxi'));
  t('안드로이드: 카카오 T 부르기 = intent://taxi/set(출발·도착 좌표)', () => {
    const q = `origin_lat=${am.me[0].toFixed(6)}&origin_lng=${am.me[1].toFixed(6)}&dest_lat=${am.dest[0].toFixed(6)}&dest_lng=${am.dest[1].toFixed(6)}`;
    assert.deepStrictEqual([A1.kakao.tag, A1.kakao.text, A1.kakao.href], ['A', '카카오 T로 부르기', `intent://taxi/set?${q}#Intent;scheme=kakaot;package=com.kakao.taxi;end`]);
  });
  t('안드로이드 오류 없음', () => assert.deepStrictEqual(a.errors, []));
  await a.context.close();

  // 6. 320px: 이동 방법 다섯이 한 줄(넘치지 않음), 택시 칸도
  const n = await newPage(browser, { width: 320 });
  await pressAt(n.page, F.P.G);
  await n.page.click('#btnTaxi');
  await n.page.waitForFunction(() => document.querySelector('#taxiTime') && document.querySelector('#taxiTime').textContent !== '—', null, { timeout: 8000 });
  const ov = await n.page.evaluate(() => {
    const m = document.querySelector('#plan .modes'), row = m.closest('.plan__row'), c = document.querySelector('.taxicard');
    return [document.documentElement.scrollWidth - innerWidth, row.scrollWidth <= row.clientWidth + 1, m.getBoundingClientRect().right <= row.getBoundingClientRect().right + 1, c.scrollWidth <= c.clientWidth + 1,
      [...m.querySelectorAll('button')].map(b => b.textContent).join(',')];
  });
  t('320px: 이동 방법 다섯이 한 줄, 넘치지 않음', () => assert.deepStrictEqual(ov, [0, true, true, true, '차량,도보,자전거,대중교통,택시']));
  await n.page.screenshot({ path: path.join(OUT, 'taxi-2-320.png') });
  t('320px 오류 없음', () => assert.deepStrictEqual(n.errors, []));
  await n.context.close();

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
