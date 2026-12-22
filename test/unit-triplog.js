// 주행 기록 찾기·월별 거리·백업 자동 저장·중간까지만 있는 길(v6.2): node test/unit-triplog.js
process.env.TZ = 'Asia/Seoul';
const assert = require('assert');
const load = require('./load');
const X = load(['00-util', '01-geo', '02-store', '05-route', '13b-history', '13e-triplog'], { ENV: { inapp: false } });
let fails = 0, n = 0;
const t = (name, fn) => { try { const s = fn(); n++; console.log('  ok  ', name + (s ? ' — ' + s : '')); } catch (e) { fails++; console.log('  FAIL', name, '\n       ', e.message); } };
const at = s => new Date(s.replace(' ', 'T') + ':00+09:00').getTime();
const NOW = new Date(at('2026-12-22 14:00'));                    // 화요일
let k = 0;
const trip = (when, from, dest, o = {}) => ({ id: 't' + (++k), ts: at(when), end: at(when) + 1800e3, pred: 1500, act: 1800, dist: 12000, len: 12000, arrived: true, mode: 'car',
  from: { name: from, lat: 37.5, lon: 127 }, dest: { name: dest, lat: 37.6, lon: 127.1 }, roads: ['가온로', '도시고속화도로'], ...o });
const T = {
  a: trip('2025-02-12 08:10', '집', '회사'),
  b: trip('2025-12-05 08:12', '집', '회사', { roads: ['세종대로'] }),
  c: trip('2026-01-31 19:00', '회사', '집'),
  d: trip('2026-02-01 10:00', '집', '대학로 카페', { len: 3200 }),
  e: trip('2026-11-28 15:30', '출발지', '가온포구 종합어시장', { free: true, roads: [] }),
  f: trip('2026-12-05 09:00', '집', '누리타운 2차', { arrived: false, cut: true }),       // 토
  g: trip('2026-12-14 08:05', '집', '회사'),                                              // 지난주 월
  h: trip('2026-12-20 11:00', '집', '5일장', { mode: 'walk', arrived: false }),            // 일
  i: trip('2026-12-21 08:07', '집', '회사', { roads: ['가온로', '3월로'] }),               // 어제(월)
  j: trip('2026-12-22 07:55', '집', '회사'),                                              // 오늘
};
const ALL = Object.values(T), nm = L => Object.keys(T).filter(key => L.includes(T[key])).join('');
const find = q => nm(X.findTrips(ALL, q, NOW));
const is = (q, want) => assert.strictEqual(find(q), want, `‘${q}’ → ${find(q)} (바라는 것 ${want})`);

