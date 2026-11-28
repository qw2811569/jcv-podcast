#!/usr/bin/env python3
"""JP-107 isolated drill: synthetic fixture, real OS lock, tools from a verified sealed package.

Everything here is synthetic.  Directory names follow the 15:44 / 10:44
read-only receipts so the batches can be traced, but no file content, SHA,
mode or owner below is production evidence, and no timing here is a
production timing.

    python3 drill.py --package <sealed controller dir> --repo <checkout at the same commit> --work <dir> [--samples 3] [--log <jsonl>]

The tools (deploy-staged.mjs, reaper.py, lockcheck.py, fence.py) are run from
<package>/shared-deploy-lock after every seal.json artifact is checked; the
repo is only read for the BASE lock module (checked against the registry) and
the real tick module (busyLockReport).  The trust anchor is written by root
(passwordless sudo, isolated VM only) and removed afterwards.

Flow of one sample (one fixture, each step uses what the previous left):
  preflight -> batch 1 fenced first, in-flight drained after -> batch 2 ->
  batch 3 -> co-lock/switch -> handover -> recover: lock busy / dependency
  mismatch / three-batch rollback / mid-way drain timeout / precheck failure /
  readback failure after lifting (fences put back) / restore failure while
  lifting (fences put back) -> final readback -> BASE recovery takes over ->
  controller preflight + session under the real wrapper (sealed test_76).
"""
import sys
sys.dont_write_bytecode = True
import argparse
import hashlib
import json
import os
import platform
import shutil
import stat
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOLS = ('deploy-staged.mjs', 'fence.py', 'lockcheck.py', 'reaper.py')
NODE = shutil.which('node') or 'node'
PY = os.path.realpath(sys.executable)
ANCHOR_DIR = '/etc/jcv-podcast/jp107-anchor.d'
BASE_LOCK_MODULE_SHA256 = 'a3b86f1af6de28b590808ab89f2b0c118919568bd65e43c69047b8f801721a51'
DEPS = ('config/jcv-development', 'state/deploy-backups/prod-data-recovery-20261104-edcfbbea',
        'state/deploy-backups/sat-2f7dde62-r7')
TIMERS = ('release', 'postclose', 'recording-preflight', 'drive-receive', 'biaotai-preview', 'mainline-deadline')
CONTROLLER_ENTRY = 'jcv-podcast-v9r2-controller'
# (id, batch, lock family, flags) after the 15:44 batches; synthetic content.
LEGACY = [
    ('codex43-80bcd244', 1, 'none', {'requires_root': True}),
    ('codex45-2931452a', 1, 'none', {}),
    ('codex46-2931452a', 1, 'none', {}),
    ('v3-2ce3ba0c', 2, 'attempt', {}),
    ('jp58-v5', 2, 'attempt', {}),
    ('p3-v9', 2, 'attempt', {}),
    ('codex48-2931452a', 3, 'common', {}),
    ('codex49-2931452a', 3, 'common', {}),
    ('codex60-eb02e2c5', 3, 'common', {}),
    ('codex68-f3dbf503', 3, 'common', {}),
    ('codex68r4-f3dbf503', 3, 'common', {}),
    ('codex68r5-f3dbf503', 3, 'common', {}),
    ('codex69-b31af620', 3, 'common', {}),
    ('codex76-5ab3e9ff', 3, 'common', {'requires_root': True}),
    ('prod-data-recovery-20261104-edcfbbea', 3, 'common', {'dependency_of': 'sat-2f7dde62-r7-recover'}),
    ('sat-2f7dde62-r7', 3, 'controller', {'dependency_of': 'sat-2f7dde62-r7-recover'}),
    ('staging:sat-2f7dde62-r7', 3, 'controller', {}),
]

LEGACY_SRC = {
    'none': "import pathlib,sys\npathlib.Path(sys.argv[1]).write_text('ran')\n",
    'attempt': "import os,pathlib,sys\nos.close(os.open(os.path.join(os.path.dirname(__file__),'command.lock'),os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600))\npathlib.Path(sys.argv[1]).write_text('ran')\n",
    'common': "import os,pathlib,sys\nfd=os.open(sys.argv[2],os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)\npathlib.Path(sys.argv[1]).write_text('ran')\n",
    'controller': "import pathlib,sys\npathlib.Path(sys.argv[1]).write_text('ran')\n",
}

RESTORE = r'''import json, os, pathlib, subprocess, sys, time
c = json.loads(pathlib.Path(__file__).with_name('contract.json').read_text())
sys.path.insert(0, c['pkg'])
import lockcheck
held = lockcheck.held_by_ancestor(c['root'], c['wrapper'])
out = pathlib.Path(c['markers'])
if held['status'] != 'HELD_BY_ANCESTOR':
    (out / 'restore-refused.json').write_text(json.dumps(held)); sys.exit(9)
# A child must not take or release the outer lock: the same contract says busy.
code = ("import {withProductionLock} from " + json.dumps(c['root'] + '/podcast/tools/lib/production-lock.mjs') +
        ";const r=await withProductionLock(" + json.dumps(c['root'] + '/podcast') + ",async()=>'x');console.log(JSON.stringify({busy:r.busy}))")
nested = json.loads(subprocess.run([c['node'], '--input-type=module', '-e', code], capture_output=True, text=True, check=True).stdout)
# A grandchild that outlives this process, detached from stdout/stderr but in
# the same process group: the wrapper must keep the lock until it ends.
gc = ("import os,json,time,pathlib;time.sleep(2.0);l=" + json.dumps(c['root'] + '/podcast/data/.production-tick.lock') +
      ";pathlib.Path(" + json.dumps(str(out / 'grandchild.json')) + ").write_text(json.dumps({'lock_present':os.path.exists(l),'holder':open(l).read() if os.path.exists(l) else None,'t':time.monotonic_ns()}))")
subprocess.Popen([sys.executable, '-c', gc], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)
(out / 'restore.json').write_text(json.dumps({'held': held, 'nested': nested, 't': time.monotonic_ns()}))
'''
RECOVERY = r'''import json, pathlib, sys, time
c = json.loads(pathlib.Path(__file__).with_name('contract.json').read_text())
sys.path.insert(0, c['pkg'])
import lockcheck
def main(op):
    held = lockcheck.held_by_ancestor(c['root'], c['wrapper'])
    if held['status'] != 'HELD_BY_ANCESTOR':
        sys.exit(9)
    pathlib.Path(c['markers'], 'recovery.json').write_text(json.dumps({'op': op, 'held': held, 't': time.monotonic_ns()}))
'''
ROLLBACK_SH = '#!/bin/bash\nset -euo pipefail\ncd "$(dirname "$0")"\ntimeout 150 python3 restore.py\npython3 -c "import recovery; recovery.main(\'rollback\')"\n'
LANE = r'''import path from 'node:path'
import fs from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
const { withProductionLock } = await import(process.env.JP107_LOCK_MODULE)
const { busyLockReport } = await import(process.env.JP107_REAL_TICK)
const hold = Number(process.argv[2] || 0)
const podcast = process.env.JP107_PODCAST
const locked = await withProductionLock(podcast, async () => {
  fs.writeFileSync(path.join(process.env.JP107_MARKERS, `lane-${process.pid}.json`), JSON.stringify({ t: process.hrtime.bigint().toString() }))
  if (hold) { fs.writeFileSync(path.join(process.env.JP107_MARKERS, 'lane-holding'), String(process.pid)); await delay(hold) }
})
if (locked.busy) { const r = busyLockReport(locked); console.log(JSON.stringify(r.line)); process.exitCode = r.exitCode }
else console.log(JSON.stringify({ status: 'LANE_RAN' }))
'''


