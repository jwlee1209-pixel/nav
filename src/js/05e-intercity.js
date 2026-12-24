// ───────────────────────── 기차·고속버스·시외버스(v4.5) ─────────────────────────
// 먼 길(곧은 거리 40km 이상)을 대중교통으로 볼 때와 기차역·버스터미널 장소 카드에서 공식 예매 앱·누리집으로 넘긴다.
//  · 예매 조건(날짜·역·편)을 앱에 넘기는 공개된 방법은 없어 앱 첫 화면만 연다(여정·개인정보는 주소에 넣지 않는다).
//    기차: 코레일+(com.korail.talk — 2026년 8월에 코레일톡이 바뀐 앱). 9월 1일 열차부터 SRT 노선(수서·동탄·평택지제)도 KTX 로
//    합쳐져 이 앱과 코레일 누리집에서 예매한다(SRT 앱·누리집은 8월 31일까지). v7.0 에서 SRT 단추를 뺐다
//    고속·시외버스: 티머니GO(kr.co.tmoney.tia)
//    컴퓨터는 누리집: 코레일 korail.com · 고속버스 kobus.co.kr · 시외버스 txbus.t-money.co.kr
//    안드로이드는 intent 로 앱을 연다(없으면 플레이 스토어), 아이폰은 앱 스토어 쪽(설치되어 있으면 ‘열기’).
//  · ODsay 키가 있으면 출발지·도착지 곁(20km 안 — 안 되면 8km)의 기차역(stationClass 3)·고속버스터미널(4)·시외버스터미널(6)을
//    pointSearch 로 찾아 종류마다 가까운 둘씩 보이고, 누르면 그 장소 카드(여기로 길 안내·택시·예매). 30일 이 기기에 둔다.
//  · 그 역·터미널 짝 사이의 오늘 남은 열차·버스 시간과 요금(v4.6 — 아래 ‘시간표·요금’)
const IC_MIN_M = 40000;          // 이보다 먼 길(곧은 거리)이면 대중교통 화면에 ‘기차·고속버스·시외버스’ 칸
const BOOK = {
  korail: { name: '코레일+', sub: 'KTX(수서 포함)·ITX·무궁화', pkg: 'com.korail.talk', ios: 'https://apps.apple.com/kr/app/id1000558562', web: 'https://www.korail.com/', webName: '코레일' },
  bus: { name: '티머니GO', sub: '고속·시외버스', pkg: 'kr.co.tmoney.tia', ios: 'https://apps.apple.com/kr/app/id1483433931' },
  kobus: { webName: '고속버스', web: 'https://www.kobus.co.kr/' },
  txbus: { webName: '시외버스', web: 'https://txbus.t-money.co.kr/' },
};
// 예매 단추: kinds 는 'rail'(기차)·'bus'(고속·시외버스). env = { android, mobile }
//  → [{ key, name, sub, href, blank(새 창) }]
function bookingTargets(kinds, env) {
  const app = k => {
    const b = BOOK[k];
    return { key: k, name: b.name, sub: b.sub, blank: !env.android,
      href: env.android ? `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${b.pkg};end` : b.ios };
  };
  const web = k => ({ key: k, name: BOOK[k].webName, sub: '누리집', href: BOOK[k].web, blank: true });
  const out = [];
  if (kinds.includes('rail')) out.push(env.mobile ? app('korail') : web('korail'));
  if (kinds.includes('bus')) out.push(...(env.mobile ? [app('bus')] : [web('kobus'), web('txbus')]));
  return out;
}

