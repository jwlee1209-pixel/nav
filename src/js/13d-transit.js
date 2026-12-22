// ───────────────────────── 대중교통 안내 화면(v3.9) ─────────────────────────
// 길 안내와 같은 화면을 쓴다. 위 칸: 지금 할 일(걷기·타기·내리기)과 남은 거리·정거장 수, ‘그 다음’ 줄: 다음 할 일,
// 아래 막대: 남은 시간·도착 시각·남은 거리와 손으로 넘기는 단추(도착했어요·탔어요·내렸어요 — 위치가 잡히지 않을 때).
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
  const it = t.tr.list[t.tr.sel];
  it.destName = t.dest.label || t.dest.name;
  const route = transitRoute(it);
  const n = S.nav = {
    sim, it, route, trip: t, dest: t.dest, stops: [], visited: 0, mode: 'transit',
    startTs: Date.now(), pred: it.time, dist0: route.distance, rr: 0, corr: 1,
    lastFixT: 0, lastSt: null, simObj: null, rerouteCtl: null, ended: false, rec: null, follow: null, cams: [], facs: [], trK: -1,
  };
  n.tg = new TransitGuide(it, { speak: (txt, o) => navSay(txt, o) });
  if (!sim) addRecent(t.dest);
  MV.clearRoutes();
  MV.setTripMarks(null, [], t.dest);
  MV.setAccuracy(null);
  go('guide');
  setSimBar();
  $('#app').dataset.mode = 'transit';   // 속도·단속 카메라 표시 숨김
  $('#gNext').hidden = false;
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
  // 위치가 한동안 안 들어오면(지하철 안) 걸린 시간으로 짐작해 화면을 고친다. 남은 시간·도착 시각도 5초마다 새로
  n.watch = setInterval(() => {
    if (S.nav !== n || n.ended) return;
    const now = Date.now(), quiet = now - (n.lastFixT || n.startTs);
    const v = n.sim ? null : n.tg.tick(now);
    if (v) { renderTransit(n, v); return; }
    if (!n.sim && quiet > 8000 && !n.tg.est) banner('GPS 신호를 기다리는 중…');
    if (now - (n.drawnT || 0) > 5000) renderTransit(n, n.tg.view(now));
  }, 1000);
  if (sim) {
    n.simObj = new Sim(route, { factor: window.__simFactor || 4, onFix: fx => navFix(fx) });
    n.simObj.start();
  } else if (S.me) navFix({ ...S.me, t: Date.now() });
}

function transitFix(n, fix) {
  const v = n.tg.update(fix);
  const dt = n.lastDrawT ? clamp(Date.now() - n.lastDrawT, 200, 1500) : 0;
  n.lastDrawT = Date.now(); n.lastFixT = Date.now();
  const moving = fix.speed != null && fix.speed > 0.7 && fix.heading != null && isFinite(fix.heading);
  MV.moveVeh([fix.lon, fix.lat], moving ? fix.heading : null, { dur: dt * 1.05, arrow: moving });
  renderTransit(n, v);
}

