// 실시간 교통으로 도착 시간 계산(v5.0)·경로 위 교통(v4.9) 순수 함수 시험: node test/unit-traffic.js
//  · 칸마다 교통 속도(색·도로 등급·잰 속도와 색이 맞는지), 경로 전체 시간(내 기록 비율·곧 지날 곳만 교통 그대로), 남은 시간 표
//  · personalize 와 함께(끄기·오래된 교통), 칸 메우기·토막, 받아 둔 띠(다시 묻지 않기·나란한 길·받지 못한 띠), 같은 방향 구간 맞추기, 안내 엔진의 남은 시간
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const X = load(['00-util', '01-geo', '02-store', '03-sun', '04-search', '04b-vworld', '05-route', '06-phrase', '07-guide', '07b-cams', '09-sim', '10-mapstyle', '11b-traffic']);

let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };
const close = (a, b, tol = 0.01, msg = '') => assert(Math.abs(a - b) <= tol, `${msg}${a} ≠ ${b} (±${tol})`);
const kmh = v => v * 3.6;

const rv = X.normValhalla(F.valhallaResponse().trip, 0);     // 시청 → 대학로 3.2 km, 시속 40 km
const total = rv.cum[rv.cum.length - 1];
// [0, to] 를 모두 같은 색으로 아는 교통(20m 칸)
const ttAll = (lvl, to = total, rf = null) => {
  const n = Math.floor(to / 20 + 1e-6) + 1;
  return { b: X.trafficBucket(), from: 0, to, lv: Int8Array.from({ length: n }, () => lvl), rf: Array.from({ length: n }, () => rf) };
};

console.log('칸마다 교통 속도');
t('그 밖의 도로: 원활은 내 속도, 서행·정체는 엔진 속도의 0.6·0.27배(엔진 40 → 24·10.8 km/h, 바닥 20·10), 내 속도보다 빠르게 하지는 않음', () => {
  const L = { rk: '104', v: 0 }, v40 = 40 / 3.6;
  close(kmh(X.ttSpeed(1, L, v40, v40)), 40); close(kmh(X.ttSpeed(2, L, v40, v40)), 24); close(kmh(X.ttSpeed(3, L, v40, v40)), 10.8);
  close(kmh(X.ttSpeed(2, L, 15 / 3.6, v40)), 15);          // 내 속도(기록으로 고친)가 더 느리면 그대로
  close(kmh(X.ttSpeed(3, L, 30 / 3.6, v40)), 10.8);        // 내 기록의 느림과 정체를 겹쳐 셈하지 않음(엔진 속도에 비율)
  close(kmh(X.ttSpeed(1, L, 30 / 3.6, v40)), 30);          // 원활이면 내 속도
  close(kmh(X.ttSpeed(3, null, v40, v40)), 10.8);          // 구간을 모르면 그 밖의 도로로
});
t('엔진 속도가 느린 도심 길(시속 20 km)에서는 바닥 속도: 서행 20·정체 10 km/h(비율만 곱하면 12·5.4 — 지나치게 늦음)', () => {
  const v20 = 20 / 3.6, L = { rk: '104', v: 0 };
  close(kmh(X.ttSpeed(2, L, v20, v20)), 20); close(kmh(X.ttSpeed(3, L, v20, v20)), 10);
  close(kmh(X.ttSpeed(3, { rk: '101', v: 0 }, 50 / 3.6, 50 / 3.6)), 15); close(kmh(X.ttSpeed(2, { rk: '102', v: 0 }, 40 / 3.6, 40 / 3.6)), 30);
});
t('도로 등급별 서행·정체 비율: 고속국도 0.8·0.2, 도시고속도로 0.65·0.18, 일반국도 0.6·0.25(엔진 100 km/h)', () => {
  const v = 100 / 3.6;
  for (const [rk, y, r] of [['101', 80, 20], ['102', 65, 18], ['103', 60, 25]]) {
    close(kmh(X.ttSpeed(2, { rk, v: 0 }, v, v)), y, 0.01, rk + ' 서행 '); close(kmh(X.ttSpeed(3, { rk, v: 0 }, v, v)), r, 0.01, rk + ' 정체 ');
  }
});
t('잰 통과 속도: 색과 맞으면(한 단계 차이까지) 그 속도 — 내 속도의 1.15배까지', () => {
  close(kmh(X.ttSpeed(1, { rk: '101', v: 95 }, 100 / 3.6)), 95);
  close(kmh(X.ttSpeed(1, { rk: '101', v: 95 }, 60 / 3.6)), 69);
  close(kmh(X.ttSpeed(2, { rk: '101', v: 86 }, 100 / 3.6)), 86);
  close(kmh(X.ttSpeed(3, { rk: '103', v: 12 }, 60 / 3.6)), 12);
  close(kmh(X.ttSpeed(1, { rk: '101', v: 95 }, 50 / 3.6, 100 / 3.6)), 95);   // 상한은 엔진 속도 기준(내 기록의 느림은 잰 속도가 대신)
});
t('잰 속도가 색과 두 단계 어긋나면(정체 색인데 95 km/h) 색으로', () => {
  close(kmh(X.ttSpeed(3, { rk: '101', v: 95 }, 100 / 3.6)), 20);
  close(kmh(X.ttSpeed(1, { rk: '101', v: 15 }, 100 / 3.6)), 100);
});
t('아무리 막혀도 시속 4 km 아래로는 계산하지 않음', () => assert(kmh(X.ttSpeed(3, { rk: '104', v: 1 }, 40 / 3.6)) >= 3.9));

