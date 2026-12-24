// 낮은 화면(가로로 눕힌 휴대폰)과 가려짐·잘림(v7.3) 시험(가짜 네트워크): node test/e2e-land.js
//  ① 가로 화면의 경로 화면: 위 칸이 접힌 채 열려 걸리는 시간·거리와 ‘안내 시작’이 바로 보인다. 펼친 것은 그 경로 화면 동안만
//  ② 세우면 세로 화면에서 정해 둔 대로, 다시 눕히면 접힌 채로
//  ③ 도착지 핀·대여소가 지도 오른쪽 아래 단추(교통·내 위치)에 가리지 않는다
//  ④ 안내 화면의 다음 휴게소 이름이 좁은 화면에서도 잘리지 않는다
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const DEST = { name: '대학로 시험극장 별관', addr: '서울 가상구 대학로 101', lat: F.P.G[1], lon: F.P.G[0] };
let fails = 0, n = 0;
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', String(e.message).split('\n').slice(0, 8).join(' ')); } };

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  const open = async ([width, height], settings = {}) => {
    const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block' });
    await mock.install(c, { bike: true }); await mock.site(c);
    await c.addInitScript(([s, me]) => {
      if (!localStorage.getItem('gilnavi.v1')) localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false, ...s }, meta: { ko: 1 } }));
      const pos = { coords: { longitude: me[0], latitude: me[1], accuracy: 6, speed: 0, heading: null }, timestamp: Date.now() };
      Object.defineProperty(navigator, 'geolocation', { get: () => ({ watchPosition: f => { setTimeout(() => f(pos), 0); return 1; }, clearWatch() {}, getCurrentPosition: f => f(pos) }) });
      window.speechSynthesis && (speechSynthesis.speak = () => {});
    }, [settings, F.P.A]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(mock.SITE); await p.waitForFunction(() => window.__navi && !document.getElementById('boot') && window.__navi.S.gps === 'ok', null, { timeout: 30000 });
    await p.waitForTimeout(400);
    return { c, p };
  };
  const still = async p => { await p.waitForTimeout(500); await p.waitForFunction(() => !window.__navi.MV.map.isMoving(), null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(150); };
  const plan = async (p, mode) => {
    await p.evaluate(([d, m]) => window.__navi.startTrip(d, { mode: m }), [DEST, mode]);
    await p.waitForFunction(() => { const x = window.__navi.S.trip; return x && !x.loading && (x.routes.length || (x.bk && x.bk.legs)); }, null, { timeout: 40000 });
    await still(p);
  };
  // 첫 카드의 시간·거리가 목록 칸 안(아래 단추 줄 위)에 다 보이는가
  const see = p => p.evaluate(() => {
    const card = document.querySelector('.rcard'), go = document.querySelector('.go').getBoundingClientRect(), body = document.querySelector('#sheetBody').getBoundingClientRect(), st = document.querySelector('#btnStart').getBoundingClientRect();
    // 글자마다의 자리로(시간 ‘6분’, 거리 ‘3.2km’)
    const r = [/^\d+분/, /^[\d.]+km/].map(re => {
      const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      for (let x = w.nextNode(); x; x = w.nextNode()) if (re.test(x.data.trim())) { const g = document.createRange(); g.selectNodeContents(x); const q = g.getBoundingClientRect(); return [x.data.trim(), q.top >= body.top - 1 && q.bottom <= Math.min(go.top, innerHeight) + 1]; }
      return [String(re), false];
    });
    return { mini: document.querySelector('#plan').classList.contains('plan--mini'), shown: r, start: st.top > 0 && st.bottom <= innerHeight, fold: window.__navi.store.settings.planFold, saved: (JSON.parse(localStorage.getItem('gilnavi.v1')).settings || {}).planFold };
  });

  console.log('① 가로로 눕힌 휴대폰의 경로 화면');
  for (const size of [[844, 390], [915, 412], [915, 340]]) {
    const { c, p } = await open(size); await plan(p, 'car');
    const s = await see(p); await p.screenshot({ path: path.join(OUT, `land-${size.join('x')}.png`) });
    t(`${size.join('×')}: 접힌 채 열리고 시간·거리와 ‘안내 시작’이 보인다`, () => { assert(s.mini, '펼쳐져 있음'); assert(s.shown.length >= 2 && s.shown.every(x => x[1]), JSON.stringify(s.shown)); assert(s.start, '안내 시작이 화면 밖'); });
    if (size[0] === 844) {
      await p.click('#planGrip'); await still(p); const a = await see(p);
      t('손잡이를 누르면 펼쳐지고, 접어 두기 설정은 바뀌지 않는다', () => { assert(!a.mini); assert(!a.fold && !a.saved, JSON.stringify(a)); });
      const opt = await p.isVisible('#plan .prefs');
      t('펼치면 경로 옵션이 그대로 있다', () => assert(opt));
      await p.click('#planGrip'); await still(p); const z = await see(p);
      t('다시 누르면 접힌다', () => assert(z.mini));

      console.log('② 세우고 눕히기');
      await p.setViewportSize({ width: 390, height: 844 }); await still(p); const up = await see(p);
      await p.setViewportSize({ width: 844, height: 390 }); await still(p); const lay = await see(p);
      t('세우면 펼친 칸, 다시 눕히면 접힌 칸', () => assert.deepStrictEqual([up.mini, lay.mini], [false, true]));
      await p.setViewportSize({ width: 390, height: 844 }); await still(p); await p.click('#planGrip'); await still(p);
      const f1 = await see(p); await p.setViewportSize({ width: 844, height: 390 }); await still(p); await p.click('#planGrip'); await still(p); const f2 = await see(p);
      await p.setViewportSize({ width: 390, height: 844 }); await still(p); const f3 = await see(p);
      t('세로에서 접어 둔 것은 기억하고, 가로에서 펼쳐도 세로의 설정은 그대로', () => assert.deepStrictEqual([f1.mini, f1.fold, f2.mini, f2.fold, f3.mini], [true, true, false, true, true]));
    }
    await c.close();
  }
  {
    const { c, p } = await open([1280, 520]); await plan(p, 'car'); const s = await see(p);
    t('PC 창이 낮아도 같다(1280×520)', () => { assert(s.mini); assert(s.start && s.shown.every(x => x[1]), JSON.stringify(s)); });
    await p.setViewportSize({ width: 1280, height: 800 }); await still(p); const s2 = await see(p);
    t('높은 창에서는 펼친 채로', () => assert(!s2.mini)); await c.close();
  }

  console.log('③ 단추에 가리지 않는 핀');
  const hidden = p => p.evaluate(d => {
    const N = window.__navi, m = N.MV.map, tr = N.S.trip, at = q => { const r = m.project(q); return [r.x, r.y]; };
    const L = [['도착지', at([d.lon, d.lat]), 0]];
    if (tr.bk && tr.bk.legs) { const c = tr.bk.legs.find(l => l.kind === 'ride').route.coords; L.push(['빌릴 곳', at(c[0]), 12], ['반납할 곳', at(c[c.length - 1]), 12]); }
    const plan = document.querySelector('#plan').getBoundingClientRect(), sheet = document.querySelector('#sheet').getBoundingClientRect(), side = innerWidth >= 760 || innerHeight < 560 && innerWidth > innerHeight;
    const F = [...document.querySelectorAll('#fabs button')].filter(b => b.offsetWidth).map(b => b.getBoundingClientRect());
    return L.filter(([, [x, y], r]) => F.some(q => x > q.left - r && x < q.right + r && y > q.top - r && y < q.bottom + r) || x < 0 || x > innerWidth || y < (side ? 0 : plan.bottom) || y > (side ? innerHeight : sheet.top)).map(x => x[0] + ' ' + x[1].map(Math.round));
  }, DEST);
  for (const size of [[412, 915], [390, 700], [360, 740], [360, 640], [844, 390]]) {
    const { c, p } = await open(size); const bad = [];
    for (const mode of ['car', 'walk', 'bike']) { await plan(p, mode); const h = await hidden(p); if (h.length) bad.push(mode + ': ' + h.join()); if (size[0] === 360) await p.screenshot({ path: path.join(OUT, `pin-${size.join('x')}-${mode}.png`) }); }
    t(`${size.join('×')}: 차량·도보·자전거에서 도착지(와 대여소)가 보인다`, () => assert.deepStrictEqual(bad, []));
    await c.close();
  }

  console.log('④ 다음 휴게소 이름');
  const box = async size => {
    const { c, p } = await open(size); await plan(p, 'car'); await p.click('#btnStart'); await p.waitForTimeout(900);
    const r = await p.evaluate(([lon, lat]) => {
      const f = (k, name, dist) => ({ f: { k, id: k + name, name, label: name + (k === 'rest' ? '휴게소' : '졸음쉼터'), toward: '가온', route: '가온', at: 0, flags: '' }, dist });
      const R = f('rest', '가온삼거리', 12600), Z = f('sleep', '나래다솜주', 3400), nav = window.__navi.S.nav;
      nav.facGuide = { k: 0, update: () => ({ rest: R, sleep: Z }), ahead: () => [] }; nav.facs = [];
      window.__navi.navFix({ lon, lat, acc: 5, speed: 3, heading: 0, t: Date.now() });
      const b = document.getElementById('facbox'), q = b.getBoundingClientRect(), sp = document.getElementById('speed').getBoundingClientRect();
      return { names: [...b.querySelectorAll('b')].map(x => [x.textContent, x.scrollWidth <= x.clientWidth + 1]), over: q.left < sp.right && q.top < sp.bottom && sp.top < q.bottom, out: q.left < 0 || q.right > innerWidth, label: b.getAttribute('aria-label') };
    }, F.P.A);
    await p.screenshot({ path: path.join(OUT, `facbox-${size.join('x')}.png`) }); await c.close(); return r;
  };
  for (const size of [[412, 915], [360, 740], [320, 640], [844, 390]]) {
    const b = await box(size);
    t(`${size.join('×')}: ${b.names.map(x => x[0]).join(' / ')} — 잘리지 않고 속도 칸과 겹치지 않는다`, () => {
      assert(b.names.length === 2 && b.names.every(x => x[1]), JSON.stringify(b.names)); assert(/^가온삼거리/.test(b.names[0][0]) && /^나래다솜주/.test(b.names[1][0])); assert(!b.over && !b.out); assert.match(b.label, /가온삼거리휴게소/);
    });
  }
  t('화면 오류 없음', () => assert.deepStrictEqual(errs, []));
  await browser.close();
  console.log(fails ? `\n실패 ${fails}` : `\ne2e-land: ${n}개 통과`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
