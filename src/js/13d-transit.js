// ───────────────────────── 대중교통 안내 화면(v3.9) ─────────────────────────
// 길 안내와 같은 화면을 쓴다. 위 칸: 지금 할 일(걷기·타기·내리기)과 남은 거리·정거장 수, ‘그 다음’ 줄: 다음 할 일,
// 아래 막대: 남은 시간·도착 시각·남은 거리와 손으로 넘기는 단추(도착했어요·나왔어요·탔어요·내렸어요 — 위치가 잡히지 않을 때).
// 걷는 구간(v7.4)은 받아 둔 걷는 길(12h)로 도보 안내처럼 회전까지 알려 주고, 길을 벗어나면 지금 자리에서 다시 찾는다.
// 지도에는 남은 구간만 그린다. 대중교통 안내는 주행 기록·도로 학습에 넣지 않는다.
async function startTransitNav(sim) {
  const t = S.trip;
  if (!t || !t.tr || !t.tr.list.length) return;
  Voice.unlock();   // 휴대폰은 누른 순간에 음성을 깨워 둬야 한다
  enterFull();
  if (!sim && t.origin) {
    const ok = await ask('실제 안내는 현재 위치에서 출발합니다. 현재 위치 기준으로 대중교통 길을 다시 찾을까요?', { ok: '다시 찾기' });
    if (!ok) { exitFull(); return; }
    t.origin = null; renderPlan(); await computeTransit(t);
    if (!t.tr || !t.tr.list.length) { exitFull(); return; }
  }
  if (!sim && !S.me) { exitFull(); toast(GPS_BAD.includes(S.gps) ? gpsMsg('long') + ' 모의 이동은 쓸 수 있습니다.' : '현재 위치를 찾는 중입니다. 잠시 뒤 다시 눌러 주세요.', 4500); return; }
  if (S.routeCtl) S.routeCtl.abort();
  if (t.tr.wayCtl) t.tr.wayCtl.abort();
  const it = cloneTransit(t.tr.list[t.tr.sel]);
  it.destName = t.dest.label || t.dest.name;
  for (const l of it.legs) if (!l.way) l.wayT = 0;      // 받다가 멈춘 구간은 바로 다시 받는다
  const route = transitRoute(it);
  const n = S.nav = {
    sim, it, route, trip: t, dest: t.dest, stops: [], visited: 0, mode: 'transit',
    startTs: Date.now(), pred: it.time, dist0: route.distance, rr: 0, corr: 1,
    lastFixT: 0, lastSt: null, simObj: null, rerouteCtl: null, ended: false, rec: null, follow: null, cams: [], facs: [], trK: -1, wayCtl: new AbortController(), wg: null, wst: null,
  };
  // 모의 이동은 배속만큼 빨리 가는 시계로 센다(기다린 시간·내린 지 40초 같은 판단이 실제와 같게, v7.4)
  const sc = { t: Date.now(), p: performance.now() };
  const simNow = () => { const p = performance.now(), s = n.simObj; if (s && !s.paused) sc.t += (p - sc.p) * s.factor; sc.p = p; return sc.t; };
  n.tg = new TransitGuide(it, { speak: (txt, o) => navSay(txt, o), now: sim ? simNow : () => Date.now() });
  if (!sim) addRecent(t.dest);
  MV.clearRoutes();
  MV.setTripMarks(null, [], t.dest);
  MV.setAccuracy(null);
  go('guide');
  setSimBar();
  $('#app').dataset.mode = 'transit';   // 속도·단속 카메라 표시 숨김
  $('#gNext').hidden = false;
  hintButton(true);
  measure();
  MV.headingUp = store.settings.headingUp; MV.tilt = store.settings.tilt;
  MV.pitch3d = 35;
  MV.startGuideCam(guidePad());
  $('#gVoice').setAttribute('aria-pressed', store.settings.voice ? 'true' : 'false');
  $('#gVoice').innerHTML = ic(store.settings.voice ? 'vol' : 'mute', 24);
  Wake.on();
  n.tg.intro();
  renderTransit(n, n.tg.view());
  powerStart(n);              // 배터리 살피기·이어서 안내(v6.4)
  navWays(n);
  // 위치가 한동안 안 들어오면(지하철 안) 걸린 시간으로 짐작해 화면을 고친다. 남은 시간·도착 시각도 5초마다 새로
  n.watch = setInterval(() => {
    if (S.nav !== n || n.ended) return;
    navWays(n);
    const now = Date.now(), quiet = now - (n.lastFixT || n.startTs);
    const v = n.sim ? null : n.tg.tick(now);
    if (v) { renderTransit(n, v); return; }
    // 지하철을 기다리거나 타고 가는 중, 출구로 나가는 중에는 위치가 없는 것이 보통이다: ‘그 다음’ 칸을 가리지 않게 알리지 않는다(v7.4)
    if (!n.sim && quiet > 8000 && !n.tg.est && n.tg.leg.kind !== 'subway' && n.tg.out) banner('GPS 신호를 기다리는 중…');
    if (now - (n.drawnT || 0) > 5000) renderTransit(n, n.tg.view());
  }, 1000);
  if (sim) {
    n.simObj = new Sim(route, { factor: window.__simFactor || 4, onFix: fx => navFix(fx) });
    n.simObj.start();
  } else if (S.me) navFix({ ...S.me, t: Date.now() });
}

