#!/usr/bin/env python3
# 노면 색깔 유도선 자료 만들기: python3 -I tools/guidelines.py <현황.csv> <재도색현황.csv> <현황 기준일 YYYY-MM-DD>
#  · 현황(한국도로공사_노면색깔유도선 현황): 노선명·시설물 명칭·방향·분기형태·좌·우(색)·비고(분기점·나들목 …) — 가장 최근 목록
#  · 재도색 현황: 같은 줄에 노면문자 좌·우(길바닥 글자: 갈라지는 쪽 방면) — 색이 같은 줄에서만 글자를 가져온다
# 고속도로 갈림길(분기점·나들목·국도접속부)만 남기고, 요금소 차로(하이패스 청색·화물차 주황)·휴게소·졸음쉼터 줄은 뺀다.
# 결과: src/js/07c-gldata.js 의 GL_DATA
#   rows: [노선, 시설물, 구분(J 분기점·I 나들목), 방향, 왼쪽 색, 오른쪽 색, 왼쪽 글자, 오른쪽 글자]
#   노선·시설물은 줄인 이름(앱의 glRoad·glFac 과 같은 규칙), 방향은 ‘,’로, 글자는 낱말을 ‘/’로 잇는다
import csv, io, json, os, re, sys

# 한국도로공사 노선명(줄인 것) → OpenStreetMap 의 고속도로 이름(줄인 것). 앱도 같은 표로 OSM 이름을 줄인다
ALIAS = {
    '서울외곽': '수도권제1순환', '서울외곽순환': '수도권제1순환', '제2순환': '수도권제2순환',
    '중앙선의지선': '중앙지선', '남해1지선': '남해제1지선', '남해2지선': '남해제2지선',
    '청주영덕': '당진영덕', '당진대전': '당진영덕', '당진청주': '당진영덕',
    '대구포항': '새만금포항', '익산장수': '새만금포항', '익산포항': '새만금포항',
    '부산포항': '동해', '구리포천': '세종포천', '대전통영': '통영대전', '88올림픽': '광주대구',
    # 휴게소·졸음쉼터·나들목 위치 자료(tools/facilities.py)의 예전·구간 노선명
    '청주상주': '당진영덕', '부산울산': '동해', '울산포항': '동해', '포항영덕': '동해', '밀양울산': '함양울산',
    '광주광역시대구': '광주대구', '대전라남도부순환': '대전남부순환',
}
# 괄호 안이 실제 노선인 이름(괄호를 지우기 전에 바꾼다)
PRE = {'중부선(대전통영)': '통영대전'}
ROUTES = set()


def read(path):
    raw = open(path, 'rb').read()
    for enc in ('utf-8-sig', 'cp949'):
        try:
            return list(csv.DictReader(io.StringIO(raw.decode(enc))))
        except UnicodeDecodeError:
            pass
    raise SystemExit('인코딩을 알 수 없음: ' + path)


def road(name):
    s = re.sub(r'\s', '', name or '')
    s = PRE.get(s, s)
    s = re.sub(r'\(.*?\)', '', s)
    s = s.replace('고속도로', '').replace('고속국도', '').replace('선의지선', '지선').replace('선지선', '지선')
    if not s.endswith('지선'):
        s = re.sub(r'선$', '', s)
    return ALIAS.get(s, s)


SUFFIX = re.compile(r'(분기점|나들목|영업소|톨게이트|요금소|휴게소|졸음쉼터|쉼터|하이패스|스마트|IC|JCT|JC|TG)$', re.I)
REST = re.compile(r'(휴게소|SA|졸음쉼터|쉼터)$', re.I)


def fac(name):
    s = re.sub(r'\s|\(.*?\)', '', name or '')
    while True:
        t = SUFFIX.sub('', s)
        if not t or t == s:
            return s
        s = t


def color(c):
    c = re.sub(r'\s', '', c or '')
    if not c or '미개통' in c or re.search(r'[,/(]', c):
        return ''
    if '분홍' in c or '분혹' in c:
        return '분홍'
    if '녹' in c or '초록' in c or '연두' in c:
        return '녹색'
    if '청' in c or '파' in c:
        return '파랑'
    if '주황' in c:
        return '주황'
    return ''


def colors(c):
    """한 칸에 여러 색(요금소 차로: ‘청색, 주황색’)을 적은 것까지 모두: ‘파랑·주황’"""
    out = []
    for w in re.split(r'[,/()\s]+', c or ''):
        k = color(w)
        if k and k not in out:
            out.append(k)
    return '·'.join(out)


