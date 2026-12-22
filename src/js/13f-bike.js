// ───────────────────────── 대여소 자전거 안내(v6.3) ─────────────────────────
// 구간(n.legs): 대여소까지 걷기 → 자전거 → 목적지까지 걷기(가까우면 앞뒤 걷기는 없다). 구간마다 보통 안내(Guide)를 쓰고
//  · 구간 끝에 닿으면 저절로 다음 구간으로. 대여소에 닿은 뒤 떠날 때까지 아래 칸(#legbar)에 ‘빌리세요’·‘반납하세요’와 앱 여는 단추
//  · 자전거가 있는 대여소 곁을 지나 자전거 빠르기(시속 12km 넘게 8초)로 가면 이미 빌린 것으로 보고 다음 구간으로(도착을 놓쳤거나 옆 대여소에서 빌렸을 때)
//  · 위치가 잘 안 잡히면 ‘빌렸어요’·‘반납했어요’ 단추로 넘긴다
//  · 대여소까지 걷는 동안 1분마다 그 대여소의 남은 자전거를 다시 본다(지금 숫자를 받는 곳만). 다 나갔으면 알리고 ‘다른 대여소’ 단추
// 주행 기록에는 한 건(자전거)으로 남는다.
const RIDE_V = 3.3, RIDE_MS = 8000, LEFT_M = 60, DOCK_CHECK = 60e3;
const HOLD_M = 30;      // 대여소에 닿은 뒤 이만큼(m) 떠나거나 출발한 빠르기가 되면 회전 안내를 시작한다(holdWatch)
const LEG_WHAT = { walk1: '대여소', ride: '반납 대여소' };          // 도착하는 곳을 부르는 말(목적지 대신)
function dressLeg(L) {
  const s = L.route.steps[L.route.steps.length - 1];
  if (LEG_WHAT[L.kind]) s.what = LEG_WHAT[L.kind]; else delete s.what;
  return L;
}
// 안내할 구간들. 대여소 자전거가 아니거나 아직 길을 찾는 중이면 null
function bikeLegsOf(t) {
  if (!isDock(t) || !t.bk.legs || t.loading) return null;
  return t.bk.legs.map(l => dressLeg({ ...l }));
}
const legOf = n => n.legs[n.li];
const legWord = l => `${distWords(l.dist)}, 약 ${fmtDur(l.dur)}`;
function legGoal(n) {
  const L = legOf(n);
  return L.dock ? { name: dockShort(L.to.name), sub: L.kind === 'ride' ? '반납할 대여소' : L.dock.n == null ? '빌릴 대여소' : `빌릴 대여소 · 자전거 ${L.dock.n}대` }
    : { name: n.dest.label || n.dest.name, sub: n.dest.addr };
}
// 남은 시간·거리: 지금 구간 + 뒤 구간 모두 + 빌리고 반납하는 시간
function legTotals(n, st) {
  const rest = n.legs.slice(n.li + 1), k = legOf(n).kind;
  const wait = k === 'walk1' ? RENT_S + RETURN_S : k === 'ride' ? RETURN_S : 0;
  const remDur = st.remDur + rest.reduce((a, l) => a + l.dur, 0) + wait;
  return { remDur, rem: st.rem + rest.reduce((a, l) => a + l.dist, 0), eta: Date.now() + remDur * 1000 };
}
// 구간마다 시작하는 말·도착하는 말(Guide 의 introSay·arriveSay). 다시 찾은 길이면 시작하는 말은 보통대로(‘새 경로로 안내합니다’)
function legSays(n, rerouted) {
  const L = legOf(n), nx = n.legs[n.li + 1], why = n.legWhy || 'start';
  const svc = n.trip.bk.city.svc, dest = n.dest.label || n.dest.name, ride = n.legs.find(l => l.kind === 'ride');
  let introSay = '', arriveSay = '';
  if (!rerouted) {
    if (why === 'start' || why === 'swap') {
      const all = fmtDur(legsSum(n.legs).dur);
      introSay = why === 'swap' ? `다른 대여소로 안내합니다. ${L.kind === 'walk1' ? '걸어서 ' + legWord(L) + '입니다' : '바로 곁입니다. 자전거를 빌린 뒤 출발하세요'}`
        : L.kind === 'walk1' ? `${dest}까지 ${svc} 안내를 시작합니다. 먼저 대여소까지 걸어서 ${legWord(L)}입니다. 모두 약 ${all} 걸립니다`
          : `${dest}까지 ${svc} 안내를 시작합니다. 바로 곁 대여소에서 자전거를 빌린 뒤 출발하세요. 반납할 곳까지 ${legWord(ride)}입니다`;
    } else if (why !== 'arrive') introSay = L.kind === 'ride' ? `반납할 대여소까지 안내합니다. 자전거로 ${legWord(L)}입니다` : `목적지까지 걸어서 안내합니다. ${legWord(L)}입니다`;
  }
  if (L.kind === 'walk1') arriveSay = `대여소에 도착했습니다. 자전거를 빌린 뒤 출발하세요. 반납할 곳까지 ${legWord(nx)}입니다`;
  else if (L.kind === 'ride') arriveSay = nx ? `반납할 대여소에 도착했습니다. 자전거를 반납하고 목적지까지 걸어가세요. ${legWord(nx)}입니다` : '반납할 대여소에 도착했습니다. 자전거를 반납하세요. 목적지는 바로 곁입니다. 안내를 종료합니다';
  return { introSay, arriveSay, ...(why === 'arrive' && !rerouted ? { quiet: true } : {}) };
}

