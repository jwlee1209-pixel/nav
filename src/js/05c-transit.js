// ───────────────────────── 대중교통(v3.9) ─────────────────────────
// 두 가지로 쓴다.
//  1) 키 없이: 경로 화면의 ‘대중교통’에서 출발·도착을 카카오맵·네이버 지도로 넘긴다(그 앱에서 버스·지하철 길과 실시간 도착).
//  2) ODsay 대중교통 API 키를 설정에 넣으면 이 앱 안에서 찾는다: 버스·지하철 길(환승·요금·걸리는 시간)을 지도에 그리고,
//     안내 중에는 탈 곳까지 걷기 → 타기 → 내릴 곳(다음 정류장에서 내리세요) → 갈아타기 → 도착을 알려 준다.
//     키: lab.odsay.com 가입 → 애플리케이션 등록(플랫폼 Web, URI 에 이 앱 주소). 키는 이 기기에만 둔다(앱 코드·저장소에 넣지 않음).
//     요청: searchPubTransPathT(SX·SY 출발 경도·위도, EX·EY 도착, apiKey 는 URL 인코딩). 무료 체험은 하루 호출 수가 정해져 있어
//     같은 출발·도착은 10분 동안 다시 묻지 않고, 정렬(추천·빠른 순·환승 적은 순·덜 걷는 순)은 받은 결과를 이 앱에서 다시 늘어놓는다.
const ODSAY = 'https://api.odsay.com/v1/api/';
const odKey = () => String((store.settings && store.settings.odsayKey) || '').trim();
const TRANSIT_PREF_KO = { rec: '추천', time: '빠른 순', xfer: '환승 적은 순', walk: '덜 걷는 순' };

// 노선 색: 지하철은 노선 고유색(ODsay subwayCode), 버스는 서울 버스 색(간선 파랑·지선/마을 초록·순환 노랑·광역/직행/급행 빨강)
const SUBWAY_COLOR = {
  1: '#0052A4', 2: '#00A84D', 3: '#EF7C1C', 4: '#00A5DE', 5: '#996CAC', 6: '#CD7C2F', 7: '#747F00', 8: '#E6186C', 9: '#BDB092',
  21: '#7CA8D5', 22: '#ED8B00', 31: '#007448', 41: '#D93F5C', 42: '#00AA80', 43: '#FFB100', 51: '#009088',
  71: '#F06A00', 72: '#81BF48', 73: '#BB8C00', 74: '#217DCB', 78: '#0054A6', 79: '#8652A1',
  100: '#F5A200', 101: '#0090D2', 102: '#FFB100', 104: '#77C4A3', 107: '#56AD2D', 108: '#0C8E72', 109: '#D4003B', 110: '#FDA600',
  112: '#003DA5', 113: '#B7C452', 114: '#8FC31F', 115: '#A17E46', 116: '#F5A200', 117: '#6789CA',
};
const BUS_COLOR = { 11: '#3D5BAB', 12: '#3A9E2C', 3: '#3A9E2C', 13: '#D99A00', 14: '#E60012', 4: '#E60012', 15: '#E60012', 26: '#E60012', 5: '#0090D2', 6: '#8C4FB0' };
const BUS_KIND_KO = { 1: '일반', 2: '좌석', 3: '마을', 4: '직행좌석', 5: '공항', 6: '간선급행', 10: '외곽', 11: '간선', 12: '지선', 13: '순환', 14: '광역', 15: '급행', 16: '관광', 20: '농어촌', 26: '급행간선' };
const TR_GRAY = '#5B6B7E';
// 탈것마다: 부르는 말, 정류장 뒤에 붙일 말, 남은 수의 단위, 모의 이동 빠르기(m/s)
const RIDE_KO = {
  bus: { what: '버스', stop: '정류장', unit: '정거장', v: 7.5 },
  subway: { what: '열차', stop: '역', unit: '개 역', v: 12 },
  train: { what: '열차', stop: '역', unit: '개 역', v: 22 },
  coach: { what: '버스', stop: '터미널', unit: '곳', v: 20 },
  other: { what: '탈것', stop: '', unit: '곳', v: 10 },
};
const TR_WALK_V = 1.25;        // 걷는 빠르기(m/s, 시속 4.5km) — 걷는 시간이 비어 있을 때
const rideKo = l => RIDE_KO[l.kind] || RIDE_KO.other;
const isRail = l => l.kind === 'subway' || l.kind === 'train';
// 지하철 노선 이름: ‘수도권 2호선’ → ‘2호선’(다른 도시는 ‘부산 1호선’처럼 도시 이름을 둔다), ‘수인.분당선’ → ‘수인분당선’
const lineShort = s => String(s || '').replace(/^수도권\s*/, '').replace(/\./g, '').trim();
// 정류장·역 이름: 역은 ‘역’을 붙여 부른다(‘강남’ → ‘강남역’)
const stName = (l, p) => { const n = String((p && p.name) || '').trim(); return isRail(l) && n && !/역$/.test(n) ? n + '역' : n; };

