// Playwright 용 가짜 네트워크: 벡터 타일·글꼴·검색·경로 응답을 만들어 돌려준다(실제 서버에 접속하지 않음)
const geojsonvt = require('geojson-vt');
const vtpbf = require('vt-pbf');
const F = require('./fixtures');
const G = require('./load')(['01-geo', '00-util']);

const P = F.P;
const line = (coords, props) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: coords } });
const poly = (ring, props) => ({ type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [ring] } });
const pt = (c, props) => ({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: c } });
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];

function buildLayers() {
  const T = [], TN = [];
  const road = (coords, cls, name, extra = {}) => { T.push(line(coords, { class: cls, ...extra })); if (name) TN.push(line(coords, { class: cls, name, 'name:ko': name })); };
  road([P.A, P.B], 'primary', '세종대로');
  road([P.B, P.C], 'primary', '종로');
  road([[P.B[0] - 0.012, P.B[1]], P.B], 'primary', '새문안로');
  road([P.C, P.D, [P.D[0], P.D[1] + 0.006]], 'secondary', '삼일대로');
  road([P.D, P.E, P.F, [P.F[0] + 0.01, P.F[1]]], 'secondary', '율곡로');
  road([[P.F[0], P.F[1] + 0.004], P.F, P.G, [P.G[0], P.G[1] - 0.006]], 'tertiary', '대학로');
  road([[126.955, 37.5605], [127.03, 37.5605]], 'motorway', '도시고속화도로', { oneway: 1 });
  road([[126.955, 37.5598], [127.03, 37.5598]], 'motorway', '도시고속화도로', { oneway: 1 });
  road([[126.982, 37.5605], [126.9862, 37.5652], [126.9862, 37.5719]], 'motorway', '', { ramp: 1 });
  road([P.A, [P.A[0], P.A[1] - 0.004]], 'trunk', '한강대로');
  for (let i = 0; i < 14; i++) {      // 골목길 격자
    const x = 126.970 + i * 0.0025;
    road([[x, 37.5625], [x, 37.5780]], 'minor', i % 3 === 0 ? `${i + 1}번길` : '');
    const y = 37.5625 + i * 0.0012;
    road([[126.968, y], [127.004, y]], i % 4 === 0 ? 'tertiary' : 'minor', i % 4 === 0 ? `${['청계', '을지', '퇴계', '돈화문'][i / 4 | 0] || '동'}로` : '');
  }
  for (const k in F.MANY) { const m = F.MANY[k]; for (let i = 0; i < m.pts.length - 1; i++) if (!(m.hw && m.hw[i])) road([m.pts[i], m.pts[i + 1]], 'tertiary', ''); }
  road([[126.9905, 37.5675], [126.9935, 37.5675]], 'secondary', '', { brunnel: 'bridge' });
  // 걷는 길(v5.2 시험): 세종대로 서쪽 35m 나란한 산책로, 강가 자전거길, 율곡로 계단(도보 경로의 E→E2)
  const W35 = 35 / (111320 * Math.cos(P.A[1] * Math.PI / 180));
  road([[P.A[0] - W35, P.A[1] - 0.001], [P.B[0] - W35, P.B[1]]], 'path', '', { subclass: 'footway' });
  road([[126.955, 37.5588], [127.03, 37.5588]], 'path', '', { subclass: 'cycleway' });
  road([P.E, [P.E[0] + 0.0010, P.E[1]]], 'path', '', { subclass: 'steps' });
  road([[126.975, 37.5745], [126.981, 37.5745]], 'primary', '사직터널', { brunnel: 'tunnel' });
  const water = [poly(rect(126.955, 37.5560, 127.03, 37.5585), { class: 'river' })];
  const park = [poly(rect(126.9915, 37.5760, 126.9980, 37.5800), { class: 'park', name: '창경궁' })];
  const landcover = [poly(rect(126.972, 37.5755, 126.978, 37.5790), { class: 'wood' })];
  const building = [];
  for (let i = 0; i < 40; i++) {
    const x = 126.9705 + (i % 10) * 0.0029, y = 37.5630 + Math.floor(i / 10) * 0.0029;
    building.push(poly(rect(x, y, x + 0.0011, y + 0.0007), { render_height: 20 }));
  }
  const place = [
    pt([126.9790, 37.5700], { class: 'suburb', name: '종로1가', 'name:ko': '종로1가' }),
    pt([126.9925, 37.5705], { class: 'suburb', name: '종로4가', 'name:ko': '종로4가' }),
    pt([126.9850, 37.5640], { class: 'quarter', name: '명동', 'name:ko': '명동' }),
    pt([126.9780, 37.5600], { class: 'city', name: '서울', 'name:ko': '서울', rank: 1 }),
  ];
  const poi = [
    pt([126.9774, 37.5663], { class: 'town_hall', name: '서울시청', rank: 3 }),
    pt([127.0003, 37.5711], { class: 'cafe', name: '대학로 카페', rank: 10 }),
    pt([126.9830, 37.5712], { class: 'bank', name: '종로 은행', rank: 12 }),
  ];
  const water_name = [pt([126.99, 37.5572], { class: 'river', name: '가상강', 'name:ko': '가상강' })];
  const L = { transportation: T, transportation_name: TN, water, park, landcover, building, place, poi, water_name };
  const idx = {};
  for (const k in L) idx[k] = geojsonvt({ type: 'FeatureCollection', features: L[k] }, { maxZoom: 14, indexMaxZoom: 4, tolerance: 2, extent: 4096, buffer: 64 });
  return idx;
}

let IDX = null;
function tile(z, x, y) {
  IDX = IDX || buildLayers();
  const layers = {};
  for (const k in IDX) { const t = IDX[k].getTile(z, x, y); if (t && t.features.length) layers[k] = t; }
  if (!Object.keys(layers).length) return Buffer.alloc(0);
  return Buffer.from(vtpbf.fromGeojsonVt(layers, { version: 2 }));
}

