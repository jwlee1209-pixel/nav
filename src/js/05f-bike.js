// ───────────────────────── 자전거(v6.3) ─────────────────────────
// 경로 화면의 이동 방법 ‘자전거’(장소 카드의 ‘자전거’ 단추로도). 세 가지:
//  · dock  대여소 자전거(서울 따릉이·대전 타슈·세종 어울링 …): 가까운 대여소까지 걷기 → 도착지 곁 대여소까지 자전거 → 걷기
//  · ebike 전기자전거(스윙·지쿠·카카오 T 바이크): 자전거가 지금 어디 있는지는 회사들이 공개하지 않는다 — 길만 찾고, 자전거는 그 앱에서
//  · own   내 자전거
// 대여소 자료(이름·자리·남은 자전거):
//  · 키가 있으면 공공데이터포털 ‘전국 공영자전거 실시간 정보’(행정안전부 한국지역정보개발원, data.go.kr 15126639 — 11개 지자체).
//    https 이고 다른 사이트에서 부르는 것을 허용한다(2026-12-22 확인: 키 없이·틀린 키로 부른 답까지. 맞는 키의 답은 시험하지 못함)
//  · 키가 없으면 CityBikes(api.citybik.es) — 서울 따릉이는 2026-12-15 에 멈춰 자리만 쓰고, 대전·세종은 지금 숫자가 나온다.
//    공짜지만 앱에 출처와 주소를 적어야 하고(이용 조건), 한 시간에 300번까지
// 시각이 30분 넘게 지난 숫자는 버린다(‘몇 대 남았는지 모름’).
const BIKE_KMH = { dock: 14, ebike: 19, own: 16 };        // 평지를 달리는 빠르기(경로 서버가 언덕·교차로에서 더 늦춘다)
const BIKE_HILLS = { dock: 0.3, ebike: 0.8, own: 0.5 };   // 언덕을 얼마나 마다하지 않는가(0 피함 ~ 1 상관없음)
const BIKE_KIND_KO = { dock: '대여소', ebike: '전기자전거', own: '내 자전거' };
const RENT_S = 120, RETURN_S = 60;                         // 빌리는 데·반납하는 데 걸리는 시간(어림)
const DOCK_MAX_M = 1200;                                   // 걸어갈 만한 대여소(곧은 거리)
const DOCK_FRESH = 30 * 60e3;

// 출발지가 그 둘레(r km) 안이면 그 도시 대여소를 본다. code: 공공데이터포털 지자체 코드, cb: CityBikes 이름, app: 빌리는 앱
const BIKE_CITY = [
  { id: 'seoul', city: '서울', svc: '따릉이', lat: 37.5600, lon: 126.9900, r: 24, code: '1100000000', cb: 'seoul-bike', app: ['seoulbike', 'tmoneygo'] },
  { id: 'daejeon', city: '대전', svc: '타슈', lat: 36.3400, lon: 127.3900, r: 20, code: '3000000000', cb: 'tashu', app: ['tmoneygo'] },
  { id: 'sejong', city: '세종', svc: '어울링', lat: 36.5200, lon: 127.2700, r: 18, code: '3611000000', cb: 'eoulling-sejong', app: [] },
  { id: 'changwon', city: '창원', svc: '누비자', lat: 35.2200, lon: 128.6500, r: 26, code: '4812000000', cb: 'nubija-changwon', app: [] },
  { id: 'gwangju', city: '광주', svc: '타랑께', lat: 35.1600, lon: 126.8500, r: 16, code: '2900000000', cb: '', app: [] },
  { id: 'gongju', city: '공주', svc: '공영자전거', lat: 36.4500, lon: 127.1200, r: 12, code: '4415000000', cb: '', app: [] },
  { id: 'yeosu', city: '여수', svc: '공영자전거', lat: 34.7600, lon: 127.6700, r: 18, code: '4613000000', cb: '', app: [] },
  { id: 'suncheon', city: '순천', svc: '공영자전거', lat: 34.9500, lon: 127.4900, r: 14, code: '4615000000', cb: '', app: [] },
  { id: 'gyeongju', city: '경주', svc: '공영자전거', lat: 35.8400, lon: 129.2200, r: 16, code: '4713000000', cb: '', app: [] },
  { id: 'geochang', city: '거창', svc: '공영자전거', lat: 35.6900, lon: 127.9100, r: 10, code: '4888000000', cb: '', app: [] },
  { id: 'gijang', city: '부산 기장', svc: '공영자전거', lat: 35.2500, lon: 129.2200, r: 12, code: '2671000000', cb: '', app: [] },
];
// 그 자리에서 빌릴 수 있는 도시(가까운 것부터)
function bikeCitiesAt(p) {
  return BIKE_CITY.map(c => ({ c, k: hav([c.lon, c.lat], [+p.lon, +p.lat]) / (c.r * 1000) })).filter(x => x.k <= 1).sort((a, b) => a.k - b.k).map(x => x.c);
}

