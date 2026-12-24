// ───────────────────────── 주유소·가스충전소 찾기(v6.8): 자료와 셈 ─────────────────────────
// 화면은 12g-fuel. 여기서는 어디에 있는지를 모으고(목록·지도 자료), 가까운 순과 ‘가는 길’ 순으로 줄 세운다.
//  · 앱에 든 목록(fuel.json ← tools/fuel.py): 지방자치단체 「전국주유소표준데이터」(공공데이터포털 15129441).
//    자료를 낸 시·군·구만 들어 있어 전국의 절반쯤이다. 가스충전소는 한국가스안전공사 자료(15001643)를 tools/fuel.py 로 넣으면 채워진다
//  · 지도 자료(OpenStreetMap): Photon 에 종류(amenity:fuel)로 물어 이름이 없는 곳까지. 가스충전소인지는 이름으로만 안다
//  · 브이월드(키가 있으면): 네모 안에서 이름으로. 전기차 충전소가 많이 섞여 나와 걸러 쓴다
//  · 고속도로 위에서는 휴게소 안의 것만(07f 가 진행 방향까지 맞춰 고른 휴게소 가운데 주유 F·LPG L)
// 값(유가)은 넣지 못한다: 오피넷은 다른 사이트의 웹 화면이 읽는 것을 막아 두었다(2026-12-24 확인) → 오피넷 앱·지도 앱으로 잇는다
const FUEL_KO = { gas: '주유소', lpg: '가스충전소' };
const FUEL_BR = { S: 'SK', G: 'GS', H: '현대', O: 'S-OIL', A: '알뜰', N: '농협', E: 'E1' };
const FUEL_BRS = [['A', /알뜰|EX-?OIL/i], ['N', /농협|농업협동조합|NH-?OIL/i], ['S', /SK|에스케이/i], ['G', /GS|지에스|칼텍스|caltex/i], ['H', /현대|오일뱅크|oilbank/i], ['O', /S-?OIL|에쓰|에스오일/i], ['E', /(^|[^A-Z0-9])E1(?![0-9])|이원/i]];
const fuelBrand = s => (FUEL_BRS.find(b => b[1].test(s || '')) || [''])[0];

// ── 검색 칸의 말 ── fuelAsk: 이것만 적었으면 바로 목록을 연다. fuelWord: 이런 말이 들어 있으면 목록 단추를 보여 준다
const FUEL_PRE = '(?:(?:제일|가장)?가까운|근처|주변|내?주변|가는길|싼|셀프|알뜰|24시)*', FUEL_END = '(?:찾기|검색|위치)?';
const FUEL_ASK = { gas: new RegExp(`^${FUEL_PRE}(?:주유소|주유|기름집|기름|주유할곳)${FUEL_END}$`), lpg: new RegExp(`^${FUEL_PRE}(?:(?:lpg|엘피지|엘피쥐)(?:가스)?(?:충전소|충전|차충전소)?|(?:자동차)?가스(?:충전소|충전)|(?:e1|sk가스)충전소)${FUEL_END}$`) };
function fuelAsk(q) {
  const s = squash(q);
  return FUEL_ASK.gas.test(s) ? 'gas' : FUEL_ASK.lpg.test(s) ? 'lpg' : '';
}
function fuelWord(q) {
  const s = squash(q);
  return fuelAsk(q) || (/전기|수소|휴대|폰|배터리/.test(s) ? '' : /주유|휘발유|기름넣/.test(s) ? 'gas' : /lpg|엘피지|엘피쥐|가스충전|^충전소$/.test(s) ? 'lpg' : '');
}

