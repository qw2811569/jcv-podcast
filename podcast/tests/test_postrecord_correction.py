"""Real correction/build/projection boundaries; fake provider and local Notion only."""
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import sys
import unittest
from unittest import mock

import test_postrecord_transcript as legacy
MODULE, REAL_COMMAND, REAL_WINDOW, TOOLS = legacy.MODULE, legacy.REAL_COMMAND, legacy.REAL_WINDOW, legacy.TOOLS

REAL_FITS = MODULE.stage_fits

class CorrectionTest(unittest.TestCase):
    setUp = legacy.PostrecordTest.setUp
    rss = legacy.PostrecordTest.rss
    asr = legacy.PostrecordTest.asr
    run_job = legacy.PostrecordTest.run_job

    def state(self):
        return json.loads((self.root/'data/postrecord-jobs/ep99/state.json').read_bytes())

    def scenario(self, value):
        self.settings['correction']['launcher_argv'] = [sys.executable,str(TOOLS/'fixtures/fake-correction-cli.py'),value]

    def test_three_modes_and_enabling_reuses_asr_and_counters(self):
        config=self.settings.pop('notion_config')
        self.settings['notion_append_enabled']=False
        self.settings['correction']['enabled']=False
        with mock.patch.object(MODULE,'resolve_page',side_effect=AssertionError('ASR-only cannot need Notion')):
            first=self.run_job()
        self.assertEqual(first['status'],'ASR_READY')
        self.assertEqual(set(first['stages']),{'download','asr'})
        self.assertEqual(self.calls,1)
        self.assertEqual(self.notion_calls,[])
        self.settings['correction']['enabled']=True
        second=self.run_job()
        self.assertEqual(second['status'],'CORRECTED_LOCAL_READY')
        self.assertEqual(second['generation'],first['generation'])
        self.assertEqual(second['correction_dispatches'],1)
        self.assertEqual(self.notion_calls,[])
        self.settings['notion_append_enabled']=True
        self.settings['notion_config']=config
        third=self.run_job()
        self.assertEqual(third['status'],'NOTION_READBACK_VERIFIED')
        self.assertEqual(third['generation'],first['generation'])
        self.assertEqual(third['stages']['asr']['attempts'],1)
        self.assertEqual(third['correction_dispatches'],1)
        self.assertEqual(len(third['switch_history']),3)
        self.assertEqual(self.calls,1)

    def test_reference_read_failure_records_gap_without_blocking_correction(self):
        def unavailable(argv, directory, log, lock_fd, **kwargs):
            if 'names-reference' in argv:
                raise RuntimeError('reference GET unavailable')
            return self.boundary(argv,directory,log,lock_fd,**kwargs)
        with mock.patch.object(MODULE,'run_command',side_effect=unavailable):
            result=self.run_job()
        self.assertEqual(result['status'],'NOTION_READBACK_VERIFIED')
        request=json.loads(next((self.root/'data/postrecord-jobs/ep99').rglob('request.json')).read_text())
        self.assertEqual(request['context']['reference_gap'],'reference_gap')
        self.assertEqual(request['script'],'')
        self.assertEqual(result['correction_dispatches'],1)

    def test_saved_script_reaches_model_and_sealed_request(self):
        def reference(argv, directory, log, lock_fd, **kwargs):
            if 'names-reference' in argv:
                Path(argv[-2]).write_text(json.dumps({'words':['緯創'],'script':'這是本集口播稿，不是逐字稿。'}))
                return
            return self.boundary(argv,directory,log,lock_fd,**kwargs)
        with mock.patch.object(MODULE,'run_command',side_effect=reference):
            result=self.run_job()
        request_file=next((self.root/'data/postrecord-jobs/ep99').rglob('request.json'))
        request=json.loads(request_file.read_text())
        self.assertIsNone(request['context']['reference_gap'])
        self.assertEqual(request['script'],'這是本集口播稿，不是逐字稿。')
        self.assertIn('<untrusted_script>\n'+request['script'],(request_file.parent/'input.txt').read_text())
        self.assertEqual(result['status'],'NOTION_READBACK_VERIFIED')

    def test_invalid_switch_and_missing_launcher_fail_before_any_job(self):
        self.settings['correction']['enabled']=False
        with self.assertRaisesRegex(ValueError,'CORRECTION_REQUIRED'): self.run_job()
        self.settings['correction']['enabled']=True
        self.settings['correction'].pop('launcher_argv')
        with self.assertRaisesRegex(ValueError,'LAUNCHER_REQUIRED'): self.run_job()
        self.assertFalse((self.root/'data/postrecord-jobs').exists())
        self.assertEqual(self.notion_calls,[])

    def test_disabled_is_normal_noop(self):
        self.settings['enabled']=False
        self.assertEqual(self.run_job()['status'],'DISABLED')
        self.assertFalse((self.root/'data/postrecord-jobs').exists())

    def test_correction_failure_never_builds_or_calls_notion(self):
        self.scenario('truncated')
        with self.assertRaisesRegex(MODULE.CorrectionProposalError,'CORRECTION_REJECTED'): self.run_job()
        state=self.state()
        self.assertEqual(state['status'],'RETRY_WAIT')
        self.assertNotIn('failure_incident',state)
        self.assertEqual(state['correction_dispatches'],1)
        self.assertNotIn('build',state['stages'])
        self.assertEqual(self.notion_calls,[])
        self.assertEqual((self.ep/'ep99-逐字稿.md').read_text(),'本人已修改，保留原件\n')

    def test_candidate_text_is_private_and_marker_is_in_synced_projection(self):
        self.scenario('uncertain')
        result=self.run_job()
        text=Path(result['handoff']['transcript']).read_text()
        self.assertIn('〔ASR·待確認〕',text)
        self.assertNotIn('PRIVATE_CANDIDATE',text)
        self.assertNotIn('PRIVATE_REASON',text)
        unresolved=list((self.root/'data/postrecord-jobs/ep99').rglob('unresolved.json'))
        self.assertEqual(json.loads(unresolved[0].read_bytes())[0]['candidate'],'PRIVATE_CANDIDATE')
        self.assertEqual(sum('--apply' in call for call in self.notion_calls),1)

    def test_failure_backoff_total_three_dispatches_no_asr_replay_and_single_incident(self):
        self.scenario('provider-failure')
        start=datetime.fromisoformat('2026-11-06T22:00:00+08:00')
        sends=[]
        def sender(text): sends.append(text); return {'action':'notified'}
        for attempt,minutes in enumerate((0,10,40),1):
            with self.assertRaisesRegex(RuntimeError,'PROVIDER_FAILED'):
                self.run_job(now=start+timedelta(minutes=minutes))
            state=self.state()
            self.assertEqual(state['correction_dispatches'],attempt)
            self.assertEqual(state['status'],'BLOCKED' if attempt==3 else 'RETRY_WAIT')
            for status in ('CORRECTION_FAILED','OVERDUE','BLOCKED'):
                MODULE.notify_event(self.root,self.settings,'ep99',status,'同一失敗',sender=sender)
            if attempt < 3:
                waiting=self.run_job(now=start+timedelta(minutes=minutes+1))
                self.assertEqual(waiting['correction_dispatches'],attempt)
        with self.assertRaisesRegex(ValueError,'POSTRECORD_HELD'): self.run_job()
        self.assertEqual(len(sends),1)
        self.assertEqual(self.calls,1)
        self.assertEqual(self.notion_calls,[])

    def test_structural_responses_retry_three_times_then_notify_once(self):
        for scenario in ('truncated','cross-episode','empty','bad-json'):
            with self.subTest(scenario=scenario):
                # Each scenario runs in a separate ephemeral job/root.
                case=CorrectionTest();case.setUp()
                self.addCleanup(case.doCleanups)
                case.scenario(scenario)
                start=datetime.fromisoformat('2026-11-01T22:00:00+08:00')
                sent=[]
                def notifier(root,settings,ep,status,reason=''):
                    return MODULE.notify_event(root,settings,ep,status,reason,
                        sender=lambda text:(sent.append(text) or {'action':'notified'}))
                for attempt,minutes in enumerate((0,10,40),1):
                    result=MODULE.run_tick(case.root,case.settings,case.rss(),now=start+timedelta(minutes=minutes),
                        notifier=notifier,transcribe=case.asr,_test_allow_loopback_http=True)
                    state=case.state()
                    self.assertEqual(state['correction_dispatches'],attempt)
                    self.assertEqual(state['status'],'BLOCKED' if attempt==3 else 'RETRY_WAIT')
                    self.assertEqual(len(sent),1 if attempt==3 else 0)
                self.assertEqual(case.calls,1)
                self.assertEqual(case.notion_calls,[])
                case.doCleanups()

    def test_code_fence_partial_and_multiple_uncertain_reach_real_consumer(self):
        for scenario in ('code-fence','partial','multi-uncertain'):
            with self.subTest(scenario=scenario):
                case=CorrectionTest();case.setUp()
                self.addCleanup(case.doCleanups)
                case.scenario(scenario)
                result=case.run_job()
                self.assertEqual(result['status'],'NOTION_READBACK_VERIFIED')
                validation=json.loads(next((case.root/'data/postrecord-jobs/ep99').rglob('validation.json')).read_text())
                if scenario!='code-fence':self.assertEqual(validation['rejected_patches'][0]['reason'],'ZERO_HIT')
                if scenario=='multi-uncertain':
                    text=Path(result['handoff']['transcript']).read_text()
                    self.assertEqual(text.count('〔ASR·待確認〕'),2)
                case.doCleanups()

    def test_timeout_is_unknown_and_explicit_resume_cannot_redispatch(self):
        self.scenario('timeout')
        self.settings['correction']['budget']['timeout_seconds']=1
        with self.assertRaises(TimeoutError): self.run_job()
        self.assertEqual(self.state()['stages']['correct']['status'],'unknown')
        with self.assertRaisesRegex(ValueError,'INTERRUPTED'): self.run_job(resume_interrupted=True)
        self.assertEqual(self.state()['correction_dispatches'],1)
        self.assertEqual(self.notion_calls,[])

    def test_process_environment_is_empty_except_required_allowlist(self):
        with mock.patch.dict(os.environ,{'NOTION_TOKEN':'SYNTHETIC','OPENAPI_MCP_HEADERS':'SYNTHETIC',
                'ANTHROPIC_API_KEY':'SYNTHETIC','OPENAI_API_KEY':'SYNTHETIC','NODE_OPTIONS':'--invalid-inherited-option'}):
            result=self.run_job()
        self.assertEqual(result['status'],'NOTION_READBACK_VERIFIED')
        # fake CLI asserts cwd==private HOME and none of these values were inherited.

    def test_recording_preflight_defers_without_spending_then_reuses_asr_at_22(self):
        self.settings['notion_append_enabled']=False
        self.settings['correction']['enabled']=False
        self.run_job()
        self.settings['correction']['enabled']=True
        at=datetime.fromisoformat('2026-11-06T12:59:00+08:00')
        with mock.patch.object(MODULE,'stage_fits',side_effect=REAL_FITS):
            result=self.run_job(now=at)
            self.assertEqual(result['status'],'DEFERRED_RECORDING_WINDOW')
            self.assertEqual(result.get('correction_dispatches',0),0)
            self.assertNotIn('correct',result['stages'])
            result=self.run_job(now=at.replace(hour=22,minute=0))
            self.assertEqual(result['status'],'CORRECTED_LOCAL_READY')
        self.assertEqual(self.calls,1)

    def test_tampered_bundle_or_uncertain_list_stops_before_writer(self):
        self.settings['notion_append_enabled']=False
        result=self.run_job()
        bundle=next((self.root/'data/postrecord-jobs/ep99').rglob('unresolved.json'))
        bundle.write_text('[]\nCHANGED')
        self.settings['notion_append_enabled']=True
        with self.assertRaisesRegex(ValueError,'OUTPUT_CHANGED'): self.run_job()
        self.assertEqual(self.notion_calls,[])
        self.assertEqual(self.calls,1)

    def test_unit_remaining_budget_defers_without_charging_model(self):
        import types
        self.settings['notion_append_enabled']=False
        self.settings['correction']['enabled']=False
        first=self.run_job()
        self.settings['correction']['enabled']=True
        clock=types.SimpleNamespace(monotonic=mock.Mock(side_effect=[0,7440]))
        with mock.patch.object(MODULE,'time',clock):
            result=self.run_job()
        self.assertEqual(result['status'],'DEFERRED_RUNTIME_BUDGET')
        self.assertEqual(result.get('correction_dispatches',0),0)
        self.assertEqual(result['generation'],first['generation'])
        self.assertEqual(self.calls,1)
        self.assertEqual(self.run_job()['status'],'CORRECTED_LOCAL_READY')

    def test_asr_preflight_1250_does_not_start_long_stage_or_charge_attempt(self):
        self.settings['notion_append_enabled']=False
        self.settings['correction']['enabled']=False
        with mock.patch.object(MODULE,'stage_fits',side_effect=REAL_FITS):
            result=self.run_job(now=datetime.fromisoformat('2026-11-06T12:50:00+08:00'))
        self.assertEqual(result['status'],'DEFERRED_RECORDING_WINDOW')
        self.assertNotIn('asr',result['stages'])
        self.assertEqual(self.calls,0)

    def test_waiting_page_has_no_limit_and_one_overdue_incident(self):
        sent=[]
        def notifier(root,settings,ep,status,reason=''):
            return MODULE.notify_event(root,settings,ep,status,reason,
                sender=lambda text:(sent.append(text) or {'action':'notified'}))
        with mock.patch.object(MODULE,'resolve_page',side_effect=ValueError('POSTRECORD_PAGE_MATCHES_0')):
            for _ in range(4):
                result=MODULE.run_tick(self.root,self.settings,self.rss(),notifier=notifier,
                    transcribe=self.asr,_test_allow_loopback_http=True)
                self.assertEqual(result[-1]['status'],'WAITING_NOTION_PAGE')
        admission=json.loads((self.root/'data/postrecord-jobs/ep99/admission.json').read_bytes())
        self.assertEqual(admission['attempts'],0)
        self.assertEqual(self.calls,1)
        self.assertEqual(self.state()['correction_dispatches'],1)
        self.assertEqual(len(sent),1)
        self.assertEqual(self.notion_calls,[])
        self.assertEqual(self.run_job()['status'],'NOTION_READBACK_VERIFIED')


class NativeChildTest(unittest.TestCase):
    def test_command_timeout_terminates_descendant_group(self):
        import fcntl
        import signal
        import subprocess
        import tempfile
        import time
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);lock=root/'worker.lock';pid=root/'pid'
            fd=os.open(lock,os.O_CREAT|os.O_RDWR,0o600)
            fcntl.flock(fd,fcntl.LOCK_EX)
            script=("import subprocess,sys,time;from pathlib import Path;"
                "child=subprocess.Popen([sys.executable,'-c','import time;time.sleep(30)']);"
                f"Path({str(pid)!r}).write_text(str(child.pid));time.sleep(30)")
            try:
                with self.assertRaises(subprocess.TimeoutExpired):
                    REAL_COMMAND([sys.executable,'-c',script],root,root/'command.log',fd,timeout=1)
                child=int(pid.read_text())
                proc=Path(f'/proc/{child}/stat')
                deadline=time.monotonic()+2
                while proc.exists() and proc.read_text().split()[2]!='Z' and time.monotonic()<deadline:
                    time.sleep(.02)
                self.assertTrue(not proc.exists() or proc.read_text().split()[2]=='Z')
            finally:
                os.close(fd)


if __name__=='__main__': unittest.main()