// ── 카카오맵·네이버 지도로 넘기기 ──
// 카카오맵: 웹 주소(link/by/traffic)·앱 주소(kakaomap://route by=PUBLICTRANSIT) — 안드로이드는 intent(앱이 없으면 웹 주소로)
// 네이버 지도: 앱 주소(nmap://route/public, appname 은 이 앱 주소) — 안드로이드는 intent(앱이 없으면 플레이 스토어)
function transitLinks(o, d, appUrl = 'https://jwlee1209-pixel.github.io/nav/') {
  const nm = p => String((p && (p.label || p.name)) || '').replace(/[,/]/g, ' ').replace(/\s+/g, ' ').trim() || '지점';
  const c = v => (+v).toFixed(6);
  const kakaoWeb = `https://map.kakao.com/link/by/traffic/${encodeURIComponent(nm(o))},${c(o.lat)},${c(o.lon)}/${encodeURIComponent(nm(d))},${c(d.lat)},${c(d.lon)}`;
  const kakaoApp = `kakaomap://route?sp=${c(o.lat)},${c(o.lon)}&ep=${c(d.lat)},${c(d.lon)}&by=PUBLICTRANSIT`;
  const q = `slat=${c(o.lat)}&slng=${c(o.lon)}&sname=${encodeURIComponent(nm(o))}&dlat=${c(d.lat)}&dlng=${c(d.lon)}&dname=${encodeURIComponent(nm(d))}&appname=${encodeURIComponent(appUrl)}`;
  return {
    kakaoWeb, kakaoApp,
    kakaoIntent: `intent://route?${kakaoApp.split('?')[1]}#Intent;scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url=${encodeURIComponent(kakaoWeb)};end`,
    naverApp: `nmap://route/public?${q}`,
    naverIntent: `intent://route/public?${q}#Intent;scheme=nmap;package=com.nhn.android.nmap;end`,
    naverStore: 'https://apps.apple.com/kr/app/id311867728',
  };
}

