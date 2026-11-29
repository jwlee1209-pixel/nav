// 추천 경로 여러 가지(최대 10) 화면 시험(가짜 네트워크): node test/e2e-routes.js
//  ① 가 본 길(주행 기록 4번·즐겨찾는 경로 1개)이 있는 출근길: 먼저 4가지 → 하나씩 더 찾아 10가지. 요청 간격·표시·스크롤 유지
//  ② 지도 위 번호 ↔ 카드, 안내 시작 단추는 늘 보임
//  ③ 가 본 길(즐겨찾는 경로)을 골라 안내 시작 → 그 길 따라가기, 더 찾던 요청은 멈춤
//  ④ 기록이 없으면: 옵션·큰길 피하기까지 찾고 서로 다른 길이 10가지가 안 되면 ‘여기까지’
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
const T = {}; F.manyTrips().forEach(o => { T[o.key] = o; });
const DUR = {}; for (const k in T) DUR[Math.round(T[k].time)] = k;   // 시간으로 어느 가짜 길인지
const enc = c => G.encodePolyline(c, 5);

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const log = await mock.install(context);
  const vreq = [];
  await context.route(/valhalla1\.openstreetmap\.de\/route/, r => { vreq.push({ t: Date.now(), q: JSON.parse(new URL(r.request().url()).searchParams.get('json')) }); r.fallback(); });
  const now = Date.now(), DAY = 86400000;
  const G0 = { lat: P.G[1], lon: P.G[0] }, A0 = { lat: P.A[1], lon: P.A[0] };
  const trip = (id, key, ago) => ({ id, ts: now - ago * DAY, end: now - ago * DAY + 400000, pred: 300, act: 330, dist: T[key].len, len: T[key].len, rr: 0, arrived: true, mode: 'car',
    dest: { name: '대학로 사무실', ...G0 }, from: { name: '집', ...A0 }, roads: [] });
  const seed = {
    settings: { theme: 'day', fullscreen: false },
    work: { name: '대학로 사무실', addr: '서울 종로구 대학로 101', ...G0 },
    trips: [trip('t1', 'row6', 9), trip('t2', 'row6', 2), trip('t3', 'easy', 5), trip('t4', 'row9', 1)],
    froutes: [{ id: 'f1', name: '단골길', from: { name: '집', ...A0 }, dest: { name: '대학로 사무실', ...G0 }, track: enc(T.past.coords), len: Math.round(T.past.len), roads: ['종로', '창경궁로'], mode: 'car', ts: now - 20 * DAY, n: 0 }],
  };
  const tracks = { t1: enc(T.row6.coords), t2: enc(T.row6.coords), t3: enc(T.easy.coords), t4: enc(T.row9.coords) };
  await context.addInitScript(([s, tr]) => {
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('gilnavi.v1', JSON.stringify(s)); localStorage.setItem('gilnavi.tracks.v1', JSON.stringify(tr)); sessionStorage.setItem('seeded', '1'); } } catch (e) { /* 무시 */ }
  }, [seed, tracks]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const fix = (lon, lat) => ev(([lon, lat]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 0, heading: null } }), [lon, lat]);
  const listOf = () => ev(() => window.__navi.S.trip.routes.map(r => ({ dur: Math.round(r.duration), tags: r.tags.join(), past: r.past ? { n: r.past.n, fav: r.past.favName } : null, follow: !!r.follow })));
  const shot = name => page.screenshot({ path: path.join(OUT, `routes-${name}.png`) });

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await fix(P.A[0], P.A[1]);
  await page.waitForTimeout(600);

  console.log('① 가 본 길이 있는 출근길');
  const v0 = vreq.length;
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  const first = (await page.$$('.rcard')).length;
  ok(first === 4, `먼저 4가지(추천·다른 길 2·운전 쉬운 길): ${first}`);
  ok(/더 찾는 중/.test(await page.textContent('.routes__head')), '머리: ' + (await page.textContent('.routes__head')));
  // 하나씩 늘어나는 동안 스크롤 위치를 지킨다
  await ev(() => window.__navi.setSheetSize('full'));
  await page.waitForTimeout(400);
  await ev(() => { document.getElementById('sheetBody').scrollTop = 140; });
  const before = await ev(() => document.getElementById('sheetBody').scrollTop);
  await page.waitForFunction(k => document.querySelectorAll('.rcard').length > k, first, { timeout: 15000 });
  const after = await ev(() => document.getElementById('sheetBody').scrollTop);
  ok(before > 100 && Math.abs(after - before) < 4, `경로가 늘어도 스크롤 그대로(${before} → ${after})`);
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && t.more && !t.more.busy; }, null, { timeout: 40000 });
  const L = await listOf();
  const keys = L.map(x => DUR[x.dur]);
  console.log('    목록:', L.map((x, i) => `${i + 1}.${keys[i]}[${x.tags}]`).join(' '));
  ok(L.length === 10 && (await page.$$('.rcard')).length === 10, `10가지: ${keys.join(',')}`);
  ok((await ev(() => window.__navi.S.trip.more.stop)) === 'enough', '10가지가 되면 그만 찾음');
  ok(keys[0] === 'easy' && /rec/.test(L[0].tags), '1번은 추천(운전 쉬운 길)');
  const byKey = k => L[keys.indexOf(k)] || {};
  ok(byKey('easy').past && byKey('easy').past.n === 1 && !byKey('easy').follow, '추천 길은 한 번 가 본 길(따로 요청하지 않고 표시만)');
  ok(byKey('row6').past && byKey('row6').past.n === 2 && byKey('row6').follow, '두 번 간 길은 그 길을 따라가게 찾음');
  ok(byKey('past').past && byKey('past').past.fav === '단골길', '즐겨찾는 경로 ‘단골길’');
  ok(byKey('row9').past && byKey('row9').past.n === 1, '어제 간 길');
  ok(/short/.test(byKey('short').tags), '최단거리 표시');
  const texts = await page.$$eval('.rcard', a => a.map(x => x.textContent.replace(/\s+/g, ' ')));
  const card = k => texts[keys.indexOf(k)] || '';
  ok(/가 본 길 2회/.test(card('row6')) && /2회 가 봄 · 마지막 /.test(card('row6')), '카드: ' + card('row6').slice(0, 90));
  ok(/한 번 가 봄 · 마지막 어제/.test(card('row9')), '한 번 간 길: 마지막 어제');
  ok(/즐겨찾는 경로/.test(card('past')) && /★ 단골길/.test(card('past')), '카드: ' + card('past').slice(0, 90));
  ok(/^1/.test(texts[0]) && /^10/.test(texts[9]), '카드 번호 1~10');
  ok(/\+\d+분/.test(card('row9')), '가장 빠른 길보다 몇 분 더: ' + (card('row9').match(/\+\d+분/) || [''])[0]);
  ok(/추천 경로 10가지/.test(await page.textContent('.routes__head')), '머리: 추천 경로 10가지');
  const vr = vreq.slice(v0);
  const gaps = vr.slice(1).map((x, i) => x.t - vr[i].t);
  ok(vr.length === 6, `요청 6번(보통 2 + 가 본 길 3 + 최단거리 1): ${vr.length}`);
  ok(Math.min(...gaps) >= 1000, `요청 간격 1초 넘게: 가장 짧은 ${Math.min(...gaps)}ms`);
  ok(vr.filter(x => x.q.locations.some(l => l.type === 'through')).length === 3, '가 본 길 3곳은 지나는 점(through)으로');
  await ev(() => { document.getElementById('sheetBody').scrollTop = 0; });
  await ev(() => window.__navi.setSheetSize('peek'));
  await page.waitForTimeout(900);
  await shot('1-list');

  console.log('② 지도 번호 ↔ 카드');
  ok((await page.$$('.rnum')).length === 10, '지도 위 번호 10개');
  await page.click('.rnum:text-is("6")');
  ok((await ev(() => window.__navi.S.trip.sel)) === 5 && (await page.getAttribute('.rcard >> nth=5', 'aria-pressed')) === 'true', '지도 번호 6을 누르면 6번 경로');
  ok(/rnum--sel/.test(await page.getAttribute('.rnum:text-is("6")', 'class')), '지도 번호 6이 고른 표시');
  await ev(() => window.__navi.setSheetSize('full'));
  await page.waitForTimeout(400);
  const idx = keys.indexOf('past');
  await page.click(`.rcard >> nth=${idx}`);
  ok((await ev(() => window.__navi.S.trip.sel)) === idx && /rnum--sel/.test(await page.getAttribute(`.rnum:text-is("${idx + 1}")`, 'class')), `카드 ${idx + 1}(단골길)을 누르면 지도 번호도`);
  const vis = await ev(() => { const b = document.getElementById('btnStart').getBoundingClientRect(), s = document.getElementById('sheetBody').getBoundingClientRect(); return b.top >= s.top - 1 && b.bottom <= s.bottom + 1; });
  ok(vis, '카드가 많아도 ‘안내 시작’ 단추가 보임');
  await shot('2-full');
  // 번호 자리는 그 경로 위
  const onLine = await ev(() => { const t = window.__navi.S.trip, MV = window.__navi.MV; return MV._nums.map((m, i) => { const p = m.getLngLat(); return [p.lng, p.lat, i]; }); });
  const R = await ev(() => window.__navi.S.trip.routes.map(r => r.coords));
  ok(onLine.every(([lon, lat, i]) => G.nearestOnLine(R[i], [lon, lat]).d < 3), '번호는 저마다 자기 경로 위');
  const near = Math.min(...onLine.flatMap((a, i) => onLine.slice(i + 1).map(b => G.hav(a, b))));
  ok(near > 120, `번호끼리 겹치지 않게(가장 가까운 두 번호 ${Math.round(near)} m)`);

  console.log('③ 단골길로 안내 시작');
  const v1 = vreq.length;
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  const nav = await ev(() => { const n = window.__navi.S.nav; return { follow: n.follow && n.follow.name, dur: Math.round(n.route.duration) }; });
  ok(nav.follow === '단골길' && DUR[nav.dur] === 'past', `고른 길(단골길)로 안내·그 길 따라가기: ${nav.follow}`);
  ok((await ev(() => window.__navi.store.froutes[0].n)) === 1, '즐겨찾는 경로 쓴 횟수');
  await page.waitForTimeout(2500);
  ok(vreq.length === v1, '안내를 시작하면 더 찾지 않음');
  ok((await page.$$('.rnum')).length === 0, '안내 화면에는 경로 번호 없음');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('④ 가 본 길이 없을 때');
  await ev(() => { const s = window.__navi.store; s.trips = []; s.froutes = []; });
  const v2 = vreq.length;
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && t.more && !t.more.busy; }, null, { timeout: 40000 });
  const L2 = await listOf();
  const k2 = L2.map(x => DUR[x.dur]);
  console.log('    목록:', L2.map((x, i) => `${i + 1}.${k2[i]}[${x.tags}]`).join(' '));
  const stop2 = await ev(() => window.__navi.S.trip.more.stop);
  ok(L2.length === 8 && stop2 === 'done', `서로 다른 길 8가지까지(${stop2})`);
  ok(/여기까지/.test(await page.textContent('.routes__head')), '머리: ' + (await page.textContent('.routes__head')));
  ok(!L2.some(x => x.past), '가 본 길 표시 없음');
  const q2 = vreq.slice(v2).map(x => x.q);
  const av = q2.filter(q => q.exclude_polygons);
  ok(av.length >= 2, `큰길 피하기 요청 ${av.length}번`);
  ok(av.every(q => q.exclude_polygons.every(r => r.length === 5) && q.exclude_polygons.reduce((s, r) => s + G.lineLen(r), 0) < 10000), '피할 네모(둘레 합 10 km 안)');
  ok(av.every(q => q.exclude_polygons.every(r => G.hav(r[0], P.A) > 500 && G.hav(r[0], P.G) > 500)), '출발·도착 곁은 피하지 않음');
  ok(q2.some(q => q.costing_options.auto.use_tolls === 0) && q2.some(q => q.costing_options.auto.use_highways === 0), '유료도로·고속도로가 나와 무료도로·고속도로 회피도 찾음');
  ok(!q2.some(q => q.costing_options.auto.use_highways === 1), '짧은 길(5 km 안)은 고속도로 우선을 찾지 않음');
  ok(q2.length === 2 + 6, `요청 ${q2.length}번(보통 2 + 더 6)`);
  await shot('3-nopast');

  // 다른 화면으로 가면 더 찾지 않음
  await ev(() => window.__navi.S.trip && null);
  await page.click('#plan .icon-btn[aria-label="뒤로"]');
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  ok((await page.$$('.rnum')).length === 0, '첫 화면으로 돌아가면 번호 지움');

  console.log('⑤ 지도를 길게 눌러 그곳을 지나는 길');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && t.more && !t.more.busy; }, null, { timeout: 40000 });
  const n5 = (await listOf()).length;
  const target = [126.9875, 37.5769];      // 목록에 없는 가장 북쪽 길(돈화문로) 위
  const proj = () => ev(p => { const q = window.__navi.MV.map.project(p); return [Math.round(q.x), Math.round(q.y)]; }, target);
  let xy = await proj();
  const area = await ev(() => [document.getElementById('plan').getBoundingClientRect().bottom, document.getElementById('sheet').getBoundingClientRect().top]);
  if (xy[1] < area[0] + 20 || xy[1] > area[1] - 20 || xy[0] < 20 || xy[0] > 370) {
    await ev(p => window.__navi.MV.map.jumpTo({ center: p }), target); await page.waitForTimeout(400); xy = await proj();
  }
  const v3 = vreq.length;
  await page.mouse.click(xy[0], xy[1], { button: 'right' });
  await page.waitForSelector('#dlgAlt');
  ok(/지나가는 길을 찾을까요/.test(await page.textContent('#dialog')), '길게 누르면 묻기(지나는 길 찾기·장소 보기·취소)');
  await page.click('#dialog .btn--primary');
  await page.waitForFunction(k => window.__navi.S.trip.routes.length > k, n5, { timeout: 10000 });
  await page.waitForTimeout(300);
  const sel = await ev(() => { const t = window.__navi.S.trip, r = t.routes[t.sel]; return { i: t.sel, dur: Math.round(r.duration), via: r.via && r.via.name, tags: r.tags.join(), n: t.routes.length }; });
  ok(DUR[sel.dur] === 'row10' && sel.via === '돈화문로' && /via/.test(sel.tags), `그곳을 지나는 길을 넣고 고름: ${sel.i + 1}번 ${sel.via}(${n5} → ${sel.n}가지)`);
  const vq = vreq.slice(v3).map(x => x.q).find(q => q.locations.length === 3);
  ok(vq && vq.locations[1].type === 'through' && vq.locations[1].heading_tolerance === 90 && Math.abs(vq.locations[1].lat - target[1]) < 0.0005, '요청: 누른 곳을 지나는 점(through, 도착 쪽 ±90°)');
  ok(/돈화문로 지나감/.test(await page.textContent(`.rcard >> nth=${sel.i}`)), '카드: 돈화문로 지나감');
  ok(/돈화문로를 지나는 길: \d+번/.test(await page.textContent('#toast')), '알림: ' + (await page.textContent('#toast')));
  ok((await page.$$('.rnum')).length === sel.n && /rnum--sel/.test(await page.getAttribute(`.rnum:text-is("${sel.i + 1}")`, 'class')), '지도 번호도 그 길');
  await page.screenshot({ path: path.join(OUT, 'routes-4-via.png') });
  // 취소 / 장소 보기
  await page.mouse.click(xy[0], xy[1] + 30, { button: 'right' });
  await page.waitForSelector('#dlgAlt');
  await page.click('#dialog .btn:text-is("취소")');
  await page.waitForTimeout(300);
  ok((await ev(() => window.__navi.S.screen)) === 'preview' && (await ev(() => window.__navi.S.trip.routes.length)) === sel.n, '취소하면 그대로');
  await page.mouse.click(xy[0], xy[1] + 30, { button: 'right' });
  await page.waitForSelector('#dlgAlt');
  await page.click('#dlgAlt');
  await page.waitForFunction(() => window.__navi.S.screen === 'place');
  ok(true, '‘장소 보기’는 예전처럼 그곳 장소 카드');

  ok(!errors.length, '오류 없음' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
  console.log(`\ne2e-routes: ${n}개 통과`);
})().catch(e => { console.error(e); process.exit(1); });
