#!/usr/bin/env python3
"""JP-107 isolated drill: synthetic fixture, real OS lock, real candidate tools.

Everything here is synthetic.  Directory names follow the 15:44 / 10:44
read-only receipts so the batches can be traced, but no file content, SHA,
mode or owner below is production evidence, and no timing here is a
production timing.  The fixture is built under a fresh directory; nothing
outside it is read or written except the repo's own committed tool files and
the real tick module (busyLockReport) used read-only.

    python3 deploy/shared-deploy-lock/drill.py --work <dir> [--samples 3] [--log <jsonl>]

Flow of one sample (one fixture, each step uses what the previous left):
  preflight -> drain + batch 1 -> batch 2 -> batch 3 -> co-lock/switch ->
  handover -> recover: lock busy / dependency mismatch / mid-way failure /
  rollback readback failure -> final readback -> BASE recovery takes over.
"""
import argparse
import hashlib
import json
import os
import platform
import shutil
import signal
import stat
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
TOOLS = ('deploy-staged.mjs', 'fence.py', 'lockcheck.py', 'reaper.py')
NODE = shutil.which('node') or 'node'
PY = os.path.realpath(sys.executable)
DEPS = ('config/jcv-development', 'state/deploy-backups/prod-data-recovery-20261104-edcfbbea',
        'state/deploy-backups/sat-2f7dde62-r7')
TIMERS = ('release', 'postclose', 'recording-preflight', 'drive-receive', 'biaotai-preview', 'mainline-deadline')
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
import { withProductionLock } from './lib/production-lock.mjs'
const { busyLockReport } = await import(process.env.JP107_REAL_TICK)
const hold = Number(process.argv[2] || 0)
const podcast = path.resolve(import.meta.dirname, '..')
const locked = await withProductionLock(podcast, async () => {
  fs.writeFileSync(path.join(process.env.JP107_MARKERS, `lane-${process.pid}.json`), JSON.stringify({ t: process.hrtime.bigint().toString() }))
  if (hold) { fs.writeFileSync(path.join(process.env.JP107_MARKERS, 'lane-holding'), String(process.pid)); await delay(hold) }
})
if (locked.busy) { const r = busyLockReport(locked); console.log(JSON.stringify(r.line)); process.exitCode = r.exitCode }
else console.log(JSON.stringify({ status: 'LANE_RAN' }))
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


