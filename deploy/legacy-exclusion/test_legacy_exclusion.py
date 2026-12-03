#!/usr/bin/env python3
"""JP-106 offline acceptance for the legacy deploy-entry exclusion design. Isolated temp fixtures only:
no production path, no credential, no timer, no network. Run: python3 deploy/legacy-exclusion/test_legacy_exclusion.py

Each fixture runs a COPY of exclusion_model.py placed inside the fixture (pkg/entry.py), both in-process (imported from
that copy) and as subprocess jobs, because the model binds the caller's identity to the file actually executing."""
import sys
sys.dont_write_bytecode = True
import ast, fcntl, importlib.util, json, os, pathlib, shutil, stat, subprocess, tempfile, time, unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import exclusion_model as m  # repo copy: classifier and static checks only (no fixture identity)

P = pathlib.Path
MODEL = HERE / 'exclusion_model.py'
FDINFO = os.path.isdir('/proc/self/fdinfo')
# The model refuses any holder whose ownership it cannot prove (no fdinfo -> LOCK_OWNERSHIP_UNPROVEN), so every test
# that takes the global lock runs on Linux only (CI and linux-test); test_53 checks that refusal on every platform.
needs_fdinfo = unittest.skipUnless(FDINFO and hasattr(os, 'O_TMPFILE'),
                                   'lock ownership proof (/proc/self/fdinfo) and unnamed restore proof (O_TMPFILE) need Linux, the deploy target')
_n = [0]


def load_copy(path):
    _n[0] += 1
    spec = importlib.util.spec_from_file_location('jp106_entry_%d' % _n[0], path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Fixture(unittest.TestCase):
    def setUp(self):
        self.tmp = P(tempfile.mkdtemp(prefix='jp106-')).resolve()
        (self.tmp / m.FIXTURE_MARKER).write_text('fixture\n')
        self.backups = self.tmp / 'deploy-backups'
        self.backups.mkdir()
        self.aux = self.tmp / m.AUX_DIR  # job auxiliary output lives here, apart from control files
        self.aux.mkdir()
        self.log = self.aux / 'events.jsonl'
        self.log.touch()
        self.trust = self.tmp / m.TRUST_DIR
        self.trust.mkdir()
        os.chmod(self.trust, 0o755)
        self.entry = self.install_entry(self.tmp / 'pkg' / 'entry.py')
        self.m = load_copy(self.entry)
        self.entry_sha = self.m.Box(self.tmp).sha256(self.entry)
        self.registry_path = self.tmp / m.REGISTRY_NAME  # the one current registry location
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'B': 'RETAINED_GLOBAL_LOCK'})

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def install_entry(self, path, raw=None):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw if raw is not None else MODEL.read_bytes())
        os.chmod(path, 0o755)
        return path

    def attest(self, name, body):
        f = self.trust / name
        f.write_text(json.dumps(body))
        os.chmod(f, 0o644)
        return f

    def rows(self, entries):
        rows = {k: dict(v) if isinstance(v, dict) else {'class': v} for k, v in entries.items()}
        for row in rows.values():
            if row['class'] == 'RETAINED_GLOBAL_LOCK':
                row.setdefault('controller_sha256', self.entry_sha)
                row.setdefault('entry_path', str(self.entry))
        return rows

    def attest_registry(self, rows, closed=True):
        d = m.digest(rows)
        return self.attest('registry-%s.json' % d, {'entry_set_closed': closed, 'registry_sha256': d})

    def set_registry(self, entries, attest=True):
        rows = self.rows(entries)
        self.registry = {'entries': rows}
        if attest:
            self.attest_registry(rows)
        self.registry_path.write_text(json.dumps(self.registry))

    def glock(self, owner, **kw):
        return self.m.GlobalDeployLock(self.backups, owner, **kw)

    def fence(self):
        return self.m.Fence(self.backups, 'retire-op')

    def provision_lock(self):
        lock = self.backups / m.LOCK_NAME
        lock.touch(mode=0o644)
        return lock

    def job_args(self, name, *extra, entry=None, log=None):
        return [sys.executable, str(entry or self.entry), 'job', '--backups', str(self.backups),
                '--name', name, '--log', str(log or self.log), *extra]

    def spawn(self, name, *extra, entry=None):
        return subprocess.Popen(self.job_args(name, *extra, entry=entry),
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def run_job(self, name, *extra, entry=None):
        p = self.spawn(name, *extra, entry=entry)
        out, err = p.communicate(timeout=30)
        return p.returncode, (json.loads(out) if out.strip() else {'stderr': err})

    def wait_ready(self, ready, proc):
        for _ in range(600):
            if ready.exists():
                return
            if proc.poll() is not None:
                self.fail('holder exited early: ' + proc.stderr.read())
            time.sleep(0.01)
        self.fail('holder never became ready')

    def events(self):
        return [json.loads(x) for x in self.log.read_text().splitlines() if x.strip()]

    def intervals(self):
        spans = {}
        for e in self.events():
            spans.setdefault(e['job'], {})[e['event']] = e['t']
        return spans

    def files_written_by(self, name):
        return (self.backups / name).exists()

    def owner_review(self, status='ROLLED_BACK'):
        """The owner records the outcome of an interrupted operation: a history line and the same current record."""
        line = {'owner': 'owner-review', 'status': status, 'operation_id': None, 'registry_sha256': None}
        with open(self.backups / m.HISTORY, 'a') as f:
            f.write(json.dumps(line, sort_keys=True) + '\n')
        (self.backups / m.OPERATION).write_text(json.dumps(line, sort_keys=True))

    def op_status(self):
        return json.loads((self.backups / m.OPERATION).read_text())['status']


class LegacyPerAttemptLocks(Fixture):
    def test_01_different_attempt_locks_do_not_serialize(self):
        """Defect being designed away: command.lock is named per attempt, so two attempts write at the same time."""
        ready = self.aux / 'a.ready'
        a = self.spawn('A', '--mode', 'legacy', '--hold', '0.6', '--ready', str(ready))
        self.wait_ready(ready, a)
        code, out = self.run_job('B', '--mode', 'legacy')
        a.communicate(timeout=30)
        self.assertEqual((code, out['status']), (0, 'DONE'))
        s = self.intervals()
        self.assertLess(s['B']['first_write'], s['A']['last_write'], 'expected overlap with per-attempt locks')

    @needs_fdinfo
    def test_02_new_version_alone_cannot_bind_legacy_entry(self):
        """A new entry holding the global lock does not stop a legacy entry that never looks at it."""
        self.provision_lock()
        ready = self.aux / 'a.ready'
        a = self.spawn('A', '--hold', '0.6', '--ready', str(ready))
        self.wait_ready(ready, a)
        code, out = self.run_job('B', '--mode', 'legacy')
        a.communicate(timeout=30)
        self.assertEqual(code, 0, out)
        s = self.intervals()
        self.assertLess(s['B']['first_write'], s['A']['last_write'])
        entries = {'B': {'decision': 'retain', 'readable': True, 'lock_contract': 'command.lock', 'operator_authority': 'known'}}
        self.attest('inventory-%s.json' % m.digest(entries), {'entry_set_closed': True, 'inventory_sha256': m.digest(entries)})
        v = m.classify({'entries': entries}, self.tmp)
        self.assertEqual(v['verdict'], 'NO-GO')
        self.assertIn('NOT_UNDER_GLOBAL_LOCK lock=command.lock', v['blockers']['B'])


@needs_fdinfo
class GlobalLock(Fixture):
    def test_03_two_normal_jobs_never_overlap(self):
        self.provision_lock()
        ready = self.aux / 'a.ready'
        a = self.spawn('A', '--hold', '0.5', '--ready', str(ready))
        self.wait_ready(ready, a)
        code, out = self.run_job('B')
        self.assertEqual((code, out['reason']), (3, 'LOCK_BUSY'))
        self.assertFalse(self.files_written_by('B'), 'refused job must not write')
        a.communicate(timeout=30)
        self.assertEqual(a.returncode, 0)
        code, out = self.run_job('B')
        self.assertEqual((code, out['status']), (0, 'DONE'))
        s = self.intervals()
        self.assertLess(s['A']['last_write'], s['B']['first_write'])

    def test_04_lock_held_until_last_write(self):
        """Busy is reported during the whole span from first to last write (no early release)."""
        self.provision_lock()
        ready = self.aux / 'a.ready'
        a = self.spawn('A', '--hold', '0.8', '--ready', str(ready))
        self.wait_ready(ready, a)
        refusals = 0
        while a.poll() is None:
            with self.assertRaises(self.m.Refused) as cm:
                with self.glock('B'):
                    self.assertIn('last_write', self.intervals().get('A', {}), 'acquired before A last write')
                    raise self.m.Refused('LOCK_BUSY')
            self.assertEqual(cm.exception.args[0], 'LOCK_BUSY')
            refusals += 1
            time.sleep(0.05)
        a.communicate(timeout=30)
        self.assertGreater(refusals, 3)

    def test_05_unavailable_lock_refused_before_write_and_never_created(self):
        for kind in ('missing', 'dir', 'symlink', 'hardlink', 'unreadable'):
            with self.subTest(kind):
                if kind == 'unreadable' and os.geteuid() == 0:
                    continue  # root ignores mode bits
                for p in (self.backups, self.tmp / 'aside'):
                    shutil.rmtree(p, ignore_errors=True)
                self.backups.mkdir()
                (self.tmp / 'aside').mkdir()
                lock = self.backups / m.LOCK_NAME
                if kind == 'dir':
                    lock.mkdir()
                elif kind == 'symlink':
                    (self.tmp / 'aside' / 'other').touch()
                    lock.symlink_to(self.tmp / 'aside' / 'other')
                elif kind == 'hardlink':
                    lock.touch()
                    os.link(lock, self.tmp / 'aside' / 'alias')
                elif kind == 'unreadable':
                    lock.touch()
                    os.chmod(lock, 0)
                code, out = self.run_job('A')
                self.assertEqual(code, 3, out)
                self.assertTrue(out['reason'].startswith('LOCK_UNAVAILABLE'), out)
                self.assertFalse(self.files_written_by('A'))
                if kind == 'missing':
                    self.assertFalse(os.path.lexists(lock), 'entry must never create the global lock')
                if kind == 'unreadable':
                    os.chmod(lock, 0o644)

    def test_06_unknown_entry_refused_before_write(self):
        self.provision_lock()
        (self.backups / 'codex99-unknown').mkdir()
        (self.backups / 'sat-2f7dde62-r7.controller-lock').touch()
        code, out = self.run_job('A')
        self.assertEqual(code, 3)
        self.assertEqual(out['reason'], 'UNKNOWN_ENTRY codex99-unknown sat-2f7dde62-r7.controller-lock')
        self.assertFalse(self.files_written_by('A'))

    def test_07_interrupted_holder_blocks_next_until_reviewed(self):
        self.provision_lock()
        ready = self.aux / 'a.ready'
        a = self.spawn('A', '--hold', '0.2', '--ready', str(ready), '--crash', 'installing')
        a.communicate(timeout=30)
        self.assertEqual(a.returncode, -9)
        code, out = self.run_job('B')
        self.assertEqual((code, out['reason']), (3, 'PRIOR_OPERATION_INCOMPLETE operation STARTED'))
        self.assertFalse(self.files_written_by('B'))
        self.owner_review()
        self.assertEqual(self.run_job('B')[1]['reason'], 'PRIOR_OPERATION_INCOMPLETE A INSTALLING')
        (self.backups / 'A' / 'state.json').write_text('{"status":"ROLLED_BACK"}')
        self.assertEqual(self.run_job('B')[0], 0)

    def test_08_drained_or_rollback_failed_is_not_finished(self):
        self.provision_lock()
        for status in ('DRAINED', 'ROLLBACK_FAILED', 'INSTALLING'):
            with self.subTest(status):
                (self.backups / 'A').mkdir(exist_ok=True)
                (self.backups / 'A' / 'state.json').write_text(json.dumps({'status': status}))
                code, out = self.run_job('B')
                self.assertEqual(out['reason'], 'PRIOR_OPERATION_INCOMPLETE A ' + status)
                self.assertFalse(self.files_written_by('B'))
        (self.backups / 'A' / 'state.json').write_text('not json')
        self.assertEqual(self.run_job('B')[1]['reason'], 'STATE_UNREADABLE A')

    def test_09_lock_file_replaced_while_held_stops_before_next_write(self):
        """Fault injection (accidental cleanup, not an exploit): the holder detects a replaced lock at its next write."""
        lock = self.provision_lock()
        with self.glock('A') as held:
            held.begin()
            self.m.guarded_mkdir(held, self.backups / 'A')
            self.m.guarded_write(held, self.backups / 'A' / 'state.json', b'{"status":"INSTALLING"}')
            lock.unlink()
            lock.touch()
            fd = os.open(lock, os.O_RDONLY)
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)  # the new inode is free: split brain the contract forbids
            finally:
                os.close(fd)
            with self.assertRaises(self.m.Refused) as cm:
                with self.glock('B'):
                    self.fail('B acquired during A')
            self.assertEqual(cm.exception.args[0], 'PRIOR_OPERATION_INCOMPLETE operation STARTED')
            with self.assertRaises(self.m.Refused) as cm:
                self.m.guarded_write(held, self.backups / 'A' / 'state.json', b'{"status":"DONE"}')
            self.assertEqual(cm.exception.args[0], 'LOCK_REPLACED ' + m.LOCK_NAME)
        self.assertEqual(json.loads((self.backups / 'A' / 'state.json').read_text())['status'], 'INSTALLING')

    def test_10_retired_entry_must_be_gone_from_backups(self):
        self.provision_lock()
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'old-v3': 'RETIRED'})
        (self.backups / 'old-v3').mkdir()
        code, out = self.run_job('A')
        self.assertEqual(out['reason'], 'RETIRED_ENTRY_PRESENT old-v3')
        self.assertFalse(self.files_written_by('A'))
        (self.backups / 'old-v3').rmdir()
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'old-v3': 'RETIRED', 'old-v3.command.lock': 'KEPT_ARTIFACT'})
        kept = self.backups / 'old-v3.command.lock'
        kept.touch()
        before = os.lstat(kept)
        self.assertEqual(self.run_job('A')[0], 0)
        after = os.lstat(kept)
        self.assertEqual((before.st_ino, before.st_size, before.st_mode, before.st_mtime_ns),
                         (after.st_ino, after.st_size, after.st_mode, after.st_mtime_ns))

    def test_11_refuses_non_fixture_paths(self):
        outside = P(tempfile.mkdtemp(prefix='jp106-nofixture-'))
        try:
            with self.assertRaises(self.m.Refused) as cm:
                self.m.GlobalDeployLock(outside, 'A')
            self.assertTrue(cm.exception.args[0].startswith('NOT_A_FIXTURE'))
        finally:
            shutil.rmtree(outside)


