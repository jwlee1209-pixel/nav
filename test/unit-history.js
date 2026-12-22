// 주행 기록·기록한 길 따라가기 계산 시험: node test/unit-history.js
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const X = load(['00-util', '01-geo', '02-store', '05-route', '13b-history']);
let fails = 0, n = 0;
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };

console.log('선 줄이기·가까운 곳·겹침');
const L = [[127.000, 37.500], [127.010, 37.500], [127.010, 37.510]];   // ㄱ 자(동쪽 880 m → 북쪽 1.1 km)
const dense = [];
for (let i = 0; i < L.length - 1; i++) for (let k = 0; k < 50; k++) {
  const a = L[i], b = L[i + 1], f = k / 50;
  dense.push([a[0] + (b[0] - a[0]) * f + (k % 2 ? 0.000015 : -0.000015), a[1] + (b[1] - a[1]) * f]);   // ±1.3 m 흔들림
}
dense.push(L[2]);
t('Douglas–Peucker: 꺾인 곳만 남김', () => {
  const s = X.simplifyLine(dense, 5);
  assert.strictEqual(s.length, 3, s.length);
  assert(X.hav(s[1], L[1]) < 30, X.hav(s[1], L[1]));
});
t('줄여도 길이는 거의 같음', () => assert(Math.abs(X.lineLen(X.simplifyLine(dense, 5)) - X.lineLen(L)) < 5));
t('선 위 가장 가까운 곳', () => {
  const r = X.nearestOnLine(L, [127.005, 37.5003]);
  assert(Math.abs(r.d - 33) < 2, r.d);
  assert(Math.abs(r.along - X.hav(L[0], [127.005, 37.5])) < 2, r.along);
  assert.strictEqual(r.i, 0);
});
t('겹침: 같은 길 100%, 벗어난 구간 위치', () => {
  const same = X.coverage(L, X.simplifyLine(dense, 1));
  assert(same.share > 0.99 && same.gaps.length === 0, JSON.stringify(same));
  // 꺾기 전 300 m 를 북쪽으로 200 m 돌아가는 길
  const det = [[127.000, 37.500], [127.004, 37.500], [127.004, 37.502], [127.0075, 37.502], [127.0075, 37.500], [127.010, 37.500], [127.010, 37.510]];
  const c = X.coverage(L, det);
  assert(c.share < 0.9 && c.share > 0.7, c.share);
  assert.strictEqual(c.gaps.length, 1);
  const [a, b] = c.gaps[0];
  assert(a > 330 && a <= 400 && b >= 620 && b < 700, JSON.stringify(c.gaps));
});

