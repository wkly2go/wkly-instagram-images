"""One read-only Drive snapshot per run. Only the derived book goes to private KV."""
import argparse
import datetime as dt
import json
import os
import re
import time
import tempfile
from pathlib import Path
from settlements import build, carpentry, check, hybe, norm, painting, payment, read, standard

KST=dt.timezone(dt.timedelta(hours=9))
MIME='application/vnd.google-apps.spreadsheet'
XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
XLS='application/vnd.ms-excel'
META='id,name,version,modifiedTime,mimeType,trashed,size'
ROOT='https://www.googleapis.com/drive/v3/files'
KEY='visitor-prices-v2'

def filekey(value):
    check(isinstance(value,str) and re.fullmatch('[A-Za-z0-9_-]{6,180}',value),'file-id')
    return value

class Drive:
    def __init__(self):
        import google.auth
        from google.auth.transport.requests import AuthorizedSession
        creds,_=google.auth.default(scopes=['https://www.googleapis.com/auth/drive.readonly'])
        self.session=AuthorizedSession(creds)

    def get(self,path,args):
        response=self.session.get(ROOT+path,params=args,timeout=(10,60))
        response.raise_for_status()
        return response

    def meta(self,key):
        x=self.get('/'+filekey(key),{'fields':META,'supportsAllDrives':True}).json()
        check(not x.get('trashed'),'deleted-source')
        return x

    def children(self,folder):
        token=None
        for _ in range(30):
            r=self.get('',{'q':"'"+filekey(folder)+"' in parents and trashed=false",
                'fields':'nextPageToken,incompleteSearch,files('+META+')','pageToken':token,
                'pageSize':250,'includeItemsFromAllDrives':True,'supportsAllDrives':True}).json()
            check(not r.get('incompleteSearch'),'partial-drive-list')
            yield from r['files']
            token=r.get('nextPageToken')
            if not token:return
        raise ValueError('too-many-pages')

    def fetch(self,m):
        path='/'+filekey(m['id'])
        check(m['mimeType'] in (MIME,XLSX,XLS) and int(m.get('size') or 0)<12*1024**2,'unsupported-format')
        if m['mimeType']==MIME:
            data=self.get(path+'/export',{'mimeType':XLSX}).content
        else:
            data=self.get(path,{'alt':'media','supportsAllDrives':True}).content
        check(m['version']==self.meta(m['id'])['version'],'concurrent-drive-edit')
        return data

def discover(client,settings):
    base={role:client.meta(key) for role,key in settings['files'].items()}
    more={}
    revisions={}
    for folder in settings.get('folders',[]):
        for m in client.children(folder):
            if m['mimeType'] not in (MIME,XLSX,XLS):continue
            name=norm(m['name'])
            if re.search('초안|사본|양식|백업|미확정|견적|예정|취소|임시',name):continue
            # Only audited naming conventions in explicitly listed directories.
            match=re.fullmatch(r'([a-zA-Z0-9_-]+) .*실행비용 정산\s*-\s*(\d{8})(?:\.xlsx?)?',name)
            if match and (match[1]==settings['summaryProject'] or settings['scope'] in name or folder in settings.get('comparableFolders',[])):
                key='summary' if match[1]==settings['summaryProject'] else 'extra-'+match[1]
                date=dt.datetime.strptime(match[2],'%Y%m%d').date()
                if key=='summary' and date<dt.date.fromisoformat(settings['summaryDate']):continue
                m=dict(m,day=date.isoformat())
            else:
                match=re.fullmatch(r'([a-zA-Z0-9_-]+)[ _-]실행정산[ _-](\d{8})(?:\.xlsx?)?',name)
                if not match:continue
                key='standard-'+match[1]
                m=dict(m,day=dt.datetime.strptime(match[2],'%Y%m%d').date().isoformat())
            revisions.setdefault((key,m['day']),set()).add(m['id'])
            old=more.get(key)
            if not old or old['day']<m['day']:more[key]=m
    for key,m in more.items():
        check(len(revisions[key,m['day']])==1,'duplicate-revision')
    base['summary']['day']=settings['summaryDate']
    base.update(more)
    check(len(base)<=100,'too-many-sources')
    return base

