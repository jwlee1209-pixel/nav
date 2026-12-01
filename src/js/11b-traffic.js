// ───────────────────────── 실시간 교통(v4.8) ─────────────────────────
// 국가교통정보센터(ITS)가 민간 내비·공공기관 자료를 표준노드링크로 합친 교통소통정보를 지도 타일로 받아 길 위에 칠한다
// (초록 원활 · 노랑 서행 · 빨강 정체, 양방향 길은 방향마다 한 줄씩 나란히). 인증키가 필요 없다(타일 주소는 10-mapstyle.js).
//  · 켜기/끄기: 지도 오른쪽 ‘교통’ 단추·설정(처음엔 켬). 지하철 노선도에서는 숨긴다.
//  · 지도 확대 6~15 는 확대마다 알맞게 줄인 타일, 15 부터(안내 중)는 가장 자세한 타일(10-mapstyle.js).
//  · 보이는 동안 1분마다 5분 칸이 바뀌었는지 보고, 바뀌었으면 타일 주소의 t 를 바꿔 새 자료를 받는다(화면이 꺼져 있으면 쉰다).
//  · 받지 못하면(인터넷·센터 점검) 지도 타일 오류 알림과 따로, 한 번만 알린다.
const Traffic = {
  timer: 0, errShown: false, inited: false,
  wanted() { return !!store.settings.traffic && !MV.subOn; },
  init() {
    if (this.inited) return;
    this.inited = true;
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
    this.timer = on ? setInterval(() => this.tick(), 60000) : 0;
    // 경로 위 교통: 끄면 지우고, 켜면 지금 경로(경로 화면·안내 중)를 다시 칠한다
    if (!on) RT.clear();
    else if (S.nav && RT.carMode(S.nav.mode)) RT.show(S.nav.route, (S.nav.lastSt && S.nav.lastSt.d) || 0, 'guide');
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
  // 5분 칸이 바뀌었으면 새 자료로(바꾸면 true)
  tick() {
    if (!this.wanted() || document.visibilityState === 'hidden') return false;
    const b = trafficBucket();
    if (b === trafficB || !MV.src('traffic')) return false;
    trafficB = b;
    for (const id of TRAFFIC_LAYERS) { const src = MV.src(id); try { if (src) src.setTiles(trafficTiles(b, id === 'traffic-hi')); } catch (e) { /* 스타일 교체 중 */ } }
    RT.refresh();
    return true;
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

// ───────────────────────── 경로 위 교통(v4.9) ─────────────────────────
// 지도 타일만 얹으면 굵은 교통 줄이 경로를 가리거나(경로 아래에 두면) 경로에 가려 내 길의 교통이 안 보이고, 센터 지도의
// 도로가 내 경로와 몇 m 어긋나 옆줄처럼 보이기도 한다. 그래서 고른 차량 경로 자체를 교통 색으로 칠한다.
//  · 국가교통정보센터 WFS 에서 경로를 1.5km 씩 잘라 경로 30m 안의 도로 구간만 받는다(DWITHIN). 구간마다 지금 색
//    (35B000 원활·FCC600 서행·DE0000 정체 — 지도 타일과 같은 자료)과 모양이 있고, 방향마다 구간이 따로 있다
//    (진행 방향 오른쪽에 놓임 — 서울 시내 18쌍으로 확인).
//  · 경로를 20m 마다 보며, 진행 방향과 35° 안으로 같은 방향인 구간 가운데 30m 안의 가장 가까운 것의 색을 쓴다
//    (맞은편 차로의 막힘을 내 길로 보지 않게). 60m 까지 끊긴 곳은 메우고, 혼자 튄 점은 앞뒤를 따른다.
//  · 경로 화면은 앞 60km, 안내 중에는 지금 자리부터 30km(지나가면 이어서). 5분마다·다시 찾으면 새로 받는다.
//  · 센터가 가끔 JSON 대신 오류 글을 돌려주면 조금 쉬었다 같은 것을 다시 묻는다(네 번까지, rtFetch).
//  · 센터 지도와 30m 넘게 어긋난 곳(일부 터널·새 길)과 자료가 없는 길은 칠하지 않는다(파란 경로 그대로).
const RT_WFS = 'https://its.go.kr:9443/geoserver/wfs';
const RT_TYPES = ['ntic:vi_mg_101_lv08', 'ntic:vi_mg_102_lv08', 'ntic:vi_mg_103_lv08', 'ntic:vi_mg_105_lv08', 'ntic:vi_mg_etc_lv08'];
const RT_LVL = { '35B000': 1, 'FCC600': 2, 'DE0000': 3 };
const RT_STEP = 20, RT_NEAR = 30, RT_ANG = 35;
const MERC_R = 6378137;      // 웹 메르카토르(EPSG:3857) 반지름
const mercOf = ([lon, lat]) => [lon * RAD * MERC_R, Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2)) * MERC_R];
const RT_EMPTY = { type: 'FeatureCollection', features: [] };

// 경로 한 토막 → WFS 주소(토막 둘레 buf m 안의 구간만, 좌표는 웹 메르카토르)
function rtUrl(pts, buf) {
  const k = Math.cos(pts[0][1] * RAD);
  const ls = 'LINESTRING(' + pts.map(c => { const m = mercOf(c); return m[0].toFixed(1) + ' ' + m[1].toFixed(1); }).join(',') + ')';
  const f = `DWITHIN(geom,${ls},${Math.round(buf / k)},meters)`;   // 메르카토르 1m = 실제 cos(위도) m
  return `${RT_WFS}?service=WFS&version=1.1.0&request=GetFeature&typeName=${RT_TYPES.join(',')}&outputFormat=application/json&srsName=EPSG:3857&propertyName=geom,link_id,inner_stroke&CQL_FILTER=${encodeURIComponent(RT_TYPES.map(() => f).join(';'))}`;
}
// 1.5km 토막(점은 40개까지 — 주소가 너무 길지 않게 줄이고, 줄인 만큼 둘레를 넓힌다)
function rtChunks(r, d0, d1) {
  const out = [];
  for (let a = d0; a < d1 - 1; a += 1500) {
    const b = Math.min(d1, a + 1500), pts = sliceLine(r.coords, r.cum, a, b);
    let tol = 5, s = simplifyLine(pts, tol);
    while (s.length > 40 && tol < 80) { tol *= 1.6; s = simplifyLine(pts, tol); }
    out.push({ pts: s, buf: RT_NEAR + 5 + tol });
  }
  return out;
}
// 한 토막 받기(12초 넘으면 끊음). 센터는 멀쩡한 물음에도 네댓 번에 한 번꼴로 JSON 대신 오류 글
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
// 토막들을 넷씩 나란히 받는다. 인터넷·서버 오류(HTTP 오류·시간 초과)는 다시 묻지 않고, 두 번 나거나
// 끝내 못 받은 토막이 셋이면 나머지는 묻지 않는다(그 구간은 파란 경로 그대로, 5분 뒤 다시).
async function rtFetch(chunks, seq) {
  const segs = new Map();
  let i = 0, bad = 0, hard = 0, tries = 0;
  const live = () => seq === RT.seq && hard < 2 && bad < 3;
  const worker = async () => {
    while (i < chunks.length && live()) {
      const c = chunks[i++], url = rtUrl(c.pts, c.buf);
      let feats = null;
      for (let t = 0; t < RT_TRIES && !feats; t++) {
        if (t) await sleep(250 * 2 ** (t - 1));
        if (!live()) break;
        tries++;
        try { feats = await rtGet(url); } catch (e) { if (!e.soft) { hard++; break; } }
      }
      if (!feats) { bad++; continue; }
      for (const f of feats) {
        const id = (f.properties && f.properties.link_id) || f.id;
        if (!f.geometry || segs.has(id)) continue;
        segs.set(id, { lvl: RT_LVL[String((f.properties && f.properties.inner_stroke) || '').toUpperCase()] || 0, g: f.geometry });
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { segs, fails: bad + (chunks.length - i), tries };
}
// 경로 d0~d1 을 20m 마다: 같은 방향으로 가장 가까운 구간의 색(없으면 0)
function rtMatch(r, d0, d1, segs) {
  const k = Math.cos(pointAt(r.coords, r.cum, d0).p[1] * RAD);
  const C = 60 / k, grid = new Map(), key = (x, y) => Math.floor(x / C) + ',' + Math.floor(y / C);
  for (const s of segs.values()) {
    if (!s.lvl) continue;
    const lines = s.g.type === 'MultiLineString' ? s.g.coordinates : [s.g.coordinates];
    for (const ln of lines) for (let i = 0; i + 1 < ln.length; i++) {
      const A = ln[i], bx = ln[i + 1][0] - A[0], by = ln[i + 1][1] - A[1], L2 = bx * bx + by * by;
      if (!L2) continue;
      const seg = { A, bx, by, L2, brg: (Math.atan2(bx, by) / RAD + 360) % 360, lvl: s.lvl };   // 메르카토르는 각을 지킨다
      const n = Math.max(1, Math.ceil(Math.sqrt(L2) / C)), seen = new Set();
      for (let t = 0; t <= n; t++) {
        const kk = key(A[0] + bx * t / n, A[1] + by * t / n);
        if (seen.has(kk)) continue;
        seen.add(kk);
        if (!grid.has(kk)) grid.set(kk, []);
        grid.get(kk).push(seg);
      }
    }
  }
  const ds = [], lv = [];
  for (let d = d0; d <= d1 + 0.01; d += RT_STEP) {
    const pa = pointAt(r.coords, r.cum, Math.min(d, d1)), P = mercOf(pa.p);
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
      if (!best || cost < best.cost) best = { cost, lvl: s.lvl };
    }
    ds.push(Math.min(d, d1)); lv.push(best ? best.lvl : 0);
  }
  return { ds, lv };
}
// 60m 까지 끊긴 곳은 메우고(양쪽이 다르면 반씩), 혼자 튄 점은 앞뒤를 따른다
function rtSmooth(lv) {
  const out = lv.slice(), n = out.length;
  for (let i = 0; i < n;) {
    if (out[i]) { i++; continue; }
    let j = i;
    while (j < n && !out[j]) j++;
    const L = i > 0 ? out[i - 1] : 0, R = j < n ? out[j] : 0;
    if (L && R && j - i <= 3) { const mid = i + Math.ceil((j - i) / 2); for (let q = i; q < j; q++) out[q] = L === R || q < mid ? L : R; }
    i = j;
  }
  for (let i = 1; i + 1 < n; i++) if (out[i] && out[i - 1] && out[i - 1] === out[i + 1] && out[i] !== out[i - 1]) out[i] = out[i - 1];
  return out;
}
// 같은 색이 이어진 곳을 한 토막으로 [{d0, d1, lvl}] (경계는 두 점의 가운데)
function rtPieces(ds, lv) {
  const out = [];
  for (let i = 0; i < ds.length; i++) {
    if (!lv[i]) continue;
    const a = i === 0 ? ds[0] : (ds[i - 1] + ds[i]) / 2, b = i + 1 < ds.length ? (ds[i] + ds[i + 1]) / 2 : ds[i];
    const last = out[out.length - 1];
    if (last && last.lvl === lv[i] && Math.abs(last.d1 - a) < 0.01) last.d1 = b; else out.push({ d0: a, d1: b, lvl: lv[i] });
  }
  return out;
}
const RT = {
  route: null, mode: '', from: 0, to: 0, seq: 0, busy: false, pieces: [], navD: 0, drawnD: -1, drawT: 0, stat: null,
  // 차량 경로에만(걷기·대중교통은 칠하지 않음)
  carMode: m => m !== 'walk' && m !== 'transit',
  async show(route, d, mode) {
    if (!route || !route.cum || !Traffic.wanted()) { this.clear(); return; }
    // 경로 화면: 같은 5분 칸에 칠해 둔 경로면 그대로 다시 그린다(경로를 바꿔 고르거나 목록이 다시 그려질 때 또 받지 않게)
    const b = trafficBucket();
    if (mode === 'preview' && route._rt && route._rt.b === b) {
      this.seq++; this.busy = false; this.route = route; this.mode = mode; this.pieces = route._rt.pieces; this.from = 0; this.to = route._rt.to;
      Traffic.dim(true); this.draw(0); return;
    }
    if (mode === 'preview' && this.route === route && this.mode === mode && this.busy) return;   // 받는 중
    const seq = ++this.seq;
    if (this.route !== route) { this.pieces = []; MV.setData('rtraffic', RT_EMPTY); }
    this.route = route; this.mode = mode;
    const tot = route.cum[route.cum.length - 1];
    const d0 = mode === 'guide' ? clamp(d || 0, 0, tot) : 0, d1 = Math.min(tot, d0 + (mode === 'guide' ? 30000 : 60000));
    this.busy = true;
    Traffic.dim(true);
    const chunks = rtChunks(route, d0, d1);
    const { segs, fails, tries } = await rtFetch(chunks, seq);
    if (seq !== this.seq) return;
    this.busy = false;
    this.from = d0; this.to = d1;
    this.stat = { chunks: chunks.length, tries, fails };
    const { ds, lv } = rtMatch(route, d0, d1, segs);
    this.pieces = rtPieces(ds, rtSmooth(lv));
    if (mode === 'preview' && !fails) route._rt = { b, pieces: this.pieces, to: d1 };   // 빠진 토막이 있으면 다음에 다시 받게
    this.draw(mode === 'guide' ? Math.max(this.navD, d0) : 0);
  },
  draw(fromD) {
    const r = this.route;
    if (!r) return;
    const feats = [];
    for (const p of this.pieces) {
      if (p.d1 <= fromD + 0.5) continue;
      const c = sliceLine(r.coords, r.cum, Math.max(p.d0, fromD), p.d1);
      if (c.length >= 2) feats.push({ type: 'Feature', properties: { lvl: p.lvl }, geometry: { type: 'LineString', coordinates: c } });
    }
    MV.setData('rtraffic', { type: 'FeatureCollection', features: feats });
    this.drawnD = fromD; this.drawT = performance.now();
  },
  // 안내 중: 지나온 곳은 지우고(1초에 한 번까지), 받아 둔 곳 끝이 8km 안으로 다가오면 다음 30km
  trim(d) {
    if (!this.route || this.mode !== 'guide') return;
    this.navD = d;
    if (this.pieces.length && Math.abs(d - this.drawnD) > 25 && performance.now() - this.drawT > 1000) this.draw(d);
    const tot = this.route.cum[this.route.cum.length - 1];
    if (!this.busy && this.to < tot - 1 && d > this.to - 8000) this.show(this.route, d, 'guide');
  },
  // 5분 칸이 바뀌었거나 다시 켰을 때
  refresh() { if (this.route) this.show(this.route, this.mode === 'guide' ? this.navD : 0, this.mode); },
  clear() {
    this.seq++;
    this.route = null; this.pieces = []; this.busy = false; this.navD = 0; this.drawnD = -1;
    MV.setData('rtraffic', RT_EMPTY);
    Traffic.dim(false);
  },
  // 경로 화면에서 고른 차량 경로
  preview(t) { if (t && t.routes && t.routes[t.sel] && this.carMode(t.mode)) this.show(t.routes[t.sel], 0, 'preview'); else this.clear(); },
};
