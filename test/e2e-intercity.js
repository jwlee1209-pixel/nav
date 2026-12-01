// 기차·고속버스·시외버스(v4.5) 시험(가짜 네트워크): node test/e2e-intercity.js
//  · 대중교통 경로 화면에서 먼 길(곧은 거리 40km 이상)이면 ‘기차·고속버스·시외버스’ 칸, 가까운 길은 없음
//  · 키 없음: ‘ODsay 키 넣기’와 예매 단추(컴퓨터는 누리집 — 코레일·SRT·고속버스·시외버스)
//  · 키 있음: 출발 쪽·도착 쪽 곁의 기차역·고속·시외버스터미널(가까운 차례), 누르면 장소 카드(기차 예매 줄), 뒤로 → 경로 화면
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
const FAR = { name: '가온시 목적지', addr: '', lat: 36.3504, lon: 127.3845 };       // 시험 출발점에서 약 140km
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };

async function newPage(browser, { width = 390, ua = null, key = '' } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'], ...(ua ? { userAgent: ua, isMobile: true } : {}) });
  await context.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html';
    const fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }, body: fs.readFileSync(fp) });
  });
  const log = await mock.install(context, {});
  await context.addInitScript(k => {
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', odsayKey: k }, meta: { ko: 1 } }));
  }, key);
  const page = await context.newPage();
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
    for (const c of H1) {
      assert.deepStrictEqual(c[1].map(x => x[0]), ['가온역', '가온남역', '가온고속버스터미널', '가온센트럴터미널', '가온시외버스터미널']);
      assert.deepStrictEqual(c[1].map(x => x[1]), ['기차역', '기차역', '고속버스터미널', '고속버스터미널', '시외버스터미널']);
      assert(c[1].every(x => /^[\d.]+\s?k?m$/.test(x[2])), JSON.stringify(c[1]));
    }
  });
  const pl = k.log.filter(x => x.startsWith('odsay-pointSearch'));
  t('ODsay: 출발지·도착지 곁을 한 번씩(반경 20km, 3:4:6)', () => { assert.strictEqual(pl.length, 2, pl.join(' | ')); assert(pl.every(x => / r=20000 c=3:4:6$/.test(x)), pl.join(' | ')); });
  await k.page.evaluate(() => window.__navi.setSheetSize('full'));
  await k.page.waitForTimeout(300);
  await k.page.screenshot({ path: path.join(OUT, 'intercity-1.png') });
  // 역 누르기 → 장소 카드(기차 예매) → 뒤로 → 경로 화면
  await k.page.click('#icCard .ichubs >> nth=1 >> .ichub >> nth=0');
  await k.page.waitForFunction(() => window.__navi.S.screen === 'place');
  const C1 = await k.page.evaluate(() => [document.querySelector('.place__name').textContent, document.querySelector('.place__meta').textContent.split(' · ')[0], [...document.querySelectorAll('#placeBook .bookbtn b')].map(x => x.textContent)]);
  t('도착 쪽 기차역 → 장소 카드(기차역, 기차 예매)', () => assert.deepStrictEqual(C1, ['가온역', '기차역', ['코레일', 'SRT']]));
  await k.page.click('#qClear');
  await k.page.waitForFunction(() => window.__navi.S.screen === 'preview' && document.querySelector('#icCard'));
  const back = await k.page.evaluate(() => [window.__navi.S.trip.dest.name, document.querySelectorAll('#icCard .ichub').length]);
  t('뒤로 → 같은 경로 화면(곁의 역·터미널 그대로, 다시 묻지 않음)', () => { assert.deepStrictEqual(back, ['가온시 목적지', 10]); assert.strictEqual(k.log.filter(x => x.startsWith('odsay-pointSearch')).length, 2); });
  t('키 있음 오류 없음', () => assert.deepStrictEqual(k.errors, []));
  await k.context.close();

  // 3. 안드로이드: 앱 실행 intent, 아이폰: 앱 스토어
  const n = await newPage(browser, { ua: ANDROID });
  await transitTo(n.page, FAR);
  const B2 = await books(n.page, '#icCard');
  t('안드로이드: 코레일톡·SRT·티머니GO 앱 실행(없으면 플레이 스토어)', () => assert.deepStrictEqual(B2, [
    ['코레일톡', 'KTX·ITX·무궁화', 'intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.korail.talk;end', null],
    ['SRT', '수서·동탄·평택지제', 'intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=kr.co.srail.newapp;end', null],
    ['티머니GO', '고속·시외버스', 'intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=kr.co.tmoney.tia;end', null]]));
  await n.context.close();
  const i = await newPage(browser, { ua: IPHONE });
  await transitTo(i.page, FAR);
  const B3 = await books(i.page, '#icCard');
  t('아이폰: 앱 스토어(설치되어 있으면 ‘열기’)', () => assert.deepStrictEqual(B3.map(x => x[2]), ['https://apps.apple.com/kr/app/id1000558562', 'https://apps.apple.com/kr/app/id1350286957', 'https://apps.apple.com/kr/app/id1483433931']));
  await i.context.close();

  // 4. 320px: 넘치지 않음
  const s = await newPage(browser, { width: 320, key: 'TEST/key+=' });
  await transitTo(s.page, FAR);
  await s.page.waitForFunction(() => document.querySelectorAll('#icCard .ichub').length >= 10, null, { timeout: 8000 });
  const ov = await s.page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('#icCard, #icCard .ichubs__list, #icCard .bookrow__btns')].every(x => x.scrollWidth <= x.clientWidth + 1)]);
  t('320px: 넘치지 않음', () => assert.deepStrictEqual(ov, [0, true]));
  await s.page.evaluate(() => window.__navi.setSheetSize('full'));
  await s.page.waitForTimeout(300);
  await s.page.screenshot({ path: path.join(OUT, 'intercity-2-320.png') });
  t('320px 오류 없음', () => assert.deepStrictEqual(s.errors, []));
  await s.context.close();

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
