// ───────────────────────── 기차·고속버스·시외버스 화면(v4.5) ─────────────────────────
// 대중교통 경로 화면에서 먼 길(곧은 거리 40km 이상)이면 아래에 ‘기차·고속버스·시외버스’ 칸:
//  · ODsay 키가 있으면 출발 쪽·도착 쪽 곁의 기차역·고속버스터미널·시외버스터미널(종류마다 가까운 둘) — 누르면 그 장소 카드
//    (그 카드에서 뒤로 가면 다시 이 경로 화면)
//  · 공식 예매 앱·누리집 단추(05e-intercity.js). 기차역·버스터미널 장소 카드에도 예매 단추 줄(bookingBox)
//  · 시간표·요금(v4.6): 양쪽 곁을 다 찾으면 기차·고속버스·시외버스마다 가까운 역(터미널) 짝의 오늘 남은 편 넷 — 출발·도착 시각,
//    걸리는 시간, 요금(열차는 일반실, 버스는 등급별). 줄을 누르면 그 예매 앱(SRT 열차는 SRT)
const ICV = { key: '', o: null, d: null, sch: null };      // 지금 칸의 출발·도착 곁 { loading, v, err }, 시간표 { rail, exp, city }
function intercityCard(t) {
  const o = t.origin || (S.me ? { lat: S.me.lat, lon: S.me.lon, name: '현재 위치' } : null), d = t.dest;
  if (!o || !d) return null;
  const dist = hav([o.lon, o.lat], [d.lon, d.lat]);
  if (dist < IC_MIN_M) return null;
  const key = [o.lat, o.lon, d.lat, d.lon].map(v => (+v).toFixed(3)).join(',');
  if (ICV.key !== key) {
    ICV.key = key; ICV.o = null; ICV.d = null; ICV.sch = null;
    if (odKey()) { loadHubs('o', o, key); loadHubs('d', d, key); }
  }
  return icBox(o, d, dist);
}
async function loadHubs(side, p, key) {
  ICV[side] = { loading: true };
  try { const v = await intercityHubs(p); if (ICV.key === key) ICV[side] = { v }; }
  catch (e) { if (ICV.key === key) ICV[side] = { err: e }; }
  if (ICV.key === key && ICV.o && ICV.o.v && ICV.d && ICV.d.v && !ICV.sch) loadSchedules(key);
  icRefresh(key);
}
// 열려 있는 칸만 새로 그린다
function icRefresh(key) {
  const el = $('#icCard'), t = S.trip;
  if (el && ICV.key === key && t && S.screen === 'preview' && t.mode === 'transit') { const n = intercityCard(t); if (n) el.replaceWith(n); }
}
// 기차·고속·시외 시간표를 함께 묻고, 하나 올 때마다 칸을 고친다
async function loadSchedules(key) {
  ICV.sch = { rail: { loading: true }, exp: { loading: true }, city: { loading: true } };
  const o = ICV.o.v, d = ICV.d.v;
  await Promise.all([['rail', o.rail, d.rail], ['exp', o.exp, d.exp], ['city', o.city, d.city]].map(async ([k, os, ds]) => {
    let st;
    if (!os.length || !ds.length) st = { skip: true };          // 한쪽 곁에 그런 역·터미널이 없으면 칸을 두지 않는다
    else try { st = { v: await icSchedule(k, os, ds) }; } catch (e) { st = { err: e }; }
    if (ICV.key === key && ICV.sch) { ICV.sch[k] = st; icRefresh(key); }
  }));
}
function icBox(o, d, dist) {
  const box = h('section', { class: 'iccard', id: 'icCard', 'aria-label': '기차·고속버스·시외버스' },
    h('div', { class: 'iccard__head' }, h('h3', { text: '기차·고속버스·시외버스' }), h('span', { class: 'num', text: `곧은 거리 ${fmtDistStr(dist)}` })),
    h('p', { class: 'iccard__sub', text: '먼 길은 기차나 고속·시외버스가 빠를 수 있습니다. 표는 공식 앱에서 예매하세요.' }),
    bookingBox(['rail', 'bus'], true));
  if (odKey()) {
    if (ICV.sch) box.append(...['rail', 'exp', 'city'].map(k => schedBox(k, ICV.sch[k])).filter(Boolean),
      h('p', { class: 'iccard__note', text: 'ODsay 시간표 기준(버스는 금요일 자료)입니다. 남은 좌석과 그날의 실제 운행·요금은 예매 앱에서 확인하세요.' }));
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
// ── 시간표(v4.6) ──
const IC_KIND = { rail: ['기차', 'subway', 'rail'], exp: ['고속버스', 'bus', 'bus'], city: ['시외버스', 'bus', 'bus'] };
// 줄을 누르면 열 예매: 열차는 코레일톡(SRT 열차는 SRT), 버스는 티머니GO(컴퓨터는 고속버스·시외버스 누리집)
function rideBooking(kind, x) {
  const key = kind === 'rail' ? (x.srt ? 'srt' : 'korail') : ENV.mobile ? 'bus' : kind === 'exp' ? 'kobus' : 'txbus';
  return bookingTargets([kind === 'rail' ? 'rail' : 'bus'], ENV).find(b => b.key === key) || null;
}
function schedBox(kind, st) {
  if (st && st.skip) return null;
  const [label, icon, tone] = IC_KIND[kind];
  const head = sub => h('div', { class: 'icsch__t' }, h('span', { class: 'ichub__ic ichub__ic--' + tone, svg: ic(icon, 15) }), h('b', { text: label }), sub ? h('span', { class: 'icsch__pair', text: sub }) : null);
  const box = h('div', { class: 'icsch', dataset: { kind } });
  if (!st || st.loading) { box.append(head(''), h('div', { class: 'loading loading--sm' }, h('span', { class: 'spinner spinner--sm' }), `${label} 시간표를 찾는 중…`)); return box; }
  if (st.err) { box.append(head(''), h('p', { class: 'icsch__msg', text: st.err.msg || `${label} 시간표를 받지 못했습니다.` })); return box; }
  if (!st.v) { box.append(head(''), h('p', { class: 'icsch__msg', text: `곁의 ${kind === 'rail' ? '역' : '터미널'}끼리 바로 가는 ${label}를 찾지 못했습니다.` })); return box; }
  const { from, to, list } = st.v, nx = nextRides(list, new Date(), 4);
  box.append(head(`${from.name} → ${to.name}`));
  if (!nx.list.length) {
    box.append(h('p', { class: 'icsch__msg', text: `오늘 남은 ${label}가 없습니다.${nx.first ? ` 내일 첫 편 ${hhmm(nx.first.dep)}${nx.first.what ? ' ' + nx.first.what : ''}.` : ''}` }));
    return box;
  }
  box.append(h('div', { class: 'icsch__rows' }, ...nx.list.map(x => {
    const b = rideBooking(kind, x);
    return h('a', { class: 'icrow', href: b ? b.href : null, target: b && b.blank ? '_blank' : null, rel: 'noopener', title: b ? `${b.name}에서 예매` : null, dataset: { book: b ? b.key : '' },
      'aria-label': `${hhmm(x.dep)} 출발 ${x.what || label}${isFinite(x.arr) ? `, ${hhmm(x.arr)} 도착` : ''}${x.fare ? `, ${fmtWon(x.fare)}` : ''}` },
      h('b', { class: 'icrow__dep num', text: hhmm(x.dep) }),
      h('span', { class: 'icrow__mid' }, h('span', { class: 'icrow__what', text: x.what || label }),
        h('small', { class: 'num' }, ...[isFinite(x.arr) ? `${hhmm(x.arr)} 도착` : '', icDur(x.waste)].filter(Boolean).flatMap((v, j) => [j ? ' · ' : null, h('span', { text: v })]))),
      h('span', { class: 'icrow__fare num', text: x.fare ? fmtWon(x.fare) : '' }));
  })), h('p', { class: 'icsch__left', text: `오늘 남은 ${nx.left}편${nx.left > nx.list.length ? ' — 나머지는 예매 앱에서' : ''}` }));
  return box;
}
