// ───────────────────────── 배터리 방전 대비(v6.4): ‘충전할 곳’ 화면 · 경로 화면의 한 줄 · 설정 ─────────────────────────
// 여는 곳: 첫 화면 아래 ‘충전할 곳’, 배터리 20% 아래면 첫 화면 위의 단추, 안내 중 배터리 단추·알림, 경로 화면의 알림, 검색 칸(충전돼지·보조배터리 …)

const PW = { at: 'me', busy: false, stores: null, key: '' };      // at 'me' 내 근처 · 'dest' 도착지 근처
function openPower() {
  Object.assign(PW, { at: 'me', busy: false, stores: null, key: '' });
  openOverlay('충전할 곳', [h('div', { id: 'powerBox', class: 'power' })]);
  drawPower();
  loadPower();
}
const powerDest = () => (S.nav && S.nav.dest) || (S.trip && S.trip.dest) || null;
const powerBase = () => (PW.at === 'dest' ? powerDest() : S.me);
const powerOpen = () => !!document.getElementById('powerBox');
async function loadPower() {
  const p = powerBase();
  if (!p) { drawPower(); return; }
  const key = PW.key = PW.at + (+p.lat).toFixed(3) + (+p.lon).toFixed(3), still = () => PW.key === key && powerOpen();
  PW.stores = null; PW.storeErr = null; PW.busy = true;
  drawPower();
  loadCharge().catch(() => {}).then(() => { if (still()) { PW.busy = false; drawPower(); } });
  try { const L = await fetchStores(p); if (still()) PW.stores = L; }
  catch (e) { if (still()) { PW.storeErr = e; PW.stores = []; } }
  if (still()) drawPower();
}
function powerItem(x) {
  const icon = x.k === 'store' ? 'store' : x.k === 'rail' ? 'subway' : 'batt', o = x.o || {};
  const sub = x.k === 'store' ? [x.addr] : [o.text, x.where, x.n > 1 ? `${x.n}대` : '', x.fee];
  const go = () => powerGo(x);
  return h('li', { class: 'item power__it' + (o.open === false ? ' is-shut' : ''), tabindex: '0', role: 'button', onclick: go, onkeydown: e => { if (e.key === 'Enter') go(); } },
    h('span', { class: 'item__ic', svg: ic(icon, 20) }),
    h('span', { class: 'item__txt' }, h('div', { class: 'item__name', text: x.name }), h('div', { class: 'item__addr', text: sub.filter(Boolean).join(' · ') || ' ' })),
    h('span', { class: 'item__dist num', text: fmtDistStr(x.d) }));
}
// 대중교통 안내 중: 이제 타고 내릴 역 가운데 휴대폰을 충전할 수 있는 역(모든 도시, 역마다 한 번)
const samePw = (a, b) => a.k === b.k && a.name === b.name && a.lat === b.lat && a.lon === b.lon;
function powerOnWay(n) {
  if (!n || !n.tg) return [];
  const out = [];
  for (const l of n.it.legs.slice(n.tg.view().k)) if (l.kind !== 'walk') for (const q of [l.from, l.to]) {
    const x = chargeStop(q, l.kind === 'subway');
    if (x && !out.some(y => samePw(x, y))) out.push({ ...x, d: S.me ? hav([S.me.lon, S.me.lat], [x.lon, x.lat]) : x.d });
  }
  return out;
}
// 충전하는 곳의 자료 이름과 날짜: 키로 받은 것, 받지 않은 쪽은 앱에 든 목록
function chgCredit() {
  const got = ['rail', 'pub'].filter(k => CHG[k] && CHG[k].length), app = [got.includes('pub') ? '' : CHG_SRC.pub, got.includes('rail') ? '' : CHG_SRC.paid].filter(Boolean), [y, m] = CHG_DATA.at.split('-');
  return [got.length ? `충전하는 곳: 공공데이터포털 ${got.map(k => `‘${CHG_SRC[k]}’`).join('·')}(${dayLabel(chgAt())} 받음).` : '',
    app.length ? `역의 충전기: 공공데이터포털 ${app.map(k => (k === CHG_SRC.paid ? `국가철도공단 ‘${k}’` : `‘${k}’`)).join('·')}(앱에 든 목록, ${y}년 ${+m}월에 읽음).` : ''].filter(Boolean).join(' ');
}
function drawPower() {
  const box = document.getElementById('powerBox');
  if (!box) return;
  const n = S.nav, w = n && n.bat && n.bat.now, p = powerBase(), dest = powerDest(), key = !!bikeKey();
  const group = (id, title, ...kids) => h('section', { class: 'group', id }, h('h2', { text: title }), ...kids);
  const list = L => h('ul', { class: 'list' }, ...L.map(powerItem));
  const out = [];
  if (BAT.ok) out.push(h('p', { class: 'power__now', id: 'powerNow' }, h('span', { svg: battSvg(BAT.level, 24) }), h('b', { class: 'num', text: `지금 ${BAT.level}%` }), BAT.charging ? '충전 중' : w ? battNote(w) : ''));
  // 보조배터리 대여
  out.push(h('section', { class: 'group', id: 'powerRent' }, h('h2', { text: '보조배터리 빌리기' }),
    h('p', { class: 'power__p', text: '앱의 지도에서 가까운 가게를 찾아 기계의 QR을 찍습니다. 충전돼지는 앱 없이 휴대폰 카메라로 QR을 찍어도 됩니다. 꺼진 폰으로는 빌릴 수 없으니 켜져 있을 때 빌리세요.' }),
    h('div', { class: 'handoff__btns power__apps' }, ...Object.keys(CHG_APPS).map(id => appBtn(CHG_APPS[id], id, { cls: id === 'piggy' ? 'btn btn--primary' : 'btn' }))),
    h('p', { class: 'note', text: `${ENV.mobile ? '스토어의 앱 화면이 나오면 ‘열기’를 누르세요. ' : ''}가게 위치는 회사가 공개하지 않아 이 앱에는 나오지 않습니다. 가입과 결제 수단 등록을 미리 해 두면 급할 때 빠릅니다.` })));
  const way = powerOnWay(n);
  if (way.length) out.push(group('powerWay', '가는 길에 타고 내릴 역', list(way)));
  if (dest) {
    out.push(seg([['me', '내 근처'], ['dest', '도착지 근처']], PW.at, k => { PW.at = k; loadPower(); }, '어디 근처를 볼까'));
  }
  // 휴대폰을 충전하는 곳: 역은 앱에 든 목록으로 언제나, 주민센터 등은 공공데이터포털 키가 있으면. 위 ‘타고 내릴 역’에 나온 역은 되풀이하지 않는다
  const free = [], bad = Object.keys(CHG.err), had = !!(CHG.pub && CHG.pub.length);
  const L = p ? nearCharge(p, { n: 6 + way.length }).filter(x => !way.some(y => samePw(x, y))).slice(0, 6) : [];
  const seen = way.concat(L), paid = seen.some(x => x.k === 'rail' && /원/.test(x.fee + x.where));
  if (seen.some(x => x.free)) free.push(h('p', { class: 'power__p', id: 'powerHow', text: `역에서는 ‘전동휠체어 급속충전기’에 딸린 휴대폰 칸에 꽂습니다.${paid ? ' 요금이 적힌 것은 따로 있는 유료 충전기입니다.' : ''} 충전선이 없을 수 있으니 챙겨 가세요.` }));
  if (L.length) free.push(list(L));
  else if (p && way.some(x => hav([p.lon, p.lat], [x.lon, x.lat]) <= 3000)) free.push(h('p', { class: 'empty', text: '3km 안에는 위에 적은 역뿐입니다.' }));
  else if (p && !(PW.busy && key && !had)) free.push(h('p', { class: 'empty', text: `3km 안에 휴대폰을 충전할 수 있다고 적힌 ${had ? '곳' : '역'}이 없습니다.` }));
  if (PW.busy && key && !had) free.push(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), '주민센터 등 충전하는 곳을 받는 중…'));
  if (!key && !had) free.push(h('div', { class: 'keyline', id: 'powerNoKey' }, h('p', { class: 'note', style: 'margin:0', text: '주민센터·도서관 등에 있는 충전기는 설정에 공공데이터포털 키(무료)를 넣으면 함께 나옵니다.' }),
    h('button', { class: 'btn btn--sm btn--ghost', type: 'button', id: 'btnPowerKey', onclick: openPowerKey, text: '키 넣기' })));
  if (key && bad.length && !PW.busy) free.push(h('div', { class: 'keyline', id: 'powerBad' }, h('p', { class: 'warnline', style: 'margin:0;flex:1', text: chgErrText(bad[0], CHG.err[bad[0]]) }),
    h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: openPowerKey, text: '키 확인' })));
  out.push(group('powerFree', '휴대폰을 충전할 수 있는 곳', ...free));
  // 편의점
  const st = [];
  if (!p) st.push(h('p', { class: 'empty', text: gpsMsg('long') || '현재 위치를 찾는 중입니다…' }));
  else if (!PW.stores) st.push(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), '가까운 편의점을 찾는 중…'));
  else if (PW.stores.length) st.push(list(PW.stores));
  else st.push(h('p', { class: 'empty', text: PW.storeErr ? '편의점을 찾는 서버에 연결하지 못했습니다. 잠시 뒤 다시 열어 보세요.' : '지도 자료에 1km 남짓 안의 편의점이 없습니다. 실제로는 있을 수 있습니다.' }));
  out.push(group('powerStores', '가까운 편의점', h('p', { class: 'power__p', text: '충전선과 보조배터리를 팝니다. 폰을 충전해 주는지는 가게마다 다릅니다.' }), ...st));
  out.push(h('p', { class: 'credits', id: 'powerSrc', text: ['편의점: ' + (vwKey() ? '브이월드 · ' : '') + 'OpenStreetMap(Photon·Nominatim).', chgCredit(), '고장 나거나 없어졌을 수 있습니다.'].join(' ') }));
  box.replaceChildren(...out);
}

