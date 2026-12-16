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
  mode: 'car',           // 기본 이동 방법: car 차량 · walk 도보 · transit 대중교통 · taxi 택시
  odsayKey: '',          // ODsay 대중교통 API 키 — 있으면 대중교통 길을 이 앱 안에서 찾는다(없으면 카카오맵·네이버 지도로 넘김)
  planFold: false,       // 경로 화면 위쪽 ‘경로 설정’ 칸을 접어 둠(지도를 넓게) — 마지막으로 둔 대로
  traffic: true,         // 실시간 교통 색깔(국가교통정보센터 타일 v4.8 · 경로 위 색 v4.9) — 지도 오른쪽 ‘교통’ 단추
  trafficEta: true,      // 도착 시간·가장 빠른 길에 실시간 교통 반영(v5.0, 차량 경로 — 앞 60km, 안내 중 30km씩)
};

const store = {
  settings: { ...DEFAULT_SETTINGS },
  home: null,            // {name, addr, lat, lon}
  work: null,
  favs: [],              // [{id, name, addr, lat, lon, ts}]
  recents: [],           // [{name, addr, lat, lon, ts, n}]
  trips: [],             // 실제 주행 기록(모의 주행 제외) {id, ts, end, pred, act, dist, rr, arrived, mode, dest, from, roads, len}
  froutes: [],           // 즐겨찾는 경로 [{id, name, memo, from, dest, track(polyline5), len, roads, mode, ts, n, tripId, keep, pri 우선 경로(v5.9)}]
  roads: {},             // 도로별·시간대별 실제 통행 속도 학습 {'도로명|시간대': {r, n, t}}
  view: null,            // 마지막 지도 위치 {c:[lon,lat], z}
  scache: [],            // 검색 결과 캐시 [[key, ts, results]]
  meta: {},              // 한 번만 하는 정리 작업 표시 {ko: 1 = 저장된 장소 한글화 완료}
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
  if (d.view && Array.isArray(d.view.c) && isFinite(d.view.z)) store.view = d.view;
  if (Array.isArray(d.scache)) store.scache = d.scache.slice(-40);
  store.meta = d.meta && typeof d.meta === 'object' ? { ...d.meta } : {};
  return true;
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) applyData(JSON.parse(raw));
  } catch (e) { /* 저장소를 쓸 수 없는 환경: 기본값으로 동작 */ }
}

let _saveT = 0;
function saveStore(now) {
  clearTimeout(_saveT);
  const run = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* 무시 */ } };
  if (now) run(); else _saveT = setTimeout(run, 250);
}

function exportData() {
  const { scache, ...rest } = store;
  return JSON.stringify({ app: 'gilnavi', ver: 1, at: new Date().toISOString(), ...rest, tracks: { ...tracksDb() } }, null, 1);
}

// ── 주행 기록의 지나간 길(따로 저장: 자주 저장하는 기본 자료를 가볍게) ──
// { 기록 id: polyline(정밀도 5, 약 1 m) } — 최근 TRACK_MAX 건만 둔다. 즐겨찾는 경로는 자기 길을 따로 갖고 있다.
const TRACK_KEY = 'gilnavi.tracks.v1';
const TRACK_MAX = 80;
let _tracks = null;
function tracksDb() {
  if (!_tracks) {
    try { const v = JSON.parse(localStorage.getItem(TRACK_KEY) || '{}'); _tracks = v && typeof v === 'object' ? v : {}; } catch (e) { _tracks = {}; }
  }
  return _tracks;
}
function saveTracks() { try { localStorage.setItem(TRACK_KEY, JSON.stringify(tracksDb())); } catch (e) { /* 저장 공간 부족 등: 길 없이 기록만 */ } }
function setTracks(obj) {
  _tracks = {};
  if (obj && typeof obj === 'object') for (const k in obj) if (typeof obj[k] === 'string' && obj[k].length >= 4 && k.length < 40) _tracks[k] = obj[k];
  pruneTracks();
}
// 주행 기록에 없는 길은 지우고 최근 TRACK_MAX 건만
function pruneTracks(extraId) {
  const db = tracksDb();
  const live = store.trips.filter(t => t.id && db[t.id]).map(t => t.id).slice(-TRACK_MAX);
  const keep = new Set(live);
  if (extraId) keep.add(extraId);
  for (const k in db) if (!keep.has(k)) delete db[k];
  saveTracks();
}
function keepTrack(id, coords) { tracksDb()[id] = encodePolyline(coords, 5); pruneTracks(id); }
function hasTrack(t) { return !!(t && t.id && tracksDb()[t.id]); }
function tripTrack(t) {
  const s = t && t.id && tracksDb()[t.id];
  if (!s) return null;
  try { const c = decodePolyline(s, 5); return c.length >= 2 ? c : null; } catch (e) { return null; }
}
function dropTrack(id) { const db = tracksDb(); if (db[id]) { delete db[id]; saveTracks(); } }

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
  if (route.mode === 'walk') return { dur: route.duration, factors: null, learnedShare: 0 };   // 차량 기록은 도보에 쓰지 않는다
  const band = timeBand(ts);
  const g = etaFactor(ts).k;
  const scale = route.stepDur > 0 ? route.duration / route.stepDur : 1;
  let total = 0, learned = 0;
  const f = route.steps.map(s => {
    const rf = store.settings.etaLearn ? roadFactor(s.name, band) : null;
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
  const good = store.trips.filter(t => !t.sim && (t.mode || 'car') === 'car' && t.arrived && t.dist >= 2000 && t.pred > 120 && (t.rr || 0) <= 1)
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
    if (!t.dest || !t.arrived) continue;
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