// ── 앱 ── (패키지 이름·앱 번호는 2026-12-22 구글 플레이·앱 스토어에서 확인)
// 따릉이·티머니GO·스윙·지쿠는 밖에서 앱을 바로 여는 주소를 공개하지 않는다 → 스토어의 그 앱 화면으로 보낸다(깔려 있으면 ‘열기’).
// 카카오 T 는 앱 주소(kakaot:// — 택시와 같은 것)가 있어 바로 열린다. 도착지는 어느 앱에도 넘길 수 없다
const BIKE_APPS = {
  seoulbike: { name: '따릉이', aos: 'com.dki.spb_android', ios: '1037272004', c: '#1FA45B' },
  tmoneygo: { name: '티머니GO', aos: 'kr.co.tmoney.tia', ios: '1483433931', c: '#2C6BED' },
  swing: { name: '스윙', aos: 'com.co.swing', ios: '1459344011', c: '#111111' },
  gcoo: { name: '지쿠', aos: 'io.gbike.gcooter', ios: '1501264071', c: '#2BD66F' },
  kakaot: { name: '카카오 T', aos: 'com.kakao.taxi', ios: '981110422', c: '#FFC43D', scheme: 'kakaot://bike' },
};
const EBIKE_APPS = ['swing', 'gcoo', 'kakaot'];
// a: { name, aos 패키지, ios 앱 번호, scheme 앱을 바로 여는 주소(있으면) }. 보조배터리 대여 앱(v6.4, 05g CHG_APPS)도 함께 쓴다
function appLinks(a) {
  const play = `https://play.google.com/store/apps/details?id=${a.aos}`;
  const m = a.scheme && a.scheme.match(/^([a-z]+):\/\/(.*)$/);
  return {
    name: a.name, direct: !!a.scheme, app: a.scheme || '', play, ios: `https://apps.apple.com/kr/app/id${a.ios}`,
    // 안드로이드: 바로 여는 주소가 있으면 앱(없으면 플레이 스토어), 없으면 플레이 스토어 앱의 그 앱 화면(스토어 앱이 없으면 웹)
    intent: m ? `intent://${m[2]}#Intent;scheme=${m[1]};package=${a.aos};end`
      : `intent://details?id=${a.aos}#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url=${encodeURIComponent(play)};end`,
  };
}
const bikeAppLinks = id => appLinks(BIKE_APPS[id]);

