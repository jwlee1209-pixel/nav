// ───────────────────────── 저장소(이 기기 브라우저) ─────────────────────────
const STORE_KEY = 'gilnavi.v1';

const DEFAULT_SETTINGS = {
  pref: 'fast',          // fast 추천 · short 최단거리 · free 무료도로 · nohwy 고속도로 회피
  engine: 'auto',        // auto · valhalla · osrm
  voice: true,
  voiceName: '',
  voiceRate: 1.05,
  verbosity: 'normal',   // brief 간단 · normal 보통 · detail 자세히
  theme: 'auto',         // auto 일출·일몰 · day · night
  headingUp: true,
  tilt: true,
  wakeLock: true,
  fuelEff: 12,           // km/L
  fuelPrice: 1650,       // 원/L
  showFuel: true,
  etaLearn: true,
  suggest: true,
  easyPrefer: true,      // 빠른 길이 기준 시간 이상 빠르지 않으면 운전하기 쉬운 길을 추천
  easyMin: 10,           // 기준 시간(분)
  camVoice: true,        // 단속 카메라 음성 안내
  camSignal: true,       // 신호 단속 카메라도 안내
  overWarn: true,        // 제한속도 초과 경고
  restVoice: true,       // 휴게소·졸음쉼터 음성 안내(고속도로)
  tollGuide: 'hipass',   // 요금소 안내: hipass 하이패스(파란색 유도선) · cash 일반 차로 · off 끄기
  laneGuide: true,       // 차선 안내(v5.3): 회전·출구 앞에서 쓸 차로를 그림과 음성으로(지도에 차로 자료가 있는 곳)
  fullscreen: true,      // 안내 중 전체 화면
  guideText: 'l',       // 안내 화면 글자 크기: m 보통(v3.5까지 크기) · l 크게 · xl 아주 크게
  vworldKey: '',         // 브이월드(국토교통부) 인증키 — 아파트·건물 이름, 도로명 주소 검색
  mode: 'car',           // 기본 이동 방법: car 차량 · walk 도보 · bike 자전거 · transit 대중교통 · taxi 택시
  odsayKey: '',          // ODsay 대중교통 API 키 — 있으면 대중교통 길을 이 앱 안에서 찾는다(없으면 카카오맵·네이버 지도로 넘김)
  planFold: false,       // 경로 화면 위쪽 ‘경로 설정’ 칸을 접어 둠(지도를 넓게) — 마지막으로 둔 대로
  traffic: true,         // 실시간 교통 색깔(국가교통정보센터 타일 v4.8 · 경로 위 색 v4.9) — 지도 오른쪽 ‘교통’ 단추
  trafficEta: true,      // 도착 시간·가장 빠른 길에 실시간 교통 반영(v5.0, 차량 경로 — 앞 60km, 안내 중 30km씩)
  autoBackup: 'off',     // 백업 파일 자동 저장(v6.2): off 끄기 · week 매주 · month 매달
  bikeKind: 'dock',      // 자전거(v6.3): dock 대여소 자전거(따릉이 등) · ebike 전기자전거 · own 내 자전거 — 마지막으로 고른 대로
  bikeKey: '',           // 공공데이터포털 인증키 — 있으면 대여소마다 남은 자전거 수를 받는다
  bikeApp: '',           // 대여소 자전거를 빌리는 앱(seoulbike·tmoneygo) — 마지막으로 연 것
  batWarn: true,         // 배터리(v6.4): 도착하기 전에 꺼질 것 같거나 20·10·5% 가 되면 알림
  batDim: 15,            // 안내 중 배터리가 이만큼(%) 남으면 절전 화면을 저절로(0 끄기)
  fuelKind: 'gas',       // 주유소 찾기(v6.8): gas 주유소 · lpg 가스충전소 — 마지막으로 고른 대로
};

const store = {
  settings: { ...DEFAULT_SETTINGS },
  home: null,            // {name, addr, lat, lon}
  work: null,
  favs: [],              // [{id, name, addr, lat, lon, ts}]
  recents: [],           // [{name, addr, lat, lon, ts, n}]
  trips: [],             // 최근 주행 기록 300건(모의 주행 제외) {id, ts, end, pred, act, dist, rr, arrived, mode, dest, from, roads, len, free ‘기록만’, cut 앱이 닫혀 끝남}
                         // — 모든 기록과 지나간 길은 보관함(ARCH, IndexedDB)
  froutes: [],           // 즐겨찾는 경로 [{id, name, memo, from, dest, track(polyline5), len, roads, mode, ts, n, tripId, keep, pri 우선 경로(v5.9)}]
  roads: {},             // 도로별·시간대별 실제 통행 속도 학습 {'도로명|시간대': {r, n, t}}
  view: null,            // 마지막 지도 위치 {c:[lon,lat], z}
  scache: [],            // 검색 결과 캐시 [[key, ts, results]]
  meta: {},              // 한 번만 하는 정리 작업 표시 {ko: 1 = 저장된 장소 한글화 완료}, 백업(v6.2) {bk: 마지막 저장 {t, n, mark}, bkNo: 1 = 자동 저장 권하기를 봄}
};

