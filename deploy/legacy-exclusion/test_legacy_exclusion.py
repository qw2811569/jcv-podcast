#!/usr/bin/env python3
"""JP-106 offline acceptance for the legacy deploy-entry exclusion design. Isolated temp fixtures only:
no production path, no credential, no timer, no network. Run: python3 deploy/legacy-exclusion/test_legacy_exclusion.py"""
import sys
sys.dont_write_bytecode = True
import json, os, pathlib, shutil, stat, subprocess, tempfile, time, unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import exclusion_model as m

P = pathlib.Path
MODEL = str(HERE / 'exclusion_model.py')


class Fixture(unittest.TestCase):
    def setUp(self):
        self.tmp = P(tempfile.mkdtemp(prefix='jp106-')).resolve()
        (self.tmp / m.FIXTURE_MARKER).write_text('fixture\n')
        self.backups = self.tmp / 'deploy-backups'
        self.backups.mkdir()
        self.log = self.tmp / 'events.jsonl'
        self.log.touch()
        self.registry_path = self.tmp / 'registry.json'
        self.attestation = self.tmp / 'attestation.json'
        self.controller = self.tmp / 'controller.py'
        self.controller.write_text('# fixture controller identity\n')
        self.controller_sha = m.sha256(self.controller)
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'B': 'RETAINED_GLOBAL_LOCK'})

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def set_registry(self, entries, attest=True):
        rows = {k: dict(v) if isinstance(v, dict) else {'class': v} for k, v in entries.items()}
        for row in rows.values():
            if row['class'] == 'RETAINED_GLOBAL_LOCK':
                row.setdefault('controller_sha256', self.controller_sha)
        self.registry = {'attestation': str(self.attestation), 'entries': rows}
        if attest:
            self.attestation.write_text(json.dumps({'entry_set_closed': True,
                                                    'registry_sha256': m.registry_digest(rows)}))
        self.registry_path.write_text(json.dumps(self.registry))

    def glock(self, owner, **kw):
        return m.GlobalDeployLock(self.backups, self.registry, owner, self.controller, **kw)

    def fence(self, evidence):
        return m.Fence(self.backups, self.registry, 'retire-op', self.controller, evidence)

    def provision_lock(self):
        lock = self.backups / m.LOCK_NAME
        lock.touch(mode=0o644)
        return lock

    def spawn(self, name, *extra):
        return subprocess.Popen([sys.executable, MODEL, 'job', '--backups', str(self.backups), '--registry',
                                 str(self.registry_path), '--name', name, '--log', str(self.log),
                                 '--controller', str(self.controller), *extra],
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def run_job(self, name, *extra):
        p = self.spawn(name, *extra)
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


class LegacyPerAttemptLocks(Fixture):
    def test_01_different_attempt_locks_do_not_serialize(self):
        """Defect being designed away: command.lock is named per attempt, so two attempts write at the same time."""
        ready = self.tmp / 'a.ready'
        a = self.spawn('A', '--mode', 'legacy', '--hold', '0.6', '--ready', str(ready))
        self.wait_ready(ready, a)
        code, out = self.run_job('B', '--mode', 'legacy')
        a.communicate(timeout=30)
        self.assertEqual((code, out['status']), (0, 'DONE'))
        s = self.intervals()
        self.assertLess(s['B']['first_write'], s['A']['last_write'], 'expected overlap with per-attempt locks')

    def test_02_new_version_alone_cannot_bind_legacy_entry(self):
        """A new entry holding the global lock does not stop a legacy entry that never looks at it."""
        self.provision_lock()
        ready = self.tmp / 'a.ready'
        a = self.spawn('A', '--hold', '0.6', '--ready', str(ready))
        self.wait_ready(ready, a)
        code, out = self.run_job('B', '--mode', 'legacy')
        a.communicate(timeout=30)
        self.assertEqual(code, 0, out)
        s = self.intervals()
        self.assertLess(s['B']['first_write'], s['A']['last_write'])
        # The classifier therefore never clears a retained entry whose lock is not the verified global lock.
        v = m.classify({'entry_set_closed_source': 'fixture', 'entries': {
            'B': {'decision': 'retain', 'readable': True, 'lock_contract': 'command.lock', 'operator_authority': 'known'}}})
        self.assertEqual(v['verdict'], 'NO-GO')
        self.assertIn('NOT_UNDER_GLOBAL_LOCK lock=command.lock', v['blockers']['B'])


class GlobalLock(Fixture):
    def test_03_two_normal_jobs_never_overlap(self):
        self.provision_lock()
        ready = self.tmp / 'a.ready'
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
        ready = self.tmp / 'a.ready'
        a = self.spawn('A', '--hold', '0.8', '--ready', str(ready))
        self.wait_ready(ready, a)
        refusals = 0
        while a.poll() is None:
            with self.assertRaises(m.Refused) as cm:
                with self.glock('B'):
                    # Only allowed once A has made its last write (A may still be exiting after release).
                    self.assertIn('last_write', self.intervals().get('A', {}), 'acquired before A last write')
                    raise m.Refused('LOCK_BUSY')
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
        """Kernel releases flock when the holder dies; the next job must still refuse because the previous operation
        never reached a terminal state."""
        self.provision_lock()
        ready = self.tmp / 'a.ready'
        a = self.spawn('A', '--hold', '0.2', '--ready', str(ready), '--crash', 'installing')
        a.communicate(timeout=30)
        self.assertEqual(a.returncode, -9)
        code, out = self.run_job('B')
        self.assertEqual((code, out['reason']), (3, 'PRIOR_OPERATION_INCOMPLETE operation STARTED'))
        self.assertFalse(self.files_written_by('B'))
        # Owner review (not this job) records the outcome of the host operation; A's own state still blocks.
        (self.backups / m.OPERATION).write_text('{"status":"ROLLED_BACK"}')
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
        """Fault injection (accidental cleanup, not an exploit): if the lock path is unlinked and recreated, a second
        job could lock the new inode. The holder detects it at its next write and stops; hence 'never clear the lock'."""
        lock = self.provision_lock()
        with self.glock('A') as held:
            held.begin()
            m.guarded_mkdir(held, self.backups / 'A')
            m.guarded_write(held, self.backups / 'A' / 'state.json', b'{"status":"INSTALLING"}')
            lock.unlink()
            lock.touch()
            # The flock itself no longer excludes: the new inode is free (split brain the contract forbids).
            fd = os.open(lock, os.O_RDONLY)
            try:
                import fcntl
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            finally:
                os.close(fd)
            # Second line of defence: B still refuses because A's operation record is in flight.
            with self.assertRaises(m.Refused) as cm:
                with self.glock('B'):
                    self.fail('B acquired during A')
            self.assertEqual(cm.exception.args[0], 'PRIOR_OPERATION_INCOMPLETE operation STARTED')
            with self.assertRaises(m.Refused) as cm:
                m.guarded_write(held, self.backups / 'A' / 'state.json', b'{"status":"DONE"}')
            self.assertEqual(cm.exception.args[0], 'LOCK_REPLACED ' + m.LOCK_NAME)
        self.assertEqual(json.loads((self.backups / 'A' / 'state.json').read_text())['status'], 'INSTALLING')

    def test_10_retired_entry_must_be_gone_from_backups(self):
        self.provision_lock()
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'old-v3': 'RETIRED'})
        (self.backups / 'old-v3').mkdir()
        code, out = self.run_job('A')
        self.assertEqual(out['reason'], 'RETIRED_ENTRY_PRESENT old-v3')
        self.assertFalse(self.files_written_by('A'))
        # Retired directory gone, its lock kept in place and registered: allowed, and never opened by the job.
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
            with self.assertRaises(m.Refused) as cm:
                m.GlobalDeployLock(outside, self.registry, 'A')
            self.assertTrue(cm.exception.args[0].startswith('NOT_A_FIXTURE'))
        finally:
            shutil.rmtree(outside)


