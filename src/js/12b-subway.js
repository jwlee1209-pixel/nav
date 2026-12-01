// ───────────────────────── 지하철 노선도 화면(v4.0) ─────────────────────────
// 첫 화면 오른쪽 ‘지하철’ 단추 → 지도에 노선·역을 켜고, 아래 목록에 가까운 역(3km 안 6곳)을 거리·걷는 시간과 함께.
//  · 기준: 내 위치(지도를 옮기지 않았거나 내 위치 1.2km 안을 보고 있으면). 지도를 멀리 옮기면 지도 가운데 기준으로 바뀌고,
//    ‘내 위치’ 단추로 돌아온다. 위치가 처음 잡히면 내 위치와 가까운 역들이 보이게 맞춘다.
//  · 지도: 가까운 역에 고리와 ‘350m · 5분’, 내 위치에서 가장 가까운 역까지 점선.
//  · 역(목록·지도)을 누르면 장소 카드(노선 배지, 여기로 길 안내·걸어서 가기·저장). 뒤로 가면 노선도로, 노선도에서 뒤로 가면 끈다.
//  · 다른 화면(검색·경로·안내)으로 가면 노선도를 끈다(go).
const SUBV = { basis: null, list: [], key: '', waitFit: false };
function openSubway() {
  if (S.nav) return;
  S.subway = true; S.results = null; S.pick = null; S.mapMoved = false;
  MV.setSubway(true);
  go('subway');
  SUBV.key = ''; SUBV.waitFit = true;      // 목록을 그려 아래 칸 높이가 정해진 뒤 지도를 맞춘다
  refreshSub(true);
}
function closeSubway() {
  S.subway = false; SUBV.waitFit = false;
  MV.setSubway(false);
  go('home');
}
// 내 위치와 가까운 역(3km 안 셋까지)이 한눈에 보이게
function subFit() {
  SUBV.waitFit = false;
  const me = S.me, near = nearStations(me, { n: 3 }).filter(x => x.d <= SUB_NEAR_M);
  MV.follow = false;
  if (!near.length) { MV.map.easeTo({ center: [me.lon, me.lat], zoom: Math.max(MV.map.getZoom(), 14), duration: 600 }); return; }
  MV.fit([[me.lon, me.lat], ...near.map(x => [subSt(x.i)[1], subSt(x.i)[2]])], { duration: 600, padding: subPad() });
  S.mapMoved = false;
}
// 맞출 때 둘레: 위쪽 칸 아래로 고리 위 ‘거리 · 분’, 아래 목록 위로 동그라미 밑 역 이름이 들어갈 만큼
function subPad() {
  const p = MV.overviewPad();
  if (innerWidth >= 760) return { ...p, top: p.top + 24, bottom: p.bottom + 24 };
  const bar = $('#subbar').getBoundingClientRect().bottom || 70, sh = $('#sheet').offsetHeight || innerHeight * 0.4;
  let top = bar + 44, bottom = sh + 48;
  if (top + bottom > innerHeight - 120) { const k = (innerHeight - 120) / (top + bottom); top *= k; bottom *= k; }
  return { top, bottom, left: 44, right: 44 };
}
function subBasis() {
  const c = MV.map.getCenter(), center = { lat: c.lat, lon: c.lng };
  if (S.me && (!S.mapMoved || hav([S.me.lon, S.me.lat], [center.lon, center.lat]) < 1200)) return { p: S.me, me: true };
  return { p: center, me: false };
}
// 목록·지도 표시를 다시(내 위치가 바뀌거나 지도를 옮겼을 때). 바뀐 것이 없으면 그대로
function refreshSub(force) {
  if (!S.subway) return;
  if (SUBV.waitFit && S.me && !S.mapMoved) { SUBV.waitFit = false; requestAnimationFrame(() => { measure(); if (S.subway && S.screen === 'subway') subFit(); }); }
  const b = subBasis(), list = nearStations(b.p);
  const key = (b.me ? 'm' : 'c') + list.map(x => x.i + ':' + Math.round(x.d / 10)).join(',');
  if (!force && key === SUBV.key) return;
  SUBV.key = key; SUBV.basis = b; SUBV.list = list;
  MV.setSubNear(list.filter(x => x.d <= SUB_NEAR_M), b.me ? b.p : null);
  if (S.screen === 'subway') renderSheet(true);
}
// 노선 배지: 노선 색 바탕(밝은 색은 짙은 글자)
function inkOn(hex) {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.36 ? '#141A22' : '#FFFFFF';
}
function lineBadges(i) {
  return h('span', { class: 'lbadges', 'aria-hidden': 'true' }, ...subSt(i)[3].map(li => {
    const l = subLine(li);
    return h('span', { class: 'lbadge' + (l[1].length > 1 ? ' lbadge--wide' : ''), style: `--c:${l[2]};color:${inkOn(l[2])}`, title: l[0], text: l[1] });
  }));
}
function openStation(i) { openPlace(stationPlace(i)); }
function renderSubbar() {
  $('#subbar').replaceChildren(h('div', { class: 'plan__row' },
    h('button', { class: 'icon-btn', type: 'button', id: 'subBack', 'aria-label': '지하철 노선도 닫기', svg: ic('back', 22), onclick: closeSubway }),
    h('div', { class: 'subbar__t' }, h('b', { text: '지하철 노선도' }), h('small', { text: '수도권·부산·대구·대전·광주 · 역을 누르면 길 안내' }))));
}
function subwaySheet() {
  const b = SUBV.basis, list = SUBV.list, out = [gpsAlert()];
  out.push(h('div', { class: 'sec-head subhead' }, h('h2', { text: '가까운 지하철역' }),
    h('span', { class: 'subhead__b' },
      h('span', { class: 'muted', id: 'subBasis', text: !b ? '' : b.me ? '내 위치에서' : '지도 가운데에서' }),
      b && !b.me && S.me ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'subToMe', onclick: () => $('#btnLocate').click() }, h('span', { svg: ic('locate', 16) }), '내 위치로') : null)));
  if (b && list.length === 1 && list[0].d > SUB_NEAR_M) out.push(h('p', { class: 'recline', text: `${b.me ? '내 위치' : '지도 가운데'}에서 3km 안에 지하철역이 없습니다. 가장 가까운 역은 ${fmtDistStr(list[0].d)} 떨어져 있습니다.` }));
  const ul = h('ul', { class: 'list' });
  for (const x of list) {
    ul.append(h('li', { class: 'item subitem', tabindex: '0', role: 'button', 'aria-label': `${subName(x.i)}, ${subLinesText(x.i)}, ${fmtDistStr(x.d)}, 걸어서 약 ${subWalkMin(x.d)}분`,
      onclick: () => openStation(x.i), onkeydown: e => { if (e.key === 'Enter') openStation(x.i); } },
      lineBadges(x.i),
      h('span', { class: 'item__txt' }, h('div', { class: 'item__name', text: subName(x.i) }), h('div', { class: 'item__addr', text: subLinesText(x.i) })),
      h('span', { class: 'subitem__d num' }, h('b', { text: fmtDistStr(x.d) }), h('small', { text: `걸어서 ${subWalkMin(x.d)}분` }))));
  }
  out.push(ul);
  const D = SUBWAY_DATA.date;
  out.push(h('p', { class: 'note', text: `걷는 시간은 곧은 거리에 돌아가는 길을 더해 어림했습니다. 노선은 역과 역을 곧게 이어 그려 실제 선로와 조금 다릅니다. 자료: 국토교통부 「도시철도 전체노선」(${D.route}) · 국가철도공단 「전체 도시철도역사정보」(${D.stations}).` }));
  return out.filter(Boolean);
}
