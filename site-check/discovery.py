"""One snapshot for a serial, public, read-only Chrome review."""
import json,re,sys,subprocess
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
ROOT='https://www.thewklyn.com'
PAGES={'/','/schedule','/interview','/space','/feature','/POPUP-ITEMS','/popup-portfolio','/trend','/inquiry','/seongsu-popup-rental','/ai-popup-search','/report','/main','/39','/57','/58'}
def get(url):
    return subprocess.check_output(['curl','--fail','--silent','--show-error','--compressed','--proto','=https','--max-time','90','--max-filesize','24000000',url])
def build(primary,native):
    rows={}
    for xml in [primary,native]:
        for item in ET.fromstring(xml).findall('{*}url'):
            url=item.findtext('{*}loc')
            date=item.findtext('{*}lastmod','')
            if date and date[:10]<'2026-12-01':continue
            b=urlsplit(url)
            q=parse_qs(b.query,keep_blank_values=True)
            path=b.path.rstrip('/') or '/'
            if not url.startswith(ROOT+'/') or path not in PAGES or b.fragment or not re.fullmatch(r'[a-zA-Z0-9/?=&_-]+',b.path+b.query):
                raise ValueError('Check sitemap page format')
            allowed={'ln','post','idx','bmode','topic','category','popup'}
            if not q.keys()<=allowed or any(len(v)!=1 for v in q.values()) or q.get('bmode',['view'])!=['view']:raise ValueError('Unknown public route')
            if any(not q[k][0].isdigit() for k in ('idx','post','popup') if k in q):raise ValueError('Unknown public identifier')
            if q.get('ln',['ko'])[0] not in ('ko','en','ja','zh-tw','zh-cn'):raise ValueError('Review language')
            rows.setdefault(url,{'url':url,'date':date})
    if len(rows)<4000 or len(rows)>5000 or not {ROOT+p for p in PAGES}<=rows.keys():raise ValueError('Check snapshot size')
    return sorted(rows.values(),key=lambda a:('?' in a['url'],not a['date'],a['url']))
if __name__=='__main__':
    if len(sys.argv)>1:
        src=Path(sys.argv[1])
        data=build((src/'all.xml').read_bytes(),(src/'native.xml').read_bytes())
    else:
        robots=get(ROOT+'/robots.txt').decode('utf-8-sig')
        url=next(x for x in re.findall(r'(?im)^sitemap:\s*(\S+)',robots) if re.fullmatch(r'https://[a-z0-9]+\.supabase\.co/functions/v1/site-sitemap\?s=wkly&fmt=xml&hl=0',x))
        data=build(get(url),get(ROOT+'/sitemap.xml'))
    Path('discovery-plan.json').write_text(json.dumps(data))
    print('Public URLs:',len(data))
