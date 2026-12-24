// ───────────────────────── 길 안내 엔진 ─────────────────────────
// 위치(GPS 또는 모의 주행)를 받아 경로 위 진행 위치를 찾고, 다음 회전·음성 안내·이탈·도착을 판단한다.

// 경로까지 거리의 추세(초속 m, 최소제곱 기울기): h = [[시각 ms, 거리 m], …]. 5초·4점이 안 되면 null
function distTrend(h) {
  const n = h.length;
  if (n < 4 || h[n - 1][0] - h[0][0] < 5000) return null;
  let st = 0, sd = 0, stt = 0, std = 0;
  for (const [t, d] of h) { const x = (t - h[0][0]) / 1000; st += x; sd += d; stt += x * x; std += x * d; }
  const den = n * stt - st * st;
  return den > 0 ? (n * std - st * sd) / den : null;
}

// 가지 않은 길을 볼 안내(v5.4): 길을 고르는 곳 — 회전·진출로·출구·갈림길(유턴·회전교차로·합류는 빼고)
const SKIP_KINDS = new Set(['turn', 'ramp', 'exit', 'fork']);

// 기록한 길로 이은 곳(v6.2, route.zones — 단지 안쪽 길·지도에 없는 길): 경로에서 이만큼(m) 떨어질 때까지는 다시 찾지 않는다. 지도가 모르는 곳이라
// 다시 찾아도 바깥으로 도는 길만 나오고, 그 안의 길은 운전하는 사람이 안다
const ZONE_TOL = 120;
// 도착지 곁(끝에서 25m 안 등)을 도착으로 보는 것은 남은 길이 이만큼(m) 안일 때만(v7.3). 걷기는 길 건너편도 다 온 것이라 넉넉히
const END_LEFT = 70, END_LEFT_W = 150;

class Guide {
  constructor(route, o) {
    this.r = route;
    this.o = o;                       // {speak(text,{urgent}), event(name,data), settings(), corr, destName, rerouted, mode}
    // 자전거(v6.3, B)도 도보(W)처럼: 나란한 길로 가도 멀어지지 않으면 그대로 안내, 벗어나면 그 자리에서 새로. 거리만 자전거 빠르기에 맞춘다
    this.B = o.mode === 'bike' || route.mode === 'bike';
    this.W = this.B || o.mode === 'walk' || route.mode === 'walk';   // 도보: 느린 속도에 맞춘 거리·판정
    this.total = route.cum[route.cum.length - 1];
    this.d = 0;
    this.matched = false;
    this.ptr = 0;
    this.done = new Map();
    this.offN = 0; this.offT = 0; this.rerouting = false; this.lastReroute = o.lastReroute || 0;
    this.arrived = false;
    this.lastFix = null; this.heading = null; this.speed = 0;
    // GPS 가 약할 때(터널·지하차도): 믿을 수 없는 위치는 버리고 경로 위에서 속도로 추정해 나아간다
    this.good = null;        // 마지막으로 믿은 위치 { t, d, v }
    this.coast = null;       // 추정 주행 { t0, d0, v, last, stop }
    this.farN = 0;           // 정확하다는데 멀리 튄 위치가 이어진 횟수(정말 다른 길로 갔는지)
    this.graceUntil = 0;     // GPS 가 돌아온 직후: 이탈 판정을 조금 늦춘다
    this.visited = new Set();
    this.traveled = 0;
    this.started = false;
    // 도보(v5.2): 경로 밖 지켜보기(wo), 가장 멀리 간 곳(dMax — 거꾸로 걷는지), 경로까지 떨어진 거리를 말했는지, 돌아서라는 말
    this.wo = null; this.dMax = 0; this.saidGap = false; this.turnHint = false;
    this.openMs = 0; this.openT = null;      // 시작하는 말의 길이(ms, 어림)와 말하기 시작한 때(v7.3)
    this.hold = false;       // 대여소 자전거(v6.3): 대여소에서 자전거를 빌리거나 반납하는 동안에는 다음 회전을 말하지 않는다(13f-bike 가 켜고 끈다)
  }

  say(text, opt = {}) { this.o.speak && this.o.speak(text, opt); }
  // 시작하는 말. 길이를 적어 두어, 바로 뒤의 ‘잠시 후’가 그 말을 끊지 않고 이어서 나오게 한다(announce)
  open(text) { this.openMs = sayMs(text, ((this.o.settings && this.o.settings()) || {}).voiceRate); this.say(text); }
  ev(name, data) { this.o.event && this.o.event(name, data); }

  intro() {
    if (this.started) return;
    this.started = true;
    if (this.o.quiet) return;   // 도보: 앞 경로와 같은 곳에서 시작하는 경로로 거듭 다시 찾았을 때는 말없이
    if (this.o.introSay) { this.open(this.o.introSay); return; }   // 대여소 자전거(v6.3): 구간마다 할 말이 따로 있다
    // 다시 찾은 경로: 원래 경로·기록한 길로 되돌아가는 길이면 그 말(rerouted 가 글), 아니면 ‘새 경로’
    if (this.o.rerouted) { this.open(typeof this.o.rerouted === 'string' ? this.o.rerouted : '새 경로로 안내합니다'); return; }
    const corr = this.o.corr || 1;
    const dn = this.o.destName ? `${this.o.destName}까지 ` : '';
    const dur = fmtDur(this.o.totalDur || this.r.duration * corr), what = this.B ? '자전거' : this.W ? '도보' : '경로';
    // 첫 회전이 가까우면 짧게(v7.3): 거리·시간까지 말하는 사이에 ‘잠시 후’가 끼어들어 말이 중간에 끊겼다(거리·시간은 화면에 있다).
    // 떠나자마자 돌아야 하면 더 짧게
    const first = this.r.steps.find(s => s.voice), D = first && first.kind !== 'arrive' ? first.at : Infinity;
    if (D < (this.W && !this.B ? 15 : 25)) this.open('안내를 시작합니다');
    else if (D < (this.B ? 90 : this.W ? 45 : 150)) this.open(`${dn}${what} 안내를 시작합니다`);
    else this.open(`${dn}${what} 안내를 시작합니다. ${distWords(this.total)}, ${this.B ? '자전거로 ' : this.W ? '걸어서 ' : ''}약 ${dur} 걸립니다`);
  }