// ── ODsay 응답 읽기 ──
const odNum = v => { const n = +v; return isFinite(n) ? n : NaN; };
function odPt(name, x, y) {
  const lon = odNum(x), lat = odNum(y);
  return isFinite(lon) && isFinite(lat) && Math.abs(lat) > 1 && Math.abs(lon) > 1 ? { name: String(name || '').trim(), lat, lon } : null;
}
// 오류 응답: {error:{code,msg}} 또는 {error:[{code,message}]}
function odsayErr(j) {
  const e = Array.isArray(j && j.error) ? j.error[0] : (j && j.error);
  const code = String((e && e.code) != null ? e.code : ''), msg = String((e && (e.msg || e.message)) || '');
  if (code === '-98' || /700\s*m/i.test(msg)) return { kind: 'near', msg: '출발지와 도착지가 700m 안이라 대중교통 길이 없습니다. 걸어서 가 보세요.' };
  if (/api\s*key|apikey|인증|auth/i.test(msg)) return { kind: 'key', msg: 'ODsay 키를 확인하지 못했습니다. 설정 → 대중교통에서 키와 등록한 주소(URI)를 확인하세요.' };
  if (/limit|quota|초과|한도/i.test(msg)) return { kind: 'quota', msg: '오늘 쓸 수 있는 ODsay 호출 수를 다 썼습니다. 카카오맵·네이버 지도로 보세요.' };
  if (/정류장|정거장/.test(msg)) return { kind: 'none', msg: `${msg.replace(/[.\s]+$/, '')}. 출발·도착을 정류장 가까이로 옮기거나 카카오맵·네이버 지도로 보세요.` };
  if (code === '-99' || /검색\s*결과/.test(msg)) return { kind: 'none', msg: '대중교통 길을 찾지 못했습니다. 카카오맵·네이버 지도로 보세요.' };
  return { kind: 'other', msg: `대중교통 길을 찾지 못했습니다${msg ? `(${msg.replace(/[.\s]+$/, '')})` : ''}.` };
}

