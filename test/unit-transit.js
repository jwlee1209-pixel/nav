// 대중교통(v3.9) 단위 시험: node test/unit-transit.js
//  · ODsay 응답 읽기(구간·노선 색·출구·걷는 구간 양 끝·없는 걷기 넣기·같은 역 갈아타기 빼기)·정렬·오류 말
//  · 카카오맵·네이버 지도로 넘기는 주소 · 안내 말
//  · 안내(TransitGuide): 길을 따라 움직이면 걷기 → 타기 → 다음 정류장에서 내리세요 → 내리세요 → 갈아타기 → 도착,
//    손으로 넘기기, 위치가 끊긴 지하철 안에서 시간으로 짐작, 놓친 단계 건너뛰기, 걷다가 버스 길 곁을 지날 때는 건너뛰지 않음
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

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
