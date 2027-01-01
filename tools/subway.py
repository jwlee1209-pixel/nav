#!/usr/bin/env python3
# 지하철 노선도 자료 만들기(v4.0):
#   python3 -I tools/subway.py <도시철도전체노선.json|csv> <전체도시철도역사정보.xlsx> [GTX-A 역.csv] [도시철도역사정보표준데이터.xlsx]
#          [--route=전체노선 기준일] [--stations=역사정보 기준일] [--check(쓰지 않고 점검만)]
#  · 국토교통부_도시철도 전체노선(공공데이터포털 15122916): 권역·운영기관·노선명·역 순번·역명 — 노선마다 역의 차례
#    (json 은 normalizedProjection[{region_name, operator_name, line_name, station_sequence, station_name}] 모양, csv 는 같은 뜻의 한글 머리글)
#  · 국가철도공단 철도산업정보센터 「전체 도시철도역사정보」(data.kric.go.kr): 운영기관·운영노선·역명·역 위치(경도·위도) — 역의 자리
#  · (선택) GTX-A 역 위치(같은 센터, 경도·위도가 바뀌어 적힌 줄은 바로잡음)
#  · (선택) 전국도시철도역사정보표준데이터(공공데이터포털 15093755): 위 자료에 자리가 없거나 틀린 역을 채움
# 결과: src/js/07g-subwaydata.js 의 SUBWAY_DATA
#   lines: [이름, 짧은 이름(배지), 색, 권역, [[역 번호, 역 번호], …](이웃한 역 — 선을 그을 차례)]
#   st:    [역 이름, 경도, 위도, [노선 번호, …]] — 같은 이름으로 300m 안의 역은 하나(환승역)
#  선 긋기: 노선의 역을 순번대로 놓고, 역마다 바로 앞 순번의 역들 가운데 가장 가까운 역과 잇는다(갈래가 같은 순번을 나눠 쓴다).
#  2호선은 끝 역과 첫 역을 이어 고리로. 순번이 이상한 곳은 아래 FIX 로 바로잡는다.
import csv, io, json, math, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'js', '07g-subwaydata.js')

