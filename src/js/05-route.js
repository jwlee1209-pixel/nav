// ───────────────────────── 경로 탐색(무료 OSM 경로 엔진) ─────────────────────────
// FOSSGIS 가 운영하는 공개 서버(초당 1회 이하, 가벼운 개인 사용)
const ROUTE_ENGINES = {
  valhalla: { label: 'Valhalla', base: 'https://valhalla1.openstreetmap.de/route', trace: 'https://valhalla1.openstreetmap.de/trace_attributes' },
  osrm: { label: 'OSRM', base: 'https://routing.openstreetmap.de/routed-car/route/v1/driving/', foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/' },
};
const PREF_KO = { fast: '추천', short: '최단거리', free: '무료도로', nohwy: '고속도로 회피' };
const WALK_PREF_KO = { fast: '추천', short: '최단거리', nostairs: '계단 피하기' };
const MODE_KO = { car: '차량', walk: '도보', transit: '대중교통', taxi: '택시' };
const prefsOf = mode => (mode === 'walk' ? WALK_PREF_KO : mode === 'transit' ? TRANSIT_PREF_KO : PREF_KO);
const prefLabel = (mode, pref) => prefsOf(mode)[pref] || '추천';
const WALK_KMH = 4.5;            // 걷는 속도(신호 대기 포함 도심 평균에 가깝게)
const routePace = pacer(1100);

const VOICE_KINDS = new Set(['turn', 'uturn', 'ramp', 'exit', 'fork', 'merge', 'roundabout', 'ferry', 'waypoint', 'arrive', 'steps', 'elevator', 'escalator', 'building']);

// mode: car 차량 · walk 도보
// exclude: 빼고 찾을 길 위의 점 [{lon, lat}] — 안내 중 가지 않은 길(v5.4). Valhalla 만(OSRM 은 무시)
async function findRoutes(points, { pref = 'fast', heading = null, engine = 'auto', signal, noFallback = false, costing = null, mode = 'car', exclude = null } = {}) {
  let order = engine === 'osrm' ? ['osrm', 'valhalla'] : ['valhalla', 'osrm'];
  if (noFallback) order = order.slice(0, 1);
  if (mode === 'walk') heading = null;      // 걷는 사람은 바로 돌아설 수 있다
  const errs = [];
  for (const eng of order) {
    try {
      const r = eng === 'valhalla' ? await viaValhalla(points, pref, heading, signal, costing, mode, exclude) : await viaOsrm(points, pref, heading, signal, mode);
      r.routes.forEach(x => { x.mode = mode; });
      if (r.routes.length) {
        if (errs.length) r.warn = (r.warn ? r.warn + ' ' : '') + `${ROUTE_ENGINES[order[0]].label} 서버가 응답하지 않아 ${josa(ROUTE_ENGINES[eng].label, '으로/로')} 찾았습니다.`;
        return r;
      }
      errs.push({ eng, msg: 'no-route' });
    } catch (e) {
      if (signal && signal.aborted) throw e;
      errs.push({ eng, msg: e.message, status: e.status, data: e.data });
    }
  }
  const err = new Error('route-failed');
  err.detail = errs;
  err.noPath = errs.some(e => e.status === 400 || e.msg === 'no-route' || (e.data && /NoRoute|No path/i.test(JSON.stringify(e.data))));
  throw err;
}

// ── Valhalla ──
async function viaValhalla(points, pref, heading, signal, costing = null, mode = 'car', exclude = null) {
  if (mode === 'walk') return viaValhallaWalk(points, pref, signal, costing);
  const auto = {};
  if (pref === 'short') auto.shortest = true;
  if (pref === 'free') auto.use_tolls = 0;
  if (pref === 'nohwy') auto.use_highways = 0;
  // 운전하기 쉬운 길: 길 이름이 바뀔 때(회전)마다 비용을 더 매기고, 이면도로·생활도로·서비스도로를 피한다.
  // 거리도 조금 따져(use_distance) 회전을 줄이려고 멀리 돌아가는 길은 덜 고르게 한다.
  if (pref === 'easy') Object.assign(auto, { maneuver_penalty: 30, service_penalty: 40, service_factor: 2, use_living_streets: 0, use_tracks: 0, use_distance: 0.2 });
  if (costing) Object.assign(auto, costing);
  // 가운데 점은 ‘지나가는 점’(type through: 멈추지 않고 유턴도 하지 않음)일 수 있다 — 그 점에서 갈 방향(heading),
  // 붙일 길의 종류(search_filter: 예 고속도로·큰길만, 진출입로 빼고)와 찾을 거리(search_cutoff, m)도
  const locations = points.map((p, i) => {
    const o = { lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6), type: p.type === 'through' && i > 0 && i < points.length - 1 ? 'through' : 'break' };
    if (i === 0 && heading != null) { o.heading = Math.round(heading) % 360; o.heading_tolerance = 50; }
    if (i > 0 && p.heading != null) { o.heading = Math.round((p.heading % 360 + 360) % 360); o.heading_tolerance = p.tol || 60; }
    if (p.filter) o.search_filter = p.filter;
    if (p.cutoff) o.search_cutoff = Math.round(p.cutoff);
    return o;
  });
  // turn_lanes: 회전마다 차로(OSM turn:lanes — 어느 차로가 어느 쪽으로 가는지, 이 길에 쓸 차로)를 함께 받는다(v5.3 차선 안내)
  const req = { locations, costing: 'auto', costing_options: { auto }, units: 'kilometers', language: 'en-US', directions_type: 'maneuvers', turn_lanes: true, alternates: points.length === 2 && pref !== 'easy' ? 2 : 0 };
  const data = await valhallaExcluding(req, exclude, signal);
  const trips = [data.trip, ...(data.alternates || []).map(a => a && a.trip)].filter(Boolean);
  const routes = trips.map((t, k) => normValhalla(t, k)).filter(Boolean);
  if (pref === 'short') routes.sort((a, b) => a.distance - b.distance);
  return { engine: 'valhalla', routes };
}

// 빼고 찾을 길(exclude_locations: 그 점에 가장 가까운 길 토막을 쓰지 않는다)을 넣어 요청하고, 그 때문에 길을 못 찾으면
// (빼는 점이 지금 있는 길·지나는 점의 길에 붙었을 때 등) 빼지 않고 한 번 더(v5.4)
async function valhallaExcluding(req, exclude, signal) {
  const ask = r => routePace(() => fetchJSON(ROUTE_ENGINES.valhalla.base + '?json=' + encodeURIComponent(JSON.stringify(r)), { timeout: 15000, signal }));
  if (!exclude || !exclude.length) return ask(req);
  try {
    return await ask({ ...req, exclude_locations: exclude.slice(0, 10).map(p => ({ lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6) })) });
  } catch (e) {
    if ((signal && signal.aborted) || e.status !== 400) throw e;
    return ask(req);
  }
}

// 도보: pedestrian 비용 모델. 계단 피하기 = 계단마다 10분만큼의 비용(다른 길이 없으면 계단도 쓴다)
async function viaValhallaWalk(points, pref, signal, costing = null) {
  const ped = { walking_speed: WALK_KMH };
  if (pref === 'short') ped.shortest = true;
  if (pref === 'nostairs') ped.step_penalty = 600;
  if (costing) Object.assign(ped, costing);
  const locations = points.map(p => ({ lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6), type: 'break' }));
  const req = { locations, costing: 'pedestrian', costing_options: { pedestrian: ped }, units: 'kilometers', language: 'en-US', directions_type: 'maneuvers', alternates: points.length === 2 ? 2 : 0 };
  const url = ROUTE_ENGINES.valhalla.base + '?json=' + encodeURIComponent(JSON.stringify(req));
  const data = await routePace(() => fetchJSON(url, { timeout: 15000, signal }));
  const trips = [data.trip, ...(data.alternates || []).map(a => a && a.trip)].filter(Boolean);
  const routes = trips.map((t, k) => normValhalla(t, k)).filter(Boolean);
  if (pref === 'short') routes.sort((a, b) => a.distance - b.distance);
  return { engine: 'valhalla', routes };
}

const VAL_TYPE = {
  1: ['depart'], 2: ['depart', 'right'], 3: ['depart', 'left'],
  4: ['arrive'], 5: ['arrive', 'right'], 6: ['arrive', 'left'],
  7: ['name'], 8: ['continue'],
  9: ['turn', 'slight right'], 10: ['turn', 'right'], 11: ['turn', 'sharp right'],
  12: ['uturn', 'right'], 13: ['uturn', 'left'],
  14: ['turn', 'sharp left'], 15: ['turn', 'left'], 16: ['turn', 'slight left'],
  17: ['ramp', 'straight'], 18: ['ramp', 'right'], 19: ['ramp', 'left'],
  20: ['exit', 'right'], 21: ['exit', 'left'],
  22: ['fork', 'straight'], 23: ['fork', 'right'], 24: ['fork', 'left'],
  25: ['merge', 'straight'], 26: ['roundabout'], 27: ['rbexit'],
  28: ['ferry'], 29: ['ferryexit'], 37: ['merge', 'right'], 38: ['merge', 'left'],
  39: ['elevator'], 40: ['steps'], 41: ['escalator'], 42: ['building', 'enter'], 43: ['building', 'exit'],   // 도보
};

