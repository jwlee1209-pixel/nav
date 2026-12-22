// ───────────────────────── 자전거 경로 화면(v6.3) ─────────────────────────
// 자료·앱 주소·대여소 고르기는 05f-bike.js, 안내 중 구간 넘기기는 13f-bike.js.
// t.bk = { want 고른 종류, kind 보이는 종류(대여소를 쓸 수 없는 길이면 ebike), note 그 까닭, city, D 대여소 자료, plan(planDocks),
//          keepA·keepB 손으로 고른 대여소, open 펼친 칸('a'·'b'), legs 구간들, marks 지도에 그린 대여소, stop 다시 찾지 않음(위치가 들어와도) }
// 구간(legs) 하나: { kind 'walk1' 대여소까지 걷기·'ride' 자전거·'walk2' 목적지까지 걷기, mode, route, to { name, lat, lon }, dock, dur, dist }
const isDock = t => !!(t && t.mode === 'bike' && t.bk && t.bk.kind === 'dock');
const DOCK_SKIP_M = 40;                 // 이만큼 가까우면 걷는 구간을 따로 두지 않는다
const bikeOrigin = t => t.origin || (S.me ? { lat: S.me.lat, lon: S.me.lon, name: '현재 위치' } : null);
const svcWord = t => { const o = t && bikeOrigin(t), c = o && bikeCitiesAt(o)[0]; return c ? c.svc : '대여소'; };
const legsSum = legs => ({ dur: legs.reduce((a, l) => a + l.dur, 0) + RENT_S + RETURN_S, dist: legs.reduce((a, l) => a + l.dist, 0) });

// 찾은 구간 길을 잠깐 기억한다(대여소 하나만 바꿔도 나머지 길은 다시 묻지 않게)
const _bikeLegs = new Map();
async function bikeLegRoute(a, b, { mode, pref = 'fast', signal }) {
  const c = p => `${(+p.lat).toFixed(4)},${(+p.lon).toFixed(4)}`;
  const k = [mode, pref, c(a), c(b)].join('|'), had = _bikeLegs.get(k);
  if (had && Date.now() - had.t < 15 * 60e3) return had.r;
  const r = (await findRoutes([a, b], { mode, pref, engine: store.settings.engine, signal, costing: mode === 'bike' ? bikeCosting('dock') : null })).routes[0];
  if (_bikeLegs.size > 40) _bikeLegs.clear();
  _bikeLegs.set(k, { r, t: Date.now() });
  return r;
}
// 걷는 길을 찾지 못했을 때: 곧은 점선(거리·시간은 어림)
function straightRoute(a, b, mode) {
  const A = [+a.lon, +a.lat], B = [+b.lon, +b.lat], m = Math.max(1, hav(A, B)), dur = mode === 'bike' ? rideSec(m) : walkSec(m);
  const r = finalizeRoute([A, B], [{ idx: 0, leg: 0, kind: 'depart', mod: null, name: '', dur, len: m }, { idx: 1, leg: 0, kind: 'arrive', mod: null, name: '', dur: 0, len: 0 }],
    { engine: 'line', k: 0, distance: m * ROAD_K, duration: dur });
  if (r) { r.mode = mode; r.guess = true; }
  return r;
}

