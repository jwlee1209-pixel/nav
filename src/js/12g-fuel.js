// ───────────────────────── 주유소·가스충전소 찾기(v6.8): 목록 화면 · 장소 카드의 칸 · 여는 단추 ─────────────────────────
// 여는 곳: 첫 화면 위의 칩, 차량 안내 중 아래 막대의 주유기 단추, 경유지를 찾을 때의 단추, 검색 칸(주유소·LPG·가스충전소 …). 자료와 셈은 05i

const FUEL_MORE = 15;
const FU = { kind: 'gas', at: 'me', max: FUEL_MORE, live: [], busy: false, wait: false, err: null, ctl: null, route: null };      // at 'me' 내 근처 · 'way' 가는 길 · 'dest' 도착지 근처
const fuelOpen = () => !!document.getElementById('fuelBox');
// 가는 길: 차량 안내 중이면 남은 길, 경로 화면에서 왔으면 고른 경로
function fuelRoute() {
  const n = S.nav, t = S.trip;
  if (n) return !n.legs && RT.carMode(n.mode) && n.route ? { route: n.route, from: n.lastSt ? n.lastSt.d : 0 } : null;
  return t && (t.mode || 'car') === 'car' && t.routes && t.routes[t.sel] ? { route: t.routes[t.sel], from: 0 } : null;
}
function openFuel(kind = '', at = '') {
  if (kind && kind !== store.settings.fuelKind) setS('fuelKind', kind);
  Object.assign(FU, { kind: store.settings.fuelKind === 'lpg' ? 'lpg' : 'gas', at: at || (fuelRoute() ? 'way' : 'me'), max: FUEL_MORE });
  if (FU.at === 'way' && !fuelRoute()) FU.at = 'me';
  openOverlay('주유소·가스충전소', [h('div', { id: 'fuelBox', class: 'power cant fuel' })]);
  if (!S.pushed) { try { history.pushState({ nv: 1 }, ''); S.pushed = true; } catch (e) { /* 무시 */ } }      // 휴대폰의 ‘뒤로’를 누르면 앱이 아니라 이 목록이 닫히게
  drawFuel();
  loadFuel();
}
// 거리를 재는 곳. 내 자리를 모르면 지도 가운데
function fuelBase() {
  const dest = powerDest(), c = MV.map && MV.map.getCenter();
  if (FU.at === 'dest' && dest) return { p: dest };
  if (S.me) return { p: S.me };
  return c && !S.nav ? { p: { lat: c.lat, lon: c.lng }, map: true } : { p: null };
}
async function loadFuel() {
  if (FU.ctl) FU.ctl.abort();
  const ctl = FU.ctl = new AbortController(), w = FU.at === 'way' ? fuelRoute() : null, kind = FU.kind;
  const still = () => FU.ctl === ctl && fuelOpen(), opt = { signal: ctl.signal, onPart: L => { if (still()) { FU.live = [...FU.live, ...L]; drawFuelList(); } } };
  Object.assign(FU, { live: [], err: null, busy: true, route: w && w.route, wait: FU.at === 'me' && !S.me && S.gps === 'wait' });
  FuelDB.load().then(() => { if (still()) drawFuelList(); });
  drawFuelList();
  // 앱을 켜자마자 열면 아직 현재 위치를 모른다 → 3초까지 기다린다. 더 늦게 잡히면 그때 다시(지도 가운데에서 잰 것을 그대로 두지 않는다)
  for (let i = 0; i < 20 && FU.wait; i++) { await sleep(150); if (!still()) return; if (S.me || S.gps !== 'wait') FU.wait = false; }
  FU.wait = false;
  const base = w ? null : fuelBase(), b = base && base.p;
  if (base && base.map && S.gps === 'wait') { const late = setInterval(() => { if (!still()) clearInterval(late); else if (S.me) { clearInterval(late); loadFuel(); } }, 500); }
  if (!w && !b) { FU.busy = false; drawFuelList(); return; }
  drawFuelList();
  try { await (w ? fuelLiveWay(w.route, kind, w.from, opt) : fuelLive(b, kind, opt)); }
  catch (e) { if (still()) FU.err = e; }
  await FuelDB.load();
  if (still()) { FU.busy = false; drawFuelList(); }
}
function drawFuel() {
  const box = document.getElementById('fuelBox'), dest = powerDest(), way = !!fuelRoute();
  if (!box) return;
  const again = () => { FU.max = FUEL_MORE; loadFuel(); };
  box.replaceChildren(...[
    h('div', { class: 'cant__segs' },
      seg([['gas', '주유소'], ['lpg', '가스충전소(LPG)']], FU.kind, k => { FU.kind = k; setS('fuelKind', k); again(); }, '무엇을 찾을까'),
      way || dest ? seg([['me', '내 근처'], way ? ['way', '가는 길'] : null, dest ? ['dest', '도착지 근처'] : null].filter(Boolean), FU.at, k => { FU.at = k; again(); }, '어디를 볼까') : null),
    h('div', { id: 'fuelList' })].filter(Boolean));
  drawFuelList();
}
// 상표: 간판 색 네모에 글자. 모르면 주유기(가스는 불꽃) 그림
const fuelBadge = x => (x.b ? h('span', { class: 'item__ic fuel__b', dataset: { b: x.b }, text: FUEL_BR[x.b] }) : h('span', { class: 'item__ic', svg: ic(FU.kind === 'lpg' ? 'flame' : 'pump', 20) }));
// ‘오른쪽 길가’처럼 어느 쪽에 있는지. 자리가 길 한가운데로 나오면(자료가 어긋남) 적지 않는다
function fuelSide(x) {
  if (x.at == null || x.x) return '';
  const d = Math.abs(x.off), s = x.off > 0 ? '오른쪽' : '왼쪽';
  return d < 12 ? '' : d <= 90 ? `길 ${s}` : `길에서 ${s}으로 ${Math.round(d / 10) * 10}m`;
}
function fuelItem(x, from) {
  const go = () => fuelGo(x), sub = [fuelSide(x), x.addr].filter(Boolean).join(' · ');
  return h('li', { class: 'item power__it fuel__it', tabindex: '0', role: 'button', onclick: go, onkeydown: e => { if (e.key === 'Enter') go(); } },
    fuelBadge(x),
    h('span', { class: 'item__txt' }, h('div', { class: 'item__name', text: x.name }),
      h('div', { class: 'item__addr' }, x.q ? h('b', { class: 'fuel__q', text: '영업 확인 필요' }) : '', x.q && sub ? ' · ' : '', sub || (x.q ? '' : ' '))),
    h('span', { class: 'item__dist num', text: fmtDistStr(x.at != null ? Math.max(0, x.at - from) : x.d) + (x.at != null ? ' 앞' : '') }));
}
function drawFuelList() {
  const box = document.getElementById('fuelList');
  if (!box) return;
  const ko = FUEL_KO[FU.kind], w = FU.at === 'way' ? fuelRoute() : null, b = w ? {} : fuelBase(), out = [];
  const r = w ? { list: fuelWay(w.route, FU.kind, FU.live, w.from + 30), xway: [] } : b.p ? fuelNear(b.p, FU.kind, FU.live) : { list: [], xway: [] };
  const L = r.list, from = w ? w.from : 0, wait = FU.busy || (!FuelDB.ready && !FuelDB.err);
  if (FU.wait) { box.replaceChildren(h('div', { class: 'loading', id: 'fuelGps' }, h('span', { class: 'spinner' }), '현재 위치를 찾는 중입니다…')); return; }
  if (!w && !b.p) { box.replaceChildren(h('p', { class: 'empty', text: gpsMsg('long') || '현재 위치를 찾는 중입니다…' })); return; }
  out.push(h('p', { class: 'cant__n', id: 'fuelN' }, L.length ? `${w ? '가는 길' : '가까운'} ${ko} ${Math.min(L.length, FU.max)}곳${w ? ' · 지나는 순서' : ''}` : wait ? '' : `${ko} 없음`,
    wait ? h('span', { class: 'fuel__wait' }, h('span', { class: 'spinner spinner--sm' }), L.length ? '더 찾는 중…' : `${ko}를 찾는 중…`) : null));
  if (b.map) out.push(h('p', { class: 'note', text: '현재 위치를 몰라 지도 가운데에서 잰 거리입니다.' }));
  if (L.length) out.push(h('ul', { class: 'list' }, ...L.slice(0, FU.max).map(x => fuelItem(x, from))));
  else if (!wait) out.push(h('p', { class: 'empty', text: w ? `앞으로 갈 길 곁에 지도 자료에 나온 ${ko}가 없습니다. ‘내 근처’를 눌러 보세요.` : `30km 안에 지도 자료에 나온 ${ko}가 없습니다.` }));
  if (FU.err && !wait) out.push(h('p', { class: 'warnline', id: 'fuelErr', text: `지도 자료를 받지 못해 ${FuelDB.of(FU.kind).length ? '앱에 든 목록만 보여 줍니다' : '찾지 못했습니다'}. 인터넷 연결을 확인하고 다시 열어 보세요.` }));
  if (L.length > FU.max || (L.length && !S.nav)) out.push(h('div', { class: 'cant__btns' },
    L.length > FU.max ? h('button', { class: 'btn btn--sm', type: 'button', id: 'fuelMore', text: `더 보기 (${L.length - FU.max}곳)`, onclick: () => { FU.max += FUEL_MORE * 2; drawFuelList(); } }) : null,
    !S.nav ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'fuelMap', onclick: () => fuelMap(L) }, h('span', { svg: ic('pin', 16) }), '지도에서 보기') : null));
  const X = r.xway.filter(x => x.d <= 10000).slice(0, 4);
  if (X.length) out.push(h('section', { class: 'group', id: 'fuelXway' }, h('h2', { text: '고속도로 휴게소 안' }), h('p', { class: 'power__p', text: '고속도로를 달리고 있을 때만 들어갈 수 있습니다.' }), h('ul', { class: 'list' }, ...X.map(x => fuelItem(x, 0)))));
  if (!S.nav) out.push(h('div', { class: 'handoff', id: 'fuelPrice' },
    h('div', { class: 'handoff__txt' }, h('b', { text: '값 비교는 오피넷 앱에서' }), h('span', { text: `오피넷이 웹 화면에는 유가를 내주지 않아 이 목록에는 값이 없습니다.${ENV.mobile ? ' 스토어 화면이 나오면 ‘열기’를 누르세요.' : ''}` })),
    h('div', { class: 'handoff__btns' }, appBtn(OPINET_APP, 'opinet', { bid: 'fuelOpinet' }))));
  out.push(h('p', { class: 'credits', id: 'fuelSrc', text: fuelCredit() }));
  box.replaceChildren(...out);
}
function fuelCredit() {
  const k = FU.kind, day = FuelDB.at[k] ? `${+FuelDB.at[k].slice(0, 4)}년 ${+FuelDB.at[k].slice(5)}월` : '';
  return [FuelDB[k].length ? `앱에 든 ${FUEL_KO[k]} ${FuelDB[k].length.toLocaleString('ko-KR')}곳: ${k === 'gas' ? '지방자치단체' : '한국가스안전공사'} 「${FuelDB.src[k]}」${day ? `(${day} 기준${k === 'gas' ? ', 자료를 낸 시·군·구만' : ''})` : ''}.` : '',
    `지도 자료: ${vwKey() ? '브이월드 · ' : ''}OpenStreetMap(Photon).`,
    k === 'lpg' && !FuelDB.lpg.length ? '가스충전소는 이름을 보고 가려내므로 빠진 곳이 있을 수 있습니다.' : '', '문을 닫았거나 쉬는 곳일 수 있습니다.'].filter(Boolean).join(' ');
}

