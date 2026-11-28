#!/usr/bin/env python3
"""JP-107 shared deploy lock: isolated regressions (synthetic fixture only).

    python3 -B deploy/shared-deploy-lock/test_shared_deploy_lock.py

Linux only (needs /proc and prctl).  Tests that start the real wrapper need a
root-written trust anchor and therefore passwordless sudo (isolated VM / CI
runner); without it they are skipped, i.e. not verified.  The tools run from a
sealed controller package built from Git into a temp directory.  Needs node and
the repo's npm dependencies (the drill imports the real tick module).
"""
import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(1, str(REPO / 'deploy/prod-controller'))
import drill  # noqa: E402
import fence  # noqa: E402
import lockcheck  # noqa: E402

LINUX = sys.platform.startswith('linux') and os.path.isdir('/proc/self/fd')
SUDO = LINUX and drill.sudo_ok()
PACKAGE = None
TMP = None


BASE = None


def setUpModule():
    """Sealed package built from Git into a temp dir (no root-owned install is required: JP-107 r5)."""
    global PACKAGE, TMP, BASE
    if not LINUX:
        return
    import build_package
    TMP = tempfile.mkdtemp(prefix='jp107p-', dir=os.environ.get('JP107_TMP') or tempfile.gettempdir())
    PACKAGE = Path(TMP) / 'controller'
    build_package.build(PACKAGE)
    if SUDO:  # owner-approved premise: the wrapper/controller only run from a root-owned install
        BASE = drill.install_root_owned(PACKAGE)
        PACKAGE = BASE / 'controller'


def tearDownModule():
    if BASE:
        drill.uninstall(BASE)
    if TMP:
        subprocess.run(['rm', '-rf', TMP])