// 기차(KTX·SRT·ITX·무궁화 등 시외로 가는 열차)가 서는 큰 역 이름 — 장소 카드에 기차 예매 단추를 단다
const RAIL_HUBS = new Set(('서울 용산 영등포 광명 수원 수서 동탄 평택지제 평택 천안아산 천안 아산 온양온천 오송 조치원 청주 대전 서대전 신탄진 '
  + '김천구미 김천 구미 영동 옥천 황간 추풍령 왜관 동대구 대구 서대구 경산 청도 밀양 삼랑진 물금 화명 구포 사상 부산 부전 센텀 신해운대 기장 '
  + '신경주 경주 울산 태화강 북울산 남창 포항 영덕 진영 창원중앙 창원 마산 함안 진주 하동 광양 '
  + '공주 논산 계룡 익산 김제 정읍 장성 광주송정 광주 나주 목포 전주 남원 곡성 구례구 순천 여천 여수엑스포 보성 벌교 '
  + '청량리 상봉 덕소 양평 용문 원주 서원주 만종 횡성 둔내 평창 진부 강릉 정동진 묵호 동해 삼척 제천 단양 풍기 영주 안동 의성 영천 '
  + '충주 음성 증평 오근장 홍성 예산 서천 장항 군산 춘천 남춘천 가평 청평 '
  // 새로 생긴 노선(v7.0): 중부내륙선(판교~문경 KTX-이음), 동해선 영덕~삼척·서해선 홍성~서화성·목포보성선(ITX-마음·누리로·무궁화)
  + '판교 부발 가남 감곡장호원 앙성온천 살미 수안보온천 연풍 문경 '
  + '영해 고래불 후포 평해 기성 매화 울진 죽변 흥부 옥원 임원 근덕 '
  + '합덕 인주 안중 향남 화성시청 서화성 신보성 장동 전남장흥 강진 해남 영암').split(' '));
const railKey = n => String(n || '').replace(/\(.*?\)/g, '').replace(/\s/g, '').replace(/역$/, '');
// 기차역인가: ODsay 로 찾은 기차역, 또는 이름이 큰 역(검색의 ‘역’, 노선도의 지하철역, ‘…역’)
const isRailStation = p => !!p && (p.cat === '기차역' || ((p.cat === '역' || p.sub != null || /역$/.test(p.name || '')) && RAIL_HUBS.has(railKey(p.name))));
// 고속·시외버스 터미널인가(여객선·공항·화물 터미널은 아니다)
const isBusTerminal = p => !!p && (p.cat === '고속버스터미널' || p.cat === '시외버스터미널'
  || (/터미널/.test(p.name || '') && !/(여객|항공|공항|크루즈|화물|컨테이너|물류)/.test(p.name || '') && (p.cat === '버스터미널' || p.cat === '터미널' || /버스|종합|고속|시외|터미널$/.test(p.name || ''))));
// 장소 카드에 달 예매 종류
const bookingKinds = p => [isRailStation(p) ? 'rail' : null, isBusTerminal(p) ? 'bus' : null].filter(Boolean);

