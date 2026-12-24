// 단속 카메라 고르기·알리기 시험(v7.0): node test/unit-cams.js
//  · 고속도로 곁 일반도로의 카메라(신호·어린이 보호구역·낮은 제한속도) 빼기
//  · 구간단속: 길이를 모르는 시작점, 다른 구간의 끝, 반대 방향 자료로 짝짓기, 미터로 적힌 길이, 중간에 나갈 때
//  · 구간 평균 속도(제한속도 안으로 달리면 경고 없음), 다시 알리기
//  · 말하는 차례: 카메라 먼저, 이미 빠르면 말끝에, 뒤에 빨라지면 따로 한 번 — 하던 말을 끊지 않는다
//  · 바로 붙어 있는 카메라 둘
const assert = require('assert');
const load = require('./load');
const X = load(['00-util', '01-geo', '02-store', '05-route', '06-phrase', '07b-cams']);
let fails = 0, n = 0;
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };
const J = x => JSON.stringify(x);
const same = (a, b, msg = '') => assert(J(a) === J(b), `${msg} ${J(a)} ≠ ${J(b)}`);      // 다른 실행 공간의 배열이라 글자로 견준다

// 동쪽으로 곧은 길(지어낸 자리). at(d, off) = 길 위 d m 에서 오른쪽(남쪽) off m
const LAT = 36.5, LON = 127.5, MX = 111320 * Math.cos(LAT * Math.PI / 180), MY = 110574;
const at = (d, off = 0) => [LAT - off / MY, LON + d / MX];
// cams: [거리, 오른쪽 m, 종류, 제한속도, 보호구역, 구간 길이]
function decode(cams) {
  const raw = cams.map(([d, off, ty, lim = 0, z = 0, sl = 0]) => [...at(d, off), ty, lim, z, sl]).sort((a, b) => a[0] - b[0]);
  const flat = []; let pl = 0, po = 0;
  for (const [la, lo, ty, lim, z, sl] of raw) { const a = Math.round(la * 1e5), b = Math.round(lo * 1e5); flat.push(a - pl, b - po, ty, lim, z, sl); pl = a; po = b; }
  X.CamDB.decode({ date: '시험', d: flat });
}
function road(len, steps) {
  const coords = [];
  for (let d = 0; d <= len; d += 250) { const p = at(Math.min(d, len)); coords.push([p[1], p[0]]); }
  return { coords, cum: X.cumDist(coords), steps };
}
const on = (cams, steps, len = 3000) => { decode(cams); return X.camsForRoute(road(len, steps)); };
const HW = [{ at: 0, kind: 'depart', name: '가온고속도로', hw: true }], CITY = [{ at: 0, kind: 'depart', name: '동부대로', hw: true }], ST = [{ at: 0, kind: 'depart', name: '다온로', hw: false }];

console.log('고속도로 곁길의 카메라');
t('고속도로에서는 신호 카메라·어린이 보호구역 30·제한속도 60 이하를 뺀다', () => {
  const set = [[500, 12, 1, 0], [1000, 15, 3, 60], [1500, 14, 2, 30, 2], [2000, 10, 2, 60], [2500, 6, 2, 100]];
  same(on(set, HW).map(c => c.lim), [100]);
  same(on(set, ST).map(c => c.lim), [0, 60, 30, 60, 100], '일반도로에서는 그대로');
});
t('차로 밖(오른쪽 18 m 너머)의 것은 고속도로에만 있는 제한속도(100 이상)일 때만', () => {
  same(on([[500, 25, 2, 80], [1000, 25, 2, 100], [1500, 10, 2, 80]], HW).map(c => [Math.round(c.d / 500), c.lim]), [[2, 100], [3, 80]]);
});
t('도시고속도로(이름에 고속도로가 없는 자동차전용도로)의 60 은 남기고 신호 카메라만 뺀다', () => {
  same(on([[500, 5, 2, 60], [1000, 12, 1, 0]], CITY).map(c => c.lim), [60]);
});
t('단계마다 따로 본다: 고속도로에서 내려온 뒤에는 신호 카메라도 알린다', () => {
  const steps = [...HW, { at: 1200, kind: 'exit', name: '', hw: false }, { at: 1500, kind: 'turn', name: '다온로', hw: false }];
  same(on([[800, 12, 1, 0], [2000, 8, 1, 50]], steps).map(c => Math.round(c.d / 100)), [20]);
});

