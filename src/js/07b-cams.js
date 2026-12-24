// ───────────────────────── 단속 카메라 ─────────────────────────
// 자료: 경찰청·지방자치단체 「전국무인교통단속카메라표준데이터」(공공데이터포털) → tools/cameras.py 로 만든 cameras.json
// 종류: 1 신호, 2 과속, 3 신호·과속, 5 구간단속 시작, 6 구간단속 끝, 9 기타(제한속도 있음)
const CAM_KO = { 1: '신호 단속 카메라', 2: '과속 단속 카메라', 3: '신호·과속 단속 카메라', 5: '구간단속 시작', 6: '구간단속 끝', 9: '단속 카메라' };
const CAM_CELL = 0.01;
const camCell = (lat, lon) => Math.floor(lat / CAM_CELL) * 100000 + Math.floor(lon / CAM_CELL);

const CamDB = {
  ready: false, n: 0, date: '', src: '', err: '', grid: new Map(),
  load() {
    if (this.loading) return this.loading;
    // 파일로 연 화면은 옆 파일을 읽을 수 없다(브라우저 보안) → 카메라 기능 끔
    if (typeof location !== 'undefined' && /^(file|content):$/.test(location.protocol)) { this.err = 'localfile'; return (this.loading = Promise.resolve()); }
    this.loading = fetchJSON('cameras.json', { timeout: 25000 }).then(d => this.decode(d)).catch(e => { this.err = e.message || 'load'; });
    return this.loading;
  },
  decode(d) {
    const a = d.d || [], n = Math.floor(a.length / 6);
    this.lat = new Float64Array(n); this.lon = new Float64Array(n);
    this.type = new Uint8Array(n); this.lim = new Uint8Array(n); this.zone = new Uint8Array(n); this.slen = new Uint32Array(n);
    this.grid = new Map();
    let la = 0, lo = 0;
    for (let i = 0; i < n; i++) {
      la += a[i * 6]; lo += a[i * 6 + 1];
      this.lat[i] = la / 1e5; this.lon[i] = lo / 1e5;
      this.type[i] = a[i * 6 + 2]; this.lim[i] = a[i * 6 + 3]; this.zone[i] = a[i * 6 + 4];
      const sl = a[i * 6 + 5]; this.slen[i] = sl > 100000 ? sl / 1000 : sl;      // 원자료에 킬로미터가 아니라 미터로 적힌 줄(v6.9까지 천 배로 읽음)
      const k = camCell(this.lat[i], this.lon[i]);
      let arr = this.grid.get(k); if (!arr) this.grid.set(k, arr = []); arr.push(i);
    }
    this.n = n; this.date = d.date || ''; this.src = d.src || ''; this.ready = true;
  },
};