// ── 대여소 자료 ──
// 대여소 하나: { id, name, lat, lon, n 남은 자전거(모르면 null), k 받은 차례(그 자리만 다시 받을 때) }
const dockName = s => String(s || '').replace(/\s+/g, ' ').trim();
// 앞에 붙은 번호(‘1123. ○○역’)를 뺀 이름
const dockShort = s => dockName(s).replace(/^\d+\s*[.)]\s*/, '') || dockName(s);
function cleanDock(o) {
  const lat = +o.lat, lon = +o.lon;
  if (!(lat > 32 && lat < 40 && lon > 123 && lon < 133)) return null;       // 자리가 비었거나(0) 틀린 곳
  const n = o.n == null || o.n === '' || !isFinite(+o.n) ? null : Math.max(0, Math.round(+o.n));
  return { id: String(o.id || ''), name: dockName(o.name) || '대여소', lat, lon, n, k: o.k || 0 };
}
const bikeErr = (code, msg) => Object.assign(new Error('bike-' + code), { kind: 'api', code: String(code), api: String(msg || '') });
const BIKE_ERR_KO = {
  1: '자료를 주는 곳에 문제가 있습니다. 잠시 뒤 다시 해 보세요.',
  20: '이 자료를 쓰겠다고 신청하지 않은 키입니다. 공공데이터포털에서 ‘전국 공영자전거 실시간 정보’를 활용신청하세요.',
  21: '지금은 잠시 쓸 수 없는 키입니다.',
  22: '오늘 쓸 수 있는 횟수를 넘겼습니다. 내일 다시 됩니다.',
  30: '등록되지 않은 키입니다. 키를 다시 확인하세요. 방금 신청했다면 한두 시간 뒤에 될 수 있습니다.',
  31: '기한이 지난 키입니다. 공공데이터포털에서 기간을 늘리세요.',
};
function bikeErrText(e) {
  if (!e) return '';
  if (e.kind === 'api') return BIKE_ERR_KO[+e.code] || `자료를 받지 못했습니다(${e.code}${e.api ? ' · ' + e.api : ''}).`;
  if (e.kind === 'timeout') return '답이 너무 늦어 받지 못했습니다. 잠시 뒤 다시 해 보세요.';
  return typeof navigator !== 'undefined' && navigator.onLine === false ? '인터넷에 연결되어 있지 않습니다.' : '자료를 주는 곳에 연결하지 못했습니다. 잠시 뒤 다시 해 보세요.';
}
// 공공데이터포털의 답 한 쪽(JSON, 가끔 XML 로 오는 오류도) → { list, got 받은 줄 수, total 모두 몇 줄 }
function parseDocksOpen(text, base = 0) {
  const s = String(text || '').trim();
  let d = null;
  if (s[0] === '{' || s[0] === '[') { try { d = JSON.parse(s); } catch (e) { d = null; } }
  if (!d && s[0] === '<') {
    const tag = (x, k) => { const m = x.match(new RegExp(`<${k}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${k}>`)); return m ? m[1].trim() : ''; };
    if (tag(s, 'returnReasonCode')) throw bikeErr(tag(s, 'returnReasonCode'), tag(s, 'returnAuthMsg'));
    d = { header: { resultCode: tag(s, 'resultCode'), resultMsg: tag(s, 'resultMsg') }, body: { totalCount: tag(s, 'totalCount'),
      item: (s.match(/<item>[\s\S]*?<\/item>/g) || []).map(x => ({ rntstnId: tag(x, 'rntstnId'), rntstnNm: tag(x, 'rntstnNm'), lat: tag(x, 'lat'), lot: tag(x, 'lot'), bcyclTpkctNocs: tag(x, 'bcyclTpkctNocs') })) } };
  }
  if (!d) throw bikeErr('답', '알 수 없는 꼴');
  const g = d.OpenAPI_ServiceResponse && d.OpenAPI_ServiceResponse.cmmMsgHeader;
  if (g) throw bikeErr(g.returnReasonCode || '?', g.returnAuthMsg || g.errMsg);
  const r = d.response || d, hd = r.header || {}, bd = r.body || {};
  const code = String(hd.resultCode == null ? '' : hd.resultCode).replace(/^K/i, '');
  if (/^0?3$/.test(code)) return { list: [], got: 0, total: 0 };              // 자료 없음
  if (code && !/^0+$/.test(code)) throw bikeErr(+code || code, hd.resultMsg);
  let it = bd.item || (bd.items && (bd.items.item || bd.items)) || [];
  if (!Array.isArray(it)) it = it && typeof it === 'object' ? [it] : [];
  const list = it.map((x, i) => cleanDock({ id: x.rntstnId, name: x.rntstnNm, lat: x.lat, lon: x.lot == null ? x.lon : x.lot, n: x.bcyclTpkctNocs, k: base + i })).filter(Boolean);
  return { list, got: it.length, total: Math.max(+bd.totalCount || 0, it.length) };
}
// CityBikes 의 답 → { list, t 가장 새 시각, live 지금 숫자인가 }. 시각이 오래됐으면 남은 자전거 수는 버린다
function parseDocksCB(d, now = Date.now()) {
  const L = (d && d.network && d.network.stations) || [];
  const at = s => Date.parse(String(s || '').replace(/([+-]\d\d:?\d\d)Z$/, '$1')) || 0;
  const t = L.reduce((m, s) => Math.max(m, at(s.timestamp)), 0);
  const live = t > 0 && now - t < DOCK_FRESH;
  const list = L.map((s, i) => cleanDock({ id: (s.extra && s.extra.uid) || s.id, name: s.name, lat: s.latitude, lon: s.longitude, n: live ? s.free_bikes : null, k: i })).filter(Boolean);
  return { list, t, live };
}

