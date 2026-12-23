// ───────────────────────── 공공 식당(v6.5): 셈과 찾기 ─────────────────────────
// 공공기관이 운영하는 식당 가운데 일반인도 사 먹을 수 있다고 그 기관이나 정부 누리집에 적힌 곳. 자료는 07j, 화면은 12f.
//  · 앱에 넣어 둔 목록이라 키도 인터넷도 필요 없다. 대신 읽은 날(CANT_DATA.at) 뒤에 바뀐 것은 모른다
//    → 화면마다 ‘가기 전에 전화로 확인’과 그 글로 가는 링크를 둔다
//  · 시간은 [평일, 토, 일, 공휴일]마다 [시작, 끝](분)의 목록이고 빈 목록은 쉬는 날. 깃발 T 는 식사 시간이 적혀 있지 않은 곳(모두 평일에만 한다)

// 검색 칸에 이런 말을 넣으면 ‘공공 식당’을 보여 준다
const CANT_WORDS = /(구내|공공(기관)?|관공서|청사|직원|사내|세무서|법원|도서관|[시구군도]청)\s*식당/;
// 글자는 자료의 깃발 칸과 같다. 앞의 것부터 보여 준다
const CANT_FLAG = {
  Y: ['미리 전화', '가기 전에 문의하거나 예약해야 한다고 적혀 있습니다.'],
  T: ['시간 확인', '식사 시간이 적혀 있지 않습니다. 구내식당은 대개 평일 점심에만 합니다.'],
  M: ['민원인용', '‘민원인’이 이용할 수 있다고 적혀 있습니다. 볼일 없이 식사만 해도 되는지는 전화로 확인하세요.'],
  H: ['병원 방문객용', '병원에 온 사람이 이용하는 곳입니다.'],
  L: ['도서관 이용자용', '도서관을 이용하러 온 사람을 위한 곳입니다. 들어갈 때 이용증이 필요한 곳이 있습니다.'],
  I: ['출입 확인', '들어갈 때 신분증을 보이거나 안내를 받아야 합니다.'],
  P: ['요금 확인', '요금이 적혀 있지 않습니다.'],
  O: ['옛 안내', '오래된 글이라 바뀌었을 수 있습니다.'],
};
// 지역을 줄여 적었으므로 긴 이름으로 찾아도 맞게
const CANT_AREA = {
  서울: '서울특별시', 경기: '경기도', 인천: '인천광역시', 강원: '강원특별자치도 강원도', 충북: '충청북도', 충남: '충청남도', 세종: '세종특별자치시', 대전: '대전광역시',
  전북: '전북특별자치도 전라북도', '광주·전남': '전남광주통합특별시 광주광역시 전라남도', 경북: '경상북도', 경남: '경상남도', 대구: '대구광역시', 부산: '부산광역시', 제주: '제주특별자치도',
};
const CANT_KEPCO = '한국전력공사';

let _cants = null;
function cantAll() {
  if (_cants) return _cants;
  const hm = s => +s.slice(0, 2) * 60 + +s.slice(2), day = s => (s ? s.split(',').map(r => r.split('-').map(hm)) : []);
  return (_cants = CANT_DATA.rows.trim().split('\n').map(line => {
    const [id, name, org, area, addr, spot, lat, lon, time = '', fee = '', fl = '', memo = '', tel = '', src = ''] = line.split('|'), T = time.split(';');      // 줄 끝의 빈 칸은 적지 않았다
    return { id, name, org, area, addr, spot, lat: +lat, lon: +lon, hr: [0, 1, 2, 3].map(i => day(T[i])), rule: T[4] || '', fee, fl, memo, tel, src };
  }));
}
// 그 글이 있는 곳: 번호만 있으면 알리오플러스(재정경제부), nts: 는 국세청 세무서 누리집
const cantUrl = x => (!x.src ? `https://www.alioplus.go.kr/facilities/facltDetail.do?facltSeq=${x.id}&typ=region` : x.src.startsWith('nts:') ? `https://s.nts.go.kr/${x.src.slice(4)}/ad/tsm/lcInfo.do?mi=5593` : x.src);
const cantSrcName = x => (!x.src ? '알리오플러스' : x.src.startsWith('nts:') ? '세무서 누리집' : /mediahub/.test(x.src) ? '서울시 미디어허브' : /eshare/.test(x.src) ? '공유누리' : '공식 누리집');
// 장소 카드에서 연 곳이 목록에 있는 식당인지(저장해 둔 곳은 이름과 자리로)
const cantOf = p => (p ? cantAll().find(x => (p.cant ? x.id === p.cant : x.name === p.name && hav([x.lon, x.lat], [+p.lon, +p.lat]) < 400)) || null : null);