// ── 이름으로 알아보기 ── 전기차·수소차·버스(천연가스) 충전소는 가스충전소가 아니다
const FUEL_NOT = /전기|(^|[^A-Z])EV(?![A-Z])|일렉|테슬라|차저|급속|완속|수소|천연가스|CNG|H2/i, FUEL_LPG = /LPG|엘피지|엘피쥐|가스|충전|(^|[^A-Z0-9])E1(?![0-9])/i;
function fuelKinds(name) {
  const s = String(name || ''), gas = /주유/.test(s), no = FUEL_NOT.test(s), lpg = !no && FUEL_LPG.test(s);
  return { gas: gas || (!lpg && !no), lpg };
}
// 고속도로에서만 들어갈 수 있는 곳(휴게소 안): 주소가 고속도로, 이름에 ‘○○방향’, 휴게소 곁(700m)에 있으면서 이름이 그 휴게소이거나 (상)·(하)가 붙은 곳
const FUEL_SIDE = /휴게소|방면|\((상|하|상행|하행|[가-힣]{2,3})\)/;
const fuelStem = s => String(s || '').replace(/\([^)]*\)|휴게소|주유소.*$|충전소.*$|셀프|\s/g, '');
function fuelXway(name, addr, lat, lon) {
  if (/고속도로|고속국도/.test(addr || '') || /[가-힣]\s*방향/.test(name || '')) return true;
  if (!facInit()) return false;
  const st = fuelStem(name);
  return FAC.all.some(f => f.k === 'rest' && Math.abs(f.lat - lat) < 0.007 && hav([f.lon, f.lat], [lon, lat]) < 700 && (FUEL_SIDE.test(name) || st === f.name || (f.name.length > 3 && st.includes(f.name))));
}
// 어느 쪽 휴게소인가: ‘안성(부산방향)’ → 부산, ‘여산(상)’ → 상
const fuelDir = s => ((String(s || '').match(/([가-힣]{2,3})\s*방(?:향|면)/) || String(s || '').match(/\((상|하|상행|하행|[가-힣]{2,3})\)/) || [])[1] || '').replace(/행$/, '');

// ── 앱에 든 목록 ──
const FuelDB = {
  gas: [], lpg: [], at: {}, src: {}, err: '', ready: false,
  load() {
    if (this.loading) return this.loading;
    // 파일로 연 화면은 옆 파일을 읽을 수 없다(브라우저 보안) → 지도 자료로만 찾는다
    if (typeof location !== 'undefined' && /^(file|content):$/.test(location.protocol)) { this.err = 'localfile'; return (this.loading = Promise.resolve(this)); }
    this.loading = fetchJSON('fuel.json', { timeout: 20000 }).then(d => this.decode(d), e => { this.err = e.message || 'load'; this.loading = null; return this; });      // 못 받았으면 다음에 열 때 다시
    return this.loading;
  },
  decode(d) {
    for (const k of ['gas', 'lpg']) {
      const g = d && d[k];
      if (!g || !g.t) continue;
      this.at[k] = g.at || ''; this.src[k] = g.src || '';
      this[k] = g.t.split('\n').map(line => {
        const [name, la, lo, b = '', r = '', addr = '', tel = '', f = ''] = line.split('|'), both = fuelKinds(name);
        return { name, lat: 33 + la / 1e5, lon: 124 + lo / 1e5, b, addr: [g.reg[+r] || '', addr].filter(Boolean).join(' '), tel, gas: k === 'gas' || both.gas && /주유/.test(name), lpg: k === 'lpg' || (both.lpg && /충전/.test(name)), x: f.includes('x'), q: f.includes('?'), src: 'db' };
      });
    }
    this.err = ''; this.ready = true;
    return this;
  },
  // 그 종류의 모든 곳. 주유소 자료에 ‘주유소·충전소’로 함께 적힌 곳은 가스충전소에도
  of(kind) { return kind === 'lpg' ? [...this.lpg, ...this.gas.filter(x => x.lpg)] : [...this.gas, ...this.lpg.filter(x => x.gas)]; },
};

