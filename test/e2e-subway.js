// 지하철 노선도 시험(가짜 네트워크, v4.0): node test/e2e-subway.js
//  · 첫 화면 ‘지하철’ 단추 → 노선·역 층 켜기, 위쪽 칸, 가까운 역 목록(내 위치 기준: 시청역이 가장 가깝다), 지도의 고리·거리·점선
//  · 역 누르기(목록·지도) → 장소 카드(노선 배지, 걸어서 몇 분, 여기로 길 안내·걸어서), 뒤로 → 노선도
//  · 지도를 멀리 옮기면 지도 가운데 기준(부산 서면), ‘내 위치’ 단추로 돌아오기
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

async function newPage(browser, { width = 390, theme = 'day' } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'] });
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
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 15000 });
  await page.waitForTimeout(500);
  return { context, page, log, errors };
}
const vis = (page, id) => page.evaluate(id => window.__navi.MV.map.getLayoutProperty(id, 'visibility'), id);
const items = page => page.$$eval('.subitem', xs => xs.map(x => ({ name: x.querySelector('.item__name').textContent, lines: [...x.querySelectorAll('.lbadge')].map(b => b.textContent), d: x.querySelector('.subitem__d b').textContent, walk: x.querySelector('.subitem__d small').textContent })));
const meters = s => (/km$/.test(s) ? parseFloat(s) * 1000 : parseFloat(s));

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
  const v1 = await Promise.all(['sub-case', 'sub-line', 'sub-st', 'sub-name', 'subnear-ring', 'subnear-label', 'subnear-line'].map(id => vis(page, id)));
  t('노선·역·가까운 역 층을 켬', () => assert(v1.every(v => v === 'visible'), v1.join(',')));
  const geo = await page.evaluate(() => { const d = window.__navi.MV.map.getSource('subway').serialize().data.features; return { lines: d.filter(f => f.properties.k === 'line').length, st: d.filter(f => f.properties.k === 'st').length, shared: d.filter(f => f.properties.k === 'line' && f.properties.o !== 0).length }; });
  t('지도 자료: 노선 구간·역 950곳·같은 구간을 지나는 노선은 나란히', () => { assert(geo.lines > 1000, geo.lines); assert.strictEqual(geo.st, 950); assert(geo.shared > 20, geo.shared); });
  const bar = await page.evaluate(() => document.querySelector('#subbar').innerText.replace(/\n+/g, ' / '));
  t('위쪽 칸: 지하철 노선도·지역', () => assert(bar.startsWith('지하철 노선도') && bar.includes('수도권·부산·대구·대전·광주'), bar));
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
  const nameShown = await page.evaluate(() => window.__navi.MV.map.queryRenderedFeatures({ layers: ['sub-name'] }).map(f => f.properties.name).includes('시청'));
  t('지도에 역 이름', () => assert(nameShown));
  await page.screenshot({ path: path.join(OUT, 'subway-1-near.png') });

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

  // 4. 지도를 멀리(부산 서면) 옮기면 지도 가운데 기준
  await page.evaluate(() => { window.__navi.S.mapMoved = true; window.__navi.MV.map.jumpTo({ center: [129.0592, 35.1578], zoom: 14 }); });
  await page.waitForFunction(() => document.querySelector('#subBasis') && document.querySelector('#subBasis').textContent.startsWith('지도 가운데에서'), null, { timeout: 4000 });
  const L2 = await items(page);
  t('지도 가운데 기준: 서면역(부산 1·2호선)', () => { assert.strictEqual(L2[0].name, '서면역'); assert.deepStrictEqual(L2[0].lines, ['1', '2']); });
  const near2 = await page.evaluate(() => window.__navi.MV.map.getSource('subnear').serialize().data.features.map(f => f.geometry.type));
  t('지도 가운데 기준일 때는 점선 없음', () => assert(!near2.includes('LineString')));
  await page.screenshot({ path: path.join(OUT, 'subway-3-busan.png') });
  const toMe = await page.textContent('#subToMe');
  t('지도 가운데 기준일 때 ‘내 위치로’ 단추', () => assert.strictEqual(toMe, '내 위치로'));
  await page.click('#subToMe');
  await page.waitForFunction(() => document.querySelector('#subBasis').textContent === '내 위치에서', null, { timeout: 5000 });
  const L3 = await items(page);
  t('‘내 위치’ 단추로 내 위치 기준으로', () => assert.strictEqual(L3[0].name, '시청역'));

  // 5. 걸어서 → 도보 경로, 노선도 끔
  await page.click('.subitem >> nth=0');
  await page.waitForFunction(() => window.__navi.S.screen === 'place');
  await page.click('#btnWalkSt');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return window.__navi.S.screen === 'preview' && t && t.mode === 'walk'; }, null, { timeout: 6000 });
  const v3 = await vis(page, 'sub-line');
  const sub3 = await page.evaluate(() => window.__navi.S.subway);
  t('걸어서 → 도보 경로, 노선도는 끔', () => { assert.strictEqual(v3, 'none'); assert.strictEqual(sub3, false); });
  await page.click('#plan .icon-btn[aria-label="뒤로"]');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  // 6. 노선도 닫기
  await page.click('#btnSubway');
  await page.waitForFunction(() => window.__navi.S.screen === 'subway');
  await page.click('#subBack');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  const v4 = await vis(page, 'sub-line');
  const btnShown = await page.isVisible('#btnSubway');
  t('닫으면 첫 화면, 노선도 층 숨김, ‘지하철’ 단추', () => { assert.strictEqual(v4, 'none'); assert(btnShown); });
  t('페이지 오류 없음', () => assert.deepStrictEqual(errors, []));

  // 7. 밤 지도·320px 화면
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

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
