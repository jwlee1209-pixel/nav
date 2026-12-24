# 주유소·가스충전소 자료 만들기 → src/web/fuel.json (앱이 한 번 받아 휴대폰에 저장해 쓰는 목록)
#   python3 -I tools/fuel.py --gas 전국주유소표준데이터.csv [--sell 과거_판매가격(주유소).csv]
#   python3 -I tools/fuel.py --lpg 한국가스안전공사_전국 LPG 충전소 현황.csv
# 한쪽만 주면 다른 쪽은 지금 fuel.json 에 든 것을 그대로 둔다.
#
# 받는 곳
#   · 주유소: 공공데이터포털 15129441 「전국주유소표준데이터」(지방자치단체, 해마다. 자료를 낸 시·군·구만 들어 있다)
#   · 가스충전소: 공공데이터포털 15001643 「한국가스안전공사_전국 LPG 충전소 현황」(분기마다)
#   · --sell 오피넷(opinet.co.kr) ‘과거 판매가격(주유소)’: 지금 영업하는지 견주어 보는 데만 쓰고 앱에는 넣지 않는다.
#     주소·지번·이름 어느 것으로도 거기에 없는 곳은 뺀다. 5km 안에 다른 주유소가 없는 섬·산골이면 ‘영업 확인’ 표시를 달아 남긴다
# 넣지 않는 칸: 대표자명(사람 이름)·직원 수, 휴대전화 번호로 적힌 전화
#
# 줄: 이름|위도|경도|상표|지역|주소|전화|표시   (위도는 33, 경도는 124 를 뺀 10만분의 1도)
#   상표 S SK · G GS · H HD현대오일뱅크 · O S-OIL · A 알뜰 · N 농협 · E E1 · 빈칸 그 밖
#   표시 x 고속도로 안(휴게소)이라 고속도로에서만 들어갈 수 있음 · ? 영업하는지 확인되지 않음
import sys, csv, json, re, math, os, collections

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'web', 'fuel.json')
FACDATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'js', '07e-facdata.js')


def table(path):
    raw = open(path, 'rb').read()
    for enc in ('utf-8-sig', 'cp949'):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    rows = list(csv.reader(text.splitlines()))
    i = next(i for i, r in enumerate(rows) if '위도' in r or '상호' in r or '업소명' in r)
    head = [h.strip() for h in rows[i]]
    return [dict(zip(head, [c.strip() for c in r])) for r in rows[i + 1:] if len(r) >= len(head) - 1 and any(r)]


def hav(a, b):
    k = math.pi / 180
    x = (b[1] - a[1]) * k * math.cos((a[0] + b[0]) / 2 * k)
    return 6371000 * math.hypot(x, (b[0] - a[0]) * k)


# ── 주소 ──
SIDO = [('서울', '서울'), ('부산', '부산'), ('대구', '대구'), ('인천', '인천'), ('대전', '대전'), ('울산', '울산'), ('세종', '세종'),
        ('전남광주통합특별시', '전남광주'), ('광주', '광주'), ('경기', '경기'), ('강원', '강원'), ('충청북', '충북'), ('충북', '충북'), ('충청남', '충남'), ('충남', '충남'),
        ('전북', '전북'), ('전라북', '전북'), ('전라남', '전남'), ('전남', '전남'), ('경상북', '경북'), ('경북', '경북'), ('경상남', '경남'), ('경남', '경남'), ('제주', '제주')]


def split_addr(a):
    """‘경기도 가온시 나래읍 다솜로 12 (라온동)’ → (‘경기 가온시’, ‘나래읍 다솜로 12’)"""
    a = re.sub(r'\([^)]*\)?', ' ', a.split(',')[0])
    a = re.sub(r'(특별자치시|특별자치도|통합특별시|특별시|광역시)(?=\S)', r'\1 ', a)
    a = re.sub(r'(로|길)(?=\d+(-\d+)?$)', r'\1 ', re.sub(r'\s+', ' ', a).strip())
    t = a.split(' ')
    short = next((s for k, s in SIDO if t and t[0].startswith(k)), '')
    if short:
        t = t[1:]
    reg = [short] if short else []
    while t and len(reg) < 3 and re.search(r'[가-힣](시|군|구)$', t[0]):
        reg.append(t.pop(0))
    return ' '.join(reg), ' '.join(t)


