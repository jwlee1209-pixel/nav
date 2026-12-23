// ───────────────────────── 배터리 방전 대비(v6.4): 셈과 자료 ─────────────────────────
// 화면은 다른 파일에 있다: 12e ‘충전할 곳’과 설정, 13g 안내 중 배터리 살피기·절전 화면·이어서 안내.
//  · 남은 배터리는 브라우저가 알려 준다(Battery Status API — 안드로이드의 크롬·삼성 인터넷·엣지, https 에서만).
//    아이폰(사파리)과 파이어폭스는 알려 주지 않는다 → 미리 알림은 못 하고, 절전 화면과 ‘충전할 곳’은 손으로 쓴다
//  · 줄어드는 빠르기를 재면서 도착할 때 얼마나 남을지 어림한다. 처음에는 짐작한 값, 안내를 받을수록 이 폰의 값
//  · 보조배터리 대여(충전돼지·완충이): 어느 가게에 기계가 있는지 회사들이 공개하지 않아 그 앱의 지도에서 찾는다.
//    QR 을 찍고 폰으로 값을 치르므로 꺼진 폰으로는 빌릴 수 없다 → 켜져 있을 때 미리 알리는 것이 이 기능의 핵심이다
//  · 휴대폰을 충전하는 역: 앱에 넣은 목록(07k, v6.6) — 키도 인터넷도 필요 없다. 같은 역의 충전기는 한 줄로 모은다(chgList)
//    공공데이터포털 인증키가 있으면(자전거와 같은 키, 자료마다 활용신청) 새 자료를 받아 그 목록 대신 쓰고 주민센터 등도 보여 준다:
//    국토교통부 ‘철도역 충전설비’(15151819), 지자체 ‘전국전동휠체어급속충전기표준데이터’(15034533) 가운데 휴대전화도 되는 곳
//  · 가까운 편의점: 브이월드(키가 있으면)와 Photon, 되지 않으면 Nominatim

// ── 얼마나 남을까 ──
const DRAIN = { map: 18, dim: 9 };          // 1시간에 줄어드는 양(%)의 첫 짐작: 지도를 켠 안내, 절전 화면
const DRAIN_W = 0.35;                       // 첫 짐작을 몇 시간 잰 것만큼 믿을까
const BATT_LOW = 7;                         // 도착할 때 이만큼(%)도 안 남을 것 같으면 ‘도착하기 전에 꺼질 수 있다’
function drainBase(k) {
  const v = store.meta && store.meta.drain ? +store.meta.drain[k] : 0;
  return v >= 3 && v <= 80 ? v : DRAIN[k];
}
const drainRate = (base, drop, hours) => clamp((base * DRAIN_W + Math.max(0, drop)) / (DRAIN_W + Math.max(0, hours)), 2, 90);
const battLeft = (level, rate, sec) => level - rate * Math.max(0, sec) / 3600;
const battMins = (level, rate) => Math.max(0, (level - 2) / rate * 60);      // 2% 남으면 꺼지는 것으로 본다
// 이번 안내에서 잰 것을 다음 안내의 첫 짐작으로(15분·3% 넘게 잰 것만)
function drainLearn(k, drop, hours) {
  if (!(hours >= 0.25) || !(drop >= 3)) return false;
  const w = Math.min(1.5, hours), v = clamp((drainBase(k) + drop / hours * w) / (1 + w), 3, 80);
  store.meta = { ...store.meta, drain: { ...(store.meta && store.meta.drain), [k]: +v.toFixed(1) } };
  return true;
}

// 지금 알릴 것: '5'·'10'·'20' 그만큼(%) 남음 · 'short' 이대로면 도착하기 전에 꺼짐 · '' 없음
// left 도착할 때 남을 양(모르면 null), rem 남은 시간(초), said 이번 안내에서 이미 알린 것
function battAlert({ level, left, rem }, said = {}) {
  const step = [5, 10, 20].find(x => level <= x);
  if (step) return said[step] || (step === 20 && left != null && left >= 15) ? '' : String(step);     // 20%여도 곧 도착해 넉넉하면 조용히
  return !said.short && left != null && left < BATT_LOW && rem > 300 ? 'short' : '';
}
// 더 낮은 것을 알렸으면 그보다 높은 것은 알린 셈
function battMark(k, said) {
  said.short = 1;
  if (k !== 'short') for (const x of [5, 10, 20]) if (x >= +k) said[x] = 1;
  return said;
}
const pct = v => Math.max(0, Math.round(v));
function battSay(k, { level, left }, { car = false, dim = false, slow = false } = {}) {
  const dead = left != null && left < BATT_LOW;
  const todo = slow ? (dim ? '더 센 충전기에 꽂아 주세요' : '절전 화면을 켜거나 더 센 충전기에 꽂아 주세요') : car ? '차 안 충전기에 꽂아 주세요' : dim ? '켜져 있을 때 충전할 곳을 찾으세요' : '켜져 있을 때 보조배터리를 빌리거나 절전 화면을 켜세요';
  if (k === 'short') return `지금 배터리 ${pct(level)}퍼센트로는 도착하기 전에 꺼질 수 있습니다. ${todo}`;
  const have = `배터리가 ${pct(level)}퍼센트 남았습니다`;
  if (k === '20') return dead ? `${have}. 도착하기 전에 꺼질 수 있습니다. ${todo}` : left == null ? have : `${have}. 도착하면 약 ${pct(left)}퍼센트 남겠습니다`;
  if (k === '10') return `${have}. ${car || slow ? todo : '꺼진 폰으로는 보조배터리를 빌릴 수 없으니 지금 충전할 곳을 찾으세요'}`;
  return `${have}. 곧 꺼질 수 있어 앞으로 갈 길을 미리 알려 드립니다`;
}
const battNote = ({ left }) => (left == null ? '' : left < BATT_LOW ? '도착하기 전에 꺼질 수 있습니다' : `도착하면 약 ${pct(left)}% 남습니다`);

