// ───────────────────────── 대중교통(v3.9) ─────────────────────────
// 두 가지로 쓴다.
//  1) 키 없이: 경로 화면의 ‘대중교통’에서 출발·도착을 카카오맵·네이버 지도로 넘긴다(그 앱에서 버스·지하철 길과 실시간 도착).
//  2) ODsay 대중교통 API 키를 설정에 넣으면 이 앱 안에서 찾는다: 버스·지하철 길(환승·요금·걸리는 시간)을 지도에 그리고,
//     안내 중에는 탈 곳까지 걷기 → 타기 → 내릴 곳(다음 정류장에서 내리세요) → 나갈 출구·갈아타기 → 도착을 알려 준다(걷는 구간은 회전까지 — 12h).
//     키: lab.odsay.com 가입 → 애플리케이션 등록(플랫폼 Web, URI 에 이 앱 주소). 키는 이 기기에만 둔다(앱 코드·저장소에 넣지 않음).
//     요청: searchPubTransPathT(SX·SY 출발 경도·위도, EX·EY 도착, apiKey 는 URL 인코딩). 무료 체험은 하루 호출 수가 정해져 있어
//     같은 출발·도착은 10분 동안 다시 묻지 않고, 정렬(추천·빠른 순·환승 적은 순·덜 걷는 순)은 받은 결과를 이 앱에서 다시 늘어놓는다.
//  3) 먼 길(v4.7): ODsay 는 도시간 길(searchType 1 — pathType 11 열차·12 고속/시외버스·13 항공·20 복합)에 열차(4)·고속버스(5)·
//     시외버스(6)·항공(7) 구간만 준다. 출발지 → 출발역(터미널), 도착역(터미널) → 도착지는 도시내 길을 따로 물어야 한다(ODsay 안내).
//     그래서 앞의 INTER_PATHS 가지 길의 역·터미널마다 도시내 길을 한 번씩(같은 곳은 한 번, 700m 안이면 걸어서) 물어 가장 빠른 것을
//     앞뒤에 이어 붙인다. 못 찾으면 그 사이는 ‘이동’ 구간(far — 걸어가라고 하지 않고 지하철·버스·택시로 가라고 한다)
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
  train: { what: '열차', stop: '역', unit: '개 역', v: 30 },
  coach: { what: '버스', stop: '터미널', unit: '곳', v: 22 },
  air: { what: '비행기', stop: '공항', unit: '곳', v: 150 },
  other: { what: '탈것', stop: '', unit: '곳', v: 10 },
};
const TR_WALK_V = 1.25;        // 걷는 빠르기(m/s, 시속 4.5km) — 걷는 시간이 비어 있을 때
// 걷는 시간 어림(v7.4): ODsay 는 곧은 거리를 1.1m/s 로 걷는 시간을 준다. 실제 길은 건널목을 돌아가 더 걸린다 — 서울·성남의 정류장·출구 사이 36곳을
// 경로 서버로 재어 보니 곧은 거리 1m 에 1.25초(걷는 길이 곧은 거리의 1.5배쯤). 지하철은 출구와 타는 곳 사이를 오르내리는 1분을 더한다
const TR_WALK_S = 1.25, TR_STAIR_S = 60;
const TR_FAR_M = 2000;         // 먼 길에서 역·터미널까지 이보다 멀면(도시내 길을 못 찾았을 때) 걷기 대신 ‘이동’ 구간
const TR_FAR_V = 5;            // ‘이동’ 구간 어림 빠르기(m/s — 곧은 거리 ×1.3 을 지하철·버스로, 기다리는 5분 더)
const rideKo = l => RIDE_KO[l.kind] || RIDE_KO.other;
const isRail = l => l.kind === 'subway' || l.kind === 'train';
// 지하철 노선 이름: ‘수도권 2호선’ → ‘2호선’(다른 도시는 ‘부산 1호선’처럼 도시 이름을 둔다), ‘수인.분당선’ → ‘수인분당선’
const lineShort = s => String(s || '').replace(/^수도권\s*/, '').replace(/\./g, '').trim();
// 정류장·역 이름: 역은 ‘역’을 붙여 부른다(‘강남’ → ‘강남역’). 고속·시외버스는 ‘터미널’, 비행기는 ‘공항’을 붙인다
const stName = (l, p) => {
  const n = String((p && p.name) || '').trim();
  if (!n) return n;
  if (isRail(l)) return /역$/.test(n) ? n : n + '역';
  if (l.kind === 'coach') return /터미널/.test(n) ? n : n + ' 터미널';
  if (l.kind === 'air') return /공항/.test(n) ? n : n + '공항';
  return n;
};
// 도시간 구간(v4.7): 열차 종류(trainType)·고속버스·시외버스·항공. 노선 색은 열차 파랑(SRT 보라)·버스 갈색·항공 청록
const TRAIN_KO = { 1: 'KTX', 2: '새마을', 3: '무궁화', 4: '누리로', 5: '통근', 6: 'ITX', 7: 'ITX-청춘', 8: 'SRT' };
const isInterSub = s => { const tt = +(s && s.trafficType); return tt >= 4 && tt <= 7; };
const isInterPath = p => !!p && (+p.pathType >= 11 || (Array.isArray(p.subPath) && p.subPath.some(isInterSub)));
function interLine(s) {
  const tt = +s.trafficType;
  if (tt === 4) {
    const nm = TRAIN_KO[+s.trainType] || String(s.trainTypeName || s.trainClass || '').trim() || '열차';
    return { name: nm, color: /SRT/.test(nm) ? '#6A2C8E' : '#1B5BB0', sub: '' };
  }
  if (tt === 5) return { name: '고속버스', color: '#7B4A26', sub: '' };
  if (tt === 6) return { name: '시외버스', color: '#A3652D', sub: '' };
  return { name: '항공', color: '#0B7B9C', sub: '' };
}

