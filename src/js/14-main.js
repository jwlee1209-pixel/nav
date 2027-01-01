// ───────────────────────── 시작 ─────────────────────────
function bindUI() {
  $('#qGo').innerHTML = ic('search', 22);
  $('#qClear').innerHTML = ic('close', 22);
  $('#btnSettings').innerHTML = ic('gear', 24);
  $('#btnLocate').innerHTML = ic('locate', 24);
  $('#btnNorth').innerHTML = ic('north', 22, true);
  $('#btnSubway').replaceChildren(h('span', { svg: ic('subway', 20) }), '지하철');
  $('#btnSubway').onclick = openSubway;
  $('#btnRecenter').replaceChildren(h('span', { svg: ic('nav', 20, true) }), '현위치로');
  $('#gOverview').innerHTML = ic('overview', 24);
  $('#gFuel').innerHTML = ic('pump', 24);
  $('#gFuel').onclick = () => { if (S.nav) openFuel(); };
  $('#grip').onclick = () => { const z = $('#sheet').dataset.size; setSheetSize(z === 'peek' ? 'full' : 'peek'); };   // 접기·크게 → 보통, 보통 → 크게
  initSheetDrag();
  initPlanDrag();

  const q = $('#q');
  q.addEventListener('focus', () => { if (S.screen === 'home' || S.screen === 'place') { S.results = null; go('search'); } });
  q.addEventListener('input', () => { if (S.screen !== 'search') go('search'); else if (!S.searching) { if (S.results && q.value.trim() !== S.lastQuery) S.results = null; renderSheet(); } });
  q.addEventListener('keydown', e => { if (e.key === 'Escape') back(); });
  $('#searchForm').addEventListener('submit', e => { e.preventDefault(); setTimeout(doSearch, 0); });
  $('#qClear').onclick = () => { dropSearch(); back(); };
  $('#btnSettings').onclick = openSettings;

  $('#btnLocate').onclick = () => {
    // 한 번 거절했거나 위치가 꺼져 있었어도 누르면 다시 청한다(v7.0) — 그사이 허용했거나 켰을 수 있다
    if (!S.me && ['idle', 'denied', 'unavail'].includes(S.gps)) { GPS.tell = true; GPS.start(); }
    if (!S.me) { toast(gpsMsg('long') || '현재 위치를 찾는 중입니다…', 4500); return; }
    if (meOld()) GPS.ask();
    if (S.subway && SUBV.pin) subToMe(false);      // 지하철 노선도: 핀을 빼고 내 위치 기준으로
    S.followHome = true; MV.follow = true;
    MV.map.easeTo({ center: [S.me.lon, S.me.lat], zoom: Math.max(MV.map.getZoom(), 16), bearing: 0, pitch: 0, duration: 600 });
    $('#btnLocate').setAttribute('aria-pressed', 'true');
  };
  $('#btnNorth').onclick = () => MV.map.easeTo({ bearing: 0, pitch: 0, duration: 400 });
  MV.map.on('rotate', () => { $('#btnNorth').hidden = S.screen === 'guide' || Math.abs(MV.map.getBearing()) < 1; });

  // 안내 중 조작
  let recenterT = 0;
  MV.onUserMove = () => {
    if (S.screen === 'guide') {
      MV.follow = false; $('#btnRecenter').hidden = false;
      clearTimeout(recenterT);
      recenterT = setTimeout(() => { if (S.nav) { MV.follow = true; MV.padDirty = true; $('#btnRecenter').hidden = true; } }, 12000);
    } else { MV.follow = false; S.followHome = false; S.mapMoved = true; $('#btnLocate').setAttribute('aria-pressed', 'false'); }
  };
  $('#btnRecenter').onclick = () => { MV.follow = true; MV.padDirty = true; $('#btnRecenter').hidden = true; };
  $('#facbox').onclick = openFacList;
  $('#gOverview').onclick = () => {
    const n = S.nav; if (!n) return;
    MV.follow = false; $('#btnRecenter').hidden = false;
    const st = n.lastSt;
    const rest = st ? sliceLine(n.route.coords, n.route.cum, st.d, n.route.cum[n.route.cum.length - 1]) : n.route.coords;
    MV.fit(rest.filter((_, i) => i % 5 === 0).concat([rest[rest.length - 1]]), { padding: innerWidth >= 760 ? { top: 60, bottom: 60, left: 450, right: 60 } : { top: ($('#mpanel').offsetHeight || 120) + 30, bottom: ($('#gbar').offsetHeight || 90) + 30, left: 40, right: 40 } });
    clearTimeout(recenterT);
    recenterT = setTimeout(() => { if (S.nav) { MV.follow = true; MV.padDirty = true; $('#btnRecenter').hidden = true; } }, 12000);
  };
  $('#gVoice').onclick = () => {
    const v = !store.settings.voice; setS('voice', v);
    if (!v) Voice.stop(); else Voice.unlock();
    $('#gVoice').setAttribute('aria-pressed', v ? 'true' : 'false');
    $('#gVoice').innerHTML = ic(v ? 'vol' : 'mute', 24);
    toast(v ? '음성 안내를 켰습니다' : '음성 안내를 껐습니다');
  };
  $('#gEnd').onclick = async () => { if (await ask('길 안내를 끝낼까요?', { ok: '안내 종료', danger: true })) finishNav(false); };
  $('#gNext').onclick = () => (S.nav && S.nav.legs ? legSkip() : transitSkip());     // 대중교통 안내: 도착했어요·탔어요·내렸어요, 대여소 자전거(v6.3): 빌렸어요·반납했어요

  // 지도 길게 누르기 / 오른쪽 클릭 → 그 위치 장소 카드
  MV.onLongPress = async ll => {
    if (S.screen === 'guide') return;
    // 차량 경로 화면: 길게 누른 곳을 지나는 곳으로 넣을지, 예전처럼 그곳 장소 카드를 볼지.
    // 이미 넣은 곳이 있으면 묻지 않고 하나 더 넣는다(그곳들을 누른 차례대로 모두 지나는 길)
    const t = S.trip;
    if (S.screen === 'preview' && canPass(t)) {
      if (t.pass && t.pass.length) { addPass(t, ll); return; }
      const a = await ask(`길게 누른 곳을 지나가는 길을 찾을까요? 여러 곳을 누르면 누른 차례대로 모두 지나는 ${passWord(t)}을 찾습니다. (예: 그 고속도로를 타는 길) 넣은 곳은 지도의 번호를 누르면 뺄 수 있습니다.`, { ok: '지나는 곳 넣기', alt: '장소 보기' });
      if (a === true) { if (S.trip === t && canPass(t)) addPass(t, ll); return; }
      if (a !== 'alt') return;
    }
    // 지하철 노선도(v4.3): 누른 곳에 핀을 꽂아 기준점으로 — 카드에 그곳에서 가까운 역, 지도에 고리·점선
    const tap = !!S.subway;
    if (tap) setSubPin(ll);
    const p0 = { name: '선택한 위치', addr: '주소를 찾는 중…', lat: ll.lat, lon: ll.lng, cat: '', tap };
    openPlace(p0);
    try {
      const p = await reversePlace(ll.lng, ll.lat);
      if (S.place === p0) { S.place = { ...p, name: p.name || '선택한 위치', tap }; renderSheet(); }
    } catch (e) { /* 이름 없이 둔다 */ }
  };
  MV.onRouteClick = idx => { if (S.screen === 'preview' && S.trip) selectRoute(+idx); };
  // 지도의 지나는 곳 번호를 누르면 그곳을 뺀다(v5.1 — 알림의 ‘되돌리기’로 되돌림). 안내 중에는 그대로
  MV.onPassClick = p => { const t = S.trip; if (S.screen === 'preview' && t && t.pass && t.pass.includes(p)) removePass(t, p); };
  MV.onDockClick = i => { const t = S.trip; if (S.screen === 'preview' && isDock(t)) pickDockAt(t, i); };      // 자전거 대여소(v6.3)
  MV.onSubClick = i => { if (S.subway && (S.screen === 'subway' || S.screen === 'place')) openStation(i); };
  MV.onSubTap = ll => { if (S.subway && S.screen === 'subway') setSubPin(ll); };      // 노선도에서 지도의 빈 곳 → 그곳에 핀
  MV.onLines = pickLines;       // 지나간 길 겹쳐 보기(v6.2)
  MV.onHitClick = i => { if (S.results && S.results.items[i]) openPlace(S.results.items[i]); };
  MV.onPtClick = pr => { if (S.screen === 'guide') return; openPlace({ name: pr.pname, label: pr.kind === 'home' ? '집' : pr.kind === 'work' ? '회사' : '', addr: pr.addr, lat: +pr.lat, lon: +pr.lon }); };
  let mapErrShown = false;
  MV.onError = e => {
    if (e && /^traffic/.test(e.sourceId || '')) { Traffic.onErr(e); return; }   // 실시간 교통 타일은 따로(지도 타일 알림과 섞지 않게)
    const msg = String((e && e.error && (e.error.message || e.error.status)) || '');
    if (!mapErrShown && (e.sourceId === 'omt' || /openfreemap|Failed to fetch|NetworkError/i.test(msg))) { mapErrShown = true; toast('지도 타일을 불러오지 못했습니다. 인터넷 연결을 확인하세요.', 4000); }
  };

  // 캡션: 방금 나온 안내 문장(소리를 끈 상태에서도 볼 수 있게)
  let capT = 0;
  Voice.on((k, text) => {
    if (k !== 'say' || S.screen !== 'guide') return;
    const c = $('#caption'); c.textContent = text; c.hidden = false;
    clearTimeout(capT); capT = setTimeout(() => { c.hidden = true; }, 5000);
  });
  addEventListener('resize', () => { applyWin(); planTurn(); measure(); if (S.nav) { MV.pad = guidePad(); MV.padDirty = true; } });
}