  match(p, hd, v) {
    const { coords, cum } = this.r, n = coords.length;
    let i0 = 0, i1 = n - 2;
    const c = this.coast;
    if (this.matched && c) {
      i0 = Math.max(0, locate(cum, Math.min(c.d0, this.d) - 80));
      i1 = Math.min(n - 2, locate(cum, this.d + 300 + v * 15 + (this.d - c.d0) * 0.6) + 1);
    } else if (this.matched && this.offN === 0) {
      i0 = Math.max(0, locate(cum, this.d - 60));
      i1 = Math.min(n - 2, locate(cum, this.d + 300 + v * 15) + 1);
    }
    let best = null;
    for (let i = i0; i <= i1; i++) {
      const L = cum[i + 1] - cum[i];
      if (L <= 0) continue;
      const pr = projSeg(p, coords[i], coords[i + 1]);
      let cost = pr.d;
      if (hd != null && v > 3) {
        const dh = Math.abs(angDiff(brg(coords[i], coords[i + 1]), hd));
        if (dh > 110) cost += 50; else if (dh > 60) cost += 15;
      } else if (this.W && hd != null && v > 0.6 && Math.abs(angDiff(brg(coords[i], coords[i + 1]), hd)) > 120) {
        cost += 30;   // 도보: 갔다가 되돌아오는 길에서 걷는 방향과 반대쪽 길에 맞추지 않게(길 건너기 같은 옆 걸음은 그대로)
      }
      if (this.matched && !c) {
        const along = cum[i] + pr.t * L;
        if (along < this.d - 40) cost += 30;              // 뒤로 크게 튀는 매칭 억제
      } else if (!this.matched && !this.W) cost += Math.min(40, (cum[i] + pr.t * L) * 0.05);   // 처음에는 비슷하게 가까우면 경로 앞쪽(단지를 나와 그 곁을 도는 경로, v6.2)
      if (!best || cost < best.cost) best = { i, along: cum[i] + pr.t * L, dist: pr.d, cost };
    }
    return best;
  }

  // 믿을 수 없는 위치: 정확도가 나쁘거나(터널 안의 기지국 위치 등), 그사이 갈 수 없을 만큼 멀리 튄 위치
  // 돌려주는 값: false = 믿음, true = 경로를 따라 추정, 'hold' = 그 자리에서 기다림, 'weakoff' = 경로에서 확실히 멀 때만 이탈 쪽으로 셈
  weakFix(p, acc, now, fix = {}) {
    if (this.W || !this.matched || this.arrived) return false;
    // 정확한 위치로 경로 밖을 지켜보는 중(정말 벗어나는 중일 수 있다)이거나 다시 찾는 중에 흐린 위치가 오면
    // 추정하지도, 그 위치로 옮기지도 않는다
    const off = this.offN > 0 || this.rerouting;
    // 위성 위치(속도·방향이 함께 온다 — 기지국·와이파이로 잡은 위치에는 없다)는 정확도 100m 까지 믿는다(v5.4): 터널을 나와 위성이
    // 덜 잡힌 동안에도 회전을 했는지·다른 길로 갔는지 알 수 있게. 예전에는 50m 보다 나쁘면 모두 버리고 경로를 따라 추정만 해,
    // 그동안 다른 길로 돌아도 차는 경로 위 회전 지점에서 기다렸다(멀리 튄 위치는 아래에서 그대로 거른다)
    const sat = acc <= 100 && isFinite(fix.speed) && fix.speed > 1 && fix.heading != null && isFinite(fix.heading);
    // 벗어나는 중에 온 조금 흐린 위치(정확도 100m 안)는 경로에서 확실히 멀면 이탈 쪽으로 센다(weakOff) — 터널을 막 나와
    // 정확도가 오락가락할 때 그런 위치마다 기다리면 다시 찾기가 한참 늦어진다
    if (acc > 50 && !sat) { this.farN = 0; return off ? (acc <= 100 && !this.rerouting ? 'weakoff' : 'hold') : true; }
    if (off) { this.farN = 0; return false; }   // 그때 먼 위치는 예전처럼 이탈 쪽으로 센다
    const g = this.good;
    const exp = pointAt(this.r.coords, this.r.cum, this.d).p;   // 지금 있을 것으로 보는 곳(추정 중이면 추정 위치)
    const dt = g ? Math.max(1, (now - g.t) / 1000) : 1;
    const v = Math.max(g ? g.v : this.speed, 8);
    const allow = acc + 80 + v * dt * (this.coast ? 0.6 : 1.5);
    if (hav(p, exp) <= allow) { this.farN = 0; return false; }
    this.farN++;
    return this.farN < 3;   // 정확한 먼 위치가 세 번 이어지면 정말 다른 길로 간 것으로 본다
  }

