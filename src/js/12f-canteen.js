// ───────────────────────── 공공 식당(v6.5): 목록 화면 · 장소 카드의 칸 · 검색 칸의 단추 ─────────────────────────
// 여는 곳: 첫 화면 아래 ‘공공 식당’, 검색 칸(구내식당·공공 식당·세무서 식당 …). 자료와 셈은 05h·07j

const CT_MORE = 20;
const CT = { at: 'me', q: '', today: false, max: CT_MORE };      // at 'me' 내 근처 · 'dest' 도착지 근처, q 거르는 말, today 오늘 먹을 수 있는 곳만
const cantOff = () => (store.meta && Array.isArray(store.meta.cantOff) ? store.meta.cantOff : []);      // 목록에서 숨긴 곳(가 보니 안 되더라)
function setCantOff(L) { store.meta = { ...store.meta, cantOff: L }; saveStore(); }
const cantDate = () => { const [y, m, d] = CANT_DATA.at.split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };

function openCanteens() {
  Object.assign(CT, { at: 'me', q: '', max: CT_MORE });
  openOverlay('공공 식당', [h('div', { id: 'cantBox', class: 'power cant' })]);
  drawCanteens();
}
// 거리를 재는 곳. 내 자리를 모르면 지도 가운데
function cantBase() {
  const dest = powerDest(), c = MV.map && MV.map.getCenter();
  if (CT.at === 'dest' && dest) return { p: dest };
  if (S.me) return { p: S.me };
  return c ? { p: { lat: c.lat, lon: c.lng }, map: true } : { p: null };
}
function drawCanteens() {
  const box = document.getElementById('cantBox'), dest = powerDest();
  if (!box) return;
  const again = () => { CT.max = CT_MORE; drawCantList(); };
  const find = h('input', { class: 'field field--wide cant__find', id: 'cantQ', type: 'search', autocomplete: 'off', enterkeyhint: 'done', placeholder: '이름·지역 (예: 영등포, 세무서)', 'aria-label': '이름·지역으로 거르기', value: CT.q,
    oninput: e => { CT.q = e.target.value; again(); }, onkeydown: e => { if (e.key === 'Enter') e.target.blur(); } });
  box.replaceChildren(...[
    h('p', { class: 'power__p cant__lead', text: '공공기관 식당 가운데 일반인도 사 먹을 수 있다고 공식 누리집에 적힌 곳입니다. 방침과 시간은 바뀔 수 있으니 가기 전에 전화로 확인하세요.' }),
    find,
    h('div', { class: 'cant__segs' },
      dest ? seg([['me', '내 근처'], ['dest', '도착지 근처']], CT.at, k => { CT.at = k; again(); }, '어디 근처를 볼까') : null,
      seg([[false, '모두'], [true, '오늘 먹을 수 있는 곳']], CT.today, k => { CT.today = k; again(); }, '어떤 곳을 볼까')),
    h('div', { id: 'cantList' }),
    h('p', { class: 'credits', id: 'cantSrc', text: `알리오플러스(재정경제부)·공유누리(행정안전부)와 국세청·도서관·법원·지방자치단체 누리집에서 ${cantDate()}에 읽은 내용입니다. 자리는 OpenStreetMap 자료로 찾았고, 이웃 번지로 어림한 곳은 100~200m 다를 수 있습니다.` }),
  ].filter(Boolean));
  drawCantList();
}
function cantItem(x) {
  const go = () => cantGo(x), fl = cantFlags(x);
  return h('li', { class: 'item power__it cant__it', tabindex: '0', role: 'button', dataset: { id: x.id, st: x.o.st }, onclick: go, onkeydown: e => { if (e.key === 'Enter') go(); } },
    h('span', { class: 'item__ic', svg: ic('meal', 20) }),
    h('span', { class: 'item__txt' }, h('div', { class: 'item__name', text: x.name }),
      h('div', { class: 'item__addr' }, h('b', { class: 'cant__st', text: x.o.text }), x.fee ? ` · ${x.fee}` : ''),
      fl.length ? h('div', { class: 'cant__fl' }, ...fl.map(k => h('span', { text: CANT_FLAG[k][0] }))) : null),
    x.d != null ? h('span', { class: 'item__dist num', text: fmtDistStr(x.d) }) : null);
}
function drawCantList() {
  const box = document.getElementById('cantList');
  if (!box) return;
  const b = cantBase(), off = cantOff(), L = cantList(b.p, { q: CT.q, today: CT.today, off }), q = CT.q.trim();
  const out = [h('p', { class: 'cant__n', id: 'cantN', text: `${[q ? `‘${q}’` : '', CT.today ? '오늘 먹을 수 있는 곳' : ''].filter(Boolean).join(' · ') || '모두'} ${L.length}곳${L.length > 1 && b.p ? ' · 가까운 순서' : ''}` })];
  if (b.map) out.push(h('p', { class: 'note', text: '현재 위치를 몰라 지도 가운데에서 잰 거리입니다.' }));
  if (L.length) out.push(h('ul', { class: 'list' }, ...L.slice(0, CT.max).map(cantItem)));
  else out.push(h('p', { class: 'empty', text: CT.today ? '지금 고른 조건에 맞는 곳이 없습니다. 구내식당은 대개 평일 점심에만 합니다. ‘모두’를 눌러 보세요.' : '맞는 곳이 없습니다. 더 짧은 말로 찾아 보세요.' }));
  out.push(h('div', { class: 'cant__btns' },
    L.length > CT.max ? h('button', { class: 'btn btn--sm', type: 'button', id: 'cantMore', text: `더 보기 (${L.length - CT.max}곳)`, onclick: () => { CT.max += CT_MORE * 2; drawCantList(); } }) : null,
    L.length ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'cantMap', onclick: () => cantMap(L) }, h('span', { svg: ic('pin', 16) }), '지도에서 보기') : null,
    h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'cantWeb', onclick: cantSearch }, h('span', { svg: ic('search', 16) }), '지도 검색으로 더 찾기'),
    off.length ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'cantBack', text: `숨긴 ${off.length}곳 다시 보기`, onclick: () => { setCantOff([]); drawCantList(); } }) : null));
  box.replaceChildren(...out);
}