const signText = arr => (arr || []).map(x => x && x.text).filter(Boolean);

// 길 이름: Valhalla 는 고속도로·자동차전용도로에서 노선 번호(‘1’)를 이름(‘경부고속도로’)보다 앞에 준다 —
// 한글 이름이 있으면 그것, 없으면 숫자만이 아닌 이름, 그것도 없으면 첫 이름
function roadName(names) {
  return names.find(n => /[가-힣]/.test(n)) || names.find(n => !/^[\d\s-]+$/.test(n)) || names[0] || '';
}
function normValhalla(trip, k) {
  const legs = trip.legs || [];
  if (!legs.length) return null;
  const coords = [], steps = [];
  legs.forEach((leg, li) => {
    const shape = decodePolyline(leg.shape || '', 6);
    if (!shape.length) return;
    let base;
    if (!coords.length) { base = 0; coords.push(...shape); }
    else { base = coords.length - 1; coords.push(...shape.slice(1)); }
    for (const m of leg.maneuvers || []) {
      const [kind0, mod] = VAL_TYPE[m.type] || ['continue'];
      let kind = kind0;
      if (kind === 'depart' && li > 0) kind = 'skip';
      if (kind === 'arrive' && li < legs.length - 1) kind = 'waypoint';
      const sign = m.sign || {};
      const toward = signText(sign.exit_toward_elements);
      const branch = signText(sign.exit_branch_elements);
      steps.push({
        idx: base + (m.begin_shape_index || 0), leg: li, kind, mod: mod || null,
        side: (kind === 'arrive' || kind === 'waypoint') ? (mod || null) : null,
        exit: m.roundabout_exit_count || null,
        name: roadName(m.street_names || m.begin_street_names || []),
        toward: toward.length ? toward.slice(0, 2).join('·') : (branch.length ? branch.slice(0, 2).join('·') : ''),
        signs: [...toward, ...branch],                 // 이정표 글자 전부(노면 색깔 유도선 글자와 견준다)
        exitRef: signText(sign.exit_number_elements)[0] || '',
        exitName: signText(sign.exit_name_elements)[0] || '',
        hw: !!m.highway, toll: !!m.toll,
        len: (m.length || 0) * 1000, dur: m.time || 0,
        lanes: lanesValhalla(m.lanes),
      });
    }
  });
  const s = trip.summary || {};
  return finalizeRoute(coords, steps, {
    engine: 'valhalla', k,
    distance: (s.length || 0) * 1000, duration: s.time || 0,
    hasToll: !!s.has_toll, hasHwy: !!s.has_highway, hasFerry: !!s.has_ferry,
  });
}

// ── 기록한 길 따라가기(주행 기록·즐겨찾는 경로) ──
// Valhalla 에 ‘지나는 점(through: 멈추지 않고 유턴도 하지 않는 점)’을 기록한 길 위에 찍어 그 길을 따르게 한다.
//  · 회전한 곳(줄인 선의 꼭짓점)을 지나 나가는 길 위 약 70 m — 꼭짓점 자체는 교차로라 옆 길에 붙을 수 있다
//  · 긴 직선은 고르게 채운다(같은 고속도로·큰길을 지키게)
//  · 점마다 진행 방향(heading)을 붙여 중앙분리대가 있는 길의 반대 차로에 붙지 않게
//  · 꼭 지날 곳(저장한 경로에서 지도를 눌러 넣었던 곳)은 먼저 넣는다(v5.8)
// 공개 서버(FOSSGIS)는 한 요청에 지점 10곳까지다 — 넘으면 400 ‘150 Exceeded max locations: 10’(2026-12 실제 서버로 확인).
// v5.7 까지는 20곳으로 알고 지나는 점을 15곳까지 찍어, 점이 9곳 넘게 나오는 긴 길(대개 수십 km)은 따라가는 경로를 늘 찾지 못했다.
const VAL_MAX_LOCS = 10;
const FOLLOW_MAX = VAL_MAX_LOCS - 2;            // 출발·도착을 빼고
// 점의 무게: 꼭 지날 곳 > 다르게 간 곳(고쳐 찾을 때) > 회전 뒤 > 직선 채움. 한도를 넘으면 가벼운 점부터, 같은 무게면 이웃과 가까운 점부터 뺀다
const VIA_W = { must: 3, gap: 2, turn: 1, fill: 0 };
function fitVias(list, max, total) {
  const out = [];
  for (const x of list.slice().sort((a, b) => a.d - b.d)) {
    const p = out[out.length - 1];
    if (p && x.d - p.d < 50) { if (VIA_W[x.kind] > VIA_W[p.kind]) out[out.length - 1] = x; continue; }   // 50 m 안의 두 점은 무거운 것 하나
    out.push(x);
  }
  while (out.length > max) {
    const w = Math.min(...out.map(x => VIA_W[x.kind]));
    let best = -1, bg = Infinity;
    out.forEach((x, k) => {
      if (VIA_W[x.kind] !== w) return;
      const g = (k > 0 ? x.d - out[k - 1].d : x.d) + (k < out.length - 1 ? out[k + 1].d - x.d : total - x.d);
      if (g < bg) { bg = g; best = k; }
    });
    out.splice(best, 1);
  }
  return out;
}
const viaAt = (track, cum, d, kind) => { const a = pointAt(track, cum, d); return { lon: a.p[0], lat: a.p[1], h: a.brg, d, kind }; };
// must: 꼭 지날 곳(길 위 거리, m)
function throughPoints(track, max = FOLLOW_MAX, must = []) {
  const cum = cumDist(track), total = cum[cum.length - 1];
  if (!(total >= 400)) return [];
  const keep = must.filter(d => d > 60 && d < total - 60);
  const room = Math.max(1, max - keep.length);
  let tol = 12, idx;
  for (;;) {
    idx = simplifyIdx(track, tol).slice(1, -1);
    if (idx.length <= Math.round(room * 0.75) || tol > 4000) break;
    tol *= 1.5;
  }
  const turns = [];
  const bounds = [...idx.map(i => cum[i]), total];
  idx.forEach((i, k) => {
    const off = Math.min(70, (bounds[k + 1] - cum[i]) / 2);
    if (off >= 8) turns.push(cum[i] + off);
  });
  const spacing = Math.max(2500, total / (room + 1));
  const all = [];
  let prev = 0;
  for (const d of [...turns, total]) {
    const gap = d - prev;
    if (gap > spacing * 1.5) { const n = Math.floor(gap / spacing); for (let j = 1; j <= n; j++) all.push({ d: prev + gap * j / (n + 1), kind: 'fill' }); }
    if (d < total) all.push({ d, kind: 'turn' });
    prev = d;
  }
  let pts = all.filter(x => x.d > 150 && x.d < total - 150).sort((a, b) => a.d - b.d);
  pts = pts.filter((x, k) => k === 0 || x.d - pts[k - 1].d >= 60);
  return fitVias([...pts, ...keep.map(d => ({ d, kind: 'must' }))], max, total).map(x => viaAt(track, cum, x.d, x.kind));
}
// 경로 위에서 그 점들(지도를 눌러 넣은 지나는 곳)에 가장 가까운 곳 [[경도, 위도]] — 경로가 그 곁(손가락 오차 + 50 m, 적어도 400 m)을 지나는 것만
function keepOn(coords, pts, cum = null) {
  if (!coords || coords.length < 2 || !pts || !pts.length) return [];
  const c = cum || cumDist(coords);
  return pts.map(p => (p && isFinite(+p.lat) && isFinite(+p.lon) ? { p, q: nearestOnLine(coords, [+p.lon, +p.lat], 0, coords.length - 1, c) } : null))
    .filter(x => x && x.q.d < Math.max(400, (+x.p.reach || 0) + 50))
    .map(x => pointAt(coords, c, x.q.along).p.map(v => +v.toFixed(5)));
}

// 지점: 출발(지금 위치) → 지나는 점들 → 도착
async function alongRequest(start, vias, dest, mode, heading, signal, withHeading = true, exclude = null) {
  const walk = mode === 'walk';
  const ll = p => ({ lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6) });
  const locations = [
    { ...ll(start), type: 'break', ...(heading != null && !walk ? { heading: Math.round(heading) % 360, heading_tolerance: 50 } : {}) },
    ...vias.map(v => ({ ...ll(v), type: 'through', ...(withHeading && !walk ? { heading: Math.round(v.h) % 360, heading_tolerance: 60 } : {}) })),
    { ...ll(dest), type: 'break' },
  ];
  const req = { locations, costing: walk ? 'pedestrian' : 'auto', costing_options: walk ? { pedestrian: { walking_speed: WALK_KMH } } : { auto: {} },
    units: 'kilometers', language: 'en-US', directions_type: 'maneuvers', ...(walk ? {} : { turn_lanes: true }) };
  const data = await valhallaExcluding(req, walk ? null : exclude, signal);
  const r = data && data.trip ? normValhalla(data.trip, 0) : null;
  if (!r) { const e = new Error('no-route'); e.status = 400; throw e; }
  r.mode = mode;
  return r;
}

