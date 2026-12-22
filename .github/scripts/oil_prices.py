"""오피넷 「제품별 평균판매가격」 일간 CSV를 받아 oil-prices.json을 갱신한다.
형식: {"YYYY-MM-DD": [보통휘발유, 자동차용경유]} (전국 평균, 원/L)
사용: python oil_prices.py [시작일 YYYYMMDD]   (생략하면 최근 40일)
"""
import csv, datetime as dt, http.cookiejar, io, json, re, sys, urllib.parse, urllib.request
from pathlib import Path

BASE = 'https://www.opinet.co.kr/user/dopospdrg/'
OUT = Path(__file__).resolve().parents[2] / 'oil-prices.json'


def fetch(start, end):
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = [('User-Agent', 'Mozilla/5.0'), ('Referer', BASE + 'dopOsPdrgSelect.do')]
    op.open(BASE + 'dopOsPdrgSelect.do', timeout=60).read()
    s, e = f'{start:%Y%m%d}', f'{end:%Y%m%d}'
    form = dict(all_chk_cnt=5, INIF_FLAG='N', chk_cnt=4, h_maxDD=e, sta_dt=s, end_dt=e, TERM='D',
                STA_Y=s[:4], STA_M=s[4:6], STA_D=s[6:], END_Y=e[:4], END_M=e[4:6], END_D=e[6:],
                OIL_CD_B034='Y', OIL_CD_B027='Y', OIL_CD_D047='Y', OIL_CD_C004='Y', equal='Y')
    body = op.open(BASE + 'dopOsPdrgCsv.do', urllib.parse.urlencode(form).encode(), timeout=60).read()
    rows = list(csv.reader(io.StringIO(body.decode('euc-kr'))))
    g, d = rows[0].index('보통휘발유'), rows[0].index('자동차용경유')
    got = {}
    for r in rows[1:]:
        m = re.fullmatch(r'(\d{4})년(\d\d)월(\d\d)일', r[0].strip()) if r else None
        if m:
            got['-'.join(m.groups())] = [float(r[g].replace(',', '')), float(r[d].replace(',', ''))]
    return got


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
