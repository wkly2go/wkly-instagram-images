"""Private, read-only settlement readers. Return only validated trade totals."""
import datetime as dt
import io
import re
import unicodedata
import zipfile
from collections import Counter, defaultdict
from decimal import Decimal
import openpyxl
import xlrd

ROLES = {'목공 제작 노임':('wood','공수'), '도장 노임':('paint','공수'),
         '왕복 운송':('transport','식'), '설치':('installation','식'), '철거':('dismantling','식')}
TERMS = {'wood':365,'paint':365,'transport':90,'installation':90,'dismantling':90}
COLUMNS = ['프로젝트','정산일','공종','단위','실제수량','실행금액','상태','범위','금액기준']
LABELS = {'운송':'transport','설치':'installation','철거':'dismantling'}

def check(ok, reason):
    if not ok:
        raise ValueError(reason)

def won(x):
    check(type(x) in (int,float) and 0 < x <= 500000000 and x == int(x),'invalid-amount')
    return int(x)

def norm(value):
    return unicodedata.normalize('NFC',str(value or '')).strip()

def get(row, i):
    return row[i] if len(row)>i else None

def read(raw, sheet):
    check(len(raw)<=12*1024**2, 'oversize')
    if raw.startswith(b'PK'):
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            check(sum(v.file_size for v in z.infolist())<64*1024**2 and len(z.infolist())<2000,'oversize-archive')
        w=openpyxl.load_workbook(io.BytesIO(raw),read_only=True,data_only=True,keep_links=False)
        try:
            check(sheet in w.sheetnames, 'missing-sheet')
            s=w[sheet]
            check((s.max_row or 0)<=15000 and (s.max_column or 0)<=600,'sheet-size')
            return list(s.iter_rows(max_col=24,values_only=True))
        finally:
            w.close()
    w=xlrd.open_workbook(file_contents=raw,on_demand=True)
    try:
        check(sheet in w.sheet_names(),'missing-sheet')
        s=w.sheet_by_name(sheet)
        check(s.nrows<=15000,'sheet-size')
        return [s.row_values(i,0,24) for i in range(s.nrows)]
    finally:
        w.release_resources()

def obs(role, day, rate, qty, project):
    amount=won(rate)
    check(10000<=amount<=10000000,'range')
    check(type(qty) in (int,float) and 0<qty<=1000 and (qty*2)%1==0,'invalid-quantity')
    return dict(role=role,day=day.isoformat(),rate=amount,qty=qty,project=project)

def hybe(rows, day, project):
    header=[i for i,r in enumerate(rows) if norm(get(r,6)).startswith('실제 견적·발주 금액')]
    check(len(header)==1,'summary-header')
    out=[]
    for r in rows[header[0]+1:]:
        label=norm(get(r,2))
        if norm(get(r,11))!='실제 반영':continue
        labor=re.fullmatch(r'(목공 제작 노임|도장 노임) \[(\d+(?:\.5)?)공수\]',label)
        if labor:
            role=ROLES[labor[1]][0]
            qty=float(labor[2])
            check(qty>0,'summary-quantity')
            amount=won(r[6])/qty
        else:
            role=LABELS.get(label.split(' [')[0])
            if not role or ' [' not in label:continue
            if role=='transport' and not ('왕복' in label or ('설치' in label and '철거' in label)):continue
            if any(t in label for t in ['포함','혼합','상하차','폐기','자재','소계','합계']):continue
            amount,qty=r[6],1
        check(not any(v['role']==role for v in out),'duplicate-package')
        out.append(obs(role,day,amount,qty,project))
    check(out,'no-actuals')
    return out

def payment(rows):
    check(rows[4][10]=='결제금액' and norm(rows[4][11]).startswith('지급완료'),'register-header')
    wood=Counter()
    paint=[]
    for r in rows[5:]:
        if get(r,11)!='Y':continue
        if norm(r[4])=='목공':
            wood[won(r[10])]+=1
        if norm(r[4]).replace(' ','')=='수성페인트작업/추가공사':
            paint.append(won(r[10]))
    return wood,paint

def end_day(value,year):
    # Month-only amounts and single, unitemised lump sums are not day rates.
    if isinstance(value,dt.datetime):return value.date()
    match=re.fullmatch(r'\d{1,2}/\d{1,2}\s*~\s*(\d{1,2})/(\d{1,2})',norm(value))
    if match:return dt.date(year,int(match[1]),int(match[2]))

