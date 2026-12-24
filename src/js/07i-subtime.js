// ───────────────────────── 지하철 열차 시간(v4.2) ─────────────────────────
// 노선도에서 연 역 카드에 노선·방면마다 다음 열차를 시간표로 보여 준다(실시간이 아니다).
//  · 왜 시간표인가: 서울시 실시간 도착 API(swopenAPI.seoul.go.kr)는 http 전용이고 CORS 머리글이 없어 이 앱(https)에서
//    바로 부를 수 없다(중계 서버가 있어야 한다). 부산·대구·대전·광주는 실시간 자료가 공개되어 있지 않다.
//    그래서 ODsay 키(대중교통 길찾기와 같은 키)로 시간표를 받고, 실시간은 카카오맵·네이버 지도의 역 화면으로 넘긴다.
//  · 요청: pointSearch(역 자리 둘레 600m의 지하철역 → 노선별 ODsay 역 번호. 이름이 같은 역만, 없으면 200m 안)
//    → subwayTimeTable(역 번호, 급행 포함). 못 받거나 읽지 못하면 새 형식 searchSubwaySchedule 로 한 번 더.
//  · 시간표: 평일(OrdList — 새 형식은 WeekList)·토요일(SatList)·휴일(SunList) × 방면 up/down × 시(Idx 5~25 — 24·25 는 밤 0·1시)마다
//    ‘34(성수) 52(성수)’ 꼴(분(행선지)). 급행은 expList, 특급은 expSPList.
//  · 오늘이 평일·토요일·휴일 중 무엇인지: 새벽 3시 전은 전날 운행(시간표의 24·25시)으로 본다. 휴일은 일요일과 날짜가 정해진 공휴일,
//    2026~2027년의 설·추석·부처님오신날·대체공휴일·선거일. 그 밖의 날(임시공휴일, 2028년부터의 음력 공휴일)은 역 카드에서 ‘휴일’을 고른다.
//  · 받아 둔 것: 역 번호는 30일, 시간표는 7일 이 기기에(localStorage ‘gilnavi.subtt’ — 시간표 24개·역 200곳까지, 앱 백업에는 넣지 않음).
const DAY_KO = { ord: '평일', sat: '토요일', sun: '휴일' };
// 날짜가 해마다 같은 공휴일(신정·삼일절·노동절·어린이날·현충일·제헌절·광복절·개천절·한글날·성탄절 — 노동절·제헌절은 2026년부터, v7.0)
const KR_FIXED_HOLI = ['01-01', '03-01', '05-01', '05-05', '06-06', '07-17', '08-15', '10-03', '10-09', '12-25'];
// 해마다 다른 공휴일: 설·추석 연휴, 부처님오신날, 대체공휴일, 선거일
const KR_HOLI = new Set([
  '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-02', '2026-05-24', '2026-05-25', '2026-06-03', '2026-08-17',
  '2026-09-24', '2026-09-25', '2026-09-26', '2026-10-05',
  '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-05-03', '2027-05-13', '2027-07-19', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16',
  '2027-10-04', '2027-10-11', '2027-12-27',
]);
const ymdOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// 그날 운행 시간표: 'ord' 평일 · 'sat' 토요일 · 'sun' 일요일·공휴일
function dayKindOf(d) {
  const s = ymdOf(d);
  if (d.getDay() === 0 || KR_HOLI.has(s) || KR_FIXED_HOLI.includes(s.slice(5))) return 'sun';
  return d.getDay() === 6 ? 'sat' : 'ord';
}
// 지금 운행일과 그날 0시부터 잰 분(새벽 3시 전은 전날 운행 — 0시 30분이면 24×60+30)
function serviceNow(now = new Date()) {
  const H = now.getHours(), late = H < 3;
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (late ? 1 : 0));
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  return { day, kind: dayKindOf(day), nextKind: dayKindOf(next), min: (late ? H + 24 : H) * 60 + now.getMinutes() + now.getSeconds() / 60 };
}

