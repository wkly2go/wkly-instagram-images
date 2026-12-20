"""Read a reviewed two-line local Drive export. Requires openpyxl.
No spreadsheet, supplier identity, employee or project data goes to the site.
"""
import argparse
import datetime
import json
import os
import sys
import openpyxl

parser = argparse.ArgumentParser()
parser.add_argument('source', help='Private XLSX export with the reviewed settlement template or - for stdin')
parser.add_argument('output', help='New private file outside the repository')
parser.add_argument('--date', required=True, type=datetime.date.fromisoformat)
parser.add_argument('--capacity', type=int, choices=range(1,37), required=True)
parser.add_argument('--floors', nargs='+', choices=['a1','a2','d1'], required=True)
args = parser.parse_args()
source = args.source
if source == '-':
    import io
    source = io.BytesIO(sys.stdin.buffer.read())
book = openpyxl.load_workbook(source, read_only=True, data_only=True)
sheet = book['요약']
if not str(sheet['G26'].value).startswith('실제 견적·발주 금액'):
    raise ValueError('실행금액 열 확인 필요')
data = dict(effective=args.date.isoformat(), expires=(args.date+datetime.timedelta(days=90)).isoformat(),
            capacity=args.capacity, floors=args.floors)
for role, title, row in [('installation','설치',41),('dismantling','철거',42)]:
    value = sheet['G'+str(row)].value
    if (not str(sheet['C'+str(row)].value).startswith(title+' [') or
            sheet['L'+str(row)].value != '실제 반영' or type(value) not in (float,int) or
            not 0 < value <= 50000000 or int(value) != value):
        raise ValueError(title+' 실제 반영 여부와 정산 양식 확인 필요')
    data[role] = int(value)
book.close()
with open(args.output, 'x', opener=lambda path,flags: os.open(path,flags,0o600)) as file:
    json.dump(data, file)