// ── 구간 넘기기 ──
function startLegs(n) {
  Object.assign(n, { legWhy: 'start', legAt: S.me ? [S.me.lon, S.me.lat] : null, moved: false, fastT: 0, nearDockT: 0, dockAt: (n.trip.bk.D && n.trip.bk.D.at) || 0, dockBusy: false, legNote: '' });
  n.stood = false; n.guide.hold = legOf(n).kind === 'ride';
  drawLegMap(n); rideBar(n);
}
// 지금 n.li 구간을 처음부터 안내한다. why: arrive 닿아서 · skip 단추로 · ride 이미 타고 가는 중 · swap 다른 대여소로
function runLeg(n, why) {
  const L = legOf(n);
  clearTimeout(n.legT); n.legT = 0;
  if (n.rerouteCtl) n.rerouteCtl.abort();
  const f = n.simObj ? n.simObj.factor : 0;
  if (n.simObj) n.simObj.stop();
  Object.assign(n, { route: L.route, mode: L.mode, legWhy: why, legAt: S.me && !n.sim ? [S.me.lon, S.me.lat] : L.route.coords[0], moved: why === 'ride', fastT: 0, legNote: '', rrMiss: 0, hd0: null, avoid: null, remDrawn: false });
  navMode(n.mode);
  setNavCams(n.route);
  n.guide = makeGuide(n.route, false);
  n.stood = false; n.guide.hold = why === 'arrive';
  drawLegMap(n); rideBar(n);
  banner(null);
  n.guide.intro();
  if (n.sim) { n.simObj = new Sim(n.route, { factor: f || 4, onFix: fx => navFix(fx) }); n.simObj.start(); return; }
  if (!S.me) return;
  navFix({ ...S.me, t: Date.now() });
  // 다른 대여소에서 빌렸거나 반납했으면(이 구간 시작에서 멀면) 지금 자리에서 바로 다시 찾는다
  if (S.nav === n && !n.guide.rerouting && hav([S.me.lon, S.me.lat], L.route.coords[0]) > 120) { n.guide.rerouting = true; n.guide.lastReroute = Date.now(); reroute({ lon: S.me.lon, lat: S.me.lat, heading: null, speed: 0, jump: true }); }
}
function nextLeg(n, why = 'arrive') {
  if (S.nav !== n || n.ended || !n.legs || n.li >= n.legs.length - 1) return;
  n.li++;
  runLeg(n, why);
}
function legSkip() { const n = S.nav; if (n && n.legs && !n.ended) nextLeg(n, 'skip'); }
function endLegs(n) { clearTimeout(n.legT); n.legs = null; $('#legbar').hidden = true; $('#legbar').replaceChildren(); }

