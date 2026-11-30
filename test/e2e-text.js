// 안내 글자 크기(v3.6) 시험(가짜 네트워크): node test/e2e-text.js
//  · 처음 열 때와 v3.5 까지 쓰던 저장 자료(글자 크기 설정 없음) 모두 ‘크게’
//  · 설정 → 화면 → 안내 글자 크기(보통·크게·아주 크게): 고르면 바로 바뀌고 저장
//  · 보통 = v3.5 크기(남은 거리 46px·할 일 21px·길 이름 15px·남은 시간 28px), 크게 ×1.3, 아주 크게 ×1.55
//  · 크게·아주 크게: 아래 막대는 늘 두 줄(윗줄 남은 시간·도착·남은 거리, 아랫줄 단추), ‘1시간 23분’도 넘치지 않음
//  · 긴 길 이름은 두 줄까지 보임, 음성 자막은 글 길이만큼 넓게
//  · 안내 중에 크기를 바꾸면 안내 칸 높이를 다시 잼, 360×640·가로 화면(780×340)에서 서로 겹치지 않음
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), assert = require('assert');
const mock = require('./mocknet');
const F = require('./fixtures');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const FILE = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓', m); };
const P = F.P;

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, geolocation: { latitude: P.A[1], longitude: P.A[0], accuracy: 8 }, permissions: ['geolocation'], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await mock.install(context);
  // v3.5 에서 저장한 자료: 설정에 guideText 가 없다
  const seed = { settings: { theme: 'day', fullscreen: false, voiceRate: 1.1 } };
  await context.addInitScript(s => {
    window.__said = [];
    if (window.speechSynthesis) { speechSynthesis.speak = u => window.__said.push(u.text); speechSynthesis.cancel = () => {}; }
    try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('gilnavi.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } } catch (e) { /* 무시 */ }
  }, seed);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const px = sel => ev(s => parseFloat(getComputedStyle(document.querySelector(s)).fontSize), sel);
  const rect = sel => ev(s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
  const near = (a, b) => Math.abs(a - b) < 0.2;
  const pick = async label => {
    await ev(() => window.__navi.openSettings());
    await page.click(`[aria-label="안내 글자 크기"] button:text-is("${label}")`);
    await page.click('.ov__head .icon-btn');
    await page.waitForTimeout(300);
  };

  await page.goto(FILE);
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 15000 });
  console.log('처음: 크게');
  ok(await ev(() => document.documentElement.dataset.gtext) === 'l', 'v3.5 저장 자료(글자 크기 없음)도 ‘크게’로 시작');
  ok(await ev(() => window.__navi.store.settings.voiceRate) === 1.1, '다른 설정은 그대로');

  console.log('설정 → 화면 → 안내 글자 크기');
  await ev(() => window.__navi.openSettings());
  const seg = await ev(() => { const g = document.querySelector('[aria-label="안내 글자 크기"]'); return { opts: [...g.querySelectorAll('button')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')), group: g.closest('.group').querySelector('h2').textContent }; });
  ok(seg.group === '화면' && seg.opts.join() === '보통,크게*,아주 크게', `‘화면’ 묶음에 ${seg.opts.join(' · ')}`);
  await page.locator('[aria-label="안내 글자 크기"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, 'text-1-settings.png') });
  await page.click('[aria-label="안내 글자 크기"] button:text-is("보통")');
  await page.waitForTimeout(400);
  ok(await ev(() => document.documentElement.dataset.gtext) === 'm', '고르면 바로 바뀜(보통)');
  ok(await ev(() => JSON.parse(localStorage.getItem('gilnavi.v1')).settings.guideText) === 'm', '저장됨');
  await page.click('.ov__head .icon-btn');

  console.log('안내 화면: 보통 = v3.5 크기');
  await ev(([lon, lat]) => window.__navi.onPos({ coords: { longitude: lon, latitude: lat, accuracy: 6, speed: 0, heading: null } }), P.A);
  await ev(() => window.__navi.startTrip({ name: '대학로 테스트 목적지', lat: 37.571, lon: 126.9995 }));
  await page.waitForSelector('.rcard');
  await page.waitForTimeout(500);
  await ev(() => { window.__simFactor = 4; });
  await page.click('text=모의 주행');
  await page.waitForFunction(() => window.__navi.S.nav && window.__navi.S.nav.simObj && document.getElementById('gTime').textContent !== '-');
  await page.waitForTimeout(1500);
  await page.click('#simbar .gbtn');       // 멈춤: 글자가 그대로 있게
  await page.waitForTimeout(400);
  const m = { d: await px('#mpDist'), t: await px('#mpTitle'), s: await px('#mpSub'), g: await px('#gTime'), e: await px('#gEta'), sp: await px('#spd') };
  ok(m.d === 46 && m.t === 21 && m.s === 15 && m.g === 28 && m.e === 15 && m.sp === 23, `보통: 거리 ${m.d}·할 일 ${m.t}·길 이름 ${m.s}·남은 시간 ${m.g}·도착 ${m.e}·속도 ${m.sp}px`);
  let gT = await rect('#gTime'), gE = await rect('#gEnd');
  ok(gE.t < gT.b, '보통: 단추가 남은 시간과 같은 줄(v3.5 처럼)');
  await page.screenshot({ path: path.join(OUT, 'text-2-normal.png') });

  console.log('안내 중에 크게로');
  await pick('크게');
  const l = { d: await px('#mpDist'), t: await px('#mpTitle'), s: await px('#mpSub'), g: await px('#gTime'), e: await px('#gEta'), sp: await px('#spd') };
  ok(near(l.d, 59.8) && near(l.t, 27.3) && near(l.s, 19.5) && near(l.g, 36.4) && near(l.e, 19.5), `크게(×1.3): 거리 ${l.d}·할 일 ${l.t}·길 이름 ${l.s}·남은 시간 ${l.g}·도착 ${l.e}px`);
  ok(near(l.sp, 26.45), `속도 숫자 ${l.sp}px(원은 ×1.15)`);
  const meas = await ev(() => ({ mp: document.getElementById('mpanel').offsetHeight, v: parseFloat(document.getElementById('app').style.getPropertyValue('--mp-h')), gb: document.getElementById('gbar').offsetHeight, gv: parseFloat(document.getElementById('app').style.getPropertyValue('--gbar-h')) }));
  ok(meas.mp === meas.v && meas.gb === meas.gv, `크기를 바꾸면 안내 칸(${meas.mp}px)·아래 막대(${meas.gb}px) 높이를 다시 잼`);
  gT = await rect('#gTime'); gE = await rect('#gEnd');
  const gO = await rect('#gOverview'), gbar = await rect('#gbar');
  ok(gE.t >= gT.b - 1 && Math.abs(gO.t - gE.t) < 1 && gO.l - gbar.l < 20 && gbar.r - gE.r < 20, '크게: 단추는 아랫줄에 막대 너비만큼 고르게');
  ok(gO.h >= 50, `단추 높이 ${gO.h}px`);
  await page.screenshot({ path: path.join(OUT, 'text-3-large.png') });

  console.log('아주 크게 + 긴 글(360×780)');
  await page.setViewportSize({ width: 360, height: 780 });
  await pick('아주 크게');
  ok(near(await px('#mpTitle'), 32.55) && near(await px('#mpDist'), 71.3), '아주 크게(×1.55): 할 일 32.55px·거리 71.3px');
  await ev(() => {
    document.getElementById('mpTitle').textContent = '도로 끝 오른쪽 방향';
    document.getElementById('mpSub').textContent = '서울외곽순환고속도로 판교·성남 방면';
    document.getElementById('gTime').textContent = '1시간 23분';
    const c = document.getElementById('caption'); c.textContent = '300미터 앞에서 서울외곽순환고속도로 판교 방면으로 오른쪽 방향입니다'; c.hidden = false; c.style.opacity = '1';
    dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(400);
  const fit = await ev(() => { const t = document.getElementById('gTime'), box = t.parentElement, g = document.getElementById('gbar'); return { over: box.scrollWidth - box.clientWidth, fs: parseFloat(getComputedStyle(t).fontSize), right: document.getElementById('gDist').getBoundingClientRect().right, gr: g.getBoundingClientRect().right }; });
  ok(fit.over <= 0 && fit.right <= fit.gr && fit.fs < 43.4 && fit.fs > 28, `‘1시간 23분’: 남은 시간 글자만 ${fit.fs}px 로 줄여 도착·남은 거리가 잘리지 않음`);
  const sub = await ev(() => { const e = document.getElementById('mpSub'); return { h: e.clientHeight, lh: parseFloat(getComputedStyle(e).lineHeight), cut: e.scrollHeight > e.clientHeight + 1 }; });
  ok(sub.h > sub.lh * 1.5 && !sub.cut, `긴 길 이름은 두 줄로 다 보임(${sub.h}px)`);
  const cap = await rect('#caption');
  ok(cap.w > 360 * 0.8, `음성 자막 너비 ${Math.round(cap.w)}px(화면의 반으로 줄지 않음)`);
  const mp = await rect('#mpanel'), meas2 = await ev(() => parseFloat(document.getElementById('app').style.getPropertyValue('--mp-h')));
  ok(Math.abs(mp.b - meas2) < 1, '두 줄이 되어도 안내 칸 높이를 다시 잼');
  await page.screenshot({ path: path.join(OUT, 'text-4-xlarge.png') });
  await ev(() => { document.getElementById('caption').hidden = true; });

  console.log('작은 화면·가로 화면: 겹치지 않음');
  const apart = async (w, h, label) => {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(600);
    const r = await ev(() => Object.fromEntries(['mpanel', 'gbar', 'speed', 'nexthint'].map(id => { const e = document.getElementById(id); if (e.hidden || getComputedStyle(e).display === 'none') return [id, null]; const b = e.getBoundingClientRect(); return [id, { l: b.left, t: b.top, r: b.right, b: b.bottom }]; })));
    const ov = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    const inView = Object.values(r).every(b => !b || (b.l >= 0 && b.t >= 0 && b.r <= w + 0.5 && b.b <= h + 0.5));
    ok(inView && !ov(r.mpanel, r.gbar) && !ov(r.speed, r.gbar) && !ov(r.speed, r.mpanel) && !ov(r.nexthint, r.gbar), `${label}(${w}×${h}): 안내 칸·아래 막대·속도가 화면 안에서 겹치지 않음`);
  };
  await apart(360, 640, '아주 크게');
  await pick('크게');
  await apart(780, 340, '크게 가로');
  await page.screenshot({ path: path.join(OUT, 'text-5-land.png') });
  await pick('아주 크게');
  await apart(780, 340, '아주 크게 가로');
  const land = await ev(() => ({ col: document.getElementById('mpanel').getBoundingClientRect().width, pad: window.__navi.MV.pad.left, mr: document.getElementById('mpanel').getBoundingClientRect().right }));
  ok(land.col > 330 && Math.abs(land.pad - (land.mr + 12)) < 2, `가로 화면: 글자를 키우면 왼쪽 열도 넓게(${Math.round(land.col)}px), 지도 여백도 따라감`);

  ok(errors.length === 0, '페이지 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n안내 글자 크기: ${n}개 통과`);
})().catch(e => { console.error(e); process.exit(1); });
