// 경로 저장(v5.7) 시험(가짜 네트워크): node test/e2e-save.js
//  ① 경로 화면 아래 단추 줄: [저장][모의 주행][안내 시작] — 별 아래 ‘저장’
//  ② 지도를 길게 눌러 바꾼 길(지나는 곳 두 곳)을 저장: 이름 미리 채움(도착지 + 누른 곳의 길), 저장 내용(출발·도착·지난 도로·길·거리),
//     카드에 ‘★ 이름’, 단추는 ‘저장됨’
//  ③ 다른 경로를 고르면 ‘저장’, 저장한 길을 다시 고르면 ‘저장됨’ — ‘저장됨’을 누르면 이름·메모 고치기
//  ④ 지나는 곳을 초기화해도 저장한 길은 목록 끝에 ‘★ 이름’으로 남음(고른 것은 추천 길로)
//  ⑤ 저장한 길로 모의 주행: 벗어나면 그 길로 되돌아가는 안내(track), 쓴 횟수
//  ⑥ 첫 화면 칩·즐겨찾기 탭, 같은 목적지를 다시 찾으면 목록에 ‘★ 이름’
//  ⑦ 칩으로 고르면 ‘즐겨찾는 경로로 안내’(기록한 길이라 부르지 않음), 그 화면에서 지우기
//  ⑧ 주행 기록을 따라가는 화면에서 저장: 그 기록을 즐겨찾는 경로로 등록(기록과 이어짐)
//  ⑨ 경유지가 있으면 저장 단추 없음, 도보 경로도 저장(도보로)
//  ⑩ 좁은 화면(360·320 px)에서도 세 단추가 한 줄에
//  v5.8: 누른 곳(지나는 곳)을 길 위 점(keep)으로 함께 저장하고, 따라갈 때 그 점을 지나는 점으로 먼저 넣는다.
//        경로 서버 요청은 어느 것도 지점 10곳을 넘지 않는다(가짜 서버도 실제처럼 넘으면 400)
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
// 시험 지도의 지그재그 길(zig: 세종대로 → 청계천로 → 돈화문로 → 원남로 → 대학로) 위 두 곳: 돈화문로(Z1)·청계천로(Z2)
const Z1 = [126.990, 37.5715], Z2 = [126.984, 37.5697];

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await mock.install(context);
  const vreq = [];
  await context.route(/valhalla1\.openstreetmap\.de\/route/, async r => {
    vreq.push({ t: Date.now(), q: JSON.parse(new URL(r.request().url()).searchParams.get('json')) });
    try { await r.fallback(); } catch (e) { /* 그사이 그만둔 요청 */ }
  });
  const now = Date.now(), DAY = 86400000;
  const G0 = { lat: P.G[1], lon: P.G[0] }, A0 = { lat: P.A[1], lon: P.A[0] };
  const seed = {
    settings: { theme: 'day', fullscreen: false },
    home: { name: '우리집', addr: '서울 중구 세종대로', ...A0 },
    work: { name: '대학로 사무실', addr: '서울 종로구 대학로 101', ...G0 },
    trips: [{ id: 't1', ts: now - 3 * DAY, end: now - 3 * DAY + 400000, pred: 300, act: 330, dist: T.row6.len, len: T.row6.len, rr: 0, arrived: true, mode: 'car',
      dest: { name: '회사', ...G0 }, from: { name: '집', ...A0 }, roads: ['세종대로', '창덕궁길', '대학로'] }],
    froutes: [],
  };
  await context.addInitScript(([s, tr]) => {
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('gilnavi.v1', JSON.stringify(s)); localStorage.setItem('gilnavi.tracks.v1', JSON.stringify(tr)); sessionStorage.setItem('seeded', '1'); } } catch (e) { /* 무시 */ }
  }, [seed, { t1: enc(T.row6.coords) }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/status of 400 \(Bad Request\)/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const fix = (lon, lat, extra = {}) => ev(([lon, lat, extra]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 0, heading: null, ...extra } }), [lon, lat, extra]);
  const listOf = () => ev(() => window.__navi.S.trip.routes.map(r => ({ dur: Math.round(r.duration), tags: r.tags.join(), via: r.via ? r.via.name : '', fav: r.fav ? r.fav.name : '' })));
  const keysOf = L => L.map(x => DUR[x.dur] + (x.fav ? '★' + x.fav : '') + (x.via ? '(' + x.via + ')' : '')).join(',');
  const sel = () => ev(() => window.__navi.S.trip.sel);
  const idle = () => page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length > 0 && !t.favWait; }, null, { timeout: 20000 });
  const cardText = i => page.textContent(`.rcard >> nth=${i}`).then(s => s.replace(/\s+/g, ' '));
  const saveBtn = async () => { const b = await page.$('#btnSaveRoute'); return b ? { text: (await b.textContent()).trim(), pressed: await b.getAttribute('aria-pressed'), label: await b.getAttribute('aria-label') } : null; };
  const shot = async name => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, `save-${name}.png`) }); };
  // 알림이 사라진 뒤 찍기(아래 단추 줄을 가리지 않게)
  const quietShot = async name => { await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 8000 }); await shot(name); };
  const dismiss = async () => { await page.waitForSelector('#dialog:not([hidden]) .dialog__btns'); await page.click('#dialog .btn--primary, #dialog .btn--danger'); };
  const home = async () => { await page.click('#plan .icon-btn[aria-label="뒤로"]'); await page.waitForFunction(() => window.__navi.S.screen === 'home'); };

  // 지도의 그 점을 오른쪽 클릭(= 길게 누르기) — 위쪽 칸·아래 목록에 가려지면 지도를 그곳으로 옮긴다
  const press = async ([lon, lat]) => {
    await page.waitForFunction(() => !window.__navi.MV.map.isMoving(), null, { timeout: 5000 });
    await page.waitForTimeout(150);
    const proj = () => ev(p => { const q = window.__navi.MV.map.project(p); return [Math.round(q.x), Math.round(q.y)]; }, [lon, lat]);
    let xy = await proj();
    const area = await ev(() => [document.getElementById('plan').getBoundingClientRect().bottom, document.getElementById('sheet').getBoundingClientRect().top]);
    if (xy[1] < area[0] + 20 || xy[1] > area[1] - 20 || xy[0] < 20 || xy[0] > 370) {
      await ev(p => window.__navi.MV.map.jumpTo({ center: p }), [lon, lat]); await page.waitForTimeout(400); xy = await proj();
    }
    await ev(() => { document.getElementById('toast').textContent = ''; });
    await page.mouse.click(xy[0], xy[1], { button: 'right' });
  };
  const DONE = /넣었습니다|있던 길입니다|찾지 못했|넣지 않았|연결하지 못|까지 넣을 수/;
  const passAt = async at => {
    await press(at);
    const first = await page.waitForSelector('#dlgAlt', { timeout: 1500 }).then(() => true).catch(() => false);
    if (first) await page.click('#dialog .btn--primary');
    await page.waitForFunction(re => new RegExp(re).test(document.getElementById('toast').textContent), DONE.source, { timeout: 15000 });
    await page.waitForTimeout(250);
    return page.textContent('#toast');
  };

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await fix(P.A[0], P.A[1]);
  await page.waitForTimeout(600);

  console.log('① 경로 화면 아래 단추 줄');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await idle();
  let sb = await saveBtn();
  const goTexts = await page.$$eval('.go .btn', a => a.map(b => b.textContent.trim()));
  ok(sb && sb.text === '저장' && sb.pressed === 'false' && goTexts.join('|') === '저장|모의 주행|안내 시작', '아래 단추 줄: ' + goTexts.join(' · '));
  ok(sb.label === '고른 경로를 즐겨찾는 경로로 저장' && (await page.$eval('#btnSaveRoute svg', s => s.getAttribute('fill'))) === 'none', '저장 단추: 빈 별, 읽어 주는 이름 ‘고른 경로를 즐겨찾는 경로로 저장’');
  const go0 = await ev(() => { const g = document.querySelector('.go'); return { over: g.scrollWidth - g.clientWidth, clip: [...g.querySelectorAll('.btn')].some(b => b.scrollWidth > b.clientWidth + 1), h: [...g.querySelectorAll('.btn')].map(b => Math.round(b.getBoundingClientRect().height)) }; });
  ok(go0.over <= 0 && !go0.clip && go0.h.every(x => x === go0.h[0]), `세 단추가 한 줄에(넘침 ${go0.over}, 높이 ${go0.h.join('/')})`);

  console.log('② 길게 눌러 바꾼 길 저장');
  await passAt(Z1);
  await passAt(Z2);
  let L = await listOf();
  ok(keysOf(L) === 'easy,main,hwy,zig(2곳)' && (await sel()) === 3, '두 곳을 지나는 길을 고름: ' + keysOf(L));
  const via = await ev(() => { const t = window.__navi.S.trip, r = t.routes[t.sel]; return { dist: r.distance, n: r.coords.length, a: r.coords[0], b: r.coords[r.coords.length - 1] }; });
  await shot('1-pass');
  await page.click('#btnSaveRoute');
  await page.waitForSelector('#pfName');
  ok((await page.textContent('#dialog h2')) === '즐겨찾는 경로로 저장' && (await page.inputValue('#pfName')) === '회사 (돈화문로·청계천로)', '이름 미리 채움: ' + await page.inputValue('#pfName'));
  const info = await page.textContent('#pfInfo');
  ok(/^집 → 회사 · 2\.\dkm · 돈화문로·청계천로·.+ 지남$/.test(info), '창의 한 줄: ' + info);
  await shot('2-dialog');
  await page.fill('#pfName', '돈화문로 출근길');
  await page.fill('#pfMemo', '아침');
  await page.click('#pfSave');
  await page.waitForFunction(() => window.__navi.store.froutes.length === 1);
  const fr = await ev(() => window.__navi.store.froutes[0]);
  const trk = G.decodePolyline(fr.track, 5);
  ok(fr.name === '돈화문로 출근길' && fr.memo === '아침' && fr.mode === 'car' && fr.n === 0 && !fr.tripId, '저장: 이름·메모·차량');
  ok(fr.from.name === '집' && fr.dest.name === '회사' && Math.abs(fr.dest.lat - P.G[1]) < 1e-6, `출발·도착: ${fr.from.name} → ${fr.dest.name}`);
  ok(fr.roads[0] === '돈화문로' && fr.roads[1] === '청계천로' && fr.roads.includes('원남로') && fr.roads.length <= 8, '지난 도로(누른 곳의 길 먼저): ' + fr.roads.join('·'));
  ok(fr.keep && fr.keep.length === 2 && G.hav(fr.keep[0], Z1) < 10 && G.hav(fr.keep[1], Z2) < 10 && fr.keep.every(k => G.nearestOnLine(trk, k).d < 3),
    `누른 곳 2곳을 길 위 점으로 함께 저장(v5.8): ${JSON.stringify(fr.keep)}`);
  ok(Math.abs(fr.len - Math.round(via.dist)) <= 1 && trk.length >= 4 && trk.length < via.n && G.hav(trk[0], via.a) < 1.5 && G.hav(trk[trk.length - 1], via.b) < 1.5 && Math.abs(G.lineLen(trk) - via.dist) < via.dist * 0.01,
    `길: 점 ${via.n} → ${trk.length}개로 줄여 저장(길이 ${Math.round(G.lineLen(trk))} m ≈ ${Math.round(via.dist)} m)`);
  ok(/^‘돈화문로 출근길’을 즐겨찾는 경로로 저장했습니다\. 첫 화면에서 바로 고를 수 있습니다$/.test(await page.textContent('#toast')), '알림: ' + await page.textContent('#toast'));
  sb = await saveBtn();
  ok(sb.text === '저장됨' && sb.pressed === 'true' && /돈화문로 출근길/.test(sb.label) && (await page.$eval('#btnSaveRoute svg', s => s.getAttribute('fill'))) === 'currentColor', '단추: 채운 별 ‘저장됨’');
  ok(/★ 돈화문로 출근길/.test(await cardText(3)) && /2곳 지나감/.test(await cardText(3)) && (await sel()) === 3, '카드: 2곳 지나감 · ★ 돈화문로 출근길');
  ok(!!(await page.$('.pass')) && (await page.$$('.pass__chip')).length === 2, '지나는 곳 칸은 그대로');
  await quietShot('3-saved');

  console.log('③ 다른 경로를 고르면 ‘저장’ · 고치기');
  await page.click('.rcard >> nth=0');
  sb = await saveBtn();
  ok(sb.text === '저장' && sb.pressed === 'false', '추천 길을 고르면 ‘저장’');
  await page.click('.rcard >> nth=3');
  sb = await saveBtn();
  ok(sb.text === '저장됨' && sb.pressed === 'true', '저장한 길을 다시 고르면 ‘저장됨’');
  await page.click('#btnSaveRoute');
  await page.waitForSelector('#pfName');
  ok((await page.textContent('#dialog h2')) === '즐겨찾는 경로' && (await page.inputValue('#pfName')) === '돈화문로 출근길' && !!(await page.$('#pfDel')), '‘저장됨’을 누르면 고치기·지우기 창');
  await page.fill('#pfName', '돈화문로로 출근');
  await page.click('#pfSave');
  await page.waitForTimeout(300);
  ok((await ev(() => window.__navi.store.froutes[0].name)) === '돈화문로로 출근' && /★ 돈화문로로 출근/.test(await cardText(3)) && /돈화문로로 출근/.test((await saveBtn()).label), '이름을 고치면 카드·단추도');

  console.log('④ 지나는 곳을 초기화해도 저장한 길은 남음');
  await page.click('#btnPassClear');
  await page.waitForTimeout(300);
  L = await listOf();
  ok(keysOf(L) === 'easy,main,hwy,zig★돈화문로로 출근' && (await sel()) === 0 && !(await page.$('.pass')), '목록 끝에 ★로 남고 고른 것은 추천 길: ' + keysOf(L));
  ok(!/지나감/.test(await cardText(3)) && (await saveBtn()).text === '저장', '그 카드는 ‘지나감’ 없이 ★만, 단추는 고른 추천 길 기준 ‘저장’');

  console.log('⑤ 저장한 길로 모의 주행');
  await page.click('.rcard >> nth=3');
  await page.click('.go .btn:has-text("모의 주행")');
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.sim);
  let nav = await ev(() => { const n = window.__navi.S.nav; return { kind: n.follow && n.follow.kind, fav: n.follow && n.follow.fav, id: n.follow && n.follow.favId, cnt: window.__navi.store.froutes[0].n, dur: Math.round(n.route.duration) }; });
  ok(DUR[nav.dur] === 'zig' && nav.kind === 'track' && nav.fav === true && nav.id === fr.id && nav.cnt === 1, `벗어나면 저장한 길로 되돌아가게(track), 쓴 횟수 ${nav.cnt}`);
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('⑥ 첫 화면 칩·즐겨찾기 탭·같은 목적지');
  ok(/돈화문로로 출근/.test(await page.textContent('.chip--route')), '첫 화면 칩: ' + (await page.textContent('.chip--route')).trim());
  await page.click('#tab-fav');
  const item = (await page.textContent('.list--froutes .item__addr')).replace(/\s+/g, ' ');
  ok(/돈화문로로 출근/.test(await page.textContent('.list--froutes .item__name')) && /^집 → 회사 · 2\.\dkm · 돈화문로·청계천로 · 아침$/.test(item), '즐겨찾기 탭: ' + item);
  await shot('4-fav-tab');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await idle();
  await page.waitForTimeout(300);
  L = await listOf();
  ok(keysOf(L) === 'easy,main,hwy,zig★돈화문로로 출근', '같은 목적지를 찾으면 목록에 ★: ' + keysOf(L));
  await page.click('.rcard >> nth=3');
  ok((await saveBtn()).text === '저장됨' && /즐겨찾는 경로 그대로/.test(await cardText(3)), '그 카드를 고르면 ‘저장됨’, 즐겨찾는 경로 그대로');
  await home();

  console.log('⑦ 칩으로 고르면 ‘즐겨찾는 경로로 안내’ · 지우기');
  await page.click('.chip--route');
  await page.waitForSelector('.rcard .tag--follow');
  ok(/즐겨찾는 경로로 안내/.test(await page.textContent('#plan')) && !/기록한 길/.test(await page.textContent('#plan')) && /돈화문로로 출근/.test(await page.textContent('.followbar')), '경로 설정: 즐겨찾는 경로로 안내 · 돈화문로로 출근');
  ok((await page.textContent('.rcard .tag--follow')) === '즐겨찾는 경로' && /즐겨찾는 경로 그대로/.test(await cardText(0)), '카드: 즐겨찾는 경로 · 즐겨찾는 경로 그대로');
  ok(/즐겨찾는 경로 위 \d+곳을 지나도록 찾았습니다/.test(await page.textContent('.note')) && /즐겨찾는 경로로 되돌아가게/.test(await page.textContent('.note')), '아래 설명도 즐겨찾는 경로');
  ok((await saveBtn()).text === '저장됨', '단추: 저장됨');
  {
    // 따라가는 경로 요청(v5.8): 저장한 누른 곳 2곳이 지나는 점으로 들어감(그 곁 2 m), 지점은 10곳 안
    const fq = vreq.map(x => x.q).filter(q => q.locations.some(l => l.type === 'through')).pop();
    const th = fq.locations.filter(l => l.type === 'through').map(l => [l.lon, l.lat]);
    const keep = await ev(() => window.__navi.store.froutes[0].keep);
    ok(keep.every(k => th.some(p => G.hav(p, k) < 2)) && fq.locations.length <= 10, `따라가는 요청에 누른 곳이 지나는 점으로(지점 ${fq.locations.length}곳)`);
  }
  await shot('5-follow');
  await page.click('#btnSaveRoute');
  await page.click('#pfDel');
  await dismiss();
  await page.waitForFunction(() => window.__navi.store.froutes.length === 0);
  await page.waitForTimeout(300);
  ok((await saveBtn()).text === '저장' && /즐겨찾는 경로를 지웠습니다/.test(await page.textContent('#toast')), '지우면 단추는 다시 ‘저장’');
  await home();
  ok(!(await page.$('.chip--route')), '칩도 없어짐');

  console.log('⑧ 주행 기록을 따라가며 저장');
  await page.click('#tab-trips');
  await page.click('#tripList .item--trip');
  await page.click('#btnFollowTrip');
  await page.waitForSelector('.rcard .tag--follow');
  ok(/기록한 길로 안내/.test(await page.textContent('#plan')) && (await page.textContent('.rcard .tag--follow')) === '기록한 길', '주행 기록은 ‘기록한 길로 안내’');
  ok((await saveBtn()).text === '저장', '단추: 저장');
  await page.click('#btnSaveRoute');
  await page.waitForSelector('#pfName');
  ok((await page.textContent('#dialog h2')) === '즐겨찾는 경로로 등록' && /^회사 \(세종대로\)$/.test(await page.inputValue('#pfName')), '그 기록을 등록하는 창: ' + await page.inputValue('#pfName'));
  await page.click('#pfSave');
  await page.waitForFunction(() => window.__navi.store.froutes.length === 1);
  await page.waitForTimeout(300);
  const fr2 = await ev(() => window.__navi.store.froutes[0]);
  ok(fr2.tripId === 't1' && fr2.track === enc(T.row6.coords), '기록의 길 그대로 저장(기록과 이어짐)');
  ok(/즐겨찾는 경로로 안내/.test(await page.textContent('#plan')) && /회사 \(세종대로\)/.test(await page.textContent('.followbar')) && (await saveBtn()).text === '저장됨', '등록하면 ‘즐겨찾는 경로로 안내’ · 단추 ‘저장됨’');
  await page.click('.go .btn:has-text("모의 주행")');
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.sim);
  nav = await ev(() => { const n = window.__navi.S.nav; return { id: n.follow && n.follow.favId, fav: n.follow && n.follow.fav, cnt: window.__navi.store.froutes[0].n }; });
  ok(nav.id === fr2.id && nav.fav && nav.cnt === 1, '그 화면에서 안내하면 즐겨찾는 경로로 셈');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('⑨ 경유지·도보');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await idle();
  await ev(() => { const t = window.__navi.S.trip; t.stops = [{ name: '종로 서점', lat: 37.5719, lon: 126.9825 }]; window.__navi.renderSheet(true); });
  ok(!(await page.$('#btnSaveRoute')) && (await page.$$('.go .btn')).length === 2, '경유지가 있으면 저장 단추 없음(두 단추)');
  await ev(() => { const t = window.__navi.S.trip; t.stops = []; window.__navi.renderSheet(true); });
  await page.click('#mode-walk');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && t.mode === 'walk' && !t.loading && t.routes.length > 0; }, null, { timeout: 20000 });
  ok((await saveBtn()).text === '저장' && /모의 걷기/.test(await page.textContent('.go')), '도보 경로에도 저장 단추');
  await page.click('#btnSaveRoute');
  await page.waitForSelector('#pfName');
  await page.click('#pfSave');
  await page.waitForFunction(() => window.__navi.store.froutes.length === 2);
  ok((await ev(() => window.__navi.store.froutes[0].mode)) === 'walk' && (await saveBtn()).text === '저장됨', '도보로 저장');
  await home();

  console.log('⑩ 좁은 화면');
  for (const W of [360, 320]) {
    await page.setViewportSize({ width: W, height: 740 });
    await page.waitForTimeout(300);
    await page.click('.chip--work');
    await page.waitForSelector('.rcard');
    await idle();
    await page.waitForTimeout(300);
    const g = await ev(() => { const g = document.querySelector('.go'); return { over: g.scrollWidth - g.clientWidth, clip: [...g.querySelectorAll('.btn')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent.trim()), w: [...g.querySelectorAll('.btn')].map(b => Math.round(b.getBoundingClientRect().width)), ics: [...g.querySelectorAll('.btn:not(.btn--save) > span:first-child')].map(s => getComputedStyle(s).display) }; });
    ok(g.over <= 0 && !g.clip.length && (W >= 360 ? g.ics.every(d => d !== 'none') : g.ics.every(d => d === 'none')), `${W}px: 세 단추가 한 줄에(${g.w.join('/')} px${W < 360 ? ', 모의 주행·안내 시작 그림은 뺌' : ''})`);
    if (W === 360) await quietShot('6-360');
    await home();
  }

  ok(vreq.length > 10 && vreq.every(x => x.q.locations.length <= 10), `경로 서버 요청 ${vreq.length}번 모두 지점 10곳 안(가장 많은 ${Math.max(...vreq.map(x => x.q.locations.length))}곳)`);
  ok(errors.length === 0, '오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`e2e-save: ${n}개 확인 통과`);
})().catch(e => { console.error(e); process.exit(1); });