  // 추정 주행: 마지막으로 믿은 속도로 경로를 따라 나아간다(멈춰 있었으면 그대로). 4분·4km 까지.
  // 첫 회전 지점까지만 간다: 그 회전을 했는지는 GPS 가 돌아와야 알 수 있으므로 그다음 안내를 앞질러 하지 않는다
  dead(now, acc, raw) {
    const g = this.good;
    if (!this.coast) {
      const d0 = this.d;
      const turn = this.r.steps.find(x => x.voice && x.at > d0 + 1);
      // 회전 지점 바로 앞(1m)에서 멈춰 기다린다: 화면에는 그 회전이 계속 다음 안내로 남고, 차와 지도는 회전하기 전 방향 그대로
      this.coast = { t0: now, d0, v: g && now - g.t < 15000 ? g.v : this.speed, last: g ? Math.max(g.t, now - 5000) : now, cap: Math.min(turn ? turn.at - 1 : Infinity, this.total - 30) };
    }
    const c = this.coast;
    const dt = Math.max(0, (now - c.last) / 1000);
    c.last = now;
    c.stop = now - c.t0 > 240000 || this.d - c.d0 > 4000;
    if (!c.stop && c.v >= 2.5) this.d = Math.max(this.d, Math.min(this.d + c.v * dt, c.cap));
    c.hold = this.d >= c.cap - 0.5;
    this.offN = 0; this.offT = 0;
    return this.after(now, { on: false, est: true, frozen: c.stop || c.v < 2.5 || c.hold, p: raw, acc: acc == null ? 999 : acc });
  }

  // 위치가 한동안 안 들어올 때(터널) 1초마다 부른다
  tick(now = Date.now()) {
    if (this.W || !this.matched || this.arrived || this.rerouting || this.offN > 0) return null;
    if (!this.coast) {
      if (this.lastFix && now - this.lastFix.t < 2000) return null;
      if (!this.good || (this.lastFix && this.lastFix.t - this.good.t > 1500)) return null;   // 마지막 위치가 경로 위였을 때만
    }
    return this.dead(now, null, null);
  }

