// ───────────────────────── 노면 색깔 유도선(고속도로 갈림길) ─────────────────────────
// 경로가 고속도로에서 갈라져 나가는 곳(분기점·나들목)마다 GL_DATA(한국도로공사 자료)에서 그 갈림길을 찾아
// 가는 쪽 유도선 색을 그 단계에 붙인다(step.gl). 안내 음성은 ‘… 분홍색 유도선을 따라 가세요’, 화면은 그 색 띠.
// 틀린 색을 말하는 것이 말하지 않는 것보다 나쁘다 — 확실할 때만 붙인다.
//  · 노선: 갈림길 바로 앞 고속도로 이름(OSM ‘경부고속도로’ ↔ 자료 ‘경부선’ — 둘 다 ‘경부’로 줄여 견준다)
//  · 갈림길: ① 이정표의 갈림길 이름(OSM 갈림길 이름 ‘신갈분기점’·‘진주’, 있을 때) — 나들목은 이것으로만
//            ② 고속도로를 바꿔 타면(분기점) 두 노선 자료에 함께 나오는 분기점(경부→영동이면 신갈)
//            ③ 그런 분기점이 여럿이거나(그 가운데) 없으면(그 노선에만 나오는 분기점 가운데) 길바닥 글자가 이정표
//               방면과 맞는 곳이 하나뿐일 때
//  · 색: 길바닥 글자(노면문자)가 이정표 방면과 맞는 쪽 → (색이 갈리면) 들어온 방향·진출로 안 갈래 쪽으로 가린다
//        → 글자로 못 가리면(이정표 방면이 없을 때만) 두 줄을 칠한 곳은 진출로 안 갈래 쪽, 나들목에 한 줄만 칠했으면 그 색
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
// entry: 그 고속도로에 들어올 때 이정표 낱말(방향 가리기), cat: 'J'|'I'
function glPick(rows, grp, words, entry, cat) {
  if (!rows.length) return null;
  const inDir = rows.filter(x => x[3] && x[3].split(',').some(d => entry.has(d)));
  // 갈래 쪽은 ‘갈래(fork: 진출로가 둘로 갈라지거나 고속도로가 둘로 나뉘는 곳)’에서만 믿는다. 출구 하나만으로는
  // 왼쪽 선·오른쪽 선이 어느 출구로 가는지 모른다(출구가 둘 잇달아 있는 분기점이면 두 번째 출구도 ‘오른쪽 출구’)
  const lastSide = (() => {
    for (let g = grp.length - 1; g >= 0; g--) {
      const m = grp[g].kind === 'fork' ? grp[g].mod || '' : '';
      if (/left|right/.test(m)) return { g, k: /right/.test(m) ? 1 : 0 };
    }
    return null;
  })();
  // 1) 길바닥 글자가 이정표 방면과 맞는 쪽(마지막 갈래부터). 뒤 갈래에 이정표가 있는데 안 맞으면 앞 갈래(두 방면을 함께 적은
  //    출구 이정표)로 거슬러 가지 않는다 — 앞 이정표의 다른 방면 글자에 맞아 틀린 색이 될 수 있다
  for (let g = grp.length - 1; g >= 0; g--) {
    const hits = glHits(rows, words[g]);
    if (!hits.length) { if (glSigned(grp[g])) break; continue; }
    const pickBy = hs => { const cs = glUniq(hs.map(h => h.c)); return cs.length === 1 ? cs[0] : null; };
    let c = pickBy(hits);
    if (!c && inDir.length) { const h = hits.filter(h => inDir.includes(h.x)); if (h.length) c = pickBy(h); }
    if (!c && lastSide) { const h = hits.filter(h => h.k === lastSide.k); if (h.length) c = pickBy(h); }
    return c ? { color: c, how: 'text', upto: Math.max(g, lastSide ? lastSide.g : 0) } : null;   // 글자는 맞는데 색이 갈리면 모른다
  }
  // 2) 글자로 못 가림: 글자가 있는 갈림길인데 이정표 방면이 있으면(맞지 않았으면) 우리 쪽 선이 아닐 수 있다
  const R = inDir.length ? inDir : rows;
  const signed = grp.some(glSigned);
  if (signed && R.some(x => x[6] || x[7])) return null;
  //   두 줄(왼쪽·오른쪽)을 칠한 곳: 마지막 갈래 쪽 색이 하나로 정해지면
  if (R.every(x => x[4] && x[5])) {
    if (!lastSide) return null;
    const cs = glUniq(R.map(x => x[4 + lastSide.k]));
    return cs.length === 1 ? { color: cs[0], how: 'side', upto: lastSide.g } : null;
  }
  //   나들목에 한 줄만 칠한 곳: 나가는 길로 이끄는 선(색이 하나면)
  if (cat === 'I' && R.every(x => !(x[4] && x[5]))) {
    const cs = glUniq(R.map(x => x[4] || x[5]));
    return cs.length === 1 ? { color: cs[0], how: 'only', upto: 0 } : null;
  }
  return null;
}