async function computeBike(t, { keep = false } = {}) {
  if (S.routeCtl) S.routeCtl.abort();
  const old = t.bk, want = BIKE_KIND_KO[store.settings.bikeKind] ? store.settings.bikeKind : 'dock';
  const bk = t.bk = { want, kind: want, note: '', city: null, D: null, plan: null, keepA: keep && old ? old.keepA : null, keepB: keep && old ? old.keepB : null, open: '', legs: null, marks: null, stop: false };
  Object.assign(t, { err: '', warn: '', routes: [], pool: null, sel: 0, userSel: false, info: null, priOn: false, priWait: null, favWait: null, favMiss: null });
  passMarks(t);
  const o = bikeOrigin(t);
  if (!o) {
    t.loading = false;
    t.err = GPS_BAD.includes(S.gps) ? gpsMsg('long') + ' 지금은 ‘출발’을 눌러 출발지를 직접 고르면 자전거 길을 볼 수 있습니다.' : '현재 위치를 찾는 중입니다. 잠시 뒤 다시 시도하거나 ‘출발’을 눌러 출발지를 직접 고르세요.';
    MV.clearRoutes(); renderSheet(); MV.fit([[t.dest.lon, t.dest.lat]]);
    return;
  }
  if (hav([o.lon, o.lat], [t.dest.lon, t.dest.lat]) < 30 && (want === 'dock' || !t.stops.length)) {
    t.loading = false; bk.stop = true; t.err = '출발지와 도착지가 너무 가깝습니다.';
    MV.clearRoutes(); renderSheet(); return;
  }
  const ctl = S.routeCtl = new AbortController();
  const alive = () => !ctl.signal.aborted && S.trip === t && t.bk === bk && !S.nav;
  t.loading = true;
  MV.clearRoutes();
  renderSheet();
  S.mapMoved = false;
  MV.fit([[o.lon, o.lat], [t.dest.lon, t.dest.lat]]);
  try {
    if (want === 'dock') {
      const why = await dockPlanFor(t, bk, o, ctl.signal);
      if (!alive()) return;
      if (why) { bk.kind = 'ebike'; bk.note = why; }
    }
    renderPlan();                      // 대여소 자전거는 경유지 줄이 없다
    passMarks(t);
    if (S.screen === 'preview') renderSheet(true);
    if (bk.kind === 'dock') await routeDocks(t, bk, o, ctl.signal, alive);
    else {
      const r = await findRoutes([o, ...t.stops, t.dest], { pref: t.pref, mode: 'bike', engine: store.settings.engine, signal: ctl.signal, costing: bikeCosting(bk.kind) });
      if (!alive()) return;
      t.pool = r.routes; t.engine = r.engine; t.warn = r.warn || '';
      applyRank(t);
    }
  } catch (e) {
    if (!alive()) return;
    bk.stop = true;
    if (!t.routes.length) t.err = e.noPath ? '자전거로 갈 수 있는 길을 찾지 못했습니다. 출발·도착 위치를 길 가까이로 옮겨 보세요.' : '경로 서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (!alive()) return;
  t.loading = false;
  if (S.screen === 'preview') renderSheet();
  if (t.routes.length) { drawBike(t); if (!S.mapMoved) fitTrip(t); }
}

// 이 길을 대여소 자전거로 갈 수 있는가: 되면 bk.city·D·plan 을 채우고 '' , 안 되면 그 까닭(글)
async function dockPlanFor(t, bk, o, signal) {
  const cities = bikeCitiesAt(o).slice(0, 2);
  if (!cities.length) return '출발지 둘레에는 대여소 자료가 있는 공영자전거(서울 따릉이·대전 타슈·세종 어울링 등)가 없어 전기자전거 길을 보입니다.';
  let bad = null, first = null;
  for (const c of cities) {
    let D;
    try { D = await loadDocks(c, { signal }); }
    catch (e) { if (signal.aborted) throw e; bad = bad || e; continue; }
    const P = planDocks(D.list, o, t.dest, { keepA: bk.keepA, keepB: bk.keepB });
    if (!P.why) { Object.assign(bk, { city: c, D, plan: P }); return ''; }
    first = first || { c, why: P.why };
  }
  if (!first) return `대여소 자료를 받지 못했습니다. ${bikeErrText(bad)} 전기자전거 길을 보입니다.`;
  const n = first.c.svc, km = (DOCK_MAX_M / 1000).toFixed(1);
  return {
    from: `출발지에서 걸어갈 거리(${km}km)에 ${n} 대여소가 없어 전기자전거 길을 보입니다.`,
    to: `도착지에서 걸어갈 거리(${km}km)에 ${n} 대여소가 없습니다. ${josa(n, '은/는')} 대여소에 반납해야 해서 전기자전거 길을 보입니다.`,
    empty: `출발지 가까운 ${n} 대여소에 지금 자전거가 하나도 없어 전기자전거 길을 보입니다.`,
    same: `빌리고 반납할 대여소가 같을 만큼 가까운 길이라 전기자전거 길을 보입니다. 걸어가는 것도 견주어 보세요.`,
  }[first.why];
}

// 대여소 자전거 길: 자전거 구간을 먼저 찾고(그때 걷는 구간은 곧은 점선·어림), 걷는 두 구간을 이어서 찾는다(공개 서버라 1초에 한 번씩).
// 하나 찾을 때마다 show(구간들). 걷는 길을 못 찾으면(서버 오류·길 없음) 곧은 점선 그대로 둔다
async function dockLegs(plan, o, dest, { pref = 'fast', signal, alive = () => true, show = null }) {
  const { a, b } = plan;
  const A = { lat: a.lat, lon: a.lon, name: a.name }, B = { lat: b.lat, lon: b.lon, name: b.name };
  const D = { lat: dest.lat, lon: dest.lon, name: dest.label || dest.name };
  const leg = (kind, mode, route, to, dock) => ({ kind, mode, route, to, dock, dur: route.duration, dist: route.distance });
  const ride = await bikeLegRoute(A, B, { mode: 'bike', pref, signal });
  if (!alive()) return null;
  const far1 = a.d > DOCK_SKIP_M, far2 = b.d > DOCK_SKIP_M;
  let w1 = straightRoute(o, A, 'walk'), w2 = straightRoute(B, D, 'walk');
  const now = () => [far1 ? leg('walk1', 'walk', w1, A, a) : null, leg('ride', 'bike', ride, B, b), far2 ? leg('walk2', 'walk', w2, D, null) : null].filter(Boolean);
  const step = () => { if (show) show(now()); };
  const walk = async (x, y, z) => { try { return await bikeLegRoute(x, y, { mode: 'walk', signal }); } catch (e) { if (signal && signal.aborted) throw e; return z; } };
  step();
  if (far1) { w1 = await walk(o, A, w1); if (!alive()) return null; step(); }
  if (far2) { w2 = await walk(B, D, w2); if (!alive()) return null; step(); }
  return now();
}
async function routeDocks(t, bk, o, signal, alive) {
  let first = true;
  await dockLegs(bk.plan, o, t.dest, { pref: t.pref, signal, alive, show: legs => {
    bk.legs = legs;
    const ride = legs.find(l => l.kind === 'ride').route;
    t.routes = [ride]; t.engine = ride.engine;
    if (S.screen === 'preview') { renderSheet(true); drawBike(t); }
    if (first && !S.mapMoved) fitTrip(t);
    first = false;
  } });
}

// 대여소 바꾸기(목록·지도의 점)
function pickDock(t, side, id) {
  const bk = t.bk;
  if (!isDock(t) || !bk.plan) return;
  bk[side === 'a' ? 'keepA' : 'keepB'] = id;
  // 바꾸지 않은 쪽도 지금 것 그대로 둔다
  if (side === 'a') bk.keepB = bk.keepB || bk.plan.b.id; else bk.keepA = bk.keepA || bk.plan.a.id;
  if (bk.keepA === bk.keepB) { if (side === 'a') bk.keepB = null; else bk.keepA = null; }
  computeBike(t, { keep: true });
}
function pickDockAt(t, i) {
  const m = t.bk.marks && t.bk.marks[i];
  if (!m || m.pick || t.loading) return;
  if (m.side === 'a' && m.n === 0) { toast(`${dockShort(m.name)} 대여소에는 지금 자전거가 없습니다`); return; }
  pickDock(t, m.side, m.id);
}
async function refreshDocks(t) {
  const bk = t.bk;
  if (!isDock(t) || t.loading) return;
  toast('남은 자전거를 다시 받습니다…', 1500);
  const D = _docks.get(bk.city.id);
  if (D && Date.now() - D.at > 10e3) D.at = 0;       // 10초 안에 받은 것은 그대로
  computeBike(t, { keep: true });
}

// ── 지도 ──
function drawBike(t) {
  const bk = t.bk || {};
  if (isDock(t) && bk.legs) {
    MV.setRoutes([bk.legs.find(l => l.kind === 'ride').route], 0);
    MV.setWalkLines(bk.legs.filter(l => l.mode === 'walk').map(l => l.route.coords));
    bk.marks = dockMarks(bk);
    MV.setDocks(bk.marks);
  } else { MV.setRoutes(t.routes, t.sel); MV.setWalkLines(null); MV.setDocks(null); }
  MV.setCams([]); MV.setFacRoute([]);
}
function dockMarks(bk) {
  const { a, b, from, to } = bk.plan, out = [], seen = new Set();
  const add = (x, side, pick, label) => { if (seen.has(x.id)) return; seen.add(x.id); out.push({ ...x, side, pick, label }); };
  add(a, 'a', true, '빌리기'); add(b, 'b', true, '반납');
  from.slice(0, 8).forEach(x => add(x, 'a', false, ''));
  to.slice(0, 8).forEach(x => add(x, 'b', false, ''));
  return out;
}

// ── 아래 칸 ──
const minKo = s => `${Math.max(1, Math.round(s / 60))}분`;
const bikeCount = n => (n == null ? '몇 대인지 모름' : n ? `${n}대` : '없음');
function bikeKinds(t) {
  const now = t.bk ? t.bk.kind : store.settings.bikeKind;
  return h('div', { class: 'seg bikeseg', role: 'group', 'aria-label': '자전거 종류' },
    ...[['dock', svcWord(t)], ['ebike', BIKE_KIND_KO.ebike], ['own', BIKE_KIND_KO.own]].map(([k, label]) => h('button', { type: 'button', id: 'bk-' + k, 'aria-pressed': now === k ? 'true' : 'false', text: label,
      onclick: () => { if (now === k && !(t.bk && t.bk.want !== k)) return; setS('bikeKind', k); renderPlan(); computeBike(t); } })));
}
function bikeSheet(t) {
  const bk = t.bk || { kind: store.settings.bikeKind }, out = [bikeKinds(t)], dock = isDock(t);
  if (bk.note) out.push(h('p', { class: 'warnline', id: 'bikeNote', text: bk.note }));
  if (dock && t.stops.length) out.push(h('p', { class: 'warnline', text: `${josa(svcWord(t), '은/는')} 경유지 ${t.stops.length}곳을 빼고 출발지에서 도착지로 찾습니다.` }));
  if (t.loading && !t.routes.length) out.push(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), dock && !bk.plan ? '가까운 대여소를 찾는 중…' : '자전거 길을 찾는 중…'));
  if (t.err) out.push(h('p', { class: 'empty', text: t.err }), h('button', { class: 'btn', type: 'button', onclick: computeRoutes, text: '다시 찾기' }));
  if (bk.kind === 'ebike' && t.routes.length) out.push(bikeAppsBox(t));        // 전기자전거는 앱에서 찾는 것이 먼저
  if (dock && bk.legs) out.push(dockCard(t));
  else if (!dock && t.routes.length) out.push(h('div', { class: 'routes', role: 'radiogroup', 'aria-label': '자전거 경로 후보' }, ...t.routes.map((r, i) => bikeCard(t, r, i))));
  if (dock && bk.D) { const k = dockSource(bk); if (k) out.push(k); }
  if (dock ? bk.city && bk.legs : bk.kind === 'ebike' && t.err) out.push(bikeAppsBox(t));
  if (t.warn) out.push(h('p', { class: 'warnline', text: t.warn }));
  if (t.routes.length && !t.loading) {
    out.push(h('div', { class: 'go' },
      h('button', { class: 'btn', type: 'button', onclick: () => startNav(true) }, h('span', { svg: ic('play', 18, true) }), '모의 이동'),
      h('button', { class: 'btn btn--primary', type: 'button', id: 'btnStart', onclick: () => startNav(false) }, h('span', { svg: ic('nav', 20, true) }), '안내 시작')));
    out.push(h('p', { class: 'note' }, ...bikeNotes(t)));
  }
  return out.filter(Boolean);
}
// 전기자전거·내 자전거: 길마다 한 칸
function bikeCard(t, r, i) {
  const on = i === t.sel, tags = (r.tags || []).map(k => routeTag(r, k, t)).filter(Boolean);
  return h('button', { class: 'rcard', type: 'button', role: 'radio', 'aria-pressed': on ? 'true' : 'false', 'aria-checked': on ? 'true' : 'false', dataset: { id: r.id }, onclick: () => selectRoute(i) },
    h('span', { class: 'rcard__radio' }),
    h('span', { class: 'rcard__time num', text: fmtDur(r.duration) }),
    h('span', { class: 'rcard__eta num', text: fmtClock(Date.now() + r.duration * 1000) + ' 도착' }),
    h('span', { class: 'rcard__info num' }, fmtDistStr(r.distance)),
    h('span', { class: 'rcard__ease num', text: walkLine(r) }),
    tags.length ? h('span', { class: 'rcard__tags' }, ...tags.map(g => h('span', { class: 'tag ' + g[0], text: g[1] }))) : null,
    r.roads.length ? h('span', { class: 'rcard__via', text: r.roads.join(' · ') + ' 경유' }) : null);
}
// 대여소 자전거: 모두 걸리는 시간, 구간 막대, 빌릴 곳·반납할 곳(누르면 곁의 다른 대여소)
function dockCard(t) {
  const bk = t.bk, P = bk.plan, sum = legsSum(bk.legs), at = k => bk.legs.find(l => l.kind === k);
  const w1 = at('walk1'), ride = at('ride'), w2 = at('walk2');
  const bar = (l, cls, icon) => (l ? h('span', { class: 'tbar__seg ' + cls, style: `flex:${Math.max(l.dur, sum.dur * 0.12).toFixed(0)} 1 0`, title: `${l.mode === 'walk' ? '걷기' : '자전거'} ${minKo(l.dur)}` }, h('span', { svg: ic(icon, 14) }), h('span', { text: minKo(l.dur) })) : null);
  const side = (k, x, l) => {
    const a = k === 'a', open = bk.open === k;
    const near = (a ? P.from : P.to).filter(y => y.id !== x.id && y.id !== (a ? P.b.id : P.a.id)).slice(0, 5);
    const how = a ? (l ? `걸어서 ${minKo(l.dur)} · ${fmtDistStr(l.dist)}` : '바로 곁') : (l ? `도착지까지 걸어서 ${minKo(l.dur)} · ${fmtDistStr(l.dist)}` : '도착지 바로 곁');
    return [
      h('button', { class: 'bkdock', type: 'button', id: a ? 'bkA' : 'bkB', 'aria-expanded': open ? 'true' : 'false', disabled: !near.length, 'aria-label': `${a ? '빌릴 곳' : '반납할 곳'} ${dockShort(x.name)}, ${how}${a ? ', 자전거 ' + bikeCount(x.n) : ''}${near.length ? ' — 눌러서 다른 대여소 보기' : ''}`,
        onclick: () => { bk.open = open ? '' : k; renderSheet(true); } },
      h('span', { class: 'bkdock__k bkdock__k--' + k, text: a ? '빌리기' : '반납' }),
      h('span', { class: 'bkdock__txt' }, h('b', { text: dockShort(x.name) }), h('small', { class: 'num', text: how })),
      a ? h('span', { class: 'bkdock__n num' + (x.n == null ? ' is-none' : ''), text: x.n == null ? '?' : `${x.n}대` }) : null,
      near.length ? h('span', { class: 'bkdock__v', svg: ic('chevdown', 18) }) : null),
      open ? h('ul', { class: 'bklist', 'aria-label': a ? '빌릴 다른 대여소' : '반납할 다른 대여소' }, ...near.map(y => h('li', null,
        h('button', { type: 'button', disabled: a && y.n === 0, dataset: { id: y.id }, onclick: () => pickDock(t, k, y.id) },
          h('b', { text: dockShort(y.name) }), h('span', { class: 'num', text: `${a ? '여기서' : '도착지에서'} ${fmtDistStr(y.d)}` }), a ? h('span', { class: 'num bklist__n', text: bikeCount(y.n) }) : null)))) : null];
  };
  return h('section', { class: 'bikecard', 'aria-label': `${bk.city.svc} 길` },
    h('div', { class: 'bikecard__top' },
      h('span', { class: 'bikecard__ic', svg: ic('bike', 26) }),
      h('div', { class: 'bikecard__sum' },
        h('b', { class: 'num', id: 'bikeTime', text: fmtDur(sum.dur) }),
        h('span', { class: 'num', text: `${fmtClock(Date.now() + sum.dur * 1000)} 도착 · ${fmtDistStr(sum.dist)}` })),
      t.loading ? h('span', { class: 'spinner', 'aria-label': '걷는 길을 찾는 중' })
        : bk.D.live ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnDockRefresh', onclick: () => refreshDocks(t), text: '새로 고침' }) : null),
    h('div', { class: 'tbar bkbar' }, bar(w1, 'tbar__seg--walk', 'walk'), bar(ride, 'tbar__seg--bike', 'bike'), bar(w2, 'tbar__seg--walk', 'walk')),
    ...side('a', P.a, w1), ...side('b', P.b, w2));
}
// 대여소 자료의 사정: 숫자를 모르면 키를 넣는 길, 키가 안 되면 그 까닭
function dockSource(bk) {
  const D = bk.D, key = !!bikeKey();
  if (key && D.err) {
    return h('div', { class: 'keyline', id: 'dockKeyBad' }, h('p', { class: 'warnline', style: 'margin:0;flex:1', text: `남은 자전거 수를 받지 못했습니다. ${bikeErrText(D.err)}` }),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: openBikeKey, text: '키 확인' }));
  }
  if (!D.live) {
    return h('div', { class: 'keyline', id: 'dockNoCount' }, h('p', { class: 'note', style: 'margin:0', text: `지금 ${josa(bk.city.svc, '이/가')} 몇 대 남았는지는 모릅니다. 떠나기 전에 앱에서 확인하세요. 설정에 공공데이터포털 키(무료)를 넣으면 대여소마다 숫자가 보입니다.` }),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnBikeKey', onclick: openBikeKey, text: '키 넣기' }));
  }
  return null;
}
function bikeNotes(t) {
  const bk = t.bk, out = [], add = s => out.push(s + ' ');
  if (isDock(t)) {
    const o = bikeOrigin(t), foot = o ? walkSec(hav([o.lon, o.lat], [t.dest.lon, t.dest.lat])) : Infinity;
    if (legsSum(bk.legs).dur >= foot * 0.95) add(`걸어가면 약 ${minKo(foot)}으로 비슷하거나 더 빠릅니다.`);
    add(`걸리는 시간에 빌리고 반납하는 ${minKo(RENT_S + RETURN_S)}을 넣었습니다. 자전거는 시속 ${BIKE_KMH.dock}km로 셈했습니다. 안내를 시작하면 대여소까지 걷기 → 자전거 → 걷기를 차례로 알려 줍니다.`);
    if (bk.D.src === 'open') add('남은 자전거: 공공데이터포털 ‘전국 공영자전거 실시간 정보’.');
    else { out.push(bk.D.live ? '남은 자전거: ' : '대여소 자리: ', h('a', { href: 'https://citybik.es', target: '_blank', rel: 'noopener', text: 'CityBikes' }), '. '); }
  } else add(`자전거는 시속 ${BIKE_KMH[bk.kind]}km로 셈했고 신호를 기다리는 시간은 조금만 들어 있습니다.`);
  add('차도로 안내하는 곳이 있으니 실제 길과 표지를 보며 타세요.');
  out.push(`경로: ${ROUTE_ENGINES[t.engine] ? ROUTE_ENGINES[t.engine].label : ''}(FOSSGIS) · OpenStreetMap`);
  return out;
}

