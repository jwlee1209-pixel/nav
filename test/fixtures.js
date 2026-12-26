// 시험용 가짜 경로(서울시청 부근 가상의 도로) — Valhalla·OSRM 응답 형식으로 만든다
const load = require('./load');
const G = load(['01-geo', '00-util']);

const P = {
  A: [126.97800, 37.56650], B: [126.97800, 37.57190], C: [126.98250, 37.57190],
  D: [126.98250, 37.57325], E: [126.98450, 37.57500], F: [126.99950, 37.57500], G: [126.99950, 37.57100],
};
// 구간: [시작, 끝, 도로명, 고속도로?]
const LEGS = [
  ['A', 'B', '세종대로', false],
  ['B', 'C', '종로', false],
  ['C', 'D', '삼일대로', false],
  ['D', 'E', '율곡로', false],
  ['E', 'F', '율곡로', false],
  ['F', 'G', '대학로', false],
];

function densify(a, b, step = 40) {
  const d = G.hav(a, b), n = Math.max(1, Math.round(d / step)), out = [];
  for (let i = 0; i <= n; i++) out.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
  return out;
}

function build(legs = LEGS, pts = P, speedKmh = 40) {
  const coords = [], segStart = [];
  for (const [a, b] of legs) {
    const seg = densify(pts[a], pts[b]);
    segStart.push(coords.length ? coords.length - 1 : 0);
    if (coords.length) coords.push(...seg.slice(1)); else coords.push(...seg);
  }
  const cum = G.cumDist(coords);
  const v = speedKmh / 3.6;
  // 회전 지점: 구간 시작마다(도로명이 바뀌는 곳)
  const turns = [];
  legs.forEach(([a, b, name, hw], i) => {
    if (i > 0 && legs[i - 1][2] === name) { turns[turns.length - 1].endIdx = segStart[i + 1] != null ? segStart[i + 1] : coords.length - 1; return; }
    turns.push({ idx: segStart[i], name, hw, endIdx: segStart[i + 1] != null ? segStart[i + 1] : coords.length - 1, a, b });
  });
  return { coords, cum, turns, v };
}

function valhallaResponse(opt = {}) {
  const { coords, cum, turns, v } = build(opt.legs, opt.pts, opt.speed);
  const types = opt.vtypes || [1, 10, 15, 9, 10];
  const man = turns.map((t, i) => ({
    type: types[i] || 8, instruction: '', street_names: [t.name], begin_shape_index: t.idx, end_shape_index: t.endIdx,
    length: (cum[t.endIdx] - cum[t.idx]) / 1000, time: (cum[t.endIdx] - cum[t.idx]) / v, highway: !!t.hw, toll: false,
  }));
  man.push({ type: 5, instruction: '', begin_shape_index: coords.length - 1, end_shape_index: coords.length - 1, length: 0, time: 0 });
  if (opt.lanes) for (const [i, l] of Object.entries(opt.lanes)) if (man[i]) man[i].lanes = l;   // 차선 안내(v5.3): {동작 번호: turn_lanes}
  const total = cum[cum.length - 1];
  const trip = { legs: [{ shape: G.encodePolyline(coords, 6), maneuvers: man, summary: {} }], summary: { length: total / 1000, time: total / v, has_toll: false, has_highway: false, has_ferry: false } };
  // 대안 경로: 같은 길이지만 조금 돌아가는 가짜(시험용)
  const alt = JSON.parse(JSON.stringify(trip));
  alt.summary.time *= 1.18; alt.summary.length *= 1.07;
  return { trip, alternates: opt.noAlt ? [] : [{ trip: alt }] };
}

function osrmResponse(opt = {}) {
  const { coords, cum, turns, v } = build(opt.legs, opt.pts, opt.speed);
  const mods = opt.omods || [null, 'right', 'left', 'slight right', 'right'];
  const steps = turns.map((t, i) => {
    const g = coords.slice(t.idx, t.endIdx + 1);
    const bb = i === 0 ? 0 : G.brg(coords[t.idx - 1], coords[t.idx]);
    const ba = G.brg(coords[t.idx], coords[t.idx + 1]);
    return {
      geometry: { type: 'LineString', coordinates: g }, name: t.name, mode: 'driving',
      maneuver: { type: i === 0 ? 'depart' : 'turn', modifier: mods[i] || undefined, location: coords[t.idx], bearing_before: bb, bearing_after: ba },
      distance: cum[t.endIdx] - cum[t.idx], duration: (cum[t.endIdx] - cum[t.idx]) / v,
      intersections: [{ classes: t.hw ? ['motorway'] : [] }],
    };
  });
  const last = coords[coords.length - 1];
  steps.push({ geometry: { type: 'LineString', coordinates: [last, last] }, name: '대학로', mode: 'driving', maneuver: { type: 'arrive', modifier: 'right', location: last, bearing_before: 180, bearing_after: 0 }, distance: 0, duration: 0, intersections: [] });
  if (opt.olanes) for (const [i, l] of Object.entries(opt.olanes)) if (steps[i]) steps[i].intersections = [{ ...(steps[i].intersections[0] || {}), lanes: l }];
  const total = cum[cum.length - 1];
  return { code: 'Ok', routes: [{ distance: total, duration: total / v, legs: [{ steps, distance: total, duration: total / v }] }], waypoints: [] };
}

// '운전 쉬운 길' 요청에 돌려줄 가짜 경로: 세종대로로 더 올라가 율곡로 한 번 우회전, 대학로 우회전(회전 2번, 조금 느림)
function easyResponse() {
  const pts = { ...P, B2: [126.97800, 37.57450], F2: [126.99950, 37.57450] };
  const legs = [['A', 'B2', '세종대로', false], ['B2', 'F2', '율곡로', false], ['F2', 'G', '대학로', false]];
  return valhallaResponse({ legs, pts, vtypes: [1, 10, 10], noAlt: true, speed: 34 });
}

// 도보 경로: 같은 길에 율곡로 중간 계단(이름 없는 길) 하나, 시속 4.5km
function walkResponse() {
  const pts = { ...P, E2: [126.98550, 37.57500] };
  const legs = [['A', 'B', '세종대로', false], ['B', 'C', '종로', false], ['C', 'D', '삼일대로', false], ['D', 'E', '율곡로', false], ['E', 'E2', '', false], ['E2', 'F', '율곡로', false], ['F', 'G', '대학로', false]];
  return valhallaResponse({ legs, pts, vtypes: [1, 10, 15, 9, 40, 8, 10], noAlt: true, speed: 4.5 });
}

