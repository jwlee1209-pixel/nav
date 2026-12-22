// ───────────────────────── 실시간 교통(v4.8) ─────────────────────────
// 국가교통정보센터(ITS)가 민간 내비·공공기관 자료를 표준노드링크로 합친 교통소통정보를 지도 타일로 받아 길 위에 칠한다
// (초록 원활 · 노랑 서행 · 빨강 정체, 양방향 길은 방향마다 한 줄씩 나란히). 인증키가 필요 없다(타일 주소는 10-mapstyle.js).
//  · 켜기/끄기: 지도 오른쪽 ‘교통’ 단추·설정(처음엔 켬). 지하철 노선도에서는 숨긴다.
//  · 지도 확대 6~15 는 확대마다 알맞게 줄인 타일, 15 부터(안내 중)는 가장 자세한 타일(10-mapstyle.js).
//  · 보이는 동안 1분마다 5분 칸이 바뀌었는지 보고, 바뀌었으면 타일 주소의 t 를 바꿔 새 자료를 받는다(화면이 꺼져 있으면 쉰다).
//  · 받지 못하면(인터넷·센터 점검) 지도 타일 오류 알림과 따로, 한 번만 알린다.
const Traffic = {
  timer: 0, errShown: false, inited: false, rtB: -1,
  wanted() { return !!store.settings.traffic && !MV.subOn && !MV.linesOn; },
  init() {
    if (this.inited) return;
    this.inited = true;
    this.rtB = trafficBucket();
    const b = $('#btnTraffic');
    if (b) b.onclick = () => this.toggle();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.tick(); });
    this.apply();
  },
  // 설정·노선도에 맞춰 보이기/숨기기, 단추 모양, 1분마다 새 자료 확인
  apply() {
    const on = this.wanted();
    const set = () => {
      const map = MV.map;
      if (!map) return;
      if (on) this.tick();
      for (const id of TRAFFIC_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    };
    if (MV.loaded) set(); else MV.whenLoaded(set);
    this.btn();
    clearInterval(this.timer);
    // 1분마다: 지도 색이 켜져 있거나, 도착 시간에 반영하느라 경로 교통을 쓰는 동안
    this.timer = on || store.settings.trafficEta ? setInterval(() => this.tick(), 60000) : 0;
    // 경로 위 교통: 지도 색·도착 시간 반영 가운데 하나라도 켜져 있으면 받고(색은 지도 색이 켜져 있을 때만), 둘 다 끄면 지운다
    if (!RT.need()) RT.clear();
    else if (S.nav && RT.carMode(S.nav.mode)) RT.show(S.nav.route, (S.nav.lastSt && S.nav.lastSt.d) || 0);
    else if (S.trip && !S.nav && S.screen === 'preview') RT.preview(S.trip);
  },
  // 차량 경로를 칠하는 동안은 교통 타일을 옅게(경로가 돋보이게)
  dimmed: false,
  dim(on) {
    this.dimmed = !!on;
    const map = MV.map, P = PAL[MV.theme] || PAL.day;
    if (!map) return;
    for (const id of TRAFFIC_LAYERS) if (map.getLayer(id)) map.setPaintProperty(id, 'raster-opacity', P.trafficOp * (on ? 0.5 : 1));
  },
  // 5분 칸이 바뀌었으면 새 자료로 — 지도 타일은 보이는 동안만 주소의 t 를 바꾸고, 경로 위 교통(색·도착 시간)도 새로(바뀌면 true)
  tick() {
    if (document.visibilityState === 'hidden') return false;
    const b = trafficBucket();
    let changed = false;
    if (this.wanted() && !MV.asleep && b !== trafficB && MV.src('traffic')) {      // 절전 화면(v6.4)에서는 보이지 않는 타일을 받지 않는다
      trafficB = b;
      for (const id of TRAFFIC_LAYERS) { const src = MV.src(id); try { if (src) src.setTiles(trafficTiles(b, id === 'traffic-hi')); } catch (e) { /* 스타일 교체 중 */ } }
      changed = true;
    }
    if (b !== this.rtB) { this.rtB = b; RT.refresh(); changed = true; }
    return changed;
  },
  btn() {
    const b = $('#btnTraffic');
    if (!b) return;
    const on = !!store.settings.traffic;
    b.hidden = !!MV.subOn;          // 노선도에서 연 장소 카드에서도 숨김(노선도에서는 교통을 그리지 않으므로)
    b.setAttribute('aria-pressed', String(on));
    b.replaceChildren(h('span', { svg: trafficIcon(on) }), '교통');
  },
  toggle() {
    const on = !store.settings.traffic;
    setS('traffic', on);
    this.apply();
    toast(on ? '실시간 교통: 초록 원활 · 노랑 서행 · 빨강 정체 (국가교통정보센터, 5분마다 새로 받음)' : '실시간 교통을 껐습니다', on ? 4500 : 2000);
  },
  onErr() {
    if (this.errShown || !this.wanted() || navigator.onLine === false) return;
    this.errShown = true;
    toast('실시간 교통 정보를 받지 못했습니다. 5분 안에 다시 받습니다.', 3500);
  },
};
// 신호등 그림: 켜면 빨강·노랑·초록 불이 들어온다(지도 색 풀이를 겸함)
const trafficIcon = on => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="3.5"/>${
  [[7.3, '#DE0000'], [12, '#F2B600'], [16.7, '#2FA000']].map(([y, c]) => `<circle cx="12" cy="${y}" r="1.7"${on ? ` fill="${c}" stroke="${c}"` : ''}/>`).join('')}</svg>`;

// ───────────────────────── 경로 위 교통(v4.9) · 도착 시간에 반영(v5.0) ─────────────────────────
// 지도 타일만 얹으면 굵은 교통 줄이 경로를 가리거나(경로 아래에 두면) 경로에 가려 내 길의 교통이 안 보이고, 센터 지도의
// 도로가 내 경로와 몇 m 어긋나 옆줄처럼 보이기도 한다. 그래서 차량 경로 자체를 교통 색으로 칠하고(v4.9),
// 같은 자료로 도착 시간도 다시 계산한다(v5.0 — 경로 화면의 후보 경로 모두, 안내 중 남은 시간).
//  · 국가교통정보센터 WFS 에서 경로를 1.5km 씩 잘라 경로 30m 안의 도로 구간만 받는다(DWITHIN). 구간마다 지금 색
//    (35B000 원활·FCC600 서행·DE0000 정체 — 지도 타일과 같은 자료)·도로 등급과 모양이 있고, 방향마다 구간이 따로 있다
//    (진행 방향 오른쪽에 놓임 — 서울 시내 18쌍으로 확인). 고속국도·일반국도 구간은 지금 통과 속도(km/h)도 받는다(RT_SPD_TYPE).
//  · 경로를 20m 마다 보며, 진행 방향과 35° 안으로 같은 방향인 구간 가운데 30m 안의 가장 가까운 것의 색을 쓴다
//    (맞은편 차로의 막힘을 내 길로 보지 않게). 60m 까지 끊긴 곳은 메우고, 혼자 튄 점은 앞뒤를 따른다.
//  · 경로 화면은 후보 경로마다 앞 60km(고른 경로 먼저 — 색을 빨리), 안내 중에는 지금 자리부터 30km(지나가면 이어서).
//    같은 5분 칸에 이미 받은 띠(토막 선 둘레) 안쪽은 다시 묻지 않는다(경로끼리 겹치는 곳·경로 화면 → 안내). 5분마다 새로 받는다.
//  · 센터가 가끔 JSON 대신 오류 글을 돌려주면 조금 쉬었다 같은 것을 다시 묻는다(네 번까지, rtFetch).
//  · 센터 지도와 30m 넘게 어긋난 곳(일부 터널·새 길)과 자료가 없는 길은 칠하지 않는다(파란 경로 그대로, 시간도 평소대로).
const RT_WFS = 'https://its.go.kr:9443/geoserver/wfs';
const RT_TYPES = ['ntic:vi_mg_101_lv08', 'ntic:vi_mg_102_lv08', 'ntic:vi_mg_103_lv08', 'ntic:vi_mg_105_lv08', 'ntic:vi_mg_etc_lv08'];
const RT_LVL = { '35B000': 1, 'FCC600': 2, 'DE0000': 3 };
const RT_STEP = 20, RT_NEAR = 30, RT_ANG = 35;
const MERC_R = 6378137;      // 웹 메르카토르(EPSG:3857) 반지름
const mercOf = ([lon, lat]) => [lon * RAD * MERC_R, Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2)) * MERC_R];
const RT_EMPTY = { type: 'FeatureCollection', features: [] };
// 구간 통과 속도: 센터 WFS 의 ‘시험’ 층에 고속국도(HIGHWAY_TEST)·일반국도(NATIONAL_TEST, 도시고속도로 일부 포함) 구간마다 지금
// 통과 속도(PASNG_SPED, km/h)가 들어온다(2026-12 확인 — 색과 맞는다). 층이 없어지거나 못 받으면 색으로 어림한다(ttSpeed)
const RT_SPD_TYPE = { '101': 'ntic:HIGHWAY_TEST', '102': 'ntic:NATIONAL_TEST', '103': 'ntic:NATIONAL_TEST' };

// 경로 한 토막 → WFS 주소(토막 둘레 buf m 안의 구간만, 좌표는 웹 메르카토르)
function rtUrl(pts, buf) {
  const k = Math.cos(pts[0][1] * RAD);
  const ls = 'LINESTRING(' + pts.map(c => { const m = mercOf(c); return m[0].toFixed(1) + ' ' + m[1].toFixed(1); }).join(',') + ')';
  const f = `DWITHIN(geom,${ls},${Math.round(buf / k)},meters)`;   // 메르카토르 1m = 실제 cos(위도) m
  return `${RT_WFS}?service=WFS&version=1.1.0&request=GetFeature&typeName=${RT_TYPES.join(',')}&outputFormat=application/json&srsName=EPSG:3857&propertyName=geom,link_id,road_rank,inner_stroke&CQL_FILTER=${encodeURIComponent(RT_TYPES.map(() => f).join(';'))}`;
}

// ── 받아 둔 것(같은 5분 칸): 구간(link_id → {id, lvl, rk, g, v}), 받은 띠(토막 선 + 둘레), 속도를 물은 구간 ──
const RTC = { b: -1, links: new Map(), bands: [], grid: new Map(), spd: new Set(), lg: null, lgN: -1 };
const RTC_CELL = 300;        // 받은 띠 찾기 격자(메르카토르 m)
const RTC_LC = 80;           // 구간 찾기 격자(메르카토르 80 = 위도 37°에서 실제 64m — 30m 안은 이웃 칸까지 보면 된다)
function rtcFresh() {
  const b = trafficBucket();
  if (RTC.b === b) return;
  RTC.b = b; RTC.links = new Map(); RTC.bands = []; RTC.grid = new Map(); RTC.spd = new Set(); RTC.lg = null; RTC.lgN = -1;
}
// 받는 토막의 띠를 적어 둔다 — 받으면 ok, 받지 못하면 dead(그곳은 다음에 다시 묻는다). 아직 받는 중인 띠는 같은 물음(seq)끼리만 믿는다
// (경로 화면에서 받던 중에 안내를 시작하면 그만둔 물음의 띠를 믿지 않고 다시 묻는다)
function rtcAddBand(pts, buf, seq) {
  const ms = pts.map(mercOf), k = Math.cos(pts[0][1] * RAD), pad = buf / k, id = RTC.bands.length;
  RTC.bands.push({ ms, buf, k, seq, ok: false, dead: false });
  for (let i = 0; i + 1 < ms.length; i++) {
    const [ax, ay] = ms[i], [bx, by] = ms[i + 1];
    const x0 = Math.floor((Math.min(ax, bx) - pad) / RTC_CELL), x1 = Math.floor((Math.max(ax, bx) + pad) / RTC_CELL);
    const y0 = Math.floor((Math.min(ay, by) - pad) / RTC_CELL), y1 = Math.floor((Math.max(ay, by) + pad) / RTC_CELL);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const kk = x + ',' + y;
      let a = RTC.grid.get(kk);
      if (!a) RTC.grid.set(kk, a = []);
      a.push([id, i]);
    }
  }
  return id;
}
// 이 점(메르카토르) 둘레 30m 의 구간은 이미 받았는가(또는 이 물음에서 받는 중인가) — 그런 띠 안쪽(둘레 − 30m − 3m 안)이면
function rtcCovered(P, k, seq) {
  const a = RTC.grid.get(Math.floor(P[0] / RTC_CELL) + ',' + Math.floor(P[1] / RTC_CELL));
  if (!a) return false;
  for (const [id, i] of a) {
    const bd = RTC.bands[id];
    if (bd.dead || (!bd.ok && bd.seq !== seq)) continue;
    const A = bd.ms[i], B = bd.ms[i + 1], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
    let t = L2 ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    if (Math.hypot(P[0] - A[0] - dx * t, P[1] - A[1] - dy * t) * k <= bd.buf - RT_NEAR - 3) return true;
  }
  return false;
}
// 경로 d0~d1 가운데 아직 받지 않은 곳만(25m 마다 보고, 이어진 곳을 앞뒤 30m 넓혀) 1.5km 토막으로.
// 점은 40개까지 — 주소가 너무 길지 않게 줄이고, 줄인 만큼 둘레를 넓힌다. 토막의 띠는 바로 적어 둔다(다음 경로가 겹치면 묻지 않게)
function rtPlan(r, d0, d1, seq) {
  const runs = [];
  let s = -1;
  for (let d = d0; ; d += 25) {
    const x = Math.min(d, d1), p = pointAt(r.coords, r.cum, x).p;
    const cov = rtcCovered(mercOf(p), Math.cos(p[1] * RAD), seq);
    if (!cov && s < 0) s = x;
    if (cov && s >= 0) { runs.push([s, x]); s = -1; }
    if (x >= d1) break;
  }
  if (s >= 0) runs.push([s, d1]);
  const out = [];
  for (const [a0, b0] of runs) {
    const a = Math.max(d0, a0 - 30), b = Math.min(d1, b0 + 30);
    for (let x = a; x < b - 1; x += 1500) {
      const pts = sliceLine(r.coords, r.cum, x, Math.min(b, x + 1500));
      let tol = 5, sp = simplifyLine(pts, tol);
      while (sp.length > 40 && tol < 80) { tol *= 1.6; sp = simplifyLine(pts, tol); }
      const buf = RT_NEAR + 5 + tol;
      out.push({ pts: sp, buf, band: rtcAddBand(sp, buf, seq) });
    }
  }
  return out;
}
// 한 번 받기(12초 넘으면 끊음). 센터는 멀쩡한 물음에도 네댓 번에 한 번꼴로 JSON 대신 오류 글
// (HTTP 200 ows:ExceptionReport ‘two GEOMETRIES with different SRIDs’ — 서울 시내 실측, 한 종류만 물어도 난다)을
// 돌려주는데, 같은 주소를 조금 쉬었다 다시 물으면 대개 받는다 → 그런 오류는 soft(다시 물어도 됨)로 던진다.
async function rtGet(url) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => { if (ctl) ctl.abort(); }, 12000);
  try {
    const r = await fetch(url, ctl ? { signal: ctl.signal } : {});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let j = null;
    try { j = JSON.parse(await r.text()); } catch (e) { /* 오류 글 */ }
    if (!j || !Array.isArray(j.features)) throw Object.assign(new Error('WFS 오류 글'), { soft: true });
    return j.features;
  } finally { clearTimeout(timer); }
}
const RT_TRIES = 4;          // 오류 글이면 0.25·0.5·1초 쉬고 다시(네 번까지)
// 다시 물으며 받기: 구간 목록, 끝내 못 받으면 null. st.hard 는 인터넷·서버 오류(HTTP 오류·시간 초과 — 다시 묻지 않음) 수
async function rtGetRetry(url, live, st) {
  for (let t = 0; t < RT_TRIES; t++) {
    if (t) await sleep(250 * 2 ** (t - 1));
    if (!live()) return null;
    st.tries++;
    try { return await rtGet(url); } catch (e) { if (!e.soft) { st.hard++; return null; } }
  }
  return null;
}
// 토막들을 넷씩 나란히 받아 RTC.links 에 넣는다. 인터넷·서버 오류가 두 번 나거나 끝내 못 받은 토막이 셋이면
// 나머지는 묻지 않는다(down — 그 구간은 파란 경로·평소 시간 그대로, 다음 5분 칸에 다시). 못 받은 토막의 띠는 지운다
async function rtFetch(chunks, seq) {
  const st = { tries: 0, hard: 0 };
  let i = 0, bad = 0;
  const live = () => seq === RT.seq && st.hard < 2 && bad < 3;
  const worker = async () => {
    while (i < chunks.length && live()) {
      const c = chunks[i++];
      const feats = await rtGetRetry(rtUrl(c.pts, c.buf), live, st);
      if (!feats) { bad++; continue; }
      c.ok = true;
      if (RTC.bands[c.band]) RTC.bands[c.band].ok = true;
      for (const f of feats) {
        const pr = f.properties || {}, id = String(pr.link_id || f.id);
        if (!f.geometry || RTC.links.has(id)) continue;
        RTC.links.set(id, { id, lvl: RT_LVL[String(pr.inner_stroke || '').toUpperCase()] || 0, rk: String(pr.road_rank || ''), g: f.geometry, v: 0 });
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  let fails = 0;
  for (const c of chunks) if (!c.ok) { fails++; if (RTC.bands[c.band]) RTC.bands[c.band].dead = true; }
  return { fails, tries: st.tries, down: st.hard >= 2 || bad >= 3 };
}
// 고속국도·일반국도 구간의 지금 통과 속도(km/h)를 구간 번호로(80개씩, 둘씩 나란히) — 링크 객체의 v 에
async function rtSpeeds(ids, seq) {
  const by = {};
  for (const id of ids) { const L = RTC.links.get(id), ty = L && RT_SPD_TYPE[L.rk]; if (ty) (by[ty] = by[ty] || []).push(id); }
  const jobs = [];
  for (const ty in by) for (let i = 0; i < by[ty].length; i += 80) jobs.push({ ty, ids: by[ty].slice(i, i + 80) });
  const st = { tries: 0, hard: 0 };
  let k = 0;
  const live = () => seq === RT.seq && st.hard < 2;
  const worker = async () => {
    while (k < jobs.length && live()) {
      const jb = jobs[k++];
      const q = `LINK_ID IN (${jb.ids.map(x => `'${String(x).replace(/[^0-9A-Za-z_-]/g, '')}'`).join(',')})`;
      const feats = await rtGetRetry(`${RT_WFS}?service=WFS&version=1.1.0&request=GetFeature&typeName=${jb.ty}&outputFormat=application/json&propertyName=LINK_ID,PASNG_SPED&CQL_FILTER=${encodeURIComponent(q)}`, live, st);
      if (!feats) continue;
      for (const f of feats) {
        const pr = f.properties || {}, L = RTC.links.get(String(pr.LINK_ID)), v = +pr.PASNG_SPED;
        if (L && v > 0 && v < 200) L.v = v;
      }
      for (const id of jb.ids) RTC.spd.add(id);
    }
  };
  await Promise.all([worker(), worker()]);
}
// 받아 둔 구간(색 있는 것)의 격자 — 구간 수가 바뀌었을 때만 다시 만든다
function rtLinkGrid() {
  if (RTC.lg && RTC.lgN === RTC.links.size) return RTC.lg;
  const grid = new Map(), C = RTC_LC;
  for (const L of RTC.links.values()) {
    if (!L.lvl) continue;
    const lines = L.g.type === 'MultiLineString' ? L.g.coordinates : [L.g.coordinates];
    for (const ln of lines) for (let i = 0; i + 1 < ln.length; i++) {
      const A = ln[i], bx = ln[i + 1][0] - A[0], by = ln[i + 1][1] - A[1], L2 = bx * bx + by * by;
      if (!L2) continue;
      const seg = { A, bx, by, L2, brg: (Math.atan2(bx, by) / RAD + 360) % 360, L };   // 메르카토르는 각을 지킨다
      const n = Math.max(1, Math.ceil(Math.sqrt(L2) / C)), seen = new Set();
      for (let t = 0; t <= n; t++) {
        const kk = Math.floor((A[0] + bx * t / n) / C) + ',' + Math.floor((A[1] + by * t / n) / C);
        if (seen.has(kk)) continue;
        seen.add(kk);
        let a = grid.get(kk);
        if (!a) grid.set(kk, a = []);
        a.push(seg);
      }
    }
  }
  RTC.lg = grid; RTC.lgN = RTC.links.size;
  return grid;
}
// 경로 d0~d1 을 20m 마다: 같은 방향으로 가장 가까운 구간의 색(없으면 0)과 그 구간
function rtMatch(r, d0, d1) {
  const k = Math.cos(pointAt(r.coords, r.cum, d0).p[1] * RAD), grid = rtLinkGrid(), C = RTC_LC;
  const n = Math.floor((d1 - d0) / RT_STEP + 1e-6) + 1, lv = new Int8Array(n), rf = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const pa = pointAt(r.coords, r.cum, Math.min(d1, d0 + i * RT_STEP)), P = mercOf(pa.p);
    const cx = Math.floor(P[0] / C), cy = Math.floor(P[1] / C);
    let best = null;
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) for (const s of grid.get(gx + ',' + gy) || []) {
      let t = ((P[0] - s.A[0]) * s.bx + (P[1] - s.A[1]) * s.by) / s.L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dist = Math.hypot(P[0] - (s.A[0] + s.bx * t), P[1] - (s.A[1] + s.by * t)) * k;
      if (dist > RT_NEAR) continue;
      const da = Math.abs(angDiff(pa.brg, s.brg));
      if (da > RT_ANG) continue;
      const cost = dist + da * 0.4;
      if (!best || cost < best.cost) best = { cost, L: s.L };
    }
    if (best) { lv[i] = best.L.lvl; rf[i] = best.L; }
  }
  return { lv, rf };
}
// 60m 까지 끊긴 곳은 메우고(양쪽이 다르면 반씩), 혼자 튄 점은 앞뒤를 따른다(색과 함께 그 구간도)
function rtSmooth(lv0, rf0 = []) {
  const lv = Int8Array.from(lv0), rf = Array.from({ length: lv.length }, (_, i) => rf0[i] || null), n = lv.length;
  for (let i = 0; i < n;) {
    if (lv[i]) { i++; continue; }
    let j = i;
    while (j < n && !lv[j]) j++;
    const L = i > 0 ? lv[i - 1] : 0, R = j < n ? lv[j] : 0;
    if (L && R && j - i <= 3) {
      const mid = i + Math.ceil((j - i) / 2);
      for (let q = i; q < j; q++) { const left = L === R || q < mid; lv[q] = left ? L : R; rf[q] = left ? rf[i - 1] : rf[j]; }
    }
    i = j;
  }
  for (let i = 1; i + 1 < n; i++) if (lv[i] && lv[i - 1] && lv[i - 1] === lv[i + 1] && lv[i] !== lv[i - 1]) { lv[i] = lv[i - 1]; rf[i] = rf[i - 1]; }
  return { lv, rf };
}
// 같은 색이 이어진 곳을 한 토막으로 [{d0, d1, lvl}] — 칸 i 는 from + 20i 의 앞뒤 10m(경계는 두 칸의 가운데)
function rtPieces(from, to, lv) {
  const out = [], half = RT_STEP / 2;
  for (let i = 0; i < lv.length; i++) {
    if (!lv[i]) continue;
    const d = from + i * RT_STEP, a = Math.max(from, d - half), b = Math.min(to, d + half);
    if (b <= a) continue;
    const last = out[out.length - 1];
    if (last && last.lvl === lv[i] && Math.abs(last.d1 - a) < 0.01) last.d1 = b; else out.push({ d0: a, d1: b, lvl: lv[i] });
  }
  return out;
}

// ── 도착 시간(v5.0) ──
// 칸(20m)마다 교통 속도: 잰 통과 속도가 그 색과 맞으면(한 단계 차이까지) 그것을 — 경로 엔진 속도의 1.15배까지(지나치게 이르지 않게),
// 없으면 색으로: 원활은 내 속도(내 기록으로 고친 엔진 속도) 그대로, 서행·정체는 아래 속도(내 속도보다 빠르게 하지는 않는다).
//  · 센터의 색 기준은 도로마다 제한·평소 속도에 따라 다르다 — 수도권 구간을 색과 잰 속도로 함께 보면(2026-12 평일 아침) 서행은 원활 속도
//    중앙값의 0.6~0.8배, 정체는 0.2~0.3배였다(고속국도 95→76·19, 도시고속도로 69→50·12, 일반국도 68→40·17, 그 밖의 도로 60→40·18 km/h).
//  · 그런데 Valhalla 의 도심 속도(신호·교차로를 넣어 시속 20~30 km)에 비율만 곱하면 정체가 시속 5 km 남짓이 되어 지나치게 늦다
//    (서울시청 → 강남역 아침 7시 50분: 평소 33분 → 55분). 그래서 서울시 기준의 가운데(서행 20·정체 10 km/h — 간선도로 원활 25·정체 15)를
//    바닥으로 둔다: 서행 = max(바닥 y0, 비율 y × 엔진 속도), 정체 = max(r0, r × 엔진 속도) → 같은 길 39분(잰 통과 속도·실측 색으로 계산).
// g·rr(km/h): 이보다 빠르면 원활·느리면 정체 — 잰 속도가 색과 맞는지 볼 때만 쓴다
const TT_BAND = {
  '101': { g: 80, rr: 40, y: 0.8, r: 0.2, y0: 40, r0: 15 },       // 고속국도
  '102': { g: 50, rr: 30, y: 0.65, r: 0.18, y0: 30, r0: 12 },     // 도시고속도로
  '103': { g: 50, rr: 30, y: 0.6, r: 0.25, y0: 25, r0: 12 },      // 일반국도
  '': { g: 40, rr: 20, y: 0.6, r: 0.27, y0: 20, r0: 10 },         // 그 밖의 도로(시도·지방도·시군도 등)
};
// lvl 색(1 원활·2 서행·3 정체), L 구간({rk, v}), vp 내 속도·ve 경로 엔진 속도(m/s) → 교통 속도(m/s)
function ttSpeed(lvl, L, vp, ve = vp) {
  const B = (L && TT_BAND[L.rk]) || TT_BAND[''];
  const vm = L && L.v > 0 ? L.v : 0;
  ve = ve || vp;
  if (vm) {
    const imp = vm >= B.g ? 1 : vm >= B.rr ? 2 : 3;
    if (Math.abs(imp - lvl) <= 1) return Math.max(1.1, Math.min(vm / 3.6, ve * 1.15));
  }
  if (lvl <= 1) return vp;
  const est = lvl === 2 ? Math.max(B.y0 / 3.6, B.y * ve) : Math.max(B.r0 / 3.6, B.r * ve);
  return Math.max(1.1, Math.min(vp, est));
}
// 곧 지날 곳(15분 안)은 지금 교통 그대로, 그 뒤로는 45분마다 1/e 씩 평소 속도 쪽으로(먼 곳의 교통은 그때 달라져 있다)
const TT_G = 20, TT_NOW = 900, TT_FADE = 2700;
// 경로의 fromD 부터 끝까지 20m 칸마다 걸리는 시간: 내 기록으로 고친 시간(단계마다 고른 속도 — personalize 의 fac)에,
// 교통을 아는 칸(tt)은 교통 속도를 섞는다. { total(초), base(교통 없이), known(교통을 안 거리 m), T(칸 끝까지 누적 — keep 일 때) }
function ttTime(r, fac, tt, fromD = 0, keep = false) {
  const st = r.steps, total = r.cum[r.cum.length - 1], sc = r.stepDur > 0 ? r.duration / r.stepDur : 1;
  const ptOf = j => (st[j].dur || 0) * sc * (fac ? fac[j] || 1 : 1);
  fromD = clamp(fromD, 0, total);
  const n = Math.max(1, Math.ceil((total - fromD) / TT_G - 1e-9));
  const T = keep ? new Float64Array(n + 1) : null;
  let t = 0, base = 0, known = 0, j = 0;
  while (j + 1 < st.length && st[j + 1].at <= fromD) j++;
  for (let c = 0; c < n; c++) {
    const a = fromD + c * TT_G, b = c === n - 1 ? total : Math.min(total, a + TT_G);
    let pb = 0, pe = 0, x = a;      // 이 칸을 내 속도로·경로 엔진 속도로 가는 시간
    for (;;) {
      const s = st[j], end = j + 1 < st.length ? Math.min(b, st[j + 1].at) : b;
      if (s.span > 0.5 && end > x) { const f = (end - x) / s.span; pb += f * ptOf(j); pe += f * (s.dur || 0) * sc; }
      x = Math.max(x, end);
      if (x >= b - 1e-9 || j + 1 >= st.length) break;
      j++;
      if (!(st[j].span > 0.5)) { pb += ptOf(j); pe += (st[j].dur || 0) * sc; }   // 길이 없는 단계(경유지 등)의 시간은 그 자리에서
    }
    let cell = pb;
    const L = b - a;
    if (tt && pb > 0 && L > 0) {
      const i = Math.round(((a + b) / 2 - tt.from) / RT_STEP);
      const lvl = i >= 0 && i < tt.lv.length ? tt.lv[i] : 0;
      if (lvl) {
        const vt = ttSpeed(lvl, tt.rf[i], L / pb, pe > 0 ? L / pe : L / pb), w = t <= TT_NOW ? 1 : Math.exp(-(t - TT_NOW) / TT_FADE);
        cell = w * L / vt + (1 - w) * pb;
        known += L;
      }
    }
    base += pb; t += cell;
    if (T) T[c + 1] = t;
  }
  return { total: t, base, known, T, from: fromD, end: total, n };
}
// 표(ttTime keep)로 d 에서 끝까지 남은 시간
function ttRemain(tl, d) {
  const x = (d - tl.from) / TT_G;
  if (!(x > 0)) return tl.total;
  const i = Math.min(tl.n - 1, Math.floor(x)), a = tl.from + i * TT_G, len = Math.max(1e-6, Math.min(TT_G, tl.end - a));
  const f = clamp((d - a) / len, 0, 1);
  return Math.max(0, tl.total - (tl.T[i] + (tl.T[i + 1] - tl.T[i]) * f));
}
const ttCurrent = tt => !!tt && tt.b === trafficBucket();          // 이번 5분 칸에 받은 것
const ttUsable = tt => !!tt && trafficBucket() - tt.b <= 2;        // 15분 안에 받은 것(새로 받는 동안 쓴다)

const RT = {
  route: null, mode: '', from: 0, to: 0, seq: 0, busy: false, pieces: [], navD: 0, drawnD: -1, drawT: 0, tlT: 0, stat: null, tripT: null, down: -1,
  shownEmpty: true, paintedTT: null, paintedOn: null,
  // 차량 경로에만(걷기·대중교통은 칠하지 않음)
  carMode: m => m !== 'walk' && m !== 'bike' && m !== 'transit',
  // 받아야 하는가: 지도 색과 도착 시간 반영 가운데 하나라도 켜져 있으면
  need() { return Traffic.wanted() || !!store.settings.trafficEta; },
  // 경로 화면에서 시간을 견줄 경로: 후보 모두(t.pool — 목록에 없는 것도 다시 정리하면 들어올 수 있다), 기록한 길 따라가기는 목록
  routesOf(t) { return (t.follow || !t.pool || !t.pool.length ? t.routes : t.pool).filter(r => r && r.cum && r.coords); },
  // 경로 화면: 목록을 그렸거나 고른 경로가 바뀔 때 — 받아 둔 것으로 칠하고, 이번 5분 칸 것이 없는 경로가 있으면 받는다
  preview(t) {
    const r = t && t.routes && t.routes[t.sel];
    if (!r || !r.cum || !this.carMode(t.mode) || !this.need() || S.nav) { this.clear(); return; }
    if (ttUsable(r._tt)) this.paint(r, 'preview');
    else {
      if (this.route !== r) this.setFC(RT_EMPTY);
      this.route = r; this.mode = 'preview'; this.pieces = []; this.paintedTT = null;
      this.setDim(Traffic.wanted());
    }
    if (!(this.busy && this.tripT === t)) this.trip(t);
  },
  // 후보 경로들의 앞 60km(고른 경로 먼저 — 색을 빨리). 다 받으면 시간을 다시 계산해 목록을 다시 정리한다(trafficUpdated)
  async trip(t) {
    rtcFresh();
    if (this.down === RTC.b) return;           // 이번 5분 칸에 센터가 응답하지 않았다 — 다음 칸에
    const sel = t.routes[t.sel];
    const todo = [sel, ...this.routesOf(t).filter(r => r !== sel)].filter(r => r && r.cum && r.coords && !ttCurrent(r._tt));
    if (!todo.length) return;
    const seq = ++this.seq;
    this.busy = true; this.tripT = t; this.stat = { chunks: 0, tries: 0, fails: 0 };
    for (const grp of [todo.slice(0, 1), todo.slice(1)]) {
      if (!grp.length) continue;
      const res = await this.fill(grp, 0, 60000, seq);
      if (!res || seq !== this.seq) return;
      const cur = t.routes[t.sel];
      if (grp.includes(cur) && this.route === cur && S.trip === t && !S.nav) this.paint(cur, 'preview');
      if (res.down) break;
    }
    this.busy = false; this.tripT = null;
    if (typeof trafficUpdated === 'function') trafficUpdated(t);
  },
  // 경로들의 [d0, d1]: 받지 않은 곳만 묻고, 받아 둔 구간에 맞춰 칸(20m)마다 색과 그 구간을 정해 route._tt 에
  async fill(routes, d0, d1, seq) {
    rtcFresh();
    const plans = routes.map(r => {
      const tot = r.cum[r.cum.length - 1], a = clamp(d0, 0, tot), b = clamp(d1, a, tot);
      return { r, a, b, chunks: rtPlan(r, a, b, seq) };
    });
    const chunks = plans.flatMap(p => p.chunks);
    const f = chunks.length ? await rtFetch(chunks, seq) : { fails: 0, tries: 0, down: false };
    if (seq !== this.seq) return null;
    const ms = plans.map(p => ({ p, m: rtMatch(p.r, p.a, p.b) }));
    // 고속국도·일반국도 구간은 잰 통과 속도도(이번 5분 칸에 아직 묻지 않은 것만)
    const ids = new Set();
    for (const { m } of ms) for (const L of m.rf) if (L && RT_SPD_TYPE[L.rk] && !RTC.spd.has(L.id)) ids.add(L.id);
    if (ids.size && !f.down) await rtSpeeds([...ids], seq);
    if (seq !== this.seq) return null;
    for (const { p, m } of ms) { const s = rtSmooth(m.lv, m.rf); p.r._tt = { b: RTC.b, from: p.a, to: p.b, lv: s.lv, rf: s.rf }; }
    if (this.stat) { this.stat.chunks += chunks.length; this.stat.tries += f.tries; this.stat.fails += f.fails; }
    if (f.down) this.down = RTC.b;
    return f;
  },
  // 받아 둔 route._tt 로 칠한다(지도 색이 꺼져 있으면 지우기만). 같은 경로·같은 자료·같은 켜짐이면 그대로(지도를 다시 그리지 않게)
  paint(route, mode, fromD = 0) {
    const tt = route._tt, on = Traffic.wanted();
    if (this.route === route && this.mode === mode && this.paintedTT === tt && this.paintedOn === on && tt) return;
    this.route = route; this.mode = mode; this.paintedTT = tt; this.paintedOn = on;
    this.from = tt ? tt.from : 0; this.to = tt ? tt.to : 0;
    this.pieces = tt ? rtPieces(tt.from, tt.to, tt.lv) : [];
    this.draw(fromD);
  },
  draw(fromD) {
    const r = this.route;
    if (!r) return;
    const on = Traffic.wanted(), feats = [];
    if (on) for (const p of this.pieces) {
      if (p.d1 <= fromD + 0.5) continue;
      const c = sliceLine(r.coords, r.cum, Math.max(p.d0, fromD), p.d1);
      if (c.length >= 2) feats.push({ type: 'Feature', properties: { lvl: p.lvl }, geometry: { type: 'LineString', coordinates: c } });
    }
    this.setFC({ type: 'FeatureCollection', features: feats });
    this.setDim(on);
    this.drawnD = fromD; this.drawT = performance.now();
  },
  // 지도에 넣기 — 빈 것을 또 빈 것으로, 옅게를 또 옅게로는 바꾸지 않는다(그때마다 지도를 다시 그리므로)
  setFC(fc) {
    const empty = !fc.features.length;
    if (empty && this.shownEmpty) return;
    MV.setData('rtraffic', fc);
    this.shownEmpty = empty;
  },
  setDim(on) { if (Traffic.dimmed !== !!on) Traffic.dim(on); },
  // 안내 중: 지금 자리부터 30km(이번 5분 칸에 받아 둔 것이 덮으면 그대로 — 경로 화면에서 받은 것) → 칠하고 남은 시간 표
  async show(route, d) {
    if (!route || !route.cum || !this.need()) { this.clear(); return; }
    const tot = route.cum[route.cum.length - 1], d0 = clamp(d || 0, 0, tot), d1 = Math.min(tot, d0 + 30000);
    if (this.route !== route) { this.pieces = []; this.setFC(RT_EMPTY); }
    this.route = route; this.mode = 'guide'; this.paintedTT = null;
    const tt = route._tt;
    if (!(ttCurrent(tt) && tt.from <= d0 + 1 && tt.to >= d1 - 1)) {
      rtcFresh();
      if (this.down !== RTC.b) {
        const seq = ++this.seq;
        this.busy = true; this.stat = { chunks: 0, tries: 0, fails: 0 };
        this.setDim(Traffic.wanted());
        const res = await this.fill([route], d0, d1, seq);
        if (!res || seq !== this.seq) return;
        this.busy = false;
      }
      if (!ttUsable(route._tt)) { this.from = d0; this.to = d1; route._tl = null; this.draw(d0); return; }
    }
    this.useGuide(route, d0);
  },
  useGuide(route, d0) {
    const tt = route._tt;
    this.from = tt.from; this.to = tt.to;
    this.pieces = rtPieces(tt.from, tt.to, tt.lv);
    this.timeline(route, d0);
    this.draw(Math.max(this.navD, d0));
  },
  // 남은 시간 표(안내 엔진이 씀): 도착 시간 반영이 켜져 있을 때만, 지금 자리부터(가까운 곳일수록 지금 교통을 믿으므로)
  timeline(route, d) {
    const tt = route._tt;
    route._tl = store.settings.trafficEta && ttUsable(tt) && route.steps && route.steps.length ? ttTime(route, route.p && route.p.factors, tt, clamp(d, tt.from, tt.to), true) : null;
    this.tlT = performance.now();
  },
  // 안내 중: 지나온 곳은 지우고(1초에 한 번까지), 남은 시간 표는 1분마다 지금 자리부터 다시, 받아 둔 곳 끝이 8km 안으로 다가오면 다음 30km
  trim(d) {
    if (!this.route || this.mode !== 'guide') return;
    this.navD = d;
    if (this.pieces.length && Math.abs(d - this.drawnD) > 25 && performance.now() - this.drawT > 1000) this.draw(d);
    const r = this.route, tot = r.cum[r.cum.length - 1];
    if (r._tl && performance.now() - this.tlT > 60000) this.timeline(r, d);
    if (!this.busy && this.to < tot - 1 && d > this.to - 8000) this.show(r, d);
  },
  // 5분 칸이 바뀌었을 때(Traffic.tick)
  refresh() {
    if (S.nav && this.route && this.mode === 'guide') this.show(this.route, this.navD);
    else if (S.trip && !S.nav && S.screen === 'preview' && this.carMode(S.trip.mode) && this.need() && S.trip.routes.length) this.trip(S.trip);
  },
  clear() {
    this.seq++;
    this.route = null; this.pieces = []; this.busy = false; this.tripT = null; this.navD = 0; this.drawnD = -1; this.paintedTT = null;
    this.setFC(RT_EMPTY);
    this.setDim(false);
  },
  // 설정 ‘도착 시간에 반영’을 바꿨을 때
  etaChanged() {
    const n = S.nav;
    if (n && n.route) {
      if (!this.need()) { n.route._tl = null; this.clear(); return; }
      if (!store.settings.trafficEta) n.route._tl = null;
      else if (ttUsable(n.route._tt)) this.timeline(n.route, this.navD);
      else if (this.carMode(n.mode)) this.show(n.route, this.navD);
      return;
    }
    if (S.trip && typeof trafficUpdated === 'function') trafficUpdated(S.trip, true);
  },
};
