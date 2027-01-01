#!/usr/bin/env python3
# JP-23 safety: never reach the real Drive credentials or Google from tests. The Mac that
# runs these tests holds the production OAuth file under the real HOME.
import os as _os, tempfile as _tempfile
_os.environ['HOME'] = _tempfile.mkdtemp(prefix='jp23-test-home-')
"""Offline contract/slot/margin integration; no real Drive, model or VM mutation."""
import contextlib
import datetime as dt
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

_os.environ.setdefault('PODCAST_PYTHON_BIN', sys.executable)
TOOLS=Path(__file__).resolve().parent

def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

cycle=load('cycle_friday',TOOLS/'drive-cycle.py')
cycle.DRIVE_API_BASE='http://127.0.0.1:9'  # JP-23: loopback only, never Google
wait=load('wait_friday',TOOLS/'wait-drive-session.py')
mirror=load('mirror_friday',TOOLS/'blocked-data-mirror.py')
reader=load('reader_friday',TOOLS/'lib/drive-session/formal-reader.py')


def clock(day,hour,minute):
    return dt.datetime.fromisoformat(day).replace(hour=hour,minute=minute,tzinfo=cycle.TAIPEI)


class FridayFlow(unittest.TestCase):
    def test_taipei_and_utc_stage_edges_and_completed_keys(self):
        day='2026-11-13'
        self.assertIsNone(cycle.slot_for(clock(day,15,34)))
        for h,m,n in [(15,35,1),(18,39,1),(18,40,2),(23,59,2)]:
            now=clock(day,h,m)
            self.assertEqual(cycle.slot_for(now), (day,'fri'))
            self.assertEqual(cycle.feed_number_for(now.astimezone(dt.timezone.utc)),n)
            self.assertIsNone(cycle.slot_for(now,{day+':fri:'+str(n)}))
        self.assertIsNone(cycle.slot_for(clock(day,18,40).astimezone(dt.timezone.utc)+dt.timedelta(days=1)))
        self.assertEqual(wait.slot_window(day,'fri',1),(clock(day,15,35),clock(day,16,0)))
        self.assertEqual(wait.slot_window(day,'fri',2),(clock(day,18,40),clock(day,19,35)))
        self.assertEqual(wait.slot_window('2026-11-11','wed'),(clock('2026-11-11',15,35),clock('2026-11-11',16,30)))

    def test_durable_stage_two_requires_first_and_never_restarts_stage_one(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);calls=[]
            def prepare(date,slot,**kw):
                calls.append(kw);return {'status':'READY_PARTIAL','episode':'ep72'}
            def upload(ready):return {'status':'DONE','episode':'ep72'}
            with patch.object(cycle,'preflight_upload',side_effect=lambda r:r):
                first=cycle.execute_slot(clock('2026-11-13',15,35),root,prepare,upload)
                self.assertEqual(first['status'],'DONE')
                self.assertEqual(cycle.execute_slot(clock('2026-11-13',16,0),root,prepare,upload)['status'],'ALREADY_DONE')
                with patch.object(cycle,'first_feed',return_value=('ep72','/bound/first-manifest.json')):
                    second=cycle.execute_slot(clock('2026-11-13',18,40),root,prepare,upload)
                    self.assertEqual(second['status'],'DONE')
                    self.assertEqual(cycle.execute_slot(clock('2026-11-13',19,0),root,prepare,upload)['status'],'ALREADY_DONE')
                self.assertEqual(len(calls),2)
                self.assertEqual(calls[1],{'feed_number':2,'previous_manifest':'/bound/first-manifest.json','expected_episode':'ep72'})
                self.assertEqual(len(list(root.glob('2026-11-13-fri-*.json'))),2)
                history=json.loads((root/'inbox/feed-status.json').read_text())['attempts']
                self.assertEqual(len([a for a in history if a['phase']=='upload' and a['result']=='DONE']),2)
        for stage in [None, 'prepare', 'method_preflight', 'upload', 'unknown']:
            with self.subTest(stage=stage), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);calls=[]
                file=root/'2026-11-13-fri-1.json'
                if stage:
                    file.write_text(json.dumps({'status':'UPLOAD_INTENT_UNKNOWN' if stage=='unknown' else 'STOPPED',
                        'date':'2026-11-13','slot':'fri','feed_number':1,'stage':stage}))
                original=file.read_bytes() if file.exists() else None
                def prepare(*a,**kw):
                    calls.append(kw);return {'status':'READY_PARTIAL','episode':'ep72'}
                with patch.object(cycle,'preflight_upload',side_effect=lambda r:r):
                    result=cycle.execute_slot(clock('2026-11-13',18,40),root,prepare,lambda r:{'status':'DONE','episode':'ep72'})
                if stage in [None,'prepare','method_preflight']:
                    self.assertEqual(result['status'],'DONE')
                    self.assertEqual(result['feed_number'],1)
                    self.assertTrue(result['fallback_first'])
                    self.assertEqual(calls,[{'feed_number':1,'attempt_key':'2026-11-13-fri-2-first'}])
                    self.assertEqual(cycle.execute_slot(clock('2026-11-13',18,45),root,None,None)['status'],'ALREADY_DONE')
                else:
                    self.assertEqual(result['status'],'STOPPED')
                    self.assertIn('FIRST_FEED_UPLOAD_UNKNOWN',result['reason'])
                    self.assertEqual(calls,[])
                self.assertEqual(file.read_bytes() if file.exists() else None,original)

    def test_history_does_not_bypass_real_preflight_manifest_requirement(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            prepare=lambda *a,**kw:{'status':'READY_PARTIAL','episode':'ep72'}
            result=cycle.execute_slot(clock('2026-11-13',15,35),root,prepare,
                                      lambda r:self.fail('missing manifest must not reach upload'))
            self.assertEqual(result['status'],'STOPPED')
            self.assertEqual(result['stage'],'method_preflight')
            self.assertIn("KeyError: 'manifest'",result['reason'])
            history=json.loads((root/'inbox/feed-status.json').read_text())['attempts']
            self.assertEqual((history[-1]['phase'],history[-1]['result']),('method_preflight','ERROR'))
            self.assertFalse(any(a['phase']=='upload' for a in history))
            self.assertEqual(cycle.execute_slot(clock('2026-11-13',15,40),root,None,None)['status'],
                             'ALREADY_STOPPED')

    def test_friday_stop_alert_records_named_coordination_and_uses_existing_notification(self):
        import subprocess
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp).resolve();coord=root/'coordination.md';calls=[]
            def runner(command,**kw):
                calls.append(command)
                return subprocess.CompletedProcess(command,0,'{"action":"notified"}','')
            for stage in ['prepare','method_preflight','upload']:
                stopped={'status':'STOPPED','date':'2026-11-13','slot':'fri','feed_number':1,
                    'stage':stage,'reason':'fixture '+stage,'preparation':{'episode':'ep72'}}
                result=cycle.alert_friday_stop(stopped,coordination=coord,notification_root=root,runner=runner)
                self.assertEqual(result['coordination'],'APPENDED')
                self.assertEqual(result['notification']['action'],'notified')
                self.assertIn('ep72 2026-11-13-fri-1 stage='+stage,coord.read_text())
                self.assertIn('sendOpsAlert',calls[-1][3])
            self.assertEqual(len(calls),3)
            self.assertIsNone(cycle.alert_friday_stop(dict(stopped,slot='thu'),coordination=coord,runner=runner))
            self.assertIsNone(cycle.alert_friday_stop(dict(stopped,status='DONE'),coordination=coord,runner=runner))
            # Actual existing notification code: absent dev channel is reported and sends nothing.
            result=cycle.alert_friday_stop(stopped,coordination=coord,notification_root=root)
            self.assertEqual(result['notification']['action'],'no_channel')
            def failed(*a,**kw):raise subprocess.TimeoutExpired('fixture',30)
            result=cycle.alert_friday_stop(stopped,coordination=coord,notification_root=root,runner=failed)
            self.assertEqual(result['notification_error'],'TimeoutExpired')
            self.assertEqual(stopped['status'],'STOPPED')

    def test_second_stage_episode_drift_and_legacy_unknown_are_stopped(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            with patch.object(cycle,'first_feed',return_value=('ep72','/first.json')):
                result=cycle.execute_slot(clock('2026-11-13',18,40),root,lambda *a,**k:{'status':'READY','episode':'ep74'},lambda r:self.fail('no upload'))
            self.assertIn('SECOND_FEED_EPISODE_CHANGED',result['reason'])
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);(root/'2026-11-13-fri.json').write_text('{"status":"UPLOAD_INTENT_UNKNOWN"}')
            result=cycle.execute_slot(clock('2026-11-13',15,35),root,lambda *a,**k:self.fail('no prepare'),None)
            self.assertIn('LEGACY_FRIDAY_STATE',result['reason'])

    def test_jp40_supplement_keeps_a_same_episode_capacity_stop_with_its_mib(self):
        reason='SOURCE_CAPACITY_EXCEEDED: ep72/cowork/brief.research.json (352.1/352.0 MiB)'
        for episode,expected in [('ep72',reason),(None,'SECOND_FEED_EPISODE_CHANGED')]:
            with self.subTest(episode=episode),tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp)
                with patch.object(cycle,'first_feed',return_value=('ep72','/first.json')):
                    result=cycle.execute_slot(clock('2026-11-13',18,40),root,
                        lambda *a,**k:{'status':'STOPPED','reason':reason,'episode':episode},lambda r:self.fail('no upload'))
                self.assertEqual(result['status'],'STOPPED')
                self.assertIn(expected,result['reason'])

    def test_first_delivery_receipt_is_reverified_before_supplement(self):
        replay=load('friday_replay',TOOLS/'drive-agent-route.test.py')
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            ready,receipt,_=replay.external_replay(root,episode='ep70',date='2026-11-06',slot='fri')
            cycle.verify_upload_receipt(ready,receipt)
            state=root/'state';state.mkdir()
            file=state/'2026-11-06-fri-1.json'
            value={'status':'DONE','date':'2026-11-06','slot':'fri','feed_number':1,'preparation':ready,'upload':receipt}
            file.write_text(json.dumps(value))
            self.assertEqual(cycle.first_feed(state,'2026-11-06'),('ep70',receipt['final_manifest_path']))
            Path(receipt['final_manifest_path']).write_text('{}')
            with self.assertRaisesRegex(ValueError,'FINAL_MANIFEST_SHA_MISMATCH'):
                cycle.first_feed(state,'2026-11-06')

    def test_supplement_native_before_check_and_event_replay_reject_overwrite(self):
        import base64
        replay=load('friday_supplement_replay',TOOLS/'drive-agent-route.test.py')
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);first,receipt,_=replay.external_replay(root,episode='ep70',date='2026-11-06',slot='fri')
            m1=json.loads(Path(receipt['final_manifest_path']).read_bytes())
            before=Path(m1['files'][-1]['local_path']).read_bytes()
            out=root/'supplement';out.mkdir()
            packet=json.loads(before);packet['feed_number']=2
            rows=[]
            for name,raw,source,mime in [('new.json',b'{"source":"synthetic new original"}','ep70/new.json','application/json'),
                    ('START-HERE-EP70-feed-2.md','第 2 次放料；週評缺件：offline test\n'.encode(),'generated routing note','text/markdown'),
                    ('session-packet.json',(json.dumps(packet)+'\n').encode(),'registry + verified source period','application/json')]:
                p=out/name;p.write_bytes(raw)
                rows.append({'local_path':str(p),'folder_id':cycle.INBOX_FOLDER,'file_name':name,'mime_type':mime,
                    'bytes':len(raw),'sha256':mirror.digest(raw),'source':source,'operation':'update' if name=='session-packet.json' else 'upload_or_reuse_exact',
                    'file_id':replay.PACKET if name=='session-packet.json' else None,'publish_last':name=='session-packet.json'})
            finalnote=out/'START-HERE-final.md';finalnote.write_bytes(Path(rows[1]['local_path']).read_bytes());rows[1]['local_path']=str(finalnote)
            m2={'episode':'ep70','feed_number':2,'previous_feed_packet_sha256':mirror.digest(before),'files':rows,'method_candidates':[]}
            source=out/'upload-manifest.json';source.write_text(json.dumps(m2))
            ready={'status':'READY_PARTIAL','episode':'ep70','manifest':str(source),'manifest_sha256':mirror.digest(source.read_bytes())}
            class Drive:
                def __init__(self,raw):self.packet=raw
                def metadata(self,ident):return {'id':ident,'name':'session-packet.json','parent_ids':[cycle.INBOX_FOLDER],'mime_type':'application/json'}
                def raw(self,meta):return self.packet
                def close(self):pass
            with patch.object(cycle,'feed_reader',return_value=Drive(before)):
                ready=cycle.preflight_upload(ready)
            with patch.object(cycle,'feed_reader',return_value=Drive(b'{"phase":"recorded"}')):
                with self.assertRaisesRegex(ValueError,'SECOND_FEED_CURRENT_PACKET_CHANGED'):cycle.preflight_upload(ready)
            final=out/'final-upload-manifest.json';final.write_bytes(source.read_bytes())
            ids={r['local_path']:r['file_id'] or 'new-'+str(i) for i,r in enumerate(rows)}
            trace=replay.upload_events(ready,rows,ids,before_packet=before)
            tracefile=out/'drive-events.json';tracefile.write_text(json.dumps(trace))
            receipt={'status':'DONE','episode':'ep70','source_manifest_sha256':ready['manifest_sha256'],
                'final_manifest_path':str(final),'final_manifest_sha256':mirror.digest(final.read_bytes()),'packet_id':replay.PACKET,
                'packet_raw_sha256':rows[-1]['sha256'],'verified_files':[dict(local_path=r['local_path'],drive_id=ids[r['local_path']],bytes=r['bytes'],sha256=r['sha256'],readback_sha256=r['sha256']) for r in rows],
                'verified_methods':[],'external_mutations':1,'event_log_path':str(tracefile),'event_log_sha256':mirror.digest(tracefile.read_bytes())}
            self.assertEqual(cycle.verify_upload_receipt(ready,receipt)['status'],'DONE')
            state=out/'state';state.mkdir();key='2026-11-06-fri-2'
            (state/(key+'.json')).write_text(json.dumps({'status':'UPLOAD_INTENT_UNKNOWN','date':'2026-11-06','slot':'fri','feed_number':2,'preparation':ready}))
            readback=out/'readback.json';readback.write_text(json.dumps(receipt))
            self.assertEqual(cycle.recover_readback(state,key,readback,mirror.digest(readback.read_bytes()))['status'],'DONE')
            # Same bytes cannot justify updating a second-feed note: it is immutable too.
            at=next(i for i,e in enumerate(trace['events']) if e['tool']=='google_drive.update_file')
            trace['events'].insert(at,{'tool':'google_drive.update_file','arguments':{'fileId':ids[rows[1]['local_path']],
                'file_uri':rows[1]['local_path'],'mime_type':'text/markdown'},'result':{'structuredContent':{}}})
            tracefile.write_text(json.dumps(trace));receipt['event_log_sha256']=mirror.digest(tracefile.read_bytes())
            with self.assertRaisesRegex(ValueError,'SECOND_FEED_IMMUTABLE_SOURCE_UPDATE'):cycle.verify_upload_receipt(ready,receipt)
            trace['events'].pop(at)
            event=next(e for e in trace['events'] if e['tool']=='google_drive.fetch' and e['arguments']['url'].endswith('/'+replay.PACKET+'/view'))
            changed=b'x'*len(before)
            event['result']['structuredContent'].update(b64_string=base64.b64encode(changed).decode(),file_size_bytes=len(changed))
            tracefile.write_text(json.dumps(trace));receipt['event_log_sha256']=mirror.digest(tracefile.read_bytes())
            with self.assertRaisesRegex(ValueError,'SECOND_FEED_IMMEDIATE_BEFORE_PACKET_CHANGED'):cycle.verify_upload_receipt(ready,receipt)

    def test_staged_readback_recovery_accepts_new_keys_without_new_upload(self):
        replay=load('friday_recovery_replay',TOOLS/'drive-agent-route.test.py')
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);ready,receipt,_=replay.external_replay(root,episode='ep70',date='2026-11-06',slot='fri')
            for number, fallback in [(1,False),(2,False),(2,True)]:
                state=root/('state'+str(number)+str(fallback));state.mkdir();key='2026-11-06-fri-'+str(number)
                # This seam exercises recovery key admission; stage identity remains in the bound preparation/receipt.
                file=state/(key+'.json');file.write_text(json.dumps({'status':'UPLOAD_INTENT_UNKNOWN','date':'2026-11-06','slot':'fri','feed_number':1 if fallback else number,'fallback_first':fallback,'preparation':ready}))
                readback=root/'receipt.json';readback.write_text(json.dumps(receipt))
                if number==2 and not fallback:
                    with self.assertRaisesRegex(ValueError,'RECOVERY_STAGE_IDENTITY_MISMATCH'):
                        cycle.recover_readback(state,key,readback,mirror.digest(readback.read_bytes()))
                    self.assertEqual(json.loads(file.read_bytes())['status'],'UPLOAD_INTENT_UNKNOWN')
                else:
                    result=cycle.recover_readback(state,key,readback,mirror.digest(readback.read_bytes()))
                    self.assertEqual(result['status'],'DONE')
                    self.assertEqual(json.loads(file.read_bytes())['feed_number'],1 if fallback else number)

    def test_mirror_tracks_both_feed_windows(self):
        for h,m,expected in [(15,34,'2026-11-11T15:35:00+08:00'),(15,35,'2026-11-13T15:35:00+08:00'),(18,39,'2026-11-13T15:35:00+08:00'),(18,40,'2026-11-13T18:40:00+08:00')]:
            now=clock('2026-11-13',h,m)
            self.assertEqual(mirror.latest_feed_slot(now.astimezone(dt.timezone.utc)).isoformat(),expected)

    def test_mirror_retains_first_snapshot_if_second_feed_stops(self):
        fixtures=load('friday_mirror_fixture',TOOLS/'dev-channel-tools.test.py')
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);f=fixtures.Fixtures();ready=f.feed_fixture(root/'feed','ep70','2026-11-06',captured='2026-11-06T15:40:00+08:00')
            value=mirror.load_state(ready);manifest_path=Path(value['manifest']);manifest=mirror.load_state(manifest_path)
            row=manifest['files'][-1];packet=mirror.load_state(Path(row['local_path']));packet['feed_number']=1
            mirror.save(Path(row['local_path']),packet);raw=Path(row['local_path']).read_bytes();row.update(sha256=mirror.digest(raw),bytes=len(raw))
            mirror.save(manifest_path,manifest);value['manifest_sha256']=mirror.digest(manifest_path.read_bytes());mirror.save(ready,value)
            current=mirror.refresh_feed_content(root/'feed',root/'content',clock('2026-11-06',18,50))
            self.assertEqual(current['episode'],'ep70');self.assertEqual(current['feed_freshness'],'FIRST_FEED_RETAINED')
            with self.assertRaisesRegex(ValueError,'LATEST_FEED_SLOT_STALE'):
                mirror.refresh_feed_content(root/'feed',root/'content',clock('2026-11-11',15,36))

    def test_missing_brief_absence_is_pinned_across_reader_batches(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);(root/'ep71/cowork').mkdir(parents=True)
            raw=b'{}';(root/'episode-registry.json').write_bytes(raw)
            row={'path':'episode-registry.json','bytes':len(raw),'sha256':mirror.digest(raw)}
            req={'anchors':[row,{'path':'ep71/cowork/brief.research.json','absent':True}], 'rows':[row],'verify_only':True}
            import io
            with patch.object(reader,'ROOT',root),patch.object(reader.urllib.request,'urlopen',side_effect=lambda req,**kw:io.BytesIO(reader.IDENTITY[req.full_url.split('/v1/')[1]].encode())):
                self.assertEqual(reader.read_source_batch(req)['verified'],['episode-registry.json'])
                (root/'ep71/cowork/brief.research.json').write_bytes(b'{}')
                with self.assertRaisesRegex(ValueError,'SOURCE_ABSENT_ANCHOR_CHANGED'):reader.read_source_batch(req)

    def test_margin_date_whole_response_and_balance_checks(self):
        valid=[{'Date':'1151113','MarginPurchaseBalance':'1,234'}]
        self.assertEqual(mirror.validate_margin('tpex',json.dumps(valid).encode(),'2026-11-13'),valid)
        for rows in [[],valid+[{'Date':'1151112','MarginPurchaseBalance':'100'}],[{'Date':'20251113','MarginPurchaseBalance':'1'}],[{'Date':'1151113','MarginPurchaseBalance':'NaN'}],[{'Date':'1151113','MarginPurchaseBalance':'-1'}]]:
            with self.assertRaises(ValueError):mirror.validate_margin('tpex',json.dumps(rows).encode(),'2026-11-13')
        twse={'stat':'OK','date':'20261113','tables':[{'title':'信用交易統計（SYNTHETIC）','fields':['項目','今日餘額'],'data':[['融資','100']]}]}
        mirror.validate_margin('twse',json.dumps(twse).encode(),'2026-11-13')
        untitled=json.loads(json.dumps(twse));untitled['tables'][0].pop('title')
        with self.assertRaisesRegex(ValueError,'MARGIN_SUMMARY_MISSING'):mirror.validate_margin('twse',json.dumps(untitled).encode(),'2026-11-13')
        for mutate in [dict(twse,date='20251113'),dict(twse,tables=[]),dict(twse,stat='很抱歉，沒有符合條件的資料!')]:
            with self.assertRaises((ValueError,KeyError)):mirror.validate_margin('twse',json.dumps(mutate).encode(),'2026-11-13')

    def test_official_mi_margn_duplicate_detail_columns_do_not_reject_summary(self):
        path=TOOLS/'fixtures/friday-flow/MI_MARGN-20261105.json'
        raw=path.read_bytes();value=json.loads(raw)
        self.assertLess(len(set(value['tables'][1]['fields'])),len(value['tables'][1]['fields']))
        self.assertEqual(mirror.validate_margin('twse',raw,'2026-11-05'),value)
        self.assertEqual(mirror.digest(raw),json.loads(path.with_name(path.name+'.meta.json').read_bytes())['sha256'])
        with self.assertRaises(ValueError):mirror.validate_margin('twse',raw,'2026-11-06')
        value['tables']=value['tables'][1:]
        with self.assertRaisesRegex(ValueError,'MARGIN_SUMMARY_MISSING'):mirror.validate_margin('twse',json.dumps(value).encode(),'2026-11-05')

    def test_last_margin_minute_with_real_timer_jitter_still_fetches(self):
        class Bad:
            def __init__(self):self.calls=[]
            def fetch(self,url):self.calls.append(url);return b'[]',{'http_status':200}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);bad=Bad()
            mirror.collect_margin(root,clock('2026-11-13',21,40),bad,'2026-11-13',True)
            mirror.collect_margin(root,clock('2026-11-13',23,40)+dt.timedelta(microseconds=350000),bad,'2026-11-13',True)
            self.assertEqual(len(bad.calls),4)
            self.assertFalse(any(g['error']=='MARGIN_DEADLINE_MISSED' for g in mirror.collect_margin(root,clock('2026-11-13',23,41),bad,'2026-11-13',True)['gaps']))

    def test_margin_retries_until_same_evening_and_persists_failure_meta(self):
        class Bad:
            def __init__(self):self.calls=[]
            def fetch(self,url):self.calls.append(url);return b'[]',{'http_status':200}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);bad=Bad()
            result=mirror.collect_margin(root,clock('2026-11-13',18,10),bad,'2026-11-13',True)
            self.assertEqual(len(bad.calls),2);self.assertEqual(len(result['gaps']),2)
            self.assertEqual(len(list((root/'data-cache').rglob('*.meta.json'))),0)
            mirror.collect_margin(root,clock('2026-11-13',18,20),bad,'2026-11-13',True)
            self.assertEqual(len(bad.calls),2)
            mirror.collect_margin(root,clock('2026-11-13',23,40),bad,'2026-11-13',True)
            self.assertEqual(len(bad.calls),4)
            for p in (root/'state').glob('*pending.json'):self.assertEqual(mirror.load_state(p)['status'],'final_failure')
            mirror.collect_margin(root,clock('2026-11-13',23,50),bad,'2026-11-13',True)
            self.assertEqual(len(bad.calls),4)
            self.assertTrue(all('.meta' in p.name for p in (root/'data-cache').rglob('*') if p.is_file()))

    def test_margin_success_stops_retries_and_does_not_adopt_rejected_raw(self):
        class Good:
            def __init__(self):self.calls=0
            def fetch(self,url):
                self.calls+=1
                value=([{'Date':'1151113','MarginPurchaseBalance':'0'}] if 'tpex.' in url else {'stat':'OK','date':'20261113','title':'信用交易統計（SYNTHETIC）','fields':['項目','今日餘額'],'data':[['融資','100']]})
                return json.dumps(value).encode(),{'http_status':200}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);good=Good()
            result=mirror.collect_margin(root,clock('2026-11-13',21,10),good,'2026-11-13',True)
            self.assertEqual(len(result['records']),2);self.assertEqual(result['gaps'],[])
            mirror.collect_margin(root,clock('2026-11-13',22,10),good,'2026-11-13',True)
            self.assertEqual(good.calls,2)
            self.assertTrue((root/'data-cache/twse/MI_MARGN-20261113.json').is_file())


