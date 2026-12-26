// ───────────────────────── 지도 스타일(OpenFreeMap 벡터 타일, 한국어 이름) ─────────────────────────
// 타일 스키마: OpenMapTiles. 주간·야간 팔레트를 같은 레이어 구조에 입힌다.
const OFM_TILES = 'https://tiles.openfreemap.org/planet';
const OFM_GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
// 실시간 교통(v4.8): 국가교통정보센터(ITS) 교통소통정보 WMTS 타일(인증키 없음). 민간 내비·공공기관 자료를 표준노드링크로 합친
// 5분 단위 자료 — 초록 원활·노랑 서행·빨강 정체, 양방향 길은 방향마다 한 줄씩 나란히. t 는 5분 칸(새 자료를 받게)
//  · 확대 7~15: 안내서의 EPSG:3857 격자, 확대마다 알맞게 줄인 층 N_LEVEL_z
//  · 지도 확대 15 부터(안내 중): 가장 자세한 층 N_LEVEL_15 를 EPSG:900913 격자(같은 투영, 확대 19까지)로 — 15 타일을 늘리면
//    선이 굵게 뭉개지므로. 512px 로 두 배 늘려 그려 선이 너무 가늘지 않게(운전 중에 보이게)
const TRAFFIC_TILES = 'https://its.go.kr:9443/geoserver/gwc/service/wmts/rest/ntic:N_LEVEL_{z}/ntic:REALTIME/EPSG:3857/EPSG:3857:{z}/{y}/{x}?format=image/png8';
const TRAFFIC_TILES_HI = 'https://its.go.kr:9443/geoserver/gwc/service/wmts/rest/ntic:N_LEVEL_15/ntic:REALTIME/EPSG:900913/EPSG:900913:{z}/{y}/{x}?format=image/png8';
const TRAFFIC_LAYERS = ['traffic', 'traffic-hi'];
const TRAFFIC_ATTR = '<a href="https://www.its.go.kr/opendata/" target="_blank" rel="noopener">실시간 교통 © 국가교통정보센터</a>';
const trafficBucket = () => Math.floor(Date.now() / 300000);
const trafficTiles = (b, hi) => [(hi ? TRAFFIC_TILES_HI : TRAFFIC_TILES) + '&t=' + b];
let trafficB = 0;            // 지금 타일 주소의 5분 칸