class RetirementBase(Fixture):
    def setUp(self):
        super().setUp()
        self.staging = self.tmp / 'deploy-staging'
        self.staging.mkdir()
        # Restore checks run only inside the retirement container (next to the archive, same protection).
        (self.tmp / 'retired').mkdir(mode=0o700)
        os.chmod(self.tmp / 'retired', 0o700)
        self.restore = self.tmp / 'retired' / 'restore'
        self.restore.mkdir()

    def make_entry(self, copy_roots=None, attest=True):
        src = self.backups / 'old-v3'
        (src / 'controller').mkdir(parents=True)
        (src / 'controller' / 'controller.py').write_text('print("legacy")\n')
        os.chmod(src / 'controller' / 'controller.py', 0o755)
        (src / 'state.json').write_text('{"status":"DRAINED"}')
        (src / 'restore.tar.gz').write_bytes(b'\x1f\x8b fixture')
        (src / 'seal-link').symlink_to('state.json')
        os.chmod(src, 0o700)
        box = self.m.Box(src)
        record = {'original': str(src), 'manifest': self.m.manifest(box, src), 'container_uid': os.getuid(),
                  'controller_paths': ['controller/controller.py'],
                  'controllers': [box.sha256(src / 'controller' / 'controller.py')],
                  'copy_roots': [str(x) for x in (copy_roots if copy_roots is not None else [self.staging])],
                  'copy_files': {}}
        if attest:
            self.attest_record(record)
        return src, record

    def verify(self, record, archive, **kw):
        return self.m.verify_retirement(self.m.Box(self.tmp), record, archive, **kw)

    def attest_record(self, record, complete=True):
        d = m.digest(record)
        return self.attest('retirement-%s.json' % d, {'record_sha256': d, 'copy_inventory_complete': complete})

    def retire(self, src):
        retired = self.tmp / 'retired'
        retired.mkdir(exist_ok=True)
        os.chmod(retired, 0o700)
        dst = retired / src.name
        os.rename(src, dst)
        return dst


@needs_fdinfo
class Retirement(RetirementBase):
    def test_12_preserved_and_restorable(self):
        src, record = self.make_entry()
        dst = self.retire(src)
        ok, findings = self.verify(record, dst, restore_dir=self.restore)
        self.assertTrue(ok, findings)

    def test_13_sha_mode_or_missing_file_is_reported(self):
        src, record = self.make_entry(copy_roots=[], attest=False)
        dst = self.retire(src)
        (dst / 'state.json').write_text('{"status":"ROLLED_BACK"}')
        os.chmod(dst / 'restore.tar.gz', 0o666)
        (dst / 'seal-link').unlink()
        ok, findings = self.verify(record, dst)
        self.assertFalse(ok)
        for f in ('ARCHIVE_MISMATCH state.json sha256', 'ARCHIVE_MISMATCH restore.tar.gz mode', 'ARCHIVE_MISSING seal-link',
                  'COPY_INVENTORY_MISSING', 'RESTORE_NOT_VERIFIED', 'RETIREMENT_NOT_ATTESTED'):
            self.assertIn(f, findings)

    def test_14_original_or_executable_copy_still_runnable(self):
        src, record = self.make_entry()
        staged = self.staging / 'old-v3' / 'controller'
        staged.mkdir(parents=True)
        shutil.copy2(src / 'controller' / 'controller.py', staged / 'controller.py')
        os.chmod(staged / 'controller.py', 0o644)  # no execute bit: `python3 controller.py` still runs it
        archive = self.tmp / 'retired' / 'old-v3'
        shutil.copytree(src, archive, symlinks=True)
        os.chmod(archive.parent, 0o755)
        ok, findings = self.verify(record, archive)
        self.assertFalse(ok)
        self.assertIn('ORIGINAL_STILL_PRESENT ' + str(src), findings)
        self.assertIn('KNOWN_COPY_REMAINS ' + str(staged / 'controller.py'), findings)
        self.assertIn('CONTAINER_ACCESSIBLE mode=755 uid=%d' % os.getuid(), findings)


def jp105_inventory():
    """09:14 READ_ONLY receipt as evidence rows; nothing decided; schedule_refs / process_snapshot are non-evidence."""
    base = {'schedule_refs': 0, 'process_snapshot': 0}
    rows = {
        'preflight-narrow-20261112-2ce3ba0c-v3': {'readable': True, 'lock_contract': 'command.lock', 'status': 'DRAINED', 'file_owner': 'chenkuichen'},
        'jp58-d561f472-v5': {'readable': True, 'lock_contract': 'command.lock', 'status': 'ROLLBACK_FAILED', 'file_owner': 'chenkuichen'},
        'jp58-d561f472-v4.command.lock': {'readable': True, 'lock_contract': 'command.lock (orphan)'},
        'p3-120da3cd-v9': {'readable': True, 'lock_contract': 'command.lock', 'status': 'ROLLBACK_FAILED'},
        'sat-2f7dde62-r7': {'readable': False, 'lock_contract': 'controller-lock+TICK_LOCK'},
        'sat-2f7dde62-r7-recover': {'readable': False, 'lock_contract': 'controller-lock+TICK_LOCK'},
        'deploy-staging/sat-2f7dde62-r7': {'readable': True, 'lock_contract': None},
        'codex43-80bcd244': {'readable': False}, 'codex76-5ab3e9ff': {'readable': False},
        'prod-data-recovery-20261104-edcfbbea': {'readable': False},
        'lock-recovery/codex47-2727450': {'readable': False},
    }
    for n in ('45', '46', '48', '49', '60', '68', '68r4', '68r5', '69'):
        rows['codex' + n] = {'readable': False, 'note': 'rollback.py root 700'}
    return {'entries': {k: {**base, **v} for k, v in rows.items()}}


class Classifier(unittest.TestCase):
    def test_15_current_receipt_is_no_go(self):
        v = m.classify(jp105_inventory())
        self.assertEqual(v['verdict'], 'NO-GO')
        self.assertEqual(v['blockers']['*'], ['ENTRY_SET_NOT_CLOSED'])
        self.assertEqual(len(v['blockers']), 1 + 20)
        self.assertEqual(v['blockers']['codex43-80bcd244'], ['UNREADABLE_OR_UNVERIFIED', 'UNCLASSIFIED'])
        self.assertEqual(v['blockers']['preflight-narrow-20261112-2ce3ba0c-v3'], ['UNCLASSIFIED'])

    def test_16_non_evidence_never_clears(self):
        row = {'decision': 'retire', 'readable': True, 'schedule_refs': 0, 'process_snapshot': 0,
               'file_owner': 'chenkuichen', 'status': 'DRAINED'}
        self.assertEqual(m.classify_entry(row), ['DEPENDENCY_UNKNOWN', 'START_CONTROL_UNPROVEN', 'IN_FLIGHT_UNPROVEN',
                                                 'RETIREMENT_NOT_VERIFIED', 'EXECUTABLE_PATH_NOT_EXCLUDED',
                                                 'OPERATOR_AUTHORITY_NOT_REVOKED'])
        keep = {'decision': 'retain', 'readable': True, 'lock_contract': 'command.lock', 'status': 'DRAINED'}
        self.assertEqual(m.classify_entry(keep), ['NOT_UNDER_GLOBAL_LOCK lock=command.lock',
                                                  'OPERATOR_AUTHORITY_UNKNOWN', 'NON_TERMINAL_STATE DRAINED'])

    def test_17_sat_dependency_blocks_retirement(self):
        row = {'decision': 'retire', 'readable': True, 'current_service_dependency': True, 'retirement_verified': True,
               'start_control': True, 'in_flight_exited': True,
               'executable_paths_remaining': False, 'operator_authority': 'revoked'}
        self.assertEqual(m.classify_entry(row), ['CURRENT_SERVICE_DEPENDS'])

    def test_18_fully_evidenced_set_is_only_a_candidate(self):
        entries = {
            'old': {'decision': 'retire', 'readable': True, 'current_service_dependency': False,
                    'start_control': True, 'in_flight_exited': True,
                    'retirement_verified': True, 'executable_paths_remaining': False, 'operator_authority': 'revoked'},
            'new': {'decision': 'retain', 'readable': True, 'global_lock_verified': True,
                    'operator_authority': 'known', 'status': 'DEPLOYED_VERIFIED'}}
        tmp = P(tempfile.mkdtemp(prefix='jp106-')).resolve()
        try:
            (tmp / m.FIXTURE_MARKER).write_text('fixture\n')
            (tmp / m.TRUST_DIR).mkdir()
            os.chmod(tmp / m.TRUST_DIR, 0o755)
            inv = {'entries': entries}
            # A caller-made closure statement is not evidence: only the trust anchor counts.
            self.assertEqual(m.classify(inv, tmp)['blockers'], {'*': ['ENTRY_SET_NOT_ATTESTED']})
            d = m.digest(entries)
            f = tmp / m.TRUST_DIR / ('inventory-%s.json' % d)
            f.write_text(json.dumps({'entry_set_closed': False, 'inventory_sha256': d}))
            os.chmod(f, 0o644)
            self.assertEqual(m.classify(inv, tmp)['blockers'], {'*': ['ENTRY_SET_NOT_CLOSED']})
            f.write_text(json.dumps({'entry_set_closed': True, 'inventory_sha256': d}))
            self.assertEqual(m.classify(inv, tmp), {'verdict': 'GO-CANDIDATE', 'retained': ['new'], 'blockers': {}})
        finally:
            shutil.rmtree(tmp)


class R1Boundary(Fixture):
    def test_19_job_registry_ready_log_outside_fixture_refused_without_io(self):
        self.provision_lock()
        outside = P(tempfile.mkdtemp(prefix='jp106-nofixture-')).resolve()
        try:
            (outside / 'registry.json').write_text(self.registry_path.read_text())
            cases = {'ready': ['--ready', str(outside / 'ready')],
                     'log': ['--log', str(outside / 'log')],
                     'backups': ['--backups', str(outside)]}
            for label, override in cases.items():
                with self.subTest(label):
                    args = {'--backups': str(self.backups), '--name': 'A', '--log': str(self.log)}
                    args.update({override[0]: override[1]})
                    flat = [x for kv in args.items() for x in kv]
                    p = subprocess.run([sys.executable, str(self.entry), 'job', *flat], capture_output=True, text=True, timeout=30)
                    self.assertEqual(p.returncode, 3, p.stderr)
                    self.assertTrue(json.loads(p.stdout)['reason'].startswith('NOT_A_FIXTURE'))
                    self.assertFalse(self.files_written_by('A'))
                    self.assertFalse((self.backups / m.OPERATION).exists())
                    self.assertEqual(sorted(x.name for x in outside.iterdir()), ['registry.json'])
            for fn in (lambda: self.m.Box(outside), lambda: self.m.legacy_attempt_lock(outside, 'x'),
                       lambda: self.m.Box(self.tmp).read(outside / 'registry.json'),
                       lambda: self.m.manifest(self.m.Box(self.tmp), outside),
                       lambda: self.m.verify_retirement(self.m.Box(outside), {'original': str(outside / 'o')}, outside)):
                with self.assertRaises(self.m.Refused) as cm:
                    fn()
                self.assertTrue(cm.exception.args[0].startswith('NOT_A_FIXTURE'))
            self.assertEqual(sorted(x.name for x in outside.iterdir()), ['registry.json'])
        finally:
            shutil.rmtree(outside)


@needs_fdinfo
class R1Caller(Fixture):
    def test_20_unregistered_caller_or_unattested_set_refused_before_lock(self):
        self.provision_lock()
        self.assertEqual(self.run_job('Z')[1]['reason'], 'CALLER_NOT_RETAINED Z')
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'old': 'KEPT_ARTIFACT', 'leg': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': None}})
        for name in ('old', 'leg'):
            self.assertEqual(self.run_job(name)[1]['reason'], 'CALLER_NOT_RETAINED ' + name)
        for f in self.trust.iterdir():
            f.unlink()
        self.assertEqual(self.run_job('A')[1]['reason'], 'ENTRY_SET_NOT_ATTESTED')
        self.registry_path.write_text('{"attestation": "x"}')
        self.assertEqual(self.run_job('A')[1]['reason'], 'REGISTRY_INVALID')
        for name in ('A', 'Z', 'old', 'leg'):
            self.assertFalse(self.files_written_by(name))
        self.assertFalse((self.backups / m.OPERATION).exists())
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK'})
        with self.glock('A'):
            pass  # the lock was never taken by any refused caller

    def test_21_legacy_entry_present_blocks_plain_holder(self):
        self.provision_lock()
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK',
                           'old-v3': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': 'old-v3.command.lock'}})
        (self.backups / 'old-v3').mkdir()
        (self.backups / 'old-v3.command.lock').touch()
        self.assertEqual(self.run_job('A')[1]['reason'], 'LEGACY_ENTRY_PRESENT old-v3')
        self.assertFalse(self.files_written_by('A'))


@needs_fdinfo
class R1HeldAndRecorded(Fixture):
    def test_22_lost_lock_stops_before_write(self):
        self.provision_lock()
        with self.glock('A') as held:
            held.begin()
            fcntl.flock(held.fd, fcntl.LOCK_UN)  # fault injection: the holder lost its lock
            with self.assertRaises(self.m.Refused) as cm:
                self.m.guarded_mkdir(held, self.backups / 'A')
            self.assertEqual(cm.exception.args[0], 'LOCK_NOT_HELD free ' + m.LOCK_NAME)
            held.close()
            with self.assertRaises(self.m.Refused) as cm:
                self.m.guarded_write(held, self.backups / 'A.x', b'x')
            self.assertEqual(cm.exception.args[0], 'LOCK_NOT_HELD closed ' + m.LOCK_NAME)
        self.assertFalse(self.files_written_by('A'))
        self.assertFalse((self.backups / 'A.x').exists())

    def test_23_work_write_before_operation_record_refused(self):
        self.provision_lock()
        with self.glock('A') as held:
            for fn in (lambda: self.m.guarded_mkdir(held, self.backups / 'A'),
                       lambda: self.m.guarded_write(held, self.backups / 'A.x', b'x'),
                       lambda: self.m.guarded_aux(held, self.aux / 'r', b'x')):
                with self.assertRaises(self.m.Refused) as cm:
                    fn()
                self.assertEqual(cm.exception.args[0], 'OPERATION_NOT_ACTIVE IDLE')
        self.assertEqual(sorted(x.name for x in self.backups.iterdir()), [m.LOCK_NAME])
        self.assertFalse((self.aux / 'r').exists())

    def test_24_crash_after_record_before_entry_state_blocks_next(self):
        self.provision_lock()
        a = self.spawn('A', '--crash', 'started')
        a.communicate(timeout=30)
        self.assertEqual(a.returncode, -9)
        self.assertFalse(self.files_written_by('A'))
        self.assertEqual(self.run_job('B'), (3, {'status': 'REFUSED', 'job': 'B',
                                                 'reason': 'PRIOR_OPERATION_INCOMPLETE operation STARTED'}))
        self.assertFalse(self.files_written_by('B'))

    def test_25_entry_directory_without_state_is_started_not_new(self):
        self.provision_lock()
        (self.backups / 'A').mkdir()
        self.assertEqual(self.run_job('B')[1]['reason'], 'STATE_MISSING A')
        self.assertFalse(self.files_written_by('B'))


@needs_fdinfo
class R1RetirementEvidence(RetirementBase):
    def test_26_missing_evidence_is_never_a_pass(self):
        src, record = self.make_entry(copy_roots=[], attest=False)
        dst = self.retire(src)
        ok, findings = self.verify(record, dst)
        self.assertFalse(ok)
        self.assertEqual(sorted(findings), ['COPY_INVENTORY_MISSING', 'RESTORE_NOT_VERIFIED', 'RETIREMENT_NOT_ATTESTED'])
        bad = {**record, 'controllers': [], 'copy_roots': [str(self.tmp / 'nope')]}
        self.attest_record(bad)
        ok, findings = self.verify(bad, dst, restore_dir=self.restore)
        self.assertEqual(findings, ['CONTROLLER_IDENTITY_MISSING', 'COPY_ROOT_UNREADABLE ' + str(self.tmp / 'nope')])