FAULT = r'''import json, os, sys
from unittest import mock
pkg = os.environ['JP107_PKG']
sys.path.insert(0, pkg)
import fence
kind, op, state = sys.argv[1], sys.argv[2], sys.argv[3]
reg = fence.load_registry(os.environ['JCV_SHARED_DEPLOY_REGISTRY'])
args = type('A', (), {'state_dir': state, 'operation_id': op, 'registry': os.environ['JCV_SHARED_DEPLOY_REGISTRY']})()
real_verify, real_chmod = fence.verify_all, fence.chmod_fd
calls = {'verify': 0, 'chmod': 0}
def verify(reg_, fenced=()):
    calls['verify'] += 1
    out = real_verify(reg_, fenced)
    # benign readback failure: the check after lifting reports a mismatch
    if kind == 'unfenced-not-durable' and calls['verify'] == 3:
        out = dict(out, ok=False, injected='READBACK_MISMATCH')
    if kind in ('readback', 'refence-fail', 'readback-twice') and calls['verify'] == 2:
        out = dict(out, ok=False, injected='READBACK_MISMATCH')
    # the fresh full readback after the put-back fails too
    if kind == 'readback-twice' and calls['verify'] == 3:
        out = dict(out, ok=False, injected='READBACK_MISMATCH')
    # recover's own final readback fails once
    if kind == 'recover-readback' and calls['verify'] == 1:
        out = dict(out, ok=False, injected='READBACK_MISMATCH')
    return out
def chmod(fd, mode):
    calls['chmod'] += 1
    # benign storage failure: the second lift fails with EIO
    if kind == 'restore' and mode != 0 and calls['chmod'] == 2:
        raise OSError(5, 'Input/output error (injected)')
    # put-back itself fails for the first directory (after a readback mismatch)
    if kind == 'refence-fail' and mode == 0 and calls['chmod'] == 3:
        raise OSError(5, 'Input/output error (injected)')
    out = real_chmod(fd, mode)
    # abrupt end right after the first lift (as SIGKILL would): no cleanup runs
    if kind == 'interrupt' and mode != 0:
        os._exit(9)
    return out
real_append = fence.Journal.append
real_fsync = os.fsync
def fsync(fd):
    # a real sync failure: the sync is NOT performed and EIO is reported (the bytes stay only in the page cache)
    if kind == 'recover-fsync-fail-commit' and calls.get('event') == 'COMMIT':
        raise OSError(5, 'fsync failed (injected, not synced)')
    if kind == 'recover-fsync-fail-closure' and calls.get('event') == 'RECOVERED':
        raise OSError(5, 'fsync failed (injected, not synced)')
    # the fsync of a fenced directory inode whose bits were just changed fails (journal fds untouched)
    if kind in ('recover-inode-fsync-fail', 'recover-fsync-then-readback-fail'):
        target = os.readlink(f'/proc/self/fd/{fd}')
        if os.path.isdir(target) and '/fence-state/' not in target + '/':
            calls['inode_fsync_failed'] = target
            raise OSError(5, 'fsync failed (injected, not synced)')
    return real_fsync(fd)
os.fsync = fsync
real_fstat = os.fstat
def fstat(fd):
    # the check of the readable handle of a fenced entry directory fails (O_PATH handles and other fds untouched)
    if kind == 'recover-rfd-fstat-fail':
        import fcntl
        try:
            target = os.readlink(f'/proc/self/fd/{fd}')
            flags = fcntl.fcntl(fd, fcntl.F_GETFL)
        except OSError:
            target, flags = '', os.O_PATH
        if not flags & os.O_PATH and ('/deploy-backups/' in target or '/deploy-staging/' in target):
            raise OSError(5, 'Input/output error (injected fstat)')
    # same put-back: after its exact fsync failed, the readback fstat of that directory's O_PATH fd fails too
    if kind == 'recover-fsync-then-readback-fail' and calls.get('inode_fsync_failed'):
        try:
            target = os.readlink(f'/proc/self/fd/{fd}')
        except OSError:
            target = ''
        if target == calls['inode_fsync_failed']:
            calls['inode_fsync_failed'] = None  # once
            raise OSError(5, 'Input/output error (injected readback fstat)')
    return real_fstat(fd)
os.fstat = fstat
if kind == 'recover-syncfs-fail':
    fence._syncfs = lambda fd: 5  # syncfs(2) reports EIO (the filesystem was not synced)
def append(self, **row):
    calls['event'] = row.get('event')
    # abrupt ends right after a given line is durably written (as SIGKILL would)
    stop_after = {'recover-interrupt-after-start': 'RECOVER_START', 'interrupt-after-restored': 'RESTORED',
                  'interrupt-at-unfence-start': 'UNFENCE_START'}.get(kind)
    if stop_after and row.get('event') == stop_after:
        real_append(self, **row)
        os._exit(9)
    # only the REFENCED line of codex46 cannot be written; the closure afterwards succeeds
    if kind == 'recover-refenced-one-write-fail' and row.get('event') == 'REFENCED' and row.get('id') == 'codex46-2931452a':
        raise OSError(28, 'No space left on device (injected)')
    if kind == 'recover-refenced-write-fail' and row.get('event') in ('REFENCED', 'RECOVERED', 'RECOVER_START'):
        raise OSError(28, 'No space left on device (injected)')
    # the journal cannot persist the outcome line of the first lift
    if kind == 'journal' and row.get('event') == 'RESTORED':
        raise OSError(28, 'No space left on device (injected)')
    # UNFENCED becomes visible but its sync fails; the later closing/unclosed lines cannot be written at all
    if kind == 'unfenced-not-durable':
        if row.get('event') == 'UNFENCED':
            real_append(self, **row)
            raise OSError(5, 'fsync failed (injected)')
        if row.get('event') in ('UNFENCE_FAILED', 'UNFENCE_UNCONTAINED'):
            raise OSError(28, 'No space left on device (injected)')
    # recover: the COMMIT of RECOVERED cannot be written
    if kind == 'recover-commit-fail' and row.get('event') == 'COMMIT':
        raise OSError(28, 'No space left on device (injected)')
    # COMMIT becomes visible but its sync fails
    if kind in ('commit-visible-unsynced', 'recover-commit-visible') and row.get('event') == 'COMMIT':
        real_append(self, **row)
        raise OSError(5, 'fsync failed (injected)')
    # a SIGTERM arrives right after the COMMIT is written (still inside the closure)
    if kind == 'interrupt-at-commit' and row.get('event') == 'COMMIT':
        out = real_append(self, **row)
        os.kill(os.getpid(), 15)
        return out
    # the COMMIT write tears: half a line reaches the file, then the write fails
    if kind == 'torn-commit' and row.get('event') == 'COMMIT' and not calls.get('torn'):
        calls['torn'] = 1  # only the first COMMIT (of UNFENCED) tears
        full = (json.dumps({'at': 'x', 'prev': self.last_hash(), 'operation_id': self.op, **row}) + '\n').encode()
        with open(self.path, 'ab') as f:
            f.write(full[: len(full) // 2])
        raise OSError(5, 'Input/output error (injected, torn write)')
    return real_append(self, **row)
with mock.patch.object(fence, 'verify_all', verify), mock.patch.object(fence, 'chmod_fd', chmod), mock.patch.object(fence.Journal, 'append', append):
    recover_kinds = ('recover-readback', 'recover-commit-fail', 'recover-commit-visible', 'recover-fsync-fail-commit',
                     'recover-fsync-fail-closure', 'recover-syncfs-fail', 'recover-refenced-write-fail', 'recover-inode-fsync-fail',
                     'recover-interrupt-after-start', 'recover-refenced-one-write-fail', 'recover-rfd-fstat-fail',
                     'recover-fsync-then-readback-fail')
    out = fence.cmd_recover(reg, args) if kind in recover_kinds else fence.cmd_unfence(reg, args)
print(json.dumps(out, default=str))
'''


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write(path, text, mode):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    os.chmod(path, mode)
    return path


def spec(path, kind='file'):
    st = os.lstat(path)
    out = {'path': str(path), 'type': kind, 'mode': format(stat.S_IMODE(st.st_mode), '04o'), 'uid': st.st_uid}
    if kind == 'file':
        out.update(sha256=sha(path), nlink=st.st_nlink)
    return out


def verify_package(package):
    """Every artifact of the sealed controller package, before anything runs from it."""
    seal = json.loads((package / 'seal.json').read_bytes())
    bad = [rel for rel, h in seal['artifacts'].items() if sha(package / rel) != h]
    if bad:
        raise SystemExit(f'PACKAGE_DRIFT {bad}')
    return sha(package / 'seal.json')


def sudo_ok():
    return shutil.which('sudo') is not None and subprocess.run(['sudo', '-n', 'true'], capture_output=True).returncode == 0


def write_anchor(registry_bytes, seal_sha):
    name = hashlib.sha256(registry_bytes).hexdigest()
    body = json.dumps({'schema': 'jp107-trust-anchor/v1', 'registry_sha256': name, 'controller_seal_sha256': seal_sha}).encode()
    subprocess.run(['sudo', '-n', 'install', '-d', '-o', 'root', '-g', 'root', '-m', '0755', '/etc/jcv-podcast', ANCHOR_DIR], check=True)
    subprocess.run(['sudo', '-n', 'sh', '-c', 'umask 022; cat > "$1.tmp" && chown root:root "$1.tmp" && chmod 0644 "$1.tmp" && mv "$1.tmp" "$1"',
                    '_', f'{ANCHOR_DIR}/{name}.json'], input=body, check=True)
    return f'{ANCHOR_DIR}/{name}.json'


def remove_anchor(path):
    subprocess.run(['sudo', '-n', 'rm', '-f', path], check=False)


def install_root_owned(src):
    """Install a sealed controller package under the owner-approved premise (root-owned chain; files 0444, dirs 0555)
    at an isolated /opt path (not the production location, which is still to be approved), plus a user-owned fixtures/receipts dir beside it (test_controller's fixture home).
    Returns the install base; remove with uninstall().  Isolated VM / CI runner only."""
    base = Path('/opt/jcv-podcast-jp107') / f'{os.getpid()}-{time.time_ns()}'
    sh = lambda *a: subprocess.run(['sudo', '-n', *a], check=True)  # noqa: E731
    sh('install', '-d', '-o', 'root', '-g', 'root', '-m', '0755', '/opt/jcv-podcast-jp107', str(base))
    sh('cp', '-R', str(src), str(base / 'controller'))
    sh('chown', '-R', 'root:root', str(base / 'controller'))
    sh('find', str(base / 'controller'), '-type', 'd', '-exec', 'chmod', '0555', '{}', '+')
    sh('find', str(base / 'controller'), '-type', 'f', '-exec', 'chmod', '0444', '{}', '+')
    sh('install', '-d', '-o', str(os.getuid()), '-g', str(os.getgid()), '-m', '0700', str(base / 'fixtures'), str(base / 'receipts'))
    src_files = {str(p.relative_to(src)): sha(p) for p in Path(src).rglob('*') if p.is_file()}
    dst_files = {str(p.relative_to(base / 'controller')): sha(p) for p in (base / 'controller').rglob('*') if p.is_file()}
    if src_files != dst_files:
        raise SystemExit('INSTALL_COPY_MISMATCH')
    return base


def uninstall(base):
    subprocess.run(['sudo', '-n', 'rm', '-rf', str(base)], check=False)


