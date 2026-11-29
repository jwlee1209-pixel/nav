// ───────────────────────── 추천 경로 여러 가지(차량, 최대 MANY_MAX) ─────────────────────────
// 보통 찾기(추천·다른 길 2·운전 쉬운 길)를 먼저 보여 주고, 이어서 하나씩 더 찾아 서로 다른 길만 모은다.
//  ① 가 본 길: 이 앱으로 안내받으며 달린 기록(지나간 길)·즐겨찾는 경로 가운데 지금 출발지 곁에서 도착지 곁까지 간 길.
//     이미 나온 경로와 같은 길이면 표시만 하고(요청 없음), 아니면 그 길을 따라가는 경로를 찾는다(‘이 경로로 안내’와 같은 방법)
//  ② 좌우 길목(15 km 넘는 길): 출발·도착을 잇는 곧은 선에서 왼쪽·오른쪽으로 떨어진 곳의 큰길(고속도로·국도 등 primary 이상,
//     도착 쪽으로 가는 방향)을 지나는 길 — 다른 길이 모두 한쪽(예: 서쪽 고속도로들)으로만 나올 때 다른 쪽 길목(예: 경부고속도로)
//  ③ 경로 옵션: 최단거리 · 무료도로(유료도로가 나왔을 때) · 고속도로 회피(고속도로가 나왔을 때) · 고속도로 우선(5 km 넘을 때)
//  ④ 큰길 피하기: 위쪽 경로에서 오래 달리는 길의 가운데 몇 곳에 작은 네모를 두어(exclude_polygons) 그 길을 피한 길
// 공개 서버에 무리가 가지 않게 한 번에 하나씩(1.1초 간격) 찾고, 더 찾는 요청은 MORE_JOBS 번까지.
const MORE_JOBS = 10;
const PAST_R = { dest: 300, join: 800, pre: 1500 };

// ── 가 본 길 ──
// start·dest: {lat, lon}. maxLen: 이보다 긴 기록(다른 곳에 들렀다 간 길 등)은 뺀다
function pastRouteGroups(start, dest, { mode = 'car', max = 4, maxLen = Infinity } = {}) {
  const S0 = [+start.lon, +start.lat], D0 = [+dest.lon, +dest.lat];
  const direct = hav(S0, D0);
  if (!(direct >= 300)) return [];
  const walk = mode === 'walk';
  const items = [];
  const take = (track, info) => {
    if (!track || track.length < 2) return;
    if (hav(track[track.length - 1], D0) > PAST_R.dest) return;          // 도착지 곁까지 간 기록만(중간에 끝낸 주행은 빠짐)
    const cum = cumDist(track);
    const near = nearestOnLine(track, S0, 0, track.length - 1, cum);
    if (near.d > PAST_R.join) return;                                     // 지금 출발지 곁을 지나간 기록만
    const len = cum[cum.length - 1] - near.along;
    if (len < Math.max(300, direct * 0.9) || len > maxLen) return;
    items.push({ rest: [pointAt(track, cum, near.along).p, ...track.slice(near.i + 1)], len, ...info });
  };
  for (const t of store.trips) {
    if (t.sim || (t.mode === 'walk') !== walk || !t.dest || !isFinite(+t.dest.lat)) continue;
    if (hav([+t.dest.lon, +t.dest.lat], D0) > PAST_R.pre) continue;
    take(tripTrack(t), { ts: +t.ts || 0, tripId: t.id || null });
  }
  for (const r of store.froutes) {
    if ((r.mode === 'walk') !== walk || hav([r.dest.lon, r.dest.lat], D0) > PAST_R.pre) continue;
    let trk = null;
    try { trk = routeTrack(r); } catch (e) { /* 깨진 길 */ }
    take(trk, { ts: +r.ts || 0, favId: r.id, favName: r.name });
  }
  // 비슷한 길은 하나로: 몇 번 갔는지·마지막으로 간 날·즐겨찾는 경로 이름
  items.sort((a, b) => b.ts - a.ts);
  const groups = [];
  for (const it of items) {
    const g = groups.find(x => sameWay({ coords: x.rest, distance: x.len }, { coords: it.rest, distance: it.len }));
    if (g) {
      if (it.favId) { if (!g.favId) { g.favId = it.favId; g.favName = it.favName; } }
      else { g.n++; g.lastTs = Math.max(g.lastTs, it.ts); }
      continue;
    }
    groups.push({ rest: it.rest, len: it.len, n: it.favId ? 0 : 1, lastTs: it.favId ? 0 : it.ts, favId: it.favId || null, favName: it.favName || '' });
  }
  return groups.sort((a, b) => (b.favId ? 1 : 0) - (a.favId ? 1 : 0) || b.n - a.n || b.lastTs - a.lastTs).slice(0, max);
}