const PAL = {
  day: {
    bg: '#ECEFF2', resid: '#E6E9ED', park: '#D3E8CF', wood: '#C9E0C2', grass: '#DCEBD3', sand: '#EFE7D2',
    water: '#A9CBEA', waterLine: '#93BCE1', bld: '#DCDFE5', bldLine: '#CBD0D8',
    minor: '#FFFFFF', minorCase: '#CDD3DB', major: '#FFFFFF', majorCase: '#BCC4CF',
    trunk: '#FFE6A6', trunkCase: '#DDB463', mway: '#FFC452', mwayCase: '#C98A1E',
    tunnel: '#F4F5F7', tunnelCase: '#C3C9D2', rail: '#B3BAC5', oneway: '#9AA3B0', boundary: '#9C93BE', path: '#8A93A1',
    label: '#2A303A', halo: '#FFFFFF', roadLabel: '#46505F', placeLabel: '#141A22', poiLabel: '#5D6675', waterLabel: '#356A9C',
    route: '#2A62F4', routeCase: '#1636A0', alt: '#9FB0CF', altCase: '#71839F', arrow: '#FFFFFF',
    acc: 'rgba(42,98,244,0.12)', ptHome: '#0B5CAD', ptWork: '#0E7A4C', ptFav: '#D9822B', ptHalo: '#FFFFFF',
    camFill: '#FFFFFF', camSpd: '#D32F2F', camSig: '#E07B00', camSec: '#7A56D6', camText: '#141A22',
    facRest: '#0B7A55', facSleep: '#4F55C4',
    trWalk: '#4A5568', trCase: '#FFFFFF', trText: '#141A22',
    subCase: '#FFFFFF', subSt: '#FFFFFF', subX: '#1E2530', subText: '#141A22', subNear: '#2A62F4',
    trafficOp: 0.92, rtGrn: '#22A447', rtYel: '#F2B300', rtRed: '#E03636',
    dock: '#14804A', dockOff: '#8A94A3', dockText: '#0E6B3C',
  },
  night: {
    bg: '#0F151C', resid: '#121921', park: '#12231B', wood: '#10201A', grass: '#131F1A', sand: '#1B1A16',
    water: '#0A1F33', waterLine: '#0D2A45', bld: '#18202A', bldLine: '#202A36',
    minor: '#252E39', minorCase: '#141A22', major: '#313C49', majorCase: '#161D26',
    trunk: '#5A4720', trunkCase: '#2B220F', mway: '#8C6420', mwayCase: '#3A290B',
    tunnel: '#1B232C', tunnelCase: '#2C3742', rail: '#36404C', oneway: '#56616E', boundary: '#5B5579', path: '#5D6979',
    label: '#C7D1DD', halo: '#0A0F14', roadLabel: '#9CA9B8', placeLabel: '#E4EAF0', poiLabel: '#8693A3', waterLabel: '#6A98C6',
    route: '#4D8BFF', routeCase: '#0C2A6E', alt: '#3B4A63', altCase: '#1E2737', arrow: '#FFFFFF',
    acc: 'rgba(77,139,255,0.16)', ptHome: '#4F9BEB', ptWork: '#3DBB86', ptFav: '#F0A04B', ptHalo: '#0A0F14',
    camFill: '#E9EEF3', camSpd: '#FF5A5A', camSig: '#FF9F2E', camSec: '#A98BFF', camText: '#0E141B',
    facRest: '#4CD3A0', facSleep: '#A3A8FF',
    trWalk: '#B8C4D2', trCase: '#0A0F14', trText: '#E4EAF0',
    subCase: '#0A0F14', subSt: '#E9EEF3', subX: '#0A0F14', subText: '#E4EAF0', subNear: '#4D8BFF',
    trafficOp: 0.82, rtGrn: '#36C15C', rtYel: '#FFC433', rtRed: '#FF5A5A',
    dock: '#1E8F57', dockOff: '#5B6675', dockText: '#5FD79B',
  },
};

const KO_NAME = ['coalesce', ['get', 'name:ko'], ['get', 'name_ko'], ['get', 'name']];
const ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'];
const ZS = [6, 10, 13, 16, 19];
const W_FILL = { motorway: [0.9, 2.2, 4.6, 11, 30], trunk: [0.7, 1.8, 4, 10, 28], primary: [0.4, 1.2, 3.2, 9, 26], secondary: [0.3, 0.9, 2.6, 8, 22], tertiary: [0, 0.6, 2, 6.5, 18], minor: [0, 0, 1.2, 5, 15], service: [0, 0, 0.5, 2.6, 9] };
const W_CASE = { motorway: [1.6, 3.4, 6.2, 13.6, 34], trunk: [1.3, 2.8, 5.5, 12.6, 32], primary: [0.8, 2, 4.6, 11.4, 30], secondary: [0.6, 1.6, 3.9, 10.2, 26], tertiary: [0, 1.1, 3.2, 8.6, 22], minor: [0, 0, 2.2, 7, 18.5], service: [0, 0, 1, 4, 11.5] };

function roadWidth(T) {
  const stops = [];
  ZS.forEach((z, i) => stops.push(z, ['case', ['==', ['get', 'ramp'], 1], T.secondary[i] * 0.85,
    ['match', ['get', 'class'], 'motorway', T.motorway[i], 'trunk', T.trunk[i], 'primary', T.primary[i], 'secondary', T.secondary[i], 'tertiary', T.tertiary[i], 'minor', T.minor[i], 'service', T.service[i], 0]]));
  return ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
}
const roadColor = (P, kind) => ['match', ['get', 'class'],
  'motorway', P[kind === 'case' ? 'mwayCase' : 'mway'], 'trunk', P[kind === 'case' ? 'trunkCase' : 'trunk'],
  ['primary', 'secondary', 'tertiary'], P[kind === 'case' ? 'majorCase' : 'major'], P[kind === 'case' ? 'minorCase' : 'minor']];