# 권역: (이름, 위도 범위, 경도 범위)
REGIONS = {
    '수도권': ((36.6, 38.3), (126.3, 127.95)),
    '부산': ((35.0, 35.6), (128.7, 129.45)),
    '대구': ((35.7, 36.25), (128.25, 128.95)),
    '대전': ((36.25, 36.45), (127.25, 127.5)),
    '광주': ((35.05, 35.25), (126.7, 127.0)),
}
# (권역, 전체노선의 노선명) → (화면 이름, 배지, 색, 역사정보의 운영노선들)
LINES = {
    ('수도권', '1호선'): ('1호선', '1', '#0052A4', {'1호선'}),
    ('수도권', '2호선'): ('2호선', '2', '#00A84D', {'2호선'}),
    ('수도권', '3호선'): ('3호선', '3', '#EF7C1C', {'3호선'}),
    ('수도권', '4호선'): ('4호선', '4', '#00A5DE', {'4호선', '진접선'}),
    ('수도권', '5호선'): ('5호선', '5', '#996CAC', {'5호선'}),
    ('수도권', '6호선'): ('6호선', '6', '#CD7C2F', {'6호선'}),
    ('수도권', '7호선'): ('7호선', '7', '#747F00', {'7호선'}),
    ('수도권', '8호선'): ('8호선', '8', '#E6186C', {'8호선'}),
    ('수도권', '9호선'): ('9호선', '9', '#BDB092', {'9호선'}),
    ('수도권', '공항'): ('공항철도', '공항', '#0090D2', {'공항철도선'}),
    ('수도권', '경의중앙'): ('경의중앙선', '경의', '#77C4A3', {'경의중앙선'}),
    ('수도권', '경춘'): ('경춘선', '경춘', '#0C8E72', {'경춘선'}),
    ('수도권', '수인분당'): ('수인분당선', '수인', '#F5A200', {'분당선', '수인선', '수인분당선'}),
    ('수도권', '신분당'): ('신분당선', '신분', '#D4003B', {'신분당선'}),
    ('수도권', '경강'): ('경강선', '경강', '#003DA5', {'경강선'}),
    ('수도권', '서해선'): ('서해선', '서해', '#8FC31F', {'서해선'}),
    ('수도권', 'GTX-A'): ('GTX-A', 'A', '#9A6292', {'GTX-A'}),
    ('수도권', '우이신설'): ('우이신설선', '우이', '#B7C452', {'우이신설선'}),
    ('수도권', '신림선'): ('신림선', '신림', '#6789CA', {'신림선'}),
    ('수도권', '의정부'): ('의정부경전철', '의정', '#FDA600', {'의정부'}),
    ('수도권', '에버라인'): ('에버라인', '에버', '#56AD2D', {'에버라인'}),
    ('수도권', '김포골드라인'): ('김포골드라인', '김포', '#A17E46', {'김포골드라인'}),
    ('수도권', '자기부상'): ('인천공항 자기부상', '자기', '#FFB100', {'자기부상'}),
    ('수도권', '인천1호선'): ('인천1호선', '인1', '#7CA8D5', {'인천1호선'}),
    ('수도권', '인천2호선'): ('인천2호선', '인2', '#ED8B00', {'인천2호선'}),
    ('부산', '1호선'): ('부산 1호선', '1', '#F06A00', {'1호선'}),
    ('부산', '2호선'): ('부산 2호선', '2', '#81BF48', {'2호선'}),
    ('부산', '3호선'): ('부산 3호선', '3', '#BB8C00', {'3호선'}),
    ('부산', '4호선'): ('부산 4호선', '4', '#217DCB', {'4호선'}),
    ('부산', '부산김해경전철'): ('부산김해경전철', '김해', '#8652A1', {'부산김해선'}),
    ('부산', '동해'): ('동해선', '동해', '#0054A6', {'동해선'}),
    ('대구', '1호선'): ('대구 1호선', '1', '#D93F5C', {'1호선'}),
    ('대구', '2호선'): ('대구 2호선', '2', '#00AA80', {'2호선'}),
    ('대구', '3호선'): ('대구 3호선', '3', '#FFB100', {'3호선'}),
    ('대구', '대경선'): ('대경선', '대경', '#1B5FAA', {'대경선'}),
    ('대전', '1호선'): ('대전 1호선', '1', '#007448', {'1호선'}),
    ('광주', '1호선'): ('광주 1호선', '1', '#009088', {'1호선'}),
}
# 전국도시철도역사정보표준데이터의 노선명(철도 노선 이름이라 운영 노선과 다르다)
STD = {
    '1호선': {'1호선', '경부선', '경원선', '경인선', '장항선'}, '2호선': {'2호선'}, '3호선': {'3호선', '일산선'}, '4호선': {'4호선', '안산과천선', '진접선'},
    '5호선': {'5호선'}, '6호선': {'6호선'}, '7호선': {'7호선', '도시철도 7호선'}, '8호선': {'8호선', '수도권 광역철도 8호선'},
    '9호선': {'서울 도시철도 9호선', '수도권 도시철도 9호선'}, '공항': {'인천국제공항선'}, '경의중앙': {'경의중앙선'}, '경춘': {'경춘선'},
    '수인분당': {'분당선', '수인선'}, '신분당': {'신분당선'}, '경강': {'경강선'}, '서해선': {'서해선'}, '우이신설': {'우이신설선'},
    '신림선': {'수도권 경량도시철도 신림선'}, '의정부': {'의정부'}, '에버라인': {'에버라인'}, '김포골드라인': {'김포도시철도'}, '자기부상': {'자기부상철도'},
    '인천1호선': {'인천지하철 1호선'}, '인천2호선': {'인천지하철 2호선'}, '부산김해경전철': {'부산김해경전철'}, '동해': {'동해선'}, '대경선': {'대경선'},
}
STD_CITY = {('부산', '1호선'): {'부산 도시철도 1호선'}, ('부산', '2호선'): {'부산 도시철도 2호선'}, ('부산', '3호선'): {'부산 도시철도 3호선'}, ('부산', '4호선'): {'부산 경량도시철도 4호선'},
            ('대구', '1호선'): {'대구 도시철도 1호선'}, ('대구', '2호선'): {'대구 도시철도 2호선'}, ('대구', '3호선'): {'대구 도시철도 3호선'},
            ('대전', '1호선'): {'대전 도시철도 1호선'}, ('광주', '1호선'): {'광주도시철도 1호선'}}
