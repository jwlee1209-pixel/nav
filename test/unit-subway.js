// 지하철 노선도(v4.0) 단위 시험: node test/unit-subway.js
//  · 자료(07g-subwaydata.js): 노선·역 수, 번호·좌표·색이 바른지, 노선마다 이어져 있는지(GTX-A 는 아직 두 토막),
//    2호선 순환·지선, 6호선 응암 고리, 갈래가 있는 노선의 끝 역·갈림 역(v7.6), 이름이 같은 역은 300m 안에서 하나로 묶였는지, 역 사이가 너무 멀지 않은지
//  · 가까운 역 찾기·역 이름·걷는 시간·장소 카드용 자료·지도용 GeoJSON(같은 구간을 지나는 노선 나란히)·배지 글자색
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
// 새 역은 여는 날부터 들어가므로(v7.3) 날짜를 고정하고 읽는다
const onDay = day => load(['00-util', '01-geo', '07g-subwaydata', '07h-subway', '12b-subway'], { Date: class extends Date { static now() { return Date.parse(day + 'T03:00:00Z'); } } });
const X = onDay('2026-12-24');
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const J = x => JSON.parse(JSON.stringify(x));    // vm 안에서 만든 배열·객체를 이쪽 것으로
const D = J(X.SUBWAY_DATA);
const ll = i => [D.st[i][1], D.st[i][2]];
const find = (name, line) => D.st.findIndex(s => s[0] === name && (!line || s[3].some(li => D.lines[li][0] === line)));
const lineNo = name => D.lines.findIndex(l => l[0] === name);
const hasEdge = (li, a, b) => D.lines[li][4].some(([x, y]) => (x === a && y === b) || (x === b && y === a));