class RetirementBase(Fixture):
    def make_entry(self):
        src = self.backups / 'old-v3'
        (src / 'controller').mkdir(parents=True)
        (src / 'controller' / 'controller.py').write_text('print("legacy")\n')
        os.chmod(src / 'controller' / 'controller.py', 0o755)
        (src / 'state.json').write_text('{"status":"DRAINED"}')
        (src / 'restore.tar.gz').write_bytes(b'\x1f\x8b fixture')
        (src / 'seal-link').symlink_to('state.json')
        os.chmod(src, 0o700)
        record = {'original': str(src), 'manifest': m.manifest(src), 'container_uid': os.getuid(),
                  'controller_paths': ['controller/controller.py'],
                  'controllers': [m.sha256(src / 'controller' / 'controller.py')]}
        return src, record

    def retire(self, src):
        retired = self.tmp / 'retired'
        retired.mkdir(exist_ok=True)
        os.chmod(retired, 0o700)
        dst = retired / src.name
        os.rename(src, dst)  # same filesystem: preserves inode, mode, owner, mtime
        return dst


class Retirement(RetirementBase):
    def test_12_preserved_and_restorable(self):
        src, record = self.make_entry()
        dst = self.retire(src)
        restore = self.tmp / 'restore'
        restore.mkdir()
        (self.tmp / 'deploy-staging').mkdir()
        ok, findings = m.verify_retirement(record, dst, copy_roots=[self.tmp / 'deploy-staging'], restore_dir=restore)
        self.assertTrue(ok, findings)

    def test_13_sha_mode_or_missing_file_is_reported(self):
        src, record = self.make_entry()
        dst = self.retire(src)
        (dst / 'state.json').write_text('{"status":"ROLLED_BACK"}')
        os.chmod(dst / 'restore.tar.gz', 0o666)
        (dst / 'seal-link').unlink()
        ok, findings = m.verify_retirement(record, dst)
        self.assertFalse(ok)
        self.assertIn('ARCHIVE_MISMATCH state.json sha256', findings)
        self.assertIn('ARCHIVE_MISMATCH restore.tar.gz mode', findings)
        self.assertIn('ARCHIVE_MISSING seal-link', findings)
        self.assertIn('COPY_INVENTORY_MISSING', findings)
        self.assertIn('RESTORE_NOT_VERIFIED', findings)

    def test_14_original_or_executable_copy_still_runnable(self):
        src, record = self.make_entry()
        staging = self.tmp / 'deploy-staging' / 'old-v3'
        (staging / 'controller').mkdir(parents=True)
        shutil.copy2(src / 'controller' / 'controller.py', staging / 'controller' / 'controller.py')
        os.chmod(staging / 'controller' / 'controller.py', 0o644)  # no execute bit: `python3 controller.py` still runs it
        archive = self.tmp / 'retired' / 'old-v3'
        shutil.copytree(src, archive, symlinks=True)  # copy without removing the original = not retired
        os.chmod(archive.parent, 0o755)  # container traversable by the operator
        ok, findings = m.verify_retirement(record, archive, copy_roots=[self.tmp / 'deploy-staging'])
        self.assertFalse(ok)
        self.assertIn('ORIGINAL_STILL_PRESENT ' + str(src), findings)
        self.assertIn('KNOWN_COPY_REMAINS ' + str(staging / 'controller' / 'controller.py'), findings)
        self.assertIn('CONTAINER_ACCESSIBLE mode=755 uid=%d' % os.getuid(), findings)