// 그 거리(at)에서 달리는 단계(고속도로인지·길 이름을 볼 때)
function camStep(route, at) {
  const s = route.steps;
  if (!s || !s.length) return null;
  let lo = 0, hi = s.length - 1, k = 0;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m].at <= at) { k = m; lo = m + 1; } else hi = m - 1; }
  return s[k];
}
const CAM_XW = /고속도로|고속국도/;
// 고속도로를 달리는데 곁 일반도로의 카메라인가(v7.0). 자료에는 어느 길의 카메라인지가 없어, 곁길 카메라가 30 m 안에 들어오면
// 고속도로에서 ‘어린이 보호구역, 제한속도 30’이라고 알렸다. 고속도로에는 신호등이 없고, 제한속도가 60 이하인 곳도 없다.
// 차로 밖(오른쪽 18 m 너머)에 있는 것은 고속도로에만 있는 제한속도(100 이상)일 때만
function camBeside(st, t, lim, off) {
  if (!st || !(st.hw || CAM_XW.test(st.name || ''))) return false;
  if (t === 1 || t === 3) return true;
  return CAM_XW.test(st.name || '') && lim > 0 && (lim <= 60 || (off > 18 && lim < 100));
}
const CAM_LEAVE = new Set(['exit', 'ramp', 'turn', 'uturn', 'roundabout']);
const SEC_MAX = 25000;        // 구간 길이를 모를 때 짝을 찾는 거리(자료에서 가장 긴 구간은 18.6 km)
// 구간단속 시작점(k 번째)의 끝을 찾는다. opp: 반대 차로 쪽에 있는 구간단속 지점들
function pairSection(out, k, opp) {
  const c = out[k], want = c.slen || 0;
  let next = null;            // 길이를 모를 때 끝보다 먼저 나온 다른 시작점
  for (let m = k + 1; m < out.length; m++) {
    const e = out[m], gap = e.d - c.d;
    if (gap > (want ? want * 1.4 + 800 : SEC_MAX)) break;
    if (gap <= 200) continue;
    if (e.t === 5 && !want) { next = e; break; }
    if (e.t !== 6 || (!want && e.slen && (gap > e.slen * 1.4 + 800 || gap < e.slen * 0.5))) continue;   // 길이가 맞지 않는 끝은 다른 구간의 것
    c.endD = e.d; e.paired = true; return;
  }
  if (want) { c.endD = c.d + want; c.byLen = true; return; }
  // 시작과 끝이 둘 다 ‘시작’으로 적힌 곳: 반대 방향 자료가 이 자리에 끝, 저 자리에 시작을 그 길이로 적었으면 뒤의 것이 끝이다
  if (!next || next.slen || next.lim !== c.lim) return;
  const gap = next.d - c.d;
  if (opp.some(o => o.t === 6 && o.slen && Math.abs(o.d - c.d) < 600 && gap > o.slen * 0.6 && gap < o.slen * 1.15 + 600
    && opp.some(p => p.t === 5 && p.slen === o.slen && Math.abs(p.d - next.d) < 600))) { c.endD = next.d; next.t = 6; next.paired = true; }
}
// 경로 위 카메라 찾기: 경로선에서 오른쪽 30m·왼쪽 9m 안(반대 차로 카메라는 대개 왼쪽 멀리 있음)
function camsForRoute(route, { signal = true } = {}) {
  if (!CamDB.ready || !route) return [];
  const { coords, cum } = route;
  const best = new Map();
  const M = 0.0004;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i], b = coords[i + 1], L = cum[i + 1] - cum[i];
    if (L <= 0) continue;
    const la0 = Math.min(a[1], b[1]) - M, la1 = Math.max(a[1], b[1]) + M, lo0 = Math.min(a[0], b[0]) - M, lo1 = Math.max(a[0], b[0]) + M;
    for (let cy = Math.floor(la0 / CAM_CELL); cy <= Math.floor(la1 / CAM_CELL); cy++) {
      for (let cx = Math.floor(lo0 / CAM_CELL); cx <= Math.floor(lo1 / CAM_CELL); cx++) {
        const arr = CamDB.grid.get(cy * 100000 + cx);
        if (!arr) continue;
        for (const j of arr) {
          const p = [CamDB.lon[j], CamDB.lat[j]];
          if (p[1] < la0 || p[1] > la1 || p[0] < lo0 || p[0] > lo1) continue;
          const pr = projSeg(p, a, b);
          if (pr.d > 32) continue;
          const cur = best.get(j);
          if (!cur || pr.d < cur.dist) best.set(j, { d: cum[i] + pr.t * L, dist: pr.d, off: pr.d * sideOfLine(p, a, b) });
        }
      }
    }
  }
  const list = [], opp = [];
  for (const [j, v] of best) {
    const t = CamDB.type[j], lim = CamDB.lim[j];
    if (v.off < -9 && (t === 5 || t === 6)) opp.push({ d: v.d, t, slen: CamDB.slen[j] });
    if (v.off < -9 || v.off > 30) continue;
    if (t === 1 && !signal) continue;
    if (camBeside(camStep(route, v.d), t, lim, v.off)) continue;
    list.push({ i: j, d: v.d, off: v.off, t, lim, zone: CamDB.zone[j], slen: CamDB.slen[j], lon: CamDB.lon[j], lat: CamDB.lat[j] });
  }
  list.sort((x, y) => x.d - y.d);
  const out = [];
  for (const c of list) { const p = out[out.length - 1]; if (p && p.t === c.t && c.d - p.d < 60) continue; out.push(c); }
  // 구간단속: 시작점과 경로 위의 끝점을 짝짓기(없으면 자료의 구간 길이로). 끝을 모르면 시작만 알린다
  for (let k = 0; k < out.length; k++) if (out[k].t === 5) pairSection(out, k, opp);
  // 끝까지 가지 않고 그 길에서 나가면(출구·회전) 거기서 구간 표시를 그친다
  for (const c of out) if (c.byLen) {
    const st = camStep(route, c.d), nm = (st && st.name) || '';
    const x = (route.steps || []).find(s => s.at > c.d && s.at < c.endD && (CAM_LEAVE.has(s.kind) || (s.kind === 'fork' && s.name !== nm)));
    if (x) c.leave = x.at;
  }
  return out.filter(c => c.t !== 6 || c.paired);
}

