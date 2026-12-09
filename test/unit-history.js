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
  assert(v.length <= X.FOLLOW_MAX && v.length >= 10, v.length);
  for (let i = 1; i < v.length; i++) assert(v[i].d > v[i - 1].d);
});
t('짧은 길(400 m 미만)은 점 없음', () => assert.strictEqual(X.throughPoints([[127, 37], [127.002, 37]]).length, 0));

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
console.log(fails ? `\n${fails}개 실패` : `\nunit-history: ${n}개 통과`);
process.exitCode = fails ? 1 : 0;