function placeKey(p) { return p ? `${(+p.lat).toFixed(4)},${(+p.lon).toFixed(4)}` : ''; }

function cleanPlace(p) {
  if (!p || !isFinite(+p.lat) || !isFinite(+p.lon)) return null;
  const memo = String(p.memo || '').trim().slice(0, 120);
  return { id: p.id || uid(), name: String(p.name || '').slice(0, 80) || '이름 없는 장소', addr: String(p.addr || '').slice(0, 160), lat: +p.lat, lon: +p.lon, ts: +p.ts || Date.now(), ...(p.n ? { n: +p.n } : {}), ...(memo ? { memo } : {}) };
}

// 내 장소 찾기: 집·회사·이름·메모·주소에서, 띄어쓰기와 대소문자를 무시하고 낱말이 모두 들어 있으면 맞음
const squash = s => String(s || '').toLowerCase().replace(/\s+/g, '');
function matchPlace(p, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = squash([p.label, p.name, p.memo, p.addr].filter(Boolean).join(' '));
  return hay.includes(squash(q)) || words.every(w => hay.includes(w));
}
// 저장된 내 장소(집·회사·즐겨찾기) 가운데 같은 자리
function savedAt(p) {
  const k = placeKey(p);
  if (store.home && placeKey(store.home) === k) return { kind: 'home', place: store.home };
  if (store.work && placeKey(store.work) === k) return { kind: 'work', place: store.work };
  const f = store.favs.find(x => placeKey(x) === k);
  return f ? { kind: 'fav', place: f } : null;
}

function applyData(d) {
  if (!d || typeof d !== 'object') return false;
  if (d.settings && typeof d.settings === 'object') {
    for (const k in DEFAULT_SETTINGS) if (k in d.settings && typeof d.settings[k] === typeof DEFAULT_SETTINGS[k]) store.settings[k] = d.settings[k];
  }
  store.home = cleanPlace(d.home);
  store.work = cleanPlace(d.work);
  store.favs = (Array.isArray(d.favs) ? d.favs : []).map(cleanPlace).filter(Boolean).slice(0, 100);
  store.recents = (Array.isArray(d.recents) ? d.recents : []).map(cleanPlace).filter(Boolean).slice(0, 30);
  store.trips = (Array.isArray(d.trips) ? d.trips : []).filter(t => t && isFinite(t.ts) && isFinite(t.pred) && isFinite(t.act)).slice(-300);
  store.froutes = (Array.isArray(d.froutes) ? d.froutes : []).map(cleanRoute).filter(Boolean).slice(0, FROUTE_MAX);
  store.roads = {};
  if (d.roads && typeof d.roads === 'object') {
    for (const k in d.roads) { const v = d.roads[k]; if (v && isFinite(v.r) && isFinite(v.n) && k.length < 90) store.roads[k] = { r: +v.r, n: +v.n, t: +v.t || 0 }; }
  }
  store.view = d.view && Array.isArray(d.view.c) && isFinite(d.view.z) ? d.view : null;
  store.scache = Array.isArray(d.scache) ? d.scache.slice(-40) : [];      // 초기화·백업 불러오기 뒤에 예전에 찾아본 말이 남지 않게(v7.0)
  store.meta = d.meta && typeof d.meta === 'object' ? { ...d.meta } : {};
  return true;
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) applyData(JSON.parse(raw));
    _seen = raw; _base = JSON.stringify(store);
  } catch (e) { /* 저장소를 쓸 수 없는 환경: 기본값으로 동작 */ }
}