def carpentry(books, paid, year, project):
    periods={}
    for rows in books:
        check([rows[1][3],rows[2][11],rows[2][12],rows[2][13],rows[2][22]]==
              ['업무구분','수량','단가','사업소득','지급액'],'payroll-header')
        for r in rows[3:]:
            if norm(get(r,3))!='목공':continue
            day=end_day(r[2],year)
            if not day or not get(r,11) or r[11]<=1:continue
            qty,rate,gross,net=r[11],won(r[12]),won(r[13]),won(r[22])
            if qty*rate!=gross or not 0.9*gross<=net<=gross or not paid[net]:continue
            key=(day,qty,rate,net)
            periods[key]=obs('wood',day,rate,qty,project)
    result=[]
    # A repeated take-home amount is not evidence of which date was paid.
    needed=Counter(k[-1] for k in periods)
    left=paid.copy()
    for k in sorted(periods,reverse=True):
        if left[k[-1]] and paid[k[-1]]>=needed[k[-1]]:
            left[k[-1]]-=1
            result.append(periods[k])
    check(result,'unmatched-carpentry')
    return result

def painting(rows, paid, day, project):
    check(norm(rows[32][0]).replace(' ','')=='총계' and 'VAT별도' in norm(rows[32][14]).replace(' ',''),'paint-header')
    contract=won(rows[32][13])
    check(paid.count(round(contract*1.1))==1,'paint-payment-mismatch')
    rates=Counter()
    for r in rows[34:]:
        if norm(get(r,4))!='인' or not re.search('인건비|도장',norm(r[1])):continue
        qty,rate,total=won(r[5]),won(r[10]),won(r[11])
        check(qty*rate==total and r[13]==total and not r[7],'mixed-paint')
        rates[rate]+=qty
    check(len(rates)==1,'paint-rate-mismatch')
    rate,qty=next(iter(rates.items()))
    return [obs('paint',day,rate,qty,project)]

def standard(rows, scope):
    check([norm(x) for x in rows[0][:9]]==COLUMNS,'settlement-header')
    out=[]
    for r in rows[1:]:
        if not any(r) or norm(get(r,6)) not in ('지급완료','정산완료'):continue
        if get(r,7)!=scope or get(r,2) not in ROLES:continue
        project,day,label,unit,qty,cost=r[:6]
        role,expected=ROLES[label]
        check(isinstance(project,str) and re.fullmatch(r'[A-Za-z0-9_-]{2,50}',project),'project-key')
        if isinstance(day,dt.datetime):day=day.date()
        else:day=dt.date.fromisoformat(norm(day))
        check(expected==unit and r[8]==('공제전' if role in ['paint','wood'] else '실행액'),'basis')
        check(type(qty) in (int,float) and qty>0 and (role in ['wood','paint'] or qty==1),'quantity')
        rate=Decimal(won(cost))/Decimal(str(qty))
        check(rate==rate.to_integral_value(),'fractional-price')
        out.append(obs(role,day,int(rate),qty,project))
    return out

def build(observations,today,baseline=None):
    groups=defaultdict(dict)
    for row in observations:
        key=(row['day'],row['project'])
        role=row['role']
        age=(today-dt.date.fromisoformat(row['day'])).days
        check(age>=0,'future-date')
        if age>TERMS[role]:continue
        old=groups[role].get(key)
        check(not old or old['rate']==row['rate'],'conflicting-amount')
        groups[role][key]=row
    prices={}
    for role in TERMS:
        check(groups[role],'missing-or-expired-'+role)
        ordered=sorted(groups[role].values(),key=lambda r:r['day'],reverse=True)
        latest=ordered[0]
        check(len({v['rate'] for v in ordered if v['day']==latest['day']})==1,'conflicting-day')
        previous=baseline and baseline['prices'][role]
        if previous:
            check(latest['day']>=previous['asOf'],'rollback-'+role)
            check(abs(latest['rate']-previous['amount'])*10<=previous['amount']*3,'outlier-'+role)
        prices[role]={'amount':latest['rate'],'asOf':latest['day']}
    return {'version':2,'checked':today.isoformat(),'floors':['a1','a2'],'capacity':3,'prices':prices}