// 한 길(path) → { id, legs, time(초), fare(원), xfer(갈아타기), walkM, walkT, rides, coords, cum }
// legs: 걷기 { kind:'walk', time, dist, from, to, toRide(걸어가서 탈 구간, 마지막이면 null) }
//       타기 { kind:'bus'|'subway'|'train'|'coach'|'other', time, dist, from, to, stops[], n(정거장 수), lines[{name,color,sub}], way(방면), interval(배차 분), exitIn, exitOut }
function transitItin(p, o, d, idx) {
  const subs = Array.isArray(p && p.subPath) ? p.subPath : [];
  const legs = [];
  for (const s of subs) {
    const tt = +s.trafficType;
    const dist = Math.max(0, +s.distance || 0);
    if (tt === 3) { legs.push({ kind: 'walk', time: Math.max(0, +s.sectionTime || 0) * 60 || dist / TR_WALK_V, dist }); continue; }
    const kind = tt === 1 ? 'subway' : tt === 2 ? 'bus' : tt === 4 ? 'train' : tt === 5 || tt === 6 ? 'coach' : 'other';
    const from = odPt(s.startName, s.startX, s.startY), to = odPt(s.endName, s.endX, s.endY);
    if (!from || !to) return null;                  // 좌표가 없는 길은 쓰지 않는다
    const st = s.passStopList && Array.isArray(s.passStopList.stations) ? s.passStopList.stations.map(x => odPt(x.stationName, x.x, x.y)).filter(Boolean) : [];
    const stops = st.length >= 2 ? st : [from, to];
    const lanes = Array.isArray(s.lane) ? s.lane : [];
    let lines = kind === 'bus' ? lanes.map(l => ({ name: String(l.busNo || '').trim(), color: BUS_COLOR[+l.type] || '#2C7CC4', sub: BUS_KIND_KO[+l.type] || '' }))
      : kind === 'subway' ? lanes.map(l => ({ name: lineShort(l.name), color: SUBWAY_COLOR[+l.subwayCode] || TR_GRAY, sub: '' }))
      : lanes.map(l => ({ name: String(l.name || l.busNo || '').trim(), color: TR_GRAY, sub: '' }));
    lines = lines.filter(l => l.name);
    if (!lines.length) lines = [{ name: kind === 'subway' ? '지하철' : kind === 'bus' ? '버스' : '열차', color: TR_GRAY, sub: '' }];
    const leg = { kind, time: Math.max(0, +s.sectionTime || 0) * 60, dist, from, to, stops, n: Math.max(1, stops.length > 2 ? stops.length - 1 : (+s.stationCount || 1)), lines,
      way: String(s.way || '').trim(), interval: Math.max(0, +s.intervalTime || 0) };
    if (kind === 'subway') {     // 지하철 출입구: 걸어서 들어갈 곳·나올 곳
      const ein = odPt('', s.startExitX, s.startExitY), eout = odPt('', s.endExitX, s.endExitY);
      if (ein && s.startExitNo) leg.exitIn = { ...ein, no: String(s.startExitNo).trim() };
      if (eout && s.endExitNo) leg.exitOut = { ...eout, no: String(s.endExitNo).trim() };
    }
    if (!leg.time) leg.time = Math.max(60, dist / rideKo(leg).v);
    legs.push(leg);
  }
  const rides = legs.filter(l => l.kind !== 'walk');
  if (!rides.length) return null;
  // 처음·끝에 걷는 구간이 없으면 넣는다(출발지·도착지가 정류장에서 떨어져 있으면)
  if (legs[0].kind !== 'walk') legs.unshift({ kind: 'walk', time: 0, dist: 0 });
  if (legs[legs.length - 1].kind !== 'walk') legs.push({ kind: 'walk', time: 0, dist: 0 });
  // 걷는 구간의 양 끝: 앞 구간에서 내린 곳(지하철은 나오는 출구), 뒤 구간을 탈 곳(지하철은 들어가는 출구)
  legs.forEach((l, i) => {
    if (l.kind !== 'walk') return;
    const prev = legs.slice(0, i).reverse().find(x => x.kind !== 'walk'), next = legs.slice(i + 1).find(x => x.kind !== 'walk');
    l.from = prev ? (prev.exitOut ? { ...prev.exitOut, name: `${stName(prev, prev.to)} ${prev.exitOut.no}번 출구` } : prev.to) : { name: o.label || o.name || '출발', lat: o.lat, lon: o.lon };
    l.to = next ? (next.exitIn ? { ...next.exitIn, name: `${stName(next, next.from)} ${next.exitIn.no}번 출구` } : next.from) : { name: d.label || d.name || '도착', lat: d.lat, lon: d.lon };
    l.toRide = next || null;
    const straight = hav([l.from.lon, l.from.lat], [l.to.lon, l.to.lat]);
    if (!l.dist) l.dist = straight;
    if (!l.time) l.time = l.dist / TR_WALK_V;
  });
  // 거의 걷지 않는 구간(같은 역에서 갈아타기 등)은 뺀다. 마지막 구간(도착지까지)은 남긴다
  const kept = legs.filter((l, i) => l.kind !== 'walk' || i === legs.length - 1 || hav([l.from.lon, l.from.lat], [l.to.lon, l.to.lat]) > 15 || l.dist > 30);
  // 그리기·모의 이동용 한 줄: 걷는 곳은 곧은 선, 탄 곳은 정류장·역을 잇는 선
  const coords = [];
  const add = c => { const last = coords[coords.length - 1]; if (!last || hav(last, c) > 0.5) coords.push(c); };
  for (const l of kept) {
    let first = -1;
    for (const q of (l.kind === 'walk' ? [l.from, l.to] : l.stops)) { add([q.lon, q.lat]); if (first < 0) first = coords.length - 1; }
    l.i0 = first; l.i1 = coords.length - 1;
    if (l.kind !== 'walk') l.cum = cumDist(l.stops.map(q => [q.lon, q.lat]));
  }
  if (coords.length < 2) return null;
  const cum = cumDist(coords);
  kept.forEach(l => { l.d0 = cum[l.i0]; l.d1 = cum[l.i1]; });
  const info = p.info || {};
  const walks = kept.filter(l => l.kind === 'walk');
  const time = (+info.totalTime || 0) * 60 || kept.reduce((a, l) => a + l.time, 0);
  return {
    id: 'tr' + idx, rank: idx, legs: kept, rides: rides.length, xfer: rides.length - 1, time,
    fare: Math.max(0, +info.payment || 0), walkM: walks.reduce((a, l) => a + l.dist, 0), walkT: walks.reduce((a, l) => a + l.time, 0),
    dist: +info.totalDistance || cum[cum.length - 1], coords, cum,
  };
}
function parseTransit(j, o, d) {
  const paths = j && j.result && Array.isArray(j.result.path) ? j.result.path : [];
  return paths.map((p, i) => transitItin(p, o, d, i)).filter(Boolean);
}
// 정렬: 추천(ODsay 순서) · 빠른 순 · 환승 적은 순 · 덜 걷는 순
function sortTransit(list, pref) {
  const by = {
    time: (a, b) => a.time - b.time || a.xfer - b.xfer,
    xfer: (a, b) => a.xfer - b.xfer || a.time - b.time,
    walk: (a, b) => a.walkM - b.walkM || a.time - b.time,
  }[pref] || ((a, b) => a.rank - b.rank);
  return list.slice().sort(by);
}

