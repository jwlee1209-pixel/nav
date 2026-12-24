// 노면 색깔 유도선(v3.3) 시험(가짜 네트워크): node test/e2e-gl.js
//  · 경부고속도로 → 신갈분기점(인천 방면, 진출로 안에서 왼쪽 갈래) → 영동고속도로 경로로 모의 주행
//  · 1.5 km 안에서 위쪽 안내 칸에 ‘녹색 유도선을 따라’ 띠(녹색), 음성 ‘… 녹색 유도선을 따라 가세요’
//  · 2 km 앞 안내에는 색을 말하지 않음, 갈림길을 지나면 띠가 사라짐
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
const G = require('./load')(['01-geo', '00-util']);
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const FILE = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓', m); };
// 신갈분기점 3.2 km 북쪽에서 출발(v7.1: 갈림길의 자리와 달리는 방향까지 맞아야 색을 붙인다)
const A = G.offsetPt([127.1036, 37.29], 0, 3200);

// 남쪽으로: 고속도로 3.2 km → 출구 → 진출로 갈래(왼쪽) → 영동고속도로 → 나들목 → 도착
const KO = name => ['1', name];
const SEGS = [
  { m: 3200, type: 1, names: KO('경부고속도로'), hw: true, brg: 180 },
  { m: 600, type: 20, names: [], hw: true, toward: ['인천', '원주'], brg: 200 },
  { m: 500, type: 24, names: [], hw: true, toward: ['인천'], brg: 230 },
  { m: 2600, type: 25, names: KO('영동고속도로'), hw: true, brg: 260 },
  { m: 500, type: 20, names: [], hw: true, toward: ['동수원'], brg: 280 },
  { m: 700, type: 10, names: ['동수원로'], hw: false, brg: 0 },
];
const TRIP = F.xtrip(SEGS, A);
const END = G.decodePolyline(TRIP.legs[0].shape, 6).pop();

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: A[1], longitude: A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await mock.install(context);
  await context.route(/valhalla1\.openstreetmap\.de\/route/, r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ trip: TRIP, alternates: [] }) }));
  const seed = { settings: { theme: 'day', fullscreen: false }, work: { name: '수원 사무실', addr: '가상 주소', lat: END[1], lon: END[0] } };
  await context.addInitScript(s => {
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('gilnavi.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } } catch (e) { /* 무시 */ }
  }, seed);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await ev(([lon, lat]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 0, heading: null } }), A);
  await page.waitForTimeout(500);

  console.log('경로: 신갈분기점에 녹색 유도선');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length > 0; }, null, { timeout: 20000 });
  const gl = await ev(() => window.__navi.S.trip.routes[0].steps.filter(s => s.gl).map(s => `${s.kind}:${s.gl.color}:${s.gl.fac}`));
  ok(gl.join() === 'exit:녹색:신갈,fork:녹색:신갈', '경부 → 영동(갈림길 이름 없이 두 노선으로 신갈), 이정표 ‘인천’ → 출구·갈래에 녹색: ' + gl.join());

  console.log('모의 주행');
  await page.click('.go .btn:has-text("모의")');
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.simObj);
  await page.click('#simbar .seg button:text-is("×10")');
  // 2 km 안내가 나올 때까지는 ×4 로: 컴퓨터가 바빠 화면이 2초씩 멈추면 ×10 은 한 번에 500 m 를 건너뛰어 2 km 안내 없이 1 km 안내가 나온다(v6.7 때 v6.6 에서도 똑같이 되풀이해 확인)
  await page.waitForFunction(() => { const n = window.__navi.S.nav.lastSt; return n && n.next && n.next.kind === 'exit' && n.nextDist < 3300; }, null, { timeout: 30000, polling: 50 });
  await page.click('#simbar .seg button:text-is("×4")');
  await page.waitForFunction(() => window.__said.some(t => /출구입니다/.test(t)), null, { timeout: 30000 });
  await page.click('#simbar .seg button:text-is("×10")');
  // 출구 1.5 km 안: 띠
  await page.waitForFunction(() => { const e = document.getElementById('mpGl'); return e && !e.hidden; }, null, { timeout: 30000 });
  const pill = await ev(() => { const e = document.getElementById('mpGl'), n = window.__navi.S.nav.lastSt; return { text: e.textContent, c: e.style.getPropertyValue('--gl'), d: Math.round(n.nextDist), w: e.getBoundingClientRect().width, inPanel: document.getElementById('mpanel').contains(e) }; });
  ok(pill.text === '녹색 유도선을 따라' && pill.c === '#2FB36A' && pill.inPanel && pill.w > 60, `안내 칸에 녹색 띠: ‘${pill.text}’ ${pill.c} (출구까지 ${pill.d} m)`);
  ok(pill.d <= 1600, '띠는 1.5 km 안에서');
  await page.click('#simbar .seg button:text-is("×1")');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, 'gl-1-pill.png') });
  const meas = await ev(() => ({ mp: document.getElementById('mpanel').getBoundingClientRect().bottom, v: parseFloat(getComputedStyle(document.getElementById('app')).getPropertyValue('--mp-h')) }));
  ok(Math.abs(meas.mp - meas.v) < 2, `띠가 생겨도 안내 칸 높이를 다시 잼(다음 안내·알림이 겹치지 않게): ${Math.round(meas.mp)} / ${meas.v}`);
  // 가로 화면: 띠가 안내 칸 안, 칸이 화면을 너무 가리지 않음 / 밤: 어두운 띠(그림으로 확인)
  await page.setViewportSize({ width: 780, height: 340 });
  await page.waitForTimeout(600);
  const land = await ev(() => { const p = document.getElementById('mpanel').getBoundingClientRect(), g = document.getElementById('mpGl').getBoundingClientRect(); return { pb: p.bottom, gb: g.bottom, gr: g.right, pr: p.right, vis: !document.getElementById('mpGl').hidden }; });
  await page.screenshot({ path: path.join(OUT, 'gl-2-land.png') });
  ok(land.vis && land.gb <= land.pb && land.gr <= land.pr + 1 && land.pb < 340 * 0.6, `가로 화면(780×340)에서도 안내 칸 안(칸 아래 ${Math.round(land.pb)}px)`);
  await page.setViewportSize({ width: 390, height: 844 });
  await ev(() => { document.documentElement.dataset.mode = 'night'; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'gl-3-night.png'), clip: { x: 0, y: 0, width: 390, height: 200 } });
  await ev(() => { document.documentElement.dataset.mode = 'day'; });
  await page.click('#simbar .seg button:text-is("×10")');
  await page.waitForFunction(() => window.__said.some(t => /녹색 유도선을 따라 가세요/.test(t)), null, { timeout: 30000 });
  const said = await ev(() => window.__said.slice());
  const first = said.find(t => /출구입니다/.test(t)), near = said.find(t => /녹색 유도선을 따라 가세요/.test(t));
  ok(!!near && /출구입니다\. 녹색 유도선을 따라 가세요$/.test(near), '음성: ' + near);
  ok(/^(1\.[6-9]|2(\.\d)?)킬로미터 앞/.test(first) && !/유도선/.test(first), '2 km 앞 안내에는 색을 말하지 않음: ' + first + (/^(1\.[6-9]|2(\.\d)?)킬로미터 앞/.test(first) ? '' : ' — 들은 말: ' + JSON.stringify(said)));
  // 갈림길(갈래)을 지나 영동고속도로에 올라서면 띠가 사라짐
  await page.waitForFunction(() => { const n = window.__navi.S.nav; return n && n.lastSt && n.lastSt.next && n.lastSt.next.kind === 'exit' && !n.lastSt.next.gl; }, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  ok(await ev(() => document.getElementById('mpGl').hidden), '갈림길을 지나면 띠 없음(다음 나들목은 자료에 없음)');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  ok(!errors.length, '오류 없음' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
  console.log(`\ne2e-gl: ${n}개 통과`);
})().catch(e => { console.error(e); process.exit(1); });