// ── 지도 자료에서 더 찾기 ──
const FUEL_KEEP = 600e3;            // 10분 동안 같은 자리(400m 안)에서는 다시 묻지 않는다
let _fuelGot = [];                  // [{ t, P, id, rows }]
async function fuelOnce(id, p, ask) {
  const P = [+p.lon, +p.lat], had = _fuelGot.find(v => v.id === id && Date.now() - v.t < FUEL_KEEP && hav(v.P, P) < 400);
  if (had) return had.rows;
  const rows = await ask();
  _fuelGot = [{ t: Date.now(), P, id, rows }, ..._fuelGot].slice(0, 40);
  return rows;
}
const fuelRow = (x, name = x.name) => ({ name, addr: x.addr || '', lat: x.lat, lon: x.lon, b: fuelBrand(name), tel: '', x: fuelXway(name, x.addr, x.lat, x.lon), q: false, src: x.src, ...fuelKinds(name) });
// 이름이 없는 곳은 길·동네 이름이 이름으로 온다 → ‘주유소’로 적고 그 길은 주소로
function fuelNamed(x, own) {
  if (own) return fuelRow(x);
  if (x.name && x.name !== '이름 없는 장소' && !String(x.addr || '').includes(x.name)) x.addr = [x.addr, x.name].filter(Boolean).join(' ');
  return fuelRow(x, '주유소');
}
const fuelOsm = (p, km, signal) => fuelOnce(`osm${km}`, p, async () => {
  const u = `${PHOTON}/reverse?lat=${(+p.lat).toFixed(5)}&lon=${(+p.lon).toFixed(5)}&radius=${km}&limit=50&lang=default&osm_tag=amenity:fuel`;
  const out = [];
  for (const f of (await photonPace(() => fetchJSON(u, { timeout: 9000, signal }))).features || []) { const x = photonToPlace(f); if (x) out.push(fuelNamed(x, (f.properties || {}).name)); }
  return out;
});
// Photon 이 되지 않을 때만: 종류로 찾기([amenity=fuel])
const fuelNomi = (p, km, signal) => fuelOnce(`nomi${km}`, p, async () => {
  const u = `${NOMINATIM}/search?format=jsonv2&addressdetails=1&limit=40&accept-language=ko&countrycodes=kr&bounded=1&viewbox=${boxText(boxAt(p, km))}&q=${encodeURIComponent('[amenity=fuel]')}`;
  const out = [];
  for (const r of await nominatimPace(() => fetchJSON(u, { timeout: 9000, signal }))) { const x = nominatimToPlace(r); if (x) out.push(fuelNamed(x, r.name)); }
  return out;
});
// 브이월드: 주유소는 한 낱말로, 가스충전소는 세 낱말로(이름에 LPG 를 적지 않은 곳이 많다)
const FUEL_VW = { gas: [['주유소', 5]], lpg: [['LPG', 12], ['가스충전소', 12], ['충전소', 3]] };
const fuelVwOk = kind => x => { const c = fuelKinds(x.name); return kind === 'gas' ? c.gas && /주유/.test(x.name + (x.cat || '')) : c.lpg && !/전기/.test(x.cat || '') && /충전|LPG|엘피지/i.test(x.name) && !/안전공사|도시가스|판매|설비|보일러|사무소/.test(x.name); };
const fuelVw = (p, kind, signal, errs) => fuelOnce(`vw${kind}`, p, async () => {
  const ok = fuelVwOk(kind), got = await Promise.all(FUEL_VW[kind].map(([w, km]) => around(k => vworldIn(w, boxAt(p, k), signal), km, ok, signal, errs, w === '충전소' ? 3 : 2)));
  if (errs.near && !got.some(g => g.items.length)) throw new Error('vworld');
  return got.flatMap(g => g.items).filter(ok).map(x => fuelRow(x));
});
// p 둘레에서 지도 자료로 찾는다. 받는 대로 onPart(rows). 모두 되지 않으면 오류
async function fuelLive(p, kind, { signal, km = 5, onPart = () => {} } = {}) {
  let ok = 0, err = null;
  const errs = {}, part = async fn => { try { const L = await fn(); ok++; if (!(signal && signal.aborted)) onPart(L); return L; } catch (e) { if (signal && signal.aborted) throw e; err = e; return null; } };
  // 시골: 5km 안에 거의 없으면 넓게 한 번 더(그것이 되지 않아도 먼저 받은 것은 그대로)
  const jobs = [part(() => fuelOsm(p, km, signal)).then(L => (L && km < 20 && L.filter(x => x[kind]).length < 3 ? part(() => fuelOsm(p, 20, signal)).then(M => L.concat(M || [])) : L))];
  if (vwKey()) jobs.push(part(() => fuelVw(p, kind, signal, errs)));
  const got = await Promise.all(jobs);
  if (!got[0] && !(got[1] && got[1].length)) await part(() => fuelNomi(p, 8, signal));
  if (!ok) throw err || new Error('fuel');
}