console.log('지나는 점(through)');
const route = X.normValhalla(F.valhallaResponse().trip, 0);
const trk = route.coords;
const vias = X.throughPoints(trk);
const cum = X.lineLen(trk);
t('지나는 점 개수는 한도 안', () => assert(vias.length >= 3 && vias.length <= X.FOLLOW_MAX, vias.length));
t('모두 기록한 길 위(1 m 안)', () => vias.forEach(v => assert(X.nearestOnLine(trk, [v.lon, v.lat]).d < 1)));
t('출발·도착 150 m 안에는 없음', () => vias.forEach(v => assert(v.d > 150 && v.d < cum - 150, v.d)));
t('회전한 곳마다 그 뒤 나가는 길 위(8~70 m), 진행 방향', () => {
  const P = F.P;
  for (const [k, next] of [['B', 'C'], ['C', 'D'], ['D', 'E'], ['F', 'G']]) {
    const at = X.nearestOnLine(trk, P[k]).along;
    const v = vias.find(x => x.d - at >= 8 && x.d - at <= 70.5);
    assert(v, `${k} 뒤 지나는 점 없음`);
    const want = X.brg(P[k], P[next]);
    assert(Math.abs(X.angDiff(v.h, want)) < 8, `${k}: ${v.h} vs ${want}`);
  }
});
t('긴 직선(30 km)은 고르게 채움', () => {
  const line = [[127.0, 37.0], [127.0, 37.27]];
  const v = X.throughPoints(line);
  assert(v.length >= 8 && v.length <= X.FOLLOW_MAX, v.length);
  for (let i = 1; i < v.length; i++) assert(v[i].d - v[i - 1].d >= 1500, v[i].d - v[i - 1].d);
  v.forEach(x => assert(Math.abs(X.angDiff(x.h, 0)) < 1, x.h));
});
t('회전이 아주 많아도(지그재그 60번) 한도 안', () => {
  const z = [];
  for (let i = 0; i <= 60; i++) z.push([127 + (i % 2) * 0.004, 37 + i * 0.003]);
  const v = X.throughPoints(z);
  assert(v.length <= X.FOLLOW_MAX && v.length >= 6, v.length);
  for (let i = 1; i < v.length; i++) assert(v[i].d > v[i - 1].d);
});
t('짧은 길(400 m 미만)은 점 없음', () => assert.strictEqual(X.throughPoints([[127, 37], [127.002, 37]]).length, 0));
t('공개 경로 서버의 지점 한도: 한 요청 10곳 → 지나는 점은 출발·도착을 빼고 8곳(v5.8)', () => {
  assert.strictEqual(X.VAL_MAX_LOCS, 10);
  assert.strictEqual(X.FOLLOW_MAX, 8);
  // 긴 길(직선 100 km·지그재그)도 8곳을 넘지 않는다
  assert(X.throughPoints([[127.0, 36.5], [127.0, 37.4]]).length <= 8);
});
t('꼭 지날 곳(must)은 먼저 넣고, 남는 자리에 회전 뒤·직선 채움(v5.8)', () => {
  const line = [[127.0, 37.0], [127.0, 37.27]];          // 30 km 직선
  const v = X.throughPoints(line, 8, [12345, 23456, 50, 29990]);   // 끝 60 m 안(50·29990)은 뺀다
  assert(v.length <= 8, v.length);
  const must = v.filter(x => x.kind === 'must').map(x => Math.round(x.d));
  assert.strictEqual(JSON.stringify(must), JSON.stringify([12345, 23456]));
  assert(v.every((x, i) => i === 0 || x.d - v[i - 1].d >= 50), '50 m 안에 두 점 없음');
  assert(v.filter(x => x.kind === 'fill').length >= 4, '남는 자리는 채움');
  // 꼭 지날 곳만으로 한도가 차면 그것들만(앞에서부터 8곳)
  const many = Array.from({ length: 10 }, (_, i) => 2000 + i * 2500);
  const w = X.throughPoints(line, 8, many);
  assert(w.length === 8 && w.every(x => x.kind === 'must'), JSON.stringify(w.map(x => x.kind)));
});
t('점 고르기: 무거운 점(꼭 지날 곳 > 다르게 간 곳 > 회전 뒤 > 채움)을 두고, 같은 무게면 이웃과 가까운 점부터 뺀다', () => {
  const P = (d, kind) => ({ d, kind });
  const out = X.fitVias([P(1000, 'fill'), P(2000, 'turn'), P(2030, 'gap'), P(5000, 'fill'), P(5200, 'fill'), P(9000, 'must'), P(9040, 'fill')], 3, 10000);
  assert.strictEqual(out.map(x => x.d + x.kind[0]).join(), '2030g,5200f,9000m');
  // 무게가 같으면 이웃 간격이 가장 좁은 점부터
  const eq = X.fitVias([P(1000, 'turn'), P(1500, 'turn'), P(6000, 'turn')], 2, 10000);
  assert.strictEqual(eq.map(x => x.d).join(), '1500,6000');
});
t('누른 곳이 경로 위 어디인지(keepOn): 경로 곁(손가락 오차 + 50 m, 적어도 400 m)만, 소수 다섯째 자리', () => {
  const k = X.keepOn(dense, [{ lat: 37.5003, lon: 127.005, reach: 60 }, { lat: 37.6, lon: 127.0 }, { lat: 37.505, lon: 127.0102 }, null]);
  assert.strictEqual(k.length, 2);
  assert(X.hav(k[0], [127.005, 37.5]) < 3 && X.hav(k[1], [127.01, 37.505]) < 3, JSON.stringify(k));
  assert(k.every(p => p.every(v => Math.abs(v * 1e5 - Math.round(v * 1e5)) < 1e-6)));
  assert.strictEqual(X.keepOn(dense, []).length, 0);
});
t('저장할 꼴: 누른 곳(keep)은 길 위 점으로, 정리(cleanRoute)에서 8곳·숫자만', () => {
  const R2 = { coords: dense, distance: X.lineLen(dense), roads: ['동쪽길'], steps: [] };
  const d = X.favDraft(R2, { dest: { name: '회사', lat: 37.51, lon: 127.01 }, from: { name: '집', lat: 37.5, lon: 127 }, pass: [{ name: '동쪽길', lat: 37.5004, lon: 127.004, reach: 50 }] });
  assert(d.keep && d.keep.length === 1 && X.hav(d.keep[0], [127.004, 37.5]) < 3, JSON.stringify(d.keep));
  assert(!('keep' in X.favDraft(R2, { dest: { name: '회사', lat: 37.51, lon: 127.01 } })), '누른 곳이 없으면 keep 없음');
  const c = X.cleanRoute({ ...d, keep: [...Array(10)].map((_, i) => [127 + i * 0.001, 37.5]).concat([[null, 1], ['127', '37'], [500, 37], [127.1234567, 37.7654321]]) });
  assert(c.keep.length === 8 && c.keep.every(p => typeof p[0] === 'number' && typeof p[1] === 'number'), JSON.stringify(c.keep));
  const c2 = X.cleanRoute({ ...d, keep: [[127.1234567, 37.7654321], [null, 1], 'x'] });
  assert.strictEqual(JSON.stringify(c2.keep), '[[127.12346,37.76543]]');
  assert(!('keep' in X.cleanRoute({ ...d, keep: [] })), '빈 keep 은 두지 않음');
});

console.log('즐겨찾는 경로 정리');
t('길이 없거나 깨진 것은 버림', () => {
  assert.strictEqual(X.cleanRoute({ name: 'x' }), null);
  assert.strictEqual(X.cleanRoute({ name: 'x', track: '??' }), null);
});
t('기본값 채우기', () => {
  const r = X.cleanRoute({ name: '  출근길 ', track: X.encodePolyline(L, 5), dest: { name: '회사', lat: 37.51, lon: 127.01 }, roads: ['올림픽대로', 3] });
  assert.strictEqual(r.name, '출근길');
  assert.strictEqual(r.dest.name, '회사');
  assert.strictEqual(r.from.lat, 37.5);
  assert(Math.abs(r.len - X.lineLen(L)) < 3, r.len);
  assert.deepStrictEqual(r.roads, ['올림픽대로', '3']);
  assert.strictEqual(r.mode, 'car');
});

