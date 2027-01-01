// 지하철 승강장의 계단 자리(빠른 하차) 자료 만들기(v7.5):
//   node tools/doors.js <빠른하차.json> <빠른하차 역 목록.json> <선로 모양.json> [--date=자료 기준일] [--check(쓰지 않고 점검만)]
//  · 빠른하차: 서울교통공사_빠른하차정보(공공데이터포털 15143840, 이용허락범위 제한 없음)를 역마다 묶은 것
//      { 역 id: { stairs: [{ doorNumber: '3-2', direction: 'up|down', towardLabel: '다음 역' }] } } — 계단·에스컬레이터 앞에 서는 문
//  · 역 목록: [{ id, name, line: '1'~'7' }] — 위 id 의 역 이름과 노선
//  · 선로 모양: { '2호선': [[[경도, 위도], …], …] } — OpenStreetMap 의 선로(© OpenStreetMap contributors, ODbL). 승강장이 놓인 방향을 재는 데만 쓴다
//  · 위 자료에 없는 역(4호선 코레일 구간·진접선, 신분당선, 새로 연 역)은 에스컬레이터 자리만 안다 → 아래 ESC
// 결과: src/js/07l-exitdoors.js 의 EXIT_DOORS — 노선마다 '역이름:방위:문들/반대쪽 문들' 을 빈칸으로 이은 글
//   방위: 첫째 묶음의 열차가 가는 쪽(북 0, 동 90). 둘째 묶음은 그 반대쪽으로 가는 열차
//   문: 1-1 은 a, 1-2 는 b, … 10-4 는 N. 1-1 은 늘 가는 쪽의 맨 앞
//   앞에 ~ 가 붙으면 에스컬레이터 자리만 아는 역, 이름 뒤의 *4 는 그 역에 서는 열차의 칸 수(노선과 다를 때)
const fs = require('fs'), path = require('path');
const ARG = process.argv.slice(2).filter(a => !a.startsWith('--')), OPT = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v === undefined ? true : v]; }));
const OUT = path.join(__dirname, '..', 'src', 'js', '07l-exitdoors.js');
const J = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\ufeff/, ''));