// ODsay 로 찾기. 같은 출발·도착(약 10m 안)은 10분 동안 다시 묻지 않는다
const _trCache = new Map();
async function findTransit(o, d, { signal } = {}) {
  const key = odKey();
  if (!key) throw Object.assign(new Error('no-key'), { kind: 'key', msg: '설정 → 대중교통에 ODsay 키를 넣으세요.' });
  const ck = [o.lon, o.lat, d.lon, d.lat].map(v => (+v).toFixed(4)).join(',') + '|' + key.slice(-6);
  const hit = _trCache.get(ck);
  if (hit && Date.now() - hit.t < 600000) return hit.v;
  const url = `${ODSAY}searchPubTransPathT?lang=0&SX=${(+o.lon).toFixed(6)}&SY=${(+o.lat).toFixed(6)}&EX=${(+d.lon).toFixed(6)}&EY=${(+d.lat).toFixed(6)}&apiKey=${encodeURIComponent(key)}`;
  let j;
  try { j = await fetchJSON(url, { timeout: 15000, signal }); }
  catch (e) {
    if (signal && signal.aborted) throw e;
    if (e.data && e.data.error) throw Object.assign(new Error('odsay'), odsayErr(e.data));
    throw Object.assign(new Error('net'), { kind: 'net', msg: 'ODsay 서버에 연결하지 못했습니다. 인터넷 연결과 설정 → 대중교통의 키·등록 주소를 확인하세요.' });
  }
  if (j && j.error) throw Object.assign(new Error('odsay'), odsayErr(j));
  const list = parseTransit(j, o, d);
  if (!list.length) throw Object.assign(new Error('none'), { kind: 'none', msg: '대중교통 길을 찾지 못했습니다. 카카오맵·네이버 지도로 보세요.' });
  _trCache.set(ck, { t: Date.now(), v: list });
  if (_trCache.size > 30) _trCache.delete(_trCache.keys().next().value);
  return list;
}

