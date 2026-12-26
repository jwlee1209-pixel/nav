// ───────────────────────── 배터리 방전 대비(v6.4): 안내 중 배터리 살피기 · 절전 화면 · 이어서 안내 ─────────────────────────
// 셈과 자료는 05g-power, ‘충전할 곳’ 화면과 설정은 12e-power.
//  · 살피기: 안내 중 10초마다 남은 배터리와 줄어드는 빠르기를 보고, 도착하기 전에 꺼질 것 같거나 20·10·5% 가 되면 말과 아래 막대로 한 번씩 알린다
//  · 절전 화면: 지도를 그리지 않고 검은 바탕에 다음 안내만. 음성·위치·다시 찾기는 그대로. 화면을 누르면 지도를 30초 보여 준다
//    (웹 화면은 폰의 밝기를 낮추거나, 화면을 끈 채 안내할 수 없다 — 화면이 꺼지면 위치가 멈춘다)
//  · 이어서 안내: 안내 중 폰이 꺼지면(또는 앱이 닫히면) 다시 켰을 때 첫 화면에서 그 목적지까지 이어 간다

const BAT = { ok: false, level: null, charging: false, api: null };      // ok 이 브라우저가 배터리를 알려 주는가 · level 0~100(%)
function initBattery() {
  if (!navigator.getBattery) return;
  navigator.getBattery().then(b => {
    BAT.api = b;
    for (const t of ['levelchange', 'chargingchange']) b.addEventListener(t, () => batRead());
    batRead();
  }).catch(() => { /* 막혀 있으면 모르는 채로 */ });
}
function batRead() {
  const b = BAT.api, was = BAT.ok ? `${BAT.level}${BAT.charging}` : '';
  if (!b || !isFinite(b.level)) return;
  Object.assign(BAT, { ok: true, level: Math.round(b.level * 100), charging: !!b.charging });
  if (`${BAT.level}${BAT.charging}` === was) return;
  if (S.nav) batWatch(); else if (S.screen === 'home') renderChips();
}
const batLow = () => BAT.ok && !BAT.charging && BAT.level <= 20;