// 한 시간 칸의 글 ‘34(성수) 52(성수)’ → [[분, 행선지], …](분은 운행일 0시부터). ‘05:34(성수)’ 꼴도 읽는다
function parseTtList(s, hour) {
  const out = [];
  String(s || '').replace(/(?:(\d{1,2}):)?(\d{1,2})\s*\(([^)]*)\)/g, (_, hh, mm, dest) => {
    let H = hh != null ? +hh : +hour;
    if (H < 4) H += 24;                            // 밤 0~3시(‘00:10’·Idx 0)는 운행일의 24시대
    if (isFinite(H) && +mm < 60) out.push([H * 60 + +mm, dest.trim()]);
    return '';
  });
  return out;
}
// 시간표 응답의 result → { id, name, type, lane, upWay, downWay, ord|sat|sun: { up: [[분, 행선지, 0 보통·1 급행·2 특급], …], down } }
// 열차가 하나도 없으면 null
function parseTimetable(r) {
  if (!r || typeof r !== 'object') return null;
  const dir = node => {
    const seen = new Map();
    for (const t of (node && Array.isArray(node.time) ? node.time : [])) {
      for (const [k, kind] of [['list', 0], ['expList', 1], ['expSPList', 2]]) {
        for (const [m, dest] of parseTtList(t[k], t.Idx)) {
          const key = m + '|' + dest;
          if (!seen.has(key) || seen.get(key)[2] < kind) seen.set(key, [m, dest, kind]);     // 같은 열차가 두 번 나오면 급행 쪽
        }
      }
    }
    return [...seen.values()].sort((a, b) => a[0] - b[0]);
  };
  const day = node => (node ? { up: dir(node.up), down: dir(node.down) } : { up: [], down: [] });
  const tt = { id: +r.stationID, name: String(r.stationName || ''), type: +r.type, lane: String(r.laneName || ''),
    upWay: String(r.upWay || '').trim(), downWay: String(r.downWay || '').trim(),
    ord: day(r.OrdList || r.WeekList), sat: day(r.SatList), sun: day(r.SunList) };
  const n = ['ord', 'sat', 'sun'].reduce((s, k) => s + tt[k].up.length + tt[k].down.length, 0);
  return n ? tt : null;
}
// 지금(운행일 분) 뒤 열차 n 개 — 그 분 안의 열차는 아직 남은 것으로
const nextTrains = (list, min, n = 3) => (list || []).filter(x => x[0] + 1 > min).slice(0, n);
// 남은 시간 ‘곧 도착’·‘3분 뒤’·‘1시간 5분 뒤’
function waitText(t, min) {
  const d = Math.floor(t - min);
  if (d < 1) return '곧 도착';
  return d < 60 ? `${d}분 뒤` : `${Math.floor(d / 60)}시간${d % 60 ? ` ${d % 60}분` : ''} 뒤`;
}
// 운행일 분 → ‘14:27’(24시 넘으면 ‘00:10’)
const hhmm = m => { const v = Math.round(m) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };
// 방면 이름: ODsay 의 upWay·downWay(‘성수 방면’ 등). 비었으면 상행·하행
function wayLabel(s, w) {
  const v = String(s || '').trim();
  if (!v) return w === 'up' ? '상행' : '하행';
  return /(방면|방향|순환|행)$/.test(v) ? v.replace(/방면$/, ' 방면').replace(/\s{2,}/g, ' ') : v + ' 방면';
}

