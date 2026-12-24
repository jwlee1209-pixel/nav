// 휴게소·졸음쉼터·요금소(v3.4) 시험: node test/unit-fac.js
//  · 자료(한국도로공사): 휴게소·졸음쉼터·나들목 위치, 요금소 차로 유도선
//  · 경로 위 시설 고르기: 같은 노선의 고속도로 구간, 달리는 방향의 것만(v7.2, 자료의 방향 이름으로). 방향을 모르면 양쪽 방향
//    쌍은 오른쪽 것, 한쪽에만 있는 것은 오른쪽에 있을 때만
//  · 요금소: 나들목으로 나가거나 들어갈 때 그 나들목 자리를 지나면, 청색(하이패스) 유도선이 있으면
//  · 안내 문구·때(휴게소 2 km·졸음쉼터 1 km·요금소는 출구를 지난 뒤 ‘잠시 후’), 설정(끄기·일반 차로)
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const X = load(['00-util', '01-geo', '02-store', '05-route', '06-phrase', '07c-gldata', '07d-guidelines', '07e-facdata', '07f-facilities']);
let fails = 0, n = 0;
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };

const KO = name => (/고속도로/.test(name) ? ['1', name] : [name]);
const route = (segs, at) => X.normValhalla(F.xtrip(segs, at), 0);
const xw = (name, m, brg, type = 8) => ({ m, type, names: KO(name), hw: true, brg });
const facs = r => X.facsForRoute(r);
const brief = list => list.map(f => `${f.k}:${f.name}${f.toward ? '(' + f.toward + ')' : ''}${f.io ? '/' + f.io : ''}`).join(' ');

// 광주대구고속도로 지리산휴게소: 광주 방향(북쪽) 127.567106,35.483942 · 대구 방향(남쪽) 127.566804,35.481353 — 그 사이가 길
const JIRI_N = [127.567106, 35.483942], JIRI_S = [127.566804, 35.481353];
const JIRI = [(JIRI_N[0] + JIRI_S[0]) / 2, (JIRI_N[1] + JIRI_S[1]) / 2];
// 대강 졸음쉼터: 광주 방향에만 있다 127.234343,35.385273
const DAEGANG = [127.234343, 35.385273];
// 남원 나들목(요금소 차로 유도선 자료: 나갈 때 청색, 들어갈 때 청색·주황)
const NAMWON = [127.398382, 35.429944];

console.log('자료');
t('휴게소 200곳 넘게·졸음쉼터 250곳 넘게·나들목 400곳 넘게, 기준일', () => {
  assert(X.facInit());
  const d = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'js', '07e-facdata.js'), 'utf8');
  const FD = JSON.parse(d.slice(d.indexOf('{'), d.lastIndexOf('}') + 1));
  assert(FD.rest.length > 200 && FD.sleep.length > 250 && FD.ic.length > 400, `${FD.rest.length} ${FD.sleep.length} ${FD.ic.length}`);
  assert(/^20\d\d-\d\d-\d\d$/.test(FD.date.rest) && /^20\d\d-\d\d-\d\d$/.test(FD.date.sleep));
  assert(FD.rest.every(x => x[3] > 124 && x[3] < 132 && x[4] > 33 && x[4] < 39));
  // 예전·구간 노선명은 지도 이름으로: 88올림픽선 → 광주대구, 중부선(대전통영) → 통영대전
  assert(FD.ic.some(x => x[0] === '남원IC' && x[2] === '광주대구'));
  assert(FD.ic.some(x => x[2] === '통영대전') && !FD.ic.some(x => x[2] === '중부(대전통영)' || x[2] === '88올림픽'));
});
t('요금소 차로 유도선: 170곳, 나갈 때·들어갈 때, 하이패스 청색', () => {
  const T = X.GL_DATA.toll;
  assert(new Set(T.map(x => x[0] + x[1])).size >= 150, T.length);
  assert(T.some(x => x[0] === '광주대구' && x[1] === '남원' && x[2] === 'out' && /파랑/.test(x[3])));
  assert(T.some(x => x[0] === '광주대구' && x[1] === '남원' && x[2] === 'in' && /주황/.test(x[4])));
});