// 고른 곳 → 장소 카드(거기서 길 안내·경유지·저장)
function cantGo(x) {
  if (S.nav) return;
  closeOverlay();
  openPlace(cantPlace(x));
  const p = S.place;
  if (!vwKey() || x.sure) return;
  cantFix(x).then(q => {
    const o = cantAll().find(v => v.id === x.id);
    o.sure = true;
    if (!q || q.d < 30) return;
    Object.assign(o, { lat: q.lat, lon: q.lon });
    if (S.place !== p || S.screen !== 'place') return;
    Object.assign(p, { lat: q.lat, lon: q.lon });
    MV.setPlaceMark(p);
    renderSheet(true);
  }).catch(() => {});      // 못 찾으면 목록의 자리 그대로
}
// 목록을 검색 결과처럼 지도에 번호로
function cantMap(L) {
  const items = L.slice(0, 40).map(cantPlace);
  closeOverlay();
  $('#q').value = S.lastQuery = '공공 식당';
  S.searching = false;
  S.results = { items, errors: [], note: L.length > items.length ? `가까운 ${items.length}곳만 지도에 표시했습니다.` : '' };
  go('search');
  setSheetSize('peek');
  MV.setHits(items);
  MV.fit(items.slice(0, 8).map(p => [p.lon, p.lat]), { padding: { top: 120, bottom: innerWidth >= 760 ? 60 : Math.min(innerHeight * 0.55, innerHeight - 260), left: innerWidth >= 760 ? 440 : 40, right: 40 } });
}
// 목록에 없는 구내식당은 지도 검색으로(일반인이 되는지는 알 수 없다)
function cantSearch() {
  closeOverlay();
  $('#q').value = '구내식당';
  doSearch();
}
const cantHint = q => (CANT_WORDS.test(q) ? h('button', { class: 'a2hs__main powerhint', type: 'button', id: 'cantHint', onclick: openCanteens },
  h('span', { class: 'item__ic', svg: ic('meal', 20) }), h('span', { class: 'a2hs__txt' }, h('b', { text: '공공 식당 보기' }), h('small', { text: `일반인도 사 먹을 수 있는 공공기관 식당 ${cantAll().length}곳` }))) : null);
const CANT_ASK = '지도에서 찾은 구내식당은 일반인도 되는지 알 수 없습니다. 가기 전에 전화로 확인하세요.';

// 장소 카드에 붙는 칸: 지금 되는지 · 시간 · 요금 · 어디로 들어가는지 · 알아 둘 점 · 전화 · 그 글
function cantCard(x) {
  const o = cantOpen(x), fl = cantFlags(x), off = cantOff().includes(x.id), kepco = !x.tel && x.org === CANT_KEPCO, tel = x.tel || (kepco ? '123' : '');
  const kv = (k, ...v) => h('div', { class: 'cantkv' }, h('b', { text: k }), h('div', null, ...v));
  const tips = [...fl.filter(k => !(k === 'P' && /요금|값/.test(x.memo))).map(k => CANT_FLAG[k][1]), x.memo].filter(Boolean);
  return h('section', { class: 'cantcard', id: 'cantCard', dataset: { st: o.st } },
    h('p', { class: 'cantcard__st', id: 'cantNow', text: o.text }),
    kv('시간', ...cantHours(x).map(t => h('p', { text: t }))),
    kv('요금', h('p', { text: x.fee || '적혀 있지 않음' })),
    x.spot ? kv('어디', h('p', { text: x.spot })) : null,
    tips.length ? kv('알아 둘 점', ...tips.map(t => h('p', { text: t }))) : null,
    h('div', { class: 'cantcard__btns' },
      tel ? h('a', { class: 'btn btn--sm', id: 'cantTel', href: `tel:${tel.replace(/\D/g, '')}`, text: kepco ? '한전 고객센터 123' : `전화 ${tel}` }) : null,
      h('a', { class: 'btn btn--sm btn--ghost', id: 'cantUrl', href: cantUrl(x), target: '_blank', rel: 'noopener', text: `${cantSrcName(x)}에서 보기` }),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'cantHide', text: off ? '목록에 다시 넣기' : '목록에서 숨기기',
        onclick: () => { setCantOff(off ? cantOff().filter(v => v !== x.id) : [...cantOff(), x.id]); toast(off ? '목록에 다시 넣었습니다' : '‘공공 식당’ 목록에서 숨겼습니다'); renderSheet(true); } })),
    h('p', { class: 'note', text: `${cantDate()}에 ${cantSrcName(x)}에서 읽은 내용입니다. 바뀔 수 있으니 가기 전에 전화로 확인하세요.` }));
}
