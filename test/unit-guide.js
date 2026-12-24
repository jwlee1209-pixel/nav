// 도착·시작하는 말·회전교차로·이정표·배(v7.3): node test/unit-guide.js — 길과 이름은 지어낸 것
//  · 도착지 맞은편을 먼저 지나는 길에서 안내를 끝내지 않는가
//  · 시작하는 말이 첫 ‘잠시 후’에 끊기지 않는가
//  · 회전교차로: 나가는 길 이름과 그림의 화살표
//  · 이정표의 한글을 먼저, 길 이름의 괄호는 빼고
//  · 배 타는 길은 다른 길이 없을 때만
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const NAMES = ['00-util', '01-geo', '02-store', '05-route', '06-phrase', '07-guide', '09-sim'];
const X = load(NAMES);
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };

// 미터 좌표(동쪽, 북쪽) → [경도, 위도]
const KX = 111320 * Math.cos(37.5 * Math.PI / 180), KY = 110940;
const M = (x, y) => [127 + x / KX, 37.5 + y / KY];
const route = o => X.normValhalla(F.vtrip(o), 0);

// 1초마다 위치를 넣으며 끝까지. off: 진행 방향 왼쪽으로 어긋난 위치(m, 또는 간 거리로 정하는 함수)
function drive(r, { mode = 'car', off = 0, v0 = 0, set = {}, o = {} } = {}) {
  r.mode = mode;
  const log = [], ev = [];
  let now = 1.8e12, d = 0;
  const g = new X.Guide(r, { speak: (s, p = {}) => log.push({ t: (now - 1.8e12) / 1000, d, s, u: !!p.urgent }), event: n => ev.push(n), settings: () => ({ verbosity: 'normal', ...set }), mode, destName: '가온시청', ...o });
  g.intro();
  const sim = new X.Sim(r, { factor: 1 });
  sim.total = r.cum[r.cum.length - 1]; sim.v = v0;
  let left = null;
  for (let k = 0; k < 6000; k++) {
    const vt = sim.targetSpeed();
    sim.v = Math.max(vt > sim.v ? Math.min(vt, sim.v + 2.2) : Math.max(vt, sim.v - 3.2), mode === 'walk' ? 0.8 : 1.2);
    sim.d = d = Math.min(sim.total, sim.d + sim.v);
    now += 1000;
    const pa = X.pointAt(r.coords, r.cum, d), w = typeof off === 'function' ? off(d) : off, p = w ? X.offsetPt(pa.p, pa.brg - 90, w) : pa.p;
    const st = g.update({ lon: p[0], lat: p[1], acc: 6, speed: sim.v, heading: pa.brg, t: now });
    if (st.arrived) { left = sim.total - d; break; }
    if (d >= sim.total || ev.includes('offroute')) break;
  }
  return { log, ev, left, said: log.map(x => x.s) };
}
// 말이 이어지는 모형: 급한 말은 하던 말을 끊고, 나머지는 줄을 선다. 끊긴 말과 남아 있던 시간(초)
function cuts(log) {
  const out = [], q = [];
  let cur = null, end = 0;
  const start = (x, at) => { cur = x; end = at + X.sayMs(x.s) / 1000; };
  for (const x of log) {
    while (q.length && end <= x.t) start(q.shift(), end);
    if (x.u) { if (cur && end > x.t + 0.05) out.push([cur.s, end - x.t]); q.length = 0; start(x, x.t); }
    else if (cur && end > x.t) q.push(x);
    else start(x, x.t);
  }
  return out;
}