// 경로가 가 본 길과 같은 길이면 표시(r.past). 서로 겹치지 않는 부분이 둘 다 400 m(긴 길은 10%) 미만
function pastMatch(r, g) {
  if (!r.coords) return 0;
  const lim = Math.max(400, Math.max(r.distance, g.len) * 0.1);
  const a = overlapShare(r.coords, g.rest);
  if ((1 - a) * r.distance >= lim) return 0;
  const b = overlapShare(g.rest, r.coords);
  return (1 - b) * g.len < lim ? Math.min(a, b) : 0;
}
function tagPast(routes, groups) {
  if (!groups || !groups.length) return;
  for (const r of routes) {
    if (r.past || r._pastChecked === groups) continue;
    r._pastChecked = groups;
    let best = null, bs = 0;
    for (const g of groups) { const s = pastMatch(r, g); if (s > bs) { bs = s; best = g; } }
    if (best) r.past = best;
  }
}

// ── 좌우 길목 ──
// 곧은 선의 35% 지점(50 km 넘으면 30%·60%)에서 왼쪽·오른쪽으로 길이의 12%(3~15 km) 떨어진 곳.
// Valhalla 가 그 둘레에서 가장 가까운 큰길(primary 이상)·도착 쪽 방향(±45°) 차로에 붙여 그곳을 지나게 한다
function corridorVias(start, dest, direct) {
  const A = [+start.lon, +start.lat], B = [+dest.lon, +dest.lat];
  const b = brg(A, B), off = clamp(direct * 0.12, 3000, 15000);
  const out = [];
  for (const t of direct >= 50000 ? [0.3, 0.6] : [0.35]) {
    const mid = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
    for (const side of [-90, 90]) {
      const p = offsetPt(mid, b + side, off);
      out.push({ lon: +p[0].toFixed(6), lat: +p[1].toFixed(6), type: 'through', heading: b, tol: 45, filter: { min_road_class: 'primary' }, side: side < 0 ? 'left' : 'right', t });
    }
  }
  return out;
}
// 지나온 길을 되짚어 가는 길인가(지나는 점까지 갔다가 유턴해 돌아오는 등): 1.5 km 넘게 앞서 지난 칸(이웃 칸 포함)을
// 150 m 넘게 이어서 다시 지나면. 고가·지하로 한 번 엇갈려 지나는 것은 괜찮다
function backtracks(coords) {
  const seen = new Map();
  let run = 0, bad = false;
  eachSample(coords, 25, (lon, lat, d) => {
    if (bad) return;
    const [x, y] = cellXY(lon, lat);
    let again = false;
    for (let dx = -1; dx <= 1 && !again; dx++) for (let dy = -1; dy <= 1; dy++) { const d0 = seen.get(cellKey(x + dx, y + dy)); if (d0 != null && d - d0 > 1500) { again = true; break; } }
    run = again ? run + 1 : 0;
    if (run >= 6) bad = true;
    const k = cellKey(x, y);
    if (!seen.has(k)) seen.set(k, d);
  });
  return bad;
}