// 손으로 넘기는 단추의 말: 걷는 중 ‘도착했어요’, 기다리는 중 ‘탔어요’, 타고 가는 중 ‘내렸어요’
const TR_NEXT_KO = { walk: '도착했어요', wait: '탔어요', ride: '내렸어요' };
function renderTransit(n, v) {
  if (!n || n.ended) return;
  n.drawnT = Date.now();
  const l = v.leg, ride = l.kind !== 'walk';
  if (n.trK !== v.k) { n.trK = v.k; MV.setTransit(n.it, v.k); }      // 지난 구간은 지도에서 지운다
  // 위 칸: 아이콘(탄 곳은 노선 색 바탕)
  const kind = v.arrived ? 'arrive' : ride ? (isRail(l) ? 'subway' : 'bus') : l.far ? 'nav' : 'walk';      // ‘이동’(v4.7)은 걷는 그림 대신 화살표
  const color = ride && !v.arrived ? l.lines[0].color : '';
  const ico = $('#mpIcon');
  if (ico.dataset.k !== kind + color) {
    ico.dataset.k = kind + color;
    ico.innerHTML = kind === 'arrive' ? iconFor({ kind: 'arrive' }, 64) : `<span class="tric${color ? ' tric--ride' : ''}"${color ? ` style="--c:${color}"` : ''}>${ic(kind, 44)}</span>`;
  }
  const destName = n.dest.label || n.dest.name;
  let big = { n: '', u: '' }, title = '', sub = '';
  if (v.arrived) { title = destName; sub = '도착했습니다'; }
  else if (!ride) {
    big = fmtDist(v.dist);
    // 먼 길(v4.7)에서 역·터미널까지 이어 붙이지 못한 구간은 ‘이동’(걸어가라고 하지 않는다)
    const go = l.far ? '이동' : '걷기';
    title = l.toRide ? `${walkTarget(l)}까지 ${go}` : `${destName}까지 ${go}`;
    const nx = l.toRide;
    sub = !nx ? (n.dest.addr || '') : [nx.kind === 'bus' ? `${rideName(nx)} 버스` : rideName(nx), nx.way ? `${nx.way} 방면` : '', nx.interval && (nx.kind === 'bus' || nx.inter) ? `배차 약 ${nx.interval}분` : ''].filter(Boolean).join(' · ');
    if (l.far) sub = ['지하철·버스나 택시로', sub].filter(Boolean).join(' · ');
  } else {
    const k = rideKo(l), stops = l.stops, nn = stops.length - 1;
    big = l.inter ? fmtDist(v.dist) : { n: String(v.left), u: k.unit };
    if (v.phase === 'wait') {
      title = l.kind === 'bus' ? `${rideName(l)} 버스 타기` : `${rideName(l)} 타기`;
      sub = [l.kind === 'bus' ? `${l.from.name} 정류장` : stName(l, l.from), l.way ? `${l.way} 방면` : '', l.interval ? `배차 약 ${l.interval}분` : ''].filter(Boolean).join(' · ');
    } else if (l.inter) {
      // 도시간(열차·고속버스): 중간 역을 모르므로 내릴 역까지 거리와 도착 예정 시각
      title = `${stName(l, l.to)}에서 내리기`;
      sub = `${rideName(l)} · ${fmtClock(Date.now() + v.legRem * 1000)} 도착 예정${v.est ? ' (예상)' : ''}`;
    } else {
      title = `${stName(l, l.to)}에서 내리기`;
      const nxt = stops[Math.min(nn, n.tg.p + 1)];
      sub = `${v.left <= 1 ? '이번' : '다음'} ${k.stop === '정류장' ? '정류장' : '역'}: ${stName(l, nxt)}${v.est ? ' (예상)' : ''}`;
    }
  }
  $('#mpDist').textContent = big.n; $('#mpUnit').textContent = big.u;
  $('#mpTitle').textContent = title;
  $('#mpSub').textContent = sub;
  $('#mpGl').hidden = true;
  $('#mpanel').dataset.hw = '0';
  // 그 다음 할 일
  const nh = $('#nexthint'), nx = v.next;
  if (nx && !v.arrived) {
    // 처음 타는 것은 ‘타기’, 그 뒤는 ‘갈아타기’
    const first = n.it.legs.find(x => x.kind !== 'walk');
    const rideWord = r => { const nm = rideName(r) + (r.kind === 'bus' ? ' 버스' : ''); return r === first ? `${nm} 타기` : `${josa(nm, '으로/로')} 갈아타기`; };
    const what = nx.kind === 'walk' ? `${nx.far ? '이동' : '걸어서'} ${Math.max(1, Math.round(nx.time / 60))}분 · ${nx.toRide ? rideWord(nx.toRide) : '목적지'}` : rideWord(nx);
    nh.replaceChildren(h('span', { text: '그 다음' }), h('span', { svg: ic(nx.kind === 'walk' ? (nx.far ? 'nav' : 'walk') : isRail(nx) ? 'subway' : 'bus', 24) }), h('span', { text: what }));
    nh.hidden = false;
  } else nh.hidden = true;
  // 아래 막대
  const tt = fmtDur(v.rem);
  if ($('#gTime').textContent !== tt) { $('#gTime').textContent = tt; fitTime(); }
  $('#gEta').textContent = fmtClock(v.eta);
  $('#gDist').textContent = fmtDistStr(v.remD);
  const nb = $('#gNext');
  nb.hidden = v.arrived;
  const lab = TR_NEXT_KO[v.phase] || '다음';
  if (nb.textContent !== lab) { nb.textContent = lab; nb.setAttribute('aria-label', `${lab} — 다음 단계로 넘기기`); }
  // 알림 띠
  if (v.est) banner('위치가 잡히지 않아 걸린 시간으로 짐작합니다');
  else if (v.off) banner('안내하는 길에서 벗어났습니다. 끝내고 다시 찾을 수 있습니다');
  else banner(null);
  // 지도: 걸을 때는 골목까지 크게, 버스는 동네, 지하철은 넓게
  MV.zoomTarget = v.arrived ? 17.5 : !ride ? (l.far ? 13.5 : v.dist < 60 ? 18.2 : 17.6) : v.phase === 'wait' ? 17 : l.inter ? 10.5 : isRail(l) ? 14.2 : 15.6;
  $('#btnRecenter').hidden = MV.follow;
  if ($('#mpanel').offsetHeight + 'px' !== $('#app').style.getPropertyValue('--mp-h')) measure();
  if (v.arrived && !n.arriveT) n.arriveT = setTimeout(() => finishNav(true), 3500);
}
function transitSkip() {
  const n = S.nav;
  if (!n || !n.tg || n.ended) return;
  renderTransit(n, n.tg.skip());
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
        h('span', null, '넣으면 경로 화면의 ‘대중교통’에서 버스·지하철 길(환승·요금·걸리는 시간)을 이 앱 안에서 찾고, 안내 중에 탈 곳·내릴 곳을 알려 줍니다. 지하철 노선도의 역 카드에는 다음 열차(시간표)를 보여 줍니다. 없으면 카카오맵·네이버 지도로 넘깁니다. ',
          h('a', { href: 'https://lab.odsay.com', target: '_blank', rel: 'noopener', text: 'ODsay LAB' }),
          `에서 가입하고 애플리케이션을 등록할 때 플랫폼은 Web, URI 에 ${vwDomain()} 를 적으세요. 무료 체험은 하루 호출 수가 정해져 있습니다. 키는 이 기기에만 저장됩니다.`)),
      h('div', { style: 'flex:1 1 100%;display:flex;gap:8px;align-items:center' }, inp, test),
      h('div', { style: 'flex:1 1 100%;margin-top:-6px' }, msg)));
}