console.log('자료');
t('기준일: 노선 2026-11-30, 역 2026-07-01', () => assert.deepStrictEqual(D.date, { route: '2026-11-30', stations: '2026-07-01' }));
t('노선 37개, 역 954곳(자료 950 + 새 역 4), 구간 1071개', () => assert.deepStrictEqual([D.lines.length, D.st.length, D.lines.reduce((s, l) => s + l[4].length, 0)], [37, 954, 1071]));
t('새 역(v7.3): 인천1호선 계양~아라~신검단중앙~검단호수공원, 대경선 왜관~북삼~사곡(왜관~사곡은 끊음), 번호는 맨 뒤에', () => {
  const i1 = lineNo('인천1호선'), dg = lineNo('대경선'), s = n => find(n);
  assert.deepStrictEqual(D.st.slice(950).map(x => x[0]), ['아라', '신검단중앙', '검단호수공원', '북삼']);
  assert(hasEdge(i1, find('계양', '인천1호선'), s('아라')) && hasEdge(i1, s('아라'), s('신검단중앙')) && hasEdge(i1, s('신검단중앙'), s('검단호수공원')));
  assert(hasEdge(dg, s('왜관'), s('북삼')) && hasEdge(dg, s('북삼'), s('사곡')) && !hasEdge(dg, s('왜관'), s('사곡')));
  assert(X.hav(ll(s('검단호수공원')), ll(s('신검단중앙'))) < 1500 && X.hav(ll(s('북삼')), ll(s('사곡'))) < 6000);
});
t('여는 날부터: 12월 30일에는 양산선이 없고 31일부터 7역, 부산 2호선은 양산중앙까지(환승)', () => {
  const a = J(onDay('2026-12-30').SUBWAY_DATA), b = J(onDay('2026-12-31').SUBWAY_DATA);
  assert.deepStrictEqual([a.lines.length, a.st.length], [37, 954]);
  assert.deepStrictEqual([b.lines.length, b.st.length], [38, 960]);
  const y = b.lines[37], nm = i => b.st[i][0], on = n => b.st.find(x => x[0] === n)[3].map(li => b.lines[li][0]);
  assert.deepStrictEqual(y.slice(0, 4), ['양산선', '양산', '#59C3B8', '부산']);
  assert.deepStrictEqual(y[4].map(([p, q]) => nm(p) + '-' + nm(q)), ['노포-사송', '사송-내송', '내송-양산시청', '양산시청-양산중앙', '양산중앙-신기', '신기-북정']);
  assert.deepStrictEqual([on('노포'), on('양산중앙'), on('양산')], [['부산 1호선', '양산선'], ['양산선', '부산 2호선'], ['부산 2호선']]);
  assert.deepStrictEqual(b.st.slice(0, 954).map(x => x[0]), D.st.map(x => x[0]));       // 앞의 번호는 그대로
});
t('한국 날짜로: 세계 표준시로 30일 15시(한국 31일 0시)부터', () => {
  assert.deepStrictEqual([X.kstDay(Date.parse('2026-12-30T14:59:00Z')), X.kstDay(Date.parse('2026-12-30T15:00:00Z'))], ['2026-12-30', '2026-12-31']);
});
t('두 번 넣어도 그대로, 자료에 이미 있는 역이면 넣지 않음', () => {
  const c = J(D);
  assert.strictEqual(X.subwayAdd(c, '2026-12-24'), 0);
  assert.deepStrictEqual(c, D);
});
t('권역: 수도권 25 · 부산 6 · 대구 4 · 대전 1 · 광주 1', () => {
  const n = {};
  for (const l of D.lines) n[l[3]] = (n[l[3]] || 0) + 1;
  assert.deepStrictEqual(n, { 수도권: 25, 부산: 6, 대구: 4, 대전: 1, 광주: 1 });
});
t('노선마다 이름·배지 글(1~2자)·색(#RRGGBB), 이름은 겹치지 않음', () => {
  for (const l of D.lines) assert(l[0] && /^.{1,2}$/u.test(l[1]) && /^#[0-9A-F]{6}$/.test(l[2]), JSON.stringify(l.slice(0, 4)));
  assert.strictEqual(new Set(D.lines.map(l => l[0])).size, D.lines.length);
});
t('역: 이름, 국내 좌표(소수 다섯째 자리), 지나는 노선 하나 이상', () => {
  for (const s of D.st) {
    assert(s[0] && s[1] > 124 && s[1] < 132 && s[2] > 33 && s[2] < 39.5, JSON.stringify(s));
    assert(s[3].length && s[3].every(li => li >= 0 && li < D.lines.length), s[0]);
    assert(Math.abs(s[1] * 1e5 - Math.round(s[1] * 1e5)) < 1e-6 && Math.abs(s[2] * 1e5 - Math.round(s[2] * 1e5)) < 1e-6, s[0]);
  }
});
t('구간: 역 번호가 바르고, 양 끝 역에 그 노선이 적혀 있고, 같은 구간이 두 번 나오지 않음', () => {
  D.lines.forEach((l, li) => {
    const seen = new Set();
    for (const [a, b] of l[4]) {
      assert(a !== b && D.st[a] && D.st[b], `${l[0]} ${a}-${b}`);
      assert(D.st[a][3].includes(li) && D.st[b][3].includes(li), `${l[0]} ${D.st[a][0]}-${D.st[b][0]}`);
      const k = a < b ? a + '-' + b : b + '-' + a;
      assert(!seen.has(k), `${l[0]} ${k}`); seen.add(k);
    }
  });
});
t('노선에 적힌 역은 모두 그 노선 구간에 들어 있음', () => {
  D.lines.forEach((l, li) => {
    const on = new Set(l[4].flat());
    D.st.forEach((s, i) => { if (s[3].includes(li)) assert(on.has(i), `${l[0]} ${s[0]}`); });
  });
});
t('노선마다 한 줄로 이어짐(GTX-A 만 아직 두 토막: 운정중앙~서울역, 수서~동탄)', () => {
  const parts = {};
  D.lines.forEach((l, li) => {
    const adj = new Map();
    for (const [a, b] of l[4]) { (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); }
    const seen = new Set(); let n = 0;
    for (const s of adj.keys()) {
      if (seen.has(s)) continue;
      n++; const q = [s]; seen.add(s);
      while (q.length) for (const y of adj.get(q.pop())) if (!seen.has(y)) { seen.add(y); q.push(y); }
    }
    if (n !== 1) parts[l[0]] = n;
  });
  assert.deepStrictEqual(parts, { 'GTX-A': 2 });
  const g = lineNo('GTX-A');
  assert(!hasEdge(g, find('동탄'), find('서울역', 'GTX-A')));
});
t('이웃한 역 사이는 20km 안(가장 먼 곳: 대경선 서대구~왜관)', () => {
  let mx = [0];
  D.lines.forEach(l => { for (const [a, b] of l[4]) { const d = X.hav(ll(a), ll(b)); if (d > mx[0]) mx = [d, l[0], D.st[a][0], D.st[b][0]]; } });
  assert(mx[0] < 20000, JSON.stringify(mx));
  assert.deepStrictEqual(mx.slice(1).sort(), ['대경선', '서대구', '왜관'].sort());
});
t('이름이 같은 역은 300m 안이면 하나로 묶임(서울역: 1·4·경의중앙선 / 공항철도·GTX-A 는 따로)', () => {
  for (let i = 0; i < D.st.length; i++) for (let j = i + 1; j < D.st.length; j++)
    if (D.st[i][0] === D.st[j][0]) assert(X.hav(ll(i), ll(j)) > 300, D.st[i][0]);
  const seoul = D.st.filter(s => s[0] === '서울역').map(s => s[3].map(li => D.lines[li][0]).join('/'));
  assert.deepStrictEqual(seoul, ['1호선/4호선/경의중앙선', '공항철도/GTX-A']);
});
t('환승역: 시청 1·2호선, 신설동 1·2·우이신설선, 김포공항 5·9·공항철도·김포골드라인, 서면 부산 1·2호선', () => {
  const lines = (n, l) => D.st[find(n, l)][3].map(li => D.lines[li][0]);
  assert.deepStrictEqual(lines('시청', '1호선'), ['1호선', '2호선']);
  assert.deepStrictEqual(lines('신설동'), ['1호선', '2호선', '우이신설선']);
  assert.deepStrictEqual(lines('김포공항', '5호선'), ['5호선', '9호선', '공항철도', '김포골드라인']);
  assert.deepStrictEqual(lines('서면'), ['부산 1호선', '부산 2호선']);
});
t('2호선: 순환(시청~을지로입구 이어짐)과 두 지선(신도림~도림천~까치산, 성수~용답~신설동)', () => {
  const l2 = lineNo('2호선'), e = D.lines[l2][4], on = new Set(e.flat());
  assert.strictEqual(e.length, on.size);                       // 구간 수 = 역 수 → 고리가 하나
  assert(hasEdge(l2, find('시청', '2호선'), find('을지로입구')));
  assert(hasEdge(l2, find('신도림'), find('도림천')) && hasEdge(l2, find('성수'), find('용답')));
  const deg = i => e.filter(p => p.includes(i)).length;
  assert.deepStrictEqual([deg(find('신도림')), deg(find('성수')), deg(find('까치산')), deg(find('신설동'))], [3, 3, 1, 1]);
});
// 순번만 보고 잇다가 엉뚱한 역과 이어졌던 두 곳(v7.6)
const chain = (line, names) => { const li = lineNo(line), n = names.map(x => find(x, line)); return names.slice(1).map((x, k) => (n[k] >= 0 && n[k + 1] >= 0 && hasEdge(li, n[k], n[k + 1]) ? '' : names[k] + '―' + x)).filter(Boolean); };
t('2호선 본선은 43역이 차례로 한 바퀴(v7.6: 한양대 ― 뚝섬, 용답은 지선에만)', () => {
  const ring = '시청 을지로입구 을지로3가 을지로4가 동대문역사문화공원 신당 상왕십리 왕십리 한양대 뚝섬 성수 건대입구 구의 강변 잠실나루 잠실 잠실새내 종합운동장 삼성 선릉 역삼 강남 교대 서초 방배 사당 낙성대 서울대입구 봉천 신림 신대방 구로디지털단지 대림 신도림 문래 영등포구청 당산 합정 홍대입구 신촌 이대 아현 충정로'.split(' ');
  assert.strictEqual(new Set(ring).size, 43);
  assert.deepStrictEqual(chain('2호선', [...ring, '시청']), []);
  assert.deepStrictEqual([chain('2호선', ['성수', '용답', '신답', '용두', '신설동']), chain('2호선', ['신도림', '도림천', '양천구청', '신정네거리', '까치산'])], [[], []]);
  assert(!hasEdge(lineNo('2호선'), find('한양대', '2호선'), find('용답', '2호선')));
});
t('6호선 응암 고리(v7.6): 응암 ― 역촌 ― 불광 ― 독바위 ― 연신내 ― 구산 ― 응암, 새절은 응암과', () => {
  assert.deepStrictEqual(chain('6호선', ['응암', '역촌', '불광', '독바위', '연신내', '구산', '응암', '새절', '증산']), []);
  assert(!hasEdge(lineNo('6호선'), find('구산', '6호선'), find('새절', '6호선')));
});
// 자료를 새로 만들 때 엉뚱한 역과 이어지면 여기서 걸린다(2027-01-01 에 다른 공개 자료의 역 이음과 견주어 확인)
t('갈래·고리가 있는 노선은 일곱뿐이고 끝 역·갈림 역이 맞음, 나머지 30개 노선은 한 줄', () => {
  const want = { '1호선': '광명 서동탄 신창 연천 인천|구로 금천구청 병점', '2호선': '까치산 신설동|성수 신도림', '5호선': '마천 방화 하남검단산|강동', '6호선': '신내|응암',
    '경의중앙선': '도라산 서울역 지평|가좌', '경춘선': '광운대 청량리 춘천|상봉', 'GTX-A': '동탄 서울역 수서 운정중앙|' };
  const got = {};
  for (const l of D.lines) {
    const n = {};
    for (const i of l[4].flat()) n[i] = (n[i] || 0) + 1;
    const pick = f => Object.keys(n).filter(i => f(n[i])).map(i => D.st[i][0]).sort();
    const ends = pick(k => k === 1), forks = pick(k => k > 2);
    if (ends.length !== 2 || forks.length || l[4].length !== Object.keys(n).length - 1) got[l[0]] = ends.join(' ') + '|' + forks.join(' ');
  }
  assert.deepStrictEqual(got, want);
});
t('같은 이름의 노선이 여러 도시에: ‘부산 1호선’·‘대구 1호선’처럼 도시 이름을 붙임', () => {
  for (const c of ['부산', '대구', '대전', '광주']) assert(lineNo(c + ' 1호선') >= 0, c);
  assert.strictEqual(lineNo('1호선'), 0);
});

console.log('가까운 역');
const A = { lon: F.P.A[0], lat: F.P.A[1] };
const near = J(X.nearStations(A));
t('서울시청 앞(시험 출발점): 시청역(1·2호선)이 가장 가깝고 400m 안', () => {
  assert.strictEqual(D.st[near[0].i][0], '시청');
  assert(near[0].d < 400, near[0].d);
});
t('3km 안 6곳까지, 가까운 차례', () => {
  assert.strictEqual(near.length, 6);
  assert(near.every((x, k) => x.d <= X.SUB_NEAR_M && (!k || x.d >= near[k - 1].d)));
});
t('n·within 바꾸기: 3곳만, 500m 안만', () => {
  assert.strictEqual(X.nearStations(A, { n: 3 }).length, 3);
  assert(J(X.nearStations(A, { within: 500 })).every(x => x.d <= 500));
});
t('3km 안에 역이 없으면 가장 가까운 한 곳(바다 가운데 → 거리 3km 넘음)', () => {
  const r = J(X.nearStations({ lon: 125.5, lat: 36.0 }));
  assert.strictEqual(r.length, 1);
  assert(r[0].d > X.SUB_NEAR_M);
});
t('부산 서면 → 서면역(부산 1·2호선)', () => {
  const s = D.st[find('서면')], r = J(X.nearStations({ lon: s[1] + 0.0004, lat: s[2] }));
  assert.strictEqual(r[0].i, find('서면'));
  assert.strictEqual(X.subLinesText(r[0].i), '부산 1호선 · 부산 2호선');
});

console.log('이름·걷는 시간·장소');
t('역 이름에 ‘역’을 붙임(서울역은 그대로)', () => {
  assert.strictEqual(X.subName(find('시청', '1호선')), '시청역');
  assert.strictEqual(X.subName(find('서울역', '1호선')), '서울역');
});
t('노선 글: 시청(서울) ‘1호선 · 2호선’, 시청(대전) ‘대전 1호선’', () => {
  assert.strictEqual(X.subLinesText(find('시청', '1호선')), '1호선 · 2호선');
  assert.strictEqual(X.subLinesText(find('시청', '대전 1호선')), '대전 1호선');
});
t('걸어서 몇 분: 곧은 거리 ×1.25, 시속 4.5km, 적어도 1분', () => {
  assert.deepStrictEqual([10, 280, 600, 1000, 3000].map(X.subWalkMin), [1, 5, 10, 17, 50]);
});
t('장소 카드용: 이름·분류·노선·좌표·역 번호', () => {
  const i = find('시청', '1호선');
  assert.deepStrictEqual(J(X.stationPlace(i)), { name: '시청역', cat: '지하철역', addr: '1호선 · 2호선', lat: D.st[i][2], lon: D.st[i][1], sub: i });
});

console.log('지도 그림(GeoJSON)');
const geo = J(X.subwayGeo());
const stF = geo.features.filter(f => f.properties.k === 'st'), lnF = geo.features.filter(f => f.properties.k === 'line');
t('역 점 954개(환승역은 n 이 노선 수), 노선 선은 구간마다 노선 하나씩 1071개', () => {
  assert.deepStrictEqual([stF.length, lnF.length], [954, 1071]);
  const k = find('김포공항', '5호선');
  assert.strictEqual(stF.find(f => f.properties.i === k).properties.n, 4);
  assert(lnF.every(f => f.geometry.coordinates.length === 2));
});
t('같은 구간을 지나는 노선은 o 로 나란히(가운데를 0 으로 고르게 벌림)', () => {
  const by = new Map();
  for (const f of lnF) {
    const c = f.geometry.coordinates, k = JSON.stringify(c[0] < c[1] ? c : [...c].reverse());
    if (!by.has(k)) by.set(k, []); by.get(k).push(f.properties);
  }
  const multi = [...by.values()].filter(v => v.length > 1);
  assert.strictEqual(multi.length, 20);
  for (const v of multi) {
    const o = v.map(p => p.o).sort((a, b) => a - b);
    assert.strictEqual(o.reduce((s, x) => s + x, 0), 0);
    assert(o.every((x, k) => !k || x - o[k - 1] === 1), JSON.stringify(o));
  }
  const three = multi.find(v => v.length === 3).map(p => D.lines[p.li][0]).sort();
  assert.deepStrictEqual(three, ['1호선', '경의중앙선', '경춘선'].sort());      // 청량리~회기
  assert(lnF.filter(f => !multi.some(v => v.includes(f.properties))).every(f => f.properties.o === 0));
});
t('선 색은 노선 색', () => assert(lnF.every(f => f.properties.c === D.lines[f.properties.li][2])));

console.log('배지 글자색');
t('밝은 노선 색(노랑·연두)은 짙은 글자, 짙은 색(파랑·초록·보라)은 흰 글자', () => {
  assert.deepStrictEqual(['#FFB100', '#B7C452', '#F5A200'].map(X.inkOn), ['#141A22', '#141A22', '#141A22']);
  assert.deepStrictEqual(['#0052A4', '#00A84D', '#8652A1', '#D4003B'].map(X.inkOn), ['#FFFFFF', '#FFFFFF', '#FFFFFF', '#FFFFFF']);
});

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
