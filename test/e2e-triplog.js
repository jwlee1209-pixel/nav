// 주행 기록 찾기·월별 거리·겹쳐 보기·백업 자동 저장·중간까지만 있는 길(v6.2) 시험(가짜 네트워크, 지어낸 기록): node test/e2e-triplog.js
//  ① 찾기: 곳·도로·날짜, 요약 줄, 글자판이 닫히지 않게(찾는 칸은 그대로), 지우기, 맞는 기록 없음
//  ② 월별 거리: 막대·해 합계·빈 달, 달을 누르면 그 달 기록만, 찾는 말과 함께, 320 px·야간
//  ③ 겹쳐 보기: 지나간 길 모두(실시간 교통은 숨김), 누른 길을 지난 기록 → 기록 보기 → 뒤로, 닫으면 원래대로
//  ④ 백업 자동 저장: 권하는 칸 → 매주 → 바로 첫 파일, 때가 되면 첫 화면을 처음 누를 때, 안내 중에는 하지 않음, 설정
//  ⑤ 중간에 끊긴 기록: 기록 보기·즐겨찾는 경로 등록·고치기에 알림, 도착한 기록에는 없음
process.env.TZ = 'Asia/Seoul';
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
const P = F.P, DAY = 86400000;

// 지어낸 기록: 이번 달부터 거꾸로 14달, 한 달은 비움. 길은 네 가지(하나는 도착지 앞에서 끊김)
const NOW = new Date(), Y = NOW.getFullYear(), M = NOW.getMonth();
const LINES = {
  east: [P.A, P.B, P.C, P.D, P.E, P.F, P.G], work: [P.A, P.B, P.C, P.D], back: [P.D, P.C, P.B, P.A], half: [P.A, P.B, P.C],
};
const pl = (name, p) => ({ name, lat: p[1], lon: p[0] });
const trips = [], lines = {};
const put = (ts, from, dest, line, o = {}) => {
  const id = 'g' + trips.length, len = Math.round(G.lineLen(LINES[line] || LINES.work));
  if (ts > Date.now() - 60000) ts = Date.now() - 60000 * (90 - trips.length % 60);
  trips.push({ id, ts, end: ts + 1500e3, pred: 1400, act: 1500, dist: len, len, rr: 0, arrived: true, mode: 'car', from, dest, roads: ['세종대로', '종로'], ...o });
  if (LINES[line]) lines[id] = G.encodePolyline(LINES[line], 5);
};
const HOME = pl('집', P.A), WORK = pl('회사', P.D), CAFE = pl('대학로 카페', P.G);
for (let k = 13; k >= 0; k--) {
  if (k === 4) continue;                                             // 비는 달
  for (let i = 0; i < 3 + (k * 7) % 5; i++) {
    const d = 2 + i * 3, base = new Date(Y, M - k, k ? d : Math.min(d, NOW.getDate()), 8, 10 + i).getTime();
    put(base, HOME, WORK, 'work');
    if (i % 2 === 0) put(base + 10 * 3600e3, WORK, HOME, i % 4 ? null : 'back');      // 몇은 지나간 길이 없음
  }
  if (k % 3 === 0) put(new Date(Y, M - k, k ? 20 : Math.min(20, NOW.getDate()), 14, 0).getTime(), HOME, CAFE, 'east', { roads: ['종로', '율곡로', '대학로'] });
}
trips.sort((a, b) => a.ts - b.ts);
// 어제: 카페로 가다 앱이 닫혀 끊긴 기록
put(new Date(Y, M, NOW.getDate() - 1, 15, 0).getTime(), HOME, CAFE, 'half', { arrived: false, cut: true, dist: 5200 });
trips.sort((a, b) => a.ts - b.ts);
const key = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const cut = trips.find(t => t.cut);

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul', acceptDownloads: true });
  await mock.install(context);
  await context.addInitScript(([A, D, trips, lines]) => {
    window.__shift = 0; const now = Date.now.bind(Date); Date.now = () => now() + window.__shift;
    if (window.speechSynthesis) { speechSynthesis.speak = () => {}; speechSynthesis.cancel = () => {}; }
    try {
      if (!localStorage.getItem('gilnavi.v1')) {
        localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false }, home: { name: '우리집', addr: '가상구 가온로 7', lat: A[1], lon: A[0] }, work: { name: '가상 사무동', addr: '가상구 정문길 1', lat: D[1], lon: D[0] }, trips }));
        localStorage.setItem('gilnavi.tracks.v1', JSON.stringify(lines));
      }
    } catch (e) { /* 무시 */ }
  }, [P.A, P.D, trips, lines]);
  const page = await context.newPage();
  const errors = [], files = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('download', d => files.push(d));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const shot = async name => { await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, `triplog-${name}.png`) }); };
  const text = async s => (await page.textContent(s)).replace(/\s+/g, ' ').trim();
  const rows = () => page.$$eval('#tripList .item--trip', a => a.length);
  const wide = () => ev(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, r: Math.max(...[...document.querySelectorAll('#sheet *')].map(e => e.getBoundingClientRect().right)) }));
  const settle = () => page.waitForTimeout(260);
  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi && window.__navi.ARCH.ready, null, { timeout: 15000 });
  await page.click('#tab-trips');
  await page.waitForSelector('#btnTripFind');

  console.log('① 찾기');
  ok((await rows()) === Math.min(100, trips.length) && /주행 \d+번/.test(await text('#tripSum')), `모든 기록 ${trips.length}건: ${await text('#tripSum')}`);
  ok(await page.isVisible('#bkCard'), '백업 자동 저장을 권하는 칸');
  await shot('0-tab');
  await page.click('#btnTripFind');
  ok(await page.isVisible('#tripQ') && await ev(() => document.activeElement.id === 'tripQ' && document.getElementById('sheet').dataset.size === 'full'), '찾기 → 찾는 칸에 바로 칠 수 있게, 목록은 크게');
  await ev(() => { window.__q = document.getElementById('tripQ'); });
  await page.keyboard.type('카페');
  await settle();
  const cafe = trips.filter(t => /카페/.test(t.dest.name));
  ok((await rows()) === cafe.length && await ev(() => window.__q === document.getElementById('tripQ') && document.activeElement === window.__q), `‘카페’ ${cafe.length}건 — 치는 동안 찾는 칸은 그대로(글자판이 닫히지 않음)`);
  ok(new RegExp(`‘카페’ ${cafe.length}번 · [\\d.]+km · `).test(await text('#tripRes')), '요약 줄: ' + await text('#tripRes'));
  // 치는 중에 위치가 들어와 첫 화면이 다시 그려져도
  await ev(() => window.__navi.renderSheet());
  ok(await ev(() => document.activeElement === window.__q && window.__q.value === '카페'), '화면이 다시 그려져도 찾는 칸은 그대로');
  await page.fill('#tripQ', '회사 어제');
  await settle();
  ok((await rows()) === trips.filter(t => /회사/.test(t.dest.name + t.from.name) && new Date(t.ts).toDateString() === new Date(Date.now() - DAY).toDateString()).length, '‘회사 어제’ ' + await rows() + '건');
  await page.fill('#tripQ', '없는곳');
  await settle();
  ok(/맞는 기록이 없습니다/.test(await text('#tripList')) && /‘없는곳’ 0번/.test(await text('#tripRes')), '없으면: ' + (await text('#tripList')).slice(0, 40));
  await page.fill('#tripQ', '율곡로');
  await settle();
  ok((await rows()) === trips.filter(t => t.roads.includes('율곡로')).length, '지난 도로 ‘율곡로’ ' + await rows() + '건');
  await shot('1-find');
  await page.click('#tripList .item--trip');
  await page.waitForSelector('#btnFollowTrip');
  await page.goBack();
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  ok((await page.inputValue('#tripQ')) === '율곡로' && (await rows()) === trips.filter(t => t.roads.includes('율곡로')).length, '기록을 보고 돌아와도 찾은 목록 그대로');
  await page.click('#tripQx');
  ok((await page.inputValue('#tripQ')) === '' && (await rows()) === Math.min(100, trips.length) && !(await page.$('#tripRes')), '지우면 모두');
  await page.click('#tripQx');
  ok(!(await page.isVisible('#tripFind')), '한 번 더 누르면 찾는 칸을 닫음');

  console.log('② 월별 거리');
  await page.click('#btnTripMon');
  await page.waitForSelector('#tripMon .mrow');
  const ms = await page.$$eval('#tripMon .mrow', a => a.map(e => ({ m: e.dataset.m || '', t: e.textContent, w: (e.querySelector('i') || {}).offsetWidth || 0, bar: e.querySelector('.mrow__bar').offsetWidth, h: e.offsetHeight })));
  ok(ms.length === 12 && ms[0].m === key(Date.now()), `요즘 12달, 이번 달부터: ${ms[0].t} / ${ms[1].t}`);
  const none = ms.filter(x => !x.m);
  ok(none.length === 1 && /없음/.test(none[0].t), '기록 없는 달도 자리를 둠: ' + none[0].t);
  const by = {}; trips.forEach(t => { by[key(t.ts)] = (by[key(t.ts)] || 0) + t.len; });
  const top = ms.filter(x => x.m).reduce((a, b) => (b.w > a.w ? b : a)), max = Math.max(...ms.filter(x => x.m).map(x => by[x.m]));
  ok(by[top.m] === max && ms.filter(x => x.m).every(x => Math.abs(x.w / x.bar - by[x.m] / max) < 0.03), '막대 길이 = 그 달 거리 비율');
  ok(ms.every(x => x.h >= 40), '누르기 쉬운 높이(40px)');
  const yr = await page.$$eval('#tripMon .mon__yr', a => a.map(e => e.textContent));
  const ty = trips.filter(t => new Date(t.ts).getFullYear() === Y);
  ok(yr[0].startsWith(`${Y}년`) && yr[0].includes(`${ty.length}번`), '해 합계: ' + yr.join(' / '));
  ok(/이전 달 더 보기 · 2달/.test(await text('#btnMonMore')), '더 보기: ' + await text('#btnMonMore'));
  await shot('2-months');
  await page.click('#btnMonMore');
  ok((await page.$$('#tripMon .mrow')).length === 14 && !(await page.$('#btnMonMore')), '14달 모두');
  const pickM = ms[2].m;
  await page.click(`#tripMon .mrow[data-m="${pickM}"]`);
  await settle();
  ok((await rows()) === trips.filter(t => key(t.ts) === pickM).length && new RegExp(`${+pickM.slice(5)}월 `).test(await text('#tripRes')), `달을 누르면 그 달만: ${await text('#tripRes')}`);
  ok(await ev(() => { const a = document.getElementById('tripRes').getBoundingClientRect(), b = document.getElementById('sheetBody').getBoundingClientRect(); return a.top >= b.top - 1 && a.top < b.top + 60; }), '그 달 기록이 바로 보이게 내려감');
  await shot('3-month-list');
  await page.click('#btnTripFind');
  await page.fill('#tripQ', '집 회사');
  await settle();
  ok((await rows()) === trips.filter(t => key(t.ts) === pickM && /회사/.test(t.dest.name + t.from.name)).length, '달 + 찾는 말 함께: ' + await text('#tripRes'));
  const bars2 = await page.$$eval('#tripMon .mrow[data-m]', a => a.length);
  ok(bars2 >= 11 && !(await text('#tripMon')).includes('카페'), '월별 거리도 찾은 기록만으로(출퇴근 거리)');
  for (const [w, hh, mode] of [[320, 640, 'day'], [360, 740, 'night']]) {
    await page.setViewportSize({ width: w, height: hh });
    await ev(m => { window.__navi.store.settings.theme = m; window.__navi.applyTheme(); document.getElementById('sheetBody').scrollTop = 0; }, mode);
    await page.waitForTimeout(200);
    const o = await wide();
    ok(o.sw <= w && o.r <= w + 0.5, `${w}px(${mode === 'night' ? '야간' : '주간'}): 넘침 없음(오른쪽 끝 ${Math.round(o.r)})`);
    const lines2 = await page.$$eval('.ttools .btn', a => a.map(e => e.scrollWidth <= e.clientWidth + 1 && e.offsetHeight < 48));
    ok(lines2.every(Boolean), `${w}px: 단추 글자가 잘리지 않음`);
    await shot(`4-${w}-${mode}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await ev(() => { window.__navi.store.settings.theme = 'day'; window.__navi.applyTheme(); });
  await page.click('#btnTripAll');
  ok((await rows()) === Math.min(100, trips.length) && await ev(() => !window.__navi.TF.q && !window.__navi.TF.month), '‘모두 보기’로 되돌림');
  await page.click('#btnTripMon');
  ok(!(await page.$('#tripMon')), '한 번 더 누르면 월별 거리를 접음');

  console.log('③ 한 지도에 겹쳐 보기');
  await page.click('#btnTripMap');
  await page.waitForSelector('#tlName');
  await page.waitForTimeout(1200);
  const withLine = trips.filter(t => lines[t.id]).length;
  const src = await ev(() => { const N = window.__navi, d = N.MV.map.getSource('tlines').serialize().data; return { n: d.features.length, a: d.features[0].properties.a, tr: N.MV.map.getLayoutProperty('traffic', 'visibility'), btn: getComputedStyle(document.getElementById('btnTraffic')).display, b: N.MV.map.getBounds().toArray() }; });
  ok(src.n === withLine, `지도에 길 ${src.n}개(지나간 길이 있는 기록 모두)`);
  ok(src.tr === 'none' && src.btn === 'none', '겹쳐 보는 동안 실시간 교통 색은 숨김');
  ok(F.P && [P.A, P.G, P.D].every(p => p[0] > src.b[0][0] && p[0] < src.b[1][0] && p[1] > src.b[0][1] && p[1] < src.b[1][1]), '모든 길이 한눈에');
  ok(new RegExp(`${withLine}번`).test(await text('#tlMeta')) && new RegExp(`길이 없는 기록 ${trips.length - withLine}번은 뺐습니다`).test(await text('#sheetBody')), '아래 글: ' + await text('#tlMeta'));
  // 겹칠수록 진하게: 58번 지난 길(A–B)과 몇 번 지난 길(E–F)의 색
  const px = async p => ev(async p => { const m = window.__navi.MV.map, q = m.project(p), c = m.getCanvas(), r = c.width / c.clientWidth; return new Promise(res => { m.once('render', () => { const g = c.getContext('webgl2') || c.getContext('webgl'), b = new Uint8Array(4); g.readPixels(Math.round(q.x * r), Math.round(c.height - q.y * r), 1, 1, g.RGBA, g.UNSIGNED_BYTE, b); res([...b]); }); m.triggerRepaint(); }); }, p);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const many = await px(mid(P.C, P.D)), few = await px(mid(P.F, P.G));
  ok(many[2] - many[0] > few[2] - few[0] && many[2] - many[0] > 120, `많이 지난 길일수록 진함: rgb(${many.slice(0, 3)}) · rgb(${few.slice(0, 3)})`);
  await shot('5-map');
  const tapAt = async p => { const q = await ev(p => { const q = window.__navi.MV.map.project(p); return [q.x, q.y]; }, p); await page.mouse.click(q[0], q[1]); await page.waitForTimeout(400); };
  await tapAt(mid(P.F, P.G));
  const east = trips.filter(t => t.dest.name === '대학로 카페' && !t.cut);
  ok((await text('#tlName')) === '이 길을 지난 기록' && (await page.$$('#tlList .item--trip')).length === east.length, `길을 누르면 그 길을 지난 기록 ${east.length}건`);
  ok(await ev(k => { const f = window.__navi.MV.map.getSource('tlines').serialize().data.features; return f.filter(x => x.properties.on === 1).length === k; }, east.length), '지도에는 그 기록들만 진하게');
  await shot('6-picked');
  const cam0 = await ev(() => window.__navi.MV.camera());
  await page.click('#tlList .item--trip');
  await page.waitForSelector('#btnFollowTrip');
  ok(await ev(() => window.__navi.MV.map.getSource('tlines').serialize().data.features.length === 0), '기록을 열면 그 길만');
  await page.goBack();
  await page.waitForSelector('#tlList');
  await page.waitForTimeout(900);
  const cam1 = await ev(() => window.__navi.MV.camera());
  ok(Math.abs(cam0.zoom - cam1.zoom) < 0.01 && G.hav(cam0.center, cam1.center) < 5, '뒤로 → 겹쳐 보기(보던 자리 그대로)');
  await page.click('#btnTlAll');
  ok((await text('#tlName')) === '지나간 길 겹쳐 보기', '모두 보기');
  await page.goBack();
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  ok(await ev(() => { const N = window.__navi; return N.MV.map.getSource('tlines').serialize().data.features.length === 0 && !N.MV.linesOn && !N.S.tl && N.S.homeTab === 'trips' && N.MV.map.getLayoutProperty('traffic', 'visibility') === 'visible'; }), '닫으면 선을 지우고 교통 색도 원래대로');
  // 찾은 기록만 겹쳐 보기
  await page.click('#btnTripFind'); await page.fill('#tripQ', '카페'); await settle();
  await page.click('#btnTripMap'); await page.waitForSelector('#tlName'); await page.waitForTimeout(500);
  ok(/‘카페’/.test(await text('#tlMeta')) && (await ev(() => window.__navi.MV.map.getSource('tlines').serialize().data.features.length)) === cafe.length, '찾은 기록만 겹쳐 보기: ' + await text('#tlMeta'));
  await page.goBack(); await page.waitForFunction(() => window.__navi.S.screen === 'home');
  await page.click('#btnTripAll');

  console.log('④ 백업 파일 자동 저장');
  ok(files.length === 0, '켜기 전에는 저장하지 않음');
  await page.click('#bkYes');
  await page.waitForFunction(() => /자동으로 저장했습니다/.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const ymd = `${Y}${String(M + 1).padStart(2, '0')}${String(NOW.getDate()).padStart(2, '0')}`;
  ok(files.length === 1 && files[0].suggestedFilename() === `gilnavi_backup_${ymd}.json`, '매주 저장을 켜면 바로 첫 파일: ' + (files[0] && files[0].suggestedFilename()));
  const j = JSON.parse(fs.readFileSync(await files[0].path(), 'utf8'));
  ok(j.app === 'gilnavi' && j.trips.length === trips.length && Object.keys(j.tracks).length === withLine && j.settings.autoBackup === 'week', `파일에 기록 ${j.trips.length}건·지나간 길 ${Object.keys(j.tracks).length}건·설정`);
  ok(!(await page.$('#bkCard')), '권하는 칸은 다시 나오지 않음');
  await page.click('#tab-recent'); await page.click('#tab-trips'); await page.waitForTimeout(900);
  ok(files.length === 1 && /자동 저장: 매주 · 마지막 저장/.test(await text('#sheetBody')), '때가 되지 않았으면 눌러도 저장하지 않음');
  // 8일 뒤, 새 주행이 없으면 저장하지 않음 → 새 주행이 있으면 첫 화면을 처음 누를 때 한 번
  await ev(d => { window.__shift = d; }, 8 * DAY);
  await page.click('#tab-recent'); await page.waitForTimeout(900);
  ok(files.length === 1, '새 주행이 없으면 저장하지 않음');
  await ev(([t, l]) => { const N = window.__navi; N.addTrip({ ...t, id: 'new1', ts: Date.now() - 3600e3, end: Date.now() - 1800e3 }, l); }, [trips[0], LINES.work]);
  await page.click('.chip--home', { trial: true });
  await page.click('#tab-trips'); await page.waitForTimeout(1000); await page.click('#tab-recent'); await page.waitForTimeout(1000);
  ok(files.length === 2, '때가 되고 새 주행이 있으면 첫 화면을 처음 누를 때 한 번 저장');
  // 안내 중에는 하지 않음
  await ev(([t, l]) => { window.__shift += 8 * 86400000; const N = window.__navi; N.addTrip({ ...t, id: 'new2', ts: Date.now() - 3600e3, end: Date.now() - 1800e3 }, l); N.onPos({ coords: { longitude: l[0][0], latitude: l[0][1], accuracy: 6, speed: 0, heading: null } }); }, [trips[0], LINES.work]);
  ok(await ev(() => window.__navi.backupDue()), '다시 때가 됨');
  await ev(() => window.__navi.startFree());
  await page.click('#tab-trips'); await page.waitForTimeout(1000);
  ok(files.length === 2, '‘기록만 하며 달리기’ 중에는 저장하지 않음');
  await ev(() => window.__navi.stopFree('user')); await page.waitForTimeout(300);
  await page.click('#tab-recent'); await page.waitForTimeout(1000);
  ok(files.length === 3, '끝난 뒤 첫 화면을 누르면 저장');
  // 설정
  await page.click('#btnSettings'); await page.waitForSelector('#bkRow');
  ok(/마지막 저장 .*주행 \d+건/.test(await text('#bkInfo')) && (await page.getAttribute('#bkRow .seg button:nth-child(2)', 'aria-pressed')) === 'true', '설정 → 데이터: ' + await text('#bkInfo'));
  await (await page.$('#bkRow')).scrollIntoViewIfNeeded();
  await shot('7-settings');
  await page.click('#bkRow .seg button:nth-child(1)');
  ok(await ev(() => window.__navi.store.settings.autoBackup === 'off' && !window.__navi.backupDue()), '끄기');
  await page.click('#btnExport'); await page.waitForTimeout(500);
  ok(files.length === 4, '손으로 저장하는 단추도 그대로');
  await page.click('.ov__head .icon-btn');
  await ev(() => { window.__shift = 0; });

  console.log('⑤ 중간에 끊긴 기록');
  await page.click('#tab-trips');
  await page.click('#btnTripFind'); await page.fill('#tripQ', '앱이 닫혀'); await settle();
  await page.click(`#tripList .item--trip[data-id="${cut.id}"]`);
  await page.waitForSelector('#tripCut');
  ok(/길이 중간까지만 있습니다 — 도착지 ‘대학로 카페’까지 [\d.]+k?m 모자랍니다/.test(await text('#tripCut')), '기록 보기: ' + await text('#tripCut'));
  await page.click('#btnFavTrip'); await page.waitForSelector('#pfName');
  ok(await page.isVisible('#pfMore') && /중간까지만 있습니다/.test(await text('#pfMore')), '즐겨찾는 경로로 등록할 때도 알림');
  await shot('8-cut');
  await page.click('#pfSave');
  await page.waitForFunction(() => window.__navi.store.froutes.length === 1);
  await page.click('#btnFavTrip'); await page.waitForSelector('#pfName');
  ok(await page.isVisible('#pfMore'), '이름·메모를 고칠 때도 알림');
  await page.click('.dialog__btns .btn:not(.btn--primary):not(#pfDel)');
  await page.goBack(); await page.waitForFunction(() => window.__navi.S.screen === 'home');
  await page.fill('#tripQ', '회사'); await settle();
  await page.click('#tripList .item--trip'); await page.waitForTimeout(300);
  ok(!(await page.$('#tripCut')), '도착한 기록에는 없음');
  if (await page.$('#btnFavTrip')) { await page.click('#btnFavTrip'); await page.waitForSelector('#pfName'); ok(!(await page.isVisible('#pfMore')), '도착한 기록을 등록할 때도 없음'); await page.click('.dialog__btns .btn:not(.btn--primary)'); }

  ok(errors.length === 0, '오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`e2e-triplog: ${n}개 확인 통과`);
})().catch(e => { console.error(e); process.exit(1); });
