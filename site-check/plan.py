"""Read a single published sitemap snapshot for all serial batches."""
import json, re, subprocess, xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

SITE = 'https://www.thewklyn.com'
SECTIONS = {'/', '/ai-popup-search', '/inquiry', '/interview', '/POPUP-ITEMS',
            '/popup-portfolio', '/report', '/schedule', '/seongsu-popup-rental',
            '/space', '/trend'}
def get(url):
    return subprocess.check_output(['curl','--fail','--silent','--show-error','--compressed',
        '--proto','=https','--retry','2','--retry-delay','20','--max-time','60',
        '--max-filesize','24000000',url])

def inventory(xml):
    rows = {}
    for entry in ET.fromstring(xml).findall('{*}url'):
        date = entry.findtext('{*}lastmod','')
        url = entry.findtext('{*}loc','')
        u = urlsplit(url)
        opt = parse_qs(u.query,keep_blank_values=True)
        if (u.scheme!='https' or u.netloc!='www.thewklyn.com' or u.fragment
                or (u.path.rstrip('/') not in SECTIONS | {'','/58','/main','/39','/57'} and not re.fullmatch(r'/shop_view/[0-9]+',u.path))
                or not re.fullmatch('[a-zA-Z0-9/?=&_-]*',u.path+u.query)
                or not opt.keys() <= {'ln','category','topic','popup','bmode','idx','post'}
                or opt.get('bmode',['view'])!=['view']):
            raise ValueError('Unexpected public sitemap format. Review allowlist before running.')
        rows[url] = dict(url=url, updated=date)
    return sorted(rows.values(),key=lambda item:('?' in item['url'], item['url']))

if __name__=='__main__':
    robots = get(SITE+'/robots.txt').decode('utf-8-sig')
    url = next(v for v in re.findall(r'(?im)^sitemap:\s*(\S+)',robots)
               if re.fullmatch(r'https://[a-z0-9]+\.supabase\.co/functions/v1/site-sitemap\?s=wkly&fmt=xml&hl=0',v))
    pages = {r['url']:r for r in inventory(get(SITE+'/sitemap.xml'))}
    pages.update({r['url']:r for r in inventory(get(url))})
    pages = sorted(pages.values(),key=lambda r: r['url'])
    if not {SITE+p for p in SECTIONS} <= {row['url'] for row in pages} or len(pages)<100:
        raise ValueError('Incomplete public sitemap')
    print('Eligible public pages:',len(pages))
    Path('plan.json').write_text(json.dumps(pages,ensure_ascii=True))