// ── 앱 열기 ──
// 그 도시에서 빌리는 앱(마지막에 연 것 먼저)
function dockApps(city) { const L = (city && city.app) || [], k = store.settings.bikeApp; return L.includes(k) ? [k, ...L.filter(x => x !== k)] : L; }
const bikeAppBtn = (id, o) => appBtn(BIKE_APPS[id], id, o);
function appBtn(a, id, { cls = 'btn', bid = 'app-' + id, label = '', onOpen = null } = {}) {      // a: BIKE_APPS·CHG_APPS 의 한 줄
  const L = appLinks(a), dot = h('span', { class: 'bkapp__dot', style: `background:${a.c}`, 'aria-hidden': 'true' }), txt = label || L.name;
  const go = () => { if (onOpen) onOpen(id); };
  if (ENV.android) return h('a', { class: cls, id: bid, href: L.intent, onclick: go }, dot, txt);
  if (ENV.mobile && L.direct) return h('button', { class: cls, type: 'button', id: bid, onclick: () => { go(); openAppOrStore(L.app, L.ios); } }, dot, txt);
  return h('a', { class: cls, id: bid, href: ENV.mobile ? L.ios : L.play, target: '_blank', rel: 'noopener', onclick: go }, dot, txt);
}
function bikeAppsBox(t) {
  const bk = t.bk, dock = isDock(t);
  const ids = dock ? (bk.city ? bk.city.app : []) : EBIKE_APPS;
  const opened = id => { addRecent(t.dest); if (dock) setS('bikeApp', id); else copyText(t.dest.addr || t.dest.name, '도착지를 복사했습니다. 앱의 검색 칸에 붙여 넣으세요'); };
  const head = dock ? `${bk.city ? bk.city.svc : '자전거'} 빌리기는 앱에서` : '전기자전거는 앱에서 찾습니다';
  const sub = dock ? (ids.length ? '스토어의 앱 화면이 나오면 ‘열기’를 누르세요.' : `${bk.city.city} 공영자전거 앱에서 빌리세요.`)
    : '어디에 자전거가 있는지는 회사들이 공개하지 않습니다. 스윙·지쿠는 스토어의 앱 화면에서 ‘열기’를 누르세요. 앱에 붙여 넣을 수 있게 도착지 주소를 복사해 둡니다.';
  return h('div', { class: 'handoff handoff--main bkapps', id: 'bikeApps' },
    h('div', { class: 'handoff__txt' }, h('b', { text: head }), h('span', { text: sub })),
    ids.length ? h('div', { class: 'handoff__btns' }, ...ids.map(id => bikeAppBtn(id, { onOpen: opened }))) : null);
}