// more: 바로 뒤에 붙은 카메라들, slow: 지금 속도가 제한속도를 넘음
function camPhrase(c, dist, { more = [], slow = false } = {}) {
  const dw = distWords(dist);
  const lim = c => (c.lim ? '. 제한속도 ' + c.lim + '킬로미터입니다' : '');
  const sec = c => `구간단속 시작입니다. 제한속도 ${c.lim}킬로미터${c.endD ? ', 구간 길이 ' + distWords(c.endD - c.d) : ''}입니다`;
  const what = c => (c.t === 5 ? sec(c) : c.t === 6 ? '구간단속 종료 지점입니다' : (CAM_KO[c.t] || '단속 카메라') + '입니다' + lim(c));
  const zone = c.t === 5 || c.t === 6 ? '' : c.zone === 2 ? '어린이 보호구역, ' : c.zone === 1 ? '노인 보호구역, ' : '';
  return `${zone}${dw} 앞 ${what(c)}${more.map(m => '. 이어서 ' + what(m)).join('')}${slow ? '. 속도를 줄이세요' : ''}`;
}

// 안내 중 카메라 알림·구간단속 평균 속도·제한속도 초과 경고
// 말하는 차례(v7.0): 카메라를 먼저 알리고, 그때 이미 빠르면 그 말끝에 ‘속도를 줄이세요’. 알린 뒤에 빨라지면 따로 한 번.
// 어느 말도 앞의 말(회전 안내)을 끊지 않는다 — v6.9 까지는 600 m 앞에서 경고부터 하며 하던 말을 지웠다
const CAM_TIGHT = 80;         // 이 안에 붙어 있는 카메라는 지나고 나서 알리면 늦다 → 앞의 것과 함께
const SEC_SAY = 1000;         // 구간 평균 속도 경고는 이만큼 들어선 뒤부터(들어서자마자는 ‘제한속도를 넘었습니다’가 있다)
const SEC_AGAIN = 3000;       // 구간 평균이 계속 넘으면 이만큼 더 가서 다시 알린다
class CamGuide {
  constructor(cams, o) { this.c = cams; this.o = o; this.k = 0; this.said = new Set(); this.warned = new Set(); this.sec = null; }
  say(t, opt) { if (this.o.speak) this.o.speak(t, opt); }
  // est: 터널 등에서 경로 위 추정 위치·마지막 속도로 부를 때. 속도를 잰 것이 아니므로 속도 경고·구간 평균 속도는 하지 않고,
  // 구간단속 끝은 실제 위치로 지난 뒤에만 알린다(추정이 앞서 있으면 아직 구간 안일 수 있다)
  update(d, v, now, est = false) {
    const set = this.o.settings ? this.o.settings() : {};
    const kmh = v * 3.6, warn = set.overWarn !== false && !est;
    while (this.k < this.c.length && this.c[this.k].d < d - 15) {
      const c = this.c[this.k++], past = d - c.d;
      // 여기는 카메라를 15 m 넘게 지난 뒤다 → 지난 때를 거슬러 셈한다(지금부터 재면 평균이 실제보다 높게 나온다).
      // 추정으로 들어선 구간, 위치가 끊겼다가 한참 지나서 잡힌 구간은 평균을 내지 않는다
      if (c.t === 5 && c.endD && !this.sec) this.sec = { id: c.i, lim: c.lim, end: c.endD, leave: c.leave || 0, d0: c.d, t0: now - past / Math.max(v, 3) * 1000, est: est || past > 400 };
    }
    let sec = null;
    if (this.sec) {
      const s = this.sec;
      const avg = s.est ? 0 : (d - s.d0) / Math.max(1, (now - s.t0) / 1000) * 3.6;
      if (d >= s.end && !est) {
        if (set.camVoice !== false) this.say(`구간단속이 끝났습니다${avg > 5 && d - s.d0 > 500 ? '. 평균 속도는 ' + Math.round(avg) + '킬로미터였습니다' : ''}`);
        this.sec = null;
      } else if (s.leave && d >= s.leave && !est) this.sec = null;      // 구간 끝 앞에서 그 길을 나감
      else {
        sec = { lim: s.lim, avg: !est && !s.est && d - s.d0 > 300 ? avg : null, left: Math.max(0, s.end - d) };
        if (sec.avg && sec.avg <= s.lim) s.warnAt = null;       // 내려왔다가 다시 넘으면 다시 알린다
        if (sec.avg && sec.avg > s.lim + 1 && d - s.d0 >= SEC_SAY && warn && (s.warnAt == null || d - s.warnAt >= SEC_AGAIN)) {
          this.say(s.warnAt == null ? '구간 평균 속도가 제한속도를 넘었습니다. 속도를 줄이세요' : '구간 평균 속도가 아직 제한속도보다 높습니다'); s.warnAt = d;
        }
      }
    }
    const c = this.c[this.k];
    const ahead = c ? { cam: c, dist: c.d - d } : null;
    const near = ahead && ahead.dist <= ((c.lim >= 80 || kmh >= 70) ? 600 : 300) + v * 2;       // 알릴 거리에 들어옴
    if (near && set.camVoice !== false && !this.said.has(c.i) && ahead.dist > 40) {
      const grp = [c], more = [];
      let low = c.lim;
      for (let j = this.k + 1; j < this.c.length && this.c[j].d - c.d < CAM_TIGHT; j++) {
        const m = this.c[j];
        grp.push(m);
        if (m.t === 5 || (m.t !== 6 && m.lim && m.lim !== c.lim)) { more.push(m); low = low ? Math.min(low, m.lim) : m.lim; }     // 제한속도가 같은 보통 단속은 하나로 친다
      }
      const slow = warn && low > 0 && kmh > low + 3;
      for (const x of grp) { this.said.add(x.i); if (slow) this.warned.add('c' + x.i); }
      this.say(camPhrase(c, ahead.dist, { more, slow }));
    }
    const limNow = sec ? sec.lim : (near && c.lim) || 0;
    const over = !est && limNow > 0 && kmh > limNow + 3;
    if (over && warn) {
      const key = sec ? 's' + this.sec.id : 'c' + c.i;
      if (!this.warned.has(key)) { this.warned.add(key); this.say('제한속도를 넘었습니다. 속도를 줄이세요'); }
    }
    return { ahead: ahead && ahead.dist < 1000 ? ahead : null, limNow, over, sec };
  }
}
