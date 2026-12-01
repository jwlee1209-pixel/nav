// ───────────────────────── 지하철 노선도 화면(v4.0, v4.1) ─────────────────────────
// 첫 화면 오른쪽 ‘지하철’ 단추 → 지도에 노선·역을 켜고, 아래 목록에 가까운 역(3km 안 6곳)을 거리·걷는 시간과 함께.
//  · 기준점: 내 위치. 지도를 옮기거나 확대해도 기준점·목록은 그대로 둔다(v4.1 — 예전에는 지도 가운데로 바뀌어
//    어디서 잰 거리인지 알 수 없었다). 지도의 빈 곳을 누르면 그곳에 빨간 핀을 꽂고 그곳에서 가까운 역을 보여 준다
//    (다시 누르면 핀을 옮긴다). 목록 위 ‘내 위치로’나 오른쪽 ‘내 위치’ 단추를 누르면 핀을 빼고 내 위치 기준으로.
//    위치를 아직 모르면 지도 가운데에 핀을 꽂아 두고, 위치가 처음 잡히면 핀을 빼고 내 위치와 가까운 역들이 보이게 맞춘다.
//  · 지도: 가까운 역에 고리와 역 이름·‘350m · 5분’, 기준점에서 가장 가까운 역까지 점선.
//  · 역(목록·지도·고리)을 누르면 장소 카드(노선 배지, 기준점에서 거리, 여기로 길 안내·걸어서·저장). 핀 기준이면 ‘걸어서’는
//    핀에서 그 역까지 걷는 길. 뒤로 가면 노선도로, 노선도에서 뒤로 가면 끈다.
//  · 다른 화면(검색·경로·안내)으로 가면 노선도를 끈다(go).
const SUBV = { basis: null, list: [], key: '', waitFit: false, pin: null };
function openSubway() {
  if (S.nav) return;
  S.subway = true; S.results = null; S.pick = null; S.mapMoved = false;
  SUBV.pin = null;
  MV.setSubway(true);
  go('subway');
  SUBV.key = ''; SUBV.waitFit = true;      // 목록을 그려 아래 칸 높이가 정해진 뒤 지도를 맞춘다
  refreshSub(true);
}
function closeSubway() {
  S.subway = false; SUBV.waitFit = false; SUBV.pin = null;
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
// 기준점: 핀(지도에서 누른 곳 — 위치를 모를 때는 지도 가운데에 저절로 꽂은 핀) 또는 내 위치
function subBasis() {
  if (SUBV.pin) return { p: SUBV.pin, me: false, auto: !!SUBV.pin.auto };
  return S.me ? { p: S.me, me: true } : null;
}
// 기준점 이름: ‘내 위치’ · ‘누른 곳’ · ‘핀 위치’(저절로 꽂은 핀)
const subFrom = b => (!b ? '' : b.me ? '내 위치' : b.auto ? '핀 위치' : '누른 곳');
// 지도의 빈 곳을 눌렀을 때: 그곳에 핀을 꽂고 그곳 기준으로(지도는 움직이지 않고, 내 위치 따라가기도 멈춘다)
function setSubPin(ll) {
  SUBV.pin = { lat: ll.lat, lon: ll.lng != null ? ll.lng : ll.lon };
  SUBV.waitFit = false;
  MV.setSubPin(SUBV.pin);
  MV.follow = false; S.followHome = false; S.mapMoved = true;
  $('#btnLocate').setAttribute('aria-pressed', 'false');
  refreshSub(true);
}
// 핀을 빼고 내 위치 기준으로. fit: 내 위치와 가까운 역이 보이게 지도를 맞춘다(목록 위 ‘내 위치로’)
function subToMe(fit) {
  SUBV.pin = null;
  MV.setSubPin(null);
  refreshSub(true);
  if (fit && S.me) { measure(); subFit(); }
}
// 목록·지도 표시를 다시(내 위치가 바뀌거나 기준점이 바뀌었을 때). 바뀐 것이 없으면 그대로
function refreshSub(force) {
  if (!S.subway) return;
  if (SUBV.pin && SUBV.pin.auto && S.me) { SUBV.pin = null; MV.setSubPin(null); force = true; }      // 위치가 잡혔다 → 내 위치 기준
  if (!SUBV.pin && !S.me) {                                                                            // 위치를 모른다 → 지도 가운데에 핀
    const c = MV.map.getCenter();
    SUBV.pin = { lat: c.lat, lon: c.lng, auto: true };
    MV.setSubPin(SUBV.pin); force = true;
  }
  if (SUBV.waitFit && S.me && !SUBV.pin && !S.mapMoved) {
    SUBV.waitFit = false;
    requestAnimationFrame(() => { measure(); if (S.subway && S.screen === 'subway' && !SUBV.pin) subFit(); });
  }
  const b = subBasis(), list = nearStations(b.p);
  const key = (b.me ? 'm' : `p${b.p.lat.toFixed(6)},${b.p.lon.toFixed(6)}`) + ':' + list.map(x => x.i + ':' + Math.round(x.d / 10)).join(',');
  if (!force && key === SUBV.key) return;
  SUBV.key = key; SUBV.basis = b; SUBV.list = list;
  MV.setSubNear(list, b.p);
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
// 장소 카드(지하철역): 핀 기준이면 핀에서 잰 거리와 핀에서 걷는 길. 내 위치 기준이면 null
function stationFrom() {
  const b = S.subway ? SUBV.basis : null;
  return b && !b.me ? { ...b, name: subFrom(b), origin: { name: b.auto ? '지도의 핀 위치' : '지도에서 누른 곳', lat: b.p.lat, lon: b.p.lon } } : null;
}
function renderSubbar() {
  $('#subbar').replaceChildren(h('div', { class: 'plan__row' },
    h('button', { class: 'icon-btn', type: 'button', id: 'subBack', 'aria-label': '지하철 노선도 닫기', svg: ic('back', 22), onclick: closeSubway }),
    h('div', { class: 'subbar__t' }, h('b', { text: '지하철 노선도' }), h('small', { text: '지도를 누르면 그곳에서 가까운 역을 찾습니다' }))));
}
function subwaySheet() {
  const b = SUBV.basis, list = SUBV.list, out = [gpsAlert()], from = subFrom(b);
  out.push(h('div', { class: 'sec-head subhead' }, h('h2', { text: '가까운 지하철역' }),
    h('span', { class: 'subhead__b' },
      h('span', { class: 'muted subbasis', id: 'subBasis' }, b && !b.me ? h('i', { class: 'subpin', 'aria-hidden': 'true' }) : null, from ? from + '에서' : ''),
      b && !b.me && S.me ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'subToMe', onclick: () => subToMe(true) }, h('span', { svg: ic('locate', 16) }), '내 위치로') : null)));
  if (b && list.length === 1 && list[0].d > SUB_NEAR_M) out.push(h('p', { class: 'recline', text: `${from}에서 3km 안에 지하철역이 없습니다. 가장 가까운 역은 ${fmtDistStr(list[0].d)} 떨어져 있습니다.` }));
  const ul = h('ul', { class: 'list' });
  for (const x of list) {
    ul.append(h('li', { class: 'item subitem', tabindex: '0', role: 'button', 'aria-label': `${subName(x.i)}, ${subLinesText(x.i)}, ${from}에서 ${fmtDistStr(x.d)}, 걸어서 약 ${subWalkMin(x.d)}분`,
      onclick: () => openStation(x.i), onkeydown: e => { if (e.key === 'Enter') openStation(x.i); } },
      lineBadges(x.i),
      h('span', { class: 'item__txt' }, h('div', { class: 'item__name', text: subName(x.i) }), h('div', { class: 'item__addr', text: subLinesText(x.i) })),
      h('span', { class: 'subitem__d num' }, h('b', { text: fmtDistStr(x.d) }), h('small', { text: `걸어서 ${subWalkMin(x.d)}분` }))));
  }
  out.push(ul);
  const D = SUBWAY_DATA.date;
  out.push(h('p', { class: 'note', text: `수도권·부산·대구·대전·광주의 도시철도 ${SUBWAY_DATA.lines.length}개 노선입니다. 걷는 시간은 곧은 거리에 돌아가는 길을 더해 어림했습니다. 노선은 역과 역을 곧게 이어 그려 실제 선로와 조금 다릅니다. 자료: 국토교통부 「도시철도 전체노선」(${D.route}) · 국가철도공단 「전체 도시철도역사정보」(${D.stations}).` }));
  return out.filter(Boolean);
}