// ───────── 두 창(v7.0) ─────────
// 저장은 자료 전체를 한 번에 쓰므로, 앱을 두 창에 열어 두면 먼저 연 창이 제가 읽어 둔 옛 자료로 다른 창에서 넣은 즐겨찾기를 지웠다.
// 쓰기 전에(그리고 다른 창이 저장했다는 알림을 받으면) 그쪽에서 바뀐 것을 먼저 합친다. 잣대는 이 창이 마지막으로 읽거나 쓴 자료(_base):
// 한쪽만 바꾼 것은 바꾼 쪽, 둘 다 바꾼 것은 이 창 것, 목록은 양쪽에서 넣고 지운 것을 모두 살린다. 지도 위치·검색 캐시는 창마다 제 것
let _seen = null, _base = '{}';
const canonOf = v => (Array.isArray(v) ? v.map(canonOf) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { if (v[k] !== undefined) o[k] = canonOf(v[k]); return o; }, {}) : v);
const sameData = (a, b) => a === b || JSON.stringify(canonOf(a == null ? null : a)) === JSON.stringify(canonOf(b == null ? null : b));
function mergeList(mine, base, theirs, key, front) {
  const mapOf = l => new Map(l.map(x => [key(x), x])), M = mapOf(mine), B = mapOf(base), T = mapOf(theirs);
  // 이 창에서 바꾼 것이 없으면 그쪽 목록 그대로(차례도). 내용이 같은 것은 쓰던 것을 그대로 쓴다(열려 있는 화면이 붙들고 있을 수 있다)
  if (sameData(mine, base)) return theirs.map(x => { const m = M.get(key(x)); return m && sameData(m, x) ? m : x; });
  if (sameData(theirs, base)) return mine;
  const out = [];
  for (const x of mine) {
    const k = key(x), t = T.get(k), b = B.get(k), mineSame = b && sameData(x, b);
    if (mineSame && !t) continue;                          // 그쪽에서 지움
    out.push(mineSame && t && !sameData(t, b) ? t : x);    // 그쪽에서 고침
  }
  const add = theirs.filter(x => !B.has(key(x)) && !M.has(key(x)));       // 그쪽에서 넣음(이 창에서 지운 것은 B 에 있어 되살아나지 않는다)
  return front ? [...add, ...out] : [...out, ...add];
}
function mergeStore(b, t) {
  const pick = (mine, base, theirs) => (sameData(mine, base) ? theirs : mine);
  const bs = b.settings || {}, ts = t.settings || {}, arr = x => (Array.isArray(x) ? x : []);
  for (const k in DEFAULT_SETTINGS) if (k in ts && typeof ts[k] === typeof DEFAULT_SETTINGS[k]) store.settings[k] = pick(store.settings[k], k in bs ? bs[k] : DEFAULT_SETTINGS[k], ts[k]);
  for (const k of ['home', 'work']) if (!sameData(t[k], b[k])) store[k] = pick(store[k], b[k], cleanPlace(t[k]));
  const list = (k, clean, key, front) => mergeList(store[k], arr(b[k]), arr(t[k]).map(clean).filter(Boolean), key, front);
  store.favs = list('favs', cleanPlace, x => x.id, true).slice(0, 100);
  store.recents = list('recents', cleanPlace, placeKey, true).slice(0, 30);
  store.froutes = list('froutes', cleanRoute, x => x.id, true).slice(0, FROUTE_MAX);
  store.trips = list('trips', x => (okTrip(x) ? x : null), x => x.id || x.ts, false).sort((x, y) => x.ts - y.ts).slice(-300);
  for (const k of ['roads', 'meta']) {
    const B = b[k] || {}, T = t[k] || {}, M = store[k];
    for (const q of new Set([...Object.keys(B), ...Object.keys(T)])) if (sameData(M[q], B[q])) { if (q in T) M[q] = T[q]; else delete M[q]; }
  }
}
// 다른 창이 저장한 것이 있으면 합친다. 합쳤으면 true
function pullStore() {
  let raw = null, t, b;
  try { raw = localStorage.getItem(STORE_KEY); } catch (e) { return false; }
  if (!raw || raw === _seen) return false;
  try { t = JSON.parse(raw); b = JSON.parse(_base); } catch (e) { return false; }
  _seen = raw;
  if (!t || typeof t !== 'object') return false;
  mergeStore(b, t);
  _base = raw;
  archPull(b.trips || [], t.trips || []);
  return true;
}

let _saveT = 0;
// 저장할 자리가 없으면(v7.3 — 브라우저는 한 주소에 5 MB 쯤만 주고, 같은 주소의 다른 앱과 나눠 쓴다) 다시 받을 수 있는 것부터 비운다:
// 받아 둔 지하철 시간표·열차와 버스 시간·가까운 역, 찾아본 말
const SPARE_KEYS = ['gilnavi.subtt', 'gilnavi.ictt', 'gilnavi.hubs'];
function makeRoom() {
  for (const k of SPARE_KEYS) try { localStorage.removeItem(k); } catch (e) { /* 무시 */ }
  store.scache = [];
}
// over: 합치지 않고 이 창의 자료로 바꾼다(모두 초기화·백업 불러오기)
function saveStore(now, over = false) {
  clearTimeout(_saveT);
  const run = () => {
    let ok = false;
    try {
      if (!over) pullStore();
      let raw = JSON.stringify(store);
      try { localStorage.setItem(STORE_KEY, raw); }
      catch (e) { makeRoom(); raw = JSON.stringify(store); localStorage.setItem(STORE_KEY, raw); }
      _seen = _base = raw;
      ok = true;
    } catch (e) { /* 저장하지 못함: 아래에서 알린다. v7.2 까지는 말없이 넘어가, ‘넣었습니다’라고 한 즐겨찾기가 다시 열면 없었다 */ }
    if (typeof saveTrouble === 'function') saveTrouble(!ok);
  };
  if (now) run(); else _saveT = setTimeout(run, 250);
}
// ‘모두 초기화’에서 함께 지우는 것: 이어서 안내·달리는 중인 주행, 대중교통에서 받아 둔 역·시간표(어디를 찾아봤는지 남는다)
function wipeLocal() {
  try { for (const k of Object.keys(localStorage)) if (/^gilnavi\./.test(k) && k !== STORE_KEY) localStorage.removeItem(k); } catch (e) { /* 무시 */ }
}