// ── 큰길 피하기 ──
// 경로에서 오래 달리는 이름 있는 길(출발·도착 곁 800 m 는 빼고, 길이의 15%·500 m 이상)
function mainRoadsOf(r, max = 2) {
  const total = r.cum ? r.cum[r.cum.length - 1] : r.distance;
  const edge = Math.min(800, total * 0.2);
  const by = new Map();
  for (const s of r.steps || []) {
    if (!s.name || !(s.span > 0)) continue;
    const a = Math.max(s.at, edge), b = Math.min(s.at + s.span, total - edge);
    if (b - a < 200) continue;
    const e = by.get(s.name) || { name: s.name, len: 0, parts: [] };
    e.len += b - a; e.parts.push([a, b]);
    by.set(s.name, e);
  }
  return [...by.values()].filter(e => e.len >= Math.max(500, total * 0.15)).sort((x, y) => y.len - x.len).slice(0, max);
}
// 그 길 위 고르게 1~4곳(2.5 km 마다 하나)에 한 변 120 m 네모 — Valhalla 는 이 네모를 지나는 길을 피한다(둘레 합 2 km 안팎)
function avoidRings(r, road, half = 60) {
  const n = clamp(Math.round(road.len / 2500), 1, 4);
  const rings = [];
  for (let k = 0; k < n; k++) {
    let want = road.len * (k + 0.5) / n;
    for (const [a, b] of road.parts) {
      if (want <= b - a) { rings.push(squareRing(pointAt(r.coords, r.cum, a + want).p, half)); break; }
      want -= b - a;
    }
  }
  return rings;
}
function squareRing(p, half) {
  const dy = half / (EARTH_R * RAD), dx = half / (EARTH_R * RAD * Math.cos(p[1] * RAD));
  const q = (x, y) => [+(p[0] + x).toFixed(6), +(p[1] + y).toFixed(6)];
  return [q(-dx, -dy), q(dx, -dy), q(dx, dy), q(-dx, dy), q(-dx, -dy)];
}
const usedOn = (r, name) => (r.steps || []).reduce((s, x) => s + (x.name === name ? x.span || 0 : 0), 0);

// ── 이어서 찾기 ──
// ctx: { pool(후보 배열, 여기에 더한다), groups(가 본 길), pts([출발, 도착]), pref, heading, signal, mode, direct(직선 거리 m),
//        find(points, opt) · along(track, opt): 경로 찾기(시험에서는 가짜로 바꾼다), count(): 지금 서로 다른 길 수,
//        top(): 지금 목록(순서대로), update(): 후보가 늘었을 때(다시 정렬·그리기), alive(): 아직 이 화면인가 }
// 돌려줌: { jobs: 보낸 요청 수, stop: 멈춘 까닭('enough'·'budget'·'done'·'error'·'aborted') }
async function collectMore(ctx) {
  const { pool, groups = [], pts, pref = 'fast', heading = null, signal = null, mode = 'car' } = ctx;
  const want = ctx.want || MANY_MAX, budget = ctx.budget || MORE_JOBS;
  const alive = () => !(signal && signal.aborted) && (!ctx.alive || ctx.alive());
  let used = 0;
  const halt = () => (!alive() ? 'aborted' : ctx.count() >= want ? 'enough' : used >= budget ? 'budget' : '');
  // 요청 하나: 성공하면 후보에 더한다. 그 조건으로 길이 없으면(400) 다음으로, 서버 오류·한도·끊김이면 그만
  const run = async fn => {
    used++;
    try {
      const routes = await fn();
      if (!alive()) return false;
      pool.push(...routes);
      tagPast(pool, groups);
      ctx.update();
      return true;
    } catch (e) {
      if (!alive()) return false;
      return !!(e.noPath || e.status === 400 || e.message === 'no-route' || e.message === 'track-done');
    }
  };
  const start = pts[0], dest = pts[pts.length - 1];
  const vias = ctx.direct >= 15000 ? corridorVias(start, dest, ctx.direct) : [];
  const jobs = [...groups.map(g => ({ g })), ...vias.map(v => ({ v })), ...['fast', 'short', 'free', 'nohwy', 'hwy'].filter(p => p !== pref).map(p => ({ p }))];
  for (const job of jobs) {
    const why = halt();
    if (why) return { jobs: used, stop: why };
    if (job.g) {
      if (pool.some(r => r.past === job.g)) continue;            // 이미 나온 길과 같은 길
      const ok = await run(async () => {
        const res = await ctx.along(job.g.rest, { start, dest, mode, heading, signal });
        const r = res.routes[0];
        Object.assign(r, { kinds: ['past'], past: job.g, followTrack: job.g.rest, followName: job.g.favName || '가 본 길' });
        return [r];
      });
      if (!ok) return { jobs: used, stop: alive() ? 'error' : 'aborted' };
      continue;
    }
    if (job.v) {
      const ok = await run(async () => {
        const res = await ctx.find([start, job.v, dest], { pref: 'fast', heading, engine: 'valhalla', noFallback: true, signal, mode });
        // 되짚어 가는 길은 버린다(지나는 점이 막다른 큰길 끝 등에 붙은 경우)
        return res.routes.filter(r => !backtracks(r.coords)).map(r => Object.assign(r, { kinds: ['alt'], side: job.v.side }));
      });
      if (!ok) return { jobs: used, stop: alive() ? 'error' : 'aborted' };
      continue;
    }
    const p = job.p;
    if ((p === 'free' && !pool.some(r => r.hasToll)) || (p === 'nohwy' && !pool.some(r => r.hasHwy)) || (p === 'hwy' && !(ctx.direct >= 5000))) continue;
    const ok = await run(async () => {
      const res = await ctx.find(pts, { pref: p, heading, engine: 'valhalla', noFallback: true, signal, mode });
      res.routes.forEach((r, k) => { r.kinds = [k ? 'alt' : p]; });
      return res.routes;
    });
    if (!ok) return { jobs: used, stop: alive() ? 'error' : 'aborted' };
  }
  // 큰길 피하기: 그때 목록의 위쪽 경로부터, 아직 피해 보지 않은 길
  const tried = new Set();
  for (;;) {
    const why = halt();
    if (why) return { jobs: used, stop: why };
    let pick = null;
    for (const r of ctx.top().slice(0, 3)) {
      const road = mainRoadsOf(r).find(x => !tried.has(x.name));
      if (road) { pick = { r, road }; break; }
    }
    if (!pick) return { jobs: used, stop: 'done' };
    tried.add(pick.road.name);
    const rings = avoidRings(pick.r, pick.road);
    const ok = await run(async () => {
      const res = await ctx.find(pts, { pref: 'fast', heading, engine: 'valhalla', noFallback: true, signal, mode, extra: { exclude_polygons: rings } });
      res.routes.forEach(r => {
        // 정말 그 길을 (거의) 안 타면 ‘○○ 피함’, 아니면 그냥 다른 길
        if (usedOn(r, pick.road.name) <= pick.road.len * 0.35) { r.kinds = ['avoid']; r.avoid = { name: pick.road.name }; } else r.kinds = ['alt'];
      });
      return res.routes;
    });
    if (!ok) return { jobs: used, stop: alive() ? 'error' : 'aborted' };
  }
}

