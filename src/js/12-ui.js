// ───────────────────────── 화면: 공통 · 홈 · 검색 · 장소 · 경로 미리보기 ─────────────────────────
const IC = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4.2-4.2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  locate: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  north: '<path d="M12 3.5l5.5 16-5.5-3.4-5.5 3.4z"/>',
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>',
  work: '<rect x="3" y="7.5" width="18" height="12" rx="2"/><path d="M8.5 7.5V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5v2M3 13h18"/>',
  star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  swap: '<path d="M8 4v15M4.5 7.5 8 4l3.5 3.5M16 20V5M12.5 16.5 16 20l3.5-3.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  vol: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  overview: '<path d="M5 19c3-1 3-6 7-7s4-6 7-7"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/>',
  play: '<path d="M7 5v14l12-7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  down: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  up: '<path d="M12 16V5M7 9.5l5-5 5 5M5 20h14"/>',
  spark: '<path d="M12 3.5 13.8 10.2 20.5 12 13.8 13.8 12 20.5 10.2 13.8 3.5 12 10.2 10.2z"/>',
  car: '<path d="M5 16.5V12l2-5h10l2 5v4.5"/><path d="M3.5 16.5h17M6.5 19.5v-3M17.5 19.5v-3"/><circle cx="7.5" cy="13.5" r="1"/><circle cx="16.5" cy="13.5" r="1"/>',
  nav: '<path d="M12 3 19 20l-7-4-7 4z"/>',
  taxi: '<path d="M9.6 7 10.3 4.5h3.4l.7 2.5"/><path d="M5 16.5V12l2-5h10l2 5v4.5"/><path d="M3.5 16.5h17M6.5 19.5v-3M17.5 19.5v-3"/><circle cx="7.5" cy="13.5" r="1"/><circle cx="16.5" cy="13.5" r="1"/>',
  walk: '<circle cx="13.5" cy="4.5" r="2"/><path d="M12.6 8.6 10.4 14l3.1 2.6-1 4.4M10.4 14 8 20.6M12 9.6l-3.2 3M12.6 8.6l2.6 3 3 .9"/>',
  share: '<circle cx="17.5" cy="5.5" r="2.5"/><circle cx="6.5" cy="12" r="2.5"/><circle cx="17.5" cy="18.5" r="2.5"/><path d="m8.7 10.8 6.6-4M8.7 13.2l6.6 4"/>',
  addhome: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M12 8.5v6M9 11.5h6"/>',
  route: '<circle cx="6" cy="18.5" r="2.2"/><circle cx="18" cy="5.5" r="2.2"/><path d="M8.3 18.5H15a3.2 3.2 0 0 0 0-6.4H9a3.2 3.2 0 0 1 0-6.4h6.7"/>',
  chevdown: '<path d="m6 9.5 6 6 6-6"/>',
  cup: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8.5 3.5c-.8 1 .8 2 0 3M12.5 3.5c-.8 1 .8 2 0 3"/>',
  zz: '<path d="M4 9.5h6l-6 7h6"/><path d="M13.5 4.5h6l-6 7h6"/>',
  bike: '<circle cx="5.5" cy="16" r="3.6"/><circle cx="18.5" cy="16" r="3.6"/><path d="M5.5 16 9 9.2h6.2l3.3 6.8M9 9.2l3.4 6.8 2.8-6.8M12.4 16H5.5M15.2 9.2l-1-3h2.8M7.2 6.4h3M9 9.2l-.6-2.8"/>',
  bus: '<rect x="5" y="3.5" width="14" height="14.5" rx="3"/><path d="M5 11.5h14M8.5 21v-3M15.5 21v-3M9 6.5h6"/><circle cx="8.6" cy="14.8" r=".9"/><circle cx="15.4" cy="14.8" r=".9"/>',
  subway: '<rect x="6" y="3" width="12" height="14" rx="3.5"/><path d="M6 10.5h12M9.2 21l1.6-4M14.8 21l-1.6-4"/><circle cx="9.5" cy="13.7" r=".9"/><circle cx="14.5" cy="13.7" r=".9"/>',
  next: '<path d="M6 5.5 13 12l-7 6.5M13 5.5l7 6.5-7 6.5"/>',
  bars: '<path d="M4 6.5h13M4 12h8M4 17.5h16"/>',
  batt: '<rect x="2.5" y="7" width="16.5" height="10" rx="2.6"/><path d="M22 10.7v2.6"/><path d="m11.6 9-2.4 3.4h3.2L10 15.6"/>',
  store: '<path d="M4.5 10v9.5h15V10"/><path d="M3 9.2 5 4.5h14l2 4.7a2.6 2.6 0 0 1-4.5 1 3 3 0 0 1-4.5 0 3 3 0 0 1-4.5 0 2.6 2.6 0 0 1-4.5-1z"/><path d="M9.5 19.5v-5h5v5"/>',
  meal: '<path d="M7.2 3.5v17M4.4 3.5v4.4a2.8 2.8 0 0 0 5.6 0V3.5"/><path d="M17.6 20.5v-7.2h-3V8.6c0-2.9 1.3-4.7 3-5.1z"/>',
  pump: '<path d="M4.8 20.5V5.6A1.6 1.6 0 0 1 6.4 4h5.2A1.6 1.6 0 0 1 13.2 5.6v14.9M3.2 20.5h11.6M7.3 8h3.4"/><path d="M13.2 12h1.5a1.7 1.7 0 0 1 1.7 1.7v2.9a1.7 1.7 0 0 0 3.4 0V9.3l-3-3"/>',
  flame: '<path d="M12.4 3.2c.5 3.7 5.8 5.5 5.8 10.6a6.2 6.2 0 0 1-12.4 0c0-2.3 1.1-3.9 2.4-5.3.2 1.6.9 2.5 1.9 2.9.2-3.1.4-5.9 2.3-8.2z"/>',
  layers: '<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m4 12.6 8 4.2 8-4.2M4 16.4l8 4.2 8-4.2"/>',
};
const ic = (n, size = 22, fill = false) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;

const S = {
  screen: 'home', me: null, gps: 'idle', night: false,
  place: null, pick: null, results: null, searching: false, lastQuery: '',
  homeTab: 'recent', trip: null, nav: null, tripView: null,
  tl: null,              // 주행 기록을 한 지도에 겹쳐 보는 중(v6.2, 13e-triplog)
  searchCtl: null, routeCtl: null, followHome: false,
  tripShow: 0,           // 주행 기록 탭에 보이는 기록 수(더 보기, v6.0)
  rec: null,             // 기록만 하며 달리기 중인 주행(v6.0, 13b-history)
};

// ── 알림·확인 창 ──
let _toastT = 0;
// act: { label, fn } — 알림 오른쪽 단추(예: ‘되돌리기’). 누르면 알림을 닫고 fn
function toast(msg, ms = 2600, act = null) {
  const t = $('#toast');
  t.replaceChildren(h('span', { class: 'toast__msg', text: msg }));
  t.classList.toggle('toast--act', !!act);
  if (act) t.append(h('button', { class: 'toast__act', type: 'button', text: act.label, onclick: () => { clearTimeout(_toastT); t.classList.remove('show'); act.fn(); } }));
  t.classList.add('show');
  clearTimeout(_toastT);
  _toastT = setTimeout(() => t.classList.remove('show'), ms);
}
// alt: 세 번째 단추(누르면 'alt')
function ask(msg, { ok = '확인', cancel = '취소', danger = false, alt = null } = {}) {
  return new Promise(res => {
    const box = $('#dialog');
    const done = v => { box.hidden = true; box.replaceChildren(); res(v); };
    box.replaceChildren(h('div', { class: 'dialog__box', role: 'dialog', 'aria-modal': 'true' },
      h('p', { text: msg }),
      h('div', { class: 'dialog__btns' },
        h('button', { class: 'btn', type: 'button', text: cancel, onclick: () => done(false) }),
        alt ? h('button', { class: 'btn', type: 'button', id: 'dlgAlt', text: alt, onclick: () => done('alt') }) : null,
        h('button', { class: 'btn ' + (danger ? 'btn--danger' : 'btn--primary'), type: 'button', text: ok, onclick: () => done(true) }))));
    box.hidden = false;
    box.onclick = e => { if (e.target === box) done(false); };
    box.querySelector('.btn--primary, .btn--danger').focus();
  });
}
// 저장할 자리가 없어 저장하지 못했다(v7.3, 02-store 의 saveStore 가 부른다). 처음 한 번 알리고, 저장될 때까지 첫 화면에 남긴다
let _saveBad = false;
function saveTrouble(bad) {
  if (bad === _saveBad) return;
  _saveBad = bad;
  if (bad) setTimeout(() => toast('저장할 자리가 없어 방금 바꾼 것을 저장하지 못했습니다', 8000, { label: '방법 보기', fn: saveHelp }), 0);
  else toast('밀린 것까지 저장했습니다');
  if (S.screen === 'home') renderSheet(true);
}
// 다른 앱에서 자리를 비우고 돌아왔을 때(또는 나갈 때) 다시 해 본다
document.addEventListener('visibilitychange', () => { if (_saveBad) saveStore(true); });
const SAVE_HELP = '앱을 닫으면 방금 바꾼 것이 사라집니다. 설정 → 데이터에서 백업 파일을 먼저 저장해 두고, 이 주소를 함께 쓰는 다른 앱의 자막·기록이나 쓰지 않는 즐겨찾는 경로를 지우세요.';
function saveHelp() { ask(`저장할 자리가 없습니다. 브라우저가 이 주소(${typeof location !== 'undefined' ? location.host : ''})에 주는 자리는 5MB쯤이고, 같은 주소의 앱들이 나눠 씁니다. ${SAVE_HELP}`, { ok: '설정 열기' }).then(ok => { if (ok) openSettings(); }); }
function saveAlert() {
  return _saveBad ? h('div', { class: 'alert', role: 'note', id: 'saveBad' }, h('span', { svg: ic('down', 20) }),
    h('div', null, h('b', { text: '저장하지 못하고 있습니다' }), h('p', { text: SAVE_HELP }))) : null;
}
function banner(text) {
  const b = $('#banner');
  if (!text) { b.hidden = true; return; }
  b.textContent = text; b.hidden = false;
}

// ── 화면 전환 ──
// 휴대폰의 ‘뒤로’가 앱을 닫지 않고 앱 안에서 한 단계 돌아가게 방문 기록을 하나 쌓아 둔다(아래 popstate 에서 받는다)
function holdBack() { if (!S.pushed) { try { history.pushState({ nv: 1 }, ''); S.pushed = true; } catch (e) { /* 무시 */ } } }
function go(screen) {
  const prev = S.screen;
  S.screen = screen;
  S.sheetScr = null;          // 화면을 옮기면(같은 화면을 다시 열어도) 목록은 기본 크기로
  $('#app').dataset.screen = screen;
  // 지하철 노선도는 노선도 화면과 거기서 연 장소 카드에서만(다른 화면으로 가면 끈다)
  if (S.subway && screen !== 'subway' && screen !== 'place') { S.subway = false; MV.setSubway(false); }
  if (screen !== 'place') S.placeBack = null;
  if (screen === 'home' && S.trip) dropTrip();      // 첫 화면에는 찾던 길을 남기지 않는다
  if (screen === 'subway') renderSubbar();
  // 찾기에서 떠나면 찾던 것은 그만두고 지난 결과도 잊는다(v7.0): 늦게 온 결과가 지도를 옮기거나, 나중에 연 장소 카드의 ‘뒤로’가 예전 검색으로 가지 않게
  if (screen !== 'place' && screen !== 'search') { MV.setPlaceMark(null); MV.setHits(null); dropSearch(); }
  if (prev === 'trip' && screen !== 'trip') { S.tripView = null; S.tl = null; MV.setLines(null); if (screen !== 'preview') { MV.clearRoutes(); MV.setTripMarks(null, [], null); } }
  if (screen === 'home') { S.pick = null; $('#q').value = ''; $('#q').placeholder = '어디로 갈까요?'; $('#q').blur(); }
  $('#qClear').hidden = !(screen === 'search' || screen === 'place');
  renderSheet();
  if (screen === 'home') renderChips();
  if (screen === 'preview') renderPlan();
  if (prev === 'home' && screen !== 'home') holdBack();
  requestAnimationFrame(measure);
}
function dropSearch() { if (S.searchCtl) S.searchCtl.abort(); S.searchCtl = null; S.searching = false; S.results = null; }
// 경로 화면에서 연 찾기·장소 카드에서 나갈 때: 그 경로 화면으로
function backToTrip() {
  if (!S.trip) return false;
  S.pick = null; go('preview'); fitTrip(S.trip);
  return true;
}
function back() {
  // 작은 창(확인·저장·안내)이 떠 있으면 그것부터 — 창 바깥을 누른 것과 같이 닫는다(v7.0)
  const dlg = $('#dialog');
  if (!dlg.hidden) { if (dlg.onclick) dlg.onclick({ target: dlg }); if (!dlg.hidden) { dlg.hidden = true; dlg.replaceChildren(); } return; }
  if (!$('#overlay').hidden) { closeOverlay(); return; }
  if (S.screen === 'guide') { $('#gEnd').click(); return; }
  if (S.screen === 'place') {
    if (S.placeBack && S.subway) { const pb = S.placeBack; S.placeBack = null; openPlace(pb, { keepView: true }); return; }      // 역 카드 → 그 역을 고른 장소 카드
    if (S.placeFrom === 'preview' && backToTrip()) return;      // 경로 화면에서 연 카드(역·터미널, 경유지, 지도의 내 장소) → 그 경로 화면
    if (S.results || S.searching) { go('search'); if (S.results) MV.setHits(S.results.items); } else if (backToTrip()) return; else if (S.subway) { go('subway'); refreshSub(true); } else go('home');
    return;
  }
  if (S.screen === 'subway') { closeSubway(); return; }
  if (S.screen === 'search') { if (!backToTrip()) go('home'); return; }
  if (S.screen === 'preview') { cancelTrip(); return; }
  if (S.screen === 'trip') {
    if (S.tl && S.tripView) { S.tripView = null; renderSheet(); drawTripLines(); return; }      // 겹쳐 보기에서 연 기록 → 겹쳐 보기로
    S.homeTab = 'trips'; go('home'); return;
  }
}
window.addEventListener('popstate', () => {
  S.pushed = false;
  back();
  if (S.screen !== 'home' || !$('#overlay').hidden) holdBack();
});
// 첫 화면에서 작은 창을 열었을 때도 ‘뒤로’가 앱이 아니라 그 창을 닫게
new MutationObserver(() => { if (!$('#dialog').hidden) holdBack(); }).observe($('#dialog'), { attributes: true, attributeFilter: ['hidden'] });

// 떠 있는 요소 높이를 CSS 변수로(버튼·지도 여백 계산용)
// ── 작은 창(v5.6): 갤럭시 팝업 화면·화면 분할처럼 앱 창이 작으면 안내 화면을 줄인다 ──
// small: 폭 520px·높이 600px 아래 — 안내판·아래 막대를 줄여 지도를 남김 · mini: 높이 300px·폭 260px 아래 — 다음 안내만 창 가득
// 보통 휴대폰 세로(높이 640px 넘음)·가로(폭 520px 넘음) 화면은 그대로. <html data-win> 으로 CSS 가 바꾼다
function winKind(W = innerWidth, H = innerHeight) {
  if (W < 260 || H < 300) return 'mini';
  if (W < 520 && H < 600) return 'small';
  return '';
}
function applyWin() {
  const k = winKind(), root = document.documentElement;
  if ((root.dataset.win || '') === k) return false;
  if (k) root.dataset.win = k; else delete root.dataset.win;
  return true;
}

