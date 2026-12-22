// 기록한 길 그대로(v6.2) — 단지 안쪽 길처럼 지도에 막혔거나 없는 길: node test/unit-campus.js
// 가짜 경로 서버(test/gridmap.js) 위의 가상 단지·시가지. 서버는 안쪽 길을 모른다(정문으로 나가 바깥으로 도는 길만 준다)
//  ① 무작위 단지 160가지: 기록한 자리·40~230 m 떨어진 자리에서 떠나거나 단지 안에 도착 → 안쪽 길 그대로
//  ② 무작위 시가지(막힌 곳 없음) 90가지: 담을 뚫는 곧은 선이 생기지 않고, 이름 있는 서버 길로
//  ③ 우선 경로와 보통 길이 ‘같은 길’인가(sameFav): 몇 백 m 다른 길을 같은 길로 보고 버리지 않는다
//  ④ 어디로 들어설까(entryOn)·앞으로 찾기(aheadOn)·맴돈 자리 펴기(tidyPiece)
//  ⑤ 안내 엔진: 단지 안에서 조금 다른 길로 가도 다시 찾지 않음, 멀리 벗어나면 다시 찾음, 옆 줄에 세워도 도착
//  ⑥ 지나간 길 적기(recordFix): 안쪽 길로 달린 것이 곁의 바깥 길로 끌려가지 않음, 같은 길의 GPS 흔들림은 경로에 맞춤
const assert = require('assert');
const load = require('./load');
const { GridMap, campus } = require('./gridmap');
let fails = 0, n = 0;
const at = async (name, fn) => { try { const s = await fn(); n++; console.log('  ok  ', name + (s ? ' — ' + s : '')); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };
const rng = seed => { let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; return { r, U: (a, b) => a + (b - a) * r(), g: () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()) }; };
const NAMES = ['00-util', '01-geo', '02-store', '05-route', '06-phrase', '07-guide', '13b-history'];
const app = (M, extra = {}) => load(NAMES, { fetch: M ? M.fetch() : async () => { throw new Error('요청하면 안 됨'); }, AbortController, setTimeout: f => setImmediate(f), clearTimeout: () => {}, ...extra });
const ll = p => ({ lon: p[0], lat: p[1] });
// 앱이 남기는 기록처럼: 10 m 마다 4 m 흔들린 점을 4 m 허용으로 줄이고 polyline 으로
const recorded = (Z, M, line, R, sd = 4) => {
  const c = Z.cumDist(line), T = c[c.length - 1], raw = [];
  for (let d = 0; d <= T; d += 10) { const p = M.xy(Z.pointAt(line, c, d).p); raw.push(M.ll([p[0] + R.g() * sd, p[1] + R.g() * sd])); }
  return Z.decodePolyline(Z.encodePolyline(Z.simplifyLine(raw, 4), 5), 5);
};