// ── 보조배터리 대여 앱 ── (패키지 이름·앱 번호는 2026-12-22 구글 플레이에서 확인. 둘 다 앱을 바로 여는 주소는 공개하지 않는다)
const CHG_APPS = {
  piggy: { name: '충전돼지', aos: 'com.panda.charge', ios: '1493471671', c: '#35B8E8' },
  wanchung: { name: '완충이', aos: 'io.everyportable', ios: '1531816431', c: '#0A6CF5' },
};
// 검색 칸에 이런 말을 넣으면 ‘충전할 곳’을 보여 준다(가게 이름으로는 나오지 않는 것들)
const POWER_WORDS = /충전\s*돼지|완충\s*[이e]|보조\s*배터리|(휴대|핸드|스마트)?폰\s*충전|배터리\s*(대여|충전|빌)|충전할\s*(곳|데)/i;

// ── 공공데이터포털 자료 ──
const CHG_PUB = 'https://api.data.go.kr/openapi/tn_pubr_public_electr_whlchairhgh_spdchrgr_api';
const CHG_RAIL_DOCS = 'https://infuser.odcloud.kr/oas/docs?namespace=15151819/v1';
const CHG_RAIL_PATH = '/15151819/v1/uddi:aca2cb72-ad0b-4409-b814-e2e3e538aaa3';      // 2026-11-13 판. 새 판이 나오면 목록(DOCS)에서 고른다
const openKeyQ = key => (/%[0-9a-f]{2}/i.test(key) ? key : encodeURIComponent(key));
const rowVal = (o, ...ks) => { for (const k of ks) { const v = o[k] == null ? '' : String(o[k]).trim(); if (v && v !== '-') return v; } return ''; };
// 두 서비스의 답 → { rows, total }. 오류는 bikeErr(코드, 글)로 던진다(코드 뜻은 BIKE_ERR_KO 와 같다)
function openRows(text) {
  const s = String(text || '').trim();
  let d = null;
  if (s[0] === '{' || s[0] === '[') { try { d = JSON.parse(s); } catch (e) { d = null; } }
  if (!d) {
    const tag = k => { const m = s.match(new RegExp(`<${k}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${k}>`)); return m ? m[1].trim() : ''; };
    throw bikeErr(+tag('returnReasonCode') || +tag('resultCode') || '답', tag('returnAuthMsg') || tag('resultMsg') || '알 수 없는 꼴');
  }
  const g = d.OpenAPI_ServiceResponse && d.OpenAPI_ServiceResponse.cmmMsgHeader;
  if (g) throw bikeErr(+g.returnReasonCode || '?', g.returnAuthMsg || g.errMsg);
  if (Array.isArray(d.data)) return { rows: d.data, total: Math.max(+d.totalCount || 0, d.data.length) };      // 파일을 바꾼 자료(odcloud)
  if (d.code != null) throw bikeErr(d.code < 0 ? 30 : d.code, d.msg);                                             // -4 등록되지 않은 키 · -401 활용신청하지 않은 키
  const r = d.response || d, hd = r.header || {}, bd = r.body || {};
  const code = String(hd.resultCode == null ? '' : hd.resultCode).replace(/^K/i, '');
  if (/^0?3$/.test(code)) return { rows: [], total: 0 };
  if (code && !/^0+$/.test(code)) throw bikeErr(+code || code, hd.resultMsg);
  let it = bd.items || bd.item || [];
  if (it && it.item) it = it.item;
  if (!Array.isArray(it)) it = it && typeof it === 'object' ? [it] : [];
  return { rows: it, total: Math.max(+bd.totalCount || 0, it.length) };
}
// 쪽을 나눠 모두 받는다. 한 번에 많이 못 받게 막혀 있으면 100줄씩
async function openPages(url, { signal, max = 40 } = {}) {
  const ask = async (p, n) => openRows(await bikeText(url(p, n), { signal, timeout: 25000 }));
  let n = 1000, first;
  try { first = await ask(1, n); }
  catch (e) { if (e.kind !== 'api' || +e.code !== 10) throw e; n = 100; first = await ask(1, n); }
  if (first.rows.length && first.rows.length < n && first.rows.length < first.total) n = first.rows.length;
  const pages = Math.min(max, Math.ceil(first.total / n)), out = [first.rows];
  for (let p = 2; p <= pages; p += 4) out.push(...(await Promise.all([0, 1, 2, 3].filter(j => p + j <= pages).map(j => ask(p + j, n)))).map(x => x.rows));
  return out.flat();
}