function transitFix(n, fix) {
  const v = n.tg.update(fix);
  // 아주 흐린 위치(지하에서 기지국으로 어림한 것, v7.4)로는 내 자리를 옮기지 않는다
  if (n.tg.lastFix !== fix) { renderTransit(n, v); return; }
  const st = n.wst = trailFix(n, v, fix);
  const dt = n.lastDrawT ? clamp(Date.now() - n.lastDrawT, 200, 1500) : 0;
  n.lastDrawT = Date.now(); n.lastFixT = Date.now();
  const moving = fix.speed != null && fix.speed > 0.7 && fix.heading != null && isFinite(fix.heading);
  if (st) MV.moveVeh(st.p, st.heading, { dur: dt * 1.05, arrow: true, stale: !st.on && !st.near && !st.rerouting });
  else MV.moveVeh([fix.lon, fix.lat], moving ? fix.heading : null, { dur: dt * 1.05, arrow: moving });
  renderTransit(n, v);
}

// ── 걷는 구간의 회전 안내(v7.4) ──
// 걷는 길을 아직 받지 못한 구간이 있으면 지금 구간부터 차례로 받는다(한 번에 하나, 실패하면 30초 뒤에 다시). 모의 이동은 시작할 때 있던 길로만
function navWays(n) {
  if (n.sim || n.wayBusy || n.ended || !n.it.legs.slice(n.tg.k).some(needWay)) return;
  n.wayBusy = true;
  const alive = () => S.nav === n && !n.ended;
  loadWays(n.it, { first: n.tg.k, signal: n.wayCtl.signal, alive, show: () => MV.setTransit(n.it, n.tg.k) }).finally(() => { n.wayBusy = false; });
}
// 걷는 구간마다 도보 안내(Guide)를 하나씩 쓴다. 시작하는 말·도착하는 말은 대중교통 안내(TransitGuide)가 하므로 여기서는 회전만 말한다.
// 돌려주는 값: Guide 의 상태(걷는 길이 없거나 걷는 중이 아니면 null)
function trailFix(n, v, fix) {
  const l = v.leg;
  if (v.phase !== 'walk' || !l.way) { if (n.wg) { n.wg = null; MV.setTurn(null); MV.setLink(null); } return null; }
  if (!n.wg && fix.speed > 3) return null;           // ‘내리세요’는 정류장 50m 앞에서 말한다: 아직 버스 안이다
  if (!n.wg || n.wg.way !== l.way) {
    const old = n.wg && n.wg.leg === l ? n.wg.g : null, again = !!old;          // 걷다가 다시 찾은 길
    // 다른 출구로 나왔거나 다른 자리에서 출발해 받아 둔 길에서 멀면 지금 자리에서 바로 다시 찾는다
    if (!again && !n.sim && !l.at && nearestOnLine(l.way.coords, [fix.lon, fix.lat]).d > 40 + clamp(fix.acc || 15, 5, 40)) { reTrail(n, l, fix, true); return null; }
    // 앞 길에 한 번도 닿지 못하고 또 다시 찾았으면(걷는 길이 지도에 없는 곳) 말없이, 다음 다시 찾기도 더 늦게(도보 안내와 같게)
    const miss = n.trailMiss = again && !old.matched ? (n.trailMiss || 0) + 1 : 0;
    const steps = l.way.steps.slice(), last = steps.pop();
    const route = { ...l.way, steps: [...steps, { ...last, what: l.toRide ? walkTarget(l) : last.what }] };
    const g = new Guide(route, {
      speak: (txt, o) => { if (txt.trim()) navSay(txt, o); }, event: (name, d) => { if (name === 'offroute') reTrail(n, l, d); },
      settings: () => store.settings, corr: 1, totalDur: route.duration, mode: 'walk', arriveSay: ' ', rerouted: again && !l.quiet && !miss, quiet: !again || !!l.quiet || miss > 0,
      lastReroute: again ? Date.now() : 0, rrMiss: miss, hd0: again && old.speed > 0.5 ? old.heading : null,
    });
    g.saidGap = true;                                // 정류장·출구 자리와 걷는 길이 조금 떨어진 것은 말하지 않는다(많이 떨어지면 화면에만)
    n.wg = { leg: l, way: l.way, g, route };
    g.intro();
  }
  return n.wg.g.update(fix);
}
// 걷는 길을 벗어남: 지금 자리에서 그 구간의 끝까지 다시 찾는다. quiet: 구간을 시작할 때(‘새 경로로 안내합니다’라고 하지 않는다)
async function reTrail(n, l, at, quiet = false) {
  if (n.sim || n.trailBusy) { if (n.wg) n.wg.g.rerouteFailed(); return; }
  if (quiet && Date.now() - (n.trailT || 0) < 20e3) return;
  n.trailBusy = true; n.trailT = Date.now();
  const a = { lat: at.lat, lon: at.lon };
  let ok = false;
  try {
    const r = await bikeLegRoute(a, l.to, { mode: 'walk', signal: n.wayCtl.signal });
    if (S.nav !== n || n.ended) return;
    l.quiet = quiet;
    ok = setWay(n.it, l, r, a);
    if (ok) MV.setTransit(n.it, n.tg.k);
  } catch (e) { /* 아래에서 */ }
  finally { n.trailBusy = false; }
  if (!ok && S.nav === n && n.wg) n.wg.g.rerouteFailed();
}

