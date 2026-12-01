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
  },
  // 5분 칸이 바뀌었으면 새 자료로(바꾸면 true)
  tick() {
    if (!this.wanted() || document.visibilityState === 'hidden') return false;
    const b = trafficBucket();
    if (b === trafficB || !MV.src('traffic')) return false;
    trafficB = b;
    for (const id of TRAFFIC_LAYERS) { const src = MV.src(id); try { if (src) src.setTiles(trafficTiles(b, id === 'traffic-hi')); } catch (e) { /* 스타일 교체 중 */ } }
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
