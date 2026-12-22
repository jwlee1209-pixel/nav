// 단지 안쪽 길로 나가는 우선 경로(v6.2) 시험(가짜 경로 서버 test/gridmap.js): node test/e2e-campus.js
// 가상의 단지: 사무동 주차장 → 안쪽 길(지도에 없음) → 북문(차단기) → 큰길. 서버가 아는 문은 남쪽 정문뿐이라 늘 바깥으로 도는 길을 준다.
// 전체 28 km — 서로 다른 부분이 전체의 7%가 안 되어 v6.1 은 우선 경로를 찾아 놓고도 ‘같은 길’이라며 버리고 바깥으로 도는 보통 길에 표시만 붙였다
//  ① 보통 길 안내로 떠나 안쪽 길로 달림 → 기록에 안쪽 길이 그대로(곁의 바깥 길로 끌려가지 않음)
//  ② 그 기록을 우선 경로로 등록 → 같은 자리에서 다시 길 찾기 → 맨 위·고른 길이 안쪽 길 그대로, 보통 길은 따로 남음
//  ③ 그 길로 안내 → 다시 찾지 않고 도착, 터널은 서버가 준 조각만 물음
//  ④ 120 m 떨어진 주차장에서 떠나도 안쪽 길로, 기록과 80 m 다른 안쪽 길로 가도 다시 찾지 않음(점선)
//  ⑤ 정문으로 나가 버리면 단지로 되돌리지 않고 바깥 길로 이어서 우선 경로에 합류
//  ⑥ 거꾸로(집 → 회사)도 북문으로 들어와 기록한 자리에서 끝
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), assert = require('assert');
const mock = require('./mocknet');
const { campus } = require('./gridmap');
const Z = require('./load')(['01-geo', '00-util']);
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const FILE = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓', m); };
const M = campus({ W: 700, H: 620, park: [300, 250], gateX: 420, inner: [[300, 250], [300, 400], [420, 400], [420, 620]], far: 26000 });
const REC = M.record, INNER = M.line(M.inner), RL = Z.lineLen(REC);
const cov = (a, b, tol = 25) => Z.coverage(a, b, tol, 10).share;

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: M.office[1], longitude: M.office[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await mock.install(context);
  const reqs = [], traces = [];
  await context.route(/valhalla1\.openstreetmap\.de\/route/, r => {
    const q = JSON.parse(new URL(r.request().url()).searchParams.get('json'));
    reqs.push(q);
    const a = M.answer(q);
    r.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.body) }).catch(() => {});
  });
  // 터널 물음(edge_walk): 서버가 아는 길에서 12 m 넘게 벗어난 점이 있으면 실제 서버처럼 400
  const open = M.roads.filter(r => !r.closed).map(r => M.line(r.pts));
  await context.route(/valhalla1\.openstreetmap\.de\/trace_attributes/, r => {
    const pts = Z.decodePolyline(JSON.parse(r.request().postData()).encoded_polyline, 6);
    const good = pts.every(p => open.some(l => Z.nearestOnLine(l, p).d < 12));
    traces.push(good);
    r.fulfill(good ? { contentType: 'application/json', body: JSON.stringify({ edges: [] }) } : { status: 400, contentType: 'application/json', body: '{"error_code":443,"error":"Exact route match algorithm failed to find path"}' }).catch(() => {});
  });
  await context.addInitScript(([O, H]) => {
    // 시계를 앞으로 돌릴 수 있게(위치 하나에 몇 초씩 — 안내 엔진의 ‘몇 초 넘게’ 판단이 실제처럼 돌게)
    const now = Date.now.bind(Date); let skip = 0; Date.now = () => now() + skip; window.__skip = ms => { skip += ms; };
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    try {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false, traffic: false, trafficEta: false },
          home: { name: '우리집', addr: '가상구 마을길', lat: H[1], lon: H[0] }, work: { name: '가상 사무동', addr: '가상구 정문길', lat: O[1], lon: O[0] }, trips: [] }));
      }
    } catch (e) { /* 무시 */ }
  }, [M.office, M.home]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/status of 400/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const shot = async name => { await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, `campus-${name}.png`) }); };
  const at = async (p, extra = {}) => ev(([p, extra]) => window.__navi.onPos({ coords: { longitude: p[0], latitude: p[1], accuracy: 8, speed: 0, heading: null, ...extra } }), [p, extra]);
  const idle = () => page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length > 0 && !t.favWait; }, null, { timeout: 30000 });
  const sel = () => ev(() => { const t = window.__navi.S.trip, r = t.routes[t.sel]; return { coords: r.coords, dist: r.distance, fav: r.fav && r.fav.name, tags: (r.tags || []).join(), follow: r.follow || null, n: t.routes.length, k: t.sel,
    all: t.routes.map(x => ({ d: Math.round(x.distance), fav: !!x.fav, tags: (x.tags || []).join() })), steps: r.steps.filter(s => s.voice).map(s => `${s.kind}${s.mod ? '/' + s.mod : ''}:${s.name}`) }; });
  // 선을 따라 달린다: 단지 둘레(처음 2 km)는 12 m 마다 시속 20 km, 그 뒤로는 110 m 마다 시속 90 km. GPS 는 4 m 쯤 흔들린다
  const drive = async (line, { from = 0, to = Infinity, slow = 2000, stopIf = null } = {}) => ev(async ([line, from, to, slow]) => {
    const R = Math.PI / 180, K = 111195, kx = K * Math.cos(line[0][1] * R), cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot((line[i][0] - line[i - 1][0]) * kx, (line[i][1] - line[i - 1][1]) * K));
    const T = Math.min(to, cum[cum.length - 1]);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let i = 0;
    for (let d = from; ; ) {
      while (i < line.length - 2 && cum[i + 1] <= d) i++;
      const f = Math.min(1, (d - cum[i]) / ((cum[i + 1] - cum[i]) || 1)), a = line[i], b = line[i + 1];
      const hd = (Math.atan2((b[0] - a[0]) * kx, (b[1] - a[1]) * K) / R + 360) % 360, near = d < slow || T - d < 700, v = near ? 5.6 : 25, step = near ? 12 : 110;
      const g = 4 * (rnd() - 0.5) * 2, h = 4 * (rnd() - 0.5) * 2;
      window.__navi.onPos({ coords: { longitude: a[0] + (b[0] - a[0]) * f + g / kx, latitude: a[1] + (b[1] - a[1]) * f + h / K, accuracy: 6, speed: v, heading: hd } });
      window.__skip(step / v * 1000);
      await new Promise(r => setTimeout(r, near ? 12 : 4));
      if (!window.__navi.S.nav || d >= T) break;
      d = Math.min(T, d + step);
    }
  }, [line, from, to, slow]);
  const arrive = async p => { for (let k = 0; k < 4; k++) { await at(p, { speed: 0 }); await ev(() => window.__skip(2000)); } await page.waitForFunction(() => !window.__navi.S.nav, null, { timeout: 15000 }); };
  const rr = () => ev(() => { const L = window.__navi.store.trips; return L[L.length - 1].rr || 0; });

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await at(M.office);
  await page.waitForTimeout(400);

  console.log('① 보통 길 안내로 떠나 안쪽 길로 달림 → 기록');
  await page.click('.chip--home');
  await idle();
  let I = await sel();
  ok(cov(INNER, I.coords) < 0.4 && !I.fav, `보통 길은 정문으로 나가 바깥으로 돈다(${Math.round(I.dist)} m, 안쪽 길 ${(cov(INNER, I.coords) * 100).toFixed(0)}%)`);
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  await drive(REC);
  await arrive(M.home);
  const trip = await ev(() => { const L = window.__navi.store.trips, t = L[L.length - 1]; return { t, line: window.__navi.ARCH.byId.get(t.id).line }; });
  const trk = Z.decodePolyline(trip.line, 5);
  ok(trip.t.arrived && trip.t.rr >= 1, `도착(달리는 동안 경로를 ${trip.t.rr}번 다시 찾음 — 안쪽 길은 서버가 모른다)`);
  ok(cov(INNER, trk, 12) > 0.97, `기록에 안쪽 길이 그대로: 12 m 안 ${(cov(INNER, trk, 12) * 100).toFixed(0)}%`);
  ok(cov(trk, REC, 15) > 0.99 && Math.abs(Z.lineLen(trk) - RL) / RL < 0.01, `기록이 바깥 길로 끌려간 곳 없음(${Math.round(Z.lineLen(trk))} m ≈ 실제 ${Math.round(RL)} m)`);

  console.log('② 우선 경로로 등록 → 다시 회사에서 길 찾기');
  await page.click('#tab-trips');
  await page.click('#tripList .item--trip');
  await page.click('#btnFavTrip');
  await page.waitForSelector('#pfName');
  await page.fill('#pfName', '북문으로 퇴근');
  await page.check('#pfPri');
  await page.click('#pfSave');
  await page.waitForFunction(() => window.__navi.store.froutes.length === 1 && window.__navi.store.froutes[0].pri);
  await page.goBack();
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  await at(M.office);
  reqs.length = 0;
  await page.click('.chip--home');
  await idle();
  I = await sel();
  ok(I.k === 0 && I.fav === '북문으로 퇴근' && /pri/.test(I.tags), `맨 위·고른 길: ★${I.fav} [${I.tags}]`);
  ok(cov(INNER, I.coords, 15) > 0.97 && cov(REC, I.coords) > 0.98, `안쪽 길 ${(cov(INNER, I.coords, 15) * 100).toFixed(0)}%·기록 전체 ${(cov(REC, I.coords) * 100).toFixed(0)}% 그대로`);
  ok(Math.abs(I.dist - RL) < 120, `거리 ${Math.round(I.dist)} m ≈ 기록 ${Math.round(RL)} m`);
  const around = I.all.filter(x => !x.fav);
  ok(around.length >= 1 && Math.abs(around[0].d - I.dist) / I.dist < 0.07, `바깥으로 도는 보통 길은 따로 남음(${around.map(x => x.d + ' m').join(', ')} — 차이가 7% 안이라 예전에는 우선 경로 대신 이 길이 나왔다)`);
  ok(I.follow && I.follow.cut === 1 && I.follow.cutLen > 400 && I.follow.cutLen < 900, `기록한 길로 이은 곳 ${I.follow.cut}곳 ${I.follow.cutLen} m`);
  ok(I.steps.filter(s => /^turn/.test(s)).length >= 3 && I.steps.some(s => /북로/.test(s)), '안내: ' + I.steps.join(' '));
  const card = (await page.textContent('.rcard >> nth=0')).replace(/\s+/g, ' ');
  ok(/우선 경로/.test(card) && /기록한 길로/.test(card), '카드: ' + card.slice(card.indexOf('즐겨찾는')));
  await shot('1-pri');

  console.log('③ 그 길로 안내 → 다시 찾지 않고 도착');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  await page.waitForTimeout(300);
  let k0 = reqs.length;
  await ev(() => { window.__said = []; });
  await drive(REC, { to: 500 });
  await shot('2-guide');
  await drive(REC, { from: 500 });
  await arrive(M.home);
  ok(reqs.length === k0 && (await rr()) === 0, `다시 찾기 ${await rr()}번(요청 ${reqs.length - k0}번)`);
  const said = await ev(() => window.__said.join(' | '));
  ok(!/벗어나|유턴/.test(said) && /우회전/.test(said), '말: ' + said.slice(0, 120));
  ok(traces.length >= 1 && traces.every(Boolean), `터널은 서버가 준 조각만 물음(${traces.length}번, 모두 받아들임)`);
  const roads = await ev(() => { const L = window.__navi.store.trips; return L[L.length - 1].roads; });
  ok(!roads.includes('기록한 길') && roads.includes('큰길'), '지난 도로에 ‘기록한 길’은 없음: ' + roads.join(' → '));

  console.log('④ 다른 주차장에서 떠나 기록과 다른 안쪽 길로');
  const lot = M.ll([180, 250]);
  await at(lot);
  await page.click('.chip--route');
  await idle();
  I = await sel();
  ok(cov(INNER, I.coords, 15) > 0.97 && Z.hav(I.coords[0], lot) < 5, `120 m 떨어진 주차장에서도 안쪽 길로(${Math.round(I.dist)} m, 이은 곳 ${I.follow.cut})`);
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  k0 = reqs.length;
  // 기록보다 서쪽 80 m 다른 안쪽 길(180 → 220, y 480 까지)로 가서 북문 앞에서 만남
  const other = M.line([[180, 250], [220, 250], [220, 480], [420, 480], [420, 620], [700, 620], [700, 3000]]);
  await drive(other, { to: 230 });
  const st = await ev(() => { const N = window.__navi.S.nav, s = N.lastSt; return { near: s.near, on: s.on, off: Math.round(s.off), link: !!s.link, d: Math.round(s.d) }; });
  ok(!st.on && st.near && st.link && st.off > 40, `기록한 길에서 ${st.off} m 떨어진 안쪽 길: 벗어난 것으로 보지 않고 점선`);
  await shot('3-other');
  await drive(other, { from: 230, slow: 5000 });
  ok(reqs.length === k0, `북문까지 다시 찾지 않음(요청 ${reqs.length - k0}번)`);
  ok(await ev(() => window.__navi.S.nav.lastSt.on), '북문을 나와서는 경로 위');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('⑤ 정문으로 나가 버림');
  await at(M.office);
  await page.click('.chip--route');
  await idle();
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  k0 = reqs.length;
  const south = M.line([[300, 250], [300, 0], [700, 0], [700, 620], [700, 4000]]);
  await drive(south, { to: 420, slow: 9000 });
  await page.waitForFunction(k => window.__navi.S.nav && window.__navi.S.nav.rr > 0, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  const R5 = await ev(() => { const N = window.__navi.S.nav; return { coords: N.route.coords, rr: N.rr, follow: !!N.follow }; });
  ok(reqs.length > k0 && cov(INNER, R5.coords, 20) < 0.3, `새 경로는 단지로 되돌리지 않음(다시 찾기 ${R5.rr}번, 안쪽 길 ${(cov(INNER, R5.coords, 20) * 100).toFixed(0)}%)`);
  ok(R5.follow && cov(Z.sliceLine(REC, Z.cumDist(REC), 1500, RL), R5.coords) > 0.98, '그 뒤는 우선 경로 그대로');
  const q5 = reqs[reqs.length - 1].locations.slice(1, -1).filter(l => INNER.some((_, i) => i && Z.nearestOnLine(INNER, [l.lon, l.lat]).d < 40));
  ok(!q5.length, '막힌 안쪽 길에는 지나는 점을 찍지 않음');
  await drive(south, { from: 420, slow: 9000 });
  ok(await ev(() => window.__navi.S.nav.lastSt.on), '바깥 길로 돌아 합류한 뒤 경로 위');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('⑥ 거꾸로: 집 → 회사');
  const back = REC.slice().reverse();
  await ev(([line, O, H]) => { const N = window.__navi; N.store.froutes.push({ id: 'in1', name: '북문으로 출근', from: { name: '집', lat: H[1], lon: H[0] }, dest: { name: '회사', lat: O[1], lon: O[0] }, track: line, len: 27000, roads: ['큰길'], mode: 'car', ts: Date.now(), n: 0, pri: true }); }, [Z.encodePolyline(back, 5), M.office, M.home]);
  await at(M.home);
  await page.click('.chip--work');
  await idle();
  I = await sel();
  ok(I.fav === '북문으로 출근' && cov(INNER.slice().reverse(), I.coords, 15) > 0.97, `출근길도 북문으로(${Math.round(I.dist)} m, 이은 곳 ${I.follow.cut})`);
  ok(Z.hav(I.coords[I.coords.length - 1], M.office) < 15, '기록한 자리에서 끝남');
  await shot('4-in');

  ok(errors.length === 0, '오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`e2e-campus: ${n}개 확인 통과`);
})().catch(e => { console.error(e); process.exit(1); });
