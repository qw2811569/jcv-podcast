#!/usr/bin/env python3
"""Offline positive/negative fixtures for G6; never reaches external services."""
import importlib.util
import hashlib
import io
import json
import os
import plistlib
import shutil
from pathlib import Path
import tempfile
import subprocess
import sys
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
                path = f'{start}/through-{end if expected is None else expected[-1]}.json'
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
                non_trading_dates=['2027-03-01'])))
            transport = FixtureTransport({})
            result = w.collect(root, '2027-03-01', transport, profile)
            self.assertEqual(transport.calls, [])
            self.assertEqual(result['error'], 'NO_TRADING_DAYS')

    def test_holiday_friday_shifts_through_to_last_trading_day(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            days = [f'2026-10-0{d}' for d in range(5, 9)]
            transport = FixtureTransport({day: pair(day, [('0000', '10', '100', '-50')]) for day in days})
            result = w.collect(root, '2026-10-09', transport, now=m.dt.datetime(2026, 10, 9, 19, 0, tzinfo=m.TAIPEI))
            self.assertIsNone(result['error'])
            self.assertEqual(result['status'], 'FULL_WEEK')
            self.assertEqual(result['data_date'], '2026-10-08')
            self.assertEqual(len(transport.calls), 8)
            json_path = root / 'data-cache/weekly/2026-10-05/through-2026-10-08.json'
            md_path = root / 'data-cache/weekly/2026-10-05/through-2026-10-08.md'
            self.assertTrue(json_path.is_file())
            self.assertTrue(md_path.is_file())
            self.assertFalse(any('2026-10-09' in p.name for p in root.rglob('*')))
            md_text = md_path.read_text(encoding='utf-8')
            self.assertIn('2026-10-05(Mon) ～ 2026-10-08(Thu)', md_text)
            self.assertNotIn('2026-10-09', md_text)
            json_text = json_path.read_text(encoding='utf-8')
            self.assertNotIn('2026-10-09', json_text)
            payload = json.loads(json_text)['weekly_estimated_top10']
            self.assertEqual(payload['expected_trading_days'], [m.label(d) for d in days])

    def test_holiday_rerun_after_prior_trading_day_reuses_identical_bytes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            days = [f'2026-10-0{d}' for d in range(5, 9)]
            data = {day: pair(day, [('0000', '10', '100', '-50')]) for day in days}
            first = w.collect(root, '2026-10-08', FixtureTransport(data),
                              now=m.dt.datetime(2026, 10, 8, 19, 0, tzinfo=m.TAIPEI))
            self.assertIsNone(first['error'])
            json_path = root / 'data-cache/weekly/2026-10-05/through-2026-10-08.json'
            md_path = root / 'data-cache/weekly/2026-10-05/through-2026-10-08.md'
            before_json = json_path.read_bytes()
            before_md = md_path.read_bytes()

            class Deny:
                def fetch(self, *args, **kwargs):
                    raise AssertionError('NO_NETWORK_ON_HOLIDAY_RERUN')

            second = w.collect(root, '2026-10-09', Deny(),
                               now=m.dt.datetime(2026, 10, 9, 19, 0, tzinfo=m.TAIPEI))
            self.assertIsNone(second['error'])
            self.assertEqual(second['data_date'], '2026-10-08')
            self.assertEqual(second['new_files'], [])
            self.assertEqual(second['valid_originals'], [])
            self.assertEqual(json_path.read_bytes(), before_json)
            self.assertEqual(md_path.read_bytes(), before_md)
            self.assertFalse(any('2026-10-09' in p.name for p in root.rglob('*')))

    def test_holiday_recovers_missing_prior_trading_day(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            days = [f'2026-10-0{d}' for d in range(5, 9)]
            data = {day: pair(day, [('0000', '10', '100', '-50')]) for day in days}
            base_transport = FixtureTransport(data)

            class FlakyTransport:
                def fetch(self, url, form=None):
                    if '20261008' in url:
                        return b'fixture unavailable', {
                            'source_endpoint': url,
                            'fetched_at': '2026-10-08T18:20:00+08:00',
                            'error': 'HTTP 503',
                        }
                    return base_transport.fetch(url, form)

            first = w.collect(root, '2026-10-08', FlakyTransport(),
                              now=m.dt.datetime(2026, 10, 8, 18, 20, tzinfo=m.TAIPEI))
            self.assertEqual(first['error'], 'INCOMPLETE_TRADING_DAYS')
            self.assertFalse((root / 'data-cache/weekly').exists())

            recovery = FixtureTransport(data)
            second = w.collect(root, '2026-10-09', recovery,
                               now=m.dt.datetime(2026, 10, 9, 19, 0, tzinfo=m.TAIPEI))
            self.assertIsNone(second['error'])
            self.assertEqual(second['status'], 'FULL_WEEK')
            self.assertEqual(second['data_date'], '2026-10-08')
            self.assertEqual(len(recovery.calls), 2)
            self.assertTrue((root / 'data-cache/weekly/2026-10-05/through-2026-10-08.json').is_file())
            self.assertTrue((root / 'data-cache/weekly/2026-10-05/through-2026-10-08.md').is_file())
            self.assertFalse(any('2026-10-09' in p.name for p in root.rglob('*')))

    def test_midweek_holiday_shifts_to_tuesday_with_week_to_date(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            profile = root / 'calendar.json'
            profile.write_text(json.dumps(dict(year=2027, canonical_sha256='a' * 64,
                non_trading_dates=['2027-01-06'])))
            days = ['2027-01-04', '2027-01-05']
            transport = FixtureTransport({day: pair(day, [('0000', '10', '100', '-50')]) for day in days})
            result = w.collect(root, '2027-01-06', transport, profile,
                               now=m.dt.datetime(2027, 1, 6, 19, 0, tzinfo=m.TAIPEI))
            self.assertIsNone(result['error'])
            self.assertEqual(result['status'], 'WEEK_TO_DATE')
            self.assertEqual(result['data_date'], '2027-01-05')
            self.assertEqual(len(transport.calls), 4)
            json_path = root / 'data-cache/weekly/2027-01-04/through-2027-01-05.json'
            md_path = root / 'data-cache/weekly/2027-01-04/through-2027-01-05.md'
            self.assertTrue(json_path.is_file())
            self.assertTrue(md_path.is_file())
            self.assertFalse(any('2027-01-06' in p.name for p in root.rglob('*')))
            md_text = md_path.read_text(encoding='utf-8')
            self.assertIn('2027-01-04(Mon) ～ 2027-01-05(Tue)', md_text)
            payload = json.loads(json_path.read_text(encoding='utf-8'))['weekly_estimated_top10']
            self.assertFalse(payload['full_week'])

    def test_normal_trading_tuesday_keeps_through_date(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            days = ['2026-11-02', '2026-11-03']
            transport = FixtureTransport({day: pair(day, [('0000', '10', '100', '-50')]) for day in days})
            result = w.collect(root, '2026-11-03', transport,
                               now=m.dt.datetime(2026, 11, 3, 19, 0, tzinfo=m.TAIPEI))
            self.assertIsNone(result['error'])
            self.assertEqual(result['status'], 'WEEK_TO_DATE')
            self.assertEqual(result['data_date'], '2026-11-03')
            self.assertEqual(len(transport.calls), 4)
            json_path = root / 'data-cache/weekly/2026-11-02/through-2026-11-03.json'
            md_path = root / 'data-cache/weekly/2026-11-02/through-2026-11-03.md'
            self.assertTrue(json_path.is_file())
            self.assertTrue(md_path.is_file())
            self.assertIn('2026-11-02(Mon) ～ 2026-11-03(Tue)', md_path.read_text(encoding='utf-8'))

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
    def test_past_final_sidecars_retried_and_superseded_on_success(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);day='2026-11-02';prior={}
            for name,url,form in m.source_specs(day):
                if name not in ('MI_INDEX','T86'):continue
                relative='twse/'+name+'-20261102.json'
                w.mirror.final_failure(root,relative,{'source_endpoint':url,'data_date':day},'fixture unavailable')
                path=root/'data-cache'/(relative+'.meta.json');prior[path]=path.read_bytes()
            class StillFailing:
                def __init__(self):self.calls=[]
                def fetch(self,url,form=None):
                    self.calls.append(url)
                    return b'<html>Access Denied</html>',{'source_endpoint':url,'fetched_at':'2026-11-03T18:20:00+08:00','error':'Access Denied'}
            failing=StillFailing()
            now=m.dt.datetime.fromisoformat('2026-11-03T18:20:00+08:00')
            result=w.collect(root,day,failing,now=now)
            self.assertEqual(len(failing.calls),2)
            self.assertEqual(result['status'],'UNAVAILABLE')
            self.assertTrue(all(g.get('status')!='final_failure' for g in result['gaps']))
            for path,raw in prior.items():self.assertEqual(path.read_bytes(),raw)
            transport=FixtureTransport({day:pair(day,[('9999','10','1','-1')])})
            recovered=w.collect(root,day,transport,now=m.dt.datetime.fromisoformat('2026-11-03T18:50:00+08:00'))
            self.assertEqual(len(transport.calls),2)
            self.assertIsNone(recovered['error'])
            for path,raw in prior.items():
                self.assertEqual(path.read_bytes(),raw)
                marker=json.loads(path.with_name(path.name+'.superseded.json').read_bytes())
                self.assertEqual(marker['status'],'superseded')
                self.assertEqual(marker['supersedes']['sha256'],m.hashlib.sha256(raw).hexdigest())
                resolved=root/'data-cache'/marker['resolved_by']['relative_path']
                self.assertEqual(m.hashlib.sha256(resolved.read_bytes()).hexdigest(),marker['resolved_by']['sha256'])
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
                with patch('sys.argv',args),patch.object(w.mirror,'require_development_host'),patch.object(w,'collect',return_value={'error':None}) as collect,patch('sys.stdout',new_callable=io.StringIO):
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
                with patch('sys.argv',['weekly-market-materials.py','--root',tmp]),patch.object(w.mirror,'require_development_host'),patch.object(w.dt,'datetime',Clock),patch.object(w,'collect',return_value={'error':None}) as collect,patch('sys.stdout',new_callable=io.StringIO):
                    self.assertEqual(w.main(),0);self.assertEqual(collect.called,expected)
    def test_shared_endpoint_spec_matches_both_consumers(self):
        specs={name:url for name,url,form in m.source_specs('2026-11-02')}
        self.assertEqual(specs['MI_INDEX'],m.BASE+'afterTrading/MI_INDEX?date=20261102&type=ALL&response=json')
        self.assertEqual(specs['T86'],m.BASE+'fund/T86?date=20261102&selectType=ALLBUT0999&response=json')
    def test_upload_uses_shared_prior_gate_once_before_collect(self):
        with tempfile.TemporaryDirectory() as tmp:
            with patch('sys.argv',['weekly-market-materials.py','--root',tmp,'--date','2026-10-30','--upload']), patch.object(w.mirror,'require_development_host'), patch.object(w.mirror,'require_upload_cutover'), patch.object(w.mirror,'check_prior_batches',side_effect=ValueError('SHARED_GATE_BLOCKED')) as gate, patch.object(w,'collect') as collect:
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
                w.mirror.fcntl.flock(lock,w.mirror.fcntl.LOCK_EX|w.mirror.fcntl.LOCK_NB)
                for system, code in [('Linux',0),('Darwin',1)]:
                    with patch('sys.argv',['weekly-market-materials.py','--root',str(root),'--date','2026-10-30']), patch.object(w.mirror,'require_development_host'), patch.object(w.mirror.platform,'system',return_value=system), patch('sys.stdout',new_callable=io.StringIO) as output:
                        self.assertEqual(w.main(),code)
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
            workspace=root/'workspace'
            value=prepare.prepare(repo,sha,root/'pins',root/'units',workspace)
            self.assertFalse(value['activated']);self.assertEqual(value['files'],19)
            self.assertTrue((root/'pins'/sha/'podcast/tools/lib/codex_refusal.py').is_file())
            self.assertTrue((root/'pins'/sha/'podcast/tools/lib/mirror_telegram_alert.py').is_file())
            # JP-22: weekly-market runs the same mirror upload(), so its pin carries the Drive API uploader too.
            self.assertTrue((root/'pins'/sha/'podcast/tools/lib/drive_api_uploader.py').is_file())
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


class MacMigration(unittest.TestCase):
    def test_weekly_cli_delegates_darwin_host_check_to_mirror(self):
        with tempfile.TemporaryDirectory() as tmp, \
             patch.object(w.mirror.platform, 'system', return_value='Darwin'), \
             patch.object(w.mirror.socket, 'gethostname', return_value='fixture-mac'), \
             patch.object(w.mirror, 'require_development_host') as gate, \
             patch.object(w, 'collect', return_value={'error': None}) as collect, \
             patch('sys.argv', ['weekly-market-materials.py', '--root', tmp, '--date', '2026-11-02']), \
             patch('sys.stdout', new_callable=io.StringIO), patch('sys.stderr', new_callable=io.StringIO) as err:
            gate.side_effect = ValueError('MAC_GATE_DENIED')
            with self.assertRaises(SystemExit):
                w.main()
            self.assertIn('MAC_GATE_DENIED', err.getvalue())
            gate.assert_called_once_with()
            collect.assert_not_called()
            gate.reset_mock()
            gate.side_effect = None
            self.assertEqual(w.main(), 0)
            gate.assert_called_once_with()
            collect.assert_called_once()
            self.assertIsNone(collect.call_args.args[3])

    def test_host_uses_jp90_check_and_preserves_linux_gate(self):
        uid = '6ded3181-eeea-4c25-b228-759662646489'
        with tempfile.TemporaryDirectory() as tmp, patch.object(w.mirror.platform,'system',return_value='Darwin'), \
             patch.object(Path,'home',return_value=Path(tmp)):
            config=Path(tmp)/'.config/jcv-podcast/dev-hosts.json';config.parent.mkdir(parents=True)
            def host(*args,**kwargs):
                if args[0][0]=='/bin/ls':return '-rw------- 1 fixture\n'
                return f'"IOPlatformUUID" = "{uid}"\n'
            with patch('subprocess.check_output',side_effect=host), patch.object(w.mirror.socket,'gethostname',return_value='jcv-code-dev'):
                with self.assertRaisesRegex(ValueError,'allowlist missing'):w.mirror.require_development_host()
                config.write_text(json.dumps({'mac_io_platform_uuids':[]}));config.chmod(0o600)
                with self.assertRaisesRegex(ValueError,'not listed'):w.mirror.require_development_host()
                config.write_text(json.dumps({'mac_io_platform_uuids':[uid]}));config.chmod(0o644)
                with self.assertRaisesRegex(ValueError,'0600'):w.mirror.require_development_host()
                config.chmod(0o600);w.mirror.require_development_host()
            with patch('subprocess.check_output',return_value='-rw-------+ 1 fixture\n'):
                with self.assertRaisesRegex(ValueError,'ACL'):w.mirror.require_development_host()
        with patch.object(w.mirror.platform,'system',return_value='Linux'):
            with patch.object(w.mirror.socket,'gethostname',return_value='jcv-code-dev.internal'):w.mirror.require_development_host()
            with patch.object(w.mirror.socket,'gethostname',return_value='production'):
                with self.assertRaisesRegex(ValueError,'DEVELOPMENT_HOST_REQUIRED'):w.mirror.require_development_host()

    def test_plists_exact_minutes_and_verified_wrapper(self):
        mac=load('mac',ROOT/'deploy/mirror_weekly_macos.py')
        with tempfile.TemporaryDirectory() as d:
            dest=Path(d);payload=b'test pinned payload';(dest/'payload').write_bytes(payload)
            sums=(hashlib.sha256(payload).hexdigest()+'  payload\n').encode();(dest/'SHA256SUMS').write_bytes(sums)
            blobs={p:(ROOT/p).read_bytes() for p in (mac.JP90_WRAPPER,mac.ENTRY)}
            for job,hours,minutes in [('blocked-data-mirror',range(8,24),(10,40)),('weekly-market',range(18,21),(20,50))]:
                plist=plistlib.loads(mac.agent(job,dest,hashlib.sha256(sums).hexdigest(),blobs,dest,Path('/usr/bin/python3'),
                                              '/usr/bin',dest,dest/'unused',dest/'runs',dest/'content').encode())
                self.assertEqual(plist['StartCalendarInterval'],[{'Weekday':d,'Hour':h,'Minute':m} for d in range(1,6) for h in hours for m in minutes])
                self.assertEqual(set(plist['EnvironmentVariables']),set(mac.JOB_ENV_KEYS[job])|{'PYTHONDONTWRITEBYTECODE'})
                self.assertNotIn('PODCAST_WORKSPACE_ROOT',plist['EnvironmentVariables'])
                self.assertEqual(plist['EnvironmentVariables']['PYTHONDONTWRITEBYTECODE'],'1')
                self.assertEqual(plist['Umask'],0o077);self.assertNotIn('RunAtLoad',plist)
                program=plist['ProgramArguments'];self.assertEqual(program[1:4],['-I','-B','-c'])
                self.assertEqual(json.loads(program[-1])[1:4],['--root',str(dest/'.local/state/jcv-podcast/blocked-data-mirror'),'--upload'])
                wrapper={'__name__':'fixture'};exec(program[4],wrapper)
                self.assertEqual(wrapper['MAX_SECONDS'],5700)
                for h,m,expected in [(hours[0],minutes[0],True),(hours[0],minutes[0]+1,False)]:
                    clock=w.dt.datetime(2026,11,2,h,m,tzinfo=w.market.TAIPEI)
                    self.assertEqual(wrapper['on_schedule'](clock),expected)
                    self.assertFalse(wrapper['on_schedule'](clock+w.dt.timedelta(days=5)))
                wrapper['verify_release_tree'](dest,program[-2]);(dest/'payload').write_bytes(b'drift')
                with self.assertRaisesRegex(ValueError,'RELEASE_FILE_MISMATCH'):wrapper['verify_release_tree'](dest,program[-2])
                (dest/'payload').write_bytes(payload)
                (dest/'__pycache__').mkdir()
                with self.assertRaisesRegex(ValueError,'UNLISTED_RELEASE_ENTRY'):wrapper['verify_release_tree'](dest,program[-2])
                with self.assertRaisesRegex(ValueError,'UNLISTED_RELEASE_ENTRY'):mac.check_existing_release(dest,{'payload':payload,'SHA256SUMS':sums})
                (dest/'__pycache__').rmdir()

    def wrapper(self):
        base={'__name__':'fixture'}
        exec((ROOT/'deploy/drive-feed-launchd-wrapper.py').read_text(),base)
        wrapper={**base,'base':base}
        exec((ROOT/'deploy/mirror-weekly-launchd-entry.py').read_text(),wrapper)
        return wrapper

    def test_drive_feed_priority_skips_without_entering_supervisor(self):
        wrapper=self.wrapper()
        def clock(day, hour, minute):return w.dt.datetime(2026,11,day,hour,minute,tzinfo=w.market.TAIPEI)
        wrapper['MAX_SECONDS']=5700
        with tempfile.TemporaryDirectory() as d:
            lock=Path(d)/'drive-writer.lock'
            for day in (4,6): # Wednesday and Friday (Taipei)
                for hour,minute,value in ((13,40,False),(13,54,False),(13,55,True),(14,10,True),(18,20,True),(19,30,True),(19,40,False),(19,50,False)):
                    self.assertEqual(wrapper['drive_feed_priority'](clock(day,hour,minute)),value)
            self.assertFalse(wrapper['drive_feed_priority'](clock(5,14,10)))
            lock.write_text('untouched')
            def exclusive_probe(*args,**kwargs):
                with lock.open('rb') as fd:
                    w.mirror.fcntl.flock(fd,w.mirror.fcntl.LOCK_EX|w.mirror.fcntl.LOCK_NB)
                return clock(5,21,10)
            with patch.dict(wrapper,{'on_schedule':exclusive_probe}), patch.object(wrapper['os'],'open',side_effect=AssertionError('must not open drive-feed lock')):
                self.assertTrue(wrapper['scheduled'](clock(5,21,10)))
            self.assertEqual(lock.read_text(),'untouched')
            class Clock(w.dt.datetime):
                @classmethod
                def now(cls, tz=None):return clock(6,18,40)
            with patch.object(w.dt,'datetime',Clock), patch.dict(wrapper,{'on_schedule':lambda _:True}), \
                 patch.dict(wrapper,{'supervise_locked':lambda *_:self.fail('must not begin job')}), patch('sys.stdout',new_callable=io.StringIO) as out:
                self.assertEqual(wrapper['launch'](None,None,[]),0)
                self.assertEqual(out.getvalue().strip(),'SKIPPED_DRIVE_FEED_WINDOW')

    def test_mirror_cli_and_supervisor_busy_are_nonzero(self):
        wrapper=self.wrapper()
        with tempfile.TemporaryDirectory() as d, w.mirror.shared_lock(Path(d)) as acquired:
            self.assertTrue(acquired)
            for system in ('Linux','Darwin'):
                with patch('sys.argv',['mirror','--root',d]), patch.object(w.mirror,'require_development_host'), \
                     patch.object(w.mirror.platform,'system',return_value=system),patch('sys.stdout',new_callable=io.StringIO) as out:
                    self.assertEqual(w.mirror.main(),1)
                    self.assertIn('BUSY_SHARED_MIRROR_LOCK',out.getvalue())
            with patch('sys.stdout',new_callable=io.StringIO) as out:
                self.assertEqual(wrapper['supervise_locked'](Path(d)/'mirror.lock',lambda _:self.fail('busy'),0),1)
                self.assertIn('BUSY_SHARED_MIRROR_LOCK',out.getvalue())

    def test_supervisor_holds_lock_until_detached_uploader_stops(self):
        wrapper=self.wrapper()
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); witness=root/'pid'
            def work(fd):
                with w.mirror.shared_lock(root,fd) as acquired:
                    if not acquired:return 77
                    p=subprocess.Popen(['/bin/sleep','15'],start_new_session=True)
                    witness.write_text(str(p.pid))
                    p.wait()
            def checked_wait(*args,**kwargs):
                with w.mirror.shared_lock(root) as acquired:self.assertFalse(acquired)
                return run(*args,**kwargs)
            run=subprocess.run
            marker_scan=wrapper['base']['marked_pids']; scans=[]
            def fail_then_confirm(run_id):
                with w.mirror.shared_lock(root) as acquired:self.assertFalse(acquired)
                scans.append(run_id)
                if len(scans)<=2:raise subprocess.TimeoutExpired('marker scan',2)
                return marker_scan(run_id)
            with patch('subprocess.run',side_effect=checked_wait), patch.dict(wrapper['base'],{'marked_pids':fail_then_confirm}):
                self.assertEqual(wrapper['supervise_locked'](root/'mirror.lock',work,wrapper['time'].monotonic()+1),124)
            self.assertGreaterEqual(len(scans),3)
            pid=witness.read_text()
            process=run(['/bin/ps','-o','stat=','-p',pid],capture_output=True,text=True)
            self.assertTrue(not process.stdout.strip() or process.stdout.strip().startswith('Z'))
            with w.mirror.shared_lock(root) as acquired:self.assertTrue(acquired)

    def test_cleanup_keeps_lock_when_marked_child_changes_between_scans(self):
        wrapper=self.wrapper()
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            a,b=101,102
            markers=iter((subprocess.TimeoutExpired('marker scan',2),{a},{b},{b},{b},set(),set(),set(),set()))
            statuses=iter((f'{b} S start-b\n',f'{b} S start-b\n','',''))
            killed=[]
            def assert_held():
                with w.mirror.shared_lock(root) as acquired:self.assertFalse(acquired)
            def marker(_):
                assert_held()
                value=next(markers)
                if isinstance(value,Exception):raise value
                return value
            def status(*args,**kwargs):
                assert_held()
                return subprocess.CompletedProcess(args,0,next(statuses))
            def supervise(*args):wrapper['base']['marked_pids']('marker')
            with patch.dict(wrapper,{'supervise':supervise,'signal_pid':lambda pid,_:killed.append(pid)}), \
                 patch.dict(wrapper['base'],{'marked_pids':marker}), patch('subprocess.run',side_effect=status):
                self.assertEqual(wrapper['supervise_locked'](root/'mirror.lock',None,0),124)
            self.assertEqual(killed,[b]);self.assertEqual(list(markers),[]);self.assertEqual(list(statuses),[])
            with w.mirror.shared_lock(root) as acquired:self.assertTrue(acquired)

    def test_cleanup_exhaustion_reports_and_parks_with_lock(self):
        wrapper=self.wrapper()
        class Parked(Exception):pass
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            def supervise(*args):wrapper['base']['marked_pids']('marker')
            def fail(_):raise subprocess.TimeoutExpired('marker scan',2)
            def parked():
                with w.mirror.shared_lock(root) as acquired:self.assertFalse(acquired)
                with patch('sys.stdout',new_callable=io.StringIO):
                    self.assertEqual(wrapper['supervise_locked'](root/'mirror.lock',None,0),1)
                raise Parked  # fixture only; production never returns from park
            with patch.dict(wrapper,{'supervise':supervise}), patch.dict(wrapper['base'],{'marked_pids':fail}), \
                 patch.object(wrapper['time'],'sleep'), patch.object(wrapper['signal'],'pause',side_effect=parked), \
                 patch('sys.stderr',new_callable=io.StringIO) as out:
                with self.assertRaises(Parked):wrapper['supervise_locked'](root/'mirror.lock',None,0)
                self.assertEqual(out.getvalue().strip(),'CLEANUP_UNCONFIRMED')

    def test_cutover_preserves_unknown_and_rejects_partial_copy(self):
        mac=load('mac',ROOT/'deploy/mirror_weekly_macos.py')
        c=load('cutover',ROOT/'podcast/tools/lib/mirror_cutover.py')
        with tempfile.TemporaryDirectory() as d:
            temp=Path(d);old=temp/'old';new=temp/'new';batch=old/'batches'/c.BATCH
            bytes_=b'original';sha=hashlib.sha256(bytes_).hexdigest()
            w.mirror.save(batch/'manifest.json',{'files':[{'relative_path':'a.json','bytes':len(bytes_),'sha256':sha}]})
            w.mirror.save(batch/'upload-intent.json',{'manifest_sha256':c.sha(batch/'manifest.json')})
            w.mirror.save(old/'state/ledger.json',{'keep':'original ledger'})
            (old/'data-cache').mkdir();(old/'data-cache/a.json').write_bytes(bytes_)
            shutil.copytree(old,new);(new/'state/ledger.json').write_text('changed')
            with self.assertRaisesRegex(ValueError,'COPY_MISMATCH'):mac.prepare_state(new,old,'a'*40,c)
            self.assertFalse((new/'cutover.json').exists())
            shutil.copyfile(old/'state/ledger.json',new/'state/ledger.json')
            extra=new/'batches/foreign/upload-receipt.json'
            w.mirror.save(extra,{'status':'DONE'})
            with self.assertRaisesRegex(ValueError,'extra=.*batches/foreign/upload-receipt.json'):
                mac.prepare_state(new,old,'a'*40,c)
            self.assertFalse((new/'cutover.json').exists());extra.unlink()
            mac.prepare_state(new,old,'a'*40,c);saved=c.verify_marker(new)
            mac.prepare_state(new,old,'b'*40,c);self.assertEqual(c.verify_marker(new),saved)
            self.assertEqual(c.evidence(new),c.evidence(old));self.assertFalse((old/'cutover.json').exists())
            with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_BATCH'):w.mirror.check_prior_batches(new)
            (new/'data-cache/a.json').write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError,'ORIGINAL_MISMATCH'):c.verify_marker(new)

    def test_prepare_state_skips_legacy_when_marker_exists_and_rejects_symlink_before_cutover(self):
        mac=load('mac',ROOT/'deploy/mirror_weekly_macos.py')
        c=load('cutover',ROOT/'podcast/tools/lib/mirror_cutover.py')
        with tempfile.TemporaryDirectory() as d:
            temp=Path(d).resolve();real_old=temp/'archive/old';new=temp/'new';batch=real_old/'batches'/c.BATCH
            bytes_=b'original';sha=hashlib.sha256(bytes_).hexdigest()
            w.mirror.save(batch/'manifest.json',{'files':[{'relative_path':'a.json','bytes':len(bytes_),'sha256':sha}]})
            w.mirror.save(batch/'upload-intent.json',{'manifest_sha256':c.sha(batch/'manifest.json')})
            w.mirror.save(real_old/'state/ledger.json',{'keep':'original ledger'})
            (real_old/'data-cache').mkdir();(real_old/'data-cache/a.json').write_bytes(bytes_)
            shutil.copytree(real_old,new)
            link_parent=temp/'volumes';link_parent.mkdir();(link_parent/'jcv-code-dev').symlink_to(temp/'archive')
            symlink_old=link_parent/'jcv-code-dev/old'
            with self.assertRaisesRegex(ValueError,'UNSAFE_MAC_PATH'):mac.prepare_state(new,symlink_old,'a'*40,c)
            self.assertFalse((new/'cutover.json').exists())
            mac.prepare_state(new,real_old,'a'*40,c)
            saved=c.verify_marker(new)
            mac.prepare_state(new,symlink_old,'b'*40,c)
            mac.prepare_state(new,temp/'missing-legacy','c'*40,c)
            self.assertEqual(c.verify_marker(new),saved)

    def test_readonly_report_requires_raw_bytes_and_exact_scope(self):
        r=load('report',ROOT/'podcast/tools/report-mirror-drive-readback.py')
        raw=b'raw';sha=hashlib.sha256(raw).hexdigest()
        source={'relative_path':'twse/test.json','bytes':len(raw),'sha256':sha,'mime':'application/json'}
        class Drive:
            def listing(self,ident):return {'files':[{'id':'twse','name':'twse'}] if ident==r.mirror.CACHE_ID else [{'id':'one','name':'test.json'}]}
            def metadata(self,ident):
                if ident=='twse':return {'id':ident,'title':ident,'parent_ids':[r.mirror.CACHE_ID],'mime_type':r.FOLDER}
                return {'id':ident,'name':'test.json','parent_ids':['twse'],'mime_type':'application/json','size':'3'}
            def raw(self,_):return raw
        drive=Drive()
        self.assertEqual(r.compare(drive,[source])['verified_files'],1)
        with patch.object(drive,'raw',side_effect=ValueError('RAW_BYTES_MISSING_OR_LIMIT')):
            self.assertEqual(r.compare(drive,[source])['readback_basis'],'KEEP_UNKNOWN')
        with patch.object(drive,'raw',return_value=b'bad'):
            self.assertEqual(r.compare(drive,[source])['verified_files'],0)


# JP-96 restart proof: each step is a new Python process entering the real CLI main() of
# resolve / blocked-data-mirror / weekly-market on one synthetic SSD root. Only external
# I/O, wall time, host gate and the uploader launcher are fakes; nothing reaches the network.
JP96_CHILD = r"""
import datetime as real_dt, importlib.util, json, os, subprocess, sys, types
from pathlib import Path
from unittest.mock import patch
cfg = json.loads(Path(sys.argv[1]).read_text())
root = Path(cfg['root']); repo = Path(cfg['repo'])
def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path); m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m); return m
def fixed(module):
    when = real_dt.datetime.fromisoformat(cfg['now'])
    class Fixed(real_dt.datetime):
        @classmethod
        def now(cls, tz=None): return when.astimezone(tz) if tz else when.replace(tzinfo=None)
    shim = types.ModuleType('dt'); shim.__dict__.update(real_dt.__dict__); shim.datetime = Fixed; module.dt = shim
def pin(mirror):
    c = mirror.cutover_module(); c.MANIFEST_SHA256 = cfg['manifest_sha256']; c.INTENT_SHA256 = cfg['intent_sha256']
def launcher(mirror):
    def run(args, **kwargs):
        # JP-22: the only subprocess is the release's own Drive API uploader.
        if args[1:4] != ['-I', str(mirror.UPLOADER), 'upload'] or args[4] != '--manifest': raise AssertionError('UNEXPECTED_SUBPROCESS')
        batch = Path(args[5]).parent; manifest = mirror.load_state(batch/'manifest.json')
        with open(cfg['launch_log'], 'a') as out:
            out.write(json.dumps({'entry': cfg['entry'], 'batch': batch.name,
                                  'files': [r['relative_path'] for r in manifest['files']]})+'\n')
        mirror.save(batch/'upload-receipt.json', {'status': 'DONE', 'files': [
            {**r, 'readback_sha256': r['sha256'], 'mime_type': r['mime'], 'file_id': 'id-'+r['relative_path'],
             'parent_id': mirror.CACHE_ID} for r in manifest['files']]})
        return subprocess.CompletedProcess(args, 0)
    return run
paths = {'launcher': Path(cfg['launcher']), 'coordination': root/'coordination.md', 'tracking': Path(cfg['tracking'])}
deny = patch('urllib.request.urlopen', side_effect=AssertionError('TEST_NETWORK_FORBIDDEN')); deny.start()
if cfg['entry'] == 'resolve':
    r = load('jp96_resolve', repo/'podcast/tools/report-mirror-drive-readback.py'); pin(r.mirror)
    class Drive:
        folders = {r.mirror.CACHE_ID: [{'id': 'twse-folder', 'name': 'twse'}], 'twse-folder': []}
        def listing(self, ident): return {'completeness': 'declared_complete', 'files': self.folders[ident]}
        def metadata(self, ident): return {'id': ident, 'name': 'twse', 'parent_ids': [r.mirror.CACHE_ID], 'mime_type': r.FOLDER}
        def raw(self, meta): raise AssertionError('NO_RAW_FOR_ABSENT')
        def close(self): pass
    real_load = r.load
    sys.argv = ['report-mirror-drive-readback.py', '--resolve-root', str(root), '--commit', '--owner-approval', cfg['approval']]
    with patch.object(r.mirror, 'require_development_host'), \
         patch.object(r, 'load', side_effect=lambda rel: types.SimpleNamespace(NativeDrive=Drive) if rel == 'lib/drive-native-adapter.py' else real_load(rel)):
        if cfg.get('crash'):
            # Hard kill at the commit point: no finally blocks, temp file left behind.
            with patch.object(r.os, 'link', side_effect=lambda *a: os._exit(137)): code = r.main()
        else: code = r.main()
elif cfg['entry'] == 'mirror':
    mirror = load('jp96_mirror', repo/'podcast/tools/blocked-data-mirror.py'); pin(mirror); fixed(mirror)
    compact = cfg['now'][:10].replace('-', '')
    class Transport:
        def fetch(self, url, form=None):
            if url == mirror.CALENDAR: raw = b'fixture calendar'
            elif '/T86?' in url: raw = json.dumps({'stat': 'OK', 'date': compact, 'fields': ['code'], 'data': [['2330']]}).encode()
            else: raw = b'conference-list'
            return raw, {'source_endpoint': url, 'fetched_at': cfg['now'], 'http_status': 200, 'error': None, 'sha256': mirror.digest(raw)}
    def helper(mode, file, arg):
        if mode == 'calendar': return {'is_trading_day': True}
        if mode == 'tracking': return [{'stock_id': '2330'}]
        return []
    sys.argv = ['blocked-data-mirror.py', '--root', str(root), '--upload', '--content-root', cfg['content'], '--feed-runs-root', cfg['feed_runs']]
    with patch.object(mirror, 'require_development_host'), patch.object(mirror, 'workspace_paths', return_value=paths), \
         patch.object(mirror, 'helper', side_effect=helper), patch.object(mirror.market, 'Transport', Transport), \
         patch('subprocess.run', side_effect=launcher(mirror)):
        code = mirror.main()
else:
    tests = load('jp96_fixtures', cfg['test_file']); weekly = load('jp96_weekly', repo/'podcast/tools/weekly-market-materials.py')
    pin(weekly.mirror); fixed(weekly); day = cfg['now'][:10]
    transport = tests.FixtureTransport({day: tests.pair(day, [('2330', '10', '100', '-100'), ('2317', '20', '-50', '50')])})
    sys.argv = ['weekly-market-materials.py', '--root', str(root), '--date', day, '--upload']
    with patch.object(weekly.mirror, 'require_development_host'), patch.object(weekly.mirror, 'workspace_paths', return_value=paths), \
         patch.object(weekly.market, 'Transport', lambda: transport), patch('subprocess.run', side_effect=launcher(weekly.mirror)):
        code = weekly.main()
sys.exit(code or 0)
"""


class OldBatchResolution(unittest.TestCase):
    """JP-96: close only the pinned 11/23 batch from a fresh fake-Drive readback; never resend."""
    DATA=('twse/MI_INDEX-20261123.json','twse/T86-20261123.json',
          'weekly/2026-11-23/through-2026-11-23.json','weekly/2026-11-23/through-2026-11-23.md')
    APPROVED_AT='2026-12-04T12:05:00+08:00'

    def setUp(self):
        self.r=load('report_jp96',ROOT/'podcast/tools/report-mirror-drive-readback.py')
        self.mirror=self.r.mirror;self.cutover=self.r.cutover
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup)
        self.root=root=Path(temp.name)/'state';self.batch=root/'batches'/self.cutover.BATCH
        self.originals={};files=[]
        for name in self.DATA:
            data_raw=('{"fixture":"'+name+'"}').encode()
            meta_raw=json.dumps({'source':name,'sha256':self.mirror.digest(data_raw),'bytes':len(data_raw),'error':None}).encode()
            for rel,raw in ((name,data_raw),(name+'.meta.json',meta_raw)):
                path=root/'data-cache'/rel;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(raw)
                self.originals[rel]=raw
                files.append({'relative_path':rel,'local_path':str(path.resolve()),'bytes':len(raw),'sha256':self.mirror.digest(raw),
                              'mime':self.mirror.mime_for(rel),'valid_original':'.meta' not in rel})
        self.files=files
        self.mirror.save(self.batch/'manifest.json',{'allowed_root':self.mirror.CACHE_ID,'files':files,
                                                     'receipt':str(self.batch/'upload-receipt.json')})
        self.mirror.save(self.batch/'upload-intent.json',{'started_at':'2026-11-23T18:20:01+08:00','attempt':'upload-attempt-x',
            'attempt_count':1,'manifest_sha256':self.cutover.sha(self.batch/'manifest.json')})
        self.raw_manifest=(self.batch/'manifest.json').read_bytes();self.raw_intent=(self.batch/'upload-intent.json').read_bytes()
        self.pins={'MANIFEST_SHA256':self.cutover.sha(self.batch/'manifest.json'),'INTENT_SHA256':self.cutover.sha(self.batch/'upload-intent.json')}
        # Pin the synthetic batch identity on every module instance both producers use.
        weekly_cutover=w.mirror.cutover_module()
        for module in {id(self.cutover):self.cutover,id(weekly_cutover):weekly_cutover}.values():
            patcher=patch.multiple(module,**self.pins);patcher.start();self.addCleanup(patcher.stop)
        evidence=self.cutover.evidence(root)
        self.mirror.save(root/'cutover.json',{'schema':self.cutover.SCHEMA,'legacy_evidence':evidence})
        (root/'mirror.lock').write_bytes(b'');self.raw_lock=(root/'mirror.lock').stat()
        self.approval={'batch':self.cutover.BATCH,'manifest_sha256':self.pins['MANIFEST_SHA256'],
                       'intent_sha256':self.pins['INTENT_SHA256'],'approved_at':self.APPROVED_AT,
                       'source':'fixture prod-request HA ruling','quote':'fixture: 全部確定不在就放棄，不重送'}
        self.drives=[];self.launches=[]

    def drive(self,present=(),folders=(),raw_fail=(),complete=True,metadata_fail=False,versioned=None):
        test=self
        class Drive:
            def __init__(self):
                self.nodes={};self.children={test.mirror.CACHE_ID:[]};test.drives.append(self)
                def folder(path):
                    if path=='.':return test.mirror.CACHE_ID
                    ident='folder-'+test.mirror.digest(path.encode())[:16]
                    if ident not in self.nodes:
                        parent=folder(str(Path(path).parent))
                        self.nodes[ident]={'id':ident,'name':Path(path).name,'parent_ids':[parent],'mime_type':test.r.FOLDER}
                        self.children[parent].append(ident);self.children[ident]=[]
                    return ident
                for path in folders:folder(path)
                for rel in present:
                    parent=folder(str(Path(rel).parent));ident='file-'+test.mirror.digest(rel.encode())[:16]
                    raw=test.originals[rel]
                    self.nodes[ident]={'id':ident,'name':Path(rel).name,'parent_ids':[parent],'mime_type':test.mirror.mime_for(rel),
                                       'size':str(len(raw)),'raw':raw,'rel':rel}
                    self.children[parent].append(ident)
                # Uploader collision rule: original name keeps other bytes, exact copy gets -sha256-<sha>.
                for rel,other in (versioned or {}).items():
                    node=self.nodes['file-'+test.mirror.digest(rel.encode())[:16]];path=Path(rel)
                    node['name']=path.stem+'-sha256-'+test.mirror.digest(node['raw'])+path.suffix
                    meta=other if isinstance(other,dict) else {'raw':node['raw'] if other is None else other}
                    raw=meta['raw'];ident='orig-'+node['id']
                    self.nodes[ident]={**node,'id':ident,'name':path.name,'size':str(len(raw)),'rel':rel+'#orig',**meta}
                    self.children[node['parent_ids'][0]].insert(0,ident)
            def listing(self,ident):
                return {'completeness':'declared_complete' if complete else None,
                        'files':[{'id':child,'name':self.nodes[child]['name']} for child in self.children[ident]]}
            def metadata(self,ident):
                if metadata_fail:raise RuntimeError('DRIVE_TOOL_ERROR')
                return {k:v for k,v in self.nodes[ident].items() if k not in ('raw','rel')}
            def raw(self,meta):
                node=self.nodes[meta['id']]
                if node['rel'] in raw_fail:raise ValueError('RAW_SIZE_MISMATCH_OR_LIMIT')
                return node['raw']
            def close(self):pass
        return Drive

    def resolve(self,factory,commit=True,approval='default'):
        return self.r.resolve(self.root,factory,commit,self.approval if approval=='default' else approval)

    def launcher(self,batch):
        def run(args,**kwargs):
            self.launches.append(batch.name)
            manifest=self.mirror.load_state(batch/'manifest.json')
            self.mirror.save(batch/'upload-receipt.json',{'status':'DONE','files':[
                {**row,'readback_sha256':row['sha256'],'mime_type':row['mime'],'file_id':'id-'+row['relative_path'],
                 'parent_id':self.mirror.CACHE_ID} for row in manifest['files']]})
            return subprocess.CompletedProcess(args,0)
        return run

    def natural_upload(self,module,name):
        """Both producers' next slot: resume_scheduled_upload, then upload of the fresh batch."""
        self.assertIsNone(module.resume_scheduled_upload(self.root,{}))
        batch=self.root/'batches'/name;batch.mkdir(parents=True)
        with patch('subprocess.run',side_effect=self.launcher(batch)):
            value=module.upload(self.root,batch,{'launcher':Path(__file__),'coordination':self.root/'coordination'})
        return batch,value

    def assert_untouched(self):
        self.assertEqual((self.batch/'manifest.json').read_bytes(),self.raw_manifest)
        self.assertEqual((self.batch/'upload-intent.json').read_bytes(),self.raw_intent)
        self.assertEqual({rel:(self.root/'data-cache'/rel).read_bytes() for rel in self.originals},self.originals)
        self.cutover.verify_marker(self.root)
        self.assertEqual(list(self.batch.glob('.resolution-*')),[])

    def test_all_present_registers_exact_receipt_without_upload(self):
        factory=self.drive(present=list(self.originals))
        result=self.resolve(factory)
        self.assertEqual((result['status'],result['committed']),('RECEIPT',True))
        receipt=self.mirror.load_state(self.batch/'upload-receipt.json')
        self.assertTrue(self.mirror.validate_upload(receipt,self.files))
        self.assertFalse((self.batch/self.mirror.ABANDON_RECORD).exists());self.assert_untouched()
        for module in (self.mirror,w.mirror):
            self.assertIsNone(module.check_prior_batches(self.root))
            self.assertEqual(module.pending_uploads(self.root)['pending'],{})
        _,value=self.natural_upload(self.mirror,'weekly-20261207T182000000000+0800')
        self.assertEqual(value,{'status':'NO_NEW_FILES'});self.assertEqual(self.launches,[])
        self.assertEqual(self.resolve(self.drive(present=list(self.originals)))['status'],'ALREADY_RECEIPTED')
        self.assertEqual(len(self.drives),1)

    def test_all_present_accepts_uploader_sha_version_beside_different_original(self):
        mi,weekly='twse/MI_INDEX-20261123.json','weekly/2026-11-23/through-2026-11-23.md'
        # One collision with a provable size difference, one with equal size but a different raw SHA.
        factory=self.drive(present=list(self.originals),versioned={mi:b'{"other":"bytes"}',weekly:bytes(len(self.originals[weekly]))})
        result=self.resolve(factory)
        self.assertEqual((result['status'],result['committed']),('RECEIPT',True))
        rows={row['relative_path']:row for row in result['readback_report']['files']}
        self.assertEqual(sorted(item['status'] for item in rows[mi]['candidates']),['RAW_VERIFIED','SIZE_OR_MIME_MISMATCH'])
        self.assertEqual(sorted(item['status'] for item in rows[weekly]['candidates']),['RAW_MISMATCH','RAW_VERIFIED'])
        receipt=self.mirror.load_state(self.batch/'upload-receipt.json')
        self.assertTrue(self.mirror.validate_upload(receipt,self.files))
        self.assertTrue(next(row for row in receipt['files'] if row['relative_path']==mi)['file_id'].startswith('file-'))
        self.assertIsNone(self.mirror.check_prior_batches(self.root));self.assert_untouched()

    def test_all_absent_abandons_without_resend_and_new_data_continues(self):
        # Real 12/4 shape: twse/ exists without the files; weekly/2026-11-23 parent is absent.
        result=self.resolve(self.drive(folders=['twse','weekly']))
        self.assertEqual((result['status'],result['committed']),('ABANDON',True))
        statuses=[row['status'] for row in result['readback_report']['files']]
        self.assertEqual(sorted(set(statuses)),['FILE_ABSENT','PARENT_ABSENT']);self.assertEqual(len(statuses),8)
        record=self.mirror.load_state(self.batch/self.mirror.ABANDON_RECORD)
        self.assertEqual(record['status'],self.cutover.ABANDONED);self.assertNotEqual(record['status'],'DONE')
        self.assertEqual(record['owner_approval'],self.approval)
        self.assertEqual([row['relative_path'] for row in record['suppressed']],[row['relative_path'] for row in self.files])
        self.assertFalse((self.batch/'upload-receipt.json').exists());self.assert_untouched()
        for module in (self.mirror,w.mirror):
            self.assertIsNone(module.check_prior_batches(self.root))
            self.assertEqual(module.pending_uploads(self.root)['pending'],{})
        self.assertEqual(self.mirror.load_state(self.root/'state/uploads.json')['done'],{})
        # A newer date still flows through the real pending scan and upload.
        fresh=b'{"fresh":"20261207"}'
        self.mirror.record(self.root/'data-cache','twse/T86-20261207.json',fresh,{'source_endpoint':'fixture','data_date':'2026-12-07'})
        batch,value=self.natural_upload(w.mirror,'weekly-20261207T182000000000+0800')
        self.assertEqual(value['status'],'DONE');self.assertEqual(self.launches,[batch.name])
        sent={row['relative_path'] for row in self.mirror.load_state(batch/'manifest.json')['files']}
        self.assertEqual(sent,{'twse/T86-20261207.json','twse/T86-20261207.json.meta.json'})
        self.assertFalse(sent&set(self.originals))
        self.assertEqual(self.mirror.load_state(batch/'upload-intent.json')['attempt_count'],1)
        # The old batch itself can never be uploaded directly either.
        with patch('subprocess.run',side_effect=AssertionError('no launcher')):
            with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_UPLOAD_READBACK_REQUIRED'):
                self.mirror.upload(self.root,self.batch,{'launcher':Path(__file__),'coordination':self.root/'coordination'})
        _,value=self.natural_upload(self.mirror,'weekly-20261208T182000000000+0800')
        self.assertEqual(value,{'status':'NO_NEW_FILES'});self.assertEqual(len(self.launches),1)
        self.assertEqual(self.resolve(self.drive())['status'],'ALREADY_ABANDONED');self.assertEqual(len(self.drives),1)
        self.assert_untouched()

    def test_other_outcomes_keep_unknown_and_never_commit(self):
        mi='twse/MI_INDEX-20261123.json'
        cases={'partial':dict(present=[mi,mi+'.meta.json'],folders=['twse','weekly']),
               'zero_verified_not_all_absent':dict(present=[mi],folders=['weekly'],raw_fail=[mi]),
               'raw_over_limit':dict(present=list(self.originals),raw_fail=[mi]),
               'listing_incomplete':dict(folders=['twse'],complete=False),
               'lookup_failed':dict(present=list(self.originals),metadata_fail=True),
               'version_other_unreadable':dict(present=list(self.originals),versioned={mi:bytes(len(self.originals[mi]))},raw_fail=[mi+'#orig']),
               'version_double_exact':dict(present=list(self.originals),versioned={mi:None}),
               # Weak or contradicting evidence about the other candidate is not proof of other bytes.
               'version_other_raw_truncated':dict(present=list(self.originals),versioned={mi:{
                   'raw':b'{','size':str(len(self.originals[mi]))}}),
               'version_other_provider_sha_conflict':dict(present=list(self.originals),versioned={mi:{
                   'raw':bytes(len(self.originals[mi])),'sha256_checksum':'0'*64}}),
               'version_other_size_invalid':dict(present=list(self.originals),versioned={mi:{
                   'raw':b'x','size':'-5'}}),
               # Size differs but MIME is missing: no evidence it is the same original type; never DONE.
               'version_other_size_differs_mime_missing':dict(present=list(self.originals),versioned={mi:{
                   'raw':b'{"other":"bytes"}','mime_type':None}})}
        for name,options in cases.items():
            with self.subTest(name):
                result=self.resolve(self.drive(**options))
                self.assertEqual((result['status'],result['committed']),('KEEP_UNKNOWN',False))
                self.assertFalse((self.batch/'upload-receipt.json').exists())
                self.assertFalse((self.batch/self.mirror.ABANDON_RECORD).exists())
                with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED'):
                    self.mirror.check_prior_batches(self.root)
                self.assert_untouched()
        with self.assertRaisesRegex(ValueError,'OWNER_APPROVAL_REQUIRED'):
            self.resolve(self.drive(),approval={**self.approval,'batch':'weekly-other'})
        self.assertEqual(len(self.drives),len(cases))
        # Read-only by default: a clean all-absent readback writes nothing without --commit,
        # including the shared lock (opened, never created or written).
        before=sorted((str(p.relative_to(self.root)),p.stat().st_size,p.stat().st_mtime_ns) for p in self.root.rglob('*') if p.is_file())
        self.assertEqual(self.resolve(self.drive(),commit=False)['committed'],False)
        after=sorted((str(p.relative_to(self.root)),p.stat().st_size,p.stat().st_mtime_ns) for p in self.root.rglob('*') if p.is_file())
        self.assertEqual(after,before);self.assertEqual((self.root/'mirror.lock').stat().st_ino,self.raw_lock.st_ino)
        (self.root/'mirror.lock').unlink();count=len(self.drives)
        with self.assertRaisesRegex(ValueError,'MIRROR_LOCK_MISSING'):self.resolve(self.drive(),commit=False)
        self.assertFalse((self.root/'mirror.lock').exists());self.assertEqual(len(self.drives),count)
        (self.root/'mirror.lock').write_bytes(b'')
        # Only the pinned batch: another unknown batch stays blocked, a stray record fails closed.
        self.assertTrue(self.resolve(self.drive())['committed'])
        other=self.root/'batches/weekly-20261124T182000000000+0800'
        self.mirror.save(other/'manifest.json',{'files':[]});self.mirror.save(other/'upload-intent.json',{'manifest_sha256':'x'})
        with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED: .*20261124'):
            self.mirror.check_prior_batches(self.root)
        (other/self.mirror.ABANDON_RECORD).write_bytes((self.batch/self.mirror.ABANDON_RECORD).read_bytes())
        with self.assertRaisesRegex(ValueError,'ABANDON_RECORD_UNSUPPORTED_BATCH'):self.mirror.pending_uploads(self.root)
        shutil.rmtree(other)
        record=self.mirror.load_state(self.batch/self.mirror.ABANDON_RECORD)
        self.mirror.save(self.batch/self.mirror.ABANDON_RECORD,{**record,'suppressed':record['suppressed'][:4]})
        for gate in (self.mirror.pending_uploads,self.mirror.check_prior_batches):
            with self.assertRaisesRegex(ValueError,'ABANDON_RECORD_INVALID'):gate(self.root)

    def test_interrupted_commit_reruns_to_one_result_without_upload(self):
        with patch('subprocess.run',side_effect=AssertionError('resolution never launches an uploader')):
            with patch.object(self.r.os,'link',side_effect=OSError('fixture crash before commit')):
                with self.assertRaises(OSError):self.resolve(self.drive(folders=['twse']))
            self.assertFalse((self.batch/self.mirror.ABANDON_RECORD).exists())
            with self.assertRaisesRegex(ValueError,'UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED'):
                self.mirror.check_prior_batches(self.root)
            self.assert_untouched()
            first=self.resolve(self.drive(folders=['twse']))
            self.assertEqual((first['status'],first['committed']),('ABANDON',True))
            raw=(self.batch/self.mirror.ABANDON_RECORD).read_bytes()
            for _ in range(2):
                self.assertEqual(self.resolve(self.drive(folders=['twse']))['status'],'ALREADY_ABANDONED')
            self.assertEqual(len(self.drives),2)
            self.assertEqual((self.batch/self.mirror.ABANDON_RECORD).read_bytes(),raw)
            self.assertEqual(sorted(p.name for p in self.batch.iterdir()),
                             sorted(['manifest.json','upload-intent.json',self.mirror.ABANDON_RECORD]))
        self.assertIsNone(self.mirror.check_prior_batches(self.root));self.assert_untouched()

    def test_restart_through_real_entries_sends_old_zero_and_new_once(self):
        """Pending old rows → blocked slot → crash at commit → resume → mirror and weekly in new processes."""
        base=self.root.parent;log=base/'launches.jsonl';approval=base/'approval.json'
        (base/'content').mkdir();(base/'feed-runs').mkdir()
        approval.write_text(json.dumps(self.approval,ensure_ascii=False))
        self.assertEqual(set(self.mirror.pending_uploads(self.root)['pending']),set(self.originals))
        def run(entry,now=None,**extra):
            cfg={'entry':entry,'now':now,'root':str(self.root),'repo':str(ROOT),'test_file':str(Path(__file__).resolve()),
                 'launch_log':str(log),'launcher':str(Path(__file__).resolve()),'tracking':str(base/'tracking.md'),
                 'content':str(base/'content'),'feed_runs':str(base/'feed-runs'),'approval':str(approval),
                 **{k.lower():v for k,v in self.pins.items()},**extra}
            path=base/(entry+'-cfg.json');path.write_text(json.dumps(cfg))
            return subprocess.run([sys.executable,'-B','-c',JP96_CHILD,str(path)],capture_output=True,text=True,timeout=120)
        def launches():
            return [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
        blocked=run('mirror','2026-12-07T18:10:00+08:00')
        self.assertNotEqual(blocked.returncode,0);self.assertIn('UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED',blocked.stderr)
        crashed=run('resolve',crash=True)
        self.assertEqual(crashed.returncode,137,crashed.stderr)
        self.assertFalse((self.batch/self.mirror.ABANDON_RECORD).exists())
        self.assertEqual(len(list(self.batch.glob('.resolution-*'))),1)  # stale temp is inert
        blocked=run('weekly','2026-12-07T18:20:00+08:00')
        self.assertNotEqual(blocked.returncode,0);self.assertIn('UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED',blocked.stderr)
        resumed=run('resolve')
        self.assertEqual(resumed.returncode,0,resumed.stderr);self.assertEqual(json.loads(resumed.stdout)['status'],'ABANDON')
        self.assertEqual(launches(),[])
        for entry,now in (('mirror','2026-12-07T18:40:00+08:00'),('weekly','2026-12-07T18:50:00+08:00'),
                          ('mirror','2026-12-07T19:10:00+08:00'),('weekly','2026-12-07T19:20:00+08:00')):
            with self.subTest(entry=entry,now=now):
                done=run(entry,now);self.assertEqual(done.returncode,0,done.stderr)
        again=run('resolve');self.assertEqual(json.loads(again.stdout)['status'],'ALREADY_ABANDONED')
        sent=launches()
        self.assertEqual([row['entry'] for row in sent],['mirror','weekly'])  # restarts send nothing again
        files=[name for row in sent for name in row['files']]
        self.assertEqual(len(files),len(set(files)));self.assertFalse(set(files)&set(self.originals))
        self.assertIn('twse/T86-20261207.json',sent[0]['files'])
        self.assertIn('twse/MI_INDEX-20261207.json',sent[1]['files'])
        self.assertIn('weekly/2026-12-07/through-2026-12-07.json',sent[1]['files'])
        self.assertFalse(set(self.mirror.pending_uploads(self.root)['pending'])&set(self.originals))
        self.assertEqual(self.mirror.pending_uploads(self.root)['pending'],{})
        self.assertEqual((self.batch/'manifest.json').read_bytes(),self.raw_manifest)
        self.assertEqual((self.batch/'upload-intent.json').read_bytes(),self.raw_intent)
        self.assertEqual({rel:(self.root/'data-cache'/rel).read_bytes() for rel in self.originals},self.originals)

class WeeklyRecoveryTests(unittest.TestCase):
    """JP-133: crash recovery for orphan raw files and catch-up failure deferral."""
    FAKE_ROWS = [
        ('9999', '假股甲', '100', '2000', '-1000'),
        ('9998', '假股乙', '50', '-1500', '800'),
        ('9997', '假股丙', '25', '600', '400'),
    ]

    def setUp(self):
        deny = patch('urllib.request.urlopen', side_effect=AssertionError('TEST_NETWORK_FORBIDDEN'))
        deny.start()
        self.addCleanup(deny.stop)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)

    @classmethod
    def fake_pair(cls, day, rows=None):
        rows = cls.FAKE_ROWS if rows is None else rows
        compact = day.replace('-', '')
        mi = {'stat': 'OK', 'date': compact, 'tables': [
            {'title': '價格指數(臺灣證券交易所)', 'fields': ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數', '漲跌百分比(%)'],
             'data': [['fixture', '100', '+', '1', '1']]},
            {'fields': ['類型', '股票'], 'data': [['上漲', '3']]},
            {'fields': ['成交統計', '成交金額(元)'], 'data': [['一般股票', '1000']]},
            {'fields': ['證券代號', '收盤價'], 'data': [[code, price] for code, _name, price, _f, _t in rows]}]}
        flow = {'stat': 'OK', 'date': compact,
                'fields': ['證券代號', '證券名稱', '外陸資買賣超股數(不含外資自營商)', '投信買賣超股數'],
                'data': [[code, name, foreign, trust] for code, name, _p, foreign, trust in rows]}
        return {'MI_INDEX': json.dumps(mi, ensure_ascii=False).encode(),
                'T86': json.dumps(flow, ensure_ascii=False).encode()}

    @staticmethod
    def deterministic_transport(days, fetched_at_by_day=None):
        class DeterministicTransport:
            def __init__(self):
                self.calls = []
            def fetch(self, url, form=None):
                self.calls.append(url)
                kind = 'MI_INDEX' if '/MI_INDEX?' in url else 'T86'
                compact = m.urllib.parse.parse_qs(m.urllib.parse.urlparse(url).query)['date'][0]
                day = m.dt.datetime.strptime(compact, '%Y%m%d').date().isoformat()
                if day not in days:
                    raise AssertionError('UNEXPECTED_FETCH_DAY: ' + day)
                raw = days[day][kind]
                stamp = (fetched_at_by_day or {}).get(day, day + 'T18:30:00+08:00')
                return raw, {'source_endpoint': url, 'fetched_at': stamp, 'http_status': 200,
                             'error': None, 'bytes': len(raw), 'sha256': m.hashlib.sha256(raw).hexdigest()}
        return DeterministicTransport()

    @staticmethod
    def snapshot_root(root):
        cache = root / 'data-cache'
        files = {str(p.relative_to(cache)): p.read_bytes()
                 for p in sorted(cache.rglob('*')) if p.is_file()}
        uploads_path = root / 'state/uploads.json'
        uploads = None
        if uploads_path.exists():
            prefix = str(root.resolve())
            uploads = json.loads(uploads_path.read_text(encoding='utf-8').replace(prefix, '<ROOT>'))
        tmps = [str(p.relative_to(root)) for p in sorted(root.rglob('*.tmp'))]
        return files, uploads, tmps

    class _SimulatedKill(BaseException):
        pass

    @classmethod
    def _run_with_real_write_kill(cls, fn, kill_at=None):
        """Intercept real Path.open (write/create/append) and os.replace without copying mirror helpers."""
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
                result = self._stream.__exit__(exc_type, exc, tb)
                if exc_type is None:
                    tick()
                return result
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

    def test_kill_after_every_file_write_recovers_byte_identical(self):
        days = {d: self.fake_pair(d) for d in ('2026-11-02', '2026-11-03', '2026-11-04')}
        clock = m.dt.datetime.fromisoformat('2026-11-04T18:30:00+08:00')
        baseline_root = self.base / 'baseline'
        baseline_result = w.collect(baseline_root, '2026-11-04', self.deterministic_transport(days), now=clock)
        self.assertIsNone(baseline_result['error'])
        base_files, base_uploads, base_tmps = self.snapshot_root(baseline_root)
        self.assertEqual(base_tmps, [])

        probe_root = self.base / 'probe'
        _, total_writes = self._run_with_real_write_kill(
            lambda: w.collect(probe_root, '2026-11-04', self.deterministic_transport(days), now=clock))
        self.assertGreaterEqual(total_writes, 18)

        for kill_at in range(1, total_writes + 1):
            with self.subTest(kill_at=kill_at):
                cut_root = self.base / f'cut-{kill_at}'
                with self.assertRaises(self._SimulatedKill):
                    self._run_with_real_write_kill(
                        lambda: w.collect(cut_root, '2026-11-04', self.deterministic_transport(days), now=clock),
                        kill_at=kill_at)
                mid = w.mirror.pending_uploads(cut_root)
                mid_gaps = {g['relative_path'] for g in mid.get('gaps', []) if g.get('error') == 'UNATTRIBUTED_ORIGINAL'}
                cut_cache = cut_root / 'data-cache'
                if cut_cache.exists():
                    for f in sorted(cut_cache.rglob('*')):
                        if not f.is_file() or f.name.endswith('.tmp'):
                            continue
                        rel = str(f.relative_to(cut_cache))
                        if not w.mirror.requires_sidecar(rel):
                            continue
                        raw = f.read_bytes()
                        if w.mirror.has_matching_sidecar(f, raw, w.mirror.digest(raw)):
                            self.assertIn(rel, mid['pending'])
                            self.assertNotIn(rel, mid_gaps)
                        else:
                            self.assertNotIn(rel, mid['pending'])
                            self.assertIn(rel, mid_gaps)
                resumed = w.collect(cut_root, '2026-11-04', self.deterministic_transport(days), now=clock)
                self.assertIsNone(resumed['error'])
                self.assertEqual(resumed['status'], baseline_result['status'])
                got_files, got_uploads, got_tmps = self.snapshot_root(cut_root)
                self.assertEqual(got_tmps, [])
                self.assertEqual(sorted(got_files), sorted(base_files))
                for rel in base_files:
                    self.assertEqual(got_files[rel], base_files[rel], f'byte mismatch at {rel} after kill #{kill_at}')
                self.assertEqual(got_uploads, base_uploads)

    def test_kill_after_every_write_during_final_failure_recovery(self):
        mon, tue = '2026-11-02', '2026-11-03'
        data = {mon: self.fake_pair(mon), tue: self.fake_pair(tue)}
        tue_clock = m.dt.datetime.fromisoformat('2026-11-03T18:30:00+08:00')

        def seed_mon_final(root):
            class FailAll:
                def fetch(self, url, form=None):
                    return b'<html>Access Denied</html>', {
                        'source_endpoint': url, 'fetched_at': '2026-11-02T20:50:00+08:00',
                        'http_status': 403, 'content_type': 'text/html', 'error': 'Access Denied'}
            w.collect(root, mon, FailAll(), now=m.dt.datetime.fromisoformat('2026-11-02T20:50:00+08:00'))

        baseline_root = self.base / 'ff-baseline'
        seed_mon_final(baseline_root)
        baseline_result = w.collect(baseline_root, tue, self.deterministic_transport(data), now=tue_clock)
        self.assertIsNone(baseline_result['error'])
        base_files, base_uploads, base_tmps = self.snapshot_root(baseline_root)
        self.assertEqual(base_tmps, [])

        probe_root = self.base / 'ff-probe'
        seed_mon_final(probe_root)
        _, total_writes = self._run_with_real_write_kill(
            lambda: w.collect(probe_root, tue, self.deterministic_transport(data), now=tue_clock))
        self.assertGreaterEqual(total_writes, 10)

        for kill_at in range(1, total_writes + 1):
            with self.subTest(kill_at=kill_at):
                cut_root = self.base / f'ff-cut-{kill_at}'
                seed_mon_final(cut_root)
                with self.assertRaises(self._SimulatedKill):
                    self._run_with_real_write_kill(
                        lambda: w.collect(cut_root, tue, self.deterministic_transport(data), now=tue_clock),
                        kill_at=kill_at)
                mid = w.mirror.pending_uploads(cut_root)
                mid_gaps = {g['relative_path'] for g in mid.get('gaps', []) if g.get('error') == 'UNATTRIBUTED_ORIGINAL'}
                cut_cache = cut_root / 'data-cache'
                if cut_cache.exists():
                    for f in sorted(cut_cache.rglob('*')):
                        if not f.is_file() or f.name.endswith('.tmp'):
                            continue
                        rel = str(f.relative_to(cut_cache))
                        if not w.mirror.requires_sidecar(rel):
                            continue
                        raw = f.read_bytes()
                        if w.mirror.has_matching_sidecar(f, raw, w.mirror.digest(raw)):
                            self.assertIn(rel, mid['pending'])
                            self.assertNotIn(rel, mid_gaps)
                        else:
                            self.assertNotIn(rel, mid['pending'])
                            self.assertIn(rel, mid_gaps)
                resumed = w.collect(cut_root, tue, self.deterministic_transport(data), now=tue_clock)
                self.assertIsNone(resumed['error'])
                self.assertEqual(resumed['status'], 'WEEK_TO_DATE')
                got_files, got_uploads, got_tmps = self.snapshot_root(cut_root)
                self.assertEqual(got_tmps, [])
                self.assertEqual(list((cut_root / 'data-cache').rglob('*.orphan*')), [])
                self.assertEqual(sorted(got_files), sorted(base_files))
                for rel in base_files:
                    self.assertEqual(got_files[rel], base_files[rel], f'byte mismatch at {rel} after kill #{kill_at}')
                self.assertEqual(got_uploads, base_uploads)
                # Ensure a subsequent rerun with no network reuses cache cleanly with no new files.
                class Deny:
                    def fetch(self, *args, **kwargs):
                        raise AssertionError('MUST_REUSE_RECOVERED_FINAL_FAILURE')
                again = w.collect(cut_root, tue, Deny(), now=tue_clock)
                self.assertIsNone(again['error'])
                self.assertEqual(again['new_files'], [])

    def test_wednesday_catchup_bad_then_good_completes_full_week(self):
        root = self.base / 'wed-catchup'
        week = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']
        data = {d: self.fake_pair(d) for d in week}

        class WafTransport:
            def fetch(self, url, form=None):
                return b'<html>Access Denied</html>', {
                    'source_endpoint': url, 'fetched_at': '2026-11-04T18:30:00+08:00',
                    'http_status': 403, 'content_type': 'text/html', 'error': 'Access Denied'}

        r1 = w.collect(root, '2026-11-04', WafTransport(),
                       now=m.dt.datetime.fromisoformat('2026-11-04T18:30:00+08:00'))
        self.assertEqual(r1['error'], 'INCOMPLETE_TRADING_DAYS')
        for day in week[:3]:
            compact = day.replace('-', '')
            for name in ('MI_INDEX', 'T86'):
                self.assertFalse((root / 'data-cache/twse' / f'{name}-{compact}.json.meta.json').exists())
                self.assertTrue((root / 'state/failures/twse' / f'{name}-{compact}.json.meta.json').is_file())

        r2 = w.collect(root, '2026-11-04', self.deterministic_transport({d: data[d] for d in week[:3]}),
                       now=m.dt.datetime.fromisoformat('2026-11-04T19:00:00+08:00'))
        self.assertIsNone(r2['error'])
        self.assertEqual(r2['status'], 'WEEK_TO_DATE')
        self.assertEqual(r2['data_date'], '2026-11-04')

        r3 = w.collect(root, '2026-11-05', self.deterministic_transport({'2026-11-05': data['2026-11-05']}),
                       now=m.dt.datetime.fromisoformat('2026-11-05T18:30:00+08:00'))
        self.assertIsNone(r3['error'])
        r4 = w.collect(root, '2026-11-06', self.deterministic_transport({'2026-11-06': data['2026-11-06']}),
                       now=m.dt.datetime.fromisoformat('2026-11-06T18:30:00+08:00'))
        self.assertIsNone(r4['error'])
        self.assertEqual(r4['status'], 'FULL_WEEK')
        artifact = json.loads((root / 'data-cache/weekly/2026-11-02/through-2026-11-06.json').read_bytes())
        weekly = artifact['weekly_estimated_top10']
        self.assertTrue(weekly['full_week'])
        self.assertEqual(weekly['expected_trading_days'], [m.label(d) for d in week])

    def test_day_long_failure_finalizes_alerts_once_and_next_day_supersedes(self):
        for disable_alert in (False, True):
            with self.subTest(disable_alert=disable_alert):
                root = self.base / ('day-long-disabled' if disable_alert else 'day-long-enabled')
                env_file = self.base / f'fake-{disable_alert}.env'
                env_file.write_text('TELEGRAM_BOT_TOKEN=999999:FAKE-TOKEN\nTELEGRAM_CHAT_ID=-100999\n', encoding='utf-8')
                env_file.chmod(0o600)
                env = {'PODCAST_ENV_FILE': str(env_file)}
                if disable_alert:
                    env['PODCAST_DISABLE_TELEGRAM_ALERT'] = '1'
                mon, tue = '2026-11-02', '2026-11-03'
                mon_pair = self.fake_pair(mon)
                tue_pair = self.fake_pair(tue)
                sent = []

                def fake_send(*args, **kwargs):
                    sent.append((args, kwargs))
                    return {'outcome': 'sent', 'channel': 'telegram'}

                def run_cli(now_iso, transport):
                    clock = m.dt.datetime.fromisoformat(now_iso)
                    class FixedClock(m.dt.datetime):
                        @classmethod
                        def now(cls, tz=None):
                            return clock.astimezone(tz) if tz else clock.replace(tzinfo=None)
                    with patch.dict(w.mirror.telegram_alert.os.environ, env, clear=True), \
                         patch.object(w.mirror.telegram_alert, 'send_message', side_effect=fake_send), \
                         patch.object(w.mirror, 'require_development_host'), \
                         patch.object(w.market, 'Transport', lambda: transport), \
                         patch.object(w.dt, 'datetime', FixedClock), \
                         patch('sys.argv', ['weekly-market-materials.py', '--root', str(root), '--date', now_iso[:10]]), \
                         patch('sys.stdout', new_callable=io.StringIO):
                        return w.main()

                class FailAll:
                    def __init__(self):
                        self.calls = []
                    def fetch(self, url, form=None):
                        self.calls.append(url)
                        return b'<html>Access Denied</html>', {
                            'source_endpoint': url, 'fetched_at': '2026-11-02T18:20:00+08:00',
                            'http_status': 403, 'content_type': 'text/html', 'error': 'Access Denied'}

                mi_meta = root / 'data-cache/twse/MI_INDEX-20261102.json.meta.json'
                t86_meta = root / 'data-cache/twse/T86-20261102.json.meta.json'
                for hhmm in ('18:20', '18:50', '19:20', '19:50', '20:20'):
                    self.assertEqual(run_cli(f'{mon}T{hhmm}:00+08:00', FailAll()), 2)
                    self.assertFalse(mi_meta.exists())
                    self.assertFalse(t86_meta.exists())
                    self.assertEqual(len(sent), 0)

                self.assertEqual(run_cli(f'{mon}T20:50:00+08:00', FailAll()), 2)
                self.assertTrue(mi_meta.is_file())
                self.assertTrue(t86_meta.is_file())
                prior_mi = mi_meta.read_bytes()
                prior_t86 = t86_meta.read_bytes()
                self.assertEqual(json.loads(prior_mi)['status'], 'final_failure')
                self.assertEqual(json.loads(prior_t86)['status'], 'final_failure')
                expected_alerts = 0 if disable_alert else 1
                self.assertEqual(len(sent), expected_alerts)

                class MonFailTueGood:
                    def __init__(self):
                        self.mon_calls = 0
                    def fetch(self, url, form=None):
                        if '20261102' in url:
                            self.mon_calls += 1
                            return b'<html>Access Denied</html>', {
                                'source_endpoint': url, 'fetched_at': '2026-11-03T18:20:00+08:00',
                                'http_status': 403, 'content_type': 'text/html', 'error': 'Access Denied'}
                        kind = 'MI_INDEX' if '/MI_INDEX?' in url else 'T86'
                        raw = tue_pair[kind]
                        return raw, {'source_endpoint': url, 'fetched_at': '2026-11-03T18:20:00+08:00',
                                     'http_status': 200, 'error': None, 'bytes': len(raw),
                                     'sha256': m.hashlib.sha256(raw).hexdigest()}

                tue_first = MonFailTueGood()
                self.assertEqual(run_cli(f'{tue}T18:20:00+08:00', tue_first), 2)
                self.assertEqual(tue_first.mon_calls, 2)
                self.assertEqual(mi_meta.read_bytes(), prior_mi)
                self.assertEqual(t86_meta.read_bytes(), prior_t86)
                self.assertEqual(len(sent), expected_alerts)

                self.assertEqual(run_cli(f'{tue}T18:50:00+08:00',
                                         self.deterministic_transport({mon: mon_pair})), 0)
                self.assertEqual(mi_meta.read_bytes(), prior_mi)
                self.assertEqual(t86_meta.read_bytes(), prior_t86)
                for meta_path, prior in ((mi_meta, prior_mi), (t86_meta, prior_t86)):
                    marker = json.loads(meta_path.with_name(meta_path.name + '.superseded.json').read_bytes())
                    self.assertEqual(marker['status'], 'superseded')
                    self.assertEqual(marker['supersedes']['sha256'], m.hashlib.sha256(prior).hexdigest())
                weekly_out = json.loads((root / 'data-cache/weekly/2026-11-02/through-2026-11-03.json').read_bytes())
                self.assertEqual(weekly_out['weekly_estimated_top10']['status'], 'WEEK_TO_DATE')
                self.assertIsNotNone(weekly_out['weekly_estimated_top10']['data'])
                self.assertEqual(len(sent), expected_alerts)

                class Deny:
                    def fetch(self, *args, **kwargs):
                        raise AssertionError('MUST_REUSE_SUPERSEDED_CACHE')

                self.assertEqual(run_cli(f'{tue}T19:20:00+08:00', Deny()), 0)
                self.assertEqual(len(sent), expected_alerts)

    def test_monday_mi_broken_tuesday_both_good_alerts_not_increased(self):
        for disable_alert, mon_stays_broken in ((False, False), (False, True), (True, False), (True, True)):
            with self.subTest(disable_alert=disable_alert, mon_stays_broken=mon_stays_broken):
                root = self.base / f'mi-alert-{disable_alert}-{mon_stays_broken}'
                env_file = self.base / f'mi-alert-{disable_alert}-{mon_stays_broken}.env'
                env_file.write_text('TELEGRAM_BOT_TOKEN=999999:FAKE-TOKEN\nTELEGRAM_CHAT_ID=-100999\n', encoding='utf-8')
                env_file.chmod(0o600)
                env = {'PODCAST_ENV_FILE': str(env_file)}
                if disable_alert:
                    env['PODCAST_DISABLE_TELEGRAM_ALERT'] = '1'
                mon, tue = '2026-11-02', '2026-11-03'
                mon_pair = self.fake_pair(mon)
                tue_pair = self.fake_pair(tue)
                sent = []

                def fake_send(*args, **kwargs):
                    sent.append((args, kwargs))
                    return {'outcome': 'sent', 'channel': 'telegram'}

                def run_cli(now_iso, transport):
                    clock = m.dt.datetime.fromisoformat(now_iso)
                    class FixedClock(m.dt.datetime):
                        @classmethod
                        def now(cls, tz=None):
                            return clock.astimezone(tz) if tz else clock.replace(tzinfo=None)
                    with patch.dict(w.mirror.telegram_alert.os.environ, env, clear=True), \
                         patch.object(w.mirror.telegram_alert, 'send_message', side_effect=fake_send), \
                         patch.object(w.mirror, 'require_development_host'), \
                         patch.object(w.market, 'Transport', lambda: transport), \
                         patch.object(w.dt, 'datetime', FixedClock), \
                         patch('sys.argv', ['weekly-market-materials.py', '--root', str(root), '--date', now_iso[:10]]), \
                         patch('sys.stdout', new_callable=io.StringIO):
                        return w.main()

                class MiBrokenTransport:
                    def fetch(self, url, form=None):
                        if '/MI_INDEX?' in url and '20261102' in url:
                            return b'<html>Access Denied</html>', {
                                'source_endpoint': url, 'fetched_at': '2026-11-02T18:20:00+08:00',
                                'http_status': 403, 'content_type': 'text/html', 'error': 'Access Denied'}
                        compact = m.urllib.parse.parse_qs(m.urllib.parse.urlparse(url).query)['date'][0]
                        day = m.dt.datetime.strptime(compact, '%Y%m%d').date().isoformat()
                        kind = 'MI_INDEX' if '/MI_INDEX?' in url else 'T86'
                        raw = (mon_pair if day == mon else tue_pair)[kind]
                        return raw, {'source_endpoint': url, 'fetched_at': day + 'T18:20:00+08:00',
                                     'http_status': 200, 'error': None, 'bytes': len(raw),
                                     'sha256': m.hashlib.sha256(raw).hexdigest()}

                for hhmm in ('18:20', '18:50', '19:20', '19:50', '20:20'):
                    self.assertEqual(run_cli(f'{mon}T{hhmm}:00+08:00', MiBrokenTransport()), 2)
                    self.assertEqual(len(sent), 0)
                self.assertEqual(run_cli(f'{mon}T20:50:00+08:00', MiBrokenTransport()), 2)
                self.assertEqual(len(sent), 0 if disable_alert else 1)

                if mon_stays_broken:
                    for hhmm in ('18:20', '18:50', '19:20', '19:50', '20:20'):
                        self.assertEqual(run_cli(f'{tue}T{hhmm}:00+08:00', MiBrokenTransport()), 2)
                        self.assertEqual(len(sent), 0 if disable_alert else 1)
                    self.assertEqual(run_cli(f'{tue}T20:50:00+08:00', MiBrokenTransport()), 2)
                    expected_total = 0 if disable_alert else 2
                else:
                    self.assertEqual(run_cli(f'{tue}T18:20:00+08:00',
                                             self.deterministic_transport({mon: mon_pair, tue: tue_pair})), 0)
                    expected_total = 0 if disable_alert else 1
                self.assertEqual(len(sent), expected_total)
                self.assertLessEqual(len(sent), 2)

    def test_orphan_raw_different_from_official_archived_and_replaced(self):
        day = '2026-11-02'
        official = self.fake_pair(day)
        alt_rows = [('9999', '假股甲', '101', '2000', '-1000'), ('9998', '假股乙', '50', '-1500', '800')]
        for case, orphan_bytes in (('truncated', b'{"stat":"OK"'),
                                   ('different_json', self.fake_pair(day, alt_rows)['MI_INDEX'])):
            with self.subTest(case=case):
                root = self.base / f'orphan-{case}'
                raw_path = root / 'data-cache/twse/MI_INDEX-20261102.json'
                raw_path.parent.mkdir(parents=True, exist_ok=True)
                raw_path.write_bytes(orphan_bytes)
                orphan_sha = m.hashlib.sha256(orphan_bytes).hexdigest()
                orphan_backup = root / 'state/orphans/twse' / f'MI_INDEX-20261102.json.{orphan_sha}'

                res = w.collect(root, day, self.deterministic_transport({day: official}),
                                now=m.dt.datetime.fromisoformat('2026-11-02T18:30:00+08:00'))
                self.assertIsNone(res['error'])
                self.assertTrue(orphan_backup.is_file())
                self.assertEqual(orphan_backup.read_bytes(), orphan_bytes)
                self.assertEqual(list((root / 'data-cache').rglob('*.orphan*')), [])
                uploads = json.loads((root / 'state/uploads.json').read_text(encoding='utf-8'))
                self.assertFalse(any('orphan' in k for k in uploads['pending']))
                self.assertEqual(raw_path.read_bytes(), official['MI_INDEX'])
                meta = json.loads(raw_path.with_name(raw_path.name + '.meta.json').read_bytes())
                self.assertEqual(meta['sha256'], m.hashlib.sha256(official['MI_INDEX']).hexdigest())
                self.assertEqual(meta['bytes'], len(official['MI_INDEX']))

                class Deny:
                    def fetch(self, *args, **kwargs):
                        raise AssertionError('SHOULD_REUSE_REPLACED_MIRROR')

                again = w.collect(root, day, Deny(),
                                  now=m.dt.datetime.fromisoformat('2026-11-02T19:00:00+08:00'))
                self.assertIsNone(again['error'])
                self.assertEqual(again['new_files'], [])

    def test_orphan_raw_fetch_failure_never_uses_orphan_or_locks_invalid(self):
        root = self.base / 'orphan-fetch-fail'
        day = '2026-11-02'
        official = self.fake_pair(day)
        raw_path = root / 'data-cache/twse/MI_INDEX-20261102.json'
        raw_path.parent.mkdir(parents=True, exist_ok=True)
        raw_path.write_bytes(official['MI_INDEX'])
        orphan_sha = m.hashlib.sha256(official['MI_INDEX']).hexdigest()
        orphan_backup = root / 'state/orphans/twse' / f'MI_INDEX-20261102.json.{orphan_sha}'

        class Fail:
            def fetch(self, url, form=None):
                return b'<html>Access Denied</html>', {
                    'source_endpoint': url, 'fetched_at': '2026-11-02T20:50:00+08:00',
                    'http_status': 403, 'content_type': 'text/html', 'error': 'Access Denied'}

        r1 = w.collect(root, day, Fail(), now=m.dt.datetime.fromisoformat('2026-11-02T20:50:00+08:00'))
        self.assertEqual(r1['error'], 'INCOMPLETE_TRADING_DAYS')
        self.assertTrue(orphan_backup.is_file())
        self.assertEqual(orphan_backup.read_bytes(), official['MI_INDEX'])
        self.assertFalse(raw_path.exists())
        meta_path = raw_path.with_name(raw_path.name + '.meta.json')
        self.assertTrue(meta_path.is_file())
        self.assertEqual(json.loads(meta_path.read_bytes())['status'], 'final_failure')
        self.assertTrue((root / 'state/failures/twse/MI_INDEX-20261102.json.meta.json').is_file())
        self.assertFalse((root / 'data-cache/weekly').exists())
        uploads = json.loads((root / 'state/uploads.json').read_text(encoding='utf-8'))
        self.assertFalse(any('orphan' in k for k in uploads['pending']))

        r2 = w.collect(root, day, self.deterministic_transport({day: official}),
                       now=m.dt.datetime.fromisoformat('2026-11-03T18:30:00+08:00'))
        self.assertIsNone(r2['error'])
        self.assertTrue(meta_path.with_name(meta_path.name + '.superseded.json').is_file())
        self.assertTrue((root / 'data-cache/weekly').exists())
        self.assertEqual(list((root / 'data-cache').rglob('*.orphan*')), [])

    def test_existing_meta_invalid_stays_existing_mirror_invalid(self):
        day = '2026-11-02'
        official = self.fake_pair(day)
        raw = official['MI_INDEX']
        class Deny:
            def fetch(self, *args, **kwargs):
                raise AssertionError('MUST_NOT_REFETCH_WITH_EXISTING_META')

        for case in ('wrong_sha_and_endpoint', 'corrupt_meta_json'):
            with self.subTest(case=case):
                root = self.base / f'invalid-{case}'
                raw_path = root / 'data-cache/twse/MI_INDEX-20261102.json'
                raw_path.parent.mkdir(parents=True, exist_ok=True)
                raw_path.write_bytes(raw)
                # Pre-populate a valid T86 record so Deny proves MI_INDEX itself is never refetched.
                t86_url = dict((n, u) for n, u, _f in m.source_specs(day))['T86']
                t86_raw = official['T86']
                w.mirror.record(root / 'data-cache', 'twse/T86-20261102.json', t86_raw, {
                    'source_endpoint': t86_url, 'fetched_at': '2026-11-02T18:30:00+08:00',
                    'http_status': 200, 'error': None, 'data_date': day, 'date_label': m.label(day)})
                meta_path = raw_path.with_name(raw_path.name + '.meta.json')
                if case == 'wrong_sha_and_endpoint':
                    bad_meta = {'source_endpoint': 'wrong', 'fetched_at': '2026-11-02T18:30:00+08:00',
                                'bytes': len(raw), 'sha256': '0' * 64, 'error': None}
                    meta_path.write_text(json.dumps(bad_meta), encoding='utf-8')
                else:
                    meta_path.write_bytes(b'{broken')
                res = w.collect(root, day, Deny(),
                                now=m.dt.datetime.fromisoformat('2026-11-02T18:30:00+08:00'))
                self.assertEqual(res['error'], 'INCOMPLETE_TRADING_DAYS')
                self.assertTrue(any(str(g.get('error', '')).startswith('EXISTING_MIRROR_INVALID')
                                    for g in res['gaps']))

    def test_orphan_in_pending_uploads_final_slot_fail_upload_and_alert_succeed(self):
        day, next_day = '2026-11-02', '2026-11-03'
        orphan_bytes = self.fake_pair(day)['T86']
        orphan_sha = m.hashlib.sha256(orphan_bytes).hexdigest()
        for disable_alert in (False, True):
            with self.subTest(disable_alert=disable_alert):
                root = self.base / f'pending-orphan-{disable_alert}'
                raw_path = root / 'data-cache/twse/T86-20261102.json'
                raw_path.parent.mkdir(parents=True, exist_ok=True)
                raw_path.write_bytes(orphan_bytes)
                orphan_state = w.mirror.pending_uploads(root)
                self.assertNotIn('twse/T86-20261102.json', orphan_state['pending'])
                self.assertTrue(any(
                    g.get('error') == 'UNATTRIBUTED_ORIGINAL' and g.get('relative_path') == 'twse/T86-20261102.json'
                    for g in orphan_state.get('gaps', [])
                ))
                # Seed legacy pre-JP-135 stale pending row to keep verifying JP-133 eviction cleanup.
                orphan_state['pending']['twse/T86-20261102.json'] = {
                    'relative_path': 'twse/T86-20261102.json', 'local_path': str(raw_path.resolve()),
                    'bytes': len(orphan_bytes), 'sha256': orphan_sha,
                    'mime': 'application/json', 'valid_original': True,
                }
                w.mirror.save(root / 'state/uploads.json', orphan_state)
                self.assertIn('twse/T86-20261102.json', w.mirror.load_state(root / 'state/uploads.json')['pending'])

                env_file = self.base / f'pending-orphan-{disable_alert}.env'
                env_file.write_text('TELEGRAM_BOT_TOKEN=999999:FAKE-TOKEN\nTELEGRAM_CHAT_ID=-100999\n', encoding='utf-8')
                env_file.chmod(0o600)
                env = {'PODCAST_ENV_FILE': str(env_file)}
                if disable_alert:
                    env['PODCAST_DISABLE_TELEGRAM_ALERT'] = '1'
                sent = []
                uploaded_batches = []

                def fake_send(*args, **kwargs):
                    sent.append((args, kwargs))
                    return {'outcome': 'sent', 'channel': 'telegram'}

                def fake_run(cmd, **kwargs):
                    manifest_path = Path(cmd[cmd.index('--manifest') + 1])
                    receipt_path = Path(cmd[cmd.index('--receipt') + 1])
                    manifest = w.mirror.load_state(manifest_path)
                    rows = []
                    for row in manifest['files']:
                        local = Path(row['local_path'])
                        self.assertTrue(local.is_file(), f'missing upload file: {local}')
                        self.assertEqual(w.mirror.digest(local.read_bytes()), row['sha256'])
                        rows.append({**row, 'mime_type': row['mime'], 'readback_sha256': row['sha256'],
                                     'file_id': 'id-' + row['relative_path'], 'parent_id': w.mirror.CACHE_ID})
                    uploaded_batches.append([row['relative_path'] for row in rows])
                    w.mirror.save(receipt_path, {'status': 'DONE', 'files': rows})
                    return subprocess.CompletedProcess(cmd, 0)

                class FailAll:
                    def fetch(self, url, form=None):
                        return b'<html>Access Denied</html>', {
                            'source_endpoint': url, 'fetched_at': '2026-11-02T20:50:00+08:00',
                            'http_status': 403, 'content_type': 'text/html', 'error': 'Access Denied'}

                clock = m.dt.datetime.fromisoformat('2026-11-02T20:50:00+08:00')
                class FixedClock(m.dt.datetime):
                    @classmethod
                    def now(cls, tz=None):
                        return clock.astimezone(tz) if tz else clock.replace(tzinfo=None)

                with patch.dict(w.mirror.telegram_alert.os.environ, env, clear=True), \
                     patch.object(w.mirror.telegram_alert, 'send_message', side_effect=fake_send), \
                     patch.object(w.mirror, 'require_development_host'), \
                     patch.object(w.mirror, 'require_upload_cutover'), \
                     patch.object(w.market, 'Transport', FailAll), \
                     patch.object(w.dt, 'datetime', FixedClock), \
                     patch('subprocess.run', side_effect=fake_run), \
                     patch('sys.argv', ['weekly-market-materials.py', '--root', str(root), '--date', day, '--upload']), \
                     patch('sys.stdout', new_callable=io.StringIO):
                    rc = w.main()

                self.assertEqual(rc, 2)
                orphan_backup = root / 'state/orphans/twse' / f'T86-20261102.json.{orphan_sha}'
                self.assertTrue(orphan_backup.is_file())
                self.assertEqual(orphan_backup.read_bytes(), orphan_bytes)
                self.assertFalse(raw_path.exists())
                self.assertEqual(len(uploaded_batches), 1)
                self.assertNotIn('twse/T86-20261102.json', uploaded_batches[0])
                self.assertIn('twse/MI_INDEX-20261102.json.meta.json', uploaded_batches[0])
                self.assertIn('twse/T86-20261102.json.meta.json', uploaded_batches[0])
                self.assertNotIn('twse/T86-20261102.json', w.mirror.load_state(root / 'state/uploads.json')['pending'])
                self.assertEqual(len(sent), 0 if disable_alert else 1)

                # Next mirror upload succeeds cleanly.
                next_raw = self.fake_pair(next_day)['T86']
                next_url = dict((n, u) for n, u, _f in m.source_specs(next_day))['T86']
                w.mirror.record(root / 'data-cache', 'twse/T86-20261103.json', next_raw, {
                    'source_endpoint': next_url, 'fetched_at': '2026-11-03T18:40:00+08:00',
                    'http_status': 200, 'error': None, 'data_date': next_day, 'date_label': m.label(next_day)})
                next_batch = root / 'batches/mirror-next'
                next_batch.mkdir(parents=True, exist_ok=True)
                with patch('subprocess.run', side_effect=fake_run):
                    up = w.mirror.upload(root, next_batch)
                self.assertEqual(up['status'], 'DONE')
                self.assertIn('twse/T86-20261103.json', uploaded_batches[1])

    def test_kill_after_pending_pop_before_orphan_move_recovers(self):
        day = '2026-11-02'
        official = self.fake_pair(day)
        orphan_bytes = b'{"stat":"OK"'
        orphan_sha = m.hashlib.sha256(orphan_bytes).hexdigest()
        root = self.base / 'kill-after-pop'
        raw_path = root / 'data-cache/twse/T86-20261102.json'
        raw_path.parent.mkdir(parents=True, exist_ok=True)
        raw_path.write_bytes(orphan_bytes)
        orphan_state = w.mirror.pending_uploads(root)
        self.assertNotIn('twse/T86-20261102.json', orphan_state['pending'])
        self.assertTrue(any(
            g.get('error') == 'UNATTRIBUTED_ORIGINAL' and g.get('relative_path') == 'twse/T86-20261102.json'
            for g in orphan_state.get('gaps', [])
        ))
        # Seed legacy pre-JP-135 stale pending row to keep verifying JP-133 kill-after-pop recovery.
        orphan_state['pending']['twse/T86-20261102.json'] = {
            'relative_path': 'twse/T86-20261102.json', 'local_path': str(raw_path.resolve()),
            'bytes': len(orphan_bytes), 'sha256': orphan_sha,
            'mime': 'application/json', 'valid_original': True,
        }
        w.mirror.save(root / 'state/uploads.json', orphan_state)
        self.assertIn('twse/T86-20261102.json', w.mirror.load_state(root / 'state/uploads.json')['pending'])

        real_replace = os.replace
        def kill_before_orphan_move(src, dst, *args, **kwargs):
            if Path(src) == raw_path:
                raise self._SimulatedKill('killed after pending pop, before orphan os.replace')
            return real_replace(src, dst, *args, **kwargs)

        clock = m.dt.datetime.fromisoformat('2026-11-02T18:30:00+08:00')
        with patch.object(os, 'replace', side_effect=kill_before_orphan_move):
            with self.assertRaises(self._SimulatedKill):
                w.collect(root, day, self.deterministic_transport({day: official}), now=clock)

        self.assertNotIn('twse/T86-20261102.json', w.mirror.load_state(root / 'state/uploads.json')['pending'])
        self.assertTrue(raw_path.is_file())
        self.assertEqual(raw_path.read_bytes(), orphan_bytes)

        resumed = w.collect(root, day, self.deterministic_transport({day: official}), now=clock)
        self.assertIsNone(resumed['error'])
        self.assertEqual(resumed['status'], 'WEEK_TO_DATE')
        orphan_backup = root / 'state/orphans/twse' / f'T86-20261102.json.{orphan_sha}'
        self.assertTrue(orphan_backup.is_file())
        self.assertEqual(orphan_backup.read_bytes(), orphan_bytes)
        self.assertEqual(raw_path.read_bytes(), official['T86'])
        pending = w.mirror.load_state(root / 'state/uploads.json')['pending']
        self.assertIn('twse/T86-20261102.json', pending)
        self.assertIn('twse/T86-20261102.json.meta.json', pending)

    def test_normal_five_day_week_produces_clean_full_week(self):
        root = self.base / 'normal-week'
        week = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']
        data = {d: self.fake_pair(d) for d in week}
        res = w.collect(root, '2026-11-06', self.deterministic_transport(data),
                        now=m.dt.datetime.fromisoformat('2026-11-06T19:00:00+08:00'))
        self.assertIsNone(res['error'])
        self.assertEqual(res['status'], 'FULL_WEEK')
        self.assertEqual(res['gaps'], [])
        self.assertEqual(list((root / 'data-cache').rglob('*.orphan-*')), [])
        self.assertTrue((root / 'data-cache/weekly/2026-11-02/through-2026-11-06.json').is_file())
        self.assertTrue((root / 'data-cache/weekly/2026-11-02/through-2026-11-06.md').is_file())


    def test_weekly_collect_reports_unattributed_original_in_gaps_without_extra_alert(self):
        day = '2026-11-02'
        official = self.fake_pair(day)
        orphan_rel = 'twse/MI_MARGN-20261102.json'
        for disable_alert in (False, True):
            with self.subTest(disable_alert=disable_alert):
                root = self.base / f'weekly-unattributed-{disable_alert}'
                orphan_path = root / 'data-cache' / orphan_rel
                orphan_path.parent.mkdir(parents=True, exist_ok=True)
                orphan_path.write_bytes(b'{"stat":"OK","partial":true')
                env_file = self.base / f'weekly-unattributed-{disable_alert}.env'
                env_file.write_text('TELEGRAM_BOT_TOKEN=999999:FAKE-TOKEN\nTELEGRAM_CHAT_ID=-100999\n', encoding='utf-8')
                env_file.chmod(0o600)
                env = {'PODCAST_ENV_FILE': str(env_file)}
                if disable_alert:
                    env['PODCAST_DISABLE_TELEGRAM_ALERT'] = '1'
                sent = []
                uploaded = []

                def fake_send(*args, **kwargs):
                    sent.append((args, kwargs))
                    return {'outcome': 'sent', 'channel': 'telegram'}

                def fake_run(cmd, **kwargs):
                    manifest_path = Path(cmd[cmd.index('--manifest') + 1])
                    receipt_path = Path(cmd[cmd.index('--receipt') + 1])
                    manifest = w.mirror.load_state(manifest_path)
                    rows = []
                    for row in manifest['files']:
                        uploaded.append(row['relative_path'])
                        rows.append({**row, 'mime_type': row['mime'], 'readback_sha256': row['sha256'],
                                     'file_id': 'id-' + row['relative_path'], 'parent_id': w.mirror.CACHE_ID})
                    w.mirror.save(receipt_path, {'status': 'DONE', 'files': rows})
                    return subprocess.CompletedProcess(cmd, 0)

                clock = m.dt.datetime.fromisoformat('2026-11-02T18:30:00+08:00')
                class FixedClock(m.dt.datetime):
                    @classmethod
                    def now(cls, tz=None):
                        return clock.astimezone(tz) if tz else clock.replace(tzinfo=None)

                out = io.StringIO()
                with patch.dict(w.mirror.telegram_alert.os.environ, env, clear=True), \
                     patch.object(w.mirror.telegram_alert, 'send_message', side_effect=fake_send), \
                     patch.object(w.mirror, 'require_development_host'), \
                     patch.object(w.mirror, 'require_upload_cutover'), \
                     patch.object(w.market, 'Transport', lambda: self.deterministic_transport({day: official})), \
                     patch.object(w.dt, 'datetime', FixedClock), \
                     patch('subprocess.run', side_effect=fake_run), \
                     patch('sys.argv', ['weekly-market-materials.py', '--root', str(root), '--date', day, '--upload']), \
                     patch('sys.stdout', out):
                    rc = w.main()
                self.assertEqual(rc, 0)
                payload = json.loads(out.getvalue())
                gap_paths = [g['relative_path'] for g in payload.get('gaps', []) if g.get('error') == 'UNATTRIBUTED_ORIGINAL']
                self.assertEqual(gap_paths, [orphan_rel])
                self.assertNotIn(orphan_rel, uploaded)
                self.assertIn('twse/MI_INDEX-20261102.json', uploaded)
                self.assertIn('twse/T86-20261102.json', uploaded)
                self.assertEqual(len(sent), 0)


if __name__=='__main__':unittest.main()