// ── 경로 목록·지나는 길 시험용: A→G 로 가는 서로 다른 가짜 길(가짜 지도 격자 위) ──
// pts: 꺾이는 점, names: 구간마다 도로명, kmh: 구간마다 시속, types: 구간 시작 Valhalla 동작 번호(없으면 꺾인 각도로)
function vtrip({ pts, names, kmh, types = [], hw = [], toll = false }) {
  const coords = [], starts = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = densify(pts[i], pts[i + 1]);
    starts.push(coords.length ? coords.length - 1 : 0);
    if (coords.length) coords.push(...seg.slice(1)); else coords.push(...seg);
  }
  const cum = G.cumDist(coords);
  const man = [];
  let time = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = starts[i], b = i + 1 < starts.length ? starts[i + 1] : coords.length - 1;
    const len = cum[b] - cum[a], v = (Array.isArray(kmh) ? kmh[i] : kmh) / 3.6;
    let type = types[i];
    if (type == null) {
      if (i === 0) type = 1;
      else {
        const ang = G.angDiff(G.brg(pts[i - 1], pts[i]), G.brg(pts[i], pts[i + 1]));
        type = Math.abs(ang) < 20 ? 8 : ang > 0 ? (ang < 45 ? 9 : 10) : (ang > -45 ? 16 : 15);
      }
    }
    man.push({ type, instruction: '', street_names: names[i] ? [names[i]] : [], begin_shape_index: a, end_shape_index: b, length: len / 1000, time: len / v, highway: !!hw[i], toll: !!(toll && hw[i]) });
    time += len / v;
  }
  man.push({ type: 4, instruction: '', begin_shape_index: coords.length - 1, end_shape_index: coords.length - 1, length: 0, time: 0 });
  const total = cum[cum.length - 1];
  return { legs: [{ shape: G.encodePolyline(coords, 6), maneuvers: man, summary: {} }], summary: { length: total / 1000, time, has_toll: !!toll, has_highway: hw.some(Boolean), has_ferry: false } };
}
const DX = 126.9995;   // 대학로
const row = (y, name, kmh) => ({ pts: [P.A, [P.A[0], y], [DX, y], P.G], names: ['세종대로', name, '대학로'], kmh });
const MANY = {
  hwy: { pts: [P.A, [126.978, 37.5625], [126.978, 37.5605], [126.995, 37.5605], [126.995, 37.5710], P.G], names: ['한강대로', '도시고속화도로 진입로', '도시고속화도로', '창경궁로', '원남로'],
    kmh: [35, 35, 80, 35, 35], types: [1, 8, 18, 15, 10], hw: [false, true, true, false, false], toll: true },
  // (같은 거리 2395 m 인 길들: 최단거리 요청의 대안은 이 차례로 나온다)
  row4: row(37.5709, '삼일로', 24),
  row3: row(37.5697, '청계천로', 25),
  euljiro: row(37.5673, '을지로', 28),
  row2: row(37.5685, '수표로', 27),
  zig: { pts: [P.A, [126.978, 37.5697], [126.990, 37.5697], [126.990, 37.5733], [DX, 37.5733], P.G], names: ['세종대로', '청계천로', '돈화문로', '원남로', '대학로'], kmh: 32 },
  short: { pts: [P.A, [126.978, 37.5685], [126.9975, 37.5709], [DX, 37.5709], P.G], names: ['세종대로', '수표로', '삼일로', '대학로'], kmh: 22 },
  row6: row(37.5733, '창덕궁길', 28),
  row9: row(37.5757, '율곡로2길', 29),
  row10: row(37.5769, '돈화문로', 29),
  // 지나는 점이 있는 요청에만 나오는 길
  // 도시고속화도로 북쪽 78 m 곁의 작은 길(고속도로 옆 마을길처럼)
  side: { pts: [P.A, [126.978, 37.5625], [126.978, 37.5612], [126.995, 37.5612], [126.995, 37.5710], P.G], names: ['한강대로', '고가옆길', '고가옆길', '창경궁로', '원남로'], kmh: [35, 30, 30, 35, 35] },
  past: { pts: [P.A, P.B, [126.9925, 37.5719], [126.9925, 37.5757], [DX, 37.5757], P.G], names: ['세종대로', '종로', '창경궁로', '율곡로2길', '대학로'], kmh: 33 },
};
// 가짜 경로 서버가 고르는 후보: { key, trip, coords, time, len, toll, hw, hwSegs(고속도로 구간, 진입로 빼고), thruOnly }
function manyTrips() {
  const out = [{ key: 'main', trip: valhallaResponse({ noAlt: true }).trip }, { key: 'easy', trip: easyResponse().trip, easyOnly: true }];
  for (const k in MANY) out.push({ key: k, trip: vtrip(MANY[k]), thruOnly: k === 'past' || k === 'side' });
  for (const o of out) {
    o.coords = G.decodePolyline(o.trip.legs[0].shape, 6);
    o.time = o.trip.summary.time; o.len = o.trip.summary.length * 1000;
    o.toll = o.trip.summary.has_toll; o.hw = o.trip.summary.has_highway;
    o.hwSegs = o.trip.legs[0].maneuvers.filter(m => m.highway && !(m.street_names || []).some(n => /진입로/.test(n)))
      .map(m => o.coords.slice(m.begin_shape_index, m.end_shape_index + 1)).filter(s => s.length >= 2);
  }
  return out;
}

// ── 고속도로 갈림길(노면 색깔 유도선) 시험용 Valhalla 경로 ──
// segs: 구간마다 { m: 길이(m), type: 시작 동작 번호, names, hw, toward, branch, exitName, brg: 방향(도), kmh }
// 이름·이정표만 실제처럼(‘경부고속도로’ → 신갈분기점 ‘인천’ → ‘영동고속도로’), 좌표는 start 에서 그린 가짜 선
function xtrip(segs, start = [127.10, 37.33]) {
  const coords = [start.slice()], man = [];
  let cur = start.slice(), time = 0;
  for (const g of segs) {
    const b = g.brg != null ? g.brg : 180, n = Math.max(1, Math.round(g.m / 80)), i0 = coords.length - 1;
    for (let k = 1; k <= n; k++) coords.push(G.offsetPt(cur, b, g.m * k / n));
    cur = coords[coords.length - 1];
    const t = g.m / ((g.kmh || (g.hw ? 95 : 50)) / 3.6);
    const sign = {};
    if (g.toward) sign.exit_toward_elements = g.toward.map(text => ({ text }));
    if (g.branch) sign.exit_branch_elements = g.branch.map(text => ({ text }));
    if (g.exitName) sign.exit_name_elements = [{ text: g.exitName }];
    man.push({ type: g.type, instruction: '', street_names: g.names || [], begin_shape_index: i0, end_shape_index: coords.length - 1,
      length: g.m / 1000, time: t, highway: !!g.hw, toll: false, ...(Object.keys(sign).length ? { sign } : {}), ...(g.lanes ? { lanes: g.lanes } : {}) });
    time += t;
  }
  man.push({ type: 4, instruction: '', begin_shape_index: coords.length - 1, end_shape_index: coords.length - 1, length: 0, time: 0 });
  const total = G.cumDist(coords)[coords.length - 1];
  return { legs: [{ shape: G.encodePolyline(coords, 6), maneuvers: man, summary: {} }], summary: { length: total / 1000, time, has_toll: false, has_highway: true, has_ferry: false } };
}