console.log('도착: 도착지 곁을 먼저 지나는 길');
// 남쪽에서 올라와 도착지(왼쪽 side m)를 지나친 뒤 위에서 돌아 내려온다
const loop = (side, up = 600) => route({ pts: [M(0, -400), M(0, up), M(-side, up), M(-side, 0)], names: ['가온대로', '가온대로', '가온대로'], kmh: 45, types: [1, 13, 7] });
t('차량: 맞은편 18 m 를 지날 때 끝내지 않고, 유턴해서 다 왔을 때 도착', () => {
  const r = loop(18), a = drive(r);
  assert(a.left != null && a.left <= 70, a.left);
  assert(a.said.some(s => /유턴입니다/.test(s)), a.said.join(' / '));
  assert.strictEqual(a.ev.filter(e => e === 'arrive').length, 1);
  assert.match(a.said[a.said.length - 1], /^목적지에 도착했습니다/);
});
t('차량: 위치가 도착지 쪽으로 10 m 어긋나도', () => { const a = drive(loop(18), { off: 10 }); assert(a.left != null && a.left < 90, a.left); });
t('자전거·걷기도', () => {
  const b = drive(loop(18), { mode: 'bike' }), w = drive(loop(12), { mode: 'walk' });
  assert(b.left != null && b.left <= 70, 'b ' + b.left);
  assert(w.left != null && w.left <= 70, 'w ' + w.left);
});
t('기록한 길로 이은 곳 곁(40 m 안)을 먼저 지나도', () => {
  const r = loop(18); r.zones = [[0, r.cum[r.cum.length - 1]]];
  const a = drive(r, { off: d => (d < 800 ? 45 : 0) });      // 올라가는 동안은 경로에 없는 옆길로(도착지에서 27 m)
  assert(a.left != null && a.left <= 70, a.left);
});
t('걷기: 길 건너편 12 m 로 다 온 것은 남은 길이 100 m 여도 도착(건너가면 되므로)', () => {
  const r = route({ pts: [M(0, -400), M(0, 45), M(-12, 45), M(-12, 0)], names: ['가온로', '', '가온로'], kmh: 4.5 }), a = drive(r, { mode: 'walk' });
  assert(a.left > 70 && a.left < 120, a.left);
});

console.log('시작하는 말');
const first = (at, mode = 'car') => route({ pts: [M(0, 0), M(0, at), M(700, at), M(700, at + 500)], names: ['가온로', '나래로', '다솜로'], kmh: mode === 'walk' ? 4.5 : mode === 'bike' ? 15 : 40 });
const intro = (at, mode, o = {}) => { const said = []; new X.Guide(Object.assign(first(at, mode), { mode }), { speak: s => said.push(s), settings: () => ({}), mode, destName: '가온시청', ...o }).intro(); return said[0]; };
t('첫 회전이 멀면 거리·시간까지', () => {
  assert.match(intro(400), /^가온시청까지 경로 안내를 시작합니다\. 1\.6킬로미터, 약 \d+분 걸립니다$/);
  assert.match(intro(100, 'bike'), /^가온시청까지 자전거 안내를 시작합니다\. .*자전거로 약/);
  assert.match(intro(60, 'walk'), /^가온시청까지 도보 안내를 시작합니다\. .*걸어서 약/);
});
t('가까우면 짧게, 바로 앞이면 더 짧게', () => {
  assert.deepStrictEqual([intro(120), intro(20)], ['가온시청까지 경로 안내를 시작합니다', '안내를 시작합니다']);
  assert.deepStrictEqual([intro(60, 'bike'), intro(20, 'bike')], ['가온시청까지 자전거 안내를 시작합니다', '안내를 시작합니다']);
  assert.deepStrictEqual([intro(40, 'walk'), intro(10, 'walk')], ['가온시청까지 도보 안내를 시작합니다', '안내를 시작합니다']);
});
t('첫 회전이 어디에 있든 시작하는 말이 중간에 끊기지 않음(차 15~400 m, 자전거, 걷기)', () => {
  for (const [mode, list] of [['car', [15, 20, 25, 30, 40, 60, 80, 100, 130, 150, 180, 220, 300, 400]], ['bike', [15, 25, 40, 60, 90, 120, 200]], ['walk', [8, 12, 15, 20, 30, 45, 60, 100]]]) {
    for (const at of list) {
      const a = drive(first(at, mode), { mode }), c = cuts(a.log.filter(x => x.t < 40)).filter(x => /시작합니다/.test(x[0]));
      assert(!c.length, `${mode} ${at}m: ${c.map(x => x[0] + ' ' + x[1].toFixed(1) + '초 남기고').join()}`);
      assert(a.said.some(s => /^잠시 후 우회전입니다/.test(s)), `${mode} ${at}m: 잠시 후가 없음`);
    }
  }
});
t('달리다가 시작해 회전이 코앞이면 끊고 바로 말한다', () => {
  const a = drive(first(45), { v0: 14 }), s = a.log.find(x => /^잠시 후/.test(x.s));
  assert(s.u && s.d < 45, JSON.stringify(s));
});
t('다시 찾은 경로의 말(‘새 경로로 안내합니다’)도 끊지 않음', () => {
  const a = drive(first(70), { v0: 5, o: { rerouted: true } });
  assert.strictEqual(a.said[0], '새 경로로 안내합니다');
  assert(!cuts(a.log).some(x => /새 경로/.test(x[0])), JSON.stringify(a.log.slice(0, 3)));
});
t('말 빠르기를 늦추면 그만큼 더 기다림', () => assert(X.sayMs('안내를 시작합니다', 0.7) > X.sayMs('안내를 시작합니다') * 1.3));