// 경로 찾기에 함께 넣을 즐겨찾는 경로: 같은 이동 수단으로, 도착지 곁(300 m)에서 끝나고 지금 출발지 곁(800 m)을
// 지나는 것. 출발지 곁부터 남은 길이 곧은 거리의 90%는 되어야 한다(되짚는 짧은 조각 빼기). 많이 쓴 것부터 max 개
const FAV_R = { dest: 300, join: 800 };
function favRoutesFor(start, dest, mode = 'car', max = 2) {
  const S0 = [+start.lon, +start.lat], D0 = [+dest.lon, +dest.lat];
  const direct = hav(S0, D0);
  if (!(direct >= 300)) return [];
  const walk = mode === 'walk', out = [];
  for (const r of store.froutes) {
    if ((r.mode === 'walk') !== walk) continue;
    let trk = null;
    try { trk = routeTrack(r); } catch (e) { /* 깨진 길 */ }
    if (!trk || trk.length < 2) continue;
    if (Math.min(hav(trk[trk.length - 1], D0), hav([r.dest.lon, r.dest.lat], D0)) > FAV_R.dest) continue;
    const cum = cumDist(trk);
    const near = nearestOnLine(trk, S0, 0, trk.length - 1, cum);
    if (near.d > FAV_R.join) continue;
    const len = cum[cum.length - 1] - near.along;
    if (len < Math.max(300, direct * 0.9)) continue;
    out.push({ fav: r, track: trk, len, join: near.d });
  }
  // 우선 경로(v5.9)가 먼저, 그다음 많이 쓴 것
  return out.sort((a, b) => (b.fav.pri ? 1 : 0) - (a.fav.pri ? 1 : 0) || (b.fav.n || 0) - (a.fav.n || 0) || a.join - b.join).slice(0, max);
}
// 우선 경로 둘이 같은 길찾기를 두고 겨루는가: 같은 이동 수단, 도착지 300 m·출발지 800 m 안(한 길에 우선 경로는 하나)
const priClash = (a, b) => (a.mode === 'walk') === (b.mode === 'walk')
  && hav([+a.dest.lon, +a.dest.lat], [+b.dest.lon, +b.dest.lat]) <= FAV_R.dest && hav([+a.from.lon, +a.from.lat], [+b.from.lon, +b.from.lat]) <= FAV_R.join;

// a 초가 b 초보다 훨씬 오래 걸리는가(5분, 긴 길은 25% 넘게) — 안내 중 원래 경로로 되돌아갈지 견줄 때
const muchSlower = (a, b) => a > b + Math.max(300, b * 0.25);

// track: 기록한 길 [[경도, 위도], …], start: 지금 위치(또는 고른 출발지), dest: 도착지, exclude: 빼고 찾을 길 위의 점(v5.4),
// keep: 꼭 지날 곳 [[경도, 위도], …](저장한 경로에서 지도를 눌러 넣었던 곳 — 남은 길 30 m 안의 것만, v5.8),
// rounds: 기록과 다르게 간 곳을 고쳐 다시 찾는 횟수(안내 중 다시 찾을 때는 빨리 1번)
async function findRoutesAlong(track, { start, dest, mode = 'car', heading = null, signal, exclude = null, keep = null, rounds = 2, splice = true } = {}) {
  const cum = cumDist(track);
  const near = nearestOnLine(track, [start.lon, start.lat], 0, track.length - 1, cum);
  // 지금 위치에서 기록에 가장 가까운 곳부터 남은 길
  const rest = [pointAt(track, cum, near.along).p, ...track.slice(near.i + 1)];
  if (lineLen(rest) < 50) { const e = new Error('track-done'); e.status = 400; throw e; }
  const rc = cumDist(rest), total = rc[rc.length - 1];
  const must = (keep || []).map(p => nearestOnLine(rest, p, 0, rest.length - 1, rc)).filter(q => q.d < 30).map(q => q.along);
  let vias = throughPoints(rest, FOLLOW_MAX, must);
  let r, head = true;
  try { r = await alongRequest(start, vias, dest, mode, heading, signal, true, exclude); }
  catch (e) {
    if (signal && signal.aborted) throw e;
    if (e.status !== 400) throw e;
    head = false;
    r = await alongRequest(start, vias, dest, mode, heading, signal, false, exclude);   // 진행 방향을 빼고 한 번 더(점이 길에서 조금 떨어진 경우)
  }
  let cov = coverage(rest, r.coords);
  // 기록과 다르게 간 곳: 그 구간이 시작되는 곳(기록 위) 조금 뒤에 점을 넣는다(긴 구간부터). 지점 한도를 넘으면 가벼운 점
  // (직선 채움 → 회전 뒤)을 빼고 — 꼭 지날 곳은 그대로 — 다시 찾아, 기록을 더 많이 따르면 그 경로로. 많아야 rounds 번.
  // 비율이 높아도 150 m 넘게 다르게 간 곳이 있으면 고친다(긴 길에서 몇 km 돌아가는 옆길을 건너뛰지 않게). 다만 지금 위치에서
  // 기록으로 들어가는 첫머리(기록에서 떨어진 거리의 세 배, 적어도 300 m)는 빼고 — 거기에 점을 찍으면 기록의 첫 점까지 되짚어 간다
  const lead = Math.max(300, near.d * 3);
  const off = c => c.gaps.map(([a, b]) => (a > 0 ? [a, b] : [Math.min(b, lead), b])).filter(([a, b]) => b - a >= 40);
  // 기록보다 얼마나 더 긴 길인가(v6.1): 지도에 막힌 길 너머에 점을 찍으면 서버는 그 점까지 멀리 돌아 들어갔다 유턴해 나오는
  // 길을 준다 — 기록을 조금 더 지나도 그렇게 헤매는 길(앞 길보다 150 m 넘게 더 긴 길)은 고르지 않는다
  const base = total + near.d + hav(rest[rest.length - 1], [+dest.lon, +dest.lat]);
  const over = x => x.distance - base;
  for (let k = 0; k < rounds && (cov.share < 0.95 || off(cov).some(([a, b]) => b - a >= 150)); k++) {
    const add = off(cov).sort((x, y) => (y[1] - y[0]) - (x[1] - x[0])).slice(0, FOLLOW_MAX)
      .map(([a, b]) => Math.min(b, a + Math.min(80, (b - a) / 2) + 20))
      .filter(d => d > 60 && d < total - 60).map(d => viaAt(rest, rc, d, 'gap'));
    const next = fitVias([...vias, ...add], FOLLOW_MAX, total);
    if (next.length === vias.length && next.every((x, i) => x === vias[i])) break;
    let r2;
    try { r2 = await alongRequest(start, next, dest, mode, heading, signal, head, exclude); }
    catch (e) { if (signal && signal.aborted) throw e; break; }
    const cov2 = coverage(rest, r2.coords);
    if (cov2.share > cov.share && over(r2) <= Math.max(over(r), 0) + 150) { r = r2; cov = cov2; vias = next; } else break;
  }
  // 지도에 막혀 있거나 없는 길: 기록한 길을 그대로 잇는다(v6.1)
  const sp = splice ? spliceTrack(r, rest, rc, { join: near.d, dest, start, mode }) : null;
  if (sp) { sp.mode = r.mode; r = sp; cov = coverage(rest, r.coords); }
  r.follow = { share: cov.share, vias: vias.length, join: near.d, len: total, ...(sp ? { cut: sp.cut.n, cutLen: sp.cut.len } : {}) };
  return { engine: 'valhalla', routes: [r] };
}

// ── 기록한 길 이어 붙이기(v6.1) ──
// 기록에는 지나갔는데 경로 서버는 그 길로 가지 못하는 곳: 지도에 막혀 있는 길(차단기·출입 통제로 통행 금지인 길 — 실제로는
// 지날 수 있는 사람만 지나는 길), 지도에 없는 길(새로 난 길 등). 지나는 점을 찍어도 서버는 그 앞에서 유턴하거나 멀리 돌아가
// 헤매는 길을 준다. 그런 곳은 경로를 기록한 길로 바꿔 잇는다 — 그 안의 회전은 기록한 길의 꺾임으로 안내(길 이름 없이).
// 경로가 기록보다 짧거나 비슷한 길이로 다르게 간 곳(기록이 돌아간 곳·나란한 길)과 긴 구간(1.5 km 넘게, 유턴이 없으면)은 그대로.
const SPLICE = { tol: 30, step: 20, back: 40, ratio: 1.2, add: 100, uturn: 40, maxLen: 1500, maxLenU: 3000, merge: 80, join: 60, end: 150, endLen: 400, kmh: 20, name: '기록한 길' };

