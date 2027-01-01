#!/usr/bin/env python3
"""Offline fixtures: no request escapes into the network."""
import datetime as dt
import base64
import importlib.util
import io
import http.client
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import urllib.error

ROOT=Path(__file__).resolve().parents[2]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
m=load('twse',ROOT/'podcast/app-tools/twse-fetch/twse-fetch-v1.0.2.py')
mirror=load('mirror',ROOT/'podcast/tools/blocked-data-mirror.py')
LOCAL_HOST_UUID_SHA256=mirror.local_host_uuid_sha256


class Fixtures(unittest.TestCase):
    def setUp(self):
        self.temp_content=tempfile.TemporaryDirectory();self.addCleanup(self.temp_content.cleanup)
        self.content=Path(self.temp_content.name)/'podcast'
        self.make_snapshot(self.content,'ep70')
        self.resolve_workspace=mirror.workspace_paths
        self.paths={'launcher':Path(__file__), 'coordination':Path('/nonexistent-test-coordination'), 'tracking':Path('/fixture/tracking.md')}
        self.workspace=patch.object(mirror,'workspace_paths',return_value=self.paths)
        self.workspace.start();self.addCleanup(self.workspace.stop)
        self.deny=patch('urllib.request.urlopen',side_effect=AssertionError('TEST_NETWORK_FORBIDDEN'))
        self.deny.start();self.addCleanup(self.deny.stop)
    def make_snapshot(self, content, episode):
        snapshot=content.parent/(content.name+'-formal-snapshot.json')
        originals={'episode-registry.json':{'active_episode':episode},
                   episode+'/audience-brief.json':{},episode+'/editorial-intake.json':{}}
        rows=[]
        for name,value in originals.items():
            raw=json.dumps(value).encode()
            rows.append({'path':name,'base64':base64.b64encode(raw).decode(),'bytes':len(raw),'sha256':mirror.digest(raw)})
        mirror.save(snapshot,{'schema':'drive-formal-snapshot/v1','at_utc':'2026-11-02T00:00:00+00:00',
                             'identity':{'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'},
                             'episode':episode,'active_episode':episode,'files':rows})
        mirror.materialize_snapshot(snapshot,content,episode)
        return snapshot

    def collect_mirror(self, *args, **kwargs):
        kwargs.setdefault('content_root',self.content)
        return mirror.collect(*args,**kwargs)

    def test_full_year_and_weekday(self):
        self.assertEqual(m.label('2026-10-30'),'2026-10-30(Fri)')
        with self.assertRaises(ValueError):m.label('2026-02-30')
    def test_numbers_never_fabricate_zero_or_nan(self):
        for value in (None,'--','NaN','Infinity','1e999',True,'<b>1</b>'):
            self.assertIsNone(m.number(value))
        self.assertEqual(m.number('-1,234'),-1234)
    def test_t86_wrong_year_and_non_ok(self):
        with self.assertRaisesRegex(ValueError,'DATE_MISMATCH'):
            m.twse_json(b'{"stat":"OK","date":"20251030"}','2026-10-30')
        with self.assertRaisesRegex(ValueError,'OFFICIAL_STATUS'):
            m.twse_json(json.dumps({'stat':'很抱歉，沒有符合條件的資料!'}).encode(),'2026-10-30')
    def test_header_reordering_and_width_drift(self):
        self.assertEqual(m.table_rows({'fields':['B','A'],'data':[['2','1']]}),[{'B':'2','A':'1'}])
        with self.assertRaises(ValueError):m.table_rows({'fields':['A'],'data':[[1,2]]})
    def test_mi_sign_and_stock_only_breadth(self):
        value={'tables':[
          {'title':'報酬指數(臺灣證券交易所)','fields':['x'],'data':[['WRONG']]},
          {'title':'價格指數(臺灣證券交易所)','fields':['指數','收盤指數','漲跌(+/-)','漲跌點數','漲跌百分比(%)'],'data':[['發行量加權股價指數','100',"<p style='color:green'>-</p>",'3','-3']]},
          {'fields':['類型','整體市場','股票'],'data':[['上漲(漲停)','9999(999)','92(4)']]},
          {'fields':['成交統計','成交金額(元)'],'data':[['1.一般股票','1000']]},
          {'fields':['證券代號','收盤價'],'data':[['2330','10']]}]}
        out=m.parse_mi(value)
        self.assertEqual(out['price_indices'][0]['漲跌點數'],-3)
        self.assertEqual(out['breadth_stock_only'][0]['count'],92)
        self.assertEqual(out['breadth_stock_only'][0]['limit_count'],4)
    def test_estimate_four_rankings_and_missing_close(self):
        quotes=[{'證券代號':str(2300+i),'收盤價':'10'} for i in range(30)]
        flow=[{'證券代號':str(2300+i),'證券名稱':'fixture','外陸資買賣超股數(不含外資自營商)':str(i-15),'投信買賣超股數':str(15-i)} for i in range(31)]
        out=m.ranking({'quotes':quotes},flow)
        self.assertEqual(out['label'],'粗估')
        self.assertEqual(out['foreign']['buy_top10'][0]['net_shares'],14)
        self.assertEqual(out['foreign']['sell_top10'][0]['amount_estimate_twd'],-150)
        self.assertEqual(len(out['trust']['buy_top10']),10)
        self.assertEqual(len(out['missing']),2)
    def test_tpex_latest_cannot_fill_previous_date(self):
        raw=b'[{"Date":"1151030","Close":"10"}]'
        self.assertEqual(len(m.tpex_day(raw,'2026-10-30')),1)
        with self.assertRaisesRegex(ValueError,'DATE_MISMATCH'):m.tpex_day(raw,'2026-10-29')
    def test_future_does_not_accept_echoed_input_date(self):
        with self.assertRaisesRegex(ValueError,'RETURNED_DATE'):
            m.parse_futures(b'<input name="queryDate" value="2026/10/30">','2026-10-30')
    def test_future_uses_returned_date_and_foreign_net_oi(self):
        cells=''.join('<td>'+str(v)+'</td>' for v in range(1,13))
        raw=('<p>日期2026/10/30</p><table><tr><td>1</td><td>臺股期貨</td><td>自營商</td></tr><tr><td>外資</td>'+cells+'</tr></table>').encode()
        self.assertEqual(m.parse_futures(raw,'2026-10-30')['net_open_interest_contracts'],11)
        with self.assertRaisesRegex(ValueError,'RETURNED_DATE'):m.parse_futures(raw,'2025-10-30')
    def test_waf_is_not_retried(self):
        class Response(io.BytesIO):status=200
        calls=[]
        def opener(req,**kwargs):
            calls.append(req);return Response('因為安全性考量'.encode())
        raw,meta=m.Transport(opener=opener,sleep=lambda _:None).fetch('https://www.twse.com.tw/a')
        self.assertEqual(len(calls),1);self.assertIn('安全性',meta['error'])
        self.assertEqual(calls[0].get_header('User-agent'),m.UA)
    def test_transient_retry_clears_error(self):
        class Response(io.BytesIO):status=200
        values=[TimeoutError('fixture timeout'),Response(b'{}')];delays=[]
        def opener(*a,**k):
            value=values.pop(0)
            if isinstance(value,Exception):raise value
            return value
        raw,meta=m.Transport(opener=opener,sleep=delays.append).fetch('https://www.twse.com.tw/a')
        self.assertEqual(raw,b'{}');self.assertIsNone(meta['error']);self.assertEqual(meta['attempts'],2)
    def test_mirror_preferred_and_tamper_fails_without_network(self):
        class Transport:
            def fetch(self,url,form=None):
                if '/T86?' in url:raise AssertionError('T86_NETWORK_FORBIDDEN')
                return None,{'error':'FIXTURE_UNAVAILABLE','fetched_at':'2026-11-01T20:00:00+08:00'}
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'T86-20261030.json'
            raw=json.dumps({'stat':'OK','date':'20261030','fields':['證券代號'],'data':[['2330']]}).encode();p.write_bytes(raw)
            meta={'source_endpoint':m.BASE+'fund/T86?date=20261030&selectType=ALLBUT0999&response=json',
                  'fetched_at':'2026-11-01T20:00:00+08:00','sha256':m.hashlib.sha256(raw).hexdigest(),'bytes':len(raw)}
            p.with_name(p.name+'.meta.json').write_text(json.dumps(meta))
            out=m.collect('2026-10-30','2026-10-30',[],Transport(),Path(d))
            self.assertEqual(out['days'][0]['sources']['T86']['read_from'],'mirror')
            p.write_bytes(raw+b' ')
            out=m.collect('2026-10-30','2026-10-30',[],Transport(),Path(d))
            self.assertIsNone(out['days'][0]['sources']['T86']['data'])
    def test_immutable_raw_bytes_and_new_version(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'T86.json';self.assertEqual(mirror.immutable(p,b'original'),p)
            self.assertEqual(mirror.immutable(p,b'original'),p)
            other=mirror.immutable(p,b'changed')
            self.assertNotEqual(other,p);self.assertEqual(p.read_bytes(),b'original')
    def test_failure_meta_preserves_error_body(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);meta=mirror.record(root,'twse/T86-20261030.json',b'WAF body',{'http_status':403},'WAF body')
            value=json.loads((root/meta).read_bytes())
            self.assertEqual(value['error'],'WAF body');self.assertEqual(value['bytes'],8)
            self.assertFalse((root/'twse/T86-20261030.json').exists())
            self.assertEqual((root/value['error_body_file']).read_bytes(),b'WAF body')
    def test_calendar_uses_repo_typhoon_closure_and_year_guard(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'calendar.json'
            p.write_text(json.dumps([{'Name':'國慶日補假','Date':'1151009','Weekday':'五','Description':'休市'}]))
            self.assertFalse(mirror.helper('calendar',p,'2026-10-23')['is_trading_day'])
            self.assertFalse(mirror.helper('calendar',p,'2026-10-31')['is_trading_day'])
            self.assertTrue(mirror.helper('calendar',p,'2026-10-30')['is_trading_day'])
            with self.assertRaises(subprocess.CalledProcessError):mirror.helper('calendar',p,'2027-10-30')
    def test_unknown_upload_blocks_before_any_launcher(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);batch=root/'batch';batch.mkdir();(batch/'upload-intent.json').write_text('{}')
            with patch('subprocess.run',side_effect=AssertionError('NO_LAUNCH')):
                with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR'):mirror.upload(root,batch)
    def test_canonical_tracking_parser_ignores_retired_table(self):
        text='| # | 代碼 | 名稱 |\n|1|2330|台積電|\n| 代碼 | 名稱 | 原因 |\n|3693|營邦|退場|'
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'tracking.md';p.write_text(text)
            self.assertEqual(mirror.helper('tracking',p,''),[{'stock_id':'2330','name':'台積電'}])
    def test_collect_closed_day_never_requests_t86(self):
        calendar=json.dumps([{'Name':'國慶日補假','Date':'1151009','Weekday':'五','Description':'休市'}]).encode()
        class Transport:
            def fetch(self,url,form=None):
                if '/T86?' in url:raise AssertionError('CLOSED_DAY_NETWORK')
                raw=calendar if url==mirror.CALENDAR else b'<html>no conferences</html>'
                return raw,{'fetched_at':'2026-10-23T18:10:00+08:00','http_status':200,'source_endpoint':url,'sha256':mirror.digest(raw),'bytes':len(raw),'error':None}
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);p=root/'tracking.md';p.write_text('| # | 代碼 | 名稱 |\n|1|2330|台積電|')
            result=self.collect_mirror(root,dt.datetime(2026,10,23,18,10,tzinfo=m.TAIPEI),Transport(),tracking=p)
            self.assertFalse(result['calendar']['is_trading_day'])
            self.assertFalse((root/'state/T86-2026-10-23.json').exists())

    def rollover_transport(self, by_year):
        # Official originals fetched 2026-11-25: OpenAPI already serves 2027 only.
        base=ROOT/'podcast/tools/fixtures/twse-holiday-schedule';openapi=(base/'openapi-2027.json').read_bytes()
        class Transport:
            def __init__(self):self.urls=[]
            def fetch(self,url,form=None):
                self.urls.append(url);error=None
                if url==mirror.CALENDAR:raw=openapi
                elif 'holidaySchedule' in url:
                    raw=by_year if isinstance(by_year,bytes) else (base/by_year).read_bytes() if by_year else b'denied'
                    error=None if by_year else 'HTTP Error 403'
                elif '/T86?' in url:raw=b'{"stat":"OK","date":"20261124","fields":["code"],"data":[["2330"]]}'
                else:raw=b'<html>no conferences</html>'
                return raw,{'fetched_at':'2026-11-24T18:10:00+08:00','http_status':403 if error else 200,
                            'content_type':'text/html' if raw.startswith(b'<') else 'application/json;charset=UTF-8',
                            'source_endpoint':url,'sha256':mirror.digest(raw),'bytes':len(raw),'error':error}
        return Transport()
    def test_calendar_rollover_collect_uses_same_year_official_original(self):
        url=mirror.CALENDAR_BY_YEAR.format(year=2026)
        self.assertEqual(url,'https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json&date=20260101')
        for by_year,source,sha in (('year-2026.json',url,'7fefe785ea7155a5004a2eb74486ad865ea5c4b5f02ee0cffbbdacb1ca2ea390'),
                ('year-2027.json','archived-original:2026','7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117'),
                ('{"stat":"很抱歉，沒有符合條件的資料!"}'.encode(),'archived-original:2026','7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117'),
                (b'<html>busy</html>','archived-original:2026','7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117'),
                (None,'archived-original:2026','7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117')):
            with self.subTest(by_year=by_year),tempfile.TemporaryDirectory() as d:
                root=Path(d);p=root/'tracking.md';p.write_text('| # | 代碼 | 名稱 |\n|1|2330|台積電|')
                transport=self.rollover_transport(by_year)
                result=self.collect_mirror(root,dt.datetime(2026,11,24,18,10,tzinfo=m.TAIPEI),transport,tracking=p)
                self.assertTrue(result['calendar']['is_trading_day'])
                self.assertEqual(result['calendar']['calendar_source'],source)
                self.assertEqual(result['calendar']['calendar_sha256'],sha)
                self.assertEqual(transport.urls[:2],[mirror.CALENDAR,url])
                self.assertTrue((root/'state/T86-2026-11-24.json').exists())
    def test_calendar_rollover_blocks_without_same_year_original(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);now=dt.datetime(2026,11,24,18,10,tzinfo=m.TAIPEI)
            file=mirror.immutable(root/'openapi.json',(ROOT/'podcast/tools/fixtures/twse-holiday-schedule/openapi-2027.json').read_bytes())
            # New-year table serves the new year alone, with no second request.
            transport=self.rollover_transport(None)
            self.assertTrue(mirror.trading_calendar(root,transport,now,'2027-01-08',file)['is_trading_day'])
            self.assertFalse(mirror.trading_calendar(root,transport,now,'2027-01-01',file)['is_trading_day'])
            self.assertEqual(transport.urls,[])
            # 2028 is not published and has no archived original; 2025 neither.
            for day,by_year in (('2028-01-07','year-2028-empty.json'),('2025-12-31',None),('2025-12-31','year-2026.json')):
                with self.assertRaisesRegex(ValueError,'CALENDAR_YEAR_UNAVAILABLE: '+day[:4]):
                    mirror.trading_calendar(root,self.rollover_transport(by_year),now,day,file)
            # An unreadable same-year answer is never papered over with archived bytes.
            with self.assertRaises(subprocess.CalledProcessError) as caught:
                mirror.trading_calendar(root,self.rollover_transport(b'{broken'),now,'2026-11-24',file)
            self.assertNotEqual(caught.exception.returncode,mirror.CALENDAR_OTHER_YEAR_EXIT)

    def test_fixed_offset_without_zoneinfo(self):
        self.assertEqual(m.TAIPEI.utcoffset(None),dt.timedelta(hours=8))
        self.assertNotIn('zoneinfo', (ROOT/'podcast/app-tools/twse-fetch/twse-fetch-v1.0.2.py').read_text())
    def test_large_json_waf_word_is_data(self):
        class Response(io.BytesIO):
            status=200
            headers={'Content-Type':'application/json'}
        raw=b' ' * 65536 + 'Access Denied'.encode()
        got,meta=m.Transport(opener=lambda *a,**k:Response(raw),sleep=lambda _:None).fetch('https://www.twse.com.tw/a')
        self.assertIsNone(meta['error']);self.assertEqual(got,raw)
    def test_http_exception_and_short_content_retry(self):
        class Response(io.BytesIO):
            status=200
            headers={'Content-Type':'application/json','Content-Length':'2'}
        for first in (http.client.IncompleteRead(b'x',1), Response(b'x')):
            values=[first,Response(b'{}')]
            def opener(*a,**k):
                v=values.pop(0)
                if isinstance(v,Exception):raise v
                return v
            raw,meta=m.Transport(opener=opener,sleep=lambda _:None).fetch('https://www.twse.com.tw/a')
            self.assertEqual(raw,b'{}');self.assertIsNone(meta['error']);self.assertEqual(meta['attempts'],2)
    def test_json_top_types_are_errors_not_crash(self):
        for raw in (b'[]',b'null',b'3',b'"wrong"'):
            class Transport:
                def fetch(self,url,form=None):return raw,{'error':None}
            out=m.collect('2026-10-30','2026-10-30',['2330'],Transport())
            for key in ('MI_INDEX','BFI82U','T86','STOCK_DAY:2330'):
                v=out['days'][0]['sources'][key]
                self.assertIsNone(v['data']);self.assertIn('INVALID_JSON_TOP_LEVEL',v['error']);self.assertEqual(v['response_text'],raw.decode())
        with self.assertRaises(ValueError):m.tpex_day(b'[3]','2026-10-30')
    def test_non_trading_days_make_no_requests(self):
        class Transport:
            def fetch(self,*a,**k):raise AssertionError('NON_TRADING_NETWORK_FORBIDDEN')
        for day in ('2026-10-31','2026-10-23','2026-10-09'):
            row=m.collect(day,day,['2330'],Transport())['days'][0]
            self.assertEqual(row['error'],'NON_TRADING_DAY')
            self.assertTrue(all(v['error']=='NON_TRADING_DAY' for v in row['sources'].values()))
    def test_unknown_index_sign_is_null(self):
        v={'tables':[{'title':'價格指數(臺灣證券交易所)','fields':['漲跌(+/-)','漲跌點數'],'data':[['X','1'],['<p>-</p>','1'],['<p>+</p>','1']]},
          {'fields':['類型','股票'],'data':[]},{'fields':['成交統計'],'data':[]},{'fields':['收盤價'],'data':[]}]}
        rows=m.parse_mi(v)['price_indices']
        self.assertIsNone(rows[0]['漲跌點數']);self.assertEqual(rows[0]['error'],'INVALID_OFFICIAL_SIGN')
        self.assertEqual(rows[1]['漲跌點數'],-1);self.assertEqual(rows[2]['漲跌點數'],1)
    def test_failure_identity_ignores_fetch_time(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            a=mirror.record(root,'mops/2026-10-30/a.pdf',b'blocked',{'fetched_at':'first','http_status':403},'blocked')
            before={str(p):p.read_bytes() for p in root.rglob('*') if p.is_file()}
            b=mirror.record(root,'mops/2026-10-30/a.pdf',b'blocked',{'fetched_at':'later','http_status':403},'blocked')
            self.assertEqual(a,b);self.assertEqual(before,{str(p):p.read_bytes() for p in root.rglob('*') if p.is_file()})
            self.assertFalse(list(root.rglob('*-sha256-*')))
    def test_empty_batch_does_not_launch_or_wake(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);batch=root/'batches/a';batch.mkdir(parents=True)
            (root/'data-cache').mkdir();(root/'data-cache/old.json').write_text('{}')
            row=mirror.pending_uploads(root)['pending']['old.json']
            mirror.save(root/'state/uploads.json',{'pending':{},'done':{'old.json':row}})
            mirror.save(batch/'collection.json',{'new_files':[],'valid_originals':[]})
            with patch('subprocess.run',side_effect=AssertionError('NO_LAUNCH')):
                self.assertEqual(mirror.upload(root,batch)['status'],'NO_NEW_FILES')
    def test_mime_is_suffix_defined(self):
        self.assertEqual(mirror.mime_for('a.pdf'),'application/pdf')
        self.assertEqual(mirror.mime_for('a.pdf.meta.json'),'application/json')
        self.assertEqual(mirror.mime_for('a.txt'),'text/plain')

    def mirror_fixture(self, root, event=None, pdf_error=None, t86_errors=()):
        calendar=b'fixture calendar'
        class Fake:
            def __init__(self):self.t86_errors=list(t86_errors);self.t86_calls=0;self.pdf_calls=0
            def fetch(self,url,form=None):
                error=None
                if url==mirror.CALENDAR:raw=calendar
                elif '/T86?' in url:
                    self.t86_calls+=1;error=self.t86_errors.pop(0) if self.t86_errors else None
                    raw=b'{"stat":"OK","date":"20261030","fields":["code"],"data":[["2330"]]}'
                elif url==mirror.MOPS:
                    self.pdf_calls+=1;error=pdf_error;raw=b'blocked' if error else b'%PDF-fixture'
                else:raw=b'conference-list'
                return raw,{'source_endpoint':url,'fetched_at':'2026-10-30T18:10:00+08:00','http_status':403 if error else 200,'error':error,'sha256':mirror.digest(raw)}
        def helper(mode,file,arg):
            if mode=='calendar':return {'is_trading_day':True}
            if mode=='tracking':return [{'stock_id':'2330'}]
            return [event] if event and arg=='sii' else []
        return Fake(),helper
    def event(self, day='2026-10-30'):
        return {'event_id':'test-event','stock_id':'2330','end_date':day,'time':'17:00',
                'presentation_files_zh':['233020261030M001.pdf'],'presentation_files_en':[]}
    def test_t86_failure_then_success_same_day_until_cutoff(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);fake,helper=self.mirror_fixture(root,t86_errors=['timeout'])
            with patch.object(mirror,'helper',side_effect=helper):
                first=self.collect_mirror(root,dt.datetime(2026,10,30,18,10,tzinfo=m.TAIPEI),fake)
                self.assertFalse((root/'state/T86-2026-10-30.json').exists())
                self.assertEqual(mirror.load_state(root/'state/T86-2026-10-30-pending.json')['status'],'pending')
                second=self.collect_mirror(root,dt.datetime(2026,10,30,18,40,tzinfo=m.TAIPEI),fake)
                self.assertEqual(fake.t86_calls,2);self.assertEqual(mirror.load_state(root/'state/T86-2026-10-30.json')['status'],'success')
                third=self.collect_mirror(root,dt.datetime(2026,10,30,19,10,tzinfo=m.TAIPEI),fake)
                self.assertEqual(fake.t86_calls,2);self.assertEqual(third['new_files'],[])
                (root/'state/T86-2026-10-30.json').unlink()
                self.collect_mirror(root,dt.datetime(2026,10,30,20,41,tzinfo=m.TAIPEI),fake)
                self.assertEqual(fake.t86_calls,2)

    def test_t86_window_and_cutoff_before_at_and_after(self):
        for hour,minute,second,fetches,status in ((18,9,59,0,None),(18,10,0,1,'pending'),
                (20,39,59,1,'pending'),(20,40,0,1,'final_failure'),(20,41,0,0,None)):
            with self.subTest(clock=(hour,minute,second)),tempfile.TemporaryDirectory() as d:
                root=Path(d);fake,helper=self.mirror_fixture(root,t86_errors=['fixture unavailable'])
                with patch.object(mirror,'helper',side_effect=helper):
                    self.collect_mirror(root,dt.datetime(2026,10,30,hour,minute,second,tzinfo=m.TAIPEI),fake)
                self.assertEqual(fake.t86_calls,fetches)
                state=mirror.load_state(root/'state/T86-2026-10-30-pending.json')
                self.assertEqual(state.get('status'),status)
                self.assertEqual((root/'data-cache/twse/T86-20261030.json.meta.json').exists(),status=='final_failure')

    def test_t86_missed_cutoff_finalizes_before_next_slot_without_fetch(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);fake,helper=self.mirror_fixture(root,t86_errors=['fixture unavailable'])
            with patch.object(mirror,'helper',side_effect=helper):
                self.collect_mirror(root,dt.datetime(2026,10,30,20,39,59,tzinfo=m.TAIPEI),fake)
                self.collect_mirror(root,dt.datetime(2026,10,30,20,40,1,tzinfo=m.TAIPEI),fake)
            self.assertEqual(fake.t86_calls,1)
            self.assertEqual(mirror.load_state(root/'state/T86-2026-10-30-pending.json')['status'],'final_failure')

    def test_pdf_backoff_failure_no_versions_no_new_files_then_final(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);fake,helper=self.mirror_fixture(root,self.event(),pdf_error='WAF fixture')
            def collect(now):
                with patch.object(mirror,'helper',side_effect=helper):return self.collect_mirror(root,now,fake)
            start=dt.datetime(2026,10,30,17,10,tzinfo=m.TAIPEI)
            first=collect(start);self.assertEqual(fake.pdf_calls,1)
            second=collect(start+dt.timedelta(minutes=10));self.assertEqual(fake.pdf_calls,1);self.assertEqual(second['new_files'],[])
            collect(start+dt.timedelta(minutes=30));self.assertEqual(fake.pdf_calls,2)
            self.assertEqual(mirror.load_state(mirror.pdf_state_path(root,self.event(),'233020261030M001.pdf'))['attempts'],2)
            self.assertFalse(list((root/'state/failures').rglob('*-sha256-*')))
            self.assertFalse(list((root/'data-cache').rglob('*.pdf')))
            collect(start+dt.timedelta(hours=49))
            self.assertEqual(fake.pdf_calls,3)
            self.assertEqual(mirror.load_state(mirror.pdf_state_path(root,self.event(),'233020261030M001.pdf'))['status'],'final_failure')
            before={str(p):p.read_bytes() for p in (root/'state/failures').rglob('*') if p.is_file()}
            collect(start+dt.timedelta(hours=50))
            self.assertEqual(before,{str(p):p.read_bytes() for p in (root/'state/failures').rglob('*') if p.is_file()})
    def test_pdf_success_within_target_and_universe_readable(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);fake,helper=self.mirror_fixture(root,self.event())
            with patch.object(mirror,'helper',side_effect=helper):
                report=self.collect_mirror(root,dt.datetime(2026,10,30,17,40,tzinfo=m.TAIPEI),fake)
                again=self.collect_mirror(root,dt.datetime(2026,10,30,18,10,tzinfo=m.TAIPEI),fake)
            pdf='mops/2026-10-30/2330-233020261030M001.pdf'
            self.assertIn(pdf,report['valid_originals'])
            meta=mirror.load_state(root/'data-cache'/ (pdf+'.meta.json'))
            self.assertEqual(meta['universe_sources'],['mops/2026-10-26/universe.json'])
            self.assertNotIn('/home/',json.dumps(meta));self.assertTrue((root/'data-cache'/meta['universe_sources'][0]).is_file())
            self.assertEqual(fake.pdf_calls,1)
            self.assertNotIn(pdf,again['new_files'])
    def test_changed_universe_is_versioned_and_meta_points_to_real_file(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);fake,helper=self.mirror_fixture(root,self.event())
            now=dt.datetime(2026,10,30,17,10,tzinfo=m.TAIPEI)
            with patch.object(mirror,'helper',side_effect=helper):
                self.collect_mirror(root,now,fake)
                report=self.collect_mirror(root,now,fake,topic_stocks=['3711'])
                again=self.collect_mirror(root,now,fake,topic_stocks=['3711'])
            self.assertTrue(any('universe-sha256-' in x for x in report['new_files']))
            self.assertEqual(again['new_files'],[])
            self.assertTrue((root/'data-cache'/report['universe_sources'][0]).is_file())
    def test_incremental_manifest_mime_and_one_wake(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);batch=root/'batches/new';batch.mkdir(parents=True)
            cache=root/'data-cache';cache.mkdir();(cache/'old.json').write_bytes(b'old');(cache/'new.pdf').write_bytes(b'%PDF-new')
            old=mirror.pending_uploads(root)['pending']['old.json']
            mirror.save(root/'state/uploads.json',{'pending':{},'done':{'old.json':old}})
            mirror.save(batch/'collection.json',{'new_files':['new.pdf'],'valid_originals':['new.pdf']})
            calls=[]
            def run(*a,**k):
                calls.append(a);manifest=mirror.load_state(batch/'manifest.json')
                self.assertEqual([r['relative_path'] for r in manifest['files']],['new.pdf'])
                self.assertEqual(manifest['files'][0]['mime'],'application/pdf')
                files=[{**r,'mime_type':r['mime'],'readback_sha256':r['sha256'],'file_id':'fixture','parent_id':'fixture'} for r in manifest['files']]
                mirror.save(batch/'upload-receipt.json',{'status':'DONE','files':files})
                return subprocess.CompletedProcess(a,0)
            coordination=root/'coordination.md'
            with patch.dict(self.paths,coordination=coordination),patch('subprocess.run',side_effect=run):
                mirror.upload(root,batch);mirror.upload(root,batch)
            self.assertEqual(len(calls),1);self.assertFalse(coordination.exists())
            bad=mirror.load_state(batch/'upload-receipt.json');bad['files'][0]['mime_type']='application/json';mirror.save(batch/'upload-receipt.json',bad)
            with self.assertRaisesRegex(ValueError,'NOT_EXACT'):mirror.upload(root,batch)
    def test_pdf_window_across_monday_keeps_pending_event(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);event=self.event('2026-11-01');fake,helper=self.mirror_fixture(root,event,pdf_error='not yet')
            with patch.object(mirror,'helper',side_effect=helper):
                self.collect_mirror(root,dt.datetime(2026,11,1,17,10,tzinfo=m.TAIPEI),fake)
                self.collect_mirror(root,dt.datetime(2026,11,2,0,10,tzinfo=m.TAIPEI),fake)
            self.assertEqual(fake.pdf_calls,2)
    def test_canonical_calendar_profile_matches_js_every_day(self):
        value=json.loads(m.DEFAULT_CALENDAR.read_bytes())
        self.assertIn('2026-10-23',value['non_trading_dates'])
        self.assertFalse(m.calendar_status('2026-10-23',m.DEFAULT_CALENDAR))
        with self.assertRaisesRegex(ValueError,'CALENDAR_YEAR'):m.calendar_status('2027-10-30',m.DEFAULT_CALENDAR)
    def test_delivery_contract_has_app_rules_and_vm_runbook(self):
        method=(ROOT/'podcast/method/delivery-contract.md').read_text().split('## dev-channel：',1)[1]
        self.assertIn('Drive dev-channel 根目錄',method)
        self.assertIn('app-check.md',method)
        self.assertNotIn('dev-channel/app-wakeup.md',method)
        self.assertNotIn('WAKE_APP',method)
    def test_ci_filters_and_python313_are_present(self):
        workflow=(ROOT/'.github/workflows/podcast-ci.yml').read_text()
        scope_spec=importlib.util.spec_from_file_location('ci_scope',ROOT/'scripts/ci/ci_scope.py')
        scope=importlib.util.module_from_spec(scope_spec);scope_spec.loader.exec_module(scope)
        event={'pull_request':{'draft':False,'labels':[]}}
        paths=['podcast/app-tools/calendar-profile.mjs']
        self.assertTrue(scope.select('pull_request',event,paths)['full_fast'])
        self.assertFalse(scope.select('pull_request',event,paths)['run_heavy'])
        event['pull_request']['labels']=[{'name':'ready-to-merge'}]
        self.assertTrue(scope.select('pull_request',event,paths)['run_heavy'])
        self.assertIn('Classify changed paths and merge readiness',workflow)
        self.assertIn("python-version: '3.13'",workflow)
        self.assertIn('Dev-channel app Python 3.13 offline fixtures',workflow)

    def test_calendar_profile_is_exact_canonical_projection(self):
        raw=ROOT/'podcast/tools/fixtures/dev-channel-holidaySchedule-2026.json'
        exported=mirror.helper('calendar-profile',raw,'')
        self.assertEqual(exported,json.loads(m.DEFAULT_CALENDAR.read_bytes()))
        self.assertEqual(exported['canonical_sha256'],mirror.digest(raw.read_bytes()))
        base=ROOT/'podcast/tools/fixtures/twse-holiday-schedule'
        by_year=mirror.helper('calendar-profile',base/'year-2026.json','')
        self.assertEqual(by_year['source_endpoint'],mirror.CALENDAR_BY_YEAR.format(year=2026))
        self.assertEqual(by_year['non_trading_dates'],exported['non_trading_dates'])
        with tempfile.TemporaryDirectory() as d:
            both=Path(d)/'years.json'
            rows=[(2026,mirror.CALENDAR_BY_YEAR.format(year=2026),'year-2026.json'),(2027,mirror.CALENDAR,'openapi-2027.json')]
            both.write_text(json.dumps({'schema':'twse-holiday-schedule-years/v1','originals':[{'year':y,'source':u,
                'sha256':mirror.digest((base/n).read_bytes()),'raw':(base/n).read_text()} for y,u,n in rows]},ensure_ascii=False))
            self.assertTrue(mirror.helper('calendar',both,'2026-12-31')['is_trading_day'])
            self.assertFalse(mirror.helper('calendar',both,'2027-01-01')['is_trading_day'])
            with self.assertRaises(subprocess.CalledProcessError):mirror.helper('calendar-profile',both,'')
    def test_v100_bytes_preserved(self):
        self.assertEqual(mirror.digest((ROOT/'podcast/app-tools/twse-fetch/twse-fetch-v1.0.0.py').read_bytes()),
                         '737c607c7d1fad06f157ff5a466744b79e72628751b0a9d3f4d0350a6439b37e')
    def test_retired_mime_repair_never_reaches_manifest_or_brief(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);batch=root/'batch';batch.mkdir();cache=root/'data-cache';cache.mkdir();(cache/'a.json').write_bytes(b'{}')
            mirror.save(batch/'collection.json',{'new_files':['a.json'],'valid_originals':['a.json']})
            mirror.save(batch/'mime-repair.json',{'file_id':'1kCocCv7C7svg1TJpRNHCkd_7pN8VDKlx'})
            def launch(*args,**kwargs):
                manifest=json.loads((batch/'manifest.json').read_bytes())
                self.assertNotIn('mime_repair',manifest)
                self.assertFalse((batch/'brief.md').exists())  # JP-22: no model brief any more
                self.assertEqual(args[0][2],str(mirror.UPLOADER))
                rows=[{'relative_path':r['relative_path'],'file_id':'new','parent_id':'parent','bytes':r['bytes'],
                       'sha256':r['sha256'],'readback_sha256':r['sha256'],'mime_type':r['mime']} for r in manifest['files']]
                mirror.save(batch/'upload-receipt.json',{'status':'DONE','files':rows})
                return subprocess.CompletedProcess(args,0)
            with patch('subprocess.run',side_effect=launch),patch.dict(self.paths,coordination=root/'coordination'):
                self.assertEqual(mirror.upload(root,batch)['status'],'DONE')
    def test_python313_job_serializes_on_same_runner(self):
        workflow=(ROOT/'.github/workflows/podcast-ci.yml').read_text()
        fast,app=workflow.split('  app-python313:',1)
        self.assertIn('needs: fast',app)
        self.assertEqual(fast.split('    runs-on:',1)[1].splitlines()[0],app.split('    runs-on:',1)[1].splitlines()[0])
        self.assertNotIn("python-version: '3.13'",fast)
        self.assertIn("python-version: '3.13'",app)
        self.assertIn('python3 podcast/tools/dev-channel-tools.test.py',fast)
        self.assertIn('python3 podcast/tools/dev-channel-tools.test.py',app)
        self.assertEqual(workflow.count('timeout-minutes: 20'),2)
    def test_incremental_meta_version_reused_without_requeue(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);new=[];valid=[]
            mirror.record(root,'x.pdf',b'%PDF-fixture',{'http_status':200,'universe_sources':['old']})
            mirror.record(root,'x.pdf',b'%PDF-fixture',{'http_status':200,'universe_sources':['new']},new_files=new,valid_originals=valid)
            self.assertEqual(len(new),1);self.assertTrue(new[0].endswith('.json'));self.assertEqual(valid,[])
            new.clear()
            mirror.record(root,'x.pdf',b'%PDF-fixture',{'http_status':200,'universe_sources':['new'],'fetched_at':'later timestamp'},new_files=new,valid_originals=valid)
            self.assertEqual(new,[])
    def test_timer_weekdays_0810_to_2340_and_pin_uses_v102(self):
        timer=(ROOT/'deploy/systemd-user/jcv-podcast-blocked-data-mirror.timer').read_text()
        self.assertIn('OnCalendar=Mon..Fri *-*-* 08..19:10,40:00 Asia/Taipei',timer)
        self.assertIn('OnCalendar=Mon..Fri *-*-* 20..23:10,40:00 Asia/Taipei',timer)
        self.assertEqual(timer.count('OnCalendar='),2)
        prepare=(ROOT/'deploy/prepare-blocked-data-mirror.py').read_text()
        self.assertIn('twse-fetch-v1.0.2.py',prepare)

    def test_large_evidence_is_external_and_manifest_agrees_with_readme(self):
        base=ROOT/'podcast/app-tools/twse-fetch'
        self.assertEqual(list((base/'evidence').glob('*.gz')),[])
        receipt=json.loads((base/'evidence/release-assets.json').read_bytes())
        self.assertEqual(receipt['release_url'],'https://github.com/qw2811569/jcv-podcast/releases/tag/codex72-official-evidence-20261101')
        names={r['name'] for r in receipt['assets']}
        self.assertTrue({'official-raw.tar.gz','final-official-raw.tar.gz','r2-official-raw.tar.gz','r2-20261027-20261030.json.gz'}<=names)
        readme=(base/'README-v1.0.1.md').read_text()
        for row in receipt['assets']:
            self.assertGreater(row['bytes'],0);self.assertRegex(row['sha256'],r'^[a-f0-9]{64}$')
            self.assertIn(row['sha256'],readme);self.assertIn(row['name'],readme)
    def test_v102_delivery_files_and_readme_hashes_are_exact(self):
        base=ROOT/'podcast/app-tools/twse-fetch';readme=(base/'README-v1.0.2.md').read_text()
        self.assertEqual(readme,(base/'README.md').read_text())
        for name in ('twse-fetch-v1.0.2.py','trading-calendar-2026-v1.0.1.json'):
            self.assertIn(mirror.digest((base/name).read_bytes()),readme)

    def test_mirror_meta_wrong_top_types_are_null_without_network_fallback(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);raw=b'{"stat":"OK","date":"20261030","fields":["code"],"data":[["2330"]]}'
            (root/'T86-20261030.json').write_bytes(raw)
            class Transport:
                def fetch(self,url,form=None):
                    if '/T86?' in url:raise AssertionError('NO_MIRROR_FALLBACK')
                    return b'{}',{'error':None}
            for value in ([],None,3,'wrong',True):
                mirror.save(root/'T86-20261030.json.meta.json',value)
                row=m.collect('2026-10-30','2026-10-30',['2330'],Transport(),mirror_dir=root)['days'][0]['sources']['T86']
                self.assertIsNone(row['data']);self.assertEqual(row['error'],'MIRROR_META_NOT_OBJECT')

    def test_v101_bytes_preserved(self):
        self.assertEqual(mirror.digest((ROOT/'podcast/app-tools/twse-fetch/twse-fetch-v1.0.1.py').read_bytes()),
                         '50898112e0fa335cb44dbdf03ef611343964f1f40d60167058d30b49eb53ab02')

    def test_final_t86_visible_once_at_cutoff_and_after_missed_slot(self):
        for minute,finish in ((40,True),(10,False)):
            with tempfile.TemporaryDirectory() as d:
                root=Path(d);fake,helper=self.mirror_fixture(root,t86_errors=['HTTP Error 503: fixture'])
                with patch.object(mirror,'helper',side_effect=helper):
                    self.collect_mirror(root,dt.datetime(2026,10,30,20,minute,tzinfo=m.TAIPEI),fake)
                    path=root/'data-cache/twse/T86-20261030.json.meta.json'
                    self.assertEqual(path.exists(),finish)
                    self.collect_mirror(root,dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI),fake)
                    raw=path.read_bytes()
                    self.collect_mirror(root,dt.datetime(2026,11,2,8,40,tzinfo=m.TAIPEI),fake)
                meta=json.loads(raw)
                self.assertEqual(meta['status'],'final_failure');self.assertEqual(meta['error'],'HTTP Error 503: fixture')
                self.assertIsNone(meta['bytes']);self.assertIsNone(meta['sha256'])
                self.assertEqual(path.read_bytes(),raw);self.assertEqual(fake.t86_calls,1)
                self.assertFalse(path.with_name('T86-20261030.json').exists())
                self.assertFalse(list(path.parent.glob('*sha256*')))

    def test_pdf_failure_identity_and_final_meta_ignore_list_sha(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);event=self.event();fake,helper=self.mirror_fixture(root,event,pdf_error='HTTP 403: blocked')
            now=dt.datetime(2026,10,30,17,10,tzinfo=m.TAIPEI)
            with patch.object(mirror,'helper',side_effect=helper):
                self.collect_mirror(root,now,fake)
                failure=root/'state/failures'/(mirror.pdf_failure_relative(event,'233020261030M001.pdf')+'.meta.json')
                before=failure.read_bytes()
                fetch=fake.fetch
                def changed_list(url,form=None):
                    raw,meta=fetch(url,form)
                    if url==mirror.MOPS_LIST:meta['sha256']='different list hash'
                    return raw,meta
                fake.fetch=changed_list
                self.collect_mirror(root,now+dt.timedelta(minutes=30),fake)
                self.assertEqual(failure.read_bytes(),before)
                self.assertNotIn('list_sha256',before.decode())
                deadline=dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI)
                report=self.collect_mirror(root,deadline,fake)
                path=root/'data-cache'/(mirror.pdf_failure_relative(event,'233020261030M001.pdf')+'.meta.json')
                raw=path.read_bytes();meta=json.loads(raw)
                self.assertEqual(meta['status'],'final_failure');self.assertEqual(meta['error'],'HTTP 403: blocked')
                self.assertNotIn('list_sha256',raw.decode());self.assertNotIn('.pdf',str(report['valid_originals']))
                self.collect_mirror(root,deadline+dt.timedelta(minutes=30),fake)
                self.assertEqual(path.read_bytes(),raw);self.assertEqual(fake.pdf_calls,3)
                self.assertFalse(list(path.parent.glob('*sha256*')))

    def test_pending_survives_collect_crash_and_clears_only_after_done(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);fake,helper=self.mirror_fixture(root,self.event());now=dt.datetime(2026,10,30,17,40,tzinfo=m.TAIPEI)
            with patch.object(mirror,'helper',side_effect=helper):
                self.collect_mirror(root,now,fake) # no collection.json and no intent: process dies here
                again=self.collect_mirror(root,now,fake)
            self.assertEqual(again['new_files'],[])
            state=mirror.load_state(root/'state/uploads.json');self.assertTrue(state['pending'])
            batch=root/'batches/resume';batch.mkdir(parents=True);calls=[]
            def run(*a,**k):
                calls.append(a);files=mirror.load_state(batch/'manifest.json')['files']
                self.assertTrue(mirror.load_state(root/'state/uploads.json')['pending'])
                rows=[{**r,'readback_sha256':r['sha256'],'mime_type':r['mime'],'file_id':'fixture','parent_id':'fixture'} for r in files]
                mirror.save(batch/'upload-receipt.json',{'status':'DONE','files':rows})
                return subprocess.CompletedProcess(a,0)
            coordination=root/'coordination'
            with patch('subprocess.run',side_effect=run),patch.dict(self.paths,coordination=coordination):
                mirror.upload(root,batch);mirror.upload(root,batch)
                next_batch=root/'batches/next';next_batch.mkdir();mirror.upload(root,next_batch)
            self.assertEqual(len(calls),1);self.assertFalse(coordination.exists())
            self.assertEqual(mirror.load_state(root/'state/uploads.json')['pending'],{})

    def test_orphan_raw_is_recovered_and_final_meta_upload_never_wakes(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);cache=root/'data-cache';cache.mkdir();(cache/'orphan.pdf').write_bytes(b'%PDF-orphan')
            # Disk scan recovers a crash between writing bytes and persisting pending state.
            self.assertIn('orphan.pdf',mirror.pending_uploads(root)['pending'])
            (cache/'orphan.pdf').unlink();mirror.save(root/'state/uploads.json',{})
            mirror.final_failure(root,'mops/2026-10-30/missing.pdf',{'source_endpoint':mirror.MOPS,'list_sha256':'ignored'},'original error')
            batch=root/'batches/final';batch.mkdir(parents=True)
            def run(*a,**k):
                files=mirror.load_state(batch/'manifest.json')['files']
                self.assertEqual(len(files),1);self.assertFalse(files[0]['valid_original'])
                rows=[{**r,'readback_sha256':r['sha256'],'mime_type':r['mime'],'file_id':'fixture','parent_id':'fixture'} for r in files]
                mirror.save(batch/'upload-receipt.json',{'status':'DONE','files':rows});return subprocess.CompletedProcess(a,0)
            with patch('subprocess.run',side_effect=run),patch.dict(self.paths,coordination=root/'coordination'):
                mirror.upload(root,batch)
            self.assertFalse((root/'coordination').exists())

    def test_delivery_contract_wakeup_id_and_runbook_squash(self):
        method=(ROOT/'podcast/method/delivery-contract.md').read_text()
        self.assertIn('1kgkO2pko_vUJCJJMOnQQPCC8PMJlHSrU',method)
        runbook=(ROOT/'deploy/blocked-data-mirror.md').read_text()
        self.assertIn('squash',runbook);self.assertIn('Mon..Fri',runbook)

    def test_unknown_upload_keeps_pending_and_never_relaunches(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);cache=root/'data-cache';cache.mkdir();(cache/'new.pdf').write_bytes(b'%PDF-new')
            batch=root/'batches/unknown';batch.mkdir(parents=True)
            with patch('subprocess.run',return_value=subprocess.CompletedProcess([],1)) as launch,patch('sys.stderr',io.StringIO()):
                with self.assertRaisesRegex(ValueError,'UPLOAD_UNKNOWN'):mirror.upload(root,batch)
                self.assertIn('new.pdf',mirror.load_state(root/'state/uploads.json')['pending'])
                with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_UPLOAD'):mirror.upload(root,batch)
            self.assertEqual(launch.call_count,1)

    # Event-type shape of the three real 2026-12-07 13:40/14:10/14:40 attempts (types and error kind only;
    # thread id and message wording are synthetic, nothing copied from the production log).
    REAL_USAGE_LIMIT_ATTEMPT=('{"type":"thread.started","thread_id":"00000000-0000-4000-8000-000000000000"}\n'
        '{"type":"turn.started"}\n'
        '{"type":"error","message":"You\'ve hit your usage limit. Fixture text."}\n'
        '{"type":"turn.failed","error":{"message":"You\'ve hit your usage limit. Fixture text."}}\n')
    TOOL_CALL_ATTEMPT=('{"type":"thread.started","thread_id":"00000000-0000-4000-8000-000000000000"}\n'
        '{"type":"turn.started"}\n'
        '{"type":"item.started","item":{"id":"item_0","type":"mcp_tool_call"}}\n'
        '{"type":"error","message":"You\'ve hit your usage limit. Fixture text."}\n'
        '{"type":"turn.failed","error":{"message":"You\'ve hit your usage limit. Fixture text."}}\n')

    def api_launch(self, outcomes, root=None):
        """Fake JP-21 uploader process: checks the exact command, then plays one outcome per call.

        done | not_written:<CODE> | not_written_no_receipt:<CODE> | partial | unknown | exit2_with_created | crash
        """
        calls=[]
        def run(command,**kwargs):
            outcome=outcomes[len(calls)];calls.append(command)
            self.assertEqual(command[:4],[mirror.sys.executable,'-I',str(mirror.UPLOADER),'upload'])
            self.assertEqual(command[4],'--manifest');self.assertEqual(command[6],'--receipt')
            self.assertEqual(len(command),8)  # no --credentials, no --api-base in production
            self.assertNotIn('env',kwargs)
            manifest=Path(command[5]);receipt=Path(command[7])
            self.assertEqual(manifest.name,'manifest.json');self.assertEqual(receipt,manifest.with_name('upload-receipt.json'))
            self.assertFalse((manifest.parent/'brief.md').exists())
            self.assertFalse(receipt.exists())
            rows=mirror.load_state(manifest)['files']
            kind,_,code=outcome.partition(':')
            def stopped(state,created=(),unknown=None):
                return {'status':'STOPPED','write_state':state,'error':code or 'UPLOAD_RESULT_UNKNOWN','error_detail':'',
                        'files':[],'created':list(created),'unknown_write':unknown}
            created=[{'kind':'file','name':'x','parent_id':'p','relative_path':rows[0]['relative_path'],'file_id':'f'}]
            value,rc={'done':({'status':'DONE','files':[{**r,'file_id':'fixture','parent_id':'fixture','readback_sha256':r['sha256'],
                                                        'operation':'CREATED','mime_type':r['mime']} for r in rows]},0),
                      'not_written':(stopped('NOT_WRITTEN'),2),'not_written_no_receipt':(None,2),
                      'partial':(stopped('CONFIRMED_PARTIAL',created),3),
                      'unknown':(stopped('UNKNOWN',(),{'kind':'file'}),3),
                      'exit2_with_created':(stopped('NOT_WRITTEN',created),2),'crash':(None,1)}[kind]
            if value is not None:mirror.save(receipt,value)
            kwargs['stdout'].write(json.dumps({'status':(value or {}).get('status','STOPPED'),'error':code or None})+'\n')
            if kind=='not_written_no_receipt':kwargs['stderr'].write('drive-api-uploader: RECEIPT_WRITE_FAILED OSError\n')
            return subprocess.CompletedProcess(command,rc)
        run.calls=calls
        return run

    def run_main_upload(self, root):
        with patch('sys.argv',['mirror','--root',str(root),'--content-root',str(root),'--upload']), \
             patch.object(mirror,'require_development_host'), patch.object(mirror,'require_upload_cutover'), \
             patch.object(mirror,'collect',side_effect=AssertionError('NO_COLLECT_WHILE_PINNED')), patch('builtins.print'):
            return mirror.main()

    def test_api_not_written_is_retryable_uncounted_once_per_slot_then_done(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);cache=root/'data-cache';cache.mkdir();(cache/'new.pdf').write_bytes(b'%PDF-new')
            batch=root/'batches/api';batch.mkdir(parents=True)
            run=self.api_launch(['not_written:CREDENTIALS_MODE_NOT_0600','not_written:TOKEN_REFRESH_REJECTED',
                                 'not_written:DRIVE_READ_FAILED','not_written_no_receipt:','not_written:LIST_INCOMPLETE','done'])
            errors=io.StringIO()
            with patch('subprocess.run',side_effect=run), patch.dict(self.paths,coordination=root/'coordination'), \
                 patch('sys.stderr',errors):
                value=mirror.upload(root,batch)
                self.assertEqual(value,{'status':'RETRYABLE','reason':'API_NOT_WRITTEN','error':'CREDENTIALS_MODE_NOT_0600'})
                self.assertIn('DRIVE_API_CREDENTIALS_ERROR CREDENTIALS_MODE_NOT_0600 batch=api',errors.getvalue())
                self.assertFalse((batch/'upload-receipt.json').exists())
                kept=list(batch.glob('upload-attempt-*/upload-receipt.not-written.json'))
                self.assertEqual(mirror.load_state(kept[0])['write_state'],'NOT_WRITTEN')
                self.assertEqual(mirror.check_prior_batches(root),batch)
                fresh=root/'batches/fresh';fresh.mkdir()
                with self.assertRaisesRegex(ValueError,'RETRY_EXISTING_BATCH_REQUIRED'):mirror.upload(root,fresh)
                manifest=(batch/'manifest.json').read_bytes()
                (cache/'later.pdf').write_bytes(b'%PDF-later')
                # Each scheduled slot resumes the pinned batch exactly once, never collects, never counts.
                for slot in range(2,6):
                    self.run_main_upload(root)
                    intent=mirror.load_state(batch/'upload-intent.json')
                    self.assertEqual((intent['status'],intent['reason'],intent['attempt_count'],intent['counted_attempts'],
                                      intent['api_not_written_attempts']),('RETRYABLE','API_NOT_WRITTEN',slot,0,slot))
                    self.assertEqual(len(run.calls),slot)
                self.assertGreater(slot,mirror.MAX_BATCH_UPLOAD_ATTEMPTS)
                self.assertEqual(intent['error'],'LIST_INCOMPLETE')
                self.assertEqual((batch/'manifest.json').read_bytes(),manifest)
                self.assertEqual(len(mirror.load_state(batch/'manifest.json')['files']),1)
                self.run_main_upload(root)
            self.assertEqual(len(run.calls),6)
            self.assertEqual(mirror.load_state(batch/'upload-receipt.json')['status'],'DONE')
            self.assertEqual(set(mirror.load_state(root/'state/uploads.json')['done']),{'new.pdf'})
            self.assertIsNone(mirror.check_prior_batches(root))
            self.assertFalse((root/'coordination').exists())
            self.assertFalse((fresh/'upload-intent.json').exists())

    def test_api_exit3_or_other_escalates_unknown_and_never_resends(self):
        for outcome in ('partial','unknown:UPLOAD_RESULT_UNKNOWN','exit2_with_created','crash'):
            with self.subTest(outcome=outcome), tempfile.TemporaryDirectory() as d:
                root=Path(d);cache=root/'data-cache';cache.mkdir();(cache/'new.pdf').write_bytes(b'%PDF-new')
                batch=root/'batches/unknown';batch.mkdir(parents=True)
                run=self.api_launch(['not_written:DRIVE_READ_FAILED',outcome])
                with patch('subprocess.run',side_effect=run), patch('sys.stderr',io.StringIO()) as errors:
                    self.assertEqual(mirror.upload(root,batch)['status'],'RETRYABLE')
                    self.assertIn('DRIVE_API_NOT_WRITTEN DRIVE_READ_FAILED batch=unknown',errors.getvalue())
                    with self.assertRaisesRegex(ValueError,'UPLOAD_UNKNOWN_PRESERVE_INTENT_NO_RETRY'):mirror.upload(root,batch)
                    intent=mirror.load_state(batch/'upload-intent.json')
                    self.assertEqual((intent['status'],intent['reason'],intent['attempt_count'],intent['counted_attempts']),
                                     ('UNKNOWN_REVIEW_REQUIRED','API_UPLOAD_READBACK_REQUIRED',2,1))
                    self.assertIn('DRIVE_API_UPLOAD_UNKNOWN',errors.getvalue())
                    with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED|PREVIOUS_UPLOAD_NOT_DONE'):
                        mirror.check_prior_batches(root)
                    with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_UPLOAD|PREVIOUS_UPLOAD_NOT_DONE'):mirror.upload(root,batch)
                    with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR'):self.run_main_upload(root)
                self.assertEqual(len(run.calls),2)
                self.assertIn('new.pdf',mirror.load_state(root/'state/uploads.json')['pending'])

    def test_counted_attempt_limit_still_holds_for_unproven_attempts(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);cache=root/'data-cache';cache.mkdir();(cache/'new.pdf').write_bytes(b'%PDF-new')
            batch=root/'batches/limit';batch.mkdir(parents=True)
            with patch('subprocess.run',side_effect=self.api_launch(['not_written:DRIVE_READ_FAILED'])),patch('sys.stderr',io.StringIO()):
                mirror.upload(root,batch)
            intent=mirror.load_state(batch/'upload-intent.json')
            mirror.save(batch/'upload-intent.json',{**intent,'counted_attempts':mirror.MAX_BATCH_UPLOAD_ATTEMPTS})
            with patch('subprocess.run',side_effect=AssertionError('NO_LAUNCH')):
                with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR'):mirror.upload(root,batch)

    def stuck_batch(self, root, logs, name='20261207T134003901871+0800'):
        """A batch the old version escalated at its third attempt, as found in production on 12/7."""
        cache=root/'data-cache';cache.mkdir(exist_ok=True);(cache/'new.pdf').write_bytes(b'%PDF-new')
        batch=root/'batches'/name;batch.mkdir(parents=True)
        mirror.save(batch/'manifest.json',{'allowed_root':mirror.CACHE_ID,'files':list(mirror.pending_uploads(root)['pending'].values()),
                                           'receipt':str(batch/'upload-receipt.json')})
        attempts=[]
        for index,log in enumerate(logs):
            attempt=batch/f'upload-attempt-fixture{index}';attempt.mkdir();attempts.append(attempt)
            (attempt/'identity.json').touch();(attempt/'last-message.md').touch();(attempt/'launcher.stderr.log').touch()
            if log is not None:(attempt/'launcher.jsonl').write_text(log)
        mirror.save(batch/'upload-intent.json',{'started_at':'2026-12-07T14:40:02+08:00',
            'manifest_sha256':mirror.digest((batch/'manifest.json').read_bytes()),'attempt':attempts[-1].name,
            'attempt_count':len(logs),'status':'UNKNOWN_REVIEW_REQUIRED','reason':'BATCH_UPLOAD_ATTEMPT_LIMIT'})
        return batch

    def test_stuck_zero_write_batch_is_reclassified_with_receipt_and_resumed_once(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);batch=self.stuck_batch(root,[self.REAL_USAGE_LIMIT_ATTEMPT]*3)
            with patch('subprocess.run',side_effect=AssertionError('CHECK_NEVER_LAUNCHES')):
                self.assertEqual(mirror.check_prior_batches(root),batch)
            intent=mirror.load_state(batch/'upload-intent.json')
            self.assertEqual((intent['status'],intent['reason'],intent['counted_attempts'],intent['attempt_count']),
                             ('RETRYABLE','USAGE_LIMIT_BEFORE_UPLOAD',0,3))
            receipt=mirror.load_state(batch/mirror.USAGE_LIMIT_RECEIPT)
            self.assertEqual(receipt['from'],{'status':'UNKNOWN_REVIEW_REQUIRED','reason':'BATCH_UPLOAD_ATTEMPT_LIMIT','attempt_count':3})
            self.assertEqual(len(receipt['attempts']),3)
            for row in receipt['attempts']:
                self.assertEqual(row['event_types'],['thread.started','turn.started','error','turn.failed'])
                self.assertEqual(row['event_type_counts'],{'thread.started':1,'turn.started':1,'error':1,'turn.failed':1})
                self.assertEqual((row['error_kind'],row['item_or_tool_events'],row['last_message_bytes'],row['verdict']),
                                 ('USAGE_LIMIT',0,0,'USAGE_LIMIT_BEFORE_ANY_ITEM_OR_TOOL'))
            text=(batch/mirror.USAGE_LIMIT_RECEIPT).read_text()
            self.assertNotIn('Fixture text',text);self.assertNotIn('00000000-0000',text)
            # JP-22: the next slot resumes the SAME manifest once with the Drive API uploader, no collection.
            manifest=(batch/'manifest.json').read_bytes()
            run=self.api_launch(['not_written:TOKEN_REFRESH_TRANSPORT','done'])
            with patch('subprocess.run',side_effect=run),patch.dict(self.paths,coordination=root/'coordination'):
                self.run_main_upload(root)
                self.assertEqual(len(run.calls),1)
                intent=mirror.load_state(batch/'upload-intent.json')
                self.assertEqual((intent['status'],intent['reason'],intent['attempt_count'],intent['counted_attempts'],
                                  intent['usage_limit_attempts'],intent['api_not_written_attempts']),
                                 ('RETRYABLE','API_NOT_WRITTEN',4,0,3,1))
                self.assertEqual(intent['reclassification_receipt'],mirror.USAGE_LIMIT_RECEIPT)
                self.run_main_upload(root)
            self.assertEqual(len(run.calls),2)
            self.assertEqual((batch/'manifest.json').read_bytes(),manifest)
            self.assertEqual(mirror.load_state(batch/'upload-receipt.json')['status'],'DONE')
            self.assertIsNone(mirror.check_prior_batches(root))
            self.assertEqual(mirror.load_state(root/'state/uploads.json')['pending'],{})

    def test_stuck_batch_with_any_missing_condition_still_raises(self):
        good=self.REAL_USAGE_LIMIT_ATTEMPT
        cases={'tool_call':[good,self.TOOL_CALL_ATTEMPT,good],'missing_log':[good,None,good],
               'broken_log':[good,good[:-20],good],'empty_log':[good,'',good],'capacity':[good,good,good.replace('hit your usage limit','at capacity')]}
        mutations={'last_message_written':lambda b:(sorted(b.glob('upload-attempt-*'))[1]/'last-message.md').write_text('x'),
                   'attempt_dir_missing':lambda b:__import__('shutil').rmtree(sorted(b.glob('upload-attempt-*'))[0]),
                   'extra_attempt_dir':lambda b:(b/'upload-attempt-extra').mkdir(),
                   'manifest_changed':lambda b:mirror.save(b/'manifest.json',{'files':[]}),
                   'receipt_present':lambda b:mirror.save(b/'upload-receipt.json',{'status':'PENDING'}),
                   'other_reason':lambda b:mirror.save(b/'upload-intent.json',{**mirror.load_state(b/'upload-intent.json'),'reason':'OTHER'})}
        for name in list(cases)+list(mutations):
            with self.subTest(case=name), tempfile.TemporaryDirectory() as d:
                root=Path(d);batch=self.stuck_batch(root,cases.get(name,[good]*3))
                if name in mutations:mutations[name](batch)
                before=(batch/'upload-intent.json').read_bytes()
                with patch('subprocess.run',side_effect=AssertionError('NO_LAUNCH')):
                    with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED|EXISTING_RECEIPT'):
                        mirror.check_prior_batches(root)
                self.assertEqual((batch/'upload-intent.json').read_bytes(),before)
                self.assertFalse((batch/mirror.USAGE_LIMIT_RECEIPT).exists())

    def test_runtime_uploader_brief_allows_only_final_failure_sidecars(self):
        brief=(ROOT/'deploy/briefs/podcast-blocked-data-upload.md').read_text()
        self.assertIn('status=final_failure',brief)
        self.assertIn('不上傳 pending 失敗 meta',brief)
        self.assertNotIn('不上傳失敗 meta',brief)
        self.assertIn('沒有原件、不WAKE',brief)

    def test_same_stock_date_filename_distinct_events_finalize_separately(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);first=self.event();second={**first,'event_id':'other-event','time':'18:00'}
            mirror.save(root/'state/events.json',{e['event_id']:{'event':e} for e in (first,second)})
            fake,helper=self.mirror_fixture(root,pdf_error='HTTP 403: original')
            def events(mode,file,arg):
                return [first,second] if mode=='conferences' and arg=='sii' else helper(mode,file,arg)
            with patch.object(mirror,'helper',side_effect=events):
                report=self.collect_mirror(root,dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI),fake)
                paths=[root/'data-cache'/(mirror.pdf_failure_relative(event,'233020261030M001.pdf')+'.meta.json') for event in (first,second)]
                self.assertNotEqual(paths[0],paths[1])
                for path,event in zip(paths,(first,second)):
                    meta=mirror.load_state(path);self.assertEqual(meta['event']['event_id'],event['event_id'])
                    self.assertEqual(meta['status'],'final_failure');self.assertEqual(meta['error'],'HTTP 403: original')
                original=[p.read_bytes() for p in paths]
                self.collect_mirror(root,dt.datetime(2026,11,2,8,40,tzinfo=m.TAIPEI),fake)
                self.assertEqual(fake.pdf_calls,2);self.assertEqual(original,[p.read_bytes() for p in paths])
                self.assertFalse(any(name.endswith('.pdf') for name in report['valid_originals']))

    def test_final_meta_collision_records_gap_keeps_pending_and_other_events_run(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);first=self.event();second={**first,'event_id':'second'}
            relative=mirror.pdf_failure_relative(first,'233020261030M001.pdf')
            occupied=root/'data-cache'/(relative+'.meta.json');mirror.save(occupied,{'status':'success','sha256':'existing'})
            mirror.save(root/'state/events.json',{e['event_id']:{'event':e} for e in (first,second)})
            before=occupied.read_bytes();fake,helper=self.mirror_fixture(root,pdf_error='HTTP 403: blocked')
            def events(mode,file,arg):
                return [first,second] if mode=='conferences' and arg=='sii' else helper(mode,file,arg)
            with patch.object(mirror,'helper',side_effect=events):
                report=self.collect_mirror(root,dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI),fake)
            self.assertEqual(occupied.read_bytes(),before)
            self.assertTrue(any(gap['error']=='FINAL_FAILURE_COLLISION' for gap in report['gaps']))
            self.assertEqual(mirror.load_state(mirror.pdf_state_path(root,first,'233020261030M001.pdf'))['status'],'pending')
            self.assertEqual(mirror.load_state(mirror.pdf_state_path(root,second,'233020261030M001.pdf'))['status'],'final_failure')

    def test_legacy_manifest_missing_mime_is_gap_not_exception(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);cache=root/'data-cache';cache.mkdir();(cache/'old.json').write_bytes(b'{}')
            row={'relative_path':'old.json','sha256':mirror.digest(b'{}'),'bytes':2}
            receipt={'status':'DONE','files':[{**row,'readback_sha256':row['sha256'],'mime_type':'application/json','file_id':'id','parent_id':'parent'}]}
            gaps=[];self.assertFalse(mirror.validate_upload(receipt,[row],gaps))
            self.assertEqual(gaps[0]['error'],'LEGACY_MANIFEST_MIME_MISSING')
            batch=root/'batches/legacy';mirror.save(batch/'manifest.json',{'files':[row]});mirror.save(batch/'upload-receipt.json',receipt)
            state=mirror.pending_uploads(root)
            self.assertEqual(state['done'],{});self.assertIn('old.json',state['pending'])
            self.assertEqual(state['gaps'],gaps)
            self.assertEqual(mirror.pending_uploads(root)['gaps'],gaps)
            with patch('subprocess.run',side_effect=AssertionError('NO_LEGACY_LAUNCH')):
                self.assertEqual(mirror.upload(root,batch)['status'],'GAP_READBACK_NOT_ADOPTED')
            modern={**row,'mime':'application/json'}
            del receipt['files'][0]['mime_type']
            self.assertFalse(mirror.validate_upload(receipt,[modern],gaps))

    def test_seed_r1_r2_readbacks_first_upload_has_zero_pending_no_wake(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);cache=root/'data-cache';cache.mkdir()
            receipts=[]
            for index,status in enumerate(('DONE','VERIFIED_RAW_SHA','RAW_SHA_BYTES_PARENT_MIME_VERIFIED')):
                name=f'{index}.pdf';raw=b'%PDF-'+str(index).encode();(cache/name).write_bytes(raw)
                row={'relative_path':name,'bytes':len(raw),'readback_sha256':mirror.digest(raw),'file_id':'old-id','parent_id':'old-parent'}
                if status=='DONE':row['sha256']=row['readback_sha256']
                if status=='RAW_SHA_BYTES_PARENT_MIME_VERIFIED':row['sha256']=row.pop('readback_sha256')
                path=root/f'r{index+1}.json';mirror.save(path,{'status':status,'files':[row]});receipts.append(path)
            result=mirror.seed_upload_state(root,receipts)
            self.assertEqual(result,{'status':'SEEDED','verified_files':3,'pending':0})
            batch=root/'batches/first';batch.mkdir(parents=True)
            with patch('subprocess.run',side_effect=AssertionError('NO_SEED_REUPLOAD')),patch.dict(self.paths,coordination=root/'coordination'):
                self.assertEqual(mirror.upload(root,batch)['status'],'NO_NEW_FILES')
            self.assertFalse((root/'coordination').exists())
            (cache/'0.pdf').write_bytes(b'%PDF-tampered')
            before=(root/'state/uploads.json').read_bytes()
            with self.assertRaisesRegex(ValueError,'SEED_READBACK_MISMATCH'):mirror.seed_upload_state(root,receipts)
            self.assertEqual((root/'state/uploads.json').read_bytes(),before)

    def test_monday_after_48h_attempts_once_before_failure_or_success(self):
        for error in (None,'HTTP 503: still unavailable'):
            with tempfile.TemporaryDirectory() as d:
                root=Path(d);event=self.event();fake,helper=self.mirror_fixture(root,event,pdf_error=error)
                mirror.save(root/'state/events.json',{event['event_id']:{'event':event}})
                # Friday -> next scheduled Monday is after the 48h deadline.
                with patch.object(mirror,'helper',side_effect=helper):
                    report=self.collect_mirror(root,dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI),fake)
                    self.collect_mirror(root,dt.datetime(2026,11,2,8,40,tzinfo=m.TAIPEI),fake)
                self.assertEqual(fake.pdf_calls,1)
                state=mirror.load_state(mirror.pdf_state_path(root,event,'233020261030M001.pdf'))
                self.assertEqual(state['attempts'],1)
                self.assertEqual(state['status'],'final_failure' if error else 'success')
                self.assertEqual(any(name.endswith('.pdf') for name in report['valid_originals']),error is None)


    def test_legacy_pass_through_requires_done_even_without_manifest_mime(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);batch=root/'batches/old'
            mirror.save(batch/'manifest.json',{'files':[{'relative_path':'old.json'}]})
            mirror.save(batch/'upload-intent.json',{'original_intent':True})
            for status in ('STOPPED','PENDING',None):
                with self.subTest(status=status):
                    mirror.save(batch/'upload-receipt.json',{'status':status,'files':[]})
                    self.assertFalse(mirror.legacy_mime(mirror.load_state(batch/'upload-receipt.json'),[{}]))
                    with patch('subprocess.run',side_effect=AssertionError('NO_LAUNCH')):
                        with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_BATCH'):
                            mirror.check_prior_batches(root)
            mirror.save(batch/'upload-receipt.json',{'status':'DONE','files':[]})
            mirror.check_prior_batches(root)
            self.assertEqual(mirror.load_state(root/'state/uploads.json')['done'],{})

    def test_missing_modern_mime_recovers_same_batch_without_reupload(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);batch=root/'batches/modern';batch.mkdir(parents=True)
            (root/'data-cache').mkdir();(root/'data-cache/a.pdf').write_bytes(b'%PDF-a')
            def launch(*a,**k):
                rows=[{**r,'file_id':'same-id','parent_id':'same-parent','readback_sha256':r['sha256']}
                      for r in mirror.load_state(batch/'manifest.json')['files']]
                mirror.save(batch/'upload-receipt.json',{'status':'DONE','files':rows})
                return subprocess.CompletedProcess(a,0)
            with patch('subprocess.run',side_effect=launch) as launcher:
                with self.assertRaisesRegex(ValueError,'READBACK_INCOMPLETE.*mime_type.*SAME batch'):
                    mirror.upload(root,batch)
            self.assertEqual(launcher.call_count,1)
            before=(batch/'upload-intent.json').read_bytes()
            with self.assertRaisesRegex(ValueError,'READBACK_INCOMPLETE'):mirror.check_prior_batches(root)
            value=mirror.load_state(batch/'upload-receipt.json');value['files'][0]['mime_type']='application/pdf'
            mirror.save(batch/'upload-receipt.json',value)
            with patch('subprocess.run',side_effect=AssertionError('NO_REUPLOAD')):
                mirror.check_prior_batches(root)
                self.assertEqual(mirror.upload(root,batch)['files'][0]['file_id'],'same-id')
                self.assertEqual(mirror.upload(root,batch)['status'],'DONE')
            self.assertEqual(before,(batch/'upload-intent.json').read_bytes())
            self.assertEqual(mirror.load_state(root/'state/uploads.json')['pending'],{})

    def test_final_collision_refetches_then_success_preserves_occupied_bytes(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);event=self.event();name=event['presentation_files_zh'][0]
            mirror.save(root/'state/events.json',{event['event_id']:{'event':event}})
            done=mirror.pdf_state_path(root,event,name)
            mirror.save(done,{'status':'final_failure','error':'FINAL_FAILURE_COLLISION','attempts':2})
            relative=mirror.pdf_failure_relative(event,name)
            occupied=root/'data-cache'/(relative+'.meta.json')
            mirror.save(occupied,{'status':'success','sha256':'old-original'});before=occupied.read_bytes()
            # A pre-existing raw PDF with different bytes must also remain immutable.
            original=root/'data-cache'/f'mops/{event["end_date"]}/{event["stock_id"]}-{name}'
            original.write_bytes(b'%PDF-old')
            fake,helper=self.mirror_fixture(root,event)
            with patch.object(mirror,'helper',side_effect=helper):
                report=self.collect_mirror(root,dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI),fake)
                self.collect_mirror(root,dt.datetime(2026,11,2,8,40,tzinfo=m.TAIPEI),fake)
            self.assertEqual(fake.pdf_calls,1);self.assertEqual(mirror.load_state(done)['status'],'success')
            self.assertEqual(mirror.load_state(done)['attempts'],3)
            self.assertEqual(occupied.read_bytes(),before);self.assertEqual(original.read_bytes(),b'%PDF-old')
            self.assertTrue(any('-sha256-' in name and name.endswith('.pdf') for name in report['valid_originals']))

    def test_collision_retry_failure_remains_retryable_without_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);event=self.event();name=event['presentation_files_zh'][0]
            mirror.save(root/'state/events.json',{event['event_id']:{'event':event}})
            occupied=root/'data-cache'/(mirror.pdf_failure_relative(event,name)+'.meta.json')
            mirror.save(occupied,{'status':'success'});before=occupied.read_bytes()
            fake,helper=self.mirror_fixture(root,event,pdf_error='HTTP 503: fixture')
            with patch.object(mirror,'helper',side_effect=helper):
                for minute in (10,40):self.collect_mirror(root,dt.datetime(2026,11,2,8,minute,tzinfo=m.TAIPEI),fake)
            self.assertEqual(fake.pdf_calls,2)
            self.assertEqual(mirror.load_state(mirror.pdf_state_path(root,event,name))['status'],'pending')
            self.assertEqual(occupied.read_bytes(),before)

    def test_workspace_resolver_config_env_precedence_and_missing_config(self):
        import os
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ,{'PATH':os.environ['PATH']},clear=True):
            host=Path(d);content=host/'podcast';content.mkdir()
            with self.assertRaises(subprocess.CalledProcessError):self.resolve_workspace(content)
            (host/'.podcast-local.json').write_text(json.dumps({'workspaceRoot':str(host/'configured')}))
            with patch.object(mirror.platform,'system',return_value='Linux'):
                paths=self.resolve_workspace(content)
            self.assertEqual(paths['workspace'],host/'configured')
            self.assertEqual(paths['tracking'],host/'configured/docs/podcast/tracking-universe.md')
            with patch.dict(os.environ,PODCAST_WORKSPACE_ROOT=str(host/'override')):
                self.assertEqual(self.resolve_workspace(content)['workspace'],host/'override')
            with patch.dict(os.environ,PODCAST_WORKSPACE_ROOT='relative'):
                with self.assertRaises(subprocess.CalledProcessError):self.resolve_workspace(content)

    def test_active_content_topic_outside_tracking_is_collected(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);content=root/'current/podcast';(content/'ep70').mkdir(parents=True)
            mirror.save(content/'episode-registry.json',{'active_episode':'ep70'})
            mirror.save(content/'ep70/audience-brief.json',{'subject':{'stock_id':'9999'}})
            mirror.save(content/'ep70/editorial-intake.json',{})
            event={**self.event('2026-11-02'),'stock_id':'9999'}
            fake,helper=self.mirror_fixture(root,event)
            def real_tracking(mode,file,arg):
                if mode=='tracking':return [{'stock_id':'2330'}]
                return helper(mode,file,arg)
            with patch.object(mirror,'helper',side_effect=real_tracking):
                report=self.collect_mirror(root,dt.datetime(2026,11,2,18,10,tzinfo=m.TAIPEI),fake,
                                      tracking=root/'tracking.md',content_root=content)
            self.assertEqual(report['company_ids'],['2330','9999']);self.assertEqual(fake.pdf_calls,1)
            self.assertIn('mops/2026-11-02/9999-233020261030M001.pdf',report['valid_originals'])
            # An unrelated episode is never used as a substitute for the active episode.
            mirror.save(content/'ep71/audience-brief.json',{'stock_id':'8888'})
            with patch.object(mirror,'helper',return_value=[{'stock_id':'2330'}]):
                ids,sources=mirror.company_ids((),root/'tracking.md',content)
            self.assertNotIn('8888',ids);self.assertIn(str(content/'ep70/audience-brief.json'),sources)

    def test_installer_pins_workspace_resolver_and_explicit_current_content(self):
        import os
        prepare=load('mirror_prepare',ROOT/'deploy/prepare-blocked-data-mirror.py')
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ,{'PATH':os.environ['PATH']},clear=True):
            root=Path(d);repo=root/'repo';repo.mkdir();content=root/'host with spaces/podcast';self.make_snapshot(content,'ep70')
            workspace=root/'configured workspace'
            mirror.save(repo/'.podcast-local.json',{'workspaceRoot':str(workspace)})
            for name in prepare.FILES:
                target=repo/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes((ROOT/name).read_bytes())
            def git(*a):return subprocess.check_output(['git','-C',str(repo),*a],stderr=subprocess.DEVNULL)
            git('init');git('add','.');git('-c','user.name=fixture','-c','user.email=fixture@invalid','commit','-m','fixture')
            commit=git('rev-parse','HEAD').decode().strip()
            result=prepare.prepare(repo,commit,root/'pins',root/'units',content,root/'feed-runs')
            service=(root/'units/jcv-podcast-blocked-data-mirror.service').read_text()
            self.assertIn('--content-root "'+str(content)+'"',service)
            self.assertIn('"PODCAST_WORKSPACE_ROOT='+str(workspace)+'"',service)
            self.assertEqual(result['feed_runs_root'],str(root/'feed-runs'))
            self.assertIn('--feed-runs-root "'+str(root/'feed-runs')+'"',service)
            self.assertNotIn('--expect-episode',service)
            self.assertFalse((Path(result['source_root'])/'podcast/episode-registry.json').exists())
            # JP-22: the pinned release carries the Drive API uploader its mirror runs.
            uploader='podcast/tools/lib/drive_api_uploader.py'
            pinned=Path(result['source_root'])/uploader
            self.assertEqual(pinned.read_bytes(),(ROOT/uploader).read_bytes())
            listed={row['path']:row['sha256'] for row in mirror.load_state(Path(result['source_root'])/'source-manifest.json')['files']}
            self.assertEqual(listed[uploader],mirror.digest(pinned.read_bytes()))
            self.assertTrue((Path(result['source_root'])/'podcast/tools/lib/workspace-roots.mjs').is_file())
            self.assertTrue((Path(result['source_root'])/'podcast/tools/lib/mirror_telegram_alert.py').is_file())
            with self.assertRaisesRegex(ValueError,'ABSOLUTE_CONTENT_AND_FEED_ROOT_REQUIRED'):
                prepare.prepare(repo,commit,root/'pins',root/'bad-units',Path('relative'),root/'feed-runs')
            self.assertFalse((root/'bad-units').exists())

    def test_missing_episode_inputs_emit_public_gap_but_tracked_pool_continues(self):
        for missing in ('episode-registry.json','ep70/editorial-intake.json'):
            with self.subTest(missing=missing),tempfile.TemporaryDirectory() as d:
                root=Path(d);content=root/'content';self.make_snapshot(content,'ep70');(content/missing).unlink()
                fake,helper=self.mirror_fixture(root)
                with patch.object(mirror,'helper',side_effect=helper):
                    report=self.collect_mirror(root,dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI),fake,
                                               tracking=root/'tracking.md',content_root=content,expect_episode='ep70')
                self.assertEqual(report['company_ids'],['2330'])
                self.assertTrue(any(g['error']=='EPISODE_INPUT_MISSING' and (g['path']==missing or g['path'].endswith('editorial-intake.late-start.json')) for g in report['gaps']))
                universe=mirror.load_state(root/'data-cache'/report['universe_sources'][0])
                self.assertEqual(universe['status'],'EPISODE_INPUT_STALE')
                self.assertEqual(universe['conferences'],[])
                self.assertTrue(any(row.get('error')=='EPISODE_INPUT_MISSING' for row in universe['sources']))

    def test_stale_episode_root_or_unbound_snapshot_fails_closed(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);content=root/'content';self.make_snapshot(content,'ep62')
            _,_,gaps=mirror.episode_inputs(content,'ep68')
            self.assertIn('EPISODE_MISMATCH',gaps[0]['reason'])
            with self.assertRaisesRegex(ValueError,'^CONTENT_SNAPSHOT_RECEIPT_MISMATCH$'):
                mirror.verify_snapshot_root(content,'ep68')
            (content/'snapshot-source.json').unlink()
            with self.assertRaisesRegex(ValueError,'^CONTENT_SNAPSHOT_RECEIPT_MISMATCH$'):
                mirror.verify_snapshot_root(content,'ep62')

    def test_formal_snapshot_materialization_rejects_missing_or_drift_and_preserves_raw(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);content=root/'content';source=self.make_snapshot(content,'ep70')
            receipt=mirror.verify_snapshot_root(content,'ep70')
            self.assertEqual(receipt['snapshot_sha256'],mirror.digest(source.read_bytes()))
            snapshot=mirror.load_state(source)
            for row in snapshot['files']:
                self.assertEqual((content/row['path']).read_bytes(),base64.b64decode(row['base64']))
            (content/'ep70/editorial-intake.json').write_bytes(b'{"changed":true}')
            with self.assertRaisesRegex(ValueError,'SNAPSHOT_RAW_BINDING_MISMATCH'):
                mirror.verify_snapshot_root(content,'ep70')
            snapshot['files']=[r for r in snapshot['files'] if r['path']!='ep70/editorial-intake.json']
            mirror.save(root/'missing.json',snapshot)
            with self.assertRaisesRegex(ValueError,'EPISODE_INPUT_MISSING'):
                mirror.materialize_snapshot(root/'missing.json',root/'never-created','ep70')
            self.assertFalse((root/'never-created').exists())

    def test_pdf_success_supersedes_only_matching_final_failure_without_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);event=self.event();name=event['presentation_files_zh'][0]
            mirror.save(root/'state/events.json',{event['event_id']:{'event':event}})
            relative=mirror.pdf_failure_relative(event,name)
            self.assertTrue(mirror.final_failure(root,relative,{'event':event},'prior collision error'))
            failed=root/'data-cache'/(relative+'.meta.json');old=failed.read_bytes()
            mirror.save(mirror.pdf_state_path(root,event,name),{'status':'pending','error':'FINAL_FAILURE_COLLISION'})
            fake,helper=self.mirror_fixture(root,event)
            with patch.object(mirror,'helper',side_effect=helper):
                report=self.collect_mirror(root,dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI),fake)
                again=self.collect_mirror(root,dt.datetime(2026,11,2,8,40,tzinfo=m.TAIPEI),fake)
            markers=list((root/'data-cache').rglob('*.superseded.json'));self.assertEqual(len(markers),1)
            marker=mirror.load_state(markers[0]);self.assertEqual(marker['status'],'superseded')
            self.assertEqual(marker['supersedes']['sha256'],mirror.digest(old))
            original=root/'data-cache'/marker['resolved_by']['relative_path']
            self.assertEqual(mirror.digest(original.read_bytes()),marker['resolved_by']['sha256'])
            self.assertIn(str(markers[0].relative_to(root/'data-cache')),report['new_files'])
            self.assertEqual(failed.read_bytes(),old);self.assertEqual(again['new_files'],[])
            self.assertEqual(mirror.supersede_failure(root,relative,{**event,'event_id':'other'},str(original.relative_to(root/'data-cache')),original.read_bytes()),str(markers[0].relative_to(root/'data-cache')))


    def test_late_start_only_formal_episode_mirrors_topics_with_optional_audience_gap(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);source=root/'formal.json';content=root/'content'
            originals={'episode-registry.json':{'active_episode':'ep68'},
                       'ep68/editorial-intake.late-start.json':{'phase':'late_start','topic':{'stock_id':'9999'}}}
            rows=[]
            for name,value in originals.items():
                raw=json.dumps(value).encode()
                rows.append({'path':name,'base64':base64.b64encode(raw).decode(),'bytes':len(raw),'sha256':mirror.digest(raw)})
            mirror.save(source,{'schema':'drive-formal-snapshot/v1','at_utc':'2026-11-02T00:00:00+00:00',
                                'identity':{'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'},
                                'episode':'ep68','active_episode':'ep68','files':rows})
            receipt=mirror.materialize_snapshot(source,content,'ep68')
            self.assertFalse(receipt['gaps'][0]['blocking'])
            mirror.verify_snapshot_root(content,'ep68')
            fake,helper=self.mirror_fixture(root,{**self.event('2026-11-02'),'stock_id':'9999'})
            with patch.object(mirror,'helper',side_effect=helper):
                report=self.collect_mirror(root,dt.datetime(2026,11,2,18,10,tzinfo=m.TAIPEI),fake,
                                           content_root=content,expect_episode='ep68')
            self.assertEqual(report['company_ids'],['2330','9999']);self.assertEqual(fake.pdf_calls,1)
            gap=next(g for g in report['gaps'] if g['error']=='EPISODE_INPUT_MISSING')
            self.assertEqual(gap['path'],'ep68/audience-brief.json');self.assertFalse(gap['blocking'])
            universe=mirror.load_state(root/'data-cache'/report['universe_sources'][0])
            self.assertIn('9999',universe['company_ids'])
            self.assertTrue(any(row.get('path')=='podcast/ep68/editorial-intake.late-start.json' and row.get('intake_phase')=='late_start' for row in universe['sources']))
            self.assertEqual(receipt['intake'],{'path':'ep68/editorial-intake.late-start.json','phase':'late_start'})
            self.assertTrue(any(row.get('path')=='ep68/audience-brief.json' and row.get('blocking') is False for row in universe['sources']))


    def intake_snapshot(self, path, episode, intakes):
        originals={'episode-registry.json':{'active_episode':episode},**{episode+'/'+name:value for name,value in intakes.items()}}
        rows=[]
        for name,value in originals.items():
            raw=json.dumps(value).encode()
            rows.append({'path':name,'base64':base64.b64encode(raw).decode(),'bytes':len(raw),'sha256':mirror.digest(raw)})
        snapshot={'schema':'drive-formal-snapshot/v1','at_utc':'2026-12-04T07:55:03+00:00',
                  'identity':{'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'},
                  'episode':episode,'active_episode':episode,'files':rows}
        if path:mirror.save(path,snapshot)
        return snapshot

    def test_intake_order_canonical_late_start_preclose_and_phase_must_match_name(self):
        pre={'phase':'preclose','candidate_union':[{'stock_id':'9999'}]}
        late={'phase':'late_start','candidate_union':[{'stock_id':'8888'}]}
        delta={'phase':'postclose_delta','required_rechecks':[{'stock_id':'7777'}]}
        cases=[({'editorial-intake.json':{},'editorial-intake.late-start.json':late,'editorial-intake.preclose.json':pre},'ep78/editorial-intake.json'),
               ({'editorial-intake.late-start.json':late,'editorial-intake.preclose.json':pre},'ep78/editorial-intake.late-start.json'),
               ({'editorial-intake.preclose.json':pre,'editorial-intake.postclose-delta.json':delta},'ep78/editorial-intake.preclose.json')]
        for intakes,chosen in cases:
            with self.subTest(chosen=chosen,names=sorted(intakes)):
                blobs=mirror.snapshot_inputs(self.intake_snapshot(None,'ep78',intakes),'ep78')
                self.assertEqual(sorted(blobs),sorted(['episode-registry.json',chosen]))
        # postclose-delta alone is a delta against preclose, never a substitute candidate base.
        with self.assertRaisesRegex(ValueError,'^EPISODE_INPUT_MISSING: NO_INTAKE: tried ep78/editorial-intake.json, ep78/editorial-intake.late-start.json, ep78/editorial-intake.preclose.json$'):
            mirror.snapshot_inputs(self.intake_snapshot(None,'ep78',{'editorial-intake.postclose-delta.json':delta}),'ep78')
        # A file never stands in for another phase: late-start or post-close bytes under the preclose name, and the reverse.
        for name,value in (('editorial-intake.preclose.json',{**pre,'phase':'late_start'}),
                           ('editorial-intake.preclose.json',{**pre,'phase':'postclose_delta'}),
                           ('editorial-intake.preclose.json',{'candidate_union':[{'stock_id':'9999'}]}),
                           ('editorial-intake.late-start.json',{**late,'phase':'preclose'})):
            with self.subTest(name=name,phase=value.get('phase')):
                with self.assertRaisesRegex(ValueError,'^INTAKE_PHASE_MISMATCH: '+name.replace('.','\\.')):
                    mirror.snapshot_inputs(self.intake_snapshot(None,'ep78',{name:value}),'ep78')
                with tempfile.TemporaryDirectory() as d:
                    content=Path(d)/'podcast';(content/'ep78').mkdir(parents=True)
                    mirror.save(content/'episode-registry.json',{'active_episode':'ep78'})
                    mirror.save(content/'ep78'/name,value)
                    inputs,sources,gaps=mirror.episode_inputs(content,'ep78')
                    self.assertTrue(any(g['blocking'] and g['reason'].startswith('INTAKE_PHASE_MISMATCH') for g in gaps))
                    self.assertNotIn(str(content/'ep78'/name),sources)

    def test_preclose_only_formal_episode_turns_monday_gap_universe_into_valid_original(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);source=root/'05-snapshot.json';content=root/'content/podcast'
            self.intake_snapshot(source,'ep78',{'editorial-intake.preclose.json':
                {'phase':'preclose','candidate_union':[{'stock_id':'9999'}],'tracking_universe':[{'stock_id':'2330'}]}})
            receipt=mirror.materialize_snapshot(source,content,'ep78')
            self.assertEqual(receipt['intake'],{'path':'ep78/editorial-intake.preclose.json','phase':'preclose'})
            self.assertTrue(any(g['path']=='ep78/audience-brief.json' and not g['blocking'] for g in receipt['gaps']))
            mirror.verify_snapshot_root(content,'ep78')
            fake,helper=self.mirror_fixture(root)
            now=dt.datetime(2026,12,7,8,10,tzinfo=m.TAIPEI)
            stale={'source':'P3 active episode input','error':'EPISODE_INPUT_STALE','blocking':True,'reason':'EPISODE_INPUT_MISSING: fixture'}
            with patch.object(mirror,'helper',side_effect=helper):
                before=self.collect_mirror(root,now,fake,episode_gap=stale)
                after=self.collect_mirror(root,now.replace(minute=40),fake,content_root=content,expect_episode='ep78')
            self.assertEqual(before['valid_originals'],[])
            self.assertFalse(any(g.get('blocking',True) for g in after['gaps'] if g.get('error') in ('EPISODE_INPUT_MISSING','EPISODE_INPUT_STALE')))
            self.assertEqual(after['company_ids'],['2330','9999'])
            universe_file=after['universe_sources'][0]
            self.assertTrue(universe_file.startswith('mops/2026-12-07/universe'));self.assertIn(universe_file,after['valid_originals'])
            universe=mirror.load_state(root/'data-cache'/universe_file)
            self.assertNotIn('status',universe)
            self.assertIn({'source':'P3 active episode input','path':'podcast/ep78/editorial-intake.preclose.json','intake_phase':'preclose'},universe['sources'])

    def feed_fixture(self, root, episode, day, captured=None):
        kind='wed' if dt.date.fromisoformat(day).weekday()==2 else 'fri'
        run=root/(day+'-'+kind)/'20260101T000000Z';run.mkdir(parents=True)
        source=self.make_snapshot(run/'extracted',episode)
        snapshot=mirror.load_state(source);snapshot['at_utc']=captured or day+'T19:00:00+08:00'
        snapshot['files']=[row for row in snapshot['files'] if not row['path'].endswith('audience-brief.json')]
        intake=next(row for row in snapshot['files'] if row['path'].endswith('editorial-intake.json'))
        raw=json.dumps({'stock_id':'9999' if episode=='ep68' else '8888'}).encode()
        intake.update(base64=base64.b64encode(raw).decode(),bytes=len(raw),sha256=mirror.digest(raw))
        mirror.save(source,snapshot)
        packet={'episode':episode,'air_date':day,'slot':kind}
        packet_file=run/'packet/session-packet.json';mirror.save(packet_file,packet);raw=packet_file.read_bytes()
        manifest=run/'packet/upload-manifest.json'
        mirror.save(manifest,{'episode':episode,'dryrun':False,'files':[{'local_path':str(packet_file),
                    'bytes':len(raw),'sha256':mirror.digest(raw),'publish_last':True}]})
        ready=run/'ready.json';mirror.save(ready,{'status':'READY','episode':episode,'captured_at':snapshot['at_utc'],'formal_snapshot':str(source),
                   'formal_snapshot_sha256':mirror.digest(source.read_bytes()),'manifest':str(manifest),
                   'manifest_sha256':mirror.digest(manifest.read_bytes())})
        return ready

    def test_feed_snapshot_freshness_mismatch_and_rollover_without_unit_episode_pin(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);feed=root/'feed';cache=root/'content-cache'
            self.feed_fixture(feed,'ep68','2026-10-30')
            first=mirror.refresh_feed_content(feed,cache,dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI))
            self.assertEqual(first['episode'],'ep68')
            with self.assertRaisesRegex(ValueError,'LATEST_FEED_SLOT_STALE'):
                mirror.refresh_feed_content(feed,cache,dt.datetime(2026,11,4,15,40,tzinfo=m.TAIPEI))
            new_ready=self.feed_fixture(feed,'ep69','2026-11-04',captured='2026-11-04T15:40:00+08:00')
            second=mirror.refresh_feed_content(feed,cache,dt.datetime(2026,11,4,16,10,tzinfo=m.TAIPEI))
            self.assertEqual(second['episode'],'ep69');self.assertNotEqual(first['content_root'],second['content_root'])
            self.assertTrue((second['content_root']/'ep69/editorial-intake.json').is_file())
            changed=mirror.load_state(new_ready);changed['episode']='ep68';mirror.save(new_ready,changed)
            with self.assertRaisesRegex(ValueError,'FEED_EPISODE_MISMATCH'):
                mirror.refresh_feed_content(feed,cache,dt.datetime(2026,11,4,16,10,tzinfo=m.TAIPEI))

    def test_stale_episode_keeps_t86_and_tracking_but_gap_only_universe_never_wakes(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);fake,helper=self.mirror_fixture(root)
            gap={'source':'P3 active episode input','error':'EPISODE_INPUT_STALE','blocking':True,'reason':'fixture stale'}
            with patch.object(mirror,'helper',side_effect=helper):
                report=self.collect_mirror(root,dt.datetime(2026,10,30,18,10,tzinfo=m.TAIPEI),fake,episode_gap=gap)
            self.assertEqual(fake.t86_calls,1);self.assertEqual(report['company_ids'],['2330'])
            state=mirror.pending_uploads(root)
            for name,row in state['pending'].items():
                if 'universe' in name:self.assertFalse(row['valid_original'])
            self.assertFalse(any('universe' in name for name in report['valid_originals']))
            for name,row in list(state['pending'].items()):
                if name.startswith('twse/'):state['done'][name]=state['pending'].pop(name)
            mirror.save(root/'state/uploads.json',state)
            batch=root/'batches/gap-only';batch.mkdir(parents=True)
            def launch(*args,**kwargs):
                files=mirror.load_state(batch/'manifest.json')['files']
                self.assertTrue(files);self.assertFalse(any(row['valid_original'] for row in files))
                mirror.save(batch/'upload-receipt.json',{'status':'DONE','files':[
                    {**row,'readback_sha256':row['sha256'],'mime_type':row['mime'],'file_id':'id','parent_id':'parent'} for row in files]})
                return subprocess.CompletedProcess(args,0)
            with patch('subprocess.run',side_effect=launch),patch.dict(self.paths,coordination=root/'coordination'):
                mirror.upload(root,batch)
            self.assertFalse((root/'coordination').exists())

    def test_different_event_final_failure_collision_then_success_has_stable_supersession(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);event=self.event();name=event['presentation_files_zh'][0]
            mirror.save(root/'state/events.json',{event['event_id']:{'event':event}})
            relative=mirror.pdf_failure_relative(event,name)
            self.assertTrue(mirror.final_failure(root,relative,{'event':{**event,'event_id':'occupied-other-event'}},'prior failure'))
            failed=root/'data-cache'/(relative+'.meta.json');before=failed.read_bytes()
            mirror.save(mirror.pdf_state_path(root,event,name),{'status':'final_failure','error':'FINAL_FAILURE_COLLISION'})
            fake,helper=self.mirror_fixture(root,event)
            with patch.object(mirror,'helper',side_effect=helper):
                self.collect_mirror(root,dt.datetime(2026,11,2,8,10,tzinfo=m.TAIPEI),fake)
            marker=mirror.load_state(failed.with_name(failed.name+'.superseded.json'))
            self.assertEqual(marker['status'],'superseded');self.assertEqual(failed.read_bytes(),before)
            self.assertEqual(marker['supersedes']['sha256'],mirror.digest(before))
            raw=(root/'data-cache'/marker['resolved_by']['relative_path']).read_bytes()
            self.assertEqual(marker['resolved_by']['sha256'],mirror.digest(raw));self.assertEqual(fake.pdf_calls,1)

    def test_feed_latest_uses_capture_time_and_audits_ignored_candidates(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);feed=root/'feed';content=root/'content'
            ready=self.feed_fixture(feed,'ep69','2026-11-04',captured='2026-11-04T15:40:00+08:00')
            # Lexically later directory holds an older capture; it must not win.
            older=self.feed_fixture(feed,'ep68','2026-11-06',captured='2026-10-30T19:00:00+08:00')
            broken=feed/'2026-11-11-wed/zzz/ready.json';mirror.save(broken,{'captured_at':'invalid'})
            result=mirror.refresh_feed_content(feed,content,dt.datetime(2026,11,4,16,10,tzinfo=m.TAIPEI))
            self.assertEqual(result['episode'],'ep69');self.assertEqual(result['ready'],str(ready))
            self.assertTrue(any(row['ready']==str(older) and row['reason']=='OLDER_CAPTURED_AT' for row in result['ignored_candidates']))
            self.assertTrue(any(row['ready']==str(broken) and 'INVALID_READY_CAPTURED_AT' in row['reason'] for row in result['ignored_candidates']))
            audit={}
            with self.assertRaisesRegex(ValueError,'LATEST_FEED_SNAPSHOT_MISSING'):
                mirror.refresh_feed_content(feed/'2026-11-11-wed',content,dt.datetime(2026,11,4,16,10,tzinfo=m.TAIPEI),audit)
            self.assertIn('ignored_candidates',audit)

    def test_invalid_universe_json_is_not_a_valid_original_and_scan_does_not_crash(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);file=root/'data-cache/mops/2026-11-02/universe.json';file.parent.mkdir(parents=True)
            for raw in (b'not json',b'[]',b'null'):
                file.write_bytes(raw)
                state=mirror.pending_uploads(root)
                self.assertFalse(state['pending']['mops/2026-11-02/universe.json']['valid_original'])


