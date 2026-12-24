// 노면 색깔 유도선(v3.3) 시험: node test/unit-gl.js
//  · 이름 줄이기(OSM 고속도로·갈림길 이름 ↔ 한국도로공사 노선명·시설물 명칭)
//  · 실제 자료(현황 2026-08-11)로 갈림길 찾기·색 고르기: 갈림길 이름, 두 노선이 만나는 분기점, 글자·방향·갈래 쪽
//  · 달리는 방향(v7.1): 같은 갈림길을 반대로 지나면 색이 바뀌는 곳, 반대 방향 줄만 있는 곳, 본선을 그대로 가는 갈래
//  · 확실하지 않으면 붙이지 않음(다른 방면, 이름 없는 나들목, 자료에 없는 노선, 이정표 없는 갈래)
//  · 음성: 1.5 km 안의 안내와 ‘잠시 후’에만 색
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const X = load(['00-util', '01-geo', '02-store', '05-route', '06-phrase', '07c-gldata', '07d-guidelines', '07e-facdata', '07f-facilities']);
let fails = 0, n = 0;
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };

// 구간 만들기: 고속도로 위(이어 가기), 출구(오른쪽), 갈래(왼쪽·오른쪽), 합류
const KO = name => (/고속도로/.test(name) ? ['1', name] : [name]);
const on = (name, m = 6000, extra = {}) => ({ m, type: 8, names: KO(name), hw: true, ...extra });
const start = (name, m = 6000) => ({ m, type: 1, names: KO(name), hw: true });
const exitR = (extra = {}) => ({ m: 500, type: 20, names: [], hw: true, ...extra });
const forkL = (extra = {}) => ({ m: 400, type: 24, names: [], hw: true, ...extra });
const forkR = (extra = {}) => ({ m: 400, type: 23, names: [], hw: true, ...extra });
const merge = (name, m = 5000) => ({ m, type: 25, names: KO(name), hw: true });
const local = (name, m = 1500) => ({ m, type: 10, names: [name], hw: false, kmh: 50 });
// 바다 위 가짜 선(둘레에 실제 나들목·분기점이 없는 곳)
const SEA = [124.8, 35.5];
const route = (segs, at = SEA) => X.normValhalla(F.xtrip(segs, at), 0);
// 갈림길 자리로 brg 방향으로 달려 들어가는 경로(첫 구간이 그 앞 길)
const J = { 신갈: [127.1036, 37.29], 호법: [127.4264, 37.2364], 청주: [127.431, 36.565], 천안: [127.18, 36.7704], 천안나들목: [127.1699, 36.827], 김천: [128.2664, 36.1594], 안동: [128.617, 36.433], 안성: [127.1394, 37.0362],
  양지: [127.2928, 37.2391], 성남: [127.1239, 37.4271], 서평택: [126.8896, 37.0594], 양양: [128.597, 38.065], 창녕: [128.51, 35.47], 대소: [127.4729, 36.9408] };
const via = (jc, dir, segs) => route(segs.map(g => ({ brg: dir, ...g })), X.offsetPt(J[jc], (dir + 180) % 360, segs[0].m));
const N = 0, EAST = 90, S = 180, W = 270;
const gls = r => r.steps.filter(s => s.gl).map(s => `${s.kind}:${s.gl.color}`).join(' ');
const glOf = r => (r.steps.find(s => s.gl) || {}).gl || null;

