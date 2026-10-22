"""Offline refusal/rollback tests; cloud calls are mocked, metadata stays in memory."""
import base64
import contextlib
import copy
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import patch
import urllib.error

BASE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('groups_operator', BASE/'CI-real-groups-metadata-operator.py')
op = importlib.util.module_from_spec(spec)
spec.loader.exec_module(op)


class MetadataSafety(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ref = json.loads((BASE/'CI-real-groups-prepared-summary.json').read_bytes())['preparedRef']
        raw = op.root_read(ref['path'])
        assert op.sha(raw) == ref['sha256']
        cls.before = json.loads(raw)['before']
        cls.candidate = op.CANDIDATE.read_bytes()

    def test_packet_preserves_foreign_metadata_and_other_seven_members(self):
        before = {**self.before, 'foreign-owner': 'untouched'}
        after = op.packet(before, self.candidate)
        self.assertEqual({k for k in before if before[k] != after[k]}, {op.KEY, 'startup-script'})
        self.assertEqual(after['foreign-owner'], 'untouched')
        old, new = (json.loads(m[op.KEY]) for m in (before, after))
        for name in op.MEMBERS-{op.UNIT}:
            self.assertEqual(base64.b64decode(old[name]), base64.b64decode(new[name]))

    def test_packet_rejects_unit_bundle_and_startup_drift(self):
        variants = []
        bad = copy.deepcopy(self.before)
        bundle = json.loads(bad[op.KEY]); bundle['foreign-file'] = 'eA=='
        bad[op.KEY] = json.dumps(bundle); variants.append(bad)
        bad = copy.deepcopy(self.before)
        bundle = json.loads(bad[op.KEY]); bundle[op.UNIT] = base64.b64encode(b'foreign unit').decode()
        bad[op.KEY] = json.dumps(bundle); variants.append(bad)
        oldhash = op.sha(self.before[op.KEY].encode())
        for count in (0, 2):
            bad = copy.deepcopy(self.before); bad['startup-script'] = oldhash*count
            variants.append(bad)
        for i, before in enumerate(variants):
            with self.subTest(i=i), self.assertRaises(RuntimeError):
                op.packet(before, self.candidate)
        with self.assertRaisesRegex(RuntimeError, 'candidate'):
            op.packet(self.before, self.candidate+b'\n')

    def exercise(self, fault=None):
        with tempfile.TemporaryDirectory(prefix='p3-cas-offline-') as tmp:
            root = Path(tmp); control = root/'controller'; control.mkdir()
            (control/'wake.lock').touch(); (control/'wake.py').write_text('offline fixture\n')
            witness_file = root/'witness.py'; witness_file.write_text('offline fixture\n')
            source = root/'source'; source.mkdir()
            for name in ('p3-wake.py', 'p3-guest.py', 'p3-register.sh'):
                (source/name).write_text('offline fixture\n')
            lanes = {name: types.SimpleNamespace(demand=lambda run: []) for name in ('p2','p3','p4')}
            wake = types.SimpleNamespace(HOLD=root/'absent-hold', demand=lambda: [], lanes=lanes,
                                         run=None, SOURCE=source)
            states = {name: {'active': False} for name in ('p1','p2','p3','p4')}
            witness = types.SimpleNamespace(active_jobs=lambda w: [], native=lambda w: states)
            if fault == 'busy': witness.active_jobs = lambda w: [{'jobId': 1}]
            if fault == 'demand': wake.demand = lambda: [{'jobId': 1}]
            if fault == 'unknown-demand': wake.demand = lambda: None
            if fault == 'missing-native': states.pop('p2')
            if fault == 'active-native': states['p4']['active'] = True
            if fault == 'unknown-native': states['p2']['active'] = None
            if fault == 'native-error':
                def unavailable(w): raise OSError('offline injected transport failure')
                witness.native = unavailable
            before = copy.deepcopy(self.before); after = op.packet(before, self.candidate)
            vm = {'status':'RUNNING', 'metadata':{'fingerprint':'server-before'}}
            stopped = {'status':'TERMINATED', 'metadata':{'fingerprint':'server-before'}}
            final = {'status':'TERMINATED', 'metadata':{'fingerprint':'server-after'}}
            external = {str(p):op.sha(p.read_bytes()) for p in (witness_file, control/'wake.py',
                        *(source/n for n in ('p3-wake.py','p3-guest.py','p3-register.sh')))}
            operator_sha = op.sha(Path(op.__file__).read_bytes())
            prepared = {'operatorSha256':operator_sha, 'before':before, 'after':after,
                        'preparedFingerprint':'server-before', 'externalReadHelperSha256':external}
            raw = json.dumps(prepared).encode()
            reports = []
            for name in ('pi','claude'):
                path = root/(name+'.md'); path.write_text('OFFLINE TEST REPORT ONLY\n')
                reports.append({'provider':name,'path':str(path),'sha256':op.sha(path.read_bytes())})
            review = {'verdict':'ACCEPT', 'operatorSha256':operator_sha,
                      'preparedSha256':op.sha(raw), 'reviews':reports}
            if fault == 'wrong-review': review['preparedSha256'] = '0'*64
            if fault != 'missing-review':
                (root/'CI-real-groups-operator-acceptance.json').write_text(json.dumps(review))
            terminal = root/'CI-third-round-terminal'; terminal.mkdir()
            (terminal/'root-terminal.json').write_text(json.dumps({'allFourTerminal':fault!='nonterminal',
                'head':'19d9da8610152a845991db1d6875d6239f261cb4'}))
            described = [(vm,before),(vm,before),(stopped,before),(final,after)]
            if fault == 'fingerprint-drift':
                described[1] = ({'status':'RUNNING','metadata':{'fingerprint':'foreign'}},before)
            error = urllib.error.HTTPError('https://offline.invalid',412,'stale fingerprint',{},None)
            if fault == 'stale-412': described[3] = (stopped,before)
            if fault == 'foreign-after-error': described[3] = (final,{**after,'foreign':'preserve'})
            if fault == 'rollback': described.append((stopped,before))
            mutations = []
            def metadata(vm, values):
                mutations.append(copy.deepcopy(values))
                if len(mutations)==1 and fault in ('stale-412','foreign-after-error','rollback'):
                    raise error
                return {'status':'DONE'}
            saved = {}; caught = None
            with contextlib.ExitStack() as stack:
                for name, value in (('OUT',root),('CONTROL',control),('WITNESS',witness_file)):
                    stack.enter_context(patch.object(op,name,value))
                stack.enter_context(patch.object(op,'helpers',return_value=(witness,wake)))
                stack.enter_context(patch.object(op,'describe',side_effect=described))
                stack.enter_context(patch.object(op,'root_read',return_value=raw))
                cloud = stack.enter_context(patch.object(op,'cloud',return_value={'status':'DONE'}))
                stack.enter_context(patch.object(op,'set_metadata',side_effect=metadata))
                stack.enter_context(patch.object(op,'save',side_effect=lambda n,v:saved.update({n:v})))
                stack.enter_context(patch('sys.argv',['offline','--apply','/OFFLINE/prepared.json']))
                stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
                try: op.main()
                except Exception as exc: caught = type(exc).__name__
                calls = cloud.call_args_list
            return caught, calls, mutations, saved

    def test_positive_applies_once_then_leaves_ci_stopped(self):
        error,calls,mutations,saved = self.exercise()
        self.assertIsNone(error); self.assertEqual([c.args for c in calls],[('stop',)])
        self.assertEqual(len(mutations),1)
        receipt=saved['CI-real-groups-apply-receipt.json']
        self.assertEqual(receipt['VMStatus'],'TERMINATED')
        self.assertFalse(receipt['installedOrLoadedOrGroupsProven'])

    def test_all_activity_review_terminal_and_drift_refusals_precede_stop(self):
        for fault in ('busy','demand','unknown-demand','missing-native','active-native','unknown-native',
                      'native-error','missing-review','wrong-review','nonterminal','fingerprint-drift'):
            with self.subTest(fault=fault):
                error,calls,mutations,saved = self.exercise(fault)
                self.assertIsNotNone(error); self.assertEqual(calls,[]); self.assertEqual(mutations,[])

    def test_stale_server_412_is_not_retried_or_merged(self):
        error,calls,mutations,saved = self.exercise('stale-412')
        self.assertEqual(error,'HTTPError'); self.assertEqual(len(mutations),1)
        self.assertIn('CI-real-groups-preserved-on-error.json',saved)

    def test_foreign_metadata_after_failure_is_preserved(self):
        error,calls,mutations,saved = self.exercise('foreign-after-error')
        self.assertEqual(error,'HTTPError'); self.assertEqual(len(mutations),1)
        self.assertTrue(saved['CI-real-groups-preserved-on-error.json']['foreignMetadataPreserved'])

    def test_rollback_only_when_failed_write_matches_exact_after(self):
        error,calls,mutations,saved = self.exercise('rollback')
        self.assertEqual(error,'HTTPError'); self.assertEqual(len(mutations),2)
        self.assertEqual(mutations[1],self.before)
        self.assertTrue(saved['CI-real-groups-rollback-readback.json']['exact'])

    def test_wire_uses_supplied_server_fingerprint_and_one_post(self):
        result=types.SimpleNamespace(returncode=0,stdout=b'OFFLINE_TOKEN_NEVER_REAL')
        error=urllib.error.HTTPError('https://offline.invalid',412,'stale',{},None)
        with patch.object(op.subprocess,'run',return_value=result), \
             patch.object(op.urllib.request,'urlopen',side_effect=error) as wire:
            with self.assertRaises(urllib.error.HTTPError):
                op.set_metadata({'metadata':{'fingerprint':'REVIEWED_SERVER_FP'}},{'owned':'value'})
            self.assertEqual(wire.call_count,1)
            req=wire.call_args.args[0]
            self.assertEqual(req.method,'POST')
            self.assertEqual(json.loads(req.data)['fingerprint'],'REVIEWED_SERVER_FP')
            self.assertEqual(req.full_url,'https://compute.googleapis.com/compute/v1/projects/'+
                             op.PROJECT+'/zones/'+op.ZONE+'/instances/'+op.VM+'/setMetadata')


if __name__ == '__main__':
    unittest.main(verbosity=2)