console.log('경로 전체 시간');
t('교통이 없으면 평소 시간(단계 시간의 합)', () => { const x = X.ttTime(rv, null, null); close(x.total, rv.duration, 0.5); close(x.base, rv.duration, 0.5); assert.strictEqual(x.known, 0); });
t('모두 원활이면 그대로', () => { const x = X.ttTime(rv, null, ttAll(1)); close(x.total, x.base, 0.01); close(x.known, total, 1); });
t('앞 1 km 만 정체면 그만큼만 늘어남(1000 m × (1/10.8 − 1/40) h/km)', () => {
  const x = X.ttTime(rv, null, ttAll(3, 1000));
  close(x.total - x.base, 1000 / (10.8 / 3.6) - 1000 / (40 / 3.6), 6); close(x.known, 1000, 21);
});
t('모두 정체: 시속 10.8 km 로 — 15분 뒤에 지날 칸부터는 평소 속도 쪽으로 조금씩 섞음', () => {
  const x = X.ttTime(rv, null, ttAll(3)), pure = total / (10.8 / 3.6);
  assert(x.total < pure - 3 && x.total > pure * 0.95, `${x.total} / ${pure}`);
});
t('먼 곳일수록 지금 교통을 덜 믿음(45분마다 1/e): 1시간 뒤 칸은 평소 쪽으로 많이', () => {
  // 앞 3.2km 를 시속 4 km(정체 + 아주 느림)로 가면 48분 — 끝 칸은 33분 뒤라 무게 e^(-33/45) ≈ 0.48
  const slow = { ...rv, steps: rv.steps.map(s => ({ ...s, dur: (s.dur || 0) * 10 })), duration: rv.duration * 10, stepDur: rv.stepDur * 10 };
  const x = X.ttTime(slow, null, ttAll(1)); close(x.total, x.base, 0.01);   // 원활이면 그대로(무게와 상관없이)
  const y = X.ttTime(rv, null, ttAll(3)), z = X.ttTime(rv, null, ttAll(3, 400));
  assert(y.total - y.base > (z.total - z.base) * 6, `${y.total - y.base} ${z.total - z.base}`);
});
t('내 기록 비율(fac)을 단계마다 곱함', () => close(X.ttTime(rv, rv.steps.map(() => 1.5), null).total, rv.duration * 1.5, 0.5));
t('내 기록이 느린 길(×1.5)에서 정체: 정체 속도는 엔진 속도 기준 — 늘어나는 시간이 겹쳐 커지지 않음', () => {
  const x = X.ttTime(rv, rv.steps.map(() => 1.5), ttAll(3, 1000));
  close(x.total - x.base, 1000 / (10.8 / 3.6) - 1000 / (40 / 1.5 / 3.6), 6);
});

