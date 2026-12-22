// 자전거(v6.3) 시험(가짜 네트워크, 지어낸 대여소): node test/e2e-bike.js
//  · 장소 카드 ‘자전거’ → 대여소 자전거 길: 빈 대여소를 피해 빌릴 곳·반납할 곳, 시간·구간, 남은 자전거, 다른 대여소로 바꾸기(목록·지도), 새로 고침
//  · 키가 없을 때·틀렸을 때·대여소가 없는 길·서버가 안 될 때, 전기자전거·내 자전거, 앱 여는 단추(안드로이드·아이폰·컴퓨터), 설정의 키와 시험
//  · 안내: 대여소까지 걷기 → 자전거 → 걷기를 저절로, 손으로 넘기기, 타고 가면 저절로, 자전거가 다 나갔을 때 다른 대여소로, 벗어나면 다시 찾기, 기록은 한 건
//  · 바뀐 화면(이동 방법 다섯·‘바꾸기’ 단추 자리), 320px·360px·밤
const { chromium } = require('playwright');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
const G = require('./load')(['01-geo', '00-util']);
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const KEY = 'TEST/bike+key==';
let fails = 0, n = 0;
const t = (name, fn) => { n++; try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 6).join(' ')); } };
const DEST = { name: '시험극장', addr: '서울 가상구 대학로 101', lat: F.P.G[1], lon: F.P.G[0] };

async function open(browser, { w = 390, h = 844, ua = AND, st = {}, net = {}, me = F.P.A } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', ...(ua ? { userAgent: ua, isMobile: true } : {}) });
  await c.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: mock.SITE.slice(0, -1) });
  const log = await mock.install(c, { bike: true, ...net });
  await mock.site(c);
  // 위치는 시험이 직접 넣는다(__fix). 말한 것은 __said 에
  await c.addInitScript(([s, me]) => {
    if (!localStorage.getItem('gilnavi.v1')) localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', ...s }, meta: { ko: 1 } }));
    const cbs = []; window.__said = [];
    window.__fix = (lon, lat, speed = 0, heading = null, acc = 6) => { window.__p = { coords: { longitude: lon, latitude: lat, accuracy: acc, speed, heading }, timestamp: Date.now() }; cbs.forEach(f => f(window.__p)); };
    window.__fix(me[0], me[1]);
    const g = { watchPosition: f => { cbs.push(f); setTimeout(() => f(window.__p), 0); return 1; }, clearWatch() {}, getCurrentPosition: f => f(window.__p) };
    Object.defineProperty(navigator, 'geolocation', { get: () => g });
  }, [st, me]);
  const p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(mock.SITE);
  await p.waitForFunction(() => window.__navi && !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 20000 });
  await p.evaluate(() => { const V = window.__navi.Voice, o = V.say.bind(V); V.say = (x, y) => { window.__said.push(x); return o(x, y); }; });
  return { c, p, log, errs };
}
const go = (p, dest = DEST, mode = 'bike') => p.evaluate(([d, m]) => window.__navi.startTrip(d, { mode: m }), [dest, mode]);
const ready = async p => { await p.waitForFunction(() => { const x = window.__navi.S.trip; return x && !x.loading && (x.routes.length || x.err); }, null, { timeout: 30000 }); await p.waitForTimeout(80); };
const txt = (p, s) => p.$eval(s, e => e.textContent).catch(() => null);
const view = p => p.evaluate(() => { const b = window.__navi.S.trip.bk, q = s => { const e = document.querySelector(s); return e ? e.textContent : null; };
  return { kind: b.kind, want: b.want, a: b.plan && b.plan.a && b.plan.a.id, b: b.plan && b.plan.b && b.plan.b.id, legs: b.legs && b.legs.map(l => [l.kind, l.mode, Math.round(l.dist), !!l.route.guess]), time: q('#bikeTime'), A: q('#bkA'), B: q('#bkB'), note: q('#bikeNote') }; });
// 지금 구간의 경로를 step m 씩 따라간다
async function follow(p, { from = 0, to = Infinity, v = 1.4, step = 5, ms = 15, side = 0 } = {}) {
  const c = await p.evaluate(() => window.__navi.S.nav.route.coords), cum = G.cumDist(c), end = Math.min(to, cum[cum.length - 1]);
  for (let d = from; d < end + step; d += step) { const q = G.pointAt(c, cum, Math.min(d, end)), a = side ? G.offsetPt(q.p, q.brg + 90, side) : q.p; await p.evaluate(x => window.__fix(...x), [a[0], a[1], v, q.brg]); await p.waitForTimeout(ms); }
}
const nav = p => p.evaluate(() => { const x = window.__navi.S.nav, q = s => { const e = document.querySelector(s); return e && !e.hidden ? e.textContent : null; };
  return x && { li: x.li, mode: x.mode, legs: x.legs && x.legs.length, dock: x.legs && x.legs[0].dock && x.legs[0].dock.id, bar: q('#legbar'), next: q('#gNext'), time: q('#gTime'), data: document.querySelector('#app').dataset.mode, rr: x.rr }; });