console.log('찾기');
t('곳 이름·도로(띄어쓰기 무시, 낱말 모두)', () => {
  is('카페', 'd'); is('대학로카페', 'd'); is('대학로 카페', 'd'); is('세종대로', 'b'); is('종합 어시장', 'e');
  is('집 회사', 'abcgij'); is('집 → 회사', 'abcgij'); is('회사 세종', 'b'); is('없는 곳', ''); is('', 'abcdefghij'); is('   ', 'abcdefghij');
});
t('달: 2월이 12월에 걸리지 않음, 해·날과 함께', () => {
  is('12월', 'bfghij'); is('2월', 'ad'); is('1월', 'c'); is('2025년 12월', 'b'); is('25년 12월', 'b'); is('2026년12월5일', 'f'); is('12월 5일', 'bf'); is('5일', 'bf');
  is('2025년', 'ab'); is('11월 12월', 'befghij');
});
t('숫자로 쓴 날짜', () => { is('12/5', 'bf'); is('12.5', 'bf'); is('2026-12-05', 'f'); is('2026.12', 'fghij'); is('2025/12', 'b'); });
t('오늘·어제·주·달·해·요일·오전', () => {
  is('오늘', 'j'); is('어제', 'i'); is('이번 주', 'ij'); is('이번주', 'ij'); is('지난주', 'gh'); is('지난 주 회사', 'g'); is('이번 달', 'fghij'); is('지난달', 'e');
  is('올해', 'cdefghij'); is('작년', 'ab'); is('토요일', 'cef'); is('토요일 일요일', 'cdefh'); is('주말', 'cdefh'); is('12월 평일', 'bgij'); is('오후', 'ce'); is('12월 토요일', 'f');
});
t('날짜처럼 생긴 이름은 이름으로(5일장·3월로), 달·날이 아닌 수도', () => { is('5일장', 'h'); is('3월로', 'i'); is('13월', ''); is('45일', ''); });
t('도보·기록만·끝나지 않은 주행', () => { is('도보', 'h'); is('기록만', 'e'); is('안내 없이', 'e'); is('앱이 닫혀', 'f'); is('중간에', 'h'); });
t('한글을 치는 중에도 목록이 비지 않음(낱자·받침)', () => { is('카페ㅇ', 'd'); is('대ㅎ', 'bd'); is('댛', 'bd'); is('회삳', 'abcgij'); is('ㅎ', 'abcdefghij'); });
t('집·회사는 등록한 이름·주소로도, 즐겨찾는 경로 이름으로도', () => {
  X.store.home = { name: '우리집', addr: '가상구 가온로3가길 7', lat: 37.5, lon: 127 }; X.store.work = { name: '가상 사무동', addr: '가상구 정문길', lat: 37.6, lon: 127.1 };
  is('사무동', 'abcgij'); is('가온로3가길', 'abcdfghij');
  X.store.froutes = [{ id: 'r1', name: '북문으로 출근', tripId: T.g.id, pri: true, memo: '비 오는 날' }];
  is('북문', 'g'); is('비 오는', 'g');
  X.store.home = X.store.work = null; X.store.froutes = [];
});

console.log('월별 거리');
t('빈 달도 넣어 요즘 달 먼저, 번·거리·시간', () => {
  const M = X.monthSums(ALL);
  assert.strictEqual(M.length, 23); assert.strictEqual(M[0].k, '2026-12'); assert.strictEqual(M[22].k, '2025-02');
  assert.deepStrictEqual([M[0].n, M[0].dist, M[0].act], [5, 60000, 9000]);
  assert(M.some(x => x.k === '2026-03' && x.n === 0) && M.reduce((s, x) => s + x.n, 0) === 10);
  assert.deepStrictEqual([...X.monthSums([])], []);
});
t('달 끝·해 끝은 휴대폰 시각대로(1월 31일 밤 → 1월)', () => { const M = X.monthSums([trip('2026-01-31 23:50', '집', '회사'), trip('2026-02-01 00:10', '집', '회사')]); assert.deepStrictEqual([...M.map(x => x.k + ':' + x.n)], ['2026-02:1', '2026-01:1']); });
t('천 km 넘으면 쉼표', () => { assert.strictEqual(X.kmStr(12345678), '12,346km'); assert.strictEqual(X.kmStr(999600), '1,000km'); assert.strictEqual(X.kmStr(612300), '612km'); assert.strictEqual(X.kmStr(3240), '3.2km'); });