// en: 실제 Photon 이 lang 없이 한국어 브라우저 요청을 받으면 돌려주는 영문 이름·주소(name:en 등)
const EN_SEOUL = { district: 'Jongno-gu', city: 'Seoul', street: 'Daehak-ro' };
const PLACES = [
  { name: '대학로 테스트 목적지', lon: P.G[0], lat: P.G[1], street: '대학로', housenumber: '101', district: '종로구', city: '서울', osm_value: 'theatre', en: { ...EN_SEOUL, name: 'Daehak-ro Test Destination' } },
  { name: '대학로 공원', lon: 127.0010, lat: 37.5780, street: '대학로', district: '종로구', city: '서울', osm_value: 'park', en: { ...EN_SEOUL, name: 'Daehak-ro Park' } },
  { name: '대학로 주차장', lon: 126.9990, lat: 37.5690, street: '대학로', district: '종로구', city: '서울', osm_value: 'parking', en: { ...EN_SEOUL } },
  { name: '라온테마파크 나래리', lon: 128.3000, lat: 36.2000, state: '가상도', city: '나래시', district: '다솜면', osm_value: 'theme_park', en: { name: 'Raon Theme Park: Narae-ri', state: 'Gasang-do', city: 'Narae', district: 'Dasom-myeon' } },
  // OSM 에 이름이 짧게만 있는 아파트(시험용 가상 좌표)
  { name: '누리타운', lon: 126.9900, lat: 37.5600, street: '가온로3가길', district: '가상구', city: '서울', osm_value: 'apartments', en: { name: 'Nuri Town', street: 'Gaon-ro 3ga-gil', district: 'Gasang-gu', city: 'Seoul' } },
  // OSM 에 붙여 쓴 이름으로만 있는 시장(띄어 써서 찾으면 Photon 이 못 찾음)
  { name: '가온포구종합어시장', lon: 126.9952, lat: 37.5548, street: '가온포구로', housenumber: '12', district: '가상구', city: '서울', osm_value: 'marketplace', en: { name: 'Gaon Port Fish Market', street: 'Gaonpogu-ro', district: 'Gasang-gu', city: 'Seoul' } },
];
// 가짜 브이월드(국토교통부) — 시험용 인증키 TESTKEY, 가상 좌표
const VW_ITEMS = [
  { title: '가온2차누리타운', category: '주거시설 > 아파트', address: { road: '서울특별시 가상구 가온로3가길 7', parcel: '서울특별시 가상구 가온동 170', bldnm: '가온2차누리타운', zipcode: '00000' }, point: { x: '126.99010', y: '37.56010' } },
  // 전국에 세 곳뿐인 가게(v6.7): 한 번에 다 받으므로 둘레를 더 찾지 않아야 한다
  ...[['먼들', 128.6, 35.87], ['다솜', 127.02, 37.57], ['라온', 126.99, 37.56]].map(([n, x, y]) => ({ title: `나래서점 ${n}점`, category: '문화시설 > 서점', address: { road: `가상시 ${n}로 1`, parcel: '' }, point: { x: String(x), y: String(y) } })),
  { title: '서울특별시청', category: '공공기관 > 시청', address: { road: '서울특별시 중구 세종대로 110', parcel: '서울특별시 중구 태평로1가 31', bldnm: '서울특별시청', zipcode: '04524' }, point: { x: '126.97790', y: '37.56650' } },
];
// 지점이 많은 가게(v6.7): 가나다순으로 준다(가까운 순이 아님)
const VW_CHAIN = F.CHAIN.map((c, i) => ({ title: c.vw, category: '음식점 > 카페', address: { road: `${c.road} ${i + 1}`, parcel: '' }, point: { x: String(c.lon), y: String(c.lat) } })).sort((a, b) => a.title.localeCompare(b.title, 'ko'));
const VW_FUEL = F.FUEL_VW.map(x => ({ title: x.title, category: x.category, address: { road: x.road, parcel: '' }, point: { x: String(x.x), y: String(x.y) } }));      // 주유소·가스충전소(v6.8)
function vworldAnswer(u) {
  const P = k => u.searchParams.get(k) || '';
  if (P('key') !== 'TESTKEY') return { response: { status: 'ERROR', error: { level: '1', code: 'INCORRECT_KEY', text: '등록되지 않은 인증키입니다.' } } };
  const ok = (result, n) => ({ response: { status: 'OK', record: { total: String(n), current: String(n) }, result } });
  const none = { response: { status: 'NOT_FOUND' } };
  if (P('service') === 'address') return ok([{ zipcode: '03142', type: 'road', text: '서울특별시 종로구 율곡로 57', structure: { level4L: '율곡로', level5: '57' } }, { zipcode: '03142', type: 'parcel', text: '서울특별시 종로구 원서동 1', structure: {} }], 2);
  const norm = s => s.replace(/\s+|아파트/g, '');
  const q = P('query');
  let hits;
  if (P('type') === 'address') {
    const road = P('category') === 'road';
    hits = VW_ITEMS.filter(it => { const a = norm(road ? it.address.road : it.address.parcel); return q.split(/\s+/).filter(Boolean).every(w => a.includes(norm(w).replace(/^서울$/, '서울특별시'))); });
    hits = hits.map(it => ({ id: it.title, address: { ...it.address, category: road ? 'road' : 'parcel' }, point: it.point }));
  } else {
    // 띄어 쓴 낱말이 모두 이름에 들어 있어야 찾는다(붙여 쓴 '가온누리타운2차'는 못 찾음)
    hits = [...VW_ITEMS, ...VW_CHAIN, ...VW_FUEL].filter(it => q.split(/\s+/).filter(Boolean).every(w => norm(it.title).includes(norm(w))));
    hits = hits.map(it => ({ id: it.title, title: it.title, category: it.category, address: { road: it.address.road, parcel: it.address.parcel }, point: it.point }));
  }
  // 진짜 서버처럼: 거리를 보지 않고, 네모(bbox)가 있으면 그 안에서만, size 만큼만 주고 전체 수(total)를 알려 준다
  const b = P('bbox') ? P('bbox').split(',').map(Number) : null;
  if (b) hits = hits.filter(it => +it.point.x >= b[0] && +it.point.x <= b[2] && +it.point.y >= b[1] && +it.point.y <= b[3]);
  const cut = hits.slice(0, +P('size') || 10);
  return hits.length ? { response: { status: 'OK', record: { total: String(hits.length), current: String(cut.length) }, page: { total: String(Math.ceil(hits.length / cut.length)), current: '1', size: P('size') || '10' }, result: { crs: 'EPSG:4326', type: P('type'), items: cut } } } : none;
}
// Photon 흉내: lang=default 면 현지(한국어) 이름, 아니면 영어. 검색어는 어느 언어 이름과도 맞춘다
function photonHits(q, lang) {
  const hits = PLACES.filter(p => p.name.includes(q) || (q.includes('대학로') && p.name.includes('대학로')) || (p.en && p.en.name && p.en.name.includes(q)));
  return hits.map(({ en, ...p }) => (lang === 'default' ? p : { ...p, ...en }));
}
// 지점이 많은 가게(v6.7): 진짜 Photon 처럼 11.3km 안은 같은 거리로 보고(그 안의 차례는 뒤죽박죽) 그 밖은 멀수록 뒤로
const OSM_CHAIN = [...F.CHAIN.filter(c => c.osm).map(c => ({ name: c.osm, lon: c.lon + 0.0002, lat: c.lat, city: c.road.split(' ')[0].replace('특별시', ''), street: c.road.split(' ').pop() })), { name: '가온커피', lon: F.CHAIN_NEW.lon, lat: F.CHAIN_NEW.lat, city: '서울', street: '새길' }]
  .map((c, i) => ({ ...c, osm_key: 'amenity', osm_value: 'cafe', mix: (i * 7919) % 101 }));