class Fixture:
    def __init__(self, work, package, repo):
        self.w = Path(os.path.realpath(work))
        self.package = Path(os.path.realpath(package))
        self.repo = Path(os.path.realpath(repo))
        self.pkg = self.package / 'shared-deploy-lock'
        self.markers = self.w / 'markers'
        self.fstate = self.w / 'fence-state'
        self.inflight = []
        self.anchors = []
        self.seal_sha = verify_package(self.package)
        self.host = None

    def p(self, rel):
        """Synthetic host paths, all inside the sealed controller's own fixture home (one environment):
        state/ -> ~/.local/state/jcv-podcast (deploy-backups is the controller's), config/ -> ~/.config."""
        if rel.startswith('state/'):
            return self.home / '.local/state/jcv-podcast' / rel[len('state/'):]
        if rel.startswith('config/'):
            return self.home / '.config' / rel[len('config/'):]
        raise ValueError(rel)

    def make_host(self):
        """The controller fixture from the sealed package (real lock/anchor/process checks, synthetic systemd)."""
        os.environ.setdefault('JP8_FIXTURE_RUN', f'jp107drill{os.getpid()}')
        # controller/test_controller must be the sealed package's (a repo copy may already be imported).
        for m in ('controller', 'test_controller'):
            mod = sys.modules.get(m)
            if mod is not None and Path(mod.__file__).resolve().parent != self.package:
                del sys.modules[m]
        if sys.path[0] != str(self.package):
            sys.path.insert(0, str(self.package))
        import importlib
        test_controller = importlib.import_module('test_controller')
        assert Path(test_controller.c.__file__).resolve().parent == self.package
        self.tc = test_controller
        self.host = test_controller.RealLockFixture(f'jp107-same-env-{time.time_ns()}')
        self.home, self.root = self.host.home, Path(os.path.realpath(self.host.root))
        self.lock = self.root / 'podcast/data/.production-tick.lock'
        self.timer_paths = [self.host.units / f'jcv-podcast-{t}.timer' for t in TIMERS]

    def build(self):
        self.w.mkdir(parents=True)
        for d in (self.markers, self.fstate):
            d.mkdir(parents=True, exist_ok=True)
        self.make_host()
        # The lane stand-in lives outside the runtime (BASE files stay untouched) and uses the BASE lock module.
        self.lane_script = write(self.w / 'lanes/run-podcast-production-tick.mjs', LANE, 0o644)
        for d in DEPS:
            self.p(d).mkdir(parents=True, exist_ok=True)
            os.chmod(self.p(d), 0o700)
        write(self.p('config/jcv-development/state.json'), '{"synthetic":true}\n', 0o600)
        entries = {}
        for ident, batch, family, flags in LEGACY:
            base = self.p('state/deploy-staging/' + ident.split(':', 1)[1] if ident.startswith('staging:') else 'state/deploy-backups/' + ident)
            base.mkdir(parents=True, exist_ok=True)
            launch = 'controller.py' if family in ('attempt', 'controller') else 'rollback.py'
            write(base / launch, LEGACY_SRC[family], 0o700)
            write(base / 'state.json', json.dumps({'synthetic_state': ident}) + '\n', 0o600)
            os.chmod(base, 0o700)
            entries[ident] = (base, launch, batch, flags)
        self.entries = entries
        write(self.p('state/deploy-backups/jp58-v4/command.lock'), '4242\n', 0o600)
        for name, text, mode in (('metadata.json', '{"pid_exists":false}\n', 0o644), ('original.bytes', '4242\n', 0o600), ('retired.lock', '4242\n', 0o600)):
            write(self.p('state/lock-recovery/codex47-2727450') / name, text, mode)
        # the six timer unit files are the controller fixture's own (~/.config/systemd/user)
        r = self.p('state/deploy-backups/sat-2f7dde62-r7-recover')
        r.mkdir(parents=True)
        write(r / 'contract.json', json.dumps({'root': str(self.root), 'pkg': str(self.pkg), 'wrapper': str(self.pkg / 'deploy-staged.mjs'),
                                               'markers': str(self.markers), 'node': NODE}) + '\n', 0o600)
        write(r / 'rollback.sh', ROLLBACK_SH, 0o700)
        write(r / 'restore.py', RESTORE, 0o600)
        write(r / 'recovery.py', RECOVERY, 0o600)
        os.chmod(r, 0o700)
        self.recover_dir = r
        self.fault = write(self.w / 'drill-only/fence_fault.py', FAULT, 0o600)
        self.driver = write(self.w / 'drill-only/controller_driver.py', self.tc.DRIVER, 0o600)
        self.state_file = self.w / 'host.pickle'
        self.write_registry()
        self.save_host()

    def save_host(self):
        import pickle
        with open(self.state_file, 'wb') as f:
            pickle.dump(self.host, f)

    def load_host(self):
        import pickle
        with open(self.state_file, 'rb') as f:
            self.host = pickle.load(f)

    def write_registry(self):
        deps = [spec(self.p(d), 'dir') for d in DEPS] + [spec(self.p('config/jcv-development/state.json'))]
        S = str(self.fstate)
        ops = [['apply', '--batch', str(b), '--state-dir', S, '--operation-id', f'op-b{b}'] for b in (1, 2, 3)]
        ops += [['apply', '--batch', '3', '--state-dir', S, '--operation-id', 'op-fail', '--drain-timeout-s', '0.5'],
                ['apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-busy']]
        faults = ('op-rbf', 'op-rsf', 'op-jnl', 'op-int', 'op-rff', 'op-rrf', 'op-rb2', 'op-und', 'op-rcf', 'op-cvu', 'op-rcv', 'op-iac', 'op-tor',
                  'op-fsc', 'op-fsl', 'op-sfs', 'op-rwf', 'op-drf', 'op-ifs', 'op-nr', 'op-ri', 'op-bl', 'op-rff2', 'op-na', 'op-frf')
        ops += [['apply', '--batch', '1', '--state-dir', S, '--operation-id', o] for o in ('op-pre',) + faults]
        ops += [['apply', '--batch', '2', '--state-dir', S, '--operation-id', 'op-open']]  # must be refused while an operation is open
        ops += [['apply', '--batch', '2', '--state-dir', S, '--operation-id', o] for o in ('op-nx', 'op-nx2', 'op-nb')]
        ops += [['apply', '--batch', '3', '--state-dir', S, '--operation-id', 'op-nx3']]
        ops += [[c_, '--state-dir', S, '--operation-id', o] for c_ in ('recover', 'unfence') for o in ('op-nx', 'op-nx2', 'op-nx3', 'op-nb')]
        for cmd in ('recover', 'unfence'):
            ops += [[cmd, '--state-dir', S, '--operation-id', o] for o in ('op-b1', 'op-b2', 'op-b3', 'op-fail', 'op-pre') + faults]
        reg = {
            'schema': 'jp107-shared-deploy-lock-registry/v2',
            'synthetic': True,
            'runtime_root': str(self.root),
            'package_dir': str(self.package),
            'python': PY,
            'node': os.path.realpath(NODE),
            'node_sha256': sha(os.path.realpath(NODE)),
            'lock_owner_uid': os.getuid(),
            'lock_owner_name': 'synthetic-for-chenkuichen',
            'production_lock_module_sha256': sha(self.root / 'podcast/tools/lib/production-lock.mjs'),
            'retained': [
                {'id': 'sat-2f7dde62-r7-recover', 'argv': ['/bin/bash', str(self.recover_dir / 'rollback.sh')], 'cwd': str(self.recover_dir),
                 'files': [spec(self.recover_dir / n) for n in ('rollback.sh', 'restore.py', 'recovery.py', 'contract.json')]
                 + [spec(self.pkg / 'lockcheck.py')], 'dependencies': deps, 'allowed_args': [[]]},
                {'id': 'jp107-fence', 'argv': [PY, '-B', str(self.pkg / 'fence.py')], 'cwd': str(self.pkg),
                 'files': [spec(self.pkg / 'fence.py'), spec(self.pkg / 'lockcheck.py')], 'dependencies': deps, 'allowed_args': ops},
                # drill only: the same unfence with one benign injected failure (readback mismatch / EIO while lifting)
                {'id': 'drill-fence-fault', 'argv': [PY, '-B', str(self.fault)], 'cwd': str(self.pkg),
                 'files': [spec(self.fault), spec(self.pkg / 'fence.py'), spec(self.pkg / 'lockcheck.py')], 'dependencies': deps,
                 'allowed_args': [['readback', 'op-rbf', S], ['restore', 'op-rsf', S], ['journal', 'op-jnl', S],
                                  ['interrupt', 'op-int', S], ['refence-fail', 'op-rff', S],
                                  ['interrupt', 'op-rrf', S], ['recover-readback', 'op-rrf', S], ['readback-twice', 'op-rb2', S],
                                  ['unfenced-not-durable', 'op-und', S], ['interrupt', 'op-rcf', S], ['recover-commit-fail', 'op-rcf', S],
                                  ['commit-visible-unsynced', 'op-cvu', S], ['interrupt', 'op-rcv', S], ['recover-commit-visible', 'op-rcv', S],
                                  ['interrupt-at-commit', 'op-iac', S], ['torn-commit', 'op-tor', S],
                                  ['interrupt', 'op-fsc', S], ['recover-fsync-fail-commit', 'op-fsc', S],
                                  ['interrupt', 'op-fsl', S], ['recover-fsync-fail-closure', 'op-fsl', S],
                                  ['interrupt', 'op-sfs', S], ['recover-syncfs-fail', 'op-sfs', S],
                                  ['interrupt', 'op-rwf', S], ['recover-refenced-write-fail', 'op-rwf', S],
                                  ['interrupt', 'op-drf', S], ['interrupt', 'op-ifs', S], ['recover-inode-fsync-fail', 'op-ifs', S],
                                  ['recover-interrupt-after-start', 'op-ri', S], ['interrupt-after-restored', 'op-bl', S],
                                  ['recover-refenced-one-write-fail', 'op-bl', S], ['interrupt-at-unfence-start', 'op-bl', S],
                                  ['interrupt', 'op-rff2', S], ['recover-rfd-fstat-fail', 'op-rff2', S],
                                  ['interrupt', 'op-frf', S], ['recover-fsync-then-readback-fail', 'op-frf', S]]},
                # the sealed v9 controller (via the sealed test driver: synthetic systemd, real lock/anchor/process checks)
                {'id': CONTROLLER_ENTRY, 'argv': [PY, '-B', str(self.driver)], 'cwd': str(self.package),
                 'files': [spec(self.driver)], 'dependencies': deps, 'allowed_args': [[str(self.state_file), 'preflight']]},
            ],
            'retire_batches': [],
            'preserved': [spec(self.p('state/deploy-backups/jp58-v4/command.lock'))]
            + [spec(self.p('state/lock-recovery/codex47-2727450') / n) for n in ('metadata.json', 'original.bytes', 'retired.lock')],
            'timers': [spec(t) for t in self.timer_paths],
        }
        for b in (1, 2, 3):
            rows = []
            for ident, (base, launch, batch, flags) in self.entries.items():
                if batch != b:
                    continue
                st = os.lstat(base)
                rows.append({'id': ident, 'dir': str(base), 'dir_mode': format(stat.S_IMODE(st.st_mode), '04o'), 'dir_uid': st.st_uid,
                             'launch': launch, 'files': [spec(base / launch), spec(base / 'state.json')], **flags})
            reg['retire_batches'].append({'batch': b, 'entries': rows})
        self.rewrite(reg)

    def rewrite(self, reg):
        data = json.dumps(reg, indent=1, sort_keys=True).encode()
        (self.w / 'registry.json').write_bytes(data)
        self.digest = hashlib.sha256(data).hexdigest()
        self.anchors.append(write_anchor(data, self.seal_sha))  # root-written, outside the operator's reach
        self.reg = reg

    def env(self):
        return {**os.environ, 'JP107_REAL_TICK': str(self.repo / 'podcast/tools/run-podcast-production-tick.mjs'), 'JP107_MARKERS': str(self.markers),
                'JP107_LOCK_MODULE': str(self.root / 'podcast/tools/lib/production-lock.mjs'), 'JP107_PODCAST': str(self.root / 'podcast'),
                'JP107_PKG': str(self.pkg), 'JCV_SHARED_DEPLOY_REGISTRY': str(self.w / 'registry.json')}

    def wrapper(self, entry, *args, registry=None, wait=True):
        cmd = [NODE, str(self.pkg / 'deploy-staged.mjs'), '--registry', str(registry or self.w / 'registry.json'), '--entry', entry]
        if args:
            cmd += ['--', *args]
        if not wait:
            return subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=self.env())
        p = subprocess.run(cmd, capture_output=True, text=True, env=self.env(), timeout=300)
        return self.parse(p.returncode, p.stdout, p.stderr)

    @staticmethod
    def parse(rc, stdout, stderr):
        status = [json.loads(line) for line in stderr.splitlines() if line.startswith('{"tool":"jp107-deploy-staged"')]
        out = []
        for line in stdout.splitlines():
            try:
                out.append(json.loads(line))
            except ValueError:
                pass
        if not out and status:
            # the wrapper refused or stopped before the entry printed anything: surface its own last status line
            last = status[-1]
            out = [{'status': 'WRAPPER_' + str(last.get('status')), 'code': last.get('code') or last.get('status'), 'wrapper': last}]
        return {'rc': rc, 'status': status, 'stdout': out, 'stderr_tail': stderr[-400:]}

    def fence(self, *args):
        return self.wrapper('jp107-fence', *args)

    def fence_pidns(self, *args):
        """The same fence command (same wrapper, registry, lock, account) inside a fresh PID namespace with its own
        /proc, so that every process the drain scan sees is this account's own and inspectable.  sudo only creates
        the namespace (isolated VM / CI); setpriv drops straight back to this account before anything runs."""
        # setpriv drops to this account first; PID 1 of the namespace is then a plain shell of this account (it only
        # waits), so the wrapper is an ordinary process there and nothing in the namespace runs as root.  sudo resets
        # the environment; the wrapper gets exactly the environment of an ordinary drill run (self.env()).
        cmd = ['sudo', '-n', 'unshare', '--pid', '--fork', '--mount-proc',
               'setpriv', '--reuid', str(os.getuid()), '--regid', str(os.getgid()), '--init-groups', '--',
               '/bin/sh', '-c', '"$@"; exit $?', 'pid1',
               'env', '-i', *[f'{k}={v}' for k, v in sorted(self.env().items())], NODE,
               str(self.pkg / 'deploy-staged.mjs'), '--registry', str(self.w / 'registry.json'), '--entry', 'jp107-fence',
               '--', *args]
        p = subprocess.run(cmd, capture_output=True, text=True, env=self.env(), timeout=300)
        return self.parse(p.returncode, p.stdout, p.stderr)

    def lane(self, hold_ms=0, wait=True):
        cmd = [NODE, str(self.lane_script), str(hold_ms)]
        if not wait:
            return subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=self.env())
        p = subprocess.run(cmd, capture_output=True, text=True, env=self.env(), timeout=120)
        return {'rc': p.returncode, 'out': [json.loads(x) for x in p.stdout.splitlines() if x.startswith('{')], 'err': p.stderr[-300:]}

    def wait_marker(self, name, timeout=10):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if (self.markers / name).exists():
                return True
            time.sleep(0.02)
        return False

    def mode(self, ident):
        return format(stat.S_IMODE(os.lstat(self.entries[ident][0]).st_mode), '04o')

    def startable(self, ident):
        base, launch, *_ = self.entries[ident]
        return os.access(base / launch, os.R_OK)

    KNOWN_WRITES = ()  # set per run: files the same-environment controller attempt is expected to create

    def snapshot(self):
        """Identity of the whole synthetic host: runtime root (minus the short-lived common lock), state,
        ~/.config/jcv-development and the unit files, plus every file of the sealed package."""
        rows = {}
        tops = [self.root, self.home / '.local/state', self.home / '.config/jcv-development', self.host.units]
        for top in tops:
            for dirpath, dirnames, filenames in os.walk(top):
                for n in dirnames + filenames:
                    p = Path(dirpath, n)
                    if p == self.lock:
                        continue
                    st = os.lstat(p)
                    rows[str(p)] = (stat.S_IFMT(st.st_mode), stat.S_IMODE(st.st_mode), st.st_uid, st.st_ino, st.st_nlink,
                                    st.st_size, st.st_mtime_ns if not stat.S_ISDIR(st.st_mode) else None)
        files = {k: sha(k) for k, v in rows.items() if stat.S_ISREG(v[0])}
        pkg = {str(p.relative_to(self.package)): sha(p) for p in self.package.rglob('*') if p.is_file()}
        return {'meta': rows, 'sha': files, 'package': pkg}

    def start_inflight(self, ident, seconds):
        base = self.entries[ident][0]
        p = subprocess.Popen([PY, '-c', f'import time;time.sleep({seconds})'], cwd=base, start_new_session=True)
        self.inflight.append(p)
        return p

    def cleanup(self):
        for p in self.inflight:
            if p.poll() is None:
                p.kill()
                p.wait()
        for ident, (base, *_rest) in getattr(self, 'entries', {}).items():
            try:
                if stat.S_IMODE(os.lstat(base).st_mode) == 0:
                    os.chmod(base, 0o700)
            except FileNotFoundError:
                pass
        for a in self.anchors:
            remove_anchor(a)
        if self.host is not None:
            shutil.rmtree(self.home.parent, ignore_errors=True)


