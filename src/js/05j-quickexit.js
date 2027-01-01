// ───────────────────────── 지하철 빠른 하차(v7.5) ─────────────────────────
// 내려서 나갈 출구에 가까운 계단 앞에 서는 문을 타기 전에 알려 준다: ‘빠른 하차 3-2’(앞에서 세 번째 칸의 두 번째 문). ODsay 가 알려 주는 ‘빠른 환승’과 같은 모양.
// 자료(07l-exitdoors.js, tools/doors.js): 서울 1~7호선은 승강장의 계단·에스컬레이터 자리를 모두, 4호선 과천·안산선 구간·진접선·신분당선 등은 에스컬레이터 자리만 안다.
// 어느 계단이 어느 출구로 이어지는지는 공개된 자료가 없다 → 출구 자리를 승강장이 놓인 방향에 비추어 가장 가까운 계단으로 어림한다.
//   견주어 본 것(1~7호선 222개 역, 출구·방향 2,861곳): 문까지 같은 곳 61%, 두 칸 안 84%, 평균 19m 차이. 환승역은 덜 맞고(52%) 나머지 역은 더 맞는다(70%)
const QE_END = 55;      // 승강장 끝보다 먼 출구도 여기(가운데에서 55m)까지로 본다: 맨 끝 계단은 갈아타는 통로일 때가 많다
const QE_FAR = 60;      // 가장 가까운 계단이 이보다 멀면 알려 주지 않는다(그쪽 계단이 자료에 빠진 역)
const QE_CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMN';      // 1-1 이 a … 10-4 가 N
const QE_ALIAS = { 당고개: '불암산', 뚝섬유원지: '자양' };       // 이름이 바뀐 역
const _qeRows = new Map();
// 노선의 역 → { h 방위, d: [가는 쪽 문들, 반대쪽 문들], cars, esc 에스컬레이터 자리만 앎 }
function doorRow(line, name) {
  if (!_qeRows.has(line)) {
    const m = new Map();
    for (const w of String(EXIT_DOORS[line] || '').split(' ')) {
      const x = w.match(/^(~?)([^:*]+)(?:\*(\d+))?:(\d+):(\w*)\/(\w*)$/);
      if (x) m.set(xferKey(x[2]), { h: +x[4], d: [x[5], x[6]].map(s => [...s].map(c => QE_CH.indexOf(c))), cars: +x[3] || EXIT_DOORS.cars[line], esc: !!x[1] });
    }
    _qeRows.set(line, m);
  }
  const k = xferKey(name);
  return _qeRows.get(line).get(QE_ALIAS[k] || k) || null;
}
const doorName = v => `${(v >> 2) + 1}-${(v & 3) + 1}`;
// 지하철 구간 l 에서 출구 ex 로 나갈 때 { door: '3-2', esc }. 모르면 null
function quickExit(l, ex) {
  const to = l.to, prev = l.stops[l.stops.length - 2];
  if (!ex || !prev || (l.stops.length === 2 && l.n > 1)) return null;      // 중간 역을 모르면 어느 쪽에서 오는지 틀릴 수 있다
  const row = l.lines.map(x => doorRow(lineShort(x.name).replace(/\(.*?\)/g, '').trim(), to.name)).find(Boolean);
  if (!row || hav(ll(to), ll(ex)) > 700) return null;
  // 승강장이 놓인 방향으로 잰 거리(m). 앞 역에서 온 쪽으로 어느 방향 열차인지 가린다
  const kx = EARTH_R * RAD * Math.cos(to.lat * RAD), ky = EARTH_R * RAD, ux = Math.sin(row.h * RAD), uy = Math.cos(row.h * RAD);
  const along = (a, b) => (b.lon - a.lon) * kx * ux + (b.lat - a.lat) * ky * uy;
  const go = along(prev, to);
  if (Math.abs(go) < 60) return null;
  const s = go > 0 ? 1 : -1, at = clamp(along(to, ex) * s, -QE_END, QE_END);      // 승강장 가운데에서 가는 쪽(맨 앞 칸 쪽)으로
  let best = -1, gap = QE_FAR;
  for (const v of row.d[s > 0 ? 0 : 1]) { const g = Math.abs(row.cars * 10 - (v * 5 + 2.5) - at); if (g < gap) { gap = g; best = v; } }      // 한 칸 20m, 문 사이 5m
  return best < 0 ? null : { door: doorName(best), esc: row.esc };
}
// 어디서 타면 좋은지(글): ‘빠른 환승 3-2’·‘빠른 하차 3-2’·‘에스컬레이터 앞 3-2’. 줄이 바뀔 때 문 번호만 떨어지지 않게 붙여 둔다(빈칸은 \u00a0)
const doorText = l => (l.door ? `빠른 환승 ${l.door}` : l.quick ? `${l.quick.esc ? '에스컬레이터 앞' : '빠른 하차'} ${l.quick.door}` : '').replace(/ /g, '\u00a0');
// 말: ‘3-2’는 ‘3 다시 2’로 읽는다
function doorSay(l) {
  const d = l.door || (l.quick && l.quick.door);
  if (!d) return '';
  return `${d.replace('-', ' 다시 ')} 문에서 타면 ${l.door ? '갈아타는 곳이 가깝습니다' : l.quick.esc ? '내려서 에스컬레이터가 바로 앞입니다' : `${l.exitOut.no}번 출구가 가깝습니다`}`;
}
