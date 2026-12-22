// 자전거(v6.3) 단위 시험: node test/unit-bike.js
//  · 도시 찾기, 대여소 자료 읽기(공공데이터포털 JSON·XML·오류, CityBikes 의 오래된 숫자 버리기), 쪽 나눠 받기, 키 넣는 꼴
//  · 어느 대여소에서 빌려 어디에 반납할까, 남은 자전거 다시 보기, 앱 여는 주소
//  · 길찾기 요청(종류·경로 옵션마다), 예비 서버(OSRM 자전거), 안내하는 말(자전거·대여소), 끊긴 주행 되살리기
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
let fails = 0;
const J = x => JSON.parse(JSON.stringify(x));
const t = async (name, fn) => { try { await fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const NAMES = ['00-util', '01-geo', '02-store', '05-route', '05c-transit', '05f-bike', '06-phrase', '07-guide', '09-sim'];
const O = { lat: 37.5665, lon: 126.978 }, D = { lat: 37.5710, lon: 126.9995 };
const err = async p => { try { await p; } catch (e) { return e; } throw new Error('오류가 나야 한다'); };
const thrown = fn => { try { fn(); } catch (e) { return e; } throw new Error('오류가 나야 한다'); };
// 가짜 fetch: 부른 주소를 적고 answer(주소) → 글 또는 { status, text }
const net = answer => { const calls = []; const f = async url => { calls.push(String(url)); const a = await answer(String(url)); if (a instanceof Error) throw a; const s = typeof a === 'string' ? { status: 200, text: a } : a; return { ok: s.status < 400, status: s.status, text: async () => s.text }; }; return { f, calls }; };
const openPage = (all, u) => { const q = new URL(u).searchParams, rows = Math.min(+q.get('numOfRows'), all.cap || 1e9), p = +q.get('pageNo'); return JSON.stringify({ header: { resultCode: 'K0', resultMsg: 'NORMAL SERVICE.' }, body: { totalCount: String(all.length), item: all.slice((p - 1) * rows, p * rows).map(x => ({ rntstnId: x.id, rntstnNm: x.name, lat: String(x.lat), lot: String(x.lon), bcyclTpkctNocs: String(x.n) })) } }); };
const cb = (all, ts) => JSON.stringify({ network: { stations: all.map(x => ({ name: x.name, latitude: x.lat, longitude: x.lon, timestamp: ts, free_bikes: x.n, extra: { uid: x.id } })) } });
const KEY30 = JSON.stringify({ OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnAuthMsg: '등록되지 않은 서비스키', returnReasonCode: '30' } } });