// ── 지도 위 경로 번호 자리 ──
// 그 경로만 지나는 구간(다른 경로 곁이 아닌 곳)의 가운데를 먼저 고르고, 이미 놓은 번호와 너무 가까우면
// (모든 경로를 담는 범위 대각선의 7% — 지도는 이 범위에 맞춰 보이므로 화면에서 번호 하나 크기쯤) 그 구간 다른 곳이나 다음 후보로.
// 그 경로만 지나는 곳이 없으면 다른 경로와 가장 덜 겹치는 곳
function labelPoints(routes) {
  const cells = routes.map(r => lineCells(r.coords));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of routes) for (const p of r.coords) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const gap = hav([x0, y0], [x1, y1]) * 0.07;
  const placed = [];
  return routes.map((r, i) => {
    const cum = r.cum || cumDist(r.coords), total = cum[cum.length - 1];
    const lo = total * 0.12, hi = total * 0.88;
    const cand = [];
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const L = run[run.length - 1].d - run[0].d, mid = (run[0].d + run[run.length - 1].d) / 2;
      for (const c of run) cand.push({ p: c.p, score: -L + Math.abs(c.d - mid) * 0.5 });
      run = [];
    };
    eachSample(r.coords, 25, (lon, lat, d) => {
      if (d < lo || d > hi) return;
      const [x, y] = cellXY(lon, lat), key = cellKey(x, y);
      let shared = 0;
      for (let j = 0; j < cells.length; j++) if (j !== i && cells[j].has(key)) shared++;
      if (!shared) run.push({ p: [lon, lat], d });
      else { flush(); cand.push({ p: [lon, lat], score: shared * 1e6 + Math.abs(d - total / 2) }); }
    });
    flush();
    cand.sort((a, b) => a.score - b.score);
    const pick = cand.find(c => placed.every(q => hav(q, c.p) >= gap)) || cand[0] || { p: pointAt(r.coords, cum, total / 2).p };
    placed.push(pick.p);
    return pick.p;
  });
}