class MarginUpload(unittest.TestCase):
    def setUp(self):
        self.deny=patch('urllib.request.urlopen',side_effect=AssertionError('TEST_NETWORK_FORBIDDEN'))
        self.deny.start();self.addCleanup(self.deny.stop)

    def collect(self, root, valid=True, now=None, trading=True):
        class Transport:
            def __init__(self):self.raws={}
            def fetch(self,url):
                kind='tpex' if 'tpex.' in url else 'twse'
                value=([{'Date':'1151113','MarginPurchaseBalance':'0'}] if kind=='tpex' else
                    {'stat':'OK','date':'20261113','title':'信用交易統計（SYNTHETIC）',
                     'fields':['項目','今日餘額'],'data':[['融資','100']]})
                raw=(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode() if valid else b'[]'
                self.raws[kind]=raw
                return raw,{'http_status':200}
        transport=Transport()
        result=mirror.collect_margin(root,now or clock('2026-11-13',18,10),transport,'2026-11-13',trading)
        return result,transport.raws

    def paths(self, root):
        return {'launcher':Path(__file__),'coordination':root/'coordination.md','tracking':root/'tracking.md'}

    def launcher(self, batch, mode='done'):
        def run(command,**kwargs):
            self.assertEqual(command[:2],['/bin/bash','-c'])
            self.assertEqual(command[-2:],[str(Path(__file__)),str(batch/'brief.md')])
            manifest=mirror.load_state(batch/'manifest.json')
            self.assertEqual(manifest['allowed_root'],mirror.CACHE_ID)
            rows=[]
            for source in manifest['files']:
                raw=Path(source['local_path']).read_bytes()
                self.assertEqual((len(raw),mirror.digest(raw)),(source['bytes'],source['sha256']))
                rows.append({**source,'readback_sha256':mirror.digest(raw),'mime_type':source['mime'],
                             'file_id':'fixture-'+source['relative_path'],'parent_id':'fixture-parent'})
            if mode=='timeout':raise subprocess.TimeoutExpired(command,5400)
            if mode=='exit':return subprocess.CompletedProcess(command,1)
            if mode=='partial':rows=[r for r in rows if not mirror.margin_path(r['relative_path'])]
            if mode=='bad-sha':rows[0]['readback_sha256']='wrong'
            if mode=='bad-mime':rows[0]['mime_type']='text/plain'
            mirror.save(batch/'upload-receipt.json',{'status':'STOPPED' if mode=='stopped' else 'DONE','files':rows})
            return subprocess.CompletedProcess(command,0)
        return run

    def test_validated_margin_joins_manifest_and_same_bytes_never_relaunch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);collection,raws=self.collect(root)
            batch=root/'batches/first';batch.mkdir(parents=True)
            # A mixed batch uses the same uploader and receipt for all sources.
            mirror.immutable(root/'data-cache/twse/T86-fixture.json',b'{"fixture":"other source"}')
            with patch.object(mirror.subprocess,'run',side_effect=self.launcher(batch)) as launch:
                report={'margin':collection}
                self.assertEqual(mirror.upload_with_report(root,batch,report,self.paths(root))['status'],'DONE')
                self.assertEqual(report['margin_upload']['status'],'DONE')
                manifest=mirror.load_state(batch/'manifest.json')
                for kind,(_,prefix) in mirror.MARGIN_ENDPOINTS.items():
                    name=prefix+'20261113.json'
                    row=next(r for r in manifest['files'] if r['relative_path']==name)
                    self.assertEqual(Path(row['local_path']).read_bytes(),raws[kind])
                    self.assertEqual(row['mime'],'application/json')
                self.assertEqual(len(manifest['files']),5)
                self.assertEqual(mirror.upload_with_report(root,batch,{},self.paths(root))['status'],'DONE')
                again,again_raws=self.collect(root,now=clock('2026-11-13',22,10))
                self.assertEqual(again['records'],[]);self.assertEqual(again_raws,{})
                next_batch=root/'batches/next';next_batch.mkdir()
                report={}
                self.assertEqual(mirror.upload_with_report(root,next_batch,report,self.paths(root))['status'],'NO_NEW_FILES')
                self.assertEqual(report['margin_upload']['status'],'NO_NEW_FILES')
            self.assertEqual(launch.call_count,1)
            self.assertFalse(mirror.load_state(root/'state/uploads.json')['pending'])
            self.assertEqual((root/'coordination.md').read_text().count('WAKE_APP'),1)

    def test_margin_upload_failure_is_named_and_preserves_intent_without_retry(self):
        for mode in ['exit','timeout','stopped','partial','bad-sha','bad-mime']:
            with self.subTest(mode=mode),tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);self.collect(root)
                mirror.immutable(root/'data-cache/twse/T86-fixture.json',b'{}')
                batch=root/'batches/failed';batch.mkdir(parents=True)
                with patch.object(mirror.subprocess,'run',side_effect=self.launcher(batch,mode)) as launch:
                    with self.assertRaises((ValueError,subprocess.TimeoutExpired)):
                        mirror.upload_with_report(root,batch,{},self.paths(root))
                    report=mirror.load_state(batch/'report.json')
                    self.assertEqual(report['margin_upload']['status'],'FAILED')
                    self.assertTrue(report['margin_upload']['reason'])
                    self.assertIn('twse/MI_MARGN-20261113.json',report['margin_upload']['files'])
                    self.assertIn('tpex/tpex_mainboard_margin_balance-20261113.json',report['margin_upload']['files'])
                    self.assertTrue((batch/'upload-intent.json').exists())
                    self.assertTrue(mirror.load_state(root/'state/uploads.json')['pending'])
                    with self.assertRaises(ValueError):mirror.upload_with_report(root,batch,{},self.paths(root))
                self.assertEqual(launch.call_count,1)
                self.assertFalse((root/'coordination.md').exists())

    def test_empty_early_and_closed_day_never_launch(self):
        for now,trading in [(clock('2026-11-13',18,9),True),(clock('2026-11-14',18,10),False)]:
            with self.subTest(now=now),tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);collection,raws=self.collect(root,now=now,trading=trading)
                self.assertEqual(raws,{});self.assertEqual(collection['records'],[])
                batch=root/'batch';batch.mkdir()
                with patch.object(mirror.subprocess,'run',side_effect=AssertionError('NO_LAUNCHER')):
                    value=mirror.upload_with_report(root,batch,{},self.paths(root))
                self.assertEqual(value['status'],'NO_NEW_FILES')
                self.assertFalse((batch/'upload-intent.json').exists())

    def test_invalid_margin_originals_never_enter_upload_manifest(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);collection,raws=self.collect(root,valid=False)
            self.assertEqual(len(collection['gaps']),2);self.assertEqual(collection['records'],[])
            batch=root/'batch';batch.mkdir()
            with patch.object(mirror.subprocess,'run',side_effect=AssertionError('NO_LAUNCHER')) as launch:
                value=mirror.upload_with_report(root,batch,{},self.paths(root))
            self.assertEqual(value['status'],'NO_NEW_FILES');self.assertEqual(launch.call_count,0)
            self.assertFalse((batch/'manifest.json').exists())
            self.assertFalse(any(p.is_file() for p in (root/'data-cache').rglob('*')))
            for kind,(_,prefix) in mirror.MARGIN_ENDPOINTS.items():
                failure=root/'state/failures'/(prefix+'20261113.json')
                self.assertEqual(failure.with_name(failure.name+'.error-body.txt').read_bytes(),raws[kind])
                self.assertEqual(mirror.load_state(failure.with_name(failure.name+'.meta.json'))['status'],'pending')
            self.assertFalse((root/'coordination.md').exists())

    def test_pending_margin_retries_never_launch_then_valid_bytes_upload_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def launch_batch(command,**kwargs):
                return self.launcher(Path(command[-1]).parent)(command,**kwargs)
            with patch.object(mirror.subprocess,'run',side_effect=launch_batch) as launch:
                for minute in [10,40]:
                    collection,_=self.collect(root,valid=False,now=clock('2026-11-13',18,minute))
                    batch=root/'batches'/str(minute);batch.mkdir(parents=True)
                    report={'margin':collection}
                    self.assertEqual(mirror.upload_with_report(root,batch,report,self.paths(root))['status'],'NO_NEW_FILES')
                    self.assertEqual(report['margin_upload']['status'],'NO_NEW_FILES')
                    self.assertFalse((batch/'upload-intent.json').exists())
                    self.assertEqual(launch.call_count,0)
                    self.assertFalse(any(p.is_file() for p in (root/'data-cache').rglob('*')))
                    for path in (root/'state').glob('margin-*-pending.json'):
                        state=mirror.load_state(path)
                        self.assertEqual(state['status'],'pending')
                        self.assertEqual(state['attempts'],1 if minute==10 else 2)
                collection,raws=self.collect(root,now=clock('2026-11-13',19,40))
                self.assertEqual(collection['gaps'],[]);self.assertEqual(len(raws),2)
                batch=root/'batches/success';batch.mkdir()
                report={'margin':collection}
                self.assertEqual(mirror.upload_with_report(root,batch,report,self.paths(root))['status'],'DONE')
                self.assertEqual(report['margin_upload']['status'],'DONE')
                self.assertEqual(launch.call_count,1)
                files=mirror.load_state(batch/'manifest.json')['files']
                expected=set()
                for kind,(_,prefix) in mirror.MARGIN_ENDPOINTS.items():
                    name=prefix+'20261113.json';expected.update([name,name+'.meta.json'])
                    self.assertEqual((root/'data-cache'/name).read_bytes(),raws[kind])
                    self.assertTrue(mirror.load_state(root/'data-cache'/(name+'.meta.json'))['valid_original'])
                self.assertEqual({row['relative_path'] for row in files},expected)
                self.assertFalse(mirror.load_state(root/'state/uploads.json')['pending'])
                self.collect(root,now=clock('2026-11-13',20,10))
                again=root/'batches/again';again.mkdir()
                self.assertEqual(mirror.upload_with_report(root,again,{},self.paths(root))['status'],'NO_NEW_FILES')
                self.assertEqual(launch.call_count,1)
            self.assertEqual((root/'coordination.md').read_text().count('WAKE_APP'),1)

    def test_final_margin_failure_uploads_only_one_meta_per_market_once(self):
        for minute in [40,41]:
            with self.subTest(final_minute=minute),tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp)
                self.collect(root,valid=False)
                previous={kind:mirror.load_state(root/'state'/('margin-'+kind+'-2026-11-13-pending.json'))['error']
                          for kind in mirror.MARGIN_ENDPOINTS}
                collection,raws=self.collect(root,valid=False,now=clock('2026-11-13',23,minute))
                self.assertEqual(len(raws),2 if minute==40 else 0)
                self.assertTrue(all(gap['status']=='final_failure' for gap in collection['gaps']))
                batch=root/'batches/final';batch.mkdir(parents=True)
                with patch.object(mirror.subprocess,'run',side_effect=self.launcher(batch)) as launch:
                    report={'margin':collection}
                    self.assertEqual(mirror.upload_with_report(root,batch,report,self.paths(root))['status'],'DONE')
                    self.assertEqual(report['margin_upload']['status'],'DONE')
                    files=mirror.load_state(batch/'manifest.json')['files']
                    expected={prefix+'20261113.json.meta.json' for _,prefix in mirror.MARGIN_ENDPOINTS.values()}
                    self.assertEqual({row['relative_path'] for row in files},expected)
                    self.assertTrue(all(not row['valid_original'] for row in files))
                    before={row['relative_path']:Path(row['local_path']).read_bytes() for row in files}
                    for kind,(_,prefix) in mirror.MARGIN_ENDPOINTS.items():
                        meta=mirror.load_state(root/'data-cache'/(prefix+'20261113.json.meta.json'))
                        self.assertEqual(meta['status'],'final_failure')
                        self.assertEqual(meta['last_fetch_error'],previous[kind])
                        self.assertEqual(meta['error'],'MARGIN_DEADLINE_MISSED' if minute==41 else previous[kind])
                        self.assertIsNone(meta['bytes']);self.assertIsNone(meta['sha256'])
                    again,again_raws=self.collect(root,valid=False,now=clock('2026-11-13',23,50))
                    self.assertEqual(again,{'records':[],'gaps':[]});self.assertEqual(again_raws,{})
                    next_batch=root/'batches/next';next_batch.mkdir()
                    self.assertEqual(mirror.upload_with_report(root,next_batch,{},self.paths(root))['status'],'NO_NEW_FILES')
                    self.assertEqual(launch.call_count,1)
                self.assertEqual({str(p.relative_to(root/'data-cache')):p.read_bytes()
                                  for p in (root/'data-cache').rglob('*') if p.is_file()},before)
                self.assertFalse((root/'coordination.md').exists())

    def test_cli_persists_margin_failure_and_recovers_same_batch_readback(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def collect(*args,**kwargs):
                result,_=self.collect(root)
                return result
            def launch(command,**kwargs):
                return self.launcher(Path(command[-1]).parent,'exit')(command,**kwargs)
            args=['mirror','--root',str(root),'--content-root',str(root/'content'),
                  '--feed-runs-root',str(root/'feed'),'--upload']
            with patch.object(mirror.sys,'argv',args),patch.object(mirror.socket,'gethostname',return_value='jcv-code-dev'),\
                 patch.object(mirror,'workspace_paths',return_value=self.paths(root)),\
                 patch.object(mirror,'refresh_feed_content',return_value={'content_root':root/'content','episode':'ep70'}),\
                 patch.object(mirror,'collect',side_effect=collect),patch.object(mirror.subprocess,'run',side_effect=launch):
                with self.assertRaisesRegex(ValueError,'UPLOAD_UNKNOWN'):mirror.main()
            batch=next((root/'batches').iterdir())
            self.assertEqual(mirror.load_state(batch/'report.json')['margin_upload']['status'],'FAILED')
            # Supply native readback for the same intent; recovery must not upload again.
            manifest=mirror.load_state(batch/'manifest.json')
            rows=[{**r,'readback_sha256':r['sha256'],'mime_type':r['mime'],
                   'file_id':'fixture','parent_id':'fixture'} for r in manifest['files']]
            mirror.save(batch/'upload-receipt.json',{'status':'DONE','files':rows})
            args=['mirror','--root',str(root),'--content-root',str(root/'content'),'--upload-batch',str(batch)]
            with patch.object(mirror.sys,'argv',args),patch.object(mirror.socket,'gethostname',return_value='jcv-code-dev'),\
                 patch.object(mirror,'workspace_paths',return_value=self.paths(root)),\
                 patch.object(mirror.subprocess,'run',side_effect=AssertionError('NO_REUPLOAD')),patch('sys.stdout',new=io.StringIO()):
                mirror.main()
            self.assertEqual(mirror.load_state(batch/'report.json')['margin_upload']['status'],'DONE')
            self.assertFalse(mirror.load_state(root/'state/uploads.json')['pending'])


class FridayNumbersFirstSupplementTest(unittest.TestCase):
    """JP-82 tests #7, #8, #9, #11: Friday numbers-first, supplement, noop, crash rerun & 18:40 deduction."""

    def _fri_snapshot(self, *, date='2026-11-13', episode='ep72', numbers=False, research=False, extra=None):
        num = int(episode[2:])
        entry = {'episode': num, 'air_date': date, 'slot_type': 'fri', 'status': 'in_production'}
        prior_ep = f'ep{num - 2}'
        values = {
            'episode-registry.json': {
                'active_episode': episode,
                'episodes': {
                    episode: entry,
                    prior_ep: {'episode': num - 2, 'air_date': '2026-11-06', 'slot_type': 'fri', 'status': 'published'},
                },
            },
            f'{prior_ep}/published-calls.json': {'episode': prior_ep},
            f'{prior_ep}/frozen-calls.json': {'episode': prior_ep},
            f'{prior_ep}/forecast-contracts.json': {'episode': prior_ep},
        }
        if numbers:
            mp_path = f'{episode}/editorial-intake-sources/postclose/market-pack.postclose.json'
            sb_path = f'{episode}/editorial-intake-sources/postclose/sector-board.postclose.json'
            mp_raw = json.dumps({'episode': num, 'as_of': date}).encode()
            sb_raw = json.dumps({'episode': num, 'window': {'as_of': date}}).encode()
            values[mp_path] = mp_raw
            values[sb_path] = sb_raw
            values[f'{episode}/editorial-intake.postclose-delta.json'] = {
                'schema_version': 'editorial-intake/postclose-delta-v1',
                'episode': episode.upper(),
                'phase': 'postclose_delta',
                'air_date': f'{date}(Fri)',
                'market_delta': {'after_as_of': f'{date}(Fri)'},
                'current_source_receipts': [
                    {'id': 'current_market_pack', 'role': 'closing_market_delta', 'path': mp_path, 'sha256': mirror.digest(mp_raw)},
                    {'id': 'current_sector_board', 'role': 'closing_candidate_delta', 'path': sb_path, 'sha256': mirror.digest(sb_raw)},
                ],
            }
        if research:
            news_raw = json.dumps({'episode': episode, 'code': '9991'}).encode()
            state_raw = (extra or {}).get('data/industry-map-series-state.json', json.dumps({'v': 1}).encode())
            if not isinstance(state_raw, bytes):
                state_raw = json.dumps(state_raw).encode()
            values[f'{episode}/editorial-intake-sources/research/news.json'] = news_raw
            values['data/industry-map-series-state.json'] = state_raw
            values[f'{episode}/cowork/brief.research.json'] = {
                'episode': episode, 'air_date': date, 'slot_type': 'fri', 'phase': 'research',
                'required_inputs': [
                    {'role': 'research_news', 'path': f'{episode}/editorial-intake-sources/research/news.json',
                     'bytes': len(news_raw), 'sha256': mirror.digest(news_raw)},
                    {'role': 'industry_map_state', 'path': 'data/industry-map-series-state.json',
                     'bytes': len(state_raw), 'sha256': mirror.digest(state_raw)},
                ],
            }
        if extra:
            for k, v in extra.items():
                values[k] = v
        rows = []
        for rel, val in values.items():
            raw = val if isinstance(val, bytes) else (val if isinstance(val, str) else json.dumps(val)).encode()
            rows.append({'path': rel, 'bytes': len(raw), 'sha256': mirror.digest(raw),
                         'base64': __import__('base64').b64encode(raw).decode()})
        return {
            'at_utc': f'{date}T15:40:00+08:00', 'episode': episode, 'active_episode': episode,
            'registry_entry': entry, 'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'},
            'files': rows, 'gaps': [],
        }

    def _run_builder(self, root, name, snap, *, data_as_of='2026-11-13', feed_number=1,
                     previous_manifest=None, supplement=False, deadline_reached=False):
        snap_path = root / f'{name}-snapshot.json'
        snap_path.write_text(json.dumps(snap))
        out = root / name
        cmd = ['node', str(TOOLS / 'prepare-drive-session.mjs'),
               '--snapshot', str(snap_path), '--out', str(out),
               '--data-as-of', data_as_of, '--feed-number', str(feed_number)]
        if previous_manifest:
            cmd += ['--previous-manifest', str(previous_manifest)]
        if supplement:
            cmd.append('--supplement')
        if deadline_reached:
            cmd.append('--deadline-reached')
        proc = subprocess.run(cmd, capture_output=True, text=True)
        lines = [line for line in proc.stdout.splitlines() if line.startswith('{')]
        return proc.returncode, json.loads(lines[-1]) if lines else {'stderr': proc.stderr}

    def _done_record(self, date, manifest_path, *, episode='ep72', feed_number=1, core_ready=False):
        raw = Path(manifest_path).read_bytes()
        m = json.loads(raw)
        sha = mirror.digest(raw)
        ready = {'status': m['status'], 'episode': episode, 'feed_number': feed_number, 'core_ready': core_ready,
                 'manifest': str(manifest_path), 'manifest_sha256': sha}
        upload = {'status': 'DONE', 'episode': episode, 'final_manifest_path': str(manifest_path),
                  'final_manifest_sha256': sha, 'packet_id': cycle.PACKET_ID,
                  'packet_raw_sha256': m['files'][-1]['sha256']}
        return {'status': 'DONE', 'date': date, 'slot': 'fri', 'feed_number': feed_number,
                'preparation': ready, 'upload': upload}

    def test_jp82_7_friday_numbers_1540_supplement_1550_feed2_deducts_both(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            date = '2026-11-13'
            # 15:40 numbers ready, no research -> pack 1 sends immediately with send_reason=numbers.
            snap1 = self._fri_snapshot(date=date, numbers=True, research=False,
                                       extra={'data/industry-map-series-state.json': {'v': 1}})
            rc1, r1 = self._run_builder(root, 'pack1', snap1, data_as_of=date)
            self.assertEqual((rc1, r1['status'], r1['send_reason'], r1['core_ready']), (0, 'READY_PARTIAL', 'numbers', False))
            p1_path = Path(r1['manifest'])
            p1_bytes = p1_path.read_bytes()
            # 15:50 research arrives, revising pinned state file and adding new research file.
            snap_s = self._fri_snapshot(date=date, numbers=True, research=True,
                                        extra={'data/industry-map-series-state.json': {'v': 2},
                                               'ep72/supp-new.json': {'code': '9991'}})
            rcs, rs = self._run_builder(root, 'supp', snap_s, data_as_of=date, previous_manifest=p1_path, supplement=True)
            self.assertEqual((rcs, rs['send_reason'], rs['core_ready']), (0, 'research', True))
            ps_path = Path(rs['manifest'])
            (state / f'{date}-fri-supplement.json').write_text(json.dumps(
                self._done_record(date, ps_path, feed_number='supplement', core_ready=True)))
            # 18:40 feed 2 merges pack 1 + DONE supplement via build_prior_deliveries.
            with patch.object(cycle, 'verify_upload_receipt', side_effect=lambda r, d: d):
                prior_path = cycle.build_prior_deliveries(state, date, 'ep72', str(p1_path), root / 'prior-deliveries.json', mac_local=False)
            self.assertEqual(p1_path.read_bytes(), p1_bytes)
            merged = json.loads(Path(prior_path).read_text())
            self.assertEqual(merged['files'][-1]['publish_last'], True)
            self.assertEqual(merged['files'][-1]['sha256'], json.loads(p1_bytes)['files'][-1]['sha256'])
            # Feed 2 snapshot adds one post-supplement file; only that file should be emitted.
            snap2 = self._fri_snapshot(date=date, numbers=True, research=True,
                                       extra={'data/industry-map-series-state.json': {'v': 2},
                                              'ep72/supp-new.json': {'code': '9991'},
                                              'ep72/feed2-only.json': {'code': '9992'}})
            rc2, r2 = self._run_builder(root, 'feed2', snap2, data_as_of=date, feed_number=2, previous_manifest=prior_path)
            self.assertEqual(rc2, 0)
            m2 = json.loads(Path(r2['manifest']).read_text())
            sent = [r['source'] for r in m2['files'] if not r['publish_last'] and r['source'] != 'generated routing note']
            self.assertEqual(sent, ['ep72/feed2-only.json'])
            self.assertNotIn('ep72/supp-new.json', sent)
            self.assertNotIn('data/industry-map-series-state.json', sent)

    def test_jp82_8_friday_cutoff_1600_then_supplement_carries_numbers_and_research(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            date = '2026-11-13'
            snap1 = self._fri_snapshot(date=date, numbers=False, research=False, extra={'ep72/hold.json': {'v': 1}})
            rc1, r1 = self._run_builder(root, 'pack1', snap1, data_as_of=date, deadline_reached=True)
            self.assertEqual((rc1, r1['status'], r1['send_reason'], r1['core_ready']), (0, 'READY_PARTIAL', 'cutoff', False))
            # 16:05 both numbers and research arrive together -> supplement carries both.
            snap_s = self._fri_snapshot(date=date, numbers=True, research=True, extra={'ep72/hold.json': {'v': 1}})
            rcs, rs = self._run_builder(root, 'supp', snap_s, data_as_of=date, previous_manifest=r1['manifest'], supplement=True)
            self.assertEqual((rcs, rs['numbers_ready'], rs['core_ready'], rs['send_reason']), (0, True, True, 'research'))
            ms = json.loads(Path(rs['manifest']).read_text())
            sent = [r['source'] for r in ms['files'] if not r['publish_last'] and r['source'] != 'generated routing note']
            self.assertIn('ep72/editorial-intake.postclose-delta.json', sent)
            self.assertIn('ep72/cowork/brief.research.json', sent)

    def test_jp82_9_friday_no_numbers_no_research_all_day_noop_and_feed2_normal(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            date = '2026-11-13'
            snap = self._fri_snapshot(date=date, numbers=False, research=False, extra={'ep72/hold.json': {'v': 1}})
            rc1, r1 = self._run_builder(root, 'pack1', snap, data_as_of=date, deadline_reached=True)
            self.assertEqual((rc1, r1['core_ready'], r1['numbers_ready'], r1['send_reason']), (0, False, False, 'cutoff'))
            p1_path = Path(r1['manifest'])
            # 16:30 supplement cutoff with zero new files -> NO_NEW_FILES, no manifest.
            rcs, rs = self._run_builder(root, 'supp', snap, data_as_of=date, previous_manifest=p1_path, supplement=True, deadline_reached=True)
            self.assertEqual((rcs, rs['status'], rs['manifest']), (3, 'NO_NEW_FILES', None))
            # Controller writes noop receipt without creating state/<key>.json.
            (state / f'{date}-fri-1.json').write_text(json.dumps(self._done_record(date, p1_path, feed_number=1, core_ready=False)))
            with patch.object(cycle, 'verify_upload_receipt', side_effect=lambda r, d: d):
                supp_out = cycle.execute_supplement(
                    clock(date, 16, 30), state,
                    lambda *a, **kw: {'status': 'NO_NEW_FILES', 'episode': 'ep72', 'reason': 'NO_NEW_FILES'},
                    lambda r: self.fail('no upload'), json.loads((state / f'{date}-fri-1.json').read_text()))
            self.assertEqual(supp_out['status'], 'NO_NEW_FILES')
            self.assertFalse((state / f'{date}-fri-supplement.json').exists())
            self.assertTrue((state / f'noops/{date}-fri-supplement.json').is_file())
            # 18:40 feed 2 runs normally deducting only pack 1.
            self.assertEqual(cycle.build_prior_deliveries(state, date, 'ep72', str(p1_path), root / 'prior.json', mac_local=False), str(p1_path))
            rc2, r2 = self._run_builder(root, 'feed2', snap, data_as_of=date, feed_number=2, previous_manifest=p1_path)
            self.assertEqual(rc2, 0)
            m2 = json.loads(Path(r2['manifest']).read_text())
            self.assertEqual([r['source'] for r in m2['files'] if not r['publish_last'] and r['source'] != 'generated routing note'], [])

    def test_jp82_11_supplement_crash_unknown_rerun_no_resend_and_feed2_no_deduction(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            date = '2026-11-13'
            snap1 = self._fri_snapshot(date=date, numbers=True, research=False)
            _, r1 = self._run_builder(root, 'pack1', snap1, data_as_of=date)
            p1_path = Path(r1['manifest'])
            p1_done = self._done_record(date, p1_path, feed_number=1, core_ready=False)
            (state / f'{date}-fri-1.json').write_text(json.dumps(p1_done))
            # Supplement crashed mid-upload leaving UPLOAD_INTENT_UNKNOWN.
            (state / f'{date}-fri-supplement.json').write_text(json.dumps({
                'status': 'UPLOAD_INTENT_UNKNOWN', 'date': date, 'slot': 'fri',
                'feed_number': 'supplement', 'stage': 'upload',
                'preparation': {'status': 'READY', 'episode': 'ep72'},
            }))
            # Rerun of 15:35 slot returns ALREADY_STOPPED for supplement and never uploads.
            with patch.object(cycle, 'verify_upload_receipt', side_effect=lambda r, d: d):
                rerun = cycle.execute_supplement(
                    clock(date, 15, 55), state,
                    lambda *a, **kw: self.fail('must not re-prepare'),
                    lambda r: self.fail('must not re-upload'),
                    {'status': 'ALREADY_DONE', 'previous': p1_done})
            self.assertEqual(rerun['status'], 'ALREADY_STOPPED')
            # 18:40 feed 2 does NOT deduct unproven supplement files.
            self.assertEqual(cycle.build_prior_deliveries(state, date, 'ep72', str(p1_path), root / 'prior.json', mac_local=False), str(p1_path))

    def test_jp82_fix12_friday_e2e_main_pack1_supplement_then_1840_feed2(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; runs = root / 'runs'
            date = '2026-11-13'
            snap1 = self._fri_snapshot(date=date, numbers=True, research=False,
                                       extra={'data/industry-map-series-state.json': {'v': 1}})
            snap_s = self._fri_snapshot(date=date, numbers=True, research=True,
                                        extra={'data/industry-map-series-state.json': {'v': 2},
                                               'ep72/supp-only.json': {'code': '9991'}})
            snap2 = self._fri_snapshot(date=date, numbers=True, research=True,
                                       extra={'data/industry-map-series-state.json': {'v': 2},
                                              'ep72/supp-only.json': {'code': '9991'},
                                              'ep72/feed2-only.json': {'code': '9992'}})
            _, r1 = self._run_builder(root, 'pack1', snap1, data_as_of=date)
            p1_path = Path(r1['manifest'])
            p1_final = p1_path.parent / 'final-upload-manifest.json'
            p1_final.write_bytes(p1_path.read_bytes())
            r1_ready = {**r1, 'run': str(p1_path.parent), 'manifest_sha256': mirror.digest(p1_path.read_bytes()), 'feed_number': 1}
            _, rs = self._run_builder(root, 'supp', snap_s, data_as_of=date, previous_manifest=p1_final, supplement=True)
            ps_path = Path(rs['manifest'])
            ps_final = ps_path.parent / 'final-upload-manifest.json'
            ps_final.write_bytes(ps_path.read_bytes())
            rs_ready = {**rs, 'run': str(ps_path.parent), 'manifest_sha256': mirror.digest(ps_path.read_bytes()), 'feed_number': 'supplement'}
            def fake_upload(ready):
                mf = Path(ready['manifest'])
                fm = mf.parent / 'final-upload-manifest.json'
                if not fm.exists():
                    fm.write_bytes(mf.read_bytes())
                data = json.loads(fm.read_bytes())
                return {'status': 'DONE', 'episode': 'ep72', 'source_manifest_sha256': ready['manifest_sha256'],
                        'final_manifest_path': str(fm), 'final_manifest_sha256': mirror.digest(fm.read_bytes()),
                        'packet_id': cycle.PACKET_ID, 'packet_raw_sha256': data['files'][-1]['sha256']}
            class ClockFirst(dt.datetime):
                @classmethod
                def now(cls, tz=None): return cls(2026, 11, 13, 7, 40, tzinfo=dt.timezone.utc).astimezone(tz)
            def wait_runner(cmd, **kw):
                chosen = rs_ready if '--supplement' in cmd else r1_ready
                return subprocess.CompletedProcess(cmd, 0, json.dumps(chosen), '')
            with patch.object(cycle.datetime, 'datetime', ClockFirst), patch.object(cycle.platform, 'system', return_value='Darwin'), \
                    patch.object(cycle, 'require_development_host'), patch.object(cycle.subprocess, 'run', side_effect=wait_runner), \
                    patch.object(cycle, 'preflight_upload', side_effect=lambda r: r), \
                    patch.object(cycle, 'api_upload', side_effect=fake_upload), \
                    patch.object(cycle, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(cycle, 'after_feed', return_value=None):
                with contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(cycle.main(['--state-root', str(state), '--run-root', str(runs)]), 0)
            self.assertEqual(json.loads((state / f'{date}-fri-1.json').read_text())['status'], 'DONE')
            self.assertEqual(json.loads((state / f'{date}-fri-supplement.json').read_text())['status'], 'DONE')
            # Now 18:40 execute_slot actually runs feed 2 through build_prior_deliveries + prepare-drive-session.mjs.
            feed2_manifest = {}
            def prepare2(d, s, feed_number=1, previous_manifest=None, expected_episode=None, **kw):
                prior = cycle.build_prior_deliveries(state, d, expected_episode, previous_manifest, root / 'prior-e2e.json', mac_local=False)
                rc2, r2 = self._run_builder(root, 'feed2-e2e', snap2, data_as_of=d, feed_number=feed_number, previous_manifest=prior)
                self.assertEqual(rc2, 0)
                feed2_manifest['data'] = json.loads(Path(r2['manifest']).read_text())
                return {**r2, 'manifest_sha256': mirror.digest(Path(r2['manifest']).read_bytes())}
            with patch.object(cycle, 'preflight_upload', side_effect=lambda r: r), \
                    patch.object(cycle, 'verify_upload_receipt', side_effect=lambda r, d: d):
                res2 = cycle.execute_slot(clock(date, 18, 40), state, prepare2, fake_upload)
            self.assertEqual(res2['status'], 'DONE')
            sent2 = [r['source'] for r in feed2_manifest['data']['files'] if not r['publish_last'] and r['source'] != 'generated routing note']
            self.assertEqual(sent2, ['ep72/feed2-only.json'])

    def test_jp82_r2_supplement_deferred_to_1840_delivers_brief_and_new_files_with_single_alert(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); state = root / 'state'; state.mkdir()
            date = '2026-11-13'
            snap1 = self._fri_snapshot(date=date, numbers=False, research=False,
                                       extra={'ep72/holdings-source.md': 'fixture'})
            _, r1 = self._run_builder(root, 'pack1', snap1, data_as_of=date, deadline_reached=True)
            p1_path = Path(r1['manifest'])
            p1_final = p1_path.parent / 'final-upload-manifest.json'
            p1_final.write_bytes(p1_path.read_bytes())
            p1_done = self._done_record(date, p1_final, feed_number=1, core_ready=False)
            (state / f'{date}-fri-1.json').write_text(json.dumps(p1_done))
            snap_s = self._fri_snapshot(date=date, numbers=True, research=True,
                                        extra={'ep72/holdings-source.md': 'fixture',
                                               'ep72/late-new.json': {'code': '9991'}})
            _, rs = self._run_builder(root, 'supp', snap_s, data_as_of=date, previous_manifest=p1_final, supplement=True)
            rs_ready = {**rs, 'run': str(Path(rs['manifest']).parent),
                        'manifest_sha256': mirror.digest(Path(rs['manifest']).read_bytes()), 'feed_number': 'supplement'}
            class ClockLate(dt.datetime):
                @classmethod
                def now(cls, tz=None): return cls(2026, 11, 13, 9, 7, 50, tzinfo=dt.timezone.utc).astimezone(tz)
            alerts = []
            def collect_alert(res, run_root):
                alerts.append(res)
            with patch.object(cycle.datetime, 'datetime', ClockLate), \
                    patch.object(cycle, 'preflight_upload', side_effect=lambda r: r), \
                    patch.object(cycle, 'verify_upload_receipt', side_effect=lambda r, d: d):
                supp_res = cycle.execute_supplement(
                    ClockLate.now(cycle.TAIPEI), state,
                    lambda *a, **kw: rs_ready, lambda r: self.fail('must defer to 18:40'), p1_done)
            self.assertEqual((supp_res['status'], supp_res['reason']), ('STOPPED', 'SUPPLEMENT_DEFERRED_TO_SECOND_FEED'))
            collect_alert(supp_res, root)
            # 18:40 feed 2 uses real prepare-drive-session.mjs and ships brief + late-new.json.
            def fake_upload(ready):
                mf = Path(ready['manifest'])
                fm = mf.parent / 'final-upload-manifest.json'
                if not fm.exists():
                    fm.write_bytes(mf.read_bytes())
                data = json.loads(fm.read_bytes())
                return {'status': 'DONE', 'episode': 'ep72', 'source_manifest_sha256': ready['manifest_sha256'],
                        'final_manifest_path': str(fm), 'final_manifest_sha256': mirror.digest(fm.read_bytes()),
                        'packet_id': cycle.PACKET_ID, 'packet_raw_sha256': data['files'][-1]['sha256']}
            feed2_manifest = {}
            def prepare2(d, s, feed_number=1, previous_manifest=None, expected_episode=None, **kw):
                prior = cycle.build_prior_deliveries(state, d, expected_episode, previous_manifest, root / 'prior.json', mac_local=False)
                rc2, r2 = self._run_builder(root, 'feed2', snap_s, data_as_of=d, feed_number=feed_number, previous_manifest=prior)
                self.assertEqual(rc2, 0)
                feed2_manifest['data'] = json.loads(Path(r2['manifest']).read_text())
                return {**r2, 'manifest_sha256': mirror.digest(Path(r2['manifest']).read_bytes())}
            with patch.object(cycle, 'preflight_upload', side_effect=lambda r: r), \
                    patch.object(cycle, 'verify_upload_receipt', side_effect=lambda r, d: d):
                res2 = cycle.execute_slot(clock(date, 18, 40), state, prepare2, fake_upload)
            self.assertEqual(res2['status'], 'DONE')
            self.assertIsNone(cycle.alert_friday_stop(res2, coordination=root / 'coord.md', notification_root=root, runner=self.fail))
            sent2 = {r['source'] for r in feed2_manifest['data']['files'] if not r['publish_last'] and r['source'] != 'generated routing note'}
            self.assertIn('ep72/cowork/brief.research.json', sent2)
            self.assertIn('ep72/late-new.json', sent2)
            self.assertEqual(len(alerts), 1)

    def test_jp82_r2_e2e_friday_and_wednesday_broken_brief_numbers_still_ship(self):
        import shutil
        tools = Path(__file__).resolve().parent
        wait_spec = importlib.util.spec_from_file_location('wait_r2_e2e', tools / 'wait-drive-session.py')
        wait = importlib.util.module_from_spec(wait_spec); wait_spec.loader.exec_module(wait)

        def write_methods(root):
            methods = root / 'methods'
            methods.mkdir(parents=True, exist_ok=True)
            shutil.copytree(tools.parent / 'method', methods / 'method')
            for name in ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md', 'audience-and-tone.md', 'pre-write-transcript-review.md']:
                (methods / name).write_text('method fixture\n')
            return methods

        def put(formal, rel, val):
            target = formal / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            raw = val if isinstance(val, bytes) else (val if isinstance(val, str) else json.dumps(val)).encode()
            target.write_bytes(raw)
            return {'path': rel, 'bytes': len(raw), 'sha256': mirror.digest(raw)}

        def make_real_runner(formal):
            reader_url = (tools / 'read-drive-formal-inputs.mjs').as_uri()
            prep_url = (tools / 'prepare-drive-session.mjs').as_uri()
            def run_cmd(command, **kw):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    out = command[command.index('--out') + 1]
                    req = {
                        'episode': command[command.index('--episode') + 1],
                        'air_date': command[command.index('--air-date') + 1],
                        'slot': command[command.index('--slot') + 1],
                        'require_active': True,
                    }
                    if '--without-brief' in command:
                        req['without_brief'] = command[command.index('--without-brief') + 1]
                    patch_code = (
                        f"source_context = lambda mac_local: ({{'kind': 'mac-local/v1', "
                        f"'host_uuid_sha256': {'a' * 64!r}, 'volume_uuid_sha256': {'b' * 64!r}, "
                        f"'root': {str(formal)!r}}}, Path({str(formal)!r}))\n"
                        "open_original = lambda root, path, mac_local: path.open('rb')\n"
                    )
                    script = f"""
import {{ spawnSync }} from 'node:child_process';
import {{ collectFormal }} from {json.dumps(reader_url)};
const patch = {json.dumps(patch_code)};
const run = (bin, args, opts) => {{
  const idx = opts.input.indexOf('\\nprint(json.dumps(mac_stage(');
  return spawnSync(bin, args, {{ ...opts, input: opts.input.slice(0, idx) + '\\n' + patch + opts.input.slice(idx) }});
}};
try {{
  console.log(JSON.stringify(collectFormal({{ macLocal: true, target: {json.dumps(out)}, formalRoot: {json.dumps(str(formal))}, request: {json.dumps(req)}, run }})));
}} catch (err) {{
  console.error(err.message); process.exitCode = 1;
}}
"""
                    return subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, env=kw.get('env'), timeout=kw.get('timeout', 30))
                if command[1].endswith('prepare-drive-session.mjs'):
                    opt = lambda f: command[command.index(f) + 1] if f in command else None
                    prev = opt('--previous-manifest')
                    script = f"""
import fs from 'node:fs';
import {{ buildSession }} from {json.dumps(prep_url)};
const res = buildSession({{
  snapshot: JSON.parse(fs.readFileSync({json.dumps(opt('--snapshot'))})),
  out: {json.dumps(opt('--out'))},
  dataAsOf: {json.dumps(opt('--data-as-of'))},
  macLocal: {'true' if '--mac-local' in command else 'false'},
  methodRoot: {json.dumps(opt('--method-root'))},
  deadlineReached: {'true' if '--deadline-reached' in command else 'false'},
  feedNumber: {int(opt('--feed-number') or 1)},
  previousManifest: {json.dumps(prev)} ? JSON.parse(fs.readFileSync({json.dumps(prev)})) : undefined,
  supplement: {'true' if '--supplement' in command else 'false'},
  lateFirst: {'true' if '--late-first' in command else 'false'},
  formalRoot: {json.dumps(str(formal))},
}});
console.log(JSON.stringify(res));
if (['NOT_READY', 'STOPPED', 'NO_NEW_FILES'].includes(res.status)) process.exitCode = 3;
"""
                    return subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, env=kw.get('env'), timeout=kw.get('timeout', 30))
                return subprocess.run(command, **kw)
            return run_cmd

        def fake_upload(ready):
            mf = Path(ready['manifest'])
            fm = mf.parent / 'final-upload-manifest.json'
            fm.write_bytes(mf.read_bytes())
            data = json.loads(fm.read_bytes())
            return {'status': 'DONE', 'episode': ready['episode'], 'source_manifest_sha256': ready['manifest_sha256'],
                    'final_manifest_path': str(fm), 'final_manifest_sha256': mirror.digest(fm.read_bytes()),
                    'packet_id': cycle.PACKET_ID, 'packet_raw_sha256': data['files'][-1]['sha256']}

        def run_wait(formal, methods, run_dir, date, slot, hour, minute, *, feed_number=1, supplement=False, previous=None, on_read=None):
            clock = [0]
            base = make_real_runner(formal)
            def runner(cmd, **kw):
                if on_read and cmd[1].endswith('read-drive-formal-inputs.mjs') and '--without-brief' not in cmd:
                    on_read(clock[0])
                return base(cmd, **kw)
            args = ['--mac-local', '--root', str(run_dir), '--method-root', str(methods),
                    '--episode', 'auto' if not previous else ('ep72' if slot == 'fri' else 'ep71'),
                    '--air-date', date, '--slot', slot, '--feed-number', str(feed_number)]
            if supplement:
                args.append('--supplement')
            if previous:
                args += ['--previous-manifest', str(previous)]
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                rc = wait.main(args, wall_now=dt.datetime.fromisoformat(f'{date}T{hour:02d}:{minute:02d}:00').replace(tzinfo=wait.TAIPEI),
                               now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
            lines = [json.loads(l) for l in out.getvalue().splitlines() if l.startswith('{')]
            return rc, lines[-1]

        # ---- Friday E2E: numbers arrive 16:02, brief always mismatched ----
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve(); formal = root / 'formal'; state = root / 'state'; state.mkdir()
            methods = write_methods(root)
            date = '2026-11-13'
            entry = {'episode': 72, 'air_date': date, 'slot_type': 'fri', 'status': 'in_production'}
            put(formal, 'episode-registry.json', {'active_episode': 'ep72', 'episodes': {'ep72': entry}})
            put(formal, 'ep72/holdings-source.md', 'fixture')
            put(formal, 'ep72/editorial-intake-sources/research/r.json', {'code': '9991'})
            put(formal, 'ep72/cowork/brief.research.json', {
                'episode': 'ep72', 'air_date': date, 'slot_type': 'fri', 'phase': 'research',
                'required_inputs': [{'role': 'research', 'path': 'ep72/editorial-intake-sources/research/r.json',
                                     'bytes': len(json.dumps({'code': '9991'}).encode()), 'sha256': '0' * 64}],
            })
            # 1) Pack 1 polls at 15:55 (no numbers yet, broken brief), ships at 16:00 cutoff, 0 alerts.
            rc1, ptr1 = run_wait(formal, methods, root / 'r1', date, 'fri', 15, 55)
            self.assertEqual((rc1, ptr1['numbers_ready']), (0, False))
            self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', ptr1['brief_withheld'])
            p1_done = {'status': 'DONE', 'date': date, 'slot': 'fri', 'feed_number': 1,
                       'preparation': ptr1, 'upload': fake_upload(ptr1)}
            (state / f'{date}-fri-1.json').write_text(json.dumps(p1_done))
            self.assertIsNone(cycle.alert_friday_stop(p1_done, coordination=root / 'coord.md', notification_root=root, runner=self.fail))
            # 2) At 16:02 the 3 numbers files arrive, brief still broken -> supplement ships all 3 + 1 alert.
            mp = put(formal, 'ep72/market-pack.json', {'episode': 72, 'as_of': date})
            sb = put(formal, 'ep72/editorial-intake-sources/sector-board.json', {'episode': 72, 'window': {'as_of': date}})
            put(formal, 'ep72/editorial-intake.postclose-delta.json', {
                'episode': 'ep72', 'phase': 'postclose_delta',
                'market_delta': {'after_as_of': date + 'T13:30:00+08:00'},
                'current_source_receipts': [
                    {'id': 'current_market_pack', **mp},
                    {'id': 'current_sector_board', **sb},
                ],
            })
            rc_s, ptr_s = run_wait(formal, methods, root / 'rs', date, 'fri', 16, 5,
                                   supplement=True, previous=p1_done['upload']['final_manifest_path'])
            self.assertEqual(rc_s, 0)
            supp_manifest = json.loads(Path(ptr_s['manifest']).read_text())
            supp_sources = {r['source'] for r in supp_manifest['files'] if not r['publish_last']}
            for expected_src in ('ep72/market-pack.json', 'ep72/editorial-intake-sources/sector-board.json', 'ep72/editorial-intake.postclose-delta.json'):
                self.assertIn(expected_src, supp_sources)
            supp_done = {'status': 'DONE', 'date': date, 'slot': 'fri', 'feed_number': 'supplement',
                         'first_pack_numbers_ready': False, 'preparation': ptr_s, 'upload': fake_upload(ptr_s)}
            (state / f'{date}-fri-supplement.json').write_text(json.dumps(supp_done))
            bodies = []
            alert_runner = lambda cmd, **kw: (bodies.append(cmd[-1]), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1]
            al_s = cycle.alert_friday_stop(supp_done, coordination=root / 'coord.md', notification_root=root, runner=alert_runner)
            self.assertEqual(al_s['status'], 'FRIDAY_FEED_BRIEF_WITHHELD')
            self.assertIn('研究重點這次核對不過，這一批沒送它（當天前面送過的仍在）；其他新檔已送', bodies[-1])
            # 3) 17:20 mainline unaffected.
            issuance_rel = f'ep72/{cycle.formal_reader.MAINLINE_ISSUANCE}'
            issuance_raw = json.dumps({'episode': 'ep72', 'selection_date': date, 'status': 'FROZEN', 'calls': [{'kind': 'CASH'}]}).encode()
            import base64 as _b64
            with patch.object(cycle, 'verify_upload_receipt', side_effect=lambda r, d: d), \
                    patch.object(cycle.formal_reader, 'collect', return_value={
                        'episode': 'ep72', 'files': [{'path': issuance_rel, 'bytes': len(issuance_raw),
                        'sha256': mirror.digest(issuance_raw), 'base64': _b64.b64encode(issuance_raw).decode()}]}):
                ml = cycle.prepare_mainline(date, state, root / 'ml')
            self.assertEqual(ml['status'], 'READY')
            # 4) 18:40 feed 2 ships new file, deducts pack 1 + supplement, 1 alert.
            put(formal, 'ep72/editorial-intake-sources/evening-note.json', {'code': '9992'})
            with patch.object(cycle, 'verify_upload_receipt', side_effect=lambda r, d: d):
                prior = cycle.build_prior_deliveries(state, date, 'ep72', p1_done['upload']['final_manifest_path'], root / 'prior.json', mac_local=False)
            rc2, ptr2 = run_wait(formal, methods, root / 'r2', date, 'fri', 18, 40, feed_number=2, previous=prior)
            self.assertEqual(rc2, 0)
            m2 = json.loads(Path(ptr2['manifest']).read_text())
            sent2 = {r['source'] for r in m2['files'] if not r['publish_last'] and r['source'] != 'generated routing note'}
            self.assertIn('ep72/editorial-intake-sources/evening-note.json', sent2)
            self.assertNotIn('ep72/market-pack.json', sent2)
            f2_done = {'status': 'DONE', 'date': date, 'slot': 'fri', 'feed_number': 2,
                       'preparation': ptr2, 'upload': fake_upload(ptr2)}
            al_2 = cycle.alert_friday_stop(f2_done, coordination=root / 'coord.md', notification_root=root, runner=alert_runner)
            self.assertEqual(al_2['status'], 'FRIDAY_FEED_BRIEF_WITHHELD')
            self.assertIn('研究重點這次核對不過，這一批沒送它（當天前面送過的仍在）；其他新檔已送', bodies[-1])
            self.assertEqual(len(bodies), 2)

        # ---- Wednesday E2E: pack 1 has numbers, supplement has no new files + broken brief -> STOPPED + 1 alert ----
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve(); formal = root / 'formal'; state = root / 'state'; state.mkdir()
            methods = write_methods(root)
            date = '2026-11-11'
            entry = {'episode': 71, 'air_date': date, 'slot_type': 'wed', 'status': 'in_production'}
            put(formal, 'episode-registry.json', {'active_episode': 'ep71', 'episodes': {'ep71': entry}})
            put(formal, 'ep71/sector-board.json', {'episode': 71, 'window': {'as_of': date}})
            put(formal, 'ep71/market-pack.json', {'episode': 71, 'as_of': date})
            put(formal, 'ep71/deliverables.json', {'schema_version': 1, 'episode': 71, 'slot': 'wed'})
            put(formal, 'ep71/editorial-intake-sources/research/r.json', {'code': '9991'})
            put(formal, 'ep71/cowork/brief.research.json', {
                'episode': 'ep71', 'air_date': date, 'slot_type': 'wed', 'phase': 'research',
                'required_inputs': [{'role': 'research', 'path': 'ep71/editorial-intake-sources/research/r.json',
                                     'bytes': len(json.dumps({'code': '9991'}).encode()), 'sha256': '0' * 64}],
            })
            rc1, ptr1 = run_wait(formal, methods, root / 'r1', date, 'wed', 15, 35)
            self.assertEqual((rc1, ptr1['numbers_ready'], ptr1['send_reason']), (0, True, 'numbers'))
            p1_done = {'status': 'DONE', 'date': date, 'slot': 'wed', 'preparation': ptr1, 'upload': fake_upload(ptr1)}
            self.assertIsNone(cycle.alert_friday_stop(p1_done, coordination=root / 'coord.md', notification_root=root, runner=self.fail))
            rc_s, stopped_s = run_wait(formal, methods, root / 'rs', date, 'wed', 17, 5,
                                       supplement=True, previous=p1_done['upload']['final_manifest_path'])
            self.assertEqual((rc_s, stopped_s['status']), (3, 'STOPPED'))
            self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', stopped_s['failure_reason'])
            wed_bodies = []
            al_w = cycle.alert_friday_stop(
                {**stopped_s, 'date': date, 'slot': 'wed', 'feed_number': 'supplement',
                 'first_pack_numbers_ready': True, 'stage': 'prepare', 'preparation': None},
                coordination=root / 'coord.md', notification_root=root,
                runner=lambda cmd, **kw: (wed_bodies.append(cmd[-1]), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
            self.assertEqual(al_w['reason'], 'SOURCE_REFERENCE_BINDING_MISMATCH')
            self.assertNotIn('今天的數字也還沒送到', wed_bodies[-1])


if __name__=='__main__':unittest.main()