console.log('이름 줄이기');
t('고속도로 이름: OSM ↔ 자료', () => {
  const cases = { 경부고속도로: '경부', 경부선: '경부', '경부 고속도로': '경부', 서울외곽순환고속도로: '수도권제1순환', 수도권제1순환고속도로: '수도권제1순환',
    서울외곽선: '수도권제1순환', 남해고속도로제1지선: '남해제1지선', 남해1지선: '남해제1지선', 중부내륙고속도로지선: '중부내륙지선', 중앙선: '중앙',
    '청주영덕선': '당진영덕', 대전통영선: '통영대전', 서산영덕고속도로: '당진영덕', 논산천안고속도로: '호남', 대구부산고속도로: '중앙', 구리포천고속도로: '세종포천', 세종포천고속도로: '세종포천' };
  for (const k in cases) assert.strictEqual(X.glRoad(k), cases[k], k);
});
t('갈림길 이름: 꼬리(분기점·JC·IC·하이패스 …)를 떼고', () => {
  const cases = { 신갈분기점: '신갈', 신갈JC: '신갈', '신갈 JCT': '신갈', 판교IC: '판교', 남세종하이패스IC: '남세종', 진주: '진주', '서울TG': '서울', '천안(분기점)': '천안' };
  for (const k in cases) assert.strictEqual(X.glFac(k), cases[k], k);
});
t('이정표 낱말: 방면·IC 꼬리, 고속도로 이름', () => {
  assert.strictEqual(X.glTok('인천 방면'), '인천');
  assert.strictEqual(X.glTok('판교IC'), '판교');
  assert.strictEqual(X.glTok('영동고속도로'), '영동');
});
t('자료: 현황 2026-08-11, 갈림길 300곳 넘게(요금소·휴게소 줄은 뺌)', () => {
  assert.strictEqual(X.GL_DATA.date, '2026-08-11');
  const idx = X.glIndex();
  let facs = 0; for (const m of idx.values()) facs += m.size;
  assert(X.GL_DATA.rows.length > 500 && facs > 300, `${X.GL_DATA.rows.length}줄 ${facs}곳`);
  assert(!X.GL_DATA.rows.some(x => /영업소|휴게소|졸음쉼터|TG$/.test(x[1])), '요금소·휴게소');
  assert(X.GL_DATA.rows.every(x => /^(J|I)+$/.test(x[2]) && (x[4] || x[5])), '구분·색');
});

