// ───────────────────────── 위치 · 길 안내 진행 · 설정 ─────────────────────────
const GPS = {
  id: null,
  tell: false,       // ‘내 위치’를 눌러 다시 청한 것 — 이번에도 안 되면 까닭을 알린다
  start() {
    if (!('geolocation' in navigator)) { S.gps = 'off'; return; }
    if (window.isSecureContext === false) { S.gps = 'insecure'; return; }
    S.gps = 'wait';
    try {
      if (this.id != null) navigator.geolocation.clearWatch(this.id);
      this.id = navigator.geolocation.watchPosition(onPos, onPosErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 25000 });
    } catch (e) { S.gps = 'off'; }
  },
  // 지금 위치를 한 번 더 청한다
  ask() { try { navigator.geolocation.getCurrentPosition(onPos, () => {}, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }); } catch (e) { /* 없으면 기다린다 */ } },
};
// ── 예전 위치(v7.0) ── 앱을 뒤에 두면 위치가 오지 않아, 몇 시간 뒤에 다시 열면 S.me 는 마지막으로 보던 자리다.
// 다시 열 때 새로 청하고, 길을 찾기 전에 3초까지 기다린다. 그래도 안 오면 아는 자리로 찾아 두고(t.oldMe), 새 위치가 오면 거기서 다시 찾는다
const ME_OLD = 60e3;
const meOld = () => !!S.me && Date.now() - S.me.t > ME_OLD;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && meOld()) GPS.ask(); });
async function freshMe(signal) {
  GPS.ask();
  for (let i = 0; i < 20 && meOld() && !signal.aborted; i++) await sleep(150);
}

function onPos(pos) {
  const c = pos.coords;
  const fix = { lon: c.longitude, lat: c.latitude, acc: c.accuracy || 30, speed: c.speed, heading: c.heading, t: Date.now() };
  const first = !S.me;
  S.me = fix;
  GPS.tell = false;
  if (S.gps !== 'ok') { S.gps = 'ok'; if (S.screen === 'home') renderSheet(); }
  if (first) { applyTheme(); if (S.screen === 'home') renderChips(); }
  if (S.rec) freeFix(fix);            // 기록만 하며 달리기(v6.0)
  if (S.nav && !S.nav.sim) { navFix(fix); return; }
  if (S.nav) return;
  const moving = fix.speed > 1.5 && fix.heading != null && isFinite(fix.heading);
  MV.moveVeh([fix.lon, fix.lat], moving ? fix.heading : null, { dur: 900, arrow: moving });
  MV.setAccuracy(fix);
  if (first && S.screen === 'home') { S.followHome = true; MV.follow = true; MV.map.easeTo({ center: [fix.lon, fix.lat], zoom: Math.max(MV.map.getZoom(), 15), duration: 900 }); }
  $('#btnLocate').setAttribute('aria-pressed', MV.follow && !MV.guideCam ? 'true' : 'false');
  if (S.trip && !S.trip.origin && S.screen === 'preview') {
    const was = S.trip.oldMe; S.trip.oldMe = null;
    if (tripEmpty(S.trip)) computeRoutes();
    else if (was && hav([was.lon, was.lat], [fix.lon, fix.lat]) > Math.max(100, fix.acc)) { toast('새로 잡힌 현재 위치에서 길을 다시 찾습니다'); computeRoutes(); }
  }
  if (S.subway) refreshSub();     // 지하철 노선도: 가까운 역·거리를 내 위치에 맞춰
}
function onPosErr(err) {
  if (err.code === 1) S.gps = isLocalFile() ? 'localfile' : 'denied';
  else if (err.code === 2) S.gps = 'unavail';
  else return;  // 시간 초과: 계속 기다림
  if (GPS.tell) { GPS.tell = false; toast(gpsMsg('long'), 4500); }
  if (S.screen === 'home') renderSheet();
  if (S.screen === 'preview' && S.trip && !S.trip.origin && (S.trip.mode === 'transit' ? tripEmpty(S.trip) : !S.trip.routes.length)) computeRoutes();
  if (S.nav && !S.nav.sim) banner(gpsMsg('short') || 'GPS 신호를 찾는 중…');
}

// ── 주간/야간 ──
function applyTheme() {
  const st = store.settings.theme;
  let mode = st;
  if (st === 'auto') {
    const at = S.me || (MV.map ? { lat: MV.map.getCenter().lat, lon: MV.map.getCenter().lng } : { lat: 37.57, lon: 126.98 });
    S.night = isNightAt(new Date(), at.lat, at.lon, S.night);
    mode = S.night ? 'night' : 'day';
  }
  document.documentElement.dataset.mode = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = DIM.show ? '#000000' : mode === 'night' ? '#0F151C' : '#0B5CAD';
  if (MV.map) MV.setTheme(mode);
  applyGuideText();   // 설정을 불러오거나 초기화할 때도 함께
  return mode;
}

// ── 안내 글자 크기(보통·크게·아주 크게): 크기는 CSS(--gs) 가 정하고, 바뀌면 안내 칸 높이·지도 여백을 다시 잰다 ──
const GUIDE_TEXT = ['m', 'l', 'xl'];
function applyGuideText() {
  const g = GUIDE_TEXT.includes(store.settings.guideText) ? store.settings.guideText : DEFAULT_SETTINGS.guideText, root = document.documentElement;
  if (root.dataset.gtext === g) return;
  root.dataset.gtext = g;
  if (S.nav) { measure(); MV.pad = guidePad(); MV.padDirty = true; }
}

// ── 화면 꺼짐 방지 ──
const Wake = {
  lock: null,
  async on() {
    if (!store.settings.wakeLock || !('wakeLock' in navigator) || this.lock) return;
    try { this.lock = await navigator.wakeLock.request('screen'); this.lock.addEventListener('release', () => { this.lock = null; }); } catch (e) { /* 거부되면 무시 */ }
  },
  off() { try { if (this.lock) this.lock.release(); } catch (e) { /* 무시 */ } this.lock = null; },
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (S.nav || S.rec)) Wake.on(); });

