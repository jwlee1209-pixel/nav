// 대중교통(v3.9) 단위 시험: node test/unit-transit.js
//  · ODsay 응답 읽기(구간·노선 색·출구·걷는 구간 양 끝·없는 걷기 넣기·같은 역 갈아타기 빼기)·정렬·오류 말
//  · 카카오맵·네이버 지도로 넘기는 주소 · 안내 말
//  · 안내(TransitGuide): 길을 따라 움직이면 걷기 → 타기 → 다음 정류장에서 내리세요 → 내리세요 → 갈아타기 → 도착,
//    손으로 넘기기, 위치가 끊긴 지하철 안에서 시간으로 짐작, 놓친 단계 건너뛰기, 걷다가 버스 길 곁을 지날 때는 건너뛰지 않음
//  · 먼 길(v4.7): 도시간 구간(KTX·SRT·고속·시외버스) 읽기, 역·터미널까지 도시내 길 이어 붙이기(가장 빠른 것·700m 안은 걷기·
//    못 찾으면 ‘이동’), 묻는 횟수·받아 두기, 요금·시간, 말, 안내(곧은 선에서 떨어져도 탄 것으로·곧 내릴 역·내림·건너뛰지 않음·시간 짐작)
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const store = { settings: { odsayKey: '' } };
const X = load(['00-util', '01-geo', '06-phrase', '05c-transit', '09-sim'], { store });
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const J = x => JSON.parse(JSON.stringify(x));    // vm 안에서 만든 배열·객체를 이쪽 것으로
const O = { lat: F.P.A[1], lon: F.P.A[0], name: '현재 위치' }, D = { lat: F.P.G[1], lon: F.P.G[0], name: '대학로 테스트 목적지' };
const list = X.parseTransit(F.odsayPaths(), O, D);
const it0 = list[0];

console.log('ODsay 응답 읽기');
t('길 3가지', () => assert.strictEqual(list.length, 3));
t('추천 길: 걷기 → 버스 → 걷기 → 지하철 → 걷기', () => assert.deepStrictEqual(J(it0.legs.map(l => l.kind)), ['walk', 'bus', 'walk', 'subway', 'walk']));
t('시간·요금·환승·걷기', () => assert.deepStrictEqual([it0.time, it0.fare, it0.xfer, it0.walkM], [1200, 1500, 1, 590]));
t('구간 시간(초)', () => assert.deepStrictEqual(J(it0.legs.map(l => l.time)), [180, 360, 180, 240, 240]));
t('버스: 두 노선(472 간선 파랑, 7212 지선 초록), 3정거장, 배차 8분', () => {
  const b = it0.legs[1];
  assert.deepStrictEqual(J([b.lines.map(l => l.name), b.lines.map(l => l.color), b.n, b.interval, b.stops.length]), [['472', '7212'], ['#3D5BAB', '#3A9E2C'], 3, 8, 4]);
});
t('지하철: ‘수도권 4호선’ → ‘4호선’(노선색), 방면, 들어가는·나오는 출구', () => {
  const s = it0.legs[3];
  assert.deepStrictEqual([s.lines[0].name, s.lines[0].color, s.way, s.n, s.exitIn.no, s.exitOut.no], ['4호선', '#00A5DE', '가온동문', 2, '2', '1']);
});
t('걷는 구간의 양 끝: 출발지 → 정류장, 내린 정류장 → 역 출구, 나오는 출구 → 도착지', () => {
  const [w0, , w1, , w2] = it0.legs;
  assert.deepStrictEqual([w0.from.name, w0.to.name, w1.from.name, w1.to.name, w2.from.name, w2.to.name],
    ['현재 위치', '가온시청앞', '가온종로2가', '가온종로3가역 2번 출구', '가온동문역 1번 출구', '대학로 테스트 목적지']);
  assert.strictEqual(w1.toRide, it0.legs[3]); assert.strictEqual(w2.toRide, null);
});
t('출구가 없는 지하철은 역까지 걷기', () => assert.strictEqual(list[2].legs[0].to.name, '가온종로3가'));
t('한 줄(그리기·모의 이동): 출발지에서 도착지까지, 거리 늘어남', () => {
  const c = it0.coords;
  assert.deepStrictEqual(J([c[0], c[c.length - 1]]), [F.P.A, F.P.G]);
  assert(it0.cum.every((v, i) => !i || v > it0.cum[i - 1]));
  assert(it0.legs.every((l, i) => !i || l.d0 >= it0.legs[i - 1].d1 - 0.01));
});
t('처음이 탈것이면(정류장에서 출발) 걷기를 넣고, 같은 역 갈아타기(0m)는 뺀다', () => {
  const j = F.odsayPaths();
  const p = j.result.path[0];
  const T = F.TS, ks = ['b3', 'c1', 'c2', 'c3'];
  const bus2 = { ...p.subPath[1], lane: [{ busNo: '101', type: 13 }], startName: T.b3[0], startX: T.b3[1], startY: T.b3[2], endName: T.c3[0], endX: T.c3[1], endY: T.c3[2],
    passStopList: { stations: ks.map((k, i) => ({ index: i, stationName: T[k][0], x: String(T[k][1]), y: String(T[k][2]) })) } };
  p.subPath = [p.subPath[1], { trafficType: 3, distance: 0, sectionTime: 0 }, bus2];
  const it = X.parseTransit({ result: { path: [p] } }, { lat: 37.56800, lon: 126.97800, name: '정류장 앞' }, D)[0];
  assert.deepStrictEqual(J(it.legs.map(l => l.kind)), ['bus', 'bus', 'walk']);
  assert.strictEqual(it.legs[1].lines[0].color, '#D99A00');
  assert(it.legs[2].dist > 150 && it.legs[2].time > 100, it.legs[2].dist);
  const said = [];
  new X.TransitGuide(it, { speak: x => said.push(x) }).intro();
  assert.strictEqual(said[1], '가온시청앞 정류장에서 472번이나 7212번 버스를 타세요. 3정거장 가서 가온종로2가에서 내립니다');
});
t('좌표가 없는 길은 버림', () => {
  const j = F.odsayPaths();
  delete j.result.path[1].subPath[1].startX;
  assert.deepStrictEqual(J(X.parseTransit(j, O, D).map(x => x.id)), ['tr0', 'tr2']);
});

