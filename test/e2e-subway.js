// 지하철 노선도 시험(가짜 네트워크, v4.0·v4.1): node test/e2e-subway.js
//  · 첫 화면 ‘지하철’ 단추 → 노선·역 층 켜기, 위쪽 칸, 가까운 역 목록(내 위치 기준: 시청역이 가장 가깝다), 지도의 고리·이름·거리·점선
//  · 역 누르기(목록·지도) → 장소 카드(노선 배지, 걸어서 몇 분, 여기로 길 안내·걸어서), 뒤로 → 노선도
//  · v4.1: 지도를 옮겨도 기준·목록은 그대로. 빈 곳을 누르면 그곳에 핀(지도는 그대로), 그곳에서 가까운 역(부산 서면)·점선,
//    역 카드도 핀에서 잰 거리, ‘내 위치로’·오른쪽 ‘내 위치’ 단추로 핀 빼기, 핀에서 걸어서 → 출발지가 누른 곳인 도보 경로
//  · 위치를 모르면 지도 가운데에 핀 → 위치가 잡히면 내 위치 기준으로
//  · 걸어서 가기 → 도보 경로(노선도 끔), 노선도 닫기, 밤 지도, 320px 화면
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
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };

async function newPage(browser, { width = 390, theme = 'day', geo = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    ...(geo ? { geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'] } : {}) });
  await context.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html';
    const fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }, body: fs.readFileSync(fp) });
  });
  const log = await mock.install(context, {});
  await context.addInitScript(th => {
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: th }, meta: { ko: 1 } }));
  }, theme);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(g => !document.getElementById('boot') && (!g || window.__navi.S.gps === 'ok'), geo, { timeout: 15000 });
  await page.waitForTimeout(500);
  return { context, page, log, errors };
}
const vis = (page, id) => page.evaluate(id => window.__navi.MV.map.getLayoutProperty(id, 'visibility'), id);
const items = page => page.$$eval('.subitem', xs => xs.map(x => ({ name: x.querySelector('.item__name').textContent, lines: [...x.querySelectorAll('.lbadge')].map(b => b.textContent), d: x.querySelector('.subitem__d b').textContent, walk: x.querySelector('.subitem__d small').textContent })));
const meters = s => (/km$/.test(s) ? parseFloat(s) * 1000 : parseFloat(s));
const basisOf = page => page.evaluate(() => document.querySelector('#subBasis').textContent);
const pins = page => page.evaluate(() => document.querySelectorAll('.pin--tap').length);
// 지도 위 경위도 → 화면 좌표
const screenOf = (page, ll) => page.evaluate(ll => { const M = window.__navi.MV.map, p = M.project(ll), r = M.getCanvas().getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y, c: M.getCenter().toArray() }; }, ll);
const gap = (a, b) => Math.hypot((a[0] - b[0]) * 88000, (a[1] - b[1]) * 111000);      // 대략 m(위도 37도 언저리)

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const { page, errors } = await newPage(browser);

  // 1. 첫 화면 ‘지하철’ 단추 → 노선도
  const btn = await page.textContent('#btnSubway');
  t('첫 화면에 ‘지하철’ 단추', () => assert.strictEqual(btn, '지하철'));
  const v0 = await vis(page, 'sub-line');
  t('처음엔 노선도 층 숨김', () => assert.strictEqual(v0, 'none'));
  await page.click('#btnSubway');
  await page.waitForFunction(() => window.__navi.S.screen === 'subway');
  await page.waitForSelector('.subitem');
  await page.waitForTimeout(900);
  const v1 = await Promise.all(['sub-case', 'sub-line', 'sub-st', 'sub-name', 'subnear-ring', 'subnear-name', 'subnear-label', 'subnear-line'].map(id => vis(page, id)));
  t('노선·역·가까운 역 층을 켬', () => assert(v1.every(v => v === 'visible'), v1.join(',')));
  const geo = await page.evaluate(() => { const d = window.__navi.MV.map.getSource('subway').serialize().data.features; return { lines: d.filter(f => f.properties.k === 'line').length, st: d.filter(f => f.properties.k === 'st').length, shared: d.filter(f => f.properties.k === 'line' && f.properties.o !== 0).length }; });
  t('지도 자료: 노선 구간·역 950곳·같은 구간을 지나는 노선은 나란히', () => { assert(geo.lines > 1000, geo.lines); assert.strictEqual(geo.st, 950); assert(geo.shared > 20, geo.shared); });
  const bar = await page.evaluate(() => document.querySelector('#subbar').innerText.replace(/\n+/g, ' / '));
  t('위쪽 칸: 지하철 노선도 · 지도를 누르면 그곳에서 가까운 역', () => assert.strictEqual(bar, '지하철 노선도 / 지도를 누르면 그곳에서 가까운 역을 찾습니다'));
  const top = await page.evaluate(() => getComputedStyle(document.querySelector('#top')).display);
  t('검색 칸은 숨김', () => assert.strictEqual(top, 'none'));
  const L1 = await items(page);
  t('가까운 역: 시청역(1·2호선)이 가장 가깝다', () => { assert.strictEqual(L1[0].name, '시청역'); assert.deepStrictEqual(L1[0].lines, ['1', '2']); assert(meters(L1[0].d) < 400, L1[0].d); });
  t('3km 안 6곳, 가까운 차례, 걸어서 몇 분', () => { assert.strictEqual(L1.length, 6); assert(L1.every((x, i) => !i || meters(x.d) >= meters(L1[i - 1].d))); assert(L1.every(x => /^걸어서 \d+분$/.test(x.walk))); });
  const vis6 = await page.evaluate(() => { const M = window.__navi.MV.map, sh = document.querySelector('#sheet').getBoundingClientRect().top, top = document.querySelector('#subbar').getBoundingClientRect().bottom;
    return window.__navi.SUBV.list.slice(0, 3).map(x => { const s = M.getSource('subway').serialize().data.features.find(f => f.properties.k === 'st' && f.properties.i === x.i); const p = M.project(s.geometry.coordinates); const r = M.getCanvas().getBoundingClientRect(); return r.top + p.y > top + 30 && r.top + p.y < sh - 30 && p.x > 20 && p.x < r.width - 20; }); });
  t('지도: 내 위치와 가까운 역 셋이 위쪽 칸·아래 목록에 가리지 않게(위 ‘거리 · 분’, 아래 역 이름 자리까지)', () => assert.deepStrictEqual(vis6, [true, true, true]));
  const basis = await page.textContent('#subBasis');
  t('기준: 내 위치에서', () => assert.strictEqual(basis, '내 위치에서'));
  const near = await page.evaluate(() => window.__navi.MV.map.getSource('subnear').serialize().data.features.map(f => f.geometry.type + (f.properties.label ? ':' + f.properties.label : '')));
  t('지도: 가까운 역 고리·거리(‘120m · 2분’), 가장 가까운 역까지 점선', () => { assert.strictEqual(near.filter(x => x.startsWith('Point')).length, 6); assert(/^Point:\d+m · \d+분$/.test(near[0]), near[0]); assert(near.includes('LineString')); });
  const nameShown = await page.evaluate(() => window.__navi.MV.map.queryRenderedFeatures({ layers: ['sub-name', 'subnear-name'] }).map(f => f.properties.name).includes('시청'));
  t('지도에 역 이름', () => assert(nameShown));
  const pin0 = await pins(page);
  t('내 위치 기준일 때는 핀 없음', () => assert.strictEqual(pin0, 0));
  await page.screenshot({ path: path.join(OUT, 'subway-1-near.png') });
  // 멀리 보면(확대 12.5) 환승역이 아닌 역 이름은 감추지만, 가까운 역(광화문 — 5호선만)은 고리 밑에 이름
  const cam = await page.evaluate(() => { const M = window.__navi.MV.map; return { center: M.getCenter().toArray(), zoom: M.getZoom() }; });
  await page.evaluate(ll => window.__navi.MV.map.jumpTo({ center: ll, zoom: 12.5, offset: [0, -120] }), F.P.A);
  await page.waitForTimeout(700);
  const lowNames = await page.evaluate(() => { const M = window.__navi.MV.map, q = id => M.queryRenderedFeatures({ layers: [id] }).map(f => f.properties.name); return { near: q('subnear-name'), all: M.queryRenderedFeatures({ layers: ['sub-name'] }).filter(f => f.properties.n > 1).map(f => f.properties.name) }; });
  t('멀리 볼 때도 가까운 역 이름(광화문)', () => { assert(lowNames.near.includes('광화문'), lowNames.near.join(',')); });
  await page.evaluate(c => window.__navi.MV.map.jumpTo(c), cam);
  await page.waitForTimeout(400);

  // 2. 목록에서 역 누르기 → 장소 카드
  await page.click('.subitem >> nth=0');
  await page.waitForFunction(() => window.__navi.S.screen === 'place');
  const card = await page.evaluate(() => ({ name: document.querySelector('.place__name').textContent, lines: document.querySelector('.place__lines').innerText.replace(/\n+/g, ' '), meta: document.querySelector('.place__meta').textContent, btns: [...document.querySelectorAll('.place__acts .btn')].map(b => b.textContent) }));
  t('장소 카드: 시청역·노선·걸어서 몇 분', () => { assert.strictEqual(card.name, '시청역'); assert(card.lines.endsWith('1호선 · 2호선'), card.lines); assert(/^지하철역 · 여기서 \d+m · 걸어서 약 \d+분$/.test(card.meta), card.meta); });
  t('장소 카드: 여기로 길 안내·걸어서·저장', () => assert.deepStrictEqual(card.btns, ['여기로 길 안내', '걸어서', '저장']));
  const v2 = await vis(page, 'sub-line');
  t('장소 카드에서도 노선도를 켜 둠', () => assert.strictEqual(v2, 'visible'));
  await page.screenshot({ path: path.join(OUT, 'subway-2-card.png') });
  await page.click('#qClear');
  await page.waitForFunction(() => window.__navi.S.screen === 'subway');
  const back1 = await page.evaluate(() => [document.querySelectorAll('.subitem').length, window.__navi.MV.map.getLayoutProperty('sub-line', 'visibility')]);
  t('뒤로 → 노선도(목록·층 그대로)', () => assert.deepStrictEqual(back1, [6, 'visible']));

  // 3. 지도에서 역 누르기
  // 을지로입구역을 위쪽 칸과 아래 목록 사이에 놓고 그 동그라미를 누른다
  await page.evaluate(() => { const M = window.__navi.MV.map, s = window.__navi.SUBV.list[1]; const st = M.getSource('subway').serialize().data.features.find(f => f.properties.k === 'st' && f.properties.i === s.i);
    M.jumpTo({ center: st.geometry.coordinates, zoom: 16, offset: [0, -200] }); });
  await page.waitForTimeout(400);
  const pt = await page.evaluate(() => { const M = window.__navi.MV.map, s = window.__navi.SUBV.list[1]; const st = M.getSource('subway').serialize().data.features.find(f => f.properties.k === 'st' && f.properties.i === s.i); const p = M.project(st.geometry.coordinates); const r = M.getCanvas().getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y, name: st.properties.name }; });
  await page.mouse.click(pt.x, pt.y);
  await page.waitForFunction(() => window.__navi.S.screen === 'place', null, { timeout: 4000 });
  const n2 = await page.textContent('.place__name');
  t('지도에서 역 누르기 → 그 역 카드', () => assert.strictEqual(n2, pt.name + '역'));
  await page.click('#qClear');
  await page.waitForFunction(() => window.__navi.S.screen === 'subway');

  // 4. 지도를 옮겨도 기준·목록은 그대로(v4.1 — 예전에는 지도 가운데로 바뀌었다)
  const TAP = [129.0610, 35.1560];        // 부산 서면역 남동쪽 약 280m(다른 역은 500m 넘게 떨어진 빈 곳)
  const key4 = await page.evaluate(() => window.__navi.SUBV.key);
  await page.evaluate(ll => { window.__navi.S.mapMoved = true; window.__navi.MV.map.jumpTo({ center: ll, zoom: 15, offset: [0, -180] }); }, TAP);
  await page.waitForTimeout(600);
  const L2 = await items(page);
  const st4 = await page.evaluate(() => [document.querySelector('#subBasis').textContent, window.__navi.SUBV.key, document.querySelectorAll('.pin--tap').length, !!document.querySelector('#subToMe')]);
  t('지도를 부산으로 옮겨도 그대로: 내 위치에서·시청역·핀 없음', () => { assert.strictEqual(L2[0].name, '시청역'); assert.deepStrictEqual(st4, ['내 위치에서', key4, 0, false]); });

  // 5. 지도의 빈 곳을 누르면 그곳에 핀, 그곳에서 가까운 역
  const tp = await screenOf(page, TAP);
  await page.mouse.click(tp.x, tp.y);
  await page.waitForFunction(() => document.querySelector('#subBasis').textContent === '누른 곳에서', null, { timeout: 4000 });
  const L3 = await items(page);
  t('누른 곳 기준: 서면역(부산 1·2호선)이 가장 가깝다(약 280m)', () => { assert.strictEqual(L3[0].name, '서면역'); assert.deepStrictEqual(L3[0].lines, ['1', '2']); assert(meters(L3[0].d) > 200 && meters(L3[0].d) < 350, L3[0].d); });
  const pin5 = await page.evaluate(() => { const r = document.querySelector('.pin--tap').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom, n: document.querySelectorAll('.pin--tap').length, c: window.__navi.MV.map.getCenter().toArray(), head: !!document.querySelector('#subBasis .subpin') }; });
  t('누른 자리에 핀(핀 끝), 목록 머리에도 작은 핀', () => { assert.strictEqual(pin5.n, 1); assert(Math.abs(pin5.x - tp.x) < 3 && Math.abs(pin5.y - tp.y) < 4, JSON.stringify([pin5, tp])); assert(pin5.head); });
  t('누를 때 지도는 움직이지 않음', () => assert(Math.abs(pin5.c[0] - tp.c[0]) < 1e-7 && Math.abs(pin5.c[1] - tp.c[1]) < 1e-7, JSON.stringify([pin5.c, tp.c])));
  const near5 = await page.evaluate(() => window.__navi.MV.map.getSource('subnear').serialize().data.features);
  t('지도: 핀에서 가장 가까운 역(서면)까지 점선, 가까운 역 고리·이름', () => {
    const ln = near5.find(f => f.geometry.type === 'LineString');
    assert(ln, 'no line');
    assert(gap(ln.geometry.coordinates[0], TAP) < 1, JSON.stringify(ln.geometry.coordinates[0]));
    assert.strictEqual(near5.filter(f => f.geometry.type === 'Point')[0].properties.name, '서면');
  });
  const toMe5 = await page.textContent('#subToMe');
  t('핀 기준일 때 ‘내 위치로’ 단추', () => assert.strictEqual(toMe5, '내 위치로'));
  await page.screenshot({ path: path.join(OUT, 'subway-3-pin.png') });
  // 지도를 옮겨도 핀·목록은 그대로
  const key5 = await page.evaluate(() => window.__navi.SUBV.key);
  await page.evaluate(() => { window.__navi.MV.map.panBy([0, 120], { duration: 0 }); });
  await page.waitForTimeout(400);
  const key5b = await page.evaluate(() => [window.__navi.SUBV.key, document.querySelectorAll('.pin--tap').length]);
  t('핀을 꽂은 뒤 지도를 옮겨도 그대로', () => assert.deepStrictEqual(key5b, [key5, 1]));

  // 6. 핀 기준에서 역 카드: 누른 곳에서 잰 거리, 뒤로 → 핀 그대로
  await page.click('.subitem >> nth=0');
  await page.waitForFunction(() => window.__navi.S.screen === 'place');
  const meta6 = await page.textContent('.place__meta');
  t('역 카드: ‘지하철역 · 누른 곳에서 280m · 걸어서 약 5분’', () => assert(/^지하철역 · 누른 곳에서 \d+m · 걸어서 약 \d+분$/.test(meta6), meta6));
  const pin6 = await pins(page);
  t('역 카드에서도 핀은 그대로', () => assert.strictEqual(pin6, 1));
  await page.click('#qClear');
  await page.waitForFunction(() => window.__navi.S.screen === 'subway');
  const b6 = await basisOf(page);
  t('뒤로 → 노선도, 기준은 누른 곳 그대로', () => assert.strictEqual(b6, '누른 곳에서'));

  // 7. ‘내 위치로’ → 핀을 빼고 내 위치 기준, 지도도 내 위치와 가까운 역으로
  await page.click('#subToMe');
  await page.waitForFunction(() => document.querySelector('#subBasis').textContent === '내 위치에서', null, { timeout: 5000 });
  await page.waitForTimeout(900);
  const L7 = await items(page);
  const st7 = await page.evaluate(() => [document.querySelectorAll('.pin--tap').length, window.__navi.MV.map.getCenter().toArray(), !!document.querySelector('#subToMe')]);
  t('‘내 위치로’: 핀 빼기, 시청역, 지도는 내 위치 곁', () => { assert.strictEqual(L7[0].name, '시청역'); assert.strictEqual(st7[0], 0); assert(!st7[2]); assert(gap(st7[1], F.P.A) < 1500, gap(st7[1], F.P.A)); });

  // 8. 서울에서 핀(종각 쪽 빈 곳) → 오른쪽 ‘내 위치’ 단추로도 핀 빼기
  const TAP2 = [F.P.A[0] + 0.002, F.P.A[1] + 0.002];      // 종각역 330m·을지로입구역 360m
  let tp2 = await screenOf(page, TAP2);
  await page.mouse.click(tp2.x, tp2.y);
  await page.waitForFunction(() => document.querySelector('#subBasis').textContent === '누른 곳에서', null, { timeout: 4000 });
  const L8 = await items(page);
  t('서울에서 누른 곳: 종각역이 가장 가깝다', () => assert.strictEqual(L8[0].name, '종각역'));
  await page.click('#btnLocate');
  await page.waitForFunction(() => document.querySelector('#subBasis').textContent === '내 위치에서', null, { timeout: 4000 });
  const pin8 = await pins(page);
  t('오른쪽 ‘내 위치’ 단추도 핀을 빼고 내 위치 기준으로', () => assert.strictEqual(pin8, 0));

  // 9. 핀 기준 ‘걸어서’ → 누른 곳에서 그 역까지 도보 경로
  await page.waitForTimeout(800);
  tp2 = await screenOf(page, TAP2);
  await page.mouse.click(tp2.x, tp2.y);
  await page.waitForFunction(() => document.querySelector('#subBasis').textContent === '누른 곳에서', null, { timeout: 4000 });
  await page.click('.subitem >> nth=0');
  await page.waitForFunction(() => window.__navi.S.screen === 'place');
  await page.click('#btnWalkSt');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return window.__navi.S.screen === 'preview' && t && t.mode === 'walk'; }, null, { timeout: 6000 });
  const tr9 = await page.evaluate(() => { const t = window.__navi.S.trip; return { o: t.origin && [t.origin.name, t.origin.lon, t.origin.lat], dest: t.dest.name, sub: window.__navi.S.subway, pin: document.querySelectorAll('.pin--tap').length, from: document.querySelector('#plan').innerText.includes('지도에서 누른 곳') }; });
  t('핀에서 걸어서: 출발지 ‘지도에서 누른 곳’(누른 자리), 도착 종각역', () => { assert.strictEqual(tr9.o[0], '지도에서 누른 곳'); assert(gap(tr9.o.slice(1), TAP2) < 1); assert.strictEqual(tr9.dest, '종각역'); assert(tr9.from); });
  t('도보 경로로 가면 노선도·핀은 끔', () => { assert.strictEqual(tr9.sub, false); assert.strictEqual(tr9.pin, 0); });
  await page.click('#plan .icon-btn[aria-label="뒤로"]');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  // 10. 내 위치 기준 ‘걸어서’ → 내 위치에서 도보 경로, 노선도 끔
  await page.click('#btnSubway');
  await page.waitForFunction(() => window.__navi.S.screen === 'subway');
  await page.waitForSelector('.subitem');
  const b10 = await basisOf(page);
  t('다시 열면 내 위치 기준(핀은 지움)', () => assert.strictEqual(b10, '내 위치에서'));
  await page.click('.subitem >> nth=0');
  await page.waitForFunction(() => window.__navi.S.screen === 'place');
  const meta10 = await page.textContent('.place__meta');
  t('내 위치 기준 역 카드: ‘여기서’', () => assert(/^지하철역 · 여기서 \d+m · 걸어서 약 \d+분$/.test(meta10), meta10));
  await page.click('#btnWalkSt');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return window.__navi.S.screen === 'preview' && t && t.mode === 'walk'; }, null, { timeout: 6000 });
  const v3 = await vis(page, 'sub-line');
  const sub3 = await page.evaluate(() => [window.__navi.S.subway, window.__navi.S.trip.origin]);
  t('걸어서 → 내 위치에서 도보 경로, 노선도는 끔', () => { assert.strictEqual(v3, 'none'); assert.deepStrictEqual(sub3, [false, null]); });
  await page.click('#plan .icon-btn[aria-label="뒤로"]');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  // 11. 노선도 닫기
  await page.click('#btnSubway');
  await page.waitForFunction(() => window.__navi.S.screen === 'subway');
  await page.click('#subBack');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  const v4 = await vis(page, 'sub-line');
  const btnShown = await page.isVisible('#btnSubway');
  t('닫으면 첫 화면, 노선도 층 숨김, ‘지하철’ 단추', () => { assert.strictEqual(v4, 'none'); assert(btnShown); });
  t('페이지 오류 없음', () => assert.deepStrictEqual(errors, []));

  // 12. 밤 지도·320px 화면
  const n2p = await newPage(browser, { width: 320, theme: 'night' });
  await n2p.page.click('#btnSubway');
  await n2p.page.waitForSelector('.subitem');
  await n2p.page.waitForTimeout(900);
  const ov = await n2p.page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('.subitem')].every(li => li.scrollWidth <= li.clientWidth + 1), document.querySelector('#subbar').scrollWidth - document.querySelector('#subbar').clientWidth]);
  t('320px: 넘치지 않음(목록·위쪽 칸)', () => assert.deepStrictEqual(ov, [0, true, 0]));
  const nightCase = await n2p.page.evaluate(() => window.__navi.MV.map.getPaintProperty('sub-case', 'line-color'));
  t('밤 지도: 노선 테두리 어둡게', () => assert.strictEqual(nightCase, '#0A0F14'));
  await n2p.page.screenshot({ path: path.join(OUT, 'subway-4-320-night.png') });
  t('밤·320px 오류 없음', () => assert.deepStrictEqual(n2p.errors, []));
  await n2p.context.close();

  // 13. 위치를 모를 때: 지도 가운데에 핀(핀 위치에서) → 위치가 잡히면 핀을 빼고 내 위치 기준
  const n3 = await newPage(browser, { geo: false });
  await n3.page.click('#btnSubway');
  await n3.page.waitForSelector('.subitem');
  await n3.page.waitForTimeout(400);
  const a13 = await n3.page.evaluate(() => { const M = window.__navi.MV.map, el = document.querySelector('.pin--tap'), r = el && el.getBoundingClientRect(), cr = M.getCanvas().getBoundingClientRect();
    return { me: !!window.__navi.S.me, basis: document.querySelector('#subBasis').textContent, toMe: !!document.querySelector('#subToMe'), off: r ? [r.left + r.width / 2 - (cr.left + cr.width / 2), r.bottom - (cr.top + cr.height / 2)] : null, n: document.querySelectorAll('.subitem').length }; });
  t('위치를 모르면 지도 가운데에 핀, ‘핀 위치에서’, ‘내 위치로’ 없음', () => { assert(!a13.me); assert.strictEqual(a13.basis, '핀 위치에서'); assert(!a13.toMe); assert(a13.off && Math.abs(a13.off[0]) < 3 && Math.abs(a13.off[1]) < 4, JSON.stringify(a13.off)); assert(a13.n >= 1); });
  await n3.page.evaluate(A => window.__navi.onPos({ coords: { longitude: A[0], latitude: A[1], accuracy: 8, speed: null, heading: null }, timestamp: Date.now() }), F.P.A);
  await n3.page.waitForFunction(() => document.querySelector('#subBasis').textContent === '내 위치에서', null, { timeout: 4000 });
  const a13b = await n3.page.evaluate(() => [document.querySelectorAll('.pin--tap').length, document.querySelector('.subitem .item__name').textContent]);
  t('위치가 잡히면 핀을 빼고 내 위치 기준(시청역)', () => assert.deepStrictEqual(a13b, [0, '시청역']));
  t('위치 없음 오류 없음', () => assert.deepStrictEqual(n3.errors, []));
  await n3.context.close();

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
