// ───────────────────────── 경로 탐색(무료 OSM 경로 엔진) ─────────────────────────
// FOSSGIS 가 운영하는 공개 서버(초당 1회 이하, 가벼운 개인 사용)
const ROUTE_ENGINES = {
  valhalla: { label: 'Valhalla', base: 'https://valhalla1.openstreetmap.de/route', trace: 'https://valhalla1.openstreetmap.de/trace_attributes' },
  osrm: { label: 'OSRM', base: 'https://routing.openstreetmap.de/routed-car/route/v1/driving/', foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/', bike: 'https://routing.openstreetmap.de/routed-bike/route/v1/driving/' },
};
const PREF_KO = { fast: '추천', short: '최단거리', free: '무료도로', nohwy: '고속도로 회피' };
const WALK_PREF_KO = { fast: '추천', short: '최단거리', nostairs: '계단 피하기' };
const BIKE_PREF_KO = { fast: '추천', path: '자전거길 위주', flat: '언덕 피하기', short: '최단거리' };      // 자전거(v6.3)
const MODE_KO = { car: '차량', walk: '도보', bike: '자전거', transit: '대중교통', taxi: '택시' };
const prefsOf = mode => (mode === 'walk' ? WALK_PREF_KO : mode === 'bike' ? BIKE_PREF_KO : mode === 'transit' ? TRANSIT_PREF_KO : PREF_KO);
const prefLabel = (mode, pref) => prefsOf(mode)[pref] || '추천';
const WALK_KMH = 4.5;            // 걷는 속도(신호 대기 포함 도심 평균에 가깝게)
const routePace = pacer(1100);

const VOICE_KINDS = new Set(['turn', 'uturn', 'ramp', 'exit', 'fork', 'merge', 'roundabout', 'ferry', 'waypoint', 'arrive', 'steps', 'elevator', 'escalator', 'building']);

// mode: car 차량 · walk 도보 · bike 자전거(v6.3)
// exclude: 빼고 찾을 길 위의 점 [{lon, lat}] — 안내 중 가지 않은 길(v5.4). Valhalla 만(OSRM 은 무시)
async function findRoutes(points, { pref = 'fast', heading = null, engine = 'auto', signal, noFallback = false, costing = null, mode = 'car', exclude = null } = {}) {
  let order = engine === 'osrm' ? ['osrm', 'valhalla'] : ['valhalla', 'osrm'];
  if (noFallback) order = order.slice(0, 1);
  if (mode === 'walk' || mode === 'bike') heading = null;      // 걷는 사람·자전거는 바로 돌아설 수 있다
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
  if (mode === 'bike') return viaValhallaBike(points, pref, signal, costing);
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
  const ask = async a => {
    const req = { locations, costing: 'auto', costing_options: { auto: a }, units: 'kilometers', language: 'en-US', directions_type: 'maneuvers', turn_lanes: true, alternates: points.length === 2 && pref !== 'easy' ? 2 : 0 };
    const data = await valhallaExcluding(req, exclude, signal);
    return [data.trip, ...(data.alternates || []).map(x => x && x.trip)].filter(Boolean).map((t, k) => normValhalla(t, k)).filter(Boolean);
  };
  // 배(v7.3): 서버는 보통 강을 건너는 나룻배(차를 싣지 않는 것도)를 길로 쳐서, 조금만 빨라도 배 타는 길을 준다 → 배를 피해 먼저 묻고,
  // 배 없는 길이 있으면 그것만. 모두 배를 타야 하면(섬) 보통대로 다시 묻는다(피해서 물은 답은 엉뚱한 항구로 가기도 한다)
  let routes = await ask({ use_ferry: 0, ...auto });
  const dry = routes.filter(r => !r.hasFerry);
  if (dry.length) routes = dry;
  else if (routes.length && !('use_ferry' in auto)) {
    try { const w = await ask(auto); if (w.length) routes = w; } catch (e) { if (signal && signal.aborted) throw e; /* 앞의 답으로 */ }
  }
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

// 자전거(v6.3): bicycle 비용 모델. costing 은 자전거 종류마다의 빠르기·언덕(bikeCosting), 고른 경로 옵션이 그보다 먼저
//  · 추천: 차도를 조금 꺼림 · 자전거길 위주: 차도를 크게 꺼림(없으면 차도로) · 언덕 피하기 · 최단거리
async function viaValhallaBike(points, pref, signal, costing = null) {
  const bike = { bicycle_type: 'City', use_roads: 0.4, ...(costing || {}) };
  if (pref === 'path') bike.use_roads = 0;
  if (pref === 'flat') bike.use_hills = 0;
  if (pref === 'short') bike.shortest = true;
  const locations = points.map(p => ({ lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6), type: 'break' }));
  const req = { locations, costing: 'bicycle', costing_options: { bicycle: bike }, units: 'kilometers', language: 'en-US', directions_type: 'maneuvers', alternates: points.length === 2 ? 2 : 0 };
  const data = await routePace(() => fetchJSON(ROUTE_ENGINES.valhalla.base + '?json=' + encodeURIComponent(JSON.stringify(req)), { timeout: 15000, signal }));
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
// 한글 이름이 있으면 그것. 가는 동안 이름이 바뀌는 길은 번호만 오므로 ‘57번 도로’, 고속도로는 번호로 이름을 찾는다(v7.0 —
// 그전에는 ‘57로 좌회전입니다’라고 말했고, 이름 없는 고속도로에서는 휴게소·요금소·유도선도 안내하지 못했다).
// 한 번호에 이름이 둘이면 자리([경도, 위도])로 가리고, 가리지 못하면 ‘17번 고속도로’
const XW_NAME = {
  1: '경부', 10: '남해', 12: p => (p[0] < 126.87 ? '무안광주' : '광주대구'), 14: '함양울산', 15: '서해안', 16: '울산', 17: p => (p[1] < 37 ? '익산평택' : ''),
  20: p => (p[0] < 127.1 ? '새만금전주' : '새만금포항'), 25: p => (p[1] < 36.085 ? '호남' : '논산천안'), 27: '순천완주', 29: '세종포천', 30: '서산영덕', 32: '당진청주',
  35: p => (p[1] < 36.45 ? '통영대전' : '중부'), 37: '제2중부', 40: '평택제천', 45: '중부내륙', 50: '영동', 52: '광주원주', 55: '중앙', 60: '서울양양', 65: '동해',
  100: '수도권제1순환', 102: '남해고속도로제1지선', 104: '남해고속도로제2지선', 105: '남해고속도로제3지선', 110: '제2경인', 120: '경인', 130: '인천국제공항',
  151: '서천공주', 153: '평택시흥', 171: '', 173: '익산평택고속도로지선', 202: '', 204: '새만금포항고속도로지선', 251: '호남고속도로지선', 253: '고창담양', 300: '대전남부순환', 301: '상주영천',
  400: '수도권제2순환', 451: '중부내륙고속도로지선', 500: '광주외곽순환', 551: '중앙고속도로지선', 600: '부산외곽순환', 700: '대구외곽순환',
};
function xwayName(no, loc) {
  if (!(no in XW_NAME)) return '';
  const v = XW_NAME[no], n = typeof v === 'function' ? (loc ? v(loc) : '') : v;
  return !n ? no + '번 고속도로' : n.includes('고속도로') ? n : n + '고속도로';
}
const RN_KO = /[가-힣]/, RN_NO = /^\d+(-\d+)?$/, RN_AH = /^AH\s?\d+$/i;      // AH1: 아시안 하이웨이 번호(이정표에 없는 이름이라 부르지 않는다, v7.1)
// 이름 뒤에 괄호로 덧붙은 말은 뺀다(v7.3): ‘풍일로 (낙동강 자전거길)’ → ‘풍일로’
const bareName = n => String(n || '').replace(/\s*\([^()]*\)/g, '').trim() || String(n || '');
// 이정표의 영문(v7.3): 지도에 두 말이 함께 적힌 곳은 영문이 앞에 와서 ‘Icheon·Gwangju 방면’이라고 했다. 한글 낱말이 있으면 영문뿐인 낱말은 빼고,
// ‘봉동(Bongdong)’처럼 괄호로 붙은 영문도 뺀다. 번호와 ‘KTX 광명역’은 그대로
function signKo(list) {
  const L = list.map(w => String(w).replace(/\s*\([^()가-힣]*[A-Za-z][^()가-힣]*\)/g, '').trim()).filter(Boolean);
  return L.some(w => RN_KO.test(w)) ? L.filter(w => RN_KO.test(w) || !/[A-Za-z]/.test(w)) : L;
}
// { name 들어설 때 부르는 이름, along 따라갈 때의 이름(다르면), xno 이름이 없던 고속도로의 번호, old v7.2 까지 쓰던 이름(배운 기록을 이어 쓰려고) }
function roadNames(names, begin = [], hw = false, loc = null) {
  const own = (names || []).filter(n => !RN_AH.test(n)), list = own.length ? own : (begin || []).filter(n => !RN_AH.test(n));
  const old = list.find(n => RN_KO.test(n)) || list.find(n => !/^[\d\s-]+$/.test(n)) || list[0] || '';
  const no = RN_KO.test(old) ? '' : list.map(n => String(n).trim()).find(n => RN_NO.test(n)) || '';
  if (!no) return bareName(old) === old ? { name: old } : { name: bareName(old), old };
  const b = (begin || []).filter(n => RN_KO.test(n)).map(bareName);
  if (hw && no in XW_NAME) return { name: b.find(n => /고속도로|고속국도/.test(n)) || xwayName(no, loc), xno: no, old };
  const num = no + '번 도로';
  return b.length ? { name: b[0], along: num, old } : { name: num, old };
}
const roadName = (names, begin, hw, loc) => roadNames(names, begin, hw, loc).name;
const alongName = s => (s && (s.along || s.name)) || '';      // 그 길을 따라가는 동안의 이름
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
      const toward = signText(sign.exit_toward_elements).filter(w => !RN_AH.test(w));
      const branch = signText(sign.exit_branch_elements).filter(w => !RN_AH.test(w));
      const say = signKo(toward).length ? signKo(toward) : signKo(branch);
      const bi = m.begin_shape_index || 0;
      steps.push({
        idx: base + bi, leg: li, kind, mod: mod || null,
        side: (kind === 'arrive' || kind === 'waypoint') ? (mod || null) : null,
        exit: m.roundabout_exit_count || null,
        ...roadNames(m.street_names, m.begin_street_names, !!m.highway, shape[bi] || null),
        toward: say.slice(0, 2).map(w => (RN_NO.test(w) ? w + '번 도로' : w)).join('·'),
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
// 그 자리의 진행 방향: 앞뒤 20 m 를 이은 방향(GPS 가 흔들린 기록은 짧은 토막의 방향이 제멋대로다, v6.2)
function headAt(track, cum, d) {
  const a = pointAt(track, cum, Math.max(0, d - 20)).p, b = pointAt(track, cum, Math.min(cum[cum.length - 1], d + 20)).p;
  return hav(a, b) > 10 ? brg(a, b) : pointAt(track, cum, d).brg;
}
const viaAt = (track, cum, d, kind) => { const a = pointAt(track, cum, d); return { lon: a.p[0], lat: a.p[1], h: headAt(track, cum, d), d, kind }; };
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
// splice: 서버가 기록과 다르게 간 곳은 기록한 길로(v6.1, v6.2 는 기록이 먼저). plan: 떠나기 전 경로 찾기(안내 중 다시 찾기는 false),
// blocked: 앞서 알아낸 ‘서버가 못 가는 곳’ [[시작, 끝], …](track 위 거리, m — 안내 중 다시 찾을 때)
async function findRoutesAlong(track, { start, dest, mode = 'car', heading = null, signal, exclude = null, keep = null, rounds = 2, splice = true, plan = true, blocked = null } = {}) {
  const cum = cumDist(track), S0 = [+start.lon, +start.lat];
  const blk = (splice && blocked) || [];
  const near = splice ? entryOn(track, cum, S0, { heading, plan, blocked: blk }) : nearestOnLine(track, S0, 0, track.length - 1, cum);
  // 지금 위치에서 기록에 들어설 곳부터 남은 길
  const rest = [pointAt(track, cum, near.along).p, ...track.slice(near.i + 1)];
  if (lineLen(rest) < 50) { const e = new Error('track-done'); e.status = 400; throw e; }
  const rc = cumDist(rest), total = rc[rc.length - 1];
  const must = (keep || []).map(p => nearestOnLine(rest, p, 0, rest.length - 1, rc)).filter(q => q.d < 30).map(q => q.along);
  // 서버가 못 가는 줄 아는 곳에는 지나는 점을 찍지 않는다(거기 찍으면 멀리 돌아 그 곁까지 갔다 온다)
  const blkR = blk.map(([a, b]) => [a - near.along, b - near.along]).filter(([, b]) => b > 0);
  const open = d => !blkR.some(([a, b]) => d > a - 10 && d < b + 10);
  let vias = throughPoints(rest, FOLLOW_MAX, must.filter(open)).filter(v => open(v.d));
  let r, head = true, moved = false;       // moved: 기록 위 조금 앞에서부터 찾았다(그 앞은 기록한 길로)
  const ask = (vs, from = start, hd = heading) => alongRequest(from, vs, dest, mode, hd, signal, head, exclude);
  try { r = await ask(vias); }
  catch (e) {
    if (signal && signal.aborted) throw e;
    if (e.status !== 400) throw e;
    head = false;
    try { r = await ask(vias); }                 // 진행 방향을 빼고 한 번 더(점이 길에서 조금 떨어진 경우)
    catch (e2) {
      // 출발한 곳이 서버가 아는 길과 이어지지 않는 곳(막힌 단지 안)일 수 있다 — 기록 위 조금 앞에서부터 찾고, 그 앞은 기록한 길로(v6.2)
      if ((signal && signal.aborted) || e2.status !== 400 || !splice || !plan) throw e2;
      for (const d of [600, 1800]) {
        if (d > total - 200) break;
        const p = pointAt(rest, rc, d);
        try { r = await ask(vias.filter(v => v.d > d + 60), { lon: p.p[0], lat: p.p[1] }, null); moved = true; break; }
        catch (e3) { if ((signal && signal.aborted) || e3.status !== 400) throw e3; }
      }
      if (!r) throw e2;
    }
  }
  if (splice) return { engine: 'valhalla', routes: [await followRecord(r, rest, rc, { start, dest, mode, heading, signal, exclude, head, join: near.d, base: near.along, vias, rounds, plan, blkR, open, ask, moved })] };

  // ── 고른 경로(서버가 준 길)로 되돌아가기: 서버 길 그대로(v5.8) ──
  let cov = coverage(rest, r.coords);
  // 기록과 다르게 간 곳: 그 구간이 시작되는 곳(기록 위) 조금 뒤에 점을 넣는다(긴 구간부터). 지점 한도를 넘으면 가벼운 점
  // (직선 채움 → 회전 뒤)을 빼고 — 꼭 지날 곳은 그대로 — 다시 찾아, 기록을 더 많이 따르면 그 경로로. 많아야 rounds 번.
  // 비율이 높아도 150 m 넘게 다르게 간 곳이 있으면 고친다(긴 길에서 몇 km 돌아가는 옆길을 건너뛰지 않게). 다만 지금 위치에서
  // 기록으로 들어가는 첫머리(기록에서 떨어진 거리의 세 배, 적어도 300 m)는 빼고 — 거기에 점을 찍으면 기록의 첫 점까지 되짚어 간다
  const lead = Math.max(300, near.d * 3);
  const off = c => c.gaps.map(([a, b]) => (a > 0 ? [a, b] : [Math.min(b, lead), b])).filter(([a, b]) => b - a >= 40);
  // 기록보다 얼마나 더 긴 길인가(v6.1): 막힌 길 너머에 점을 찍으면 서버는 그 점까지 멀리 돌아 들어갔다 유턴해 나오는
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
    try { r2 = await ask(next); }
    catch (e) { if (signal && signal.aborted) throw e; break; }
    const cov2 = coverage(rest, r2.coords);
    if (cov2.share > cov.share && over(r2) <= Math.max(over(r), 0) + 150) { r = r2; cov = cov2; vias = next; } else break;
  }
  r.follow = { share: cov.share, vias: vias.length, join: near.d, len: total };
  return { engine: 'valhalla', routes: [r] };
}

// 기록의 어디로 들어설까: 보통은 가장 가까운 곳. 다만 떠난 곳 곁(250 m 안)을 여러 번 지나는 기록 — 단지를 나와 그 둘레 길을 도는
// 출근·퇴근길 등 — 은 가장 가까운 곳이 이미 문을 나선 뒤의 바깥 길일 수 있다. 기록이 시작한 곳 곁에서 떠나거나, 서버가 못 가는 줄 아는
// 곳(막힌 안쪽 길)에 있으면 가까움과 덜 건너뜀(건너뛴 길이의 0.3)을 함께 따져 앞쪽을 고른다(v6.2). 달리는 중이고 30 m 안의 같은 방향 길이면 그곳
const ENTRY_R = 250;
function entryOn(track, cum, p, { heading = null, plan = true, blocked = [] } = {}) {
  const near = nearestOnLine(track, p, 0, track.length - 1, cum);
  if (heading != null && near.d <= 30 && Math.abs(angDiff(headAt(track, cum, near.along), heading)) <= 50) return near;
  const home = plan ? hav(p, track[0]) <= ENTRY_R : blocked.some(([a, b]) => a < 300 && b > 0);
  if (!home) return near;
  return aheadOn(track, cum, p, 0, ENTRY_R) || near;
}
// 선의 i0 번째 점부터 앞으로 R m 안을 지나는 곳 가운데, 가까움 + 0.3 × 건너뛴 길이가 가장 작은 곳(없으면 null)
function aheadOn(track, cum, p, i0, R, i1 = track.length - 1) {
  let best = null;
  for (let i = i0; i < Math.min(i1, track.length - 1); i++) {
    if (best && (cum[i] - cum[i0]) * 0.3 > best.cost) break;
    const r = projSeg(p, track[i], track[i + 1]);
    if (r.d > R) continue;
    const along = cum[i] + (cum[i + 1] - cum[i]) * r.t, cost = r.d + (along - cum[i0]) * 0.3;
    if (!best || cost < best.cost) best = { i, t: r.t, d: r.d, along, cost };
  }
  return best;
}

// ── 기록한 길 그대로(v6.1 막힌 길 잇기 → v6.2 기록이 먼저) ──
// 경로 서버가 기록과 다르게 가는 곳은 그 구간을 기록한 길로 바꿔 잇는다. 지도에 막혀 있는 길(차단기·출입 통제 — 실제로는 지날 수 있는
// 사람만 지나는 길), 지도에 없는 길(단지 안쪽 길·새로 난 길), 지나는 점 사이에서 서버가 고른 다른 길 모두.
// v6.1 은 서버 길이 기록보다 훨씬 길게 돌아갈 때(1.2배 + 100 m)와 기록 위 60 m 안에서 떠난 짧은(400 m) 첫머리만 바꿔서, 돌아가는 길이
// 기록과 길이가 비슷하거나 떠난 자리가 조금 떨어져 있으면 바깥 길로 도는 서버 길이 그대로 남았다.
//  · 서버 길과 기록이 60 m 넘게 나란히 함께 가는 토막(run)을 모두 찾아, 차례가 맞게 가장 길게 이어지는 것들을 고른다(trackRuns)
//  · 토막 사이(가운데)·첫머리·끝에서 서버가 다른 길로 갔으면(60 m 넘게 떨어져 100 m 넘게, 또는 훨씬 길게·유턴하며) 기록한 길로(planTrack)
//  · 기록한 길 안의 회전은 그 길의 꺾임으로 안내한다(서버가 같은 곳에서 돈 회전이 있으면 그 이름). 맴돈 자리는 펴서 잇는다
const SPLICE = { tol: 30, step: 20, back: 40, ratio: 1.2, add: 100, uturn: 40, merge: 100, run: 60, off: 15, long: 400,
  un: 100, dev: 60, loop: 100, near: 40, minor: 150, kmh: 20, slow: 1500, name: '기록한 길' };

// 기록 a 를 20 m 마다 보며, 경로 b 가 30 m 안에서 같은 쪽으로(±100°) 지나는 자리를 모두 찾아(같은 곳을 두 번 지나면 둘 다) 함께 나아가는
// 토막으로 묶는다. 토막 { d0, d1: 기록 위 거리, r0, r1: 경로 위 거리, pts: [[기록 위, 경로 위], …] } — 차례가 맞고 가장 길게 이어지는 것들만, 앞에서부터
function trackRuns(a, ca, b, cb, tol = SPLICE.tol, step = SPLICE.step) {
  const total = ca[ca.length - 1], n = b.length, B = 32, runs = [];
  // 경로를 32 점씩 나눈 상자(30 m 넓힘): 상자 밖의 토막은 건너뛴다(긴 경로에서도 휴대폰에서 빠르게)
  const ky = tol / 111000, kx = tol / (111000 * Math.cos((b[0][1] || 37) * Math.PI / 180)), box = [];
  for (let i = 0; i < n - 1; i += B) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let j = i; j <= Math.min(n - 1, i + B); j++) { const q = b[j]; if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    box.push([x0 - kx, x1 + kx, y0 - ky, y1 + ky]);
  }
  let live = [];
  for (let d = 0; ; d = Math.min(total, d + step)) {
    const p = pointAt(a, ca, d).p, q0 = pointAt(a, ca, Math.max(0, d - 15)).p, q1 = pointAt(a, ca, Math.min(total, d + 15)).p;
    const hd = hav(q0, q1) > 3 ? brg(q0, q1) : null, hits = [];
    let cur = null;
    box.forEach((bx, j) => {
      if (p[0] < bx[0] || p[0] > bx[1] || p[1] < bx[2] || p[1] > bx[3]) return;
      for (let i = j * B; i < Math.min(n - 1, j * B + B); i++) {
        if (cb[i + 1] <= cb[i]) { if (cur && cur.i === i - 1) cur.i = i; continue; }
        const s = projSeg(p, b[i], b[i + 1]);
        if (s.d > tol || (hd != null && Math.abs(angDiff(brg(b[i], b[i + 1]), hd)) > 100)) continue;
        const r = cb[i] + (cb[i + 1] - cb[i]) * s.t;
        if (cur && cur.i === i - 1) { cur.i = i; if (s.d < cur.d) { cur.d = s.d; cur.r = r; } }
        else hits.push(cur = { i, d: s.d, r });
      }
    });
    // 앞 자리에서 함께 나아온 토막에 잇는다(경로 위로 나아간 만큼이 기록의 0.3~2배)
    const next = [], used = new Set();
    for (const h of hits) {
      let best = null, bx = Infinity;
      for (const c of live) {
        const dd = d - c.d1, dr = h.r - c.r1, x = Math.abs(dr - dd);
        if (used.has(c) || dr < dd * 0.3 - 8 || dr > dd * 2 + 15 || x >= bx) continue;
        best = c; bx = x;
      }
      if (best) { used.add(best); best.pts.push([d, h.r]); best.d1 = d; best.r1 = h.r; best.sum += h.d; next.push(best); }
      else { const c = { d0: d, d1: d, r0: h.r, r1: h.r, sum: h.d, pts: [[d, h.r]] }; runs.push(c); next.push(c); }
    }
    live = next;
    if (d >= total) break;
  }
  // 함께 간 토막: 60 m 넘게(기록의 양 끝에서는 20 m), 나란한 옆길(평균 15 m 넘게 떨어진 것)은 400 m 넘을 때만. 스치거나 가로지른 곳은 빼고
  const ok = runs.filter(c => { const L = c.d1 - c.d0; return c.r1 - c.r0 >= L * 0.4 && (L >= SPLICE.run || (L >= 20 && (c.d0 < 1 || c.d1 > total - 1))) && (c.sum / c.pts.length <= SPLICE.off || L >= SPLICE.long); })
    .sort((x, y) => x.d0 - y.d0 || x.r0 - y.r0);
  // 차례가 맞는(기록 위로도 경로 위로도 앞으로) 토막들을 가장 길게 이어지게 고른다. 조금 겹치면 뒤 토막의 앞을 자른다
  const best = [];
  ok.forEach((c, j) => {
    let s = { len: c.d1 - c.d0, from: -1, k: 0 };
    for (let i = 0; i < j; i++) {
      const p = ok[i], k = c.pts.findIndex(q => q[0] >= p.d1 - 0.5 && q[1] >= p.r1 - 20);
      if (k < 0 || c.d1 - c.pts[k][0] < 40) continue;
      const len = best[i].len + c.d1 - c.pts[k][0] - Math.min(40, Math.abs((c.pts[k][1] - p.r1) - (c.pts[k][0] - p.d1)) * 0.02);
      if (len > s.len) s = { len, from: i, k };
    }
    best.push(s);
  });
  const out = [];
  let j = best.reduce((m, s, i) => (m < 0 || s.len > best[m].len ? i : m), -1);
  while (j >= 0) {
    const c = ok[j], pts = c.pts.slice(best[j].k);
    out.unshift({ pts, d0: pts[0][0], r0: pts[0][1], d1: c.d1, r1: c.r1 });
    j = best[j].from;
  }
  return out;
}

// 선 a 의 [d0, d1] 이 선 b 에서 30 m 넘게 떨어져 간 길이(un)와 가장 멀리 떨어진 거리(dev)
function apart(a, ca, d0, d1, b) {
  const cb = cumDist(b), n = Math.max(1, Math.round((d1 - d0) / SPLICE.step)), st = (d1 - d0) / n;
  let un = 0, dev = 0;
  for (let k = 0; k <= n; k++) {
    const q = nearestOnLine(b, pointAt(a, ca, d0 + st * k).p, 0, b.length - 1, cb);
    if (q.d > SPLICE.tol) un += st;
    dev = Math.max(dev, q.d);
  }
  return { un, dev };
}

// 서버 길 r 과 남은 기록(tr·tc)을 견주어 기록한 길로 바꿀 곳(cuts)을 정한다.
//  o.join: 지금 위치에서 기록까지(m) · o.lead: 첫머리를 어떻게 할지 이미 정했으면 'track'(기록한 길)·'server'
//  돌려주는 lead: none 서버가 처음부터 기록대로 · track · server · ask(서버가 그 첫머리를 갈 수 있는지 물어봐야 앎)
function planTrack(r, tr, tc, o) {
  const rc = r.cum, rT = rc[rc.length - 1], T0 = tc[tc.length - 1], D = [+o.dest.lon, +o.dest.lat], S0 = [+o.start.lon, +o.start.lat];
  const runs = trackRuns(tr, tc, r.coords, rc), cuts = [];
  const uturn = (a, b) => r.steps.some(s => (s.kind === 'uturn' || (s.kind === 'turn' && Math.abs(s.angle || 0) >= 150)) && s.at >= a - 10 && s.at <= b + 10);
  const longer = (L, R, a, b) => R > L * SPLICE.ratio + SPLICE.add || (R > L + SPLICE.uturn && uturn(a, b));
  const part = (line, cum, x0, x1) => sliceLine(line, cum, Math.max(0, x0), Math.min(cum[cum.length - 1], x1));
  // 토막의 끝에서 40 m 안쪽: 서버 길이 갈라져 나가는 회전·되돌아오는 회전이 이을 구간 안에 들도록
  const back = c => { const q = c.pts.find(x => x[0] >= c.d1 - SPLICE.back) || c.pts[c.pts.length - 1]; return { d: q[0], rd: q[1] }; };
  const fwd = c => { let q = c.pts[0]; for (const x of c.pts) if (x[0] <= c.d0 + SPLICE.back) q = x; return { d: q[0], rd: q[1] }; };
  const endGap = hav(r.coords[r.coords.length - 1], D), Je = hav(tr[tr.length - 1], D);
  let lead = 'none', un = 0;
  if (!runs.length) {
    // 함께 간 곳이 하나도 없음: 기록 곁에서 떠나 기록 끝 곁으로 가는 길이면 통째로 기록한 길(단지 안에서만 다닌 길 등)
    lead = o.lead || (o.join <= SPLICE.near ? 'track' : o.plan && o.join <= ENTRY_R ? 'ask' : 'server');
    const all = { P: { d: 0, rd: 0 }, N: { d: T0, rd: rT }, lead: true, trail: Je <= ENTRY_R };
    if (lead === 'track' && all.trail) cuts.push({ ...all, un: T0 });
    return { runs, cuts, lead, srv: 0, gaps: [{ ...all, a: 0, b: T0, track: lead === 'track' }], N: T0, B: rT };
  }
  // 토막 a 와 다음 토막 b 사이를 기록한 길로 바꿀까: 서버가 훨씬 길게 돌거나, 다른 길로 갔거나, 곁길로 샜다 돌아왔을 때
  const between = (a, b) => {
    const L = b.d0 - a.d1, R = b.r0 - a.r1, big = longer(L, R, a.r1, b.r0);
    const x = apart(tr, tc, a.d1, b.d0, part(r.coords, rc, a.r1 - 40, b.r0 + 40));
    return { L, big, un: x.un, cut: big || (x.un >= SPLICE.un && x.dev >= SPLICE.dev)
      || (R > L + SPLICE.add && apart(r.coords, rc, a.r1, b.r0, part(tr, tc, a.d1 - 40, b.d0 + 40)).dev >= SPLICE.loop) };
  };
  // 첫머리에서 잠깐(150 m 안) 겹치고 곧 갈라진 토막은 첫머리에 넣는다 — 떠난 곳이 기록에서 떨어져 있을 때, 서버가 멀리 돌아 막다른 안쪽 길 끝에
  // 닿았다 나온 것까지 서버 길로 두지 않게
  if (o.join > SPLICE.near && o.join <= ENTRY_R && (o.plan || o.inBlk)) while (runs.length > 1 && runs[0].d1 - runs[0].d0 < SPLICE.minor && between(runs[0], runs[1]).cut) runs.shift();
  const f = runs[0], z = runs[runs.length - 1], gaps = [];
  // ① 첫머리 [0, f.d0]
  {
    const A = o.join + f.d0, R = f.r0, x = f.d0 > 0 ? apart(tr, tc, 0, f.d0, part(r.coords, rc, 0, R + 40)) : { un: 0, dev: 0 };
    const far = f.d0 > SPLICE.near && hav(r.coords[0], S0) > SPLICE.tol;      // 서버는 떠난 곳을 바깥의 다른 길에 붙였다
    un = x.un;
    if ((x.un >= SPLICE.run && x.dev >= SPLICE.dev) || (far && x.un >= SPLICE.near) || longer(A, R, 0, R)) {
      if (o.lead) lead = o.lead;
      else if (o.inBlk) { const snap = hav(r.coords[0], S0); lead = o.join <= 150 && (snap > Math.max(30, o.join * 0.7) || R + snap >= A * 0.6) ? 'track' : 'server'; }
      else if (o.plan) lead = o.join <= SPLICE.near ? 'track' : o.join <= ENTRY_R && f.d0 > SPLICE.run ? 'ask' : 'server';
      else lead = o.join <= SPLICE.tol && o.along ? 'track' : 'server';
      if (lead === 'track') cuts.push({ P: { d: 0, rd: 0 }, N: fwd(f), lead: true, un, big: longer(A, R, 0, R) });
      if (f.d0 > SPLICE.near) gaps.push({ a: 0, b: f.d0, lead: true, track: lead === 'track', P: { d: 0, rd: 0 }, N: fwd(f) });
    }
  }
  // ② 토막 사이
  let srv = 0;
  runs.forEach((a, i) => {
    srv += a.d1 - a.d0;
    const b = runs[i + 1];
    if (!b) return;
    const g = between(a, b);
    if (g.cut) { cuts.push({ P: back(a), N: fwd(b), un: g.un, big: g.big }); if (g.L >= 40) gaps.push({ a: a.d1, b: b.d0, P: back(a), N: fwd(b) }); } else srv += g.L;
  });
  // ③ 끝 [z.d1, T0]: 도착지가 기록의 끝 곁(250 m 안)일 때. 서버가 거기서 이미 도착지에 닿았으면 기록의 나머지는 닿은 뒤 맴돈 것이라 버린다
  if (Je <= ENTRY_R) {
    const L = T0 - z.d1, R = rT - z.r1, big = longer(L, R, z.r1, rT);
    if (!(R <= 60 && endGap <= 60) && (L > SPLICE.near || big)) {
      const x = L > 0 ? apart(tr, tc, z.d1, T0, part(r.coords, rc, z.r1 - 40, rT)) : { un: 0, dev: 0 };
      if (big || (x.un >= (Je <= 150 ? SPLICE.run : 200) && x.dev >= SPLICE.dev) || (endGap > SPLICE.tol && Je + 10 < endGap && x.un >= SPLICE.near)) {
        cuts.push({ P: back(z), N: { d: T0, rd: rT }, trail: true, un: x.un, big });
        if (L > SPLICE.near) gaps.push({ a: z.d1, b: T0, trail: true, track: true, P: back(z), N: { d: T0, rd: rT } });
      }
    }
  }
  // 사이에 남는 서버 길이 100 m 가 안 되면 하나로
  const cs = [];
  for (const c of cuts) {
    const l = cs[cs.length - 1];
    if (l && (c.P.rd - l.N.rd < SPLICE.merge || c.P.d <= l.N.d)) { if (c.N.d > l.N.d) l.N = c.N; l.trail = l.trail || c.trail; l.un += c.un; l.big = l.big || c.big; }
    else if (c.N.d > c.P.d && c.N.rd >= c.P.rd) cs.push({ ...c });
  }
  return { runs, cuts: cs, lead, srv, gaps, N: f.d0, B: f.r0 };
}

// 서버 길 r 에서 시작해 기록한 길을 그대로 따르는 경로를 만든다: 다르게 간 곳에 점을 더 찍어 고쳐 찾고(이름·차로 안내가 있는 서버 길을
// 되도록 많이), 그래도 다른 곳은 기록한 길로 잇는다
async function followRecord(r, rest, rc, { start, dest, mode, heading, signal, exclude, head, join, base, vias, rounds, plan, blkR, open, ask, moved = false }) {
  const total = rc[rc.length - 1], b0 = headAt(rest, rc, 0);
  const o = { join, start, dest, plan, lead: moved ? 'track' : null, inBlk: blkR.some(([a, b]) => a < 300 && b > 0), along: heading == null || Math.abs(angDiff(b0, heading)) <= 60 };
  let pl = planTrack(r, rest, rc, o);
  // 기록의 첫머리에서 조금 떨어져 떠났고 서버는 그 첫머리로 가지 않는다: 그 첫머리가 서버도 갈 수 있는 보통 길이면 서버 길대로 들어서고,
  // 서버가 못 가는 길(막힌 단지 안)이면 그 단지 안에 있는 것으로 보고 기록한 길로
  if (pl.lead === 'ask') {
    let ok = false;
    try { ok = await leadOpen(rest, rc, pl.N, mode, signal); } catch (e) { if (signal && signal.aborted) throw e; ok = e.status !== 400; }
    // 서버가 가까운 길에 붙여 훨씬 짧게 들어서면(이미 단지 밖) 서버 길로
    const snap = hav(r.coords[0], [+start.lon, +start.lat]);
    o.lead = ok || (snap <= Math.max(30, join * 0.7) && pl.B + snap < (join + pl.N) * 0.6) ? 'server' : 'track';
    pl = planTrack(r, rest, rc, o);
  }
  // ① 다르게 간 곳이 여럿이면 그 처음마다 점을 하나씩 더 찍어 통째로 다시(긴 곳부터 — 지점 한도 안에서 가벼운 점과 바꾼다).
  // 서버 길로 들어서는 첫머리는 들어서는 데 걸리는 앞부분(떨어진 거리의 세 배, 적어도 300 m)을 빼고 — 되짚어 가지 않게
  const lead = Math.max(300, join * 3);
  for (let k = 0; k < rounds; k++) {
    const gs = pl.gaps.filter(g => !g.track);
    if (gs.length < 2 && !(gs.length && gs[0].lead)) break;
    const add = gs.sort((x, y) => (y.b - y.a) - (x.b - x.a)).map(g => {
      const a = g.lead ? Math.min(g.b, lead) : g.a;
      return g.b - a >= 40 ? Math.min(g.b, a + Math.min(80, (g.b - a) / 2) + 20) : null;
    }).filter(d => d != null && d > 60 && d < total - 60 && open(d)).slice(0, FOLLOW_MAX).map(d => viaAt(rest, rc, d, 'gap'));
    if (!add.length) break;
    const next = fitVias([...vias, ...add], FOLLOW_MAX, total);
    if (next.length === vias.length && next.every((x, i) => x === vias[i])) break;
    let r2;
    try { r2 = await ask(next); } catch (e) { if (signal && signal.aborted) throw e; break; }
    const p2 = planTrack(r2, rest, rc, o);
    if (p2.lead === 'ask' || p2.srv <= pl.srv + 40) break;
    r = r2; pl = p2; vias = next;
  }
  // ② 그래도 길게(600 m, 안내 중에는 1.5 km 넘게) 다른 곳은 그 구간만 따로 — 지점 8곳을 모두 그 구간에 찍어 — 물어 갈아 끼운다(v6.2).
  // 막힌 문을 지난 뒤부터의 보통 길, 회전이 많아 지점이 모자랐던 곳이 서버 길(이름·차로 안내)로 살아난다. 많아야 두 번(안내 중 한 번)
  const tried = [];
  for (let k = 0; k < (plan ? 2 : 1) && rounds > 0; k++) {
    const from = g => (g.lead && !g.track ? Math.min(g.b, lead) : g.a);
    const g = pl.gaps.filter(x => x.b - from(x) > (plan ? 600 : SPLICE.slow) && open((x.a + x.b) / 2) && !tried.some(([a, b]) => Math.min(b, x.b) - Math.max(a, x.a) > (x.b - x.a) / 2))
      .sort((x, y) => (y.b - y.a) - (x.b - x.a))[0];
    if (!g) break;
    tried.push([g.a, g.b]);
    const x0 = g.lead ? from(g) : g.P.d, x1 = g.N.d, line = sliceLine(rest, rc, x0, x1), a = pointAt(rest, rc, g.P.d), z = pointAt(rest, rc, x1).p;
    const vs = denseVias(line).filter(v => open(x0 + v.d));
    if (g.lead && !g.track) vs.unshift(viaAt(rest, rc, x0 + 20, 'gap')), vs.splice(FOLLOW_MAX);
    let q;
    try { q = await alongRequest(g.lead ? start : { lon: a.p[0], lat: a.p[1] }, vs, g.trail ? dest : { lon: z[0], lat: z[1] }, mode, g.lead ? heading : headAt(rest, rc, g.P.d), signal, head, exclude); }
    catch (e) { if (signal && signal.aborted) throw e; continue; }
    const r2 = graft(r, g.lead ? 0 : g.P.rd, g.trail ? r.cum[r.cum.length - 1] : g.N.rd, q);
    const p2 = r2 && planTrack(r2, rest, rc, o);
    if (p2 && p2.lead !== 'ask' && p2.srv > pl.srv + 100) { r2.mode = r.mode; r = r2; pl = p2; vias = [...vias, ...vs]; }
  }
  const sp = pl.cuts.length ? buildSpliced(r, rest, rc, pl.cuts, mode, [+start.lon, +start.lat]) : null;
  if (sp) { sp.mode = r.mode; r = sp; }
  // 카드에 적을 곳: 짧은 첫머리·끝(주차장을 나서고 들어서는 150 m 안)은 빼고
  const big = sp ? pl.cuts.filter(c => c.big || c.N.d - c.P.d >= SPLICE.minor || !(c.lead || c.trail)) : [];
  r.follow = { share: coverage(rest, r.coords).share, vias: vias.length, join, len: total,
    ...(big.length ? { cut: big.length, cutLen: Math.round(big.reduce((s, c) => s + c.N.d - c.P.d, 0)) } : {}),
    ...(sp ? { blocked: pl.cuts.map(c => [Math.round(base + c.P.d), Math.round(base + c.N.d)]) } : {}) };
  return r;
}
// 한 구간만 따로 물을 때의 지나는 점: 회전 뒤의 점에, 가장 긴 빈틈의 가운데부터 한도까지 채운다(400 m 넘게 비지 않게) —
// 곧은 구간이라도 서버가 곁의 더 빠른 큰길로 새지 않게
function denseVias(line, max = FOLLOW_MAX) {
  const c = cumDist(line), L = c[c.length - 1], ds = [0, ...throughPoints(line, max).filter(v => v.kind === 'turn').map(v => v.d), L];
  while (ds.length - 2 < max) {
    let k = 0;
    for (let i = 1; i + 1 < ds.length; i++) if (ds[i + 1] - ds[i] > ds[k + 1] - ds[k]) k = i;
    if (ds[k + 1] - ds[k] < 400) break;
    ds.splice(k + 1, 0, (ds[k] + ds[k + 1]) / 2);
  }
  return ds.slice(1, -1).map(d => viaAt(line, c, d, 'turn'));
}
// 서버가 기록의 첫머리 [0, n] 를 갈 수 있는가: 그 위에서 떠나 촘촘히(120 m 마다, 8곳까지) 찍은 점을 지나는 길이 80% 넘게 그대로이고 멀리 돌지 않으면
async function leadOpen(rest, rc, n, mode, signal) {
  const line = sliceLine(rest, rc, 0, n), c = cumDist(line), L = c[c.length - 1], a = line[0], b = line[line.length - 1];
  const k = clamp(Math.round(L / 120) - 1, 1, FOLLOW_MAX), vs = Array.from({ length: k }, (_, i) => viaAt(line, c, L * (i + 1) / (k + 1), 'fill'));
  const go = hd => alongRequest({ lon: a[0], lat: a[1] }, vs, { lon: b[0], lat: b[1] }, mode, null, signal, hd, null);
  let q;
  try { q = await go(true); } catch (e) { if ((signal && signal.aborted) || e.status !== 400) throw e; q = await go(false); }
  return coverage(line, q.coords).share >= 0.8 && q.distance <= L * 1.5 + 150;
}

// 선의 x0~x1 조각: 점들(양 끝은 그 자리의 점)과 각 점의 조각 안 거리
function linePiece(line, cum, x0, x1) {
  const a = pointAt(line, cum, x0), b = pointAt(line, cum, x1), pts = [a.p], at = [0];
  for (let j = a.i + 1; j <= b.i; j++) if (cum[j] > x0 + 0.01 && cum[j] < x1 - 0.01) { pts.push(line[j]); at.push(cum[j] - x0); }
  pts.push(b.p); at.push(x1 - x0);
  return { pts, at };
}
// 기록한 길 조각을 다듬는다(v6.2): 제자리에서 맴돈 곳(12 m 안으로 되돌아온 40~250 m)은 빼고, 첫머리·끝에서 80 m 안을 맴돈 것(자리를 찾아
// 주차장을 돈 것 등 — 곧은 거리의 1.5배 + 60 m 넘게)은 곧게 편다
function tidyPiece(pts, { head = false, tail = false } = {}) {
  let c = cumDist(pts);
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    out.push(pts[i]);
    let to = -1;
    for (let j = i + 2; j < pts.length && c[j] - c[i] <= 250; j++) if (c[j] - c[i] >= 40 && hav(pts[i], pts[j]) <= 12) to = j;
    if (to > 0) i = to;
  }
  if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  const flat = L => {      // 끝(마지막 점) 둘레를 맴돈 것
    const e = L[L.length - 1];
    let k = L.length - 1, len = 0, sum = 0;
    while (k > 0 && hav(L[k - 1], e) <= 80) { sum += hav(L[k - 1], L[k]); k--; len = sum; }
    return k < L.length - 2 && len > hav(L[k], e) * 1.5 + 60 ? [...L.slice(0, k + 1), e] : L;
  };
  let L = out;
  if (tail) L = flat(L);
  if (head) L = flat(L.slice().reverse()).reverse();
  return L;
}
const nearAt = (at, x) => { let best = 0; for (let k = 1; k < at.length; k++) if (Math.abs(at[k] - x) < Math.abs(at[best] - x)) best = k; return best; };
// 꺾인 각도(오른쪽 +) → 회전 세기
const turnMod = a => { const side = a > 0 ? 'right' : 'left', b = Math.abs(a); return b < 50 ? 'slight ' + side : b > 130 ? 'sharp ' + side : side; };

const sideSign = s => (/left/.test(s.mod || '') ? -1 : /right/.test(s.mod || '') ? 1 : s.angle ? Math.sign(s.angle) : 0);
// 경로 r 위 거리 x 의 안내 단계와, 그곳까지 걸리는 시간(안내 단계의 시간으로)
function clockOn(r) {
  const stepAt = x => { let s = null; for (const st of r.steps) { if (st.at <= x + 1e-6) s = st; else break; } return s; };
  const T = x => { const s = stepAt(x); return s ? s.tAt + (s.span > 0 ? (s.dur || 0) * clamp((x - s.at) / s.span, 0, 1) : 0) : 0; };
  return { stepAt, T };
}
// 길 조각들을 차례로 이어 새 경로를 만드는 틀
function joiner() {
  const coords = [], steps = [], marks = [];
  const put = pts => {
    const l = coords[coords.length - 1], dup = !!(l && pts.length && Math.abs(l[0] - pts[0][0]) < 1e-7 && Math.abs(l[1] - pts[0][1]) < 1e-7);
    const base = dup ? coords.length - 1 : coords.length;
    for (const p of dup ? pts.slice(1) : pts) coords.push(p);
    return base;
  };
  const strip = s => { const c = { ...s }; for (const k of ['at', 'loc', 'tAt', 'span', 'voice', 'lanesRec', 'laneSay', 'gl', 'angle', 'tun']) delete c[k]; return c; };
  // 서버 길 r 의 [x0, x1]. after: 다른 조각에서 이어 온 것 — head 면 첫머리는 그 길 이름(말하지 않는 단계. 앞 조각 끝의 회전이 이름을 가졌으면 없이),
  // end: 경로의 끝(도착 단계까지)
  const server = (r, x0, x1, { after = false, head = false, end = false } = {}) => {
    const { stepAt, T } = clockOn(r), pc = linePiece(r.coords, r.cum, x0, x1), base = put(pc.pts);
    for (const [a, b] of r.srv || [[0, r.cum[r.cum.length - 1]]]) if (Math.min(b, x1) > Math.max(a, x0)) marks.push({ srv: true, i: base, a: Math.max(a, x0) - x0, b: Math.min(b, x1) - x0 });
    const list = after && head ? [{ kind: 'continue', mod: null, name: alongName(stepAt(x0)), leg: 0, x: x0 }] : [];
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
  return { coords, steps, marks, put, strip, server, done: (...rs) => {
    const has = k => rs.some(r => r[k]), raw = cumDist(coords);
    const out = finalizeRoute(coords, steps, { engine: rs[0].engine || 'valhalla', k: 0, hasToll: has('hasToll'), hasHwy: has('hasHwy'), hasFerry: has('hasFerry') });
    // 서버가 준 길(srv)과 기록한 길로 이은 곳(zones)의 경로 위 거리 — 터널은 srv 에서만 묻고, 안내 엔진은 zones 에서 경로를 조금 벗어나도 다시 찾지 않는다
    if (out) {
      out.srv = marks.filter(m => m.srv).map(m => [raw[m.i] + m.a, raw[m.i] + m.b]);
      const z = marks.filter(m => m.trk).map(m => [raw[m.i0], raw[m.i1]]);
      if (z.length) out.zones = z;
    }
    return out;
  } };
}
// 서버 길 r 의 [x0, x1] 을 다른 서버 길 q 로 갈아 끼운다(같은 길 위의 두 자리라 q 의 양 끝에 맞춰 조금 당기거나 민다)
function graft(r, x0, x1, q) {
  const rT = r.cum[r.cum.length - 1], qT = q.cum[q.cum.length - 1], J = joiner();
  const fitTo = (x, p) => { const i0 = locate(r.cum, x - 60), i1 = locate(r.cum, x + 60) + 1, n = nearestOnLine(r.coords, p, i0, i1, r.cum); return n.d < 25 && Math.abs(n.along - x) < 60 ? n.along : x; };
  if (x0 > 1) x0 = fitTo(x0, q.coords[0]);
  if (x1 < rT - 1) x1 = Math.max(x0, fitTo(x1, q.coords[q.coords.length - 1]));
  const pre = x0 > 1, post = x1 < rT - 1;
  if (pre) J.server(r, 0, x0);
  J.server(q, 0, qT, { after: pre, head: pre, end: !post });
  if (post) J.server(r, x1, rT, { after: true, head: true, end: true });
  return J.done(r, q);
}

// 서버 길 조각과 기록한 길 조각을 차례로 이어 새 경로를 만든다(안내 단계·시간 포함)
// s0: 출발한 곳(경로 처음부터 기록한 길이면 서버가 붙인 곳 대신 이곳에서 기록으로)
function buildSpliced(r, tr, tc, cuts, mode, s0 = null) {
  const rc = r.cum, rT = rc[rc.length - 1], T0 = tc[tc.length - 1], { stepAt, T } = clockOn(r), J = joiner(), { coords, steps, marks, put, strip } = J;
  // 기록한 길의 빠르기: 1.5 km 까지는 시속 20 km(단지 안쪽 길), 그보다 긴 부분과 서버가 더 짧은 길로 간 곳(보통 길)은 바꾼 서버 길의 빠르기
  const speed = c => {
    if (mode === 'walk') return WALK_KMH / 3.6;
    const L = Math.max(1, c.N.d - c.P.d), R = c.N.rd - c.P.rd, t = T(c.N.rd) - T(c.P.rd), slow = SPLICE.kmh / 3.6;
    const v = R > 100 && t > 5 ? clamp(R / t, slow, 90 / 3.6) : slow, s = !c.lead && !c.trail && R < L * 0.9 ? 0 : Math.min(L, SPLICE.slow);
    return L / (s / slow + (L - s) / v);
  };
  // 기록한 길 [d0, d1](c: 이을 곳 — P·N 은 기록과 서버 길 위의 짝): 첫머리 ‘기록한 길’(말하지 않는 단계, 경로 처음이면 출발).
  // 그 안의 꺾인 곳(40° 넘게)은 회전 안내 — 서버 길이 같은 곳에서 같은 쪽으로 돈 회전(이을 곳 양 끝 곁)이 있으면 그 이름·차로를 쓰고,
  // 없으면 마지막 꺾임은 이어지는 서버 길의 이름으로(그 뒤로 꺾이지 않고 그 길에 닿으므로). 끝에서 돌았으면 true
  const trackPart = (c, first, nextName) => {
    const d0 = c.P.d, d1 = c.N.d, o = s0 || r.coords[0], v = speed(c);
    const i00 = coords.length ? coords.length - 1 : 0;
    if (first) put([o]);
    const pts = tidyPiece(linePiece(tr, tc, d0, d1).pts, { head: first, tail: !!c.trail }), at = cumDist(pts), len = at[at.length - 1];
    const base = put(pts);
    marks.push({ trk: true, i0: i00, i1: coords.length - 1 });
    const eng = [];
    for (const s of r.steps) {
      if (!s.voice || s.kind === 'arrive' || s.kind === 'waypoint' || s.kind === 'uturn') continue;
      const x = s.at >= c.P.rd - 30 && s.at <= c.P.rd + 60 ? s.at - c.P.rd : s.at >= c.N.rd - 60 && s.at <= c.N.rd + 30 ? len - (c.N.rd - s.at) : null;
      if (x != null) eng.push({ s, x });
    }
    // 꺾임: 앞뒤로 기록을 30 m 더 붙여 본다(이을 곳 끝에서 도는 것도 알게)
    const e0 = Math.min(30, d0), e1 = Math.min(30, T0 - d1), long = [pointAt(tr, tc, d0 - e0).p, ...pts, pointAt(tr, tc, d1 + e1).p], lc = cumDist(long);
    const off = lc[1], bends = [];
    for (const vi of simplifyIdx(long, 6)) {
      const x = lc[vi] - off;
      if (!(x >= -0.5 && x <= len + 0.5) || (first && x < 25)) continue;
      const b0 = pointAt(long, lc, Math.max(0, lc[vi] - 25)).p, b1 = pointAt(long, lc, Math.min(lc[lc.length - 1], lc[vi] + 25)).p;
      if (hav(b0, long[vi]) < 3 || hav(long[vi], b1) < 3) continue;
      const a = angDiff(brg(b0, long[vi]), brg(long[vi], b1));
      if (Math.abs(a) < 40) continue;
      const pv = bends[bends.length - 1];
      if (pv && x - pv.x < 35) { if (Math.abs(a) > Math.abs(pv.a)) bends[bends.length - 1] = { x, a }; continue; }
      bends.push({ x, a });
    }
    const list = [];
    if (first || !(bends.length && bends[0].x < 3)) list.push({ kind: first ? 'depart' : 'continue', mod: null, name: SPLICE.name, leg: 0, trk: true, x: 0 });
    bends.forEach((bd, k) => {
      const e = eng.find(q => Math.abs(q.x - bd.x) < 20 && sideSign(q.s) === Math.sign(bd.a));
      const st = e ? { ...strip(e.s), trk: true } : { kind: Math.abs(bd.a) >= 160 ? 'uturn' : 'turn', mod: Math.abs(bd.a) >= 160 ? (bd.a > 0 ? 'right' : 'left') : turnMod(bd.a),
        name: k === bends.length - 1 ? nextName : '', leg: 0, trk: true };
      list.push({ ...st, x: Math.max(0, bd.x) });
    });
    list.forEach((s, k) => {
      const nx = k + 1 < list.length ? list[k + 1].x : len;
      s.len = Math.max(0, nx - s.x); s.dur = s.len / v;
      s.idx = (first && k === 0) ? 0 : base + nearAt(at, s.x);
      if (first && k === 0) s.dur += hav(o, pts[0]) / v;
      delete s.x;
      steps.push(s);
    });
    return !!(bends.length && len - bends[bends.length - 1].x < 3);
  };
  let x = 0, endTurn = false;
  for (const c of cuts) {
    const first = !!c.lead || (x === 0 && c.P.rd < 0.5);        // 경로 처음부터 기록한 길
    if (!first && c.P.rd > x + 0.5) J.server(r, x, c.P.rd, { after: x > 0, head: !endTurn });
    endTurn = trackPart(c, first, c.trail ? '' : alongName(stepAt(c.N.rd)));
    x = c.N.rd;
  }
  const lastCut = cuts[cuts.length - 1];
  if (!lastCut.trail && x < rT - 0.5) J.server(r, x, rT, { after: true, head: !endTurn, end: true });
  const out = J.done(r);
  if (out) out.spliced = true;
  return out;
}

// ── OSRM ──
async function viaOsrm(points, pref, heading, signal, mode = 'car') {
  const coordStr = points.map(p => `${(+p.lon).toFixed(6)},${(+p.lat).toFixed(6)}`).join(';');
  const q = ['overview=false', 'steps=true', 'geometries=geojson', 'alternatives=' + (points.length === 2 ? '2' : 'false')];
  if (heading != null) q.push('bearings=' + [`${Math.round(heading) % 360},50`].concat(points.slice(1).map(() => '')).join(';'));
  const walk = mode === 'walk', bike = mode === 'bike';
  const exclude = walk || bike ? '' : pref === 'free' ? 'toll' : pref === 'nohwy' ? 'motorway' : '';
  const base = walk ? ROUTE_ENGINES.osrm.foot : bike ? ROUTE_ENGINES.osrm.bike : ROUTE_ENGINES.osrm.base;
  const url = ex => base + coordStr + '?' + q.concat(ex ? ['exclude=' + ex] : []).join('&');
  let data, warn = walk && pref === 'nostairs' ? 'OSRM 서버는 ‘계단 피하기’를 지원하지 않아 기본 도보 경로를 보여 줍니다.'
    : bike && (pref === 'path' || pref === 'flat') ? `OSRM 서버는 ‘${BIKE_PREF_KO[pref]}’를 지원하지 않아 기본 자전거 경로를 보여 줍니다.` : '';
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
      toward = signKo(signs).slice(0, 2).join('·');
      steps.push({
        idx, leg: li, kind, mod, side, eor, exit,
        angle: (m.type === 'depart' || m.type === 'arrive') ? null : angDiff(m.bearing_before || 0, m.bearing_after || 0),
        ...roadNames(s.name ? [s.name] : String(s.ref || '').split(/[;,]/).map(x => x.trim()).filter(Boolean), [], cls.includes('motorway'), sc[0]), ref: s.ref || '',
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
  const { coords, cum } = route, out = [], T = cum[cum.length - 1];
  // 기록한 길로 이었거나 구간을 갈아 끼운 경로(v6.2)는 서버가 준 조각마다 따로 — 서버가 모르는 길이 섞이면 통째로 실패한다
  const spans = route.srv ? route.srv.map(([a, b]) => [a > 1 ? a + 15 : 0, b < T - 1 ? b - 15 : T]).filter(([a, b]) => b - a >= 200) : [[0, T]];
  const parts = [];
  for (const [a, b] of spans) {
    const iz = b >= T ? coords.length - 1 : locate(cum, b);
    for (let i0 = a > 0 ? locate(cum, a) + 1 : 0; i0 < iz;) {
      const i1 = Math.min(iz, i0 + 8000, Math.max(i0 + 1, locate(cum, cum[i0] + 100000) + 1));
      parts.push([i0, i1]);
      i0 = i1;
    }
  }
  for (const [i0, i1] of parts) {
    const part = coords.slice(i0, i1 + 1);
    const body = JSON.stringify({ encoded_polyline: encodePolyline(part, 6), shape_match: 'edge_walk', costing: 'auto',
      filters: { attributes: ['edge.tunnel', 'edge.names', 'edge.begin_shape_index', 'edge.end_shape_index', 'shape'], action: 'include' } });
    // 차례를 기다리는 사이 안내가 끝났거나 경로가 바뀌었으면 묻지 않고 그만(다른 요청 차례를 빼앗지 않게)
    let data;
    try { data = await routePace(() => (still() ? fetchJSON(ROUTE_ENGINES.valhalla.trace, { body, timeout: 20000, signal }) : null)); }
    catch (e) { if (parts.length === 1 || e.status !== 400) throw e; continue; }      // 조각 하나가 안 되면 그 조각만 없이
    if (!data) return null;
    out.push(...tunnelsFrom(data, part, cum[i0]));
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

// ── 회전교차로(v7.3) ── out: 나가는 길(이정표가 있으면 ‘○○ 방면’) — 다음 단계(나가기)에 있다. 이 단계의 이름은 회전교차로 자체의 것(‘○○로타리’)이라
// 부르지 않는다. turn: 들어온 방향에서 본 나가는 쪽(도, 오른쪽 +, 0 은 곧장, 되돌아 나가면 -180) — 그림의 화살표
function tagRoundabouts(steps, cc, cum) {
  const total = cum[cum.length - 1], p = d => pointAt(cc, cum, clamp(d, 0, total)).p;
  steps.forEach((s, i) => {
    if (s.kind !== 'roundabout') return;
    const x = steps[i + 1];
    delete s.out; delete s.turn;
    if (!x || x.kind !== 'rbexit') return;
    const tw = x.toward || s.toward;
    s.out = tw ? `${tw} 방면` : x.name || '';
    // 들고 나는 곳 바로 곁은 길이 옆으로 휘므로 10 m 떨어진 곳부터 45 m 까지의 방향으로
    const a0 = p(s.at - 45), a1 = p(s.at - 10), b0 = p(x.at + 10), b1 = p(x.at + 45);
    if (hav(a0, a1) < 10 || hav(b0, b1) < 10) return;
    const t = Math.round(angDiff(brg(a0, a1), brg(b0, b1)));
    // 들어온 길 곁으로 나갈 때: 거의 한 바퀴 돌았으면 되돌아 나간 것, 조금만 돌았으면 바로 오른쪽 길
    s.turn = Math.abs(t) > 150 ? (x.at - s.at > 2 * hav(s.loc, x.loc) ? -180 : 150) : t;
  });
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
  tagRoundabouts(steps, cc, cum);
  if (typeof attachGuideLines === 'function') attachGuideLines(steps, cc, cum);   // 고속도로 갈림길의 노면 색깔 유도선
  for (const s of steps) {                          // 차선 안내(v5.3): 이 회전에 쓸 차로
    s.lanesRec = s.lanes && s.kind !== 'depart' && s.kind !== 'arrive' && s.kind !== 'waypoint' ? laneRec(s.lanes) : null;
    s.laneSay = s.lanesRec ? lanePhrase(s.lanesRec) : '';
  }
  // 주요 경유 도로(길이 기준 상위 2개)
  const byName = new Map();
  for (const s of steps) { const nm = alongName(s); if (nm && s.span > 0 && nm !== SPLICE.name) byName.set(nm, (byName.get(nm) || 0) + s.span); }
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
// 즐겨찾는 경로(우선 경로)를 따라가는 길과 보통 길이 정말 같은 길인가: 서로 다른 부분이 100 m(긴 길은 1%, 250 m 까지) 안, 기록한 길로 이은 곳이
// 있으면 60 m 안(v6.2). sameWay 로 보면 9 km 길에서 600 m 까지 달라도 같은 길이라, 단지 안쪽 길로 나가는 우선 경로를 찾아 놓고도
// 버리고 바깥으로 도는 보통 길에 ‘우선 경로’ 표시만 붙였다
function sameFav(a, b) {
  if (!a.coords || !b.coords) return sameRoute(a, b);
  const cut = x => !!(x.follow && x.follow.cut), lim = cut(a) !== cut(b) ? 60 : clamp(Math.max(a.distance, b.distance) * 0.01, 100, 250);
  return (1 - overlapShare(a.coords, b.coords)) * a.distance < lim && (1 - overlapShare(b.coords, a.coords)) * b.distance < lim;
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
  const same = (u, r) => (u.favReq || r.favReq ? sameFav(u, r) : extra(u) || extra(r) ? sameWay(u, r) : sameRoute(u, r));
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