console.log('경로 위 휴게소·졸음쉼터');
const west = (name = '광주대구고속도로', at = JIRI, extra = {}) => route([{ ...xw(name, 6000, 270, 1), ...extra }], X.offsetPt(at, 90, 3000));
const east = (name = '광주대구고속도로', at = JIRI) => route([xw(name, 6000, 90, 1)], X.offsetPt(at, 270, 3000));
t('양쪽 방향 휴게소(쌍): 서쪽(광주)으로 가면 광주 방향, 동쪽(대구)으로 가면 대구 방향 — 오른쪽 것', () => {
  const w = facs(west()), e = facs(east());
  assert.strictEqual(brief(w), 'rest:지리산(광주)');
  assert.strictEqual(brief(e), 'rest:지리산(대구)');
  assert(Math.abs(w[0].at - 3000) < 30, w[0].at);
  assert.strictEqual(w[0].label, '지리산휴게소');
  assert.strictEqual(X.facFlags(w[0]).join(), '주유,LPG,전기차 충전,수유실');
});
t('한쪽 방향에만 있는 졸음쉼터: 경로 오른쪽이면 넣고 왼쪽이면 뺀다', () => {
  const q = X.offsetPt(DAEGANG, 180, 40);                     // 졸음쉼터 40 m 남쪽을 지나는 길
  const w = facs(route([xw('광주대구고속도로', 5000, 270, 1)], X.offsetPt(q, 90, 2500)));   // 서쪽으로: 북쪽 = 오른쪽
  const e = facs(route([xw('광주대구고속도로', 5000, 90, 1)], X.offsetPt(q, 270, 2500)));   // 동쪽으로: 북쪽 = 왼쪽
  assert.strictEqual(brief(w), 'sleep:대강(광주광역시)');
  assert.strictEqual(w[0].label, '대강졸음쉼터');
  assert.strictEqual(brief(e), '');
});
// v7.2: 졸음쉼터 자료의 좌표는 길 한가운데나 반대쪽에 찍힌 것이 많아, 자료의 방향 이름(‘부산’)으로 가린다
const spot = (k, name, toward) => X.FAC_DATA[k].find(x => x[0] === name && x[1] === toward);
// 시설 자리를 옆(side m, 오른쪽이 +)에 두고 그 방향의 도시 쪽(back 이면 반대쪽)으로 달리는 12 km
const pass = (x, side, back = false) => {
  const p = [x[3], x[4]], b = X.brg(p, X.GL_AT[x[1]]) + (back ? 180 : 0);
  return facs(route([xw(x[2] + '고속도로', 12000, b % 360, 1)], X.offsetPt(X.offsetPt(p, (b + 270) % 360, side), (b + 180) % 360, 6000)));
};
const named = (list, n) => brief(list.filter(f => f.name === n));
t('한쪽에만 있는 졸음쉼터(경부 연곡, 부산 방향): 좌표가 어느 쪽에 찍혀 있든 부산으로 갈 때만', () => {
  const x = spot('sleep', '연곡', '부산');
  for (const side of [40, 0, -40]) {
    assert.strictEqual(named(pass(x, side), '연곡'), 'sleep:연곡(부산)', '부산으로 ' + side);
    assert.strictEqual(named(pass(x, side, true), '연곡'), '', '서울로 ' + side);
  }
});
t('자료의 방향 이름이 틀린 네 곳은 바로잡음(지천은 서울 방향, 몽탄은 두 방향이 서로 바뀜)', () => {
  const x = spot('sleep', '지천', '부산');
  assert.strictEqual(named(pass(x, 0), '지천'), ''); assert.strictEqual(named(pass(x, 0, true), '지천'), 'sleep:지천(서울)');
  const m = spot('sleep', '몽탄', '서울'), r = pass(m, 0, true).find(f => f.name === '몽탄');        // 목포로
  assert(r.toward === '목포' && r.lat === m[4], JSON.stringify(r));
  X.facInit();
  const fixed = X.FAC.all.filter((f, k) => f.k === 'sleep' && f.toward !== X.FAC_DATA.sleep[k - X.FAC_DATA.rest.length][1]);
  assert.deepStrictEqual([...fixed.map(f => f.name)].sort().join(), '구리남양주,몽탄,몽탄,지천');
});
t('두 방향의 좌표가 같은 졸음쉼터(남해 김해)도 달리는 방향의 것', () => {
  assert.strictEqual(brief(pass(spot('sleep', '김해', '부산'), -9)), 'sleep:김해(부산)');
  assert.strictEqual(brief(pass(spot('sleep', '김해', '순천'), -9)), 'sleep:김해(순천)');
});
t('같은 이름이 두 방향에 3.6 km 떨어져 있으면(통영대전 금산) 달리는 방향의 자리에서 알린다', () => {
  const N = spot('sleep', '금산', '하남'), S = spot('sleep', '금산', '통영'), a = [N[3], N[4]], b = [S[3], S[4]];
  const up = N[4] > S[4], hi = up ? a : b, lo = up ? b : a, brg = X.brg(hi, lo), L = X.hav(hi, lo);      // 두 자리를 잇는 길로 남쪽·북쪽
  const go = (from, dir) => facs(route([xw('통영대전고속도로', L + 10000, dir, 1)], X.offsetPt(from, (dir + 180) % 360, 5000)));
  const s = go(hi, brg), n = go(lo, (brg + 180) % 360);
  assert.strictEqual(brief(s), 'sleep:금산(통영)'); assert.strictEqual(brief(n), 'sleep:금산(하남)');
  assert(Math.abs(s[0].at - (up ? 5000 + L : 5000)) < 60 && Math.abs(n[0].at - (up ? 5000 + L : 5000)) < 60, `${s[0].at} ${n[0].at} ${L}`);
});
t('방향을 모를 만큼 짧게(1 km 안) 달리면 예전처럼 오른쪽에 있을 때만', () => {
  const x = spot('sleep', '하빈', '부산'), p = [x[3], x[4]], b = X.brg(p, X.GL_AT.부산);
  const go = side => brief(facs(route([xw('경부고속도로', 800, b, 1)], X.offsetPt(X.offsetPt(p, (b + 270) % 360, side), (b + 180) % 360, 400))));
  assert.deepStrictEqual([go(40), go(-40)], ['sleep:하빈(부산)', '']);
});
// 호남고속도로는 곡성부터 광주까지 남서쪽으로 달린다: 천안으로 가는 길인데 천안에서는 멀어진다
t('크게 굽은 구간(호남 동광주·대덕): 천안 방향 쉼터는 남서쪽으로 갈 때만', () => {
  for (const [n, dir] of [['동광주', 242], ['대덕', 250]]) {
    const x = spot('sleep', n, '천안'), p = [x[3], x[4]], go = b => named(facs(route([xw('호남고속도로', 10000, b, 1)], X.offsetPt(p, (b + 180) % 360, 5000))), n);
    assert.strictEqual(go(dir), `sleep:${n}(천안)`); assert.strictEqual(go(dir - 180), '');
  }
});
t('제 방향의 도시가 바로 곁이라 모르면 다른 쪽 도시에서 멀어지는지로(평택제천 송탄, 평택으로)', () => {
  const a = spot('sleep', '송탄', '평택'), p = [a[3], a[4]], b = 250;       // 평택 북쪽을 스쳐 서쪽으로
  const r = route([xw('평택제천고속도로', 16000, b, 1)], X.offsetPt(X.offsetPt(p, (b + 90) % 360, 30), (b + 180) % 360, 8000));
  assert.strictEqual(X.facWay(r, { toward: '평택', route: '평택제천', lon: a[3], lat: a[4] }, 8000), 1);
  assert.strictEqual(named(facs(r), '송탄'), 'sleep:송탄(평택)');
});
t('자료의 방향 이름이 모두 자리 표에 있음(양방향 빼고)', () => {
  for (const x of [...X.FAC_DATA.rest, ...X.FAC_DATA.sleep]) assert(x[1] === '양방향' || X.GL_AT[x[1]], x[0] + ' ' + x[1]);
});
t('노선 이름이 다르면 120 m 넘게 떨어진 것은 빼고, 일반 도로에서는 넣지 않음', () => {
  assert.strictEqual(brief(facs(west('가상고속도로'))), '');
  assert.strictEqual(brief(facs(west('지리산로'))), '');
  const near = route([xw('가상고속도로', 6000, 270, 1)], X.offsetPt(X.offsetPt(JIRI_N, 180, 60), 90, 3000));   // 북쪽 휴게소 60 m 곁
  assert.strictEqual(brief(facs(near)), 'rest:지리산(광주)');
});
// v7.0: 이름이 없던(번호만 온) 고속도로에서도 — v6.9 까지는 ‘12’라는 길로 보아 휴게소·요금소·유도선을 안내하지 못했다
t('번호만 온 고속도로(12)는 이름을 찾아 휴게소를 안내하고, 같은 번호의 일반도로에서는 안내하지 않음', () => {
  const no = (hw, at = JIRI) => route([{ m: 6000, type: 1, names: ['12'], hw, brg: 270 }], X.offsetPt(at, 90, 3000));
  const r = no(true);
  assert.strictEqual(r.steps[0].name, '광주대구고속도로');
  assert.strictEqual(brief(facs(r)), 'rest:지리산(광주)');
  assert.strictEqual(brief(facs(no(false))), '');
});
t('한 단계 안에서 이름이 바뀌는 고속도로(35: 중부 → 통영대전)는 그 자리의 노선으로 견준다', () => {
  const step = X.normValhalla(F.xtrip([{ m: 6000, type: 1, names: ['35'], hw: true, brg: 180 }], [127.45, 36.9]), 0).steps[0];
  assert.strictEqual(step.name, '중부고속도로');
  assert.strictEqual(X.glRoadAt(step, [127.45, 36.9]), '중부');
  assert.strictEqual(X.glRoadAt(step, [127.6, 35.7]), '통영대전');
  assert.strictEqual(X.glRoadAt({ name: '중부고속도로' }, [127.6, 35.7]), '중부', '이름이 온 길은 그 이름대로');
});
t('도보 경로는 없음', () => {
  const r = west(); r.mode = 'walk';
  assert.strictEqual(facs(r).length, 0);
});

