// ───────────────────────── 주행 기록 · 즐겨찾는 경로 ─────────────────────────
// 실제 안내를 받은 주행마다 지나간 길을 남긴다(경로에 맞춘 점, 10 m 마다 → 끝날 때 4 m 허용으로 줄임).
// 기록을 누르면 지도에 그 길을 보여 주고, ‘이 경로로 안내’는 그 길을 따라가는 경로(findRoutesAlong)로 안내한다.
// 마음에 드는 길은 ‘즐겨찾는 경로’로 이름을 붙여 두고 첫 화면에서 바로 고른다.
// 경로 화면에서 고른 경로(지도를 길게 눌러 바꾼 길 등)도 아래 ‘저장’으로 즐겨찾는 경로가 된다(v5.7).
// v6.0: 지운 것 말고는 모든 기록과 지나간 길을 보관함(02-store ARCH, IndexedDB)에 둔다. 안내 없이 ‘기록만’ 하며 달릴 수도 있고,
// 달리는 중인 길은 20초마다 적어 두어 앱이 꺼져도 다음에 열 때 기록한다.

// 출발지 이름: 저장한 곳(집·회사·즐겨찾기 250 m, 최근 목적지 150 m 안)이면 그 이름, 아니면 나중에 주소로
function originOf(p) {
  if (!p || !isFinite(+p.lat)) return { name: '', lat: 0, lon: 0 };
  const at = [+p.lon, +p.lat];
  const near = (q, r) => q && hav(at, [q.lon, q.lat]) <= r;
  let name = '';
  if (near(store.home, 250)) name = '집';
  else if (near(store.work, 250)) name = '회사';
  else {
    const f = store.favs.find(x => near(x, 250)) || store.recents.find(x => near(x, 150));
    if (f) name = f.name;
  }
  return { name, lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6) };
}
async function nameOrigin(from) {
  try {
    const r = await reversePlace(from.lon, from.lat);
    if (r && r.name && r.name !== '선택한 위치' && !from.name) from.name = r.name;
  } catch (e) { /* 이름 없이(‘출발지’) */ }
}

// 안내 중 위치마다: 지나간 길과 기록한 길의 진행 위치
// 경로 위가 확실하면 경로에 맞춘 점, 벗어났으면 정확한 GPS 점(정확도 40 m 안). 그 사이 — 경로 곁이지만 떨어진 거리가 GPS 오차인지 나란한
// 다른 길(단지 안쪽 길 등)인지 애매한 곳 — 는 모아 두었다가(pend) 이어서 경로 위로 돌아오면 경로에 맞춘 점으로, 벗어나면 GPS 점으로 적는다(v6.2.
// 예전에는 경로에서 30~70 m 안이면 모두 경로에 맞춰, 안쪽 길로 달렸는데도 곁의 바깥 길로 남는 곳이 있었다). 터널처럼 GPS 가 끊겨 추정한 곳은
// 400 m 넘으면 그대로, 짧으면 그 뒤 경로 위로 돌아왔을 때만
function recordFix(n, st, fix) {
  const rec = n.rec;
  if (rec) {
    const acc = fix.acc || 99, raw = [fix.lon, fix.lat], off = st.off == null ? 0 : st.off, okRaw = acc <= 40;
    if (st.est) rec.pend.push({ p: st.p, est: true });
    else if (st.on && off <= clamp(acc, 12, 20)) { recFlush(rec); recPush(rec, st.p); }
    else if (okRaw && (!st.on || off > acc * 2 + 12)) { recFlush(rec, true); recPush(rec, raw); }
    else if (st.on) rec.pend.push({ p: st.p, raw: okRaw ? raw : null });
    if (rec.pend.length > 300) recFlush(rec);
    if ((rec.pts.length || rec.pend.length) && (!rec.liveT || (fix.t || Date.now()) - rec.liveT > 20000)) liveNav(n);
  }
  const fl = n.follow;
  if (fl && ++fl.n % 5 === 0) {
    // 앞으로만, 멀리 건너뛴 곳보다 가까운 앞을 먼저(단지를 나와 그 곁을 도는 길에서 안쪽 길을 지난 것으로 치지 않게, v6.2)
    const r = aheadOn(fl.track, fl.cum || (fl.cum = cumDist(fl.track)), [fix.lon, fix.lat], fl.idx, 60, fl.idx + 200);
    if (r) fl.idx = r.i;
  }
}
function recPush(rec, p) {
  const last = rec.pts[rec.pts.length - 1];
  if (last && hav(last, p) < 10) return;
  rec.pts.push([+p[0].toFixed(6), +p[1].toFixed(6)]);
  if (rec.pts.length > 6000) rec.pts = simplifyLine(rec.pts, 4);   // 아주 긴 주행: 중간에 한 번 줄인다
}
// 모아 둔 애매한 점들을 적는다. off: 그 뒤 경로를 벗어났다(GPS 점으로)
function recFlush(rec, off = false) {
  const L = rec.pend;
  if (!L.length) return;
  rec.pend = [];
  const est = lineLen(L.filter(x => x.est).map(x => x.p));
  for (const x of L) {
    if (x.est) { if (!off || est >= 400) recPush(rec, x.p); } else recPush(rec, off && x.raw ? x.raw : x.p);
  }
}

