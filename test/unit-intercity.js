// 기차·고속버스·시외버스(v4.5) 단위 시험: node test/unit-intercity.js
//  · 공식 예매 단추: 안드로이드는 앱 실행 intent(패키지), 아이폰은 앱 스토어, 컴퓨터는 누리집
//  · 기차역·버스터미널 알아보기(장소 카드의 예매 줄), ODsay 반경 검색에서 곁의 역·터미널 고르기, 받기·받아 두기·반경 줄여 다시
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
const mem = new Map();
const localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const calls = [];
let route = () => ({});
const fetch = async url => { calls.push(url); const b = route(url); return { ok: true, status: 200, text: async () => JSON.stringify(b) }; };
const store = { settings: { odsayKey: 'TEST/key+=' } };
const X = load(['00-util', '01-geo', '05c-transit', '05e-intercity', '07g-subwaydata', '07h-subway', '07i-subtime'], { store, localStorage, fetch, AbortController });
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const ta = async (name, fn) => { try { await fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const J = x => JSON.parse(JSON.stringify(x));

(async () => {
  console.log('공식 예매 단추');
  t('안드로이드: 코레일톡·SRT·티머니GO 앱 실행(intent — 없으면 플레이 스토어)', () => {
    const b = J(X.bookingTargets(['rail', 'bus'], { android: true, mobile: true }));
    assert.deepStrictEqual(b.map(x => [x.name, x.sub]), [['코레일톡', 'KTX·ITX·무궁화'], ['SRT', '수서·동탄·평택지제'], ['티머니GO', '고속·시외버스']]);
    assert.deepStrictEqual(b.map(x => x.href), ['com.korail.talk', 'kr.co.srail.newapp', 'kr.co.tmoney.tia'].map(p => `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${p};end`));
    assert(b.every(x => !x.blank));
  });
  t('아이폰: 앱 스토어(새 창)', () => {
    const b = J(X.bookingTargets(['rail', 'bus'], { android: false, mobile: true }));
    assert.deepStrictEqual(b.map(x => x.href), ['https://apps.apple.com/kr/app/id1000558562', 'https://apps.apple.com/kr/app/id1350286957', 'https://apps.apple.com/kr/app/id1483433931']);
    assert(b.every(x => x.blank));
  });
  t('컴퓨터: 누리집 — 코레일·SRT·고속버스·시외버스', () => {
    const b = J(X.bookingTargets(['rail', 'bus'], { android: false, mobile: false }));
    assert.deepStrictEqual(b.map(x => [x.name, x.href]), [['코레일', 'https://www.letskorail.com/'], ['SRT', 'https://etk.srail.kr/'], ['고속버스', 'https://www.kobus.co.kr/'], ['시외버스', 'https://txbus.t-money.co.kr/']]);
  });
  t('기차만·버스만', () => {
    assert.deepStrictEqual(J(X.bookingTargets(['rail'], { mobile: false })).map(x => x.key), ['korail', 'srt']);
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
    assert.deepStrictEqual([v.rail.map(x => x.name), v.exp.map(x => x.name), v.city.map(x => x.name)], [['가온역', '가온남역'], ['가온고속버스터미널', '가온센트럴터미널'], ['가온시외버스터미널']]);
    assert(v.rail[0].d < v.rail[1].d && v.rail[0].d > 800 && v.rail[0].d < 1300, v.rail[0].d);
    assert.deepStrictEqual([v.rail[0].cls, v.exp[0].cls, v.city[0].cls, v.rail[0].id], [3, 4, 6, 3300101]);
  });
  route = url => (/radius=20000/.test(url) && route.small ? { error: [{ code: '-8', message: '필수 입력값 형식 및 범위 오류' }] } : F.odsayHubs(+/x=([\d.]+)/.exec(url)[1], +/y=([\d.]+)/.exec(url)[1]));
  await ta('처음: 반경 20km·기차역·고속·시외(3:4:6)로 한 번', async () => {
    const v = J(await X.intercityHubs(P));
    assert.strictEqual(v.rail[0].name, '가온역');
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

  console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
  process.exit(fails ? 1 : 0);
})();