// ── 고른 곳으로 ── 안내 중이면 들렀다 가기, 아니면 장소 카드(거기서 길 안내·경유지·저장)
const fuelPlace = x => ({ name: x.name, addr: x.addr, lat: x.lat, lon: x.lon, cat: [FUEL_BR[x.b], x.gas && x.lpg ? '주유소·가스충전소' : FUEL_KO[x.lpg && !x.gas ? 'lpg' : 'gas']].filter(Boolean).join(' '), fuel: x, src: 'fuel' });
async function fuelGo(x) {
  const n = S.nav, p = fuelPlace(x);
  if (!n) { closeOverlay(); openPlace(p); return; }
  if (n.sim) { toast('모의 주행에서는 들를 곳을 넣을 수 없습니다'); return; }
  const on = x.at != null && n.route === FU.route && n.lastSt, left = on ? x.at - n.lastSt.d : S.me ? hav([S.me.lon, S.me.lat], [x.lon, x.lat]) : x.d;
  if (on && left < 30) { toast('이미 지나친 곳입니다'); drawFuelList(); return; }
  const own = n.follow && n.follow.kind === 'track';
  if (!await ask(`‘${x.name}’에 들렀다 갈까요? ${on ? `${fmtDistStr(left)} 앞` : `여기서 ${fmtDistStr(left)}`}입니다.${own ? ` 들른 뒤에는 ${trackWord(n.follow)} 대신 보통 길로 안내합니다.` : ''}`, { ok: '들렀다 가기' }) || S.nav !== n) return;
  closeOverlay();
  powerStop(p, on && n.route === FU.route ? fuelAfter(n.route, n.lastSt.d, x.at) : 0);      // 앞에 다른 경유지가 있으면 그다음에
}
// 경로 화면에서 경유지로 넣기: ‘가는 길’에서 고른 주유소는 지나는 차례에 맞춰, 그 밖의 곳은 맨 뒤에
function putStop(p) {
  const t = S.trip, x = p.fuel, k = x && x.at != null && t.routes[t.sel] === FU.route ? fuelAfter(FU.route, 0, x.at) : t.stops.length;
  t.stops.splice(k, 0, p);
}
// 목록을 검색 결과처럼 지도에 번호로
function fuelMap(L) {
  const items = L.slice(0, 40).map(fuelPlace);
  closeOverlay();
  $('#q').value = S.lastQuery = FUEL_KO[FU.kind];
  S.searching = false;
  S.results = { items, errors: [], note: L.length > items.length ? `가까운 ${items.length}곳만 지도에 표시했습니다.` : '' };
  go('search');
  setSheetSize('peek');
  MV.setHits(items);
  MV.fit(items.slice(0, 8).map(p => [p.lon, p.lat]), { padding: { top: 120, bottom: innerWidth >= 760 ? 60 : Math.min(innerHeight * 0.55, innerHeight - 260), left: innerWidth >= 760 ? 440 : 40, right: 40 } });
}
// 장소 카드에 붙는 칸: 값과 영업시간은 지도 앱의 그 주유소 화면에서
function fuelCard(p) {
  const x = p.fuel, words = [x.x ? '고속도로 휴게소 안이라 고속도로를 달리고 있을 때만 들어갈 수 있습니다.' : '', x.q ? '지금 영업하는지 확인되지 않은 곳입니다. 먼저 지도 앱에서 확인하세요.' : ''].filter(Boolean);
  const L = mapLinks([x.name, (x.addr.match(/\S+[시군구](?=\s)/g) || []).pop()].filter(Boolean).join(' '), x, APP_URL), dot = () => h('span', { class: 'handoff__dot', 'aria-hidden': 'true' });
  return h('section', { class: 'fuelcard', id: 'fuelCard' },
    ...words.map(t => h('p', { class: 'warnline', text: t })),
    x.tel ? h('a', { class: 'btn btn--sm', id: 'fuelTel', href: `tel:${x.tel.replace(/\D/g, '')}`, text: `전화 ${x.tel}` }) : null,
    h('div', { class: 'handoff handoff--st' },
      h('div', { class: 'handoff__txt' }, h('b', { text: '값과 영업시간은 지도 앱에서' }), h('span', { text: '이 이름으로 찾은 화면이 열립니다.' })),
      h('div', { class: 'handoff__btns' },
        h('a', { class: 'btn handoff__kakao', id: 'fuelKakao', href: ENV.android ? L.kakaoIntent : L.kakaoWeb, target: ENV.android ? null : '_blank', rel: 'noopener' }, dot(), '카카오맵'),
        ENV.mobile ? h('button', { class: 'btn handoff__naver', id: 'fuelNaver', type: 'button', onclick: () => openNaverApp(L) }, dot(), '네이버 지도')
          : h('a', { class: 'btn handoff__naver', id: 'fuelNaver', href: L.naverWeb, target: '_blank', rel: 'noopener' }, dot(), '네이버 지도'))));
}

