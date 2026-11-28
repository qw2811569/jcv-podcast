#!/usr/bin/env python3
"""JP-107 shared deploy lock: isolated regressions (synthetic fixture only).

    python3 deploy/shared-deploy-lock/test_shared_deploy_lock.py

Linux only (needs /proc and prctl); elsewhere every test is skipped, never
passed.  Needs node and the repo's npm dependencies (the drill imports the
real tick module for busyLockReport).  Writes only under a temp directory.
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
sys.path.insert(0, str(HERE))
import drill  # noqa: E402
import lockcheck  # noqa: E402

LINUX = sys.platform.startswith('linux') and os.path.isdir('/proc/self/fd')


def short_tmp():
    base = os.environ.get('JP107_TMP') or tempfile.gettempdir()
    return tempfile.mkdtemp(prefix='jp107-', dir=base)


@unittest.skipUnless(LINUX, 'Linux /proc and prctl required; not run means not verified')
class SharedDeployLock(unittest.TestCase):
    def setUp(self):
        self.tmp = short_tmp()
        self.fx = drill.Fixture(os.path.join(self.tmp, 'fx'))
        self.fx.build()

    def tearDown(self):
        self.fx.cleanup()
        subprocess.run(['rm', '-rf', self.tmp])

    def add_entry(self, ident, source, allowed=None):
        script = drill.write(self.fx.pkg / f'{ident}.py', source, 0o600)
        reg = self.fx.reg
        reg['retained'].append({'id': ident, 'argv': [drill.PY, str(script)], 'cwd': str(self.fx.pkg),
                                'files': [drill.spec(script)], 'dependencies': [], 'allowed_args': allowed or [[]]})
        self.fx.rewrite(reg)

    def test_full_drill_sample(self):
        rows = []
        phases, failures = drill.run_sample(Path(self.tmp) / 'sample', 0, rows.append)
        self.assertEqual(failures, [], [r for r in rows if r.get('ok') is False])
        self.assertIn('base_recovery_takes_over', phases)

    def test_signal_is_forwarded_and_lock_released_after_chain(self):
        self.add_entry('sleeper', 'import pathlib,signal,sys,time\n'
                       f'p=pathlib.Path({str(self.fx.markers)!r})\n'
                       'def h(s,f):\n    (p/"term").write_text("1");sys.exit(0)\n'
                       'signal.signal(signal.SIGTERM,h)\n(p/"up").write_text("1")\ntime.sleep(30)\n')
        proc = subprocess.Popen([drill.NODE, str(self.fx.pkg / 'deploy-staged.mjs'), '--registry', str(self.fx.w / 'registry.json'),
                                 '--registry-sha256', self.fx.digest, '--entry', 'sleeper'], stderr=subprocess.PIPE, text=True, env=self.fx.env())
        self.assertTrue(self.fx.wait_marker('up'))
        self.assertTrue(self.fx.lock.exists())
        proc.send_signal(signal.SIGTERM)
        _, err = proc.communicate(timeout=30)
        self.assertEqual(proc.returncode, 0, err)
        self.assertTrue((self.fx.markers / 'term').exists())
        self.assertFalse(self.fx.lock.exists())
        self.assertIn('SIGNAL_FORWARDED', err)

    def test_lock_replaced_by_someone_else_is_left_in_place(self):
        lock = str(self.fx.lock)
        self.add_entry('replacer', f'import os\nos.unlink({lock!r})\nfd=os.open({lock!r},os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)\nos.write(fd,b"1\\n")\n')
        r = self.fx.wrapper('replacer')
        self.assertEqual(r['rc'], 70, r)
        self.assertEqual(r['status'][-1]['status'], 'LOCK_IDENTITY_CHANGED_LEFT_IN_PLACE')
        self.assertEqual(self.fx.lock.read_text(), '1\n')

    def test_unregistered_wrapper_copy_and_lock_module_drift_refused_before_lock(self):
        copy = self.fx.w / 'copy.mjs'
        copy.write_bytes((self.fx.pkg / 'deploy-staged.mjs').read_bytes())
        p = subprocess.run([drill.NODE, str(copy), '--registry', str(self.fx.w / 'registry.json'), '--registry-sha256', self.fx.digest,
                            '--entry', 'sat-2f7dde62-r7-recover'], capture_output=True, text=True, env=self.fx.env())
        self.assertEqual(p.returncode, 65)
        self.assertIn('WRAPPER_NOT_REGISTERED', p.stderr)
        mod = self.fx.root / 'podcast/tools/lib/production-lock.mjs'
        mod.write_text(mod.read_text() + '\n// drift\n')
        r = self.fx.wrapper('sat-2f7dde62-r7-recover')
        self.assertEqual((r['rc'], r['status'][0]['code']), (65, 'LOCK_MODULE_MISMATCH'))
        self.assertFalse(self.fx.lock.exists())

    def test_lockcheck_states(self):
        root, wrapper = str(self.fx.root), str(self.fx.pkg / 'deploy-staged.mjs')
        self.assertEqual(lockcheck.held_by_ancestor(root, wrapper)['status'], 'ABSENT')
        other = subprocess.Popen([drill.PY, '-c', 'import time;time.sleep(30)'])
        try:
            self.fx.lock.write_text(f'{other.pid}\n')
            self.assertEqual(lockcheck.held_by_ancestor(root, wrapper)['status'], 'HELD_BY_OTHER')
            self.fx.lock.write_text('garbage\n')
            self.assertEqual(lockcheck.held_by_ancestor(root, wrapper)['reason'], 'LOCK_CONTENT')
            # Our own pid is an ancestor of a child, but we are not the registered wrapper.
            self.fx.lock.write_text(f'{os.getpid()}\n')
            out = subprocess.run([drill.PY, str(HERE / 'lockcheck.py'), root, wrapper], capture_output=True, text=True)
            self.assertEqual(json.loads(out.stdout)['reason'], 'HOLDER_NOT_REGISTERED_WRAPPER')
        finally:
            other.kill()
            other.wait()
            self.fx.lock.unlink()

    def test_reaper_waits_for_descendant_that_left_the_session(self):
        code = 'import os,time\nif os.fork()==0:\n    os.setsid();time.sleep(1.2);os._exit(0)\n'
        t = time.monotonic()
        p = subprocess.run([drill.PY, str(HERE / 'reaper.py'), drill.PY, '-c', code], capture_output=True, text=True, timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertGreaterEqual(time.monotonic() - t, 1.1)

    def test_rollback_precheck_keeps_every_fence_when_a_fenced_dir_was_altered(self):
        s = str(self.fx.fstate)
        self.assertEqual(self.fx.fence('apply', '--batch', '2', '--state-dir', s, '--operation-id', 'op-b2')['rc'], 0)
        v3 = self.fx.entries['v3-2ce3ba0c'][0]
        os.chmod(v3, 0o500)
        try:
            r = self.fx.fence('rollback', '--state-dir', s, '--operation-id', 'op-b2')
            self.assertEqual(r['stdout'][0]['status'], 'ROLLBACK_FAILED')
            self.assertEqual(r['stdout'][0]['reason'], 'PRECHECK_FAILED_FENCES_KEPT')
            self.assertEqual(os.stat(self.fx.entries['jp58-v5'][0]).st_mode & 0o7777, 0)
        finally:
            os.chmod(v3, 0)
        r = self.fx.fence('rollback', '--state-dir', s, '--operation-id', 'op-b2')
        self.assertEqual(r['stdout'][0]['status'], 'ROLLED_BACK', r)


if __name__ == '__main__':
    unittest.main(verbosity=2)
