// 저장할 자리가 꽉 찼을 때(v7.3) 시험(진짜 저장 공간 5MB, 가짜 네트워크): node test/e2e-full.js
//  ① 다시 받을 수 있는 것(받아 둔 시간표·찾아본 말)을 비워 자리가 나면 말없이 저장한다
//  ② 그래도 안 되면 알리고, 저장될 때까지 첫 화면에 남긴다. 자리가 나면 저절로 저장한다
//  ③ 두 창: 다른 창이 막 끝낸 주행의 지나간 길을 아직 못 읽었으면 조금 뒤 다시 읽는다
//  ④ 집·회사로 등록했다는 말(‘회사로’, 받침에 맞는 ‘을/를’)
const { chromium } = require('playwright');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
let fails = 0, n = 0;
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 8).join(' ')); } };

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  const fresh = async () => {
    const c = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block' });
    await mock.install(c, {}); await mock.site(c);
    await c.addInitScript(me => {
      const pos = { coords: { longitude: me[0], latitude: me[1], accuracy: 6, speed: 0, heading: null }, timestamp: Date.now() };
      Object.defineProperty(navigator, 'geolocation', { get: () => ({ watchPosition: f => { setTimeout(() => f(pos), 0); return 1; }, clearWatch() {}, getCurrentPosition: f => f(pos) }) });
      if (!localStorage.getItem('gilnavi.v1')) localStorage.setItem('gilnavi.v1', JSON.stringify({ meta: { ko: 1, bkNo: 1 }, settings: { theme: 'day', fullscreen: false } }));
      window.__toasts = [];
      addEventListener('DOMContentLoaded', () => new MutationObserver(() => { const m = document.querySelector('#toast .toast__msg'); if (m && window.__toasts[window.__toasts.length - 1] !== m.textContent) window.__toasts.push(m.textContent); }).observe(document.body, { subtree: true, childList: true }));
    }, F.P.A);
    const open = async () => { const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(mock.SITE); await p.waitForFunction(() => window.__navi && !document.getElementById('boot') && window.__navi.ARCH.ready, null, { timeout: 60000 }); await p.waitForTimeout(400); return p; };
    return { c, open };
  };
  // 남은 자리를 다른 앱의 것으로 채운다
  const fill = p => p.evaluate(() => { let k = 0; for (const s of [200000, 5000, 100, 1]) try { for (;; k++) localStorage.setItem('other.' + k, 'x'.repeat(s)); } catch (e) { /* 꽉 참 */ } return Object.keys(localStorage).reduce((a, k2) => a + k2.length + localStorage.getItem(k2).length, 0); });
  let at = 0;
  const star = async (p, name) => { at++; await p.evaluate(([nm, k]) => window.__navi.openPlace({ name: nm, addr: '', lat: 37.571 + k / 500, lon: 126.981 }), [name, at]); await p.click('.place__acts button[aria-label="즐겨찾기에 넣기"]'); await p.waitForTimeout(700); };
  const favs = p => p.evaluate(() => (JSON.parse(localStorage.getItem('gilnavi.v1')).favs || []).map(f => f.name));
  const BAD = '저장할 자리가 없어 방금 바꾼 것을 저장하지 못했습니다';

  console.log('① 받아 둔 것을 비우고 저장');
  let { c, open } = await fresh(), p = await open();
  await p.evaluate(() => { const s = window.__navi.store; s.scache = [['가온', Date.now(), [{ name: '가온', lat: 37, lon: 127, addr: '가'.repeat(3000) }]]]; localStorage.setItem('gilnavi.subtt', JSON.stringify({ x: 'y'.repeat(300000) })); });
  const used = await fill(p); await star(p, '가온책방');
  const a = await p.evaluate(() => ({ toasts: window.__toasts, sub: localStorage.getItem('gilnavi.subtt'), other: !!localStorage.getItem('other.0'), sc: window.__navi.store.scache.length }));
  await p.close(); p = await open(); const a2 = await p.evaluate(() => window.__navi.store.favs.map(f => f.name));
  t(`꽉 차 있어도(${(used / 1048576).toFixed(1)}M자) 받아 둔 시간표·찾아본 말을 비우고 저장, 다시 열어도 있다`, () => { assert.deepStrictEqual(a2, ['가온책방']); assert.deepStrictEqual([a.sub, a.sc, a.other], [null, 0, true]); assert(!a.toasts.includes(BAD), a.toasts.join()); });

  console.log('② 비울 것도 없을 때');
  await fill(p); await star(p, '나래약국');
  const b = await p.evaluate(() => ({ toasts: window.__toasts, act: (document.querySelector('#toast .toast__act') || {}).textContent }));
  t('저장하지 못했다고 알린다', () => { assert(b.toasts.includes(BAD), b.toasts.join()); assert.strictEqual(b.act, '방법 보기'); });
  await p.click('#toast .toast__act'); await p.waitForTimeout(200);
  const dlg = await p.evaluate(() => document.querySelector('#dialog').innerText);
  t('‘방법 보기’: 까닭과 할 일, 설정 열기', () => { assert.match(dlg, /5MB쯤/); assert.match(dlg, /백업 파일/); assert.match(dlg, /설정 열기/); });
  await p.click('#dialog .btn--primary'); await p.waitForTimeout(300);
  const ov = await p.evaluate(() => { const o = document.querySelector('#overlay'); return !o.hidden && /백업/.test(o.textContent); });
  t('‘설정 열기’를 누르면 백업이 있는 설정이 열린다', () => assert(ov));
  await p.click('#overlay .ov__head .icon-btn'); await p.waitForTimeout(300);
  for (let k = 0; k < 4 && await p.evaluate(() => window.__navi.S.screen !== 'home'); k++) { await p.goBack(); await p.waitForTimeout(300); }
  const card = await p.evaluate(() => { const e = document.querySelector('#saveBad'); return e && e.innerText.replace(/\s+/g, ' '); });
  t('첫 화면에 ‘저장하지 못하고 있습니다’가 남아 있다', () => assert.match(card || '', /^저장하지 못하고 있습니다 앱을 닫으면/));
  const before = await favs(p);
  await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('other.')) localStorage.removeItem(k); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(300);
  const after = await favs(p), gone = await p.evaluate(() => [!document.querySelector('#saveBad'), window.__toasts[window.__toasts.length - 1]]);
  await p.close(); p = await open(); const b2 = await p.evaluate(() => window.__navi.store.favs.map(f => f.name));
  t('다른 앱에서 자리를 비우고 돌아오면 저절로 저장하고 알림이 사라진다', () => { assert.deepStrictEqual([before, after, b2], [['가온책방'], ['나래약국', '가온책방'], ['나래약국', '가온책방']]); assert.deepStrictEqual(gone, [true, '밀린 것까지 저장했습니다']); });

  console.log('③ 다른 창이 막 끝낸 주행');
  const q = await open();
  // 이 창이 처음 두 번은 아직 적히지 않은 것으로 읽는다
  await p.evaluate(() => { const A = window.__navi.ARCH, tx0 = A.db.transaction.bind(A.db); let k = 0; A.db.transaction = (...x) => { const tx = tx0(...x); if (x[1] === 'readonly' && k++ < 2) { const os = tx.objectStore('trips'); tx.objectStore = () => ({ get: () => os.get('아직 없는 번호') }); } return tx; }; });
  const pts = Array.from({ length: 30 }, (_, i) => [127 + i / 2000, 37 + i / 2500]);
  await q.evaluate(pts => window.__navi.addTrip({ id: 'T1', ts: Date.now() - 1e6, end: Date.now(), pred: 600, act: 700, dist: 5000, len: 5000, rr: 0, arrived: true, mode: 'car', dest: { name: '가온', lat: pts[29][1], lon: pts[29][0] } }, pts), pts);
  await p.waitForFunction(() => window.__navi.tripsAll().some(x => x.id === 'T1'), null, { timeout: 5000 });
  const got = await p.waitForFunction(() => { const x = window.__navi.tripsAll().find(z => z.id === 'T1'), k = x && window.__navi.tripTrack(x); return k && k.length; }, null, { timeout: 4000 }).then(h => h.jsonValue(), () => 0);
  t('조금 뒤 다시 읽어 지나간 길이 나온다', () => assert(got > 2, got));
  await q.close();

  console.log('④ 집·회사로 등록');
  const reg = async (name, btn) => { at++; await p.evaluate(([nm, k]) => window.__navi.openPlace({ name: nm, addr: '', lat: 37.571 + k / 500, lon: 126.981 }), [name, at]); await p.click(`#sheetBody button:has-text("${btn}")`); await p.waitForTimeout(300); return p.evaluate(() => window.__toasts[window.__toasts.length - 1]); };
  const say = [await reg('나래빌딩', '회사로 등록'), await reg('다솜아파트', '집으로 등록')];
  t('‘회사로’·‘집으로’, 받침에 맞게', () => assert.deepStrictEqual(say, ['나래빌딩을 회사로 등록했습니다', '다솜아파트를 집으로 등록했습니다']));
  t('화면 오류 없음', () => assert.deepStrictEqual(errs, []));
  await c.close(); await browser.close();
  console.log(fails ? `\n실패 ${fails}` : `\ne2e-full: ${n}개 통과`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
