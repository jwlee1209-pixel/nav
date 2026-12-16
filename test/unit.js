const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const X = load(['00-util', '01-geo', '02-store', '03-sun', '04-search', '04b-vworld', '05-route', '06-phrase', '07-guide', '07b-cams', '09-sim']);

let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };

console.log('지리 계산');
t('hav 1도 위도 ≈ 111km', () => assert(Math.abs(X.hav([127, 37], [127, 38]) - 111195) < 200));
t('brg 동쪽 90°', () => assert(Math.abs(X.brg([127, 37], [127.01, 37]) - 90) < 0.5));
t('polyline6 왕복', () => {
  const c = [[126.97812, 37.566512], [126.99, 37.57], [127.0001, 37.5]];
  const d = X.decodePolyline(X.encodePolyline(c, 6), 6);
  c.forEach((p, i) => assert(Math.abs(p[0] - d[i][0]) < 1e-6 && Math.abs(p[1] - d[i][1]) < 1e-6));
});
t('angDiff 부호', () => { assert.strictEqual(X.angDiff(350, 10), 20); assert.strictEqual(X.angDiff(10, 350), -20); });

console.log('경로 정규화');
const rv = X.normValhalla(F.valhallaResponse().trip, 0);
const ro = X.normOsrm(F.osrmResponse().routes[0], 0);
for (const [nm, r] of [['Valhalla', rv], ['OSRM', ro]]) {
  t(nm + ' 단계 종류', () => assert.strictEqual(r.steps.map(s => s.kind).join(), 'depart,turn,turn,turn,turn,arrive'));
  t(nm + ' 거리 단조 증가', () => r.steps.reduce((a, s) => { assert(s.at >= a); return s.at; }, 0));
  t(nm + ' 회전 각도', () => {
    const a = r.steps.map(s => s.angle == null ? null : Math.round(s.angle));
    assert(a[1] > 80 && a[1] < 100, 'B ' + a[1]); assert(a[2] < -80 && a[2] > -100, 'C ' + a[2]);
    assert(a[3] > 20 && a[3] < 60, 'D ' + a[3]); assert(a[4] > 80 && a[4] < 100, 'F ' + a[4]);
  });
  t(nm + ' 도착 방향 오른쪽', () => assert.strictEqual(r.steps[r.steps.length - 1].side, 'right'));
  t(nm + ' 총거리 ≈ 기하 길이', () => assert(Math.abs(r.distance - r.cum[r.cum.length - 1]) < 5));
}

console.log('안내 문구');
const S = rv.steps;
t('우회전 300m', () => assert.strictEqual(X.sayStep(S[1], 300), '300미터 앞에서 종로로 우회전입니다'));
t('좌회전 잠시 후', () => assert.strictEqual(X.sayStep(S[2], 80, { soon: true, target: false }), '잠시 후 좌회전입니다'));
t('완만한 우회전 = 1·2시 방향', () => assert.match(X.sayStep(S[3], 500), /^500미터 앞에서 [12]시 방향, 율곡로입니다$/));
t('도착', () => assert.strictEqual(X.sayStep(S[5], 60, { soon: true }), '잠시 후 목적지입니다. 목적지는 오른쪽에 있습니다'));
t('킬로미터 읽기', () => { assert.strictEqual(X.distWords(1000), '1킬로미터'); assert.strictEqual(X.distWords(1490), '1.5킬로미터'); assert.strictEqual(X.distWords(2010), '2킬로미터'); });
t('진입로/출구/갈림길', () => {
  assert.strictEqual(X.sayStep({ kind: 'ramp', mod: 'right', name: '경부고속도로', toward: '서울' }, 1000), '1킬로미터 앞에서 오른쪽 방향, 경부고속도로 서울 방면 진입로입니다');
  assert.strictEqual(X.sayStep({ kind: 'exit', mod: 'right', toward: '판교' }, 2000), '2킬로미터 앞에서 오른쪽 방향, 판교 방면 출구입니다');
  assert.strictEqual(X.sayStep({ kind: 'fork', mod: 'left', toward: '대전' }, 500), '500미터 앞 갈림길에서 대전 방면, 왼쪽 방향입니다');
  assert.strictEqual(X.sayStep({ kind: 'roundabout', exit: 2 }, 0, { soon: true }), '잠시 후 회전교차로에서 2번째 출구입니다');
  assert.strictEqual(X.sayStep({ kind: 'uturn', mod: 'uturn' }, 300), '300미터 앞에서 유턴입니다');
  assert.strictEqual(X.sayStep({ kind: 'turn', mod: 'sharp left', angle: -140 }, 300), '300미터 앞에서 7시 방향 급좌회전입니다');
});
t('조사', () => { assert.strictEqual(X.josa('종로', '으로/로'), '종로로'); assert.strictEqual(X.josa('강남대로', '을/를'), '강남대로를'); assert.strictEqual(X.josa('삼일대로', '으로/로'), '삼일대로로'); assert.strictEqual(X.josa('올림픽길', '으로/로'), '올림픽길로'); assert.strictEqual(X.josa('테헤란로 152', '으로/로'), '테헤란로 152로'); assert.strictEqual(X.josa('남산1호터널', '을/를'), '남산1호터널을'); });
t('아이콘 SVG', () => S.forEach(s => assert(/^<svg/.test(X.iconFor(s)))));

console.log('안내 엔진(가상 주행)');
function drive(route, { factor = 1, offAt = null, every = 1 } = {}) {
  const said = [], events = [];
  const segs = [];
  const g = new X.Guide(route, { speak: (txt) => said.push(txt), event: (n, d) => { events.push(n); if (n === 'segment') segs.push(d); }, settings: () => ({ verbosity: 'normal' }), corr: 1, destName: '테스트 목적지' });
  g.intro();
  const sim = new X.Sim(route, { onFix: () => {} });
  let tm = 0, st;
  for (let k = 0; k < 5000 && !sim.ended; k++) {
    const dt = every;
    const vt = sim.targetSpeed();
    sim.v = vt > sim.v ? Math.min(vt, sim.v + 2.2 * dt) : Math.max(vt, sim.v - 3.2 * dt);
    sim.v = Math.max(sim.v, 1.2);
    sim.d = Math.min(sim.total, sim.d + sim.v * dt);
    tm += dt * 1000;
    const pa = X.pointAt(route.coords, route.cum, sim.d);
    let p = pa.p;
    if (offAt != null && sim.d > offAt) { p = X.offsetPt(p, pa.brg + 90, 120); }
    st = g.update({ lon: p[0], lat: p[1], acc: 6, speed: sim.v, heading: pa.brg, t: 1e12 + tm });
    if (sim.d >= sim.total) sim.ended = true;
    if (events.includes('offroute')) break;
  }
  return { said, events, st, segs };
}
const run = drive(rv);
console.log('    음성:', run.said.join(' / '));
t('시작 안내', () => assert.match(run.said[0], /^테스트 목적지까지 경로 안내를 시작합니다/));
t('우회전 사전 안내(300m 부근)', () => assert(run.said.some(s => /^(2|3)\d0미터 앞에서 종로로 우회전입니다$/.test(s))));
t('같은 문장 연속 반복 없음', () => run.said.forEach((s, i) => assert(i === 0 || s !== run.said[i - 1], s)));
t('잠시 후 안내 5회(회전 4 + 목적지) + 도착', () => {
  assert.strictEqual(run.said.filter(s => s.startsWith('잠시 후')).length, 5);
  assert(run.said[run.said.length - 1].startsWith('목적지에 도착했습니다'));
});
t('도착 이벤트, 이탈 없음', () => { assert(run.events.includes('arrive')); assert(!run.events.includes('offroute')); });

t('모의 주행 ×10·×20: 위치를 더 자주 보내 한 번에 가상으로 2초까지', () => {
  const iv = f => new X.Sim(rv, { factor: f }).interval;
  assert.deepStrictEqual([1, 2, 4, 8, 10, 20, 30].map(iv), [500, 500, 500, 250, 200, 100, 80]);
  assert.strictEqual(new X.Sim(rv, { factor: 20, interval: 500 }).interval, 500, '간격을 정해 주면 그대로');
});

const off = drive(rv, { offAt: 700 });
t('경로 이탈 감지', () => { assert(off.events.includes('offroute')); assert(off.said.includes('경로를 벗어나 다시 탐색합니다')); });

const runO = drive(ro);
t('OSRM 경로도 같은 안내', () => assert.strictEqual(runO.said.filter(s => s.startsWith('잠시 후')).length, 5));

