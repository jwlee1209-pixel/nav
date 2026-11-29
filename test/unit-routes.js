// 추천 경로 여러 가지(최대 10) 계산 시험: node test/unit-routes.js
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const X = load(['00-util', '01-geo', '02-store', '05-route', '05b-more', '06-phrase']);
let fails = 0, n = 0;
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };
const ta = async (name, fn) => { try { await fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.stack.split('\n').slice(0, 3).join(' / ')); } };
const P = F.P;
const TS = new Date('2026-11-24T14:00:00+09:00').getTime();
const TRIPS = F.manyTrips();
const T = {}; TRIPS.forEach(o => { T[o.key] = o; });
// 가짜 경로 객체(경로 엔진 결과처럼). key 를 id 로
const R = (key, kinds = [key]) => { const r = X.normValhalla(T[key].trip, 0); r.id = key; r.kinds = kinds; return r; };
const enc = c => X.encodePolyline(c, 5);

(async () => {
  console.log('겹침·같은 길');
  const a = T.main.coords;
  t('같은 선은 100% 겹침', () => assert.strictEqual(X.overlapShare(a, a), 1));
  t('130 m 떨어진 나란한 길은 겹치지 않음', () => {
    const r4 = T.row4.coords, r3 = T.row3.coords;
    const s = X.overlapShare(r4, r3);
    assert(s < 0.35, s);     // 출발 세종대로·도착 대학로만 같다
  });
  t('절반만 같은 길: 약 절반', () => {
    const half = a.slice(0, Math.floor(a.length / 2));
    const s = X.overlapShare(a, half);
    assert(s > 0.4 && s < 0.6, s);
  });
  t('같은 모양 경로(시간·거리만 다른 대안)는 같은 길', () => {
    const m = R('main'), copy = R('main'); copy.id = 'copy'; copy.distance *= 1.04; copy.duration *= 1.2;
    assert(X.sameWay(m, copy));
  });
  t('서로 다른 가짜 길 12개는 모두 다른 길', () => {
    const keys = Object.keys(T).filter(k => k !== 'past');
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) assert(!X.sameWay(R(keys[i]), R(keys[j])), keys[i] + '=' + keys[j]);
  });
  t('작은 차이(300 m 미만)는 같은 길', () => {
    const m = R('main');
    const c = m.coords.slice(); const k = Math.floor(c.length * 0.4);
    for (let i = k; i < k + 4; i++) c[i] = [c[i][0] + 0.0012, c[i][1]];   // 120 m 남짓 옆으로
    const d = Object.assign(R('main'), { coords: c, id: 'detour' });
    assert(X.sameWay(m, d));
  });

  console.log('정리·표시(최대 10)');
  const all = ['main', 'hwy', 'euljiro', 'easy', 'short', 'row4', 'row3', 'row2', 'zig', 'row6', 'row9', 'row10'].map(k => R(k, k === 'easy' ? ['easy'] : k === 'main' ? ['base'] : ['alt']));
  all.find(r => r.id === 'easy').easyReq = true;
  let rk = X.rankRoutes(all, { max: 10, ts: TS });
  t('10개까지, 추천 먼저 그다음 빠른 차례', () => {
    assert.strictEqual(rk.routes.length, 10);
    assert.strictEqual(rk.routes[0].id, 'easy');
    const durs = rk.routes.slice(1).map(r => r.p.dur);
    assert(durs.every((d, i) => !i || d >= durs[i - 1]), durs.join());
    assert.strictEqual(rk.info.count, 12);
  });
  t('표시: 추천·쉬움 / 가장 빠름 / 최단거리', () => {
    const tg = id => rk.routes.find(r => r.id === id).tags.join();
    assert.strictEqual(tg('easy'), 'rec,easy'); assert.strictEqual(tg('main'), 'fast'); assert.strictEqual(tg('short'), 'short');
  });
  t('3개(보통)는 예전 그대로', () => {
    const r3 = X.rankRoutes(all.slice(0, 4), { ts: TS });
    assert.strictEqual(r3.routes.length, 3);
    assert.strictEqual(r3.routes.map(r => r.id).join(), 'easy,main,hwy');
  });
  t('다른 길 가운데 너무 느린 길(40%+5분 넘게)은 뺌, 경로 옵션은 둠', () => {
    const slow = R('row10', ['alt']); slow.id = 'slow-alt'; slow.duration = 286 * 1.4 + 400; slow.coords = slow.coords.map(p => [p[0], p[1] + 0.0004]);
    const slowOpt = R('row9', ['short']); slowOpt.id = 'slow-opt'; slowOpt.duration = 286 * 1.4 + 400;
    const r = X.rankRoutes([R('main', ['base']), slow, slowOpt], { max: 10, ts: TS });
    assert.strictEqual(r.routes.map(x => x.id).join(), 'main,slow-opt');
  });
  t('유료·고속도로가 가장 빠르면 무료도로·고속도로 회피 표시', () => {
    const fastHwy = R('hwy', ['base']); fastHwy.duration = 200;
    const r = X.rankRoutes([fastHwy, R('main', ['alt']), R('euljiro', ['alt'])], { max: 10, ts: TS, easyPrefer: false });
    assert.strictEqual(r.routes[0].id, 'hwy');
    assert.strictEqual(r.routes[1].tags.join(), 'free,nohwy');
  });
  t('같은 길은 하나로 합치며 가 본 길 표시를 이어받음(피함 표시는 안 받음)', () => {
    const m = R('main', ['base']), dup = R('main', ['past']); dup.id = 'dup'; dup.past = { n: 3 }; dup.avoid = { name: 'X로' };
    const r = X.rankRoutes([m, dup], { max: 10, ts: TS });
    assert.strictEqual(r.routes.length, 1);
    assert(r.routes[0].past && r.routes[0].past.n === 3 && !r.routes[0].avoid);
    assert.strictEqual(r.routes[0].tags.join(), 'rec,fast,past');
  });
  t('가 본 길은 느려도 목록에 넣음', () => {
    const past = R('row10', ['past']); past.id = 'past-slow'; past.past = { n: 1 };
    const r = X.rankRoutes([...all, past], { max: 10, ts: TS });
    const p = r.routes.find(x => x.past);
    assert(p && p.id === 'row10' && p.tags.includes('past'), r.routes.map(x => x.id).join());   // 같은 모양이라 앞의 row10 에 합쳐짐
    assert(!r.routes.some(x => x.id === 'row9'), '가장 느린 다른 길이 자리를 내줌');
    assert(r.routes.some(x => x.id === 'main') && r.routes[0].id === 'easy');
  });

  console.log('가 본 길');
  const G = { lat: P.G[1], lon: P.G[0] }, A = { lat: P.A[1], lon: P.A[0] };
  const trip = (id, key, ago, extra = {}) => ({ id, ts: TS - ago * 86400000, pred: 300, act: 330, dist: T[key].len, len: T[key].len, arrived: true, mode: 'car', dest: { name: '대학로', ...G }, from: { name: '집', ...A }, roads: [], ...extra });
  X.store.trips = [trip('t1', 'row6', 9), trip('t2', 'row6', 2), trip('t3', 'easy', 5), trip('t4', 'row9', 1), trip('w1', 'row4', 3, { mode: 'walk' }), trip('s1', 'row3', 3, { sim: true })];
  // 중간에 끝낸 주행(지나간 길이 도착지 1 km 앞에서 끝남)과 다른 곳에 들렀다 간 먼 길
  const cut = T.row2.coords.slice(0, Math.floor(T.row2.coords.length * 0.5));
  X.store.trips.push(trip('t5', 'row2', 4, { arrived: false }));
  const loop = [P.A, [P.A[0], 37.590], [P.G[0], 37.590], P.G];
  X.store.trips.push(trip('t6', 'row10', 6));
  X.setTracks({ t1: enc(T.row6.coords), t2: enc(T.row6.coords), t3: enc(T.easy.coords), t4: enc(T.row9.coords), w1: enc(T.row4.coords), s1: enc(T.row3.coords), t5: enc(cut),
    t6: enc(loop.flatMap((p, i) => (i ? F.densify(loop[i - 1], p).slice(1) : [p]))) });
  X.store.froutes = [X.cleanRoute({ id: 'f1', name: '단골길', from: { name: '집', ...A }, dest: { name: '대학로', ...G }, track: enc(T.past.coords), len: T.past.len, roads: [], mode: 'car', ts: TS - 20 * 86400000 })];
  const groups = X.pastRouteGroups(A, G, { maxLen: 3176 * 1.6 + 2000 });
  t('묶음: 즐겨찾는 경로 먼저, 그다음 많이 간 길', () => {
    assert.strictEqual(groups.length, 4, groups.length);
    assert.strictEqual(groups[0].favName, '단골길');
    assert.strictEqual(groups[1].n, 2);
    assert.strictEqual(groups[1].lastTs, TS - 2 * 86400000);
  });
  t('빼는 기록: 도보·모의 주행·중간에 끝낸 주행·멀리 돌아간 길', () => {
    const lens = groups.map(g => Math.round(g.len));
    assert(!groups.some(g => Math.abs(g.len - X.lineLen(cut)) < 30), lens.join());
    assert(groups.every(g => g.len < 3176 * 1.6 + 2000), lens.join());
    assert(!groups.some(g => X.overlapShare(g.rest, T.row4.coords) > 0.9), '도보 기록');
    assert(!groups.some(g => X.overlapShare(g.rest, T.row3.coords) > 0.9), '모의 주행');
  });
  t('출발지가 기록과 멀면(800 m 넘게) 없음', () => assert.strictEqual(X.pastRouteGroups({ lat: 37.5600, lon: 126.9600 }, G).length, 0));
  t('도착지가 다르면 없음', () => assert.strictEqual(X.pastRouteGroups(A, { lat: 37.5800, lon: 126.9700 }).length, 0));
  t('기록 가운데서 출발해도 그 뒤만 씀', () => {
    const mid = X.pointAt(T.row6.coords, X.cumDist(T.row6.coords), 1500).p;
    const g = X.pastRouteGroups({ lat: mid[1], lon: mid[0] }, G).find(x => x.n === 2);
    assert(g && Math.abs(g.len - (T.row6.len - 1500)) < 30, g && g.len);
  });
  t('경로가 가 본 길과 같으면 표시', () => {
    const rs = [R('easy'), R('main'), R('row6')];
    X.tagPast(rs, groups);
    assert(rs[0].past && rs[0].past.n === 1, '쉬운 길');
    assert(!rs[1].past, '처음 길');
    assert(rs[2].past && rs[2].past.n === 2, '두 번 간 길');
  });

  console.log('큰길 피하기');
  const easyR = R('easy');
  const roads = X.mainRoadsOf(easyR);
  t('오래 달리는 길: 율곡로(출발·도착 곁 빼고)', () => assert.strictEqual(roads.map(x => x.name).join(), '율곡로'));
  t('피할 네모: 그 길 위, 한 변 약 120 m, 출발·도착에서 멀리', () => {
    const rings = X.avoidRings(easyR, roads[0]);
    assert.strictEqual(rings.length, 1);
    const ring = rings[0];
    assert.strictEqual(ring.length, 5);
    const side = X.hav(ring[0], ring[1]);
    assert(Math.abs(side - 120) < 3, side);
    const c = [(ring[0][0] + ring[2][0]) / 2, (ring[0][1] + ring[2][1]) / 2];
    assert(X.nearestOnLine(easyR.coords, c).d < 2);
    assert(X.hav(c, P.A) > 600 && X.hav(c, P.G) > 600);
  });
  t('긴 길은 네모 여러 개(2.5 km 마다, 4개까지)', () => {
    const road = { name: '긴길', len: 9000, parts: [[1000, 10000]] };
    const long = { coords: [[127.0, 37.5], [127.13, 37.5]], cum: X.cumDist([[127.0, 37.5], [127.13, 37.5]]) };
    const rings = X.avoidRings(long, road);
    assert.strictEqual(rings.length, 4);
    const per = rings.reduce((s, r) => s + X.lineLen(r), 0);
    assert(per < 2500, per);   // 공개 서버 한도(둘레 합 10 km) 안
  });

  console.log('이어서 찾기');
  // 가짜 경로 찾기: 요청 종류마다 정해 둔 길을 돌려준다
  const fake = (plan) => {
    const calls = [];
    return {
      calls,
      find: async (pts, o) => {
        const k = o.extra ? 'avoid' : o.pref;
        calls.push(k);
        const v = plan[k];
        if (v instanceof Error) throw v;
        return { engine: 'valhalla', routes: (v || []).map(key => R(key, [])) };
      },
      along: async (track) => { calls.push('along'); const k = TRIPS.slice().sort((x, y) => X.overlapShare(track, y.coords) - X.overlapShare(track, x.coords))[0].key; return { engine: 'valhalla', routes: [R(k, [])] }; },
    };
  };
  const ctxOf = (pool, f, extra = {}) => {
    const st = { routes: [], info: null, updates: 0 };
    const update = () => { st.updates++; const r = X.rankRoutes(pool, { max: 10, ts: TS }); st.routes = r.routes; st.info = r.info; pool.splice(0, pool.length, ...r.all); };
    update();
    return { st, ctx: { pool, groups: extra.groups || [], pts: [A, G], pref: 'fast', direct: X.hav(P.A, P.G), find: f.find, along: f.along, count: () => st.info.count, top: () => st.routes, update, ...extra } };
  };
  await ta('가 본 길 → 경로 옵션 → 피하기 차례, 10개면 멈춤', async () => {
    const f = fake({ short: ['short', 'row4', 'row3'], free: ['main'], nohwy: ['main'], avoid: ['row2'] });
    const pool = [R('easy', ['easy']), R('main', ['base']), R('hwy', ['alt']), R('euljiro', ['alt'])];
    pool[0].easyReq = true;
    const { st, ctx } = ctxOf(pool, f, { groups });
    X.tagPast(pool, groups);
    const res = await X.collectMore(ctx);
    assert.strictEqual(f.calls.join(), 'along,along,along,short', f.calls.join());   // 쉬운 길은 이미 가 본 길(요청 없음)
    assert.strictEqual(res.stop, 'enough');
    assert.strictEqual(st.routes.length, 10);
    const fav = st.routes.find(r => r.past && r.past.favName === '단골길');
    assert(fav && fav.followTrack && fav.followName === '단골길');
  });
  await ta('기록 없으면 옵션 → 피하기, 새로 나온 길에만 ‘피함’', async () => {
    const f = fake({ short: ['short'], free: ['main', 'euljiro'], nohwy: ['main'], avoid: ['row2', 'main'] });
    const pool = [R('easy', ['easy']), R('main', ['base']), R('hwy', ['alt']), R('euljiro', ['alt'])];
    pool[0].easyReq = true;
    const { st, ctx } = ctxOf(pool, f);
    const res = await X.collectMore(ctx);
    assert.strictEqual(f.calls.slice(0, 3).join(), 'short,free,nohwy', f.calls.join());   // 고속도로 우선은 5 km 넘을 때만
    assert(f.calls.filter(k => k === 'avoid').length >= 1);
    assert.strictEqual(res.stop, 'done');
    const r2 = st.routes.find(r => r.id === 'row2');
    assert(r2 && r2.avoid && r2.tags.includes('avoid'), r2 && r2.tags.join());
    assert(!st.routes.find(r => r.id === 'main').tags.includes('avoid'));
  });
  await ta('유료·고속도로가 없으면 무료도로·고속도로 회피 요청 안 함', async () => {
    const f = fake({ short: ['short'] });
    const pool = [R('main', ['base']), R('euljiro', ['alt'])];
    const { ctx } = ctxOf(pool, f);
    await X.collectMore(ctx);
    assert(!f.calls.includes('free') && !f.calls.includes('nohwy'), f.calls.join());
  });
  await ta('길이 없음(400)은 다음으로, 서버 오류는 그만', async () => {
    const no = Object.assign(new Error('route-failed'), { noPath: true });
    const down = Object.assign(new Error('route-failed'), { noPath: false });
    let f = fake({ short: no, free: ['row2'] });
    let { ctx } = ctxOf([R('main', ['base']), R('hwy', ['alt'])], f);
    let res = await X.collectMore(ctx);
    assert(f.calls.includes('free'), f.calls.join());
    f = fake({ short: down, free: ['row2'] });
    ({ ctx } = ctxOf([R('main', ['base']), R('hwy', ['alt'])], f));
    res = await X.collectMore(ctx);
    assert.strictEqual(res.stop, 'error'); assert.strictEqual(f.calls.join(), 'short');
  });
  await ta('요청 수 한도·그만두기', async () => {
    const f = fake({});
    let { ctx } = ctxOf([R('main', ['base']), R('hwy', ['alt'])], f, { budget: 2 });
    let res = await X.collectMore(ctx);
    assert.strictEqual(res.jobs, 2); assert.strictEqual(res.stop, 'budget');
    const ac = new AbortController(); ac.abort();
    ({ ctx } = ctxOf([R('main', ['base'])], f, { signal: ac.signal }));
    res = await X.collectMore(ctx);
    assert.strictEqual(res.stop, 'aborted');
  });

  console.log('좌우 길목·되짚는 길');
  const SL = { lat: 37.4700, lon: 126.9300 }, IJ = { lat: 36.9100, lon: 127.2150 };   // 신림 → 입장(대략)
  const dIJ = X.hav([SL.lon, SL.lat], [IJ.lon, IJ.lat]);
  const cv = X.corridorVias(SL, IJ, dIJ);
  t('긴 길(50 km 넘음): 30%·60% 지점의 왼쪽·오른쪽 4곳, 큰길·도착 쪽 방향', () => {
    assert.strictEqual(cv.length, 4);
    const b = X.brg([SL.lon, SL.lat], [IJ.lon, IJ.lat]);
    for (const v of cv) {
      assert.strictEqual(v.type, 'through'); assert.strictEqual(v.filter.min_road_class, 'primary'); assert.strictEqual(v.tol, 45);
      assert(Math.abs(v.heading - b) < 1e-9);
      const mid = [SL.lon + (IJ.lon - SL.lon) * v.t, SL.lat + (IJ.lat - SL.lat) * v.t];
      const off = X.hav(mid, [v.lon, v.lat]);
      assert(Math.abs(off - dIJ * 0.12) < 50, off);
    }
    const east = cv.filter(v => v.side === 'left');      // 남남동으로 가므로 왼쪽 = 동쪽
    assert(east.every(v => v.lon > SL.lon + (IJ.lon - SL.lon) * v.t), '왼쪽은 동쪽');
  });
  t('짧은 길(15~50 km): 35% 지점 왼쪽·오른쪽 2곳, 최소 3 km', () => {
    const B = { lat: 37.40, lon: 126.98 };
    const d = X.hav([SL.lon, SL.lat], [B.lon, B.lat]);
    const v2 = X.corridorVias(SL, B, d);
    assert.strictEqual(v2.length, 2);
    const mid = [SL.lon + (B.lon - SL.lon) * 0.35, SL.lat + (B.lat - SL.lat) * 0.35];
    assert(Math.abs(X.hav(mid, [v2[0].lon, v2[0].lat]) - 3000) < 30);
  });
  t('되짚는 길 가려내기', () => {
    assert(!X.backtracks(T.main.coords), '보통 길');
    const there = F.densify([127.0, 37.5], [127.0, 37.53]), back = F.densify([127.0002, 37.53], [127.0002, 37.51]), east = F.densify([127.0002, 37.51], [127.03, 37.51]);
    assert(X.backtracks([...there, ...back, ...east]), '갔다가 되돌아오는 길');
    const cross = [...F.densify([127.0, 37.5], [127.0, 37.53]), ...F.densify([127.0, 37.53], [127.02, 37.53]), ...F.densify([127.02, 37.53], [127.02, 37.515]), ...F.densify([127.02, 37.515], [126.98, 37.515])];
    assert(!X.backtracks(cross), '한 번 엇갈려 지나는 길');
  });
  await ta('이어서 찾기: 15 km 넘으면 가 본 길 다음에 좌우 길목, 되짚는 길은 버림', async () => {
    const calls = [];
    const bad = R('row4', []); bad.coords = [...F.densify([127.0, 37.5], [127.0, 37.53]), ...F.densify([127.0002, 37.53], [127.0002, 37.51])];
    const find = async (pts, o) => {
      calls.push(pts.length === 3 ? 'via:' + pts[1].side : o.pref);
      if (pts.length === 3) return { routes: [pts[1].side === 'left' ? R('row6', []) : bad] };
      return { routes: [] };
    };
    const pool = [R('main', ['base'])];
    const st2 = { info: null, routes: [] };
    const update = () => { const r = X.rankRoutes(pool, { max: 10, ts: TS }); st2.routes = r.routes; st2.info = r.info; pool.splice(0, pool.length, ...r.all); };
    update();
    const res = await X.collectMore({ pool, groups: [], pts: [SL, IJ], pref: 'fast', direct: dIJ, find, along: async () => ({ routes: [] }), count: () => st2.info.count, top: () => st2.routes, update });
    assert.strictEqual(calls.slice(0, 4).join(), 'via:left,via:right,via:left,via:right', calls.join());
    assert(st2.routes.some(r => r.id === 'row6'), '왼쪽 길목 길');
    assert(!st2.routes.some(r => r.id === 'row4'), '되짚는 길은 버림');
    assert(res.jobs >= 4);
  });

  console.log('손으로 고른 곳을 지나는 길');
  t('느려도 목록에 넣고 ‘○○ 지나감’ 표시', () => {
    const via = R('row10', ['via']); via.via = { name: '돈화문로' }; via.duration = 286 * 2 + 600;
    const r = X.rankRoutes([...all, via], { max: 10, ts: TS });
    const v = r.routes.find(x => x.via);
    assert(v && v.id === 'row10' && v.tags.includes('via'), r.routes.map(x => x.id + ':' + x.tags).join(' '));
  });
  t('이미 있는 길과 같으면 그 길에 표시', () => {
    const via = R('main', ['via']); via.id = 'via-main'; via.via = { name: '율곡로' };
    const r = X.rankRoutes([R('main', ['base']), R('hwy', ['alt']), via], { max: 10, ts: TS });
    assert.strictEqual(r.routes.length, 2);
    const m = r.routes.find(x => x.id === 'main');
    assert(m.via && m.via.name === '율곡로' && m.tags.includes('via'));
  });

  console.log('지도 번호 자리');
  t('번호는 그 경로만 지나는 곳에', () => {
    const rs = [R('main'), R('easy'), R('row4'), R('euljiro')];
    const pts = X.labelPoints(rs);
    rs.forEach((r, i) => {
      assert(X.nearestOnLine(r.coords, pts[i]).d < 2, '경로 위');
      rs.forEach((o, j) => { if (j !== i) assert(X.nearestOnLine(o.coords, pts[i]).d > 25, `${r.id} 번호가 ${o.id} 곁`); });
    });
  });

  t('번호끼리 떨어뜨림(10개)', () => {
    const rs = ['easy', 'main', 'hwy', 'euljiro', 'row3', 'short', 'row4', 'row6', 'past', 'row9'].map(k => R(k));
    const pts = X.labelPoints(rs);
    rs.forEach((r, i) => assert(X.nearestOnLine(r.coords, pts[i]).d < 2, r.id + ' 경로 위'));
    let min = Infinity;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) min = Math.min(min, X.hav(pts[i], pts[j]));
    assert(min > 120, Math.round(min));
  });
  console.log(fails ? `\n${fails}개 실패` : `\nunit-routes: ${n}개 통과`);
  process.exit(fails ? 1 : 0);
})();