class FenceBase(RetirementBase):
    def setUp(self):
        super().setUp()
        box = self.tmp / 'retired-box'
        box.mkdir()
        os.chmod(box, 0o700)
        self.restore = box / 'restore'
        self.restore.mkdir()
        self.provision_lock()

    def fence_registry(self, lock='old-v3.command.lock', extra=None):
        self.set_registry({'retire-op': 'RETAINED_GLOBAL_LOCK', 'A': 'RETAINED_GLOBAL_LOCK',
                           'old-v3': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': lock}, **(extra or {})})
        if lock:
            (self.backups / lock).touch()


@needs_fdinfo
class R1Fence(FenceBase):
    def test_27_running_legacy_holder_makes_fence_refuse_before_move(self):
        src, record = self.make_entry()
        self.fence_registry()
        ready = self.aux / 'legacy.ready'
        leg = self.spawn('old-v3', '--mode', 'legacy', '--hold', '0.6', '--ready', str(ready))
        self.wait_ready(ready, leg)
        with self.assertRaises(self.m.Refused) as cm:
            with self.fence():
                self.fail('fence acquired while a legacy holder runs')
        self.assertEqual(cm.exception.args[0], 'LEGACY_LOCK_BUSY old-v3.command.lock')
        leg.communicate(timeout=30)
        self.assertTrue(src.is_dir())
        self.assertFalse((self.backups / m.OPERATION).exists())

    def test_28_fence_blocks_new_starts_and_retires_with_kept_lock(self):
        src, record = self.make_entry()
        self.fence_registry()
        kept = self.backups / 'old-v3.command.lock'
        before = os.lstat(kept)
        with self.fence() as fence:
            self.assertEqual(self.run_job('old-v3', '--mode', 'legacy')[1]['reason'], 'ATTEMPT_LOCK_BUSY old-v3')
            self.assertEqual(self.run_job('A')[1]['reason'], 'LOCK_BUSY')
            status, findings = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
        self.assertEqual((status, findings), ('RETIRED', []))
        self.assertFalse(os.path.lexists(src))
        self.assertEqual(self.op_status(), 'DONE')
        after = os.lstat(kept)
        self.assertEqual((before.st_ino, before.st_size, before.st_mode, before.st_mtime_ns),
                         (after.st_ino, after.st_size, after.st_mode, after.st_mtime_ns))

    def test_29_failed_verification_rolls_back_inside_fence(self):
        src, record = self.make_entry()
        self.fence_registry()
        shutil.copy2(src / 'controller' / 'controller.py', self.staging / 'copy.py')
        with self.fence() as fence:
            status, findings = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
            self.assertEqual(self.run_job('old-v3', '--mode', 'legacy')[1]['reason'], 'ATTEMPT_LOCK_BUSY old-v3')
        self.assertEqual((status, findings), ('ROLLED_BACK', ['KNOWN_COPY_REMAINS ' + str(self.staging / 'copy.py')]))
        self.assertEqual(self.m.diff(record['manifest'], self.m.manifest(self.m.Box(src), src)), [])
        self.assertEqual(self.op_status(), 'ROLLED_BACK')

    def test_30_unknown_lock_legacy_needs_owner_evidence_from_trust_anchor(self):
        """Review r5: start control / in-flight evidence for a lockless legacy entry comes from the owner trust anchor,
        bound to that entry and to the current registry; the caller passes nothing."""
        self.make_entry()
        self.fence_registry(lock=None)
        d = m.digest(self.registry['entries'])
        name = 'legacy-old-v3-%s.json' % d
        for body, code in ((None, 'START_CONTROL_UNPROVEN old-v3'),
                           ({'entry': 'old-v3', 'registry_sha256': d, 'start_control': True}, 'IN_FLIGHT_UNPROVEN old-v3'),
                           ({'entry': 'other', 'registry_sha256': d, 'start_control': True, 'in_flight_exited': True},
                            'START_CONTROL_UNPROVEN old-v3'),
                           ({'entry': 'old-v3', 'registry_sha256': 'f' * 64, 'start_control': True,
                             'in_flight_exited': True}, 'START_CONTROL_UNPROVEN old-v3')):
            with self.subTest(code=code, body=body):
                if body is not None:
                    self.attest(name, body)
                with self.assertRaises(self.m.Refused) as cm:
                    with self.fence():
                        self.fail('fence without owner evidence')
                self.assertEqual(cm.exception.args[0], code)
        (self.tmp / 'caller-evidence.json').write_text(json.dumps(
            {'entry': 'old-v3', 'registry_sha256': d, 'start_control': True, 'in_flight_exited': True}))  # ignored
        self.attest(name, {'entry': 'old-v3', 'registry_sha256': d, 'start_control': True, 'in_flight_exited': True})
        with self.fence():
            self.assertEqual(self.run_job('A')[1]['reason'], 'LOCK_BUSY')
        self.assertFalse((self.backups / m.OPERATION).exists())

    def test_31_crash_mid_retirement_blocks_everything_until_reviewed(self):
        src, record = self.make_entry()
        self.fence_registry()
        with self.fence() as fence:
            fence.lock.begin()  # interrupted right after the record
        with self.assertRaises(self.m.Refused) as cm:
            with self.fence():
                pass
        self.assertEqual(cm.exception.args[0], 'PRIOR_OPERATION_INCOMPLETE operation STARTED')
        self.assertTrue(src.is_dir())


class OutsideBase(Fixture):
    def setUp(self):
        super().setUp()
        self.outside = P(tempfile.mkdtemp(prefix='jp106-nofixture-')).resolve()
        self.victim = self.outside / 'victim'
        self.victim.write_text('{"status":"DONE"}')
        self.victim_before = (self.victim.read_bytes(), os.lstat(self.victim).st_mtime_ns)

    def tearDown(self):
        shutil.rmtree(self.outside, ignore_errors=True)
        super().tearDown()

    def assert_outside_untouched(self):
        self.assertEqual(sorted(x.name for x in self.outside.iterdir()), ['victim'])
        self.assertEqual((self.victim.read_bytes(), os.lstat(self.victim).st_mtime_ns), self.victim_before)


@needs_fdinfo
class R2DerivedPaths(OutsideBase):
    def test_32_state_or_entry_link_refused(self):
        self.provision_lock()
        (self.backups / 'A').mkdir()
        (self.backups / 'A' / 'state.json').symlink_to(self.victim)
        self.assertEqual(self.run_job('B')[1]['reason'], 'STATE_UNREADABLE A')
        shutil.rmtree(self.backups / 'A')
        (self.backups / 'A').symlink_to(self.outside)
        self.assertEqual(self.run_job('B')[1]['reason'], 'ENTRY_TYPE A')
        self.assertFalse(self.files_written_by('B'))
        self.assert_outside_untouched()

    def test_33_operation_record_link_refused(self):
        self.provision_lock()
        (self.backups / m.OPERATION).symlink_to(self.victim)
        self.assertEqual(self.run_job('A')[1]['reason'], 'OPERATION_RECORD_UNREADABLE')
        self.assertFalse(self.files_written_by('A'))
        self.assert_outside_untouched()

    def test_34_preexisting_temp_link_never_followed_or_removed(self):
        """Writes stage unnamed files (O_TMPFILE): a pre-existing link at an old temp-style name is neither written
        through nor removed; the job's own state is published normally."""
        self.provision_lock()
        (self.backups / 'A').mkdir()
        (self.backups / 'A' / 'state.json').write_text('{"status":"DONE"}')
        (self.backups / 'A' / '.state.json.tmp').symlink_to(self.victim)
        self.assertEqual(self.run_job('A'), (0, {'status': 'DONE', 'job': 'A'}))
        self.assertTrue((self.backups / 'A' / '.state.json.tmp').is_symlink())  # kept: never ours
        self.assertEqual(json.loads((self.backups / 'A' / 'state.json').read_text())['status'], 'DONE')
        self.assert_outside_untouched()

    def test_35_registry_names_and_legacy_lock_bounded(self):
        self.provision_lock()
        for entries, code in (({'A': 'RETAINED_GLOBAL_LOCK', '../x': 'KEPT_ARTIFACT'}, "REGISTRY_INVALID name '../x'"),
                              ({'A': 'RETAINED_GLOBAL_LOCK', 'L': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': '../x'}},
                               "REGISTRY_INVALID lock '../x'")):
            with self.subTest(code):
                self.set_registry(entries)
                self.assertEqual(self.run_job('A')[1]['reason'], code)
        for target, extra in ((self.victim, {}), (self.backups / 'inner', {'inner': 'KEPT_ARTIFACT'})):
            with self.subTest(str(target)):
                lock = self.backups / 'L.command.lock'
                if os.path.lexists(lock):
                    lock.unlink()
                if target.parent == self.backups:
                    target.write_text('')
                lock.symlink_to(target)
                self.set_registry({'retire-op': 'RETAINED_GLOBAL_LOCK', **extra,
                                   'L': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': 'L.command.lock'}})
                with self.assertRaises(self.m.Refused) as cm:
                    with self.fence():
                        self.fail('fence through a lock link')
                self.assertEqual(cm.exception.args[0], 'PATH_ESCAPES ' + str(lock))
        self.assertFalse((self.backups / m.OPERATION).exists())
        self.assert_outside_untouched()

    def test_36_attestation_only_from_trust_anchor_and_entry_inside_fixture(self):
        self.provision_lock()
        rows = self.registry['entries']
        for f in self.trust.iterdir():
            f.unlink()
        d = m.digest(rows)
        # A correct-looking attestation outside the trust anchor (even one the registry points at) is ignored.
        (self.tmp / 'forged.json').write_text(json.dumps({'entry_set_closed': True, 'registry_sha256': d}))
        (self.outside / 'forged.json').write_text(json.dumps({'entry_set_closed': True, 'registry_sha256': d}))
        self.registry_path.write_text(json.dumps({**self.registry, 'attestation': str(self.outside / 'forged.json')}))
        with self.assertRaises(self.m.Refused) as cm:
            with self.glock('A'):
                pass
        self.assertEqual(cm.exception.args[0], 'REGISTRY_INVALID')  # a registry cannot name its own attestation
        self.registry_path.write_text(json.dumps(self.registry))
        with self.assertRaises(self.m.Refused) as cm:
            with self.glock('A'):
                pass
        self.assertEqual(cm.exception.args[0], 'ENTRY_SET_NOT_ATTESTED')  # forged files outside the anchor ignored
        (self.outside / 'forged.json').unlink()
        att = self.attest_registry(rows)
        os.chmod(att, 0o666)  # writable by others: not a trust anchor
        with self.assertRaises(self.m.Refused) as cm:
            with self.glock('A'):
                pass
        self.assertEqual(cm.exception.args[0], 'TRUST_ANCHOR_UNTRUSTED ' + att.name)
        os.chmod(att, 0o644)
        with self.assertRaises(self.m.Refused) as cm:
            with self.m.GlobalDeployLock(self.backups, 'A', trusted_uid=os.getuid() + 1):
                pass
        self.assertEqual(cm.exception.args[0], 'TRUST_ANCHOR_UNTRUSTED ' + m.TRUST_DIR)
        shutil.rmtree(self.trust)
        self.trust.symlink_to(self.outside)
        with self.assertRaises(self.m.Refused) as cm:
            with self.glock('A'):
                pass
        self.assertEqual(cm.exception.args[0], 'TRUST_ANCHOR_TYPE ' + m.TRUST_DIR)
        self.trust.unlink()
        self.trust.mkdir()
        os.chmod(self.trust, 0o755)  # independent of the umask (Linux VM uses 002)
        self.attest_registry(rows)
        self.registry_path.write_text(json.dumps(self.registry))
        # The repo copy of the model is not inside the fixture: its running entry can never be a fixture caller.
        with self.assertRaises(m.Refused) as cm:
            with m.GlobalDeployLock(self.backups, 'A'):
                pass
        self.assertTrue(cm.exception.args[0].startswith('NOT_A_FIXTURE'))
        self.assert_outside_untouched()

    def test_44_harness_log_or_ready_link_refused(self):
        self.provision_lock()
        link = self.aux / 'log-link'
        link.symlink_to(self.victim)
        for mode in ('global', 'legacy'):
            with self.subTest(mode):
                p = subprocess.run(self.job_args('A', '--mode', mode, log=link), capture_output=True, text=True, timeout=30)
                self.assertEqual(p.returncode, 3, p.stderr)
                self.assertTrue(json.loads(p.stdout)['reason'].startswith('HARNESS_PATH'))
                self.assert_outside_untouched()
                if mode == 'global':
                    self.assertFalse(self.files_written_by('A'))
                    (self.backups / m.OPERATION).unlink()

    def test_47_legacy_lock_link_refused_before_open(self):
        """Review r3 blocker: the legacy path opens its derived lock through the same Box (no link follow)."""
        (self.backups / 'A.command.lock').symlink_to(self.victim)
        code, out = self.run_job('A', '--mode', 'legacy')
        self.assertEqual((code, out['reason']), (3, 'LEGACY_LOCK_PATH'))
        self.assertFalse(self.files_written_by('A'))
        self.assert_outside_untouched()
        with self.assertRaises(self.m.Refused) as cm:
            self.m.legacy_attempt_lock(self.backups, '../x')
        self.assertEqual(cm.exception.args[0], "PATH_NAME '../x'")


@needs_fdinfo
class R2Identity(Fixture):
    def test_37_attestation_bound_and_caller_is_the_running_entry(self):
        self.provision_lock()
        changed = json.loads(self.registry_path.read_text())
        changed['entries']['C'] = {'class': 'KEPT_ARTIFACT'}  # edited after the owner attested
        self.registry_path.write_text(json.dumps(changed))
        self.assertEqual(self.run_job('A')[1]['reason'], 'ENTRY_SET_NOT_ATTESTED')
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK'}, attest=False)
        self.attest_registry(self.registry['entries'], closed=False)
        self.assertEqual(self.run_job('A')[1]['reason'], 'ENTRY_SET_NOT_CLOSED')
        self.set_registry({'A': {'class': 'RETAINED_GLOBAL_LOCK', 'controller_sha256': '0' * 64}})
        self.assertEqual(self.run_job('A')[1]['reason'], 'CALLER_IDENTITY_MISMATCH A')
        self.set_registry({'A': {'class': 'RETAINED_GLOBAL_LOCK', 'controller_sha256': None}})
        self.assertEqual(self.run_job('A')[1]['reason'], 'CALLER_IDENTITY_MISSING A')
        # Same bytes at another path: identity is the running file, not its content alone.
        twin = self.install_entry(self.tmp / 'pkg2' / 'entry.py')
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK'})
        self.assertEqual(self.run_job('A', entry=twin)[1]['reason'], 'CALLER_ENTRY_MISMATCH A')
        os.chmod(self.entry, 0o644)  # registered entry no longer directly executable
        self.assertEqual(self.run_job('A')[1]['reason'], 'CALLER_ENTRY_UNUSABLE A')
        os.chmod(self.entry, 0o755)
        with self.assertRaises(self.m.Refused) as cm:
            with self.glock('A', entry=str(twin)):
                pass
        self.assertEqual(cm.exception.args[0], 'CALLER_NOT_RUNNING_ENTRY')
        self.assertFalse(self.files_written_by('A'))
        self.assertFalse((self.backups / m.OPERATION).exists())
        self.assertEqual(self.run_job('A')[0], 0)


class R2Ownership(Fixture):
    @unittest.skipUnless(FDINFO, 'descriptor-precise ownership needs /proc/self/fdinfo (Linux, the deploy target)')
    def test_38_lock_held_by_someone_else_is_not_ours(self):
        self.provision_lock()
        with self.glock('A') as held:
            held.begin()
            fcntl.flock(held.fd, fcntl.LOCK_UN)
            other = os.open(self.backups / m.LOCK_NAME, os.O_RDONLY)
            fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                for fn in (lambda: self.m.guarded_mkdir(held, self.backups / 'A'),
                           lambda: self.m.guarded_aux(held, self.log, b'x', append=True)):
                    with self.assertRaises(self.m.Refused) as cm:
                        fn()
                    self.assertEqual(cm.exception.args[0], 'LOCK_NOT_HELD other ' + m.LOCK_NAME)
            finally:
                os.close(other)
        self.assertFalse(self.files_written_by('A'))
        self.assertEqual(self.log.read_text(), '')

    @unittest.skipUnless(FDINFO, 'descriptor-precise ownership needs /proc/self/fdinfo (Linux, the deploy target)')
    def test_46_ownership_check_never_reacquires(self):
        """Review r3 major: the check must not take the lock back. Lost and free -> refused, and still free after."""
        self.provision_lock()
        with self.glock('A') as held:
            held.begin()
            fcntl.flock(held.fd, fcntl.LOCK_UN)
            for _ in range(3):
                with self.assertRaises(self.m.Refused):
                    held.check()
            self.assertNotIn('FLOCK', self.m._fdinfo(held.fd))
            probe = os.open(self.backups / m.LOCK_NAME, os.O_RDONLY)
            try:
                fcntl.flock(probe, fcntl.LOCK_EX | fcntl.LOCK_NB)  # free: nobody (not even A) re-took it
            finally:
                os.close(probe)

    @needs_fdinfo
    def test_39_record_first_and_last_and_no_write_after_finish(self):
        self.provision_lock()
        calls = []
        Box = self.m.Box
        orig = {k: getattr(Box, k) for k in ('write_new', 'append', 'create', 'mkdir', 'rename')}
        def rec(kind):
            def f(box, path, *a, **kw):
                calls.append((kind, P(path).name))
                return orig[kind](box, path, *a, **kw)
            return f
        import argparse
        try:
            for k in orig:
                setattr(Box, k, rec(k))
            self.m.job(argparse.Namespace(backups=str(self.backups), name='A',
                                          log=str(self.log), ready=str(self.aux / 'r'), mode='global', hold=0.0,
                                          crash=None))
        finally:
            for k, v in orig.items():
                setattr(Box, k, v)
        self.assertEqual(calls, [('append', m.HISTORY), ('write_new', m.OPERATION), ('append', 'events.jsonl'),
                                 ('mkdir', 'A'), ('write_new', 'state.json'), ('create', 'r'), ('write_new', 'state.json'),
                                 ('append', 'events.jsonl'), ('append', m.HISTORY), ('write_new', m.OPERATION)])
        self.assertEqual(self.op_status(), 'DONE')
        with self.glock('B') as held:
            held.begin()
            held.finish('DONE')
            for fn in (lambda: self.m.guarded_write(held, self.backups / 'B.x', b'x'),
                       lambda: self.m.guarded_mkdir(held, self.backups / 'B'),
                       lambda: self.m.guarded_aux(held, self.aux / 'r2', b'x'),
                       lambda: held.begin(), lambda: held.fail_closed([])):
                with self.assertRaises(self.m.Refused) as cm:
                    fn()
                self.assertIn(cm.exception.args[0], ('OPERATION_NOT_ACTIVE CLOSED', 'PHASE CLOSED'))
        self.assertFalse((self.aux / 'r2').exists())
        self.assertFalse(self.files_written_by('B'))
        self.assertEqual(self.op_status(), 'DONE')


@needs_fdinfo
class R2RetirementScan(RetirementBase):
    def test_40_archive_as_copy_root_and_identity_mismatch(self):
        src, record = self.make_entry(attest=False)
        dst = self.retire(src)
        for roots in ([dst], [dst / 'controller']):
            rec = {**record, 'copy_roots': [str(x) for x in roots]}
            self.attest_record(rec)
            ok, findings = self.verify(rec, dst)
            self.assertFalse(ok)
            self.assertIn('COPY_ROOT_IS_ARCHIVE ' + str(roots[0]), findings)
        rec = {**record, 'controllers': ['f' * 64]}
        self.attest_record(rec)
        self.assertEqual(self.verify(rec, dst, restore_dir=self.restore),
                         (False, ['CONTROLLER_IDENTITY_MISMATCH']))

    def test_48_copy_inventory_bound_to_attested_record(self):
        """Review r3 major: the scanned inventory is exactly the owner-attested one; a shortened list is unattested."""
        staging2 = self.tmp / 'deploy-staging-2'
        staging2.mkdir()
        src, record = self.make_entry(copy_roots=[self.staging, staging2])
        shutil.copy2(src / 'controller' / 'controller.py', staging2 / 'left.py')
        dst = self.retire(src)
        partial = {**record, 'copy_roots': [str(self.staging)]}  # the location holding the copy left out
        ok, findings = self.verify(partial, dst, restore_dir=self.restore)
        self.assertEqual((ok, findings), (False, ['RETIREMENT_NOT_ATTESTED']))
        ok, findings = self.verify(record, dst)
        self.assertIn('KNOWN_COPY_REMAINS ' + str(staging2 / 'left.py'), findings)
        incomplete = {**record, 'note': 'x'}
        self.attest_record(incomplete, complete=False)
        self.assertIn('RETIREMENT_ATTESTATION_INCOMPLETE', self.verify(incomplete, dst)[1])
        with self.assertRaises(TypeError):
            self.verify(record, dst, copy_roots=[self.staging])  # no caller-supplied inventory
        with self.assertRaises(self.m.Refused) as cm:
            self.m.verify_retirement(str(self.tmp), record, dst)  # a path is not a verified root
        self.assertEqual(cm.exception.args[0], 'VERIFY_NEEDS_VERIFIED_ROOT')


@needs_fdinfo
class R2RetireRollback(FenceBase):
    def setUp(self):
        super().setUp()
        self.fence_registry()
        self.a_entry = self.entry

    def retire_with(self, fault):
        src, record = self.make_entry()
        with self.fence() as fence:
            out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore, fault=fault)
        return src, record, out

    def test_41_verification_error_still_rolls_back(self):
        def boom(*a, **kw):
            raise OSError('fixture fault')
        src, record, out = self.retire_with({'verify': boom})
        self.assertEqual(out, ('ROLLED_BACK', ['VERIFY_ERROR OSError']))
        self.assertEqual(self.m.diff(record['manifest'], self.m.manifest(self.m.Box(src), src)), [])
        self.assertEqual(self.op_status(), 'ROLLED_BACK')

    def test_69_failed_retirement_leaves_nothing_named(self):
        """Review r11: the restore proof writes unnamed files only, so a failed retirement has nothing to delete; the
        rollback only proves the restore directory is exactly as before. A change there is kept and reported."""
        (self.restore / 'owner-file').write_text('pre-existing, never touched')
        src, record = self.make_entry()
        shutil.copy2(src / 'controller' / 'controller.py', self.staging / 'left.py')  # makes verification fail
        with self.fence() as fence:
            out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
        self.assertEqual(out, ('ROLLED_BACK', ['KNOWN_COPY_REMAINS ' + str(self.staging / 'left.py')]))
        self.assertEqual(sorted(x.name for x in self.restore.iterdir()), ['owner-file'])
        self.assertTrue(src.is_dir())
        (self.staging / 'left.py').unlink()

        def leave(path):  # fault: something appears in the restore directory during the operation
            (self.restore / 'stray').write_text('x')
        with self.fence() as fence:
            out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore,
                                            fault={'verify': lambda *a, **kw: (False, ['FIXTURE_FAIL']),
                                                   'after_rollback': leave})
        self.assertEqual(out, ('ROLLBACK_FAILED', ['FIXTURE_FAIL', 'ROLLBACK_RESTORE_LEFT ' + str(self.restore)]))
        self.assertEqual(sorted(x.name for x in self.restore.iterdir()), ['owner-file', 'stray'])  # kept
        self.owner_review()
        os.chmod(self.tmp / 'retired-box', 0o755)  # open container: no restore proof is attempted
        with self.fence() as fence:
            out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
        self.assertEqual(out[0], 'ROLLED_BACK')
        self.assertIn('RESTORE_SKIPPED_CONTAINER_UNPROTECTED', out[1])
        os.chmod(self.tmp / 'retired-box', 0o700)
        with self.fence() as fence:  # normal retirement with pre-existing owner content: untouched
            self.assertEqual(self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore),
                             ('RETIRED', []))
        self.assertEqual(sorted(x.name for x in self.restore.iterdir()), ['owner-file', 'stray'])

    def test_71_receipt_or_completion_failure_rolls_back_this_operation(self):
        """Review r9 major: a failure while writing the receipt or the fence completion goes through the same rollback;
        the restore copy and the receipt THIS operation wrote are removed, nothing else."""
        for hook in ('receipt', 'completion'):
            with self.subTest(hook):
                src, record = self.make_entry()

                def boom():
                    raise OSError('fixture fault: ' + hook)
                with self.fence() as fence:
                    out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore,
                                                    fault={hook: boom})
                self.assertEqual(out, ('ROLLED_BACK', ['COMPLETION_ERROR OSError']))
                self.assertTrue(src.is_dir())
                self.assertEqual(sorted(x.name for x in self.restore.iterdir()), [])
                self.assertFalse((self.backups / (m.RECEIPT % 'old-v3')).exists())
                hist = [json.loads(x) for x in (self.backups / m.HISTORY).read_text().splitlines()]
                self.assertEqual(hist[-1]['status'], 'ROLLED_BACK')
                self.assertFalse(any('fence_evidence' in x for x in hist))  # no completion was ever recorded
                shutil.rmtree(src)

    def test_72_foreign_content_in_restore_dir_is_never_touched(self):
        src, record = self.make_entry()

        def foreign(restore):  # appears before verification (fixture fault)
            (restore / 'restored').mkdir()
            (restore / 'restored' / 'owner-file').write_text('not ours')
        with self.fence() as fence:
            out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore,
                                            fault={'before_verify': foreign})
        self.assertEqual(out, ('RETIRED', []))  # the proof uses unnamed files; foreign content is irrelevant to it
        self.assertEqual((self.restore / 'restored' / 'owner-file').read_text(), 'not ours')
        self.assertFalse(any(hasattr(self.m.Box, n) for n in ('unlink', 'rmtree', 'copytree')))

    def test_73_history_failure_leaves_no_visible_done(self):
        """Review r9 major: history is appended before the current state; if it fails, no DONE becomes visible."""
        with self.glock('A') as held:
            held.begin()
            orig = self.m.Box.append

            def failing(box, path, raw, **kw):
                if P(path).name == m.HISTORY:
                    raise OSError('fixture fault: history')
                return orig(box, path, raw, **kw)
            self.m.Box.append = failing
            try:
                with self.assertRaises(OSError):
                    held.finish('DONE')
            finally:
                self.m.Box.append = orig
        self.assertEqual(self.op_status(), 'STARTED')
        self.assertNotIn('"DONE"', (self.backups / m.HISTORY).read_text())
        self.assertEqual(self.run_job('A')[1]['reason'], 'PRIOR_OPERATION_INCOMPLETE operation STARTED')
        with self.assertRaises(TypeError):
            held.finish('DONE', kind='retire')  # an ordinary holder cannot set completion fields

    def test_42_rollback_mismatch_is_not_terminal(self):
        def tamper(path):
            (path / 'state.json').write_text('{"status":"CHANGED"}')
        src, record, out = self.retire_with({'verify': lambda *a, **kw: (False, ['FIXTURE_FAIL']), 'after_rollback': tamper})
        self.assertEqual(out, ('ROLLBACK_FAILED', ['FIXTURE_FAIL', 'ROLLBACK_MISMATCH state.json sha256',
                                                   'ROLLBACK_ORIGINAL_CHANGED state.json']))
        self.assertEqual(self.op_status(), 'ROLLBACK_FAILED')
        self.assertEqual(self.run_job('A', entry=self.a_entry)[1]['reason'],
                         'PRIOR_OPERATION_INCOMPLETE operation ROLLBACK_FAILED')
        with self.assertRaises(self.m.Refused):
            with self.fence():
                pass