// ── 겹치는 곳 하나로 ── 앱에 든 것이 먼저, 그다음 이름에 지점이 적힌 브이월드, 지도 자료
const FUEL_JUNK = /SK에너지|에스케이|SK네트웍스|SK가스|SK|GS칼텍스|지에스|칼텍스|GS|HD현대오일뱅크|현대오일뱅크|HD|S-?OIL|에쓰오일|에스오일|알뜰|NH-?OIL|EX-?OIL|LPG|엘피지|가스|자동차|주유소|충전소|충전|주유|셀프|self|직영|주식회사|\(주\)|㈜|\([^)]*\)|[\s.,·()\-_/&]/gi;
const fuelCore = s => String(s || '').replace(FUEL_JUNK, '').toLowerCase();
function fuelSame(a, b) {
  const d = gap(a, b);
  if (d > 150) return false;
  const p = fuelDir(a.name), q = fuelDir(b.name);
  if (p && q && p !== q) return false;                                   // 상행·하행 휴게소
  if (d <= 30) return true;
  const x = fuelCore(a.name), y = fuelCore(b.name);
  if (x && y) return x === y || (Math.min(x.length, y.length) > 1 && (x.includes(y) || y.includes(x)));
  return d <= 80 && (!a.b || !b.b || a.b === b.b);                       // 한쪽은 상표만 적혀 있음(‘GS칼텍스’)
}
function fuelMerge(...lists) {
  const out = [], grid = new Map(), cell = (la, lo) => Math.round(la * 500) * 100000 + Math.round(lo * 500);
  const rank = x => (x.src === 'db' ? 0 : x.src === 'vworld' ? 1 : 2);
  for (const x of lists.flat().sort((a, b) => rank(a) - rank(b))) {
    let had = null;
    for (let i = -1; i <= 1 && !had; i++) for (let j = -1; j <= 1 && !had; j++) had = (grid.get(cell(x.lat + i / 500, x.lon + j / 500)) || []).find(o => fuelSame(o, x)) || null;
    if (had) {      // 앞의 것에 없는 것만 채운다. 한 자리에서 기름과 가스를 함께 팔면 둘 다
      had.b = had.b || x.b; had.addr = had.addr || x.addr; had.gas = had.gas || x.gas; had.lpg = had.lpg || x.lpg; had.x = had.x || x.x;
      if (x.src !== 'db') had.q = false;                                 // 지도 자료에도 있으면 ‘영업 확인’ 표시는 뗀다
      if (!fuelCore(had.name) && fuelCore(x.name)) had.name = x.name;
      continue;
    }
    const o = { ...x }, k = cell(o.lat, o.lon);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(o); out.push(o);
  }
  return out;
}

// ── 가까운 순 ── { list, xway 고속도로 안에 있는 것(고속도로에서만 들어갈 수 있어 따로) }
const FUEL_FAR = 30000;
function fuelNear(p, kind, live = []) {
  const P = [+p.lon, +p.lat], dy = (FUEL_FAR + 500) / 111000;
  const L = fuelMerge(FuelDB.of(kind).filter(x => Math.abs(x.lat - P[1]) < dy && Math.abs(x.lon - P[0]) < dy * 1.35), live.filter(x => x[kind]))
    .filter(x => x[kind]).map(x => ({ ...x, d: hav([x.lon, x.lat], P) })).filter(x => x.d <= FUEL_FAR).sort((a, b) => a.d - b.d);
  return { list: L.filter(x => !x.x), xway: L.filter(x => x.x) };
}