def jp105_inventory():
    """09:14 READ_ONLY receipt (done-jcv-podcast-jp105-legacy-attempt-inventory.md) as evidence rows. Nothing is
    decided yet, so every entry is unclassified; schedule_refs 0 / process_snapshot 0 are carried as non-evidence."""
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
    return {'entry_set_closed_source': None, 'entries': {k: {**base, **v} for k, v in rows.items()}}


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
                                                 'RETIREMENT_NOT_VERIFIED',
                                                 'EXECUTABLE_PATH_NOT_EXCLUDED', 'OPERATOR_AUTHORITY_NOT_REVOKED'])
        keep = {'decision': 'retain', 'readable': True, 'lock_contract': 'command.lock', 'status': 'DRAINED'}
        self.assertEqual(m.classify_entry(keep), ['NOT_UNDER_GLOBAL_LOCK lock=command.lock',
                                                  'OPERATOR_AUTHORITY_UNKNOWN', 'NON_TERMINAL_STATE DRAINED'])

    def test_17_sat_dependency_blocks_retirement(self):
        row = {'decision': 'retire', 'readable': True, 'current_service_dependency': True, 'retirement_verified': True,
               'start_control': True, 'in_flight_exited': True,
               'executable_paths_remaining': False, 'operator_authority': 'revoked'}
        self.assertEqual(m.classify_entry(row), ['CURRENT_SERVICE_DEPENDS'])

    def test_18_fully_evidenced_set_is_only_a_candidate(self):
        inv = {'entry_set_closed_source': 'owner-attested receipt (fixture)', 'entries': {
            'old': {'decision': 'retire', 'readable': True, 'current_service_dependency': False,
                    'start_control': True, 'in_flight_exited': True,
                    'retirement_verified': True, 'executable_paths_remaining': False, 'operator_authority': 'revoked'},
            'new': {'decision': 'retain', 'readable': True, 'global_lock_verified': True,
                    'operator_authority': 'known', 'status': 'DEPLOYED_VERIFIED'}}}
        v = m.classify(inv)
        self.assertEqual(v, {'verdict': 'GO-CANDIDATE', 'retained': ['new'], 'blockers': {}})


class R1Boundary(Fixture):
    """Review r1 item 1: every path of the model is fixture-bounded, checked before any I/O."""
    def test_19_job_registry_ready_log_outside_fixture_refused_without_io(self):
        self.provision_lock()
        outside = P(tempfile.mkdtemp(prefix='jp106-nofixture-')).resolve()
        try:
            (outside / 'registry.json').write_text(self.registry_path.read_text())
            cases = {'registry': ['--registry', str(outside / 'registry.json')],
                     'ready': ['--ready', str(outside / 'ready')],
                     'log': ['--log', str(outside / 'log')],
                     'backups': ['--backups', str(outside)]}
            for label, override in cases.items():
                with self.subTest(label):
                    args = {'--backups': str(self.backups), '--registry': str(self.registry_path),
                            '--name': 'A', '--log': str(self.log)}
                    args.update({override[0]: override[1]})
                    flat = [x for kv in args.items() for x in kv]
                    p = subprocess.run([sys.executable, MODEL, 'job', *flat], capture_output=True, text=True, timeout=30)
                    self.assertEqual(p.returncode, 3, p.stderr)
                    self.assertTrue(json.loads(p.stdout)['reason'].startswith('NOT_A_FIXTURE'))
                    self.assertFalse(self.files_written_by('A'))
                    self.assertFalse((self.backups / m.OPERATION).exists())
                    self.assertEqual(sorted(x.name for x in outside.iterdir()), ['registry.json'])
            for fn in (lambda: m.load_registry(outside / 'registry.json'), lambda: m.manifest(outside),
                       lambda: m.sha256(outside / 'registry.json'), lambda: m.legacy_attempt_lock(outside, 'x'),
                       lambda: m.verify_retirement({'original': str(outside / 'o'), 'manifest': {}, 'container_uid': 0},
                                                   self.tmp)):
                with self.assertRaises(m.Refused) as cm:
                    fn()
                self.assertTrue(cm.exception.args[0].startswith('NOT_A_FIXTURE'))
            self.assertEqual(sorted(x.name for x in outside.iterdir()), ['registry.json'])
        finally:
            shutil.rmtree(outside)