def extract(client,files,cfg):
    def rows(key,title):
        return read(client.fetch(files[key]),title)
    paid,paints=payment(rows('register',cfg['registerSheet']))
    parts=carpentry([rows(k,'사업소득대장') for k in files if k.startswith('wages-')],
                    paid,cfg['year'],'base')
    parts+=painting(rows('paint','을지'),paints,dt.date.fromisoformat(cfg['paintDate']),'base')
    parts+=hybe(rows('summary','요약'),dt.date.fromisoformat(files['summary']['day']),cfg['summaryProject'])
    for key in sorted(files):
        if key.startswith('extra-'):
            parts+=hybe(rows(key,'요약'),dt.date.fromisoformat(files[key]['day']),key[6:])
            continue
        if not key.startswith('standard-'):continue
        batch=standard(rows(key,'실행정산'),cfg['scope'])
        check(batch and all(v['project']==key[9:] and v['day']<=files[key]['day'] for v in batch),'file-scope')
        parts+=batch
    return parts

def atomic(path,data):
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile('w',dir=path.parent,delete=False) as f:
        json.dump(data,f,ensure_ascii=False,sort_keys=True)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name,path)

class KV:
    def __init__(self):
        import requests
        self.http=requests.Session()
        a,n=(os.environ[k] for k in ('CF_ACCOUNT_ID','VISITOR_KV_ID'))
        check(all(re.fullmatch('[a-f0-9]{32}',v) for v in (a,n)),'kv-identifier')
        self.url='https://api.cloudflare.com/client/v4/accounts/'+a+'/storage/kv/namespaces/'+n+'/values/'+KEY
        self.headers={'Authorization':'Bearer '+os.environ['VISITOR_KV_TOKEN']}
    def current(self):
        res=self.http.get(self.url,headers=self.headers,timeout=20,allow_redirects=False)
        if res.status_code==404 and os.getenv('PRICING_BOOTSTRAP')=='1':return None
        check(res.status_code==200,'kv-read')
        return res.json()
    def put(self,book):
        res=self.http.put(self.url,headers={**self.headers,'Content-Type':'application/octet-stream'},
                          data=json.dumps(book).encode(),timeout=20,allow_redirects=False)
        check(res.status_code==200 and res.json().get('success') is True,'kv-write')

def cycle(client,cfg,folder,today,remote=None):
    state=folder/'source-state.json'
    out=folder/'prices.json'
    files=discover(client,cfg)
    version={key:[f['id'],str(f['version']),f.get('day')] for key,f in files.items()}
    previous=json.loads(out.read_text()) if out.exists() else None
    if remote:
        saved=remote.current()
        if saved is not None:previous=saved
    manifest={'version':version,'day':today.isoformat(),'settings':cfg,'remote':bool(remote)}
    if (not remote or saved is not None) and state.exists() and json.loads(state.read_text())==manifest and previous and out.exists() and previous==json.loads(out.read_text()):
        return 'unchanged'
    parts=extract(client,files,cfg)
    after=discover(client,cfg)
    check(version=={k:[m['id'],str(m['version']),m.get('day')] for k,m in after.items()},'snapshot-changed')
    check(all(v.get('day',today.isoformat())<=today.isoformat() for v in files.values()),'future-revision')
    book=build(parts,today,previous)
    if remote and book!=saved:remote.put(book)
    atomic(out,book)
    atomic(state,manifest)
    return 'updated' if book!=previous else 'verified'

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('config',type=Path)
    parser.add_argument('private_dir',type=Path)
    parser.add_argument('--publish',action='store_true')
    parser.add_argument('--watch',action='store_true')
    args=parser.parse_args()
    os.umask(0o077)
    while True:
        for n in range(3):
            try:
                cfg=json.loads(args.config.read_text())
                status=cycle(Drive(),cfg,args.private_dir,dt.datetime.now(KST).date(),KV() if args.publish else None)
                print(status,flush=True)
                break
            except Exception as exc:
                reason=str(exc) if type(exc) is ValueError and re.fullmatch('[a-z-]{3,50}',str(exc)) else type(exc).__name__
                print('held',reason,flush=True)
                if n<2:time.sleep(5*(n+1))
                elif not args.watch:raise SystemExit(1)
        if not args.watch:break
        time.sleep(900)
if __name__=='__main__':main()