class Fixture:
    def __init__(self, work):
        self.w = Path(os.path.realpath(work))
        self.root = self.w / 'root'
        self.pkg = self.w / 'pkg'
        self.markers = self.w / 'markers'
        self.fstate = self.w / 'fence-state'
        self.lock = self.root / 'podcast/data/.production-tick.lock'
        self.inflight = []

    # -- build ---------------------------------------------------------
    def build(self):
        self.w.mkdir(parents=True)
        for d in (self.root / 'podcast/data', self.root / 'podcast/tools/lib', self.pkg, self.markers, self.fstate):
            d.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(REPO / 'podcast/tools/lib/production-lock.mjs', self.root / 'podcast/tools/lib/production-lock.mjs')
        write(self.root / 'podcast/tools/run-podcast-production-tick.mjs', LANE, 0o644)
        for t in TOOLS:
            shutil.copyfile(HERE / t, self.pkg / t)
        for d in DEPS:
            (self.w / d).mkdir(parents=True, exist_ok=True)
            os.chmod(self.w / d, 0o700)
        write(self.w / 'config/jcv-development/state.json', '{"synthetic":true}\n', 0o600)
        entries = {}
        for ident, batch, family, flags in LEGACY:
            base = self.w / ('state/deploy-staging/' + ident.split(':', 1)[1] if ident.startswith('staging:') else 'state/deploy-backups/' + ident)
            base.mkdir(parents=True, exist_ok=True)
            launch = 'controller.py' if family in ('attempt', 'controller') else 'rollback.py'
            write(base / launch, LEGACY_SRC[family], 0o700)
            write(base / 'state.json', json.dumps({'synthetic_state': ident}) + '\n', 0o600)
            os.chmod(base, 0o700)
            entries[ident] = (base, launch, batch, flags)
        self.entries = entries
        # Preserved originals: orphan attempt lock and the codex47 lock-recovery set.
        write(self.w / 'state/deploy-backups/jp58-v4/command.lock', '4242\n', 0o600)
        for name, text, mode in (('metadata.json', '{"pid_exists":false}\n', 0o644), ('original.bytes', '4242\n', 0o600), ('retired.lock', '4242\n', 0o600)):
            write(self.w / 'state/lock-recovery/codex47-2727450' / name, text, mode)
        for t in TIMERS:
            write(self.w / f'systemd/user/jcv-podcast-{t}.timer', f'[Timer]\n# synthetic {t}\nOnCalendar=*:0/5\n', 0o644)
        # Retained BASE recovery entry (rollback.sh -> timeout restore.py -> recovery.main).
        r = self.w / 'state/deploy-backups/sat-2f7dde62-r7-recover'
        r.mkdir(parents=True)
        write(r / 'contract.json', json.dumps({'root': str(self.root), 'pkg': str(self.pkg), 'wrapper': str(self.pkg / 'deploy-staged.mjs'),
                                               'markers': str(self.markers), 'node': NODE}) + '\n', 0o600)
        write(r / 'rollback.sh', ROLLBACK_SH, 0o700)
        write(r / 'restore.py', RESTORE, 0o600)
        write(r / 'recovery.py', RECOVERY, 0o600)
        os.chmod(r, 0o700)
        self.recover_dir = r
        self.write_registry()

    def write_registry(self):
        deps = [spec(self.w / d, 'dir') for d in DEPS] + [spec(self.w / 'config/jcv-development/state.json')]
        ops = []
        for b in (1, 2, 3):
            ops.append(['apply', '--batch', str(b), '--state-dir', str(self.fstate), '--operation-id', f'op-b{b}'])
        ops += [['apply', '--batch', '3', '--state-dir', str(self.fstate), '--operation-id', 'op-fail', '--drain-timeout-s', '0.5'],
                ['apply', '--batch', '1', '--state-dir', str(self.fstate), '--operation-id', 'op-busy'],
                ['apply', '--batch', '1', '--state-dir', str(self.fstate), '--operation-id', 'op-rbf']]
        ops += [['rollback', '--state-dir', str(self.fstate), '--operation-id', o] for o in ('op-b1', 'op-b2', 'op-b3', 'op-fail', 'op-rbf')]
        reg = {
            'schema': 'jp107-shared-deploy-lock-registry/v1',
            'synthetic': True,
            'runtime_root': str(self.root),
            'lock_owner_uid': os.getuid(),
            'lock_owner_name': 'synthetic-for-chenkuichen',
            'production_lock_module_sha256': sha(self.root / 'podcast/tools/lib/production-lock.mjs'),
            'wrapper': {'path': str(self.pkg / 'deploy-staged.mjs'), 'sha256': sha(self.pkg / 'deploy-staged.mjs'), 'python': PY,
                        'reaper': {'path': str(self.pkg / 'reaper.py'), 'sha256': sha(self.pkg / 'reaper.py')}},
            'retained': [
                {'id': 'sat-2f7dde62-r7-recover', 'argv': ['/bin/bash', str(self.recover_dir / 'rollback.sh')], 'cwd': str(self.recover_dir),
                 'files': [spec(self.recover_dir / n) for n in ('rollback.sh', 'restore.py', 'recovery.py', 'contract.json')]
                 + [spec(self.pkg / 'lockcheck.py')], 'dependencies': deps, 'allowed_args': [[]]},
                {'id': 'jp107-fence', 'argv': [PY, '-B', str(self.pkg / 'fence.py')], 'cwd': str(self.pkg),
                 'files': [spec(self.pkg / 'fence.py'), spec(self.pkg / 'lockcheck.py')], 'dependencies': deps, 'allowed_args': ops},
            ],
            'retire_batches': [],
            'preserved': [spec(self.w / 'state/deploy-backups/jp58-v4/command.lock')]
            + [spec(self.w / 'state/lock-recovery/codex47-2727450' / n) for n in ('metadata.json', 'original.bytes', 'retired.lock')],
            'timers': [spec(self.w / f'systemd/user/jcv-podcast-{t}.timer') for t in TIMERS],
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
        self.digest = hashlib.sha256(data).hexdigest()  # the out-of-band trust anchor value
        self.reg = reg

    # -- helpers -------------------------------------------------------
    def env(self):
        return {**os.environ, 'JP107_REAL_TICK': str(REPO / 'podcast/tools/run-podcast-production-tick.mjs'), 'JP107_MARKERS': str(self.markers),
                'JCV_SHARED_DEPLOY_REGISTRY': str(self.w / 'registry.json'), 'JCV_SHARED_DEPLOY_REGISTRY_SHA256': self.digest}

    def wrapper(self, entry, *args, digest=None):
        cmd = [NODE, str(self.pkg / 'deploy-staged.mjs'), '--registry', str(self.w / 'registry.json'),
               '--registry-sha256', digest or self.digest, '--entry', entry]
        if args:
            cmd += ['--', *args]
        p = subprocess.run(cmd, capture_output=True, text=True, env=self.env(), timeout=300)
        status = [json.loads(line) for line in p.stderr.splitlines() if line.startswith('{"tool":"jp107-deploy-staged"')]
        out = []
        for line in p.stdout.splitlines():
            try:
                out.append(json.loads(line))
            except ValueError:
                pass
        return {'rc': p.returncode, 'status': status, 'stdout': out, 'stderr_tail': p.stderr[-400:]}

    def fence(self, *args):
        return self.wrapper('jp107-fence', *args)

    def lane(self, hold_ms=0, wait=True):
        cmd = [NODE, str(self.root / 'podcast/tools/run-podcast-production-tick.mjs'), str(hold_ms)]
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

    def snapshot(self):
        """Identity of every byte under state/, config/, systemd/ and the
        package; fence-state and markers are excluded (drill output)."""
        rows = {}
        for top in ('state', 'config', 'systemd', 'pkg'):
            for dirpath, dirnames, filenames in os.walk(self.w / top):
                for n in dirnames + filenames:
                    p = Path(dirpath, n)
                    st = os.lstat(p)
                    row = (stat.S_IFMT(st.st_mode), stat.S_IMODE(st.st_mode), st.st_uid, st.st_ino, st.st_nlink, st.st_size,
                           st.st_mtime_ns if not stat.S_ISDIR(st.st_mode) else None)
                    rows[str(p.relative_to(self.w))] = row
                # walking into a fenced dir is impossible for non-root; the
                # drill only snapshots with every fence lifted.
        files = {k: sha(self.w / k) for k, v in rows.items() if stat.S_ISREG(v[0])}
        return {'meta': rows, 'sha': files}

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
        # lift any fence left by a failing sample so the dir can be removed
        for ident, (base, *_rest) in getattr(self, 'entries', {}).items():
            try:
                if stat.S_IMODE(os.lstat(base).st_mode) == 0:
                    os.chmod(base, 0o700)
            except FileNotFoundError:
                pass


def env_info(work):
    info = {'platform': platform.platform(), 'python': platform.python_version(), 'machine': platform.machine(),
            'cpus': os.cpu_count()}
    info['node'] = subprocess.run([NODE, '--version'], capture_output=True, text=True).stdout.strip()
    try:
        info['mem_total_kb'] = int(next(l for l in open('/proc/meminfo') if l.startswith('MemTotal')).split()[1])
    except (OSError, StopIteration):
        info['mem_total_kb'] = None
    fs = subprocess.run(['stat', '-f', '-c', '%T', str(work)], capture_output=True, text=True)
    info['filesystem'] = fs.stdout.strip() if fs.returncode == 0 else 'unknown'
    head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=REPO, capture_output=True, text=True)
    info['repo_head'] = head.stdout.strip() if head.returncode == 0 else 'unknown'
    dirty = subprocess.run(['git', 'status', '--porcelain', '--', 'deploy/shared-deploy-lock'], cwd=REPO, capture_output=True, text=True)
    info['tool_tree_dirty'] = bool(dirty.stdout.strip()) if dirty.returncode == 0 else 'unknown'
    info['tool_sha256'] = {t: sha(HERE / t) for t in TOOLS}
    info['production_lock_module_sha256'] = sha(REPO / 'podcast/tools/lib/production-lock.mjs')
    return info