const said = p => p.evaluate(() => window.__said.splice(0));

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

  console.log('대여소 자전거(키 있음)');
  let x = await open(browser, { st: { bikeKey: KEY } });
  let { p, log, errs } = x;
  await p.evaluate(g => window.__navi.MV.onLongPress({ lat: g[1], lng: g[0] }), F.P.G);
  await p.waitForSelector('#btnBike');
  await p.click('#btnBike'); await ready(p);
  let s = await view(p);
  t('장소 카드의 ‘자전거’ → 빈 대여소와 한 대뿐인 곳을 지나 7대 있는 곳에서, 도착지 곁에 반납', () => { assert.deepStrictEqual([s.kind, s.a, s.b], ['dock', 'ST-2', 'ST-11']); });
  t('구간 셋: 걷기 → 자전거 → 걷기, 걷는 길도 서버에서 찾은 길', () => assert.deepStrictEqual(s.legs.map(l => [l[0], l[1], l[3]]), [['walk1', 'walk', false], ['ride', 'bike', false], ['walk2', 'walk', false]]));
  t('빌릴 곳·남은 대수·반납할 곳을 보인다(번호는 떼고)', () => { assert.match(s.A, /빌리기가온공원 정문걸어서 4분 · 270m7대/); assert.match(s.B, /반납시험극장 앞도착지까지 걸어서 2분/); });
  t('걸리는 시간 = 세 구간 + 빌리고 반납하는 3분', () => assert.strictEqual(s.time, '17분'));
  t('대여소는 1,000줄씩 세 번, 경로는 자전거 한 번·도보 두 번', () => { assert.strictEqual(log.filter(l => /^bike-open/.test(l)).length, 3); assert.deepStrictEqual(log.filter(l => /costing (bicycle|pedestrian)/.test(l)).map(l => l.split(' ')[1]), ['bicycle', 'pedestrian', 'pedestrian']); });
  t('키는 주소에 맞게 바꿔 보내고 CityBikes 는 부르지 않음', () => { assert(log.some(l => l.includes('raw=TEST%2Fbike%2Bkey%3D%3D'))); assert(!log.some(l => /citybikes/.test(l))); });
  const map = await p.evaluate(() => { const M = window.__navi.MV.map, f = id => M.getSource(id)._data.features || (M.getSource(id)._data.geojson || {}).features || []; return { docks: f('docks').map(q => [q.properties.n, q.properties.pick, q.properties.off, q.properties.label]), walk: f('transit').filter(q => q.properties.k === 'walk').length, route: f('routes').length }; });
  t('지도: 빌릴 곳·반납할 곳 크게, 빈 곳은 회색, 반납하는 쪽은 P, 걷는 길 점선 둘', () => { assert.deepStrictEqual(map.docks.slice(0, 2), [['7', true, false, '빌리기'], ['P', true, false, '반납']]); assert(map.docks.some(q => q[0] === '0' && q[2])); assert.strictEqual(map.walk, 2); assert.strictEqual(map.route, 1); });
  const ui = await p.evaluate(() => ({ prefs: [...document.querySelectorAll('.prefs button')].map(b => b.textContent), stop: /경유지 추가/.test(document.querySelector('#plan').textContent), start: !!document.querySelector('#btnStart'), save: !!document.querySelector('#btnSaveRoute'), kinds: [...document.querySelectorAll('.bikeseg button')].map(b => b.textContent) }));
  t('추천·자전거길 위주·언덕 피하기·최단거리 / 따릉이·전기자전거·내 자전거', () => assert.deepStrictEqual(ui, { prefs: ['추천', '자전거길 위주', '언덕 피하기', '최단거리'], stop: false, start: true, save: false, kinds: ['따릉이', '전기자전거', '내 자전거'] }));
  // 목록에서 다른 대여소
  await p.click('#bkA');
  const near = await p.$$eval('.bklist button', b => b.map(q => [q.textContent, q.disabled]));
  t('‘빌리기’를 누르면 곁의 다른 대여소(가까운 순, 없는 곳은 못 누름)', () => { assert.match(near[0][0], /가온역 1번출구 앞.*없음/); assert.strictEqual(near[0][1], true); assert.match(near[1][0], /누리도서관.*1대/); assert.strictEqual(near.length, 3); });
  let k = log.length;
  await p.click('.bklist button[data-id="ST-4"]'); await ready(p); s = await view(p);
  t('고르면 그 대여소로 다시, 반납할 곳과 그 걷는 길은 그대로(새로 묻는 것은 자전거·앞 걷기 둘)', () => { assert.deepStrictEqual([s.a, s.b], ['ST-4', 'ST-11']); assert.deepStrictEqual(log.slice(k).filter(l => /costing (b|p)/.test(l)).length, 2); assert(!log.slice(k).some(l => /bike-open/.test(l))); });
  // 지도의 점
  await p.evaluate(() => window.__navi.setSheetSize('peek')); await p.waitForTimeout(500);
  const tap = async id => { const q = await p.evaluate(id => { const N = window.__navi, m = N.S.trip.bk.marks.find(y => y.id === id); N.MV.map.jumpTo({ center: [m.lon, m.lat], zoom: 16 }); return [m.lon, m.lat]; }, id); await p.waitForTimeout(500); const xy = await p.evaluate(q => { const M = window.__navi.MV.map, z = M.project(q), r = M.getCanvas().getBoundingClientRect(); return [r.left + z.x, r.top + z.y]; }, q); await p.mouse.click(...xy); await p.waitForTimeout(400); };
  await tap('ST-12'); await ready(p); s = await view(p);
  t('지도에서 반납 쪽 점을 누르면 그곳에 반납(빈 대여소여도 반납은 된다)', () => assert.deepStrictEqual([s.a, s.b], ['ST-4', 'ST-12']));
  await tap('ST-1'); s = await view(p);
  const toast = await txt(p, '#toast');
  t('자전거가 없는 대여소를 누르면 알리고 그대로', () => { assert.strictEqual(s.a, 'ST-4'); assert.match(toast, /가온역 1번출구 앞 대여소에는 지금 자전거가 없습니다/); });
  // 새로 고침
  await p.evaluate(() => { window.__navi.setSheetSize('half'); window.__navi._docks.get('seoul').at -= 20e3; });
  log.docks.find(q => q.id === 'ST-4').n = 3; k = log.length;
  await p.click('#btnDockRefresh'); await ready(p); s = await view(p);
  t('‘새로 고침’: 다시 받아 그 대여소의 수를 고친다', () => { assert.strictEqual(log.slice(k).filter(l => /bike-open/.test(l)).length, 3); assert.match(s.A, /3대/); });
  await p.click('.prefs button:text-is("언덕 피하기")'); await ready(p);
  t('경로 옵션을 바꾸면 자전거 구간만 그 옵션으로', () => { const r = log.filter(l => /^valhalla \{"bicycle/.test(l)).pop(); assert.match(r, /"use_hills":0[,}]/); assert.match(r, /"cycling_speed":14/); });
  // 출발·도착 바꾸기(자리를 옮긴 단추)
  const sw = await p.evaluate(() => { const b = document.querySelector('[aria-label="출발지와 도착지 바꾸기"]'), r = b.closest('.plan__row'); return r.textContent; });
  await p.click('[aria-label="출발지와 도착지 바꾸기"]'); await ready(p);
  const swapped = await p.evaluate(() => [window.__navi.S.trip.origin.lat, window.__navi.S.trip.dest.name]);
  t('‘바꾸기’ 단추는 도착 줄에 있고, 누르면 출발과 도착이 바뀐다', () => { assert.match(sw, /^도착/); assert(Math.abs(swapped[0] - F.P.G[1]) < 1e-6); assert.strictEqual(swapped[1], '현재 위치'); });
  t('오류 없음', () => assert.deepStrictEqual(errs, []));
  await x.c.close();

  console.log('앱 여는 단추');
  x = await open(browser, { st: { bikeKey: KEY } }); ({ p, log, errs } = x);
  await go(p); await ready(p);
  const a1 = await p.$$eval('#bikeApps .handoff__btns > *', b => b.map(q => [q.textContent, q.getAttribute('href')]));
  t('따릉이 길: 따릉이·티머니GO, 안드로이드는 플레이 스토어의 그 앱', () => { assert.deepStrictEqual(a1.map(q => q[0]), ['따릉이', '티머니GO']); assert(a1[0][1].startsWith('intent://details?id=com.dki.spb_android#Intent;scheme=market;package=com.android.vending;')); assert(a1[1][1].includes('id=kr.co.tmoney.tia#')); });
  await p.click('#bk-ebike'); await ready(p); s = await view(p);
  const eb = await p.evaluate(() => ({ apps: [...document.querySelectorAll('#bikeApps .handoff__btns > *')].map(q => [q.textContent, q.getAttribute('href')]), first: [...document.querySelector('#sheetBody').children].findIndex(e => e.id === 'bikeApps') < [...document.querySelector('#sheetBody').children].findIndex(e => e.classList.contains('routes')), cards: document.querySelectorAll('.rcard').length, stop: /경유지 추가/.test(document.querySelector('#plan').textContent), docks: (window.__navi.MV.map.getSource('docks')._data.features || (window.__navi.MV.map.getSource('docks')._data.geojson || {}).features || []).length, kind: window.__navi.store.settings.bikeKind }));
  t('전기자전거: 스윙·지쿠·카카오 T 가 길보다 위에, 길 후보 둘, 경유지를 넣을 수 있음, 대여소는 지움, 고른 종류를 기억', () => { assert.deepStrictEqual(eb.apps.map(q => q[0]), ['스윙', '지쿠', '카카오 T']); assert(eb.apps[0][1].includes('id=com.co.swing#')); assert.strictEqual(eb.apps[2][1], 'intent://bike#Intent;scheme=kakaot;package=com.kakao.taxi;end'); assert.deepStrictEqual([eb.first, eb.cards, eb.stop, eb.docks, eb.kind], [true, 2, true, 0, 'ebike']); });
  t('전기자전거 빠르기로 물음', () => assert.match(log.filter(l => /^valhalla \{"bicycle/.test(l)).pop(), /"cycling_speed":19/));
  await p.evaluate(() => { document.querySelector('#app-swing').addEventListener('click', e => e.preventDefault()); });
  await p.click('#app-swing'); await p.waitForTimeout(200);
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => null), rec = await p.evaluate(() => window.__navi.store.recents[0].name), ct = await txt(p, '#toast');
  t('스윙을 열 때 도착지 주소를 복사했다고 알리고 최근 목적지에 남긴다', () => { assert.strictEqual(clip, DEST.addr); assert.match(ct, /도착지를 복사했습니다/); assert.strictEqual(rec, DEST.name); });
  await p.click('#bk-own'); await ready(p);
  const own = await p.evaluate(() => [!!document.querySelector('#bikeApps'), document.querySelectorAll('.rcard').length]);
  t('내 자전거: 앱 단추 없이 길만', () => assert.deepStrictEqual(own, [false, 2]));
  await p.waitForTimeout(400); await p.reload(); await p.waitForFunction(() => window.__navi && window.__navi.S.gps === 'ok' && !document.getElementById('boot')); await go(p); await ready(p);
  s = await view(p); t('다시 열어도 마지막에 고른 종류(내 자전거)로', () => assert.strictEqual(s.kind, 'own'));
  t('오류 없음', () => assert.deepStrictEqual(errs, []));
  await x.c.close();
  x = await open(browser, { ua: IOS, st: { bikeKey: KEY, bikeKind: 'ebike' } }); await go(x.p); await ready(x.p);
  const ios = await x.p.$$eval('#bikeApps .handoff__btns > *', b => b.map(q => [q.tagName, q.getAttribute('href')]));
  t('아이폰: 스윙·지쿠는 앱 스토어, 카카오 T 는 앱을 바로(단추)', () => assert.deepStrictEqual(ios, [['A', 'https://apps.apple.com/kr/app/id1459344011'], ['A', 'https://apps.apple.com/kr/app/id1501264071'], ['BUTTON', null]]));
  await x.c.close();
  x = await open(browser, { ua: null, w: 1200, h: 800, st: { bikeKind: 'ebike' } }); await go(x.p); await ready(x.p);
  const pc = await x.p.$$eval('#bikeApps a', b => b.map(q => q.getAttribute('href')));
  t('컴퓨터: 플레이 스토어 웹 화면', () => { assert.strictEqual(pc.length, 3); assert(pc.every(q => q.startsWith('https://play.google.com/store/apps/details?id='))); });
  await x.c.close();

  console.log('키가 없거나 안 될 때');
  x = await open(browser); ({ p, log, errs } = x);
  await go(p); await ready(p); s = await view(p);
  const kl = await txt(p, '#dockNoCount'), rf = await p.$('#btnDockRefresh'), src = await p.$eval('.note a[href="https://citybik.es"]', a => a.textContent).catch(() => null);
  t('키 없음: CityBikes 의 자리로 가장 가까운 대여소, 대수는 모름(‘?’), 새로 고침 없음, 출처와 주소를 적음', () => { assert(log.includes('citybikes seoul-bike') && !log.some(l => /bike-open/.test(l))); assert.deepStrictEqual([s.a, s.b], ['ST-1', 'ST-11']); assert.match(s.A, /\?/); assert.match(kl, /몇 대 남았는지는 모릅니다/); assert.strictEqual(rf, null); assert.strictEqual(src, 'CityBikes'); });
  await p.click('#btnBikeKey'); await p.waitForSelector('#bikeKey');
  await p.click('#bikeKeyTest'); const m0 = await txt(p, '#bikeKeyMsg');
  await p.fill('#bikeKey', 'wrong'); await p.click('#bikeKeyTest'); await p.waitForFunction(() => !/확인하는 중/.test(document.querySelector('#bikeKeyMsg').textContent));
  const m1 = await txt(p, '#bikeKeyMsg');
  await p.fill('#bikeKey', '  ' + KEY + ' '); await p.click('#bikeKeyTest'); await p.waitForFunction(() => /됩니다/.test(document.querySelector('#bikeKeyMsg').textContent), null, { timeout: 8000 });
  const m2 = await txt(p, '#bikeKeyMsg'), saved = await p.evaluate(() => window.__navi.store.settings.bikeKey);
  t('‘키 넣기’ → 설정의 자전거 칸. 빈 키·틀린 키·맞는 키를 시험', () => { assert.match(m0, /먼저 키를/); assert.match(m1, /등록되지 않은 키/); assert.match(m2, /대여소 2,299곳, 지금 [\d,]+대/); assert.strictEqual(saved, KEY); });
  await p.click('#overlay [aria-label="닫기"]'); await p.waitForFunction(() => window.__navi.S.trip.bk.D && window.__navi.S.trip.bk.D.live && !window.__navi.S.trip.loading, null, { timeout: 20000 }); await p.waitForTimeout(100);
  s = await view(p);
  t('설정을 닫으면 새 키로 다시 찾아 빈 대여소를 피한다', () => { assert.strictEqual(s.a, 'ST-2'); assert.match(s.A, /7대/); });
  t('오류 없음', () => assert.deepStrictEqual(errs, []));
  await x.c.close();
  x = await open(browser, { st: { bikeKey: 'wrong' } }); await go(x.p); await ready(x.p);
  const bad = await txt(x.p, '#dockKeyBad'); s = await view(x.p);
  t('틀린 키: 까닭을 보이고 자리만으로라도 안내', () => { assert.match(bad, /등록되지 않은 키/); assert.strictEqual(s.kind, 'dock'); });
  await x.c.close();
  x = await open(browser, { net: { cbDown: true } }); await go(x.p); await ready(x.p); s = await view(x.p);
  t('대여소 자료를 못 받으면 까닭을 알리고 전기자전거 길로', () => { assert.deepStrictEqual([s.want, s.kind], ['dock', 'ebike']); assert.match(s.note, /대여소 자료를 받지 못했습니다/); });
  await x.c.close();
  x = await open(browser, { st: { bikeKey: KEY } });
  await go(x.p, { name: '남쪽 이웃 도시', addr: '', lat: 37.44, lon: 126.99 }); await ready(x.p); s = await view(x.p);
  t('도착지에 대여소가 없으면(서울 밖) 까닭과 함께 전기자전거 길', () => { assert.strictEqual(s.kind, 'ebike'); assert.match(s.note, /도착지에서 걸어갈 거리\(1\.2km\)에 따릉이 대여소가 없습니다/); });
  await x.p.click('#bk-ebike'); await ready(x.p); s = await view(x.p);
  t('전기자전거를 직접 고르면 그 알림은 사라진다', () => { assert.deepStrictEqual([s.want, s.note], ['ebike', null]); });
  await x.c.close();
  x = await open(browser, { me: [126.53, 33.5], st: { bikeKey: KEY } }); await go(x.p, { name: '섬 도착지', addr: '', lat: 33.51, lon: 126.55 }); await ready(x.p); s = await view(x.p);
  t('공영자전거 자료가 없는 고장: 대여소를 묻지 않고 전기자전거 길', () => { assert.strictEqual(s.kind, 'ebike'); assert.match(s.note, /자료가 있는 공영자전거/); assert(!x.log.some(l => /bike-open|citybikes/.test(l))); });
  await x.c.close();
  x = await open(browser, { st: { bikeKey: KEY }, net: { valhallaDown: true } }); await go(x.p); await ready(x.p);
  t('Valhalla 가 안 되면 OSRM 자전거 서버로', () => assert(x.log.some(l => /^osrm bike/.test(l))));
  await x.c.close();

  console.log('대여소 자전거 안내');
  x = await open(browser, { st: { bikeKey: KEY } }); ({ p, log, errs } = x);
  await go(p); await ready(p); await p.click('#btnStart'); await p.waitForTimeout(500);
  let v = await nav(p), w = await said(p);
  t('시작: 대여소까지 걷기부터, 모두 걸리는 시간, 아래에 빌릴 대여소와 남은 대수', () => { assert.deepStrictEqual([v.li, v.mode, v.legs, v.data], [0, 'walk', 3, 'walk']); assert.match(w[0], /시험극장까지 따릉이 안내를 시작합니다\. 먼저 대여소까지 걸어서 .*모두 약 17분/); assert.match(v.bar, /가온공원 정문빌릴 대여소 · 자전거 7대/); assert.strictEqual(v.next, '빌렸어요'); assert.strictEqual(v.time, '17분'); });
  await follow(p, { to: 170 });
  v = await nav(p); t('걷는 동안은 그 구간 그대로', () => assert.strictEqual(v.li, 0));
  await follow(p, { from: 170 }); await p.waitForTimeout(900); v = await nav(p); w = await said(p);
  t('대여소에 닿으면 저절로 자전거 구간으로: 말과 앱 여는 단추, 속도가 보임', () => { assert.deepStrictEqual([v.li, v.mode, v.data], [1, 'bike', 'bike']); assert(w.includes('잠시 후 대여소입니다')); assert.match(w[w.length - 1], /대여소에 도착했습니다\. 자전거를 빌린 뒤 출발하세요\. 반납할 곳까지/); assert.match(v.bar, /자전거를 빌리세요.*따릉이 열기/); assert.strictEqual(v.next, null); });
  const spd = await p.$eval('#speed', e => getComputedStyle(e).display !== 'none'), cam = await p.$eval('#cambox', e => getComputedStyle(e).display);
  t('자전거 구간: 속도는 보이고 단속 카메라는 숨김', () => { assert.strictEqual(spd, true); assert.strictEqual(cam, 'none'); });
  const stand = async k => { for (let i = 0; i < k; i++) { await p.evaluate(() => { const c = window.__p.coords; window.__fix(c.longitude, c.latitude, 0, null); }); await p.waitForTimeout(60); } };
  await stand(8); w = await said(p);
  t('빌리는 동안 서 있으면 다음 회전을 말하지 않는다', () => assert.deepStrictEqual(w, []));
  await follow(p, { to: 300, v: 4, step: 6 }); v = await nav(p); w = await said(p);
  t('떠나면 안내를 시작하고, 아래 칸이 사라지고 ‘반납했어요’가 나온다', () => { assert(w.some(q => /가온로를 따라 1\.6킬로미터 직진입니다/.test(q)), w.join('/')); assert.strictEqual(v.bar, null); assert.strictEqual(v.next, '반납했어요'); });
  await follow(p, { from: 300, v: 4, step: 12 }); await p.waitForTimeout(900); v = await nav(p); w = await said(p);
  t('반납할 대여소에 닿으면 걷는 구간으로', () => { assert.deepStrictEqual([v.li, v.mode], [2, 'walk']); assert(w.some(q => /150미터 앞에서 나래길로 좌회전/.test(q))); assert.match(w[w.length - 1], /반납할 대여소에 도착했습니다\. 자전거를 반납하고 목적지까지 걸어가세요/); assert.match(v.bar, /자전거를 반납하세요/); assert.strictEqual(v.next, null); });
  await stand(5); w = await said(p); t('반납하는 동안에도', () => assert.deepStrictEqual(w, []));
  await follow(p, {}); await p.waitForTimeout(4200); w = await said(p);
  t('걷기 시작하면 목적지까지 회전 안내', () => assert(w.some(q => /나래길로 좌회전입니다/.test(q)), w.join('/')));
  const end = await p.evaluate(() => { const T = window.__navi.tripsAll(); return { screen: window.__navi.S.screen, bar: document.querySelector('#legbar').hidden, next: document.querySelector('#gNext').hidden, trips: T.map(q => [q.mode, q.arrived, q.len > 2000 && q.len < 2700, q.rr]), data: document.querySelector('#app').dataset.mode || null, roads: Object.keys(window.__navi.store.roads).length }; });
  t('목적지에서 끝. 주행 기록은 자전거 한 건, 차량 도로 학습에는 넣지 않음', () => { assert.match(w[w.length - 1], /목적지에 도착했습니다/); assert.deepStrictEqual(end, { screen: 'home', bar: true, next: true, trips: [['bike', true, true, 0]], data: null, roads: 0 }); });
  await p.click('button:text-is("주행 기록")'); await p.click('.item--trip');
  const tv = await p.evaluate(() => [document.querySelector('.place__meta').textContent, !!document.querySelector('#btnBikeAgain'), !!document.querySelector('#btnFollowTrip')]);
  t('기록 보기: ‘자전거’로 적히고, ‘이 경로로 안내’ 대신 도착지로 자전거 길', () => { assert.match(tv[0], /자전거/); assert.deepStrictEqual(tv.slice(1), [true, false]); });
  t('오류 없음', () => assert.deepStrictEqual(errs, []));
  await x.c.close();

  // 출발지를 손으로 골랐을 때: 지금 자리에서 다시 찾아 바로 시작
  x = await open(browser, { st: { bikeKey: KEY } }); p = x.p;
  const FROM = { name: '다른 출발지', lat: F.P.A[1] + 0.0022, lon: F.P.A[0] + 0.0005 };
  const goFrom = o => p.evaluate(([d, o]) => window.__navi.startTrip(d, { mode: 'bike', origin: o }), [DEST, o]);
  await goFrom(FROM); await ready(p); await p.click('#btnStart'); await p.click('.dialog .btn--primary');
  await p.waitForFunction(() => window.__navi.S.nav, null, { timeout: 20000 }); v = await nav(p);
  const st0 = await p.evaluate(() => { const L = window.__navi.S.nav.legs[0], c = L.route.coords[0]; return [L.kind, c, window.__navi.S.trip.origin]; });
  t('출발지를 손으로 고른 길에서 안내를 시작하면 지금 자리에서 다시 찾아 이어서 시작한다', () => { assert.deepStrictEqual([v.li, v.legs, st0[0], st0[2]], [0, 3, 'walk1', null]); assert(G.hav(st0[1], F.P.A) < 40, String(G.hav(st0[1], F.P.A))); });
  await p.click('#gEnd'); await p.click('.dialog .btn--danger'); await p.waitForTimeout(300);
  await goFrom(FROM); await ready(p); await p.evaluate(() => window.__fix(126.9784, 37.44)); await p.click('#btnStart'); await p.click('.dialog .btn--primary'); await p.waitForTimeout(300); await ready(p); s = await view(p);
  const no = await p.evaluate(() => [!!window.__navi.S.nav, window.__navi.S.screen]);
  t('지금 자리에 대여소가 없으면 시작하지 않고 까닭을 보인다', () => { assert.deepStrictEqual(no, [false, 'preview']); assert.strictEqual(s.kind, 'ebike'); assert.match(s.note, /출발지에서 걸어갈 거리.*따릉이 대여소가 없어/); });
  t('오류 없음', () => assert.deepStrictEqual(x.errs, []));
  await x.c.close();

  console.log('안내 중 달라질 때');
  x = await open(browser, { st: { bikeKey: KEY } }); ({ p, log, errs } = x);
  await go(p); await ready(p); await p.click('#btnStart'); await p.waitForTimeout(400); await follow(p, { to: 60 }); await said(p);
  log.docks.find(q => q.id === 'ST-2').n = 0; k = log.length;
  await p.evaluate(() => { window.__navi.S.nav.dockAt = 0; }); await follow(p, { from: 60, to: 70 }); await p.waitForTimeout(500);
  v = await nav(p); w = await said(p);
  t('가던 대여소의 자전거가 다 나가면(1분마다 그 줄만 다시 봄) 알리고 ‘다른 대여소’ 단추', () => { assert.deepStrictEqual(log.slice(k).filter(l => /bike-open/.test(l)).map(l => l.match(/rows=\d+/)[0]), ['rows=100']); assert(w.some(q => /가던 대여소에 남은 자전거가 없습니다/.test(q))); assert.match(v.bar, /지금 자전거 없음다른 대여소/); });
  await p.click('#btnSwapDock'); await p.waitForFunction(() => window.__navi.S.nav.legs[0].dock.id !== 'ST-2', null, { timeout: 20000 }); await p.waitForTimeout(200);
  v = await nav(p); w = await said(p);
  t('누르면 지금 자리에서 자전거가 남은 다른 대여소로', () => { assert(['ST-3', 'ST-4'].includes(v.dock), v.dock); assert.deepStrictEqual([v.li, v.mode], [0, 'walk']); assert(w.some(q => /다른 대여소로 안내합니다/.test(q))); assert.match(v.bar, /자전거 \d+대/); });
  await p.click('#gNext'); await p.waitForTimeout(3500); v = await nav(p); w = await said(p);
  t('‘빌렸어요’: 자전거 구간으로, 대여소에서 멀면 지금 자리에서 길을 다시 찾는다(말은 한 번만)', () => { assert.deepStrictEqual([v.li, v.mode, v.rr], [1, 'bike', 1]); assert(w.some(q => /반납할 대여소까지 안내합니다/.test(q)), w.join('/')); assert(!w.some(q => /새 경로로/.test(q)), w.join('/')); });
  await follow(p, { to: 200, v: 4, step: 6 }); await said(p); k = log.length;
  await p.evaluate(() => { window.__navi.S.nav.guide.lastReroute = 0; });      // 방금 다시 찾은 뒤 12초는 기다리므로
  // 옆길로 벗어나기(경로와 직각으로)
  const off = await p.evaluate(() => { const N = window.__navi.S.nav; return [N.lastSt.p, N.lastSt.heading]; });
  for (let i = 1; i <= 44; i++) { const q = G.offsetPt(off[0], off[1] + 90, i * 4); await p.evaluate(y => window.__fix(...y), [q[0], q[1], 4, (off[1] + 90) % 360]); await p.waitForTimeout(260); }
  await p.waitForTimeout(2500); w = await said(p); v = await nav(p);
  t('자전거로 벗어나면 그 자리에서 반납할 대여소까지 자전거 길을 다시', () => { assert(w.some(q => /다시 탐색/.test(q)), w.join('/')); assert(log.slice(k).some(l => /costing bicycle/.test(l))); assert.deepStrictEqual([v.li, v.mode], [1, 'bike']); assert(v.rr >= 1); });
  await p.click('#gNext'); await p.waitForTimeout(3000); v = await nav(p);
  t('‘반납했어요’: 목적지까지 걷는 구간으로', () => assert.deepStrictEqual([v.li, v.mode, v.next], [2, 'walk', null]));
  await p.click('#gEnd'); await p.click('.dialog .btn--danger'); await p.waitForTimeout(300);
  const fin = await p.evaluate(() => [window.__navi.S.nav, document.querySelector('#legbar').hidden]);
  t('종료하면 깨끗이 끝난다', () => assert.deepStrictEqual(fin, [null, true]));
  t('오류 없음', () => assert.deepStrictEqual(errs, []));
  await x.c.close();
  // 도착을 놓치고 타고 갈 때
  x = await open(browser, { st: { bikeKey: KEY } }); p = x.p;
  await go(p); await ready(p); await p.click('#btnStart'); await p.waitForTimeout(400); await follow(p, { to: 230 });
  const D2 = F.DOCKS[1];
  for (let i = 0; i < 34; i++) { const q = G.offsetPt([D2.lon - 0.0003, D2.lat], 80, i * 4); await p.evaluate(y => window.__fix(...y), [q[0], q[1], 4.2, 80]); await p.waitForTimeout(300); if ((await nav(p)).li) break; }
  v = await nav(p);
  t('대여소 곁에서 자전거 빠르기로 떠나면 저절로 자전거 구간', () => { assert.strictEqual(v.li, 1); });
  await x.c.close();
  // 모의 이동
  x = await open(browser, { st: { bikeKey: KEY } }); p = x.p;
  await p.evaluate(() => { window.__simFactor = 40; }); await go(p); await ready(p); await p.click('button:has-text("모의 이동")');
  const tag = await txt(p, '#simbar .tag');
  await p.waitForFunction(() => window.__navi.S.screen === 'home', null, { timeout: 60000 });
  w = await said(p); const none = await p.evaluate(() => window.__navi.tripsAll().length);
  t('모의 이동: 세 구간을 끝까지, 기록은 남기지 않음', () => { assert.strictEqual(tag, '모의 이동'); assert(w.some(q => /대여소에 도착했습니다/.test(q)) && w.some(q => /반납할 대여소에 도착/.test(q)) && /목적지에 도착/.test(w[w.length - 1])); assert.strictEqual(none, 0); });
  await x.c.close();
  // 전기자전거 안내
  x = await open(browser, { st: { bikeKind: 'ebike' } }); p = x.p;
  await go(p); await ready(p); await p.click('#btnStart'); await p.waitForTimeout(500); v = await nav(p); w = await said(p);
  t('전기자전거: 구간 없이 도착지까지 자전거 안내', () => { assert.deepStrictEqual([v.mode, v.legs, v.bar, v.next], ['bike', null, null, null]); assert.match(w[0], /자전거 안내를 시작합니다/); });
  await x.c.close();

  console.log('설정·좁은 화면');
  x = await open(browser, { w: 320, h: 640, st: { bikeKey: KEY, theme: 'night' } }); p = x.p;
  await p.evaluate(() => window.__navi.openSettings());
  await p.click('.seg[aria-label="기본 이동 방법"] button:text-is("자전거")'); await p.click('#overlay [aria-label="닫기"]');
  const cred = await p.evaluate(() => { window.__navi.openSettings(); const a = [...document.querySelectorAll('.credits a')].map(q => q.href); document.querySelector('#overlay [aria-label="닫기"]').click(); return a; });
  t('출처: 공공데이터포털·CityBikes 주소', () => { assert(cred.includes('https://citybik.es/')); assert(cred.includes('https://www.data.go.kr/data/15126639/openapi.do')); });
  await p.evaluate(d => window.__navi.startTrip(d), DEST); await ready(p); s = await view(p);
  t('기본 이동 방법 ‘자전거’면 목적지를 고를 때 자전거로', () => assert.strictEqual(s.kind, 'dock'));
  for (const w0 of [320, 360, 390, 430]) {
    await p.setViewportSize({ width: w0, height: 740 }); await p.waitForTimeout(250);
    const o = await p.evaluate(() => { const m = document.querySelector('.modes'), pl = document.querySelector('#plan').getBoundingClientRect(), b = [...m.querySelectorAll('button')].map(q => q.getBoundingClientRect()), sb = document.querySelector('#sheetBody'); return { line: new Set(b.map(q => Math.round(q.top))).size, inside: b[0].left >= pl.left + 40 && b[b.length - 1].right <= pl.right, cut: [...m.querySelectorAll('button')].some(q => q.scrollWidth > q.clientWidth + 1), page: document.documentElement.scrollWidth - innerWidth, sheet: sb.scrollWidth - sb.clientWidth }; });
    t(`${w0}px: 이동 방법 다섯이 한 줄, 넘치지 않음`, () => assert.deepStrictEqual(o, { line: 1, inside: true, cut: false, page: 0, sheet: 0 }));
  }
  t('오류 없음', () => assert.deepStrictEqual(x.errs, []));
  await x.c.close();

  await browser.close();
  console.log(fails ? `\n${fails} FAILED (${n})` : `\ne2e-bike: ${n}개 통과`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