// 에스컬레이터 자리만 아는 역: ‘역 다음역 문 … 다음역 문 …’ (다음 역 자리에 제 이름을 적은 것은 종점에 닿는 열차)
//  4호선·신분당선: 국가철도공단_역사별 에스컬레이터 현황(철도산업정보센터, 2026-12-30) · 2·5·7·8호선: 서울교통공사_빠른하차정보의 에스컬레이터
//  갈아타는 다른 노선의 승강장, 방향이 뚜렷하지 않은 줄은 뺐다
const ESC = {
  '2호선': '용두 신설동 2-4 신답 3-1',
  '4호선': '진접 진접 2-3 9-1 오남 9-2 2-4|오남 진접 4-4 별내별가람 7-1|별내별가람 불암산 5-4 3-2 8-1 오남 6-1 8-3 3-1|불암산 별내별가람 3-1|경마공원 선바위 6-2 대공원 5-3|대공원 경마공원 7-3 과천 4-2|과천 대공원 6-4 정부과천청사 5-1|평촌 인덕원 7-1 범계 4-4|범계 평촌 4-4 금정 7-1|산본 금정 5-2 수리산 6-3|수리산 산본 5-4 대야미 6-1|대야미 수리산 4-1 반월 7-4|반월 상록수 5-3|상록수 반월 4-4 한대앞 4-2|한대앞 상록수 4-1 중앙 7-4|안산 초지 4-4 신길온천 7-1',
  '5호선': '강일 상일동 2-3 7-2 미사 7-2 2-3|미사 강일 3-4 6-1 하남풍산 6-1 3-4|하남풍산 미사 3-3 6-1 하남시청 6-2 3-4|하남시청 하남풍산 3-3 6-2 하남검단산 6-2 3-3|하남검단산 하남시청 6-2 2-4 하남검단산 3-3 7-1',
  '7호선': '대림 신풍 8-4 남구로 1-1|신대방삼거리 장승배기 3-4 보라매 3-4|장승배기 상도 3-3 신대방삼거리 4-4|온수 천왕 1-1 8-4 까치울 8-4 1-1',
  '8호선': '암사역사공원 장자호수공원 2-4 암사 5-1|가락시장 송파 6-4 문정 1-1|복정 장지 5-2 남위례 2-2|남위례 산성 5-1|산성 남위례 6-2 1-3 남한산성입구 1-3 6-2',
  '신분당선': '신사 신사 3-2 4-3|논현 신사 2-1 신논현 1-4|신논현 논현 6-2 2-2 1-1 강남 5-3 1-3 6-4|강남 신논현 6-4 3-3 양재 4-2 1-1|양재시민의숲 양재 6-4 4-2 1-1 청계산입구 6-4 3-3 1-1|청계산입구 양재시민의숲 6-3 3-1 1-1 판교 6-4 4-4 1-2|판교 청계산입구 6-4 3-3 정자 4-2 1-1|정자 판교 5-4 2-4|미금 정자 4-1 동천 3-4|동천 미금 5-4 2-1 수지구청 5-4 2-1|수지구청 동천 5-4 2-1 성복 5-4 2-1|성복 수지구청 5-4 2-1 상현 5-4 2-1|상현 성복 5-4 2-1 광교중앙 5-4 2-1|광교중앙 상현 2-3 광교 5-2|광교 광교 6-1',
};
// 칸 수(노선, 그 노선 안에서 다른 역)
const CARS = { '1호선': 10, '2호선': 10, '3호선': 10, '4호선': 10, '5호선': 8, '6호선': 8, '7호선': 8, '8호선': 6, '신분당선': 6 };
const CARS_AT = { '2호선 용답': 4, '2호선 신답': 4, '2호선 용두': 4, '2호선 신설동': 4, '2호선 도림천': 6, '2호선 양천구청': 6, '2호선 신정네거리': 6, '2호선 까치산': 6 };
// 2호선은 자료의 ‘○○ 방면’이 실제 가는 쪽과 반대로 적혀 있다(다른 노선, 서울교통공사 환승정보의 문 번호와 견줘 확인) → 거꾸로 읽는다. 신대방만 바로 적혀 있다
const FLIP = (line, name) => line === '2호선' && name !== '신대방';
// 신도림: 양쪽 승강장의 계단이 한쪽에 몰려 적혀 있다(앞뒤가 똑같은 모양) → 바깥 계단 네 곳을 양쪽에 함께 쓴다
const FIX = { '2호선 신도림': ['2-2 4-2 7-3 9-2', '2-2 4-2 7-3 9-2'] };
// 2호선 신설동(지선 종점): 떠나는 쪽 승강장의 계단만 적혀 있다
const SKIP = new Set(['2호선 신설동']);
const ALIAS = { 당고개: '불암산', 뚝섬유원지: '자양', 신천: '잠실새내', 이수: '총신대입구' };

const nk = s => { const n = String(s || '').replace(/\([^)]*\)/g, '').replace(/[\s.·]/g, '').replace(/(.)역$/, '$1'); return ALIAS[n] || n; };
const doorIdx = d => { const m = String(d).match(/^(\d{1,2})-([1-4])$/); return m ? (+m[1] - 1) * 4 + (+m[2] - 1) : -1; };
const CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMN';

