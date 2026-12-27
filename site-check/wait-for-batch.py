"""Wait only for this run's signed-in GitHub Actions artifact. No credentials are sent to the web page."""
import os,io,subprocess,json,re,time,zipfile
from pathlib import Path
repo='wkly2go/wkly-instagram-images'
run=52099048809
sha='75b0b1defb89381ad21e18545bdced715fc9d612'
part=int(os.environ['PART'])
if not 0<=part<24 or os.environ.get('GITHUB_REPOSITORY')!=repo:raise ValueError('Batch or repository mismatch')
root=f'repos/{repo}/actions'
def api(route):
    data=subprocess.check_output(['gh','api',root+route],timeout=45)
    return data
def get(route):return json.loads(api(route))
def include(artifact,member,output):
    if not 0<artifact['size_in_bytes']<5000000 or artifact['expired'] or not str(artifact['id']).isdigit():raise ValueError('Unexpected artifact')
    payload=api(f"/artifacts/{artifact['id']}/zip")
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        if z.getinfo(member).file_size>15000000:raise ValueError('Too large')
        obj=json.loads(z.read(member))
        if not isinstance(obj,list):raise ValueError('Record list expected')
        Path(output).write_text(json.dumps(obj,ensure_ascii=True))
    return len(obj)
start=time.monotonic()
while time.monotonic()-start<276*60:
    try:
        meta=get(f'/runs/{run}')
        if meta['head_sha']!=sha or meta['head_repository']['full_name']!=repo:raise ValueError('Unexpected source')
        items=get(f'/runs/{run}/artifacts?per_page=100')['artifacts']
        batches=[a for a in items if re.fullmatch(f'wkly-mobile-{part}-[0-9]+',a['name'])]
        if batches:
            artifact=max(batches,key=lambda x:x['id'])
            plan=next(a for a in items if a['name']=='public-plan')
            size=include(plan,'plan.json','plan.json')
            count=include(artifact,'metrics.json','input.json')
            print(f'Batch {part} ready. {count} records from plan with {size} URLs.',flush=True)
            break
        if meta['status']=='completed':raise SystemExit('Missing source batch. No results assumed.')
    except (subprocess.SubprocessError,StopIteration) as ex:
        print('GitHub artifact is not readable yet.',flush=True)
    time.sleep(90)
else:raise SystemExit('Source batch timed out. No results assumed.')
