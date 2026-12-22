"""오피넷 주유소·자동차충전소 평균판매가격 일간 CSV를 받아 oil-prices.json을 갱신한다.
형식: {"YYYY-MM-DD": [보통휘발유, 자동차용경유, 자동차부탄(LPG)]} (전국 평균, 원/L)
사용: python oil_prices.py [시작일 YYYYMMDD]   (생략하면 최근 40일)
"""
import csv, datetime as dt, http.cookiejar, io, json, re, sys, urllib.parse, urllib.request
from pathlib import Path

BASE = 'https://www.opinet.co.kr/user/'
OUT = Path(__file__).resolve().parents[2] / 'oil-prices.json'


def download(page, csv_page, start, end, extra):
    """기간의 일간 CSV를 {날짜: 행} 으로. 날짜는 2026년12월21일 또는 26년12월21일."""
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = [('User-Agent', 'Mozilla/5.0'), ('Referer', BASE + page)]
    op.open(BASE + page, timeout=60).read()
    s, e = f'{start:%Y%m%d}', f'{end:%Y%m%d}'
    form = dict(h_maxDD=e, sta_dt=s, end_dt=e, TERM='D', STA_Y=s[:4], STA_M=s[4:6], STA_D=s[6:],
                END_Y=e[:4], END_M=e[4:6], END_D=e[6:], equal='Y', **extra)
    body = op.open(BASE + csv_page, urllib.parse.urlencode(form).encode(), timeout=60).read()
    rows = list(csv.reader(io.StringIO(body.decode('euc-kr'))))
    got = {}
    for r in rows[1:]:
        m = re.fullmatch(r'(\d{4}|\d\d)년(\d\d)월(\d\d)일', r[0].strip()) if r else None
        if m:
            y, mo, d = m.groups()
            got[f'{y if len(y) == 4 else "20" + y}-{mo}-{d}'] = r
    return rows[0], got


def fetch(start, end):
    num = lambda x: float(x.replace(',', '')) if x.strip() not in ('', '-') else None
    head, oil = download('dopospdrg/dopOsPdrgSelect.do', 'dopospdrg/dopOsPdrgCsv.do', start, end,
                         dict(all_chk_cnt=5, INIF_FLAG='N', chk_cnt=4, OIL_CD_B034='Y', OIL_CD_B027='Y', OIL_CD_D047='Y', OIL_CD_C004='Y'))
    g, d = head.index('보통휘발유'), head.index('자동차용경유')
    head, lpg = download('dopvsavsel/dopVsAvselSelect.do', 'dopvsavsel/dopVsAvselCsv.do', start, end,
                         dict(OIL_CD_K015='Y', OIL_CD_K015_P='Y'))
    if '자동차부탄' not in head[1]:
        sys.exit('자동차부탄 표의 모양이 바뀌었습니다.')
    return {k: [num(r[g]), num(r[d]), num(lpg[k][1]) if k in lpg else None] for k, r in oil.items()}


today = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=9)).date()
end = today - dt.timedelta(days=1)
start = dt.datetime.strptime(sys.argv[1], '%Y%m%d').date() if len(sys.argv) > 1 else today - dt.timedelta(days=40)
data = json.loads(OUT.read_text()) if OUT.exists() else {}
got = {}
while start <= end:  # 한 번에 1년씩
    stop = min(end, start + dt.timedelta(days=364))
    got.update(fetch(start, stop))
    start = stop + dt.timedelta(days=1)
if not got:
    sys.exit('오피넷에서 유가를 받지 못했습니다.')
data.update(got)
OUT.write_text('{\n' + ',\n'.join(f'"{k}":{json.dumps(data[k])}' for k in sorted(data)) + '\n}\n')
print(len(got), '일 갱신, 전체', min(data), '~', max(data), len(data), '일')
