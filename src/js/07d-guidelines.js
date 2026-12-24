// ───────────────────────── 노면 색깔 유도선(고속도로 갈림길) ─────────────────────────
// 경로가 고속도로에서 갈라져 나가는 곳(분기점·나들목)마다 GL_DATA(한국도로공사 자료)에서 그 갈림길을 찾아
// 가는 쪽 유도선 색을 그 단계에 붙인다(step.gl). 안내 음성은 ‘… 분홍색 유도선을 따라 가세요’, 화면은 그 색 띠.
// 틀린 색을 말하는 것이 말하지 않는 것보다 나쁘다 — 확실할 때만 붙인다.
//  · 노선: 갈림길 바로 앞 고속도로 이름(OSM ‘경부고속도로’ ↔ 자료 ‘경부선’ — 둘 다 ‘경부’로 줄여 견준다)
//  · 갈림길: ① 이정표의 갈림길 이름(OSM 갈림길 이름 ‘신갈분기점’·‘진주’, 있을 때) — 나들목은 이것과 위치로만
//            ② 고속도로를 바꿔 타면(분기점) 두 노선 자료에 함께 나오는 분기점(경부→영동이면 신갈) ②′ 나들목·분기점 위치 자료로 가장 가까운 것
//            ③ 그런 분기점이 여럿이거나(그 가운데) 없으면(그 노선에만 나오는 분기점 가운데) 길바닥 글자가 이정표
//               방면과 맞는 곳이 하나뿐일 때. 어느 것이든 자리를 아는 곳은 5 km 안이어야 한다(glNear, v7.1)
//  · 방향(v7.1): 자료는 달리는 방향마다 줄이 따로이고 56곳은 같은 행선지라도 방향에 따라 색이 다르다. 그 방향의 도시(GL_AT)에
//        가까워지고 있는지로 가려 반대 방향 줄은 쓰지 않는다. v7.0 까지는 고속도로에 들어올 때의 이정표 낱말로 가려, 지나온
//        도시(‘상주’)나 다른 쪽 도시가 이정표에 있으면 반대 방향의 색을 말했다
//  · 색: 길바닥 글자(노면문자)가 이정표 방면과 맞는 쪽(두 줄을 칠한 곳은 진출로 안 갈래의 왼쪽·오른쪽도 맞아야 한다)
//        → 글자로 못 가리면 이정표가 선 갈래의 쪽, 나들목에 한 줄만 칠했으면 그 색. 이정표 없는 갈래, 본선을 그대로 가는
//        갈래(‘왼쪽 방향’)에는 붙이지 않는다(v7.1)
const GL_HEX = { 분홍: '#FF5FA2', 녹색: '#2FB36A', 파랑: '#3D8BFF', 노랑: '#F2C200', 주황: '#FF8A2A' };
const GL_SAY = { 분홍: '분홍색', 녹색: '녹색', 파랑: '파란색', 노랑: '노란색', 주황: '주황색' };
const GL_KINDS = new Set(['exit', 'fork', 'ramp']);
const GL_GROUP = 1500;     // 첫 갈래에서 이만큼 안의 갈래까지 한 갈림길로 본다(진출로 안에서 다시 갈라지는 곳)