// 충전하는 곳 하나: { k 'rail' 역 · 'pub' 주민센터 등, name, lat, lon, where 어디에, n 몇 대, fee, h 여는 시간 [평일, 토, 휴일], tel }
const minOf = s => { const m = String(s || '').match(/^(\d{1,2}):?(\d{2})/); return m ? Math.min(1440, +m[1] * 60 + +m[2]) : null; };
const chgHm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const chgWord = s => String(s || '').replace(/\s/g, '');
// 자정 앞뒤를 두 줄로 나눠 적은 시간(00:00~00:30 과 05:00~23:59)을 하나로
const chgJoin = (a, b) => (!a || !b ? a || b : a.map((x, i) => { const y = b[i]; if (!x || !y) return x || y; const [p, q] = x[0] <= y[0] ? [x, y] : [y, x]; return p[0] === 0 && p[1] > 0 && p[1] <= 180 && q[1] >= 1439 && q[0] > p[1] ? [q[0], p[1]] : x; }));
// 한 시설이 여러 줄에 있다: 기준일만 다른 같은 줄, 충전기마다 한 줄. 자리(설치장소)마다 가장 새 줄 하나만 쓰고,
// 그 시설의 가장 새 줄보다 1년 넘게 앞선 줄은 버린다(새 자료에서 ‘휴대전화 안 됨’으로 바뀐 곳이 있다)
function parseChgPub(rows) {
  const span = (a, b) => { const o = minOf(a), c = minOf(b); return o == null || c == null ? null : [o, c]; };
  const by = new Map(), all = [];
  for (const x of rows || []) {
    const lat = +rowVal(x, 'latitude', '위도'), lon = +rowVal(x, 'longitude', '경도');
    if (!(lat > 32 && lat < 40 && lon > 123 && lon < 133)) continue;
    const name = rowVal(x, 'fcltyNm', '시설명') || '충전기', k = chgWord(name), at = rowVal(x, 'referenceDate', '데이터기준일자').slice(0, 10), t = Date.parse(at) || 0;
    if (!by.has(k)) by.set(k, []);
    let g = by.get(k).find(q => Math.abs(q.lat - lat) < 0.009 && Math.abs(q.lon - lon) < 0.012);      // 1km 안의 같은 이름
    if (!g) { g = { lat, lon, t: 0, S: new Map() }; by.get(k).push(g); all.push(g); }
    g.t = Math.max(g.t, t);
    if (!/^(y|예|가능|o$|1$)/i.test(rowVal(x, 'moblphonChrstnYn', '휴대전화충전가능여부'))) continue;
    const hr = [span(rowVal(x, 'weekdayOperOpenHhmm', '평일운영시작시각'), rowVal(x, 'weekdayOperColseHhmm', 'weekdayOperCloseHhmm', '평일운영종료시각')),
      span(rowVal(x, 'satOperOperOpenHhmm', 'satOperOpenHhmm', '토요일운영시작시각'), rowVal(x, 'satOperCloseHhmm', '토요일운영종료시각')),
      span(rowVal(x, 'holidayOperOpenHhmm', '공휴일운영시작시각'), rowVal(x, 'holidayCloseOpenHhmm', 'holidayOperCloseHhmm', '공휴일운영종료시각'))];
    const where = rowVal(x, 'instlLcDesc', '설치장소설명'), w = chgWord(where), had = g.S.get(w);
    const p = { k: 'pub', name, lat, lon, where, n: +rowVal(x, 'smtmUseCo', '동시사용가능대수') || 0, fee: '', h: hr[0] ? hr : null,
      tel: rowVal(x, 'institutionPhoneNumber', '관리기관전화번호'), addr: rowVal(x, 'rdnmadr', '소재지도로명주소') || rowVal(x, 'lnmadr', '소재지지번주소'), at };
    if (!had || t > had.t) g.S.set(w, { t, p });
    else if (t === had.t) had.p.h = chgJoin(had.p.h, p.h);
  }
  return all.flatMap(g => [...g.S.values()].filter(v => !v.t || g.t - v.t < 366 * 864e5).map(v => v.p));
}

