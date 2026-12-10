// 경로 목록·지나는 길·즐겨찾는 경로·되돌아가기 시험(가짜 네트워크): node test/e2e-routes.js
//  ① 출근길: 3가지(추천·가장 빠름·다른 길)만, 더 찾지 않음(주행 기록이 있어도), 번호·‘N가지’ 머리 없음
//  ② 지도를 길게 눌러 지나는 곳(v3.7·v3.8): 처음엔 묻기 → 그곳을 지나는 최적 길을 목록 끝에 넣고 고름
//     (요청: through·다음 곳 쪽 ±90°·경로 옵션 그대로, 고속도로 → 큰길 차례로), 지도에 번호, 목록 아래 ‘지나는 곳’ 칸
//  ③ 둘째 곳부터는 묻지 않고 넣어 모두 지나는 길 하나로(앞서 찾은 길은 바꿈) — 누른 차례대로, 모두 지나는 길이 없으면 넣지 않음
//  ④ 하나 빼기(×)·초기화, 8곳까지(v5.8: 공개 경로 서버의 한 요청 지점 한도 10곳 — 출발·도착과 함께), 지도의 번호를 눌러 빼기(v5.1)·알림의 ‘되돌리기’
//  ⑤ 지나는 곳 길로 안내, 안내를 시작하면 찾던 요청은 그만
//  ⑥ 취소·장소 보기, 경로 옵션(무료도로·최단거리)도 지나는 길에, 옵션을 바꿔도 지나는 곳은 남아 다시 찾음, 도보는 지우고 묻지 않음
//  ⑦ 즐겨찾는 경로(v3.0): 이 길에 맞는 것은 이어서 찾아 3가지 뒤에(‘★ 이름’), 보이던 길과 같으면 표시만, 그 길로 안내
//  ⑧ 안내 중 길을 벗어나면 고른 경로로 되돌아가게(through), 2.5 km 넘게 벗어나면 새 경로,
//     되돌아가는 데 훨씬 오래 걸리면(놓친 출구 등) 새 경로와 견주어 새 경로
//  ⑨ 길게 누른 곳은 손가락 오차(축척 따라 24px) 안의 가장 큰 길에 붙임: 고속도로 곁 옆길을 눌러도 고속도로,
//     크게 확대해 누르면 그 작은 길
//  ⑩ 모의 주행 ×10·×20: 위치를 더 자주(한 번에 가상 2초), GPS 튐으로 보지 않음, 밀린 음성은 버리고 새 안내부터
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
// 길 위의 점(가짜 지도): 돈화문로(row10)·율곡로2길(row9)·창덕궁길(row6)·을지로(euljiro, 후보에만 있음)·도시고속화도로(hwy, 목록에 보임)
const AT = { row10: [126.9875, 37.5769], row9: [126.985, 37.5757], row6: [126.985, 37.5733], euljiro: [126.988, 37.5673], hwy: [126.987, 37.5605] };

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await mock.install(context);
  const vreq = [];
  let slowVia = 0;        // 지나는 점이 있는 요청의 답을 늦춤(ms)
  let slowBack = 0;       // 지나는 점이 있는 요청의 답을 이만큼(초) 오래 걸리는 길로(놓친 출구에서 되돌아가는 길처럼)
  let noMulti = false;    // 지나는 점이 둘 이상인 요청에는 ‘길 없음’(400)
  await context.route(/valhalla1\.openstreetmap\.de\/route/, async r => {
    const q = JSON.parse(new URL(r.request().url()).searchParams.get('json'));
    vreq.push({ t: Date.now(), q });
    const thr = q.locations.some(l => l.type === 'through');
    if (noMulti && q.locations.filter(l => l.type === 'through').length >= 2) return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error_code: 442, error: 'No path could be found for input', status_code: 400 }) });
    if (slowVia && thr) await new Promise(res => setTimeout(res, slowVia));
    const a = slowBack && thr ? JSON.parse(JSON.stringify(mock.valhallaAnswer(q, []))) : null;
    if (a && a.trip) {
      a.trip.summary.time += slowBack;
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify(a) });
    }
    try { await r.fallback(); } catch (e) { /* 그사이 그만둔 요청 */ }
  });
  // 주행 기록(가 본 길)이 있어도 경로 목록에는 넣지 않는다(v2.9). 즐겨찾는 경로는 ⑦에서 넣어 본다
  const now = Date.now(), DAY = 86400000;
  const G0 = { lat: P.G[1], lon: P.G[0] }, A0 = { lat: P.A[1], lon: P.A[0] };
  const trip = (id, key, ago) => ({ id, ts: now - ago * DAY, end: now - ago * DAY + 400000, pred: 300, act: 330, dist: T[key].len, len: T[key].len, rr: 0, arrived: true, mode: 'car',
    dest: { name: '대학로 사무실', ...G0 }, from: { name: '집', ...A0 }, roads: [] });
  const seed = {
    settings: { theme: 'day', fullscreen: false },
    work: { name: '대학로 사무실', addr: '서울 종로구 대학로 101', ...G0 },
    trips: [trip('t1', 'row6', 9), trip('t2', 'row6', 2)],
    froutes: [],
  };
  const tracks = { t1: enc(T.row6.coords), t2: enc(T.row6.coords) };
  await context.addInitScript(([s, tr]) => {
    window.__said = [];
    window.__cancels = 0;
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => { window.__cancels++; }; }
    try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('gilnavi.v1', JSON.stringify(s)); localStorage.setItem('gilnavi.tracks.v1', JSON.stringify(tr)); sessionStorage.setItem('seeded', '1'); } } catch (e) { /* 무시 */ }
  }, [seed, tracks]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  // (지나는 점을 큰길에 붙여 보다 그 둘레에 없으면 경로 서버가 400 을 돌려주고 다음 단계로 — 브라우저가 남기는 그 줄은 빼고)
  page.on('console', m => { if (m.type() === 'error' && !/status of 400 \(Bad Request\)/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const fix = (lon, lat, extra = {}) => ev(([lon, lat, extra]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 0, heading: null, ...extra } }), [lon, lat, extra]);
  const listOf = () => ev(() => window.__navi.S.trip.routes.map(r => ({ dur: Math.round(r.duration), tags: r.tags.join(), via: r.via ? r.via.name : '', fav: r.fav ? r.fav.name : '' })));
  const keysOf = L => L.map(x => DUR[x.dur] + (x.fav ? '★' + x.fav : '') + (x.via ? '(' + x.via + ')' : '')).join(',');
  const sel = () => ev(() => window.__navi.S.trip.sel);
  const idle = () => page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length > 0; }, null, { timeout: 20000 });
  const cardText = i => page.textContent(`.rcard >> nth=${i}`).then(s => s.replace(/\s+/g, ' '));

  // 지도의 그 점을 오른쪽 클릭(= 길게 누르기). 위쪽 칸·아래 목록에 가려지면 지도를 그곳으로 옮긴다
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
  // 길게 눌러 지나는 곳 넣기 → 결과 알림까지(처음 곳이면 묻는 창에서 ‘지나는 곳 넣기’). 그동안의 지나는 점 요청과 알림 글
  const DONE = /넣었습니다|있던 길입니다|찾지 못했|넣지 않았|연결하지 못|까지 넣을 수/;
  const passAt = async at => {
    const k = vreq.length;
    await press(at);
    const first = await page.waitForSelector('#dlgAlt', { timeout: 1500 }).then(() => true).catch(() => false);
    if (first) await page.click('#dialog .btn--primary');
    await page.waitForFunction(re => new RegExp(re).test(document.getElementById('toast').textContent), DONE.source, { timeout: 15000 }).catch(async e => {
      // 못 받으면 그때 상태를 함께(무엇을 기다리다 멈췄는지)
      console.log('  passAt 상태:', JSON.stringify(await page.evaluate(() => { const t = window.__navi.S.trip; return { toast: document.getElementById('toast').textContent, dlg: !!document.querySelector('#dialog:not([hidden])'), dlgText: (document.querySelector('#dialog:not([hidden])') || {}).textContent, pass: t && t.pass && t.pass.length, busy: t && t.passBusy, routes: t && t.routes.map(r => r.id), sel: t && t.sel, screen: window.__navi.S.screen }; })), 'first=' + first);
      throw e;
    });
    await page.waitForTimeout(250);
    const qs = vreq.slice(k).map(x => x.q).filter(q => q.locations.some(l => l.type === 'through'));
    return { first, qs, q: qs[qs.length - 1], toast: await page.textContent('#toast') };
  };
  const chips = () => page.$$eval('.pass__chip', a => a.map(c => c.textContent.trim()));
  const pins = () => ev(() => window.__navi.MV.marks.pass.map(m => { const p = m.getLngLat(); return { n: m.getElement().textContent, lon: p.lng, lat: p.lat, cls: m.getElement().className }; }));
  const thrOf = q => q.locations.filter(l => l.type === 'through');
  const clsOf = l => (l.search_filter || {}).min_road_class || '-';
  const near = (l, at) => Math.abs(l.lon - at[0]) < 0.0005 && Math.abs(l.lat - at[1]) < 0.0005;
  // 시험 지도의 지그재그 길(zig: 세종대로 → 청계천로 → 돈화문로 → 원남로) 위 두 곳. 먼 곳(Z1)을 먼저 누른다 — 그래도 누른 차례대로
  const Z1 = [126.990, 37.5715], Z2 = [126.984, 37.5697];

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await fix(P.A[0], P.A[1]);
  await page.waitForTimeout(600);

  console.log('① 출근길: 3가지');
  const v0 = vreq.length;
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await idle();
  await page.waitForTimeout(2600);       // 더 찾는 요청이 없어야 한다
  const L = await listOf();
  ok(L.length === 3 && (await page.$$('.rcard')).length === 3, `3가지: ${keysOf(L)}`);
  ok(keysOf(L) === 'easy,main,hwy' && L[0].tags === 'rec,easy' && L[1].tags === 'fast', '추천(운전 쉬운 길)·가장 빠른 길·다른 길');
  const q0 = vreq.slice(v0).map(x => x.q);
  ok(q0.length === 2 && q0[0].alternates === 2 && !q0.some(q => q.locations.some(l => l.type === 'through')), `요청 2번(보통 길 + 운전 쉬운 길)만: ${q0.length}`);
  ok(!(await page.$('.routes__head')) && !(await page.$('.rnum')) && (await page.$$eval('.rcard__radio', a => a.every(x => !x.textContent))), '‘추천 경로 N가지’ 머리·지도 번호·카드 번호 없음');
  const all0 = (await page.$$eval('.rcard', a => a.map(x => x.textContent))).join(' ');
  ok(!/가 본 길|가 봄|즐겨찾는 경로|★/.test(all0) && !(await page.$('.favwait')), '주행 기록(가 본 길)은 목록에 넣지 않음');
  ok(/길게 누르면\(PC는 오른쪽 클릭\) 그곳을 지나는 곳으로 넣습니다/.test(await page.textContent('.note')), '아래 설명: 지도를 길게 누르면 지나는 곳으로');
  await page.screenshot({ path: path.join(OUT, 'routes-1-list.png') });

  console.log('② 길게 눌러 첫 지나는 곳');
  const k2 = vreq.length;
  await press(AT.row10);
  await page.waitForSelector('#dlgAlt');
  const btns = await page.$$eval('#dialog button', a => a.map(x => x.textContent));
  ok(/지나가는 길을 찾을까요/.test(await page.textContent('#dialog')) && /여러 곳을 누르면 누른 차례대로 모두 지나는 최적 길/.test(await page.textContent('#dialog')) && /넣은 곳은 지도의 번호를 누르면 뺄 수 있습니다/.test(await page.textContent('#dialog')) && btns.join() === '취소,장소 보기,지나는 곳 넣기', '묻기: ' + btns.join(' · '));
  await page.click('#dialog .btn--primary');
  await page.waitForFunction(re => new RegExp(re).test(document.getElementById('toast').textContent), DONE.source, { timeout: 10000 });
  await page.waitForTimeout(250);
  let Lv = await listOf();
  ok(keysOf(Lv) === 'easy,main,hwy,row10(돈화문로)' && (await sel()) === 3, `목록 끝에 넣고 고름: ${keysOf(Lv)}`);
  ok(Lv[3].tags === 'via' && /돈화문로 지나감/.test(await cardText(3)) && (await page.getAttribute('.rcard >> nth=3', 'aria-pressed')) === 'true', '카드: 돈화문로 지나감(고른 표시)');
  ok(/^돈화문로를 지나는 최적 길을 넣었습니다\. 지도의 번호를 누르면 뺄 수 있습니다$/.test(await page.textContent('#toast')), '알림(처음 한 번은 번호를 누르면 뺀다고): ' + (await page.textContent('#toast')));
  const q2 = vreq.slice(k2).map(x => x.q).filter(q => thrOf(q).length);
  const loc = q2[q2.length - 1].locations[1];
  ok(loc.type === 'through' && loc.heading_tolerance === 90 && near(loc, AT.row10), '요청: 누른 곳이 지나는 점(through, 허용 ±90°)');
  const au2 = q2[q2.length - 1].costing_options.auto;
  ok(Math.abs(G.angDiff(loc.heading, G.brg(AT.row10, P.G))) < 1.5 && q2[q2.length - 1].alternates === 0 && !au2.shortest && !au2.use_distance, `한 곳이면 도착지 쪽(${loc.heading}°), 경로 옵션 그대로(추천 = 최적 길, 최단거리 아님)`);
  const cut = q2[0].locations[1].search_cutoff, mpp = await ev(lat => window.__navi.MV.mPerPx(lat), AT.row10[1]);
  ok(q2.length === 2 && q2.map(q => clsOf(q.locations[1])).join() === 'trunk,primary' && q2.every(q => q.locations[1].search_filter.exclude_ramp === true && q.locations[1].search_cutoff === cut),
    '먼저 고속도로·자동차전용도로, 없으면 큰길(진출입로 빼고) — 돈화문로는 큰길로 찾음');
  ok(Math.abs(cut - Math.max(40, Math.min(1500, 24 * mpp))) <= 1, `찾는 거리는 손가락 오차 24px = ${cut} m(지금 축척 ${mpp.toFixed(1)} m/px)`);
  const nLines = await ev(async () => { const s = window.__navi.MV.src('routes'); return s && s.getData ? (await s.getData()).features.length : -1; });
  ok(nLines === 4, `지도에도 4개 경로선: ${nLines}`);
  let pn = await pins();
  ok(pn.length === 1 && pn[0].n === '1' && /pin--pass/.test(pn[0].cls) && near(pn[0], AT.row10) && !(await page.$('.pin--via')), '지도에 지나는 곳 ①(찾는 동안의 흐린 고리는 번호로 바뀜)');
  ok((await page.textContent('.pass__head b')) === '지나는 곳 1곳' && (await chips()).join() === '1돈화문로' && !!(await page.$('#btnPassClear')), '목록 아래 ‘지나는 곳 1곳’ 칸: ① 돈화문로 · 초기화');
  ok(/여러 곳을 누르면 누른 차례대로 모두 지나는 길/.test(await page.textContent('.note')), '아래 설명: 여러 곳을 누르면 누른 차례대로 모두 지나는 길');
  await page.screenshot({ path: path.join(OUT, 'routes-2-pass.png') });

  console.log('③ 둘째 곳부터: 묻지 않고 모두 지나는 길 하나로');
  noMulti = true;
  let r = await passAt(AT.row9);
  noMulti = false;
  ok(!r.first && r.qs.every(q => thrOf(q).length === 2), '둘째 곳은 묻지 않고 두 곳을 함께 요청');
  const lv3 = r.qs.map(q => thrOf(q).map(clsOf).join('/'));
  // 차례는 누른 차례 [돈화문로(큰길로 찾아 둠), 율곡로2길(새 곳)]
  ok(lv3.join(' ') === 'primary/trunk primary/primary primary/- -/-', `새 곳만 큰길부터 한 단계씩, 마지막엔 모두 가까운 길로: ${lv3.join(' · ')}`);
  Lv = await listOf();
  ok(/^그곳까지 모두 지나는 길을 찾지 못해 넣지 않았습니다/.test(r.toast) && keysOf(Lv) === 'easy,main,hwy,row10(돈화문로)' && (await sel()) === 3 && (await chips()).join() === '1돈화문로' && (await pins()).length === 1,
    '모두 지나는 길이 없으면 그 곳은 넣지 않고 앞서 찾은 길 그대로: ' + r.toast);
  await page.click('#btnPassClear');
  await page.waitForTimeout(300);
  Lv = await listOf();
  ok(keysOf(Lv) === 'easy,main,hwy' && (await sel()) === 0 && !(await page.$('.pass')) && !(await pins()).length && /^지나는 곳을 모두 지웠습니다$/.test(await page.textContent('#toast')), `초기화: 지나는 곳·그 길을 지우고 추천 길로(${keysOf(Lv)})`);
  r = await passAt(Z1);
  ok(r.first && /^돈화문로를 지나는 최적 길을 넣었습니다$/.test(r.toast), '초기화한 뒤에는 다시 묻고 넣음: ' + r.toast);
  r = await passAt(Z2);
  const th3 = thrOf(r.q);
  ok(!r.first && th3.length === 2 && near(th3[0], Z1) && near(th3[1], Z2), '차례: 출발에서 더 가까운 청계천로를 나중에 눌렀어도 누른 차례대로(출발 → 돈화문로 → 청계천로 → 도착)');
  ok(Math.abs(G.angDiff(th3[0].heading, G.brg(Z1, Z2))) < 1.5 && Math.abs(G.angDiff(th3[1].heading, G.brg(Z2, P.G))) < 1.5, `곳마다 다음 곳 쪽 차로(${th3[0].heading}° · ${th3[1].heading}°)`);
  ok(clsOf(th3[0]) === 'primary' && clsOf(th3[1]) === 'primary' && r.qs.length === 2 && clsOf(thrOf(r.qs[0])[1]) === 'trunk' && clsOf(thrOf(r.qs[0])[0]) === 'primary', '앞서 넣은 곳은 찾아 둔 단계(큰길)로, 새 곳만 고속도로부터');
  ok(!r.q.costing_options.auto.shortest, '경로 옵션 그대로(추천 = 최적 길)');
  Lv = await listOf();
  ok(keysOf(Lv) === 'easy,main,hwy,zig(2곳)' && (await sel()) === 3 && /2곳 지나감/.test(await cardText(3)) && (await page.$$('.rcard')).length === 4, `앞서 찾은 길은 바꾸고 모두 지나는 길 하나만: ${keysOf(Lv)}`);
  ok(/^2곳을 차례대로 지나는 최적 길을 넣었습니다$/.test(r.toast), '알림: ' + r.toast);
  pn = await pins();
  ok((await chips()).join() === '1돈화문로,2청계천로' && pn.map(x => x.n).join() === '1,2' && near(pn[0], Z1) && near(pn[1], Z2), '지도·칸의 번호는 누른 차례: ① 돈화문로 ② 청계천로');
  ok((await page.textContent('.pass__head')).includes('지나는 곳 2곳') && /누른 차례대로 모두 지나는 최적 길/.test(await page.textContent('.pass__what')), '칸: 지나는 곳 2곳 · 누른 차례대로 모두 지나는 최적 길');
  const vis3 = await ev(() => {
    const r = q => document.querySelector(q).getBoundingClientRect();
    const b = r('#btnPassClear'), c = r('.rcard[aria-pressed="true"]'), body = r('#sheetBody'), go = r('.go');
    return b.top >= body.top && b.bottom <= go.top + 1 && c.bottom > body.top + 20 && c.top < go.top;
  });
  ok(vis3, '목록을 옮겨 고른 카드와 바로 아래 ‘초기화’ 단추가 보임(아래 ‘안내 시작’ 단추에 가리지 않음)');
  await ev(() => window.__navi.setSheetSize('full'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'routes-3-pass2.png') });
  await ev(() => window.__navi.setSheetSize('peek'));
  await page.waitForTimeout(400);
  await ev(() => { const t = window.__navi.S.trip; window.__navi.MV.fit(t.routes[t.sel].coords, { duration: 0 }); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, 'routes-3-pass2-map.png') });

  console.log('④ 하나 빼기·초기화·8곳까지');
  // 빼고 남은 곳으로는 조용히 다시 찾는다(알림은 ‘뺐습니다 · 되돌리기’ 하나) — 다 찾을 때까지
  const passIdle = n => page.waitForFunction(n => { const t = window.__navi.S.trip; return t && !t.passBusy && (t.pass || []).length === n && (!n || t.routes.some(r => r.via && r.via.n === n)); }, n, { timeout: 10000 });
  const toastIs = async re => { const x = await page.textContent('#toast'); return re.test(x) ? true : (console.log('  알림:', x), false); };
  let k4 = vreq.length;
  await page.click('.pass__x[aria-label="돈화문로 빼기"]');
  await passIdle(1);
  await page.waitForTimeout(250);
  let q4 = vreq.slice(k4).map(x => x.q);
  Lv = await listOf();
  ok(q4.length === 1 && thrOf(q4[0]).length === 1 && near(thrOf(q4[0])[0], Z2) && clsOf(thrOf(q4[0])[0]) === 'primary', '①을 빼면 남은 곳(찾아 둔 단계)으로 한 번 다시 찾음');
  ok((await chips()).join() === '1청계천로' && (await pins()).map(x => x.n).join() === '1' && keysOf(Lv).endsWith('(청계천로)') && Lv.length === 4 && await toastIs(/^① 돈화문로를 뺐습니다되돌리기$/), `남은 곳이 ①로: ① 청계천로, ${keysOf(Lv)} — 알림은 ‘① 돈화문로를 뺐습니다 · 되돌리기’`);
  k4 = vreq.length;
  await page.click('.pass__x[aria-label="청계천로 빼기"]');
  await page.waitForTimeout(400);
  Lv = await listOf();
  ok(vreq.length === k4 && keysOf(Lv) === 'easy,main,hwy' && !(await page.$('.pass')) && await toastIs(/^① 청계천로를 뺐습니다되돌리기$/), '마지막 곳을 빼면 초기화와 같음(요청 없음)');
  await ev(() => { const t = window.__navi.S.trip; t.pass = Array.from({ length: 8 }, (_, i) => ({ lat: 37.574, lon: 126.98 + i * 0.001, reach: 50, lvl: 2, name: '곳' + i })); });
  k4 = vreq.length;
  await press(AT.row10);
  await page.waitForFunction(() => /까지 넣을 수/.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
  ok(/^지나는 곳은 8곳까지 넣을 수 있습니다$/.test(await page.textContent('#toast')) && vreq.length === k4 && (await ev(() => window.__navi.S.trip.pass.length)) === 8, '8곳이 차면 더 넣지 않음(알림)');
  await ev(() => { window.__navi.S.trip.pass = []; });

  console.log('④-2 지도의 번호를 눌러 빼기·되돌리기(v5.1)');
  // 지도의 번호(지나는 곳 표시)를 누른다 — 위쪽 칸·아래 목록에 가려지지 않게 그곳을 가운데로
  const pinAt = async ([lon, lat]) => {
    await ev(p => window.__navi.MV.map.jumpTo({ center: p }), [lon, lat]);
    await page.waitForTimeout(300);
    return page.evaluateHandle(([lon, lat]) => window.__navi.MV.marks.pass.find(m => { const q = m.getLngLat(); return Math.abs(q.lng - lon) < 1e-4 && Math.abs(q.lat - lat) < 1e-4; }).getElement(), [lon, lat]);
  };
  const thrs = k => vreq.slice(k).map(x => x.q).filter(q => thrOf(q).length);
  await passAt(Z1);
  await passAt(Z2);
  let pe = await pinAt(Z2);
  const pAttr = await pe.evaluate(e => ({ role: e.getAttribute('role'), label: e.getAttribute('aria-label'), tab: e.tabIndex, pe: getComputedStyle(e).pointerEvents, hit: (() => { const r = e.getBoundingClientRect(), x = r.right + 8, y = r.top + r.height / 2, t = document.elementFromPoint(x, y); return t === e ? true : (t ? t.className || t.tagName : 'none') + ' @' + Math.round(x) + ',' + Math.round(y) + ' r=' + JSON.stringify([Math.round(r.left), Math.round(r.top), Math.round(r.width)]); })() }));
  ok(pAttr.role === 'button' && pAttr.tab === 0 && pAttr.pe === 'auto' && pAttr.label === '2번 지나는 곳 청계천로 빼기' && pAttr.hit === true, `번호는 누를 수 있는 단추(‘${pAttr.label}’, 둘레 8px 바깥까지 누름) ${JSON.stringify(pAttr)}`);
  let k5 = vreq.length;
  await pe.click();
  await passIdle(1);
  await page.waitForTimeout(250);
  let q5 = thrs(k5);
  Lv = await listOf();
  ok(q5.length === 1 && thrOf(q5[0]).length === 1 && near(thrOf(q5[0])[0], Z1) && (await chips()).join() === '1돈화문로' && (await pins()).map(x => x.n).join() === '1' && keysOf(Lv).endsWith('(돈화문로)') && (await sel()) === 3,
    `②를 누르면 그곳을 빼고 남은 곳으로 다시 찾음: ${keysOf(Lv)}`);
  ok(await toastIs(/^② 청계천로를 뺐습니다되돌리기$/) && (await page.$eval('#toast', e => e.classList.contains('toast--act') && getComputedStyle(e).pointerEvents === 'auto')), '알림: ② 청계천로를 뺐습니다 · 되돌리기(누를 수 있음)');
  ok((await ev(() => window.__navi.S.trip.pass.length)) === 1 && !(await page.$('#dlgAlt')), '번호를 누른 것은 지도 길게 누르기·경로 고르기로 번지지 않음');
  await page.screenshot({ path: path.join(OUT, 'routes-3b-pass-undo.png') });
  k5 = vreq.length;
  await page.click('#toast .toast__act');
  await passIdle(2);
  await page.waitForTimeout(250);
  q5 = thrs(k5);
  pn = await pins();
  ok(q5.length === 1 && thrOf(q5[0]).length === 2 && near(thrOf(q5[0])[0], Z1) && near(thrOf(q5[0])[1], Z2) && clsOf(thrOf(q5[0])[1]) === 'primary', '되돌리기: 그 차례(②)에 다시 넣고, 찾아 둔 단계(큰길)로 한 번에 다시 찾음');
  ok((await chips()).join() === '1돈화문로,2청계천로' && pn.map(x => x.n).join() === '1,2' && near(pn[1], Z2) && await toastIs(/^2곳을 차례대로 지나는 최적 길을 넣었습니다$/) && !(await page.$eval('#toast', e => e.classList.contains('toast--act'))), '되돌린 뒤: ① 돈화문로 ② 청계천로, 알림은 넣었습니다(단추 없음)');
  // 오른쪽 클릭(길게 누르기)은 번호 위에서 하면 아무것도 하지 않음, 키보드 Enter 로도 뺌
  pe = await pinAt(Z1);
  k5 = vreq.length;
  await pe.click({ button: 'right' });
  await page.waitForTimeout(500);
  ok(vreq.length === k5 && (await ev(() => window.__navi.S.trip.pass.length)) === 2 && !(await page.$('#dlgAlt')), '번호 위에서 길게 누르기(오른쪽 클릭)는 곳을 더 넣지 않음');
  await pe.focus();
  await page.keyboard.press('Enter');
  await passIdle(1);
  await page.waitForTimeout(250);
  ok((await chips()).join() === '1청계천로' && await toastIs(/^① 돈화문로를 뺐습니다되돌리기$/), '키보드: 번호에서 Enter 로 ① 빼기');
  // 남은 하나를 빼면 초기화와 같음(요청 없음) — 되돌리면 다시 넣고 찾음
  pe = await pinAt(Z2);
  k5 = vreq.length;
  await pe.click();
  await passIdle(0);
  await page.waitForTimeout(250);
  Lv = await listOf();
  ok(vreq.length === k5 && keysOf(Lv) === 'easy,main,hwy' && !(await page.$('.pass')) && !(await pins()).length && await toastIs(/^① 청계천로를 뺐습니다되돌리기$/), '하나 남은 ①을 누르면 모두 지운 것과 같음(요청 없음)');
  await page.click('#toast .toast__act');
  await passIdle(1);
  await page.waitForTimeout(250);
  ok((await chips()).join() === '1청계천로' && (await pins()).map(x => x.n).join() === '1' && keysOf(await listOf()).endsWith('(청계천로)'), '되돌리면 다시 넣고 그 길을 찾음');
  // 알림이 사라진 뒤에는 누를 수 없음(지도를 가리지 않게)
  await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 8000 });
  ok(await page.$eval('#toast', e => getComputedStyle(e).pointerEvents === 'none'), '알림이 사라지면 그 자리는 지도를 가리지 않음');
  await page.click('#btnPassClear');
  await page.waitForTimeout(300);

  console.log('⑤ 지나는 곳 길로 안내');
  await passAt(Z1);
  await passAt(Z2);
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  let nav = await ev(() => { const n = window.__navi.S.nav; return { dur: Math.round(n.route.duration), via: n.route.via && n.route.via.n, kind: n.follow && n.follow.kind, same: !!n.follow && n.follow.track === n.route.coords, pins: window.__navi.MV.marks.pass.length + document.querySelectorAll('.pin--pass, .pin--via').length }; });
  ok(DUR[nav.dur] === 'zig' && nav.via === 2, `두 곳을 모두 지나는 길(zig)로 안내: ${DUR[nav.dur]}`);
  ok(nav.kind === 'route' && nav.same && nav.pins === 0, '벗어나면 되돌아갈 길 = 그 길, 안내 중에는 지나는 곳 표시 없음');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  // 지나는 곳을 찾는 중에 안내를 시작하면 그 요청은 그만
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await idle();
  slowVia = 2000;
  await press(AT.row10);
  await page.waitForSelector('#dlgAlt');
  await page.click('#dialog .btn--primary');
  await page.waitForSelector('.pin--via');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  await page.waitForTimeout(2500);
  nav = await ev(() => { const n = window.__navi.S, t = n.trip; return { dur: Math.round(n.nav.route.duration), n: t.routes.length, aborted: t.passCtl.signal.aborted, pin: !!document.querySelector('.pin--via, .pin--pass') }; });
  ok(DUR[nav.dur] === 'easy' && nav.n === 3 && nav.aborted && !nav.pin, `찾던 지나는 길은 넣지 않고 고른 길(추천)로 안내(목록 ${nav.n}가지)`);
  slowVia = 0;
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('⑥ 취소·장소 보기·경로 옵션·도보');
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await idle();
  await page.waitForTimeout(1200);
  const k6 = vreq.length;
  await press(AT.row10);
  await page.waitForSelector('#dlgAlt');
  await page.click('#dialog .btn:text-is("취소")');
  await page.waitForTimeout(1500);
  ok((await ev(() => window.__navi.S.screen)) === 'preview' && (await listOf()).length === 3 && vreq.length === k6 && !(await page.$('.pass')), '취소하면 그대로(요청 없음)');
  await page.click('.prefs button:text-is("무료도로")');
  await idle();
  r = await passAt(AT.row10);
  const au = r.q.costing_options.auto;
  ok(au.use_tolls === 0 && !au.use_distance && !au.shortest && /^돈화문로를 지나는 무료도로 길을 넣었습니다$/.test(r.toast), '경로 옵션(무료도로)도 지나는 길에: use_tolls 0 · ' + r.toast);
  const k6b = vreq.length;
  await ev(() => { document.getElementById('toast').textContent = ''; });
  await page.click('.prefs button:text-is("최단거리")');
  await idle();
  await page.waitForFunction(re => new RegExp(re).test(document.getElementById('toast').textContent), DONE.source, { timeout: 10000 });
  await page.waitForTimeout(300);
  const q6 = vreq.slice(k6b).map(x => x.q).filter(q => thrOf(q).length);
  ok(q6.length === 1 && q6[0].costing_options.auto.shortest === true && near(thrOf(q6[0])[0], AT.row10) && (await chips()).join() === '1돈화문로' && keysOf(await listOf()).endsWith('(돈화문로)'),
    '경로 옵션을 바꿔도 지나는 곳은 남아 그 곳으로 다시 찾음(최단거리: shortest)');
  await page.click('#btnPassClear');
  await page.waitForTimeout(300);
  await press(AT.row9);
  await page.waitForSelector('#dlgAlt');
  await page.click('#dlgAlt');
  await page.waitForFunction(() => window.__navi.S.screen === 'place');
  ok(/선택한 위치|율곡로/.test(await page.textContent('#sheetBody')), '‘장소 보기’는 예전처럼 그곳 장소 카드');
  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await fix(P.A[0], P.A[1]);
  await page.waitForTimeout(400);
  await page.click('.chip--work');
  await page.waitForSelector('.rcard');
  await idle();
  await passAt(AT.row10);
  await page.click('#mode-walk');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && t.mode === 'walk' && !t.loading && t.routes.length > 0; }, null, { timeout: 20000 });
  ok(!(await page.$('.pass')) && !(await pins()).length && (await ev(() => window.__navi.S.trip.pass.length)) === 0, '도보로 바꾸면 지나는 곳은 지움');
  ok(!/길게 누르면/.test(await page.textContent('.note')), '도보: 지나는 곳 설명 없음');
  await press(AT.row10);
  await page.waitForFunction(() => window.__navi.S.screen === 'place', null, { timeout: 5000 });
  ok(!(await page.$('#dlgAlt')), '도보는 묻지 않고 예전처럼 장소 카드');

  console.log('⑦ 즐겨찾는 경로도 함께');
  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await fix(P.A[0], P.A[1]);
  await page.waitForTimeout(400);
  const half = T.hwy.coords.slice(0, Math.floor(T.hwy.coords.length / 2));
  const fr = (id, name, key, o = {}) => ({ id, name, from: { name: '집', ...A0 }, dest: { name: '대학로 사무실', ...G0 }, track: enc(T[key].coords), len: Math.round(T[key].len), roads: [], mode: 'car', ts: now - 20 * DAY, n: 0, ...o });
  await ev(f => { window.__navi.store.froutes = f; window.__navi.renderChips(); }, [
    fr('f1', '단골길', 'past', { n: 3 }),                       // 다른 길 → 카드로
    fr('f2', '큰길로', 'main', { n: 1 }),                       // 가장 빠른 길과 같음 → 그 카드에 표시만
    { ...fr('f3', '다른 곳', 'hwy', { n: 9 }), track: enc(half), dest: { name: '다른 곳', lat: half[half.length - 1][1], lon: half[half.length - 1][0] } },
    fr('f4', '걸어서', 'row6', { n: 5, mode: 'walk' }),
  ]);
  const v7 = vreq.length;
  await page.click('.chip--work');
  await page.waitForSelector('.favwait');
  // 즐겨찾는 경로는 단골길 → 큰길로 차례로 찾는다. 시험 기계가 바쁘면 읽기 전에 단골길을 이미 끝냈을 수 있어 둘 다 받는다
  ok(/즐겨찾는 경로 ‘(단골길|큰길로)’도 찾는 중/.test(await page.textContent('.favwait')), '보통 3가지를 먼저 보여 주고 이어서: ' + (await page.textContent('.favwait')));
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.favWait === null && t.routes.length; }, null, { timeout: 20000 });
  await page.waitForTimeout(300);
  let L7 = await listOf();
  ok(keysOf(L7) === 'easy,main★큰길로,hwy,past★단골길' && (await sel()) === 0, `3가지 뒤에 즐겨찾는 경로(보이던 길과 같으면 그 카드에 표시): ${keysOf(L7)}`);
  ok(/★ 단골길/.test(await cardText(3)) && /즐겨찾는 경로 그대로/.test(await cardText(3)) && /★ 큰길로/.test(await cardText(1)), '카드: ★ 단골길 · 즐겨찾는 경로 그대로, 가장 빠른 길에 ★ 큰길로');
  const q7 = vreq.slice(v7).map(x => x.q);
  const th7 = q7.filter(q => q.locations.some(l => l.type === 'through'));
  ok(q7.length === 4 && th7.length === 2, `요청: 보통 2 + 즐겨찾는 경로 2(도착지가 다른 것·도보는 빼고): ${q7.length}`);
  ok(!(await page.$('.favwait')), '다 찾으면 ‘찾는 중’ 줄 없음');
  await ev(() => window.__navi.setSheetSize('full'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'routes-4-fav.png') });
  await ev(() => window.__navi.setSheetSize('peek'));
  await page.waitForTimeout(400);
  await page.click('.rcard >> nth=3');
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
  nav = await ev(() => { const n = window.__navi.S.nav; return { dur: Math.round(n.route.duration), kind: n.follow && n.follow.kind, fav: n.follow && n.follow.favId, cnt: window.__navi.store.froutes.find(x => x.id === 'f1').n }; });
  ok(DUR[nav.dur] === 'past' && nav.kind === 'track' && nav.fav === 'f1' && nav.cnt === 4, `즐겨찾는 경로 카드로 안내: 벗어나면 그 기록으로, 쓴 횟수 ${nav.cnt}`);
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('⑧ 벗어나면 고른 경로로 되돌아가기');
  const hw = T.hwy.coords, hcum = G.cumDist(hw);
  const onHwy = d => G.pointAt(hw, hcum, d).p;
  const startHwy = async () => {
    await fix(P.A[0], P.A[1]);
    await page.click('.chip--work');
    await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.favWait === null && t.routes.length; }, null, { timeout: 20000 });
    await page.click('.rcard >> nth=2');
    await page.click('#btnStart');
    await page.waitForFunction(() => window.__navi.S.nav && !window.__navi.S.nav.sim);
    ok(DUR[await ev(() => Math.round(window.__navi.S.nav.route.duration))] === 'hwy' && (await ev(() => window.__navi.S.nav.follow.kind)) === 'route', '도시고속화도로 길(셋째 카드)로 안내 시작');
    for (let d = 0; d <= 400; d += 25) { const p = onHwy(d); await fix(p[0], p[1], { speed: 12 }); await page.waitForTimeout(25); }
  };
  // 경로에서 동쪽으로 250 m 벗어나 계속 감 → 이탈(처음 두 번은 GPS 튐으로 본다)
  const wander = async rr => {
    for (let k = 0; k < 40 && !(await ev(x => window.__navi.S.nav && window.__navi.S.nav.rr >= x, rr)); k++) { const p = onHwy(400 + k * 15); await fix(p[0] + 0.0028, p[1], { speed: 12, heading: 180 }); await page.waitForTimeout(450); }
    await page.waitForFunction(x => window.__navi.S.nav && window.__navi.S.nav.rr >= x, rr, { timeout: 15000 });
    await page.waitForTimeout(300);
  };
  await ev(() => { window.__said.length = 0; });
  await startHwy();
  let b8 = vreq.length;
  await wander(1);
  let q8 = vreq.slice(b8).map(x => x.q);
  const back = q8.find(q => q.locations.some(l => l.type === 'through'));
  const offs = back ? back.locations.filter(l => l.type === 'through').map(l => G.nearestOnLine(hw, [l.lon, l.lat]).d) : [];
  ok(back && offs.length >= 1 && Math.max(...offs) < 25, `다시 찾을 때 고른 경로 위 ${offs.length}곳을 지나게(고른 경로에서 최대 ${Math.round(Math.max(...offs, 0))} m)`);
  nav = await ev(() => { const n = window.__navi.S.nav; return { dur: Math.round(n.route.duration), kind: n.follow && n.follow.kind }; });
  ok(DUR[nav.dur] === 'hwy' && nav.kind === 'route', '다시 찾은 길도 고른 경로(되돌아갈 길 그대로 둠)');
  ok(await ev(() => window.__said.includes('원래 경로로 돌아가도록 안내합니다')), '음성: 원래 경로로 돌아가도록 안내합니다');
  // 2.5 km 넘게 벗어남 → 새 경로
  b8 = vreq.length;
  for (let k = 0; k < 40 && !(await ev(() => window.__navi.S.nav && window.__navi.S.nav.rr >= 2)); k++) { await fix(P.A[0] + 0.07, P.A[1] - 0.03 - k * 0.0002, { speed: 12, heading: 180 }); await page.waitForTimeout(450); }
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.rr >= 2, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  q8 = vreq.slice(b8).map(x => x.q);
  ok(!(await ev(() => window.__navi.S.nav.follow)) && /원래 경로에서 많이 벗어나 새 경로로 안내합니다/.test(await page.textContent('#toast')), '2.5 km 넘게 벗어나면 새 경로(알림)');
  ok(q8.length && q8.every(q => !q.locations.some(l => l.type === 'through')), '새 경로 요청에는 지나는 점 없음');
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');
  // 되돌아가는 길이 훨씬 오래 걸리면(놓친 고속도로 출구처럼) 새 경로와 견주어 새 경로
  await ev(() => { window.__said.length = 0; });
  await startHwy();
  slowBack = 1500;
  b8 = vreq.length;
  await wander(1);
  slowBack = 0;
  q8 = vreq.slice(b8).map(x => x.q);
  const kinds = q8.map(q => (q.locations.some(l => l.type === 'through') ? 'back' : 'fresh')).join(',');
  nav = await ev(() => { const n = window.__navi.S.nav; return { dur: Math.round(n.route.duration), follow: !!n.follow }; });
  const tt = await page.textContent('#toast');
  ok(kinds === 'back,fresh' && DUR[nav.dur] === 'main' && !nav.follow, `되돌아가기(25분 넘게 더) → 새 경로와 견주어 새 경로: 요청 ${kinds}, ${DUR[nav.dur]}`);
  ok(/^원래 경로로 돌아가면 \d+분 더 걸려 새 경로로 안내합니다$/.test(tt) && (await ev(() => window.__said.includes('새 경로로 안내합니다'))), '알림: ' + tt);
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('⑨ 고속도로 곁을 눌러도 고속도로로(손가락 오차는 축척 따라)');
  await fix(P.A[0], P.A[1]);
  await page.click('.chip--work');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.favWait === null && t.routes.length; }, null, { timeout: 20000 });
  const SIDE = [126.987, 37.5612];      // 도시고속화도로 북쪽 78 m 옆길(고가옆길) 위
  await ev(p => window.__navi.MV.map.jumpTo({ center: p, zoom: 13 }), SIDE);
  await page.waitForTimeout(500);
  let k9 = vreq.length;
  r = await passAt(SIDE);
  let q9 = vreq.slice(k9).map(x => x.q).filter(q => q.locations.length === 3);
  const l9 = q9[0] && q9[0].locations[1];
  ok(q9.length === 1 && l9.search_filter.min_road_class === 'trunk' && l9.search_cutoff >= 150 && l9.search_cutoff <= 220, `넓게 볼 때(확대 13): ${l9 && l9.search_cutoff} m 안의 고속도로·자동차전용도로를 찾음`);
  let L9 = await listOf();
  // (페이지를 새로 연 뒤 처음 넣은 곳이라 ‘번호를 누르면 뺄 수 있다’는 말이 한 번 붙는다)
  ok(/^도시고속화도로를 지나는 최적 길은 목록에 있던 길입니다\. 지도의 번호를 누르면 뺄 수 있습니다$/.test(r.toast) && keysOf(L9).includes('hwy(도시고속화도로)') && !keysOf(L9).includes('side'), `옆 작은 길(고가옆길)을 지나며 나갔다 들어오지 않고 도시고속화도로를 타는 길: ${keysOf(L9)} — 알림: ${r.toast}`);
  await page.click('#btnPassClear');
  await ev(p => window.__navi.MV.map.jumpTo({ center: p, zoom: 17 }), SIDE);
  await page.waitForTimeout(500);
  k9 = vreq.length;
  r = await passAt(SIDE);
  q9 = vreq.slice(k9).map(x => x.q).filter(q => q.locations.length === 3);
  const cls = q9.map(q => clsOf(q.locations[1])).join(',');
  L9 = await listOf();
  ok(r.first && cls === 'trunk,primary' && q9[0].locations[1].search_cutoff === 40 && /^고가옆길을 지나는 최적 길을 넣었습니다$/.test(r.toast) && keysOf(L9).endsWith('side(고가옆길)'), `크게 확대해 누르면(확대 17, 40 m 안) 그 작은 길: 요청 ${cls}, ${keysOf(L9)}`);
  await page.screenshot({ path: path.join(OUT, 'routes-5-side.png') });

  console.log('⑩ 모의 주행 ×10·×20');
  await page.click('.go .btn:has-text("모의")');
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.sim && window.__navi.S.nav.simObj);
  const sb = await page.$$eval('#simbar .seg button', a => a.map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' '));
  ok(sb === '×1* ×2 ×4 ×10 ×20', '모의 주행 속도: ' + sb);
  const fits = await ev(() => { const b = document.getElementById('simbar'), r = b.getBoundingClientRect(); return [...b.children].every(c => { const q = c.getBoundingClientRect(); return q.right <= r.right + 1 && q.left >= r.left - 1; }) && b.scrollWidth <= b.clientWidth + 1; });
  ok(fits, '다섯 단추가 한 줄에 들어감(휴대폰 폭 390px)');
  await page.screenshot({ path: path.join(OUT, 'routes-6-sim.png') });
  const fitsAt = async (w, h) => {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    return ev(() => { const b = document.getElementById('simbar'), r = b.getBoundingClientRect(); const kids = [...b.children].filter(c => getComputedStyle(c).display !== 'none');
      return { ok: kids.every(c => { const q = c.getBoundingClientRect(); return q.right <= r.right + 1 && q.left >= r.left - 1 && q.height <= 44; }) && b.scrollWidth <= b.clientWidth + 1, h: Math.round(r.height) }; });
  };
  const f360 = await fitsAt(360, 780);
  await page.screenshot({ path: path.join(OUT, 'routes-6-sim-360.png') });
  const fLand = await fitsAt(780, 340);
  await page.screenshot({ path: path.join(OUT, 'routes-6-sim-land.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  ok(f360.ok && fLand.ok, `좁은 휴대폰(360px)·가로 화면(780×340)에서도 한 줄(높이 ${f360.h}·${fLand.h}px)`);
  // 빠르기를 바꾼 다음에 센다(바꾸기 직전 ×1 에서 나온 말이 끼지 않게)
  await page.click('#simbar .seg button:text-is("×20")');
  const s0 = await ev(() => ({ d: window.__navi.S.nav.simObj.d, c: window.__cancels, k: window.__said.length }));
  const t0 = Date.now();
  await page.waitForTimeout(1500);
  const s1 = await ev(() => { const n = window.__navi.S.nav, o = n.simObj; return { d: o.d, f: o.factor, iv: o.interval, on: n.lastSt.on, est: !!n.lastSt.est, ended: o.ended, c: window.__cancels, k: window.__said.length, pr: document.querySelector('#simbar .seg button[aria-pressed="true"]').textContent }; });
  const secs = (Date.now() - t0) / 1000;
  ok(s1.f === 20 && s1.iv === 100 && s1.pr === '×20', `×20: 0.1초마다 위치(가상 2초씩)`);
  ok(s1.ended || (s1.d - s0.d) / secs > 150, `빠르게 감: ${Math.round(s1.d - s0.d)} m / ${secs.toFixed(1)}초`);
  ok(s1.ended || (s1.on && !s1.est), '빨리 가도 GPS 튐으로 보지 않고 경로 위로');
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.simObj.ended, null, { timeout: 20000 }).catch(() => {});
  const s2 = await ev(() => ({ c: window.__cancels, k: window.__said.length }));
  ok(s2.k > s0.k && s2.c - s0.c >= s2.k - s0.k, `×10 이상: 말할 때마다 밀린 말을 버림(안내 ${s2.k - s0.k}번, 끊기 ${s2.c - s0.c}번)`);
  await ev(() => window.__navi.finishNav(false));
  await page.waitForFunction(() => window.__navi.S.screen === 'home');

  ok(!errors.length, '오류 없음' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
  console.log(`\ne2e-routes: ${n}개 통과`);
})().catch(e => { console.error(e); process.exit(1); });
