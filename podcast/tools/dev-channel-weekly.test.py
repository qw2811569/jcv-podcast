#!/usr/bin/env python3
"""Offline positive/negative fixtures for G6; never reaches external services."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import subprocess
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
m=load('twse_weekly_fixture',ROOT/'podcast/app-tools/twse-fetch/twse-fetch-v1.1.2.py')
w=load('weekly_material_fixture',ROOT/'podcast/tools/weekly-market-materials.py')


def pair(day, rows):
    compact=day.replace('-','')
    mi={'stat':'OK','date':compact,'tables':[
        {'title':'價格指數(臺灣證券交易所)','fields':['指數','收盤指數','漲跌(+/-)','漲跌點數','漲跌百分比(%)'],'data':[['fixture','100','+','1','1']]},
        {'fields':['類型','股票'],'data':[['上漲','10']]},
        {'fields':['成交統計','成交金額(元)'],'data':[['一般股票','1000']]},
        {'fields':['證券代號','收盤價'],'data':[[code,price] for code,price,foreign,trust in rows]}]}
    flow={'stat':'OK','date':compact,'fields':['證券代號','證券名稱','外陸資買賣超股數(不含外資自營商)','投信買賣超股數'],
          'data':[[code,'fixture',foreign,trust] for code,price,foreign,trust in rows]}
    return {'MI_INDEX':json.dumps(mi,ensure_ascii=False).encode(),'T86':json.dumps(flow,ensure_ascii=False).encode()}


class FixtureTransport:
    def __init__(self, days):self.days=days;self.calls=[]
    def fetch(self,url,form=None):
        self.calls.append(url);kind='MI_INDEX' if '/MI_INDEX?' in url else 'T86'
        compact=m.urllib.parse.parse_qs(m.urllib.parse.urlparse(url).query)['date'][0]
        day=m.dt.datetime.strptime(compact,'%Y%m%d').date().isoformat()
        raw=self.days[day][kind]
        return raw,{'source_endpoint':url,'fetched_at':'2026-11-02T19:00:00+08:00','http_status':200,
                    'error':None,'bytes':len(raw),'sha256':m.hashlib.sha256(raw).hexdigest()}


class WeeklyFixtures(unittest.TestCase):
    def setUp(self):
        deny=patch('urllib.request.urlopen',side_effect=AssertionError('TEST_NETWORK_FORBIDDEN'))
        deny.start();self.addCleanup(deny.stop)
    def collected(self,days,start='2026-11-02',end='2026-11-03'):
        return m.collect(start,end,[],FixtureTransport(days),sources={'MI_INDEX','T86'})
    def test_sums_every_daily_code_not_only_daily_top10(self):
        # Code 2399 ranks 12th each day; large one-day leaders reverse the next day.
        one=[(str(2300+i),'1',str(100+i),str(-100-i)) for i in range(11)]+[('2399','1','10','-10')]
        two=[(str(2300+i),'1',str(-100-i),str(100+i)) for i in range(11)]+[('2399','1','10','-10')]
        out=m.weekly_ranking(self.collected({'2026-11-02':pair('2026-11-02',one),'2026-11-03':pair('2026-11-03',two)}),'2026-11-02','2026-11-03')
        self.assertEqual(out['data']['foreign']['buy_top10'][0]['code'],'2399')
        self.assertEqual(out['data']['foreign']['buy_top10'][0]['amount_estimate_twd'],20)
        self.assertEqual(out['data']['trust']['sell_top10'][0]['amount_estimate_twd'],-20)
        self.assertEqual(out['status'],'WEEK_TO_DATE');self.assertFalse(out['full_week'])
    def test_uses_daily_prices_and_sign_then_weekly_net(self):
        days={'2026-11-02':pair('2026-11-02',[('2330','10','100','-100')]),
              '2026-11-03':pair('2026-11-03',[('2330','50','-30','30')])}
        out=m.weekly_ranking(self.collected(days),'2026-11-02','2026-11-03')
        row=out['data']['foreign']['sell_top10'][0]
        self.assertEqual(row['amount_estimate_twd'],-500);self.assertEqual(row['net_shares'],70)
        self.assertEqual(len(row['daily_components']),2)
        self.assertEqual(len(out['source_refs']),4)
    def test_missing_day_blocks_all_four_tables(self):
        days={'2026-11-02':pair('2026-11-02',[('2330','10','100','-100')])}
        out=m.weekly_ranking(self.collected(days,end='2026-11-02'),'2026-11-02','2026-11-03')
        self.assertIsNone(out['data']);self.assertEqual(out['error'],'INCOMPLETE_TRADING_DAYS')
        text=w.markdown(out);self.assertEqual(text.count('null：'),4)
    def test_missing_price_or_absent_stock_never_partial_sums(self):
        days={'2026-11-02':pair('2026-11-02',[('2330','--','100','10'),('2317','10','10','10')]),
              '2026-11-03':pair('2026-11-03',[('2330','10','100','10')])}
        out=m.weekly_ranking(self.collected(days),'2026-11-02','2026-11-03')
        self.assertEqual(out['data']['foreign']['buy_top10'],[])
        self.assertTrue(any(r['error']=='INCOMPLETE_STOCK_DAYS' for r in out['missing']))
        self.assertTrue(any(r['error']=='MISSING_OR_INVALID_SHARES_OR_CLOSE' for r in out['missing']))
    def test_duplicate_codes_or_dates_block_ranking(self):
        with self.assertRaisesRegex(ValueError,'DUPLICATE_MI_CODE'):
            m.ranking({'quotes':[{'證券代號':'2330','收盤價':'10'}]*2},[{'證券代號':'2330'}])
        days={'2026-11-02':pair('2026-11-02',[('2330','10','1','-1')])};value=self.collected(days,end='2026-11-02');value['days']*=2
        self.assertIn('DUPLICATE_DAY',m.weekly_ranking(value,'2026-11-02','2026-11-02')['error'])
    def test_2027_first_week_explicit_calendar(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            profile = root / 'calendar.json'
            profile.write_text(json.dumps(dict(year=2027, canonical_sha256='a' * 64,
                non_trading_dates=['2027-01-01', '2027-01-02', '2027-01-03'])))
            day = '2027-01-04'
            transport = FixtureTransport({day: pair(day, [])})
            w.collect(root, day, transport, profile, now=m.dt.datetime(2027, 1, 4, 19, tzinfo=m.TAIPEI))
            self.assertEqual(len(transport.calls), 2)
            missing = w.collect(root, day, transport, root / 'missing.json')
            self.assertIn('CALENDAR_UNAVAILABLE', missing['error'])
            self.assertEqual(len(transport.calls), 2)

    def isolated_market(self, root, years=(2026, 2027)):
        # Load the exact reader selected by the runner, beside synthetic profiles only.
        source = Path(w.market.__file__)
        reader = root / source.name
        reader.write_bytes(source.read_bytes())
        for year, version in [(2026, '1.0.1'), (2027, '1.0.0')]:
            if year in years:
                profile = root / f'trading-calendar-{year}-v{version}.json'
                profile.write_text(json.dumps(dict(year=year, canonical_sha256='a' * 64,
                    non_trading_dates=[f'{year}-01-01'])))
        return load('isolated_weekly', reader)

    def test_cross_year_week(self):
        with tempfile.TemporaryDirectory() as folder:
            reader = self.isolated_market(Path(folder))
            days = [f'2026-12-{n}' for n in range(28, 32)]
            for end in ['2027-01-01', '2026-12-31', '2026-12-30']:
                with self.subTest(through=end):
                    expected = [day for day in days if day <= end]
                    transport = FixtureTransport({day: pair(day, [('0000','2','3','-1')]) for day in expected})
                    result = reader.collect(days[0], end, [], transport, sources={'MI_INDEX','T86'})
                    weekly = reader.weekly_ranking(result, days[0], end)
                    complete = len(expected) == 4
                    self.assertIsNone(weekly['error'])
                    self.assertEqual(weekly['status'], 'FULL_WEEK' if complete else 'WEEK_TO_DATE')
                    self.assertEqual(weekly['full_week'], complete)
                    self.assertEqual(weekly['expected_trading_days'], list(map(reader.label, expected)))
                    self.assertEqual(len(transport.calls), 2 * len(expected))
                    self.assertEqual(weekly['data']['foreign']['buy_top10'][0]['amount_estimate_twd'], 6 * len(expected))
                    if end == '2027-01-01':
                        self.assertEqual(result['days'][-1]['error'], 'NON_TRADING_DAY')

    def test_runner_full_weeks_and_missing_profiles(self):
        for end, years, expected in [
            ('2027-01-01', (2026, 2027), [f'2026-12-{n}' for n in range(28, 32)]),
            ('2027-01-08', (2027,), [f'2027-01-{n:02}' for n in range(4, 9)]),
            ('2026-12-31', (2026,), None),
            ('2027-01-01', (2026,), None),
            ('2027-01-01', (2027,), None),
            ('2027-01-08', (2026,), None),
        ]:
            with self.subTest(end=end, years=years), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                reader = self.isolated_market(root, years)
                now = m.dt.datetime.fromisoformat(end + 'T19:00:00+08:00')
                start = now.date() - m.dt.timedelta(days=now.weekday())
                days = [day.isoformat() for day in reader.week_dates(start.isoformat(), end)
                        if day.year in years and day.isoformat() != '2027-01-01']
                transport = FixtureTransport({day: pair(day, [('0000','2','3','-1')]) for day in days})
                with patch.object(w, 'market', reader):
                    result = w.collect(root, end, transport, now=now)
                path = f'{start}/through-{end}.json'
                if expected is None:
                    self.assertEqual(result['status'], 'UNAVAILABLE')
                    self.assertTrue(result['error'].startswith('CALENDAR_UNAVAILABLE: '), result)
                    self.assertFalse((root/'data-cache/weekly').exists())
                    diagnostic = json.loads((root/'state/weekly-results/weekly'/path).read_bytes())
                    self.assertIsNone(diagnostic['weekly_estimated_top10']['data'])
                else:
                    self.assertEqual(result['status'], 'FULL_WEEK', result)
                    self.assertEqual(len(transport.calls), 2 * len(expected))
                    artifact = json.loads((root/'data-cache/weekly'/path).read_bytes())
                    self.assertEqual(artifact['version'], '1.1.2')
                    self.assertEqual(artifact['weekly_estimated_top10']['expected_trading_days'],
                                     list(map(reader.label, expected)))

    def test_mirror_uses_requested_year_across_week(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            current = root / 'openapi.json'
            current.write_text(json.dumps([dict(Name='元旦', Date='1160101', Weekday='五', Description='休市')]))
            previous = json.dumps([dict(Name='元旦', Date='1150101', Weekday='四', Description='休市')]).encode()
            now = m.dt.datetime(2027, 1, 1, 19, tzinfo=m.TAIPEI)
            with patch.object(w.Offline, 'fetch', return_value=(previous, {})) as fetch:
                for n in range(5):
                    day = (now.date() - m.dt.timedelta(days=4-n)).isoformat()
                    result = w.mirror.trading_calendar(root, w.Offline(), now, day, current)
                    self.assertEqual(result['is_trading_day'], n < 4)
                    self.assertEqual(result['calendar_source'], w.mirror.CALENDAR_BY_YEAR.format(year=2026)
                                     if n < 4 else w.mirror.CALENDAR)
                self.assertEqual(fetch.call_count, 4)
                for call in fetch.call_args_list:
                    self.assertEqual(call.args, (w.mirror.CALENDAR_BY_YEAR.format(year=2026),))

    def test_explicit_single_file_never_falls_back_to_bundled_year(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            profile = root / 'calendar.json'
            start, end = '2026-12-28', '2026-12-31'
            for year, missing in [(2026, '2027-01-01'), (2027, start)]:
                profile.write_text(json.dumps(dict(year=year, canonical_sha256='a' * 64,
                    non_trading_dates=[f'{year}-01-01'])))
                result = m.weekly_ranking({'days': []}, start, end, profile)
                self.assertEqual(result['status'], 'UNAVAILABLE')
                self.assertIn('CALENDAR_UNAVAILABLE: CALENDAR_YEAR_MISMATCH: ' + missing, result['error'])
            profile.write_text(json.dumps(dict(year=2026, canonical_sha256='a' * 64,
                non_trading_dates=['2026-01-01'])))
            days = {f'2026-12-{n}': pair(f'2026-12-{n}', []) for n in range(28, 32)}
            result = w.collect(root, end, FixtureTransport(days), profile,
                               now=m.dt.datetime(2026, 12, 31, 19, tzinfo=m.TAIPEI))
            self.assertEqual(result['status'], 'UNAVAILABLE')
            self.assertIn('CALENDAR_YEAR_MISMATCH: 2027-01-01', result['error'])
            result = w.collect(root, '2027-01-04', FixtureTransport({}), profile)
            self.assertIn('CALENDAR_UNAVAILABLE: CALENDAR_YEAR_MISMATCH: 2027-01-04', result['error'])

    def test_explicit_holiday_skips_collection(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            profile = root / 'calendar.json'
            profile.write_text(json.dumps(dict(year=2027, canonical_sha256='a' * 64,
                non_trading_dates=['2027-02-08', '2027-02-09', '2027-03-01', '2027-04-05', '2027-04-06'])))
            for through in ('2027-02-08', '2027-03-01', '2027-04-06'):
                with self.subTest(through=through):
                    transport = FixtureTransport({})
                    fixed_now = m.dt.datetime.fromisoformat(f'{through}T18:30:00+08:00')
                    result = w.collect(root, through, transport, profile, now=fixed_now)
                    self.assertEqual(transport.calls, [])
                    self.assertEqual(result['status'], 'NO_TRADING_DAYS')
                    self.assertIsNone(result['error'])
                    self.assertEqual(result['note'], '本週還沒開盤')
            fake_now = m.dt.datetime.fromisoformat('2027-03-01T18:30:00+08:00')
            class Clock(m.dt.datetime):
                @classmethod
                def now(cls, tz=None):
                    return fake_now
            with patch('sys.argv', ['weekly-market-materials.py', '--root', str(root), '--date', '2027-03-01', '--calendar-file', str(profile)]), \
                    patch.object(w.socket, 'gethostname', return_value='jcv-code-dev'), \
                    patch.object(w.dt, 'datetime', Clock), \
                    patch('sys.stdout', new_callable=io.StringIO) as out:
                self.assertEqual(w.main(), 0)
                payload = json.loads(out.getvalue())
                self.assertEqual(payload['status'], 'NO_TRADING_DAYS')
                self.assertIsNone(payload['error'])
                self.assertEqual(payload['note'], '本週還沒開盤')

    def test_calendar_and_same_week_validation(self):
        with self.assertRaisesRegex(ValueError,'MONDAY_START'):m.week_dates('2026-11-03','2026-10-30')
        with self.assertRaisesRegex(ValueError,'SAME_WEEK_END'):m.week_dates('2026-11-02','2026-11-09')
        out=m.weekly_ranking({'days':[]},'2028-01-03','2028-01-07')
        self.assertIn('CALENDAR_UNAVAILABLE',out['error'])
    def test_full_week_and_tie_order_and_zero(self):
        days={f'2026-11-{d:02d}':pair(f'2026-11-{d:02d}',[('2330','10','1','-1'),('2317','10','1','-1'),('2303','10','0','0')]) for d in range(2,7)}
        out=m.weekly_ranking(self.collected(days,end='2026-11-06'),'2026-11-02','2026-11-06')
        self.assertTrue(out['full_week']);self.assertEqual(out['status'],'FULL_WEEK')
        self.assertEqual([r['code'] for r in out['data']['foreign']['buy_top10']],['2317','2330'])
        self.assertEqual(out['data']['foreign']['eligible_codes'],3)
    def test_wrong_year_official_return_rejected(self):
        days={'2026-11-02':pair('2025-11-02',[('2330','10','1','-1')])}
        out=self.collected(days,end='2026-11-02')
        self.assertIn('DATE_MISMATCH',out['days'][0]['sources']['MI_INDEX']['error'])
        self.assertIsNone(m.weekly_ranking(out,'2026-11-02','2026-11-02')['data'])
    def test_mi_mirror_and_failure_recovery_sidecar(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);days={'2026-11-02':pair('2026-11-02',[('2330','10','1','-1')])}
            class Failure:
                def fetch(self,url,form=None):return b'Access Denied',{'source_endpoint':url,'fetched_at':m.timestamp(),'error':'Access Denied'}
            first=w.collect(root,'2026-11-02',Failure(),now=m.dt.datetime.fromisoformat('2026-11-02T18:20:00+08:00'));self.assertEqual(first['status'],'UNAVAILABLE')
            self.assertFalse((root/'data-cache/twse/MI_INDEX-20261102.json.meta.json').exists())
            result=w.collect(root,'2026-11-02',FixtureTransport(days));self.assertIsNone(result['error'])
            self.assertTrue(list((root/'data-cache/twse').glob('MI_INDEX-*.json')))
            class Deny:
                def fetch(self,*a,**k):raise AssertionError('SHOULD_REUSE_MIRROR')
            again=w.collect(root,'2026-11-02',Deny());self.assertEqual(again['new_files'],[])
            self.assertEqual(again['status'],'WEEK_TO_DATE')
            source=m.collect('2026-11-02','2026-11-02',[],Deny(),root/'data-cache/twse',sources={'MI_INDEX','T86'})
            self.assertEqual(source['days'][0]['sources']['MI_INDEX']['read_from'],'mirror')
    def test_bad_mirror_sha_meta_type_endpoint_and_year_never_network_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp);raw=pair('2026-11-02',[('2330','10','1','-1')])['MI_INDEX'];path=folder/'MI_INDEX-20261102.json';path.write_bytes(raw)
            class Deny:
                def fetch(self,*a,**k):raise AssertionError('NO_NETWORK_FALLBACK')
            url=m.BASE+'afterTrading/MI_INDEX?date=20261102&type=ALL&response=json'
            good={'source_endpoint':url,'fetched_at':m.timestamp(),'bytes':len(raw),'sha256':m.hashlib.sha256(raw).hexdigest()}
            for bad in (None,[],{**good,'sha256':'bad'},{**good,'bytes':True},{**good,'source_endpoint':'wrong'},{**good,'data_date':'2025-11-02'}):
                path.with_name(path.name+'.meta.json').write_text(json.dumps(bad))
                out=m.collect('2026-11-02','2026-11-02',[],Deny(),folder,sources={'MI_INDEX'})
                self.assertIsNone(out['days'][0]['sources']['MI_INDEX']['data'])
    def test_subset_no_unrelated_network_and_each_row_date(self):
        days={'2026-11-02':pair('2026-11-02',[('2330','10','1','-1')])};transport=FixtureTransport(days)
        result=m.collect('2026-11-02','2026-11-02',[],transport,sources={'MI_INDEX','T86'})
        self.assertEqual(len(transport.calls),2)
        weekly=m.weekly_ranking(result,'2026-11-02','2026-11-02')
        self.assertEqual(weekly['data']['foreign']['buy_top10'][0]['date_label'],'2026-11-02(Mon)')
    def test_length_mismatch_retried_then_null_not_success(self):
        class Response(io.BytesIO):
            status=200;headers={'Content-Length':'100','Content-Type':'application/json'}
        calls=[]
        def opener(*a,**k):calls.append(a);return Response(b'{}')
        raw,meta=m.Transport(opener=opener,sleep=lambda _:None).fetch('https://www.twse.com.tw/test')
        self.assertEqual(len(calls),3);self.assertIsNotNone(meta['error'])
    def test_terminal_failure_only_at_last_slot_and_success_supersedes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            class Failure:
                def fetch(self,url,form=None):return b'Access Denied',{'source_endpoint':url,'fetched_at':m.timestamp(),'error':'Access Denied'}
            early=m.dt.datetime.fromisoformat('2026-11-02T18:20:00+08:00')
            w.collect(root,'2026-11-02',Failure(),now=early)
            path=root/'data-cache/twse/MI_INDEX-20261102.json.meta.json'
            self.assertFalse(path.exists())
            self.assertFalse((root/'data-cache/weekly').exists())
            self.assertTrue(list((root/'state/weekly-results').rglob('*.md')))
            late=m.dt.datetime.fromisoformat('2026-11-02T20:50:00+08:00')
            w.collect(root,'2026-11-02',Failure(),now=late)
            prior=path.read_bytes();self.assertEqual(json.loads(prior)['status'],'final_failure')
            pending=w.mirror.pending_uploads(root)['pending'].values()
            self.assertTrue(all(not row['valid_original'] for row in pending))
            days={'2026-11-02':pair('2026-11-02',[('2330','10','1','-1')])}
            value=w.collect(root,'2026-11-02',FixtureTransport(days),now=late)
            self.assertIsNone(value['error']);self.assertEqual(path.read_bytes(),prior)
            resolution=json.loads(path.with_name(path.name+'.superseded.json').read_bytes())
            self.assertEqual(resolution['status'],'superseded')
            self.assertEqual(resolution['supersedes']['sha256'],m.hashlib.sha256(prior).hexdigest())
            self.assertTrue((root/'data-cache'/resolution['resolved_by']['relative_path']).is_file())
    def test_past_final_sidecars_skip_automatic_fetch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);day='2026-11-02';prior={}
            for name,url,form in m.source_specs(day):
                if name not in ('MI_INDEX','T86'):continue
                relative='twse/'+name+'-20261102.json'
                w.mirror.final_failure(root,relative,{'source_endpoint':url,'data_date':day},'fixture unavailable')
                path=root/'data-cache'/(relative+'.meta.json');prior[path]=path.read_bytes()
            transport=FixtureTransport({day:pair(day,[('2330','10','1','-1')])})
            result=w.collect(root,day,transport,now=m.dt.datetime.fromisoformat('2026-11-03T18:20:00+08:00'))
            self.assertEqual(transport.calls,[])
            self.assertEqual(result['status'],'UNAVAILABLE')
            for path,raw in prior.items():self.assertEqual(path.read_bytes(),raw)
    def test_past_day_without_final_sidecars_is_fetched(self):
        with tempfile.TemporaryDirectory() as tmp:
            day='2026-11-02';transport=FixtureTransport({day:pair(day,[('2330','10','1','-1')])})
            result=w.collect(Path(tmp),day,transport,now=m.dt.datetime.fromisoformat('2026-11-03T18:20:00+08:00'))
            self.assertEqual(len(transport.calls),2);self.assertIsNone(result['error'])
    def test_manual_past_final_supersession_preserves_bytes_and_reuses_success(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);day='2026-11-02';prior={}
            for name,url,form in m.source_specs(day):
                if name not in ('MI_INDEX','T86'):continue
                relative='twse/'+name+'-20261102.json'
                w.mirror.final_failure(root,relative,{'source_endpoint':url,'data_date':day},'fixture unavailable')
                path=root/'data-cache'/(relative+'.meta.json');prior[path]=path.read_bytes()
            transport=FixtureTransport({day:pair(day,[('2330','10','1','-1')])})
            now=m.dt.datetime.fromisoformat('2026-11-03T18:20:00+08:00')
            result=w.collect(root,day,transport,now=now,supersede_final=True)
            self.assertEqual(len(transport.calls),2);self.assertIsNone(result['error'])
            for path,raw in prior.items():
                self.assertEqual(path.read_bytes(),raw)
                marker=json.loads(path.with_name(path.name+'.superseded.json').read_bytes())
                self.assertEqual(marker['supersedes']['sha256'],m.hashlib.sha256(raw).hexdigest())
                resolved=root/'data-cache'/marker['resolved_by']['relative_path']
                self.assertEqual(m.hashlib.sha256(resolved.read_bytes()).hexdigest(),marker['resolved_by']['sha256'])
            class Deny:
                def fetch(self,*args,**kwargs):raise AssertionError('RECOVERED_RAW_MUST_BE_REUSED')
            again=w.collect(root,day,Deny(),now=now)
            self.assertIsNone(again['error']);self.assertEqual(again['new_files'],[])
    def test_cli_supersession_requires_date(self):
        with patch('sys.argv',['weekly-market-materials.py','--root','unused','--supersede-final']), patch('sys.stderr',new_callable=io.StringIO) as error:
            with self.assertRaises(SystemExit) as stopped:w.main()
            self.assertEqual(stopped.exception.code,2)
            self.assertIn('--supersede-final requires --date',error.getvalue())
    def test_cli_manual_date_passes_supersession_only_when_requested(self):
        for recover in (False,True):
            with self.subTest(recover=recover),tempfile.TemporaryDirectory() as tmp:
                args=['weekly-market-materials.py','--root',tmp,'--date','2026-11-02']
                if recover:args.append('--supersede-final')
                with patch('sys.argv',args),patch.object(w.socket,'gethostname',return_value='jcv-code-dev'),patch.object(w,'collect',return_value={'error':None}) as collect,patch('sys.stdout',new_callable=io.StringIO):
                    self.assertEqual(w.main(),0)
                    self.assertEqual(collect.call_args.kwargs['supersede_final'],recover)
    def test_weekly_cutoff_pending_before_terminal_at_and_after(self):
        for clock,final in (('20:49:59',False),('20:50:00',True),('20:50:01',True)):
            with self.subTest(clock=clock),tempfile.TemporaryDirectory() as tmp:
                class Failure:
                    def fetch(self,url,form=None):return b'fixture WAF',{'source_endpoint':url,'error':'fixture WAF'}
                root=Path(tmp);now=m.dt.datetime.fromisoformat('2026-11-02T'+clock+'+08:00')
                w.collect(root,'2026-11-02',Failure(),now=now)
                for name in ('MI_INDEX','T86'):
                    path=root/'data-cache/twse'/(name+'-20261102.json.meta.json')
                    self.assertEqual(path.exists(),final)
                    if final:self.assertEqual(json.loads(path.read_bytes())['status'],'final_failure')
    def test_weekly_automatic_window_before_start_at_cutoff_and_after(self):
        for clock,expected in (('18:19:59',False),('18:20:00',True),('20:49:59',True),('20:50:00',True),('20:51:00',False)):
            with self.subTest(clock=clock),tempfile.TemporaryDirectory() as tmp:
                now=m.dt.datetime.fromisoformat('2026-11-02T'+clock+'+08:00')
                class Clock(m.dt.datetime):
                    @classmethod
                    def now(cls,tz=None):return now
                with patch('sys.argv',['weekly-market-materials.py','--root',tmp]),patch.object(w.socket,'gethostname',return_value='jcv-code-dev'),patch.object(w.dt,'datetime',Clock),patch.object(w,'collect',return_value={'error':None}) as collect,patch('sys.stdout',new_callable=io.StringIO):
                    self.assertEqual(w.main(),0);self.assertEqual(collect.called,expected)
    def test_shared_endpoint_spec_matches_both_consumers(self):
        specs={name:url for name,url,form in m.source_specs('2026-11-02')}
        self.assertEqual(specs['MI_INDEX'],m.BASE+'afterTrading/MI_INDEX?date=20261102&type=ALL&response=json')
        self.assertEqual(specs['T86'],m.BASE+'fund/T86?date=20261102&selectType=ALLBUT0999&response=json')
    def test_upload_uses_shared_prior_gate_once_before_collect(self):
        with tempfile.TemporaryDirectory() as tmp:
            with patch('sys.argv',['weekly-market-materials.py','--root',tmp,'--date','2026-10-30','--upload']), patch.object(w.socket,'gethostname',return_value='jcv-code-dev'), patch.object(w.mirror,'check_prior_batches',side_effect=ValueError('SHARED_GATE_BLOCKED')) as gate, patch.object(w,'collect') as collect:
                with self.assertRaisesRegex(ValueError,'SHARED_GATE_BLOCKED'):w.main()
                gate.assert_called_once_with(Path(tmp).resolve());collect.assert_not_called()
    def test_empty_universe_cannot_be_success(self):
        with self.assertRaisesRegex(ValueError,'EMPTY_RANKING_UNIVERSE'):
            m.ranking({'quotes':[]},[])
    def test_corrupted_existing_original_is_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);days={'2026-11-02':pair('2026-11-02',[('2330','10','1','-1')])}
            w.collect(root,'2026-11-02',FixtureTransport(days))
            file=root/'data-cache/twse/MI_INDEX-20261102.json';file.write_bytes(b'corrupt')
            class Deny:
                def fetch(self,*a,**k):raise AssertionError('DO_NOT_REPLACE_EXISTING_ORIGINAL')
            result=w.collect(root,'2026-11-02',Deny())
            self.assertEqual(file.read_bytes(),b'corrupt');self.assertEqual(result['error'],'INCOMPLETE_TRADING_DAYS')
    def test_shared_lock_prevents_parallel_collection(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            with (root/'mirror.lock').open('a') as lock:
                w.fcntl.flock(lock,w.fcntl.LOCK_EX|w.fcntl.LOCK_NB)
                with patch('sys.argv',['weekly-market-materials.py','--root',str(root),'--date','2026-10-30']), patch.object(w.socket,'gethostname',return_value='jcv-code-dev'), patch('sys.stdout',new_callable=io.StringIO) as output:
                    self.assertEqual(w.main(),0)
                    self.assertEqual(json.loads(output.getvalue())['status'],'BUSY_SHARED_MIRROR_LOCK')
    def test_waf_is_terminal_and_honest_ua(self):
        class Response(io.BytesIO):status=200;headers={'Content-Type':'text/html'}
        calls=[]
        def opener(request,**kwargs):calls.append(request);return Response(b'Access Denied')
        raw,meta=m.Transport(opener=opener,sleep=lambda _:None).fetch('https://www.twse.com.tw/test')
        self.assertEqual(len(calls),1);self.assertEqual(meta['error'],'Access Denied')
        self.assertEqual(calls[0].get_header('User-agent'),m.UA)
    def test_prepare_exact_git_pin_and_drift_guard(self):
        prepare=load('weekly_prepare_fixture',ROOT/'deploy/prepare-weekly-market.py')
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);repo=root/'repo';repo.mkdir()
            for name in prepare.FILES:
                p=repo/name;p.parent.mkdir(parents=True,exist_ok=True)
                p.write_bytes((ROOT/name).read_bytes())
            def git(*args):return subprocess.check_output(['git','-C',str(repo),*args])
            git('init','-q');git('add','.')
            git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture')
            sha=git('rev-parse','HEAD').decode().strip()
            workspace=root/'workspace';(workspace/'scripts').mkdir(parents=True);(workspace/'scripts/launch-codex.sh').write_text('# fixture')
            value=prepare.prepare(repo,sha,root/'pins',root/'units',workspace)
            self.assertFalse(value['activated']);self.assertEqual(value['files'],20)
            pin = root/'pins'/sha
            manifest = json.loads((pin/'source-manifest.json').read_bytes())
            self.assertEqual(manifest['release_commit'], sha)
            self.assertEqual({entry['path'] for entry in manifest['files']}, set(prepare.FILES))
            for entry in manifest['files']:
                raw = (pin/entry['path']).read_bytes()
                self.assertEqual(entry['sha256'], hashlib.sha256(raw).hexdigest())
                self.assertEqual(entry['bytes'], len(raw))
            sums = (pin/'SHA256SUMS').read_text().splitlines()
            self.assertCountEqual(sums, [hashlib.sha256((pin/name).read_bytes()).hexdigest()+'  '+name
                                         for name in (*prepare.FILES, 'source-manifest.json')])
            packaged = load('packaged_weekly', pin/'podcast/tools/weekly-market-materials.py')
            self.assertEqual(packaged.market.VERSION, '1.1.2')
            for filename in packaged.market.CALENDAR_FILES.values():
                self.assertIn('podcast/app-tools/twse-fetch/'+filename, prepare.FILES)
            unit=root/'units/jcv-podcast-weekly-market.service'
            self.assertIn(str((root/'pins'/sha).resolve()),unit.read_text())
            target=root/'pins'/sha/prepare.FILES[0];target.chmod(0o644);target.write_text('drift')
            with self.assertRaisesRegex(ValueError,'EXISTING_PIN_DRIFT'):
                prepare.prepare(repo,sha,root/'pins',root/'other-units',workspace)
            with self.assertRaisesRegex(ValueError,'EXACT_COMMIT_REQUIRED'):
                prepare.prepare(repo,'HEAD',root/'pins',root/'other-units',workspace)
    def test_nontrading_day_no_requests(self):
        class Deny:
            def fetch(self,*a,**k):raise AssertionError('HOLIDAY_REQUEST')
        result=m.collect('2026-10-25','2026-10-25',[],Deny(),sources={'MI_INDEX','T86'})
        self.assertEqual(result['days'][0]['error'],'NON_TRADING_DAY')


if __name__=='__main__':unittest.main()