// 경로 단계에 붙이기
function attachGuideLines(steps) {
  if (typeof GL_DATA === 'undefined' || !GL_DATA.rows.length) return;
  const idx = glIndex();
  for (let i = 1; i < steps.length; i++) {
    const s = steps[i];
    if (!GL_KINDS.has(s.kind)) continue;
    const rA = glRoadOf(steps[i - 1], idx, s.loc);
    const facs = rA && idx.get(rA);
    if (!facs) continue;
    // 한 갈림길: 첫 갈래와 그 뒤 GL_GROUP 안의 갈래들(다른 고속도로에 올라서면 끝)
    let j = i + 1;
    while (j < steps.length && GL_KINDS.has(steps[j].kind) && steps[j].at - s.at <= GL_GROUP) {
      const r = glRoadOf(steps[j - 1], idx, steps[j].loc);
      if (r && r !== rA) break;
      j++;
    }
    const grp = steps.slice(i, j);
    // 갈라져 나가 올라서는 고속도로(분기점이면)
    let rB = '';
    for (const t of [...grp, steps[j]]) {
      if (!t || t.at - s.at > 4000) break;
      const r = glRoadOf(t, idx);
      if (r && r !== rA) { rB = r; break; }
    }
    const cat = rB ? 'J' : 'I';
    const words = grp.map(t => glWordsOf([...glSigns(t), t.name, rB]));
    const allW = new Set(words.flatMap(w => [...w]));
    // 들어올 때의 이정표(방향): rA 에 올라선 단계와 그 앞 진입로
    const entry = new Set();
    for (let k = i - 1; k >= 1; k--) {
      if (glRoadOf(steps[k - 1], idx, steps[k].loc) !== rA) { for (let q = k; q >= Math.max(0, k - 2) && steps[k].at - steps[q].at < 3000; q--) for (const w of glWordsOf(glSigns(steps[q]))) entry.add(w); break; }
    }
    // 갈림길 찾기
    const rowsOf = (f, c) => { const e = facs.get(f); return e ? (e[c].length ? e[c] : e[c === 'J' ? 'I' : 'J']) : []; };
    let rows = [];
    const named = grp.map(t => t.exitName).find(Boolean);
    if (named) rows = rowsOf(glFac(named), /분기점|JCT?$/i.test(named.replace(/\s/g, '')) ? 'J' : cat);
    const fB = rB && idx.get(rB);
    const pair = rB ? [...facs.keys()].filter(f => facs.get(f).J.length && fB && fB.has(f) && fB.get(f).J.length) : [];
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
        const pool = cand.length ? cand : [...facs.keys()].filter(f => facs.get(f).J.length && only(f));
        cand = pool.filter(f => glHits(facs.get(f).J, allW).length);
      }
      if (cand.length === 1) rows = facs.get(cand[0]).J;
    }
    if (!rows.length) continue;
    const g = glPick(rows, grp, words, entry, cat);
    if (!g) continue;
    const gl = { color: g.color, how: g.how, say: GL_SAY[g.color] || g.color, hex: GL_HEX[g.color] || '#888', fac: rows[0][1], road: rA };
    for (let k = 0; k <= g.upto && k < grp.length; k++) grp[k].gl = gl;
    i = j - 1;
  }
}