function measure() {
  if (S.screen === 'guide') fitTime();   // 남은 시간 글자 크기를 먼저 맞추고 높이를 잰다
  const app = $('#app'), sheet = $('#sheet');
  const sh = getComputedStyle(sheet).display === 'none' || innerWidth >= 760 ? 0 : sheet.offsetHeight;
  app.style.setProperty('--sheet-h', sh + 'px');
  app.style.setProperty('--mp-h', ($('#mpanel').offsetHeight || 0) + 'px');
  app.style.setProperty('--gbar-h', ($('#gbar').offsetHeight || 0) + 'px');
  app.style.setProperty('--plan-h', ($('#plan').offsetHeight || 0) + 'px');
}
// 손으로 끌어 목록 크기 바꾸기: 손잡이는 어디서나, 목록 안에서는 맨 위에서 아래로 끌 때(또는 크게가 아닐 때 위로)
// 놓으면 가까운 크기(접기·보통·크게)로 붙고, 빠르게 튕기면 그 방향으로 한 단계
function sheetSnapHeights() {
  const sheet = $('#sheet'), cur = sheet.dataset.size, mh = sheet.style.maxHeight;
  sheet.style.transition = 'none';
  const hs = {};
  for (const k of SHEET_SIZES) { sheet.style.maxHeight = ''; sheet.dataset.size = k; hs[k] = sheet.getBoundingClientRect().height; }
  sheet.dataset.size = cur; sheet.style.maxHeight = mh;
  return hs;
}
function initSheetDrag() {
  const sheet = $('#sheet'), body = $('#sheetBody'), grip = $('#grip');
  let st = null, justDragged = 0;
  const begin = (x, y, fromBody) => { st = { x0: x, y0: y, h0: sheet.getBoundingClientRect().height, active: false, fromBody, pts: [{ y, t: performance.now() }] }; };
  const move = (x, y) => {
    if (!st) return false;
    const dy = y - st.y0, dx = x - st.x0;
    if (!st.active) {
      if (Math.abs(dy) < 8 || Math.abs(dx) > Math.abs(dy)) { if (Math.abs(dx) > 12) st = null; return false; }
      if (st.fromBody && ((dy > 0 && body.scrollTop > 2) || (dy < 0 && sheet.dataset.size === 'full'))) { st = null; return false; }   // 목록 스크롤
      st.active = true; st.hs = sheetSnapHeights();
      sheet.style.transition = 'none';
      $('#app').classList.add('sheet-drag');
    }
    const lo = Math.min(st.hs.min, st.hs.peek, st.hs.full), hi = Math.max(st.hs.min, st.hs.peek, st.hs.full);
    sheet.style.maxHeight = clamp(st.h0 - dy, lo - 12, hi + 12) + 'px';
    st.pts.push({ y, t: performance.now() }); if (st.pts.length > 8) st.pts.shift();
    measure();
    return true;
  };
  const end = () => {
    const was = st; st = null;
    if (!was || !was.active) return;
    justDragged = Date.now();
    const h = sheet.getBoundingClientRect().height;
    const b = was.pts[was.pts.length - 1];
    const a = was.pts.find(p => b.t - p.t <= 150) || was.pts[0];   // 손을 떼기 직전 0.15초의 빠르기
    const v = (b.y - a.y) / Math.max(16, b.t - a.t);              // px/ms, + 아래로
    const order = SHEET_SIZES.map(k => [k, was.hs[k]]).sort((p, q) => p[1] - q[1]);
    let target;
    if (v > 0.35) target = [...order].reverse().find(([, hh]) => hh < h - 4) || order[0];
    else if (v < -0.35) target = order.find(([, hh]) => hh > h + 4) || order[order.length - 1];
    else target = order.reduce((p, q) => (Math.abs(q[1] - h) < Math.abs(p[1] - h) ? q : p));
    sheet.getBoundingClientRect();
    sheet.style.transition = '';
    setSheetSize(target[0]);
    $('#app').classList.remove('sheet-drag');
  };
  const t0 = e => e.touches[0];
  grip.addEventListener('touchstart', e => { if (e.touches.length === 1) begin(t0(e).clientX, t0(e).clientY, false); }, { passive: true });
  body.addEventListener('touchstart', e => { if (e.touches.length === 1) begin(t0(e).clientX, t0(e).clientY, true); }, { passive: true });
  sheet.addEventListener('touchmove', e => { if (st && e.touches.length === 1 && move(t0(e).clientX, t0(e).clientY) && e.cancelable) e.preventDefault(); }, { passive: false });
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
  // PC(마우스): 손잡이를 끌어서
  grip.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0) return; begin(e.clientX, e.clientY, false); try { grip.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ } });
  grip.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && st) move(e.clientX, e.clientY); });
  grip.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') end(); });
  grip.addEventListener('pointercancel', end);
  // 끈 직후의 클릭은 버리고, 접힌 상태에서 목록을 누르면 펼친다
  sheet.addEventListener('click', e => {
    if (Date.now() - justDragged < 350) { e.stopPropagation(); e.preventDefault(); return; }
    if (sheet.dataset.size === 'min' && !grip.contains(e.target)) { e.stopPropagation(); e.preventDefault(); setSheetSize('peek'); }
  }, true);
}

const _ro = new ResizeObserver(() => measure());
_ro.observe(document.body);
['#sheet', '#mpanel', '#gbar', '#plan'].forEach(sel => { const el = document.querySelector(sel); if (el) _ro.observe(el); });

// ── 아래 목록(시트) 크기: min 접기(손잡이와 한 줄) · peek 보통 · full 크게 ──
const SHEET_SIZES = ['min', 'peek', 'full'];
function setSheetSize(size) {
  const sh = $('#sheet');
  sh.style.maxHeight = '';
  sh.dataset.size = size;
  $('#grip').setAttribute('aria-expanded', size === 'min' ? 'false' : 'true');
  if (size === 'min') $('#sheetBody').scrollTop = 0;
  requestAnimationFrame(measure); setTimeout(measure, 300);
}
const SHEET_DEFAULT = { home: 'peek', search: 'full', place: 'peek', preview: 'peek', trip: 'peek', subway: 'peek' };

// keep: 같은 화면을 새 내용으로 다시 그릴 때(경로가 하나씩 더 나올 때) 스크롤 위치를 그대로
function renderSheet(keep = false) {
  const body = $('#sheetBody');
  const scr = S.screen;
  const top = body.scrollTop;
  const put = kids => body.replaceChildren(...kids.filter(Boolean));
  // 주행 기록을 찾는 말을 치는 중(v6.2): 찾는 칸을 새로 만들면 글자판이 닫히므로 그 아래만
  if (scr === 'home' && S.homeTab === 'trips' && $('#tripQ') && document.activeElement === $('#tripQ')) { tripsRefresh(); return; }
  // 화면이 바뀔 때만 기본 크기로. 같은 화면을 다시 그릴 때는 손으로 맞춘 크기를 그대로 둔다
  if (SHEET_DEFAULT[scr] && S.sheetScr !== scr) { S.sheetScr = scr; setSheetSize(SHEET_DEFAULT[scr]); }
  if (scr === 'home') put(homeSheet());
  else if (scr === 'search') put(searchSheet());
  else if (scr === 'place') put(placeSheet());
  else if (scr === 'preview') put([powerNote(), ...previewSheet()]);
  else if (scr === 'trip') put(tripSheet());
  else if (scr === 'subway') put(subwaySheet());
  body.scrollTop = keep === true ? top : 0;
}

// ── 공통 목록 항목 ──
function placeItem(p, { kind = 'pin', onClick, right } = {}) {
  const icName = { home: 'home', work: 'work', fav: 'star', recent: 'clock', pin: 'pin', suggest: 'spark' }[kind] || 'pin';
  const d = S.me ? hav([S.me.lon, S.me.lat], [p.lon, p.lat]) : p.dist;
  return h('li', { class: 'item', tabindex: '0', role: 'button', onclick: onClick, onkeydown: e => { if (e.key === 'Enter') onClick(e); } },
    h('span', { class: 'item__ic item__ic--' + kind, svg: ic(icName, 20, kind === 'fav') }),
    h('span', { class: 'item__txt' },
      h('div', { class: 'item__name', text: p.label || p.name }),
      h('div', { class: 'item__addr', text: [p.cat, p.label ? p.name : '', p.memo, p.addr].filter(Boolean).join(' · ') || ' ' })),
    right || (d != null ? h('span', { class: 'item__dist num', text: fmtDistStr(d) }) : null));
}

// ── 홈 ──
function renderChips() {
  const box = $('#chips');
  const here = S.me;
  const kids = [];
  if (S.rec) {      // 기록만 하며 달리는 중(v6.0): 누르면 끝낼지 묻는다
    kids.push(h('button', { class: 'chip chip--rec', type: 'button', id: 'recChip', 'aria-label': '주행 기록 중 — 눌러서 끝내기',
      onclick: async () => { if (S.rec && await ask('주행 기록을 끝내고 남길까요?', { ok: '끝내기' })) stopFree('user'); } },
      h('span', { class: 'rec-dot', 'aria-hidden': 'true' }), h('span', { class: 'num', id: 'recChipTxt', text: recText() })));
  }
  const low = powerChip();                 // 배터리 20% 아래(v6.4)
  if (low) kids.push(low);
  for (const sg of suggestions(here)) {
    kids.push(h('button', { class: 'chip chip--suggest', type: 'button', title: sg.why, onclick: () => startTrip(sg) }, h('span', { svg: ic('spark', 16, true) }), sg.name));
  }
  const fixed = [['home', '집', store.home], ['work', '회사', store.work]];
  for (const [k, label, p] of fixed) {
    kids.push(h('button', { class: 'chip chip--' + k, type: 'button', onclick: () => p ? startTrip({ ...p, label }) : beginPick(k) },
      h('span', { svg: ic(k, 17) }), p ? label : label + ' 등록'));
  }
  kids.push(fuelChip());                   // 주유소·가스충전소(v6.8)
  // 즐겨찾는 경로: 많이 쓴 것 4개(같으면 나중에 등록한 것 먼저)
  for (const r of [...store.froutes].sort((a, b) => (b.pri ? 1 : 0) - (a.pri ? 1 : 0) || (b.n || 0) - (a.n || 0)).slice(0, 4)) kids.push(h('button', { class: 'chip chip--route' + (r.pri ? ' chip--pri' : ''), type: 'button', title: `${r.pri ? '우선 경로' : '즐겨찾는 경로'}: ${r.from.name || '출발지'} → ${r.dest.name || '도착지'}`, onclick: () => followFav(r) }, h('span', { svg: ic('route', 16) }), r.name));
  for (const f of store.favs.slice(0, 8)) kids.push(h('button', { class: 'chip chip--fav', type: 'button', onclick: () => startTrip(f) }, h('span', { svg: ic('star', 16, true) }), f.name));
  box.replaceChildren(...kids);
}

function homeSheet() {
  const tabs = h('div', { class: 'seg', role: 'tablist' },
    ...[['recent', '최근 목적지'], ['fav', '즐겨찾기'], ['trips', '주행 기록']].map(([k, label]) => h('button', { type: 'button', role: 'tab', id: 'tab-' + k, 'aria-pressed': S.homeTab === k ? 'true' : 'false', text: label, onclick: () => { if (document.activeElement) document.activeElement.blur(); S.homeTab = k; renderSheet(); } })));
  if (S.homeTab === 'trips') return [saveAlert(), resumeCard(), gpsAlert(), installCard(), h('div', { class: 'sec-head' }, tabs), ...tripsTab()];
  const list = h('ul', { class: 'list' });
  const items = S.homeTab === 'recent' ? store.recents : store.favs;
  if (!items.length) {
    list.append(h('li', { class: 'empty', text: S.homeTab === 'recent' ? '아직 다녀온 곳이 없습니다. 위에서 목적지를 검색해 보세요.' : '자주 가는 곳을 즐겨찾기에 넣으면 여기와 지도 위에 표시됩니다. 자주 다니는 길은 경로 화면의 ‘저장’이나 ‘주행 기록’에서 즐겨찾는 경로로 등록하세요.' }));
  } else {
    for (const p of items.slice(0, 20)) list.append(placeItem(p, { kind: S.homeTab === 'recent' ? 'recent' : 'fav', onClick: () => openPlace(p) }));
  }
  const manage = h('div', { class: 'sec-head', style: 'margin-top:8px;flex-wrap:wrap' },
    h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
      h('button', { class: 'btn btn--sm', type: 'button', id: 'btnSaveHere', onclick: () => saveHere() }, h('span', { svg: ic('pin', 16) }), '현재 위치 저장'),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: openPlaces }, h('span', { svg: ic('star', 16) }), '내 장소 관리'),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnPower', onclick: openPower }, h('span', { svg: ic('batt', 16) }), '충전할 곳'),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnCant', onclick: openCanteens }, h('span', { svg: ic('meal', 16) }), '공공 식당')),
    gpsNote());
  return [saveAlert(), resumeCard(), gpsAlert(), installCard(), h('div', { class: 'sec-head' }, tabs), ...(S.homeTab === 'fav' ? froutesSection() : []), list, manage];
}

// 위치를 못 쓰는 이유와 해결 방법(한곳에서 관리)
const APP_URL = 'https://jwlee1209-pixel.github.io/nav/';
const isLocalFile = () => /^(file|content):$/.test(location.protocol);
const GPS_BAD = ['localfile', 'insecure', 'denied', 'off', 'unavail'];
function gpsMsg(kind = 'long') {
  const short = kind === 'short';
  switch (S.gps) {
    case 'localfile': return short ? '파일로 열어 위치를 쓸 수 없습니다' : `내려받은 파일로 연 화면에서는 휴대폰이 위치(GPS)를 막습니다. ${APP_URL} 주소로 여세요.`;
    case 'insecure': return short ? '위치는 https 주소에서만 쓸 수 있습니다' : `위치는 https 주소에서만 쓸 수 있습니다. ${APP_URL} 주소로 여세요.`;
    case 'denied': return short ? '위치 권한이 꺼져 있습니다' : '위치 권한이 꺼져 있습니다. 주소창 왼쪽 아이콘(사이트 정보)에서 위치를 허용하고, 휴대폰 설정 → 애플리케이션 → 사용하는 브라우저 → 권한 → 위치도 허용해 주세요.';
    case 'off': return '이 브라우저는 위치를 지원하지 않습니다';
    case 'unavail': return short ? '위치를 찾을 수 없습니다' : '위치를 찾을 수 없습니다. 휴대폰의 위치(GPS)가 켜져 있는지 확인하세요.';
    case 'wait': return short ? '위치 찾는 중…' : '현재 위치를 찾는 중입니다…';
    default: return '';
  }
}
function gpsNote() {
  const msg = S.gps === 'wait' ? gpsMsg('short') : '';
  return msg ? h('span', { class: 'muted', style: 'font-size:12.5px', text: msg }) : h('span');
}
function gpsAlert() {
  if (!GPS_BAD.includes(S.gps)) return null;
  const openUrl = (S.gps === 'localfile' || S.gps === 'insecure') && location.href.indexOf(APP_URL) !== 0;
  return h('div', { class: 'alert', role: 'note' },
    h('span', { svg: ic('locate', 20) }),
    h('div', null, h('b', { text: gpsMsg('short') }), h('p', { text: gpsMsg('long') }),
      openUrl ? h('a', { class: 'btn btn--sm btn--primary', href: APP_URL, text: '주소로 열기' }) : null));
}