// ODsay searchPubTransPathT 응답(시험용 가상 정류장·역 — 실제 노선과 관계없음). 출발 P.A → 도착 P.G
//  0: 추천 — 걸어서 → 버스(472·7212, 정류장 4곳) → 걸어서 갈아타기(출구로) → 지하철(4호선, 역 3곳, 나오는 출구) → 걸어서 (20분, 1,500원)
//  1: 버스만(7212, 7곳) (25분, 걷기 300m)   2: 지하철만, 더 걸음(18분, 걷기 900m)
const TS = { // 정류장·역
  b0: ['가온시청앞', 126.97800, 37.56800], b1: ['가온광장', 126.97800, 37.57000], b2: ['세종로입구', 126.97800, 37.57190], b3: ['가온종로2가', 126.98250, 37.57190],
  s0: ['가온종로3가', 126.98450, 37.57150], s1: ['가온종로5가', 126.99050, 37.57090], s2: ['가온동문', 126.99650, 37.57120],
  c1: ['가온종로4가', 126.98700, 37.57190], c2: ['대학로입구', 126.99300, 37.57190], c3: ['가온혜화', 126.99800, 37.57190],
};
const st = (k, i) => ({ index: i, stationID: 1000 + i, stationName: TS[k][0], x: String(TS[k][1]), y: String(TS[k][2]) });
function odsayPaths() {
  const walk = (m, min) => ({ trafficType: 3, distance: m, sectionTime: min });
  const bus = (ks, lanes, min, m) => ({ trafficType: 2, distance: m, sectionTime: min, stationCount: ks.length - 1, lane: lanes, intervalTime: 8,
    startName: TS[ks[0]][0], startX: TS[ks[0]][1], startY: TS[ks[0]][2], endName: TS[ks[ks.length - 1]][0], endX: TS[ks[ks.length - 1]][1], endY: TS[ks[ks.length - 1]][2],
    passStopList: { stations: ks.map(st) } });
  const sub = (ks, min, m, exits) => ({ trafficType: 1, distance: m, sectionTime: min, stationCount: ks.length - 1, lane: [{ name: '수도권 4호선', subwayCode: 4, subwayCityCode: 1000 }], intervalTime: 5,
    way: TS[ks[ks.length - 1]][0], wayCode: 1,
    startName: TS[ks[0]][0], startX: TS[ks[0]][1], startY: TS[ks[0]][2], endName: TS[ks[ks.length - 1]][0], endX: TS[ks[ks.length - 1]][1], endY: TS[ks[ks.length - 1]][2],
    ...(exits ? { startExitNo: '2', startExitX: 126.98400, startExitY: 37.57172, endExitNo: '1', endExitX: 126.99700, endExitY: 37.57150 } : {}),
    passStopList: { stations: ks.map(st) } });
  return { result: { searchType: 0, outTrafficCheck: 0, busCount: 1, subwayCount: 1, subwayBusCount: 1, pointDistance: 2100, startRadius: 700, endRadius: 700, path: [
    { pathType: 3, info: { trafficDistance: 2300, totalWalk: 590, totalTime: 20, payment: 1500, busTransitCount: 1, subwayTransitCount: 1, mapObj: '', firstStartStation: TS.b0[0], lastEndStation: TS.s2[0], totalStationCount: 5, busStationCount: 3, subwayStationCount: 2, totalDistance: 2890 },
      subPath: [walk(170, 3), bus(['b0', 'b1', 'b2', 'b3'], [{ busNo: '472', type: 11, busID: 1 }, { busNo: '7212', type: 12, busID: 2 }], 6, 1100), walk(180, 3), sub(['s0', 's1', 's2'], 4, 1200, true), walk(240, 4)] },
    { pathType: 2, info: { trafficDistance: 2600, totalWalk: 300, totalTime: 25, payment: 1500, busTransitCount: 1, subwayTransitCount: 0, totalDistance: 2900 },
      subPath: [walk(170, 2), bus(['b0', 'b1', 'b2', 'b3', 'c1', 'c2', 'c3'], [{ busNo: '7212', type: 12, busID: 2 }], 22, 2600), walk(130, 1)] },
    { pathType: 1, info: { trafficDistance: 1200, totalWalk: 900, totalTime: 18, payment: 1400, busTransitCount: 0, subwayTransitCount: 1, totalDistance: 2100 },
      subPath: [walk(650, 10), sub(['s0', 's1', 's2'], 4, 1200, false), walk(250, 4)] },
  ] } };
}

