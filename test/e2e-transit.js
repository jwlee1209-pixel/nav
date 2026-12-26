// 대중교통 시험(가짜 네트워크, v3.9): node test/e2e-transit.js
//  · 키 없이: ‘대중교통’ → 카카오맵으로 넘기는 칸(ODsay 에 묻지 않음), 정렬 단추
//  · 설정 → 대중교통: 키 시험(틀린 키·맞는 키), 키를 넣고 닫으면 다시 찾기
//  · 경로 카드(시간·요금·환승·걷기·구간 띠·탈 곳), 지도에 그리기, 정렬(다시 묻지 않음), 카드 고르기
//  · 모의 이동: 걷기 → 타기 → 내리기 → 갈아타기 → 출구로 나가기 → 도착(말·화면), 기록에 넣지 않음
//  · 실제 안내: 손으로 넘기기(도착했어요·탔어요·내렸어요·나왔어요), 끝내기
//  · 700m 안: ‘도보로 찾기’, 기본 이동 방법 = 대중교통, 320px 화면, 안드로이드에서 앱으로 넘기는 주소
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
const KEY = 'TEST/key+=';
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };

async function newPage(browser, { ua, width = 390 } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'], ...(ua ? { userAgent: ua } : {}) });
  await context.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html';
    const fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }, body: fs.readFileSync(fp) });
  });
  const log = await mock.install(context, { bike: true });      // bike: 걷는 길을 요청한 두 곳을 잇는 ㄱ자로(v7.4)
  await context.addInitScript(() => {
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day' }, meta: { ko: 1 } }));
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 15000 });
  await page.waitForTimeout(500);
  return { context, page, log, errors };
}

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const { page, log, errors } = await newPage(browser);
  const sheet = () => page.evaluate(() => document.querySelector('#sheetBody').innerText.replace(/\n+/g, ' / '));
  const odsayN = () => log.filter(x => x.startsWith('odsay ')).length;
  const trDone = () => page.waitForFunction(() => { const t = window.__navi.S.trip; return t && t.tr && t.tr.done && !t.tr.loading; }, null, { timeout: 10000 });

  // 1. 차량 경로를 연 뒤 대중교통으로(키 없음)
  await page.click('#q'); await page.fill('#q', '대학로'); await page.press('#q', 'Enter');
  await page.waitForSelector('.list .item', { timeout: 8000 });
  await page.click('.list .item >> nth=0');
  await page.click('text=여기로 길 안내');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && !t.loading && t.routes.length; }, null, { timeout: 15000 });
  const modes = await page.$$eval('.modes button', bs => bs.map(b => b.textContent));
  t('이동 방법 단추: 차량·도보·자전거(v6.3)·대중교통·택시(v4.4)', () => assert.deepStrictEqual(modes, ['차량', '도보', '자전거', '대중교통', '택시']));
  await page.click('#mode-transit');
  await trDone();
  const s1 = await sheet();
  t('키가 없으면 지도 앱으로 넘기는 칸', () => assert(s1.includes('대중교통 길은 지도 앱에서 봅니다') && s1.includes('현재 위치에서 대학로 테스트 목적지까지'), s1));
  const kakao = await page.getAttribute('#btnKakao', 'href');
  t('카카오맵: 웹 주소(대중교통, 출발·도착 좌표)', () => assert(kakao.startsWith('https://map.kakao.com/link/by/traffic/') && kakao.includes(`,${F.P.G[1].toFixed(6)},${F.P.G[0].toFixed(6)}`), kakao));
  t('컴퓨터: 네이버 지도 단추 없음', () => assert(!s1.includes('네이버 지도')));
  t('키가 없으면 ODsay 에 묻지 않음', () => assert.strictEqual(log.filter(x => x.startsWith('odsay ')).length, 0));
  t('키를 넣으라는 안내', () => assert(s1.includes('설정 → 대중교통에 ODsay 키'), s1));
  const prefs = await page.$$eval('#plan .prefs button', bs => bs.map(b => b.textContent));
  t('정렬 단추', () => assert.deepStrictEqual(prefs, ['추천', '빠른 순', '환승 적은 순', '덜 걷는 순']));
  const stopBtn = await page.$('#plan .plan__tools button');
  t('대중교통: 경유지 추가 단추 없음', () => assert(!stopBtn));
  await page.screenshot({ path: path.join(OUT, 'transit-1-handoff.png') });

  // 2. 경로 화면의 ‘ODsay 키 넣기’ → 설정의 대중교통 키 칸
  await page.click('#btnTrKey');
  await page.waitForSelector('#odsayKey');
  const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
  t('키 넣기: 설정의 키 칸으로', () => assert.strictEqual(focused, 'odsayKey'));
  await page.fill('#odsayKey', 'WRONG'); await page.press('#odsayKey', 'Tab');
  await page.click('#odsayTest');
  await page.waitForFunction(() => /키를 확인하지 못했습니다/.test(document.querySelector('#odsayMsg').textContent), null, { timeout: 5000 });
  t('틀린 키: 키를 확인하라는 말', () => assert(log.some(x => x.endsWith('key=WRONG'))));
  await page.fill('#odsayKey', KEY); await page.press('#odsayKey', 'Tab');
  await page.click('#odsayTest');
  await page.waitForFunction(() => /^됩니다/.test(document.querySelector('#odsayMsg').textContent), null, { timeout: 5000 });
  const okMsg = await page.textContent('#odsayMsg');
  t('맞는 키: 시험 길 3가지', () => assert.strictEqual(okMsg, '됩니다. 시험 길(서울역 → 서울시청)을 3가지 받았습니다.'));
  t('키는 URL 인코딩해서 보냄', () => assert(log.some(x => x.endsWith('key=' + KEY)), log.filter(x => x.startsWith('odsay')).join('\n')));
  const keyLine = await page.evaluate(() => document.querySelector('#odsayKey').closest('.row').innerText);
  t('등록할 주소(URI) 안내', () => assert(keyLine.includes('https://jwlee1209-pixel.github.io') && keyLine.includes('Web'), keyLine));
  await page.screenshot({ path: path.join(OUT, 'transit-2-settings.png') });
  const before = odsayN();
  await page.click('#overlay .ov__head .icon-btn');
  await trDone();
  await page.waitForSelector('.rcard--tr');
  t('키를 넣고 닫으면 다시 찾음(ODsay 한 번)', () => assert.strictEqual(odsayN(), before + 1));

  // 3. 경로 카드
  // 추천(v7.4): 걸리는 시간(기다리기까지) + 갈아타기 한 번에 5분 → 지하철만(tr2) · 버스만(tr1) · 버스 + 지하철(tr0)
  const order = async () => page.$$eval('.rcard--tr', xs => xs.map(x => x.dataset.id));
  // 고른 길의 걷는 길(경로 서버)을 다 받을 때까지
  const ways = () => page.waitForFunction(() => { const t = window.__navi.S.trip.tr, l = t.list[t.sel].legs; return l.filter(x => x.kind === 'walk').every(x => x.way || x.noWay); }, null, { timeout: 15000 });
  const o0 = await order(), t2 = await page.$$eval('.rcard--tr .rcard__time', xs => xs.map(x => x.textContent));
  t('추천: 29분(환승 없음) → 28분(환승 1번 — 1분 빠른 것으로는 앞에 오지 않는다) → 33분', () => assert.deepStrictEqual([o0, t2], [['tr2', 'tr0', 'tr1'], ['29분', '28분', '33분']]));
  await ways();
  const o0w = await order(), t2w = await page.$$eval('.rcard--tr .rcard__time', xs => xs.map(x => x.textContent));
  t('실제 걷는 길이 어림과 비슷하면 시간·차례 그대로', () => assert.deepStrictEqual([o0w, t2w], [o0, t2]));
  const cards = await page.$$eval('.rcard--tr', cs => cs.map(c => ({ id: c.dataset.id, time: c.querySelector('.rcard__time').textContent, info: c.querySelector('.rcard__info').textContent, bar: [...c.querySelectorAll('.tbar__seg')].map(s => s.textContent), via: c.querySelector('.rcard__via').textContent, label: c.getAttribute('aria-label') })));
  t('카드 3장', () => assert.strictEqual(cards.length, 3));
  const c0 = cards.find(c => c.id === 'tr0');
  t('카드: 28분(기다리기까지)·1,500원·환승 1번·걷기 590m', () => assert(c0.time === '28분' && /1,500원/.test(c0.info) && /환승 1번/.test(c0.info) && /걷기 590m/.test(c0.info), JSON.stringify(c0)));
  t('구간 띠: 걷기 분·버스 번호·지하철 노선', () => assert.deepStrictEqual(c0.bar, ['3', '472', '4', '4호선', '6']));
  const ov = await page.$$eval('.tbar', bs => bs.map(b => [...b.children].every(c => c.scrollWidth <= c.clientWidth + 1)));
  t('구간 띠 글이 잘리지 않음', () => assert.deepStrictEqual(ov, [true, true, true]));
  t('탈 곳·배차', () => assert.strictEqual(c0.via, '가온시청앞 정류장에서 472·7212번 버스 · 배차 약 8분'));
  t('화면 낭독기: 구간을 말로', () => assert(c0.label.includes('도보 3분, 472·7212번 버스 3정거장, 도보 4분, 4호선 2개 역, 도보 6분'), c0.label));
  t('환승 없음', () => assert(/환승 없음/.test(cards.find(c => c.id === 'tr1').info)));
  const feats = () => page.evaluate(() => { const d = window.__navi.MV.map.getSource('transit').serialize().data; return d.features.map(f => f.properties.k + (f.properties.c ? ':' + f.properties.c : '')); });
  await page.click('.rcard--tr[data-id="tr0"]');
  const f0 = await feats();
  t('지도: 걷기 점선·노선 색 선·정류장', () => {
    assert(f0.includes('walk') && f0.includes('ride:#3D5BAB') && f0.includes('ride:#00A5DE'), f0.join(' '));
    assert.strictEqual(f0.filter(x => x.startsWith('stop')).length, 7);
  });
  const s3 = await sheet();
  t('실시간 도착은 지도 앱에서(작은 칸)', () => assert(s3.includes('실시간 도착 정보는 지도 앱에서'), s3));
  await page.screenshot({ path: path.join(OUT, 'transit-3-list.png') });
  // 정렬: 다시 묻지 않음
  const n0 = odsayN();
  await page.click('#plan .prefs button:has-text("빠른 순")');
  const o1 = await order();
  await page.click('#plan .prefs button:has-text("환승 적은 순")');
  const o2 = await order();
  await page.click('#plan .prefs button:has-text("덜 걷는 순")');
  const o3 = await order();
  t('빠른 순·환승 적은 순·덜 걷는 순', () => assert.deepStrictEqual([o1, o2, o3], [['tr0', 'tr2', 'tr1'], ['tr2', 'tr1', 'tr0'], ['tr1', 'tr0', 'tr2']]));
  t('정렬은 다시 묻지 않음', () => assert.strictEqual(odsayN(), n0));
  await page.click('#plan .prefs button:has-text("추천")');
  await page.click('.rcard--tr[data-id="tr2"]');
  const sel = await page.$$eval('.rcard--tr', cs => cs.map(c => c.getAttribute('aria-pressed')));
  const f2 = await feats();
  t('카드 고르기: 지도도 그 길로', () => { assert.deepStrictEqual(sel, ['true', 'false', 'false']); assert(!f2.includes('ride:#3D5BAB') && f2.includes('ride:#00A5DE')); });
  await page.click('.rcard--tr[data-id="tr0"]');
  await ways();

  // 4. 모의 이동
  const trips0 = await page.evaluate(() => window.__navi.store.trips.length);
  await page.evaluate(() => { window.__simFactor = 20; window.__said.length = 0; });
  await page.click('text=모의 이동');
  await page.waitForFunction(() => window.__navi.S.screen === 'guide');
  await page.waitForTimeout(300);
  const g0 = await page.evaluate(() => ({ title: document.querySelector('#mpTitle').textContent, sub: document.querySelector('#mpSub').textContent, next: document.querySelector('#gNext').textContent, mode: document.querySelector('#app').dataset.mode,
    spd: getComputedStyle(document.querySelector('#speed')).display, hint: document.querySelector('#nexthint').innerText.replace(/\n+/g, ' ') }));
  t('걷기: 정류장까지, 탈 버스', () => assert.deepStrictEqual([g0.title, g0.sub], ['가온시청앞 정류장까지 걷기', '472·7212번 버스 · 가온광장 방면 · 배차 약 8분']));
  t('손으로 넘기는 단추: 도착했어요', () => assert.strictEqual(g0.next, '도착했어요'));
  t('속도 표시 숨김', () => assert.deepStrictEqual([g0.mode, g0.spd], ['transit', 'none']));
  t('그 다음: 처음 타는 버스는 ‘타기’', () => assert.strictEqual(g0.hint, '그 다음 472·7212번 버스 타기 ›'));
  await page.screenshot({ path: path.join(OUT, 'transit-4-walk.png') });
  const titles = new Set();
  const shots = { ride: false, sub: false };
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const st = await page.evaluate(() => ({ scr: window.__navi.S.screen, title: document.querySelector('#mpTitle').textContent, ph: window.__navi.S.nav && window.__navi.S.nav.tg && window.__navi.S.nav.tg.view().phase, k: window.__navi.S.nav && window.__navi.S.nav.tg.k }));
    if (st.scr !== 'guide') break;
    titles.add(st.title);
    if (st.ph === 'ride' && st.k === 1 && !shots.ride) { shots.ride = true; await page.screenshot({ path: path.join(OUT, 'transit-5-bus.png') }); }
    if (st.ph === 'ride' && st.k === 3 && !shots.sub) { shots.sub = true; await page.screenshot({ path: path.join(OUT, 'transit-6-subway.png') }); }
    await page.waitForTimeout(120);
  }
  const said = await page.evaluate(() => window.__said.slice());
  const scr = await page.evaluate(() => window.__navi.S.screen);
  t('끝까지 가면 도착 → 첫 화면', () => assert.strictEqual(scr, 'home'));
  t('화면: 버스 타기 → 내리기 → 출구까지 걷기 → 지하철 타기 → 내리기 → 출구로 나가기 → 목적지까지 걷기', () => {
    for (const x of ['472·7212번 버스 타기', '가온종로2가에서 내리기', '가온종로3가역 2번 출구까지 걷기', '4호선 타기', '가온동문역에서 내리기', '가온동문역 밖으로 나가기', '대학로 테스트 목적지까지 걷기']) assert(titles.has(x), x + ' / ' + [...titles].join(' | '));
  });
  t('말: 타세요·다음 정류장에서 내리세요·내리세요·도착', () => {
    const all = said.join(' / ');
    for (const x of ['대중교통 안내를 시작합니다', '472번이나 7212번 버스를 타세요', '다음 정류장, 가온종로2가에서 내리세요', '가온종로2가입니다. 내리세요', '4호선 가온종로5가 방면 열차를 타세요', '가온동문역에서 내려 1번 출구로 나갑니다', '다음 역, 가온동문역에서 내리세요. 1번 출구로 나갑니다', '1번 출구로 나가세요', '우회전입니다', '목적지에 도착했습니다']) assert(all.includes(x), x + ' / ' + all);
  });
  const trips1 = await page.evaluate(() => window.__navi.store.trips.length);
  t('주행 기록에 넣지 않음', () => assert.strictEqual(trips1, trips0));
  const nextHidden = await page.evaluate(() => document.querySelector('#gNext').hidden);
  t('끝나면 손으로 넘기는 단추 숨김', () => assert(nextHidden));

  // 5. 실제 안내: 손으로 넘기기
  await page.click('#q'); await page.fill('#q', '대학로'); await page.press('#q', 'Enter');
  await page.waitForSelector('.list .item', { timeout: 8000 });
  await page.click('.list .item >> nth=0');
  await page.click('text=여기로 길 안내');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && (t.routes.length || (t.tr && t.tr.done)); }, null, { timeout: 15000 });
  if (!(await page.evaluate(() => window.__navi.S.trip.mode === 'transit'))) { await page.click('#mode-transit'); await trDone(); }
  await page.waitForSelector('.rcard--tr');
  await page.click('.rcard--tr[data-id="tr0"]');
  await page.evaluate(() => { window.__said.length = 0; });
  await page.click('#btnStart');
  await page.waitForFunction(() => window.__navi.S.screen === 'guide');
  await page.waitForTimeout(300);
  const steps = [];
  for (let i = 0; i < 8; i++) {
    const st = await page.evaluate(() => [document.querySelector('#gNext').textContent, document.querySelector('#mpTitle').textContent]);
    steps.push(st.join(' → '));
    if (await page.evaluate(() => document.querySelector('#gNext').hidden)) break;
    await page.click('#gNext');
    await page.waitForTimeout(80);
  }
  t('손으로 넘기기: 도착했어요 → 탔어요 → 내렸어요 …', () => assert.deepStrictEqual(steps, [
    '도착했어요 → 가온시청앞 정류장까지 걷기', '탔어요 → 472·7212번 버스 타기', '내렸어요 → 가온종로2가에서 내리기',
    '도착했어요 → 가온종로3가역 2번 출구까지 걷기', '탔어요 → 4호선 타기', '내렸어요 → 가온동문역에서 내리기', '나왔어요 → 가온동문역 밖으로 나가기', '도착했어요 → 대학로 테스트 목적지까지 걷기']));
  const arrived = await page.evaluate(() => [document.querySelector('#gNext').hidden, document.querySelector('#mpTitle').textContent, document.querySelector('#mpSub').textContent]);
  t('마지막 ‘도착했어요’: 도착 화면(단추 숨김)', () => assert.deepStrictEqual(arrived, [true, '대학로 테스트 목적지', '도착했습니다']));
  await page.waitForFunction(() => window.__navi.S.screen === 'home', null, { timeout: 6000 });
  const rec = await page.evaluate(() => [window.__navi.store.recents[0] && window.__navi.store.recents[0].name, window.__navi.store.trips.length]);
  t('마지막 ‘도착했어요’로 끝, 최근 목적지에는 넣고 주행 기록에는 넣지 않음', () => assert.deepStrictEqual(rec, ['대학로 테스트 목적지', trips0]));

  // 6. 700m 안: 도보로 찾기
  await page.evaluate(([lat, lon]) => { window.__navi.store.settings.mode = 'transit'; window.__navi.startTrip({ name: '가까운 곳', lat, lon }); }, [F.P.A[1] + 0.003, F.P.A[0]]);
  await trDone();
  const s6 = await sheet();
  const m6 = await page.evaluate(() => [window.__navi.S.trip.mode, document.querySelector('#mode-transit').getAttribute('aria-pressed')]);
  t('기본 이동 방법이 대중교통이면 바로 대중교통', () => assert.deepStrictEqual(m6, ['transit', 'true']));
  t('700m 안: 걸어서 가라는 말', () => assert(s6.includes('700m 안이라 대중교통 길이 없습니다'), s6));
  await page.click('#btnTrWalk');
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && t.mode === 'walk' && !t.loading && t.routes.length; }, null, { timeout: 10000 });
  const m7 = await page.evaluate(() => [document.querySelector('#mode-walk').getAttribute('aria-pressed'), window.__navi.MV.map.getSource('transit').serialize().data.features.length, window.__navi.S.trip.tr]);
  t('도보로 찾기 → 도보 경로(대중교통 선은 지움)', () => assert.deepStrictEqual(m7, ['true', 0, null]));
  await page.click('#plan .icon-btn[aria-label="뒤로"]');
  await page.evaluate(() => { window.__navi.store.settings.mode = 'car'; });

  t('페이지 오류 없음', () => assert.deepStrictEqual(errors, []));

  // 7. 320px 화면: 이동 방법 단추가 넘치지 않음
  const n2 = await newPage(browser, { width: 320 });
  await n2.page.evaluate(() => { window.__navi.store.settings.odsayKey = 'TEST/key+='; window.__navi.store.settings.mode = 'transit'; window.__navi.startTrip({ name: '대학로 테스트 목적지', lat: 37.571, lon: 126.9995 }); });
  await n2.page.waitForSelector('.rcard--tr', { timeout: 10000 });
  const over = await n2.page.evaluate(() => { const p = document.querySelector('#plan'); return [p.scrollWidth - p.clientWidth, document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('.modes button')].every(b => b.getBoundingClientRect().right <= p.getBoundingClientRect().right + 1)]; });
  t('320px: 경로 설정 칸이 넘치지 않음', () => assert.deepStrictEqual(over, [0, 0, true]));
  await n2.page.screenshot({ path: path.join(OUT, 'transit-7-320.png') });
  await n2.page.click('text=모의 이동');
  await n2.page.waitForFunction(() => window.__navi.S.screen === 'guide');
  await n2.page.waitForTimeout(400);
  const bar = await n2.page.evaluate(() => { const b = document.querySelector('.gbar'); return b.scrollWidth - b.clientWidth; });
  t('320px: 안내 아래 막대(다음 단추 포함)가 넘치지 않음', () => assert(bar <= 0, bar));
  await n2.page.screenshot({ path: path.join(OUT, 'transit-8-320-guide.png') });
  t('320px 화면 오류 없음', () => assert.deepStrictEqual(n2.errors, []));
  await n2.context.close();

  // 8. 안드로이드: 카카오맵은 intent(앱이 없으면 웹), 네이버 지도 단추
  const n3 = await newPage(browser, { ua: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36' });
  await n3.page.evaluate(() => { window.__navi.store.settings.mode = 'transit'; window.__navi.startTrip({ name: '대학로 테스트 목적지', lat: 37.571, lon: 126.9995 }); });
  await n3.page.waitForSelector('#btnKakao');
  const ak = await n3.page.getAttribute('#btnKakao', 'href');
  t('안드로이드: 카카오맵 intent(없으면 웹 주소)', () => assert(ak.startsWith('intent://route?sp=') && ak.includes('scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url=https%3A%2F%2Fmap.kakao.com'), ak));
  const naver = await n3.page.$('#btnNaver');
  t('안드로이드: 네이버 지도 단추', () => assert(!!naver));
  t('안드로이드 화면 오류 없음', () => assert.deepStrictEqual(n3.errors, []));
  await n3.page.screenshot({ path: path.join(OUT, 'transit-9-android.png') });
  await n3.context.close();

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
