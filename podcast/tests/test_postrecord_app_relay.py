"""Offline app path: real worker/validator/builder, fake Bridge/Drive/launcher/Notion."""
import base64
from datetime import datetime, timedelta
import importlib.util
import json
from pathlib import Path
import sys
import unittest
from unittest import mock

import test_postrecord_transcript as legacy
W, TOOLS = legacy.MODULE, legacy.TOOLS
spec=importlib.util.spec_from_file_location('app_relay',TOOLS/'run-postrecord-correction-relay.py')
R=importlib.util.module_from_spec(spec);spec.loader.exec_module(R)


class FakeDrive:
    def __init__(self):
        self.files={};self.writes=[];self.folders=[];self.mode=None
    def folder(self,parent,name):
        self.folders.append((parent,name));return 'fake-material-folder'
    def put(self,parent,file,mime):
        raw=file.read_bytes();ident='id-'+file.name
        self.writes.append((parent,file.name))
        self.files[ident]={'id':ident,'name':file.name,'parent':parent,'mime':mime,'raw':raw}
        if self.mode == 'write-unknown': raise TimeoutError('uploaded but lost ack')
        if self.mode == 'crash': raise KeyboardInterrupt()
        return {'id':ident,**R.identity(raw),'readback_sha256':R.sha(raw)}
    def listing(self,parent):
        if self.mode == 'read-fail' and parent == 'fake-answers': raise RuntimeError('read unavailable')
        return [{k:v for k,v in row.items() if k!='raw'} for row in self.files.values() if row['parent']==parent]
    def raw(self,ident): return self.files[ident]['raw']
    def verify(self,ident,parent,name,mime):
        row=self.files[ident]
        if (row['parent'],row['name'],row['mime']) != (parent,name,mime): raise ValueError('METADATA')


class FakeBridge:
    def __init__(self,root,now=None): self.root=root;self.now=now;self.deliveries=[];self.unknown=False
    def waiting(self): return R.EXCHANGE.exchange(self.root,{'action':'list'})['jobs']
    def deliver(self,info,raw):
        self.deliveries.append(raw)
        receipt=R.EXCHANGE.exchange(self.root,{'action':'deliver','episode':info['episode'],
            'request_id':info['request_id'],'sha256':R.sha(raw),'base64':base64.b64encode(raw).decode()},now=self.now)
        if self.unknown: raise TimeoutError('delivered but ack unknown')
        return receipt