console.log('터널(GPS 끊김·약함): 경로 위 추정 주행');
// 일정한 속도로 달리며 1초마다 위치를 넣는다. gap 구간: none = 위치 없음(1초마다 tick), weak = 엉뚱한 기지국 위치(정확도 400m),
// jump = 정확하다는데 350m 튄 위치 2번 뒤 끊김, away = 실제로 다른 길로 감(정확한 위치가 경로에서 점점 멀어짐)
function tunnel(route, { from, to, mode = 'none', v = 13.9, v2 = null, walk = false } = {}) {
  const said = [], events = [], sts = [], segs = [];
  const g = new X.Guide(route, { speak: txt => said.push({ txt, s: S_, d: g.d }), event: (n, d) => { events.push(n); if (n === 'segment') segs.push(d); }, settings: () => ({ verbosity: 'normal' }), corr: 1, mode: walk ? 'walk' : 'car' });
  let S_ = 0, t = 1e12, k = 0;
  const total = route.cum[route.cum.length - 1];
  while (S_ < total - 80 && k++ < 2000) {
    const inGap = S_ >= from && S_ < to;
    const sp = inGap && v2 ? v2 : v;
    S_ += sp; t += 1000;
    const pa = X.pointAt(route.coords, route.cum, S_);
    let st;
    if (!inGap) st = g.update({ lon: pa.p[0], lat: pa.p[1], acc: 6, speed: sp, heading: pa.brg, t });
    else if (mode === 'weak') { const q = X.offsetPt(pa.p, pa.brg + 90, 700); st = g.update({ lon: q[0], lat: q[1], acc: 400, speed: null, heading: null, t }); }
    else if (mode === 'jump' && S_ - from < 2 * sp + 1) { const q = X.offsetPt(pa.p, pa.brg - 90, 350); st = g.update({ lon: q[0], lat: q[1], acc: 15, speed: sp, heading: pa.brg, t }); }
    else if (mode === 'away') { const q = X.offsetPt(pa.p, pa.brg + 90, 60 + (S_ - from) * 0.9); st = g.update({ lon: q[0], lat: q[1], acc: 8, speed: sp, heading: pa.brg + 45, t }); }
    else st = g.tick(t);
    if (st) sts.push({ s: S_, gap: inGap, ...st });
    if (events.includes('offroute')) break;
  }
  return { said, events, sts, segs };
}
const B = rv.steps[1].at;   // 종로로 우회전
const onRoute = st => X.nearestOnLine(rv.coords, st.p).d < 1;
const tn = tunnel(rv, { from: B - 500, to: B + 10 });
console.log('    터널 음성:', tn.said.map(x => `${x.txt}(실제 ${Math.round(B - x.s)}m 앞)`).join(' / '));
t('터널 안: 위치가 끊겨도 경로 위에서 계속 나아감', () => {
  const g = tn.sts.filter(x => x.gap);
  assert(g.length > 25 && g.every(x => x.est && onRoute(x)), g.length);
  g.forEach(x => assert(Math.abs(x.d - x.s) < 20, `추정 ${Math.round(x.d)} / 실제 ${Math.round(x.s)}`));
});
t('터널 바로 뒤 우회전: 300m 안내와 잠시 후 안내를 터널 안에서', () => {
  const pre = tn.said.find(x => /^\d00미터 앞에서 종로로 우회전입니다$/.test(x.txt) && x.s > B - 500);
  const soon = tn.said.find(x => /^잠시 후 우회전입니다/.test(x.txt));
  assert(pre && pre.s < B - 40 && pre.s > B - 500, pre && pre.txt);
  assert(soon && soon.s < B - 40 && B - soon.s < 220, soon && `실제 ${Math.round(B - soon.s)}m 앞`);
});
t('터널을 나와 위치가 돌아오면 바로 맞춤, 이탈 아님', () => {
  const back = tn.sts.find(x => !x.gap && x.s > B);
  assert(back && back.on && !back.est && Math.abs(back.d - back.s) < 15, back && `${Math.round(back.d)} / ${Math.round(back.s)}`);
  assert(!tn.events.includes('offroute'));
});
const tw = tunnel(rv, { from: B - 500, to: B + 10, mode: 'weak' });
t('엉뚱한 기지국 위치(정확도 400m)는 무시: 지도·차가 튀지 않음', () => {
  const g = tw.sts.filter(x => x.gap);
  assert(g.every(x => x.est && onRoute(x)), '경로 밖으로 튐');
  assert(!tw.events.includes('offroute'));
  assert(tw.said.some(x => /^잠시 후 우회전입니다/.test(x.txt) && x.s < B));
});
const tj = tunnel(rv, { from: B - 500, to: B + 10, mode: 'jump' });
t('정확하다는데 350m 튄 위치 두 번도 무시(이탈 아님)', () => { assert(!tj.events.includes('offroute')); assert(tj.sts.filter(x => x.gap).every(onRoute)); });
const Fd = rv.steps[4].at;   // 긴 직진 끝 대학로로 우회전
const soonAt = (r, at) => r.said.find(x => /^잠시 후 우회전입니다/.test(x.txt) && x.s > at - 800 && x.s < at + 50);
const slow = tunnel(rv, { from: Fd - 900, to: Fd + 10, v: 16.7, v2: 8.3 });
t('터널 안에서 느려져도(60→30km/h): 위치가 돌아오면 뒤로 바로잡음', () => {
  const back = slow.sts.find(x => !x.gap && x.s > Fd);
  assert(back && back.on && Math.abs(back.d - back.s) < 15, back && `${Math.round(back.d)} / ${Math.round(back.s)}`);
  assert(!slow.events.includes('offroute'));
  const soon = soonAt(slow, Fd);
  assert(soon && soon.s < Fd, soon && `실제 ${Math.round(Fd - soon.s)}m 앞`);
});
const fast = tunnel(rv, { from: Fd - 700, to: Fd + 10, v: 13.9, v2: 17.4 });
t('터널 안에서 빨라져도(50→63km/h): 추정이 늦은 만큼 일찍 안내해 회전 전에', () => {
  const soon = soonAt(fast, Fd);
  assert(soon && Fd - soon.s > 60, soon && `실제 ${Math.round(Fd - soon.s)}m 앞`);
  assert(!fast.events.includes('offroute'));
});
const faster = tunnel(rv, { from: Fd - 700, to: Fd + 10, v: 13.9, v2: 19.4 });
t('많이 빨라져도(50→70km/h) 회전 지점 전에는 안내', () => {
  const soon = soonAt(faster, Fd);
  assert(soon && Fd - soon.s > 20, soon && `실제 ${Math.round(Fd - soon.s)}m 앞`);
});
const slow2 = tunnel(rv, { from: Fd - 900, to: Fd - 70, v: 16.7, v2: 8.3 });
t('느려져서 일찍 말했고 GPS 가 회전 바로 앞에서 돌아오면 한 번 더', () => {
  const ss = slow2.said.filter(x => /^잠시 후 우회전입니다/.test(x.txt) && x.s > Fd - 900 && x.s < Fd);
  assert(ss.length === 2 && Fd - ss[0].s > 150 && Fd - ss[1].s < 70, ss.map(x => Math.round(Fd - x.s)).join(','));
});
const away = tunnel(rv, { from: 300, to: 2000, mode: 'away' });
t('정말 다른 길로 가면(정확한 위치가 계속 멀어짐) 이탈로 보고 다시 찾음', () => assert(away.events.includes('offroute')));
t('경로를 벗어나는 중(정확한 위치가 경로 밖)에 흐린 위치가 오면: 그쪽으로 튀지도, 경로를 따라 추정하지도 않고 그 자리', () => {
  const ev = [];
  const g = new X.Guide(rv, { speak: () => {}, event: n => ev.push(n), settings: () => ({}) });
  let t = 1e12;
  for (let d = 0; d <= 400; d += 14) { const q = X.pointAt(rv.coords, rv.cum, d); g.update({ lon: q.p[0], lat: q.p[1], acc: 6, speed: 14, heading: q.brg, t: t += 1000 }); }
  const q = X.pointAt(rv.coords, rv.cum, 414), off = X.offsetPt(q.p, q.brg + 90, 60);
  g.update({ lon: off[0], lat: off[1], acc: 8, speed: 14, heading: q.brg, t: t += 1000 });
  for (let k = 0; k < 5; k++) {
    const w = X.offsetPt(q.p, q.brg + 90, 900);
    const st = g.update({ lon: w[0], lat: w[1], acc: 400, speed: null, heading: null, t: t += 1000 });
    assert(!st.est && !st.on && X.hav(st.p, off) < 1, `${Math.round(X.hav(st.p, off))}m 옮김`);
  }
  assert.strictEqual(g.tick(t + 5000), null);
  // 다시 찾는 중에도 흐린 위치로는 옮기지 않음
  g.rerouting = true;
  const w2 = X.offsetPt(q.p, q.brg - 90, 1500);
  const sr = g.update({ lon: w2[0], lat: w2[1], acc: 900, speed: null, heading: null, t: t += 1000 });
  assert(X.hav(sr.p, off) < 1 && sr.rerouting, '다시 찾는 중 튐');
  g.rerouting = false;
  const b = X.pointAt(rv.coords, rv.cum, 520);
  const st = g.update({ lon: b.p[0], lat: b.p[1], acc: 6, speed: 14, heading: b.brg, t: t += 1000 });
  assert(st.on && !ev.includes('offroute'));
});
t('잠깐(4초) 끊겨도 그 도로는 지난 도로로 남고 실제 속도도 배움', () => {
  const r = tunnel(rv, { from: 1800, to: 1850 });
  assert(r.sts.some(x => x.gap && x.est), '추정 없음');
  const yul = r.segs.find(x => x.name === '율곡로');
  assert(yul && yul.learn && Math.abs(yul.act / yul.pred - 1) < 0.5, JSON.stringify(yul));
  assert.strictEqual(r.segs.map(x => x.name).join(), '세종대로,종로,율곡로');   // (시험은 목적지 80m 앞에서 끝나 대학로 구간은 끝나지 않음)
  assert(r.segs.every(x => x.learn));
});
t('터널을 지나 회전한 뒤 GPS 가 돌아오면: 지난 도로는 남기되 언제 넘었는지 모르는 그 구간은 배우지 않음', () => {
  const sj = tn.segs.find(x => x.name === '세종대로');
  assert(sj && !sj.learn, JSON.stringify(sj));
  assert(tn.segs.some(x => x.name === '율곡로' && x.learn), '다음 도로부터는 다시 배움');
});
t('멈춰 있다가 끊기면 추정으로 나아가지 않음', () => {
  const g = new X.Guide(rv, { speak: () => {}, event: () => {}, settings: () => ({}) });
  const p0 = X.pointAt(rv.coords, rv.cum, 200).p;
  g.update({ lon: p0[0], lat: p0[1], acc: 5, speed: 0, heading: null, t: 1e12 });
  g.update({ lon: p0[0], lat: p0[1], acc: 5, speed: 0, heading: null, t: 1e12 + 1000 });
  const st = g.tick(1e12 + 20000);
  assert(st && st.est && st.frozen && Math.abs(st.d - 200) < 5, st && st.d);
});
t('추정은 첫 회전 지점까지(그다음 안내를 앞질러 하지 않음)', () => {
  const st = slow.sts.filter(x => x.gap && x.est);
  const maxD = Math.max(...st.map(x => x.d));
  assert(maxD <= Fd + 21 && st[st.length - 1].frozen, `추정 끝 ${Math.round(maxD - Fd)}m`);
  assert(!slow.said.some(x => /목적지/.test(x.txt) && x.s < Fd), '목적지 안내를 미리 함');
});
t('추정은 4분까지(그 뒤 멈추고 GPS 를 기다림)', () => {
  const g = new X.Guide(rv, { speak: () => {}, event: () => {}, settings: () => ({}) });
  const p0 = X.pointAt(rv.coords, rv.cum, 100).p;
  g.update({ lon: p0[0], lat: p0[1], acc: 5, speed: 2.6, heading: 0, t: 1e12 });
  let st;
  for (let k = 1; k <= 300; k++) st = g.tick(1e12 + k * 1000);
  assert(st.frozen && st.d < 100 + 2.6 * 245, st.d);
});
t('도보는 추정하지 않음', () => {
  const g = new X.Guide(rv, { speak: () => {}, event: () => {}, settings: () => ({}), mode: 'walk' });
  const p0 = X.pointAt(rv.coords, rv.cum, 100).p;
  g.update({ lon: p0[0], lat: p0[1], acc: 5, speed: 1.3, heading: 0, t: 1e12 });
  assert.strictEqual(g.tick(1e12 + 5000), null);
});

console.log('개인화');
t('도착 시간 보정(기록 없음 = 1)', () => assert.strictEqual(X.etaFactor().k, 1));
t('도착 시간 보정(같은 시간대 3회)', () => {
  const ts = new Date('2026-11-24T08:10:00+09:00').getTime();
  X.store.trips = [1.3, 1.4, 1.2].map((r, i) => ({ ts: ts - (i + 1) * 86400000 * 7, pred: 1000, act: 1000 * r, dist: 9000, arrived: true }));
  const f = X.etaFactor(ts);
  assert(Math.abs(f.k - 1.3) < 1e-9 && f.n === 3 && f.band === 'am', JSON.stringify(f));
});
t('시간대 추천', () => {
  const ts = new Date('2026-11-24T08:10:00+09:00').getTime();
  X.store.trips.forEach(tr => { tr.dest = { name: '회사', lat: 37.4, lon: 127.0 }; });
  const s = X.suggestions({ lat: 37.56, lon: 126.97 }, ts);
  assert(s.length === 1 && s[0].name === '회사', JSON.stringify(s));
});
t('해 고도(서울 정오 > 20°, 자정 < 0)', () => {
  assert(X.sunAltitude(new Date('2026-11-26T12:30:00+09:00'), 37.57, 126.98) > 20);
  assert(X.sunAltitude(new Date('2026-11-26T00:30:00+09:00'), 37.57, 126.98) < 0);
});
t('주소형 검색어 판별', () => { assert(X.looksLikeAddress('테헤란로 152')); assert(!X.looksLikeAddress('서울역')); });

console.log(fails ? `\n${fails}개 실패` : '\n모두 통과');
process.exitCode = fails ? 1 : 0;

// ── 고속도로 시나리오(진입로 → 8km 직진 → 출구 → 우회전 → 도착) ──
{
  const pts = { A0: [127.000, 37.400], R: [127.000, 37.4045], M: [127.003, 37.4065], X: [127.093, 37.4065], Y: [127.0965, 37.4035], Z: [127.0965, 37.398] };
  const legs = [['A0', 'R', '국도1호선', false], ['R', 'M', '경부고속도로', true], ['M', 'X', '경부고속도로', true], ['X', 'Y', '판교IC', false], ['Y', 'Z', '판교역로', false]];
  const vr = F.valhallaResponse({ legs, pts, vtypes: [1, 18, 20, 10], noAlt: true, speed: 60 });
  vr.trip.legs[0].maneuvers[2].sign = { exit_toward_elements: [{ text: '판교' }], exit_name_elements: [{ text: '판교IC' }] };
  const hr = X.normValhalla(vr.trip, 0);
  t('고속도로 경로 단계', () => assert.strictEqual(hr.steps.map(s => s.kind).join(), 'depart,ramp,exit,turn,arrive'));
  const g = drive(hr);
  console.log('    음성:', g.said.join(' / '));
  t('진입로 안내', () => assert(g.said.some(s => /오른쪽 방향, 경부고속도로 진입로입니다$/.test(s))));
  t('긴 직진 안내', () => assert(g.said.some(s => /^경부고속도로를 따라 \d+(\.\d)?킬로미터 직진입니다$/.test(s))));
  t('출구 2km·1km·500m 단계', () => ['2킬로미터', '1킬로미터', '500미터'].forEach(k => assert(g.said.some(s => s.startsWith(k + ' 앞에서 오른쪽 방향, 판교IC 판교 방면 출구')), k)));
  t('도착', () => assert(g.events.includes('arrive')));
  console.log(fails ? `\n${fails}개 실패` : '\n고속도로 시나리오 통과');
  process.exitCode = fails ? 1 : 0;
}

