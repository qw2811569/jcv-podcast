"""Local fixtures only: never execute systemctl, metadata, SSH or deployment."""
import importlib.util
import json
import pathlib
import unittest

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('feedback_deploy', HERE / 'feedback-deploy.py')
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)
BASE = json.loads(json.loads((HERE.parent / 'web-entry-evidence/feedback-baseline.json').read_bytes())['stdout'])
OLD = '/opt/jcv-podcast-web-sandbox/releases/1212f864951f501de225'
NEW = '/opt/jcv-podcast-web-sandbox/releases/feedback-' + 'a' * 20
ROOT = '/srv/jcv-podcast-web-sandbox'
NEWROOT = ROOT + '/feedback-' + 'b' * 20


class RebindTests(unittest.TestCase):
    def test_rebind_unit_keeps_original_lock_and_env(self):
        before = BASE['p3unit'].encode()
        after = d.rebind_unit(before, OLD, NEW, NEWROOT)
        self.assertIn(('WorkingDirectory=' + NEW + '\n').encode(), after)
        self.assertIn((NEW + '/adapter/sandbox-entry.mjs').encode(), after)
        self.assertIn(('EnvironmentFile=' + ROOT + '/config/sandbox.env\n').encode(), after)
        self.assertIn(('/usr/bin/flock --exclusive --nonblock ' + ROOT + '/.service.lock ').encode(), after)
        self.assertIn(('ReadOnlyPaths=' + NEWROOT + '/inputs ' + ROOT + '/config ' + NEWROOT + '/config.json ').encode(), after)
        self.assertIn(('ReadWritePaths=' + NEWROOT + ' ' + ROOT + '/.service.lock ' + ROOT + '/bridge-data ' + ROOT + '/home ' + ROOT + '/tmp\n').encode(), after)
        self.assertIn((ROOT + '/state.sqlite').encode(), after)
        # Every unrelated hardening directive remains byte-identical.
        changed = (b'WorkingDirectory=', b'ExecStart=', b'ReadOnlyPaths=', b'ReadWritePaths=')
        self.assertEqual([x for x in before.splitlines() if not x.startswith(changed)],
                         [x for x in after.splitlines() if not x.startswith(changed)])



# Tests below use real archive bytes and injected host operations.
import copy
import datetime
import io
import os
import subprocess
import tarfile
import tempfile
from unittest.mock import Mock, patch


def plan_fixture():
    return {'schemaVersion': 1, 'target': d.h.TARGET, 'sharedContext': {'revision': 68, 'stateSha256': 'a' * 64},
            'manifestSha256': 'b' * 64, 'installerSha256': 'c' * 64, 'deadline': d.DEADLINE,
            'code': {'path': '/var/lib/incoming/code.tgz', 'sha256': 'd' * 64, 'files': [{}]},
            'inputs': {'path': '/var/lib/incoming/inputs.tgz', 'sha256': 'e' * 64, 'files': [{}]},
            'before': {'unitSha256': '1' * 64, 'envSha256': '2' * 64,
                       'protected': {p: '3' * 64 for p in d.PROTECTED}, 'lockInode': 12, 'lockDevice': 2,
                       'p2': BASE['p2'], 'nginx': BASE['nginx'],
                       'publicFiles': {p: '4' * 64 for p in ['inputs/manifest.json', 'config.json', 'state.sqlite']},
                       'shutdownTimer': 'ActiveState=active\nNextElapseUSecRealtime=Sun 2026-10-18 04:00:00 CST\n',
                       'shutdownScheduleSha256': None}}