class Check:
    def __init__(self, log):
        self.log, self.failures = log, []

    def __call__(self, ok, name, **detail):
        self.log({'check': name, 'ok': bool(ok), **detail})
        if not ok:
            self.failures.append(name)


def run_sample(work, sample, emit):
    fx = Fixture(work)
    phases = {}
    chk = Check(lambda row: emit({'sample': sample, **row}))

    def phase(name):
        class P:
            def __enter__(s):
                s.t = time.monotonic_ns()
                return s

            def __exit__(s, *exc):
                phases[name] = (time.monotonic_ns() - s.t) / 1e6
                emit({'sample': sample, 'phase': name, 'ms': phases[name], 'error': repr(exc[1]) if exc[1] else None})
        return P()

    try:
        with phase('build_fixture'):
            fx.build()
        files = sum(len(f) for _d, _s, f in os.walk(fx.w))
        size = sum(os.lstat(Path(d, n)).st_size for d, _s, fs in os.walk(fx.w) for n in fs)
        emit({'sample': sample, 'fixture': {'files': files, 'bytes': size, 'registry_sha256': fx.digest}})
        with phase('preflight'):
            base = fx.snapshot()
            v = subprocess.run([PY, '-B', str(fx.pkg / 'fence.py'), 'verify', '--registry', str(fx.w / 'registry.json'), '--registry-sha256', fx.digest],
                               capture_output=True, text=True)
            pre = json.loads(v.stdout)
            chk(pre['status'] == 'VERIFIED' and not pre['lock_present'], 'preflight_registry_inventory_lock_absent')
            bad = fx.wrapper('jp107-fence', 'apply', '--batch', '1', '--state-dir', str(fx.fstate), '--operation-id', 'op-b1', digest='0' * 64)
            chk(bad['rc'] == 65 and bad['status'][0]['code'] == 'REGISTRY_DIGEST_MISMATCH' and not fx.lock.exists(), 'untrusted_registry_refused_before_lock')
            free = fx.wrapper('jp107-fence', 'apply', '--batch', '2', '--state-dir', str(fx.fstate), '--operation-id', 'free-choice')
            chk(free['rc'] == 65 and free['status'][0]['code'] == 'ENTRY_ARGS_NOT_ALLOWED', 'caller_chosen_operation_refused')
            direct = subprocess.run([PY, '-B', str(fx.pkg / 'fence.py'), 'apply', '--registry', str(fx.w / 'registry.json'), '--registry-sha256', fx.digest,
                                     '--batch', '1', '--state-dir', str(fx.fstate), '--operation-id', 'direct'], capture_output=True, text=True)
            chk(json.loads(direct.stdout).get('code') == 'LOCK_NOT_HELD' and not (fx.fstate / 'direct').exists(), 'fence_without_shared_lock_refused')
        with phase('drain_and_batch1'):
            fx.start_inflight('codex45-2931452a', 1.0)
            r = fx.fence('apply', '--batch', '1', '--state-dir', str(fx.fstate), '--operation-id', 'op-b1')
            res = {x['id']: x for x in r['stdout'][0]['results']} if r['stdout'] else {}
            chk(r['rc'] == 0 and res.get('codex45-2931452a', {}).get('probe') == 'START_REFUSED_EACCES'
                and res.get('codex43-80bcd244', {}).get('status') == 'NOT_FENCED_REQUIRES_ROOT', 'batch1_fenced_after_inflight_drained', result=r['stdout'])
        with phase('batch2'):
            r = fx.fence('apply', '--batch', '2', '--state-dir', str(fx.fstate), '--operation-id', 'op-b2')
            chk(r['rc'] == 0 and all(x['status'] == 'FENCED_NONROOT' for x in r['stdout'][0]['results']), 'batch2_fenced', result=r['stdout'])
        with phase('batch3'):
            r = fx.fence('apply', '--batch', '3', '--state-dir', str(fx.fstate), '--operation-id', 'op-b3')
            res = {x['id']: x['status'] for x in r['stdout'][0]['results']} if r['stdout'] else {}
            chk(r['rc'] == 0 and res.get('prod-data-recovery-20261104-edcfbbea') == 'NOT_FENCED_RECOVERY_DEPENDENCY'
                and res.get('sat-2f7dde62-r7') == 'NOT_FENCED_RECOVERY_DEPENDENCY' and res.get('codex76-5ab3e9ff') == 'NOT_FENCED_REQUIRES_ROOT'
                and res.get('staging:sat-2f7dde62-r7') == 'FENCED_NONROOT', 'batch3_fenced_dependencies_kept', result=res)
        with phase('verify_batches'):
            v = subprocess.run([PY, '-B', str(fx.pkg / 'fence.py'), 'verify', '--registry', str(fx.w / 'registry.json'), '--registry-sha256', fx.digest,
                                '--state-dir', str(fx.fstate)], capture_output=True, text=True)
            ver = json.loads(v.stdout)
            chk(ver['status'] == 'VERIFIED', 'verify_all_batches', entries=ver['entries'])
            launched = subprocess.run([PY, str(fx.entries['codex46-2931452a'][0] / 'rollback.py'), str(fx.markers / 'legacy46')], capture_output=True)
            chk(launched.returncode != 0 and not (fx.markers / 'legacy46').exists(), 'fenced_legacy_launch_refused_no_write')
        with phase('colock_switch'):
            proc = subprocess.Popen([NODE, str(fx.pkg / 'deploy-staged.mjs'), '--registry', str(fx.w / 'registry.json'), '--registry-sha256', fx.digest,
                                     '--entry', 'sat-2f7dde62-r7-recover'], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=fx.env())
            chk(fx.wait_marker('restore.json'), 'recover_started_under_lock')
            lane = fx.lane()
            chk(lane['rc'] == 0 and lane['out'] and lane['out'][0]['status'] == 'TICK_ALREADY_RUNNING'
                and not list(fx.markers.glob('lane-*.json')), 'lane_refused_before_write_tick_already_running', lane=lane)
            # direct legacy common-lock entry is refused by the held lock as well
            out, err = proc.communicate(timeout=120)
            st = [json.loads(x) for x in err.splitlines() if x.startswith('{"tool"')]
            restore = json.loads((fx.markers / 'restore.json').read_text())
            gc = json.loads((fx.markers / 'grandchild.json').read_text())
            chk(proc.returncode == 0 and restore['held']['status'] == 'HELD_BY_ANCESTOR' and restore['nested']['busy'] is True
                and (fx.markers / 'recovery.json').exists(), 'recover_chain_held_lock_nested_reacquire_busy')
            chk(gc['lock_present'] and gc['holder'] == f"{st[0]['pid']}\n" and st[-1]['status'] == 'LOCK_RELEASED'
                and not fx.lock.exists(), 'lock_held_until_detached_grandchild_ended')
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
            r = fx.fence('apply', '--batch', '1', '--state-dir', str(fx.fstate), '--operation-id', 'op-busy')
            holder.communicate(timeout=30)
            (fx.markers / 'lane-holding').unlink()
            chk(r['rc'] == 75 and not (fx.fstate / 'op-busy').exists(), 'fence_refused_lock_busy_no_journal')
        with phase('recover_dependency_mismatch'):
            dep = fx.w / DEPS[0]
            os.chmod(dep, 0o755)
            r = fx.wrapper('sat-2f7dde62-r7-recover')
            r2 = fx.fence('rollback', '--state-dir', str(fx.fstate), '--operation-id', 'op-b3')
            os.chmod(dep, 0o700)
            chk(r['rc'] == 65 and r['status'][0]['code'] == 'DEPENDENCY_MODE_MISMATCH' and r2['rc'] == 65 and not fx.lock.exists(),
                'dependency_mode_mismatch_refused_before_lock')
        with phase('rollback_b3_b2_b1'):
            rs = [fx.fence('rollback', '--state-dir', str(fx.fstate), '--operation-id', o) for o in ('op-b3', 'op-b2', 'op-b1')]
            chk(all(x['rc'] == 0 and x['stdout'][0]['status'] == 'ROLLED_BACK' for x in rs), 'rollback_three_batches',
                result=[x['stdout'] for x in rs])
        with phase('recover_midway_failure'):
            fx.start_inflight('codex69-b31af620', 60)
            r = fx.fence('apply', '--batch', '3', '--state-dir', str(fx.fstate), '--operation-id', 'op-fail', '--drain-timeout-s', '0.5')
            fenced_before = r['stdout'][0]['detail'].get('fenced') if r['stdout'] else None
            probe = os.access(fx.entries['codex48-2931452a'][0] / 'rollback.py', os.R_OK)
            chk(r['rc'] == 3 and r['stdout'][0]['code'] == 'DRAIN_TIMEOUT' and fenced_before and not probe, 'midway_failure_keeps_control',
                fenced=fenced_before)
            fx.inflight[-1].kill()
            fx.inflight[-1].wait()
            rb = fx.fence('rollback', '--state-dir', str(fx.fstate), '--operation-id', 'op-fail')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'ROLLED_BACK', 'midway_failure_rolled_back')
        with phase('recover_readback_failure'):
            r = fx.fence('apply', '--batch', '1', '--state-dir', str(fx.fstate), '--operation-id', 'op-rbf')
            timer = Path(fx.reg['timers'][0]['path'])
            original = timer.read_bytes()
            timer.write_bytes(original + b'# drift\n')
            rb = fx.fence('rollback', '--state-dir', str(fx.fstate), '--operation-id', 'op-rbf')
            still = not os.access(fx.entries['codex45-2931452a'][0] / 'rollback.py', os.R_OK)
            chk(r['rc'] == 0 and rb['rc'] == 3 and rb['stdout'][0]['status'] == 'ROLLBACK_FAILED' and still, 'readback_failure_keeps_fence_not_success',
                result=rb['stdout'])
            timer.write_bytes(original)
            os.utime(timer, ns=(base['meta'][str(timer.relative_to(fx.w))][6],) * 2)
            rb = fx.fence('rollback', '--state-dir', str(fx.fstate), '--operation-id', 'op-rbf')
            chk(rb['rc'] == 0 and rb['stdout'][0]['status'] == 'ROLLED_BACK', 'readback_failure_then_rollback_after_repair')
        with phase('final_readback'):
            after = fx.snapshot()
            diff = sorted(k for k in set(base['meta']) | set(after['meta']) if base['meta'].get(k) != after['meta'].get(k) or base['sha'].get(k) != after['sha'].get(k))
            chk(not diff and not fx.lock.exists(), 'final_inventory_identical_lock_absent', diff=diff[:20])
        with phase('base_recovery_takes_over'):
            for f in ('restore.json', 'recovery.json', 'grandchild.json'):
                if (fx.markers / f).exists():
                    (fx.markers / f).unlink()
            r = fx.wrapper('sat-2f7dde62-r7-recover')
            chk(r['rc'] == 0 and (fx.markers / 'recovery.json').exists() and not fx.lock.exists(), 'base_recovery_entry_usable_after_rollback')
    finally:
        fx.cleanup()
    return phases, chk.failures


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--work', required=True)
    ap.add_argument('--samples', type=int, default=3)
    ap.add_argument('--log')
    args = ap.parse_args(argv)
    work = Path(args.work)
    work.mkdir(parents=True, exist_ok=True)
    log = open(args.log, 'a', encoding='utf-8') if args.log else None

    def emit(row):
        line = json.dumps({'t_wall': time.strftime('%Y-%m-%dT%H:%M:%S%z'), **row}, ensure_ascii=False, default=str)
        print(line, flush=True)
        if log:
            log.write(line + '\n')
            log.flush()

    emit({'environment': env_info(work), 'synthetic': True, 'not_production_timing': True})
    samples, failures = [], []
    for i in range(args.samples):
        phases, failed = run_sample(work / f'sample-{i}', i, emit)
        samples.append(phases)
        failures += [f'{i}:{f}' for f in failed]
    keys = list(samples[0]) if samples else []
    stats = {k: {'ms': [s.get(k) for s in samples], 'max': max(s.get(k, 0) for s in samples)} for k in keys}
    rollback_keys = ('recover_lock_busy', 'recover_dependency_mismatch', 'rollback_b3_b2_b1', 'recover_midway_failure', 'recover_readback_failure')
    full_rollback = [sum(s.get(k, 0) for k in ('rollback_b3_b2_b1',)) for s in samples]
    final = [s.get('final_readback', 0) for s in samples]
    spread = max((max(v['ms']) - min(v['ms'])) for v in stats.values() if None not in v['ms']) if samples else 0
    emit({'summary': {'samples': len(samples), 'cold_sample': 0, 'phases': stats, 'failures': failures,
                      'isolated_rollback_reserve_ms': {'slowest_full_rollback': max(full_rollback or [0]), 'final_readback': max(final or [0]),
                                                       'observed_spread': spread,
                                                       'recommended': max(full_rollback or [0]) + max(final or [0]) + spread},
                      'rollback_phase_keys': rollback_keys,
                      'note': 'synthetic fixture in an isolated VM; not production timing, not production mutual-exclusion evidence'}})
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main())