console.log('구간단속 짝짓기');
const secs = l => l.filter(c => c.t === 5).map(c => [Math.round(c.d / 1000), c.endD ? Math.round((c.endD - c.d) / 1000) : 0]);
t('길이를 모르는 시작점은 다른 시작점 너머나 25 km 밖의 끝과 짝짓지 않는다(시작만 알림)', () => {
  const l = on([[4000, 6, 5, 100], [15000, 6, 5, 100], [53000, 6, 5, 100, 0, 11500], [65000, 6, 6, 100, 0, 11500]], HW, 70000);
  same(secs(l), [[4, 0], [15, 0], [53, 12]]);
  assert.strictEqual(X.camPhrase(l[0], 600), '600미터 앞 구간단속 시작입니다. 제한속도 100킬로미터입니다');
});
t('길이를 몰라도 가까이에 끝이 있으면 짝짓고, 길이가 맞지 않는 끝(다른 구간의 것)은 건너뛴다', () => {
  same(secs(on([[1000, 6, 5, 100], [9000, 6, 6, 100]], HW, 12000)), [[1, 8]]);
  same(secs(on([[1000, 6, 5, 100], [3000, 6, 6, 100, 0, 9000]], HW, 12000)), [[1, 0]]);
});
t('시작과 끝이 둘 다 ‘시작’으로 적힌 곳은 반대 방향 자료를 보고 짝짓는다', () => {
  const l = on([[4000, 6, 5, 100], [15000, 6, 5, 100], [4050, -25, 6, 100, 0, 10900], [15050, -25, 5, 100, 0, 10900]], HW, 20000);
  same(l.map(c => c.t), [5, 6]);
  same(secs(l), [[4, 11]]);
});
t('구간 길이가 킬로미터가 아니라 미터로 적힌 줄(천 배)을 바로 읽는다', () => {
  const l = on([[1000, 6, 5, 100, 0, 9200000]], HW, 12000);
  assert.strictEqual(l[0].slen, 9200); same(secs(l), [[1, 9]]);
});
const drive = (cams, vAt, { set = {}, from = 0, to = 9000, est = () => false } = {}) => {
  const said = [], secs = [], g = new X.CamGuide(cams, { speak: (x, o) => said.push({ d: 0, x, urgent: !!(o && o.urgent) }), settings: () => ({ camVoice: true, overWarn: true, ...set }) });
  let k = 0, last;
  for (let d = from, now = 1e12; d <= to; now += 1000) { const v = vAt(d) / 3.6; last = g.update(d, v, now, est(d)); for (; k < said.length; k++) said[k].d = Math.round(d); if (last.sec) secs.push({ d, ...last.sec }); d += v; }
  return { said, secs, txt: said.map(s => s.x), last };
};
t('구간 끝까지 가지 않고 출구로 나가면 거기서 구간 표시를 그친다', () => {
  const steps = [...HW, { at: 5000, kind: 'exit', name: '', hw: false }, { at: 5400, kind: 'turn', name: '다온로', hw: false }];
  const l = on([[1000, 6, 5, 100, 0, 8000]], steps, 7000);
  assert.strictEqual(l[0].leave, 5000);
  const r = drive(l, () => 80, { to: 6500 });
  assert(r.secs.length && Math.max(...r.secs.map(s => s.d)) < 5000 && !r.txt.some(x => /끝났습니다/.test(x)), J(r.txt));
});

console.log('구간 평균 속도');
const SEC = [{ i: 1, d: 2000, t: 5, lim: 100, zone: 0, slen: 5000, endD: 7000 }, { i: 2, d: 7000, t: 6, lim: 100, zone: 0, paired: true }];
t('제한속도 안으로 달리면 ‘넘었습니다’가 없고, 화면의 평균도 실제와 같다(92~100km/h)', () => {
  for (const v of [92, 95, 98, 100]) for (let from = 0; from < 27; from += 3) {
    const r = drive(SEC, () => v, { from });
    assert(!r.txt.some(x => /넘었|높습/.test(x)), v + ' ' + J(r.txt));
    for (const s of r.secs) if (s.avg) assert(Math.abs(s.avg - v) < 0.5, `${v}km/h 인데 ${s.avg}`);
  }
});
t('평균이 넘으면 한 번, 계속 넘으면 3 km 뒤 다시, 내려왔다 넘으면 다시', () => {
  const over = r => r.said.filter(s => /구간 평균/.test(s.x)).map(s => s.d);
  let o = over(drive(SEC, () => 108));
  assert(o.length === 2 && o[0] >= 3000 && o[0] < 3100 && o[1] - o[0] >= 3000 && o[1] - o[0] < 3100, J(o));
  o = over(drive(SEC, d => (d < 3200 ? 115 : d < 4600 ? 70 : 170)));
  assert(o.length === 2 && o[0] < 3100 && o[1] > 5000 && o[1] < 6000, J(o));
});
t('구간에 들어설 때 추정 위치였거나 위치가 끊겼다가 한참 지나 잡혔으면 평균을 내지 않는다', () => {
  let r = drive(SEC, () => 90, { est: d => d > 1900 && d < 2300 });
  assert(r.secs.every(s => s.avg == null) && r.txt.includes('구간단속이 끝났습니다'), J(r.txt));
  r = drive(SEC, () => 90, { from: 2600 });
  assert(r.secs.length && r.secs.every(s => s.avg == null), J(r.secs[5]));
});

