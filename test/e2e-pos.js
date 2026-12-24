// 예전 위치·위치 권한(v7.0) 시험(가짜 네트워크·가짜 위치): node test/e2e-pos.js
//  · 앱을 오래 뒤에 두었다가 열어 바로 길을 찾으면: 새 위치를 청해 거기서 찾는다. 늦으면 아는 자리로 찾아 두고 새 위치에서 다시
//  · 위치 권한을 한 번 거절했어도 ‘내 위치’를 누르면 다시 청한다
const { chromium } = require('playwright');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 10).join(' ')); } };
const OLD = [126.978, 37.5665], NEW = [126.985, 37.572];           // 가상 도로 위 두 자리(약 900 m)

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // deny: 처음에는 위치를 거절. __pos.now = 지금 자리, __pos.once = 한 번 묻기에 답하는 방법('ok'·'none'), __push(자리) = 지켜보기로 알려 줌
  async function open({ deny = false } = {}) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', hasTouch: true, isMobile: true });
    await mock.install(c, {}); await mock.site(c);
    const from = [];
    await c.route(/valhalla1\.openstreetmap\.de\/route/, r => { const q = JSON.parse(new URL(r.request().url()).searchParams.get('json')); from.push([q.locations[0].lon, q.locations[0].lat]); r.fallback(); });
    await c.addInitScript(([deny, me]) => {
      try { if (!localStorage.getItem('gilnavi.v1')) localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false, traffic: false, trafficEta: false, easyPrefer: false }, meta: { ko: 1 } })); } catch (e) { /* 빈 화면 */ }
      const P = window.__pos = { now: me, once: 'ok', deny, watch: 0, asked: 0, cleared: 0 };
      let cb = null;
      const at = m => ({ coords: { longitude: m[0], latitude: m[1], accuracy: 6, speed: 0, heading: null }, timestamp: Date.now() });
      window.__push = m => { P.now = m; if (cb) cb(at(m)); };
      const g = {
        watchPosition: (f, bad) => { P.watch++; setTimeout(() => { if (P.deny) bad({ code: P.deny === 'off' ? 2 : 1, message: '' }); else { cb = f; f(at(P.now)); } }, 60); return P.watch; },
        clearWatch: () => { P.cleared++; },
        getCurrentPosition: (f, bad) => { P.asked++; if (P.once === 'ok' && !P.deny) setTimeout(() => f(at(P.now)), 400); else setTimeout(() => bad && bad({ code: 3 }), 400); },
      };
      Object.defineProperty(navigator, 'geolocation', { get: () => g });
    }, [deny, OLD]);
    const p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(mock.SITE);
    await p.waitForFunction(() => window.__navi && !document.getElementById('boot') && window.__navi.S.gps !== 'wait', null, { timeout: 20000 });
    return { c, p, errs, from };
  }
  const sleepAway = p => p.evaluate(() => { window.__navi.S.me.t -= 3 * 3600e3; });     // 세 시간 뒤에 다시 연 것처럼
  const start = p => p.evaluate(d => window.__navi.startTrip(d, { mode: 'car' }), { name: '시험극장', addr: '', lat: F.P.G[1], lon: F.P.G[0] });
  const ready = p => p.waitForFunction(() => { const y = window.__navi.S.trip; return y && !y.loading && y.routes.length; }, null, { timeout: 30000 });
  const toast = p => p.$eval('#toast', e => (e.classList.contains('show') ? e.innerText.trim() : ''));

  console.log('예전 위치');
  let x = await open(), { p } = x;
  await sleepAway(p); await p.evaluate(m => { window.__pos.now = m; }, NEW);
  await start(p); await p.waitForTimeout(150);
  const wait = await p.evaluate(() => [window.__navi.S.trip.loading, document.querySelector('#sheetBody .loading') !== null]);
  await ready(p); await p.waitForTimeout(300);
  t('새 위치를 청해 그 자리에서 찾는다(기다리는 동안 ‘찾는 중’)', () => { assert.deepStrictEqual(wait, [true, true]); assert.deepStrictEqual(x.from, [NEW]); });
  await x.c.close();

  x = await open(); ({ p } = x);
  await sleepAway(p); await p.evaluate(() => { window.__pos.once = 'none'; });
  const t0 = Date.now(); await start(p); await ready(p); const took = Date.now() - t0;
  t('3초 안에 새 위치가 안 오면 아는 자리로 찾아 둔다', () => { assert.deepStrictEqual(x.from, [OLD]); assert(took > 2800 && took < 9000, String(took)); });
  await p.evaluate(m => window.__push(m), NEW); await p.waitForTimeout(150); const say = await toast(p); await ready(p);
  t('그 뒤 새 위치가 오면(100 m 넘게 다르면) 거기서 다시 찾고 알린다', () => { assert.deepStrictEqual(x.from, [OLD, NEW]); assert.match(say, /새로 잡힌 현재 위치/); });
  await p.evaluate(m => window.__push(m), [126.99, 37.5745]); await p.waitForTimeout(500);
  t('그다음부터는 움직여도 저절로 다시 찾지 않는다(예전과 같음)', () => assert.strictEqual(x.from.length, 2));
  t('화면 오류 없음', () => assert.deepStrictEqual(x.errs, []));
  await x.c.close();

  x = await open(); ({ p } = x);
  await sleepAway(p); await p.evaluate(() => { window.__pos.once = 'none'; });
  await start(p); await ready(p); await p.evaluate(m => window.__push(m), [OLD[0] + 0.0004, OLD[1]]); await p.waitForTimeout(600);
  t('새 위치가 거의 같은 자리면 다시 찾지 않는다', () => assert.deepStrictEqual(x.from, [OLD]));
  await x.c.close();

  x = await open(); ({ p } = x);
  await start(p); await ready(p);
  t('위치가 새것이면 기다리지도 더 묻지도 않는다', async () => assert.deepStrictEqual(x.from, [OLD]));
  const asked = await p.evaluate(() => window.__pos.asked);
  t('한 번 더 청하지 않음', () => assert.strictEqual(asked, 0));
  await sleepAway(p); await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(700); const again = await p.evaluate(() => [window.__pos.asked, Date.now() - window.__navi.S.me.t < 5000]);
  t('오래 뒤에 두었다가 다시 보이면 새 위치를 청한다', () => assert.deepStrictEqual(again, [1, true]));
  await x.c.close();

  console.log('위치 권한');
  x = await open({ deny: true }); ({ p } = x);
  const s0 = await p.evaluate(() => [window.__navi.S.gps, window.__pos.watch]);
  await p.click('#btnLocate'); const m1 = await toast(p); await p.waitForTimeout(300); const m2 = await toast(p), s1 = await p.evaluate(() => [window.__navi.S.gps, window.__pos.watch, window.__pos.cleared]);
  t('거절한 뒤 ‘내 위치’를 누르면 다시 청하고, 또 안 되면 까닭을 알린다', () => { assert.deepStrictEqual([s0, s1], [['denied', 1], ['denied', 2, 1]]); assert.match(m1, /찾는 중/); assert.match(m2, /위치 권한이 꺼져 있습니다/); });
  await p.evaluate(() => { window.__pos.deny = false; }); await p.click('#btnLocate'); await p.waitForFunction(() => window.__navi.S.me, null, { timeout: 5000 }); await p.waitForTimeout(200);
  const s2 = await p.evaluate(() => [window.__navi.S.gps, window.__pos.watch, !document.querySelector('.alert')]);
  t('그사이 허용했으면 위치가 잡히고 알림 칸이 사라진다', () => assert.deepStrictEqual(s2, ['ok', 3, true]));
  await p.click('#btnLocate'); const s3 = await p.evaluate(() => window.__pos.watch);
  t('위치가 있으면 다시 청하지 않는다', () => assert.strictEqual(s3, 3));
  t('화면 오류 없음', () => assert.deepStrictEqual(x.errs, []));
  await x.c.close();
  x = await open({ deny: 'off' }); ({ p } = x);
  const o0 = await p.evaluate(() => window.__navi.S.gps); await p.evaluate(() => { window.__pos.deny = false; }); await p.click('#btnLocate'); await p.waitForFunction(() => window.__navi.S.gps === 'ok', null, { timeout: 5000 });
  t('폰의 위치가 꺼져 있다가 켠 때도', () => assert.strictEqual(o0, 'unavail'));
  await x.c.close();

  await browser.close();
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
