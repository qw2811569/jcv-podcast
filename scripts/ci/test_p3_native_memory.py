"""Replay exact Codex-8r3 status bytes; all service/registration work is fake."""
import copy
import hashlib
import inspect
import json
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import patch
import test_p3_ci as existing
lane, guest = existing.lane, existing.guest

FIXTURE = Path(__file__).parent / 'fixtures/p3-idle-native-20261029.json'


class NativeMemory(unittest.TestCase):
    def setUp(self):
        self.status = json.loads(FIXTURE.read_bytes())
        self.no_run = patch('subprocess.run', side_effect=AssertionError('real subprocess forbidden'))
        self.no_popen = patch('subprocess.Popen', side_effect=AssertionError('real subprocess forbidden'))
        self.no_run.start(); self.no_popen.start()
        self.addCleanup(self.no_run.stop); self.addCleanup(self.no_popen.stop)

    def test_exact_fixture_and_helpers_match(self):
        self.assertEqual(hashlib.sha256(FIXTURE.read_bytes()).hexdigest(), '05fd0996973d12f6b183a0f5088d19ee46b8299d189b372d3f4c80a1110ba261')
        self.assertEqual(inspect.getsource(lane.slice_memory_current), inspect.getsource(guest.slice_memory_current))
        self.assertEqual(self.status['resources']['jcvextras.slice']['MemoryCurrent'], '[not set]')
        self.assertEqual(self.status['resources']['jcvextras.slice']['ActiveState'], 'inactive')

    def test_native_idle_wake_registers_first_slot(self):
        calls, logs, warm, serials, held = existing.Admission().exercise(self.status)
        self.assertFalse(held)
        self.assertEqual([c.kwargs['slot'] for c in serials if c.args[1] == 'register'], ['1'])
        self.assertEqual(warm, ['witness-warm'])

    def guest_register(self, status):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);job=root/'job';(job/'diag').mkdir(parents=True)
            runner=root/'runner';runner.mkdir()
            def fake_call(args, **kwargs):
                return types.SimpleNamespace(returncode=0, stdout='')
            with patch.object(guest, 'active', side_effect=[False, True]), patch.object(guest, 'prepare_runner'), patch.object(guest, 'clean'), patch.object(guest, 'snapshot', return_value=copy.deepcopy(status)), patch.object(guest, 'slot_paths', return_value=(job, runner, root, 'fake.service')), patch.object(guest, 'call', side_effect=fake_call) as call, patch.object(guest, 'receipt') as receipt:
                result=guest.register('FIXTURETOKEN12345', '1')
                return result, call.call_args_list, receipt.call_args_list

    def test_native_idle_guest_registers_first_slot(self):
        result, calls, receipts=self.guest_register(self.status)
        self.assertIsNone(result)
        self.assertTrue(any(c.args[0][:2] == ['systemctl', 'start'] for c in calls))
        self.assertEqual(receipts[-1].args, ('1', 'registered'))

    def test_unknown_values_defer_both_paths_without_hold(self):
        for state,value in [('active','[not set]'),('failed','[not set]'),('inactive','n/a'),('inactive',''),('active',None),('active','-1'),('active','1.2'),('active','infinity'),('inactive',True),('inactive','１２')]:
            with self.subTest(state=state,value=value):
                status=copy.deepcopy(self.status)
                status['resources']['jcvextras.slice'].update(ActiveState=state,MemoryCurrent=value)
                self.assertFalse(lane.capacity(status))
                calls,logs,warm,serials,held=existing.Admission().exercise(status)
                self.assertFalse(held);self.assertEqual(warm,[])
                self.assertIn('p3-capacity-deferred', [r['event'] for r in logs])
                result,calls,receipts=self.guest_register(status)
                self.assertEqual(result,'headroom');self.assertEqual(calls,[]);self.assertEqual(receipts,[])

    def test_missing_counter_is_unknown_and_numeric_limits_preserved(self):
        for module in (lane,guest):
            self.assertIsNone(module.slice_memory_current({}))
            self.assertEqual(module.slice_memory_current({'jcvextras.slice':{'ActiveState':'active','MemoryCurrent':'0'}}),0)
        status=copy.deepcopy(self.status)
        status['resources']['jcvextras.slice'].update(ActiveState='active',MemoryCurrent=str(6*1024**3))
        self.assertFalse(lane.capacity(status))
        self.assertEqual(self.guest_register(status)[0],'headroom')


if __name__ == '__main__':
    unittest.main()
