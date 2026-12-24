// ───────────────────────── 휴게소·졸음쉼터·요금소 ─────────────────────────
// 자료: 한국도로공사 전국휴게소정보표준데이터·전국졸음쉼터표준데이터·고속도로 출입시설(나들목·분기점) 위치 → FAC_DATA(07e)
//       요금소 차로 노면 유도선(하이패스 청색 …) → GL_DATA.toll(07c)
//  · 경로 위 휴게소·졸음쉼터: 고속도로 구간에서 경로선 곁(휴게소 450 m·졸음쉼터 250 m 안)에 있고 같은 노선인 것.
//    방향(v7.2): 자료의 방향 이름(‘부산’)이 가리키는 도시로 가까워지고 있는 것만(facWay). 모르면 예전처럼 — 같은 이름이 양쪽 방향에
//    다 있으면(쌍) 경로 오른쪽에 더 가까운 것, 한쪽에만 있는 것은 경로 오른쪽(진행 방향)에 있어야. v7.1 까지는 오른쪽·왼쪽만 보았는데
//    자료의 좌표는 길 한가운데나 반대쪽에 찍힌 것이 많아(실제 길로 지나 본 391곳 가운데 109곳) 반대쪽 것을 알리거나 빠뜨렸다
//  · 요금소: 고속도로에서 나가거나(출구) 들어오는(진입) 곳 둘레 나들목(같은 노선, 가장 가깝고 이웃과 헷갈리지 않는 것)의
//    자리를 경로가 지나가면(150 m 안) 그곳. 그 영업소의 차로 유도선 자료에 청색(하이패스)이 있을 때만 안내한다
//    (나들목 좌표가 요금소가 아닌 곳이면 경로가 지나가지 않아 안내하지 않는다 — 틀린 곳에서 말하지 않게)
const FAC_CELL = 0.02;
const FAC = { ready: false, all: [], ic: [], grid: new Map() };
// 자료의 방향 이름이 틀린 졸음쉼터(v7.2): 지도(OSM)에서 그 쉼터의 길이 붙어 있는 차로가 이름과 반대인 네 곳. 자리(위도)까지 같을 때만 고친다
const FAC_FIX = { '경부|지천|부산|35.922': '서울', '수도권제1순환|구리남양주|일산|37.590': '판교', '서해안|몽탄|목포|34.953': '서울', '서해안|몽탄|서울|34.946': '목포' };
const facCell = (lat, lon) => Math.floor(lat / FAC_CELL) * 100000 + Math.floor(lon / FAC_CELL);
const FAC_FLAG_KO = { F: '주유', L: 'LPG', E: '전기차 충전', M: '경정비', P: '약국', N: '수유실', B: '버스 환승' };
const FAC_NEAR = { rest: 450, sleep: 250 };
const FAC_SAY = { rest: 2000, sleep: 1000, toll: 700 };   // 이 거리 앞에서 알린다

function facLabel(f) {
  if (f.k === 'sleep') return f.name + '졸음쉼터';
  if (f.k === 'toll') return f.name + '요금소';
  return f.name + (f.type === 1 ? '화물차휴게소' : '휴게소');
}
function facInit() {
  if (FAC.ready) return true;
  if (typeof FAC_DATA === 'undefined') return false;
  const all = [];
  for (const x of FAC_DATA.rest) all.push({ k: 'rest', name: x[0], toward: x[1], route: x[2], lon: x[3], lat: x[4], type: x[5], flags: x[6] || '' });
  for (const x of FAC_DATA.sleep) all.push({ k: 'sleep', name: x[0], toward: FAC_FIX[[x[2], x[0], x[1], x[4].toFixed(3)].join('|')] || x[1], route: x[2], lon: x[3], lat: x[4], toilet: !!x[5], park: x[6] || 0 });
  all.forEach((f, i) => { f.id = f.k + i; f.label = facLabel(f); });
  for (const f of all) { const key = facCell(f.lat, f.lon); let a = FAC.grid.get(key); if (!a) FAC.grid.set(key, a = []); a.push(f); }
  FAC.all = all;
  FAC.ic = FAC_DATA.ic.map(x => ({ name: x[0], cat: x[1], route: x[2], lon: x[3], lat: x[4], fac: glFac(x[0]) }));
  FAC.ready = true;
  return true;
}
const facFlags = f => [...(f.flags || '')].map(c => FAC_FLAG_KO[c]).filter(Boolean);
const facXway = s => !!s && /고속도로|고속국도/.test(s.name || '');

