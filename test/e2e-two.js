// 앱을 두 창에 열어 두었을 때와 ‘모두 초기화’(v7.0) 시험(가짜 네트워크): node test/e2e-two.js
//  · 먼저 연 창이 지도만 움직여도 다른 창에서 저장한 즐겨찾기·설정이 지워지지 않고, 그 창의 화면에도 나온다
//  · 초기화하면 찾아본 말·받아 둔 역 자료·이어서 안내까지 남지 않는다
const { chromium } = require('playwright');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 10).join(' ')); } };

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', hasTouch: true, isMobile: true, geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 6 }, permissions: ['geolocation'] });
  await mock.install(c, {}); await mock.site(c);
  await c.addInitScript(() => { try { if (!localStorage.getItem('gilnavi.v1')) localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false, traffic: false }, meta: { ko: 1 }, favs: [{ id: 'f0', name: '가온책방', addr: '', lat: 37.57, lon: 126.985, ts: 1 }] })); } catch (e) { /* 빈 화면 */ } });
  const errs = [];
  const open = async () => {
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(mock.SITE); await p.waitForFunction(() => window.__navi && window.__navi.S.me && !document.getElementById('boot'), null, { timeout: 20000 });
    return p;
  };
  const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem('gilnavi.v1')));
  const star = async (p, d) => { await p.evaluate(d => window.__navi.openPlace(d), d); await p.click('.place__acts button[aria-label="즐겨찾기에 넣기"]'); await p.waitForTimeout(400); };
  const pan = async p => { await p.evaluate(() => window.__navi.MV.map.panBy([60, 40], { duration: 0 })); await p.waitForTimeout(500); };

  console.log('두 창');
  const A = await open(), B = await open();
  await star(B, { name: '나래약국', addr: '', lat: 37.571, lon: 126.981 });
  await A.waitForTimeout(300);
  const chips = await A.$$eval('#chips .chip--fav', L => L.map(x => x.textContent.trim()));
  t('다른 창에서 넣은 즐겨찾기가 먼저 연 창의 첫 화면에도 나온다', () => assert.deepStrictEqual(chips, ['나래약국', '가온책방']));
  await pan(A);
  const s1 = await saved(A);
  t('먼저 연 창에서 지도를 움직인 뒤에도 남아 있다(v6.9 까지는 지워짐)', () => assert.deepStrictEqual(s1.favs.map(x => x.name), ['나래약국', '가온책방']));
  await B.evaluate(() => window.__navi.openSettings()); await B.click('#overlay button[aria-label="3D 시점"]'); await B.waitForTimeout(400);
  const sets = [];
  for (const p of [B, A]) sets.push(await p.evaluate(() => window.__navi.store.settings.tilt));
  await pan(A);
  t('설정도 다른 창을 따라가고, 지도를 움직여도 되돌아가지 않는다', () => assert.deepStrictEqual([sets, s1.settings.tilt], [[false, false], true]));
  const s1b = await saved(A);
  t('저장된 설정도 그대로', () => assert.strictEqual(s1b.settings.tilt, false));
  await B.click('#overlay .ov__head .icon-btn');
  await A.evaluate(() => window.__navi.openPlaces()); await A.waitForTimeout(100);
  await star(B, { name: '마루공원', addr: '', lat: 37.572, lon: 126.982 });
  await A.locator('#overlay .row', { has: A.locator('input[value="나래약국"]') }).locator('button[aria-label="삭제"]').click(); await A.waitForTimeout(400);
  const s2 = await saved(A);
  t('‘내 장소’를 연 채로 다른 창에서 하나 더 넣어도, 누른 그 줄이 지워진다', () => assert.deepStrictEqual(s2.favs.map(x => x.name), ['마루공원', '가온책방']));
  await B.close();

  console.log('모두 초기화');
  await A.evaluate(() => { document.querySelector('#overlay .ov__head .icon-btn').click(); });
  await A.click('#q'); await A.waitForFunction(() => document.activeElement && document.activeElement.id === 'q'); await A.fill('#q', '대학로'); await A.press('#q', 'Enter');
  await A.waitForFunction(() => window.__navi.S.results, null, { timeout: 15000 }); await A.waitForTimeout(400);
  const had = (await saved(A)).scache.length;
  await A.evaluate(() => { for (const k of ['gilnavi.hubs', 'gilnavi.ictt', 'gilnavi.subtt', 'gilnavi.resume.v1']) localStorage.setItem(k, '{"v":1}'); });
  await A.evaluate(() => window.__navi.openSettings()); await A.click('button:has-text("초기화")'); await A.click('#dialog .btn--danger'); await A.waitForTimeout(500);
  const s3 = await saved(A), keys = await A.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('gilnavi')).sort()), q = await A.inputValue('#q');
  t('찾아본 말·즐겨찾기·받아 둔 역 자료·이어서 안내가 남지 않는다', () => { assert(had > 0, '시험 준비'); assert.deepStrictEqual([s3.scache, s3.favs, s3.recents, s3.home, keys, q], [[], [], [], null, ['gilnavi.v1'], '']); });
  t('화면 오류 없음', () => assert.deepStrictEqual(errs, []));
  await browser.close();
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
