#!/usr/bin/env python3
"""JP-107 x #196: the reviewed controller's real Native lock/process checks under the real wrapper.

    python3 -B deploy/shared-deploy-lock/test_controller_integration.py

Synthetic fixture only (drill.Fixture); the controller module is imported, its
Native backend is pointed at the fixture root, and only lock(), shared_lock(),
holders() and controllers() are exercised -- no guard, no systemd, no state.
Linux only; elsewhere skipped (not verified).
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import drill  # noqa: E402

LINUX = sys.platform.startswith('linux') and os.path.isdir('/proc/self/fd')
PROBE = r'''import json, os, pathlib, sys
sys.path.insert(0, {controller_dir!r})
import controller as c
c.SHARED = pathlib.Path({pkg!r})          # package layout: SHARED = HERE/shared-deploy-lock
b = c.Native.__new__(c.Native)
b.root = pathlib.Path({root!r}); b.node = pathlib.Path({node!r}); b.env = dict(os.environ)
proof, chain = b.shared_lock()
out = {{'shared': proof['status'], 'chain': sorted(chain), 'lock': b.lock()['status'],
       'holders': b.holders(), 'controllers': b.controllers(), 'pid': os.getpid()}}
pathlib.Path({marker!r}).write_text(json.dumps(out))
'''


@unittest.skipUnless(LINUX, 'Linux /proc and prctl required; not run means not verified')
class ControllerUnderSharedLock(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='jp107c-', dir=os.environ.get('JP107_TMP') or tempfile.gettempdir())
        self.fx = drill.Fixture(os.path.join(self.tmp, 'fx'))
        self.fx.build()
        probe_dir = self.fx.pkg / 'probe'
        probe_dir.mkdir()
        self.marker = self.fx.markers / 'probe.json'
        # Named controller.py on purpose: the reaper's argv then names a controller.py too.
        self.probe = drill.write(probe_dir / 'controller.py', PROBE.format(
            controller_dir=str(HERE.parent / 'prod-controller'), pkg=str(self.fx.pkg), root=str(self.fx.root),
            node=drill.NODE, marker=str(self.marker)), 0o600)
        reg = self.fx.reg
        reg['retained'].append({'id': 'controller-probe', 'argv': [drill.PY, str(self.probe)], 'cwd': str(probe_dir),
                                'files': [drill.spec(self.probe)], 'dependencies': [], 'allowed_args': [[]]})
        self.fx.rewrite(reg)
        self.others = []

    def tearDown(self):
        for p in self.others:
            p.kill()
            p.wait()
        self.fx.cleanup()
        subprocess.run(['rm', '-rf', self.tmp])

    def lookalikes(self):
        d = Path(self.tmp) / 'elsewhere'
        d.mkdir()
        lane = drill.write(d / 'run-podcast-production-tick.mjs', 'setTimeout(()=>{},30000)\n', 0o600)
        other = drill.write(d / 'controller.py', 'import time\ntime.sleep(30)\n', 0o600)
        self.others += [subprocess.Popen([drill.NODE, str(lane)]), subprocess.Popen([drill.PY, str(other)])]
        time.sleep(0.5)
        return self.others[0].pid, self.others[1].pid

    def test_under_wrapper_self_held_and_only_own_chain_excluded(self):
        lane_pid, other_pid = self.lookalikes()
        r = self.fx.wrapper('controller-probe')
        self.assertEqual(r['rc'], 0, r)
        out = json.loads(self.marker.read_text())
        wrapper_pid = r['status'][0]['pid']
        self.assertEqual((out['shared'], out['lock']), ('HELD_BY_ANCESTOR', 'SELF_HELD'))
        self.assertIn(wrapper_pid, out['chain'])
        self.assertEqual(len(out['chain']), 2, 'wrapper and reaper only')
        self.assertNotIn(wrapper_pid, out['holders'])
        self.assertIn(lane_pid, out['holders'], 'a real lane look-alike still counts')
        self.assertEqual(out['controllers'], [other_pid], 'reaper excluded, the other controller.py still counts')
        self.assertFalse(self.fx.lock.exists())

    def test_without_wrapper_nothing_is_self_held(self):
        p = subprocess.run([drill.PY, '-B', str(self.probe)], capture_output=True, text=True, env=self.fx.env())
        self.assertEqual(p.returncode, 0, p.stderr)
        out = json.loads(self.marker.read_text())
        self.assertEqual((out['shared'], out['lock'], out['chain']), ('ABSENT', 'ABSENT', []))


if __name__ == '__main__':
    unittest.main(verbosity=2)
