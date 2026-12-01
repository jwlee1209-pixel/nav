// 기차·고속버스·시외버스(v4.5·v4.6) 시험(가짜 네트워크): node test/e2e-intercity.js
//  · 대중교통 경로 화면에서 먼 길(곧은 거리 40km 이상)이면 ‘기차·고속버스·시외버스’ 칸, 가까운 길은 없음
//  · 키 없음: ‘ODsay 키 넣기’와 예매 단추(컴퓨터는 누리집 — 코레일·SRT·고속버스·시외버스)
//  · 키 있음: 출발 쪽·도착 쪽 곁의 기차역·고속·시외버스터미널(가까운 차례), 누르면 장소 카드(기차 예매 줄), 뒤로 → 경로 화면
//  · 시간표·요금(v4.6, 시계 고정): 기차(편 없는 짝은 넘겨 가온역 → 나래남역)·고속·시외버스의 남은 편 넷(출발·열차·등급·도착·
//    걸리는 시간·요금), 오늘 남은 편 수, 줄을 누르면 그 예매(SRT 열차는 SRT), 막차 뒤엔 다음 날 첫 편, 토요일만 다니는 열차
//  · 먼 길 대중교통 길(v4.7): ODsay 도시간 길에 역·터미널까지 도시내 길을 이어 붙임(1호선 → KTX → 300번 버스), 못 찾은 곳은 ‘이동’,
//    지도(끊은 선), 안내 화면(걷기 → 1호선 → 걷기 → KTX 타기·내릴 역까지 km → 걷기 → 버스 …, ‘이동’ 구간 말)
//  · 장소 카드의 예매 줄: 기차역(천안아산역)·버스터미널(동서울터미널), 아닌 곳은 없음
//  · 안드로이드는 앱 실행 intent(코레일톡·SRT·티머니GO), 아이폰은 앱 스토어, 320px 에서 넘치지 않음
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
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const FAR = { name: '가온시 목적지', addr: '', lat: 36.3504, lon: 127.3845 };       // 시험 출발점에서 약 140km(곁의 역·터미널은 ‘나래…’)
const WED = '2026-12-02T14:20:00+09:00', SAT = '2026-12-05T14:20:00+09:00', LATE = '2026-12-02T23:10:00+09:00';
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };

async function newPage(browser, { width = 390, ua = null, key = '', time = WED } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'], ...(ua ? { userAgent: ua, isMobile: true } : {}) });
  await context.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html';
    const fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }, body: fs.readFileSync(fp) });
  });
  const log = await mock.install(context, {});
  await context.addInitScript(() => {
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
  });
  await context.addInitScript(k => {
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', odsayKey: k }, meta: { ko: 1 } }));
  }, key);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(time));
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 15000 });
  await page.waitForTimeout(400);
  return { context, page, log, errors };
}
const transitTo = async (page, dest) => {
  await page.evaluate(d => window.__navi.startTrip(d, { mode: 'transit' }), dest);
  await page.waitForFunction(() => { const t = window.__navi.S.trip; return t && t.mode === 'transit' && t.tr && t.tr.done; }, null, { timeout: 10000 });
  await page.waitForTimeout(300);
};
const books = (page, sel) => page.$$eval(`${sel} .bookbtn`, bs => bs.map(b => [b.querySelector('b').textContent, b.querySelector('small').textContent, b.getAttribute('href'), b.getAttribute('target')]));
const hubs = page => page.$$eval('#icCard .ichubs', cs => cs.map(c => [c.querySelector('.ichubs__t b').textContent, [...c.querySelectorAll('.ichub')].map(x => [x.querySelector('.ichub__n').textContent, x.dataset.kind, x.querySelector('.ichub__d').textContent])]));
// 시간표 칸: 종류마다 { kind, t(기차·고속버스·시외버스), pair, rows[[출발, 열차·등급, 도착·걸리는 시간, 요금]], hrefs[[예매, 주소, 새 창]], left, msg }
const scheds = page => page.$$eval('#icCard .icsch', ss => ss.map(s => ({ kind: s.dataset.kind, t: s.querySelector('.icsch__t b').textContent, pair: (s.querySelector('.icsch__pair') || {}).textContent || '',
  rows: [...s.querySelectorAll('.icrow')].map(r => [r.querySelector('.icrow__dep').textContent, r.querySelector('.icrow__what').textContent, r.querySelector('.icrow__mid small').textContent, r.querySelector('.icrow__fare').textContent]),
  hrefs: [...s.querySelectorAll('.icrow')].map(r => [r.dataset.book, r.getAttribute('href'), r.getAttribute('target')]),
  left: (s.querySelector('.icsch__left') || {}).textContent || '', msg: (s.querySelector('.icsch__msg') || {}).textContent || '' })));
