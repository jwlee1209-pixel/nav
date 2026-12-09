// 경로 화면 위쪽 ‘경로 설정’ 칸 접기 시험(실제 터치 입력, CDP): node test/e2e-plan.js
//  ① 손잡이 누르기 → 한 줄로 접힘, 지도가 넓어져 경로를 더 크게 다시 맞춤
//  ② 접힌 칸을 아래로 밀기 → 펼침 / 손잡이를 위로 밀기 → 접힘
//  ③ 접어 둔 것은 기억(다음 경로 화면도 접힌 채), 접힌 줄을 누르면 펼침
//  ④ 지도를 손으로 옮겨 보던 중이면 접어도 지도는 그대로
//  ⑤ PC: 손잡이를 마우스로 위로 끌기, 넓은 화면에서는 아래 목록이 그만큼 길어짐
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const FILE = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓', m); };
const P = F.P;
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul',
    geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'] });
  await mock.install(context);
  await context.addInitScript(G => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false }, work: { name: '대학로 사무실', addr: '서울 종로구 대학로 101', lat: G[1], lon: G[0] } }));
  }, P.G);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await ev(([lon, lat]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 0, heading: null } }), P.A);
  await page.waitForTimeout(600);
  const cdp = await context.newCDPSession(page);
  const drag = async (x, y0, y1, ms = 300, k = 10) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
    for (let i = 1; i <= k; i++) { await sleep(ms / k); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * i / k }] }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(900);
  };
  // 누른 뒤 지도가 다시 맞추기(0.7초)를 마칠 때까지(여러 시험을 함께 돌려 느릴 때도 — 최대 4초)
  const tap = async (x, y) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(50); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(900);
    await page.waitForFunction(() => !window.__navi.MV.map.isMoving(), null, { timeout: 4000 }).catch(() => {});
  };
  const st = () => ev(() => {
    const p = document.getElementById('plan').getBoundingClientRect(), g = document.getElementById('planGrip').getBoundingClientRect();
    const m = window.__navi.MV.map, c = m.getCenter();
    return { h: Math.round(p.height), bottom: Math.round(p.bottom), mini: document.getElementById('plan').classList.contains('plan--mini'), fold: window.__navi.store.settings.planFold,
      gx: Math.round(g.left + g.width / 2), gy: Math.round(g.top + g.height / 2), zoom: +m.getZoom().toFixed(3), c: [c.lng, c.lat], text: document.getElementById('plan').textContent.replace(/\s+/g, ' ').trim() };
  });
  const waitIdle = () => page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length > 0; }, null, { timeout: 40000 });

  console.log('① 손잡이 누르기 → 접기');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await waitIdle();
  await page.waitForTimeout(900);
  const s0 = await st();
  ok(!s0.mini && s0.h > 200, `처음은 펼친 칸(높이 ${s0.h})`);
  await page.screenshot({ path: path.join(OUT, 'plan-1-open.png') });
  await tap(s0.gx, s0.gy);
  const s1 = await st();
  ok(s1.mini && s1.fold && s1.h < 80, `한 줄로 접힘(높이 ${s0.h} → ${s1.h})`);
  ok(/^회사/.test(s1.text) && /현재 위치에서 · 차량 · 추천/.test(s1.text), '접힌 줄(도착 ‘회사’, 출발·이동 방법·옵션): ' + s1.text);
  ok(s1.zoom > s0.zoom + 0.15, `넓어진 지도에 경로를 더 크게(확대 ${s0.zoom} → ${s1.zoom})`);
  const bounds = await ev(() => { const t = window.__navi.S.trip, m = window.__navi.MV.map; return t.routes.flatMap(r => r.coords.filter((_, i) => i % 10 === 0)).map(p => m.project(p)).map(q => [q.x, q.y]); });
  const top = Math.min(...bounds.map(q => q[1])), sheetTop = await ev(() => document.getElementById('sheet').getBoundingClientRect().top);
  ok(top > s1.bottom && Math.max(...bounds.map(q => q[1])) < sheetTop, `경로가 위쪽 칸과 아래 목록 사이에 다 보임(${Math.round(top)}~${Math.round(Math.max(...bounds.map(q => q[1])))}px)`);
  await page.screenshot({ path: path.join(OUT, 'plan-2-folded.png') });

  console.log('② 밀어서 펼치기·접기');
  await drag(195, s1.bottom - 30, s1.bottom + 50);
  const s2 = await st();
  ok(!s2.mini && !s2.fold && s2.h > 200, `접힌 칸을 아래로 밀면 펼침(높이 ${s2.h})`);
  ok(Math.abs(s2.zoom - s0.zoom) < 0.1, `지도도 다시 맞춤(확대 ${s2.zoom})`);
  await drag(s2.gx, s2.gy, s2.gy - 90);
  const s3 = await st();
  ok(s3.mini && s3.fold, '손잡이를 위로 밀면 접힘');
  await drag(195, s3.bottom - 20, s3.bottom - 70);
  ok((await st()).mini, '접힌 칸을 위로 밀어도 그대로');
  // 옆으로 밀기는 무시(위아래로 민 것만)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 120, y: s3.bottom - 35 }] });
  for (let i = 1; i <= 8; i++) { await sleep(30); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 120 + i * 18, y: s3.bottom - 35 + i * 3 }] }); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(700);
  ok((await st()).mini, '옆으로 밀기는 무시');

  console.log('③ 기억하기');
  await page.click('#plan .icon-btn[aria-label="뒤로"]');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  ok((await st()).mini, '다음 경로 화면도 접힌 채로');
  const saved = await ev(() => JSON.parse(localStorage.getItem('gilnavi.v1')).settings.planFold);
  ok(saved === true, '설정에 저장');
  await waitIdle();
  await page.click('#planSum');
  await page.waitForTimeout(800);
  const s4 = await st();
  ok(!s4.mini && !s4.fold, '접힌 줄을 누르면 펼침');
  ok(await page.isVisible('.prefs') && await page.isVisible('text=경유지 추가'), '펼치면 경로 옵션·경유지 추가 그대로');

  console.log('④ 지도를 옮겨 보던 중');
  const box = await ev(() => { const r = document.getElementById('plan').getBoundingClientRect(), s = document.getElementById('sheet').getBoundingClientRect(); return { y: Math.round((r.bottom + s.top) / 2) }; });
  await drag(200, box.y, box.y + 60, 300);    // 지도 끌기
  const m0 = await st();
  await tap(m0.gx, m0.gy);
  const m1 = await st();
  ok(m1.mini && Math.abs(m1.zoom - m0.zoom) < 0.01 && Math.abs(m1.c[0] - m0.c[0]) < 1e-7, '손으로 옮긴 지도는 접어도 그대로');
  await tap(m1.gx, m1.gy);

  console.log('⑤ 즐겨찾는 경로로 안내도 접힌 줄');
  await ev(() => { window.__navi.store.settings.planFold = true; });
  await page.click('#plan .icon-btn[aria-label="뒤로"]');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  await ev(([G, A]) => {
    const trk = []; for (let i = 0; i <= 20; i++) trk.push([A[0], A[1] + (37.5745 - A[1]) * i / 20]);
    for (let i = 1; i <= 20; i++) trk.push([A[0] + (G[0] - A[0]) * i / 20, 37.5745]);
    trk.push(G);
    const enc = (() => { let o = '', pl = 0, pn = 0; const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
      for (const [lon, lat] of trk) { const a = Math.round(lat * 1e5), b = Math.round(lon * 1e5); o += e(a - pl) + e(b - pn); pl = a; pn = b; } return o; })();
    const s = window.__navi.store;
    s.froutes = [{ id: 'f1', name: '출근길', from: { name: '집', lat: A[1], lon: A[0] }, dest: { name: '대학로 사무실', lat: G[1], lon: G[0] }, track: enc, len: 3174, roads: [], mode: 'car', ts: Date.now(), n: 0 }];
    window.__navi.renderChips();
  }, [P.G, P.A]);
  await page.click('.chip--route');
  await page.waitForSelector('.rcard .tag--follow');
  const f1 = await st();
  ok(f1.mini && /대학로 사무실/.test(f1.text) && /즐겨찾는 경로 · 출근길/.test(f1.text), '접힌 줄: ' + f1.text);
  await page.click('#planSum');
  await page.waitForTimeout(500);
  ok(!(await st()).mini && await page.isVisible('#btnFollowOff'), '펼치면 즐겨찾는 경로 줄·보통 길로 찾기');
  await page.click('#plan .icon-btn[aria-label="뒤로"]');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('⑥ 넓은 화면·PC 마우스');
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.waitForTimeout(700);
  const w0 = await st();
  const sh0 = await ev(() => document.getElementById('sheet').getBoundingClientRect().height);
  await page.mouse.move(w0.gx, w0.gy);
  await page.mouse.down();
  await page.mouse.move(w0.gx, w0.gy - 30, { steps: 4 });
  await page.mouse.move(w0.gx, w0.gy - 60, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  const w1 = await st();
  const sh1 = await ev(() => document.getElementById('sheet').getBoundingClientRect().height);
  ok(!w0.mini && w1.mini, 'PC: 손잡이를 마우스로 위로 끌면 접힘');
  ok(sh1 > sh0 + 100, `넓은 화면: 접으면 왼쪽 목록이 그만큼 길어짐(${Math.round(sh0)} → ${Math.round(sh1)}px)`);
  await page.screenshot({ path: path.join(OUT, 'plan-3-wide.png') });
  await page.click('#planGrip');
  await page.waitForTimeout(500);
  ok(!(await st()).mini, 'PC: 손잡이를 누르면 다시 펼침');

  ok(!errors.length, '오류 없음' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
  console.log(`\ne2e-plan: ${n}개 통과`);
})().catch(e => { console.error(e); process.exit(1); });
