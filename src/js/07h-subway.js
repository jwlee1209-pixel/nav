// ───────────────────────── 지하철 노선도(v4.0) ─────────────────────────
// 자료(07g-subwaydata.js, tools/subway.py): 수도권·부산·대구·대전·광주의 도시철도 37개 노선, 역 950곳.
//  · lines: [이름, 배지 글, 색, 권역, [[역, 역], …]] — 이웃한 역을 곧게 잇는다(실제 선로는 지도 바탕의 회색 점선)
//  · st: [이름, 경도, 위도, [노선 번호, …]] — 환승역은 하나로 묶었다
// 지도에는 노선 색 선(같은 구간을 여러 노선이 지나면 나란히)·역 동그라미(환승역은 크게)·역 이름,
// 가까운 역에는 고리와 거리, 내 위치에서 가장 가까운 역까지 점선을 그린다.
const SUB_KM_H = 4.5;            // 걷는 빠르기(시속) — 걸어서 몇 분
const SUB_DETOUR = 1.25;         // 곧은 거리 → 걷는 거리(골목·횡단보도로 돌아가는 만큼)
const SUB_NEAR_M = 3000;         // 가까운 역: 이 거리 안에서
const SUB_NEAR_N = 6;            //            이만큼까지

const subLine = li => SUBWAY_DATA.lines[li];
const subSt = i => SUBWAY_DATA.st[i];
// 역 이름에 ‘역’을 붙여 부른다(‘서울역’은 그대로)
const subName = i => { const n = subSt(i)[0]; return /역$/.test(n) ? n : n + '역'; };
// 노선 이름: 같은 이름의 노선이 다른 도시에도 있으면 ‘부산 1호선’처럼 자료에 도시 이름이 붙어 있다
const subLinesText = i => subSt(i)[3].map(li => subLine(li)[0]).join(' · ');
// 걸어서 몇 분(곧은 거리에 돌아가는 만큼을 더해 어림)
const subWalkMin = d => Math.max(1, Math.round(d * SUB_DETOUR / (SUB_KM_H * 1000 / 60)));

// 지도용 GeoJSON: 노선(구간마다, 같은 구간을 지나는 노선은 o 로 나란히 벌림)·역
function subwayGeo() {
  const D = SUBWAY_DATA, feats = [];
  const shared = new Map();         // ‘작은 역 번호-큰 역 번호’ → 그 구간을 지나는 노선들
  D.lines.forEach((l, li) => {
    for (const [a, b] of l[4]) {
      const k = a < b ? a + '-' + b : b + '-' + a;
      if (!shared.has(k)) shared.set(k, []);
      if (!shared.get(k).includes(li)) shared.get(k).push(li);
    }
  });
  for (const [k, lis] of shared) {
    const [a, b] = k.split('-').map(Number);
    const ca = D.st[a], cb = D.st[b];
    lis.forEach((li, j) => feats.push({ type: 'Feature', properties: { k: 'line', c: D.lines[li][2], o: j - (lis.length - 1) / 2, li },
      geometry: { type: 'LineString', coordinates: [[ca[1], ca[2]], [cb[1], cb[2]]] } }));
  }
  D.st.forEach((s, i) => {
    if (!s[3].length) return;
    feats.push({ type: 'Feature', properties: { k: 'st', i, name: s[0], n: s[3].length, c: D.lines[s[3][0]][2] }, geometry: { type: 'Point', coordinates: [s[1], s[2]] } });
  });
  return { type: 'FeatureCollection', features: feats };
}

// 가까운 역: p 에서 곧은 거리로 가까운 차례(3km 안 6곳까지). 3km 안에 없으면 가장 가까운 한 곳만
function nearStations(p, { n = SUB_NEAR_N, within = SUB_NEAR_M } = {}) {
  const D = SUBWAY_DATA.st, all = [];
  for (let i = 0; i < D.length; i++) if (D[i][3].length) all.push({ i, d: hav([p.lon, p.lat], [D[i][1], D[i][2]]) });
  all.sort((a, b) => a.d - b.d);
  const near = all.filter(x => x.d <= within).slice(0, n);
  return near.length ? near : all.slice(0, 1);
}
// 역을 장소로(장소 카드·길 안내·즐겨찾기에 그대로)
function stationPlace(i) {
  const s = subSt(i);
  return { name: subName(i), cat: '지하철역', addr: subLinesText(i), lat: s[2], lon: s[1], sub: i };
}