console.log('분기점: 경부 → 신갈 → 영동(자료: 녹색 인천 · 분홍 원주)');
t('갈림길 이름 + 이정표 ‘인천’ → 녹색(출구 단계)', () => {
  const r = via('신갈', S, [start('경부고속도로'), exitR({ exitName: '신갈분기점', toward: ['인천'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), 'exit:녹색');
  const g = glOf(r);
  assert(g.fac === '신갈' && g.road === '경부' && g.how === 'text' && g.say === '녹색' && /^#/.test(g.hex), JSON.stringify(g));
});
t('갈림길 이름이 없어도 경부 → 영동이면 신갈(두 노선이 만나는 분기점)', () => {
  assert.strictEqual(gls(via('신갈', S, [start('경부고속도로'), exitR({ toward: ['원주'] }), merge('영동고속도로')])), 'exit:분홍');
  assert.strictEqual(gls(route([start('경부고속도로'), exitR({ toward: ['원주'] }), merge('영동고속도로')])), '', '그 분기점에서 먼 곳');
});
t('출구 이정표에 두 방면, 진출로 안 갈래 ‘인천’ 왼쪽 → 녹색(출구·갈래 둘 다)', () => {
  const r = via('신갈', S, [start('경부고속도로'), exitR({ toward: ['인천', '원주'] }), forkL({ toward: ['인천'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), 'exit:녹색 fork:녹색');
});
t('갈래의 이정표가 길바닥 글자와 달라도 출구 이정표에 두 줄의 행선지가 다 있으면 갈래 쪽으로', () => {
  const X2 = f => gls(via('신갈', S, [start('경부고속도로'), exitR({ toward: ['인천', '원주'] }), f, merge('영동고속도로')]));
  assert.strictEqual(X2(forkR({ toward: ['강릉'] })), 'exit:분홍 fork:분홍');
  assert.strictEqual(X2(forkL({ toward: ['안산'] })), 'exit:녹색 fork:녹색');
  // 서해안 → 서평택(서울 방향: 녹색 시흥 · 분홍 제천). 갈래 이정표는 ‘음성·청북’
  assert.strictEqual(gls(via('서평택', N, [start('서해안고속도로'), exitR({ toward: ['시흥', '제천'] }), forkR({ toward: ['음성', '청북'] }), merge('평택제천고속도로')])), 'exit:분홍 fork:분홍');
});
t('이정표 없는 갈래(또는 노선 번호만)로는 어느 줄의 쪽인지 몰라 붙이지 않음', () => {
  for (const f of [forkL(), forkR(), forkL({ branch: ['50'] })]) assert.strictEqual(gls(via('신갈', S, [start('경부고속도로'), exitR(), f, merge('영동고속도로')])), '');
});
t('뒤 갈래 이정표가 자료 글자와 안 맞으면(‘강릉’) 앞 출구의 ‘인천’으로 고르지 않음', () => {
  const r = via('신갈', S, [start('경부고속도로'), exitR({ toward: ['인천', '강릉'] }), forkR({ toward: ['강릉'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), '');
});
t('이정표 방면이 자료 글자에 없으면(‘수원’) 붙이지 않음', () => {
  const r = via('신갈', S, [start('경부고속도로'), exitR({ exitName: '신갈분기점', toward: ['수원'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), '');
});
t('지나는 갈래가 선의 반대쪽이면(왼쪽 녹색 ‘인천’인데 오른쪽 갈래) 붙이지 않음', () => {
  assert.strictEqual(gls(via('호법', EAST, [start('영동고속도로'), exitR({ toward: ['동서울', '대전'] }), forkR({ toward: ['동서울'] }), merge('중부고속도로')])), '');
});

console.log('달리는 방향(v7.1)');
t('방향의 도시에 가까워지는지로: 경부 신갈에서 남쪽으로 → 부산 방향, 북쪽으로 → 서울 방향', () => {
  const row = d => ['경부', '신갈', 'J', d, '녹색', '분홍', '인천', '원주'], up = X.offsetPt(J.신갈, N, 6000), dn = X.offsetPt(J.신갈, S, 6000);
  assert.deepStrictEqual([X.glWay(row('부산'), up, J.신갈), X.glWay(row('서울'), up, J.신갈)], [1, -1]);
  assert.deepStrictEqual([X.glWay(row('부산'), dn, J.신갈), X.glWay(row('서울'), dn, J.신갈)], [-1, 1]);
  assert.strictEqual(X.glWay(row('서울,외곽선'), dn, J.신갈), 1, '모르는 이름은 빼고');
  assert.strictEqual(X.glWay(row('일산,성남'), dn, J.신갈), 0, '갈래의 행선지');
  assert.strictEqual(X.glWay(row('부산'), X.offsetPt(J.신갈, N, 700), J.신갈), 0, '1 km 도 달리지 않음');
  assert.strictEqual(X.glWay(['호남지선', '논산', 'J', '공주', '분홍', '', '천안/공주', ''], [127.22, 36.2], [127.15, 36.15]), 0, '제 길바닥 글자에도 있는 이름');
});
// v7.2: 도시가 옆에 있거나 길이 크게 굽은 곳
t('제 도시가 옆쪽이면 다른 쪽 끝에서 멀어지는지로(경부 건천: 부산은 남쪽, 길은 동쪽)', () => {
  const a = [128.99, 35.862], b = [129.083, 35.842];        // 영천 → 건천
  assert.deepStrictEqual([X.glHead('경부', '부산', a, b), X.glHead('경부', '서울', a, b)], [1, -1]);
  assert.deepStrictEqual([X.glHead('경부', '부산', b, a), X.glHead('경부', '서울', b, a)], [-1, 1]);
});
t('크게 굽은 호남고속도로: 곡성 → 광주(남서쪽)는 천안 방향, 광주 → 정읍도 천안 방향', () => {
  const P = { 주암: [127.265, 35.076], 곡성: [127.151, 35.258], 대덕: [127.026, 35.245], 동광주: [126.939, 35.209], 장성: [126.794, 35.317], 정읍: [126.862, 35.6], 익산: [127.105, 36.049] }, L = Object.keys(P);
  for (let i = 1; i < L.length; i++) {
    const a = P[L[i - 1]], b = P[L[i]];
    assert.deepStrictEqual([X.glHead('호남', '천안', a, b), X.glHead('호남', '순천', a, b)], [1, -1], `${L[i - 1]} → ${L[i]}`);
    assert.deepStrictEqual([X.glHead('호남', '천안', b, a), X.glHead('호남', '순천', b, a)], [-1, 1], `${L[i]} → ${L[i - 1]}`);
  }
});
t('자료의 방향 이름이 모두 자리 표에 있고, 노선마다 적은 방향이 자료에 있음', () => {
  const lab = {};
  for (const x of X.GL_DATA.rows) { assert(X.GL_WAY[x[0]], '노선 ' + x[0]); for (const d of (x[3] || '').split(',')) (lab[x[0]] = lab[x[0]] || new Set()).add(d); }
  for (const r in X.GL_WAY) for (const d of X.GL_WAY[r].split(' ')) assert(X.GL_AT[d] && lab[r] && lab[r].has(d), r + ' ' + d);
});
// 같은 이정표라도 방향에 따라 색이 바뀌는 곳: 영동 신갈(강릉 방향 녹색 서울 · 분홍 대전, 인천 방향은 반대)
t('영동 신갈 ‘서울’: 강릉 방향(동쪽) 녹색, 인천 방향(서쪽) 분홍', () => {
  const go = b => gls(via('신갈', b, [start('영동고속도로'), exitR({ toward: ['서울'] }), merge('경부고속도로')]));
  assert.deepStrictEqual([go(EAST), go(W)], ['exit:녹색', 'exit:분홍']);
});
t('영동 호법 ‘동서울’: 강릉 방향 왼쪽 녹색, 인천 방향 오른쪽 분홍', () => {
  const go = (b, f) => gls(via('호법', b, [start('영동고속도로'), exitR({ toward: ['동서울', '대전'] }), f({ toward: ['동서울'] }), merge('중부고속도로')]));
  assert.deepStrictEqual([go(EAST, forkL), go(W, forkR)], ['exit:녹색 fork:녹색', 'exit:분홍 fork:분홍']);
});
t('들어올 때의 이정표에 반대쪽 도시가 있어도(중부내륙 김천: ‘양평·충주’로 올라 남쪽으로) 달리는 방향의 줄: ‘대구’ 녹색', () => {
  const on = { m: 600, type: 18, names: [], hw: true, toward: ['양평', '충주'] };
  const r = route([local('가온로'), on, merge('중부내륙고속도로', 9000), exitR({ toward: ['대구', '대전'] }), forkL({ toward: ['대구', '구미'] }), merge('경부고속도로')].map(g => ({ brg: S, ...g })), X.offsetPt(J.김천, N, 11100));
  assert.strictEqual(gls(r), 'exit:녹색 fork:녹색');
});
t('지나온 도시의 방향(당진영덕 안동: 상주를 지나 동쪽으로) 줄을 쓰지 않음: ‘원주’ 녹색', () => {
  const on = { m: 600, type: 18, names: [], hw: true, toward: ['상주', '영덕'] };
  const r = route([local('가온로'), on, merge('서산영덕고속도로', 60000), exitR({ toward: ['원주', '대구'] }), forkL({ toward: ['원주'] }), merge('중앙고속도로')].map(g => ({ brg: EAST, ...g })), X.offsetPt(J.안동, W, 62100));
  assert.strictEqual(gls(r), 'exit:녹색 fork:녹색');
});
t('자료에 반대 방향 줄만 있으면(영동 양지: 강릉 방향만) 말하지 않음', () => {
  const go = b => gls(via('양지', b, [start('영동고속도로'), exitR({ toward: ['양지'] }), local('양지로')].map(g => ({ ...g }))));
  assert.deepStrictEqual([go(EAST), go(W)], ['exit:분홍', '']);
});
t('올라선 지 1 km 가 안 되어 방향을 모르면 갈래 쪽까지 맞을 때만(왼쪽 ‘서울’ → 녹색, 오른쪽 ‘서울’ → 분홍)', () => {
  const go = f => gls(via('신갈', EAST, [start('영동고속도로', 700), exitR({ toward: ['서울', '대전'] }), ...f, merge('경부고속도로')]));
  assert.strictEqual(go([forkL({ toward: ['서울'] })]), 'exit:녹색 fork:녹색');
  assert.strictEqual(go([forkR({ toward: ['서울'] })]), 'exit:분홍 fork:분홍');
  assert.strictEqual(gls(via('신갈', EAST, [start('영동고속도로', 700), exitR({ toward: ['서울'] }), merge('경부고속도로')])), '');
});
t('두 방향이 그 행선지를 같은 색으로 적은 곳(경부 안성: 음성 분홍)은 갈래 쪽이 달라도 그 색', () => {
  assert.strictEqual(gls(via('안성', S, [start('경부고속도로'), exitR({ toward: ['음성', '서평택'] }), forkL({ toward: ['음성', '서안성'] }), merge('평택제천고속도로')])), 'exit:분홍 fork:분홍');
});
t('본선을 그대로 가는 갈래(‘왼쪽 방향’, 갈라진 뒤에도 같은 고속도로)에는 나가는 선의 색을 붙이지 않음', () => {
  const stay = { ...forkL(), names: KO('수도권제1순환고속도로') };
  assert.strictEqual(gls(via('성남', S, [start('수도권제1순환고속도로'), stay, on('수도권제1순환고속도로')])), '');
  // 그 바로 뒤의 진짜 출구에는 붙는다
  assert.strictEqual(gls(via('신갈', S, [start('경부고속도로'), { ...forkL(), names: KO('경부고속도로') }, exitR({ toward: ['인천'] }), merge('영동고속도로')])), 'exit:녹색');
});
t('이정표가 선 갈래가 하나면 글자가 없는 줄도 그 쪽(동해 양양, 삼척 방향: 오른쪽 ‘춘천·서울’ → 분홍)', () => {
  const go = f => gls(via('양양', S, [start('동해고속도로'), exitR({ toward: ['춘천', '양양'] }), f, merge('서울양양고속도로')]));
  assert.strictEqual(go(forkR({ toward: ['춘천', '서울'] })), 'exit:분홍 fork:분홍');
  assert.strictEqual(go(forkR()), '');
});
t('갈림길 이름이 같아도 자리가 멀면(함양울산: 지도의 ‘울주분기점’ = 자료의 ‘서울주’) 그 줄을 쓰지 않음', () => {
  assert.strictEqual(X.glNear('함양울산', '울주', 'J', [129.106, 35.518]), false);
  assert.strictEqual(X.glNear('함양울산', '서울주', 'J', [129.106, 35.518]), true);
  assert.strictEqual(X.glNear('경부', '신갈', 'J', J.신갈), true);
  assert.strictEqual(X.glNear('남해', '진영', 'J', J.신갈), null, '자리를 모르는 분기점');
});
t('이름이 ‘창녕분기점’이면 같은 이름의 나들목 줄을 쓰지 않음', () => {
  assert.strictEqual(gls(via('창녕', N, [start('중부내륙고속도로'), exitR({ exitName: '창녕분기점' }), forkR({ toward: ['울산'] }), merge('함양울산고속도로')])), '');
});

console.log('두 고속도로가 두 번 만나는 곳, 다른 노선과 만나는 분기점');
t('경부·당진영덕(천안·청주): 자리로 가림 — 청주에서 ‘상주’ 분홍, 청주에서 경부로 갈 때 천안 줄(‘서울’ 녹색)을 쓰지 않음', () => {
  const r = via('청주', S, [start('경부고속도로'), exitR({ toward: ['상주'] }), merge('당진영덕고속도로')]);
  assert.strictEqual(gls(r), 'exit:분홍');
  assert.strictEqual(glOf(r).fac, '청주');
  assert.notStrictEqual((glOf(via('청주', EAST, [start('당진영덕고속도로'), forkL({ toward: ['서울', '목천'] }), merge('경부고속도로')])) || {}).fac, '천안');
  assert.strictEqual((glOf(via('천안', EAST, [start('당진영덕고속도로'), exitR({ toward: ['서울', '논산'] }), forkL({ toward: ['서울'] }), merge('경부고속도로')])) || {}).fac, '천안');
});
t('자료에 없는 고속도로로 갈 때, 다른 노선과 만나는 분기점(신갈 = 경부·영동)은 글자가 맞아도 고르지 않음', () => {
  const r = route([start('경부고속도로'), exitR({ toward: ['인천'] }), merge('가상고속도로')]);
  assert.strictEqual(gls(r), '');
});

console.log('나들목');
t('경부 천안 나들목(이름 ‘천안’, 이정표 ‘천안’) → 분홍', () => {
  for (const b of [N, S]) assert.strictEqual(gls(via('천안나들목', b, [start('경부고속도로'), exitR({ exitName: '천안', toward: ['천안', '아산'] }), local('천안대로')])), 'exit:분홍');
});
t('이정표 없이 한 줄만 칠한 나들목 → 그 색(나가는 길로 이끄는 선)', () => {
  const r = via('천안나들목', S, [start('경부고속도로'), exitR({ exitName: '천안IC' }), local('천안대로')]);
  assert.strictEqual(gls(r), 'exit:분홍');
  assert.strictEqual(glOf(r).how, 'only');
});
t('갈림길 이름이 없는 나들목은 이정표가 맞아도 붙이지 않음(다른 나들목일 수 있다)', () => {
  const r = route([start('경부고속도로'), exitR({ toward: ['천안'] }), local('천안대로')]);
  assert.strictEqual(gls(r), '');
});
t('자료에 없는 갈림길·노선, 일반 도로는 붙이지 않음', () => {
  assert.strictEqual(gls(route([start('경부고속도로'), exitR({ exitName: '없는나들목', toward: ['어디'] }), local('가상로')])), '');
  assert.strictEqual(gls(via('신갈', S, [start('가상고속도로'), exitR({ exitName: '신갈분기점', toward: ['인천'] }), merge('영동고속도로')])), '');
  assert.strictEqual(gls(route([local('세종대로'), { m: 800, type: 10, names: ['종로'], hw: false }, local('대학로')])), '');
});

console.log('나들목·분기점 위치(한국도로공사 자료)로 찾기');
// 광주대구 남원 나들목(자료: 한 줄 분홍, 글자 ‘남원’): 나들목 자리 동북동 6.6 km 에서 서남서로 6 km 달려
// 오른쪽 출구(나들목 자리 600 m 앞), 진출로는 나들목 자리를 지나 일반 도로로
const NAMWON = [127.398382, 35.429944];
const namwonSegs = (extra = {}) => [
  { m: 6000, type: 1, names: KO('광주대구고속도로'), hw: true, brg: 250 },
  { m: 600, type: 20, names: [], hw: true, brg: 250, ...extra },
  { m: 1200, type: 10, names: ['춘향로'], hw: false, brg: 250, kmh: 50 },
];
const namwon = extra => route(namwonSegs(extra), X.offsetPt(NAMWON, 70, 6600));
t('갈림길 이름 없이 나들목 자리로 남원 나들목 → 이정표 ‘남원’ 분홍', () => {
  const r = namwon({ toward: ['남원'] });
  assert.strictEqual(gls(r), 'exit:분홍');
  assert.strictEqual(glOf(r).fac, '남원');
});
t('이정표가 없어도 한 줄만 칠한 나들목이면 분홍', () => {
  const r = namwon();
  assert.strictEqual(gls(r), 'exit:분홍');
  assert.strictEqual(glOf(r).how, 'only');
});
t('같은 이름의 분기점 자료(남원 분기점: 녹색 순천·분홍 전주)를 나들목에 쓰지 않음', () => {
  const r = namwon({ toward: ['순천'] });
  assert.strictEqual(gls(r), '');      // 나들목 줄의 글자(남원)와 안 맞음 → 말하지 않음
});
t('나들목 자리에서 멀면(바다 위) 이름 없이는 모름', () => {
  assert.strictEqual(gls(route(namwonSegs({ toward: ['남원'] }))), '');
});

console.log('음성');
t('1.5 km 안의 안내와 ‘잠시 후’에만 ‘○○ 유도선을 따라 가세요’', () => {
  const r = via('신갈', S, [start('경부고속도로'), exitR({ exitName: '신갈분기점', toward: ['인천'] }), merge('영동고속도로')]);
  const s = r.steps.find(x => x.gl);
  const far = X.sayStep(s, 2000, { target: true }), mid = X.sayStep(s, 1000, { target: true }), soon = X.sayStep(s, 150, { soon: true, target: false });
  assert(!/유도선/.test(far), far);
  assert(/녹색 유도선을 따라 가세요$/.test(mid) && /^1킬로미터 앞에서 오른쪽 방향, 신갈분기점 인천 방면 출구입니다/.test(mid), mid);
  assert(/^잠시 후 .*출구입니다\. 녹색 유도선을 따라 가세요$/.test(soon), soon);
});
t('OSRM 경로도 이정표 글자를 모두 둠(signs)', () => {
  const o = X.normOsrm(F.osrmResponse().routes[0], 0);
  assert(o.steps.every(s => Array.isArray(s.signs) || s.kind === 'arrive'));
});

console.log(`\nunit-gl: ${n}개 통과${fails ? `, ${fails}개 실패` : ''}`);
if (fails) process.exit(1);
