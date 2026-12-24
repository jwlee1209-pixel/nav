// 휴대폰의 ‘뒤로’(v6.9) 시험(가짜 네트워크): node test/e2e-back.js
//  · 첫 화면에서 연 화면(설정·내 장소·충전할 곳·공공 식당·주유소)에서 뒤로 → 그 화면만 닫힌다
//  · ‘<’로 닫은 뒤에는 뒤로를 두 번 누르면 앱을 나간다(갇히지 않는다), 아무것도 열지 않았으면 한 번
//  · 검색 화면·장소 카드·안내 중에 연 화면에서는 한 단계씩
//  · 뒤로와 검색(v7.0): 늦게 온 검색 결과, 예전 검색 화면, 작은 창(저장·확인), 경로 화면에서 연 장소 카드
const { chromium } = require('playwright');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 10).join(' ')); } };

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  async function open() {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', hasTouch: true, isMobile: true, geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 6 }, permissions: ['geolocation'] });
    await mock.install(c, {}); await mock.site(c);
    await c.route(mock.SITE + 'fuel.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(F.FUEL_DB) }));
    await c.addInitScript(() => { try { if (!localStorage.getItem('gilnavi.v1')) localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false }, meta: { ko: 1 } })); } catch (e) { /* 앱을 나간 빈 화면 */ } });
    const p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(mock.SITE);
    await p.waitForFunction(() => window.__navi && window.__navi.S.me && !document.getElementById('boot'), null, { timeout: 20000 });
    return { c, p, errs };
  }
  const st = p => p.evaluate(() => (window.__navi ? { scr: window.__navi.S.screen, ov: document.querySelector('#overlay').hidden ? '' : document.querySelector('#overlay h1').textContent } : '나감')).catch(() => '나감');
  const back = async p => { await p.goBack().catch(() => {}); await p.waitForTimeout(250); return p.url() === 'about:blank' ? '나감' : st(p); };
  const HOME = { scr: 'home', ov: '' };

  console.log('첫 화면에서 연 화면');
  const list = [['설정', '#btnSettings', '설정'], ['내 장소 관리', 'button:has-text("내 장소 관리")', '내 장소'], ['충전할 곳', '#btnPower', '충전할 곳'], ['공공 식당', '#btnCant', '공공 식당'], ['주유소', '#chipFuel', '주유소·가스충전소']];
  for (const [name, sel, title] of list) {
    const { c, p, errs } = await open();
    await p.click(sel); const a = await st(p), b = await back(p);
    await p.click(sel); const a2 = await st(p), b2 = await back(p), out = await back(p);
    t(`${name}: 뒤로 → 첫 화면, 다시 열어도 같고, 첫 화면에서 뒤로 → 나감`, () => assert.deepStrictEqual([a, b, a2, b2, out], [{ scr: 'home', ov: title }, HOME, { scr: 'home', ov: title }, HOME, '나감']));
    t(`${name}: 화면 오류 없음`, () => assert.deepStrictEqual(errs, []));
    await c.close();
  }
  let x = await open(), { p } = x;
  const once = await back(p);
  t('아무것도 열지 않았으면 뒤로 한 번에 나간다(예전과 같음)', () => assert.strictEqual(once, '나감'));
  await x.c.close();
  x = await open(); ({ p } = x);
  for (let i = 0; i < 3; i++) { await p.click('#btnSettings'); await p.click('.ov__head .icon-btn'); }
  const s0 = await st(p), s1 = await back(p), s2 = await back(p);
  t('‘<’로 몇 번을 닫았어도 뒤로 두 번이면 나간다', () => assert.deepStrictEqual([s0, s1, s2], [HOME, HOME, '나감']));
  await x.c.close();
  x = await open(); ({ p } = x);
  await p.click('#btnPower'); await p.click('#btnPowerKey'); const k0 = await st(p), k1 = await back(p);
  t('충전할 곳에서 ‘키 넣기’로 간 설정도 뒤로 → 첫 화면', () => assert.deepStrictEqual([k0, k1], [{ scr: 'home', ov: '설정' }, HOME]));
  await x.c.close();

  console.log('다른 화면에서');
  x = await open(); ({ p } = x);
  await p.click('#btnCant'); await p.click('#cantList .cant__it'); await p.waitForTimeout(80); const c0 = await st(p), c1 = await back(p);
  t('공공 식당 → 장소 카드 → 뒤로 → 첫 화면', () => assert.deepStrictEqual([c0, c1], [{ scr: 'place', ov: '' }, HOME]));
  await p.click('#q'); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'q'); await p.keyboard.type('구내식당'); await p.waitForTimeout(100); await p.click('#cantHint'); const q0 = await st(p), q1 = await back(p), q2 = await back(p);
  t('검색 화면에서 연 목록: 뒤로 → 검색 화면 → 첫 화면', () => assert.deepStrictEqual([q0, q1, q2], [{ scr: 'search', ov: '공공 식당' }, { scr: 'search', ov: '' }, HOME]));
  await p.evaluate(d => window.__navi.startTrip(d, { mode: 'car' }), { name: '시험극장', addr: '', lat: F.P.G[1], lon: F.P.G[0] });
  await p.waitForFunction(() => { const y = window.__navi.S.trip; return y && !y.loading && y.routes.length; }, null, { timeout: 30000 });
  await p.click('.go .btn--primary'); await p.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.lastSt); await p.waitForTimeout(200);
  await p.click('#gFuel'); const g0 = await st(p), g1 = await back(p); await p.goBack().catch(() => {}); await p.waitForTimeout(250);
  const dlg = await p.$eval('#dialog', e => (e.hidden ? '' : e.innerText.replace(/\s+/g, ' ').trim())), g2 = await st(p);
  t('안내 중에 연 목록: 뒤로 → 안내 화면, 한 번 더 → 끝낼지 묻는다', () => { assert.deepStrictEqual([g0, g1, g2], [{ scr: 'guide', ov: '주유소·가스충전소' }, { scr: 'guide', ov: '' }, { scr: 'guide', ov: '' }]); assert.match(dlg, /길 안내를 끝낼까요/); });
  t('화면 오류 없음', () => assert.deepStrictEqual(x.errs, []));
  await x.c.close();

  console.log('뒤로와 검색(v7.0)');
  const REC = [{ id: 'r1', name: '가온책방', addr: '가상구 가온로 1', lat: 37.56, lon: 126.97, ts: 1, n: 1 }];
  const seed = () => p.evaluate(r => { const N = window.__navi; N.store.recents = r; N.store.favs = [{ id: 'f1', name: '나래약국', addr: '', lat: 37.57, lon: 126.985, ts: 2 }]; N.renderSheet(); }, REC);
  const view = () => p.evaluate(() => { const N = window.__navi, m = N.MV.map, c = m.getCenter(), d = m.getSource('hits')._data; return [+c.lng.toFixed(4), +c.lat.toFixed(4), +m.getZoom().toFixed(2), (d.geojson || d).features.length]; });
  const find = async (q, wait = true) => {
    await p.click('#q'); await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'q');
    await p.evaluate(() => { window.__navi.S.results = null; }); await p.fill('#q', q); await p.press('#q', 'Enter');
    if (wait) { await p.waitForFunction(() => window.__navi.S.results, null, { timeout: 15000 }); await p.waitForTimeout(200); }
  };
  const trip = async () => {
    await p.evaluate(d => window.__navi.startTrip(d, { mode: 'car' }), { name: '시험극장', addr: '', lat: F.P.G[1], lon: F.P.G[0] });
    await p.waitForFunction(() => { const y = window.__navi.S.trip; return y && !y.loading && y.routes.length; }, null, { timeout: 30000 }); await p.waitForTimeout(700);
  };
  const lines = () => p.evaluate(() => { const d = window.__navi.MV.map.getSource('routes')._data; return (d.geojson || d).features.length; });
  x = await open(); ({ p } = x); await seed();
  await x.c.route(/photon\.komoot\.io\/api/, async r => { await new Promise(z => setTimeout(z, 1500)); await r.fallback(); });
  await find('대학로', false); await p.waitForTimeout(300); const a1 = await back(p); await p.waitForTimeout(300); const v0 = await view(); await p.waitForTimeout(3500); const v1 = await view(), a2 = await st(p);
  t('검색을 기다리다 뒤로 → 첫 화면. 늦게 온 결과가 지도를 옮기거나 핀을 찍지 않는다', () => assert.deepStrictEqual([a1, a2, v1], [HOME, HOME, v0]));
  await find('대학로', false); await p.waitForTimeout(300); await p.evaluate(r => window.__navi.openPlace(r), REC[0]); await p.waitForTimeout(900);
  const w0 = await view(); await p.waitForFunction(() => window.__navi.S.results, null, { timeout: 15000 }); await p.waitForTimeout(900); const w1 = await view(), b0 = await st(p), b1 = await back(p), hits = (await view())[3];
  t('기다리는 동안 연 내 장소 카드: 지도는 그대로, 뒤로 → 검색 결과(지도의 핀도)', () => { assert.deepStrictEqual([b0, w1, b1], [{ scr: 'place', ov: '' }, w0, { scr: 'search', ov: '' }]); assert(hits > 0, String(hits)); });
  await x.c.close();
  x = await open(); ({ p } = x); await seed();
  await find('대학로'); const f0 = await back(p); await p.click('#sheetBody .list .item'); await p.waitForTimeout(200); const f1 = await st(p), f2 = await back(p);
  t('찾은 뒤 첫 화면에서 최근 목적지를 열고 뒤로 → 첫 화면(예전 검색 화면이 아니라)', () => assert.deepStrictEqual([f0, f1, f2], [HOME, { scr: 'place', ov: '' }, HOME]));
  const dlgText = () => p.$eval('#dialog', e => (e.hidden ? '' : e.innerText.replace(/\s+/g, ' ').trim()));
  await p.click('#btnSaveHere'); await p.waitForTimeout(200); const d0 = await dlgText(), d1 = await back(p), d2 = await dlgText(), nf = await p.evaluate(() => window.__navi.store.favs.length);
  t('첫 화면의 저장 창: 뒤로 → 창만 닫히고 저장하지 않는다', () => { assert.match(d0, /현재 위치 저장/); assert.deepStrictEqual([d1, d2, nf], [HOME, '', 1]); });
  await p.click('#btnSettings'); await p.click('button:has-text("초기화")'); await p.waitForTimeout(150); const e0 = await dlgText(), e1 = await back(p), e2 = await dlgText(), e3 = await back(p);
  t('설정 위에 뜬 확인 창: 뒤로 → 창(지우지 않음) → 설정 → 첫 화면', () => { assert.match(e0, /모두 지울까요/); assert.deepStrictEqual([e1, e2, e3], [{ scr: 'home', ov: '설정' }, '', HOME]); });
  const left = await p.evaluate(() => window.__navi.store.favs.length);
  t('뒤로로 닫은 확인 창은 ‘취소’', () => assert.strictEqual(left, 1));
  await trip(); await p.click('#btnSaveRoute'); await p.waitForTimeout(150); const g3 = await dlgText(), g4 = await back(p), g5 = await dlgText();
  t('경로 화면의 저장 창: 뒤로 → 창만 닫히고 경로 화면 그대로', () => { assert.match(g3, /즐겨찾는 경로로 저장/); assert.deepStrictEqual([g4, g5], [{ scr: 'preview', ov: '' }, '']); });
  await p.evaluate(() => window.__navi.MV.onPtClick({ pname: '나래약국', kind: 'fav', addr: '', lat: 37.57, lon: 126.985 })); await p.waitForTimeout(200);
  const h0 = await st(p), h1 = await back(p), h2 = await lines(), h3 = await back(p), h4 = await p.evaluate(() => !!window.__navi.S.trip), h5 = await lines();
  t('경로 화면에서 지도의 내 장소를 열고 뒤로 → 경로 화면(길 그대로), 한 번 더 → 첫 화면(길을 남기지 않음)', () => { assert.deepStrictEqual([h0, h1, h3, h4, h5], [{ scr: 'place', ov: '' }, { scr: 'preview', ov: '' }, HOME, false, 0]); assert(h2 > 0); });
  await trip(); await p.evaluate(() => window.__navi.openPlace({ name: '나래약국', addr: '', lat: 37.57, lon: 126.985 })); await p.waitForTimeout(200);
  await find('대학로'); await p.click('#sheetBody .list .item'); await p.waitForTimeout(200); const i0 = [await st(p), await back(p), await back(p)].map(z => z.scr);
  t('경로 화면 → 장소 카드 → 검색 → 결과 카드에서 뒤로 두 번 → 검색 → 경로 화면', () => assert.deepStrictEqual(i0, ['place', 'search', 'preview']));
  t('화면 오류 없음', () => assert.deepStrictEqual(x.errs, []));
  await x.c.close();

  await browser.close();
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