// ── 글자 ──
const WD = ['일', '월', '화', '수', '목', '금', '토'];
function dayLabel(ts) {
  const d = new Date(ts), t = new Date();
  const k = x => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const y = new Date(t); y.setDate(t.getDate() - 1);
  if (k(d) === k(t)) return '오늘';
  if (k(d) === k(y)) return '어제';
  return `${d.getFullYear() !== t.getFullYear() ? d.getFullYear() + '년 ' : ''}${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
}
const clock = ts => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const fromName = t => (t.from && t.from.name) || '출발지';
const tripTitle = t => `${fromName(t)} → ${(t.dest && t.dest.name) || '도착지'}`;
const tripLen = t => t.len || t.dist || 0;
function tripLine(t, withTime = true) {
  return [withTime ? clock(t.ts) : '', fmtDistStr(tripLen(t)), fmtDur(t.act), (t.roads || []).slice(0, 2).join('·'), t.free ? '안내 없이' : '',
    t.arrived ? '' : t.cut ? '앱이 닫혀 끝남' : '중간에 끝냄'].filter(Boolean).join(' · ');
}
const favOfTrip = t => store.froutes.find(r => r.tripId && r.tripId === t.id);

// ── 첫 화면 ‘주행 기록’ 탭 ──
const TRIP_PAGE = 100;
function tripsTab() {
  const all = tripsAll().filter(t => !t.sim), head = tripsHead(all);
  if (!all.length) {
    return [head, h('ul', { class: 'list', id: 'tripList' },
      h('li', { class: 'empty', text: '실제 길 안내를 받거나 ‘기록만 하며 달리기’로 달리면 주행 기록이 여기에 쌓입니다. 기록을 누르면 그 길로 다시 안내받거나 즐겨찾는 경로로 저장할 수 있습니다.' }))];
  }
  // 찾기·월별 거리·겹쳐 보기(v6.2, 13e-triplog.js) — 목록은 tripsBody 가 그린다
  return [head, backupCard(all), ...tripsTools(), h('div', { id: 'tripBody' }, ...tripsBody()),
    h('p', { class: 'note', text: ARCH.ok || !ARCH.ready
      ? `실제 안내와 ‘기록만’ 주행이 지나간 길과 함께 모두 남습니다(모의 주행 제외). 지우지 않으면 계속 보관합니다. ${store.settings.autoBackup === 'off' ? '이 브라우저에만 있으니 설정 → 데이터에서 백업 파일로 저장하거나 자동 저장을 켜 두세요.' : `백업 파일 자동 저장: ${store.settings.autoBackup === 'week' ? '매주' : '매달'} · ${bkLast()}`}`
      : `이 브라우저에서는 보관함을 쓸 수 없어 지나간 길은 최근 ${TRACK_MAX}번까지만 저장합니다.` })];
}
// 기록 줄들(날짜 머리와 함께). open: 눌렀을 때 — 보통은 그 기록 보기
function tripItems(trips, open = openTripView) {
  const out = [];
  let day = '';
  for (const t of trips) {
    const dl = dayLabel(t.ts);
    if (dl !== day) { day = dl; out.push(h('li', { class: 'dayhead', role: 'presentation', text: dl })); }
    const fav = favOfTrip(t);
    out.push(h('li', { class: 'item item--trip', tabindex: '0', role: 'button', dataset: { id: t.id || '' }, onclick: () => open(t), onkeydown: e => { if (e.key === 'Enter') open(t); } },
      h('span', { class: 'item__ic item__ic--trip', svg: ic(t.mode === 'walk' || t.mode === 'bike' ? t.mode : 'route', 20) }),
      h('span', { class: 'item__txt' },
        h('div', { class: 'item__name', text: tripTitle(t) }),
        h('div', { class: 'item__addr num', text: tripLine(t) })),
      fav ? h('span', { class: 'item__star', title: '즐겨찾는 경로', svg: ic('star', 17, true) }) : null));
  }
  return out;
}
// 탭 맨 위: 모두 몇 번·몇 km, 기록만 하며 달리기(기록 중이면 끝내기)
function tripsHead(all) {
  const km = all.reduce((a, t) => a + tripLen(t), 0);
  const first = all.length ? new Date(all[0].ts) : null;
  const sum = all.length ? `주행 ${all.length.toLocaleString('ko-KR')}번 · ${kmStr(km)}${first ? ` · ${first.getFullYear()}년 ${first.getMonth() + 1}월부터` : ''}` : '';
  return h('div', { class: 'trips-head' },
    sum ? h('div', { class: 'trips-sum num', id: 'tripSum', text: sum }) : null,
    S.rec
      ? h('button', { class: 'btn btn--sm btn--rec', type: 'button', id: 'btnRecStop', onclick: () => stopFree('user') }, h('span', { class: 'rec-dot', 'aria-hidden': 'true' }), h('span', { class: 'num', id: 'recPanelTxt', text: recText() }), h('b', { text: '끝내기' }))
      : h('button', { class: 'btn btn--sm', type: 'button', id: 'btnRecStart', title: '길 안내 없이 달리는 길도 주행 기록으로 남깁니다', onclick: startFree }, h('span', { svg: ic('route', 16) }), '기록만 하며 달리기'));
}

// ── 즐겨찾기 탭 맨 위 ‘즐겨찾는 경로’ ──
function froutesSection() {
  if (!store.froutes.length) return [];
  const list = h('ul', { class: 'list list--froutes' });
  for (const r of store.froutes) {
    list.append(h('li', { class: 'item item--froute', tabindex: '0', role: 'button', onclick: () => followFav(r), onkeydown: e => { if (e.key === 'Enter') followFav(r); } },
      h('span', { class: 'item__ic item__ic--froute', svg: ic('route', 20) }),
      h('span', { class: 'item__txt' },
        h('div', { class: 'item__name' }, r.pri ? h('span', { class: 'pri-badge', title: '우선 경로: ' + PRI_HINT, text: '우선' }) : null, r.name),
        h('div', { class: 'item__addr num', text: [`${r.from.name || '출발지'} → ${r.dest.name || '도착지'}`, fmtDistStr(r.len), r.roads.slice(0, 2).join('·'), r.memo].filter(Boolean).join(' · ') })),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${r.name} 이름·메모 고치기`, svg: ic('edit', 18), onclick: e => { e.stopPropagation(); editFav(r); } })));
  }
  return [h('div', { class: 'sec-sub', text: '즐겨찾는 경로' }), list, h('div', { class: 'sec-sub', text: '즐겨찾는 장소' })];
}

