// ───────────────────────── 주행 기록 찾기 · 월별 거리 · 한 지도에 겹쳐 보기 · 백업 자동 저장(v6.2) ─────────────────────────
// 주행 기록 탭(13b-history.js tripsTab)의 단추 셋과 그 내용. 찾는 말(q)과 고른 달(month)은 목록·월별 거리·겹쳐 보기에 함께 쓴다.
const TF = { q: '', month: '', find: false, mon: false, monN: 12 };
const DAY_MS = 86400000;
const pad2 = v => String(v).padStart(2, '0');
const nStr = v => v.toLocaleString('ko-KR');
const kmStr = m => (m >= 999500 ? nStr(Math.round(m / 1000)) + 'km' : fmtDistStr(m));
const monKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; };
const monText = k => `${+k.slice(0, 4)}년 ${+k.slice(5)}월`;
const sumTrips = L => L.reduce((o, t) => { o.n++; o.dist += tripLen(t); o.act += +t.act || 0; return o; }, { n: 0, dist: 0, act: 0 });
const sumText = o => `${nStr(o.n)}번 · ${kmStr(o.dist)} · ${fmtDur(o.act).replace(/^\d+(?=시간)/, v => nStr(+v))}`;

// ── 찾기 ──
// 검색어를 날짜 말과 나머지 낱말로 나눈다.
//  날짜 말: 2026년 · 12월 · 5일 · 12월5일 · 12/5 · 2026-12-05 · 오늘·어제·그제 · 이번 주·지난주 · 이번 달·지난달 · 올해·작년 · 토요일 · 주말·평일 · 오전·오후
//  — 같은 종류끼리는 하나만 맞아도(토요일 일요일), 다른 종류끼리는 모두 맞아야(12월 토요일) 한다
//  돌려주는 값: { words: [낱말], dates: [[판별 함수, …], …] }
function tripQuery(q, now = new Date()) {
  const by = {}, words = [];
  const add = (kind, fn) => { (by[kind] = by[kind] || []).push(fn); return ' '; };
  const day = k => new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
  const span = (a, b) => add('range', d => d >= a && d < b);
  const Y = now.getFullYear(), M = now.getMonth(), mon = -((now.getDay() + 6) % 7);      // 이번 주 월요일까지
  const okM = m => m >= 1 && m <= 12, okD = d => d >= 1 && d <= 31;
  // 이미 다 친 말만 본다: 치는 중인 낱자(ㅎ·ㅏ)는 뺀다
  let s = ' ' + String(q || '').toLowerCase().replace(/[ㄱ-ㅎㅏ-ㅣ]+$/, '').replace(/[→·,()‘’'"]/g, ' ').replace(/(이번|지난|저번)\s+(달|주)(?=\s|$)/g, '$1$2') + ' ';
  s = s.replace(/\s(\d{4})[-./](\d{1,2})(?:[-./](\d{1,2}))?(?=\s)/g, (m, y, mo, d) => (okM(+mo) && (!d || okD(+d)) ? add('range', x => x.getFullYear() === +y && x.getMonth() + 1 === +mo && (!d || x.getDate() === +d)) : m));
  s = s.replace(/\s(\d{1,2})[/.](\d{1,2})(?=\s)/g, (m, mo, d) => (okM(+mo) && okD(+d) ? add('range', x => x.getMonth() + 1 === +mo && x.getDate() === +d) : m));
  s = s.replace(/(^|\D)(\d{4}|\d{2})\s*년(?=[\s\d])/g, (m, p, y) => p + add('y', x => x.getFullYear() === (y.length === 2 ? 2000 + +y : +y)));
  s = s.replace(/(^|\D)(\d{1,2})\s*월(?=[\s\d])/g, (m, p, v) => (okM(+v) ? p + add('m', x => x.getMonth() + 1 === +v) : m));
  s = s.replace(/(^|\D)(\d{1,2})\s*일(?=\s)/g, (m, p, v) => (okD(+v) ? p + add('d', x => x.getDate() === +v) : m));
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const dow = w.match(/^([일월화수목금토])요일$/);
    if (dow) { const k = WD.indexOf(dow[1]); add('w', x => x.getDay() === k); }
    else if (w === '오늘') span(day(0), day(1));
    else if (w === '어제') span(day(-1), day(0));
    else if (w === '그제' || w === '그저께') span(day(-2), day(-1));
    else if (w === '이번주') span(day(mon), day(mon + 7));
    else if (w === '지난주' || w === '저번주') span(day(mon - 7), day(mon));
    else if (w === '이번달' || w === '이달') span(new Date(Y, M, 1), new Date(Y, M + 1, 1));
    else if (w === '지난달' || w === '저번달') span(new Date(Y, M - 1, 1), new Date(Y, M, 1));
    else if (w === '올해') span(new Date(Y, 0, 1), new Date(Y + 1, 0, 1));
    else if (w === '작년' || w === '지난해') span(new Date(Y - 1, 0, 1), new Date(Y, 0, 1));
    else if (w === '주말') add('w', x => x.getDay() % 6 === 0);
    else if (w === '평일') add('w', x => x.getDay() % 6 !== 0);
    else if (w === '오전') add('h', x => x.getHours() < 12);
    else if (w === '오후') add('h', x => x.getHours() >= 12);
    else words.push(squash(w));
  }
  return { words, dates: Object.values(by) };
}
// 기록에서 찾을 글: 출발지·도착지(집·회사면 등록한 이름·주소도), 지난 도로, 즐겨찾는 경로 이름·메모, 도보·기록만·끝나지 않은 주행
function tripHay(t) {
  const place = p => {
    if (!p) return '';
    const my = p.name === '집' ? store.home : p.name === '회사' ? store.work : null;
    return [p.name, p.addr, my && my.name, my && my.addr].filter(Boolean).join('|');
  };
  const f = favOfTrip(t);
  return squash([place(t.from), place(t.dest), ...(t.roads || []), f && f.name, f && f.memo, t.mode === 'walk' || t.mode === 'bike' ? MODE_KO[t.mode] : '',
    t.free ? '안내 없이 기록만' : '', t.arrived ? '' : t.cut ? '앱이 닫혀 끝남' : '중간에 끝냄'].filter(Boolean).join('|'));
}
function findTrips(all, q, now = new Date()) {
  const Q = tripQuery(q, now);
  if (!Q.words.length && !Q.dates.length) return all;
  const pool = Q.dates.length ? all.filter(t => { const d = new Date(t.ts); return Q.dates.every(L => L.some(f => f(d))); }) : all;
  if (!Q.words.length) return pool;
  const hit = ws => pool.filter(t => { const y = tripHay(t); return ws.every(w => y.includes(w)) || y.includes(ws.join('')); });
  const out = hit(Q.words);
  if (out.length) return out;
  // 한글을 치는 중: ‘대하’를 치려고 ‘댛’까지 친 때 — 마지막 글자의 받침을 빼고 한 번 더
  const w = Q.words[Q.words.length - 1], c = w.charCodeAt(w.length - 1) - 0xAC00, jong = c >= 0 && c < 11172 ? c % 28 : 0;
  return jong ? hit([...Q.words.slice(0, -1), w.slice(0, -1) + String.fromCharCode(0xAC00 + c - jong)]) : out;
}
// 지금 찾는 말·고른 달에 맞는 기록. base: 찾는 말에만 맞는 것(월별 거리), list: 고른 달까지(목록·겹쳐 보기)
function tripsFilter() {
  const all = tripsAll().filter(t => !t.sim), q = TF.q.trim();
  const base = q ? findTrips(all, q) : all;
  const list = TF.month ? base.filter(t => monKey(t.ts) === TF.month) : base;
  return { all, base, list, on: !!(q || TF.month), label: [TF.month ? monText(TF.month) : '', q ? `‘${q}’` : ''].filter(Boolean).join(' · ') };
}

// ── 주행 기록 탭: 단추 줄·찾는 칸·목록 ──
function tripsTools() {
  const btn = (id, icon, text, title, on, fn) => h('button', { class: 'btn btn--sm', type: 'button', id, title, 'aria-pressed': on == null ? null : on ? 'true' : 'false', onclick: fn }, h('span', { svg: ic(icon, 16) }), text);
  return [
    h('div', { class: 'ttools' },
      btn('btnTripFind', 'search', '찾기', '곳 이름·지난 도로·날짜로 찾습니다', TF.find || !!TF.q, () => tripFindOpen(!TF.find)),
      btn('btnTripMon', 'bars', '월별 거리', '달마다 달린 거리를 봅니다', TF.mon, () => { TF.mon = !TF.mon; TF.monN = 12; tripsRefresh(); }),
      btn('btnTripMap', 'layers', '겹쳐 보기', '지나간 길을 지도 한 장에 겹쳐 봅니다', null, openTripLines)),
    h('div', { class: 'tfind', id: 'tripFind', hidden: !(TF.find || TF.q) },
      h('span', { class: 'tfind__ic', svg: ic('search', 18) }),
      h('input', { id: 'tripQ', type: 'search', enterkeyhint: 'search', autocomplete: 'off', maxlength: '60', value: TF.q, placeholder: '곳·도로·날짜 (예: 회사 12월)', 'aria-label': '주행 기록 찾기',
        onfocus: () => setSheetSize('full'), oninput: e => { TF.q = e.target.value; tripsLater(); },
        onkeydown: e => { if (e.key === 'Enter') e.target.blur(); else if (e.key === 'Escape') { e.stopPropagation(); tripFindOpen(false); } } }),
      h('button', { class: 'icon-btn', type: 'button', id: 'tripQx', 'aria-label': '찾는 말 지우기', svg: ic('close', 18), onclick: () => { const q = $('#tripQ'); if (!TF.q) { tripFindOpen(false); return; } TF.q = ''; q.value = ''; tripsRefresh(); q.focus(); } })),
  ];
}
function tripFindOpen(on) {
  TF.find = on;
  const box = $('#tripFind'), q = $('#tripQ');
  if (!on) { TF.q = ''; if (q) { q.value = ''; q.blur(); } }
  if (box) box.hidden = !on;
  tripsRefresh();
  if (on && q) q.focus();
}
const tripsLater = debounce(() => tripsRefresh(), 180);
// 찾는 칸은 두고(치는 중에 글자판이 닫히지 않게) 그 아래만 다시 그린다
function tripsRefresh() {
  const box = $('#tripBody');
  if (!box) return;
  S.tripShow = 0;
  box.replaceChildren(...tripsBody());
  for (const [id, on] of [['btnTripFind', TF.find || !!TF.q], ['btnTripMon', TF.mon]]) { const b = $('#' + id); if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
}
function tripsClear() { TF.month = ''; tripFindOpen(false); }
function tripsBody() {
  const F = tripsFilter(), out = [];
  const show = Math.max(TRIP_PAGE, S.tripShow || 0), trips = F.list.slice(-show).reverse();
  if (TF.mon) out.push(monthPanel(F.base));
  if (F.on) {
    out.push(h('div', { class: 'tres', id: 'tripRes', role: 'status' },
      h('span', { class: 'tres__txt num' }, h('b', { text: F.label }), ' ', sumText(sumTrips(F.list))),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnTripAll', text: '모두 보기', onclick: tripsClear })));
  }
  const list = h('ul', { class: 'list', id: 'tripList' });
  if (trips.length) list.append(...tripItems(trips));
  else list.append(h('li', { class: 'empty', text: '맞는 기록이 없습니다. 곳 이름(집·회사·검색한 이름), 지난 도로, 날짜(12월 · 12/5 · 어제 · 지난달 · 토요일)로 찾을 수 있습니다.' }));
  out.push(list);
  const more = F.list.length - trips.length;
  if (more > 0) out.push(h('button', { class: 'btn btn--sm btn--ghost trips-more', type: 'button', id: 'btnTripMore', onclick: () => { S.tripShow = show + 200; $('#tripBody').replaceChildren(...tripsBody()); } }, `더 보기 · 남은 기록 ${nStr(more)}건`));
  return out;
}

// ── 월별 거리 ──
// 달마다 { k '2026-12', y, m, n 번, dist m, act 초 } — 첫 기록의 달부터 마지막 달까지 빈 달도 넣어, 요즘 달 먼저
function monthSums(list) {
  const by = new Map();
  for (const t of list) { const k = monKey(t.ts), L = by.get(k); if (L) L.push(t); else by.set(k, [t]); }
  const ks = [...by.keys()].sort(), out = [];
  if (!ks.length) return out;
  let y = +ks[0].slice(0, 4), m = +ks[0].slice(5);
  for (let i = 0; i < 1200; i++) {
    const k = `${y}-${pad2(m)}`;
    out.unshift({ k, y, m, ...sumTrips(by.get(k) || []) });
    if (k >= ks[ks.length - 1]) break;
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}
function monthPanel(base) {
  const all = monthSums(base), show = all.slice(0, TF.monN), max = Math.max(1, ...show.map(x => x.dist));
  const box = h('section', { class: 'mon' + (TF.month ? ' mon--sel' : ''), id: 'tripMon', 'aria-label': '월별 거리' });
  if (!all.length) { box.append(h('p', { class: 'note', text: '맞는 기록이 없어 월별 거리도 없습니다.' })); return box; }
  let y = 0;
  for (const x of show) {
    if (x.y !== y) {
      y = x.y;
      const s = all.filter(v => v.y === y).reduce((o, v) => ({ n: o.n + v.n, dist: o.dist + v.dist, act: o.act + v.act }), { n: 0, dist: 0, act: 0 });
      box.append(h('div', { class: 'mon__yr' }, h('b', { text: `${y}년` }), h('span', { class: 'num', text: sumText(s) })));
    }
    const kids = [h('span', { class: 'mrow__m num', text: `${x.m}월` }),
      h('span', { class: 'mrow__bar', 'aria-hidden': 'true' }, x.dist > 0 ? h('i', { style: `width:${Math.max(1.5, x.dist / max * 100).toFixed(1)}%` }) : null),
      h('span', { class: 'mrow__v num', text: x.n ? kmStr(x.dist) : '없음' }), h('span', { class: 'mrow__n num', text: x.n ? `${nStr(x.n)}번` : '' })];
    box.append(x.n ? h('button', { class: 'mrow', type: 'button', dataset: { m: x.k }, 'aria-pressed': TF.month === x.k ? 'true' : 'false', title: `${monText(x.k)} · ${sumText(x)}`, 'aria-label': `${monText(x.k)} ${sumText(x)}`,
      onclick: () => pickMonth(TF.month === x.k ? '' : x.k) }, ...kids) : h('div', { class: 'mrow mrow--none' }, ...kids));
  }
  if (all.length > show.length) box.append(h('button', { class: 'btn btn--sm btn--ghost trips-more', type: 'button', id: 'btnMonMore', onclick: () => { TF.monN += 24; const p = $('#tripMon'); if (p) p.replaceWith(monthPanel(tripsFilter().base)); } }, `이전 달 더 보기 · ${nStr(all.length - show.length)}달`));
  box.append(h('p', { class: 'note', text: '달을 누르면 그 달 기록만 아래에 나옵니다.' }));
  return box;
}
// 달을 고르면 그 달 기록으로 내려간다(월별 거리 아래 목록)
function pickMonth(k) {
  TF.month = k;
  tripsRefresh();
  const to = k && $('#tripRes'), body = $('#sheetBody');
  if (to) body.scrollTop += to.getBoundingClientRect().top - body.getBoundingClientRect().top - 4;
}

// ── 한 지도에 겹쳐 보기 ──
// S.tl: { trips 지나간 길이 있는 기록(출발 차례), label 찾은 조건, none 길이 없어 빠진 기록 수, pick 누른 길을 지난 기록 번호들, show 목록에 보일 수, cam 지도 자리 }
// 기록 보기 화면(S.screen 'trip')을 함께 쓴다 — S.tripView 가 있으면 그 기록 하나, 없으면 겹쳐 보기
const TL_LINES = new Map();        // 기록 id → 8 m 허용으로 줄인 길(다시 열 때 바로)
function thinLine(t) {
  if (!TL_LINES.has(t.id)) { const c = tripTrack(t); TL_LINES.set(t.id, c ? simplifyLine(c, 8) : null); }
  return TL_LINES.get(t.id);
}
function openTripLines() {
  const F = tripsFilter(), trips = F.list.filter(hasTrack);
  if (!trips.length) { toast(F.list.length ? '이 기록들에는 지나간 길이 없어 지도에 그릴 수 없습니다' : '지도에 그릴 주행 기록이 없습니다', 3200); return; }
  S.tl = { trips, label: F.label, none: F.list.length - trips.length, pick: null, show: 50, cam: null };
  S.tripView = null;
  go('trip');
  drawTripLines();
}
async function drawTripLines() {
  const L = S.tl;
  if (!L) return;
  const cam = L.cam, tok = L.tok = {};
  L.cam = null;
  MV.setPlaceMark(null); MV.clearRoutes(); MV.setTripMarks(null, [], null);
  MV.follow = false;
  MV.setLines([]);
  // 길이 많으면 200건씩 쉬어 가며 줄인다(화면이 멈추지 않게)
  for (let i = 0; i < L.trips.length; i++) {
    thinLine(L.trips[i]);
    if (i % 200 === 199) { await sleep(0); if (S.tl !== L || L.tok !== tok || S.tripView) return; }
  }
  paintTripLines();
  if (cam) MV.map.jumpTo(cam);
  else MV.fit(L.trips.flatMap(t => { const c = thinLine(t); return c ? c.filter((_, i) => i % 6 === 0).concat([c[c.length - 1]]) : []; }));
}
// 겹칠수록 진하게: 길이 많을수록 한 줄은 옅게. 누른 길을 지난 기록이 있으면 그 길만 진하게
function paintTripLines() {
  const L = S.tl, on = L.pick && new Set(L.pick), n = on ? on.size : L.trips.length;
  const a = n <= 3 ? 0.85 : n <= 12 ? 0.6 : n <= 60 ? 0.42 : n <= 300 ? 0.3 : 0.22;
  MV.setLines(L.trips.map((t, i) => { const c = thinLine(t), hit = !on || on.has(i); return c && c.length >= 2 ? { type: 'Feature', properties: { i, on: hit ? 1 : 0, a: hit ? a : 0.16 }, geometry: { type: 'LineString', coordinates: c } } : null; }).filter(Boolean));
}
// 지도에서 길을 누름(그 둘레를 지난 기록 번호들) — 빈 곳이면 고른 것을 푼다
function pickLines(ids) {
  const L = S.tl;
  if (!L || S.tripView || (!ids.length && !L.pick)) return;
  L.pick = ids.length ? ids.sort((a, b) => a - b) : null;
  L.show = 50;
  paintTripLines();
  renderSheet();
}
function linesSheet() {
  const L = S.tl;
  if (!L) return [];
  const T = L.pick ? L.pick.map(i => L.trips[i]) : L.trips, a = monKey(T[0].ts), b = monKey(T[T.length - 1].ts);
  const out = [
    h('div', { class: 'place__name', id: 'tlName', text: L.pick ? '이 길을 지난 기록' : '지나간 길 겹쳐 보기' }),
    h('div', { class: 'place__meta num', id: 'tlMeta', text: [L.pick ? '' : L.label, sumText(sumTrips(T)), a === b ? monText(a) : `${monText(a)} ~ ${monText(b)}`].filter(Boolean).join(' · ') }),
  ];
  if (!L.pick) {
    out.push(h('p', { class: 'note', id: 'tlNote', text: `여러 번 지난 길일수록 진하게 보입니다. 지도에서 길을 누르면 그 길을 지난 기록이 여기에 나옵니다.${L.none ? ` 지나간 길이 없는 기록 ${nStr(L.none)}번은 뺐습니다.` : ''}` }));
    return out;
  }
  out.push(h('div', { class: 'place__acts' }, h('button', { class: 'btn btn--sm', type: 'button', id: 'btnTlAll', onclick: () => pickLines([]) }, h('span', { svg: ic('layers', 16) }), '모두 보기')));
  out.push(h('ul', { class: 'list', id: 'tlList' }, ...tripItems(T.slice(-L.show).reverse(), t => { L.cam = MV.camera(); openTripView(t); })));
  if (T.length > L.show) out.push(h('button', { class: 'btn btn--sm btn--ghost trips-more', type: 'button', id: 'btnTlMore', onclick: () => { L.show += 100; renderSheet(true); } }, `더 보기 · 남은 기록 ${nStr(T.length - L.show)}건`));
  return out;
}

// ── 백업 파일 자동 저장 ──
// 웹앱은 스스로 정한 시각에 일하지 못하고, 파일을 내려받으려면 화면을 누른 때여야 한다 — 저장할 때가 되었으면 첫 화면을 처음 누를 때 저장한다
// (안내·기록 중에는 하지 않는다). store.meta.bk: 마지막으로 저장한 때 { t, n 기록 수, mark 그때의 내용 }
const BK_DAYS = { week: 7, month: 30 };
function backupMark() {
  const L = tripsAll(), z = L[L.length - 1], key = p => (p ? placeKey(p) : '');
  return [L.length, z ? z.id || z.ts : '', store.froutes.map(r => r.id + (r.pri ? '!' : '')).join(), store.favs.length, key(store.home), key(store.work)].join('|');
}
// 6시간은 봐준다(지난주 같은 요일 조금 이른 때에 열어도 저장하게). 지난번과 달라진 것이 없으면 저장하지 않는다
function backupDue(now = Date.now()) {
  const d = BK_DAYS[store.settings.autoBackup], b = store.meta.bk;
  if (!d || ENV.inapp || !tripsAll().length) return false;
  if (!b || !isFinite(b.t) || b.t > now + DAY_MS) return true;
  return now - b.t >= d * DAY_MS - 6 * 3600e3 && b.mark !== backupMark();
}
let _bkBusy = false;
function initAutoBackup() {
  document.addEventListener('click', () => {
    if (_bkBusy || S.screen !== 'home' || S.nav || S.rec || !ARCH.ready || !backupDue()) return;
    _bkBusy = true;
    setTimeout(async () => { try { if (!S.nav && !S.rec && backupDue()) await exportFile(true); } finally { _bkBusy = false; } }, 700);
  }, true);
}
function setAutoBackup(k) {
  setS('autoBackup', k);
  if (k !== 'off' && backupDue()) { exportFile(true); return; }
  toast(k === 'off' ? '백업 파일을 자동으로 저장하지 않습니다' : `${k === 'week' ? '한 주' : '한 달'}에 한 번 저장합니다`);
}
const bkWhen = b => { const d = new Date(b.t); return `${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '년 ' : ''}${d.getMonth() + 1}월 ${d.getDate()}일`; };
const bkLast = () => { const b = store.meta.bk; return b && isFinite(b.t) ? `마지막 저장 ${bkWhen(b)}${b.n ? ` · 주행 ${nStr(b.n)}건` : ''}` : '아직 저장한 적이 없습니다'; };
// 주행 기록 탭에 한 번만 권한다(켜거나 ‘괜찮아요’를 누르면 다시 나오지 않음)
function backupCard(all) {
  if (store.settings.autoBackup !== 'off' || store.meta.bkNo || all.length < 5 || ENV.inapp) return null;
  const done = () => { store.meta.bkNo = 1; saveStore(true); const c = $('#bkCard'); if (c) c.remove(); };
  return h('div', { class: 'bkcard', id: 'bkCard', role: 'note' },
    h('p', { text: '주행 기록은 이 브라우저에만 있습니다. 한 주에 한 번 백업 파일로 자동 저장할까요?' }),
    h('div', { class: 'bkcard__btns' },
      h('button', { class: 'btn btn--sm', type: 'button', id: 'bkNo', text: '괜찮아요', onclick: done }),
      h('button', { class: 'btn btn--sm btn--primary', type: 'button', id: 'bkYes', text: '매주 저장', onclick: () => { done(); setAutoBackup('week'); } })));
}