// 손으로 넘기는 단추의 말: 걷는 중 ‘도착했어요’, 출구로 나가는 중 ‘나왔어요’, 기다리는 중 ‘탔어요’, 타고 가는 중 ‘내렸어요’
const TR_NEXT_KO = { walk: '도착했어요', exit: '나왔어요', wait: '탔어요', ride: '내렸어요' };
// 내린 뒤 할 일(글): ‘내려서 6번 출구’·‘내려서 5호선으로’
const thenText = nx => (!nx ? '' : nx.exit ? `내려서 ${nx.exit.no}번 출구` : nx.xfer ? `내려서 ${josa(rideName(nx), '으로/로')}` : '');
function renderTransit(n, v) {
  if (!n || n.ended) return;
  n.drawnT = Date.now();
  const l = v.leg, ride = l.kind !== 'walk';
  if (n.trK !== v.k) { n.trK = v.k; MV.setTransit(n.it, v.k); }      // 지난 구간은 지도에서 지운다
  const wst = v.phase === 'walk' && n.wg && n.wg.leg === l ? n.wst : null;                 // 걷는 길 안내의 상태(v7.4)
  const turn = wst && wst.next.kind !== 'arrive' && !wst.arrived ? wst.next : null;        // 도착 전에 돌 곳
  // 위 칸: 아이콘(탄 곳은 노선 색 바탕, 출구로 나가는 중은 역의 표지처럼 노란 바탕, 걷다가 돌 곳이 있으면 회전 그림)
  const kind = v.arrived ? 'arrive' : ride ? (isRail(l) ? 'subway' : 'bus') : l.far ? 'nav' : v.phase === 'exit' ? 'exit' : turn ? 'turn' : 'walk';      // ‘이동’(v4.7)은 걷는 그림 대신 화살표
  const color = ride && !v.arrived ? l.lines[0].color : '';
  const ico = $('#mpIcon'), key = kind === 'turn' ? kind + turn.kind + turn.at + n.wg.route.id : kind + color;
  if (ico.dataset.k !== key) {
    ico.dataset.k = key;
    ico.innerHTML = kind === 'arrive' ? iconFor({ kind: 'arrive' }, 64) : kind === 'turn' ? iconFor(turn, 64) : `<span class="tric${color ? ' tric--ride' : kind === 'exit' ? ' tric--exit' : ''}"${color ? ` style="--c:${color}"` : ''}>${ic(kind === 'exit' ? 'walk' : kind, 44)}</span>`;
  }
  if (wst) { MV.setTurn(n.wg.route, turn && wst.nextDist < 700 ? turn : null); MV.setLink(wst.link || null); }
  const destName = n.dest.label || n.dest.name;
  let big = { n: '', u: '' }, title = '', sub = '';
  const nxRide = !ride ? l.toRide : null, rideInfo = nxRide ? [nxRide.kind === 'bus' ? `${rideName(nxRide)} 버스` : rideName(nxRide), wayText(nxRide)].filter(Boolean).join(' · ') : '';
  if (v.arrived) { title = destName; sub = '도착했습니다'; }
  else if (v.phase === 'exit') {
    // 지하철에서 내려 출구로(v7.4)
    big = { n: l.exit.no, u: '번 출구' };
    title = v.est ? `${l.exit.st}에서 내려 밖으로` : `${l.exit.st} 밖으로 나가기`;      // 짐작이면 아직 열차 안일 수도 있다
    sub = `나가서 ${l.len < 30 ? '바로 앞 ' : ''}${l.toRide ? walkTarget(l) : destName}${l.len < 30 ? '' : `까지 ${fmtDistStr(l.len)}`}${v.est ? ' (예상)' : ''}`;
  } else if (turn) {
    // 걷는 길의 다음 회전. 아랫줄에 어디까지 얼마나 남았는지
    const s = showStep(turn);
    big = fmtDist(wst.nextDist); title = s.title;
    sub = `${l.toRide ? walkTarget(l) : destName}까지 ${fmtDistStr(v.dist)}`;
  } else if (!ride) {
    big = fmtDist(v.dist);
    // 먼 길(v4.7)에서 역·터미널까지 이어 붙이지 못한 구간은 ‘이동’(걸어가라고 하지 않는다)
    const go = l.far ? '이동' : '걷기';
    title = l.toRide ? `${walkTarget(l)}까지 ${go}` : `${destName}까지 ${go}`;
    sub = !nxRide ? (n.dest.addr || '') : [rideInfo, nxRide.interval && (nxRide.kind === 'bus' || nxRide.inter) ? `배차 약 ${nxRide.interval}분` : ''].filter(Boolean).join(' · ');
    if (l.far) sub = ['지하철·버스나 택시로', sub].filter(Boolean).join(' · ');
  } else {
    const k = rideKo(l);
    big = l.inter ? fmtDist(v.dist) : { n: String(v.left), u: k.unit };
    if (v.phase === 'wait') {
      title = l.xfer ? `${josa(rideName(l), '으로/로')} 갈아타기` : l.kind === 'bus' ? `${rideName(l)} 버스 타기` : `${rideName(l)} 타기`;
      sub = [stopText(l, l.from) + (l.ars ? `(${l.ars})` : ''), wayText(l), doorText(l), l.xfer ? `걷기 약 ${Math.max(1, Math.round(l.xfer.t / 60))}분` : l.interval ? `배차 약 ${l.interval}분` : ''].filter(Boolean).join(' · ') + (v.est ? ' (예상)' : '');
    } else if (l.inter) {
      // 도시간(열차·고속버스): 중간 역을 모르므로 내릴 역까지 거리와 도착 예정 시각
      title = `${stName(l, l.to)}에서 내리기`;
      sub = `${rideName(l)} · ${fmtClock(Date.now() + v.legRem * 1000)} 도착 예정${v.est ? ' (예상)' : ''}`;
    } else {
      title = `${stName(l, l.to)}에서 내리기`;
      sub = [`${v.left <= 1 ? '이번' : '다음'} ${k.stop === '정류장' ? '정류장' : '역'}: ${stName(l, nextStop(l, n.tg.p))}${v.est ? ' (예상)' : ''}`, thenText(v.next), doorText(l)].filter(Boolean).join(' · ');
    }
  }
  $('#mpDist').textContent = big.n; $('#mpUnit').textContent = big.u;
  $('#mpTitle').textContent = title;
  $('#mpSub').textContent = sub;
  $('#mpGl').hidden = true;
  $('#mpanel').dataset.hw = '0';
  $('#mpanel').dataset.door = ride && !v.arrived && doorText(l) ? '1' : '0';      // 타는 문이 있으면 아랫줄을 세 줄까지(잘리지 않게)
  // 그 다음 할 일
  const nh = $('#nexthint'), nx = v.next;
  if (nx && !v.arrived) {
    // 처음 타는 것은 ‘타기’, 그 뒤는 ‘갈아타기’
    const first = n.it.legs.find(x => x.kind !== 'walk');
    const rideWord = r => { const nm = rideName(r) + (r.kind === 'bus' ? ' 버스' : ''); return r === first ? `${nm} 타기` : `${josa(nm, '으로/로')} 갈아타기`; };
    const min = Math.max(1, Math.round(nx.time / 60)), end = nx.kind === 'walk' && !nx.toRide;
    const what = nx.kind !== 'walk' ? rideWord(nx) : nx.exit ? (end ? `목적지까지 ${min}분` : rideWord(nx.toRide)) : `${nx.far ? '이동' : '걸어서'} ${min}분 · ${end ? '목적지' : rideWord(nx.toRide)}`;
    // 나갈 출구가 있으면 그 번호표를 먼저(v7.4)
    nh.replaceChildren(h('span', { text: '그 다음' }), nx.exit ? h('span', null, exitBadge(nx.exit.no + '번 출구')) : h('span', { svg: ic(nx.kind === 'walk' ? (nx.far ? 'nav' : 'walk') : isRail(nx) ? 'subway' : 'bus', 24) }), h('span', { text: what }), h('span', { class: 'nexthint__more', 'aria-hidden': 'true', text: '›' }));
    nh.setAttribute('aria-label', `그 다음 ${nx.exit ? nx.exit.no + '번 출구 ' : ''}${what} — 눌러서 가는 방법 모두 보기`);
    nh.hidden = false;
  } else nh.hidden = true;
  // 아래 막대
  const tt = fmtDur(v.rem);
  if ($('#gTime').textContent !== tt) { $('#gTime').textContent = tt; fitTime(); }
  $('#gEta').textContent = fmtClock(Date.now() + v.rem * 1000);
  $('#gDist').textContent = fmtDistStr(v.remD);
  const nb = $('#gNext');
  nb.hidden = v.arrived;
  const lab = TR_NEXT_KO[v.phase] || '다음';
  if (nb.textContent !== lab) { nb.textContent = lab; nb.setAttribute('aria-label', `${lab} — 다음 단계로 넘기기`); }
  // 알림 띠. 짐작하는 중이라는 알림은 8초만(‘그 다음’ 칸을 가린다 — 그 뒤로는 아랫줄의 ‘(예상)’으로, v7.4)
  n.estT = v.est ? n.estT || Date.now() : 0;
  if (v.est) banner(Date.now() - n.estT < 8000 ? '위치가 잡히지 않아 걸린 시간으로 짐작합니다' : null);
  else if (wst && wst.rerouting) banner('걷는 길을 다시 찾는 중…');
  else if (wst && wst.near && wst.join && wst.off > 45) banner(`점선을 따라 경로로 가세요 · ${fmtDistStr(wst.off)}`);
  else if (v.off) banner('안내하는 길에서 벗어났습니다. 끝내고 다시 찾을 수 있습니다');
  else banner(null);
  // 지도: 걸을 때는 골목까지 크게, 버스는 동네, 지하철은 넓게
  MV.zoomTarget = v.arrived ? 17.5 : !ride ? (l.far ? 13.5 : v.dist < 60 || (turn && wst.nextDist < 60) ? 18.2 : 17.6) : v.phase === 'wait' ? 17 : l.inter ? 10.5 : isRail(l) ? 14.2 : 15.6;
  $('#btnRecenter').hidden = MV.follow;
  if ($('#mpanel').offsetHeight + 'px' !== $('#app').style.getPropertyValue('--mp-h')) measure();
  if (v.arrived && !n.arriveT) n.arriveT = setTimeout(() => finishNav(true), 3500);
}
function transitSkip() {
  const n = S.nav;
  if (!n || !n.tg || n.ended) return;
  const v = n.tg.skip();
  if (n.wg && n.wg.leg !== v.leg) { n.wg = n.wst = null; MV.setTurn(null); MV.setLink(null); }
  renderTransit(n, v);
}