// ODsay 노선 번호(subwayCode·type) → 이 앱 노선 이름
const OD_LINE = {
  1: '1호선', 2: '2호선', 3: '3호선', 4: '4호선', 5: '5호선', 6: '6호선', 7: '7호선', 8: '8호선', 9: '9호선',
  21: '인천1호선', 22: '인천2호선', 31: '대전 1호선', 41: '대구 1호선', 42: '대구 2호선', 43: '대구 3호선', 51: '광주 1호선',
  71: '부산 1호선', 72: '부산 2호선', 73: '부산 3호선', 74: '부산 4호선', 78: '동해선', 79: '부산김해경전철',
  100: '수인분당선', 101: '공항철도', 102: '인천공항 자기부상', 104: '경의중앙선', 107: '에버라인', 108: '경춘선', 109: '신분당선',
  110: '의정부경전철', 112: '경강선', 113: '우이신설선', 114: '서해선', 115: '김포골드라인', 116: '수인분당선', 117: '신림선',
};
const odSquash = s => String(s || '').replace(/[\s.·]/g, '');
// 노선 번호·이름으로 이 앱 노선(SUBWAY_DATA.lines)의 차례. 모르면 -1
function odLineIdx(type, laneName) {
  const L = SUBWAY_DATA.lines, nm = OD_LINE[+type];
  let li = nm ? L.findIndex(l => l[0] === nm) : -1;
  if (li < 0 && laneName) { const s = odSquash(lineShort(laneName)); li = L.findIndex(l => odSquash(l[0]) === s); }
  return li;
}
// 역 이름 견주기: 괄호·‘역’·띄어쓰기를 뺀다(‘총신대입구(이수)’ → ‘총신대입구’, ‘서울역’ → ‘서울’)
const stKey = n => odSquash(String(n || '').replace(/\(.*?\)/g, '').replace(/역$/, ''));
// pointSearch 결과 → 역 i 의 노선별 ODsay 역 [{ id, type, lane, li, d }] — 이름이 같은 것(없으면 200m 안), 노선마다 가장 가까운 것,
// 이 역의 노선 차례대로
function pickOdStations(list, i) {
  const s = subSt(i), key = stKey(s[0]);
  const subs = (Array.isArray(list) ? list : []).filter(x => x && +x.stationClass === 2 && x.stationID != null)
    .map(x => ({ id: +x.stationID, type: +x.type, lane: String(x.laneName || ''), name: String(x.stationName || ''), d: hav([s[1], s[2]], [+x.x, +x.y]) }))
    .filter(x => isFinite(x.d));
  let pick = subs.filter(x => stKey(x.name) === key);
  if (!pick.length) pick = subs.filter(x => x.d <= 200);
  const by = new Map();
  for (const x of pick) { const k = x.type || x.lane; if (!by.has(k) || x.d < by.get(k).d) by.set(k, x); }
  const order = li => { const k = s[3].indexOf(li); return k < 0 ? 99 : k; };
  return [...by.values()].map(x => ({ id: x.id, type: x.type, lane: x.lane, li: odLineIdx(x.type, x.lane), d: Math.round(x.d) }))
    .sort((a, b) => order(a.li) - order(b.li) || a.d - b.d);
}

// 실시간 도착은 지도 앱의 역 화면으로: 카카오맵 검색(앱은 역 자리 가까이에서), 네이버 지도 검색.
// 수도권 밖은 ‘부산 서면역’처럼 도시 이름을 붙여 찾는다
function stationLinks(i, appUrl) {
  const s = subSt(i), region = subLine(s[3][0])[3];
  return mapLinks((region === '수도권' ? '' : region + ' ') + subName(i), { lat: s[2], lon: s[1] }, appUrl);
}
// 카카오맵·네이버 지도에서 그 이름으로 찾은 화면(역, 주유소 v6.8). at 이 자리 가까이에서
function mapLinks(q, at, appUrl = 'https://jwlee1209-pixel.github.io/nav/') {
  const Q = encodeURIComponent(q), A = encodeURIComponent(appUrl), p = `${at.lat.toFixed(6)},${at.lon.toFixed(6)}`;
  const kakaoWeb = `https://map.kakao.com/link/search/${Q}`;
  return {
    q, kakaoWeb,
    kakaoApp: `kakaomap://search?q=${Q}&p=${p}`,
    kakaoIntent: `intent://search?q=${Q}&p=${p}#Intent;scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url=${encodeURIComponent(kakaoWeb)};end`,
    naverWeb: `https://map.naver.com/p/search/${Q}`,
    naverApp: `nmap://search?query=${Q}&appname=${A}`,
    naverIntent: `intent://search?query=${Q}&appname=${A}#Intent;scheme=nmap;package=com.nhn.android.nmap;end`,
    naverStore: 'https://apps.apple.com/kr/app/id311867728',
  };
}