// ── 검색 ──
function beginPick(kind) {
  S.pick = kind;
  const ph = { home: '집 주소나 장소를 검색하세요', work: '회사 주소나 장소를 검색하세요', origin: '출발지를 검색하세요', stop: '경유지를 검색하세요', dest: '도착지를 검색하세요' }[kind] || '어디로 갈까요?';
  S.results = null;
  go('search');
  const q = $('#q');
  q.value = ''; q.placeholder = ph;
  setTimeout(() => q.focus(), 50);
}

function localMatches(q) {
  q = q.trim();
  const all = [];
  if (store.home) all.push({ ...store.home, label: '집', _k: 'home' });
  if (store.work) all.push({ ...store.work, label: '회사', _k: 'work' });
  store.favs.forEach(f => all.push({ ...f, _k: 'fav' }));
  store.recents.forEach(r => all.push({ ...r, _k: 'recent' }));
  const seen = new Set(), out = [];
  for (const p of all) {
    const k = placeKey(p);
    if (seen.has(k)) continue;
    if (q && !matchPlace(p, q)) continue;
    seen.add(k); out.push(p);
  }
  // 이름이나 집·회사가 맞는 곳을 먼저(메모·주소로만 맞은 곳은 뒤로)
  if (q) out.sort((a, b) => (matchPlace({ label: a.label, name: a.name }, q) ? 0 : 1) - (matchPlace({ label: b.label, name: b.name }, q) ? 0 : 1));
  return out.slice(0, q ? 8 : 12);
}

function searchSheet() {
  const q = $('#q').value;
  const out = [];
  if (S.searching) out.push(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), '검색하는 중…'));
  const loc = localMatches(q);
  out.push(...[powerHint(q), cantHint(q), fuelHint(q)].filter(Boolean));
  const done = S.results && !S.searching && q.trim() === S.lastQuery;
  if (done && q.trim() && loc.length) {     // 검색을 눌러도 내 장소(이름·메모)가 맞으면 맨 위에
    out.push(h('div', { class: 'sec-head' }, h('h2', { text: `내 장소 ${loc.length}곳` })));
    const list = h('ul', { class: 'list' });
    loc.forEach(p => list.append(placeItem(p, { kind: p._k, onClick: () => openPlace(p) })));
    out.push(list);
  }
  if (S.results && !S.searching) {
    const r = S.results;
    out.push(h('div', { class: 'sec-head' }, h('h2', { text: r.items.length ? `‘${S.lastQuery}’ ${r.order === 'near' && r.more ? '가까운' : '검색 결과'} ${r.items.length}곳` : `‘${S.lastQuery}’ 검색 결과가 없습니다` })));
    out.push(...hitOrder(r));
    if (r.vwErr) out.push(h('p', { class: 'warnline', text: r.vwErr + ' (설정 → 주소·건물 검색)' }));
    if (r.note) out.push(h('p', { class: 'recline', text: r.note }));
    if (CANT_WORDS.test(S.lastQuery) && r.items.some(p => !cantOf(p))) out.push(h('p', { class: 'recline', id: 'cantAsk', text: CANT_ASK }));      // 목록에 없는 구내식당(v6.5)
    if (!r.items.length) out.push(h('p', { class: 'empty', text: r.errors.length ? '검색 서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.' : `지도 자료(OpenStreetMap)에 없는 곳일 수 있습니다. 지도를 길게 누르면 그 위치를 바로 고를 수 있습니다.${vwKey() ? '' : ' 아파트·건물 이름과 도로명 주소까지 찾으려면 설정 → 주소·건물 검색에서 브이월드 인증키를 넣으세요.'}` }));
    const list = h('ul', { class: 'list' });
    r.items.forEach(p => list.append(placeItem(p, { onClick: () => openPlace(p) })));
    out.push(list);
    if (r.items.length && r.errors.length) out.push(h('p', { class: 'note', text: `${r.errors.join('·')} 검색 서버가 응답하지 않아 일부 결과만 보여 줍니다.` }));
  }
  if (loc.length && !done) {
    out.push(h('div', { class: 'sec-head' }, h('h2', { text: q.trim() ? '내 장소에서 찾음' : '내 장소 · 최근' })));
    const list = h('ul', { class: 'list' });
    loc.forEach(p => list.append(placeItem(p, { kind: p._k, onClick: () => openPlace(p) })));
    out.push(list);
  }
  if (!out.length) out.push(h('p', { class: 'empty', text: '장소 이름이나 주소를 입력하고 검색을 누르세요.' }));
  out.push(h('p', { class: 'note' }, `검색: ${vwKey() ? '브이월드(국토교통부) · ' : ''}Photon(komoot) · Nominatim(OpenStreetMap). 무료 서버라 입력할 때마다가 아니라 검색을 누를 때만 찾습니다.`));
  return out;
}

async function doSearch() {
  const q = $('#q').value.trim();
  if (!q) return;
  const fuel = fuelAsk(q);                 // ‘주유소’·‘LPG’만 적었으면 지도 검색 대신 그 목록을(v6.8)
  if (fuel) { $('#q').blur(); if (S.screen !== 'search') go('search'); openFuel(fuel); return; }
  if (S.searchCtl) S.searchCtl.abort();
  const ctl = S.searchCtl = new AbortController();
  S.searching = true; S.lastQuery = q;
  if (S.screen !== 'search') go('search'); else { if ($('#sheet').dataset.size === 'min') setSheetSize('full'); renderSheet(); }
  // 앱을 켜자마자 찾으면 아직 현재 위치를 모른다 → 3초까지 기다린다. 끝내 모르면 지도 가운데에서 가까운 순(v6.7)
  for (let i = 0; i < 20 && !S.me && S.gps === 'wait' && performance.now() < 30000; i++) { await sleep(150); if (ctl.signal.aborted) return; }
  const near = S.me || (MV.map ? { lat: MV.map.getCenter().lat, lon: MV.map.getCenter().lng } : null), fromMap = !S.me;
  let r;
  try { r = { ...await searchPlaces(q, near, ctl.signal), fromMap }; } catch (e) { r = { items: [], errors: ['검색'] }; }
  if (ctl.signal.aborted) return;            // 그사이 새로 찾았거나 다른 화면으로 갔다
  S.results = r; S.searching = false;
  if (S.screen !== 'search') return;         // 기다리다가 내 장소 카드를 열었으면 지도를 옮기지 않는다(‘뒤로’ 오면 결과가 있다)
  $('#q').blur();
  renderSheet();
  showHits(r);
}
function showHits(r) {
  MV.setHits(r.items);
  const L = r.order === 'near' ? r.view : r.items.slice(0, 8);
  if (L.length) MV.fit(L.map(p => [p.lon, p.lat]), { padding: { top: 120, bottom: innerWidth >= 760 ? 60 : Math.min(innerHeight * 0.55, innerHeight - 260), left: innerWidth >= 760 ? 440 : 40, right: 40 } });
}
// 검색 결과의 차례(v6.7): 처음에는 가까운 순. ‘잘 맞는 순’은 검색 서버가 준 차례 그대로(v6.6 까지의 목록)
function hitOrder(r) {
  if (!r.near || (r.near.length === r.match.length && r.near.every((p, i) => p.lat === r.match[i].lat && p.lon === r.match[i].lon))) return [];
  const box = seg([['near', '가까운 순'], ['match', '잘 맞는 순']], r.order, k => {
    if (S.results !== r || r.order === k) return;
    r.order = k; r.items = r[k];
    renderSheet(); showHits(r);
  }, '검색 결과 차례');
  box.id = 'hitOrder'; box.classList.add('hitorder');
  const say = r.order !== 'near' ? '' : [r.fromMap ? '현재 위치를 몰라 지도 가운데에서 잰 거리입니다.' : '', r.pinned ? '맨 위는 이름이 가장 맞는 곳, 아래는 가까운 순입니다.' : ''].filter(Boolean).join(' ');
  return [box, say ? h('p', { class: 'recline', id: 'hitSay', text: say }) : null].filter(Boolean);
}

// ── 장소 카드 ──
// keepView: 지도를 그대로(역 카드에서 뒤로 돌아올 때)
function openPlace(p, { keepView = false } = {}) {
  if (p.sub == null) S.placeBack = null;            // 새 장소 카드(역 카드가 아니면) — 역 카드에서 돌아올 곳은 없다
  if (S.screen !== 'place') S.placeFrom = S.screen; // ‘뒤로’ 갈 곳
  S.place = p;
  go('place');
  MV.setPlaceMark(p.tap && S.subway ? null : p);    // 노선도에서 누른 곳은 빨간 핀이 이미 있다
  MV.follow = false;
  if (keepView) return;
  // 노선도에서 연 장소(누른 곳·내 장소): 그곳과 가까운 역들이 카드에 가리지 않게
  if (S.subway && p.sub == null) { requestAnimationFrame(() => { measure(); if (S.place === p) subFitAround(p); }); return; }
  // 카드에 가리지 않도록 화면 중심을 살짝 옮긴다(지도 여백 설정은 남기지 않음)
  const offset = innerWidth >= 760 ? [210, 0] : [0, -Math.round((Math.min(innerHeight * 0.45, 360) - 90) / 2)];
  MV.map.easeTo({ center: [p.lon, p.lat], zoom: Math.max(MV.map.getZoom(), 15), offset, duration: 600 });
}

function placeSheet() {
  const p = S.place;
  if (!p) return [];
  const d = S.me ? hav([S.me.lon, S.me.lat], [p.lon, p.lat]) : null;
  const meta = [p.cat, p.addr].filter(Boolean).join(' · ');
  const saved = savedAt(p);
  const ct = cantOf(p);                                                        // 공공 식당 목록에 있는 곳(v6.5): 시간·요금은 아래 칸에
  const memo = [p.memo, saved && saved.place.memo].find(m => m && !(ct && m === cantMemo(ct))) || '';
  const stn = p.sub != null && SUBWAY_DATA.st[p.sub] ? p.sub : null;     // 지하철역(노선도에서 연 곳)
  const sf = stn != null ? stationFrom() : null;                            // 노선도에 핀을 꽂았으면 핀에서 잰다(v4.1)
  const sd = sf ? hav([sf.p.lon, sf.p.lat], [p.lon, p.lat]) : d;
  const out = [
    h('div', { class: 'place__name', text: p.label ? `${p.label} · ${p.name}` : p.name }),
    stn != null ? h('div', { class: 'place__lines' }, lineBadges(stn), h('span', { text: subLinesText(stn) })) : null,
    h('div', { class: 'place__meta' }, stn != null ? '지하철역' : (meta || '주소 정보 없음'), sd != null ? h('span', { class: 'num', text: ` · ${sf ? sf.name + '에서' : '여기서'} ${fmtDistStr(sd)}${stn != null ? ` · 걸어서 약 ${subWalkMin(sd)}분` : ''}` }) : null),
    memo ? h('div', { class: 'place__memo', text: memo }) : null,
  ];
  const acts = h('div', { class: 'place__acts' });
  const pk = S.pick;
  if (pk === 'home' || pk === 'work') {
    acts.append(h('button', { class: 'btn btn--primary', type: 'button', onclick: () => setMyPlace(pk, p) }, h('span', { svg: ic(pk, 20) }), pk === 'home' ? '집으로 등록' : '회사로 등록'));
  } else if (pk === 'origin' && S.trip) {
    acts.append(h('button', { class: 'btn btn--primary', type: 'button', onclick: () => { S.trip.origin = p; S.pick = null; S.results = null; go('preview'); computeRoutes(); } }, '출발지로 설정'));
  } else if (pk === 'stop' && S.trip) {
    acts.append(h('button', { class: 'btn btn--primary', type: 'button', onclick: () => { putStop(p); S.trip.follow = null; S.pick = null; S.results = null; go('preview'); computeRoutes(); } }, h('span', { svg: ic('plus', 20) }), '경유지로 추가'));
  } else {
    acts.append(h('button', { class: 'btn btn--primary', type: 'button', onclick: () => { if (S.trip && pk === 'dest') { S.trip.dest = p; S.trip.follow = null; S.pick = null; S.results = null; go('preview'); computeRoutes(); } else startTrip(p); } }, h('span', { svg: ic('nav', 20, true) }), '여기로 길 안내'));
    // 지하철역·충전할 곳(v6.4, near): 걸어서 가는 길을 바로(3km 안일 때). 핀 기준이면 핀에서 출발
    if ((stn != null || p.near) && !S.trip && sd != null && sd <= SUB_NEAR_M) acts.append(h('button', { class: 'btn', type: 'button', id: 'btnWalkSt', onclick: () => startTrip(p, { mode: 'walk', origin: sf && sf.origin }) }, h('span', { svg: ic('walk', 20) }), '걸어서'));
    if (S.trip && S.trip.stops.length < 3 && pk !== 'dest') acts.append(h('button', { class: 'btn', type: 'button', onclick: () => { putStop(p); S.trip.follow = null; S.results = null; go('preview'); computeRoutes(); } }, '경유지로'));
  }
  const fav = isFav(p);
  acts.append(h('button', { class: 'btn', type: 'button', 'aria-pressed': fav ? 'true' : 'false', 'aria-label': fav ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기',
    onclick: e => { const on = toggleFav(p); e.currentTarget.replaceChildren(h('span', { svg: ic('star', 20, on) }), on ? '저장됨' : '저장'); toast(on ? '즐겨찾기에 넣었습니다' : '즐겨찾기에서 뺐습니다'); refreshPts(); } },
    h('span', { svg: ic('star', 20, fav) }), fav ? '저장됨' : '저장'));
  out.push(acts);
  if (ct) out.push(cantCard(ct));
  if (p.fuel) out.push(fuelCard(p));                  // 주유소·가스충전소(v6.8)
  const bk = bookingKinds(p);                          // 기차역·버스터미널: 공식 예매 앱(v4.5)
  if (bk.length) out.push(bookingBox(bk));
  if (stn != null) out.push(stationTimes(stn));      // 지하철역: 다음 열차(시간표)·실시간은 지도 앱으로(v4.2)
  else if (S.subway && !pk) out.push(placeStations(p));      // 노선도에서 연 장소: 그곳에서 가까운 역(v4.3)
  if (!pk) {
    out.push(h('div', { class: 'place__more' },
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnTaxi', onclick: () => startTrip(p, { mode: 'taxi' }) }, h('span', { svg: ic('taxi', 16) }), '택시'),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnBike', onclick: () => startTrip(p, { mode: 'bike' }) }, h('span', { svg: ic('bike', 16) }), '자전거'),
      saved ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnEditSaved', onclick: () => editSaved(p) }, h('span', { svg: ic('edit', 16) }), '이름·메모') : null,
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: () => setMyPlace('home', p) }, h('span', { svg: ic('home', 16) }), '집으로 등록'),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: () => setMyPlace('work', p) }, h('span', { svg: ic('work', 16) }), '회사로 등록')));
  }
  return out.filter(Boolean);
}

