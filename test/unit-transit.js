// 대중교통(v3.9) 단위 시험: node test/unit-transit.js
//  · ODsay 응답 읽기(구간·노선 색·출구·걷는 구간 양 끝·없는 걷기 넣기·같은 역 갈아타기 빼기)·정렬·오류 말
//  · 카카오맵·네이버 지도로 넘기는 주소 · 안내 말
//  · 안내(TransitGuide): 길을 따라 움직이면 걷기 → 타기 → 다음 정류장에서 내리세요 → 내리세요 → 갈아타기 → 도착,
//    손으로 넘기기, 위치가 끊긴 지하철 안에서 시간으로 짐작, 놓친 단계 건너뛰기, 걷다가 버스 길 곁을 지날 때는 건너뛰지 않음
//  · 출구·갈아타기(v7.4): 역 안에서 갈아타기, 기다리는 시간·환승 거리 어림, ‘추천’은 갈아타기 한 번에 5분, 나갈 출구를 내리기 전에·가는 방법 목록,
//    출구로 나가는 단계, 걷는 길 넣기, 큰 역의 먼 출구, 지하에서 두 번 갈아타며 짐작하기, 흐리거나 엉뚱한 위치, 탈 역보다 앞쪽에서 걷기 시작할 때
//  · 빠른 하차(v7.5): 출구 쪽 계단 고르기(가는 방향·먼 출구·모르는 역), 글·말, 앱에 든 자료 검사
//  · 먼 길(v4.7): 도시간 구간(KTX·SRT·고속·시외버스) 읽기, 역·터미널까지 도시내 길 이어 붙이기(가장 빠른 것·700m 안은 걷기·
//    못 찾으면 ‘이동’), 묻는 횟수·받아 두기, 요금·시간, 말, 안내(곧은 선에서 떨어져도 탄 것으로·곧 내릴 역·내림·건너뛰지 않음·시간 짐작)
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const store = { settings: { odsayKey: '' } };
const X = load(['00-util', '01-geo', '06-phrase', '05c-transit', '05j-quickexit', '07l-exitdoors', '09-sim'], { store });
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const J = x => JSON.parse(JSON.stringify(x));    // vm 안에서 만든 배열·객체를 이쪽 것으로
const sp = s => s.replace(/\u00a0/g, ' ');        // 붙여 둔 빈칸(‘빠른 하차 3-2’)을 보통 빈칸으로
const O = { lat: F.P.A[1], lon: F.P.A[0], name: '현재 위치' }, D = { lat: F.P.G[1], lon: F.P.G[0], name: '대학로 테스트 목적지' };
const list = X.parseTransit(F.odsayPaths(), O, D);
const it0 = list[0];

console.log('ODsay 응답 읽기');
t('길 3가지', () => assert.strictEqual(list.length, 3));
t('추천 길: 걷기 → 버스 → 걷기 → 지하철 → 걷기', () => assert.deepStrictEqual(J(it0.legs.map(l => l.kind)), ['walk', 'bus', 'walk', 'subway', 'walk']));
t('시간(구간의 합 + 기다리기: 버스 두 노선 8분 간격 ÷ 3, 지하철 5분 간격 ÷ 2)·요금·환승·걷기', () => assert.deepStrictEqual([it0.time, it0.fare, it0.xfer, it0.walkM], [208 + 360 + 227 + 240 + 344 + 160 + 150, 1500, 1, 590]));
t('구간 시간(초): 걷기는 ODsay(3·3·4분)보다 길게 — 곧은 거리 1m 에 1.25초, 지하철 출구마다 1분(v7.4)', () => {
  assert.deepStrictEqual(J(it0.legs.map(l => l.time)), [208, 360, 227, 240, 344]);
  for (const [i, stair] of [[0, 0], [2, 60], [4, 60]]) { const l = it0.legs[i]; assert.strictEqual(l.time, Math.round(X.hav([l.from.lon, l.from.lat], [l.to.lon, l.to.lat]) * 1.25 + stair)); }
});
t('버스: 두 노선(472 간선 파랑, 7212 지선 초록), 3정거장, 배차 8분', () => {
  const b = it0.legs[1];
  assert.deepStrictEqual(J([b.lines.map(l => l.name), b.lines.map(l => l.color), b.n, b.interval, b.stops.length]), [['472', '7212'], ['#3D5BAB', '#3A9E2C'], 3, 8, 4]);
});
t('지하철: ‘수도권 4호선’ → ‘4호선’(노선색), 방면, 들어가는·나오는 출구', () => {
  const s = it0.legs[3];
  // ODsay 의 way 는 늘 내릴 역(가온동문)이다 → 타는 곳 표지처럼 다음 역(v7.4)
  assert.deepStrictEqual([s.lines[0].name, s.lines[0].color, s.way, s.n, s.exitIn.no, s.exitOut.no], ['4호선', '#00A5DE', '가온종로5가', 2, '2', '1']);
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
  assert.strictEqual(said[1], '가온시청앞 정류장에서 472번이나 7212번 버스를 타세요. 3정거장 가서 가온종로2가에서 내려 101번 버스로 갈아탑니다');
});
t('좌표가 없는 길은 버림', () => {
  const j = F.odsayPaths();
  delete j.result.path[1].subPath[1].startX;
  assert.deepStrictEqual(J(X.parseTransit(j, O, D).map(x => x.id)), ['tr0', 'tr2']);
});