// 노선 이름 줄이기(tools/guidelines.py 의 road 와 같게): ‘경부고속도로’·‘경부선’ → ‘경부’, ‘남해고속도로제1지선’ → ‘남해제1지선’
function glRoad(name) {
  let s = String(name || '').replace(/\(.*?\)/g, '').replace(/\s/g, '').replace(/고속도로|고속국도/g, '');
  if (!/지선$/.test(s)) s = s.replace(/선$/, '');
  return (GL_DATA.alias && GL_DATA.alias[s]) || GL_ALIAS[s] || s;
}
// 지도(OSM)의 이름 → 자료의 노선 이름(v7.0): 바뀌었거나 구간마다 따로 부르는 이름
const GL_ALIAS = { 서산영덕: '당진영덕', 논산천안: '호남', 천안논산: '호남', 대구부산: '중앙', 서울춘천: '서울양양', 평택영월: '평택제천', 새만금포항지선: '새만금포항' };
// 그 자리에서의 노선. 이름이 없어 번호로 찾은 고속도로(xno)는 한 단계 안에서도 노선이 바뀔 수 있다(35번: 중부 → 통영대전)
const glRoadAt = (s, loc) => glRoad((s.xno && xwayName(s.xno, loc || s.loc)) || s.name);
// 갈림길 이름 줄이기(fac 와 같게): ‘신갈JC’·‘신갈분기점’ → ‘신갈’, ‘남세종하이패스IC’ → ‘남세종’
const GL_SUFFIX = /(분기점|나들목|영업소|톨게이트|요금소|휴게소|졸음쉼터|쉼터|하이패스|스마트|IC|JCT|JC|TG)$/i;
function glFac(name) {
  let s = String(name || '').replace(/\(.*?\)/g, '').replace(/\s/g, '');
  for (;;) { const t = s.replace(GL_SUFFIX, ''); if (!t || t === s) return s; s = t; }
}
// 이정표 낱말 하나 → 자료의 낱말과 견줄 꼴: ‘인천 방면’ → 인천, ‘판교IC’ → 판교, ‘영동고속도로’ → 영동
function glTok(w) {
  w = String(w || '').replace(/\(.*?\)/g, '').replace(/\s/g, '');
  if (/고속도로|고속국도/.test(w)) return glRoad(w);
  return w.replace(/(방면|방향)$/, '').replace(/(IC|JCT|JC|TG|나들목|분기점|톨게이트|요금소)$/i, '');
}
function glWordsOf(texts) {
  const out = new Set();
  for (const t of texts) for (const w of String(t || '').split(/[·,;/]+|\s+/)) { const k = glTok(w); if (k.length >= 2) out.add(k); }
  return out;
}
const glSigns = s => (s.signs && s.signs.length ? s.signs : (s.toward ? [s.toward] : []));
// 방면(한글 지명)이 적힌 이정표인가 — 노선 번호(‘50’)만 있는 것은 길바닥 글자와 견줄 수 없어 없는 것으로 본다
const glSigned = s => glSigns(s).some(t => /[가-힣]/.test(t));
// 고속도로 단계의 노선(자료 이름) — 이름에 ‘고속도로’가 있거나 고속도로 단계이고 자료에 있는 노선
function glRoadOf(s, idx, loc) {
  if (!s || !s.name) return '';
  const r = glRoadAt(s, loc);
  return r && (/고속도로|고속국도/.test(s.name) || (s.hw && idx.has(r))) ? r : '';
}