// 백업 파일: 기본 저장 자료 + 보관함의 주행 기록 모두(기록 trips·지나간 길 tracks {id: polyline}).
// 예전 판으로 읽어도 기록은 최근 300건, 길은 그 가운데 최근 80건으로 줄어 그대로 읽힌다.
function exportData() {
  const { scache, ...rest } = store;
  const all = tripsAll(), tracks = {};
  for (const t of all) { const s = lineOf(t); if (s) tracks[t.id] = s; }
  return JSON.stringify({ app: 'gilnavi', ver: 1, at: new Date().toISOString(), ...rest, trips: all.map(tripRow), tracks }, null, 1);
}

// ───────── 주행 기록 보관함(v6.0) ─────────
// 지운 것 말고는 모든 주행과 지나간 길을 IndexedDB(gilnavi/trips)에 둔다. v5.9 까지는 localStorage(5 MB 남짓)에
// 기록 300건·지나간 길 80건만 두었다. 기본 저장 자료(store.trips)는 도착 시간 보정·추천에 쓰는 최근 300건 그대로.
// 보관함 한 건 = 기록 + line(지나간 길 polyline, 정밀도 5). 시작할 때 모두 읽어 둔다(한 해 수천 건이어도 몇 MB).
// IndexedDB 를 못 쓰는 브라우저에서는 예전처럼 localStorage 에 지나간 길 최근 TRACK_MAX 건.
const TRACK_KEY = 'gilnavi.tracks.v1';        // 예전 지나간 길(보관함으로 옮긴 뒤 지운다)
const TRACK_MAX = 80;
const ARCH = { ready: false, ok: false, db: null, list: [], byId: new Map(), wait: null, asked: false, gone: new Set(), wiped: false };
const tripRow = t => { const { line, ...r } = t; return r; };
function okTrip(t) { return !!(t && isFinite(t.ts) && isFinite(t.pred) && isFinite(t.act)); }
// 메모리 목록(출발 시각 차례)에 넣거나 바꾼다
function archMem(rec) {
  const old = ARCH.byId.get(rec.id);
  ARCH.byId.set(rec.id, rec);
  if (old) { const i = ARCH.list.indexOf(old); if (i >= 0) { ARCH.list[i] = rec; return rec; } }
  const L = ARCH.list;
  let i = L.length;
  while (i > 0 && L[i - 1].ts > rec.ts) i--;
  L.splice(i, 0, rec);
  return rec;
}
function idbReq(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function idbTx(mode, fn) {
  return new Promise((res, rej) => {
    const tx = ARCH.db.transaction('trips', mode);
    fn(tx.objectStore('trips'));
    tx.oncomplete = () => res(true);
    tx.onerror = tx.onabort = () => rej(tx.error || new Error('idb'));
  });
}
function archOpen() {
  return new Promise(res => {
    if (typeof indexedDB === 'undefined' || !indexedDB) { res(null); return; }
    let r;
    try { r = indexedDB.open('gilnavi', 1); } catch (e) { res(null); return; }
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('trips')) r.result.createObjectStore('trips', { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = r.onblocked = () => res(null);
  });
}
// 시작할 때 한 번: 보관함을 읽고, 기본 저장 자료의 기록과 예전 지나간 길을 옮긴다
function archLoad() {
  if (ARCH.wait) return ARCH.wait;
  ARCH.wait = (async () => {
    const db = await archOpen();
    if (db) {
      try {
        ARCH.db = db;
        const rows = await idbReq(db.transaction('trips', 'readonly').objectStore('trips').getAll());
        // 읽는 사이에 지운 것은 빼고(시작하자마자 지운 경우)
        if (!ARCH.wiped) for (const r of rows) if (r && r.id && okTrip(r) && !ARCH.byId.has(r.id) && !ARCH.gone.has(r.id)) archMem(r);
        ARCH.ok = true;
      } catch (e) { ARCH.db = null; ARCH.ok = false; }
    }
    const old = legacyTracks(), add = [];
    let ids = false;
    for (const t of store.trips) {
      if (!t.id) { t.id = uid(); ids = true; }
      if (ARCH.byId.has(t.id)) continue;
      add.push(archMem({ ...t, ...(old[t.id] ? { line: old[t.id] } : {}) }));
    }
    if (ids) saveStore(true);
    if (ARCH.ok) {
      try {
        if (add.length) await idbTx('readwrite', os => add.forEach(r => os.put(r)));
        localStorage.removeItem(TRACK_KEY);      // 옮겼으면 예전 칸은 비운다(5 MB 한도를 기본 자료에)
        _legacy = {};
        if (ARCH.list.length) archPersist();
      } catch (e) { /* 다음에 다시 옮긴다 */ }
    }
    ARCH.ready = true;
    return ARCH;
  })();
  return ARCH.wait;
}
// 기록이 쌓이면 브라우저가 공간이 모자랄 때 지우지 않게 ‘오래 보관’을 청한다(한 번)
function archPersist() {
  if (ARCH.asked) return;
  ARCH.asked = true;
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {}); } catch (e) { /* 없음 */ }
}
// 다른 창에서 끝나거나 지운 주행(v7.0)을 이 창의 목록에도. b·t: 앞서 알던 최근 기록과 그 창이 저장한 최근 기록
// (최근 300건만 견주므로, 오래되어 밀려난 것 — 그쪽 목록의 가장 이른 것보다 앞선 것 — 은 지운 것으로 보지 않는다)
function archPull(b, t) {
  if (!ARCH.ready) return;
  const T = new Set(t.map(x => x.id)), first = t.length ? t[0].ts : -Infinity;
  for (const x of b) {
    const r = x.id && !T.has(x.id) && x.ts > first ? ARCH.byId.get(x.id) : null;
    if (r) { ARCH.byId.delete(x.id); ARCH.list.splice(ARCH.list.indexOf(r), 1); }
  }
  for (const x of store.trips) {
    if (!x.id || ARCH.byId.has(x.id)) continue;
    archMem({ ...x });
    if (ARCH.ok) archFetch(x.id);
  }
}
// 다른 창이 끝낸 주행을 보관함에서 지나간 길까지 읽는다. 그 창이 아직 다 적지 못했으면 조금 뒤에 다시(v7.3 — 서른 번에 두 번쯤 길이 빠져 보였다)
function archFetch(id, left = 5) {
  idbReq(ARCH.db.transaction('trips', 'readonly').objectStore('trips').get(id)).then(r => {
    if (!ARCH.byId.has(id)) return;
    if (r && okTrip(r)) archMem(r); else if (left > 1) setTimeout(() => archFetch(id, left - 1), 400);
  }).catch(() => {});
}
function archWrite(fn) { archLoad().then(() => { if (ARCH.ok) idbTx('readwrite', fn).catch(() => {}); }); }
// 끝난 주행 한 건: 기본 저장 자료(최근 300) + 보관함(모두). coords 가 있으면 지나간 길도
function addTrip(t, coords) {
  if (!t.id) t.id = uid();
  // 같은 id 가 이미 있으면(다시 열 때 되살린 주행 등) 바꿔 넣는다
  store.trips = store.trips.filter(x => x.id !== t.id);
  store.trips.push(t);
  store.trips = store.trips.slice(-300);
  saveStore(true);
  const line = coords && coords.length >= 2 ? encodePolyline(coords, 5) : '';
  const rec = archMem({ ...t, ...(line ? { line } : {}) });
  // 보관함을 다 읽은 뒤에 쓴다(시작하자마자 끝난 주행도 옮기기와 겹치지 않게). 못 쓰면 예전처럼 localStorage 에
  archLoad().then(() => {
    if (ARCH.ok) { idbTx('readwrite', os => os.put(rec)).catch(() => {}); archPersist(); }
    else if (line) { legacyTracks()[t.id] = line; pruneLegacy(); }
  });
  return rec;
}
// 기록 고치기(출발지 이름을 늦게 알았을 때 등)
function archPatch(id, patch) {
  const r = ARCH.byId.get(id);
  if (r) { Object.assign(r, patch); if (ARCH.ok) archWrite(os => os.put(r)); }
  const t = store.trips.find(x => x.id === id);
  if (t) { Object.assign(t, patch); saveStore(); }
}
function archDel(id) {
  ARCH.gone.add(id);
  const r = ARCH.byId.get(id);
  if (r) { ARCH.byId.delete(id); const i = ARCH.list.indexOf(r); if (i >= 0) ARCH.list.splice(i, 1); }
  if (ARCH.ok) archWrite(os => os.delete(id));
  const old = legacyTracks();
  if (old[id]) { delete old[id]; saveLegacy(); }
}
function archClear() {
  if (!ARCH.ready) ARCH.wiped = true;
  ARCH.list = []; ARCH.byId.clear();
  if (ARCH.ok) archWrite(os => os.clear());
  _legacy = {}; saveLegacy();
}
// 백업 불러오기: 보관함을 백업 내용으로(기록 trips, 지나간 길 tracks {id: polyline})
function archReplace(trips, tracks) {
  archClear();
  const tk = tracks && typeof tracks === 'object' ? tracks : {};
  const recs = [];
  for (const t of Array.isArray(trips) ? trips : []) {
    if (!okTrip(t)) continue;
    const id = String(t.id || uid()).slice(0, 40);
    const line = typeof tk[t.id] === 'string' && tk[t.id].length >= 4 ? tk[t.id] : '';
    recs.push(archMem({ ...tripRow(t), id, ...(line ? { line } : {}) }));
  }
  const last = new Set(store.trips.map(x => x.id));
  if (ARCH.ok) archWrite(os => recs.forEach(r => os.put(r)));
  else { _legacy = {}; for (const r of recs) if (r.line && last.has(r.id)) _legacy[r.id] = r.line; pruneLegacy(); }
  return recs.length;
}
// 목록: 보관함을 읽었으면 그것(모두), 아직이면 기본 저장 자료(최근 300)
function tripsAll() { return ARCH.ready ? ARCH.list : store.trips; }
function tripById(id) { return (id && (ARCH.byId.get(id) || store.trips.find(t => t.id === id))) || null; }
function lineOf(t) {
  if (!t || !t.id) return '';
  const r = ARCH.byId.get(t.id);
  return (r && r.line) || legacyTracks()[t.id] || '';
}
function hasTrack(t) { return !!lineOf(t); }
function tripTrack(t) {
  const s = lineOf(t);
  if (!s) return null;
  try { const c = decodePolyline(s, 5); return c.length >= 2 ? c : null; } catch (e) { return null; }
}
// 예전 지나간 길(localStorage) — 옮기기 전, 또는 보관함을 못 쓸 때
let _legacy = null;
function legacyTracks() {
  if (!_legacy) {
    try { const v = JSON.parse(localStorage.getItem(TRACK_KEY) || '{}'); _legacy = v && typeof v === 'object' ? v : {}; } catch (e) { _legacy = {}; }
  }
  return _legacy;
}
function saveLegacy() { try { localStorage.setItem(TRACK_KEY, JSON.stringify(legacyTracks())); } catch (e) { /* 저장 공간 부족 등 */ } }
function pruneLegacy() {
  const db = legacyTracks();
  const keep = new Set(tripsAll().filter(t => t.id && db[t.id]).map(t => t.id).slice(-TRACK_MAX));
  for (const k in db) if (!keep.has(k)) delete db[k];
  saveLegacy();
}