console.log('남은 시간 표');
t('지금 자리부터: 시작은 전체, 끝은 0, 줄어들기만 — 정체 칸을 지나면 평소 시간', () => {
  const tl = X.ttTime(rv, null, ttAll(3, 1000), 500, true);
  close(X.ttRemain(tl, 500), tl.total, 0.01); close(X.ttRemain(tl, total), 0, 0.01); close(X.ttRemain(tl, 300), tl.total, 0.01);
  let last = Infinity;
  for (let d = 500; d <= total; d += 37) { const r = X.ttRemain(tl, d); assert(r <= last + 1e-6, `${d}: ${r} > ${last}`); last = r; }
  close(X.ttRemain(tl, 1500), (total - 1500) / (40 / 3.6), 1);
  close(X.ttRemain(tl, 750), 250 / (10.8 / 3.6) + (total - 1000) / (40 / 3.6), 3);
});

console.log('개인화(personalize)와 함께');
t('받아 둔 교통이 있으면 도착 시간에 반영(base·tdelta·tknown)', () => {
  X.store.settings.trafficEta = true;
  const p = X.personalize({ ...rv, _tt: ttAll(3, 1000) });
  close(p.base, rv.duration, 0.5); close(p.tdelta, 1000 / (10.8 / 3.6) - 1000 / (40 / 3.6), 6); close(p.dur, p.base + p.tdelta, 0.01); close(p.tknown, 1000, 21);
});
t('도착 시간 반영을 끄거나 15분 넘게 지난 교통이면 평소대로', () => {
  const r = { ...rv, _tt: ttAll(3) };
  X.store.settings.trafficEta = false; assert.strictEqual(X.personalize(r).tdelta, undefined);
  X.store.settings.trafficEta = true;
  r._tt.b = X.trafficBucket() - 3; assert.strictEqual(X.personalize(r).tdelta, undefined);
  r._tt.b = X.trafficBucket() - 2; assert(X.personalize(r).tdelta > 0);
});
t('도보 경로는 교통을 쓰지 않음', () => { const w = { ...rv, mode: 'walk', _tt: ttAll(3) }; assert.strictEqual(X.personalize(w).tdelta, undefined); });

console.log('칸 메우기·토막');
t('60 m 까지 끊긴 곳은 메움(양쪽 같으면 그 색, 다르면 반씩), 더 길면 그대로', () => {
  assert.deepStrictEqual([...X.rtSmooth([1, 0, 0, 1]).lv], [1, 1, 1, 1]);
  assert.deepStrictEqual([...X.rtSmooth([1, 0, 0, 3]).lv], [1, 1, 3, 3]);
  assert.deepStrictEqual([...X.rtSmooth([2, 0, 0, 0, 0, 2]).lv], [2, 0, 0, 0, 0, 2]);
});
t('혼자 튄 칸은 앞뒤를 따름 — 그 구간도 함께', () => { const a = { id: 'a' }, b = { id: 'b' }, s = X.rtSmooth([1, 3, 1], [a, b, a]); assert.deepStrictEqual([...s.lv], [1, 1, 1]); assert.strictEqual(s.rf[1], a); });
t('메운 칸은 이웃 구간을 따름', () => { const a = { id: 'a' }, c = { id: 'c' }; assert.deepStrictEqual([...X.rtSmooth([1, 0, 0, 3], [a, null, null, c]).rf].map(x => x && x.id), ['a', 'a', 'c', 'c']); });
t('토막: 같은 색은 하나로, 칸은 앞뒤 10 m(처음·끝은 경로 안으로)', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(X.rtPieces(0, 85, Int8Array.from([1, 1, 2, 0, 3])))), [{ d0: 0, d1: 30, lvl: 1 }, { d0: 30, d1: 50, lvl: 2 }, { d0: 70, d1: 85, lvl: 3 }]);
});