LOOP = {('수도권', '2호선')}            # 고리 노선: 끝 역과 첫 역을 잇는다
# 이름이 바뀐 역(전체노선 자료의 옛 이름 → 역사정보의 지금 이름)
ALIAS = {'운동장송담대': '용인중앙시장(용인예술과학대)'}
# 순번만으로는 잘못 이어지는 곳: (권역, 노선) → [(역, 역)] 을 더하고 [(역, 역)] 을 뺀다(역은 이름을 줄인 꼴)
FIX = {
    # 경의선 서울역 갈래: 가좌 ― 신촌 ― 서울역(순번이 수색·디지털미디어시티와 겹쳐 신촌이 한국항공대와 이어짐)
    ('수도권', '경의중앙'): ([('가좌', '신촌')], [('한국항공대', '신촌')]),
    # 2호선 본선과 성수지선이 순번을 나눠 쓴다: 한양대의 앞 순번이 뚝섬·용답 둘이고 용답이 조금 더 가까워 잘못 이어졌다(v7.6)
    ('수도권', '2호선'): ([('한양대', '뚝섬')], [('한양대', '용답')]),
    # 6호선 응암 고리(응암 ― 역촌 ― 불광 ― 독바위 ― 연신내 ― 구산 ― 응암): 구산의 다음 순번이 새절이라 응암을 건너뛰었다(v7.6)
    ('수도권', '6호선'): ([('구산', '응암'), ('응암', '새절')], [('구산', '새절')]),
    # GTX-A 는 아직 두 구간(수서 ― 동탄, 서울역 ― 운정중앙)으로 따로 다닌다
    ('수도권', 'GTX-A'): ([], [('동탄', '서울역')]),
}


def read_table(path):
    if path.lower().endswith('.json'):
        d = json.load(open(path, encoding='utf-8'))
        return d.get('normalizedProjection', d) if isinstance(d, dict) else d
    raw = open(path, 'rb').read()
    for enc in ('utf-8-sig', 'cp949'):
        try:
            rows = list(csv.DictReader(io.StringIO(raw.decode(enc))))
            break
        except UnicodeDecodeError:
            rows = None
    if rows is None:
        raise SystemExit('인코딩을 알 수 없음: ' + path)
    pick = lambda r, *ks: next((r[k] for k in r if k and any(x in k for x in ks)), '')
    return [{'region_name': pick(r, '권역'), 'operator_name': pick(r, '운영기관'), 'line_name': pick(r, '노선'),
             'station_sequence': pick(r, '순번', '순서'), 'station_name': pick(r, '역명', '역사명')} for r in rows]


def read_xlsx(path, need):
    import openpyxl, warnings
    warnings.simplefilter('ignore')
    wb = openpyxl.load_workbook(path, read_only=True)
    for ws in wb.worksheets:
        rows = list(ws.iter_rows(values_only=True))
        for k, r in enumerate(rows[:10]):
            if r and all(any(c and n in str(c) for c in r) for n in need):
                hdr = [str(c or '') for c in r]
                return [dict(zip(hdr, x)) for x in rows[k + 1:] if x and any(x)]
    raise SystemExit('머리글을 찾지 못함: ' + path)


