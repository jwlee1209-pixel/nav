// ───────────────────────── 검색 결과를 가까운 순으로(v6.7) ─────────────────────────
// 검색 서버는 거리순으로 주지 않는다.
//  · 브이월드: 거리를 보지 않고 전국에서 15곳. 차례를 정하는 항목도 없다(네모 bbox 로 좁힐 수는 있음)
//  · Photon  : 11km 안은 거의 같은 거리로 보고(zoom 기본값) 이름이 맞는 정도로 12곳
// 그래서 지점이 많은 이름(커피집·마트·은행)을 찾으면 받은 몇 곳 안에 정작 가까운 곳이 없다. 줄만 다시 세워서는 안 되고,
// 현재 위치를 가운데 둔 네모 안에서 한 번 더 찾아 모은 다음 거리로 줄 세운다.
// 부산역·○○경찰서처럼 한 곳뿐인 이름은 더 찾지 않고, 그곳을 맨 위에 둔 채 나머지만 가까운 순으로.
const NEAR_SHOW = 20;      // 가까운 순으로 보여 주는 수
const NEAR_KEEP = 40;      // 저장해 두는 수(조금 움직인 뒤 다시 볼 때 새 위치로 줄 세운다)
const NEAR_WANT = 10;      // 이만큼 찾을 때까지 네모를 넓힌다
const NEAR_FILL = 60;      // 너무 많아 다 못 받으면 네모 안에 이만큼 들 크기로 줄인다

// 가운데에서 동서남북으로 km 만큼 떨어진 네모 [서, 남, 동, 북]
const boxAt = (p, km) => { const a = km / 111.2, b = a / Math.cos(p.lat * RAD); return [p.lon - b, p.lat - a, p.lon + b, p.lat + a]; };
const boxText = b => b.map(v => v.toFixed(4)).join(',');
const gap = (a, b) => hav([a.lon, a.lat], [b.lon, b.lat]);