console.log('경로 화면에서 저장(v5.7)');
// 고른 경로처럼: 촘촘한 ㄱ 자 길(dense), 단계마다 길 이름·길이
const R = { coords: dense, distance: X.lineLen(dense), roads: ['동쪽길', '북쪽길'],
  steps: [{ name: '동쪽길', span: 880 }, { name: '골목', span: 120 }, { name: '북쪽길', span: 1100 }, { name: '', span: 0 }] };
const D = { name: '대학로 사무실', label: '회사', lat: 37.51, lon: 127.01 }, O = { name: '집', lat: 37.5, lon: 127.0 };
t('누른 곳의 길로 이름, 지난 도로는 누른 곳의 길 먼저', () => {
  const d = X.favDraft(R, { dest: D, from: O, pass: [{ name: '돈화문로' }, { name: '' }, { name: '청계천로' }, { name: '돈화문로' }] });
  assert.strictEqual(d.name, '회사 (돈화문로·청계천로)');
  const J = JSON.stringify;   // (vm 안에서 만든 배열·객체라 JSON 으로 견준다)
  assert.strictEqual(J(d.roads), J(['돈화문로', '청계천로', '동쪽길', '북쪽길']));
  assert.strictEqual(J(d.dest), J({ name: '회사', lat: 37.51, lon: 127.01 }));
  assert.strictEqual(J(d.from), J({ name: '집', lat: 37.5, lon: 127.0 }));
  assert.strictEqual(d.mode, 'car');
  assert(!('tripId' in d));
});
t('누른 곳이 없으면 가장 많이 달리는 길, 길 이름도 없으면 출발 → 도착', () => {
  assert.strictEqual(X.favDraft(R, { dest: D, from: O }).name, '회사 (동쪽길)');
  const bare = { coords: dense, distance: 1980, roads: [], steps: [] };
  assert.strictEqual(X.favDraft(bare, { dest: D, from: O }).name, '집 → 회사');
  assert.strictEqual(X.favDraft(bare, { dest: { name: '시청', lat: 37.5, lon: 127 } }).name, '출발지 → 시청');
});
t('300 m 넘게 달리는 길만 지난 도로에(골목 빼고), 8개까지', () => {
  const many = { ...R, roads: [], steps: Array.from({ length: 12 }, (_, i) => ({ name: '길' + i, span: 400 })).concat([{ name: '골목', span: 50 }]) };
  const d = X.favDraft(many, { dest: D, from: O });
  assert.strictEqual(d.roads.length, 8);
  assert(!d.roads.includes('골목'));
  assert.strictEqual(d.roads[0], '길0');
});
t('길은 4 m 허용으로 줄여 정밀도 5, 거리는 경로 거리', () => {
  const d = X.favDraft(R, { dest: D, from: O });
  const c = X.decodePolyline(d.track, 5);
  assert(c.length >= 3 && c.length < dense.length / 10, c.length);
  assert(X.hav(c[0], dense[0]) < 1.5 && X.hav(c[c.length - 1], dense[dense.length - 1]) < 1.5);
  assert.strictEqual(d.len, Math.round(R.distance));
});
t('긴 이름은 40자, 도보는 도보로, 주행 기록과 이음', () => {
  const d = X.favDraft(R, { dest: { name: '아주 긴 이름의 도착지 '.repeat(4), lat: 37.51, lon: 127.01 }, from: O, mode: 'walk', tripId: 'x1' });
  assert.strictEqual(d.name.length, 40);
  assert.strictEqual(d.mode, 'walk');
  assert.strictEqual(d.tripId, 'x1');
  assert.strictEqual(X.favDraft(R, { dest: D, from: O, mode: 'taxi' }).mode, 'car');
});
t('저장할 꼴로 정리해도 그대로(cleanRoute)', () => {
  const d = X.favDraft(R, { dest: D, from: O, pass: [{ name: '돈화문로' }] });
  const r = X.cleanRoute({ ...d, memo: '아침' });
  assert(r && r.id && r.name === '회사 (돈화문로)' && r.memo === '아침' && r.track === d.track && r.len === d.len && r.from.name === '집');
  // 출발지를 모르면(위치 없음) 길의 첫 점
  const r2 = X.cleanRoute(X.favDraft(R, { dest: D }));
  assert(r2 && r2.from.name === '' && X.hav([r2.from.lon, r2.from.lat], dense[0]) < 1.5);
});
t('저장할 수 있는가: 차량·도보, 경유지 없음, 찾은 경로', () => {
  const base = { mode: 'car', stops: [], loading: false, sel: 0, routes: [{ coords: dense }] };
  assert.strictEqual(X.canSaveRoute(base), true);
  assert.strictEqual(X.canSaveRoute({ ...base, mode: 'walk' }), true);
  assert.strictEqual(X.canSaveRoute({ ...base, stops: [{}] }), false);
  assert.strictEqual(X.canSaveRoute({ ...base, mode: 'transit' }), false);
  assert.strictEqual(X.canSaveRoute({ ...base, mode: 'taxi' }), false);
  assert.strictEqual(X.canSaveRoute({ ...base, loading: true }), false);
  assert.strictEqual(X.canSaveRoute({ ...base, routes: [] }), false);
  assert.strictEqual(X.canSaveRoute(null), false);
});
t('이미 저장한 길인가: 표시(★)나 따라가는 즐겨찾는 경로, 지운 것은 아님', () => {
  X.store.froutes = [{ id: 'f1', name: '출근길' }];
  assert.strictEqual(X.savedFavOf({}, { fav: { id: 'f1' } }).name, '출근길');
  assert.strictEqual(X.savedFavOf({ follow: { favId: 'f1' } }, { follow: { share: 1 } }).name, '출근길');
  assert.strictEqual(X.savedFavOf({ follow: { favId: 'f1' } }, {}), null);           // 따라가는 길이 아닌 비교용 길
  assert.strictEqual(X.savedFavOf({}, { fav: { id: 'gone' } }), null);
  X.store.froutes = [];
});
t('따라가는 길을 부르는 말', () => {
  assert.strictEqual(X.trackWord({ favId: 'f1' }), '즐겨찾는 경로');
  assert.strictEqual(X.trackWord({ fav: true, favId: null }), '즐겨찾는 경로');
  assert.strictEqual(X.trackWord({ tripId: 't1' }), '기록한 길');
  assert.strictEqual(X.trackWord(null), '기록한 길');
});
t('즐겨찾는 경로는 30개까지(백업을 읽을 때도)', () => {
  const tr = X.encodePolyline(L, 5);
  assert.strictEqual(X.FROUTE_MAX, 30);
  assert(X.applyData({ froutes: Array.from({ length: 35 }, (_, i) => ({ id: 'r' + i, track: tr })) }));
  assert.strictEqual(X.store.froutes.length, 30);
  assert.strictEqual(X.store.froutes[29].id, 'r29');
  X.store.froutes = [];
});
// ── 기록한 길 따라가기 요청(가짜 경로 서버) ──
// 실제 공개 서버처럼 한 요청에 지점 10곳을 넘으면 400(150 Exceeded max locations: 10).
// 시험 길: 북쪽으로 곧은 60 km 에 옆으로 400 m 비켜 갔다 오는 옆길 9곳(동쪽 400 m → 북쪽 600 m → 서쪽 400 m).
// 가짜 서버는 받은 지점을 따라 그 길을 가되, 안에 지점이 없는 옆길은 건너뛴다(빠른 길로 곧장 — 실제 서버가 지나는 점 사이를
// 가장 빠른 길로 잇는 것처럼)
(async () => {
  const at = async (name, fn) => { try { await fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.stack || e.message); } };
  console.log('따라가기 요청(지점 한도·꼭 지날 곳·고쳐 찾기)');
  const G = X;   // 시험 길 계산(앱 함수)
  const M = 1 / 111195, x0 = 127.0, y0 = 36.6, kx = 1 / (111195 * Math.cos(36.87 * Math.PI / 180));
  const V = [[x0, y0]], bumps = [];
  for (let k = 0; k < 9; k++) {
    const y = y0 + (5000 + k * 6000) * M;
    V.push([x0, y], [x0 + 400 * kx, y], [x0 + 400 * kx, y + 600 * M], [x0, y + 600 * M]);
  }
  V.push([x0, y0 + 60000 * M]);
  const trk = V, cum = G.cumDist(trk);
  for (let k = 0; k < 9; k++) bumps.push([cum[1 + 4 * k], cum[4 + 4 * k], 1 + 4 * k]);   // 옆길: 길 위 거리 [시작, 끝], 첫 꼭짓점
  const reqs = [], opt = { joinAt: 0 };
  const fakeFetch = async url => {
    const q = JSON.parse(decodeURIComponent(String(url).split('json=')[1]));
    reqs.push(q);
    if (q.locations.length > 10) return { ok: false, status: 400, json: async () => ({ error_code: 150, error: 'Exceeded max locations: 10' }), text: async () => '' };
    const ds = q.locations.map(l => G.nearestOnLine(trk, [l.lon, l.lat], 0, trk.length - 1, cum).along);
    const a = ds[0], b = ds[ds.length - 1];
    const skip = new Set(bumps.filter(([s, e]) => !ds.some(d => d > s + 10 && d < e - 10)).flatMap(([, , i]) => [i + 1, i + 2]));
    // opt.joinAt: 출발에서 기록으로 들어갈 때 그 거리(m)의 곳으로 곧장(그 앞에 지나는 점이 없으면) — 실제 서버가 다른 길로 들어오는 것처럼
    const ja = opt.joinAt > a && !ds.slice(1, -1).some(d => d > a && d < opt.joinAt) ? opt.joinAt : a;
    const pts = [G.pointAt(trk, cum, ja).p];
    trk.forEach((p, i) => { if (cum[i] > ja && cum[i] < b && !skip.has(i)) pts.push(p); });
    pts.push(G.pointAt(trk, cum, b).p);
    // opt.side: 그 거리만큼 서쪽의 다른 길로 올라와서 들어간다
    if (ja > a && opt.side) pts.unshift([x0 - opt.side * kx, G.pointAt(trk, cum, a).p[1]], [x0 - opt.side * kx, pts[0][1]]);
    if (q.locations[0] && G.nearestOnLine(trk, [q.locations[0].lon, q.locations[0].lat]).d > 5) pts.unshift([q.locations[0].lon, q.locations[0].lat]);
    const trip = F.vtrip({ pts, names: [], kmh: 60 });
    return { ok: true, status: 200, json: async () => ({ trip }), text: async () => JSON.stringify({ trip }) };
  };
  const Y = load(['00-util', '01-geo', '02-store', '05-route'], { fetch: fakeFetch, AbortController });
  const S0 = { lat: trk[0][1], lon: trk[0][0] }, D0 = { lat: trk[trk.length - 1][1], lon: trk[trk.length - 1][0] };
  await at('긴 길도 한 요청에 지점 10곳을 넘지 않고, 건너뛴 옆길은 고쳐 찾아(남은 곳은 그 구간만 따로 물어) 기록을 모두 따른다', async () => {
    reqs.length = 0;
    const r = (await Y.findRoutesAlong(trk, { start: S0, dest: D0 })).routes[0];
    assert(reqs.length >= 2 && reqs.length <= 5, '요청 ' + reqs.length + '번(처음 + 고쳐 찾기 2번 + 구간만 2번까지)');
    assert(reqs.every(q => q.locations.length <= 10), reqs.map(q => q.locations.length).join());
    assert(reqs.every(q => q.locations.slice(1, -1).every(l => l.type === 'through' && l.heading_tolerance === 60)));
    const inside = q => bumps.filter(([s0, e0]) => q.locations.some(l => { const d = Y.nearestOnLine(trk, [l.lon, l.lat]).along; return d > s0 + 10 && d < e0 - 10; })).length;
    const n0 = inside(reqs[0]), n1 = Math.max(...reqs.map(inside));
    assert(n1 > n0 && n1 >= 7, `옆길 9곳 가운데 처음 ${n0}곳 → ${n1}곳을 지남`);
    assert(r.follow.share > 0.99, JSON.stringify(r.follow));
    assert(!r.follow.cut && !r.spliced, '모두 서버 길(이름 안내)로 — 기록한 길로 이을 곳이 남지 않음: ' + JSON.stringify(r.follow));
    assert(r.srv && r.srv.length === 3 && Math.abs(r.distance - cum[cum.length - 1]) < 30, '갈아 끼운 경로: 조각 ' + (r.srv || []).length + ', ' + Math.round(r.distance));
  });
  await at('꼭 지날 곳(keep)은 첫 요청부터 지나는 점으로(그 곁 2 m 안)', async () => {
    reqs.length = 0;
    const K = Y.pointAt(trk, cum, bumps[4][0] + 700).p;            // 다섯째 옆길 가운데
    await Y.findRoutesAlong(trk, { start: S0, dest: D0, keep: [K, [126.5, 36.0]], rounds: 0 });
    assert.strictEqual(reqs.length, 1);
    const th = reqs[0].locations.slice(1, -1);
    assert(th.length <= 8 && th.some(l => Y.hav([l.lon, l.lat], K) < 2), JSON.stringify(th.map(l => [l.lon, l.lat])));
  });
  await at('안내 중 다시 찾을 때(plan: false, rounds 1)는 고쳐 찾기를 한 번만', async () => {
    reqs.length = 0;
    await Y.findRoutesAlong(trk, { start: S0, dest: D0, rounds: 1, plan: false });
    assert(reqs.length <= 2, reqs.length);
  });
  await at('지금 위치에서 기록으로 들어가는 첫머리(떨어진 거리의 세 배, 적어도 300 m)는 고치지 않는다(되짚어 가지 않게)', async () => {
    // 기록에서 1.2 km 서쪽에서 출발했고 실제 길은 기록 2 km 곳으로 들어온다: 첫 2 km 는 기록과 다르지만 첫머리(3.6 km)라 점을 찍지 않는다
    reqs.length = 0; opt.joinAt = 2000;
    const off = { lat: S0.lat + 0.004, lon: S0.lon - 0.0135 };
    await Y.findRoutesAlong(trk, { start: off, dest: D0 });
    const join = Y.nearestOnLine(trk, [off.lon, off.lat]).along;
    const ds = reqs.flatMap(q => q.locations.slice(1, -1).map(l => Y.nearestOnLine(trk, [l.lon, l.lat]).along));
    assert(ds.every(d => d < join || d > 2000), JSON.stringify({ join: Math.round(join), ds: ds.map(Math.round) }));
  });
  await at('기록 곁(50 m)에서 출발했는데 첫 2 km 를 다르게 가면 300 m 뒤부터는 고친다', async () => {
    reqs.length = 0; opt.joinAt = 2000; opt.side = 300;
    const near = { lat: S0.lat + 0.001, lon: S0.lon - 0.00056 };   // 기록 서쪽 50 m(실제 길은 300 m 서쪽으로 가서 올라온다)
    const r = (await Y.findRoutesAlong(trk, { start: near, dest: D0 })).routes[0];
    const first = reqs[0].locations.slice(1, -1).map(l => Y.nearestOnLine(trk, [l.lon, l.lat]).along);
    const later = reqs.slice(1).flatMap(q => q.locations.slice(1, -1).map(l => Y.nearestOnLine(trk, [l.lon, l.lat]).along));
    assert(!first.some(d => d < 2000) && later.some(d => d > 300 && d < 2000), JSON.stringify({ first: first.map(Math.round), later: later.map(Math.round) }));
    // 고친 뒤 경로는 첫 2 km 도 기록대로(300 m 뒤부터)
    const head = Y.sliceLine(trk, cum, 500, 1900);
    assert(Y.coverage(head, r.coords).share > 0.95 && r.follow.share > 0.95, JSON.stringify({ head: Y.coverage(head, r.coords).share, all: r.follow.share }));
    // 첫머리는 서버도 갈 수 있는 보통 길(그 위에서 떠나면 그대로 간다)이라 기록한 길로 잇지 않는다
    assert(!r.follow.cut, JSON.stringify(r.follow));
    opt.joinAt = 0; opt.side = 0;
  });

  // ── 지도에 막힌 길(v6.1): 기록한 길 이어 붙이기 ──
  // 시험 길: 북쪽으로 곧은 3 km(x0, y0 에서). 가짜 서버는 막힌 구간을 지나지 못해 그 앞에서 유턴하고 동쪽으로 돌아온다.
  console.log('지도에 막힌 길 — 기록한 길 이어 붙이기(v6.1)');
  const at3 = d => [x0, y0 + d * M], ea = (p, m) => [p[0] + m * kx, p[1]];
  const line3 = [at3(0), at3(3000)];
  let routeFor = null;
  const sreqs = [];
  const fake3 = async url => {
    const q = JSON.parse(decodeURIComponent(String(url).split('json=')[1]));
    sreqs.push(q);
    const o = routeFor(q);
    if (!o) return { ok: false, status: 400, json: async () => ({ error_code: 442, error: 'No path could be found for input' }), text: async () => '' };
    const trip = F.vtrip({ pts: o.pts, names: o.names || [], kmh: 40, types: o.types || [] });
    return { ok: true, status: 200, json: async () => ({ trip }), text: async () => JSON.stringify({ trip }) };
  };
  const Z = load(['00-util', '01-geo', '02-store', '05-route', '06-phrase'], { fetch: fake3, AbortController });
  const s3 = { lat: y0, lon: x0 }, d3 = { lat: y0 + 3000 * M, lon: x0 };
  // 막힌 곳(1000~1300 m) 앞 990 m 에서 유턴해 900 m 까지 내려와 동쪽 500 m → 북쪽 500 m → 서쪽 500 m(1400 m 에서 기록과 만남) → 북쪽 끝까지
  const detour = { pts: [at3(0), at3(990), at3(900), ea(at3(900), 500), ea(at3(1400), 500), at3(1400), at3(3000)], types: [1, 13, 15, 15, 15, 10] };
  await at('막힌 곳 앞에서 유턴해 돌아가는 서버 길 → 그 구간은 기록한 길로 잇고 유턴·돌아가는 길은 없앰', async () => {
    routeFor = () => detour; sreqs.length = 0;
    const r = (await Z.findRoutesAlong(line3, { start: s3, dest: d3 })).routes[0];
    assert(r.spliced && r.follow.cut === 1, JSON.stringify(r.follow));
    assert(Math.abs(r.distance - 3000) < 40, '거리 ' + Math.round(r.distance));
    assert(Z.coverage(line3, r.coords).share > 0.98 && r.follow.share > 0.98, r.follow.share);
    assert(!r.steps.some(x => x.kind === 'uturn' || (x.voice && x.kind === 'turn')), r.steps.map(x => x.kind + ':' + x.name).join(' '));
    const c = r.steps.find(x => x.name === '기록한 길');
    assert(c && c.kind === 'continue' && !c.voice && c.at > 850 && c.at < 1000, c && Math.round(c.at));
    assert(r.follow.cutLen > 300 && r.follow.cutLen < 700, r.follow.cutLen);
    const sum = r.steps.reduce((t, x) => t + (x.dur || 0), 0);
    assert(Math.abs(sum - r.duration) < 1 && r.duration > 3000 / (40 / 3.6) && r.duration < 3000 / (19 / 3.6), '시간 ' + Math.round(r.duration));
  });
  await at('이은 구간 안의 꺾임은 회전 안내(마지막 꺾임은 다시 만나는 길 이름으로)', async () => {
    // 기록: 북쪽 1000 m → 동쪽 300 m(막힌 안쪽 길) → 북쪽 → 끝. 서버: 동쪽으로 꺾지 못하고 더 북쪽으로 가서 돌아 들어온다
    const tr = [at3(0), at3(1000), ea(at3(1000), 300), ea(at3(3000), 300)];
    routeFor = () => ({ pts: [at3(0), at3(1600), ea(at3(1600), 300), ea(at3(1250), 300), ea(at3(1250), 300 + 1e-9), ea(at3(3000), 300)], names: ['큰길', '샛길', '동쪽길', '동쪽길', '동쪽길'], types: [1, 10, 10, 13, 8] });
    const r = (await Z.findRoutesAlong(tr, { start: s3, dest: { lat: y0 + 3000 * M, lon: x0 + 300 * kx } })).routes[0];
    assert(r.spliced, JSON.stringify(r.follow));
    const turns = r.steps.filter(x => x.voice && x.kind === 'turn');
    assert(turns.length === 2 && turns.every(x => x.trk), turns.map(x => `${x.mod}@${Math.round(x.at)}:${x.name}`).join(' '));
    assert(/right/.test(turns[0].mod) && /left/.test(turns[1].mod), turns.map(x => x.mod).join());
    assert(Math.abs(turns[0].at - 1000) < 30 && Math.abs(turns[1].at - 1300) < 30, turns.map(x => Math.round(x.at)).join());
    assert.strictEqual(turns[1].name, '동쪽길');
    assert(Z.sayStep(turns[1], 200) === '200미터 앞에서 동쪽길로 좌회전입니다', Z.sayStep(turns[1], 200));
    assert(Z.coverage(tr, r.coords).share > 0.97, Z.coverage(tr, r.coords).share);
  });
  await at('나란한 옆길(50 m)로 간 곳은 그대로, 기록이 돌아간 곳을 서버가 질러가면 기록한 길로(v6.2 기록이 먼저)', async () => {
    // 600 m 동안 동쪽 50 m 나란한 길
    routeFor = () => ({ pts: [at3(0), at3(1000), ea(at3(1000), 50), ea(at3(1600), 50), at3(1600), at3(3000)] });
    let r = (await Z.findRoutesAlong(line3, { start: s3, dest: d3 })).routes[0];
    assert(!r.spliced && !r.follow.cut, JSON.stringify(r.follow));
    // 기록이 동쪽으로 400 m 비켜 갔다 온 곳을 서버는 곧장
    const bump = [at3(0), at3(1000), ea(at3(1000), 400), ea(at3(1600), 400), at3(1600), at3(3000)];
    routeFor = () => ({ pts: line3 });
    r = (await Z.findRoutesAlong(bump, { start: s3, dest: d3, rounds: 0 })).routes[0];
    assert(r.spliced && r.follow.cut === 1 && r.follow.share > 0.98 && Math.abs(r.distance - 3800) < 40, JSON.stringify(r.follow));
    // 서버가 더 짧은 보통 길로 간 곳이라 시간은 시속 20 km 가 아니라 바꾼 서버 길의 빠르기(시속 40 km)로
    assert(Math.abs(r.duration - 3800 / (40 / 3.6)) < 20, '시간 ' + Math.round(r.duration));
  });
  await at('출발: 기록 위에서 출발했는데 나가는 길이 막혀 돌아가면 처음부터 기록한 길로(출발 단계 ‘기록한 길’)', async () => {
    // 막힌 곳 0~300 m: 서버는 서쪽 300 m → 북쪽 600 m → 동쪽 300 m(600 m 에서 기록과 만남)
    routeFor = () => ({ pts: [at3(0), ea(at3(0), -300), ea(at3(600), -300), at3(600), at3(3000)], types: [1, 10, 10, 15] });
    const r = (await Z.findRoutesAlong(line3, { start: s3, dest: d3 })).routes[0];
    assert(r.spliced && r.follow.cut === 1, JSON.stringify(r.follow));
    assert(r.steps[0].kind === 'depart' && r.steps[0].name === '기록한 길', r.steps[0].kind + ':' + r.steps[0].name);
    assert(Z.hav(r.coords[0], at3(0)) < 1 && Math.abs(r.distance - 3000) < 40, Math.round(r.distance));
    assert(r.coords.filter(c => Z.hav(c, at3(0)) < 1).length === 1, '처음 점 하나');
    // 기록에서 떨어진 곳(150 m 서쪽)에서 출발하면 기록으로 들어가는 길은 서버 길 그대로
    // — 기록의 첫머리는 서버도 갈 수 있는 보통 길이다(그 위에서 떠나는 길을 물으면 그대로 답한다)
    const off = { lat: y0, lon: x0 - 150 * kx };
    const onLine = q => Math.abs(q.locations[0].lon - x0) < 1e-5;
    routeFor = q => (onLine(q) ? { pts: [at3(0), at3(600)] } : { pts: [[off.lon, off.lat], ea(at3(600), -150), at3(600), at3(3000)] });
    const r2 = (await Z.findRoutesAlong(line3, { start: off, dest: d3 })).routes[0];
    assert(!r2.spliced, JSON.stringify(r2.follow));
    // 그 첫머리가 막혀 있으면(그 위에서 떠나도 돌아가면) 같은 단지 안으로 보고 기록한 길로(v6.2)
    routeFor = q => (onLine(q) ? { pts: [at3(0), ea(at3(0), 300), ea(at3(600), 300), at3(600)] } : { pts: [[off.lon, off.lat], ea(at3(600), -150), at3(600), at3(3000)] });
    const r3 = (await Z.findRoutesAlong(line3, { start: off, dest: d3 })).routes[0];
    assert(r3.spliced && r3.follow.cut === 1 && Z.hav(r3.coords[0], [off.lon, off.lat]) < 1, JSON.stringify(r3.follow));
    assert(Z.coverage(line3, r3.coords).share > 0.98 && Math.abs(r3.distance - 3150) < 40, Math.round(r3.distance));
  });
  await at('도착: 도착지가 막힌 곳 안이면 기록 끝까지 기록한 길로(서버가 붙인 바깥 길 대신)', async () => {
    // 막힌 곳 2700~3000 m: 서버는 2690 m 에서 동쪽 300 m → 북쪽 310 m → 서쪽 240 m(기록 끝 60 m 동쪽에서 끝)
    routeFor = () => ({ pts: [at3(0), at3(2690), ea(at3(2690), 300), ea(at3(3000), 300), ea(at3(3000), 60)], types: [1, 10, 15, 15] });
    const r = (await Z.findRoutesAlong(line3, { start: s3, dest: d3 })).routes[0];
    assert(r.spliced && r.follow.cut === 1, JSON.stringify(r.follow));
    assert(Z.hav(r.coords[r.coords.length - 1], at3(3000)) < 1 && r.steps[r.steps.length - 1].kind === 'arrive', JSON.stringify(r.coords[r.coords.length - 1]));
    // 도착지가 기록 끝에서 멀면(300 m) 끝은 서버 길대로
    const r2 = (await Z.findRoutesAlong(line3, { start: s3, dest: { lat: y0 + 3000 * M, lon: x0 + 300 * kx } })).routes[0];
    assert(!r2.spliced, JSON.stringify(r2.follow));
  });
  await at('출발·도착이 막힌 곳 안이라 서버가 바깥의 가까운 길(30 m 넘게)에 붙여 시작·끝내면 그 끝도 기록한 길로', async () => {
    // 도착: 서버는 2850 m 곳에서 동쪽 80 m 의 바깥 길로 비켜 그 끝에서 끝(기록 끝에서 170 m)
    routeFor = () => ({ pts: [at3(0), at3(2850), ea(at3(2850), 80), ea(at3(2900), 80)] });
    let r = (await Z.findRoutesAlong(line3, { start: s3, dest: d3 })).routes[0];
    assert(r.spliced && r.follow.cut === 1 && Z.hav(r.coords[r.coords.length - 1], at3(3000)) < 1, JSON.stringify(r.follow));
    // 출발: 기록 위(막힌 곳 안)에서 출발했는데 서버는 동쪽 60 m 바깥 길에서 시작해 250 m 곳에서 기록과 만남
    routeFor = () => ({ pts: [ea(at3(0), 60), ea(at3(250), 60), at3(250), at3(3000)] });
    r = (await Z.findRoutesAlong(line3, { start: s3, dest: d3 })).routes[0];
    assert(r.spliced && r.follow.cut === 1 && Z.hav(r.coords[0], at3(0)) < 1 && r.steps[0].name === '기록한 길', JSON.stringify(r.follow) + ' ' + JSON.stringify(r.coords[0]));
    // 기록 끝이 주차장을 맴돈 것처럼 구불구불하면(곧은 거리의 1.5배 넘게) 맴돈 것은 펴고 기록 끝까지(v6.2 — v6.1 은 80 m 떨어진 서버 길 끝에서 끝났다)
    const loop = [at3(0), at3(2850), ea(at3(2850), 60), ea(at3(2950), 60), ea(at3(2950), -60), ea(at3(2850), -60), at3(2900)];
    routeFor = () => ({ pts: [at3(0), at3(2850), ea(at3(2850), 80), ea(at3(2900), 80)] });
    r = (await Z.findRoutesAlong(loop, { start: s3, dest: { lat: y0 + 2900 * M, lon: x0 } })).routes[0];
    assert(Z.hav(r.coords[r.coords.length - 1], at3(2900)) < 1 && r.distance < 3080 && Z.lineLen(loop) > 3300, `${Math.round(r.distance)} m(기록 ${Math.round(Z.lineLen(loop))} m) ` + JSON.stringify(r.follow));
  });
  await at('고쳐 찾을 때 막힌 곳 너머의 점까지 멀리 돌아 들어갔다 나오는 길(150 m 넘게 더 긴 길)은 고르지 않음', async () => {
    // 지나는 점이 막힌 곳(1000~1300 m) 안에 있으면 서버는 북쪽 끝까지 돌아가 남쪽으로 내려와 그 점에서 유턴해 나온다
    routeFor = q => (q.locations.slice(1, -1).some(l => { const d = (l.lat - y0) / M; return d > 1000 && d < 1300; })
      ? { pts: [at3(0), at3(990), at3(900), ea(at3(900), 500), ea(at3(1400), 500), at3(1400), at3(1150), at3(1150 + 1e-6), at3(3000)], types: [1, 13, 15, 15, 15, 15, 13, 8] }
      : detour);
    sreqs.length = 0;
    const r = (await Z.findRoutesAlong(line3, { start: s3, dest: d3, splice: false })).routes[0];
    const inside = sreqs.some(q => q.locations.slice(1, -1).some(l => { const d = (l.lat - y0) / M; return d > 1000 && d < 1300; }));
    assert(inside && sreqs.length >= 2, '막힌 곳 안에 점을 찍어 고쳐 찾아 봄: ' + sreqs.length);
    assert(Math.abs(r.distance - Z.lineLen(detour.pts)) < 30, `앞 길(${Math.round(Z.lineLen(detour.pts))} m)을 지킴: ${Math.round(r.distance)}`);
    // 이어 붙이면 기록 그대로
    const r2 = (await Z.findRoutesAlong(line3, { start: s3, dest: d3 })).routes[0];
    assert(r2.spliced && Math.abs(r2.distance - 3000) < 40, Math.round(r2.distance));
  });
  await at('splice: false(고른 경로로 되돌아가기)는 잇지 않음', async () => {
    routeFor = () => detour;
    const r = (await Z.findRoutesAlong(line3, { start: s3, dest: d3, splice: false })).routes[0];
    assert(!r.spliced && !r.follow.cut);
  });
  console.log(fails ? `\n${fails}개 실패` : `\nunit-history: ${n}개 통과`);
  process.exitCode = fails ? 1 : 0;
})();