def env_info(work, package, repo):
    info = {'platform': platform.platform(), 'python': platform.python_version(), 'machine': platform.machine(), 'cpus': os.cpu_count()}
    info['node'] = subprocess.run([NODE, '--version'], capture_output=True, text=True).stdout.strip()
    try:
        info['mem_total_kb'] = int(next(l for l in open('/proc/meminfo') if l.startswith('MemTotal')).split()[1])
    except (OSError, StopIteration):
        info['mem_total_kb'] = None
    fs = subprocess.run(['stat', '-f', '-c', '%T', str(work)], capture_output=True, text=True)
    info['filesystem'] = fs.stdout.strip() if fs.returncode == 0 else 'unknown'
    info['drill_py'] = {'path': str(Path(__file__).resolve()), 'sha256': sha(Path(__file__).resolve())}
    info['package_dir'] = str(package)
    info['controller_seal_sha256'] = sha(Path(package) / 'seal.json')
    info['tool_sha256'] = {t: sha(Path(package) / 'shared-deploy-lock' / t) for t in TOOLS}
    info['repo_production_lock_module_sha256'] = sha(Path(repo) / 'podcast/tools/lib/production-lock.mjs')
    info['repo_real_tick_sha256'] = sha(Path(repo) / 'podcast/tools/run-podcast-production-tick.mjs')
    load = os.getloadavg() if hasattr(os, 'getloadavg') else None
    info['loadavg'] = load
    return info


class Check:
    def __init__(self, log):
        self.log, self.failures = log, []

    def __call__(self, ok, name, **detail):
        self.log({'check': name, 'ok': bool(ok), **detail})
        if not ok:
            self.failures.append(name)


def applied(r):
    """An apply that fenced everything and drained everything visible: APPLIED (drain proven), or
    FENCED_DRAIN_INCOMPLETE (exit 4, not a success) when the only processes that could not be inspected belong to
    root or are this account's non-dumpable processes (cwd/fd unreadable without root; a root-level drain proof is
    outside this ticket).  Both keep every fence."""
    out = r['stdout'][0] if r['stdout'] else {}
    if r['rc'] == 0 and out.get('status') == 'APPLIED':
        return True
    return (r['rc'] == 4 and out.get('status') == 'FENCED_DRAIN_INCOMPLETE' and out.get('drain') == 'NOT_PROVEN'
            and set(out.get('uncovered_uids', [None])) <= {0, os.getuid()})


def code_of(r):
    """The refusal/outcome code of a wrapper run: the fence's own JSON if it ran, else the wrapper's status line."""
    if r.get('stdout'):
        return r['stdout'][0].get('code') or r['stdout'][0].get('status')
    st = r.get('status') or [{}]
    return st[-1].get('code') or st[-1].get('status')


def journal_events(fx, op):
    path = fx.fstate / op / 'journal.jsonl'
    if not path.exists():
        return []
    parts = path.read_bytes().split(b'\n')
    return [json.loads(l)['event'] for l in parts[:-1] if l]  # complete lines only (same rule as fence.Journal)