// ── 여는 단추 ──
const fuelChip = () => { const k = store.settings.fuelKind === 'lpg' ? 'lpg' : 'gas'; return h('button', { class: 'chip chip--fuel', type: 'button', id: 'chipFuel', 'aria-label': `가까운 ${FUEL_KO[k]} 찾기`, onclick: () => openFuel() }, h('span', { svg: ic(k === 'lpg' ? 'flame' : 'pump', 17) }), FUEL_KO[k]); };
const fuelBtn = (id, kind, at, b, s) => h('button', { class: 'a2hs__main powerhint', type: 'button', id, onclick: () => openFuel(kind, at) },
  h('span', { class: 'item__ic', svg: ic(kind === 'lpg' ? 'flame' : 'pump', 20) }), h('span', { class: 'a2hs__txt' }, h('b', { text: b }), h('small', { text: s })));
// 검색 칸: 주유소·LPG 같은 말을 쳤거나, 경유지를 고르려고 연 빈 검색 칸일 때
function fuelHint(q) {
  const k = fuelWord(q);
  if (k) return fuelBtn('fuelHint', k, '', `${FUEL_KO[k]} 보기`, fuelRoute() ? '가는 길에 있는 곳, 가까운 곳' : '가까운 순서로');
  return !q.trim() && S.pick === 'stop' && fuelRoute() ? fuelBtn('fuelStop', '', 'way', '가는 길 주유소·가스충전소', '고른 경로 곁에 있는 곳을 지나는 순서로') : null;
}