// ── 역 자리(앱의 노선도 자료)와 선로 방향 ──
const SD = new Function(fs.readFileSync(path.join(__dirname, '..', 'src', 'js', '07g-subwaydata.js'), 'utf8') + ';return SUBWAY_DATA')();
const KX = 88500, KY = 111000, xy = (lon, lat) => [(lon - 127) * KX, (lat - 37.5) * KY];
const ST = {};
SD.lines.forEach((l, li) => { if (CARS[l[0]]) SD.st.forEach(s => { if (s[3].includes(li)) (ST[l[0]] = ST[l[0]] || {})[nk(s[0])] = xy(s[1], s[2]); }); });
let TRK = {};
function nearTrack(L, p) {
  let b = null;
  for (const l of L) for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i], c = l[i + 1], dx = c[0] - a[0], dy = c[1] - a[1], q = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / q));
    const x = a[0] + dx * t, y = a[1] + dy * t, d = Math.hypot(p[0] - x, p[1] - y);
    if (!b || d < b.d) b = { d, l, i, x, y };
  }
  return b;
}
function walkTrack(n, m) {
  let r = Math.abs(m), p = [n.x, n.y];
  const s = Math.sign(m);
  for (let j = s > 0 ? n.i + 1 : n.i; j >= 0 && j < n.l.length; j += s) {
    const d = Math.hypot(n.l[j][0] - p[0], n.l[j][1] - p[1]);
    if (d >= r) return [p[0] + (n.l[j][0] - p[0]) * r / d, p[1] + (n.l[j][1] - p[1]) * r / d];
    r -= d; p = n.l[j];
  }
  return p;
}
// 역에서 선로가 놓인 방향(단위 벡터): 앞뒤 80m. 역 자리가 선로에서 멀면(5호선 마곡) 앞뒤 역을 이은 방향
function axis(line, p, labels) {
  const n = TRK[line] && nearTrack(TRK[line], p), e = labels.map(x => ST[line][nk(x)]);
  const [a, b] = n && n.d <= 150 ? [walkTrack(n, -80), walkTrack(n, 80)] : e;
  if (!a || !b) return null;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
}
const warn = [];
// 이름표(다음 역)로 가는 쪽의 부호. 제 이름이면(종점에 닿는 열차) 다른 쪽 이웃 other 에서 오는 쪽
function side(line, name, label, u, other) {
  const p = ST[line][name], t = nk(label), self = t === name, q = ST[line][self ? nk(other) : t];
  if (!q) { warn.push(`${line} ${name}: 옆 역 자리를 모름 ${label}`); return 0; }
  const c = (q[0] - p[0]) * u[0] + (q[1] - p[1]) * u[1];
  if (Math.abs(c) < 60) warn.push(`${line} ${name} → ${label}: 선로와 거의 직각(${Math.round(c)}m)`);
  return Math.sign(c) * (self ? -1 : 1);
}
// 한 역을 글로: g = [[이름표, 문들], [이름표, 문들]]
function pack(line, name, g, esc) {
  const p = ST[line] && ST[line][name];
  if (!p) { warn.push(`${line} ${name}: 역 자리를 모름`); return ''; }
  const u = axis(line, p, g.map(x => x[0]));
  if (!u) { warn.push(`${line} ${name}: 선로를 모름`); return ''; }
  const cars = CARS_AT[`${line} ${name}`] || CARS[line];
  const lab = g.map(x => x[0]), other = i => lab[1 - i] || neighbor(line, name, u);
  let s = g.map((x, i) => (x[0] ? side(line, name, x[0], u, other(i)) * (FLIP(line, name) ? -1 : 1) : 0));
  if (s[0] && s[0] === s[1]) { warn.push(`${line} ${name}: 두 방향이 같은 쪽(${lab.join(', ')})`); return ''; }
  if (!s[0] && !s[1]) { warn.push(`${line} ${name}: 방향을 모름`); return ''; }
  const s0 = s[0] || -s[1];
  const enc = list => {
    const v = [...new Set(list.map(doorIdx))].sort((a, b) => a - b);
    if (v.some(x => x < 0 || x >= cars * 4)) warn.push(`${line} ${name}: 문 번호가 이상함 ${list.join(' ')}`);
    return v.filter(x => x >= 0 && x < cars * 4).map(x => CH[x]).join('');
  };
  const a = enc(g[0][1]), b = enc(g[1][1]);
  if (!a && !b) return '';
  const h = (Math.round(Math.atan2(u[0] * s0, u[1] * s0) * 180 / Math.PI) + 360) % 360;
  return `${esc ? '~' : ''}${name}${cars !== CARS[line] ? '*' + cars : ''}:${h}:${a}/${b}`;
}
// 이름표가 제 이름 하나뿐인 종점의 이웃 역(노선도에서)
function neighbor(line, name) {
  const li = SD.lines.findIndex(l => l[0] === line), i = SD.st.findIndex(s => nk(s[0]) === name && s[3].includes(li));
  const e = SD.lines[li][4].find(x => x.includes(i));
  return e ? SD.st[e[0] === i ? e[1] : e[0]][0] : '';
}