@needs_fdinfo
class R2SwitchAndRollback(FenceBase):
    def setUp(self):
        super().setUp()
        self.a_entry = self.install_entry(self.tmp / 'pkg' / 'A' / 'entry.py')
        self.fence_registry(extra={'A': {'class': 'RETAINED_GLOBAL_LOCK', 'entry_path': str(self.a_entry)},
                                   'B': 'RETAINED_GLOBAL_LOCK'})
        self.old_raw = self.a_entry.read_bytes()
        # Review r6: a switch needs the retirement success receipt, so these fixtures really retire old-v3 first.
        src, record = self.make_entry()
        with self.fence() as fence:
            self.assertEqual(self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore),
                             ('RETIRED', []))

    def next_registry(self, raw, attest=True, tweak=None):
        nxt = json.loads(json.dumps(self.registry))
        nxt['entries']['A']['controller_sha256'] = self.m.hashlib.sha256(raw).hexdigest()
        if tweak:
            tweak(nxt)
        if attest:
            self.attest_registry(nxt['entries'])
        return nxt

    def test_43_switch_then_same_entry_runs_normally(self):
        """Review r3 major: switch-over inside the fence keeps the entry's mode, stores the owner-attested next registry
        and proves the SAME entry usable under it; afterwards that entry runs the normal job flow."""
        new_raw = self.old_raw + b'\n# switched v2\n'
        nxt = self.next_registry(new_raw)
        with self.fence() as fence:
            self.assertEqual(self.run_job('old-v3', '--mode', 'legacy')[1]['reason'], 'ATTEMPT_LOCK_BUSY old-v3')
            self.assertEqual(self.run_job('A', entry=self.a_entry)[1]['reason'], 'LOCK_BUSY')
            out = self.m.switch_under_fence(fence, 'A', new_raw, nxt)
        self.assertEqual(out, ('SWITCHED', []))
        self.assertEqual(self.op_status(), 'DONE')
        self.assertEqual((self.a_entry.read_bytes(), stat.S_IMODE(os.lstat(self.a_entry).st_mode)), (new_raw, 0o755))
        self.assertEqual(json.loads(self.registry_path.read_text()), nxt)
        # Review r4: no test-side rewrite or re-attestation between the switch and the next job. The registry the switch
        # handed over is used as is by the same entry's normal start.
        handed = (self.registry_path.read_bytes(), sorted(x.name for x in self.trust.iterdir()))
        self.assertEqual(self.run_job('A', entry=self.a_entry), (0, {'status': 'DONE', 'job': 'A'}))
        self.assertEqual((self.registry_path.read_bytes(), sorted(x.name for x in self.trust.iterdir())), handed)
        self.assertEqual(self.run_job('B', entry=self.a_entry)[1]['reason'], 'CALLER_ENTRY_MISMATCH B')
        self.assertEqual(self.run_job('B')[0], 0)  # B, unchanged, starts normally under the handed-over registry too

    def test_49_switch_refusals_before_any_write(self):
        new_raw = self.old_raw + b'\n# v2\n'
        with self.fence() as fence:
            with self.assertRaises(self.m.Refused) as cm:
                self.m.switch_under_fence(fence, 'A', new_raw, self.next_registry(new_raw, attest=False))
            self.assertEqual(cm.exception.args[0], 'ENTRY_SET_NOT_ATTESTED')
        cases = [
            (self.next_registry(b'other bytes'), 'SWITCH_REGISTRY_MISMATCH'),
            (self.next_registry(new_raw, tweak=lambda n: n['entries']['B'].update(controller_sha256='a' * 64)), 'SWITCH_SCOPE'),
            (self.next_registry(new_raw, tweak=lambda n: n.update(extra='x')), 'REGISTRY_INVALID'),
        ]
        with self.fence() as fence:
            for nxt, code in cases:
                with self.subTest(code):
                    with self.assertRaises(self.m.Refused) as cm:
                        self.m.switch_under_fence(fence, 'A', new_raw, nxt)
                    self.assertEqual(cm.exception.args[0], code)
            # The current registry changed under the fence (another attested version): the switch refuses.
            drift = json.loads(json.dumps(self.registry))
            drift['entries']['C'] = {'class': 'KEPT_ARTIFACT'}
            self.attest_registry(drift['entries'])
            saved = self.registry_path.read_bytes()
            self.registry_path.write_text(json.dumps(drift))
            with self.assertRaises(self.m.Refused) as cm:
                self.m.switch_under_fence(fence, 'A', new_raw, self.next_registry(new_raw))
            self.assertEqual(cm.exception.args[0], 'REGISTRY_DRIFT')
            self.registry_path.write_bytes(saved)
            self.a_entry.write_bytes(self.old_raw + b'#drift')
            with self.assertRaises(self.m.Refused) as cm:
                self.m.switch_under_fence(fence, 'A', new_raw, self.next_registry(new_raw))
            self.assertEqual(cm.exception.args[0], 'PRE_SWITCH_DRIFT')
        self.assertEqual(self.op_status(), 'DONE')  # still the retirement's record: no switch operation began

    def test_68_switch_reverifies_the_retirement_now(self):
        """Review r7 major: the receipt is not taken on trust; archive content and container protection are re-checked
        at switch time on the same root."""
        new_raw = self.old_raw + b'\n# v2\n'
        nxt = self.next_registry(new_raw)
        state = self.tmp / 'retired-box' / 'old-v3' / 'state.json'
        original = state.read_bytes()
        state.write_bytes(b'{"status":"CHANGED"}')
        with self.fence() as fence:
            with self.assertRaises(self.m.Refused) as cm:
                self.m.switch_under_fence(fence, 'A', new_raw, nxt)
        self.assertEqual(cm.exception.args[0], 'SWITCH_RETIREMENT_UNPROVEN old-v3 now: ARCHIVE_MISMATCH state.json sha256')
        state.write_bytes(original)
        os.chmod(self.tmp / 'retired-box', 0o755)
        with self.fence() as fence:
            with self.assertRaises(self.m.Refused) as cm:
                self.m.switch_under_fence(fence, 'A', new_raw, nxt)
        self.assertEqual(cm.exception.args[0], 'SWITCH_RETIREMENT_UNPROVEN old-v3 now: CONTAINER_ACCESSIBLE mode=755 uid=%d'
                         ' | RESTORE_SKIPPED_CONTAINER_UNPROTECTED' % os.getuid())
        os.chmod(self.tmp / 'retired-box', 0o700)
        self.assertEqual(self.op_status(), 'DONE')  # still the retirement's record: no switch began
        with self.fence() as fence:
            self.assertEqual(self.m.switch_under_fence(fence, 'A', new_raw, nxt), ('SWITCHED', []))

    def test_70_receipt_must_match_the_completion_of_that_operation(self):
        """Review r8 major: the switch reads the receipt's operation_id and requires the history's STARTED ... DONE
        lines of that fenced retirement, naming this receipt with this exact SHA."""
        new_raw = self.old_raw + b'\n# v2\n'
        nxt = self.next_registry(new_raw)
        self.assertEqual(self.run_job('B')[0], 0)  # a later operation: the retirement lines are history, not current
        receipt, history = self.backups / (m.RECEIPT % 'old-v3'), self.backups / m.HISTORY
        r_raw, h_raw = receipt.read_bytes(), history.read_bytes()
        lines = [json.loads(x) for x in h_raw.decode().splitlines()]
        done = [x for x in lines if x.get('completion', {}).get('kind') == 'retire']
        self.assertEqual(len(done), 1)
        self.assertEqual((done[0]['status'], done[0]['fence_evidence']['by'], done[0]['completion']['receipt_sha256']),
                         ('DONE', 'Fence', self.m.hashlib.sha256(r_raw).hexdigest()))
        self.assertEqual(json.loads(r_raw)['operation_id'], done[0]['operation_id'])

        def refusal():
            with self.fence() as fence:
                with self.assertRaises(self.m.Refused) as cm:
                    self.m.switch_under_fence(fence, 'A', new_raw, nxt)
            return cm.exception.args[0]
        without_done = b''.join(l + b'\n' for l in h_raw.splitlines() if b'"kind": "retire"' not in l)
        cases = (
            ('history without the completion', None, without_done),
            ('receipt re-written (same content, other bytes)', json.dumps(json.loads(r_raw), indent=1).encode(), None),
            ('receipt of another operation',
             json.dumps({**json.loads(r_raw), 'operation_id': 'f' * 16}, sort_keys=True).encode(), None))
        for label, r_new, h_new in cases:
            with self.subTest(label):
                if r_new is not None:
                    receipt.write_bytes(r_new)
                if h_new is not None:
                    history.write_bytes(h_new)
                self.assertEqual(refusal(), 'SWITCH_RETIREMENT_UNPROVEN old-v3 no completion')
                receipt.write_bytes(r_raw)
                history.write_bytes(h_raw)
        with self.fence() as fence:
            self.assertEqual(self.m.switch_under_fence(fence, 'A', new_raw, nxt), ('SWITCHED', []))

    def test_74_completion_must_carry_the_fence_own_evidence(self):
        """Review r9 major: the DONE line must carry evidence produced by the Fence that held the locks (names and
        inodes of the global and every known legacy lock, same root); plain DONE fields do not count."""
        new_raw = self.old_raw + b'\n# v2\n'
        nxt = self.next_registry(new_raw)
        self.assertEqual(self.run_job('B')[0], 0)  # a later operation: the retirement lines are history, not current
        history = self.backups / m.HISTORY
        h_raw = history.read_bytes()
        lines = [json.loads(x) for x in h_raw.decode().splitlines()]
        idx = next(i for i, x in enumerate(lines) if 'fence_evidence' in x)
        ev = lines[idx]['fence_evidence']
        self.assertEqual(ev['by'], 'Fence')
        self.assertEqual(sorted(n for n, _ in ev['locks']), sorted([m.LOCK_NAME, 'old-v3.command.lock']))

        def with_line(line):
            out = list(lines)
            out[idx] = line
            history.write_text(''.join(json.dumps(x, sort_keys=True) + '\n' for x in out))
            with self.fence() as fence:
                with self.assertRaises(self.m.Refused) as cm:
                    self.m.switch_under_fence(fence, 'A', new_raw, nxt)
            history.write_bytes(h_raw)
            return cm.exception.args[0]
        plain = {k: v for k, v in lines[idx].items() if k != 'fence_evidence'}
        self.assertEqual(with_line({**plain, 'fenced': True}),
                         'SWITCH_RETIREMENT_UNPROVEN old-v3 no completion')
        bad_inode = {**ev, 'locks': [[n, i + 1] for n, i in ev['locks']]}
        self.assertEqual(with_line({**lines[idx], 'fence_evidence': bad_inode}),
                         'SWITCH_RETIREMENT_UNPROVEN old-v3 fence evidence')
        missing_lock = {**ev, 'locks': [[n, i] for n, i in ev['locks'] if n == m.LOCK_NAME]}
        self.assertEqual(with_line({**lines[idx], 'fence_evidence': missing_lock}),
                         'SWITCH_RETIREMENT_UNPROVEN old-v3 fence evidence')
        with self.fence() as fence:
            self.assertEqual(self.m.switch_under_fence(fence, 'A', new_raw, nxt), ('SWITCHED', []))

    def test_50_switch_and_rollback_require_usable_entry(self):
        """A replaced entry that loses its execute mode is not SWITCHED; a rollback that cannot restore bytes, mode and
        registry is not ROLLED_BACK."""
        new_raw = self.old_raw + b'\n# v2\n'
        with self.fence() as fence:
            out = self.m.switch_under_fence(fence, 'A', new_raw, self.next_registry(new_raw),
                                            fault={'after_write': lambda t: os.chmod(t, 0o644)})
        self.assertEqual(out, ('ROLLED_BACK', ['SWITCH_VERIFY_FAILED CALLER_ENTRY_UNUSABLE A']))
        self.assertEqual((self.a_entry.read_bytes(), stat.S_IMODE(os.lstat(self.a_entry).st_mode)), (self.old_raw, 0o755))
        self.assertEqual(json.loads(self.registry_path.read_text()), self.registry)
        with self.fence() as fence:
            out = self.m.switch_under_fence(fence, 'A', new_raw, self.next_registry(new_raw),
                                            fault={'after_write': lambda t: os.chmod(t, 0o644),
                                                   'after_rollback': lambda t: os.chmod(t, 0o600)})
        self.assertEqual(out, ('ROLLBACK_FAILED', ['SWITCH_VERIFY_FAILED CALLER_ENTRY_UNUSABLE A', 'ROLLBACK_MODE_MISMATCH']))
        self.assertEqual(self.op_status(), 'ROLLBACK_FAILED')
        self.assertEqual(self.run_job('A', entry=self.a_entry)[1]['reason'], 'CALLER_ENTRY_UNUSABLE A')


