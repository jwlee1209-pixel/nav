// 배터리 방전 대비(v6.4)와 역의 휴대폰 충전기(v6.6) 단위 시험: node test/unit-power.js
//  · 줄어드는 빠르기 어림과 배우기, 언제 무엇을 알릴까, 하는 말
//  · 공공데이터포털 두 자료 읽기(오류·쪽 나누기·휴대전화 되는 곳만), 역 자리 찾기(같은 이름의 역), 여는 시간
//  · 받아 두기(한 달·하나만 받음·인터넷 없음), 가까운 곳, 편의점, 대여 앱 주소, 앞으로 갈 길, 이어서 안내
//  · 앱에 든 역 목록(꼴·자리·겹침), 키 없이, 역마다 한 줄로 모으기, 시설 이름에서 역 찾기, 대중교통으로 가는 길의 역
const assert = require('assert');
const load = require('./load');
const F = require('./fixtures');
let fails = 0;
const J = x => JSON.parse(JSON.stringify(x));
const t = async (name, fn) => { try { await fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const NAMES = ['00-util', '01-geo', '02-store', '04-search', '04b-vworld', '05-route', '05c-transit', '05f-bike', '05g-power', '06-phrase', '07g-subwaydata', '07h-subway', '07i-subtime', '07k-chgdata', '12e-power', '13g-power'];
const thrown = fn => { try { fn(); } catch (e) { return e; } throw new Error('오류가 나야 한다'); };
const err = async p => { try { await p; } catch (e) { return e; } throw new Error('오류가 나야 한다'); };
const HOME = { lat: 37.5665, lon: 126.978 };
const KEY30 = JSON.stringify({ OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE ERROR', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnReasonCode: '30' } } });
const pubPage = (all, u, cap = 1e9) => { const q = new URL(u).searchParams, n = Math.min(+q.get('numOfRows'), cap), p = +q.get('pageNo'); return JSON.stringify({ response: { header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE' }, body: { items: all.slice((p - 1) * n, p * n), totalCount: String(all.length) } } }); };
const railPage = (all, u) => { const q = new URL(u).searchParams, n = +q.get('perPage'), p = +q.get('page'); return JSON.stringify({ page: p, perPage: n, totalCount: all.length, data: all.slice((p - 1) * n, p * n) }); };
const DOCS = JSON.stringify({ paths: { '/15151819/v1/uddi:a': { get: { summary: '국토교통부_철도역 충전설비_20250923' } }, '/15151819/v1/uddi:b': { get: { summary: '국토교통부_철도역 충전설비_20271102' } }, '/15151819/v1/uddi:c': { get: { summary: '국토교통부_철도역 충전설비_20261113' } } } });
// 가짜 인터넷과 가짜 저장 칸
function make(answer, { key = 'k/1+=', disk = {}, ls = {}, me = null } = {}) {
  const calls = [];
  const fetch = async url => { calls.push(String(url)); const a = await answer(String(url)); if (a instanceof Error) throw a; const s = typeof a === 'string' ? { status: 200, text: a } : a; return { ok: s.status < 400, status: s.status, text: async () => s.text }; };
  const caches = { open: async name => ({ put: async (u, r) => { disk[name + ' ' + u] = r.body; }, match: async u => (disk[name + ' ' + u] ? { json: async () => JSON.parse(disk[name + ' ' + u]) } : undefined) }) };
  const localStorage = { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } };
  const Y = load(NAMES, { dayLabel: () => '오늘', fetch, caches, localStorage, location: { href: 'https://navi.test/' }, Response: class { constructor(b) { this.body = b; } }, AbortController, S: { me } });
  if (key) Y.store.settings.bikeKey = key;
  return { Y, calls, disk, ls };
}
const serve = (o = {}) => u => (/infuser/.test(u) ? o.docs || DOCS : /odcloud/.test(u) ? (o.rail || (v => railPage(F.CHARGE_RAIL, v)))(u) : /tn_pubr/.test(u) ? (o.pub || (v => pubPage(F.CHARGE_PUB, v)))(u) : new Error('down'));

(async () => {
  const X = load(NAMES, { S: { me: null } });
  console.log('얼마나 남을까');
  await t('처음에는 짐작한 값, 잴수록 이 폰의 값으로. 말이 안 되는 값은 자른다', () => {
    assert.strictEqual(X.drainRate(18, 0, 0), 18);
    const a = X.drainRate(18, 5, 0.5), b = X.drainRate(18, 10, 1), c = X.drainRate(18, 40, 4);
    assert(18 > a && a > b && b > c && c > 10 && c < 10.8, [a, b, c].join());
    assert.strictEqual(X.drainRate(18, 100, 0.01), 90); assert.strictEqual(X.drainRate(3, 0, 50), 2);
  });
  await t('한 시간 갈 길에 30% → 12% 남음, 20% → 2%', () => assert.deepStrictEqual([X.battLeft(30, 18, 3600), X.battLeft(20, 18, 3600)], [12, 2]));
  await t('이대로 쓸 수 있는 시간: 2% 남으면 꺼지는 것으로', () => { assert.strictEqual(Math.round(X.battMins(20, 18)), 60); assert.strictEqual(X.battMins(1, 18), 0); });
  await t('배우기: 15분·3% 넘게 잰 것만, 지도와 절전은 따로', () => {
    const Y = load(NAMES);
    assert.strictEqual(Y.drainLearn('map', 2, 1), false); assert.strictEqual(Y.drainLearn('map', 5, 0.2), false);
    assert.strictEqual(Y.drainBase('map'), 18);
    assert(Y.drainLearn('map', 30, 1)); assert.strictEqual(Y.drainBase('map'), 24); assert.strictEqual(Y.drainBase('dim'), 9);
    assert(Y.drainLearn('dim', 4, 1)); assert.strictEqual(Y.drainBase('dim'), 6.5); assert.strictEqual(Y.drainBase('map'), 24);
    Y.store.meta.drain.map = 'x'; assert.strictEqual(Y.drainBase('map'), 18);
  });

  console.log('언제 무엇을 알릴까');
  const A = (level, left, rem, said) => X.battAlert({ level, left, rem }, said);
  await t('넉넉하면 조용히, 도착 전에 꺼질 것 같으면 미리', () => { assert.strictEqual(A(60, 30, 3600), ''); assert.strictEqual(A(43, 5, 7200), 'short'); assert.strictEqual(A(43, -20, 7200, { short: 1 }), ''); });
  await t('5분 안에 도착하면 미리 알리지 않는다', () => assert.strictEqual(A(25, 5, 240), ''));
  await t('20·10·5% 가 되면 한 번씩. 20%여도 도착할 때 15% 넘게 남으면 조용히', () => {
    assert.deepStrictEqual([A(20, 12, 1800), A(20, 16, 700), A(18, 16, 300), A(10, 8, 300), A(7, 6, 100), A(5, 4, 100), A(2, 1, 60)], ['20', '', '', '10', '10', '5', '5']);
    assert.deepStrictEqual([A(19, 2, 1800, { 20: 1 }), A(9, 2, 1800, { 20: 1 }), A(9, 2, 1800, { 10: 1 }), A(4, 1, 100, { 5: 1 })], ['', '10', '', '']);
  });
  await t('낮은 것을 알렸으면 높은 것은 알린 셈', () => {
    assert.deepStrictEqual(J(X.battMark('10', {})), { 10: 1, 20: 1, short: 1 }); assert.deepStrictEqual(J(X.battMark('short', {})), { short: 1 }); assert.deepStrictEqual(J(X.battMark('5', {})), { 5: 1, 10: 1, 20: 1, short: 1 });
  });
  await t('하는 말: 차에서는 꽂으라고, 걸을 때는 빌리거나 절전 화면을', () => {
    assert.strictEqual(X.battSay('short', { level: 43, left: 3 }, { car: true }), '지금 배터리 43퍼센트로는 도착하기 전에 꺼질 수 있습니다. 차 안 충전기에 꽂아 주세요');
    assert.match(X.battSay('short', { level: 43, left: 3 }), /켜져 있을 때 보조배터리를 빌리거나 절전 화면을 켜세요$/);
    assert.match(X.battSay('short', { level: 43, left: 3 }, { dim: true }), /켜져 있을 때 충전할 곳을 찾으세요$/);
    assert.strictEqual(X.battSay('20', { level: 19, left: 11.6 }), '배터리가 19퍼센트 남았습니다. 도착하면 약 12퍼센트 남겠습니다');
    assert.match(X.battSay('20', { level: 19, left: -4 }), /도착하기 전에 꺼질 수 있습니다/);
    assert.match(X.battSay('10', { level: 9, left: 3 }), /꺼진 폰으로는 보조배터리를 빌릴 수 없으니/);
    assert.match(X.battSay('5', { level: 4, left: 1 }), /앞으로 갈 길을 미리 알려 드립니다$/);
    assert.strictEqual(X.battSay('10', { level: 9, left: 3 }, { car: true, slow: true }), '배터리가 9퍼센트 남았습니다. 절전 화면을 켜거나 더 센 충전기에 꽂아 주세요');
  });

  console.log('공공데이터포털 자료');
  await t('표준데이터: 휴대전화가 되는 곳만, 자리가 0 인 곳은 버림, 시간·전화', () => {
    const L = J(X.parseChgPub(X.openRows(pubPage(F.CHARGE_PUB, 'https://x/?pageNo=1&numOfRows=10')).rows));
    assert.deepStrictEqual(L.map(x => x.name), ['가온동 주민센터', '나래복지관', '다솜도서관']);
    assert.deepStrictEqual(L[0], { k: 'pub', name: '가온동 주민센터', lat: 37.568, lon: 126.98, where: '1층 민원실', n: 2, fee: '', h: [[540, 1080], [0, 0], [0, 0]], tel: '02-000-0000', addr: '서울특별시 가상구 가온로 1', at: '2026-11-03' });
  });
  await t('이름이 한글로 와도(내려받은 파일 꼴) 읽고, 두 번 적힌 곳은 하나로', () => {
    const r = { 시설명: '가온동 주민센터', 위도: '37.568', 경도: '126.98', 설치장소설명: '1층', 평일운영시작시각: '09:00', 평일운영종료시각: '18:00', 휴대전화충전가능여부: 'Y', 소재지지번주소: '가상구 가온동 1' };
    const L = J(X.parseChgPub([r, r, { ...r, 휴대전화충전가능여부: 'N', 위도: '37.6' }]));
    assert.strictEqual(L.length, 1); assert.deepStrictEqual([L[0].h, L[0].addr], [[[540, 1080], null, null], '가상구 가온동 1']);
  });
  // 지어낸 시설의 줄: 자리, 기준일, 휴대전화, 시간
  const row = (name, where, at, yn, h = '05:00~23:59', o = {}) => ({ fcltyNm: name, latitude: '37.6', longitude: '127.1', instlLcDesc: where, moblphonChrstnYn: yn, referenceDate: at, ...Object.fromEntries(['weekdayOper', 'satOper', 'holidayOper'].flatMap((k, i) => { const [a, b] = (Array.isArray(h) ? h[i] : h).split('~'); return [[k + 'OpenHhmm', a], [k + 'CloseHhmm', b]]; })), ...o });
  await t('같은 줄이 날짜만 다르게 여러 번 있으면 새 것만, 자리가 다르면 저마다', () => {
    const L = J(X.parseChgPub([row('가온회관', '1층', '2026-09-18', 'Y', '09:00~18:00'), row('가온회관', '1층', '2026-11-01', 'Y', '10:00~17:00'), row('가온 회관', '2층 휴게실', '2026-11-01', 'Y'), row('가온회관', '1층', '2026-06-01', 'Y')]));
    assert.deepStrictEqual(L.map(x => [x.where, x.at, x.h[0][0]]), [['1층', '2026-11-01', 600], ['2층 휴게실', '2026-11-01', 300]]);
  });
  await t('새 자료에서 휴대전화가 안 된다고 바뀌었으면 1년 넘게 앞선 줄은 버리고, 며칠 앞선 다른 충전기는 남긴다', () => {
    assert.deepStrictEqual(J(X.parseChgPub([row('나래관', '로비', '2021-10-27', 'Y'), row('나래관', '1층 안내소 옆', '2026-11-12', 'N')])), []);
    assert.deepStrictEqual(J(X.parseChgPub([row('나래관', '로비', '2026-09-09', 'Y'), row('나래관', '1층 안내소 옆', '2026-09-18', 'N')]).map(x => x.where)), ['로비']);
  });
  await t('자정 앞뒤를 두 줄로 나눠 적은 시간은 하나로(05:00~00:30)', () => {
    const L = J(X.parseChgPub([row('다솜관', '2층', '2026-11-13', 'Y', '00:00~00:30'), row('다솜관', '2층', '2026-11-13', 'Y', '05:00~23:59')]));
    assert.deepStrictEqual([L.length, L[0].h], [1, [[300, 30], [300, 30], [300, 30]]]);
  });
  await t('오류: 등록되지 않은 키(30)·활용신청 안 함(20)·odcloud(-4, -401)·XML·모르는 글, 자료 없음(03)은 빈 목록', () => {
    assert.strictEqual(thrown(() => X.openRows(KEY30)).code, '30');
    assert.strictEqual(thrown(() => X.openRows(KEY30.replace('"30"', '"20"'))).code, '20');
    assert.strictEqual(thrown(() => X.openRows('{"code":-4,"msg":"등록되지 않은 인증키 입니다."}')).code, '30');
    assert.strictEqual(thrown(() => X.openRows('{"code":-401,"msg":"유효하지 않은 인증키 입니다."}')).code, '30');
    assert.strictEqual(thrown(() => X.openRows('<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>LIMITED</returnAuthMsg><returnReasonCode>22</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>')).code, '22');
    assert.strictEqual(thrown(() => X.openRows('<html>점검 중</html>')).kind, 'api');
    assert.deepStrictEqual(J(X.openRows('{"response":{"header":{"resultCode":"03","resultMsg":"NODATA_ERROR"}}}')), { rows: [], total: 0 });
    assert.strictEqual(X.openRows('{"response":{"header":{"resultCode":"00"},"body":{"items":{"item":{"fcltyNm":"하나"}},"totalCount":1}}}').rows.length, 1);
  });
  await t('까닭을 우리말로: 그 자료의 이름과 활용신청', () => {
    assert.match(X.chgErrText('rail', thrown(() => X.openRows('{"code":-4,"msg":"x"}'))), /국토교통부_철도역 충전설비.*활용신청/);
    assert.match(X.chgErrText('pub', { kind: 'timeout' }), /늦어/);
    assert.match(X.chgErrText('rail', { kind: 'api', code: '30' }), /^이 키로는 ‘국토교통부_철도역 충전설비’를 받을/); assert.match(X.chgErrText('pub', { kind: 'api', code: '20' }), /^이 키로는 ‘전국전동휠체어급속충전기표준데이터’를 받을/);
  });
  await t('쪽 나눠 받기: 1,000줄씩 모두, 서버가 40줄씩만 주면 40줄씩', async () => {
    const all = Array.from({ length: 2300 }, (_, i) => ({ fcltyNm: 'x' + i }));
    let { Y, calls } = make(u => pubPage(all, u)); const url = (p, n) => `https://x/?pageNo=${p}&numOfRows=${n}`;
    assert.strictEqual((await Y.openPages(url)).length, 2300); assert.strictEqual(calls.length, 3);
    ({ Y, calls } = make(u => pubPage(all.slice(0, 100), u, 40)));
    assert.deepStrictEqual(J((await Y.openPages(url)).map(x => x.fcltyNm)), all.slice(0, 100).map(x => x.fcltyNm)); assert.strictEqual(calls.length, 3); assert(/numOfRows=40/.test(calls[2]));
  });
  await t('한 번에 많이 달라고 하면 거절하는 서버(10)에는 100줄씩', async () => {
    const all = Array.from({ length: 150 }, (_, i) => ({ fcltyNm: 'x' + i })), { Y } = make(u => (/numOfRows=1000/.test(u) ? KEY30.replace('"30"', '"10"') : pubPage(all, u)));
    assert.strictEqual((await Y.openPages((p, n) => `https://x/?pageNo=${p}&numOfRows=${n}`)).length, 150);
  });

  console.log('역 자리');
  const D = X.SUBWAY_DATA, at = i => (i < 0 ? null : [D.st[i][0], D.lines[D.st[i][3][0]][3], J(D.st[i][3].map(l => D.lines[l][0]))]);
  await t('같은 이름의 역은 운영기관의 지역으로: 시청(서울·부산·대전)', () => assert.deepStrictEqual([['1호선', '서울교통공사'], ['1호선', '부산교통공사'], ['1호선', '대전교통공사']].map(([l, o]) => at(X.railStation('시청', l, o))[1]), ['수도권', '부산', '대전']));
  await t('한 지역에 같은 이름이면 노선으로: 양평(5호선·경의중앙선), 신촌, 잠실', () => {
    assert.deepStrictEqual(at(X.railStation('양평', '5호선', '서울교통공사'))[2], ['5호선']); assert.deepStrictEqual(at(X.railStation('양평', '경의중앙선', '한국철도공사'))[2], ['경의중앙선']);
    assert.deepStrictEqual(at(X.railStation('신촌', '2호선', '서울교통공사'))[2], ['2호선']); assert.deepStrictEqual(at(X.railStation('잠실(송파구청)', '8호선', '서울교통공사'))[2], ['8호선']);
  });
  await t('그 지역에 없는 역은 다른 지역의 같은 이름으로 넘기지 않는다', () => { assert.strictEqual(X.railStation('강남', '2호선', '부산교통공사'), -1); assert.strictEqual(X.railStation('없는역이름', '1호선', '서울교통공사'), -1); });
  await t('앱에 든 모든 역이 제 이름·노선으로 제자리를 찾는다(950곳)', () => {
    const org = { 수도권: '서울교통공사', 부산: '부산교통공사', 대구: '대구교통공사', 대전: '대전교통공사', 광주: '광주교통공사' }, bad = [];
    D.st.forEach((s, i) => s[3].forEach(l => { const L = D.lines[l], j = X.railStation(s[0], L[0], org[L[3]]); if (j < 0 || X.hav([s[1], s[2]], [D.st[j][1], D.st[j][2]]) > 700) bad.push(`${s[0]} ${L[0]} → ${j < 0 ? '없음' : D.st[j][0] + ' ' + D.lines[D.st[j][3][0]][0]}`); }));
    assert.deepStrictEqual(bad, []);
  });
  await t('자료에 적히는 이름 꼴(괄호 안의 다른 이름)도 찾는다', () => {
    const bad = ['괴정', '교대', '구서', '남산(부산외국대학교)', '남포', '노포(종합버스터미널)', '당리(사하구청)', '대티(동주대학)', '동대신', '동래', '두실', '명륜', '범내골', '범어사', '범일', '부산', '부산대', '부산진', '부전(부산시민공원.송상현광장)', '사하', '서대신', '서면', '시청(연제)', '신평', '양정', '연산', '온천장', '자갈치', '장전(부산가톨릭대학교)']
      .filter(x => { const i = X.railStation(x, '1호선', '부산교통공사'); return i < 0 || !J(D.st[i][3].map(l => D.lines[l][0])).includes('부산 1호선'); });
    assert.deepStrictEqual(bad, []);
  });
  await t('층이 상세위치에 있으면(B1, F2) 되풀이하지 않는다', () => {
    const r = (f, s) => X.parseChgRail([{ 철도운영기관명: '부산교통공사', 선명: '1호선', 역명: '구서', 충전설비명: '휴대폰', 지상지하구분: '지상', 역층: f, 상세위치: s, 충전설비수: '1', 이용요금: '1600' }])[0].where;
    assert.deepStrictEqual([r('2', '(F2) 표내는 곳 1번 출입구 방향'), r('2', '표내는 곳'), r('', '표내는 곳'), r('2', '')], ['(F2) 표내는 곳 1번 출입구 방향', '지상 2층 표내는 곳', '표내는 곳', '지상 2층']);
  });
  await t('역마다 하나로 모은다: 1·2호선 시청의 여섯 대, 값, 층, 휠체어 충전기와 모르는 역은 빼고', () => {
    const L = J(X.parseChgRail(X.openRows(railPage(F.CHARGE_RAIL, 'https://x/?page=1&perPage=10')).rows));
    assert.deepStrictEqual(L.map(x => [x.name, x.n, x.fee]), [['시청역', 6, '무료'], ['종로5가역', 1, '1,600원'], ['시청역', 1, '1,600원']]);
    assert.strictEqual(L[0].where, '지하 1층 대합실 안내소 앞 / (B1) 9번 출구 쪽'); assert(L[2].lat < 36);
  });
  await t('이용요금 읽기', () => assert.deepStrictEqual(['무료', '0', '0원', '1600', '1,600원', '', '시간당 500원'].map(X.feeKo), ['무료', '무료', '무료', '1,600원', '1,600원', '', '시간당 500원']));

  console.log('시설 이름에서 역 찾기');
  const nameOf = (n, lat, lon) => { const s = X.chgStation(n, lat, lon); return s && [s.i < 0 ? s.name + '(기차역)' : D.st[s.i][0] + '·' + D.lines[D.st[s.i][3][0]][3], s.rest, s.line].filter(Boolean).join(' '); };
  await t('여러 꼴의 이름: 노선·운영기관이 앞뒤에 붙은 것, 괄호 안의 역, 띄어 쓴 것, 잘못 적힌 것, 바뀐 이름', () => {
    const bad = [['잠원역 3호선', 37.5128, 127.0112, '잠원·수도권 3호선'], ['구의역(2호선)', 37.5372, 127.0862, '구의·수도권 2호선'], ['가양역(2)', 37.5616, 126.8544, '가양·수도권'], ['지하철 1호선 서면역', 35.1638, 129.0612, '서면·부산 1호선'], ['지하철역사 (서대전네거리역)', 36.3224, 127.4125, '서대전네거리·대전'],
      ['인천지하철2호선시민공원역', 37.4584, 126.682, '시민공원·수도권 2호선'], ['(에버라인)기흥역', 37.2757, 127.1169, '기흥·수도권'], ['동해선거제해맞이역', 35.1812, 129.069, '거제해맞이·부산'], ['부산김해경전철 덕두역', 35.182, 128.9542, '덕두·부산'], ['대구도시철도공사 정평역', 35.834, 128.7292, '정평·대구'],
      ['사우(김포시청)역', 37.6203, 126.7198, '사우·수도권'], ['동대문문화역사공원', 37.5656, 127.0091, '동대문역사문화공원·수도권'], ['금남로 5가역 대합실', 35.1533, 126.91, '금남로5가·광주 대합실'], ['오산역 환승센터', 37.1459, 127.0668, '오산·수도권 환승센터'], ['센텀시티역 부산2호선', 35.1693, 129.1324, '센텀시티·부산 2호선'],
      ['벡스코역 동해선', 35.1716, 129.1361, '벡스코·부산 동해선'], ['한국철도공사(광주송정역)', 35.1372, 126.7906, '광주송정·광주'], ['연산역(환승역)', 35.1861, 129.0815, '연산·부산'], ['광명KTX역', 37.4164, 126.8849, '광명·수도권'], ['서해구청역', 37.5438, 126.6768, '서구청·수도권'], ['이수역 7호선', 37.4871, 126.9824, '총신대입구·수도권 7호선'],
      ['삼각지역', 37.5348, 126.9737, '삼각지·수도권'], ['역촌역', 37.606, 126.923, '역촌·수도권'], ['곡성역', 35.2836, 127.3037, '곡성(기차역)'], ['KTX오송역', 36.6205, 127.3271, '오송(기차역)'], ['서대전역', 36.3225, 127.404, '서대전(기차역)']].filter(([n, a, b, w]) => nameOf(n, a, b) !== w).map(([n, a, b, w]) => `${n} → ${nameOf(n, a, b)} (${w})`);
    assert.deepStrictEqual(bad, []);
  });
  await t('같은 이름이 여러 도시·노선에 있으면 가까운 것, 자리가 몇 km 틀려도 이름으로', () => {
    assert.deepStrictEqual([nameOf('양평역', 37.4927, 127.4914), nameOf('양평역', 37.5255, 126.886)], ['양평·수도권', '양평·수도권']); assert.notStrictEqual(X.chgStation('양평역', 37.4927, 127.4914).i, X.chgStation('양평역', 37.5255, 126.886).i);
    assert.strictEqual(nameOf('다대포항역', 35.1035, 128.9942), '다대포항·부산');
  });
  await t('역이 아닌 시설은 아니라고: 역사박물관·지역아동센터·주민센터·지하철역', () => { for (const n of ['서울역사박물관', '가온지역아동센터', '권역재활병원', '역삼1동주민센터', '지하철역', '가온광역', '제2주차구역']) if (n !== '가온광역') assert.strictEqual(X.chgStation(n, 37.57, 126.98), null, n); });
  await t('자리 글: 되풀이되는 역 이름을 빼고, 줄임말을 풀고, 환승역이면 노선을 앞에', () => {
    const f = (n, w, a, b) => X.chgSpot(w, X.chgStation(n, a, b), n);
    assert.strictEqual(f('종각역', '종각역(1번출구 앞)', 37.57, 126.983), '1번출구 앞'); assert.strictEqual(f('지하철역사 (오룡역)', '지하철역사 (오룡역)', 36.3289, 127.4053), '');
    assert.strictEqual(f('노원역(7호선)', '지하1층 E/V 옆', 37.6563, 127.063), '7호선 지하1층 엘리베이터 옆'); assert.strictEqual(f('잠원역 3호선', 'EV 1호기 옆-개찰구 외', 37.5128, 127.0112), '엘리베이터 1호기 옆(개찰구 밖)'); assert.strictEqual(f('오산역 환승센터', '로비', 37.1459, 127.0668), '환승센터 로비');
  });

  console.log('여는 시간');
  const P = (...h) => ({ k: 'pub', h: h.map(x => (x ? x.split('~').map(v => +v.slice(0, 2) * 60 + +v.slice(3)) : null)) }), when = s => new Date(s + '+09:00');
  const DAYS = P('09:00~18:00', '00:00~00:00', '00:00~00:00');
  await t('평일 낮은 열림, 밤은 닫힘, 토요일·일요일·성탄절은 쉬는 곳', () => {
    const L = ['2026-12-22T10:00', '2026-12-22T18:00', '2026-12-22T08:59', '2026-12-26T10:00', '2026-12-27T10:00', '2026-12-25T10:00'].map(s => X.chgOpen(DAYS, when(s)));
    assert.deepStrictEqual(J(L.map(x => x.open)), [true, false, false, false, false, false]);
    assert.strictEqual(L[0].text, '18:00까지'); assert.strictEqual(L[1].text, '지금 닫힘 · 09:00~18:00'); assert.strictEqual(L[3].text, '오늘은 닫음 · 평일 09:00~18:00');
  });
  await t('24시간, 밤을 넘기는 곳, 적지 않은 곳(모름), 역', () => {
    assert.deepStrictEqual(J(X.chgOpen(P('00:00~23:59', '00:00~23:59', '00:00~23:59'), when('2026-12-27T03:00'))), { open: true, text: '24시간' });
    const N = P('18:00~02:00', '18:00~02:00', '18:00~02:00'); assert.deepStrictEqual(['2026-12-22T23:00', '2026-12-22T01:00', '2026-12-22T12:00'].map(s => X.chgOpen(N, when(s)).open), [true, true, false]);
    assert.strictEqual(X.chgOpen(P('00:00~00:00', '00:00~00:00', '00:00~00:00'), when('2026-12-22T10:00')).open, null); assert.strictEqual(X.chgOpen({ k: 'pub', h: null }).open, null);
    assert.strictEqual(X.chgOpen({ k: 'rail', h: null }).text, '역이 열려 있는 동안');
    const S = { k: 'rail', h: P('05:00~23:59', '00:00~23:59', '').h }; assert.deepStrictEqual(J(['2026-12-22T03:00', '2026-12-26T03:00', '2026-12-27T03:00'].map(s => X.chgOpen(S, when(s)))), [{ open: false, text: '지금 닫힘 · 05:00~23:59' }, { open: null, text: '역이 열려 있는 동안' }, { open: null, text: '평일 05:00~23:59' }]);
  });

  console.log('받아 두기');
  await t('두 자료를 받아 이 기기에 두고, 다시 열면 인터넷 없이. 키는 주소에 맞게, 역 자료는 가장 새 판', async () => {
    const { Y, calls, disk } = make(serve());
    await Y.loadCharge();
    assert.deepStrictEqual([Y.CHG.pub.length, Y.CHG.rail.length, Object.keys(Y.CHG.err).length], [3, 3, 0]);
    assert(calls.some(u => /tn_pubr.*serviceKey=k%2F1%2B%3D&/.test(u)) && calls.some(u => /odcloud.kr\/api\/15151819\/v1\/uddi:b\?/.test(u)), calls.join('\n'));
    const n = calls.length; await Y.loadCharge(); assert.strictEqual(calls.length, n);
    const Z = make(() => new Error('down'), { disk }); await Z.Y.loadCharge(); assert.deepStrictEqual([Z.Y.CHG.pub.length, Z.calls.length], [3, 0]);
    const N = make(() => new Error('down'), { disk, key: '' }); await N.Y.loadCharge(); assert.strictEqual(N.Y.CHG.rail.length, 3);
  });
  await t('한 달이 지나면 새로, ‘자료 받기’는 언제나 새로. 못 받으면 전에 받은 것을 그대로', async () => {
    const { disk } = await (async () => { const m = make(serve()); await m.Y.loadCharge(); return m; })(), k = Object.keys(disk)[0], d = JSON.parse(disk[k]);
    disk[k] = JSON.stringify({ ...d, t: { pub: Date.now() - 31 * 864e5, rail: Date.now() - 31 * 864e5 } });
    const Z = make(() => new Error('down'), { disk }); await Z.Y.loadCharge(); assert(Z.calls.length > 0); assert.deepStrictEqual([Z.Y.CHG.pub.length, Object.keys(Z.Y.CHG.err).sort().join()], [3, 'pub,rail']);
    disk[k] = JSON.stringify(d); const W = make(serve(), { disk }); await W.Y.loadCharge(); assert.strictEqual(W.calls.length, 0); await W.Y.loadCharge({ fresh: true }); assert(W.calls.length >= 3);
  });
  await t('하나만 활용신청했으면 그것만, 다른 하나는 까닭을', async () => {
    const { Y } = make(serve({ rail: () => ({ status: 401, text: '{"code":-401,"msg":"유효하지 않은 인증키 입니다."}' }) }));
    await Y.loadCharge(); assert.deepStrictEqual([Y.CHG.pub.length, Y.CHG.rail, Y.CHG.err.rail.code], [3, null, '30']); assert(Y.chgHas());
  });
  await t('나중에 다른 하나도 활용신청하면 그것만 받는다. 되지 않는 것을 열 때마다 되풀이해 묻지는 않는다(10분)', async () => {
    let ok = false; const { Y, calls } = make(serve({ rail: u => (ok ? railPage(F.CHARGE_RAIL, u) : { status: 401, text: '{"code":-401,"msg":"유효하지 않은 인증키 입니다."}' }) }));
    await Y.loadCharge(); const n = calls.length; ok = true; await Y.loadCharge(); assert.strictEqual(calls.length, n);
    Y.CHG.tried -= 11 * 60e3; await Y.loadCharge(); const more = calls.slice(n);
    assert.deepStrictEqual([Y.CHG.rail.length, Object.keys(Y.CHG.err).length, more.some(u => /tn_pubr/.test(u))], [3, 0, false]);
    await Y.loadCharge(); assert.strictEqual(calls.length, n + more.length);
  });
  await t('키를 바꾸면 기다리지 않고 바로 다시', async () => {
    const { Y, calls } = make(u => (/serviceKey=good/.test(u) ? serve()(u) : /infuser/.test(u) ? DOCS : { status: 403, text: KEY30 }));
    await Y.loadCharge(); assert(!Y.chgHas()); const n = calls.length; await Y.loadCharge(); assert.strictEqual(calls.length, n);
    Y.store.settings.bikeKey = 'good'; await Y.loadCharge(); assert.deepStrictEqual([Y.CHG.pub.length, Y.CHG.rail.length, Object.keys(Y.CHG.err).length], [3, 3, 0]);
  });
  await t('새 판 목록을 못 받으면 아는 판으로. 같은 때 두 번 불러도 한 번만 받는다', async () => {
    const { Y, calls } = make(serve({ docs: new Error('down') })); await Promise.all([Y.loadCharge(), Y.loadCharge()]);
    assert.strictEqual(calls.filter(u => u.includes(Y.CHG_RAIL_PATH)).length, 1); assert.strictEqual(calls.filter(u => /tn_pubr/.test(u)).length, 1);
  });
  await t('키가 없고 받아 둔 것도 없으면 아무 데도 묻지 않는다', async () => { const { Y, calls } = make(serve(), { key: '' }); await Y.loadCharge(); assert.strictEqual(calls.length, 0); assert(!Y.chgHas()); });

  console.log('가까운 곳');
  await t('가까운 순, 지금 닫힌 곳은 뒤로, 먼 곳(부산)은 빼고', async () => {
    const { Y } = make(serve()); await Y.loadCharge();
    assert.deepStrictEqual(J(Y.nearCharge(HOME, { now: when('2026-12-22T21:00') }).map(x => x.name)), ['시청역', '나래복지관', '다솜도서관', '종로5가역', '가온동 주민센터']);
    assert.deepStrictEqual(J(Y.nearCharge(HOME, { now: when('2026-12-22T11:00') }).map(x => x.name).slice(0, 2)), ['가온동 주민센터', '시청역']);
    assert.deepStrictEqual(J(Y.nearCharge(HOME, { within: 300, kind: 'rail' }).map(x => x.name)), ['시청역']);
  });
  console.log('앱에 든 역 목록');
  const B = X.chgBuilt(), BL = X.chgList(), area = x => (x.i < 0 ? '기차역' : D.lines[D.st[x.i][3][0]][3]);
  await t('줄마다 꼴이 맞다: 노선도에 있는 역(없으면 이름이 역·괄호로 끝남), 자리 글, 시간, 요금, 겹친 줄 없음', () => {
    const bad = [], seen = new Set();
    for (const [k, L] of Object.entries(B)) for (const x of L) {
      const id = [k, x.name, x.lat, x.lon, x.where].join('|'); if (seen.has(id)) bad.push('겹침 ' + id); seen.add(id);
      if (!/[역)]$/.test(x.name) && X.chgNode(x.name, x.lat, x.lon, 30) < 0) bad.push('노선도에 없음 ' + id);
      if (/[역)]$/.test(x.name) && !/\(/.test(x.name) && X.chgNode(x.name, x.lat, x.lon, 3000) >= 0) bad.push('노선도에 있음 ' + id);
      if (!x.where || x.where.length > 45 || /  |^\s|\s$|E\/|EV|Y$|\d번출/.test(x.where)) bad.push('자리 글 ' + id);
      if (!(x.lat > 33 && x.lat < 38.7 && x.lon > 126 && x.lon < 130)) bad.push('자리 ' + id);
      if (x.h && !(x.h.length === 3 && x.h[0] && x.h.every(r => !r || (r.length === 2 && r.every(v => v >= 0 && v <= 1440) && r[0] !== r[1])))) bad.push('시간 ' + id + JSON.stringify(x.h));
      if (k === 'paid' ? !(x.n > 0 && /^1,[06]00원$/.test(x.fee)) : x.fee || x.n) bad.push('요금 ' + id);
    }
    assert.deepStrictEqual(bad, []); assert.match(X.CHG_DATA.at, /^20\d\d-\d\d-\d\d$/);
  });
  await t('역마다 하나: 409곳, 이름과 지역이 같은 것이 둘 나오지 않고 600m 안에 같은 이름이 없다', () => {
    assert.strictEqual(BL.length, 409); assert.strictEqual(X.chgBuiltN(), 409); assert(BL.every(x => x.k === 'rail'));
    assert.strictEqual(new Set(BL.map(x => x.name + area(x))).size, BL.length);
    const n = {}; BL.forEach(x => { n[area(x)] = (n[area(x)] || 0) + 1; }); assert.deepStrictEqual(n, { 부산: 113, 수도권: 172, 대구: 80, 기차역: 17, 대전: 22, 광주: 5 });
  });
  const st = (n, a) => BL.find(x => x.name === n && (!a || area(x) === a)), pick = x => [x.where, x.n, x.fee, x.h && x.h[0].join('~'), x.free];
  await t('환승역의 두 충전기, 무료와 유료를 한 줄로. 유료만 있는 역은 대수와 요금', () => {
    assert.deepStrictEqual(pick(st('동대문역사문화공원역')), ['2호선(2번 출구 하부 비상출입문 옆) / 4호선 지하 1층 역무실 앞 엘리베이터 뒤편', 0, '', '300~1439', true]);
    assert.deepStrictEqual(pick(st('서면역')), ['1호선 15번 출구 인근 / 지하 1층 13번 출입구 쪽·역무실 앞 등(1,600원)', 0, '', null, true]);
    assert.deepStrictEqual(pick(st('시청역', '부산')), ['지하 1층 3번 출입구 방향', 1, '1,600원', null, false]); assert.deepStrictEqual(pick(st('서대전네거리역')).slice(1, 3), [2, '1,000원']);
    assert.match(st('반월당역').where, / 외 2곳$/); assert(st('부산역(기차)') && st('부산역', '부산') && st('강릉역').i < 0);
  });
  await t('키 없이 가까운 역: 가까운 순, 새벽에는 닫힌 역이라고', () => {
    const L = J(X.nearCharge({ lat: 37.5702, lon: 126.9831 }, { now: when('2026-12-24T15:00') })); assert.deepStrictEqual(L.slice(0, 3).map(x => [x.name, x.o.text]), [['종각역', '23:59까지'], ['광화문역', '23:59까지'], ['안국역', '23:59까지']]);
    const N = X.nearCharge({ lat: 37.5702, lon: 126.9831 }, { now: when('2026-12-24T03:00') }); assert(N.length && N.every(x => x.o.open === false)); assert.match(N[0].o.text, /^지금 닫힘 · 05:00~23:59$/);
    assert.deepStrictEqual(J(X.nearCharge({ lat: 35.8, lon: 127.6 })), []);
  });
  await t('출처: 앱에 든 목록이면 읽은 달을, 하나만 받았으면 받은 것과 앱에 든 것을 나눠서', async () => {
    assert.match(X.chgCredit(), /^역의 충전기: 공공데이터포털 ‘전국전동휠체어급속충전기표준데이터’·국가철도공단 ‘휴대폰충전설비’\(앱에 든 목록, 2026년 12월에 읽음\)\.$/);
    const { Y } = make(serve({ rail: () => ({ status: 401, text: '{"code":-401,"msg":"x"}' }) })); await Y.loadCharge(); assert.match(Y.chgCredit(), /^충전하는 곳: 공공데이터포털 ‘전국전동휠체어급속충전기표준데이터’\(오늘 받음\)\. 역의 충전기: 공공데이터포털 국가철도공단 ‘휴대폰충전설비’\(앱에/);
  });

  console.log('받은 자료를 역마다 한 줄로');
  const live = async (pub, rail) => { const { Y } = make(serve({ pub: v => pubPage(pub, v), rail: rail ? v => railPage(rail, v) : () => ({ status: 401, text: '{"code":-401,"msg":"x"}' }) })); await Y.loadCharge(); return Y; };
  const pt = (n, lat, lon, where, h, o = {}) => row(n, where, new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10), 'Y', h, { latitude: String(lat), longitude: String(lon), ...o });
  await t('지자체 자료의 역은 역으로: 노선도의 자리, 줄 셋을 하나로, 주말 00:00~00:00 은 닫는 날이 아니라 적지 않은 것', async () => {
    const Y = await live([pt('선릉역', 37.5099, 127.066, '선릉역 지하1번출구와 화장실 사이', ['05:30~23:59', '00:00~00:00', '00:00~00:00']), pt('노원역(7호선)', 37.6563, 127.063, '지하1층', '05:00~23:00'), pt('노원역(4호선)', 37.6562, 127.063, '1층', '05:00~23:00'), pt('가온동 주민센터', 37.51, 127.05, '1층', '09:00~18:00')], F.CHARGE_RAIL);
    const L = J(Y.chgList()), s = L.find(x => x.name === '선릉역'), w = L.filter(x => x.name === '노원역');
    assert(X.hav([s.lon, s.lat], [127.0486, 37.5044]) < 30 && s.k === 'rail' && s.where === '지하1번출구와 화장실 사이'); assert.strictEqual(X.chgOpen(s, when('2026-12-26T10:00')).text, '평일 05:30~23:59');
    assert.deepStrictEqual(w.map(x => [x.where, x.h[0]]), [['7호선 지하1층 / 4호선 1층', [300, 1380]]]); assert.deepStrictEqual(L.filter(x => x.k === 'pub').map(x => x.name), ['가온동 주민센터']);
  });
  await t('같은 역이 두 자료에 있으면 하나로(부산 시청: 휴대폰 칸 + 유료), 3년 넘은 줄은 쓰지 않는다', async () => {
    const Y = await live([pt('시청역', 35.1798, 129.0766, '5번출구 앞', '00:00~23:59'), pt('지하철역사 (중앙로역)', 36.328, 127.425, '지하철역사 (중앙로역)', '05:00~00:00', { referenceDate: '2021-10-27' })], F.CHARGE_RAIL);
    const L = J(Y.chgList()), s = L.filter(x => x.name === '시청역' && x.lat < 36);
    assert.deepStrictEqual(s.map(x => [x.where, x.fee, x.h, x.free]), [['5번출구 앞 / 지하 1층 고객센터 맞은편(1,600원)', '', null, true]]); assert(!L.some(x => x.name === '중앙로역'));
  });
  await t('한쪽만 받았으면 받지 않은 쪽은 앱에 든 목록으로, 받은 쪽의 앱 목록은 쓰지 않는다', async () => {
    const L = (await live([pt('가온동 주민센터', 37.57, 126.99, '1층', '09:00~18:00')], null)).chgList(); assert(!L.some(x => x.name === '종각역')); assert.strictEqual(L.find(x => x.name === '해운대역').fee, '1,600원');
    const { Y } = make(serve({ pub: () => KEY30 })); await Y.loadCharge(); const M = Y.chgList(); assert(M.some(x => x.name === '종각역') && !M.some(x => x.name === '해운대역'));
  });
  await t('역 이름이 자리 칸에만 있는 줄(교통시설 — 가온역(…))도 역으로, 겹친 줄은 하나로(옛 판이 받아 둔 자료)', async () => {
    const Y = await live([pt('교통시설', 37.6446, 127.0513, '녹천역(3, 4번출구 안쪽)', '05:00~00:20')], F.CHARGE_RAIL); assert.deepStrictEqual(J(Y.chgList().filter(x => x.name === '녹천역').map(x => [x.k, x.where, x.h[0]])), [['rail', '3, 4번출구 안쪽', [300, 20]]]);
    const o = J(Y.CHG.pub[0]); delete o.at; const e = { ...o, name: '가온회관', where: '로비' }; Y.CHG.pub = [o, o, e, e]; assert.strictEqual(Y.chgList().filter(x => x.name === '녹천역').length, 1); assert.strictEqual(Y.chgList().filter(x => x.k === 'pub').length, 1);
  });

  console.log('대중교통으로 가는 길');
  const leg = (kind, a, b) => ({ kind, from: a, to: b }), q = (name, lat, lon) => ({ name, lat, lon }), nav = (Y, legs, k = 0) => J(Y.powerOnWay({ tg: { view: () => ({ k }) }, it: { legs } })).map(x => x.name);
  const BU = [leg('walk'), leg('subway', q('시청', 35.1797, 129.0767), q('서면', 35.1577, 129.0588)), leg('walk'), leg('subway', q('서면', 35.158, 129.0592), q('벡스코(시립미술관)', 35.1689, 129.1387)), leg('walk')];
  await t('키 없이도 서울·인천·부산: 타고 내리고 갈아타는 역마다 한 번씩', () => {
    assert.deepStrictEqual(nav(X, BU), ['시청역', '서면역', '벡스코역']); assert.deepStrictEqual(nav(X, BU, 2), ['서면역', '벡스코역']);
    assert.deepStrictEqual(nav(X, [leg('subway', q('종각', 37.57, 126.983), q('동대문', 37.571, 127.009)), leg('walk'), leg('subway', q('동대문', 37.5712, 127.0093), q('동대문역사문화공원(DDP)', 37.5651, 127.0078))]), ['종각역', '동대문역', '동대문역사문화공원역']);
    assert.deepStrictEqual(nav(X, [leg('subway', q('인천시청', 37.4575, 126.7019), q('이수', 37.4868, 126.982))]), ['인천시청역', '총신대입구역']);
  });
  await t('지하철은 그 역만(곁의 다른 역은 아님), 버스·기차는 350m 안의 역, 안내가 아니면 없음', async () => {
    const Y = await live([pt('가온동 주민센터', 37.57, 126.99, '1층', '09:00~18:00')], F.CHARGE_RAIL), P1 = q('을지로입구', 37.566, 126.979), P2 = q('가온정류장', 37.566, 126.979), Z = q('먼곳', 37.7, 127.3);
    assert.deepStrictEqual([nav(Y, [leg('subway', P1, Z)]), nav(Y, [leg('bus', P2, Z)])], [[], ['시청역']]); assert.deepStrictEqual(nav(X, [leg('train', q('강릉역', 37.7644, 128.8996), q('부산역', 35.1151, 129.0415))]), ['강릉역', '부산역(기차)']);
    assert.deepStrictEqual(J([X.powerOnWay(null), X.powerOnWay({})]), [[], []]);
  });

  console.log('편의점');
  const ph = L => JSON.stringify({ features: L.map(x => ({ geometry: { coordinates: [x.lon, x.lat] }, properties: { name: x.name, osm_key: 'shop', osm_value: 'convenience', type: 'house' } })) });
  await t('편의점: 가까운 순, 25m 안의 겹친 곳은 하나로, 이름이 없으면 ‘편의점’, 같은 자리에서는 다시 묻지 않는다', async () => {
    const L = [{ name: 'GS25 나래점', lon: 126.9766, lat: 37.5682 }, { name: 'CU 가온점', lon: 126.9792, lat: 37.566 }, { name: 'CU가온', lon: 126.97921, lat: 37.56601 }, { name: '', lon: 126.978, lat: 37.5664 }, { name: '세븐일레븐 먼점', lon: 127.1, lat: 37.6 }];
    const { Y, calls } = make(() => ph(L)); assert.deepStrictEqual(J((await Y.fetchStores(HOME)).map(x => [x.name, x.k])), [['편의점', 'store'], ['CU 가온점', 'store'], ['GS25 나래점', 'store']]);
    assert(/\/reverse\?lat=37\.56650&lon=126\.97800&radius=1\.2&limit=15&lang=default&osm_tag=shop:convenience$/.test(calls[0]), calls[0]);
    await Y.fetchStores({ lat: 37.56652, lon: 126.97801 }); assert.strictEqual(calls.length, 1);
  });
  await t('Photon 이 되지 않거나 비면 Nominatim 에서 종류로(좁은 네모 안), 이름이 없으면 ‘편의점’', async () => {
    const N = JSON.stringify([{ lat: '37.5661', lon: '126.9791', name: 'CU 가온점', category: 'shop', type: 'convenience', address: { road: '가온로', house_number: '7', city: '서울' } }, { lat: '37.5669', lon: '126.9771', name: '', category: 'shop', type: 'convenience', display_name: '9, 나래길', address: { road: '나래길', house_number: '9', city: '서울' } }]);
    for (const first of [new Error('down'), ph([])]) {
      const { Y, calls } = make(u => (/photon/.test(u) ? first : N)), L = J(await Y.fetchStores(HOME));
      assert.deepStrictEqual(L.map(x => x.name), ['편의점', 'CU 가온점']); assert.match(L[0].addr, /나래길 9/);
      assert(/nominatim.*bounded=1&viewbox=126\.9645,37\.5557,126\.9915,37\.5773&q=%5Bshop%3Dconvenience%5D$/.test(calls[1]), calls[1]);
    }
  });
  await t('어디에도 닿지 않으면 오류로 알린다(빈 목록과 다르게)', async () => { const { Y, calls } = make(() => new Error('down')); assert((await err(Y.fetchStores(HOME))).kind === 'network'); assert.strictEqual(calls.length, 2); });

  console.log('앱·검색 말');
  await t('충전돼지·완충이: 플레이 스토어의 그 앱, 아이폰은 앱 스토어', () => {
    const a = J(X.appLinks(X.CHG_APPS.piggy)); assert(a.intent.startsWith('intent://details?id=com.panda.charge#Intent;scheme=market;package=com.android.vending;')); assert.strictEqual(a.ios, 'https://apps.apple.com/kr/app/id1493471671');
    assert.strictEqual(X.appLinks(X.CHG_APPS.wanchung).play, 'https://play.google.com/store/apps/details?id=io.everyportable');
  });
  await t('검색 칸의 말: 충전돼지·보조배터리·핸드폰 충전은 되고, 전기차 충전소·돼지갈비는 아님', () => {
    for (const q of ['충전돼지', '충전 돼지', '보조배터리', '보조 배터리 대여', '핸드폰 충전', '휴대폰충전', '폰 충전', '완충이', '배터리 대여', '충전할 곳']) assert(X.POWER_WORDS.test(q), q);
    for (const q of ['전기차 충전소', '돼지갈비', '시청역', '배터리공원', '충전기 대리점']) assert(!X.POWER_WORDS.test(q), q);
  });

  console.log('앞으로 갈 길·이어서 안내');
  await t('앞으로 갈 길: 지금 자리부터 회전마다, 끝은 도착과 목적지', () => {
    const steps = [{ kind: 'depart', at: 0 }, { kind: 'turn', mod: 'right', at: 900, voice: true, name: '가온로' }, { kind: 'exit', mod: 'right', at: 3000, voice: true, toward: '나래' }, { kind: 'arrive', at: 3400, voice: true }];
    const n = { dest: { name: '시험극장', addr: '가상구' }, route: { steps }, lastSt: { d: 100 } };
    assert.deepStrictEqual(J(X.aheadList(n).map(x => [Math.round(x.d), x.t, x.sub])), [[800, '우회전', '가온로'], [2100, '오른쪽 출구', '나래 방면'], [400, '도착', '시험극장']]);
    assert.strictEqual(X.aheadSay(n), '800미터 가서 우회전, 그다음 2.1킬로미터 가서 오른쪽 출구 나래 방면, 그다음 400미터 가서 도착');
    n.lastSt = null; n.route.steps = [...steps.slice(0, 3), { kind: 'turn', mod: 'left', at: 3200, voice: true, name: '' }, steps[3]];
    assert.match(X.aheadSay(n), /좌회전\. 목적지는 시험극장$/);
  });
  const now = Date.now(), rec = o => ({ [X.RESUME_KEY]: JSON.stringify({ v: 1, t: now - 20 * 60e3, dest: { name: '시험극장', lat: 37.571, lon: 126.9995 }, stops: [], kind: 'walk', lv: 3, rem: 900, ...o }) });
  await t('이어서 안내: 45초~6시간 전 기록만. 방금 것은 남겨 두고, 오래된 것·다 온 것은 지운다', () => {
    let m = make(() => '', { ls: rec() }); assert.strictEqual(m.Y.resumeLoad().dest.name, '시험극장');
    m = make(() => '', { ls: rec({ t: now - 10e3 }) }); assert.strictEqual(m.Y.resumeLoad(), null); assert(m.ls[X.RESUME_KEY]);
    m = make(() => '', { ls: rec({ t: now - 7 * 3600e3 }) }); assert.strictEqual(m.Y.resumeLoad(), null); assert(!m.ls[X.RESUME_KEY]);
    m = make(() => '', { ls: rec(), me: { lat: 37.5712, lon: 126.9993 } }); assert.strictEqual(m.Y.resumeLoad(), null); assert(!m.ls[X.RESUME_KEY]);
    m = make(() => '', { ls: rec({ dest: { name: 'x' } }) }); assert.strictEqual(m.Y.resumeLoad(), null);
    m = make(() => '', { ls: { [X.RESUME_KEY]: '{깨진' } }); assert.strictEqual(m.Y.resumeLoad(), null);
  });
  await t('충전하러 가다 꺼졌으면 원래 가던 곳으로', () => {
    const m = make(() => '', { ls: rec({ dest: { name: 'CU 가온점', lat: 37.566, lon: 126.9792 }, after: { v: 1, t: 1, dest: { name: '원래 가던 곳', lat: 37.6, lon: 127.05 }, kind: 'transit', stops: [], side: 1 } }) });
    const r = m.Y.resumeLoad(); assert.deepStrictEqual([r.dest.name, r.kind, r.side], ['원래 가던 곳', 'transit', 1]);
  });
  if (fails) { console.log(`\n실패 ${fails}`); process.exit(1); }
  console.log('\n모두 통과');
})();