(async () => {
  console.log('① 무작위 단지');
  const kinds = ['기록한 자리에서', '40~120 m 떨어진 자리에서', '120~230 m 떨어진 자리에서', '집 → 단지 안 도착'], st = kinds.map(() => ({ n: 0, ok: 0, req: 0, bad: [] }));
  {
    const R = rng(4242), r10 = v => Math.round(v / 10) * 10;
    for (let c = 0; c < 160; c++) {
      const W = r10(R.U(700, 1600)), H = r10(R.U(600, 1500)), px = r10(R.U(150, W - 150)), py = r10(R.U(150, H - 200)), gx = r10(R.U(100, W - 100)), my = r10(R.U(py + 40, H - 60));
      const inner = [[px, py], [px, my], [gx, my], [gx, H]].filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
      const M = campus({ W, H, park: [px, py], gateX: gx, inner, far: r10(R.U(1500, 25000)) }), Z = app(M), k = c % 4;
      let tr = recorded(Z, M, M.record, R), inn = M.line(inner), S = M.park, D = M.home;
      if (k === 1 || k === 2) { const a = R.U(0, 6.28), q = k === 1 ? R.U(40, 120) : R.U(120, 230); S = [px + Math.cos(a) * q, Math.max(20, py + Math.sin(a) * q)]; }
      S = M.ll(S);
      if (k === 3) { tr = tr.slice().reverse(); inn = inn.slice().reverse(); S = M.home; D = M.office; }
      const r = (await Z.findRoutesAlong(tr, { start: ll(S), dest: ll(D) })).routes[0];
      // 떠난 자리에서 가장 알맞은 곳(가까움 + 0.3 × 건너뜀)부터의 안쪽 길을 지나는가
      const ic = Z.cumDist(inn); let from = 0, best = Infinity;
      if (k === 1 || k === 2) for (let d = 0; d <= ic[ic.length - 1]; d += 5) { const q = Z.hav(S, Z.pointAt(inn, ic, d).p) + d * 0.3; if (q < best) { best = q; from = d; } }
      const part = Z.sliceLine(inn, ic, from, ic[ic.length - 1]), cov = Z.lineLen(part) < 30 ? 1 : Z.coverage(part, r.coords, 35).share;
      const over = r.distance / (Z.lineLen(tr) - from + (k === 1 || k === 2 ? Z.hav(S, part[0]) : 0));
      const s = st[k]; s.n++; s.req += M.log.length;
      if (cov > 0.9 && over < 1.08 && !r.steps.some(x => x.kind === 'uturn')) s.ok++; else s.bad.push(`${c}: 안쪽 길 ${(cov * 100).toFixed(0)}%, 길이 ${over.toFixed(2)}배 ${JSON.stringify(r.follow)}`);
    }
  }
  for (let k = 0; k < 4; k++) await at(`${kinds[k]}: 안쪽 길 그대로`, async () => { assert.strictEqual(st[k].ok, st[k].n, st[k].bad.slice(0, 3).join(' / ')); return `${st[k].ok}/${st[k].n}, 요청 평균 ${(st[k].req / st[k].n).toFixed(1)}번`; });

  console.log('② 막힌 곳 없는 시가지');
  await at('길 아닌 데로 잇지 않고, 기록을 따르고, 멀리 돌지 않음', async () => {
    const R = rng(77), bad = []; let cutLen = 0, all = 0, req = 0;
    for (let c = 0; c < 90; c++) {
      const B = Math.round(R.U(8, 25)) * 10, N = 14, roads = [];
      for (let i = 0; i <= N; i++) for (const v of [0, 1]) roads.push({ name: (v ? '세로' : '가로') + i, pts: Array.from({ length: N + 1 }, (_, j) => (v ? [i * B, j * B] : [j * B, i * B])), kmh: i % 4 ? 30 : 50 });
      const M = new GridMap({ roads }), Z = app(M);
      let x = 1 + Math.floor(R.U(0, 4)), y = 1 + Math.floor(R.U(0, 4)), dir = R.r() < 0.5; const P = [[x * B, y * B]];
      while (x < N - 1 || y < N - 1) { if (R.r() < 0.35) dir = !dir; if (dir && x >= N - 1) dir = false; if (!dir && y >= N - 1) dir = true; if (dir) x++; else y++; P.push([x * B, y * B]); }
      const line = M.line(P), T = Z.lineLen(line), tr = recorded(Z, M, line, R);
      let S = P[0];
      if (c % 3) for (let k = 0; k < 200; k++) { const g = Math.round(R.U(0, 8)) * B, t = R.U(0, 8 * B), q = R.r() < 0.5 ? [g, t] : [t, g]; if (Math.hypot(q[0] - P[0][0], q[1] - P[0][1]) < 250) { S = q; break; } }
      const s = M.ll(S), r = (await Z.findRoutesAlong(tr, { start: ll(s), dest: ll(line[line.length - 1]) })).routes[0];
      let off = 0; const rc = Z.cumDist(r.coords);
      for (let d = 0; d < rc[rc.length - 1]; d += 10) { const q = M.xy(Z.pointAt(r.coords, rc, d).p); off = Math.max(off, Math.min(Math.abs(q[0] - Math.round(q[0] / B) * B), Math.abs(q[1] - Math.round(q[1] / B) * B))); }
      const e = Z.nearestOnLine(tr, s), over = r.distance / (T - e.along + e.d), late = Z.coverage(Z.sliceLine(tr, Z.cumDist(tr), Math.max(300, r.follow.join * 3) + 100, Z.lineLen(tr)), r.coords).share;   // 기록에 들어서는 첫머리는 빼고
      req += M.log.length; all += T; cutLen += r.follow.cutLen || 0;
      if (off > 25 || (r.follow.share < 0.9 && late < 0.95) || over > 1.4) bad.push(`${c}: 길 밖 ${Math.round(off)} m, ${r.follow.share.toFixed(2)}·${late.toFixed(2)}, ${over.toFixed(2)}배`);
    }
    assert(bad.length <= 1, bad.slice(0, 4).join(' / '));
    assert(cutLen / all < 0.1, '이름 없는 기록한 길로 간 몫 ' + (cutLen / all * 100).toFixed(1) + '%');
    return `90가지, 이름 없는 기록한 길 ${(cutLen / all * 100).toFixed(1)}%, 요청 평균 ${(req / 90).toFixed(1)}번`;
  });

  console.log('③ 우선 경로 = 보통 길인가');
  await at('28 km 가운데 500 m 만 달라도(7% 안) 다른 길, 같은 길의 흔들림은 같은 길', async () => {
    const M = campus({ W: 700, H: 620, park: [300, 250], gateX: 420, inner: [[300, 250], [300, 400], [420, 400], [420, 620]], far: 26000 }), Z = app(M), S = ll(M.office), D = ll(M.home);
    const plain = Z.normValhalla({ ...M.route([{ ...S, type: 'break' }, { ...D, type: 'break' }]) }, 0);
    const r = (await Z.findRoutesAlong(M.record, { start: S, dest: D })).routes[0];
    assert(Z.sameWay(plain, r), '예전 잣대(7%)로는 같은 길');
    assert(!Z.sameFav(plain, r) && !Z.sameFav(r, plain), '새 잣대로는 다른 길');
    assert(Z.sameFav(plain, { ...plain }) && Z.sameFav(r, { ...r }), '같은 길은 같은 길');
    // 보통 길을 그대로 따라간 기록이면 같은 길(★ 표시만)
    const R = rng(5), r2 = (await Z.findRoutesAlong(recorded(Z, M, plain.coords, R, 5), { start: S, dest: D })).routes[0];
    assert(Z.sameFav(plain, r2) && !r2.follow.cut, JSON.stringify(r2.follow));
  });
  await at('목록 정리(rankRoutes): 우선 경로와 그 곁의 보통 길을 하나로 합치지 않는다', async () => {
    const M = campus({ W: 700, H: 620, park: [300, 250], gateX: 420, inner: [[300, 250], [300, 400], [420, 400], [420, 620]], far: 26000 }), Z = app(M), S = ll(M.office), D = ll(M.home);
    const plain = Z.normValhalla({ ...M.route([{ ...S, type: 'break' }, { ...D, type: 'break' }]) }, 0);
    const r = Object.assign((await Z.findRoutesAlong(M.record, { start: S, dest: D })).routes[0], { favReq: true, fav: { id: 'a', name: '북문', pri: true } });
    const L = Z.rankRoutes([r, plain], {});
    assert(L.routes.length === 2 && L.routes.includes(r) && L.routes.includes(plain), L.routes.map(x => Math.round(x.distance) + (x.fav ? '★' : '')).join(' '));
  });

  console.log('④ 들어설 곳·앞으로 찾기·맴돈 자리');
  await at('떠난 자리에서 바깥 길이 더 가까워도 안쪽 길부터, 달리는 중에 그 길 위면 바로 그곳', async () => {
    const M = campus({ W: 700, H: 620, park: [300, 480], gateX: 420, inner: [[300, 480], [300, 300], [420, 300], [420, 620]] }), Z = app(M), c = Z.cumDist(M.record);
    // 문 동쪽의 북쪽 주차장: 문을 나선 뒤의 북로(y=620)가 30 m, 안쪽 길이 50 m, 기록의 처음이 200 m
    const p = M.ll([470, 590]), near = Z.nearestOnLine(M.record, p, 0, M.record.length - 1, c), e = Z.entryOn(M.record, c, p, {});
    assert(near.along > 600 && e.along < 60, `가장 가까운 곳 ${Math.round(near.along)} m, 들어설 곳 ${Math.round(e.along)} m`);
    const q = M.ll([600, 622]), g = Z.entryOn(M.record, c, q, { heading: 90, plan: false, blocked: [[0, 620]] });
    assert(g.along > 700 && g.d < 5, '큰길로 나선 뒤에는 그 자리부터: ' + Math.round(g.along));
    const a = Z.aheadOn(M.record, c, M.ll([420, 450]), 0, 60);
    assert(a && Math.abs(a.along - 450) < 5, a && Math.round(a.along));
    assert(!Z.aheadOn(M.record, c, M.ll([420, 450]), 0, 60, 1), '정한 곳까지만');
  });
  await at('맴돈 자리는 펴고, 짧은 되돌이는 빼고, 멀쩡한 길은 그대로', async () => {
    const M = campus({}), Z = app(M), L = p => M.line(p);
    const road = L([[0, 0], [0, 200], [150, 200], [150, 500]]);
    assert.deepStrictEqual(JSON.stringify(Z.tidyPiece(road, { head: true, tail: true })), JSON.stringify(road));
    const jit = L([[0, 0], [0, 100], [30, 110], [28, 80], [2, 98], [0, 300]]);
    assert(Z.lineLen(Z.tidyPiece(jit)) < 310, '제자리 되돌이 ' + Math.round(Z.lineLen(Z.tidyPiece(jit))));
    const lot = L([[0, 0], [0, 300], [60, 300], [60, 350], [-50, 350], [-50, 290], [0, 330]]), t = Z.tidyPiece(lot, { tail: true });
    assert(Z.lineLen(t) < 400 && Z.hav(t[t.length - 1], lot[lot.length - 1]) < 0.1, `주차장을 돈 끝 ${Math.round(Z.lineLen(lot))} → ${Math.round(Z.lineLen(t))} m`);
  });

  console.log('⑤ 안내 엔진');
  const M5 = campus({ W: 700, H: 620, park: [300, 250], gateX: 420, inner: [[300, 250], [300, 400], [420, 400], [420, 620]], far: 3000 });
  const Z5 = app(M5), R5 = (await Z5.findRoutesAlong(M5.record, { start: ll(M5.office), dest: ll(M5.home) })).routes[0];
  // 선(미터 좌표)을 따라 1초마다 위치를 넣는다. 돌려주는 값: 일어난 일·마지막 상태
  const ride = (r, pts, { v = 5.6, acc = 8, sd = 2, seed = 9, stop = false, Z = Z5, M = M5 } = {}) => {
    const R = rng(seed), line = M.line(pts), c = Z.cumDist(line), T = c[c.length - 1], ev = [], said = [], states = [];
    const g = new Z.Guide(r, { speak: s => said.push(s), event: (name, d) => ev.push({ name, ...d }), settings: () => ({ verbosity: 'normal' }), corr: 1, factors: r.steps.map(() => 1) });
    g.intro();
    let t = 1e12;
    const put = (d, sp) => { const p = Z.pointAt(line, c, d), q = M.xy(p.p); const l = M.ll([q[0] + R.g() * sd, q[1] + R.g() * sd]); states.push({ ...g.update({ lon: l[0], lat: l[1], acc, speed: sp, heading: sp ? p.brg : null, t: t += 1000 }), true: q }); };
    for (let d = 0; d < T; d += v) put(d, v);
    for (let k = 0; k < (stop ? 6 : 1); k++) put(T, 0);
    return { ev, said, states, g };
  };
  await at('기록한 안쪽 길 그대로: 벗어남 없음, 꺾이는 곳마다 회전 안내', async () => {
    assert(R5.zones && R5.zones.length === 1 && R5.zones[0][0] < 1 && R5.zones[0][1] > 480 && R5.zones[0][1] < 560, JSON.stringify(R5.zones));
    const o = ride(R5, [...M5.inner, [700, 620], [700, 1500]]);
    assert(!o.ev.some(e => e.name === 'offroute') && o.states.every(s => s.on), o.ev.map(e => e.name).join());
    const s = o.said.join(' | ');
    assert(/우회전/.test(s) && /좌회전/.test(s) && /북로로 우회전/.test(s), s);
  });
  await at('단지 안의 다른 길(90 m 옆)로 가도 다시 찾지 않고 점선, 문을 나서면 경로 위', async () => {
    const o = ride(R5, [[300, 250], [220, 250], [220, 480], [420, 480], [420, 620], [700, 620], [700, 1200]]);
    assert(!o.ev.some(e => e.name === 'offroute'), '다시 찾음: ' + JSON.stringify(o.ev.filter(e => e.name === 'offroute')));
    const side = o.states.filter(s => s.true[0] < 230 && s.true[1] > 330 && s.true[1] < 470);
    assert(side.length > 10 && side.every(s => s.near && !s.on && s.link), side.length + '곳 가운데 점선 ' + side.filter(s => s.link).length);
    assert(o.states[o.states.length - 1].on && Math.abs(o.states[o.states.length - 1].d - (490 + 280 + 580)) < 30, Math.round(o.states[o.states.length - 1].d));
  });
  await at('반대쪽 정문으로 나가 120 m 넘게 멀어지면 다시 찾음(가지 않은 길로 치지 않음)', async () => {
    const o = ride(R5, [[300, 250], [300, 0], [700, 0]]), e = o.ev.find(x => x.name === 'offroute');
    assert(e && !e.skip, JSON.stringify(o.ev.map(x => x.name)));
    const y = M5.xy([e.lon, e.lat])[1];
    assert(y < 135 && y > 60, '다시 찾은 곳 y=' + Math.round(y));
  });
  await at('이은 곳이 아닌 보통 길에서는 예전처럼 곧 다시 찾음', async () => {
    const o = ride(R5, [...M5.inner, [700, 620], [700, 1500], [1100, 1500]], { v: 10 }), e = o.ev.find(x => x.name === 'offroute');
    assert(e && M5.xy([e.lon, e.lat])[0] < 800, e ? Math.round(M5.xy([e.lon, e.lat])[0]) : '다시 찾지 않음');
  });
  await at('단지 안 도착: 기록한 자리의 옆 줄(70 m)에 세워도 도착', async () => {
    const back = M5.record.slice().reverse(), r = (await Z5.findRoutesAlong(back, { start: ll(M5.home), dest: ll(M5.office) })).routes[0];
    const o = ride(r, [[700, 1400], [700, 620], [420, 620], [420, 400], [300, 400], [300, 330], [370, 330], [370, 260]], { stop: true });
    assert(!o.ev.some(e => e.name === 'offroute') && o.ev.some(e => e.name === 'arrive'), o.ev.map(e => e.name).join());
    // 지나쳐 달리는 중에는 도착이 아니다
    const q = ride(r, [[700, 1400], [700, 620], [420, 620], [420, 330]]);
    assert(!q.ev.some(e => e.name === 'arrive'), '아직 도착 아님');
  });

  console.log('⑥ 지나간 길 적기');
  // 앱처럼: 안내 엔진의 상태와 위치로 recordFix. 돌려주는 값: 적힌 길(미터 좌표)
  const write = (r, pts, o = {}) => {
    const n0 = { rec: { pts: [], pend: [], roads: [], liveT: 9e15 }, follow: null };
    const z = ride(r, pts, o), R = rng(o.seed || 9), line = M5.line(pts), c = Z5.cumDist(line);
    // ride 와 같은 위치를 다시 만들어 넣는다
    const g = new Z5.Guide(r, { speak: () => {}, event: () => {}, settings: () => ({ verbosity: 'normal' }), corr: 1, factors: r.steps.map(() => 1) });
    let t = 1e12;
    for (let d = 0; d < c[c.length - 1]; d += o.v || 5.6) {
      const p = Z5.pointAt(line, c, d), q = M5.xy(p.p), l = M5.ll([q[0] + R.g() * (o.sd || 2), q[1] + R.g() * (o.sd || 2)]);
      const fix = { lon: l[0], lat: l[1], acc: o.acc || 8, speed: o.v || 5.6, heading: p.brg, t: t += 1000 };
      Z5.recordFix(n0, g.update(fix), fix);
    }
    Z5.recFlush(n0.rec);
    return { pts: n0.rec.pts.map(p => M5.xy(p)), line: n0.rec.pts, z };
  };
  const plain5 = Z5.normValhalla(M5.route([{ ...ll(M5.office), type: 'break' }, { ...ll(M5.home), type: 'break' }]), 0);
  await at('나란한 바깥 길(45 m 옆)로 안내받으며 안쪽 길로 달림 → 안쪽 길로 적힘(예전에는 바깥 길로)', async () => {
    // 안내: 동로(x=700) 북쪽으로. 실제: x=655 의 안쪽 길로 나란히 y 60 → 560, 그 뒤 북로·큰길
    const real = [[600, 0], [655, 0], [655, 620], [700, 620], [700, 1500]], w = write(plain5, real), mid = w.pts.filter(p => p[1] > 80 && p[1] < 540);
    assert(mid.length > 20 && mid.every(p => Math.abs(p[0] - 655) < 12), mid.filter(p => Math.abs(p[0] - 655) >= 12).slice(0, 5).map(p => p.map(Math.round).join()).join(' ') || mid.length);
    const end = w.pts.filter(p => p[1] > 800);
    assert(end.length > 20 && end.every(p => Math.abs(p[0] - 700) < 1.5), '다시 같은 길에서는 경로에 맞춤');
  });
  await at('같은 길에서 GPS 가 25 m 흔들려도(정확도 25 m) 경로에 맞춰 적음', async () => {
    const w = write(plain5, [[300, 0], [700, 0], [700, 620], [700, 1500]], { sd: 9, acc: 25 }), far = w.pts.filter(p => Math.min(Math.abs(p[1]), Math.abs(p[0] - 700)) > 3);
    assert(w.pts.length > 100 && far.length <= 2, `${far.length}/${w.pts.length}점이 길 밖`);
  });
  console.log(fails ? `\n${fails}개 실패` : `\nunit-campus: ${n}개 통과`);
  process.exitCode = fails ? 1 : 0;
})();
