// ───────────────────────── 지도 화면 ─────────────────────────
const MV = {
  map: null, theme: 'day', loaded: false,
  marks: { dest: null, origin: null, stops: [], pass: [], place: null },
  veh: null, vehEl: null, vehPos: null, vehHdg: 0,
  follow: false, guideCam: false, headingUp: true, tilt: true,
  anim: null, zoomNow: 16.5, pad: { top: 0, bottom: 0, left: 0, right: 0 },
  onLongPress: null, onUserMove: null, onRouteClick: null, onPtClick: null, onPassClick: null, onLines: null, onDockClick: null,

  init(el, theme, view) {
    this.theme = theme;
    const map = this.map = new maplibregl.Map({
      container: el,
      style: buildStyle(theme),
      center: view ? view.c : [126.9780, 37.5665],
      zoom: view ? view.z : 12,
      attributionControl: false,
      maxPitch: 65,
      localIdeographFontFamily: "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', 'Noto Sans CJK KR', sans-serif",
      fadeDuration: 120,
      dragRotate: true,
      touchPitch: true,
    });
    map.addControl(new maplibregl.AttributionControl({
      compact: true,
      customAttribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap 기여자</a>',
    }), 'bottom-left');
    map.on('styleimagemissing', e => { if (e.id === 'nv-head') this.addHead(); else if (/^fac-/.test(e.id)) this.addFacIcons(); });
    map.on('load', () => { this.loaded = true; this.addHead(); this.addFacIcons(); this.foldAttrib(); if (facInit()) this.setFacs(FAC.all); });
    map.on('resize', () => this.foldAttrib());
    map.on('error', e => { if (this.onError) this.onError(e); });
    const moved = e => { if (e.originalEvent && this.onUserMove) this.onUserMove(e.type); };
    ['dragstart', 'rotatestart', 'pitchstart', 'zoomstart'].forEach(t => map.on(t, moved));
    map.on('moveend', () => { const c = map.getCenter(); store.view = { c: [+c.lng.toFixed(5), +c.lat.toFixed(5)], z: +map.getZoom().toFixed(2) }; saveStore(); });
    map.on('click', e => {
      // 지나간 길 겹쳐 보기(v6.2): 손가락 둘레(12px)를 지나는 길들
      if (this.linesOn && this.onLines) {
        const b = [[e.point.x - 12, e.point.y - 12], [e.point.x + 12, e.point.y + 12]];
        this.onLines([...new Set(map.queryRenderedFeatures(b, { layers: ['tlines'] }).map(f => +f.properties.i))]);
        return;
      }
      const subL = this.subOn ? ['sub-st', 'sub-name', 'subnear-ring', 'subnear-name', 'subnear-label'] : [];
      // 자전거 대여소(v6.3): 작은 점이라 손가락 둘레(12px)까지
      if (this.docksOn && this.onDockClick) {
        const g = map.queryRenderedFeatures([[e.point.x - 12, e.point.y - 12], [e.point.x + 12, e.point.y + 12]], { layers: ['dock-dot'] });
        if (g.length) { this.onDockClick(+g[0].properties.i); return; }
      }
      const f = map.queryRenderedFeatures(e.point, { layers: ['hits-dot', 'alt', 'alt-case', 'pts-dot', 'pts-label', ...subL].filter(l => map.getLayer(l)) });
      if (!f.length) {
        // 지하철 노선도: 역 동그라미는 작아 손가락 둘레(14px)까지 역으로, 그 밖의 빈 곳은 그곳을 기준점으로(onSubTap)
        if (this.subOn) {
          const b = [[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]];
          const g = map.queryRenderedFeatures(b, { layers: ['sub-st'] });
          if (g.length) { if (this.onSubClick) this.onSubClick(+g[0].properties.i); }
          else if (this.onSubTap) this.onSubTap(e.lngLat);
        }
        return;
      }
      const top = f[0];
      if (top.layer.id.startsWith('sub') && this.onSubClick) this.onSubClick(+top.properties.i);
      else if (top.layer.id === 'hits-dot' && this.onHitClick) this.onHitClick(+top.properties.i);
      else if ((top.layer.id === 'alt' || top.layer.id === 'alt-case') && this.onRouteClick) this.onRouteClick(top.properties.idx);
      else if (top.layer.id.startsWith('pts') && this.onPtClick) this.onPtClick(top.properties);
    });
    map.on('contextmenu', e => { e.preventDefault && e.preventDefault(); this.onLongPress && this.onLongPress(e.lngLat); });
    // 휴대폰: 길게 누르기
    let lp = null;
    const can = map.getCanvasContainer();
    can.addEventListener('touchstart', ev => {
      if (ev.touches.length !== 1) { clearTimeout(lp && lp.t); lp = null; return; }
      const t0 = ev.touches[0], r = can.getBoundingClientRect();
      const pt = [t0.clientX - r.left, t0.clientY - r.top];
      lp = { x: t0.clientX, y: t0.clientY, t: setTimeout(() => { if (lp && this.onLongPress) this.onLongPress(map.unproject(pt)); lp = null; }, 600) };
    }, { passive: true });
    can.addEventListener('touchmove', ev => { if (lp && Math.hypot(ev.touches[0].clientX - lp.x, ev.touches[0].clientY - lp.y) > 10) { clearTimeout(lp.t); lp = null; } }, { passive: true });
    can.addEventListener('touchend', () => { if (lp) { clearTimeout(lp.t); lp = null; } }, { passive: true });
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  },

  // 출처 표시는 (i) 단추로 접어 둔다(누르면 펼쳐짐)
  foldAttrib() {
    const el = this.map && this.map.getContainer().querySelector('.maplibregl-ctrl-attrib');
    if (el) { el.classList.remove('maplibregl-compact-show'); el.removeAttribute('open'); }
  },

  whenLoaded(fn) { if (this.loaded) fn(); else this.map.once('load', fn); },

  addHead() {
    const map = this.map, P = PAL[this.theme];
    const S = 96, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.beginPath(); g.moveTo(S / 2, 8); g.lineTo(S - 12, S - 18); g.lineTo(12, S - 18); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = P.routeCase; g.stroke();
    g.fillStyle = P.arrow; g.fill();
    const img = g.getImageData(0, 0, S, S);
    try {
      if (map.hasImage('nv-head')) map.updateImage('nv-head', img);
      else map.addImage('nv-head', img, { pixelRatio: 2 });
    } catch (e) { /* 스타일 교체 중 */ }
  },

  // 휴게소(초록 바탕 찻잔)·졸음쉼터(남색 바탕 Zz) 아이콘 — 낮·밤 같은 그림
  addFacIcons() {
    const map = this.map, S = 64;
    const draw = (bg, path) => {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      const r = 15, m = 4, w = S - m * 2;
      g.beginPath(); g.moveTo(m + r, m); g.arcTo(m + w, m, m + w, m + w, r); g.arcTo(m + w, m + w, m, m + w, r); g.arcTo(m, m + w, m, m, r); g.arcTo(m, m, m + w, m, r); g.closePath();
      g.fillStyle = bg; g.fill(); g.lineWidth = 4; g.strokeStyle = '#FFFFFF'; g.stroke();
      g.save(); g.translate(S / 2 - 12 * 1.55, S / 2 - 12 * 1.55); g.scale(1.55, 1.55);
      g.lineWidth = 2.3; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#FFFFFF';
      for (const d of path.match(/d="([^"]+)"/g).map(x => x.slice(3, -1))) g.stroke(new Path2D(d));
      g.restore();
      return g.getImageData(0, 0, S, S);
    };
    try {
      for (const [id, bg, p] of [['fac-rest', '#0B7A55', IC.cup], ['fac-sleep', '#4F55C4', IC.zz]]) {
        const img = draw(bg, p);
        if (map.hasImage(id)) map.updateImage(id, img); else map.addImage(id, img, { pixelRatio: 2 });
      }
    } catch (e) { /* 스타일 교체 중 · Path2D 없음 */ }
  },
  facFeats(list) {
    return { type: 'FeatureCollection', features: (list || []).filter(f => f.k === 'rest' || f.k === 'sleep').map(f => ({ type: 'Feature', properties: { k: f.k, label: f.label }, geometry: { type: 'Point', coordinates: [f.lon, f.lat] } })) };
  },
  setFacs(list) { this.setData('facs', this.facFeats(list)); },
  setFacRoute(list) { this.setData('facr', this.facFeats(list)); },

  setTheme(theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    const map = this.map;
    const apply = () => {
      for (const L of mapLayers(PAL[theme])) {
        if (!map.getLayer(L.id)) continue;
        for (const k in (L.paint || {})) { try { map.setPaintProperty(L.id, k, L.paint[k]); } catch (e) { /* 무시 */ } }
      }
      if (Traffic.dimmed) Traffic.dim(true);   // 경로를 칠하는 중이면 교통 타일은 계속 옅게
      this.addHead();
    };
    if (map.isStyleLoaded()) apply(); else this.whenLoaded(apply);
  },

  src(id) { return this.map && this.map.getSource(id); },
  setData(id, data) { if (this.asleep) { this.held.set(id, data); return; } const s = this.src(id); if (s) s.setData(data); else this.whenLoaded(() => { const s2 = this.src(id); if (s2) s2.setData(data); }); },

  // 지금 축척에서 화면 1px 이 그 위도에서 몇 m 인가
  mPerPx(lat) {
    const z = this.map ? this.map.getZoom() : 14;
    return 40075016.686 * Math.cos(lat * Math.PI / 180) / (512 * 2 ** z);
  },

  // 미리보기: 모든 후보 경로(선택 경로를 맨 위에)
  setRoutes(routes, sel) {
    const feats = routes.map((r, i) => ({ type: 'Feature', properties: { idx: i, sel: i === sel }, geometry: { type: 'LineString', coordinates: r.coords } }));
    feats.sort((a, b) => (a.properties.sel ? 1 : 0) - (b.properties.sel ? 1 : 0));
    this.setData('routes', { type: 'FeatureCollection', features: feats });
  },
  setRemaining(coords) {
    this.setData('routes', { type: 'FeatureCollection', features: coords && coords.length > 1 ? [{ type: 'Feature', properties: { idx: 0, sel: true }, geometry: { type: 'LineString', coordinates: coords } }] : [] });
  },
  clearRoutes() { this.setData('routes', { type: 'FeatureCollection', features: [] }); this.setTurn(null); this.setCams(null); this.setFacRoute(null); this.setTransit(null); this.setLink(null); this.setDocks(null); RT.clear(); },
  // 도보 안내(v5.2): 경로 밖에 있을 때 내 위치 → 경로 위 가장 가까운 곳 점선. seg = [[경도, 위도], [경도, 위도]] 또는 null
  setLink(seg) {
    const on = !!(seg && hav(seg[0], seg[1]) > 3);
    const key = on ? seg.map(q => q[0].toFixed(6) + ',' + q[1].toFixed(6)).join(';') : '';
    if (key === this._linkKey) return;
    this._linkKey = key;
    this.setData('link', { type: 'FeatureCollection', features: on ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: seg } }] : [] });
  },

  // 지나간 길 겹쳐 보기(v6.2): feats [{ properties { i, on 고른 길 1·0, a 진하기 }, geometry }], null 이면 끈다. 켠 동안 실시간 교통은 숨긴다
  setLines(feats) {
    const on = !!feats;
    if (!on && !this.linesOn) return;
    this.linesOn = on;
    document.getElementById('app').toggleAttribute('data-lines', on);
    this.setData('tlines', { type: 'FeatureCollection', features: feats || [] });
    Traffic.apply();
  },
  camera() { const c = this.map.getCenter(); return { center: [c.lng, c.lat], zoom: this.map.getZoom(), bearing: 0, pitch: 0 }; },

  // 지하철 노선도(v4.0): 켜면 노선·역 층을 보이고(자료는 처음 켤 때 한 번 만든다), 끄면 숨긴다
  setSubway(on) {
    this.subOn = !!on;
    const apply = () => {
      if (on && !this._subGeo) { this._subGeo = subwayGeo(); this.setData('subway', this._subGeo); }
      for (const id of SUB_LAYERS) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
      if (!on) this.setData('subnear', { type: 'FeatureCollection', features: [] });
      Traffic.apply();          // 노선도에서는 실시간 교통을 숨긴다
    };
    if (!on) this.setSubPin(null);
    if (this.loaded) apply(); else this.whenLoaded(apply);
  },
  // 기준점 핀(v4.1): 노선도에서 지도를 누른 곳(위치를 모를 때는 지도 가운데). null 이면 뺀다
  setSubPin(p) {
    if (this.marks.subPin) { this.marks.subPin.remove(); this.marks.subPin = null; }
    if (p) this.marks.subPin = this.pin('tap', [p.lon, p.lat]);
  },
  // 가까운 역: 고리와 역 이름·‘350m · 5분’, from(기준점: 내 위치·핀)에서 가장 가까운 역까지 점선
  setSubNear(list, from) {
    const feats = (list || []).map(x => { const s = subSt(x.i); return { type: 'Feature', properties: { i: x.i, name: s[0], label: `${fmtDistStr(x.d)} · ${subWalkMin(x.d)}분` }, geometry: { type: 'Point', coordinates: [s[1], s[2]] } }; });
    if (from && list && list.length) { const s = subSt(list[0].i); feats.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[from.lon, from.lat], [s[1], s[2]]] } }); }
    this.setData('subnear', { type: 'FeatureCollection', features: feats });
  },

  // 대중교통 길(v3.9): 걷는 곳은 점선, 탄 곳은 노선 색, 정류장·역(탈 곳·내릴 곳은 크게, 이름). from 번째 구간부터
  // (안내 중에는 지난 구간을 지운다). 지하철 출구와 역 사이처럼 구간 끝이 떨어진 곳은 걷는 점선으로 잇는다
  setTransit(it, from = 0) {
    const feats = [], ll = q => [q.lon, q.lat];
    const lineF = (k, coords, c) => ({ type: 'Feature', properties: { k, c: c || '' }, geometry: { type: 'LineString', coordinates: coords } });
    if (it) {
      const legs = it.legs.slice(from);
      const ends = l => (l.kind === 'walk' ? [l.at || l.from, l.to] : [l.stops[0], l.stops[l.stops.length - 1]]);
      legs.forEach((l, i) => {
        if (i > 0) { const a = ends(legs[i - 1])[1], b = ends(l)[0]; if (hav(ll(a), ll(b)) > 3) feats.push(lineF('walk', [ll(a), ll(b)])); }
        if (l.kind === 'walk') {
          // 걷는 길을 받았으면 그 길대로, 아니면 곧은 점선. 지하철에서 나갈 출구는 노란 번호표(v7.4)
          if (hav(ll(l.from), ll(l.to)) > 3) feats.push(lineF(l.far ? 'far' : 'walk', legLine(l)));
          if (l.exit) feats.push({ type: 'Feature', properties: { k: 'exit', c: '', name: l.exit.no }, geometry: { type: 'Point', coordinates: ll(l.exit) } });
          return;
        }
        if (l.exitIn) feats.push({ type: 'Feature', properties: { k: 'exit', c: '', name: l.exitIn.no }, geometry: { type: 'Point', coordinates: ll(l.exitIn) } });
        const c = l.lines[0].color;
        feats.push(lineF(l.inter ? 'inter' : 'ride', l.stops.map(ll), c));      // 도시간 구간(v4.7)은 끊은 선
        l.stops.forEach((q, j) => {
          if (q.skip) return;            // 서지 않고 지나는 정류장(v7.4)
          const end = j === 0 || j === l.stops.length - 1;
          feats.push({ type: 'Feature', properties: { k: 'stop', c, end, name: end ? stName(l, q) : '' }, geometry: { type: 'Point', coordinates: ll(q) } });
        });
      });
    }
    this.setData('transit', { type: 'FeatureCollection', features: feats });
  },

  // 자전거(v6.3): 대여소까지·대여소에서 걷는 길(점선, 좌표 그대로). lines [[[경도, 위도], …], …]
  setWalkLines(lines) {
    this.setData('transit', { type: 'FeatureCollection', features: (lines || []).filter(c => c && c.length > 1).map(c => ({ type: 'Feature', properties: { k: 'walk', c: '' }, geometry: { type: 'LineString', coordinates: c } })) });
  },
  // 자전거 대여소: list [{ lat, lon, n 남은 자전거(모르면 null), side 'a' 빌리는 쪽·'b' 반납하는 쪽, pick 고른 곳, label }] — 누르면 onDockClick(차례)
  setDocks(list) {
    this.docksOn = !!(list && list.length);
    this.setData('docks', { type: 'FeatureCollection', features: (list || []).map((x, i) => ({ type: 'Feature',
      properties: { i, n: x.side === 'b' ? 'P' : x.n == null ? '' : String(x.n), off: x.side === 'a' && x.n === 0, pick: !!x.pick, label: x.label || '', z: x.pick ? 2 : x.side === 'a' ? 1 : 0 },
      geometry: { type: 'Point', coordinates: [x.lon, x.lat] } })) });
  },

  // 다음 회전 지점의 흰 화살표
  setTurn(route, step) {
    if (!route || !step || !step.voice || step.kind === 'arrive' || step.kind === 'waypoint') { this.setData('turn', { type: 'FeatureCollection', features: [] }); this._turnKey = ''; return; }
    const key = route.id + ':' + step.at;
    if (key === this._turnKey) return;
    this._turnKey = key;
    const line = sliceLine(route.coords, route.cum, step.at - 30, step.at + 22);
    if (line.length < 2) return;
    const end = line[line.length - 1], prev = line[line.length - 2];
    const b = brg(prev, end);
    const tip = offsetPt(end, b, 2);
    this.setData('turn', { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } },
      { type: 'Feature', properties: { b }, geometry: { type: 'Point', coordinates: tip } },
    ] });
  },

  setPts(list) {
    this.setData('pts', { type: 'FeatureCollection', features: list.map(p => ({ type: 'Feature', properties: { kind: p.kind, name: p.label || p.name, id: p.id || '', lat: p.lat, lon: p.lon, pname: p.name, addr: p.addr || '' }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) });
  },
  setCams(list) {
    this.setData('cams', { type: 'FeatureCollection', features: (list || []).filter(c => c.t !== 6).map(c => ({ type: 'Feature', properties: { t: c.t, lim: c.lim }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } })) });
  },
  setHits(list) {
    this.setData('hits', { type: 'FeatureCollection', features: (list || []).map((p, i) => ({ type: 'Feature', properties: { n: String(i + 1), i }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) });
  },
  setAccuracy(fix) {
    this.setData('acc', fix && fix.acc > 15 && fix.acc < 2000 ? { type: 'Feature', properties: {}, geometry: circlePoly([fix.lon, fix.lat], fix.acc) } : { type: 'FeatureCollection', features: [] });
  },

  pin(kind, lonlat, label) {
    const el = h('div', { class: 'pin pin--' + kind, 'aria-hidden': 'true' }, label ? h('span', { text: label }) : null);
    return new maplibregl.Marker({ element: el, anchor: kind === 'origin' || kind === 'stop' || kind === 'via' || kind === 'pass' ? 'center' : 'bottom' }).setLngLat(lonlat).addTo(this.map);
  },
  // pass: 지도를 길게 눌러 넣은 ‘지나는 곳’ — 지나는 차례 번호(찾는 중인 곳은 번호 없이 흐린 고리). 누르면 그곳을 뺀다(v5.1, onPassClick)
  setTripMarks(origin, stops, dest, pass = []) {
    const m = this.marks;
    if (m.origin) m.origin.remove(); if (m.dest) m.dest.remove(); m.stops.forEach(x => x.remove()); (m.pass || []).forEach(x => x.remove());
    m.origin = origin ? this.pin('origin', [origin.lon, origin.lat]) : null;
    m.stops = (stops || []).map((s, i) => this.pin('stop', [s.lon, s.lat], String(i + 1)));
    let k = 0;
    m.pass = (pass || []).map(p => {
      const n = p.wait ? 0 : ++k, mk = this.pin(p.wait ? 'via' : 'pass', [p.lon, p.lat], n ? String(n) : '');
      this.passTap(mk.getElement(), p, n);
      return mk;
    });
    m.dest = dest ? this.pin('dest', [dest.lon, dest.lat]) : null;
  },
  // 지나는 곳 표시를 누르면(손가락·마우스·키보드) onPassClick(p). 지도의 누르기(경로 고르기)·길게 누르기(곳 넣기)·끌기로 번지지 않게 막는다
  passTap(el, p, n) {
    el.classList.add('is-tap');
    el.removeAttribute('aria-hidden');
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.setAttribute('aria-label', `${n ? n + '번 ' : '찾는 중인 '}지나는 곳${p.name ? ' ' + p.name : ''} 빼기`);
    const stop = e => e.stopPropagation();
    for (const ev of ['mousedown', 'touchstart', 'pointerdown', 'dblclick']) el.addEventListener(ev, stop, { passive: true });
    el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
    const go = e => { e.preventDefault(); e.stopPropagation(); if (this.onPassClick) this.onPassClick(p); };
    el.addEventListener('click', go);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') go(e); });
  },
  setPlaceMark(p) {
    if (this.marks.place) { this.marks.place.remove(); this.marks.place = null; }
    if (p) this.marks.place = this.pin('place', [p.lon, p.lat]);
  },

  // keep: 지도 오른쪽 아래의 단추(교통·내 위치)에 가리지 않아야 할 곳 [[경도, 위도, 그 점 아래로 보여야 할 px(없으면 4)], …](도착지 핀, 대여소의 동그라미와 글자)
  fit(coords, opt = {}) {
    if (!coords || !coords.length) return;
    const b = bboxOf(coords);
    const pad = opt.padding || (opt.keep ? this.clearPad(b, opt.keep) : this.overviewPad());
    const cur = this.map.getPadding();
    if (cur.top || cur.bottom || cur.left || cur.right) this.map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    if (b[2] - b[0] < 1e-5 && b[3] - b[1] < 1e-5) { this.map.easeTo({ center: [b[0], b[1]], zoom: 16, bearing: 0, pitch: 0, padding: pad, duration: 600 }); return; }
    this.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad, bearing: 0, pitch: 0, duration: opt.duration == null ? 700 : opt.duration, maxZoom: 17 });
  },
  // 핀이 단추 뒤에 숨으면 오른쪽이나 아래를 그만큼 더 비운다(v7.3). 둘 가운데 지도가 덜 작아지는 쪽
  clearPad(b, keep) {
    const pad = this.overviewPad(), f = document.querySelector('.fabs'), W = innerWidth, H = innerHeight;
    if (!f || !f.offsetWidth || b[2] - b[0] < 1e-5 && b[3] - b[1] < 1e-5) return pad;
    const r = f.getBoundingClientRect(), sheet = document.getElementById('sheet');
    // 단추 줄은 목록 높이에 맞춰 부드럽게 움직이는 중일 수 있어 자리는 셈으로
    const bottom = W >= 760 || !sheet || !sheet.offsetParent ? r.bottom : H - sheet.offsetHeight - 14, top = bottom - f.offsetHeight, left = r.right - f.offsetWidth;
    const my = lat => Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2)) / RAD, y0 = my(b[1]), y1 = my(b[3]);
    const scale = p => Math.min((W - p.left - p.right) / Math.max(1e-6, b[2] - b[0]), (H - p.top - p.bottom) / Math.max(1e-6, y1 - y0), 512 * 2 ** 17 / 360);
    // 핀은 그 자리 위로 44px, 좌우로 17px
    const hid = p => {
      const s = scale(p), cx = p.left + (W - p.left - p.right) / 2, cy = p.top + (H - p.top - p.bottom) / 2;
      return keep.some(q => { const x = cx + (q[0] - (b[0] + b[2]) / 2) * s, y = cy - (my(q[1]) - (y0 + y1) / 2) * s; return x > left - 17 && x < r.right + 17 && y > top - (q[2] || 4) && y - 44 < bottom; });
    };
    if (!hid(pad)) return pad;
    const more = [{ ...pad, right: W - left + 24 }, { ...pad, bottom: H - top + 12 }].filter(p => W - p.left - p.right > 90 && H - p.top - p.bottom > 90 && !hid(p));
    return more.sort((p, q) => scale(q) - scale(p))[0] || pad;
  },
  overviewPad() {
    const W = innerWidth, H = innerHeight;
    if (W >= 760) return { top: 60, bottom: 60, left: 440, right: 60 };
    const plan = document.getElementById('plan'), sheet = document.getElementById('sheet');
    const topEl = plan && plan.offsetParent ? plan.getBoundingClientRect().bottom : 70;
    const sh = sheet && sheet.offsetParent ? sheet.offsetHeight : H * 0.4;
    let top = topEl + 24, bottom = sh + 24;
    if (top + bottom > H - 120) { const k = (H - 120) / (top + bottom); top *= k; bottom *= k; }
    return { top, bottom, left: 36, right: 36 };
  },

  // 차량(내 위치) 표시
  ensureVeh() {
    if (this.veh) return;
    this.vehEl = h('div', { class: 'veh veh--dot', 'aria-label': '내 위치' }, h('div', { class: 'veh__body', svg: '<svg viewBox="0 0 48 48" width="50" height="50"><path d="M24 3 42 43 24 34 6 43Z" fill="currentColor" stroke="#fff" stroke-width="3.6" stroke-linejoin="round"/></svg>' }));
    this.veh = new maplibregl.Marker({ element: this.vehEl, rotationAlignment: 'map', pitchAlignment: 'viewport' }).setLngLat([0, 0]).addTo(this.map);
  },
  // 새 위치로 부드럽게 이동(애니메이션 프레임에서 보간)
  moveVeh(lonlat, heading, { dur = 900, arrow = false, stale = false } = {}) {
    this.ensureVeh();
    this.vehEl.classList.toggle('veh--dot', !arrow);
    this.vehEl.classList.toggle('veh--stale', !!stale);
    const from = this.vehPos || lonlat;
    const jump = !this.vehPos || hav(from, lonlat) > 400;
    this.anim = { from: jump ? lonlat : from.slice(), to: lonlat, h0: this.vehHdg, h1: heading == null ? this.vehHdg : heading, t0: performance.now(), dur: jump ? 0 : clamp(dur, 150, 1600) };
  },
  hideVeh() { if (this.veh) { this.veh.remove(); this.veh = null; this.vehPos = null; } },

  // 절전 화면(v6.4, 13g): 지도를 그리지 않는다 — 차 표시·카메라를 멈추고, 지도에 넣을 자료는 모아 두었다가 깰 때 마지막 것만 넣는다
  asleep: false, held: null, raf: 0,
  sleep(on) {
    if (this.asleep === !!on) return;
    this.asleep = !!on;
    if (on) { this.held = new Map(); return; }
    const held = this.held;
    this.held = null;
    for (const [id, data] of held) this.setData(id, data);
    this.padDirty = true;
    if (!this.raf) this.raf = requestAnimationFrame(this.loop);
  },
  loop(t) {
    this.raf = 0;
    if (this.asleep) return;
    this.raf = requestAnimationFrame(this.loop);
    const a = this.anim;
    if (!a || !this.veh) return;
    if (!a.done) {
      const k = a.dur ? clamp((t - a.t0) / a.dur, 0, 1) : 1;
      this.vehPos = [a.from[0] + (a.to[0] - a.from[0]) * k, a.from[1] + (a.to[1] - a.from[1]) * k];
      this.vehHdg = lerpAng(a.h0, a.h1, k);
      this.veh.setLngLat(this.vehPos);
      this.veh.setRotation(this.vehHdg);
      if (k >= 1) a.done = true;
    }
    if (!this.follow) return;
    const map = this.map;
    if (this.guideCam) {
      // 바뀐 것이 있을 때만 카메라를 움직인다(가만히 있을 때 화면을 다시 그리지 않아 배터리 절약)
      const zt = this.zoomTarget || 16.5;
      const z = Math.abs(zt - this.zoomNow) < 0.004 ? zt : this.zoomNow + (zt - this.zoomNow) * 0.05;
      const curB = map.getBearing();
      const dB = angDiff(curB, this.headingUp ? this.vehHdg : 0);
      const bearing = Math.abs(dB) < 0.05 ? curB + dB : curB + dB * 0.18;
      const pitch = this.tilt ? (this.pitch3d || 52) : 0;
      const c = map.getCenter();
      const moved = Math.abs(c.lng - this.vehPos[0]) > 2e-7 || Math.abs(c.lat - this.vehPos[1]) > 2e-7;
      if (moved || Math.abs(dB) >= 0.05 || z !== this.zoomNow || Math.abs(map.getPitch() - pitch) > 0.1 || this.padDirty) {
        this.zoomNow = z; this.padDirty = false;
        map.jumpTo({ center: this.vehPos, bearing, pitch, zoom: z, padding: this.pad });
      }
    } else if (!a.homeDone) {
      map.jumpTo({ center: this.vehPos });
      if (a.done) a.homeDone = true;
    }
  },

  // 안내 카메라: 차량을 화면 아래쪽에 두고 진행 방향을 위로
  startGuideCam(pad) {
    this.guideCam = true; this.follow = true; this.pad = pad; this.padDirty = true;
    this.zoomNow = this.map.getZoom();
  },
  stopGuideCam() {
    this.guideCam = false; this.follow = false;
    this.map.easeTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 500 });
  },
};
