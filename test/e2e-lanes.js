// 차선 안내 시험(v5.3, 가짜 네트워크): node test/e2e-lanes.js
//  · 경로를 찾을 때 Valhalla 에 turn_lanes 를 묻는다
//  · 모의 주행: 차로 자료가 있는 회전 앞에서 표지판 아래 차로 줄(차로 수·쓸 차로·점선), 음성 ‘…1, 2차로를 이용하세요’
//  · 회전을 지나면 줄이 사라지고, 차로 자료 없는 회전에서는 나오지 않는다
//  · 가로 화면·밤 화면 모습, 설정 끄기(줄·음성 모두 없음)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const FILE = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
let fails = 0;
const t = async (name, fn) => { try { await fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message.split('\n').slice(0, 4).join(' | ')); } };

async function open(browser, { vp = { width: 390, height: 844 }, settings = {}, night = false } = {}) {
  const context = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: vp.width < 600, geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const log = await mock.install(context, { lanes: true });
  await context.addInitScript(s => {
    window.__said = [];
    const ss = window.speechSynthesis;
    if (ss) { ss.speak = u => window.__said.push(u.text); ss.cancel = () => {}; }
    try { localStorage.setItem('gilnavi.v1', JSON.stringify({ settings: { theme: 'day', fullscreen: false, ...s }, home: null, favs: [], recents: [], trips: [] })); } catch (e) { /* 무시 */ }
  }, { ...settings, ...(night ? { theme: 'night' } : {}) });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  return { context, page, log, errors };
}
async function startSim(page, factor = 6) {
  await page.click('#q');
  await page.fill('#q', '대학로');
  await page.press('#q', 'Enter');
  await page.waitForSelector('.item', { timeout: 8000 });
  await page.click('.list .item');
  await page.waitForTimeout(600);
  await page.click('text=여기로 길 안내');
  await page.waitForSelector('.rcard', { timeout: 8000 });
  await page.waitForTimeout(800);
  await page.evaluate(f => { window.__simFactor = f; }, factor);
  await page.click('text=모의 주행');
}
const lanesState = page => page.evaluate(() => {
  const el = document.getElementById('mpLanes');
  return { hidden: el.hidden, n: el.querySelectorAll('.lane').length, use: [...el.querySelectorAll('.lane')].map((x, i) => x.classList.contains('is-use') ? i + 1 : 0).filter(Boolean),
    label: el.getAttribute('aria-label'), title: document.getElementById('mpTitle').textContent, dist: document.getElementById('mpDist').textContent + document.getElementById('mpUnit').textContent,
    h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width };
});

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

  console.log('세로 화면(휴대폰)');
  {
    const { context, page, log, errors } = await open(browser);
    await startSim(page, 6);
    await t('경로 요청에 turn_lanes', async () => {
      assert(log.includes('valhalla-turn_lanes'), log.filter(x => /valhalla/.test(x)).join(' | '));
    });
    let seen = null;
    await t('좌·우회전 앞에서 차로 줄이 보임(5개 차로, 쓸 차로 밝게)', async () => {
      await page.waitForFunction(() => !document.getElementById('mpLanes').hidden, null, { timeout: 90000 });
      seen = await lanesState(page);
      assert.strictEqual(seen.n, 5);
      assert(/좌회전|우회전/.test(seen.title), seen.title);
      if (/좌회전/.test(seen.title)) assert.strictEqual(JSON.stringify(seen.use), '[1,2]');
      else assert.strictEqual(JSON.stringify(seen.use), '[5]');
      assert(/^차로 안내: 5개 차로 가운데 /.test(seen.label), seen.label);
      assert(seen.h > 30 && seen.w > 120, JSON.stringify(seen));
      await page.screenshot({ path: path.join(OUT, 'lanes-phone.png') });
      await page.locator('#mpanel').screenshot({ path: path.join(OUT, 'lanes-phone-panel.png') });
      console.log('    ', JSON.stringify(seen));
    });
    await t('음성: ‘…차로를 이용하세요’', async () => {
      await page.waitForFunction(() => window.__said.some(s => /차로를 이용하세요$/.test(s)), null, { timeout: 90000 });
      const said = await page.evaluate(() => window.__said.filter(s => /차로/.test(s)));
      console.log('     음성:', said.join(' / '));
      assert(said.every(s => /(1, 2차로|맨 오른쪽 차로)를 이용하세요$/.test(s)), said.join(' / '));
    });
    await t('회전을 지나면 줄이 사라짐', async () => {
      const k0 = await page.evaluate(() => document.getElementById('mpLanes').dataset.k);
      await page.waitForFunction(k => document.getElementById('mpLanes').dataset.k !== k, k0, { timeout: 60000 });
    });
    await t('도착까지 화면 오류 없음', async () => {
      await page.waitForFunction(() => window.__said.some(s => s.startsWith('목적지에 도착')), null, { timeout: 150000 });
      assert(await page.evaluate(() => document.getElementById('mpLanes').hidden));
      assert.strictEqual(errors.length, 0, errors.join(' | '));
    });
    await context.close();
  }

  console.log('가로 화면·밤');
  {
    const { context, page, errors } = await open(browser, { vp: { width: 844, height: 390 }, night: true });
    await startSim(page, 6);
    await t('가로·밤: 차로 줄이 왼쪽 칸 안에', async () => {
      await page.waitForFunction(() => !document.getElementById('mpLanes').hidden, null, { timeout: 90000 });
      const st = await lanesState(page);
      const panel = await page.evaluate(() => document.getElementById('mpanel').getBoundingClientRect().toJSON());
      const box = await page.evaluate(() => document.getElementById('mpLanes').getBoundingClientRect().toJSON());
      assert(box.right <= panel.right + 0.5 && box.bottom <= panel.bottom + 0.5, JSON.stringify({ panel, box }));
      assert.strictEqual(st.n, 5);
      await page.screenshot({ path: path.join(OUT, 'lanes-landscape-night.png') });
      assert.strictEqual(errors.length, 0, errors.join(' | '));
    });
    await context.close();
  }

  console.log('설정 끄기');
  {
    const { context, page, errors } = await open(browser, { settings: { laneGuide: false } });
    await startSim(page, 10);
    await t('끄면 줄·음성 모두 없음', async () => {
      let shown = false;
      const tm = setInterval(async () => { try { if (!(await page.evaluate(() => document.getElementById('mpLanes').hidden))) shown = true; } catch (e) { /* 닫힘 */ } }, 300);
      await page.waitForFunction(() => window.__said.some(s => s.startsWith('목적지에 도착')), null, { timeout: 150000 });
      clearInterval(tm);
      const said = await page.evaluate(() => window.__said.filter(s => /차로/.test(s)));
      assert(!shown, '차로 줄이 보였음');
      assert.strictEqual(said.length, 0, said.join(' / '));
      assert.strictEqual(errors.length, 0, errors.join(' | '));
    });
    await context.close();
  }

  await browser.close();
  console.log(fails ? `\n${fails}개 실패` : '\n차선 안내 화면 통과');
  process.exit(fails ? 1 : 0);
})();