// ── 운전하기 쉬운 길 추천 · 도로별 학습 ──
{
  console.log('운전 쉬운 길 · 도로별 학습');
  const ez = X.routeEase(rv);
  t('난이도: 회전 4번(좌회전 1), 작은 길 0%', () => { assert.strictEqual(ez.turns, 4); assert.strictEqual(ez.left, 1); assert.strictEqual(ez.smallShare, 0); assert(Math.abs(ez.score - 4.2) < 1e-9, ez.score); });
  const mk = (id, dur, turns, lefts, dist = 9000) => {
    const steps = [{ kind: 'depart', voice: false, dur: 0, len: 0, name: '출발로' }];
    for (let i = 0; i < turns; i++) steps.push({ kind: 'turn', mod: i < lefts ? 'left' : 'right', angle: i < lefts ? -90 : 90, voice: true, dur: dur / turns, len: dist / turns, name: '도로' + i });
    steps.push({ kind: 'arrive', voice: true, dur: 0, len: 0 });
    return { id, distance: dist + id.length * 300, duration: dur, stepDur: dur, steps };
  };
  X.store.roads = {}; X.store.trips = [];
  const ts = new Date('2026-11-24T14:00:00+09:00').getTime();
  let r = X.rankRoutes([mk('fast', 1200, 8, 3), mk('easy-route', 1500, 3, 0)], { ts });
  t('5분 늦지만 쉬운 길 → 쉬운 길 추천', () => { assert.strictEqual(r.routes[0].id, 'easy-route'); assert.strictEqual(r.info.why, 'easy'); assert.strictEqual(r.routes[0].tags.join(), 'rec,easy'); assert.strictEqual(r.routes[1].tags.join(), 'fast'); });
  r = X.rankRoutes([mk('fast', 1200, 8, 3), mk('easy-route', 2100, 3, 0)], { ts });
  t('15분 늦으면 빠른 길 추천', () => { assert.strictEqual(r.routes[0].id, 'fast'); assert.strictEqual(r.info.why, 'fast'); assert(r.info.slowerMin >= 10); });
  r = X.rankRoutes([mk('fast', 1200, 8, 3), mk('easy-route', 1500, 3, 0)], { ts, easyMin: 5 });
  t('기준 5분이면 빠른 길', () => assert.strictEqual(r.routes[0].id, 'fast'));
  r = X.rankRoutes([mk('fast', 1200, 8, 3), mk('easy-route', 1500, 3, 0)], { ts, easyPrefer: false });
  t('쉬운 길 우선을 끄면 빠른 길', () => assert.strictEqual(r.routes[0].id, 'fast'));
  r = X.rankRoutes([mk('fast', 1200, 4, 1), mk('easy-route', 1260, 4, 0)], { ts });
  t('차이가 작으면(좌회전 1번) 그대로 빠른 길', () => assert.strictEqual(r.routes[0].id, 'fast'));

  // v1.5 제보: 29분·11km(골목·회전 많음) 대신 33분·25km(유료·고속도로)를 '추천·운전 쉬움'으로 냈다
  const mkr = (id, dur, turns, lefts, dist, extra = {}) => Object.assign(mk(id, dur, turns, lefts, dist), { distance: dist }, extra);
  const city = () => mkr('city', 1740, 14, 6, 11000);
  const tollway = () => mkr('tollway', 1980, 4, 1, 25000, { hasToll: true, hasHwy: true });
  r = X.rankRoutes([city(), tollway()], { ts });
  const tw = r.routes.find(x => x.id === 'tollway');
  t('2배 넘게 먼 유료 길은 쉬운 길로 추천하지 않음', () => { assert.strictEqual(r.routes[0].id, 'city'); assert.strictEqual(r.info.why, 'fast'); assert.strictEqual(r.routes[0].tags.join(), 'rec,fast'); assert(tw && !tw.tags.includes('easy') && !tw.tags.includes('rec'), tw && tw.tags.join()); });
  t('뺀 이유: 거리·유료도로', () => { assert.strictEqual(r.info.reject.route.id, 'tollway'); assert.strictEqual(r.info.reject.reasons.join(), 'dist,toll'); assert.strictEqual(r.info.easiest, null); });
  t('이유 문구', () => assert.strictEqual(X.recLine(r.info), '회전이 적은 다른 길은 거리가 14km 더 멀고 유료도로를 지나 운전하기 쉬운 길로 추천하지 않습니다.'));
  r = X.rankRoutes([city(), tollway(), mkr('arterial', 1980, 5, 0, 12500)], { ts });
  t('조건에 맞는 12.5km 큰길은 쉬운 길로 추천', () => { assert.strictEqual(r.routes[0].id, 'arterial'); assert.strictEqual(r.info.why, 'easy'); assert.strictEqual(r.routes[0].tags.join(), 'rec,easy'); assert.strictEqual(r.routes.find(x => x.id === 'city').tags.join(), 'fast'); assert.strictEqual(r.routes.find(x => x.id === 'tollway').tags.join(), ''); });
  t('추천 문구(시간·거리 차이)', () => assert.strictEqual(X.recLine(r.info), '가장 빠른 길보다 약 4분 늦고 1.5km 더 멀지만 회전이 9번 적고 큰길 위주라 이 길을 추천합니다 (기준 10분).'));
  t('추천 문구 — 맨 위가 우선 경로(v5.9)면 ‘이 길’ 대신', () => assert.strictEqual(X.recLine(r.info, true), '우선 경로 아래 길은 가장 빠른 길보다 약 4분 늦고 1.5km 더 멀지만 회전이 9번 적고 큰길 위주라 추천합니다 (기준 10분).'));
  r = X.rankRoutes([city(), mkr('toll-short', 1900, 4, 0, 11800, { hasToll: true })], { ts });
  t('거리가 비슷해도 없던 통행료가 생기면 추천하지 않음', () => { assert.strictEqual(r.routes[0].id, 'city'); assert.strictEqual(r.info.reject.reasons.join(), 'toll'); });
  r = X.rankRoutes([Object.assign(city(), { hasToll: true }), mkr('toll-short', 1900, 4, 0, 11800, { hasToll: true })], { ts });
  t('빠른 길도 유료면 유료 쉬운 길도 괜찮음', () => assert.strictEqual(r.routes[0].id, 'toll-short'));
  t('거리 조건: 25% 또는 1.5km', () => {
    const f = { distance: 4000 };
    assert.strictEqual(X.easyFit({ distance: 5500 }, f).join(), '');
    assert.strictEqual(X.easyFit({ distance: 5600 }, f).join(), 'dist');
    assert.strictEqual(X.easyFit({ distance: 50000 }, { distance: 40000 }).join(), '');
    assert.strictEqual(X.easyFit({ distance: 50100 }, { distance: 40000 }).join(), 'dist');
  });
  // 짧은 길: 10분 길에 7분 더 걸리는 길은 기준(10분) 안이어도 추천하지 않음(빠른 길 시간의 40%, 최소 3분)
  r = X.rankRoutes([mkr('s-fast', 600, 10, 4, 4000), mkr('s-easy', 1020, 3, 0, 4500)], { ts });
  t('짧은 길에서 7분 늦는 쉬운 길은 추천 안 함', () => { assert.strictEqual(r.routes[0].id, 's-fast'); assert.strictEqual(r.info.limit, 4); assert.strictEqual(r.routes[1].tags.join(), 'easy'); assert.strictEqual(X.recLine(r.info), '운전하기 쉬운 길은 7분 더 걸려(짧은 길 기준 4분 이상) 빠른 길을 추천합니다.'); });
  r = X.rankRoutes([mkr('s-fast', 600, 10, 4, 4000), mkr('s-easy', 720, 3, 0, 4500)], { ts });
  t('짧은 길에서 2분 늦는 쉬운 길은 추천', () => assert.strictEqual(r.routes[0].id, 's-easy'));
  r = X.rankRoutes([city(), tollway()], { ts, easyPrefer: false });
  t('쉬운 길 우선을 끄면 이유 문구 없음', () => assert.strictEqual(X.recLine(r.info), ''));

  // 도로별 학습: '도로0'이 이 시간대에 늘 2배 걸린다고 배우면, 그 도로를 많이 쓰는 경로가 느려진다
  X.learnRoad('도로0', 'day', 3.0, ts); X.learnRoad('도로0', 'day', 3.0, ts);
  t('도로별 비율 학습(2회 이상부터 사용)', () => assert(Math.abs(X.roadFactor('도로0', 'day') - 3.0) < 1e-9));
  const a = mk('a', 1200, 2, 0), b = mk('bb', 1300, 2, 0);
  b.steps.forEach(s => { if (s.name === '도로0') s.name = '다른길'; });
  r = X.rankRoutes([a, b], { ts });
  t('막히는 도로를 피하는 경로가 더 빨라짐', () => { assert.strictEqual(r.info.fastest.id, 'bb'); assert(r.routes.find(x => x.id === 'a').p.learnedShare > 0.4); });
  X.store.roads = {};

  // 안내 중 구간 통과 기록(도로명·실제 시간·예상 시간)
  const seg = drive(rv).segs;
  t('구간 기록: 300m 이상 이름 있는 도로 4곳', () => assert.strictEqual(seg.map(x => x.name).join(), '세종대로,종로,율곡로,대학로'));
  t('구간 기록: 실제/예상 비율이 그럴듯함', () => seg.forEach(x => assert(x.act / x.pred > 0.5 && x.act / x.pred < 2, x.name + ' ' + (x.act / x.pred).toFixed(2))));
  console.log(fails ? `\n${fails}개 실패` : '\n쉬운 길·학습 통과');
  process.exitCode = fails ? 1 : 0;
}

