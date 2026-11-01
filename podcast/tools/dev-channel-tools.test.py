#!/usr/bin/env python3
"""Offline fixtures: no request escapes into the network."""
import datetime as dt
import importlib.util
import io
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
m=load('twse',ROOT/'podcast/app-tools/twse-fetch/twse-fetch-v1.0.0.py')
mirror=load('mirror',ROOT/'podcast/tools/blocked-data-mirror.py')


class Fixtures(unittest.TestCase):
    def setUp(self):
        self.deny=patch('urllib.request.urlopen',side_effect=AssertionError('TEST_NETWORK_FORBIDDEN'))
        self.deny.start();self.addCleanup(self.deny.stop)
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
            result=mirror.collect(root,dt.datetime(2026,10,23,18,10,tzinfo=m.TAIPEI),Transport(),tracking=p)
            self.assertFalse(result['calendar']['is_trading_day'])
            self.assertFalse((root/'state/T86-2026-10-23.json').exists())


if __name__=='__main__':unittest.main()
