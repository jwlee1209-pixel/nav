// 주행 기록 보관(v6.0) 시험(가짜 네트워크): node test/e2e-archive.js
//  ① 예전 판 자료 옮기기: 기본 자료의 기록 300건(셋은 id 없음)·localStorage 지나간 길 80건 → 보관함(IndexedDB) 300건·길 80건, 예전 칸 지움
//  ② 주행 기록 탭: 요약(몇 번·몇 km·언제부터)·100건씩 더 보기·320px 화면
//  ③ 실제 안내 주행 → 기본 자료는 최근 300건, 보관함은 301건(모두)·지나간 길 81건, 다시 열어도 그대로, 설정의 ‘주행 기록 보관’
//  ④ 안내 중 앱이 닫힘(pagehide 에 적어 둠) → 다시 열면 ‘앱이 닫혀 끝남’ 기록, 방금 적힌 것(다른 창이 달리는 중일 수 있음)은 두고 봄
//  ⑤ 기록만 하며 달리기: 시작·칩·끝내기·기록 보기·짧으면 안 남김·10분 멈춤·15분 끊김·안내를 시작하면 그때까지 한 건·달리는 중 적어 둠
//  ⑥ 백업 파일에 모든 기록·길 → 새 기기에서 불러오기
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
const P = F.P;
const G2len = s => G.lineLen(G.decodePolyline(s, 5));

