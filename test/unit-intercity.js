// 기차·고속버스·시외버스(v4.5·v4.6) 단위 시험: node test/unit-intercity.js
//  · 공식 예매 단추: 안드로이드는 앱 실행 intent(패키지), 아이폰은 앱 스토어, 컴퓨터는 누리집
//  · 기차역·버스터미널 알아보기(장소 카드의 예매 줄), ODsay 반경 검색에서 곁의 역·터미널 고르기, 받기·받아 두기·반경 줄여 다시
//  · 시간표·요금(v4.6): 시각·걸리는 시간·요금 읽기, 운행일, 열차·버스 시간표 읽기(예전 꼴도), 남은 편·다음 날 첫 편,
//    역 짝 고르기(가까운 짝부터, 편 없는 짝은 받아 두고 넘김), 받아 두기, 오류
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const mem = new Map();
const localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const calls = [];
let route = () => ({});
const fetch = async url => { calls.push(url); const b = route(url); return { ok: true, status: 200, text: async () => JSON.stringify(b) }; };
const store = { settings: { odsayKey: 'TEST/key+=' } };
const X = load(['00-util', '01-geo', '05c-transit', '05j-quickexit', '07l-exitdoors', '05e-intercity', '07g-subwaydata', '07h-subway', '07i-subtime'], { store, localStorage, fetch, AbortController });
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const ta = async (name, fn) => { try { await fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const J = x => JSON.parse(JSON.stringify(x));

(async () => {
  console.log('공식 예매 단추');
  // v7.0: 2026-09-01 열차부터 SRT 노선도 코레일+(옛 코레일톡)에서 예매한다 → SRT 단추를 뺐다
  t('안드로이드: 코레일+·티머니GO 앱 실행(intent — 없으면 플레이 스토어), SRT 단추 없음', () => {
    const b = J(X.bookingTargets(['rail', 'bus'], { android: true, mobile: true }));
    assert.deepStrictEqual(b.map(x => [x.name, x.sub]), [['코레일+', 'KTX(수서 포함)·ITX·무궁화'], ['티머니GO', '고속·시외버스']]);
    assert.deepStrictEqual(b.map(x => x.href), ['com.korail.talk', 'kr.co.tmoney.tia'].map(p => `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${p};end`));
    assert(b.every(x => !x.blank));
  });
  t('아이폰: 앱 스토어(새 창)', () => {
    const b = J(X.bookingTargets(['rail', 'bus'], { android: false, mobile: true }));
    assert.deepStrictEqual(b.map(x => x.href), ['https://apps.apple.com/kr/app/id1000558562', 'https://apps.apple.com/kr/app/id1483433931']);
    assert(b.every(x => x.blank));
  });
  t('컴퓨터: 누리집 — 코레일·고속버스·시외버스', () => {
    const b = J(X.bookingTargets(['rail', 'bus'], { android: false, mobile: false }));
    assert.deepStrictEqual(b.map(x => [x.name, x.href]), [['코레일', 'https://www.korail.com/'], ['고속버스', 'https://www.kobus.co.kr/'], ['시외버스', 'https://txbus.t-money.co.kr/']]);
  });
  t('기차만·버스만', () => {
    assert.deepStrictEqual(J(X.bookingTargets(['rail'], { mobile: false })).map(x => x.key), ['korail']);
    assert.deepStrictEqual(J(X.bookingTargets(['bus'], { mobile: true, android: true })).map(x => x.key), ['bus']);
  });

  console.log('기차역·버스터미널 알아보기');
  t('기차역: 검색의 ‘역’(천안아산역·서울역), 노선도의 지하철역(서울역), ODsay 의 기차역', () => {
    assert(X.isRailStation({ name: '천안아산역', cat: '역' }));
    assert(X.isRailStation({ name: '서울역', cat: '역' }));
    assert(X.isRailStation({ name: '서울역', cat: '지하철역', sub: 36 }));
    assert(X.isRailStation({ name: '가온역', cat: '기차역' }));
    assert(X.isRailStation({ name: '동대구역', cat: '' }));
  });
  t('새로 생긴 노선의 역(v7.0): 중부내륙선·동해선·서해선·목포보성선', () => {
    for (const n of ['문경역', '수안보온천역', '울진역', '후포역', '합덕역', '신보성역', '해남역']) assert(X.isRailStation({ name: n, cat: '역' }), n);
    assert(X.isRailStation({ name: '판교역', cat: '지하철역', sub: 10 }));
    assert(!X.isRailStation({ name: '화성시청', cat: '관공서' }));
  });
  t('기차역이 아님: 지하철만 서는 역(강남역·시청역), 역이 아닌 곳', () => {
    assert(!X.isRailStation({ name: '강남역', cat: '역' }));
    assert(!X.isRailStation({ name: '시청역', cat: '지하철역', sub: 35 }));
    assert(!X.isRailStation({ name: '서울시청', cat: '관공서' }));
    assert(!X.isRailStation(null));
  });
  t('버스터미널: 동서울터미널·부산종합버스터미널·센트럴시티터미널, ODsay 의 터미널', () => {
    assert(X.isBusTerminal({ name: '동서울터미널', cat: '버스터미널' }));
    assert(X.isBusTerminal({ name: '부산종합버스터미널', cat: '' }));
    assert(X.isBusTerminal({ name: '센트럴시티터미널', cat: '버스터미널' }));
    assert(X.isBusTerminal({ name: '가온고속버스터미널', cat: '고속버스터미널' }));
  });
  t('버스터미널이 아님: 여객선·공항 터미널, 차고지', () => {
    assert(!X.isBusTerminal({ name: '인천항 연안여객터미널', cat: '여객터미널' }));
    assert(!X.isBusTerminal({ name: '인천공항 제1여객터미널', cat: '터미널' }));
    assert(!X.isBusTerminal({ name: '가온 버스공영차고지', cat: '버스터미널' }));
  });
  t('장소 카드의 예매 종류', () => assert.deepStrictEqual([X.bookingKinds({ name: '서울역', cat: '역' }), X.bookingKinds({ name: '동서울터미널', cat: '버스터미널' }), X.bookingKinds({ name: '가온카페' })].map(J), [['rail'], ['bus'], []]));

  console.log('곁의 역·터미널(ODsay)');
  const P = { lat: 36.35, lon: 127.38 };
  t('종류마다 가까운 둘(같은 것은 하나, 지하철역은 뺌), 기차역 이름에 ‘역’', () => {
    const v = J(X.pickHubs(F.odsayHubs(P.lon, P.lat).result.station, P));
    assert.deepStrictEqual([v.rail.map(x => x.name), v.exp.map(x => x.name), v.city.map(x => x.name)], [['나래역', '나래남역'], ['나래고속버스터미널', '나래센트럴터미널'], ['나래시외버스터미널']]);
    assert(v.rail[0].d < v.rail[1].d && v.rail[0].d > 800 && v.rail[0].d < 1300, v.rail[0].d);
    assert.deepStrictEqual([v.rail[0].cls, v.exp[0].cls, v.city[0].cls, v.rail[0].id], [3, 4, 6, 3300601]);
  });
  route = url => (/radius=20000/.test(url) && route.small ? { error: [{ code: '-8', message: '필수 입력값 형식 및 범위 오류' }] } : F.odsayHubs(+/x=([\d.]+)/.exec(url)[1], +/y=([\d.]+)/.exec(url)[1]));
  await ta('처음: 반경 20km·기차역·고속·시외(3:4:6)로 한 번', async () => {
    const v = J(await X.intercityHubs(P));
    assert.strictEqual(v.rail[0].name, '나래역');
    assert.strictEqual(calls.length, 1);
    assert(/pointSearch\?lang=0&x=127\.380000&y=36\.350000&radius=20000&stationClass=3%3A4%3A6&apiKey=/.test(calls[0]), calls[0]);
  });
  await ta('다음엔 이 기기에 받아 둔 것(100m 안은 같은 곳)', async () => {
    await X.intercityHubs({ lat: 36.3502, lon: 127.3801 });
    assert.strictEqual(calls.length, 1);
    assert(JSON.parse(mem.get(X.HUB_KEY)).m['36.350,127.380']);
  });
  await ta('20km 반경을 거절하면 8km 로 다시', async () => {
    mem.clear(); calls.length = 0; route.small = true;
    const v = J(await X.intercityHubs(P));
    route.small = false;
    assert.strictEqual(v.exp.length, 2);
    assert.deepStrictEqual(calls.map(u => /radius=(\d+)/.exec(u)[1]), ['20000', '8000']);
  });
  await ta('틀린 키는 그대로 키 오류', async () => {
    mem.clear(); store.settings.odsayKey = 'WRONG';
    const r0 = route; route = () => ({ error: [{ code: '500', message: '[ApiKeyAuthFailed] ApiKey authentication failed.' }] });
    await assert.rejects(X.intercityHubs(P), e => e.kind === 'key');
    route = r0; store.settings.odsayKey = 'TEST/key+=';
  });
  t('먼 길 기준 40km', () => assert.strictEqual(X.IC_MIN_M, 40000));

  console.log('시간표 읽기(v4.6)');
  const at = s => new Date(s);                   // 지역 시각으로 읽고 지역 시각으로 견준다
  t('시각: ‘0754’·‘07:54’·‘7:54’·754·‘07:54:00’ → 분, 새벽 0~2시는 24시대, 못 읽으면 NaN', () => {
    assert.deepStrictEqual(['0754', '07:54', '7:54', 754, '07:54:00', '00:30', '02:59', '03:00', '24:10', '23:59'].map(X.icHm), [474, 474, 474, 474, 474, 1470, 1619, 180, 1450, 1439]);
    assert(['', null, 'x', '7:5', '12:60', '30:00'].every(v => isNaN(X.icHm(v))));
  });
  t('걸리는 시간: 154·‘154’·‘02:34’·‘2시간 34분’·‘45분’ → 분', () => {
    assert.deepStrictEqual([154, '154', '02:34', '2시간 34분', '45분', '3시간'].map(X.icWaste), [154, 154, 154, 154, 45, 180]);
    assert(isNaN(X.icWaste('')) && isNaN(X.icWaste(null)) && isNaN(X.icWaste('곧')));
  });
  t('요금: ‘59,800’·59800·‘59800원’ → 원, 없으면 0', () => assert.deepStrictEqual(['59,800', 59800, '59800원', null, '', '-'].map(X.icWon), [59800, 59800, 59800, 0, 0, 0]));
  t('운행일: 매일·평일·주말·월~금·금~월(넘어감)·토일·금토일·토', () => {
    const WED = at('2026-12-02T12:00'), FRI = at('2026-12-04T12:00'), SAT = at('2026-12-05T12:00'), SUN = at('2026-12-06T12:00'), MON = at('2026-12-07T12:00');
    const on = r => [WED, FRI, SAT, SUN, MON].map(d => X.icRunsOn(r, d));
    assert.deepStrictEqual(on('매일'), [true, true, true, true, true]);
    assert.deepStrictEqual(on(''), [true, true, true, true, true]);
    assert.deepStrictEqual(on('평일'), [true, true, false, false, true]);
    assert.deepStrictEqual(on('주말'), [false, false, true, true, false]);
    assert.deepStrictEqual(on('월~금'), [true, true, false, false, true]);
    assert.deepStrictEqual(on('금~월'), [false, true, true, true, true]);
    assert.deepStrictEqual(on('토일'), [false, false, true, true, false]);
    assert.deepStrictEqual(on('금토일'), [false, true, true, true, false]);
    assert.deepStrictEqual(on('토'), [false, false, true, false, false]);
  });
  const TR = F.odsayTrainTimes(3300101, 3300602).result;
  t('열차 시간표: 출발 차례, 열차 이름·번호, 도착(자정 넘어가면 24시대), 걸리는 시간, 일반실 요금, SRT', () => {
    const v = J(X.parseTrainTimes(TR, at('2026-12-02T14:20')));
    assert.strictEqual(v.length, 37);
    assert.deepStrictEqual(v.slice(0, 2).map(x => [x.dep, x.arr, x.waste, x.what, x.fare]), [[330, 480, 150, 'KTX 100', 59800], [360, 510, 150, '무궁화 101', 28600]]);
    const late = v[v.length - 1], srt = v.find(x => x.cls === 'SRT');
    assert.deepStrictEqual([late.what, late.dep, late.arr], ['무궁화 134', 1350, 1500]);
    assert.deepStrictEqual([srt.what, srt.dep, srt.arr, srt.waste, srt.fare, srt.cls], ['SRT 301', 910, 1055, 145, 52600, 'SRT']);
    assert.strictEqual(v.find(x => x.what === 'KTX 999').runDay, '토일');
  });
  t('열차 요금: 그날이 평일·토요일·일요일(공휴일)이면 generalFare 의 평일·주말·공휴일', () => {
    const fare = d => J(X.parseTrainTimes(TR, at(d))).find(x => x.cls === 'SRT').fare;
    assert.deepStrictEqual(['2026-12-02T14:20', '2026-12-05T14:20', '2026-12-06T14:20', '2026-12-25T14:20', '2026-12-03T01:30'].map(fare), [52600, 54600, 55600, 55600, 52600]);
  });
  t('열차: 시각을 못 읽는 편은 뺌, 걸리는 시간이 없으면 출발·도착으로', () => {
    const v = J(X.parseTrainTimes({ station: [{ trainClass: 'KTX', trainNo: 1, departureTime: '', arrivalTime: '09:00' }, { trainClass: 'ITX-청춘', trainNo: 2, departureTime: '23:40', arrivalTime: '00:50', fare: { general: '9,800' } }] }));
    assert.deepStrictEqual(v.map(x => [x.what, x.dep, x.arr, x.waste, x.fare]), [['ITX-청춘 2', 1420, 1490, 70, 9800]]);
    assert.deepStrictEqual(J(X.parseTrainTimes(null)), []);
  });
  t('버스 시간표: 등급(일반·우등·프리미엄·심야), 걸리는 시간(분), 요금', () => {
    const v = J(X.parseBusTimes(F.odsayBusTimes(4000101, 4000601, 4).result));
    assert.strictEqual(v.length, 26);
    assert.deepStrictEqual(v.slice(0, 3).map(x => [x.dep, x.arr, x.waste, x.what, x.fare]), [[360, 550, 190, '일반', 23100], [400, 590, 190, '우등', 34000], [440, 630, 190, '프리미엄', 44200]]);
    const n = J(X.parseBusTimes({ schedule: [{ departureTime: '0010', wasteTime: 200, busClass: 5, fare: 38000 }, { departureTime: '2350', wasteTime: '', busClass: 4, fare: '27,600' }] }));
    assert.deepStrictEqual(n.map(x => [x.dep, x.what, x.fare, x.arr]), [[1430, '심야 일반', 27600, null], [1450, '심야 우등', 38000, 1650]]);
  });
  t('버스 시간표 예전 꼴(노선마다 ‘06:00/06:30(우등)…’ 글)', () => {
    const v = J(X.parseBusTimes({ station: [{ startTerminal: '가온', destTerminal: '나래', wasteTime: '03:10', normalFare: 23100, specialFare: 34000, schedule: '06:00/06:30(우등)/07:00', nightSchedule: '' }] }));
    assert.deepStrictEqual(v.map(x => [x.dep, x.arr, x.what, x.fare]), [[360, 550, '', 23100], [390, 580, '우등', 34000], [420, 610, '', 23100]]);
  });
  t('걸리는 시간 글: 2시간 30분·2시간·45분', () => assert.deepStrictEqual([150, 120, 45, NaN].map(X.icDur), ['2시간 30분', '2시간', '45분', '']));

  console.log('남은 편(v4.6)');
  const TL = X.parseTrainTimes(TR, at('2026-12-02T14:20'));
  t('평일 14:20 → 14:30 KTX·15:00 무궁화·15:10 SRT·15:30 ITX(토일만 다니는 KTX 999 는 뺌), 오늘 남은 18편', () => {
    const r = J(X.nextRides(TL, at('2026-12-02T14:20')));
    assert.deepStrictEqual(r.list.map(x => x.what), ['KTX 118', '무궁화 119', 'SRT 301', 'ITX-새마을 120']);
    assert.deepStrictEqual([r.left, r.first], [18, null]);
  });
  t('토요일 14:20 → KTX 999(14:40)도, 오늘 남은 19편', () => {
    const r = J(X.nextRides(TL, at('2026-12-05T14:20')));
    assert.deepStrictEqual(r.list.map(x => x.what), ['KTX 118', 'KTX 999', '무궁화 119', 'SRT 301']);
    assert.strictEqual(r.left, 19);
  });
  t('막차 뒤(23:10) → 남은 편 없음, 다음 날 첫 편(05:30 KTX 100)', () => {
    const r = J(X.nextRides(TL, at('2026-12-02T23:10')));
    assert.deepStrictEqual([r.list.length, r.left, r.first.what, r.first.dep], [0, 0, 'KTX 100', 330]);
  });
  t('금요일 막차 뒤 → 다음 날(토요일) 첫 편, 토일만 다니는 첫 편도 셈', () => {
    const l = [{ dep: 300, what: '토일 첫차', runDay: '토일' }, { dep: 330, what: '매일 첫차', runDay: '매일' }];
    assert.strictEqual(X.nextRides(l, at('2026-12-04T23:50')).first.what, '토일 첫차');
    assert.strictEqual(X.nextRides(l, at('2026-12-02T23:50')).first.what, '매일 첫차');
  });
  t('자정 넘어(목 00:30) → 수요일 운행일의 밤 편(00:40 = 24:40)부터', () => {
    const l = [{ dep: 360, what: '첫차', runDay: '' }, { dep: 1480, what: '심야', runDay: '' }];
    const r = J(X.nextRides(l, at('2026-12-03T00:30')));
    assert.deepStrictEqual([r.list.map(x => x.what), r.left], [['심야'], 1]);
  });
  t('n 편까지만', () => assert.strictEqual(X.nextRides(TL, at('2026-12-02T06:00'), 2).list.length, 2));

  console.log('역 짝·받아 두기(v4.6)');
  mem.clear(); calls.length = 0;
  const qp = (u, k) => new URL(u).searchParams.get(k);
  let fail = null;
  route = url => {
    if (fail && fail(url)) return fail(url);
    if (/trainServiceTime/.test(url)) return F.odsayTrainTimes(+qp(url, 'startStationID'), +qp(url, 'endStationID'));
    if (/searchInterBusSchedule/.test(url)) return F.odsayBusTimes(+qp(url, 'startStationID'), +qp(url, 'endStationID'), +qp(url, 'stationClass'));
    return F.odsayHubs(+qp(url, 'x'), +qp(url, 'y'));
  };
  const O = X.pickHubs(F.odsayHubs(126.98, 37.56).result.station, { lat: 37.56, lon: 126.98 }), D = X.pickHubs(F.odsayHubs(127.38, 36.35).result.station, { lat: 36.35, lon: 127.38 });
  const ids = u => `${qp(u, 'startStationID')}-${qp(u, 'endStationID')}`;
  await ta('기차: 가까운 짝부터 물어(편 없는 짝은 넘김) 처음 다니는 짝 — 가온역 → 나래남역', async () => {
    const v = await X.icSchedule('rail', O.rail, D.rail);
    assert.deepStrictEqual([v.from.name, v.to.name, v.list.length], ['가온역', '나래남역', 37]);
    assert.strictEqual(calls.length, 3);
    assert.strictEqual(ids(calls[0]), '3300101-3300601');
    assert.strictEqual(ids(calls[2]), '3300101-3300602');
    assert(calls.every(u => /\/trainServiceTime\?lang=0&startStationID=\d+&endStationID=\d+&apiKey=/.test(u)), calls[0]);
  });
  await ta('다시 보면 받아 둔 것(편 없는 짝도) — 묻지 않음', async () => {
    const v = await X.icSchedule('rail', O.rail, D.rail);
    assert.deepStrictEqual([v.to.name, calls.length], ['나래남역', 3]);
    const m = JSON.parse(mem.get(X.ICTT_KEY)).m;
    assert.deepStrictEqual([m['rail:3300101-3300601'].r, !!m['rail:3300101-3300602'].r], [null, true]);
  });
  await ta('고속(4)·시외(6): searchInterBusSchedule, 가까운 짝이 바로', async () => {
    calls.length = 0;
    const e = await X.icSchedule('exp', O.exp, D.exp), c = await X.icSchedule('city', O.city, D.city);
    assert.deepStrictEqual([e.from.name, e.to.name, e.list.length, e.list[1].what], ['가온고속버스터미널', '나래고속버스터미널', 26, '우등']);
    assert.deepStrictEqual([c.from.name, c.to.name, c.list.length], ['가온시외버스터미널', '나래시외버스터미널', 16]);
    assert.deepStrictEqual(calls.map(u => `${ids(u)} c=${qp(u, 'stationClass')}`), ['4000101-4000601 c=4', '4100101-4100601 c=6']);
  });
  await ta('다니는 짝이 없으면 null(넷까지만 물음)', async () => {
    mem.clear(); calls.length = 0;
    const many = [0, 1, 2].map(i => ({ id: 9000 + i, name: '가' + i, d: i }));
    assert.strictEqual(await X.icSchedule('rail', many, many.map(x => ({ ...x, id: x.id + 10 }))), null);
    assert.strictEqual(calls.length, 4);
  });
  await ta('다른 오류(-8 등)는 받아 두지 않고 다음 짝으로 — 다시 보면 또 물음', async () => {
    mem.clear(); calls.length = 0;
    fail = u => (ids(u) === '3300101-3300601' ? { error: [{ code: '-8', message: '필수 입력값 형식 및 범위 오류' }] } : null);
    const v = await X.icSchedule('rail', O.rail, D.rail);
    assert.strictEqual(v.to.name, '나래남역');
    assert(!JSON.parse(mem.get(X.ICTT_KEY)).m['rail:3300101-3300601']);
    await X.icSchedule('rail', O.rail, D.rail);
    assert.deepStrictEqual(calls.map(ids), ['3300101-3300601', '3300102-3300601', '3300101-3300602', '3300101-3300601']);
    fail = null;
  });
  await ta('키·호출 수 오류는 그대로(칸에 알림)', async () => {
    mem.clear();
    fail = () => ({ error: [{ code: '500', message: '[ApiKeyAuthFailed] ApiKey authentication failed.' }] });
    await assert.rejects(X.icSchedule('exp', O.exp, D.exp), e => e.kind === 'key');
    fail = () => ({ error: [{ code: '429', message: 'API 호출 한도 초과' }] });
    await assert.rejects(X.icSchedule('rail', O.rail, D.rail), e => e.kind === 'quota');
    fail = null;
    assert.strictEqual(mem.get(X.ICTT_KEY), undefined);
  });
  t('버스 등급 표', () => assert.deepStrictEqual(J(X.IC_BUS_CLS), { 1: '일반', 2: '우등', 3: '프리미엄', 4: '심야 일반', 5: '심야 우등', 6: '심야 프리미엄', 7: '주말 프리미엄', 8: '주말 심야 프리미엄' }));

  console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
  process.exit(fails ? 1 : 0);
})();
