// 경로 목록 정리·즐겨찾는 경로·지나는 길 시험: node test/unit-routes.js
//  · 같은 길 판단(약 30 m 격자로 겹침)
//  · 목록은 3가지(추천·가장 빠름·다른 길/운전 쉬운 길) — v2.5 와 같다
//  · 즐겨찾는 경로(v3.0): 이 길에 맞는 것 고르기, 3가지 뒤(지나는 길보다 먼저), 이미 있던 길이면 그 길에 ‘★ 이름’
//  · 지도를 길게 눌러 찾은 ‘지나는 길’: 3가지 뒤에 넣은 차례대로, 이미 있던 길이면 그 길에 표시
//  · 안내 중 원래 경로로 되돌아갈지 견주기(muchSlower)
//  · 우선 경로(v5.9): 맞는 것 가운데 먼저, 기본 경로 옵션이면 맨 위, 보통 길과 같으면 그 길을 위로, 겨루는 우선 경로, 저장 꼴
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const X = load(['00-util', '01-geo', '02-store', '05-route', '06-phrase']);
let fails = 0, n = 0;
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };
const TS = new Date('2026-11-24T14:00:00+09:00').getTime();
const T = {}; F.manyTrips().forEach(o => { T[o.key] = o; });
const P = F.P;
// 가짜 경로 객체(경로 엔진 결과처럼). key 를 id 로
const R = key => { const r = X.normValhalla(T[key].trip, 0); r.id = key; return r; };
// 지도를 길게 눌러 찾은 길(seq: 넣은 차례)
const via = (key, name, seq) => Object.assign(R(key), { id: `via-${key}-${seq}`, viaReq: true, via: { name, seq } });
// 실제 요청 2번(보통 길 + Valhalla 대안 2, 운전 쉬운 길)에서 나오는 후보 — 가짜 경로 서버와 같은 것
const base = () => { const p = ['main', 'hwy', 'euljiro', 'easy'].map(R); p[3].easyReq = true; return p; };
const ids = r => r.routes.map(x => x.id + (x.tags.length ? ':' + x.tags.join('+') : '')).join(' ');

console.log('겹침·같은 길');
const a = T.main.coords;
t('같은 선은 100% 겹침', () => assert.strictEqual(X.overlapShare(a, a), 1));
t('130 m 떨어진 나란한 길은 겹치지 않음', () => {
  const s = X.overlapShare(T.row4.coords, T.row3.coords);
  assert(s < 0.35, s);     // 출발 세종대로·도착 대학로만 같다
});
t('절반만 같은 길: 약 절반', () => {
  const s = X.overlapShare(a, a.slice(0, Math.floor(a.length / 2)));
  assert(s > 0.4 && s < 0.6, s);
});
t('같은 모양 경로(시간·거리만 조금 다른 것)는 같은 길', () => {
  const m = R('main'), copy = R('main'); copy.id = 'copy'; copy.distance *= 1.04; copy.duration *= 1.2;
  assert(X.sameWay(m, copy));
});
const KEYS = Object.keys(T).filter(k => k !== 'past');
t(`서로 다른 가짜 길 ${KEYS.length}개는 모두 다른 길(고속도로 곁 78 m 옆길도)`, () => {
  const keys = KEYS;
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) assert(!X.sameWay(R(keys[i]), R(keys[j])), keys[i] + '=' + keys[j]);
});
t('작은 차이(300 m 미만)는 같은 길', () => {
  const m = R('main');
  const c = m.coords.slice(); const k = Math.floor(c.length * 0.4);
  for (let i = k; i < k + 4; i++) c[i] = [c[i][0] + 0.0012, c[i][1]];   // 120 m 남짓 옆으로
  assert(X.sameWay(m, Object.assign(R('main'), { coords: c, id: 'detour' })));
});

console.log('목록 3가지');
t('추천(운전 쉬운 길)·가장 빠른 길·다음으로 빠른 길', () => {
  assert.strictEqual(ids(X.rankRoutes(base(), { ts: TS })), 'easy:rec+easy main:fast hwy');
});
t('후보가 많아도 3가지', () => {
  const all = ['main', 'hwy', 'euljiro', 'easy', 'short', 'row4', 'row3', 'row2', 'zig', 'row6', 'row9', 'row10'].map(R);
  all[3].easyReq = true;
  const r = X.rankRoutes(all, { ts: TS });
  assert.strictEqual(ids(r), 'easy:rec+easy main:fast hwy');
  assert.strictEqual(r.info.count, undefined, '몇 가지 찾았는지는 더 세지 않음');
});
t('보통 후보끼리는 예전처럼 거리·시간으로 같은 길을 가림', () => {
  const copy = R('main'); copy.id = 'copy'; copy.distance *= 1.04; copy.duration *= 1.2;
  assert.strictEqual(X.rankRoutes([R('main'), copy], { ts: TS }).routes.length, 2, '모양이 같아도 시간이 많이 다르면 따로');
  const same = R('main'); same.id = 'same'; same.easyReq = true;
  const r = X.rankRoutes([R('main'), same], { ts: TS });
  assert(r.routes.length === 1 && r.routes[0].id === 'main' && r.routes[0].easyReq, '같으면 앞의 것에 ‘쉬운 길 요청’만 합침');
});

