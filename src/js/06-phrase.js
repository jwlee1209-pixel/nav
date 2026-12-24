// ───────────────────────── 한국어 안내 문구 · 회전 아이콘 ─────────────────────────
const SIDE_KO = { left: '왼쪽', right: '오른쪽' };

function sideOf(s) {
  const m = s.mod || '';
  if (/left/.test(m)) return 'left';
  if (/right/.test(m)) return 'right';
  if (s.angle != null) { if (s.angle < -12) return 'left'; if (s.angle > 12) return 'right'; }
  return null;
}
function modAngle(mod) {
  const sign = /left/.test(mod || '') ? -1 : 1;
  if (/uturn/.test(mod || '')) return 180;
  if (/slight/.test(mod || '')) return 35 * sign;
  if (/sharp/.test(mod || '')) return 140 * sign;
  if (/left|right/.test(mod || '')) return 90 * sign;
  return 0;
}
// 각도 → 시계 방향(1시=오른쪽 30°, 3시=오른쪽 90°, 11시=왼쪽 30° …)
function clockOf(a) { let c = Math.round(a / 30) % 12; if (c <= 0) c += 12; return c; }

// 회전 종류: 완만(○시 방향) · 보통(우/좌회전) · 급(○시 방향 급우/좌회전) · 유턴
function turnCore(s) {
  const mod = s.mod || '';
  const a = s.angle != null ? s.angle : modAngle(mod);
  if (s.kind === 'uturn' || mod === 'uturn' || Math.abs(a) >= 172) return { core: '유턴', short: '유턴', uturn: true, a: 180 };
  const side = sideOf(s);
  const right = side ? side === 'right' : a > 0;
  const cls = /slight/.test(mod) ? 'slight' : /sharp/.test(mod) ? 'sharp' : /left|right/.test(mod) ? 'normal'
    : (Math.abs(a) < 50 ? 'slight' : Math.abs(a) > 130 ? 'sharp' : 'normal');
  const sa = right ? Math.abs(a) : -Math.abs(a);
  if (cls === 'slight') {
    let c = clockOf(sa);
    c = right ? clamp(c === 12 ? 1 : c, 1, 2) : (c === 12 ? 11 : clamp(c, 10, 11));
    return { core: `${c}시 방향`, short: `${c}시 방향`, clock: true, a: right ? Math.max(25, Math.abs(a)) : -Math.max(25, Math.abs(a)) };
  }
  if (cls === 'sharp') {
    let c = clockOf(sa);
    c = right ? clamp(c, 4, 5) : clamp(c, 7, 8);
    return { core: `${c}시 방향 ${right ? '급우회전' : '급좌회전'}`, short: `${c}시 방향`, sharp: true, a: right ? Math.max(125, Math.abs(a)) : -Math.max(125, Math.abs(a)) };
  }
  return { core: right ? '우회전' : '좌회전', short: right ? '우회전' : '좌회전', a: right ? 90 : -90 };
}

// 말하는 데 걸리는 시간(ms, 어림): 1초에 여섯 글자쯤 + 문장 사이 쉼. rate 는 설정의 말 빠르기
const sayMs = (text, rate = 1) => (String(text).replace(/[\s.,·]/g, '').length / 6 / (+rate || 1) + 0.3 * String(text).split(/[.,]\s/).length) * 1000;

// 말로 읽을 거리: 300미터, 1.5킬로미터
function distWords(m) {
  if (m >= 950) {
    const km = Math.round(m / 100) / 10;
    return (Number.isInteger(km) ? String(km) : km.toFixed(1)) + '킬로미터';
  }
  const r = m >= 300 ? Math.round(m / 100) * 100 : m >= 100 ? Math.round(m / 50) * 50 : Math.max(10, Math.round(m / 10) * 10);
  return r + '미터';
}

function exitTarget(s) {
  return [s.exitName, s.toward ? s.toward + ' 방면' : ''].filter(Boolean).join(' ');
}
function rampTarget(s) {
  return [s.name, s.toward && s.toward !== s.name ? s.toward + ' 방면' : ''].filter(Boolean).join(' ');   // 이정표가 그 길 이름뿐이면 한 번만
}