  update(fix) {
    const p = [fix.lon, fix.lat];
    const now = fix.t || Date.now();
    const wk = this.weakFix(p, fix.acc || 10, now, fix);
    if (wk === 'weakoff') { const st = this.weakOff(p, fix, now); if (st) return st; }
    // 흐린 위치는 그 자리에서 기다린다. 기다린 것만으로 이탈 판정을 더 늦추지는 않는다(v5.4 — 예전에는 그때마다 10초씩 늦춰
    // 터널을 나와 정확도가 오락가락하면 다른 길로 돌아도 한참 다시 찾지 않았다)
    if (wk === 'hold' || wk === 'weakoff') return this.after(now, { on: false, shown: this.shownP || p, p, acc: fix.acc || 10 });
    if (wk) return this.dead(now, fix.acc || 10, p);
    let v = fix.speed;
    if ((v == null || !isFinite(v)) && this.lastFix) {
      const dt = (now - this.lastFix.t) / 1000;
      if (dt > 0.2) v = hav([this.lastFix.lon, this.lastFix.lat], p) / dt;
    }
    v = isFinite(v) && v >= 0 ? v : 0;
    this.speed = this.lastFix ? this.speed * 0.35 + v * 0.65 : v;
    const W = this.W;
    let hd = (fix.heading != null && isFinite(fix.heading) && v > (W ? 0.6 : 1.5)) ? fix.heading : null;
    if (this.lastFix) {
      const moved = hav([this.lastFix.lon, this.lastFix.lat], p);
      this.traveled += Math.min(moved, 500);
      if (hd == null && moved > (W ? 3 : 4)) hd = brg([this.lastFix.lon, this.lastFix.lat], p);
    }
    this.lastFix = { ...fix, t: now };

    const acc = fix.acc || 10;
    const m = this.match(p, hd, v);
    // 진행 방향이 곁의 경로와 크게 다르면(안내와 다른 쪽으로 돌았다) 조금 더 가까이에서도 경로 밖으로 본다(v5.4)
    const thr = W ? clamp(acc + 15, 25, 50) : this.awayDir(m, hd, v) ? clamp(acc + 10, 22, 70) : clamp(acc + 20, 30, 70);
    // 도보: 경로 위라도 거꾸로 걷는 중이면(가장 멀리 간 곳보다 40m 넘게 뒤로) 경로 밖처럼 다룬다
    const rev = W && !!m && this.wrongWay(m, hd, v);
    const on = !!m && m.dist <= thr && !rev;
    let shown = p, routeBrg = null, near = false, link = null;
    // 믿을 만한 위치가 다시 들어오면 추정을 끝낸다. 경로 밖이면 잠깐 지켜본 뒤 이탈로 본다
    const wasCoast = !!this.coast;
    // 이탈 판정을 늦추는 것은 정말 끊겼다 돌아왔을 때(3초 넘게 추정)만 — 흐린 위치 하나로 잠깐 추정한 것까지 늦추면
    // 정확도가 오락가락할 때마다 늦춤이 이어진다(v5.4)
    if (this.coast) { if (now - this.coast.t0 >= 3000) this.graceUntil = now + 10000; this.coast = null; this.backAt = now; }
    if (on) {
      if (this.rerouting && this.matched) { this.rerouting = false; this.ev('backon'); }
      this.d = m.along;
      // 추정이 앞서 갔으면(터널 안에서 느려졌으면) 지나친 것으로 본 회전을 다시 다음 안내로
      if (wasCoast) while (this.ptr > 0 && this.d <= this.r.steps[this.ptr - 1].at + 8) this.ptr--;
      this.matched = true;
      this.offN = 0; this.offT = 0;
      const sp = pointAt(this.r.coords, this.r.cum, this.d);
      shown = sp.p; routeBrg = sp.brg;
      this.good = { t: now, d: this.d, v: this.speed };
      this.wo = null;
      if (W) this.dMax = Math.max(this.dMax, this.d);
    } else if (W && m && !this.arrived) {
      // 도보(v5.2): 경로에서 떨어져도 멀어지는 중이 아니면(나란한 길·경로로 다가가는 중·서 있음) 이탈로 보지 않고
      // 경로 위 가장 가까운 곳을 진행 위치로 안내를 이어 간다. 경로까지는 점선(link). 정말 멀어질 때만 다시 찾는다
      if (acc <= 40) {
        const away = this.walkOff(m, rev, now, acc);
        if (!away) {
          near = true;
          this.offN = 0; this.offT = 0;
          let a = m.along;
          // 아직 경로에 닿기 전: 경로 처음이 가장 가까운 곳만큼 가까우면 처음부터(멀리 앞선 곳으로 건너뛰지 않게)
          if (!this.matched && a > 0 && hav(p, this.r.coords[0]) <= m.dist + 30) a = 0;
          if (!this.matched || (a >= this.d - 15 && a <= this.d + 150)) this.d = a;
          if (this.matched) this.dMax = Math.max(this.dMax, this.d);   // 경로에 닿기 전에는 거꾸로 걷기를 따지지 않는다
          // 처음(또는 다시 찾은) 경로가 내 위치에서 떨어져 시작하면 한 번 알린다(걷는 길이 지도 경로망에 없을 때)
          if (!this.matched && !this.saidGap && m.dist > Math.max(thr, 30) && !this.o.rrMiss) {
            this.saidGap = true;
            this.say(`경로가 ${distWords(Math.round(m.dist / 10) * 10)} 떨어져 있습니다. 점선을 따라 가세요`);
          }
        } else {
          this.offN++;
          if (!this.offT) this.offT = now;
          // 다시 찾은 경로에 한 번도 닿지 못하고 또 벗어나면(같은 곳을 맴돌 때) 더 오래 기다리고 말도 줄인다
          const wait = Math.min(60000, 12000 * (1 + (this.o.rrMiss || 0)));
          if (!this.rerouting && this.offN >= 3 && now - this.offT >= 4000 && now - this.lastReroute > wait) {
            this.rerouting = true; this.lastReroute = now;
            if (!this.o.rrMiss) this.say('경로를 벗어나 다시 탐색합니다', { urgent: true });
            this.ev('offroute', { lon: fix.lon, lat: fix.lat, heading: hd, speed: v });
          }
        }
        link = [p, pointAt(this.r.coords, this.r.cum, near ? this.d : m.along).p];
      }
    } else if (!W && m && !this.arrived && this.inZone(m.along) && m.dist <= ZONE_TOL + Math.min(acc, 60) / 2) {
      // 기록한 길로 이은 곳 곁(v6.2): 이탈로 보지 않고 가장 가까운 곳을 진행 위치로 안내를 이어 간다. 떨어진 만큼은 점선(link)
      near = true;
      this.offN = 0; this.offT = 0;
      if (!this.matched || (m.along >= this.d - 30 && m.along <= this.d + 300)) this.d = m.along;
      if (m.dist > 40) link = [p, pointAt(this.r.coords, this.r.cum, this.d).p];
    } else if ((acc <= (W ? 40 : 60) || (!W && acc <= 100 && m && m.dist > acc + 30)) && !this.arrived) {
      this.countOff(now, fix, m, hd, v);   // 정확도 60~100m 위성 위치는 그 정확도에 30m 를 더해도 경로 밖일 때만(v5.4)
    }
    // 도보로 다시 찾은 경로: 걷던 방향과 경로가 반대로 시작하면 돌아서라고 한 번(거꾸로 걷다가 다시 찾았을 때)
    if (W && (this.o.rerouted || this.o.quiet) && !this.turnHint && (on || near)) {
      this.turnHint = true;
      const b = pointAt(this.r.coords, this.r.cum, this.d).brg;
      if (this.o.hd0 != null && Math.abs(angDiff(b, this.o.hd0)) > 135) this.say('뒤로 돌아 반대 방향으로 가세요');
    }
    return this.after(now, { on, near, link, off: m ? m.dist : null, shown, routeBrg, hd, p, acc, back: wasCoast });
  }

  // 경로 밖 위치를 세고, 충분히 이어지면 다시 찾는다(차량, 그리고 도보로 경로에 맞추지 못할 때)
  countOff(now, fix, m, hd, v, weak = false) {
    const W = this.W;
    this.offN++;
    if (!this.offT) this.offT = now;
    // 걸을 때는 GPS 가 조금만 흔들려도 길을 벗어난 것처럼 보이므로 더 오래 지켜본다. 터널을 막 나왔을 때도 조금 더 —
    // 다만 GPS 가 알려 주는 진행 방향이 곁의 경로와 크게 다르면(다른 길로 돌았다: 흔들리는 위치와 달리 방향은 믿을 만하다) 늦추지 않는다(v5.4)
    const grace = now < this.graceUntil && !this.awayDir(m, hd, v);
    const needN = W ? 4 : grace ? 5 : 3, needT = W ? 6000 : grace ? 5000 : 2500;
    if (!this.rerouting && this.offN >= needN && now - this.offT >= needT && now - this.lastReroute > (W ? 12000 : 8000)) {
      this.rerouting = true; this.lastReroute = now;
      this.say('경로를 벗어나 다시 탐색합니다', { urgent: true });
      // 흐린 위치로 정해졌으면 새 경로는 10초 안의 마지막 정확한 위치에서(흐린 위치는 옆 길에 붙을 수 있다)
      const o = weak && this.lastFix && now - this.lastFix.t < 10000 ? this.lastFix : fix;
      this.ev('offroute', { lon: o.lon, lat: o.lat, heading: hd, speed: v, skip: W || this.inZone(this.d) ? null : this.skipped(hd, v) });
    }
  }

