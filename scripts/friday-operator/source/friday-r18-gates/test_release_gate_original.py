"""All generated ACCEPT/CI data in this file are SYNTHETIC, never release evidence."""
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from release_gate import GateBlocked, digest, inspect_candidate, strict_json, verify_release

HERE = Path(__file__).resolve().parent


class Fixture:
    def __init__(self, path):
        self.p = path
        self.roots = {'evidence': path, 'app': path / 'app', 'operator': path / 'operator'}
        for root in self.roots.values():
            root.mkdir(exist_ok=True)
        self.target = 'a' * 40
        self.round = 'R13'
        self.app = [self.file('app', 'a.mjs', b'app A\n'), self.file('app', 'b.mjs', b'app B\n')]
        manifest = {'schema': 'podcast-vm-runtime/v1', 'files': deepcopy(self.app)}
        self.manifest = self.file('app', 'deploy/vm-runtime-manifest.json', manifest)
        self.app.append(self.manifest)
        self.expected = {'round': self.round, 'target': self.target,
                         'manifest': dict(self.manifest, pins=2),
                         'operator_sources': [self.file('operator', 'operator.py', b'# SYNTHETIC operator\n')],
                         'app_sources': deepcopy(self.app),
                         'app_changed_paths': ['a.mjs', 'b.mjs'], 'app_deltas': []}
        decisions = ['SOURCE_ACCEPT_PEER_ISOLATION_DELTA', 'SOURCE_ACCEPT_R12_F2_F3_DELTA_CI_PENDING']
        for i, decision in enumerate(decisions):
            prefix = 'R' + str(11 + i)
            subject = self.file('evidence', prefix + '-subject.json', {'base': str(i + 1) * 40, 'files': [self.app[i]]})
            report = self.file('evidence', prefix + '-report.md', b'SYNTHETIC scoped app review\n')
            verdict = self.file('evidence', prefix + '-verdict.json', {
                'verdict': decision, 'subject_sha256': subject['sha256'],
                'report_sha256': report['sha256'], 'report_path': report['path'],
                'base': str(i + 1) * 40, 'observed_head': self.target})
            launcher = self.file('evidence', prefix + '-launch.json', {'exit': 0})
            self.expected['app_deltas'].append({'id': prefix, 'subject': subject, 'report': report,
                'verdict': verdict, 'launcher': launcher, 'base': str(i + 1) * 40, 'head': self.target,
                'accepted_decision': decision, 'final_paths': [self.app[i]['path']]})
        tree_sha = 'd' * 40
        tree_rows = []
        for row in self.app:
            raw = (self.roots['app'] / row['path']).read_bytes()
            blob = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()
            tree_rows.append({'path': row['path'], 'mode': '100644', 'type': 'blob', 'sha': blob})
        tree = {'sha': tree_sha, 'truncated': False, 'tree': tree_rows}
        cfg = {'run_id': 1, 'job_id': 2, 'attempt': 1, 'runner_name': 'jcv-ci-1-p3',
               'checkout_sha': 'c' * 40, 'tree_sha': tree_sha, 'steps': ['Set up job', 'Tests', 'Complete job'],
               'python_counts': [171, 9]}
        run = {'id': 1, 'head_sha': self.target, 'status': 'completed', 'conclusion': 'success', 'run_attempt': 1}
        job = dict(run, id=2, run_id=1, runner_id=77, runner_name='jcv-ci-1-p3',
                   steps=[{'name': n, 'status': 'completed', 'conclusion': 'success'} for n in cfg['steps']])
        docs = {'run': run, 'job': job, 'head_commit': {'sha': self.target, 'tree': {'sha': tree_sha}},
                'checkout_commit': {'sha': cfg['checkout_sha'], 'tree': {'sha': tree_sha}},
                'head_tree': tree, 'checkout_tree': deepcopy(tree), 'local_tree': deepcopy(tree)}
        for name, doc in docs.items():
            cfg[name] = self.file('evidence', 'ci-' + name + '.json', doc)
        log = 'SYNTHETIC CI only\ngit log -1 --format=%H\n' + cfg['checkout_sha'] + '\n'
        for suite in ['test:ci', 'test:friday-cards', 'test:bug45']:
            log += '##[group]Run npm run -s ' + suite + '\n'
            log += '\n'.join('ℹ ' + k + ' ' + str(v) for k, v in [
                ('tests', 3), ('pass', 3), ('fail', 0), ('cancelled', 0), ('skipped', 0), ('todo', 0)]) + '\n'
        log += '##[group]Python\nRan 171 tests in 1.0s\n2026-10-18T00:00:00Z OK\nRan 9 tests in 1.0s\n2026-10-18T00:00:00Z OK\n'
        cfg['log'] = self.file('evidence', 'ci.log', log.encode())
        self.expected['ci'] = cfg
        self.seal()

    def file(self, namespace, rel, value):
        raw = value if isinstance(value, bytes) else (json.dumps(value, sort_keys=True) + '\n').encode()
        path = self.roots[namespace] / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
        return {'path': rel, 'sha256': digest(raw), 'bytes': len(raw)}

    def load(self, ref):
        return json.loads((self.p / ref['path']).read_bytes())

    def replace(self, ref, value):
        new = self.file('evidence', ref['path'], value)
        ref.clear()
        ref.update(new)

    def seal(self):
        subject = {'schema': 'friday-operator-subject/v1', 'scope': 'operator-release',
                   'round': self.round, 'target': self.target, 'origin': 'SYNTHETIC'}
        for key in ['manifest', 'operator_sources', 'app_sources', 'app_changed_paths', 'app_deltas', 'ci']:
            subject[key] = deepcopy(self.expected[key])
        subject_ref = self.file('evidence', 'operator-subject.json', subject)
        self.expected['subject'] = subject_ref
        common = {'scope': 'operator-release', 'round': self.round, 'runAllowed': True,
                  'status': 'ACCEPT', 'target': self.target, 'origin': 'SYNTHETIC',
                  'manifestSha256': self.manifest['sha256'], 'subject': deepcopy(subject_ref)}
        self.aggregate = dict(common, schema='friday-operator-aggregate/v1', reviews=[])
        for who, family in [('codex', 'openai'), ('claude', 'anthropic')]:
            report = self.file('evidence', who + '-report.json', dict(common,
                schema='friday-operator-review/v1', provider=who, model_family=family))
            launch = self.file('evidence', who + '-launch.json', {
                'schema': 'friday-operator-launcher/v1', 'provider': who, 'model_family': family,
                'argv': ['bash', '/home/chenkuichen/app/jcv-agent-bridge/scripts/launch-' + who + '.sh', '--local', 'brief.md'],
                'exit': 0, 'report': deepcopy(report), 'subject': deepcopy(subject_ref),
                'round': self.round, 'runAllowed': True, 'origin': 'SYNTHETIC'})
            self.aggregate['reviews'].append({'provider': who, 'report': report, 'launcher': launch})
        self.aggregate_ref = self.file('evidence', 'aggregate.json', self.aggregate)

    def aggregate_change(self, key, value):
        self.aggregate[key] = value
        self.aggregate_ref = self.file('evidence', 'aggregate.json', self.aggregate)

    def reviewer_change(self, key, value):
        row = self.aggregate['reviews'][0]
        report = self.load(row['report'])
        report[key] = value
        self.replace(row['report'], report)
        launch = self.load(row['launcher'])
        launch['report'] = deepcopy(row['report'])
        self.replace(row['launcher'], launch)
        self.aggregate_ref = self.file('evidence', 'aggregate.json', self.aggregate)

    def ci_change(self, key, mutate):
        ref = self.expected['ci'][key]
        doc = self.load(ref)
        mutate(doc)
        self.replace(ref, doc)
        self.seal()

    def run(self, **kw):
        return verify_release(self.roots, self.expected, self.aggregate_ref, allow_synthetic=True, **kw)


class ReleaseGateTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='SYNTHETIC-green-', dir=HERE)
        self.f = Fixture(Path(self.tmp.name))

    def tearDown(self):
        self.tmp.cleanup()

    def blocked(self, code=None):
        with self.assertRaisesRegex(GateBlocked, code or '.'):
            self.f.run()

    def test_exact_synthetic_pass_not_release_authority(self):
        r = self.f.run()
        self.assertEqual(r['status'], 'SYNTHETIC_PASS')
        self.assertTrue(r['gateSatisfied'])
        self.assertFalse(r['deployAllowed'])

    def test_aggregate_round_old(self):
        self.f.aggregate_change('round', 'R6'); self.blocked('ROUND_MISMATCH')

    def test_aggregate_runAllowed_false(self):
        self.f.aggregate_change('runAllowed', False); self.blocked('RUN_NOT_ALLOWED')

    def test_reviewer_round_old(self):
        self.f.reviewer_change('round', 'R6'); self.blocked('ROUND_MISMATCH')

    def test_reviewer_runAllowed_false(self):
        self.f.reviewer_change('runAllowed', False); self.blocked('RUN_NOT_ALLOWED')

    def test_nonzero_launcher(self):
        row = self.f.aggregate['reviews'][0]
        d = self.f.load(row['launcher']); d['exit'] = 1
        self.f.replace(row['launcher'], d)
        self.f.aggregate_change('reviews', self.f.aggregate['reviews']); self.blocked('LAUNCHER_NONZERO')

    def test_pending_launcher(self):
        row = self.f.aggregate['reviews'][0]
        d = self.f.load(row['launcher']); d['exit'] = None
        self.f.replace(row['launcher'], d)
        self.f.aggregate_change('reviews', self.f.aggregate['reviews']); self.blocked('LAUNCHER_NONZERO')

    def test_current_reject_cannot_use_historical_accept(self):
        self.f.aggregate_change('status', 'REJECT')
        self.f.file('evidence', 'historical-ACCEPT.json', {'status': 'ACCEPT', 'round': 'R6'})
        self.blocked('CURRENT_VERDICT_NOT_ACCEPT')

    def test_ambiguous_verdict(self):
        self.f.aggregate_change('verdict', 'REJECT'); self.blocked('AMBIGUOUS')

    def test_non_exact_status(self):
        self.f.aggregate_change('status', 'SOURCE_ACCEPT_CI_PENDING'); self.blocked()

    def test_duplicate_json_key(self):
        raw = (self.f.p / 'aggregate.json').read_bytes().replace(b'"status": "ACCEPT"', b'"status": "REJECT", "status": "ACCEPT"')
        self.f.aggregate_ref = self.f.file('evidence', 'aggregate.json', raw)
        self.blocked('DUPLICATE_JSON_KEY')

    def test_nonfinite_json(self):
        with self.assertRaises(GateBlocked): strict_json('{"x":NaN}')

    def test_outside_namespace(self):
        self.f.aggregate_ref['path'] = '../aggregate.json'; self.blocked('UNSAFE_PATH')

    def test_absolute_path(self):
        self.f.aggregate_ref['path'] = str(self.f.p / 'aggregate.json'); self.blocked('UNSAFE_PATH')

    def test_private_path(self):
        self.f.aggregate_ref['path'] = '.env'; self.blocked('UNSAFE_PATH')

    def test_symlink(self):
        (self.f.p / 'alias.json').symlink_to(self.f.p / 'aggregate.json')
        self.f.aggregate_ref['path'] = 'alias.json'; self.blocked('SYMLINK')

    def test_parent_symlink(self):
        (self.f.p / 'alias').symlink_to(self.f.p, target_is_directory=True)
        self.f.aggregate_ref['path'] = 'alias/aggregate.json'; self.blocked('SYMLINK')

    def test_sha_drift(self):
        (self.f.p / 'aggregate.json').write_text('{}'); self.blocked('REF_DRIFT')

    def test_bytes_drift(self):
        self.f.aggregate_ref['bytes'] += 1; self.blocked('REF_DRIFT')

    def test_subject_substitution(self):
        self.f.aggregate_change('subject', self.f.aggregate['reviews'][0]['report']); self.blocked('SUBJECT_SUBSTITUTION')

    def test_target_mismatch(self):
        self.f.aggregate_change('target', 'b' * 40); self.blocked('TARGET_MISMATCH')

    def test_manifest_mismatch(self):
        self.f.aggregate_change('manifestSha256', 'b' * 64); self.blocked('MANIFEST_MISMATCH')

    def test_ci_different_head(self):
        self.f.ci_change('job', lambda d: d.update(head_sha='b' * 40)); self.blocked('CI_DIFFERENT_HEAD')

    def test_ci_failure(self):
        self.f.ci_change('job', lambda d: d.update(conclusion='failure')); self.blocked('CI_NOT_COMPLETE_SUCCESS')

    def test_ci_pending(self):
        self.f.ci_change('run', lambda d: d.update(status='in_progress', conclusion=None)); self.blocked('CI_NOT_COMPLETE_SUCCESS')

    def test_ci_incomplete_step(self):
        self.f.ci_change('job', lambda d: d['steps'][0].update(conclusion='skipped')); self.blocked('CI_STEPS_INCOMPLETE')

    def test_tree_not_exact(self):
        self.f.ci_change('checkout_tree', lambda d: d['tree'][0].update(sha='b' * 40)); self.blocked('CI_FULL_TREE_NOT_EXACT')

    def test_tree_truncated(self):
        self.f.ci_change('head_tree', lambda d: d.update(truncated=True)); self.blocked('TREE_TRUNCATED')

    def test_duplicate_tree(self):
        self.f.ci_change('head_tree', lambda d: d['tree'].append(d['tree'][0])); self.blocked('DUPLICATE_TREE_PATH')

    def test_tree_wrong_app_bytes(self):
        for key in ['head_tree', 'checkout_tree', 'local_tree']:
            self.f.ci_change(key, lambda d: d['tree'][0].update(sha='b' * 40))
        self.blocked('APP_GIT_TREE_BYTES')

    def test_source_set_missing(self):
        self.f.expected['operator_sources'] = []; self.blocked('EMPTY_SOURCE_SET')

    def test_source_set_duplicate(self):
        self.f.expected['operator_sources'] *= 2; self.blocked('DUPLICATE_SOURCE')

    def test_app_source_missing(self):
        self.f.expected['app_sources'] = self.f.expected['app_sources'][:-1]
        self.f.seal(); self.blocked('MANIFEST_NOT_IN_SOURCE_SET')

    def test_source_drift(self):
        (self.f.roots['operator'] / 'operator.py').write_bytes(b'drift'); self.blocked('REF_DRIFT')

    def test_same_model(self):
        self.f.reviewer_change('model_family', 'anthropic'); self.blocked('DIFFERENT_MODELS_REQUIRED')

    def test_reviewer_current_reject(self):
        self.f.reviewer_change('status', 'REJECT'); self.blocked('CURRENT_VERDICT_NOT_ACCEPT')

    def test_launcher_ref_substitution(self):
        row = self.f.aggregate['reviews'][0]
        d = self.f.load(row['launcher']); d['report'] = self.f.aggregate['reviews'][1]['report']
        self.f.replace(row['launcher'], d)
        self.f.aggregate_change('reviews', self.f.aggregate['reviews']); self.blocked('LAUNCHER_REF_SUBSTITUTION')

    def test_app_current_reject(self):
        part = self.f.expected['app_deltas'][0]
        doc = self.f.load(part['verdict']); doc['verdict'] = 'SOURCE_REJECT'
        self.f.replace(part['verdict'], doc); self.f.seal(); self.blocked('CURRENT_APP_DELTA_REJECT')

    def test_app_delta_missing(self):
        self.f.expected['app_deltas'] = self.f.expected['app_deltas'][:1]
        self.f.seal(); self.blocked('APP_COMPOSITION_COVERAGE')

    def test_app_delta_duplicate(self):
        self.f.expected['app_deltas'].append(deepcopy(self.f.expected['app_deltas'][0]))
        self.f.seal(); self.blocked('DUPLICATE_DELTA')

    def test_no_synthetic_as_real(self):
        with self.assertRaises(GateBlocked):
            verify_release(self.f.roots, self.f.expected, self.f.aggregate_ref)

    def test_missing_operator_signatures_inspector(self):
        r = inspect_candidate(self.f.roots, self.f.expected)
        self.assertEqual(r['status'], 'BLOCKED')
        self.assertFalse(r['gateSatisfied']); self.assertFalse(r['deployAllowed'])
        self.assertIn('NEW_OPERATOR_TWO_SIGNATURES_MISSING', r['missingOrInvalid'])

    def test_app_draft_cannot_be_operator_accept(self):
        part = self.f.expected['app_deltas'][1]
        self.f.aggregate_ref = part['verdict']; self.blocked()

    def test_frozen_native_target_cannot_be_changed(self):
        with self.assertRaisesRegex(GateBlocked, 'FROZEN_FRIDAY_SOURCE_IDENTITY'):
            verify_release(self.f.roots, self.f.expected, self.f.aggregate_ref)

    def test_subject_source_set_missing_one(self):
        subject = self.f.load(self.f.expected['subject'])
        subject['operator_sources'] = []
        self.f.replace(self.f.expected['subject'], subject)
        self.f.aggregate_change('subject', self.f.expected['subject'])
        self.blocked('SUBJECT_SOURCE_SET_OR_REF_MISMATCH')

    def test_missing_current_signature(self):
        self.f.aggregate_change('reviews', self.f.aggregate['reviews'][:1])
        self.blocked('EXACT_TWO_CURRENT_REVIEWS_REQUIRED')

    def test_duplicate_provider(self):
        self.f.aggregate['reviews'][1]['provider'] = 'codex'
        self.f.aggregate_change('reviews', self.f.aggregate['reviews'])
        self.blocked('DISTINCT_PROVIDERS_REQUIRED')

    def test_boolean_launcher_exit_not_zero(self):
        row = self.f.aggregate['reviews'][0]
        d = self.f.load(row['launcher']); d['exit'] = False
        self.f.replace(row['launcher'], d)
        self.f.aggregate_change('reviews', self.f.aggregate['reviews']); self.blocked('LAUNCHER_NONZERO')

    def test_launcher_old_round(self):
        row = self.f.aggregate['reviews'][0]
        d = self.f.load(row['launcher']); d['round'] = 'R6'
        self.f.replace(row['launcher'], d)
        self.f.aggregate_change('reviews', self.f.aggregate['reviews']); self.blocked('LAUNCHER_ROUND_PERMISSION')

    def test_launcher_false_permission(self):
        row = self.f.aggregate['reviews'][0]
        d = self.f.load(row['launcher']); d['runAllowed'] = False
        self.f.replace(row['launcher'], d)
        self.f.aggregate_change('reviews', self.f.aggregate['reviews']); self.blocked('LAUNCHER_ROUND_PERMISSION')

    def test_direct_model_command_refused(self):
        row = self.f.aggregate['reviews'][0]
        d = self.f.load(row['launcher']); d['argv'] = ['claude', '--print']
        self.f.replace(row['launcher'], d)
        self.f.aggregate_change('reviews', self.f.aggregate['reviews']); self.blocked('EXISTING_LAUNCHER_REQUIRED')

    def test_integer_permission_not_true(self):
        self.f.aggregate_change('runAllowed', 1); self.blocked('RUN_NOT_ALLOWED')

    def test_app_ambiguous_current_decision(self):
        part = self.f.expected['app_deltas'][0]
        doc = self.f.load(part['verdict']); doc['status'] = 'REJECT'
        self.f.replace(part['verdict'], doc); self.f.seal(); self.blocked('AMBIGUOUS_APP_DELTA_DECISION')

    def test_app_source_duplicate(self):
        self.f.expected['app_sources'].append(deepcopy(self.f.app[0]))
        self.f.seal(); self.blocked('DUPLICATE_SOURCE')

    def test_changed_sources_omission_not_signed(self):
        self.f.expected['app_changed_paths'] = ['a.mjs']
        self.blocked('SUBJECT_SOURCE_SET_OR_REF_MISMATCH')

    def test_ci_failed_metrics_even_if_job_success(self):
        ref = self.f.expected['ci']['log']
        raw = (self.f.p / ref['path']).read_bytes().replace('ℹ fail 0'.encode(), 'ℹ fail 1'.encode())
        ref.update(self.f.file('evidence', ref['path'], raw))
        self.f.seal(); self.blocked('CI_SUITE_FAILED_OR_SKIPPED')

    def test_ci_missing_suite(self):
        ref = self.f.expected['ci']['log']
        raw = (self.f.p / ref['path']).read_bytes().replace(b'test:bug45', b'other')
        ref.update(self.f.file('evidence', ref['path'], raw))
        self.f.seal(); self.blocked('CI_SUITE_MISSING_OR_AMBIGUOUS')

    def test_ci_duplicate_metrics(self):
        ref = self.f.expected['ci']['log']
        raw = (self.f.p / ref['path']).read_bytes().replace('ℹ fail 0'.encode(), 'ℹ fail 0\nℹ fail 0'.encode())
        ref.update(self.f.file('evidence', ref['path'], raw))
        self.f.seal(); self.blocked('CI_METRICS_AMBIGUOUS')

    def test_ci_python_failure(self):
        ref = self.f.expected['ci']['log']
        raw = (self.f.p / ref['path']).read_bytes().replace(b'Z OK', b'Z FAILED')
        ref.update(self.f.file('evidence', ref['path'], raw))
        self.f.seal(); self.blocked('CI_PYTHON_OK_MISSING')

    def test_ci_local_tree_independent(self):
        self.f.ci_change('local_tree', lambda d: d['tree'].pop())
        self.blocked('CI_FULL_TREE_NOT_EXACT')

    def test_boolean_ci_id(self):
        self.f.ci_change('run', lambda d: d.update(id=True))
        self.blocked('CI_INTEGER_IDENTITIES')

    def test_signed_changed_path_omission_still_rejected(self):
        self.f.expected['app_changed_paths'] = ['a.mjs']
        self.f.expected['app_deltas'][1]['final_paths'] = ['a.mjs']
        self.f.seal(); self.blocked('APP_COMPOSITION_NOT_EXACT')

    def test_empty_expected(self):
        r = inspect_candidate(self.f.roots, {})
        self.assertEqual(r['status'], 'BLOCKED')


if __name__ == '__main__':
    unittest.main(verbosity=2)
