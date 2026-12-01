// 실시간 교통(v4.8~4.9) 시험(가짜 네트워크·가짜 교통 타일·가짜 WFS, 시계 고정): node test/e2e-traffic.js
//  · 처음엔 켜짐: 지도 층(v4.9 부터 경로선 아래), 국가교통정보센터 타일 주소(확대 7~15, 같은 z 두 번, 5분 칸 t), 출처 표시
//  · 경로 위 교통(v4.9): 고른 차량 경로를 WFS 로 받은 교통 색으로 칠함(같은 방향 구간만 — 맞은편 정체를 내 길로 보지 않음),
//    칠하는 동안 교통 타일은 옅게, 같은 5분 칸이면 다시 묻지 않음, 안내 중에는 남은 길만, 끝내면 지움, 걷기는 칠하지 않음,
//    센터가 오류 글(HTTP 200 XML)을 돌려주면 다시 묻기(네 번까지), 503 이면 다시 묻지 않고 파란 경로 그대로
//  · 지도 확대 15 부터는 가장 자세한 층을 900913 격자로(15 타일을 늘리지 않음), 확대 6 은 나라 전체(7 타일), 5 는 묻지 않음
//  · ‘교통’ 단추: 신호등 불 색·눌림, 끄기(층 숨김·설정 저장·더 묻지 않음)·켜기(색 풀이 알림), 다시 열어도 그대로
//  · 5분이 지나면 t 를 바꿔 새로 받기(같은 칸이면 그대로), 밤 지도는 조금 옅게
//  · 지하철 노선도에서는 숨기고 닫으면 다시, 경로 화면에도 단추, 안내 중에는 단추 없이 층은 그대로
//  · 타일을 받지 못하면 교통 알림 한 번(지도 타일 알림은 없음), 설정의 ‘실시간 교통’ 칸·출처, 320px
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
const TIME = '2026-12-02T08:10:00+09:00';
const B0 = Math.floor(Date.parse(TIME) / 300000);
const TILE_RE = /^https:\/\/its\.go\.kr:9443\/geoserver\/gwc\/service\/wmts\/rest\/ntic:N_LEVEL_(\d+)\/ntic:REALTIME\/EPSG:(3857|900913)\/EPSG:(?:3857|900913):(\d+)\/(\d+)\/(\d+)\?format=image\/png8&t=(\d+)$/;
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };

async function newPage(browser, { width = 390, height = 844, settings = {}, log } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'] });
  await context.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html';
    const fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }, body: fs.readFileSync(fp) });
  });
  log = await mock.install(context, { log });
  await context.addInitScript(st => {
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', ...st }, meta: { ko: 1 }, view: { c: [126.978, 37.5665], z: 14 } }));
  }, settings);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(TIME));
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi.S.gps === 'ok' && window.__navi.MV.loaded, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  return { context, page, log, errors };
}
const tiles = (log, from = 0) => log.traffic.slice(from).map(u => { const m = u.match(TILE_RE); return m ? { z1: +m[1], grid: m[2], z: +m[3], y: +m[4], x: +m[5], t: +m[6] } : { bad: u }; });
const layerState = page => page.evaluate(() => {
  const M = window.__navi.MV.map, ids = M.getStyle().layers.map(l => l.id);
  return { vis: M.getLayoutProperty('traffic', 'visibility'), visHi: M.getLayoutProperty('traffic-hi', 'visibility'), i: ids.indexOf('traffic'), iHi: ids.indexOf('traffic-hi'), altCase: ids.indexOf('alt-case'), rt: ids.indexOf('route-traffic'), route: ids.indexOf('route'), trWalk: ids.indexOf('tr-walk'), turn: ids.indexOf('turn-line'), label: ids.indexOf('road-label'),
    op: M.getPaintProperty('traffic', 'raster-opacity'), set: window.__navi.store.settings.traffic };
});
const btn = page => page.evaluate(() => {
  const b = document.querySelector('#btnTraffic');
  return b ? { shown: getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height > 0, pressed: b.getAttribute('aria-pressed'), text: b.textContent.trim(),
    lit: [...b.querySelectorAll('circle')].map(c => c.getAttribute('fill') || ''), rect: b.getBoundingClientRect().toJSON() } : null;
});
const toastText = page => page.evaluate(() => { const x = document.querySelector('#toast'); return x && x.classList.contains('show') ? x.textContent : ''; });
const waitTiles = async (page, log, from, n = 1) => { for (let i = 0; i < 60 && log.traffic.length < from + n; i++) await page.waitForTimeout(50); };