// 자료의 ‘방향’에 적힌 도시의 자리 [경도, 위도](휴게소·졸음쉼터 자료의 방향도 — 맨 아랫줄은 거기에만 나오는 이름, ‘양앙’은 양양의 오타)
const GL_AT = {
  서울: [126.99, 37.53], 인천: [126.66, 37.46], 일산: [126.78, 37.66], 판교: [127.1, 37.4], 퇴계원: [127.14, 37.65], 구리: [127.14, 37.6], 하남: [127.21, 37.54],
  포천: [127.2, 37.9], 양주: [127.05, 37.8], 파주: [126.78, 37.76], 화도: [127.31, 37.65], 양평: [127.49, 37.49], 안양: [126.93, 37.39], 평택: [127.09, 36.99],
  춘천: [127.73, 37.88], 양양: [128.62, 38.07], 속초: [128.59, 38.2], 강릉: [128.88, 37.75], 삼척: [129.17, 37.45], 근덕: [129.22, 37.37], 제천: [128.19, 37.13],
  당진: [126.63, 36.89], 서천: [126.69, 36.08], 천안: [127.15, 36.81], 세종: [127.26, 36.5], 공주: [127.12, 36.45], 논산: [127.1, 36.19], 청주: [127.49, 36.64],
  대전: [127.42, 36.35], 회덕: [127.44, 36.39], 산내: [127.47, 36.27], 서대전: [127.33, 36.28], 익산: [126.95, 35.95], 완주: [127.2, 35.93], 전주: [127.12, 35.82],
  장수: [127.52, 35.65], 고창: [126.7, 35.44], 담양: [126.99, 35.32], 광주: [126.85, 35.16], 나주: [126.72, 35.02], 공항: [126.39, 34.99], 목포: [126.39, 34.81],
  영암: [126.55, 34.75], 순천: [127.49, 34.95], 상주: [128.16, 36.41], 영덕: [129.37, 36.42], 포항: [129.36, 36.02], 대구: [128.6, 35.87], 달서: [128.53, 35.83],
  상매: [128.73, 35.86], 현풍: [128.44, 35.69], 함양: [127.73, 35.52], 언양: [129.12, 35.56], 울산: [129.31, 35.54], 양산: [129.04, 35.34], 김해: [128.88, 35.23],
  창원: [128.68, 35.23], 마산: [128.57, 35.22], 내서: [128.5, 35.24], 통영: [128.43, 34.85], 부산: [129.08, 35.18], 기장: [129.21, 35.24],
  광주광역시: [126.85, 35.16], 남이: [127.42, 36.6], 동대구: [128.69, 35.89], 무안: [126.39, 34.99], 산인: [128.45, 35.29], 새만금: [126.6, 35.8], 서부산: [128.96, 35.21], 양앙: [128.62, 38.07],
};
// 노선마다 달리는 방향으로 쓰는 이름. 여기 없는 것(‘일산,성남’·‘장수’분기점의 ‘통영’ …)은 갈래의 행선지이거나 다른 길의 방향이라 모르는 것으로 둔다
const GL_WAY = {
  경부: '서울 부산', 경인: '서울 인천', 고창담양: '고창 담양', 광주대구: '광주 대구', 광주외곽순환: '나주 전주', 남해: '영암 순천 부산', 남해제2지선: '김해',
  당진영덕: '당진 대전 청주 상주 영덕', 대구외곽순환: '달서 상매', 대전남부순환: '산내 서대전', 동해: '근덕 삼척 속초 부산 포항 영덕', 무안광주: '공항 광주',
  부산외곽순환: '기장 창원', 새만금포항: '익산 장수 대구 포항', 서울양양: '서울 양양', 서천공주: '서천 공주', 서해안: '목포 서울', 세종포천: '세종 포천 하남 구리 서울',
  수도권제1순환: '퇴계원 판교 일산', 수도권제2순환: '창원 화도 양주 파주', 순천완주: '순천 완주', 영동: '강릉 인천', 울산: '언양 울산', 제2경인: '안양 인천',
  중부: '통영 하남', 중부내륙: '창원 양평 마산 내서', 중부내륙지선: '대구 현풍 창원 광주 춘천', 중앙: '부산 춘천 대구', 중앙지선: '김해 양산', 통영대전: '대전 통영 하남',
  평택제천: '평택 제천', 함양울산: '함양 울산', 호남: '순천 천안', 호남지선: '논산 대전 회덕',
};
const GL_BACK = 8000;      // 갈림길에서 이만큼 앞의 자리와 견준다(더 짧게 달렸으면 올라선 곳)
// 크게 굽어 끝 도시와 다른 쪽으로 달리는 구간이 있는 노선은 길의 꺾이는 곳을 따라 잰다(v7.2). 호남: 순천에서 북서쪽으로 올라와 곡성부터
// 광주까지는 남서쪽으로 — 천안에서는 멀어진다
const GL_BEND = { 호남: [[127.49, 34.95], [127.265, 35.076], [127.13, 35.26], [127.026, 35.245], [126.955, 35.222], [126.86, 35.19], [126.79, 35.28], [126.86, 35.6], [127.1, 36], [127.11, 36.09], [127.15, 36.81]] };
// from 에서 at 까지 달린 것이 그 방향(‘부산’)으로 가는 것인가: 1 그쪽, -1 반대쪽, 0 모름
function glHead(road, to, from, at) {
  const L = from ? hav(from, at) : 0, B = GL_BEND[road];
  if (L < 1000) return 0;
  const gain = d => {                      // 그 도시에 가까워진 비율(-1 … 1)
    const p = GL_AT[d];
    if (!p) return 0;
    if (!B) return (hav(from, p) - hav(at, p)) / L;
    const c = cumDist(B), [T, a, b] = [p, from, at].map(q => nearestOnLine(B, q, 0, B.length - 1, c).along);
    return (Math.abs(T - a) - Math.abs(T - b)) / L;
  };
  const s = gain(to);
  if (Math.abs(s) > 0.25) return Math.sign(s);
  // 그 도시가 바로 곁이거나 길이 옆으로 굽은 곳: 방향이 둘뿐인 노선이면 다른 쪽 도시와 견준다(경부 건천 — 부산은 옆쪽, 서울에서는 멀어진다)
  const two = (GL_WAY[road] || '').split(' '), o = two.length === 2 && two.includes(to) ? gain(two.find(d => d !== to)) : 0;
  return Math.abs(o) > 0.25 ? -Math.sign(o) : 0;
}
// 그 줄의 방향으로 달리고 있나: 1 그쪽, -1 반대쪽, 0 모름. from: 같은 고속도로 위의 앞자리, at: 갈림길
function glWay(x, from, at) {
  const ok = (GL_WAY[x[0]] || '').split(' '), own = `${x[6]}/${x[7]}`.split('/');      // 제 길바닥 글자에도 있는 이름은 행선지일 수 있다
  const v = (x[3] || '').split(',').filter(d => ok.includes(d) && !own.includes(d)).map(d => glHead(x[0], d, from, at));
  return !v.length ? 0 : v.every(q => q > 0) ? 1 : v.every(q => q < 0) ? -1 : 0;
}

