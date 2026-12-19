// 지도에 막힌 길(v6.1) 시험(가짜 네트워크): node test/e2e-splice.js
// 기록(우선 경로)은 종로 → 안쪽 길(가상) → 율곡로로 지나갔지만, 가짜 지도에서는 안쪽 길이 입구 40 m 에서 막혀 있어
// 가짜 서버는 지나는 점이 있으면 그 앞에서 유턴해 멀리 돌아 율곡로 쪽에서 안쪽 길로 내려왔다가 다시 유턴해 나오는 길을 준다
//  ① 첫 화면의 우선 경로 칩 → 경로는 막힌 구간을 기록한 길로 이어(유턴·돌아가는 길 없이) 기록 그대로, 카드·풀이 글
//  ② 같은 곳으로 길 찾기(우선 경로를 맨 먼저) → 같은 이은 길이 맨 위·고름
//  ③ 그 길로 실제 안내 → 기록대로 달리면 경로를 다시 찾지 않고(벗어나지 않음) 도착, ‘유턴’ 말은 없음
//  ④ 고른 경로(보통 길)로 되돌아가기는 잇지 않음 — 서버가 준 길이라 막힌 곳이 없다(13-nav, splice: !own)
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
const P = F.P, GT = F.GATE;
const enc = c => G.encodePolyline(c, 5);
const TRACK = GT.track, TLEN = G.lineLen(TRACK);
const INNER = [GT.X, GT.Y];                       // 막힌 안쪽 길

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const mlog = await mock.install(context, { gate: true });
  const vreq = [];
  await context.route(/valhalla1\.openstreetmap\.de\/route/, async r => {
    vreq.push(JSON.parse(new URL(r.request().url()).searchParams.get('json')));
    try { await r.fallback(); } catch (e) { /* 그사이 그만둔 요청 */ }
  });
  const G0 = { lat: P.G[1], lon: P.G[0] }, A0 = { lat: P.A[1], lon: P.A[0] };
  const seed = {
    settings: { theme: 'day', fullscreen: false },
    home: { name: '우리집', addr: '서울 중구 세종대로', ...A0 },
    work: { name: '대학로 사무실', addr: '서울 종로구 대학로 101', ...G0 },
    froutes: [{ id: 'g1', name: '안쪽 길로', from: { name: '집', ...A0 }, dest: { name: '대학로 사무실', ...G0 }, track: enc(TRACK), len: Math.round(TLEN), roads: ['세종대로', '종로'], mode: 'car', ts: Date.now() - 5 * 86400000, n: 2, pri: true }],
  };
  await context.addInitScript(s => {
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('gilnavi.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } } catch (e) { /* 무시 */ }
  }, seed);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/status of (400|500)/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const fix = (lon, lat, extra = {}) => ev(([lon, lat, extra]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 10, heading: null, ...extra } }), [lon, lat, extra]);
  const shot = async name => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, `splice-${name}.png`) }); };
  const idle = () => page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length > 0 && !t.favWait; }, null, { timeout: 20000 });
  const home = async () => { await page.click('#plan .icon-btn[aria-label="뒤로"]'); await page.waitForFunction(() => window.__navi.S.screen === 'home'); };
  // 고른 경로: 유턴·막힌 안쪽 길을 지나는 비율·거리·안내 단계
  const info = () => ev(([inner]) => {
    const N = window.__navi, t = N.S.trip, r = t.routes[t.sel];
    return { follow: r.follow, spliced: !!r.spliced, dist: Math.round(r.distance), fav: r.fav ? r.fav.name : '', tags: (r.tags || []).join(),
      uturn: r.steps.filter(s => s.kind === 'uturn' || (s.kind === 'turn' && Math.abs(s.angle || 0) >= 160)).length,
      steps: r.steps.filter(s => s.voice).map(s => `${s.kind}${s.mod ? '/' + s.mod : ''}:${s.name}`),
      trk: r.steps.filter(s => s.trk).map(s => `${s.kind}:${s.name}`) };
  }, [INNER]);
  const innerCov = coords => G.coverage(INNER, coords).share;

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await fix(P.A[0], P.A[1], { speed: 0 });
  await page.waitForTimeout(400);

  console.log('① 우선 경로 칩 → 막힌 곳은 기록한 길로');
  await page.click('.chip--route');
  await idle();
  let I = await info();
  const coords = await ev(() => { const t = window.__navi.S.trip; return t.routes[t.sel].coords; });
  ok(vreq.length >= 1 && mlog.some(l => /valhalla-gate inside/.test(l)), `서버에는 지나는 점을 찍어 물음(${vreq.length}번) — 막힌 곳 너머의 점이라 헤매는 길을 받음`);
  ok(I.spliced && I.follow.cut === 1 && I.follow.cutLen > 30 && I.follow.cutLen < 400, `막힌 1곳(${I.follow.cutLen} m)을 기록한 길로 이음`);
  ok(I.uturn === 0, '유턴 없음: ' + I.steps.join(' '));
  ok(Math.abs(I.dist - TLEN) < 60, `거리 = 기록 ${Math.round(TLEN)} m ≈ ${I.dist} m (헤매는 길은 ${Math.round(G.lineLen(G.decodePolyline(F.gateTrips().inside.legs[0].shape, 6)))} m)`);
  ok(innerCov(coords) > 0.97 && G.coverage(TRACK, coords).share > 0.97, `막힌 안쪽 길·기록 전체를 그대로 지남(${G.coverage(TRACK, coords).share.toFixed(2)})`);
  ok(I.steps.join(' ') === 'turn/right:종로 turn/left:정문길 turn/right:율곡로 turn/right:대학로 arrive:', '안내: ' + I.steps.join(' '));
  ok(I.trk.join() === 'continue:기록한 길,turn:정문길', '이은 곳: 첫머리 ‘기록한 길’(말하지 않는 단계)·안쪽 길로 도는 곳은 서버 길의 이름으로: ' + I.trk.join());
  const card = (await page.textContent('.rcard >> nth=0')).replace(/\s+/g, ' ');
  ok(/즐겨찾는 경로 그대로 · 지도에 막힌 1곳은 기록한 길로/.test(card), '카드: ' + card.slice(card.indexOf('즐겨찾는')));
  const note = await page.textContent('#plan .note, .sheet .note').catch(() => '');
  ok(/지도에서 막혀 있거나 없는 길 1곳\(\d+m\)은 경로 서버가 지나가지 못해 기록한 길을 그대로 이어 안내합니다/.test(note), '풀이 글: ' + note.slice(0, 70));
  await shot('fav');
  await home();

  console.log('② 같은 곳으로 길 찾기 → 우선 경로(이은 길)가 맨 위');
  const k0 = vreq.length;
  await page.click('.chip--work');
  await idle();
  I = await info();
  ok(vreq[k0] && vreq[k0].locations.some(l => l.type === 'through'), '첫 요청은 우선 경로를 따라가는 요청');
  ok(I.fav === '안쪽 길로' && /pri/.test(I.tags) && I.spliced && I.follow.cut === 1 && I.uturn === 0, `맨 위·고름: ★${I.fav} [${I.tags}] 이은 곳 ${I.follow.cut}`);
  ok(/지도에 막힌 1곳은 기록한 길로/.test(await page.textContent('.rcard >> nth=0')), '카드에도 표시');
  await shot('pri');

  console.log('③ 그 길로 실제 안내 → 기록대로 달리면 다시 찾지 않고 도착');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  const k1 = vreq.length;
  // 기록한 길을 따라 20 m 마다(막힌 안쪽 길을 지나서)
  const cum = G.cumDist(TRACK), total = cum[cum.length - 1];
  for (let d = 0; d <= total; d += 20) {
    const p = G.pointAt(TRACK, cum, d), hd = p.brg;
    await fix(p.p[0], p.p[1], { speed: 9, heading: hd });
    await page.waitForTimeout(15);
  }
  await fix(P.G[0], P.G[1], { speed: 0 });
  await page.waitForFunction(() => !window.__navi.S.nav, null, { timeout: 15000 });
  ok(vreq.length === k1, `달리는 동안 경로를 다시 찾지 않음(요청 ${vreq.length - k1}번)`);
  const said = await ev(() => window.__said.join(' | '));
  ok(!/유턴/.test(said) && /정문길로 좌회전/.test(said) && /율곡로로 우회전/.test(said), '말: ' + said.slice(0, 160));
  const trip = await ev(() => { const L = window.__navi.store.trips; return L[L.length - 1]; });
  ok(trip.arrived && !trip.rr, `도착 기록(다시 찾음 ${trip.rr || 0}번)`);

  console.log('④ 고른 경로로 되돌아가기는 잇지 않음');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'js', '13-nav.js'), 'utf8');
  ok(/rounds: 1, splice: !own/.test(src), '되돌아갈 길이 고른 경로면 splice: false');

  ok(errors.length === 0, '오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`e2e-splice: ${n}개 확인 통과`);
})().catch(e => { console.error(e); process.exit(1); });