function photonFind(u) {
  const P = k => u.searchParams.get(k), q = P('q') || '', at = P('lat') ? [+P('lon'), +P('lat')] : null;
  const [w, s, e, n] = (P('bbox') || '-180,-90,180,90').split(',').map(Number), inBox = p => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n;
  const far = p => (at ? Math.max(0, Math.floor(G.hav(at, [p.lon, p.lat]) / 11300)) : 0);
  let hits = photonHits(q, P('lang'));
  if (q && '가온커피'.startsWith(q)) hits = [...hits, ...OSM_CHAIN.slice().sort((a, b) => far(a) - far(b) || a.mix - b.mix)];
  hits = hits.filter(inBox);
  // 네모 안에 하나도 없으면 진짜 서버는 비슷한 이름이라도 준다(철자를 하나 틀린 것으로 보고) — 걸러야 할 답
  if (!hits.length && w > 124.4 && q.length >= 4) hits = PLACES.filter(p => inBox(p) && p.name.slice(0, 2) === q.slice(0, 2)).map(({ en, ...p }) => p);
  return hits.slice(0, Math.min(50, +P('limit') || 15));
}

// 가짜 Valhalla: 가짜 길(F.manyTrips) 가운데 실제 서버처럼 고른다
//  · 도보·운전 쉬운 길(maneuver_penalty)은 예전처럼 정해진 길
//  · 지나는 점(through)이 있으면 그 점들을 가장 가깝게 지나는 길 하나
//  · 그 밖에는 조건(유료도로·고속도로 빼기)에 맞는 길을 시간(최단거리면 거리) 순으로, 대안(alternates)만큼 더
let TRIPS = null;
function valhallaAnswer(req, log, opt = {}) {
  // 자전거(v6.3)는 두 곳을 ㄱ자로 잇는 길. opt.bike 면 도보도 그렇게(대여소까지·대여소에서 걷는 길이 요청한 두 곳을 잇게)
  if (req.costing === 'bicycle') return F.cornerResponse(req, ((req.costing_options || {}).bicycle || {}).cycling_speed || 16);
  // opt.longWalk(v7.4): 500m 넘게 떨어진 두 곳은 북쪽으로 크게 돌아가는 걷는 길(곧은 거리의 2.4배쯤)
  if (req.costing === 'pedestrian' && opt.longWalk) { const [a, b] = req.locations; if (G.hav([a.lon, a.lat], [b.lon, b.lat]) > 500) return F.cornerResponse({ ...req, locations: [a, { lat: (a.lat + b.lat) / 2 + 0.006, lon: (a.lon + b.lon) / 2 }, b] }, 4.5); }
  if (req.costing === 'pedestrian') return opt.bike ? F.cornerResponse(req, 4.5) : F.walkResponse();
  const auto = (req.costing_options && req.costing_options.auto) || {};
  if (auto.maneuver_penalty) return F.easyResponse();
  TRIPS = TRIPS || F.manyTrips();
  const thr = req.locations.filter(l => l.type === 'through');
  if (thr.length && opt.gate) return F.gateAnswer(thr, log);   // 지도에 막힌 길(v6.1) 시험
  if (thr.length) {
    // 길 종류(search_filter.min_road_class): trunk 이상이면 고속도로 구간(진입로 빼고)만, 그 밖은 모든 길을 큰길로 본다.
    // search_cutoff(m) 안에 그런 길이 없으면 Valhalla 처럼 171(No suitable edges near location)
    const big = l => ['motorway', 'trunk'].includes((l.search_filter || {}).min_road_class);
    const dist = (o, l) => (big(l) ? Math.min(Infinity, ...o.hwSegs.map(s => G.nearestOnLine(s, [l.lon, l.lat]).d)) : G.nearestOnLine(o.coords, [l.lon, l.lat]).d);
    const cand = TRIPS.filter(o => thr.every(l => dist(o, l) <= (l.search_cutoff || 35000)));
    if (!cand.length) { log.push('valhalla-through no-edges'); return { noEdges: true }; }
    const far = o => Math.max(...thr.map(l => dist(o, l)));
    const best = cand.slice().sort((a, b) => far(a) - far(b))[0];
    log.push('valhalla-through ' + thr.length + ' far=' + Math.round(far(best)) + ' ' + best.key);
    return { trip: best.trip, alternates: [] };
  }
  let c = TRIPS.filter(o => !o.thruOnly && !o.easyOnly);
  if (auto.use_tolls === 0) c = c.filter(o => !o.toll);
  if (auto.use_highways === 0) c = c.filter(o => !o.hw);
  const cost = auto.shortest ? o => o.len : o => o.time;
  c.sort((a, b) => cost(a) - cost(b));
  if (!c.length) return null;
  const alt = c.slice(1, 1 + (req.alternates || 0));
  log.push('valhalla-pick ' + [c[0], ...alt].map(o => o.key).join(','));
  return { trip: c[0].trip, alternates: alt.map(o => ({ trip: o.trip })) };
}

