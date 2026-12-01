// ───────────────────────── 택시 부르기(v4.4) ─────────────────────────
// 경로 화면의 이동 방법 ‘택시’(장소 카드의 ‘택시’ 단추로도): 차량 길(추천 하나)로 걸리는 시간·거리·어림 요금을 보이고 택시 앱으로 넘긴다.
//  · 카카오 T: kakaot://taxi/set?origin_lat·origin_lng·dest_lat·dest_lng — 카카오모빌리티가 공개한 문서는 없고,
//    여러 공개 서비스(대학 택시 합승 앱 등)가 쓰는 꼴. 출발지를 모르면 kakaot://taxi?dest_lat·dest_lng(앱이 지금 위치에서).
//    안드로이드는 intent(앱이 없으면 플레이 스토어), 아이폰은 앱 주소(1.6초 안에 안 열리면 앱 스토어). 컴퓨터에서는 부를 수 없다.
//  · 우버(Uber — 우리나라에서는 우버 택시): https://m.uber.com/ul/?action=setPickup&pickup=my_location(또는 pickup[latitude]…)
//    &dropoff[latitude]·dropoff[longitude]·dropoff[nickname] — 우버 공식 딥링크. 앱이 있으면 앱, 없으면 설치 화면이나 웹.
//  · 요금(어림): 서울 중형 택시(2023-02-01 04시~) 기본 4,800원(1.6km까지), 그 뒤 131m마다 100원.
//    심야 22~23시·02~04시는 20%(기본 5,800원·120원), 23~02시는 40%(6,700원·140원).
//    막혀서 시속 15.72km 아래로 달릴 때 30초마다 붙는 시간 요금, 통행료, 시계 외 할증(20%)은 넣지 않아 ‘~부터’로 보인다.
//    다른 도시는 요금이 다르다(경기·인천은 서울과 거의 같다).
const TAXI_FARE = { day: [4800, 100], n20: [5800, 120], n40: [6700, 140], baseM: 1600, stepM: 131 };
// 거리(m)·탄 시각 → { won, night(할증 %) }
function taxiFare(distM, when = new Date()) {
  const H = when.getHours();
  const night = H >= 23 || H < 2 ? 40 : H >= 22 || H < 4 ? 20 : 0;
  const [base, unit] = TAXI_FARE[night === 40 ? 'n40' : night === 20 ? 'n20' : 'day'];
  const steps = Math.max(0, Math.floor((distM - TAXI_FARE.baseM) / TAXI_FARE.stepM));
  return { won: base + steps * unit, night };
}
// 택시 앱 주소. o: 출발지 { lat, lon, name } (null 이면 앱이 지금 위치에서), d: 도착지 { lat, lon, name|label }
// here: o 가 이 기기의 지금 위치 — 카카오 T 에는 좌표로 넣고, 우버는 pickup=my_location(앱이 지금 위치를 다시 잡는다)
function taxiLinks(o, d, { here = false } = {}) {
  const c = v => (+v).toFixed(6);
  const dn = String((d && (d.label || d.name)) || '도착지').trim();
  const q = o ? `origin_lat=${c(o.lat)}&origin_lng=${c(o.lon)}&dest_lat=${c(d.lat)}&dest_lng=${c(d.lon)}` : `dest_lat=${c(d.lat)}&dest_lng=${c(d.lon)}`;
  const path = o ? 'taxi/set' : 'taxi';
  const pick = o && !here ? `pickup[latitude]=${c(o.lat)}&pickup[longitude]=${c(o.lon)}&pickup[nickname]=${encodeURIComponent(String(o.name || '출발지').trim())}` : 'pickup=my_location';
  return {
    kakaoApp: `kakaot://${path}?${q}`,
    kakaoIntent: `intent://${path}?${q}#Intent;scheme=kakaot;package=com.kakao.taxi;end`,
    kakaoStore: 'https://apps.apple.com/kr/app/id981110422',
    uber: `https://m.uber.com/ul/?action=setPickup&${pick}&dropoff[latitude]=${c(d.lat)}&dropoff[longitude]=${c(d.lon)}&dropoff[nickname]=${encodeURIComponent(dn)}`,
  };
}