// ── 가는 길 ── 경로의 from(m) 뒤로 길 곁(250m 안)에 있는 곳을 지나는 차례로. at 경로에서의 거리, off 길에서 떨어진 거리(+ 오른쪽, − 왼쪽)
// 고속도로 구간에서는 휴게소 안의 것만(진행 방향 쪽), 그 밖의 길에서는 고속도로 안의 것을 뺀다
const FUEL_BY = 250;
function fuelWay(route, kind, live = [], from = 0) {
  const { coords, cum } = route, xw = xwayMask(route), M = 0.0045, S0 = Math.max(0, from), grid = new Map();
  const fl = kind === 'lpg' ? 'L' : 'F', rests = (route.facs || (route.facs = facsForRoute(route))).filter(f => f.k === 'rest' && f.at > S0 && (f.flags || '').includes(fl));
  const box = bboxOf(coords), all = fuelMerge(FuelDB.of(kind).filter(x => x.lon > box[0] - M * 1.3 && x.lon < box[2] + M * 1.3 && x.lat > box[1] - M && x.lat < box[3] + M), live.filter(x => x[kind])).filter(x => x[kind]);
  for (const x of all) { const k = facCell(x.lat, x.lon); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(x); }
  // 한 곳을 두 번 지날 수도 있다(왕복) → 지날 때마다 따로 적어 두고, 이미 지난 때(from 앞)는 버린다
  const pass = new Map();                  // 곳 → [{ at, d, off, end }]
  for (let i = 0; i < coords.length - 1; i++) {
    if (cum[i + 1] < S0 - 400) continue;
    const a = coords[i], b = coords[i + 1], len = cum[i + 1] - cum[i];
    if (len <= 0) continue;
    const la0 = Math.min(a[1], b[1]) - M, la1 = Math.max(a[1], b[1]) + M, lo0 = Math.min(a[0], b[0]) - M * 1.25, lo1 = Math.max(a[0], b[0]) + M * 1.25;
    for (let cy = Math.floor(la0 / FAC_CELL); cy <= Math.floor(la1 / FAC_CELL); cy++) for (let cx = Math.floor(lo0 / FAC_CELL); cx <= Math.floor(lo1 / FAC_CELL); cx++) {
      for (const x of grid.get(cy * 100000 + cx) || []) {
        if (x.lat < la0 || x.lat > la1 || x.lon < lo0 || x.lon > lo1 || x.x !== !!xw[i]) continue;
        const p = [x.lon, x.lat], pr = projSeg(p, a, b), at = cum[i] + pr.t * len;
        if (pr.d > (x.x ? 450 : FUEL_BY)) continue;
        if (!pass.has(x)) pass.set(x, []);
        const T = pass.get(x), cur = T[T.length - 1], one = { at, d: pr.d, off: pr.d * sideOfLine(p, a, b), end: at };
        if (!cur || at - cur.end > 400) T.push(one); else if (pr.d < cur.d) T[T.length - 1] = one; else cur.end = at;
      }
    }
  }
  const best = [];                         // 먼저 지나는 때. 나중에 훨씬 가까이 지나면 그때
  for (const [x, T] of pass) { const L = T.filter(c => c.at > S0); if (L.length) best.push({ x, ...L.find(c => !L.some(o => o.d < c.d - 60)) }); }
  const out = [];
  for (const f of rests) {      // 휴게소: 07f 가 고른 것. 상표는 같은 휴게소의 주유소 줄에서
    const same = best.find(c => c.x.x && Math.abs(c.at - f.at) < 1200 && c.off > 0);
    out.push({ name: f.label + (f.toward && f.toward !== '양방향' ? `(${f.toward}방향)` : ''), addr: f.route ? `${f.route}고속도로`.replace(/(고속도로){2}$/, '$1') : '', lat: f.lat, lon: f.lon, b: same ? same.x.b : '', tel: '', x: true, q: false, src: 'rest', gas: kind === 'gas', lpg: kind === 'lpg', at: f.at, off: f.off || 1 });
  }
  for (const c of best) {
    if (c.x.x && (c.off < 8 || rests.some(f => Math.abs(f.at - c.at) < 1200))) continue;
    out.push({ ...c.x, at: c.at, off: Math.round(c.off) });
  }
  return out.sort((a, b) => a.at - b.at);
}
// 경로의 from 과 at 사이에 이미 넣은 경유지가 몇 곳인지 — 그 뒤에 넣어야 갔던 길을 되돌아가지 않는다
const fuelAfter = (route, from, at) => (route.steps || []).filter(s => s.kind === 'waypoint' && s.at > from && s.at < at).length;
// ‘가는 길’에서 지도 자료를 물어볼 자리: 고속도로가 아닌 곳만 7km 마다(그 둘레 5km), 다섯 곳까지
function fuelSpots(route, from = 0, max = 5) {
  const { coords, cum } = route, tot = cum[cum.length - 1], xw = xwayMask(route), out = [];
  let done = Math.max(0, from);
  for (let i = 0; i < coords.length - 1 && out.length < max; i++) {
    if (xw[i] || cum[i + 1] <= done) continue;
    const at = Math.max(cum[i], done), c = pointAt(coords, cum, Math.min(tot, at + 3500)).p;
    out.push({ lat: c[1], lon: c[0], at });
    done = at + 7000;
    i--;                             // 긴 한 토막 안에서도 이어서
  }
  return out;
}
async function fuelLiveWay(route, kind, from, { signal, onPart = () => {} } = {}) {
  const spots = fuelSpots(route, from);
  if (!spots.length) return;
  const errs = {}, got = await Promise.all(spots.flatMap(p => [() => fuelOsm(p, 5, signal), vwKey() ? () => fuelVw(p, kind, signal, errs) : null]).filter(Boolean)
    .map(fn => fn().then(L => { if (!(signal && signal.aborted)) onPart(L); return true; }, e => { if (signal && signal.aborted) throw e; return e; })));
  if (!got.includes(true)) throw got[0];
}

// ── 값 보기: 오피넷 앱(한국석유공사) ── (패키지 이름·앱 번호는 2026-12-24 구글 플레이·앱스토어에서 확인)
const OPINET_APP = { name: '오피넷 앱', aos: 'com.lge.opinet', ios: '373670219', c: '#00A08A' };