console.log('회전교차로');
// 남쪽에서 들어와 시계 반대 방향으로 돌아 deg 쪽(북 0, 동 90, 서 -90, 남 180)으로 나간다. 반지름 15 m
function ring(deg, exit, { name = '나래로', own = '가온로타리', sign = null } = {}) {
  const R = 15, pts = [M(0, -300), M(0, -R)], end = deg >= 180 ? 175 : deg;
  const from = 180, to = end > 0 ? end : end + 0;            // 방위각 180(남)에서 줄어들며(동 → 북 → 서) 돈다
  const n = Math.max(3, Math.round((from - to) / 12));
  for (let i = 1; i <= n; i++) { const a = (from - (from - to) * i / n) * Math.PI / 180; pts.push(M(Math.sin(a) * R, Math.cos(a) * R)); }
  const a = to * Math.PI / 180; pts.push(M(Math.sin(a) * 300, Math.cos(a) * 300));
  const names = pts.slice(1).map((_, i) => (i === 0 ? '다솜로' : i <= n ? own : name));
  const types = names.map((_, i) => (i === 0 ? 1 : i === 1 ? 26 : i === n + 1 ? 27 : 8));
  const trip = F.vtrip({ pts, names, kmh: 30, types }), man = trip.legs[0].maneuvers;
  man[1].roundabout_exit_count = exit;
  // 고리 안의 토막들은 하나로(서버처럼: 들어감 → 나감)
  man[1].end_shape_index = man[n + 1].begin_shape_index;
  for (let i = 2; i <= n; i++) { man[1].length += man[i].length; man[1].time += man[i].time; }
  if (sign) man[n + 1].sign = { exit_toward_elements: sign.map(text => ({ text })) };
  man.splice(2, n - 1);
  return X.normValhalla(trip, 0);
}
const rb = r => r.steps.find(s => s.kind === 'roundabout');
t('나가는 쪽: 오른쪽 +90, 곧장 0, 왼쪽 -90', () => {
  for (const [deg, exit] of [[90, 1], [0, 2], [-90, 3], [45, 1], [-45, 3]]) { const s = rb(ring(deg, exit)); assert(Math.abs(s.turn - deg) <= 8, deg + ' → ' + s.turn); }
});
t('들어온 길로 되돌아 나가면 -180', () => assert.strictEqual(rb(ring(-172, 4)).turn, -180));
t('나갈 길 이름을 말하고, 회전교차로 제 이름은 말하지 않음', () => {
  const s = rb(ring(-90, 3));
  assert.strictEqual(X.sayStep(s, 300), '300미터 앞 회전교차로에서 3번째 출구, 나래로입니다');
  assert.strictEqual(X.sayStep(s, 60, { soon: true, target: false }), '잠시 후 회전교차로에서 3번째 출구입니다');
  assert.deepStrictEqual({ ...X.showStep(s) }, { title: '회전교차로', sub: '3번째 출구 · 나래로' });
});
t('이정표가 있으면 그 방면, 이름이 없으면 몇 번째 출구만', () => {
  assert.strictEqual(X.sayStep(rb(ring(0, 2, { sign: ['가온IC', '나래'] })), 300), '300미터 앞 회전교차로에서 2번째 출구, 가온IC·나래 방면입니다');
  const s = rb(ring(0, 2, { name: '' }));
  assert.strictEqual(X.sayStep(s, 300), '300미터 앞 회전교차로에서 2번째 출구입니다');
  assert.strictEqual(X.showStep(s).sub, '2번째 출구');
});
t('그림의 화살표가 나가는 쪽으로: 끝점이 오른쪽·위·왼쪽, 모르면 화살표 없이', () => {
  const tip = turn => { const m = X.iconFor({ kind: 'roundabout', exit: 2, turn }).match(/ A18 18 0 ([01]) 0 [\d.-]+ [\d.-]+ ?L([\d.-]+) ([\d.-]+)|A18 18 0 ([01]) 0 [\d.-]+ [\d.-]+L([\d.-]+) ([\d.-]+)/); return m ? [+(m[1] || m[4]), +(m[2] || m[5]), +(m[3] || m[6])] : null; };
  const r = tip(90), u = tip(0), l = tip(-90), b = tip(-180);
  assert(r && r[0] === 0 && r[1] > 65 && Math.abs(r[2] - 49) < 1, 'r ' + r);
  assert(u && Math.abs(u[1] - 50) < 1 && u[2] < 30, 'u ' + u);
  assert(l && l[0] === 1 && l[1] < 35 && Math.abs(l[2] - 49) < 1, 'l ' + l);
  assert(b && b[0] === 1 && b[1] < 45 && b[2] > 55, 'b ' + b);
  assert.strictEqual(tip(undefined), null);
  assert(/>2<\/text>/.test(X.iconFor({ kind: 'roundabout', exit: 2 })));
});