console.log('정렬');
const ids = p => J(X.sortTransit(list, p).map(x => x.id));
t('추천(ODsay 순서)·빠른 순·환승 적은 순·덜 걷는 순', () => {
  assert.deepStrictEqual([ids('rec'), ids('time'), ids('xfer'), ids('walk')], [['tr0', 'tr1', 'tr2'], ['tr2', 'tr0', 'tr1'], ['tr2', 'tr1', 'tr0'], ['tr1', 'tr0', 'tr2']]);
});

console.log('오류 말');
t('700m 안 → 걸어서', () => assert.strictEqual(X.odsayErr({ error: { code: '-98', msg: '출, 도착지가 700m이내입니다.' } }).kind, 'near'));
t('키 오류(배열 모양)', () => assert.strictEqual(X.odsayErr({ error: [{ code: '500', message: '[ApiKeyAuthFailed] ApiKey authentication failed.' }] }).kind, 'key'));
t('정류장이 없음', () => { const e = X.odsayErr({ error: { code: '3', msg: '출발지 정류장이 없습니다.' } }); assert.deepStrictEqual([e.kind, e.msg.startsWith('출발지 정류장이 없습니다. ')], ['none', true]); });
t('그 밖', () => assert.strictEqual(X.odsayErr({ error: { code: '9', msg: '알 수 없음' } }).msg, '대중교통 길을 찾지 못했습니다(알 수 없음).'));

console.log('지도 앱으로 넘기기');
const L = X.transitLinks(O, { ...D, name: '가게, 1/2층' });
t('카카오맵 웹: link/by/traffic/이름,위도,경도/이름,위도,경도(쉼표·빗금은 띄어 씀)', () => assert.strictEqual(L.kakaoWeb,
  `https://map.kakao.com/link/by/traffic/${encodeURIComponent('현재 위치')},37.566500,126.978000/${encodeURIComponent('가게 1 2층')},37.571000,126.999500`));
