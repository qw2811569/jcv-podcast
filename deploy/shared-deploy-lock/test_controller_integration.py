#!/usr/bin/env python3
"""JP-107 x #196: the sealed controller's real Native lock/process checks under the real wrapper.

    python3 -B deploy/shared-deploy-lock/test_controller_integration.py

The controller is imported from a sealed package built from Git (so lockcheck
is executed only from its sealed bytes); its Native backend is pointed at the
synthetic drill fixture root and only authorize(), lock(), shared_lock(),
holders() and controllers() are exercised -- no guard, no systemd, no state.
Linux and passwordless sudo (root-written trust anchor) required; otherwise
skipped (not verified).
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
REPO = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(1, str(REPO / 'deploy/prod-controller'))
import drill  # noqa: E402

LINUX = sys.platform.startswith('linux') and os.path.isdir('/proc/self/fd')
SUDO = LINUX and drill.sudo_ok()
PROBE = r'''import json, os, pathlib, sys
sys.dont_write_bytecode = True
if sys.argv[1:] == ['close-attestation']:
    os.close(4)  # the holder's attestation is no longer reachable from this process
sys.path.insert(0, {package!r})
import controller as c
b = c.Native.__new__(c.Native)
b.root = pathlib.Path({root!r}); b.node = pathlib.Path({node!r}); b.env = dict(os.environ)
out = {{'shared_dir': str(c.SHARED)}}
try:
    out['anchor'] = sorted(b.authorize())
except Exception as e:
    out['anchor_error'] = str(e)
proof, chain = b.shared_lock()
out.update(shared=proof['status'], reason=proof.get('reason'), attested=proof.get('attested'), install_root_owned=proof.get('install_root_owned'),
           chain=sorted(chain), lock=b.lock()['status'], holders=b.holders(), controllers=b.controllers(), pid=os.getpid())
pathlib.Path({marker!r}).write_text(json.dumps(out))
'''


@unittest.skipUnless(SUDO, 'needs Linux /proc and passwordless sudo for the root-written trust anchor; not run means not verified')
class ControllerUnderSharedLock(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import build_package
        cls.tmp = tempfile.mkdtemp(prefix='jp107c-', dir=os.environ.get('JP107_TMP') or tempfile.gettempdir())
        build_package.build(Path(cls.tmp) / 'controller')
        cls.base = drill.install_root_owned(Path(cls.tmp) / 'controller')  # owner-approved root-owned premise
        cls.package = cls.base / 'controller'

    @classmethod
    def tearDownClass(cls):
        drill.uninstall(cls.base)
        subprocess.run(['rm', '-rf', cls.tmp])

    def setUp(self):
        self.work = tempfile.mkdtemp(prefix='w-', dir=self.tmp)  # user-owned temp (the package itself is root-owned)
        self.fx = drill.Fixture(os.path.join(self.work, 'fx'), self.package, REPO)
        self.fx.build()
        probe_dir = Path(self.work) / 'probe'
        probe_dir.mkdir()
        self.marker = self.fx.markers / 'probe.json'
        # Named controller.py on purpose: the reaper's argv then names a controller.py too.
        self.probe = drill.write(probe_dir / 'controller.py', PROBE.format(
            package=str(self.package), root=str(self.fx.root), node=drill.NODE, marker=str(self.marker)), 0o600)
        reg = self.fx.reg
        # The probe takes the controller's entry id (the lock proof binds to that entry and these exact arguments).
        reg['retained'] = [e for e in reg['retained'] if e['id'] != drill.CONTROLLER_ENTRY]
        reg['retained'].append({'id': drill.CONTROLLER_ENTRY, 'argv': [drill.PY, '-B', str(self.probe)], 'cwd': str(probe_dir),
                                'files': [drill.spec(self.probe)], 'dependencies': [], 'allowed_args': [[], ['close-attestation']]})
        self.fx.rewrite(reg)
        self.others = []

    def tearDown(self):
        for p in self.others:
            p.kill()
            p.wait()
        self.fx.cleanup()

    def lookalikes(self):
        d = Path(self.work) / 'elsewhere'
        d.mkdir()
        lane = drill.write(d / 'run-podcast-production-tick.mjs', 'setTimeout(()=>{},30000)\n', 0o600)
        other = drill.write(d / 'controller.py', 'import time\ntime.sleep(30)\n', 0o600)
        self.others += [subprocess.Popen([drill.NODE, str(lane)]), subprocess.Popen([drill.PY, str(other)])]
        time.sleep(0.5)
        return self.others[0].pid, self.others[1].pid

    def test_under_wrapper_anchored_self_held_and_only_own_chain_excluded(self):
        lane_pid, other_pid = self.lookalikes()
        r = self.fx.wrapper(drill.CONTROLLER_ENTRY)
        self.assertEqual(r['rc'], 0, r)
        out = json.loads(self.marker.read_text())
        wrapper_pid = r['status'][0]['pid']
        self.assertEqual(out['shared_dir'], str(self.package / 'shared-deploy-lock'))
        self.assertNotIn('anchor_error', out, out)
        self.assertEqual((out['shared'], out['lock']), ('HELD_BY_ANCESTOR', 'SELF_HELD'), out)
        self.assertEqual(out['attested']['entry'], drill.CONTROLLER_ENTRY)
        self.assertEqual(out['attested']['registry_sha256'], self.fx.digest)
        self.assertIn(wrapper_pid, out['chain'])
        self.assertEqual(len(out['chain']), 2, 'wrapper and reaper only')
        self.assertNotIn(wrapper_pid, out['holders'])
        self.assertIn(lane_pid, out['holders'], 'a real lane look-alike still counts')
        self.assertEqual(out['controllers'], [other_pid], 'reaper excluded, the other controller.py still counts')
        self.assertFalse(self.fx.lock.exists())

    def test_without_the_holder_attestation_the_lock_is_not_ours(self):
        r = self.fx.wrapper(drill.CONTROLLER_ENTRY, 'close-attestation')
        self.assertEqual(r['rc'], 0, r)
        out = json.loads(self.marker.read_text())
        self.assertEqual(out['shared'], 'UNPROVEN')
        self.assertNotEqual(out['lock'], 'SELF_HELD')

    def test_without_wrapper_no_anchor_nothing_is_self_held_and_no_authorization(self):
        env = {k: v for k, v in self.fx.env().items() if k != 'JCV_SHARED_DEPLOY_REGISTRY'}
        p = subprocess.run([drill.PY, '-B', str(self.probe)], capture_output=True, text=True, env=env)
        self.assertEqual(p.returncode, 0, p.stderr)
        out = json.loads(self.marker.read_text())
        self.assertEqual((out['shared'], out['lock'], out['chain']), ('UNPROVEN', 'ABSENT', []))
        self.assertIn('REGISTRY_LOCATION_REQUIRED', out['anchor_error'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
