from pathlib import Path
from collections import Counter
import os,json,csv
out=Path('final')
out.mkdir(exist_ok=True)
parts={}
for path in Path('reports').glob('wkly-mobile-*/summary.json'):
    item=json.loads(path.read_text())
    idx,attempt=item['part'],int(path.parent.name.split('-')[-1])
    if idx not in parts or parts[idx][0]<attempt:
        parts[idx]=(attempt,item,json.loads((path.parent/'metrics.json').read_text()))
rows=[r for _,_,records in parts.values() for r in records]
count=lambda key:sum(d[key] for _,d,_ in parts.values())
pc=sum(r['pc'] for r in rows)
mobile=len(set(r['url'] for r in rows if not r['pc']))
missing=int(os.environ['EXPECTED'])-len(parts)
incomplete=missing!=0 or count('checked')!=count('planned') or len(rows)!=mobile+pc or count('paused')
label=('Partial' if incomplete else 'Complete')+f" mobile {mobile} PC {pc} skipped {count('skipped')} errors {count('errors')} review {count('review')} patched {count('patch')}"
print(label)
counts=Counter(x for row in rows for x in row['errors']+row['review'])
with open(out/'summary.txt','w') as f:
    print(label,file=f)
    print('Missing batches',missing,file=f)
    for name,n in sorted(counts.items()): print(name,n,file=f)
    for row in [r for r in rows if r['errors']][:25]:print(row['url'],','.join(row['errors']),file=f)
with open(out/'pages.csv','w',encoding='utf-8-sig',newline='') as f:
    writer=csv.writer(f)
    fields=['url','at','pc','status','patch','overflow','breakage','tiny','footerTiny','clip','long','overlap','script','failedChecks','errors','review']
    writer.writerow(fields)
    for row in rows:writer.writerow([','.join(row[k]) if k in ['errors','review'] else row.get(k,'') for k in fields])
with open(os.environ['GITHUB_STEP_SUMMARY'],'a')as f:print('## THE WKLY\n\n'+(out/'summary.txt').read_text().replace('\n','  \n'),file=f)
with open(os.environ['GITHUB_OUTPUT'],'a')as f:print('label='+label,file=f)
if incomplete:raise SystemExit(1)