  // 경로 위 거리 x 가 기록한 길로 이은 곳(앞뒤 40 m)인가
  inZone(x) { return (this.r.zones || []).some(([a, b]) => x >= a - 40 && x <= b + 40); }

  // 경로를 벗어나는 중에 온 조금 흐린 위치(정확도 50~100m): 그 정확도에 30m 를 더해도 경로 밖이면 이탈 쪽으로 센다(v5.4).
  // 그만큼 멀지 않으면 null(그 자리에서 기다림). 속도·방향은 정확한 위치로만 잰다
  weakOff(p, fix, now) {
    const acc = fix.acc;
    const m = this.match(p, null, 0);
    if (!m || m.dist <= acc + 30 || this.arrived) return null;
    const hd = this.lastFix && now - this.lastFix.t < 4000 ? this.heading : null;
    this.countOff(now, fix, m, hd, this.speed, true);
    return this.after(now, { on: false, off: m.dist, shown: p, p, acc });
  }

  // 진행 방향(GPS)이 맞춘 곳 앞뒤 40m 경로의 어느 방향과도 50° 넘게 다른가(초속 2.8m — 시속 10km 넘게 달릴 때만)
  awayDir(m, hd, v) {
    if (!m || hd == null || !(v > 2.8)) return false;
    const { coords, cum } = this.r;
    const i0 = locate(cum, m.along - 40), i1 = Math.min(coords.length - 2, locate(cum, m.along + 40));
    for (let k = i0; k <= i1; k++) {
      if (cum[k + 1] > cum[k] && Math.abs(angDiff(brg(coords[k], coords[k + 1]), hd)) <= 50) return false;
    }
    return true;
  }

  // 가지 않은 길(v5.4): 경로를 떠난 곳(마지막으로 경로에 맞춘 곳)에서 경로가 이어지는 길. 다시 찾을 때 이 길은 빼서(공사·막힘일 수 있다)
  // 왔던 곳으로 되돌려 보내지 않는다. 떠난 곳 곁(25m 뒤~50m 앞)에 회전·출구·갈림길 안내가 있으면 그 회전으로 들어가는 길
  // 30m 지점, 아니면 떠난 곳 40m 앞. 진행 방향이 그 길과 35° 넘게 다를 때만(GPS 가 흔들려 경로 밖으로 보인 것이면 방향은 경로와 같다)
  skipped(hd, v) {
    if (hd == null || !(v > 2) || !this.matched) return null;
    const { coords, cum, steps } = this.r, d0 = this.d;
    // 곁의 회전 가운데 아직 하지 않은 것(떠난 곳 5m 뒤부터) 먼저 — 이미 지나 그 길로 들어선 회전은 그다음
    const cand = steps.filter(s => s.voice && SKIP_KINDS.has(s.kind) && s.at > d0 - 25 && s.at < d0 + 50);
    const turn = cand.find(s => s.at >= d0 - 5) || cand[cand.length - 1];
    let a;
    if (turn) {
      const nx = steps.find(s => s.at > turn.at + 1);
      a = turn.at + Math.min(30, Math.max(12, ((nx ? nx.at : this.total) - turn.at) / 2));
    } else a = d0 + 40;
    if (a > this.total - 20) return null;
    const p = pointAt(coords, cum, a).p;
    const b = brg(pointAt(coords, cum, Math.max(0, a - 15)).p, pointAt(coords, cum, Math.min(this.total, a + 15)).p);
    if (Math.abs(angDiff(b, hd)) <= 35) return null;
    return { lon: p[0], lat: p[1], at: a, turn: !!turn };
  }

  // 도보: 경로를 거꾸로 걷는 중 — 가장 멀리 간 곳보다 40m 넘게 뒤로 왔고, 걷는 방향이 그곳 경로 방향과 반대(120° 넘게)
  wrongWay(m, hd, v) {
    if (hd == null || v < 0.5 || this.dMax - m.along <= (this.B ? 60 : 40)) return false;
    const c = this.r.coords;
    return Math.abs(angDiff(brg(c[m.i], c[m.i + 1]), hd)) > 120;
  }

  // 도보(v5.2): 경로에서 떨어진 위치가 ‘멀어지는 중’인가(참이면 이탈로 센다). 아니면 경로 곁(나란한 길·다가가는 중·서 있음)
  //  · 아주 멂: 60m(정확도에 따라 90m까지). 경로가 처음부터 떨어져 있었으면(걷는 길이 경로망에 없을 때) 그 틈 + 25m
  //  · 가장 가까웠을 때보다 15m(정확도가 나쁘면 그만큼) 넘게 멀어짐
  //  · 5초 넘게 본 거리 추세가 초속 0.6m 넘게 멀어짐(옆길로 걸어 나감 — 걷는 빠르기의 절반쯤, 30° 넘게 갈라짐)
  //  · 거꾸로 걸음(rev)
  walkOff(m, rev, now, acc) {
    let o = this.wo;
    if (!o) o = this.wo = { min: m.dist, gap: this.matched ? 0 : m.dist, hist: [] };
    o.min = Math.min(o.min, m.dist);
    o.hist.push([now, m.dist]);
    while (o.hist.length > 2 && now - o.hist[1][0] >= 8000) o.hist.shift();
    const far = Math.max(clamp(acc + 45, 60, 90), o.gap + 25);
    const tr = distTrend(o.hist);
    return rev || m.dist > far || m.dist > o.min + Math.max(this.B ? 30 : 15, acc) || (tr != null && tr > (this.B ? 2.2 : 0.6));   // 자전거: 33° 넘게 갈라질 때(초속 4m)
  }