// 설정 → 대중교통: ODsay 키(이 기기에만 저장)와 시험(서울역 → 서울시청 길을 한 번 찾아 본다)
// 키를 바꾸면 받아 둔 길은 버리고, 대중교통 경로 화면에서 연 설정이면 닫을 때 다시 찾는다
// 경로 화면에서 바로: 설정을 열고 ODsay 키 칸으로
function openTransitKey() {
  openSettings();
  const inp = document.getElementById('odsayKey');
  if (inp) { inp.scrollIntoView({ block: 'center' }); try { inp.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }
}
function keyChanged() { _trCache.clear(); _trCity.clear(); if (S.trip && S.trip.tr) S.trip.tr.stale = true; STT.i = null; }      // 역 카드의 열차 시간도 새 키로
function transitGroup(st) {
  const msg = h('span', { class: 'muted', id: 'odsayMsg', style: 'font-size:12.5px;display:block', 'aria-live': 'polite', text: st.odsayKey ? '키가 저장되어 있습니다.' : '' });
  const inp = h('input', { class: 'field field--wide', type: 'text', id: 'odsayKey', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'ODsay 키 붙여넣기', value: st.odsayKey, 'aria-label': 'ODsay 대중교통 API 키',
    onchange: e => { setS('odsayKey', e.target.value.trim()); e.target.value = store.settings.odsayKey; keyChanged(); msg.textContent = store.settings.odsayKey ? '저장했습니다. ‘시험’으로 확인해 보세요.' : '키를 지웠습니다. 대중교통은 카카오맵·네이버 지도로 넘깁니다.'; } });
  const test = h('button', { class: 'btn btn--sm', type: 'button', id: 'odsayTest', text: '시험', onclick: async () => {
    if (inp.value.trim() !== store.settings.odsayKey) { setS('odsayKey', inp.value.trim()); keyChanged(); }
    if (!odKey()) { msg.textContent = '먼저 키를 넣으세요.'; return; }
    msg.textContent = '확인하는 중…';
    try {
      const list = await findTransit({ lat: 37.5547, lon: 126.9707 }, { lat: 37.5663, lon: 126.9779 });
      msg.textContent = `됩니다. 시험 길(서울역 → 서울시청)을 ${list.length}가지 받았습니다.`;
    } catch (e) { msg.textContent = e.msg || '확인하지 못했습니다.'; }
  } });
  return h('section', { class: 'group' }, h('h2', { text: '대중교통' }),
    h('div', { class: 'row' },
      h('div', { class: 'row__label' }, h('b', { text: 'ODsay 대중교통 API 키' }),
        h('span', null, '넣으면 경로 화면의 ‘대중교통’에서 버스·지하철 길(환승·요금·걸리는 시간)을 이 앱 안에서 찾고, 안내 중에 탈 곳·내릴 곳·나갈 출구를 알려 줍니다. 지하철 노선도의 역 카드에는 다음 열차(시간표)를 보여 줍니다. 없으면 카카오맵·네이버 지도로 넘깁니다. ',
          h('a', { href: 'https://lab.odsay.com', target: '_blank', rel: 'noopener', text: 'ODsay LAB' }),
          `에서 가입하고 애플리케이션을 등록할 때 플랫폼은 Web, URI 에 ${vwDomain()} 를 적으세요. 무료 체험은 하루 호출 수가 정해져 있습니다. 키는 이 기기에만 저장됩니다.`)),
      h('div', { style: 'flex:1 1 100%;display:flex;gap:8px;align-items:center' }, inp, test),
      h('div', { style: 'flex:1 1 100%;margin-top:-6px' }, msg)));
}