// 고른 곳으로: 안내 중이면 들렀다 가기, 아니면 장소 카드
async function powerGo(x) {
  const n = S.nav, p = { near: true, name: x.name, addr: x.addr || '', lat: x.lat, lon: x.lon, cat: x.k === 'store' ? '편의점' : '휴대폰 충전', memo: [x.where, x.o && x.o.text, x.fee].filter(Boolean).join(' · ') };
  if (!n) { closeOverlay(); openPlace(p); return; }
  if (n.sim) { toast('모의 주행에서는 들를 곳을 넣을 수 없습니다'); return; }
  if (!n.tg && !n.legs) {
    const own = n.follow && n.follow.kind === 'track';
    if (!await ask(`‘${x.name}’에 들렀다 갈까요? 여기서 ${fmtDistStr(x.d)}입니다.${own ? ` 들른 뒤에는 ${trackWord(n.follow)} 대신 보통 길로 안내합니다.` : ''}`, { ok: '들렀다 가기' }) || S.nav !== n) return;
    closeOverlay();
    powerStop(p);
    return;
  }
  // 대중교통·대여소 자전거 안내에는 들를 곳을 넣을 수 없다 → 끝내고 걸어가는 길. 원래 가던 곳은 첫 화면에 남긴다
  if (!await ask(`지금 안내를 멈추고 ‘${x.name}’까지 걸어가는 길을 찾을까요? 원래 가던 곳은 첫 화면의 ‘이어서 안내’로 남겨 둡니다.`, { ok: '걸어가는 길' }) || S.nav !== n) return;
  const back = { ...resumeRec(n), after: null, side: 1 };
  closeOverlay();
  finishNav(false);
  resumePut({ ...back, t: Date.now() - RESUME_WAIT });
  startTrip(p, { mode: 'walk' });
  if (S.trip) S.trip.after = back;
}
// 안내 중 들를 곳을 경유지로 넣고 다시 찾는다. k 남은 경유지 가운데 몇 번째 뒤에(0 = 바로 다음)
function powerStop(p, k = 0) {
  const n = S.nav, q = cleanPlace(p);
  if (!n || !q || !S.me) return;
  const i = Math.min(n.stops.length, n.visited + k);
  n.stops = [...n.stops.slice(0, i), q, ...n.stops.slice(i)];
  n.follow = null;
  MV.setTripMarks(null, n.stops.slice(n.visited), n.dest);
  toast(`${q.name}에 들렀다 갑니다`, 3000);
  reroute({ ...S.me });
}

