// 우선 경로(v5.9) 시험(가짜 네트워크): node test/e2e-pri.js
//  ① 우선 경로가 있으면 그 길을 맨 먼저 찾아(첫 요청이 그 길을 따라가는 요청) 바로 보여 주고 고름 — 보통 길은 이어서 찾고
//     그동안 목록 아래 ‘추천 경로도 찾는 중…’, 다 오면 우선 경로가 맨 위(고른 채로)·추천 3가지·다른 즐겨찾는 경로
//  ② 카드에 ‘★ 이름’·‘우선 경로’, 즐겨찾기 탭에 ‘우선’ 표시, 첫 화면 칩은 우선 경로 먼저(테두리)
//  ③ 경로 옵션을 바꾸면(최단거리) 그 조건의 길이 먼저(우선 경로는 예전처럼 3가지 뒤·고르지 않음), 추천으로 되돌리면 다시 맨 위
//  ④ 우선 경로가 보통 길과 같은 길이면 그 길(추천·가장 빠름 표시 그대로)을 맨 위로 — 카드가 늘지 않음
//  ⑤ 이름·메모 고치기 창의 ‘우선 경로’: 켜면 같은 출발·도착의 다른 우선 경로는 해제(알림), 끄면 목록에서 예전 자리로
//  ⑥ 경로 화면에서 ‘저장’할 때 ‘우선 경로’를 켜면 그 길이 맨 위·고름(다른 우선 경로는 해제)
//  ⑦ 우선 경로를 보여 준 채 보통 길을 찾는 동안 ‘안내 시작’: 그 길로 안내, 찾던 요청은 그만(오류 없음)
//  ⑧ 우선 경로를 따라가는 길을 못 찾으면 보통 순서로(‘…따라가는 길은 찾지 못했습니다’), 보통 길을 못 찾아도 우선 경로로 안내 가능
//  ⑨ 백업에 우선 경로 표시가 함께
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
const DUR = {}; for (const k in T) DUR[Math.round(T[k].time)] = k;
const enc = c => G.encodePolyline(c, 5);

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await mock.install(context);
  const vreq = [];
  let slowPlain = 0;      // 보통 길 요청(지나는 점 없음)의 답을 늦춤(ms) — 우선 경로를 먼저 보여 주는 동안을 보려고
  let failPriPhase = false; // 보통 길 요청이 오기 전(= 우선 경로를 먼저 찾는 동안)의 지나는 점 요청은 모두 ‘길 없음’(400)
  let failPlain = false;  // 보통 길 요청은 서버 오류(500)
  await context.route(/valhalla1\.openstreetmap\.de\/route/, async r => {
    const q = JSON.parse(new URL(r.request().url()).searchParams.get('json'));
    vreq.push({ t: Date.now(), q });
    const thr = q.locations.some(l => l.type === 'through');
    if (!thr) failPriPhase = false;
    if (failPriPhase && thr) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error_code: 442, error: 'No path could be found for input', status_code: 400 }) }); }
    if (!thr && failPlain) return r.fulfill({ status: 500, contentType: 'text/plain', body: 'down' });
    if (!thr && slowPlain) await new Promise(res => setTimeout(res, slowPlain));
    try { await r.fallback(); } catch (e) { /* 그사이 그만둔 요청 */ }
  });
  await context.route(/router\.project-osrm\.org|routing\.openstreetmap\.de/, r => (failPlain ? r.fulfill({ status: 500, body: 'down' }) : r.fallback()));
  const now = Date.now(), DAY = 86400000;
  const G0 = { lat: P.G[1], lon: P.G[0] }, A0 = { lat: P.A[1], lon: P.A[0] };
  const fr = (id, name, key, o = {}) => ({ id, name, from: { name: '집', ...A0 }, dest: { name: '대학로 사무실', ...G0 }, track: enc(T[key].coords), len: Math.round(T[key].len), roads: [], mode: 'car', ts: now - 20 * DAY, n: 0, ...o });
  const seed = {
    settings: { theme: 'day', fullscreen: false },
    work: { name: '대학로 사무실', addr: '서울 종로구 대학로 101', ...G0 },
    froutes: [fr('f1', '단골길', 'past', { n: 1, pri: true }), fr('f2', '큰길로', 'main', { n: 5 })],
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
  const fix = (lon, lat) => ev(([lon, lat]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 0, heading: null } }), [lon, lat]);
  const listOf = () => ev(() => window.__navi.S.trip.routes.map(r => ({ dur: Math.round(r.duration), tags: r.tags.join(), fav: r.fav ? r.fav.name : '' })));
  const keysOf = L => L.map(x => DUR[x.dur] + (x.fav ? '★' + x.fav : '')).join(',');
  const sel = () => ev(() => window.__navi.S.trip.sel);
  const idle = () => page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length > 0 && !t.favWait; }, null, { timeout: 20000 });
  const cardText = i => page.textContent(`.rcard >> nth=${i}`).then(s => s.replace(/\s+/g, ' '));
  const home = async () => { await page.click('#plan .icon-btn[aria-label="뒤로"]'); await page.waitForFunction(() => window.__navi.S.screen === 'home'); };
  const froutes = () => ev(() => window.__navi.store.froutes.map(x => `${x.id}${x.pri ? '!' : ''}`).join(','));
  const toastIs = re => page.waitForFunction(s => new RegExp(s).test(document.getElementById('toast').textContent), re.source, { timeout: 6000 }).then(() => page.textContent('#toast'));
  const vreqAfter = k => Promise.resolve(vreq.slice(k).map(x => x.q.locations.some(l => l.type === 'through')));
  const shot = async name => { await page.waitForTimeout(350); await page.screenshot({ path: path.join(OUT, `pri-${name}.png`) }); };

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await fix(P.A[0], P.A[1]);
  await page.waitForTimeout(500);

  console.log('① 우선 경로를 맨 먼저 찾아 맨 위에');
  ok((await page.textContent('.chip--route >> nth=0')).includes('단골길') && !!(await page.$('.chip--route.chip--pri >> nth=0')), '첫 화면 칩: 우선 경로가 먼저(더 많이 쓴 ‘큰길로’보다), 테두리');
  slowPlain = 1500;
  let v = vreq.length;
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  ok((await ev(() => window.__navi.S.trip.routes.length)) === 1 && keysOf(await listOf()) === 'past★단골길' && (await sel()) === 0, '보통 길보다 먼저: 우선 경로 하나를 보여 주고 고름');
  ok(/추천 경로도 찾는 중/.test(await page.textContent('#moreWait')) && !(await page.$('.loading')), '목록 아래 ‘추천 경로도 찾는 중…’(큰 표시 없이)');
  ok(/★ 단골길/.test(await cardText(0)) && /우선 경로/.test(await cardText(0)) && /즐겨찾는 경로 그대로/.test(await cardText(0)), '카드: ★ 단골길 · 우선 경로 · 즐겨찾는 경로 그대로');
  ok(!!(await page.$('#btnStart')) && !(await page.$('#btnSaveRoute')), '바로 안내 시작할 수 있음(저장 단추는 다 찾은 뒤)');
  await shot('1-first');
  await idle();
  await page.waitForTimeout(400);
  let L = await listOf();
  ok(keysOf(L) === 'past★단골길,easy,main★큰길로,hwy' && (await sel()) === 0, `다 오면: 우선 경로 맨 위(고름) · 추천 3가지(가장 빠른 길에 ★ 큰길로): ${keysOf(L)}`);
  ok(L[0].tags === 'fav,pri' && L[1].tags === 'rec,easy', `표시: ${L[0].tags} / ${L[1].tags}`);
  ok(/^우선 경로 아래 길은 가장 빠른 길보다 .+ 추천합니다 \(.+\)\.$/.test(await page.textContent('.recline')), '추천 이유: ‘이 길’ 대신 ‘우선 경로 아래 길’ — ' + await page.textContent('.recline'));
  const q1 = vreq.slice(v).map(x => x.q);
  const thr1 = q1.map(q => q.locations.some(l => l.type === 'through'));
  ok(thr1.join() === 'true,false,false,true', `요청: 첫째가 우선 경로 따라가기 → 보통 2(보통 길 + 운전 쉬운 길) → 다른 즐겨찾는 경로: ${thr1.join()}`);
  ok(!(await page.$('#moreWait')) && !(await page.$('.favwait')), '다 찾으면 ‘찾는 중’ 줄 없음');
  ok(!!(await page.$('#btnSaveRoute')) && (await page.textContent('#btnSaveRoute')).includes('저장됨'), '우선 경로가 고른 길이라 ‘저장됨’');
  await shot('2-list');

  console.log('② 경로 옵션을 바꾸면 그 조건의 길이 먼저');
  slowPlain = 0;
  const v2 = vreq.length;
  await page.click('.prefs button:text-is("최단거리")');
  await idle();
  await page.waitForTimeout(500);
  L = await listOf();
  const k2 = L.findIndex(x => x.fav === '단골길');
  ok(L.every(x => !/pri/.test(x.tags)) && (k2 === -1 || k2 >= L.length - 2) && L[0].fav !== '단골길' && (await sel()) === 0, `최단거리: 그 조건의 길이 먼저·고름, 우선 경로는 예전처럼 뒤에(‘우선 경로’ 표시 없음): ${keysOf(L)}`);
  ok(!(await vreqAfter(v2))[0], '최단거리에서는 우선 경로를 먼저 찾지 않음(첫 요청이 보통 길)');
  await page.click('.prefs button:text-is("추천")');
  await idle();
  await page.waitForTimeout(500);
  L = await listOf();
  ok(keysOf(L).startsWith('past★단골길') && (await sel()) === 0, '추천으로 되돌리면 다시 맨 위: ' + keysOf(L));

  console.log('③ 이름·메모 고치기 창에서 우선 경로 켜고 끄기');
  await home();
  await page.click('#tab-fav');
  await page.waitForSelector('.item--froute');
  await shot('4-fav-tab');
  ok(/우선/.test(await page.textContent('.item--froute >> nth=0 >> .item__name')) && !/우선/.test(await page.textContent('.item--froute >> nth=1 >> .item__name')), '즐겨찾기 탭: 우선 경로에 ‘우선’ 표시');
  await page.click('button[aria-label="큰길로 이름·메모 고치기"]');
  await page.waitForSelector('#pfPri');
  ok(!(await page.isChecked('#pfPri')) && /맨 먼저 찾아 맨 위에 두고 골라 둡니다\(경로 옵션을 바꾸지 않았을 때, 같은 출발·도착에 하나만\)/.test(await page.textContent('.pform__opt')), '‘큰길로’ 고치기 창: 우선 경로 꺼짐, 설명');
  await shot('5-edit');
  await page.check('#pfPri');
  await page.click('#pfSave');
  let msg = await toastIs(/우선 경로로 정했습니다/);
  ok(/^‘큰길로’를 우선 경로로 정했습니다 \(‘단골길’은 우선 경로에서 뺐습니다\)$/.test(msg), '켜면 같은 출발·도착의 다른 우선 경로는 해제: ' + msg);
  ok((await froutes()) === 'f1,f2!', '저장: ' + await froutes());

  console.log('④ 우선 경로가 보통 길과 같은 길이면 그 길을 맨 위로');
  v = vreq.length;
  await page.click('.chip--work');
  await idle();
  await page.waitForTimeout(400);
  L = await listOf();
  ok(keysOf(L) === 'main★큰길로,easy,hwy,past★단골길' && (await sel()) === 0, `가장 빠른 길(= 큰길로)이 맨 위·고름, 카드 수 그대로: ${keysOf(L)}`);
  ok(L[0].tags === 'fast,fav,pri', '그 길의 표시 그대로(가장 빠름) + ★ + 우선 경로: ' + L[0].tags);
  const q4 = vreq.slice(v).map(x => x.q);
  ok(q4[0].locations.some(l => l.type === 'through'), '이때도 우선 경로 요청이 먼저');

  console.log('⑤ 끄면 예전 자리로');
  await page.click('.rcard >> nth=0');
  await page.click('#btnSaveRoute');
  await page.waitForSelector('#pfPri');
  ok(await page.isChecked('#pfPri'), '‘저장됨’ 창: 우선 경로 켜짐');
  await page.uncheck('#pfPri');
  await page.click('#pfSave');
  msg = await toastIs(/우선 경로에서 뺐습니다/);
  await page.waitForTimeout(300);
  L = await listOf();
  ok(keysOf(L) === 'easy,main★큰길로,hwy,past★단골길' && L.every(x => !/pri/.test(x.tags)), '목록을 다시 정리해 예전 자리로: ' + keysOf(L));
  ok((await froutes()) === 'f1,f2', '저장: ' + await froutes());

  console.log('⑥ 경로 화면에서 저장할 때 우선 경로로');
  await page.click('.rcard >> nth=2');       // hwy(다른 길)
  await page.click('#btnSaveRoute');
  await page.waitForSelector('#pfPri');
  ok(!(await page.isChecked('#pfPri')), '새로 저장: 우선 경로는 꺼진 채로 시작');
  await page.fill('#pfName', '고속화길');
  await page.check('#pfPri');
  await page.click('#pfSave');
  msg = await toastIs(/우선 경로로 저장했습니다/);
  ok(/^‘고속화길’을 우선 경로로 저장했습니다\. 같은 곳으로 길을 찾으면 이 길이 맨 위에 나옵니다$/.test(msg), '알림: ' + msg);
  await page.waitForTimeout(300);
  L = await listOf();
  ok(keysOf(L).startsWith('hwy★고속화길') && (await sel()) === 0 && /pri/.test(L[0].tags), '저장한 길이 맨 위·고름: ' + keysOf(L));
  ok((await ev(() => document.getElementById('sheetBody').scrollTop)) === 0, '목록을 맨 위부터 보여 줌');
  const fs6 = await ev(() => window.__navi.store.froutes.map(x => `${x.name}${x.pri ? '!' : ''}`).join(','));
  ok(fs6 === '고속화길!,단골길,큰길로', '저장: ' + fs6);
  await shot('3-saved');

  console.log('⑦ 우선 경로를 보여 준 채 안내 시작');
  await home();
  slowPlain = 2500;
  v = vreq.length;
  await page.click('.chip--work');
  await page.waitForSelector('#moreWait');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav);
  const nav = await ev(() => { const n = window.__navi.S.nav; return { dur: Math.round(n.route.duration), fav: n.follow && n.follow.favId, kind: n.follow && n.follow.kind }; });
  ok(DUR[nav.dur] === 'hwy' && nav.kind === 'track', `우선 경로로 안내(벗어나면 그 길로 되돌아가기): ${DUR[nav.dur]} ${nav.kind}`);
  await page.waitForTimeout(3000);
  ok(await ev(() => !!window.__navi.S.nav && window.__navi.S.trip.routes.length === 1), '찾던 보통 길 요청은 그만(안내 중 목록이 바뀌지 않음)');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  slowPlain = 0;

  console.log('⑧ 못 찾을 때');
  failPriPhase = true;   // 우선 경로만 못 찾음(그 뒤 다른 즐겨찾는 경로는 찾음)
  const v8 = vreq.length;
  await page.click('.chip--work');
  await idle();
  await page.waitForTimeout(500);
  L = await listOf();
  ok(keysOf(L) === 'easy,main★큰길로,hwy' && (await sel()) === 0, '우선 경로를 따라가는 길을 못 찾으면 보통 순서로: ' + keysOf(L));
  ok((await page.textContent('.favwait')) === '즐겨찾는 경로 ‘고속화길’을 따라가는 길은 찾지 못했습니다.', '알림 줄: ' + await page.textContent('.favwait'));
  const f8 = await vreqAfter(v8), p8 = f8.indexOf(false);
  ok(p8 >= 1 && f8.slice(p8).filter(Boolean).length === 1, `못 찾은 우선 경로를 다시 찾지 않음(보통 길 뒤 지나는 점 요청은 큰길로 1번): ${f8.join()}`);
  await home();
  failPlain = true;
  await page.click('.chip--work');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading; }, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  L = await listOf();
  ok(keysOf(L) === 'hwy★고속화길' && !(await page.$('.empty')) && /다른 길은 찾지 못했습니다/.test(await page.textContent('.warnline')), '보통 길을 못 찾아도 우선 경로로 안내 가능: ' + await page.textContent('.warnline'));
  failPlain = false;

  console.log('⑩ 좁은 화면(360·320px)');
  for (const w of [360, 320]) {
    await page.setViewportSize({ width: w, height: 740 });
    await home();
    await page.click('.chip--work');
    await idle();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, `pri-${w}-list.png`) });
    const fit = await ev(() => { const c = document.querySelector('.rcard'); const t = c.querySelector('.rcard__tags'); return { doc: document.documentElement.scrollWidth <= innerWidth, card: c.scrollWidth <= c.clientWidth + 1, tags: t.getBoundingClientRect().right <= c.getBoundingClientRect().right + 1 }; });
    ok(fit.doc && fit.card && fit.tags, `${w}px: 첫 카드(★ 이름·우선 경로)가 넘치지 않음`);
    await page.click('#btnSaveRoute');
    await page.waitForSelector('#pfPri');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `pri-${w}-edit.png`) });
    const fd = await ev(() => { const o = document.querySelector('.pform__opt'), d = document.querySelector('#dialog .dialog, #dialog > *'); const r = o.getBoundingClientRect(); return { inView: r.right <= innerWidth && r.left >= 0, noScroll: o.scrollWidth <= o.clientWidth + 1 }; });
    ok(fd.inView && fd.noScroll, `${w}px: 고치기 창의 ‘우선 경로’ 칸이 화면 안에`);
    await page.click('#dialog button:text-is("취소")');
  }
  await page.setViewportSize({ width: 390, height: 844 });

  console.log('⑨ 백업');
  const bk = await ev(() => JSON.parse(JSON.stringify(window.__navi.store.froutes)).find(x => x.name === '고속화길'));
  ok(bk.pri === true, '저장 자료에 우선 경로 표시');
  ok(errors.length === 0, '오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\ne2e-pri: ${n}개 통과`);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