// ── 글·말 ──
const busNos = l => l.lines.map(x => x.name);
// ‘472번 버스’·‘472번이나 471번 버스’(말) / ‘472·471번’(글) / ‘2호선’
function rideName(l, speak = false) {
  if (l.kind === 'bus' || l.kind === 'coach') {
    const ns = busNos(l).slice(0, 3);
    return speak ? ns.map(x => x + '번').join('이나 ') + ' 버스' : ns.join('·') + '번';
  }
  return l.lines[0].name;
}
const wayText = l => (l.way ? `${l.way} 방면` : '');
// 걸어가서 탈 곳: ‘강남역 정류장’ 대신 정류장 이름 그대로 + ‘정류장’, 역은 출구까지
function walkTarget(l) {
  const nx = l.toRide;
  if (!nx) return '목적지';
  if (nx.exitIn) return `${stName(nx, nx.from)} ${nx.exitIn.no}번 출구`;
  return nx.kind === 'bus' ? `${nx.from.name} 정류장` : stName(nx, nx.from);
}
function walkSay(l, d) {
  if (!l.toRide) return `목적지까지 ${distWords(d)} 걸어가세요`;
  const nx = l.toRide;
  return `${walkTarget(l)}까지 ${distWords(d)} 걸어가세요. ${isRail(nx) ? `${rideName(nx)} ${wayText(nx)} 열차` : rideName(nx, true)}를 탑니다`.replace(/\s+/g, ' ');
}
function boardSay(l) {
  const k = rideKo(l);
  if (isRail(l)) return `${stName(l, l.from)}에서 ${rideName(l)} ${wayText(l)} ${k.what}를 타세요. ${l.n}${k.unit} 가서 ${stName(l, l.to)}에서 내립니다`.replace(/\s+/g, ' ');
  return `${l.from.name} ${k.stop}에서 ${rideName(l, true)}를 타세요. ${l.n}${k.unit} 가서 ${stName(l, l.to)}에서 내립니다`;
}
function nextStopSay(l) { return `다음 ${rideKo(l).stop === '정류장' ? '정류장' : '역'}, ${stName(l, l.to)}에서 내리세요`; }
function alightSay(l) { return `${stName(l, l.to)}입니다. 내리세요${l.exitOut ? `. ${l.exitOut.no}번 출구로 나가세요` : ''}`; }
// 경로 카드 한 줄: ‘도보 4분 → 472 → 2호선 → 도보 3분’ 대신 칩으로 그린다(12-ui). 여기서는 말로 읽을 요약
function transitSummary(it) {
  return it.legs.map(l => (l.kind === 'walk' ? `도보 ${Math.max(1, Math.round(l.time / 60))}분` : rideName(l))).join(' → ');
}

// ── 모의 이동·지도용 경로(한 줄): 걷는 곳은 걷는 빠르기, 탄 곳은 탈것 빠르기 ──
function transitRoute(it) {
  const legs = it.legs;
  return {
    id: it.id, mode: 'transit', coords: it.coords, cum: it.cum, steps: [], duration: it.time, distance: it.cum[it.cum.length - 1],
    speedAt(d) {
      const l = legs.find(x => d >= x.d0 - 0.5 && d < x.d1);
      return !l || l.kind === 'walk' ? 1.3 : rideKo(l).v;
    },
  };
}