// ── ODsay: 곁의 기차역·터미널 ──
const HUB_KO = { 3: '기차역', 4: '고속버스터미널', 6: '시외버스터미널' };
const hubName = (n, cls) => { const s = String(n || '').trim(); return cls === 3 && s && !/역$/.test(s) ? s + '역' : s; };
// pointSearch 결과 → { rail, exp, city }: 종류마다 가까운 n 곳(같은 이름은 하나)
function pickHubs(list, p, n = 2) {
  const all = (Array.isArray(list) ? list : []).filter(x => x && [3, 4, 6].includes(+x.stationClass) && isFinite(+x.x) && isFinite(+x.y) && +x.x && +x.y)
    .map(x => ({ cls: +x.stationClass, id: +x.stationID, name: hubName(x.stationName, +x.stationClass), lat: +x.y, lon: +x.x, d: hav([p.lon, p.lat], [+x.x, +x.y]) }))
    .filter(x => x.name).sort((a, b) => a.d - b.d);
  const out = { rail: [], exp: [], city: [] }, seen = new Set();
  for (const x of all) {
    const k = x.cls + '|' + x.name;
    if (seen.has(k)) continue;
    seen.add(k);
    const arr = x.cls === 3 ? out.rail : x.cls === 4 ? out.exp : out.city;
    if (arr.length < n) arr.push(x);
  }
  return out;
}
const HUB_KEY = 'gilnavi.hubs', HUB_DAY = 864e5;
function hubStore() {
  try { const j = JSON.parse(localStorage.getItem(HUB_KEY) || 'null'); if (j && j.v === 1 && j.m) return j; } catch (e) { /* 새로 */ }
  return { v: 1, m: {} };
}
// p 곁의 기차역·터미널(30일 받아 둠, 100m 안은 같은 곳으로). 키·호출 수·연결 문제는 오류 그대로
async function intercityHubs(p, signal) {
  const k = `${(+p.lat).toFixed(3)},${(+p.lon).toFixed(3)}`, hit = hubStore().m[k];
  if (hit && Date.now() - hit.t < 30 * HUB_DAY && hit.v) return hit.v;
  let j = null, err = null;
  for (const radius of [20000, 8000]) {
    try { j = await odGet('pointSearch', { x: (+p.lon).toFixed(6), y: (+p.lat).toFixed(6), radius, stationClass: '3:4:6' }, signal); break; }
    catch (e) { if ((signal && signal.aborted) || ['key', 'quota', 'net'].includes(e.kind)) throw e; err = e; }
  }
  if (!j) throw err || Object.assign(new Error('none'), { kind: 'none', msg: '' });
  const v = pickHubs(j.result && j.result.station, p);
  const c = hubStore();
  c.m[k] = { t: Date.now(), v };
  c.m = Object.fromEntries(Object.entries(c.m).sort((a, b) => b[1].t - a[1].t).slice(0, 40));
  try { localStorage.setItem(HUB_KEY, JSON.stringify(c)); } catch (e) { /* 꽉 차면 두지 않는다 */ }
  return v;
}

