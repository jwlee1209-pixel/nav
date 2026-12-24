// 주유소·가스충전소 찾기(v6.8) 단위 시험: node test/unit-fuel.js — 주유소 이름과 자리는 지어낸 것
//  · 검색 칸의 말, 이름으로 알아보기(가스·전기차·상표·휴게소·방향)
//  · 앱에 든 목록 읽기, 겹치는 곳 하나로, 가까운 순, 가는 길 순(어느 쪽·지나친 곳·고속도로·왕복)
//  · 지도 자료 묻기(Photon·브이월드·Nominatim), 시골에서는 넓게, 받아 둔 것 다시 쓰기, 오류
//  · 앱에 넣는 진짜 목록(src/web/fuel.json)의 꼴: 나라 안, 겹침, 전화·사람 이름 없음
const assert = require('assert');
const fs = require('fs'), path = require('path');
const load = require('./load');
let fails = 0, n = 0;
const J = x => JSON.parse(JSON.stringify(x));
const t = async (name, fn) => { n++; try { await fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const err = async p => { try { await p; } catch (e) { return e; } throw new Error('오류가 나야 한다'); };
const NAMES = ['00-util', '01-geo', '02-store', '04-search', '04b-vworld', '04c-near', '05i-fuel', '07-guide', '07d-guidelines', '07e-facdata', '07f-facilities', '07c-gldata', '07i-subtime', '07g-subwaydata', '07h-subway'];
const A = { lat: 37.5665, lon: 126.978 };
// A 에서 동쪽 x m, 북쪽 y m
const at = (x, y) => ({ lat: +(A.lat + y / 111194.9).toFixed(6), lon: +(A.lon + x / (111194.9 * Math.cos(A.lat * Math.PI / 180))).toFixed(6) });
const ST = (name, x, y, o = {}) => ({ name, addr: '', b: '', tel: '', x: false, q: false, src: 'osm', gas: true, lpg: false, ...at(x, y), ...o });

function make(answer = () => new Error('down'), { vw = null, ctx = {} } = {}) {
  const calls = [], window = {};
  const fetch = async url => { calls.push(String(url)); const a = await answer(String(url)); if (a instanceof Error) throw a; const s = typeof a === 'string' ? { status: 200, text: a } : a; return { ok: s.status < 400, status: s.status, text: async () => s.text }; };
  const document = { createElement: () => ({ remove() {} }), head: { appendChild(s) { const u = new URL(s.src); calls.push('vworld ' + u.searchParams.get('query') + ' ' + u.searchParams.get('bbox')); setTimeout(() => { const a = vw && vw(u); if (a) window[u.searchParams.get('callback')](a); else s.onerror(); }, 0); } } };
  const Y = load(NAMES, { fetch, window, document, location: { protocol: 'https:', href: 'https://navi.test/', origin: 'https://navi.test' }, AbortController, S: { me: null }, ...ctx });
  if (vw) Y.store.settings.vworldKey = 'TESTKEY';
  return { Y, calls };
}
const ph = L => JSON.stringify({ features: L.map(x => ({ geometry: { coordinates: [x.lon, x.lat] }, properties: { ...(x.name ? { name: x.name } : {}), osm_key: 'amenity', osm_value: 'fuel', street: x.street, city: '서울', type: 'house' } })) });
const vwAns = L => ({ response: L.length ? { status: 'OK', record: { total: String(L.total || L.length) }, result: { items: L.map(x => ({ title: x.name, category: x.cat || '교통시설 > 주유소', address: { road: x.addr || '', parcel: '' }, point: { x: String(x.lon), y: String(x.lat) } })) } } : { status: 'NOT_FOUND' } });
// 점들을 잇는 길과 단계 이름(고속도로는 이름으로 안다)
function road(X, pts, names) {
  const coords = [], steps = [];
  pts.forEach((p, i) => { if (i < names.length) steps.push({ idx: coords.length ? coords.length - 1 : 0, name: names[i] }); if (!i) { coords.push(p); return; } const a = pts[i - 1], d = X.hav(a, p), k = Math.max(1, Math.round(d / 100)); if (i < names.length) steps[steps.length - 1].idx = coords.length - 1 + k; for (let j = 1; j <= k; j++) coords.push([a[0] + (p[0] - a[0]) * j / k, a[1] + (p[1] - a[1]) * j / k]); });
  const cum = X.cumDist ? X.cumDist(coords) : coords.reduce((c, p, i) => { c.push(i ? c[i - 1] + X.hav(coords[i - 1], p) : 0); return c; }, []);
  steps.forEach(s => { s.at = cum[s.idx]; s.kind = 'continue'; });
  return { coords, cum, steps, mode: 'car' };
}
const ll = (x, y) => { const p = at(x, y); return [p.lon, p.lat]; };
const DB = { v: 1, gas: { at: '2026-10', src: '시험자료', n: 4, reg: ['서울 가상구', '경기 나래시'], t: ['가온주유소|456650|297800|S|0|다솜로 12', '나래(부산방향)주유소|456750|297900|A|1|가온고속도로 3||x', '섬마을주유소|456850|298000||1|라온면 섬길 1|031-000-0000|?', '한별주유소/충전소|456950|298100|G|0|한별로 7'].join('\n') } };

(async () => {
  const X = make().Y;
  console.log('검색 칸의 말');
  await t('이것만 적으면 바로 목록: 주유소·기름·LPG·엘피지·가스충전소', () => {
    for (const q of ['주유소', ' 주유소 ', '가까운 주유소', '근처 주유소 찾기', '셀프주유소', '알뜰 주유소', '기름집', '주유', '가는 길 주유소', '싼 주유소', '내 주변 주유소']) assert.strictEqual(X.fuelAsk(q), 'gas', q);
    for (const q of ['LPG', 'lpg 충전소', '엘피지', '엘피지충전소', '가스충전소', '가스 충전소', '가까운 가스충전소', 'LPG가스충전소', '자동차 가스충전소', '가스충전', 'E1 충전소', 'SK가스 충전소']) assert.strictEqual(X.fuelAsk(q), 'lpg', q);
  });
  await t('이름이 붙은 곳이나 다른 것은 보통 검색으로', () => { for (const q of ['가온주유소', '나래 주유소', '전기차 충전소', '수소충전소', '충전소', '경유지', '가스안전공사', '도시가스', '주유소사거리', '휴대폰 충전', '']) assert.strictEqual(X.fuelAsk(q), '', q); });
  await t('그래도 주유소·LPG가 들어 있으면 목록 단추를 보여 준다', () => {
    assert.deepStrictEqual(['가온주유소', '나래시 lpg', '충전소', '휘발유'].map(X.fuelWord), ['gas', 'lpg', 'lpg', 'gas']);
    for (const q of ['전기차 충전소', '휴대폰 충전소', '수소충전소', '보조배터리', '가온커피', '시청']) assert.strictEqual(X.fuelWord(q), '', q);
  });

  console.log('이름으로 알아보기');
  const kinds = s => { const k = X.fuelKinds(s); return (k.gas ? 'G' : '') + (k.lpg ? 'L' : ''); };
  await t('주유소·가스충전소·둘 다', () => { for (const [s, k] of [['가온주유소', 'G'], ['라온에너지', 'G'], ['', 'G'], ['가온충전소', 'L'], ['E1 나래', 'L'], ['SK가스 다솜충전소', 'L'], ['나래LPG', 'L'], ['가온주유소/충전소', 'GL'], ['GS칼텍스 가온', 'G']]) assert.strictEqual(kinds(s), k, s); });
  await t('전기차·수소·버스(천연가스) 충전소는 아무것도 아님. 전기차 충전기가 있는 주유소는 주유소', () => { for (const [s, k] of [['가온전기차충전소', ''], ['나래 EV 충전소', ''], ['다솜수소충전소', ''], ['라온 CNG충전소', ''], ['천연가스충전소', ''], ['가온주유소(전기차충전소)', 'G']]) assert.strictEqual(kinds(s), k, s); });
  await t('상표', () => { for (const [s, b] of [['SK에너지 가온주유소', 'S'], ['지에스칼텍스 나래', 'G'], ['HD현대오일뱅크 다솜', 'H'], ['S-OIL 라온', 'O'], ['에쓰오일', 'O'], ['가온알뜰주유소', 'A'], ['나래농협주유소', 'N'], ['E1 가온충전소', 'E'], ['가온주유소', ''], ['SE12', '']]) assert.strictEqual(X.fuelBrand(s), b, s); });
  await t('방향: (부산방향)·(상)·상행', () => assert.deepStrictEqual(['나래(부산방향)주유소', '여래(상)주유소', '가온휴게소주유소(하행)', '다솜휴게소 서울 방면', '가온주유소'].map(X.fuelDir), ['부산', '상', '하', '서울', '']));
  await t('고속도로 안: 주소가 고속도로, 이름에 방향, 휴게소 곁의 휴게소 이름', () => {
    const f = X.fuelXway, R = [35.365, 127.105];      // 강천산휴게소 자리
    assert(f('가온주유소', '경기 나래시 가온고속도로 12', 37.5, 127)); assert(f('나래주유소(서울방향)', '', 37.5, 127)); assert(f('강천산주유소', '', ...R)); assert(f('강천산(하)주유소', '', ...R));
    assert(!f('가온주유소', '다솜로 1', ...R)); assert(!f('강천산주유소', '다솜로 1', 37.5, 127)); assert(!f('가온주유소', '다솜로 1', 37.5665, 126.978));
  });

  console.log('앱에 든 목록');
  await t('한 줄 읽기: 자리·상표·지역과 주소·전화·표시', () => {
    const Y = make().Y; Y.FuelDB.decode(DB);
    assert.deepStrictEqual(J(Y.FuelDB.gas[0]), { name: '가온주유소', lat: 37.5665, lon: 126.978, b: 'S', addr: '서울 가상구 다솜로 12', tel: '', gas: true, lpg: false, x: false, q: false, src: 'db' });
    assert.deepStrictEqual(J(Y.FuelDB.gas.map(x => [x.x, x.q, x.tel].join())), ['false,false,', 'true,false,', 'false,true,031-000-0000', 'false,false,']);
    assert.strictEqual(Y.FuelDB.at.gas, '2026-10');
  });
  await t('‘주유소/충전소’로 적힌 곳은 가스충전소에도', () => { const Y = make().Y; Y.FuelDB.decode(DB); assert.deepStrictEqual(J(Y.FuelDB.of('lpg').map(x => x.name)), ['한별주유소/충전소']); assert.strictEqual(Y.FuelDB.of('gas').length, 4); });
  await t('받기: 한 번만, 못 받으면 까닭을 남기고 다음에 다시', async () => {
    let up = false; const { Y, calls } = make(() => (up ? JSON.stringify(DB) : new Error('down')));
    await Y.FuelDB.load(); assert(Y.FuelDB.err && !Y.FuelDB.ready); up = true; await Y.FuelDB.load(); assert(Y.FuelDB.ready && !Y.FuelDB.err); await Y.FuelDB.load(); assert.deepStrictEqual(calls, ['fuel.json', 'fuel.json']);
  });
  await t('파일로 연 화면에서는 묻지 않는다', async () => { const { Y, calls } = make(undefined, { ctx: { location: { protocol: 'file:', href: 'file:///a.html' } } }); await Y.FuelDB.load(); assert.deepStrictEqual([Y.FuelDB.err, calls.length], ['localfile', 0]); });

  console.log('겹치는 곳 하나로');
  const M = (...L) => J(X.fuelMerge(L)).map(x => x.name);
  await t('같은 자리(30m)·이름이 같은 150m 안은 하나, 앱에 든 것이 남는다', () => {
    assert.deepStrictEqual(M(ST('SK에너지', 10, 0, { b: 'S' }), ST('가온주유소', 0, 0, { src: 'db' })), ['가온주유소']);
    assert.deepStrictEqual(M(ST('SK에너지 가온주유소', 120, 0), ST('가온셀프주유소', 0, 0, { src: 'db' })), ['가온셀프주유소']);
    assert.deepStrictEqual(M(ST('GS칼텍스', 70, 0, { b: 'G' }), ST('나래주유소', 0, 0, { src: 'db', b: 'G' })), ['나래주유소']);
  });
  await t('길 건너 다른 주유소, 상표가 다른 곳, 먼 같은 이름은 따로', () => {
    assert.strictEqual(M(ST('가온주유소', 0, 0), ST('나래주유소', 60, 0)).length, 2);
    assert.strictEqual(M(ST('GS칼텍스', 70, 0, { b: 'G' }), ST('나래주유소', 0, 0, { b: 'S' })).length, 2);
    assert.strictEqual(M(ST('가온주유소', 0, 0), ST('가온주유소', 400, 0)).length, 2);
  });
  await t('마주 보는 상행·하행 휴게소는 가까워도 둘', () => assert.strictEqual(M(ST('나래(부산방향)주유소', 0, 0), ST('나래(서울방향)주유소', 25, 0)).length, 2));
  await t('빈칸은 다른 자료로 채우고, 지도 자료에도 있으면 ‘영업 확인’을 뗀다. 원래 것은 건드리지 않는다', () => {
    const a = ST('가온주유소', 0, 0, { src: 'db', q: true }), b = ST('GS칼텍스 가온주유소', 20, 0, { b: 'G', addr: '다솜로 1', lpg: true, x: true }), r = X.fuelMerge([a], [b]);
    assert.deepStrictEqual([r.length, r[0].b, r[0].addr, r[0].q, r[0].lpg, r[0].x], [1, 'G', '다솜로 1', false, true, true]); assert.deepStrictEqual([a.b, a.q, a.lpg], ['', true, false]);
  });

  console.log('가까운 순');
  await t('가까운 것부터, 고속도로 안은 따로, 30km 넘는 곳과 다른 종류는 뺀다', () => {
    const L = [ST('멀리', 0, 31000), ST('셋째', 0, 9000), ST('첫째', 300, 0), ST('둘째', 0, -1200), ST('가스', 0, 100, { gas: false, lpg: true }), ST('휴게(서울방향)', 0, 500, { x: true })];
    const r = X.fuelNear(A, 'gas', L); assert.deepStrictEqual([r.list.map(x => x.name).join(), r.xway.map(x => x.name).join(), Math.round(r.list[0].d)], ['첫째,둘째,셋째', '휴게(서울방향)', 300]);
    assert.deepStrictEqual(X.fuelNear(A, 'lpg', L).list.map(x => x.name).join(), '가스');
  });
  await t('앱에 든 것과 지도 자료를 함께', () => { const Y = make().Y; Y.FuelDB.decode(DB); assert.deepStrictEqual(Y.fuelNear(A, 'gas', [ST('SK에너지', 5, 5, { b: 'S' }), ST('새주유소', 700, 0)]).list.map(x => x.name).join(), '가온주유소,섬마을주유소,한별주유소/충전소,새주유소'); });

  console.log('가는 길');
  const N = road(X, [ll(0, 0), ll(0, 10000)], ['다솜로']);      // 북쪽으로 10km
  const way = (r, L, from = 0, k = 'gas', Y = X) => Y.fuelWay(r, k, L, from).map(x => x.name).join();
  await t('지나는 차례로, 길 곁(250m)만, 어느 쪽인지', () => {
    const L = [ST('뒤', 30, 8000), ST('앞', -40, 2000), ST('곁길', 200, 5000), ST('먼곳', 400, 3000)], r = X.fuelWay(N, 'gas', L);
    assert.deepStrictEqual(J(r.map(x => [x.name, Math.round(x.at / 100) / 10, Math.round(x.off / 10) * 10])), [['앞', 2, -40], ['곁길', 5, 200], ['뒤', 8, 30]]);
  });
  await t('이미 지나친 곳은 빼고, 남은 길에서 가까운 순', () => { const L = [ST('뒤', 30, 8000), ST('앞', -40, 2000)]; assert.strictEqual(way(N, L, 2100), '뒤'); assert.strictEqual(way(N, L, 1990), '앞,뒤'); assert.strictEqual(way(N, L, 9000), ''); assert.strictEqual(way(N, L, 2010), '뒤', '방금 지나친 곳'); });
  await t('같은 길을 되돌아오면 먼저 지나는 쪽', () => { const U = road(X, [ll(0, 0), ll(0, 4000), ll(20, 4000), ll(20, 0)], ['다솜로', '가온로', '다솜로']); const r = X.fuelWay(U, 'gas', [ST('사이', 50, 1000)]); assert.strictEqual(r.length, 1); assert(Math.abs(r[0].at - 1000) < 30, String(r[0].at)); const q = X.fuelWay(U, 'gas', [ST('사이', 50, 1000)], 1500); assert(Math.abs(q[0].at - 7020) < 40, `지나친 뒤에는 돌아오는 길에서 ${q[0].at}`); });
  await t('고속도로 구간에서는 바깥 주유소를 빼고, 일반 도로에서는 고속도로 안의 것을 뺀다', () => {
    const H = road(X, [ll(0, 0), ll(0, 3000), ll(0, 8000), ll(0, 10000)], ['다솜로', '가온고속도로', '나래로']);
    const L = [ST('시내', 30, 1000), ST('바깥', 30, 5000), ST('나온뒤', 30, 9000), ST('안(북쪽방향)', 60, 6000, { x: true }), ST('건너(남쪽방향)', -60, 6100, { x: true }), ST('엉뚱(북쪽방향)', 30, 2000, { x: true })];
    assert.strictEqual(way(H, L), '시내,안(북쪽방향),나온뒤');
  });
  await t('휴게소: 진행 방향의 것만, 주유는 F·LPG 는 L 이 있는 곳. 상표는 그 휴게소 주유소에서', () => {
    // 광주대구고속도로를 동쪽으로 — 강천산휴게소(대구 방향)
    const c = [(127.105451 + 127.104757) / 2, (35.36575 + 35.364369) / 2], e = [127.145552, 35.362324], w = [c[0] - (e[0] - c[0]), c[1] - (e[1] - c[1])], H = road(X, [w, e], ['광주대구고속도로']);
    const L = [{ ...ST('강천산(대구방향)주유소', 0, 0), lon: 127.1047, lat: 35.3642, b: 'A', x: true }], r = X.fuelWay(H, 'gas', L);
    assert.deepStrictEqual(J(r.map(x => [x.name, x.b, x.x, x.addr])), [['강천산휴게소(대구방향)', 'A', true, '광주대구고속도로']]);
    const back = X.fuelWay(road(X, [e, w], ['광주대구고속도로']), 'gas', L); assert.deepStrictEqual(J(back.map(x => [x.name, x.b])), [['강천산휴게소(광주방향)', '']]);
  });
  await t('앞에 이미 넣은 경유지가 몇 곳인지(그 뒤에 넣는다)', () => { const r = { steps: [{ kind: 'depart', at: 0 }, { kind: 'waypoint', at: 3000 }, { kind: 'turn', at: 3500 }, { kind: 'waypoint', at: 7000 }, { kind: 'arrive', at: 9000 }] }; assert.deepStrictEqual([[0, 1000], [0, 5000], [0, 8000], [4000, 8000], [4000, 5000]].map(([f, a]) => X.fuelAfter(r, f, a)).join(), '0,1,2,1,0'); });
  await t('지도 자료를 물을 자리: 7km 마다, 다섯 곳까지, 고속도로 위는 건너뛴다', () => {
    const S = (r, f) => J(X.fuelSpots(r, f).map(x => Math.round(x.at / 100) / 10));
    assert.deepStrictEqual(S(N, 0), [0, 7]); assert.deepStrictEqual(S(N, 5000), [5]);
    const H = road(X, [ll(0, 0), ll(0, 3000), ll(0, 60000), ll(0, 64000)], ['다솜로', '가온고속도로', '나래로']); assert.deepStrictEqual(S(H, 0), [0, 60]); assert.deepStrictEqual(S(H, 4000), [60]);
    assert.strictEqual(S(road(X, [ll(0, 0), ll(0, 90000)], ['다솜로']), 0).length, 5); assert.deepStrictEqual(S(road(X, [ll(0, 0), ll(0, 90000)], ['가온고속도로']), 0), []);
  });

  console.log('지도 자료에서 찾기');
  const three = [{ name: 'SK에너지 가온주유소', ...at(100, 0), street: '다솜로' }, { name: '나래충전소', ...at(500, 0), street: '가온로' }, { ...at(900, 0), street: '이름없는길' }, { name: '다솜주유소', ...at(1500, 0), street: '한별로' }, { name: '라온수소충전소', ...at(50, 0), street: '한별로' }];
  const got = async (Y, k, o = {}) => { const L = []; await Y.fuelLive(A, k, { onPart: r => L.push(...r), ...o }); return J(Y.fuelNear(A, k, L).list); };
  await t('Photon 에 종류로 묻기: 둘레 5km 50곳. 이름이 없는 곳은 ‘주유소’와 길 이름', async () => {
    const { Y, calls } = make(() => ph([...three, ...[1, 2, 3].map(i => ({ name: `한별${i}주유소`, ...at(0, 2000 + i * 300) }))])), L = await got(Y, 'gas');
    assert.deepStrictEqual(L.slice(0, 3).map(x => [x.name, x.b]), [['SK에너지 가온주유소', 'S'], ['주유소', ''], ['다솜주유소', '']]); assert.match(L[1].addr, /이름없는길/); assert.strictEqual(L.length, 6);
    assert(/\/reverse\?lat=37\.56650&lon=126\.97800&radius=5&limit=50&lang=default&osm_tag=amenity:fuel$/.test(calls[0]), calls[0]); assert.strictEqual(calls.length, 1);
  });
  await t('같은 답에서 가스충전소만(수소는 빼고). 세 곳이 안 되면 20km까지 한 번 더', async () => { const { Y, calls } = make(() => ph(three)), L = await got(Y, 'lpg'); assert.deepStrictEqual(L.map(x => x.name), ['나래충전소']); assert.deepStrictEqual(calls.map(u => new URL(u).searchParams.get('radius')), ['5', '20']); });
  await t('넓게 찾는 것이 되지 않아도 먼저 받은 것은 보여 준다', async () => { let i = 0; const { Y, calls } = make(() => (i++ ? new Error('down') : ph(three))), L = await got(Y, 'lpg'); assert.deepStrictEqual(L.map(x => x.name), ['나래충전소']); assert.strictEqual(calls.length, 2, '넓게 찾기까지만. Nominatim 은 부르지 않는다'); });
  await t('10분 안에 같은 자리에서는 다시 묻지 않는다(종류를 바꿔도)', async () => { const { Y, calls } = make(() => ph(three)); await got(Y, 'lpg'); await got(Y, 'gas'); await got(Y, 'lpg'); assert.strictEqual(calls.length, 2); });
  await t('Photon 이 되지 않으면 Nominatim 에서 종류로, 둘 다 안 되면 오류', async () => {
    const N1 = JSON.stringify([{ ...J(at(300, 0)), lat: String(at(300, 0).lat), lon: String(at(300, 0).lon), name: '', category: 'amenity', type: 'fuel', address: { road: '가온로', house_number: '7', city: '서울' } }]);
    const { Y, calls } = make(u => (/photon/.test(u) ? new Error('down') : N1)), L = await got(Y, 'gas'); assert.deepStrictEqual(L.map(x => x.name), ['주유소']); assert.match(L[0].addr, /가온로 7/); assert(/bounded=1&viewbox=.*&q=%5Bamenity%3Dfuel%5D$/.test(calls[1]), calls[1]);
    const Z = make(); assert((await err(got(Z.Y, 'gas'))).kind === 'network');
  });
  await t('브이월드 키가 있으면: 주유소는 한 낱말, 가스충전소는 세 낱말. 전기차 충전소와 사무실은 거른다', async () => {
    const vw = u => { const q = u.searchParams.get('query'); return vwAns({ 주유소: [{ name: '한별주유소', ...at(0, 700), addr: '서울 가상구 한별로 1' }, { name: '주유소사거리', cat: '교통시설 > 교차로', ...at(0, 100) }], LPG: [{ name: '나래LPG충전소', ...at(0, 900) }, { name: '가온LPG판매', ...at(0, 950) }], 가스충전소: [{ name: '나래LPG충전소', ...at(0, 900) }], 충전소: [{ name: '라온아파트 전기차충전소', ...at(0, 200) }, { name: '다솜타워', cat: '전기차충전소', ...at(0, 210) }, { name: '다솜충전소', ...at(0, 1300) }] }[q] || []); };
    const a = make(() => ph([]), { vw }), L = await got(a.Y, 'gas'); assert(L.some(x => x.name === '한별주유소')); assert.strictEqual(L[0].src, 'vworld');
    const b = make(() => ph([]), { vw }), G = await got(b.Y, 'lpg'); assert.deepStrictEqual(G.map(x => x.name), ['나래LPG충전소', '다솜충전소']);
    assert.deepStrictEqual([...new Set(b.calls.filter(s => /^vworld/.test(s)).map(s => s.split(' ')[1]))].sort(), ['LPG', '가스충전소', '충전소']);
  });
  await t('브이월드가 막혀도 지도 자료로', async () => { const { Y } = make(() => ph(three), { vw: () => null }); assert((await got(Y, 'gas')).length === 3); });
  await t('가는 길: 자리마다 묻고 받는 대로 넘긴다. 하나라도 되면 오류가 아니고, 고속도로뿐이면 묻지 않는다', async () => {
    let k = 0; const { Y, calls } = make(() => (k++ ? ph(three) : new Error('down'))), L = []; await Y.fuelLiveWay(road(Y, [ll(0, 0), ll(0, 10000)], ['다솜로']), 'gas', 0, { onPart: r => L.push(...r) }); assert.strictEqual(calls.length, 2); assert(L.length > 0);
    const Z = make(); assert((await err(Z.Y.fuelLiveWay(road(Z.Y, [ll(0, 0), ll(0, 3000)], ['다솜로']), 'gas', 0))).kind === 'network');
    const H = make(); await H.Y.fuelLiveWay(road(H.Y, [ll(0, 0), ll(0, 30000)], ['가온고속도로']), 'gas', 0); assert.strictEqual(H.calls.length, 0);
  });

  console.log('앱·지도 앱으로');
  await t('오피넷 앱과 지도 앱 주소', () => { assert.deepStrictEqual([X.OPINET_APP.aos, X.OPINET_APP.ios], ['com.lge.opinet', '373670219']); const L = X.mapLinks('가온주유소 가상구', A); assert(L.kakaoIntent.startsWith(`intent://search?q=${encodeURIComponent('가온주유소 가상구')}&p=37.566500,126.978000#Intent;scheme=kakaomap;`), L.kakaoIntent); assert.strictEqual(L.naverWeb, `https://map.naver.com/p/search/${encodeURIComponent('가온주유소 가상구')}`); });

  console.log('앱에 넣는 진짜 목록');
  const raw = fs.readFileSync(path.join(__dirname, '../src/web/fuel.json'), 'utf8'), real = JSON.parse(raw), R = make().Y; R.FuelDB.decode(real);
  await t(`주유소 ${real.gas.n}곳: 모두 나라 안, 이름과 지역이 있음`, () => { assert.strictEqual(R.FuelDB.gas.length, real.gas.n); assert(real.gas.n > 4500); for (const x of R.FuelDB.gas) { assert(x.lat > 33 && x.lat < 38.7 && x.lon > 124.5 && x.lon < 132 && x.name.length > 1 && /^\S+/.test(x.addr) && !/undefined|NaN/.test(x.addr + x.name), JSON.stringify(x)); assert(x.gas); } });
  await t('휴대전화 번호와 대표자 이름 칸이 없다', () => { assert(!/\|01[016789]-?\d{3,4}/.test(raw)); for (const l of real.gas.t.split('\n')) assert(l.split('|').length <= 8, l); });
  await t('같은 자리에 겹친 줄이 없다', () => { const g = new Map(); let bad = 0; for (const x of R.FuelDB.gas) { const k = `${x.lat.toFixed(4)},${x.lon.toFixed(4)},${X.fuelDir(x.name)}`; if (g.has(k)) bad++; g.set(k, x); } assert(bad <= 3, `겹침 ${bad}`); });
  await t('셈이 빠르다: 가까운 순과 300km 길을 합쳐 0.6초 안', () => { const P = []; for (let i = 0; i <= 30; i++) P.push([126.98 + i * 0.07, 37.5 - i * 0.075]); const r = road(R, P, ['다솜로']), s = Date.now(); R.fuelNear(A, 'gas', []); R.fuelWay(r, 'gas', [], 0); assert(Date.now() - s < 600, `${Date.now() - s}ms`); });
  if (real.lpg) await t(`가스충전소 ${real.lpg.n}곳: 모두 나라 안`, () => { assert.strictEqual(R.FuelDB.lpg.length, real.lpg.n); for (const x of R.FuelDB.lpg) assert(x.lat > 33 && x.lat < 38.7 && x.lon > 124.5 && x.lon < 132 && x.lpg, JSON.stringify(x)); });

  console.log(fails ? `\n실패 ${fails} / ${n}` : `\n모두 통과 ${n}`);
  process.exit(fails ? 1 : 0);
})();