// ── 갈아타기·기다리기(v7.4) ──
// ODsay 의 걸리는 시간은 타고 걷는 시간의 합이라 기다리는 시간과 지하철끼리 갈아타러 걷는 시간(늘 0분으로 준다)이 빠져 있다. 그대로 두면
// 여러 번 갈아타는 길이 실제보다 빨라 보인다 → 둘을 어림해 더하고, ‘추천’은 갈아타기 한 번을 XFER_MIN 분으로 쳐서 늘어놓는다
// (한 번 더 갈아타는 길은 5분 이상 빠를 때만 앞에 온다)
const XFER_MIN = 5;
// 기다리는 시간(초): 아무 때나 정류장에 닿으면 배차 간격의 절반쯤, 탈 수 있는 노선이 여럿이면 그만큼 덜(간격 ÷ (노선 수 + 1)).
// 배차를 모르면 지하철 6분·버스 12분 간격으로 본다. 처음 타는 것은 도착 시각을 보고 나설 수 있어 10분, 갈아타는 것은 30분까지. 도시간 열차·버스는 넣지 않는다
const GAP_DEF = { subway: 6, bus: 12 };
function waitGuess(l, first) {
  if (l.inter) return 0;
  return Math.min(first ? 600 : 1800, Math.round((l.interval || GAP_DEF[l.kind] || 10) * 60 / (Math.min(5, l.lines.length) + 1)));
}
// 환승역마다 갈아타는 거리(m): 서울교통공사_환승역거리 소요시간 정보(공공데이터포털 15044419, 2025-12-31 기준, 이용허락범위 제한 없음).
// ‘역 노선짝거리 …’ — 노선은 1~9호선 숫자, A 공항철도·K 경의중앙선·B 수인분당선·S 신분당선·C 경춘선·G GTX-A·U 우이신설선·L 신림선·P 김포골드라인·W 서해선
const XFER_M = '서울 14159 1A309 1K164 1G172 4A224 4K323 4G264|시청 12101|종로3가 13118 15312 35117|동대문 14194|동묘앞 1696|신설동 12159 1U129 2U273|청량리 1K165 1C203 1B180|을지로3가 23149|을지로4가 2577|동대문역사문화공원 2445 25234 45107|신당 26242|왕십리 2B99 2586 2K50 5K198 5B244|성수 2223|건대입구 2777|잠실 28190|종합운동장 2994|선릉 2B81|강남 2S214|교대 2375|사당 2474|신림 2L88|대림 27276|신도림 1281 2281|영등포구청 25110|당산 29105|합정 2682|홍대입구 2A355 2K305|충정로 25212|양재 3S93|연신내 36181 3G241 6G187|불광 36100|충무로 3417|약수 36130|옥수 3K155|신사 3S77|고속터미널 37169 39155 79314|도곡 3B78|수서 3B92 3G276|가락시장 3835|오금 3565|노원 47278|창동 1484|성신여대입구 4U7|이촌 4K78|삼각지 46155|동작 49245|총신대입구 47171|김포공항 5A122 59106 5P200 5W100|까치산 2517|신길 15242|여의도 5968|공덕 5673 5A275 5K214 6A265 6K152|청구 56104|군자 5775|천호 5835|강동 5519|올림픽공원 5993|신내 6C50|태릉입구 6746|석계 16125|보문 6U87|효창공원앞 6K110|디지털미디어시티 6K55 6A186|도봉산 1744|상봉 7K100 7C100|강남구청 7B125|논현 7S80|보라매 7L71|가산디지털단지 17110|온수 17102|석촌 8982|복정 8B16|모란 8B99';
const XFER_LN = [[/신분당/, 'S'], [/분당/, 'B'], [/공항철도/, 'A'], [/경의/, 'K'], [/경춘/, 'C'], [/GTX/i, 'G'], [/우이/, 'U'], [/신림/, 'L'], [/김포/, 'P'], [/서해/, 'W']];
let _xferM = null;
const xferKey = s => String(s || '').replace(/\([^)]*\)/g, '').replace(/[\s.·]/g, '').replace(/(.)역$/, '$1').replace(/^이수$/, '총신대입구');
function xferLine(name) {
  const n = lineShort(name).replace(/\(.*?\)/g, '').trim(), m = n.match(/^(\d)호선$/);
  return m ? m[1] : (XFER_LN.find(x => x[0].test(n)) || ['', ''])[1];
}
// 지하철 a 에서 내려 b 로 갈아타는 거리(m). 표에 없으면 두 노선의 역 자리가 떨어진 만큼으로 어림한다(같은 노선의 급행·일반은 바로 곁)
function xferDist(a, b) {
  if (!_xferM) _xferM = new Map(XFER_M.split('|').map(s => { const [st, ...v] = s.split(' '); return [st, Object.fromEntries(v.map(x => [x.slice(0, 2), +x.slice(2)]))]; }));
  const p = xferLine(a.lines[0].name), q = xferLine(b.lines[0].name), row = _xferM.get(xferKey(a.to.name));
  if (p && q && row && row[[p, q].sort().join('')]) return row[[p, q].sort().join('')];
  if (p && p === q) return 0;
  return Math.round(clamp(60 + hav([a.to.lon, a.to.lat], [b.from.lon, b.from.lat]) * 0.5, 60, 300));
}
const xferSec = m => 40 + m;      // 1.2m/s 로 걷고 계단·붐빔을 더한 어림: 75m 2분, 190m 4분, 312m 6분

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
// 이름의 마침표는 쉼표·가운뎃점 자리다(‘모란역6.7번출구’, ‘강남역1번출구.역삼세무서’) → 가운뎃점으로(v7.4)
function odPt(name, x, y) {
  const lon = odNum(x), lat = odNum(y);
  return isFinite(lon) && isFinite(lat) && Math.abs(lat) > 1 && Math.abs(lon) > 1 ? { name: String(name || '').trim().replace(/(\S)\.(?=\S)/g, '$1·'), lat, lon } : null;
}
// 버스 번호: ‘8146(평일운행)’ → { name: '8146', note: '평일운행' }(‘8146(평일운행)번’이라고 읽지 않게, v7.4)
function busNo(s) {
  const t = String(s || '').trim(), m = t.match(/^(.+?)\s*\(([^()]*)\)$/);
  return m ? { name: m[1], note: m[2] } : { name: t };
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

// 한 길(path) → { id, legs, time(초 — 기다리기·갈아타기 어림까지), fare(원), xfer(갈아타기), walkM, walkT, rides, coords, cum }
// legs: 걷기 { kind:'walk', time, dist(ODsay — 역은 한가운데에서 잰 거리), len(밖에서 걸을 거리), from, to, toRide(걸어가서 탈 구간, 마지막이면 null), exit(지하철에서 나올 출구), way(걷는 길 — 12h 가 받아 넣는다) }
//       타기 { kind:'bus'|'subway'|'train'|'coach'|'other', time, wait(기다리기, 지하철 환승이면 걷기까지), dist, from, to, stops[], n(정거장 수), lines[{name,color,sub}],
//              way(방면 — 다음 역), interval(배차 분), exitIn, exitOut, ars(정류장 번호), xfer({m,t} 같은 역 안에서 지하철로 갈아탐), door(빠른 환승 ‘3-2’), quick({door, esc} 빠른 하차 — 05j) }
//       도시간 구간(열차·고속·시외버스·항공)은 inter(정류장 목록 없이 출발·도착 두 곳), 이어 붙이지 못한 먼 걷기는 far(‘이동’)
const ll = q => [q.lon, q.lat];
// 구간 l 에서 p 번째 정류장을 지난 뒤 남은 정거장 수·다음에 설 곳(서지 않고 지나는 정류장은 빼고)
const stopsLeft = (l, p) => l.stops.reduce((a, q, i) => a + (i > p && !q.skip ? 1 : 0), 0);
const nextStop = (l, p) => l.stops.find((q, i) => i > p && !q.skip) || l.stops[l.stops.length - 1];
const exitNo = v => String(v == null ? '' : v).replace(/번.*$/, '').trim();
function transitItin(p, o, d, idx) {
  const subs = Array.isArray(p && p.subPath) ? p.subPath : [];
  const inter = !!(p && (p.inter || isInterPath(p)));
  const legs = [];
  for (const s of subs) {
    const tt = +s.trafficType;
    const dist = Math.max(0, +s.distance || 0);
    if (tt === 3) { legs.push({ kind: 'walk', time: Math.max(0, +s.sectionTime || 0) * 60 || dist / TR_WALK_V, dist }); continue; }
    const kind = tt === 1 ? 'subway' : tt === 2 ? 'bus' : tt === 4 ? 'train' : tt === 5 || tt === 6 ? 'coach' : tt === 7 ? 'air' : 'other';
    const from = odPt(s.startName, s.startX, s.startY), to = odPt(s.endName, s.endX, s.endY);
    if (!from || !to) return null;                  // 좌표가 없는 길은 쓰지 않는다
    // 급행·광역버스가 서지 않고 지나는 정류장(isNonStop)도 목록에 들어 있다: 길 모양에는 쓰고, 정거장 수·‘다음 정류장’에서는 뺀다(skip, v7.4)
    const st = s.passStopList && Array.isArray(s.passStopList.stations) ? s.passStopList.stations.map(x => { const q = odPt(x.stationName, x.x, x.y); if (q && x.isNonStop === 'Y') q.skip = true; return q; }).filter(Boolean) : [];
    const stops = st.length >= 2 ? st : [from, to];
    delete stops[0].skip; delete stops[stops.length - 1].skip;
    const lanes = Array.isArray(s.lane) ? s.lane : [];
    let lines = kind === 'bus' ? lanes.map(l => ({ ...busNo(l.busNo), color: BUS_COLOR[+l.type] || '#2C7CC4', sub: BUS_KIND_KO[+l.type] || '' }))
      : kind === 'subway' ? lanes.map(l => ({ name: lineShort(l.name), color: SUBWAY_COLOR[+l.subwayCode] || TR_GRAY, sub: '' }))
      : lanes.map(l => ({ name: String(l.name || l.busNo || '').trim(), color: TR_GRAY, sub: '' }));
    lines = lines.filter((l, i) => l.name && lines.findIndex(x => x.name === l.name) === i);
    if (isInterSub(s)) lines = [interLine(s)];
    if (!lines.length) lines = [{ name: kind === 'subway' ? '지하철' : kind === 'bus' ? '버스' : '열차', color: TR_GRAY, sub: '' }];
    const leg = { kind, time: Math.max(0, +s.sectionTime || 0) * 60, wait: 0, dist, from, to, stops, n: Math.max(1, stops.length > 2 ? stops.filter(q => !q.skip).length - 1 : (+s.stationCount || 1)), lines,
      way: String(s.way || '').trim(), interval: Math.max(0, +s.intervalTime || 0) };
    if (isInterSub(s)) { leg.inter = true; leg.n = 1; leg.way = ''; }
    // 방면(v7.4): ODsay 의 way 는 늘 내릴 역이다. 타는 곳 표지에 적힌 것은 다음 역이므로 다음 역(버스는 다음 정류장)으로 부른다 — 길 양쪽의 같은 이름 정류장도 이것으로 가린다
    if (st.length >= 2 && (kind === 'subway' || kind === 'bus')) leg.way = nextStop(leg, 0).name;
    if (kind === 'bus' && /[1-9]/.test(String(s.startArsID || ''))) leg.ars = String(s.startArsID).trim();
    if (kind === 'subway') {     // 지하철 출입구: 걸어서 들어갈 곳·나올 곳
      // (번호만 있고 자리가 없으면 역 자리로 — 번호는 알려 준다)
      const ein = odPt('', s.startExitX, s.startExitY) || { ...from, name: '' }, eout = odPt('', s.endExitX, s.endExitY) || { ...to, name: '' };
      if (exitNo(s.startExitNo)) leg.exitIn = { ...ein, no: exitNo(s.startExitNo) };
      if (exitNo(s.endExitNo)) leg.exitOut = { ...eout, no: exitNo(s.endExitNo) };
      if (/^\d+-\d+$/.test(String(s.door || '').trim())) leg.door = String(s.door).trim();
      else if (leg.exitOut && odPt('', s.endExitX, s.endExitY)) { const q = quickExit(leg, leg.exitOut); if (q) leg.quick = q; }      // 나갈 출구에 가까운 문(v7.5)
    }
    if (!leg.time) leg.time = Math.max(60, dist / rideKo(leg).v);
    legs.push(leg);
  }
  const rides = legs.filter(l => l.kind !== 'walk');
  if (!rides.length) return null;
  // 지하철에서 지하철로(v7.4): 출구로 나가지 않으면 역 안에서 갈아타는 것이다. 예전에는 두 노선의 역 자리가 떨어진 만큼을 걷는 구간으로 보아
  // ‘여의도역까지 20미터 걸어가세요’라고 했다 → 걷는 구간을 빼고, 갈아탈 지하철에 갈아타는 거리·시간(xfer)을 적는다
  const inStation = (a, b) => a.kind === 'subway' && b.kind === 'subway' && !a.exitOut && !b.exitIn && hav(ll(a.to), ll(b.from)) < 800;
  for (let i = legs.length - 2; i > 0; i--) if (legs[i].kind === 'walk' && legs[i - 1].kind !== 'walk' && legs[i + 1].kind !== 'walk' && inStation(legs[i - 1], legs[i + 1])) legs.splice(i, 1);
  // 탈것 사이에 걷는 구간이 없는데 내린 곳과 탈 곳이 떨어져 있으면(먼 길의 열차역 → 버스터미널 등) 걷는 구간을 넣는다
  for (let i = legs.length - 1; i > 0; i--) {
    const a = legs[i - 1], b = legs[i];
    if (a.kind === 'walk' || b.kind === 'walk') continue;
    if (inStation(a, b)) { const m = xferDist(a, b); b.xfer = { m, t: xferSec(m) }; } else if (hav(ll(a.to), ll(b.from)) > 50) legs.splice(i, 0, { kind: 'walk', time: 0, dist: 0 });
  }
  rides.forEach((l, i) => { l.wait = waitGuess(l, !i) + (l.xfer ? l.xfer.t : 0); });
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
    if (prev && prev.exitOut) l.exit = { ...prev.exitOut, st: stName(prev, prev.to) };
    const straight = hav(ll(l.from), ll(l.to));
    if (!l.dist) l.dist = straight;
    l.stair = TR_STAIR_S * ((l.exit ? 1 : 0) + (next && next.exitIn ? 1 : 0));
    l.time = Math.round(Math.max(l.time, straight * TR_WALK_S + l.stair));
    // 밖에서 걸을 거리: ODsay 는 출구가 아니라 역 한가운데에서 정류장까지를 준다(출구가 정류장 5m 곁인데 127m) → 출구가 있으면 출구에서 잰 거리로
    l.len = l.exit || (next && next.exitIn) ? straight * 1.2 : Math.max(l.dist, straight);
    // 먼 길에서 역·터미널까지 이어 붙이지 못한 먼 구간: 걷기 대신 ‘이동’(지하철·버스·택시로)
    if (straight > TR_FAR_M && ((prev && prev.inter) || (next && next.inter))) { l.far = true; l.len = l.dist = straight; l.time = straight * 1.3 / TR_FAR_V + 300; }
  });
  // 거의 걷지 않는 구간(같은 정류장에서 갈아타기 등)은 뺀다. 마지막 구간(도착지까지)과 지하철 출구로 나가야 하는 구간은 남긴다
  const kept = legs.filter((l, i) => l.kind !== 'walk' || i === legs.length - 1 || l.exit || hav(ll(l.from), ll(l.to)) > 15 || l.dist > 30);
  for (const l of kept) if (l.kind !== 'walk') l.cum = cumDist(l.stops.map(ll));
  const info = p.info || {};
  const walks = kept.filter(l => l.kind === 'walk' && !l.far);
  const it = layTransit({ id: 'tr' + idx, rank: idx, legs: kept, rides: rides.length, xfer: rides.length - 1, inter, far: kept.some(l => l.far),
    fare: Math.max(0, +info.payment || +info.totalPayment || 0), walkM: walks.reduce((a, l) => a + l.dist, 0), walkT: walks.reduce((a, l) => a + l.time, 0) });
  if (it.coords.length < 2) return null;
  it.time = transitTime(it);
  it.dist = (!inter && +info.totalDistance) || it.cum[it.cum.length - 1];
  return it;
}
// 걸리는 시간(초): 구간마다 걷기·기다리기·타기
const transitTime = it => it.legs.reduce((a, l) => a + l.time + (l.wait || 0), 0);
// 그리기·모의 이동용 한 줄: 걷는 곳은 걷는 길(받지 못했으면 곧은 선), 탄 곳은 정류장·역을 잇는 선
const legLine = l => (l.kind !== 'walk' ? l.stops.map(ll) : l.way ? [ll(l.at || l.from), ...l.way.coords, ll(l.to)] : [ll(l.from), ll(l.to)]);
function layTransit(it) {
  const coords = [];
  for (const l of it.legs) {
    let first = -1;
    for (const c of legLine(l)) { const last = coords[coords.length - 1]; if (!last || hav(last, c) > 0.5) coords.push(c); if (first < 0) first = coords.length - 1; }
    l.i0 = first; l.i1 = coords.length - 1;
  }
  const cum = cumDist(coords);
  for (const l of it.legs) { l.d0 = cum[l.i0]; l.d1 = cum[l.i1]; }
  return Object.assign(it, { coords, cum });
}
// 걷는 길을 받았을 때(v7.4): 구간에 넣고 거리를 고친다. 시간은 어림보다 2분 넘게 더 걸릴 때만(철길·강변도로를 돌아가는 곳) 고친다.
// 터무니없이 도는 길(지도에 계단·건널목이 빠진 곳)은 쓰지 않는다 → 곧은 점선 그대로. at: 걷다가 다시 찾은 길이면 그 자리
const wayOk = (a, b, r) => !!r && !!r.coords && r.coords.length > 1 && r.distance <= hav(ll(a), ll(b)) * 3.5 + 200;
function setWay(it, l, r, at = null) {
  if (!wayOk(at || l.from, l.to, r)) return false;
  l.way = r; l.len = r.distance; l.at = at;
  if (!at && r.duration + l.stair > l.time + 120) l.time = Math.round(r.duration + l.stair);
  layTransit(it);
  it.time = transitTime(it);
  return true;
}
// 안내할 때 쓸 사본(걷는 길을 다시 찾아 바꿔도 받아 둔 결과는 그대로)
function cloneTransit(it) {
  const m = new Map(it.legs.map(l => [l, { ...l }]));
  for (const l of m.values()) if (l.toRide) l.toRide = m.get(l.toRide) || l.toRide;
  return { ...it, legs: it.legs.map(l => m.get(l)) };
}
function parseTransit(j, o, d) {
  const paths = j && j.result && Array.isArray(j.result.path) ? j.result.path : [];
  return paths.map((p, i) => transitItin(p, o, d, i)).filter(Boolean);
}
// 정렬: 추천(걸리는 시간 + 갈아타기 한 번에 5분) · 빠른 순 · 환승 적은 순 · 덜 걷는 순. 화면에 보이는 분으로 견준다
const trMin = it => Math.max(1, Math.round(it.time / 60));
const trCost = it => trMin(it) + XFER_MIN * it.xfer;
function sortTransit(list, pref) {
  const by = {
    time: (a, b) => trMin(a) - trMin(b) || a.xfer - b.xfer || a.time - b.time,
    xfer: (a, b) => a.xfer - b.xfer || a.time - b.time,
    walk: (a, b) => a.walkM - b.walkM || a.time - b.time,
  }[pref] || ((a, b) => trCost(a) - trCost(b) || trMin(a) - trMin(b) || a.walkM - b.walkM || a.rank - b.rank);
  return list.slice().sort(by);
}
// ‘추천’이 가장 빠른 길이 아닌 까닭: ‘가장 빠른 길보다 3분 더 걸리지만 1번 덜 갈아탑니다’
function whyFirst(list, pref) {
  if ((pref && pref !== 'rec') || list.length < 2) return '';
  const a = list[0], q = list.reduce((m, x) => (trMin(x) < trMin(m) || (trMin(x) === trMin(m) && x.xfer < m.xfer) ? x : m), a);
  const more = trMin(a) - trMin(q), less = q.xfer - a.xfer;
  return more > 0 && less > 0 ? `가장 빠른 길보다 ${more}분 더 걸리지만 ${less}번 덜 갈아탑니다` : '';
}

