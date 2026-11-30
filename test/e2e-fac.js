// 휴게소·졸음쉼터·요금소(v3.4) 시험(가짜 네트워크): node test/e2e-fac.js
//  · 광주대구고속도로를 동쪽(대구 방향)으로: 강천산휴게소(양쪽 방향 쌍 — 대구 방향) → 순창 나들목으로 나가 요금소 → 일반 도로
//  · 경로에 붙은 시설, 지도(모든 휴게소·졸음쉼터 / 경로 위 것)
//  · 모의 주행: 오른쪽 아래 ‘다음 휴게소’ 칸(가로 화면 포함)·누르면 목록, 음성 ‘2킬로미터 앞 강천산휴게소가 있습니다’,
//    순창 나들목(갈림길 이름 없이 나들목 위치로) 분홍색 유도선, ‘잠시 후 순창요금소입니다. 하이패스는 파란색 유도선을 따라 가세요’
//  · 지도를 가까이 보면 휴게소 아이콘·이름, 설정의 ‘휴게소·요금소’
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

const REST = [(127.105451 + 127.104757) / 2, (35.36575 + 35.364369) / 2];   // 강천산휴게소 두 곳(광주·대구 방향) 사이(길)
const IC = [127.145552, 35.362324];                                           // 순창 나들목(요금소) — 휴게소 동쪽 3.7 km
const B = G.brg(REST, IC), D = G.hav(REST, IC);
const START = G.offsetPt(REST, (B + 180) % 360, 3000);
const SEGS = [
  { m: 3000 + D - 600, type: 1, names: ['12', '광주대구고속도로'], hw: true, brg: B },
  { m: 600, type: 20, names: [], hw: true, brg: B, toward: ['순창'] },
  { m: 800, type: 10, names: ['순창로'], hw: false, brg: B, kmh: 50 },
];
const TRIP = F.xtrip(SEGS, START);
const END = G.decodePolyline(TRIP.legs[0].shape, 6).pop();

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: START[1], longitude: START[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await mock.install(context);
  await context.route(/valhalla1\.openstreetmap\.de\/route/, r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ trip: TRIP, alternates: [] }) }));
  const seed = { settings: { theme: 'day', fullscreen: false }, work: { name: '순창 사무실', addr: '가상 주소', lat: END[1], lon: END[0] } };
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
  const said = re => ev(src => window.__said.find(t => new RegExp(src).test(t)) || '', re.source);

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await ev(([lon, lat]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 0, heading: null } }), START);
  await page.waitForTimeout(500);

  console.log('지도: 모든 휴게소·졸음쉼터');
  const all = await ev(() => { const d = window.__navi.MV.map.getSource('facs').serialize().data; return { n: d.features.length, rest: d.features.filter(f => f.properties.k === 'rest').length, img: window.__navi.MV.map.hasImage('fac-rest') && window.__navi.MV.map.hasImage('fac-sleep') }; });
  ok(all.n > 450 && all.rest > 200 && all.img, `휴게소·졸음쉼터 ${all.n}곳(휴게소 ${all.rest}), 아이콘 그림`);

  console.log('경로');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length > 0 && t.routes[0].facs; }, null, { timeout: 20000 });
  const facs = await ev(() => window.__navi.S.trip.routes[0].facs.map(f => `${f.k}:${f.label}${f.toward ? '(' + f.toward + ')' : ''}${f.io ? '/' + f.io : ''}@${Math.round(f.at / 100) / 10}`));
  ok(facs.length === 2 && /^rest:강천산휴게소\(대구\)@(2\.9|3)$/.test(facs[0]) && /^toll:순창요금소\/out@6\.[67]$/.test(facs[1]), '경로 위: ' + facs.join(', '));
  const facr = await ev(() => window.__navi.MV.map.getSource('facr').serialize().data.features.map(f => f.properties.label));
  ok(facr.join() === '강천산휴게소', '지도의 경로 위 시설(넓게 볼 때): ' + facr.join());
  const gl = await ev(() => window.__navi.S.trip.routes[0].steps.filter(s => s.gl).map(s => `${s.kind}:${s.gl.color}:${s.gl.fac}`).join());
  ok(gl === 'exit:분홍:순창', '순창 나들목(갈림길 이름 없이 나들목 위치로) 분홍색 유도선: ' + gl);

  console.log('모의 주행');
  await page.click('.go .btn:not(.btn--primary)');
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.simObj);
  await page.click('#simbar .seg button:text-is("×10")');
  await page.waitForFunction(() => { const b = document.getElementById('facbox'); return b && !b.hidden; }, null, { timeout: 20000 });
  const box = await ev(() => { const b = document.getElementById('facbox'), r = b.getBoundingClientRect(), g = document.getElementById('gbar').getBoundingClientRect(); return { t: b.textContent, right: Math.round(innerWidth - r.right), above: r.bottom <= g.top, recUp: document.getElementById('app').classList.contains('facon') }; });
  ok(/^강천산휴게소[\d.]+km$/.test(box.t) && box.above && box.recUp, `오른쪽 아래 ‘다음 휴게소’: ${box.t}`);
  await page.waitForFunction(() => window.__said.some(t => /강천산휴게소/.test(t)), null, { timeout: 20000 });
  // (빠른 모의 주행에 컴퓨터가 바쁘면 한 번에 수백 m 씩 가서 2 km 단계를 지나친 뒤 처음 알릴 수 있다 — 그때는 그 거리로)
  const restSay = await said(/강천산휴게소/);
  ok(/^(2|1\.[0-9])킬로미터 앞 강천산휴게소가 있습니다$/.test(restSay), '음성: ' + restSay);
  await page.click('#simbar .seg button:text-is("×1")');
  // 가로 화면: 칸이 화면 안, 아래 막대(왼쪽 열)·속도와 겹치지 않음
  await page.setViewportSize({ width: 780, height: 340 });
  await page.waitForTimeout(500);
  const land = await ev(() => { const r = document.getElementById('facbox').getBoundingClientRect(), g = document.getElementById('gbar').getBoundingClientRect(), sp = document.getElementById('speed').getBoundingClientRect(); const ov = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; return { inView: r.right <= innerWidth && r.bottom <= innerHeight && r.left >= 0, ov: ov(r, g) || ov(r, sp), vis: !document.getElementById('facbox').hidden }; });
  await page.screenshot({ path: path.join(OUT, 'fac-2-land.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  ok(land.vis && land.inView && !land.ov, '가로 화면(780×340)에서도 칸이 화면 안, 아래 막대·속도와 겹치지 않음');
  await page.click('#facbox');
  await page.waitForSelector('.faclist');
  const list = await ev(() => [...document.querySelectorAll('.faclist__row')].map(r => r.textContent));
  ok(list.length === 1 && /강천산휴게소 \(대구 방향\)/.test(list[0]) && /주유 · 전기차 충전 · 수유실/.test(list[0]) && /도착/.test(list[0]), '누르면 앞으로 지날 휴게소: ' + list.join(' / '));
  await page.screenshot({ path: path.join(OUT, 'fac-1-list.png') });
  await page.click('.faclist .btn--primary');
  await page.screenshot({ path: path.join(OUT, 'fac-2-box.png') });
  // 출구·요금소는 ×4 로(빠른 모의 주행에 컴퓨터가 바쁘면 한 번에 1 km 가까이 건너뛰어 요금소 앞 600 m 를 지나칠 수 있다)
  await page.click('#simbar .seg button:text-is("×4")');
  // 휴게소를 지나면 칸이 사라짐(앞에 휴게소 없음)
  await page.waitForFunction(() => window.__navi.S.nav.lastSt.d > 3100, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  ok(await ev(() => document.getElementById('facbox').hidden && !document.getElementById('app').classList.contains('facon')), '휴게소를 지나면 칸 없음');
  await page.waitForFunction(() => window.__said.some(t => /요금소/.test(t)), null, { timeout: 120000 }).catch(async e => { console.log('  들은 말:', await ev(() => window.__said.join(' / '))); throw e; });
  const exitSay = await said(/분홍색 유도선을 따라 가세요$/);
  ok(/출구입니다\. 분홍색 유도선을 따라 가세요$/.test(exitSay), '나들목 출구: ' + exitSay);
  const toll = await said(/요금소/);
  ok(toll === '잠시 후 순창요금소입니다. 하이패스는 파란색 유도선을 따라 가세요', '요금소: ' + toll);
  const order = await ev(() => { const a = window.__said; return [a.findIndex(t => /출구입니다/.test(t)), a.findIndex(t => /요금소/.test(t))]; });
  ok(order[0] >= 0 && order[0] < order[1], '출구 안내 뒤에 요금소 안내');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  ok(await ev(() => document.getElementById('facbox').hidden), '안내를 끝내면 칸 없음');

  console.log('지도를 가까이: 휴게소 아이콘·이름');
  await ev(c => { const m = window.__navi.MV; m.follow = false; m.map.jumpTo({ center: c, zoom: 16, bearing: 0, pitch: 0 }); }, REST);
  await page.waitForTimeout(1500);
  const shown = await ev(() => { const m = window.__navi.MV.map, f = m.queryRenderedFeatures({ layers: ['facs-rest'] }); return { icon: f.length, label: [...new Set(f.map(x => x.properties.label))] }; });
  await page.screenshot({ path: path.join(OUT, 'fac-3-map.png') });
  ok(shown.icon >= 2 && shown.label.includes('강천산휴게소'), `확대 16: 휴게소 아이콘 ${shown.icon}개, 이름 ${shown.label.join(',')}`);

  console.log('설정');
  await page.click('#btnSettings');
  await page.waitForSelector('#overlay:not([hidden])');
  const st = await ev(() => document.getElementById('overlay').textContent);
  ok(/휴게소·졸음쉼터 안내/.test(st) && /요금소 안내/.test(st) && /하이패스일반차로끄기/.test(st.replace(/\s/g, '')) && /휴게소 21\d곳/.test(st), '설정: 휴게소·졸음쉼터 안내, 요금소 안내(하이패스·일반 차로·끄기), 자료');

  ok(!errors.length, '오류 없음' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
  console.log(`\ne2e-fac: ${n}개 통과`);
})().catch(e => { console.error(e); process.exit(1); });