const GL_SAY_AT = 1500;    // 노면 색깔 유도선: 이 거리 안의 안내부터 색을 말하고 보인다
// 음성 문장. dist: 남은 거리(m), soon: '잠시 후' 단계, lane: 덧붙일 차선 안내(laneWords).
// 고속도로 갈림길에 노면 색깔 유도선이 있으면 1.5 km 안의 안내와 ‘잠시 후’에 그 색을 덧붙인다(2 km 앞에서는 아직 선이 없을 수 있다).
// 유도선을 말할 때는 차선 안내를 덧붙이지 않는다(말이 너무 길어지고, 색 선을 따라가면 차로도 맞는다)
function sayStep(s, dist, opt = {}) {
  const text = sayStep0(s, dist, opt);
  if (s.gl && (opt.soon || dist <= GL_SAY_AT)) return `${text}. ${s.gl.say} 유도선을 따라 가세요`;
  return opt.lane ? `${text}. ${opt.lane}` : text;
}

// ── 터널 뒤 안내(v5.5) ──
// 터널 안에서는 위치를 어림하므로 거리 대신 눈에 보이는 터널 출구를 기준으로: ‘터널 지난 후 300미터 지나 율곡로로 우회전하세요’.
// 출구 바로(40m 안)면 ‘터널 지난 후 바로 좌회전하세요’, 앞에 터널이 둘 이상 남았으면 ‘터널 두 개를 지난 후 …’. d: 지금 위치(경로 위 거리)
const KNUM = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
function tunnelSay(s, d = 0) {
  const t = s.tun, act = t ? tunnelAct(s) : '';
  if (!act) return '';
  const left = (t.list || [t]).filter(x => x.e > d + 10).length;
  const word = t.word || '터널';
  const head = left >= 2 ? `${word} ${KNUM[left] || left} 개를 지난 후` : `${word} 지난 후`;
  return `${head} ${t.gap < 40 ? '바로' : distWords(t.gap) + ' 지나'} ${act}`;
}
function tunnelAct(s) {
  const side = sideOf(s), sd = side ? SIDE_KO[side] + ' ' : '';
  const tDir = s.toward ? `${s.toward} 방면으로 ` : (s.name ? josa(s.name, '으로/로') + ' ' : '');
  switch (s.kind) {
    case 'turn': case 'uturn': {
      const t = turnCore(s);
      if (t.uturn) return '유턴하세요';
      if (t.sharp) return `${t.core}하세요`;                       // ‘4시 방향 급우회전하세요’
      if (t.clock) return `${t.core}으로 가세요`;                  // ‘2시 방향으로 가세요’
      return `${s.eor ? '도로 끝에서 ' : ''}${tDir}${t.core}하세요`;   // ‘율곡로로 우회전하세요’
    }
    case 'exit': { const tg = exitTarget(s); return `${sd}${tg ? tg + ' ' : ''}출구로 나가세요`; }
    case 'ramp': { const tg = rampTarget(s); return `${sd}${tg ? tg + ' ' : ''}진입로로 들어가세요`; }
    case 'fork': return `갈림길에서 ${s.toward ? s.toward + ' 방면, ' : ''}${sd ? sd + '길로 가세요' : '직진하세요'}`;
    case 'merge': return `${s.name ? josa(s.name, '으로/로') + ' ' : ''}합류하세요`;
    case 'roundabout': return `회전교차로에서 ${s.exit ? s.exit + '번째 ' : ''}출구로 나가세요`;
    case 'waypoint': return '경유지입니다';
    case 'arrive': return '목적지입니다';
    default: return '';
  }
}