def num(v):
    try:
        return float(str(v).strip())
    except (TypeError, ValueError):
        return None


def fix_ll(lon, lat):
    # 경도·위도가 바뀌어 적혔거나 소수점이 빠진 것을 바로잡는다. 못 고치면 None
    if lon is None or lat is None:
        return None
    if 33 < lon < 39 and 124 < lat < 132:
        lon, lat = lat, lon
    if lat > 1000:
        while lat > 39:
            lat /= 10
    if not (124 < lon < 132 and 33 < lat < 39):
        return None
    return round(lon, 6), round(lat, 6)


def region_of(lon, lat):
    for k, ((a, b), (c, d)) in REGIONS.items():
        if a <= lat <= b and c <= lon <= d:
            return k
    return None


def norm(n):
    n = re.sub(r'\(.*?\)', '', str(n or ''))
    return re.sub(r'[\s·.]', '', n)


def variants(n):
    a = norm(n)
    return [a, a[:-1]] if a.endswith('역') and len(a) > 2 else [a, a + '역']


def show_name(n):
    # 화면에 쓸 이름: 괄호 속 부역명은 뺀다(‘충정로(경기대입구)’ → ‘충정로’). 끝의 ‘역’은 뺀다(‘서울역’은 그대로)
    a = re.sub(r'\(.*?\)', '', str(n)).strip()
    return a if a in ('서울역',) or not a.endswith('역') or len(a) <= 2 else a[:-1]


def hav(a, b):
    R = 6371008.8
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    dp, dl = p2 - p1, math.radians(b[0] - a[0])
    x = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(x))