// 출구·갈아타기 시험용(v7.4, 지어낸 역·정류장). 출발 P.A → 도착 EXD
//  0: 2호선 → (라온역 안에서) 5호선 → 2번 출구 → 77번 버스 (환승 2번, 어림 33분)
//  1: 2호선 → 6번 출구 → 146·8146(평일운행)번 버스 (환승 1번, 어림 34분) — 6번 출구는 마루역 한가운데에서 선로를 따라 230m 뒤쪽
//  2: 9번 버스만 (환승 없음, 어림 40분)
const EXD = { name: '은하수 시험 목적지', lat: 37.5680, lon: 127.0112 };
const EXS = {
  d0: ['다온', 126.98000, 37.56600], d1: ['라온', 126.99000, 37.56600], d2: ['마루', 127.00000, 37.56600],
  e0: ['라온', 126.99030, 37.56640], e1: ['바다', 126.99600, 37.57100], e2: ['하늘', 127.00400, 37.57400],
  m0: ['마루역6.7번출구', 126.99800, 37.56680], m1: ['별빛마을.구름아파트', 127.00400, 37.56680], m2: ['은하수공원', 127.01000, 37.56680],
  h0: ['하늘역', 127.00480, 37.57380], a0: ['가온시청앞', 126.97800, 37.56800], a1: ['라온시장', 126.98900, 37.56800],
};
function odsayExitPaths() {
  const st = (k, i) => ({ index: i, stationID: 2000 + i, stationName: EXS[k][0], x: String(EXS[k][1]), y: String(EXS[k][2]) });
  const walk = (m, min) => ({ trafficType: 3, distance: m, sectionTime: min });
  const ends = ks => { const a = EXS[ks[0]], b = EXS[ks[ks.length - 1]]; return { startName: a[0], startX: a[1], startY: a[2], endName: b[0], endX: b[1], endY: b[2], stationCount: ks.length - 1, passStopList: { stations: ks.map(st) } }; };
  const sub = (ks, line, code, min, gap, extra = {}) => ({ trafficType: 1, distance: 900 * (ks.length - 1), sectionTime: min, lane: [{ name: line, subwayCode: code, subwayCityCode: 1000 }], intervalTime: gap, ...ends(ks), way: EXS[ks[ks.length - 1]][0], wayCode: 1, door: 'null', ...extra });
  const bus = (ks, nos, min, gap, ars) => ({ trafficType: 2, distance: 530 * (ks.length - 1), sectionTime: min, lane: nos.map(n => ({ busNo: n, type: 11, busID: 3 })), intervalTime: gap, ...ends(ks), startArsID: ars });
  const inn = { startExitNo: '3', startExitX: 126.97960, startExitY: 37.56580 };
  const path = (pt, subPath, pay) => ({ pathType: pt, info: { totalTime: subPath.reduce((v, s) => v + s.sectionTime, 0), payment: pay, totalWalk: 0 }, subPath });
  return { result: { searchType: 0, path: [
    path(3, [walk(190, 4), sub(['d0', 'd1'], '수도권 2호선', 2, 3, 6, { ...inn, door: '3-2' }), walk(0, 0), sub(['e0', 'e1', 'e2'], '수도권 5호선', 5, 4, 8, { endExitNo: '2', endExitX: 127.00450, endExitY: 37.57420 }), walk(90, 2), bus(['h0', 'm2'], ['77'], 3, 10, '22-111'), walk(170, 3)], 1600),
    path(3, [walk(190, 4), sub(['d0', 'd1', 'd2'], '수도권 2호선', 2, 6, 6, { ...inn, endExitNo: '6', endExitX: 126.99740, endExitY: 37.56620 }), walk(290, 4), bus(['m0', 'm1', 'm2'], ['146', '8146(평일운행)'], 10, 10, '22-009'), walk(170, 4)], 1500),
    path(2, [walk(170, 3), bus(['a0', 'a1', 'm0', 'm1', 'm2'], ['9'], 29, 8, '02-101'), walk(170, 4)], 1500),
  ] } };
}

// ── 먼 길(v4.7): ODsay 도시간 길(searchType 1 — 열차·고속·시외버스 구간만). 역·터미널은 출발지·도착지 곁의 가상의 곳 ──
// ① KTX 가온역 → 나래남역(시간표 짝과 같은 번호) ② 고속버스 가온고속버스터미널 → 나래고속버스터미널(출발 쪽 도시내 길은 ‘찾지 못함’)
// ③ SRT 가온남역 → 나래역 ④ 시외버스 가온시외버스터미널 → 나래시외버스터미널(도착지 450m 곁 — 걸어서)
// 만든 역·터미널은 INTER 에 적어 두어 도시내 길 요청(그곳까지·그곳에서)을 알아본다(interStation)
const INTER = new Map();
const ik = (x, y) => `${(+x).toFixed(5)},${(+y).toFixed(5)}`;
function odsayInterPaths(sx, sy, ex, ey) {
  const S = (name, id, x, y, opt = {}) => { const q = { name, id, x: +x.toFixed(6), y: +y.toFixed(6) }; INTER.set(ik(q.x, q.y), { name, id, ...opt }); return q; };
  const ka = S('가온', 3300101, sx + 0.010, sy + 0.005), kb = S('나래남', 3300602, ex - 0.030, ey - 0.020);
  const ea = S('가온고속버스터미널', 4000101, sx + 0.024, sy - 0.012, { fail: true }), eb = S('나래고속버스터미널', 4000601, ex + 0.020, ey - 0.010);
  const sa = S('가온남', 3300102, sx - 0.030, sy - 0.020), sb = S('나래', 3300601, ex + 0.010, ey + 0.005);
  const ca = S('가온시외버스터미널', 4100101, sx + 0.021, sy - 0.011), cb = S('나래시외버스터미널', 4100601, ex + 0.004, ey + 0.002);
  const leg = (tt, a, b, min, m, pay, extra = {}) => ({ trafficType: tt, distance: m, sectionTime: min, payment: pay, startName: a.name, startID: a.id, startX: a.x, startY: a.y,
    endName: b.name, endID: b.id, endX: b.x, endY: b.y, startCityCode: 1000, endCityCode: 3000, ...extra });
  const path = (pt, legs) => ({ pathType: pt, info: { totalTime: legs.reduce((v, l) => v + l.sectionTime, 0), totalPayment: legs.reduce((v, l) => v + l.payment, 0),
    totalDistance: legs.reduce((v, l) => v + l.distance, 0), firstStartStation: legs[0].startName, lastEndStation: legs[legs.length - 1].endName, transitCount: legs.length }, subPath: legs });
  return { result: { searchType: 1, outTrafficCheck: 1, count: 4, path: [
    path(11, [leg(4, ka, kb, 60, 140000, 23700, { trainType: 1, intervalTime: 30, intervalCount: 34 })]),
    path(12, [leg(5, ea, eb, 110, 142000, 11500, { intervalTime: 40 })]),
    path(11, [leg(4, sa, sb, 65, 141000, 21600, { trainType: 8, intervalTime: 45 })]),
    path(12, [leg(6, ca, cb, 130, 145000, 10200, { intervalTime: 60 })]),
  ] } };
}
const interStation = (x, y) => INTER.get(ik(x, y)) || null;
// 도시내 길(v4.7 — 역·터미널까지 이어 붙이기): 걸어서 → 버스(정류장 다섯) → 걸어서. 가온 쪽(북위 37도 위)은 더 빠른 1호선 길이 두 번째로
function odsayCityPaths(sx, sy, ex, ey) {
  const nm = Math.min(sy, ey) >= 37 ? '가온' : '나래';
  const at = t => [sx + (ex - sx) * t, sy + (ey - sy) * t];
  const D = G.hav([sx, sy], [ex, ey]);
  const ride = (tt, n, names, min, extra) => {
    const ss = Array.from({ length: n }, (_, i) => { const [x, y] = at(0.08 + 0.84 * i / (n - 1)); return { index: i, stationID: 7000 + i, stationName: nm + names[i], x: x.toFixed(6), y: y.toFixed(6) }; });
    return { trafficType: tt, distance: Math.round(D * 0.84), sectionTime: min, stationCount: n - 1, startName: ss[0].stationName, startX: +ss[0].x, startY: +ss[0].y,
      endName: ss[n - 1].stationName, endX: +ss[n - 1].x, endY: +ss[n - 1].y, passStopList: { stations: ss }, ...extra };
  };
  const walk = () => ({ trafficType: 3, distance: Math.round(D * 0.08), sectionTime: 3 });
  const busMin = Math.max(3, Math.round(D * 0.84 / 250)), subMin = Math.max(2, Math.round(D * 0.84 / 500));
  const paths = [{ pathType: 2, info: { totalTime: busMin + 6, payment: 1500, totalDistance: Math.round(D) },
    subPath: [walk(), ride(2, 5, ['시장', '학교', '공원', '도서관', '우체국'], busMin, { lane: [{ busNo: nm === '가온' ? '7100' : '300', type: 11, busID: 9 }], intervalTime: 9 }), walk()] }];
  if (nm === '가온') paths.push({ pathType: 1, info: { totalTime: subMin + 6, payment: 1400, totalDistance: Math.round(D) },
    subPath: [walk(), ride(1, 4, ['중앙', '북문', '동문', '남문'], subMin, { lane: [{ name: '수도권 1호선', subwayCode: 1, subwayCityCode: 1000 }], way: nm + '남문', intervalTime: 5 }), walk()] });
  return { result: { searchType: 0, path: paths } };
}