// 경로의 그 거리(at)에서 달리는 단계
function facStepAt(route, at) {
  const s = route.steps;
  let lo = 0, hi = s.length - 1, k = 0;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m].at <= at) { k = m; lo = m + 1; } else hi = m - 1; }
  return s[k];
}
// 경로의 [a0, a1] 구간에서 p 에 가장 가까운 곳: { at, d }
function facProj(route, p, a0, a1) {
  const { coords, cum } = route, n = coords.length;
  if (n < 2) return null;
  const idx = v => { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= v) lo = m; else hi = m - 1; } return lo; };
  const i0 = idx(Math.max(0, a0)), i1 = Math.min(n - 1, idx(Math.max(0, a1)) + 1);
  if (i1 <= i0) return null;
  const r = nearestOnLine(coords, p, i0, i1, cum);
  return { at: r.along, d: r.d };
}

// 노선 route 의 나들목(I)·분기점(J) 가운데 loc 에서 가장 가까운 것(maxD 안, 둘째와 800 m 넘게 차이 날 때만)
function facNearestIc(route, loc, cat, maxD = 2500) {
  if (!route || !loc || !facInit()) return null;
  let best = null, d1 = Infinity, d2 = Infinity;
  for (const ic of FAC.ic) {
    if (ic.route !== route || ic.cat !== cat) continue;
    const d = hav(loc, [ic.lon, ic.lat]);
    if (d < d1) { d2 = d1; d1 = d; best = ic; } else if (d < d2) d2 = d;
  }
  if (!best || d1 > maxD || d2 - d1 < 800) return null;
  return best;
}

// 요금소 차로 유도선 자료: 그 노선·영업소, 나갈 때(out)·들어갈 때(in)(방향을 적지 않은 줄은 둘 다)
function facTollRows(route, fac, io) {
  const T = typeof GL_DATA !== 'undefined' && GL_DATA.toll;
  return T ? T.filter(x => x[0] === route && x[1] === fac && (x[2] === io || !x[2])) : [];
}
function tollsForRoute(route) {
  const steps = route.steps || [], out = [];
  for (let i = 1; i < steps.length; i++) {
    const s = steps[i], prev = steps[i - 1];
    let io = '', r = '', from = 0, to = 0;
    if (facXway(prev) && GL_KINDS.has(s.kind)) {
      // 나가기: 고속도로에서 출구·진출로 … 그 뒤 일반 도로(다른 고속도로로 가면 분기점 — 요금소 아님)
      let j = i + 1;
      while (j < steps.length && GL_KINDS.has(steps[j].kind) && steps[j].at - s.at < 3000) j++;
      if (steps[j] && facXway(steps[j])) continue;
      io = 'out'; r = glRoadAt(prev, s.loc); from = s.at; to = s.at + 3000;
    } else if (!facXway(prev) && facXway(s)) {
      // 들어가기: 일반 도로에서 고속도로로(다른 고속도로에서 분기점 진출로를 거쳐 온 것은 아님)
      let k = i - 1;
      while (k > 0 && (GL_KINDS.has(steps[k].kind) || !steps[k].name)) k--;
      if (facXway(steps[k])) continue;
      io = 'in'; r = glRoadAt(s, s.loc); from = s.at - 3000; to = s.at;
    } else continue;
    const ic = facNearestIc(r, s.loc, 'I', 3000);
    if (!ic) continue;
    const rows = facTollRows(r, ic.fac, io);
    if (!rows.length) continue;
    const pr = facProj(route, [ic.lon, ic.lat], from, to);
    if (!pr || pr.d > 150) continue;
    const cs = rows.map(x => x[3] + '·' + x[4]).join('·');
    out.push({ k: 'toll', id: `toll-${ic.fac}-${io}-${Math.round(pr.at)}`, name: ic.fac, label: ic.fac + '요금소', route: r, io, at: pr.at, exitAt: io === 'out' ? s.at : 0,
      blue: /파랑/.test(cs), orange: /주황/.test(cs), lon: ic.lon, lat: ic.lat });
  }
  return out;
}