// ───────── 달리는 중인 주행(v6.0) ─────────
// 안내 중(또는 ‘기록만’) 지나간 길을 20초마다 적어 둔다. 앱이 꺼지거나 닫혀 끝내지 못한 주행은
// 다음에 열 때 그때까지의 길로 기록한다(‘앱이 닫혀 끝남’). 다른 창에서 아직 달리는 중일 수 있어 45초 안에 적힌 것은 두고 본다.
const LIVE_KEY = 'gilnavi.live.v1';
function liveSave(o) { try { localStorage.setItem(LIVE_KEY, JSON.stringify({ ...o, stamp: Date.now() })); } catch (e) { /* 무시 */ } }
function liveClear() { try { localStorage.removeItem(LIVE_KEY); } catch (e) { /* 무시 */ } }
function liveLoad() { try { const v = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } }
// force: 지금 새 주행을 시작하려는 참이라 기다리지 않는다. 기록했으면 그 기록을 돌려준다
function recoverLive(force = false) {
  const L = liveLoad();
  if (!L) return null;
  if (!force && Date.now() - (+L.stamp || 0) < 45000) return null;
  liveClear();
  if (!L.id || !isFinite(L.ts) || !isFinite(L.last) || tripById(L.id)) return null;
  let pts = [];
  try { pts = L.line ? decodePolyline(L.line, 5) : []; } catch (e) { pts = []; }
  const len = Math.round(lineLen(pts));
  const act = Math.max(1, Math.round((L.last - L.ts) / 1000));
  if (len < 200 && act < 120) return null;             // 거의 달리지 않음
  const end = pts.length ? pts[pts.length - 1] : null;
  const dest = L.dest && isFinite(+L.dest.lat) ? L.dest : end ? { name: '', lat: end[1], lon: end[0] } : null;
  if (!dest) return null;
  const roads = Array.isArray(L.roads) ? [...new Set(L.roads.map(String))].slice(0, 8) : [];
  const t = { id: String(L.id).slice(0, 40), ts: +L.ts, end: +L.last, pred: +L.pred || act, act, dist: +L.dist0 || len, rr: +L.rr || 0, arrived: false, cut: true,
    mode: L.mode === 'walk' || L.mode === 'bike' ? L.mode : 'car', dest, ...(L.from ? { from: L.from } : {}), ...(roads.length ? { roads } : {}), len, ...(L.free ? { free: true } : {}) };
  return addTrip(t, len >= 200 ? pts : null);
}