console.log('요금소');
// 남원 나들목: 동북동 6.6 km 에서 서남서로, 나들목 자리 600 m 앞 오른쪽 출구, 진출로가 나들목 자리를 지난다
const outNamwon = () => route([xw('광주대구고속도로', 6000, 250, 1), { m: 600, type: 20, names: [], hw: true, brg: 250, toward: ['남원'] }, { m: 1200, type: 10, names: ['춘향로'], hw: false, brg: 250, kmh: 50 }], X.offsetPt(NAMWON, 70, 6600));
// 들어가기: 서남서 1.2 km 일반 도로에서 나들목 자리를 지나 진입로 → 광주대구고속도로
const inNamwon = () => route([{ m: 1200, type: 1, names: ['춘향로'], hw: false, brg: 70, kmh: 50 }, { m: 600, type: 18, names: [], hw: true, brg: 70 }, xw('광주대구고속도로', 6000, 70, 25)], X.offsetPt(NAMWON, 250, 1200));
t('나들목으로 나갈 때: 나들목 자리(진출로 위) = 요금소, 하이패스 청색', () => {
  const r = outNamwon(), f = facs(r).filter(x => x.k === 'toll');
  assert.strictEqual(brief(f), 'toll:남원/out');
  assert(f[0].blue && Math.abs(f[0].at - 6600) < 30 && Math.abs(f[0].exitAt - 6000) < 5, JSON.stringify(f[0]));
  assert.strictEqual(f[0].label, '남원요금소');
});
t('나들목으로 들어갈 때(일반 도로 → 고속도로): 하이패스 청색·화물차 주황', () => {
  const f = facs(inNamwon()).filter(x => x.k === 'toll');
  assert.strictEqual(brief(f), 'toll:남원/in');
  assert(f[0].blue && f[0].orange && Math.abs(f[0].at - 1200) < 30, JSON.stringify(f[0]));
});
t('번호만 온 고속도로에서 나갈 때도 요금소', () => {
  const r = route([{ m: 6000, type: 1, names: ['12'], hw: true, brg: 250 }, { m: 600, type: 20, names: [], hw: true, brg: 250, toward: ['남원'] }, { m: 1200, type: 10, names: ['춘향로'], hw: false, brg: 250, kmh: 50 }], X.offsetPt(NAMWON, 70, 6600));
  assert.strictEqual(brief(facs(r).filter(x => x.k === 'toll')), 'toll:남원/out');
});
t('경로가 나들목 자리를 지나지 않으면(150 m 넘게) 요금소 자리를 모르므로 없음', () => {
  const r = route([xw('광주대구고속도로', 6000, 250, 1), { m: 600, type: 20, names: [], hw: true, brg: 340 }, { m: 1200, type: 10, names: ['춘향로'], hw: false, brg: 340 }], X.offsetPt(NAMWON, 70, 6600));
  assert.strictEqual(brief(facs(r).filter(x => x.k === 'toll')), '');
});
t('분기점으로 다른 고속도로에 가면 요금소 아님', () => {
  const r = route([xw('광주대구고속도로', 6000, 250, 1), { m: 600, type: 20, names: [], hw: true, brg: 250 }, xw('순천완주고속도로', 3000, 250, 25)], X.offsetPt(NAMWON, 70, 6600));
  assert.strictEqual(brief(facs(r).filter(x => x.k === 'toll')), '');
});
t('다른 고속도로에서 분기점으로 넘어와 합류하는 것은 들어가는 요금소 아님', () => {
  const r = route([xw('순천완주고속도로', 3000, 70, 1), { m: 600, type: 20, names: [], hw: true, brg: 70 }, { m: 600, type: 18, names: [], hw: true, brg: 70 }, xw('광주대구고속도로', 6000, 70, 25)], X.offsetPt(NAMWON, 250, 3600));
  assert.strictEqual(brief(facs(r).filter(x => x.k === 'toll')), '');
});
t('나들목 찾기: 같은 노선·구분, 2.5 km 안', () => {
  assert.strictEqual((X.facNearestIc('광주대구', X.offsetPt(NAMWON, 70, 600), 'I') || {}).name, '남원IC');
  assert.strictEqual(X.facNearestIc('광주대구', X.offsetPt(NAMWON, 70, 4000), 'I'), null);
  assert.strictEqual(X.facNearestIc('경부', NAMWON, 'I'), null);
  assert.strictEqual(X.facNearestIc('광주대구', NAMWON, 'J'), null);
});