class R4BoxBoundary(OutsideBase):
    """Review r4 blocker: the Box seals walks that start at a link and content opens of hardlinked inodes."""
    def test_51_walk_start_link_and_hardlinks_refused(self):
        box = self.m.Box(self.tmp)
        (self.outside / 'sub').mkdir()
        (self.outside / 'sub' / 'f').write_text('outside')
        (self.tmp / 'walk-link').symlink_to(self.outside / 'sub')
        errors = []
        self.assertEqual(list(box.walk(self.tmp / 'walk-link', errors=errors)), [])
        self.assertEqual(len(errors), 1)
        with self.assertRaises(self.m.Refused) as cm:
            self.m.manifest(box, self.tmp / 'walk-link')
        self.assertEqual(cm.exception.args[0], 'MANIFEST_INCOMPLETE')
        (self.outside / 'sub' / 'f').unlink()
        (self.outside / 'sub').rmdir()
        hard = self.tmp / 'hard'
        os.link(self.victim, hard)  # same inode inside and outside the fixture
        for fn, code in ((lambda: box.read(hard), 'READ_REFUSED LINKED'),
                         (lambda: box.append(hard, b'x'), 'HARNESS_PATH hard LINKED'),
                         (lambda: box.open_lock(hard), 'LOCK_UNAVAILABLE LINKED')):
            with self.assertRaises(self.m.Refused) as cm:
                fn()
            self.assertEqual(cm.exception.args[0], code)
        hard.unlink()
        self.assert_outside_untouched()

    @needs_fdinfo
    def test_52_job_log_hardlinked_outside_refused(self):
        self.provision_lock()
        hard = self.aux / 'log-hard'
        os.link(self.victim, hard)
        for mode in ('global', 'legacy'):
            with self.subTest(mode):
                p = subprocess.run(self.job_args('A', '--mode', mode, log=hard), capture_output=True, text=True, timeout=30)
                self.assertEqual(json.loads(p.stdout)['reason'], 'HARNESS_PATH log-hard LINKED')
                if mode == 'global':
                    (self.backups / m.OPERATION).unlink()
        hard.unlink()
        self.assert_outside_untouched()


class R4Ownership(Fixture):
    """Review r4 major: ownership that cannot be proven is refused (runs on every platform)."""
    def test_53_unproven_ownership_refused_and_lock_released(self):
        self.provision_lock()
        saved = self.m._fdinfo
        self.m._fdinfo = lambda fd: None  # fault: fdinfo unreadable
        try:
            with self.assertRaises(self.m.Refused) as cm:
                with self.glock('A'):
                    self.fail('holder accepted without ownership proof')
            self.assertEqual(cm.exception.args[0], 'LOCK_OWNERSHIP_UNPROVEN ' + m.LOCK_NAME)
        finally:
            self.m._fdinfo = saved
        self.assertFalse((self.backups / m.OPERATION).exists())
        fd = os.open(self.backups / m.LOCK_NAME, os.O_RDONLY)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)  # released: the refused holder kept nothing
        finally:
            os.close(fd)

    @needs_fdinfo
    def test_54_registry_is_read_under_the_lock(self):
        """Review r4 major: no caller-held registry; the current one is read when the lock is taken."""
        self.provision_lock()
        lock = self.glock('A')  # constructed before the registry changes
        newer = self.rows({'A': 'RETAINED_GLOBAL_LOCK', 'B': 'RETAINED_GLOBAL_LOCK', 'K': 'KEPT_ARTIFACT'})
        self.attest_registry(newer)
        self.registry_path.write_text(json.dumps({'entries': newer}))
        with lock as held:
            self.assertEqual(held.registry, {'entries': newer})
        self.registry_path.write_text(json.dumps({'entries': {**newer, 'X': {'class': 'KEPT_ARTIFACT'}}}))  # unattested
        with self.assertRaises(self.m.Refused) as cm:
            with self.glock('A'):
                pass
        self.assertEqual(cm.exception.args[0], 'ENTRY_SET_NOT_ATTESTED')
        self.assertFalse((self.backups / m.OPERATION).exists())