// 기록한 길 a 를 20 m 마다 보며 경로 b 위의 짝(b 위 거리 rd, 30 m 안에 없으면 null). 경로 위 거리는 뒤로 가지 않는다 —
// 경로가 유턴해 같은 길로 되돌아온 곳에 거꾸로 붙지 않게
function trackMatch(a, ca, b, cb, tol = SPLICE.tol, step = SPLICE.step) {
  const total = ca[ca.length - 1], n = b.length, out = [];
  // 경로를 32 점씩 나눈 상자(30 m 넓힘): 상자 밖의 토막은 건너뛴다(긴 경로에서도 휴대폰에서 빠르게)
  const B = 32, ky = tol / 111000, kx = tol / (111000 * Math.cos((b[0][1] || 37) * Math.PI / 180)), box = [];
  for (let i = 0; i < n - 1; i += B) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let j = i; j <= Math.min(n - 1, i + B); j++) { const q = b[j]; if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    box.push([x0 - kx, x1 + kx, y0 - ky, y1 + ky]);
  }
  let k = 0, prev = 0;
  const look = (p, from, to) => {
    let best = null;
    for (let i = from; i < to; i++) {
      if (i % B === 0 || i === from) { const bx = box[(i / B) | 0]; if (bx && (p[0] < bx[0] || p[0] > bx[1] || p[1] < bx[2] || p[1] > bx[3])) { i = ((i / B) | 0) * B + B - 1; continue; } }
      if (cb[i + 1] < prev - 1e-6) continue;
      const q = projSeg(p, b[i], b[i + 1]);
      let along = cb[i] + (cb[i + 1] - cb[i]) * q.t, d = q.d;
      if (along < prev) { along = prev; d = hav(p, pointAt(b, cb, prev).p); }
      if (!best || d < best.d) best = { i, d, along };
    }
    return best;
  };
  for (let x = 0; ; x += step) {
    const d = Math.min(x, total), p = pointAt(a, ca, d).p;
    let q = look(p, k, Math.min(n - 1, k + 400));
    if ((!q || q.d > tol) && k + 400 < n - 1) { const q2 = look(p, k, n - 1); if (q2 && (!q || q2.d < q.d)) q = q2; }
    if (q && q.d <= tol) { k = q.i; prev = q.along; out.push({ d, rd: q.along }); } else out.push({ d, rd: null });
    if (d >= total) break;
  }
  return out;
}

// r: 서버 경로, tr·tc: 남은 기록한 길과 누적 거리, join: 지금 위치에서 기록까지(m), dest: 도착지. 이은 경로(없으면 null)
// 기록 위 이웃한 두 짝 사이를 서버 길이 기록보다 훨씬 길게(1.2배 + 100 m) 가거나 유턴하며 돌아가면 그 사이를 잇는다 —
// 기록에서 아주 떨어지지 않고(30 m 안) 막힌 곳 양쪽만 찍고 오는 길도 잡는다. 처음(기록 위에서 출발)·끝(도착지가 기록 끝 곁)도
function spliceTrack(r, tr, tc, { join = 0, dest = null, start = null, mode = 'car' } = {}) {
  if (!r || !r.coords || r.coords.length < 2 || !r.steps || tr.length < 2) return null;
  const rc = r.cum, rT = rc[rc.length - 1], T0 = tc[tc.length - 1];
  const m = trackMatch(tr, tc, r.coords, rc);
  const mi = [];
  m.forEach((x, k) => { if (x.rd != null) mi.push(k); });
  if (!mi.length) return null;
  // 앞뒤로 40 m 더(맞는 점이 이어진 데까지): 서버 길이 갈라져 나가는 회전·되돌아오는 회전이 이을 구간 안에 들도록
  const back = k => { let p = k; while (p > 0 && m[p - 1].rd != null && m[k].d - m[p - 1].d <= SPLICE.back) p--; return m[p]; };
  const fwd = k => { let q = k; while (q < m.length - 1 && m[q + 1].rd != null && m[q + 1].d - m[k].d <= SPLICE.back && m[q + 1].rd >= m[q].rd) q++; return m[q]; };
  const uturn = (a, b) => r.steps.some(s => (s.kind === 'uturn' || (s.kind === 'turn' && Math.abs(s.angle || 0) >= 150)) && s.at >= a - 10 && s.at <= b + 10);
  const detour = (L, R, a, b) => (L <= SPLICE.maxLen && R > L * SPLICE.ratio + SPLICE.add) || (L <= SPLICE.maxLenU && R > L + SPLICE.uturn && uturn(a, b));
  // 출발·도착이 막힌 곳 안이면 서버는 바깥의 가까운 길(30 m 넘게 떨어진 곳)에 붙여 거기서 시작하거나 끝낸다 — 기록의 그 끝(곧게
  // 400 m 안)은 기록한 길로. 주차장을 돌며 자리를 찾은 것 같은 구불구불한 끝은 빼고
  const plain = (L, a, b) => L <= SPLICE.endLen && L <= hav(a, b) * 1.5 + 50;
  const cuts = [];
  if (mi[0] > 0 && join <= SPLICE.join) {               // 처음: 기록 위에서 출발했는데 서버는 다른 데로 나간다
    const N = m[mi[0]];
    const far = start && hav(r.coords[0], [+start.lon, +start.lat]) > SPLICE.tol && plain(N.d, tr[0], pointAt(tr, tc, N.d).p);
    if (far || detour(N.d, N.rd, 0, N.rd)) cuts.push({ P: { d: 0, rd: 0 }, N: fwd(mi[0]), lead: true });
  }
  for (let t = 0; t + 1 < mi.length; t++) {
    const a = m[mi[t]], b = m[mi[t + 1]];
    if (b.rd - a.rd > 0 && detour(b.d - a.d, b.rd - a.rd, a.rd, b.rd)) cuts.push({ P: back(mi[t]), N: fwd(mi[t + 1]) });
  }
  const last = mi[mi.length - 1];
  if (last < m.length - 1 && dest && hav(tr[tr.length - 1], [+dest.lon, +dest.lat]) <= SPLICE.end) {   // 끝: 도착지가 막힌 곳 안
    const P = m[last], D = [+dest.lon, +dest.lat], gap = hav(r.coords[r.coords.length - 1], D);
    const far = gap > SPLICE.tol && hav(tr[tr.length - 1], D) + 10 < gap && plain(T0 - P.d, pointAt(tr, tc, P.d).p, tr[tr.length - 1]);
    if (far || detour(T0 - P.d, rT - P.rd, P.rd, rT)) cuts.push({ P: back(last), N: { d: T0, rd: rT }, trail: true });
  }
  if (!cuts.length) return null;
  cuts.sort((x, y) => x.P.d - y.P.d);
  // 사이에 남는 서버 길이 80 m 가 안 되면 하나로
  const cs = [];
  for (const c of cuts) {
    if (!(c.N.rd > c.P.rd) || !(c.N.d > c.P.d)) continue;
    const l = cs[cs.length - 1];
    if (l && (c.P.rd - l.N.rd < SPLICE.merge || c.P.d <= l.N.d)) { if (c.N.d > l.N.d) { l.N = c.N; l.trail = c.trail; } } else cs.push({ ...c });
  }
  if (!cs.length) return null;
  const out = buildSpliced(r, tr, tc, cs, mode, start ? [+start.lon, +start.lat] : null);
  if (out) out.cut = { n: cs.length, len: Math.round(cs.reduce((s, c) => s + c.N.d - c.P.d, 0)) };
  return out;
}

// 선의 x0~x1 조각: 점들(양 끝은 그 자리의 점)과 각 점의 조각 안 거리
function linePiece(line, cum, x0, x1) {
  const a = pointAt(line, cum, x0), b = pointAt(line, cum, x1), pts = [a.p], at = [0];
  for (let j = a.i + 1; j <= b.i; j++) if (cum[j] > x0 + 0.01 && cum[j] < x1 - 0.01) { pts.push(line[j]); at.push(cum[j] - x0); }
  pts.push(b.p); at.push(x1 - x0);
  return { pts, at };
}
const nearAt = (at, x) => { let best = 0; for (let k = 1; k < at.length; k++) if (Math.abs(at[k] - x) < Math.abs(at[best] - x)) best = k; return best; };
// 꺾인 각도(오른쪽 +) → 회전 세기
const turnMod = a => { const side = a > 0 ? 'right' : 'left', b = Math.abs(a); return b < 50 ? 'slight ' + side : b > 130 ? 'sharp ' + side : side; };