// 역 자료에는 자리(좌표)가 없다 → 앱에 든 지하철역 자료(07g)에서 이름으로 찾는다. 같은 이름이 여러 곳이면 운영기관의 지역과 노선으로
const CHG_AREA = [[/부산|김해/, '부산'], [/대구/, '대구'], [/광주/, '광주'], [/대전/, '대전'], [/서울|인천|공항|신분당|김포|용인|의정부|우이|신림|경기|남양주|메트로/, '수도권']];
const chgStKey = s => String(s || '').replace(/\([^)]*\)/g, '').replace(/[\s.,·ㆍ-]/g, '').replace(/(.)역$/, '$1');
const chgLnKey = s => String(s || '').replace(/\s|도시철도|수도권|전철/g, '').replace(/^(서울|부산|대구|대전|광주|인천)(?=\d)/, '');
let _chgSt = null;
function chgStMap() {
  if (!_chgSt) { _chgSt = new Map(); SUBWAY_DATA.st.forEach((s, i) => { const k = chgStKey(s[0]); if (_chgSt.has(k)) _chgSt.get(k).push(i); else _chgSt.set(k, [i]); }); }
  return _chgSt;
}
function railStation(name, line, org) {
  const L = chgStMap().get(chgStKey(name)) || [], area = (CHG_AREA.find(x => x[0].test(org)) || [])[1], lk = chgLnKey(line);
  const lines = i => SUBWAY_DATA.st[i][3].map(li => SUBWAY_DATA.lines[li]);
  const pts = i => Math.max(...lines(i).map(l => { const a = chgLnKey(l[0]); return a === lk ? 4 : lk && (a.includes(lk) || lk.includes(a)) ? 2 : 0; })) + (lines(i)[0][3] === '수도권' ? 1 : 0);
  const C = area ? L.filter(i => lines(i)[0][3] === area) : L;
  return C.length ? C.slice().sort((a, b) => pts(b) - pts(a) || a - b)[0] : -1;
}
const feeKo = s => { const v = String(s || '').replace(/,/g, '').trim(); return !v ? '' : /무료/.test(v) || /^0+원?$/.test(v) ? '무료' : /^\d+원?$/.test(v) ? parseInt(v, 10).toLocaleString('ko-KR') + '원' : v; };
function parseChgRail(rows) {
  const by = new Map();
  for (const x of rows || []) {
    if (!/휴대|핸드폰|스마트|모바일|폰|보조\s*배터리/.test(rowVal(x, '충전설비명'))) continue;
    const i = railStation(rowVal(x, '역명'), rowVal(x, '선명', '노선명'), rowVal(x, '철도운영기관명'));
    if (i < 0) continue;
    const s = SUBWAY_DATA.st[i], fl = rowVal(x, '역층').replace(/층$/, ''), side = rowVal(x, '지상지하구분'), spot = rowVal(x, '상세위치');
    const where = [/^\d+$/.test(fl) && !/\d층|[BF]\d|\dF/i.test(spot) ? `${side} ${fl}층`.trim() : '', spot].filter(Boolean).join(' ') || side;
    if (!by.has(i)) by.set(i, { k: 'rail', i, name: subName(i), lat: s[2], lon: s[1], where: '', n: 0, fee: '', h: null, tel: '', spots: [] });
    const o = by.get(i);
    o.n += +rowVal(x, '충전설비수') || 1;
    if (where && !o.spots.includes(where)) o.spots.push(where);
    o.fee = o.fee || feeKo(rowVal(x, '이용요금'));
  }
  return [...by.values()].map(({ spots, ...o }) => ({ ...o, where: spots.slice(0, 2).join(' / ') + (spots.length > 2 ? ` 외 ${spots.length - 2}곳` : '') }));
}

// 지금 쓸 수 있나 → { open true·false·null(모름), text }. 휴일 시간에 시작과 끝이 같으면(00:00~00:00) 그날은 닫는 곳으로 적은 것이다
// 역에 ‘24시간’으로 적힌 것은 역이 닫히면 들어갈 수 없으므로 ‘역이 열려 있는 동안’으로
function chgOpen(p, now = new Date()) {
  const st = { open: null, text: '역이 열려 있는 동안' };
  if (!p.h) return p.k === 'rail' ? st : { open: null, text: '' };
  const [wd] = p.h, h = p.h[{ ord: 0, sat: 1, sun: 2 }[dayKindOf(now)]], m = now.getHours() * 60 + now.getMinutes();
  if (wd[0] === wd[1]) return { open: null, text: '' };                       // 평일도 비어 있으면 적지 않은 것
  const days = `평일 ${chgHm(wd[0])}~${chgHm(wd[1])}`;
  if (!h) return { open: null, text: days };
  if (h[0] === h[1]) return { open: false, text: `오늘은 닫음 · ${days}` };
  if (h[0] === 0 && h[1] >= 1439) return p.k === 'rail' ? st : { open: true, text: '24시간' };
  const open = h[0] < h[1] ? m >= h[0] && m < h[1] : m >= h[0] || m < h[1];
  return { open, text: open ? `${chgHm(h[1])}까지` : `지금 닫힘 · ${chgHm(h[0])}~${chgHm(h[1])}` };
}