const ROAD_SORT = ['match', ['get', 'class'], 'motorway', 7, 'trunk', 6, 'primary', 5, 'secondary', 4, 'tertiary', 3, 'minor', 2, 1];
const isRoad = ['match', ['get', 'class'], ROAD_CLASSES, true, false];
const brunnel = v => ['==', ['coalesce', ['get', 'brunnel'], ''], v];
const isPath = ['match', ['get', 'class'], ['path', 'track'], true, false];
const PATH_W = ['interpolate', ['linear'], ['zoom'], 15, 1.2, 17, 2.1, 19, 3.6];
const PATH_OP = ['case', ['==', ['coalesce', ['get', 'brunnel'], ''], 'tunnel'], 0.45, 1];

function mapLayers(P) {
  const T = 'transportation';
  const roadLayer = (id, filter, kind, extra = {}) => ({
    id, type: 'line', source: 'omt', 'source-layer': T, filter,
    layout: { 'line-cap': kind === 'case' ? 'butt' : 'round', 'line-join': 'round', 'line-sort-key': ROAD_SORT },
    paint: { 'line-color': roadColor(P, kind), 'line-width': roadWidth(kind === 'case' ? W_CASE : W_FILL), ...extra },
  });
  const text = (size, color = P.label, halo = 1.6) => ({ 'text-color': color, 'text-halo-color': P.halo, 'text-halo-width': halo, 'text-halo-blur': 0.4 });
  return [
    { id: 'bg', type: 'background', paint: { 'background-color': P.bg } },
    { id: 'landuse-resid', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['match', ['get', 'class'], ['residential', 'suburb', 'neighbourhood', 'quarter'], true, false], paint: { 'fill-color': P.resid } },
    { id: 'landcover-wood', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': P.wood, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.5, 12, 0.9] } },
    { id: 'landcover-grass', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['match', ['get', 'class'], ['grass', 'farmland', 'wetland'], true, false], paint: { 'fill-color': P.grass, 'fill-opacity': 0.7 } },
    { id: 'landcover-sand', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'sand'], paint: { 'fill-color': P.sand } },
    { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': P.park, 'fill-opacity': 0.8 } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', filter: ['!=', ['get', 'class'], 'swimming_pool'], paint: { 'fill-color': P.water } },
    { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': P.waterLine, 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 8, 0.5, 14, 2, 18, 6] } },
    { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': P.bld, 'fill-outline-color': P.bldLine, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.4, 16, 1] } },
    // 걷는 길(v5.2): 보도·산책로·자전거길·광장길·농로(OpenMapTiles path·track)를 확대 15부터 가는 끊은 선으로, 계단은 촘촘하게.
    // 지하보도는 흐리게. 차도보다 아래 — 도보 안내에서 내가 걷는 길과 경로가 지나는 길이 지도에 보이게
    { id: 'path', type: 'line', source: 'omt', 'source-layer': T, minzoom: 15, filter: ['all', isPath, ['!=', ['coalesce', ['get', 'subclass'], ''], 'steps']],
      layout: { 'line-join': 'round' }, paint: { 'line-color': P.path, 'line-width': PATH_W, 'line-dasharray': [3, 1.6], 'line-opacity': PATH_OP } },
    { id: 'path-steps', type: 'line', source: 'omt', 'source-layer': T, minzoom: 15, filter: ['all', isPath, ['==', ['coalesce', ['get', 'subclass'], ''], 'steps']],
      paint: { 'line-color': P.path, 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 2, 18, 5], 'line-dasharray': [0.35, 0.45], 'line-opacity': PATH_OP } },
    // 터널(흐리게)
    { id: 'tunnel-case', type: 'line', source: 'omt', 'source-layer': T, filter: ['all', isRoad, brunnel('tunnel')], layout: { 'line-join': 'round', 'line-sort-key': ROAD_SORT }, paint: { 'line-color': P.tunnelCase, 'line-width': roadWidth(W_CASE), 'line-dasharray': [0.6, 0.4] } },
    { id: 'tunnel-fill', type: 'line', source: 'omt', 'source-layer': T, filter: ['all', isRoad, brunnel('tunnel')], layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ROAD_SORT }, paint: { 'line-color': P.tunnel, 'line-width': roadWidth(W_FILL) } },
    // 일반 도로
    roadLayer('road-case', ['all', isRoad, ['!', ['match', ['coalesce', ['get', 'brunnel'], ''], ['tunnel', 'bridge'], true, false]]], 'case'),
    roadLayer('road-fill', ['all', isRoad, ['!', ['match', ['coalesce', ['get', 'brunnel'], ''], ['tunnel', 'bridge'], true, false]]], 'fill'),
    { id: 'rail', type: 'line', source: 'omt', 'source-layer': T, minzoom: 11, filter: ['match', ['get', 'class'], ['rail', 'transit'], true, false], paint: { 'line-color': P.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 16, 2], 'line-dasharray': [3, 2] } },
    // 다리(위에 다시 그림)
    roadLayer('bridge-case', ['all', isRoad, brunnel('bridge')], 'case'),
    roadLayer('bridge-fill', ['all', isRoad, brunnel('bridge')], 'fill'),
    { id: 'oneway', type: 'symbol', source: 'omt', 'source-layer': T, minzoom: 16, filter: ['all', isRoad, ['match', ['get', 'oneway'], [1, -1], true, false]],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 140, 'text-field': ['case', ['==', ['get', 'oneway'], -1], '‹', '›'], 'text-font': ['Noto Sans Bold'], 'text-size': 15, 'text-keep-upright': false, 'text-rotation-alignment': 'map', 'text-allow-overlap': true },
      paint: { 'text-color': P.oneway } },
    { id: 'boundary', type: 'line', source: 'omt', 'source-layer': 'boundary', filter: ['all', ['<=', ['coalesce', ['get', 'admin_level'], 99], 4], ['!=', ['coalesce', ['get', 'maritime'], 0], 1]], paint: { 'line-color': P.boundary, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 12, 1.4], 'line-dasharray': [3, 2] } },
    // 지하철 노선도(v4.0, 켰을 때만): 같은 구간을 지나는 노선은 o(−0.5·0.5 …)만큼 나란히 벌린다
    { id: 'sub-case', type: 'line', source: 'subway', filter: ['==', ['get', 'k'], 'line'], layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': P.subCase, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 13, 6.5, 17, 11], 'line-offset': SUB_OFF } },
    { id: 'sub-line', type: 'line', source: 'subway', filter: ['==', ['get', 'k'], 'line'], layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['get', 'c'], 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2, 13, 4, 17, 7], 'line-offset': SUB_OFF } },
    { id: 'subnear-line', type: 'line', source: 'subnear', filter: ['==', ['geometry-type'], 'LineString'], layout: { visibility: 'none', 'line-cap': 'round' },
      paint: { 'line-color': P.subNear, 'line-width': 3, 'line-dasharray': [0.2, 1.8] } },
    // 경로(대안 → 선택 → 다음 회전 화살표)
    // 실시간 교통(v4.8, 켰을 때만): 경로선 아래에(v4.9 — 위에 두면 굵은 교통 줄에 경로가 묻힘). 지도 확대 15 부터는 자세한 타일로.
    // 차량 경로를 그리는 동안은 옅게(경로 자체를 교통 색으로 칠하므로)
    { id: 'traffic', type: 'raster', source: 'traffic', minzoom: 6, maxzoom: 15, layout: { visibility: 'none' }, paint: { 'raster-opacity': P.trafficOp, 'raster-fade-duration': 200 } },
    { id: 'traffic-hi', type: 'raster', source: 'traffic-hi', minzoom: 15, layout: { visibility: 'none' }, paint: { 'raster-opacity': P.trafficOp, 'raster-fade-duration': 200 } },
    // 지나간 길 겹쳐 보기(v6.2): 옅은 선이 겹칠수록 진해진다. 누른 길을 지난 기록이 있으면 나머지는 회색으로
    { id: 'tlines', type: 'line', source: 'tlines', layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'on'] },
      paint: { 'line-color': ['match', ['get', 'on'], 1, P.route, P.altCase], 'line-opacity': ['get', 'a'], 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2, 10, 3, 14, 5, 18, 11] } },
    // 도보 안내(v5.2): 경로 밖에 있을 때 내 위치에서 경로까지 점선
    { id: 'link-line', type: 'line', source: 'link', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': P.route, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 3, 18, 7], 'line-dasharray': [0.1, 2] } },
    { id: 'alt-case', type: 'line', source: 'routes', filter: ['==', ['get', 'sel'], false], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': P.altCase, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 6, 14, 11, 18, 20] } },
    { id: 'alt', type: 'line', source: 'routes', filter: ['==', ['get', 'sel'], false], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': P.alt, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 3.5, 14, 7, 18, 14] } },
    { id: 'route-case', type: 'line', source: 'routes', filter: ['==', ['get', 'sel'], true], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': P.routeCase, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 7, 14, 13, 18, 26] } },
    { id: 'route', type: 'line', source: 'routes', filter: ['==', ['get', 'sel'], true], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': P.route, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4.5, 14, 9, 18, 19] } },
    // 경로 위 교통(v4.9): 고른 차량 경로를 그 길의 교통 색으로 칠한다(11b-traffic.js RT — 모르는 곳은 파란 경로 그대로)
    { id: 'route-traffic', type: 'line', source: 'rtraffic', layout: { 'line-join': 'round', 'line-cap': 'butt' },
      paint: { 'line-color': ['match', ['get', 'lvl'], 3, P.rtRed, 2, P.rtYel, P.rtGrn], 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4.5, 14, 9, 18, 19] } },
    // 대중교통(v3.9): 걷는 곳은 점선, 탄 곳은 노선 색(테두리 흰색), 탈 곳·내릴 곳 동그라미와 이름
    { id: 'tr-walk', type: 'line', source: 'transit', filter: ['==', ['get', 'k'], 'walk'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': P.trWalk, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 16, 5, 18, 7], 'line-dasharray': [0.1, 1.8] } },
    // 먼 길(v4.7): 역·터미널까지 이어 붙이지 못한 ‘이동’ 구간은 굵은 끊은 선, 도시간 구간(열차·고속버스)은 노선 색 끊은 선(곧은 선 — 실제 선로가 아니다)
    { id: 'tr-far', type: 'line', source: 'transit', filter: ['==', ['get', 'k'], 'far'], layout: { 'line-join': 'round', 'line-cap': 'butt' }, paint: { 'line-color': P.trWalk, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.5, 14, 4.5, 18, 7], 'line-dasharray': [1.2, 1.2] } },
    { id: 'tr-icase', type: 'line', source: 'transit', filter: ['==', ['get', 'k'], 'inter'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': P.trCase, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 5, 14, 10, 18, 18] } },
    { id: 'tr-inter', type: 'line', source: 'transit', filter: ['==', ['get', 'k'], 'inter'], layout: { 'line-join': 'round', 'line-cap': 'butt' }, paint: { 'line-color': ['get', 'c'], 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3, 14, 6, 18, 12], 'line-dasharray': [2, 1] } },
    { id: 'tr-case', type: 'line', source: 'transit', filter: ['==', ['get', 'k'], 'ride'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': P.trCase, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 6, 14, 11, 18, 20] } },
    { id: 'tr-line', type: 'line', source: 'transit', filter: ['==', ['get', 'k'], 'ride'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 3.5, 14, 7, 18, 14] } },
    { id: 'tr-stop', type: 'circle', source: 'transit', filter: ['==', ['get', 'k'], 'stop'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['case', ['get', 'end'], 4, 2], 15, ['case', ['get', 'end'], 7.5, 4]], 'circle-color': ['case', ['get', 'end'], P.trCase, ['get', 'c']], 'circle-stroke-color': ['case', ['get', 'end'], ['get', 'c'], P.trCase], 'circle-stroke-width': ['case', ['get', 'end'], 3.5, 1.5] } },
    { id: 'tr-name', type: 'symbol', source: 'transit', minzoom: 12, filter: ['all', ['==', ['get', 'k'], 'stop'], ['get', 'end']],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11.5, 17, 14], 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 9, 'text-optional': true, 'text-padding': 2 },
      paint: text(13, P.trText) },
    // 지하철 출구 번호(v7.4): 역의 표지처럼 노란 바탕에 검은 번호
    { id: 'tr-exit', type: 'circle', source: 'transit', minzoom: 13, filter: ['==', ['get', 'k'], 'exit'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 6.5, 17, 11], 'circle-color': '#FFD400', 'circle-stroke-color': '#1A1A1A', 'circle-stroke-width': 1.5 } },
    { id: 'tr-exit-no', type: 'symbol', source: 'transit', minzoom: 13, filter: ['==', ['get', 'k'], 'exit'],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 9, 17, 13.5], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#1A1A1A' } },
    { id: 'turn-case', type: 'line', source: 'turn', filter: ['==', ['geometry-type'], 'LineString'], minzoom: 13, layout: { 'line-join': 'round', 'line-cap': 'butt' }, paint: { 'line-color': P.routeCase, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 9, 18, 22] } },
    { id: 'turn-line', type: 'line', source: 'turn', filter: ['==', ['geometry-type'], 'LineString'], minzoom: 13, layout: { 'line-join': 'round', 'line-cap': 'butt' }, paint: { 'line-color': P.arrow, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 5, 18, 14] } },
    { id: 'turn-head', type: 'symbol', source: 'turn', filter: ['==', ['geometry-type'], 'Point'], minzoom: 13,
      layout: { 'icon-image': 'nv-head', 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 18, 1.1], 'icon-rotate': ['get', 'b'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
    { id: 'me-acc', type: 'fill', source: 'acc', paint: { 'fill-color': P.acc } },
    // 경로 위 단속 카메라(흰 원 + 제한속도)
    { id: 'cams-dot', type: 'circle', source: 'cams', minzoom: 11, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 5, 16, 11], 'circle-color': P.camFill,
      'circle-stroke-color': ['match', ['get', 't'], 1, P.camSig, 5, P.camSec, 6, P.camSec, P.camSpd], 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 16, 3.2] } },
    { id: 'cams-num', type: 'symbol', source: 'cams', minzoom: 13, layout: { 'text-field': ['case', ['>', ['get', 'lim'], 0], ['to-string', ['get', 'lim']], '신호'], 'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 13, 8.5, 16, 11.5], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': P.camText } },
    // 휴게소·졸음쉼터: 경로 위의 것은 넓게 볼 때도(facr, 확대 11 아래), 모든 곳은 가까이 볼 때(facs)
    { id: 'facr-sleep', type: 'symbol', source: 'facr', minzoom: 9, maxzoom: 11, filter: ['==', ['get', 'k'], 'sleep'], layout: facIcon('fac-sleep', 9, 0.42, 11, 0.55, true) },
    { id: 'facr-rest', type: 'symbol', source: 'facr', maxzoom: 11, filter: ['==', ['get', 'k'], 'rest'], layout: { ...facIcon('fac-rest', 5, 0.45, 11, 0.7, true),
      'text-field': ['step', ['zoom'], '', 8, ['get', 'label']], 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'text-offset': [0, 1.25], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 8 },
      paint: { 'text-color': P.facRest, 'text-halo-color': P.halo, 'text-halo-width': 1.8 } },
    { id: 'facs-sleep', type: 'symbol', source: 'facs', minzoom: 12, filter: ['==', ['get', 'k'], 'sleep'], layout: { ...facIcon('fac-sleep', 12, 0.5, 16, 0.8), ...facText(14) },
      paint: { 'text-color': P.facSleep, 'text-halo-color': P.halo, 'text-halo-width': 1.8 } },
    { id: 'facs-rest', type: 'symbol', source: 'facs', minzoom: 11, filter: ['==', ['get', 'k'], 'rest'], layout: { ...facIcon('fac-rest', 11, 0.6, 16, 0.9), ...facText(12.5) },
      paint: { 'text-color': P.facRest, 'text-halo-color': P.halo, 'text-halo-width': 1.8 } },
    // 글자
    { id: 'water-label', type: 'symbol', source: 'omt', 'source-layer': 'water_name', layout: { 'text-field': KO_NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 8 }, paint: text(12, P.waterLabel) },
    { id: 'road-label', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 12,
      filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'], true, false],
      layout: { 'symbol-placement': 'line', 'text-field': KO_NAME, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 17, 14], 'symbol-spacing': 320, 'text-padding': 4 },
      paint: text(12, P.roadLabel, 1.8) },
    { id: 'poi-label', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 16, filter: ['<=', ['coalesce', ['get', 'rank'], 99], 14],
      layout: { 'text-field': KO_NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-max-width': 8, 'text-padding': 6 },
      paint: text(11, P.poiLabel, 1.4) },
    { id: 'place-small', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 11, filter: ['match', ['get', 'class'], ['suburb', 'quarter', 'neighbourhood', 'village', 'hamlet'], true, false],
      layout: { 'text-field': KO_NAME, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 16, 14], 'text-max-width': 7 },
      paint: text(12, P.label, 1.6) },
    { id: 'place-town', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 7, filter: ['==', ['get', 'class'], 'town'],
      layout: { 'text-field': KO_NAME, 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 7, 11, 13, 15] },
      paint: text(13, P.placeLabel, 1.8) },
    { id: 'place-city', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 4, filter: ['==', ['get', 'class'], 'city'],
      layout: { 'text-field': KO_NAME, 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 4, ['case', ['<=', ['coalesce', ['get', 'rank'], 9], 2], 13, 11], 10, ['case', ['<=', ['coalesce', ['get', 'rank'], 9], 2], 20, 16]] },
      paint: text(15, P.placeLabel, 2) },
    // 지하철역: 환승역은 크고 테두리가 진하다. 이름은 환승역 확대 11, 모든 역 13부터. 가까운 역은 고리와 거리
    { id: 'sub-st', type: 'circle', source: 'subway', filter: ['==', ['get', 'k'], 'st'], layout: { visibility: 'none' },
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['case', ['>', ['get', 'n'], 1], 3, 1.6], 13, ['case', ['>', ['get', 'n'], 1], 6, 3.6], 17, ['case', ['>', ['get', 'n'], 1], 10, 6.5]],
        'circle-color': P.subSt, 'circle-stroke-color': ['case', ['>', ['get', 'n'], 1], P.subX, ['get', 'c']], 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 14, 2, 17, 3] } },
    { id: 'subnear-ring', type: 'circle', source: 'subnear', filter: ['==', ['geometry-type'], 'Point'], layout: { visibility: 'none' },
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 9, 16, 15], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': P.subNear, 'circle-stroke-width': 3 } },
    { id: 'sub-name', type: 'symbol', source: 'subway', minzoom: 11, filter: ['==', ['get', 'k'], 'st'],
      layout: { visibility: 'none', 'text-field': ['step', ['zoom'], ['case', ['>', ['get', 'n'], 1], ['get', 'name'], ''], 13, ['get', 'name']], 'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 16, 14], 'text-offset': [0, 0.85], 'text-anchor': 'top', 'text-max-width': 7, 'text-padding': 2,
        'symbol-sort-key': ['-', 9, ['get', 'n']] },
      paint: text(13, P.subText, 1.8) },
    // 가까운 역 이름(v4.1): 확대가 작아 역 이름을 감추는 때에도 고리 밑에. 위층이라 같은 자리의 sub-name 보다 먼저 놓인다
    { id: 'subnear-name', type: 'symbol', source: 'subnear', filter: ['==', ['geometry-type'], 'Point'],
      layout: { visibility: 'none', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11.5, 16, 14],
        'text-offset': [0, 1.15], 'text-anchor': 'top', 'text-max-width': 7, 'text-padding': 2 },
      paint: text(13, P.subText, 1.8) },
    { id: 'subnear-label', type: 'symbol', source: 'subnear', filter: ['==', ['geometry-type'], 'Point'],
      layout: { visibility: 'none', 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 12.5, 'text-offset': [0, -1.25], 'text-anchor': 'bottom',
        'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': P.subNear, 'text-halo-color': P.halo, 'text-halo-width': 2 } },
    // 내 장소(집·회사·즐겨찾기)
    { id: 'pts-dot', type: 'circle', source: 'pts', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 4, 15, 7], 'circle-color': ['match', ['get', 'kind'], 'home', P.ptHome, 'work', P.ptWork, P.ptFav], 'circle-stroke-color': P.ptHalo, 'circle-stroke-width': 2 } },
    { id: 'pts-label', type: 'symbol', source: 'pts', minzoom: 11, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-max-width': 8 },
      paint: { 'text-color': ['match', ['get', 'kind'], 'home', P.ptHome, 'work', P.ptWork, P.ptFav], 'text-halo-color': P.ptHalo, 'text-halo-width': 1.8 } },
    // 자전거 대여소(v6.3): 남은 자전거 수(모르면 빈 점), 반납하는 쪽은 P. 빌릴 곳·반납할 곳은 크게, 자전거가 없는 곳은 회색
    { id: 'dock-dot', type: 'circle', source: 'docks', layout: { 'circle-sort-key': ['get', 'z'] },
      paint: { 'circle-radius': ['case', ['get', 'pick'], 14, 10], 'circle-color': ['case', ['get', 'off'], P.dockOff, P.dock], 'circle-stroke-color': P.ptHalo, 'circle-stroke-width': ['case', ['get', 'pick'], 3, 2] } },
    { id: 'dock-n', type: 'symbol', source: 'docks', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': ['case', ['get', 'pick'], 14.5, 11.5], 'symbol-sort-key': ['get', 'z'], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#FFFFFF' } },
    { id: 'dock-label', type: 'symbol', source: 'docks', filter: ['==', ['get', 'pick'], true], layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-allow-overlap': true, 'text-max-width': 12 },
      paint: { 'text-color': P.dockText, 'text-halo-color': P.halo, 'text-halo-width': 2 } },
    // 검색 결과 번호
    { id: 'hits-dot', type: 'circle', source: 'hits', paint: { 'circle-radius': 11, 'circle-color': P.route, 'circle-stroke-color': P.ptHalo, 'circle-stroke-width': 2.5 } },
    { id: 'hits-num', type: 'symbol', source: 'hits', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#FFFFFF' } },
  ];
}