// 서버 길 조각과 기록한 길 조각을 차례로 이어 새 경로를 만든다(안내 단계·시간 포함)
const sideSign = s => (/left/.test(s.mod || '') ? -1 : /right/.test(s.mod || '') ? 1 : s.angle ? Math.sign(s.angle) : 0);
// s0: 출발한 곳(경로 처음부터 기록한 길이면 서버가 붙인 곳 대신 이곳에서 기록으로)
function buildSpliced(r, tr, tc, cuts, mode, s0 = null) {
  const rc = r.cum, rT = rc[rc.length - 1], T0 = tc[tc.length - 1];
  const v = mode === 'walk' ? WALK_KMH / 3.6 : SPLICE.kmh / 3.6;
  const stepAt = x => { let s = null; for (const st of r.steps) { if (st.at <= x + 1e-6) s = st; else break; } return s; };
  // 서버 경로 위 거리 x 까지 걸리는 시간(안내 단계의 시간으로)
  const T = x => { const s = stepAt(x); return s ? s.tAt + (s.span > 0 ? (s.dur || 0) * clamp((x - s.at) / s.span, 0, 1) : 0) : 0; };
  const coords = [], steps = [];
  const put = pts => {
    const l = coords[coords.length - 1], dup = !!(l && pts.length && Math.abs(l[0] - pts[0][0]) < 1e-7 && Math.abs(l[1] - pts[0][1]) < 1e-7);
    const base = dup ? coords.length - 1 : coords.length;
    for (const p of dup ? pts.slice(1) : pts) coords.push(p);
    return base;
  };
  const strip = s => { const c = { ...s }; for (const k of ['at', 'loc', 'tAt', 'span', 'voice', 'lanesRec', 'laneSay', 'gl', 'angle']) delete c[k]; return c; };
  // 서버 길 [x0, x1]. after: 기록한 길에서 이어 온 조각 — 첫머리는 그 길 이름(말하지 않는 단계. 이은 곳 끝의 회전이 이름을 가졌으면 없이)
  const routePart = (x0, x1, after, head) => {
    const pc = linePiece(r.coords, rc, x0, x1), base = put(pc.pts);
    const end = x1 >= rT - 0.01;
    const list = after && head ? [{ kind: 'continue', mod: null, name: (stepAt(x0) || {}).name || '', leg: 0, x: x0 }] : [];
    for (const s of r.steps) {
      if (!(after ? s.at > x0 + 0.5 : s.at >= x0)) continue;
      if (!(s.at < x1 - 0.5 || (end && s.kind === 'arrive'))) continue;
      list.push({ ...strip(s), x: s.at, ...(s.angle != null && s.at > x0 + 30 && s.at < x1 - 30 ? { angle: s.angle } : {}) });
    }
    list.forEach((s, k) => {
      const nx = k + 1 < list.length ? list[k + 1].x : x1;
      s.dur = Math.max(0, T(nx) - T(s.x)); s.len = Math.max(0, nx - s.x);
      s.idx = base + nearAt(pc.at, s.x - x0);
      delete s.x;
      steps.push(s);
    });
  };
  // 기록한 길 [d0, d1](c: 이을 곳 — P·N 은 기록과 서버 길 위의 짝): 첫머리 ‘기록한 길’(말하지 않는 단계, 경로 처음이면 출발).
  // 그 안의 꺾인 곳(40° 넘게)은 회전 안내 — 서버 길이 같은 곳에서 같은 쪽으로 돈 회전(이을 곳 양 끝 곁)이 있으면 그 이름·차로를 쓰고,
  // 없으면 마지막 꺾임은 이어지는 서버 길의 이름으로(그 뒤로 꺾이지 않고 그 길에 닿으므로). 끝에서 돌았으면 true
  const trackPart = (c, first, nextName) => {
    const d0 = c.P.d, d1 = c.N.d, o = s0 || r.coords[0];
    if (first) put([o]);
    const pc = linePiece(tr, tc, d0, d1), base = put(pc.pts);
    const eng = [];
    for (const s of r.steps) {
      if (!s.voice || s.kind === 'arrive' || s.kind === 'waypoint' || s.kind === 'uturn') continue;
      const dt = s.at >= c.P.rd - 30 && s.at <= c.P.rd + 60 ? d0 + (s.at - c.P.rd) : s.at >= c.N.rd - 60 && s.at <= c.N.rd + 30 ? d1 - (c.N.rd - s.at) : null;
      if (dt != null) eng.push({ s, dt });
    }
    const bends = [];
    for (const vi of simplifyIdx(tr, 6)) {
      const dv = tc[vi];
      if (!(dv >= d0 - 0.5 && dv <= d1 + 0.5) || (first && dv < d0 + 10)) continue;
      const b0 = pointAt(tr, tc, Math.max(0, dv - 25)).p, b1 = pointAt(tr, tc, Math.min(T0, dv + 25)).p;
      if (hav(b0, tr[vi]) < 3 || hav(tr[vi], b1) < 3) continue;
      const a = angDiff(brg(b0, tr[vi]), brg(tr[vi], b1));
      if (Math.abs(a) < 40) continue;
      const pv = bends[bends.length - 1];
      if (pv && dv - pv.d < 35) { if (Math.abs(a) > Math.abs(pv.a)) bends[bends.length - 1] = { d: dv, a }; continue; }
      bends.push({ d: dv, a });
    }
    const list = [];
    if (first || !(bends.length && bends[0].d - d0 < 3)) list.push({ kind: first ? 'depart' : 'continue', mod: null, name: SPLICE.name, leg: 0, trk: true, x: d0 });
    bends.forEach((bd, k) => {
      const e = eng.find(x => Math.abs(x.dt - bd.d) < 20 && sideSign(x.s) === Math.sign(bd.a));
      const st = e ? { ...strip(e.s), trk: true } : { kind: Math.abs(bd.a) >= 160 ? 'uturn' : 'turn', mod: Math.abs(bd.a) >= 160 ? (bd.a > 0 ? 'right' : 'left') : turnMod(bd.a),
        name: k === bends.length - 1 ? nextName : '', leg: 0, trk: true };
      list.push({ ...st, x: bd.d });
    });
    list.forEach((s, k) => {
      const nx = k + 1 < list.length ? list[k + 1].x : d1;
      s.len = Math.max(0, nx - s.x); s.dur = s.len / v;
      s.idx = (first && k === 0) ? 0 : base + nearAt(pc.at, s.x - d0);
      if (first && k === 0) s.dur += hav(o, pc.pts[0]) / v;
      delete s.x;
      steps.push(s);
    });
    return !!(bends.length && d1 - bends[bends.length - 1].d < 3);
  };
  let x = 0, endTurn = false;
  for (const c of cuts) {
    const first = x === 0 && (c.lead || c.P.rd < 0.5);     // 경로 처음부터 기록한 길
    if (!first && c.P.rd > x + 0.5) routePart(x, c.P.rd, x > 0, !endTurn);
    endTurn = trackPart(c, first, c.trail ? '' : ((stepAt(c.N.rd) || {}).name || ''));
    x = c.N.rd;
  }
  const lastCut = cuts[cuts.length - 1];
  if (!lastCut.trail && x < rT - 0.5) routePart(x, rT, true, !endTurn);
  const out = finalizeRoute(coords, steps, { engine: r.engine || 'valhalla', k: 0, hasToll: r.hasToll, hasHwy: r.hasHwy, hasFerry: r.hasFerry });
  if (!out) return null;
  out.spliced = true;
  return out;
}

// ── OSRM ──
async function viaOsrm(points, pref, heading, signal, mode = 'car') {
  const coordStr = points.map(p => `${(+p.lon).toFixed(6)},${(+p.lat).toFixed(6)}`).join(';');
  const q = ['overview=false', 'steps=true', 'geometries=geojson', 'alternatives=' + (points.length === 2 ? '2' : 'false')];
  if (heading != null) q.push('bearings=' + [`${Math.round(heading) % 360},50`].concat(points.slice(1).map(() => '')).join(';'));
  const walk = mode === 'walk';
  const exclude = walk ? '' : pref === 'free' ? 'toll' : pref === 'nohwy' ? 'motorway' : '';
  const base = walk ? ROUTE_ENGINES.osrm.foot : ROUTE_ENGINES.osrm.base;
  const url = ex => base + coordStr + '?' + q.concat(ex ? ['exclude=' + ex] : []).join('&');
  let data, warn = walk && pref === 'nostairs' ? 'OSRM 서버는 ‘계단 피하기’를 지원하지 않아 기본 도보 경로를 보여 줍니다.' : '';
  try {
    data = await routePace(() => fetchJSON(url(exclude), { timeout: 15000, signal }));
  } catch (e) {
    if (!exclude || (signal && signal.aborted) || e.status !== 400) throw e;
    data = await routePace(() => fetchJSON(url(''), { timeout: 15000, signal }));
    warn = `OSRM 서버가 '${prefLabel(mode, pref)}' 옵션을 지원하지 않아 기본 경로를 보여 줍니다.`;
  }
  if (data.code !== 'Ok') { const e = new Error(data.code || 'osrm'); e.data = data; e.status = 400; throw e; }
  const routes = (data.routes || []).map((r, k) => normOsrm(r, k)).filter(Boolean);
  if (pref === 'short') routes.sort((a, b) => a.distance - b.distance);
  return { engine: 'osrm', routes, warn };
}

