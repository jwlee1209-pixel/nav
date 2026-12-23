// 배터리 방전 대비(v6.4) 시험(가짜 네트워크·가짜 배터리, 지어낸 충전소): node test/e2e-power.js
//  · 첫 화면: 20% 아래면 단추, ‘충전할 곳’(대여 앱·충전하는 곳·편의점), 키 없음·활용신청 안 함·서버가 안 될 때, 검색 칸의 말, 경로 화면의 한 줄
//  · 키 없이도 앱에 든 역 목록(v6.6, 실제 역 이름): 가까운 역, 고르면 장소 카드, 대중교통으로 타고 내릴 역이 겹치지 않게, 인터넷 없이
//  · 안내: 배터리 단추, 20·10·5%와 ‘도착 전에 꺼짐’ 알림(한 번씩, 회전 앞에서는 미룸), 5%에 앞으로 갈 길, 충전하면 그침, 약한 충전기
//  · 절전 화면: 저절로·손으로, 지도를 그리지 않음, 누르면 지도를 잠깐, 끄면 다시 켜지지 않음, 깨어나면 제자리
//  · 들렀다 가기(차), 대중교통은 걸어가기 + 원래 가던 곳 남기기, 이어서 안내(폰이 꺼졌다 켜짐), 설정, 아이폰, 좁은 화면·가로·작은 창
const { chromium } = require('playwright');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const KEY = 'TEST/bike+key==', TKEY = 'TEST/key+=';
let fails = 0, n = 0;
const t = (name, fn) => { n++; try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 8).join(' ')); } };
const DEST = { name: '시험극장', addr: '서울 가상구 대학로 101', lat: F.P.G[1], lon: F.P.G[0] };