console.log('지나는 길');
t('3가지 뒤에 붙고 느려도 남음, 표시는 ‘지나감’만', () => {
  const v = via('row10', '돈화문로', 1); v.duration = 286 * 3;
  assert.strictEqual(ids(X.rankRoutes([...base(), v], { ts: TS })), 'easy:rec+easy main:fast hwy via-row10-1:via');
});
t('빨라도 추천·가장 빠른 길은 그대로', () => {
  const v = via('row10', '돈화문로', 1); v.duration = 100;
  const r = X.rankRoutes([...base(), v], { ts: TS });
  assert.strictEqual(r.rec.id, 'easy'); assert.strictEqual(r.info.fastest.id, 'main');
  assert.strictEqual(ids(r), 'easy:rec+easy main:fast hwy via-row10-1:via');
});
t('보이던 길과 같으면(좌표로 견줌) 그 길에 표시만', () => {
  const v = via('hwy', '도시고속화도로', 1); v.distance += 60; v.duration += 40;   // 지나는 점 때문에 조금 다르게 나온 같은 길
  const r = X.rankRoutes([...base(), v], { ts: TS });
  assert.strictEqual(ids(r), 'easy:rec+easy main:fast hwy:via');
  assert.strictEqual(r.routes[2].via.name, '도시고속화도로');
  assert.strictEqual(r.all.length, 4, '후보에서도 하나로');
});
t('3가지 밖 후보와 같으면 그 후보를 끝에 붙임', () => {
  assert.strictEqual(ids(X.rankRoutes([...base(), via('euljiro', '을지로', 1)], { ts: TS })), 'easy:rec+easy main:fast hwy euljiro:via');
});
t('여러 개는 넣은 차례대로', () => {
  const r = X.rankRoutes([...base(), via('row9', '율곡로2길', 2), via('row10', '돈화문로', 1), via('row6', '창덕궁길', 3)], { ts: TS });
  assert.strictEqual(r.routes.slice(3).map(x => x.via.name).join(), '돈화문로,율곡로2길,창덕궁길');
});
t('지나는 길끼리 같으면 먼저 넣은 것 하나', () => {
  const r = X.rankRoutes([...base(), via('row10', '돈화문로', 1), via('row10', '돈화문로', 2)], { ts: TS });
  assert.strictEqual(ids(r), 'easy:rec+easy main:fast hwy via-row10-1:via');
});
t('다시 정리해도 같은 목록(표시가 겹치지 않음)', () => {
  const pool = [...base(), via('row10', '돈화문로', 1), via('hwy', '도시고속화도로', 2)];
  const r1 = X.rankRoutes(pool, { ts: TS });
  pool.splice(0, pool.length, ...r1.all);
  assert.strictEqual(ids(X.rankRoutes(pool, { ts: TS })), 'easy:rec+easy main:fast hwy:via via-row10-1:via');
});
t('경로 옵션(최단거리)에서도 3가지 뒤에', () => {
  const r = X.rankRoutes([...['short', 'zig', 'row9'].map(R), via('row10', '돈화문로', 1)], { pref: 'short', ts: TS });
  assert.strictEqual(r.info.why, 'short');
  assert.strictEqual(ids(r), 'short:rec zig:fast row9 via-row10-1:via');
});
t('합칠 때 지나는 곳 표시는 먼저 붙은 것을 둠', () => {
  const u = R('main'); u.via = { name: '율곡로', seq: 1 };
  X.mergeRoute(u, Object.assign(R('main'), { via: { name: '종로', seq: 2 }, easyReq: true }));
  assert(u.via.name === '율곡로' && u.easyReq);
});

console.log('즐겨찾는 경로');
const fav = (key, o = {}) => ({ id: 'f-' + key, name: key, from: { name: '집', lat: T[key].coords[0][1], lon: T[key].coords[0][0] },
  dest: { name: '대학로 사무실', lat: P.G[1], lon: P.G[0] }, track: X.encodePolyline(T[key].coords, 5), len: Math.round(T[key].len), roads: [], mode: 'car', ts: 1, n: 0, ...o });