// 즐겨찾는 경로 정리(백업에서 읽을 때도). 많아야 FROUTE_MAX 개(새로 넣으면 가장 오래된 것부터 밀려난다)
const FROUTE_MAX = 30;
function cleanRoute(r) {
  if (!r || typeof r.track !== 'string' || r.track.length < 4) return null;
  let pts;
  try { pts = decodePolyline(r.track, 5); } catch (e) { return null; }
  if (pts.length < 2 || pts.some(p => !isFinite(p[0]) || !isFinite(p[1]))) return null;
  const pl = (p, c) => (p && isFinite(+p.lat) && isFinite(+p.lon) ? { name: String(p.name || '').slice(0, 80), lat: +p.lat, lon: +p.lon } : { name: '', lat: c[1], lon: c[0] });
  const memo = String(r.memo || '').trim().slice(0, 120);
  // 꼭 지날 곳(v5.8): 경로 화면에서 지도를 눌러 넣었던 곳이 길 위 어디인지 [[경도, 위도]] — 따라갈 때 지나는 점으로 먼저 넣는다.
  // 많아야 8곳(공개 경로 서버의 한 요청 지점 한도 10곳에서 출발·도착을 뺀 수)
  const keep = (Array.isArray(r.keep) ? r.keep : [])
    .filter(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && isFinite(v)) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)
    .slice(0, 8).map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]);
  return {
    id: String(r.id || uid()).slice(0, 40), name: String(r.name || '').trim().slice(0, 40) || '즐겨찾는 경로', ...(memo ? { memo } : {}),
    from: pl(r.from, pts[0]), dest: pl(r.dest, pts[pts.length - 1]), track: r.track,
    len: isFinite(+r.len) && +r.len > 0 ? +r.len : Math.round(lineLen(pts)),
    roads: (Array.isArray(r.roads) ? r.roads : []).map(x => String(x).slice(0, 40)).slice(0, 8),
    mode: r.mode === 'walk' ? 'walk' : 'car', ts: +r.ts || Date.now(), n: +r.n || 0, ...(r.tripId ? { tripId: String(r.tripId).slice(0, 40) } : {}),
    ...(keep.length ? { keep } : {}),
    ...(r.pri === true ? { pri: true } : {}),
  };
}
const routeTrack = r => decodePolyline(r.track, 5);