const bikeKey = () => String((store.settings && store.settings.bikeKey) || '').trim();
const BIKE_OPEN = 'https://apis.data.go.kr/B551982/pbdo_v3/inf_101_00010002_v3';
// 키는 ‘Encoding’ 키(% 가 들어 있음)면 그대로, 아니면 주소에 맞게 바꿔 넣는다
const bikeOpenUrl = (code, key, page, rows) => `${BIKE_OPEN}?serviceKey=${/%[0-9a-f]{2}/i.test(key) ? key : encodeURIComponent(key)}&pageNo=${page}&numOfRows=${rows}&type=json&lcgvmnInstCd=${code}`;
async function bikeText(url, { signal, timeout = 15000 } = {}) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout), relay = () => ctl.abort();
  if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', relay); }
  try {
    const res = await fetch(url, { signal: ctl.signal });
    const text = await res.text();                         // 오류(401·403)도 까닭이 적힌 글로 온다
    if (!res.ok && !/^\s*[{<]/.test(text)) throw Object.assign(new Error('HTTP ' + res.status), { kind: 'http', status: res.status });
    return text;
  } catch (e) {
    if (e.kind) throw e;
    throw Object.assign(new Error('bike-net'), { kind: signal && signal.aborted ? 'aborted' : ctl.signal.aborted ? 'timeout' : 'network' });
  } finally { clearTimeout(timer); if (signal) signal.removeEventListener('abort', relay); }
}
// 그 도시 대여소 모두(쪽을 나눠 받는다). 한 번에 많이 못 받게 막혀 있으면 받은 만큼씩
async function fetchDocksOpen(city, key, { signal } = {}) {
  const ask = async (page, rows) => parseDocksOpen(await bikeText(bikeOpenUrl(city.code, key, page, rows), { signal }), (page - 1) * rows);
  let rows = 1000, first;
  try { first = await ask(1, rows); }
  catch (e) { if (e.kind !== 'api' || +e.code !== 10) throw e; rows = 100; first = await ask(1, rows); }    // 10: 잘못된 요청(한 번에 너무 많이)
  if (first.got && first.got < rows && first.got < first.total) rows = first.got;
  const pages = Math.min(60, Math.ceil(first.total / rows)), out = [first];
  for (let p = 2; p <= pages; p += 4) out.push(...await Promise.all([0, 1, 2, 3].filter(j => p + j <= pages).map(j => ask(p + j, rows))));
  return out.flatMap(x => x.list);
}
async function fetchDocksCB(city, { signal } = {}) {
  let d;
  try { d = JSON.parse(await bikeText(`https://api.citybik.es/v2/networks/${city.cb}`, { signal, timeout: 20000 })); }
  catch (e) { if (e.kind) throw e; throw bikeErr('답', '알 수 없는 꼴'); }
  return parseDocksCB(d);
}