// 대여소에 닿은 뒤 떠날 때까지는 다음 회전을 말하지 않는다: 바로 앞 모퉁이의 ‘잠시 후 좌회전’이 ‘자전거를 빌리세요’를 끊고, 빌리는 동안(1~2분) 잊는다.
// 떠난 것 = 자전거 빠르기(시속 8km)로 가거나, 반납하고 섰다가 걷기 시작했거나, 대여소에서 30m 넘게 간 것
function holdWatch(n, fix, p) {
  const v = fix.speed, seen = v != null && isFinite(v);
  if (seen && v < 0.6) n.stood = true;
  if ((seen && (n.mode === 'bike' ? v > 2.2 : n.stood && v > 0.8)) || hav(n.route.coords[0], p) > HOLD_M) n.guide.hold = false;
}
// 위치가 들어올 때마다
function legWatch(n, fix) {
  if (S.nav !== n || n.ended || !n.legs) return;
  const L = legOf(n), now = Date.now(), p = [fix.lon, fix.lat];
  if (n.guide.hold) holdWatch(n, fix, p);
  if (!n.moved && n.legAt && hav(n.legAt, p) > LEFT_M) { n.moved = true; rideBar(n); }
  if (L.kind !== 'walk1' || n.sim || n.guide.arrived) return;
  if ((n.trip.bk.plan.from || []).some(x => x.n !== 0 && hav([x.lon, x.lat], p) < 50)) n.nearDockT = now;
  if (fix.speed != null && fix.speed > RIDE_V) {
    n.fastT = n.fastT || now;
    if (now - n.fastT >= RIDE_MS && now - n.nearDockT < 180e3) { nextLeg(n, 'ride'); return; }
  } else n.fastT = 0;
  if (n.trip.bk.D.live && !n.dockBusy && now - n.dockAt > DOCK_CHECK) dockCheck(n);
}
// 걸어가는 대여소에 아직 자전거가 있는가
async function dockCheck(n) {
  const L = legOf(n);
  n.dockBusy = true;
  try {
    const c = await dockCount(n.trip.bk.city, L.dock);
    if (S.nav !== n || n.ended || !n.legs || legOf(n) !== L || c == null) return;
    const had = L.dock.n;
    L.dock.n = c;
    if (c === 0 && had !== 0) navSay('가던 대여소에 남은 자전거가 없습니다. 화면의 다른 대여소 단추를 누르면 바꿔 드립니다', { urgent: true });
    drawLegMap(n); rideBar(n);
  } catch (e) { /* 다음에 다시 */ } finally { n.dockBusy = false; n.dockAt = Date.now(); }
}
// 자전거가 남은 다른 대여소로(지금 자리에서 다시 고른다)
async function swapDock(n) {
  if (!n || !n.legs || n.swapping || !S.me) return;
  const bk = n.trip.bk, L = legOf(n), me = { lat: S.me.lat, lon: S.me.lon, name: '현재 위치' };
  const ctl = new AbortController(), alive = () => S.nav === n && !n.ended && n.legs && legOf(n) === L;
  n.swapping = true; n.legNote = '다른 대여소를 찾는 중…'; rideBar(n);
  let msg = '';
  try {
    const D = await loadDocks(bk.city, { fresh: true, signal: ctl.signal });
    const P = planDocks(D.list, me, n.dest);
    if (!alive()) return;
    if (P.why || P.a.id === L.dock.id) msg = '가까운 곳에 자전거가 남은 다른 대여소가 없습니다';
    else {
      const legs = await dockLegs(P, me, n.dest, { pref: n.trip.pref, signal: ctl.signal, alive });
      if (!legs || !alive()) return;
      Object.assign(bk, { D, plan: P, legs });
      n.legs = legs.map(l => dressLeg({ ...l })); n.li = 0; n.dockAt = D.at;
      n.swapping = false;
      runLeg(n, 'swap');
      return;
    }
  } catch (e) { msg = '다른 대여소를 찾지 못했습니다. 잠시 뒤 다시 누르세요'; }
  finally { n.swapping = false; }
  if (!alive()) return;
  n.legNote = ''; rideBar(n); toast(msg, 3500);
}