@unittest.skipUnless(LINUX, 'Linux /proc and prctl required; not run means not verified')
class Pure(unittest.TestCase):
    def test_lockcheck_states(self):
        d = Path(tempfile.mkdtemp(dir=TMP))
        (d / 'podcast/data').mkdir(parents=True)
        lock = d / lockcheck.LOCK_REL
        wrapper = str(PACKAGE / 'shared-deploy-lock/deploy-staged.mjs')
        self.assertEqual(lockcheck.held_by_ancestor(str(d), wrapper)['status'], 'ABSENT')
        other = subprocess.Popen([drill.PY, '-c', 'import time;time.sleep(30)'])
        try:
            lock.write_text(f'{other.pid}\n')
            self.assertEqual(lockcheck.held_by_ancestor(str(d), wrapper)['status'], 'HELD_BY_OTHER')
            lock.write_text('garbage\n')
            self.assertEqual(lockcheck.held_by_ancestor(str(d), wrapper)['reason'], 'LOCK_CONTENT')
            lock.write_text(f'{os.getpid()}\n')
            out = subprocess.run([drill.PY, '-B', str(HERE / 'lockcheck.py'), str(d), wrapper], capture_output=True, text=True)
            self.assertEqual(json.loads(out.stdout)['reason'], 'HOLDER_NOT_REGISTERED_WRAPPER')
        finally:
            other.kill()
            other.wait()

    def test_wrapper_operation_parse_is_exact(self):
        argv = ['node', '/p/deploy-staged.mjs', '--registry', 'r.json', '--entry', 'e', '--', 'a', 'b']
        self.assertEqual(lockcheck._wrapper_operation(argv, '/w'), ('/w/r.json', 'e', ['a', 'b']))
        for bad in (argv[:4], argv[:2] + ['--entry', 'e', '--entry', 'f', '--registry', 'r'], argv[:2] + ['--x', 'y'] + argv[2:]):
            self.assertIsNone(lockcheck._wrapper_operation(bad, '/w'))

    def test_reaper_waits_for_session_leaver_and_reports_only_on_its_private_fd(self):
        code = 'import os,time\nif os.fork()==0:\n    os.setsid();time.sleep(1.2);os._exit(0)\nimport sys;sys.exit(3)\n'
        r, w = os.pipe()
        t = time.monotonic()
        p = subprocess.Popen(['/bin/bash', '-c', 'exec 3>&"$JP107_FD"; exec "$@"', '_', drill.PY, '-B', str(HERE / 'reaper.py'), drill.PY, '-c', code],
                             pass_fds=(w,), env={**os.environ, 'JP107_FD': str(w)},
                             stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        os.close(w)
        out, err = p.communicate(timeout=30)
        report = os.read(r, 100)
        os.close(r)
        self.assertEqual(p.returncode, 3, err)
        self.assertGreaterEqual(time.monotonic() - t, 1.1)
        self.assertEqual(report, b'REAPED_ALL 3\n')

    def test_scope_is_bound_to_registry_batch_and_snapshot(self):
        reg = {'_digest': 'a' * 64, 'retire_batches': [{'batch': 1, 'entries': [
            {'id': 'x', 'dir': '/d/x', 'dir_mode': '0700'}, {'id': 'y', 'dir': '/d/y', 'dir_mode': '0700', 'requires_root': True}]}]}
        snap = [{'id': 'x', 'dir': '/d/x', 'dev': 1, 'ino': 2, 'mode': '0700'}, {'id': 'y', 'dir': '/d/y', 'dev': 1, 'ino': 3, 'mode': '0700'}]
        start = {'event': 'APPLY_START', 'registry_sha256': 'a' * 64, 'batch': 1, 'snapshot': snap}
        good = {'event': 'FENCE_INTENT', 'id': 'x', 'dir': '/d/x', 'dev': 1, 'ino': 2, 'before_mode': '0700'}
        self.assertEqual(len(fence.bound_intents(reg, [start, good])[0]), 1)
        cases = {
            'JOURNAL_REGISTRY_MISMATCH': [dict(start, registry_sha256='b' * 64), good],
            'JOURNAL_SNAPSHOT_SCOPE': [dict(start, snapshot=snap[:1]), good],
            'JOURNAL_SNAPSHOT_MISMATCH': [dict(start, snapshot=[dict(snap[0], mode='0755'), snap[1]]), good],
            'JOURNAL_INTENT_NOT_APPROVED': [start, dict(good, id='y', dir='/d/y', ino=3)],
            'JOURNAL_INTENT_MISMATCH': [start, dict(good, ino=9)],
        }
        for code, rows in cases.items():
            with self.assertRaises(fence.Refused) as ctx:
                fence.bound_intents(reg, rows)
            self.assertEqual(ctx.exception.code, code)


@unittest.skipUnless(SUDO, 'needs Linux and passwordless sudo for the root-written trust anchor; not run means not verified')
class WithWrapper(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='jp107-', dir=TMP)
        self.fx = drill.Fixture(os.path.join(self.tmp, 'fx'), PACKAGE, REPO)
        self.fx.build()

    def tearDown(self):
        self.fx.cleanup()
        subprocess.run(['rm', '-rf', self.tmp])

    def add_entry(self, ident, source):
        script = drill.write(Path(self.tmp) / f'{ident}.py', source, 0o600)
        reg = self.fx.reg
        reg['retained'].append({'id': ident, 'argv': [drill.PY, str(script)], 'cwd': self.tmp,
                                'files': [drill.spec(script)], 'dependencies': [], 'allowed_args': [[]]})
        self.fx.rewrite(reg)

    def run_entry(self, ident, wait=True):
        return self.fx.wrapper(ident, wait=wait)

    def test_full_drill_sample(self):
        rows = []
        phases, failures = drill.run_sample(Path(self.tmp) / 'sample', 0, rows.append, PACKAGE, REPO, controller_session=False)
        self.assertEqual(failures, [], [r for r in rows if r.get('ok') is False])
        self.assertIn('base_recovery_takes_over', phases)

    def test_signal_is_forwarded_and_lock_released_after_chain(self):
        self.add_entry('sleeper', 'import pathlib,signal,sys,time\n'
                       f'p=pathlib.Path({str(self.fx.markers)!r})\n'
                       'def h(s,f):\n    (p/"term").write_text("1");sys.exit(0)\n'
                       'signal.signal(signal.SIGTERM,h)\n(p/"up").write_text("1")\ntime.sleep(30)\n')
        proc = self.run_entry('sleeper', wait=False)
        self.assertTrue(self.fx.wait_marker('up'))
        self.assertTrue(self.fx.lock.exists())
        proc.send_signal(signal.SIGTERM)
        _, err = proc.communicate(timeout=30)
        self.assertEqual(proc.returncode, 0, err)
        self.assertTrue((self.fx.markers / 'term').exists())
        self.assertFalse(self.fx.lock.exists())
        self.assertIn('SIGNAL_FORWARDED', err)

    def test_reaper_killed_chain_unproven_lock_kept(self):
        # A descendant that left the session and closed its output outlives a killed reaper:
        # the wrapper cannot prove the chain ended, so it keeps the lock (exit 72).
        self.add_entry('detacher', 'import os,pathlib,time\n'
                       f'p=pathlib.Path({str(self.fx.markers)!r})\n'
                       'if os.fork()==0:\n    os.setsid()\n    for fd in (0,1,2):os.close(fd)\n'
                       '    (p/"gc").write_text(str(os.getpid()));time.sleep(20);os._exit(0)\n'
                       '(p/"up").write_text("1")\ntime.sleep(20)\n')
        proc = self.run_entry('detacher', wait=False)
        self.assertTrue(self.fx.wait_marker('gc') and self.fx.wait_marker('up'))
        holder = int(self.fx.lock.read_text())
        reaper = next(int(n) for n in os.listdir('/proc') if n.isdecimal() and
                      _ppid(int(n)) == holder and b'reaper.py' in Path(f'/proc/{n}/cmdline').read_bytes())
        os.kill(reaper, signal.SIGKILL)
        gc = int((self.fx.markers / 'gc').read_text())
        try:
            out, err = proc.communicate(timeout=60)
            r = self.fx.parse(proc.returncode, out, err)
            self.assertEqual(r['rc'], 72, r)
            self.assertEqual(r['status'][-1]['status'], 'CHAIN_DRAIN_UNPROVEN_LOCK_LEFT')
            self.assertFalse(any(x['status'] in ('CHAIN_DRAINED', 'LOCK_RELEASED') for x in r['status']))
            self.assertEqual(self.fx.lock.read_text(), f'{holder}\n')
        finally:
            for pid in (gc,):
                try:
                    os.kill(pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            for n in os.listdir('/proc'):  # the orphaned sleeper of the entry
                if n.isdecimal() and b'detacher.py' in _cmdline(int(n)):
                    os.kill(int(n), signal.SIGKILL)
            self.fx.lock.unlink()

    def test_unapproved_install_preload_or_unanchored_node_image_refused_before_lock(self):
        # the same sealed package outside a root-owned chain (temp copy): the approved premise refuses it
        reg = dict(self.fx.reg)
        reg['package_dir'] = os.path.realpath(TMP + '/controller')
        self.fx.rewrite(reg)
        p = subprocess.run([drill.NODE, os.path.join(reg['package_dir'], 'shared-deploy-lock/deploy-staged.mjs'), '--registry',
                            str(self.fx.w / 'registry.json'), '--entry', 'sat-2f7dde62-r7-recover'], capture_output=True, text=True, env=self.fx.env())
        self.assertEqual(p.returncode, 65)
        self.assertIn('PACKAGE_NOT_ROOT_OWNED_INSTALL', p.stderr)
        reg['package_dir'] = str(PACKAGE)
        self.fx.rewrite(reg)
        # a node preload option, then an interpreter image other than the anchored one
        p = subprocess.run([drill.NODE, str(self.fx.pkg / 'deploy-staged.mjs'), '--registry', str(self.fx.w / 'registry.json'),
                            '--entry', 'sat-2f7dde62-r7-recover'], capture_output=True, text=True,
                           env={**self.fx.env(), 'NODE_OPTIONS': '--max-old-space-size=256'})
        self.assertEqual(p.returncode, 65)
        self.assertIn('NODE_PRELOAD_NOT_ALLOWED', p.stderr)
        reg['node_sha256'] = '0' * 64
        self.fx.rewrite(reg)
        r = self.fx.wrapper('sat-2f7dde62-r7-recover')
        self.assertEqual((r['rc'], r['status'][0]['code']), (65, 'NODE_IMAGE_NOT_ANCHORED'))
        self.assertFalse(self.fx.lock.exists())

    def test_recover_sync_scope_not_proven_for_a_fenced_mount_root(self):
        # A fenced entry directory that is itself a mount root (another filesystem than its parent): syncing the
        # parent's filesystem cannot prove its mode change durable, so recover does not confirm (JP-107 r10).
        base = self.fx.entries['codex45-2931452a'][0]
        saved = {n: ((base / n).read_bytes(), os.lstat(base / n).st_mode & 0o7777) for n in ('rollback.py', 'state.json')}
        subprocess.run(['sudo', '-n', 'mount', '-t', 'tmpfs', '-o', f'mode=0700,uid={os.getuid()},gid={os.getgid()},size=1m',
                        'jp107-scope', str(base)], check=True)
        try:
            for n, (data, mode) in saved.items():
                (base / n).write_bytes(data)
                os.chmod(base / n, mode)
            self.fx.write_registry()  # the registry (and its anchor) now name the mounted inode
            s = str(self.fx.fstate)
            self.assertTrue(drill.applied(self.fx.fence('apply', '--batch', '1', '--state-dir', s, '--operation-id', 'op-b1')))
            r = self.fx.fence('recover', '--state-dir', s, '--operation-id', 'op-b1')
            out = r['stdout'][0]
            self.assertEqual(out['status'], 'RECOVER_SYNC_FAILED', out)
            self.assertIn({'id': 'codex45-2931452a', 'reason': 'SYNC_SCOPE_NOT_PROVEN'},
                          [{k: f.get(k) for k in ('id', 'reason')} for f in out['sync_failures']])
            self.assertEqual(os.lstat(base).st_mode & 0o7777, 0, 'the fence itself stays in place')
        finally:
            os.chmod(base, 0o700)
            subprocess.run(['sudo', '-n', 'umount', str(base)], check=False)

    def test_lock_replaced_by_someone_else_is_left_in_place(self):
        lock = str(self.fx.lock)
        self.add_entry('replacer', f'import os\nos.unlink({lock!r})\nfd=os.open({lock!r},os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)\nos.write(fd,b"1\\n")\n')
        r = self.run_entry('replacer')
        self.assertEqual(r['rc'], 70, r)
        self.assertEqual(r['status'][-1]['status'], 'LOCK_IDENTITY_CHANGED_LEFT_IN_PLACE')
        self.assertEqual(self.fx.lock.read_text(), '1\n')

    def test_wrapper_outside_package_and_lock_module_drift_refused_before_lock(self):
        copy = Path(self.tmp) / 'deploy-staged.mjs'
        copy.write_bytes((self.fx.pkg / 'deploy-staged.mjs').read_bytes())
        p = subprocess.run([drill.NODE, str(copy), '--registry', str(self.fx.w / 'registry.json'), '--entry', 'sat-2f7dde62-r7-recover'],
                           capture_output=True, text=True, env=self.fx.env())
        self.assertEqual(p.returncode, 65)
        self.assertIn('WRAPPER_NOT_FROM_PACKAGE', p.stderr)
        mod = self.fx.root / 'podcast/tools/lib/production-lock.mjs'
        mod.write_text(mod.read_text() + '\n// drift\n')
        r = self.fx.wrapper('sat-2f7dde62-r7-recover')
        self.assertEqual((r['rc'], r['status'][0]['code']), (65, 'LOCK_MODULE_MISMATCH'))
        self.assertFalse(self.fx.lock.exists())

    def test_unfence_live_identity_check_keeps_every_fence_when_a_fenced_dir_was_altered(self):
        s = str(self.fx.fstate)
        self.assertTrue(drill.applied(self.fx.fence('apply', '--batch', '2', '--state-dir', s, '--operation-id', 'op-b2')))
        v3 = self.fx.entries['v3-2ce3ba0c'][0]
        os.chmod(v3, 0o500)
        try:
            r = self.fx.fence('unfence', '--state-dir', s, '--operation-id', 'op-b2')
            self.assertEqual((r['stdout'][0]['status'], r['stdout'][0]['code']), ('UNFENCE_REFUSED', 'LIVE_MODE_UNEXPECTED'), r)
            self.assertEqual(os.stat(self.fx.entries['jp58-v5'][0]).st_mode & 0o7777, 0)
        finally:
            os.chmod(v3, 0)
        r = self.fx.fence('unfence', '--state-dir', s, '--operation-id', 'op-b2')
        self.assertEqual(r['stdout'][0]['status'], 'UNFENCED', r)


def _ppid(pid):
    try:
        t = Path(f'/proc/{pid}/stat').read_text()
        return int(t[t.rindex(')') + 2:].split()[1])
    except (OSError, ValueError):
        return -1


def _cmdline(pid):
    try:
        return Path(f'/proc/{pid}/cmdline').read_bytes()
    except OSError:
        return b''


if __name__ == '__main__':
    unittest.main(verbosity=2)