t('카카오맵 앱·안드로이드 intent(없으면 웹으로)', () => {
  assert.strictEqual(L.kakaoApp, 'kakaomap://route?sp=37.566500,126.978000&ep=37.571000,126.999500&by=PUBLICTRANSIT');
  assert(L.kakaoIntent.startsWith('intent://route?sp=37.566500,126.978000&ep=37.571000,126.999500&by=PUBLICTRANSIT#Intent;scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url=https%3A%2F%2Fmap.kakao.com%2Flink%2Fby%2Ftraffic%2F'));
});
t('네이버 지도 앱(appname 은 이 앱 주소)·안드로이드 intent', () => {
  assert.strictEqual(L.naverApp, `nmap://route/public?slat=37.566500&slng=126.978000&sname=${encodeURIComponent('현재 위치')}&dlat=37.571000&dlng=126.999500&dname=${encodeURIComponent('가게 1 2층')}&appname=${encodeURIComponent('https://jwlee1209-pixel.github.io/nav/')}`);
  assert(L.naverIntent.endsWith('#Intent;scheme=nmap;package=com.nhn.android.nmap;end') && L.naverIntent.startsWith('intent://route/public?slat='));
});

console.log('안내 말');
t('걷기(버스)', () => assert.strictEqual(X.walkSay(it0.legs[0], 170), '가온시청앞 정류장까지 150미터 걸어가세요. 472번이나 7212번 버스를 탑니다'));
t('타기(버스)', () => assert.strictEqual(X.boardSay(it0.legs[1]), '가온시청앞 정류장에서 472번이나 7212번 버스를 타세요. 3정거장 가서 가온종로2가에서 내립니다'));
t('걷기(지하철 출구)', () => assert.strictEqual(X.walkSay(it0.legs[2], 180), '가온종로3가역 2번 출구까지 200미터 걸어가세요. 4호선 가온동문 방면 열차를 탑니다'));
t('타기(지하철)', () => assert.strictEqual(X.boardSay(it0.legs[3]), '가온종로3가역에서 4호선 가온동문 방면 열차를 타세요. 2개 역 가서 가온동문역에서 내립니다'));
t('걷기(도착지)', () => assert.strictEqual(X.walkSay(it0.legs[4], 240), '목적지까지 250미터 걸어가세요'));