// lv 배터리(%), ch 꽂혀 있는가, api false 면 배터리를 알려 주지 않는 브라우저
async function open(browser, { w = 390, h = 844, ua = AND, st = {}, net = {}, me = F.P.A, lv = 62, ch = false, api = true, raw = {}, ls = {} } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', ...(ua ? { userAgent: ua, isMobile: true } : {}) });
  const log = await mock.install(c, { bike: true, ...net });
  await mock.site(c);
  await c.addInitScript(([s, me, lv, ch, api, raw, ls]) => {
    if (!localStorage.getItem('gilnavi.v1')) { localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', ...s }, meta: { ko: 1 }, ...raw })); for (const k in ls) localStorage.setItem(k, ls[k]); }
    const cbs = []; window.__said = [];
    window.__fix = (lon, lat, speed = 0, heading = null, acc = 6) => { window.__p = { coords: { longitude: lon, latitude: lat, accuracy: acc, speed, heading }, timestamp: Date.now() }; cbs.forEach(f => f(window.__p)); };
    window.__fix(me[0], me[1]);
    const g = { watchPosition: f => { cbs.push(f); setTimeout(() => f(window.__p), 0); return 1; }, clearWatch() {}, getCurrentPosition: f => f(window.__p) };
    Object.defineProperty(navigator, 'geolocation', { get: () => g });
    if (!api) { navigator.getBattery = undefined; return; }
    const L = {}, b = { level: lv / 100, charging: ch, addEventListener: (k, f) => { (L[k] = L[k] || []).push(f); } };
    window.__batt = (l, c) => { const a = b.level, d = b.charging; if (l != null) b.level = l / 100; if (c != null) b.charging = c; if (b.charging !== d) (L.chargingchange || []).forEach(f => f()); if (b.level !== a) (L.levelchange || []).forEach(f => f()); };
    navigator.getBattery = () => Promise.resolve(b);
  }, [st, me, lv, ch, api, raw, ls]);
  const p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await ready(p);
  return { c, p, log, errs };
}
async function ready(p) {
  await p.goto(mock.SITE);
  await p.waitForFunction(() => window.__navi && !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 20000 });
  await p.evaluate(() => { const V = window.__navi.Voice, o = V.say.bind(V); V.say = (x, y) => { window.__said.push(x); return o(x, y); }; });
}
const plan = async (p, mode = 'car', dest = DEST) => {
  await p.evaluate(([d, m]) => window.__navi.startTrip(d, { mode: m }), [dest, mode]);
  await p.waitForFunction(() => { const x = window.__navi.S.trip; return x && !x.loading && (x.routes.length || (x.tr && x.tr.done && x.tr.list.length)); }, null, { timeout: 30000 });
  await p.waitForTimeout(80);
};
const start = async (p, mode, dest) => { await plan(p, mode, dest); await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav && window.__navi.S.screen === 'guide'); await p.waitForTimeout(80); };
// 안내를 시작한 지 30초가 지난 셈으로
const later = (p, s = 30) => p.evaluate(s => { window.__navi.S.nav.startTs -= s * 1000; window.__navi.batWatch(); }, s);
const said = p => p.evaluate(() => window.__said.splice(0));
const txt = (p, s) => p.$eval(s, e => (e.closest('[hidden]') ? null : e.innerText.replace(/\s+/g, ' ').trim())).catch(() => null);
const vis = (p, s) => p.$eval(s, e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none'; }).catch(() => false);
const items = (p, s) => p.$$eval(s + ' .power__it', L => L.map(e => [e.querySelector('.item__name').textContent, e.querySelector('.item__addr').textContent, e.querySelector('.item__dist').textContent, e.classList.contains('is-shut')]));
const idle = p => p.waitForFunction(() => !document.querySelector('#powerBox .loading'), null, { timeout: 15000 });
const btn = (p, name) => p.click(`#dialog button:has-text("${name}")`);

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const done = async (x, name) => { t(`${name}: 화면 오류 없음`, () => assert.deepStrictEqual(x.errs, [])); await x.c.close(); };

  console.log('첫 화면과 충전할 곳(키 없음)');
  let x = await open(browser); let { p, log } = x;
  const chip0 = await p.$('#chipPower');
  t('배터리가 넉넉하면 단추가 없다', () => assert.strictEqual(chip0, null));
  await p.evaluate(() => window.__batt(18));
  const chip = await txt(p, '#chipPower');
  await p.evaluate(() => window.__batt(null, true)); const chipCh = await p.$('#chipPower');
  await p.evaluate(() => window.__batt(null, false));
  t('20% 아래면 맨 앞에 ‘18% · 충전할 곳’, 꽂으면 사라짐', () => { assert.strictEqual(chip, '18% · 충전할 곳'); assert.strictEqual(chipCh, null); });
  await p.click('#btnPower'); await idle(p);
  let v = await p.evaluate(() => ({ now: document.querySelector('#powerNow').innerText, apps: [...document.querySelectorAll('.power__apps a')].map(a => [a.id, a.textContent, a.getAttribute('href')]), nokey: !!document.querySelector('#powerNoKey'), src: document.querySelector('#powerSrc').textContent }));
  t('지금 배터리, 충전돼지·완충이는 플레이 스토어의 그 앱으로', () => { assert.match(v.now, /지금 18%/); assert.deepStrictEqual(v.apps.map(a => a[1]), ['충전돼지', '완충이']); assert(v.apps[0][2].startsWith('intent://details?id=com.panda.charge#Intent;scheme=market;')); });
  let L = await items(p, '#powerStores');
  t('가까운 편의점 가까운 순, 이름이 편의점이 아닌 가게도 편의점으로 적혀 있으면 나온다', () => assert.deepStrictEqual(L.map(a => a[0]), ['다솜슈퍼', 'CU 가온점', 'GS25 나래점']));
  t('키가 없으면 주민센터 등은 키를 넣으라고 알리고, 공공데이터포털에는 묻지 않는다', () => { assert(v.nokey); assert(!log.some(l => /^power-/.test(l))); assert.match(v.src, /OpenStreetMap.*역의 충전기: .*앱에 든 목록, 20\d\d년 \d+월에 읽음/); });
  L = await items(p, '#powerFree'); const how = await txt(p, '#powerHow'), nk = await txt(p, '#powerNoKey');
  t('키 없이도 가까운 역의 충전기: 여섯 곳, 겹치지 않고, 닫힌 역은 뒤로, 무엇에 꽂는지', () => {
    assert.strictEqual(L.length, 6); assert(L.some(a => a[0] === '종각역') && L.some(a => a[0] === '광화문역'), JSON.stringify(L)); assert.strictEqual(new Set(L.map(a => a[0])).size, 6);
    assert(L.every(a => /역이 열려 있는 동안|\d\d:\d\d(까지|~)/.test(a[1])), JSON.stringify(L)); const shut = L.map(a => +a[3]); assert.deepStrictEqual(shut, shut.slice().sort((a, b) => a - b));
    assert.match(how, /전동휠체어 급속충전기.*충전선/); assert.match(nk, /주민센터·도서관/);
  });
  await p.evaluate(() => [...document.querySelectorAll('#powerFree .power__it')].find(e => /종각역/.test(e.textContent)).click()); await p.waitForFunction(() => window.__navi.S.screen === 'place');
  v = await p.evaluate(() => ({ name: document.querySelector('.place__name').textContent, meta: document.querySelector('.place__meta').textContent, box: document.querySelector('#sheetBody').innerText.replace(/\s+/g, ' '), walk: !!document.querySelector('#btnWalkSt') }));
  t('역을 고르면 장소 카드: 휴대폰 충전, 어디에 있는지, 걸어서', () => { assert.strictEqual(v.name, '종각역'); assert.match(v.meta, /휴대폰 충전/); assert.match(v.box, /지하 1층 1번 출구 쪽/); assert(v.walk); });
  await p.evaluate(() => history.back()); await p.waitForFunction(() => window.__navi.S.screen === 'home');
  await p.click('#btnPower'); await idle(p);
  await p.click('#btnPowerKey'); const grp = await vis(p, '#powerGroup');
  t('‘키 넣기’는 설정의 배터리 칸으로', () => assert(grp));
  await p.click('#powerGet'); const nokey = await txt(p, '#powerMsg');
  t('키 없이 ‘자료 받기’를 누르면 먼저 키를 넣으라고', () => assert.match(nokey, /먼저 위의 ‘자전거’ 칸에 키/));
  await p.click('.ov__head button'); await p.click('#chipPower'); await idle(p);
  await p.click('#powerStores .power__it:nth-child(2)'); await p.waitForFunction(() => window.__navi.S.screen === 'place');
  v = await p.evaluate(() => ({ name: document.querySelector('.place__name').textContent, meta: document.querySelector('.place__meta').textContent, ov: document.querySelector('#overlay').hidden }));
  t('고르면 장소 카드(길 안내를 고를 수 있게)', () => { assert.strictEqual(v.name, 'CU 가온점'); assert.match(v.meta, /편의점/); assert(v.ov); });
  await p.click('#btnWalkSt'); await p.waitForFunction(() => { const q = window.__navi.S.trip; return q && !q.loading && q.routes.length; }, null, { timeout: 20000 });
  v = await p.evaluate(() => [window.__navi.S.trip.mode, window.__navi.S.trip.dest.name]); await p.evaluate(() => document.querySelector('#plan .icon-btn').click());
  t('‘걸어서’로 바로 걷는 길', () => assert.deepStrictEqual(v, ['walk', 'CU 가온점']));
  await p.evaluate(() => { document.querySelector('#q').value = '충전 돼지'; document.querySelector('#q').dispatchEvent(new Event('input')); });
  const hint = await txt(p, '#powerHint');
  await p.evaluate(() => { document.querySelector('#q').value = '시험극장'; document.querySelector('#q').dispatchEvent(new Event('input')); }); const hint2 = await p.$('#powerHint');
  t('검색 칸에 ‘충전 돼지’ → ‘충전할 곳 보기’, 다른 말에는 없음', () => { assert.match(hint, /^충전할 곳 보기/); assert.strictEqual(hint2, null); });
  await done(x, '첫 화면');

  console.log('충전할 곳(키 있음)');
  x = await open(browser, { st: { bikeKey: KEY }, net: { powerCap: 4 } }); ({ p, log } = x);
  await p.click('#btnPower'); await idle(p);
  L = await items(p, '#powerFree');
  const open9 = await p.evaluate(() => { const d = new Date(), m = d.getHours() * 60 + d.getMinutes(); return d.getDay() > 0 && d.getDay() < 6 && m >= 540 && m < 1080; });
  t('역·복지관·도서관이 나오고, 휴대전화가 안 되는 곳·휠체어 충전기·부산 시청역은 빠진다', () => assert.deepStrictEqual(L.map(a => a[0]).sort(), ['가온동 주민센터', '나래복지관', '다솜도서관', '시청역', '종로5가역']));
  t('역은 어디에 몇 대·값, 닫힌 곳은 맨 뒤에 흐리게', () => {
    const s = L.find(a => a[0] === '시청역'), j = L.find(a => a[0] === '가온동 주민센터');
    assert.match(s[1], /역이 열려 있는 동안 · 지하 1층 대합실 안내소 앞 \/ \(B1\) 9번 출구 쪽 · 6대 · 무료/); assert.match(L.find(a => a[0] === '종로5가역')[1], /1,600원/);
    if (!open9) { assert.strictEqual(L[L.length - 1][0], '가온동 주민센터'); assert(j[3]); assert.match(j[1], /지금 닫힘|오늘은 닫음/); }
  });
  t('두 자료를 쪽으로 나눠 모두(5줄·6줄을 4줄씩), 역 자료는 가장 새 판', () => { assert.deepStrictEqual(log.filter(l => /^power-/.test(l)).map(l => l.replace(/ raw=.*/, '')).sort(), ['power-docs', 'power-pub page=1 rows=1000 type=json', 'power-pub page=2 rows=4 type=json', 'power-rail new page=1 rows=1000', 'power-rail new page=2 rows=4']); });
  v = await txt(p, '#powerSrc');
  t('자료 이름과 받은 날', () => assert.match(v, /국토교통부_철도역 충전설비.*전국전동휠체어급속충전기표준데이터.*오늘 받음/));
  await ready(p); log.length = 0; log.powerDown = log.storesDown = true;
  await p.click('#btnPower'); await idle(p); L = await items(p, '#powerFree'); v = await txt(p, '#powerStores');
  t('다시 열면 받아 둔 자료로(인터넷이 안 되어도), 편의점은 연결하지 못했다고', () => { assert.strictEqual(L.length, 5); assert(!log.some(l => /^power-/.test(l))); assert.match(v, /연결하지 못했습니다/); });
  await p.evaluate(() => { document.querySelector('.ov__head button').click(); window.__navi.openSettings(); });
  await p.click('#powerGet'); await p.waitForFunction(() => !/받는 중/.test(document.querySelector('#powerMsg').textContent)); v = await txt(p, '#powerMsg');
  t('새로 받지 못해도 전에 받은 것은 그대로, 까닭을 알린다', () => assert.match(v, /역 3곳, 주민센터 등 3곳.*연결하지 못했습니다/));
  await p.click('.ov__head button'); log.storesDown = false; log.photonDown = true; await p.click('#btnPower'); await idle(p); L = await items(p, '#powerStores');
  t('편의점: 한 서버(Photon)가 안 되면 다른 서버(Nominatim)에서', () => { assert.deepStrictEqual(L.map(a => a[0]), ['다솜슈퍼', 'CU 가온점', 'GS25 나래점']); assert(log.some(l => /^nominatim .*bounded=1/.test(l))); });
  await done(x, '키 있음');

  x = await open(browser, { st: { bikeKey: KEY }, net: { powerNo: ['rail'] } }); ({ p } = x);
  await p.click('#btnPower'); await idle(p); L = await items(p, '#powerFree'); v = await txt(p, '#powerBad');
  t('한 자료만 활용신청했으면 그것은 보이고, 다른 하나는 이름과 함께 활용신청하라고', () => { assert.strictEqual(L.length, 3); assert.match(v, /국토교통부_철도역 충전설비.*활용신청/); });
  await done(x, '활용신청 안 함');
  x = await open(browser, { st: { bikeKey: 'WRONG' } }); ({ p } = x);
  await p.click('#btnPower'); await idle(p); L = await items(p, '#powerFree'); v = await txt(p, '#powerBad');
  const LS = await items(p, '#powerStores');
  t('틀린 키: 까닭을 알리고, 앱에 든 역 목록과 편의점은 그대로', () => { assert.strictEqual(L.length, 6); assert(L.some(a => a[0] === '종각역')); assert.match(v, /키가 맞는지/); assert.strictEqual(LS.length, 3); });
  await done(x, '틀린 키');

  console.log('경로 화면');
  x = await open(browser, { lv: 12 }); ({ p } = x);
  await plan(p, 'walk'); v = await txt(p, '#powerNote'); const first = await p.evaluate(() => document.querySelector('#sheetBody').firstElementChild.id);
  t('걸어서 32분, 12% → 도착하기 전에 꺼질 수 있다고 맨 위에', () => { assert.match(v, /지금 배터리 12%로는 도착하기 전에 꺼질 수 있습니다\. 떠나기 전에 충전하거나 빌리세요/); assert.strictEqual(first, 'powerNote'); });
  await p.evaluate(() => { window.__batt(null, true); window.__navi.renderSheet(); }); const n1 = await p.$('#powerNote');
  await p.evaluate(() => { window.__batt(60, false); window.__navi.renderSheet(); }); const n2 = await p.$('#powerNote');
  await p.evaluate(() => { window.__batt(12); window.__navi.store.settings.batWarn = false; window.__navi.renderSheet(); }); const n3 = await p.$('#powerNote');
  await p.evaluate(() => { window.__navi.store.settings.batWarn = true; }); await plan(p, 'taxi').catch(() => {}); const n4 = await p.$('#powerNote');
  t('충전 중·넉넉할 때·알림을 끈 때·택시에는 없다', () => assert.deepStrictEqual([n1, n2, n3, n4], [null, null, null, null]));
  await done(x, '경로 화면');

  console.log('안내 중 알림(차)');
  x = await open(browser, { lv: 43, st: { batDim: 0 } }); ({ p } = x);
  await start(p, 'car'); v = await txt(p, '#batpill');
  t('안내 화면에 배터리 단추', () => assert.strictEqual(v, '43%'));
  await p.evaluate(() => window.__batt(null, true)); const pillCh = await vis(p, '#batpill'); await p.evaluate(() => window.__batt(null, false)); const pillBack = await vis(p, '#batpill');
  t('꽂으면 숨고, 뽑으면 다시', () => assert.deepStrictEqual([pillCh, pillBack], [false, true]));
  await said(p); await later(p); let s = await said(p);
  t('넉넉하면(43%, 6분 길) 말하지 않는다', () => assert.deepStrictEqual(s, []));
  // 긴 길인 셈: 남은 시간을 두 시간 반으로
  const far = (p, sec) => p.evaluate(sec => { const n = window.__navi.S.nav; n.lastSt = { ...n.lastSt, remDur: sec, nextDist: 5000 }; window.__navi.batWatch(); }, sec);
  await far(p, 9000); s = await said(p); const bar = await txt(p, '#batbar'), low = await p.getAttribute('#batpill', 'data-st');
  t('두 시간 반 남은 길에 43% → 미리 말하고, 아래 막대에 단추 둘', () => { assert.deepStrictEqual(s, ['지금 배터리 43퍼센트로는 도착하기 전에 꺼질 수 있습니다. 차 안 충전기에 꽂아 주세요']); assert.match(bar, /^배터리 43% 도착하기 전에 꺼질 수 있습니다 충전할 곳 절전 화면$/); assert.strictEqual(low, 'low'); });
  await far(p, 9000); s = await said(p); await p.click('#batbar [aria-label="배터리 알림 닫기"]'); const barX = await vis(p, '#batbar');
  t('같은 말은 한 번만, 막대는 닫을 수 있다', () => { assert.deepStrictEqual(s, []); assert.strictEqual(barX, false); });
  await p.evaluate(() => { window.__navi.S.nav.lastSt = { ...window.__navi.S.nav.lastSt, nextDist: 120, speed: 14 }; window.__batt(9); }); s = await said(p);
  t('회전 120m 앞에서는 미룬다', () => assert.deepStrictEqual(s, []));
  await far(p, 600); s = await said(p);
  t('지나고 나면 10% 알림', () => assert.deepStrictEqual(s, ['배터리가 9퍼센트 남았습니다. 차 안 충전기에 꽂아 주세요']));
  await p.evaluate(() => { const n = window.__navi.S.nav; window.__batt(4); n.lastSt = { ...n.lastSt, nextDist: 5000 }; window.__navi.batWatch(); }); s = await said(p);
  t('5%: 앞으로 갈 길을 미리 말한다', () => { assert.strictEqual(s.length, 2); assert.match(s[0], /4퍼센트 남았습니다\. 곧 꺼질 수 있어/); assert.match(s[1], /^900미터 가서 우회전, 그다음 1\.9킬로미터 가서 우회전, 그다음 400미터 가서 도착$/); });
  await p.click('#batpill'); v = await txt(p, '#batLead'); await p.click('#bmAhead'); const ah = await p.$$eval('.aheadlist li', a => a.map(e => e.innerText.replace(/\s+/g, ' ')));
  t('배터리 창: 얼마나 더 쓸 수 있는지, 앞으로 갈 길 목록', () => { assert.match(v, /더 쓸 수 있습니다/); assert.deepStrictEqual(ah, ['1 890m 가서 우회전 율곡로', '2 1.9km 가서 우회전 대학로', '3 390m 가서 도착 시험극장']); });
  await btn(p, '닫기');
  // 잠깐 꽂았다 뺀 것(선이 헐거움)은 다시 말하지 않고, 1분 넘게 충전했으면 처음부터
  // (배터리를 바꾸는 것과 남은 시간을 정하는 것은 한 번에 — 두 걸음 사이가 벌어지면 1초마다 도는 추정이 남은 시간을 되돌려 놓는다)
  await p.evaluate(() => { window.__batt(null, true); window.__batt(null, false); }); await far(p, 9000); s = await said(p);
  await p.evaluate(() => { const n = window.__navi.S.nav; window.__batt(19, true); n.bat.chT -= 70e3; n.lastSt = { ...n.lastSt, remDur: 9000, nextDist: 5000 }; window.__batt(null, false); }); await far(p, 9000); const s2 = await said(p);
  t('헐거운 선에는 되풀이하지 않고, 충전한 뒤에는 다시 살핀다', () => { assert.deepStrictEqual(s, []); assert.match(s2[0], /19퍼센트 남았습니다\. 도착하기 전에 꺼질 수 있습니다/); });
  await p.evaluate(() => { window.__batt(16, true); window.__batt(13); }); s = await said(p); v = await vis(p, '#batpill');
  t('꽂혀 있는데도 3% 줄면 충전이 약하다고', () => { assert.match(s[0], /^충전기에 꽂혀 있는데도 배터리가 줄고 있습니다\. 절전 화면을/); assert(v); });
  await p.evaluate(() => { const n = window.__navi.S.nav, b = n.bat; b.chT -= 30 * 60e3; b.said = {}; n.lastSt = { ...n.lastSt, remDur: 3600, nextDist: 5000 }; window.__navi.batWatch(); }); await far(p, 3600); s = await said(p); v = await p.evaluate(() => Math.round(window.__navi.S.nav.bat.now.rate));
  t('약한 충전기: 꽂은 뒤 30분에 3% 줄었으면 한 시간에 6%로 셈하고, 더 센 충전기로 바꾸라고', () => { assert.strictEqual(v, 6); assert.deepStrictEqual(s, ['배터리가 13퍼센트 남았습니다. 도착하면 약 7퍼센트 남겠습니다']); });
  // 끝낼 때 잰 빠르기를 배운다
  await p.evaluate(() => { const b = window.__navi.S.nav.bat; b.run.map = { d: 30, h: 1 }; window.__navi.finishNav(false); });
  const drain = await p.evaluate(() => window.__navi.store.meta.drain);
  t('안내가 끝나면 이 폰의 줄어드는 빠르기를 기억하고, 단추·막대는 사라진다', () => assert.deepStrictEqual(drain, { map: 24 }));
  const gone = [await vis(p, '#batpill'), await vis(p, '#batbar'), await vis(p, '#dim')]; t('첫 화면에는 남는 것이 없다', () => assert.deepStrictEqual(gone, [false, false, false]));
  await done(x, '안내 중 알림');

  console.log('절전 화면');
  x = await open(browser, { lv: 14 }); ({ p } = x);
  await p.evaluate(() => { window.__dimPeek = 2600; });      // 누르고 읽기까지 1초쯤 걸린다(지도를 다시 그리느라) — 900 이면 읽기 전에 다시 어두워질 수 있다(v6.7)
  await start(p, 'car'); await said(p); await later(p); s = await said(p);
  const dimv = () => p.evaluate(() => ({ dim: document.querySelector('#app').dataset.dim || '', map: getComputedStyle(document.querySelector('#map')).visibility, turn: document.querySelector('#mpTitle').textContent, meta: document.querySelector('meta[name="theme-color"]').content, bg: getComputedStyle(document.querySelector('#mpanel')).backgroundColor, sleep: window.__navi.MV.asleep }));
  v = await dimv();
  t('15% 아래면 저절로: 지도는 숨고 다음 안내는 그대로, 검은 바탕', () => { assert.deepStrictEqual(v, { dim: '1', map: 'hidden', turn: '우회전', meta: '#000000', bg: 'rgb(0, 0, 0)', sleep: true }); assert.match(s[s.length - 1], /^배터리를 아끼려고 절전 화면으로 바꿨습니다/); });
  // 200m 를 달리는 동안: 지도를 한 번도 그리지 않고, 안내 글은 바뀐다
  const drive = (p, a, b, v = 14) => p.evaluate(async ([a, b, v]) => { const M = window.__navi.MV.map; let r = 0; const f = () => { r++; }; M.on('render', f); const c = window.__navi.S.nav.route.coords, k = Math.cos(37.57 * Math.PI / 180) * 111320;
    for (let d = a; d <= b; d += 20) { window.__fix(c[0][0], c[0][1] + d / 111320, v, 0); await new Promise(q => setTimeout(q, 60)); } await new Promise(q => setTimeout(q, 150)); M.off('render', f); return r; }, [a, b, v]);
  await p.waitForTimeout(700); const r1 = await drive(p, 20, 220), dist = await txt(p, '#mpDist');
  t('달리는 동안 지도를 그리지 않는다(그리기 0번), 남은 거리는 줄어든다', () => { assert.strictEqual(r1, 0); assert.strictEqual(dist, '670'); });
  await p.click('#dimTap', { position: { x: 195, y: 380 } }); await p.waitForTimeout(350); v = await dimv();
  const cam = await p.evaluate(() => { const M = window.__navi.MV, c = M.map.getCenter(), s = M.map.getSource('routes')._data; const g = (s.features || (s.geojson || {}).features)[0].geometry.coordinates[0]; return { cam: [c.lng, c.lat], veh: M.vehPos, head: g }; });
  t('누르면 지도가 돌아오고, 차와 남은 길이 지금 자리에', () => { assert.strictEqual(v.dim, ''); assert.strictEqual(v.map, 'visible'); assert(Math.abs(cam.veh[1] - (F.P.A[1] + 220 / 111320)) < 2e-5, JSON.stringify(cam)); assert(Math.abs(cam.cam[1] - cam.veh[1]) < 1e-5); assert(Math.abs(cam.head[1] - cam.veh[1]) < 3e-4, JSON.stringify(cam)); });
  await p.waitForFunction(() => document.querySelector('#app').dataset.dim === '1', null, { timeout: 8000 }); t('잠깐 뒤 다시 절전 화면으로', () => {});
  await p.click('#dimOff'); await p.waitForTimeout(120); v = await dimv(); const r2 = await drive(p, 240, 320);
  await p.evaluate(() => { window.__navi.batWatch(); window.__batt(13); }); const v2 = await dimv();
  t('‘절전 끄기’: 지도를 다시 그리고, 이번 안내에서는 저절로 켜지 않는다', () => { assert.strictEqual(v.dim, ''); assert(v.meta !== '#000000'); assert(r2 > 5, r2); assert.strictEqual(v2.dim, ''); });
  await p.click('#batpill'); await p.click('#bmDim'); v = await dimv(); await p.evaluate(() => window.__batt(null, true)); const v3 = await dimv(), pl = await vis(p, '#batpill');
  t('손으로 켠 것은 꽂아도 그대로(단추도 남아 끌 수 있다)', () => { assert.strictEqual(v.dim, '1'); assert.strictEqual(v3.dim, '1'); assert(pl); });
  await p.evaluate(() => window.__navi.finishNav(false)); await p.waitForTimeout(100); v = await dimv();
  t('안내를 끝내면 지도가 돌아온다', () => { assert.strictEqual(v.map, 'visible'); assert.strictEqual(v.sleep, false); });
  await done(x, '절전 화면');
  x = await open(browser, { lv: 12 }); ({ p } = x);
  await start(p, 'walk'); await later(p); v = await p.evaluate(() => window.__navi.DIM.auto); await p.evaluate(() => window.__batt(null, true)); const off = await p.evaluate(() => window.__navi.DIM.on);
  t('저절로 켜진 것은 충전기를 꽂으면 꺼진다', () => assert.deepStrictEqual([v, off], [true, false]));
  await done(x, '충전하면 지도로');

  console.log('들렀다 가기');
  x = await open(browser, { lv: 30, st: { batDim: 0 } }); ({ p, log } = x);
  await start(p, 'car'); log.length = 0; await said(p);
  await p.click('#batpill'); await p.click('#bmPower'); await idle(p);
  await p.click('#powerStores .power__it:nth-child(2)'); v = await txt(p, '#dialog p'); await btn(p, '들렀다 가기');
  await p.waitForFunction(() => window.__navi.S.nav.stops.length === 1 && window.__navi.S.nav.rr === 1, null, { timeout: 15000 });
  s = await p.evaluate(() => { const n = window.__navi.S.nav; return { stops: n.stops.map(q => q.name), dest: n.dest.name, way: n.route.steps.filter(q => q.kind === 'waypoint').length, follow: n.follow, ov: document.querySelector('#overlay').hidden }; });
  const locs = log.filter(l => /^valhalla \{/.test(l)).map(l => +l.match(/locs=(\d+)/)[1]);
  t('묻고, 다음 경유지로 넣어 다시 찾고(세 곳을 지나는 길), 목적지는 그대로', () => { assert.match(v, /^‘CU 가온점’에 들렀다 갈까요\? 여기서 \d+m입니다\.$/); assert.deepStrictEqual([s.stops, s.dest, s.ov, s.follow], [['CU 가온점'], '시험극장', true, null]); assert(locs.length && locs.every(k => k === 3), locs.join()); });
  s = await p.evaluate(() => { const n = window.__navi.S.nav; n.guide.o.event('waypoint'); window.__navi.batWatch(); n.resT = 0; window.__navi.batWatch(); return { v: n.visited, r: JSON.parse(localStorage.getItem('gilnavi.resume.v1')) }; });
  t('들른 곳을 지나면 이어서 안내에는 목적지만 남는다', () => assert.deepStrictEqual([s.v, s.r.dest.name, s.r.stops], [1, '시험극장', []]));
  await done(x, '들렀다 가기');
  x = await open(browser, { lv: 30 }); ({ p } = x);
  await plan(p, 'car'); await p.click('.go .btn:has-text("모의")'); await p.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.sim); await p.evaluate(() => { window.__batt(4); window.__navi.S.nav.startTs -= 60e3; window.__navi.batWatch(); });
  s = (await said(p)).filter(q => /배터리/.test(q)); v = await p.evaluate(() => [localStorage.getItem('gilnavi.resume.v1'), window.__navi.DIM.on]); const simPill = await vis(p, '#batpill');
  t('모의 주행: 알림·저절로 절전·이어서 안내 없음, 단추로 절전 화면은 볼 수 있다', () => { assert.deepStrictEqual(s, []); assert.deepStrictEqual(v, [null, false]); assert(simPill); });
  await done(x, '모의 주행');

  console.log('대중교통');
  // 지어낸 노선의 탈 곳을 시청역 곁으로 옮겨 ‘가는 길에 타고 내릴 역’을 본다
  x = await open(browser, { lv: 30, st: { bikeKey: KEY, odsayKey: TKEY, batDim: 0 } }); ({ p } = x);
  await start(p, 'transit');
  await p.evaluate(() => { const l = window.__navi.S.nav.it.legs.find(q => q.kind !== 'walk'); l.from = { ...l.from, lat: 37.5657, lon: 126.977 }; });
  await p.click('#batpill'); await p.click('#bmPower'); await idle(p); L = await items(p, '#powerWay');
  t('타고 내릴 역 가운데 충전할 수 있는 역을 맨 위에', () => assert.strictEqual(L[0][0], '시청역'));
  await p.click('#powerBox .seg button:has-text("도착지")'); await idle(p); L = await items(p, '#powerStores');
  t('도착지 근처로 바꾸면 그곳의 편의점', () => assert.deepStrictEqual(L.map(a => a[0]), ['세븐일레븐 라온점', '이마트24 마루점']));
  await p.click('#powerBox .seg button:has-text("내 근처")'); await idle(p);
  await p.click('#powerStores .power__it:nth-child(2)'); v = await txt(p, '#dialog p'); await btn(p, '걸어가는 길');
  await p.waitForFunction(() => { const q = window.__navi.S.trip; return q && q.mode === 'walk' && !q.loading && q.routes.length; }, null, { timeout: 20000 });
  s = await p.evaluate(() => ({ to: window.__navi.S.trip.dest.name, nav: !!window.__navi.S.nav, rec: JSON.parse(localStorage.getItem('gilnavi.resume.v1')) }));
  t('안내를 멈추고 걸어가는 길로, 원래 가던 곳은 남긴다', () => { assert.match(v, /원래 가던 곳은 첫 화면의 ‘이어서 안내’로/); assert.deepStrictEqual([s.to, s.nav, s.rec.dest.name, s.rec.kind], ['CU 가온점', false, '시험극장', 'transit']); });
  await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav); s = await p.evaluate(() => JSON.parse(localStorage.getItem('gilnavi.resume.v1')));
  t('걸어가는 동안에는 그 길과 원래 가던 곳을 함께 적는다', () => assert.deepStrictEqual([s.dest.name, s.after.dest.name], ['CU 가온점', '시험극장']));
  await p.evaluate(() => window.__navi.finishNav(true)); await p.waitForSelector('#resumeCard'); v = await txt(p, '#resumeCard');
  t('편의점에 닿아 안내가 끝나면 첫 화면에 ‘이어서 안내’', () => assert.match(v, /^시험극장 충전하기 전에 가던 곳 · 약 \d+분 남음 이어서 안내$/));
  await p.click('#btnResume'); await p.waitForFunction(() => window.__navi.S.trip && window.__navi.S.trip.mode === 'transit' && window.__navi.S.trip.tr && window.__navi.S.trip.tr.done); t('누르면 원래의 대중교통 길로', () => {});
  await done(x, '대중교통');
  // 키 없이, 타고 내릴 곳을 실제 역 이름으로 바꿔 본다: 종각에서 타고 동대문에서 갈아타 동대문역사문화공원에서 내리는 셈
  x = await open(browser, { lv: 30, st: { odsayKey: TKEY, batDim: 0 } }); ({ p, log } = x);
  await start(p, 'transit'); log.length = 0; log.storesDown = log.photonDown = log.powerDown = true;
  await p.evaluate(() => { const n = window.__navi.S.nav, r = n.it.legs.filter(q => q.kind !== 'walk'), a = r[0], b = r[1] || r[0], st = (name, lat, lon) => ({ name, lat, lon });
    a.kind = 'subway'; a.from = { ...a.from, ...st('종각', 37.5702, 126.9831) }; a.to = { ...a.to, ...st('동대문', 37.571, 127.009) }; if (b !== a) { b.kind = 'subway'; b.from = { ...b.from, ...st('동대문', 37.5712, 127.0093) }; b.to = { ...b.to, ...st('동대문역사문화공원(DDP)', 37.5651, 127.0078) }; } });
  await p.click('#batpill'); await p.click('#bmPower'); await idle(p); L = await items(p, '#powerWay'); const near = await items(p, '#powerFree'), nl = await p.evaluate(() => window.__navi.S.nav.it.legs.filter(q => q.kind !== 'walk').length);
  t('키도 인터넷도 없이 타고 내릴 역의 충전기: 갈아타는 역은 한 번, 아래 가까운 곳에는 되풀이하지 않는다', () => {
    const w = L.map(a => a[0]), u = near.map(a => a[0]); assert.deepStrictEqual(w, nl > 1 ? ['종각역', '동대문역', '동대문역사문화공원역'] : ['종각역', '동대문역']); assert(!u.some(n => w.includes(n)), u.join()); assert(u.includes('광화문역'), u.join()); assert(!log.some(l => /^power-/.test(l)));
  });
  await done(x, '키 없이 대중교통');

  console.log('이어서 안내(폰이 꺼졌다 켜짐)');
  x = await open(browser, { lv: 6, st: { batDim: 0 } }); ({ p } = x);
  await plan(p, 'walk'); await p.evaluate(d => { window.__navi.S.trip.stops = [{ name: '가온공원', addr: '', lat: d.lat, lon: d.lon }]; }, { lat: F.P.C[1], lon: F.P.C[0] });
  await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav); await p.waitForTimeout(100);
  const age = (p, ms) => p.evaluate(ms => { const r = JSON.parse(localStorage.getItem('gilnavi.resume.v1')); r.t -= ms; localStorage.setItem('gilnavi.resume.v1', JSON.stringify(r)); }, ms);
  await ready(p); v = await p.$('#resumeCard');
  t('방금(45초 안) 적힌 것은 아직 보이지 않는다(다른 창에서 안내 중일 수 있다)', () => assert.strictEqual(v, null));
  await age(p, 40 * 60e3); await ready(p); v = await txt(p, '#resumeCard');
  t('첫 화면 맨 위에 어디로·언제·배터리', () => assert.match(v, /^시험극장 오(전|후) \d+:\d\d 끊김 · 배터리 6% · 약 \d+분 남음 이어서 안내$/));
  await p.click('#btnResume'); await p.waitForFunction(() => { const q = window.__navi.S.trip; return q && !q.loading && q.routes.length; }, null, { timeout: 20000 });
  s = await p.evaluate(() => ({ m: window.__navi.S.trip.mode, d: window.__navi.S.trip.dest.name, st: window.__navi.S.trip.stops.map(q => q.name) }));
  t('같은 방법·경유지로 길을 다시 찾는다', () => assert.deepStrictEqual(s, { m: 'walk', d: '시험극장', st: ['가온공원'] }));
  await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav); await p.evaluate(() => window.__navi.finishNav(true)); v = await p.evaluate(() => localStorage.getItem('gilnavi.resume.v1'));
  t('끝까지 가면 지워진다', () => assert.strictEqual(v, null));
  await start(p, 'car'); await ready(p); await age(p, 120e3); await p.evaluate(() => window.__navi.renderSheet()); await p.click('#btnResumeX'); v = await p.evaluate(() => [localStorage.getItem('gilnavi.resume.v1'), !!document.querySelector('#resumeCard')]);
  t('× 를 누르면 지운다', () => assert.deepStrictEqual(v, [null, false]));
  await done(x, '이어서 안내');

  console.log('설정·아이폰·화면 크기');
  x = await open(browser, { st: { bikeKey: KEY } }); ({ p } = x);
  await p.evaluate(() => window.__navi.openSettings()); const live = await txt(p, '#powerGroup .row');
  t('설정에 지금 읽은 값(이 폰에서 되는지 볼 수 있게)', () => assert.match(live, /지금 읽은 값: 62%, 충전하지 않음/));
  await p.click('#powerGet'); await p.waitForFunction(() => /받아 둔/.test(document.querySelector('#powerMsg').textContent)); v = await txt(p, '#powerMsg');
  await p.click('#powerGroup .switch'); await p.click('#powerGroup .seg button:has-text("끄기")'); s = await p.evaluate(() => ({ w: window.__navi.store.settings.batWarn, d: window.__navi.store.settings.batDim, links: [...document.querySelectorAll('#powerGroup a')].map(a => a.href) }));
  t('자료 받기, 알림 끄기, 절전 저절로 끄기, 활용신청 화면 두 곳', () => { assert.match(v, /^받아 둔 자료: 역 3곳, 주민센터 등 3곳\(오늘\)\.$/); assert.deepStrictEqual([s.w, s.d], [false, 0]); assert.deepStrictEqual(s.links, ['https://www.data.go.kr/data/15151819/fileData.do', 'https://www.data.go.kr/data/15034533/standard.do']); });
  await p.click('.ov__head button'); await p.evaluate(() => window.__batt(8)); await start(p, 'car'); await said(p); await later(p); s = await said(p); v = await dimv();
  t('끄면 8%여도 말하지 않고 절전 화면도 켜지 않는다', () => { assert.deepStrictEqual(s, []); assert.strictEqual(v.dim, ''); });
  await done(x, '설정');
  x = await open(browser, { ua: IOS, api: false }); ({ p } = x);
  await p.click('#btnPower'); await idle(p); const io = await p.$$eval('.power__apps a', a => a.map(e => e.href)); await p.click('.ov__head button');
  await start(p, 'car'); v = await txt(p, '#batpill'); await p.click('#batpill'); s = await txt(p, '#batLead'); await p.click('#bmDim'); const idim = await dimv();
  t('아이폰: 앱 스토어로, 배터리는 모른다고 하고 절전 화면은 손으로', () => { assert.deepStrictEqual(io, ['https://apps.apple.com/kr/app/id1493471671', 'https://apps.apple.com/kr/app/id1531816431']); assert.strictEqual(v, '절전'); assert.match(s, /알려 주지 않습니다/); assert.strictEqual(idim.dim, '1'); });
  await done(x, '아이폰');
  // 겹치거나 넘치지 않는가
  const boxes = p => p.evaluate(() => { const r = q => { const e = document.querySelector(q); if (!e || e.hidden || getComputedStyle(e).display === 'none') return null; const b = e.getBoundingClientRect(); return b.width ? [b.left, b.top, b.right, b.bottom].map(Math.round) : null; };
    return { W: innerWidth, H: innerHeight, pill: r('#batpill'), next: r('#nexthint'), ban: r('#banner'), bar: r('#batbar'), gbar: r('#gbar'), mp: r('#mpanel'), btns: [...document.querySelectorAll('#batbar button, .gbar__btns button')].filter(b => b.offsetWidth).map(b => { const q = b.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round); }), off: r('#dimOff') }; });
  const hit = (a, b) => !!(a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]);
  for (const [w, h, g] of [[320, 640, 'xl'], [360, 740, 'l'], [430, 932, 'm'], [800, 360, 'l'], [740, 340, 'xl'], [360, 420, 'l'], [1280, 800, 'l']]) {
    x = await open(browser, { w, h, lv: 9, st: { guideText: g, batDim: 0 } }); ({ p } = x);
    await start(p, 'walk'); await p.evaluate(() => { const b = document.querySelector('#banner'); b.hidden = false; b.textContent = 'GPS 신호를 기다리는 중…'; }); await later(p); await p.waitForTimeout(60);
    await p.evaluate(() => { const b = document.querySelector('#banner'); b.hidden = false; b.textContent = 'GPS 신호를 기다리는 중…'; });
    const a = await boxes(p); await p.evaluate(() => window.__navi.setDim(true)); await p.waitForTimeout(60); const d = await boxes(p);
    t(`${w}×${h} ${g}: 배터리 단추가 다음 안내·알림 띠·안내판과 겹치지 않고, 막대와 단추가 화면 안에`, () => {
      assert(a.pill && a.bar && (a.next || h < 600 && w < 520), JSON.stringify(a)); assert(!hit(a.pill, a.next) && !hit(a.pill, a.ban) && !hit(a.pill, a.mp) && !hit(a.pill, a.gbar), JSON.stringify(a));
      for (const q of [a.pill, a.bar, ...a.btns, ...d.btns, d.off]) assert(q && q[0] >= 0 && q[2] <= a.W + 1 && q[3] <= a.H + 1, JSON.stringify([q, a.W, a.H]));
      for (let i = 0; i < a.btns.length; i++) for (let j = i + 1; j < a.btns.length; j++) assert(!hit(a.btns[i], a.btns[j]), JSON.stringify(a.btns));
      assert(!hit(d.off, d.gbar) && !hit(d.off, d.mp), JSON.stringify(d));
    });
    await p.evaluate(() => window.__navi.openPower()); await idle(p); const over = await p.evaluate(() => { const b = document.querySelector('.ov__body'); return b.scrollWidth - b.clientWidth; });
    t(`${w}×${h}: ‘충전할 곳’이 옆으로 넘치지 않는다`, () => assert(over <= 0, over));
    await done(x, `${w}×${h}`);
  }
  x = await open(browser, { w: 240, h: 280, lv: 9, st: { batDim: 0 } }); ({ p } = x);
  await start(p, 'car'); await later(p); v = [await vis(p, '#batpill'), await vis(p, '#batbar'), await vis(p, '#mpDist')];
  t('아주 작은 창에서는 다음 안내만', () => assert.deepStrictEqual(v, [false, false, true]));
  await done(x, '작은 창');

  await browser.close();
  console.log(fails ? `\n실패 ${fails}/${n}` : `\nALL OK ${n}`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('중단', e); process.exit(1); });