console.log('받아 둔 띠(다시 묻지 않기)');
const fresh = () => { X.RTC.b = -1; X.rtcFresh(); };
t('같은 경로를 다시 계획하면 묻지 않음, 60 m 떨어진 나란한 길은 물음, 받지 못한 띠는 다시', () => {
  fresh();
  const c1 = X.rtPlan(rv, 0, total);
  assert.strictEqual(c1.length, Math.ceil(total / 1500));
  assert(c1.every(c => c.pts.length >= 2 && c.pts.length <= 40 && c.buf >= 40));
  assert.strictEqual(X.rtPlan(rv, 0, total).length, 0);
  const sh = { ...rv, coords: rv.coords.map(([x, y]) => [x, y + 60 / 111195]) };
  assert(X.rtPlan(sh, 0, total).length >= 1);
  for (const c of c1) X.RTC.bands[c.band].dead = true;
  assert(X.rtPlan(rv, 0, total).length >= 1);
});
t('받는 중인 띠는 같은 물음끼리만 믿음(그만둔 물음의 띠는 다시 물음), 받은 띠는 누구나', () => {
  fresh();
  const a = X.rtPlan(rv, 0, total, 7);
  assert.strictEqual(X.rtPlan(rv, 0, total, 7).length, 0);
  assert.strictEqual(X.rtPlan(rv, 0, total, 8).length, a.length);
  for (const c of a) X.RTC.bands[c.band].ok = true;
  assert.strictEqual(X.rtPlan(rv, 0, total, 9).length, 0);
});
t('겹치는 길(세종대로를 함께 쓰는 쉬운 길)은 갈라진 뒤만 물음', () => {
  fresh();
  X.rtPlan(rv, 0, total);
  const ez = X.normValhalla(F.easyResponse().trip, 0), c = X.rtPlan(ez, 0, ez.cum[ez.cum.length - 1]);
  assert(c.length >= 1 && c[0].pts[0][1] > 37.5705, JSON.stringify(c[0].pts[0]));
});
t('구간 맞추기: 같은 방향(오른쪽 5 m) 색만 — 맞은편(늘 정체)은 내 길로 보지 않음', () => {
  fresh();
  const cs = rv.coords.map(X.mercOf), off = 5 / Math.cos(37.57 * Math.PI / 180);
  for (let i = 0; i + 1 < cs.length; i++) {
    const [x0, y0] = cs[i], [x1, y1] = cs[i + 1], L = Math.hypot(x1 - x0, y1 - y0);
    if (!L) continue;
    const nx = (y1 - y0) / L, ny = -(x1 - x0) / L;
    X.RTC.links.set('f' + i, { id: 'f' + i, lvl: i % 2 ? 1 : 2, rk: '104', v: 0, g: { type: 'LineString', coordinates: [[x0 + nx * off, y0 + ny * off], [x1 + nx * off, y1 + ny * off]] } });
    X.RTC.links.set('r' + i, { id: 'r' + i, lvl: 3, rk: '104', v: 0, g: { type: 'LineString', coordinates: [[x1 - nx * off, y1 - ny * off], [x0 - nx * off, y0 - ny * off]] } });
  }
  const m = X.rtMatch(rv, 0, total), lv = [...m.lv];
  assert(!lv.includes(3), '맞은편 정체를 씀');
  assert(lv.filter(Boolean).length / lv.length > 0.97, `${lv.filter(Boolean).length}/${lv.length}`);
  assert(m.rf.every((L, i) => !lv[i] || (L && L.id[0] === 'f')));
});

console.log('안내 엔진의 남은 시간');
t('남은 시간 표가 있으면 그것으로(정체 1 km 를 지나면 평소 시간만 남음)', () => {
  const r = { ...rv };
  r._tl = X.ttTime(r, null, ttAll(3, 1000), 0, true);
  const g = new X.Guide(r, { speak: () => {}, event: () => {}, settings: () => ({ verbosity: 'normal' }), corr: 1, factors: r.steps.map(() => 1) });
  const at = d => { const pa = X.pointAt(r.coords, r.cum, d); return g.update({ lon: pa.p[0], lat: pa.p[1], acc: 6, speed: 8, heading: pa.brg, t: 1e12 + d * 100 }); };
  let st = at(5);
  close(st.remDur, X.ttRemain(r._tl, st.d), 0.5); assert(st.remDur > rv.duration + 200, String(st.remDur));
  for (let d = 30; d <= 1500; d += 30) st = at(d);
  close(st.remDur, (total - st.d) / (40 / 3.6), 2);
});

console.log(fails ? `unit-traffic: ${fails}개 실패` : 'unit-traffic: 모두 통과');
process.exit(fails ? 1 : 0);