  // 위치를 정한 뒤 공통: 다음 안내·남은 시간·경유지·도착·음성
  after(now, { on, near = false, link = null, off = null, shown, routeBrg = null, hd = null, p, acc, est = false, frozen = false, back = false }) {
    const W = this.W;
    this.nowT = now;
    if (this.openMs && this.openT == null) this.openT = now;
    if (est) {
      const sp = pointAt(this.r.coords, this.r.cum, this.d);
      shown = sp.p; routeBrg = sp.brg; hd = sp.brg;
    }
    if (hd != null) this.heading = hd;
    else if (routeBrg != null && this.heading == null) this.heading = routeBrg;
    const dispHeading = (on || est) && routeBrg != null ? routeBrg : this.heading;

    const steps = this.r.steps;
    while (this.ptr < steps.length - 1 && this.d > steps[this.ptr].at + 8) this.ptr++;
    let nv = this.ptr;
    while (nv < steps.length - 1 && !steps[nv].voice) nv++;
    const next = steps[nv];
    const nextDist = Math.max(0, next.at - this.d);
    let ai = -1;
    for (let j = nv + 1; j < steps.length; j++) if (steps[j].voice) { ai = j; break; }
    const after = ai >= 0 ? steps[ai] : null;
    const afterGap = after ? after.at - next.at : null;
    let ci = Math.max(0, this.ptr - 1);
    while (ci + 1 < steps.length && steps[ci + 1].at <= this.d) ci++;
    const cur = steps[ci];
    const hw = !W && (!!(cur && cur.hw) || this.speed * 3.6 >= 75);

    const rem = Math.max(0, this.total - this.d);
    const frac = cur && cur.span > 0 ? clamp((this.d - cur.at) / cur.span, 0, 1) : 1;
    const durScale = this.r.stepDur > 0 ? this.r.duration / this.r.stepDur : 1;
    let remDur;
    const fac = this.o.factors, tl = !W && this.r._tl;
    if (tl && this.d >= tl.from - 1) remDur = ttRemain(tl, this.d);   // 실시간 교통을 섞은 남은 시간 표(v5.0, 11b-traffic.js)
    else if (fac) {     // 도로별로 배운 비율을 남은 구간마다 적용
      let sum = cur ? (1 - frac) * (cur.dur || 0) * (fac[ci] || 1) : 0;
      for (let j = ci + 1; j < steps.length; j++) sum += (steps[j].dur || 0) * (fac[j] || 1);
      remDur = sum * durScale;
    } else remDur = Math.max(0, (this.r.stepDur - ((cur ? cur.tAt : 0) + frac * (cur ? cur.dur || 0 : 0))) * durScale) * (this.o.corr || 1);

    // 구간(회전과 회전 사이) 통과 → 지난 도로 이름(주행 기록)은 늘, 실제 시간(도로별 속도 학습)은 들어선 때와 나간 때를
    // 실제 위치로 알 때만. 추정으로 넘었거나 GPS 가 돌아온 첫 위치에서 넘었으면(그 사이 언제 넘었는지 모른다) 배우지 않는다
    if (this.segIdx !== ci) {
      if (this.segIdx != null && ci === this.segIdx + 1) {
        const s = steps[this.segIdx];
        const act = (now - this.segT0) / 1000, pred = (s.dur || 0) * durScale;
        if (s.name && (s.span || 0) >= 300 && pred >= 20) this.ev('segment', { name: alongName(s), act, pred, t: this.segT0, learn: this.segOk && on && !back && act > 0 });
      }
      const backward = this.segIdx != null && ci < this.segIdx;   // GPS 가 돌아와 뒤로 바로잡음
      this.segOk = on && !back && !backward && (this.segIdx != null || this.d - (cur ? cur.at : 0) < 40);
      this.segIdx = ci; this.segT0 = now;
    }
    // 경로 밖(다른 길로 돌았을 수 있다)이면 그 구간은 배우지 않는다. 구간 가운데서 잠깐 추정한 것은 괜찮다
    if ((!on && !est) || this.rerouting) this.segOk = false;

    // 경유지 통과
    for (let j = Math.max(0, this.ptr - 1); j < steps.length; j++) {
      const s = steps[j];
      if (s.kind !== 'waypoint' || this.visited.has(j)) continue;
      const wr = W ? 15 : 30;
      if (s.at - this.d > wr) break;
      if (Math.abs(s.at - this.d) <= wr || this.d > s.at) {
        this.visited.add(j);
        this.done.set(j, new Set(['soon', 2000, 1000, 500, 300]));
        this.say('경유지에 도착했습니다. 다음 목적지로 안내합니다', { urgent: true });
        this.ev('waypoint', { leg: s.leg });
      }
    }

    // 도착(도보로 경로 곁을 걸어 왔으면 목적지 20m 안에서 — 경로 끝 옆을 지난 것만으로는 아니다)
    const endD = on || near ? hav(p, this.r.coords[this.r.coords.length - 1]) : Infinity;
    // 끝 곁이라도 남은 길이 짧을 때만(v7.3): 넓은 길의 맞은편이나 단지 바깥 길로 도착지 곁을 먼저 지나 유턴·한 바퀴 돌아 들어가는 길에서,
    // 처음 지날 때 도착으로 보고 안내를 끝냈다(실제 시내 길 212개 가운데 24개, 가장 이른 것은 1.2km 앞)
    const last = rem < END_LEFT;
    // 차량으로 기록한 길로 이은 곳 곁(v6.2)이면 끝에서 40m 안, 또는 끝 곁(100m)에 멈췄을 때 — 옆 줄에 세워도 도착으로
    const reached = this.B ? ((rem < 15 && !near) || (endD < 25 && last)) : W ? ((rem < 12 && !near) || (near ? endD < 20 : endD < 15 && rem < END_LEFT_W))
      : near ? (endD < 40 && last) || (endD < 100 && rem < 120 && this.speed < 1) : (rem < 25 || (rem < 60 && this.speed < 1.5) || (endD < 25 && last));
    if (!this.arrived && (this.matched || near) && reached && !est) {   // 추정 위치로는 도착하지 않는다
      this.arrived = true;
      const end = steps[steps.length - 1];
      this.say(this.o.arriveSay || `목적지에 도착했습니다.${end && end.side ? ' 목적지는 ' + SIDE_KO[end.side] + '에 있습니다.' : ''} 안내를 종료합니다`, { urgent: true });
      this.ev('arrive');
    }

    // 추정 중에는 위치가 틀렸을 수 있어(터널 안에서 속도가 바뀌었을 수 있다) 추정한 거리의 25%(최대 250m)만큼 일찍 안내한다.
    // 늦은 안내(회전 지점을 지난 뒤)가 이른 안내보다 나쁘다
    const margin = est && this.coast ? Math.min(250, (this.d - this.coast.d0) * 0.25) : 0;
    // 추정 중에는 붙잡아 둔 회전(첫 회전)까지만 안내한다
    const inCap = !est || !this.coast || next.at <= this.coast.cap + 1.5;
    if ((on || est || near) && inCap && !this.arrived && !this.rerouting && !this.hold) this.announce(nv, next, nextDist, ai, after, afterGap, hw, cur, margin);

    this.shownP = shown;
    return {
      on: on || est, est, frozen, p: shown, raw: p, heading: dispHeading, speed: est && this.coast ? this.coast.v : this.speed, acc,
      near, link, off, join: !this.matched,   // 도보: 경로 곁(이탈 아님), 경로까지 점선, 경로까지 거리, 아직 경로에 닿기 전
      d: this.d, rem, remDur, eta: Date.now() + remDur * 1000,
      next, nextIdx: nv, nextDist, after, afterGap, cur, hw,
      rerouting: this.rerouting, arrived: this.arrived, gpsWeak: !est && acc > 60,
    };
  }