// 도시마다 받아 둔 대여소: { list, at 받은 때, src 'open'|'cb', live, err 키로 받지 못한 까닭 }
// 지금 숫자는 1분, 자리만 아는 것은 하루 동안 다시 받지 않는다
const _docks = new Map();
const docksOld = D => Date.now() - D.at > (D.live ? 60e3 : 24 * 3600e3);
async function loadDocks(city, { signal, fresh = false } = {}) {
  const key = bikeKey(), had = _docks.get(city.id);
  if (had && had.key === key && !(fresh && had.live) && !docksOld(had)) return had;
  let D = null, err = null;
  if (key) {
    try { const list = await fetchDocksOpen(city, key, { signal }); if (list.length) D = { list, src: 'open', live: true }; else err = bikeErr(3, ''); }
    catch (e) { if (e.kind === 'aborted') throw e; err = e; }
  }
  if (!D && city.cb) {
    try { const r = await fetchDocksCB(city, { signal }); if (r.list.length) D = { list: r.list, src: 'cb', live: r.live, t: r.t }; }
    catch (e) { if (e.kind === 'aborted') throw e; err = err || e; }
  }
  if (!D) {
    if (had) return { ...had, live: false, list: had.list.map(x => ({ ...x, n: null })), err };      // 새로 받지 못하면 자리만이라도
    throw err || bikeErr(3, '');
  }
  Object.assign(D, { at: Date.now(), key, err });
  _docks.set(city.id, D);
  return D;
}
// 대여소 하나의 남은 자전거만 다시(걸어가는 동안). 공공데이터포털은 그 줄이 든 100줄만, CityBikes 는 모두 받는다. 모르면 null
async function dockCount(city, dock, { signal } = {}) {
  const D = _docks.get(city.id);
  if (!D || !D.live) return null;
  if (D.src === 'open') {
    const page = Math.floor((dock.k || 0) / 100) + 1;
    const r = parseDocksOpen(await bikeText(bikeOpenUrl(city.code, D.key, page, 100), { signal }), (page - 1) * 100);
    const x = r.list.find(q => q.id === dock.id);
    if (x) { const old = D.list.find(q => q.id === dock.id); if (old) old.n = x.n; return x.n; }
  }
  const N = await loadDocks(city, { signal, fresh: true });
  const y = N.live ? N.list.find(q => q.id === dock.id) : null;
  return y ? y.n : null;
}

// ── 어느 대여소에서 빌려 어디에 반납할까 ──
const ROAD_K = 1.3;                                         // 곧은 거리 → 실제 길(어림)
const walkSec = m => m * ROAD_K / (WALK_KMH / 3.6);
const rideSec = (m, kind = 'dock') => m * ROAD_K / (BIKE_KMH[kind] * 0.85 / 3.6);      // 교차로·신호에서 늦어지는 만큼
function nearDocks(list, p, max = DOCK_MAX_M, n = 10) {
  const P = [+p.lon, +p.lat];
  return list.map(x => ({ ...x, d: hav([x.lon, x.lat], P) })).filter(x => x.d <= max).sort((a, b) => a.d - b.d).slice(0, n);
}
// 거의 없는 대여소는 걸어가는 사이 떨어질 수 있다 → 그만큼 먼 셈으로
const fewPen = n => (n == null || n >= 3 ? 0 : n === 2 ? 45 : 120);
// o 출발지, d 도착지 → { from 출발지 곁 대여소들, to 도착지 곁, a 빌릴 곳, b 반납할 곳, t 어림 시간(초), why }
//  why: ''(됨) · 'from' 출발지 곁에 대여소 없음 · 'to' 도착지 곁에 없음 · 'empty' 곁의 대여소에 자전거가 하나도 없음 · 'same' 빌릴 곳과 반납할 곳이 같음(너무 가까움)
// keepA·keepB: 손으로 고른 대여소(그대로 둔다)
function planDocks(list, o, d, { keepA = null, keepB = null } = {}) {
  const from = nearDocks(list, o), to = nearDocks(list, d);
  const R = { from, to, a: null, b: null, t: 0, why: '' };
  if (!from.length) { R.why = 'from'; return R; }
  if (!to.length) { R.why = 'to'; return R; }
  const as = keepA ? from.filter(x => x.id === keepA) : from.filter(x => x.n !== 0), bs = keepB ? to.filter(x => x.id === keepB) : to;
  if (!as.length) { R.why = keepA ? 'from' : 'empty'; return R; }
  let best = null;
  for (const a of as) for (const b of bs) {
    if (a.id === b.id) continue;
    const ride = hav([a.lon, a.lat], [b.lon, b.lat]);
    const t = walkSec(a.d) + RENT_S + rideSec(ride) + RETURN_S + walkSec(b.d);
    const c = t + fewPen(a.n);
    if (!best || c < best.c) best = { a, b, t, c };
  }
  if (!best) { R.why = 'same'; return R; }
  Object.assign(R, { a: best.a, b: best.b, t: best.t });
  return R;
}
const bikeCosting = kind => ({ cycling_speed: BIKE_KMH[kind] || BIKE_KMH.own, use_hills: BIKE_HILLS[kind] == null ? 0.5 : BIKE_HILLS[kind] });