console.log('안내');
const said = (list, ds, set = {}) => {
  const out = [], g = new X.FacGuide(list, { speak: s => out.push(s), settings: () => set });
  for (const d of ds) g.update(d, 26);
  return out;
};
t('휴게소는 2 km 앞(‘2킬로미터 앞 지리산휴게소가 있습니다’), 한 번만', () => {
  const r = west(), list = facs(r);
  assert.deepStrictEqual(said(list, [0, 800, 1000, 1500, 2500, 2990]), ['2킬로미터 앞 지리산휴게소가 있습니다']);
});
t('졸음쉼터는 1 km 앞', () => {
  const q = X.offsetPt(DAEGANG, 180, 40);
  const list = facs(route([xw('광주대구고속도로', 5000, 270, 1)], X.offsetPt(q, 90, 2500)));
  assert.deepStrictEqual(said(list, [0, 1000, 1500, 2000]), ['1킬로미터 앞 대강졸음쉼터가 있습니다']);
});
t('경로가 시설 바로 곁에서 시작하면(남은 거리 30% 미만) 말하지 않음, 끄면 말하지 않음', () => {
  const list = facs(west());
  assert.deepStrictEqual(said(list, [2600, 2800]), []);
  assert.deepStrictEqual(said(list, [0, 1000, 2000], { restVoice: false }), []);
});
t('요금소: 출구를 지난 뒤 ‘잠시 후 남원요금소입니다. 하이패스는 파란색 유도선을 따라 가세요’', () => {
  const list = facs(outNamwon());
  assert.deepStrictEqual(said(list, [5000, 5900, 5990]), []);           // 출구 전에는 말하지 않음(출구 안내와 겹치지 않게)
  assert.deepStrictEqual(said(list, [5900, 6010, 6100]), ['잠시 후 남원요금소입니다. 하이패스는 파란색 유도선을 따라 가세요']);
  assert.deepStrictEqual(said(list, [6010], { tollGuide: 'cash' }), ['잠시 후 남원요금소입니다. 파란색 유도선은 하이패스 차로입니다. 일반 차로를 이용하세요']);
  assert.deepStrictEqual(said(list, [6010], { tollGuide: 'off' }), []);
});
t('들어갈 때 요금소는 700 m 앞에서', () => {
  const list = facs(inNamwon());
  assert.deepStrictEqual(said(list, [0, 400, 600]), ['잠시 후 남원요금소입니다. 하이패스는 파란색 유도선을 따라 가세요']);
});
t('화면: 다음 휴게소와 거리, 앞으로 지날 목록', () => {
  const list = facs(west()), g = new X.FacGuide(list, { speak: () => {}, settings: () => ({}) });
  const s = g.update(1000, 26);
  assert(s.rest && s.rest.f.name === '지리산' && Math.abs(s.rest.dist - 2000) < 30 && !s.sleep);
  assert.strictEqual(g.ahead(1000).length, 1);
  assert.strictEqual(g.update(3100, 26).rest, null);
});

console.log(`\nunit-fac: ${n}개 통과${fails ? `, ${fails}개 실패` : ''}`);
if (fails) process.exit(1);