// ── 설정 → 자전거: 공공데이터포털 인증키(이 기기에만) ──
function openBikeKey() {
  openSettings();
  const inp = document.getElementById('bikeKey');
  if (inp) { inp.scrollIntoView({ block: 'center' }); try { inp.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }
}
// 키를 바꾸면 받아 둔 대여소는 버리고, 자전거 경로 화면에서 연 설정이면 닫을 때 다시 찾는다
function bikeKeyChanged() { _docks.clear(); if (S.trip && S.trip.mode === 'bike' && S.trip.bk) S.trip.bk.stale = true; }
function bikeGroup(st) {
  const msg = h('span', { class: 'muted', id: 'bikeKeyMsg', style: 'font-size:12.5px;display:block', 'aria-live': 'polite', text: st.bikeKey ? '키가 저장되어 있습니다.' : '' });
  const save = v => { setS('bikeKey', v.trim()); bikeKeyChanged(); };
  const inp = h('input', { class: 'field field--wide', type: 'text', id: 'bikeKey', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: '일반 인증키 붙여넣기', value: st.bikeKey, 'aria-label': '공공데이터포털 인증키',
    onchange: e => { save(e.target.value); e.target.value = store.settings.bikeKey; msg.textContent = store.settings.bikeKey ? '저장했습니다. ‘시험’으로 확인해 보세요.' : '키를 지웠습니다. 서울은 대여소 자리만 보입니다.'; } });
  const test = h('button', { class: 'btn btn--sm', type: 'button', id: 'bikeKeyTest', text: '시험', onclick: async () => {
    if (inp.value.trim() !== store.settings.bikeKey) save(inp.value);
    if (!bikeKey()) { msg.textContent = '먼저 키를 넣으세요.'; return; }
    msg.textContent = '확인하는 중…';
    try {
      const L = await fetchDocksOpen(BIKE_CITY[0], bikeKey()), n = L.reduce((a, x) => a + (x.n || 0), 0);
      msg.textContent = L.length ? `됩니다. 서울 따릉이 대여소 ${L.length.toLocaleString('ko-KR')}곳, 지금 ${n.toLocaleString('ko-KR')}대를 받았습니다.` : '키는 맞지만 서울 자료가 비어 있습니다. 잠시 뒤 다시 해 보세요.';
    } catch (e) { msg.textContent = bikeErrText(e); }
  } });
  return h('section', { class: 'group', id: 'bikeGroup' }, h('h2', { text: '자전거' }),
    h('div', { class: 'row' },
      h('div', { class: 'row__label' }, h('b', { text: '공공데이터포털 인증키' }),
        h('span', null, '넣으면 경로 화면의 ‘자전거’에서 따릉이 대여소마다 지금 몇 대 남았는지 보고, 비어 있는 대여소는 피해서 안내합니다(광주·창원 등 11개 지자체도). 무료입니다. ',
          h('a', { href: 'https://www.data.go.kr/data/15126639/openapi.do', target: '_blank', rel: 'noopener', text: '전국 공영자전거 실시간 정보' }),
          ' 화면에서 로그인하고 ‘활용신청’을 누르면 바로 승인됩니다. 마이페이지에 나오는 일반 인증키를 복사해 넣으세요. 키는 이 기기에만 저장됩니다.')),
      h('div', { style: 'flex:1 1 100%;display:flex;gap:8px;align-items:center' }, inp, test),
      h('div', { style: 'flex:1 1 100%;margin-top:-6px' }, msg)));
}