def road(a):
    a = re.sub(r'\([^)]*\)', ' ', a.replace(',', ' '))
    return [(x[0].replace(' ', ''), re.sub(r'\s', '', x[1])) for x in re.findall(r'([가-힣A-Za-z0-9·.\-]*?[가-힣0-9]+(?:대로|로|길))\s*(?:지하\s*)?(\d+(?:\s*-\s*\d+)?)(?=\s|$|번|호|\D)', a)]


def lot(a):
    a = re.sub(r'\([^)]*\)', ' ', a.replace(',', ' '))
    return [(x[0], re.sub(r'\s', '', x[1])) for x in re.findall(r'([가-힣0-9]+(?:동|리|가|읍|면))\s*(산?\s*\d+(?:\s*-\s*\d+)?)', a)]


# ── 이름 ──
CORP = r'\(\s*(?:주|유|합|재|사)\s*\)|㈜|㈔|주식회사|유한책임회사|유한회사|합자회사|합명회사'


def clean_name(s, kind='주유소'):
    """‘㈜라온에너지 다솜주유소’ → ‘다솜주유소’. 회사 이름과 직영·지점 같은 말을 떼고 간판에 가까운 이름만"""
    s = re.sub(r'\(\s*(구|전|舊)\s*[:.)][^)]*\)?|\[[^\]]*\]|\s*[(\[]\s*구\)[^)]*$', ' ', s)
    s = re.sub(CORP, ' ', s)
    s = re.sub(r'\s*\(\s*', '(', re.sub(r'\s*\)', ')', s))
    s = re.sub(r'\s+', ' ', s).strip(' ,.-/')
    t = s.split(' ')
    if len(t) > 1 and re.match(r'(셀프|self)?(주유소|충전소)', t[-1], re.I):      # ‘… 충원대로 주유소’처럼 띄어 쓴 것은 한 낱말로
        t[-2:] = [t[-2] + ' ' + t[-1]]
    core = re.sub(r'\(.*?\)|직영|지점|본점|셀프|self|가스|LPG|엘피지|휴게소|주유소.*$|충전소.*$|\s', '', t[-1], flags=re.I)
    if len(t) > 1 and re.search(r'주유소|충전소|휴게소', t[-1]) and len(core) >= 2 and not re.search(r'지점|지소|분점|호점', t[-1]):
        s = t[-1]
    s = re.sub(r'^(?:에스케이|지에스|에이치디)?(?:현대오일뱅크|에너지|칼텍스|네트웍스|엔크린)?\s*직영\s*(?=\S{2,}(?:주유소|충전소))', '', s)
    s = re.sub(r'^직영\s*|\s*직영점?(?=주유소)', '', s)
    s = re.sub(r'(주유소|충전소)\s*(?:본점|지점)$', r'\1', s).strip()
    # ‘한길’처럼 이름만 적힌 곳: 말로 들어도 주유소인 줄 알게
    return s if re.search(r'주유|충전|휴게소|에너지|석유|오일|유화|셀프|self|농협|조합|지점|사업소|판매소|OIL|상사|유통|트럭', s, re.I) else s + kind


BRAND = [('S', r'SK|에스케이'), ('G', r'GS|지에스|칼텍스'), ('H', r'현대|오일뱅크'), ('O', r'S-?OIL|에쓰|에스오일'), ('A', r'알뜰|EX-?OIL'), ('N', r'농협|농업협동조합|NH-?OIL'), ('E', r'E1|이원')]


def brand(*s):
    for v in s:
        for k, r in BRAND:
            if v and re.search(r, v, re.I):
                return k
    return ''


def tel(s):
    s = re.sub(r'[^\d-]', '', s.split(',')[0].split('/')[0])
    d = s.replace('-', '')
    return '' if re.match(r'01\d', d) or not 8 <= len(d) <= 12 else s.strip('-')


