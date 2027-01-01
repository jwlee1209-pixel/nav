// 지하철 출구·걷는 길·갈아타기 시험(가짜 네트워크, v7.4): node test/e2e-exit.js
//  · 추천 순서: 갈아타기 한 번 더는 5분 이상 빠를 때만 앞에, 첫 카드에 까닭
//  · 고른 카드 아래 ‘가는 방법’(나갈 출구 번호·정류장 번호·역 안에서 갈아타기·빠른 환승), 걷는 길은 고른 길만 묻고 같은 구간은 다시 묻지 않음, 지도(출구 번호표·걷는 길)
//  · 걷는 길이 훨씬 길면 다시 늘어놓기(손으로 고른 길이 없을 때)
//  · 모의 이동: 타기 전·타고 가는 중·내릴 때의 출구 번호, ‘출구로 나가기’, 정류장까지 회전 안내, ‘그 다음’을 누르면 가는 방법 모두
//  · 실제 안내: 입구까지 → (위치가 끊긴 지하) 시간으로 짐작 → 나온 출구에서 잡힘 → 회전 안내 → 길을 벗어나면 지금 자리에서 다시 → 정류장
//  · 경로 서버가 응답하지 않을 때(곧은 점선 그대로), 320px 화면, 밤 화면
//  · 빠른 하차(v7.5): 나갈 출구에 가까운 문을 가는 방법·기다릴 때·타고 가는 중에, 말로도
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const WEB = path.join(__dirname, '..', 'dist', 'web', 'navi');
const BASE = 'https://jwlee1209-pixel.github.io/nav/';
const TYPES = { html: 'text/html; charset=utf-8', json: 'application/json', js: 'application/javascript', png: 'image/png' };
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };

async function newPage(browser, { width = 390, theme = 'day', opt = {} } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'] });
  await context.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html', fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }, body: fs.readFileSync(fp) });
  });
  const log = await mock.install(context, { bike: true, odsay: F.odsayExitPaths, ...opt });
  await context.addInitScript(th => {
    window.__said = []; window.__shift = 0;
    const real = Date.now.bind(Date); Date.now = () => real() + window.__shift;      // 지하에서 보낸 시간을 건너뛰기
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: th, odsayKey: 'TEST/key+=', mode: 'transit' }, meta: { ko: 1 } }));
  }, theme);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const go = async d => { await page.evaluate(x => window.__navi.startTrip(x), d); await page.waitForSelector('.rcard--tr', { timeout: 10000 }); };
  const ways = () => page.waitForFunction(() => { const x = window.__navi.S.trip.tr, l = x.list[x.sel].legs; return l.filter(q => q.kind === 'walk').every(q => q.way || q.noWay); }, null, { timeout: 15000 });
  const order = () => page.$$eval('.rcard--tr', xs => xs.map(x => x.dataset.id));
  const steps = () => page.$$eval('#trSteps .trstep', xs => xs.map(x => [x.querySelector('.exitno') ? x.querySelector('.exitno').textContent : '', x.querySelector('b').textContent.replace(/\s+/g, ' ').trim(), x.querySelector('small').textContent.replace(/\u00a0/g, ' ')]));
  const walks = () => log.filter(x => x === 'valhalla-costing pedestrian').length;
  const panel = () => page.evaluate(() => { const q = s => document.querySelector(s), n = window.__navi.S.nav, v = n && n.tg ? n.tg.view() : null; return { scr: window.__navi.S.screen, st: v ? `${v.k}:${v.phase}` : '', est: v && v.est, icon: q('#mpIcon .tric--exit') ? 'exit' : q('#mpIcon').dataset.k.replace(/^turn.*/, 'turn'),
    big: q('#mpDist').textContent + q('#mpUnit').textContent, title: q('#mpTitle').textContent, sub: q('#mpSub').textContent.replace(/\u00a0/g, ' '), hint: q('#nexthint').hidden ? '' : q('#nexthint').innerText.replace(/\n+/g, ' '), btn: q('#gNext').textContent, banner: q('#banner').hidden ? '' : q('#banner').textContent }; });
  const said = () => page.evaluate(() => window.__said.slice());
  const at = async (lat, lon, ms = 1000, acc = 8) => { await context.setGeolocation({ latitude: lat, longitude: lon, accuracy: acc }); await page.waitForTimeout(ms); };
  return { context, page, log, errors, go, ways, order, steps, walks, panel, said, at };
}

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  console.log('경로 화면');
  let x = await newPage(browser);
  let { page, log, go, ways, order, steps, walks, panel, said, at } = x;
  await go(F.EXD);
  const o1 = await order(), why = await page.$$eval('.rcard--tr', cs => cs.map(c => (c.querySelector('.rcard__via--why') || {}).textContent || ''));
  t('추천: 35분·환승 1번 → 40분·환승 없음 → 34분·환승 2번(5분 이상 빠르지 않은 갈아타기는 뒤로)', () => assert.deepStrictEqual(o1, ['tr1', 'tr2', 'tr0']));
  t('첫 카드에 까닭', () => assert.deepStrictEqual(why, ['가장 빠른 길보다 1분 더 걸리지만 1번 덜 갈아탑니다', '', '']));
  await ways();
  const s1 = await steps();
  t('가는 방법: 들어갈 출구 → 2호선(방면) → 6번 출구로 나가 정류장(번호) → 버스 → 목적지', () => {
    assert.deepStrictEqual(s1.map(r => [r[0], r[1]]), [['', '걷기 4분'], ['', '2호선 다온역 → 마루역'], ['6', '6번 출구로 나가 걷기 4분'], ['', '146·8146번 마루역6·7번출구 → 은하수공원'], ['', '걷기 4분']]);
    assert(/^다온역 3번 출구까지 \d+m$/.test(s1[0][2]), s1[0][2]);
    assert.strictEqual(s1[1][2], '라온 방면 · 2개 역 6분 · 배차 약 6분');
    assert(/^마루역6·7번출구 정류장\(22-009\)까지 \d+m$/.test(s1[2][2]), s1[2][2]);
    assert.strictEqual(s1[3][2], '정류장 22-009 · 별빛마을·구름아파트 방면 · 2정거장 10분 · 배차 약 10분');
  });
  t('걷는 길은 고른 길의 세 구간만 물음', () => assert.strictEqual(walks(), 3));
  const feats = () => page.evaluate(() => window.__navi.MV.map.getSource('transit').serialize().data.features.map(f => ({ k: f.properties.k, name: f.properties.name || '', n: f.geometry.coordinates.length })));
  const f1 = await feats();
  t('지도: 들어갈 출구 3·나갈 출구 6 번호표, 걷는 선은 꺾인 길', () => { assert.deepStrictEqual(f1.filter(f => f.k === 'exit').map(f => f.name).sort(), ['3', '6']); assert(f1.filter(f => f.k === 'walk').some(f => f.n > 3), JSON.stringify(f1.filter(f => f.k === 'walk'))); });
  await page.screenshot({ path: path.join(OUT, 'exit-1-list.png') });
  await page.click('.rcard--tr[data-id="tr0"]');
  await ways();
  const s0 = await steps(), below = await page.evaluate(() => document.querySelector('#trSteps').previousElementSibling.dataset.id);
  t('다른 카드를 고르면 그 카드 아래로: 역 안에서 갈아타기 한 줄, 빠른 환승 자리', () => {
    assert.strictEqual(below, 'tr0');
    assert.deepStrictEqual(s0[2].slice(1), ['5호선으로 갈아타기', '라온역 안에서 걷기 약 2분']);
    assert.strictEqual(s0[1][2], '라온 방면 · 1개 역 3분 · 배차 약 6분 · 빠른 환승 3-2');
    assert.deepStrictEqual([s0[4][0], s0[4][1]], ['2', '2번 출구로 나가 걷기 2분']);
  });
  const w0 = walks();
  await page.click('.rcard--tr[data-id="tr1"]');
  await page.waitForTimeout(900);
  t('이미 받은 걷는 길은 다시 묻지 않음', () => assert.strictEqual(walks(), w0));
  await page.click('#plan .prefs button:has-text("빠른 순")');
  const o2 = await order(), why2 = await page.$$eval('.rcard__via--why', xs => xs.length);
  t('빠른 순: 34 → 35 → 40분, 까닭 줄 없음, 고른 길은 그대로', () => { assert.deepStrictEqual([o2, why2], [['tr0', 'tr1', 'tr2'], 0]); });
  const keep = await page.evaluate(() => document.querySelector('#trSteps').previousElementSibling.dataset.id);
  t('정렬을 바꿔도 가는 방법은 고른 길 아래', () => assert.strictEqual(keep, 'tr1'));

  console.log('모의 이동');
  await page.evaluate(() => { window.__simFactor = 20; window.__said.length = 0; });
  await page.click('text=모의 이동');
  await page.waitForFunction(() => window.__navi.S.screen === 'guide');
  const seen = [], shot = {};
  let dlg = null;
  for (const t0 = Date.now(); Date.now() - t0 < 60000;) {
    const p = await panel();
    if (p.scr !== 'guide') break;
    seen.push(p);
    if (p.st === '1:ride' && !dlg) {
      await page.click('#nexthint');
      dlg = await page.evaluate(() => { const b = document.querySelector('#dialog .trlist'); return b && { n: b.querySelectorAll('.trstep').length, now: b.querySelector('.is-now b').textContent.replace(/\s+/g, ' ').trim(), past: b.querySelectorAll('.is-past').length, exit: [...b.querySelectorAll('.exitno')].map(e => e.textContent).join() }; });
      await page.screenshot({ path: path.join(OUT, 'exit-2-dialog.png') });
      await page.click('#navStepsClose');
    }
    for (const [k, on] of [['3-ride', p.st === '1:ride'], ['4-exit', p.st === '2:exit'], ['5-turn', p.st === '2:walk' && p.icon === 'turn']]) if (on && !shot[k]) { shot[k] = true; await page.screenshot({ path: path.join(OUT, `exit-${k}.png`) }); }
    await page.waitForTimeout(60);
  }
  const of = st => seen.filter(p => p.st === st);
  t('타고 가는 중: 내려서 몇 번 출구인지, 그 다음에도 출구와 갈아탈 버스', () => { const p = of('1:ride')[0]; assert(/· 내려서 6번 출구$/.test(p.sub), p.sub); assert.strictEqual(p.hint, '그 다음 6번 출구 146·8146번 버스로 갈아타기 ›'); });
  t('‘그 다음’을 누르면 가는 방법 모두(지금 단계 표시, 지난 것은 흐리게)', () => assert.deepStrictEqual(dlg, { n: 5, now: '2호선 다온역 → 마루역', past: 1, exit: '6' }));
  t('내리면: 6번 출구(노란 표지), 마루역 밖으로 나가기, 나가서 갈 정류장, ‘나왔어요’ 단추', () => {
    const p = of('2:exit')[0];
    assert.deepStrictEqual([p.icon, p.big, p.title, p.btn], ['exit', '6번 출구', '마루역 밖으로 나가기', '나왔어요']);
    assert(/^나가서 마루역6·7번출구 정류장까지 \d+m$/.test(p.sub), p.sub);
  });
  t('나온 뒤: 다음 회전과 정류장까지 남은 거리', () => { const p = of('2:walk').find(q => q.icon === 'turn'); assert(p && /회전$/.test(p.title) && /^마루역6·7번출구 정류장까지 \d+m$/.test(p.sub), JSON.stringify(p)); });
  t('버스 기다림: 정류장 번호와 방면', () => { const p = of('3:wait')[0]; assert.deepStrictEqual([p.title, p.sub], ['146·8146번 버스 타기', '마루역6·7번출구 정류장(22-009) · 별빛마을·구름아파트 방면 · 배차 약 10분']); });
  const S1 = await said();
  t('말: 탈 때·내리기 전·내릴 때마다 6번 출구, 나온 뒤 정류장까지 걸어가라는 말과 회전', () => {
    for (const w of ['2개 역 가서 마루역에서 내려 6번 출구로 나가 146번이나 8146번 버스로 갈아탑니다', '다음 역, 마루역에서 내리세요. 6번 출구로 나가 146번이나 8146번 버스로 갈아탑니다', '마루역입니다. 내리세요. 6번 출구로 나가세요']) assert(S1.some(v => v.includes(w)), w + ' :: ' + S1.join(' / '));
    const i = S1.findIndex(v => v.startsWith('마루역6·7번출구 정류장까지')), j = S1.findIndex(v => v.startsWith('마루역6·7번출구 정류장에서 146번이나'));
    assert(i > S1.findIndex(v => v.startsWith('마루역입니다')) && j > i, S1.join(' / '));
    assert(S1.slice(i, j).some(v => /회전입니다/.test(v)), S1.slice(i, j + 1).join(' / '));
  });
  t('떨어진 경로 말(‘경로가 30미터 떨어져 있습니다’) 없음, 끝까지 도착', () => { assert(!S1.some(v => /떨어져 있습니다/.test(v)), S1.join(' / ')); assert(S1[S1.length - 1].startsWith('목적지에 도착했습니다')); });
  const after = await page.evaluate(() => { const n = document.querySelector('#nexthint'); return [n.classList.contains('is-btn'), n.getAttribute('role')]; });
  t('끝나면 ‘그 다음’은 다시 보통 칸', () => assert.deepStrictEqual(after, [false, null]));
  t('오류 없음(모의)', () => assert.deepStrictEqual(x.errors, []));

  console.log('실제 안내');
  await go(F.EXD); await ways();
  const w1 = walks();
  await page.evaluate(() => { window.__said.length = 0; });
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.screen === 'guide');
  const inn = { lat: 37.56580, lon: 126.97960 }, ex = { lat: 37.56620, lon: 126.99740 }, stop = F.EXS.m0;
  await at(37.5665, 126.9786);
  await at(inn.lat, inn.lon);
  const r1 = await panel();
  t('다온역 3번 출구에 닿으면 2호선 타기(다음 역 방면)', () => assert.deepStrictEqual([r1.st, r1.title, r1.sub], ['1:wait', '2호선 타기', '다온역 · 라온 방면 · 배차 약 6분']));
  await page.click('#gNext');
  await page.evaluate(() => { window.__shift += 320e3; });      // 지하 5분 20초: 위치가 오지 않는다
  await page.waitForTimeout(1500);
  const r2 = await panel(), s2 = await said();
  t('위치 없는 지하: 시간으로 짐작해 곧 내릴 역과 나갈 출구를 말함', () => { assert.strictEqual(r2.est, true); assert(s2.some(v => v === '곧 마루역에 닿을 시간입니다. 안내 방송을 듣고 내리세요. 6번 출구로 나가 146번이나 8146번 버스로 갈아탑니다'), s2.join(' / ')); assert(/짐작합니다/.test(r2.banner), r2.banner); });
  await page.evaluate(() => { window.__shift += 130e3; });
  await page.waitForTimeout(1500);
  const r3 = await panel();
  t('내릴 시각이 지나면 6번 출구를 크게(짐작이므로 ‘내려’)', () => assert.deepStrictEqual([r3.st, r3.big, r3.title, r3.banner], ['2:exit', '6번 출구', '마루역에서 내려 밖으로', '']));      // 짐작 알림은 8초만
  await page.screenshot({ path: path.join(OUT, 'exit-6-guess.png') });
  await at(ex.lat, ex.lon);
  const r4 = await panel();
  t('역 한가운데에서 230m 떨어진 6번 출구에서 위치가 잡히면 정류장까지 회전 안내', () => { assert.strictEqual(r4.st, '2:walk'); assert.strictEqual(r4.icon, 'turn'); assert(/^마루역6·7번출구 정류장까지/.test(r4.sub), r4.sub); });
  t('받아 둔 걷는 길을 그대로 씀(다시 묻지 않음)', () => assert.strictEqual(walks(), w1));
  // 북쪽(다른 길)으로 걸어 나감 → 지금 자리에서 다시
  for (let i = 1; i <= 9; i++) await at(ex.lat - 0.00014 * i, ex.lon - 0.00004 * i, 900);
  await page.waitForFunction(k => window.__said.some(v => v === '새 경로로 안내합니다'), null, { timeout: 15000 }).catch(() => {});
  const s4 = await said(), last = log.filter(v => v.startsWith('valhalla {')).pop();
  t('걷는 길을 벗어나면 지금 자리에서 정류장까지 다시 찾음', () => { assert.strictEqual(walks(), w1 + 1); assert(s4.includes('경로를 벗어나 다시 탐색합니다') && s4.includes('새 경로로 안내합니다'), s4.join(' / ')); assert(last, '요청'); });
  const f2 = await feats();
  t('지도: 새 길로 다시 그림', () => assert(f2.some(f => f.k === 'walk') && f2.some(f => f.k === 'ride')));
  await at(stop[2], stop[1]);
  const r5 = await panel();
  t('정류장에 닿으면 버스 타기(정류장 번호)', () => { assert.strictEqual(r5.st, '3:wait'); assert(r5.sub.startsWith('마루역6·7번출구 정류장(22-009)'), r5.sub); });
  await page.evaluate(() => window.__navi.finishNav(false));
  await page.waitForTimeout(300);
  t('오류 없음(실제)', () => assert.deepStrictEqual(x.errors, []));
  await x.context.close();

  console.log('걷는 길이 훨씬 길 때·경로 서버가 응답하지 않을 때');
  x = await newPage(browser, { opt: { longWalk: true, odsay: null } });      // 지하철만 가는 길은 첫 구간(곧은 800m)이 1.9km 로 돌아간다: 29분 → 37분
  await x.go({ name: '대학로 테스트 목적지', lat: F.P.G[1], lon: F.P.G[0] });
  const q0 = await x.order();
  await x.page.waitForFunction(() => window.__navi.S.trip.tr.list[0].id !== 'tr2', null, { timeout: 15000 }).catch(() => {});
  await x.page.waitForTimeout(1500);
  const q1 = await x.order(), tm = await x.page.textContent('.rcard--tr[data-id="tr2"] .rcard__time'), sel = await x.page.$$eval('.rcard--tr', cs => cs.map(c => c.getAttribute('aria-pressed')).indexOf('true'));
  t('첫 구간이 어림보다 훨씬 길면 다시 늘어놓고 새 첫째를 고름', () => { assert.deepStrictEqual([q0, q1, tm, sel], [['tr2', 'tr0', 'tr1'], ['tr0', 'tr1', 'tr2'], '37분', 0]); });
  t('오류 없음', () => assert.deepStrictEqual(x.errors, []));
  await x.context.close();

  x = await newPage(browser, { width: 320, theme: 'night', opt: { valhallaDown: true, osrmDown: true } });
  await x.go(F.EXD);
  await x.page.waitForTimeout(6000);
  const s3 = await x.steps(), over = await x.page.evaluate(() => { const b = document.querySelector('#sheetBody'), s = document.querySelector('#trSteps'); return [b.scrollWidth - b.clientWidth, s.scrollWidth - s.clientWidth, document.documentElement.scrollWidth - innerWidth]; });
  t('경로 서버가 응답하지 않아도 가는 방법·출구 번호는 그대로', () => assert.deepStrictEqual([s3.length, s3[2][0], s3[2][1]], [5, '6', '6번 출구로 나가 걷기 4분']));
  t('320px: 가는 방법이 넘치지 않음', () => assert.deepStrictEqual(over, [0, 0, 0]));
  await x.page.screenshot({ path: path.join(OUT, 'exit-7-320.png') });
  await x.page.click('#btnStart');
  await x.page.waitForFunction(() => window.__navi.S.screen === 'guide');
  for (let i = 0; i < 3; i++) { await x.page.click('#gNext'); await x.page.waitForTimeout(80); }
  await x.page.waitForTimeout(300);
  const n3 = await x.panel(), box = await x.page.evaluate(() => { const r = document.querySelector('.gbar'); return r.scrollWidth - r.clientWidth; });
  await x.page.screenshot({ path: path.join(OUT, 'exit-8-320-guide.png') });
  t('320px 밤 화면: 6번 출구로 나가기, 아래 막대가 넘치지 않음', () => { assert.deepStrictEqual([n3.st, n3.big], ['2:exit', '6번 출구']); assert(box <= 0, box); });
  await x.page.click('#gNext'); await x.page.waitForTimeout(150);
  const n4 = await x.panel();
  t('걷는 길이 없으면 예전처럼 정류장까지 걷기(곧은 점선)', () => assert.deepStrictEqual([n4.st, n4.title, n4.icon], ['2:walk', '마루역6·7번출구 정류장까지 걷기', 'walk']));
  t('오류 없음', () => assert.deepStrictEqual(x.errors, []));
  await x.context.close();

  console.log('빠른 하차(v7.5)');
  for (const width of [390, 320]) {
    x = await newPage(browser, { width, theme: width === 390 ? 'day' : 'night' });
    // 지어낸 역의 계단 자리: 마루(동서로 놓인 10칸 승강장), 하늘(에스컬레이터 자리만)
    await x.page.evaluate(() => { const D = window.__navi.EXIT_DOORS; D['2호선'] += ' 마루:90:hozG/hozG'; D['5호선'] += ' ~하늘:45:kv/kv'; });
    await x.go(F.EXD); await x.ways();
    const e1 = await x.steps(), note = await x.page.$$eval('#sheetBody .note, .sheet .note', ps => ps.map(p => p.textContent).join(' '));
    await x.page.evaluate(() => document.querySelector('#trSteps').scrollIntoView({ block: 'center' })); await x.page.waitForTimeout(200);
    await x.page.screenshot({ path: path.join(OUT, `exit-9-quick-${width}.png`) });
    await x.page.click('.rcard--tr[data-id="tr0"]'); await x.ways();
    const e0 = await x.steps(), wide = await x.page.evaluate(() => { const b = document.querySelector('#sheetBody'), q = document.querySelector('#trSteps'); return [b.scrollWidth - b.clientWidth, q.scrollWidth - q.clientWidth]; });
    t(`${width}px 가는 방법: 나갈 출구에 가까운 문, 에스컬레이터 자리만 아는 역, 뜻풀이`, () => {
      assert.strictEqual(e1[1][2], '라온 방면 · 2개 역 6분 · 배차 약 6분 · 빠른 하차 9-1');
      assert.deepStrictEqual([e0[1][2], e0[3][2]], ['라온 방면 · 1개 역 3분 · 배차 약 6분 · 빠른 환승 3-2', '바다 방면 · 2개 역 4분 · 배차 약 8분 · 에스컬레이터 앞 3-3']);
      assert(/‘빠른 하차 3-2’는 앞에서 3번째 칸 2번째 문에서 타면/.test(note), note.slice(0, 200)); assert.deepStrictEqual(wide, [0, 0]);
    });
    await x.page.click('.rcard--tr[data-id="tr1"]'); await x.ways();
    await x.page.evaluate(() => { window.__said.length = 0; });
    await x.page.click('#btnStart');
    await x.page.waitForFunction(() => window.__navi.S.screen === 'guide');
    await x.page.click('#gNext'); await x.page.waitForTimeout(250);
    const clip = () => x.page.evaluate(() => { const q = document.querySelector('#mpSub'); return q.scrollHeight - q.clientHeight; });
    const q1 = await x.panel(), c1 = await clip(), v1 = await x.said();
    await x.page.screenshot({ path: path.join(OUT, `exit-9-wait-${width}.png`) });
    t(`${width}px 열차를 기다릴 때: 방면 바로 뒤에 타는 문(줄이 잘리지 않음), 말로도`, () => {
      assert.deepStrictEqual([q1.st, q1.title, q1.sub], ['1:wait', '2호선 타기', '다온역 · 라온 방면 · 빠른 하차 9-1 · 배차 약 6분']); assert(c1 <= 1, c1);
      assert(v1.some(v => /^다온역에서 2호선 라온 방면 열차를 타세요\. .*갈아탑니다\. 9 다시 1 문에서 타면 6번 출구가 가깝습니다$/.test(v)), v1.join(' / '));
    });
    await x.page.click('#gNext'); await x.page.waitForTimeout(250);
    const q2 = await x.panel(), c2 = await clip();
    await x.page.screenshot({ path: path.join(OUT, `exit-9-ride-${width}.png`) });
    t(`${width}px 타고 가는 중에도 보임`, () => { assert.deepStrictEqual([q2.st, q2.sub], ['1:ride', '다음 역: 라온역 · 내려서 6번 출구 · 빠른 하차 9-1']); assert(c2 <= 1, c2); });
    t('오류 없음', () => assert.deepStrictEqual(x.errors, []));
    await x.context.close();
  }

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