  announce(i, s, dist0, ai, after, gap, hw, cur, margin = 0) {
    const dist = Math.max(0, dist0 - margin);   // 판단에 쓰는 거리(추정 중이면 조금 앞당김)
    const set = this.done.get(i) || new Set();
    this.done.set(i, set);
    const W = this.W;
    const B = this.B;
    const v = Math.max(this.speed, B ? 2.5 : W ? 1.2 : 3);
    const kmh = v * 3.6;
    const cfg = (this.o.settings && this.o.settings()) || {};
    const verb = cfg.verbosity || 'normal';
    const soonD = B ? clamp(v * 6, 22, 50) : W ? 22 : clamp(v * 7, 45, 180);
    // 차선 안내(v5.3): 차로 자료가 있으면 안내마다(‘잠시 후’에는 앞서 말하지 않았을 때만), 고속도로 출구·갈림길의 쪽 안내는 한 번
    const lanesOn = !W && cfg.laneGuide !== false;
    const laneFor = soon => {
      if (!lanesOn) return '';
      if (soon && (set.laneSaid || !s.laneSay)) return '';
      if (!s.laneSay && set.hintSaid) return '';
      return laneWords(s, dist0, { soon, hw });
    };
    const laneDone = lane => { if (lane) { if (s.laneSay) set.laneSaid = true; else set.hintSaid = true; } };

    // 터널 뒤 첫 안내(v5.5): 터널 입구 앞부터 출구를 지난 것을 GPS 로 알 때까지(터널에서 끊겨 추정 중이면 계속)는 거리 대신 터널 출구 기준으로.
    // 터널을 나온 뒤에 따로 끊겨 추정하는 것은 보통대로
    if (!W && s.tun && (this.d < s.tun.e || (this.coast && this.coast.d0 < s.tun.e)) && this.tunnelTurn(s, set, v)) return;

    // 잠시 후
    if (dist <= soonD + v) {
      if (set.has('soon')) {
        // 터널 안에서(추정 위치로) 미리 말했고 GPS 가 회전 바로 앞에서 돌아왔으면 한 번 더(일찍 말한 안내를 잊지 않게)
        if (set.soonEst && !set.has('remind') && margin === 0 && this.backAt && this.lastFix && this.lastFix.t - this.backAt < 3000 && dist0 > (W ? 5 : 15)) {
          set.add('remind');
          this.say(sayStep(s, dist0, { soon: true, target: false }), { urgent: true });
        }
        return;
      }
      ['soon', 2000, 1000, 500, 300].forEach(k => set.add(k));
      set.soonEst = margin >= 10;   // 터널에서 40m 넘게 추정해 일찍 말했을 때만 GPS 가 돌아오면 한 번 더(흐린 위치 하나로 잠깐 추정한 것은 아님)
      const lane = laneFor(true);
      laneDone(lane);
      let text = sayStep(s, dist0, { soon: true, target: false, lane });
      if (after && gap != null && gap < (B ? Math.max(45, v * 9) : W ? 30 : Math.max(100, v * 9)) && s.kind !== 'arrive') {
        const t = after.kind === 'turn' || after.kind === 'uturn' ? turnCore(after).core : showStep(after).title;
        text += `. 이어서 ${t}입니다`;
        const aset = this.done.get(ai) || new Set();
        [2000, 1000, 500, 300].forEach(k => aset.add(k));
        if (gap < (B ? 45 : W ? 30 : 60)) aset.add('soon');
        this.done.set(ai, aset);
      }
      // 시작하는 말을 아직 하는 중이면 끊지 않고 이어서(v7.3) — 그 말이 끝날 때까지 가도 회전까지 여유가 있을 때만
      const wait = this.openT == null ? 0 : (this.openT + this.openMs - this.nowT) / 1000;
      this.say(text, { urgent: !(wait > 0 && dist - this.speed * wait > Math.max(4, this.speed * 1.5)) });
      return;
    }

    let stages = hw ? [2000, 1000, 500] : (kmh >= 45 ? [1000, 300] : [300]);
    if (verb === 'brief') stages = hw ? [1000] : [300];
    if (verb === 'detail') stages = hw ? [2000, 1000, 500] : [1000, 500, 300];
    if (B) stages = verb === 'brief' ? [] : verb === 'detail' ? [300, 150] : [150];   // 자전거: 150m 앞 + 잠시 후
    else if (W) stages = verb === 'brief' ? [] : verb === 'detail' ? [200, 100, 50] : [100];   // 도보: 100m 앞 + 잠시 후
    const lead = v * 1.5;
    const due = stages.filter(st => dist <= st + lead && !set.has(st));
    if (due.length && dist > soonD + (W ? 10 : 25)) {
      const lo = Math.min(...due);
      stages.forEach(st => { if (st >= lo) set.add(st); });
      // 곧 더 가까운 단계 안내가 나올 거리면 이번 안내는 건너뛴다(같은 말 반복 방지)
      const lower = stages.filter(st => st < lo).sort((a, b) => b - a)[0];
      if (lower && dist < lower + Math.max(W ? 30 : 220, lower * 0.8)) return;
      const lane = laneFor(false);
      const text = sayStep(s, dist0, { target: true, lane });
      if (set.lastText === text) return;
      set.lastText = text;
      laneDone(lane);
      this.say(text);
      return;
    }

    // 긴 직진 구간 안내(회전 직후 한 번)
    const sinceTurn = this.d - (cur ? cur.at : 0);
    if (verb !== 'brief' && !set.has('straight') && cur && sinceTurn > (W ? 10 : 30) && sinceTurn < (B ? 200 : W ? 80 : 400)) {
      const far = B ? 1000 : W ? 400 : hw ? 5000 : 2500;
      if (dist > far) {
        set.add('straight');
        const road = alongName(cur);
        this.say(`${road ? josa(road, '을/를') + ' 따라 ' : ''}${distWords(dist)} 직진입니다`);
      }
    }
  }