// ODsay 지하철 시간표(v4.2) 시험 자료 — 서울 시청역(1호선 132·2호선 201)의 가상 시간표
// 반경 검색: 같은 이름·노선의 더 먼 역(999)·이름이 다른 역(을지로입구)·버스 정류장은 골라내야 한다
function odsayPoint() {
  return { result: { count: 5, station: [
    { stationClass: 2, stationName: '시청', stationID: 132, type: 1, laneName: '수도권 1호선', laneCity: '수도권', x: 126.977088, y: 37.565771 },
    { stationClass: 2, stationName: '시청', stationID: 201, type: 2, laneName: '수도권 2호선', laneCity: '수도권', x: 126.975360, y: 37.563585 },
    { stationClass: 2, stationName: '을지로입구', stationID: 202, type: 2, laneName: '수도권 2호선', laneCity: '수도권', x: 126.982661, y: 37.566015 },
    { stationClass: 2, stationName: '시청', stationID: 999, type: 1, laneName: '수도권 1호선', laneCity: '수도권', x: 126.985000, y: 37.570000 },
    { stationClass: 1, stationName: '시청앞', stationID: 5555, type: 11, x: 126.977000, y: 37.566000 },
  ] } };
}
// 시(5~24시)마다 분 목록 → [{ Idx, list: '3(광운대) 9(청량리) …' }]. dest(분, 그 시간의 차례) 로 행선지, exp(시) 는 급행 글
function ttHours(mins, dest, exp) {
  const out = [];
  for (let H = 5; H <= 24; H++) {
    const t = { Idx: H, list: mins.map((m, k) => `${m}(${dest(m, k)})`).join(' ') };
    const e = exp && exp(H);
    if (e) t.expList = e;
    out.push(t);
  }
  return out;
}
const every = (start, step) => { const a = []; for (let m = start; m < 60; m += step) a.push(m); return a; };
// 시간표: 평일 1호선 상행 6분마다(:03, :09 … 광운대·청량리 번갈아), 하행 6분마다(:01 … 인천) + 7~20시 :28 천안 급행.
// 토요일 8분마다, 휴일 10분마다. 2호선은 평일 5분·토 7분·휴일 9분. newFmt 면 새 형식(WeekList)
function odsayTimetable(id, newFmt = false) {
  const T = {
    132: { stationName: '시청', type: 1, laneName: '수도권 1호선', upWay: '청량리방면', downWay: '서울역 방면',
      ord: { up: ttHours(every(3, 6), (m, k) => (k % 2 ? '청량리' : '광운대')), down: ttHours(every(1, 6), () => '인천', H => (H >= 7 && H <= 20 ? '28(천안)' : '')) },
      sat: { up: ttHours(every(5, 8), () => '광운대'), down: ttHours(every(2, 8), () => '인천') },
      sun: { up: ttHours(every(4, 10), () => '청량리'), down: ttHours(every(6, 10), () => '인천') } },
    201: { stationName: '시청', type: 2, laneName: '수도권 2호선', upWay: '내선순환', downWay: '외선순환',
      ord: { up: ttHours(every(2, 5), () => '성수'), down: ttHours(every(4, 5), () => '신도림') },
      sat: { up: ttHours(every(2, 7), () => '성수'), down: ttHours(every(4, 7), () => '신도림') },
      sun: { up: ttHours(every(2, 9), () => '성수'), down: ttHours(every(4, 9), () => '신도림') } },
  }[id];
  if (!T) return { error: { code: '-99', msg: '검색결과가 없습니다.' } };
  const day = d => ({ up: { time: d.up }, down: { time: d.down } });
  return { result: { stationName: T.stationName, stationID: id, type: T.type, laneName: T.laneName, laneCity: '수도권', upWay: T.upWay, downWay: T.downWay,
    [newFmt ? 'WeekList' : 'OrdList']: day(T.ord), SatList: day(T.sat), SunList: day(T.sun) } };
}

