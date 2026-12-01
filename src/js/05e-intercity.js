// ───────────────────────── 기차·고속버스·시외버스(v4.5) ─────────────────────────
// 먼 길(곧은 거리 40km 이상)을 대중교통으로 볼 때와 기차역·버스터미널 장소 카드에서 공식 예매 앱·누리집으로 넘긴다.
//  · 예매 조건(날짜·역·편)을 앱에 넘기는 공개된 방법은 없어 앱 첫 화면만 연다(여정·개인정보는 주소에 넣지 않는다).
//    기차: 코레일톡(KTX·ITX·무궁화 — com.korail.talk)·SRT(수서·동탄·평택지제 — kr.co.srail.newapp)
//    고속·시외버스: 티머니GO(kr.co.tmoney.tia)
//    컴퓨터는 누리집: 코레일 letskorail.com · SRT etk.srail.kr · 고속버스 kobus.co.kr · 시외버스 txbus.t-money.co.kr
//    안드로이드는 intent 로 앱을 연다(없으면 플레이 스토어), 아이폰은 앱 스토어 쪽(설치되어 있으면 ‘열기’).
//  · ODsay 키가 있으면 출발지·도착지 곁(20km 안 — 안 되면 8km)의 기차역(stationClass 3)·고속버스터미널(4)·시외버스터미널(6)을
//    pointSearch 로 찾아 종류마다 가까운 둘씩 보이고, 누르면 그 장소 카드(여기로 길 안내·택시·예매). 30일 이 기기에 둔다.
const IC_MIN_M = 40000;          // 이보다 먼 길(곧은 거리)이면 대중교통 화면에 ‘기차·고속버스·시외버스’ 칸
const BOOK = {
  korail: { name: '코레일톡', sub: 'KTX·ITX·무궁화', pkg: 'com.korail.talk', ios: 'https://apps.apple.com/kr/app/id1000558562', web: 'https://www.letskorail.com/', webName: '코레일' },
  srt: { name: 'SRT', sub: '수서·동탄·평택지제', pkg: 'kr.co.srail.newapp', ios: 'https://apps.apple.com/kr/app/id1350286957', web: 'https://etk.srail.kr/', webName: 'SRT' },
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
  if (kinds.includes('rail')) out.push(...(env.mobile ? [app('korail'), app('srt')] : [web('korail'), web('srt')]));
  if (kinds.includes('bus')) out.push(...(env.mobile ? [app('bus')] : [web('kobus'), web('txbus')]));
  return out;
}

// 기차(KTX·SRT·ITX·무궁화 등 시외로 가는 열차)가 서는 큰 역 이름 — 장소 카드에 기차 예매 단추를 단다
const RAIL_HUBS = new Set(('서울 용산 영등포 광명 수원 수서 동탄 평택지제 평택 천안아산 천안 아산 온양온천 오송 조치원 청주 대전 서대전 신탄진 '
  + '김천구미 김천 구미 영동 옥천 황간 추풍령 왜관 동대구 대구 서대구 경산 청도 밀양 삼랑진 물금 화명 구포 사상 부산 부전 센텀 신해운대 기장 '
  + '신경주 경주 울산 태화강 북울산 남창 포항 영덕 진영 창원중앙 창원 마산 함안 진주 하동 광양 '
  + '공주 논산 계룡 익산 김제 정읍 장성 광주송정 광주 나주 목포 전주 남원 곡성 구례구 순천 여천 여수엑스포 보성 벌교 '
  + '청량리 상봉 덕소 양평 용문 원주 서원주 만종 횡성 둔내 평창 진부 강릉 정동진 묵호 동해 삼척 제천 단양 풍기 영주 안동 의성 영천 '
  + '충주 음성 증평 오근장 홍성 예산 서천 장항 군산 춘천 남춘천 가평 청평').split(' '));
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