// ── 기록 한 건 보기(지도에 지나간 길) ──
function openTripView(t) {
  S.tripView = t;
  go('trip');
  drawTripView();
}
function drawTripView() {
  const t = S.tripView;
  if (!t) return;
  const trk = tripTrack(t);
  MV.setPlaceMark(null);
  MV.setLines(null);        // 겹쳐 보기(v6.2)에서 연 기록이면 그 길만
  MV.follow = false;
  if (trk) {
    MV.setRoutes([{ coords: trk }], 0);
    MV.setTripMarks(t.from && t.from.lat ? t.from : { lat: trk[0][1], lon: trk[0][0], name: fromName(t) }, [], t.dest);
    MV.fit(trk.filter((_, i) => i % 4 === 0).concat([trk[trk.length - 1]]));
  } else {
    MV.clearRoutes();
    MV.setTripMarks(t.from && t.from.lat ? t.from : null, [], t.dest);
    MV.fit([t.from && t.from.lat ? [t.from.lon, t.from.lat] : null, [t.dest.lon, t.dest.lat]].filter(Boolean));
  }
}
function tripSheet() {
  const t = S.tripView;
  if (!t) return linesSheet();      // 겹쳐 보기(v6.2)
  const trk = hasTrack(t);
  const fav = favOfTrip(t);
  const d = new Date(t.ts);
  const out = [
    h('div', { class: 'trip__when num', text: `${dayLabel(t.ts)}${dayLabel(t.ts).includes('월') ? '' : ` ${d.getMonth() + 1}월 ${d.getDate()}일`} ${clock(t.ts)} ${t.free ? '시작' : '출발'} · ${clock(t.end || t.ts + t.act * 1000)} ${t.cut ? '까지(앱이 닫혀 끝남)' : t.free ? '끝' : t.arrived ? '도착' : '끝냄'}` }),
    h('div', { class: 'place__name', text: tripTitle(t) }),
    h('div', { class: 'place__meta num', text: [fmtDistStr(tripLen(t)), `${fmtDur(t.act)} 걸림`, t.mode === 'walk' || t.mode === 'bike' ? MODE_KO[t.mode] : '', t.free ? '안내 없이 기록' : '', t.rr ? `경로 다시 찾음 ${t.rr}번` : ''].filter(Boolean).join(' · ') }),
    t.roads && t.roads.length ? h('div', { class: 'trip__roads', text: t.roads.join(' → ') + ' 지남' }) : null,
  ];
  const cut = trk ? cutText(t) : '';
  if (cut) out.push(h('p', { class: 'warnline', id: 'tripCut', text: cut }));
  const acts = h('div', { class: 'place__acts' });
  if (t.mode === 'bike') {      // 자전거(v6.3): 걷고 탄 길이 섞여 있어 그대로 따라가지 않고 도착지로 다시 찾는다
    acts.append(h('button', { class: 'btn btn--primary', type: 'button', id: 'btnBikeAgain', onclick: () => startTrip({ ...t.dest }, { mode: 'bike' }) }, h('span', { svg: ic('bike', 20) }), '도착지로 자전거 길'));
  } else if (trk) {
    acts.append(h('button', { class: 'btn btn--primary', type: 'button', id: 'btnFollowTrip', onclick: () => followTrip(t) }, h('span', { svg: ic('nav', 20, true) }), '이 경로로 안내'));
    acts.append(h('button', { class: 'btn', type: 'button', id: 'btnFavTrip', 'aria-pressed': fav ? 'true' : 'false', onclick: () => (fav ? editFav(fav) : saveFavRoute(t)) },
      h('span', { svg: ic('star', 20, !!fav) }), fav ? '즐겨찾는 경로' : '즐겨찾는 경로로 등록'));
  } else {
    out.push(h('p', { class: 'warnline', text: '이 기록에는 지나간 길이 없습니다(이전 판에서 기록했거나 아주 짧은 주행). 도착지까지 보통 길로 찾을 수 있습니다.' }));
    acts.append(h('button', { class: 'btn btn--primary', type: 'button', onclick: () => startTrip({ ...t.dest }) }, h('span', { svg: ic('nav', 20, true) }), '도착지로 길 찾기'));
  }
  out.push(acts);
  out.push(h('div', { class: 'place__more' },
    h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnDelTrip', onclick: () => deleteTrip(t) }, h('span', { svg: ic('trash', 16) }), '이 기록 지우기')));
  return out.filter(Boolean);
}
async function deleteTrip(t) {
  if (!await ask(`${dayLabel(t.ts)} ${clock(t.ts)} ${tripTitle(t)} 기록을 지울까요? 즐겨찾는 경로로 저장한 것은 남습니다.`, { ok: '지우기', danger: true })) return;
  store.trips = store.trips.filter(x => x !== t && !(t.id && x.id === t.id));
  if (t.id) archDel(t.id);
  saveStore(true);
  S.tripView = null;
  S.homeTab = 'trips';
  MV.clearRoutes(); MV.setTripMarks(null, [], null);
  go('home');
  toast('주행 기록을 지웠습니다');
}

// ── 중간까지만 있는 길(v6.2) ──
// 앱이 닫히거나 중간에 끝내 지나간 길이 도착지까지 이어지지 않는 기록 — 얼마나 모자라는지와, 그 길로 안내하면 어떻게 되는지.
// 도착한 기록과 300 m 안에서 끝난 것은 빈 글. 안내 없이 기록한 주행은 도착지를 모르므로 앱이 닫혀 끝난 것만 알린다
const CUT_M = 300;
function cutText(t, trk = tripTrack(t)) {
  if (!t || t.arrived || !trk || trk.length < 2) return '';
  const d = t.dest, gap = d && isFinite(+d.lat) ? hav(trk[trk.length - 1], [+d.lon, +d.lat]) : 0;
  if (gap > CUT_M) return `길이 중간까지만 있습니다 — 도착지${d.name ? ` ‘${d.name}’` : ''}까지 ${fmtDistStr(gap)} 모자랍니다. 이 길로 안내하면 끊긴 곳부터는 보통 길로 갑니다.`;
  return t.cut && t.free ? '앱이 닫혀 끝난 기록이라 길이 중간까지만 있을 수 있습니다.' : '';
}
// 즐겨찾는 경로가 그런 기록에서 만든 것인가(기록을 지웠으면 길 끝과 도착지 사이로 본다)
function favCutText(r) {
  if (!r.tripId) return '';
  const t = tripById(r.tripId);
  return cutText({ dest: r.dest, arrived: !!(t && t.arrived), cut: !!(t && t.cut), free: !!(t && t.free) }, routeTrack(r));
}

// ── 즐겨찾는 경로 ──
// 새 경로를 맨 앞에 넣는다. FROUTE_MAX 개가 넘으면 가장 오래된 것이 밀려난다 — 밀려난 것(없으면 null)
function pushFav(r) {
  const all = [r, ...store.froutes];
  store.froutes = all.slice(0, FROUTE_MAX);
  saveStore(true);
  return all[FROUTE_MAX] || null;
}
const objOf = s => `‘${s}’${josa(s, '을/를').slice(s.length)}`;
// 우선 경로에서 뺀 것들: ‘단골길’은 · ‘큰길로’·‘단골길’은(마지막 이름에 맞춰)
const offNames = off => `${off.map(x => `‘${x.name}’`).join('·')}${josa(off[off.length - 1].name, '은/는').slice(off[off.length - 1].name.length)}`;
// ── 우선 경로(v5.9) ──
// 같은 곳으로 길을 찾으면 맨 먼저 찾아 맨 위에 두고 골라 두는 즐겨찾는 경로. 같은 이동 수단으로 출발지(800 m)·도착지(300 m)가
// 겹치는 다른 우선 경로는 해제한다(한 길에 하나). 해제한 경로들을 돌려준다
function setPri(fr, on) {
  const off = [];
  if (on) {
    for (const x of store.froutes) if (x !== fr && x.pri && priClash(x, fr)) { delete x.pri; off.push(x); }
    fr.pri = true;
  } else delete fr.pri;
  return off;
}
const PRI_HINT = '같은 곳으로 길을 찾으면 이 길을 맨 먼저 찾아 맨 위에 두고 골라 둡니다(경로 옵션을 바꾸지 않았을 때, 같은 출발·도착에 하나만)';
const priOpt = on => ({ id: 'pfPri', label: '우선 경로', hint: PRI_HINT, on: !!on });
// 우선 경로를 바꾼 뒤 알림 글
function priToast(fr, was, off) {
  if (fr.pri && !was) return `${objOf(fr.name)} 우선 경로로 정했습니다${off.length ? ` (${offNames(off)} 우선 경로에서 뺐습니다)` : ''}`;
  if (!fr.pri && was) return `${objOf(fr.name)} 우선 경로에서 뺐습니다`;
  return '';
}
// after(r): 등록한 뒤(경로 화면에서 기록한 길을 따라가다 등록했을 때 그 화면의 표시를 맞춘다)
function saveFavRoute(t, after = null) {
  const trk = tripTrack(t);
  if (!trk) return;
  const def = t.roads && t.roads.length ? `${t.dest.name} (${t.roads[0]})` : `${fromName(t)} → ${t.dest.name}`;
  placeForm({
    title: '즐겨찾는 경로로 등록', name: def.slice(0, 40), okText: '등록', namePh: '이름(예: 출근길, 올림픽대로로 집)', memoPh: '메모(선택) — 예: 아침 8시 전에', opt: priOpt(false),
    onSave: ({ name, memo, opt }) => {
      const r = cleanRoute({ name: name || def, memo, from: t.from, dest: t.dest, track: encodePolyline(trk, 5), len: tripLen(t), roads: t.roads || [], mode: t.mode, tripId: t.id });
      if (!r) return false;
      const off = opt ? setPri(r, true) : [];
      const gone = pushFav(r);
      toast(`${objOf(r.name)} ${r.pri ? '우선 경로로' : '즐겨찾는 경로로'} 등록했습니다${off.length ? ` (${offNames(off)} 우선 경로에서 뺐습니다)` : ''}${gone ? ` (${FROUTE_MAX}개가 넘어 가장 오래된 ${objOf(gone.name)} 지웠습니다)` : ''}`, gone || off.length ? 4500 : 3200);
      if (after) after(r);
      if (S.screen === 'trip') renderSheet();
      if (S.screen === 'home') { renderChips(); renderSheet(); }
    },
  }).info(`${tripTitle(t)} · ${fmtDistStr(tripLen(t))}${t.roads && t.roads.length ? ' · ' + t.roads.slice(0, 3).join('·') : ''}`, false, cutText(t, trk));
}
function editFav(r) {
  placeForm({
    title: '즐겨찾는 경로', name: r.name, memo: r.memo || '', namePh: '이름(예: 출근길)', memoPh: '메모(선택)', opt: priOpt(r.pri),
    onSave: ({ name, memo, opt }) => {
      r.name = name || r.name;
      if (memo) r.memo = memo.slice(0, 120); else delete r.memo;
      const was = !!r.pri, off = setPri(r, !!opt);
      saveStore(true);
      toast(priToast(r, was, off) || '고쳤습니다', off.length ? 4500 : 3200);
      if (S.screen === 'home') { renderChips(); renderSheet(); }
      if (S.screen === 'trip') renderSheet();
      for (const x of off) favChanged(x.id);
      favChanged(r.id);
    },
    onDelete: async () => {
      if (!await ask(`즐겨찾는 경로 ${objOf(r.name)} 지울까요?`, { ok: '지우기', danger: true })) return;
      store.froutes = store.froutes.filter(x => x !== r);
      saveStore(true);
      toast('즐겨찾는 경로를 지웠습니다');
      if (S.screen === 'home') { renderChips(); renderSheet(); }
      if (S.screen === 'trip') renderSheet();
      favChanged(r.id);
    },
  }).info(`${r.from.name || '출발지'} → ${r.dest.name || '도착지'} · ${fmtDistStr(r.len)}`, false, favCutText(r));
}

// ── 경로 화면에서 고른 경로를 즐겨찾는 경로로(v5.7) ──
// 지도를 길게 눌러 바꾼 길(지나는 곳을 지나는 길)이든 목록에서 고른 길이든, 고른 경로의 길을 그대로 남긴다.
// 남긴 길은 첫 화면 칩·즐겨찾기 탭에서 바로 고르고(그 길을 따라가는 경로로 안내), 같은 목적지를 찾으면 목록에 ‘★ 이름’으로 함께 나온다.
//  · 길은 주행 기록처럼 4 m 허용으로 줄여 정밀도 5 로(저장 공간을 아낀다)
//  · 이름은 도착지와 누른 곳의 길(없으면 가장 많이 달리는 길) — 예: ‘회사 (돈화문로·청계천로)’
//  · 지난 도로: 누른 곳의 길 → 주요 도로 → 경로 차례대로 300 m 넘게 달리는 길(같은 이름은 한 번, 8개까지)
//  · 경유지가 있는 경로는 저장하지 않는다(따라갈 때 경유지 도착을 알 수 없다 — 경유지 대신 길을 길게 눌러 바꾸면 저장할 수 있다)
function favDraft(r, { dest, from = null, pass = [], mode = 'car', tripId = null } = {}) {
  const trk = simplifyLine(r.coords, 4);
  const names = [...new Set(pass.map(p => p && p.name).filter(Boolean))];
  const along = (r.steps || []).filter(s => s.name && (s.span || 0) >= 300).map(s => s.name);
  const roads = [...new Set([...names, ...(r.roads || []), ...along])].slice(0, 8);
  const dn = (dest.label || dest.name || '도착지').slice(0, 80), fn = (from && from.name) || '';
  const name = names.length ? `${dn} (${names.slice(0, 3).join('·')})` : roads.length ? `${dn} (${roads[0]})` : `${fn || '출발지'} → ${dn}`;
  // 꼭 지날 곳(v5.8): 누른 곳이 길 위 어디인지 — 따라갈 때 지나는 점으로 먼저 넣어, 몇 km 돌아가는 옆길도 그대로 지나게
  const keep = keepOn(r.coords, pass, r.cum).slice(0, FOLLOW_MAX);
  return {
    name: name.slice(0, 40), from: from && isFinite(+from.lat) ? { name: fn, lat: +from.lat, lon: +from.lon } : null,
    dest: { name: dn, lat: +dest.lat, lon: +dest.lon }, track: encodePolyline(trk, 5), len: Math.round(r.distance || lineLen(trk)),
    roads, mode: mode === 'walk' ? 'walk' : 'car', ...(tripId ? { tripId } : {}), ...(keep.length ? { keep } : {}),
  };
}
// 저장할 수 있는가: 차량·도보, 경유지 없음, 찾은 경로가 있음
function canSaveRoute(t) {
  const r = t && t.routes && t.routes[t.sel];
  return !!(r && r.coords && r.coords.length >= 2 && ['car', 'walk'].includes(t.mode || 'car') && !t.stops.length && !t.loading);
}
// 이 경로가 이미 즐겨찾는 경로인가(그 경로, 없으면 null): 즐겨찾는 경로를 따라가는 길이거나 저장한 길
function savedFavOf(t, r) {
  const id = r && ((r.fav && r.fav.id) || (r.follow && t && t.follow && t.follow.favId));
  return id ? store.froutes.find(x => x.id === id) || null : null;
}
// 아래 ‘저장’ 단추: 처음이면 이름·메모를 받아 저장, 이미 저장한 길이면 이름·메모 고치기·지우기
function saveRouteFav(t) {
  if (!t || S.trip !== t || !canSaveRoute(t)) return;
  const r = t.routes[t.sel];
  const have = savedFavOf(t, r);
  if (have) { editFav(have); return; }
  const own = !!(r.follow && t.follow);      // 기록한 길을 따라가는 길
  if (own && t.follow.tripId) {
    // 주행 기록을 따라가는 중이면 그 기록을 그대로(주행 기록 화면의 ‘즐겨찾는 경로로 등록’과 같다)
    const tr = tripById(t.follow.tripId);
    if (tr && hasTrack(tr)) {
      saveFavRoute(tr, fr => { Object.assign(t.follow, { favId: fr.id, fav: true, name: fr.name }); favShown(t); });
      return;
    }
  }
  const from = t.origin ? { name: t.origin.label || t.origin.name || '', lat: +t.origin.lat, lon: +t.origin.lon }
    : originOf(S.me || { lat: r.coords[0][1], lon: r.coords[0][0] });
  const d = favDraft(r, { dest: t.dest, from, pass: r.via ? r.via.pts : [], mode: t.mode, tripId: own ? t.follow.tripId : null });
  placeForm({
    title: '즐겨찾는 경로로 저장', name: d.name, okText: '저장', namePh: '이름(예: 출근길, 올림픽대로로 집)', memoPh: '메모(선택) — 예: 아침 8시 전에', opt: priOpt(false),
    onSave: ({ name, memo, opt }) => {
      const fr = cleanRoute({ ...d, name: name || d.name, memo });
      if (!fr) return false;
      const off = opt ? setPri(fr, true) : [];
      const gone = pushFav(fr);
      // 이 경로에 표시: 카드에 ‘★ 이름’, 안내를 시작하면 쓴 횟수를 세고 길을 벗어나면 이 길로 되돌아가게
      if (own) Object.assign(t.follow, { favId: fr.id, fav: true, name: fr.name });
      else { r.fav = { id: fr.id, name: fr.name, track: routeTrack(fr), keep: fr.keep || null, pri: !!fr.pri }; r.tags = (r.tags || []).filter(k => k !== 'fav').concat('fav'); }
      if (!fr.from.name) nameOrigin(fr.from).then(() => { saveStore(); if (S.screen === 'home') { renderChips(); renderSheet(); } });
      const what = fr.pri ? '우선 경로로 저장했습니다. 같은 곳으로 길을 찾으면 이 길이 맨 위에 나옵니다' : '즐겨찾는 경로로 저장했습니다. 첫 화면에서 바로 고를 수 있습니다';
      toast(`${objOf(fr.name)} ${what}${off.length ? ` (${offNames(off)} 우선 경로에서 뺐습니다)` : ''}${gone ? ` (${FROUTE_MAX}개가 넘어 가장 오래된 ${objOf(gone.name)} 지웠습니다)` : ''}`, gone || off.length ? 5000 : 3600);
      renderChips();
      for (const x of off) favChanged(x.id);
      if (fr.pri) favChanged(fr.id, true); else favShown(t);
    },
  }).info(`${from.name || '현재 위치'} → ${d.dest.name} · ${fmtDistStr(d.len)}${d.roads.length ? ' · ' + d.roads.slice(0, 3).join('·') + ' 지남' : ''}`);
}
// 경로 화면을 다시 그린다(저장·고치기·지우기 뒤)
function favShown(t) {
  if (S.screen !== 'preview' || S.trip !== t) return;
  renderPlan();
  renderSheet(true);
}
// 즐겨찾는 경로를 고치거나 지운 뒤: 경로 화면의 ‘★ 이름’·저장 단추·따라가는 길 이름을 맞춘다.
// 지웠으면 그 표시를 떼고, 즐겨찾는 경로라서 목록에 넣었던 길(favReq)은 목록에서 뺀다(지나는 곳을 지나는 길이면 그 길로 남긴다)
// rerank: 우선 경로로 새로 저장했을 때(카드의 표시는 이미 맞춰 두었으니) 목록을 다시 정리하게
function favChanged(id, rerank = false) {
  const t = S.trip;
  if (!t || !t.routes || t.mode === 'transit' || t.mode === 'taxi' || t.mode === 'bike') return;
  const fr = store.froutes.find(x => x.id === id) || null;
  let gone = false, re = rerank;
  for (const u of new Set([...(t.pool || []), ...t.routes])) {
    if (!u.fav || u.fav.id !== id) continue;
    if (fr) { u.fav.name = fr.name; if (!!u.fav.pri !== !!fr.pri) { u.fav.pri = !!fr.pri; re = true; } continue; }
    delete u.fav;
    u.tags = (u.tags || []).filter(k => k !== 'fav');
    if (u.favReq) { u.favReq = false; if (u.via) u.viaReq = true; else { u.gone = true; gone = true; } }
  }
  if (t.follow && t.follow.favId === id) { if (fr) t.follow.name = fr.name; else t.follow.favId = null; }
  if (gone) {
    const cur = t.routes[t.sel];
    if (cur && cur.gone) t.userSel = false;
    if (t.pool && t.pool.length) { t.pool = t.pool.filter(u => !u.gone); applyRank(t); attachCams(t.routes); }
    else { t.routes = t.routes.filter(u => !u.gone); t.sel = clamp(t.sel, 0, Math.max(0, t.routes.length - 1)); }
    if (S.screen === 'preview' && S.trip === t && t.routes.length) drawRoutes(t);
  } else if (re && t.pool && t.pool.length && !t.loading) {
    // 우선 경로를 켜고 껐으면(v5.9) 목록을 다시 정리 — 켰으면 맨 위로(손으로 고른 길이 없으면 고름), 목록도 맨 위부터 보이게
    applyRank(t); attachCams(t.routes);
    if (S.screen === 'preview' && S.trip === t && t.routes.length) drawRoutes(t);
    if (S.screen === 'preview' && S.trip === t) { renderPlan(); renderSheet(); return; }
  }
  favShown(t);
}

// ── 기록한 길로 안내(경로 미리보기 → 안내 시작) ──
// 따라가는 길을 부르는 말: 즐겨찾는 경로(경로 화면에서 저장한 길도)면 ‘즐겨찾는 경로’, 주행 기록이면 ‘기록한 길’
const trackWord = f => (f && (f.fav || f.favId) ? '즐겨찾는 경로' : '기록한 길');
// keep: 꼭 지날 곳(저장한 경로에서 지도를 눌러 넣었던 곳, v5.8)
function startFollow({ track, dest, name, mode = 'car', favId = null, tripId = null, from = null, keep = null }) {
  if (S.nav) return;
  const d = cleanPlace({ name: dest.name || '도착지', addr: dest.addr || '', lat: dest.lat, lon: dest.lon });
  if (!d || !track || track.length < 2) return;
  S.tripView = null;
  S.trip = { origin: null, stops: [], dest: d, mode, pref: 'fast', routes: [], sel: 0, loading: false, err: '', warn: '', pass: [],
    follow: { track, name, favId, tripId, from, fav: !!favId, keep: keep && keep.length ? keep : null } };
  S.pick = null; S.results = null;
  go('preview');
  computeRoutes();
}
function followTrip(t) {
  const trk = tripTrack(t);
  if (!trk) return;
  startFollow({ track: trk, dest: t.dest, name: tripTitle(t), mode: t.mode === 'walk' ? 'walk' : 'car', tripId: t.id, from: t.from });
}
function followFav(r) {
  startFollow({ track: routeTrack(r), dest: r.dest, name: r.name, mode: r.mode, favId: r.id, from: r.from, keep: r.keep });
}

// 경로 미리보기: 기록한 길을 따라가는 경로를 찾고, 비교용으로 보통 길(가장 빠른 길)도 하나
async function computeFollow(t, pts, heading, ctl) {
  const walk = t.mode === 'walk';
  try {
    const r = await findRoutesAlong(t.follow.track, { start: pts[0], dest: t.dest, mode: t.mode, heading, signal: ctl.signal, keep: t.follow.keep });
    if (ctl.signal.aborted || S.trip !== t) return true;
    const fr = r.routes[0];
    fr.tags = ['follow'];
    fr.p = personalize(fr);
    t.routes = [fr]; t.info = null; t.sel = 0; t.engine = 'valhalla'; t.warn = '';
    if (!walk) attachCams(t.routes);
  } catch (e) {
    if (ctl.signal.aborted || S.trip !== t) return true;
    const w = trackWord(t.follow);
    if (e.message === 'track-done') { t.follow = null; t.warn = `${w}의 끝에 와 있어 보통 길로 찾았습니다.`; return false; }
    t.follow.failed = true;
    t.warn = e.noPath || e.status === 400 ? `${josa(w, '을/를')} 따라가는 경로를 찾지 못해 보통 길을 보여 줍니다.` : `경로 서버가 응답하지 않아 ${w} 대신 보통 길을 보여 줍니다.`;
    if (S.screen === 'preview') renderPlan();
    return false;     // 보통 경로 찾기로 넘어간다
  }
  t.loading = false;
  if (S.screen === 'preview') { renderSheet(); renderPlan(); }
  drawFollow(t);
  // 보통 길: 기록한 길보다 3분 넘게 빠르거나 1 km 넘게 짧으면 함께 보여 준다
  try {
    const n = await findRoutes(pts, { pref: 'fast', mode: t.mode, heading, engine: store.settings.engine, signal: ctl.signal });
    if (ctl.signal.aborted || S.trip !== t || !t.routes.length) return true;
    const f = t.routes[0], best = n.routes.reduce((a, b) => (personalize(b).dur < personalize(a).dur ? b : a));
    best.p = personalize(best);
    if (best.p.dur < f.p.dur - 180 || best.distance < f.distance - 1000) {
      best.tags = ['fast'];
      if (!walk) attachCams([best]);
      t.routes = [f, best];
      if (S.screen === 'preview') renderSheet();
      drawFollow(t);
    }
  } catch (e) { /* 비교 경로 없이 */ }
  return true;
}
// 지도: 고른 경로 + 기록한 길(얇게, 비교용)
function drawFollow(t) {
  if (!t.routes.length) return;
  MV.setRoutes(t.routes.concat(t.follow ? [{ coords: t.follow.track, ghost: true }] : []), t.sel);
  MV.setCams(t.mode === 'walk' ? [] : t.routes[t.sel].cams);
  RT.preview(t);              // 교통 색·도착 시간(v5.0)
  const r = t.routes[t.sel];
  MV.fit([r.coords[0], ...r.coords.filter((_, i) => i % 20 === 0), r.coords[r.coords.length - 1]]);
}

// ───────── 달리는 중 적어 두기(v6.0) ─────────
// 안내 주행: 기록 id 를 미리 정해 두고, 20초마다(그리고 화면을 끄거나 앱을 닫을 때) 그때까지의 길을 적는다.
function liveNav(n) {
  const rec = n && n.rec;
  if (!rec || n.ended || n.sim || n.tg) return;
  rec.liveT = Date.now();
  liveSave({ v: 1, id: rec.id, ts: n.startTs, last: n.lastFixT || Date.now(), mode: n.kind || n.mode, pred: n.pred, dist0: n.dist0, rr: n.rr,
    dest: { name: n.dest.label || n.dest.name, lat: n.dest.lat, lon: n.dest.lon }, from: rec.from, roads: rec.roads.slice(-8),
    line: rec.pts.length >= 2 ? encodePolyline(simplifyLine(rec.pts, 4), 5) : '' });
}
function liveFree() {
  const r = S.rec;
  if (!r) return;
  r.liveT = Date.now();
  liveSave({ v: 1, free: true, id: r.id, ts: r.ts, last: r.last, mode: 'car', from: r.from, line: r.pts.length >= 2 ? encodePolyline(simplifyLine(r.pts, 4), 5) : '' });
}
function liveNow() { if (S.rec) liveFree(); else if (S.nav && S.nav.rec) liveNav(S.nav); }
if (typeof document !== 'undefined') {     // 화면을 끄거나 다른 앱으로 가거나 닫을 때 바로 적는다
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') liveNow(); });
  addEventListener('pagehide', liveNow);
}
// 이름을 모르는 출발지·끝난 곳: 저장한 곳이 아니면 좌표 → 주소(기록에 바로 반영)
async function nameTripEnds(t, naming = null) {
  if (!t) return;
  try { if (naming) await naming; } catch (e) { /* 이름 없이 */ }
  if (t.from && !t.from.name && isFinite(+t.from.lat) && +t.from.lat) await nameOrigin(t.from);
  if (t.dest && !t.dest.name && isFinite(+t.dest.lat)) {
    try { const r = await reversePlace(t.dest.lon, t.dest.lat); if (r && r.name && r.name !== '선택한 위치') t.dest.name = r.name; } catch (e) { /* 이름 없이 */ }
  }
  archPatch(t.id, { from: t.from, dest: t.dest });
  if ((S.screen === 'home' && S.homeTab === 'trips') || (S.screen === 'trip' && S.tripView && S.tripView.id === t.id)) renderSheet();
}

// ───────── 기록만 하며 달리기(v6.0) ─────────
// 길 안내 없이 달리는 길도 주행 기록으로 남긴다(주행 기록 탭의 단추). 웹 앱은 화면이 켜져 있는 동안만 위치를 받으므로
// 화면 꺼짐 방지를 켜 둔다. 끝: 첫 화면 위 ‘● 기록 중’ 칩·탭의 ‘끝내기’, 10분 동안 그 자리에 있으면 멈춘 때까지,
// 위치가 15분 넘게 끊기면(화면이 꺼졌던 동안) 그 앞까지. 실제 안내를 시작하면 그때까지를 한 건으로 남긴다.
// 도착 시간 보정·추천에는 쓰지 않는다(free). 달린 길이 200 m 가 안 되면 남기지 않는다.
const FREE_IDLE = 10 * 60e3, FREE_GAP = 15 * 60e3;
function recText() {
  const r = S.rec;
  if (!r) return '';
  return `기록 중 · ${fmtDur((Date.now() - r.ts) / 1000)} · ${fmtDistStr(r.len)}`;
}
function freeShow() {
  const t = recText();
  for (const id of ['recChipTxt', 'recPanelTxt']) { const el = document.getElementById(id); if (el) el.textContent = t; }
}
function startFree() {
  if (S.rec || (S.nav && !S.nav.sim && !S.nav.tg)) return;   // 실제 안내 중에는 그 주행이 기록된다
  if (!S.me) { toast(GPS_BAD.includes(S.gps) ? gpsMsg('long') : '현재 위치를 찾는 중입니다. 잠시 뒤 다시 눌러 주세요.', 4500); return; }
  const done = recoverLive(true);           // 끝내지 못한 주행이 남아 있으면 먼저 기록
  if (done) nameTripEnds(done);
  const now = Date.now();
  const r = S.rec = { id: uid(), ts: now, pts: [], last: now, moveT: now, anchor: [S.me.lon, S.me.lat], len: 0, liveT: 0, vmax: 0, from: originOf(S.me) };
  if (!r.from.name) r.naming = nameOrigin(r.from);
  freeFix({ ...S.me, t: now });
  r.tick = setInterval(freeTick, 5000);
  Wake.on();
  liveFree();
  renderChips();
  if (S.screen === 'home') renderSheet();
  toast('주행 기록을 시작했습니다. 화면을 켜 둔 채로 달리세요', 4000);
}
function freeFix(fix) {
  const r = S.rec;
  if (!r) return;
  const t = fix.t || Date.now();
  if (r.pts.length && t - r.last > FREE_GAP) { stopFree('gap'); return; }
  if ((fix.acc || 99) > 40) return;
  const p = [+(+fix.lon).toFixed(6), +(+fix.lat).toFixed(6)];
  const last = r.pts[r.pts.length - 1];
  if (!last || hav(last, p) >= 10) {
    if (last) r.len += hav(last, p);
    r.pts.push(p);
    if (r.pts.length > 6000) r.pts = simplifyLine(r.pts, 4);
  }
  r.last = t;
  if (hav(r.anchor, p) >= 30) { r.anchor = p; r.moveT = t; }
  if (fix.speed != null && isFinite(fix.speed)) r.vmax = Math.max(r.vmax, +fix.speed);
  if (t - r.liveT > 20000) liveFree();
  freeShow();
}
function freeTick() {
  const r = S.rec;
  if (!r) return;
  if (Date.now() - r.moveT > FREE_IDLE) { stopFree('idle'); return; }
  freeShow();
}
// why: user 끝내기 · nav 안내 시작 · idle 오래 멈춤 · gap 위치가 오래 끊김. 남긴 기록(없으면 null)
function stopFree(why = 'user') {
  const r = S.rec;
  if (!r) return null;
  S.rec = null;
  clearInterval(r.tick);
  if (!S.nav) Wake.off();
  liveClear();
  renderChips();
  if (S.screen === 'home') renderSheet();
  const pts = r.pts, len = Math.round(lineLen(pts));
  if (pts.length < 2 || len < 200) {
    if (why !== 'nav') toast('달린 길이 200m가 안 되어 주행 기록을 남기지 않았습니다', 3500);
    return null;
  }
  const end = why === 'idle' ? Math.max(r.ts + 1000, r.moveT) : r.last;
  const act = Math.max(1, Math.round((end - r.ts) / 1000));
  const e = pts[pts.length - 1];
  const t = { id: r.id, ts: r.ts, end, pred: act, act, dist: len, rr: 0, arrived: true, free: true,
    mode: len / act < 2 && r.vmax < 4 ? 'walk' : 'car', from: r.from, dest: originOf({ lat: e[1], lon: e[0] }), len };
  const rec = addTrip(t, simplifyLine(pts, 4));
  nameTripEnds(rec, r.naming);
  if (S.screen === 'home') renderSheet();
  const msg = { user: '주행 기록을 남겼습니다', idle: '10분 동안 멈춰 있어 주행 기록을 끝냈습니다', gap: '위치가 15분 넘게 끊겨 그 앞까지 주행 기록으로 남겼습니다' }[why];
  if (why === 'nav') toast('여기까지를 주행 기록으로 남기고 길 안내를 시작합니다', 3500);
  else toast(`${msg} · ${fmtDistStr(len)} · ${fmtDur(act)}`, 5000, { label: '보기', fn: () => openTripView(rec) });
  return rec;
}