function main() {
  const [QX, LIST, T] = ARG.slice(0, 3).map(J);
  TRK = Object.fromEntries(Object.entries(T).map(([k, L]) => [k, L.map(l => l.map(p => xy(p[0], p[1])))]));
  const out = {}, seen = new Set();
  for (const s of LIST) {
    const line = s.line + '호선', q = QX[s.id], name = nk(s.name);
    if (!CARS[line] || !q || !(q.stairs || []).length || SKIP.has(`${line} ${name}`)) continue;
    const by = d => q.stairs.filter(e => e.direction === d && doorIdx(e.doorNumber) >= 0);
    const label = l => (l.find(e => e.towardLabel) || {}).towardLabel || '';
    let g = ['up', 'down'].map(d => [label(by(d)), by(d).map(e => e.doorNumber)]);
    const fx = FIX[`${line} ${name}`];
    if (fx) g = g.map((x, i) => [x[0], fx[i].split(' ')]);
    const t = pack(line, name, g, false);
    if (t) { (out[line] = out[line] || []).push(t); seen.add(`${line} ${name}`); }
  }
  const n1 = seen.size;
  for (const line in ESC) for (const row of ESC[line].split('|')) {
    const w = row.split(' '), name = w[0], g = [];
    if (seen.has(`${line} ${name}`)) { warn.push(`${line} ${name}: 계단 자료가 있어 에스컬레이터 줄은 쓰지 않음`); continue; }
    for (const x of w.slice(1)) if (doorIdx(x) >= 0) g[g.length - 1][1].push(x); else g.push([x, []]);
    while (g.length < 2) g.push(['', []]);
    const t = pack(line, name, g, true);
    if (t) { (out[line] = out[line] || []).push(t); seen.add(`${line} ${name}`); }
  }
  const text = `// 지하철 승강장의 계단·에스컬레이터 자리(빠른 하차) — tools/doors.js 로 만든다(손으로 고치지 말 것)
// 서울교통공사 「빠른하차정보」(공공데이터포털 15143840) · 국가철도공단 「역사별 에스컬레이터 현황」(철도산업정보센터) · 승강장이 놓인 방향: OpenStreetMap 의 선로
// '역이름:방위:문들/반대쪽 문들' — 방위는 첫 묶음의 열차가 가는 쪽(북 0, 동 90), 문은 1-1 이 a, 1-2 가 b … 10-4 가 N(1-1 은 늘 맨 앞), ~ 는 에스컬레이터 자리만 아는 역, *4 는 칸 수
const EXIT_DOORS = { date: '${OPT.date || ''}', cars: ${JSON.stringify(CARS).replace(/"/g, "'").replace(/([:,])/g, '$1 ')},
${Object.keys(out).map(k => `  '${k}': '${out[k].join(' ')}',`).join('\n')}
};
`;
  console.log(`역 ${seen.size}곳(계단 ${n1}, 에스컬레이터만 ${seen.size - n1}) · ${Object.keys(out).map(k => `${k} ${out[k].length}`).join(', ')} · ${(text.length / 1024).toFixed(1)}KB`);
  if (warn.length) console.log('살필 것 ' + warn.length + ':\n  ' + warn.join('\n  '));
  if (!OPT.check) { fs.writeFileSync(OUT, text); console.log('저장:', path.relative(process.cwd(), OUT)); }
}
main();