// ── 화면 ──
// 지도: 남은 구간의 대여소와 걷는 길(점선). 지금 구간은 보통 경로선
function drawLegMap(n) {
  const rest = n.legs.slice(n.li + 1), L = legOf(n), marks = [];
  if (L.kind === 'walk1') marks.push({ ...L.dock, side: 'a', pick: true, label: '빌리기' });
  const b = n.legs.find(l => l.kind === 'ride').dock;
  if (L.kind !== 'walk2') marks.push({ ...b, side: 'b', pick: true, label: '반납' });
  MV.setDocks(marks);
  MV.setWalkLines(rest.filter(l => l.mode === 'walk').map(l => l.route.coords));
  // 다음에 탈 자전거 길도 미리 옅게 보이면 헷갈리므로 그리지 않는다
}
// 아래 막대 윗줄: 빌릴 대여소와 남은 자전거 / 빌리세요 / 반납하세요
function rideBar(n) {
  const box = $('#legbar'), nb = $('#gNext');
  if (!n || !n.legs) return;
  const L = legOf(n), app = dockApps(n.trip.bk.city)[0];
  const appBtn = () => (app ? bikeAppBtn(app, { cls: 'btn btn--sm btn--primary', bid: 'legApp', label: `${BIKE_APPS[app].name} 열기`, onOpen: id => setS('bikeApp', id) }) : null);
  let title = '', sub = '', act = null;
  if (L.kind === 'walk1') {
    title = dockShort(L.to.name);
    sub = n.legNote || (L.dock.n == null ? '빌릴 대여소 · 몇 대인지 모름' : L.dock.n ? `빌릴 대여소 · 자전거 ${L.dock.n}대` : '빌릴 대여소 · 지금 자전거 없음');
    if (L.dock.n === 0) act = h('button', { class: 'btn btn--sm btn--primary', type: 'button', id: 'btnSwapDock', disabled: !!n.swapping, onclick: () => swapDock(n) }, '다른 대여소');
  } else if (!n.moved && L.kind === 'ride') { title = '자전거를 빌리세요'; sub = '빌리고 출발하면 이어서 안내합니다'; act = appBtn(); }
  else if (!n.moved && L.kind === 'walk2') { title = '자전거를 반납하세요'; sub = '앱에서 반납됐는지 확인하세요'; act = appBtn(); }
  box.hidden = !title;
  box.classList.toggle('is-bad', L.kind === 'walk1' && L.dock.n === 0);
  box.replaceChildren(...(title ? [h('span', { class: 'legbar__ic', svg: ic('bike', 22) }), h('span', { class: 'legbar__txt' }, h('b', { text: title }), h('small', { class: 'num', text: sub })), act].filter(Boolean) : []));
  // 손으로 넘기는 단추
  const lab = L.kind === 'walk1' ? '빌렸어요' : L.kind === 'ride' && n.moved && n.li < n.legs.length - 1 ? '반납했어요' : '';      // 빌리자마자 잘못 누르지 않게 떠난 뒤에
  nb.hidden = !lab;
  if (lab) { nb.textContent = lab; nb.setAttribute('aria-label', `${lab} — 다음 구간으로 넘기기`); }
  measure(); MV.pad = guidePad(); MV.padDirty = true;
}