// 휴게소·졸음쉼터 아이콘(MV.addFacIcons 가 그린 그림) 크기: 확대 z0 에서 s0, z1 에서 s1
function facIcon(img, z0, s0, z1, s1, over = false) {
  return { 'icon-image': img, 'icon-size': ['interpolate', ['linear'], ['zoom'], z0, s0, z1, s1], 'icon-allow-overlap': over, 'icon-padding': 1 };
}
// 아이콘 아래 이름(확대 z 부터, 자리가 없으면 이름만 빼고 아이콘은 그린다)
function facText(z) {
  return { 'text-field': ['step', ['zoom'], '', z, ['get', 'label']], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 17, 13],
    'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-max-width': 8, 'text-optional': true, 'text-padding': 2 };
}

// 지하철 노선을 나란히: o × 선 굵기(확대에 따라)
const SUB_OFF = ['interpolate', ['linear'], ['zoom'], 9, ['*', ['get', 'o'], 2], 13, ['*', ['get', 'o'], 4], 17, ['*', ['get', 'o'], 7]];
const SUB_LAYERS = ['sub-case', 'sub-line', 'subnear-line', 'sub-st', 'subnear-ring', 'sub-name', 'subnear-name', 'subnear-label'];
function buildStyle(theme) {
  const P = PAL[theme] || PAL.day;
  const empty = { type: 'FeatureCollection', features: [] };
  return {
    version: 8,
    glyphs: OFM_GLYPHS,
    sources: {
      omt: { type: 'vector', url: OFM_TILES },
      routes: { type: 'geojson', data: empty },
      turn: { type: 'geojson', data: empty },
      acc: { type: 'geojson', data: empty },
      pts: { type: 'geojson', data: empty },
      hits: { type: 'geojson', data: empty },
      cams: { type: 'geojson', data: empty },
      facs: { type: 'geojson', data: empty },
      facr: { type: 'geojson', data: empty },
      transit: { type: 'geojson', data: empty },
      link: { type: 'geojson', data: empty },
      tlines: { type: 'geojson', data: empty },
      subway: { type: 'geojson', data: empty },
      subnear: { type: 'geojson', data: empty },
      docks: { type: 'geojson', data: empty },
      traffic: { type: 'raster', tiles: trafficTiles(trafficB = trafficBucket()), tileSize: 256, minzoom: 7, maxzoom: 15, attribution: TRAFFIC_ATTR },
      'traffic-hi': { type: 'raster', tiles: trafficTiles(trafficB, true), tileSize: 512, minzoom: 15, maxzoom: 19, attribution: TRAFFIC_ATTR },
      rtraffic: { type: 'geojson', data: empty },
    },
    layers: mapLayers(P),
  };
}