// ── 단속 카메라 ──
{
  console.log('단속 카메라');
  const P = F.P;
  const raw = [ // [위도, 경도, 종류, 제한속도, 보호구역, 구간길이m]
    [37.5690, P.A[0] + 0.00009, 2, 50, 0, 0],        // 세종대로 북쪽 방향 오른쪽 8m → 포함
    [37.5700, P.A[0] - 0.00023, 2, 50, 0, 0],        // 왼쪽 20m(반대 차로) → 제외
    [P.C[1] - 0.00004, P.C[0] + 0.00004, 1, 0, 0, 0], // 종로·삼일대로 교차로 신호 카메라 → 포함
    [P.E[1] - 0.00007, 126.9870, 5, 60, 0, 1000],     // 율곡로 동쪽 방향 오른쪽(남쪽) 구간 시작
    [P.E[1] - 0.00007, 126.9980, 6, 60, 0, 1000],     // 구간 끝
    [37.5730, P.G[0] - 0.00008, 2, 30, 2, 0],         // 대학로 남쪽 방향 오른쪽(서쪽) 어린이 보호구역
  ].sort((a, b) => a[0] - b[0]);
  const flat = []; let pl = 0, po = 0;
  for (const [la, lo, ty, lim, z, sl] of raw) { const a = Math.round(la * 1e5), b = Math.round(lo * 1e5); flat.push(a - pl, b - po, ty, lim, z, sl); pl = a; po = b; }
  X.CamDB.decode({ date: 'test', d: flat });
  const cams = X.camsForRoute(rv);
  t('오른쪽 카메라만 경로에 붙음(반대 차로 제외)', () => assert.strictEqual(cams.map(c => c.t).join(), '2,1,5,6,2'));
  t('구간단속 시작·끝 짝짓기', () => { const s = cams.find(c => c.t === 5); assert(s.endD - s.d > 900 && s.endD - s.d < 1100, s.endD - s.d); });
  t('신호 카메라 끄기', () => assert.strictEqual(X.camsForRoute(rv, { signal: false }).map(c => c.t).join(), '2,5,6,2'));
  t('문구', () => {
    assert.strictEqual(X.camPhrase({ t: 2, lim: 60, zone: 0 }, 300), '300미터 앞 과속 단속 카메라입니다. 제한속도 60킬로미터입니다');
    assert.strictEqual(X.camPhrase({ t: 2, lim: 30, zone: 2 }, 300), '어린이 보호구역, 300미터 앞 과속 단속 카메라입니다. 제한속도 30킬로미터입니다');
    assert.strictEqual(X.camPhrase({ t: 1, lim: 0, zone: 0 }, 300), '300미터 앞 신호 단속 카메라입니다');
  });
  // 가상 주행: 안내 엔진 + 카메라 안내
  const said = [];
  const g = new X.Guide(rv, { speak: () => {}, event: () => {}, settings: () => ({ verbosity: 'normal' }) });
  const cg = new X.CamGuide(cams, { speak: txt => said.push(txt), settings: () => ({ camVoice: true, overWarn: true }) });
  const sim = new X.Sim(rv, { onFix: () => {} });
  let tm = 1e12, overSeen = false, secSeen = null;
  while (!sim.ended) {
    const vt = sim.targetSpeed(); sim.v = vt > sim.v ? Math.min(vt, sim.v + 2.2) : Math.max(vt, sim.v - 3.2); sim.v = Math.max(sim.v, 1.2);
    sim.d = Math.min(sim.total, sim.d + sim.v); tm += 1000;
    const pa = X.pointAt(rv.coords, rv.cum, sim.d);
    const st = g.update({ lon: pa.p[0], lat: pa.p[1], acc: 6, speed: sim.v, heading: pa.brg, t: tm });
    const cs = cg.update(st.d, sim.v, tm);
    if (cs.over) overSeen = true;
    if (cs.sec && cs.sec.avg) secSeen = cs.sec;
    if (sim.d >= sim.total) sim.ended = true;
  }
  console.log('    음성:', said.join(' / '));
  t('과속 카메라 사전 안내', () => assert(said.includes('300미터 앞 과속 단속 카메라입니다. 제한속도 50킬로미터입니다') || said.some(s => /^\d+미터 앞 과속 단속 카메라입니다\. 제한속도 50킬로미터입니다$/.test(s))));
  t('구간단속 시작·끝 안내', () => { assert(said.some(s => s.includes('구간단속 시작입니다. 제한속도 60킬로미터, 구간 길이'))); assert(said.some(s => s.startsWith('구간단속이 끝났습니다'))); });
  t('구간 평균 속도 계산', () => assert(secSeen && secSeen.avg > 10 && secSeen.avg < 80, JSON.stringify(secSeen)));
  t('어린이 보호구역 안내', () => assert(said.some(s => s.startsWith('어린이 보호구역, '))));
  t('제한속도 초과 경고(54km/h로 50 구간 통과)', () => { assert(overSeen); assert(said.includes('제한속도를 넘었습니다. 속도를 줄이세요')); });
  t('추정 위치(터널)로는 속도 경고·구간 평균을 하지 않고, 구간단속 끝도 실제 위치로 지난 뒤에 알림', () => {
    const s5 = cams.find(c => c.t === 5), out = [];
    const cg2 = new X.CamGuide(cams, { speak: txt => out.push(txt), settings: () => ({ camVoice: true, overWarn: true }) });
    let tm2 = 1e12, cs;
    for (let d = s5.d - 400; d < s5.d + 200; d += 15) cg2.update(d, 15, tm2 += 1000);          // 시속 54km(제한 60)
    for (let d = s5.d + 200; d < s5.endD + 100; d += 25) cs = cg2.update(d, 25, tm2 += 1000, true);   // 구간 안 터널: 시속 90km 로 추정
    assert(!cs.over && cs.sec && cs.sec.avg == null && cs.sec.left === 0, JSON.stringify(cs));
    assert(!out.some(x => /넘었습니다|끝났습니다/.test(x)), out.join(' / '));
    cg2.update(s5.endD + 120, 15, tm2 += 1000);   // GPS 가 돌아와 실제로 구간 끝을 지남
    assert(out.some(x => x.startsWith('구간단속이 끝났습니다')), out.join(' / '));
  });
  console.log(fails ? `\n${fails}개 실패` : '\n카메라 통과');
  process.exitCode = fails ? 1 : 0;
}

// ── 검색어 줄이기 · 브이월드 응답 읽기 ──
{
  console.log('검색어 줄이기 · 브이월드');
  const qs = q => X.queryVariants(q).map(v => v.q + (v.kind === 'same' ? '' : ':' + v.kind)).join(' | ');
  t('붙여 쓴 아파트 이름', () => assert.strictEqual(qs('가온누리타운2차아파트'), '가온누리타운2차아파트 | 가온누리타운2차:name | 가온누리타운 2차:name | 누리타운 2차:short | 누리타운:core'));
  t('번지까지 쓴 주소 → 길 이름', () => assert.strictEqual(qs('서울 가상구 가온로3가길 7'), '서울 가상구 가온로3가길 7 | 서울 가상구 가온로3가길:street'));
  t('지번 주소 → 동', () => assert.strictEqual(qs('가온동 170'), '가온동 170 | 가온동:street'));
  t('짧은 이름은 그대로', () => { assert.strictEqual(qs('서울역'), '서울역'); assert.strictEqual(qs('래미안 1단지'), '래미안 1단지'); assert.strictEqual(qs('가상구청'), '가상구청'); });
  t('띄어 쓴 한글 이름 → 붙여 쓰기 → 첫 낱말(근처)', () => { assert.strictEqual(qs('가온포구 종합어시장'), '가온포구 종합어시장 | 가온포구종합어시장:joined | 가온포구:core'); assert.strictEqual(qs('가온포구 종합 어시장'), '가온포구 종합 어시장 | 가온포구종합어시장:joined | 가온포구:core'); });
  t('숫자·영문이 섞이면 붙이지 않음', () => { assert.strictEqual(qs('래미안 1단지'), '래미안 1단지'); assert.strictEqual(qs('CGV 가상점'), 'CGV 가상점'); });
  t('앞 낱말이 긴 이름은 붙여 쓰기 먼저', () => assert.strictEqual(qs('가온누리타워 전망대'), '가온누리타워 전망대 | 가온누리타워전망대:joined | 누리타워 전망대:short | 누리타워:core | 가온누리타워:core'));
  t('주소 끝 줄이기', () => { assert.strictEqual(X.tailAddr('서울특별시 가상구 가온로3가길 7'), '가온로3가길 7'); assert.strictEqual(X.tailAddr('서울특별시 가상구 가온동 170'), '가온동 170'); assert.strictEqual(X.tailAddr('경기도 과천시 경마공원대로 107'), '경마공원대로 107'); assert.strictEqual(X.tailAddr('서울특별시 중구 세종대로 110-1'), '세종대로 110-1'); });
  const place = X.vwItem({ title: '가온2차누리타운', category: '주거시설 > 아파트', address: { road: '서울특별시 가상구 가온로3가길 7', parcel: '서울특별시 가상구 가온동 170' }, point: { x: '126.9901', y: '37.5601' } }, 'place');
  t('장소 결과', () => { assert.strictEqual(place.name, '가온2차누리타운'); assert.strictEqual(place.addr, '서울특별시 가상구 가온로3가길 7'); assert.strictEqual(place.cat, '아파트'); assert(Math.abs(place.lat - 37.5601) < 1e-9 && Math.abs(place.lon - 126.9901) < 1e-9); });
  const road = X.vwItem({ address: { road: '서울특별시 가상구 가온로3가길 7', parcel: '서울특별시 가상구 가온동 170', bldnm: '' }, point: { x: 126.9901, y: 37.5601 } }, 'road');
  t('주소 결과(건물 이름 없음)', () => { assert.strictEqual(road.name, '가온로3가길 7'); assert.strictEqual(road.cat, '주소'); });
  t('좌표 없는 결과는 버림', () => { assert.strictEqual(X.vwItem({ title: 'x', point: { x: '', y: '' } }, 'place'), null); assert.strictEqual(X.vwItem({ title: 'x' }, 'place'), null); });
  t('이름 비교용 정리', () => assert.strictEqual(X.normName('가온 누리타운 아파트'), '가온누리타운'));
  console.log(fails ? `\n${fails}개 실패` : '\n검색어·브이월드 통과');
  process.exitCode = fails ? 1 : 0;
}

// ── 내 장소 이름·메모로 찾기 ──
{
  console.log('내 장소 찾기');
  const p = X.cleanPlace({ name: '주차한 곳', addr: '서울 종로구 율곡로 57', lat: 37.575, lon: 126.99, memo: '  지하 2층 B-37  ' });
  t('메모 저장(앞뒤 공백 제거)', () => assert.strictEqual(p.memo, '지하 2층 B-37'));
  t('메모 없으면 필드 없음', () => assert(!('memo' in X.cleanPlace({ name: 'a', lat: 1, lon: 2, memo: '   ' }))));
  t('이름 일부', () => assert(X.matchPlace(p, '주차')));
  t('띄어쓰기 무시', () => { assert(X.matchPlace(p, '주차한곳')); assert(X.matchPlace({ name: '우리아파트' }, '우리 아파트')); });
  t('메모로', () => { assert(X.matchPlace(p, 'b-37')); assert(X.matchPlace(p, '지하 2층')); });
  t('낱말 순서 무관', () => assert(X.matchPlace(p, '곳 주차한')));
  t('주소로', () => assert(X.matchPlace(p, '율곡로')));
  t('집·회사 이름표로', () => assert(X.matchPlace({ label: '집', name: '우리 아파트' }, '집')));
  t('안 맞는 말', () => assert(!X.matchPlace(p, '회사')));
  X.store.home = X.cleanPlace({ name: '우리 아파트', lat: 37.47, lon: 126.93 });
  X.store.favs = [p];
  t('같은 자리의 저장된 장소 찾기', () => { assert.strictEqual(X.savedAt({ lat: 37.575, lon: 126.99 }).kind, 'fav'); assert.strictEqual(X.savedAt({ lat: 37.47, lon: 126.93 }).kind, 'home'); assert.strictEqual(X.savedAt({ lat: 1, lon: 1 }), null); });
  X.store.home = null; X.store.favs = [];
  console.log(fails ? `\n${fails}개 실패` : '\n내 장소 찾기 통과');
  process.exitCode = fails ? 1 : 0;
}

