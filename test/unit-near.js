// 검색 결과를 가까운 순으로(v6.7): node test/unit-near.js — 가게·경찰서·역 이름은 지어낸 것
const assert = require('assert');
const X = require('./load')(['00-util', '01-geo', '02-store', '04-search', '04b-vworld', '04c-near']);
let fails = 0, n = 0;
const t = (name, fn) => { n++; try { const r = fn(); if (r && r.then) return r.then(() => console.log('  ok  ', name), e => { fails++; console.log('  FAIL', name, '-', e.message); }); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };

const AT = { lat: 37.5665, lon: 126.978 };
// 내 위치에서 km 만큼, deg 쪽에 있는 곳
const P = (name, km, deg, cat = '', o = {}) => ({ name, addr: '', cat, src: 'vworld', lat: AT.lat + km / 111.2 * Math.cos(deg * Math.PI / 180), lon: AT.lon + km / (111.2 * Math.cos(AT.lat * Math.PI / 180)) * Math.sin(deg * Math.PI / 180), ...o });
const km = p => X.hav([AT.lon, AT.lat], [p.lon, p.lat]) / 1000;
const order = (q, L, many = X.manyPlaces(q, L)) => X.arrange({ q, match: L, pool: L, many }, AT);
const names = r => r.items.map(p => p.name);

(async () => {
  console.log('이름 견주기');
  t('띄어쓰기·점·괄호는 보지 않음', () => assert.strictEqual(X.fold('가온 커피(나래.다솜점)'), '가온커피나래다솜점'));
  t('낱말이 이름이나 주소에 모두 있어야 맞음', () => {
    const p = { name: '가온커피 중앙점', addr: '경기도 나래시 다솜로 3' }, w = q => X.hasWords(p, X.foldWords(q));
    assert(w('가온커피')); assert(w('나래 가온커피')); assert(w('가온 커피 중앙')); assert(!w('가온커피 라온')); assert(!w('마루커피'));
  });
  t('글자가 달라 견줄 수 없으면 맞는 것으로(영문 이름 ↔ 한글 검색어)', () => { assert(X.hasWords({ name: 'Gaon Coffee' }, ['가온커피'])); assert(X.hasWords({ name: '가온커피' }, ['gaon'])); assert(!X.hasWords({ name: 'GS25 나래점' }, ['cu'])); });
  t('같은 이름: 앞에 붙은 시·도, ‘역’이 빠진 역', () => {
    assert(X.sameName({ name: '서울가상경찰서' }, '가상경찰서')); assert(X.sameName({ name: '부산광역시가상경찰서' }, '가상경찰서')); assert(X.sameName({ name: '가상', cat: '역' }, '가상역'));
    assert(!X.sameName({ name: '가상', cat: '카페' }, '가상역')); assert(!X.sameName({ name: '서울가상경찰서나래파출소' }, '가상경찰서'));
  });
  t('짧은 말(공항·시청)은 시·도 이름을 떼지 않음', () => { assert(!X.sameName({ name: '제주공항' }, '공항')); assert(!X.sameName({ name: '서울시청' }, '시청')); assert(X.sameName({ name: '시청' }, '시청')); });
  t('뒤에 24·25가 붙으면 다른 가게, 24시·호점은 같은 가게', () => {
    const o = (a, k) => X.otherName({ name: a }, k);
    assert(o('가온마트24 나래점', '가온마트')); assert(!o('가온마트 나래점', '가온마트')); assert(!o('가온김밥 24시 나래점', '가온김밥')); assert(!o('가온마트 24호점', '가온마트')); assert(!o('가온반점0410 나래점', '가온반점')); assert(!o('가온마트24 나래점', '가온마트24'));
  });

  console.log('여러 곳에 있는 이름인가');
  const shops = [P('가온커피 가점', 170, 90), P('가온커피 나점', 265, 200), P('가온커피 다점', 0.4, 0), P('가온커피 라점', 3, 100)];
  t('지점 이름이 붙은 가게', () => assert(X.manyPlaces('가온커피', shops)));
  t('한 도시에 모여 있는 지점들도(나래 가온커피)', () => assert(X.manyPlaces('나래 가온커피', [P('가온커피 나래중앙점', 30, 0), P('가온커피 나래역점', 30.6, 1), P('가온커피 나래DT점', 31.4, 0)])));
  t('지점 이름이 없는 같은 이름 세 군데(지도 자료)', () => assert(X.manyPlaces('가온커피', [P('가온커피', 0.4, 0), P('가온커피', 1.4, 90), P('가온커피', 2.2, 200)])));
  t('흩어져 있는 흔한 말', () => assert(X.manyPlaces('보건소', [P('가상보건소', 5, 0), P('나래보건소', 40, 90), P('다솜보건소', 90, 180), P('라온보건소', 9, 200)])));
  const police = [P('서울가상경찰서', 9.7, 140, '경찰청'), P('가상경찰서.가상면허시험장정류장', 9.75, 140, '정류장'), P('가상경찰서면허시험장정류장', 9.6, 140, '정류장'), P('서울가상경찰서나래1파출소', 8.5, 120, '경찰청'), P('서울가상경찰서다솜1파출소', 9.9, 137, '경찰청'), P('가상경찰서(임시)입구', 9.8, 139, '미분류')];
  t('한 곳과 그 둘레(경찰서와 정류장·파출소)는 아님', () => assert(!X.manyPlaces('가상경찰서', police)));
  t('결과가 하나뿐이면 아님', () => assert(!X.manyPlaces('가온누리타워', [P('가온누리타워', 3, 0)])));

  console.log('줄 세우기');
  let r = order('가온커피', shops);
  t('지점이 많은 가게: 가까운 순', () => { assert.deepStrictEqual(names(r), ['가온커피 다점', '가온커피 라점', '가온커피 가점', '가온커피 나점']); assert.strictEqual(r.order, 'near'); assert(!r.pinned); });
  t('잘 맞는 순에는 검색 서버가 준 차례 그대로', () => assert.deepStrictEqual(r.match.map(p => p.name), shops.map(p => p.name)));
  r = order('가상경찰서', police);
  t('한 곳뿐인 이름: 그곳이 맨 위, 정류장은 맨 뒤', () => { assert.strictEqual(names(r)[0], '서울가상경찰서'); assert.strictEqual(names(r)[1], '서울가상경찰서나래1파출소'); assert(names(r).slice(-2).every(x => /정류장/.test(x))); assert(r.pinned); });
  t('맨 위에 둔 곳이 있으면 지도는 그 둘레만', () => assert(r.view.every(p => X.hav([p.lon, p.lat], [r.items[0].lon, r.items[0].lat]) <= 5000)));
  r = order('가상역', [P('가상역국밥 나래점', 4, 0, '한식'), P('가상', 316, 150, '역', { src: 'photon' }), P('가상역 광장', 316.1, 150), P('가상역국밥 다솜점', 60, 200, '한식'), P('가상역국밥 라온점', 90, 10, '한식')]);
  t('먼 역 이름을 찾으면 역이 맨 위(이름이 같은 식당이 가까이 있어도)', () => { assert.strictEqual(names(r)[0], '가상'); assert.strictEqual(names(r)[1], '가상역국밥 나래점'); assert(r.pinned); });
  r = order('가온마트', [P('가온마트', 200, 0, '마트', { src: 'photon' }), P('가온마트 나래점', 4, 0, '대형마트'), P('가온마트 다솜점', 9, 0, '대형마트'), P('가온마트24 라온점', 0.3, 0, '편의점'), P('가온마트 앞 정류장', 0.2, 0, '정류장')]);
  t('가게는 이름이 똑같아도 멀면 맨 위에 두지 않음. 24가 붙은 가게와 정류장은 뒤로', () => { assert.deepStrictEqual(names(r), ['가온마트 나래점', '가온마트 다솜점', '가온마트', '가온마트 앞 정류장', '가온마트24 라온점']); assert(!r.pinned); });
  r = order('가상 정류장', [P('나래 가상 정류장', 2, 0, '정류장'), P('가상 정류장', 1, 0, '정류장'), P('다솜 가상 정류장', 30, 0, '정류장'), P('라온 가상 정류장', 60, 0, '정류장')]);
  t('정류장을 찾을 때는 정류장도 가까운 순', () => assert.strictEqual(names(r)[0], '가상 정류장'));
  r = order('나래 가온커피', [P('가온커피 나래점', 30, 0), P('가온커피 나래역점', 31, 0), P('가온커피 다솜점', 1, 0), P('가온커피 나래공원점', 32, 0)]);
  t('낱말이 모두 맞는 곳이 먼저(지역 이름을 함께 쓴 때)', () => assert.deepStrictEqual(names(r), ['가온커피 나래점', '가온커피 나래역점', '가온커피 나래공원점', '가온커피 다솜점']));
  t('주소로 찾은 것·현재 위치를 모를 때는 차례를 바꾸지 않음', () => { const a = X.arrange({ q: '가온로 7', match: shops, byAddr: true }, AT), b = X.arrange({ q: '가온커피', match: shops, many: true }, null); assert.deepStrictEqual(a.items.map(p => p.name), shops.map(p => p.name)); assert(!a.near); assert(!b.near); assert.strictEqual(b.items[0].dist, null); });
  const lots = Array.from({ length: 35 }, (_, i) => P(`가온커피 ${i + 1}점`, 0.3 + ((i * 7) % 35) * 0.2, i * 40));
  r = order('가온커피', lots);
  t('스무 곳까지만, 거리는 늘 앞이 가까움', () => { assert.strictEqual(r.items.length, X.NEAR_SHOW); assert(r.more); r.items.forEach((p, i) => i && assert(p.dist >= r.items[i - 1].dist)); });
  t('움직인 뒤 다시 보면 새 위치로 줄 세움', () => { const at = { lat: AT.lat + 0.02, lon: AT.lon }, z = X.arrange({ q: '가온커피', match: shops, pool: shops, many: true }, at); assert.strictEqual(z.items[0].name, '가온커피 다점'); assert(Math.abs(z.items[0].dist - 1824) < 60, z.items[0].dist); });

  console.log('같은 곳 하나로');
  t('브이월드의 지점과 지도 자료의 이름만 있는 가게(100m 안)는 하나, 떨어져 있으면 둘', () => {
    const a = P('가온커피 나래점', 1, 0), near = P('가온커피', 1.06, 0, '', { src: 'photon' }), far = P('가온커피', 1.2, 0, '', { src: 'photon' });
    assert.deepStrictEqual([...X.mergePlaces([near, far], [a])].map(p => p.name + p.src), ['가온커피 나래점vworld', '가온커피photon']);
  });
  t('바로 옆에 있는 다른 지점은 따로', () => assert.strictEqual(X.mergePlaces([P('가온커피 나래점', 1, 0), P('가온커피 다솜점', 1.05, 0)]).length, 2));
  t('가게와 그 앞 정류장은 따로', () => assert.strictEqual(X.mergePlaces([P('가온커피앞정류장', 1, 0, '정류장'), P('가온커피', 1.02, 0, '카페', { src: 'photon' })]).length, 2));

  console.log('둘레 찾기: 네모를 줄이고 넓히기');
  // 가게가 놓인 자리로 답하는 가짜 서버. 한 번에 lim 곳까지, total 을 알려 주거나(브이월드) 모르거나(Photon)
  const server = (L, lim, tell = true) => { const log = []; const f = async d => { log.push(+d.toFixed(2)); const [w, s, e, nn] = X.boxAt(AT, d), hit = L.filter(p => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= nn); return { items: hit.slice(0, lim), total: tell ? hit.length : 0, full: tell ? hit.length > lim : hit.length >= lim }; }; f.log = log; return f; };
  const scatter = (cnt, r) => Array.from({ length: cnt }, (_, i) => P(`가온커피 ${i}점`, r * Math.sqrt((i * 0.6180339887) % 1), i * 137.5));
  const go = async (L, lim, start, tell, tries) => { const ask = server(L, lim, tell), errs = {}, g = await X.around(ask, start, () => true, null, errs, tries), inside = L.filter(p => km(p) <= g.km); return { g, log: ask.log, errs, miss: inside.filter(p => !g.items.includes(p)).length, inside: inside.length }; };
  await t('알맞게 있으면 한 번에', async () => { const x = await go(scatter(60, 12), 100, 10, true); assert.deepStrictEqual(x.log, [10]); assert.strictEqual(x.miss, 0); assert(x.inside >= 10); });
  await t('너무 많으면(10km 안 5,000곳) 네모를 줄여 가까운 곳을 빠짐없이', async () => { const x = await go(scatter(9000, 14), 100, 10, true); assert(x.log.length <= 3, x.log.join()); assert(x.g.km > 0.5 && x.g.km < 3, x.g.km); assert.strictEqual(x.miss, 0); assert(x.inside >= 20, x.inside); });
  await t('드물면 넓혀서', async () => { const x = await go(scatter(30, 60), 100, 10, true); assert(x.log.length >= 2 && x.log[1] === 50, x.log.join()); assert.strictEqual(x.miss, 0); assert(x.inside >= 10); });
  await t('곁에는 드물고 먼 도시에 몰려 있으면 그 사이 크기로', async () => { const x = await go([...scatter(3, 9), ...scatter(700, 8).map((p, i) => ({ ...p, lat: p.lat + 0.36, name: 'b' + i }))], 100, 10, true); assert(x.log.length <= 4, x.log.join()); assert.strictEqual(x.miss, 0); assert(x.g.km >= 10); });
  await t('모두 몇 곳인지 모르는 서버(Photon)도', async () => { const x = await go(scatter(900, 12), 50, 5, false, 3); assert(x.log.length <= 3, x.log.join()); assert.strictEqual(x.miss, 0); assert(x.inside >= 10, x.inside); });
  await t('아무 데도 없으면 몇 번 묻고 그만', async () => { const x = await go([], 100, 10, true); assert(x.log.length <= 3, x.log.join()); assert.strictEqual(x.g.items.length, 0); });
  await t('중간에 서버가 끊기면 받은 것만, 다음에 다시 찾게 표시', async () => { let i = 0; const L = scatter(4, 9), errs = {}; const g = await X.around(async () => { if (i++) throw new Error('끊김'); return { items: L, total: 4, full: false }; }, 10, () => true, null, errs); assert.strictEqual(g.items.length, 4); assert.strictEqual(errs.near, true); });
  await t('검색을 그만두면(새 검색) 곧바로 멈춤', async () => { await assert.rejects(X.around(async () => { throw new Error('그만'); }, 10, () => true, { aborted: true }, {})); });
  t('네모는 가운데에서 동서남북으로 같은 거리', () => { const [w, s, e, nn] = X.boxAt(AT, 5); assert(Math.abs(X.hav([w, AT.lat], [AT.lon, AT.lat]) - 5000) < 30); assert(Math.abs(X.hav([AT.lon, s], [AT.lon, nn]) - 10000) < 60); assert(e > w); assert.match(X.boxText([w, s, e, nn]), /^[\d.]+,[\d.]+,[\d.]+,[\d.]+$/); });

  console.log(fails ? `\n${fails}개 실패` : `\n가까운 순 ${n}개 통과`);
  process.exitCode = fails ? 1 : 0;
})();