// ── 받아 둔 자료: 인터넷이 없을 때도 쓰게 이 기기에(Cache API, 한 달). 주행 기록·설정이 든 저장소와는 따로 둔다 ──
// t 자료마다 받은 때, tried·key 마지막으로 받아 본 때와 그 키(되지 않는 것을 열 때마다 되풀이해 묻지 않게)
const CHG_CACHE = 'navcharge-v1', CHG_KEEP = 30 * 864e5, CHG_AGAIN = 600e3;
const CHG = { pub: null, rail: null, t: { pub: 0, rail: 0 }, err: {}, tried: 0, key: '', busy: null, read: false };
const chgAt = () => Math.max(CHG.t.pub, CHG.t.rail);
async function chgDisk(put) {
  try {
    const c = await caches.open(CHG_CACHE), u = new URL('navcharge.json', location.href).href;
    if (put) { await c.put(u, new Response(JSON.stringify(put), { headers: { 'Content-Type': 'application/json' } })); return put; }
    const r = await c.match(u);
    return r ? await r.json() : null;
  } catch (e) { return null; }
}
const chgHas = () => !!((CHG.pub && CHG.pub.length) || (CHG.rail && CHG.rail.length));
async function railUrl(key, signal) {
  let path = CHG_RAIL_PATH;
  try {      // 해마다 새 판이 새 주소로 나온다: 이름 끝의 날짜가 가장 새 것
    const d = JSON.parse(await bikeText(CHG_RAIL_DOCS, { signal, timeout: 12000 }));
    const L = Object.entries(d.paths || {}).map(([p, v]) => ({ p, t: +((String(v.get && v.get.summary).match(/(\d{8})\s*$/) || [])[1] || 0) })).sort((a, b) => b.t - a.t);
    if (L.length && L[0].t >= 20261113) path = L[0].p;
  } catch (e) { if (e.kind === 'aborted') throw e; }
  return (p, n) => `https://api.odcloud.kr/api${path}?page=${p}&perPage=${n}&serviceKey=${openKeyQ(key)}`;
}
const CHG_GET = {
  pub: key => openPages((p, n) => `${CHG_PUB}?serviceKey=${openKeyQ(key)}&pageNo=${p}&numOfRows=${n}&type=json`).then(parseChgPub),
  rail: key => railUrl(key).then(u => openPages(u)).then(parseChgRail),
};
// 없거나 한 달이 지난 자료만 받는다(하나만 되어도 쓴다). 받지 못한 것은 전에 받은 것을 그대로 두고 까닭을 CHG.err 에.
// fresh: ‘자료 받기’ — 둘 다 새로
function loadCharge({ fresh = false } = {}) {
  if (CHG.busy) return CHG.busy;
  const run = async () => {
    if (!CHG.read) { CHG.read = true; const d = await chgDisk(); if (d && d.v === 1) Object.assign(CHG, { pub: d.pub || null, rail: d.rail || null, t: { ...CHG.t, ...d.t } }); }
    const key = bikeKey(), now = Date.now();
    const need = Object.keys(CHG_GET).filter(k => fresh || !CHG[k] || now - CHG.t[k] > CHG_KEEP);
    if (!key || !need.length || (!fresh && CHG.key === key && now - CHG.tried < CHG_AGAIN)) return CHG;
    Object.assign(CHG, { tried: now, key });
    const got = await Promise.all(need.map(k => CHG_GET[k](key).then(L => { delete CHG.err[k]; CHG[k] = L; CHG.t[k] = Date.now(); return true; }, e => { CHG.err[k] = e; return false; })));
    if (got.includes(true)) await chgDisk({ v: 1, t: CHG.t, pub: CHG.pub, rail: CHG.rail });
    return CHG;
  };
  return (CHG.busy = run().finally(() => { CHG.busy = null; }));
}
const CHG_SRC = { rail: '국토교통부_철도역 충전설비', pub: '전국전동휠체어급속충전기표준데이터', paid: '휴대폰충전설비' };
function chgErrText(k, e) {
  const c = e && e.kind === 'api' ? +e.code : 0;
  if (c === 20 || c === 30) return `이 키로는 ‘${CHG_SRC[k]}’${josa(CHG_SRC[k], '을/를').slice(CHG_SRC[k].length)} 받을 수 없습니다. 그 자료 화면에서 ‘활용신청’을 눌렀는지, 키가 맞는지 확인하세요. 방금 신청했다면 한두 시간 뒤에 될 수 있습니다.`;
  return bikeErrText(e);
}