// ── 도보 ──
{
  console.log('도보');
  const wr = X.normValhalla(F.walkResponse().trip, 0);
  wr.mode = 'walk';
  t('계단 단계(Valhalla 40) 읽기', () => { const k = wr.steps.map(s => s.kind).join(); assert.strictEqual(k, 'depart,turn,turn,turn,steps,continue,turn,arrive'); assert(wr.steps.find(s => s.kind === 'steps').voice); });
  t('계단·엘리베이터·건물 문구', () => {
    assert.strictEqual(X.sayStep({ kind: 'steps' }, 100), '100미터 앞 계단입니다');
    assert.strictEqual(X.sayStep({ kind: 'steps' }, 20, { soon: true }), '잠시 후 계단입니다');
    assert.strictEqual(X.sayStep({ kind: 'elevator' }, 50), '50미터 앞 엘리베이터입니다');
    assert.strictEqual(X.sayStep({ kind: 'building', mod: 'exit' }, 20, { soon: true }), '잠시 후 건물 밖으로 나갑니다');
    assert.strictEqual(X.showStep({ kind: 'steps' }).title, '계단');
    assert(/^<svg/.test(X.iconFor({ kind: 'steps' })));
  });
  t('걷는 시간(시속 4.5km)', () => assert(Math.abs(wr.distance / wr.duration * 3.6 - 4.5) < 0.05, wr.distance / wr.duration * 3.6));
  const wk = drive(wr);
  console.log('    음성:', wk.said.join(' / '));
  t('도보 시작 안내', () => assert.match(wk.said[0], /^테스트 목적지까지 도보 안내를 시작합니다\. 3\.\d킬로미터, 걸어서 약 \d+분 걸립니다$/));
  t('100m 앞 + 잠시 후(300m·1km 단계 없음)', () => {
    assert(wk.said.some(s => s === '100미터 앞에서 종로로 우회전입니다'), '종로 100m');
    assert(wk.said.filter(s => s.startsWith('잠시 후')).length >= 5);
    assert(!wk.said.some(s => /^(300미터|1킬로미터|2킬로미터)/.test(s)));
  });
  t('계단 안내', () => { assert(wk.said.includes('100미터 앞 계단입니다')); assert(wk.said.includes('잠시 후 계단입니다')); });
  t('긴 직진(400m 넘게)', () => { assert(wk.said.includes('세종대로를 따라 600미터 직진입니다')); assert(wk.said.includes('1.3킬로미터 직진입니다')); });
  t('도착은 목적지 가까이에서', () => { assert(wk.events.includes('arrive')); assert(wk.st.rem < 15, wk.st.rem); assert(!wk.events.includes('offroute')); });
  const wo = drive(wr, { offAt: 700 });
  t('도보 경로 이탈(조금 더 기다렸다가)', () => assert(wo.events.includes('offroute')));

  // ── v5.2 도보: 경로 곁은 이탈로 보지 않음, 떨어져 시작하는 경로, 거꾸로 걷기, 거듭 다시 찾기 ──
  // 걷기 시나리오: path(k) → { p, acc, v, hd } 를 1초마다 넣는다(k = 초). 거리는 경로 선까지(수선)
  const walkRun = (route, n, path, o = {}) => {
    const said = [], events = [], sts = [];
    const g = new X.Guide(route, { speak: txt => said.push(txt), event: e => events.push(e), settings: () => ({ verbosity: 'normal' }), mode: 'walk', destName: '목적지', ...o });
    g.intro();
    let offAt = null;
    for (let k = 0; k < n; k++) {
      const f = path(k);
      if (!f) break;
      const st = g.update({ lon: f.p[0], lat: f.p[1], acc: f.acc || 8, speed: f.v == null ? 1.3 : f.v, heading: f.hd == null ? null : f.hd, t: 1e12 + k * 1000 });
      sts.push({ k, ...st, raw: f.p });
      if (offAt == null && events.includes('offroute')) offAt = k;
      if (events.includes('arrive') || (o.stopOff !== false && offAt != null)) break;
    }
    return { g, said, events, sts, offAt };
  };
  const along = (d, side = 0) => { const pa = X.pointAt(wr.coords, wr.cum, d); return { p: side ? X.offsetPt(pa.p, pa.brg + 90, side) : pa.p, brg: pa.brg }; };
  const toRoute = p => X.nearestOnLine(wr.coords, p, 0, wr.coords.length - 1, wr.cum).d;
  // 경로 왼쪽 35m 나란한 길(하천 산책로처럼)을 처음부터 걷는다
  const par = walkRun(wr, 480, k => { const a = along(5 + k * 1.3, -35); return { p: a.p, hd: a.brg }; });
  t('나란한 길(35m 옆): 이탈·다시 찾기 없음', () => assert(!par.events.includes('offroute'), par.events.join()));
  t('나란한 길: 경로 곁(near) — 흐린 화살표 아님·점선·진행 위치는 경로 위', () => {
    const late = par.sts.filter(s => s.k > 20);
    assert(late.every(s => s.near && !s.on), '경로 곁이 아닌 때가 있음');
    assert(late.every(s => s.link && s.link.length === 2), '점선 없음');
    const s = par.sts[300];
    assert(Math.abs(s.d - (5 + 300 * 1.3)) < 25, '진행 위치 ' + Math.round(s.d));
  });
  t('나란한 길: 회전 안내는 그대로(100m 앞 종로 우회전)', () => assert(par.said.includes('100미터 앞에서 종로로 우회전입니다'), par.said.join(' / ')));
  t('처음 경로가 떨어져 있으면 한 번 알림', () => assert.strictEqual(par.said.filter(s => /^경로가 40미터 떨어져 있습니다\. 점선을 따라 가세요$/.test(s)).length, 1, par.said.join(' / ')));
  // 경로가 45m 떨어져 시작(다시 찾은 경로가 걷는 길 옆 큰길에서 시작) → 경로 쪽으로 걸어가 닿은 뒤 경로대로
  const start = X.offsetPt(wr.coords[0], 270, 45);
  const join = walkRun(wr, 200, k => {
    if (k < 30) { const f = Math.min(1, k * 1.3 / 45); return { p: [start[0] + (wr.coords[0][0] - start[0]) * f, start[1] + (wr.coords[0][1] - start[1]) * f], hd: 90 }; }
    const a = along((k - 30) * 1.3); return { p: a.p, hd: a.brg };
  }, { rerouted: true });
  t('떨어져 시작하는 경로: 다가가는 동안 이탈 없음·점선, 닿으면 경로대로', () => {
    assert(!join.events.includes('offroute'), join.events.join());
    assert(join.sts[0].near && join.sts[0].join && join.sts[0].link, '처음: 경로 곁·점선');
    const on = join.sts.find(s => s.on);
    assert(on && on.k < 32, '닿은 때 ' + (on && on.k));
    assert(join.sts.filter(s => s.k > 40).every(s => s.on && !s.link && !s.join), '닿은 뒤에도 점선');
  });
  t('다시 찾은 경로: ‘새 경로로 안내합니다’ 다음 떨어진 거리', () => { assert.strictEqual(join.said[0], '새 경로로 안내합니다'); assert(join.said.includes('경로가 50미터 떨어져 있습니다. 점선을 따라 가세요'), join.said.join(' / ')); });
  // 경로 위 300m 에서 옆(서쪽)으로 걸어 나감 → 이탈(예전보다 몇 초만 늦게)
  const side = walkRun(wr, 300, k => {
    if (k <= 230 / 1.3) { const a = along(70 + k * 1.3); return { p: a.p, hd: a.brg }; }
    const base = along(70 + 230), s = (k - 230 / 1.3) * 1.3;
    return { p: X.offsetPt(base.p, 270, s), hd: 270 };
  });
  t('옆길로 걸어 나가면 이탈(경로에서 45m 안에서)', () => {
    assert(side.offAt != null, '이탈 없음');
    const d = toRoute(side.sts[side.sts.length - 1].raw);
    assert(d > 25 && d < 45, '이탈 때 경로까지 ' + Math.round(d));
    assert(side.said.includes('경로를 벗어나 다시 탐색합니다'));
  });
  // 경로를 400m 가다가 돌아서 경로를 따라 되돌아감 → 거꾸로 걷기로 이탈
  const back = walkRun(wr, 600, k => {
    const fwd = 400 / 1.3;
    if (k <= fwd) { const a = along(k * 1.3); return { p: a.p, hd: a.brg }; }
    const a = along(400 - (k - fwd) * 1.3); return { p: a.p, hd: (a.brg + 180) % 360 };
  });
  t('경로를 거꾸로 걸으면 이탈(40m 넘게 되돌아온 뒤)', () => {
    assert(back.offAt != null, '이탈 없음');
    const walkedBack = (back.offAt - 400 / 1.3) * 1.3;
    assert(walkedBack > 40 && walkedBack < 60, '되돌아온 거리 ' + Math.round(walkedBack));
  });
  // 서 있는데 GPS 가 35m 옆으로 흘러 머묾(정확도 15m) → 다시 찾지 않음
  const drift = walkRun(wr, 120, k => {
    if (k < 100) { const a = along(Math.min(200, k * 1.3)); return { p: a.p, hd: a.brg, v: k * 1.3 < 200 ? 1.3 : 0 }; }
    const a = along(200, -35); return { p: a.p, acc: 15, v: 0 };
  });
  t('서 있는데 위치가 35m 옆으로 흐름: 다시 찾지 않음', () => assert(!drift.events.includes('offroute'), drift.events.join()));
  // 나란한 길 + 흔들리는 GPS(±6m, 시드 고정)
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const noisy = walkRun(wr, 300, k => { const a = along(5 + k * 1.3, -30 + rnd() * 12); return { p: X.offsetPt(a.p, a.brg, rnd() * 8), hd: a.brg, acc: 10 }; });
  t('흔들리는 GPS 로 나란한 길(30m±6m): 다시 찾지 않음', () => assert(!noisy.events.includes('offroute'), noisy.events.join()));
  // 앞서 다시 찾은 경로에 닿지 못하고 또 벗어남(rrMiss 2) → 36초 뒤에야, 말없이
  const miss = walkRun(wr, 120, k => { const a = along(0); return { p: X.offsetPt(a.p, 270, 30 + k * 1.3), hd: 270 }; }, { rerouted: true, lastReroute: 1e12, rrMiss: 2 });
  t('거듭 닿지 못한 경로: 더 오래 기다리고(12초 × 3) 이탈 말 없이', () => {
    assert(miss.offAt != null && miss.offAt >= 36, '이탈 때 ' + miss.offAt);
    assert(!miss.said.includes('경로를 벗어나 다시 탐색합니다'), miss.said.join(' / '));
  });
  const quiet = walkRun(wr, 3, k => ({ p: along(k).p }), { rerouted: false, quiet: true });
  t('같은 곳에서 시작하는 경로로 다시 찾음: 말없이', () => assert.strictEqual(quiet.said.length, 0, quiet.said.join(' / ')));
  // 돌아서라는 말: 거꾸로 걷다가 다시 찾은 경로(처음 방향 북쪽)인데 걷던 방향이 남쪽이면
  const turn = walkRun(wr, 3, k => ({ p: along(k).p, hd: 180 }), { rerouted: true, hd0: 180 });
  const turn2 = walkRun(wr, 3, k => ({ p: along(k).p, hd: 0 }), { rerouted: true, hd0: 10 });
  t('다시 찾은 경로가 걷던 방향과 반대로 시작: ‘뒤로 돌아 반대 방향으로 가세요’', () => {
    assert(turn.said.includes('뒤로 돌아 반대 방향으로 가세요'), turn.said.join(' / '));
    assert(!turn2.said.includes('뒤로 돌아 반대 방향으로 가세요'), turn2.said.join(' / '));
  });
  // 경로 왼쪽 35m 길로 경로 끝 옆을 지나감(진행 위치는 끝) → 도착 아님. 그 뒤 목적지 쪽으로 다가가면 도착
  const endP = wr.coords[wr.coords.length - 1], total = wr.cum[wr.cum.length - 1];
  const endB = X.pointAt(wr.coords, wr.cum, total - 1).brg, side0 = X.offsetPt(endP, endB - 90, 35);
  let ph2 = null;
  const arr = walkRun(wr, 400, k => {
    const d = total - 200 + k * 1.3;
    if (d < total + 25) { const a = along(Math.min(d, total), -35); return { p: d <= total ? a.p : X.offsetPt(side0, endB, d - total), hd: endB }; }
    if (ph2 == null) ph2 = k;
    const from = X.offsetPt(side0, endB, 25), f = Math.min(1, (k - ph2) * 1.3 / X.hav(from, endP));
    return { p: [from[0] + (endP[0] - from[0]) * f, from[1] + (endP[1] - from[1]) * f], hd: endB + 135 };
  }, { rerouted: true });
  t('경로 곁 길로 경로 끝 옆을 지나가면 도착 아님, 목적지로 다가가면 도착', () => {
    assert(arr.events.includes('arrive'), arr.events.join());
    const last = arr.sts[arr.sts.length - 1];
    assert(ph2 != null && last.k > ph2, '경로 끝 옆에서 도착 ' + last.k);
    assert(X.hav(last.raw, endP) < 27, '도착 때 목적지까지 ' + Math.round(X.hav(last.raw, endP)));
  });
  t('거리 추세(최소제곱)', () => {
    assert.strictEqual(X.distTrend([[0, 1], [1000, 2], [2000, 3]]), null);
    assert(Math.abs(X.distTrend([0, 1, 2, 3, 4, 5].map(s => [s * 1000, 10 + 1.3 * s])) - 1.3) < 1e-9);
    assert(Math.abs(X.distTrend([0, 1, 2, 3, 4, 5].map(s => [s * 1000, 30]))) < 1e-9);
  });
  // 차량 기록은 도보 시간에 쓰지 않고, 도보 기록은 차량 보정에 쓰지 않는다
  const ts0 = new Date('2026-11-24T14:00:00+09:00').getTime();
  X.store.trips = [1, 2, 3].map(i => ({ ts: ts0 - i * 86400000, pred: 1000, act: 1500, dist: 5000, rr: 0, arrived: true }));
  t('도보 경로는 차량 보정 없이', () => { const p = X.personalize(wr, ts0); assert.strictEqual(p.dur, wr.duration); assert.strictEqual(p.factors, null); });
  X.store.trips = [1, 2, 3].map(i => ({ ts: ts0 - i * 86400000, pred: 1000, act: 1500, dist: 5000, rr: 0, arrived: true, mode: 'walk' }));
  t('도보 기록은 차량 보정에 안 씀', () => assert.strictEqual(X.etaFactor(ts0).k, 1));
  X.store.trips = [];
  console.log(fails ? `\n${fails}개 실패` : '\n도보 통과');
  process.exitCode = fails ? 1 : 0;
}