class AppRelayTest(unittest.TestCase):
    setUp = legacy.PostrecordTest.setUp
    rss = legacy.PostrecordTest.rss
    asr = legacy.PostrecordTest.asr
    run_job = legacy.PostrecordTest.run_job

    def setup_app(self):
        self.settings['correction']['route']='app'
        self.settings['correction'].pop('launcher_argv')
        self.settings['correction'].pop('model')
        self.config={'enabled':True,'folders':{'data_cache':'fake-data-cache','requests':'fake-requests','answers':'fake-answers'},
            'launcher_argv':[sys.executable,str(TOOLS/'fixtures/fake-app-wake.py')],
            'answer_timeout_seconds':3600,'max_wakes':1,'wake_interval_seconds':600}
        self.at=datetime.fromisoformat('2026-11-07T00:00:00+08:00')
        self.relay_root=self.root.parent/'relay';self.drive=FakeDrive();self.bridge=FakeBridge(self.root,self.at)
        self.alerts=[];self.wakes=[];self.relay_ticks=0
        self.result=self.run_job(now=self.at)
        self.assertEqual(self.result['status'],'WAITING_CORRECTION')
        self.assertNotIn('build',self.result['stages'])
        self.assertEqual(self.notion_calls,[])
        self.proposal={'schema':'asr-correction-proposal/v2','episode':'ep99','reviewed_cue_count':2,'last_cue_id':'2',
            'patches':[{'cue_id':'1','from':'韭采之聲','to':'韭菜之聲','kind':'name'}], 'uncertain':[]}
        self.answer_mode='normal'

    def launcher(self,config,brief,log):
        self.wakes.append(brief.read_text())
        code=R.wake(config,brief,log) # actual child; fake executable only
        if self.answer_mode!='silent' and code==200:
            state=json.loads((brief.parent/'state.json').read_bytes())
            raw=json.dumps(self.proposal,ensure_ascii=False).encode() if self.answer_mode!='bad-json' else b'{bad'
            self.drive.files['app-answer']={'id':'app-answer','name':state['answer_name'],
                'parent':'fake-answers','mime':'application/json','raw':raw}
        return code

    def relay(self,now=None,**kwargs):
        if now is None:
            now=self.at+timedelta(minutes=10*self.relay_ticks)
        self.relay_ticks+=1
        return R.tick(self.config,self.relay_root,self.drive,self.bridge,launcher=self.launcher,
            notifier=lambda config,directory,status:self.alerts.append(status),now=now or self.at,**kwargs)

    def test_normal_round_trip_original_bytes_real_validator_builder_and_writer(self):
        self.setup_app()
        with mock.patch.dict(R.os.environ,{'AGENT_BRIDGE_REMOTE_TOKEN':'SYNTHETIC','NOTION_TOKEN':'SYNTHETIC'}):
            result=self.relay()[0]
        self.assertEqual(result['status'],'DONE')
        self.assertEqual(len(self.wakes),1)
        self.assertEqual(len(self.drive.writes),4)
        self.assertEqual(len(self.bridge.deliveries),1)
        self.assertEqual(self.bridge.deliveries[0],self.drive.files['app-answer']['raw'])
        final=self.run_job(now=self.at)
        self.assertEqual(final['status'],'NOTION_READBACK_VERIFIED')
        self.assertEqual(final.get('correction_dispatches',0),0)
        self.assertIn('韭菜之聲',Path(final['handoff']['transcript']).read_text())
        self.assertEqual(self.calls,1)
        self.assertEqual(sum('--apply' in x for x in self.notion_calls),1)
        self.assertEqual(self.relay(),[])
        self.assertEqual(self.alerts,[])

    def test_restarts_wait_without_double_wake_or_upload(self):
        self.setup_app();self.answer_mode='silent'
        for minute in (0,10,20):
            self.assertEqual(self.relay(self.at+timedelta(minutes=minute))[0]['status'],'WAITING_ANSWER')
            self.assertEqual(self.run_job(now=self.at+timedelta(minutes=minute))['status'],'WAITING_CORRECTION')
        self.assertEqual(len(self.wakes),1)
        self.assertEqual(len(self.drive.writes),4)
        self.assertEqual(self.calls,1)
        self.assertEqual(self.run_job(now=self.at)['stages']['correct']['attempts'],1)

    def test_app_timeout_alerts_both_sides_and_never_writes(self):
        self.setup_app();self.answer_mode='silent'
        self.relay()
        self.assertEqual(self.relay(self.at+timedelta(hours=1))[0]['status'],'APP_TIMEOUT')
        sent=[]
        results=W.run_tick(self.root,self.settings,self.rss(),now=self.at+timedelta(hours=1),
            transcribe=self.asr,_test_allow_loopback_http=True,notifier=lambda *args:sent.append(args))
        self.assertEqual(results[-1]['status'],'CORRECTION_APP_TIMEOUT')
        self.assertTrue(sent)
        self.assertIn('APP_TIMEOUT',self.alerts)
        self.assertEqual(self.run_job(now=self.at+timedelta(hours=2))['status'],'CORRECTION_APP_TIMEOUT')
        self.assertEqual(self.notion_calls,[])
        self.assertEqual(len(self.wakes),1)

    def test_invalid_schema_and_all_rejected_stop_in_named_state_with_alert(self):
        for mode in ('bad-json','cross-episode','all-rejected'):
            case=AppRelayTest();case.setUp();self.addCleanup(case.doCleanups);case.setup_app()
            if mode=='bad-json':case.answer_mode='bad-json'
            elif mode=='cross-episode':case.proposal['episode']='ep98'
            else:case.proposal['patches'][0].update({'from':'不存在','to':'假字'})
            self.assertEqual(case.relay()[0]['status'],'DONE')
            sent=[]
            result=W.run_tick(case.root,case.settings,case.rss(),now=case.at,transcribe=case.asr,
                _test_allow_loopback_http=True,notifier=lambda *args:sent.append(args))
            self.assertEqual(result[-1]['status'],'CORRECTION_INVALID_PROPOSAL')
            self.assertTrue(sent)
            self.assertEqual(case.notion_calls,[])
            self.assertEqual(len(case.wakes),1)
            self.assertEqual(case.run_job(now=case.at)['status'],'CORRECTION_INVALID_PROPOSAL')
            case.doCleanups()

    def test_recording_window_defers_then_writes_once_after_22(self):
        self.setup_app();self.relay()
        # Correct/build may be ready, but the writer still checks the real clock boundary.
        window=datetime.fromisoformat('2026-11-11T15:00:00+08:00')
        original_fits=R.load('real_window',TOOLS/'run-postrecord-transcript.py').stage_fits
        with mock.patch.object(W,'stage_fits',side_effect=original_fits):
            self.assertEqual(self.run_job(now=window)['status'],'DEFERRED_RECORDING_WINDOW')
            self.assertEqual(self.notion_calls,[])
            final=self.run_job(now=window.replace(hour=22))
        self.assertEqual(final['status'],'NOTION_READBACK_VERIFIED')
        self.assertEqual(len(self.wakes),1)

    def test_unknown_upload_and_delivery_are_durable_and_never_resent(self):
        for action in ('upload','delivery'):
            case=AppRelayTest();case.setUp();self.addCleanup(case.doCleanups);case.setup_app()
            if action=='upload':case.drive.mode='write-unknown'
            else:case.bridge.unknown=True
            first=case.relay()[0]
            self.assertTrue(first['status'].endswith('_UNKNOWN'))
            writes=len(case.drive.writes);deliveries=len(case.bridge.deliveries)
            for _ in range(2):self.assertEqual(case.relay()[0]['status'],first['status'])
            self.assertEqual(len(case.drive.writes),writes)
            self.assertEqual(len(case.bridge.deliveries),deliveries)
            case.doCleanups()

    def test_killed_process_intent_never_retries_after_restart(self):
        self.setup_app();self.drive.mode='crash'
        with self.assertRaises(KeyboardInterrupt):self.relay()
        self.assertEqual(self.relay()[0]['status'],'UPLOAD_INPUT.TXT_UNKNOWN')
        self.assertEqual(len(self.drive.writes),1)
        self.assertEqual(len(self.wakes),0)

    def test_unknown_wake_never_repeats_even_explicit_retry(self):
        self.setup_app()
        self.config['launcher_argv'].insert(2,'unknown');self.config['max_wakes']=3
        result=self.relay()[0]
        self.assertEqual(result['status'],'WAKE_UNKNOWN')
        self.relay(self.at+timedelta(hours=1),retry_wake={'episode':'ep99','request_id':result['request_id']})
        self.assertEqual(len(self.wakes),1)
        self.assertEqual(self.notion_calls,[])

    def test_proved_wake_failure_needs_explicit_bound_retry_and_interval(self):
        self.setup_app();self.config['max_wakes']=2
        self.config['launcher_argv'].insert(2,'failed')
        result=self.relay()[0];self.assertEqual(result['status'],'WAKE_FAILED')
        retry={'episode':'ep99','request_id':result['request_id']}
        self.config['launcher_argv'].remove('failed')
        self.relay(self.at+timedelta(minutes=1),retry_wake=retry)
        self.assertEqual(len(self.wakes),1)
        self.assertEqual(self.relay(self.at+timedelta(minutes=10),retry_wake=retry)[0]['status'],'DONE')
        self.assertEqual(len(self.wakes),2)

    def test_changed_generation_or_input_cannot_reset_wake_budget(self):
        self.setup_app();self.answer_mode='silent';self.relay()
        packet=self.bridge.waiting()[0];packet['exchange']['request_id']='f'*64
        with mock.patch.object(self.bridge,'waiting',return_value=[packet]):
            self.assertEqual(self.relay()[0]['status'],'SOURCE_CHANGED')
        self.assertEqual(len(self.wakes),1)

    def test_inbox_exact_replay_conflict_and_path_escape(self):
        self.setup_app();info=self.bridge.waiting()[0]['exchange'];raw=b'{untrusted}'
        first=self.bridge.deliver(info,raw)
        self.assertEqual(first,self.bridge.deliver(info,raw))
        with self.assertRaisesRegex(ValueError,'CONFLICT'):self.bridge.deliver(info,b'other')
        with self.assertRaisesRegex(ValueError,'EPISODE'):
            self.bridge.deliver({**info,'episode':'../../elsewhere'},raw)
        inbox=self.root/'data/postrecord-jobs/ep99'/info['inbox']
        self.assertEqual((inbox/'proposal.json').read_bytes(),raw)
        self.assertEqual(first['proposal'],R.identity(raw))

    def test_disabled_defaults_and_forbidden_inbox_never_construct_transport(self):
        self.assertEqual(R.tick({},self.root/'unused',None,None),[{'status':'DISABLED'}])
        self.assertFalse((self.root/'unused').exists())
        self.setup_app();self.config['folders']['requests']=R.FORBIDDEN
        with self.assertRaisesRegex(ValueError,'FOLDER_ALLOWLIST'):self.relay()
        self.assertEqual(self.drive.writes,[])
        self.assertEqual(self.wakes,[])


    def test_late_proposal_preserves_bytes_but_stops_before_build(self):
        self.setup_app();self.bridge.now=self.at+timedelta(hours=1)
        self.assertEqual(self.relay()[0]['status'],'DONE')
        with self.assertRaisesRegex(TimeoutError,'CORRECTION_APP_TIMEOUT'):self.run_job(now=self.bridge.now)
        state=json.loads((self.root/'data/postrecord-jobs/ep99/state.json').read_bytes())
        self.assertEqual(state['status'],'CORRECTION_APP_TIMEOUT')
        self.assertNotIn('build',state['stages'])
        self.assertEqual(self.notion_calls,[])

    def test_read_failures_have_durable_interval_and_cumulative_budget(self):
        self.setup_app();self.drive.mode='read-fail'
        first=self.relay()[0];self.assertEqual(first['read_attempts'],1)
        self.assertEqual(self.relay(self.at+timedelta(minutes=10))[0]['read_attempts'],2)
        self.assertEqual(self.relay(self.at+timedelta(minutes=20))[0]['read_attempts'],3)
        self.assertEqual(self.relay(self.at+timedelta(minutes=30))[0]['status'],'READ_RETRY_EXHAUSTED')
        self.assertEqual(self.relay(self.at+timedelta(minutes=40))[0]['read_attempts'],3)
        self.assertEqual(len(self.wakes),1)
        self.assertEqual(self.notion_calls,[])

    def test_material_sha_drift_never_uploads_or_wakes(self):
        self.setup_app();packet=self.bridge.waiting()[0]
        packet['files']['input.txt']=base64.b64encode(b'changed').decode()
        with mock.patch.object(self.bridge,'waiting',return_value=[packet]):
            self.assertEqual(self.relay()[0]['status'],'SOURCE_CHANGED')
        self.assertEqual(self.drive.writes,[])
        self.assertEqual(self.wakes,[])


