// 저장(v7.0) 시험: node test/unit-store.js
//  · 두 창에 열어 두었을 때: 먼저 연 창이 다른 창에서 넣은 것을 지우지 않고, 지운 것을 되살리지 않는다
//  · 다른 창이 저장했다는 것을 알면 이 창의 자료·주행 목록에도
//  · 모두 초기화: 찾아본 말·받아 둔 역 자료까지
//  · 저장할 자리가 꽉 찼을 때(v7.3): 다시 받을 수 있는 것부터 비우고, 그래도 안 되면 알린다
const assert = require('assert');
const load = require('./load');
let fails = 0, n = 0;
const t = async (name, fn) => { try { await fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };
const J = x => JSON.stringify(x), same = (a, b, m = '') => assert(J(a) === J(b), `${m} ${J(a)} ≠ ${J(b)}`);

// 같은 저장소를 나눠 쓰는 창들. 창 하나 = 앱 소스를 따로 불러온 실행 공간
function browser(init = {}) {
  const m = new Map(Object.entries(init));
  const localStorage = new Proxy({ getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } },
    { ownKeys: o => [...m.keys()], getOwnPropertyDescriptor: (o, k) => (m.has(k) ? { enumerable: true, configurable: true, value: m.get(k) } : undefined) });
  return { m, open: () => { const X = load(['00-util', '01-geo', '02-store', '05-route'], { localStorage }); X.loadStore(); return X; } };
}
const place = (name, i, o = {}) => ({ id: 'p' + i, name, addr: '', lat: 37 + i / 100, lon: 127 + i / 100, ts: 1e12 + i, ...o });
const names = l => l.map(x => x.name).join(',');
const START = J({ settings: { fuelEff: 12 }, home: place('우리 아파트', 1), work: null, favs: [place('가', 2), place('나', 3)], recents: [place('최근1', 4)], trips: [], froutes: [], roads: { '다온로|day': { r: 1.2, n: 3, t: 5 } }, view: { c: [127, 37], z: 12 }, scache: [['카페', 1, []]], meta: { ko: 1 } });
const two = () => { const b = browser({ 'gilnavi.v1': START }); return [b.open(), b.open(), b]; };
const saved = b => JSON.parse(b.m.get('gilnavi.v1'));