console.log('안내: 길을 따라 움직이기');
// 한 줄 위를 10m 마다 움직이며 위치를 넣는다(빠르기는 구간마다)
function ride(g, route, { from = 0, to = Infinity, step = 10, acc = 5, onView } = {}) {
  const total = Math.min(to, route.cum[route.cum.length - 1]);
  for (let d = from; d <= total + 0.01; d += step) {
    const pa = X.pointAt ? X.pointAt(route.coords, route.cum, d) : null;
    const p = pa ? pa.p : null;
    const v = g.update({ lon: p[0], lat: p[1], acc, speed: route.speedAt(d), heading: pa.brg });
    if (onView) onView(v, d);
  }
}
const P2 = load(['00-util', '01-geo'], {});
X.pointAt = P2.pointAt;
{
  const said = [];
  let clock = 1e6;
  const g = new X.TransitGuide(it0, { speak: s => said.push(s), now: () => clock });
  it0.destName = '대학로 테스트 목적지';
  g.intro();
  const phases = [];
  ride(g, X.transitRoute(it0), { onView: v => { clock += 1000; const k = v.k + ':' + v.phase; if (phases[phases.length - 1] !== k) phases.push(k); } });
  t('단계: 걷기 → 버스 기다림 → 버스 → 걷기 → 지하철 기다림 → 지하철 → 걷기 → 도착', () => assert.deepStrictEqual(phases,
    ['0:walk', '1:wait', '1:ride', '2:walk', '3:wait', '3:ride', '4:walk', '4:arrived']));
  t('말한 순서', () => assert.deepStrictEqual(said, [
    '대학로 테스트 목적지까지 대중교통 안내를 시작합니다. 약 20분 걸립니다',
    '가온시청앞 정류장까지 150미터 걸어가세요. 472번이나 7212번 버스를 탑니다',
    '가온시청앞 정류장에서 472번이나 7212번 버스를 타세요. 3정거장 가서 가온종로2가에서 내립니다',
    '다음 정류장, 가온종로2가에서 내리세요',
    '가온종로2가입니다. 내리세요',
    '가온종로3가역 2번 출구까지 200미터 걸어가세요. 4호선 가온동문 방면 열차를 탑니다',
    '가온종로3가역에서 4호선 가온동문 방면 열차를 타세요. 2개 역 가서 가온동문역에서 내립니다',
    '다음 역, 가온동문역에서 내리세요',
    '가온동문역입니다. 내리세요. 1번 출구로 나가세요',
    '목적지까지 250미터 걸어가세요',
    '목적지에 도착했습니다. 대중교통 안내를 마칩니다',
  ]));
}
{
  // 남은 시간·거리: 처음엔 길 전체, 버스를 반쯤 타면 줄고, 도착하면 0
  const g = new X.TransitGuide(it0, { now: () => 0 });
  const v0 = g.view(0);
  t('처음 남은 시간 = 구간 시간 합(20분)', () => assert.strictEqual(Math.round(v0.rem), 1200));
  const R = X.transitRoute(it0), mid = (it0.legs[1].d0 + it0.legs[1].d1) / 2;
  let v = null;
  ride(g, R, { to: mid, onView: x => { v = x; } });
  t('버스를 반쯤 타면 남은 정거장·시간이 준다', () => { assert.strictEqual(v.phase, 'ride'); assert(v.left >= 1 && v.left <= 2, v.left); assert(v.rem < 1200 - 180 - 100, v.rem); });
}
{
  // 손으로 넘기기: 도착했어요 → 탔어요 → 내렸어요 …
  const said = [];
  const g = new X.TransitGuide(it0, { speak: s => said.push(s), now: () => 0 });
  g.intro();
  const seq = [];
  for (let i = 0; i < 9; i++) { const v = g.skip(); seq.push(v.k + ':' + v.phase); }
  t('손으로 넘기기', () => assert.deepStrictEqual(seq, ['1:wait', '1:ride', '2:walk', '3:wait', '3:ride', '4:walk', '4:arrived', '4:arrived', '4:arrived']));
  t('손으로 넘겨도 내리세요·타세요·도착을 말함', () => assert(said.includes('가온종로2가입니다. 내리세요') && said.includes('가온동문역입니다. 내리세요. 1번 출구로 나가세요') && said[said.length - 1].startsWith('목적지에 도착')));
}
{
  // 지하철 안: 위치가 끊기면 걸린 시간으로. 입구 곁에서 끊기면 역에 들어간 것으로
  const said = [];
  let clock = 0;
  const g = new X.TransitGuide(it0, { speak: s => said.push(s), now: () => clock });
  g.skip(); g.skip(); g.skip();                     // 버스 타고 내림 → 역 출구까지 걷기
  const ex = it0.legs[2].to;
  g.update({ lon: ex.lon + 0.0009, lat: ex.lat, acc: 10 });   // 출구 80m 앞에서 위치가 끊김
  t('입구 곁에서 위치가 끊기기 전에는 걷기', () => assert.strictEqual(g.view(clock).phase, 'walk'));
  clock += 21000;
  const v1 = g.tick(clock);
  t('20초 넘게 끊기면 역에 들어간 것으로(기다림, 짐작)', () => assert.deepStrictEqual([v1.k, v1.phase, v1.est], [3, 'wait', true]));
  clock += 150 * 1000;                               // 배차 5분 → 2.5분 기다린 것으로 본 뒤
  t('기다린 시간 안에는 그대로', () => assert.strictEqual(g.tick(clock), null));
  clock += 100 * 1000;                               // 탄 지 100초(역 하나 2분)
  const v2 = g.tick(clock);
  t('탄 뒤 시간으로 첫 역쯤(곧 내릴 역 알림)', () => { assert.deepStrictEqual([v2.phase, v2.left, v2.est], ['ride', 2, true]); assert(said.includes('곧 가온동문역입니다. 내릴 준비를 하세요')); });
  clock += 600 * 1000;
  const v3 = g.tick(clock);
  t('시간으로는 마지막 역 앞까지만(내린 것으로 넘기지 않음)', () => assert.deepStrictEqual([v3.k, v3.left], [3, 1]));
  const s2 = it0.legs[3].stops[2];
  const v4 = g.update({ lon: s2.lon, lat: s2.lat, acc: 20 });
  t('위치가 다시 들어오면 내린 곳부터(나오는 출구까지 걷기)', () => assert.deepStrictEqual([v4.k, v4.phase, v4.est], [4, 'walk', false]));
}
{
  // 놓친 단계: 걷는 중인데 지하철 길 위를 빠르게 가고 있으면 그 구간으로. 걸어가며 버스 길 곁을 지날 때는 그대로
  const g = new X.TransitGuide(it0, { now: () => 0 });
  const b1 = it0.legs[1].stops[1];
  const v0 = g.update({ lon: b1.lon + 0.0001, lat: b1.lat, acc: 8, speed: 1.3 });
  t('걷는 빠르기로 버스 길 곁: 건너뛰지 않음', () => assert.deepStrictEqual([v0.k, v0.phase], [0, 'walk']));
  const s1 = it0.legs[3].stops[1];
  const v1 = g.update({ lon: s1.lon, lat: s1.lat + 0.0002, acc: 30, speed: 11 });
  t('지하철 길 위를 빠르게: 그 구간으로 건너뜀', () => assert.deepStrictEqual([v1.k, v1.phase], [3, 'ride']));
}
t('모의 이동 빠르기: 걷기 1.3, 버스 7.5, 지하철 12 m/s', () => {
  const R = X.transitRoute(it0), at = l => R.speedAt((l.d0 + l.d1) / 2);
  assert.deepStrictEqual(J(it0.legs.map(at)), [1.3, 7.5, 1.3, 12, 1.3]);
});