class BridgePollTest(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)/'relay'
        self.config={'enabled':True,'folders':{'data_cache':'fake-data-cache','requests':'fake-requests','answers':'fake-answers'},
            'launcher_argv':[sys.executable,'fake-launcher']}
        self.bridge=mock.Mock();self.bridge.waiting.return_value=[]
        self.alerts=[]

    def tick(self,at):
        # Each call reads state from disk, just like independent timer processes.
        return R.tick(self.config,self.root,None,self.bridge,now=datetime.fromisoformat(at),
            notifier=lambda config,root,status:self.alerts.append(status))

    def test_outside_default_windows_never_reads_bridge(self):
        for at in ('2026-11-02T23:00:00+08:00','2026-11-04T17:59:59+08:00',
                '2026-11-05T12:00:00+08:00','2026-11-06T17:59:59+08:00',
                '2026-11-07T12:00:00+08:00','2026-11-08T00:00:00+08:00',
                '2026-11-04T09:59:59+00:00'):
            with self.subTest(at=at):
                self.assertEqual(self.tick(at),[{'status':'OUTSIDE_BRIDGE_WINDOW'}])
        self.bridge.waiting.assert_not_called();self.bridge.deliver.assert_not_called()
        self.assertFalse(self.root.exists())

    def test_default_windows_and_persisted_ten_minute_interval(self):
        for at in ('2026-11-04T18:00:00+08:00','2026-11-04T23:59:59+08:00',
                '2026-11-05T00:10:00+08:00','2026-11-05T11:59:59+08:00',
                '2026-11-06T10:00:00+00:00','2026-11-07T11:59:59+08:00'):
            self.assertEqual(self.tick(at),[])
        self.assertEqual(self.bridge.waiting.call_count,6)
        self.bridge.reset_mock()
        self.assertEqual(self.tick('2026-11-07T11:59:59.999999+08:00'),[{'status':'READ_RETRY_WAIT'}])
        self.bridge.waiting.assert_not_called();self.bridge.deliver.assert_not_called()

    def test_interval_skips_zero_reads_until_exactly_ten_minutes(self):
        self.tick('2026-11-06T18:00:00+08:00');self.bridge.reset_mock()
        for at in ('2026-11-06T18:00:00+08:00','2026-11-06T18:05:00+08:00','2026-11-06T18:09:59.999999+08:00'):
            self.assertEqual(self.tick(at),[{'status':'READ_RETRY_WAIT'}])
        self.bridge.waiting.assert_not_called();self.bridge.deliver.assert_not_called()
        self.assertEqual(self.tick('2026-11-06T18:10:00+08:00'),[])
        self.bridge.waiting.assert_called_once()

    def test_failed_or_interrupted_read_also_retains_interval(self):
        self.bridge.waiting.side_effect=TimeoutError()
        self.tick('2026-11-06T18:00:00+08:00');self.bridge.reset_mock()
        self.assertEqual(self.tick('2026-11-06T18:09:59+08:00'),[{'status':'READ_RETRY_WAIT'}])
        self.bridge.waiting.assert_not_called()
        self.bridge.waiting.side_effect=KeyboardInterrupt()
        with self.assertRaises(KeyboardInterrupt):self.tick('2026-11-06T18:10:00+08:00')
        self.bridge.reset_mock()
        self.assertEqual(self.tick('2026-11-06T18:19:59+08:00'),[{'status':'READ_RETRY_WAIT'}])
        self.bridge.waiting.assert_not_called()

    def test_read_ok_resets_consecutive_failure_budget(self):
        self.bridge.waiting.side_effect=[TimeoutError(),[],TimeoutError(),TimeoutError(),TimeoutError()]
        for minute,attempts,status in ((0,1,'BRIDGE_READ_RETRY_WAIT'),(10,0,None),
                (20,1,'BRIDGE_READ_RETRY_WAIT'),(30,2,'BRIDGE_READ_RETRY_WAIT'),(40,3,'BRIDGE_READ_EXHAUSTED')):
            result=self.tick(f'2026-11-06T18:{minute:02d}:00+08:00')
            self.assertEqual(result,[{'status':status}] if status else [])
            state=json.loads((self.root/'bridge-read.json').read_bytes())
            self.assertEqual(state['attempts'],attempts)
            if status is None:self.assertEqual(state['status'],'READ_OK')
        self.assertEqual(self.alerts,['BRIDGE_READ_EXHAUSTED'])
        self.assertEqual(self.tick('2026-11-06T18:50:00+08:00'),[{'status':'BRIDGE_READ_EXHAUSTED'}])
        self.assertEqual(self.bridge.waiting.call_count,5)

    def test_custom_window_and_interval_and_unsafe_interval_rejected(self):
        self.config['bridge_poll']={'timezone':'UTC','weekdays':[0],'start_hour':20,'end_hour':8,'interval_seconds':1200}
        self.assertEqual(self.tick('2026-11-02T19:59:59+00:00'),[{'status':'OUTSIDE_BRIDGE_WINDOW'}])
        self.assertEqual(self.tick('2026-11-02T20:00:00+00:00'),[])
        self.assertEqual(self.tick('2026-11-02T20:10:00+00:00'),[{'status':'READ_RETRY_WAIT'}])
        self.assertEqual(self.tick('2026-11-02T20:20:00+00:00'),[])
        self.assertEqual(self.tick('2026-11-03T07:59:59+00:00'),[])
        self.assertEqual(self.tick('2026-11-03T08:00:00+00:00'),[{'status':'OUTSIDE_BRIDGE_WINDOW'}])
        self.config['bridge_poll']['interval_seconds']=599
        self.bridge.reset_mock()
        with self.assertRaisesRegex(ValueError,'RELAY_BRIDGE_POLL'):self.tick('2026-11-02T20:00:00+00:00')
        self.bridge.waiting.assert_not_called()


