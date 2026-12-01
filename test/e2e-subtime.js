// 지하철 다음 열차(v4.2) 시험(가짜 ODsay, 시계 고정): node test/e2e-subtime.js
//  · 노선도 → 시청역 카드: 노선(1·2호선)·방면마다 남은 시간(곧 도착·2분 뒤)과 시각·행선지·급행, 평일·토·휴일 고르기
//  · 처음만 ODsay 에 묻고(반경 검색 1번·노선마다 시간표 1번) 다시 열거나 앱을 다시 열면 이 기기에 받아 둔 것으로
//  · 시각이 지나면 남은 시간을 고침, 막차 뒤 ‘오늘 열차 끝 · 첫차’, 토요일·성탄절은 그 시간표
//  · 실시간은 지도 앱으로: 카카오맵 검색 주소(안드로이드는 intent)·네이버 지도
//  · 키 없음 → ‘ODsay 키 넣기’ → 설정에서 넣고 닫으면 받음, 틀린 키 → 키 확인하기, 예전 형식이 안 되면 새 형식, 시간표가 없는 역(부산)
//  · 320px 밤 화면에서 넘치지 않음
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
const WED = '2026-12-02T14:24:30+09:00';
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };

async function newPage(browser, { width = 390, theme = 'day', key = 'TEST/key+=', mockOpt = {}, ua = null, time = WED } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'], ...(ua ? { userAgent: ua, isMobile: true } : {}) });
  await context.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html';
    const fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }, body: fs.readFileSync(fp) });
  });
  const log = await mock.install(context, mockOpt);
  await context.addInitScript(([th, k]) => {
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: th, odsayKey: k }, meta: { ko: 1 } }));
  }, [theme, key]);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(time));
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 15000 });
  await page.waitForTimeout(400);
  return { context, page, log, errors };
}
// 노선도 → 목록의 n 번째 역 카드
async function openCard(page, n = 0) {
  if (await page.evaluate(() => window.__navi.S.screen) !== 'subway') {
    await page.click('#btnSubway');
    await page.waitForFunction(() => window.__navi.S.screen === 'subway');
  }
  await page.waitForSelector('.subitem');
  await page.click(`.subitem >> nth=${n}`);
  await page.waitForFunction(() => window.__navi.S.screen === 'place' && document.querySelector('#stTimes'));
}
// 열차 칸 읽기: 머리(요일), 노선마다 [이름, [방면, 남은 시간, 시각·행선지, 곧 도착?]…]
const times = page => page.evaluate(() => {
  const box = document.querySelector('#stTimes');
  if (!box) return null;
  return {
    day: box.querySelector('#stDay').textContent,
    msg: [...box.querySelectorAll('.sttimes__msg, .stline__msg')].map(x => x.textContent),
    lines: [...box.querySelectorAll('.stline')].map(l => [l.querySelector('.stline__name b').textContent,
      [...l.querySelectorAll('.stway')].map(w => [w.querySelector('.stway__name').textContent, w.querySelector('.stway__wait').textContent, w.querySelector('.stway__more').textContent, w.querySelector('.stway__wait').classList.contains('stway__wait--now')])]),
    kakao: (box.querySelector('#stKakao') || {}).href || null,
    naver: box.querySelector('#stNaver') ? (box.querySelector('#stNaver').href || box.querySelector('#stNaver').tagName) : null,
    loading: !!box.querySelector('.loading'),
  };
});
const odCalls = log => log.filter(x => x.startsWith('odsay-'));
const tick = (page, when) => page.evaluate(() => window.__navi.subTimesTick()).then(() => when);

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const { context, page, log, errors } = await newPage(browser);

  // 1. 시청역 카드: 노선·방면마다 다음 열차
  await openCard(page);
  await page.waitForSelector('#stTimes .stline', { timeout: 8000 });
  const T1 = await times(page);
  t('머리: 시간표 · 평일(수요일)', () => assert.strictEqual(T1.day, '시간표 · 평일'));
  t('노선: 1호선·2호선(역의 노선 차례)', () => assert.deepStrictEqual(T1.lines.map(l => l[0]), ['1호선', '2호선']));
  t('1호선 청량리 방면: 2분 뒤 · 14:27 광운대행 · 다음 14:33 청량리행, 14:39', () => assert.deepStrictEqual(T1.lines[0][1][0], ['청량리 방면', '2분 뒤', '14:27 광운대행 · 다음 14:33 청량리행, 14:39', false]));
  t('1호선 서울역 방면: 곧 도착(빨강) · 14:25 인천행 · 다음 14:28 천안행 급행, 14:31', () => assert.deepStrictEqual(T1.lines[0][1][1], ['서울역 방면', '곧 도착', '14:25 인천행 · 다음 14:28 천안행 급행, 14:31', true]));
  t('2호선 내선순환 2분 뒤, 외선순환 곧 도착(14:24 — 그 분 안의 열차)', () => assert.deepStrictEqual(T1.lines[1][1].map(w => [w[0], w[1], w[2].slice(0, 9)]), [['내선순환', '2분 뒤', '14:27 성수행'], ['외선순환', '곧 도착', '14:24 신도림']]));
  const c1 = odCalls(log);
  t('ODsay: 반경 검색 1번(600m·지하철) + 노선마다 시간표 1번(급행 포함)', () => {
    assert.strictEqual(c1.length, 3, c1.join(' | '));
    assert(/^odsay-pointSearch 126\.976240,37\.564370 r=600 c=2$/.test(c1[0]), c1[0]);
    assert.deepStrictEqual(c1.slice(1).sort(), ['odsay-subwayTimeTable id=132 exp=1', 'odsay-subwayTimeTable id=201 exp=1']);
  });
  t('실시간은 지도 앱으로: 카카오맵 검색 주소(컴퓨터), 네이버 지도 웹', () => {
    assert.strictEqual(T1.kakao, 'https://map.kakao.com/link/search/%EC%8B%9C%EC%B2%AD%EC%97%AD');
    assert.strictEqual(T1.naver, 'https://map.naver.com/p/search/%EC%8B%9C%EC%B2%AD%EC%97%AD');
  });
  await page.evaluate(() => window.__navi.setSheetSize('full'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'subtime-1-card.png') });

  // 2. 평일·토·휴일 고르기
  await page.click('#stTimes .seg button:has-text("토")');
  const T2 = await times(page);
  t('‘토’ → 토요일 시간표(8분마다: 4분 뒤 14:29)', () => { assert.strictEqual(T2.day, '시간표 · 토요일'); assert.deepStrictEqual(T2.lines[0][1][0].slice(0, 2), ['청량리 방면', '4분 뒤']); });
  await page.click('#stTimes .seg button:has-text("휴일")');
  const T2b = await times(page);
  t('‘휴일’ → 휴일 시간표(10분마다: 14:24 곧 도착, 다음 14:34·14:44)', () => { assert.strictEqual(T2b.day, '시간표 · 휴일'); assert.deepStrictEqual(T2b.lines[0][1][0].slice(0, 3), ['청량리 방면', '곧 도착', '14:24 청량리행 · 다음 14:34, 14:44']); });

  // 3. 닫았다 다시 열기: 요일은 오늘로, 서버에 다시 묻지 않음
  await page.click('#qClear');
  await page.waitForFunction(() => window.__navi.S.screen === 'subway');
  await openCard(page);
  const T3 = await times(page);
  t('다시 열면 오늘(평일) 시간표, ODsay 에 다시 묻지 않음', () => { assert.strictEqual(T3.day, '시간표 · 평일'); assert.strictEqual(T3.lines.length, 2); assert.strictEqual(odCalls(log).length, 3); });

  // 4. 시각이 지나면 남은 시간을 고침(20초마다 — 여기서는 바로)
  await page.clock.setFixedTime(new Date('2026-12-02T14:27:30+09:00'));
  await tick(page);
  const T4 = await times(page);
  t('14:27:30 → 청량리 방면 곧 도착(14:27), 서울역 방면 곧 도착(14:28 천안행 급행)', () => {
    assert.deepStrictEqual(T4.lines[0][1][0].slice(0, 2), ['청량리 방면', '곧 도착']);
    assert.deepStrictEqual(T4.lines[0][1][1].slice(0, 3), ['서울역 방면', '곧 도착', '14:28 천안행 급행 · 다음 14:31 인천행, 14:37 인천행']);
  });
  // 막차 뒤(목요일 01:30 = 수요일 운행 끝)
  await page.clock.setFixedTime(new Date('2026-12-03T01:30:00+09:00'));
  await tick(page);
  const T5 = await times(page);
  t('막차 뒤: 오늘 열차 끝 · 첫차 05:03 광운대행', () => assert.deepStrictEqual(T5.lines[0][1][0].slice(0, 3), ['청량리 방면', '오늘 열차 끝', '첫차 05:03 광운대행']));
  // 토요일·성탄절
  await page.clock.setFixedTime(new Date('2026-12-05T10:00:00+09:00'));
  await tick(page);
  const T6 = await times(page);
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+09:00'));
  await tick(page);
  const T7 = await times(page);
  t('토요일은 토요일, 성탄절(금)은 휴일 시간표', () => assert.deepStrictEqual([T6.day, T7.day], ['시간표 · 토요일', '시간표 · 휴일']));
  t('오류 없음', () => assert.deepStrictEqual(errors, []));

  // 5. 앱을 다시 열어도 이 기기에 받아 둔 시간표로(서버에 묻지 않음)
  await page.clock.setFixedTime(new Date(WED));
  await page.reload();
  await page.waitForFunction(() => !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 15000 });
  await openCard(page);
  await page.waitForSelector('#stTimes .stline');
  t('다시 연 앱: 받아 둔 시간표(ODsay 호출 그대로 3번)', () => assert.strictEqual(odCalls(log).length, 3));
  await context.close();

  // 6. 키 없음 → ‘ODsay 키 넣기’ → 설정에서 넣고 닫으면 받음
  const k = await newPage(browser, { key: '' });
  await openCard(k.page);
  const N1 = await times(k.page);
  t('키 없음: 안내와 ‘ODsay 키 넣기’, 지도 앱 단추는 그대로, ODsay 에 묻지 않음', () => {
    assert(/ODsay 키를 넣으면/.test(N1.msg[0]), N1.msg.join('|'));
    assert(N1.kakao);
    assert.strictEqual(odCalls(k.log).length, 0);
  });
  await k.page.click('#stKey');
  await k.page.waitForSelector('#odsayKey');
  await k.page.fill('#odsayKey', 'TEST/key+=');
  await k.page.press('#odsayKey', 'Tab');
  await k.page.click('#overlay .icon-btn[aria-label="닫기"]');
  await k.page.waitForSelector('#stTimes .stline', { timeout: 8000 });
  const N2 = await times(k.page);
  t('키를 넣고 설정을 닫으면 그 자리에서 시간표를 받음', () => assert.deepStrictEqual(N2.lines.map(l => l[0]), ['1호선', '2호선']));
  t('키 없음 오류 없음', () => assert.deepStrictEqual(k.errors, []));
  await k.context.close();

  // 7. 틀린 키 → 키 확인하기
  const w = await newPage(browser, { key: 'WRONG' });
  await openCard(w.page);
  await w.page.waitForSelector('#stRetry', { timeout: 8000 });
  const W1 = await times(w.page);
  const wb = await w.page.$$eval('#stTimes .sttimes__btns .btn', bs => bs.map(b => b.textContent));
  t('틀린 키: ‘ODsay 키를 확인하지 못했습니다…’, 다시 받기·키 확인하기', () => { assert(/ODsay 키를 확인하지 못했습니다/.test(W1.msg[0]), W1.msg[0]); assert.deepStrictEqual(wb, ['다시 받기', '키 확인하기']); });
  await w.context.close();

  // 8. 예전 형식 시간표가 안 되면 새 형식으로 / 시간표가 없는 역(부산 서면 — 가짜 서버의 반경 검색에 없음)
  const o = await newPage(browser, { mockOpt: { odsayOldTt: false } });
  await openCard(o.page);
  await o.page.waitForSelector('#stTimes .stline', { timeout: 8000 });
  const O1 = await times(o.page);
  t('예전 형식 오류 → 새 형식(searchSubwaySchedule)으로 받아 보여 줌', () => {
    assert.deepStrictEqual(O1.lines[0][1][0].slice(0, 2), ['청량리 방면', '2분 뒤']);
    assert.strictEqual(odCalls(o.log).filter(x => x.startsWith('odsay-searchSubwaySchedule')).length, 2);
  });
  await o.page.click('#qClear');
  await o.page.waitForFunction(() => window.__navi.S.screen === 'subway');
  await o.page.evaluate(() => window.__navi.setSubPin({ lat: 35.1560, lng: 129.0610 }));
  await o.page.waitForFunction(() => document.querySelector('.subitem .item__name').textContent === '서면역');
  await openCard(o.page);
  await o.page.waitForSelector('#stTimes .sttimes__msg', { timeout: 8000 });
  const O2 = await times(o.page);
  t('시간표가 없는 역: ‘이 역의 시간표를 찾지 못했습니다’, 지도 앱은 ‘부산 서면역’으로', () => {
    assert(/시간표를 찾지 못했습니다/.test(O2.msg[0]), O2.msg.join('|'));
    assert.strictEqual(O2.kakao, 'https://map.kakao.com/link/search/' + encodeURIComponent('부산 서면역'));
  });
  t('새 형식·부산 오류 없음', () => assert.deepStrictEqual(o.errors, []));
  await o.context.close();

  // 9. 안드로이드: 카카오맵 앱(intent, 없으면 웹)·네이버 지도 앱 단추
  const a = await newPage(browser, { ua: ANDROID });
  await openCard(a.page);
  await a.page.waitForSelector('#stTimes .stline', { timeout: 8000 });
  const A1 = await times(a.page);
  t('안드로이드: 카카오맵 intent(역 자리 곁 검색, 없으면 웹), 네이버 지도는 앱 단추', () => {
    assert(A1.kakao.startsWith('intent://search?q=%EC%8B%9C%EC%B2%AD%EC%97%AD&p=37.564370,126.976240#Intent;scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url='), A1.kakao);
    assert.strictEqual(A1.naver, 'BUTTON');
  });
  await a.context.close();

  // 10. 320px 밤 화면: 넘치지 않음
  const n = await newPage(browser, { width: 320, theme: 'night' });
  await openCard(n.page);
  await n.page.waitForSelector('#stTimes .stline', { timeout: 8000 });
  await n.page.evaluate(() => window.__navi.setSheetSize('full'));
  await n.page.waitForTimeout(400);
  const ov = await n.page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('#stTimes .stway, #stTimes .sttimes__head')].every(x => x.scrollWidth <= x.clientWidth + 1)]);
  t('320px: 넘치지 않음', () => assert.deepStrictEqual(ov, [0, true]));
  await n.page.screenshot({ path: path.join(OUT, 'subtime-2-320-night.png') });
  t('320px 밤 오류 없음', () => assert.deepStrictEqual(n.errors, []));
  await n.context.close();

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