const A0 = { lat: P.A[1], lon: P.A[0] }, G0 = { lat: P.G[1], lon: P.G[0] };
t('이 길(출발지 곁 → 도착지 곁)에 맞는 것만, 많이 쓴 것부터 2개', () => {
  const half = T.hwy.coords.slice(0, Math.floor(T.hwy.coords.length / 2));
  X.store.froutes = [
    fav('main', { n: 1 }), fav('past', { n: 3 }), fav('row9', { n: 0 }),
    { ...fav('hwy', { n: 9 }), name: '다른 곳', track: X.encodePolyline(half, 5), dest: { name: '다른 곳', lat: half[half.length - 1][1], lon: half[half.length - 1][0] } },
    fav('row6', { n: 7, mode: 'walk' }),
  ];
  assert.strictEqual(X.favRoutesFor(A0, G0, 'car').map(x => x.fav.name).join(), 'past,main', '도착지가 다른 것·도보는 빠지고 많이 쓴 차례');
  assert.strictEqual(X.favRoutesFor(A0, G0, 'car', 5).map(x => x.fav.name).join(), 'past,main,row9');
  assert.strictEqual(X.favRoutesFor(A0, G0, 'walk').map(x => x.fav.name).join(), 'row6', '도보는 도보끼리');
});
t('출발지가 그 길에서 800 m 넘게 떨어졌거나 도착지가 300 m 넘게 다르면 빠짐', () => {
  X.store.froutes = [fav('main')];
  assert.strictEqual(X.favRoutesFor({ lat: P.A[1] - 0.012, lon: P.A[0] }, G0).length, 0, '출발지가 1.3 km 남쪽');
  assert.strictEqual(X.favRoutesFor({ lat: P.A[1] - 0.006, lon: P.A[0] }, G0).length, 1, '출발지가 670 m 남쪽');
  assert.strictEqual(X.favRoutesFor(A0, { lat: P.G[1] + 0.004, lon: P.G[0] }).length, 0, '도착지가 440 m 북쪽');
  assert.strictEqual(X.favRoutesFor(A0, { lat: P.G[1] + 0.002, lon: P.G[0] }).length, 1, '도착지가 220 m 북쪽');
});
t('그 길 중간에서 출발해도(남은 길로) 맞음, 끝 무렵이면 빠짐', () => {
  X.store.froutes = [fav('main')];
  const c = T.main.coords, mid = c[Math.floor(c.length / 2)];
  const r = X.favRoutesFor({ lat: mid[1], lon: mid[0] }, G0);
  assert(r.length === 1 && r[0].len < T.main.len * 0.8, '남은 길이 ' + (r[0] && r[0].len));
  const end = c[c.length - 3];
  assert.strictEqual(X.favRoutesFor({ lat: end[1] - 0.003, lon: end[0] }, G0).length, 0, '도착지 곁(300 m 안)');
});
t('3가지 뒤, 지나는 길보다 먼저(넣은 차례와 상관없이)', () => {
  const f = Object.assign(R('past'), { id: 'fav-past', favReq: true, fav: { id: 'f1', name: '단골길' } });
  const r = X.rankRoutes([...base(), via('row10', '돈화문로', 1), f], { ts: TS });
  assert.strictEqual(ids(r), 'easy:rec+easy main:fast hwy fav-past:fav via-row10-1:via');
});
t('보이던 길과 같으면 그 길에 ‘★ 이름’만, 카드 수 그대로', () => {
  const f = Object.assign(R('main'), { id: 'fav-main', favReq: true, fav: { id: 'f2', name: '큰길로' } });
  const r = X.rankRoutes([...base(), f], { ts: TS });
  assert.strictEqual(ids(r), 'easy:rec+easy main:fast+fav hwy');
  assert.strictEqual(r.routes[1].fav.name, '큰길로');
});
t('후보에만 있던 길과 같으면 그 후보를 끝에', () => {
  const f = Object.assign(R('euljiro'), { id: 'fav-eul', favReq: true, fav: { id: 'f3', name: '을지로길' } });
  assert.strictEqual(ids(X.rankRoutes([...base(), f], { ts: TS })), 'easy:rec+easy main:fast hwy euljiro:fav');
});
t('즐겨찾는 경로를 지나는 길로 또 고르면 표시 둘 다', () => {
  const f = Object.assign(R('past'), { id: 'fav-past', favReq: true, fav: { id: 'f1', name: '단골길' } });
  const r = X.rankRoutes([...base(), f, via('past', '율곡로2길', 1)], { ts: TS });
  assert.strictEqual(ids(r), 'easy:rec+easy main:fast hwy fav-past:fav+via');
});