// ODsay 로 찾기. 같은 출발·도착(약 10m 안)은 10분 동안 다시 묻지 않는다
const _trCache = new Map();
const _trCity = new Map();          // 먼 길의 역·터미널까지 도시내 길(10분)
const INTER_PATHS = 6;              // 먼 길은 앞의 6가지만(역·터미널마다 도시내 길을 한 번씩 더 묻는다)
async function odPathT(a, b, key, signal) {
  const url = `${ODSAY}searchPubTransPathT?lang=0&SX=${(+a.lon).toFixed(6)}&SY=${(+a.lat).toFixed(6)}&EX=${(+b.lon).toFixed(6)}&EY=${(+b.lat).toFixed(6)}&apiKey=${encodeURIComponent(key)}`;
  let j;
  try { j = await fetchJSON(url, { timeout: 15000, signal }); }
  catch (e) {
    if (signal && signal.aborted) throw e;
    if (e.data && e.data.error) throw Object.assign(new Error('odsay'), odsayErr(e.data));
    throw Object.assign(new Error('net'), { kind: 'net', msg: 'ODsay 서버에 연결하지 못했습니다. 인터넷 연결과 설정 → 대중교통의 키·등록 주소를 확인하세요.' });
  }
  if (j && j.error) throw Object.assign(new Error('odsay'), odsayErr(j));
  return j;
}
async function findTransit(o, d, { signal } = {}) {
  const key = odKey();
  if (!key) throw Object.assign(new Error('no-key'), { kind: 'key', msg: '설정 → 대중교통에 ODsay 키를 넣으세요.' });
  const ck = [o.lon, o.lat, d.lon, d.lat].map(v => (+v).toFixed(4)).join(',') + '|' + key.slice(-6);
  const hit = _trCache.get(ck);
  if (hit && Date.now() - hit.t < 600000) return hit.v;
  const j = await odPathT(o, d, key, signal);
  const paths = j && j.result && Array.isArray(j.result.path) ? j.result.path : [];
  const list = paths.some(isInterPath) ? await interTransit(paths, o, d, key, signal) : parseTransit(j, o, d);
  if (!list.length) throw Object.assign(new Error('none'), { kind: 'none', msg: '대중교통 길을 찾지 못했습니다. 카카오맵·네이버 지도로 보세요.' });
  _trCache.set(ck, { t: Date.now(), v: list });
  if (_trCache.size > 30) _trCache.delete(_trCache.keys().next().value);
  return list;
}
// 먼 길: 도시간 길 앞의 INTER_PATHS 가지에 출발지 → 출발역·도착역 → 도착지 도시내 길을 이어 붙인다
const ptKey = q => `${(+q.lon).toFixed(5)},${(+q.lat).toFixed(5)}`;
function interEnds(p) {
  const subs = (p.subPath || []).filter(isInterSub);
  if (!subs.length) return [null, null];
  const a = subs[0], b = subs[subs.length - 1];
  return [odPt(a.startName, a.startX, a.startY), odPt(b.endName, b.endX, b.endY)];
}
async function interTransit(paths, o, d, key, signal) {
  const rows = paths.map((p, i) => ({ p, i, inter: isInterPath(p) }));
  const use = rows.filter(r => !r.inter).concat(rows.filter(r => r.inter).slice(0, INTER_PATHS)).sort((x, y) => x.i - y.i);
  const jobs = new Map();
  for (const r of use) {
    if (!r.inter) continue;
    const [a, b] = r.ends = interEnds(r.p);
    if (a) jobs.set('a' + ptKey(a), [o, a]);
    if (b) jobs.set('b' + ptKey(b), [b, d]);
  }
  const got = new Map(), q = [...jobs];
  // 셋씩 함께 묻는다
  await Promise.all([0, 1, 2].map(async () => { for (let x = q.shift(); x; x = q.shift()) got.set(x[0], await cityLink(x[1][0], x[1][1], key, signal)); }));
  if (signal && signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
  return use.map(r => {
    if (!r.inter) return transitItin(r.p, o, d, r.i);
    const [a, b] = r.ends;
    return transitItin(splicePath(r.p, a && got.get('a' + ptKey(a)), b && got.get('b' + ptKey(b))), o, d, r.i);
  }).filter(Boolean);
}
// 역·터미널까지 도시내 길 하나: ‘추천’ 첫째와 같은 것(걸리는 시간 + 갈아타기 한 번에 5분, v7.4). 700m 안이면 { near }, 못 찾으면 { err }
async function cityLink(a, b, key, signal) {
  if (hav([a.lon, a.lat], [b.lon, b.lat]) < 700) return { near: true };
  const ck = [a.lon, a.lat, b.lon, b.lat].map(v => (+v).toFixed(4)).join(',') + '|' + key.slice(-6);
  const hit = _trCity.get(ck);
  if (hit && Date.now() - hit.t < 600000) return hit.v;
  let v;
  try {
    const j = await odPathT(a, b, key, signal);
    const ps = (j && j.result && Array.isArray(j.result.path) ? j.result.path : []).filter(p => !isInterPath(p) && Array.isArray(p.subPath) && p.subPath.length);
    const best = sortTransit(ps.map((p, i) => transitItin(p, a, b, i)).filter(Boolean), 'rec')[0];
    v = best ? { p: ps[best.rank] } : { err: 'none' };
  } catch (e) {
    if (signal && signal.aborted) throw e;
    v = e.kind === 'near' ? { near: true } : { err: e.kind || 'other' };
  }
  if (!v.err) {
    _trCity.set(ck, { t: Date.now(), v });
    if (_trCity.size > 60) _trCity.delete(_trCity.keys().next().value);
  }
  return v;
}
// 도시간 길 p 앞뒤에 도시내 길 A(출발지 → 출발역)·B(도착역 → 도착지)를 붙인 길(요금은 셋을 더한다)
function splicePath(p, A, B) {
  const pa = A && A.p, pb = B && B.p, inf = x => (x && x.info) || {};
  const ii = inf(p);
  return {
    pathType: p.pathType, inter: true,
    info: { payment: (+inf(pa).payment || 0) + (+ii.totalPayment || +ii.payment || 0) + (+inf(pb).payment || 0) },
    subPath: [...(pa ? pa.subPath : []), ...(p.subPath || []), ...(pb ? pb.subPath : [])],
  };
}

// ── 글·말 ──
// ‘472번 버스’·‘472번이나 471번 버스’(말) / ‘472·471번’(글, 넷부터는 ‘외 N’) / ‘2호선’
function rideName(l, speak = false) {
  if (l.kind === 'bus') {
    const L = l.lines.slice(0, 3);
    if (speak) return L.map(x => x.name + '번').join('이나 ') + ' 버스';
    return L.map(x => x.name).join('·') + '번' + (l.lines.length === 1 && L[0].note ? `(${L[0].note})` : '') + (l.lines.length > 3 ? ` 외 ${l.lines.length - 3}` : '');
  }
  return l.lines[0].name;
}
const wayText = l => (l.way ? `${l.way} 방면` : '');
// 정류장·역을 부르는 글: ‘가온시청앞 정류장’·‘강남역’
const stopText = (l, p) => (l.kind === 'bus' ? `${p.name} 정류장` : stName(l, p));
// 걸어가서 탈 곳: 정류장 이름 그대로 + ‘정류장’, 역은 출구까지
function walkTarget(l) {
  const nx = l.toRide;
  if (!nx) return '목적지';
  if (nx.exitIn) return `${stName(nx, nx.from)} ${nx.exitIn.no}번 출구`;
  return stopText(nx, nx.from);
}
// 탈 것을 부르는 말(말): ‘2호선 성수 방면 열차’·‘472번 버스’·‘KTX’·‘고속버스’
const rideSay = nx => (nx.inter ? rideName(nx) : isRail(nx) ? `${rideName(nx)} ${wayText(nx)} 열차` : rideName(nx, true)).replace(/\s+/g, ' ');
function walkSay(l, d) {
  const near = d < 30 && !l.far;      // 출구로 나오면 바로 앞이 정류장·목적지
  if (!l.toRide) return l.far ? `목적지까지 ${distWords(d)} 남았습니다. 대중교통이나 택시로 가세요` : near ? '목적지가 바로 앞입니다' : `목적지까지 ${distWords(d)} 걸어가세요`;
  const nx = l.toRide;
  // 이어 붙이지 못한 먼 구간: 걸어가라고 하지 않는다
  if (l.far) return `${walkTarget(l)}까지 ${distWords(d)} 떨어져 있습니다. 지하철·버스나 택시로 가세요. ${josa(rideSay(nx), '을/를')} 탑니다`;
  return `${near ? `바로 앞이 ${walkTarget(l)}입니다` : `${walkTarget(l)}까지 ${distWords(d)} 걸어가세요`}. ${josa(rideSay(nx), '을/를')} 탑니다`;
}
function boardSay(l, nx = null) {
  const k = rideKo(l);
  // 도시간: 중간 역은 모르므로 몇 역인지 대신 걸리는 시간
  if (l.inter) return `${stName(l, l.from)}에서 ${josa(rideName(l), '을/를')} 타세요. ${stName(l, l.to)}까지 약 ${fmtDur(l.time)} 갑니다`;
  // 내려서 할 일까지 미리(v7.4 — 지하에서는 내릴 때 말하지 못할 수 있다): ‘2개 역 가서 강남역에서 내려 6번 출구로 나가 146번 버스로 갈아탑니다’
  const then = thenSay(nx), go = `${l.n}${k.unit} 가서 ${stName(l, l.to)}에서 ${then ? '내려 ' + then : '내립니다'}`;
  const at = doorSay(l), tail = at ? `. ${at}` : '';                  // 어느 문에서 타면 좋은지(v7.5)
  if (l.xfer) return `${rideSay(l)}로 갈아타세요. ${go}${tail}`;      // 역 안에서 갈아타기(v7.4)
  if (isRail(l)) return `${stName(l, l.from)}에서 ${rideName(l)} ${wayText(l)} ${k.what}를 타세요. ${go}${tail}`.replace(/\s+/g, ' ');
  return `${stopText(l, l.from)}에서 ${rideName(l, true)}를 타세요. ${go}`;
}
// 내린 뒤 할 일(v7.4 — 내리기 전에 미리 알 수 있게): ‘6번 출구로 나가 472번 버스로 갈아탑니다’·‘5호선으로 갈아탑니다’·‘6번 출구로 나갑니다’. nx 는 바로 뒤 구간
function thenSay(nx) {
  const ride = !nx ? null : nx.kind === 'walk' ? nx.toRide : nx, no = nx && nx.exit ? nx.exit.no : '';
  const go = !ride ? '' : nx.far ? `${josa(rideName(ride, true), '을/를')} 타러 갑니다` : `${josa(rideName(ride, true), '으로/로')} 갈아탑니다`;
  return no ? (go ? `${no}번 출구로 나가 ${go}` : `${no}번 출구로 나갑니다`) : go;
}
const andSay = nx => { const s = thenSay(nx); return s ? '. ' + s : ''; };
function nextStopSay(l, nx) { return `다음 ${rideKo(l).stop === '정류장' ? '정류장' : '역'}, ${stName(l, l.to)}에서 내리세요${andSay(nx)}`; }
// 곧 내릴 역. guess: 위치가 아니라 걸린 시간으로 짐작한 것(지하철 안) — 안내 방송으로 확인하라고 한다
function soonSay(l, nx, guess) {
  const s = stName(l, l.to);
  return guess && !l.inter ? `곧 ${s}에 닿을 시간입니다. 안내 방송을 듣고 내리세요${andSay(nx)}` : `곧 ${s}입니다. 내릴 준비를 하세요${andSay(nx)}`;
}
function alightSay(l, nx) { return `${stName(l, l.to)}입니다. 내리세요${nx && nx.exit ? `. ${nx.exit.no}번 출구로 나가세요` : ''}`; }
// 경로 카드 한 줄: ‘도보 4분 → 472 → 2호선 → 도보 3분’ 대신 칩으로 그린다(12-ui). 여기서는 말로 읽을 요약
function transitSummary(it) {
  return it.legs.map(l => (l.kind === 'walk' ? `${l.far ? '이동' : '도보'} ${Math.max(1, Math.round(l.time / 60))}분` : rideName(l))).join(' → ');
}
// 가는 방법(v7.4 — 고른 길의 카드 아래, 안내 중 ‘앞으로 갈 길’): 할 일을 차례로 [{ k, no 나갈 출구, t 할 일, sub, l 구간 }]
// k: 'walk' 걷기 · 'far' 이동 · 'xfer' 역 안에서 갈아타기 · 'ride' 타기
function transitSteps(it, from = 0) {
  const out = [], min = s => `${Math.max(1, Math.round(s / 60))}분`;
  it.legs.slice(from).forEach(l => {
    if (l.kind === 'walk') {
      const tg = `${walkTarget(l)}${l.toRide && l.toRide.ars && !l.toRide.exitIn ? `(${l.toRide.ars})` : ''}`, to = `${tg}까지 ${fmtDistStr(l.len)}`;
      if (l.far) out.push({ k: 'far', no: '', t: `이동 약 ${min(l.time)}`, sub: `${to} — 지하철·버스나 택시로`, l });
      else if (l.exit && l.len < 30) out.push({ k: 'walk', no: l.exit.no, t: `${l.exit.no}번 출구로 나가기`, sub: `바로 앞 ${tg}`, l });
      else out.push({ k: 'walk', no: l.exit ? l.exit.no : '', t: l.exit ? `${l.exit.no}번 출구로 나가 걷기 ${min(l.time)}` : `걷기 ${min(l.time)}`, sub: to, l });
      return;
    }
    if (l.xfer) out.push({ k: 'xfer', no: '', t: `${josa(rideName(l), '으로/로')} 갈아타기`, sub: `${stName(l, l.from)} 안에서 걷기 약 ${min(l.xfer.t)}`, l });
    out.push({ k: 'ride', no: '', t: `${stName(l, l.from)} → ${stName(l, l.to)}`, l,
      sub: [l.kind === 'bus' && l.ars ? `정류장 ${l.ars}` : '', wayText(l), l.inter ? `약 ${fmtDur(l.time)}` : `${l.n}${rideKo(l).unit} ${min(l.time)}`, l.interval ? `배차 약 ${l.interval}분` : '', doorText(l)].filter(Boolean).join(' · ') });
  });
  return out;
}

// ── 모의 이동·지도용 경로(한 줄): 걷는 곳은 걷는 빠르기, 탄 곳은 탈것 빠르기 ──
function transitRoute(it) {
  const legs = it.legs;
  return {
    id: it.id, mode: 'transit', coords: it.coords, cum: it.cum, steps: [], duration: it.time, distance: it.cum[it.cum.length - 1],
    speedAt(d) {
      const l = legs.find(x => d >= x.d0 - 0.5 && d < x.d1);
      return !l ? 1.3 : l.kind === 'walk' ? (l.far ? TR_FAR_V : 1.3) : rideKo(l).v;
    },
  };
}

// ── 안내: 걷기 → (기다려) 타기 → 타고 가기 → 내리기 → … → 도착 ──
// 위치(GPS)로 단계를 넘긴다. 탄 구간은 정류장·역을 잇는 선 위에서 얼마나 왔는지로 지난 정류장 수를 센다.
// 위치가 다음 구간 위에 있으면(놓친 단계) 그 구간으로 건너뛴다. ‘다음 단계’ 단추로 손으로 넘길 수도 있다(skip).
// 지하철에서 내려 출구로 나가야 하는 구간(v7.4)은 두 걸음이다: ‘6번 출구로 나가기’(out 이 거짓) → 나온 것을 알면(isOut) 정류장·목적지까지 걷기.
// 위치가 들어오지 않는 지하철 안에서는 마지막으로 확실했던 곳(sure)에서 걸린 시간으로 짐작한다(tick): 몇 번째 역쯤인지, 닿을 시각이 지났으면 내려서
// 갈아탔는지·출구로 나가는 중인지까지(v7.4 — 예전에는 처음 탄 열차의 내릴 역에서 멈춰 있었다). 위치가 다시 잡히면 짐작한 것은 버리고 확실했던 곳에서 다시 본다.
// 도시간 구간(v4.7 — 열차·고속버스, 중간 역·실제 선로를 모른다)은 내릴 역까지 곧은 거리로: 출발역에서 800m 넘게 떠나거나
// 빠르게 움직이면 탄 것으로, 내릴 역 10km 앞에서 ‘곧 ○○역입니다’, 700m 안(또는 1.5km 안에서 멈추면)이면 내린 것으로.
// 곧은 선에서 벗어나도 ‘길에서 벗어남’으로 보지 않고, 앞 구간에서 이 구간으로 건너뛰지도 않는다
const POOR_ACC = 300;       // 이보다 흐린 위치(지하에서 기지국으로 어림한 것)는 없는 셈 친다
const EST_MS = 20000;       // 위치가 이만큼 안 들어오면 걸린 시간으로 짐작한다
const STAY_S = 60;          // 내릴 역에 닿을 시각에서 이만큼 지나면 내린 것으로 짐작한다(지하철)
const DOWN_S = 60;          // 역에 들어가 타는 곳까지 내려가는 시간(짐작할 때)
const TG_STATE = ['k', 'p', 'pc', 'boarded', 'out', 'legT', 'posT', 'dWalk', 'dLeft', 'dRide'];
// 역마다 닿는 시각(초): 걸리는 시간을 역 사이 거리와 서 있는 시간(35초)으로 나눈다. 몇 번째 역쯤(pc) ↔ 시각
function rideClock(l) {
  if (l.tc) return l.tc;
  const w = [0], v = rideKo(l).v;
  for (let i = 1; i < l.cum.length; i++) w.push(w[i - 1] + (l.stops[i].skip ? 0 : 35) + (l.cum[i] - l.cum[i - 1]) / v);
  const k = l.time / Math.max(1, w[w.length - 1]);
  return (l.tc = w.map(x => x * k));
}
const clockAt = (tc, pc) => { const i = clamp(Math.floor(pc), 0, tc.length - 2); return tc[i] + (tc[i + 1] - tc[i]) * (pc - i); };
function clockPc(tc, s) {
  let i = 0;
  while (i < tc.length - 2 && s >= tc[i + 1]) i++;
  return i + clamp((s - tc[i]) / Math.max(1, tc[i + 1] - tc[i]), 0, 1);
}
class TransitGuide {
  constructor(it, { speak = () => {}, now = () => Date.now() } = {}) {
    this.it = it; this.legs = it.legs; this.say = speak; this.now = now;
    this.arrived = false; this.said = new Set(); this.est = false; this.sure = null;
    this.t0 = this.pressT = now(); this.lastFix = null; this.lastFixT = 0; this.gapT = -Infinity; this.satN = this.satT = 0;
    this.enter(0, this.t0);
  }
  get leg() { return this.legs[this.k]; }
  once(key, txt, o) { if (this.said.has(key)) return; this.said.add(key); this.say(txt, o); }
  // 구간 k 의 처음으로(t 그때). 짐작으로 넘길 때(guess)는 위치를 지켜보던 것은 그대로 둔다
  enter(k, t, guess = false) {
    Object.assign(this, { k, p: 0, pc: 0, boarded: false, out: !this.legs[k].exit, legT: t, posT: t, dWalk: null, dLeft: null, dRide: null });
    if (!guess) Object.assign(this, { off: false, offN: 0, offT: 0, slowN: 0, slowT: 0, nearB: false, fast: null, cand: null });
  }
  // 지금 구간에서 할 말. 출구로 나가는 중에는 말하지 않고(내릴 때 ‘○번 출구로 나가세요’라고 했다) 나온 뒤에 한다
  talk(d) {
    const l = this.leg;
    if (l.kind !== 'walk') this.once('b' + this.k, boardSay(l, this.legs[this.k + 1]));
    else if (this.out) this.once('w' + this.k, walkSay(l, d == null ? l.len : d));
  }
  intro() {
    const dest = this.it.destName ? `${this.it.destName}까지 ` : '';
    this.once('intro', `${dest}대중교통 안내를 시작합니다. 약 ${fmtDur(this.it.time)} 걸립니다`);
    this.talk();
  }
  // 다음 단계로(도착 판정·손으로 넘기기)
  advance() {
    const l = this.leg;
    if (l.kind !== 'walk') this.once('a' + this.k, alightSay(l, this.legs[this.k + 1]), { urgent: true });
    if (this.k >= this.legs.length - 1) { this.finish(); return; }
    this.enter(this.k + 1, this.now());
    this.talk();
  }
  // 놓친 단계를 건너뛰어 구간 j 로: 지나간 구간의 말은 하지 않는다(v7.4 — 예전에는 사이의 ‘걸어가세요’·‘타세요’를 모두 말했다)
  leap(j, me) {
    this.enter(j, this.now());
    const l = this.leg;
    if (l.kind === 'walk') { this.out = true; this.talk(hav(me, ll(l.to))); } else this.said.add('b' + j);
  }
  finish() {
    if (this.arrived) return;
    this.arrived = true;
    this.once('arrive', '목적지에 도착했습니다. 대중교통 안내를 마칩니다', { urgent: true });
  }
  // 역 밖으로 나왔다
  goOut() { this.out = true; this.legT = this.now(); this.talk(); }
  // 손으로 넘기기: 걷는 중 → 다음(타기), 출구로 나가는 중 → 나왔음, 기다리는 중 → 탔음, 타고 가는 중 → 내림. 화면에 보이는 단계(짐작한 것이어도)를 확실한 것으로 삼는다
  skip() {
    if (this.arrived) return this.view();
    const l = this.leg, now = this.now();
    this.sure = null; this.est = false; this.pressT = now;
    if (l.kind === 'walk' && !this.out) this.goOut();
    else if (l.kind !== 'walk' && !this.boarded) { this.boarded = true; this.p = this.pc = 0; this.legT = this.posT = now; }
    else this.advance();
    return this.view();
  }
  hold() { const s = {}; for (const f of TG_STATE) s[f] = this[f]; return s; }
  update(fix) {
    const now = this.now();
    if (this.arrived) { this.lastFix = fix; this.lastFixT = now; return this.view(now); }
    if ((fix.acc || 15) > (this.leg.inter ? 2000 : POOR_ACC)) return this.tick(now) || this.view(now);
    const me = [fix.lon, fix.lat], acc = clamp(fix.acc || 15, 5, 120), sat = fix.speed != null && fix.speed >= 0;      // sat: 위성으로 잡은 위치에는 빠르기가 함께 온다
    // 짐작하던 것은 버리고 마지막으로 확실했던 곳에서 다시 본다. 지하철 안의 엉뚱한 위치(선로에서 먼 곳) 하나로는 바꾸지 않는다
    const was = this.sure && { now: this.hold(), sure: this.sure };
    if (this.sure) { Object.assign(this, this.sure); this.sure = null; }
    if (now - (this.lastFixT || this.t0) > 45000) this.gapT = now;      // 오래 끊겼다가 잡혔다
    if (sat && fix.speed > 3.5) this.fast = this.fast || { t: now, p: me }; else this.fast = null;
    if (sat && acc <= 25) { this.satN++; this.satT = this.satT || now; } else this.satN = this.satT = 0;
    const before = [this.lastFix, this.lastFixT];
    this.lastFix = fix; this.lastFixT = now; this.est = false; this.off = false;
    for (let guard = 0; guard < 8; guard++) {
      const l = this.leg;
      if (l.kind === 'walk') {
        const d = hav(me, ll(l.to)), left = this.wayLeft(l, me, d), nx = l.toRide;
        this.dWalk = d; this.dLeft = left;
        if (nx && d < 120) this.nearB = true;
        const came = !this.out && this.isOut(l, me, acc, sat, d, now);
        if (came) { this.out = true; this.legT = now; }
        // 닿음: 곧은 거리로 가깝고, 걷는 길로도 얼마 남지 않았을 때(v7.4 — 길 건너편에서 도착으로 보지 않게). 역 안에서 잡힌 위치(위성이 아닌 것)면 들어간 것으로
        const r = clamp(acc + 12, 22, 50);
        if (this.out && ((d <= r && left <= r * 3 + 20) || (nx && nx.kind === 'subway' && !sat && hav(me, ll(nx.from)) <= 60 + Math.min(acc, 60)))) { this.advance(); if (this.arrived) break; continue; }
        if (came) this.talk();
        if (this.jumpAhead(me, fix, d)) continue;
        if (nx && this.out && !l.way && d < 130 && l.len > 220) this.once('wn' + this.k, `곧 ${walkTarget(l)}입니다`);
        this.off = this.out && !l.way && d > hav(ll(l.from), ll(l.to)) + 400;
        break;
      }
      if (l.inter) {
        const from = ll(l.from), to = ll(l.to);
        const dTo = hav(me, to), dAll = Math.max(1, hav(from, to)), dFrom = hav(me, from);
        this.dRide = dTo; this.posT = now;
        if (!this.boarded && (dFrom > 800 || (fix.speed != null && fix.speed > 9 && dFrom > 150))) this.boarded = true;
        if (!this.boarded) { if (dFrom > 300 && this.jumpAhead(me, fix, dFrom)) continue; break; }
        this.pc = clamp(1 - dTo / dAll, this.pc, 0.99);
        if (dTo <= 700 + acc || (dTo < 1500 && fix.speed != null && fix.speed < 1.5)) { this.advance(); continue; }
        if (dTo < 10000) this.once('soon' + this.k, soonSay(l, this.legs[this.k + 1]), { urgent: true });
        if (this.jumpAhead(me, fix, dTo)) continue;
        break;
      }
      // 타는 구간: 정류장·역을 잇는 선 위에서 얼마나 왔나
      const pts = l.stops.map(ll), n = pts.length - 1, sub = isRail(l);
      const near = nearestOnLine(pts, me, Math.max(0, this.p - 1), n, l.cum), left = l.cum[n] - near.along;
      if (near.d > (sub ? 450 : 220) + acc) {
        if (this.jumpAhead(me, fix, near.d)) continue;
        // 벗어난 위치가 이어질 때만 벗어난 것으로(지하철 1분, 버스 15초). 지하철에서 위성이 아닌 위치(열차 안 와이파이는 엉뚱한 곳을 가리키기도 한다)는 없는 셈 친다
        if (sat || !sub) { this.offN++; this.offT = this.offT || now; }
        if (this.offN >= 3 && now - this.offT >= (sub ? 60000 : 15000)) { this.off = true; break; }
        if (sub) { const { offN, offT, cand } = this; if (was) Object.assign(this, was.now, { offN, offT, cand }); this.sure = was && was.sure; [this.lastFix, this.lastFixT] = before; return this.tick(now) || this.view(now); }
        break;
      }
      this.offN = this.offT = 0;
      const R = (sub ? 90 : 45) + clamp(acc, 5, 60);
      let q = this.p;
      while (q < n && near.along >= l.cum[q + 1] - R) q++;
      if (q > this.p) this.p = q;
      const seg = this.p < n ? (near.along - l.cum[this.p]) / Math.max(1, l.cum[this.p + 1] - l.cum[this.p]) : 0;
      this.pc = clamp(this.p + clamp(seg, 0, 0.95), this.pc, n); this.posT = now;
      // 탔는가: 다음 역을 지났거나 탈 곳에서 멀어졌을 때(빠르게 앞으로 가는 중이면 60m만). 들어간 출구나 갈아타기 전 역 자리가 선로를 따라 앞쪽에 있으면
      // 그만큼 더 간 뒤에(v7.4 — 큰 역은 250m 앞에 있기도 해, 역에 닿자마자 ‘타고 가는 중’이 되었다)
      if (!this.boarded) {
        const at = q => nearestOnLine(pts, q, 0, n, l.cum).along, a0 = Math.max(l.exitIn ? at(ll(l.exitIn)) : 0, l.xfer ? at(ll(this.legs[this.k - 1].to)) : 0);
        this.boarded = this.p >= 1 || near.along > a0 + Math.min(200, l.cum[1] * 0.5) || (this.running(me, now) && near.along > Math.max(a0 + 60, at(this.fast.p) + 20));
      }
      if (this.p >= n || (this.boarded && this.gotOff(l, me, acc, fix, left, n, now))) { this.advance(); continue; }
      if (this.boarded && stopsLeft(l, this.p) === 1) this.once('n' + this.k, nextStopSay(l, this.legs[this.k + 1]), { urgent: true });
      break;
    }
    return this.view();
  }
  // 걷는 길로 남은 거리(길에서 80m 넘게 떨어졌거나 길을 받지 못했으면 곧은 거리 d)
  wayLeft(l, me, d) {
    if (!l.way) return d;
    const c = l.way.coords, cum = l.way.cum, near = nearestOnLine(c, me, 0, c.length - 1, cum);
    return near.d > 80 ? d : Math.max(d, cum[cum.length - 1] - near.along);
  }
  // 빠르게(걷는 빠르기보다) 5초 넘게 30m 넘게 움직이는 중인가
  running(me, now) { return !!this.fast && now - this.fast.t >= 5000 && hav(this.fast.p, me) >= 30; }
  // 역 밖으로 나왔는가: 나갈 출구 곁이거나, (선로에서 떨어져) 출구보다 갈 곳에 가까워졌거나 역에서 출구보다 80m 넘게 멀 때. 땅 위 역은 승강장에서도 위치가 잡히므로
  // 내린 지 40초가 지나야 하고(지하에서 끊겼다 잡힌 것이면 바로), 역 안에서 와이파이로 잡힌 위치(위성이 아닌 것)는 더 깐깐하게 본다
  isOut(l, me, acc, sat, d, now) {
    const x = ll(l.exit), e = hav(me, x), all = hav(x, ll(l.to)), prev = this.legs[this.k - 1], track = nearestOnLine(prev.stops.map(ll), me).d;
    // 다른 출구로 나왔을 때: 지하에서 끊겼던 위치가 (내릴 무렵이나 그 뒤에) 또렷하게 8초 넘게 잡히면 어느 출구든 밖이다
    if (this.satN >= 3 && now - this.satT >= 8000 && this.gapT >= this.legT - 30000) return true;
    if (now - this.legT < 40000 && now - this.gapT > 60000 && track <= 60) return false;
    if (!sat) return acc <= 40 && (e <= 25 || (track > 60 && d < all - 40));
    return acc <= 60 && (e <= 30 + acc / 2 || (track > 45 && (d < all - 20 || hav(me, ll(prev.to)) > hav(ll(prev.to), x) + 80)));
  }
  // 내릴 역 곁에서 이미 내렸는가(v7.4): 큰 역은 출구가 역 한가운데에서 200m 넘게 떨어져 있어, 밖에 나왔는데도 ‘아직 역 앞’으로 보였다.
  // 나갈 출구 곁이거나, 내릴 역 500m 안에서 걷는 빠르기로 15초 넘게 움직이면 내린 것으로
  gotOff(l, me, acc, fix, left, n, now) {
    const v = fix.speed, walking = v != null && v >= 0.6 && v <= 2.3 && acc <= 40;
    if (l.exitOut && left < 600 && hav(me, ll(l.exitOut)) <= 30 + Math.min(acc, 40) && !(v > 3.5)) return true;
    if (!isRail(l) || left > 500 || n - this.p > 1 || v > 3) { this.slowN = this.slowT = 0; return false; }
    if (walking) { this.slowN++; this.slowT = this.slowT || now; }
    return this.slowN >= 4 && now - this.slowT >= 15000;
  }
  // 지금 구간을 벗어나 뒤 구간 위에 있으면 그리로 건너뛴다(내리거나 타는 것을 놓쳤거나 위치가 끊겼던 때).
  // 걷다가 탈 길 곁을 지나는 일은 흔하므로, 걷는 중에 탄 구간으로는 그 길을 앞으로 빠르게 가는 중이거나(5초 넘게), 탈 곳을 500m 지났고 그전에 탈 곳 곁에
  // 있었거나 위치가 끊겼을 때만(v7.4 — 탈 역보다 앞쪽에서 걷기 시작하면 떠나자마자 ‘타고 가는 중’이 되었다).
  // 걷는 구간으로는 탄 구간에서 벗어났을 때만(걷다가 다른 걷는 구간으로는 건너뛰지 않는다).
  // ‘내리세요’ 한 뒤 1분 동안은 건너뛰지 않는다(v7.4): 서기 전이라 아직 빠르고, 갈아탈 버스가 같은 길로 다니면 벌써 그 버스를 탄 것으로 보였다
  jumpAhead(me, fix, dCur) {
    const cur = this.leg, now = this.now();
    if (cur.kind === 'walk' && this.k > 0 && now - this.legT < 60000) return false;
    const fast = fix.speed != null && fix.speed > 3.5, acc = clamp(fix.acc || 15, 0, 80);
    const run = this.running(me, now), was = this.nearB || now - this.gapT < 60000;
    for (let j = this.k + 1; j < this.legs.length; j++) {
      const l = this.legs[j];
      let ok = false;
      if (l.inter) continue;            // 도시간 구간은 곧은 선이라 그 위에 있다고 탄 것이 아니다
      if (l.kind === 'walk') {
        if (cur.kind === 'walk' || fast) continue;
        const near = nearestOnLine(legLine(l), me);
        ok = near.d <= 120 + acc && near.d < dCur * 0.5;
      } else {
        const pts = l.stops.map(ll), at = q => nearestOnLine(pts, q, 0, pts.length - 1, l.cum), near = at(me);
        ok = near.d <= (isRail(l) ? 300 : 120) + acc && near.d < dCur * 0.5
          && (cur.kind !== 'walk' ? fast || near.along > 500 : run ? near.along > at(this.fast.p).along + 20 : was && near.along > 500);
      }
      if (!ok) continue;
      // 지하철 안에서 위성이 아닌 위치 하나로는 건너뛰지 않는다: 15초 넘게 떨어져 두 번 잡혀야
      if (cur.kind === 'subway' && fix.speed == null) {
        if (!this.cand || this.cand.j !== j || now - this.cand.t > 300000) this.cand = { j, t: now };
        if (now - this.cand.t < 15000) return false;
      }
      this.leap(j, me);
      return true;
    }
    return false;
  }
  // 위치가 한동안(20초) 안 들어올 때 1초마다: 지하철 입구 곁에서 끊기면 역에 들어간 것으로, 탄 구간이면 걸린 시간으로 어디쯤인지 짐작한다
  tick(now = this.now()) {
    if (this.arrived || now - Math.max(this.lastFixT, this.pressT) < EST_MS) return null;
    if (!this.sure) {
      const l = this.leg;
      if (l.kind === 'walk') {
        // 안내한 입구가 아닌 다른 입구로 들어갔어도(역 한가운데에서 250m 안, v7.4)
        const near = this.dWalk != null && (this.dWalk < 150 || (l.toRide && l.toRide.kind === 'subway' && hav([this.lastFix.lon, this.lastFix.lat], ll(l.toRide.from)) < 250));
        if (!(l.toRide && isRail(l.toRide) && this.out && near)) return null;
        this.advance(); this.legT = Math.max(this.lastFixT, this.pressT);
      }
      this.sure = this.hold(); this.guessT = Math.max(this.lastFixT, this.pressT);
    } else Object.assign(this, this.sure);
    this.est = true;
    this.guess(now);
    return this.view(now);
  }
  guess(now) {
    for (let i = 0; i < 12; i++) {
      const l = this.leg, nx = this.legs[this.k + 1], sub = l.kind === 'subway';
      if (l.kind === 'walk') return;                    // 출구로 나가는 중(걷는 구간)부터는 위치나 단추를 기다린다
      if (!this.boarded) {
        // 배차 간격의 절반쯤 기다렸다고 본다. 버스는 밖에서 기다리므로 위치가 끊겨도 2분은 더 기다린다
        // 마지막으로 잡힌 위치에서 아직 타지 않고 있었으면 그 뒤에 탄 것으로
        const w = 1000 * (l.inter ? Math.min(300, (l.interval || 6) * 30) : l.wait + (sub ? (l.xfer ? 0 : DOWN_S) : 120)), t = Math.max(this.legT + w, this.lastFixT);
        if (now < t) return;
        Object.assign(this, { boarded: true, p: 0, pc: 0, posT: t });
      }
      if (l.inter) {        // 도시간: 걸린 시간으로 얼마나 왔는지, 내리기 10분 전에 ‘곧 ○○역입니다’
        const ran = this.pc * l.time + (now - this.posT) / 1000;
        this.pc = clamp(ran / Math.max(60, l.time), this.pc, 0.99);
        if (ran >= l.time - 600) this.once('soon' + this.k, soonSay(l, nx), { urgent: true });
        return;
      }
      const tc = rideClock(l), n = tc.length - 1, from = clockAt(tc, this.pc), at = from + (now - this.posT) / 1000;
      // 내릴 역 한 역 반쯤 앞에서 한 번. 오래 짐작했으면 그만큼 틀리기 쉬우므로 더 일찍(늦게 아는 것이 더 나쁘다)
      if (tc[n] - at <= Math.max(60, (tc[n] - tc[n - 1]) * 1.3) + Math.min(240, (now - this.guessT) / 10000)) this.once('soon' + this.k, soonSay(l, nx, true), { urgent: true });
      if (at < tc[n] + STAY_S || !nx || !sub) {
        this.pc = clamp(clockPc(tc, at), this.pc, n - 0.5); this.p = Math.max(this.p, Math.floor(this.pc));
        return;
      }
      this.enter(this.k + 1, this.posT + (tc[n] + STAY_S - from) * 1000, true);
      if (nx.kind !== 'walk') this.once('b' + this.k, boardSay(nx, this.legs[this.k + 1]));      // 어느 방면을 타서 어느 출구로 나갈지는 짐작이 조금 틀려도 맞는 말이다
    }
  }
  // 화면에 그릴 것. phase: walk 걷기 · exit 출구로 나가기 · wait 기다리기(갈아타러 걷기까지) · ride 타고 가기 · arrived
  view(now = this.now()) {
    const l = this.leg, legs = this.legs;
    let rem = 0, remD = 0;
    for (let j = this.k + 1; j < legs.length; j++) { rem += legs[j].time + (legs[j].wait || 0); remD += legs[j].dist; }
    let left = 0, dist = 0, frac = 1, wait = 0;
    if (this.arrived) frac = 0;
    else if (l.kind === 'walk') {
      dist = !this.out || this.dWalk == null ? l.len : l.way ? this.dLeft : this.dWalk;
      frac = this.out ? clamp(dist / Math.max(1, l.way ? l.len : hav(ll(l.from), ll(l.to))), 0, 1) : 1;
    } else {
      const n = l.stops.length - 1;
      left = stopsLeft(l, this.p);
      if (!this.boarded) wait = Math.max(0, l.wait - Math.max(0, now - this.legT) / 1000);
      else if (l.inter) frac = clamp(1 - this.pc, 0, 1);
      else { const tc = rideClock(l); frac = clamp(1 - clockAt(tc, this.pc) / tc[n], 0, 1); }
      if (l.inter) dist = this.dRide != null && this.boarded ? this.dRide : hav(ll(l.from), ll(l.to)) * frac;      // 내릴 역까지(곧은 거리)
    }
    const legRem = this.arrived ? 0 : l.time * frac + wait;
    if (!this.arrived) { rem += legRem; remD += l.dist * frac; }
    const phase = this.arrived ? 'arrived' : l.kind === 'walk' ? (this.out ? 'walk' : 'exit') : this.boarded ? 'ride' : 'wait';
    return { k: this.k, leg: l, phase, dist, left, legRem, next: legs[this.k + 1] || null, rem, remD, eta: now + rem * 1000, est: this.est, off: this.off, arrived: this.arrived };
  }
}