class NativeAdapterTest(unittest.TestCase):
    def setUp(self):
        self.temp=__import__('tempfile').TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.file=Path(self.temp.name)/'input.txt';self.file.write_bytes('測試原bytes'.encode())
        self.drive=R.NativeDrive({'data_cache':'fake-data-cache','requests':'fake-requests','answers':'fake-answers'})
        self.reader=mock.Mock();self.drive.reader=self.reader
        self.reader.listing.return_value={'files':[]}
        self.reader.client.rpc.return_value={'result':{'structuredContent':{'id':'fake-id'}}}
        self.reader.metadata.return_value={'id':'fake-id','name':'input.txt','parents':['fake-data-cache'],'mimeType':'text/plain'}
        self.reader.raw.return_value=self.file.read_bytes()

    def test_native_upload_readback_sha_and_exact_scope(self):
        result=self.drive.put('fake-data-cache',self.file,'text/plain')
        self.assertEqual(result['sha256'],R.sha(self.file.read_bytes()))
        self.assertEqual(result['readback_sha256'],result['sha256'])
        call=self.reader.client.rpc.call_args.args
        self.assertEqual(call[0],'mcpServer/tool/call')
        self.assertEqual(call[1]['tool'],'google_drive.upload_file')
        self.assertEqual(call[1]['arguments']['file_uri'],str(self.file.resolve()))
        self.assertEqual(call[1]['arguments']['parent_folder_id'],'fake-data-cache')
        self.reader.raw.assert_called_once()

    def test_native_wrong_raw_and_wrong_metadata_reject_without_retry(self):
        self.reader.raw.return_value=b'preview is not raw'
        with self.assertRaisesRegex(ValueError,'READBACK_MISMATCH'):self.drive.put('fake-data-cache',self.file,'text/plain')
        self.assertEqual(self.reader.client.rpc.call_count,1)
        self.reader.metadata.return_value['parents']=['other-folder']
        with self.assertRaisesRegex(ValueError,'METADATA_MISMATCH'):self.drive.put('fake-data-cache',self.file,'text/plain')

    def test_native_same_name_different_bytes_and_forbidden_folder_cannot_overwrite(self):
        self.reader.listing.return_value={'files':[{'id':'fake-id','name':'input.txt'}]}
        self.reader.raw.return_value=b'drift'
        with self.assertRaisesRegex(ValueError,'READBACK_MISMATCH'):self.drive.put('fake-data-cache',self.file,'text/plain')
        self.reader.client.rpc.assert_not_called()
        with self.assertRaisesRegex(ValueError,'FOLDER_ALLOWLIST'):self.drive.put(R.FORBIDDEN,self.file,'text/plain')
        self.reader.client.rpc.assert_not_called()



class RelayAlertTest(unittest.TestCase):
    def test_unknown_send_never_repeats_and_known_failure_is_bounded(self):
        import tempfile
        import types
        with tempfile.TemporaryDirectory() as temp:
            directory=Path(temp);config={'node':'fake-node','coordination_file':str(directory/'coordination.md')}
            failed=types.SimpleNamespace(returncode=0,stdout=b'{"action":"send_failed"}')
            with mock.patch.object(R.subprocess,'run',return_value=failed) as send:
                for _ in range(5):R.alert(config,directory,'APP_TIMEOUT')
                self.assertEqual(send.call_count,3)
            unknown=directory/'unknown';unknown.mkdir()
            with mock.patch.object(R.subprocess,'run',side_effect=TimeoutError()) as send:
                R.alert(config,unknown,'WAKE_UNKNOWN');R.alert(config,unknown,'WAKE_UNKNOWN')
                self.assertEqual(send.call_count,1)
                self.assertEqual(json.loads((unknown/'alert.json').read_text())['status'],'unknown')
            self.assertIn('WAKE_UNKNOWN',(directory/'coordination.md').read_text())


if __name__=='__main__':unittest.main()