(async () => {
  console.log('먼 길(v4.7): 도시간 구간');
  const FD = { lat: 36.3504, lon: 127.3845, name: '나래시 목적지' };
  const L0 = X.parseTransit(F.odsayInterPaths(O.lon, O.lat, FD.lon, FD.lat), O, FD);      // 이어 붙이기 전(ODsay 응답만)
  const interOf = it => it.legs.find(l => l.inter);
  t('도시간 구간: KTX·고속버스·SRT·시외버스(열차 종류 번호), 정류장 목록 없이 두 곳', () => {
    assert.deepStrictEqual(J(L0.map(it => it.legs.filter(l => l.inter).map(l => [l.kind, l.lines[0].name]))), [[['train', 'KTX']], [['coach', '고속버스']], [['train', 'SRT']], [['coach', '시외버스']]]);
    const k = interOf(L0[0]);
    assert.deepStrictEqual([k.n, k.stops.length, k.time, k.interval, k.way, k.lines[0].color], [1, 2, 3600, 30, '', '#1B5BB0']);
    assert.strictEqual(interOf(L0[2]).lines[0].color, '#6A2C8E');
  });
  t('이어 붙이기 전: 역까지 2km 넘는 곳은 걷기 대신 ‘이동’(걷기 거리에서 뺌), 요금은 totalPayment, 시간은 구간 합', () => {
    const it = L0[0];
    assert.deepStrictEqual(J(it.legs.map(l => l.kind + (l.far ? '(이동)' : ''))), ['walk', 'train', 'walk(이동)']);
    assert.strictEqual(it.fare, 23700);
    assert(it.walkM > 900 && it.walkM < 1200, it.walkM);
    assert.strictEqual(Math.round(it.time), Math.round(it.legs.reduce((a, l) => a + l.time, 0)));
    assert.deepStrictEqual([it.inter, it.far], [true, true]);
  });
  t('역 이름: 열차는 ‘역’, 고속·시외버스는 ‘터미널’', () => {
    const [k, e] = [interOf(L0[0]), interOf(L0[1])];
    assert.deepStrictEqual([X.stName(k, k.from), X.stName(k, k.to), X.stName(e, e.from), X.stName(e, e.to)], ['가온역', '나래남역', '가온고속버스터미널', '나래고속버스터미널']);
  });
  t('타기 말: 중간 역 수 대신 걸리는 시간', () => assert.deepStrictEqual([0, 1, 2].map(i => X.boardSay(interOf(L0[i]))), [
    '가온역에서 KTX를 타세요. 나래남역까지 약 1시간 갑니다', '가온고속버스터미널에서 고속버스를 타세요. 나래고속버스터미널까지 약 1시간 50분 갑니다', '가온남역에서 SRT를 타세요. 나래역까지 약 1시간 5분 갑니다']));
  t('‘이동’ 구간 말: 걸어가라고 하지 않음', () => {
    const a = L0[1].legs[0], z = L0[0].legs[2];
    assert.strictEqual(X.walkSay(a, a.dist), '가온고속버스터미널까지 2.5킬로미터 떨어져 있습니다. 지하철·버스나 택시로 가세요. 고속버스를 탑니다');
    assert.strictEqual(X.walkSay(z, z.dist), '목적지까지 3.5킬로미터 남았습니다. 대중교통이나 택시로 가세요');
    assert.strictEqual(X.walkSay(L0[0].legs[0], 1000), '가온역까지 1킬로미터 걸어가세요. KTX를 탑니다');
  });
  t('열차 → 시외버스(복합, pathType 20): 역과 터미널이 떨어져 있으면 사이에 걷기를 넣음', () => {
    const k = { trafficType: 4, trainType: 3, sectionTime: 50, distance: 90000, startName: '가온', startX: O.lon + 0.01, startY: O.lat + 0.005, endName: '다온', endX: 127.10, endY: 36.80, intervalTime: 60 };
    const c = { trafficType: 6, sectionTime: 40, distance: 50000, startName: '다온시외버스터미널', startX: 127.11, startY: 36.80, endName: '나래시외버스터미널', endX: FD.lon + 0.004, endY: FD.lat + 0.002 };
    const it = X.parseTransit({ result: { searchType: 1, path: [{ pathType: 20, info: { totalTime: 90, totalPayment: 15000 }, subPath: [k, c] }] } }, O, FD)[0];
    assert.deepStrictEqual(J(it.legs.map(l => l.kind + (l.far ? '(이동)' : ''))), ['walk', 'train', 'walk', 'coach', 'walk']);
    assert.deepStrictEqual([it.legs[1].lines[0].name, X.stName(it.legs[2].toRide, it.legs[2].to), Math.round(it.legs[2].dist / 10) * 10, it.xfer], ['무궁화', '다온시외버스터미널', 890, 1]);
  });
  t('모의 이동 빠르기: 이동 5, 열차 30, 고속버스 22 m/s', () => {
    const at = it => { const R = X.transitRoute(it); return it.legs.map(l => R.speedAt((l.d0 + l.d1) / 2)); };
    assert.deepStrictEqual(J([at(L0[0]), at(L0[1])]), [[1.3, 30, 5], [5, 22, 5]]);
  });

  console.log('먼 길(v4.7): 역·터미널까지 도시내 길 이어 붙이기');
  const calls = [];
  let fail = null;
  const answer = url => {
    const u = new URL(url), [sx, sy, ex, ey] = ['SX', 'SY', 'EX', 'EY'].map(k => +u.searchParams.get(k));
    if (fail) { const f = fail(sx, sy, ex, ey); if (f) return f; }
    const link = F.interStation(ex, ey) || F.interStation(sx, sy);
    return X.hav([sx, sy], [ex, ey]) < 700 ? { error: { code: '-98', msg: '출, 도착지가 700m이내입니다.' } }
      : link && link.fail ? { error: { code: '-99', msg: '검색결과가 없습니다.' } }
      : link ? F.odsayCityPaths(sx, sy, ex, ey) : F.odsayInterPaths(sx, sy, ex, ey);
  };
  const fetch = async url => { calls.push(url); return { ok: true, status: 200, text: async () => JSON.stringify(answer(url)) }; };
  const Y = load(['00-util', '01-geo', '06-phrase', '05c-transit'], { store: { settings: { odsayKey: 'TEST/key+=' } }, fetch, AbortController });
  const L = await Y.findTransit(O, FD);
  const legsOf = it => J(it.legs.map(l => (l.kind === 'walk' ? (l.far ? '이동' : '걷기') : `${l.kind}:${l.lines[0].name}`)));
  t('KTX 길: 걷기 → 1호선(가장 빠른 도시내 길) → 걷기 → KTX → 걷기 → 300번 버스 → 걷기', () => assert.deepStrictEqual(legsOf(L[0]), ['걷기', 'subway:1호선', '걷기', 'train:KTX', '걷기', 'bus:300', '걷기']));
  t('고속버스 길: 출발 쪽 도시내 길을 못 찾으면 ‘이동’, 도착 쪽은 이어 붙임', () => assert.deepStrictEqual(legsOf(L[1]), ['이동', 'coach:고속버스', '걷기', 'bus:300', '걷기']));
  t('SRT 길: 양쪽 다 이어 붙임', () => assert.deepStrictEqual(legsOf(L[2]), ['걷기', 'subway:1호선', '걷기', 'train:SRT', '걷기', 'bus:300', '걷기']));
  t('시외버스 길: 도착 터미널이 도착지 700m 안이면 걸어서(묻지 않음)', () => assert.deepStrictEqual(legsOf(L[3]), ['걷기', 'subway:1호선', '걷기', 'coach:시외버스', '걷기']));
  t('묻기: 처음 한 번 + 역·터미널마다 한 번(700m 안은 안 물음) = 8번', () => {
    assert.strictEqual(calls.length, 8);
    assert(calls.every(u => /\/searchPubTransPathT\?lang=0&SX=[\d.]+&SY=[\d.]+&EX=[\d.]+&EY=[\d.]+&apiKey=TEST%2Fkey%2B%3D$/.test(u)), calls[0]);
  });
  t('걷는 구간은 모두 1km 아래(역까지 7km 걸어가라는 일 없음)', () => assert(L.every(it => it.legs.every(l => l.kind !== 'walk' || l.far || l.dist < 1000)), JSON.stringify(L.map(it => it.legs.map(l => Math.round(l.dist))))));
  t('요금: 도시내 + 도시간 + 도시내(1,400 + 23,700 + 1,500)', () => assert.deepStrictEqual(J(L.map(it => it.fare)), [26600, 13000, 24500, 11600]));
  t('시간: 구간 합(도시내 8분 + KTX 60분 + 도시내 18분 = 86분)', () => {
    assert.strictEqual(Math.round(L[0].time), 86 * 60);
    assert.strictEqual(Math.round(L[0].time), Math.round(L[0].legs.reduce((a, l) => a + l.time, 0)));
  });
  t('환승 수: 1호선 → KTX → 300번 = 환승 2번, 이동 구간이 있는 길만 far', () => assert.deepStrictEqual(J([L[0].xfer, L.map(it => !!it.far)]), [2, [false, true, false, false]]));
  const n0 = calls.length;
  await Y.findTransit(O, FD);
  t('같은 출발·도착은 다시 묻지 않음', () => assert.strictEqual(calls.length, n0));
  const FD2 = { ...FD, lon: FD.lon + 0.005 };
  await Y.findTransit(O, FD2);
  t('다른 도착지: 출발 쪽 역까지의 길은 받아 둔 것(못 찾은 곳만 다시) — 처음 + 출발 쪽 1 + 도착 쪽 3', () => assert.strictEqual(calls.length - n0, 5));
  // 도시내 길을 묻다 호출 수가 다 되면: 그 사이는 ‘이동’으로(길 전체는 보여 줌)
  calls.length = 0;
  fail = (sx, sy, ex, ey) => (F.interStation(ex, ey) ? { error: [{ code: '429', message: 'API 호출 한도 초과' }] } : null);
  const FD3 = { ...FD, lat: FD.lat + 0.01 };
  const Lq = await Y.findTransit({ ...O, lat: O.lat + 0.01 }, FD3);
  fail = null;
  t('출발 쪽 도시내 길을 호출 수 초과로 못 받으면: 1km 남짓은 걷기, 3.5km 는 ‘이동’(길은 그대로 보임)', () => {
    assert.deepStrictEqual(legsOf(Lq[0]), ['걷기', 'train:KTX', '걷기', 'bus:300', '걷기']);
    assert.deepStrictEqual(legsOf(Lq[2]).slice(0, 2), ['이동', 'train:SRT']);
  });

  console.log('먼 길(v4.7): 안내');
  {
    const it = L[0], said = [];
    let clock = 0;
    const g = new Y.TransitGuide(it, { speak: s => said.push(s), now: () => clock });
    g.intro();
    for (let i = 0; i < 4; i++) g.skip();                     // 걷기 → 1호선 기다림 → 탐 → 걷기 → KTX 기다림
    const kx = it.legs[3];
    const w = g.view(clock);
    t('KTX 기다림: 타세요 말(걸리는 시간), 내릴 역까지 거리', () => {
      assert.deepStrictEqual([w.k, w.phase], [3, 'wait']);
      assert(said.includes('가온역에서 KTX를 타세요. 나래남역까지 약 1시간 갑니다'), said.join(' | '));
      assert(w.dist > 120000 && w.dist < 160000, w.dist);
    });
    const v1 = g.update({ lon: (kx.from.lon + kx.to.lon) / 2 + 0.1, lat: (kx.from.lat + kx.to.lat) / 2, acc: 20, speed: 40 });
    t('곧은 선에서 9km 떨어진 실제 선로를 달려도 탄 것으로(벗어남 아님), 내릴 역까지 거리', () => {
      assert.deepStrictEqual([v1.k, v1.phase, v1.off], [3, 'ride', false]);
      assert(v1.dist > 60000 && v1.dist < 90000, v1.dist);
      assert(v1.legRem > 1200 && v1.legRem < 2400, v1.legRem);
    });
    t('아직 ‘다음 역’·‘곧’ 말 없음', () => assert(!said.some(x => /^다음 역|^곧 /.test(x)), said.join(' | ')));
    const v2 = g.update({ lon: kx.to.lon, lat: kx.to.lat + 0.072, acc: 20, speed: 30 });
    t('내릴 역 8km 앞: ‘곧 나래남역입니다’', () => { assert.strictEqual(v2.phase, 'ride'); assert(said.includes('곧 나래남역입니다. 내릴 준비를 하세요')); });
    const v3 = g.update({ lon: kx.to.lon, lat: kx.to.lat + 0.004, acc: 15, speed: 3 });
    t('내릴 역 700m 안: 내림 → 버스 정류장까지 걷기', () => { assert.deepStrictEqual([v3.k, v3.phase], [4, 'walk']); assert(said.includes('나래남역입니다. 내리세요')); });
  }
  {
    const it = L[0], g = new Y.TransitGuide(it, { now: () => 0 }), kx = it.legs[3];
    const v = g.update({ lon: kx.from.lon + (kx.to.lon - kx.from.lon) * 0.006, lat: kx.from.lat + (kx.to.lat - kx.from.lat) * 0.006, acc: 10, speed: 1.2 });
    t('걷는 중 KTX 곧은 선 위에 있어도 KTX 로 건너뛰지 않음', () => assert.deepStrictEqual([v.k, v.phase], [0, 'walk']));
  }
  {
    const it = L[0], said = [];
    let clock = 0;
    const g = new Y.TransitGuide(it, { speak: s => said.push(s), now: () => clock });
    for (let i = 0; i < 4; i++) g.skip();
    clock = 21000;
    t('KTX 기다리는 중 위치가 끊겨도 기다린 시간(5분) 안에는 그대로', () => assert.strictEqual(g.tick(clock), null));
    clock = (300 + 1800) * 1000;
    const b = g.tick(clock);
    t('탄 뒤 걸린 시간으로 얼마나 왔는지(짐작)', () => { assert.deepStrictEqual([b.phase, b.est], ['ride', true]); assert(b.legRem > 1500 && b.legRem < 2100, b.legRem); });
    t('아직 ‘곧’ 아님', () => assert(!said.some(x => x.startsWith('곧 '))));
    clock = 3400 * 1000;
    g.tick(clock);
    t('내리기 10분 전쯤 ‘곧 나래남역입니다’', () => assert(said.includes('곧 나래남역입니다. 내릴 준비를 하세요')));
  }
  {
    const it = L[1], said = [];
    const g = new Y.TransitGuide(it, { speak: s => said.push(s), now: () => 0 });
    g.intro();
    t('‘이동’으로 시작하는 길: 걸어가라고 하지 않음', () => assert(said.includes('가온고속버스터미널까지 2.5킬로미터 떨어져 있습니다. 지하철·버스나 택시로 가세요. 고속버스를 탑니다'), said.join(' | ')));
  }

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