function addRecent(p) {
  const c = cleanPlace(p);
  if (!c) return;
  const k = placeKey(c);
  const old = store.recents.find(r => placeKey(r) === k);
  store.recents = store.recents.filter(r => placeKey(r) !== k);
  c.n = (old && old.n || 0) + 1;
  store.recents.unshift(c);
  store.recents = store.recents.slice(0, 30);
  saveStore();
}

function isFav(p) { const k = placeKey(p); return store.favs.some(f => placeKey(f) === k); }
function toggleFav(p) {
  const k = placeKey(p);
  if (isFav(p)) store.favs = store.favs.filter(f => placeKey(f) !== k);
  else { const c = cleanPlace(p); if (c) store.favs.unshift(c); }
  saveStore();
  return isFav(p);
}

// ── 개인화 1: 내 주행 기록으로 도착 시간 보정 ──
// 시간대: 평일 출근(7–10시) · 평일 퇴근(17–20시) · 평일 기타 · 주말
function timeBand(ts) {
  const d = new Date(ts), dow = d.getDay(), hr = d.getHours() + d.getMinutes() / 60;
  if (hr >= 22 || hr < 6) return 'night';
  if (dow === 0 || dow === 6) return 'weekend';
  if (hr >= 7 && hr < 10) return 'am';
  if (hr >= 17 && hr < 20) return 'pm';
  return 'day';
}
const BAND_KO = { am: '평일 출근 시간', pm: '평일 퇴근 시간', day: '평일 낮', night: '밤(22~6시)', weekend: '주말' };