(async () => {
  console.log('두 창');
  await t('먼저 연 창이 지도만 움직여도 다른 창에서 넣은 즐겨찾기·집·설정이 남는다(v6.9 까지는 지워짐)', () => {
    const [A, B, b] = two();
    B.store.favs = [B.cleanPlace(place('새로 넣은 곳', 9)), ...B.store.favs]; B.store.work = B.cleanPlace(place('일터', 8)); B.store.settings.fuelEff = 15; B.saveStore(true);
    A.store.view = { c: [128, 36], z: 9 }; A.saveStore(true);
    const s = saved(b);
    same([names(s.favs), s.work.name, s.settings.fuelEff, s.view.z], ['새로 넣은 곳,가,나', '일터', 15, 9]);
    same([names(A.store.favs), A.store.settings.fuelEff], ['새로 넣은 곳,가,나', 15], '그 창에서도 보인다');
  });
  await t('양쪽에서 넣고 지운 것을 모두 살린다', () => {
    const [A, B, b] = two();
    B.store.favs = [B.cleanPlace(place('B가 넣음', 9)), ...B.store.favs.filter(x => x.name !== '가')]; B.saveStore(true);
    A.store.favs = [A.cleanPlace(place('A가 넣음', 7)), ...A.store.favs.filter(x => x.name !== '나')]; A.saveStore(true);
    same(names(saved(b).favs), 'B가 넣음,A가 넣음');
    B.saveStore(true);
    same(names(saved(b).favs), 'B가 넣음,A가 넣음', 'B 가 다시 저장해도 지운 것이 되살아나지 않는다');
  });
  await t('한쪽에서 고친 이름·메모는 고친 쪽, 같은 것을 둘 다 고쳤으면 나중에 저장한 창', () => {
    const [A, B, b] = two();
    B.store.favs[0].name = '가(메모)'; B.store.favs[1].memo = 'B 메모'; B.saveStore(true);
    A.store.favs[1].memo = 'A 메모'; A.saveStore(true);
    same(saved(b).favs.map(x => [x.name, x.memo]), [['가(메모)', null], ['나', 'A 메모']].map(([p, q]) => [p, q == null ? undefined : q]));
  });
  await t('차례만 바꾼 것·모두 지운 것도 그대로 따라간다', () => {
    let [A, B, b] = two();
    B.store.favs.reverse(); B.saveStore(true); A.saveStore(true);
    same(names(saved(b).favs), '나,가');
    B.store.favs = []; B.store.recents = []; B.store.roads = {}; B.saveStore(true); A.saveStore(true);
    const s = saved(b); same([s.favs, s.recents, s.roads], [[], [], {}]);
  });
  await t('최근 목적지·도로 학습·한 번만 하는 표시도 양쪽 것을 합친다', () => {
    const [A, B, b] = two();
    B.addRecent(place('B가 간 곳', 20, { ts: 2e12 })); B.learnRoad('마루로', 'day', 1.5, 7); B.store.meta = { ...B.store.meta, bkNo: 1 }; B.saveStore(true);
    A.addRecent(place('A가 간 곳', 21, { ts: 3e12 })); A.learnRoad('다온로', 'day', 2, 9); A.saveStore(true);
    const s = saved(b);
    same(names(s.recents), 'B가 간 곳,A가 간 곳,최근1');
    same([Object.keys(s.roads).sort(), s.roads['다온로|day'].n, s.meta], [['다온로|day', '마루로|day'], 4, { ko: 1, bkNo: 1 }]);
  });
  await t('다른 창이 저장하지 않았으면 합치지 않고, 저장된 글이 깨졌으면 이 창 것으로', () => {
    const [A, B, b] = two();
    assert.strictEqual(A.pullStore(), false);
    B.store.favs = []; B.saveStore(true);
    assert.strictEqual(A.pullStore(), true); assert.strictEqual(A.pullStore(), false);
    b.m.set('gilnavi.v1', '{깨진'); A.store.favs = [A.cleanPlace(place('남김', 5))]; A.saveStore(true);
    same(names(saved(b).favs), '남김');
  });
  await t('열려 있는 화면이 붙들고 있는 장소는 내용이 같으면 바꿔치지 않는다', () => {
    const [A, B] = two(), keep = A.store.favs[1];
    B.store.favs = [B.cleanPlace(place('새 곳', 9)), ...B.store.favs]; B.saveStore(true);
    A.pullStore();
    assert.strictEqual(A.store.favs[2], keep);
  });
  await t('즐겨찾는 경로·주행 기록도(기록은 이른 것부터 300건까지)', () => {
    const [A, B, b] = two();
    const tr = (id, ts) => ({ id, ts, pred: 100, act: 110, dest: { name: '가' } });
    const fr = id => ({ id, name: id, memo: '', from: place('가', 2), dest: place('나', 3), track: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', len: 5000, roads: [], mode: 'car', ts: 1e12 });
    assert(B.cleanRoute(fr('r1')), '시험용 경로 꼴');
    B.store.froutes = [B.cleanRoute(fr('r1'))]; B.addTrip(tr('t2', 200)); A.store.froutes = [A.cleanRoute(fr('r2'))]; A.addTrip(tr('t1', 100)); A.saveStore(true);
    const s = saved(b);
    same([s.froutes.map(x => x.id), s.trips.map(x => x.id)], [['r1', 'r2'], ['t1', 't2']]);
    for (let i = 0; i < 305; i++) B.store.trips.push(tr('u' + i, 1000 + i));
    B.saveStore(true); A.saveStore(true);
    const u = saved(b).trips; same([u.length, u[299].id], [300, 'u304']);
  });
  await t('다른 창에서 끝난 주행은 이 창의 목록에도 나오고, 거기서 지운 것은 빠진다', async () => {
    const [A, B] = two(); await A.archLoad(); await B.archLoad();
    const tr = (id, ts) => ({ id, ts, pred: 100, act: 110, dest: { name: '가' } });
    for (const x of ['t1', 't2', 't3']) B.addTrip(tr(x, +x[1] * 1000));
    A.pullStore();
    same(A.tripsAll().map(x => x.id), ['t1', 't2', 't3']);
    B.store.trips = B.store.trips.filter(x => x.id !== 't2'); B.archDel('t2'); B.saveStore(true);
    A.pullStore();
    same(A.tripsAll().map(x => x.id), ['t1', 't3']);
  });

  console.log('모두 초기화·백업 불러오기');
  await t('초기화하면 찾아본 말·지도 위치·받아 둔 역 자료·이어서 안내까지 지우고, 다른 창의 자료를 합쳐 되살리지 않는다', () => {
    const [A, B, b] = two();
    for (const k of ['gilnavi.hubs', 'gilnavi.ictt', 'gilnavi.subtt', 'gilnavi.resume.v1', 'gilnavi.live.v1']) b.m.set(k, '{}');
    b.m.set('다른 앱', '1');
    B.store.favs = [B.cleanPlace(place('B가 넣음', 9)), ...B.store.favs]; B.saveStore(true);
    A.applyData({}); A.store.settings = { ...A.DEFAULT_SETTINGS }; A.wipeLocal(); A.saveStore(true, true);
    const s = saved(b);
    same([s.favs, s.recents, s.scache, s.view, s.home], [[], [], [], null, null]);
    same([...b.m.keys()].sort(), ['gilnavi.v1', '다른 앱']);
  });
  await t('백업을 불러오면 백업에 없는 검색 캐시는 비운다', () => {
    const [A] = two();
    A.applyData({ app: 'gilnavi', favs: [place('백업', 1)], view: { c: [126, 35], z: 8 } });
    same([names(A.store.favs), A.store.scache, A.store.view.z], ['백업', [], 8]);
  });
  console.log('저장할 자리');
  // 처음 들어 있는 것에 more 글자까지만 더 넣을 수 있는 저장소
  const small = (more, init) => {
    const m = new Map(Object.entries(init)), told = [], size = () => [...m].reduce((a, [k, v]) => a + k.length + v.length, 0), cap = size() + more;
    const localStorage = { getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => { m.delete(k); },
      setItem: (k, v) => { const old = m.get(k); m.set(k, String(v)); if (size() > cap) { if (old == null) m.delete(k); else m.set(k, old); throw new Error('QuotaExceededError'); } } };
    const X = load(['00-util', '01-geo', '02-store', '05-route'], { localStorage, saveTrouble: bad => told.push(bad) }); X.loadStore();
    return { X, m, told };
  };
  await t('꽉 차면 받아 둔 시간표·찾아본 말을 비우고 저장한다(다른 앱의 것은 그대로)', () => {
    const { X, m, told } = small(20, { 'gilnavi.v1': START, 'gilnavi.subtt': 'x'.repeat(3000), 'gilnavi.hubs': 'x'.repeat(500), 'gilnavi.resume.v1': '{"keep":1}', '다른 앱': 'y'.repeat(4000) });
    X.store.favs = [X.cleanPlace(place('새로 넣은 곳', 9)), ...X.store.favs]; X.saveStore(true);
    const s = JSON.parse(m.get('gilnavi.v1'));
    same([s.favs[0].name, s.scache, told], ['새로 넣은 곳', [], [false]]);
    same([m.has('gilnavi.subtt'), m.has('gilnavi.hubs'), m.has('gilnavi.resume.v1'), m.get('다른 앱').length], [false, false, true, 4000]);
  });
  await t('비울 것도 없으면 저장된 것을 그대로 두고 알리고, 자리가 나면 밀린 것까지 저장한다', () => {
    const { X, m, told } = small(20, { 'gilnavi.v1': START, '다른 앱': 'y'.repeat(4000) });
    X.store.favs = [X.cleanPlace(place('못 넣은 곳', 9)), ...X.store.favs]; X.saveStore(true);
    same([names(JSON.parse(m.get('gilnavi.v1')).favs), told], ['가,나', [true]]);
    m.delete('다른 앱'); X.saveStore(true);
    same([names(JSON.parse(m.get('gilnavi.v1')).favs), told], ['못 넣은 곳,가,나', [true, false]]);
  });
  console.log(fails ? `\n${fails}개 실패` : `\nunit-store: ${n}개 통과`);
  process.exitCode = fails ? 1 : 0;
})();