// ── 안내: 걷기 → (기다려) 타기 → 타고 가기 → 내리기 → … → 도착 ──
// 위치(GPS)로 단계를 넘긴다. 탄 구간은 정류장·역을 잇는 선 위에서 얼마나 왔는지로 지난 정류장 수를 센다.
// 위치가 들어오지 않는 지하철 안에서는 탄 뒤 걸린 시간으로 몇 번째 역쯤인지 짐작해 ‘곧 내릴 역’을 한 번 알린다.
// 위치가 다음 구간 위에 있으면(놓친 단계) 그 구간으로 건너뛴다. ‘다음 단계’ 단추로 손으로 넘길 수도 있다(skip).
class TransitGuide {
  constructor(it, { speak = () => {}, now = () => Date.now() } = {}) {
    this.it = it; this.legs = it.legs; this.say = speak; this.now = now;
    this.k = 0; this.p = 0; this.pc = 0; this.boarded = false; this.arrived = false;
    this.said = new Set(); this.est = false; this.off = false;
    this.legT = now(); this.lastFix = null; this.lastFixT = 0;
    this.dWalk = null;
  }
  get leg() { return this.legs[this.k]; }
  once(key, txt, o) { if (this.said.has(key)) return; this.said.add(key); this.say(txt, o); }
  intro() {
    const l = this.leg;
    const dest = this.it.destName ? `${this.it.destName}까지 ` : '';
    this.once('intro', `${dest}대중교통 안내를 시작합니다. 약 ${fmtDur(this.it.time)} 걸립니다`);
    if (l.kind === 'walk') this.once('w' + this.k, walkSay(l, l.dist));
    else this.once('b' + this.k, boardSay(l));
  }
  // 다음 단계로(도착 판정·손으로 넘기기·놓친 단계 건너뛰기)
  advance(why = '') {
    const l = this.leg;
    if (l.kind !== 'walk' && why !== 'jump') this.once('a' + this.k, alightSay(l), { urgent: true });
    if (this.k >= this.legs.length - 1) { this.finish(); return; }
    this.k++; this.p = 0; this.pc = 0; this.boarded = false; this.est = false; this.off = false; this.dWalk = null; this.legT = this.now();
    const n = this.leg;
    if (n.kind === 'walk') {
      // 걸을 거리: 보통은 그 구간 거리(내린 곳에서 출발). 놓친 단계를 건너뛴 때만 지금 위치에서
      const d = why === 'jump' && this.lastFix ? hav([this.lastFix.lon, this.lastFix.lat], [n.to.lon, n.to.lat]) : n.dist;
      this.once('w' + this.k, walkSay(n, Math.max(d, 10)));
    } else this.once('b' + this.k, boardSay(n));
  }
  finish() {
    if (this.arrived) return;
    this.arrived = true;
    this.once('arrive', '목적지에 도착했습니다. 대중교통 안내를 마칩니다', { urgent: true });
  }
  // 손으로 넘기기: 걷는 중 → 다음(타기), 기다리는 중 → 탔음, 타고 가는 중 → 내림
  skip() {
    if (this.arrived) return this.view();
    const l = this.leg;
    if (l.kind !== 'walk' && !this.boarded) { this.boarded = true; this.legT = this.now(); return this.view(); }
    this.advance('skip');
    return this.view();
  }
  update(fix) {
    this.lastFix = fix; this.lastFixT = this.now(); this.est = false; this.off = false;
    if (this.arrived) return this.view();
    const me = [fix.lon, fix.lat], acc = clamp(fix.acc || 15, 5, 120);
    for (let guard = 0; guard < 6; guard++) {
      const l = this.leg;
      if (l.kind === 'walk') {
        const d = hav(me, [l.to.lon, l.to.lat]);
        this.dWalk = d;
        if (d <= clamp(acc + 12, 22, 50)) { this.advance('reach'); if (this.arrived) break; continue; }
        if (this.jumpAhead(me, fix, d)) continue;
        if (l.toRide && d < 130 && l.dist > 220) this.once('wn' + this.k, `곧 ${walkTarget(l)}입니다`);
        this.off = d > hav([l.from.lon, l.from.lat], [l.to.lon, l.to.lat]) + 400;
        break;
      }
      // 타는 구간: 정류장·역을 잇는 선 위에서 얼마나 왔나
      const pts = l.stops.map(q => [q.lon, q.lat]), n = pts.length - 1;
      const near = nearestOnLine(pts, me, Math.max(0, this.p - 1), n, l.cum);
      const tol = (isRail(l) ? 450 : 220) + acc;
      if (near.d > tol) { if (this.jumpAhead(me, fix, near.d)) continue; this.off = true; break; }
      const R = (isRail(l) ? 90 : 45) + clamp(acc, 5, 60);
      let q = this.p;
      while (q < n && near.along >= l.cum[q + 1] - R) q++;
      if (q > this.p) this.p = q;
      const seg = this.p < n ? (near.along - l.cum[this.p]) / Math.max(1, l.cum[this.p + 1] - l.cum[this.p]) : 0;
      this.pc = clamp(this.p + clamp(seg, 0, 0.95), this.pc, n);
      if (!this.boarded && (this.p >= 1 || near.along > Math.min(200, l.cum[1] * 0.5))) this.boarded = true;
      if (this.p >= n) { this.advance('reach'); continue; }
      if (this.boarded && n - this.p === 1) this.once('n' + this.k, nextStopSay(l), { urgent: true });
      break;
    }
    return this.view();
  }
  // 지금 구간을 벗어나 뒤 구간 위에 있으면 그리로 건너뛴다(내리거나 타는 것을 놓쳤거나 위치가 끊겼던 때).
  // 걷다가 버스 길 곁을 지나는 일은 흔하므로, 탄 구간으로는 걷는 빠르기보다 빠르거나 탈 곳을 한참(500m) 지났을 때만.
  // 걷는 구간으로는 탄 구간에서 벗어났을 때만(걷다가 다른 걷는 구간으로는 건너뛰지 않는다)
  jumpAhead(me, fix, dCur) {
    const cur = this.leg, fast = fix.speed != null && fix.speed > 3.5, acc = clamp(fix.acc || 15, 0, 80);
    for (let j = this.k + 1; j < this.legs.length; j++) {
      const l = this.legs[j];
      let ok = false;
      if (l.kind === 'walk') {
        if (cur.kind === 'walk' || fast) continue;
        const near = nearestOnLine([[l.from.lon, l.from.lat], [l.to.lon, l.to.lat]], me);
        ok = near.d <= 120 + acc && near.d < dCur * 0.5;
      } else {
        const near = nearestOnLine(l.stops.map(q => [q.lon, q.lat]), me, 0, l.stops.length - 1, l.cum);
        ok = near.d <= (isRail(l) ? 300 : 120) + acc && near.d < dCur * 0.5 && (fast || near.along > 500);
      }
      if (ok) { while (this.k < j && !this.arrived) this.advance('jump'); return !this.arrived; }
    }
    return false;
  }
  // 위치가 한동안(20초) 안 들어올 때 1초마다: 지하철 입구 곁에서 끊기면 역에 들어간 것으로,
  // 탄 구간이면 걸린 시간으로 몇 번째 역쯤인지 짐작한다(‘곧 ○○역입니다’는 한 번만)
  tick(now = this.now()) {
    const l = this.leg;
    if (this.arrived || now - (this.lastFixT || this.legT) < 20000) return null;
    if (l.kind === 'walk') {
      if (l.toRide && isRail(l.toRide) && this.dWalk != null && this.dWalk < 150) { this.advance('reach'); this.est = true; return this.view(now); }
      return null;
    }
    const n = l.stops.length - 1;
    const waitS = this.boarded ? 0 : Math.min(300, (l.interval || 6) * 30);      // 탔는지 모르면 배차 간격의 절반쯤 기다렸다고 본다
    const ran = (now - this.legT) / 1000 - waitS;
    if (ran <= 0) return null;
    this.boarded = true; this.est = true;
    const pe = clamp(ran / (l.time / Math.max(1, n)), this.pc, n - 0.5);
    this.pc = pe; this.p = Math.max(this.p, Math.floor(pe));
    if (n - pe <= 1.3) this.once('soon' + this.k, `곧 ${stName(l, l.to)}입니다. 내릴 준비를 하세요`, { urgent: true });
    return this.view(now);
  }
  // 화면에 그릴 것
  view(now = this.now()) {
    const l = this.leg, legs = this.legs;
    let rem = 0, remD = 0;
    for (let j = this.k + 1; j < legs.length; j++) { rem += legs[j].time; remD += legs[j].dist; }
    let left = 0, dist = 0, frac = 1;
    if (this.arrived) frac = 0;
    else if (l.kind === 'walk') {
      dist = this.dWalk != null ? this.dWalk : l.dist;
      frac = clamp(dist / Math.max(1, hav([l.from.lon, l.from.lat], [l.to.lon, l.to.lat])), 0, 1);
    } else {
      const n = l.stops.length - 1;
      left = Math.max(0, n - this.p);
      frac = this.boarded ? clamp((n - this.pc) / Math.max(1, n), 0, 1) : 1;
    }
    if (!this.arrived) { rem += l.time * frac; remD += l.dist * frac; }
    const phase = this.arrived ? 'arrived' : l.kind === 'walk' ? 'walk' : this.boarded ? 'ride' : 'wait';
    return { k: this.k, leg: l, phase, dist, left, next: legs[this.k + 1] || null, rem, remD, eta: now + rem * 1000, est: this.est, off: this.off, arrived: this.arrived };
  }
}