@needs_fdinfo
class R4CopyScan(RetirementBase):
    """Review r4 major: links, packaged files and unlistable subtrees keep the retirement unverified."""
    def test_55_links_packages_and_unlistable_subtrees_unverified(self):
        src, record = self.make_entry(attest=False)
        (self.staging / 'link').symlink_to(self.tmp / 'nowhere')
        (self.staging / 'bundle.tar.gz').write_bytes(b'\x1f\x8b\x08 fixture bundle')
        (self.tmp / 'real-dir').mkdir()
        (self.tmp / 'root-link').symlink_to(self.tmp / 'real-dir')
        rec = {**record, 'copy_roots': [str(self.staging), str(self.tmp / 'root-link')]}
        self.attest_record(rec)
        dst = self.retire(src)
        ok, findings = self.verify(rec, dst, restore_dir=self.restore)
        self.assertFalse(ok)
        self.assertEqual(sorted(findings), sorted([
            'COPY_SCAN_LINK_UNVERIFIED ' + str(self.staging / 'link'),
            'COPY_SCAN_UNVERIFIED ' + str(self.staging / 'bundle.tar.gz'),
            'COPY_ROOT_UNREADABLE ' + str(self.tmp / 'root-link')]))

    @unittest.skipIf(os.geteuid() == 0, 'root ignores directory modes')
    def test_56_unlistable_subtree_is_not_an_empty_one(self):
        src, record = self.make_entry()
        locked = self.staging / 'locked'
        locked.mkdir()
        os.chmod(locked, 0)
        try:
            dst = self.retire(src)
            ok, findings = self.verify(record, dst, restore_dir=self.restore)
            self.assertEqual((ok, findings), (False, ['COPY_SCAN_UNREADABLE ' + str(locked)]))
            sub = dst / 'controller'
            os.chmod(sub, 0)
            ok, findings = self.verify(record, dst)
            self.assertIn('ARCHIVE_UNLISTABLE ' + str(sub), findings)
            os.chmod(sub, 0o755)
        finally:
            os.chmod(locked, 0o755)


class R5DescriptorBox(OutsideBase):
    """Review r5 blocker, root cause: Box acts through descriptors opened from the verified root, one component at a
    time without following links, so a path check can no longer go stale before the operation."""
    def test_57_intermediate_link_never_followed_by_any_operation(self):
        (self.tmp / 'dirlink').symlink_to(self.outside)
        box = self.m.Box(self.tmp)
        via = self.tmp / 'dirlink' / 'victim'
        for fn in (lambda: box.read(via), lambda: box.append(via, b'x'), lambda: box.create(self.tmp / 'dirlink' / 'n', b'x'),
                   lambda: box.write_new(via, b'x'), lambda: box.mkdir(self.tmp / 'dirlink' / 'd'),
                   lambda: box.rename(via, self.tmp / 'moved'), lambda: box.listdir(self.tmp / 'dirlink'),
                   lambda: box.chmod(self.tmp / 'dirlink', 0o777), lambda: box.lstat(via),
                   lambda: box.open_lock(via)):
            with self.assertRaises((self.m.Refused, OSError)):
                fn()
        errors = []
        self.assertEqual(list(box.walk(self.tmp / 'dirlink', errors=errors)), [])
        self.assertTrue(errors)
        self.assertTrue(box.lexists(via), 'unreachable through a link counts as present (stricter outcome)')
        self.assert_outside_untouched()

    def test_58_chmod_only_directories_through_their_descriptor(self):
        box = self.m.Box(self.tmp)
        hard = self.tmp / 'hard'
        os.link(self.victim, hard)
        before = os.lstat(self.victim).st_mode
        with self.assertRaises(self.m.Refused) as cm:
            box.chmod(hard, 0o777)
        self.assertEqual(cm.exception.args[0], 'CHMOD_NOT_A_DIRECTORY ' + str(hard))
        self.assertEqual(os.lstat(self.victim).st_mode, before)
        (self.tmp / 'd').mkdir()
        box.chmod(self.tmp / 'd', 0o700)
        self.assertEqual(stat.S_IMODE(os.lstat(self.tmp / 'd').st_mode), 0o700)
        hard.unlink()
        self.assert_outside_untouched()

    def test_59_nested_fixture_and_second_backups_refused(self):
        inner = self.tmp / 'inner'
        inner.mkdir()
        (inner / m.FIXTURE_MARKER).write_text('nested\n')
        with self.assertRaises(self.m.Refused) as cm:
            self.m.Box(inner)
        self.assertEqual(cm.exception.args[0], 'NESTED_FIXTURE ' + str(inner))
        other = self.tmp / 'other-backups'
        other.mkdir()
        with self.assertRaises(self.m.Refused) as cm:
            self.m.GlobalDeployLock(other, 'A')
        self.assertEqual(cm.exception.args[0], 'BACKUPS_NOT_CANONICAL ' + str(other))
        p = subprocess.run([sys.executable, str(self.entry), 'job', '--backups', str(other), '--name', 'A',
                            '--log', str(self.log)], capture_output=True, text=True, timeout=30)
        self.assertEqual(json.loads(p.stdout)['reason'], 'BACKUPS_NOT_CANONICAL ' + str(other))
        self.assertEqual(sorted(x.name for x in other.iterdir()), [])


@needs_fdinfo
class R5Containers(RetirementBase):
    """Review r5 major: anything the SHA scan cannot prove it inspected stays unverified (zip anywhere, binaries)."""
    def test_60_only_owner_listed_files_are_cleared(self):
        """Review r6: no format guessing. A non-controller file is cleared only by the owner's attested copy_files entry
        with the same SHA; any other file stays unverified whatever it looks like (zipapp, binary, UTF-8 archive)."""
        import zipfile, io
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as z:
            z.writestr('__main__.py', 'print("legacy controller")\n')
        (self.staging / 'tool.pyz').write_bytes(b'#!/usr/bin/env python3\n' + buf.getvalue())
        (self.staging / 'blob.bin').write_bytes(b'abc\x00def')
        (self.staging / 'archive.shar').write_text('#!/bin/sh\n# self-extracting text archive, valid UTF-8\n')
        notes, changed = self.staging / 'notes.txt', self.staging / 'changed.txt'
        notes.write_text('inspected and listed by the owner\n')
        changed.write_text('listed, then changed\n')
        src, record = self.make_entry(attest=False)
        h = lambda f: self.m.hashlib.sha256(f.read_bytes()).hexdigest()
        record['copy_files'] = {str(notes): h(notes), str(changed): h(changed)}
        self.attest_record(record)
        changed.write_text('listed, then changed - drift\n')
        dst = self.retire(src)
        ok, findings = self.verify(record, dst, restore_dir=self.restore)
        self.assertFalse(ok)
        self.assertEqual(sorted(findings), sorted(
            ['COPY_SCAN_UNVERIFIED ' + str(self.staging / n) for n in ('tool.pyz', 'blob.bin', 'archive.shar')]
            + ['COPY_SCAN_DRIFT ' + str(changed)]))
        for n in ('tool.pyz', 'blob.bin', 'archive.shar', 'changed.txt'):
            (self.staging / n).unlink()
        (self.tmp / 'retired' / 'restore2').mkdir()
        self.assertEqual(self.verify(record, dst, restore_dir=self.tmp / 'retired' / 'restore2'), (True, []))  # listed file cleared


@needs_fdinfo
class R5SameFixtureHandover(FenceBase):
    """Review r5 major: one fixture, end to end - retire the legacy entry, switch, and the next normal job of the same
    entry takes over with the handed-over registry and the original start rules. Nothing is rewritten in between."""
    def snapshot(self):
        return {'registry_sha256': m.digest(json.loads(self.registry_path.read_text())['entries']),
                'trust': sorted(x.name for x in self.trust.iterdir()),
                'operation': self.op_status() if (self.backups / m.OPERATION).exists() else None,
                'backups': sorted(x.name for x in self.backups.iterdir())}

    def test_61_retire_then_switch_then_next_job(self):
        a_entry = self.install_entry(self.tmp / 'pkg' / 'A' / 'entry.py')
        self.fence_registry(extra={'A': {'class': 'RETAINED_GLOBAL_LOCK', 'entry_path': str(a_entry)},
                                   'B': 'RETAINED_GLOBAL_LOCK'})
        src, record = self.make_entry()
        trail = [('start', self.snapshot())]
        # The plain job of A cannot start while the legacy entry is in place, and the switch is refused too.
        self.assertEqual(self.run_job('A', entry=a_entry)[1]['reason'], 'LEGACY_ENTRY_PRESENT old-v3')
        new_raw = a_entry.read_bytes() + b'\n# switched v2\n'
        nxt = json.loads(json.dumps(self.registry))
        nxt['entries']['A']['controller_sha256'] = self.m.hashlib.sha256(new_raw).hexdigest()
        self.attest_registry(nxt['entries'])  # owner pre-attests the post-switch registry (only test-side write)
        with self.fence() as fence:
            with self.assertRaises(self.m.Refused) as cm:
                self.m.switch_under_fence(fence, 'A', new_raw, nxt)
            self.assertEqual(cm.exception.args[0], 'SWITCH_LEGACY_PRESENT old-v3')
        self.assertFalse((self.backups / m.OPERATION).exists())
        trail.append(('switch refused while legacy present', self.snapshot()))
        # 1. retire
        with self.fence() as fence:
            out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
        self.assertEqual(out, ('RETIRED', []))
        trail.append(('retired', self.snapshot()))
        # 2. switch (new fence: reads the current registry under the lock)
        with self.fence() as fence:
            out = self.m.switch_under_fence(fence, 'A', new_raw, nxt)
        self.assertEqual(out, ('SWITCHED', []))
        after_switch = self.snapshot()
        trail.append(('switched', after_switch))
        # 3. next normal job of the same entry, nothing rewritten in between
        job = self.run_job('A', entry=a_entry)
        self.assertEqual(job, (0, {'status': 'DONE', 'job': 'A'}))
        final = self.snapshot()
        trail.append(('next job A', final, job))
        self.assertEqual((final['registry_sha256'], final['trust']), (after_switch['registry_sha256'], after_switch['trust']))
        self.assertEqual(final['registry_sha256'], m.digest(nxt['entries']))
        self.assertEqual(self.run_job('B')[0], 0)
        trail.append(('next job B', self.snapshot()))
        out_path = os.environ.get('JP106_HANDOVER_EVIDENCE')
        if out_path:
            with open(out_path, 'w') as f:
                json.dump([list(t) for t in trail], f, indent=1, default=str)


@needs_fdinfo
class R6ReceiptsAndControlFiles(FenceBase):
    """Review r6: a switch needs the retirement success receipt of the same root, registry and entry; work and
    auxiliary writes can never reach control files."""
    def setUp(self):
        super().setUp()
        self.a_entry = self.install_entry(self.tmp / 'pkg' / 'A' / 'entry.py')
        self.fence_registry(extra={'A': {'class': 'RETAINED_GLOBAL_LOCK', 'entry_path': str(self.a_entry)},
                                   'B': 'RETAINED_GLOBAL_LOCK'})
        self.new_raw = self.a_entry.read_bytes() + b'\n# v2\n'
        self.nxt = json.loads(json.dumps(self.registry))
        self.nxt['entries']['A']['controller_sha256'] = self.m.hashlib.sha256(self.new_raw).hexdigest()
        self.attest_registry(self.nxt['entries'])

    def switch_refusal(self):
        with self.fence() as fence:
            with self.assertRaises(self.m.Refused) as cm:
                self.m.switch_under_fence(fence, 'A', self.new_raw, self.nxt)
        self.assertFalse((self.backups / m.OPERATION).exists() and self.op_status() == 'STARTED')
        return cm.exception.args[0]

    def test_62_absent_path_is_not_retirement(self):
        receipt = self.backups / (m.RECEIPT % 'old-v3')
        self.assertFalse((self.backups / 'old-v3').exists())  # path absent, nothing retired
        self.assertEqual(self.switch_refusal(), 'SWITCH_RETIREMENT_UNPROVEN old-v3')
        # Forged / foreign receipts (negative fixtures only) are refused: other registry, other root, altered record.
        src, record = self.make_entry()
        self.retire(src)  # moved by hand, outside the fenced operation
        self.attest_record(record)
        base = {'status': 'RETIRED', 'entry': 'old-v3', 'root_identity': list(self.m.Box(self.tmp).identity),
                'registry_sha256': m.digest(self.registry['entries']), 'record': record,
                'record_sha256': m.digest(record), 'archive': str(self.tmp / 'retired' / 'old-v3')}
        for change, suffix in (({'registry_sha256': 'f' * 64}, ' other registry'),
                               ({'root_identity': [0, 0]}, ' other root'),
                               ({'record': {**record, 'copy_files': {'x': 'y'}}}, ' record'),
                               ({'status': 'ROLLED_BACK'}, ''),
                               ({}, ' archive')):  # every field right but no restored tree: not a retirement result
            with self.subTest(suffix=suffix, change=list(change)):
                receipt.write_text(json.dumps({**base, **change}))
                self.assertEqual(self.switch_refusal(), 'SWITCH_RETIREMENT_UNPROVEN old-v3' + suffix)
        receipt.unlink()
        self.assertEqual(json.loads(self.registry_path.read_text()), self.registry)

    def test_63_work_and_aux_writes_cannot_touch_control_files(self):
        reg_before = self.registry_path.read_bytes()
        with self.glock('B') as held:
            held.begin()
            for target in (self.backups / 'A' / 'state.json', self.backups / (m.RECEIPT % 'old-v3'),
                           self.backups / 'x.json', self.registry_path):
                with self.subTest(work=str(target)):
                    with self.assertRaises(self.m.Refused) as cm:
                        self.m.guarded_write(held, target, b'{}')
                    self.assertTrue(cm.exception.args[0].startswith('WORK_PATH_RESERVED'))
            for target in (self.registry_path, self.trust / 'x.json', self.backups / m.LOCK_NAME,
                           self.backups / m.OPERATION, self.backups / m.HISTORY, self.backups / 'B' / 'state.json',
                           self.tmp / 'top.log'):
                with self.subTest(aux=str(target)):
                    with self.assertRaises(self.m.Refused) as cm:
                        self.m.guarded_aux(held, target, b'x', append=True)
                    self.assertTrue(cm.exception.args[0].startswith('AUX_PATH_RESERVED'))
            with self.assertRaises(self.m.Refused) as cm:
                held.control_write('registry.json', b'{}')
            self.assertEqual(cm.exception.args[0], 'CONTROL_NAME registry.json')
            held.finish('DONE')
        p = subprocess.run(self.job_args('A', entry=self.a_entry, log=self.registry_path), capture_output=True,
                           text=True, timeout=30)
        self.assertEqual(json.loads(p.stdout)['reason'], 'AUX_PATH_RESERVED ' + str(self.registry_path))
        self.assertEqual(self.registry_path.read_bytes(), reg_before)
        self.assertEqual(self.run_job('B'), (0, {'status': 'DONE', 'job': 'B'}))  # next job reads a valid registry


