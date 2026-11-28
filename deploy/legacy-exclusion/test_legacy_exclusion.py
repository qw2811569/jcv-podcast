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
        self.tmp = P(tempfile.mkdtemp(prefix='jp106-'))
        (self.tmp / m.FIXTURE_MARKER).write_text('fixture\n')
        self.backups = self.tmp / 'deploy-backups'
        self.backups.mkdir()
        self.log = self.tmp / 'events.jsonl'
        self.log.touch()
        self.registry_path = self.tmp / 'registry.json'
        self.set_registry({'A': 'RETAINED_GLOBAL_LOCK', 'B': 'RETAINED_GLOBAL_LOCK'})

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def set_registry(self, entries):
        self.registry = {'entries': {k: {'class': v} for k, v in entries.items()}}
        self.registry_path.write_text(json.dumps(self.registry))

    def provision_lock(self):
        lock = self.backups / m.LOCK_NAME
        lock.touch(mode=0o644)
        return lock

    def spawn(self, name, *extra):
        return subprocess.Popen([sys.executable, MODEL, 'job', '--backups', str(self.backups), '--registry',
                                 str(self.registry_path), '--name', name, '--log', str(self.log), *extra],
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
                with m.GlobalDeployLock(self.backups, self.registry, 'probe'):
                    if a.poll() is not None:
                        raise m.Refused('LOCK_BUSY')  # A finished between poll and acquire: allowed
                    self.fail('acquired while A still running')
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
        a = self.spawn('A', '--hold', '0.2', '--ready', str(ready), '--crash')
        a.communicate(timeout=30)
        self.assertEqual(a.returncode, -9)
        code, out = self.run_job('B')
        self.assertEqual((code, out['reason']), (3, 'PRIOR_OPERATION_INCOMPLETE A INSTALLING'))
        self.assertFalse(self.files_written_by('B'))
        # Owner review (not this job) records the outcome; only then the next job may proceed.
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
        with m.GlobalDeployLock(self.backups, self.registry, 'A') as held:
            (self.backups / 'A').mkdir()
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
            # Second line of defence: B still refuses because A's state is in flight.
            with self.assertRaises(m.Refused) as cm:
                with m.GlobalDeployLock(self.backups, self.registry, 'B'):
                    self.fail('B acquired during A')
            self.assertEqual(cm.exception.args[0], 'PRIOR_OPERATION_INCOMPLETE A INSTALLING')
            with self.assertRaises(m.Refused) as cm:
                m.guarded_write(held, self.backups / 'A' / 'state.json', b'{"status":"DONE"}')
            self.assertEqual(cm.exception.args[0], 'LOCK_REPLACED')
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


class Retirement(Fixture):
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
                  'controllers': [m.sha256(src / 'controller' / 'controller.py')]}
        return src, record

    def retire(self, src):
        retired = self.tmp / 'retired'
        retired.mkdir(exist_ok=True)
        os.chmod(retired, 0o700)
        dst = retired / src.name
        os.rename(src, dst)  # same filesystem: preserves inode, mode, owner, mtime
        return dst

    def test_12_preserved_and_restorable(self):
        src, record = self.make_entry()
        dst = self.retire(src)
        restore = self.tmp / 'restore'
        restore.mkdir()
        ok, findings = m.verify_retirement(record, dst, copy_roots=[], restore_dir=restore)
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

    def test_14_original_or_executable_copy_still_runnable(self):
        src, record = self.make_entry()
        staging = self.tmp / 'deploy-staging' / 'old-v3'
        (staging / 'controller').mkdir(parents=True)
        shutil.copy2(src / 'controller' / 'controller.py', staging / 'controller' / 'controller.py')
        archive = self.tmp / 'retired' / 'old-v3'
        shutil.copytree(src, archive, symlinks=True)  # copy without removing the original = not retired
        os.chmod(archive.parent, 0o755)  # container traversable by the operator
        ok, findings = m.verify_retirement(record, archive, copy_roots=[self.tmp / 'deploy-staging'])
        self.assertFalse(ok)
        self.assertIn('ORIGINAL_STILL_PRESENT ' + str(src), findings)
        self.assertIn('EXECUTABLE_COPY_REMAINS ' + str(staging / 'controller' / 'controller.py'), findings)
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
        self.assertEqual(m.classify_entry(row), ['DEPENDENCY_UNKNOWN', 'RETIREMENT_NOT_VERIFIED',
                                                 'EXECUTABLE_PATH_NOT_EXCLUDED', 'OPERATOR_AUTHORITY_NOT_REVOKED'])
        keep = {'decision': 'retain', 'readable': True, 'lock_contract': 'command.lock', 'status': 'DRAINED'}
        self.assertEqual(m.classify_entry(keep), ['NOT_UNDER_GLOBAL_LOCK lock=command.lock',
                                                  'OPERATOR_AUTHORITY_UNKNOWN', 'NON_TERMINAL_STATE DRAINED'])

    def test_17_sat_dependency_blocks_retirement(self):
        row = {'decision': 'retire', 'readable': True, 'current_service_dependency': True, 'retirement_verified': True,
               'executable_paths_remaining': False, 'operator_authority': 'revoked'}
        self.assertEqual(m.classify_entry(row), ['CURRENT_SERVICE_DEPENDS'])

    def test_18_fully_evidenced_set_is_only_a_candidate(self):
        inv = {'entry_set_closed_source': 'owner-attested receipt (fixture)', 'entries': {
            'old': {'decision': 'retire', 'readable': True, 'current_service_dependency': False,
                    'retirement_verified': True, 'executable_paths_remaining': False, 'operator_authority': 'revoked'},
            'new': {'decision': 'retain', 'readable': True, 'global_lock_verified': True,
                    'operator_authority': 'known', 'status': 'DEPLOYED_VERIFIED'}}}
        v = m.classify(inv)
        self.assertEqual(v, {'verdict': 'GO-CANDIDATE', 'retained': ['new'], 'blockers': {}})


if __name__ == '__main__':
    unittest.main(verbosity=2)