// ── 시간표·요금(v4.6, ODsay 키가 있을 때) ──
//  · 기차: trainServiceTime(startStationID, endStationID) → result.station[]
//    { railName, trainClass(글 — KTX·SRT·ITX-새마을·무궁화…), trainNo, departureTime·arrivalTime(꼴은 문서에 없어 ‘07:54’·‘0754’ 다 읽음),
//      wasteTime(글 — ‘02:34’·분), runDay(‘토’·‘금토일’·‘토일’·매일…), generalFare{ weekday, weekend, holiday }, fare{ general }(평일 편만) }
//  · 고속·시외버스: searchInterBusSchedule(startStationID, endStationID, stationClass 4·6 — ODsay 가 예전 expressServiceTime·
//    intercityServiceTime 대신 쓰라고 하는 것) → result.schedule[]{ departureTime, wasteTime(분), busClass(1 일반·2 우등·3 프리미엄·
//    4~6 심야·7~8 주말), fare(원) }. 금요일 자료 기준. 예전 꼴(result.station[]의 schedule 글 ‘06:00/06:30…’·normalFare·specialFare)도 읽는다
//  · 출발 쪽 역(터미널) 둘 × 도착 쪽 둘을 가까운 짝부터 물어 처음 나온 짝을 쓴다. 짝마다 7일 이 기기에 둔다(localStorage ‘gilnavi.ictt’)
//  · 시각은 운행일 0시부터 잰 분 — 새벽 3시 전 출발은 전날 운행(24시대), 지하철 시간표(serviceNow)와 같다
// ‘0754’·‘07:54’·‘7:54’·754 → 분(밤 0~2시는 24시대로), 못 읽으면 NaN
function icHm(v) {
  const s = String(v == null ? '' : v).trim(), m = /^(\d{1,2}):?(\d{2})(?::\d{2})?$/.exec(s);
  if (!m) return NaN;
  const H = +m[1], M = +m[2];
  return M < 60 && H < 30 ? (H < 3 ? H + 24 : H) * 60 + M : NaN;
}
// 걸리는 시간 → 분: 154 · ‘154’ · ‘02:34’ · ‘2시간 34분’
function icWaste(v) {
  if (typeof v === 'number') return isFinite(v) ? Math.round(v) : NaN;
  const s = String(v == null ? '' : v).trim();
  let m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (m) return +m[1] * 60 + +m[2];
  m = /^(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분)?$/.exec(s);
  if (m && (m[1] || m[2])) return (+m[1] || 0) * 60 + (+m[2] || 0);
  return /^\d+$/.test(s) ? +s : NaN;
}
// 요금 → 원: ‘59,800’ · 59800 · ‘59800원’, 없으면 0
const icWon = v => { const n = +String(v == null ? '' : v).replace(/[^\d]/g, ''); return isFinite(n) ? n : 0; };
const IC_DOW = '일월화수목금토';
// 운행일 글에 그날이 드는가: 매일·평일·주말·월~금·월,수,금·월화수목금·토일
function icRunsOn(runDay, date) {
  const s = String(runDay || '').replace(/\s/g, '');
  if (!s || /매일/.test(s)) return true;
  const d = date.getDay(), c = IC_DOW[d];
  if (/평일/.test(s)) return d >= 1 && d <= 5;
  if (/주말/.test(s)) return d === 0 || d === 6;
  const r = /([월화수목금토일])~([월화수목금토일])/.exec(s);
  if (r) { const a = (IC_DOW.indexOf(r[1]) + 6) % 7, b = (IC_DOW.indexOf(r[2]) + 6) % 7, x = (d + 6) % 7; return a <= b ? x >= a && x <= b : x >= a || x <= b; }
  return s.includes(c);
}
// trainServiceTime result → [{ dep, arr, waste, what(KTX 101), cls, fare(일반실), runDay }] (출발 차례)
// 요금은 그날(운행일)이 평일·토요일·일요일(공휴일)인지에 따라 generalFare 의 weekday·weekend·holiday, 없으면 fare.general
function parseTrainTimes(r, date = new Date()) {
  const list = Array.isArray(r && r.station) ? r.station : [];
  const dk = dayKindOf(serviceNow(date).day), wk = dk === 'sun' ? ['holiday', 'weekend'] : dk === 'sat' ? ['weekend'] : ['weekday'];
  return list.map(x => {
    const dep = icHm(x.departureTime), arr = icHm(x.arrivalTime);
    let waste = icWaste(x.wasteTime);
    if (!isFinite(waste) && isFinite(dep) && isFinite(arr)) waste = (arr - dep + 1440) % 1440;
    const cls = String(x.trainClass || x.railName || '열차').trim();
    const f = x.fare && typeof x.fare === 'object' ? x.fare : {}, g = x.generalFare && typeof x.generalFare === 'object' ? x.generalFare : {};
    const fare = wk.map(k => icWon(g[k])).find(Boolean) || icWon(f.general) || icWon(g.weekday) || icWon(typeof x.fare === 'object' ? '' : x.fare);
    return { dep, arr: isFinite(arr) ? arr : dep + waste, waste, cls, what: [cls, x.trainNo].filter(v => v != null && v !== '').join(' '), fare, runDay: String(x.runDay || '') };
  }).filter(x => isFinite(x.dep) && isFinite(x.waste)).sort((a, b) => a.dep - b.dep);
}
const IC_BUS_CLS = { 1: '일반', 2: '우등', 3: '프리미엄', 4: '심야 일반', 5: '심야 우등', 6: '심야 프리미엄', 7: '주말 프리미엄', 8: '주말 심야 프리미엄' };
// searchInterBusSchedule result → [{ dep, arr, waste, what(우등), fare }] (출발 차례)
function parseBusTimes(r) {
  const out = [];
  if (Array.isArray(r && r.schedule)) {
    for (const x of r.schedule) {
      const dep = icHm(x.departureTime), waste = icWaste(x.wasteTime);
      if (isFinite(dep)) out.push({ dep, waste: isFinite(waste) ? waste : NaN, what: IC_BUS_CLS[+x.busClass] || String(x.busClassName || x.busClass || '').trim(), fare: icWon(x.fare) });
    }
  } else if (Array.isArray(r && r.station)) {     // 예전 꼴: 노선마다 시간표 글
    for (const x of r.station) {
      const waste = icWaste(x.wasteTime), fare = icWon(x.normalFare) || icWon(x.specialFare);
      for (const t of String(x.schedule || '').split(/[\/,\s]+/)) {
        const dep = icHm(t.replace(/\(.*\)/, ''));
        if (isFinite(dep)) out.push({ dep, waste, what: /우등/.test(t) ? '우등' : '', fare: /우등/.test(t) ? icWon(x.specialFare) || fare : fare });
      }
    }
  }
  return out.map(x => ({ ...x, arr: isFinite(x.waste) ? x.dep + x.waste : NaN })).sort((a, b) => a.dep - b.dep);
}
// 지금 뒤로 출발하는 n 편 — 오늘(운행일) 다니는 것만(열차의 운행일). left: 오늘 남은 편 수. 남은 편이 없으면 다음 날 첫 편을 first 로
function nextRides(list, now = new Date(), n = 4) {
  const sv = serviceNow(now);
  const left = list.filter(x => icRunsOn(x.runDay, sv.day) && x.dep >= sv.min);
  if (left.length) return { list: left.slice(0, n), first: null, left: left.length };
  const nx = new Date(sv.day.getFullYear(), sv.day.getMonth(), sv.day.getDate() + 1);
  return { list: [], first: list.find(x => icRunsOn(x.runDay, nx)) || null, left: 0 };
}
// ‘2시간 30분’·‘45분’
const icDur = m => (!isFinite(m) ? '' : m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`);
const ICTT_KEY = 'gilnavi.ictt';
function icttStore() {
  try { const j = JSON.parse(localStorage.getItem(ICTT_KEY) || 'null'); if (j && j.v === 1 && j.m) return j; } catch (e) { /* 새로 */ }
  return { v: 1, m: {} };
}
// 한 짝(a → b)의 시간표: kind 'rail' | 'exp'(고속, 4) | 'city'(시외, 6). 날것(result)을 7일 받아 둔다. 다니는 편이 없으면 null
async function pairTimes(kind, a, b, signal) {
  const k = `${kind}:${a.id}-${b.id}`, hit = icttStore().m[k];
  let res = hit && Date.now() - hit.t < 7 * HUB_DAY ? hit.r : undefined;
  if (res === undefined) {
    let keep = true;
    try {
      const j = kind === 'rail' ? await odGet('trainServiceTime', { startStationID: a.id, endStationID: b.id }, signal)
        : await odGet('searchInterBusSchedule', { startStationID: a.id, endStationID: b.id, stationClass: kind === 'exp' ? 4 : 6 }, signal);
      res = (j && j.result) || null;
    } catch (e) {
      if ((signal && signal.aborted) || ['key', 'quota', 'net'].includes(e.kind)) throw e;
      res = null;                        // 이 짝은 다니는 편이 없다(-98·검색 결과 없음 — 받아 둔다). 다른 오류는 받아 두지 않고 다음 짝으로
      keep = e.kind === 'near' || e.kind === 'none';
    }
    if (!keep) return null;
    const c = icttStore();
    c.m[k] = { t: Date.now(), r: res };
    c.m = Object.fromEntries(Object.entries(c.m).sort((x, y) => y[1].t - x[1].t).slice(0, 24));
    try { localStorage.setItem(ICTT_KEY, JSON.stringify(c)); } catch (e) { /* 꽉 차면 두지 않는다 */ }
  }
  const list = res ? (kind === 'rail' ? parseTrainTimes(res) : parseBusTimes(res)) : [];
  return list.length ? list : null;
}
// 출발 쪽·도착 쪽 곳들 → 가까운 짝부터(두 곳 거리 합) 물어 처음 다니는 짝 { from, to, list } — 없으면 null
async function icSchedule(kind, os, ds, signal) {
  const pairs = [];
  for (const a of os) for (const b of ds) if (a.id !== b.id) pairs.push([a, b]);
  pairs.sort((x, y) => (x[0].d + x[1].d) - (y[0].d + y[1].d));
  for (const [a, b] of pairs.slice(0, 4)) {
    const list = await pairTimes(kind, a, b, signal);
    if (list) return { from: a, to: b, list };
  }
  return null;
}