// 예전 판(v5.9) 자료: 2년 가까이 쌓인 기록 300건과 최근 80건의 지나간 길
const DAY = 86400000;
const NOW = Date.now();
const oldTrips = [], oldTracks = {};
const line = G.encodePolyline([P.A, P.B, P.C, P.D], 5);
for (let i = 0; i < 300; i++) {
  const ts = NOW - (650 - i * 2) * DAY;
  const t = { ts, end: ts + 900000, pred: 800, act: 900, dist: 3000 + i, rr: 0, arrived: true, mode: 'car', len: 3000 + i,
    from: { name: '집', lat: P.A[1], lon: P.A[0] }, dest: { name: i % 2 ? '회사' : '종로 서점', lat: P.D[1], lon: P.D[0] }, roads: ['세종대로', '종로'] };
  if (i % 100 !== 7) t.id = 'old' + i;          // v2.3 전 기록처럼 id 없는 것 셋
  oldTrips.push(t);
  if (i >= 220) oldTracks[t.id] = line;
}

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const newCtx = async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul', acceptDownloads: true });
    await mock.install(c);
    await c.addInitScript(() => {
      window.idb = () => new Promise(res => { const r = indexedDB.open('gilnavi', 1); r.onsuccess = () => { const q = r.result.transaction('trips').objectStore('trips').getAllKeys(); q.onsuccess = () => { res(q.result); r.result.close(); }; q.onerror = () => res([]); }; r.onerror = () => res([]); });
      if (window.speechSynthesis) { speechSynthesis.speak = () => {}; speechSynthesis.cancel = () => {}; }
      // 화면 꺼짐 방지: 켜짐/꺼짐을 지켜본다
      window.__wake = false;
      try { Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wake = true; const l = new EventTarget(); l.release = async () => { window.__wake = false; }; return l; } } }); } catch (e) { /* 무시 */ }
    });
    return c;
  };
  const context = await newCtx();
  const errors = [];
  const watch = pg => { pg.on('pageerror', e => errors.push('pageerror: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text().slice(0, 200)); }); };
  let page = await context.newPage();
  watch(page);
  await page.addInitScript(([A, G2, trips, tracks]) => {
    try {
      if (!localStorage.getItem('gilnavi.v1')) {
        localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false },
          home: { name: '우리집', addr: '서울 중구 세종대로', lat: A[1], lon: A[0] }, work: { name: '대학로 사무실', addr: '서울 종로구 대학로 101', lat: G2[1], lon: G2[0] }, trips }));
        localStorage.setItem('gilnavi.tracks.v1', JSON.stringify(tracks));
      }
    } catch (e) { /* 무시 */ }
  }, [P.A, P.G, oldTrips, oldTracks]);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const shot = async name => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, `arch-${name}.png`) }); };
  const fix = (lon, lat, extra = {}) => ev(([lon, lat, extra]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 12, heading: null, ...extra } }), [lon, lat, extra]);
  const dismiss = async (yes = true) => { await page.waitForSelector('#dialog:not([hidden]) .dialog__btns'); await page.click(yes ? '#dialog .btn--primary, #dialog .btn--danger' : '#dialog .dialog__btns .btn:not(.btn--primary):not(.btn--danger)'); };
  const ready = () => page.waitForFunction(() => window.__navi && window.__navi.ARCH.ready, null, { timeout: 15000 });
  const boot = async () => { await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 }); await ready(); };
  // 경로를 따라 위치를 넣는다(from~to: 경로 위 거리 m)
  const drive = async (from, to, step = 25) => {
    const coords = await ev(() => window.__navi.S.nav.route.coords);
    const cum = [0];
    for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + G.hav(coords[i - 1], coords[i]));
    const at = d => { let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i++; const f = Math.min(1, Math.max(0, (d - cum[i]) / ((cum[i + 1] - cum[i]) || 1))); return [coords[i][0] + (coords[i + 1][0] - coords[i][0]) * f, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * f]; };
    const total = cum[cum.length - 1];
    for (let d = from; d <= Math.min(to, total); d += step) { const p = at(d); await fix(p[0], p[1]); await page.waitForTimeout(20); }
    return total;
  };
  // 곧은 길로 걷거나 달리기(안내 없이): a → b, 25 m 마다
  const roll = async (a, b, step = 25, extra = {}) => {
    const d = G.hav(a, b), k = Math.max(1, Math.round(d / step));
    for (let i = 0; i <= k; i++) { await fix(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k, extra); await page.waitForTimeout(15); }
  };

  await page.goto(FILE);
  await boot();
  await fix(P.A[0], P.A[1]);

  console.log('① 예전 판 자료 → 보관함');
  const st1 = await ev(async () => ({ arch: window.__navi.ARCH.list.length, ok: window.__navi.ARCH.ok, lines: window.__navi.ARCH.list.filter(t => t.line).length,
    idb: (await idb()).length, legacy: localStorage.getItem('gilnavi.tracks.v1'), ids: window.__navi.store.trips.every(t => t.id), store: window.__navi.store.trips.length }));
  ok(st1.ok && st1.arch === 300 && st1.idb === 300, `보관함에 기록 300건(IndexedDB ${st1.idb}건)`);
  ok(st1.lines === 80, `지나간 길 80건 옮김(${st1.lines})`);
  ok(st1.legacy === null, '예전 지나간 길 칸(localStorage)은 지움');
  ok(st1.ids && st1.store === 300, 'id 없던 예전 기록에도 id(기본 자료 300건 그대로)');

  console.log('② 주행 기록 탭: 요약·더 보기');
  await page.click('#tab-trips');
  await page.waitForSelector('#tripSum');
  const sum = await page.textContent('#tripSum');
  ok(/주행 300번/.test(sum) && /km/.test(sum) && /\d{4}년 \d+월부터/.test(sum), '요약: ' + sum);
  ok((await page.$$('#tripList .item--trip')).length === 100, '처음에는 최근 100건');
  ok(/남은 기록 200건/.test(await page.textContent('#btnTripMore')), '더 보기 · 남은 기록 200건');
  ok(await page.$('#btnRecStart'), '‘기록만 하며 달리기’ 단추');
  await shot('tab');
  await page.click('#btnTripMore');
  await page.waitForFunction(() => document.querySelectorAll('#tripList .item--trip').length === 300);
  ok(!(await page.$('#btnTripMore')), '더 보기 → 300건 모두, 단추 없음');
  const heads = await page.$$eval('#tripList .dayhead', a => a.map(x => x.textContent));
  ok(heads.some(x => /^\d{4}년 /.test(x)), '지난해 기록은 날짜 머리에 해: ' + heads[heads.length - 1]);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(300);
  const wide = await ev(() => { const b = document.getElementById('btnRecStart').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, r: b.right }; });
  ok(wide.sw <= 320 && wide.r <= 320, `320px: 넘침 없음(${wide.sw}, 단추 오른쪽 ${Math.round(wide.r)})`);
  await shot('tab-320');
  await page.setViewportSize({ width: 390, height: 844 });

  console.log('③ 실제 안내 주행 → 보관함 301건');
  await page.click('#tab-recent');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  const liveId = await ev(() => window.__navi.S.nav.rec.id);
  const total = await drive(0, 1e9);
  await fix(P.G[0], P.G[1], { speed: 0 });
  await page.waitForFunction(() => !window.__navi.S.nav, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const st3 = await ev(async id => { const N = window.__navi; const t = N.ARCH.byId.get(id); return { store: N.store.trips.length, arch: N.ARCH.list.length, line: t && t.line, idb: (await idb()).length, first: N.store.trips[0].id, live: localStorage.getItem('gilnavi.live.v1') }; }, liveId);
  ok(st3.store === 300 && st3.first !== 'old0', '기본 자료는 최근 300건(가장 오래된 기록이 밀려남)');
  ok(st3.arch === 301 && st3.idb === 301, `보관함은 모두: ${st3.arch}건(IndexedDB ${st3.idb})`);
  ok(st3.line && st3.line.length > 10, `새 기록의 지나간 길(경로 ${Math.round(total)} m)`);
  ok(st3.live === null, '끝나면 달리는 중 적어 둔 것은 지움');
  ok(await ev(() => !!window.__navi.ARCH.byId.get('old0')), '밀려난 가장 오래된 기록도 보관함에는 남음');
  await page.reload();
  await boot();
  ok((await ev(() => window.__navi.ARCH.list.length)) === 301 && (await ev(() => window.__navi.ARCH.list.filter(t => t.line).length)) === 81, '다시 열어도 301건·지나간 길 81건');
  await page.click('#btnSettings');
  await page.waitForSelector('#archInfo');
  await page.waitForTimeout(500);
  const ai = await page.textContent('#archInfo');
  ok(/주행 301건/.test(ai) && /지나간 길 81건/.test(ai) && /모두 이 브라우저에 보관/.test(ai), '설정 → 데이터: ' + ai);
  ok(/주행 301건/.test(await page.textContent('.row:has-text("주행 기록 지우기")')), '‘주행 기록 지우기’도 보관함 수');
  await page.click('.ov__head .icon-btn');

  console.log('④ 안내 중 앱이 닫힘 → 다시 열 때 기록');
  await fix(P.A[0], P.A[1]);
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  const cutId = await ev(() => window.__navi.S.nav.rec.id);
  await drive(0, 1300);
  const live1 = await ev(() => JSON.parse(localStorage.getItem('gilnavi.live.v1') || 'null'));
  ok(live1 && live1.id === cutId && live1.dest && live1.dest.name === '회사' && live1.ts, '안내를 시작하면 바로 적어 둠(그 뒤 20초마다)');
  await ev(() => dispatchEvent(new Event('pagehide')));
  const live2 = await ev(() => JSON.parse(localStorage.getItem('gilnavi.live.v1') || 'null'));
  const liveLen = G.lineLen(G.decodePolyline(live2.line, 5));
  ok(live2.id === cutId && liveLen > 1000 && live2.roads.includes('세종대로') && live2.dest.name === '회사', `닫을 때(pagehide) 그때까지의 길 ${Math.round(liveLen)} m·지난 도로·도착지`);
  await page.close();                       // 앱이 꺼짐(끝내기를 누르지 않음)
  page = await context.newPage();
  watch(page);
  await page.addInitScript(() => {          // 시간이 지나 다시 연다(적힌 지 1분)
    try { const v = JSON.parse(localStorage.getItem('gilnavi.live.v1')); if (v && !sessionStorage.getItem('aged')) { v.stamp -= 60000; localStorage.setItem('gilnavi.live.v1', JSON.stringify(v)); sessionStorage.setItem('aged', '1'); } } catch (e) { /* 무시 */ }
  });
  await page.goto(FILE);
  await boot();
  await page.waitForFunction(id => window.__navi.ARCH.byId.has(id), cutId, { timeout: 5000 });
  const cut = await ev(id => window.__navi.ARCH.byId.get(id), cutId);
  ok(cut.cut && !cut.arrived && cut.line && cut.dest.name === '회사' && cut.from.name === '집', `다시 열면 기록: ${cut.from.name} → ${cut.dest.name} · ${cut.len} m · 앱이 닫혀 끝남`);
  ok(/끝내지 못한 지난 주행을 기록했습니다/.test(await page.textContent('#toast')), '알림: ' + (await page.textContent('#toast')));
  ok((await ev(() => localStorage.getItem('gilnavi.live.v1'))) === null && (await ev(id => window.__navi.store.trips.some(t => t.id === id), cutId)), '적어 둔 것은 지우고 기본 자료에도');
  await page.click('#tab-trips');
  ok(/앱이 닫혀 끝남/.test(await page.textContent('#tripList .item--trip >> nth=0')), '목록: 앱이 닫혀 끝남');
  // 방금(45초 안) 적힌 것은 다른 창이 달리는 중일 수 있어 두고 본다
  const guard = await ev(() => {
    localStorage.setItem('gilnavi.live.v1', JSON.stringify({ v: 1, id: 'other-tab', ts: Date.now() - 600000, last: Date.now(), stamp: Date.now(), mode: 'car', dest: { name: '어딘가', lat: 37.57, lon: 126.98 }, line: '' , free: false }));
    const a = window.__navi.recoverLive();
    return { a, kept: !!localStorage.getItem('gilnavi.live.v1') };
  });
  ok(guard.a === null && guard.kept, '방금 적힌 것은 그대로 둠');
  ok(await ev(() => { const t = window.__navi.recoverLive(true); return t && t.id === 'other-tab' && !localStorage.getItem('gilnavi.live.v1'); }), '새 주행을 시작할 때는 바로 기록(길 없이 10분)');

  console.log('⑤ 기록만 하며 달리기');
  await fix(P.A[0], P.A[1]);
  const before = await ev(() => window.__navi.ARCH.list.length);
  await page.click('#btnRecStart');
  await page.waitForSelector('#recChip');
  ok(/주행 기록을 시작했습니다/.test(await page.textContent('#toast')) && /기록 중/.test(await page.textContent('#recChip')), '시작: 알림·첫 화면 칩 ‘기록 중’');
  ok(await page.$('#btnRecStop'), '주행 기록 탭: 끝내기 단추');
  await roll(P.A, P.B);
  await roll(P.B, P.C);
  await roll(P.C, P.D);
  const chip = await page.textContent('#recChip');
  ok(/기록 중 · .+ · 1\.\dkm/.test(chip), '칩: ' + chip);
  const lv0 = await ev(() => JSON.parse(localStorage.getItem('gilnavi.live.v1') || 'null'));
  await ev(() => dispatchEvent(new Event('pagehide')));
  const lv = await ev(() => JSON.parse(localStorage.getItem('gilnavi.live.v1') || 'null'));
  ok(lv0 && lv0.free && lv && lv.free && lv.line && G2len(lv.line) > 1000, `달리는 중 적어 둠(기록만 · 닫을 때 ${Math.round(G2len(lv.line))} m)`);
  await page.click('#tab-recent');
  await shot('rec-chip');
  await page.click('#recChip');
  await dismiss(true);
  await page.waitForFunction(n0 => window.__navi.ARCH.list.length === n0 + 1, before);
  ok(/주행 기록을 남겼습니다 · 1\.\dkm/.test(await page.textContent('#toast')), '끝: ' + (await page.textContent('#toast')).replace('보기', ''));
  const free = await ev(() => { const L = window.__navi.ARCH.list; return L[L.length - 1]; });
  ok(free.free && free.arrived && free.mode === 'car' && free.line && free.from.name === '집' && free.len > 1100, `기록: 안내 없이 · 차량 · ${free.len} m · ${free.from.name}에서`);
  ok(!(await page.$('#recChip')) && (await ev(() => localStorage.getItem('gilnavi.live.v1'))) === null, '칩·적어 둔 것 없어짐');
  await page.click('#toast .toast__act');
  await page.waitForSelector('.trip__when');
  ok(/시작 · .+ 끝/.test(await page.textContent('.trip__when')) && /안내 없이 기록/.test(await page.textContent('.place__meta')), '기록 보기: ' + (await page.textContent('.trip__when')));
  ok(await page.$('#btnFollowTrip') && await page.$('#btnFavTrip'), '이 경로로 안내·즐겨찾는 경로로 등록');
  await shot('free-view');
  await page.goBack();
  ok(await ev(() => window.__navi.store.trips[window.__navi.store.trips.length - 1].free), '기본 자료에도(안내 없이 표시 · 도착 시간 보정에는 빼고)');
  // 짧으면 남기지 않음
  await fix(P.A[0], P.A[1]);
  await page.click('#tab-trips');
  await page.click('#btnRecStart');
  await page.waitForSelector('#btnRecStop');
  await roll(P.A, [P.A[0], P.A[1] + 0.0007]);
  await page.click('#btnRecStop');
  await page.waitForFunction(() => !window.__navi.S.rec);
  ok(/200m가 안 되어/.test(await page.textContent('#toast')) && (await ev(() => window.__navi.ARCH.list.length)) === before + 1, '200m 안 되면 남기지 않음');
  // 10분 멈춰 있으면 멈춘 때까지
  await fix(P.A[0], P.A[1]);
  await page.click('#btnRecStart');
  await roll(P.A, P.B);
  const { moveT, id: idleId } = await ev(() => { const r = window.__navi.S.rec; r.ts -= 15 * 60e3; r.moveT -= 11 * 60e3; return { moveT: r.moveT, id: r.id }; });
  await ev(() => window.__navi.freeTick());
  ok(!(await ev(() => window.__navi.S.rec)) && /10분 동안 멈춰 있어/.test(await page.textContent('#toast')), '10분 멈춤 → 저절로 끝');
  const idle = await ev(id => window.__navi.ARCH.byId.get(id), idleId);
  ok(idle.free && Math.abs(idle.end - moveT) < 1000, `끝난 때 = 마지막으로 움직인 때(${idle.end - moveT} ms · ${idle.len} m)`);
  // 위치가 15분 넘게 끊기면 그 앞까지
  await fix(P.A[0], P.A[1]);
  await page.click('#btnRecStart');
  await roll(P.A, P.B);
  const { last: lastT, id: gapId } = await ev(() => { const r = window.__navi.S.rec; r.ts -= 20 * 60e3; r.last -= 16 * 60e3; r.moveT = Date.now(); return { last: r.last, id: r.id }; });
  await fix(P.C[0], P.C[1]);
  ok(!(await ev(() => window.__navi.S.rec)) && /15분 넘게 끊겨/.test(await page.textContent('#toast')), '15분 끊김 → 그 앞까지 기록');
  const gap = await ev(id => window.__navi.ARCH.byId.get(id), gapId);
  ok(gap.free && gap.end === lastT && gap.len < 700, `끊기기 전까지만(${gap.len} m)`);
  // 기록 중에 모의 주행을 해 봐도 기록은 이어지고 화면은 켜진 채로
  await fix(P.A[0], P.A[1]);
  await page.click('#btnRecStart');
  await roll(P.A, P.B);
  ok(await ev(() => window.__wake), '기록 중: 화면 꺼짐 방지 켬');
  const simId = await ev(() => window.__navi.S.rec.id);
  await page.click('#tab-recent');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.click('.go .btn:has-text("모의 주행")');
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.sim);
  await page.waitForTimeout(500);
  await ev(() => window.__navi.finishNav(false));
  await page.waitForTimeout(300);
  const simSt = await ev(() => ({ rec: window.__navi.S.rec && window.__navi.S.rec.id, wake: window.__wake, live: JSON.parse(localStorage.getItem('gilnavi.live.v1') || 'null') }));
  ok(simSt.rec === simId && simSt.wake && simSt.live && simSt.live.id === simId, '모의 주행을 끝내도 기록은 이어지고 화면 꺼짐 방지·적어 둔 것 그대로');
  await ev(() => window.__navi.stopFree('user'));
  ok(!(await ev(() => window.__wake)), '끝내면 화면 꺼짐 방지도 끔');
  // 기록 중에 안내를 시작하면 그때까지 한 건
  await fix(P.A[0], P.A[1]);
  await page.click('#tab-trips');
  await page.click('#btnRecStart');
  await roll(P.A, P.B);
  const n5 = await ev(() => window.__navi.ARCH.list.length);
  await page.click('#tab-recent');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  ok(!(await ev(() => window.__navi.S.rec)) && (await ev(() => window.__navi.ARCH.list.length)) === n5 + 1 && /여기까지를 주행 기록으로/.test(await page.textContent('#toast')), '안내를 시작하면 기록만 하던 길은 한 건으로');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForTimeout(300);

  console.log('⑥ 백업 → 새 기기');
  const nArch = await ev(() => window.__navi.ARCH.list.length), nLine = await ev(() => window.__navi.ARCH.list.filter(t => t.line).length);
  await page.click('#btnSettings');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.row:has-text("백업 파일로 저장") button')]);
  const bp = path.join(OUT, 'arch-backup.json');
  await dl.saveAs(bp);
  const bk = JSON.parse(fs.readFileSync(bp, 'utf8'));
  ok(bk.trips.length === nArch && Object.keys(bk.tracks).length === nLine && !bk.trips.some(t => t.line), `백업: 기록 ${bk.trips.length}건(모두)·지나간 길 ${Object.keys(bk.tracks).length}건`);
  const ctx2 = await newCtx();
  const p2 = await ctx2.newPage();
  watch(p2);
  await p2.goto(FILE);
  await p2.waitForFunction(() => !document.getElementById('boot') && window.__navi && window.__navi.ARCH.ready, null, { timeout: 15000 });
  await p2.click('#btnSettings');
  const [fc] = await Promise.all([p2.waitForEvent('filechooser'), p2.click('.row:has-text("백업 파일 불러오기") button')]);
  await fc.setFiles(bp);
  await p2.waitForFunction(n0 => window.__navi.ARCH.list.length === n0, nArch);
  await p2.waitForTimeout(400);
  const st6 = await p2.evaluate(async () => ({ arch: window.__navi.ARCH.list.length, lines: window.__navi.ARCH.list.filter(t => t.line).length, store: window.__navi.store.trips.length, idb: (await idb()).length }));
  ok(st6.arch === nArch && st6.lines === nLine && st6.idb === nArch && st6.store === 300, `새 기기: 보관함 ${st6.arch}건·길 ${st6.lines}건, 기본 자료 ${st6.store}건`);
  ok(/주행 기록 \d+건/.test(await p2.textContent('#toast')), '알림: ' + (await p2.textContent('#toast')));
  await ctx2.close();

  ok(errors.length === 0, '오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`e2e-archive: ${n}개 확인 통과`);
})().catch(e => { console.error(e); process.exit(1); });
