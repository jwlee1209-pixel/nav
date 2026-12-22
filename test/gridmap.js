// 시험용 작은 경로 서버(v6.2): 미터 좌표로 그린 가상의 길들 위에서 Valhalla /route 의 답을 흉내 낸다.
//  · 지점(break·through)을 가장 가까운 열린 길에 붙인다(진행 방향이 있으면 그 방향으로 갈 수 있는 길 먼저). through 는 멈추지도 돌아서지도 않는다
//  · 길 위의 유턴은 막다른 끝이 아니면 1분 벌점(실제 서버처럼 웬만하면 돌아간다)
//  · closed: 사람은 다니지만 서버는 모르는 길(차단기 안쪽 길, 지도에 없는 길) — 경로에 쓰지 않는다
// 길은 [x, y](동쪽·북쪽, m) 점들로, 만나는 곳은 같은 점을 함께 쓴다.
const F = require('./fixtures');
const G = require('./load')(['01-geo', '00-util']);

class GridMap {
  constructor({ origin = [126.9700, 37.5500], roads }) {
    this.o = origin;
    this.ky = 1 / 111195; this.kx = 1 / (111195 * Math.cos(origin[1] * Math.PI / 180));
    this.roads = roads;
    this.edges = []; this.out = new Map();
    const key = p => p[0] + ',' + p[1];
    for (const r of roads) {
      if (r.closed) continue;
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i], b = r.pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (const [p, q] of r.oneway ? [[a, b]] : [[a, b], [b, a]]) {
          const e = { id: this.edges.length, p, q, len, name: r.name, v: (r.kmh || 40) / 3.6, brg: (Math.atan2(q[0] - p[0], q[1] - p[1]) * 180 / Math.PI + 360) % 360 };
          this.edges.push(e);
          if (!this.out.has(key(p))) this.out.set(key(p), []);
          this.out.get(key(p)).push(e);
        }
      }
    }
    this.key = key;
    this.log = [];
  }
  ll(p) { return [this.o[0] + p[0] * this.kx, this.o[1] + p[1] * this.ky]; }
  xy(l) { return [(l[0] - this.o[0]) / this.kx, (l[1] - this.o[1]) / this.ky]; }
  line(pts) { return pts.map(p => this.ll(p)); }
  // 지점 → 붙을 수 있는 방향 있는 길 [{ e, t(길 위 m), d }]
  snap(l) {
    const [x, y] = this.xy([l.lon, l.lat]);
    let list = this.edges.map(e => {
      const dx = e.q[0] - e.p[0], dy = e.q[1] - e.p[1];
      const t = Math.max(0, Math.min(1, ((x - e.p[0]) * dx + (y - e.p[1]) * dy) / (e.len * e.len)));
      return { e, t: t * e.len, d: Math.hypot(x - e.p[0] - dx * t, y - e.p[1] - dy * t) };
    });
    if (l.heading != null) {
      const ok = list.filter(c => Math.abs(G.angDiff(c.e.brg, l.heading)) <= (l.heading_tolerance || 60));
      if (ok.length) list = ok;
    }
    const m = Math.min(...list.map(c => c.d));
    return list.filter(c => c.d <= m + 0.5);
  }
  // 방향 있는 길 위의 자리들 from → to 가운데 하나. through 에서 이어 갈 때는 from 이 하나뿐이라 돌아설 수 없다
  leg(from, to) {
    const best = new Map(), prev = new Map(), pq = [];
    const push = (e, cost, via) => { if (!(best.get(e.id) <= cost)) { best.set(e.id, cost); prev.set(e.id, via); pq.push([cost, e]); } };
    let ans = null;
    const done = (cost, via, f, t) => { if (!ans || cost < ans.cost) ans = { cost, via, f, t }; };
    for (const f of from) {
      for (const t of to) if (t.e === f.e && t.t >= f.t - 0.01) done((t.t - f.t) / f.e.v, null, f, t);
      const c0 = (f.e.len - f.t) / f.e.v;
      for (const n of this.out.get(this.key(f.e.q)) || []) push(n, c0 + this.turn(f.e, n), { f });
    }
    const seen = new Set();
    while (pq.length) {
      let k = 0;
      for (let i = 1; i < pq.length; i++) if (pq[i][0] < pq[k][0]) k = i;
      const [cost, e] = pq.splice(k, 1)[0];
      if (seen.has(e.id) || cost > best.get(e.id)) continue;
      if (ans && cost >= ans.cost) break;
      seen.add(e.id);
      for (const t of to) if (t.e === e) done(cost + t.t / e.v, e, null, t);
      for (const n of this.out.get(this.key(e.q)) || []) push(n, cost + e.len / e.v + this.turn(e, n), { e });
    }
    if (!ans) return null;
    const chain = [];
    let e = ans.via, f = ans.f;
    while (e) { chain.unshift(e); const v = prev.get(e.id); if (v.f) { f = v.f; e = null; } else e = v.e; }
    return { f, chain, t: ans.t };
  }
  turn(a, b) {
    const d = Math.abs(G.angDiff(a.brg, b.brg));
    if (d > 170) return (this.out.get(this.key(a.q)) || []).length <= 1 ? 5 : 60;    // 막다른 끝이 아니면 유턴은 1분
    return d > 30 ? 6 : 0;
  }
  // locations(Valhalla 요청 그대로) → trip(Valhalla 답 꼴). 길이 없으면 null
  route(locations) {
    const segs = [];                     // [시작 점, 끝 점, 이름, 속도]
    let from = this.snap(locations[0]);
    const add = (e, t0, t1) => {
      if (t1 - t0 < 0.05) return;
      const at = t => [e.p[0] + (e.q[0] - e.p[0]) * t / e.len, e.p[1] + (e.q[1] - e.p[1]) * t / e.len];
      const l = segs[segs.length - 1];
      if (l && l.name === e.name && Math.abs(G.angDiff(l.brg, e.brg)) < 1 && Math.hypot(l.b[0] - at(t0)[0], l.b[1] - at(t0)[1]) < 0.1) { l.b = at(t1); return; }
      segs.push({ a: at(t0), b: at(t1), name: e.name, brg: e.brg, kmh: e.v * 3.6 });
    };
    for (let i = 1; i < locations.length; i++) {
      const to = this.snap(locations[i]);
      const r = this.leg(from, to);
      if (!r) return null;
      if (!r.chain.length) add(r.f.e, r.f.t, r.t.t);
      else {
        add(r.f.e, r.f.t, r.f.e.len);
        r.chain.forEach((e, k) => add(e, 0, k === r.chain.length - 1 ? r.t.t : e.len));
      }
      from = locations[i].type === 'through' ? [r.t] : to;
    }
    if (!segs.length) return null;
    const pts = [segs[0].a, ...segs.map(s => s.b)];
    const types = segs.map((s, i) => {
      if (!i) return 1;
      const a = G.angDiff(segs[i - 1].brg, s.brg);
      return Math.abs(a) > 170 ? 13 : undefined;
    });
    return F.vtrip({ pts: this.line(pts), names: segs.map(s => s.name), kmh: segs.map(s => s.kmh), types });
  }
  // 요청 객체 → 응답 { status, body }
  answer(q) {
    this.log.push(q);
    if (q.locations.length > 10) return { status: 400, body: { error_code: 150, error: 'Exceeded max locations: 10' } };
    const trip = this.route(q.locations);
    return trip ? { status: 200, body: { trip } } : { status: 400, body: { error_code: 442, error: 'No path could be found for input' } };
  }
  // 단위 시험용 fetch
  fetch() {
    return async url => {
      const a = this.answer(JSON.parse(decodeURIComponent(String(url).split('json=')[1])));
      return { ok: a.status === 200, status: a.status, json: async () => a.body, text: async () => JSON.stringify(a.body) };
    };
  }
}

