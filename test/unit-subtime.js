// 지하철 열차 시간(v4.2) 단위 시험: node test/unit-subtime.js
//  · 오늘이 평일·토요일·휴일 중 무엇인지(공휴일·대체공휴일·설·추석, 새벽 3시 전은 전날 운행)
//  · ODsay 시간표 읽기(‘34(성수) 52(성수)’, 24·25시, 급행, 새 형식 WeekList), 다음 열차·남은 시간·시각·방면 이름
//  · 반경 검색 결과에서 그 역 고르기(이름·노선·거리), ODsay 노선 번호 → 이 앱 노선, 지도 앱 주소
//  · 받기와 받아 두기(가짜 fetch·localStorage): 처음만 묻고 다음엔 이 기기에서, 오래되면 다시, 예전 형식이 안 되면 새 형식, 키 오류
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const mem = new Map();
const localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const calls = [];
let route = () => ({});
const fetch = async url => { calls.push(url); const b = route(url); return { ok: true, status: 200, text: async () => JSON.stringify(b) }; };
const store = { settings: { odsayKey: 'TEST/key+=' } };
const X = load(['00-util', '01-geo', '05c-transit', '07g-subwaydata', '07h-subway', '07i-subtime'], { store, localStorage, fetch, AbortController });
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const ta = async (name, fn) => { try { await fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const J = x => JSON.parse(JSON.stringify(x));
const D = J(X.SUBWAY_DATA);
const find = (name, line) => D.st.findIndex(s => s[0] === name && (!line || s[3].some(li => D.lines[li][0] === line)));
const lineNo = name => D.lines.findIndex(l => l[0] === name);
const at = s => new Date(s);                   // 지역 시각으로 읽고 지역 시각으로 견주므로 시간대와 관계없다
const CITY = find('시청', '1호선');

(async () => {
  console.log('평일·토요일·휴일');
  t('2026-12-02(수) 평일, 12-05(토) 토요일, 12-06(일)·12-25(성탄절) 휴일', () =>
    assert.deepStrictEqual(['2026-12-02', '2026-12-05', '2026-12-06', '2026-12-25'].map(d => X.dayKindOf(at(d + 'T12:00'))), ['ord', 'sat', 'sun', 'sun']));
  t('설·추석 연휴(토요일이어도 휴일), 대체공휴일, 선거일, 2028년 어린이날(날짜가 정해진 공휴일)', () =>
    assert.deepStrictEqual(['2026-02-17', '2026-09-26', '2026-10-05', '2027-02-09', '2026-06-03', '2028-05-05'].map(d => X.dayKindOf(at(d + 'T12:00'))), ['sun', 'sun', 'sun', 'sun', 'sun', 'sun']));
  // 2026년부터 공휴일이 된 노동절·제헌절과 2027년 대체공휴일(v7.0) — 한국천문연구원 2027년 월력요항
  t('노동절·제헌절과 2027년 대체공휴일(5/3·7/19)', () =>
    assert.deepStrictEqual(['2027-05-01', '2027-05-03', '2027-05-04', '2027-07-17', '2027-07-19', '2027-07-20', '2027-06-07', '2028-05-01'].map(d => X.dayKindOf(at(d + 'T12:00'))), ['sun', 'sun', 'ord', 'sun', 'sun', 'ord', 'ord', 'sun']));
  t('지금: 수요일 14:24:30 → 평일, 864.5분', () => { const v = J(X.serviceNow(at('2026-12-02T14:24:30'))); assert.deepStrictEqual([v.kind, v.min, v.nextKind], ['ord', 864.5, 'ord']); });
  t('새벽 3시 전은 전날 운행: 목요일 01:30 → 수요일(평일) 1530분, 토요일 00:20 → 금요일 1460분·다음 날 토요일', () => {
    const a = J(X.serviceNow(at('2026-12-03T01:30:00'))), b = J(X.serviceNow(at('2026-12-05T00:20:00')));
    assert.deepStrictEqual([a.kind, a.min, b.kind, b.min, b.nextKind], ['ord', 1530, 'ord', 1460, 'sat']);
    assert.strictEqual(new Date(a.day).getDate(), 2);
  });
  t('새벽 3시 10분은 그날 운행(첫차 전)', () => assert.strictEqual(J(X.serviceNow(at('2026-12-03T03:10:00'))).min, 190));

  console.log('시간표 읽기');
  t('‘34(성수) 52(성수)’(23시) → 1414·1432분', () => assert.deepStrictEqual(J(X.parseTtList('34(성수) 52(성수)', 23)), [[1414, '성수'], [1432, '성수']]));
  t('24시(밤 0시)·25시(밤 1시), Idx 0 도 밤으로', () => assert.deepStrictEqual(J([X.parseTtList('10(성수)', 24), X.parseTtList('5(삼성)', 25), X.parseTtList('7(성수)', 0)]), [[[1450, '성수']], [[1505, '삼성']], [[1447, '성수']]]));
  t('‘05:30(광운대) 00:10(성수)’ 꼴도', () => assert.deepStrictEqual(J(X.parseTtList('05:30(광운대) 00:10(성수)', 5)), [[330, '광운대'], [1450, '성수']]));
  t('빈 글·이상한 글', () => assert.deepStrictEqual(J([X.parseTtList('', 5), X.parseTtList(null, 5), X.parseTtList('막차', 5)]), [[], [], []]));
  const tt = J(X.parseTimetable(F.odsayTimetable(132).result));
  t('예전 형식(OrdList): 역·노선·방면, 평일 상행 200대(5~24시 × 10)', () => {
    assert.deepStrictEqual([tt.id, tt.name, tt.type, tt.lane, tt.upWay, tt.downWay], [132, '시청', 1, '수도권 1호선', '청량리방면', '서울역 방면']);
    assert.strictEqual(tt.ord.up.length, 200);
    assert.deepStrictEqual(tt.ord.up.slice(0, 2), [[303, '광운대', 0], [309, '청량리', 0]]);
  });
  t('급행(expList)은 차례에 맞춰 끼우고 표시(14:28 천안 급행)', () => {
    const d = tt.ord.down.filter(x => x[0] >= 865 && x[0] <= 871);
    assert.deepStrictEqual(d, [[865, '인천', 0], [868, '천안', 1], [871, '인천', 0]]);
  });
  t('토요일·휴일 시간표', () => { assert.deepStrictEqual(tt.sat.up.slice(0, 2), [[305, '광운대', 0], [313, '광운대', 0]]); assert.deepStrictEqual(tt.sun.down[0], [306, '인천', 0]); });
  t('새 형식(WeekList)도 평일로', () => assert.deepStrictEqual(J(X.parseTimetable(F.odsayTimetable(132, true).result)).ord.up.slice(0, 1), [[303, '광운대', 0]]));
  t('같은 열차가 보통·급행에 다 있으면 하나(급행)로', () => {
    const r = { stationID: 1, OrdList: { up: { time: [{ Idx: 7, list: '10(가) 20(나)', expList: '20(나)' }] } } };
    assert.deepStrictEqual(J(X.parseTimetable(r)).ord.up, [[430, '가', 0], [440, '나', 1]]);
  });
  t('열차가 없으면 null', () => assert.deepStrictEqual([X.parseTimetable({ stationID: 1 }), X.parseTimetable(null)], [null, null]));

  console.log('다음 열차·남은 시간');
  t('14:24:30 → 상행 14:27·14:33·14:39', () => assert.deepStrictEqual(J(X.nextTrains(tt.ord.up, 864.5)).map(x => x[0]), [867, 873, 879]));
  t('그 분 안의 열차는 남은 것으로(14:27:54 → 14:27), 그 분이 지나면 다음', () => {
    assert.strictEqual(J(X.nextTrains(tt.ord.up, 867.9, 1))[0][0], 867);
    assert.strictEqual(J(X.nextTrains(tt.ord.up, 868, 1))[0][0], 873);
  });
  t('막차 뒤에는 없음', () => assert.deepStrictEqual(J(X.nextTrains(tt.ord.up, 1530)), []));
  t('남은 시간: 곧 도착·2분 뒤·1시간 뒤·1시간 25분 뒤', () => assert.deepStrictEqual([X.waitText(865, 864.5), X.waitText(867, 864.5), X.waitText(924.5, 864.5), X.waitText(950, 864.5)], ['곧 도착', '2분 뒤', '1시간 뒤', '1시간 25분 뒤']));
  t('시각: 14:27, 밤 00:10, 05:30', () => assert.deepStrictEqual([X.hhmm(867), X.hhmm(1450), X.hhmm(330)], ['14:27', '00:10', '05:30']));
  t('방면 이름', () => assert.deepStrictEqual([X.wayLabel('청량리방면', 'up'), X.wayLabel('서울역 방면', 'down'), X.wayLabel('내선순환', 'up'), X.wayLabel('인천', 'down'), X.wayLabel('', 'up'), X.wayLabel('', 'down')],
    ['청량리 방면', '서울역 방면', '내선순환', '인천 방면', '상행', '하행']));

  console.log('역 고르기·노선·지도 앱');
  t('ODsay 노선 번호 → 이 앱 노선(2 → 2호선, 71 → 부산 1호선, 117 → 신림선), 모르면 이름으로', () => {
    assert.deepStrictEqual([X.odLineIdx(2), X.odLineIdx(71), X.odLineIdx(117), X.odLineIdx(999, '수도권 신분당선'), X.odLineIdx(999, '모르는선')],
      [lineNo('2호선'), lineNo('부산 1호선'), lineNo('신림선'), lineNo('신분당선'), -1]);
  });
  t('역 이름 견주기: 괄호·‘역’·띄어쓰기 빼기', () => assert.deepStrictEqual([X.stKey('총신대입구(이수)'), X.stKey('서울역'), X.stKey('디지털 미디어시티')], ['총신대입구', '서울', '디지털미디어시티']));
  t('반경 검색에서 시청역: 1호선 132·2호선 201(같은 노선의 더 먼 999, 을지로입구, 버스 정류장은 뺌), 노선 차례', () => {
    const v = J(X.pickOdStations(F.odsayPoint().result.station, CITY));
    assert.deepStrictEqual(v.map(x => [x.id, D.lines[x.li][0]]), [[132, '1호선'], [201, '2호선']]);
    assert(v.every(x => x.d < 200), JSON.stringify(v));
  });
  t('이름이 다르면 200m 안의 역만, 없으면 빈 목록', () => {
    const list = [{ stationClass: 2, stationName: '다른이름', stationID: 7, type: 2, laneName: '수도권 2호선', x: 126.97624, y: 37.56500 },
      { stationClass: 2, stationName: '먼역', stationID: 8, type: 1, laneName: '수도권 1호선', x: 126.99, y: 37.57 }];
    assert.deepStrictEqual(J(X.pickOdStations(list, CITY)).map(x => x.id), [7]);
    assert.deepStrictEqual(J(X.pickOdStations([], CITY)), []);
  });
  t('지도 앱 주소: 시청역(카카오맵 검색·앱은 역 자리 곁, 네이버 지도)', () => {
    const L = J(X.stationLinks(CITY, 'https://example.test/nav/'));
    assert.strictEqual(L.q, '시청역');
    assert.strictEqual(L.kakaoWeb, 'https://map.kakao.com/link/search/%EC%8B%9C%EC%B2%AD%EC%97%AD');
    assert.strictEqual(L.kakaoApp, 'kakaomap://search?q=%EC%8B%9C%EC%B2%AD%EC%97%AD&p=37.564370,126.976240');
    assert(L.kakaoIntent.startsWith('intent://search?q=%EC%8B%9C%EC%B2%AD%EC%97%AD&p=37.564370,126.976240#Intent;scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url=https%3A%2F%2Fmap.kakao.com'), L.kakaoIntent);
    assert.strictEqual(L.naverApp, 'nmap://search?query=%EC%8B%9C%EC%B2%AD%EC%97%AD&appname=https%3A%2F%2Fexample.test%2Fnav%2F');
    assert.strictEqual(L.naverWeb, 'https://map.naver.com/p/search/%EC%8B%9C%EC%B2%AD%EC%97%AD');
  });
  t('수도권 밖은 도시 이름을 붙여 찾기(부산 서면역)', () => assert.strictEqual(J(X.stationLinks(find('서면'))).q, '부산 서면역'));

  console.log('받기·받아 두기(가짜 서버)');
  let oldFails = false;
  route = url => {
    if (!/apiKey=TEST%2Fkey%2B%3D/.test(url)) return { error: [{ code: '500', message: '[ApiKeyAuthFailed] ApiKey authentication failed.' }] };
    if (/pointSearch/.test(url)) return F.odsayPoint();
    const id = +/stationID=(\d+)/.exec(url)[1];
    if (/subwayTimeTable/.test(url) && oldFails) return { error: [{ code: '-8', message: '필수 입력값 형식 및 범위 오류' }] };
    return F.odsayTimetable(id, /searchSubwaySchedule/.test(url));
  };
  await ta('처음: 반경 검색 1번(600m·지하철만) + 노선마다 시간표(급행 포함)', async () => {
    const v = J(await X.stationTimetables(CITY));
    assert.deepStrictEqual(v.map(x => [x.id, x.tt.lane]), [[132, '수도권 1호선'], [201, '수도권 2호선']]);
    assert.strictEqual(calls.length, 3);
    assert(/pointSearch\?lang=0&x=126\.976240&y=37\.564370&radius=600&stationClass=2&apiKey=/.test(calls[0]), calls[0]);
    assert(calls.slice(1).every(u => /subwayTimeTable\?lang=0&stationID=\d+&showExpressTime=1&apiKey=/.test(u)), calls.join('\n'));
  });
  await ta('다음엔 이 기기에 받아 둔 것(서버에 묻지 않음)', async () => {
    await X.stationTimetables(CITY);
    assert.strictEqual(calls.length, 3);
    const c = JSON.parse(mem.get(X.SUBTT_KEY));
    assert.deepStrictEqual([Object.keys(c.st), Object.keys(c.tt).sort()], [[String(CITY)], ['132', '201']]);
  });
  await ta('시간표가 7일 넘으면 다시 받는다(역 번호는 30일)', async () => {
    const c = JSON.parse(mem.get(X.SUBTT_KEY));
    c.tt['132'].t -= 8 * 864e5; c.st[CITY].t -= 8 * 864e5;
    mem.set(X.SUBTT_KEY, JSON.stringify(c));
    await X.stationTimetables(CITY);
    assert.deepStrictEqual(calls.slice(3).map(u => /api\/(\w+)/.exec(u)[1] + (/stationID=(\d+)/.exec(u) || ['', ''])[1]), ['subwayTimeTable132']);
  });
  await ta('예전 형식이 오류면 새 형식(searchSubwaySchedule)으로', async () => {
    mem.clear(); calls.length = 0; oldFails = true;
    const v = J(await X.stationTimetables(CITY));
    oldFails = false;
    assert.deepStrictEqual(v.map(x => x.tt.ord.up.length), [200, 240]);
    assert.deepStrictEqual(calls.map(u => /api\/(\w+)/.exec(u)[1]), ['pointSearch', 'subwayTimeTable', 'subwayTimeTable', 'searchSubwaySchedule', 'searchSubwaySchedule']);
  });
  await ta('시간표가 없는 노선은 그 노선만 오류(다른 노선은 그대로)', async () => {
    mem.clear(); calls.length = 0;
    const r0 = route;
    route = url => (/stationID=201/.test(url) ? { error: { code: '-99', msg: '검색결과가 없습니다.' } } : r0(url));
    const v = J(await X.stationTimetables(CITY));
    route = r0;
    assert.deepStrictEqual(v.map(x => [x.id, !!x.tt, !!x.err]), [[132, true, false], [201, false, true]]);
  });
  await ta('틀린 키: 통째로 키 오류', async () => {
    mem.clear(); store.settings.odsayKey = 'WRONG';
    await assert.rejects(X.stationTimetables(CITY), e => e.kind === 'key' && /키를 확인하지 못했습니다/.test(e.msg));
  });
  await ta('키가 없으면 묻지 않고 키 오류', async () => {
    store.settings.odsayKey = ''; calls.length = 0;
    await assert.rejects(X.stationTimetables(CITY), e => e.kind === 'key');
    assert.strictEqual(calls.length, 0);
  });

  console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
  process.exit(fails ? 1 : 0);
})();
