// 도보 안내 시험(가짜 네트워크): node test/e2e-walk.js
//  · 경로 화면에서 차량 ↔ 도보 바꾸기, 도보 요청(pedestrian), 걸음 수·계단 표시, 계단 피하기
//  · 모의 걷기: 도보 안내 문구, 속도계·단속 카메라 숨김, 끝내기
//  · 설정의 기본 이동 방법 = 도보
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

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'] });
  await context.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html';
    const fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }, body: fs.readFileSync(fp) });
  });
  const log = await mock.install(context, {});
  await context.addInitScript(() => {
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day' }, meta: { ko: 1 } }));
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const sheet = () => page.evaluate(() => document.querySelector('#sheetBody').innerText.replace(/\n+/g, ' / '));
  const routesReady = () => page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length; }, null, { timeout: 15000 });

  // 1. 차량으로 경로를 연 뒤 도보로 바꾸기
  await page.click('#q'); await page.fill('#q', '대학로'); await page.press('#q', 'Enter');
  await page.waitForSelector('.list .item', { timeout: 8000 });
  await page.click('.list .item >> nth=0');
  await page.click('text=여기로 길 안내');
  await routesReady();
  const carCard = await sheet();
  t('차량: 유류비·회전 표시', () => assert(carCard.includes('유류비') && carCard.includes('회전'), carCard));
  const before = log.length;
  await page.click('#mode-walk');
  await page.waitForTimeout(200);
  await routesReady();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'walk-1-preview.png') });
  const walkCard = await sheet();
  const plan = await page.evaluate(() => document.querySelector('#plan').innerText.replace(/\n+/g, ' / '));
  console.log('  [도보 카드]', walkCard.slice(0, 160));
  const reqs = log.slice(before);
  t('도보 요청은 pedestrian(시속 4.5km), 쉬운 길 추가 요청 없음', () => {
    assert(reqs.some(x => x === 'valhalla-costing pedestrian'), reqs.join(' | '));
    assert(reqs.some(x => /"pedestrian":\{"walking_speed":4\.5\}/.test(x)), reqs.join(' | '));
    assert(!reqs.some(x => /maneuver_penalty/.test(x)), '쉬운 길 요청이 있음');
  });
  t('도보 카드: 걸음 수·계단, 유류비 없음', () => { assert(/약 [\d,]+걸음/.test(walkCard), walkCard); assert(walkCard.includes('계단 1곳'), walkCard); assert(!walkCard.includes('유류비'), walkCard); });
  t('도보 옵션(계단 피하기)과 모의 걷기 버튼', () => { assert(plan.includes('계단 피하기') && !plan.includes('무료도로'), plan); assert(walkCard.includes('모의 걷기'), walkCard); });
  t('걷는 시간 설명', () => assert(walkCard.includes('시속 4.5km'), walkCard));
  const b2 = log.length;
  await page.click('.prefs button:text-is("계단 피하기")');
  await routesReady();
  t('계단 피하기 = step_penalty 600', () => assert(log.slice(b2).some(x => /"step_penalty":600/.test(x)), log.slice(b2).join(' | ')));

  // 2. 모의 걷기
  await page.evaluate(() => { window.__simFactor = 8; });
  await page.click('text=모의 걷기');
  await page.waitForFunction(() => window.__navi.S.nav && window.__said.length >= 2, null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const sim = await page.evaluate(() => [...document.querySelectorAll('#simbar button')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' '));
  await page.evaluate(() => window.__navi.S.nav.simObj.setFactor(30));       // 시험이라 빨리 걷는다
  await page.waitForFunction(() => window.__said.some(s => /^100미터 앞/.test(s)), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'walk-2-guide.png') });
  const g = await page.evaluate(() => ({
    said: window.__said.slice(), mode: document.querySelector('#app').dataset.mode,
    speedShown: getComputedStyle(document.querySelector('#speed')).display !== 'none',
    navMode: window.__navi.S.nav && window.__navi.S.nav.mode, zoom: window.__navi.MV.map.getZoom(), pitch: window.__navi.MV.map.getPitch(),
  }));
  g.sim = sim;
  console.log('  [음성]', g.said.join(' / '));
  console.log('  [화면] mode=%s zoom=%s pitch=%s sim=%s', g.mode, g.zoom.toFixed(1), g.pitch.toFixed(0), g.sim);
  t('도보 안내 시작 문구', () => assert(g.said.some(s => /도보 안내를 시작합니다.*걸어서 약 \d+분/.test(s)), g.said.join(' / ')));
  t('100m 앞 안내', () => assert(g.said.some(s => /^100미터 앞/.test(s)), g.said.join(' / ')));
  t('속도계 숨김·도보 표시', () => { assert.strictEqual(g.mode, 'walk'); assert.strictEqual(g.speedShown, false); assert.strictEqual(g.navMode, 'walk'); });
  t('걷기 화면: 크게 보고 덜 기울임', () => { assert(g.zoom > 17.5, g.zoom); assert(g.pitch < 45, g.pitch); });
  t('모의 걷기 속도 ×1 ×4 ×8(×8 선택)', () => assert.strictEqual(g.sim.replace(/\s+/g, ' ').trim(), '×1 ×4 ×8*'.replace(/\s+/g, ' '), g.sim));
  await page.click('#gEnd');
  await page.click('.dialog .btn--danger');
  await page.waitForTimeout(800);
  const after = await page.evaluate(() => ({ mode: document.querySelector('#app').dataset.mode || '', nav: !!window.__navi.S.nav, trips: window.__navi.store.trips.length }));
  t('안내 끝: 도보 표시 해제, 모의 걷기는 기록 안 함', () => { assert.strictEqual(after.mode, ''); assert.strictEqual(after.nav, false); assert.strictEqual(after.trips, 0); });

  // 3. 기본 이동 방법 = 도보
  await page.evaluate(() => window.__navi.openSettings());
  await page.click('.seg[aria-label="기본 이동 방법"] button:text-is("도보")');
  await page.click('#overlay [aria-label="닫기"]');
  const mode = await page.evaluate(() => window.__navi.store.settings.mode);
  t('설정: 기본 이동 방법 저장', () => assert.strictEqual(mode, 'walk'));
  const b3 = log.length;
  await page.evaluate(() => window.__navi.startTrip({ name: '대학로 테스트 목적지', lat: 37.571, lon: 126.9995 }));
  await routesReady();
  const pressed = await page.evaluate(() => document.querySelector('#mode-walk').getAttribute('aria-pressed'));
  t('목적지를 고르면 도보로 먼저 찾음', () => { assert.strictEqual(pressed, 'true'); assert(log.slice(b3).includes('valhalla-costing pedestrian'), log.slice(b3).join(' | ')); });

  // 4. 실제 도보 안내(v5.2): 경로 35m 옆 나란한 길에서 시작 → 경로 곁(이탈 아님)·점선·알림, 옆으로 걸어 나가면 다시 찾기
  //    (가짜 Valhalla 는 늘 같은 A→G 길을 주므로 다시 찾아도 같은 곳에서 시작 → 말없이, 다음 다시 찾기는 더 늦게)
  const layers = await page.evaluate(() => ['path', 'path-steps', 'link-line'].map(id => !!window.__navi.MV.map.getLayer(id)));
  t('지도: 걷는 길(보도·산책로·계단)·경로까지 점선 층', () => assert.deepStrictEqual(layers, [true, true, true]));
  const M_LAT = 1 / 111195, M_LON = 1 / (111320 * Math.cos(F.P.A[1] * Math.PI / 180));
  const P0 = (north, west) => [F.P.A[0] - west * M_LON, F.P.A[1] + north * M_LAT];   // A→B(세종대로)는 정북
  await page.evaluate(() => { const real = Date.now.bind(Date); window.__vt = real(); Date.now = () => window.__vt; });
  const gps = (p, e = {}) => page.evaluate(([lon, lat, e]) => { window.__vt += 1000; window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 8, speed: 1.3, heading: null, ...e } }); }, [p[0], p[1], e]);
  await gps(P0(400, 35));
  const r4 = log.length;
  await page.evaluate(() => { window.__said.length = 0; });
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim && window.__navi.S.nav.mode === 'walk', null, { timeout: 8000 });
  for (let k = 1; k <= 95; k++) await gps(P0(400 + k * 1.3, 35));
  await page.waitForTimeout(1800);   // 화살표가 마지막 위치까지 다 옮겨 가게(시험은 1초보다 빨리 위치를 넣는다)
  const nv = await page.evaluate(() => {
    const n = window.__navi.S.nav, st = n.lastSt, MV = window.__navi.MV;
    return { near: st.near, on: st.on, join: st.join, d: st.d, stale: MV.vehEl.classList.contains('veh--stale'), banner: (document.querySelector('#banner') || {}).textContent || '',
      link: MV._linkKey ? 1 : 0, said: window.__said.slice(), title: document.querySelector('#mpTitle').textContent, dist: document.querySelector('#mpDist').textContent };
  });
  await page.screenshot({ path: path.join(OUT, 'walk-3-parallel.png') });
  console.log('  [나란한 길]', JSON.stringify({ ...nv, said: nv.said.join(' / ') }));
  t('나란한 길(35m 옆): 다시 찾지 않음', () => assert(!log.slice(r4).some(x => x === 'valhalla-costing pedestrian'), log.slice(r4).join(' | ')));
  t('나란한 길: 경로 곁 — 흐린 화살표 아님·진행 위치는 경로 위', () => { assert(nv.near && !nv.on && !nv.stale, JSON.stringify(nv)); assert(Math.abs(nv.d - 523) < 25, nv.d); });
  t('나란한 길: 경로까지 점선과 알림', () => { assert.strictEqual(nv.link, 1); assert(/^점선을 따라 경로로 가세요 · 3\dm$/.test(nv.banner), nv.banner); });
  t('나란한 길: 떨어진 거리 말·회전 안내는 그대로', () => {
    assert(nv.said.some(x => /^경로가 [34]0미터 떨어져 있습니다\. 점선을 따라 가세요$/.test(x)), nv.said.join(' / '));
    assert(nv.said.includes('100미터 앞에서 종로로 우회전입니다'), nv.said.join(' / '));
  });
  // 옆(서쪽)으로 걸어 나감 → 다시 찾기 1번(같은 곳에서 시작하는 경로 → 말없이)
  const r5 = log.length, s5 = nv.said.length;
  for (let k = 1; k <= 40; k++) await gps(P0(523, 35 + k * 1.3));
  await page.waitForTimeout(800);
  const rr = await page.evaluate(() => { const n = window.__navi.S.nav; return { rr: n.rr, miss: n.rrMiss, said: window.__said.slice(), banner: (document.querySelector('#banner') || {}).textContent || '', link: window.__navi.MV._linkKey ? 1 : 0 }; });
  const reqs5 = log.slice(r5).filter(x => x === 'valhalla-costing pedestrian').length;
  console.log('  [옆으로 걸어 나감]', JSON.stringify({ ...rr, said: rr.said.slice(s5).join(' / '), reqs5 }));
  t('옆으로 걸어 나가면 다시 찾음(도보) — 같은 길이 또 나오면 다음 다시 찾기는 24초 뒤', () => { assert(reqs5 >= 1 && reqs5 <= 2, log.slice(r5).join(' | ')); assert.strictEqual(rr.miss, reqs5); });
  t('똑같은 길이 다시 나옴: 길을 바꾸지 않음(안내 되풀이·‘새 경로로 안내합니다’ 없음), 점선 그대로', () => {
    const said = rr.said.slice(s5);
    assert.strictEqual(rr.rr, 0);
    assert(!said.includes('새 경로로 안내합니다'), said.join(' / '));
    assert(said.filter(x => /종로로 우회전/.test(x)).length <= 1, said.join(' / '));
    assert.strictEqual(said.filter(x => x === '경로를 벗어나 다시 탐색합니다').length, 1, said.join(' / '));
    assert.strictEqual(rr.link, 1);
  });
  await page.click('#gEnd');
  await page.click('.dialog .btn--danger');
  await page.waitForTimeout(500);
  const linkAfter = await page.evaluate(() => window.__navi.MV._linkKey ? 1 : 0);
  t('안내를 끝내면 점선도 지움', () => assert.strictEqual(linkAfter, 0));

  t('페이지 오류 없음', () => assert.strictEqual(errors.length, 0, errors.join(' | ')));
  await browser.close();
  console.log(fails ? `\n${fails}개 실패` : '\n도보 시험 통과');
  process.exitCode = fails ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