// ODsay 반경 검색(v4.5): 기차역(3)·고속버스터미널(4)·시외버스터미널(6) — 가상의 역·터미널을 (x, y) 둘레에 놓는다.
// 북위 37도 위(시험 출발지 쪽)는 ‘가온’, 아래(먼 목적지 쪽)는 ‘나래’(번호 +500)
// 기차역 셋(가장 먼 하나는 버려야), 고속 둘, 시외 하나(같은 것 두 번), 지하철역 하나(버려야)
function odsayHubs(x, y) {
  const [nm, off] = y >= 37 ? ['가온', 0] : ['나래', 500];
  const S = (cls, id, name, dx, dy) => ({ stationClass: cls, stationID: id + off, stationName: nm + name, x: +(x + dx).toFixed(6), y: +(y + dy).toFixed(6) });
  return { result: { count: 8, station: [
    S(3, 3300101, '', 0.010, 0.005),
    S(3, 3300102, '남', -0.030, -0.020),
    S(3, 3300103, '북', 0.080, 0.060),
    S(4, 4000101, '고속버스터미널', 0.020, -0.010),
    S(4, 4000102, '센트럴터미널', -0.050, 0.020),
    S(6, 4100101, '시외버스터미널', 0.021, -0.011),
    S(6, 4100101, '시외버스터미널', 0.021, -0.011),
    S(2, 222, '시청', 0.001, 0.001),
  ] } };
}
// ODsay 열차 시간표(v4.6, trainServiceTime): 가온역(3300101) → 나래역(3300601)은 열차 없음(-98), 가온역 → 나래남역(3300602)은
// 05:30부터 22:30까지 30분마다(KTX·무궁화·ITX-새마을 번갈아, 2시간 30분, 시각 꼴은 ‘0530’·‘05:30’ 섞임), 토·일만 다니는 KTX 999(14:40),
// 매일 SRT 301(15:10, 2시간 25분, 요금 평일 52,600·주말 54,600·공휴일 55,600). 그 밖의 짝은 열차 없음
function odsayTrainTimes(a, b) {
  if (!(a === 3300101 && b === 3300602)) return { error: [{ code: '-98', message: '검색 결과가 없습니다.' }] };
  const kinds = [['KTX', '경부선', '59,800'], ['무궁화', '경부선', '28600'], ['ITX-새마을', '경부선', 42600]];
  const pad = n => String(n).padStart(2, '0');
  const station = [];
  for (let m = 5 * 60 + 30, k = 0; m <= 22 * 60 + 30; m += 30, k++) {
    const [cls, rail, fare] = kinds[k % 3], dep = m, arr = m + 150;
    station.push({ railName: rail, trainClass: cls, trainNo: 100 + k, departureTime: k % 2 ? `${pad(Math.floor(dep / 60))}:${pad(dep % 60)}` : `${pad(Math.floor(dep / 60))}${pad(dep % 60)}`,
      arrivalTime: `${pad(Math.floor(arr / 60) % 24)}:${pad(arr % 60)}`, wasteTime: '02:30', runDay: '매일', fare: { general: fare, special: '', standing: '' } });
  }
  station.push({ railName: '경부선', trainClass: 'KTX', trainNo: 999, departureTime: '14:40', arrivalTime: '17:10', wasteTime: '02:30', runDay: '토일', fare: { general: '59,800' } });
  // SRT(요금은 generalFare 의 평일·주말·공휴일 — 평일 편 fare 없음)
  station.push({ railName: '경부선', trainClass: 'SRT', trainNo: 301, departureTime: '1510', arrivalTime: '1735', wasteTime: '02:25', runDay: '매일', generalFare: { weekday: '52,600', weekend: '54,600', holiday: '55,600' } });
  return { result: { count: station.length, startStationID: a, startStationName: '가온', endStationID: b, endStationName: '나래남', station } };
}
// ODsay 고속·시외버스 시간표(v4.6, searchInterBusSchedule): 고속(4) 가온고속버스터미널(4000101) → 나래고속버스터미널(4000601)
// 06:00부터 23:00까지 40분마다(일반·우등·프리미엄 번갈아, 3시간 10분), 시외(6) 가온시외버스터미널 → 나래시외버스터미널은 1시간마다(일반, 3시간 40분)
function odsayBusTimes(a, b, cls) {
  const pad = n => String(n).padStart(2, '0'), hhmm = m => `${pad(Math.floor(m / 60))}${pad(m % 60)}`;
  const schedule = [];
  if (cls === 4 && a === 4000101 && b === 4000601) {
    for (let m = 6 * 60, k = 0; m <= 23 * 60; m += 40, k++) schedule.push({ departureTime: hhmm(m), wasteTime: 190, busClass: (k % 3) + 1, fare: [23100, 34000, 44200][k % 3] });
  } else if (cls === 6 && a === 4100101 && b === 4100601) {
    for (let m = 6 * 60; m <= 21 * 60; m += 60) schedule.push({ departureTime: hhmm(m), wasteTime: 220, busClass: 1, fare: 21500 });
  } else return { error: [{ code: '-98', message: '검색 결과가 없습니다.' }] };
  return { result: { count: schedule.length, stationClass: cls, startStationID: a, endStationID: b, schedule } };
}

// ── 지도에 막힌 길(v6.1) 시험: 종로의 GX 에서 북쪽 율곡로 GY 로 가는 안쪽 길(가상) ──
// 기록(즐겨찾는 경로)은 A → B → GX → (안쪽 길) → GY → F → G. 가짜 지도에서는 안쪽 길이 입구 40 m(차단기 Xg)에서 막혀 있어
// 가짜 서버는 지나는 점이 있으면
//  · plain: 차단기 앞에서 유턴해 종로로 동쪽 Z 까지 돌아 율곡로로 올라와 서쪽 W 까지 지나쳤다가 유턴(지나는 점의 방향을 지키려고)
//  · inside: 안쪽 길 위의 점(차단기 너머)이 있으면 그 점까지 율곡로 쪽에서 내려가 유턴해 나온다(실제 서버가 헤매는 길처럼)
const GX = [126.9880, 37.5719], GY = [126.9880, 37.5750];
const GATE = { X: GX, Y: GY, gate: [126.9880, 37.57226], track: [P.A, P.B, GX, GY, P.F, P.G] };
function gateTrips() {
  const Xg = GATE.gate, Z = [126.9925, 37.5719], Zn = [126.9925, 37.5750], W = [126.9860, 37.5750], V = [126.9880, 37.57253];
  return {
    plain: vtrip({ pts: [P.A, P.B, GX, Xg, GX, Z, Zn, W, P.F, P.G], names: ['세종대로', '종로', '정문길', '정문길', '종로', '동문로', '율곡로', '율곡로', '대학로'],
      kmh: 30, types: [1, 10, 15, 13, 15, 15, 15, 13, 10] }),
    inside: vtrip({ pts: [P.A, P.B, GX, Xg, GX, Z, Zn, GY, V, GY, P.F, P.G], names: ['세종대로', '종로', '정문길', '정문길', '종로', '동문로', '율곡로', '정문길', '정문길', '율곡로', '대학로'],
      kmh: 30, types: [1, 10, 15, 13, 15, 15, 15, 15, 13, 10, 10] }),
  };
}
// 가짜 서버의 답: 지나는 점 가운데 차단기 너머 안쪽 길(GX 북쪽 45 m ~ GY 남쪽 15 m) 위의 것이 있으면 inside, 아니면 plain
function gateAnswer(thr, log) {
  const T = gateTrips();
  const inside = thr.some(l => Math.abs(l.lon - GX[0]) < 0.0002 && l.lat > GATE.gate[1] + 0.00004 && l.lat < GY[1] - 0.00013);
  log.push('valhalla-gate ' + (inside ? 'inside' : 'plain'));
  return { trip: inside ? T.inside : T.plain, alternates: [] };
}