class R6RootIdentity(Fixture):
    """Review r6 blocker: identity comes from the opened root; verification reuses that root."""
    def test_64_opened_root_is_the_identity(self):
        box = self.m.Box(self.tmp)
        st = os.stat(self.tmp)
        self.assertEqual(box.identity, (st.st_dev, st.st_ino))
        inner = self.tmp / 'inner'
        inner.mkdir()
        fd = os.open(inner, os.O_RDONLY | os.O_DIRECTORY)
        try:
            with self.assertRaises(self.m.Refused) as cm:
                self.m.Box._verify_root(fd)  # no marker in the opened directory itself
            self.assertEqual(cm.exception.args[0], 'NOT_A_FIXTURE opened root has no marker')
            (inner / m.FIXTURE_MARKER).write_text('x')
            with self.assertRaises(self.m.Refused) as cm:
                self.m.Box._verify_root(fd)  # marker here AND above: nested, found through '..' from the descriptor
            self.assertEqual(cm.exception.args[0], 'NESTED_FIXTURE above opened root')
        finally:
            os.close(fd)
        lock = self.m.GlobalDeployLock(self.backups, 'A', box=box)
        self.assertIs(lock.box, box)
        seen = []
        def capture(b, record, archive, restore_dir=None, **kw):
            seen.append(b)
            return False, ['FIXTURE']
        if FDINFO:
            self.provision_lock()
            self.set_registry({'retire-op': 'RETAINED_GLOBAL_LOCK',
                               'old-v3': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': None}})
            self.attest('legacy-old-v3-%s.json' % m.digest(self.registry['entries']),
                        {'entry': 'old-v3', 'registry_sha256': m.digest(self.registry['entries']),
                         'start_control': True, 'in_flight_exited': True})
            src = self.backups / 'old-v3'
            src.mkdir()
            (self.tmp / 'box2').mkdir(mode=0o700)
            record = {'original': str(src), 'manifest': self.m.manifest(box, src)}
            with self.m.Fence(self.backups, 'retire-op', box=box) as fence:
                self.m.retire_under_fence(fence, record, self.tmp / 'box2', None, fault={'verify': capture})
            self.assertEqual(len(seen), 1)
            self.assertIs(seen[0], box)  # the fence's verified root, not a Box re-opened from the archive path


class R7RootContinuity(Fixture):
    """Review r7/r8 blocker: the root is found and kept in ONE descriptor walk - the marker is checked through the very
    descriptor that becomes the root; there is no separate path lookup, sampling or re-open."""
    def test_65_root_found_and_kept_in_one_descriptor_walk(self):
        from unittest import mock
        def forbidden(*a, **kw):
            raise AssertionError('path-based lookup during root location')
        with mock.patch.object(os, 'lstat', forbidden), mock.patch.object(os.path, 'realpath', forbidden), \
                mock.patch.object(pathlib.Path, 'resolve', forbidden), mock.patch.object(pathlib.Path, 'is_file', forbidden), \
                mock.patch.object(pathlib.Path, 'exists', forbidden):
            box = self.m.Box(self.backups)  # works with every path-based lookup disabled
        st = os.stat(self.tmp)
        self.assertEqual((box.root, box.identity), (self.tmp, (st.st_dev, st.st_ino)))
        self.assertEqual(os.fstat(box.root_fd).st_ino, st.st_ino)
        self.assertNotIn('fixture_root', MODEL.read_text())  # the old two-step locator is gone
        (self.tmp / 'sub').mkdir()
        (self.tmp / 'dirlink').symlink_to(self.tmp / 'sub')
        with self.assertRaises(self.m.Refused) as cm:
            self.m.Box(self.tmp / 'dirlink' / 'x')  # a link anywhere on the path is never followed
        self.assertEqual(cm.exception.args[0], 'NOT_A_FIXTURE link on path ' + str(self.tmp / 'dirlink'))


@needs_fdinfo
class R7EntryApartFromAux(Fixture):
    """Review r7 major: a registered entry can never live where auxiliary output is written."""
    def test_66_entry_in_aux_or_control_area_is_an_invalid_registry(self):
        self.provision_lock()
        for where in (self.aux / 'entry.py', self.backups / 'A' / 'entry.py', self.trust / 'entry.py'):
            with self.subTest(str(where)):
                self.set_registry({'A': {'class': 'RETAINED_GLOBAL_LOCK', 'entry_path': str(where)}})
                self.assertEqual(self.run_job('A')[1]['reason'], 'REGISTRY_INVALID entry_path A')
                self.assertFalse((self.backups / m.OPERATION).exists())
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'B': 'RETAINED_GLOBAL_LOCK'})
        with self.glock('B') as held:
            held.begin()
            with self.assertRaises(self.m.Refused) as cm:
                self.m.guarded_aux(held, self.entry, b'x', append=True)
            self.assertTrue(cm.exception.args[0].startswith('AUX_PATH_RESERVED'))
            held.finish('DONE')
        self.assertEqual(self.m.hashlib.sha256(self.entry.read_bytes()).hexdigest(), self.entry_sha)


@needs_fdinfo
class R7RestoreOrder(RetirementBase):
    """Review r7 major: the restore check never leaves an unchecked copy in a scanned area."""
    def test_67_restore_proof_only_in_container_and_without_named_products(self):
        src, record = self.make_entry()
        dst = self.retire(src)
        inside_scan = self.staging / 'restore-here'
        inside_scan.mkdir()
        ok, findings = self.verify(record, dst, restore_dir=inside_scan)
        self.assertEqual((ok, findings), (False, ['RESTORE_OUTSIDE_CONTAINER ' + str(inside_scan)]))
        before = sorted(p.name for p in (self.tmp / 'retired').rglob('*'))
        self.assertEqual(self.verify(record, dst, restore_dir=self.restore), (True, []))
        self.assertEqual(sorted(p.name for p in (self.tmp / 'retired').rglob('*')), before, 'no named product')
        self.assertEqual(sorted(x.name for x in inside_scan.iterdir()), [])

def _fd_name(fd):
    try:
        return os.readlink('/proc/self/fd/%d' % fd)
    except OSError:
        return ''