// 가짜 실시간 교통 타일(v4.8): 256×256 투명 PNG 에 초록·노랑·빨강 줄(국가교통정보센터 타일과 같은 꼴·색)
const zlib = require('zlib');
const crc32 = zlib.crc32 || (buf => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; });
function trafficPng() {
  const W = 256, H = 256, row = W * 4 + 1, raw = Buffer.alloc(row * H);
  const dot = (x, y, c) => { const o = y * row + 1 + x * 4; raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = 255; };
  const G = [53, 176, 0], Y = [252, 198, 0], R = [222, 0, 0];
  for (let x = 0; x < W; x++) for (let k = 0; k < 4; k++) { dot(x, 60 + k, G); dot(x, 124 + k, Y); dot(x, 188 + k, R); }
  for (let y = 0; y < H; y++) for (let k = 0; k < 4; k++) { dot(96 + k, y, G); dot(160 + k, y, R); }
  const chunk = (type, data) => { const len = Buffer.alloc(4), crc = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const TRAFFIC_PNG = trafficPng();

async function install(context, opt = {}) {
  const log = opt.log || [];
  // 실시간 교통 타일: 요청 주소는 log.traffic 에(경로·검색 기록과 섞지 않게), log.trafficMode.fail 이면 503
  log.traffic = log.traffic || [];
  log.trafficMode = log.trafficMode || { fail: false };
  // 경로 위 교통(v4.9) WFS: 물은 선(DWITHIN 의 LINESTRING, 메르카토르)을 따라 같은 방향 구간(100m 씩, 오른쪽 5m)과 반대 방향 구간
  // (왼쪽 5m, 늘 정체)을 돌려준다 — 앱은 반대 방향을 내 길로 보면 안 된다. 같은 방향 구간의 색(log.trafficMode.wfs):
  //   'empty'(기본 — 자료 없음, 다른 시험의 도착 시간이 그대로) · 'ok'(자리(메르카토르 x+y 500 단위)마다 원활·서행·정체가 번갈아) ·
  //   'zone'(log.trafficMode.zone {lat:[,], lon:[,]}(여럿이면 배열) 안은 정체, 밖은 원활 — 한 길만 막히게) · 'fail'(503) · 'xml'(늘 오류 글) ·
  //   'flaky'(같은 물음의 첫 번은 오류 글 — 실제 센터가 가끔 HTTP 200 으로 돌려주는 ows:ExceptionReport, 그다음은 'ok')
  // 도로 등급 road_rank 는 log.trafficMode.rank(기본 '104'). 물은 주소는 log.wfs 에.
  // 구간 통과 속도(v5.0): HIGHWAY_TEST·NATIONAL_TEST 를 구간 번호(LINK_ID IN)로 물으면 색에 맞는 속도(고속국도 95·70·20, 일반국도
  // 65·38·17 km/h — log.trafficMode.spd 'odd' 면 색과 어긋나는 속도, 'fail' 이면 503). 물은 주소는 log.wfsSpd 에
  log.wfs = log.wfs || [];
  log.wfsSpd = log.wfsSpd || [];
  const wfsSeen = new Set();
  const WFS_EXC = '<?xml version="1.0" encoding="UTF-8"?><ows:ExceptionReport version="1.1.0" xmlns:ows="http://www.opengis.net/ows"><ows:Exception exceptionCode="NoApplicableCode"><ows:ExceptionText>java.io.IOExceptionERROR: Operation on two GEOMETRIES with different SRIDs</ows:ExceptionText></ows:Exception></ows:ExceptionReport>';
  const R = 6378137, toLL = (x, y) => [x / R * 180 / Math.PI, (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI];
  // 같은 방향 구간의 색(1 원활·2 서행·3 정체) — 구간 번호에서도 다시 구한다(속도 물음)
  const lvlAt = (mx, my) => {
    const mode = log.trafficMode.wfs || 'empty';
    if (mode === 'zone') {
      const zs = [].concat(log.trafficMode.zone || []), [lon, lat] = toLL(mx, my);
      return zs.some(z => lat >= z.lat[0] && lat <= z.lat[1] && lon >= z.lon[0] && lon <= z.lon[1]) ? 3 : 1;
    }
    return Math.floor(Math.abs(mx + my) / 500) % 3 + 1;
  };
  const SPD = { 'ntic:HIGHWAY_TEST': [0, 95, 70, 20], 'ntic:NATIONAL_TEST': [0, 65, 38, 17] };
  await context.route(/^https:\/\/its\.go\.kr:9443\/geoserver\/wfs\?/, r => {
    const u = new URL(r.request().url());
    const H = { 'access-control-allow-origin': '*', 'content-type': 'application/json;charset=UTF-8' };
    const ty = u.searchParams.get('typeName') || '', q = u.searchParams.get('CQL_FILTER') || '';
    if (SPD[ty]) {
      log.wfsSpd.push(u.toString());
      if (log.trafficMode.spd === 'fail') return r.fulfill({ status: 503, headers: H, body: '{}' });
      const feats = [];
      for (const [, id] of q.matchAll(/'([^']+)'/g)) {
        const m = id.match(/^([fr])(-?\d+)_(-?\d+)$/);
        if (!m) continue;
        let lvl = m[1] === 'r' ? 3 : lvlAt(+m[2], +m[3]);
        if (log.trafficMode.spd === 'odd') lvl = 4 - lvl;      // 원활 ↔ 정체: 색과 어긋남
        feats.push({ type: 'Feature', id: 'sp.' + id, geometry: null, properties: { LINK_ID: id, PASNG_SPED: SPD[ty][lvl] } });
      }
      return r.fulfill({ status: 200, headers: H, body: JSON.stringify({ type: 'FeatureCollection', features: feats, totalFeatures: feats.length }) });
    }
    log.wfs.push(u.toString());
    const mode = log.trafficMode.wfs || 'empty';
    if (mode === 'fail') return r.fulfill({ status: 503, headers: H, body: '{}' });
    if (mode === 'xml' || (mode === 'flaky' && !wfsSeen.has(q))) {
      wfsSeen.add(q);
      return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/xml' }, body: WFS_EXC });
    }
    const m = q.match(/LINESTRING\(([^)]*)\)/);
    const pts = m ? m[1].split(',').map(t => t.trim().split(/\s+/).map(Number)) : [];
    const feats = [], rank = log.trafficMode.rank || '104';
    if (mode !== 'empty') for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], L = Math.hypot(bx - ax, by - ay);
      if (!L) continue;
      // 긴 선분은 100m 씩 나눠 색을 자리마다
      const n = Math.max(1, Math.ceil(L / 100));
      for (let k = 0; k < n; k++) {
        const x0 = ax + (bx - ax) * k / n, y0 = ay + (by - ay) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, y1 = ay + (by - ay) * (k + 1) / n;
        const nx = (y1 - y0) / Math.hypot(x1 - x0, y1 - y0), ny = -(x1 - x0) / Math.hypot(x1 - x0, y1 - y0);   // 진행 방향 오른쪽
        const off = 5, mx = Math.round((x0 + x1) / 2), my = Math.round((y0 + y1) / 2);
        const col = ['', '35B000', 'FCC600', 'DE0000'][lvlAt(mx, my)];
        const id = mx + '_' + my;
        feats.push({ type: 'Feature', id: 'vi.' + id, geometry: { type: 'MultiLineString', coordinates: [[[x0 + nx * off, y0 + ny * off], [x1 + nx * off, y1 + ny * off]]] }, properties: { link_id: 'f' + id, road_rank: rank, inner_stroke: col } });
        feats.push({ type: 'Feature', id: 'vi.r' + id, geometry: { type: 'MultiLineString', coordinates: [[[x1 - nx * off, y1 - ny * off], [x0 - nx * off, y0 - ny * off]]] }, properties: { link_id: 'r' + id, road_rank: rank, inner_stroke: 'DE0000' } });
      }
    }
    r.fulfill({ status: 200, headers: H, body: JSON.stringify({ type: 'FeatureCollection', features: feats, totalFeatures: feats.length }) });
  });
  await context.route(/^https:\/\/its\.go\.kr:9443\/geoserver\//, r => {
    if (r.request().url().includes('/geoserver/wfs?')) return r.fallback();   // WFS 는 위 처리기로(나중에 단 것이 먼저 받는다)
    log.traffic.push(r.request().url());
    if (log.trafficMode.fail) return r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'down' });
    r.fulfill({ status: 200, headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*', 'cache-control': 'max-age=60, must-revalidate' }, body: TRAFFIC_PNG });
  });
  await context.route(/tiles\.openfreemap\.org\/planet(\?|$)/, r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14, attribution: '' }) }));
  await context.route(/tiles\.openfreemap\.org\/planet\/test\/(\d+)\/(\d+)\/(\d+)\.pbf/, r => {
    const m = r.request().url().match(/(\d+)\/(\d+)\/(\d+)\.pbf/);
    const buf = tile(+m[1], +m[2], +m[3]);
    if (!buf.length) return r.fulfill({ status: 204, body: '' });
    return r.fulfill({ contentType: 'application/x-protobuf', body: buf });
  });
  await context.route(/tiles\.openfreemap\.org\/fonts\//, r => r.fulfill({ contentType: 'application/x-protobuf', body: Buffer.alloc(0) }));
  await context.route(/cdn\.jsdelivr\.net/, r => r.fulfill({ contentType: 'text/css', body: '' }));
  await context.route(/photon\.komoot\.io\/api/, r => {
    log.push('photon ' + decodeURIComponent(r.request().url()));
    const u = new URL(r.request().url());
    if (log.photonDown || (log.nearDown && u.searchParams.get('zoom'))) return r.abort();
    const hits = photonFind(u);
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ type: 'FeatureCollection', features: hits.map(p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { ...p, osm_key: 'amenity' } })) }) });
  });
  // 가까운 편의점(v6.4)은 지어낸 가게들. 진짜 서버처럼 radius(km) 안에서 가까운 순. 주소 찾기(그 밖의 /reverse)는 빈 답
  await context.route(/photon\.komoot\.io\/reverse/, r => {
    const u = new URL(r.request().url()), q = k => u.searchParams.get(k), store = q('osm_tag') === 'shop:convenience';
    if (q('osm_tag') === 'amenity:fuel') {      // 주유소·가스충전소(v6.8): 이름이 없는 곳은 진짜 서버처럼 name 이 없다
      log.push(`fuel ${q('lat')},${q('lon')} r=${q('radius')} n=${q('limit')}`);
      if (log.fuelDown || log.photonDown) return r.abort();
      const at = [+q('lon'), +q('lat')], L = F.FUEL_OSM.filter(x => G.hav(at, [x.lon, x.lat]) <= +q('radius') * 1000).sort((a, b) => G.hav(at, [a.lon, a.lat]) - G.hav(at, [b.lon, b.lat]));
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ type: 'FeatureCollection', features: L.map(x => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x.lon, x.lat] }, properties: { ...(x.name ? { name: x.name } : {}), osm_key: 'amenity', osm_value: 'fuel', type: 'house', street: x.street, city: '서울' } })) }) });
    }
    if (store) log.push(`stores ${q('lat')},${q('lon')} r=${q('radius')} n=${q('limit')}`);
    if (store && (log.storesDown || log.photonDown)) return r.abort();
    const at = [+q('lon'), +q('lat')], L = !store ? [] : F.STORES.map(x => ({ ...x, d: G.hav(at, [x.lon, x.lat]) })).filter(x => x.d <= +q('radius') * 1000).sort((a, b) => a.d - b.d).slice(0, +q('limit'));
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ type: 'FeatureCollection', features: L.map(x => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x.lon, x.lat] }, properties: { name: x.name, osm_key: 'shop', osm_value: 'convenience', type: 'house', city: '서울', district: '가상구', street: '가온로', housenumber: '7' } })) }) });
  });
  await context.route(/nominatim\.openstreetmap\.org\/search/, r => {
    log.push('nominatim ' + decodeURIComponent(r.request().url()));
    const q = new URL(r.request().url()).searchParams.get('q') || '';
    if (q === '[amenity=fuel]') return log.fuelDown ? r.abort() : r.fulfill({ contentType: 'application/json', body: '[]' });      // 주유소(v6.8)
    if (q === '[shop=convenience]') {      // 종류로 찾기(v6.4 편의점 — Photon 이 되지 않을 때): 네모 안의 지어낸 가게
      if (log.storesDown) return r.abort();
      const [x0, y0, x1, y1] = new URL(r.request().url()).searchParams.get('viewbox').split(',').map(Number);
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify(F.STORES.filter(x => x.lon > x0 && x.lon < x1 && x.lat > y0 && x.lat < y1).map(x => ({ lat: String(x.lat), lon: String(x.lon), name: x.name, category: 'shop', type: 'convenience', addresstype: 'shop', address: { city: '서울', borough: '가상구', road: '가온로', house_number: '7' } }))) });
    }
    if (q === '가온커피') {      // 지점이 많은 가게(v6.7 — Photon 이 되지 않을 때): bounded 면 네모 안에서만, 아니면 전국에서
      const P = new URL(r.request().url()).searchParams, [x0, y0, x1, y1] = P.get('viewbox').split(',').map(Number), only = P.get('bounded') === '1';
      const L = OSM_CHAIN.filter(p => !only || (p.lon > x0 && p.lon < x1 && p.lat > y0 && p.lat < y1)).sort((a, b) => a.mix - b.mix).slice(0, +P.get('limit'));
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify(L.map(p => ({ lat: String(p.lat), lon: String(p.lon), name: p.name, category: 'amenity', type: 'cafe', addresstype: 'amenity', address: { city: p.city, road: p.street } }))) });
    }
    // OSM 에 건물 번호는 없고 길만 있는 경우
    const street = /가온로3가길$/.test(q) ? [{ lat: '37.56050', lon: '126.98950', name: '가온로3가길', display_name: '가온로3가길, 가온동, 가상구, 서울, 대한민국', category: 'highway', type: 'residential', addresstype: 'road', address: { road: '가온로3가길', quarter: '가온동', borough: '가상구', city: '서울', country: '대한민국' } }] : [];
    r.fulfill({ contentType: 'application/json', body: JSON.stringify(street) });
  });
  await context.route(/api\.vworld\.kr\/req\//, r => {
    const u = new URL(r.request().url());
    log.push('vworld ' + decodeURIComponent(r.request().url()));
    const cb = u.searchParams.get('callback');
    r.fulfill({ contentType: 'application/javascript', body: `${cb}(${JSON.stringify(vworldAnswer(u))});` });
  });
  await context.route(/nominatim\.openstreetmap\.org\/reverse/, r => {
    const u = new URL(r.request().url());
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ lat: u.searchParams.get('lat'), lon: u.searchParams.get('lon'), name: '', display_name: '57, 율곡로, 종로구, 서울, 03142, 대한민국', type: 'house', address: { house_number: '57', road: '율곡로', borough: '종로구', city: '서울', postcode: '03142', country: '대한민국' } }) });
  });
  await context.route(/valhalla1\.openstreetmap\.de\/route/, r => {
    const req = JSON.parse(new URL(r.request().url()).searchParams.get('json'));
    log.push('valhalla ' + JSON.stringify(req.costing_options) + ' locs=' + req.locations.length + (req.locations[0].heading != null ? ' heading=' + req.locations[0].heading : '') + ' alt=' + (req.alternates || 0));
    if (opt.valhallaDown) return r.fulfill({ status: 503, body: 'down' });
    // 공개 서버(FOSSGIS)처럼 한 요청에 지점 10곳까지 — 넘으면 400 ‘150 Exceeded max locations: 10’(v5.8: 실제 서버로 확인한 한도)
    if (req.locations.length > 10) {
      log.push('valhalla-too-many ' + req.locations.length);
      return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error_code: 150, error: 'Exceeded max locations: 10', status_code: 400, status: 'Bad Request' }) });
    }
    log.push('valhalla-costing ' + req.costing);
    if (req.turn_lanes) log.push('valhalla-turn_lanes');
    // 가지 않은 길 빼기(v5.4): 빼는 점을 적어 두고, opt.excludeFail 이면 실제 서버가 지금 있는 길을 뺐을 때처럼 442
    if (req.exclude_locations) {
      log.push('valhalla-exclude ' + JSON.stringify(req.exclude_locations));
      if (opt.excludeFail) return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error_code: 442, error: 'No path could be found for input', status_code: 400, status: 'Bad Request' }) });
    }
    let res = valhallaAnswer(req, log, opt);
    // 차선 안내(v5.3) 시험: opt.lanes 면 좌회전(15)·우회전(10)마다 차로를 붙여 돌려준다(캐시된 가짜 길은 건드리지 않게 복사)
    if (opt.lanes && req.turn_lanes && res && res.trip) {
      res = JSON.parse(JSON.stringify(res));
      const add = t => t && t.legs.forEach(l => l.maneuvers.forEach(m => {
        if (m.type === 15) m.lanes = [{ directions: 264, active: 8 }, { directions: 8, active: 8 }, { directions: 2 }, { directions: 2 }, { directions: 66 }];
        if (m.type === 10) m.lanes = [{ directions: 8 }, { directions: 2 }, { directions: 2 }, { directions: 66, valid: 64 }, { directions: 64, active: 64 }];
      }));
      add(res.trip); (res.alternates || []).forEach(a => add(a.trip));
    }
    if (res && res.noEdges) return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error_code: 171, error: 'No suitable edges near location', status_code: 400, status: 'Bad Request' }) });
    if (!res) return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error_code: 442, error: 'No path could be found for input', status_code: 400, status: 'Bad Request' }) });
    r.fulfill({ contentType: 'application/json', body: JSON.stringify(res) });
  });
  // ODsay 대중교통(v3.9): 시험 키(opt.odsayKey, 기본 'TEST/key+=')면 가상 길 3가지, 아니면 키 오류. 700m 안이면 -98
  await context.route(/api\.odsay\.com\/v1\/api\/searchPubTransPathT/, r => {
    const u = new URL(r.request().url());
    const q = k => u.searchParams.get(k);
    log.push('odsay ' + ['SX', 'SY', 'EX', 'EY'].map(q).join(',') + ' key=' + q('apiKey'));
    // 먼 길(v4.7, 40km 넘게): 도시간 길(열차·고속·시외버스 구간만). 그 역·터미널까지·에서 묻는 길은 도시내 길(‘찾지 못함’으로 정한 곳은 -99)
    const [sx, sy, ex, ey] = ['SX', 'SY', 'EX', 'EY'].map(k => +q(k)), dd = G.hav([sx, sy], [ex, ey]), link = F.interStation(ex, ey) || F.interStation(sx, sy);
    const body = q('apiKey') !== (opt.odsayKey || 'TEST/key+=') ? { error: [{ code: '500', message: '[ApiKeyAuthFailed] ApiKey authentication failed.' }] }
      : dd < 700 ? { error: { code: '-98', msg: '출, 도착지가 700m이내입니다.' } }
      : link && link.fail ? { error: { code: '-99', msg: '검색결과가 없습니다.' } }
      : link ? F.odsayCityPaths(sx, sy, ex, ey)
      : opt.odsay ? opt.odsay()          // 다른 가상 길(v7.4)
      : dd > 40000 && opt.odsayInter !== false ? F.odsayInterPaths(sx, sy, ex, ey)
      : F.odsayPaths();
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  // ODsay 지하철 시간표(v4.2): 반경 검색·역 시간표(시험 키만). opt.odsayOldTt === false 면 예전 형식 시간표가 오류 → 새 형식으로
  // ODsay 열차·고속·시외버스 시간표(v4.6)
  await context.route(/api\.odsay\.com\/v1\/api\/(trainServiceTime|searchInterBusSchedule)/, r => {
    const u = new URL(r.request().url()), q = k => u.searchParams.get(k), api = u.pathname.split('/').pop();
    log.push(`odsay-${api} ${q('startStationID')}-${q('endStationID')}` + (api === 'searchInterBusSchedule' ? ` c=${q('stationClass')}` : ''));
    const body = q('apiKey') !== (opt.odsayKey || 'TEST/key+=') ? { error: [{ code: '500', message: '[ApiKeyAuthFailed] ApiKey authentication failed.' }] }
      : api === 'trainServiceTime' ? F.odsayTrainTimes(+q('startStationID'), +q('endStationID'))
      : F.odsayBusTimes(+q('startStationID'), +q('endStationID'), +q('stationClass'));
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  await context.route(/api\.odsay\.com\/v1\/api\/(pointSearch|subwayTimeTable|searchSubwaySchedule)/, r => {
    const u = new URL(r.request().url()), q = k => u.searchParams.get(k), api = u.pathname.split('/').pop();
    log.push(`odsay-${api} ` + (api === 'pointSearch' ? `${q('x')},${q('y')} r=${q('radius')} c=${q('stationClass')}` : `id=${q('stationID')} exp=${q('showExpressTime')}`));
    // 기차역·터미널(v4.5, stationClass 3:4:6): 가상의 역·터미널. opt.odsayBigRadius === false 면 20km 반경을 거절(-8) → 8km 로 다시
    const hubs = api === 'pointSearch' && /3/.test(q('stationClass') || '');
    const body = q('apiKey') !== (opt.odsayKey || 'TEST/key+=') ? { error: [{ code: '500', message: '[ApiKeyAuthFailed] ApiKey authentication failed.' }] }
      : hubs && opt.odsayBigRadius === false && +q('radius') > 10000 ? { error: [{ code: '-8', message: '필수 입력값 형식 및 범위 오류' }] }
      : hubs ? F.odsayHubs(+q('x'), +q('y'))
      : api === 'pointSearch' ? F.odsayPoint()
      : api === 'subwayTimeTable' && opt.odsayOldTt === false ? { error: [{ code: '-8', message: '필수 입력값 형식 및 범위 오류' }] }
      : F.odsayTimetable(+q('stationID'), api === 'searchSubwaySchedule');
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  // 경로 위 터널(v5.5): trace_attributes(POST, 글로 보낸 JSON). opt.tunnels = [[시작m, 끝m, 이름], …](보낸 모양 처음부터의 거리)면
  // 그 구간을 터널 토막으로, 나머지는 보통 길. opt.traceFail 이면 444(길 맞추기 실패)
  await context.route(/valhalla1\.openstreetmap\.de\/trace_attributes/, r => {
    const req = r.request();
    let body = {};
    try { body = JSON.parse(req.postData() || '{}'); } catch (e) { /* 아래에서 빈 응답 */ }
    log.push(`trace_attributes ${req.method()} ${req.headers()['content-type'] || ''} ${body.shape_match || ''} ${((body.filters && body.filters.attributes) || []).join(',')}`);
    if (opt.traceFail) return r.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error_code: 444, error: 'Map Match algorithm failed to find path', status_code: 400 }) });
    // 터널 경계마다 점을 끼워 넣은 모양을 돌려준다(진짜 서버도 길 토막 끝마다 점이 있다 — 앱은 그 점을 경로 위에 투영)
    const pts = G.decodePolyline(body.encoded_polyline || '', 6), cum = G.cumDist(pts);
    const cuts = [];
    for (const [a, b, name] of opt.tunnels || []) cuts.push({ m: a, open: name || '가온로' }, { m: b });
    const shp = [];
    let ci = 0;
    const idx = [];
    for (let i = 0; i < pts.length; i++) {
      while (ci < cuts.length && i > 0 && cuts[ci].m <= cum[i]) {
        const c = cuts[ci++], f = (c.m - cum[i - 1]) / Math.max(1e-9, cum[i] - cum[i - 1]);
        shp.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
        idx.push({ k: shp.length - 1, open: c.open });
      }
      shp.push(pts[i]);
    }
    // 경계 사이 토막: 여는 경계 뒤는 터널, 닫는 경계 뒤는 보통 길
    const out = [];
    let k = 0, inside = null;
    for (const c of idx) {
      if (c.k > k) out.push({ begin_shape_index: k, end_shape_index: c.k, tunnel: !!inside, names: inside ? [inside] : ['보통길'] });
      inside = c.open || null;
      k = c.k;
    }
    if (k < shp.length - 1) out.push({ begin_shape_index: k, end_shape_index: shp.length - 1, tunnel: !!inside, names: [] });
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ units: 'kilometers', shape: G.encodePolyline(shp, 6), edges: out }) });
  });
  // 자전거 대여소(v6.3). log.docks 를 바꾸면 남은 자전거 수가 바뀐다
  //  · 공공데이터포털: 맞는 키(opt.bikeKey, 기본 'TEST/bike+key==')면 쪽을 나눠, 한 쪽에 많아야 opt.bikeCap(기본 1000)줄. 아니면 실제 서버처럼 403 과 까닭
  //  · CityBikes: 도시마다. 시각은 opt.cbAge(기본 7일 — 실제 서울처럼 오래됨) 전. 실제 서버처럼 시각 끝에 +00:00Z
  log.docks = F.DOCKS.map(x => ({ ...x }));
  const now = () => opt.now || Date.now();
  await context.route(/apis\.data\.go\.kr\/B551982\/pbdo_v3\/inf_101_00010002_v3/, r => {
    const u = new URL(r.request().url()), q = k => u.searchParams.get(k), H = { 'access-control-allow-origin': '*' };
    log.push(`bike-open ${q('lcgvmnInstCd')} page=${q('pageNo')} rows=${q('numOfRows')} type=${q('type')} raw=${u.search.match(/serviceKey=([^&]*)/)[1]}`);
    if (opt.bikeDown || log.bikeDown) return r.abort();
    if (q('serviceKey') !== (opt.bikeKey || 'TEST/bike+key==')) return r.fulfill({ status: 403, contentType: 'application/json', headers: H, body: JSON.stringify({ OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnAuthMsg: '등록되지 않은 서비스키', returnReasonCode: '30' } } }) });
    const all = q('lcgvmnInstCd') === '1100000000' ? log.docks : [], rows = Math.min(+q('numOfRows') || 10, opt.bikeCap || 1000), p = +q('pageNo') || 1;
    const item = all.slice((p - 1) * rows, p * rows).map(x => ({ lcgvmnInstCd: '1100000000', lcgvmnInstNm: '서울특별시', rntstnId: x.id, rntstnNm: x.name, lat: String(x.lat), lot: String(x.lon), bcyclTpkctNocs: String(x.n) }));
    r.fulfill({ contentType: 'application/json', headers: H, body: JSON.stringify({ header: { resultCode: 'K0', resultMsg: 'NORMAL SERVICE.' }, body: { item, numOfRows: String(rows), pageNo: String(p), totalCount: String(all.length) } }) });
  });
  // 휴대폰 충전하는 곳(v6.4): 키는 자전거와 같다. opt.powerNo = ['pub'|'rail'] 활용신청하지 않은 자료, opt.powerCap 한 번에 주는 줄 수, log.powerDown 서버에 닿지 않음
  const PH = { 'access-control-allow-origin': '*' }, pageOf = (all, p, n) => all.slice((p - 1) * n, p * n), okKey = k => k === (opt.bikeKey || 'TEST/bike+key==');
  const noPower = k => (opt.powerNo || []).includes(k);
  await context.route(/api\.data\.go\.kr\/openapi\/tn_pubr_public_electr_whlchairhgh_spdchrgr_api/, r => {
    const u = new URL(r.request().url()), q = k => u.searchParams.get(k), n = Math.min(+q('numOfRows') || 100, opt.powerCap || 1000), p = +q('pageNo') || 1;
    log.push(`power-pub page=${p} rows=${q('numOfRows')} type=${q('type')} raw=${u.search.match(/serviceKey=([^&]*)/)[1]}`);
    if (log.powerDown) return r.abort();
    if (!okKey(q('serviceKey')) || noPower('pub')) return r.fulfill({ status: 403, contentType: 'application/json', headers: PH, body: JSON.stringify({ OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE ERROR', returnAuthMsg: noPower('pub') ? 'SERVICE_ACCESS_DENIED_ERROR' : 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnReasonCode: noPower('pub') ? '20' : '30' } } }) });
    r.fulfill({ contentType: 'application/json', headers: PH, body: JSON.stringify({ response: { header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE', type: 'json' }, body: { items: pageOf(F.CHARGE_PUB, p, n), totalCount: String(F.CHARGE_PUB.length), numOfRows: String(n), pageNo: String(p) } } }) });
  });
  await context.route(/infuser\.odcloud\.kr\/oas\/docs/, r => {
    log.push('power-docs');
    if (log.powerDown || opt.docsDown) return r.abort();
    const get = d => ({ get: { summary: `국토교통부_철도역 충전설비_${d}` } });
    r.fulfill({ contentType: 'application/json', headers: PH, body: JSON.stringify({ paths: { '/15151819/v1/uddi:old': get('20250923'), '/15151819/v1/uddi:new': get('20271102'), '/15151819/v1/uddi:mid': get('20261113') } }) });
  });
  await context.route(/api\.odcloud\.kr\/api\//, r => {
    const u = new URL(r.request().url()), q = k => u.searchParams.get(k), n = Math.min(+q('perPage') || 10, opt.powerCap || 1000), p = +q('page') || 1;
    log.push(`power-rail ${u.pathname.replace('/api/15151819/v1/uddi:', '')} page=${p} rows=${q('perPage')}`);
    if (log.powerDown) return r.abort();
    if (!okKey(q('serviceKey')) || noPower('rail')) return r.fulfill({ status: 401, contentType: 'application/json', headers: PH, body: JSON.stringify(noPower('rail') ? { code: -401, msg: '유효하지 않은 인증키 입니다.' } : { code: -4, msg: '등록되지 않은 인증키 입니다.' }) });
    const data = pageOf(F.CHARGE_RAIL, p, n);
    r.fulfill({ contentType: 'application/json', headers: PH, body: JSON.stringify({ page: p, perPage: n, totalCount: F.CHARGE_RAIL.length, currentCount: data.length, matchCount: F.CHARGE_RAIL.length, data }) });
  });
  await context.route(/api\.citybik\.es\/v2\/networks\/([\w-]+)/, r => {
    const id = r.request().url().match(/networks\/([\w-]+)/)[1];
    log.push('citybikes ' + id);
    if (opt.cbDown) return r.abort();
    const timestamp = new Date(now() - (opt.cbAge == null ? 7 * 86400e3 : opt.cbAge)).toISOString().replace('Z', '000+00:00Z');
    const stations = (id === 'seoul-bike' ? log.docks : []).map(x => ({ id: 'h' + x.id, name: x.name, latitude: x.lat, longitude: x.lon, timestamp, free_bikes: x.n, empty_slots: null, extra: { uid: x.id } }));
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ network: { id, stations } }) });
  });
  await context.route(/routing\.openstreetmap\.de\/routed-(car|foot|bike)/, r => {
    log.push('osrm ' + (/routed-foot/.test(r.request().url()) ? 'foot ' : /routed-bike/.test(r.request().url()) ? 'bike ' : '') + r.request().url().split('?')[1]);
    r.fulfill({ contentType: 'application/json', body: JSON.stringify(F.osrmResponse()) });
  });
  return log;
}

// 앱을 가짜 https 주소로 연다(v6.2): dist/web/navi 를 그 주소에서 내준다. file:// 로 열면 시험용 크롬이 새로고침·다시 열기 때 저장 자료
// (localStorage)를 가끔 통째로 잃어, 다시 여는 시험이 앱과 상관없이 실패한다. 서비스 워커는 newContext 의 serviceWorkers: 'block' 으로 막는다
const SITE = 'https://navi.test/';
async function site(context) {
  const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'dist', 'web', 'navi');
  const TYPE = { html: 'text/html; charset=utf-8', json: 'application/json', js: 'text/javascript', png: 'image/png' };
  await context.route(SITE + '**', r => {
    const f = path.join(dir, decodeURIComponent(new URL(r.request().url()).pathname.slice(1)) || 'index.html');
    if (!f.startsWith(dir) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ contentType: TYPE[f.split('.').pop()] || 'application/octet-stream', path: f });
  });
}

module.exports = { install, site, SITE, tile, PLACES, valhallaAnswer, trafficPng };