// ── 요일과 시간 ──
const isHoli = d => { const s = ymdOf(d); return KR_HOLI.has(s) || KR_FIXED_HOLI.includes(s.slice(5)); };
const WD_KO = '일월화수목금토', NTH_KO = ['', '첫째', '둘째', '셋째', '넷째', '다섯째'];
// 따로 적힌 쉬는 날: W1 매주 월요일 · N24-1 매월 둘째·넷째 월요일 · E 매달 마지막 평일
function cantRuleOff(rule, d) {
  let m;
  if ((m = rule.match(/^W(\d)$/))) return d.getDay() === +m[1];
  if ((m = rule.match(/^N(\d+)-(\d)$/))) return d.getDay() === +m[2] && m[1].includes(String(Math.ceil(d.getDate() / 7)));
  if (rule === 'E') {
    const e = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    while (e.getDay() === 0 || e.getDay() === 6 || isHoli(e)) e.setDate(e.getDate() - 1);
    return e.getDate() === d.getDate();
  }
  return false;
}
function cantRuleText(rule) {
  let m;
  if ((m = rule.match(/^W(\d)$/))) return `매주 ${WD_KO[m[1]]}요일 쉼`;
  if ((m = rule.match(/^N(\d+)-(\d)$/))) return `매월 ${[...m[1]].map(n => NTH_KO[n]).join('·')} ${WD_KO[m[2]]}요일 쉼`;
  return rule === 'E' ? '매달 마지막 평일 쉼' : '';
}
// 그날 여는 시간들. 일요일이면서 공휴일이면 둘 다 여는 곳만
function cantDay(x, d) {
  const wd = d.getDay(), holi = isHoli(d);
  if (cantRuleOff(x.rule, d) || (holi && wd === 0 && !x.hr[2].length)) return [];
  const L = x.hr[holi ? 3 : wd === 0 ? 2 : wd === 6 ? 1 : 0];
  return wd === 5 && x.fl.includes('F') ? L.filter(r => r[0] < 900) : L;       // F: 금요일 저녁은 하지 않는 곳
}
const cantNoTime = x => !x.hr.some(L => L.length);
// 다음에 여는 날 ‘내일 12:00부터’
function cantNext(x, now) {
  for (let i = 1; i <= 21; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i), L = cantDay(x, d);
    if (L.length) return `${i === 1 ? '내일' : i < 7 ? WD_KO[d.getDay()] + '요일' : `${d.getMonth() + 1}월 ${d.getDate()}일`} ${chgHm(L[0][0])}부터`;
  }
  return '';
}
// 지금 → { st: open 이용 시간 · later 오늘 이따가 · over 오늘은 끝남 · shut 오늘은 쉼 · ask 시간을 모름, text }
function cantOpen(x, now = new Date()) {
  const m = now.getHours() * 60 + now.getMinutes(), rest = now.getDay() % 6 === 0;
  if (cantNoTime(x)) return rest || isHoli(now) ? { st: 'shut', text: '오늘은 쉼' } : m < 840 ? { st: 'ask', text: '시간은 전화로 확인' } : { st: 'over', text: '점심때가 지남 · 시간은 전화로 확인' };
  const L = cantDay(x, now);
  const on = L.find(r => m >= r[0] && m < r[1]), next = L.find(r => m < r[0]);
  if (on) return { st: 'open', text: `지금 이용 시간 · ${chgHm(on[1])}까지` };
  if (next) return { st: 'later', text: `오늘 ${chgHm(next[0])}~${chgHm(next[1])}` };
  if (x.fl.includes('w') && rest && !isHoli(now)) return { st: m < Math.max(...x.hr[0].map(r => r[1])) ? 'ask' : 'over', text: '주말은 전화로 확인' };
  return { st: L.length ? 'over' : 'shut', text: [L.length ? '오늘은 끝남' : '오늘은 쉼', cantNext(x, now)].filter(Boolean).join(' · ') };
}
// 적힌 시간 모두: ‘평일 11:30~13:30, 17:30~19:00’ / ‘토요일·일요일 11:30~13:00’ / ‘공휴일 쉼’ / 따로 쉬는 날
function cantHours(x) {
  if (cantNoTime(x)) return ['적혀 있지 않음'];
  const D = ['평일', '토요일', '일요일', '공휴일'], G = [];
  x.hr.forEach((L, i) => {
    const t = L.map(r => `${chgHm(r[0])}~${chgHm(r[1])}`).join(', '), g = G.find(v => v.t === t);
    if (g) g.d.push(D[i]); else G.push({ t, d: [D[i]] });
  });
  const no = x.fl.includes('w') ? ['토요일', '일요일'] : [], off = (G.find(g => !g.t) || { d: [] }).d.filter(d => !no.includes(d));      // w: 주말이 적혀 있지 않은 곳
  return [...G.filter(g => g.t).map(g => `${g.d.length === 4 ? '매일' : g.d.join('·')} ${g.t}`), off.length ? `${off.join('·')} 쉼` : '', no.length ? '주말은 적혀 있지 않음' : '', cantRuleText(x.rule)].filter(Boolean);
}
const cantMemo = x => [cantNoTime(x) ? '' : cantHours(x)[0], x.fee].filter(Boolean).join(' · ');
const cantFlags = x => Object.keys(CANT_FLAG).filter(k => x.fl.includes(k));