// ── 가상의 단지: 둘레 큰길 안에 사무동 주차장이 있고, 서버가 아는 문은 남쪽 정문뿐. 사람은 안쪽 길로 북문(차단기)을 지나다닌다 ──
//   북로(y=H) ───●북문────────┬── 큰길(북쪽으로 far m, 끝에서 동쪽 마을길)
//   서로         │ 안쪽 길     동로
//   남로(y=0) ───┴─정문────────┘
// 기록(record): 주차장 → 안쪽 길 → 북문 → 북로 → 큰길 → 마을길. 서버: 주차장 → 정문 → 남로 → 동로 → 큰길
function campus({ W = 1200, H = 900, far = 8000, inner = null, park = [600, 300], gateX = 800, ...o } = {}) {
  const inn = inner || [park, [park[0], 500], [gateX, 500], [gateX, H]];
  const roads = [
    { name: '남로', pts: [[0, 0], [park[0], 0], [W, 0]] },
    { name: '서로', pts: [[0, 0], [0, H]] },
    { name: '북로', pts: [[0, H], [gateX, H], [W, H]] },
    { name: '동로', pts: [[W, 0], [W, H]] },
    { name: '정문길', pts: [[park[0], 0], park], kmh: 20 },
    { name: '안쪽 길', pts: inn, closed: true },
    { name: '큰길', pts: [[W, H], [W, H + far]], kmh: 60 },
    { name: '마을길', pts: [[W, H + far], [W + 600, H + far]] },
  ];
  const map = new GridMap({ roads, ...o });
  const rec = [...inn, [W, H], [W, H + far], [W + 600, H + far]];
  return Object.assign(map, { park, inner: inn, rec, record: map.line(rec), home: map.ll([W + 600, H + far]), office: map.ll(park), W, H, far, gateX });
}

module.exports = { GridMap, campus };