// 자료 찾아보기: 노선 → 갈림길 → { J: [줄], I: [줄] }
let _glIdx = null, _glIdxOf = null;
function glIndex() {
  if (_glIdx && _glIdxOf === GL_DATA.rows) return _glIdx;
  const idx = new Map();
  for (const x of GL_DATA.rows) {
    if (!idx.has(x[0])) idx.set(x[0], new Map());
    const m = idx.get(x[0]);
    if (!m.has(x[1])) m.set(x[1], { J: [], I: [] });
    const e = m.get(x[1]);
    for (const c of x[2]) if (e[c]) e[c].push(x);
  }
  _glIdx = idx; _glIdxOf = GL_DATA.rows;
  return idx;
}

const glUniq = a => [...new Set(a)];
const glHits = (rows, W) => {
  const hits = [];
  for (const x of rows) for (const k of [0, 1]) {
    const c = x[4 + k], t = x[6 + k];
    if (c && t && t.split('/').some(w => W.has(w))) hits.push({ x, k, c });
  }
  return hits;
};

// 한 갈림길의 색. rows: 그 갈림길 줄들, grp: 갈림 단계들(첫 출구 … 마지막 갈래), words: 단계마다 낱말(Set),
// cat: 'J'|'I', way(줄): 그 줄의 방향으로 달리나(glWay), stay: 갈라진 뒤에도 같은 고속도로(본선을 그대로 간다 — 글자가 맞을 때만)
function glPick(rows, grp, words, cat, way, stay = false) {
  const mine = rows.filter(x => way(x) > 0), R = mine.length ? mine : rows.filter(x => way(x) === 0);
  if (!R.length) return null;                       // 반대 방향 줄뿐
  // 갈래 쪽은 ‘갈래(fork: 진출로가 둘로 갈라지거나 고속도로가 둘로 나뉘는 곳)’에서만 믿는다. 출구 하나만으로는
  // 왼쪽 선·오른쪽 선이 어느 출구로 가는지 모른다(출구가 둘 잇달아 있는 분기점이면 두 번째 출구도 ‘오른쪽 출구’)
  const side = grp.map(t => { const m = t.kind === 'fork' ? t.mod || '' : ''; return /left/.test(m) ? 0 : /right/.test(m) ? 1 : -1; });
  const last = Math.max(side.lastIndexOf(0), side.lastIndexOf(1)), two = x => !!(x[4] && x[5]);
  const pickBy = hs => { const cs = glUniq(hs.map(h => h.c)); return cs.length === 1 ? cs[0] : null; };
  // 1) 길바닥 글자가 이정표 방면과 맞는 쪽(마지막 갈래부터). 뒤 갈래에 이정표가 있는데 안 맞으면 앞 갈래(두 방면을 함께 적은
  //    출구 이정표)로 거슬러 가지 않는다 — 앞 이정표의 다른 방면 글자에 맞아 틀린 색이 될 수 있다
  for (let g = grp.length - 1; g >= 0; g--) {
    let hits = glHits(R, words[g]);
    if (!hits.length) { if (glSigned(grp[g])) break; continue; }
    // 색이 갈리면 그 이정표가 선 갈래(없으면 마지막 갈래)의 쪽으로
    const k = side[g] >= 0 ? side[g] : last >= 0 ? side[last] : -1;
    if (!pickBy(hits) && k >= 0) hits = hits.filter(h => h.k === k || !two(h.x));
    // 두 줄을 칠한 곳인데 지나는 갈래가 모두 선의 반대쪽이면 자료나 이정표 가운데 하나가 틀린 것이라 말하지 않는다.
    // 다만 두 방향의 줄이 그 행선지를 같은 색으로 적었으면 행선지마다 색이 정해진 곳이다
    const all = glHits(rows, words[g]), fixed = pickBy(all) && new Set(all.map(h => h.x[3])).size > 1;
    if (!fixed) hits = hits.filter(h => !two(h.x) || last < 0 || side.includes(h.k));
    const c = pickBy(hits);
    if (!c) return null;                             // 글자는 맞는데 색이 갈리면 모른다
    // 방향을 모르는 줄이 여럿이면 갈래 쪽까지 맞거나 색이 모두 같을 때만
    if (!mine.length && R.length > 1 && !(last >= 0 && hits.every(h => side.includes(h.k))) && glUniq(R.flatMap(x => [x[4], x[5]]).filter(Boolean)).length > 1) return null;
    return { color: c, how: 'text', upto: Math.max(g, last) };
  }
  if (stay) return null;
  // 2) 출구 이정표에 두 줄의 행선지가 다 있고 진출로가 한 번 갈라지면 그 갈래의 쪽이 곧 선의 쪽이다(갈래의 이정표 글자는 달라도)
  if (mine.length && last > 0 && side.filter(k => k >= 0).length === 1) {
    const hs = glHits(mine, words[0]).filter(h => two(h.x)), c = pickBy(hs.filter(h => h.k === side[last]));
    if (c && hs.some(h => h.k !== side[last])) return { color: c, how: 'side', upto: last };
  }
  // 3) 글자로 못 가림: 글자가 있는 갈림길인데 이정표 방면이 있으면(맞지 않았으면) 우리 쪽 선이 아닐 수 있다
  if (grp.some(glSigned) && R.some(x => x[6] || x[7])) return null;
  //   두 줄(왼쪽·오른쪽)을 칠한 곳: 진출로 안에서 이정표가 선 갈래가 한쪽뿐이면 그 쪽 색(본선에서 갈라지는 첫 갈래나 이정표 없는
  //   갈래는 그 두 줄이 갈라지는 곳인지 모른다). 두 줄이 같은 색이면 그 색
  if (R.every(two)) {
    const fk = side.map((k, g) => (g > 0 && k >= 0 ? g : 0)).filter(Boolean), inner = fk.some(g => glSigned(grp[g])) ? glUniq(fk.map(g => side[g])) : [];
    const cs = glUniq(R.flatMap(x => (inner.length === 1 ? [x[4 + inner[0]]] : [x[4], x[5]])));
    return cs.length === 1 ? { color: cs[0], how: 'side', upto: Math.max(0, last) } : null;
  }
  //   나들목에 한 줄만 칠한 곳: 나가는 길로 이끄는 선(색이 하나면)
  if (cat === 'I' && !R.some(two)) {
    const cs = glUniq(R.map(x => x[4] || x[5]));
    return cs.length === 1 ? { color: cs[0], how: 'only', upto: 0 } : null;
  }
  return null;
}