class _Faults:
    """Fixture storage faults on the real OS primitives, each firing once for one named target (Linux /proc names)."""
    def __init__(self):
        self.real = {k: getattr(os, k) for k in ('write', 'fsync', 'replace', 'unlink', 'link')}
        self.rules = []
        self.fired = []
        self.seen = set()

    def add(self, op, match, action):
        self.rules.append([op, match, action, False])

    def _hit(self, op, key):
        for r in self.rules:
            if r[0] == op and not r[3] and r[1](key):
                r[3] = True
                self.fired.append(op)
                return r[2]
        return None

    def __enter__(self):
        real = self.real

        def write(fd, data):
            act = self._hit('write', _fd_name(fd))
            if act == 'zero':
                return 0
            if act == 'half-raise':
                real['write'](fd, bytes(data)[:max(1, len(data) // 2)])
                raise OSError(5, 'fixture fault: write')
            return real['write'](fd, data)

        def fsync(fd):
            if self._hit('fsync', _fd_name(fd)):
                raise OSError(5, 'fixture fault: fsync')
            return real['fsync'](fd)

        def replace(src, dst, **kw):
            self.seen.add(str(src))
            if self._hit('replace', str(src)):
                raise OSError(5, 'fixture fault: replace')
            return real['replace'](src, dst, **kw)

        def unlink(path, **kw):
            if self._hit('unlink', str(path)):
                raise OSError(5, 'fixture fault: unlink')
            return real['unlink'](path, **kw)
        def link(src, dst, **kw):
            if self._hit('link', str(dst)):
                raise OSError(5, 'fixture fault: link')
            return real['link'](src, dst, **kw)
        for k, v in (('write', write), ('fsync', fsync), ('replace', replace), ('unlink', unlink), ('link', link)):
            setattr(os, k, v)
        return self

    def __exit__(self, *exc):
        for k, v in self.real.items():
            setattr(os, k, v)


@needs_fdinfo
class R10StorageFaults(FenceBase):
    """Review r10: storage faults during the receipt / completion writes and the history append. The rollback removes
    only this operation's identified products; no DONE is published without its complete history line."""
    def setUp(self):
        super().setUp()
        self.fence_registry()

    def assert_clean_rollback(self, src, out, label):
        self.assertEqual(out[0], 'ROLLED_BACK', (label, out))
        self.assertTrue(src.is_dir(), label)
        self.assertEqual(sorted(x.name for x in self.restore.iterdir()), [], label)
        self.assertEqual(sorted(x.name for x in self.backups.iterdir() if 'retired' in x.name or x.name.endswith('.tmp')),
                         [], label)
        hist = self.m.read_history(self.m.Box(self.tmp), self.backups)  # complete lines only
        self.assertEqual(hist[-1]['status'], 'ROLLED_BACK', label)
        self.assertFalse(any('fence_evidence' in x for x in hist), label)
        self.assertEqual(json.loads((self.backups / m.OPERATION).read_text()), hist[-1], label)

    def run_retire(self, setup):
        src, record = self.make_entry()
        with self.fence() as fence, _Faults() as faults:
            setup(faults)
            out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
        self.assertTrue(faults.fired, 'fault did not fire')
        return src, out

    def test_75_receipt_staging_and_publish_faults(self):
        """Review r11: the receipt is staged unnamed; a staging fault leaves nothing named (clean ROLLED_BACK). It is
        published only after the fence's DONE; a publish fault leaves the operation DONE without a receipt, so every
        switch refuses until the owner reviews - nothing is deleted."""
        unnamed = lambda n: '(deleted)' in n or '/#' in n  # O_TMPFILE descriptors
        cases = {
            'short write (zero bytes)': lambda f: f.add('write', unnamed, 'zero'),
            'partial write then error': lambda f: f.add('write', unnamed, 'half-raise'),
            'fsync of the staged file': lambda f: f.add('fsync', unnamed, True),
        }
        for label, setup in cases.items():
            with self.subTest(label):
                src, record = self.make_entry()
                with self.fence() as fence:
                    real_stage = fence.lock.control_stage

                    def armed(*a, **kw):
                        with _Faults() as f:
                            setup(f)
                            try:
                                return real_stage(*a, **kw)
                            finally:
                                self.assertTrue(f.fired, label)
                    fence.lock.control_stage = armed
                    out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
                self.assertIn('COMPLETION_ERROR', ' '.join(out[1]), label)
                self.assert_clean_rollback(src, out, label)
                shutil.rmtree(src)
        src, record = self.make_entry()
        with self.fence() as fence, _Faults() as f:
            f.add('link', lambda n: n.endswith(m.RECEIPT % 'old-v3'), True)
            with self.assertRaises(self.m.Refused) as cm:
                self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
        self.assertTrue(f.fired)
        self.assertTrue(cm.exception.args[0].startswith('RECEIPT_PUBLISH_FAILED old-v3'))
        self.assertEqual(self.op_status(), 'DONE')
        self.assertFalse((self.backups / (m.RECEIPT % 'old-v3')).exists())
        self.assertEqual(sorted(x.name for x in self.backups.iterdir() if x.name.endswith('.tmp')), [])
        box = self.m.Box(self.tmp)
        with self.assertRaises(self.m.Refused) as cm:
            self.m.check_retirement_receipt(box, self.backups, 'old-v3', m.digest(self.registry['entries']))
        self.assertTrue(cm.exception.args[0].startswith('SWITCH_RETIREMENT_UNPROVEN old-v3'))

    def test_76_completion_and_history_faults(self):
        hist = m.HISTORY
        unnamed = lambda n: '(deleted)' in n or '/#' in n
        op_tmp = lambda n: n.startswith('.' + m.OPERATION + '.') and n.endswith('.tmp')
        cases = {
            'history short write': (lambda f: f.add('write', lambda n: n.endswith(hist), 'zero'), 'clean'),
            'history partial write then error': (lambda f: f.add('write', lambda n: n.endswith(hist), 'half-raise'),
                                                 'clean'),
            'history fsync': (lambda f: f.add('fsync', lambda n: n.endswith(hist), True), 'clean'),
            'current record staging fails after history': (lambda f: f.add('write', unnamed, 'half-raise'),
                                                           'done-then-rolled-back'),
            'current record rename fails after history (named temp kept)': (
                lambda f: f.add('replace', op_tmp, True), 'kept'),
        }
        for label, (setup, expect) in cases.items():
            with self.subTest(label):
                src, record = self.make_entry()
                with self.fence() as fence:
                    real_finish = fence.finish_retirement

                    def armed(*a, **kw):
                        with _Faults() as f:
                            setup(f)
                            try:
                                return real_finish(*a, **kw)
                            finally:
                                self.assertTrue(f.fired, label)
                    fence.finish_retirement = armed
                    out = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
                hist_lines = self.m.read_history(self.m.Box(self.tmp), self.backups)
                self.assertFalse((self.backups / (m.RECEIPT % 'old-v3')).exists(), label)  # never published
                if expect == 'clean':
                    self.assert_clean_rollback(src, out, label)
                elif expect == 'done-then-rolled-back':
                    # the DONE line exists in history but was never current; the operation ends ROLLED_BACK
                    self.assertEqual([x['status'] for x in hist_lines[-2:]], ['DONE', 'ROLLED_BACK'], label)
                    self.assertEqual(out[0], 'ROLLED_BACK', label)
                    self.assertEqual(json.loads((self.backups / m.OPERATION).read_text()), hist_lines[-1], label)
                else:
                    # a named temp file of the failed rename is kept, never deleted -> not ROLLED_BACK
                    left = [x.name for x in self.backups.iterdir() if op_tmp(x.name)]
                    self.assertEqual(len(left), 1, label)
                    self.assertEqual(out[0], 'ROLLBACK_FAILED', label)
                    self.assertIn('ROLLBACK_LEFT ' + left[0], out[1], label)
                    self.assertEqual(json.loads((self.backups / m.OPERATION).read_text()), hist_lines[-1], label)
                    self.assertTrue(self.run_job('A')[1]['reason'].startswith('UNKNOWN_ENTRY'))  # kept temp blocks
                    (self.backups / left[0]).unlink()  # owner cleanup + review (test side)
                    self.owner_review()
                self.assertTrue(src.is_dir(), label)
                shutil.rmtree(src)
                self.assertEqual(self.run_job('A')[0], 0, label)  # consistent state: the next job starts normally
                shutil.rmtree(self.backups / 'A')

    def test_77_no_done_without_complete_history(self):
        with self.glock('A') as held:
            held.begin()
            with _Faults() as f:
                f.add('write', lambda n: n.endswith(m.HISTORY), 'zero')
                with self.assertRaises(OSError):
                    held.finish('DONE')
        self.assertEqual(self.op_status(), 'STARTED')
        self.assertTrue((self.backups / m.HISTORY).read_bytes().endswith(b'\n'))  # cut back to complete lines
        self.assertEqual(self.run_job('A')[1]['reason'], 'PRIOR_OPERATION_INCOMPLETE operation STARTED')
        # A short write that the OS reports (fewer bytes) is continued, not published half.
        self.owner_review()
        with self.glock('A') as held:
            held.begin()
            real = os.write
            with mock_write_chunks(real):
                held.finish('DONE')
        self.assertEqual(self.m.read_history(self.m.Box(self.tmp), self.backups)[-1]['status'], 'DONE')
        # A DONE current record without its history line, or a history ending mid-line, blocks the next job.
        saved_h, saved_o = (self.backups / m.HISTORY).read_bytes(), (self.backups / m.OPERATION).read_bytes()
        (self.backups / m.OPERATION).write_text(json.dumps({**json.loads(saved_o), 'operation_id': 'x'}))
        self.assertEqual(self.run_job('A')[1]['reason'], 'OPERATION_HISTORY_MISMATCH')
        (self.backups / m.OPERATION).write_bytes(saved_o)
        (self.backups / m.HISTORY).write_bytes(saved_h + b'{"status": "DO')
        self.assertEqual(self.run_job('A')[1]['reason'], 'OPERATION_HISTORY_CORRUPT')
        (self.backups / m.HISTORY).write_bytes(saved_h)
        self.assertEqual(self.run_job('A')[0], 0)

    def test_78_completion_only_from_the_holding_fence(self):
        src, record = self.make_entry()
        with self.fence() as fence:
            fence.lock.begin()
            for bad in (object(), self.m.Fence(self.backups, 'retire-op')):
                with self.assertRaises(self.m.Refused) as cm:
                    fence.lock._commit_fence_completion(bad, 'old-v3', '.retired-old-v3.json', 'f' * 64)
                self.assertEqual(cm.exception.args[0], 'FENCE_COMPLETION_INVALID')
            # The evidence is computed from the fence's live check: a lost legacy lock means no evidence at all.
            fd = next(iter(fence.fds.values()))[0]
            fcntl.flock(fd, fcntl.LOCK_UN)
            with self.assertRaises(self.m.Refused) as cm:
                fence.evidence()
            self.assertTrue(cm.exception.args[0].startswith('LOCK_NOT_HELD'))
            fence.lock.fail_closed(['fixture'])
        self.assertNotIn('fence_evidence', (self.backups / m.HISTORY).read_text())

    def test_79_rollback_never_deletes(self):
        """Review r11: the rollback deletes nothing at all. Anything new in the restore directory or the backups
        directory is kept and reported, and the result is ROLLBACK_FAILED, never ROLLED_BACK."""
        src, record = self.make_entry()

        def appear():
            (self.restore / 'appeared').write_text('not provably ours')
            (self.backups / '.stray.tmp').write_text('not provably ours')
            raise OSError(5, 'fixture fault: completion')
        with self.fence() as fence:
            status, findings = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore,
                                                         fault={'completion': appear})
        self.assertEqual(status, 'ROLLBACK_FAILED')
        self.assertIn('ROLLBACK_RESTORE_LEFT ' + str(self.restore), findings)
        self.assertIn('ROLLBACK_LEFT .stray.tmp', findings)
        self.assertTrue((self.restore / 'appeared').exists() and (self.backups / '.stray.tmp').exists())
        src_text = MODEL.read_text()
        self.assertNotIn('os.unlink(', src_text)
        self.assertNotIn('os.rmdir(', src_text)

class mock_write_chunks:
    """os.write that accepts at most 3 bytes per call (a legitimate short write)."""
    def __init__(self, real):
        self.real = real

    def __enter__(self):
        real = self.real
        os.write = lambda fd, data: real(fd, bytes(data)[:3])
        return self

    def __exit__(self, *exc):
        os.write = self.real

@needs_fdinfo
class R12NoOverwriteAndCommit(FenceBase):
    """Review r12: moves never overwrite (renameat2 RENAME_NOREPLACE); rollback acceptance compares identity AND
    content of same-name products; the dedicated completion keeps caller facts and fence-measured evidence apart."""
    def setUp(self):
        super().setUp()
        self.fence_registry()

    def test_80_rollback_never_overwrites_the_original_path(self):
        src, record = self.make_entry()

        def occupy():  # fixture fault: something takes the original path while the entry is in the container
            (self.backups / 'old-v3').mkdir()
            (self.backups / 'old-v3' / 'owner-file').write_text('must survive')
            raise OSError(5, 'fixture fault: completion')
        with self.fence() as fence:
            status, findings = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore,
                                                         fault={'completion': occupy})
        self.assertEqual(status, 'ROLLBACK_FAILED')
        self.assertIn('ROLLBACK_ERROR RENAME_TARGET_EXISTS ' + str(self.backups / 'old-v3'), findings)
        self.assertEqual((self.backups / 'old-v3' / 'owner-file').read_text(), 'must survive')  # both sides kept
        self.assertEqual(self.m.diff(record['manifest'], self.m.manifest(self.m.Box(self.tmp),
                                                                          self.tmp / 'retired-box' / 'old-v3')), [])

    def test_81_existing_archive_target_is_never_overwritten(self):
        src, record = self.make_entry()
        (self.tmp / 'retired-box' / 'old-v3').mkdir()
        (self.tmp / 'retired-box' / 'old-v3' / 'earlier').write_text('earlier archive')
        with self.fence() as fence:
            status, findings = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)
        # Nothing moved: persistent MOVE_REFUSED (with its reason in the record), never ROLLED_BACK.
        self.assertEqual(status, 'MOVE_REFUSED')
        self.assertEqual(findings, ['MOVE_REFUSED RENAME_TARGET_EXISTS ' + str(self.tmp / 'retired-box' / 'old-v3')])
        last = self.m.read_history(self.m.Box(self.tmp), self.backups)[-1]
        self.assertEqual((last['status'], last['findings']), ('MOVE_REFUSED', findings))
        self.assertEqual(json.loads((self.backups / m.OPERATION).read_text()), last)
        self.assertEqual((self.tmp / 'retired-box' / 'old-v3' / 'earlier').read_text(), 'earlier archive')
        self.assertEqual(self.m.diff(record['manifest'], self.m.manifest(self.m.Box(self.tmp), src)), [])

    def test_82_same_name_products_compared_by_identity_and_content(self):
        (self.restore / 'owner-file').write_text('v1')
        src, record = self.make_entry()
        cases = {
            'restore file rewritten in place (same name, same inode, other content)':
                (lambda: (self.restore / 'owner-file').write_text('v2'), 'ROLLBACK_RESTORE_LEFT ' + str(self.restore)),
            'restore file replaced (same name and content, other inode)':
                (lambda: ((self.restore / 'tmp').write_text('v1'), os.replace(self.restore / 'tmp', self.restore / 'owner-file')),
                 'ROLLBACK_RESTORE_LEFT ' + str(self.restore)),
            'backups file rewritten in place':
                (lambda: (self.backups / 'old-v3.command.lock').write_text('x'), 'ROLLBACK_LEFT old-v3.command.lock'),
        }
        for label, (change, expect) in cases.items():
            with self.subTest(label):
                def fault():
                    change()
                    raise OSError(5, 'fixture fault: completion')
                with self.fence() as fence:
                    status, findings = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box',
                                                                 self.restore, fault={'completion': fault})
                self.assertEqual(status, 'ROLLBACK_FAILED', label)
                self.assertIn(expect, findings, label)
                self.owner_review()
                (self.restore / 'owner-file').write_text('v1')
                (self.backups / 'old-v3.command.lock').write_text('')

    def test_83_completion_facts_and_fence_evidence_are_separate(self):
        src, record = self.make_entry()
        with self.fence() as fence:
            self.assertEqual(self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore),
                             ('RETIRED', []))
        line = [x for x in self.m.read_history(self.m.Box(self.tmp), self.backups) if 'fence_evidence' in x][-1]
        self.assertEqual(set(line['fence_evidence']), {'by', 'locks', 'root_identity'})
        self.assertEqual(set(line['completion']), {'kind', 'entry', 'receipt', 'receipt_sha256'})
        self.owner_review('DONE')
        src2, record2 = self.make_entry()
        with self.fence() as fence:
            fence.lock.begin()
            for kw in ({'locks': [['x', 1]]}, {'root_identity': [0, 0]}, {'by': 'caller'}, {'kind': 'retire'}):
                with self.assertRaises(TypeError):  # no parameter can carry or override evidence
                    fence.lock._commit_fence_completion(fence, 'old-v3', '.retired-old-v3.json', 'f' * 64, **kw)
            with self.assertRaises(TypeError):
                fence.finish_retirement('old-v3', '.retired-old-v3.json', 'f' * 64, locks=[])
            fence.lock.fail_closed(['fixture'])

    def test_84_rollback_scope_is_identity_and_content_recursively(self):
        """Review r13: after the move back, the ORIGINAL tree must be the same inodes with the same content (an equal
        copy is not the original), and the whole backups tree (except the listed control records) and restore
        directory must be unchanged in identity and content, nested entries included."""
        self.assertEqual(self.run_job('A')[0], 0)  # gives backups a nested entry: A/state.json
        src, record = self.make_entry()
        cases = {
            'original child replaced by an equal copy (other inode)': (
                lambda dst: (shutil.copy2(dst / 'state.json', dst / 'state.copy'),
                             os.replace(dst / 'state.copy', dst / 'state.json')),
                'ROLLBACK_ORIGINAL_CHANGED state.json'),
            'nested backups entry rewritten in place': (
                lambda dst: (self.backups / 'A' / 'state.json').write_text('{"status":"DONE","x":1}'),
                'ROLLBACK_LEFT A/state.json'),
        }
        for label, (change, expect) in cases.items():
            with self.subTest(label):
                def fault():
                    change(self.tmp / 'retired-box' / 'old-v3')
                    raise OSError(5, 'fixture fault: completion')
                saved = (self.backups / 'A' / 'state.json').read_bytes()
                with self.fence() as fence:
                    status, findings = self.m.retire_under_fence(fence, record, self.tmp / 'retired-box',
                                                                 self.restore, fault={'completion': fault})
                self.assertEqual(status, 'ROLLBACK_FAILED', label)
                self.assertIn(expect, findings, label)
                if 'equal copy' in label:  # content-equal copy: the manifest alone would not have caught it
                    self.assertFalse(any(f.startswith('ROLLBACK_MISMATCH') for f in findings), label)
                # kept, not undone: the owner reviews; reset the fixture for the next case
                self.owner_review()
                shutil.rmtree(src)
                src, record = self.make_entry()
                (self.backups / 'A' / 'state.json').write_bytes(saved)
        self.assertEqual(sorted(self.m.ROLLBACK_CONTROL_EXCEPTIONS), sorted([m.OPERATION, m.HISTORY]))

    def test_85_move_refused_is_terminal_and_next_job_proceeds(self):
        src, record = self.make_entry()
        (self.tmp / 'retired-box' / 'old-v3').mkdir()
        with self.fence() as fence:
            self.assertEqual(self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)[0],
                             'MOVE_REFUSED')
        shutil.rmtree(src)  # the legacy entry is taken away by the owner; the normal job then starts
        self.assertEqual(self.run_job('A'), (0, {'status': 'DONE', 'job': 'A'}))
        with self.glock('A') as held:
            held.begin()
            with self.assertRaises(self.m.Refused):
                held.finish('MOVE_REFUSED')  # only the retirement path can record it
            held.finish('DONE')
    def test_86_move_refused_only_for_the_host_retirement_record(self):
        """Review r14: MOVE_REFUSED is a terminal state ONLY for the host operation record written by the retirement
        path (with its MOVE_REFUSED findings and the matching history line). An entry's state.json and the evidence
        classifier keep the four original terminal states."""
        self.assertEqual(sorted(self.m.TERMINAL), ['DEPLOYED_VERIFIED', 'DONE', 'RESUMED_UNCHANGED', 'ROLLED_BACK'])
        # retained entry state.json: not finished
        (self.backups / 'A').mkdir()
        (self.backups / 'A' / 'state.json').write_text('{"status":"MOVE_REFUSED"}')
        self.assertEqual(self.run_job('retire-op')[1]['reason'], 'PRIOR_OPERATION_INCOMPLETE A MOVE_REFUSED')
        shutil.rmtree(self.backups / 'A')
        # classifier: not terminal
        self.assertIn('NON_TERMINAL_STATE MOVE_REFUSED', m.classify_entry(
            {'decision': 'retain', 'readable': True, 'global_lock_verified': True, 'operator_authority': 'known',
             'status': 'MOVE_REFUSED'}))
        # host record without the retirement's findings (even with a matching history line): not terminal
        self.owner_review('MOVE_REFUSED')
        self.assertEqual(self.run_job('A')[1]['reason'], 'PRIOR_OPERATION_INCOMPLETE operation MOVE_REFUSED')
        # host record with findings but no matching history line: refused by the history rule
        self.owner_review('ROLLED_BACK')
        rec = json.loads((self.backups / m.OPERATION).read_text())
        (self.backups / m.OPERATION).write_text(json.dumps(
            {**rec, 'status': 'MOVE_REFUSED', 'findings': ['MOVE_REFUSED RENAME_TARGET_EXISTS x']}, sort_keys=True))
        self.assertEqual(self.run_job('A')[1]['reason'], 'OPERATION_HISTORY_MISMATCH')
        self.owner_review('ROLLED_BACK')
        # the real retirement path: accepted, and the next job proceeds
        src, record = self.make_entry()
        (self.tmp / 'retired-box' / 'old-v3').mkdir()
        with self.fence() as fence:
            self.assertEqual(self.m.retire_under_fence(fence, record, self.tmp / 'retired-box', self.restore)[0],
                             'MOVE_REFUSED')
        shutil.rmtree(src)
        self.assertEqual(self.run_job('A'), (0, {'status': 'DONE', 'job': 'A'}))
        with self.glock('A') as held:  # the generic outcome writer also refuses anything but retirement findings
            held.begin()
            with self.assertRaises(self.m.Refused):
                held._record_outcome('MOVE_REFUSED', ['anything'])
            held.finish('DONE')

class StaticIOBoundary(unittest.TestCase):
    """Review r3: one I/O layer, no side paths. Any file-system call outside Box / fixture_root / _fdinfo fails."""
    ATTRS = {'open', 'read_bytes', 'write_bytes', 'read_text', 'write_text', 'mkdir', 'makedirs', 'rename', 'replace',
             'unlink', 'remove', 'rmdir', 'chmod', 'fchmod', 'touch', 'symlink_to', 'iterdir', 'listdir', 'scandir',
             'walk', 'copytree', 'copy2', 'copyfile', 'lstat', 'stat', 'is_dir', 'is_file', 'exists', 'lexists',
             'islink', 'isdir', 'isfile', 'glob', 'readlink', 'resolve', 'fsync', 'link', 'symlink', 'fwalk',
             'utime', 'truncate'}  # fd-only calls (fstat, dup, flock) act on descriptors the Box opened
    OS_FD = {'read', 'write'}
    ALLOWED = {'Box', 'Staged', '_fdinfo'}

    @staticmethod
    def via_box(value):
        """`box.x(...)`, `self.box.x(...)`, `lock.box.x(...)`: a call on a Box instance is the boundary itself."""
        return (isinstance(value, ast.Name) and value.id == 'box') or (isinstance(value, ast.Attribute) and value.attr == 'box')

    def scan(self, source):
        bad = []

        def visit(node, scope):
            for child in ast.iter_child_nodes(node):
                s = scope
                if isinstance(child, (ast.FunctionDef, ast.ClassDef)) and scope is None and child.name in self.ALLOWED:
                    s = child.name
                if isinstance(child, ast.Call) and s is None:
                    f = child.func
                    if isinstance(f, ast.Name) and f.id == 'open':
                        bad.append((child.lineno, 'open'))
                    elif isinstance(f, ast.Attribute) and not self.via_box(f.value) and (f.attr in self.ATTRS or (
                            f.attr in self.OS_FD and isinstance(f.value, ast.Name) and f.value.id == 'os')):
                        bad.append((child.lineno, f.attr))
                visit(child, s)
        visit(ast.parse(source), None)
        return bad

    def test_45_no_file_io_outside_the_box(self):
        # Negative controls: the scanner does see side paths.
        self.assertEqual(self.scan("def f(p):\n    open(p)\n    P(p).open('a')\n    os.write(1, b'')\n"
                                   "    p.resolve()\n    os.path.islink(p)\n"),
                         [(2, 'open'), (3, 'open'), (4, 'write'), (5, 'resolve'), (6, 'islink')])
        self.assertEqual(self.scan("def g(box, lock):\n    box.read(1)\n    lock.box.lstat(2)\n"), [])
        self.assertEqual(self.scan(MODEL.read_text()), [])

if __name__ == '__main__':
    unittest.main(verbosity=2)