// ── 역마다 한 줄로(v6.6) ──
// 같은 역의 충전기가 여러 줄에 있다: 환승역은 노선마다, 지자체 자료는 충전기마다, 부산·대구·대전은 유료 충전기까지 따로.
// 이름이 같고 600m 안이면 같은 역으로 모은다. 자리는 노선도(07g)의 것 — 지자체 자료의 좌표는 몇 km 씩 틀린 역이 있다
const CHG_NEAR = 600, CHG_OLD = 1096 * 864e5;           // 기준일이 3년 넘게 지난 줄은 역에 쓰지 않는다
const CHG_ALIAS = { 이수: '총신대입구', 서해구청: '서구청', 학동증심사: '학동증심사입구' };
const chgStAt = i => [SUBWAY_DATA.st[i][1], SUBWAY_DATA.st[i][2]];
// 노선도에서 이름이 같은 역 가운데 가장 가까운 것(max m 안). 없으면 -1
function chgNode(name, lat, lon, max) {
  const k = chgStKey(name);
  let best = -1, bd = max;
  for (const i of chgStMap().get(CHG_ALIAS[k] || k) || []) { const d = hav(chgStAt(i), [lon, lat]); if (d <= bd) { best = i; bd = d; } }
  return best;
}
// 노선마다 따로 그려진 환승역(동대문역사문화공원·노원·벡스코 …)은 앞의 것 하나로
const chgSame = i => (chgStMap().get(chgStKey(SUBWAY_DATA.st[i][0])) || [i]).filter(j => hav(chgStAt(i), chgStAt(j)) < CHG_NEAR);
const chgRoot = i => chgSame(i)[0], chgLines = i => chgSame(i).reduce((a, j) => a + SUBWAY_DATA.st[j][3].length, 0);
// 시설 이름에 든 역: ‘잠원역 3호선’ ‘지하철 1호선 서면역’ ‘지하철역사 (신흥역)’ ‘사우(김포시청)역’ ‘오산역 환승센터’
//  → { i 노선도의 역(노선도에 없는 기차역은 -1), name ‘역’을 뺀 이름, rest 역 이름 뒤에 남은 말, line 이름에 적힌 노선 } · 역이 아니면 null
const CHG_PRE = /(선|철|철도|공사|라인|메트로|시|KTX|SRT|ITX)$/i;
function chgStation(facility, lat, lon) {
  const fac = String(facility || '').replace(/동대문문화역사공원역?/, '동대문역사문화공원역').replace(/(KTX|SRT)(?=.*역)/gi, ' ').replace(/ +역/g, '역').replace(/\(환승역\)/, '');
  const base = fac.replace(/\(([^()]*[가-힣]역)\)/g, ' $1 ').replace(/\([^()]*\)/g, '').trim(), line = (fac.match(/\d호선/) || [''])[0];
  if (/\(기차/.test(fac)) return { i: -1, name: chgWord(base).replace(/역$/, ''), full: chgWord(base) + '(기차)', rest: '', line: '' };
  for (const s of [base.replace(/\s+/g, '_'), chgWord(base)]) for (const m of s.matchAll(/([가-힣A-Za-z0-9.,·ㆍ]+?)역(?=$|[^가-힣]|환승|대합실|사(?![가-힣]))/g)) {
    for (let p = 0; p < m[1].length; p++) {
      if (p && !CHG_PRE.test(m[1].slice(0, p))) continue;
      const name = m[1].slice(p), i = chgNode(name, lat, lon, 15000), rest = s.slice(m.index + m[0].length).replace(/_/g, ' ').replace(/(서울|부산|대구|대전|광주|인천)? *\d호선|^\d+$/g, '').trim();
      if (i >= 0 && (!rest || hav(chgStAt(i), [lon, lat]) < 800)) return { i, name, rest, line };
    }
  }
  const own = chgWord(base);
  return /^.{2,11}역$/.test(own) && !/(구|지|권)역$|^(지하철|전철|기차|도시철도)역$/.test(own) ? { i: -1, name: own.slice(0, -1), rest: '', line: '' } : null;
}
// 자리 글에서 되풀이되는 역 이름을 빼고 줄임말을 풀어 쓴다
function chgSpot(where, st, name) {
  let s = chgWord(where) === chgWord(name) ? '' : String(where || '').trim();
  if (s.startsWith(st.name + '역')) s = s.slice(st.name.length + 1).trim();
  s = s.replace(/^\(([^()]*)\)$/, '$1').replace(/E\/V|E\/L|\bEV\b/g, '엘리베이터').replace(/E\/S/g, '에스컬레이터').replace(/-개찰구 ?내$/, '(개찰구 안)').replace(/-개찰구 ?외$/, '(개찰구 밖)');
  if (st.rest && !chgWord(s).includes(chgWord(st.rest))) s = `${st.rest} ${s}`;
  if (st.line && !s.includes(st.line) && st.i >= 0 && chgLines(st.i) > 1) s = `${st.line} ${s}`;
  return s.trim();
}
const chgAllDay = r => r[0] === 0 && r[1] >= 1439;
// 역의 시간: 시작과 끝이 같은 날은 적지 않은 것(역은 주말에도 연다), 날마다 24시간이면 역이 열려 있는 동안
function chgStHours(h) {
  const d = h && h.map(r => (r && r[0] !== r[1] ? r : null));
  return !d || !d[0] || d.every(r => r && chgAllDay(r)) || (chgAllDay(d[0]) && !d[1] && !d[2]) ? null : d;
}
let _chgB = null, _chgL = null;
function chgBuilt() {
  if (_chgB) return _chgB;
  const hm = s => { const [a, b] = s.split('-'); return s ? [+a.slice(0, 2) * 60 + +a.slice(2), +b.slice(0, 2) * 60 + +b.slice(2)] : null; };
  const read = (t, f) => t.trim().split('\n').map(line => { const [name, at, where, ...c] = line.split('|'), [lat, lon] = at.split(',').map(Number); return { name, lat, lon, where, n: 0, fee: '', h: null, ...f(c) }; });
  return (_chgB = {
    free: read(CHG_DATA.free, ([t]) => { const T = t.split(';'); return { h: t ? (T.length > 1 ? T : [t, t, t]).map(hm) : null }; }),
    paid: read(CHG_DATA.paid, ([n, fee]) => ({ n: +n, fee: feeKo(fee), paid: true })),
  });
}
// 충전하는 곳 모두: 역(k 'rail', 역마다 하나) + 주민센터 등(k 'pub', 키로 받은 자료가 있을 때). 받은 자료가 없는 쪽은 앱에 든 목록으로
//  역: { k, i 노선도의 역(기차역은 -1), name, lat, lon, where 자리(둘까지), n 유료 충전기 수, fee, h, free 전동휠체어 충전기의 휴대폰 칸이 있음 }
function chgList() {
  if (_chgL && _chgL.pub === CHG.pub && _chgL.rail === CHG.rail) return _chgL.L;
  const G = [], byI = new Map(), etc = [], same = new Map(), old = Date.now() - CHG_OLD;
  const put = (i, name, lat, lon, s) => {
    const r = i >= 0 ? chgRoot(i) : -1;
    let g = r >= 0 ? byI.get(r) : G.find(q => q.i < 0 && q.name === name && hav([q.lon, q.lat], [lon, lat]) < CHG_NEAR);
    if (!g) { g = r >= 0 ? { i: r, name: subName(r), lat: chgStAt(r)[1], lon: chgStAt(r)[0], S: [] } : { i: -1, name, lat, lon, S: [] }; G.push(g); if (r >= 0) byI.set(r, g); }
    if (!g.S.some(q => q.fee === s.fee && chgWord(q.where) === chgWord(s.where))) g.S.push(s);
  };
  const built = x => put(/[역)]$/.test(x.name) ? -1 : chgNode(x.name, x.lat, x.lon, 400), x.name, x.lat, x.lon, x);
  if (CHG.pub && CHG.pub.length) for (const x of CHG.pub) {
    let st = chgStation(x.name, x.lat, x.lon), where = x.where;
    if (!st) {      // ‘교통시설 — 녹천역(남부, 3·4번 출구 안쪽)’처럼 역 이름이 자리 칸에만 있는 줄
      const m = String(where || '').match(/^([^\s(]{1,12})역(?=[\s(])/), i = m ? chgNode(m[1], x.lat, x.lon, 700) : -1;
      if (i >= 0) st = { i, name: m[1], rest: '', line: '' };
    }
    if (!st) {
      const k = chgWord(`${x.name}|${x.where}`), had = same.get(k) || [];
      if (!had.some(q => Math.abs(q.lat - x.lat) < 0.0015 && Math.abs(q.lon - x.lon) < 0.0015)) { etc.push(x); same.set(k, [...had, x]); }
      continue;
    }
    if (x.at && Date.parse(x.at) < old) continue;
    put(st.i, st.full || st.name + '역', x.lat, x.lon, { where: chgSpot(where, st, x.name), n: 0, fee: '', h: chgStHours(x.h) });
  } else chgBuilt().free.forEach(built);
  if (CHG.rail && CHG.rail.length) for (const x of CHG.rail) put(chgNode(x.name, x.lat, x.lon, 400), x.name, x.lat, x.lon, { where: x.where, n: x.n, fee: x.fee, h: x.h, paid: true });
  else chgBuilt().paid.forEach(built);
  const st = G.map(({ S, ...g }) => {
    const one = S.every(s => s.fee === S[0].fee), t = S.map(s => s.where + (!one && s.fee ? `(${s.fee})` : '')).filter(Boolean), h = JSON.stringify(S[0].h);
    return { k: 'rail', ...g, where: t.slice(0, 2).join(' / ') + (t.length > 2 ? ` 외 ${t.length - 2}곳` : ''), n: S.every(s => s.paid) ? S.reduce((a, s) => a + s.n, 0) : 0, fee: one ? S[0].fee : '', h: S.every(s => JSON.stringify(s.h) === h) ? S[0].h : null, free: S.some(s => !s.paid) };
  });
  _chgL = { pub: CHG.pub, rail: CHG.rail, L: [...st, ...etc] };
  return _chgL.L;
}
// 가까운 곳: 닫힌 곳은 뒤로
function nearCharge(p, { within = 3000, n = 6, now = new Date(), kind = '' } = {}) {
  const P = [+p.lon, +p.lat], dy = within / 110000, out = [];
  for (const x of chgList()) {
    if ((kind && x.k !== kind) || Math.abs(x.lat - P[1]) > dy) continue;
    const d = hav([x.lon, x.lat], P);
    if (d <= within) out.push({ ...x, d, o: chgOpen(x, now) });
  }
  return out.sort((a, b) => (a.o.open === false ? 1 : 0) - (b.o.open === false ? 1 : 0) || a.d - b.d).slice(0, n);
}
// 타고 내리는 곳의 충전하는 역. 지하철은 그 역만(곁에 있어도 다른 역에서는 충전할 수 없다), 버스·기차는 350m 안의 역
function chargeStop(q, sub, now = new Date()) {
  const i = sub ? chgNode(q.name, q.lat, q.lon, 1000) : -1;
  if (i < 0) return nearCharge(q, { within: 350, n: 99, kind: 'rail', now }).sort((a, b) => a.d - b.d)[0] || null;      // 닿는 것은 나중이므로 지금 닫혀 있어도 가까운 것
  const x = chgList().find(y => y.k === 'rail' && y.i === chgRoot(i));
  return x ? { ...x, d: hav([x.lon, x.lat], [+q.lon, +q.lat]), o: chgOpen(x, now) } : null;
}

// ── 가까운 편의점(보조배터리·충전선을 파는 곳) ── 100m 안의 같은 자리에서는 10분 동안 다시 묻지 않는다.
// 브이월드(키가 있으면) → Photon, 둘 다 비었거나 되지 않으면 Nominatim(좁은 네모 안에서 종류로 찾기 — [shop=convenience] + bounded)
const STORE_NAME = /편의점|^CU|GS\s?25|세븐\s?일레븐|이마트\s?24|미니스톱|스토리웨이|7-eleven/i;
let _stores = [];
async function fetchStores(p, { signal, within = 1200, n = 5 } = {}) {
  const P = [+p.lon, +p.lat], near = L => L.map(x => ({ ...x, k: 'store', d: hav([x.lon, x.lat], P) })).filter(x => x.d <= within).sort((a, b) => a.d - b.d).slice(0, n);
  const had = _stores.find(v => Date.now() - v.at < 600e3 && hav(v.P, P) < 100);
  if (had) return near(had.got);
  const got = [], box = (dx, dy) => [P[0] - dx, P[1] - dy, P[0] + dx, P[1] + dy].map(v => v.toFixed(4)).join(',');
  let err = null, ok = false;
  // 이름이 없는 가게는 길 이름이 이름으로 나온다 → ‘편의점’으로 적고 길 이름은 주소로
  const put = (x, name) => {
    if (!x) return;
    if (!name) { if (/\d/.test(x.name) && !String(x.addr || '').includes(x.name)) x.addr = [x.addr, x.name].filter(Boolean).join(' '); x.name = '편의점'; }
    if (STORE_NAME.test(`${x.name} ${x.cat || ''}`) && !got.some(y => hav([x.lon, x.lat], [y.lon, y.lat]) < 25)) got.push(x);
  };
  const ask = async fn => { try { await fn(); ok = true; } catch (e) { if (signal && signal.aborted) throw e; err = e; } };
  if (vwKey()) await ask(async () => {
    const r = await vwCall('search', { service: 'search', request: 'search', version: '2.0', crs: 'EPSG:4326', size: 30, page: 1, query: '편의점', type: 'place', bbox: box(0.012, 0.01) }, signal);
    for (const it of (r && r.items) || []) { const x = vwItem(it, 'place'); put(x, x && x.name); }
  });
  await ask(async () => {
    const u = `${PHOTON}/reverse?lat=${P[1].toFixed(5)}&lon=${P[0].toFixed(5)}&radius=${(within / 1000).toFixed(1)}&limit=15&lang=default&osm_tag=shop:convenience`;
    for (const f of (await photonPace(() => fetchJSON(u, { timeout: 9000, signal }))).features || []) put(photonToPlace(f), (f.properties || {}).name);
  });
  if (!got.length) await ask(async () => {
    const u = `${NOMINATIM}/search?format=jsonv2&addressdetails=1&limit=15&accept-language=ko&countrycodes=kr&bounded=1&viewbox=${box(0.0135, 0.0108)}&q=${encodeURIComponent('[shop=convenience]')}`;
    for (const r of await nominatimPace(() => fetchJSON(u, { timeout: 9000, signal }))) put(nominatimToPlace(r), r.name);
  });
  if (!ok) throw err || new Error('stores');
  _stores = [{ at: Date.now(), P, got }, ..._stores].slice(0, 6);
  return near(got);
}