class R1Caller(Fixture):
    """Review r1 item 2: only a registered retained entry of a closed entry set may take the lock."""
    def test_20_unregistered_caller_or_open_entry_set_refused_before_lock(self):
        self.provision_lock()
        code, out = self.run_job('Z')
        self.assertEqual(out['reason'], 'CALLER_NOT_RETAINED Z')
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'old': 'KEPT_ARTIFACT', 'leg': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': None}})
        for name in ('old', 'leg'):
            self.assertEqual(self.run_job(name)[1]['reason'], 'CALLER_NOT_RETAINED ' + name)
        self.attestation.unlink()
        self.assertEqual(self.run_job('A')[1]['reason'], 'ATTESTATION_UNREADABLE')
        self.registry_path.write_text(json.dumps({'entries': self.registry['entries']}))
        self.assertEqual(self.run_job('A')[1]['reason'], 'ENTRY_SET_NOT_CLOSED')
        self.registry_path.write_text('{"attestation": "x"}')
        self.assertEqual(self.run_job('A')[1]['reason'], 'REGISTRY_INVALID')
        for name in ('A', 'Z', 'old', 'leg'):
            self.assertFalse(self.files_written_by(name))
        self.assertFalse((self.backups / m.OPERATION).exists())
        # The lock was never taken by any refused caller.
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK'})
        with self.glock('A'):
            pass

    def test_21_legacy_entry_present_blocks_plain_holder(self):
        self.provision_lock()
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK',
                           'old-v3': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': 'old-v3.command.lock'}})
        (self.backups / 'old-v3').mkdir()
        (self.backups / 'old-v3.command.lock').touch()
        code, out = self.run_job('A')
        self.assertEqual(out['reason'], 'LEGACY_ENTRY_PRESENT old-v3')
        self.assertFalse(self.files_written_by('A'))


class R1HeldAndRecorded(Fixture):
    """Review r1 item 3: the lock is really held at every write, and the operation is recorded before any work write."""
    def test_22_lost_lock_stops_before_write(self):
        self.provision_lock()
        import fcntl
        with self.glock('A') as held:
            held.begin()
            fcntl.flock(held.fd, fcntl.LOCK_UN)  # fault injection: the holder lost its lock
            with self.assertRaises(m.Refused) as cm:
                m.guarded_mkdir(held, self.backups / 'A')
            self.assertEqual(cm.exception.args[0], 'LOCK_NOT_HELD free ' + m.LOCK_NAME)
            held.close()
            with self.assertRaises(m.Refused) as cm:
                m.guarded_write(held, self.backups / 'A.x', b'x')
            self.assertEqual(cm.exception.args[0], 'LOCK_NOT_HELD closed ' + m.LOCK_NAME)
        self.assertFalse(self.files_written_by('A'))
        self.assertFalse((self.backups / 'A.x').exists())

    def test_23_work_write_before_operation_record_refused(self):
        self.provision_lock()
        with self.glock('A') as held:
            for fn in (lambda: m.guarded_mkdir(held, self.backups / 'A'),
                       lambda: m.guarded_write(held, self.backups / 'A.x', b'x')):
                with self.assertRaises(m.Refused) as cm:
                    fn()
                self.assertEqual(cm.exception.args[0], 'OPERATION_NOT_RECORDED')
        self.assertEqual(sorted(x.name for x in self.backups.iterdir()), [m.LOCK_NAME])

    def test_24_crash_after_record_before_entry_state_blocks_next(self):
        self.provision_lock()
        a = self.spawn('A', '--crash', 'started')
        a.communicate(timeout=30)
        self.assertEqual(a.returncode, -9)
        self.assertFalse(self.files_written_by('A'), 'crash point is before the entry directory')
        code, out = self.run_job('B')
        self.assertEqual((code, out['reason']), (3, 'PRIOR_OPERATION_INCOMPLETE operation STARTED'))
        self.assertFalse(self.files_written_by('B'))

    def test_25_entry_directory_without_state_is_started_not_new(self):
        self.provision_lock()
        (self.backups / 'A').mkdir()
        self.assertEqual(self.run_job('B')[1]['reason'], 'STATE_MISSING A')
        self.assertFalse(self.files_written_by('B'))


class R1RetirementEvidence(RetirementBase):
    """Review r1 item 4: missing copy inventory or restore evidence stays unverified."""
    def test_26_missing_evidence_is_never_a_pass(self):
        src, record = self.make_entry()
        dst = self.retire(src)
        ok, findings = m.verify_retirement(record, dst)
        self.assertFalse(ok)
        self.assertEqual(sorted(findings), ['COPY_INVENTORY_MISSING', 'RESTORE_NOT_VERIFIED'])
        ok, findings = m.verify_retirement({**record, 'controllers': []}, dst, copy_roots=[self.tmp / 'nope'])
        self.assertFalse(ok)
        self.assertIn('CONTROLLER_IDENTITY_MISSING', findings)
        self.assertIn('COPY_ROOT_UNREADABLE ' + str(self.tmp / 'nope'), findings)