// ── 자전거(v6.3) ── 지어낸 대여소(출발지 A 곁·도착지 G 곁·먼 곳)와, 요청한 두 곳을 ㄱ자로 잇는 길
const DOCKS = [
  { id: 'ST-1', name: '901. 가온역 1번출구 앞', lat: 37.5668, lon: 126.9786, n: 0 },        // 가장 가깝지만 비었음(62m)
  { id: 'ST-2', name: '902. 가온공원 정문', lat: 37.5672, lon: 126.9802, n: 7 },             // 209m
  { id: 'ST-3', name: '903. 누리도서관', lat: 37.5660, lon: 126.9762, n: 1 },                // 168m, 한 대뿐
  { id: 'ST-4', name: '904. 새별시장 입구', lat: 37.5720, lon: 126.9780, n: 12 },            // 612m
  { id: 'ST-11', name: '911. 시험극장 앞', lat: 37.5706, lon: 126.9985, n: 3 },              // 도착지에서 99m
  { id: 'ST-12', name: '912. 한빛초등학교 후문', lat: 37.5722, lon: 127.0010, n: 0 },        // 189m — 비었어도 반납은 된다
  { id: 'ST-30', name: '930. 먼마을 주민센터', lat: 37.6200, lon: 127.0600, n: 5 },
  { id: 'ST-31', name: '931. 자리 없는 대여소', lat: 0, lon: 0, n: 4 },
];
// 나머지는 먼 곳에 고르게(쪽을 나눠 받는 시험) — 모두 2,300곳
for (let i = 0; DOCKS.length < 2300; i++) DOCKS.push({ id: 'ST-9' + String(i).padStart(4, '0'), name: `${1000 + i}. 시험동 ${i}호`, lat: 37.64 + (i % 50) * 0.0008, lon: 127.02 + Math.floor(i / 50) * 0.0012, n: i % 6 });
function cornerTrip(locs, kmh, alt = false) {
  const legs = [], sum = { length: 0, time: 0 };
  for (let i = 0; i + 1 < locs.length; i++) {
    const a = [locs[i].lon, locs[i].lat], b = [locs[i + 1].lon, locs[i + 1].lat], c = alt ? [a[0], b[1]] : [b[0], a[1]];
    const bent = G.hav(a, c) > 15 && G.hav(c, b) > 15;
    const t = vtrip({ pts: bent ? [a, c, b] : [a, b], names: alt ? ['다솜로', '라온길'] : ['가온로', '나래길'], kmh });
    legs.push(t.legs[0]); sum.length += t.summary.length; sum.time += t.summary.time;
  }
  return { legs, summary: { ...sum, has_toll: false, has_highway: false, has_ferry: false } };
}
const cornerResponse = (req, kmh) => ({ trip: cornerTrip(req.locations, kmh), alternates: req.alternates ? [{ trip: cornerTrip(req.locations, kmh * 0.95, true) }] : [] });

// 휴대폰 충전하는 곳(v6.4): 역 이름만 앱에 든 지하철 자료의 것이고 충전기·가게는 모두 지어낸 것이다
// 전국전동휠체어급속충전기표준데이터(15034533)의 줄: 휴대전화 되는 곳 셋, 안 되는 곳 하나, 자리가 비어 있는 곳 하나
const pubRow = (fcltyNm, lon, lat, instlLcDesc, h, moblphonChrstnYn = 'Y') => ({ fcltyNm, ctprvnNm: '서울특별시', signguNm: '가상구', rdnmadr: '서울특별시 가상구 가온로 1', lnmadr: '', latitude: String(lat), longitude: String(lon), instlLcDesc,
  weekdayOperOpenHhmm: h[0], weekdayOperColseHhmm: h[1], satOperOperOpenHhmm: h[2], satOperCloseHhmm: h[3], holidayOperOpenHhmm: h[4], holidayCloseOpenHhmm: h[5], smtmUseCo: '2', airInjectorYn: 'N', moblphonChrstnYn, institutionNm: '가온동', institutionPhoneNumber: '02-000-0000', referenceDate: '2026-11-03' });
const CHARGE_PUB = [
  pubRow('가온동 주민센터', 126.9800, 37.5680, '1층 민원실', ['09:00', '18:00', '00:00', '00:00', '00:00', '00:00']),
  pubRow('나래복지관', 126.9740, 37.5690, '정문 옆', ['00:00', '23:59', '00:00', '23:59', '00:00', '23:59']),
  pubRow('다솜도서관', 126.9985, 37.5722, '2층 휴게실', ['00:00', '00:00', '00:00', '00:00', '00:00', '00:00']),
  pubRow('라온회관', 126.9785, 37.5668, '로비', ['09:00', '18:00', '09:00', '18:00', '09:00', '18:00'], 'N'),
  pubRow('마루센터', 0, 0, '로비', ['09:00', '18:00', '09:00', '18:00', '09:00', '18:00']),
];
// 국토교통부_철도역 충전설비(15151819)의 줄
const railRow = (o, l, n, k, f, s, c, w) => ({ 철도운영기관명: o, 선명: l, 역명: n, 충전설비명: k, 지상지하구분: '지하', 역층: f, 커넥트구분: null, 상세위치: s, 충전설비수: c, 이용요금: w });
const CHARGE_RAIL = [
  railRow('서울교통공사', '1호선', '시청', '휴대폰', '1', '대합실 안내소 앞', 4, '무료'),
  railRow('서울교통공사', '2호선', '시청역', '휴대폰 충전기', '1', '(B1) 9번 출구 쪽', 2, null),
  railRow('서울교통공사', '1호선', '종로5가', '휴대폰', '1', '표 사는 곳 옆', 1, '1600'),
  railRow('서울교통공사', '1호선', '종각', '전동휠체어', '1', '승강기 옆', 1, '무료'),
  railRow('부산교통공사', '1호선', '시청', '휴대폰', '1', '고객센터 맞은편', 1, '1600'),
  railRow('한국철도공사', '가온선', '없는역이름', '휴대폰', '1', '맞이방', 1, ''),
];
const STORES = [
  { name: 'CU 가온점', lon: 126.9792, lat: 37.5660 }, { name: 'GS25 나래점', lon: 126.9766, lat: 37.5682 }, { name: '다솜슈퍼', lon: 126.9783, lat: 37.5667 },
  { name: '세븐일레븐 라온점', lon: 126.9988, lat: 37.5715 }, { name: '이마트24 마루점', lon: 127.0002, lat: 37.5704 },
];