(async () => {
  const browser = await chromium.launch();
  const { context, page, log, errors } = await newPage(browser);
  // 1. 처음 연 화면: 켜짐
  await waitTiles(page, log, 0, 4);
  const s0 = await layerState(page), b0 = await btn(page), t0 = tiles(log);
  t('처음엔 켜짐: 두 층(보통·자세히) 보임·설정 traffic=true', () => { assert.strictEqual(s0.vis, 'visible'); assert.strictEqual(s0.visHi, 'visible'); assert.strictEqual(s0.set, true); });
  t('층 차례(v4.9): 교통 타일은 경로선 아래(경로가 묻히지 않게), 경로 교통 색은 경로선 바로 위', () => { assert(Math.max(s0.i, s0.iHi) < s0.altCase && s0.altCase < s0.route, JSON.stringify(s0)); assert(s0.rt === s0.route + 1 && s0.rt < Math.min(s0.trWalk, s0.turn, s0.label), JSON.stringify(s0)); });
  t('타일 주소: N_LEVEL_z·EPSG:3857:z/y/x(같은 z)·png8·5분 칸 t', () => {
    assert(t0.length >= 4, JSON.stringify(log.traffic.slice(0, 3)));
    assert(t0.every(x => !x.bad && x.grid === '3857' && x.z1 === x.z && x.z >= 7 && x.z <= 15 && x.t === B0), JSON.stringify(t0.slice(0, 4)));
    const z = t0[0].z, n = 2 ** z, x = Math.floor((126.978 + 180) / 360 * n), lat = 37.5665 * Math.PI / 180, y = Math.floor((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * n);
    assert(t0.some(q => Math.abs(q.x - x) <= 2 && Math.abs(q.y - y) <= 2), `가운데 타일 ${z}/${y}/${x} 없음: ${JSON.stringify(t0.slice(0, 6))}`);
  });
  t('‘교통’ 단추: 첫 화면에 보이고 눌림, 신호등 불(빨강·노랑·초록)', () => { assert(b0 && b0.shown, JSON.stringify(b0)); assert.strictEqual(b0.pressed, 'true'); assert.strictEqual(b0.text, '교통'); assert.deepStrictEqual(b0.lit, ['#DE0000', '#F2B600', '#2FA000']); });
  const attr = await page.evaluate(() => document.querySelector('.maplibregl-ctrl-attrib-inner').textContent);
  t('출처: 국가교통정보센터', () => assert(/실시간 교통 © 국가교통정보센터/.test(attr), attr));
  await page.screenshot({ path: path.join(OUT, 'traffic-1-home.png') });
  // 2. 확대 18 → 타일은 15 까지만, 확대 6 → 묻지 않음
  let n0 = log.traffic.length;
  await page.evaluate(() => window.__navi.MV.map.jumpTo({ center: [126.9862, 37.5652], zoom: 18 }));
  await waitTiles(page, log, n0, 1);
  await page.waitForTimeout(400);
  const t18 = tiles(log, n0);
  t('확대 18: 가장 자세한 층(N_LEVEL_15)을 900913 격자 18 로(15 타일을 늘리지 않음)', () => { assert(t18.length >= 1, '새 타일 없음'); assert(t18.every(q => !q.bad && q.grid === '900913' && q.z1 === 15 && q.z === 18 && q.t === B0), JSON.stringify(t18)); });
  n0 = log.traffic.length;
  await page.evaluate(() => window.__navi.MV.map.jumpTo({ center: [127.03, 37.60], zoom: 15.5 }));
  await waitTiles(page, log, n0, 1);
  await page.waitForTimeout(300);
  const t155 = tiles(log, n0);
  t('확대 15.5: 자세한 층(900913 격자 15~16)', () => assert(t155.length >= 1 && t155.every(q => q.grid === '900913' && q.z1 === 15 && q.z >= 15 && q.z <= 16), JSON.stringify(t155)));
  n0 = log.traffic.length;
  await page.evaluate(() => window.__navi.MV.map.jumpTo({ center: [127.06, 37.52], zoom: 14.4 }));
  await waitTiles(page, log, n0, 1);
  await page.waitForTimeout(300);
  const t144 = tiles(log, n0);
  t('확대 14.4: 보통 층(3857 격자, 15 까지)', () => assert(t144.length >= 1 && t144.every(q => q.grid === '3857' && q.z1 === q.z && q.z <= 15), JSON.stringify(t144)));
  n0 = log.traffic.length;
  await page.evaluate(() => window.__navi.MV.map.jumpTo({ center: [127.5, 36.5], zoom: 6 }));
  await waitTiles(page, log, n0, 1);
  await page.waitForTimeout(300);
  const t6 = tiles(log, n0);
  t('확대 6(나라 전체): 7 타일(큰길만)', () => assert(t6.length >= 1 && t6.every(q => q.grid === '3857' && q.z === 7), JSON.stringify(t6.slice(0, 3))));
  n0 = log.traffic.length;
  await page.evaluate(() => window.__navi.MV.map.jumpTo({ center: [128.5, 35.5], zoom: 5 }));
  await page.waitForTimeout(800);
  t('확대 5: 교통 타일을 묻지 않음', () => assert.strictEqual(log.traffic.length, n0, JSON.stringify(tiles(log, n0))));
  await page.evaluate(() => window.__navi.MV.map.jumpTo({ center: [126.978, 37.5665], zoom: 14 }));
  await page.waitForTimeout(600);
  // 3. 단추로 끄기 → 저장·더 묻지 않음 → 켜기
  await page.click('#btnTraffic');
  await page.waitForTimeout(200);
  const sOff = await layerState(page), bOff = await btn(page), tsOff = await toastText(page);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('gilnavi.v1')).settings.traffic);
  t('끄기: 층 숨김·설정 저장·단추 불 꺼짐·알림', () => { assert.strictEqual(sOff.vis, 'none'); assert.strictEqual(sOff.visHi, 'none'); assert.strictEqual(saved, false); assert.strictEqual(bOff.pressed, 'false'); assert.deepStrictEqual(bOff.lit, ['', '', '']); assert(/껐습니다/.test(tsOff), tsOff); });
  n0 = log.traffic.length;
  await page.evaluate(() => window.__navi.MV.map.jumpTo({ center: [126.995, 37.575], zoom: 15 }));
  await page.waitForTimeout(700);
  t('꺼져 있으면 옮겨도 교통 타일을 묻지 않음', () => assert.strictEqual(log.traffic.length, n0));
  await page.click('#btnTraffic');
  await waitTiles(page, log, n0, 1);
  const sOn = await layerState(page), tsOn = await toastText(page);
  t('다시 켜기: 층 보임·타일 받음·색 풀이 알림', () => { assert.strictEqual(sOn.vis, 'visible'); assert(log.traffic.length > n0); assert(/초록 원활 · 노랑 서행 · 빨강 정체/.test(tsOn), tsOn); });
  // 4. 5분이 지나면 새로 받기
  const same = await page.evaluate(() => window.__navi.Traffic.tick());
  t('같은 5분 칸이면 그대로', () => assert.strictEqual(same, false));
  await page.clock.setFixedTime(new Date(Date.parse(TIME) + 5 * 60000));
  n0 = log.traffic.length;
  const re = await page.evaluate(() => window.__navi.Traffic.tick());
  await waitTiles(page, log, n0, 2);
  const tRe = tiles(log, n0);
  const srcT = await page.evaluate(() => ['traffic', 'traffic-hi'].map(id => window.__navi.MV.map.getSource(id).tiles[0].split('&t=')[1]));
  t('5분 뒤: t 를 바꿔(두 층 모두) 지금 보이는 타일을 새로 받음', () => { assert.strictEqual(re, true); assert(tRe.length >= 2 && tRe.every(q => q.t === B0 + 1), JSON.stringify(tRe.slice(0, 4))); assert.deepStrictEqual(srcT, [String(B0 + 1), String(B0 + 1)]); });
  // 5. 밤 지도
  await page.evaluate(() => { window.__navi.store.settings.theme = 'night'; window.__navi.applyTheme(); });
  await page.waitForTimeout(300);
  const night = await layerState(page);
  await page.evaluate(() => { window.__navi.store.settings.theme = 'day'; window.__navi.applyTheme(); });
  await page.waitForTimeout(200);
  const day = await layerState(page);
  t('밤 지도는 조금 옅게(0.82), 낮은 0.92', () => { assert.strictEqual(night.op, 0.82); assert.strictEqual(day.op, 0.92); });
  // 6. 지하철 노선도: 숨김 → 닫으면 다시
  await page.click('#btnSubway');
  await page.waitForFunction(() => window.__navi.S.screen === 'subway');
  await page.waitForTimeout(300);
  const sSub = await layerState(page), bSub = await btn(page);
  await page.click('#subBack');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  await page.waitForTimeout(300);
  const sBack = await layerState(page);
  t('지하철 노선도에서는 숨기고 단추도 없음, 닫으면 다시 보임', () => { assert.strictEqual(sSub.vis, 'none'); assert.strictEqual(sSub.visHi, 'none'); assert(!bSub.shown); assert.strictEqual(sBack.vis, 'visible'); });
  // 7. 경로 화면 → 모의 주행(안내 중)
  await page.evaluate(() => window.__navi.startTrip({ name: '대학로 테스트 목적지', lat: 37.571, lon: 126.9995 }));
  await page.waitForFunction(() => window.__navi.S.trip && window.__navi.S.trip.routes.length > 0, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  await page.waitForFunction(() => window.__navi.RT.pieces.length > 0 && !window.__navi.RT.busy, null, { timeout: 15000 });
  const bPrev = await btn(page), sPrev = await layerState(page);
  t('경로 화면: ‘교통’ 단추·층 보임, 교통 타일은 옅게(0.46)', () => { assert(bPrev.shown, JSON.stringify(bPrev)); assert.strictEqual(sPrev.vis, 'visible'); assert.strictEqual(sPrev.op, 0.46); });
  const rt = await page.evaluate(async () => {
    const N = window.__navi, R = N.RT, r = N.S.trip.routes[N.S.trip.sel], tot = r.cum[r.cum.length - 1];
    const len = l => R.pieces.filter(p => p.lvl === l).reduce((a, p) => a + p.d1 - p.d0, 0);
    const fc = await N.MV.map.getSource('rtraffic').getData();
    return { mode: R.mode, same: R.route === r, tot, cover: R.pieces.reduce((a, p) => a + p.d1 - p.d0, 0) / Math.min(tot, 60000), g: len(1), y: len(2), red: len(3), feats: (fc.features || []).length, lvls: [...new Set((fc.features || []).map(f => f.properties.lvl))].sort() };
  });
  const w0 = log.wfs.map(u => new URL(u));
  t('경로 교통: 고른 경로를 따라 WFS(5가지 도로·EPSG:3857·DWITHIN m·필요한 칸만)', () => {
    assert(w0.length >= 1, '요청 없음');
    const q = w0[0].searchParams;
    assert.strictEqual(q.get('typeName'), 'ntic:vi_mg_101_lv08,ntic:vi_mg_102_lv08,ntic:vi_mg_103_lv08,ntic:vi_mg_105_lv08,ntic:vi_mg_etc_lv08');
    assert.strictEqual(q.get('srsName'), 'EPSG:3857'); assert.strictEqual(q.get('propertyName'), 'geom,link_id,inner_stroke');
    assert(/^DWITHIN\(geom,LINESTRING\([\d. ,]+\),\d+,meters\)(;DWITHIN\(geom,LINESTRING\([\d. ,]+\),\d+,meters\)){4}$/.test(q.get('CQL_FILTER')), q.get('CQL_FILTER').slice(0, 120));
    assert(w0.every(u => u.toString().length < 7000), '주소가 너무 김');
  });
  t('경로 교통: 경로를 교통 색으로 칠함(대부분), 원활·서행·정체가 섞임 — 맞은편 차로(늘 정체)를 내 길로 보지 않음', () => {
    assert.strictEqual(rt.mode, 'preview'); assert(rt.same);
    assert(rt.cover > 0.85, JSON.stringify(rt));
    assert(rt.g > 0 && rt.y > 0, JSON.stringify(rt));
    assert(rt.red / (rt.g + rt.y + rt.red) < 0.6, JSON.stringify(rt));
    assert(rt.feats >= 2 && rt.lvls.length >= 2, JSON.stringify(rt));
  });
  await page.screenshot({ path: path.join(OUT, 'traffic-2-preview.png') });
  // 같은 경로를 다시 그려도(목록이 다시 그려질 때) 같은 5분 칸이면 또 받지 않음
  const nw0 = log.wfs.length;
  await page.evaluate(() => window.__navi.MV.onRouteClick(window.__navi.S.trip.sel));
  await page.waitForTimeout(400);
  t('같은 경로·같은 5분 칸: WFS 를 다시 묻지 않음', () => assert.strictEqual(log.wfs.length, nw0));
  // 끄면 경로 색도 지우고, 켜면 다시
  await page.click('#btnTraffic');
  await page.waitForTimeout(300);
  const offRt = await page.evaluate(async () => ({ n: (await window.__navi.MV.map.getSource('rtraffic').getData()).features.length, route: !!window.__navi.RT.route }));
  await page.click('#btnTraffic');
  await page.waitForFunction(async () => window.__navi.RT.pieces.length > 0 && (await window.__navi.MV.map.getSource('rtraffic').getData()).features.length > 0, null, { timeout: 10000 });
  t('교통을 끄면 경로 색도 지움, 켜면 다시 칠함', () => assert.deepStrictEqual(offRt, { n: 0, route: false }));
  const nw1 = log.wfs.length;
  await page.clock.setFixedTime(new Date(Date.parse(TIME) + 10 * 60000));
  await page.evaluate(() => window.__navi.Traffic.tick());
  await page.waitForFunction(n => window.__navi.RT.pieces.length > 0 && !window.__navi.RT.busy, nw1, { timeout: 10000 });
  t('5분 칸이 바뀌면 경로 교통도 새로 받음', () => assert(log.wfs.length > nw1, `${nw1} → ${log.wfs.length}`));
  await page.evaluate(() => { window.__simFactor = 6; });
  const nGuide0 = log.traffic.length;
  await page.click('text=모의 주행');
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.screen === 'guide', null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => window.__navi.RT.mode === 'guide' && window.__navi.RT.pieces.length > 0 && window.__navi.RT.drawnD > 0, null, { timeout: 15000 });
  const g1 = await page.evaluate(async () => { const R = window.__navi.RT, n = window.__navi.S.nav; return { same: R.route === n.route, d: n.lastSt.d, drawn: R.drawnD, first: (await window.__navi.MV.map.getSource('rtraffic').getData()).features.length, to: R.to }; });
  t('안내 중: 남은 길을 교통 색으로, 지나온 곳은 지움', () => { assert(g1.same); assert(g1.first > 0); assert(g1.drawn > 0 && Math.abs(g1.drawn - g1.d) < 400, JSON.stringify(g1)); });
  const bGuide = await btn(page), sGuide = await layerState(page), zGuide = await page.evaluate(() => window.__navi.MV.map.getZoom());
  const tGuide = tiles(log, nGuide0);
  t('안내 중: 단추는 없고 층은 그대로, 가까이 보므로 자세한 타일(900913)', () => { assert(!bGuide.shown); assert.strictEqual(sGuide.visHi, 'visible'); assert(zGuide >= 15, String(zGuide)); assert(tGuide.some(q => q.grid === '900913' && q.z >= 15), JSON.stringify(tGuide.slice(-4))); });
  await page.screenshot({ path: path.join(OUT, 'traffic-3-guide.png') });
  await page.click('#gEnd');
  await page.waitForTimeout(300);
  if (await page.$('#dialog:not([hidden]) .btn--danger')) await page.click('#dialog .btn--danger');      // ‘안내 종료’ 확인
  await page.waitForFunction(() => !window.__navi.S.nav, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const endRt = await page.evaluate(async () => ({ route: !!window.__navi.RT.route, n: (await window.__navi.MV.map.getSource('rtraffic').getData()).features.length, op: window.__navi.MV.map.getPaintProperty('traffic', 'raster-opacity') }));
  t('안내를 마치면 경로 색을 지우고 교통 타일은 원래대로', () => assert.deepStrictEqual(endRt, { route: false, n: 0, op: 0.92 }));
  // 8. 설정: ‘실시간 교통’ 칸·출처
  await page.evaluate(() => window.__navi.openSettings());
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => {
    const g = [...document.querySelectorAll('.group')].find(x => x.querySelector('h2') && x.querySelector('h2').textContent === '실시간 교통');
    return { has: !!g, text: g ? g.textContent : '', credit: document.querySelector('.credits').textContent };
  });
  t('설정: 실시간 교통 칸(색 풀이·5분)·출처(국가교통정보센터)', () => { assert(st.has); assert(/초록 원활 · 노랑 서행 · 빨강 정체/.test(st.text) && /5분/.test(st.text), st.text); assert(/국가교통정보센터\(ITS\)/.test(st.credit) && !/실시간 교통 정보와 이동식 단속 정보는 없습니다/.test(st.credit), st.credit); });
  await page.click('[aria-label="도로에 교통 색깔"]');
  await page.waitForTimeout(200);
  const sSet = await layerState(page);
  t('설정 스위치로 끄기', () => { assert.strictEqual(sSet.vis, 'none'); assert.strictEqual(sSet.visHi, 'none'); assert.strictEqual(sSet.set, false); });
  t('오류 없음', () => assert.deepStrictEqual(errors, []));
  await context.close();

  // 9. 꺼 둔 채 다시 열기(설정 그대로) · 타일을 받지 못할 때
  const b = await newPage(browser, { settings: { traffic: false } });
  await b.page.waitForTimeout(500);
  const sKept = await layerState(b.page);
  t('꺼 둔 설정으로 열면 층 숨김·타일 묻지 않음', () => { assert.strictEqual(sKept.vis, 'none'); assert.strictEqual(b.log.traffic.length, 0); });
  b.log.trafficMode.fail = true;
  await b.page.click('#btnTraffic');
  for (let i = 0; i < 40; i++) { const x = await toastText(b.page); if (/받지 못했습니다/.test(x)) break; await b.page.waitForTimeout(100); }
  const tFail = await toastText(b.page);
  const allToasts = await b.page.evaluate(() => document.querySelector('#toast').textContent);
  t('받지 못하면 교통 알림(지도 타일 알림은 없음)', () => { assert(/실시간 교통 정보를 받지 못했습니다/.test(tFail), tFail); assert(!/지도 타일을 불러오지 못했습니다/.test(allToasts), allToasts); });
  t('받지 못해도 오류 없음', () => assert.deepStrictEqual(b.errors, []));
  await b.context.close();

  // 9b. 걷기 경로는 칠하지 않음 · WFS 를 받지 못하면 경로는 파란 그대로
  const wk = await newPage(browser);
  await wk.page.evaluate(() => window.__navi.startTrip({ name: '걷기 테스트 목적지', lat: 37.5700, lon: 126.9830 }, { mode: 'walk' }));
  await wk.page.waitForFunction(() => window.__navi.S.trip && window.__navi.S.trip.routes.length > 0, null, { timeout: 15000 });
  await wk.page.waitForTimeout(800);
  const wkRt = await wk.page.evaluate(async () => ({ route: !!window.__navi.RT.route, n: (await window.__navi.MV.map.getSource('rtraffic').getData()).features.length }));
  t('걷기 경로: 교통 색을 칠하지 않고 WFS 도 묻지 않음', () => { assert.deepStrictEqual(wkRt, { route: false, n: 0 }); assert.strictEqual(wk.log.wfs.length, 0); });
  // 차량 경로를 새로 찾고(목적지 이름으로 구별) 경로 교통을 다 받을 때까지 기다려 결과를 본다
  const carTrip = async (name, lat, lon) => {
    const n0 = wk.log.wfs.length;
    await wk.page.evaluate(([name, lat, lon]) => { window.__navi.RT.stat = null; window.__navi.startTrip({ name, lat, lon }, { mode: 'car' }); }, [name, lat, lon]);
    await wk.page.waitForFunction(nm => { const t = window.__navi.S.trip; return t && t.dest && t.dest.name === nm && t.routes.length > 0; }, name, { timeout: 15000 });
    await wk.page.waitForFunction(() => { const N = window.__navi, t = N.S.trip; return N.RT.route === t.routes[t.sel] && !N.RT.busy && N.RT.stat; }, null, { timeout: 20000 });
    const o = await wk.page.evaluate(async () => {
      const N = window.__navi, R = N.RT, r = N.S.trip.routes[N.S.trip.sel], tot = r.cum[r.cum.length - 1];
      return { stat: R.stat, pieces: R.pieces.length, cover: R.pieces.reduce((a, p) => a + p.d1 - p.d0, 0) / Math.min(tot, 60000), cached: !!r._rt,
        n: (await N.MV.map.getSource('rtraffic').getData()).features.length, routes: (await N.MV.map.getSource('routes').getData()).features.length };
    });
    o.req = wk.log.wfs.slice(n0);
    return o;
  };
  // 실제 센터처럼 같은 물음의 첫 번은 오류 글(HTTP 200 XML): 쉬었다 다시 물어 다 칠함
  wk.log.trafficMode.wfs = 'flaky';
  const fk = await carTrip('차량 테스트 목적지', 37.571, 126.9995);
  t(`센터가 오류 글을 돌려줘도 다시 물어 칠함(토막마다 두 번, 빠진 토막 없음) — 토막 ${fk.stat.chunks}·${fk.req.length}번`, () => {
    assert.strictEqual(fk.stat.fails, 0, JSON.stringify(fk.stat)); assert.strictEqual(fk.stat.tries, fk.stat.chunks * 2, JSON.stringify(fk.stat));
    assert.strictEqual(fk.req.length, fk.stat.chunks * 2); assert.strictEqual(new Set(fk.req).size, fk.stat.chunks);
    assert(fk.cover > 0.85 && fk.n > 0 && fk.cached, JSON.stringify({ cover: fk.cover, n: fk.n, cached: fk.cached }));
  });
  // 늘 오류 글이면 토막마다 네 번까지만, 경로는 파란 그대로·다음에 다시 받게(저장 안 함)
  wk.log.trafficMode.wfs = 'xml';
  const xm = await carTrip('차량 테스트 목적지 둘', 37.5759, 126.9768);
  t(`늘 오류 글이면 네 번까지만 묻고 경로는 그대로(교통 색 없음) — 토막 ${xm.stat.chunks}·${xm.req.length}번`, () => {
    assert.deepStrictEqual({ p: xm.pieces, n: xm.n, cached: xm.cached, fails: xm.stat.fails }, { p: 0, n: 0, cached: false, fails: xm.stat.chunks });
    assert(xm.req.length >= Math.min(xm.stat.chunks, 3) * 4 && xm.req.length <= Math.min(xm.stat.chunks * 4, 18), `${xm.req.length}번 (토막 ${xm.stat.chunks})`);
    assert(xm.routes >= 1);
  });
  // 서버 오류(503)는 다시 묻지 않고 두 번이면 그만
  wk.log.trafficMode.wfs = 'fail';
  const fl = await carTrip('차량 테스트 목적지 셋', 37.5512, 126.9882);
  t(`WFS 를 받지 못하면(503) 다시 묻지 않고 경로는 그대로(교통 색 없음), 오류 없음 — 토막 ${fl.stat.chunks}·${fl.req.length}번`, () => {
    assert.deepStrictEqual({ p: fl.pieces, n: fl.n, cached: fl.cached }, { p: 0, n: 0, cached: false }); assert(fl.routes >= 1);
    assert(fl.req.length >= 1 && fl.req.length <= Math.min(fl.stat.chunks, 4), `${fl.req.length}번 (토막 ${fl.stat.chunks})`); assert.strictEqual(fl.stat.tries, fl.req.length);
    assert.deepStrictEqual(wk.errors, []);
  });
  // 긴 경로(15km, 토막 10개)에서 그만두기: 늘 오류 글이면 끝내 못 받은 토막이 셋이면, 503 이면 두 번 나면 나머지는 묻지 않음
  const longRun = async mode => {
    wk.log.trafficMode.wfs = mode;
    const n0 = wk.log.wfs.length;
    const o = await wk.page.evaluate(async () => {
      const R = window.__navi.RT, lat = 37.55, step = 100 / (111195 * Math.cos(lat * Math.PI / 180)), coords = [], cum = [];
      for (let i = 0; i <= 150; i++) { coords.push([126.95 + i * step, lat]); cum.push(i * 100); }
      R.stat = null;
      await R.show({ coords, cum }, 0, 'preview');
      return { stat: R.stat, pieces: R.pieces.length };
    });
    return { ...o, req: wk.log.wfs.length - n0 };
  };
  const lx = await longRun('xml'), lf = await longRun('fail');
  t(`긴 경로에서 받지 못하면 일찍 그만둠 — 오류 글 ${lx.req}번, 503 ${lf.req}번 (토막 ${lx.stat.chunks})`, () => {
    assert.strictEqual(lx.stat.chunks, 10); assert.deepStrictEqual([lx.stat.fails, lx.pieces, lf.stat.fails, lf.pieces], [10, 0, 10, 0]);
    assert(lx.req >= 12 && lx.req <= 20 && lx.stat.tries === lx.req, JSON.stringify(lx));      // 그만두지 않으면 40번
    assert(lf.req >= 2 && lf.req <= 5 && lf.stat.tries === lf.req, JSON.stringify(lf));        // 그만두지 않으면 10번
    assert.deepStrictEqual(wk.errors, []);
  });
  await wk.context.close();

  // 10. 320px: 단추가 오른쪽 기둥에 들어감
  const c = await newPage(browser, { width: 320, height: 640 });
  const bn = await btn(c.page);
  const over = await c.page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  t('320px: 단추가 화면 안·가로 넘침 없음', () => { assert(bn.shown && bn.rect.right <= 320 && bn.rect.left >= 0, JSON.stringify(bn.rect)); assert(!over); });
  await c.page.screenshot({ path: path.join(OUT, 'traffic-4-320.png') });
  await c.context.close();

  await browser.close();
  console.log(fails ? `e2e-traffic: ${fails}개 실패` : 'e2e-traffic: 모두 통과');
  process.exit(fails ? 1 : 0);
})();
