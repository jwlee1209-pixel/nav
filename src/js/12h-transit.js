// ───────────────────────── 대중교통: 걷는 길과 ‘가는 방법’(v7.4) ─────────────────────────
// 걷는 구간(출발지 → 정류장·역 출구, 나온 출구·내린 정류장 → 다음 정류장·도착지)의 실제 걷는 길을 경로 서버에서 받아 지도에 그리고,
// 안내 중에는 그 길로 회전까지 안내한다(13d). 공개 서버라 1초에 한 번씩, 고른 길의 구간만 묻는다(같은 구간은 15분 동안 다시 묻지 않는다).
// 40m 안쪽과 ‘이동’ 구간은 묻지 않고, 받지 못했거나 터무니없이 도는 길이면 곧은 점선 그대로 둔다
const WAY_MIN = 40, WAY_AGAIN = 30e3;
const needWay = l => l.kind === 'walk' && !l.far && !l.way && !l.noWay && hav(ll(l.from), ll(l.to)) >= WAY_MIN && Date.now() - (l.wayT || 0) > WAY_AGAIN;
// 길 it 의 걷는 구간(first 부터)에 걷는 길을 채운다. 하나 받을 때마다 show()
async function loadWays(it, { first = 0, signal, alive = () => true, show = () => {} } = {}) {
  for (const l of it.legs.slice(first)) {
    if (!needWay(l)) continue;
    l.wayT = Date.now();
    try {
      const r = await bikeLegRoute(l.from, l.to, { mode: 'walk', signal });
      if (!alive()) { l.wayT = 0; return; }     // 다음에 고르면 받아 둔 것으로 바로
      if (l.way) continue;                      // 그사이 걷다가 지금 자리에서 다시 찾았다
      if (setWay(it, l, r)) show(); else l.noWay = true;
    } catch (e) {
      if (signal && signal.aborted) { l.wayT = 0; return; }
      if (e.noPath) l.noWay = true;             // 서버가 응답하지 않은 것이면 나중에 다시(WAY_AGAIN)
    }
  }
}
// 경로 화면: 고른 길의 걷는 길을 받는다. 카드를 잇달아 누르는 동안은 기다렸다가(0.4초) 마지막에 고른 것만
function tripWays(t) {
  const tr = t.tr, it = tr && tr.list[tr.sel];
  if (!tr) return;
  if (tr.wayCtl) tr.wayCtl.abort();
  clearTimeout(tr.wayT);
  if (!it) return;
  const ctl = tr.wayCtl = new AbortController();
  const alive = () => !ctl.signal.aborted && S.trip === t && t.tr === tr && tr.list[tr.sel] === it && S.screen === 'preview';
  const show = () => {
    // 걷는 길이 어림보다 훨씬 길어 걸리는 시간이 바뀌면 다시 늘어놓는다. 손으로 고른 길이 없으면 새 첫째를 고른다(그 길의 걷는 길도 이어서 받는다)
    const list = sortTransit(tr.all, t.pref);
    if (list.some((x, i) => x !== tr.list[i])) {
      tr.list = list; tr.sel = tr.picked ? list.indexOf(it) : 0;
      renderSheet(true);
      if (list[tr.sel] !== it) { drawTransit(t); if (!S.mapMoved) fitTrip(t); return; }
    }
    MV.setTransit(it); drawTrSteps(t);
  };
  tr.wayT = setTimeout(() => { if (alive()) loadWays(it, { signal: ctl.signal, alive, show }); }, 400);
}

// 고른 카드 아래의 ‘가는 방법’: 걷기 → 타기 → 나갈 출구 → 갈아타기 … 를 차례로
const exitBadge = no => h('span', { class: 'exitno num', 'aria-hidden': 'true', text: no });      // 역의 출구 표지처럼 노란 바탕에 번호
// now: 안내 중 지금 구간의 차례(지난 것은 흐리게, 지금 것은 도드라지게)
function trStepList(it, now = -1) {
  return h('ol', { class: 'trsteps', id: now < 0 ? 'trSteps' : 'navSteps', 'aria-label': '가는 방법' }, ...transitSteps(it).map(s => {
    const l = s.l, ride = s.k === 'ride', at = it.legs.indexOf(l);
    return h('li', { class: `trstep trstep--${s.k}${at < now ? ' is-past' : at === now ? ' is-now' : ''}`, 'aria-current': at === now ? 'step' : null, style: ride ? `--c:${l.lines[0].color}` : null },
      h('span', { class: 'trstep__ic', 'aria-hidden': 'true' }, s.no ? exitBadge(s.no) : h('span', { svg: ic(ride ? (isRail(l) ? 'subway' : 'bus') : s.k === 'walk' ? 'walk' : s.k === 'xfer' ? 'swap' : 'nav', 17) })),
      h('span', { class: 'trstep__txt' },
        h('b', null, ride ? h('span', { class: 'trstep__line', text: rideName(l) }) : null, ride ? ' ' + s.t : s.t),
        h('small', { text: s.sub })));
  }));
}
function drawTrSteps(t) {
  const it = t.tr && t.tr.list[t.tr.sel], card = it && $$('.rcard--tr')[t.tr.sel], old = $('#trSteps');
  if (old) old.remove();
  if (!card || S.screen !== 'preview') return;
  card.after(trStepList(it));
  // 걷는 길이 어림보다 2분 넘게 길면 걸리는 시간도 바뀐다
  $('.rcard__time', card).textContent = fmtDur(it.time);
  $('.rcard__eta', card).textContent = fmtClock(Date.now() + it.time * 1000) + ' 도착';
}
// 안내 중 ‘그 다음’을 누르면: 처음부터 끝까지의 할 일(탈 것·방면·나갈 출구). 지하에서 위치가 잡히지 않아 짐작이 틀려도 여기서 확인할 수 있다
function openTransitSteps() {
  const n = S.nav, box = $('#dialog');
  if (!n || !n.tg || n.ended) return;
  const close = () => { box.hidden = true; box.replaceChildren(); };
  box.replaceChildren(h('div', { class: 'dialog__box trlist', role: 'dialog', 'aria-modal': 'true', 'aria-label': '가는 방법' },
    h('h3', { text: '가는 방법' }), trStepList(n.it, n.tg.k),
    h('div', { class: 'dialog__btns' }, h('button', { class: 'btn btn--primary', type: 'button', id: 'navStepsClose', text: '닫기', onclick: close }))));
  box.hidden = false;
  box.onclick = e => { if (e.target === box) close(); };
  const cur = $('.is-now', box);
  if (cur) cur.scrollIntoView({ block: 'nearest' });
}
// ‘그 다음’ 칸을 대중교통 안내 중에만 단추로
function hintButton(on) {
  const nh = $('#nexthint');
  nh.classList.toggle('is-btn', on);
  nh.onclick = on ? openTransitSteps : null;
  nh.onkeydown = on ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTransitSteps(); } } : null;
  for (const [k, v] of [['role', 'button'], ['tabindex', '0'], ['aria-label', '가는 방법 모두 보기']]) { if (on) nh.setAttribute(k, v); else nh.removeAttribute(k); }
}
// 밤 11시 반 ~ 새벽 5시 반: ODsay 는 지금 다니는지(막차·첫차)를 따지지 않는다
const lateTransit = (now = new Date()) => { const m = now.getHours() * 60 + now.getMinutes(); return m >= 1410 || m < 330; };
