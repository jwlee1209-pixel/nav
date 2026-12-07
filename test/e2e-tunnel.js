// 터널(GPS 끊김·엉뚱한 위치) 화면 시험(가짜 네트워크): node test/e2e-tunnel.js
//  ① 실제 안내 중 회전 230m 앞에서 위치가 끊김 → 1초마다 경로 위에서 추정으로 나아감, ‘예상 위치’ 알림, 흐린 차,
//     회전 전에 ‘잠시 후 우회전’, 다시 찾기 없음
//  ② 엉뚱한 기지국 위치(정확도 800m, 1.5km 떨어짐)가 들어와도 차·지도가 경로를 떠나지 않음
//  ③ 위치가 돌아오면 알림이 사라지고 경로에 맞춰 계속 안내
//  ④·⑤ (v5.4) 터널을 나오자 회전이 막혀 반대쪽으로 → 몇 초 안에 가지 않은 길을 뺀 새 경로(서버 442 면 빼지 않고 한 번 더)
//  ⑥ (v5.5) 경로 위 터널 → 입구 앞·출구 앞에서 ‘터널 지난 후 200미터 지나 …하세요’, 터널 안 거리 안내 없음, 출구 뒤 ‘잠시 후’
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
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const mopt = { log: [] };
  await mock.install(context, mopt);
  const routeReqs = [];
  await context.route(/valhalla1\.openstreetmap\.de\/route|router\.project-osrm\.org/, r => { routeReqs.push(r.request().url()); r.fallback(); });
  await context.addInitScript(([A, G]) => {
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push({ text: u.text, t: Date.now() }); speechSynthesis.cancel = () => {}; }
    try {
      localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false }, work: { name: '대학로 사무실', addr: '서울 종로구 대학로 101', lat: G[1], lon: G[0] }, trips: [] }));
    } catch (e) { /* 무시 */ }
  }, [P.A, P.G]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  // ⑤에서 일부러 돌려주는 400(가지 않은 길을 빼고 찾다 길 없음)은 오류로 보지 않는다
  page.on('console', m => { if (m.type() === 'error' && !/status of 400 \(Bad Request\)/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const fix = (lon, lat, extra = {}) => ev(([lon, lat, extra]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 14, heading: null, ...extra } }), [lon, lat, extra]);

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await fix(P.A[0], P.A[1]);
  await page.waitForTimeout(800);
  // 지도에 그리는 남은 경로 선을 엿본다
  await ev(() => { const MV = window.__navi.MV, f = MV.setRemaining; MV.setRemaining = function (c) { window.__rem = c ? c.length : 0; return f.call(this, c); }; });
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  const R = await ev(() => { const r = window.__navi.S.nav.route; return { coords: r.coords, steps: r.steps.map(s => ({ at: s.at, kind: s.kind, voice: !!s.voice })) }; });
  const cum = [0];
  const hv = (a, b) => { const r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r; const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2; return 2 * 6371008.8 * Math.asin(Math.sqrt(s)); };
  for (let i = 1; i < R.coords.length; i++) cum.push(cum[i - 1] + hv(R.coords[i - 1], R.coords[i]));
  const at = d => { let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i++; const f = Math.min(1, Math.max(0, (d - cum[i]) / ((cum[i + 1] - cum[i]) || 1))); return [R.coords[i][0] + (R.coords[i + 1][0] - R.coords[i][0]) * f, R.coords[i][1] + (R.coords[i + 1][1] - R.coords[i][1]) * f]; };
  // 경로 선까지 거리(선분에 수선)
  const distToRoute = p => {
    let best = Infinity;
    const kx = Math.cos(p[1] * Math.PI / 180) * 111320, ky = 110540;
    for (let i = 0; i < R.coords.length - 1; i++) {
      const a = R.coords[i], b = R.coords[i + 1];
      const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * ky;
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t));
    }
    return best;
  };
  // 가장 긴 직진 끝의 회전(터널을 나와 바로 도는 곳으로 삼는다)
  const turns = R.steps.map((s, i) => ({ ...s, gap: i ? s.at - R.steps[i - 1].at : 0 })).filter(s => s.voice && s.kind !== 'arrive' && s.kind !== 'depart');
  const T = turns.sort((a, b) => b.gap - a.gap)[0];
  ok(T && T.gap > 600, `터널 뒤 회전: ${Math.round(T.at)}m 지점(앞 직진 ${Math.round(T.gap)}m)`);

  console.log('① 회전 230m 앞에서 위치가 끊김(터널)');
  const tunnelAt = T.at - 230;
  for (let d = 0; d <= tunnelAt; d += 25) { const p = at(d); await fix(p[0], p[1], { heading: null }); await page.waitForTimeout(20); }
  // 끊기기 직전은 실제 시간에 맞춰 시속 50km 로(추정 속도가 이 속도가 되게)
  for (let k = 1; k <= 3; k++) { const p = at(tunnelAt + k * 14); await fix(p[0], p[1]); await sleep(1000); }
  const t0 = Date.now(), d0 = await ev(() => window.__navi.S.nav.lastSt.d);
  const saidBefore = await ev(() => window.__said.length);
  const reqBefore = routeReqs.length;
  const samples = [];
  for (let k = 0; k < 14; k++) {
    await sleep(1000);
    samples.push(await ev(() => ({ p: window.__navi.MV.vehPos, d: window.__navi.S.nav.lastSt.d, est: window.__navi.S.nav.lastSt.est, stale: window.__navi.MV.vehEl.classList.contains('veh--stale'), banner: (document.querySelector('#banner') || {}).textContent || '', spd: document.querySelector('#spd').textContent, over: document.querySelector('#speed').classList.contains('over') })));
  }
  const last = samples[samples.length - 1];
  const panel = await ev(() => document.querySelector('#mpTitle').textContent + ' ' + document.querySelector('#mpDist').textContent + document.querySelector('#mpUnit').textContent);
  ok(samples.slice(2).every(s => s.est), '위치가 끊기면 추정으로 안내');
  ok(last.d - d0 > 120, `14초 동안 경로를 따라 ${Math.round(last.d - d0)}m 나아감(시속 50km 라면 약 195m, 첫 회전에서 멈춤)`);
  ok(samples.every(s => distToRoute(s.p) < 3), '차는 늘 경로 위: ' + samples.map(s => distToRoute(s.p).toFixed(1)).join(','));
  ok(/예상 위치로 안내/.test(samples[4].banner), '알림: ' + samples[4].banner);
  ok(/회전/.test(panel) && /GPS 신호를 기다리는/.test(last.banner), `회전 지점에서 멈춰 기다림(위쪽 안내는 그 회전 그대로: ${panel})`);
  ok(samples[4].stale, '추정 위치는 흐린 차로');
  ok(samples[4].spd === '50' && last.spd === '–' && samples.every(x => !x.over), `속도: 추정 중 ${samples[4].spd}(마지막 속도), 회전 앞에서 기다릴 때 ${last.spd}, 속도 경고 없음`);
  const said = (await ev(() => window.__said)).slice(saidBefore).map(x => x.text);
  ok(said.some(x => /^잠시 후 (우|좌)회전입니다/.test(x)), '터널 안에서 회전 안내: ' + said.join(' / '));
  ok(!said.some(x => /경로를 벗어나/.test(x)) && routeReqs.length === reqBefore, '다시 찾기 없음');
  await page.screenshot({ path: path.join(OUT, 'tunnel-1-coast.png') });

  console.log('② 엉뚱한 기지국 위치(정확도 800m, 1.5km 떨어짐)');
  const far = [P.A[0] + 0.012, P.A[1] - 0.009];
  for (let k = 0; k < 5; k++) { await fix(far[0], far[1], { accuracy: 800, speed: null }); await sleep(600); }
  const vp = await ev(() => window.__navi.MV.vehPos);
  const center = await ev(() => { const c = window.__navi.MV.map.getCenter(); return [c.lng, c.lat]; });
  ok(distToRoute(vp) < 3, '차가 엉뚱한 곳으로 튀지 않음');
  ok(distToRoute(center) < 150, `지도도 경로 곁에 그대로(화면 가운데가 경로에서 ${Math.round(distToRoute(center))}m)`);
  ok(routeReqs.length === reqBefore, '다시 찾기 없음');
  const rem = await ev(() => window.__rem);
  ok(rem >= 2, `남은 경로 선이 지도에 그대로(점 ${rem}개)`);

  console.log('③ 터널을 나와 회전 뒤 위치가 돌아옴');
  for (let d = T.at + 15; d <= T.at + 120; d += 15) { const p = at(d); await fix(p[0], p[1]); await sleep(300); }
  const st = await ev(() => { const s = window.__navi.S.nav.lastSt; return { on: s.on, est: s.est, d: s.d, banner: (document.querySelector('#banner') || {}).textContent || '', stale: window.__navi.MV.vehEl.classList.contains('veh--stale') }; });
  ok(st.on && !st.est && Math.abs(st.d - (T.at + 120)) < 20, `경로에 다시 맞춤(${Math.round(st.d)} / ${Math.round(T.at + 120)})`);
  ok(!/예상 위치/.test(st.banner) && !st.stale, '알림·흐린 차 해제');
  ok(routeReqs.length === reqBefore, '끝까지 다시 찾기 없음');
  await page.screenshot({ path: path.join(OUT, 'tunnel-2-back.png') });

  // ④·⑤ (v5.4) 터널을 나오자 그 회전이 공사로 막혀 반대쪽으로 감 → 회전 앞에서 기다리던 추정을 곧 끝내고 몇 초 안에 다시 찾기,
  // 고른 경로로 되돌리지 않고 가지 않은 길(회전으로 들어가는 길)은 빼고 새 경로
  const brgOf = (a, b) => { const r = Math.PI / 180, y = Math.sin((b[0] - a[0]) * r) * Math.cos(b[1] * r), x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r); return (Math.atan2(y, x) / r + 360) % 360; };
  const offPt = (p, deg, m) => { const r = Math.PI / 180; return [p[0] + Math.sin(deg * r) * m / (111320 * Math.cos(p[1] * r)), p[1] + Math.cos(deg * r) * m / 110540]; };
  const alongOf = p => {   // 경로 위 가장 가까운 곳까지 처음부터 거리
    let best = { d: Infinity, a: 0 };
    const kx = Math.cos(p[1] * Math.PI / 180) * 111320, ky = 110540;
    for (let i = 0; i < R.coords.length - 1; i++) {
      const a = R.coords[i], b = R.coords[i + 1];
      const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, d = Math.hypot(ax + dx * t, ay + dy * t);
      if (d < best.d) best = { d, a: cum[i] + (cum[i + 1] - cum[i]) * t };
    }
    return best;
  };
  const wrongWay = async label => {
    await ev(() => window.__navi.finishNav(false));
    await page.waitForFunction(() => window.__navi.S.screen === 'home');
    await fix(P.A[0], P.A[1]);
    await page.click('.chip--work');
    await page.waitForSelector('.rcard');
    await page.click('#btnStart');
    await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
    for (let d = 0; d <= T.at - 150; d += 25) { const p = at(d); await fix(p[0], p[1], { heading: null }); await page.waitForTimeout(20); }
    for (let k = 1; k <= 3; k++) { const p = at(T.at - 150 + k * 14); await fix(p[0], p[1]); await sleep(1000); }
    await sleep(10000);   // 터널: 추정이 회전 지점에 닿아 기다림
    const held = await ev(() => { const s = window.__navi.S.nav.lastSt; return { est: s.est, frozen: s.frozen, d: s.d }; });
    ok(held.est && held.frozen && Math.abs(held.d - T.at) < 3, `${label}: 터널 안 추정이 회전 지점에서 기다림(${Math.round(held.d)} / ${Math.round(T.at)})`);
    const said0 = await ev(() => window.__said.length), log0 = mopt.log.length, req0 = routeReqs.length;
    const away = (brgOf(at(T.at), at(T.at + 40)) + 180) % 360;   // 안내한 회전과 반대쪽
    const t1 = Date.now();
    let tOff = null;
    for (let k = 1; k <= 14; k++) {
      const p = offPt(at(T.at), away, 15 + k * 8);
      await fix(p[0], p[1], { speed: 8, heading: away });
      if (tOff == null && (await ev(() => window.__said.some(x => /경로를 벗어나/.test(x.text))))) tOff = Date.now();
      if (await ev(() => window.__navi.S.nav.rr >= 1)) break;
      await sleep(1000);
    }
    await page.waitForFunction(() => window.__navi.S.nav.rr >= 1, null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const said = (await ev(() => window.__said)).slice(said0).map(x => x.text);
    const vlog = mopt.log.slice(log0).filter(x => /^valhalla-exclude /.test(x)).map(x => JSON.parse(x.slice(17)));
    const urls = routeReqs.slice(req0).map(u => JSON.parse(new URL(u).searchParams.get('json')));
    const st = await ev(() => { const n = window.__navi.S.nav; return { follow: !!n.follow, avoid: (n.avoid || []).length, toast: document.getElementById('toast').textContent }; });
    return { secs: tOff ? (tOff - t1) / 1000 : null, said, vlog, urls, st };
  };
  console.log('④ 터널을 나오자 회전이 막혀 반대쪽으로(v5.4)');
  const w1 = await wrongWay('④');
  ok(w1.secs != null && w1.secs <= 5, `GPS 가 돌아와 ${w1.secs}초 만에 ‘경로를 벗어나 다시 탐색합니다’`);
  const ex = w1.urls.length && w1.urls[0].exclude_locations;
  const exA = ex && ex.length === 1 ? alongOf([ex[0].lon, ex[0].lat]) : null;
  ok(exA && exA.d < 3 && Math.abs(exA.a - (T.at + 30)) < 6, `다시 찾을 때 가지 않은 길(회전으로 들어가는 길 ${exA ? Math.round(exA.a - T.at) : '?'}m 지점)을 뺌`);
  ok(w1.urls.length === 1 && !w1.urls[0].locations.some(l => l.type === 'through') && !w1.st.follow, '고른 경로로 되돌리지 않고(지나는 점 없음) 새로 찾음');
  ok(w1.said.includes('새 경로로 안내합니다') && !w1.said.some(x => /원래 경로로 돌아가/.test(x)), '음성: ' + w1.said.join(' / '));
  ok(w1.st.toast === '가지 않은 길은 빼고 새 경로로 안내합니다' && w1.st.avoid === 1, '알림: ' + w1.st.toast);
  await page.screenshot({ path: path.join(OUT, 'tunnel-3-wrongway.png') });

  console.log('⑤ 빼고 찾다가 서버가 길을 못 찾으면(442) 빼지 않고 한 번 더');
  mopt.excludeFail = true;
  const w2 = await wrongWay('⑤');
  mopt.excludeFail = false;
  ok(w2.urls.length === 2 && w2.urls[0].exclude_locations && !w2.urls[1].exclude_locations, `요청 2번: 빼고(442) → 빼지 않고 (${w2.urls.map(u => (u.exclude_locations ? '뺌' : '그대로')).join(', ')})`);
  ok(w2.said.includes('새 경로로 안내합니다'), '그래도 새 경로로 안내');

  // ⑥ (v5.5) 터널 뒤 첫 안내: 경로 위 터널(trace_attributes) → 터널 입구 앞에서 ‘터널 지난 후 200미터 지나 …하세요’,
  // 터널 안(GPS 끊김)에서는 거리 안내 없이 출구 앞에서 한 번 더, 안내 칸에 ‘터널 지나 200m’, 출구 뒤 GPS 가 돌아오면 ‘잠시 후’
  console.log('⑥ 터널 뒤 첫 안내(v5.5)');
  mopt.tunnels = [[T.at - 650, T.at - 200, '가온로']];
  const tl0 = mopt.log.length;
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  await fix(P.A[0], P.A[1]);
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim && (window.__navi.S.nav.route.tunnels || []).length === 1, null, { timeout: 10000 });
  const tq = mopt.log.slice(tl0).filter(x => /^trace_attributes /.test(x));
  ok(tq.length === 1 && /^trace_attributes POST text\/plain;charset=UTF-8 edge_walk edge\.tunnel/.test(tq[0]), '터널 위치 묻기(한 번, 글로 보낸 POST): ' + tq[0]);
  const tun = await ev(() => { const r = window.__navi.S.nav.route; return { tl: r.tunnels, tags: r.steps.filter(s => s.tun).map(s => ({ at: s.at, gap: s.tun.gap })) }; });
  ok(tun.tl.length === 1 && Math.abs(tun.tl[0].s - (T.at - 650)) <= 2 && Math.abs(tun.tl[0].e - (T.at - 200)) <= 2 && tun.tags.length === 1 && Math.abs(tun.tags[0].at - T.at) < 1 && Math.abs(tun.tags[0].gap - 200) <= 2,
    `경로 위 터널 ${Math.round(tun.tl[0].s)}~${Math.round(tun.tl[0].e)}m, 터널 뒤 첫 안내 ${tun.tags.map(x => Math.round(x.at) + 'm(출구에서 ' + Math.round(x.gap) + 'm)')}`);
  const V = 25;   // 시속 90km
  const hdAt = d => brgOf(at(d - 10), at(d + 10));
  for (let d = 0; d <= T.at - 1150; d += 50) { const p = at(d); await fix(p[0], p[1], { heading: null, speed: V }); await page.waitForTimeout(15); }
  const s0 = await ev(() => window.__said.length);
  for (let d = T.at - 1150 + V; d < T.at - 650; d += V) { const p = at(d); await fix(p[0], p[1], { speed: V, heading: hdAt(d) }); await sleep(1000); }
  const pre = (await ev(() => window.__said)).slice(s0).map(x => x.text);
  const TT = /^터널 지난 후 200미터 지나 .*(우|좌)회전하세요$/;
  ok(pre.filter(x => TT.test(x)).length === 1, '터널 입구 앞: ' + pre.join(' / '));
  const sub1 = await ev(() => document.getElementById('mpSub').textContent);
  ok(/^터널 지나 200m/.test(sub1), '안내 칸: ' + sub1);
  // 터널 안 18초(450m): 위치 없음 → 추정, 출구 앞에서 한 번 더, 거리 안내 없음
  const s1 = await ev(() => window.__said.length);
  await sleep(9000);
  const subIn = await ev(() => document.getElementById('mpSub').textContent);
  await page.screenshot({ path: path.join(OUT, 'tunnel-4-inside.png') });
  await sleep(9000);
  const inside = (await ev(() => window.__said)).slice(s1).map(x => x.text);
  ok(inside.filter(x => TT.test(x)).length === 1 && !inside.some(x => /미터 앞|잠시 후/.test(x)), '터널 안: ' + inside.join(' / '));
  ok(/^터널 지나 200m/.test(subIn), '터널 안 안내 칸: ' + subIn);
  // 출구를 지나 2초 뒤 GPS 가 돌아옴 → ‘잠시 후’
  const s2 = await ev(() => window.__said.length);
  for (let d = T.at - 150; d < T.at - 60; d += V) { const p = at(d); await fix(p[0], p[1], { speed: V, heading: hdAt(d) }); await sleep(1000); }
  const outSaid = (await ev(() => window.__said)).slice(s2).map(x => x.text);
  ok(outSaid.some(x => /^잠시 후 (우|좌)회전입니다/.test(x)) && !outSaid.some(x => TT.test(x)), '출구 뒤: ' + outSaid.join(' / '));
  const sub2 = await ev(() => document.getElementById('mpSub').textContent);
  ok(!/터널 지나/.test(sub2), '출구 뒤 안내 칸은 보통대로: ' + sub2);
  await page.screenshot({ path: path.join(OUT, 'tunnel-4-after.png') });
  mopt.tunnels = null;

  ok(!errors.length, '오류 없음' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
  console.log(`\ne2e-tunnel: ${n}개 통과`);
})().catch(e => { console.error(e); process.exit(1); });
