#!/usr/bin/env python3
# 휴게소·졸음쉼터·나들목(요금소) 위치 자료 만들기:
#   python3 -I tools/facilities.py <전국휴게소정보표준데이터.csv> <전국졸음쉼터표준데이터.csv> <locationinfoIc.json>
#  · 전국휴게소정보표준데이터(한국도로공사, 공공데이터포털): 휴게소명(진행 방향), 노선, 방향, 위도·경도, 종류, 주유소·LPG·전기차 충전 …
#  · 전국졸음쉼터표준데이터(한국도로공사): 졸음쉼터명, 노선, 방향(‘서울기점 + 부산종점’), 위도·경도, 화장실·주차면수
#  · 한국도로공사_고속도로 출입시설 위치정보(LOD, data.ex.co.kr locationinfoIc): 나들목(IC)·분기점(JCT) 이름·노선·좌표
# 결과: src/js/07e-facdata.js 의 FAC_DATA
#   rest:  [이름, 방향, 노선, 경도, 위도, 종류(0 일반·1 화물차·2 간이), 편의시설(F 주유·L LPG·E 전기차 충전·M 경정비·P 약국·N 수유실·B 버스 환승)]
#   sleep: [이름, 방향, 노선, 경도, 위도, 화장실(1/0), 주차면수]
#   ic:    [이름, 구분(I 나들목·J 분기점), 노선, 경도, 위도]
#   노선은 노면 색깔 유도선 자료와 같은 줄인 이름(glRoad), 방향은 그쪽으로 가는 차가 쓰는 시설이면 그 방면(‘부산’), 양쪽이면 ‘양방향’
import csv, importlib.util, io, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('guidelines', os.path.join(HERE, 'guidelines.py'))
GL = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(GL)
road, fac = GL.road, GL.fac


def read_csv(path):
    raw = open(path, 'rb').read()
    for enc in ('utf-8-sig', 'cp949'):
        try:
            return list(csv.DictReader(io.StringIO(raw.decode(enc))))
        except UnicodeDecodeError:
            pass
    raise SystemExit('인코딩을 알 수 없음: ' + path)


def num(v, nd=6):
    try:
        return round(float(v), nd)
    except (TypeError, ValueError):
        return None


def in_korea(lon, lat):
    return lon is not None and lat is not None and 124 < lon < 132 and 33 < lat < 39


def rests(rows):
    out, dates = [], set()
    kinds = {'일반휴게소': 0, '화물차휴게소': 1, '간이휴게소': 2}
    flag = [('주유소유무', 'F'), ('LPG충전소유무', 'L'), ('전기차충전소유무', 'E'), ('경정비가능여부', 'M'), ('약국유무', 'P'), ('수유실유무', 'N'), ('버스환승가능여부', 'B')]
    for r in rows:
        lon, lat = num(r['경도']), num(r['위도'])
        if not in_korea(lon, lat):
            continue
        m = re.match(r'^(.*?)\s*\((.*?)\)\s*$', r['휴게소명'].strip())
        name, toward = (m.group(1), m.group(2)) if m else (r['휴게소명'].strip(), '')
        d = (r['도로노선방향'] or '').strip()
        if d == '양방향':
            toward = '양방향'
        out.append([name, toward, road(r['도로노선명']), lon, lat, kinds.get(r['휴게소종류'].strip(), 0),
                    ''.join(k for col, k in flag if (r.get(col) or '').strip().upper() == 'Y')])
        dates.add(r.get('데이터기준일자', ''))
    return sorted(out, key=lambda x: (x[2], x[0], x[1])), max(dates) if dates else ''


def sleeps(rows):
    out, dates = [], set()
    for r in rows:
        lon, lat = num(r['경도']), num(r['위도'])
        if not in_korea(lon, lat):
            continue
        m = re.search(r'\+\s*(.+?)종점', r['도로노선방향'] or '')
        toward = m.group(1).strip() if m else ''
        try:
            park = int(float(r['주차면수'] or 0))
        except ValueError:
            park = 0
        out.append([r['졸음쉼터명'].strip(), toward, road(r['도로노선명']), lon, lat, 1 if (r['화장실유무'] or '').strip().upper() == 'Y' else 0, park])
        dates.add(r.get('데이터기준일자', ''))
    return sorted(out, key=lambda x: (x[2], x[0], x[1])), max(dates) if dates else ''


def ics(path):
    d = json.loads(open(path, 'rb').read().decode('utf-8-sig'))
    P = 'http://data.ex.co.kr:80/link/def/'
    out, seen = [], set()
    for v in d.values():
        g = lambda k: ((v.get(P + k) or [{}])[0].get('value') or '').strip()
        name, lon, lat = g('icName'), num(g('xValue')), num(g('yValue'))
        if not name or not in_korea(lon, lat):
            continue
        cat = 'J' if re.search(r'(JCT|JC|분기점)$', name, re.I) else 'I'
        row = [name, cat, road(g('routeName')), lon, lat]
        key = (row[0], row[2])
        if key in seen:
            continue
        seen.add(key)
        out.append(row)
    return sorted(out, key=lambda x: (x[2], x[0]))


def main(rest_path, sleep_path, ic_path):
    rest, rdate = rests(read_csv(rest_path))
    sleep, sdate = sleeps(read_csv(sleep_path))
    ic = ics(ic_path)
    data = {'date': {'rest': rdate, 'sleep': sdate}, 'src': '한국도로공사 전국휴게소정보표준데이터·전국졸음쉼터표준데이터·고속도로 출입시설 위치정보',
            'rest': rest, 'sleep': sleep, 'ic': ic}
    out = os.path.join(HERE, '..', 'src', 'js', '07e-facdata.js')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('// ───────────────────────── 휴게소·졸음쉼터·나들목 위치 자료(만든 파일 — 손으로 고치지 않는다) ─────────────────────────\n')
        f.write('// tools/facilities.py 가 한국도로공사 자료(공공데이터포털·고속도로 공공데이터 포털)에서 만든다.\n')
        f.write('// rest: [이름, 방향, 노선, 경도, 위도, 종류(0 일반·1 화물차·2 간이), 편의시설 F 주유·L LPG·E 전기차·M 경정비·P 약국·N 수유실·B 버스 환승]\n')
        f.write('// sleep: [이름, 방향, 노선, 경도, 위도, 화장실 1/0, 주차면수]   ic: [이름, I 나들목·J 분기점, 노선, 경도, 위도]\n')
        f.write('const FAC_DATA = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print(f'휴게소 {len(rest)}({rdate}) · 졸음쉼터 {len(sleep)}({sdate}) · 나들목·분기점 {len(ic)} → {os.path.normpath(out)}')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit('사용법: python3 -I tools/facilities.py <휴게소.csv> <졸음쉼터.csv> <locationinfoIc.json>')
    main(*sys.argv[1:])