function normOsrm(r, k) {
  const coords = [], steps = [];
  const legs = r.legs || [];
  let prevMode = 'driving';
  legs.forEach((leg, li) => {
    for (const s of leg.steps || []) {
      const sc = (s.geometry && s.geometry.coordinates) || [];
      if (!sc.length) continue;
      let idx;
      if (!coords.length) { idx = 0; coords.push(...sc); }
      else { idx = coords.length - 1; coords.push(...sc.slice(1)); }
      const m = s.maneuver || {};
      let mod = m.modifier || 'straight', kind = 'continue', eor = false, exit = null, side = null;
      switch (m.type) {
        case 'depart': kind = li === 0 ? 'depart' : 'skip'; break;
        case 'arrive':
          kind = li === legs.length - 1 ? 'arrive' : 'waypoint';
          side = /right/.test(mod) ? 'right' : /left/.test(mod) ? 'left' : null; break;
        case 'turn': case 'end of road': case 'roundabout turn': case 'continue':
          kind = mod === 'uturn' ? 'uturn' : mod === 'straight' ? 'continue' : 'turn';
          eor = m.type === 'end of road'; break;
        case 'new name': kind = 'name'; break;
        case 'merge': kind = 'merge'; break;
        case 'on ramp': kind = 'ramp'; break;
        case 'off ramp': kind = 'exit'; break;
        case 'fork': kind = 'fork'; break;
        case 'roundabout': case 'rotary': kind = 'roundabout'; exit = m.exit || null; break;
        case 'exit roundabout': case 'exit rotary': kind = 'rbexit'; break;
        default: kind = 'continue';
      }
      if (s.mode === 'ferry' && prevMode !== 'ferry') kind = 'ferry';
      prevMode = s.mode || 'driving';
      const cls = (s.intersections || []).flatMap(x => x.classes || []);
      let toward = s.destinations || '';
      if (toward.includes(':')) toward = toward.split(':').slice(1).join(':');
      const signs = toward.split(',').map(t => t.trim()).filter(Boolean);
      toward = signs.slice(0, 2).join('·');
      steps.push({
        idx, leg: li, kind, mod, side, eor, exit,
        angle: (m.type === 'depart' || m.type === 'arrive') ? null : angDiff(m.bearing_before || 0, m.bearing_after || 0),
        name: s.name || (s.ref ? s.ref + '번 도로' : ''), ref: s.ref || '',
        toward, signs, exitRef: s.exits || '', exitName: '',
        hw: cls.includes('motorway'), toll: cls.includes('toll'),
        len: s.distance || 0, dur: s.duration || 0,
        lanes: m.type === 'depart' || m.type === 'arrive' ? null : lanesOsrm(((s.intersections || [])[0] || {}).lanes),
      });
    }
  });
  if (coords.length < 2) return null;
  return finalizeRoute(coords, steps, {
    engine: 'osrm', k, distance: r.distance || 0, duration: r.duration || 0,
    hasToll: steps.some(s => s.toll), hasHwy: steps.some(s => s.hw), hasFerry: steps.some(s => s.kind === 'ferry'),
  });
}

// ── 차로(v5.3 차선 안내) ──
// 차로마다 갈 수 있는 쪽을 비트로: Valhalla 의 turn_lanes 값 그대로(OSRM 의 indications 글자는 같은 비트로 바꾼다)
//   1 표시 없음 · 2 직진 · 4 급좌 · 8 좌 · 16 완만한 좌 · 32 완만한 우 · 64 우 · 128 급우 · 256 유턴 · 512 왼쪽으로 합류 · 1024 오른쪽으로 합류
// 차로는 왼쪽(1차로)부터. d = 갈 수 있는 쪽, ok = 이 경로에 쓸 수 있는 쪽(앞에서 차로를 더 바꿔야 할 수 있음), best = 가장 알맞은 쪽
const LANE_BIT = { none: 1, straight: 2, 'sharp left': 4, left: 8, 'slight left': 16, 'slight right': 32, right: 64, 'sharp right': 128, uturn: 256, 'merge to left': 512, 'merge to right': 1024 };
function lanesValhalla(arr) {
  if (!Array.isArray(arr) || arr.length < 2 || arr.length > 12) return null;
  return arr.map(l => ({ d: +l.directions || 0, ok: +l.valid || 0, best: +l.active || 0 }));
}
function lanesOsrm(arr) {
  if (!Array.isArray(arr) || arr.length < 2 || arr.length > 12) return null;
  const bits = xs => (xs || []).reduce((a, x) => a | (LANE_BIT[String(x).replace(/_/g, ' ')] || 0), 0);
  return arr.map(l => {
    const d = bits(l.indications);
    const use = l.valid_indication ? (LANE_BIT[String(l.valid_indication).replace(/_/g, ' ')] || d) : d;
    return { d, ok: l.valid ? use : 0, best: l.active ? use : 0 };
  });
}
// 쓸 차로: 가장 알맞은 차로가 있으면 그것, 없으면 쓸 수 있는 차로. 모든 차로를 써도 되면(또는 아무 표시가 없으면) null
function laneRec(lanes) {
  if (!lanes || lanes.length < 2) return null;
  const best = [], ok = [];
  lanes.forEach((l, i) => { if (l.best) best.push(i); if (l.best || l.ok) ok.push(i); });
  const use = best.length ? best : ok;
  if (!use.length || use.length === lanes.length) return null;
  return { n: lanes.length, use, best, ok };
}
// 음성: 1차로 · 1, 2차로 · 왼쪽 3개 차로 · 2차로에서 4차로까지 · (넓은 길의 오른쪽 끝) 맨 오른쪽 차로 · 오른쪽 2개 차로
function lanePhrase(r) {
  if (!r) return '';
  const u = r.use.map(i => i + 1), n = r.n, c = u.length, a = u[0], b = u[c - 1];
  const joined = u.every((x, k) => k === 0 || x === u[k - 1] + 1);
  if (!joined) return c <= 3 ? `${u.join(', ')}차로를 이용하세요` : '';
  if (b === n && a > 1 && n >= 4) return c === 1 ? '맨 오른쪽 차로를 이용하세요' : `오른쪽 ${c}개 차로를 이용하세요`;
  if (c === 1) return `${a}차로를 이용하세요`;
  if (c === 2) return `${a}, ${b}차로를 이용하세요`;
  if (a === 1) return `왼쪽 ${c}개 차로를 이용하세요`;
  return `${a}차로에서 ${b}차로까지 이용하세요`;
}

// ── 경로 위 터널(v5.5) ──
// 터널 안에서는 GPS 가 끊겨 위치를 속도로 어림하므로 거리 안내(‘300미터 앞’)가 실제와 어긋날 수 있다. 그래서 터널 바로 뒤의 안내는
// 눈에 보이는 터널 출구를 기준으로 말한다(‘터널 지난 후 300미터 지나 우회전하세요’). 터널 위치는 Valhalla trace_attributes 로:
// 경로 모양을 그대로 보내(edge_walk — Valhalla 가 준 경로라 길 토막과 꼭 맞는다) 길 토막마다 터널인지 받는다.
// 서버 한도(거리 200km·점 16,000개) 안에서 100km·8,000점씩 나눠 묻는다. OSRM 경로·도보는 없음
const TUN_MIN = 100;                         // 이보다 짧은 터널(짧은 지하차도 등)은 GPS 가 거의 끊기지 않는다
const TUN_AFTER = 1000, TUN_AFTER_HW = 2000; // 터널 출구 뒤 이 거리 안의 첫 안내에 터널을 붙인다(고속도로는 출구 안내가 일찍 나와서)
const TUN_SAY_KINDS = new Set(['turn', 'uturn', 'ramp', 'exit', 'fork', 'merge', 'roundabout', 'waypoint', 'arrive']);
async function fetchTunnels(route, { signal, still = () => true } = {}) {
  if (!route || route.engine !== 'valhalla' || route.mode === 'walk' || !route.coords || route.coords.length < 2) return [];
  const { coords, cum } = route, out = [];
  for (let i0 = 0; i0 < coords.length - 1;) {
    const i1 = Math.min(coords.length - 1, i0 + 8000, Math.max(i0 + 1, locate(cum, cum[i0] + 100000) + 1));
    const part = coords.slice(i0, i1 + 1);
    const body = JSON.stringify({ encoded_polyline: encodePolyline(part, 6), shape_match: 'edge_walk', costing: 'auto',
      filters: { attributes: ['edge.tunnel', 'edge.names', 'edge.begin_shape_index', 'edge.end_shape_index', 'shape'], action: 'include' } });
    // 차례를 기다리는 사이 안내가 끝났거나 경로가 바뀌었으면 묻지 않고 그만(다른 요청 차례를 빼앗지 않게)
    const data = await routePace(() => (still() ? fetchJSON(ROUTE_ENGINES.valhalla.trace, { body, timeout: 20000, signal }) : null));
    if (!data) return null;
    out.push(...tunnelsFrom(data, part, cum[i0]));
    i0 = i1;
  }
  return mergeTunnels(out);
}
// 응답의 터널 토막 → 경로 위 거리. 돌려준 모양이 보낸 것과 점 수가 같으면 번호 그대로, 아니면 그 점을 보낸 모양 위에 투영
function tunnelsFrom(data, part, base = 0) {
  const edges = (data && data.edges) || [];
  const shp = data && data.shape ? decodePolyline(data.shape, 6) : part;
  const pc = cumDist(part), same = shp.length === part.length;
  let from = 0;
  const along = k => {
    k = Math.max(0, Math.min(k, shp.length - 1));
    if (same) return pc[k];
    const r = nearestOnLine(part, shp[k], from, part.length - 1, pc);
    from = r.i;
    return r.along;
  };
  const res = [];
  for (const e of edges) {
    if (e.begin_shape_index == null || e.end_shape_index == null) continue;
    const a = along(e.begin_shape_index), b = along(e.end_shape_index);   // 터널이 아니어도 투영 시작점을 앞으로 옮긴다
    if (e.tunnel && b > a) res.push({ s: base + a, e: base + b, names: e.names || [] });
  }
  return res;
}
// 맞닿은 터널 토막(30m 안)은 하나로, 100m 넘는 것만. 이름에 ‘지하차도’가 있으면 그렇게 부른다
function mergeTunnels(list) {
  const out = [];
  for (const t of list.slice().sort((x, y) => x.s - y.s)) {
    const last = out[out.length - 1];
    if (last && t.s - last.e < 30) { last.e = Math.max(last.e, t.e); last.names.push(...t.names); }
    else out.push({ s: t.s, e: t.e, names: [...t.names] });
  }
  return out.filter(t => t.e - t.s >= TUN_MIN).map(t => ({ s: Math.round(t.s), e: Math.round(t.e), word: t.names.some(n => /지하차도/.test(n)) ? '지하차도' : '터널' }));
}
// 터널 출구 뒤 첫 음성 안내에 터널을 붙인다: s.tun = { s, e, gap(출구에서 그 안내까지), word, list(앞 안내 뒤 그 안내까지의 터널들) }.
// 출구에서 일반도로 1km·고속도로 2km 안일 때만(그보다 멀면 출구에서 GPS 가 돌아와 보통 안내로 충분하다)
function tagTunnels(route) {
  const steps = route.steps || [], tl = route.tunnels || [];
  for (const s of steps) delete s.tun;
  let prevAt = -Infinity;
  for (const s of steps) {
    if (!s.voice) continue;
    const list = tl.filter(t => t.s >= prevAt - 5 && t.e <= s.at + 5);
    prevAt = s.at;
    if (!list.length || !TUN_SAY_KINDS.has(s.kind)) continue;
    const last = list[list.length - 1], gap = Math.max(0, s.at - last.e);
    const pi = steps.indexOf(s), prev = pi > 0 ? steps[pi - 1] : null;
    if (gap > (s.hw || (prev && prev.hw) ? TUN_AFTER_HW : TUN_AFTER)) continue;
    s.tun = { s: last.s, e: last.e, gap, word: last.word, list: list.map(t => ({ s: t.s, e: t.e })) };
  }
  return route;
}