// ── 개인화 3: 도로별 최근 통행 속도(내가 실제로 달린 기록) ──
// 안내 중 한 구간(회전과 회전 사이)을 지날 때마다 '실제 걸린 시간 ÷ 경로 엔진 예상 시간'을 도로명·시간대별로 모은다.
// 최근 기록일수록 무게를 크게 둔다(지수 이동 평균). 다음에 그 도로를 지나는 경로의 시간을 이 비율로 고쳐 계산한다.
function learnRoad(name, band, ratio, ts = Date.now()) {
  if (!name || !isFinite(ratio)) return;
  ratio = clamp(ratio, 0.5, 5);
  const k = name + '|' + band;
  const old = store.roads[k];
  store.roads[k] = old ? { r: old.r * 0.7 + ratio * 0.3, n: old.n + 1, t: ts } : { r: ratio, n: 1, t: ts };
  const keys = Object.keys(store.roads);
  if (keys.length > 500) {       // 오래 안 쓴 도로부터 정리
    keys.sort((a, b) => store.roads[a].t - store.roads[b].t).slice(0, keys.length - 500).forEach(x => delete store.roads[x]);
  }
  saveStore();
}
function roadFactor(name, band) {
  const v = name && store.roads[name + '|' + band];
  return v && v.n >= 2 && Date.now() - v.t < 120 * 86400000 ? v.r : null;
}
// 경로 소요 시간을 내 기록으로 다시 계산: 배운 도로는 그 도로의 비율, 나머지는 전체 보정 계수
function personalize(route, ts = Date.now()) {
  if (route.mode === 'walk' || route.mode === 'bike') return { dur: route.duration, factors: null, learnedShare: 0 };   // 차량 기록은 도보·자전거에 쓰지 않는다
  const band = timeBand(ts);
  const g = etaFactor(ts).k;
  const scale = route.stepDur > 0 ? route.duration / route.stepDur : 1;
  let total = 0, learned = 0;
  const f = route.steps.map(s => {
    const rf = store.settings.etaLearn ? roadFactor(alongName(s), band) ?? (s.old ? roadFactor(s.old, band) : null) : null;   // old: 번호로만 배운 기록(v6.9 까지)
    const k = rf != null ? rf : g;
    const d = (s.dur || 0) * scale;
    total += d * k;
    if (rf != null) learned += d;
    return k;
  });
  const p = { dur: total || route.duration * g, factors: f, learnedShare: route.duration > 0 ? learned / route.duration : 0 };
  // 실시간 교통(v5.0): 받아 둔 경로 교통(route._tt, 11b-traffic.js)이 있으면 그 구간은 교통 속도로 — 곧 지날 곳은 지금 교통 그대로,
  // 먼 곳일수록 평소(위) 속도 쪽으로. base 는 교통 없이, tdelta 는 교통으로 늘어난(줄어든) 시간, tknown 은 교통을 안 거리(m)
  const tt = store.settings.trafficEta && route._tt && typeof ttTime === 'function' && ttUsable(route._tt) ? route._tt : null;
  if (tt && total > 0) {
    const x = ttTime(route, f, tt, 0);
    Object.assign(p, { dur: x.total, base: total, tdelta: x.total - x.base, tknown: x.known });
  }
  return p;
}

function median(a) {
  const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function etaFactor(ts = Date.now()) {
  if (!store.settings.etaLearn) return { k: 1, n: 0, band: null };
  const good = store.trips.filter(t => !t.sim && !t.free && (t.mode || 'car') === 'car' && t.arrived && t.dist >= 2000 && t.pred > 120 && (t.rr || 0) <= 1)
    .map(t => ({ r: t.act / t.pred, band: timeBand(t.ts) }))
    .filter(t => t.r > 0.6 && t.r < 3);
  const band = timeBand(ts);
  const inBand = good.filter(t => t.band === band).slice(-20);
  if (inBand.length >= 3) return { k: clamp(median(inBand.map(t => t.r)), 0.8, 2.5), n: inBand.length, band };
  const all = good.slice(-20);
  if (all.length >= 3) return { k: clamp(median(all.map(t => t.r)), 0.8, 2.5), n: all.length, band: null };
  return { k: 1, n: 0, band: null };
}

// ── 개인화 2: 요일·시간대가 비슷한 때 자주 간 곳 추천 ──
function suggestions(here, ts = Date.now()) {
  if (!store.settings.suggest) return [];
  const now = new Date(ts), hr = now.getHours() + now.getMinutes() / 60, wk = now.getDay() % 6 !== 0;
  const score = new Map();
  for (const t of store.trips) {
    if (!t.dest || !t.arrived || t.free) continue;
    const d = new Date(t.ts), th = d.getHours() + d.getMinutes() / 60, twk = d.getDay() % 6 !== 0;
    let dh = Math.abs(th - hr); dh = Math.min(dh, 24 - dh);
    const w = Math.exp(-(dh * dh) / (2 * 1.5 * 1.5)) * (twk === wk ? 1 : 0.3) * Math.exp(-(ts - t.ts) / (86400000 * 60));
    const k = placeKey(t.dest);
    const s = score.get(k) || { p: t.dest, s: 0, n: 0 };
    s.s += w; s.n++;
    score.set(k, s);
  }
  let list = [...score.values()].filter(x => x.s >= 1.2);
  if (here) list = list.filter(x => hav([here.lon, here.lat], [x.p.lon, x.p.lat]) > 500);
  list.sort((a, b) => b.s - a.s);
  const out = list.slice(0, 2).map(x => ({ ...x.p, why: '이 시간대에 자주 가는 곳' }));
  // 기록이 없을 때: 평일 아침엔 회사, 저녁엔 집
  if (!out.length && wk) {
    const far = p => p && (!here || hav([here.lon, here.lat], [p.lon, p.lat]) > 500);
    if (hr >= 6 && hr < 10 && far(store.work)) out.push({ ...store.work, why: '평일 아침' });
    if (hr >= 16 && hr < 22 && far(store.home)) out.push({ ...store.home, why: '평일 저녁' });
  }
  return out;
}