def main(argv):
    check = '--check' in argv
    # 자료 기준일(화면 아래 줄에 적는다): --route=YYYY-MM-DD(전체노선) --stations=YYYY-MM-DD(역사정보)
    date = {'route': '2026-11-30', 'stations': '2026-07-01'}
    for a in argv:
        m = re.fullmatch(r'--(route|stations)=(\d{4}-\d{2}-\d{2})', a)
        if m:
            date[m.group(1)] = m.group(2)
    args = [a for a in argv if not a.startswith('--')]
    if len(args) < 2:
        raise SystemExit('사용법: python3 -I tools/subway.py <전체노선.json|csv> <전체도시철도역사정보.xlsx> [GTX-A 역.csv] [표준데이터.xlsx] [--route=YYYY-MM-DD] [--stations=YYYY-MM-DD] [--check]')
    route = read_table(args[0])
    kric = read_xlsx(args[1], ['운영노선', '역명', '경도'])
    # 자리 찾기: (권역, 이름) → [(운영노선, 경도, 위도, 출처)]
    pos = {}
    def put(name, line, ll, src):
        if not ll:
            return
        reg = region_of(*ll)
        if not reg:
            return
        for v in variants(name):
            pos.setdefault((reg, v), []).append((line, ll[0], ll[1], src))
    for r in kric:
        name = r.get('역명(한글)') or r.get('역명')
        ll = fix_ll(num(r.get('역 위치(경도)')), num(r.get('역 위치(위도)')))
        put(name, str(r.get('운영노선') or '').strip(), ll, 'kric')
    if len(args) > 2 and args[2].lower().endswith('.csv'):
        for r in read_table_raw(args[2]):
            put(r.get('역명'), str(r.get('운영노선') or '').strip(), fix_ll(num(r.get('경도')), num(r.get('위도'))), 'gtx')
    std = next((a for a in args[2:] if a.lower().endswith('.xlsx')), None)
    if std:
        for r in read_xlsx(std, ['역사명', '역위도']):
            put(r.get('역사명'), '표준:' + re.sub(r'\s+', ' ', str(r.get('노선명') or '')).strip(), fix_ll(num(r.get('역경도')), num(r.get('역위도'))), 'std')

    # 노선마다 역(순번)과 자리
    by = {}
    for r in route:
        key = (str(r['region_name']).strip(), str(r['line_name']).strip())
        if key not in LINES:
            print('모르는 노선(건너뜀):', key, r['station_name'])
            continue
        by.setdefault(key, []).append((int(float(r['station_sequence'])), str(r['station_name']).strip(), str(r.get('operator_name') or '')))
    missing, lines_out = [], []
    for key, rows in by.items():
        rows.sort(key=lambda x: x[0])
        reg, _ = key
        want = LINES[key][3]
        pts = []
        for seq, name, op in rows:
            nm = ALIAS.get(norm(name), name)
            cand = []
            for v in variants(nm):
                cand += pos.get((reg, v), [])
            if not cand:
                missing.append((key, name)); continue
            # 처음 고르기: 같은 노선의 표준데이터(틀린 자리가 가장 적다) → 같은 노선의 역사정보 → GTX-A → 아무것이나
            ws = {'표준:' + x for x in (STD_CITY.get(key) or STD.get(key[1]) or set())}
            first = ([c for c in cand if c[0] in ws] or [c for c in cand if c[0] in want and c[3] == 'kric'] or [c for c in cand if c[3] == 'gtx'] or cand)[0]
            pts.append({'seq': seq, 'name': nm if nm != name else name, 'll': (first[1], first[2]), 'cand': [(c[1], c[2]) for c in cand]})
        # 자료마다 자리가 다르면(어느 한쪽이 틀린 일이 잦다 — 경도·위도가 바뀌거나, 이웃 역 자리를 그대로 쓰거나, 엉뚱한 곳)
        # 앞뒤 순번의 역과 가장 잘 맞는 자리로(세 번 되풀이)
        for _ in range(3):
            for p in pts:
                cs = p['cand']
                if max(hav(cs[0], c) for c in cs) < 300:
                    continue
                prv = [q for q in pts if q['seq'] < p['seq']]
                nxt = [q for q in pts if q['seq'] > p['seq']]
                grp = []
                if prv: grp.append([q for q in prv if q['seq'] == max(x['seq'] for x in prv)])
                if nxt: grp.append([q for q in nxt if q['seq'] == min(x['seq'] for x in nxt)])
                if not grp:
                    continue
                # 앞뒤 역까지 거리의 제곱 합(고르게 떨어진 자리) — 이웃 역과 200m 안으로 겹치는 자리는 틀린 자리
                def score(c):
                    ds = [min(hav(c, q['ll']) for q in g) for g in grp]
                    return sum(d * d for d in ds) + (1e12 if min(ds) < 200 else 0)
                p['ll'] = min(cs, key=score)
        lines_out.append((key, pts))
    # 이웃 역 잇기
    def link(key, pts):
        edges = []
        seqs = sorted({p['seq'] for p in pts})
        for p in pts:
            prev = [s for s in seqs if s < p['seq']]
            if not prev:
                continue
            ps = [q for q in pts if q['seq'] == prev[-1]]
            q = min(ps, key=lambda q: hav(q['ll'], p['ll']))
            edges.append((q['name'], p['name']))
        if key in LOOP:
            edges.append((pts[-1]['name'], pts[0]['name']))
        add, rm = FIX.get(key, ([], []))
        nm = {norm(p['name']): p['name'] for p in pts}
        for a, b in rm:
            edges = [e for e in edges if {norm(e[0]), norm(e[1])} != {a, b}]
        for a, b in add:
            if a in nm and b in nm:
                edges.append((nm[a], nm[b]))
            else:
                print('바로잡을 역이 없음:', key, a, b)
        return edges
    # 역 묶기: 같은 이름(줄인 꼴)으로 300m 안이면 한 역(환승역)
    groups = []
    def group_of(name, ll):
        k = norm(show_name(name))
        for i, g in enumerate(groups):
            if g['k'] == k and hav(g['ll'], ll) < 300:
                return i
        groups.append({'k': k, 'name': show_name(name), 'll': ll, 'lines': set(), 'pts': []})
        return len(groups) - 1
    out_lines = []
    report = []
    for li, (key, pts) in enumerate(sorted(lines_out, key=lambda x: list(LINES).index(x[0]))):
        idx = {}
        for p in pts:
            gi = group_of(p['name'], p['ll'])
            groups[gi]['lines'].add(li); groups[gi]['pts'].append(p['ll'])
            idx[p['name']] = gi
        edges = link(key, pts)
        e2 = []
        for a, b in edges:
            if a in idx and b in idx and idx[a] != idx[b]:
                e2.append([idx[a], idx[b]])
                d = hav(groups[idx[a]]['ll'], groups[idx[b]]['ll'])
                report.append((d, key, a, b))
        disp, badge, color, _ = LINES[key]
        out_lines.append([disp, badge, color, key[0], e2])
    # 묶은 역의 자리: 노선마다 자리의 가운데
    st = []
    for g in groups:
        lon = sum(p[0] for p in g['pts']) / len(g['pts']); lat = sum(p[1] for p in g['pts']) / len(g['pts'])
        st.append([g['name'], round(lon, 5), round(lat, 5), sorted(g['lines'])])
    report.sort(reverse=True)
    print(f'노선 {len(out_lines)}개, 역 {len(st)}곳(노선별 {sum(len(p) for _, p in lines_out)}), 선 {sum(len(l[4]) for l in out_lines)}개, 자리 없는 역 {len(missing)}')
    for m in missing:
        print('  자리 없음:', m)
    print('긴 구간(5km 넘음):')
    for d, key, a, b in report:
        if d > 5000:
            print(f'  {d / 1000:5.1f}km {key[0]} {key[1]}: {a} ― {b}')
    # 지그재그: 앞뒤 역 사이를 크게 돌아가는 역(자리가 틀렸을 수 있음)
    zig = []
    for key, pts in lines_out:
        seqs = sorted({p['seq'] for p in pts})
        for p in pts:
            a = [q for q in pts if q['seq'] == max([x for x in seqs if x < p['seq']], default=-1)]
            b = [q for q in pts if q['seq'] == min([x for x in seqs if x > p['seq']], default=10 ** 9)]
            if len(a) == 1 and len(b) == 1:
                d1, d2, d0 = hav(a[0]['ll'], p['ll']), hav(p['ll'], b[0]['ll']), hav(a[0]['ll'], b[0]['ll'])
                if d1 + d2 > 2.2 * d0 and d1 + d2 > 2500:
                    zig.append((round((d1 + d2) / max(d0, 1), 1), key, a[0]['name'], p['name'], b[0]['name'], round(d1), round(d2), round(d0)))
    print('돌아가는 역:')
    for z in sorted(zig, reverse=True):
        print('  ', z)
    if check:
        return
    js = ('// 지하철 노선도 자료 — tools/subway.py 로 만든다(손으로 고치지 말 것)\n'
          '// 국토교통부 「도시철도 전체노선」(공공데이터포털, 역 차례) · 국가철도공단 「전체 도시철도역사정보」(철도산업정보센터, 역 자리)\n'
          f'const SUBWAY_DATA = {{ date: {json.dumps(date)},\n  lines: {json.dumps(out_lines, ensure_ascii=False, separators=(",", ":"))},\n'
          f'  st: {json.dumps(st, ensure_ascii=False, separators=(",", ":"))} }};\n')
    open(OUT, 'w', encoding='utf-8').write(js)
    print('썼음:', OUT, f'{len(js.encode()) // 1024}KB')


def read_table_raw(path):
    raw = open(path, 'rb').read()
    for enc in ('utf-8-sig', 'cp949'):
        try:
            return list(csv.DictReader(io.StringIO(raw.decode(enc))))
        except UnicodeDecodeError:
            pass
    return []


if __name__ == '__main__':
    main(sys.argv[1:])