// ── 차선 안내(v5.3) ──
// 말할 때: 차로 자료(OSM turn:lanes)가 있는 회전은 일반도로 1km·고속도로 1.5km 안의 안내에서 ‘1, 2차로를 이용하세요’.
// 차로 자료가 없는 고속도로 출구·갈림길·진입로는 1.2km 안의 첫 안내에서 쪽만 ‘오른쪽 차로로 미리 옮기세요’(차로 수는 모르므로)
const LANE_SAY_AT = 1000, LANE_SAY_AT_HW = 1500, LANE_HINT_AT = 1200;
// 보일 때: 일반도로 700m·고속도로 2km 안(말보다 조금 일찍부터, 회전할 때까지)
const LANE_SHOW_AT = 700, LANE_SHOW_AT_HW = 2000;
function laneWords(s, dist, { soon = false, hw = false } = {}) {
  if (s.laneSay) return soon || dist <= (hw ? LANE_SAY_AT_HW : LANE_SAY_AT) ? s.laneSay : '';
  if (hw && !soon && dist <= LANE_HINT_AT && (s.kind === 'exit' || s.kind === 'fork' || s.kind === 'ramp')) {
    const side = sideOf(s);
    if (side) return `${SIDE_KO[side]} 차로로 미리 옮기세요`;
  }
  return '';
}
// 차로 그림: 차로마다 갈 수 있는 쪽 화살표(바닥 화살표 모양). [비트, 줄기·꺾임, 화살촉 끝, 화살촉 방향(0 = 위)]
const LANE_ARROWS = [
  [2, 'M50 116V34', [50, 12], 0],
  [8, 'M50 116V66Q50 44 28 44', [8, 44], -90],
  [64, 'M50 116V66Q50 44 72 44', [92, 44], 90],
  [16, 'M50 116V76L35.5 46.4', [24, 30], -35],
  [32, 'M50 116V76L64.5 46.4', [76, 30], 35],
  [4, 'M50 116V52Q50 32 34 42L30 54.7', [20, 72], -150],
  [128, 'M50 116V52Q50 32 66 42L70 54.7', [80, 72], 150],
  [256, 'M60 116V48A14 14 0 0 0 32 48V70', [32, 90], 180],
  [512, 'M50 116V76L35.5 46.4', [24, 30], -35],
  [1024, 'M50 116V76L64.5 46.4', [76, 30], 35],
];
function laneSvg(d, hi, use) {
  let parts = LANE_ARROWS.filter(a => d & a[0]);
  if (!parts.length) parts = [LANE_ARROWS[0]];          // 표시 없는 차로(1·0)는 직진처럼 흐리게
  const on = a => use && (hi ? (hi & a[0]) : true);
  // 흐린 화살표를 먼저 그리고 밝은 것을 위에
  parts = parts.slice().sort((x, y) => (on(x) ? 1 : 0) - (on(y) ? 1 : 0));
  const body = parts.map(a => `<g class="${on(a) ? 'on' : 'off'}"><path d="${a[1]}"/>${_head(a[2][0], a[2][1], a[3], 0.95)}</g>`).join('');
  return `<svg viewBox="0 0 100 120" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}
// 차로 줄(안내 표지판 아래). 쓸 차로는 밝게, 그 차로의 갈 쪽 화살표만 또렷하게
function lanesHtml(s) {
  const r = s.lanesRec;
  if (!r) return '';
  const useBest = r.best.length > 0;
  const cells = s.lanes.map((l, i) => {
    const use = r.use.includes(i);
    const hi = use ? (useBest ? l.best : (l.ok || l.best)) : 0;
    return `<span class="lane${use ? ' is-use' : ''}">${laneSvg(l.d, hi, use)}</span>`;
  }).join('');
  return cells;
}
function lanesLabel(s) {
  const r = s.lanesRec;
  if (!r) return '';
  return `차로 안내: ${r.n}개 차로 가운데 ${s.laneSay ? s.laneSay.replace(/를? 이용하세요$/, '') : r.use.map(i => i + 1).join(', ') + '차로'}`;
}
function sayStep0(s, dist, { soon = false, target = true } = {}) {
  const dw = distWords(dist);
  const lead = soon ? '잠시 후 ' : `${dw} 앞에서 `;
  const noun = soon ? '잠시 후 ' : `${dw} 앞 `;
  const side = sideOf(s), sd = side ? SIDE_KO[side] : '';
  const tNoun = s.toward ? `${s.toward} 방면` : (s.name || '');
  const tDir = s.toward ? `${s.toward} 방면으로 ` : (s.name ? josa(s.name, '으로/로') + ' ' : '');
  switch (s.kind) {
    case 'turn': case 'uturn': {
      const t = turnCore(s);
      const pre = s.eor ? '도로 끝에서 ' : '';
      if (t.uturn || t.sharp) return `${lead}${pre}${t.core}입니다`;
      if (t.clock) return `${lead}${pre}${t.core}${target && tNoun ? ', ' + tNoun : ''}입니다`;
      return `${lead}${pre}${target ? tDir : ''}${t.core}입니다`;
    }
    case 'ramp': {
      const tg = target ? rampTarget(s) : '';
      return `${lead}${sd ? sd + ' 방향, ' : ''}${tg ? tg + ' ' : ''}진입로입니다`;
    }
    case 'exit': {
      const tg = target ? exitTarget(s) : '';
      return `${lead}${sd ? sd + ' 방향, ' : ''}${tg ? tg + ' ' : ''}출구입니다`;
    }
    case 'fork':
      return `${noun}갈림길에서 ${target && s.toward ? s.toward + ' 방면, ' : ''}${sd ? sd : '직진'} 방향입니다`;
    case 'merge':
      return `${lead}${target && s.name ? s.name + ' ' : ''}${sd ? sd + ' 방향 ' : ''}합류입니다`;
    case 'roundabout':
      return `${noun}회전교차로에서 ${s.exit ? s.exit + '번째 출구' : '출구'}${target && s.out ? ', ' + s.out : ''}입니다`;
    case 'ferry':
      return `${lead}페리 탑승입니다`;
    case 'steps':                                   // 도보: 계단·엘리베이터·에스컬레이터·건물 출입
      return `${noun}계단입니다`;
    case 'elevator':
      return `${noun}엘리베이터입니다`;
    case 'escalator':
      return `${noun}에스컬레이터입니다`;
    case 'building':
      return `${noun}${s.mod === 'exit' ? '건물 밖으로 나갑니다' : '건물 안으로 들어갑니다'}`;
    case 'waypoint':
      return soon ? '잠시 후 경유지입니다' : `${dw} 앞에 경유지가 있습니다`;
    case 'arrive':
      return soon ? `잠시 후 ${s.what || '목적지'}입니다${s.side ? `. ${josa(s.what || '목적지', '은/는')} ` + SIDE_KO[s.side] + '에 있습니다' : ''}` : `${dw} 앞에 ${josa(s.what || '목적지', '이/가')} 있습니다`;   // what: 대여소(v6.3)
    default:
      return `${lead}직진입니다`;
  }
}

// 화면 표시용: 큰 글씨(title) + 보조 줄(sub)
function showStep(s) {
  const side = sideOf(s), sd = side ? SIDE_KO[side] : '';
  const sub = s.toward ? `${s.toward} 방면` : (s.name || '');
  switch (s.kind) {
    case 'turn': case 'uturn': { const t = turnCore(s); return { title: (s.eor ? '도로 끝 ' : '') + t.short, sub }; }
    case 'ramp': return { title: (sd ? sd + ' ' : '') + '진입', sub: rampTarget(s) || sub };
    case 'exit': return { title: (sd ? sd + ' ' : '') + '출구', sub: exitTarget(s) || sub };
    case 'fork': return { title: sd ? sd + ' 길' : '갈림길 직진', sub };
    case 'merge': return { title: '합류', sub: s.name || sub };
    case 'roundabout': return { title: '회전교차로', sub: [s.exit ? s.exit + '번째 출구' : '', s.out].filter(Boolean).join(' · ') };
    case 'ferry': return { title: '페리 탑승', sub };
    case 'steps': return { title: '계단', sub };
    case 'elevator': return { title: '엘리베이터', sub };
    case 'escalator': return { title: '에스컬레이터', sub };
    case 'building': return { title: s.mod === 'exit' ? '건물 밖으로' : '건물 안으로', sub };
    case 'waypoint': return { title: '경유지', sub: '' };
    case 'arrive': return { title: s.what || '목적지', sub: s.side ? SIDE_KO[s.side] + '에 있음' : '' };
    default: return { title: '직진', sub };
  }
}

// ── 회전 아이콘(SVG, 흰색 선) ──
function _head(x, y, a, size = 1) {
  const r = a * RAD, dx = Math.sin(r), dy = -Math.cos(r), px = Math.cos(r), py = Math.sin(r);
  const L = 20 * size, W = 15 * size;
  const bx = x - dx * L, by = y - dy * L;
  const f = v => v.toFixed(1);
  return `<path d="M${f(x)} ${f(y)}L${f(bx + px * W)} ${f(by + py * W)}L${f(bx - px * W)} ${f(by - py * W)}Z" fill="currentColor"/>`;
}
function _branch(a, len, from = [50, 54]) {
  const r = a * RAD;
  const tip = [from[0] + Math.sin(r) * len, from[1] - Math.cos(r) * len];
  const base = [tip[0] - Math.sin(r) * 16, tip[1] + Math.cos(r) * 16];
  return { tip, base };
}
function svgWrap(inner, size) {
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}
function iconFor(s, size = 72) {
  const f = v => v.toFixed(1);
  const side = sideOf(s);
  const k = s.kind;
  if (k === 'arrive') {
    return svgWrap(`<path d="M30 92V12"/><path d="M34 14h44l-10 16 10 16H34z" fill="currentColor" stroke-width="6"/>`, size);
  }
  if (k === 'steps' || k === 'escalator') {
    return svgWrap(`<path d="M14 84h22V64h22V44h22V24" stroke-width="10"/>`, size);
  }
  if (k === 'waypoint') {
    return svgWrap(`<path d="M50 90C50 90 24 60 24 40a26 26 0 0 1 52 0C76 60 50 90 50 90z" stroke-width="8"/><circle cx="50" cy="40" r="9" fill="currentColor" stroke="none"/>`, size);
  }
  if (k === 'ferry') {
    return svgWrap(`<path d="M16 62h68l-10 20H26z" fill="currentColor" stroke-width="6"/><path d="M50 18v40M50 20l24 30H50" stroke-width="8"/>`, size);
  }
  if (k === 'roundabout') {
    // 아래에서 들어와 시계 반대 방향으로 돌아 나가는 쪽(s.turn)으로(v7.3 — 그전에는 화살표가 늘 오른쪽 위였다). 모르면 화살표 없이
    const cy = 49, R = 18, at = (a, r) => `${f(50 + Math.sin(a * RAD) * r)} ${f(cy - Math.cos(a * RAD) * r)}`;
    const no = `<text x="50" y="${cy + 7}" text-anchor="middle" font-size="20" font-weight="800" fill="currentColor" stroke="none" font-family="inherit">${s.exit || ''}</text>`;
    if (s.turn == null) return svgWrap(`<circle cx="50" cy="${cy}" r="${R}" stroke-width="9"/><path d="M50 94V${cy + R}"/>${no}`, size);
    const a = clamp(s.turn, -135, 135), tip = R + 23;
    return svgWrap(`<circle cx="50" cy="${cy}" r="${R}" stroke-width="9" opacity=".35"/>` +
      `<path d="M50 94V${cy + R}A${R} ${R} 0 ${a < 0 ? 1 : 0} 0 ${at(a, R)}L${at(a, tip - 13)}" stroke-width="9"/>` +
      `${_head(50 + Math.sin(a * RAD) * tip, cy - Math.cos(a * RAD) * tip, a, 0.75)}${no}`, size);
  }
  if (k === 'uturn' || (k === 'turn' && turnCore(s).uturn)) {
    return svgWrap(`<path d="M64 92V42a14 14 0 0 0-28 0v22"/>${_head(36, 82, 180)}`, size);
  }
  if (k === 'fork' || k === 'exit' || k === 'ramp') {
    const chosen = side === 'left' ? -38 : side === 'right' ? 38 : 0;
    const other = k === 'fork' ? (chosen === 0 ? 38 : -chosen) : 0;
    const c = _branch(chosen, 46), o = _branch(other, 46);
    const faint = (k === 'ramp' && chosen === 0) ? '' : `<path d="M50 54L${f(o.tip[0])} ${f(o.tip[1])}" opacity=".35"/>`;
    return svgWrap(`${faint}<path d="M50 92V54L${f(c.base[0])} ${f(c.base[1])}"/>${_head(c.tip[0], c.tip[1], chosen)}`, size);
  }
  if (k === 'merge') {
    const fromX = side === 'left' ? 80 : 20;
    return svgWrap(`<path d="M${fromX} 92Q${fromX} 62 50 50" opacity=".35"/><path d="M50 92V30"/>${_head(50, 12, 0)}`, size);
  }
  if (k === 'turn') {
    const t = turnCore(s);
    const a = clamp(t.a, -160, 160);
    const stemTop = Math.abs(a) > 110 ? 46 : 54;
    const b = _branch(a, Math.abs(a) > 110 ? 34 : 40, [50, stemTop]);
    return svgWrap(`<path d="M50 92V${stemTop}L${f(b.base[0])} ${f(b.base[1])}"/>${_head(b.tip[0], b.tip[1], a)}`, size);
  }
  return svgWrap(`<path d="M50 92V30"/>${_head(50, 12, 0)}`, size);
}
