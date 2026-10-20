"""B3 refusal/structure tests; no native transaction acceptance is implied."""
import copy
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from native_adapter import NativeSession, Refused, verify_distribution


class Boundary(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='B3-private-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.plan = self.root / 'plan.json'
        self.release = self.root / 'release.json'
        self.plan.write_bytes(b'{}\n')
        self.release.write_bytes(b'{}\n')
        self.session = NativeSession(self.plan, hashlib.sha256(self.plan.read_bytes()).hexdigest(), self.release)

    def test_inspect_is_source_only_and_never_reads_plan_or_release(self):
        self.plan.unlink(); self.release.unlink()
        result = self.session.inspect()
        self.assertEqual(result['status'], 'BLOCKED_NATIVE_CONTRACT')
        self.assertEqual(result['captureState'], 'NOT_COLLECTED')
        self.assertFalse(result['deployAllowed'])
        self.assertFalse(result['nativeAllowed'])
        self.assertEqual(result['evidence'], 'SOURCE_INTEGRITY_ONLY')

    def test_no_request_is_a_trusted_native_permit(self):
        # These are adversarial inputs, not individually implemented gate proofs.
        cases = (None, {}, {'root': '/wrong'}, {'owner': 0}, {'tree': 'a' * 40},
                 {'signatures': []}, {'expires_monotonic': 0}, {'leaseHeld': False},
                 {'gateSatisfied': True, 'deployAllowed': False},
                 {'nativeAllowed': True, 'runAllowed': True, 'signatures': ['Claude', 'Codex']})
        for request in cases:
            with self.subTest(request=request), self.assertRaisesRegex(Refused, '^NATIVE_PERMIT_ISSUER_UNAVAILABLE$'):
                self.session.authorize(request)

    def test_capture_full_has_no_partial_or_synthetic_fallback(self):
        with self.assertRaisesRegex(Refused, '^NATIVE_CAPTURE_CONTEXT_UNAVAILABLE$'):
            self.session.capture_full()

    def test_execute_and_restore_refuse_before_reading_transaction_inputs(self):
        self.plan.unlink(); self.release.unlink()
        for call in (self.session.execute, lambda: self.session.restore(self.root / 'missing')):
            with self.assertRaisesRegex(Refused, '^NATIVE_PERMIT_ISSUER_UNAVAILABLE$'):
                call()

    def test_real_git_add_delete_modify_ignored_parent_and_foreign_index_preserved(self):
        repo = self.root / 'repo'; repo.mkdir()
        def git(*args):
            return subprocess.check_output(('/usr/bin/git', *args), cwd=repo,
                env={'PATH': '/usr/bin:/bin', 'HOME': str(self.root), 'LC_ALL': 'C',
                     'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': '/dev/null'}, stderr=subprocess.PIPE)
        git('init', '-q'); git('config', 'user.name', 'B3 fixture'); git('config', 'user.email', 'b3@example.invalid')
        (repo / '.gitignore').write_text('ignored/\n')
        (repo / 'modify').write_bytes(b'original'); (repo / 'delete').write_bytes(b'original')
        git('add', '.'); git('commit', '-qm', 'private fixture')
        (repo / 'modify').write_bytes(b'foreign staged'); (repo / 'delete').unlink()
        (repo / 'add').write_bytes(b'foreign added'); git('add', '-A')
        (repo / 'modify').write_bytes(b'foreign unstaged')
        (repo / 'ignored').mkdir(); (repo / 'ignored/receipt').write_bytes(b'foreign ignored')
        def inventory():
            return {str(p.relative_to(repo)): p.read_bytes() for p in repo.rglob('*') if p.is_file()}
        before = inventory()
        for call in (self.session.execute, lambda: self.session.restore(repo)):
            with self.assertRaises(Refused): call()
            self.assertEqual(inventory(), before)
        self.assertEqual(git('show', ':modify'), b'foreign staged')
        self.assertEqual(git('status', '--porcelain', '--ignored').count(b'ignored/'), 1)

    def test_filter_and_ambient_foreign_index_never_execute(self):
        sentinel = self.root / 'filter-ran'
        # A real configured Git filter; apply/restore must not invoke Git at all.
        subprocess.run(('/usr/bin/git', 'init', '-q', str(self.root / 'filter-repo')), check=True)
        repo = self.root / 'filter-repo'
        subprocess.run(('/usr/bin/git', '-C', str(repo), 'config', 'filter.b3.clean',
                        'touch ' + str(sentinel)), check=True)
        (repo / '.gitattributes').write_text('* filter=b3\n')
        foreign = self.root / 'foreign-index'; foreign.write_bytes(b'foreign index bytes')
        prior = os.environ.get('GIT_INDEX_FILE')
        os.environ['GIT_INDEX_FILE'] = str(foreign)
        try:
            for call in (self.session.execute, lambda: self.session.restore(repo)):
                with self.assertRaises(Refused): call()
        finally:
            if prior is None: os.environ.pop('GIT_INDEX_FILE', None)
            else: os.environ['GIT_INDEX_FILE'] = prior
        self.assertFalse(sentinel.exists()); self.assertEqual(foreign.read_bytes(), b'foreign index bytes')

    def test_real_foreign_flock_and_marker_are_never_released_or_adopted(self):
        lock = self.root / 'producer.lock'; marker = self.root / '.production-tick.lock'
        marker.write_bytes(b'foreign owner')
        with lock.open('wb') as held:
            fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
            for call in (self.session.execute, lambda: self.session.restore(marker)):
                with self.assertRaises(Refused): call()
            with lock.open('rb') as contender:
                with self.assertRaises(BlockingIOError): fcntl.flock(contender, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.assertEqual(marker.read_bytes(), b'foreign owner')

    def test_original_permit_and_capture_types_are_retained(self):
        self.assertEqual(set(self.session._operator.Permit.__dataclass_fields__), {'bindings', 'expires_monotonic'})
        self.assertEqual(set(self.session._collector.Capture.__dataclass_fields__),
                         {'snapshot', 'private_catalog', 'contract_gaps', 'receipt', 'private_observations'})

    def capture_fixture(self):
        # Shape-only SYNTHETIC data; no claim of live scope collection.
        g = self.session._guard
        snapshot = {k: {'fixture': True} for k in g.SNAPSHOT_KEYS}
        snapshot.update(config='a' * 64, lease=None, filesystem=1, freeBytes=8 * 1024**3,
                        coverage={k: False for k in g.COVERAGE_KEYS})
        catalog = {'git:index': {'fixture': True}, 'repo:': {'fixture': True}}
        observations = {'aliases': {}, 'unitProperties': {'fixture': {}}, 'cgroups': {}, 'kernelLocks': []}
        receipt = {'schema': 'friday-r14-collector/v1', 'evidence': 'SYNTHETIC', 'at': '2026-10-21(Wed)',
                   'policySha256': 'b' * 64, 'snapshotSha256': g._digest(snapshot),
                   'catalogSha256': g._digest({'catalog': catalog, **observations}), 'entries': 2,
                   'contractGaps': ['fixture'], 'formal': False, 'deployAllowed': False,
                   'rootAuditSamples': 4, 'target': 'c' * 40}
        return self.session._collector.Capture(snapshot, catalog, ['fixture'], receipt, observations)

    def test_original_complete_capture_shape_can_be_checked_without_authority(self):
        capture = self.capture_fixture()
        before = copy.deepcopy(vars(capture))
        self.assertRegex(self.session.check_capture_structure(capture), '^[a-f0-9]{64}$')
        self.assertEqual(vars(capture), before)
        with self.assertRaises(Refused): self.session.authorize(vars(capture))

    def test_original_capture_missing_scope_and_receipt_tamper_refuse(self):
        for field in self.session._guard.SNAPSHOT_KEYS:
            capture = self.capture_fixture(); del capture.snapshot[field]
            with self.subTest(field=field), self.assertRaises(Refused):
                self.session.check_capture_structure(capture)
        for change in ('catalog', 'observations', 'receipt', 'coverage'):
            capture = self.capture_fixture()
            if change == 'catalog': del capture.private_catalog['git:index']
            elif change == 'observations': del capture.private_observations['kernelLocks']
            elif change == 'receipt': capture.receipt['snapshotSha256'] = '0' * 64
            else: capture.snapshot['coverage'].pop('allInstalledUnitsAndDropins')
            with self.subTest(change=change), self.assertRaises(Refused):
                self.session.check_capture_structure(capture)

    def test_cli_closed_surface_and_apply_restore_refusal(self):
        command = [sys.executable, '-I', '-B', str(ROOT / 'native_entry.py')]
        fixed = ['--plan', str(self.plan), '--plan-sha256', 'a' * 64, '--release', str(self.release)]
        for mode in ('inspect', 'apply', 'restore'):
            cp = subprocess.run([*command, mode, *fixed], capture_output=True, check=False)
            self.assertEqual(cp.returncode, 2)
            result = json.loads(cp.stdout)
            self.assertFalse(result['deployAllowed']); self.assertFalse(result['formal'])
        for extra in ('--runner', '--module', '--shell', '--native-allowed'):
            cp = subprocess.run([*command, 'apply', *fixed, extra, 'anything'], capture_output=True, check=False)
            self.assertEqual(cp.returncode, 2); self.assertEqual(cp.stdout, b'')


class SourceIntegrity(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='B3-source-'); self.addCleanup(self.temp.cleanup)
        self.dist = Path(self.temp.name) / 'operator'
        shutil.copytree(ROOT, self.dist, ignore=shutil.ignore_patterns('artifacts', '__pycache__'))

    def test_distribution_positive_and_test_not_in_runtime(self):
        result = verify_distribution(self.dist)
        self.assertEqual(len(result['frozenFiles']), 28)
        self.assertEqual(len(result['runtimeFiles']), 5)
        self.assertFalse(any('test_' in r['path'] for r in result['runtimeFiles']))

    def test_native_and_frozen_bytes_drift(self):
        for name in ('native_adapter.py', 'source/friday-r17-phase/native_collector.py'):
            path = self.dist / name; raw = path.read_bytes(); path.write_bytes(raw + b'\n')
            with self.subTest(name=name), self.assertRaises(Refused): verify_distribution(self.dist)
            path.write_bytes(raw)

    def test_manifest_cannot_repin_original_source(self):
        path = self.dist / 'SOURCE.json'; path.write_bytes(path.read_bytes() + b'\n')
        with self.assertRaises(Refused): verify_distribution(self.dist)

    def test_symlink_source_and_parent_refuse(self):
        path = self.dist / 'native_entry.py'; raw = path.read_bytes(); path.unlink()
        target = Path(self.temp.name) / 'external.py'; target.write_bytes(raw); path.symlink_to(target)
        with self.assertRaises(Refused): verify_distribution(self.dist)
        alias = Path(self.temp.name) / 'alias'; alias.symlink_to(self.dist, target_is_directory=True)
        with self.assertRaises(Refused): verify_distribution(alias)

    def test_manifest_flag_and_runtime_membership_cannot_enable_native(self):
        path = self.dist / 'NATIVE-SOURCE.json'; original = path.read_bytes()
        for change in ('flag', 'test', 'duplicate'):
            doc = json.loads(original)
            if change == 'flag': doc['nativeAllowed'] = True
            elif change == 'test': doc['runtimeFiles'].append({'path': 'test_native_adapter.py', 'sha256': 'a' * 64, 'bytes': 1})
            else: doc['runtimeFiles'].append(doc['runtimeFiles'][0])
            path.write_text(json.dumps(doc))
            with self.subTest(change=change), self.assertRaises(Refused): verify_distribution(self.dist)


if __name__ == '__main__':
    suite = unittest.defaultTestLoader.loadTestsFromModule(sys.modules[__name__])
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    raise SystemExit(0 if result.wasSuccessful() and not result.skipped else 1)