def cat(s):
    s = s or ''
    out = ''
    if '분기점' in s:
        out += 'J'
    if '나들목' in s or '국도접속' in s or '하이패스' in s.lower():
        out += 'I'
    return out


TOLL_DIR = re.compile(r'^(진입|진출|출구|출구부|진입부|진출부|진입부,진출부)$')
TOLL_FORM = re.compile(r'영업소|하이패스|TG|진입|진출')


def direction(d):
    d = re.sub(r'\s', '', d or '').replace('/', ',')
    return '' if d == '양방향' else d


# 길바닥 글자 → 낱말들. ‘대구/양산’ ‘목포 안산’ ‘인제IC휴게소’ → [대구, 양산] [목포, 안산] [인제]
#  · 갈림길 꼬리(IC·분기점 …)와 길 안내가 아닌 글자(휴게소·하이패스·대형·소형 …)는 뺀다
#  · ‘호남선’처럼 고속도로를 가리키면 줄인 노선 이름(호남)
CUT = re.compile(r'(IC|JCT|JC|TG|SA|나들목|분기점|톨게이트|요금소|휴게소|졸음쉼터|쉼터|하이패스전용|하이패스차로|하이패스)', re.I)
STOP = {'고속도로', '대형', '소형', '본선', '전용', '차로', '화물차', '화물차량', '승용차', '버스', '이륜차량', '진입', '진출', '금지',
        '진입금지', '제한', '이상', '무인수납', '무인정산', '현금전자', '본선진입제한'}
# 붙여 쓴 것처럼 보여도 한 이름인 것(나누지 않는다): 공항·대교·혁신도시·산업단지 …
KEEP = re.compile(r'(공항|대교|도시|단지|마을|머리|터널|항|역)$')


def words(t):
    t = re.sub(r'\(.*?\)', ' ', t or '')
    t = CUT.sub(' ', t)
    out = []
    for w in re.split(r'[\s/,·.\-→~]+', t):
        if len(w) < 2 or w in STOP or re.search(r'[0-9A-Za-z]', w):
            continue
        if w.endswith('선') and road(w) in ROUTES:
            w = road(w)
        out.append(w)
    return out


def segment(w, vocab):
    """붙여 쓴 ‘서울판교’ ‘무안나주’를 아는 낱말로 나눈다: 아는 낱말이 덮는 글자가 가장 많게, 같으면 조각이 적게. 조각은 2글자 이상"""
    n = len(w)
    best = [None] * (n + 1)
    best[0] = (0, 0, [])
    for i in range(n):
        if best[i] is None:
            continue
        for j in range(i + 2, n + 1):
            piece = w[i:j]
            cand = (best[i][0] + (j - i if piece in vocab else 0), best[i][1] - 1, best[i][2] + [piece])
            if best[j] is None or cand[:2] > best[j][:2]:
                best[j] = cand
    return best[n][2] if best[n] and best[n][0] >= 2 else [w]