console.log('이정표·길 이름');
const signKo = (...a) => [...X.signKo(a)];
t('한글 낱말이 있으면 영문뿐인 낱말은 빼고, 괄호로 붙은 영문도', () => {
  assert.deepStrictEqual(signKo('Gaon', 'Narae', '가온', '나래'), ['가온', '나래']);
  assert.deepStrictEqual(signKo('봉동(Bongdong)', '익산IC(Iksan IC)'), ['봉동', '익산IC']);
});
t('번호, ‘KTX 광명역’, 한글이 든 괄호, 영문만 있는 이정표는 그대로', () => {
  assert.deepStrictEqual(signKo('21', '가온'), ['21', '가온']);
  assert.deepStrictEqual(signKo('KTX 광명역', '서울(구파발)'), ['KTX 광명역', '서울(구파발)']);
  assert.deepStrictEqual(signKo('Gaon', 'Narae'), ['Gaon', 'Narae']);
});
t('경로에서: 영문이 앞에 온 이정표 → 한글 두 낱말로 안내', () => {
  const trip = F.vtrip({ pts: [M(0, 0), M(0, 800), M(500, 800)], names: ['가온대로', ''], kmh: 60, types: [1, 20] });
  trip.legs[0].maneuvers[1].sign = { exit_toward_elements: ['Gaon', 'Narae', '가온', '나래'].map(text => ({ text })) };
  const s = X.normValhalla(trip, 0).steps[1];
  assert.strictEqual(s.toward, '가온·나래');
  assert.strictEqual(X.sayStep(s, 500), '500미터 앞에서 오른쪽 방향, 가온·나래 방면 출구입니다');
});
t('길 이름에 덧붙은 괄호는 빼고, 배운 기록에 쓰던 이름은 따로 남김', () => {
  assert.deepStrictEqual({ ...X.roadNames(['가온로 (나래강 자전거길)']) }, { name: '가온로', old: '가온로 (나래강 자전거길)' });
  assert.deepStrictEqual({ ...X.roadNames(['가온로']) }, { name: '가온로' });
  assert.strictEqual(X.bareName('(가온)'), '(가온)');
  const r = route({ pts: [M(0, 0), M(0, 300), M(400, 300)], names: ['다솜로', '가온로 (나래강 자전거길)'], kmh: 40 });
  assert.strictEqual(X.sayStep(r.steps[1], 300), '300미터 앞에서 가온로로 우회전입니다');
});