console.log('우선 경로(v5.9)');
t('맞는 것 가운데 우선 경로가 먼저(덜 썼어도)', () => {
  X.store.froutes = [fav('main', { n: 1 }), fav('past', { n: 3 }), fav('row9', { n: 0, pri: true })];
  assert.strictEqual(X.favRoutesFor(A0, G0, 'car').map(x => x.fav.name).join(), 'row9,past');
  X.store.froutes = [fav('main', { n: 1 }), fav('past', { n: 3 })];
  assert.strictEqual(X.favRoutesFor(A0, G0, 'car').map(x => x.fav.name).join(), 'past,main', '우선 경로가 없으면 예전처럼');
});
t('경로 옵션이 기본값이면(pri) 우선 경로를 맨 위로, ‘우선 경로’ 표시 — 아니면 예전처럼 3가지 뒤', () => {
  const f = () => Object.assign(R('past'), { id: 'fav-past', favReq: true, fav: { id: 'f1', name: '단골길', pri: true } });
  assert.strictEqual(ids(X.rankRoutes([...base(), via('row10', '돈화문로', 1), f()], { ts: TS, pri: true })), 'fav-past:fav+pri easy:rec+easy main:fast hwy via-row10-1:via');
  assert.strictEqual(ids(X.rankRoutes([...base(), f()], { ts: TS })), 'easy:rec+easy main:fast hwy fav-past:fav', '옵션 끔');
  const plain = Object.assign(R('past'), { id: 'fav-past', favReq: true, fav: { id: 'f1', name: '단골길' } });
  assert.strictEqual(ids(X.rankRoutes([...base(), plain], { ts: TS, pri: true })), 'easy:rec+easy main:fast hwy fav-past:fav', '우선 경로가 아닌 즐겨찾는 경로는 그대로');
});
t('우선 경로가 보통 길과 같은 길이면 그 길(추천 표시 그대로)을 맨 위로', () => {
  const p = base();
  p[0].fav = { id: 'f2', name: '큰길로', pri: true };
  assert.strictEqual(ids(X.rankRoutes(p, { ts: TS, pri: true })), 'main:fast+fav+pri easy:rec+easy hwy');
});
t('우선 경로끼리 겨루는가: 같은 이동 수단·도착지 300 m·출발지 800 m 안', () => {
  const a = fav('main'), b = fav('past');
  assert(X.priClash(a, b), '같은 출발·도착');
  assert(!X.priClash(a, { ...b, mode: 'walk' }), '도보와 차량은 따로');
  assert(!X.priClash(a, { ...b, dest: { ...b.dest, lat: b.dest.lat + 0.004 } }), '도착지 440 m 다름');
  assert(!X.priClash(a, { ...b, from: { ...b.from, lat: b.from.lat - 0.009 } }), '출발지 1 km 다름');
  assert(X.priClash(a, { ...b, from: { ...b.from, lat: b.from.lat - 0.006 } }), '출발지 670 m 다름');
});
t('저장 꼴: 우선 경로 표시는 true 일 때만 남음', () => {
  const r = X.cleanRoute(fav('main', { pri: true }));
  assert.strictEqual(r.pri, true);
  assert.strictEqual('pri' in X.cleanRoute(fav('main', { pri: 'yes' })), false);
  assert.strictEqual('pri' in X.cleanRoute(fav('main')), false);
});

console.log('길 이름');
t('고속도로는 노선 번호보다 한글 이름(‘1’이 아니라 ‘경부고속도로’)', () => {
  assert.strictEqual(X.roadName(['1', '경부고속도로']), '경부고속도로');
  assert.strictEqual(X.roadName(['40', 'AH1']), 'AH1');
  assert.strictEqual(X.roadName(['40']), '40');
  assert.strictEqual(X.roadName(['세종대로']), '세종대로');
  assert.strictEqual(X.roadName([]), '');
  const trip = JSON.parse(JSON.stringify(T.hwy.trip));
  trip.legs[0].maneuvers[2].street_names = ['1', '도시고속화도로'];
  const r = X.normValhalla(trip, 0);
  assert(r.steps.some(s => s.name === '도시고속화도로') && !r.steps.some(s => s.name === '1'), r.steps.map(s => s.name).join());
});

console.log('원래 경로로 되돌아갈지');
t('5분(긴 길은 25%) 넘게 더 걸려야 ‘훨씬 오래’', () => {
  assert(!X.muchSlower(600, 400) && X.muchSlower(701, 400), '짧은 길: 5분');
  assert(!X.muchSlower(2400, 2000) && X.muchSlower(2600, 2000), '긴 길(33분): 25%');
  assert(!X.muchSlower(300, 0) && X.muchSlower(301, 0));
});

console.log(fails ? `\n${fails}개 실패` : `\nunit-routes: ${n}개 통과`);
process.exit(fails ? 1 : 0);