def highway_rests():
    """앱에 든 휴게소 자리(07e-facdata.js) — 고속도로 안의 주유소를 알아보는 데"""
    src = open(FACDATA, encoding='utf-8').read()
    d = json.loads(src[src.index('const FAC_DATA = ') + 17:].strip().rstrip(';'))
    return [(x[4], x[3], re.sub(r'[\s(].*$', '', x[0])) for x in d['rest'] if set(x[6]) & {'F', 'L'}]


def on_highway(name, addr, p, rests):
    """고속도로에서만 들어갈 수 있는 곳: 주소가 고속도로이거나 이름에 ‘○○방향’이 붙은 곳, 휴게소 곁(700m)에 있으면서 이름이 그 휴게소이거나 (상)·(하)가 붙은 곳"""
    if re.search(r'고속도로|고속국도', addr) or re.search(r'[가-힣]방향\)', name):
        return True
    core = re.sub(r'\(.*?\)|휴게소|주유소.*$|충전소.*$|셀프|\s', '', name)
    side = re.search(r'휴게소|방면|\((상|하|상행|하행|[가-힣]{2,3})\)', name)
    return any(hav((la, lo), p) < 700 and (side or core == nm or (len(nm) > 3 and nm in core)) for la, lo, nm in rests)


def pack(rows, at, src):
    reg = sorted({r['reg'] for r in rows})
    idx = {k: i for i, k in enumerate(reg)}
    rows.sort(key=lambda r: (round(r['p'][0] * 5), r['p'][1]))
    esc = lambda s: s.replace('|', '/').replace('\n', ' ')
    t = '\n'.join('|'.join([esc(r['name']), str(round((r['p'][0] - 33) * 1e5)), str(round((r['p'][1] - 124) * 1e5)), r['b'], str(idx[r['reg']]), esc(r['addr']), r['tel'], r['f']]).rstrip('|') for r in rows)
    return {'at': at, 'src': src, 'n': len(rows), 'reg': reg, 't': t}


def merge_same(rows):
    """같은 자리(20m 안)에 여러 줄이면 하나로: 영업하는 것, 기준일이 새것이 먼저. 상행·하행처럼 방향이 다르면 둘 다 남긴다"""
    out = []
    grid = collections.defaultdict(list)
    for r in sorted(rows, key=lambda r: (r.get('ok', True), r['at']), reverse=True):
        c = (round(r['p'][0] * 1000), round(r['p'][1] * 1000))
        near = [o for dx in (-1, 0, 1) for dy in (-1, 0, 1) for o in grid[(c[0] + dx, c[1] + dy)]]
        way = lambda s: ''.join(re.findall(r'\(([^)]*)방향\)', s))
        if any(hav(o['p'], r['p']) < 20 and way(o['name']) == way(r['name']) for o in near):
            continue
        grid[c].append(r)
        out.append(r)
    return out


