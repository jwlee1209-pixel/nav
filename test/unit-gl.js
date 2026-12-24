// 노면 색깔 유도선(v3.3) 시험: node test/unit-gl.js
//  · 이름 줄이기(OSM 고속도로·갈림길 이름 ↔ 한국도로공사 노선명·시설물 명칭)
//  · 실제 자료(현황 2026-08-11)로 갈림길 찾기·색 고르기: 갈림길 이름, 두 노선이 만나는 분기점, 글자·방향·갈래 쪽
//  · 확실하지 않으면 붙이지 않음(다른 방면, 이름 없는 나들목, 자료에 없는 노선)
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
// 이름으로 찾는 시험은 둘레에 실제 나들목이 없는 바다 위 가짜 선으로(나들목 위치로 찾는 것은 아래 따로)
const SEA = [124.8, 35.5];
const route = (segs, at = SEA) => X.normValhalla(F.xtrip(segs, at), 0);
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
  const r = route([start('경부고속도로'), exitR({ exitName: '신갈분기점', toward: ['인천'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), 'exit:녹색');
  const g = glOf(r);
  assert(g.fac === '신갈' && g.road === '경부' && g.how === 'text' && g.say === '녹색' && /^#/.test(g.hex), JSON.stringify(g));
});
t('갈림길 이름이 없어도 경부 → 영동이면 신갈(두 노선이 만나는 분기점)', () => {
  const r = route([start('경부고속도로'), exitR({ toward: ['원주'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), 'exit:분홍');
});
t('출구 이정표에 두 방면, 진출로 안 갈래 ‘인천’ 왼쪽 → 녹색(출구·갈래 둘 다)', () => {
  const r = route([start('경부고속도로'), exitR({ toward: ['인천', '원주'] }), forkL({ toward: ['인천'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), 'exit:녹색 fork:녹색');
});
t('이정표가 없으면 두 줄 칠한 곳은 마지막 갈래 쪽: 왼쪽 녹색 · 오른쪽 분홍', () => {
  const L = route([start('경부고속도로'), exitR(), forkL(), merge('영동고속도로')]);
  const R = route([start('경부고속도로'), exitR(), forkR(), merge('영동고속도로')]);
  assert.strictEqual(gls(L), 'exit:녹색 fork:녹색');
  assert.strictEqual(gls(R), 'exit:분홍 fork:분홍');
  assert.strictEqual(glOf(L).how, 'side');
});
t('노선 번호(‘50’)만 적힌 이정표는 방면이 없는 것으로 봄(갈래 쪽으로)', () => {
  const r = route([start('경부고속도로'), exitR({ branch: ['50'] }), forkL({ branch: ['50'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), 'exit:녹색 fork:녹색');
});
t('뒤 갈래 이정표가 자료 글자와 안 맞으면(‘강릉’) 앞 출구의 ‘인천’으로 고르지 않음', () => {
  const r = route([start('경부고속도로'), exitR({ toward: ['인천', '강릉'] }), forkR({ toward: ['강릉'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), '');
});
t('이정표 방면이 자료 글자에 없으면(‘수원’) 붙이지 않음', () => {
  const r = route([start('경부고속도로'), exitR({ exitName: '신갈분기점', toward: ['수원'] }), merge('영동고속도로')]);
  assert.strictEqual(gls(r), '');
});

console.log('분기점: 방향에 따라 바뀌는 곳(영동 신갈: 강릉 방향 녹색 서울판교·분홍 대전수원, 인천 방향은 반대)');
t('들어올 때 이정표 ‘강릉’ → 강릉 방향 줄 → ‘서울’ 녹색', () => {
  const r = route([local('동수원로'), { m: 600, type: 18, names: [], hw: true, toward: ['강릉'] }, merge('영동고속도로', 6000), exitR({ toward: ['서울'] }), merge('경부고속도로')]);
  assert.strictEqual(gls(r), 'exit:녹색');
});
t('들어온 방향을 모르면 마지막 갈래 쪽으로 가림(왼쪽 ‘서울’ → 녹색, 오른쪽 ‘서울’ → 분홍)', () => {
  const L = route([start('영동고속도로'), exitR({ toward: ['서울', '대전'] }), forkL({ toward: ['서울'] }), merge('경부고속도로')]);
  const R = route([start('영동고속도로'), exitR({ toward: ['서울', '대전'] }), forkR({ toward: ['서울'] }), merge('경부고속도로')]);
  assert.strictEqual(gls(L), 'exit:녹색 fork:녹색');
  assert.strictEqual(gls(R), 'exit:분홍 fork:분홍');
});
t('글자가 맞아도 색이 갈리고 가릴 것이 없으면(단계 하나·방향 모름) 붙이지 않음', () => {
  const r = route([start('영동고속도로'), { m: 500, type: 22, names: [], hw: true, toward: ['서울'] }, merge('경부고속도로')]);
  assert.strictEqual(gls(r), '');
});
t('두 노선이 만나는 분기점이 둘이면(경부·당진영덕: 천안·청주) 글자가 맞는 곳(‘상주’ → 청주, 분홍)', () => {
  const r = route([start('경부고속도로'), exitR({ toward: ['상주'] }), merge('당진영덕고속도로')]);
  assert.strictEqual(gls(r), 'exit:분홍');
  assert.strictEqual(glOf(r).fac, '청주');
});
t('자료에 없는 고속도로로 갈 때, 다른 노선과 만나는 분기점(신갈 = 경부·영동)은 글자가 맞아도 고르지 않음', () => {
  const r = route([start('경부고속도로'), exitR({ toward: ['인천'] }), merge('가상고속도로')]);
  assert.strictEqual(gls(r), '');
});
t('영동 → 호법 → 중부(동서울): 두 노선이 만나는 분기점, 갈래 쪽으로', () => {
  const r = route([start('영동고속도로'), exitR({ toward: ['동서울', '대전'] }), forkL({ toward: ['동서울'] }), merge('중부고속도로')]);
  assert.strictEqual(gls(r), 'exit:녹색 fork:녹색');
});

console.log('나들목');
t('경부 천안 나들목(이름 ‘천안’, 이정표 ‘천안’) → 분홍', () => {
  const r = route([start('경부고속도로'), exitR({ exitName: '천안', toward: ['천안', '아산'] }), local('천안대로')]);
  assert.strictEqual(gls(r), 'exit:분홍');
});
t('이정표 없이 한 줄만 칠한 나들목 → 그 색(나가는 길로 이끄는 선)', () => {
  const r = route([start('경부고속도로'), exitR({ exitName: '천안IC' }), local('천안대로')]);
  assert.strictEqual(gls(r), 'exit:분홍');
  assert.strictEqual(glOf(r).how, 'only');
});
t('갈림길 이름이 없는 나들목은 이정표가 맞아도 붙이지 않음(다른 나들목일 수 있다)', () => {
  const r = route([start('경부고속도로'), exitR({ toward: ['천안'] }), local('천안대로')]);
  assert.strictEqual(gls(r), '');
});
t('자료에 없는 갈림길·노선, 일반 도로는 붙이지 않음', () => {
  assert.strictEqual(gls(route([start('경부고속도로'), exitR({ exitName: '없는나들목', toward: ['어디'] }), local('가상로')])), '');
  assert.strictEqual(gls(route([start('가상고속도로'), exitR({ exitName: '신갈분기점', toward: ['인천'] }), merge('영동고속도로')])), '');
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
  const r = route([start('경부고속도로'), exitR({ exitName: '신갈분기점', toward: ['인천'] }), merge('영동고속도로')]);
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