class FormalSnapshotIdentity(unittest.TestCase):
    """JP-16 case table A-I plus host/root rejects: 12/4 fri-1 shape read at the 12/7 08:10 slot."""
    HOST='a'*64
    VM={'instance/name':'jcv-dev','instance/id':'6713727124463636319','project/project-id':'jcv-dev-joyce-20260605'}
    MAC_C362={'kind':'mac-local/v1','host_uuid_sha256':HOST,'root':'/Users/chenkuichen/app/jcv-podcast/podcast'}
    MAC_B97={'kind':'mac-local/v1','host_uuid_sha256':HOST,'volume_uuid_sha256':'b'*64,
             'root':'/Volumes/JCV-Projects/runtime/jcv-podcast/podcast'}
    STRANGER={'instance/name':'other-vm','project/project-id':'other-project'}
    NOW=dt.datetime(2026,12,7,8,10,4,tzinfo=m.TAIPEI)
    FRI1='2026-12-04T07:55:03.004430+00:00'
    WED='2026-12-02T07:55:00+00:00'
    OLD_WED=dict(run_dir='2026-12-02-wed',run_id='20261202T073500000000Z',captured=WED,episode='ep77',air='2026-12-02',slot='wed')

    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup);self.base=Path(temp.name)
        host=patch.object(mirror,'local_host_uuid_sha256',return_value=self.HOST);host.start();self.addCleanup(host.stop)
        deny=patch('urllib.request.urlopen',side_effect=AssertionError('TEST_NETWORK_FORBIDDEN'));deny.start();self.addCleanup(deny.stop)

    def build(self, *, identity, run_dir='2026-12-04-fri-1', run_id='20261204T073502692522Z', captured=FRI1,
              episode='ep78', snap_episode=None, air='2026-12-04', slot='fri', feed_number=1, corrupt_raw=False,
              intake=('editorial-intake.json',{'synthetic':True})):
        run=self.base/'runs'/run_dir/run_id;run.mkdir(parents=True)
        rows=[]
        for name,value in (('episode-registry.json',{'active_episode':episode}),(episode+'/'+intake[0],intake[1])):
            raw=json.dumps(value).encode()
            rows.append({'path':name,'bytes':len(raw),'sha256':'0'*64 if corrupt_raw else mirror.digest(raw),
                         'base64':base64.b64encode(raw).decode()})
        se=snap_episode or episode
        snap_raw=json.dumps({'schema':'drive-formal-snapshot/v1','at_utc':captured,'identity':identity,
                             'active_episode':se,'episode':se,'files':rows}).encode()
        (run/'05-snapshot.json').write_bytes(snap_raw)
        packet=json.dumps({'episode':episode,'air_date':air,'slot':slot,'feed_number':feed_number}).encode()
        (run/'06-packet').mkdir();(run/'06-packet/session-packet.json').write_bytes(packet)
        man_raw=json.dumps({'episode':episode,'dryrun':False,'files':[{'publish_last':True,
            'local_path':str(run/'06-packet/session-packet.json'),'bytes':len(packet),'sha256':mirror.digest(packet)}]}).encode()
        (run/'06-packet/upload-manifest.json').write_bytes(man_raw)
        ready={'status':'READY_PARTIAL','episode':episode,'feed_number':feed_number,'captured_at':captured,
               'formal_snapshot':str(run/'05-snapshot.json'),'formal_snapshot_sha256':mirror.digest(snap_raw),
               'manifest':str(run/'06-packet/upload-manifest.json'),'manifest_sha256':mirror.digest(man_raw)}
        (run/'ready.json').write_text(json.dumps(ready))
        return ready

    def refresh(self, audit=None):
        return mirror.refresh_feed_content(self.base/'runs',self.base/'content',self.NOW,{} if audit is None else audit)

    def assert_accepted_fri1(self, result):
        self.assertEqual(result['episode'],'ep78');self.assertEqual(result['feed_freshness'],'FIRST_FEED_RETAINED')
        self.assertEqual(Path(result['ready']).parent.parent.name,'2026-12-04-fri-1')
        self.assertTrue((result['content_root']/'ep78/editorial-intake.json').is_file())

    def assert_rejected(self, pattern, audit=None):
        with self.assertRaisesRegex(ValueError,pattern) as caught:self.refresh(audit)
        self.assertNotIn('CURRENT_FORMAL_EPISODE_SNAPSHOT_REQUIRED',str(caught.exception))
        return str(caught.exception)

    def test_A_mac_c362_identity_fri1_accepted(self):
        self.build(identity=self.MAC_C362);self.assert_accepted_fri1(self.refresh())
    def test_B_mac_b97_identity_fri1_accepted(self):
        self.build(identity=self.MAC_B97);self.assert_accepted_fri1(self.refresh())
    def test_C_vm_identity_fri1_still_accepted(self):
        self.build(identity=self.VM);self.assert_accepted_fri1(self.refresh())
    def test_D_vm_snapshot_episode_mismatch(self):
        self.build(identity=self.VM,snap_episode='ep77');self.assert_rejected('^FORMAL_SNAPSHOT_EPISODE_MISMATCH$')
    def test_E_stranger_identity_untrusted(self):
        self.build(identity=self.STRANGER)
        self.assertEqual(self.assert_rejected('^FORMAL_SNAPSHOT_IDENTITY_UNTRUSTED'),'FORMAL_SNAPSHOT_IDENTITY_UNTRUSTED: VM_IDENTITY_MISMATCH')
    def test_F1_vm_only_old_wed_is_slot_stale(self):
        self.build(identity=self.VM,**self.OLD_WED);self.assert_rejected('^LATEST_FEED_SLOT_STALE: 2026-12-04\\(Fri\\) 18:40')
    def test_F2_mac_only_old_wed_is_slot_stale_not_accepted(self):
        self.build(identity=self.MAC_C362,**self.OLD_WED);self.assert_rejected('^LATEST_FEED_SLOT_STALE: 2026-12-04\\(Fri\\) 18:40')
    def test_G_vm_raw_sha_mismatch(self):
        self.build(identity=self.VM,corrupt_raw=True);self.assert_rejected('^SNAPSHOT_RAW_BINDING_MISMATCH$')
    def test_H_preexisting_receipt_episode_mismatch_has_own_code(self):
        ready=self.build(identity=self.VM)
        root=self.base/'content'/ready['formal_snapshot_sha256']/'podcast';root.mkdir(parents=True)
        (root/'snapshot-source.json').write_text(json.dumps({'schema':'mirror-content-snapshot/v1','episode':'ep77'}))
        self.assert_rejected('^CONTENT_SNAPSHOT_RECEIPT_MISMATCH$')
    def test_J_fri1_preclose_only_mac_retained_first_accepted_and_labelled(self):
        # The real 12/4 fri-1 snapshot carries only editorial-intake.preclose.json (+ preclose sources).
        self.build(identity=self.MAC_C362,intake=('editorial-intake.preclose.json',{'phase':'preclose','candidate_union':[{'stock_id':'9999'}]}))
        result=self.refresh();self.assertEqual(result['feed_freshness'],'FIRST_FEED_RETAINED')
        self.assertTrue((result['content_root']/'ep78/editorial-intake.preclose.json').is_file())
        receipt=mirror.load_state(result['content_root']/'snapshot-source.json')
        self.assertEqual(receipt['intake'],{'path':'ep78/editorial-intake.preclose.json','phase':'preclose'})
    def test_J2_fri1_postclose_delta_only_still_missing(self):
        self.build(identity=self.MAC_C362,intake=('editorial-intake.postclose-delta.json',{'phase':'postclose_delta'}))
        self.assert_rejected('^EPISODE_INPUT_MISSING: NO_INTAKE')
    def test_I_old_wed_vm_plus_newer_fri1_mac_selects_and_accepts_fri1(self):
        self.build(identity=self.VM,**self.OLD_WED);self.build(identity=self.MAC_C362)
        audit={};result=self.refresh(audit);self.assert_accepted_fri1(result)
        self.assertTrue(any(row['reason']=='OLDER_CAPTURED_AT' and '2026-12-02-wed' in row['ready'] for row in audit['ignored_candidates']))
    def test_J_unknown_mac_host_hash_rejected(self):
        self.build(identity={**self.MAC_C362,'host_uuid_sha256':'c'*64})
        self.assertEqual(self.assert_rejected('^FORMAL_SNAPSHOT_IDENTITY_UNTRUSTED'),'FORMAL_SNAPSHOT_IDENTITY_UNTRUSTED: MAC_HOST_MISMATCH')
    def test_K_mac_root_outside_allowlist_rejected(self):
        for root in ('/Users/other/app/jcv-podcast/podcast','/Users/chenkuichen/app/jcv-podcast/podcast/','/Volumes/JCV-Projects/app/jcv-podcast/podcast'):
            with self.subTest(root=root):
                self.base=Path(tempfile.mkdtemp(dir=self.base));self.build(identity={**self.MAC_C362,'root':root})
                self.assertEqual(self.assert_rejected('^FORMAL_SNAPSHOT_IDENTITY_UNTRUSTED'),'FORMAL_SNAPSHOT_IDENTITY_UNTRUSTED: MAC_ROOT_NOT_ALLOWED')

    def test_identity_shape_edges(self):
        cases={'IDENTITY_NOT_OBJECT':None,'IDENTITY_KIND_UNKNOWN':{**self.MAC_C362,'kind':'mac-local/v2'},
               'MAC_HOST_FORMAT':{**self.MAC_C362,'host_uuid_sha256':'A'*64},
               'MAC_VOLUME_FORMAT':{**self.MAC_C362,'volume_uuid_sha256':'xyz'},
               'MAC_VOLUME_REQUIRED':{k:v for k,v in self.MAC_B97.items() if k!='volume_uuid_sha256'},
               'VM_IDENTITY_MISMATCH':{k:v for k,v in self.VM.items() if k!='project/project-id'}}
        for reason,identity in cases.items():
            with self.subTest(reason=reason):self.assertEqual(mirror.formal_identity_problem(identity),reason)
        self.assertEqual(mirror.formal_identity_problem({**self.VM,'kind':None}),'IDENTITY_KIND_UNKNOWN')
        self.assertIsNone(mirror.formal_identity_problem({**self.MAC_C362,'volume_uuid_sha256':'d'*64}))
        with patch.object(mirror,'local_host_uuid_sha256',return_value=None):
            self.assertEqual(mirror.formal_identity_problem(self.MAC_C362),'MAC_HOST_UNVERIFIABLE')
            self.assertIsNone(mirror.formal_identity_problem(self.VM))
        with self.assertRaisesRegex(ValueError,'^FORMAL_SNAPSHOT_SCHEMA_UNSUPPORTED$'):
            mirror.snapshot_inputs({'schema':'other','identity':self.VM,'episode':'ep78','active_episode':'ep78'},'ep78')

    def test_local_host_hash_matches_producer_algorithm(self):
        local=LOCAL_HOST_UUID_SHA256;value='12345678-9ABC-DEF0-1234-56789ABCDEF0'
        ioreg='+-o J316sAP  <class IOPlatformExpertDevice>\n    "IOPlatformUUID" = "'+value+'"\n'
        with patch.object(mirror.platform,'system',return_value='Darwin'),patch.object(mirror.subprocess,'check_output',return_value=ioreg):
            import hashlib,uuid
            self.assertEqual(local(),hashlib.sha256(uuid.UUID(value).bytes).hexdigest())
        with patch.object(mirror.platform,'system',return_value='Linux'):self.assertIsNone(local())
        with patch.object(mirror.platform,'system',return_value='Darwin'),patch.object(mirror.subprocess,'check_output',side_effect=OSError(2,'x')):
            self.assertIsNone(local())