// ── 길 안내 시작/진행/종료 ──
// 안내 중에는 전체 화면으로(브라우저 주소창·상태 표시줄을 숨겨 지도를 넓게)
function enterFull() {
  const el = document.documentElement;
  // 작은 창(팝업 화면·화면 분할)에서는 전체 화면을 청하지 않는다(창이 화면 가득 커지거나 거절된다)
  if (!store.settings.fullscreen || document.fullscreenElement || !el.requestFullscreen || el.dataset.win) return;
  try { el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch (e) { /* 지원하지 않으면 그대로 */ }
}
function exitFull() {
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}
document.addEventListener('fullscreenchange', () => setTimeout(() => { measure(); if (S.nav) { MV.pad = guidePad(); MV.padDirty = true; } }, 250));

async function startNav(sim) {
  const t = S.trip;
  if (t && t.mode === 'transit') { startTransitNav(sim); return; }     // 대중교통 안내(13d-transit)
  if (!t || !t.routes.length) return;
  Voice.unlock();   // 휴대폰은 누른 순간에 음성을 깨워 둬야 한다(아래 확인 창보다 먼저)
  enterFull();      // 전체 화면도 누른 순간에만 허용된다
  if (!sim && t.origin) {
    const ok = await ask('실제 안내는 현재 위치에서 출발합니다. 현재 위치 기준으로 경로를 다시 찾을까요?', { ok: '다시 찾기' });
    if (!ok) { exitFull(); return; }
    const was = t.bk && t.bk.kind;
    t.origin = null; renderPlan(); await computeRoutes();
    if (!t.routes.length) return;
    if (t.mode === 'bike' && t.bk.kind !== was) { exitFull(); return; }      // 지금 자리에서는 대여소 자전거로 갈 수 없음(v6.3): 까닭이 적힌 화면을 먼저 보인다
  }
  if (!sim && !S.me) { exitFull(); toast(GPS_BAD.includes(S.gps) ? gpsMsg('long') + ' 모의 주행은 쓸 수 있습니다.' : '현재 위치를 찾는 중입니다. 잠시 뒤 다시 눌러 주세요.', 4500); return; }
  const legs = bikeLegsOf(t);           // 대여소 자전거(v6.3): 걷기 → 자전거 → 걷기. 그 밖에는 null
  const route = legs ? legs[0].route : t.routes[t.sel], mode = legs ? legs[0].mode : t.mode || 'car', sum = legs ? legsSum(legs) : null;
  if (S.routeCtl) S.routeCtl.abort();   // 아직 찾는 중이던 ‘지나는 길’ 요청은 그만
  if (!sim) {
    if (S.rec) stopFree('nav');         // 기록만 하며 달리던 길은 여기까지 한 건으로
    const done = recoverLive(true);     // 끝내지 못한 지난 주행이 남아 있으면 먼저 기록(v6.0)
    if (done) nameTripEnds(done);
  }
  const ef = etaFactor();
  S.nav = {
    sim, route, trip: t, dest: t.dest, stops: legs ? [] : t.stops.slice(), visited: 0, mode, kind: t.mode || 'car', legs, li: 0,
    startTs: Date.now(), pred: sum ? sum.dur : route.duration, dist0: sum ? sum.dist : route.distance, rr: 0, corr: mode === 'walk' || mode === 'bike' ? 1 : ef.k,
    lastFixT: 0, lastSt: null, simObj: null, rerouteCtl: null, ended: false,
    // 주행 기록: 지나간 길(경로에 맞춘 점)·지난 도로 이름·출발지(실제 안내만)
    rec: sim ? null : { id: uid(), pts: [], pend: [], roads: [], from: originOf(S.me || t.origin) },
    // 길을 벗어나면 되돌아갈 길: 기록한 길·즐겨찾는 경로면 그 기록, 아니면 고른 경로(keepOf)
    follow: keepOf(route, t),
  };
  const favId = S.nav.follow && S.nav.follow.favId;
  if (favId) { const fr = store.froutes.find(x => x.id === favId); if (fr) { fr.n = (fr.n || 0) + 1; saveStore(); } }
  if (S.nav.rec && !S.nav.rec.from.name) S.nav.rec.naming = nameOrigin(S.nav.rec.from);
  S.nav.guide = makeGuide(route, false);
  loadTunnels(S.nav, route);
  setNavCams(route);
  if (!sim) addRecent(t.dest);
  MV.clearRoutes();
  if (RT.carMode(S.nav.mode)) RT.show(route, 0);   // 남은 길을 교통 색으로(v4.9), 남은 시간에도(v5.0)
  MV.setTripMarks(null, S.nav.stops, t.dest);
  MV.setAccuracy(null);
  go('guide');
  setSimBar();
  measure();
  MV.headingUp = store.settings.headingUp; MV.tilt = store.settings.tilt;
  navMode(mode);
  if (legs) startLegs(S.nav);
  MV.startGuideCam(guidePad());
  $('#gVoice').setAttribute('aria-pressed', store.settings.voice ? 'true' : 'false');
  $('#gVoice').innerHTML = ic(store.settings.voice ? 'vol' : 'mute', 24);
  Wake.on();
  S.nav.guide.intro();
  powerStart(S.nav);          // 배터리 살피기·이어서 안내(v6.4)
  if (!sim) {
    // 위치가 2초 넘게 안 들어오면(터널·지하차도) 경로 위에서 속도로 추정해 계속 안내한다
    S.nav.watch = setInterval(() => {
      const n = S.nav;
      if (!n || n.ended || n.sim) return;
      const now = Date.now(), quiet = now - (n.lastFixT || n.startTs);
      if (quiet > 2000) {
        const st = n.guide.tick(now);
        if (st) { showNav(n, st, null); return; }
      }
      if (quiet > 8000) { banner('GPS 신호를 기다리는 중…'); if (MV.vehEl) MV.vehEl.classList.add('veh--stale'); }
    }, 1000);
  }
  if (sim) {
    const f = window.__simFactor || (mode === 'walk' || mode === 'bike' ? 4 : 1);      // 걷기·자전거 모의 주행은 ×4 로 시작
    S.nav.simObj = new Sim(route, { factor: f, onFix: fx => navFix(fx) });
    S.nav.simObj.start();
  } else if (S.me) navFix({ ...S.me, t: Date.now() });
}

// 도보: 지도를 덜 기울여 주변을 넓게, 속도·단속 카메라 표시 숨김. 자전거(v6.3): 속도는 보이고 단속 카메라는 숨김
function navMode(mode) {
  MV.pitch3d = mode === 'walk' ? 35 : mode === 'bike' ? 45 : 52;
  $('#app').dataset.mode = mode === 'walk' || mode === 'bike' ? mode : 'car';
}

// 경로 위 터널(v5.5, 차량): 안내를 시작하거나 다시 찾을 때 뒤에서 받아 그 경로의 터널 뒤 첫 안내에 붙인다(05-route tagTunnels).
// 받지 못하면 터널 안내 없이 보통 안내 그대로. 같은 경로는 한 번만 묻는다
function loadTunnels(n, route) {
  if (!n || !route || !RT.carMode(n.mode)) return;
  if (route.tunnels) { tagTunnels(route); return; }
  route.tunnels = [];
  fetchTunnels(route, { still: () => S.nav === n && n.route === route && !n.ended })
    .then(tl => { if (tl) { route.tunnels = tl; tagTunnels(route); } })
    .catch(() => {});
}

function setNavCams(route) {
  const n = S.nav;
  if (!n) return;
  if (n.mode === 'transit') { n.cams = []; n.camGuide = null; n.facs = []; n.facGuide = null; return; }   // 대중교통: 카메라·휴게소 없음
  // 휴게소·졸음쉼터·요금소(차량만). 카메라 자료가 늦게 와서 다시 불러도 같은 경로면 그대로(이미 말한 것을 또 말하지 않게)
  if (n.facFor !== route) {
    n.facFor = route;
    n.facs = !RT.carMode(n.mode) ? [] : (route.facs || (route.facs = facsForRoute(route)));
    const said = n.facGuide ? n.facGuide.said : null;      // 다시 찾은 경로에서도 이미 알린 휴게소는 다시 말하지 않는다
    n.facGuide = n.facs.length ? new FacGuide(n.facs, { speak: (txt, o) => navSay(txt, o), settings: () => store.settings }) : null;
    if (n.facGuide && said) n.facGuide.said = said;
    MV.setFacRoute(n.facs);
    renderFac(null);
  }
  if (!RT.carMode(n.mode)) { n.cams = []; n.camGuide = null; MV.setCams([]); return; }   // 단속 카메라는 차량만
  n.cams = route.cams || (CamDB.ready ? camsForRoute(route, { signal: store.settings.camSignal }) : []);
  n.camGuide = new CamGuide(n.cams, { speak: (txt, o) => navSay(txt, o), settings: () => store.settings });
  n.camK = -1;
  MV.setCams(n.cams);
}

function renderCam(cs) {
  const box = $('#cambox'), spd = $('#speed');
  spd.classList.toggle('over', !!cs.over);
  const show = cs.sec || (cs.ahead && cs.ahead.dist < 600);
  if (!show) { box.hidden = true; return; }
  const c = cs.ahead && cs.ahead.cam;
  const lim = cs.sec ? cs.sec.lim : (c && c.lim) || 0;
  box.classList.toggle('sec', !!cs.sec);
  $('.limsign', box).classList.toggle('sig', !lim);
  $('#limNum').textContent = lim ? String(lim) : '신호';
  if (cs.sec) {
    $('#camTitle').textContent = '구간단속' + (cs.sec.avg ? ` · 평균 ${Math.round(cs.sec.avg)}km/h` : '');
    $('#camDist').textContent = `남은 구간 ${fmtDistStr(cs.sec.left)}`;
  } else {
    $('#camTitle').textContent = (c.zone === 2 ? '어린이 보호구역 · ' : c.zone === 1 ? '노인 보호구역 · ' : '') + (CAM_KO[c.t] || '단속 카메라').replace(' 카메라', '');
    $('#camDist').textContent = fmtDistStr(Math.max(0, cs.ahead.dist)) + ' 앞';
  }
  box.hidden = false;
}

// 다음 휴게소(아래 오른쪽 작은 칸): 휴게소가 40 km 안에 있거나, 졸음쉼터가 그보다 가까우면 그것도 한 줄
function renderFac(fs) {
  const box = $('#facbox'), app = $('#app');
  const rest = fs && fs.rest && fs.rest.dist < 40000 ? fs.rest : null;
  const sleep = fs && fs.sleep && fs.sleep.dist < 15000 && (!rest || fs.sleep.dist < rest.dist) ? fs.sleep : null;
  const top = rest || sleep;
  if (!top) { if (!box.hidden) { box.hidden = true; app.classList.remove('facon'); } return; }
  const key = top.f.id + ':' + Math.round(top.dist / 100) + ':' + (rest && sleep ? sleep.f.id + Math.round(sleep.dist / 100) : '');
  if (box.dataset.k === key && !box.hidden) return;
  box.dataset.k = key;
  // 이름이 다 들어가지 않으면 뒤의 ‘휴게소’를 뗀다(v7.3) — 그림으로 휴게소인 줄 안다. ‘천안삼거…’로 잘려서는 어디인지 알 수 없었다
  const line = (x, main) => h('span', { class: main ? 'facbox__main' : 'facbox__sub' },
    h('b', { text: x.f.label, 'data-s': main || x.f.k === 'rest' ? x.f.name : x.f.name + ' 쉼터', 'data-n': x.f.name }), h('span', { class: 'num', text: fmtDistStr(Math.max(0, x.dist)) }));
  box.replaceChildren(h('span', { class: 'facbox__ic facbox__ic--' + top.f.k, svg: ic(top.f.k === 'rest' ? 'cup' : 'zz', 20) }),
    h('span', { class: 'facbox__txt' }, line(top, true), rest && sleep ? line(sleep, false) : null));
  box.setAttribute('aria-label', `다음 ${top.f.label} ${fmtDistStr(Math.max(0, top.dist))} 앞 — 눌러서 앞으로 지날 휴게소 보기`);
  if (box.hidden) { box.hidden = false; app.classList.add('facon'); }
  for (const b of box.querySelectorAll('b')) for (const t of [b.dataset.s, b.dataset.n]) if (b.scrollWidth > b.clientWidth + 1) b.textContent = t;
}
// 앞으로 지날 휴게소·졸음쉼터 목록(거리·도착 예상 시각·편의시설)
function openFacList() {
  const n = S.nav;
  if (!n || !n.facGuide || !n.lastSt) return;
  const st = n.lastSt, d = st.d, list = n.facGuide.ahead(d, 8);
  if (!list.length) return;
  const v = st.rem > 0 && st.remDur > 0 ? st.rem / st.remDur : 25;        // 남은 길의 평균 속도로 어림
  const box = $('#dialog');
  const close = () => { box.hidden = true; box.replaceChildren(); };
  box.replaceChildren(h('div', { class: 'dialog__box faclist', role: 'dialog', 'aria-modal': 'true', 'aria-label': '앞으로 지날 휴게소' },
    h('h3', { text: '앞으로 지날 휴게소·졸음쉼터' }),
    h('ul', null, ...list.map(f => {
      const dist = f.at - d, eta = Date.now() + dist / v * 1000;
      const extra = f.k === 'rest' ? facFlags(f) : [f.toilet ? '화장실' : '', f.park ? `주차 ${f.park}면` : ''].filter(Boolean);
      return h('li', { class: 'faclist__row' },
        h('span', { class: 'facbox__ic facbox__ic--' + f.k, svg: ic(f.k === 'rest' ? 'cup' : 'zz', 18) }),
        h('span', { class: 'faclist__txt' },
          h('b', { text: f.label + (f.toward && f.toward !== '양방향' ? ` (${f.toward} 방향)` : '') }),
          h('span', { text: [`${fmtDistStr(dist)} · ${fmtClock(eta)} 도착`, ...extra].join(' · ') })));
    })),
    h('p', { class: 'muted faclist__src', text: `한국도로공사 자료(휴게소 ${FAC_DATA.date.rest} · 졸음쉼터 ${FAC_DATA.date.sleep} 기준)` }),
    h('div', { class: 'dialog__btns' }, h('button', { class: 'btn btn--primary', type: 'button', text: '닫기', onclick: close }))));
  box.hidden = false;
  box.onclick = e => { if (e.target === box) close(); };
}

// 안내 음성. 빠른 모의 주행(×10 이상)에서는 밀린 말을 버리고 새 말부터 — 말이 화면보다 한참 늦게 나오지 않게
function navSay(txt, o = {}) {
  const n = S.nav;
  Voice.say(txt, n && n.sim && n.simObj && n.simObj.factor >= 10 ? { ...o, urgent: true } : o);
}
function makeGuide(route, rerouted) {
  const p = route.p || (route.p = personalize(route));
  return new Guide(route, {
    speak: (txt, o) => navSay(txt, o),
    event: (n, d) => navEvent(n, d),
    settings: () => store.settings,
    corr: S.nav ? S.nav.corr : 1,
    factors: p.factors,
    totalDur: p.dur,
    lastReroute: rerouted ? Date.now() : 0,
    destName: S.nav && S.nav.dest ? (S.nav.dest.label || S.nav.dest.name) : '',
    rerouted: rerouted === 'quiet' ? false : rerouted,
    quiet: rerouted === 'quiet',
    // 도보(v5.2): 앞서 다시 찾은 경로에 한 번도 닿지 못한 횟수(더 오래 기다림), 다시 찾기 전 걷던 방향(돌아서라는 말)
    rrMiss: S.nav ? S.nav.rrMiss || 0 : 0,
    hd0: rerouted && S.nav ? S.nav.hd0 : null,
    mode: route.mode || (S.nav && S.nav.mode) || 'car',
    ...(S.nav && S.nav.legs ? legSays(S.nav, rerouted) : {}),      // 대여소 자전거(v6.3): 구간마다 시작·도착하는 말
  });
}

const LANDSCAPE = '(orientation: landscape) and (max-height: 560px) and (min-width: 520px)';   // 폭 520px 아래는 작은 창(v5.6)
function guidePad() {
  const H = innerHeight, W = innerWidth, win = document.documentElement.dataset.win;
  // 작은 창(v5.6): 아주 작으면 지도가 가려지니 여백 없이, 작으면 안내판과 아래 막대 사이 지도에서 차를 아래쪽 1/3 쯤에
  if (win === 'mini') return { top: 0, bottom: 0, left: 0, right: 0 };
  if (win === 'small') {
    const mp = Math.round($('#mpanel').getBoundingClientRect().bottom || 100), gb = $('#gbar').offsetHeight || 56;
    const free = Math.max(0, H - mp - gb - 6);
    return { top: Math.min(mp + Math.round(free * 0.3), Math.max(0, H - gb - 30)), bottom: gb + 6, left: 0, right: 0 };
  }
  if (matchMedia(LANDSCAPE).matches) {
    const r = $('#mpanel').getBoundingClientRect();
    return { top: Math.round(H * 0.36), bottom: 12, left: Math.round((r.right || 300) + 12), right: 12 };
  }
  if (W >= 760) return { top: Math.round(H * 0.42), bottom: 40, left: Math.round(($('#mpanel').getBoundingClientRect().right || 416) + 20), right: 20 };   // 왼쪽 열(글자 크기에 따라 넓이가 다름) 오른쪽
  const gb = $('#gbar').offsetHeight || 90;
  return { top: Math.round(H * 0.42), bottom: gb + 10, left: 0, right: 0 };
}

function navFix(fix) {
  const n = S.nav;
  if (!n || n.ended) return;
  if (n.tg) { transitFix(n, fix); return; }
  const st = n.guide.update(fix);
  recordFix(n, st, fix);
  n.lastFixT = Date.now();
  showNav(n, st, fix);
  if (n.legs) legWatch(n, fix);
}

// 안내 화면 그리기(위치가 들어올 때, 그리고 터널에서 추정할 때 1초마다)
function showNav(n, st, fix) {
  const dt = n.lastDrawT ? clamp(Date.now() - n.lastDrawT, 200, 1500) : 0;
  n.lastDrawT = Date.now();
  n.lastSt = st;
  // 추정 위치는 경로 위에 흐린 차로(믿을 수 없는 GPS 위치로 지도가 튀지 않게). 도보로 경로 곁을 걷는 중은 흐리게 하지 않는다
  MV.moveVeh(st.p, st.heading, { dur: dt * 1.05, arrow: true, stale: st.est || (!st.on && !st.near && !st.rerouting) });
  MV.setLink(st.link || null);   // 도보: 경로 밖이면 경로까지 점선(v5.2). 차량: 기록한 길로 이은 곳에서 떨어져 있을 때(v6.2)
  // 지나온 길은 지우고 남은 길만(1초에 3번까지 — 빠른 모의 주행에서 긴 경로를 너무 자주 다시 그리지 않게)
  const now = Date.now();
  if (!n.remDrawn || ((st.on || st.near) && now - (n.remT || 0) >= 300)) {
    MV.setRemaining(sliceLine(n.route.coords, n.route.cum, st.d, n.route.cum[n.route.cum.length - 1]));
    n.remDrawn = true; n.remT = now;
  }
  if (RT.route === n.route) RT.trim(st.d);
  MV.setTurn(n.route, st.nextDist < 700 ? st.next : null);
  if (n.camGuide) {
    const cs = n.camGuide.update(st.d, st.speed, (fix && fix.t) || Date.now(), !!st.est);
    renderCam(cs);
    if (n.camGuide.k !== n.camK) { n.camK = n.camGuide.k; MV.setCams(n.cams.slice(n.camGuide.k)); }
  }
  if (n.facGuide) {
    renderFac(n.facGuide.update(st.d, st.speed));
    if (n.facGuide.k !== n.facK) { n.facK = n.facGuide.k; MV.setFacRoute(n.facs.slice(n.facGuide.k)); }
  }
  const kmh = st.speed * 3.6;
  let z = kmh < 20 ? 17.3 : kmh < 50 ? 17.3 - (kmh - 20) / 30 * 0.7 : kmh < 90 ? 16.6 - (kmh - 50) / 40 * 0.9 : 15.5;
  if (st.nextDist < 250 && st.next.kind !== 'arrive') z = Math.max(z, 17.2);
  if (n.mode === 'walk') z = st.nextDist < 60 ? 18.4 : 18;   // 걸을 때는 골목까지 크게
  else if (n.mode === 'bike') z = st.nextDist < 90 ? 17.8 : 17.2;
  MV.zoomTarget = z;
  renderGuide(st);
}

function renderGuide(st) {
  const n = S.nav;
  const s = st.next;
  const show = showStep(s);
  const d = fmtDist(st.nextDist);
  $('#mpanel').dataset.hw = st.hw ? '1' : '0';
  const key = s.kind + s.at + (s.exit || '');
  if ($('#mpIcon').dataset.k !== key) { $('#mpIcon').innerHTML = iconFor(s, 64); $('#mpIcon').dataset.k = key; }
  $('#mpDist').textContent = d.n; $('#mpUnit').textContent = d.u;
  const goal = n.legs ? legGoal(n) : { name: n.dest.label || n.dest.name, sub: n.dest.addr };
  $('#mpTitle').textContent = s.kind === 'arrive' ? goal.name : show.title;
  let sub = s.kind === 'arrive' ? (show.sub || goal.sub || '') : (show.sub || (alongName(st.cur) ? alongName(st.cur) + ' 따라' : ''));
  // 터널 뒤 첫 안내(v5.5): 터널을 지나기 전에는 터널 출구에서의 거리도(터널 안의 남은 거리는 어림이다)
  if (s.tun && n.mode !== 'walk' && (st.d < s.tun.e || st.est)) {
    const g = fmtDist(s.tun.gap);
    sub = `${s.tun.word} 지나 ${s.tun.gap < 40 ? '바로' : g.n + g.u}` + (sub ? ' · ' + sub : '');
  }
  $('#mpSub').textContent = sub;
  // 노면 색깔 유도선: 그 색 띠(갈림길 1.5 km 안에서 — 음성과 같게)
  const gl = s.gl && st.nextDist <= GL_SAY_AT + 50 ? s.gl : null, gEl = $('#mpGl');
  if (gEl.hidden !== !gl || (gl && gEl.dataset.c !== gl.color)) {
    gEl.hidden = !gl;
    if (gl) { gEl.dataset.c = gl.color; gEl.textContent = `${gl.say} 유도선을 따라`; gEl.style.setProperty('--gl', gl.hex); }
  }
  // 차선 안내(v5.3): 다음 회전에 쓸 차로 그림(일반도로 700m·고속도로 2km 안 — 지도에 차로 자료가 있는 회전만)
  const lnS = n.mode !== 'walk' && store.settings.laneGuide !== false && s.lanesRec && st.nextDist <= (st.hw ? LANE_SHOW_AT_HW : LANE_SHOW_AT) ? s : null;
  const lEl = $('#mpLanes'), lKey = lnS ? s.at + ':' + s.kind : '';
  if (lEl.dataset.k !== lKey) {
    lEl.dataset.k = lKey;
    lEl.hidden = !lnS;
    if (lnS) {
      lEl.innerHTML = lanesHtml(lnS);
      lEl.dataset.n = String(lnS.lanes.length);
      lEl.setAttribute('aria-label', lanesLabel(lnS));
    } else lEl.replaceChildren();
  }
  // 그 다음 안내
  const nh = $('#nexthint');
  if (st.after && st.afterGap != null && st.afterGap < 600 && s.kind !== 'arrive') {
    const t2 = showStep(st.after);
    nh.replaceChildren(h('span', { text: '그 다음' }), h('span', { svg: iconFor(st.after, 24) }), h('span', { text: st.after.kind === 'arrive' ? st.after.what || '목적지' : t2.title }), h('span', { class: 'num', style: 'opacity:.75;font-weight:600', text: fmtDistStr(st.afterGap) }));
    nh.hidden = false;
  } else nh.hidden = true;
  const R = n.legs ? legTotals(n, st) : st;      // 대여소 자전거: 남은 구간까지 모두(v6.3)
  const tt = fmtDur(R.remDur);
  if ($('#gTime').textContent !== tt) { $('#gTime').textContent = tt; fitTime(); }
  $('#gEta').textContent = fmtClock(R.eta);
  $('#gDist').textContent = fmtDistStr(R.rem);
  $('#spd').textContent = st.est && st.frozen ? '–' : String(Math.round(st.speed * 3.6));   // 회전 앞에서 기다리는 중에는 속도를 모른다
  if (st.rerouting) banner('경로를 다시 찾는 중…');
  else if (st.near && st.join && st.off != null && (n.mode === 'walk' || n.mode === 'bike')) banner(`점선을 따라 경로로 가세요 · ${fmtDistStr(st.off)}`);   // 도보: 경로가 떨어져 시작할 때
  else if (st.near && st.link && RT.carMode(n.mode)) banner(nh.hidden ? `기록한 길까지 ${fmtDistStr(st.off)}` : null);   // 차량: 기록한 길로 이은 곳 곁(v6.2) — ‘그 다음’ 칸을 가리지 않게
  else if (st.est) banner(st.frozen ? 'GPS 신호를 기다리는 중…' : 'GPS 신호가 약해 예상 위치로 안내합니다');
  else if (!n.sim && st.gpsWeak) banner('GPS 신호가 약합니다');
  else banner(null);
  $('#btnRecenter').hidden = MV.follow;
  if ($('#mpanel').offsetHeight + 'px' !== $('#app').style.getPropertyValue('--mp-h')) measure();
}

// 남은 시간이 아래 막대 윗줄에 안 들어가면(‘1시간 23분’ + 큰 글자 + 좁은 화면) 그 글자만 알맞게 줄인다
function fitTime() {
  const t = $('#gTime'), box = t.parentElement;
  t.style.fontSize = '';
  if (!box.offsetWidth) return;
  const over = box.scrollWidth - box.clientWidth;
  if (over > 0 && t.offsetWidth > over) t.style.fontSize = (parseFloat(getComputedStyle(t).fontSize) * (t.offsetWidth - over - 2) / t.offsetWidth).toFixed(1) + 'px';
}

function navEvent(name, data) {
  const n = S.nav;
  if (!n) return;
  if (name === 'offroute') reroute(data);
  else if (name === 'backon') { if (n.rerouteCtl) n.rerouteCtl.abort(); banner(null); }
  else if (name === 'waypoint') { n.visited = Math.min(n.stops.length, n.visited + 1); MV.setTripMarks(null, n.stops.slice(n.visited), n.dest); }
  else if (name === 'arrive' && n.legs && n.li < n.legs.length - 1) n.legT = setTimeout(() => nextLeg(n), 600);   // 대여소에 닿음 → 다음 구간(v6.3)
  else if (name === 'arrive') setTimeout(() => finishNav(true), 3500);
  else if (name === 'segment' && !n.sim) {
    if (n.rec && data.name && data.name !== SPLICE.name && n.rec.roads[n.rec.roads.length - 1] !== data.name) n.rec.roads.push(data.name);
    if (RT.carMode(n.mode) && data.learn !== false) learnRoad(data.name, timeBand(data.t), data.act / data.pred, data.t);
  }
}

// 안내 중 길을 벗어났을 때 되돌아갈 길. 기록한 길을 따라가는 안내·즐겨찾는 경로는 그 기록(track),
// 그 밖에는 고른 경로 자체(route). 경유지가 있으면 없음(보통처럼 다시 찾는다)
function keepOf(route, t) {
  // blocked: 서버가 못 가서 기록한 길로 이은 곳(기록 위 거리, v6.2) — 다시 찾을 때 거기에는 지나는 점을 찍지 않는다
  const base = { idx: 0, n: 0, blocked: (route.follow && route.follow.blocked) || [] };
  // keep: 꼭 지날 곳(v5.8) — 저장한 경로·지나는 곳을 넣은 경로에서 지도를 눌러 넣었던 곳. 되돌아갈 때 지나는 점으로 먼저 넣는다
  if (route.follow && t.follow) return { ...base, kind: 'track', track: t.follow.track, name: t.follow.name, favId: t.follow.favId || null, fav: !!(t.follow.fav || t.follow.favId), keep: t.follow.keep || null };
  if (route.fav && route.fav.track) return { ...base, kind: 'track', track: route.fav.track, name: route.fav.name, favId: route.fav.id, fav: true, keep: route.fav.keep || keepOn(route.coords, route.via && route.via.pts, route.cum) };
  // 도보(v5.2): 걷는 사람이 길을 벗어나는 것은 대개 지름길·다른 길로 간 것 — 고른 경로로 되돌리지 않고 지금 자리에서 새로 찾는다
  if (t.mode === 'walk' || t.mode === 'bike') return null;      // 자전거(v6.3)도
  if (t.stops.length || !route.coords || route.coords.length < 2) return null;
  return { ...base, kind: 'route', track: route.coords, name: '', route, keep: route.via ? keepOn(route.coords, route.via.pts, route.cum) : null };
}

// 길을 벗어나면 다시 찾기. 되돌아갈 길(n.follow)이 있으면 그 길을 먼저:
//  · 그 길에서 2.5 km 안이면 그 길로 되돌아가게(지나온 곳 뒤쪽은 보지 않는다), 넘으면 새 길
//  · 고른 경로로 되돌아가는 데 그 경로대로 갔을 때보다 훨씬 오래 걸리면(놓친 고속도로 출구 등) 새 길과 견주어,
//    새 길이 훨씬 빠를 때만 새 길
const FOLLOW_BACK = 2500;
// 도보: 다시 찾은 길이 지금 길과 같은가(같은 곳에서 시작, 길이 3%·20m 안, 단계 수 같음)
const sameWalk = (a, b) => hav(a.coords[0], b.coords[0]) < 20 && Math.abs(a.distance - b.distance) < Math.max(20, a.distance * 0.03) && a.steps.length === b.steps.length;
async function reroute(at) {
  const n = S.nav;
  if (!n || n.sim) { if (n) n.guide.rerouteFailed(); return; }
  if (n.rerouteCtl) n.rerouteCtl.abort();
  const ctl = n.rerouteCtl = new AbortController();
  const pts = [{ lat: at.lat, lon: at.lon }, ...n.stops.slice(n.visited), n.legs ? n.legs[n.li].to : n.dest];
  const heading = at.speed > 2 ? at.heading : null;
  // 가지 않은 길(v5.4): 안내한 쪽으로 가지 않고 다른 길로 갔으면(공사·막힘·차로를 놓침) 그 길은 빼고 찾는다. 이번 안내 동안
  // 다섯 곳까지 기억해 다음에 다시 찾을 때도 뺀다(30분까지). 지금 그 곁(40m)에 와 있으면(그 길로 들어섰다) 빼지 않는다
  const now = Date.now(), skip = n.mode === 'car' ? at.skip : null;
  if (skip) n.avoid = (n.avoid || []).concat([{ lon: skip.lon, lat: skip.lat, t: now }]).slice(-5);
  const avoid = (n.avoid || []).filter(a => now - a.t < 30 * 60000 && hav([a.lon, a.lat], [at.lon, at.lat]) > 40);
  const exclude = avoid.length ? avoid : null;
  const fresh = () => findRoutes(pts, { pref: n.legs && n.mode === 'walk' ? 'fast' : n.trip.pref, mode: n.mode, heading, engine: store.settings.engine, signal: ctl.signal, exclude,
    costing: n.mode === 'bike' ? bikeCosting(n.trip.bk ? n.trip.bk.kind : 'own') : null });
  try {
    let r = null, backMsg = '';
    let note = skip ? '가지 않은 길은 빼고 새 경로로 안내합니다' : '';   // 다시 찾은 뒤 알림(가지 않은 길을 뺐을 때)
    let fl = n.follow;
    // 안내한 길로 가지 않았으면 고른 경로로 곧장 되돌리지 않는다(되돌리면 그 막힌 길로 다시 보낸다):
    //  · 보통 고른 경로는 놓고 지금 가는 쪽에서 새로 찾는다
    //  · 지나는 곳을 넣은 경로·기록한 길·즐겨찾는 경로는 그 길을 지키되, 가지 않은 길 너머에서 합류하게
    if (fl && skip && fl.kind === 'route' && !(fl.route && fl.route.via)) n.follow = fl = null;
    if (fl) {
      const own = fl.kind === 'route';
      const what = own ? '원래 경로' : trackWord(fl), other = own ? '새 경로' : '보통 길';
      const fc = fl.cum || (fl.cum = cumDist(fl.track)), near = nearestOnLine(fl.track, [at.lon, at.lat], fl.idx, fl.track.length - 1, fc);
      let why = near.d < FOLLOW_BACK ? '' : 'far';
      // 서버가 못 가는 곳(막힌 단지 안쪽 길)의 안이나 바로 앞이면, 가장 가까운 곳이 이미 문을 나선 뒤의 바깥 길일 수 있어 지나온 곳부터 다시 본다(v6.2)
      let from = (fl.blocked || []).some(([a, b]) => b > fc[fl.idx] + 30 && a < fc[fl.idx] + 300) ? fl.idx : near.i;
      if (skip) {
        // 가지 않은 길이 되돌아갈 길 위에 있으면 그곳 150m 너머부터 따르게(지나는 점이 그 앞에 찍히지 않게)
        const sk = nearestOnLine(fl.track, [skip.lon, skip.lat], fl.idx);
        if (sk.d < 30) from = Math.max(from, Math.min(fl.track.length - 2, locate(cumDist(fl.track), sk.along + 150) + 1));
        note = `가지 않은 길은 빼고 ${other}로 안내합니다`;
      }
      if (!why) {
        // 달리는 중이라 빨리: 기록과 다르게 간 곳 고쳐 찾기는 한 번만
        // 지도에 막힌 곳을 기록한 길로 잇는 것(v6.1)은 기록한 길·즐겨찾는 경로만(고른 경로는 서버가 준 길이라 막힌 곳이 없다)
        const blocked = (fl.blocked || []).map(([a, b]) => [a - fc[from], b - fc[from]]);
        try { r = await findRoutesAlong(fl.track.slice(from), { start: at, dest: n.dest, mode: n.mode, heading, signal: ctl.signal, exclude, keep: fl.keep, rounds: 1, splice: !own, plan: false, blocked }); }
        catch (e) { if (ctl.signal.aborted) throw e; why = e.message === 'track-done' ? 'done' : 'fail'; }
      }
      if (r && own && fl.route) {
        const rt = fl.route, total = rt.cum ? rt.cum[rt.cum.length - 1] : rt.distance;
        const ideal = rt.duration * Math.max(0, total - near.along) / Math.max(1, total);
        const bd = r.routes[0].duration;
        if (muchSlower(bd, ideal)) {
          let f = null;
          try { f = await fresh(); } catch (e) { if (ctl.signal.aborted) throw e; }
          if (f && muchSlower(bd, f.routes[0].duration)) {
            if (ctl.signal.aborted || S.nav !== n || n.ended) return;
            toast(`${what}로 돌아가면 ${fmtDur(bd - f.routes[0].duration)} 더 걸려 ${other}로 안내합니다`, 3800);
            r = f; why = 'slow'; note = '';
          }
        }
      }
      if (r && !why) {
        backMsg = `${what}로 돌아가도록 안내합니다`;
        if (skip) note = `가지 않은 길은 빼고 ${what}로 돌아갑니다`;
      } else {
        if ((why === 'far' || why === 'fail') && !fl.left && !ctl.signal.aborted) {
          fl.left = true; note = '';
          toast(why === 'far' ? `${what}에서 많이 벗어나 ${other}로 안내합니다` : `${what}로 다시 찾지 못해 ${other}로 안내합니다`, 3500);
        }
        n.follow = null;
      }
    }
    if (!r) r = await fresh();
    if (ctl.signal.aborted || S.nav !== n || n.ended) return;
    if (note) toast(note, 3500);
    // 도보(v5.2): 앞 경로에 한 번도 닿지 못하고 또 다시 찾으면(걷는 길이 지도 경로망에 없어 같은 곳에서 시작하는 경로만 나올 때)
    // 다음 다시 찾기는 더 오래 기다리고, 새 경로가 앞 경로와 같은 곳(20m 안)에서 시작하면 ‘새 경로로 안내합니다’도 하지 않는다
    const prev = n.route, og = n.guide;
    let say = backMsg || true;
    if (n.mode === 'walk' || n.mode === 'bike') {
      n.rrMiss = og && !og.matched && !at.jump ? (n.rrMiss || 0) + 1 : 0;      // jump(v6.3): 다른 대여소에서 빌리거나 반납해 지금 자리에서 다시 찾는 것(13f runLeg) — 놓친 것이 아니다
      n.hd0 = og && og.speed > 0.5 ? og.heading : null;
      if (n.rrMiss && prev && sameWalk(prev, r.routes[0])) {
        // 똑같은 길이 다시 나옴: 바꾸지 않고(이미 한 안내를 되풀이하지 않게) 다음 다시 찾기만 더 늦춘다
        og.o.rrMiss = n.rrMiss; og.rerouting = false; og.offN = 0; og.offT = 0; og.lastReroute = Date.now();
        banner(null);
        return;
      }
      if (at.jump || (n.rrMiss && prev && hav(prev.coords[0], r.routes[0].coords[0]) < 20)) say = 'quiet';      // jump: 구간을 넘길 때 이미 말했다
    }
    n.route = r.routes[0];
    if (n.legs) { const L = n.legs[n.li]; Object.assign(L, { route: n.route, dur: n.route.duration, dist: n.route.distance }); dressLeg(L); }
    n.route.p = personalize(n.route);
    n.rr++;
    if (RT.carMode(n.mode)) { RT.navD = 0; RT.show(n.route, 0); }
    setNavCams(n.route);
    n.remDrawn = false;
    n.guide = makeGuide(n.route, say);
    loadTunnels(n, n.route);
    n.guide.intro();
    banner(null);
    if (S.me) navFix({ ...S.me, t: Date.now() });
  } catch (e) {
    if (ctl.signal.aborted || S.nav !== n) return;
    n.guide.rerouteFailed();
    banner('경로를 다시 찾지 못했습니다. 잠시 뒤 다시 시도합니다');
  }
}

function finishNav(arrived) {
  const n = S.nav;
  if (!n || n.ended) return;
  n.ended = true;
  powerEnd(n, arrived);
  if (n.simObj) n.simObj.stop();
  if (n.rerouteCtl) n.rerouteCtl.abort();
  if (n.wayCtl) n.wayCtl.abort();         // 대중교통: 걷는 길 받기(v7.4)
  clearInterval(n.watch);
  clearTimeout(n.arriveT);
  if (n.legs) endLegs(n);
  if (!S.rec) Wake.off();           // 기록만 하며 달리는 중(모의 주행·대중교통 안내 뒤)이면 화면을 계속 켜 둔다
  if (!arrived) Voice.stop();
  const act = (Date.now() - n.startTs) / 1000;
  $('#gNext').hidden = true;
  if (!n.sim && !n.tg) {          // 대중교통은 주행 기록·도로 학습에 넣지 않는다
    const rec = n.rec || { pts: [], pend: [], roads: [], from: null };
    recFlush(rec);
    const len = Math.round(lineLen(rec.pts));
    const id = rec.id || uid();
    const roads = [...new Set(rec.roads)].slice(0, 8);
    // 기본 저장 자료(최근 300) + 보관함(모두, 지나간 길과 함께 — v6.0)
    const tr = addTrip({ id, ts: n.startTs, end: Date.now(), pred: n.pred, act, dist: n.dist0, rr: n.rr, arrived: !!arrived, mode: n.kind || n.mode,
      dest: { name: n.dest.label || n.dest.name, lat: n.dest.lat, lon: n.dest.lon }, ...(rec.from ? { from: rec.from } : {}), ...(roads.length ? { roads } : {}), len },
      rec.pts.length >= 2 && len >= 200 ? simplifyLine(rec.pts, 4) : null);
    if (rec.naming && rec.from && !rec.from.name) rec.naming.then(() => { if (rec.from.name) archPatch(tr.id, { from: rec.from }); });
  }
  if (!n.sim && !n.tg) liveClear();
  S.nav = null; S.trip = null;
  $('#cambox').hidden = true; $('#speed').classList.remove('over');
  renderFac(null);
  delete $('#app').dataset.mode; MV.pitch3d = 52;
  exitFull();
  MV.stopGuideCam();
  MV.clearRoutes();
  MV.setTripMarks(null, [], null);
  banner(null);
  $('#nexthint').hidden = true;
  if (n.tg) { hintButton(false); $('#mpanel').dataset.door = '0'; }
  go('home');
  if (S.me) { MV.moveVeh([S.me.lon, S.me.lat], null, { arrow: false }); MV.follow = true; MV.map.easeTo({ center: [S.me.lon, S.me.lat], zoom: 16, duration: 700 }); }
  if (arrived) toast(`도착했습니다 · ${fmtDur(act)} 걸렸습니다`, 4000);
}

function setSimBar() {
  const box = $('#simbar');
  const n = S.nav;
  if (!n || !n.sim) { box.hidden = true; box.replaceChildren(); return; }
  box.hidden = false;
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': '모의 주행 속도' },
    ...(n.kind === 'bike' ? [1, 4, 10, 20] : n.mode === 'walk' ? [1, 4, 8] : n.mode === 'transit' ? [1, 4, 10, 20] : [1, 2, 4, 10, 20]).map(f => h('button', { type: 'button', 'aria-pressed': (n.simObj ? n.simObj.factor : (window.__simFactor || 1)) === f ? 'true' : 'false', text: '×' + f,
      onclick: e => { n.simObj && n.simObj.setFactor(f); $$('button', seg).forEach(b => b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false')); } })));
  const pause = h('button', { class: 'gbtn', type: 'button', 'aria-label': '일시 정지', svg: ic('pause', 22),
    onclick: e => { const p = n.simObj && n.simObj.togglePause(); e.currentTarget.innerHTML = ic(p ? 'play' : 'pause', 22, p); } });
  box.replaceChildren(h('span', { class: 'tag', text: n.mode === 'walk' && n.kind !== 'bike' ? '모의 걷기' : n.mode === 'transit' || n.kind === 'bike' ? '모의 이동' : '모의 주행' }), seg, pause);
}

// ── 전체 화면 패널 ──
function openOverlay(title, content) {
  const ov = $('#overlay');
  ov.replaceChildren(
    h('div', { class: 'ov__head' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '닫기', svg: ic('back', 24), onclick: closeOverlay }),
      h('h1', { text: title })),
    h('div', { class: 'ov__body' }, h('div', { class: 'ov__inner' }, ...content)));
  ov.hidden = false;
  holdBack();                  // 첫 화면에서 연 설정·충전할 곳·공공 식당 …에서 ‘뒤로’를 누르면 앱이 아니라 그 화면이 닫히게(v6.9)
}
function closeOverlay() {
  $('#overlay').hidden = true;
  $('#overlay').replaceChildren();
  if (S.screen === 'home') { renderChips(); renderSheet(); }
  // 대중교통 키를 바꿨으면 지금 경로 화면을 새 키로 다시 찾는다
  if (S.screen === 'preview') { if (S.trip && S.trip.mode === 'transit' && S.trip.tr && S.trip.tr.stale) computeRoutes(); else if (S.trip && S.trip.mode === 'bike' && S.trip.bk && S.trip.bk.stale) computeRoutes(); else renderSheet(); }
  if (S.screen === 'place') renderSheet(true);      // 역 카드: 키를 넣었으면 열차 시간을 받는다
}

const seg = (opts, val, onPick, label) => {
  const box = h('div', { class: 'seg', role: 'group', 'aria-label': label || '' });
  opts.forEach(([k, text]) => box.append(h('button', { type: 'button', 'aria-pressed': val === k ? 'true' : 'false', text,
    onclick: e => { $$('button', box).forEach(b => b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false')); onPick(k); } })));
  return box;
};
const sw = (val, onChange, label) => h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': val ? 'true' : 'false', 'aria-label': label,
  onclick: e => { const v = e.currentTarget.getAttribute('aria-checked') !== 'true'; e.currentTarget.setAttribute('aria-checked', v ? 'true' : 'false'); onChange(v); } });
const row = (title, desc, ctrl) => h('div', { class: 'row' }, h('div', { class: 'row__label' }, h('b', { text: title }), desc ? h('span', { text: desc }) : null), ctrl);
const setS = (k, v) => { store.settings[k] = v; saveStore(); };

function openSettings() {
  const st = store.settings;
  const voiceSel = h('select', { class: 'field', id: 'voiceSel', 'aria-label': '목소리', onchange: e => setS('voiceName', e.target.value) });
  const fillVoices = () => {
    voiceSel.replaceChildren(h('option', { value: '', text: '자동 선택' }), ...Voice.voices.map(v => h('option', { value: v.name, text: v.name, selected: v.name === st.voiceName })));
  };
  fillVoices(); Voice.on(k => { if (k === 'voices') fillVoices(); });
  const rate = h('input', { type: 'range', min: '0.8', max: '1.4', step: '0.05', value: String(st.voiceRate), id: 'voiceRate', 'aria-label': '말하기 속도', oninput: e => setS('voiceRate', +e.target.value) });
  const ef = etaFactor();
  const realTrips = store.trips.filter(t => !t.sim);
  const allTrips = tripsAll().filter(t => !t.sim);
  const num = (k, min, max, step, id) => h('input', { class: 'field num', type: 'number', inputmode: 'decimal', id, min: String(min), max: String(max), step: String(step), value: String(st[k]),
    onchange: e => { const v = clamp(+e.target.value || st[k], min, max); e.target.value = String(v); setS(k, v); } });
  openOverlay('설정', [
    h('section', { class: 'group' }, h('h2', { text: '경로' }),
      row('기본 이동 방법', '목적지를 고르면 이 방법으로 먼저 찾습니다. 경로 화면에서 바로 바꿀 수 있습니다', seg([['car', '차량'], ['walk', '도보'], ['bike', '자전거'], ['transit', '대중교통'], ['taxi', '택시']], st.mode, k => setS('mode', k), '기본 이동 방법')),
      row('기본 경로 옵션(차량)', '목적지를 고르면 이 옵션으로 먼저 찾습니다', seg(Object.entries(PREF_KO), st.pref, k => setS('pref', k), '기본 경로 옵션')),
      row('운전하기 쉬운 길 우선', '‘추천’에서 빠른 길이 기준 시간 이상 빠르지 않으면 회전이 적고 큰길 위주인 길을 추천합니다. 빠른 길보다 25%(짧은 길은 1.5km) 넘게 멀거나 없던 유료도로·페리가 생기는 길은 추천하지 않습니다', sw(st.easyPrefer, v => setS('easyPrefer', v), '운전하기 쉬운 길 우선')),
      row('기준 시간', '빠른 길이 이만큼 이상 빨라야 빠른 길을 추천합니다. 짧은 길(25분 미만)에서는 빠른 길 소요 시간의 40%(최소 3분)까지만 늦어도 됩니다', seg([[5, '5분'], [10, '10분'], [15, '15분'], [20, '20분']], st.easyMin, k => setS('easyMin', k), '기준 시간')),
      row('경로 엔진', '자동: Valhalla로 찾고 응답이 없으면 OSRM', seg([['auto', '자동'], ['valhalla', 'Valhalla'], ['osrm', 'OSRM']], st.engine, k => setS('engine', k), '경로 엔진'))),
    vworldGroup(st),
    transitGroup(st),
    bikeGroup(st),
    powerGroup(st),
    h('section', { class: 'group' }, h('h2', { text: '음성 안내' }),
      row('음성 안내', null, sw(st.voice, v => setS('voice', v), '음성 안내')),
      row('목소리', Voice.ok ? (Voice.voices.length ? '이 기기에 있는 한국어 음성' : '한국어 음성을 찾는 중이거나 없습니다') : '이 브라우저는 음성 합성을 지원하지 않습니다', voiceSel),
      row('말하기 속도', null, rate),
      row('안내 빈도', '간단: 회전 직전 위주 · 자세히: 1km·500m·300m 모두', seg([['brief', '간단'], ['normal', '보통'], ['detail', '자세히']], st.verbosity, k => setS('verbosity', k), '안내 빈도')),
      row('차선 안내', '회전·출구 앞에서 쓸 차로를 표지판 아래 그림과 음성(‘1, 2차로를 이용하세요’)으로 알려 줍니다. 지도(OpenStreetMap)에 차로 자료가 있는 곳만 — 서울은 송파대로·소공로·아차산로·남부순환로 같은 일부 큰길. 차로 자료가 없는 고속도로 출구·갈림길은 ‘오른쪽 차로로 미리 옮기세요’처럼 쪽만 알려 줍니다', sw(st.laneGuide !== false, v => setS('laneGuide', v), '차선 안내')),
      row('들어 보기', null, h('button', { class: 'btn btn--sm', type: 'button', text: '300미터 앞 우회전', onclick: () => { Voice.unlock(); Voice.say('300미터 앞에서 우회전입니다', { force: true, urgent: true }); } }))),
    h('section', { class: 'group' }, h('h2', { text: '실시간 교통' }),
      row('도로에 교통 색깔', '초록 원활 · 노랑 서행 · 빨강 정체(양방향 길은 방향마다 한 줄씩 나란히). 차량 경로는 경로 선을 내 방향의 교통 색으로 칠합니다. 국가교통정보센터가 민간 내비·공공기관 자료를 합친 교통 정보를 5분마다 새로 받습니다. 지도 오른쪽 ‘교통’ 단추로도 켜고 끕니다', sw(st.traffic, v => { setS('traffic', v); Traffic.apply(); }, '도로에 교통 색깔')),
      row('도착 시간에 반영', '차량 경로의 도착 시간·남은 시간과 가장 빠른 길 고르기에 실시간 교통을 씁니다(경로 화면은 앞 60km, 안내 중에는 30km씩). 곧 지날 곳은 지금 속도로, 먼 곳일수록 평소 속도 쪽으로 계산합니다. 경로 서버가 길을 찾을 때는 쓰지 않고, 찾은 후보 가운데서 고릅니다', sw(st.trafficEta, v => { setS('trafficEta', v); Traffic.apply(); RT.etaChanged(); }, '도착 시간에 반영'))),
    h('section', { class: 'group' }, h('h2', { text: '단속 카메라' }),
      row('카메라 음성 안내', '고속도로 600m·일반도로 300m 앞에서 알려 줍니다', sw(st.camVoice, v => setS('camVoice', v), '카메라 음성 안내')),
      row('신호 단속 카메라도 안내', '끄면 과속·구간단속 카메라만 안내합니다(다음 경로부터)', sw(st.camSignal, v => setS('camSignal', v), '신호 단속 카메라 안내')),
      row('제한속도 초과 경고', '카메라 앞·구간단속 중 제한속도를 넘으면 속도 표시가 빨개지고 음성으로 알립니다', sw(st.overWarn, v => setS('overWarn', v), '제한속도 초과 경고')),
      row('카메라 자료', CamDB.ready ? `${CamDB.n.toLocaleString('ko-KR')}대 · ${CamDB.date || ''} 기준 · 반년마다 갱신되는 공공 자료라 새로 생긴 카메라와 이동식 단속은 빠질 수 있습니다` : CamDB.err ? (isLocalFile() ? '파일로 열면 카메라 자료를 쓸 수 없습니다. 앱 주소로 여세요.' : '카메라 자료를 불러오지 못했습니다. 인터넷 연결을 확인하세요.') : '불러오는 중…', h('span'))),
    h('section', { class: 'group' }, h('h2', { text: '휴게소·요금소' }),
      row('휴게소·졸음쉼터 안내', '고속도로에서 휴게소는 2km, 졸음쉼터는 1km 앞에서 알려 줍니다. 안내 화면 오른쪽 아래에 다음 휴게소가 나옵니다', sw(st.restVoice, v => setS('restVoice', v), '휴게소·졸음쉼터 안내')),
      row('요금소 안내', '나들목 요금소 앞에서 알려 줍니다. 하이패스: ‘하이패스는 파란색 유도선을 따라 가세요’ · 일반 차로: 파란색(하이패스) 차로를 피하도록', seg([['hipass', '하이패스'], ['cash', '일반 차로'], ['off', '끄기']], st.tollGuide, k => setS('tollGuide', k), '요금소 안내')),
      row('자료', `휴게소 ${FAC_DATA.rest.length}곳(${FAC_DATA.date.rest}) · 졸음쉼터 ${FAC_DATA.sleep.length}곳(${FAC_DATA.date.sleep}) · 요금소 차로 유도선 ${new Set(GL_DATA.toll.map(x => x[0] + x[1])).size}곳(${GL_DATA.date}) — 한국도로공사 공공 자료라 새로 생긴 곳은 빠질 수 있습니다`, h('span'))),
    h('section', { class: 'group' }, h('h2', { text: '화면' }),
      row('안내 글자 크기', '길 안내 화면의 남은 거리·길 이름·남은 시간·속도 글자 크기', seg([['m', '보통'], ['l', '크게'], ['xl', '아주 크게']], GUIDE_TEXT.includes(st.guideText) ? st.guideText : DEFAULT_SETTINGS.guideText, k => { setS('guideText', k); applyGuideText(); }, '안내 글자 크기')),
      row('지도 밝기', '자동: 해가 지면 야간 지도로 바꿉니다', seg([['auto', '자동'], ['day', '주간'], ['night', '야간']], st.theme, k => { setS('theme', k); applyTheme(); }, '지도 밝기')),
      row('안내 중 지도 방향', null, seg([['1', '진행 방향 위'], ['0', '북쪽 위']], st.headingUp ? '1' : '0', k => { setS('headingUp', k === '1'); MV.headingUp = k === '1'; }, '지도 방향')),
      row('안내 중 3D 시점', '지도를 기울여 앞쪽 길을 멀리 보여 줍니다', sw(st.tilt, v => { setS('tilt', v); MV.tilt = v; }, '3D 시점')),
      row('화면 꺼짐 방지', '안내 중에는 화면이 꺼지지 않게 합니다', sw(st.wakeLock, v => setS('wakeLock', v), '화면 꺼짐 방지')),
      row('안내 중 전체 화면', '안내를 시작하면 주소창과 상태 표시줄을 숨겨 지도를 넓게 봅니다', sw(st.fullscreen, v => setS('fullscreen', v), '안내 중 전체 화면')),
      row('작은 창으로 띄우기', '다른 앱을 쓰면서 안내를 작은 창으로 화면 위에 띄워 둡니다(갤럭시 팝업 화면). 창을 줄이면 안내판과 남은 시간만 크게 보입니다', h('button', { class: 'btn btn--sm', type: 'button', id: 'winGuideBtn', text: '방법 보기', onclick: openWinGuide }))),
    h('section', { class: 'group' }, h('h2', { text: '내 차' }),
      row('연비', 'km/L — 경로마다 유류비를 계산합니다', num('fuelEff', 3, 40, 0.5, 'fuelEff')),
      row('휘발유·경유 가격', '원/L', num('fuelPrice', 800, 3500, 10, 'fuelPrice')),
      row('유류비 표시', null, sw(st.showFuel, v => setS('showFuel', v), '유류비 표시'))),
    h('section', { class: 'group' }, h('h2', { text: '나에게 맞추기' }),
      row('도착 시간 보정', ef.n ? `내 주행 기록으로 보정 중: ×${ef.k.toFixed(2)} (${ef.n}회, ${ef.band ? BAND_KO[ef.band] : '전체'})` : `실제 안내를 끝까지 3번 이상 받으면 시작합니다 (지금 ${realTrips.filter(t => t.arrived).length}회)`, sw(st.etaLearn, v => setS('etaLearn', v), '도착 시간 보정')),
      row('시간대별 목적지 추천', '요일·시간대가 비슷할 때 자주 간 곳을 첫 화면에 띄웁니다', sw(st.suggest, v => setS('suggest', v), '시간대별 추천')),
      row('도로별 교통 학습', Object.keys(store.roads).length ? `안내 중 달린 도로의 시간대별 실제 속도 ${Object.keys(store.roads).length}건 — 최근 기록일수록 크게 반영해 경로 선택과 도착 시간에 씁니다` : '안내를 받으며 달리면 도로별·시간대별 실제 속도를 배워 다음 경로 선택에 씁니다', h('span')),
      row('주행 기록 지우기', `주행 ${allTrips.length.toLocaleString('ko-KR')}건(지나간 길 포함) · 도로 학습 ${Object.keys(store.roads).length}건`, h('button', { class: 'btn btn--sm btn--ghost', type: 'button', text: '지우기', onclick: async () => { if (await ask(`주행 기록 ${allTrips.length.toLocaleString('ko-KR')}건(지나간 길 포함)과 도로별 학습을 모두 지울까요? 도착 시간 보정과 추천이 처음부터 다시 시작됩니다. 즐겨찾는 경로는 남습니다.`, { ok: '지우기', danger: true })) { store.trips = []; store.roads = {}; saveStore(true); archClear(); toast('주행 기록을 지웠습니다'); openSettings(); } } }))),
    h('section', { class: 'group' }, h('h2', { text: '데이터' }),
      archRow(allTrips),
      row('백업 파일로 저장', '집·회사·즐겨찾기·즐겨찾는 경로·설정·주행 기록(모두, 지나간 길 포함)을 파일로 — 다른 기기로 옮기거나 따로 보관할 때', h('button', { class: 'btn btn--sm', type: 'button', id: 'btnExport', onclick: () => exportFile() }, h('span', { svg: ic('down', 16) }), '저장')),
      autoBackupRow(st),
      row('백업 파일 불러오기', '지금 데이터는 백업 내용으로 바뀝니다', h('button', { class: 'btn btn--sm', type: 'button', onclick: importFile }, h('span', { svg: ic('up', 16) }), '불러오기')),
      row('모두 초기화', null, h('button', { class: 'btn btn--sm btn--ghost', type: 'button', text: '초기화', onclick: async () => { if (await ask('집·회사·즐겨찾기·즐겨찾는 경로·기록·설정을 모두 지울까요?', { ok: '모두 지우기', danger: true })) { applyData({}); store.settings = { ...DEFAULT_SETTINGS }; archClear(); wipeLocal(); saveStore(true, true); $('#q').value = ''; S.results = null; refreshPts(); applyTheme(); toast('초기화했습니다'); openSettings(); } } }))),
    h('section', { class: 'group' }, h('h2', { text: '앱 정보' }),
      row('버전', null, h('span', { class: 'num', style: 'font-weight:700', text: 'v' + APP_VERSION })),
      row('앱 주소', '휴대폰에서는 이 주소로 열어야 위치(GPS)를 쓸 수 있습니다.', h('span', { class: 'num', style: 'font-weight:700;user-select:all;word-break:break-all', text: APP_URL })),
      a2hsOffer() ? row('홈 화면에 추가', ENV.inapp ? '카카오톡 같은 앱 안 화면에서는 휴대폰 브라우저로 옮겨서 추가합니다' : '홈 화면 아이콘으로 앱처럼 바로 엽니다', h('button', { class: 'btn btn--sm', type: 'button', id: 'setA2hs', onclick: () => { closeOverlay(); addToHome(); } }, h('span', { svg: ic('addhome', 16) }), '추가')) : null,
      row('앱 주소 보내기', '카카오톡 등으로 이 앱 주소를 보냅니다. 받은 사람은 첫 화면의 ‘홈 화면에 추가’로 앱처럼 씁니다', h('button', { class: 'btn btn--sm', type: 'button', id: 'setShare', onclick: shareApp }, h('span', { svg: ic('share', 16) }), '보내기'))),
    h('section', { class: 'group credits' }, h('h2', { text: '데이터 출처와 이용 정책' }),
      h('p', null, '지도: ', h('a', { href: 'https://openfreemap.org', target: '_blank', rel: 'noopener', text: 'OpenFreeMap' }), ' · ', h('a', { href: 'https://www.openmaptiles.org/', target: '_blank', rel: 'noopener', text: 'OpenMapTiles' }), ' · 지도 데이터 ', h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener', text: '© OpenStreetMap 기여자' })),
      h('p', null, '경로: ', h('a', { href: 'https://valhalla.github.io/valhalla/', target: '_blank', rel: 'noopener', text: 'Valhalla' }), ' · ', h('a', { href: 'https://routing.openstreetmap.de/about.html', target: '_blank', rel: 'noopener', text: 'OSRM' }), ' (FOSSGIS 공개 서버, 초당 1회 이하·가벼운 개인 사용)'),
      h('p', null, '검색: ', h('a', { href: 'https://photon.komoot.io', target: '_blank', rel: 'noopener', text: 'Photon(komoot)' }), ' · Nominatim — ', h('a', { href: 'https://operations.osmfoundation.org/policies/nominatim/', target: '_blank', rel: 'noopener', text: 'Nominatim 이용 정책' }), '(자동완성 금지, 초당 1회 이하, 결과 저장 후 재사용)을 지키도록 검색 버튼을 눌렀을 때만 요청하고 결과를 이 기기에 7일간 보관합니다.'),
      h('p', null, '주소·건물 검색(인증키를 넣은 경우): ', h('a', { href: 'https://www.vworld.kr', target: '_blank', rel: 'noopener', text: '브이월드(국토교통부 공간정보 오픈플랫폼)' }), ' 검색·지오코더 API'),
      h('p', null, '대중교통: 키를 넣은 경우 ', h('a', { href: 'https://lab.odsay.com', target: '_blank', rel: 'noopener', text: 'ODsay LAB' }), ' 대중교통 길찾기 API, 없으면 카카오맵·네이버 지도로 출발·도착만 넘깁니다(실시간 도착 정보는 그 앱에서). 지하철을 갈아타러 걷는 시간은 서울교통공사 「환승역거리 소요시간 정보」(', h('a', { href: 'https://www.data.go.kr/data/15044419/fileData.do', target: '_blank', rel: 'noopener', text: '공공데이터포털' }), ')로 어림합니다. ‘빠른 하차’는 서울교통공사 「빠른하차정보」(', h('a', { href: 'https://www.data.go.kr/data/15143840/openapi.do', target: '_blank', rel: 'noopener', text: '공공데이터포털' }), ')와 국가철도공단 「역사별 에스컬레이터 현황」의 계단·에스컬레이터 자리, OpenStreetMap 의 선로 방향으로 나갈 출구에 가까운 문을 어림한 것입니다.'),
      h('p', null, '휴대폰을 충전하는 역: 지방자치단체 「전국전동휠체어급속충전기표준데이터」와 국가철도공단 「휴대폰충전설비」에서 골라 앱에 넣은 목록, 키를 넣은 경우에는 새로 받은 「전국전동휠체어급속충전기표준데이터」와 국토교통부 「철도역 충전설비」(', h('a', { href: 'https://www.data.go.kr', target: '_blank', rel: 'noopener', text: '공공데이터포털' }), '). 편의점: 브이월드·OpenStreetMap(Photon·Nominatim). 보조배터리 대여 기계의 위치는 각 회사의 앱에서 봅니다.'),
      h('p', null, '자전거 대여소: 키를 넣은 경우 행정안전부 한국지역정보개발원 「전국 공영자전거 실시간 정보」(', h('a', { href: 'https://www.data.go.kr/data/15126639/openapi.do', target: '_blank', rel: 'noopener', text: '공공데이터포털' }), '), 없으면 ', h('a', { href: 'https://citybik.es', target: '_blank', rel: 'noopener', text: 'CityBikes' }), ' 공개 자료. 스윙·지쿠 같은 전기자전거의 위치는 공개된 자료가 없습니다.'),
      h('p', null, '실시간 교통: ', h('a', { href: 'https://www.its.go.kr/opendata/', target: '_blank', rel: 'noopener', text: '국가교통정보센터(ITS)' }), ' 교통소통정보 지도 타일·WFS(도로 구간 색, 고속국도·일반국도 통과 속도 — 5분 단위, 인증키 없이 공개)'),
      h('p', null, '주유소: 지방자치단체 「전국주유소표준데이터」(', h('a', { href: 'https://www.data.go.kr/data/15129441/standard.do', target: '_blank', rel: 'noopener', text: '공공데이터포털' }), ')에서 이름·자리·상표만 골라 앱에 넣은 목록과 OpenStreetMap, 키를 넣은 경우 브이월드. 유가는 오피넷(한국석유공사)이 웹 화면에 내주지 않아 넣지 못했습니다.'),
      h('p', null, '단속 카메라: 경찰청·지방자치단체 「전국무인교통단속카메라표준데이터」(', h('a', { href: 'https://www.data.go.kr/data/15028200/standard.do', target: '_blank', rel: 'noopener', text: '공공데이터포털' }), ')'),
      h('p', null, '노면 색깔 유도선·휴게소·졸음쉼터·나들목 위치: 한국도로공사 「노면색깔유도선 현황」·「전국휴게소정보표준데이터」·「전국졸음쉼터표준데이터」(', h('a', { href: 'https://www.data.go.kr', target: '_blank', rel: 'noopener', text: '공공데이터포털' }), ') · 「고속도로 출입시설 위치정보」(', h('a', { href: 'https://data.ex.co.kr', target: '_blank', rel: 'noopener', text: '고속도로 공공데이터 포털' }), ')'),
      h('p', null, '이동식 단속 정보는 없습니다. 실시간 교통은 도착 시간과 후보 경로 고르기에 쓰지만 경로 서버가 길을 찾을 때는 쓰지 않습니다. 안내는 참고용이며 실제 도로 표지와 교통 법규를 따르세요. 운전 중에는 화면을 조작하지 마세요.')),
  ]);
}

// 주소·건물 검색: 브이월드 인증키(무료). 없으면 OpenStreetMap 검색만 쓴다
function vworldGroup(st) {
  const msg = h('span', { class: 'muted', style: 'font-size:12.5px;display:block', 'aria-live': 'polite', text: st.vworldKey ? '인증키가 저장되어 있습니다.' : '' });
  const inp = h('input', { class: 'field', type: 'text', id: 'vworldKey', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: '인증키 붙여넣기', value: st.vworldKey, 'aria-label': '브이월드 인증키',
    onchange: e => { setS('vworldKey', e.target.value.trim()); e.target.value = store.settings.vworldKey; store.scache = []; revCache.clear(); msg.textContent = store.settings.vworldKey ? '저장했습니다. ‘시험’으로 확인해 보세요.' : '인증키를 지웠습니다. OpenStreetMap 검색만 씁니다.'; } });
  const test = h('button', { class: 'btn btn--sm', type: 'button', text: '시험', onclick: async () => {
    if (inp.value.trim() !== store.settings.vworldKey) { setS('vworldKey', inp.value.trim()); store.scache = []; revCache.clear(); }
    if (!vwKey()) { msg.textContent = '먼저 인증키를 넣으세요.'; return; }
    msg.textContent = '확인하는 중…';
    const r = await vworldTest();
    msg.textContent = r.msg;
  } });
  inp.classList.add('field--wide');
  return h('section', { class: 'group' }, h('h2', { text: '주소·건물 검색' }),
    h('div', { class: 'row' },
      h('div', { class: 'row__label' }, h('b', { text: '브이월드 인증키' }),
        h('span', null, '지도 자료(OpenStreetMap)에 없는 아파트·건물 이름과 도로명 주소를 국토교통부 자료로 찾습니다. ',
          h('a', { href: 'https://www.vworld.kr', target: '_blank', rel: 'noopener', text: '브이월드' }),
          `에서 무료로 발급받고, 서비스 URL 에 ${vwDomain()} 를 적으세요. 인증키는 이 기기에만 저장됩니다.`)),
      h('div', { style: 'flex:1 1 100%;display:flex;gap:8px;align-items:center' }, inp, test),
      h('div', { style: 'flex:1 1 100%;margin-top:-6px' }, msg)));
}

// 설정 → 데이터: 보관한 주행 기록 수·지나간 길 수·쓰는 공간(이 브라우저)
function archRow(all) {
  const withLine = all.filter(hasTrack).length;
  const txt = h('span', { id: 'archInfo', text: `주행 ${all.length.toLocaleString('ko-KR')}건 · 지나간 길 ${withLine.toLocaleString('ko-KR')}건 — ${ARCH.ok || !ARCH.ready ? '지우지 않으면 모두 이 브라우저에 보관합니다' : `이 브라우저에서는 지나간 길을 최근 ${TRACK_MAX}번까지만 저장합니다`}` });
  try {
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { if (e && e.usage) txt.textContent += ` · 앱이 쓰는 공간 약 ${(e.usage / 1048576).toFixed(1)}MB`; }).catch(() => {});
  } catch (e) { /* 없음 */ }
  return h('div', { class: 'row', id: 'archRow' }, h('div', { class: 'row__label' }, h('b', { text: '주행 기록 보관' }), txt));
}
// 설정 → 데이터: 백업 파일 자동 저장(v6.2, 13e-triplog.js)
function autoBackupRow(st) {
  return h('div', { class: 'row', id: 'bkRow' },
    h('div', { class: 'row__label' }, h('b', { text: '백업 파일 자동 저장' }),
      h('span', { text: '때가 되면 첫 화면을 처음 누를 때 휴대폰의 다운로드 폴더에 저장합니다(새 주행이 있을 때만). 파일마다 모든 기록이 들어 있어 예전 파일은 지워도 됩니다. 집·다녀온 곳·인증키가 들어 있으니 다른 사람에게 보내지 마세요. ' }),
      h('span', { class: 'num', id: 'bkInfo', text: bkLast() })),
    seg([['off', '끄기'], ['week', '매주'], ['month', '매달']], st.autoBackup, setAutoBackup, '백업 파일 자동 저장'));
}
// auto: 정한 때가 되어 저절로 저장(v6.2). 어느 쪽이든 마지막으로 저장한 때를 적어 둔다
async function exportFile(auto = false) {
  const was = store.meta.bk;
  try {
    await archLoad();         // 보관함(모든 주행 기록)을 다 읽은 뒤에
    store.meta.bk = { t: Date.now(), n: tripsAll().filter(t => !t.sim).length, mark: backupMark() };
    const blob = new Blob([exportData()], { type: 'application/json' });
    const d = new Date();
    const name = `gilnavi_backup_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 4000);
    saveStore(true);
    toast(auto === true ? `백업 파일을 자동으로 저장했습니다 · 다운로드 폴더의 ${name}` : `백업 파일을 저장했습니다 · ${name}`, auto === true ? 5000 : 3600);
    const el = $('#bkInfo'); if (el) el.textContent = bkLast();
  } catch (e) { if (was) store.meta.bk = was; else delete store.meta.bk; toast('이 환경에서는 파일로 저장할 수 없습니다'); }
}
function importFile() {
  const inp = h('input', { type: 'file', accept: '.json,application/json' });
  inp.onchange = () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const d = JSON.parse(rd.result);
        if (d.app !== 'gilnavi') throw new Error('not ours');
        applyData(d); saveStore(true, true); const nt = archReplace(d.trips, d.tracks); TL_LINES.clear(); refreshPts(); applyTheme();
        toast(nt ? `백업을 불러왔습니다 · 주행 기록 ${nt.toLocaleString('ko-KR')}건` : '백업을 불러왔습니다'); openSettings();
      } catch (e) { toast('길잡이 내비 백업 파일이 아닙니다'); }
    };
    rd.readAsText(f);
  };
  inp.click();
}

// 내 장소 관리
// ── 현재 위치 저장 · 내 장소 이름과 메모 ──
// 이름·메모 입력 창(현재 위치 저장과 고치기에 같이 쓴다). 열린 동안 info()·setName()·enable() 로 내용을 바꾼다
// opt: 켜고 끄는 칸 하나 { id, label, hint, on } — 저장할 때 onSave 의 opt 로(즐겨찾는 경로의 ‘우선 경로’, v5.9)
function placeForm({ title, name = '', memo = '', kinds = null, okText = '저장', onSave, onDelete = null, namePh = '이름(예: 주차한 곳, 우리 아파트)', memoPh = '메모(선택) — 예: 지하 2층 B-37', opt = null }) {
  const box = $('#dialog');
  let typed = false, kind = kinds ? kinds[0][0] : null, closed = false;
  const close = () => { closed = true; box.hidden = true; box.replaceChildren(); };
  const nameIn = h('input', { class: 'field field--wide', id: 'pfName', maxlength: '40', value: name, placeholder: namePh, 'aria-label': '이름', enterkeyhint: 'done',
    oninput: () => { typed = true; }, onkeydown: e => { if (e.key === 'Enter') save(); } });
  const memoIn = h('input', { class: 'field field--wide', id: 'pfMemo', maxlength: '120', value: memo, placeholder: memoPh, 'aria-label': '메모', enterkeyhint: 'done',
    onkeydown: e => { if (e.key === 'Enter') save(); } });
  const infoEl = h('div', { class: 'pform__info', id: 'pfInfo', 'aria-live': 'polite' });
  const moreEl = h('p', { class: 'pform__more', id: 'pfMore', hidden: true });      // 눈여겨볼 말(길이 중간까지만 있는 기록 등, v6.2)
  const optIn = opt ? h('input', { type: 'checkbox', id: opt.id || 'pfOpt', checked: !!opt.on }) : null;
  if (optIn) optIn.checked = !!opt.on;
  const ok = h('button', { class: 'btn btn--primary', type: 'button', id: 'pfSave', text: okText, onclick: () => save() });
  const save = () => { if (ok.disabled) return; const r = onSave({ name: nameIn.value.trim(), memo: memoIn.value.trim(), kind, opt: optIn ? optIn.checked : null }); if (r !== false) close(); };
  box.replaceChildren(h('div', { class: 'dialog__box pform', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('h2', { text: title }), infoEl, moreEl,
    kinds ? seg(kinds, kind, k => { kind = k; }, '저장할 곳') : null,
    nameIn, memoIn,
    optIn ? h('label', { class: 'pform__opt', for: optIn.id }, optIn, h('span', null, h('b', { text: opt.label }), opt.hint ? h('small', { text: opt.hint }) : null)) : null,
    h('div', { class: 'dialog__btns' },
      onDelete ? h('button', { class: 'btn btn--ghost btn--danger-text', type: 'button', id: 'pfDel', text: '지우기', style: 'margin-right:auto', onclick: () => { close(); onDelete(); } }) : null,
      h('button', { class: 'btn', type: 'button', text: '취소', onclick: close }), ok)));
  box.hidden = false;
  box.onclick = e => { if (e.target === box) close(); };
  box.onkeydown = e => { if (e.key === 'Escape') close(); };
  nameIn.focus();
  return {
    get closed() { return closed; },
    info(text, warn = false, more = '') { infoEl.textContent = text; infoEl.classList.toggle('pform__info--warn', warn); moreEl.textContent = more; moreEl.hidden = !more; },
    setName(v) { if (!typed && !nameIn.value.trim()) nameIn.value = v; },   // 사용자가 쓰기 전에만 채운다
    enable(v) { ok.disabled = !v; },
    close,
  };
}

const hm = ts => { const d = new Date(ts); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// 새 GPS 위치를 잠시 기다린다(15초 안의 위치면 바로)
function freshFix(maxWait = 10000) {
  return new Promise(res => {
    const t0 = Date.now();
    const tick = () => {
      if (S.me && Date.now() - S.me.t < 15000) return res(S.me);
      if (GPS_BAD.includes(S.gps) || Date.now() - t0 > maxWait) return res(null);
      setTimeout(tick, 300);
    };
    tick();
  });
}

async function saveHere() {
  if (!S.me && GPS_BAD.includes(S.gps)) { await ask(gpsMsg('long'), { ok: '확인', cancel: '닫기' }); return; }
  let fix = null, addr = '', defName = '';
  const form = placeForm({
    title: '현재 위치 저장',
    kinds: [['fav', '즐겨찾기'], ['home', '집'], ['work', '회사']],
    onSave: ({ name, memo, kind }) => {
      if (!fix) return false;
      const p = cleanPlace({ name: name || defName || `내 위치 ${hm(fix.t)}`, addr: addr || `${fix.lat.toFixed(5)}, ${fix.lon.toFixed(5)}`, lat: fix.lat, lon: fix.lon, memo });
      if (kind === 'fav') { const k = placeKey(p); store.favs = [p, ...store.favs.filter(f => placeKey(f) !== k)].slice(0, 100); }
      else store[kind] = p;
      saveStore(true);
      refreshPts();
      const obj = `‘${p.name}’${josa(p.name, '을/를').slice(p.name.length)}`;
      toast(kind === 'fav' ? `${obj} 저장했습니다. 검색창에 이름이나 메모로 찾을 수 있습니다` : `${obj} ${kind === 'home' ? '집으로' : '회사로'} 등록했습니다`, 3600);
      if (S.screen === 'home') { if (kind === 'fav') S.homeTab = 'fav'; renderSheet(); }
    },
  });
  form.enable(false);
  form.info('현재 위치를 찾는 중…');
  fix = await freshFix();
  if (form.closed) return;
  let old = '';
  if (!fix && S.me) { fix = S.me; old = ` · ${Math.max(1, Math.round((Date.now() - S.me.t) / 60000))}분 전에 잡힌 위치`; }
  if (!fix) { form.info(gpsMsg('short') || '현재 위치를 찾지 못했습니다. 잠시 뒤 다시 시도하세요.', true); return; }
  fix = { ...fix };
  const acc = Math.round(fix.acc || 0);
  const accText = acc ? `정확도 약 ${acc}m` : '';
  const weak = acc > 50 || !!old;
  form.enable(true);
  form.info([accText, '주소 찾는 중…'].filter(Boolean).join(' · ') + old, weak);
  defName = `내 위치 ${hm(fix.t)}`;
  try {
    const r = await reversePlace(fix.lon, fix.lat);
    if (form.closed) return;
    if (r && r.name && r.name !== '선택한 위치') { defName = r.name; addr = r.addr || ''; }
  } catch (e) { /* 주소 없이 저장 */ }
  if (form.closed) return;
  form.setName(defName);
  form.info([addr || '주소를 찾지 못했습니다', accText].filter(Boolean).join(' · ') + old + (acc > 50 ? ' — 밖으로 나가거나 잠시 기다리면 더 정확해집니다' : ''), weak);
}

// 저장된 장소(집·회사·즐겨찾기)의 이름과 메모 고치기
function editSaved(p) {
  const sv = savedAt(p);
  if (!sv) return;
  placeForm({
    title: '이름·메모 고치기', name: sv.place.name, memo: sv.place.memo || '',
    onSave: ({ name, memo }) => {
      sv.place.name = name || sv.place.name;
      if (memo) sv.place.memo = memo.slice(0, 120); else delete sv.place.memo;
      saveStore(true);
      refreshPts();
      if (S.place && placeKey(S.place) === placeKey(sv.place)) { S.place = { ...S.place, name: sv.place.name, memo: sv.place.memo }; if (S.screen === 'place') renderSheet(); }
      toast('고쳤습니다');
    },
  }).info(sv.kind === 'home' ? '집' : sv.kind === 'work' ? '회사' : '즐겨찾기');
}

function openPlaces() {
  const sec = (title, kids) => h('section', { class: 'group' }, h('h2', { text: title }), ...kids);
  const myRow = (kind, label) => {
    const p = store[kind];
    return row(label, p ? `${p.name}${p.addr ? ' · ' + p.addr : ''}` : '아직 등록하지 않았습니다',
      h('div', { style: 'display:flex;gap:6px' },
        h('button', { class: 'btn btn--sm', type: 'button', text: p ? '변경' : '등록', onclick: () => { closeOverlay(); beginPick(kind); } }),
        p ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', text: '삭제', onclick: () => { store[kind] = null; saveStore(); refreshPts(); openPlaces(); } }) : null));
  };
  const favRows = store.favs.length ? store.favs.map(f => {
    const name = h('input', { class: 'field field--wide', value: f.name, maxlength: '40', 'aria-label': '이름', id: 'fav-' + f.id,
      onchange: e => { f.name = e.target.value.trim() || f.name; saveStore(); refreshPts(); } });
    const memo = h('input', { class: 'field field--wide field--memo', value: f.memo || '', maxlength: '120', placeholder: '메모', 'aria-label': '메모', id: 'favm-' + f.id,
      onchange: e => { const v = e.target.value.trim(); if (v) f.memo = v; else delete f.memo; saveStore(); } });
    return h('div', { class: 'row' }, h('div', { class: 'row__label' }, name, memo, h('span', { text: f.addr || '' })),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', 'aria-label': '삭제', svg: ic('trash', 18), onclick: () => { store.favs = store.favs.filter(x => x !== f && x.id !== f.id); saveStore(); refreshPts(); openPlaces(); } }));
  }) : [h('p', { class: 'empty', text: '장소 카드에서 ‘저장’을 누르거나 ‘현재 위치 저장’을 하면 여기에 모입니다. 이름과 메모는 바로 고칠 수 있습니다.' })];
  const here = row('현재 위치 저장', '지금 있는 곳을 이름·메모와 함께 저장합니다. 검색창에 이름이나 메모를 쓰면 찾아 줍니다.',
    h('button', { class: 'btn btn--sm', type: 'button', onclick: () => { closeOverlay(); saveHere(); } }, h('span', { svg: ic('pin', 16) }), '저장'));
  openOverlay('내 장소', [
    sec('집 · 회사', [myRow('home', '집'), myRow('work', '회사')]),
    sec(`즐겨찾기 ${store.favs.length}곳`, [here, ...favRows]),
    sec('최근 목적지', [row(`${store.recents.length}곳 저장됨`, null, h('button', { class: 'btn btn--sm btn--ghost', type: 'button', text: '모두 지우기', onclick: () => { store.recents = []; saveStore(); openPlaces(); } }))]),
  ]);
}