function setMyPlace(kind, p) {
  const c = cleanPlace(p);
  store[kind] = c;
  saveStore();
  refreshPts();
  toast(`${josa(c.name, '을/를')} ${kind === 'home' ? '집으로' : '회사로'} 등록했습니다`);
  S.results = null;
  if (!backToTrip()) go('home');
}

function refreshPts() {
  const pts = [];
  if (store.home) pts.push({ ...store.home, kind: 'home', label: '집' });
  if (store.work) pts.push({ ...store.work, kind: 'work', label: '회사' });
  store.favs.forEach(f => pts.push({ ...f, kind: 'fav' }));
  MV.setPts(pts);
  if (S.screen === 'home') renderChips();
}

// ── 경로 미리보기 ──
function startTrip(dest, opt = {}) {
  if (S.nav) return;
  const mode = ['car', 'walk', 'bike', 'transit', 'taxi'].includes(opt.mode) ? opt.mode : ['walk', 'bike', 'transit', 'taxi'].includes(store.settings.mode) ? store.settings.mode : 'car';
  S.trip = { origin: opt.origin || null, stops: (opt.stops || []).map(cleanPlace).filter(Boolean), dest: cleanPlace(dest) && { ...cleanPlace(dest), label: dest.label }, mode, pref: modePref(mode), routes: [], sel: 0, loading: false, err: '', warn: '', pass: [] };
  S.pick = null; S.results = null;
  go('preview');
  computeRoutes();
}
// 이동 방법을 바꿀 때의 경로 옵션: 차량은 설정의 기본 옵션, 도보·자전거·택시는 추천, 대중교통은 추천(ODsay 순서)
const modePref = m => (m === 'walk' || m === 'bike' || m === 'taxi' ? 'fast' : m === 'transit' ? 'rec' : store.settings.pref);
// 경유지를 쓰지 않는 이동 방법(대중교통·택시·대여소 자전거 — 출발지 → 도착지로만)
const noStops = t => t.mode === 'transit' || t.mode === 'taxi' || isDock(t);
// 아직 경로(대중교통이면 찾은 결과·지도 앱으로 넘기는 칸)가 없는가 — 위치가 들어오면 그때 찾는다
const tripEmpty = t => (t.mode === 'transit' ? !(t.tr && (t.tr.done || t.tr.loading)) : !t.routes.length && !t.loading && !(t.mode === 'bike' && t.bk && t.bk.stop));
function dropTrip() {
  if (S.routeCtl) S.routeCtl.abort();
  S.trip = null;
  MV.clearRoutes();
  MV.setTripMarks(null, [], null);
}
function cancelTrip() { dropTrip(); go('home'); }

function tripPoints() {
  const t = S.trip;
  const o = t.origin || (S.me ? { lat: S.me.lat, lon: S.me.lon, name: '현재 위치' } : null);
  if (!o) return null;
  return [o, ...(noStops(t) ? [] : t.stops), t.dest];
}

// 위쪽 ‘경로 설정’ 칸: 아래 손잡이를 누르거나 위로 밀면 한 줄(출발 → 도착)로 접혀 지도가 넓어진다.
// 접힌 줄을 누르거나 아래로 밀면 다시 펼친다. 접어 둔 것은 기억해 다음 경로 화면도 접힌 채로.
// 가로로 눕힌 휴대폰처럼 낮은 화면에서는 접은 채로 연다(v7.3) — 펼친 칸이 화면 높이를 거의 다 써서 아래 목록의 시간·거리가 보이지 않는다.
// 거기서 펼친 것은 그 경로 화면 동안만(t.planOpen) — 세로 화면에서 정해 둔 것은 바꾸지 않는다
const planLow = () => matchMedia(LANDSCAPE).matches;
const planFolded = () => (planLow() ? !(S.trip && S.trip.planOpen) : !!store.settings.planFold);
function renderPlan() {
  const t = S.trip;
  if (!t) return;
  const box = $('#plan');
  const fold = planFolded();
  box.classList.toggle('plan--mini', fold);
  const grip = h('button', { class: 'plan__grip', type: 'button', id: 'planGrip', title: fold ? '펼치기' : '접기',
    'aria-label': fold ? '경로 설정 펼치기' : '경로 설정 접기(지도를 넓게)', 'aria-expanded': fold ? 'false' : 'true', onclick: () => setPlanFold(!fold) });
  if (fold) {
    const from = t.origin ? t.origin.name : '현재 위치', to = t.dest.label || t.dest.name;
    const sub = t.follow ? [trackWord(t.follow), t.follow.name].filter(Boolean).join(' · ')
      : [`${from}에서`, t.stops.length && !noStops(t) ? `경유 ${t.stops.length}곳` : '', MODE_KO[t.mode] || '차량', t.mode === 'taxi' ? '' : prefLabel(t.mode, t.pref)].filter(Boolean).join(' · ');
    box.replaceChildren(
      h('div', { class: 'plan__row' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': '뒤로', svg: ic('back', 22), onclick: cancelTrip }),
        h('button', { class: 'plan__sum', type: 'button', id: 'planSum', 'aria-label': `경로 설정 펼치기: ${from}에서 ${to}`, onclick: () => setPlanFold(false) },
          h('b', { text: to }), h('small', { text: sub })),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': '경로 설정 펼치기', svg: ic('chevdown', 22), onclick: () => setPlanFold(false) })),
      grip);
    requestAnimationFrame(measure);
    return;
  }
  const swap = () => h('button', { class: 'icon-btn', type: 'button', 'aria-label': '출발지와 도착지 바꾸기', svg: ic('swap', 22), onclick: swapTrip });
  const row = (cls, dot, label, value, onClick, extra) => h('div', { class: 'plan__row' },
    h('span', { class: 'plan__dot ' + cls }, dot),
    h('button', { class: 'plan__field', type: 'button', onclick: onClick }, h('small', { text: label }), value),
    extra || null);
  // 이동 방법 다섯 가지는 제목 줄에 작게 — 화면을 한 줄 더 차지하지 않도록(자리를 내려고 ‘바꾸기’는 도착 줄로, v6.3)
  const modes = h('div', { class: 'modes', role: 'group', 'aria-label': '이동 방법' },
    ...[['car', 'car', '차량'], ['walk', 'walk', '도보'], ['bike', 'bike', '자전거'], ['transit', 'bus', '대중교통'], ['taxi', 'taxi', '택시']].map(([k, icon, label]) => h('button', { type: 'button', id: 'mode-' + k, 'aria-pressed': (t.mode || 'car') === k ? 'true' : 'false',
      onclick: () => { if ((t.mode || 'car') === k) return; t.mode = k; t.pref = modePref(k); renderPlan(); computeRoutes(); } }, h('span', { svg: ic(icon, 16) }), label)));
  const rows = [
    h('div', { class: 'plan__row' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '뒤로', svg: ic('back', 22), onclick: cancelTrip }),
      h('div', { class: 'plan__title', style: 'flex:1;min-width:0;font-weight:800;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', text: '경로 설정' }),
      modes),
    row('', h('i'), '출발', t.origin ? t.origin.name : '현재 위치', () => beginPick('origin'),
      t.origin ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': '출발지를 현재 위치로', svg: ic('locate', 20), onclick: () => { t.origin = null; renderPlan(); computeRoutes(); } }) : null),
    ...(noStops(t) ? [] : t.stops).map((s, i) => row('', h('b', { text: String(i + 1) }), '경유', s.name, () => openPlace(s),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '경유지 빼기', svg: ic('close', 20), onclick: () => { t.stops.splice(i, 1); renderPlan(); computeRoutes(); } }))),
    row('plan__dot--dest', h('i'), '도착', t.dest.label || t.dest.name, () => beginPick('dest'), t.follow ? null : swap()),
  ];
  if (t.follow) {
    // 기록한 길로: 이동 방법·경유지·경로 옵션 대신 ‘기록한 길’ 줄과 보통 길로 바꾸는 단추(즐겨찾는 경로면 그렇게 부른다)
    const w = trackWord(t.follow);
    rows[0].replaceChildren(rows[0].firstChild,
      h('div', { style: 'flex:1;min-width:0;font-weight:800;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', text: `${w}로 안내` }));
    const bar = h('div', { class: 'followbar' },
      h('span', { svg: ic('route', 18) }),
      h('span', { class: 'followbar__txt', text: t.follow.failed ? `${josa(w, '을/를')} 찾지 못했습니다` : (t.follow.name || w) }),
      t.follow.failed ? h('button', { class: 'btn btn--sm', type: 'button', id: 'btnFollowRetry', onclick: () => { t.follow.failed = false; renderPlan(); computeRoutes(); } }, '다시 시도') : null,
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnFollowOff', onclick: () => { t.follow = null; t.pref = t.mode === 'walk' ? 'fast' : store.settings.pref; renderPlan(); computeRoutes(); } }, '보통 길로 찾기'));
    box.replaceChildren(...rows, bar, grip);
    requestAnimationFrame(measure);
    return;
  }
  const tools = h('div', { class: 'plan__tools' },
    t.stops.length < 3 && !noStops(t) ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: () => beginPick('stop') }, h('span', { svg: ic('plus', 16) }), '경유지 추가') : null);
  // 대중교통의 정렬(빠른 순 등)은 받은 결과를 다시 늘어놓기만 한다(ODsay 에 다시 묻지 않음)
  const prefs = h('div', { class: 'prefs', role: 'group', 'aria-label': t.mode === 'transit' ? '대중교통 정렬' : '경로 옵션' },
    ...Object.entries(prefsOf(t.mode)).map(([k, label]) => h('button', { type: 'button', 'aria-pressed': t.pref === k ? 'true' : 'false', text: label, onclick: () => { t.pref = k; renderPlan(); if (t.mode === 'transit') resortTransit(t); else computeRoutes(); } })));
  box.replaceChildren(...rows, tools, ...(t.mode === 'taxi' ? [] : [prefs]), grip);      // 택시는 경로 옵션이 없다(기사가 길을 고른다)
  requestAnimationFrame(measure);
}