class R1Fence(RetirementBase):
    """Review r1 item 5: archive, switch-over and rollback run inside one fence that stops new starts (global and every
    known legacy lock) and requires in-flight work to have exited."""
    def fence_registry(self, lock='old-v3.command.lock'):
        self.set_registry({'retire-op': 'RETAINED_GLOBAL_LOCK', 'A': 'RETAINED_GLOBAL_LOCK',
                           'old-v3': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': lock}})

    def test_27_running_legacy_holder_makes_fence_refuse_before_move(self):
        self.provision_lock()
        src, record = self.make_entry()
        self.fence_registry()
        ready = self.tmp / 'legacy.ready'
        leg = self.spawn('old-v3', '--mode', 'legacy', '--hold', '0.6', '--ready', str(ready))
        self.wait_ready(ready, leg)
        with self.assertRaises(m.Refused) as cm:
            with self.fence({}):
                self.fail('fence acquired while a legacy holder runs')
        self.assertEqual(cm.exception.args[0], 'LEGACY_LOCK_BUSY old-v3.command.lock')
        leg.communicate(timeout=30)
        self.assertTrue(src.is_dir())
        self.assertFalse((self.backups / m.OPERATION).exists())

    def test_28_fence_blocks_new_starts_and_retires_with_kept_lock(self):
        self.provision_lock()
        src, record = self.make_entry()
        self.fence_registry()
        kept = self.backups / 'old-v3.command.lock'
        kept.touch()
        before = os.lstat(kept)
        (self.tmp / 'deploy-staging').mkdir()
        (self.tmp / 'restore').mkdir()
        with self.fence({}) as fence:
            self.assertEqual(self.run_job('old-v3', '--mode', 'legacy')[1]['reason'], 'ATTEMPT_LOCK_BUSY old-v3')
            self.assertEqual(self.run_job('A')[1]['reason'], 'LOCK_BUSY')
            status, findings = m.retire_under_fence(fence, record, self.tmp / 'retired-box',
                                                    [self.tmp / 'deploy-staging'], self.tmp / 'restore')
        self.assertEqual((status, findings), ('RETIRED', []))
        self.assertFalse(os.path.lexists(src))
        self.assertEqual(json.loads((self.backups / m.OPERATION).read_text())['status'], 'DONE')
        after = os.lstat(kept)
        self.assertEqual((before.st_ino, before.st_size, before.st_mode, before.st_mtime_ns),
                         (after.st_ino, after.st_size, after.st_mode, after.st_mtime_ns))

    def make_box(self):
        box = self.tmp / 'retired-box'
        box.mkdir(mode=0o700)
        os.chmod(box, 0o700)
        return box

    def setUp(self):
        super().setUp()
        self.make_box()

    def test_29_failed_verification_rolls_back_inside_fence(self):
        self.provision_lock()
        src, record = self.make_entry()
        self.fence_registry()
        (self.backups / 'old-v3.command.lock').touch()
        staging = self.tmp / 'deploy-staging'
        staging.mkdir()
        shutil.copy2(src / 'controller' / 'controller.py', staging / 'copy.py')
        (self.tmp / 'restore').mkdir()
        with self.fence({}) as fence:
            status, findings = m.retire_under_fence(fence, record, self.tmp / 'retired-box', [staging], self.tmp / 'restore')
            self.assertEqual(self.run_job('old-v3', '--mode', 'legacy')[1]['reason'], 'ATTEMPT_LOCK_BUSY old-v3')
        self.assertEqual(status, 'ROLLED_BACK')
        self.assertEqual(findings, ['KNOWN_COPY_REMAINS ' + str(staging / 'copy.py')])
        self.assertEqual(m.diff(record['manifest'], m.manifest(src)), [])
        self.assertEqual(json.loads((self.backups / m.OPERATION).read_text())['status'], 'ROLLED_BACK')

    def test_30_unknown_lock_legacy_needs_start_control_and_in_flight_evidence(self):
        self.provision_lock()
        self.make_entry()
        self.fence_registry(lock=None)
        for ev, code in (({}, 'START_CONTROL_UNPROVEN old-v3'),
                         ({'old-v3': {'start_control': True}}, 'IN_FLIGHT_UNPROVEN old-v3')):
            with self.subTest(code):
                with self.assertRaises(m.Refused) as cm:
                    with self.fence(ev):
                        self.fail('fence without evidence')
                self.assertEqual(cm.exception.args[0], code)
        # Evidence present: the fence opens, and the global lock is held (a retained job is refused).
        with self.fence({'old-v3': {'start_control': True, 'in_flight_exited': True}}):
            self.assertEqual(self.run_job('A')[1]['reason'], 'LOCK_BUSY')
        self.assertFalse((self.backups / m.OPERATION).exists())

    def test_31_crash_mid_retirement_blocks_everything_until_reviewed(self):
        self.provision_lock()
        src, record = self.make_entry()
        self.fence_registry()
        (self.backups / 'old-v3.command.lock').touch()
        with self.fence({}) as fence:
            fence.lock.begin()  # interrupted right after the record, before or during the move
        with self.assertRaises(m.Refused) as cm:
            with self.fence({}):
                pass
        self.assertEqual(cm.exception.args[0], 'PRIOR_OPERATION_INCOMPLETE operation STARTED')
        self.assertTrue(src.is_dir())


class R2Outside(Fixture):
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


class R2DerivedPaths(R2Outside):
    """Review r2 blocker: state, operation record, temp files and legacy locks derived from the registry or backups
    stay inside the fixture backups directory; links are refused, never followed."""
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

    def test_34_preexisting_temp_link_refused_before_write(self):
        self.provision_lock()
        (self.backups / 'A').mkdir()
        (self.backups / 'A' / 'state.json').write_text('{"status":"DONE"}')
        (self.backups / 'A' / '.state.json.tmp').symlink_to(self.victim)
        code, out = self.run_job('A')
        self.assertEqual((code, out['reason']), (3, 'TMP_EXISTS .state.json.tmp'))
        self.assertEqual((self.backups / 'A' / 'state.json').read_text(), '{"status":"DONE"}')
        self.assert_outside_untouched()
        self.assertEqual(json.loads((self.backups / m.OPERATION).read_text())['status'], 'STARTED',
                         'interrupted after the record: stays in flight for owner review')

    def test_35_registry_names_and_legacy_lock_bounded(self):
        self.provision_lock()
        for entries, code in (({'A': 'RETAINED_GLOBAL_LOCK', '../x': 'KEPT_ARTIFACT'}, "REGISTRY_INVALID name '../x'"),
                              ({'A': 'RETAINED_GLOBAL_LOCK', 'L': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': '../x'}},
                               "REGISTRY_INVALID lock '../x'")):
            with self.subTest(code):
                self.set_registry(entries)
                self.assertEqual(self.run_job('A')[1]['reason'], code)
        self.set_registry({'retire-op': 'RETAINED_GLOBAL_LOCK',
                           'L': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': 'L.command.lock'}})
        (self.backups / 'L.command.lock').symlink_to(self.victim)
        with self.assertRaises(m.Refused) as cm:
            with self.fence({}):
                self.fail('fence through a lock link')
        self.assertEqual(cm.exception.args[0], 'PATH_ESCAPES ' + str(self.backups / 'L.command.lock'))
        (self.backups / 'L.command.lock').unlink()
        (self.backups / 'inner').write_text('')
        (self.backups / 'L.command.lock').symlink_to(self.backups / 'inner')
        self.set_registry({'retire-op': 'RETAINED_GLOBAL_LOCK', 'inner': 'KEPT_ARTIFACT',
                           'L': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': 'L.command.lock'}})
        with self.assertRaises(m.Refused) as cm:
            with self.fence({}):
                self.fail('fence through a lock link')
        self.assertEqual(cm.exception.args[0], 'LOCK_UNAVAILABLE type L.command.lock')
        self.assertFalse((self.backups / m.OPERATION).exists())
        self.assert_outside_untouched()

    def test_36_attestation_and_controller_outside_fixture(self):
        self.provision_lock()
        (self.outside / 'att.json').write_text(self.attestation.read_text())
        self.registry['attestation'] = str(self.outside / 'att.json')
        with self.assertRaises(m.Refused) as cm:
            with self.glock('A'):
                pass
        self.assertTrue(cm.exception.args[0].startswith('NOT_A_FIXTURE'))
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK'})
        with self.assertRaises(m.Refused) as cm:
            with m.GlobalDeployLock(self.backups, self.registry, 'A', self.victim):
                pass
        self.assertTrue(cm.exception.args[0].startswith('NOT_A_FIXTURE'))
        (self.outside / 'att.json').unlink()
        self.assert_outside_untouched()

    def test_44_harness_log_or_ready_link_refused(self):
        self.provision_lock()
        link = self.tmp / 'log-link'
        link.symlink_to(self.victim)
        for mode in ('global', 'legacy'):
            with self.subTest(mode):
                p = subprocess.run([sys.executable, MODEL, 'job', '--backups', str(self.backups), '--registry',
                                    str(self.registry_path), '--name', 'A', '--log', str(link), '--controller',
                                    str(self.controller), '--mode', mode], capture_output=True, text=True, timeout=30)
                self.assertEqual(p.returncode, 3, p.stderr)
                self.assertTrue(json.loads(p.stdout)['reason'].startswith('HARNESS_PATH'))
                self.assert_outside_untouched()
                if mode == 'global':  # refused after the record: stays in flight; nothing else was written
                    self.assertFalse(self.files_written_by('A'))
                    (self.backups / m.OPERATION).unlink()


class R2Identity(Fixture):
    """Review r2 major 1: the attestation is bound to this exact registry, and the caller to its registered SHA."""
    def test_37_attestation_bound_and_caller_identity(self):
        self.provision_lock()
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'B': 'RETAINED_GLOBAL_LOCK'})
        changed = json.loads(self.registry_path.read_text())
        changed['entries']['C'] = {'class': 'KEPT_ARTIFACT'}  # edited after the owner attested
        self.registry_path.write_text(json.dumps(changed))
        self.assertEqual(self.run_job('A')[1]['reason'], 'ATTESTATION_MISMATCH')
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK'})
        self.attestation.write_text(json.dumps({'entry_set_closed': False,
                                                'registry_sha256': m.registry_digest(self.registry['entries'])}))
        self.assertEqual(self.run_job('A')[1]['reason'], 'ENTRY_SET_NOT_CLOSED')
        self.set_registry({'A': {'class': 'RETAINED_GLOBAL_LOCK', 'controller_sha256': '0' * 64}})
        self.assertEqual(self.run_job('A')[1]['reason'], 'CALLER_IDENTITY_MISMATCH A')
        self.set_registry({'A': {'class': 'RETAINED_GLOBAL_LOCK', 'controller_sha256': None}})
        self.assertEqual(self.run_job('A')[1]['reason'], 'CALLER_IDENTITY_MISSING A')
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK'})
        p = subprocess.run([sys.executable, MODEL, 'job', '--backups', str(self.backups), '--registry',
                            str(self.registry_path), '--name', 'A', '--log', str(self.log)],
                           capture_output=True, text=True, timeout=30)
        self.assertEqual(json.loads(p.stdout)['reason'], 'CALLER_IDENTITY_MISSING A')
        self.assertFalse(self.files_written_by('A'))
        self.assertFalse((self.backups / m.OPERATION).exists())
        self.assertEqual(self.run_job('A')[0], 0)


class R2Ownership(Fixture):
    """Review r2 major 2: held by OUR description, and the operation record is the first and the last write."""
    def test_38_lock_held_by_someone_else_is_not_ours(self):
        self.provision_lock()
        import fcntl
        with self.glock('A') as held:
            held.begin()
            fcntl.flock(held.fd, fcntl.LOCK_UN)            # fault injection: A lost its lock ...
            other = os.open(self.backups / m.LOCK_NAME, os.O_RDONLY)
            fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)  # ... and another description took it
            try:
                for fn in (lambda: m.guarded_mkdir(held, self.backups / 'A'),
                           lambda: m.guarded_aux(held, self.log, b'x', append=True)):
                    with self.assertRaises(m.Refused) as cm:
                        fn()
                    self.assertEqual(cm.exception.args[0], 'LOCK_NOT_HELD other ' + m.LOCK_NAME)
            finally:
                os.close(other)
        self.assertFalse(self.files_written_by('A'))
        self.assertEqual(self.log.read_text(), '')

    def test_39_operation_record_first_and_last_and_harness_writes_guarded(self):
        self.provision_lock()
        calls = []
        orig = {k: getattr(m, k) for k in ('guarded_write', 'guarded_mkdir', 'guarded_aux')}
        def rec(kind):
            def f(lock, path, *a, **kw):
                calls.append((kind, P(path).name, kw.get('record', False)))
                return orig[kind](lock, path, *a, **kw)
            return f
        try:
            for k in orig:
                setattr(m, k, rec(k))
            import argparse
            m.job(argparse.Namespace(backups=str(self.backups), registry=str(self.registry_path), name='A',
                                     log=str(self.log), controller=str(self.controller), ready=str(self.tmp / 'r'),
                                     mode='global', hold=0.0, crash=None))
        finally:
            for k, v in orig.items():
                setattr(m, k, v)
        self.assertEqual(calls[0], ('guarded_write', m.OPERATION, False))
        self.assertEqual(calls[-1], ('guarded_write', m.OPERATION, True))
        self.assertEqual([c[0] for c in calls[1:-1]],
                         ['guarded_aux', 'guarded_mkdir', 'guarded_write', 'guarded_aux', 'guarded_write', 'guarded_aux'])
        self.assertEqual(json.loads((self.backups / m.OPERATION).read_text())['status'], 'DONE')
        with self.glock('B') as held:
            with self.assertRaises(m.Refused) as cm:
                m.guarded_aux(held, self.tmp / 'r2', b'x')
            self.assertEqual(cm.exception.args[0], 'OPERATION_NOT_RECORDED')
        self.assertFalse((self.tmp / 'r2').exists())


class R2RetirementScan(RetirementBase):
    """Review r2 major 3: an inventory that only names the archive, or a controller identity not taken from the
    pre-move manifest, is not a pass."""
    def test_40_archive_as_copy_root_and_identity_mismatch(self):
        src, record = self.make_entry()
        dst = self.retire(src)
        restore = self.tmp / 'restore'
        restore.mkdir()
        for roots in ([dst], [dst / 'controller']):
            ok, findings = m.verify_retirement(record, dst, copy_roots=roots)
            self.assertFalse(ok)
            self.assertIn('COPY_ROOT_IS_ARCHIVE ' + str(roots[0]), findings)
            self.assertIn('COPY_INVENTORY_NOT_SCANNED', findings)
        (self.tmp / 'deploy-staging').mkdir()
        ok, findings = m.verify_retirement({**record, 'controllers': ['f' * 64]}, dst,
                                           copy_roots=[self.tmp / 'deploy-staging'], restore_dir=restore)
        self.assertEqual((ok, findings), (False, ['CONTROLLER_IDENTITY_MISMATCH']))
        ok, findings = m.verify_retirement({**record, 'controller_paths': ['state.json']}, dst,
                                           copy_roots=[self.tmp / 'deploy-staging'])
        self.assertIn('CONTROLLER_IDENTITY_MISMATCH', findings)


class R2SwitchAndRollback(RetirementBase):
    """Review r2 major 4: switch-over is fenced too; a verification error still rolls back; ROLLED_BACK is written
    only when the original state is proven back, else a non-terminal ROLLBACK_FAILED blocks everyone."""
    def setUp(self):
        super().setUp()
        box = self.tmp / 'retired-box'
        box.mkdir()
        os.chmod(box, 0o700)
        (self.tmp / 'deploy-staging').mkdir()
        (self.tmp / 'restore').mkdir()
        self.provision_lock()
        self.set_registry({'retire-op': 'RETAINED_GLOBAL_LOCK', 'A': 'RETAINED_GLOBAL_LOCK',
                           'old-v3': {'class': 'LEGACY_PENDING_RETIREMENT', 'lock': 'old-v3.command.lock'}})
        (self.backups / 'old-v3.command.lock').touch()

    def retire(self, fault):
        src, record = self.make_entry()
        with self.fence({}) as fence:
            out = m.retire_under_fence(fence, record, self.tmp / 'retired-box', [self.tmp / 'deploy-staging'],
                                       self.tmp / 'restore', fault=fault)
        return src, record, out

    def test_41_verification_error_still_rolls_back(self):
        def boom(*a, **kw):
            raise OSError('fixture fault')
        src, record, (status, findings) = self.retire({'verify': boom})
        self.assertEqual((status, findings), ('ROLLED_BACK', ['VERIFY_ERROR OSError']))
        self.assertEqual(m.diff(record['manifest'], m.manifest(src)), [])
        self.assertEqual(json.loads((self.backups / m.OPERATION).read_text())['status'], 'ROLLED_BACK')

    def test_42_rollback_mismatch_is_not_terminal(self):
        def tamper(path):
            (path / 'state.json').write_text('{"status":"CHANGED"}')
        src, record, (status, findings) = self.retire({'verify': lambda *a, **kw: (False, ['FIXTURE_FAIL']),
                                                       'after_rollback': tamper})
        self.assertEqual(status, 'ROLLBACK_FAILED')
        self.assertEqual(findings, ['FIXTURE_FAIL', 'ROLLBACK_MISMATCH state.json sha256'])
        rec = json.loads((self.backups / m.OPERATION).read_text())
        self.assertEqual(rec['status'], 'ROLLBACK_FAILED')
        self.assertEqual(self.run_job('A')[1]['reason'], 'PRIOR_OPERATION_INCOMPLETE operation ROLLBACK_FAILED')
        with self.assertRaises(m.Refused):
            with self.fence({}):
                pass

    def test_43_switch_over_inside_fence(self):
        target = self.tmp / 'packages' / 'A' / 'controller.py'
        target.parent.mkdir(parents=True)
        target.write_bytes(b'old controller\n')
        old = m.sha256(target)
        with self.fence({}) as fence:
            self.assertEqual(self.run_job('old-v3', '--mode', 'legacy')[1]['reason'], 'ATTEMPT_LOCK_BUSY old-v3')
            self.assertEqual(self.run_job('A')[1]['reason'], 'LOCK_BUSY')
            with self.assertRaises(m.Refused) as cm:
                m.switch_under_fence(fence, target, b'new\n', 'e' * 64)
            self.assertEqual(cm.exception.args[0], 'PRE_SWITCH_DRIFT')
            self.assertFalse((self.backups / m.OPERATION).exists())
            self.assertEqual(m.switch_under_fence(fence, target, b'new controller\n', old), ('SWITCHED', []))
        self.assertEqual(target.read_bytes(), b'new controller\n')
        new = m.sha256(target)
        with self.fence({}) as fence:
            self.assertEqual(m.switch_under_fence(fence, target, b'third\n', new, fault={'verify': lambda: False}),
                             ('ROLLED_BACK', ['SWITCH_VERIFY_FAILED']))
        self.assertEqual(m.sha256(target), new)
        with self.fence({}) as fence:
            out = m.switch_under_fence(fence, target, b'third\n', new, fault={
                'verify': lambda: False, 'after_rollback': lambda t: t.write_bytes(b'drift\n')})
        self.assertEqual(out, ('ROLLBACK_FAILED', ['SWITCH_VERIFY_FAILED', 'ROLLBACK_SHA_MISMATCH']))
        self.assertEqual(self.run_job('A')[1]['reason'], 'PRIOR_OPERATION_INCOMPLETE operation ROLLBACK_FAILED')


if __name__ == '__main__':
    unittest.main(verbosity=2)