def gas(path, sell):
    R = table(path)
    print('주유소 자료', len(R), '줄')
    byroad, bylot, byname = (collections.defaultdict(list) for _ in range(3))
    norm = lambda s: re.sub(r'[\s.,·\-_/&()]', '', re.sub(r'\([^)]*\)|\[[^\]]*\]|셀프|' + CORP, '', s)).upper()
    if sell:
        S = {r['번호'] if '번호' in r else r['상호'] + r['주소']: r for r in table(sell)}
        print('오피넷', len(S), '곳')
        for r in S.values():
            for k in road(r['주소']):
                byroad[k].append(r)
            for k in lot(r['주소']):
                bylot[k].append(r)
            byname[norm(r['상호'])].append(r)

    def open_now(r):
        if not sell:
            return True
        near = lambda o: any(x and x in o['주소'] for x in r['시군구명'].split()) or (r['시도명'][:2] == '세종' and '세종' in o['주소'])
        return (any(near(o) for k in road(r['소재지도로명주소']) for o in byroad.get(k, [])) or any(near(o) for k in lot(r['소재지지번주소']) for o in bylot.get(k, []))
                or any(near(o) for n in {norm(r['주유소명']), norm(r['주유소명'].split(' ')[-1])} if len(n) > 4 or n == norm(r['주유소명']) for o in byname.get(n, [])))

    rests = highway_rests()
    rows, gone = [], collections.Counter()
    for r in R:
        try:
            p = (float(r['위도']), float(r['경도']))
        except ValueError:
            gone['좌표 없음'] += 1
            continue
        if not (33 < p[0] < 38.7 and 124.5 < p[1] < 131.95):
            gone['좌표 밖'] += 1
            continue
        if re.search(r'삭제|폐업|휴업|말소|취소|판매소로', r['주유소명']):
            gone['문 닫음'] += 1
            continue
        a = r['소재지도로명주소'] or r['소재지지번주소']
        reg, addr = split_addr(a)
        name = clean_name(r['주유소명'])
        x = on_highway(name, a, p, rests)
        rows.append({'name': name, 'p': p, 'b': brand(r['상표구분명'], r['주유소명']), 'reg': reg, 'addr': addr, 'tel': tel(r['전화번호']), 'ok': open_now(r), 'x': x, 'at': r['데이터기준일자']})
    ok = [r for r in rows if r['ok']]
    lone = [r for r in rows if not r['ok'] and not any(abs(o['p'][0] - r['p'][0]) < 0.05 and hav(o['p'], r['p']) < 5000 for o in ok)]
    gone['오피넷에 없음'] = len(rows) - len(ok) - len(lone)
    out = merge_same(ok + lone)
    gone['같은 자리'] = len(ok) + len(lone) - len(out)
    for r in out:
        r['f'] = ('x' if r['x'] else '') + ('' if r['ok'] else '?')
    print('뺀 것', dict(gone), '/ 영업 확인 표시', sum('?' in r['f'] for r in out), '/ 고속도로 안', sum('x' in r['f'] for r in out))
    return pack(out, max(r['데이터기준일자'] for r in R)[:7], '전국주유소표준데이터')


def lpg(path):
    R = table(path)
    print('가스충전소 자료', len(R), '줄', dict(collections.Counter(r.get('관리구분', '') for r in R).most_common(12)))
    rests = highway_rests()
    rows, gone = [], collections.Counter()
    for r in R:
        if '관리구분' in r and '자동차' not in r['관리구분']:       # 가정용 통만 채우는 곳은 뺀다
            gone['자동차 아님'] += 1
            continue
        try:
            p = (float(r['위도']), float(r['경도']))
        except ValueError:
            gone['좌표 없음'] += 1
            continue
        if not (33 < p[0] < 38.7 and 124.5 < p[1] < 131.95):
            gone['좌표 밖'] += 1
            continue
        reg, addr = split_addr(r['주소'])
        name = clean_name(r['업소명'], '충전소')
        x = on_highway(name, r['주소'], p, rests)
        rows.append({'name': name, 'p': p, 'b': brand(r['업소명']), 'reg': reg, 'addr': addr, 'tel': tel(r.get('전화번호', '')), 'x': x, 'at': ''})
    out = merge_same(rows)
    gone['같은 자리'] = len(rows) - len(out)
    for r in out:
        r['f'] = 'x' if r['x'] else ''
    print('뺀 것', dict(gone), '/ 고속도로 안', sum('x' in r['f'] for r in out))
    m = re.search(r'(20\d\d)[-_.]?(\d\d)[-_.]?\d\d', os.path.basename(path))
    return pack(out, f'{m.group(1)}-{m.group(2)}' if m else '', '전국 LPG 충전소 현황')


def main():
    arg = dict(zip(sys.argv[1::2], sys.argv[2::2]))
    if not (arg.keys() & {'--gas', '--lpg'}):
        sys.exit(__doc__ or '쓰는 법은 파일 머리글에')
    d = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else {'v': 1}
    if '--gas' in arg:
        d['gas'] = gas(arg['--gas'], arg.get('--sell'))
    if '--lpg' in arg:
        d['lpg'] = lpg(arg['--lpg'])
    out = arg.get('--out', OUT)
    json.dump(d, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print({k: d[k]['n'] for k in ('gas', 'lpg') if k in d}, os.path.getsize(out) // 1024, 'KB')


main()