class UnattributedOriginalSkipTests(unittest.TestCase):
    """JP-135: official raw originals without matching sidecars must not enter pending uploads."""

    FIXED_NOW = dt.datetime(2026, 11, 2, 18, 40, tzinfo=m.TAIPEI)
    FIXED_TS = '2026-11-02T18:40:00+08:00'

    def setUp(self):
        deny = patch('urllib.request.urlopen', side_effect=AssertionError('TEST_NETWORK_FORBIDDEN'))
        deny.start()
        self.addCleanup(deny.stop)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)

    def _make_content(self, root, episode='ep78'):
        content = root / 'content' / 'podcast'
        snapshot = content.parent / 'formal-snapshot.json'
        originals = {
            'episode-registry.json': {'active_episode': episode},
            f'{episode}/audience-brief.json': {'subject': {'stock_id': '9999', 'name': '假股甲'}},
            f'{episode}/editorial-intake.json': {'phase': 'canonical'},
        }
        rows = []
        for name, value in originals.items():
            raw = json.dumps(value, ensure_ascii=False).encode()
            rows.append({'path': name, 'base64': base64.b64encode(raw).decode(),
                         'bytes': len(raw), 'sha256': mirror.digest(raw)})
        mirror.save(snapshot, {
            'schema': 'drive-formal-snapshot/v1',
            'at_utc': '2026-11-02T07:55:00+00:00',
            'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'},
            'episode': episode, 'active_episode': episode, 'files': rows,
        })
        mirror.materialize_snapshot(snapshot, content, episode)
        return content

    def _write_sidecar(self, raw_path, raw, *, sha=None, size=None, error=None, status=None, versioned=False, bad_version_sha=False):
        payload = {
            'source_endpoint': 'https://example.invalid/fixture',
            'fetched_at': self.FIXED_TS,
            'http_status': 200 if not error else 503,
            'bytes': len(raw) if size is None else size,
            'sha256': mirror.digest(raw) if sha is None else sha,
            'error': error,
        }
        if status is not None:
            payload['status'] = status
        primary = raw_path.with_name(raw_path.name + '.meta.json')
        rendered = (json.dumps(payload, ensure_ascii=False, indent=2) + '\n').encode()
        if versioned:
            tag = '0' * 64 if bad_version_sha else mirror.digest(rendered)
            target = primary.with_name(f'{primary.stem}-sha256-{tag}{primary.suffix}')
        else:
            target = primary
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(rendered)
        return target

    def test_unattributed_official_originals_skipped_and_recorded_in_gaps_until_sidecar_added(self):
        root = self.base / 'skip-official'
        cache = root / 'data-cache'
        t86_raw = b'{"stat":"OK","date":"20261102","fields":["code"],"data":[["9999"]]}'
        samples = {
            'twse/MI_INDEX-20261102.json': b'{"stat":"OK","date":"20261102","tables":[]}',
            'twse/T86-20261102.json': t86_raw,
            'twse/MI_MARGN-20261102.json': b'{"stat":"OK","date":"20261102","tables":[]}',
            'tpex/tpex_mainboard_margin_balance-20261102.json': b'[{"Date":"1151102","MarginPurchaseBalance":"100"}]',
            'mops/2026-11-02/9999-999920261102M001.pdf': b'%PDF-1.4 fixture',
            f'twse/T86-20261102-sha256-{mirror.digest(t86_raw)}.json': t86_raw,
        }
        # Seed a stale pending entry to verify eviction when sidecar is missing.
        stale_rel = 'twse/MI_INDEX-20261102.json'
        for rel, raw in samples.items():
            path = cache / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)
        mirror.save(root / 'state/uploads.json', {
            'done': {},
            'pending': {
                stale_rel: {
                    'relative_path': stale_rel,
                    'local_path': str((cache / stale_rel).resolve()),
                    'bytes': len(samples[stale_rel]),
                    'sha256': mirror.digest(samples[stale_rel]),
                    'mime': 'application/json',
                    'valid_original': True,
                }
            },
        })

        state = mirror.pending_uploads(root)
        self.assertEqual(state['pending'], {})
        gap_paths = [g['relative_path'] for g in state.get('gaps', []) if g.get('error') == 'UNATTRIBUTED_ORIGINAL']
        self.assertEqual(sorted(gap_paths), sorted(samples))
        for gap in state['gaps']:
            self.assertFalse(gap.get('valid_original'))
        # Repeat scan must not duplicate gaps.
        again = mirror.pending_uploads(root)
        self.assertEqual(again['gaps'], state['gaps'])

        batch = root / 'batches/empty-unattributed'
        batch.mkdir(parents=True)
        report = {}
        with patch('subprocess.run', side_effect=AssertionError('NO_UPLOAD_FOR_UNATTRIBUTED')):
            res = mirror.upload_with_report(root, batch, report)
        self.assertEqual(res['status'], 'NO_NEW_FILES')
        saved_report = mirror.load_state(batch / 'report.json')
        report_gap_paths = [g['relative_path'] for g in saved_report.get('gaps', []) if g.get('error') == 'UNATTRIBUTED_ORIGINAL']
        self.assertEqual(sorted(report_gap_paths), sorted(samples))

        # Bad sidecars must still keep the official original out of pending.
        bad_target = cache / 'twse/MI_INDEX-20261102.json'
        bad_raw = samples['twse/MI_INDEX-20261102.json']
        primary_meta = bad_target.with_name(bad_target.name + '.meta.json')
        bad_cases = [
            ('wrong_sha', lambda: self._write_sidecar(bad_target, bad_raw, sha='0' * 64)),
            ('wrong_bytes', lambda: self._write_sidecar(bad_target, bad_raw, size=len(bad_raw) + 1)),
            ('bool_bytes', lambda: self._write_sidecar(bad_target, bad_raw, size=True)),
            ('error_present', lambda: self._write_sidecar(bad_target, bad_raw, error='WAF')),
            ('final_failure', lambda: self._write_sidecar(bad_target, bad_raw, error='HTTP 503', status='final_failure')),
            ('broken_json', lambda: primary_meta.write_bytes(b'{broken')),
            ('json_list', lambda: primary_meta.write_bytes(b'[]')),
            ('tmp_sidecar', lambda: primary_meta.with_name(primary_meta.name + '.tmp').write_text('{}')),
            ('bad_version_sha', lambda: self._write_sidecar(bad_target, bad_raw, versioned=True, bad_version_sha=True)),
        ]
        for label, mutate in bad_cases:
            with self.subTest(bad_sidecar=label):
                for p in list(bad_target.parent.glob(bad_target.name + '.meta*')):
                    p.unlink()
                mutate()
                st = mirror.pending_uploads(root)
                self.assertNotIn('twse/MI_INDEX-20261102.json', st['pending'])
                self.assertTrue(any(
                    g.get('error') == 'UNATTRIBUTED_ORIGINAL' and g.get('relative_path') == 'twse/MI_INDEX-20261102.json'
                    for g in st.get('gaps', [])
                ))

        # Clean up bad sidecars on MI_INDEX, then supply valid primary or versioned sidecars for all.
        for p in list(bad_target.parent.glob(bad_target.name + '.meta*')):
            p.unlink()
        for rel, raw in samples.items():
            path = cache / rel
            if rel == 'twse/T86-20261102.json':
                # Valid versioned sidecar beside a prior final_failure primary must still admit the original.
                self._write_sidecar(path, raw, error='HTTP 503', status='final_failure')
                self._write_sidecar(path, raw, versioned=True)
            else:
                self._write_sidecar(path, raw)

        resolved = mirror.pending_uploads(root)
        self.assertNotIn('gaps', resolved)
        for rel in samples:
            self.assertIn(rel, resolved['pending'])
            self.assertTrue(resolved['pending'][rel]['valid_original'])

    def test_non_official_cache_categories_still_upload_without_sidecar(self):
        root = self.base / 'non-official'
        cache = root / 'data-cache'
        raw_meta = b'{"source_endpoint":"fixture","bytes":2,"sha256":"ab"}\n'
        sha_meta = mirror.digest(raw_meta)
        allowed = {
            'mops/2026-11-02/universe.json': b'{"week_start":"2026-11-02","company_ids":["9999"]}\n',
            'weekly/2026-11-02/through-2026-11-02.json': b'{"weekly_estimated_top10":{}}\n',
            'weekly/2026-11-02/through-2026-11-02.md': '# weekly fixture\n'.encode(),
            'twse/MI_INDEX-20261102.json.meta.json': raw_meta,
            f'twse/MI_INDEX-20261102.json.meta-sha256-{sha_meta}.json': raw_meta,
            'twse/MI_MARGN-20261102.json.deadline.meta.json': raw_meta,
            'twse/MI_INDEX-20261102.json.meta.json.superseded.json': b'{"status":"superseded"}\n',
        }
        for rel, raw in allowed.items():
            path = cache / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)
        state = mirror.pending_uploads(root)
        self.assertEqual(sorted(state['pending']), sorted(allowed))
        self.assertEqual(state.get('gaps', []), [])

    def test_already_done_official_original_with_same_sha_is_untouched(self):
        root = self.base / 'already-done'
        rel = 'twse/T86-20261102.json'
        raw = b'{"stat":"OK","date":"20261102","fields":["code"],"data":[["9999"]]}'
        path = root / 'data-cache' / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
        done_row = {
            'relative_path': rel,
            'local_path': str(path.resolve()),
            'bytes': len(raw),
            'sha256': mirror.digest(raw),
            'mime': 'application/json',
            'valid_original': True,
        }
        mirror.save(root / 'state/uploads.json', {'done': {rel: done_row}, 'pending': {}})
        state = mirror.pending_uploads(root)
        self.assertEqual(state['done'][rel], done_row)
        self.assertEqual(state['pending'], {})
        self.assertNotIn('gaps', state)

    def _mirror_transport_and_helper(self, event=None):
        class FakeTransport:
            def fetch(self, url, form=None):
                if url == mirror.CALENDAR:
                    raw = b'fixture calendar'
                elif '/MI_MARGN?' in url:
                    raw = json.dumps({
                        'stat': 'OK', 'date': '20261102',
                        'tables': [{'title': '信用交易統計（SYNTHETIC）',
                                    'fields': ['項目', '今日餘額'],
                                    'data': [['融資', '100']]}],
                    }, ensure_ascii=False).encode()
                elif 'tpex_mainboard_margin_balance' in url:
                    raw = json.dumps([{'Date': '1151102', 'MarginPurchaseBalance': '100'}]).encode()
                elif '/T86?' in url:
                    raw = json.dumps({'stat': 'OK', 'date': '20261102',
                                      'fields': ['證券代號'], 'data': [['9999']]}).encode()
                elif url == mirror.MOPS:
                    raw = b'%PDF-1.4 fixture'
                else:
                    raw = b'<html>conference-list</html>'
                return raw, {
                    'source_endpoint': url,
                    'fetched_at': UnattributedOriginalSkipTests.FIXED_TS,
                    'http_status': 200,
                    'error': None,
                    'sha256': mirror.digest(raw),
                }

        def fake_helper(mode, file, arg):
            if mode == 'calendar':
                return {'is_trading_day': True}
            if mode == 'tracking':
                return [{'stock_id': '9999', 'name': '假股甲'}]
            return [event] if event and arg == 'sii' else []

        return FakeTransport(), fake_helper

    def test_collect_reports_unattributed_original_in_gaps_with_and_without_telegram_disable(self):
        import os
        event = {'event_id': 'ev-9999', 'stock_id': '9999', 'end_date': '2026-11-02',
                 'time': '17:00', 'presentation_files_zh': ['999920261102M001.pdf'], 'presentation_files_en': []}
        for disable in (False, True):
            with self.subTest(disable_alert=disable):
                root = self.base / f'collect-gap-{disable}'
                content = self._make_content(root)
                orphan_rel = 'twse/MI_INDEX-20261102.json'
                orphan = root / 'data-cache' / orphan_rel
                orphan.parent.mkdir(parents=True, exist_ok=True)
                orphan.write_bytes(b'{"stat":"OK","partial":true')
                env = {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'} if disable else {}
                fake, fake_helper = self._mirror_transport_and_helper(event)
                with patch.dict(os.environ, env, clear=False), \
                     patch.object(mirror, 'helper', side_effect=fake_helper), \
                     patch.object(mirror.market, 'timestamp', return_value=self.FIXED_TS):
                    if not disable:
                        os.environ.pop('PODCAST_DISABLE_TELEGRAM_ALERT', None)
                    report = mirror.collect(root, self.FIXED_NOW, fake,
                                            tracking=root / 'tracking.md', content_root=content,
                                            expect_episode='ep78')
                gap_paths = [g['relative_path'] for g in report['gaps'] if g.get('error') == 'UNATTRIBUTED_ORIGINAL']
                self.assertEqual(gap_paths, [orphan_rel])
                pending = mirror.load_state(root / 'state/uploads.json')['pending']
                self.assertNotIn(orphan_rel, pending)
                for expected in (
                    'twse/T86-20261102.json',
                    'twse/MI_MARGN-20261102.json',
                    'tpex/tpex_mainboard_margin_balance-20261102.json',
                    'mops/2026-11-02/9999-999920261102M001.pdf',
                ):
                    self.assertIn(expected, pending)
                    self.assertTrue(pending[expected]['valid_original'])

    class _SimulatedKill(BaseException):
        pass

    @classmethod
    def _run_with_real_write_kill(cls, fn, kill_at=None):
        import os

        counter = {'n': 0}
        real_open = Path.open
        real_replace = os.replace

        def tick():
            counter['n'] += 1
            if kill_at is not None and counter['n'] == kill_at:
                raise cls._SimulatedKill(f'kill after real write #{kill_at}')

        class _WriteCtx:
            def __init__(self, stream):
                self._stream = stream
            def __enter__(self):
                return self._stream.__enter__()
            def __exit__(self, exc_type, exc, tb):
                res = self._stream.__exit__(exc_type, exc, tb)
                if exc_type is None:
                    tick()
                return res
            def __getattr__(self, name):
                return getattr(self._stream, name)

        def hooked_open(path_self, mode='r', *args, **kwargs):
            stream = real_open(path_self, mode, *args, **kwargs)
            if any(ch in mode for ch in ('w', 'x', 'a', '+')):
                return _WriteCtx(stream)
            return stream

        def hooked_replace(src, dst, *args, **kwargs):
            res = real_replace(src, dst, *args, **kwargs)
            tick()
            return res

        with patch.object(Path, 'open', hooked_open), \
             patch.object(os, 'replace', side_effect=hooked_replace):
            res = fn()
        return res, counter['n']

    @staticmethod
    def _snapshot(root):
        cache = root / 'data-cache'
        files = {str(p.relative_to(cache)): p.read_bytes()
                 for p in sorted(cache.rglob('*')) if p.is_file()}
        uploads_path = root / 'state/uploads.json'
        uploads = None
        if uploads_path.exists():
            prefix = str(root.resolve())
            uploads = json.loads(uploads_path.read_text(encoding='utf-8').replace(prefix, '<ROOT>'))
        tmps = [str(p.relative_to(root)) for p in sorted(cache.rglob('*.tmp'))] if cache.exists() else []
        return files, uploads, tmps

    def test_kill_after_every_file_write_in_mirror_never_queues_unattributed_and_recovers(self):
        event = {'event_id': 'ev-9999', 'stock_id': '9999', 'end_date': '2026-11-02',
                 'time': '17:00', 'presentation_files_zh': ['999920261102M001.pdf'], 'presentation_files_en': []}

        def run_collect(root, content):
            fake, fake_helper = self._mirror_transport_and_helper(event)
            with patch.object(mirror, 'helper', side_effect=fake_helper), \
                 patch.object(mirror.market, 'timestamp', return_value=self.FIXED_TS):
                return mirror.collect(root, self.FIXED_NOW, fake,
                                      tracking=root / 'tracking.md', content_root=content,
                                      expect_episode='ep78')

        baseline_root = self.base / 'kill-baseline'
        baseline_content = self._make_content(baseline_root)
        run_collect(baseline_root, baseline_content)
        base_files, base_uploads, base_tmps = self._snapshot(baseline_root)
        self.assertEqual(base_tmps, [])
        self.assertNotIn('gaps', base_uploads)

        probe_root = self.base / 'kill-probe'
        probe_content = self._make_content(probe_root)
        _, total_writes = self._run_with_real_write_kill(lambda: run_collect(probe_root, probe_content))
        self.assertGreaterEqual(total_writes, 20)

        for kill_at in range(1, total_writes + 1):
            with self.subTest(kill_at=kill_at):
                cut_root = self.base / f'kill-cut-{kill_at}'
                cut_content = self._make_content(cut_root)
                with self.assertRaises(self._SimulatedKill):
                    self._run_with_real_write_kill(lambda: run_collect(cut_root, cut_content), kill_at=kill_at)
                mid = mirror.pending_uploads(cut_root)
                mid_gaps = {g['relative_path'] for g in mid.get('gaps', []) if g.get('error') == 'UNATTRIBUTED_ORIGINAL'}
                cache = cut_root / 'data-cache'
                if cache.exists():
                    for file in sorted(cache.rglob('*')):
                        if not file.is_file() or file.name.endswith('.tmp'):
                            continue
                        rel = str(file.relative_to(cache))
                        if not mirror.requires_sidecar(rel):
                            continue
                        raw = file.read_bytes()
                        if mirror.has_matching_sidecar(file, raw, mirror.digest(raw)):
                            self.assertIn(rel, mid['pending'])
                            self.assertNotIn(rel, mid_gaps)
                        else:
                            self.assertNotIn(rel, mid['pending'])
                            self.assertIn(rel, mid_gaps)
                resumed = run_collect(cut_root, cut_content)
                self.assertEqual([g for g in resumed['gaps'] if g.get('error') == 'UNATTRIBUTED_ORIGINAL'], [])
                got_files, got_uploads, got_tmps = self._snapshot(cut_root)
                self.assertEqual(got_tmps, [])
                self.assertEqual(sorted(got_files), sorted(base_files))
                for rel in base_files:
                    self.assertEqual(got_files[rel], base_files[rel], f'byte mismatch at {rel} after kill #{kill_at}')
                self.assertEqual(got_uploads, base_uploads)

    def test_t86_kill_between_mark_and_retry_never_reverts_to_pending_on_503(self):
        import os
        root = self.base / 't86-mark-then-retry-kill'
        content = self._make_content(root)
        fake, fake_helper = self._mirror_transport_and_helper()
        real_replace = os.replace

        def kill_before_retry_replace(src, dst, *args, **kwargs):
            if Path(dst).name == 'T86-2026-11-02-pending.json':
                raise self._SimulatedKill('killed between mark and retry replace')
            return real_replace(src, dst, *args, **kwargs)

        with patch.object(os, 'replace', side_effect=kill_before_retry_replace), \
             patch.object(mirror, 'helper', side_effect=fake_helper), \
             patch.object(mirror.market, 'timestamp', return_value=self.FIXED_TS):
            with self.assertRaises(self._SimulatedKill):
                mirror.collect(root, self.FIXED_NOW, fake,
                               tracking=root / 'tracking.md', content_root=content,
                               expect_episode='ep78')

        self.assertEqual(mirror.load_state(root / 'state/T86-2026-11-02.json')['status'], 'success')
        self.assertTrue((root / 'state/T86-2026-11-02-pending.json.tmp').is_file())

        t86_calls = 0
        orig_fetch = fake.fetch

        def fetch_503_t86(url, form=None):
            nonlocal t86_calls
            if '/T86?' in url:
                t86_calls += 1
                return b'unavailable', {'source_endpoint': url, 'fetched_at': '2026-11-02T19:10:00+08:00',
                                        'http_status': 503, 'error': 'HTTP 503'}
            return orig_fetch(url, form)

        fake.fetch = fetch_503_t86
        with patch.object(mirror, 'helper', side_effect=fake_helper), \
             patch.object(mirror.market, 'timestamp', return_value='2026-11-02T19:10:00+08:00'):
            report = mirror.collect(root, dt.datetime(2026, 11, 2, 19, 10, tzinfo=m.TAIPEI), fake,
                                    tracking=root / 'tracking.md', content_root=content,
                                    expect_episode='ep78')

        self.assertEqual(t86_calls, 0)
        self.assertFalse((root / 'state/T86-2026-11-02-pending.json').exists())
        self.assertEqual([g for g in report['gaps'] if g.get('source') == 'T86'], [])
        pending = mirror.load_state(root / 'state/uploads.json')['pending']
        self.assertIn('twse/T86-20261102.json', pending)
        self.assertTrue(pending['twse/T86-20261102.json']['valid_original'])

    def test_has_matching_sidecar_matches_twse_fetch_v112_collect(self):
        v112 = load('twse_v112_parity', ROOT / 'podcast/app-tools/twse-fetch/twse-fetch-v1.1.2.py')
        day = '2026-11-02'
        t86_url = dict((n, u) for n, u, _f in v112.source_specs(day))['T86']
        raw = json.dumps({'stat': 'OK', 'date': '20261102',
                          'fields': ['證券代號'], 'data': [['9999']]}).encode()
        sha = mirror.digest(raw)

        class FailTransport:
            def fetch(self, *args, **kwargs):
                raise AssertionError('NO_NETWORK_IN_PARITY_TEST')

        def write_meta(path, payload):
            rendered = (json.dumps(payload, ensure_ascii=False, indent=2) + '\n').encode()
            path.write_bytes(rendered)
            return rendered

        def good_payload():
            return {'source_endpoint': t86_url, 'fetched_at': self.FIXED_TS,
                    'http_status': 200, 'bytes': len(raw), 'sha256': sha, 'error': None}

        def write_versioned(raw_path, payload_or_bytes, bad_name_sha=False):
            primary = raw_path.with_name(raw_path.name + '.meta.json')
            rendered = payload_or_bytes if isinstance(payload_or_bytes, bytes) else (
                json.dumps(payload_or_bytes, ensure_ascii=False, indent=2) + '\n').encode()
            tag = '0' * 64 if bad_name_sha else mirror.digest(rendered)
            primary.with_name(f'{primary.stem}-sha256-{tag}{primary.suffix}').write_bytes(rendered)

        cases = [
            ('good_primary', True, lambda p: write_meta(p.with_name(p.name + '.meta.json'), good_payload())),
            ('missing_sidecar', False, lambda p: None),
            ('only_bad_json', False, lambda p: p.with_name(p.name + '.meta.json').write_bytes(b'{broken')),
            ('only_non_dict', False, lambda p: p.with_name(p.name + '.meta.json').write_bytes(b'[]')),
            ('only_bad_version_sha', False, lambda p: write_versioned(p, good_payload(), bad_name_sha=True)),
            ('good_primary_plus_bad_version_json', False, lambda p: (
                write_meta(p.with_name(p.name + '.meta.json'), good_payload()),
                write_versioned(p, b'{broken'))),
            ('good_primary_plus_bad_version_non_dict', False, lambda p: (
                write_meta(p.with_name(p.name + '.meta.json'), good_payload()),
                write_versioned(p, b'[]'))),
            ('good_primary_plus_bad_version_sha', False, lambda p: (
                write_meta(p.with_name(p.name + '.meta.json'), good_payload()),
                write_versioned(p, good_payload(), bad_name_sha=True))),
            ('bad_primary_plus_good_version', False, lambda p: (
                p.with_name(p.name + '.meta.json').write_bytes(b'{broken'),
                write_versioned(p, good_payload()))),
            ('wrong_sha', False, lambda p: write_meta(p.with_name(p.name + '.meta.json'), {**good_payload(), 'sha256': '0' * 64})),
            ('wrong_bytes', False, lambda p: write_meta(p.with_name(p.name + '.meta.json'), {**good_payload(), 'bytes': len(raw) + 1})),
            ('bool_bytes', False, lambda p: write_meta(p.with_name(p.name + '.meta.json'), {**good_payload(), 'bytes': True})),
            ('has_error', False, lambda p: write_meta(p.with_name(p.name + '.meta.json'), {**good_payload(), 'error': 'WAF'})),
            ('good_primary_plus_good_version', True, lambda p: (
                write_meta(p.with_name(p.name + '.meta.json'), good_payload()),
                write_versioned(p, {**good_payload(), 'fetched_at': '2026-11-02T19:00:00+08:00'}))),
            ('final_failure_primary_plus_good_version', True, lambda p: (
                write_meta(p.with_name(p.name + '.meta.json'), {**good_payload(), 'error': 'HTTP 503', 'status': 'final_failure'}),
                write_versioned(p, good_payload()))),
        ]
        for label, expected, setup in cases:
            with self.subTest(case=label):
                root = self.base / f'parity-{label}'
                twse_dir = root / 'data-cache/twse'
                twse_dir.mkdir(parents=True, exist_ok=True)
                raw_path = twse_dir / 'T86-20261102.json'
                raw_path.write_bytes(raw)
                setup(raw_path)
                got_mirror = mirror.has_matching_sidecar(raw_path, raw, sha)
                got_v112 = v112.collect(day, day, [], FailTransport(),
                                        mirror_dir=twse_dir, sources={'T86'})['days'][0]['sources']['T86']['data'] is not None
                self.assertEqual(got_mirror, got_v112)
                self.assertEqual(got_mirror, expected)
                state = mirror.pending_uploads(root)
                rel = 'twse/T86-20261102.json'
                self.assertEqual(rel in state['pending'], expected)
                gap_paths = [g['relative_path'] for g in state.get('gaps', []) if g.get('error') == 'UNATTRIBUTED_ORIGINAL']
                self.assertEqual(rel in gap_paths, not expected)


if __name__=='__main__':unittest.main()
