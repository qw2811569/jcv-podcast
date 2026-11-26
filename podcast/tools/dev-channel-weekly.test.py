#!/usr/bin/env python3
"""Offline positive/negative fixtures for G6; never reaches external services."""
import importlib.util
import hashlib
import io
import json
import plistlib
import shutil
from pathlib import Path
import tempfile
import subprocess
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
m=load('twse_weekly_fixture',ROOT/'podcast/app-tools/twse-fetch/twse-fetch-v1.1.1.py')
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
    def test_calendar_and_same_week_validation(self):
        with self.assertRaisesRegex(ValueError,'MONDAY_START'):m.week_dates('2026-11-03','2026-10-30')
        with self.assertRaisesRegex(ValueError,'SAME_WEEK_END'):m.week_dates('2026-11-02','2026-11-09')
        out=m.weekly_ranking({'days':[]},'2027-01-04','2027-01-08')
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
            workspace=root/'workspace';(workspace/'scripts').mkdir(parents=True);(workspace/'scripts/launch-codex.sh').write_text('# fixture')
            value=prepare.prepare(repo,sha,root/'pins',root/'units',workspace)
            self.assertFalse(value['activated']);self.assertEqual(value['files'],17)
            self.assertTrue((root/'pins'/sha/'podcast/tools/lib/codex_refusal.py').is_file())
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
                self.assertEqual(set(plist['EnvironmentVariables']),set(mac.ENV_KEYS)|{'PYTHONDONTWRITEBYTECODE'})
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

    def test_readonly_report_requires_raw_bytes_and_exact_scope(self):
        r=load('report',ROOT/'podcast/tools/report-mirror-drive-readback.py')
        raw=b'raw';sha=hashlib.sha256(raw).hexdigest()
        source={'relative_path':'twse/test.json','bytes':len(raw),'sha256':sha,'mime':'application/json'}
        class Drive:
            def listing(self,ident):return {'completeness':'declared_complete','files':[{'id':'twse','name':'twse'}] if ident==r.mirror.CACHE_ID else [{'id':'one','name':'test.json'}]}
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

    def test_owner_resolution_partitions_fresh_readback_without_duplicate_requeue(self):
        r=load('report',ROOT/'podcast/tools/report-mirror-drive-readback.py')
        for scenario in ('all','none','mixed','incomplete','partial-list','no-approval'):
            with self.subTest(scenario=scenario), tempfile.TemporaryDirectory() as d:
                root=Path(d);batch=root/'batches'/r.cutover.BATCH
                originals={'a.json':b'{"a":1}','b.json':b'{"b":2}'}
                files=[]
                for name,raw in originals.items():
                    p=root/'data-cache'/name;p.parent.mkdir(exist_ok=True);p.write_bytes(raw)
                    files.append({'relative_path':name,'bytes':len(raw),'sha256':r.mirror.digest(raw),'mime':'application/json'})
                manifest=batch/'manifest.json';intent=batch/'upload-intent.json';receipt=batch/'upload-receipt.json'
                r.mirror.save(manifest,{'files':files,'allowed_root':r.mirror.CACHE_ID})
                r.mirror.save(intent,{'manifest_sha256':r.cutover.sha(manifest)})
                raw_intent=intent.read_bytes();raw_manifest=manifest.read_bytes()
                evidence=r.cutover.evidence(root);r.mirror.save(root/'cutover.json',{'schema':r.cutover.SCHEMA,'legacy_evidence':evidence})
                approval={'batch':r.cutover.BATCH,'manifest_sha256':evidence['manifest_sha256'],
                          'approved_at':'2026-11-27T04:00:00+08:00','source':'fixture owner','quote':'fixture authorization'}
                names={'all':list(originals),'none':[]}.get(scenario,['a.json'])
                class Drive:
                    def listing(self,ident):
                        self_id=r.mirror.CACHE_ID
                        if ident!=self_id:raise AssertionError('wrong folder')
                        return {'completeness':None if scenario=='partial-list' else 'declared_complete',
                                'files':[{'id':name,'name':name} for name in names]}
                    def metadata(self,ident):
                        return {'id':ident,'name':ident,'parent_ids':[r.mirror.CACHE_ID],
                                'mime_type':'application/json','size':len(originals[ident])}
                    def raw(self,meta):
                        if scenario=='incomplete':raise ValueError('RAW_BYTES_MISSING_OR_LIMIT')
                        return originals[meta['id']]
                calls=[]
                def fresh(rows):calls.append(rows);return r.compare(Drive(),rows)
                if scenario in ('incomplete','partial-list','no-approval'):
                    with self.assertRaisesRegex(ValueError,{'incomplete':'READBACK_INCOMPLETE','partial-list':'LIST_INCOMPLETE',
                                                          'no-approval':'OWNER_APPROVAL_REQUIRED'}[scenario]):
                        r.resolve_unknown(root,batch,None if scenario=='no-approval' else approval,fresh)
                    self.assertEqual(intent.read_bytes(),raw_intent);self.assertFalse(receipt.exists())
                    self.assertFalse((root/'state').exists())
                    self.assertEqual(len(calls),0 if scenario=='no-approval' else 1)
                    continue
                absent=set(originals)-set(names)
                result=r.resolve_unknown(root,batch,approval,fresh)
                self.assertEqual(set(result['owner_approved_reupload']),absent)
                self.assertEqual(result['verified_files'],len(names))
                self.assertEqual(r.cutover.verify_marker(root)['legacy_evidence'],evidence)
                self.assertEqual(manifest.read_bytes(),raw_manifest)
                if absent:
                    record=r.mirror.load_state(intent)
                    self.assertEqual(record['status'],r.cutover.RESOLVED)
                    self.assertEqual(record['original_intent_json'].encode(),raw_intent)
                    self.assertFalse(receipt.exists())
                else:
                    self.assertEqual(intent.read_bytes(),raw_intent)
                    self.assertTrue(r.mirror.validate_upload(r.mirror.load_state(receipt),files))
                self.assertIsNone(r.mirror.check_prior_batches(root))
                self.assertEqual(set(r.mirror.pending_uploads(root)['pending']),absent)
                if absent:
                    next_batch=root/'batches/new';next_batch.mkdir()
                    def fake_uploader(*args,**kwargs):
                        new_manifest=r.mirror.load_state(next_batch/'manifest.json')
                        self.assertEqual({row['relative_path'] for row in new_manifest['files']},absent)
                        r.mirror.save(next_batch/'upload-receipt.json',{'status':'DONE','files':[
                            {**row,'readback_sha256':row['sha256'],'mime_type':row['mime'],'file_id':row['relative_path'],
                             'parent_id':r.mirror.CACHE_ID} for row in new_manifest['files']]})
                        return subprocess.CompletedProcess(args,0)
                    with patch('subprocess.run',side_effect=fake_uploader):
                        status=r.mirror.upload(root,next_batch,{'launcher':Path(__file__),'coordination':root/'coordination'})
                    self.assertEqual(status['status'],'DONE')
                    self.assertEqual(r.mirror.load_state(next_batch/'upload-intent.json')['attempt_count'],1)
                self.assertEqual(r.resolve_unknown(root,batch,approval,fresh),{'status':'ALREADY_RESOLVED'})
                self.assertEqual(len(calls),1)
                self.assertEqual(r.mirror.pending_uploads(root)['pending'],{})
                self.assertEqual({name:(root/'data-cache'/name).read_bytes() for name in originals},originals)


if __name__=='__main__':unittest.main()