console.log('백업 파일 자동 저장');
const DAY = 86400000, S = X.store;
const setTrips = L => { X.ARCH.ready = true; X.ARCH.list.length = 0; X.ARCH.byId.clear(); L.forEach(x => X.archMem(x)); };
t('끄면 하지 않음 · 기록이 없으면 하지 않음 · 켜고 처음이면 바로', () => {
  setTrips(ALL); S.meta = {}; S.settings.autoBackup = 'off'; assert(!X.backupDue(+NOW));
  S.settings.autoBackup = 'week'; assert(X.backupDue(+NOW)); setTrips([]); assert(!X.backupDue(+NOW)); setTrips(ALL);
});
t('매주: 7일(6시간 봐줌) 지나고 새 주행이 있을 때만', () => {
  S.meta.bk = { t: +NOW, n: 10, mark: X.backupMark() };
  assert(!X.backupDue(+NOW + 8 * DAY), '달라진 것이 없음');
  X.archMem(trip('2026-12-23 08:00', '집', '회사'));
  assert(!X.backupDue(+NOW + 5 * DAY), '아직 5일'); assert(X.backupDue(+NOW + 7 * DAY - 5 * 3600e3), '7일(5시간 이르게)'); assert(X.backupDue(+NOW + 20 * DAY));
});
t('매달: 30일. 즐겨찾는 경로·우선 경로가 바뀐 것도 새 내용', () => {
  S.settings.autoBackup = 'month'; S.meta.bk = { t: +NOW, n: 11, mark: X.backupMark() };
  S.froutes = [{ id: 'r1', name: '출근' }];
  assert(!X.backupDue(+NOW + 20 * DAY) && X.backupDue(+NOW + 30 * DAY));
  S.meta.bk.mark = X.backupMark(); assert(!X.backupDue(+NOW + 31 * DAY)); S.froutes[0].pri = true; assert(X.backupDue(+NOW + 31 * DAY));
  S.froutes = [];
});
t('시계가 뒤로 갔거나 저장한 때가 이상하면 다시 저장', () => { S.meta.bk = { t: +NOW + 90 * DAY, mark: X.backupMark() }; assert(X.backupDue(+NOW)); S.meta.bk = { t: 'x' }; assert(X.backupDue(+NOW)); });
t('카카오톡 같은 앱 안 화면에서는 하지 않음', () => {
  const Y = load(['00-util', '01-geo', '02-store', '05-route', '13b-history', '13e-triplog'], { ENV: { inapp: true } });
  Y.ARCH.ready = true; ALL.forEach(x => Y.archMem(x)); Y.store.settings.autoBackup = 'week'; assert(!Y.backupDue(+NOW));
});

console.log('중간까지만 있는 길');
const line = [[127, 37.5], [127.02, 37.5], [127.04, 37.5]], dest = { name: '회사', lat: 37.5, lon: 127.08 };
t('끊긴 기록: 도착지까지 모자란 거리와 어떻게 되는지', () => {
  const s = X.cutText({ arrived: false, cut: true, dest }, line);
  assert(/^길이 중간까지만 있습니다 — 도착지 ‘회사’까지 3\.5km 모자랍니다\./.test(s) && /보통 길로/.test(s), s);
  return s;
});
t('도착한 기록·도착지 300 m 안에서 끝난 기록은 알리지 않음', () => {
  assert.strictEqual(X.cutText({ arrived: true, dest }, line), '');
  assert.strictEqual(X.cutText({ arrived: false, dest: { ...dest, lon: 127.0425 } }, line), '');
  assert.strictEqual(X.cutText({ arrived: false, dest }, null), '');
});
t('기록만 하며 달리다 앱이 닫힌 것은 ‘있을 수 있습니다’로', () => {
  const z = { name: '', lat: 37.5, lon: 127.04 };
  assert(/중간까지만 있을 수/.test(X.cutText({ arrived: false, cut: true, free: true, dest: z }, line)));
  assert.strictEqual(X.cutText({ arrived: false, free: true, dest: z }, line), '');
});
t('이미 등록한 즐겨찾는 경로: 끊긴 기록에서 만든 것이면 알림(기록을 지웠어도), 경로 화면에서 저장한 것은 아님', () => {
  const r = X.cleanRoute({ id: 'q', name: '출근', from: { lat: 37.5, lon: 127 }, dest, track: X.encodePolyline(line, 5), tripId: 'cut1' });
  setTrips([]); assert(/중간까지만/.test(X.favCutText(r)), '기록을 지움');
  setTrips([{ ...T.a, id: 'cut1', arrived: true }]); assert.strictEqual(X.favCutText(r), '');
  setTrips([{ ...T.a, id: 'cut1', arrived: false, cut: true }]); assert(/3\.5km/.test(X.favCutText(r)));
  delete r.tripId; assert.strictEqual(X.favCutText(r), '');
});
console.log(fails ? `\n${fails}개 실패` : `\nunit-triplog: ${n}개 통과`);
process.exitCode = fails ? 1 : 0;