// ── 목록 ── p 가까운 순서의 기준(없으면 자료의 차례), q 이름·지역으로 거르기, today 오늘 먹을 수 있는 곳만, off 숨긴 번호
function cantList(p, { q = '', today = false, now = new Date(), off = [] } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean), P = p ? [+p.lon, +p.lat] : null;
  const L = [];
  for (const x of cantAll()) {
    if (off.includes(x.id)) continue;
    if (words.length) {      // 띄어쓰기 없이 친 말도 찾되, 짧은 말은 낱말 사이에 걸치지 않게(‘전남’이 ‘한전 남서울본부’에 맞지 않도록)
      const hay = `${x.name} ${x.org} ${x.area} ${CANT_AREA[x.area] || ''} ${x.addr} 구내식당 공공식당`.toLowerCase(), tight = squash(hay);
      if (!words.every(w => hay.includes(w) || (w.length > 3 && tight.includes(w)))) continue;
    }
    const o = cantOpen(x, now);
    if (today && (o.st === 'over' || o.st === 'shut')) continue;
    L.push({ ...x, o, d: P ? hav([x.lon, x.lat], P) : null });
  }
  return P ? L.sort((a, b) => a.d - b.d) : L;
}
// 장소 카드·즐겨찾기에 쓰는 꼴
const cantPlace = x => ({ cant: x.id, near: true, name: x.name, addr: [x.addr, x.spot].filter(Boolean).join(' '), lat: x.lat, lon: x.lon, cat: '공공 식당', memo: cantMemo(x) });

// 브이월드 키가 있으면 주소로 자리를 다시 찾는다(목록의 자리는 지도 자료에서 이웃 번지로 어림한 곳이 있다).
// 찾은 자리가 멀면(2km 넘게) 다른 고장의 같은 길 이름일 수 있어 쓰지 않는다
async function cantFix(x, signal) {
  if (!vwKey()) return null;
  const r = await vwCall('search', { service: 'search', request: 'search', version: '2.0', crs: 'EPSG:4326', size: 10, page: 1, query: x.addr.replace(/\s*\(.*\)$/, ''), type: 'address', category: 'road' }, signal);
  const L = ((r && r.items) || []).map(it => vwItem(it, 'road')).filter(Boolean).map(q => ({ lat: q.lat, lon: q.lon, d: hav([q.lon, q.lat], [x.lon, x.lat]) })).sort((a, b) => a.d - b.d);
  return L.length && L[0].d < 2000 ? L[0] : null;
}