// ── 첫 화면·경로 화면·검색 ──
function powerChip() {
  if (!batLow()) return null;
  return h('button', { class: 'chip chip--batt', type: 'button', id: 'chipPower', onclick: openPower }, h('span', { svg: battSvg(BAT.level, 20) }), `${BAT.level}% · 충전할 곳`);
}
// 고른 경로의 걸리는 시간(초). 택시와 아직 찾지 못한 경로는 0
function tripSecs(t) {
  if (!t || t.mode === 'taxi') return 0;
  if (t.mode === 'transit') { const it = t.tr && t.tr.list[t.tr.sel]; return it ? it.time : 0; }
  if (t.mode === 'bike' && t.bk && t.bk.legs) return legsSum(t.bk.legs).dur;
  const r = t.routes[t.sel];
  return r ? (r.p ? r.p.dur : r.duration) : 0;
}
// 떠나기 전에: 지금 배터리로 도착할 때까지 버티지 못할 것 같으면 경로 화면 맨 위에 한 줄
function powerNote() {
  const t = S.trip, sec = tripSecs(t);
  if (!sec || !BAT.ok || BAT.charging || store.settings.batWarn === false) return null;
  if (battLeft(BAT.level, drainBase('map'), sec) >= BATT_LOW) return null;
  const car = RT.carMode(t.mode);
  return h('div', { class: 'keyline powernote', id: 'powerNote' }, h('span', { class: 'powernote__ic', svg: battSvg(BAT.level, 24) }),
    h('p', { class: 'warnline', style: 'margin:0;flex:1', text: `지금 배터리 ${BAT.level}%로는 도착하기 전에 꺼질 수 있습니다. ${car ? '차에서 충전하며 가세요.' : '떠나기 전에 충전하거나 빌리세요.'}` }),
    h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: openPower, text: '충전할 곳' }));
}
const powerHint = q => (POWER_WORDS.test(q) ? h('button', { class: 'a2hs__main powerhint', type: 'button', id: 'powerHint', onclick: openPower },
  h('span', { class: 'item__ic', svg: ic('batt', 20) }), h('span', { class: 'a2hs__txt' }, h('b', { text: '충전할 곳 보기' }), h('small', { text: '보조배터리 대여 앱, 휴대폰 충전하는 곳, 가까운 편의점' }))) : null);