(async () => {
  const X = load(NAMES);
  console.log('도시');
  await t('서울 한가운데와 그 남쪽 이웃 도시는 서울, 대전은 타슈, 자료가 없는 곳은 없음', () => {
    assert.deepStrictEqual(J([O, { lat: 37.43, lon: 126.99 }].map(p => X.bikeCitiesAt(p)[0].id)), ['seoul', 'seoul']);
    assert.strictEqual(X.bikeCitiesAt({ lat: 36.35, lon: 127.385 })[0].svc, '타슈');
    assert.deepStrictEqual(J([{ lat: 33.5, lon: 126.53 }, { lat: 37.88, lon: 127.73 }].map(p => X.bikeCitiesAt(p).length)), [0, 0]);
  });
  await t('도시마다 지자체 코드 10자리, 이름이 겹치지 않음', () => {
    assert(X.BIKE_CITY.every(c => /^\d{10}$/.test(c.code)));
    assert.strictEqual(new Set(X.BIKE_CITY.map(c => c.id)).size, X.BIKE_CITY.length);
  });

  console.log('대여소 자료 읽기');
  await t('공공데이터포털 JSON: 자리(lot = 경도)와 남은 수, 자리가 0 인 곳은 버림', () => {
    const r = J(X.parseDocksOpen(openPage(F.DOCKS.slice(0, 8), 'https://x/?pageNo=1&numOfRows=10'), 100));
    assert.strictEqual(r.got, 8); assert.strictEqual(r.total, 8); assert.strictEqual(r.list.length, 7);
    assert.deepStrictEqual(r.list[1], { id: 'ST-2', name: '902. 가온공원 정문', lat: 37.5672, lon: 126.9802, n: 7, k: 101 });
  });
  await t('response·items 로 한 겹 더 싸여 오거나 한 줄만 와도 읽는다. 남은 수가 비면 모름(null)', () => {
    const one = { rntstnId: 'A1', rntstnNm: ' 가  나 ', lat: '36.5', lot: '127.2', bcyclTpkctNocs: '' };
    const r = J(X.parseDocksOpen(JSON.stringify({ response: { header: { resultCode: '00' }, body: { items: { item: one }, totalCount: 1 } } })));
    assert.deepStrictEqual(r.list, [{ id: 'A1', name: '가 나', lat: 36.5, lon: 127.2, n: null, k: 0 }]);
  });
  await t('XML 로 와도 읽는다(CDATA 도)', () => {
    const r = J(X.parseDocksOpen('<?xml version="1.0"?><response><header><resultCode>K0</resultCode></header><body><totalCount>1</totalCount><item><rntstnId>B2</rntstnId><rntstnNm><![CDATA[나루터 앞]]></rntstnNm><lat>36.5</lat><lot>127.2</lot><bcyclTpkctNocs>4</bcyclTpkctNocs></item></body></response>'));
    assert.deepStrictEqual(r.list[0], { id: 'B2', name: '나루터 앞', lat: 36.5, lon: 127.2, n: 4, k: 0 });
  });
  await t('오류: 등록 안 된 키(30)·신청 안 함(20)·횟수 넘김(K22) — 까닭을 우리말로. 자료 없음(K03)은 빈 목록', () => {
    const e = thrown(() => X.parseDocksOpen(KEY30));
    assert.strictEqual(e.code, '30'); assert.match(X.bikeErrText(e), /등록되지 않은 키/);
    assert.match(X.bikeErrText(thrown(() => X.parseDocksOpen('<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>접근거부</returnAuthMsg><returnReasonCode>20</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>'))), /활용신청/);
    assert.match(X.bikeErrText(thrown(() => X.parseDocksOpen('{"header":{"resultCode":"K22","resultMsg":"LIMITED"},"body":{}}'))), /횟수/);
    assert.deepStrictEqual(J(X.parseDocksOpen('{"header":{"resultCode":"K03"},"body":{}}')), { list: [], got: 0, total: 0 });
    assert.match(X.bikeErrText({ kind: 'network' }), /연결하지 못했습니다/);
  });
  await t('CityBikes: 시각(+00:00Z 꼴)을 읽어 30분 넘게 지났으면 자리만 — 남은 수는 모름', () => {
    const now = Date.parse('2026-12-22T09:20:00Z');
    const old = J(X.parseDocksCB(JSON.parse(cb(F.DOCKS.slice(0, 2), '2026-12-15T02:36:17.257767+00:00Z')), now)), live = J(X.parseDocksCB(JSON.parse(cb(F.DOCKS.slice(0, 2), '2026-12-22T09:10:44.766060+00:00Z')), now));
    assert.strictEqual(old.live, false); assert.deepStrictEqual(old.list.map(x => x.n), [null, null]);
    assert.strictEqual(live.live, true); assert.deepStrictEqual(live.list.map(x => x.n), [0, 7]);
  });
  await t('대여소 이름 앞 번호 떼기', () => assert.deepStrictEqual(['1123. 가온역 1번출구', '907 새별', '12번가 앞'].map(X.dockShort), ['가온역 1번출구', '907 새별', '12번가 앞']));

  console.log('받기');
  await t('키: 디코딩 키는 주소에 맞게 바꾸고, 인코딩 키(%2B 등)는 그대로', () => {
    assert(X.bikeOpenUrl('1100000000', 'a/b+c==', 1, 10).includes('serviceKey=a%2Fb%2Bc%3D%3D&pageNo=1&numOfRows=10&type=json&lcgvmnInstCd=1100000000'));
    assert(X.bikeOpenUrl('1100000000', 'a%2Fb%2Bc%3D%3D', 1, 10).includes('serviceKey=a%2Fb%2Bc%3D%3D&'));
    assert(X.bikeOpenUrl('1', 'k', 1, 1).startsWith('https://'));
  });
  const make = (answer, key = '') => { const n = net(answer), Y = load(NAMES, { fetch: n.f, AbortController }); Y.store.settings.bikeKey = key; return { Y, calls: n.calls }; };
  await t('2,300곳을 1,000줄씩 세 번에', async () => {
    const { Y, calls } = make(u => openPage(F.DOCKS, u));
    const L = await Y.fetchDocksOpen(Y.BIKE_CITY[0], 'k');
    assert.strictEqual(calls.length, 3); assert.strictEqual(L.length, F.DOCKS.length - 1); assert.strictEqual(new Set(L.map(x => x.id)).size, L.length);
  });
  await t('서버가 한 번에 100줄만 주면 100줄씩 모두', async () => {
    const all = Object.assign(F.DOCKS.slice(0, 730), { cap: 100 }), { Y, calls } = make(u => openPage(all, u));
    const L = await Y.fetchDocksOpen(Y.BIKE_CITY[0], 'k');
    assert.strictEqual(calls.length, 8); assert.strictEqual(L.length, 729);
  });
  await t('한 번에 1,000줄은 잘못된 요청(K10)이라 하면 100줄씩 다시', async () => {
    const all = F.DOCKS.slice(0, 250), { Y, calls } = make(u => (/numOfRows=1000/.test(u) ? '{"header":{"resultCode":"K10"},"body":{}}' : openPage(all, u)));
    assert.strictEqual((await Y.fetchDocksOpen(Y.BIKE_CITY[0], 'k')).length, 249); assert.strictEqual(calls.length, 4);
  });
  await t('키가 없으면 CityBikes(자리만), 하루 안에는 다시 받지 않는다', async () => {
    const { Y, calls } = make(() => cb(F.DOCKS.slice(0, 7), '2020-01-01T00:00:00+00:00Z'));
    const a = await Y.loadDocks(Y.BIKE_CITY[0]); await Y.loadDocks(Y.BIKE_CITY[0]);
    assert.deepStrictEqual([a.src, a.live, a.err, calls.length], ['cb', false, null, 1]); assert(/citybik\.es\/v2\/networks\/seoul-bike$/.test(calls[0]));
  });
  await t('키가 틀리면(403) 그 까닭을 남기고 CityBikes 로. 키를 고치면 다시 받는다', async () => {
    const { Y, calls } = make(u => (/data\.go\.kr/.test(u) ? (/serviceKey=good/.test(u) ? openPage(F.DOCKS.slice(0, 7), u) : { status: 403, text: KEY30 }) : cb(F.DOCKS.slice(0, 7), '2020-01-01T00:00:00+00:00Z')), 'bad');
    const a = await Y.loadDocks(Y.BIKE_CITY[0]);
    assert.deepStrictEqual([a.src, a.err.code], ['cb', '30']);
    Y.store.settings.bikeKey = 'good';
    const b = await Y.loadDocks(Y.BIKE_CITY[0]);
    assert.deepStrictEqual([b.src, b.live, b.err, b.list[1].n], ['open', true, null, 7]); assert.strictEqual(calls.length, 3);
  });
  await t('둘 다 안 되면 까닭과 함께 실패(CityBikes 가 없는 도시도)', async () => {
    const { Y } = make(() => new Error('down'));
    assert.strictEqual((await err(Y.loadDocks(Y.BIKE_CITY[0]))).kind, 'network');
    assert.strictEqual((await err(Y.loadDocks(Y.BIKE_CITY.find(c => c.id === 'gwangju')))).kind, 'api');
  });
  await t('남은 자전거 다시 보기: 그 대여소가 든 100줄만 받는다', async () => {
    const all = F.DOCKS.map(x => ({ ...x })), { Y, calls } = make(u => openPage(all, u), 'k');
    const D0 = await Y.loadDocks(Y.BIKE_CITY[0]), d = D0.list.find(x => x.name.endsWith('시험동 1200호')), k = calls.length;
    all.find(x => x.id === d.id).n = 42;
    assert.strictEqual(await Y.dockCount(Y.BIKE_CITY[0], d), 42);
    assert.strictEqual(calls.length, k + 1); assert(/numOfRows=100&/.test(calls[k]) && /pageNo=13&/.test(calls[k]), calls[k]);
  });

  console.log('어느 대여소에서');
  const list = J(X.parseDocksOpen(openPage(F.DOCKS, 'https://x/?pageNo=1&numOfRows=3000')).list);
  await t('빈 대여소(62m)와 한 대뿐인 곳(168m)을 지나 7대 있는 곳(209m)에서 빌려, 도착지에서 가장 가까운 곳에 반납', () => {
    const P = X.planDocks(list, O, D);
    assert.deepStrictEqual([P.why, P.a.id, P.b.id], ['', 'ST-2', 'ST-11']);
    assert.deepStrictEqual(J(P.from.map(x => x.id)), ['ST-1', 'ST-3', 'ST-2', 'ST-4']);
    assert(P.t > 600 && P.t < 1500, P.t);
  });
  await t('몇 대인지 모르면(자리만) 가장 가까운 곳에서', () => assert.strictEqual(X.planDocks(list.map(x => ({ ...x, n: null })), O, D).a.id, 'ST-1'));
  await t('손으로 고른 대여소는 그대로, 나머지만 맞춘다', () => {
    const P = X.planDocks(list, O, D, { keepA: 'ST-4', keepB: 'ST-12' });
    assert.deepStrictEqual([P.a.id, P.b.id], ['ST-4', 'ST-12']);
  });
  await t('못 쓰는 까닭: 출발지·도착지 곁에 없음, 모두 비었음, 빌릴 곳과 반납할 곳이 같음', () => {
    const far = { lat: 37.45, lon: 126.9 };
    assert.deepStrictEqual([X.planDocks(list, far, D).why, X.planDocks(list, O, far).why, X.planDocks(list.map(x => ({ ...x, n: 0 })), O, D).why, X.planDocks(list.filter(x => x.id === 'ST-2'), O, { lat: 37.567, lon: 126.9805 }).why], ['from', 'to', 'empty', 'same']);
  });

  console.log('앱');
  await t('따릉이·스윙: 플레이 스토어의 그 앱(스토어 앱이 없으면 웹), 아이폰은 앱 스토어', () => {
    const L = J(X.bikeAppLinks('swing'));
    assert.strictEqual(L.intent, 'intent://details?id=com.co.swing#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url=' + encodeURIComponent('https://play.google.com/store/apps/details?id=com.co.swing') + ';end');
    assert.strictEqual(L.ios, 'https://apps.apple.com/kr/app/id1459344011'); assert.strictEqual(L.direct, false);
    assert(J(X.bikeAppLinks('seoulbike')).intent.includes('id=com.dki.spb_android#'));
  });
  await t('카카오 T 는 앱을 바로', () => {
    const L = J(X.bikeAppLinks('kakaot'));
    assert.deepStrictEqual([L.intent, L.app, L.direct], ['intent://bike#Intent;scheme=kakaot;package=com.kakao.taxi;end', 'kakaot://bike', true]);
  });

  console.log('길찾기');
  const ask = async (opt, answer) => { const { Y, calls } = make(answer || (u => JSON.stringify(F.cornerResponse(JSON.parse(new URL(u).searchParams.get('json')), 15)))); Y.store.settings.engine = 'auto'; const r = await Y.findRoutes([O, D], { mode: 'bike', ...opt }); return { r, calls, Y, req: calls.map(u => { const j = new URL(u).searchParams.get('json'); return j ? JSON.parse(j) : null; }) }; };
  await t('Valhalla bicycle: 자전거 종류의 빠르기, 경로 옵션마다 차도·언덕', async () => {
    const B = async (pref, kind = 'dock') => { const a = await ask({ pref, costing: X.bikeCosting(kind) }); assert.strictEqual(a.req[0].costing, 'bicycle'); return a.req[0].costing_options.bicycle; };
    const f = await B('fast'), e = await B('fast', 'ebike');
    assert.strictEqual(f.cycling_speed, 14); assert.strictEqual(e.cycling_speed, 19); assert(e.use_hills > f.use_hills);
    assert.strictEqual((await B('path')).use_roads, 0); assert.strictEqual((await B('flat', 'ebike')).use_hills, 0); assert.strictEqual((await B('short')).shortest, true);
  });
  await t('대안까지 받고, 길마다 mode 는 자전거. 진행 방향은 넣지 않는다', async () => {
    const a = await ask({ heading: 90 });
    assert.strictEqual(a.r.routes.length, 2); assert(a.r.routes.every(x => x.mode === 'bike')); assert.strictEqual(a.req[0].locations[0].heading, undefined);
  });
  await t('Valhalla 가 안 되면 OSRM 자전거 길로', async () => {
    const a = await ask({ pref: 'path' }, u => (/valhalla/.test(u) ? { status: 503, text: 'down' } : JSON.stringify(F.osrmResponse())));
    assert(/routed-bike\/route/.test(a.calls[1]), a.calls[1]); assert.strictEqual(a.r.engine, 'osrm'); assert.match(a.r.warn, /자전거길 위주/);
  });
  await t('경로 옵션 이름, 내 차량 기록으로 자전거 시간을 고치지 않음', async () => {
    const { r, Y } = await ask({});
    assert.strictEqual(Y.prefLabel('bike', 'flat'), '언덕 피하기');
    for (let i = 0; i < 6; i++) Y.store.trips.push({ ts: Date.now(), act: 2000, pred: 1000, dist: 9000, arrived: true, mode: 'car' });
    assert.strictEqual(Y.personalize(r.routes[0]).dur, r.routes[0].duration);
  });

  console.log('안내');
  const ride = X.normValhalla(F.cornerTrip([O, D], 15), 0); ride.mode = 'bike';
  const drive = (route, o = {}, v = 4) => {
    const said = [], ev = [], g = new X.Guide(route, { speak: s => said.push([Math.round(g.d), s]), event: n => ev.push(n), settings: () => ({}), ...o });
    g.intro();
    for (let d = 0, k = 0; d <= g.total + v; d += v, k++) { const p = X.pointAt(route.coords, route.cum, Math.min(d, g.total)); g.update({ lon: p.p[0], lat: p.p[1], acc: 5, speed: v, heading: p.brg, t: 1e12 + k * 1000 }); }
    return { said, ev, g };
  };
  await t('자전거로 안내: 시작하는 말, 150m 앞과 20~40m 앞에서', () => {
    const { said, ev } = drive(ride, { destName: '시험 도착지' });
    assert.match(said[0][1], /^시험 도착지까지 자전거 안내를 시작합니다\. .*자전거로 약 \d+분/);
    const turn = ride.steps.find(s => s.kind === 'turn').at, near = said.filter(x => /좌회전|우회전/.test(x[1])).map(x => Math.round(turn - x[0]));
    assert(near.some(x => x > 120 && x <= 170), near.join()); assert(near.some(x => x >= 15 && x <= 45), near.join());
    assert(ev.includes('arrive')); assert.match(said[said.length - 1][1], /목적지에 도착했습니다/);
  });
  await t('대여소까지 걷는 구간: ‘잠시 후 대여소입니다’, 도착하는 말은 받은 말로', () => {
    const w = X.normValhalla(F.cornerTrip([O, { lat: 37.5672, lon: 126.9802 }], 4.5), 0); w.mode = 'walk'; w.steps[w.steps.length - 1].what = '대여소';
    const { said } = drive(w, { introSay: '먼저 대여소까지', arriveSay: '대여소에 도착했습니다. 자전거를 빌리세요' }, 1.3);
    assert.strictEqual(said[0][1], '먼저 대여소까지'); assert(said.some(x => x[1] === '잠시 후 대여소입니다'), said.map(x => x[1]).join(' / '));
    assert.strictEqual(said[said.length - 1][1], '대여소에 도착했습니다. 자전거를 빌리세요');
    assert.strictEqual(X.showStep(w.steps[w.steps.length - 1]).title, '대여소');
  });
  await t('나란한 길(40m 옆)로 달리면 다시 찾지 않고, 옆길로 꺾어 멀어지면 다시 찾는다', () => {
    const go = pts => { const ev = [], g = new X.Guide(ride, { speak() {}, event: n => ev.push(n), settings: () => ({}) }); pts.forEach((p, k) => g.update({ lon: p[0], lat: p[1], acc: 6, speed: 4, heading: p[2], t: 1e12 + k * 1000 })); return ev; };
    const on = [...Array(20)].map((_, i) => { const p = X.pointAt(ride.coords, ride.cum, i * 4); return [...p.p, p.brg]; });
    const side = [...Array(60)].map((_, i) => { const p = X.pointAt(ride.coords, ride.cum, 80 + i * 4); return [...X.offsetPt(p.p, p.brg + 90, Math.min(40, i * 2)), p.brg]; });
    const base = X.pointAt(ride.coords, ride.cum, 80), away = [...Array(60)].map((_, i) => [...X.offsetPt(base.p, base.brg + 90, i * 4), base.brg + 90]);
    assert(!go([...on, ...side]).includes('offroute')); assert(go([...on, ...away]).includes('offroute'));
  });
  await t('모의 이동은 자전거 빠르기(시속 16km 안팎)', () => assert.strictEqual(new X.Sim(ride, {}).targetSpeed(), 4.5));

  console.log('끊긴 기록');
  await t('앱이 닫힌 자전거 주행은 자전거로 남는다(차량 학습에 섞이지 않게)', () => {
    const live = { v: 1, id: 'b1', ts: Date.now() - 9e5, last: Date.now() - 6e5, mode: 'bike', pred: 500, dist0: 2000, dest: { name: '가', lat: 37.57, lon: 126.99 }, line: X.encodePolyline(ride.coords, 5) };
    const mem = { 'gilnavi.live.v1': JSON.stringify(live) };
    const Y = load(NAMES, { localStorage: { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } } });
    assert.strictEqual(Y.recoverLive(true).mode, 'bike');
  });

  console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
  process.exit(fails ? 1 : 0);
})();