  // 터널 뒤 첫 안내(v5.5): ‘터널 지난 후 300미터 지나 우회전하세요’(tunnelSay). 터널 입구 12초(150~500m) 앞에서 한 번 —
  // 아직 GPS 가 좋을 때 —, 긴 터널(400m 넘게)이면 출구 8초(80~250m) 앞에서 한 번 더. 그사이에는 거리 안내(‘○○미터 앞’,
  // ‘잠시 후’)를 하지 않는다: 터널 안 위치는 어림이라 틀릴 수 있다. 출구 앞에서 했을 거리 안내 — 출구에서 그 안내까지보다
  // 50m 넘게 먼 단계 — 는 이것으로 갈음하고(출구 바로 뒤 60m 안이면 ‘잠시 후’도), 나머지는 출구를 지나 GPS 가 돌아오면 보통대로.
  // 돌려주는 값: false = 아직 터널에서 멀다(보통 안내), true = 여기서 다 했다
  tunnelTurn(s, set, v) {
    const t = s.tun, d = this.d, now = this.nowT || Date.now();
    const ahead = (t.list || [t]).filter(x => x.e > d + 10);
    if (d < (ahead[0] || t).s - clamp(v * 12, 150, 500)) return false;
    const sayIt = tag => {
      const text = tunnelSay(s, d);
      set.add(tag); set.tunT = now;
      [2000, 1000, 500, 300].forEach(k => { if (k >= t.gap - 50) set.add(k); });
      if (t.gap < 60) set.add('soon');
      if (text) this.say(text);
    };
    if (!set.has('tunPre')) sayIt('tunPre');
    // 터널이 여럿이면 마지막 터널 입구 앞에서 한 번 더(앞 터널 앞에서 말한 지 15초 넘었으면)
    else if (!set.has('tunLast') && (t.list || []).length >= 2 && ahead.length === 1 && d < t.s && now - set.tunT > 15000) sayIt('tunLast');
    else if (!set.has('tunEnd') && t.e - t.s >= 400 && d >= t.s && d < t.e && t.e - d <= clamp(v * 8, 80, 250) && now - set.tunT > 15000) sayIt('tunEnd');
    return true;
  }

  rerouteFailed() { this.rerouting = false; this.offN = 0; this.offT = 0; }
}