def main(cur_path, rep_path, date):
    global ROUTES
    cur, rep = read(cur_path), read(rep_path)
    ROUTES = set(road(r['노선명']) for r in cur) | set(ALIAS.values())
    facs = set(fac(n) for r in cur for n in (r['시설물 명칭'] or '').split(','))
    vocab = set(facs)
    for r in rep:
        for t in (r['노면문자 좌'], r['노면문자 우']):
            vocab.update(words(t))
    for r in cur:
        for d in direction(r['방향']).split(','):
            vocab.update(words(d))

    def toks(t):
        out = []
        for w in words(t):
            out.append(w)
            if len(w) >= 4 and w not in facs and w not in ROUTES and not KEEP.search(w):
                seg = segment(w, vocab - {w})
                if len(seg) > 1:
                    out.extend(seg)
        return '/'.join(dict.fromkeys(out))

    # 길바닥 글자: 재도색 현황에서 노선·시설물·방향·색이 같은 줄. 같은 자리의 나들목·분기점은 분기형태(1점1분기·Y형분기 …)로
    # 가리고, 그래도 글자가 여러 가지면(어느 줄 것인지 모르면) 넣지 않는다
    by_form, by_base = {}, {}
    for r in rep:
        tl, tr = toks(r['노면문자 좌']), toks(r['노면문자 우'])
        if not (tl or tr):
            continue
        base = (road(r['노선명']), fac(r['시설물 명칭']), direction(r['방향']), color(r['색상 좌']), color(r['색상 우']))
        by_form.setdefault(base + ((r['분기형태'] or '').strip(),), set()).add((tl, tr))
        by_base.setdefault(base, set()).add((tl, tr))

    def text_of(base, form):
        got = by_form.get(base + (form,)) or by_base.get(base) or set()
        return next(iter(got)) if len(got) == 1 else ('', '')

    rows, seen, skip = [], set(), 0
    toll, tseen = [], set()
    for r in cur:
        c = cat(r['비고'])
        d = direction(r['방향'])
        form = (r['분기형태'] or '').strip()
        # 요금소(영업소) 차로 유도선: 하이패스 청색·4.5톤 이상 화물차 주황 … — 들어갈 때(in)·나갈 때(out)·모름('')
        if '영업소' in (r['비고'] or '') or '영업소' in form:
            io_ = 'in' if '진입' in d else 'out' if ('진출' in d or '출구' in d) else ''
            t = [road(r['노선명']), fac(r['시설물 명칭']), io_, colors(r['좌']), colors(r['우'])]
            if (t[3] or t[4]) and json.dumps(t, ensure_ascii=False) not in tseen:
                tseen.add(json.dumps(t, ensure_ascii=False))
                toll.append(t)
            skip += 1
            continue
        cl, cr = color(r['좌']), color(r['우'])
        if not c or TOLL_DIR.match(d) or TOLL_FORM.search(form) or not (cl or cr):
            skip += 1
            continue
        rd, whole = road(r['노선명']), fac(r['시설물 명칭'])
        tl, tr = text_of((rd, whole, d, cl, cr), form)
        dd = ','.join(dict.fromkeys(w for x in d.split(',') for w in (words(x) or [x]) if w))
        names = [n.strip() for n in (r['시설물 명칭'] or '').split(',')]
        for nm in names:
            if not nm or REST.search(nm):          # 휴게소·졸음쉼터 이름(같은 줄의 나들목만 남긴다)
                continue
            cc = c if len(names) == 1 else ('J' if re.search(r'분기점|JCT?$', nm, re.I) else ('I' if 'I' in c else c))
            row = [rd, fac(nm), cc, dd, cl, cr, tl if cl else '', tr if cr else '']
            key = json.dumps(row, ensure_ascii=False)
            if key in seen:
                continue
            seen.add(key)
            rows.append(row)
    rows.sort(key=lambda x: (x[0], x[1], x[2], x[3]))
    toll.sort(key=lambda x: (x[0], x[1], x[2]))
    data = {'date': date, 'src': '한국도로공사 노면색깔유도선 현황·재도색 현황(노면문자)', 'alias': ALIAS, 'rows': rows, 'toll': toll}
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'js', '07c-gldata.js')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('// ───────────────────────── 노면 색깔 유도선 자료(만든 파일 — 손으로 고치지 않는다) ─────────────────────────\n')
        f.write('// tools/guidelines.py 가 한국도로공사 「노면색깔유도선 현황」·「재도색 현황」(공공데이터포털)에서 만든다.\n')
        f.write('// rows: [노선, 시설물, 구분(J 분기점·I 나들목), 방향, 왼쪽 색, 오른쪽 색, 왼쪽 글자, 오른쪽 글자]\n')
        f.write('//  — 노선·시설물은 줄인 이름(glRoad·glFac), 방향은 ‘,’로, 길바닥 글자는 낱말을 ‘/’로 잇는다\n')
        f.write('// toll: [노선, 영업소, in 들어갈 때·out 나갈 때·\'\' 모름, 왼쪽 색들, 오른쪽 색들] — 요금소 차로 유도선(색은 ‘·’로)\n')
        f.write('const GL_DATA = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    with_text = sum(1 for x in rows if x[6] or x[7])
    print(f'{len(rows)}줄(글자 있는 줄 {with_text}), 뺀 줄 {skip}, 노선 {len(set(x[0] for x in rows))}, '
          f'갈림길 {len(set((x[0], x[1], x[2]) for x in rows))}, 요금소 {len(set((x[0], x[1]) for x in toll))}곳({len(toll)}줄) → {os.path.normpath(out)}')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit('사용법: python3 -I tools/guidelines.py <현황.csv> <재도색현황.csv> <YYYY-MM-DD>')
    main(*sys.argv[1:])