// 자리 자료(07e)에 없는 분기점의 자리: 지도(OSM)에서 그 이름의 갈림길이 있는 곳(실제 경로들에서 모음). 다른 분기점은 자료와 0~1.8 km 로 맞았다.
// 지도는 경부와 만나는 곳을 ‘울주분기점’, 자료는 ‘서울주’라고 부른다(자료의 ‘울주’는 동해고속도로와 만나는 곳)
const GL_JC = {
  금토: [127.082, 37.418], 옥산: [127.34, 36.718], 남장성: [126.796, 35.262], 안동: [128.616, 36.433], 영덕: [129.352, 36.378], 청주: [127.431, 36.565],
  동대구: [128.69, 35.886], 양양: [128.598, 38.069], 서울주: [129.106, 35.518], 울주: [129.26, 35.49], 군자: [126.767, 37.377], 밀양: [128.796, 35.516],
  제천: [128.174, 37.078], 충주: [127.741, 37.042], 창녕: [128.511, 35.465], 부여: [126.831, 36.285], 예산: [126.783, 36.675], 원주: [127.931, 37.388], 월곶: [126.754, 37.385],
};
// 그 갈림길(시설 f)이 loc 곁(5 km)인가: true·false, 자리를 모르면 null
function glNear(road, f, cat, loc) {
  const L = typeof facInit === 'function' && facInit() ? FAC.ic.filter(q => q.fac === f && q.cat === cat && (cat === 'J' || q.route === road)).map(q => [q.lon, q.lat]) : [];
  if (cat === 'J' && GL_JC[f]) L.push(GL_JC[f]);
  return L.length ? L.some(p => hav(loc, p) < 5000) : null;
}
// 경로 단계에 붙이기
function attachGuideLines(steps, coords, cum) {
  if (typeof GL_DATA === 'undefined' || !GL_DATA.rows.length) return;
  const idx = glIndex();
  for (let i = 1; i < steps.length; i++) {
    const s = steps[i];
    if (!GL_KINDS.has(s.kind)) continue;
    const rA = glRoadOf(steps[i - 1], idx, s.loc);
    const facs = rA && idx.get(rA);
    if (!facs) continue;
    // ‘왼쪽 방향’처럼 갈라진 뒤에도 같은 고속도로면 본선을 그대로 가는 것이라 나가는 선을 따르지 않는다
    const stay = s.kind === 'fork' && glRoadOf(s, idx) === rA;
    // 한 갈림길: 첫 갈래와 그 뒤 GL_GROUP 안의 갈래들(다른 고속도로에 올라서면 끝)
    let j = i + 1;
    while (!stay && j < steps.length && GL_KINDS.has(steps[j].kind) && steps[j].at - s.at <= GL_GROUP) {
      const r = glRoadOf(steps[j - 1], idx, steps[j].loc);
      if (r && r !== rA) break;
      j++;
    }
    const grp = steps.slice(i, j);
    // 갈라져 나가 올라서는 고속도로(분기점이면)
    let rB = '';
    for (const t of stay ? [] : [...grp, steps[j]]) {
      if (!t || t.at - s.at > 4000) break;
      const r = glRoadOf(t, idx);
      if (r && r !== rA) { rB = r; break; }
    }
    const cat = rB ? 'J' : 'I';
    const words = grp.map(t => glWordsOf([...glSigns(t), t.name, rB]));
    const allW = new Set(words.flatMap(w => [...w]));
    // 달려온 방향: 같은 고속도로 위의 앞자리
    let k0 = i - 1;
    while (k0 > 0 && glRoadOf(steps[k0 - 1], idx, steps[k0].loc) === rA) k0--;
    const from = coords ? pointAt(coords, cum, Math.max(steps[k0].at, s.at - GL_BACK)).p : steps[k0].loc;
    // 갈림길 찾기
    // 갈림길 이름이 ‘창녕분기점’이면 분기점 줄만(같은 이름의 나들목이 따로 있다), 구분이 없는 이름(‘진주’)은 있는 것으로. 이름이 같아도 멀면 아니다
    let rows = [];
    const named = grp.map(t => t.exitName).find(Boolean), e0 = named && facs.get(glFac(named));
    if (e0) {
      const c = /분기점|JCT?$/i.test(named.replace(/\s/g, '')) ? 'J' : e0[cat].length ? cat : cat === 'J' ? 'I' : 'J';
      if (glNear(rA, glFac(named), c, s.loc) !== false) rows = e0[c];
    }
    const fB = rB && idx.get(rB);
    // 두 노선 자료에 함께 나오는 분기점. 여기서 먼 것은 빼고, 곁인 것이 있으면 그것만(두 고속도로가 두 번 만나는 곳: 천안·청주)
    let pair = rB ? [...facs.keys()].filter(f => facs.get(f).J.length && fB && fB.has(f) && fB.get(f).J.length && glNear(rA, f, 'J', s.loc) !== false) : [];
    if (pair.some(f => glNear(rA, f, 'J', s.loc))) pair = pair.filter(f => glNear(rA, f, 'J', s.loc));
    if (!rows.length && pair.length === 1) rows = facs.get(pair[0]).J;
    // 나들목·분기점 자리(한국도로공사 위치 자료): 첫 갈래에서 가장 가까운 같은 노선의 나들목(I)·분기점(J)
    if (!rows.length && typeof facNearestIc === 'function') {
      const ic = facNearestIc(rA, s.loc, cat), e = ic && facs.get(ic.fac);
      if (e) rows = e[cat];          // 구분까지 같아야(같은 이름의 나들목·분기점이 따로 있다: 청주 나들목 ≠ 청주 분기점)
    }
    if (!rows.length && rB) {
      let cand = pair;
      if (cand.length !== 1) {
        // 두 노선 자료에 함께 나오는 분기점이 여럿이면 그 가운데, 없으면(rB 쪽 자료가 없는 분기점) rA 에만 나오는 분기점
        // 가운데 길바닥 글자가 이정표 방면과 맞는 곳이 하나뿐일 때. 다른 노선 자료에도 나오는 분기점은 그 노선과 만나는 곳이라 뺀다
        const only = f => ![...idx.keys()].some(r => r !== rA && idx.get(r).has(f) && idx.get(r).get(f).J.length);
        const pool = cand.length ? cand : [...facs.keys()].filter(f => facs.get(f).J.length && only(f) && glNear(rA, f, 'J', s.loc) !== false);
        cand = pool.filter(f => glHits(facs.get(f).J, allW).length);
      }
      if (cand.length === 1) rows = facs.get(cand[0]).J;
    }
    if (!rows.length) continue;
    const g = glPick(rows, grp, words, cat, x => glWay(x, from, s.loc), stay);
    if (!g) continue;
    const gl = { color: g.color, how: g.how, say: GL_SAY[g.color] || g.color, hex: GL_HEX[g.color] || '#888', fac: rows[0][1], road: rA };
    for (let k = 0; k <= g.upto && k < grp.length; k++) grp[k].gl = gl;
    i = j - 1;
  }
}