console.log('말하는 차례');
const ONE = [{ i: 1, d: 2000, t: 2, lim: 80, zone: 0 }];
t('이미 빠르면 카메라를 알리는 말끝에 ‘속도를 줄이세요’, 따로 되풀이하지 않는다', () => {
  same(drive(ONE, () => 100).txt, ['600미터 앞 과속 단속 카메라입니다. 제한속도 80킬로미터입니다. 속도를 줄이세요']);
});
t('제한속도 안이면 카메라만', () => same(drive(ONE, () => 80).txt, ['600미터 앞 과속 단속 카메라입니다. 제한속도 80킬로미터입니다']));
t('알린 뒤에 빨라지면 따로 한 번', () => {
  same(drive(ONE, d => (d < 1600 ? 80 : 95)).txt, ['600미터 앞 과속 단속 카메라입니다. 제한속도 80킬로미터입니다', '제한속도를 넘었습니다. 속도를 줄이세요']);
});
t('카메라를 알리기 전에는 속도 경고를 하지 않는다(v6.9: 600 m 앞에서 경고부터)', () => {
  const r = drive([{ i: 1, d: 2000, t: 2, lim: 50, zone: 0 }], () => 60);
  assert(r.said.length === 1 && r.said[0].d > 1600, J(r.said));
});
t('카메라 음성을 끄면 알릴 거리에 들어선 뒤 속도 경고만, 속도 경고를 끄면 카메라만', () => {
  let r = drive(ONE, () => 100, { set: { camVoice: false } });
  same(r.txt, ['제한속도를 넘었습니다. 속도를 줄이세요']); assert(r.said[0].d > 1300, J(r.said));
  r = drive(ONE, () => 100, { set: { overWarn: false } });
  same(r.txt, ['600미터 앞 과속 단속 카메라입니다. 제한속도 80킬로미터입니다']);
});
t('어느 말도 하던 말(회전 안내)을 끊지 않는다', () => {
  for (const v of [90, 108, 130]) assert(drive([...SEC, { i: 3, d: 8000, t: 2, lim: 80, zone: 0 }], () => v).said.every(s => !s.urgent));
});

console.log('붙어 있는 카메라 둘');
t('80 m 안에 붙은 구간단속 시작·다른 제한속도는 한 번에 말한다', () => {
  let r = drive([{ i: 1, d: 1000, t: 2, lim: 60, zone: 0 }, { i: 2, d: 1030, t: 5, lim: 60, zone: 0, slen: 3000, endD: 4030 }, { i: 3, d: 4030, t: 6, lim: 60, zone: 0, paired: true }], () => 58, { to: 2000 });
  same(r.txt, ['300미터 앞 과속 단속 카메라입니다. 제한속도 60킬로미터입니다. 이어서 구간단속 시작입니다. 제한속도 60킬로미터, 구간 길이 3킬로미터입니다']);
  r = drive([{ i: 1, d: 1000, t: 2, lim: 80, zone: 0 }, { i: 2, d: 1050, t: 3, lim: 50, zone: 0 }], () => 70, { to: 1500 });
  same(r.txt, ['600미터 앞 과속 단속 카메라입니다. 제한속도 80킬로미터입니다. 이어서 신호·과속 단속 카메라입니다. 제한속도 50킬로미터입니다. 속도를 줄이세요']);
});
t('제한속도가 같은 보통 단속 둘은 하나로, 80 m 넘게 떨어진 것은 지나고 나서', () => {
  assert.strictEqual(drive([{ i: 1, d: 1000, t: 2, lim: 60, zone: 0 }, { i: 2, d: 1050, t: 1, lim: 60, zone: 0 }], () => 55, { to: 1500 }).txt.length, 1);
  assert.strictEqual(drive([{ i: 1, d: 1000, t: 2, lim: 60, zone: 0 }, { i: 2, d: 1150, t: 2, lim: 60, zone: 0 }], () => 55, { to: 1500 }).txt.length, 2);
});

console.log(fails ? `\n${fails}개 실패` : `\nunit-cams: ${n}개 통과`);
process.exitCode = fails ? 1 : 0;