// ── 안내 중 살피기 ──
const BAT_TICK = 10e3, BAR_MS = 40e3, SLOW_DROP = 3;
// 안내가 끝날 때까지 남은 시간(초)
function navRem(n) {
  if (n.tg) return n.tg.view().rem;
  const st = n.lastSt;
  return st ? (n.legs ? legTotals(n, st) : st).remDur : n.pred;
}
function powerStart(n) {
  n.bat = { said: {}, run: { map: { d: 0, h: 0 }, dim: { d: 0, h: 0 } }, k: 'map', t: 0, waitT: 0 };
  n.batT = setInterval(batWatch, BAT_TICK);
  resumeSave(n);
  batWatch();
}
function powerEnd(n, arrived) {
  clearInterval(n.batT);
  if (n.bat) { batCount(n); if (!n.sim) for (const k of ['map', 'dim']) if (drainLearn(k, n.bat.run[k].d, n.bat.run[k].h)) saveStore(); }
  setDim(false);
  batBar(null);
  $('#batpill').hidden = true; $('#app').classList.remove('baton');
  if (!n.sim) resumeEnd(n, arrived);
}
// 지난번부터 줄어든 양과 지난 시간을 그때의 화면(지도·절전) 몫으로 더한다. 꽂혀 있던 동안과 앱이 멈춰 있던 동안은 셈하지 않는다
function batCount(n) {
  const b = n.bat, now = Date.now();
  if (!BAT.ok) return;
  if (b.t && !b.ch && now - b.t < 150e3) { const r = b.run[b.k]; r.h += (now - b.t) / 3600e3; r.d += Math.max(0, b.lv - BAT.level); }
  Object.assign(b, { t: now, lv: BAT.level, ch: BAT.charging, k: DIM.show ? 'dim' : 'map' });
}
// 지금 말해도 되는가: 곧 회전할 곳이면 미룬다(1분 반까지)
function batCalm(n) {
  const b = n.bat, st = n.lastSt;
  if (n.tg || !st || st.nextDist > (n.mode === 'car' ? Math.max(300, st.speed * 15) : 50)) { b.waitT = 0; return true; }
  if (!b.waitT) b.waitT = Date.now();
  return Date.now() - b.waitT > 90e3;
}
function batWatch() {
  const n = S.nav;
  if (!n || n.ended || !n.bat) return;
  const b = n.bat, now = Date.now();
  if (!n.sim && now - (n.resT || 0) > 25e3) resumeSave(n);
  batCount(n);
  if (!BAT.ok) { batPill(); return; }
  // 1분 넘게 충전하고 뽑았으면 처음부터 다시 살핀다(선이 헐거워 붙었다 떨어졌다 할 때마다 말하지 않게).
  // 꽂혀 있는데도 줄면(약한 충전기) 꽂지 않은 것처럼 본다
  if (BAT.charging && b.chL == null) { Object.assign(b, { chL: BAT.level, chT: now, slow: false }); batBar(null); if (DIM.auto) setDim(false); }
  else if (!BAT.charging && b.chL != null) { if (now - b.chT > 60e3) Object.assign(b, { said: {}, noDim: false }); Object.assign(b, { chL: null, slow: false }); }
  if (BAT.charging && !b.slow && BAT.level <= b.chL - SLOW_DROP) { b.slow = true; if (!n.sim) navSay(`충전기에 꽂혀 있는데도 배터리가 줄고 있습니다${DIM.on ? '' : '. 절전 화면을 켜면 덜 줄어듭니다'}`); }
  // 약한 충전기에 꽂힌 동안은 꽂은 뒤 줄어든 만큼으로 셈한다
  const r = b.run[b.k], rem = navRem(n), rate = b.slow ? clamp((b.chL - BAT.level) / Math.max(0.02, (now - b.chT) / 3600e3), 2, 90) : drainRate(drainBase(b.k), r.d, r.h);
  b.now = { level: BAT.level, rate, rem, left: battLeft(BAT.level, rate, rem), live: !BAT.charging || b.slow };
  batPill();
  if (n.sim || !b.now.live || now - n.startTs < 20e3) return;
  const k = store.settings.batWarn === false ? '' : battAlert(b.now, b.said);
  const dim = !DIM.on && !b.noDim && store.settings.batDim > 0 && BAT.level <= store.settings.batDim;
  if ((!k && !dim) || !batCalm(n)) return;
  if (dim) setDim(true, true);
  if (k) {
    battMark(k, b.said);
    navSay(battSay(k, b.now, { car: RT.carMode(n.mode), dim: DIM.on, slow: b.slow }));
    if (k === '5') navSay(aheadSay(n));
    batBar(b.now);
  }
  if (dim) navSay('배터리를 아끼려고 절전 화면으로 바꿨습니다. 화면을 누르면 지도를 잠깐 볼 수 있습니다');
}