// ── 차선 안내(v5.3): Valhalla turn_lanes · OSRM lanes → 쓸 차로, 음성, 그림 ──
{
  console.log('\n차선 안내');
  // 실제 서울 응답에서 본 모양: 아차산로 좌회전 264*8|2|2|66, 퇴계로 우회전 8|8|8|2|2|2|64*64
  const LEFT = [{ directions: 264, active: 8 }, { directions: 2 }, { directions: 2 }, { directions: 66 }];
  const RIGHT7 = [8, 8, 8, 2, 2, 2].map(d => ({ directions: d })).concat([{ directions: 64, active: 64 }]);
  const rl = X.normValhalla(F.valhallaResponse({ noAlt: true, lanes: { 2: LEFT, 4: RIGHT7 } }).trip, 0);
  const L = rl.steps[2], R = rl.steps[4];
  t('Valhalla 차로 읽기(왼쪽부터, 비트)', () => {
    assert.strictEqual(L.kind, 'turn'); assert.strictEqual(L.lanes.length, 4);
    const J = x => JSON.stringify(x);
    assert.strictEqual(J(L.lanes[0]), J({ d: 264, ok: 0, best: 8 }));
    assert.strictEqual(J(L.lanesRec.use), '[0]');
    assert.strictEqual(L.laneSay, '1차로를 이용하세요');
    assert.strictEqual(R.laneSay, '맨 오른쪽 차로를 이용하세요');
    assert.strictEqual(rl.steps[1].lanesRec, null, '차로 자료 없는 회전');
  });
  t('OSRM 차로 읽기(indications 글자 → 비트, valid·active)', () => {
    const ol = X.normOsrm(F.osrmResponse({ olanes: {
      2: [{ indications: ['left'], valid: true, active: true }, { indications: ['straight'], valid: false }, { indications: ['straight', 'right'], valid: false }],
      4: [{ indications: ['left'], valid: false }, { indications: ['straight'], valid: true, valid_indication: 'straight' }, { indications: ['straight', 'right'], valid: true, valid_indication: 'right' }, { indications: ['right'], valid: true }],
    } }).routes[0], 0);
    assert.strictEqual(ol.steps[2].laneSay, '1차로를 이용하세요');
    assert.strictEqual(JSON.stringify(ol.steps[2].lanes[2]), JSON.stringify({ d: 66, ok: 0, best: 0 }));
    // valid 만 있는 응답(진짜 OSRM): 쓸 수 있는 차로 2·3·4 → ‘오른쪽 3개 차로’
    assert.strictEqual(JSON.stringify(ol.steps[4].lanesRec.use), '[1,2,3]');
    assert.strictEqual(ol.steps[4].laneSay, '오른쪽 3개 차로를 이용하세요');
  });
  t('쓸 차로가 없거나 모든 차로면 안내하지 않음', () => {
    assert.strictEqual(X.laneRec([{ d: 2, ok: 2, best: 0 }, { d: 2, ok: 2, best: 0 }]), null);
    assert.strictEqual(X.laneRec([{ d: 2, ok: 0, best: 0 }, { d: 8, ok: 0, best: 0 }]), null);
    assert.strictEqual(X.lanesValhalla([{ directions: 2 }]), null, '차로 하나');
    assert.strictEqual(X.lanesValhalla(undefined), null);
    assert.strictEqual(X.lanesOsrm(null), null);
  });
  t('음성 문구(1차로 = 맨 왼쪽)', () => {
    const P = (n, use) => X.lanePhrase({ n, use, best: use, ok: use });
    assert.strictEqual(P(4, [0]), '1차로를 이용하세요');
    assert.strictEqual(P(4, [0, 1]), '1, 2차로를 이용하세요');
    assert.strictEqual(P(5, [0, 1, 2]), '왼쪽 3개 차로를 이용하세요');
    assert.strictEqual(P(6, [1, 2, 3]), '2차로에서 4차로까지 이용하세요');
    assert.strictEqual(P(7, [6]), '맨 오른쪽 차로를 이용하세요');
    assert.strictEqual(P(5, [3, 4]), '오른쪽 2개 차로를 이용하세요');
    assert.strictEqual(P(3, [2]), '3차로를 이용하세요', '좁은 길은 번호로');
    assert.strictEqual(P(3, [1, 2]), '2, 3차로를 이용하세요');
    assert.strictEqual(P(5, [0, 2]), '1, 3차로를 이용하세요');
    assert.strictEqual(P(8, [0, 2, 4, 6]), '', '흩어진 4개는 말하지 않음');
  });
  t('말할 거리: 일반도로 1km·고속도로 1.5km 안, 유도선이 있으면 유도선만', () => {
    assert.strictEqual(X.laneWords(L, 1000), '1차로를 이용하세요');
    assert.strictEqual(X.laneWords(L, 1200), '');
    assert.strictEqual(X.laneWords(L, 1400, { hw: true }), '1차로를 이용하세요');
    assert.strictEqual(X.laneWords(L, 60, { soon: true }), '1차로를 이용하세요');
    assert.strictEqual(X.sayStep(L, 300, { target: true, lane: X.laneWords(L, 300) }), '300미터 앞에서 삼일대로로 좌회전입니다. 1차로를 이용하세요');
    const g = { ...L, gl: { say: '녹색', color: 'green', hex: '#0a0' } };
    assert.strictEqual(X.sayStep(g, 1000, { lane: '1차로를 이용하세요' }), '1킬로미터 앞에서 삼일대로로 좌회전입니다. 녹색 유도선을 따라 가세요');
  });
  t('차로 자료 없는 고속도로 출구·갈림길: 쪽만(1.2km 안)', () => {
    const ex = { kind: 'exit', mod: 'right', toward: '판교' }, fk = { kind: 'fork', mod: 'left', toward: '대전' };
    assert.strictEqual(X.laneWords(ex, 1000, { hw: true }), '오른쪽 차로로 미리 옮기세요');
    assert.strictEqual(X.laneWords(fk, 500, { hw: true }), '왼쪽 차로로 미리 옮기세요');
    assert.strictEqual(X.laneWords(ex, 2000, { hw: true }), '', '2km 앞에서는 아직');
    assert.strictEqual(X.laneWords(ex, 1000), '', '일반도로에서는 말하지 않음');
    assert.strictEqual(X.laneWords(ex, 100, { hw: true, soon: true }), '');
    assert.strictEqual(X.laneWords({ kind: 'turn', mod: 'right' }, 300, { hw: true }), '', '회전은 쪽 안내 없음');
  });
  t('차로 그림: 차로마다 칸, 쓸 차로 밝게, 그 차로의 갈 쪽만 또렷이', () => {
    const html = X.lanesHtml(L);
    assert.strictEqual((html.match(/class="lane/g) || []).length, 4);
    assert.strictEqual((html.match(/class="lane is-use"/g) || []).length, 1);
    const first = html.split('</span>')[0];
    assert.strictEqual((first.match(/class="on"/g) || []).length, 1, '1차로: 좌회전만 밝게(유턴은 흐리게)');
    assert.strictEqual((first.match(/class="off"/g) || []).length, 1);
    assert.strictEqual(X.lanesLabel(L), '차로 안내: 4개 차로 가운데 1차로');
    assert.strictEqual(X.lanesLabel({ ...L, lanesRec: { n: 6, use: [1, 2, 3], best: [1, 2, 3], ok: [] }, laneSay: '2차로에서 4차로까지 이용하세요' }), '차로 안내: 6개 차로 가운데 2차로에서 4차로까지');
    assert(/^<svg/.test(X.laneSvg(0, 0, false)), '표시 없는 차로도 그림');
  });
  const runL = drive(rl);
  console.log('    음성:', runL.said.join(' / '));
  t('주행: 좌회전 안내에 ‘1차로를 이용하세요’, 잠시 후에는 되풀이하지 않음', () => {
    assert(runL.said.some(x => /^\d+미터 앞에서 삼일대로로 좌회전입니다\. 1차로를 이용하세요$/.test(x)), runL.said.join(' / '));
    const soonL = runL.said.find(x => /^잠시 후 좌회전입니다/.test(x));
    assert(soonL && !/차로/.test(soonL), soonL);
    assert(runL.said.some(x => /대학로로 우회전입니다\. 맨 오른쪽 차로를 이용하세요$/.test(x)));
    assert(!runL.said.some(x => /종로로 우회전입니다\./.test(x)), '자료 없는 회전은 그대로');
  });
  t('설정 끄기: 차선 안내 없음', () => {
    const said = [];
    const g = new X.Guide(rl, { speak: x => said.push(x), event: () => {}, settings: () => ({ verbosity: 'normal', laneGuide: false }), corr: 1 });
    const sim = new X.Sim(rl, { onFix: () => {} });
    for (let k = 0, tm = 0; k < 3000 && sim.d < sim.total; k++) {
      sim.v = 11; sim.d = Math.min(sim.total, sim.d + 11); tm += 1000;
      const pa = X.pointAt(rl.coords, rl.cum, sim.d);
      g.update({ lon: pa.p[0], lat: pa.p[1], acc: 6, speed: 11, heading: pa.brg, t: 1e12 + tm });
    }
    assert(said.length > 5 && !said.some(x => /차로/.test(x)), said.join(' / '));
  });
  t('도보 경로는 차선 안내 없음', () => {
    const said = [];
    const g = new X.Guide(rl, { speak: x => said.push(x), event: () => {}, settings: () => ({}), mode: 'walk' });
    for (let d = 0, tm = 0; d < rl.cum[rl.cum.length - 1]; d += 1.4) {
      const pa = X.pointAt(rl.coords, rl.cum, d);
      g.update({ lon: pa.p[0], lat: pa.p[1], acc: 5, speed: 1.4, heading: pa.brg, t: 1e12 + (tm += 1000) });
    }
    assert(said.length > 3 && !said.some(x => /차로/.test(x)), said.join(' / '));
  });
  // 고속도로 출구: 자료 없으면 쪽 안내 한 번(1km 안의 첫 안내), 자료 있으면 차로 번호
  const SEA2 = [126.10, 35.30];
  const hwRoute = lanes => X.normValhalla(F.xtrip([
    { m: 6000, type: 1, names: ['가온고속도로'], hw: true, brg: 90 },
    { m: 900, type: 20, names: ['가온나들목'], toward: ['가온'], hw: false, brg: 120, kmh: 60, lanes },
    { m: 1200, type: 10, names: ['가온로'], brg: 210, kmh: 50 },
  ], SEA2), 0);
  const hwNo = drive(hwRoute(null)), hwYes = drive(hwRoute([{ directions: 2 }, { directions: 2 }, { directions: 2 }, { directions: 34, active: 32 }]));
  console.log('    고속도로(자료 없음):', hwNo.said.join(' / '));
  console.log('    고속도로(자료 있음):', hwYes.said.join(' / '));
  t('고속도로 출구(차로 자료 없음): ‘오른쪽 차로로 미리 옮기세요’ 한 번', () => {
    const xs = hwNo.said.filter(x => /오른쪽 차로로 미리 옮기세요/.test(x));
    assert.strictEqual(xs.length, 1, hwNo.said.join(' / '));
    assert(/^1킬로미터 앞에서 오른쪽 방향, 가온 방면 출구입니다\. 오른쪽 차로로 미리 옮기세요$/.test(xs[0]), xs[0]);
  });
  t('고속도로 출구(차로 자료 있음): 1.5km 안 안내마다 차로', () => {
    const xs = hwYes.said.filter(x => /맨 오른쪽 차로를 이용하세요/.test(x));
    assert(xs.length >= 2, hwYes.said.join(' / '));
    assert(!hwYes.said.some(x => /미리 옮기세요/.test(x)));
    assert(!hwYes.said.some(x => /^2킬로미터 앞.*차로/.test(x)), '2km 앞에서는 아직');
  });
  console.log(fails ? `\n${fails}개 실패` : '\n차선 안내 통과');
  process.exitCode = fails ? 1 : 0;
}

// ── 터널을 나와 안내와 다른 길로(v5.4): 빨리 다시 찾기, 가지 않은 길 ──
{
  console.log('\n터널을 나와 다른 길로');
  const B1 = rv.steps[1].at, PB1 = X.pointAt(rv.coords, rv.cum, B1), app = X.pointAt(rv.coords, rv.cum, B1 - 20).brg;
  // 회전(B1: 종로로 우회전)으로 달려가다 gap 구간은 위치 없음(터널, gap 이 없으면 터널 없음). 터널을 나와 lag 초 뒤 GPS 가 돌아오고,
  // 회전 지점에서 접근 방향 기준 turn° 쪽으로 간다(-90 = 왼쪽: 안내와 반대). acc(s)·net(s, acc): GPS 가 돌아온 뒤 s초의 정확도,
  // 그 위치가 속도·방향 없는 망(와이파이·기지국) 위치인가
  function exitRun({ gap = [B1 - 700, B1 - 150], lag = 0, acc = () => 8, net = () => false, turn = -90 } = {}) {
    const said = [], evs = [];
    const g = new X.Guide(rv, { speak: txt => said.push(txt), event: (n, d) => evs.push({ n, d, t }), settings: () => ({}), mode: 'car' });
    let t = 1e12, S = 0, turnT = null, exitT = null;
    for (let k = 0; k < 400 && !evs.some(e => e.n === 'offroute'); k++) {
      const sp = Math.abs(S - B1) < 40 ? 6 : 13.9;
      S += sp; t += 1000;
      let p, hd;
      if (S <= B1) { const pa = X.pointAt(rv.coords, rv.cum, S); p = pa.p; hd = pa.brg; }
      else { if (turnT == null) turnT = t; p = X.offsetPt(PB1.p, app + turn, S - B1); hd = (app + turn + 360) % 360; }
      if (gap && S >= gap[0] && S < gap[1]) { g.tick(t); continue; }
      if (gap && S >= gap[1] && exitT == null) exitT = t;
      if (gap && t - exitT < lag * 1000) { g.tick(t); continue; }
      const s = gap ? (t - exitT) / 1000 : 0, a = gap ? acc(s) : 8, nw = gap && net(s, a);
      g.update({ lon: p[0], lat: p[1], acc: a, speed: nw ? null : sp, heading: nw ? null : hd, t });
    }
    const off = evs.find(e => e.n === 'offroute');
    return { g, said, off: off && off.d, after: off && turnT ? (off.t - turnT) / 1000 : null };
  }
  const base = exitRun({ gap: null });
  const cases = [['터널 없음', base], ['GPS 바로', exitRun()], ['회전 60m 앞에서 나와 8초 뒤 GPS', exitRun({ gap: [B1 - 700, B1 - 60], lag: 8 })], ['회전 지점에서 나와 3초 뒤 GPS', exitRun({ gap: [B1 - 700, B1], lag: 3 })]];
  console.log('    회전 뒤 다시 찾기까지:', cases.map(([k, r]) => `${k} ${r.after}초`).join(' · '));
  t('터널을 나와 안내와 반대쪽으로 돌면: 터널이 없을 때처럼 회전 뒤 6초 안에 다시 찾기', () => {
    assert(base.after != null && base.after <= 6, base.after);
    cases.forEach(([k, r]) => assert(r.after != null && r.after <= base.after + 1, `${k}: ${r.after}초`));
  });
  t('정확도가 오락가락(40m 와 속도 없는 70m 망 위치 번갈아): 기다린 위치로 늦추지 않고 12초 안(예전 16초)', () => {
    const r = exitRun({ acc: s => (Math.floor(s) % 2 ? 70 : 40), net: (s, a) => a > 50 });
    assert(r.after != null && r.after <= 12, r.after);
  });
  t('위성 위치(속도·방향이 있음)는 정확도 100m 까지 믿음: 터널 뒤 40초 동안 65m 여도 15초 안(예전 31초)', () => {
    const r = exitRun({ acc: s => (s < 40 ? 65 : 10) });
    assert(r.after != null && r.after <= 15, r.after);
  });
  t('와이파이 위치(65m, 속도 없음)만 20초 와도 10초 안', () => {
    const r = exitRun({ acc: s => (s < 20 ? 65 : 10), net: (s, a) => a > 50 });
    assert(r.after != null && r.after <= 10, r.after);
  });
  t('가지 않은 길: 회전으로 들어가는 길 30m 지점(경로 위) — 반대쪽으로 돌았을 때도, 직진으로 지나쳤을 때도', () => {
    for (const r of [cases[1][1], exitRun({ turn: 0 }), base]) {
      const sk = r.off && r.off.skip;
      assert(sk && sk.turn && Math.abs(sk.at - (B1 + 30)) < 2, JSON.stringify(sk));
      assert(X.nearestOnLine(rv.coords, [sk.lon, sk.lat]).d < 1);
    }
  });
  // GPS 가 경로 옆으로 흐름(진행 방향은 경로 그대로): 이탈로는 보더라도 가지 않은 길은 없다
  function driftRun({ tunnel = false, n = 30, side = 90 } = {}) {
    const evs = [];
    const g = new X.Guide(rv, { speak: () => {}, event: (e, d) => evs.push({ e, d }), settings: () => ({}), mode: 'car' });
    let t = 1e12, S = 0;
    for (let k = 0; k < 120 && S < rv.cum[rv.cum.length - 1] - 100; k++) {
      S += 13.9; t += 1000;
      const pa = X.pointAt(rv.coords, rv.cum, S);
      if (tunnel && k >= 10 && k < 16) { g.tick(t); continue; }                        // 6초 끊김
      const off = k >= (tunnel ? 16 : 10) && k < (tunnel ? 16 : 10) + n;            // 그 뒤 n번 옆으로 흐른 위치
      const q = off ? X.offsetPt(pa.p, pa.brg + 90, side) : pa.p;
      g.update({ lon: q[0], lat: q[1], acc: 15, speed: 13.9, heading: pa.brg, t });
    }
    return evs.filter(x => x.e === 'offroute').map(x => x.d);
  }
  t('GPS 가 옆으로 흘러도(진행 방향은 경로와 같음) 가지 않은 길은 없음', () => {
    const o = driftRun();
    assert(o.length && o[0].skip === null, JSON.stringify(o[0]));
  });
  t('터널을 막 나와 흔들리는 위치(진행 방향은 경로와 같음)는 예전처럼 더 지켜봄: 4번으로는 다시 찾지 않음(터널 없으면 찾음)', () => {
    assert.strictEqual(driftRun({ tunnel: true, n: 4, side: 70 }).length, 0);
    assert.strictEqual(driftRun({ tunnel: false, n: 4, side: 70 }).length, 1);
  });
  t('벗어나는 중에 온 흐린 위치(70m): 정확도+30m 보다 가까우면 세지 않고 그 자리, 멀면 이탈로 셈', () => {
    const g = new X.Guide(rv, { speak: () => {}, event: () => {}, settings: () => ({}), mode: 'car' });
    let t = 1e12;
    for (let d = 0; d <= 300; d += 14) { const q = X.pointAt(rv.coords, rv.cum, d); g.update({ lon: q.p[0], lat: q.p[1], acc: 6, speed: 14, heading: q.brg, t: t += 1000 }); }
    const q = X.pointAt(rv.coords, rv.cum, 314);
    const o1 = X.offsetPt(q.p, q.brg + 90, 60);
    g.update({ lon: o1[0], lat: o1[1], acc: 8, speed: 14, heading: q.brg + 60, t: t += 1000 });
    assert.strictEqual(g.offN, 1);
    const near = X.offsetPt(q.p, q.brg + 90, 80), far = X.offsetPt(q.p, q.brg + 90, 130);
    const s1 = g.update({ lon: near[0], lat: near[1], acc: 70, speed: null, heading: null, t: t += 1000 });
    assert(g.offN === 1 && X.hav(s1.p, o1) < 1, '가까운 흐린 위치는 그 자리');
    g.update({ lon: far[0], lat: far[1], acc: 70, speed: null, heading: null, t: t += 1000 });
    assert.strictEqual(g.offN, 2, '먼 흐린 위치는 이탈로 셈');
    const w = X.offsetPt(q.p, q.brg + 90, 900);
    g.update({ lon: w[0], lat: w[1], acc: 400, speed: null, heading: null, t: t += 1000 });
    assert.strictEqual(g.offN, 2, '아주 흐린 위치(400m)는 예전처럼 그 자리');
  });
  console.log(fails ? `\n${fails}개 실패` : '\n터널 뒤 다른 길 통과');
  process.exitCode = fails ? 1 : 0;
}

// ── 터널 뒤 첫 안내(v5.5): ‘터널 지난 후 300미터 지나 우회전하세요’ ──
{
  console.log('\n터널 뒤 첫 안내');
  const B1 = rv.steps[1].at;                                       // 종로로 우회전
  const withTun = (tl) => { const r = X.normValhalla(F.valhallaResponse().trip, 0); r.tunnels = tl; return X.tagTunnels(r); };
  t('터널 토막 읽기: 맞닿은 토막은 하나로, 100m 안 되는 것은 빼고, 이름에 ‘지하차도’면 그렇게', () => {
    const part = Array.from({ length: 41 }, (_, i) => X.offsetPt([126.97, 37.56], 90, i * 50));   // 2km 직선, 50m 마다 점
    const data = { edges: [
      { begin_shape_index: 0, end_shape_index: 4, tunnel: false, names: ['가온로'] },
      { begin_shape_index: 4, end_shape_index: 10, tunnel: true, names: ['가온로'] },
      { begin_shape_index: 10, end_shape_index: 14, tunnel: true, names: ['가온로'] },     // 이어진 토막 → 200~700m 하나
      { begin_shape_index: 14, end_shape_index: 20, tunnel: false, names: [] },
      { begin_shape_index: 20, end_shape_index: 21, tunnel: true, names: ['짧은굴'] },      // 50m → 뺌
      { begin_shape_index: 21, end_shape_index: 30, tunnel: false, names: [] },
      { begin_shape_index: 30, end_shape_index: 34, tunnel: true, names: ['누리지하차도'] },
      { begin_shape_index: 34, end_shape_index: 40, tunnel: false, names: [] },
    ] };
    const tl = X.mergeTunnels(X.tunnelsFrom(data, part, 1000));
    assert.strictEqual(JSON.stringify(tl), JSON.stringify([{ s: 1200, e: 1700, word: '터널' }, { s: 2500, e: 2700, word: '지하차도' }]));
    // 돌려준 모양이 보낸 것과 다르면(점이 더 있음) 그 점을 보낸 모양 위에 투영
    const shp = []; part.forEach((p, i) => { shp.push(p); if (i < part.length - 1) shp.push([(p[0] + part[i + 1][0]) / 2, (p[1] + part[i + 1][1]) / 2]); });
    const tl2 = X.mergeTunnels(X.tunnelsFrom({ shape: X.encodePolyline(shp, 6), edges: [{ begin_shape_index: 9, end_shape_index: 27, tunnel: true, names: [] }] }, part, 0));
    assert(tl2.length === 1 && Math.abs(tl2[0].s - 225) < 2 && Math.abs(tl2[0].e - 675) < 2, JSON.stringify(tl2));
  });
  t('터널 출구 뒤 첫 안내에만 붙임: 출구에서 일반도로 1km 안, 앞 안내 뒤의 터널만', () => {
    const r = withTun([{ s: B1 - 900, e: B1 - 300, word: '터널' }]);
    const s = r.steps[1];
    assert(s.tun && s.tun.gap === 300 && s.tun.e === B1 - 300 && s.tun.list.length === 1, JSON.stringify(s.tun));
    assert.strictEqual(r.steps.filter(x => x.tun).length, 1);
    assert(!withTun([{ s: B1 - 1600, e: B1 - 1100, word: '터널' }]).steps[1].tun, '출구에서 1.1km 면 붙이지 않음');
    const two = withTun([{ s: B1 - 1000, e: B1 - 800, word: '터널' }, { s: B1 - 600, e: B1 - 250, word: '터널' }]).steps[1].tun;
    assert(two && two.list.length === 2 && two.gap === 250, JSON.stringify(two));
  });
  t('문구: 거리·이름·바로·터널 여러 개·회전 종류마다', () => {
    const s = withTun([{ s: B1 - 900, e: B1 - 300, word: '터널' }]).steps[1];
    assert.strictEqual(X.tunnelSay(s, B1 - 1200), '터널 지난 후 300미터 지나 종로로 우회전하세요');
    const mk = (o, gap = 300) => ({ kind: 'turn', angle: 90, ...o, tun: { s: 0, e: 500, gap, word: o.word || '터널' } });
    assert.strictEqual(X.tunnelSay(mk({ angle: -90 }, 25)), '터널 지난 후 바로 좌회전하세요');
    assert.strictEqual(X.tunnelSay(mk({ angle: -90, word: '지하차도' }, 140)), '지하차도 지난 후 150미터 지나 좌회전하세요');
    assert.strictEqual(X.tunnelSay({ ...mk({}), tun: { s: 900, e: 1500, gap: 300, word: '터널', list: [{ s: 100, e: 600 }, { s: 900, e: 1500 }] } }, 0), '터널 두 개를 지난 후 300미터 지나 우회전하세요');
    assert.strictEqual(X.tunnelSay(mk({ kind: 'exit', mod: 'right', exitName: '가온', toward: '' }, 1240)), '터널 지난 후 1.2킬로미터 지나 오른쪽 가온 출구로 나가세요');
    assert.strictEqual(X.tunnelSay(mk({ kind: 'ramp', mod: 'left', name: '', toward: '누리' }, 500)), '터널 지난 후 500미터 지나 왼쪽 누리 방면 진입로로 들어가세요');
    assert.strictEqual(X.tunnelSay(mk({ kind: 'fork', mod: 'slight right', toward: '누리' }, 700)), '터널 지난 후 700미터 지나 갈림길에서 누리 방면, 오른쪽 길로 가세요');
    assert.strictEqual(X.tunnelSay(mk({ kind: 'uturn', angle: 180 })), '터널 지난 후 300미터 지나 유턴하세요');
    assert.strictEqual(X.tunnelSay(mk({ angle: 35, mod: 'slight right' })), '터널 지난 후 300미터 지나 1시 방향으로 가세요');
    assert.strictEqual(X.tunnelSay(mk({ kind: 'arrive' }, 200)), '터널 지난 후 200미터 지나 목적지입니다');
    assert.strictEqual(X.tunnelSay(mk({ kind: 'steps' })), '', '말할 수 없는 종류는 빈 말');
  });
  // 경로를 따라 달린다(초당 v m). gap: [시작, 끝] 거리 동안 위치 없음(터널 안 GPS 끊김). B4: 율곡로를 1.6km 달려 대학로로 회전
  const B4 = rv.steps[4].at, B3 = rv.steps[3].at;
  const TURN4 = X.turnCore(rv.steps[4]).core;
  function tunRun(r, { v = 13.9, gap = null, from = B3 + 20, to = B4 + 60 } = {}) {
    const said = [];
    let t = 1e12, S = from;
    const g = new X.Guide(r, { speak: txt => said.push({ txt, d: S, t }), event: () => {}, settings: () => ({}), mode: 'car' });
    while (S < to) {
      S += v; t += 1000;
      if (gap && S >= gap[0] && S < gap[1]) { g.tick(t); continue; }
      const q = X.pointAt(r.coords, r.cum, S);
      g.update({ lon: q.p[0], lat: q.p[1], acc: 6, speed: v, heading: q.brg, t });
    }
    return said;
  }
  const near = (said, re) => said.filter(x => re.test(x.txt)).map(x => Math.round(x.d - B4));
  const TUN_TXT = new RegExp(`^터널 지난 후 300미터 지나 대학로로 ${TURN4}하세요$`);
  const SOON_TXT = new RegExp(`^잠시 후 ${TURN4}입니다`);
  const T6 = { s: B4 - 900, e: B4 - 300, word: '터널' };
  t('GPS 가 좋을 때: 터널 입구 12초 앞에서 한 번 말하고, 터널 안에서는 거리 안내 없이, 출구 뒤 ‘잠시 후’', () => {
    const said = tunRun(withTun([T6]));
    const tunAt = near(said, TUN_TXT);
    assert(tunAt.length >= 1 && tunAt[0] < -900 && tunAt[0] >= -900 - 13.9 * 12 - 14, `입구 앞 ${tunAt} / ` + said.map(x => x.txt).join(' / '));
    assert(!said.some(x => x.d > B4 - 900 && x.d < B4 - 300 && /미터 앞|킬로미터 앞|잠시 후/.test(x.txt)), '터널 안 거리 안내 없음: ' + said.map(x => x.txt).join(' / '));
    const soon = near(said, SOON_TXT);
    assert(soon.length === 1 && soon[0] > -300, `출구 뒤 ‘잠시 후’ ${soon}`);
    assert(!said.some(x => /300미터 앞/.test(x.txt)), '출구에서의 300m 안내는 터널 문구로 갈음');
  });
  t('긴 터널(600m)은 출구 앞에서 한 번 더 — 입구 앞 안내 15초 뒤부터', () => {
    const tunAt = near(tunRun(withTun([T6])), TUN_TXT);
    assert(tunAt.length === 2 && tunAt[1] > -300 - 250 && tunAt[1] < -300, `${tunAt}`);
    const short = near(tunRun(withTun([{ s: B4 - 600, e: B4 - 300, word: '터널' }])), TUN_TXT);
    assert.strictEqual(short.length, 1, '300m 터널은 한 번만');
  });
  t('터널 안 GPS 가 끊겨 추정할 때도 같은 말만, GPS 가 출구 뒤에서 돌아오면 ‘잠시 후’', () => {
    const said = tunRun(withTun([T6]), { gap: [B4 - 880, B4 - 250] });
    assert.strictEqual(near(said, TUN_TXT).length, 2, said.map(x => x.txt).join(' / '));
    assert(!said.some(x => x.d < B4 - 250 && /미터 앞|잠시 후/.test(x.txt)), '추정 중 거리 안내 없음: ' + said.map(x => `${Math.round(x.d - B4)}:${x.txt}`).join(' / '));
    assert.strictEqual(near(said, SOON_TXT).length, 1);
  });
  t('터널에서 멀 때(입구 12초 앞보다 전)는 보통 거리 안내, 그 안쪽 단계는 터널 문구로', () => {
    const said = tunRun(withTun([{ s: B4 - 600, e: B4 - 300, word: '터널' }]));
    const km = near(said, /^1킬로미터 앞에서 대학로로/);
    assert(km.length === 1 && km[0] < -600 - 167, `${km} / ` + said.map(x => x.txt).join(' / '));
    const all = tunRun(withTun([T6])).map(x => x.txt);
    assert(!all.some(x => /^1킬로미터 앞/.test(x)), '1km 단계가 입구 앞 구역이면 터널 문구로 갈음: ' + all.join(' / '));
  });
  t('터널이 둘이면 첫 터널 앞에서 ‘터널 두 개를 지난 후’, 마지막 터널 앞에서 한 번 더 ‘터널 지난 후’', () => {
    const said = tunRun(withTun([{ s: B4 - 1300, e: B4 - 1000, word: '터널' }, { s: B4 - 600, e: B4 - 300, word: '터널' }]));
    const a = near(said, /^터널 두 개를 지난 후 300미터 지나 대학로로/), b = near(said, TUN_TXT);
    assert(a.length === 1 && a[0] < -1300 && b.length === 1 && b[0] < -600 && b[0] > -1000, `${a} / ${b} / ` + said.map(x => x.txt).join(' / '));
  });
  t('터널을 나온 뒤 따로 끊겨 추정하면 보통대로(터널 문구 없이 추정으로 ‘잠시 후’)', () => {
    const said = tunRun(withTun([{ s: B4 - 1000, e: B4 - 700, word: '터널' }]), { gap: [B4 - 500, B4 - 100] });
    const tw = near(said, /^터널 지난 후/);
    assert(tw.length === 1 && tw[0] < -1000, `${tw}`);
    assert.strictEqual(near(said, SOON_TXT).filter(d => d < -100).length, 1, said.map(x => `${Math.round(x.d - B4)}:${x.txt}`).join(' / '));
  });
  t('터널 자료가 없으면 예전과 똑같이', () => {
    const a = tunRun(X.normValhalla(F.valhallaResponse().trip, 0)).map(x => x.txt);
    assert(a.some(x => /300미터 앞에서 대학로로/.test(x)) && !a.some(x => /터널/.test(x)), a.join(' / '));
  });
  // 터널 받아 오기: trace_attributes 를 POST(글)로, 경로 모양 그대로(edge_walk). 긴 경로는 100km 씩, 실패하면 오류
  (async () => {
    const reqs = [];
    const fakeFetch = async (url, o) => {
      const b = JSON.parse(o.body);
      reqs.push({ url, method: o.method, ct: o.headers['Content-Type'], b });
      const n = X.decodePolyline(b.encoded_polyline, 6).length;
      return { ok: true, status: 200, text: async () => JSON.stringify({ shape: b.encoded_polyline, edges: [{ begin_shape_index: 0, end_shape_index: Math.min(3, n - 1), tunnel: true, names: [] }, { begin_shape_index: Math.min(3, n - 1), end_shape_index: n - 1, tunnel: false, names: [] }] }) };
    };
    const Y = load(['00-util', '01-geo', '02-store', '05-route', '06-phrase'], { fetch: fakeFetch, AbortController });
    let ok = true;
    try {
      const r = Y.normValhalla(F.valhallaResponse().trip, 0);
      const tl = await Y.fetchTunnels(r);
      assert(reqs.length === 1 && reqs[0].method === 'POST' && /text\/plain/.test(reqs[0].ct) && /trace_attributes$/.test(reqs[0].url) && reqs[0].b.shape_match === 'edge_walk', JSON.stringify(reqs[0] && { ...reqs[0], b: 0 }));
      assert(reqs[0].b.filters.attributes.includes('edge.tunnel') && Y.decodePolyline(reqs[0].b.encoded_polyline, 6).length === r.coords.length);
      assert(tl.length === 1 && tl[0].s === 0 && Math.abs(tl[0].e - Math.round(r.cum[3])) <= 1, JSON.stringify(tl));
      // 250km 경로 → 100km 씩 세 번
      reqs.length = 0;
      const long = Y.finalizeRoute(Array.from({ length: 2501 }, (_, i) => Y.offsetPt([126.5, 36.0], 0, i * 100)), [{ kind: 'depart', idx: 0 }], { engine: 'valhalla', distance: 250000, duration: 9000 });
      await Y.fetchTunnels(long);
      assert.strictEqual(reqs.length, 3);
      assert.strictEqual(JSON.stringify(await Y.fetchTunnels({ ...r, engine: 'osrm' })), '[]', 'OSRM 경로는 묻지 않음');
      console.log('  ok   터널 받아 오기: POST(글, 사전 확인 없음)·edge_walk·경로 모양 그대로, 250km 는 세 번, OSRM 은 묻지 않음');
    } catch (e) { ok = false; fails++; console.log('  FAIL 터널 받아 오기\n       ', e.message); }
    console.log(fails ? `\n${fails}개 실패` : '\n터널 뒤 첫 안내 통과');
    process.exitCode = fails ? 1 : 0;
  })();
}