function boot() {
  loadStore();
  // 다른 창에서 저장한 즐겨찾기·설정을 이 창에도(v7.0). 잠들어 있던 창은 알림을 못 받을 수 있어 다시 보일 때도 본다
  const pulled = () => { if (!pullStore()) return; refreshPts(); applyTheme(); if (S.screen === 'home') renderSheet(true); };
  addEventListener('storage', e => { if (e.key === STORE_KEY) pulled(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pulled(); });
  Voice.init();
  applyWin();   // 작은 창(팝업 화면·화면 분할)이면 처음부터 줄인 화면으로
  const mode = applyTheme();
  try {
    MV.init($('#map'), mode, store.view);
  } catch (e) {
    $('#boot').textContent = '지도를 표시할 수 없습니다. 이 브라우저에서 WebGL(그래픽 가속)이 꺼져 있는지 확인하세요.';
    return;
  }
  bindUI();
  Traffic.init();
  initAutoBackup();
  initBattery(); initDim(); initResume();      // 배터리 방전 대비(v6.4)
  MV.whenLoaded(refreshPts);
  go('home');
  initA2hs();
  GPS.start();
  setInterval(() => { if (store.settings.theme === 'auto') applyTheme(); if (S.screen === 'home') renderChips(); }, 60000);
  const bootEl = $('#boot');
  const hide = () => { bootEl.style.opacity = '0'; setTimeout(() => bootEl.remove(), 300); };
  MV.whenLoaded(hide);
  setTimeout(() => { if (document.body.contains(bootEl)) hide(); }, 6000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { /* 없어도 동작 */ });
  CamDB.load().then(() => {
    if (!CamDB.ready) return;
    if (S.trip && S.trip.routes.length && S.trip.mode !== 'bike') { attachCams(S.trip.routes); MV.setCams(S.trip.routes[S.trip.sel].cams); if (S.screen === 'preview') renderSheet(); }
    if (S.nav && !S.nav.cams.length) setNavCams(S.nav.route);
  });
  // 주행 기록 보관함(v6.0): 읽고(예전 기록·지나간 길 옮기기) 끝내지 못한 지난 주행을 기록한다. 다른 창에서 아직 달리는 중일 수 있어
  // 방금 적힌 것은 45초 뒤에 다시 본다
  const recovered = t => {
    if (!t) return;
    nameTripEnds(t);
    toast(`끝내지 못한 지난 주행을 기록했습니다 · ${fmtDistStr(tripLen(t))}`, 5000, { label: '보기', fn: () => openTripView(t) });
  };
  archLoad().then(() => {
    recovered(recoverLive());
    if (S.screen === 'home' && S.homeTab === 'trips') renderSheet();
  });
  setTimeout(() => { if (!S.nav && !S.rec) { recovered(recoverLive()); if (S.screen === 'home' && !$('#resumeCard') && resumeLoad()) renderSheet(true); } }, 46000);
  // 예전 버전이 영문으로 저장한 장소 이름·주소를 한글로(한 번만, 지도를 띄운 뒤 천천히)
  setTimeout(() => {
    if (navigator.onLine === false) return;
    fixSavedNames().then(n => {
      if (!n) return;
      refreshPts();
      if (S.screen === 'home') { renderSheet(); renderChips(); }
      toast('저장된 장소 이름·주소를 한글로 바꿨습니다');
    }).catch(() => { /* 다음에 다시 */ });
  }, 4000);
  window.__navi = { S, store, MV, Traffic, RT, ttRemain, Voice, navFix, startTrip, finishNav, applyTheme, openSettings, openPlaces, onPos, reversePlace, searchPlaces, renderSheet, renderChips, setSheetSize, addToHome, ENV, openSubway, SUBV, setSubPin, subToMe, STT, subTimesTick, openPlace, ICV,
    legSkip, nextLeg, pickDock, bikeLegsOf, _docks,
    BAT, DIM, CHG, batWatch, setDim, dimPeek, openPower, resumeLoad, loadCharge, aheadSay,
    CT, openCanteens, cantAll, cantOpen,
    FU, FuelDB, openFuel, fuelNear, fuelWay, fuelRoute, EXIT_DOORS,
    TF, findTrips, monthSums, openTripLines, pickLines, exportFile, backupDue,
    ARCH, archLoad, addTrip, tripsAll, tripTrack, hasTrack, recoverLive, liveLoad, startFree, stopFree, freeTick, exportData };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
