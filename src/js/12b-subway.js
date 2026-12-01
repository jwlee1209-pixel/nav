// ───────────────────────── 지하철 노선도 화면(v4.0~v4.3) ─────────────────────────
// 첫 화면 오른쪽 ‘지하철’ 단추 → 지도에 노선·역을 켜고, 아래 목록에 가까운 역(3km 안 6곳)을 거리·걷는 시간과 함께.
//  · 기준점: 내 위치. 지도를 옮기거나 확대해도 기준점·목록은 그대로 둔다(v4.1 — 예전에는 지도 가운데로 바뀌어
//    어디서 잰 거리인지 알 수 없었다). 지도의 빈 곳을 누르면 그곳에 빨간 핀을 꽂고 그곳에서 가까운 역을 보여 준다
//    (다시 누르면 핀을 옮긴다). 목록 위 ‘내 위치로’나 오른쪽 ‘내 위치’ 단추를 누르면 핀을 빼고 내 위치 기준으로.
//    위치를 아직 모르면 지도 가운데에 핀을 꽂아 두고, 위치가 처음 잡히면 핀을 빼고 내 위치와 가까운 역들이 보이게 맞춘다.
//  · 지도: 가까운 역에 고리와 역 이름·‘350m · 5분’, 기준점에서 가장 가까운 역까지 점선.
//  · 역(목록·지도·고리)을 누르면 장소 카드(노선 배지, 기준점에서 거리, 여기로 길 안내·걸어서·저장). 핀 기준이면 ‘걸어서’는
//    핀에서 그 역까지 걷는 길. 뒤로 가면 노선도로, 노선도에서 뒤로 가면 끈다.
//  · 역 카드 아래에 다음 열차(v4.2, 시간표 — 07i-subtime.js)와 실시간 도착을 볼 지도 앱 단추.
//  · 지도를 길게 누르면(v4.3) 그곳 장소 카드(주소·여기로 길 안내·저장)와 함께 그곳에서 가까운 역 4곳 — 그곳이 핀 기준점이 된다.
//    내 장소(집·회사·즐겨찾기) 카드도 그곳에서 가까운 역. 그 목록에서 연 역 카드는 그 장소에서 재고, 뒤로 가면 그 카드로.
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
  subFitAround(S.me);
  S.mapMoved = false;
}
// c(내 위치·누른 곳·장소)와 가까운 역(3km 안 셋까지)이 한눈에 보이게. 3km 안에 역이 없으면 그곳으로만
function subFitAround(c) {
  const near = nearStations(c, { n: 3 }).filter(x => x.d <= SUB_NEAR_M);
  MV.follow = false;
  if (!near.length) { MV.map.easeTo({ center: [c.lon, c.lat], zoom: Math.max(MV.map.getZoom(), 14), duration: 600 }); return; }
  MV.fit([[c.lon, c.lat], ...near.map(x => [subSt(x.i)[1], subSt(x.i)[2]])], { duration: 600, padding: subPad() });
}
// 맞출 때 둘레: 위쪽 칸(노선도 칸·검색 칸) 아래로 고리 위 ‘거리 · 분’, 아래 목록 위로 동그라미 밑 역 이름이 들어갈 만큼
function subPad() {
  const p = MV.overviewPad();
  if (innerWidth >= 760) return { ...p, top: p.top + 24, bottom: p.bottom + 24 };
  const topEl = ['#subbar', '#top'].map(q => $(q)).find(e => e && e.offsetParent);
  const bar = (topEl && topEl.getBoundingClientRect().bottom) || 70, sh = $('#sheet').offsetHeight || innerHeight * 0.4;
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
// 역 카드 열기. 장소 카드(누른 곳·내 장소)에서 열면 뒤로 가기로 그 카드로 돌아간다(S.placeBack — 역 카드에서 다른 역을 열어도 그대로)
function openStation(i) {
  const cur = S.screen === 'place' ? S.place : null;
  S.placeBack = cur ? (cur.sub == null ? cur : S.placeBack || null) : null;
  STT.day = null;                                   // 역 카드를 새로 열면 시간표 요일은 오늘로
  openPlace(stationPlace(i));
}
// 장소 카드(지하철역): 핀 기준이면 핀에서 잰 거리와 핀에서 걷는 길. 내 위치 기준이면 null
// 장소 카드의 ‘가까운 지하철역’에서 연 역(v4.3)은 그 장소에서 잰다(누른 곳 · 집 · 가온카페 …)
function stationFrom() {
  if (!S.subway) return null;
  const pb = S.placeBack;
  if (pb) {
    const nm = pb.tap ? '누른 곳' : (pb.label || pb.name || '이곳');
    return { p: { lat: pb.lat, lon: pb.lon }, me: false, name: nm, origin: { name: pb.tap ? '지도에서 누른 곳' : nm, lat: pb.lat, lon: pb.lon } };
  }
  const b = SUBV.basis;
  return b && !b.me ? { ...b, name: subFrom(b), origin: { name: b.auto ? '지도의 핀 위치' : '지도에서 누른 곳', lat: b.p.lat, lon: b.p.lon } } : null;
}
// 가까운 역 목록 한 줄: 노선 배지 · 역 이름·노선 · 거리·걸어서 몇 분(누르면 역 카드)
function subItem(x, from) {
  return h('li', { class: 'item subitem', tabindex: '0', role: 'button', 'aria-label': `${subName(x.i)}, ${subLinesText(x.i)}, ${from}에서 ${fmtDistStr(x.d)}, 걸어서 약 ${subWalkMin(x.d)}분`,
    onclick: () => openStation(x.i), onkeydown: e => { if (e.key === 'Enter') openStation(x.i); } },
    lineBadges(x.i),
    h('span', { class: 'item__txt' }, h('div', { class: 'item__name', text: subName(x.i) }), h('div', { class: 'item__addr', text: subLinesText(x.i) })),
    h('span', { class: 'subitem__d num' }, h('b', { text: fmtDistStr(x.d) }), h('small', { text: `걸어서 ${subWalkMin(x.d)}분` })));
}
// 노선도에서 연 장소 카드(지도를 길게 누른 곳·내 장소, v4.3): 그곳에서 가까운 역 4곳(3km 안 — 없으면 가장 가까운 한 곳).
// 지도에도 그곳에서 고리·거리·점선을 그린다(누른 곳은 핀 기준이라 refreshSub 가 이미 그렸다)
function placeStations(p) {
  const list = nearStations(p, { n: 4 }), from = p.tap ? '누른 곳' : '이곳';
  if (!p.tap) MV.setSubNear(list, p);
  const box = h('section', { class: 'plstations', id: 'plStations', 'aria-label': '가까운 지하철역' },
    h('div', { class: 'sec-head subhead' }, h('h3', { text: '가까운 지하철역' }),
      h('span', { class: 'subhead__b' }, h('span', { class: 'muted subbasis' }, p.tap ? h('i', { class: 'subpin', 'aria-hidden': 'true' }) : null, `${from}에서`))));
  if (list.length === 1 && list[0].d > SUB_NEAR_M) box.append(h('p', { class: 'recline', text: `${from}에서 3km 안에 지하철역이 없습니다. 가장 가까운 역은 ${fmtDistStr(list[0].d)} 떨어져 있습니다.` }));
  box.append(h('ul', { class: 'list' }, ...list.map(x => subItem(x, from))));
  return box;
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
  out.push(h('ul', { class: 'list' }, ...list.map(x => subItem(x, from))));
  const D = SUBWAY_DATA.date;
  out.push(h('p', { class: 'note', text: `수도권·부산·대구·대전·광주의 도시철도 ${SUBWAY_DATA.lines.length}개 노선입니다. 걷는 시간은 곧은 거리에 돌아가는 길을 더해 어림했습니다. 노선은 역과 역을 곧게 이어 그려 실제 선로와 조금 다릅니다. 자료: 국토교통부 「도시철도 전체노선」(${D.route}) · 국가철도공단 「전체 도시철도역사정보」(${D.stations}).` }));
  return out.filter(Boolean);
}

// ── 역 카드: 다음 열차(v4.2) ──
// 노선·방면마다 다음 열차(시간표 기준)와 그 뒤 두 대, 평일·토·휴일 고르기, 실시간은 지도 앱(카카오맵·네이버 지도)으로.
// 받는 동안·받은 뒤에는 이 칸(#stTimes)만 다시 그리고, 카드를 연 동안 20초마다 남은 시간을 고친다(subTimesTick).
const STT = { i: null, data: null, err: null, loading: false, day: null, timer: 0, ctl: null };
function stationTimes(i) {
  if (STT.i !== i) {
    if (STT.ctl) STT.ctl.abort();
    Object.assign(STT, { i, data: null, err: null, loading: false, day: null, ctl: null });
    if (odKey()) loadStationTimes(i);
  }
  if (!STT.timer) STT.timer = setInterval(subTimesTick, 20000);
  return timesBox(i);
}
async function loadStationTimes(i) {
  const ctl = new AbortController();
  if (STT.ctl) STT.ctl.abort();
  STT.ctl = ctl; STT.loading = true; STT.err = null;
  try { const v = await stationTimetables(i, ctl.signal); if (STT.i === i) STT.data = v; }
  catch (e) { if (ctl.signal.aborted) return; if (STT.i === i) STT.err = e; }
  finally { if (STT.ctl === ctl) { STT.loading = false; STT.ctl = null; } }
  subTimesTick();
}
// 열린 역 카드의 열차 칸만 다시 그린다(카드가 닫혔으면 시계를 멈춘다)
function subTimesTick() {
  const open = S.screen === 'place' && S.place && S.place.sub != null && S.place.sub === STT.i;
  if (!open) { clearInterval(STT.timer); STT.timer = 0; return; }
  const el = $('#stTimes');
  if (el) el.replaceWith(timesBox(STT.i));
}
function timesBox(i) {
  const sv = serviceNow(), kind = STT.day || sv.kind;
  const box = h('section', { class: 'sttimes', id: 'stTimes', 'aria-label': '다음 열차' });
  box.append(h('div', { class: 'sttimes__head' },
    h('h3', { text: '다음 열차' }),
    h('span', { class: 'sttimes__day', id: 'stDay', text: `시간표 · ${DAY_KO[kind]}` }),
    seg([['ord', '평일'], ['sat', '토'], ['sun', '휴일']], kind, k => { STT.day = k === sv.kind ? null : k; subTimesTick(); }, '시간표 요일')));
  if (!odKey()) {
    box.append(h('p', { class: 'sttimes__msg', text: 'ODsay 키를 넣으면 노선·방면마다 다음 열차를 시간표로 보여 줍니다(대중교통 길찾기에 쓰는 키와 같습니다).' }),
      h('button', { class: 'btn btn--sm', type: 'button', id: 'stKey', onclick: openTransitKey, text: 'ODsay 키 넣기' }));
  } else if (STT.err) {
    box.append(h('p', { class: 'sttimes__msg', text: STT.err.kind === 'key' || STT.err.kind === 'quota' || STT.err.kind === 'net' ? STT.err.msg : '시간표를 받지 못했습니다.' }),
      h('div', { class: 'sttimes__btns' },
        h('button', { class: 'btn btn--sm', type: 'button', id: 'stRetry', text: '다시 받기', onclick: () => { loadStationTimes(i); subTimesTick(); } }),
        STT.err.kind === 'key' || STT.err.kind === 'net' ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: openTransitKey, text: '키 확인하기' }) : null));
  } else if (!STT.data) {
    box.append(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), '시간표를 받는 중…'));
  } else if (!STT.data.length) {
    box.append(h('p', { class: 'sttimes__msg', text: '이 역의 시간표를 찾지 못했습니다. 지도 앱에서 보세요.' }));
  } else {
    for (const ln of STT.data) box.append(lineTimes(ln, kind, sv));
    box.append(h('p', { class: 'note', text: '시간표 기준이라 실제와 몇 분 다를 수 있습니다.' }));
  }
  box.append(realtimeBox(i));
  return box;
}
// 한 노선: 방면마다 ‘청량리 방면 · 3분 뒤’ + ‘14:27 광운대행 · 다음 14:33, 14:39 급행’. 열차가 끝났으면 다음 운행일 첫차
function lineTimes(ln, kind, sv) {
  const l = ln.li >= 0 ? subLine(ln.li) : null;
  const el = h('div', { class: 'stline' }, h('div', { class: 'stline__name' },
    l ? h('span', { class: 'lbadge' + (l[1].length > 1 ? ' lbadge--wide' : ''), style: `--c:${l[2]};color:${inkOn(l[2])}`, 'aria-hidden': 'true', text: l[1] }) : null,
    h('b', { text: l ? l[0] : (lineShort(ln.lane) || '지하철') })));
  if (ln.err || !ln.tt) { el.append(h('p', { class: 'stline__msg', text: '이 노선은 시간표를 받지 못했습니다.' })); return el; }
  const day = ln.tt[kind], tag = x => (x[2] === 1 ? ' 급행' : x[2] === 2 ? ' 특급' : '');
  let rows = 0;
  for (const w of ['up', 'down']) {
    const list = day[w];
    if (!list.length) continue;
    rows++;
    const way = wayLabel(ln.tt[w + 'Way'], w), nx = nextTrains(list, sv.min, 3);
    if (!nx.length) {
      const first = ln.tt[STT.day ? kind : sv.nextKind][w][0] || list[0];
      el.append(h('div', { class: 'stway' }, h('span', { class: 'stway__name', text: way }),
        h('span', { class: 'stway__wait stway__wait--end', text: '오늘 열차 끝' }),
        h('span', { class: 'stway__more num', text: `첫차 ${hhmm(first[0])} ${first[1]}행${tag(first)}` })));
      continue;
    }
    const [a, ...rest] = nx;
    const more = `${hhmm(a[0])} ${a[1]}행${tag(a)}` + (rest.length ? ` · 다음 ${rest.map(x => hhmm(x[0]) + (x[1] !== a[1] ? ` ${x[1]}행` : '') + tag(x)).join(', ')}` : '');
    el.append(h('div', { class: 'stway' },
      h('span', { class: 'stway__name', text: way }),
      h('span', { class: 'stway__wait' + (a[0] - sv.min < 1 ? ' stway__wait--now' : ''), text: waitText(a[0], sv.min) }),
      h('span', { class: 'stway__more num', text: more })));
  }
  if (!rows) el.append(h('p', { class: 'stline__msg', text: `${DAY_KO[kind]} 시간표가 없습니다.` }));
  return el;
}
// 실시간 도착: 카카오맵(안드로이드는 앱 — 없으면 웹)·네이버 지도(휴대폰은 앱 — 없으면 스토어, 컴퓨터는 웹)
function realtimeBox(i) {
  const L = stationLinks(i, APP_URL), dot = () => h('span', { class: 'handoff__dot', 'aria-hidden': 'true' });
  const kakao = h('a', { class: 'btn handoff__kakao', id: 'stKakao', href: ENV.android ? L.kakaoIntent : L.kakaoWeb, target: ENV.android ? null : '_blank', rel: 'noopener' }, dot(), '카카오맵');
  const naver = ENV.mobile
    ? h('button', { class: 'btn handoff__naver', id: 'stNaver', type: 'button', onclick: () => openNaverApp(L) }, dot(), '네이버 지도')
    : h('a', { class: 'btn handoff__naver', id: 'stNaver', href: L.naverWeb, target: '_blank', rel: 'noopener' }, dot(), '네이버 지도');
  return h('div', { class: 'handoff handoff--st' },
    h('div', { class: 'handoff__txt' }, h('b', { text: '실시간 도착은 지도 앱에서' }), h('span', { text: '카카오맵·네이버 지도에서 이 역을 찾아 열차가 지금 어디쯤 오는지 봅니다.' })),
    h('div', { class: 'handoff__btns' }, kakao, naver));
}
function openNaverApp(L) {
  if (ENV.android) { location.href = L.naverIntent; return; }
  let gone = false;
  const hide = () => { gone = true; };
  document.addEventListener('visibilitychange', hide, { once: true });
  location.href = L.naverApp;
  setTimeout(() => { document.removeEventListener('visibilitychange', hide); if (!gone && document.visibilityState === 'visible') location.href = L.naverStore; }, 1600);
}