// ── 공통 경로 모델 ──
let _routeSeq = 0;
function finalizeRoute(coords, steps, meta) {
  // 같은 점이 연속되면 정리하되, 단계의 좌표 번호는 다시 맞춘다
  const keep = [0], map = new Int32Array(coords.length);
  for (let i = 1; i < coords.length; i++) {
    const last = coords[keep[keep.length - 1]];
    if (Math.abs(coords[i][0] - last[0]) > 1e-7 || Math.abs(coords[i][1] - last[1]) > 1e-7) keep.push(i);
    map[i] = keep.length - 1;
  }
  const cc = keep.map(i => coords[i]);
  if (cc.length < 2) return null;
  const cum = cumDist(cc);
  const total = cum[cum.length - 1];
  // 경유지 뒤의 '출발' 단계는 버리되 소요 시간·거리는 앞 단계(경유지)에 합친다
  for (let i = 1; i < steps.length; i++) {
    if (steps[i].kind !== 'skip') continue;
    let j = i - 1; while (j > 0 && steps[j].kind === 'skip') j--;
    steps[j].dur = (steps[j].dur || 0) + (steps[i].dur || 0);
    steps[j].len = (steps[j].len || 0) + (steps[i].len || 0);
    if (!steps[j].hw) steps[j].hw = steps[i].hw;
  }
  steps = steps.filter(s => s.kind !== 'skip');
  let t = 0;
  for (const s of steps) {
    s.idx = map[Math.min(s.idx, map.length - 1)];
    s.at = cum[s.idx];
    s.loc = cc[s.idx];
    s.tAt = t; t += s.dur || 0;
    if (s.angle == null && s.kind !== 'depart' && s.kind !== 'arrive' && s.kind !== 'waypoint') {
      const before = pointAt(cc, cum, Math.max(0, s.at - 25)).p;
      const after = pointAt(cc, cum, Math.min(total, s.at + 25)).p;
      if (hav(before, s.loc) > 3 && hav(s.loc, after) > 3) s.angle = angDiff(brg(before, s.loc), brg(s.loc, after));
    }
    s.voice = VOICE_KINDS.has(s.kind);
  }
  // 도착 단계가 맨 끝에 오도록 보정
  const last = steps[steps.length - 1];
  if (!last || last.kind !== 'arrive') steps.push({ kind: 'arrive', idx: cc.length - 1, at: total, loc: cc[cc.length - 1], tAt: t, dur: 0, len: 0, voice: true, leg: 0, name: '' });
  for (let i = 0; i < steps.length; i++) {          // 각 단계의 실제 길이(다음 단계까지)
    const nx = steps[i + 1];
    steps[i].span = nx ? Math.max(0, nx.at - steps[i].at) : 0;
  }
  if (typeof attachGuideLines === 'function') attachGuideLines(steps);   // 고속도로 갈림길의 노면 색깔 유도선
  for (const s of steps) {                          // 차선 안내(v5.3): 이 회전에 쓸 차로
    s.lanesRec = s.lanes && s.kind !== 'depart' && s.kind !== 'arrive' && s.kind !== 'waypoint' ? laneRec(s.lanes) : null;
    s.laneSay = s.lanesRec ? lanePhrase(s.lanesRec) : '';
  }
  // 주요 경유 도로(길이 기준 상위 2개)
  const byName = new Map();
  for (const s of steps) if (s.name && s.span > 0) byName.set(s.name, (byName.get(s.name) || 0) + s.span);
  const roads = [...byName.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
  return {
    id: meta.engine + '-' + meta.k + '-' + Date.now().toString(36) + '-' + (++_routeSeq),
    engine: meta.engine,
    coords: cc, cum, steps, roads,
    distance: meta.distance || total,
    duration: meta.duration || t,
    stepDur: t,
    hasToll: meta.hasToll, hasHwy: meta.hasHwy, hasFerry: meta.hasFerry,
  };
}

// ── 운전 난이도: 회전 수(좌회전·유턴 가중), 작은 길 비율 ──
function routeEase(r) {
  let turns = 0, left = 0, uturn = 0, w = 0, small = 0;
  for (const s of r.steps) {
    if (!s.voice || s.kind === 'arrive' || s.kind === 'waypoint') continue;
    let wt = 1;
    if (s.kind === 'uturn' || (s.kind === 'turn' && turnCore(s).uturn)) { wt = 2.5; uturn++; }
    else if (s.kind === 'turn') {
      const t = turnCore(s);
      if (t.clock) wt = 0.6;
      else if (sideOf(s) === 'left') { wt = 1.6; left++; }
      if (t.sharp) wt += 0.4;
    }
    else if (s.kind === 'roundabout') wt = 1.3;
    else if (s.kind === 'fork' || s.kind === 'ramp' || s.kind === 'exit') wt = 0.8;
    else if (s.kind === 'merge') wt = 0.7;
    turns++; w += wt;
  }
  // 경로 엔진이 시속 30km 미만으로 잡은 구간 = 골목·이면도로로 본다
  for (const s of r.steps) {
    const len = s.len || s.span || 0;
    if (len > 0 && s.dur > 0 && len / s.dur * 3.6 < 30) small += len;
  }
  const smallShare = r.distance > 0 ? clamp(small / r.distance, 0, 1) : 0;
  return { turns, left, uturn, smallShare, score: w + smallShare * 20 };
}

function sameRoute(a, b) {
  return Math.abs(a.distance - b.distance) < Math.max(40, a.distance * 0.01) && Math.abs(a.duration - b.duration) < Math.max(20, a.duration * 0.02);
}
// 사실상 같은 길: 서로 겹치지 않는 부분이 둘 다 짧다(300 m, 긴 길은 길이의 7% 미만). 좌표가 없으면 거리·시간으로
function sameWay(a, b) {
  if (!a.coords || !b.coords) return sameRoute(a, b);
  const big = Math.max(a.distance, b.distance), lim = Math.max(300, big * 0.07);
  if (Math.abs(a.distance - b.distance) > Math.max(lim * 2, big * 0.2)) return false;
  if ((1 - overlapShare(a.coords, b.coords)) * a.distance >= lim) return false;
  return (1 - overlapShare(b.coords, a.coords)) * b.distance < lim;
}
// 같은 길이 두 번 나오면 앞의 것을 두고, ‘운전하기 쉬운 길’ 요청·지나는 곳·즐겨찾는 경로 표시만 합친다
function mergeRoute(u, r) {
  if (r.easyReq) u.easyReq = true;
  if (r.via && !u.via) u.via = r.via;      // 손으로 고른 곳을 지나는 길이 이미 있던 길과 같으면 그 길에 표시
  if (r.fav && !u.fav) u.fav = r.fav;      // 즐겨찾는 경로가 이미 있던 길과 같으면 그 길에 ‘★ 이름’
}

// 운전하기 쉬운 길로 내세워도 되는가: 가장 빠른 길보다 많이 멀거나(25%, 짧은 길은 1.5km 넘게)
// 빠른 길에 없던 유료도로·페리가 생기면 안 된다(회전이 적어도 기름값·통행료가 더 들고 돌아가는 길이다)
const EASY_DIST = { ratio: 0.25, min: 1500 };
function easyFit(r, fastest) {
  const bad = [];
  if (r.distance - fastest.distance > Math.max(EASY_DIST.min, fastest.distance * EASY_DIST.ratio)) bad.push('dist');
  if (r.hasToll && !fastest.hasToll) bad.push('toll');
  if (r.hasFerry && !fastest.hasFerry) bad.push('ferry');
  return bad;
}
// 쉬운 길이 늦어도 되는 시간(분): 기준 시간(기본 10분). 다만 짧은 길에서는 빠른 길 시간의 40%(최소 3분)까지
// (기준 10분이면 25분 이상 걸리는 길부터 10분을 그대로 쓴다)
function easyLimit(fastest, easyMin) {
  return Math.min(easyMin, Math.max(3, Math.round(fastest.p.dur / 60 * 0.4)));
}

// 후보 경로 정리: 내 기록으로 시간 다시 계산 → 가장 빠른 길·운전하기 쉬운 길 → 추천 결정
//  · '추천' 옵션에서, 가장 빠른 길이 쉬운 길보다 기준 시간(기본 10분) 이상 빠르지 않으면 쉬운 길을 추천
//  · 쉬운 길은 뚜렷이 쉬워야 하고(난이도 점수 20%·2점 이상 낮음), 거리·통행료 조건(easyFit)을 지켜야 한다
//  · 보여 주는 것은 3가지. 따로 찾아 넣은 길 — 즐겨찾는 경로(favReq)와 지도를 길게 눌러 찾은 ‘지나는 길’(viaReq) — 은
//    추천·3가지 고르기에 끼지 않고 그 뒤에 붙는다(즐겨찾는 경로 먼저, 지나는 길은 넣은 차례대로, 느려도 남는다).
//    이미 있던 길과 같으면 그 길에 ‘★ 이름’·‘○○ 지나감’만 붙는다
// pri: 우선 경로(v5.9)를 맨 위로 — 경로 옵션이 기본값일 때만 켠다(다른 옵션을 고르면 그 조건의 길이 먼저)
function rankRoutes(list, { pref = 'fast', easyPrefer = true, easyMin = 10, ts = Date.now(), pri = false } = {}) {
  const extra = r => r.viaReq || r.favReq;
  // 같은 길은 하나로: 보통은 거리·시간으로, 따로 찾아 넣은 길은 실제로 겹치는지(좌표)로 견준다
  const same = (u, r) => (extra(u) || extra(r) ? sameWay(u, r) : sameRoute(u, r));
  const uniq = [];
  for (const r of list) {
    const dup = uniq.find(u => same(u, r));
    if (dup) { mergeRoute(dup, r); continue; }
    uniq.push(r);
  }
  for (const r of uniq) { r.p = personalize(r, ts); r.ease = routeEase(r); }
  const cand = uniq.filter(r => !extra(r));
  if (!cand.length) return { routes: [], rec: null, all: uniq };
  const fastest = cand.reduce((a, b) => (b.p.dur < a.p.dur ? b : a));
  const limit = easyLimit(fastest, easyMin);
  const slowerOf = r => (r.p.dur - fastest.p.dur) / 60;
  const easier = cand.filter(r => r !== fastest && fastest.ease.score - r.ease.score >= Math.max(2, fastest.ease.score * 0.2));
  const easiestOf = arr => (arr.length ? arr.reduce((a, b) => (b.ease.score < a.ease.score ? b : a)) : null);
  const fit = easier.filter(r => !easyFit(r, fastest).length);
  const inTime = fit.filter(r => slowerOf(r) < limit);
  const easy = easiestOf(inTime) || easiestOf(fit);   // 시간 안에 드는 쉬운 길 우선, 없으면 (추천하진 않지만) 표시만
  const on = pref === 'fast' && easyPrefer;
  let rec = fastest, why = 'fast';
  if (on && easy && slowerOf(easy) < limit) { rec = easy; why = 'easy'; }
  if (pref !== 'fast') { rec = cand[0]; why = pref; }
  const rest = cand.filter(r => r !== rec).sort((a, b) => a.p.dur - b.p.dur);
  const routes = [rec, ...rest].slice(0, 3);
  if (easy && !routes.includes(easy) && routes.length === 3) routes[2] = easy;
  for (const r of routes) r.tags = [r === rec ? 'rec' : '', r === fastest ? 'fast' : '', r === easy ? 'easy' : ''].filter(Boolean);
  // 회전은 적지만 많이 멀거나 통행료가 생겨 뺀 길(시간만 보면 추천됐을 길) — 이유를 한 줄로 알려 준다
  let reject = null;
  if (on && why === 'fast') {
    const out = easiestOf(easier.filter(r => easyFit(r, fastest).length && slowerOf(r) < limit && routes.includes(r)));
    if (out) reject = { route: out, reasons: easyFit(out, fastest), distDiff: out.distance - fastest.distance };
  }
  // 즐겨찾는 경로·손으로 고른 곳을 지나는 길: 위 3가지에 없으면 끝에(즐겨찾는 경로 먼저, 지나는 길은 넣은 차례대로)
  const seq = r => (r.fav ? -1 : r.via.seq || 0);
  const adds = uniq.filter(r => (r.fav || r.via) && !routes.includes(r)).sort((a, b) => seq(a) - seq(b));
  for (const r of adds) { r.tags = []; routes.push(r); }
  for (const r of routes) { if (r.fav) r.tags.push('fav'); if (r.via) r.tags.push('via'); }
  if (pri) {
    const k = routes.findIndex(r => r.fav && r.fav.pri);
    if (k >= 0) { const [p] = routes.splice(k, 1); routes.unshift(p); p.tags.push('pri'); }
  }
  return {
    routes, rec, all: uniq,
    info: {
      why, on, fastest, easiest: easy, easyMin, limit, reject,
      slowerMin: easy ? slowerOf(easy) : 0,
      gain: easy ? fastest.ease.score - easy.ease.score : 0,
      turnDiff: easy ? fastest.ease.turns - easy.ease.turns : 0,
      leftDiff: easy ? (fastest.ease.left + fastest.ease.uturn) - (easy.ease.left + easy.ease.uturn) : 0,
      distDiff: easy ? easy.distance - fastest.distance : 0,
    },
  };
}

// 경로 후보 위에 붙는 '왜 이 길을 추천했는지' 한 줄
const limWord = info => (info.limit < info.easyMin ? `짧은 길 기준 ${info.limit}분` : `기준 ${info.limit}분`);
// priTop: 맨 위가 우선 경로(v5.9)이고 추천 길은 그 아래일 때 — ‘이 길’ 대신 ‘우선 경로 아래 길’
function recLine(info, priTop = false) {
  if (!info || !info.on) return '';
  if (info.why === 'easy') {
    const m = Math.max(1, Math.round(info.slowerMin));
    const cost = info.distDiff >= 300 ? `약 ${m}분 늦고 ${fmtDistStr(info.distDiff)} 더 멀지만` : `약 ${m}분 늦지만`;
    const gain = info.turnDiff > 0 ? `회전이 ${info.turnDiff}번 적고 큰길 위주라` : info.leftDiff > 0 ? `좌회전·유턴이 ${info.leftDiff}번 적어` : '큰길 위주라';
    return `${priTop ? '우선 경로 아래 길은 ' : ''}가장 빠른 길보다 ${cost} ${gain} ${priTop ? '' : '이 길을 '}추천합니다 (${limWord(info)}).`;
  }
  if (info.why !== 'fast') return '';
  if (info.reject) {
    const d = fmtDistStr(info.reject.distDiff);
    const R = { dist: [`거리가 ${d} 더 멀고`, `거리가 ${d} 더 멀어`], toll: ['유료도로를 지나고', '유료도로를 지나'], ferry: ['페리를 타야 하고', '페리를 타야 해'] };
    const rs = info.reject.reasons;
    return `회전이 적은 다른 길은 ${rs.map((k, i) => R[k][i === rs.length - 1 ? 1 : 0]).join(' ')} 운전하기 쉬운 길로 추천하지 않습니다.`;
  }
  if (info.easiest && info.slowerMin >= info.limit) {
    return `운전하기 쉬운 길은 ${Math.round(info.slowerMin)}분 더 걸려(${limWord(info)} 이상) 빠른 길을 추천합니다.`;
  }
  return '';
}