// ── 화면: 지도 위 배터리 단추(누르면 배터리 창), 알릴 때 아래 막대의 한 칸 ──
function battSvg(level, size = 22) {
  const w = level == null ? 0 : clamp(level, 4, 100) / 100 * 12.5;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="7" width="16.5" height="10" rx="2.6"/><path d="M22 10.7v2.6" stroke-linecap="round"/>${w ? `<rect x="4.5" y="9" width="${w.toFixed(1)}" height="6" rx="1.2" fill="currentColor" stroke="none"/>` : ''}</svg>`;
}
function batPill() {
  const el = $('#batpill'), n = S.nav, b = n && n.bat, w = b && b.now;
  // 배터리를 모르는 휴대폰(아이폰)에서는 절전 화면을 켜는 단추로만. 꽂혀 있어 줄지 않으면 보이지 않는다
  const show = !!b && !n.ended && (BAT.ok ? !!w && (w.live || DIM.on) : ENV.mobile);
  el.hidden = !show;
  $('#app').classList.toggle('baton', show);
  if (!show) return;
  const st = !w ? '' : w.level <= 10 ? 'bad' : w.level <= 20 || w.left < BATT_LOW ? 'low' : '';
  const key = `${w ? w.level : '-'}${st}${BAT.charging}`;
  if (el.dataset.k === key) return;
  el.dataset.k = key; el.dataset.st = st;
  el.replaceChildren(h('span', { svg: battSvg(w ? w.level : null, 22) }), h('span', { class: 'num', text: w ? `${w.level}%` : '절전' }));
  el.setAttribute('aria-label', w ? `배터리 ${w.level}퍼센트 — 절전 화면·충전할 곳` : '절전 화면·충전할 곳');
}
let _barT = 0;
// 아래 막대 높이가 바뀌면 지도에서 차가 막대에 가리지 않게 여백도 다시
const barFit = () => { measure(); if (S.nav && !DIM.show) { MV.pad = guidePad(); MV.padDirty = true; } };
function batBar(b) {
  const el = $('#batbar');
  clearTimeout(_barT);
  if (!b) { if (!el.hidden) { el.hidden = true; el.replaceChildren(); barFit(); } return; }
  el.classList.toggle('is-bad', b.level <= 10 || b.left < BATT_LOW);
  el.replaceChildren(
    h('div', { class: 'batbar__txt' }, h('b', { text: `배터리 ${b.level}%` }), h('small', { text: battNote(b) })),
    h('div', { class: 'batbar__btns' },
      h('button', { class: 'btn btn--sm btn--primary', type: 'button', id: 'barPower', text: '충전할 곳', onclick: () => { batBar(null); openPower(); } }),
      DIM.on ? null : h('button', { class: 'btn btn--sm', type: 'button', id: 'barDim', text: '절전 화면', onclick: () => { batBar(null); setDim(true); } }),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '배터리 알림 닫기', svg: ic('close', 18), onclick: () => batBar(null) })));
  el.hidden = false;
  barFit();
  _barT = setTimeout(() => batBar(null), BAR_MS);
}
function openBatMenu() {
  const n = S.nav, w = n && n.bat && n.bat.now, box = $('#dialog');
  if (!n) return;
  const close = () => { box.hidden = true; box.replaceChildren(); };
  const pick = fn => () => { close(); fn(); };
  const item = (id, icon, b, s, fn) => h('button', { class: 'batmenu__it', type: 'button', id, onclick: pick(fn) }, h('span', { class: 'item__ic', svg: ic(icon, 20) }), h('span', { class: 'batmenu__txt' }, h('b', { text: b }), h('small', { text: s })));
  const mins = w ? battMins(w.level, w.rate) : 0;
  box.replaceChildren(h('div', { class: 'dialog__box batmenu', role: 'dialog', 'aria-modal': 'true', 'aria-label': '배터리' },
    h('h3', { text: w ? `배터리 ${w.level}%` : '배터리' }),
    h('p', { class: 'batmenu__lead', id: 'batLead', text: !w ? '이 브라우저는 남은 배터리를 앱에 알려 주지 않습니다. 화면 위의 배터리 표시를 보고 켜세요.'
      : w.live ? `지금처럼 쓰면 약 ${fmtDur(mins * 60)} 더 쓸 수 있습니다. ${battNote(w)}.` : '충전 중입니다.' }),
    DIM.on ? item('bmDimOff', 'overview', '절전 화면 끄기', '지도를 다시 계속 보여 줍니다', dimOff)
      : item('bmDim', 'zz', '절전 화면 켜기', '지도를 끄고 검은 바탕에 다음 안내만. 음성은 그대로 나옵니다', () => setDim(true)),
    item('bmPower', 'batt', '충전할 곳', '보조배터리 대여 앱, 휴대폰을 충전하는 곳, 편의점', () => openPower()),
    item('bmAhead', 'route', '앞으로 갈 길 미리 보기', '꺼지기 전에 외우거나 적어 둘 수 있게', openAhead),
    h('p', { class: 'batmenu__tip', text: '화면 밝기를 낮추면 더 오래 갑니다. 안내하는 동안 화면은 켜 두어야 합니다.' }),
    h('div', { class: 'dialog__btns' }, h('button', { class: 'btn', type: 'button', text: '닫기', onclick: close }))));
  box.hidden = false;
  box.onclick = e => { if (e.target === box) close(); };
}

// ── 앞으로 갈 길: 꺼지기 전에 미리(말 — 다음 세 번, 화면 — 여덟 번) ──
// [{ d 앞의 것에서부터 거리(m, 대중교통은 0), t 할 일, sub }]
function aheadList(n, max = 8) {
  const dest = n.dest.label || n.dest.name;
  if (n.tg) {
    const v = n.tg.view();
    // 지하철에서 나갈 출구와 역 안에서 갈아타기도(v7.4)
    return n.it.legs.slice(v.k, v.k + max).map((l, i) => (l.kind === 'walk'
      ? { d: 0, t: `${l.exit && (i || v.phase === 'exit') ? `${l.exit.no}번 출구로 나가 ` : ''}${l.toRide ? walkTarget(l) : dest}까지 ${l.far ? '이동' : '걷기'}`, sub: `약 ${fmtDur(l.time)}` }
      : { d: 0, t: `${l.xfer && (i || v.phase === 'wait') ? `${josa(rideName(l), '으로/로')} 갈아타고` : `${rideName(l)}${l.kind === 'bus' ? ' 버스' : ''} 타고`} ${stName(l, l.to)}에서 내리기`, sub: [stName(l, l.from), wayText(l)].filter(Boolean).join(' · ') }));
  }
  let at = n.lastSt ? n.lastSt.d : 0;
  return n.route.steps.filter(s => s.voice && s.at > at + 5).slice(0, max).map(s => {
    const w = showStep(s), last = s.kind === 'arrive', d = s.at - at;
    at = s.at;
    return { d, t: last ? '도착' : w.title, sub: last ? (n.legs ? legGoal(n).name : dest) : w.sub, last };
  });
}
function aheadSay(n) {
  const L = aheadList(n, 3), dest = n.dest.label || n.dest.name;
  const one = x => (x.d ? `${distWords(x.d)} 가서 ${x.t}${/방면$/.test(x.sub) ? ' ' + x.sub : ''}` : x.t);
  return [L.map(one).join(', 그다음 '), L.some(x => x.last) ? '' : `목적지는 ${dest}`].filter(Boolean).join('. ');
}
function openAhead() {
  const n = S.nav, box = $('#dialog');
  if (!n) return;
  const close = () => { box.hidden = true; box.replaceChildren(); };
  const L = aheadList(n), more = !n.tg && !L.some(x => x.last);
  box.replaceChildren(h('div', { class: 'dialog__box faclist aheadlist', role: 'dialog', 'aria-modal': 'true', 'aria-label': '앞으로 갈 길' },
    h('h3', { text: '앞으로 갈 길' }),
    h('ul', null, ...L.map((x, i) => h('li', { class: 'faclist__row' }, h('span', { class: 'aheadlist__n num', text: String(i + 1) }),
      h('span', { class: 'faclist__txt' }, h('b', { text: (x.d ? `${fmtDistStr(x.d)} 가서 ` : '') + x.t }), x.sub ? h('span', { text: x.sub }) : null)))),
    h('p', { class: 'muted faclist__src', text: `${more ? '그 뒤로도 회전이 더 있습니다. ' : ''}목적지: ${[n.dest.label || n.dest.name, n.dest.addr].filter(Boolean).join(' · ')}` }),
    h('div', { class: 'dialog__btns' }, h('button', { class: 'btn btn--primary', type: 'button', text: '닫기', onclick: close }))));
  box.hidden = false;
  box.onclick = e => { if (e.target === box) close(); };
}

// ── 절전 화면 ── on 절전 중 · show 지금 검은 화면인가(지도를 잠깐 보는 동안은 아님) · auto 배터리가 적어 저절로 켠 것
const DIM = { on: false, auto: false, show: false, t: 0 }, DIM_PEEK = 30e3;
function dimShow(v) {
  if (DIM.show === v) return;
  if (S.nav && S.nav.bat) batCount(S.nav);
  DIM.show = v;
  if (S.nav && S.nav.bat) S.nav.bat.k = v ? 'dim' : 'map';
  if (v) $('#app').dataset.dim = '1'; else delete $('#app').dataset.dim;
  $('#dim').hidden = !v;
  applyTheme();                // 휴대폰 위쪽 막대 색도 검게
  measure();
  MV.pad = guidePad(); MV.sleep(v);
}
function setDim(on, auto = false) {
  clearTimeout(DIM.t);
  DIM.on = !!on; DIM.auto = !!on && auto;
  dimShow(!!on);
  if (S.nav && S.nav.bat) batPill();
}
function dimOff() { setDim(false); if (S.nav && S.nav.bat) S.nav.bat.noDim = true; }      // 손으로 끄면 이번 안내에서는 다시 저절로 켜지 않는다
function dimPeek() {
  if (!DIM.on) return;
  dimShow(false);
  toast('30초 뒤 절전 화면으로 돌아갑니다', 5000, { label: '절전 끄기', fn: dimOff });
  dimBack();
}
function dimBack() { clearTimeout(DIM.t); DIM.t = setTimeout(() => { if (DIM.on && S.nav) dimShow(true); }, window.__dimPeek || DIM_PEEK); }
function initDim() {
  $('#batpill').onclick = openBatMenu;
  $('#dimTap').onclick = dimPeek;
  $('#dimOff').onclick = dimOff;
  // 잠깐 지도를 보는 동안 지도를 만지면 그때부터 다시 30초
  $('#map').addEventListener('pointerdown', () => { if (DIM.on && !DIM.show) dimBack(); }, { passive: true });
}

// ── 이어서 안내 ── 안내 중 25초마다 어디로 가는지 적어 두고, 끝내면 지운다. 폰이 꺼지면 남아 있다
const RESUME_KEY = 'gilnavi.resume.v1', RESUME_MAX = 6 * 3600e3, RESUME_WAIT = 45e3;
function resumePut(o) { try { if (o) localStorage.setItem(RESUME_KEY, JSON.stringify(o)); else localStorage.removeItem(RESUME_KEY); } catch (e) { /* 무시 */ } }
const placeOf = p => ({ ...cleanPlace(p), ...(p.label ? { label: p.label } : {}) });
function resumeRec(n) {
  const f = (n.trip && n.trip.follow) || {};
  return { v: 1, t: Date.now(), dest: placeOf(n.dest), stops: n.stops.slice(n.visited).map(placeOf), kind: n.kind || n.mode,
    lv: BAT.ok && !BAT.charging ? BAT.level : null, rem: Math.round(navRem(n)) || 0, fav: f.favId || null, trip: f.tripId || null, after: (n.trip && n.trip.after) || null };
}
function resumeSave(n) { if (!n || n.sim || n.ended) return; n.resT = Date.now(); resumePut(resumeRec(n)); }
// 안내가 끝남: 지운다. 충전하러 들른 길(after)이었으면 원래 가던 곳을 남긴다
function resumeEnd(n) { const a = n.trip && n.trip.after; resumePut(a ? { ...a, t: Date.now() - RESUME_WAIT } : null); }
function resumeLoad(now = Date.now()) {
  let r = null;
  try { r = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null'); } catch (e) { /* 무시 */ }
  if (!r || r.v !== 1) return null;
  if (r.after) r = { ...r.after, t: r.t };            // 충전하러 가다 꺼졌다 켜졌으면 충전은 된 것 → 원래 가던 곳
  if (!cleanPlace(r.dest) || now - r.t > RESUME_MAX || now - r.t < -60e3) { resumePut(null); return null; }
  if (now - r.t < RESUME_WAIT) return null;           // 방금 적힌 것: 다른 창에서 아직 안내하는 중일 수 있다
  if (S.me && hav([S.me.lon, S.me.lat], [r.dest.lon, r.dest.lat]) < 300) { resumePut(null); return null; }      // 이미 다 왔다
  return r;
}
function resumeGo(r) {
  const fr = r.fav && store.froutes.find(x => x.id === r.fav), tr = r.trip && tripById(r.trip);
  if (fr) followFav(fr);
  else if (tr && hasTrack(tr)) followTrip(tr);
  else startTrip(r.dest, { mode: r.kind, stops: r.stops });
}
function resumeCard() {
  if (S.nav || S.rec) return null;
  const r = resumeLoad();
  if (!r) return null;
  const name = r.dest.label || r.dest.name;
  return h('div', { class: 'resume', id: 'resumeCard' },
    h('button', { class: 'resume__main', type: 'button', id: 'btnResume', onclick: () => resumeGo(r) },
      h('span', { class: 'item__ic', svg: ic(r.lv != null && r.lv <= 10 ? 'batt' : 'nav', 20) }),
      h('span', { class: 'resume__txt' }, h('b', { text: name }),
        h('small', { text: [r.side ? '충전하기 전에 가던 곳' : `${fmtClock(r.t)} 끊김`, !r.side && r.lv != null && r.lv <= 10 ? `배터리 ${r.lv}%` : '', r.rem ? `약 ${fmtDur(r.rem)} 남음` : ''].filter(Boolean).join(' · ') })),
      h('span', { class: 'resume__go', text: '이어서 안내' })),
    h('button', { class: 'icon-btn', type: 'button', id: 'btnResumeX', 'aria-label': '이어서 안내 지우기', svg: ic('close', 18), onclick: () => { resumePut(null); renderSheet(); } }));
}
function initResume() {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') resumeSave(S.nav); });
  addEventListener('pagehide', () => resumeSave(S.nav));
}
