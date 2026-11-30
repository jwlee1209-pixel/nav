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
      length: g.m / 1000, time: t, highway: !!g.hw, toll: false, ...(Object.keys(sign).length ? { sign } : {}) });
    time += t;
  }
  man.push({ type: 4, instruction: '', begin_shape_index: coords.length - 1, end_shape_index: coords.length - 1, length: 0, time: 0 });
  const total = G.cumDist(coords)[coords.length - 1];
  return { legs: [{ shape: G.encodePolyline(coords, 6), maneuvers: man, summary: {} }], summary: { length: total / 1000, time, has_toll: false, has_highway: true, has_ferry: false } };
}

module.exports = { P, LEGS, build, valhallaResponse, osrmResponse, densify, easyResponse, walkResponse, vtrip, MANY, manyTrips, xtrip };