console.log('정렬');
const ids = p => J(X.sortTransit(list, p).map(x => x.id));
t('추천(시간 + 갈아타기 한 번에 5분)·빠른 순·환승 적은 순·덜 걷는 순', () => {
  assert.deepStrictEqual([ids('rec'), ids('time'), ids('xfer'), ids('walk')], [['tr2', 'tr0', 'tr1'], ['tr0', 'tr2', 'tr1'], ['tr2', 'tr1', 'tr0'], ['tr1', 'tr0', 'tr2']]);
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
t('걷기(지하철 출구)', () => assert.strictEqual(X.walkSay(it0.legs[2], 180), '가온종로3가역 2번 출구까지 200미터 걸어가세요. 4호선 가온종로5가 방면 열차를 탑니다'));
t('타기(지하철)', () => assert.strictEqual(X.boardSay(it0.legs[3]), '가온종로3가역에서 4호선 가온종로5가 방면 열차를 타세요. 2개 역 가서 가온동문역에서 내립니다'));
t('타기: 내려서 할 일까지(출구)', () => assert.strictEqual(X.boardSay(it0.legs[3], it0.legs[4]), '가온종로3가역에서 4호선 가온종로5가 방면 열차를 타세요. 2개 역 가서 가온동문역에서 내려 1번 출구로 나갑니다'));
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
  t('단계: 걷기 → 버스 기다림 → 버스 → 걷기 → 지하철 기다림 → 지하철 → 출구로 나가기 → 걷기 → 도착', () => assert.deepStrictEqual(phases,
    ['0:walk', '1:wait', '1:ride', '2:walk', '3:wait', '3:ride', '4:exit', '4:walk', '4:arrived']));
  t('말한 순서', () => assert.deepStrictEqual(said, [
    '대학로 테스트 목적지까지 대중교통 안내를 시작합니다. 약 28분 걸립니다',
    '가온시청앞 정류장까지 150미터 걸어가세요. 472번이나 7212번 버스를 탑니다',
    '가온시청앞 정류장에서 472번이나 7212번 버스를 타세요. 3정거장 가서 가온종로2가에서 내려 4호선으로 갈아탑니다',
    '다음 정류장, 가온종로2가에서 내리세요. 4호선으로 갈아탑니다',
    '가온종로2가입니다. 내리세요',
    '가온종로3가역 2번 출구까지 150미터 걸어가세요. 4호선 가온종로5가 방면 열차를 탑니다',
    '가온종로3가역에서 4호선 가온종로5가 방면 열차를 타세요. 2개 역 가서 가온동문역에서 내려 1번 출구로 나갑니다',
    '다음 역, 가온동문역에서 내리세요. 1번 출구로 나갑니다',
    '가온동문역입니다. 내리세요. 1번 출구로 나가세요',
    '목적지까지 250미터 걸어가세요',
    '목적지에 도착했습니다. 대중교통 안내를 마칩니다',
  ]));
}
{
  // 남은 시간·거리: 처음엔 길 전체, 버스를 반쯤 타면 줄고, 도착하면 0
  const g = new X.TransitGuide(it0, { now: () => 0 });
  const v0 = g.view(0);
  t('처음 남은 시간 = 걷기·기다리기·타기의 합(28분 9초)', () => assert.strictEqual(Math.round(v0.rem), 1689));
  const R = X.transitRoute(it0), mid = (it0.legs[1].d0 + it0.legs[1].d1) / 2;
  let v = null;
  ride(g, R, { to: mid, onView: x => { v = x; } });
  t('버스를 반쯤 타면 남은 정거장·시간이 준다', () => { assert.strictEqual(v.phase, 'ride'); assert(v.left >= 1 && v.left <= 2, v.left); assert(v.rem < 1689 - 208 - 160 - 100, v.rem); });
}
{
  // 손으로 넘기기: 도착했어요 → 탔어요 → 내렸어요 … → 나왔어요(출구, v7.4) → 도착했어요
  const said = [];
  const g = new X.TransitGuide(it0, { speak: s => said.push(s), now: () => 0 });
  g.intro();
  const seq = [];
  for (let i = 0; i < 9; i++) { const v = g.skip(); seq.push(v.k + ':' + v.phase); }
  t('손으로 넘기기', () => assert.deepStrictEqual(seq, ['1:wait', '1:ride', '2:walk', '3:wait', '3:ride', '4:exit', '4:walk', '4:arrived', '4:arrived']));
  t('손으로 넘겨도 내리세요·타세요·도착을 말함', () => assert(said.includes('가온종로2가입니다. 내리세요') && said.includes('가온동문역입니다. 내리세요. 1번 출구로 나가세요') && said[said.length - 1].startsWith('목적지에 도착')));
}
{
  // 지하철 안: 위치가 끊기면 걸린 시간으로. 입구 곁에서 끊기면 역에 들어간 것으로
  const said = [];
  let clock = 0;
  const g = new X.TransitGuide(it0, { speak: s => said.push(s), now: () => clock });
  g.skip(); g.skip(); g.skip();                     // 버스 타고 내림 → 역 출구까지 걷기
  const ex = it0.legs[2].to;
  g.update({ lon: ex.lon + 0.0009, lat: ex.lat, acc: 10, speed: 1.2 });   // 출구 80m 앞에서 위치가 끊김
  t('입구 곁에서 위치가 끊기기 전에는 걷기', () => assert.strictEqual(g.view(clock).phase, 'walk'));
  clock += 21000;
  const v1 = g.tick(clock);
  t('20초 넘게 끊기면 역에 들어간 것으로(기다림, 짐작)', () => assert.deepStrictEqual([v1.k, v1.phase, v1.est], [3, 'wait', true]));
  clock = 205 * 1000;                                // 타는 곳까지 1분 + 배차 5분의 절반
  t('기다린 시간 안에는 그대로', () => { const v = g.tick(clock); assert.deepStrictEqual([v.k, v.phase], [3, 'wait']); });
  clock = 315 * 1000;                                // 탄 지 105초(역 하나 2분)
  const v2 = g.tick(clock);
  t('탄 뒤 시간으로 첫 역쯤(곧 내릴 역·나갈 출구 알림 — 짐작이므로 안내 방송을 들으라고)', () => {
    assert.deepStrictEqual([v2.phase, v2.left, v2.est], ['ride', 2, true]);
    assert(said.includes('곧 가온동문역에 닿을 시간입니다. 안내 방송을 듣고 내리세요. 1번 출구로 나갑니다'), said.join(' | '));
  });
  clock = 500 * 1000;                                // 닿을 시각(450초)에서 50초
  t('닿을 시각에서 1분 안에는 아직 내리기 전', () => { const v = g.tick(clock); assert.deepStrictEqual([v.k, v.phase, v.left], [3, 'ride', 1]); });
  clock = 1000 * 1000;
  const v3 = g.tick(clock);
  t('1분이 지나면 내린 것으로 짐작: 1번 출구로 나가기(v7.4 — 예전에는 여기서 멈춰 있었다)', () => assert.deepStrictEqual([v3.k, v3.phase, v3.est, v3.leg.exit.no], [4, 'exit', true, '1']));
  const s2 = it0.legs[3].stops[2];
  const v4 = g.update({ lon: s2.lon, lat: s2.lat, acc: 20 });
  t('위치가 다시 역에서 잡히면 짐작이 아니라 내린 것으로(출구로 나가기)', () => assert.deepStrictEqual([v4.k, v4.phase, v4.est], [4, 'exit', false]));
  const x1 = it0.legs[4].from;
  const v5 = g.update({ lon: x1.lon + 0.0001, lat: x1.lat, acc: 10, speed: 1.2 });
  t('출구 곁에서 잡히면 나온 것으로: 목적지까지 걷기', () => { assert.deepStrictEqual([v5.k, v5.phase], [4, 'walk']); assert(said.includes('목적지까지 250미터 걸어가세요')); });
}
{
  // 놓친 단계: 걷는 중인데 지하철 길 위를 빠르게 가고 있으면 그 구간으로. 걸어가며 버스 길 곁을 지날 때는 그대로
  let clock = 0;
  const g = new X.TransitGuide(it0, { now: () => clock });
  const b1 = it0.legs[1].stops[1];
  const v0 = g.update({ lon: b1.lon + 0.0001, lat: b1.lat, acc: 8, speed: 1.3 });
  t('걷는 빠르기로 버스 길 곁: 건너뛰지 않음', () => assert.deepStrictEqual([v0.k, v0.phase], [0, 'walk']));
  const s1 = it0.legs[3].stops[1];
  let v1 = null;
  for (let i = 0; i <= 6; i++) { clock += 1000; v1 = g.update({ lon: s1.lon - 0.0009 + i * 0.00013, lat: s1.lat + 0.0002, acc: 30, speed: 11 }); if (i === 1) t('빠른 위치 하나둘로는 건너뛰지 않음(v7.4)', () => assert.strictEqual(v1.k, 0)); }
  t('지하철 길 위를 5초 넘게 빠르게: 그 구간으로 건너뜀', () => assert.deepStrictEqual([v1.k, v1.phase], [3, 'ride']));
}
t('모의 이동 빠르기: 걷기 1.3, 버스 7.5, 지하철 12 m/s', () => {
  const R = X.transitRoute(it0), at = l => R.speedAt((l.d0 + l.d1) / 2);
  assert.deepStrictEqual(J(it0.legs.map(at)), [1.3, 7.5, 1.3, 12, 1.3]);
});

// ── 출구·갈아타기(v7.4) ──
{
  const XD = F.EXD, XL = X.parseTransit(F.odsayExitPaths(), O, XD), [A, C, B] = XL;       // A 지하철 둘 + 버스(환승 2) · C 지하철 + 버스(환승 1) · B 버스만
  const G2 = load(['00-util', '01-geo'], {}), hav = G2.hav;
  // ㄱ자로 걷는 길(가짜)
  const way = (a, b, k = 1) => { const co = [[a.lon, a.lat], [b.lon, a.lat], [b.lon, b.lat]].filter((p, i, L) => !i || hav(L[i - 1], p) > 1), cum = J(Array.from(G2.cumDist(co))), m = cum[cum.length - 1] * k; return { id: 'w', coords: co, cum, distance: m, duration: m / 1.25, steps: [] }; };
  const at = q => ({ lon: q.lon, lat: q.lat });
  const go = (it, t0 = 0) => { const said = [], c = { t: t0 }; return { said, c, g: new X.TransitGuide(it, { speak: s => said.push(s), now: () => c.t }) }; };

  console.log('출구·갈아타기(v7.4): 읽기와 추천 순서');
  t('지하철 → 지하철: 걷는 구간 없이 역 안에서 갈아타기(예전에는 ‘라온역까지 50미터 걸어가세요’)', () => {
    assert.deepStrictEqual(J(A.legs.map(l => l.kind)), ['walk', 'subway', 'subway', 'walk', 'bus', 'walk']);
    const x = A.legs[2];
    assert(x.xfer.m >= 60 && x.xfer.m <= 110, x.xfer.m); assert.strictEqual(x.xfer.t, 40 + x.xfer.m);
    assert.strictEqual(x.wait, 240 + x.xfer.t);        // 8분 간격의 절반 + 걷기
    assert.strictEqual(A.legs[1].door, '3-2');
  });
  const sub = (st, line, lon = 127, lat = 37.5) => ({ kind: 'subway', from: { name: st, lon, lat }, to: { name: st, lon, lat }, lines: [{ name: X.lineShort ? X.lineShort(line) : line }] });
  t('환승 거리: 서울교통공사 표(교대 75m, 잠실 190m, 신설동 1·2호선 159m, 이수 = 총신대입구 171m, 서울역 공항철도 309m)', () => assert.deepStrictEqual(
    [['교대(법원·검찰청)', '2호선', '3호선'], ['잠실(송파구청)', '8호선', '2호선'], ['신설동', '1호선', '2호선'], ['이수', '7호선', '4호선'], ['서울역', '1호선', '공항철도'], ['선릉', '2호선', '수인분당선'], ['강남', '2호선', '신분당선']]
      .map(([s, a, b]) => X.xferDist(sub(s, a), sub(s, b))), [75, 190, 159, 171, 309, 81, 214]));
  t('표에 없으면 두 역 자리가 떨어진 만큼으로 어림(60~300m), 같은 노선의 급행·일반은 바로 곁', () => {
    assert.strictEqual(X.xferDist(sub('판교', '신분당선'), sub('판교', '경강선')), 60);
    assert.strictEqual(X.xferDist(sub('없는역', '부산 1호선'), sub('없는역', '부산 2호선', 127.02)), 300);
    assert.strictEqual(X.xferDist(sub('여의도', '9호선(급행)'), sub('여의도', '9호선')), 0);
  });
  t('기다리는 시간: 간격 ÷ (노선 수+1), 모르면 지하철 6분·버스 12분 간격, 처음은 10분까지·갈아탈 때는 30분까지, 도시간은 0', () => {
    const w = (kind, interval, n, first, extra) => X.waitGuess({ kind, interval, lines: Array(n).fill({}), ...extra }, first);
    assert.deepStrictEqual([w('bus', 8, 1, true), w('bus', 8, 3, true), w('subway', 0, 1, false), w('bus', 0, 1, false), w('bus', 60, 1, true), w('bus', 90, 1, false), w('train', 30, 1, false, { inter: true })], [240, 120, 180, 360, 600, 1800, 0]);
  });
  const Q = (id, min, xfer, walkM = 0, rank = 0) => ({ id, time: min * 60, xfer, walkM, rank });
  const first = (...L) => X.sortTransit(L, 'rec')[0].id;
  t('같은 시간이면 덜 갈아타는 길', () => assert.strictEqual(first(Q('두번', 40, 2), Q('한번', 40, 1)), '한번'));
  t('한 번 더 갈아타 4분 빠른 것으로는 바뀌지 않고, 5분 빠르면 바뀐다', () => {
    assert.strictEqual(first(Q('더', 36, 1), Q('덜', 40, 0)), '덜');
    assert.strictEqual(first(Q('더', 35, 1), Q('덜', 40, 0)), '더');
  });
  t('두 번 더 갈아타려면 10분 빨라야', () => { assert.strictEqual(first(Q('더', 31, 2), Q('덜', 40, 0)), '덜'); assert.strictEqual(first(Q('더', 30, 2), Q('덜', 40, 0)), '더'); });
  t('화면에 보이는 분으로 견준다(35분 20초와 39분 40초는 5분 차이)', () => assert.strictEqual(first({ ...Q('더', 0, 1), time: 35 * 60 + 20 }, { ...Q('덜', 0, 0), time: 39 * 60 + 40 }), '더'));
  t('시간·환승이 같으면 덜 걷는 길, 그것도 같으면 ODsay 순서', () => { assert.strictEqual(first(Q('가', 40, 1, 500, 0), Q('나', 40, 1, 300, 1)), '나'); assert.strictEqual(first(Q('가', 40, 1, 300, 1), Q('나', 40, 1, 300, 0)), '나'); });
  t('지어낸 길: 35분(환승 1) → 40분(환승 없음) → 34분(환승 2). 빠른 순은 그대로 빠른 차례', () => {
    assert.deepStrictEqual(J(X.sortTransit(XL, 'rec').map(x => [x.id, X.trMin(x), x.xfer])), [['tr1', 35, 1], ['tr2', 40, 0], ['tr0', 34, 2]]);
    assert.deepStrictEqual(J(X.sortTransit(XL, 'time').map(x => x.id)), ['tr0', 'tr1', 'tr2']);
  });
  t('첫째가 가장 빠른 길이 아니면 까닭을 적는다(추천일 때만)', () => {
    assert.strictEqual(X.whyFirst(X.sortTransit(XL, 'rec'), 'rec'), '가장 빠른 길보다 1분 더 걸리지만 1번 덜 갈아탑니다');
    assert.strictEqual(X.whyFirst(X.sortTransit(XL, 'time'), 'time'), ''); assert.strictEqual(X.whyFirst([B], 'rec'), '');
  });

  console.log('출구·갈아타기(v7.4): 이름·말·가는 방법');
  t('정류장 이름의 마침표는 가운뎃점으로, 정류장 번호, 다음 정류장 방면', () => { const b = C.legs[3]; assert.deepStrictEqual([b.from.name, b.ars, b.way], ['마루역6·7번출구', '22-009', '별빛마을·구름아파트']); });
  t('버스 번호의 괄호는 떼어 읽는다(‘8146(평일운행)번’이라고 하지 않음)', () => {
    assert.deepStrictEqual(J([X.busNo('8146(평일운행)'), X.busNo('9-1')]), [{ name: '8146', note: '평일운행' }, { name: '9-1' }]);
    assert.strictEqual(X.rideName(C.legs[3], true), '146번이나 8146번 버스');
    assert.strictEqual(X.rideName({ kind: 'bus', lines: [{ name: '8146', note: '평일운행' }] }), '8146번(평일운행)');
    assert.strictEqual(X.rideName({ kind: 'bus', lines: ['1', '2', '3', '4', '5'].map(name => ({ name })) }), '1·2·3번 외 2');
  });
  t('조사: ‘9호선(급행)으로’', () => assert.strictEqual(X.thenSay({ kind: 'subway', xfer: {}, lines: [{ name: '9호선(급행)' }] }), '9호선(급행)으로 갈아탑니다'));
  t('타면서: 어디서 내려 몇 번 출구로 나가 무엇으로 갈아타는지까지', () => assert.strictEqual(X.boardSay(C.legs[1], C.legs[2]),
    '다온역에서 2호선 라온 방면 열차를 타세요. 2개 역 가서 마루역에서 내려 6번 출구로 나가 146번이나 8146번 버스로 갈아탑니다'));
  t('내리기 전: ‘다음 역, 마루역에서 내리세요. 6번 출구로 나가 …’', () => assert.strictEqual(X.nextStopSay(C.legs[1], C.legs[2]), '다음 역, 마루역에서 내리세요. 6번 출구로 나가 146번이나 8146번 버스로 갈아탑니다'));
  t('역 안에서 갈아타기: ‘5호선으로 갈아탑니다’ → ‘5호선 바다 방면 열차로 갈아타세요’', () => {
    assert.strictEqual(X.nextStopSay(A.legs[1], A.legs[2]), '다음 역, 라온역에서 내리세요. 5호선으로 갈아탑니다');
    assert.strictEqual(X.boardSay(A.legs[2], A.legs[3]), '5호선 바다 방면 열차로 갈아타세요. 2개 역 가서 하늘역에서 내려 2번 출구로 나가 77번 버스로 갈아탑니다');
  });
  t('출구에서 정류장까지: ODsay 의 역 한가운데 거리(290m)가 아니라 출구에서 잰 거리', () => assert(C.legs[2].len > 80 && C.legs[2].len < 130, C.legs[2].len));
  t('정류장이 출구 바로 앞이면 ‘바로 앞이 …’', () => assert.strictEqual(X.walkSay(C.legs[2], 12), '바로 앞이 마루역6·7번출구 정류장입니다. 146번이나 8146번 버스를 탑니다'));
  t('가는 방법 목록', () => assert.deepStrictEqual(J(X.transitSteps(C).map(s => [s.k, s.no, s.t, s.sub])), [
    ['walk', '', '걷기 4분', '다온역 3번 출구까지 190m'],
    ['ride', '', '다온역 → 마루역', '라온 방면 · 2개 역 6분 · 배차 약 6분'],
    ['walk', '6', '6번 출구로 나가 걷기 4분', '마루역6·7번출구 정류장(22-009)까지 100m'],
    ['ride', '', '마루역6·7번출구 → 은하수공원', '정류장 22-009 · 별빛마을·구름아파트 방면 · 2정거장 10분 · 배차 약 10분'],
    ['walk', '', '걷기 4분', '목적지까지 170m']]));
  t('갈아타기는 따로 한 줄, 빠른 환승 자리', () => {
    const s = X.transitSteps(A);
    assert.deepStrictEqual(J(s.map(x => x.k)), ['walk', 'ride', 'xfer', 'ride', 'walk', 'ride', 'walk']);
    assert.deepStrictEqual([sp(s[1].sub), s[2].t, s[2].sub], ['라온 방면 · 1개 역 3분 · 배차 약 6분 · 빠른 환승 3-2', '5호선으로 갈아타기', '라온역 안에서 걷기 약 2분']);
  });
  t('정류장이 출구 5m 곁이어도 출구로 나가는 구간은 남긴다', () => {
    const j = F.odsayExitPaths(), p = j.result.path[1], x = p.subPath[1];
    Object.assign(p.subPath[2], { distance: 20, sectionTime: 1 }); Object.assign(p.subPath[3], { startX: x.endExitX + 0.00005, startY: x.endExitY });
    const it = X.parseTransit(j, O, XD)[1], s = X.transitSteps(it)[2];
    assert.deepStrictEqual([it.legs[2].kind, it.legs[2].exit.no, s.t, s.sub], ['walk', '6', '6번 출구로 나가기', '바로 앞 마루역6·7번출구 정류장(22-009)']);
  });

  t('급행·광역버스가 서지 않고 지나는 정류장은 정거장 수·방면·다음 정류장에서 빼고, 길 모양에는 남긴다', () => {
    const j = F.odsayExitPaths(), b = j.result.path[2].subPath[1];       // 9번 버스: 가온시청앞 → 라온시장 → 마루역6.7번출구 → 별빛마을 → 은하수공원
    b.passStopList.stations[1].isNonStop = b.passStopList.stations[3].isNonStop = 'Y'; b.stationCount = 2;
    const it = X.parseTransit(j, O, XD)[2], l = it.legs[1], said = [];
    assert.deepStrictEqual([l.n, l.way, l.stops.length, l.cum.length], [2, '마루역6·7번출구', 5, 5]);
    const g = new X.TransitGuide(it, { speak: s => said.push(s), now: () => 0 });
    g.skip(); g.skip();
    const v1 = g.update({ ...at(l.stops[1]), acc: 8, speed: 9 }), n1 = said.filter(x => x.startsWith('다음 정류장')).length, v2 = g.update({ ...at(l.stops[2]), acc: 8, speed: 9 });
    assert.deepStrictEqual([v1.left, n1, v2.left], [2, 0, 1]);
    assert(said.includes('다음 정류장, 은하수공원에서 내리세요'), said.join(' | '));
  });
  t('출구 번호만 있고 자리가 없어도 번호는 알려 준다', () => {
    const j = F.odsayExitPaths(), s = j.result.path[1].subPath[1]; delete s.endExitX; delete s.endExitY;
    const it = X.parseTransit(j, O, XD)[1];
    assert.strictEqual(it.legs[2].exit.no, '6'); assert(X.nextStopSay(it.legs[1], it.legs[2]).includes('6번 출구로 나가'));
  });
  t('막차·첫차를 따지지 않는다는 알림: 밤 11시 반 ~ 새벽 5시 반', () => {
    const L = load(['00-util', '01-geo', '06-phrase', '05c-transit', '05j-quickexit', '07l-exitdoors', '12h-transit'], { store }).lateTransit, at = (h, m) => L(new Date(2026, 11, 26, h, m));
    assert.deepStrictEqual([at(23, 29), at(23, 30), at(2, 0), at(5, 29), at(5, 30), at(13, 0)], [false, true, true, true, false, false]);
  });

  console.log('출구·갈아타기(v7.4): 걷는 길');
  t('걷는 길을 넣으면 한 줄·거리가 그 길로, 시간은 2분 넘게 길 때만', () => {
    const it = X.cloneTransit(C), l = it.legs[2], t0 = it.time, w = way(l.from, l.to);
    assert(X.setWay(it, l, w)); assert.strictEqual(it.time, t0); assert.strictEqual(l.len, w.distance);
    assert(it.coords.some(c => hav(c, w.coords[1]) < 1), '꺾인 곳');
    assert(it.legs.every((x, i) => !i || x.d0 >= it.legs[i - 1].d1 - 0.01));
    const it2 = X.cloneTransit(C), l2 = it2.legs[2];
    assert(X.setWay(it2, l2, { ...w, distance: 480, duration: 384 })); assert.strictEqual(it2.time, t0 + 384 + 60 - 240, '출구에서 1분까지');
    assert.strictEqual(C.legs[2].way, undefined, '받아 둔 결과는 그대로');
  });
  t('터무니없이 도는 길(곧은 거리의 3.5배 + 200m 넘게)은 쓰지 않음', () => { const it = X.cloneTransit(C), l = it.legs[2]; assert.strictEqual(X.setWay(it, l, { ...way(l.from, l.to), distance: 520 }), false); assert.strictEqual(l.way, undefined); });
  t('사본의 ‘걸어가서 탈 구간’은 사본끼리 잇는다', () => { const it = X.cloneTransit(C); assert.strictEqual(it.legs[2].toRide, it.legs[3]); });

  console.log('출구·갈아타기(v7.4): 안내');
  {
    // 6번 출구는 역 한가운데에서 선로를 따라 230m 뒤쪽. 지하에서 위치가 끊겼다가 그 출구로 나와서 잡힌다
    const { said, c, g } = go(C), e = C.legs[1].exitOut;
    g.skip(); g.skip();                                 // 다온역 도착 → 탐
    c.t = 400e3;
    const v = g.update({ ...at(e), lon: e.lon + 0.00005, acc: 12, speed: 1.1 });
    t('큰 역: 내릴 역에서 230m 떨어진 출구로 나와도 내린 것으로 보고 정류장까지 걷기(예전에는 계속 ‘내리기’)', () => assert.deepStrictEqual([v.k, v.phase], [2, 'walk']));
    t('말: 내리세요(6번 출구) → 정류장까지 걸어가세요', () => { assert(said.includes('마루역입니다. 내리세요. 6번 출구로 나가세요'), said.join(' | ')); assert(said.includes('마루역6·7번출구 정류장까지 100미터 걸어가세요. 146번이나 8146번 버스를 탑니다'), said.join(' | ')); });
  }
  {
    // 땅 위 역처럼 위치가 계속 잡힐 때: 내린 뒤 바로 ‘나왔음’이 되지 않고, 출구 번호가 남아 있다
    const { c, g } = go(C), d2 = C.legs[1].to;
    g.skip(); g.skip();
    let v = null;
    for (let i = 0; i <= 36; i++) { c.t += 10e3; v = g.update({ ...at(d2), lon: C.legs[1].from.lon + (d2.lon - 0.0012 - C.legs[1].from.lon) * i / 36, acc: 8, speed: 5 }); }
    for (let i = 0; i < 20; i++) { c.t += 1000; v = g.update({ ...at(d2), lon: d2.lon - 0.0002, acc: 8, speed: 0.5 }); }
    t('승강장에서 위치가 잡혀도 ‘6번 출구로 나가기’', () => assert.deepStrictEqual([v.k, v.phase, v.leg.exit.no], [2, 'exit', '6']));
    v = g.skip();
    t('‘나왔어요’를 누르면 걷기', () => assert.deepStrictEqual([v.k, v.phase], [2, 'walk']));
  }
  {
    // 안내한 출구(6번)가 아니라 반대쪽 출구로 나왔을 때, 안내한 입구가 아닌 다른 입구로 들어갔을 때
    const { c, g } = go(C), d2 = C.legs[1].to;
    g.skip(); g.skip(); c.t = 400e3; g.skip();          // 탐 → 내림(지하)
    c.t = 500e3;
    let v = null; const ph = [];
    for (let i = 0; i < 11; i++) { c.t += 1000; v = g.update({ lat: d2.lat - 0.0003, lon: d2.lon + 0.0007 + i * 0.00001, acc: 10, speed: 1.1 }); ph.push(v.phase); }
    t('반대쪽 출구로 나와도 위치가 8초 넘게 또렷하면 나온 것으로', () => { assert.strictEqual(ph[1], 'exit'); assert.deepStrictEqual([v.k, v.phase], [2, 'walk']); });
    const x = go(C), s0 = C.legs[1].from;
    x.g.update({ lat: s0.lat + 0.0002, lon: s0.lon + 0.0018, acc: 10, speed: 1.2 });      // 역에서 160m, 3번 출구에서 190m
    x.c.t = 21e3; const w = x.g.tick(x.c.t);
    t('다른 입구 곁에서 끊겨도 역에 들어간 것으로', () => assert.deepStrictEqual([w && w.k, w && w.phase], [1, 'wait']));
  }
  {
    // 지하에서 위치 없이 2호선 → 5호선: 걸린 시간으로 갈아탄 뒤까지
    const { said, c, g } = go(A), e = A.legs[0].to;
    g.intro();
    g.update({ ...at(e), lon: e.lon - 0.0008, acc: 10, speed: 1.2 });
    const seq = [];
    for (c.t = 1000; c.t < 1500e3; c.t += 1000) { const v = g.tick(c.t); if (v) { const k = v.k + ':' + v.phase; if (seq[seq.length - 1] !== k) seq.push(k); } }
    t('위치 없이도 갈아타기·출구까지 이어 간다(예전에는 첫 열차의 내릴 역에서 멈춤)', () => assert.deepStrictEqual(seq, ['1:wait', '1:ride', '2:wait', '2:ride', '3:exit']));
    t('짐작한 말: 내릴 역·갈아타기·출구', () => { for (const x of ['곧 라온역에 닿을 시간입니다. 안내 방송을 듣고 내리세요. 5호선으로 갈아탑니다', '5호선 바다 방면 열차로 갈아타세요. 2개 역 가서 하늘역에서 내려 2번 출구로 나가 77번 버스로 갈아탑니다', '곧 하늘역에 닿을 시간입니다. 안내 방송을 듣고 내리세요. 2번 출구로 나가 77번 버스로 갈아탑니다']) assert(said.includes(x), x + ' :: ' + said.join(' | ')); });
    const b = A.legs[2].stops[1];
    let v = g.update({ ...at(b), acc: 40 });
    t('지하에서 잡힌 위치 하나로는 바꾸지 않고', () => assert.deepStrictEqual([v.k, v.phase, v.est], [3, 'exit', true]));
    c.t += 20e3; v = g.update({ ...at(b), acc: 40 });
    t('15초 넘게 떨어져 두 번 잡히면 짐작을 버리고 그 자리(바다역)로 되돌린다', () => assert.deepStrictEqual([v.k, v.phase, v.left, v.est], [2, 'ride', 1, false]));
  }
  {
    // 기다리는 중임을 확인한 뒤 위치가 끊기면 그때부터 센다
    const { c, g } = go(C);
    g.skip();
    for (c.t = 0; c.t <= 600e3; c.t += 10e3) g.update({ ...at(C.legs[1].from), acc: 20 });
    c.t = 630e3;
    const v = g.tick(c.t);
    t('늦게 온 열차: 10분째 승강장에서 잡히다가 끊기면 그 뒤에 탄 것으로(역을 앞서 세지 않음)', () => { assert.strictEqual(v.phase, 'ride'); assert(g.pc < 0.4, g.pc); });
  }
  {
    // 지하의 흐리거나 엉뚱한 위치
    const { c, g } = go(C);
    g.skip(); g.skip();
    c.t = 30e3; let v = g.update({ lat: 37.60, lon: 127.05, acc: 1500 });
    t('정확도 300m 넘는 위치는 없는 셈: 벗어남도 아니고 시간으로 짐작', () => assert.deepStrictEqual([v.k, v.phase, v.off, v.est], [1, 'ride', false, true]));
    for (let i = 0; i < 8; i++) { c.t += 15e3; v = g.update({ lat: 37.60, lon: 127.05, acc: 30 }); }
    t('열차 안 와이파이의 엉뚱한 위치(위성이 아닌 것)로는 벗어났다고 하지 않음', () => assert.strictEqual(v.off, false));
    for (let i = 0; i < 70; i++) { c.t += 1e3; v = g.update({ lat: 37.60, lon: 127.05, acc: 15, speed: 9 }); }
    t('위성 위치가 1분 넘게 멀면 벗어난 것으로', () => assert.strictEqual(v.off, true));
  }
  {
    // 탈 역(다온)보다 선로를 따라 앞쪽(라온 쪽)에서 걷기 시작: 선로 곁이고 600m 앞이지만 아직 걷는 중이다
    const { c, g } = go(C);
    let v = null;
    for (let i = 0; i < 10; i++) { c.t += 1000; v = g.update({ lat: 37.5662, lon: 126.98750 - i * 0.00001, acc: 8, speed: 1.2 }); }
    t('탈 역보다 660m 앞쪽에서 걷기 시작해도 ‘타고 가는 중’이 되지 않음', () => assert.deepStrictEqual([v.k, v.phase], [0, 'walk']));
    for (let i = 0; i < 12; i++) { c.t += 1000; v = g.update({ lat: 37.5660, lon: 126.98740 - i * 0.0001, acc: 8, speed: 9 }); }
    t('탈 역 쪽으로 빠르게 가는 중(택시 등)이어도 마찬가지', () => assert.deepStrictEqual([v.k, v.phase], [0, 'walk']));
  }
  {
    // ‘내리세요’는 역·정류장에 서기 전에 말한다. 그때 갈아탈 버스 길이 나란하면 벌써 그 버스를 탄 것으로 보지 않게
    const { c, g } = go(C), d2 = C.legs[1].to;
    g.skip(); g.skip();
    const seq = [];
    for (let i = 0; i <= 40; i++) { c.t += 1000; const v = g.update({ lat: d2.lat, lon: d2.lon - 0.0040 + i * 0.00013, acc: 8, speed: 11.5 }), k = v.k + ':' + v.phase; if (seq[seq.length - 1] !== k) seq.push(k); }
    t('열차가 서기 전 나란한 버스 길로 건너뛰지 않음(출구로 나가기 그대로)', () => assert.deepStrictEqual(seq, ['1:ride', '2:exit']));
  }
  {
    // 들어간 출구가 선로를 따라 앞쪽에 있어도 역에 닿자마자 ‘타고 가는 중’이 되지 않는다
    const it = X.cloneTransit(C), r = it.legs[1], w = it.legs[0];
    r.exitIn = { no: '9', lat: 37.5660, lon: 126.98290 }; w.to = { ...r.exitIn, name: '다온역 9번 출구' };      // 다온역에서 255m 앞
    const { c, g } = go(it);
    let v = null;
    for (let i = 0; i < 5; i++) { c.t += 1000; v = g.update({ ...at(r.exitIn), acc: 8, speed: 0.8 }); }
    t('입구가 255m 앞이어도 기다리는 중', () => assert.deepStrictEqual([v.k, v.phase], [1, 'wait']));
  }
  {
    // 길 건너편 정류장: 곧은 거리는 20m 지만 건널목으로 돌아 260m
    const it = X.cloneTransit(C), l = it.legs[2], b = l.to, a = { lat: b.lat - 0.00018, lon: b.lon };
    l.exit = { ...l.exit, ...a }; l.from = { ...l.from, ...a };
    const co = [[a.lon, a.lat], [a.lon + 0.0014, a.lat], [a.lon + 0.0014, b.lat], [b.lon, b.lat]], cum = J(Array.from(G2.cumDist(co)));
    X.setWay(it, l, { id: 'x', coords: co, cum, distance: cum[3], duration: cum[3] / 1.25, steps: [] });
    const { c, g } = go(it);
    g.skip(); g.skip(); g.skip(); g.skip();             // 다온역 → 탐 → 내림 → 나옴
    let v = null;
    for (let i = 0; i < 5; i++) { c.t += 1000; v = g.update({ ...a, acc: 6, speed: 0.4 }); }
    t('길 건너 20m 앞이어도 아직 도착이 아님(남은 길 260m)', () => { assert.deepStrictEqual([v.k, v.phase], [2, 'walk']); assert(v.dist > 200, v.dist); });
    v = g.update({ ...at(b), acc: 6, speed: 1 });
    t('건너와 정류장에 닿으면 버스 기다리기', () => assert.deepStrictEqual([v.k, v.phase], [3, 'wait']));
  }
}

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
  const Y = load(['00-util', '01-geo', '06-phrase', '05c-transit', '05j-quickexit', '07l-exitdoors'], { store: { settings: { odsayKey: 'TEST/key+=' } }, fetch, AbortController });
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
  t('시간: 걷기 + 1호선 2분 + KTX 60분 + 300번 12분 + 1호선 2.5분·300번 4.5분 기다리기. KTX 는 기다리는 시간을 넣지 않음', () => {
    const w = L[0].legs.filter(l => l.kind === 'walk').reduce((a, l) => a + l.time, 0);
    assert.strictEqual(Math.round(L[0].time), Math.round(w + (2 + 60 + 12 + 2.5 + 4.5) * 60));
    assert.strictEqual(Math.round(L[0].time), Math.round(L[0].legs.reduce((a, l) => a + l.time + (l.wait || 0), 0)));
    assert.strictEqual(L[0].legs.find(l => l.inter).wait, 0);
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
    t('내릴 역 8km 앞: ‘곧 나래남역입니다’', () => { assert.strictEqual(v2.phase, 'ride'); assert(said.includes('곧 나래남역입니다. 내릴 준비를 하세요. 300번 버스로 갈아탑니다'), said.join(' | ')); });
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
    t('KTX 기다리는 중 위치가 끊겨도 기다린 시간(5분) 안에는 그대로', () => assert.strictEqual(g.tick(clock).phase, 'wait'));
    clock = (300 + 1800) * 1000;
    const b = g.tick(clock);
    t('탄 뒤 걸린 시간으로 얼마나 왔는지(짐작)', () => { assert.deepStrictEqual([b.phase, b.est], ['ride', true]); assert(b.legRem > 1500 && b.legRem < 2100, b.legRem); });
    t('아직 ‘곧’ 아님', () => assert(!said.some(x => x.startsWith('곧 '))));
    clock = 3400 * 1000;
    g.tick(clock);
    t('내리기 10분 전쯤 ‘곧 나래남역입니다’', () => assert(said.includes('곧 나래남역입니다. 내릴 준비를 하세요. 300번 버스로 갈아탑니다')));
  }
  {
    const it = L[1], said = [];
    const g = new Y.TransitGuide(it, { speak: s => said.push(s), now: () => 0 });
    g.intro();
    t('‘이동’으로 시작하는 길: 걸어가라고 하지 않음', () => assert(said.includes('가온고속버스터미널까지 2.5킬로미터 떨어져 있습니다. 지하철·버스나 택시로 가세요. 고속버스를 탑니다'), said.join(' | ')));
  }

  // ── 빠른 하차(v7.5): 나갈 출구에 가까운 문 ──
  {
    console.log('빠른 하차(v7.5)');
    const Z = load(['00-util', '01-geo', '06-phrase', '05c-transit', '05j-quickexit', '07g-subwaydata', '07h-subway', '07l-exitdoors'], { store });
    // 지어낸 역: 마루(동서로 놓인 10칸 승강장, 계단 넷), 하늘(북동쪽, 에스컬레이터 자리만), 바다(한쪽 끝 계단만), 구름(4칸)
    Z.EXIT_DOORS['2호선'] += ' 마루:90:hozG/hozG 바다:90:a/ 구름*4:90:b/o';
    Z.EXIT_DOORS['5호선'] += ' ~하늘:45:kv/kv';
    const M = 1 / 88300, N = 1 / 111195;      // 1m 에 해당하는 경도·위도(북위 37.5도)
    const at = (x, y = 0, name = '') => ({ name, lon: 127 + x * M, lat: 37.5 + y * N });
    const leg = (name, from = -900, line = '수도권 2호선', o = {}) => ({ kind: 'subway', lines: [{ name: line }], n: 1, to: at(0, 0, name), from: at(from), stops: [at(from), at(0, 0, name)], ...o });
    const door = (...a) => { const q = Z.quickExit(...a); return q && q.door; };
    // 10칸 승강장(200m): 2-4 는 가운데에서 앞으로 62m, 4-3 은 27m, 7-2 는 뒤로 28m, 9-1 은 뒤로 63m
    t('동쪽으로 가는 열차: 동쪽 출구는 앞 칸, 서쪽 출구는 뒤 칸, 가운데는 가까운 계단', () =>
      assert.deepStrictEqual([60, 30, -20, -50].map(x => door(leg('마루'), at(x, 15))), ['2-4', '4-3', '7-2', '9-1']));
    t('서쪽으로 가는 열차(반대 방향)는 앞뒤가 바뀐다', () => assert.deepStrictEqual([60, 30, -20, -50].map(x => door(leg('마루', 900), at(x, 15))), ['9-1', '7-2', '4-3', '2-4']));
    t('승강장 끝보다 먼 출구도 끝 쪽 계단으로', () => assert.deepStrictEqual([door(leg('마루'), at(330, 40)), door(leg('마루'), at(-280, -30))], ['2-4', '9-1']));
    t('이름: 괄호·역이 붙어도 같은 역', () => assert.deepStrictEqual(['마루역', '마루(가온대입구)', '마 루'].map(n => door(leg(n), at(60))), ['2-4', '2-4', '2-4']));
    t('칸 수가 다른 지선 역(4칸 80m)', () => assert.deepStrictEqual([Z.doorRow('2호선', '구름').cars, door(leg('구름'), at(30)), door(leg('구름', 900), at(30))], [4, '1-2', '4-3']));
    t('그쪽 계단이 자료에 없으면(가장 가까운 것이 60m 넘게) 알려 주지 않는다', () => assert.deepStrictEqual([door(leg('바다'), at(50)), door(leg('바다'), at(10)), door(leg('바다', 900), at(50))], ['1-1', null, null]));
    t('모르는 역·다른 도시의 노선·출구가 터무니없이 먼 때·중간 역을 모를 때는 알려 주지 않는다', () => assert.deepStrictEqual(
      [door(leg('없는역'), at(50)), door(leg('마루', -900, '부산 2호선'), at(50)), door(leg('마루', -900, '수도권 9호선'), at(50)), door(leg('마루'), at(800)), door(leg('마루', -900, '수도권 2호선', { n: 5 }), at(50)), door(leg('마루'), null)], Array(6).fill(null)));
    t('급행이 따로 적힌 노선 이름도 같은 노선', () => assert.strictEqual(door(leg('마루', -900, '수도권 2호선(급행)'), at(60)), '2-4'));

    // 지어낸 길에서: 2호선 다온 → 마루(6번 출구는 서쪽으로 230m), 5호선 라온 → 하늘(2번 출구)
    const O2 = { lat: F.P.A[1], lon: F.P.A[0], name: '현재 위치' }, XD2 = { lat: F.EXD.lat, lon: F.EXD.lon, name: F.EXD.name };
    const L = Z.parseTransit(F.odsayExitPaths(), O2, XD2), A = L[0], C = L[1];
    t('길 읽기: 나갈 출구가 있는 지하철 구간에만, 빠른 환승은 그대로', () => assert.deepStrictEqual(
      [J(C.legs[1].quick), C.legs[1].door, A.legs[1].door, A.legs[1].quick, J(A.legs[2].quick)], [{ door: '9-1', esc: false }, undefined, '3-2', undefined, { door: '3-3', esc: true }]));
    t('글: 빠른 하차·에스컬레이터 앞·빠른 환승, 없으면 빈 글', () => assert.deepStrictEqual([C.legs[1], A.legs[2], A.legs[1], { lines: [] }].map(l => sp(Z.doorText(l))), ['빠른 하차 9-1', '에스컬레이터 앞 3-3', '빠른 환승 3-2', '']));
    t('가는 방법: 지하철 줄의 끝에', () => assert.strictEqual(sp(Z.transitSteps(C)[1].sub), '라온 방면 · 2개 역 6분 · 배차 약 6분 · 빠른 하차 9-1'));
    t('말: 탈 때 어느 문에서 타면 몇 번 출구가 가까운지(‘9-1’은 ‘9 다시 1’)', () => assert.strictEqual(Z.boardSay(C.legs[1], C.legs[2]),
      '다온역에서 2호선 라온 방면 열차를 타세요. 2개 역 가서 마루역에서 내려 6번 출구로 나가 146번이나 8146번 버스로 갈아탑니다. 9 다시 1 문에서 타면 6번 출구가 가깝습니다'));
    t('말: 갈아탈 때 빠른 환승, 에스컬레이터 자리만 아는 역', () => {
      assert(/5호선으로 갈아탑니다\. 3 다시 2 문에서 타면 갈아타는 곳이 가깝습니다$/.test(Z.boardSay(A.legs[1], A.legs[2])), Z.boardSay(A.legs[1], A.legs[2]));
      assert(/버스로 갈아탑니다\. 3 다시 3 문에서 타면 내려서 에스컬레이터가 바로 앞입니다$/.test(Z.boardSay(A.legs[2], A.legs[3])), Z.boardSay(A.legs[2], A.legs[3]));
    });
    t('출구 번호만 있고 자리가 없으면 알려 주지 않는다', () => {
      const j = F.odsayExitPaths(); delete j.result.path[1].subPath[1].endExitX; delete j.result.path[1].subPath[1].endExitY;
      const l = Z.parseTransit(j, O2, XD2)[1].legs[1];
      assert.deepStrictEqual([l.exitOut.no, l.quick, Z.doorText(l)], ['6', undefined, '']);
    });
    t('버스·도시간 구간에는 없다', () => assert(!C.legs.concat(A.legs).some(l => l.kind !== 'subway' && Z.doorText(l))));

    // 앱에 든 자료
    const Y = load(['00-util', '01-geo', '05c-transit', '05j-quickexit', '07g-subwaydata', '07h-subway', '07l-exitdoors'], { store }), E = J(Y.EXIT_DOORS), SD = Y.SUBWAY_DATA;
    const all = Object.keys(E).filter(k => k !== 'date' && k !== 'cars').flatMap(line => E[line].split(' ').map(w => ({ line, w, name: w.replace(/^~/, '').replace(/[*:].*/, '') })));
    const RX = /^~?[^:*~]+(\*\d)?:\d{1,3}:[a-zA-N]*\/[a-zA-N]*$/;
    t('자료: 모두 읽히고(260곳 넘게) 문 번호가 칸 수 안, 겹치는 역 없음', () => {
      assert(all.length >= 260, all.length); assert(/^\d{4}-\d\d-\d\d$/.test(E.date));
      for (const x of all) { assert(RX.test(x.w), x.w); const r = Y.doorRow(x.line, x.name); assert(r && r.h < 360 && r.d[0].length + r.d[1].length > 0 && r.d.flat().every(v => v >= 0 && v < r.cars * 4), x.w); }
      assert.strictEqual(new Set(all.map(x => x.line + x.name)).size, all.length);
    });
    t('자료: 공식 자료와 같은 문(을지로입구 상·하행, 종각, 명동)', () => {
      const d = (line, n) => J(Y.doorRow(line, n).d.map(v => v.map(i => `${(i >> 2) + 1}-${(i & 3) + 1}`).join(' ')));
      assert.deepStrictEqual([d('2호선', '을지로입구'), d('1호선', '종각'), d('4호선', '명동')], [['1-3 5-2 7-2 10-2', '1-3 4-3 6-3 10-2'], ['1-4 6-1 7-4 10-1', '1-4 4-1 5-4 10-1'], ['1-1 10-4', '1-1 10-4']]);
    });
    // 어느 방향 열차인지 앞 역에서 온 쪽으로 가린다 → 모든 역에서 앞뒤 역이 승강장 방향의 양쪽에 또렷하게(60m 넘게) 갈려 있어야
    t('자료: 모든 역에서 앞 역만 보고 방향을 가릴 수 있다', () => {
      const bad = [], K = Math.PI / 180;
      for (const x of all) {
        const li = SD.lines.findIndex(l => l[0] === x.line), i = SD.st.findIndex(s => s[3].includes(li) && Y.xferKey(s[0]) === Y.xferKey(x.name));
        if (i < 0) { bad.push('노선도에 없음 ' + x.line + x.name); continue; }
        const r = Y.doorRow(x.line, x.name), p = SD.st[i], c = SD.lines[li][4].filter(e => e.includes(i)).map(e => SD.st[e[0] === i ? e[1] : e[0]]).map(q => (p[1] - q[1]) * 88300 * Math.sin(r.h * K) + (p[2] - q[2]) * 111195 * Math.cos(r.h * K));
        if (c.some(v => Math.abs(v) < 60) || (c.length === 2 && Math.sign(c[0]) === Math.sign(c[1]))) bad.push(x.line + x.name + ' ' + c.map(Math.round));
      }
      assert.deepStrictEqual(bad, []);
    });
  }

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
