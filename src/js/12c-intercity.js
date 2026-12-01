// ───────────────────────── 기차·고속버스·시외버스 화면(v4.5) ─────────────────────────
// 대중교통 경로 화면에서 먼 길(곧은 거리 40km 이상)이면 아래에 ‘기차·고속버스·시외버스’ 칸:
//  · ODsay 키가 있으면 출발 쪽·도착 쪽 곁의 기차역·고속버스터미널·시외버스터미널(종류마다 가까운 둘) — 누르면 그 장소 카드
//    (그 카드에서 뒤로 가면 다시 이 경로 화면)
//  · 공식 예매 앱·누리집 단추(05e-intercity.js). 기차역·버스터미널 장소 카드에도 예매 단추 줄(bookingBox)
const ICV = { key: '', o: null, d: null };       // 지금 칸의 출발·도착 곁 { loading, v, err }
function intercityCard(t) {
  const o = t.origin || (S.me ? { lat: S.me.lat, lon: S.me.lon, name: '현재 위치' } : null), d = t.dest;
  if (!o || !d) return null;
  const dist = hav([o.lon, o.lat], [d.lon, d.lat]);
  if (dist < IC_MIN_M) return null;
  const key = [o.lat, o.lon, d.lat, d.lon].map(v => (+v).toFixed(3)).join(',');
  if (ICV.key !== key) {
    ICV.key = key; ICV.o = null; ICV.d = null;
    if (odKey()) { loadHubs('o', o, key); loadHubs('d', d, key); }
  }
  return icBox(o, d, dist);
}
async function loadHubs(side, p, key) {
  ICV[side] = { loading: true };
  try { const v = await intercityHubs(p); if (ICV.key === key) ICV[side] = { v }; }
  catch (e) { if (ICV.key === key) ICV[side] = { err: e }; }
  const el = $('#icCard'), t = S.trip;
  if (el && ICV.key === key && t && S.screen === 'preview' && t.mode === 'transit') { const n = intercityCard(t); if (n) el.replaceWith(n); }
}
function icBox(o, d, dist) {
  const box = h('section', { class: 'iccard', id: 'icCard', 'aria-label': '기차·고속버스·시외버스' },
    h('div', { class: 'iccard__head' }, h('h3', { text: '기차·고속버스·시외버스' }), h('span', { class: 'num', text: `곧은 거리 ${fmtDistStr(dist)}` })),
    h('p', { class: 'iccard__sub', text: '먼 길은 기차나 고속·시외버스가 빠를 수 있습니다. 표는 공식 앱에서 예매하세요.' }),
    bookingBox(['rail', 'bus'], true));
  if (odKey()) {
    box.append(hubCol('출발 쪽', o.name || '출발지', ICV.o), hubCol('도착 쪽', d.label || d.name || '도착지', ICV.d));
  } else {
    box.append(h('p', { class: 'iccard__key' }, 'ODsay 키를 넣으면 출발지·도착지 곁의 기차역·버스터미널도 찾아 보여 줍니다. ',
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'icKey', onclick: openTransitKey, text: 'ODsay 키 넣기' })));
  }
  return box;
}
// 출발 쪽·도착 쪽: 기차역 → 고속버스터미널 → 시외버스터미널을 작은 단추로(그림·이름·거리). 누르면 장소 카드
function hubCol(title, near, st) {
  const col = h('div', { class: 'ichubs' }, h('div', { class: 'ichubs__t' }, h('b', { text: title }), h('small', { text: `${near} 곁` })));
  if (!st || st.loading) { col.append(h('div', { class: 'loading loading--sm' }, h('span', { class: 'spinner spinner--sm' }), '찾는 중…')); return col; }
  if (st.err) { col.append(h('p', { class: 'ichubs__msg', text: st.err.msg || '찾지 못했습니다.' })); return col; }
  const items = [...st.v.rail, ...st.v.exp, ...st.v.city];
  if (!items.length) { col.append(h('p', { class: 'ichubs__msg', text: '20km 안에 기차역·버스터미널이 없습니다.' })); return col; }
  col.append(h('div', { class: 'ichubs__list' }, ...items.map(x => h('button', { class: 'ichub', type: 'button', title: HUB_KO[x.cls], dataset: { kind: HUB_KO[x.cls] },
    'aria-label': `${HUB_KO[x.cls]} ${x.name}, ${fmtDistStr(x.d)}`, onclick: () => openHub(x) },
    h('span', { class: 'ichub__ic ichub__ic--' + (x.cls === 3 ? 'rail' : 'bus'), svg: ic(x.cls === 3 ? 'subway' : 'bus', 15) }),
    h('span', { class: 'ichub__n', text: x.name }),
    h('span', { class: 'ichub__d num', text: fmtDistStr(x.d) })))));
  return col;
}
// 곁의 역·터미널 장소 카드(뒤로 가면 이 경로 화면으로)
function openHub(x) { openPlace({ name: x.name, addr: HUB_KO[x.cls], cat: HUB_KO[x.cls], lat: x.lat, lon: x.lon, backTrip: true }); }
// 공식 예매 단추 줄. wide: 경로 화면의 칸(제목 없이 단추만 크게)
function bookingBox(kinds, wide = false) {
  const list = bookingTargets(kinds, ENV);
  return h('div', { class: 'bookrow' + (wide ? ' bookrow--wide' : ''), id: wide ? 'icBook' : 'placeBook' },
    wide ? null : h('span', { class: 'bookrow__t', text: kinds.includes('rail') ? (kinds.includes('bus') ? '기차·버스 예매' : '기차 예매') : '고속·시외버스 예매' }),
    h('div', { class: 'bookrow__btns' }, ...list.map(b => h('a', { class: 'btn bookbtn', href: b.href, target: b.blank ? '_blank' : null, rel: 'noopener', dataset: { book: b.key } },
      h('b', { text: b.name }), h('small', { text: b.sub })))));
}