// ── 이름 견주기 ──
const fold = s => squash(s).replace(/[.,·()[\]\-_/&'"’]/g, '');
const foldWords = q => String(q || '').split(/\s+/).map(fold).filter(Boolean);
const isStop = p => /정류장|정류소|출입구|진출입/.test(`${p.name} ${p.cat || ''}`);
const placeOnly = q => (/정류|출입구/.test(q) ? () => true : p => !isStop(p));      // 정류장·출입구를 찾는 것이 아니면 빼고 봄
// 검색어의 낱말이 이름·주소에 모두 들어 있나. 글자가 달라 견줄 수 없으면(한글로 찾았는데 영문 이름) 맞는 것으로 본다
function hasWords(p, words) {
  const hay = fold([p.name, p.addr, p.cat].filter(Boolean).join(' ')), ko = hasHangul(p.name);
  return words.every(w => hay.includes(w) || (hasHangul(w) ? !ko : ko && !/[0-9a-z]/i.test(p.name)));
}
// 이름이 검색어와 같은가. 관공서는 앞에 시·도 이름이 붙고(서울강남경찰서 = 강남경찰서), 지도 자료의 역은 ‘역’이 빠져 있다(강남 = 강남역)
// 시·도 이름을 떼고 견주는 것은 네 글자부터(‘공항’을 찾는데 제주공항을 같은 이름으로 보지 않게)
const PROV = /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)(특별자치시|특별자치도|특별시|광역시|도)?/;
function sameName(p, k) {
  const n = fold(p.name);
  return n === k || (k.length > 3 && n.replace(PROV, '') === k) || (p.cat === '역' && n + '역' === k);
}
// 검색어 바로 뒤에 24·25가 붙어 다른 가게가 된 이름(이마트를 찾는데 이마트24). ‘24시’·‘24호점’은 같은 가게
function otherName(p, k) {
  const n = fold(p.name), i = n.indexOf(k);
  return i >= 0 && /^2[45](?!\d|시|호|층|번|관|단지|차|동|가)/.test(n.slice(i + k.length));
}
// 서로 m 미터 넘게 떨어진 자리가 몇 군데인지
function spots(list, m) {
  const out = [];
  for (const p of list) if (!out.some(o => gap(o, p) <= m)) out.push(p);
  return out.length;
}
// 여러 곳에 있는 이름인가(커피집·약국·시청) — 한 곳뿐인 이름(부산역·○○경찰서)이면 거짓. match = 검색 서버가 준 차례
function manyPlaces(q, match) {
  const L = match.filter(placeOnly(q)).slice(0, 10), k = fold(q);
  if (L.length < 2) return false;
  if (spots(L.filter(p => sameName(p, k)), 500) >= 3) return true;                                     // 같은 이름이 세 군데
  const br = L.filter(p => /.(점|지점)$/.test(p.name) && foldWords(q).some(w => fold(p.name).includes(w)));
  if (br.length * 2 >= L.length && spots(br, 200) >= 2) return true;                                    // ‘○○점’이 반을 넘음
  return spots(L, 3000) >= 3 && L.filter(p => gap(L[0], p) <= 3000).length < L.length * 0.7;            // 세 군데 넘게 흩어져 있음
}

// ── 둘레 찾기 ── ask(km) → { items, total(모르면 0), full(더 있는데 다 못 받음) }. 네모를 줄이고 넓히며 몇 번 묻는다.
// 돌려주는 km: 이 거리 안은 빠짐없이 받았다(0 = 너무 많아 끝내 다 받지 못함)
async function around(ask, km, ok, signal, errs, tries = 4) {
  const items = [], end = Date.now() + 5000;
  let lo = 0, hi = Infinity;                       // 다 받은 가장 큰 네모, 다 못 받은 가장 작은 네모
  for (let i = 0; i < tries && Date.now() < end; i++) {
    let r;
    try { r = await ask(km); } catch (e) { if (signal && signal.aborted) throw e; errs.near = true; break; }
    items.push(...r.items);
    if (r.full) {
      hi = km;
      km = Math.max(km * clamp(r.total ? Math.sqrt(NEAR_FILL / r.total) : 0.4, 0.1, 0.8), lo ? Math.sqrt(lo * hi) : 0.3);
    } else {
      lo = km;
      if (r.items.filter(ok).length >= NEAR_WANT || km >= 40) break;
      km = hi < Infinity ? Math.sqrt(lo * hi) : km * 5;
    }
    if (lo && hi / lo < 1.5) break;                // 더 나눠 봐야 달라지지 않는다
  }
  return { items, km: lo };
}

// 처음 받은 곳들(match)에 현재 위치 둘레에서 더 찾은 곳들을 모은다. 서버가 되지 않으면 있는 것만
async function nearPool(q, match, near, signal, errs) {
  const words = foldWords(q), k = fold(q), real = placeOnly(q), ok = p => hasWords(p, words) && !otherName(p, k) && real(p), jobs = [], vw = vwKey() && !errs.vw;
  const add = (ask, km, tries) => jobs.push(around(ask, km, ok, signal, errs, tries));
  if (vw) add(km => vworldIn(q, boxAt(near, km), signal), 10, 4);
  if (!errs.list.has('Photon')) add(km => photonFetch(q, near, signal, km), 5, 3);
  else {                                           // Photon 이 되지 않으면 Nominatim 으로. 이 결과는 저장하지 않고 다음에 다시 찾는다
    errs.near = true;
    if (!vw && !errs.list.has('Nominatim')) add(km => nominatimIn(q, boxAt(near, km), signal), 5, 2);
  }
  const got = await Promise.all(jobs);
  // 네모 안에 없으면 서버가 비슷한 이름을 주기도 한다 → 검색어가 들어 있는 곳만
  const all = mergePlaces(match, got.flatMap(g => g.items).filter(p => hasWords(p, words)));
  // 빠짐없이 받은 거리 안에 넉넉히 있으면 거기까지만(그 밖은 사이사이 빠진 곳이 있어 차례가 맞지 않는다)
  const in_ = all.filter(p => gap(near, p) <= (got.length ? got[0].km : 0) * 1000);
  return in_.filter(ok).length >= NEAR_WANT ? in_ : all;
}

// 같은 곳인가: 이름이 같고 50m 안. 브이월드의 ‘○○커피 중앙점’과 지도의 ‘○○커피’처럼 한쪽이 다른 쪽을 품으면 100m 안
function samePlace(a, b) {
  const d = gap(a, b), x = normName(a.name), y = normName(b.name);
  if (d >= 100 || !x || !y || isStop(a) !== isStop(b)) return false;
  return a.src === 'vworld' && b.src !== 'vworld' ? x.includes(y) || y.includes(x) : x === y && d < 50;
}
// 브이월드(지점 이름이 있음)를 앞에 두고 하나로
function mergePlaces(...lists) {
  const out = [], all = lists.flat();
  for (const p of [...all.filter(x => x.src === 'vworld'), ...all.filter(x => x.src !== 'vworld')]) if (!out.some(o => samePlace(o, p))) out.push(p);
  return out;
}

// ── 줄 세우기 ── [맨 위에 둘 곳], 이름이 맞는 곳을 가까운 순으로, 이름이 덜 맞는 곳·정류장을 가까운 순으로
const LAND = /역$|공항|터미널|학교|대학|병원|공원|관광|명소|유적|박물관|미술관|문화시설|공연장|경기장|체육|골프장|해수욕장|해변|^산$|^섬$|호수|동물원|테마파크|전망대|관공서|청$|법원|경찰|시장$|백화점|쇼핑몰|휴게소|IC·JC|^시$|시·군|마을|^동$|도서관/;
function nearOrder(q, pool, match, many, near) {
  const words = foldWords(q), k = fold(q), real = placeOnly(q);
  const L = pool.map(p => ({ p, r: hasWords(p, words) && !otherName(p, k) && real(p) ? 0 : 1, d: gap(near, p) }))
    .sort((a, b) => a.r - b.r || a.d - b.d).map(x => x.p);
  const named = match.filter(p => real(p) && sameName(p, k));
  const one = named.length > 0 && named.every(p => gap(p, named[0]) <= 2000);      // 이름이 똑같은 곳이 한 군데뿐
  const top = one && (!many || LAND.test(named[0].cat || '')) ? named[0] : many ? null : match.find(real) || match[0];
  if (!top) return { list: L, top: null };
  return { list: [top, ...L.filter(p => p !== top && !samePlace(top, p) && !samePlace(p, top))], top };
}

// 찾아 둔 결과를 지금 위치에 맞춰 줄 세운다. { items(지금 보여 줄 차례), near(가까운 순), match(잘 맞는 순), order, … }
function arrange(res, near) {
  const match = withDistance(res.match, near), base = { note: res.note, used: res.used, match };
  if (!near || res.byAddr || match.length < 2) return { ...base, items: match };
  const { list, top } = nearOrder(res.q, withDistance(res.pool || res.match, near), match, res.many, near);
  const L = list.slice(0, NEAR_SHOW);
  return { ...base, items: L, near: L, order: 'near', more: list.length > L.length, pinned: !!top && L.some(p => p.dist < top.dist),
    // 지도에 담을 곳: 맨 위에 둔 곳이 있으면 그 둘레(전국이 보이지 않게), 아니면 가까운 여덟 곳
    view: (top ? L.filter(p => gap(top, p) <= 5000) : L).slice(0, 8) };
}