function setPlanFold(v) {
  if (planFolded() === v) return;
  if (planLow()) { if (S.trip) S.trip.planOpen = !v; }
  else { store.settings.planFold = v; saveStore(); }
  renderPlan();
  planRefit();
}
// 넓어진(좁아진) 지도 자리에 경로를 다시 맞춘다. 손으로 지도를 옮겨 보던 중이면 그대로 둔다
function planRefit() {
  requestAnimationFrame(() => {
    measure();
    const t = S.trip;
    if (S.screen === 'preview' && t && t.routes.length && !S.mapMoved) fitTrip(t);
  });
}
// 휴대폰을 눕히거나 세웠을 때(창 크기가 바뀔 때): 접고 펴는 것이 달라졌으면 다시 그린다
function planTurn() {
  if (S.screen !== 'preview' || !S.trip || $('#plan').classList.contains('plan--mini') === planFolded()) return;
  renderPlan();
  planRefit();
}
function fitTrip(t) {
  S.mapMoved = false;
  const opt = { keep: (tripPoints() || [t.dest]).map(p => [+p.lon, +p.lat]) };
  if (isDock(t) && t.bk.legs) { const c = t.bk.legs.find(l => l.kind === 'ride').route.coords; opt.keep.push([...c[0], 32], [...c[c.length - 1], 32]); MV.fit(t.bk.legs.flatMap(l => l.route.coords.filter((_, i) => i % 10 === 0).concat([l.route.coords[l.route.coords.length - 1]])), opt); return; }
  if (t.mode === 'transit') { const it = t.tr && t.tr.list[t.tr.sel]; if (it) MV.fit(it.coords.concat([[t.dest.lon, t.dest.lat]]), opt); return; }
  MV.fit(t.routes.flatMap(r => [r.coords[0], ...r.coords.filter((_, i) => i % 20 === 0), r.coords[r.coords.length - 1]]), opt);
}
// 손가락으로: 손잡이를 위로 밀면 접고, 접힌 칸(손잡이 포함)을 아래로 밀면 펼친다. PC 는 손잡이를 마우스로 끈다
function initPlanDrag() {
  const plan = $('#plan');
  let st = null, mouse = null, justDragged = 0;
  const grabbable = el => !!(el.closest('.plan__grip') || (planFolded() && el.closest('.plan__row')));
  plan.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || !grabbable(e.target)) { st = null; return; }
    st = { x0: e.touches[0].clientX, y0: e.touches[0].clientY, dy: 0, active: false };
  }, { passive: true });
  plan.addEventListener('touchmove', e => {
    if (!st || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - st.y0, dx = e.touches[0].clientX - st.x0;
    if (!st.active) {
      if (Math.abs(dy) < 8 || Math.abs(dx) > Math.abs(dy)) { if (Math.abs(dx) > 12) st = null; return; }
      st.active = true;
      plan.style.transition = 'none';
    }
    st.dy = dy;
    // 미는 쪽으로 조금 따라온다(접기는 위로, 펼치기는 아래로만)
    plan.style.transform = `translateY(${planFolded() ? clamp(dy, 0, 60) * 0.4 : clamp(dy, -90, 0) * 0.5}px)`;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  const end = () => {
    const was = st; st = null;
    plan.style.transition = ''; plan.style.transform = '';
    if (!was || !was.active) return;
    justDragged = Date.now();
    if (was.dy < -24) setPlanFold(true); else if (was.dy > 24) setPlanFold(false);
  };
  plan.addEventListener('touchend', end);
  plan.addEventListener('touchcancel', end);
  plan.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0 && e.target.closest('.plan__grip')) mouse = { y0: e.clientY }; });
  addEventListener('pointerup', e => {
    if (!mouse || e.pointerType !== 'mouse') return;
    const dy = e.clientY - mouse.y0; mouse = null;
    if (Math.abs(dy) > 24) { justDragged = Date.now(); setPlanFold(dy < 0); }
  });
  // 끈 직후의 클릭은 버린다(손잡이 누르기로 한 번 더 바뀌지 않게)
  plan.addEventListener('click', e => { if (Date.now() - justDragged < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
}

function swapTrip() {
  const t = S.trip;
  const curOrigin = t.origin || (S.me ? { name: '현재 위치', lat: S.me.lat, lon: S.me.lon } : null);
  if (!curOrigin) { toast('현재 위치를 아직 찾지 못해 바꿀 수 없습니다'); return; }
  const newOrigin = t.dest;
  t.dest = curOrigin;
  t.origin = newOrigin;
  t.stops.reverse();
  renderPlan();
  computeRoutes();
}

async function computeRoutes() {
  const t = S.trip;
  if (!t) return;
  if (S.routeCtl) S.routeCtl.abort();
  if (!t.origin && meOld()) {        // 앱을 오래 뒤에 두었다가 연 것: 새 위치를 잠깐 기다린다(v7.0)
    const ctl = S.routeCtl = new AbortController();
    t.loading = true; t.err = ''; t.routes = [];
    MV.clearRoutes(); renderSheet();
    await freshMe(ctl.signal);
    if (ctl.signal.aborted || S.trip !== t) return;
    t.loading = false;
  }
  t.oldMe = !t.origin && meOld() ? S.me : null;
  // 도보·경유지·기록한 길 따라가기에서는 지나는 곳을 쓰지 않는다
  if (t.pass && t.pass.length && ((t.mode || 'car') !== 'car' || t.stops.length || t.follow)) {
    t.pass = []; t.passErr = '';
    toast(t.stops.length ? '경유지를 넣어 지나는 곳은 지웠습니다' : '지나는 곳은 차량 경로에서만 쓸 수 있어 지웠습니다', 3000);
  }
  t.passBusy = false;
  if (t.mode === 'transit') { computeTransit(t); return; }
  t.tr = null;
  if (t.mode === 'bike') { await computeBike(t); return; }
  t.bk = null;
  const pts = tripPoints();
  passMarks(t);
  if (!pts) {
    t.loading = false; t.routes = [];
    t.err = GPS_BAD.includes(S.gps) ? gpsMsg('long') + ' 지금은 ‘출발’을 눌러 출발지를 직접 고르면 경로를 볼 수 있습니다.' : '현재 위치를 찾는 중입니다. 잠시 뒤 다시 시도하거나 ‘출발’을 눌러 출발지를 직접 고르세요.';
    MV.clearRoutes();
    renderSheet();
    MV.fit([[t.dest.lon, t.dest.lat]]);
    return;
  }
  if (hav([pts[0].lon, pts[0].lat], [t.dest.lon, t.dest.lat]) < 30 && !t.stops.length) {
    t.loading = false; t.routes = []; t.err = '출발지와 도착지가 너무 가깝습니다.';
    renderSheet(); return;
  }
  const ctl = S.routeCtl = new AbortController();
  t.loading = true; t.err = ''; t.warn = ''; t.routes = []; t.favWait = null; t.favMiss = null; t.priWait = null; t.priTried = null;
  MV.clearRoutes();
  renderSheet();
  S.mapMoved = false;
  MV.fit(pts.map(p => [p.lon, p.lat]));
  const walk = t.mode === 'walk';
  const heading = !walk && !t.origin && S.me && Date.now() - S.me.t < 10000 && S.me.speed > 2 && S.me.heading != null ? S.me.heading : null;
  const taxi = t.mode === 'taxi';           // 택시: 차량 길(추천) 하나로 시간·거리·요금(v4.4)
  if (t.follow && !taxi && !t.follow.failed && await computeFollow(t, pts, heading, ctl)) return;
  if (ctl.signal.aborted || S.trip !== t) return;
  const followWarn = t.warn;
  // 우선 경로(v5.9): 이 길(출발지 곁 → 도착지 곁)에 맞는 우선 경로가 있으면 — 경로 옵션이 기본값일 때 — 그 길을 맨 먼저 찾아
  // 바로 보여 주고 고른다(곧바로 안내를 시작해도 된다). 보통 길(추천 3가지)은 이어서 찾아 그 아래에 둔다
  t.priOn = !t.follow && !taxi && pts.length === 2 && t.pref === modePref(t.mode);
  const pit = t.priOn ? favRoutesFor(pts[0], t.dest, t.mode).find(x => x.fav.pri) : null;
  let pri = null;
  if (pit) {
    t.priWait = pit.fav.name; t.priTried = pit.fav.id;
    if (S.screen === 'preview') renderSheet(true);
    try { pri = (await findRoutesAlong(pit.track, { start: pts[0], dest: t.dest, mode: t.mode, heading, signal: ctl.signal, keep: pit.fav.keep })).routes[0] || null; }
    catch (e) { if (ctl.signal.aborted || S.trip !== t) return; t.favMiss = [pit.fav.name]; }
    t.priWait = null;
    if (ctl.signal.aborted || S.trip !== t) return;
    if (pri) {
      Object.assign(pri, { favReq: true, fav: favRef(pit) });
      pri.p = personalize(pri);
      pri.tags = ['fav', 'pri'];
      // 보통 길이 올 때까지는 이 길 하나(후보 t.pool 은 비워 둔다 — 교통을 받아 다시 정리해도 이 길이 지워지지 않게)
      t.pool = null; t.routes = [pri]; t.sel = 0; t.userSel = false; t.info = null; t.engine = 'valhalla';
      if (!walk) attachCams(t.routes);
      if (S.screen === 'preview') renderSheet();
      drawRoutes(t);
      fitTrip(t);
    }
  }
  try {
    const r = await findRoutes(pts, { pref: taxi ? 'fast' : t.pref, mode: walk ? 'walk' : 'car', heading, engine: store.settings.engine, signal: ctl.signal });
    if (ctl.signal.aborted || S.trip !== t) return;
    let all = r.routes;
    // '추천'일 때는 운전하기 쉬운 길도 따로 찾아 함께 비교(차량, Valhalla 만)
    if (!walk && !taxi && t.pref === 'fast' && store.settings.easyPrefer && r.engine === 'valhalla') {
      // 빠른 길에 유료도로·페리가 없으면 쉬운 길도 그것 없이 찾는다(통행료 내며 돌아가는 길이 '쉬운 길'로 나오지 않게)
      const f0 = all.reduce((a, b) => (personalize(b).dur < personalize(a).dur ? b : a));
      const costing = {};
      if (!f0.hasToll) costing.use_tolls = 0;
      if (!f0.hasFerry) costing.use_ferry = 0;
      try {
        const e = await findRoutes(pts, { pref: 'easy', heading, engine: 'valhalla', noFallback: true, signal: ctl.signal, costing });
        e.routes.forEach(x => { x.easyReq = true; });
        all = all.concat(e.routes);
      } catch (err) { if (ctl.signal.aborted) return; }
      if (S.trip !== t) return;
    }
    // 먼저 찾은 우선 경로를 함께 — 보통 길과 정말 같은 길이면(sameFav) 그 길에 ★·우선 표시만(추천 계산은 그대로)
    if (pri) {
      const same = all.find(u => sameFav(u, pri));
      if (same) same.fav = pri.fav; else all = [pri, ...all];
    }
    // 후보(t.pool)는 남겨 둔다 — 지도를 길게 눌러 넣은 곳들을 지나는 길을 더해 다시 정리한다(passRoute)
    const keepSel = pri && t.userSel && t.routes[t.sel] === pri;     // 우선 경로를 보는 동안 손으로 골랐으면 그대로
    t.pool = all; t.routes = []; t.sel = 0; t.userSel = false;
    applyRank(t);
    if (keepSel) t.userSel = true;
    t.warn = [followWarn, r.warn].filter(Boolean).join(' '); t.engine = r.engine;
    if (taxi) t.routes = t.routes.slice(0, 1);
    else if (!walk) attachCams(t.routes);
  } catch (e) {
    if (ctl.signal.aborted || S.trip !== t) return;
    if (pri) {
      // 보통 길은 찾지 못했어도 먼저 찾은 우선 경로로 안내할 수 있다
      t.routes = [pri]; t.sel = 0; t.pool = null;
      t.warn = [followWarn, e.noPath ? '이 조건으로 다른 길은 찾지 못했습니다.' : '경로 서버가 응답하지 않아 다른 길은 찾지 못했습니다.'].filter(Boolean).join(' ');
    } else t.err = e.noPath ? `이 조건으로 ${walk ? '걸어서 ' : ''}갈 수 있는 길을 찾지 못했습니다. 경로 옵션을 바꾸거나 출발·도착 위치를 ${walk ? '길' : '도로'} 가까이로 옮겨 보세요.` : '경로 서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.';
  }
  t.loading = false;
  if (S.screen === 'preview') renderSheet();
  if (t.routes.length) {
    drawRoutes(t);
    if (!pri || !S.mapMoved) fitTrip(t);
    if (!t.follow && !taxi && pts.length === 2 && t.pool) favRoutes(t, pts, heading, ctl);
    if (t.pass && t.pass.length) passRoute(t);    // 남겨 둔 지나는 곳으로 다시(경로 옵션·출발지를 바꿨을 때)
  }
}

// 즐겨찾는 경로가 이 길(출발지 곁 → 도착지 곁)에 맞으면 그 길을 따라가는 경로도 찾아 목록에 넣는다(3가지 다음).
// 보통 경로를 먼저 보여 주고 이어서 하나씩. 이미 있던 길과 같으면 그 길에 ‘★ 이름’만 붙인다
// 목록에 넣는 즐겨찾는 경로 표시(카드의 ‘★ 이름’, 안내 중 벗어나면 이 길로 되돌아가기, 우선 경로)
const favRef = it => ({ id: it.fav.id, name: it.fav.name, track: it.track, keep: it.fav.keep || null, pri: !!it.fav.pri });
async function favRoutes(t, pts, heading, ctl) {
  // 이미 목록에 있는 것(먼저 찾은 우선 경로)과 먼저 찾다 못 찾은 우선 경로는 빼고
  const list = favRoutesFor(pts[0], t.dest, t.mode).filter(x => x.fav.id !== t.priTried && !t.pool.some(u => u.fav && u.fav.id === x.fav.id));
  if (!list.length) return;
  const alive = () => !ctl.signal.aborted && S.trip === t && !S.nav;
  t.favWait = list.map(x => x.fav.name); t.favMiss = t.favMiss || [];
  if (S.screen === 'preview') renderSheet(true);
  for (const it of list) {
    let r = null;
    try { r = (await findRoutesAlong(it.track, { start: pts[0], dest: t.dest, mode: t.mode, heading, signal: ctl.signal, keep: it.fav.keep })).routes[0]; }
    catch (e) { if (!alive()) return; t.favMiss.push(it.fav.name); }
    if (!alive()) return;
    t.favWait.shift();
    if (r) {
      const fav = favRef(it);
      const same = t.pool.find(u => sameFav(u, r));
      if (same) { if (!same.fav) same.fav = fav; }
      else { Object.assign(r, { favReq: true, fav }); t.pool.push(r); }
      applyRank(t);
      if (t.mode !== 'walk') attachCams(t.routes);
    }
    if (S.screen === 'preview') { renderSheet(true); drawRoutes(t); }
  }
  t.favWait = null;
  if (S.screen === 'preview') renderSheet(true);
}

// 후보(t.pool)를 다시 정리해 목록(t.routes)으로. 손으로 고른 경로는 순서가 바뀌어도 그대로 고른 채로
function applyRank(t) {
  const walk = t.mode === 'walk' || t.mode === 'bike';
  const cur = t.routes && t.routes[t.sel];
  const keepId = t.userSel && cur ? cur.id : null;
  const ranked = rankRoutes(t.pool, { pref: t.pref, easyPrefer: !walk && store.settings.easyPrefer, easyMin: store.settings.easyMin, pri: !!t.priOn });
  if (ranked.all) t.pool.splice(0, t.pool.length, ...ranked.all);   // 같은 길은 하나로
  t.routes = ranked.routes; t.info = ranked.info;
  let i = keepId ? t.routes.findIndex(r => r.id === keepId) : -1;
  // 손으로 고른 경로가 다시 정리하며 목록 밖으로 밀렸으면(실시간 교통으로 느려졌을 때 등) 끝에 붙여 고른 채로 둔다
  if (keepId && i < 0) {
    const r = t.pool.find(x => x.id === keepId);
    if (r) { r.tags = [r.fav ? 'fav' : '', r.via ? 'via' : '', t.priOn && r.fav && r.fav.pri ? 'pri' : ''].filter(Boolean); t.routes.push(r); i = t.routes.length - 1; }
  }
  if (i >= 0) t.sel = i; else { t.sel = 0; t.userSel = false; }
  if (walk) t.routes.forEach(x => { x.tags = (x.tags || []).filter(k => k !== 'easy'); });
}
// 실시간 교통을 받은 뒤(v5.0, RT.trip)나 ‘도착 시간에 반영’을 바꾼 뒤: 시간을 다시 계산하고, 달라졌으면 목록을 다시 정리해
// (가장 빠른 길·추천이 바뀔 수 있다 — 손으로 고른 경로는 그대로 고른 채로) 다시 그린다. 달라진 게 없으면 그대로 둔다
function trafficUpdated(t, force = false) {
  if (S.trip !== t || S.nav || !t.routes.length || t.mode === 'transit' || t.mode === 'bike') return;
  const snap = () => ({ sel: t.sel, rs: t.routes.map(r => [r.id, r.p ? r.p.dur : 0, (r.tags || []).join()]) });
  const before = snap();
  if (t.follow || !t.pool || !t.pool.length) t.routes.forEach(r => { r.p = personalize(r); });
  else {
    applyRank(t);
    if (t.mode === 'taxi') t.routes = t.routes.slice(0, 1);
    else if (t.mode !== 'walk') attachCams(t.routes);
  }
  const after = snap();
  const same = before.sel === after.sel && before.rs.length === after.rs.length
    && before.rs.every((x, i) => x[0] === after.rs[i][0] && Math.abs(x[1] - after.rs[i][1]) < 1 && x[2] === after.rs[i][2]);
  if (!force && same) return;
  if (S.screen !== 'preview') return;
  renderSheet(true);
  if (t.follow) { MV.setRoutes(t.routes.concat([{ coords: t.follow.track, ghost: true }]), t.sel); MV.setCams(t.mode === 'walk' ? [] : t.routes[t.sel].cams); RT.preview(t); }
  else drawRoutes(t);
}
function drawRoutes(t) {
  if (t.mode === 'bike') { drawBike(t); return; }
  MV.setRoutes(t.routes, t.sel);
  RT.preview(t);              // 고른 차량 경로를 교통 색으로(v4.9), 후보 경로들의 교통을 받아 도착 시간에(v5.0)
  const plain = t.mode === 'walk' || t.mode === 'taxi';      // 도보·택시: 단속 카메라·휴게소 표시 없음
  MV.setCams(plain ? [] : t.routes[t.sel].cams);
  MV.setFacRoute(plain ? [] : t.routes[t.sel].facs);
}

// ── 지나는 곳(v3.7, v3.8 에서 누른 차례·최적 길로): 지도를 길게 누른 곳들을 누른 차례대로 모두 지나는 길 ──
// 쓸 수 있을 때: 차량·경유지 없음·기록한 길 따라가기 아님·경로가 나온 뒤
//  · 길게 누를 때마다 지나는 곳이 하나씩 늘고, 그곳들을 모두 지나는 길 하나를 찾아 목록 끝에 넣고 고른다(앞서 찾은 것은 바꾼다)
//  · 차례: 누른 차례 그대로(①②③ — 지도와 아래 칸의 번호)
//  · 비용: 지금 고른 경로 옵션 그대로(추천이면 최적 길 = 시간이 가장 짧은 길, 최단거리·무료도로·고속도로 회피는 그 조건)
//  · 곳마다 손가락 오차(지금 축척에서 24px, 40 m ~ 1.5 km) 안에서 가장 큰 길 — 고속도로·자동차전용도로, 없으면 큰길(primary 이상),
//    그것도 없으면 가장 가까운 길 — 의 다음 곳(마지막 곳은 도착지) 쪽(±90°) 차로를 지난다. 진출입로에는 붙이지 않는다.
//    찾은 단계는 기억해 두고, 새로 넣은 곳만 큰길부터 한 단계씩 내려 본다
//  · 아래 목록의 ‘지나는 곳’ 칸: 차례·길 이름, 하나씩 빼기(×), 초기화. 경로 옵션·출발지를 바꾸면 남긴 곳들로 다시 찾는다
//  · 지도의 번호(v5.1)를 누르면 그곳을 뺀다(×와 같음). 뺄 때는 알림에 ‘되돌리기’ — 잘못 눌렀으면 그 자리·차례 그대로 되돌린다
const PASS_MAX = FOLLOW_MAX;      // 출발·도착과 함께 공개 경로 서버의 한 요청 지점 한도(10곳) 안 — v5.7 까지 10곳(9곳부터 늘 찾지 못했다)
function canPass(t) {
  return !!(t && (t.mode || 'car') === 'car' && !t.stops.length && !t.follow && t.pool && t.routes.length && !t.loading);
}
const passName = p => p.name || '고른 곳';
// 지나는 길을 부르는 말: 경로 옵션대로(추천이면 ‘최적 길’)
const passWord = t => `${{ fast: '최적', short: '최단거리', free: '무료도로', nohwy: '고속도로를 피하는' }[t.pref] || '최적'} 길`;
function passMarks(t) { MV.setTripMarks(t.origin, t.stops, t.dest, t.pass || []); }
// 지나는 길은 하나만: 앞서 찾은 것은 목록에서 빼고, 있던 길에 붙인 표시는 떼기만.
// 다만 ‘저장’한 지나는 길(v5.7)은 즐겨찾는 경로로 목록 끝에 ‘★ 이름’으로 남긴다(고른 채였으면 고른 것은 추천 길로)
function dropPassRoute(t) {
  for (const u of (t.pool || []).slice()) {
    if (!u.via) continue;
    u.via = null;
    if (!u.viaReq) continue;
    if (u.fav) { u.viaReq = false; u.favReq = true; if (t.routes && t.routes[t.sel] === u) t.userSel = false; }
    else t.pool.splice(t.pool.indexOf(u), 1);
  }
}
function addPass(t, ll) {
  if (!canPass(t)) return;
  t.pass = t.pass || [];
  if (t.pass.length >= PASS_MAX) { toast(`지나는 곳은 ${PASS_MAX}곳까지 넣을 수 있습니다`, 3000); return; }
  const lat = +ll.lat, lon = +ll.lng;
  t.pass.push({ lat, lon, reach: clamp(24 * MV.mPerPx(lat), 40, 1500), lvl: null, name: '', wait: true });
  passRoute(t);
}
// quiet: 빼고 남은 곳들로 다시 찾을 때 — ‘찾는 중’·‘넣었습니다’ 알림을 내지 않는다(‘뺐습니다 · 되돌리기’ 알림을 가리지 않게, 못 찾으면 알림)
async function passRoute(t, { quiet = false } = {}) {
  const pts = tripPoints();
  if (!pts || pts.length !== 2 || !canPass(t) || !t.pass || !t.pass.length) return;
  if (t.passCtl) t.passCtl.abort();
  const ctl = t.passCtl = new AbortController();
  if (S.routeCtl) S.routeCtl.signal.addEventListener('abort', () => ctl.abort(), { once: true });   // 경로를 다시 찾거나 안내를 시작하면 그만
  const alive = () => !ctl.signal.aborted && S.trip === t && !S.nav;
  const seq = t.pass.slice();          // 누른 차례 그대로
  const n = seq.length, fresh = seq.some(p => p.lvl == null);
  t.passBusy = true; t.passErr = '';
  passMarks(t);
  if (S.screen === 'preview') renderSheet(true);
  if (!quiet) toast(n > 1 ? `${n}곳을 차례대로 지나는 ${passWord(t)}을 찾는 중…` : `그곳을 지나는 ${passWord(t)}을 찾는 중…`, 2500);
  const heading = !t.origin && S.me && Date.now() - S.me.t < 10000 && S.me.speed > 2 && S.me.heading != null ? S.me.heading : null;
  const LV = [{ min_road_class: 'trunk', exclude_ramp: true }, { min_road_class: 'primary', exclude_ramp: true }];
  const loc = (p, i, lvl) => {
    const nx = seq[i + 1] || t.dest;
    const o = { lat: p.lat, lon: p.lon, type: 'through', heading: brg([p.lon, p.lat], [nx.lon, nx.lat]), tol: 90 };
    return lvl < 2 ? { ...o, filter: LV[lvl], cutoff: p.reach } : o;
  };
  // 새로 넣은 곳은 큰길부터 한 단계씩(앞서 넣은 곳은 찾아 둔 단계로). 그래도 없으면 모두 가장 가까운 길로
  // (곳이 늘면 앞서 마지막이던 곳의 갈 방향이 도착지 쪽에서 새 곳 쪽으로 바뀌어 찾아 둔 단계가 안 맞을 수도 있다)
  const tries = (fresh ? [0, 1, 2] : [null]).map(l => seq.map(p => (p.lvl == null ? l : p.lvl)));
  if (seq.some(p => p.lvl != null && p.lvl < 2)) tries.push(seq.map(() => 2));
  try {
    let res = null, lv = null;
    for (const L of tries) {
      try {
        res = await findRoutes([pts[0], ...seq.map((p, i) => loc(p, i, L[i])), t.dest], { pref: t.pref, heading, engine: 'valhalla', noFallback: true, signal: ctl.signal, mode: 'car' });
        lv = L; break;
      } catch (e) { if (!alive()) return; if (!e.noPath) throw e; }   // 그 둘레에 그런 길이 없음 → 한 단계 작은 길로
    }
    if (!alive()) return;
    const r = res && res.routes[0];
    if (!r) throw Object.assign(new Error('no-route'), { noPath: true });
    // 곳마다 곁의 길 이름(손가락 오차 + 50 m, 적어도 400 m 안)
    seq.forEach((p, i) => {
      const near = nearestOnLine(r.coords, [p.lon, p.lat], 0, r.coords.length - 1, r.cum);
      const st = r.steps.filter(s => s.at <= near.along + 1).pop();
      p.name = near.d < Math.max(400, p.reach + 50) ? alongName(st) : '';
      p.lvl = lv[i]; p.wait = false;
    });
    t.passBusy = false;
    dropPassRoute(t);
    // 이미 있던 길과 사실상 같으면 그 길에 표시만(새 카드를 만들지 않는다)
    let target = t.pool.find(u => sameWay(u, r));
    if (!target) { r.viaReq = true; target = r; t.pool.push(r); }
    target.via = { name: n > 1 ? `${n}곳` : passName(seq[0]), n, seq: 1, pts: seq.map(p => ({ lat: p.lat, lon: p.lon, name: p.name })) };
    const shown = t.routes.includes(target);      // 목록에 보이던 길인가(후보에만 있던 길이면 새로 넣은 것과 같다)
    applyRank(t);
    const i = t.routes.indexOf(target);
    if (i >= 0) { t.sel = i; t.userSel = true; }
    attachCams(t.routes);
    passMarks(t);
    if (S.screen === 'preview') {
      renderSheet(true); drawRoutes(t);
      // 목록에서도 그 길과 바로 아래 ‘지나는 곳’ 칸이 보이게
      for (const el of [document.querySelector('.rcard[aria-pressed="true"]'), document.querySelector('.pass')]) if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }
    if (!quiet) {
      const what = n > 1 ? `${n}곳을 차례대로` : josa(passName(seq[0]), '을/를');
      // 처음 넣었을 때 한 번: 번호를 누르면 뺄 수 있다고
      const tip = S.passTip ? '' : '. 지도의 번호를 누르면 뺄 수 있습니다';
      S.passTip = true;
      toast((shown ? `${what} 지나는 ${passWord(t)}은 목록에 있던 길입니다` : `${what} 지나는 ${passWord(t)}을 넣었습니다`) + tip, tip ? 4500 : 3200);
    }
  } catch (e) {
    if (!alive()) return;
    t.passBusy = false;
    if (fresh) {
      // 새로 넣은 곳 때문이다: 그곳을 빼고 앞서 찾은 길을 그대로 둔다
      t.pass = t.pass.filter(p => p.lvl != null);
      toast(!e.noPath ? '경로 서버에 연결하지 못해 지나는 곳을 넣지 못했습니다. 인터넷 연결을 확인하세요.'
        : n > 1 ? '그곳까지 모두 지나는 길을 찾지 못해 넣지 않았습니다. 길 위를 길게 눌러 보세요.' : '그곳을 지나는 길을 찾지 못했습니다. 길 위를 길게 눌러 보세요.', 3500);
    } else {
      // 하나를 빼거나 경로 옵션을 바꿔 다시 찾다가 못 찾음: 곳들은 두고(빼거나 초기화하게) 앞서 찾은 길은 뺀다
      dropPassRoute(t); applyRank(t); attachCams(t.routes);
      t.passErr = e.noPath ? '이 곳들을 모두 지나는 길을 찾지 못했습니다' : '경로 서버에 연결하지 못했습니다';
      toast(t.passErr + '. 지나는 곳을 빼거나 초기화하세요.', 3500);
    }
    passMarks(t);
    if (S.screen === 'preview') { renderSheet(true); drawRoutes(t); }
  }
}
// 초기화: 지나는 곳과 그 길을 모두 지운다(고른 길이 그 길이었으면 추천으로)
function clearPass(t, msg = '지나는 곳을 모두 지웠습니다') {
  if (t.passCtl) t.passCtl.abort();
  t.pass = []; t.passBusy = false; t.passErr = '';
  if (t.pool) { dropPassRoute(t); applyRank(t); attachCams(t.routes); }
  passMarks(t);
  if (S.screen === 'preview') { renderSheet(true); if (t.routes.length) drawRoutes(t); }
  if (msg) toast(msg, 2500);
}
// 하나 빼기(칸의 × · 지도의 번호): 남은 곳들로 조용히 다시 찾고, 알림은 ‘② 청계천로를 뺐습니다 · 되돌리기’ 하나(5초)
const circNum = k => (k >= 1 && k <= 20 ? String.fromCharCode(0x2460 + k - 1) : k + '.');
function removePass(t, p) {
  if (!t.pass || !t.pass.includes(p)) return;
  const i = t.pass.indexOf(p), k = p.wait ? 0 : t.pass.slice(0, i + 1).filter(x => !x.wait).length;   // 지도·칸의 번호
  if (t.pass.length === 1) clearPass(t, null);
  else {
    t.pass = t.pass.filter(x => x !== p);
    if (canPass(t)) passRoute(t, { quiet: true });
    else { passMarks(t); if (S.screen === 'preview') renderSheet(true); }
  }
  toast(`${k ? circNum(k) + ' ' : ''}${josa(passName(p), '을/를')} 뺐습니다`, 5000, { label: '되돌리기', fn: () => undoPass(t, p, i) });
}
// 되돌리기: 뺀 곳을 그 차례에 다시 넣고(찾아 둔 길 단계 그대로) 다시 찾는다
function undoPass(t, p, i) {
  if (S.trip !== t || !canPass(t)) return;
  t.pass = t.pass || [];
  if (t.pass.includes(p) || t.pass.length >= PASS_MAX) return;
  t.pass.splice(Math.min(i, t.pass.length), 0, p);
  passRoute(t);
}
// 아래 목록 위 ‘지나는 곳’ 칸
function passPanel(t) {
  const n = t.pass.length;
  let k = 0;
  const what = t.passBusy ? (n > 1 ? `누른 차례대로 지나는 ${passWord(t)}을 찾는 중…` : `지나는 ${passWord(t)}을 찾는 중…`)
    : t.passErr || (n > 1 ? `누른 차례대로 모두 지나는 ${passWord(t)}` : `그곳을 지나는 ${passWord(t)}`);
  return h('div', { class: 'pass', role: 'group', 'aria-label': '지나는 곳' },
    h('div', { class: 'pass__head' },
      h('b', { text: `지나는 곳 ${n}곳` }),
      h('span', { class: 'pass__what' + (t.passErr ? ' is-err' : ''), 'aria-live': 'polite' }, t.passBusy ? h('span', { class: 'spinner spinner--sm' }) : null, what),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnPassClear', onclick: () => clearPass(t), text: '초기화' })),
    h('div', { class: 'pass__list' }, ...t.pass.map(p => h('span', { class: 'pass__chip' + (p.wait ? ' is-wait' : '') },
      h('span', { class: 'pass__n num', text: p.wait ? '' : String(++k) }),
      h('span', { class: 'pass__name', text: p.wait ? '찾는 중' : passName(p) }),
      h('button', { class: 'pass__x', type: 'button', 'aria-label': `${p.wait ? '찾는 곳' : passName(p)} 빼기`, svg: ic('close', 16), onclick: () => removePass(t, p) })))));
}

function fuelCost(m) { return m / 1000 / Math.max(1, store.settings.fuelEff) * store.settings.fuelPrice; }

// 도보 경로 카드 한 줄: 회전 수와 계단·엘리베이터
function walkLine(r) {
  const n = k => r.steps.filter(s => s.kind === k).length;
  const turns = r.steps.filter(s => ['turn', 'uturn', 'roundabout', 'fork'].includes(s.kind)).length;
  return [`회전 ${turns}번`, n('steps') ? `계단 ${n('steps')}곳` : '', n('elevator') ? `엘리베이터 ${n('elevator')}곳` : '', n('escalator') ? `에스컬레이터 ${n('escalator')}곳` : ''].filter(Boolean).join(' · ');
}

// 경로 카드 표시
const TAG_KO = { rec: ['tag--rec', '추천'], fast: ['tag--fast', '가장 빠름'], easy: ['tag--easy', '운전 쉬움'], pri: ['tag--pri', '우선 경로'] };
function routeTag(r, k, t = null) {
  if (k === 'via') return r.via ? ['tag--via', `${r.via.name} 지나감`] : null;
  if (k === 'fav') return r.fav ? ['tag--fav', `★ ${r.fav.name}`] : null;
  if (k === 'follow') return ['tag--follow', trackWord(t && t.follow)];
  return TAG_KO[k] || null;
}

// 기록한 길·즐겨찾는 경로를 따라가는 경로가 그 길을 얼마나 그대로 지나는지
function followText(r, t = null) {
  const what = r.fav ? '즐겨찾는 경로' : trackWord(t && t.follow);
  const main = r.follow.share >= 0.97 ? `${what} 그대로` : `${what}의 ${Math.round(r.follow.share * 100)}%를 그대로 지남`;
  return r.follow.cut ? `${main} · ${r.follow.cut}곳은 기록한 길로 이음` : main;
}

// 아래 단추 줄의 ‘저장’(v5.7): 고른 경로를 즐겨찾는 경로로. 이미 저장한 길이면 ‘저장됨’(누르면 이름·메모 고치기·지우기)
function saveBtn(t) {
  if (!canSaveRoute(t)) return null;
  const fr = savedFavOf(t, t.routes[t.sel]);
  return h('button', { class: 'btn btn--save', type: 'button', id: 'btnSaveRoute', 'aria-pressed': fr ? 'true' : 'false',
    'aria-label': fr ? `즐겨찾는 경로 ${fr.name}: 이름·메모 고치기, 지우기` : '고른 경로를 즐겨찾는 경로로 저장', title: fr ? `즐겨찾는 경로 ‘${fr.name}’` : '고른 경로 저장',
    onclick: () => saveRouteFav(t) },
  h('span', { class: 'btn--save__ic', svg: ic('star', 22, !!fr) }), h('span', { class: 'btn--save__t', text: fr ? '저장됨' : '저장' }));
}

function previewSheet() {
  const t = S.trip;
  if (!t) return [];
  if (t.mode === 'transit') return transitSheet(t);
  if (t.mode === 'taxi') return taxiSheet(t);
  if (t.mode === 'bike') return bikeSheet(t);
  const out = [];
  const walk = t.mode === 'walk';
  const findWord = () => (walk ? `도보 ${t.pref === 'fast' ? '' : prefLabel('walk', t.pref) + ' '}경로` : `${prefLabel('car', t.pref)} 경로`);
  // 우선 경로(v5.9)를 먼저 보여 준 채 다른 길을 찾는 중이면 큰 표시 대신 목록 아래 한 줄
  const more = t.loading && t.routes.length;
  if (t.loading && !more) out.push(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), t.priWait ? `우선 경로 ‘${t.priWait}’${josa(t.priWait, '을/를').slice(t.priWait.length)} 먼저 찾는 중…` : `${findWord()}를 찾는 중…`));
  if (t.err) out.push(h('p', { class: 'empty', text: t.err }), h('button', { class: 'btn', type: 'button', onclick: computeRoutes, text: '다시 찾기' }));
  if (t.routes.length) {
    const ef = etaFactor();
    const info = t.info;
    // 추천 이유 한 줄
    const top = t.routes[0].tags || [];
    const line = recLine(info, top.includes('pri') && !top.includes('rec'));
    if (line) out.push(h('p', { class: 'recline', text: line }));
    const list = h('div', { class: 'routes', role: 'radiogroup', 'aria-label': '경로 후보' });
    t.routes.forEach((r, i) => {
      const dur = r.p ? r.p.dur : r.duration * (walk ? 1 : ef.k);
      const tags = [];
      (r.tags || []).forEach(k => { const g = routeTag(r, k, t); if (g) tags.push(h('span', { class: 'tag ' + g[0], text: g[1] })); });
      if (r.p && r.p.learnedShare >= 0.2) tags.push(h('span', { class: 'tag tag--me', text: '내 기록 반영' }));
      // 실시간 교통(v5.0): 교통을 안 곳이 앞 60km(짧으면 경로)의 30% 넘으면 — 막혀 1분 넘게 늘었으면 그만큼
      if (!walk && r.p && r.p.tknown >= 0.3 * Math.min(r.distance, 60000)) {
        const dm = Math.round((r.p.tdelta || 0) / 60);
        tags.push(dm >= 1 ? h('span', { class: 'tag tag--jam', text: `막힘 +${dm}분` }) : h('span', { class: 'tag tag--live', text: '실시간 교통' }));
      }
      if (r.hasToll) tags.push(h('span', { class: 'tag tag--toll', text: '유료도로' }));
      if (r.hasHwy) tags.push(h('span', { class: 'tag tag--hwy', text: '고속도로' }));
      if (r.hasFerry) tags.push(h('span', { class: 'tag', text: '페리' }));
      list.append(h('button', { class: 'rcard', type: 'button', role: 'radio', 'aria-pressed': i === t.sel ? 'true' : 'false', 'aria-checked': i === t.sel ? 'true' : 'false',
        dataset: { id: r.id }, onclick: () => selectRoute(i) },
        h('span', { class: 'rcard__radio' }),
        h('span', { class: 'rcard__time num', text: fmtDur(dur) }),
        h('span', { class: 'rcard__eta num', text: fmtClock(Date.now() + dur * 1000) + ' 도착' }),
        h('span', { class: 'rcard__info num' }, fmtDistStr(r.distance),
          walk ? h('span', { text: `· 약 ${Math.round(r.distance / 0.7).toLocaleString('ko-KR')}걸음` })
            : store.settings.showFuel ? h('span', { text: '· 유류비 약 ' + fmtWon(fuelCost(r.distance)) }) : null),
        walk ? h('span', { class: 'rcard__ease num', text: walkLine(r) })
          : r.ease ? h('span', { class: 'rcard__ease num', text: `회전 ${r.ease.turns}번${r.ease.left + r.ease.uturn ? ` (좌회전·유턴 ${r.ease.left + r.ease.uturn})` : ''} · 큰길 ${Math.round((1 - r.ease.smallShare) * 100)}%${r.cams ? ` · 단속 카메라 ${camCount(r.cams)}곳` : ''}` }) : null,
        tags.length ? h('span', { class: 'rcard__tags' }, ...tags) : null,
        r.roads.length ? h('span', { class: 'rcard__via', text: r.roads.join(' · ') + ' 경유' }) : null,
        r.follow ? h('span', { class: 'rcard__follow num', text: followText(r, t) }) : null));
    });
    out.push(list);
    // 지나는 곳 칸: 목록 바로 아래(지나는 길 카드는 목록 끝에 붙으므로 그 카드와 함께 보인다)
    if (t.pass && t.pass.length) out.push(passPanel(t));
    if (more) out.push(h('p', { class: 'favwait', id: 'moreWait', 'aria-live': 'polite' }, h('span', { class: 'spinner spinner--sm' }), `${findWord()}도 찾는 중…`));
    // 즐겨찾는 경로를 이어서 찾는 중·찾지 못함
    if (t.favWait && t.favWait.length) out.push(h('p', { class: 'favwait', 'aria-live': 'polite' }, h('span', { class: 'spinner spinner--sm' }), `즐겨찾는 경로 ‘${t.favWait[0]}’도 찾는 중…`));
    if (t.favMiss && t.favMiss.length && !(t.favWait && t.favWait.length)) out.push(h('p', { class: 'favwait', text: `즐겨찾는 경로 ‘${t.favMiss.join('’·‘')}’${josa(t.favMiss[t.favMiss.length - 1], '을/를').slice(t.favMiss[t.favMiss.length - 1].length)} 따라가는 길은 찾지 못했습니다.` }));
    const notes = [];
    const nRoads = Object.keys(store.roads).length;
    const fr = t.follow && t.routes.find(x => x.follow);
    const fw = trackWord(t.follow);
    if (fr) notes.push(`${fw} 위 ${fr.follow.vias}곳을 지나도록 찾았습니다${fr.follow.join > 300 ? `(지금 위치에서 ${fw}까지 ${fmtDistStr(fr.follow.join)})` : ''}. 공사·통제로 길이 바뀐 곳은 다르게 나올 수 있고, 안내 중 벗어나면 ${fw}로 되돌아가게 다시 찾습니다.`);
    // 기록한 길로 이은 곳(v6.1 지도에 막혀 있거나 없는 길, v6.2 경로 서버가 다르게 가는 곳도)
    const cutR = t.routes.find(x => x.follow && x.follow.cut);
    if (cutR) notes.unshift(`지도에 막혀 있거나 없는 길처럼 경로 서버가 기록대로 가지 못하는 ${cutR.follow.cut}곳(${fmtDistStr(cutR.follow.cutLen)})은 기록한 길을 그대로 이어 안내합니다. 그 구간은 길 이름 없이 꺾이는 곳만 알려 줍니다.`);
    if (fr && fr.follow.share < 0.8) out.push(h('p', { class: 'warnline', text: `${josa(fw, '과/와')} 다른 곳이 있습니다. 지도에 회색으로 보이는 것이 ${fw}입니다.` }));
    if (canPass(t)) notes.push('지도에서 길을 길게 누르면(PC는 오른쪽 클릭) 그곳을 지나는 곳으로 넣습니다. 여러 곳을 누르면 누른 차례대로 모두 지나는 길을 지금 경로 옵션으로(추천이면 최적 길) 찾아 목록에 넣습니다. 넣은 곳은 지도의 번호를 누르면 빠지고(알림의 ‘되돌리기’로 되돌림), ‘초기화’로 모두 지웁니다. 고속도로·큰길 곁을 누르면 그 길을 탑니다. 바꾼 길은 ‘저장’을 누르면 즐겨찾는 경로로 남아 다음에 첫 화면에서 바로 고를 수 있습니다.');
    if (walk && !t.follow) notes.push('걷는 중에는 경로 곁의 다른 길(나란한 산책로·하천길 등)로 가도 경로에서 멀어지지 않으면 그대로 안내하고, 경로까지 점선으로 보여 줍니다. 경로에서 멀어지거나 거꾸로 걸으면 지금 자리에서 새로 찾습니다.');
    else if (!t.follow && !t.stops.length) notes.push('안내 중 길을 벗어나면 고른 경로로 되돌아가게 다시 찾습니다(2.5 km 넘게 벗어났거나 되돌아가는 데 훨씬 오래 걸리면 새 경로).');
    const live = !walk && t.routes.some(r => r.p && r.p.tknown > 0);
    if (walk) notes.push(`걷는 시간은 시속 ${WALK_KMH}km로 계산했습니다. 보도·횡단보도 자료가 없는 곳은 차도 옆으로 안내할 수 있으니 실제 길을 보며 걸으세요.`);
    else {
      if (live) notes.push('도착 시간과 가장 빠른 길에 실시간 교통(국가교통정보센터, 앞 60km)을 반영했습니다 — 곧 지날 곳은 지금 속도로, 먼 곳일수록 평소 속도 쪽으로 계산합니다. 교통을 모르는 곳은 평소 속도입니다.');
      if (ef.n || nRoads) notes.push(`도착 시간은 내 주행 기록으로 보정했습니다${ef.n ? `(전체 ×${ef.k.toFixed(2)}, ${ef.n}회${ef.band ? ', ' + BAND_KO[ef.band] : ''})` : ''}${nRoads ? ` · 도로별 학습 ${nRoads}건` : ''}.`);
      else if (!live) notes.push(store.settings.trafficEta ? '실시간 교통을 아직 받지 못해 평소 속도로 계산했습니다. 막히는 시간에는 실제보다 짧게 나올 수 있습니다. 안내를 받으며 달린 도로는 시간대별 실제 속도를 배워 다음부터 경로 선택과 도착 시간에 반영합니다.'
        : '도착 시간에 실시간 교통을 쓰지 않아(설정 → 실시간 교통에서 켬) 막히는 시간에는 실제보다 짧게 나올 수 있습니다. 안내를 받으며 달린 도로는 시간대별 실제 속도를 배워 다음부터 경로 선택과 도착 시간에 반영합니다.');
    }
    if (t.warn) out.push(h('p', { class: 'warnline', text: t.warn }));
    out.push(h('div', { class: 'go' },
      saveBtn(t),
      h('button', { class: 'btn', type: 'button', onclick: () => startNav(true) }, h('span', { svg: ic('play', 18, true) }), walk ? '모의 걷기' : '모의 주행'),
      h('button', { class: 'btn btn--primary', type: 'button', id: 'btnStart', onclick: () => startNav(false) }, h('span', { svg: ic('nav', 20, true) }), '안내 시작')));
    out.push(h('p', { class: 'note', text: notes.join(' ') + ` 경로: ${ROUTE_ENGINES[t.engine] ? ROUTE_ENGINES[t.engine].label : ''}(FOSSGIS) · OpenStreetMap` }));
  }
  return out;
}

// 경로마다 그 위에 있는 단속 카메라(자료를 아직 못 받았으면 건너뜀)와 휴게소·졸음쉼터·요금소를 붙여 둔다
function attachCams(routes) {
  for (const r of routes) if (!r.facs) r.facs = facsForRoute(r);
  if (!CamDB.ready) return;
  for (const r of routes) if (!r.cams) r.cams = camsForRoute(r, { signal: store.settings.camSignal });
}
const camCount = cams => cams.filter(c => c.t !== 6).length;

function selectRoute(i) {
  const t = S.trip;
  if (t && t.mode === 'transit') { selectTransit(i); return; }
  if (!t || !t.routes[i]) return;
  t.sel = i; t.userSel = true;
  if (t.follow) { MV.setRoutes(t.routes.concat([{ coords: t.follow.track }]), i); MV.setCams(t.routes[i].cams); MV.setFacRoute(t.routes[i].facs); RT.preview(t); }
  else drawRoutes(t);
  $$('.rcard').forEach((b, k) => { b.setAttribute('aria-pressed', k === i ? 'true' : 'false'); b.setAttribute('aria-checked', k === i ? 'true' : 'false'); });
  const sb = $('#btnSaveRoute'), nb = saveBtn(t);     // ‘저장’·‘저장됨’은 고른 경로에 따라
  if (sb && nb) sb.replaceWith(nb);
}

// ── 대중교통(v3.9): ODsay 키가 있으면 이 화면에서 찾고, 없으면 카카오맵·네이버 지도로 넘긴다 ──
// t.tr = { o(출발), all(받은 길), list(정렬한 길), sel, loading, done, err:{kind,msg} }. t.routes 는 비워 둔다(차량·도보 전용)
async function computeTransit(t) {
  if (S.routeCtl) S.routeCtl.abort();
  const o = t.origin || (S.me ? { lat: S.me.lat, lon: S.me.lon, name: '현재 위치' } : null);
  t.routes = []; t.pool = []; t.err = ''; t.warn = ''; t.loading = false;
  const tr = t.tr = { o, all: [], list: [], sel: 0, loading: false, done: false, err: null };
  passMarks(t);
  MV.clearRoutes();
  if (!o) {
    t.err = GPS_BAD.includes(S.gps) ? gpsMsg('long') + ' 지금은 ‘출발’을 눌러 출발지를 직접 고르면 대중교통 길을 볼 수 있습니다.' : '현재 위치를 찾는 중입니다. 잠시 뒤 다시 시도하거나 ‘출발’을 눌러 출발지를 직접 고르세요.';
    renderSheet(); MV.fit([[t.dest.lon, t.dest.lat]]);
    return;
  }
  S.mapMoved = false;
  MV.fit([[o.lon, o.lat], [t.dest.lon, t.dest.lat]]);
  if (hav([o.lon, o.lat], [t.dest.lon, t.dest.lat]) < 30) { t.err = '출발지와 도착지가 너무 가깝습니다.'; tr.done = true; renderSheet(); return; }
  if (!odKey()) { tr.done = true; renderSheet(); return; }       // 키가 없으면 지도 앱으로 넘기는 칸만
  const ctl = S.routeCtl = new AbortController();
  tr.loading = true; t.loading = true;
  renderSheet();
  try {
    tr.all = await findTransit(o, t.dest, { signal: ctl.signal });
    if (ctl.signal.aborted || S.trip !== t || t.tr !== tr) return;
    tr.list = sortTransit(tr.all, t.pref);
  } catch (e) {
    if (ctl.signal.aborted || S.trip !== t || t.tr !== tr) return;
    tr.err = { kind: e.kind || 'other', msg: e.msg || '대중교통 길을 찾지 못했습니다.' };
  }
  tr.loading = false; t.loading = false; tr.done = true;
  if (S.screen === 'preview') renderSheet();
  if (tr.list.length) { drawTransit(t); fitTrip(t); }
}
// 정렬만 바꾸기: 고른 길은 그대로 고른 채로
function resortTransit(t) {
  const tr = t.tr;
  if (!tr || !tr.all.length) return;
  const cur = tr.list[tr.sel];
  tr.list = sortTransit(tr.all, t.pref);
  tr.sel = Math.max(0, tr.list.indexOf(cur));
  if (S.screen === 'preview') { renderSheet(); drawTransit(t); }
}
function drawTransit(t) { const it = t.tr && t.tr.list[t.tr.sel]; MV.clearRoutes(); if (it) MV.setTransit(it); tripWays(t); }      // 걷는 길은 뒤에서 받아 다시 그린다(12h)
function selectTransit(i) {
  const t = S.trip, tr = t && t.tr;
  if (!tr || !tr.list[i]) return;
  tr.sel = i; tr.picked = true;
  drawTransit(t);
  $$('.rcard').forEach((b, k) => { b.setAttribute('aria-pressed', k === i ? 'true' : 'false'); b.setAttribute('aria-checked', k === i ? 'true' : 'false'); });
  drawTrSteps(t);
}

// 구간 띠: 걸리는 시간만큼 넓게(걷기는 회색, 탄 곳은 노선 색에 노선 이름). 그림은 칸이 넉넉할 때만
function legBar(it) {
  const w = l => Math.max(60, l.time), total = it.legs.reduce((a, l) => a + w(l), 0);
  return h('span', { class: 'tbar', 'aria-hidden': 'true' }, ...it.legs.map(l => {
    const min = Math.max(1, Math.round(l.time / 60)), share = w(l) / total;
    if (l.kind === 'walk' && l.far) return h('span', { class: 'tbar__seg tbar__seg--walk tbar__seg--far', style: `flex:${w(l)} 1 0`, title: `이동 ${min}분` }, h('span', { text: '이동' }));
    if (l.kind === 'walk') return h('span', { class: 'tbar__seg tbar__seg--walk', style: `flex:${w(l)} 1 0`, title: `도보 ${min}분` }, share >= 0.12 ? h('span', { svg: ic('walk', 13) }) : null, h('span', { class: 'num', text: String(min) }));
    return h('span', { class: 'tbar__seg', style: `flex:${w(l)} 1 0;--c:${l.lines[0].color}`, title: `${rideName(l)} ${min}분` }, share >= 0.22 ? h('span', { svg: ic(isRail(l) ? 'subway' : 'bus', 13) }) : null, h('span', { text: l.lines[0].name }));
  }));
}
// 걸리는 순서를 말로(화면 낭독기·카드 아래 한 줄)
function legText(it) {
  return it.legs.map(l => (l.kind === 'walk' ? `${l.far ? '이동' : '도보'} ${Math.max(1, Math.round(l.time / 60))}분` : l.inter ? `${rideName(l)} ${fmtDur(l.time)}`
    : `${rideName(l)}${l.kind === 'bus' ? ' 버스' : ''} ${l.n}${rideKo(l).unit}`)).join(', ');
}
function transitCard(it, i, sel, why = '') {
  // 먼 길(v4.7)은 도시간 구간(‘가온역에서 KTX → 나래역’)을, 아니면 처음 탈 것을 적는다
  const x = it.legs.find(l => l.inter), first = it.legs.find(l => l.kind !== 'walk');
  const board = x ? `${stName(x, x.from)}에서 ${rideName(x)} → ${stName(x, x.to)}${x.interval ? ` · 배차 약 ${x.interval}분` : ''}`
    : `${stName(first, first.from)}${first.kind === 'bus' ? ' 정류장' : ''}에서 ${rideName(first)}${first.kind === 'bus' ? ' 버스' : first.way ? ` ${first.way} 방면` : ''}${first.interval ? ` · 배차 약 ${first.interval}분` : ''}`;
  return h('button', { class: 'rcard rcard--tr', type: 'button', role: 'radio', 'aria-pressed': i === sel ? 'true' : 'false', 'aria-checked': i === sel ? 'true' : 'false',
    'aria-label': `${fmtDur(it.time)}, ${legText(it)}`, dataset: { id: it.id }, onclick: () => selectRoute(i) },
    h('span', { class: 'rcard__radio' }),
    h('span', { class: 'rcard__time num', text: fmtDur(it.time) }),
    h('span', { class: 'rcard__eta num', text: fmtClock(Date.now() + it.time * 1000) + ' 도착' }),
    h('span', { class: 'rcard__info num' }, it.fare ? h('span', { text: it.fare.toLocaleString('ko-KR') + '원' }) : null,
      h('span', { text: (it.fare ? '· ' : '') + (it.xfer ? `환승 ${it.xfer}번` : '환승 없음') }), h('span', { text: `· 걷기 ${fmtDistStr(it.walkM)}` })),
    legBar(it),
    why ? h('span', { class: 'rcard__via rcard__via--why', text: why }) : null,
    h('span', { class: 'rcard__via', text: board }),
    it.far ? h('span', { class: 'rcard__via rcard__via--warn', text: '역·터미널까지 가는 대중교통 길은 찾지 못했습니다(‘이동’ — 지하철·버스나 택시로)' }) : null);
}
// 카카오맵·네이버 지도로 넘기기. 안드로이드는 intent(앱이 없으면 카카오맵은 웹, 네이버는 플레이 스토어),
// 아이폰은 카카오맵 웹 주소(앱이 있으면 앱), 네이버 지도 앱 주소(없으면 앱 스토어). 컴퓨터는 카카오맵 웹만
function handoffCard(t, main) {
  const o = t.tr && t.tr.o;
  if (!o) return null;
  const L = transitLinks(o, t.dest, APP_URL);
  const kakao = ENV.android ? L.kakaoIntent : L.kakaoWeb;
  const btns = [h('a', { class: 'btn handoff__kakao', id: 'btnKakao', href: kakao, target: ENV.android ? null : '_blank', rel: 'noopener' }, h('span', { class: 'handoff__dot', 'aria-hidden': 'true' }), '카카오맵')];
  if (ENV.mobile) {
    btns.push(h('button', { class: 'btn handoff__naver', id: 'btnNaver', type: 'button', onclick: () => {
      if (ENV.android) { location.href = L.naverIntent; return; }
      let gone = false;
      const hide = () => { gone = true; };
      document.addEventListener('visibilitychange', hide, { once: true });
      location.href = L.naverApp;
      setTimeout(() => { document.removeEventListener('visibilitychange', hide); if (!gone && document.visibilityState === 'visible') location.href = L.naverStore; }, 1600);
    } }, h('span', { class: 'handoff__dot', 'aria-hidden': 'true' }), '네이버 지도'));
  }
  return h('div', { class: 'handoff' + (main ? ' handoff--main' : '') },
    h('div', { class: 'handoff__txt' },
      h('b', { text: main ? '대중교통 길은 지도 앱에서 봅니다' : '실시간 도착 정보는 지도 앱에서' }),
      h('span', { text: main ? `${o.name || '출발지'}에서 ${t.dest.label || t.dest.name}까지 그대로 넘겨 버스·지하철 길과 도착 예정 시간을 봅니다.` : '같은 출발·도착으로 버스·지하철 도착 예정 시간과 다른 길을 봅니다.' })),
    h('div', { class: 'handoff__btns' }, ...btns));
}
// ── 택시(v4.4): 차량 길 하나로 걸리는 시간·도착 시각·거리·어림 요금, 카카오 T·우버로 부르기 ──
function taxiSheet(t) {
  const out = [];
  if (t.stops.length) out.push(h('p', { class: 'warnline', style: 'margin:0 2px 10px', text: `택시는 경유지 ${t.stops.length}곳을 빼고 출발지에서 도착지로 부릅니다.` }));
  if (t.loading) out.push(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), '택시로 가는 길을 찾는 중…'));
  if (t.err) out.push(h('p', { class: 'empty', text: t.err }), h('button', { class: 'btn', type: 'button', onclick: computeRoutes, text: '다시 찾기' }));
  const r = t.routes[0], o = t.origin || (S.me ? { lat: S.me.lat, lon: S.me.lon, name: '현재 위치' } : null);
  const dur = r ? (r.p ? r.p.dur : r.duration * etaFactor().k) : 0, fare = r ? taxiFare(r.distance) : null;
  const L = taxiLinks(o, t.dest, { here: !t.origin });
  const called = () => addRecent(t.dest);      // 부른 곳은 최근 목적지에
  const dot = cls => h('span', { class: 'taxicard__dot ' + cls, 'aria-hidden': 'true' });
  const kakao = ENV.android ? h('a', { class: 'btn btn--primary', id: 'btnKakaoT', href: L.kakaoIntent, onclick: called }, dot('taxicard__dot--k'), '카카오 T로 부르기')
    : ENV.mobile ? h('button', { class: 'btn btn--primary', type: 'button', id: 'btnKakaoT', onclick: () => { called(); openAppOrStore(L.kakaoApp, L.kakaoStore); } }, dot('taxicard__dot--k'), '카카오 T로 부르기')
    : h('button', { class: 'btn btn--primary', type: 'button', id: 'btnKakaoT', disabled: true, title: '카카오 T 는 휴대폰 앱에서 부릅니다' }, dot('taxicard__dot--k'), '카카오 T(휴대폰)');
  const uber = h('a', { class: 'btn', id: 'btnUber', href: L.uber, target: '_blank', rel: 'noopener', onclick: called }, dot('taxicard__dot--u'), '우버');
  out.push(h('section', { class: 'taxicard', 'aria-label': '택시' },
    h('div', { class: 'taxicard__top' },
      h('span', { class: 'taxicard__ic', svg: ic('taxi', 26) }),
      h('div', { class: 'taxicard__sum' },
        h('b', { class: 'num', id: 'taxiTime', text: r ? fmtDur(dur) : '—' }),
        h('span', { class: 'num', text: r ? `${fmtClock(Date.now() + dur * 1000)} 도착 · ${fmtDistStr(r.distance)}` : '' })),
      h('div', { class: 'taxicard__fare' },
        h('small', { text: '예상 요금' }),
        h('b', { class: 'num', id: 'taxiFare', text: fare ? fmtWon(fare.won) + '~' : '—' }),
        fare && fare.night ? h('small', { class: 'taxicard__night', text: `심야 할증 ${fare.night}%` }) : null)),
    h('div', { class: 'taxicard__btns' }, kakao, uber),
    h('p', { class: 'taxicard__route', text: `${o ? o.name : '현재 위치'} → ${t.dest.label || t.dest.name}` })));
  out.push(h('p', { class: 'note', text: `카카오 T·우버 앱에 출발지·도착지를 넣어 택시 부르기 화면을 엽니다(앱이 없으면 설치 화면${ENV.mobile ? '' : ' — 카카오 T 는 휴대폰에서만'}). 요금은 서울 중형 택시 요금(기본 4,800원·131m마다 100원, 밤 10시~새벽 4시 할증)으로 거리만 어림했습니다. 막히면 시간 요금(30초마다 100원)·통행료가 더 붙고, 다른 도시는 요금이 다릅니다. 정확한 요금은 택시 앱에서 보세요.` }));
  return out;
}
// 앱 주소로 열고, 1.6초 안에 앱으로 넘어가지 않으면(앱이 없으면) 스토어로(아이폰)
function openAppOrStore(app, store) {
  let gone = false;
  const hide = () => { gone = true; };
  document.addEventListener('visibilitychange', hide, { once: true });
  location.href = app;
  setTimeout(() => { document.removeEventListener('visibilitychange', hide); if (!gone && document.visibilityState === 'visible') location.href = store; }, 1600);
}
function transitSheet(t) {
  const tr = t.tr, out = [];
  if (t.err) out.push(h('p', { class: 'empty', text: t.err }));
  if (!tr) return out;
  if (t.stops.length) out.push(h('p', { class: 'warnline', style: 'margin:0 2px 10px', text: `대중교통은 경유지 ${t.stops.length}곳을 빼고 출발지에서 도착지로 찾습니다.` }));
  const key = !!odKey();
  if (!key && tr.done && !t.err) out.push(handoffCard(t, true));
  if (tr.loading) out.push(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), '대중교통 길을 찾는 중…'));
  if (tr.err) {
    out.push(h('p', { class: 'empty', text: tr.err.msg }));
    out.push(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:0 2px 12px' },
      tr.err.kind === 'near' ? h('button', { class: 'btn btn--primary', type: 'button', id: 'btnTrWalk', onclick: () => { t.mode = 'walk'; t.pref = 'fast'; renderPlan(); computeRoutes(); } }, h('span', { svg: ic('walk', 18) }), '도보로 찾기')
        : h('button', { class: 'btn', type: 'button', onclick: computeRoutes, text: '다시 찾기' }),
      tr.err.kind === 'key' || tr.err.kind === 'net' ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: openTransitKey, text: '키 확인하기' }) : null));
  }
  const far = intercityCard(t);        // 먼 길: 기차·고속버스·시외버스(곁의 역·터미널, 공식 예매 앱 — v4.5)
  if (far) out.push(far);
  if (tr.list.length) {
    const why = whyFirst(tr.list, t.pref);
    if (lateTransit()) out.push(h('p', { class: 'warnline', id: 'trLate', style: 'margin:0 2px 10px', text: '막차가 끊겼거나 첫차 전일 수 있는 시간입니다. 찾은 길은 운행 시각을 따지지 않으니 지도 앱에서 막차·첫차를 확인하세요.' }));
    out.push(h('div', { class: 'routes', role: 'radiogroup', 'aria-label': '대중교통 경로 후보' }, ...tr.list.flatMap((it, i) => [transitCard(it, i, tr.sel, i ? '' : why), i === tr.sel ? trStepList(it) : null])));
  }
  if (key && tr.done && !tr.loading && !t.err) out.push(handoffCard(t, false));
  if (tr.list.length) {
    out.push(h('div', { class: 'go' },
      h('button', { class: 'btn', type: 'button', onclick: () => startNav(true) }, h('span', { svg: ic('play', 18, true) }), '모의 이동'),
      h('button', { class: 'btn btn--primary', type: 'button', id: 'btnStart', onclick: () => startNav(false) }, h('span', { svg: ic('nav', 20, true) }), '안내 시작')));
  }
  if (tr.done && !t.err && key) out.push(h('p', { class: 'note', text: `걸리는 시간에는 기다리는 시간(배차 간격의 절반쯤)과 지하철을 갈아타러 걷는 시간을 어림해 넣었습니다. ‘추천’은 갈아타기가 적은 길이 먼저이고, 한 번 더 갈아타는 길은 ${XFER_MIN}분 이상 빠를 때만 앞에 놓습니다. 안내 중에는 탈 곳·내릴 역·나갈 출구를 알려 주고 걷는 구간은 회전까지 안내합니다. 위치가 잡히지 않는 지하철 안에서는 걸린 시간으로 짐작합니다. 요금은 교통카드 기준 어른 요금입니다. 대중교통 길: ODsay · 지하철 환승 거리: 서울교통공사(공공데이터포털) · 걷는 길: OpenStreetMap.`
    + (tr.list.some(it => it.legs.some(l => l.quick)) ? ' ‘빠른 하차 3-2’는 앞에서 3번째 칸 2번째 문에서 타면 나갈 출구에 가까운 계단 앞에 내린다는 뜻입니다. 계단 자리는 서울교통공사·국가철도공단 자료이고, 어느 계단이 그 출구에 가까운지는 출구 위치로 어림합니다.' : '')
    + (tr.list.some(it => it.inter) ? ' 먼 길은 역·터미널까지 가는 길과 내려서 가는 길을 따로 찾아 이었습니다. 열차·버스 출발 시각에 따라 더 걸릴 수 있습니다.' : '') }));
  if (tr.done && !t.err && !key) out.push(h('div', { class: 'keyline' },
    h('p', { class: 'note', style: 'margin:0', text: '설정 → 대중교통에 ODsay 키(무료 체험)를 넣으면 이 화면에서 바로 버스·지하철 길을 찾고, 안내 중에 탈 곳·내릴 곳·나갈 출구를 알려 줍니다.' }),
    h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnTrKey', onclick: openTransitKey, text: 'ODsay 키 넣기' })));
  return out;
}