// ── 설정 → 배터리 ──
function openPowerKey() {
  openSettings();
  const el = document.getElementById('powerGroup');
  if (el) el.scrollIntoView({ block: 'start' });
}
// 앱에 든 역의 수(환승역은 하나로)
const chgBuiltN = () => new Set([...chgBuilt().free, ...chgBuilt().paid].map(x => { const i = /[역)]$/.test(x.name) ? -1 : chgNode(x.name, x.lat, x.lon, 400); return i < 0 ? x.name : chgRoot(i); })).size;
function powerGroup(st) {
  const num = k => chgList().filter(x => x.k === k).length.toLocaleString('ko-KR');
  const has = () => (chgHas() ? `받아 둔 자료: 역 ${num('rail')}곳, 주민센터 등 ${num('pub')}곳(${dayLabel(chgAt())}).` : '');
  const msg = h('span', { class: 'muted', id: 'powerMsg', style: 'font-size:12.5px;display:block', 'aria-live': 'polite', text: has() || (bikeKey() ? '아직 받지 않았습니다.' : '') });
  const get = h('button', { class: 'btn btn--sm', type: 'button', id: 'powerGet', text: '자료 받기', onclick: async () => {
    if (!bikeKey()) { msg.textContent = '먼저 위의 ‘자전거’ 칸에 키를 넣으세요.'; return; }
    msg.textContent = '받는 중… 처음에는 조금 걸립니다.';
    await loadCharge({ fresh: true }).catch(() => {});
    msg.textContent = [has(), ...Object.keys(CHG.err).map(k => chgErrText(k, CHG.err[k]))].filter(Boolean).join(' ') || '받은 자료가 비어 있습니다. 잠시 뒤 다시 해 보세요.';
  } });
  const link = (id, kind, k) => h('a', { href: `https://www.data.go.kr/data/${id}/${kind}`, target: '_blank', rel: 'noopener', text: CHG_SRC[k] });
  if (!CHG.read) loadCharge().then(() => { if (msg.isConnected && has()) msg.textContent = has(); }).catch(() => {});
  return h('section', { class: 'group', id: 'powerGroup' }, h('h2', { text: '배터리' }),
    row('배터리 미리 알림', BAT.ok ? `안내 중 도착하기 전에 꺼질 것 같거나 20·10·5%가 되면 말로 알립니다. 지금 읽은 값: ${BAT.level}%, ${BAT.charging ? '충전 중' : '충전하지 않음'}` : '이 브라우저는 남은 배터리를 앱에 알려 주지 않아 알림이 나오지 않습니다(아이폰 등). 절전 화면은 안내 중 ‘절전’ 단추로 켤 수 있습니다', sw(st.batWarn !== false, v => setS('batWarn', v), '배터리 미리 알림')),
    row('절전 화면 저절로 켜기', '안내 중 배터리가 이만큼 남으면 지도를 끄고 검은 바탕에 다음 안내만 보여 줍니다. 음성은 그대로 나오고, 화면을 누르면 지도를 잠깐 봅니다', seg([[0, '끄기'], [10, '10%'], [15, '15%'], [20, '20%']], st.batDim, k => setS('batDim', k), '절전 화면 저절로 켜기')),
    h('div', { class: 'row' },
      h('div', { class: 'row__label' }, h('b', { text: '휴대폰 충전하는 곳 자료' }),
        h('span', null, `역 ${chgBuiltN()}곳의 충전기는 앱에 들어 있어 키 없이도 나옵니다. 주민센터·도서관 등까지 보려면 ‘자전거’ 칸에 넣은 공공데이터포털 키로 `, link(15151819, 'fileData.do', 'rail'), '와 ', link(15034533, 'standard.do', 'pub'), ' 화면에서 각각 ‘활용신청’을 하세요. 한 달에 한 번 받아 두어(몇 MB) 인터넷이 없어도 보입니다. 와이파이에서 미리 받아 두세요.')),
      get, h('div', { style: 'flex:1 1 100%;margin-top:-6px' }, msg)));
}
