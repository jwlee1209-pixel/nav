// 공공 식당(v6.5) 단위 시험: node test/unit-canteen.js
//  · 자료의 꼴(칸·시간·깃발·자리·출처), 요일·공휴일·따로 쉬는 날, 지금 되는지와 다음에 여는 날
//  · 이름·지역으로 거르기, 가까운 순서, 숨긴 곳, 검색 말, 저장해 둔 곳 알아보기, 주소로 자리 다시 찾기
const assert = require('assert');
const load = require('./load');
let fails = 0;
const J = x => JSON.parse(JSON.stringify(x));
const t = async (name, fn) => { try { await fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const NAMES = ['00-util', '01-geo', '02-store', '04-search', '04b-vworld', '05f-bike', '05g-power', '05h-canteen', '07i-subtime', '07j-canteendata'];
const X = load(NAMES, {});
const all = X.cantAll(), by = id => { const x = all.find(v => v.id === id); assert(x, id + ' 없음'); return x; };
const at = s => { const [d, h] = s.split(' '), [y, m, dd] = d.split('-').map(Number), [H, M] = (h || '00:00').split(':').map(Number); return new Date(y, m - 1, dd, H, M); };
const now = (id, s) => { const o = X.cantOpen(by(id), at(s)); return `${o.st} ${o.text}`; };

// 시·도마다 이 네모 안에 있어야 한다(위도 아래·위, 경도 왼쪽·오른쪽)
const BOX = {
  서울: [37.42, 37.71, 126.76, 127.19], 경기: [36.9, 38.3, 126.4, 127.9], 인천: [37.35, 37.65, 126.35, 126.8], 강원: [37.0, 38.6, 127.1, 129.4], 충북: [36.0, 37.3, 127.2, 128.7], 충남: [35.9, 37.1, 126.0, 127.6],
  세종: [36.4, 36.75, 127.15, 127.4], 대전: [36.2, 36.5, 127.25, 127.55], 전북: [35.3, 36.2, 126.3, 127.9], '광주·전남': [34.1, 35.5, 125.9, 127.95], 경북: [35.6, 37.3, 127.8, 129.6], 경남: [34.5, 35.9, 127.6, 129.2],
  대구: [35.6, 36.3, 128.35, 128.9], 부산: [35.0, 35.4, 128.8, 129.35], 제주: [33.1, 33.6, 126.1, 127.0],
};

(async () => {
  console.log('공공 식당: 자료');
  await t('모든 줄의 칸이 맞고 번호가 겹치지 않는다', () => {
    assert(all.length >= 100, `${all.length}곳`);
    assert.strictEqual(new Set(all.map(x => x.id)).size, all.length, '번호가 겹침');
    for (const line of X.CANT_DATA.rows.trim().split('\n')) assert(line.split('|').length <= 14 && line.split('|').length >= 9, line);
    assert(/^\d{4}-\d\d-\d\d$/.test(X.CANT_DATA.at));
    for (const x of all) {
      assert(/식당|푸드코트|새빛홀/.test(x.name), x.name);
      assert(x.org && X.CANT_AREA[x.area], `${x.id} 기관·지역`);
      assert(x.area.split('·').includes(x.addr.split(' ')[0]), `${x.id} 주소가 지역으로 시작하지 않음: ${x.addr}`);
      assert(/(로|길) \d+(-\d+)?( \(.+\))?$/.test(x.addr), `${x.id} 도로명 주소: ${x.addr}`);
      assert(/^https:\/\/[a-z0-9.-]+\.kr\//.test(X.cantUrl(x)), `${x.id} ${X.cantUrl(x)}`);
      assert(x.tel === '' || /^0\d{1,2}-\d{3,4}-\d{4}$/.test(x.tel), `${x.id} ${x.tel}`);
    }
  });
  await t('자리가 그 시·도 안에 있고, 서로 다른 곳이 한 점에 겹치지 않는다', () => {
    for (const x of all) { const b = BOX[x.area]; assert(x.lat > b[0] && x.lat < b[1] && x.lon > b[2] && x.lon < b[3], `${x.id} ${x.name} ${x.lat},${x.lon}`); }
    for (const [i, x] of all.entries()) for (const y of all.slice(i + 1)) assert(X.hav([x.lon, x.lat], [y.lon, y.lat]) > 60, `${x.name} = ${y.name}`);
  });
  await t('시간은 앞뒤가 맞고, 적혀 있지 않은 곳에는 ‘시간 확인’ 깃발이 있다', () => {
    for (const x of all) {
      for (const L of x.hr) L.forEach((r, i) => { assert(r.length === 2 && r[0] >= 420 && r[1] <= 1200 && r[1] - r[0] >= 30 && (!i || r[0] >= L[i - 1][1]), `${x.id} ${JSON.stringify(L)}`); });
      assert.strictEqual(X.cantNoTime(x), x.fl.includes('T'), `${x.id} T`);
      assert(/^$|^W[0-6]$|^N[1-5]+-[0-6]$|^E$/.test(x.rule), `${x.id} ${x.rule}`);
      assert([...x.fl].every(k => 'Fw'.includes(k) || X.CANT_FLAG[k]) && new Set(x.fl).size === x.fl.length, `${x.id} ${x.fl}`);
      if (!x.fee) assert(x.fl.includes('P') || x.fl.includes('T'), `${x.id} 요금이 없는데 깃발이 없음`);
    }
  });
  await t('담당자 이름·개인 전화를 넣지 않았다', () => {
    for (const x of all) { assert(!/(과장|대리|차장|주임|주무관|팀장)\s|[가-힣]{2,4}\s*(과장|대리|차장|주임|주무관|팀장)/.test(x.memo), x.memo); assert(!/01\d-?\d{3,4}-?\d{4}/.test([x.name, x.addr, x.spot, x.memo, x.tel].join(' ')), x.id); }
  });

  console.log('공공 식당: 요일과 시간');
  await t('평일 점심만 하는 곳: 이따가 · 지금 · 끝남', () => {
    assert.strictEqual(now('4677', '2026-12-23 10:30'), 'later 오늘 12:00~13:00');
    assert.strictEqual(now('4677', '2026-12-23 12:00'), 'open 지금 이용 시간 · 13:00까지');
    assert.strictEqual(now('4677', '2026-12-23 13:00'), 'over 오늘은 끝남 · 내일 12:00부터');
  });
  await t('쉬는 날을 건너 다음에 여는 날: 성탄절·주말', () => {
    assert.strictEqual(now('4677', '2026-12-24 14:00'), 'over 오늘은 끝남 · 월요일 12:00부터');
    assert.strictEqual(now('4677', '2026-12-25 12:10'), 'shut 오늘은 쉼 · 월요일 12:00부터');
    assert.strictEqual(now('4677', '2026-12-27 12:10'), 'shut 오늘은 쉼 · 내일 12:00부터');
  });
  await t('일주일 넘게 쉬면 날짜로', () => {
    const x = { ...by('4677'), hr: [[], [], [[660, 780]], []], rule: 'N5-0' };      // 일요일만 하는데 다섯째 일요일은 쉼
    assert.strictEqual(X.cantOpen(x, at('2027-01-24 14:00')).text, '오늘은 끝남 · 2월 14일 11:00부터');      // 1/31 다섯째 일요일, 2/7 설날
  });
  await t('매월 둘째·넷째 쉬는 곳(국회도서관 토요일, 분당도서관 월요일)', () => {
    assert.strictEqual(now('g1', '2026-12-19 11:40'), 'open 지금 이용 시간 · 13:00까지');
    assert(/^shut/.test(now('g1', '2026-12-26 11:40')) && /^shut/.test(now('g1', '2026-12-12 11:40')));
    assert(/^open/.test(now('g1', '2026-12-27 12:00')), '일요일에는 연다');
    assert(/^shut/.test(now('g5', '2026-12-28 12:00')) && /^open/.test(now('g5', '2026-12-21 12:00')));
  });
  await t('매주 월요일 쉬는 곳, 일요일 시간이 다른 곳(수정도서관)', () => {
    assert(/^shut/.test(now('g8', '2026-12-21 12:00')));
    assert.strictEqual(now('g8', '2026-12-20 12:00'), 'later 오늘 16:00~18:00');
    assert(/^open/.test(now('g8', '2026-12-22 12:00')));
  });
  await t('매달 마지막 평일 쉬는 곳(부산 동구청)', () => {
    assert(/^shut/.test(now('g29', '2026-12-31 12:40')) && /^open/.test(now('g29', '2026-12-30 12:40')));
    assert.strictEqual(X.cantRuleOff('E', at('2027-01-29')), true);      // 1월 31일은 일요일
    assert.strictEqual(X.cantRuleOff('E', at('2027-02-26')), true);
  });
  await t('금요일 저녁을 하지 않는 곳(국토연구원)', () => {
    assert.strictEqual(now('3887', '2027-01-07 17:50'), 'open 지금 이용 시간 · 18:40까지');
    assert.strictEqual(now('3887', '2027-01-08 14:00'), 'over 오늘은 끝남 · 월요일 11:30부터');
  });
  await t('공휴일에도 하는 곳과 일요일에 쉬는 곳(병원), 설날이 일요일이면 쉼', () => {
    assert.strictEqual(now('4988', '2026-12-25 12:00'), 'open 지금 이용 시간 · 14:00까지');
    assert(/^shut/.test(now('4988', '2026-12-27 12:00')) && /^shut/.test(now('4988', '2027-02-07 12:00')));
    assert.strictEqual(now('4955', '2026-12-25 16:00'), 'open 지금 이용 시간 · 17:00까지');
  });
  await t('시간이 적혀 있지 않은 곳: 평일에는 ‘전화로 확인’, 주말·공휴일에는 쉼', () => {
    assert.strictEqual(now('g12', '2026-12-23 12:00'), 'ask 시간은 전화로 확인');
    assert.strictEqual(now('g12', '2026-12-23 14:00'), 'over 점심때가 지남 · 시간은 전화로 확인');
    assert.strictEqual(now('g12', '2026-12-25 12:00'), 'shut 오늘은 쉼');
    assert.strictEqual(now('g12', '2026-12-26 12:00'), 'shut 오늘은 쉼');
  });
  await t('주말이 적혀 있지 않은 곳(국립중앙도서관)', () => {
    assert.strictEqual(now('g2', '2026-12-26 12:00'), 'ask 주말은 전화로 확인');
    assert.strictEqual(now('g2', '2026-12-26 14:00'), 'over 주말은 전화로 확인');
    assert.strictEqual(now('g2', '2026-12-23 12:00'), 'open 지금 이용 시간 · 14:00까지');
    assert.strictEqual(now('g2', '2026-12-25 12:00'), 'shut 오늘은 쉼 · 월요일 11:30부터');
    assert.deepStrictEqual(J(X.cantHours(by('g2'))), ['평일 11:30~14:00', '공휴일 쉼', '주말은 적혀 있지 않음']);
  });
  await t('적힌 시간 보여 주기', () => {
    assert.deepStrictEqual(J(X.cantHours(by('4677'))), ['평일 12:00~13:00', '토요일·일요일·공휴일 쉼']);
    assert.deepStrictEqual(J(X.cantHours(by('g1'))), ['평일 11:30~13:30, 17:30~19:00', '토요일·일요일 11:30~13:00', '공휴일 쉼', '매월 둘째·넷째 토요일 쉼']);
    assert.deepStrictEqual(J(X.cantHours(by('4955'))), ['매일 11:00~17:00', '매주 월요일 쉼']);
    assert.deepStrictEqual(J(X.cantHours(by('g12'))), ['적혀 있지 않음']);
    assert.strictEqual(X.cantMemo(by('4677')), '평일 12:00~13:00 · 6,000원');
    assert.strictEqual(X.cantMemo(by('4181')), '5,500원');
  });

  console.log('공공 식당: 찾기');
  const CITY = { lat: 37.5663, lon: 126.9779 }, NOON = at('2026-12-23 12:15'), ids = L => J(L.map(x => x.id));
  await t('가까운 순서', () => {
    const L = X.cantList(CITY, { now: NOON });
    assert.strictEqual(L.length, all.length);
    assert(L.every((x, i) => !i || x.d >= L[i - 1].d));
    assert.deepStrictEqual(ids(L.slice(0, 2)), ['4951', 'g31']);
    assert(L[0].d < 500 && L[0].o.st === 'open');
  });
  await t('자리를 모르면 자료의 차례, 거리는 없음', () => { const L = X.cantList(null, { now: NOON }); assert.strictEqual(L[0].id, all[0].id); assert.strictEqual(L[0].d, null); });
  await t('이름·기관·지역으로 거르기(긴 시·도 이름, 띄어쓰기 없이도)', () => {
    const f = q => X.cantList(CITY, { q, now: NOON });
    assert(f('세무서').length === 17 && f('세무서').every(x => /세무서/.test(x.name)));
    assert(f('서울 세무서').length > 5 && f('서울 세무서').every(x => x.area === '서울'));
    assert.deepStrictEqual(ids(f('국회 도서관')), ['g1']);
    assert.deepStrictEqual(ids(f('국회도서관')), ['g1']);
    assert(f('한국전력공사 전라남도').length >= 10 && f('전남').length > 10 && f('전남').every(x => x.area === '광주·전남'));      // ‘한전 남서울본부’는 아니다
    assert.deepStrictEqual(ids(f('한전남서울본부')), ['4323']);
    assert(f('영등포구').length >= 6);
    assert.strictEqual(f('구내식당').length, all.length);
    assert.strictEqual(f('없는말').length, 0);
  });
  await t('오늘 먹을 수 있는 곳만: 점심 앞·저녁 뒤·쉬는 날', () => {
    const n = s => X.cantList(CITY, { today: true, now: at(s) });
    assert(n('2026-12-23 10:00').length > 100);
    assert.strictEqual(n('2026-12-23 20:30').length, 0);
    assert(n('2026-12-23 17:00').length > 5 && n('2026-12-23 17:00').every(x => /open|later/.test(x.o.st)));
    const xmas = n('2026-12-25 11:40');
    assert(xmas.length >= 3 && xmas.length < 12 && xmas.every(x => x.hr[3].length), String(ids(xmas)));
  });
  await t('숨긴 곳은 빠진다', () => { const L = X.cantList(CITY, { now: NOON, off: ['4951', 'g31'] }); assert.strictEqual(L.length, all.length - 2); assert(!L.some(x => x.id === '4951')); });
  await t('검색 칸의 말', () => {
    for (const q of ['구내식당', '구내 식당', '공공 식당', '공공기관 식당', '관공서식당', '세무서 식당', '구청 식당', '시청식당', '도서관 식당', '청사 식당', '직원식당']) assert(X.CANT_WORDS.test(q), q);
    for (const q of ['식당', '한식당', '구청', '국회도서관', '맛집', '대구 식당', '충전돼지', '도청사거리']) assert(!X.CANT_WORDS.test(q), q);
  });
  await t('장소 카드: 목록에서 연 곳과 저장해 둔 곳을 알아본다', () => {
    const p = X.cantPlace(by('4951'));
    assert.deepStrictEqual([p.name, p.addr, p.cat, p.near, p.cant], ['예금보험공사 구내식당', '서울 중구 청계천로 30 지하 1층', '공공 식당', true, '4951']);
    const saved = X.cleanPlace(p);
    assert(!saved.cant && saved.memo === '평일 12:10~13:15 · 8,000원');
    assert.strictEqual(X.cantOf(saved).id, '4951');
    assert.strictEqual(X.cantOf({ ...saved, lat: saved.lat + 0.02 }), null);      // 이름만 같은 먼 곳
    assert.strictEqual(X.cantOf({ name: '가상 식당', lat: p.lat, lon: p.lon }), null);
    assert.strictEqual(X.cantOf(null), null);
  });
  await t('그 글로 가는 주소와 이름', () => {
    assert.strictEqual(X.cantUrl(by('4951')), 'https://www.alioplus.go.kr/facilities/facltDetail.do?facltSeq=4951&typ=region');
    assert.strictEqual(X.cantUrl(by('g10')), 'https://s.nts.go.kr/jongno/ad/tsm/lcInfo.do?mi=5593');
    assert.deepStrictEqual(['4951', 'g10', 'g30', 'g32', 'g1'].map(i => X.cantSrcName(by(i))), ['알리오플러스', '세무서 누리집', '서울시 미디어허브', '공유누리', '공식 누리집']);
  });

  console.log('공공 식당: 주소로 자리 다시 찾기(브이월드 키)');
  const fixer = items => {      // 가짜 JSONP: 부른 주소를 적고 정한 답을 돌려준다
    const asked = [], ctx = { asked };
    const doc = { createElement: () => ({ set src(u) { asked.push(new URL(u)); const cb = new URL(u).searchParams.get('callback'); setTimeout(() => ctx.win[cb]({ response: items ? { status: 'OK', result: { items } } : { status: 'NOT_FOUND' } }), 0); }, remove() {}, parentNode: null }), head: { append() {}, appendChild() {} } };
    ctx.win = {};
    ctx.Y = load(NAMES, { document: doc, window: ctx.win, URL, setTimeout, clearTimeout });
    return ctx;
  };
  await t('키가 없으면 묻지 않는다', async () => { const c = fixer([]); assert.strictEqual(await c.Y.cantFix(c.Y.cantAll()[0]), null); assert.strictEqual(c.asked.length, 0); });
  await t('가까운 답을 쓰고, 다른 고장의 같은 길 이름은 버린다', async () => {
    const x0 = by('7836'), it = (lat, lon) => ({ point: { x: String(lon), y: String(lat) }, address: { road: '인천광역시 서구 정서진로 410' } });
    const c = fixer([it(35.1, 129.0), it(x0.lat + 0.002, x0.lon)]);
    c.Y.store.settings.vworldKey = 'TESTKEY';
    const r = await c.Y.cantFix(c.Y.cantAll().find(x => x.id === '7836'));
    assert(Math.abs(r.lat - x0.lat - 0.002) < 1e-6 && r.d > 200 && r.d < 240, JSON.stringify(r));
    assert.strictEqual(c.asked[0].searchParams.get('query'), '인천 서구 정서진로 410');      // 괄호 안의 동 이름은 뺀다
    const d = fixer([it(35.1, 129.0)]);
    d.Y.store.settings.vworldKey = 'TESTKEY';
    assert.strictEqual(await d.Y.cantFix(d.Y.cantAll().find(x => x.id === '7836')), null);
  });

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})();