class PinTests(unittest.TestCase):
    def test_plan_and_exact_pins(self):
        p = plan_fixture()
        d.validate_plan(p)
        d.validate_pins(p, {'identity': p['target'], 'shared': dict(p['sharedContext'], status='PASS'), 'before': p['before']})

    def test_plan_missing_protected_or_public_pin(self):
        for field, key in [('protected', next(iter(d.PROTECTED))), ('publicFiles', 'state.sqlite')]:
            p = plan_fixture()
            del p['before'][field][key]
            with self.assertRaises(RuntimeError):
                d.validate_plan(p)

    def test_metadata_revision_sha_unit_env_protected_lock_and_identity_drift(self):
        p = plan_fixture()
        original = {'identity': p['target'], 'shared': dict(p['sharedContext'], status='PASS'), 'before': p['before']}
        for field in ['unitSha256', 'envSha256', 'protected', 'publicFiles', 'lockInode', 'p2', 'nginx', 'shutdownTimer']:
            obs = copy.deepcopy(original)
            obs['before'][field] = 'drift'
            with self.subTest(field=field), self.assertRaisesRegex(RuntimeError, 'BEFORE_PIN_DRIFT'):
                d.validate_pins(p, obs)
        for field, value in [('revision', 67), ('stateSha256', 'f' * 64), ('status', 'FAIL')]:
            obs = copy.deepcopy(original)
            obs['shared'][field] = value
            with self.assertRaisesRegex(RuntimeError, 'SHARED_DRIFT'):
                d.validate_pins(p, obs)
        obs = copy.deepcopy(original)
        obs['identity']['instance/name'] = 'jcv-dev'
        with self.assertRaisesRegex(RuntimeError, 'TARGET_DRIFT'):
            d.validate_pins(p, obs)

    def test_env_only_one_key_changes_and_private_bytes_not_echoed(self):
        data = b'# comment\nPRIVATE_VALUE=never-log-this\nBRIDGE_PODCAST_SANDBOX_ROOT=' + ROOT.encode() + b'\nHOME=' + ROOT.encode() + b'/home\n'
        after = d.rebind_env(data, NEWROOT)
        self.assertEqual(after.replace(NEWROOT.encode(), ROOT.encode()), data)
        self.assertEqual(data.splitlines()[1], after.splitlines()[1])
        for invalid in [b'', data + data, data.replace(ROOT.encode(), b'/other'), data.replace(b'\nHOME=', b'\r\nHOME=')]:
            with self.assertRaises(RuntimeError):
                d.rebind_env(invalid, NEWROOT)

    def test_unit_directive_or_root_drift_is_rejected(self):
        data = BASE['p3unit'].encode()
        for bad in [data + b'ExecStart=/bin/false\n', data.replace(b'--nonblock', b'--wait'), data.replace(b'ReadWritePaths=' + ROOT.encode(), b'ReadWritePaths=/srv'), data.replace(b'\n', b'\r\n'), data.replace(b'EnvironmentFile=', b'#EnvironmentFile=')]:
            with self.assertRaises(RuntimeError):
                d.rebind_unit(bad, OLD, NEW, NEWROOT)

    def test_shutdown_window_cannot_extend(self):
        p = plan_fixture()
        p['deadline'] = '2026-10-18T05:00:00+08:00'
        with self.assertRaisesRegex(RuntimeError, 'DEADLINE'):
            d.validate_plan(p)
        deadline = datetime.datetime.fromisoformat(d.DEADLINE)
        with self.assertRaisesRegex(RuntimeError, 'WINDOW_CLOSED'):
            d.deadline_open(deadline)
        with self.assertRaisesRegex(RuntimeError, 'WINDOW_CLOSED'):
            d.deadline_open(deadline - datetime.timedelta(seconds=179))
        d.deadline_open(deadline - datetime.timedelta(seconds=181))

    def test_cli_syntax_only_is_offline_and_hash_pinned(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = pathlib.Path(tmp) / 'plan.json'
            payload = json.dumps(plan_fixture()).encode()
            p.write_bytes(payload)
            argv = [sys.executable, str(HERE / 'feedback-deploy.py'), str(p), '--plan-sha256', d.digest(payload)]
            result = subprocess.run(argv, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout)
            self.assertEqual(json.loads(result.stdout)['status'], 'PLAN_SYNTAX_ONLY')
            result = subprocess.run(argv[:-1] + ['0' * 64], capture_output=True, text=True)
            self.assertEqual(result.returncode, 2)


import sys


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.archive = pathlib.Path(self.temp.name) / 'package.tgz'
        real_stat = pathlib.Path.stat
        def owner_fixture(path, *args, **kwargs):
            result = real_stat(path, *args, **kwargs)
            if path == self.archive:
                fields = list(result)
                fields[4] = 0  # Simulate operator seal only; parsing/hashing is real.
                return os.stat_result(fields)
            return result
        for patcher in [patch.object(d.h, 'trusted_root_path', side_effect=lambda p: pathlib.Path(p)), patch.object(pathlib.Path, 'stat', owner_fixture)]:
            patcher.start()
            self.addCleanup(patcher.stop)

    def archive_spec(self, entries=None):
        entries = entries or [('file.txt', b'good', tarfile.REGTYPE)]
        with tarfile.open(self.archive, 'w:gz') as tar:
            for name, data, kind in entries:
                item = tarfile.TarInfo(name)
                item.type = kind
                item.size = len(data) if kind == tarfile.REGTYPE else 0
                item.linkname = '../outside' if kind != tarfile.REGTYPE else ''
                tar.addfile(item, io.BytesIO(data) if item.size else None)
        self.archive.chmod(0o644)
        return {'path': str(self.archive), 'sha256': d.digest(self.archive.read_bytes()),
                'files': [{'path': 'file.txt', 'bytes': 4, 'sha256': d.digest(b'good')}]}

    def test_exact_archive_and_extraction(self):
        spec = self.archive_spec()
        archive, files = d.h.validate_archive(spec)
        out = self.archive.parent / 'out'
        d.h.extract_verified(archive, files, out)
        self.assertEqual((out / 'file.txt').read_bytes(), b'good')
        self.assertEqual((out / 'file.txt').stat().st_mode & 0o777, 0o444)

    def test_archive_and_member_sha_size_drift(self):
        for key, value in [('sha256', 'f' * 64), ('bytes', 3), ('fileSha', 'f' * 64)]:
            spec = self.archive_spec()
            if key == 'sha256': spec[key] = value
            elif key == 'bytes': spec['files'][0][key] = value
            else: spec['files'][0]['sha256'] = value
            reason = {'sha256': 'ARCHIVE_SHA_MISMATCH', 'bytes': 'ARCHIVE_BYTES_MISMATCH', 'fileSha': 'ARCHIVE_FILE_SHA_MISMATCH'}[key]
            with self.subTest(key=key), self.assertRaisesRegex(RuntimeError, reason):
                d.h.validate_archive(spec)

    def test_link_hardlink_fifo_traversal_extra_and_duplicate_rejected(self):
        variants = [[('file.txt', b'', kind)] for kind in [tarfile.SYMTYPE, tarfile.LNKTYPE, tarfile.FIFOTYPE]]
        variants += [[('../file.txt', b'good', tarfile.REGTYPE)], [('file.txt', b'good', tarfile.REGTYPE), ('extra', b'x', tarfile.REGTYPE)], [('file.txt', b'good', tarfile.REGTYPE)] * 2]
        for entries in variants:
            spec = self.archive_spec(entries)
            with self.subTest(entries=entries), self.assertRaisesRegex(RuntimeError, 'RAW_TAR_TYPE_OR_SIZE_LIMIT|UNSAFE_ARCHIVE_PATH|ARCHIVE_TYPE_OR_MEMBERSHIP|DUPLICATE_ARCHIVE_ENTRY'):
                d.h.validate_archive(spec)

    def test_total_file_and_raw_header_limits(self):
        spec = self.archive_spec()
        with patch.object(d.h, 'MAX_TOTAL_BYTES', 3), self.assertRaisesRegex(RuntimeError, 'TOTAL_LIMIT'):
            d.h.validate_archive(spec)
        spec['files'][0]['bytes'] = d.h.MAX_FILE_BYTES + 1
        with self.assertRaisesRegex(RuntimeError, 'BAD_FILE_MANIFEST'):
            d.h.validate_archive(spec)
        spec = self.archive_spec()
        with patch.object(d.h, 'MAX_FILE_BYTES', 3), self.assertRaises(RuntimeError):
            with d.h.open_tar(self.archive) as tar:
                list(tar)

    def test_local_symlink_rejected(self):
        self.archive_spec()
        link = self.archive.parent / 'link.tgz'
        link.symlink_to(self.archive)
        with self.assertRaisesRegex(RuntimeError, 'SYMLINK'):
            d.h.no_links(link)


class TransactionTests(unittest.TestCase):
    def setUp(self):
        self.before = (b'unit-before', b'env-before-private')
        self.after = (b'unit-after', b'env-after-private')
        self.current = list(self.before)
        self.events, self.receipts = [], []
        self.once = None
        def event(name):
            self.events.append(name)
            if self.once == name:
                self.once = None
                raise RuntimeError('injected')
        def write(i, data):
            event('write' + str(i))
            self.current[i] = data
        def verify(rebound):
            event('verify' + str(rebound))
            self.assertEqual(tuple(self.current), self.after if rebound else self.before)
        self.kw = {'read': lambda: tuple(self.current), 'write': write,
                   'stop': lambda: event('stop'), 'reload': lambda: event('reload'), 'start': lambda: event('start'),
                   'verify': verify, 'save': lambda receipt: self.receipts.append(copy.deepcopy(receipt))}

    def test_success_receipt_before_stop_and_health_only(self):
        receipt = d.transaction(self.before, self.after, **self.kw)
        self.assertEqual(self.receipts[0]['phase'], 'PREPARED')
        self.assertEqual(receipt['phase'], 'RUNTIME_HEALTH_ONLY')
        self.assertEqual(self.events, ['stop', 'verifyFalse', 'write0', 'write1', 'reload', 'start', 'verifyTrue'])

    def test_every_partial_failure_restores_exact_unit_env_and_service(self):
        for failure in ['stop', 'verifyFalse', 'write0', 'write1', 'reload', 'start', 'verifyTrue']:
            self.setUp()
            self.once = failure
            with self.subTest(failure=failure), self.assertRaisesRegex(RuntimeError, 'ROLLED_BACK'):
                d.transaction(self.before, self.after, **self.kw)
            self.assertEqual(tuple(self.current), self.before)
            self.assertEqual(self.receipts[-1]['phase'], 'ROLLED_BACK')
            self.assertEqual(self.events[-2:], ['start', 'verifyFalse'])


    def test_failure_codes_keep_only_fixed_safe_codes(self):
        for error, expected in [(RuntimeError('P3_HEALTH_FAILED'), 'P3_HEALTH_FAILED'),
                                (RuntimeError('TOKEN=private'), 'VALIDATION_OR_RUNTIME_ERROR'),
                                (RuntimeError('PRIVATE_TOKEN'), 'VALIDATION_OR_RUNTIME_ERROR'),
                                (OSError('P3_HEALTH_FAILED'), 'VALIDATION_OR_RUNTIME_ERROR')]:
            self.setUp()
            self.kw['start'] = Mock(side_effect=[error, None])
            with self.assertRaises(RuntimeError):
                d.transaction(self.before, self.after, **self.kw)
            self.assertEqual(self.receipts[-1].get('failureCode'), expected)
            self.assertNotIn('private', json.dumps({k: v for k, v in self.receipts[-1].items() if k not in ('before', 'afterSha256')}))
        self.setUp()
        self.kw['start'] = Mock(side_effect=[RuntimeError('P3_HEALTH_FAILED'), RuntimeError('secret:stdout')])
        with self.assertRaises(RuntimeError):
            d.transaction(self.before, self.after, **self.kw)
        self.assertEqual(self.receipts[-1].get('rollbackFailureCode'), 'VALIDATION_OR_RUNTIME_ERROR')

    def test_initial_cas_drift_does_not_stop_or_write(self):
        self.current[0] = b'another-owner'
        with self.assertRaisesRegex(RuntimeError, 'CAS_DRIFT'):
            d.transaction(self.before, self.after, **self.kw)
        self.assertEqual(self.events, [])
        self.assertEqual(self.receipts, [])

    def test_failed_receipt_save_does_not_stop_or_write(self):
        self.kw['save'] = Mock(side_effect=OSError('disk full'))
        with self.assertRaises(OSError):
            d.transaction(self.before, self.after, **self.kw)
        self.assertEqual(self.events, [])

    def test_rollback_never_overwrites_another_owner(self):
        def failed_verification(rebound):
            if rebound:
                self.current[0] = b'another-owner'
                raise RuntimeError('health')
        self.kw['verify'] = failed_verification
        with self.assertRaisesRegex(RuntimeError, 'ROLLBACK_INCOMPLETE'):
            d.transaction(self.before, self.after, **self.kw)
        self.assertEqual(self.current[0], b'another-owner')
        self.assertEqual(self.events.count('stop'), 1)

    def test_standalone_restore_from_private_receipt(self):
        receipt = d.transaction(self.before, self.after, **self.kw)
        callbacks = {k: self.kw[k] for k in ('read', 'write', 'stop', 'reload', 'start')}
        d.restore(receipt, **callbacks)
        self.assertEqual(tuple(self.current), self.before)


class PackageTests(unittest.TestCase):
    def package(self):
        files = [{'path': 'image.png', 'bytes': 4, 'sha256': d.digest(b'PNG!')}]
        ref = {'file': 'image.png', 'bytes': 4, 'sha256': d.digest(b'PNG!')}
        cards = [dict(id='quadrants' if i == 0 else 'card-' + str(i), series='series-' + str(i // 4), label='真原件',
                      renderable=i == 0, renderUnavailableReason='' if i == 0 else '未接重繪',
                      formal=False, sourceReviewReceipts=[{'file': 'claude-review.md', 'sha256': d.digest(b'claude')}, {'file': 'codex-review.md', 'sha256': d.digest(b'codex')}], sourceReview='REJECT', sourceRejectionReasons=['原退件保留'], original=ref, thumbnail=ref) for i in range(12)]
        files += [{'path': name + '-review.md', 'bytes': len(name), 'sha256': d.digest(name.encode())} for name in ('claude', 'codex')]
        manifest = dict(formal=False, schemaVersion=1, environment='staging_sandbox', episode=64, sandbox_exercise=True, files=files, cards=cards)
        return manifest, {x: {} for x in ['adapter/sandbox-entry.mjs', 'adapter/package-receipt.json', 'node_modules/playwright/index.mjs']}, dict({'manifest.json': {}}, **{f['path']: f for f in files})

    def validate(self, manifest, code, inputs, receipt_sha=None):
        data = json.dumps(manifest).encode()
        sha = d.digest(data)
        d.validate_package(code, inputs, data, json.dumps({'manifestSha256': receipt_sha or sha}).encode(), sha)

    def test_twelve_cards_three_series_and_code_input_manifest_binding(self):
        self.validate(*self.package())
        manifest, code, inputs = self.package()
        with self.assertRaisesRegex(RuntimeError, 'CODE_RECEIPT_MANIFEST_DRIFT'):
            self.validate(manifest, code, inputs, 'f' * 64)

    def test_missing_card_source_reason_and_unsafe_render_capability(self):
        for key, value, reason in [('cards', [], 'TWELVE_CARDS'), ('renderable', True, 'CARD_RENDER_SCOPE'), ('sourceRejectionReasons', None, 'CARD_SOURCE_REQUIRED'), ('renderUnavailableReason', '', 'CARD_REASON_REQUIRED')]:
            manifest, code, inputs = self.package()
            if key == 'cards': manifest[key] = value
            else: manifest['cards'][1][key] = value
            with self.subTest(key=key), self.assertRaisesRegex(RuntimeError, reason):
                self.validate(manifest, code, inputs)

    def test_no_secret_state_extra_members_or_pin_drift(self):
        for name in ['.env', 'config/sandbox.env', 'secret.key', 'state.sqlite', '.git/config']:
            manifest, code, inputs = self.package()
            code[name] = {}
            with self.assertRaisesRegex(RuntimeError, 'SECRET_OR_STATE'):
                self.validate(manifest, code, inputs)
        manifest, code, inputs = self.package()
        inputs['extra'] = {}
        with self.assertRaisesRegex(RuntimeError, 'INPUT_MEMBERSHIP'):
            self.validate(manifest, code, inputs)
        manifest, code, inputs = self.package()
        manifest['files'][0] = dict(manifest['files'][0], bytes=999)
        with self.assertRaisesRegex(RuntimeError, 'INPUT_PIN_DRIFT'):
            self.validate(manifest, code, inputs)


    def test_formal_and_source_receipt_gates(self):
        for mutation in ('manifest-formal', 'card-formal', 'missing', 'empty', 'sha', 'bytes', 'file', 'one-model'):
            m, code, inputs = self.package()
            card = m['cards'][0]
            if mutation == 'manifest-formal': m['formal'] = True
            elif mutation == 'card-formal': card['formal'] = True
            elif mutation == 'missing': del card['sourceReviewReceipts']
            elif mutation == 'empty': card['sourceReviewReceipts'] = []
            elif mutation == 'sha': card['sourceReviewReceipts'][0]['sha256'] = 'f' * 64
            elif mutation == 'bytes': card['sourceReviewReceipts'][0]['bytes'] = 999
            elif mutation == 'file': card['sourceReviewReceipts'][0]['file'] = 'absent.md'
            else: card['sourceReviewReceipts'] = card['sourceReviewReceipts'][:1]
            with self.subTest(mutation=mutation), self.assertRaises(RuntimeError):
                self.validate(m, code, inputs)

    def test_receipt_atomic_write_is_private_and_hides_values(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / 'rollback.json'
            d.h.atomic(path, b'private-test-value', 0o600)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(path.read_bytes(), b'private-test-value')


class RecoveryBindingTests(unittest.TestCase):
    def test_private_receipt_must_match_both_original_and_rebound_plan_pins(self):
        p = plan_fixture()
        old = (BASE['p3unit'].encode(), b'BRIDGE_PODCAST_SANDBOX_ROOT=' + ROOT.encode() + b'\n')
        p['before'].update(unitSha256=d.digest(old[0]), envSha256=d.digest(old[1]))
        root = ROOT + '/feedback-' + p['manifestSha256'][:20]
        release = str(d.RELEASES) + '/feedback-' + p['code']['sha256'][:20]
        new = (d.rebind_unit(old[0], OLD, release, root), d.rebind_env(old[1], root))
        receipt = {'before': [d.base64.b64encode(x).decode() for x in old], 'afterSha256': [d.digest(x) for x in new]}
        d.receipt_binding(p, receipt)
        for field in ('before', 'afterSha256'):
            bad = copy.deepcopy(receipt)
            bad[field][0] = d.base64.b64encode(b'corrupt').decode() if field == 'before' else '0' * 64
            with self.assertRaisesRegex(RuntimeError, 'ROLLBACK_.*_PIN_DRIFT'):
                d.receipt_binding(p, bad)



class HealthWaitTests(unittest.TestCase):
    def test_window_clips_wait_and_probe_timeouts(self):
        elapsed = [0.0]
        records, budgets = [], []
        def status(budget):
            budgets.append(budget)
            return 503
        with self.assertRaisesRegex(RuntimeError, 'P3_HEALTH_FAILED'):
            d.wait_health(status=status, active=lambda timeout: True,
                          sleep=lambda delay: elapsed.__setitem__(0, elapsed[0] + delay),
                          clock=lambda: elapsed[0], remaining=lambda: 0.75 - elapsed[0], record=records.append)
        self.assertEqual(elapsed[0], 0.75)
        self.assertEqual(records, [0.75])
        self.assertEqual(budgets, [0.75, 0.25])

    def test_active_probe_cannot_accept_health_after_deadline(self):
        elapsed = [0.0]
        def active(timeout):
            elapsed[0] = 2.0
            return True
        with self.assertRaisesRegex(RuntimeError, 'P3_HEALTH_FAILED'):
            d.wait_health(status=lambda timeout: 200, active=active, sleep=lambda delay: None,
                          clock=lambda: elapsed[0], remaining=lambda: 1 - elapsed[0], record=lambda seconds: None)


class RollbackRuntimeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = pathlib.Path(self.temp.name)
        self.plan = plan_fixture()
        self.plan_sha = 'a' * 64
        self.unit, self.env = root / 'unit', root / 'env'
        self.old = (BASE['p3unit'].encode().replace(('EnvironmentFile=' + ROOT + '/config/sandbox.env').encode(), ('EnvironmentFile=' + str(self.env)).encode()), b'PRIVATE=do-not-log\nBRIDGE_PODCAST_SANDBOX_ROOT=' + ROOT.encode() + b'\n')
        self.plan['before'].update(unitSha256=d.digest(self.old[0]), envSha256=d.digest(self.old[1]))
        newroot = ROOT + '/feedback-' + self.plan['manifestSha256'][:20]
        release = str(d.RELEASES) + '/feedback-' + self.plan['code']['sha256'][:20]
        with patch.object(d, 'ENV', self.env):
            self.new = (d.rebind_unit(self.old[0], OLD, release, newroot), d.rebind_env(self.old[1], newroot))
        self.unit, self.env = root / 'unit', root / 'env'
        for path, data in zip((self.unit, self.env), self.new):
            path.write_bytes(data)
            path.chmod(0o600)
        self.receipt_path = root / ('feedback-' + self.plan_sha) / 'rollback.json'
        self.receipt_path.parent.mkdir(mode=0o700)
        self.receipt = dict(planSha256=self.plan_sha, target=d.h.TARGET, phase='RUNTIME_HEALTH_ONLY',
                            before=[d.base64.b64encode(x).decode() for x in self.old], afterSha256=[d.digest(x) for x in self.new])
        self.receipt_path.write_text(json.dumps(self.receipt))
        self.receipt_path.chmod(0o600)
        self.fresh = copy.deepcopy(self.plan['before'])
        self.fresh['p2'] = self.fresh['p2'].replace('MainPID=', 'MainPID=99')
        self.fresh['nginx'] = self.fresh['nginx'].replace('MainPID=', 'MainPID=88')
        self.elapsed, self.ready_at = 0.0, 0.0
        self.now = datetime.datetime.fromisoformat(d.DEADLINE) - datetime.timedelta(seconds=120)
        owner = self
        class Clock(datetime.datetime):
            @classmethod
            def now(cls, tz=None): return owner.now + datetime.timedelta(seconds=owner.elapsed)
        self.commands = []
        self.active = True
        def command(*args, **kwargs):
            self.commands.append(args)
            if args[:2] == ('systemctl', 'stop'): self.active = False
            if args[:2] == ('systemctl', 'start'): self.active = True
            return b'ActiveState=active\n' if self.active else b'ActiveState=inactive\n'
        def baseline(plan):
            return dict(copy.deepcopy(self.fresh), unitSha256=d.digest(self.unit.read_bytes()), envSha256=d.digest(self.env.read_bytes()))
        real_stat = pathlib.Path.stat
        def root_owner(path, *args, **kwargs):
            result = real_stat(path, *args, **kwargs)
            fields = list(result); fields[4] = 0
            return os.stat_result(fields)
        patches = [patch.object(d, 'UNIT', self.unit), patch.object(d, 'ENV', self.env), patch.object(d, 'RECEIPTS', root),
                   patch.object(d.datetime, 'datetime', Clock), patch.object(d.time, 'monotonic', lambda: self.elapsed),
                   patch.object(d.time, 'sleep', lambda seconds: setattr(self, 'elapsed', self.elapsed + seconds)),
                   patch.object(d.h, 'trusted_root_path', side_effect=lambda p: pathlib.Path(p)),
                   patch.object(d, 'baseline', side_effect=baseline), patch.object(d.h, 'command', side_effect=command),
                   patch.object(d.h, 'status', side_effect=lambda *a, **kw: 200 if self.elapsed >= self.ready_at else 503),
                   patch.object(d, 'health_status', side_effect=lambda *a, **kw: 200 if self.elapsed >= self.ready_at else 503),
                   patch.object(pathlib.Path, 'stat', root_owner)]
        for item in patches:
            item.start(); self.addCleanup(item.stop)

    def run_rollback(self):
        return d.execute_locked(self.plan, self.plan_sha, d.h.TARGET,
                                dict(status='PASS', revision=69, stateSha256='9' * 64), True)

    def test_fresh_p2_nginx_shared_and_0358_rollback(self):
        result = self.run_rollback()
        self.assertEqual(result['status'], 'ROLLED_BACK')
        self.assertEqual(result.get('restoredState'), 'active')
        self.assertEqual((self.unit.read_bytes(), self.env.read_bytes()), self.old)
        self.assertEqual(json.loads(self.receipt_path.read_text())['restoredState'], 'active')

    def test_after_deadline_restores_stopped_without_start_or_timer(self):
        self.now += datetime.timedelta(seconds=121)
        result = self.run_rollback()
        self.assertEqual(result.get('restoredState'), 'stopped')
        self.assertFalse(self.active)
        self.assertEqual((self.unit.read_bytes(), self.env.read_bytes()), self.old)
        self.assertEqual([c[:2] for c in self.commands], [('systemctl', 'stop'), ('systemctl', 'daemon-reload'), ('systemctl', 'show')])

    def test_health_late_start_succeeds_and_wait_is_recorded(self):
        self.ready_at = 3.0
        self.fresh = copy.deepcopy(self.plan['before'])
        self.run_rollback()
        self.assertGreaterEqual(self.elapsed, 3.0)
        self.assertEqual(json.loads(self.receipt_path.read_text()).get('healthWaitSeconds'), self.elapsed)

    def test_health_timeout_is_bounded_and_recorded(self):
        self.ready_at = 99
        self.fresh = copy.deepcopy(self.plan['before'])
        with self.assertRaisesRegex(RuntimeError, 'P3_HEALTH_FAILED'):
            self.run_rollback()
        self.assertGreaterEqual(self.elapsed, 10)
        self.assertLessEqual(self.elapsed, 10.5)
        receipt = json.loads(self.receipt_path.read_text())
        self.assertEqual(receipt.get('rollbackFailureCode'), 'P3_HEALTH_FAILED')

    def test_cas_foreign_receipt_and_failed_current_shared_are_rejected(self):
        for mutation in ('cas', 'plan', 'target', 'before', 'shared'):
            with self.subTest(mutation=mutation):
                receipt = copy.deepcopy(self.receipt)
                self.unit.write_bytes(self.new[0])
                if mutation == 'cas': self.unit.write_bytes(b'other-owner')
                elif mutation == 'plan': receipt['planSha256'] = 'f' * 64
                elif mutation == 'target': receipt['target'] = {}
                elif mutation == 'before': receipt['before'][0] = d.base64.b64encode(b'foreign').decode()
                self.receipt_path.write_text(json.dumps(receipt))
                self.commands.clear()
                shared = dict(status='FAIL' if mutation == 'shared' else 'PASS', revision=69, stateSha256='9' * 64)
                with self.assertRaises(RuntimeError):
                    d.execute_locked(self.plan, self.plan_sha, d.h.TARGET, shared, True)
                self.assertEqual(self.commands, [])

    def test_drift_during_rollback_is_rejected(self):
        def command(*args, **kwargs):
            if args[:2] == ('systemctl', 'daemon-reload'):
                self.fresh['publicFiles']['state.sqlite'] = 'f' * 64
            return b'ActiveState=active\n'
        with patch.object(d.h, 'command', side_effect=command), self.assertRaisesRegex(RuntimeError, 'PROTECTED_OR_IDENTITY_DRIFT'):
            self.run_rollback()

    def test_execute_rollback_skips_deploy_deadline_and_old_shared_pin(self):
        self.now += datetime.timedelta(days=1)
        with patch.object(d.os, 'geteuid', return_value=0), patch.object(d, 'file_sha', return_value=self.plan['installerSha256']), patch.object(d, 'observe', return_value=(d.h.TARGET, dict(status='PASS', revision=69, stateSha256='9' * 64))), patch.object(d, 'execute_locked', return_value={'status': 'fixture'}) as locked:
            self.assertEqual(d.execute(self.plan, self.plan_sha, True)['status'], 'fixture')
            locked.assert_called_once()

class EntrypointTests(unittest.TestCase):
    def test_real_cli_reports_plan_hash_drift_before_host_operations(self):
        with tempfile.TemporaryDirectory() as tmp:
            plan = pathlib.Path(tmp) / 'plan.json'
            plan.write_text('{}\n')
            result = subprocess.run([sys.executable, '-I', str(HERE / 'feedback-deploy.py'), str(plan), '--plan-sha256', '0' * 64], capture_output=True, text=True)
            self.assertEqual(result.returncode, 2)
            self.assertEqual(json.loads(result.stdout)['reason'], 'PLAN_SHA_DRIFT')
            self.assertEqual(result.stderr, '')

    def test_cli_preserves_safe_rollback_outcomes_and_pre_stop_gate_codes(self):
        entry = str(HERE / 'feedback-deploy.py')
        for code in ('ROLLED_BACK', 'ROLLBACK_INCOMPLETE', 'PLAN_SHA_DRIFT', 'SHARED_DRIFT'):
            program = f'''import importlib.util,sys
spec=importlib.util.spec_from_file_location('entry',{entry!r})
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
def fail():raise RuntimeError({code!r})
d.main=fail
sys.exit(d.cli())
'''
            result = subprocess.run([sys.executable, '-I', '-c', program], capture_output=True, text=True)
            self.assertEqual(result.returncode, 2)
            self.assertEqual(json.loads(result.stdout), {'status': 'STOPPED', 'reason': code})
            self.assertEqual(result.stderr, '')

    def test_execute_rejects_unsealed_source_before_importing_missing_helper(self):
        with tempfile.TemporaryDirectory() as tmp:
            entry = pathlib.Path(tmp) / 'feedback-deploy.py'
            entry.write_bytes((HERE / 'feedback-deploy.py').read_bytes())
            # No helper here: loading it prematurely would fail with traceback.
            r = subprocess.run([sys.executable, str(entry), 'plan.json', '--plan-sha256', '0' * 64, '--execute'], capture_output=True, text=True)
            self.assertEqual(r.returncode, 2)
            self.assertEqual(json.loads(r.stdout)['reason'], 'ROOT_TOOL_SEAL_REQUIRED')
            self.assertEqual(r.stderr, '')


if __name__ == '__main__':
    unittest.main(verbosity=2)