// 주유소·가스충전소(v6.8, 모두 지어낸 것). FUEL_DB = 앱에 든 목록의 자리에 넣는 것, FUEL_OSM = 지도 자료에 있는 것, FUEL_VW = 브이월드에 있는 것
//  시험 길: 세종대로(북쪽) → 종로(동쪽) → 삼일대로 → 율곡로(동쪽) → 대학로(남쪽)
const FUEL_ROWS = [      // [이름, 경도, 위도, 상표, 주소, 표시]
  ['가온주유소', 126.97835, 37.56950, 'S', '가온로 12', ''],                 // 세종대로 오른쪽 길가
  ['나래셀프주유소', 126.99200, 37.57530, 'G', '나래로 3', ''],               // 율곡로 왼쪽
  ['다솜주유소/충전소', 126.98900, 37.57420, 'H', '다솜로 7', ''],            // 율곡로 오른쪽(시험의 쉬운 길은 37.5745), 가스도
  ['라온주유소', 126.97700, 37.56600, 'A', '라온로 1', '?'],                  // 내 곁(길에서는 벗어남), 영업 확인
  ['마루(서울방향)주유소', 126.98300, 37.56000, 'A', '가상고속도로 21', 'x'],
  ...Array.from({ length: 24 }, (_, i) => [`한별${i + 1}주유소`, +(126.95 - i * 0.004).toFixed(5), 37.54, ['S', 'G', 'H', 'O', 'N', ''][i % 6], `한별로 ${i + 1}`, '']),
];
const FUEL_DB = { v: 1, gas: { at: '2026-10', src: '전국주유소표준데이터', n: FUEL_ROWS.length, reg: ['서울 가상구'], t: FUEL_ROWS.map(r => [r[0], Math.round((r[2] - 33) * 1e5), Math.round((r[1] - 124) * 1e5), r[3], 0, r[4], '', r[5]].join('|').replace(/\|+$/, '')).join('\n') } };
const FUEL_OSM = [
  { name: 'SK에너지', lon: 126.97842, lat: 37.56955, street: '세종대로' },    // 가온주유소와 같은 곳
  { name: '새별주유소', lon: 126.99985, lat: 37.57300, street: '대학로' },    // 대학로 왼쪽(남쪽으로 가므로 동쪽)
  { name: 'E1 하늘충전소', lon: 126.98100, lat: 37.57150, street: '종로' },
  { name: '', lon: 126.97500, lat: 37.56300, street: '이름없는길' },
  { name: '라온수소충전소', lon: 126.97810, lat: 37.56660, street: '세종대로' },
];
const FUEL_VW = [
  { title: '샛별주유소', category: '교통시설 > 주유소', road: '서울특별시 가상구 샛별로 9', x: 126.97620, y: 37.56850 },
  { title: '샛별LPG충전소', category: '교통시설 > 가스충전소', road: '서울특별시 가상구 샛별로 11', x: 126.97640, y: 37.56880 },
  { title: '가온아파트 전기차충전소', category: '교통시설 > 전기차충전소', road: '서울특별시 가상구 가온로 20', x: 126.97790, y: 37.56670 },
];

// 지점이 많은 가게(v6.7 가까운 순, 지어낸 이름 ‘가온커피’): 시청 둘레 3km 안 12곳 · 4~11km 40곳 · 다른 도시 70곳.
//  vw = 브이월드의 이름(지점 이름까지), osm = 지도 자료의 이름(대개 지점 이름이 없고, 열에 셋은 빠져 있다. 자리도 20m쯤 다르다)
const CHAIN = (() => {
  const km = (c, d, deg) => [c[0] + d / (111.2 * Math.cos(c[1] * Math.PI / 180)) * Math.sin(deg * Math.PI / 180), c[1] + d / 111.2 * Math.cos(deg * Math.PI / 180)];
  const out = [], put = (name, at, road, i) => out.push({ vw: `가온커피 ${name}점`, osm: i % 10 < 7 ? '가온커피' : null, lon: +at[0].toFixed(5), lat: +at[1].toFixed(5), road });
  const near = [0.4, 0.7, 1.1, 1.3, 1.6, 1.9, 2.2, 2.4, 2.6, 2.8, 2.9, 3.0];
  near.forEach((d, i) => put('하늘' + (i + 1), km(P.A, d, i * 137), '서울특별시 가상구 하늘로', i));
  for (let i = 0; i < 40; i++) put('파랑' + (i + 1), km(P.A, 4 + i * 0.17, i * 97), '서울특별시 가상구 파랑로', i);
  const city = [['부산', 129.075, 35.18], ['대구', 128.601, 35.871], ['대전', 127.385, 36.35], ['광주', 126.852, 35.16], ['강릉', 128.876, 37.752], ['제주', 126.531, 33.499], ['전주', 127.148, 35.824]];
  city.forEach(([n, x, y], c) => { for (let i = 0; i < 10; i++) put(n + (i + 1), km([x, y], 0.5 + i * 0.6, i * 83 + c * 11), n + ' 나래구 나래로', i); });
  return out;
})();
// 브이월드에는 아직 없고 지도 자료에만 있는 새 지점
const CHAIN_NEW = { lon: 126.98620, lat: 37.56050 };

module.exports = { FUEL_DB, FUEL_OSM, FUEL_VW, CHAIN, CHAIN_NEW, DOCKS, cornerTrip, cornerResponse, P, LEGS, build, valhallaResponse, osrmResponse, densify, easyResponse, walkResponse, vtrip, MANY, manyTrips, xtrip, GATE, gateTrips, gateAnswer, odsayPaths, odsayExitPaths, EXD, EXS, TS, odsayPoint, odsayTimetable, odsayHubs, odsayTrainTimes, odsayBusTimes, odsayInterPaths, interStation, odsayCityPaths, CHARGE_PUB, CHARGE_RAIL, STORES };