// ── ODsay 에서 받기(이 기기에 받아 둔다) ──
const SUBTT_KEY = 'gilnavi.subtt', TT_DAY = 864e5;
function ttStore() {
  try { const j = JSON.parse(localStorage.getItem(SUBTT_KEY) || 'null'); if (j && j.v === 1 && j.st && j.tt) return j; } catch (e) { /* 새로 */ }
  return { v: 1, st: {}, tt: {} };
}
function ttSave(c) {
  const keep = (o, n) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1].t - a[1].t).slice(0, n));
  c.tt = keep(c.tt, 24); c.st = keep(c.st, 200);
  try { localStorage.setItem(SUBTT_KEY, JSON.stringify(c)); } catch (e) { /* 꽉 차면 두지 않는다 */ }
}
async function odGet(api, params, signal) {
  const key = odKey();
  if (!key) throw Object.assign(new Error('no-key'), { kind: 'key', msg: 'ODsay 키가 없습니다.' });
  const qs = Object.entries({ lang: 0, ...params }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  let j;
  try { j = await fetchJSON(`${ODSAY}${api}?${qs}&apiKey=${encodeURIComponent(key)}`, { timeout: 12000, signal }); }
  catch (e) {
    if (signal && signal.aborted) throw e;
    if (e.data && e.data.error) throw Object.assign(new Error('odsay'), odsayErr(e.data));
    throw Object.assign(new Error('net'), { kind: 'net', msg: 'ODsay 서버에 연결하지 못했습니다. 인터넷 연결과 설정 → 대중교통의 키·등록 주소를 확인하세요.' });
  }
  if (j && j.error) throw Object.assign(new Error('odsay'), odsayErr(j));
  return j;
}
// 역 i → 노선별 ODsay 역 번호(30일 받아 둠)
async function odStationsOf(i, signal) {
  const hit = ttStore().st[i];
  if (hit && Date.now() - hit.t < 30 * TT_DAY && Array.isArray(hit.v)) return hit.v;
  const s = subSt(i);
  const j = await odGet('pointSearch', { x: s[1].toFixed(6), y: s[2].toFixed(6), radius: 600, stationClass: 2 }, signal);
  const v = pickOdStations(j && j.result && j.result.station, i);
  const c = ttStore(); c.st[i] = { t: Date.now(), v }; ttSave(c);
  return v;
}
// ODsay 역 번호 → 시간표(7일 받아 둠). 예전 형식으로 못 읽으면 새 형식으로
async function odTimetable(id, signal) {
  const hit = ttStore().tt[id];
  if (hit && Date.now() - hit.t < 7 * TT_DAY && hit.v) return hit.v;
  let v = null, err = null;
  for (const api of ['subwayTimeTable', 'searchSubwaySchedule']) {
    try { v = parseTimetable((await odGet(api, { stationID: id, showExpressTime: 1 }, signal) || {}).result); }
    catch (e) { if ((signal && signal.aborted) || e.kind === 'key' || e.kind === 'quota' || e.kind === 'net') throw e; err = e; }
    if (v) break;
  }
  if (!v) throw err || Object.assign(new Error('none'), { kind: 'none', msg: '시간표가 없습니다.' });
  const c = ttStore(); c.tt[id] = { t: Date.now(), v }; ttSave(c);
  return v;
}
// 역 i 의 노선별 시간표 [{ id, li, lane, tt } 또는 { …, err }]. 키·호출 수·연결 문제는 통째로 오류
async function stationTimetables(i, signal) {
  const ids = await odStationsOf(i, signal);
  return Promise.all(ids.map(async x => {
    try { return { ...x, tt: await odTimetable(x.id, signal) }; }
    catch (e) { if ((signal && signal.aborted) || e.kind === 'key' || e.kind === 'quota' || e.kind === 'net') throw e; return { ...x, err: e }; }
  }));
}
