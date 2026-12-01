// 택시(v4.4) 단위 시험: node test/unit-taxi.js
//  · 어림 요금: 서울 중형 택시 기본 4,800원(1.6km)·131m마다 100원, 심야 20%(22~23·02~04시)·40%(23~02시)
//  · 택시 앱 주소: 카카오 T(출발지가 있으면 taxi/set 에 출발·도착, 없으면 도착만 — 안드로이드 intent), 우버 공식 딥링크(지금 위치면 my_location)
const assert = require('assert');
const load = require('./load');
const X = load(['00-util', '05-route', '05c-transit', '05d-taxi']);
let fails = 0;
const t = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { fails++; console.log('  FAIL', name, '-', e.message); } };
const J = x => JSON.parse(JSON.stringify(x));
const at = hm => new Date(`2026-12-02T${hm}:00`);       // 지역 시각

console.log('어림 요금');
t('1.6km 까지 기본 4,800원, 131m 지나면 4,900원', () => assert.deepStrictEqual([X.taxiFare(800, at('14:00')).won, X.taxiFare(1600, at('14:00')).won, X.taxiFare(1730, at('14:00')).won, X.taxiFare(1731, at('14:00')).won], [4800, 4800, 4800, 4900]));
t('10km 낮: 4,800 + 64 × 100 = 11,200원, 할증 없음', () => assert.deepStrictEqual(J(X.taxiFare(10000, at('14:00'))), { won: 11200, night: 0 }));
t('10km 밤 10시 반·새벽 3시: 20%(5,800 + 64 × 120 = 13,480원)', () => assert.deepStrictEqual([J(X.taxiFare(10000, at('22:30'))), J(X.taxiFare(10000, at('03:00')))], [{ won: 13480, night: 20 }, { won: 13480, night: 20 }]));
t('10km 밤 11시 반·새벽 1시: 40%(6,700 + 64 × 140 = 15,660원)', () => assert.deepStrictEqual([J(X.taxiFare(10000, at('23:30'))), J(X.taxiFare(10000, at('01:59')))], [{ won: 15660, night: 40 }, { won: 15660, night: 40 }]));
t('경계: 21:59 낮, 22:00 20%, 23:00 40%, 02:00 20%, 04:00 낮', () => assert.deepStrictEqual(['21:59', '22:00', '23:00', '02:00', '04:00'].map(x => X.taxiFare(5000, at(x)).night), [0, 20, 40, 20, 0]));
t('이동 방법 이름에 택시', () => assert.strictEqual(X.MODE_KO.taxi, '택시'));

console.log('택시 앱 주소');
const O = { lat: 37.5665, lon: 126.978, name: '서울시청 앞' }, D = { lat: 37.5711, lon: 126.9995, name: '대학로 사무실', label: '' };
t('출발지 있음: 카카오 T taxi/set(출발·도착 좌표), 안드로이드 intent(앱이 없으면 플레이 스토어)', () => {
  const L = J(X.taxiLinks(O, D));
  assert.strictEqual(L.kakaoApp, 'kakaot://taxi/set?origin_lat=37.566500&origin_lng=126.978000&dest_lat=37.571100&dest_lng=126.999500');
  assert.strictEqual(L.kakaoIntent, 'intent://taxi/set?origin_lat=37.566500&origin_lng=126.978000&dest_lat=37.571100&dest_lng=126.999500#Intent;scheme=kakaot;package=com.kakao.taxi;end');
  assert.strictEqual(L.kakaoStore, 'https://apps.apple.com/kr/app/id981110422');
});
t('출발지를 고른 경우 우버: pickup 좌표·이름, dropoff 좌표·이름', () => {
  const u = J(X.taxiLinks(O, D)).uber;
  assert.strictEqual(u, 'https://m.uber.com/ul/?action=setPickup&pickup[latitude]=37.566500&pickup[longitude]=126.978000&pickup[nickname]=' + encodeURIComponent('서울시청 앞') +
    '&dropoff[latitude]=37.571100&dropoff[longitude]=126.999500&dropoff[nickname]=' + encodeURIComponent('대학로 사무실'));
});
t('지금 위치에서(here): 카카오 T 는 좌표, 우버는 my_location', () => {
  const L = J(X.taxiLinks(O, D, { here: true }));
  assert(L.kakaoApp.startsWith('kakaot://taxi/set?origin_lat=37.566500'));
  assert(L.uber.startsWith('https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=37.571100'), L.uber);
});
t('출발지를 모르면 카카오 T 는 도착만(taxi?dest_…), 우버는 my_location', () => {
  const L = J(X.taxiLinks(null, D));
  assert.strictEqual(L.kakaoApp, 'kakaot://taxi?dest_lat=37.571100&dest_lng=126.999500');
  assert(L.uber.includes('pickup=my_location'));
});
t('도착지 이름은 별칭(집·회사)이 있으면 그것으로', () => assert(J(X.taxiLinks(null, { ...D, label: '회사' })).uber.endsWith('dropoff[nickname]=' + encodeURIComponent('회사'))));

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
