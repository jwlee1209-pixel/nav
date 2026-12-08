// 작은 창(v5.6) 점검 — 갤럭시 팝업 화면·화면 분할처럼 앱 창이 작을 때: node test/e2e-win.js
//  ① 보통 휴대폰 화면(412×915)은 그대로, 안내를 시작하면 전체 화면을 청한다
//  ② 안내 중 창을 360×420 으로 줄이면 작은 창(small): 안내판·아래 막대가 줄고 지도가 남는다, 자막·다음 안내 칩은 숨김,
//     남은 시간과 단추가 한 줄, 모든 것이 창 안, 지도 여백이 안내판 아래·막대 위
//  ③ 240×280 이면 아주 작은 창(mini): 다음 안내판이 창 가득(그림·거리 크게), 남은 시간 한 줄, 단추·속도는 숨김
//  ④ 다시 412×915 로 넓히면 원래대로
//  ⑤ 작은 창에서 안내를 시작하면 전체 화면을 청하지 않는다
//  ⑥ 설정 → 작은 창으로 띄우기 → 방법 보기: 팝업 화면 여는 3단계
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const mock = require('./mocknet');
const F = require('./fixtures');
const WEB = path.join(__dirname, '..', 'dist', 'web', 'navi');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0;
const ok = (c, m) => { if (!c) throw new Error('✗ ' + m); pass++; console.log('  ✓ ' + m); };