const schedDone = page => page.waitForFunction(() => document.querySelectorAll('#icCard .icsch').length === 3 && !document.querySelector('#icCard .icsch .loading'), null, { timeout: 8000 });
const ROWS_WED = {
  rail: [['14:30', 'KTX 118', '17:00 도착 · 2시간 30분', '59,800원'], ['15:00', '무궁화 119', '17:30 도착 · 2시간 30분', '28,600원'], ['15:10', 'SRT 301', '17:35 도착 · 2시간 25분', '52,600원'], ['15:30', 'ITX-새마을 120', '18:00 도착 · 2시간 30분', '42,600원']],
  exp: [['14:40', '우등', '17:50 도착 · 3시간 10분', '34,000원'], ['15:20', '프리미엄', '18:30 도착 · 3시간 10분', '44,200원'], ['16:00', '일반', '19:10 도착 · 3시간 10분', '23,100원'], ['16:40', '우등', '19:50 도착 · 3시간 10분', '34,000원']],
  city: [['15:00', '일반', '18:40 도착 · 3시간 40분', '21,500원'], ['16:00', '일반', '19:40 도착 · 3시간 40분', '21,500원'], ['17:00', '일반', '20:40 도착 · 3시간 40분', '21,500원'], ['18:00', '일반', '21:40 도착 · 3시간 40분', '21,500원']],
};
const INTENT = pkg => `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${pkg};end`;

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

  // 1. 키 없음(컴퓨터): 먼 길 → 지도 앱 칸 + 기차·버스 칸(누리집 단추)
  const a = await newPage(browser);
  await transitTo(a.page, FAR);
  const A1 = await a.page.evaluate(() => ({ card: !!document.querySelector('#icCard'), head: document.querySelector('#icCard h3').textContent, dist: document.querySelector('#icCard .iccard__head span').textContent,
    key: !!document.querySelector('#icKey'), handoff: !!document.querySelector('.handoff--main') }));
  t('먼 길(약 140km): 지도 앱 칸과 ‘기차·고속버스·시외버스’ 칸, 키가 없으면 ‘ODsay 키 넣기’', () => {
    assert.deepStrictEqual([A1.card, A1.head, A1.key, A1.handoff], [true, '기차·고속버스·시외버스', true, true]);
    assert(/^곧은 거리 1[34]\dkm$/.test(A1.dist), A1.dist);
  });
  const B1 = await books(a.page, '#icCard');
  t('컴퓨터: 누리집 단추 — 코레일·SRT·고속버스·시외버스(새 창)', () => assert.deepStrictEqual(B1, [
    ['코레일', '누리집', 'https://www.letskorail.com/', '_blank'], ['SRT', '누리집', 'https://etk.srail.kr/', '_blank'],
    ['고속버스', '누리집', 'https://www.kobus.co.kr/', '_blank'], ['시외버스', '누리집', 'https://txbus.t-money.co.kr/', '_blank']]));
  t('키가 없으면 ODsay 에 묻지 않음', () => assert.strictEqual(a.log.filter(x => x.startsWith('odsay-pointSearch')).length, 0));
  // 가까운 길은 칸 없음
  await a.page.evaluate(() => window.__navi.S.trip = null);
  await transitTo(a.page, { name: '대학로 테스트 목적지', lat: F.P.G[1], lon: F.P.G[0] });
  const near = await a.page.evaluate(() => !!document.querySelector('#icCard'));
  t('가까운 길(약 2km)에는 칸이 없음', () => assert.strictEqual(near, false));
  // 장소 카드의 예매 줄
  const card = async p => { await a.page.evaluate(p => window.__navi.openPlace(p), p); await a.page.waitForFunction(() => window.__navi.S.screen === 'place'); return a.page.evaluate(() => { const b = document.querySelector('#placeBook'); return b ? [b.querySelector('.bookrow__t').textContent, [...b.querySelectorAll('.bookbtn b')].map(x => x.textContent)] : null; }); };
  const R1 = await card({ name: '천안아산역', cat: '역', addr: '', lat: 36.7945, lon: 127.1046 });
  const R2 = await card({ name: '동서울터미널', cat: '버스터미널', addr: '', lat: 37.5345, lon: 127.0946 });
  const R3 = await card({ name: '가온카페', cat: '카페', addr: '', lat: 37.57, lon: 126.98 });
  t('장소 카드: 기차역은 ‘기차 예매’(코레일·SRT), 버스터미널은 ‘고속·시외버스 예매’, 다른 곳은 없음', () => assert.deepStrictEqual([R1, R2, R3], [['기차 예매', ['코레일', 'SRT']], ['고속·시외버스 예매', ['고속버스', '시외버스']], null]));
  t('키 없음 오류 없음', () => assert.deepStrictEqual(a.errors, []));
  await a.context.close();

  // 2. 키 있음: 출발 쪽·도착 쪽 곁의 역·터미널
  const k = await newPage(browser, { key: 'TEST/key+=' });
  await transitTo(k.page, FAR);
  await k.page.waitForFunction(() => document.querySelectorAll('#icCard .ichub').length >= 10, null, { timeout: 8000 });
  const H1 = await hubs(k.page);
  t('출발 쪽·도착 쪽: 기차역 둘 → 고속버스터미널 둘 → 시외버스터미널 하나(종류·거리)', () => {
    assert.deepStrictEqual(H1.map(c => c[0]), ['출발 쪽', '도착 쪽']);
    for (const [c, nm] of [[H1[0], '가온'], [H1[1], '나래']]) {
      assert.deepStrictEqual(c[1].map(x => x[0]), ['역', '남역', '고속버스터미널', '센트럴터미널', '시외버스터미널'].map(x => nm + x));
      assert.deepStrictEqual(c[1].map(x => x[1]), ['기차역', '기차역', '고속버스터미널', '고속버스터미널', '시외버스터미널']);
      assert(c[1].every(x => /^[\d.]+\s?k?m$/.test(x[2])), JSON.stringify(c[1]));
    }
  });
  const pl = k.log.filter(x => x.startsWith('odsay-pointSearch'));
  t('ODsay: 출발지·도착지 곁을 한 번씩(반경 20km, 3:4:6)', () => { assert.strictEqual(pl.length, 2, pl.join(' | ')); assert(pl.every(x => / r=20000 c=3:4:6$/.test(x)), pl.join(' | ')); });
  // 시간표·요금(수요일 14:20)
  await schedDone(k.page);
  const S1 = await scheds(k.page);
  t('시간표: 기차·고속버스·시외버스 차례, 역(터미널) 짝', () => assert.deepStrictEqual(S1.map(x => [x.kind, x.t, x.pair]), [
    ['rail', '기차', '가온역 → 나래남역'], ['exp', '고속버스', '가온고속버스터미널 → 나래고속버스터미널'], ['city', '시외버스', '가온시외버스터미널 → 나래시외버스터미널']]));
  t('기차: 남은 편 넷(14:30 KTX·15:00 무궁화·15:10 SRT·15:30 ITX — 토·일만 다니는 KTX 999 는 뺌), 도착·걸리는 시간·일반실 요금', () => assert.deepStrictEqual(S1[0].rows, ROWS_WED.rail));
  t('고속버스: 우등·프리미엄·일반 번갈아, 등급별 요금', () => assert.deepStrictEqual(S1[1].rows, ROWS_WED.exp));
  t('시외버스: 1시간마다', () => assert.deepStrictEqual(S1[2].rows, ROWS_WED.city));
  t('오늘 남은 편 수(기차 18·고속 13·시외 7)', () => assert.deepStrictEqual(S1.map(x => x.left), ['오늘 남은 18편 — 나머지는 예매 앱에서', '오늘 남은 13편 — 나머지는 예매 앱에서', '오늘 남은 7편 — 나머지는 예매 앱에서']));
  t('컴퓨터: 줄을 누르면 누리집 예매 — 열차는 코레일(SRT 열차는 SRT), 고속버스·시외버스 누리집', () => {
    const K = ['korail', 'https://www.letskorail.com/', '_blank'], R = ['srt', 'https://etk.srail.kr/', '_blank'];
    assert.deepStrictEqual(S1[0].hrefs, [K, K, R, K]);
    assert.deepStrictEqual(S1[1].hrefs, Array(4).fill(['kobus', 'https://www.kobus.co.kr/', '_blank']));
    assert.deepStrictEqual(S1[2].hrefs, Array(4).fill(['txbus', 'https://txbus.t-money.co.kr/', '_blank']));
  });
  const tl = () => k.log.filter(x => x.startsWith('odsay-trainServiceTime')).map(x => x.split(' ')[1]);
  const bl = () => k.log.filter(x => x.startsWith('odsay-searchInterBusSchedule')).map(x => x.split(' ').slice(1).join(' ')).sort();
  const T1 = tl(), B1x = bl();
  t('ODsay: 열차는 가까운 짝부터(편 없는 짝은 넘김) 셋, 버스는 고속(4)·시외(6) 하나씩', () => {
    assert.deepStrictEqual([T1.length, T1[0], T1[2]], [3, '3300101-3300601', '3300101-3300602'], T1.join(' | '));
    assert.deepStrictEqual(B1x, ['4000101-4000601 c=4', '4100101-4100601 c=6']);
  });
  const note = await k.page.$eval('#icCard .iccard__note', x => x.textContent);
  t('시간표 출처·주의 글(ODsay, 버스는 금요일 기준, 좌석·실제 운행은 예매 앱)', () => assert(/ODsay/.test(note) && /금요일/.test(note) && /예매 앱/.test(note), note));
  await k.page.evaluate(() => window.__navi.setSheetSize('full'));
  await k.page.waitForTimeout(300);
  await k.page.screenshot({ path: path.join(OUT, 'intercity-1.png') });
  await k.page.evaluate(() => document.querySelector('#icCard .ichubs').scrollIntoView({ block: 'center' }));
  await k.page.waitForTimeout(200);
  await k.page.screenshot({ path: path.join(OUT, 'intercity-1b.png') });
  // 역 누르기 → 장소 카드(기차 예매) → 뒤로 → 경로 화면
  await k.page.click('#icCard .ichubs >> nth=1 >> .ichub >> nth=0');
  await k.page.waitForFunction(() => window.__navi.S.screen === 'place');
  const C1 = await k.page.evaluate(() => [document.querySelector('.place__name').textContent, document.querySelector('.place__meta').textContent.split(' · ')[0], [...document.querySelectorAll('#placeBook .bookbtn b')].map(x => x.textContent)]);
  t('도착 쪽 기차역 → 장소 카드(기차역, 기차 예매)', () => assert.deepStrictEqual(C1, ['나래역', '기차역', ['코레일', 'SRT']]));
  await k.page.click('#qClear');
  await k.page.waitForFunction(() => window.__navi.S.screen === 'preview' && document.querySelector('#icCard'));
  const back = await k.page.evaluate(() => [window.__navi.S.trip.dest.name, document.querySelectorAll('#icCard .ichub').length, document.querySelectorAll('#icCard .icrow').length]);
  t('뒤로 → 같은 경로 화면(곁의 역·터미널·시간표 그대로, 다시 묻지 않음)', () => {
    assert.deepStrictEqual(back, ['가온시 목적지', 10, 12]);
    assert.deepStrictEqual([k.log.filter(x => x.startsWith('odsay-pointSearch')).length, tl().length, bl().length], [2, 3, 2]);
  });
  // 먼 길 대중교통 길(v4.7): 역·터미널까지 도시내 길을 이어 붙인 길
  const TR1 = await k.page.$$eval('.rcard--tr', cs => cs.map(c => ({ time: c.querySelector('.rcard__time').textContent, info: c.querySelector('.rcard__info').textContent,
    segs: [...c.querySelectorAll('.tbar__seg')].map(x => x.textContent), via: [...c.querySelectorAll('.rcard__via')].map(x => x.textContent) })));
  t('먼 길: 도시간 길 넷(KTX·고속버스·SRT·시외버스)', () => assert.deepStrictEqual(TR1.map(x => x.segs.find(v => /KTX|SRT|버스$/.test(v))), ['KTX', '고속버스', 'SRT', '시외버스']));
  t('KTX 길: 1호선으로 가온역 → KTX → 300번 버스(역까지 걸어가라고 하지 않음), 1시간 26분, 26,600원', () => {
    assert.deepStrictEqual(TR1[0].segs, ['3', '1호선', '3', 'KTX', '3', '300', '3']);
    assert.deepStrictEqual(TR1[0].via, ['가온역에서 KTX → 나래남역 · 배차 약 30분']);
    assert.strictEqual(TR1[0].time, '1시간 26분');
    assert(/^26,600원· 환승 2번· 걷기 \d+m$/.test(TR1[0].info), TR1[0].info);
  });
  t('고속버스 길: 출발 쪽 길을 못 찾은 구간은 ‘이동’과 알림 줄', () => {
    assert.deepStrictEqual(TR1[1].segs, ['이동', '고속버스', '3', '300', '3']);
    assert.deepStrictEqual(TR1[1].via, ['가온고속버스터미널에서 고속버스 → 나래고속버스터미널 · 배차 약 40분', '역·터미널까지 가는 대중교통 길은 찾지 못했습니다(‘이동’ — 지하철·버스나 택시로)']);
  });
  t('ODsay: 먼 길 한 번 + 역·터미널까지·에서 도시내 길 7번(도착지 700m 안 터미널은 안 물음)', () => assert.strictEqual(k.log.filter(x => x.startsWith('odsay ')).length, 8));
  const trNote = await k.page.$$eval('.note', ns => ns.map(x => x.textContent).find(x => x.startsWith('대중교통 길: ODsay')) || '');
  t('알림 글: 먼 길은 따로 찾아 이었고 출발 시각에 따라 더 걸릴 수 있음', () => assert(/먼 길은 역·터미널까지 가는 길과 내려서 가는 길을 따로 찾아 이었습니다/.test(trNote), trNote));
  const mf = () => k.page.evaluate(() => window.__navi.MV.map.getSource('transit').serialize().data.features.map(f => f.properties.k + (f.properties.c ? ':' + f.properties.c : '')));
  const M1 = await mf();
  t('지도: KTX 는 끊은 선(노선 색), 1호선·버스는 노선 색 선', () => assert(M1.includes('inter:#1B5BB0') && M1.includes('ride:#0052A4') && M1.includes('ride:#3D5BAB') && !M1.includes('far'), M1.join(' ')));
  await k.page.click('.rcard--tr >> nth=1');
  const M2 = await mf();
  t('지도: 고르면 그 길 — ‘이동’ 구간 끊은 선, 고속버스', () => assert(M2.includes('far') && M2.includes('inter:#7B4A26'), M2.join(' ')));
  await k.page.evaluate(() => window.__navi.setSheetSize('full'));
  await k.page.evaluate(() => document.querySelector('.rcard--tr').scrollIntoView({ block: 'start' }));
  await k.page.waitForTimeout(250);
  await k.page.screenshot({ path: path.join(OUT, 'intercity-3-routes.png') });
  // 안내(실제 — 손으로 넘기기): 고속버스 길은 ‘이동’으로 시작
  await k.page.evaluate(() => { window.__said.length = 0; });
  await k.page.click('#btnStart');
  await k.page.waitForFunction(() => window.__navi.S.screen === 'guide');
  await k.page.waitForTimeout(300);
  const panel = () => k.page.evaluate(() => ({ title: document.querySelector('#mpTitle').textContent, sub: document.querySelector('#mpSub').textContent, n: document.querySelector('#mpDist').textContent, u: document.querySelector('#mpUnit').textContent,
    hint: document.querySelector('#nexthint').hidden ? '' : document.querySelector('#nexthint').innerText.replace(/\n+/g, ' '), btn: document.querySelector('#gNext').textContent }));
  const E0 = await panel(), said0 = await k.page.evaluate(() => window.__said.slice());
  t('‘이동’ 구간: 걸어가라고 하지 않음(제목·말)', () => {
    assert.deepStrictEqual([E0.title, E0.sub, E0.u], ['가온고속버스터미널까지 이동', '지하철·버스나 택시로 · 고속버스 · 배차 약 40분', 'km']);
    assert(said0.some(x => x.startsWith('가온고속버스터미널까지 2.5킬로미터 떨어져 있습니다. 지하철·버스나 택시로 가세요. 고속버스를 탑니다')), said0.join(' | '));
  });
  await k.page.screenshot({ path: path.join(OUT, 'intercity-4-far.png') });
  await k.page.evaluate(() => window.__navi.finishNav(false));
  await k.page.waitForTimeout(300);
  t('키 있음 오류 없음', () => assert.deepStrictEqual(k.errors, []));
  await k.context.close();

  // 먼 길 안내(KTX 길, 손으로 넘기기): 걷기 → 1호선 → 걷기 → KTX → 걷기 → 300번 버스 → 걷기
  const g = await newPage(browser, { key: 'TEST/key+=' });
  await transitTo(g.page, FAR);
  await g.page.waitForSelector('.rcard--tr');
  await g.page.click('#btnStart');
  await g.page.waitForFunction(() => window.__navi.S.screen === 'guide');
  await g.page.waitForTimeout(300);
  const gpanel = () => g.page.evaluate(() => ({ title: document.querySelector('#mpTitle').textContent, sub: document.querySelector('#mpSub').textContent, n: document.querySelector('#mpDist').textContent, u: document.querySelector('#mpUnit').textContent,
    hint: document.querySelector('#nexthint').hidden ? '' : document.querySelector('#nexthint').innerText.replace(/\n+/g, ' '), btn: document.querySelector('#gNext').textContent }));
  const steps = [];
  let ktx = null;
  for (let i = 0; i < 12; i++) {
    const st = await gpanel();
    steps.push(`${st.btn} → ${st.title}`);
    if (st.title === 'KTX 타기') { ktx = { wait: st }; await g.page.screenshot({ path: path.join(OUT, 'intercity-5-ktx.png') }); }
    if (st.title === '나래남역에서 내리기' && ktx) ktx.ride = st;
    if (await g.page.evaluate(() => document.querySelector('#gNext').hidden)) break;
    await g.page.click('#gNext');
    await g.page.waitForTimeout(80);
  }
  t('안내: 1호선 → KTX → 300번 버스(역까지 걸어서 7km 같은 말 없음)', () => assert.deepStrictEqual(steps.slice(0, 10), [
    '도착했어요 → 가온중앙역까지 걷기', '탔어요 → 1호선 타기', '내렸어요 → 가온남문역에서 내리기', '도착했어요 → 가온역까지 걷기', '탔어요 → KTX 타기', '내렸어요 → 나래남역에서 내리기',
    '도착했어요 → 나래시장 정류장까지 걷기', '탔어요 → 300번 버스 타기', '내렸어요 → 나래우체국에서 내리기', '도착했어요 → 가온시 목적지까지 걷기']));
  t('KTX 기다림: 가온역 · 배차 약 30분, 내릴 역까지 km', () => assert.deepStrictEqual([ktx.wait.sub, ktx.wait.u], ['가온역 · 배차 약 30분', 'km']));
  t('KTX 타고 감: 내릴 역까지 km, 도착 예정 시각', () => { assert.strictEqual(ktx.ride.u, 'km'); assert(/^KTX · (오전|오후) \d{1,2}:\d{2} 도착 예정$/.test(ktx.ride.sub), ktx.ride.sub); });
  const gs = await g.page.evaluate(() => window.__said.slice());
  t('말: KTX 를 타세요(걸리는 시간)·내리세요', () => {
    const all = gs.join(' / ');
    for (const x of ['가온역까지', 'KTX를 탑니다', '가온역에서 KTX를 타세요. 나래남역까지 약 1시간 갑니다', '나래남역입니다. 내리세요']) assert(all.includes(x), x + ' / ' + all);
    assert(!/7\.?\d*킬로미터 걸어가세요/.test(all), all);
  });
  t('먼 길 안내 오류 없음', () => assert.deepStrictEqual(g.errors, []));
  await g.context.close();

  // 3. 안드로이드: 앱 실행 intent, 아이폰: 앱 스토어
  const n = await newPage(browser, { ua: ANDROID, key: 'TEST/key+=' });
  await transitTo(n.page, FAR);
  const B2 = await books(n.page, '#icCard');
  t('안드로이드: 코레일톡·SRT·티머니GO 앱 실행(없으면 플레이 스토어)', () => assert.deepStrictEqual(B2, [
    ['코레일톡', 'KTX·ITX·무궁화', 'intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.korail.talk;end', null],
    ['SRT', '수서·동탄·평택지제', 'intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=kr.co.srail.newapp;end', null],
    ['티머니GO', '고속·시외버스', 'intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=kr.co.tmoney.tia;end', null]]));
  await schedDone(n.page);
  const S2 = await scheds(n.page);
  t('안드로이드: 시간표 줄을 누르면 앱 — 열차는 코레일톡(SRT 열차는 SRT), 버스는 티머니GO', () => {
    const K = ['korail', INTENT('com.korail.talk'), null], R = ['srt', INTENT('kr.co.srail.newapp'), null], B = ['bus', INTENT('kr.co.tmoney.tia'), null];
    assert.deepStrictEqual(S2.map(x => x.hrefs), [[K, K, R, K], [B, B, B, B], [B, B, B, B]]);
  });
  t('안드로이드 오류 없음', () => assert.deepStrictEqual(n.errors, []));
  await n.context.close();
  const i = await newPage(browser, { ua: IPHONE, key: 'TEST/key+=', time: LATE });
  await transitTo(i.page, FAR);
  const B3 = await books(i.page, '#icCard');
  t('아이폰: 앱 스토어(설치되어 있으면 ‘열기’)', () => assert.deepStrictEqual(B3.map(x => x[2]), ['https://apps.apple.com/kr/app/id1000558562', 'https://apps.apple.com/kr/app/id1350286957', 'https://apps.apple.com/kr/app/id1483433931']));
  await schedDone(i.page);
  const S3 = await scheds(i.page);
  t('막차 뒤(수 23:10): 남은 편 없음 + 다음 날 첫 편', () => {
    assert.deepStrictEqual(S3.map(x => [x.rows.length, x.left, x.msg]), [
      [0, '', '오늘 남은 기차가 없습니다. 내일 첫 편 05:30 KTX 100.'],
      [0, '', '오늘 남은 고속버스가 없습니다. 내일 첫 편 06:00 일반.'],
      [0, '', '오늘 남은 시외버스가 없습니다. 내일 첫 편 06:00 일반.']]);
  });
  t('아이폰 오류 없음', () => assert.deepStrictEqual(i.errors, []));
  await i.context.close();

  // 4. 320px: 넘치지 않음
  const s = await newPage(browser, { width: 320, key: 'TEST/key+=', time: SAT });
  await transitTo(s.page, FAR);
  await s.page.waitForFunction(() => document.querySelectorAll('#icCard .ichub').length >= 10, null, { timeout: 8000 });
  await schedDone(s.page);
  const S4 = await scheds(s.page);
  t('토요일 14:20: 토·일만 다니는 KTX 999(14:40)도, SRT 는 주말 요금, 오늘 남은 19편', () => {
    assert.deepStrictEqual(S4[0].rows, [ROWS_WED.rail[0], ['14:40', 'KTX 999', '17:10 도착 · 2시간 30분', '59,800원'], ROWS_WED.rail[1], ['15:10', 'SRT 301', '17:35 도착 · 2시간 25분', '54,600원']]);
    assert.strictEqual(S4[0].left, '오늘 남은 19편 — 나머지는 예매 앱에서');
  });
  const ov = await s.page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('#icCard, #icCard .ichubs__list, #icCard .bookrow__btns, #icCard .icsch, #icCard .icrow, #icCard .icsch__t')].every(x => x.scrollWidth <= x.clientWidth + 1),
    [...document.querySelectorAll('#icCard .icrow__mid small')].every(x => x.scrollWidth <= x.clientWidth + 1)]);
  t('320px: 넘치지 않음(시간표 줄의 도착·걸리는 시간도 다 보임)', () => assert.deepStrictEqual(ov, [0, true, true]));
  await s.page.evaluate(() => window.__navi.setSheetSize('full'));
  await s.page.waitForTimeout(300);
  await s.page.screenshot({ path: path.join(OUT, 'intercity-2-320.png') });
  t('320px 오류 없음', () => assert.deepStrictEqual(s.errors, []));
  await s.context.close();

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