console.log('배');
(async () => {
  const ta = async (name, fn) => { try { await fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };
  // 가짜 경로 서버: ans(auto) → [[이름, 배, 초], …] | HTTP 번호
  let asked = [], ans = null;
  const trip = ([name, ferry, sec]) => { const T = F.vtrip({ pts: [M(0, 0), M(0, 900), M(900, 900)], names: [name, '나래로'], kmh: 40 }); T.summary.has_ferry = ferry; T.summary.time = sec; return T; };
  const Y = load(NAMES, {
    AbortController,
    fetch: async url => {
      const q = JSON.parse(decodeURIComponent(String(url).split('?json=')[1])), c = q.costing_options[q.costing];
      asked.push({ costing: q.costing, ...c });
      const a = ans(c, asked.length);
      if (typeof a === 'number') return { ok: false, status: a, text: async () => '{}' };
      const T = a.map(trip);
      return { ok: true, status: 200, text: async () => JSON.stringify({ trip: T[0], alternates: T.slice(1).map(x => ({ trip: x })) }) };
    },
  });
  const ask = async (f, o = {}) => { asked = []; ans = f; const r = await Y.findRoutes([{ lon: 127, lat: 37.5 }, { lon: 127.01, lat: 37.508 }], { noFallback: true, ...o }); return [...r.routes].map(x => x.steps[0].name + (x.hasFerry ? '(배)' : '')); };
  await ta('배를 피해 한 번만 묻고, 섞여 온 배 타는 길은 뺀다', async () => {
    assert.deepStrictEqual(await ask(() => [['가온로', false, 900], ['강나루길', true, 700], ['다솜로', false, 1000]]), ['가온로', '다솜로']);
    assert.deepStrictEqual(asked, [{ costing: 'auto', use_ferry: 0 }]);
  });
  await ta('모두 배를 타야 하면(섬) 보통대로 다시 물은 답을', async () => {
    assert.deepStrictEqual(await ask(c => (c.use_ferry === 0 ? [['먼항구길', true, 9000]] : [['가까운항구길', true, 5000], ['둘째항구길', true, 6000]])), ['가까운항구길(배)', '둘째항구길(배)']);
    assert.deepStrictEqual(asked, [{ costing: 'auto', use_ferry: 0 }, { costing: 'auto' }]);
  });
  await ta('다시 물은 것이 실패하면 앞의 답으로', async () => assert.deepStrictEqual(await ask((c, n) => (n === 1 ? [['먼항구길', true, 9000]] : 500)), ['먼항구길(배)']));
  await ta('경로 옵션(무료 도로·최단거리)과 함께', async () => {
    await ask(() => [['가온로', false, 900]], { pref: 'free' });
    assert.deepStrictEqual(asked, [{ costing: 'auto', use_ferry: 0, use_tolls: 0 }]);
    await ask(() => [['가온로', false, 900]], { pref: 'short' });
    assert.deepStrictEqual(asked, [{ costing: 'auto', use_ferry: 0, shortest: true }]);
  });
  await ta('걷기·자전거는 그대로', async () => {
    await ask(() => [['가온로', false, 900]], { mode: 'walk' });
    assert(asked.length === 1 && asked[0].costing === 'pedestrian' && !('use_ferry' in asked[0]), JSON.stringify(asked));
    await ask(() => [['가온로', false, 900]], { mode: 'bike' });
    assert(asked.length === 1 && asked[0].costing === 'bicycle' && !('use_ferry' in asked[0]), JSON.stringify(asked));
  });
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})();