def run_sample(work, sample, emit, package, repo, controller_session=True):
    fx = Fixture(work, package, repo)
    phases = {}
    chk = Check(lambda row: emit({'sample': sample, **row}))
    S = str(fx.fstate)

    def phase(name):
        class P:
            def __enter__(s):
                s.t = time.monotonic_ns()
                return s

            def __exit__(s, *exc):
                phases[name] = (time.monotonic_ns() - s.t) / 1e6
                emit({'sample': sample, 'phase': name, 'ms': phases[name], 'error': repr(exc[1]) if exc[1] else None})
        return P()

    def verify_cli(*extra):
        v = subprocess.run([PY, '-B', str(fx.pkg / 'fence.py'), 'verify', '--registry', str(fx.w / 'registry.json'), *extra],
                           capture_output=True, text=True)
        return json.loads(v.stdout)

    try:
        with phase('build_fixture'):
            fx.build()
        files = sum(len(f) for _d, _s, f in os.walk(fx.w))
        size = sum(os.lstat(Path(d, n)).st_size for d, _s, fs in os.walk(fx.w) for n in fs)
        emit({'sample': sample, 'fixture': {'files': files, 'bytes': size, 'registry_sha256': fx.digest, 'controller_seal_sha256': fx.seal_sha}})
        with phase('preflight'):
            base = fx.snapshot()
            pre = verify_cli()
            chk(pre['status'] == 'VERIFIED' and not pre['lock_present'], 'preflight_anchored_registry_inventory_lock_absent')
            chk(fx.reg['production_lock_module_sha256'] == BASE_LOCK_MODULE_SHA256, 'lane_lock_module_is_the_unchanged_base_bytes')
            unanchored = fx.w / 'unanchored.json'
            unanchored.write_bytes((fx.w / 'registry.json').read_bytes() + b'\n')
            bad = fx.wrapper('jp107-fence', 'apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-b1', registry=unanchored)
            chk(bad['rc'] == 65 and bad['status'][0]['code'] == 'REGISTRY_NOT_ANCHORED' and not fx.lock.exists(), 'unanchored_registry_refused_before_lock')
            free = fx.wrapper('jp107-fence', 'apply', '--batch', '2', '--state-dir', S, '--operation-id', 'free-choice')
            chk(free['rc'] == 65 and free['status'][0]['code'] == 'ENTRY_ARGS_NOT_ALLOWED', 'caller_chosen_operation_refused')
            direct = subprocess.run([PY, '-B', str(fx.pkg / 'fence.py'), 'apply', '--registry', str(fx.w / 'registry.json'),
                                     '--batch', '1', '--state-dir', S, '--operation-id', 'direct'], capture_output=True, text=True)
            chk(json.loads(direct.stdout).get('code') == 'LOCK_NOT_HELD' and not (fx.fstate / 'direct').exists(), 'fence_without_shared_lock_refused')
        with phase('fence_first_then_drain_batch1'):
            fx.start_inflight('codex45-2931452a', 2.0)
            proc = fx.wrapper('jp107-fence', 'apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-b1', wait=False)
            end = time.monotonic() + 10
            while fx.mode('codex45-2931452a') != '0000' and time.monotonic() < end:
                time.sleep(0.01)
            refused_while_draining = fx.inflight[-1].poll() is None and not fx.startable('codex45-2931452a')
            launched = subprocess.run([PY, str(fx.entries['codex45-2931452a'][0] / 'rollback.py'), str(fx.markers / 'legacy45')], capture_output=True)
            out, err = proc.communicate(timeout=60)
            r = fx.parse(proc.returncode, out, err)
            ev = journal_events(fx, 'op-b1')
            res = {x['id']: x for x in r['stdout'][0]['results']} if r['stdout'] else {}
            chk(applied(r) and refused_while_draining and launched.returncode != 0 and not (fx.markers / 'legacy45').exists()
                and next(i for i, e in enumerate(ev) if e in ('DRAINED', 'DRAIN_INCOMPLETE')) > max(i for i, e in enumerate(ev) if e == 'FENCED')
                and res.get('codex43-80bcd244', {}).get('status') == 'NOT_FENCED_REQUIRES_ROOT', 'batch1_fenced_before_inflight_drained', events=ev)
        with phase('batch2'):
            r = fx.fence('apply', '--batch', '2', '--state-dir', S, '--operation-id', 'op-b2')
            chk(applied(r) and all(x['status'] == 'FENCED_NONROOT' for x in r['stdout'][0]['results']), 'batch2_fenced', result=r['stdout'])
        with phase('batch3'):
            r = fx.fence('apply', '--batch', '3', '--state-dir', S, '--operation-id', 'op-b3')
            res = {x['id']: x['status'] for x in r['stdout'][0]['results']} if r['stdout'] else {}
            chk(applied(r) and res.get('prod-data-recovery-20261104-edcfbbea') == 'NOT_FENCED_RECOVERY_DEPENDENCY'
                and res.get('sat-2f7dde62-r7') == 'NOT_FENCED_RECOVERY_DEPENDENCY' and res.get('codex76-5ab3e9ff') == 'NOT_FENCED_REQUIRES_ROOT'
                and res.get('staging:sat-2f7dde62-r7') == 'FENCED_NONROOT', 'batch3_fenced_dependencies_kept', result=res)
        with phase('verify_batches'):
            ver = verify_cli('--state-dir', S)
            chk(ver['status'] == 'VERIFIED', 'verify_all_batches', entries=ver['entries'])
            launched = subprocess.run([PY, str(fx.entries['codex46-2931452a'][0] / 'rollback.py'), str(fx.markers / 'legacy46')], capture_output=True)
            chk(launched.returncode != 0 and not (fx.markers / 'legacy46').exists(), 'fenced_legacy_launch_refused_no_write')
        with phase('colock_switch'):
            proc = fx.wrapper('sat-2f7dde62-r7-recover', wait=False)
            chk(fx.wait_marker('restore.json'), 'recover_started_under_lock')
            lane = fx.lane()
            chk(lane['rc'] == 0 and lane['out'] and lane['out'][0]['status'] == 'TICK_ALREADY_RUNNING'
                and not list(fx.markers.glob('lane-*.json')), 'lane_refused_before_write_tick_already_running', lane=lane)
            out, err = proc.communicate(timeout=120)
            st = fx.parse(proc.returncode, out, err)['status']
            restore = json.loads((fx.markers / 'restore.json').read_text())
            gc = json.loads((fx.markers / 'grandchild.json').read_text())
            chk(proc.returncode == 0 and restore['held']['status'] == 'HELD_BY_ANCESTOR' and restore['nested']['busy'] is True
                and (fx.markers / 'recovery.json').exists(), 'recover_chain_held_lock_nested_reacquire_busy')
            chk(gc['lock_present'] and gc['holder'] == f"{st[0]['pid']}\n" and any(x['status'] == 'CHAIN_DRAINED' for x in st)
                and st[-1]['status'] == 'LOCK_RELEASED' and not fx.lock.exists(), 'lock_held_until_detached_grandchild_ended')
        with phase('switch_controller_same_env'):
            # Same host, same registry/anchor/lock: the sealed controller run as the switched-to entry.  Its
            # peer/package gate must refuse the legacy entries kept in place in deploy-backups (fail closed,
            # not relaxed) -- the owner-decision blocker -- and the shared lock must still be held and released.
            fx.save_host()
            r = fx.wrapper(CONTROLLER_ENTRY, str(fx.state_file), 'preflight')
            fx.load_host()
            out = next((x for x in r['stdout'] if 'rc' in x and 'result' in x), {})
            text = json.dumps(out.get('result', {}))
            held_ok = any(x['status'] == 'LOCK_HELD' for x in r['status']) and r['status'][-1]['status'] == 'LOCK_RELEASED'
            emit({'sample': sample, 'controller_same_env': out, 'wrapper_status': [x['status'] for x in r['status']]})
            chk(r['rc'] == 0 and held_ok and out.get('rc') == 2 and out['result'].get('status') in ('PREFLIGHT_BLOCKED', 'STOPPED')
                and any(ident.split(':')[-1] in text for ident, *_ in LEGACY) and not fx.lock.exists(),
                'controller_switch_refused_by_peer_gate_with_legacy_kept_in_place',
                reason=out.get('result', {}).get('reason'))
            fx.KNOWN_WRITES = (str(fx.host.backup.parent / 'p3-120da3cd-v9r2.command.lock'),)
        with phase('recover_after_blocked_switch_fences_kept'):
            # Failure recovery never lifts a fence: start control stays on for the whole recovery.
            rs = [fx.fence('recover', '--state-dir', S, '--operation-id', o) for o in ('op-b1', 'op-b2', 'op-b3')]
            fenced_ids = [e['id'] for b_ in fx.reg['retire_batches'] for e in b_['entries'] if not e.get('dependency_of') and not e.get('requires_root')]
            chk(all(x['rc'] == 0 and x['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' for x in rs)
                and not any(fx.startable(i) for i in fenced_ids), 'recover_keeps_every_fence', result=[x['stdout'] for x in rs])
        with phase('handover'):
            lane = fx.lane()
            chk(lane['rc'] == 0 and lane['out'][0]['status'] == 'LANE_RAN', 'lane_takes_over_after_release')
            for f in ('restore.json', 'recovery.json', 'grandchild.json'):
                (fx.markers / f).unlink()
            holder = fx.lane(hold_ms=1500, wait=False)
            chk(fx.wait_marker('lane-holding'), 'lane_holding')
            busy = fx.wrapper('sat-2f7dde62-r7-recover')
            chk(busy['rc'] == 75 and busy['status'][-1]['status'] == 'DEPLOY_LOCK_BUSY' and busy['status'][-1]['holder_alive'] is True
                and not (fx.markers / 'restore.json').exists(), 'recover_refused_while_lane_holds')
            holder.communicate(timeout=30)
            (fx.markers / 'lane-holding').unlink()
            again = fx.wrapper('sat-2f7dde62-r7-recover')
            chk(again['rc'] == 0 and (fx.markers / 'recovery.json').exists(), 'recover_takes_over_after_lane')
        with phase('recover_lock_busy'):
            holder = fx.lane(hold_ms=1500, wait=False)
            fx.wait_marker('lane-holding')
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-busy')
            holder.communicate(timeout=30)
            (fx.markers / 'lane-holding').unlink()
            chk(r['rc'] == 75 and not (fx.fstate / 'op-busy').exists(), 'fence_refused_lock_busy_no_journal')
        with phase('recover_dependency_mismatch'):
            dep = fx.p(DEPS[0])
            os.chmod(dep, 0o755)
            r = fx.wrapper('sat-2f7dde62-r7-recover')
            r2 = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-b3')
            os.chmod(dep, 0o700)
            chk(r['rc'] == 65 and r['status'][0]['code'] == 'DEPENDENCY_MODE_MISMATCH' and r2['rc'] == 65 and not fx.lock.exists(),
                'dependency_mode_mismatch_refused_before_lock')
        with phase('unfence_b3_b2_b1'):
            # owner-approved removal of start control (not a recovery step), so the next scenarios start clean
            rs = [fx.fence('unfence', '--state-dir', S, '--operation-id', o) for o in ('op-b3', 'op-b2', 'op-b1')]
            chk(all(x['rc'] == 0 and x['stdout'][0]['status'] == 'UNFENCED' for x in rs), 'unfence_three_batches', result=[x['stdout'] for x in rs])
        with phase('recover_midway_failure'):
            fx.start_inflight('codex69-b31af620', 60)
            r = fx.fence('apply', '--batch', '3', '--state-dir', S, '--operation-id', 'op-fail', '--drain-timeout-s', '0.5')
            fenced = r['stdout'][0]['detail'].get('fenced') if r['stdout'] else []
            want = [e['id'] for e in fx.reg['retire_batches'][2]['entries'] if not e.get('dependency_of') and not e.get('requires_root')]
            chk(r['rc'] == 3 and r['stdout'][0]['code'] == 'DRAIN_TIMEOUT' and fenced == want
                and not fx.startable('codex48-2931452a') and not fx.startable('codex69-b31af620'), 'drain_timeout_keeps_every_fence', fenced=fenced)
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-fail')
            chk(rc['rc'] == 0 and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and not any(fx.startable(i) for i in want),
                'midway_failure_recovered_fences_kept')
            fx.inflight[-1].kill()
            fx.inflight[-1].wait()
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-fail')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', 'midway_failure_then_owner_unfence')
        with phase('unfence_precheck_failure'):
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-pre')
            timer = Path(fx.reg['timers'][0]['path'])
            original = timer.read_bytes()
            timer.write_bytes(original + b'# drift\n')
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-pre')
            chk(applied(r) and rb['rc'] == 3 and rb['stdout'][0].get('code') == 'PRECHECK_FAILED'
                and not fx.startable('codex45-2931452a'), 'unfence_precheck_failure_keeps_fences', result=rb['stdout'])
            timer.write_bytes(original)
            os.utime(timer, ns=(base['meta'][str(timer)][6],) * 2)
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-pre')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', 'precheck_failure_then_unfence_after_repair')
        both_fenced = lambda: (fx.mode('codex45-2931452a'), fx.mode('codex46-2931452a')) == ('0000', '0000') \
            and not fx.startable('codex45-2931452a') and not fx.startable('codex46-2931452a')  # noqa: E731
        for kind, op, reason in (('readback', 'op-rbf', 'READBACK_FAILED_REFENCED'), ('restore', 'op-rsf', 'LIFT_FAILED_REFENCED'),
                                 ('journal', 'op-jnl', 'LIFT_FAILED_REFENCED')):
            with phase(f'unfence_{kind}_failure_refenced'):
                r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', op)
                f = fx.wrapper('drill-fence-fault', kind, op, S)
                out = f['stdout'][0] if f['stdout'] else {}
                ev = journal_events(fx, op)
                chk(applied(r) and f['rc'] == 0 and out.get('status') == 'UNFENCE_FAILED' and out.get('reason') == reason
                    and both_fenced() and 'REFENCED' in ev and ev[-2:] == ['UNFENCE_FAILED', 'COMMIT'], f'unfence_{kind}_failure_puts_fences_back', result=out, events=ev)
                rb = fx.fence('unfence', '--state-dir', S, '--operation-id', op)
                chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', f'unfence_{kind}_failure_then_unfence')
        with phase('unfence_interrupted_then_recover'):
            # An unfence (owner removal of control) killed mid-run: the operation stays open; nothing proceeds
            # on it (apply refuses, verify fails, unfence refuses) until recover has put every fence back.
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-int')
            f = fx.wrapper('drill-fence-fault', 'interrupt', 'op-int', S)
            v = verify_cli('--state-dir', S)
            again = fx.fence('apply', '--batch', '2', '--state-dir', S, '--operation-id', 'op-open')
            un = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-int')
            v2 = verify_cli('--state-dir', S)  # the refusal must not have closed it
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-int')
            v3 = verify_cli('--state-dir', S)
            chk(applied(r) and f['rc'] == 9 and v['status'] == 'VERIFY_FAILED' and v['open_operations'] == ['op-int']
                and again['stdout'][0].get('code') == 'OPEN_OPERATION_PRESENT' and not (fx.fstate / 'op-open').exists()
                and un['stdout'][0].get('code') == 'OPEN_RUN_RECOVER_FIRST'
                and v2['open_operations'] == ['op-int'] and v3['open_operations'] == [] and v3['status'] == 'VERIFIED'
                and rc['rc'] == 0 and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and both_fenced(),
                'interrupted_unfence_kept_open_until_recover_put_fences_back', recover=rc['stdout'], verify=v.get('open_operations'))
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-int')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', 'interrupted_unfence_then_unfence')
        with phase('unfence_refence_failure_uncontained'):
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-rff')
            f = fx.wrapper('drill-fence-fault', 'refence-fail', 'op-rff', S)
            out = f['stdout'][0] if f['stdout'] else {}
            v = verify_cli('--state-dir', S)
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-rff')
            chk(applied(r) and out.get('status') == 'UNFENCE_UNCONTAINED' and out.get('reason') == 'READBACK_FAILED_REFENCE_INCOMPLETE'
                and [x['status'] for x in out.get('refenced', [])].count('REFENCE_FAILED') == 1 and v['open_operations'] == ['op-rff']
                and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and both_fenced(), 'uncontained_stays_open_until_recover', result=out)
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-rff')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', 'uncontained_then_unfence')
        with phase('recover_readback_failure_stays_open'):
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-rrf')
            f1 = fx.wrapper('drill-fence-fault', 'interrupt', 'op-rrf', S)
            f2 = fx.wrapper('drill-fence-fault', 'recover-readback', 'op-rrf', S)
            out = f2['stdout'][0] if f2['stdout'] else {}
            v = verify_cli('--state-dir', S)
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-rrf')
            v2 = verify_cli('--state-dir', S)
            chk(applied(r) and f1['rc'] == 9 and out.get('status') == 'RECOVER_READBACK_FAILED' and v['open_operations'] == ['op-rrf']
                and both_fenced() and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and v2['open_operations'] == [],
                'recover_with_failed_readback_keeps_operation_open', result=out, events=journal_events(fx, 'op-rrf'))
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-rrf')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', 'recover_readback_failure_then_unfence')
        with phase('unfence_readback_after_refence_fails_stays_open'):
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-rb2')
            f = fx.wrapper('drill-fence-fault', 'readback-twice', 'op-rb2', S)
            out = f['stdout'][0] if f['stdout'] else {}
            v = verify_cli('--state-dir', S)
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-rb2')
            v2 = verify_cli('--state-dir', S)
            chk(applied(r) and out.get('status') == 'UNFENCE_UNCONTAINED' and out.get('reason', '').endswith('_READBACK_AFTER_REFENCE_FAILED')
                and both_fenced() and v['open_operations'] == ['op-rb2'] and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT'
                and v2['open_operations'] == [], 'unfence_closes_only_after_put_back_and_fresh_readback', result=out)
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-rb2')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', 'readback_after_refence_failure_then_unfence')
        with phase('unfenced_line_not_durable_never_counts_as_closed'):
            # UNFENCED visible but not synced, put-back done, readback after put-back fails, and the unclosed line
            # cannot be written: replay must still see the operation open (no COMMIT for UNFENCED).
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-und')
            f = fx.wrapper('drill-fence-fault', 'unfenced-not-durable', 'op-und', S)
            out = f['stdout'][0] if f['stdout'] else {}
            ev = journal_events(fx, 'op-und')
            v = verify_cli('--state-dir', S)
            again = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-und')
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-und')
            v2 = verify_cli('--state-dir', S)
            chk(applied(r) and out.get('status') == 'UNFENCE_UNCONTAINED' and 'JOURNAL_NOT_WRITTEN' in out.get('reason', '')
                and 'UNFENCED' in ev and 'COMMIT' not in ev and v['open_operations'] == ['op-und'] and both_fenced()
                and again['stdout'][0].get('code') == 'OPEN_RUN_RECOVER_FIRST'
                and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and v2['open_operations'] == [],
                'visible_unsynced_unfenced_is_not_closed', result=out, events=ev)
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-und')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED' and journal_events(fx, 'op-und')[-1] == 'COMMIT',
                'not_durable_then_unfence_committed')
        with phase('recover_commit_not_durable_stays_open'):
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-rcf')
            f1 = fx.wrapper('drill-fence-fault', 'interrupt', 'op-rcf', S)
            f2 = fx.wrapper('drill-fence-fault', 'recover-commit-fail', 'op-rcf', S)
            out = f2['stdout'][0] if f2['stdout'] else {}
            v = verify_cli('--state-dir', S)
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-rcf')
            v2 = verify_cli('--state-dir', S)
            chk(applied(r) and f1['rc'] == 9 and out.get('status') == 'RECOVER_NOT_CONFIRMED' and v['open_operations'] == ['op-rcf']
                and both_fenced() and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and v2['open_operations'] == [],
                'recovered_without_commit_stays_open', result=out)
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-rcf')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', 'recover_commit_failure_then_unfence')
        both_open = lambda: fx.startable('codex45-2931452a') and fx.startable('codex46-2931452a')  # noqa: E731
        with phase('commit_visible_but_unsynced_counts_as_closed_consistently'):
            # unfence: the COMMIT is visible though its sync failed -> the command and replay both say closed
            # (UNFENCED, durability unconfirmed); nothing is put back.
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-cvu')
            f = fx.wrapper('drill-fence-fault', 'commit-visible-unsynced', 'op-cvu', S)
            out = f['stdout'][0] if f['stdout'] else {}
            ev = journal_events(fx, 'op-cvu')
            v = verify_cli('--state-dir', S)
            chk(applied(r) and out.get('status') == 'UNFENCED' and out.get('journal') == 'CLOSED_UNCONFIRMED' and ev[-2:] == ['UNFENCED', 'COMMIT']
                and 'REFENCED' not in ev and v['open_operations'] == [] and v['status'] == 'VERIFIED' and both_open(),
                'unfence_visible_commit_closed_in_command_and_replay', result=out, events=ev)
            # recover: same rule
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-rcv')
            f1 = fx.wrapper('drill-fence-fault', 'interrupt', 'op-rcv', S)
            f2 = fx.wrapper('drill-fence-fault', 'recover-commit-visible', 'op-rcv', S)
            out = f2['stdout'][0] if f2['stdout'] else {}
            v = verify_cli('--state-dir', S)
            rc2 = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-rcv')
            chk(applied(r) and f1['rc'] == 9 and out.get('status') == 'RECOVER_NOT_CONFIRMED' and out.get('journal') == 'CLOSED_UNCONFIRMED'
                and v['open_operations'] == [] and both_fenced() and rc2['rc'] == 0 and rc2['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT',
                'recover_visible_commit_not_confirmed_new_process_reconfirms', result=out)
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-rcv')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', 'visible_commit_recover_then_unfence')
        with phase('signal_at_commit_cannot_reach_put_back'):
            # SIGTERM arrives right after the COMMIT is written: it is deferred past the decision and then ends the
            # process with its default disposition; the closed outcome stands and nothing is put back.
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-iac')
            f = fx.wrapper('drill-fence-fault', 'interrupt-at-commit', 'op-iac', S)
            ev = journal_events(fx, 'op-iac')
            v = verify_cli('--state-dir', S)
            chk(applied(r) and f['rc'] == 143 and ev[-2:] == ['UNFENCED', 'COMMIT'] and 'REFENCED' not in ev
                and v['open_operations'] == [] and v['status'] == 'VERIFIED' and both_open(), 'sigterm_at_commit_deferred_closed_stands',
                rc=f['rc'], events=ev)
        with phase('torn_commit_is_not_a_line'):
            # half a COMMIT line reaches the file: it is not a line, the closure did not happen, the fences go back,
            # and the next append starts on a line boundary (torn tail cut) and closes as UNFENCE_FAILED.
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-tor')
            f = fx.wrapper('drill-fence-fault', 'torn-commit', 'op-tor', S)
            out = f['stdout'][0] if f['stdout'] else {}
            ev = journal_events(fx, 'op-tor')
            v = verify_cli('--state-dir', S)
            chk(applied(r) and out.get('status') == 'UNFENCE_FAILED' and ev[-2:] == ['UNFENCE_FAILED', 'COMMIT'] and 'REFENCED' in ev
                and v['open_operations'] == [] and both_fenced(), 'torn_commit_not_closed_fences_back', result=out, events=ev)
            rb = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-tor')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'UNFENCED', 'torn_commit_then_unfence')
        def interrupted(op):
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', op)
            f = fx.wrapper('drill-fence-fault', 'interrupt', op, S)
            return applied(r) and f['rc'] == 9 and fx.startable('codex46-2931452a') and verify_cli('--state-dir', S)['open_operations'] == [op]
        def new_process_recovers(op):
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', op)
            v = verify_cli('--state-dir', S)
            ok = rc['rc'] == 0 and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and v['open_operations'] == [] and both_fenced()
            un = fx.fence('unfence', '--state-dir', S, '--operation-id', op)
            return ok and un['rc'] == 0 and un['stdout'][0]['status'] == 'UNFENCED', rc['stdout']
        for kind, op, want in (('recover-inode-fsync-fail', 'op-ifs', 'RECOVER_SYNC_FAILED'),
                               ('recover-fsync-fail-commit', 'op-fsc', 'RECOVER_NOT_CONFIRMED'),
                               ('recover-fsync-fail-closure', 'op-fsl', 'RECOVER_NOT_CONFIRMED'),
                               ('recover-syncfs-fail', 'op-sfs', 'RECOVER_SYNC_FAILED'),
                               ('recover-refenced-write-fail', 'op-rwf', 'RECOVER_REFUSED'),
                               ('recover-rfd-fstat-fail', 'op-rff2', 'RECOVER_SYNC_FAILED'),
                               ('recover-fsync-then-readback-fail', 'op-frf', 'RECOVER_SYNC_FAILED')):
            with phase(f'recover_{kind}_then_new_process'):
                pre = interrupted(op)
                f = fx.wrapper('drill-fence-fault', kind, op, S)
                out = f['stdout'][0] if f['stdout'] else {}
                v = verify_cli('--state-dir', S)
                # fsync of the COMMIT failed: the line is visible, so replay may show the closure only while every fence
                # is live in place; the run itself never reports success.  All other cases stay open.
                still_open = v['open_operations'] == ([] if kind == 'recover-fsync-fail-commit' else [op])
                # RECOVER_START could not be recorded: nothing may change (the lifted entry stays as it was)
                fences_ok = (fx.startable('codex46-2931452a') and out.get('code') == 'RECOVER_START_NOT_RECORDED'
                             if kind == 'recover-refenced-write-fail' else both_fenced())
                if kind == 'recover-fsync-then-readback-fail':
                    # the one put-back keeps both pieces of evidence: its bits changed, and its exact fsync failed
                    rb = [x for x in out.get('refenced') or [] if x.get('id') == 'codex46-2931452a']
                    sf = [x for x in out.get('sync_failures') or [] if x.get('id') == 'codex46-2931452a']
                    fences_ok = fences_ok and bool(rb) and rb[0].get('status') == 'REFENCE_FAILED' and rb[0].get('changed') is True \
                        and rb[0].get('inode_fsync') is False and rb[0].get('fsync_errno') == 5 \
                        and [x.get('reason') for x in sf] == ['INODE_FSYNC_FAILED'] and out.get('journal') is None
                chk(pre and f['rc'] == 0 and out.get('status') == want and not out.get('uncontrolled') and fences_ok and still_open,
                    f'{kind}_not_confirmed_fences_in_place', refenced=out.get('refenced'), result={k: out.get(k) for k in ('status', 'journal', 'sync_failures', 'journal_problems')},
                    open=v['open_operations'], events=journal_events(fx, op))
                if kind == 'recover-fsync-fail-commit':
                    # The unconfirmed closure is visible, so replay shows it closed while the fences hold.  A later
                    # locked operation must re-do the whole confirmation (control, inode-bound sync, FULL readback)
                    # before relying on it: with the readback broken (a timer drifted) both apply and unfence refuse.
                    timer = Path(fx.reg['timers'][0]['path'])
                    original, mtime = timer.read_bytes(), os.lstat(timer).st_mtime_ns
                    timer.write_bytes(original + b'# drift\n')
                    a = fx.fence('apply', '--batch', '2', '--state-dir', S, '--operation-id', 'op-open')
                    u = fx.fence('unfence', '--state-dir', S, '--operation-id', op)
                    timer.write_bytes(original)
                    os.utime(timer, ns=(mtime, mtime))
                    chk(a['stdout'][0].get('code') == 'RECOVERED_NOT_RECONFIRMED' and not (fx.fstate / 'op-open').exists()
                        and u['stdout'][0].get('code') == 'RECOVERED_NOT_RECONFIRMED' and both_fenced(),
                        'unconfirmed_closure_not_relied_on_without_full_reconfirmation', apply=a['stdout'], unfence=u['stdout'])
                ok, detail = new_process_recovers(op)
                chk(ok, f'{kind}_new_process_recovers_and_confirms', result=detail)
        with phase('recovered_closure_lost_live_state_reopens'):
            # A RECOVERED closure whose live state no longer holds (a fence bit lost, as after a crash that dropped the
            # mode change) is open again: verify reports it, apply refuses, and a new recover puts it back.
            pre = interrupted('op-drf')
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-drf')
            os.chmod(fx.entries['codex46-2931452a'][0], 0o700)  # the lost mode change
            v = verify_cli('--state-dir', S)
            again = fx.fence('apply', '--batch', '2', '--state-dir', S, '--operation-id', 'op-open')
            ok, detail = new_process_recovers('op-drf')
            chk(pre and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and v['open_operations'] == ['op-drf'] and v['status'] == 'VERIFY_FAILED'
                and again['stdout'][0].get('code') == 'OPEN_OPERATION_PRESENT' and ok, 'recovered_closure_needs_live_state', result=detail)
        with phase('normal_path_applied_recovered_applied_explicit'):
            # Same fixture, explicit statuses read back: APPLIED (drain PROVEN) -> recover confirmed (FENCED_CLOSED)
            # -> next APPLIED.  The applies run in a fresh PID namespace (every process inspectable); on a normal host
            # as non-root, root's processes keep the drain unproven (FENCED_DRAIN_INCOMPLETE) -- the listed root gap.
            a1 = fx.fence_pidns('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-na')
            o1 = a1['stdout'][0] if a1['stdout'] else {}
            v1 = verify_cli('--state-dir', S)
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-na')
            v2 = verify_cli('--state-dir', S)
            a2 = fx.fence_pidns('apply', '--batch', '2', '--state-dir', S, '--operation-id', 'op-nb')
            o2 = a2['stdout'][0] if a2['stdout'] else {}
            v3 = verify_cli('--state-dir', S)
            chk(a1['rc'] == 0 and o1.get('status') == 'APPLIED' and o1.get('drain') == 'PROVEN' and v1['operations'].get('op-na') == 'APPLIED'
                and rc['rc'] == 0 and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and v2['operations'].get('op-na') == 'FENCED_CLOSED'
                and v2['status'] == 'VERIFIED'
                and a2['rc'] == 0 and o2.get('status') == 'APPLIED' and o2.get('drain') == 'PROVEN' and v3['operations'].get('op-nb') == 'APPLIED'
                and v3['status'] == 'VERIFIED' and v3['open_operations'] == [],
                'same_fixture_APPLIED_then_RECOVERED_then_APPLIED', first=o1, recover=rc['stdout'], second=o2,
                first_wrapper=a1['status'], first_stderr=a1['stderr_tail'],
                lifecycles=[v1['operations'].get('op-na'), v2['operations'].get('op-na'), v3['operations'].get('op-nb')])
            u1 = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-nb')
            u2 = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-na')
            chk(u1['rc'] == 0 and u2['rc'] == 0, 'normal_path_then_unfence_both')
        with phase('from_applied_recover_confirmed_then_next_operation'):
            # Normal path on the same fixture: APPLIED -> recover (RECOVER_START opens, confirmed RECOVERED closes)
            # -> the next operation proceeds.
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-nr')
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-nr')
            ev = journal_events(fx, 'op-nr')
            nx = fx.fence('apply', '--batch', '2', '--state-dir', S, '--operation-id', 'op-nx')
            v = verify_cli('--state-dir', S)
            chk(applied(r) and rc['rc'] == 0 and rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and 'RECOVER_START' in ev
                and ev[-2:] == ['RECOVERED', 'COMMIT'] and applied(nx) and v['status'] == 'VERIFIED' and both_fenced(),
                'applied_recover_confirmed_next_apply_proceeds', events=ev)
            u1 = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-nx')
            u2 = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-nr')
            chk(u1['rc'] == 0 and u2['rc'] == 0, 'applied_recover_then_unfence_both')
        with phase('from_applied_recover_interrupted_blocks_until_confirmed'):
            # APPLIED -> recover killed right after RECOVER_START: the operation is open; nothing relies on it
            # (apply and unfence refuse) until a new process confirms the recovery; then the next operation proceeds.
            other = fx.fence('apply', '--batch', '2', '--state-dir', S, '--operation-id', 'op-nx2')  # another, normal operation
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-ri')
            f = fx.wrapper('drill-fence-fault', 'recover-interrupt-after-start', 'op-ri', S)
            v = verify_cli('--state-dir', S)
            a = fx.fence('apply', '--batch', '3', '--state-dir', S, '--operation-id', 'op-nx3')
            u = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-ri')
            uo = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-nx2')
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-ri')
            nx = fx.fence('apply', '--batch', '3', '--state-dir', S, '--operation-id', 'op-nx3')
            chk(applied(other) and applied(r) and f['rc'] == 9 and v['open_operations'] == ['op-ri'], 'recover_interrupted_after_start_is_open')
            chk(code_of(a) == 'OPEN_OPERATION_PRESENT' and code_of(u) == 'OPEN_RUN_RECOVER_FIRST'
                and code_of(uo) == 'OPEN_OPERATION_PRESENT' and code_of(rc) == 'RECOVERED_FENCES_KEPT'
                and applied(nx) and both_fenced(), 'recover_start_suspends_every_release_until_confirmed',
                apply=[code_of(a), a['status'][-1:]], unfence_same=code_of(u), unfence_other=code_of(uo), recover=code_of(rc),
                next_apply=[code_of(nx), nx['status'][-1:]], fault_rc=f['rc'], fault_status=f['status'][-2:])
            for o in ('op-nx3', 'op-nx2', 'op-ri'):
                fx.fence('unfence', '--state-dir', S, '--operation-id', o)
        with phase('superseded_history_not_revived_after_confirmed_recovery'):
            # A RESTORED line from before a confirmed recovery (whose own REFENCED line for that id was lost) must not
            # come back when a later unfence opens the operation: the baseline is the confirmed closure.
            r = fx.fence('apply', '--batch', '1', '--state-dir', S, '--operation-id', 'op-bl')
            f1 = fx.wrapper('drill-fence-fault', 'interrupt-after-restored', 'op-bl', S)
            f2 = fx.wrapper('drill-fence-fault', 'recover-refenced-one-write-fail', 'op-bl', S)
            out2 = f2['stdout'][0] if f2['stdout'] else {}
            f3 = fx.wrapper('drill-fence-fault', 'interrupt-at-unfence-start', 'op-bl', S)
            v = verify_cli('--state-dir', S)
            rows46 = [e for e in v['entries'] if e['id'] == 'codex46-2931452a']
            ev = journal_events(fx, 'op-bl')
            chk(applied(r) and f1['rc'] == 9 and out2.get('status') == 'RECOVERED_FENCES_KEPT'
                and ev.count('REFENCED') == 1 and 'RESTORED' in ev and f3['rc'] == 9 and v['open_operations'] == ['op-bl']
                and rows46 and rows46[0].get('dir') == 'FENCED_NONROOT' and 'error' not in rows46[0] and both_fenced(),
                'confirmed_closure_is_the_replay_baseline', codex46=rows46, events=ev)
            rc = fx.fence('recover', '--state-dir', S, '--operation-id', 'op-bl')
            un = fx.fence('unfence', '--state-dir', S, '--operation-id', 'op-bl')
            chk(rc['stdout'][0]['status'] == 'RECOVERED_FENCES_KEPT' and un['rc'] == 0, 'baseline_case_then_recover_and_unfence',
                recover=rc['stdout'], recover_rc=rc['rc'], recover_stderr=rc['stderr_tail'], unfence=un['stdout'][:1])
        with phase('final_readback'):
            after = fx.snapshot()
            diff = sorted(k for k in set(base['meta']) | set(after['meta']) if base['meta'].get(k) != after['meta'].get(k) or base['sha'].get(k) != after['sha'].get(k))
            known = [k for k in diff if k in fx.KNOWN_WRITES]
            diff = [k for k in diff if k not in fx.KNOWN_WRITES]
            # the deploy-backups dir mtime/nlink changes with that one known file; directories carry no mtime here
            chk(not diff and base['package'] == after['package'] and not fx.lock.exists(), 'final_inventory_and_package_identical_lock_absent',
                diff=diff[:20], known_controller_writes=known)
        with phase('base_recovery_takes_over'):
            for f in ('restore.json', 'recovery.json', 'grandchild.json'):
                if (fx.markers / f).exists():
                    (fx.markers / f).unlink()
            r = fx.wrapper('sat-2f7dde62-r7-recover')
            chk(r['rc'] == 0 and (fx.markers / 'recovery.json').exists() and not fx.lock.exists(), 'base_recovery_entry_usable_after_unfence')
        if controller_session:
            with phase('controller_separate_fixture_session_not_handover_evidence'):
                env = {**os.environ, 'JP8_FIXTURE_RUN': f'jp107drill{sample}{os.getpid()}'}
                env['PYTHONDONTWRITEBYTECODE'] = '1'
                p = subprocess.run([PY, '-B', '-m', 'unittest', '-v', 'test_controller.Scenarios.test_76_jp107_real_wrapper_preflight_then_session_and_failure_recovery'],
                                   cwd=fx.package, env=env, capture_output=True, text=True, timeout=1200)
                runs = [json.loads(l) for l in p.stdout.splitlines() if l.startswith('{"jp107_real_wrapper_run"')]
                emit({'sample': sample, 'controller_session_raw': runs, 'unittest_tail': p.stderr[-800:]})
                chk(p.returncode == 0 and 'OK' in p.stderr and 'skipped' not in p.stderr and len(runs) == 4, 'controller_separate_fixture_preflight_session_and_rollback')
    finally:
        fx.cleanup()
    return phases, chk.failures


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--package', required=True)
    ap.add_argument('--repo', required=True)
    ap.add_argument('--work', required=True)
    ap.add_argument('--samples', type=int, default=3)
    ap.add_argument('--log')
    args = ap.parse_args(argv)
    if not sudo_ok():
        raise SystemExit('NEEDS_PASSWORDLESS_SUDO_FOR_ROOT_WRITTEN_ANCHOR (isolated VM only)')
    work = Path(args.work)
    work.mkdir(parents=True, exist_ok=True)
    log = open(args.log, 'a', encoding='utf-8') if args.log else None

    def emit(row):
        line = json.dumps({'t_wall': time.strftime('%Y-%m-%dT%H:%M:%S%z'), **row}, ensure_ascii=False, default=str)
        print(line, flush=True)
        if log:
            log.write(line + '\n')
            log.flush()

    src = Path(os.path.realpath(args.package))
    src_seal = verify_package(src)
    base = install_root_owned(src)
    package = base / 'controller'
    emit({'environment': env_info(work, package, args.repo), 'synthetic': True, 'not_production_timing': True,
          'install': {'from': str(src), 'to': str(package), 'seal_sha256': src_seal, 'owner': 'root:root', 'file_mode': '0444', 'dir_mode': '0555',
                      'copy_identical': True, 'note': 'isolated /opt path under the approved premise; production location not yet approved'}})
    samples, failures = [], []
    try:
        for i in range(args.samples):
            phases, failed = run_sample(work / f'sample-{i}', i, emit, package, args.repo)
            samples.append(phases)
            failures += [f'{i}:{f}' for f in failed]
    finally:
        uninstall(base)
    keys = list(samples[0]) if samples else []
    stats = {k: {'ms': [s.get(k) for s in samples], 'max': max(s.get(k, 0) for s in samples)} for k in keys}
    full_rollback = [s.get('unfence_b3_b2_b1', 0) for s in samples]
    final = [s.get('final_readback', 0) for s in samples]
    spread = max((max(v['ms']) - min(v['ms'])) for k, v in stats.items() if None not in v['ms'] and k != 'controller_separate_fixture_session_not_handover_evidence') if samples else 0
    emit({'summary': {'samples': len(samples), 'phases': stats, 'failures': failures,
                      'isolated_rollback_reserve_ms': {'slowest_full_rollback': max(full_rollback or [0]), 'final_readback': max(final or [0]),
                                                       'observed_spread_excluding_controller_session': spread,
                                                       'recommended': max(full_rollback or [0]) + max(final or [0]) + spread},
                      'note': 'synthetic fixture in an isolated VM; not production timing, not production mutual-exclusion evidence'}})
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main())