(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    geolocation: { latitude: F.P.A[1], longitude: F.P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await c.route(/^https:\/\/jwlee1209-pixel\.github\.io\/nav\/.*/, r => {
    const f = new URL(r.request().url()).pathname.replace('/nav/', '') || 'index.html';
    const fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, headers: { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'application/javascript' : f.endsWith('.json') ? 'application/json' : 'image/png' }, body: fs.readFileSync(fp) });
  });
  await mock.install(c);
  // 전체 화면 요청 수를 센다(실제로는 바꾸지 않음)
  await c.addInitScript(() => {
    window.__said = []; window.__fs = 0;
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    Element.prototype.requestFullscreen = function () { window.__fs++; return Promise.resolve(); };
  });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto('https://jwlee1209-pixel.github.io/nav/');
  await p.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  await p.waitForTimeout(800);
  const ev = (f, a) => p.evaluate(f, a);
  const rect = s => ev(sel => { const e = document.querySelector(sel); if (!e) return null; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, r: r.right, shown: cs.display !== 'none' && !e.hidden && r.width > 0, fs: parseFloat(cs.fontSize) }; }, s);
  const win = () => ev(() => document.documentElement.dataset.win || '');
  const startSim = async () => {
    await ev(() => window.__navi.startTrip({ name: '대학로 테스트 목적지', lat: 37.571, lon: 126.9995 }));
    await p.waitForSelector('.rcard');
    await p.waitForTimeout(500);
    await ev(() => { window.__simFactor = 2; });
    await p.click('button:has-text("모의 주행")');
    await p.waitForFunction(() => window.__navi.S.screen === 'guide' && document.getElementById('mpDist').textContent !== '-', null, { timeout: 20000 });
    await p.waitForTimeout(1200);
  };
  // 창 안에 보이는 것이 다 들어 있나
  const inside = async (W, H, sels) => {
    const bad = [];
    for (const s of sels) { const r = await rect(s); if (r && r.shown && (r.x < -1 || r.y < -1 || r.r > W + 1 || r.b > H + 1)) bad.push(`${s} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.w)}x${Math.round(r.h)}`); }
    return bad;
  };
  const GUIDE = ['#mpanel', '#gbar', '#speed', '#cambox', '#facbox', '.gbar__btns', '#mpDist'];

  console.log('① 보통 휴대폰 화면');
  ok(await win() === '', '412×915 는 작은 창 아님');
  await startSim();
  const full = { mp: await rect('#mpanel'), gb: await rect('#gbar') };
  ok(full.mp.h > 120 && full.mp.w === 412, `안내판 ${Math.round(full.mp.w)}×${Math.round(full.mp.h)}`);
  ok(await ev(() => window.__fs) === 1, '안내를 시작하면 전체 화면을 청함');

  console.log('② 창을 360×420 으로(화면 분할·팝업 화면)');
  await p.setViewportSize({ width: 360, height: 420 });
  await p.waitForTimeout(700);
  ok(await win() === 'small', 'data-win=small');
  const mp = await rect('#mpanel'), gb = await rect('#gbar'), st = await rect('.gbar__stats'), bt = await rect('.gbar__btns');
  ok(mp.h <= 110 && mp.h < full.mp.h, `안내판이 줄어듦 ${Math.round(full.mp.h)} → ${Math.round(mp.h)}px`);
  ok(Math.abs(st.y + st.h / 2 - (bt.y + bt.h / 2)) < 8 && bt.h <= 40, `남은 시간과 단추가 한 줄(단추 높이 ${Math.round(bt.h)}px)`);
  ok(!(await rect('#caption')).shown && !(await rect('#nexthint')).shown, '자막·다음 안내 칩 숨김');
  const map = 420 - mp.b - gb.h;
  ok(map >= 150, `지도가 ${Math.round(map)}px 남음(안내판 아래·막대 위)`);
  const pad = await ev(() => window.__navi.MV.pad);
  ok(pad.top >= mp.b && pad.bottom >= gb.h && pad.top + pad.bottom < 420, `지도 여백 ${JSON.stringify(pad)}`);
  const bad2 = await inside(360, 420, GUIDE);
  ok(!bad2.length, '모두 창 안: ' + (bad2.join(' / ') || '예'));
  await p.screenshot({ path: path.join(OUT, 'win-small.png') });

  console.log('③ 240×280(아주 작은 창)');
  await p.setViewportSize({ width: 240, height: 280 });
  await p.waitForTimeout(700);
  ok(await win() === 'mini', 'data-win=mini');
  const mm = await rect('#mpanel'), dist = await rect('#mpDist'), icon = await rect('#mpIcon');
  ok(mm.x === 0 && mm.y === 0 && Math.round(mm.w) === 240 && Math.round(mm.h) === 280, `안내판이 창 가득 ${Math.round(mm.w)}×${Math.round(mm.h)}`);
  ok(dist.fs >= 40 && icon.w >= 70, `거리 글자 ${dist.fs}px, 그림 ${Math.round(icon.w)}px`);
  ok(!(await rect('.gbar__btns')).shown && !(await rect('#speed')).shown && (await rect('.gbar__stats')).shown, '단추·속도는 숨기고 남은 시간은 보임');
  const tm = await rect('#gTime');
  ok(tm.b <= 280 && tm.y > icon.b - 5, `남은 시간이 아래 한 줄(${Math.round(tm.y)}~${Math.round(tm.b)})`);
  const bad3 = await inside(240, 280, GUIDE);
  ok(!bad3.length, '모두 창 안: ' + (bad3.join(' / ') || '예'));
  await p.screenshot({ path: path.join(OUT, 'win-mini.png') });

  console.log('④ 다시 넓게');
  await p.setViewportSize({ width: 412, height: 915 });
  await p.waitForTimeout(700);
  ok(await win() === '' && Math.abs((await rect('#mpanel')).h - full.mp.h) < 2, '원래대로');
  await ev(() => window.__navi.finishNav(false));
  await p.waitForFunction(() => window.__navi.S.screen === 'home');

  console.log('⑤ 작은 창에서 안내 시작');
  await p.setViewportSize({ width: 360, height: 420 });
  await p.waitForTimeout(500);
  const fs0 = await ev(() => window.__fs);
  await startSim();
  ok(await ev(() => window.__fs) === fs0, '전체 화면을 청하지 않음');
  await ev(() => window.__navi.finishNav(false));
  await p.waitForFunction(() => window.__navi.S.screen === 'home');
  await p.setViewportSize({ width: 412, height: 915 });
  await p.waitForTimeout(500);

  console.log('⑥ 설정 → 작은 창으로 띄우기');
  await ev(() => window.__navi.openSettings());
  await p.waitForSelector('#winGuideBtn');
  await p.click('#winGuideBtn');
  await p.waitForSelector('#winGuide');
  const g = await ev(() => ({ steps: [...document.querySelectorAll('#winGuide .a2g__steps li')].map(li => li.textContent), note: (document.querySelector('#winGuide .a2g__note') || {}).textContent || '' }));
  ok(g.steps.length === 3 && /팝업 화면으로 열기/.test(g.steps[1]) && /최근 앱/.test(g.steps[0]), '3단계: ' + g.steps.map(s => s.slice(0, 18) + '…').join(' / '));
  ok(/최소화/.test(g.note) && /화면 분할/.test(g.note), '최소화하면 멈출 수 있음·화면 분할 안내');
  await p.screenshot({ path: path.join(OUT, 'win-guide.png') });
  await p.click('#wgClose');
  ok(await ev(() => document.getElementById('dialog').hidden), '닫기');

  ok(!errs.length, '오류 없음' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(`e2e-win: ${pass}개 통과`);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
