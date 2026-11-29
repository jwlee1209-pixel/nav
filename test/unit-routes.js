// 경로 목록 정리·지나는 길 시험: node test/unit-routes.js
//  · 같은 길 판단(약 30 m 격자로 겹침)
//  · 목록은 3가지(추천·가장 빠름·다른 길/운전 쉬운 길) — v2.5 와 같다
//  · 지도를 길게 눌러 찾은 ‘지나는 길’: 3가지 뒤에 넣은 차례대로, 이미 있던 길이면 그 길에 표시
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const X = load(['00-util', '01-geo', '02-store', '05-route', '06-phrase']);
let fails = 0, n = 0;
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };
const TS = new Date('2026-11-24T14:00:00+09:00').getTime();
const T = {}; F.manyTrips().forEach(o => { T[o.key] = o; });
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
t('서로 다른 가짜 길 12개는 모두 다른 길', () => {
  const keys = Object.keys(T).filter(k => k !== 'past');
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

console.log(fails ? `\n${fails}개 실패` : `\nunit-routes: ${n}개 통과`);
process.exit(fails ? 1 : 0);
