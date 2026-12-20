"""Offline smoke test with invented totals, independent of Drive access."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import openpyxl

script = Path(__file__).resolve().parents[1]/'scripts'/'visitor-settlement.py'
with tempfile.TemporaryDirectory() as path:
    folder = Path(path)
    source = folder/'mock.xlsx'
    target = folder/'result.json'
    doc = openpyxl.Workbook()
    sheet = doc.active
    sheet.title = '요약'
    template = {'G26':'실제 견적·발주 금액 ★입력', 'C41':'설치 [가정]', 'C42':'철거 [가정]',
                'G41':423, 'G42':673, 'L41':'실제 반영', 'L42':'실제 반영',
                'D41':999999, 'E42':9999999}
    command = [sys.executable, str(script), str(source), str(target),
               '--date','2026-12-11','--capacity','3','--floors','a1','a2']
    def run(change):
        for cell,value in {**template,**change}.items():
            sheet[cell] = value
        doc.save(source)
        return subprocess.run(command,capture_output=True).returncode
    for invalid in [{'L41':'계획'}, {'L42':''}, {'G26':'견적'}, {'C41':'운송'}, {'G42':0},
                    {'G41':None}, {'G41':'=ROUND(D41,0)'}, {'G42':100.2}]:
        assert run(invalid) != 0 and not target.exists()
    assert run({}) == 0
    data = json.loads(target.read_text())
    assert data == {'installation':423, 'dismantling':673, 'capacity':3, 'floors':['a1','a2'],
                    'effective':'2026-12-11','expires':'2027-03-11'}
    if sys.platform != 'win32':
        assert target.stat().st_mode & 0o777 == 0o600
    assert run({}) != 0
    print('Settlement import checks passed')
