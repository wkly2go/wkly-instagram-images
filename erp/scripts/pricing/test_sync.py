import datetime as dt
import io
import json
import tempfile
import unittest
from pathlib import Path
from openpyxl import Workbook
from settlements import COLUMNS, standard, read, build, painting, carpentry
from sync import cycle, XLSX, Drive

TODAY=dt.date(2026,12,20)
CFG={'scope':'indoor','year':2026,'summaryProject':'EX-01','registerSheet':'대장',
     'paintDate':'2026-07-20','summaryDate':'2026-12-10',
     'files':{k:k for k in ('register','wages-1','paint','summary')},'folders':['folder']}

def workbook(title,values):
    w=Workbook()
    w.active.title=title
    for k,v in values.items():w.active[k]=v
    data=io.BytesIO()
    w.save(data)
    return data.getvalue()

def newbook(amount=220000,status='정산완료',unit='공수',project='AB02'):
    return workbook('실행정산',{k+str(n+1):v for n,row in enumerate([COLUMNS,
        [project,'2026-12-19','목공 제작 노임',unit,2,amount,status,'indoor','공제전']])
        for k,v in zip('ABCDEFGHI',row)})

class Files:
    def __init__(self):
        self.inbox={}
        self.version=1
        self.raw={
         'summary':workbook('요약',{'G26':'실제 견적·발주 금액','C40':'운송 [왕복]','G40':130000,'L40':'실제 반영',
             'C41':'설치 [오전]','G41':160000,'L41':'실제 반영','C42':'철거 [저녁]','G42':100000,'L42':'실제 반영'}),
         'register':workbook('대장',{'K5':'결제금액','L5':'지급완료','E6':'목공','K6':192000,'L6':'Y',
             'E7':'수성페인트 작업/ 추가공사','K7':550000,'L7':'Y'}),
         'wages-1':workbook('사업소득대장',{'D2':'업무구분','L3':'수량','M3':'단가','N3':'사업소득','W3':'지급액',
             'C4':'6/1~6/7','D4':'목공','L4':2,'M4':100000,'N4':200000,'W4':192000}),
         'paint':workbook('을지',{'A33':'총계','N33':500000,'O33':'(VAT별도)','B37':'인건비','E37':'인',
             'F37':2,'K37':120000,'L37':240000,'N37':240000})}
        self.reads=0
    def meta(self,key):
        return dict(id=key,name=self.inbox.get(key,key),mimeType=XLSX,version=self.version)
    def children(self,folder):
        return [self.meta(k) for k in self.inbox]
    def fetch(self,m):
        self.reads+=1
        return self.raw[m['id']]
    def add(self,data,name='AB02 실행정산 20261219.xlsx',key='monthly'):
        self.inbox[key]=name
        self.raw[key]=data
        self.version+=1

class Store:
    saved=None
    def current(self):return self.saved
    def put(self,book):self.saved=book

class Sync(unittest.TestCase):
    def setUp(self):
        self.drive=Files()
        self.kv=Store()
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder=Path(self.temp.name)
        self.runonce=lambda:cycle(self.drive,CFG,self.folder,TODAY,self.kv)
        self.assertEqual(self.runonce(),'updated')
        self.before=self.kv.saved
    def test_idle_reimport_and_correction(self):
        self.assertEqual(self.runonce(),'unchanged')
        self.assertEqual(self.drive.reads,4)
        self.drive.add(newbook())
        self.assertEqual(self.runonce(),'updated')
        self.assertEqual(self.kv.saved['prices']['wood']['amount'],110000)
        self.drive.add(newbook(230000))
        self.assertEqual(self.runonce(),'updated')
        self.assertEqual(self.kv.saved['prices']['wood']['amount'],115000)
        self.assertNotIn('AB02',json.dumps(self.kv.saved))
        self.assertNotIn('wages',json.dumps(self.kv.saved))
    def test_malformed_or_unpaid_does_not_change_total(self):
        for blob in [b'PKinvalid',newbook(status='지급예정'),newbook(unit='㎡'),newbook(600000),newbook(-4),newbook(project='XX')]:
            self.drive.add(blob)
            with self.assertRaises(Exception):self.runonce()
            self.assertEqual(self.kv.saved,self.before)
            self.assertEqual(json.loads((self.folder/'prices.json').read_text()),self.before)
    def test_duplicate_and_removed(self):
        self.drive.add(newbook())
        self.runonce()
        self.drive.add(newbook(),key='copy')
        with self.assertRaisesRegex(ValueError,'duplicate'):self.runonce()
        self.drive.inbox.clear()
        with self.assertRaisesRegex(ValueError,'rollback'):self.runonce()
    def test_match_and_aggregate(self):
        book=read(self.drive.raw['paint'],'을지')
        with self.assertRaisesRegex(ValueError,'mismatch'):painting(book,[500000],TODAY,'EX')
        payroll=read(self.drive.raw['wages-1'],'사업소득대장')
        from collections import Counter
        result=carpentry([payroll,payroll],Counter([192000]),2026,'EX')
        self.assertEqual(len(result),1)
        with self.assertRaisesRegex(ValueError,'unmatched'):carpentry([payroll],Counter(),2026,'EX')
    def test_stale_incomplete_and_write_failure(self):
        with self.assertRaisesRegex(ValueError,'expired'):cycle(self.drive,CFG,self.folder,dt.date(2027,5,2),self.kv)
        self.drive.add(newbook())
        def fail(book):raise ConnectionError()
        self.kv.put=fail
        with self.assertRaises(ConnectionError):self.runonce()
        self.assertEqual(json.loads((self.folder/'prices.json').read_text()),self.before)
    def test_revision_changed_midscan(self):
        self.drive.add(newbook())
        original=self.drive.fetch
        def changed(m):
            self.drive.version+=1
            return original(m)
        self.drive.fetch=changed
        with self.assertRaisesRegex(ValueError,'snapshot-changed'):self.runonce()
    def test_new_comparable_summary_counts_only_actuals(self):
        data=workbook('요약',{'G21':'실제 견적·발주 금액','C25':'운송 [왕복]','G25':120000,'L25':'실제 반영',
          'C27':'목공 제작 노임 [2공수]','G27':210000,'L27':'실제 반영',
          'C28':'도장 노임 [1공수]','G28':125000,'L28':'계획',
          'C29':'철거 [폐기 포함]','G29':101000,'L29':'실제 반영'})
        self.drive.add(data,'NEW-02 indoor 실행비용 정산 - 20261219.xlsx')
        self.assertEqual(self.runonce(),'updated')
        rates=self.kv.saved['prices']
        self.assertEqual(rates['transport']['amount'],120000)
        self.assertEqual(rates['wood']['amount'],105000)
        self.assertEqual(rates['paint']['amount'],120000)
        self.assertEqual(rates['dismantling']['amount'],100000)
    def test_paginated_discovery(self):
        d=object.__new__(Drive)
        class Result:
            def __init__(self,value):self.value=value
            def json(self):return self.value
        d.get=lambda p,a:Result({'files':[2]} if a['pageToken']=='two' else {'nextPageToken':'two','files':[1]})
        self.assertEqual(list(d.children('folder')),[1,2])
        d.get=lambda p,a:Result({'files':[],'incompleteSearch':True})
        with self.assertRaises(ValueError):list(d.children('folder'))
if __name__=='__main__':unittest.main()