// 선분마다 고속도로인지(1·0)
function xwayMask(route) {
  const n = route.coords.length, steps = route.steps || [], xw = new Uint8Array(n);
  for (let k = 0; k < steps.length; k++) {
    if (!facXway(steps[k])) continue;
    const a = steps[k].idx, b = k + 1 < steps.length ? steps[k + 1].idx : n - 1;
    for (let i = a; i < b; i++) xw[i] = 1;
  }
  return xw;
}
// 그 시설의 방향으로 달리고 있나: 1 그쪽, -1 반대쪽, 0 모름. 같은 고속도로를 달리는 구간에서 시설 앞뒤 8 km 의 두 자리를 견준다
function facWay(route, f, at) {
  if (f.toward === '양방향') return 1;
  const s = route.steps, r = glRoadAt(facStepAt(route, at), [f.lon, f.lat]), same = k => k >= 0 && k < s.length && facXway(s[k]) && glRoadAt(s[k], [f.lon, f.lat]) === r;
  let i = s.indexOf(facStepAt(route, at)), j = i + 1;
  while (same(i - 1)) i--;
  while (same(j)) j++;
  const p = d => pointAt(route.coords, route.cum, d).p;
  return glHead(f.route, f.toward, p(Math.max(s[i].at, at - GL_BACK)), p(Math.min(j < s.length ? s[j].at : Infinity, at + GL_BACK)));
}
// 경로 위 휴게소·졸음쉼터·요금소(가까운 차례)
function facsForRoute(route) {
  if (!route || !route.coords || !route.steps || route.mode === 'walk' || !facInit()) return [];
  const { coords, cum } = route, xw = xwayMask(route);      // 고속도로 단계의 선분만 본다
  const best = new Map(), M = 0.0055;
  for (let i = 0; i < coords.length - 1; i++) {
    if (!xw[i]) continue;
    const a = coords[i], b = coords[i + 1], L = cum[i + 1] - cum[i];
    if (L <= 0) continue;
    const la0 = Math.min(a[1], b[1]) - M, la1 = Math.max(a[1], b[1]) + M, lo0 = Math.min(a[0], b[0]) - M * 1.25, lo1 = Math.max(a[0], b[0]) + M * 1.25;
    for (let cy = Math.floor(la0 / FAC_CELL); cy <= Math.floor(la1 / FAC_CELL); cy++) {
      for (let cx = Math.floor(lo0 / FAC_CELL); cx <= Math.floor(lo1 / FAC_CELL); cx++) {
        const arr = FAC.grid.get(cy * 100000 + cx);
        if (!arr) continue;
        for (const f of arr) {
          if (f.lat < la0 || f.lat > la1 || f.lon < lo0 || f.lon > lo1) continue;
          const p = [f.lon, f.lat], pr = projSeg(p, a, b);
          if (pr.d > FAC_NEAR[f.k]) continue;
          const cur = best.get(f.id);
          if (!cur || pr.d < cur.d) best.set(f.id, { f, at: cum[i] + pr.t * L, d: pr.d, off: pr.d * sideOfLine(p, a, b) });
        }
      }
    }
  }
  // 같은 노선만(경로 바로 곁 120 m 안은 노선 이름이 달라도 — 자료와 지도의 노선 이름이 다를 수 있다), 같은 이름끼리 묶어 방향 가리기
  const groups = new Map();
  for (const c of best.values()) {
    const r = glRoadAt(facStepAt(route, c.at), [c.f.lon, c.f.lat]);
    if (r !== c.f.route && c.d > 120) continue;
    const key = c.f.k + '|' + c.f.name + '|' + c.f.route;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  const out = [];
  for (const all of groups.values()) {
    for (const c of all) c.way = facWay(route, c.f, c.at);
    const mine = all.filter(c => c.way > 0), g = mine.length ? mine : all.filter(c => c.way === 0);
    if (!g.length) continue;                                          // 반대 방향 것뿐
    g.sort((x, y) => y.off - x.off);
    // 방향이 분명하거나(쌍의 다른 하나가 반대쪽이어도), 모르면 예전처럼: 쌍이거나 경로 오른쪽
    const c = g[0], sure = mine.length || all.some(x => x.way < 0), pair = g.length >= 2 && g[1].f.toward !== c.f.toward;
    if (!(sure || pair || c.off >= 8)) continue;
    out.push({ ...c.f, at: c.at, off: Math.round(c.off) });
  }
  out.push(...tollsForRoute(route));
  return out.sort((a, b) => a.at - b.at);
}

// 안내 중 알림: 휴게소 2 km·졸음쉼터 1 km 앞, 요금소는 ‘잠시 후’(출구로 나간 뒤 700 m 안). 화면에는 다음 휴게소
function tollPhrase(f, mode) {
  const base = `잠시 후 ${f.label}입니다`;
  if (!f.blue || mode === 'off') return base;
  return mode === 'cash' ? `${base}. 파란색 유도선은 하이패스 차로입니다. 일반 차로를 이용하세요` : `${base}. 하이패스는 파란색 유도선을 따라 가세요`;
}
class FacGuide {
  constructor(list, o) { this.l = list || []; this.o = o || {}; this.k = 0; this.said = new Set(); }
  say(t) { if (this.o.speak) this.o.speak(t); }
  update(d, v) {
    const set = this.o.settings ? this.o.settings() : {};
    while (this.k < this.l.length && this.l[this.k].at < d - 30) this.k++;
    const lead = Math.max(v || 0, 3) * 2;
    for (let i = this.k; i < this.l.length; i++) {
      const f = this.l[i], dist = f.at - d;
      if (dist > 2600) break;
      if (this.said.has(f.id) || dist > FAC_SAY[f.k] + lead) continue;
      if (f.k === 'toll') {
        const mode = set.tollGuide || 'hipass';
        if (mode === 'off') { this.said.add(f.id); continue; }
        if (f.io === 'out' && d < f.exitAt + 10) continue;          // 출구를 지난 뒤에(출구 안내와 겹치지 않게)
        this.said.add(f.id);
        if (dist >= 60) this.say(tollPhrase(f, mode));
      } else {
        this.said.add(f.id);
        if (set.restVoice === false || dist < FAC_SAY[f.k] * 0.3) continue;   // 너무 가까우면(경로가 바로 곁에서 시작) 말하지 않는다
        const st = FAC_SAY[f.k];
        this.say(`${distWords(dist > st * 0.9 ? st : dist)} 앞 ${josa(f.label, '이/가')} 있습니다`);   // 단계 거리 가까이면 ‘2킬로미터’처럼 딱 떨어지게
      }
    }
    let rest = null, sleep = null;
    for (let i = this.k; i < this.l.length && !(rest && sleep); i++) {
      const f = this.l[i];
      if (!rest && f.k === 'rest') rest = { f, dist: f.at - d };
      if (!sleep && f.k === 'sleep') sleep = { f, dist: f.at - d };
    }
    return { rest, sleep };
  }
  // 앞으로 지날 휴게소·졸음쉼터(목록 화면)
  ahead(d, n = 8) { return this.l.slice(this.k).filter(f => f.k !== 'toll' && f.at > d).slice(0, n); }
}
