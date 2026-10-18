"""R14 unreviewed native command/files candidate. No production permit issuer.
All local execution is explicitly SYNTHETIC; native mutation is locked.
"""
from __future__ import annotations
import argparse
import copy
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import struct
import subprocess
import sys
import tempfile

R = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / 'friday-r13-operator'))
from friday_operator import (Refused, need, digest, sha, OLD_LANES, LANES,
                             INSTALL_UNITS, DEADLINE, RESERVE,
                             append_deadline_config, replace_pins)
import offline_preservation as preservation

REVIEW_TARGET = '34975bbb20804c9361b7a5755c6038eedb55b50c'

@dataclass(frozen=True)
class Plan:
    root: Path
    preservation_root: Path
    backup_roots: tuple[str, ...]
    archive: Path
    units_dir: Path
    config: Path
    pin: Path
    old_head: str
    target: str
    manifest_sha: str
    unit_bytes: dict
    baseline_guard: dict
    package_sha: str
    reviewed_plan_sha: str
    operator_sha: str
    runtime_pins: int = 453
    exports: int = 467
    synthetic: bool = False

    def binding(self):
        return {'target': self.target, 'manifest': self.manifest_sha,
                'runtimePins': self.runtime_pins, 'exports': self.exports,
                'package': self.package_sha, 'reviewedPlan': self.reviewed_plan_sha,
                'operator': self.operator_sha,
                'plan': digest({k: (str(v) if isinstance(v, Path) else
                                      {n: hashlib.sha256(b).hexdigest() for n, b in v.items()}
                                      if k == 'unit_bytes' else v)
                                for k, v in vars(self).items()})}


def argv(kind, *, lane=None, target=None, old=None):
    if kind in ('ff', 'rollback-tree', 'rollback-head'):
        need(isinstance(target, str) and re.fullmatch('[a-f0-9]{40}', target), 'BAD_TARGET')
        if kind == 'ff': return ('git', 'merge', '--ff-only', target)
        need(isinstance(old, str) and re.fullmatch('[a-f0-9]{40}', old), 'BAD_OLD_HEAD')
        if kind == 'rollback-tree': return ('git', 'read-tree', '-m', '-u', target, old)
        return ('git', 'update-ref', '--no-deref', 'HEAD', old, target)
    if kind == 'reload': return ('systemctl', '--user', 'daemon-reload')
    if kind == 'loaded-pins':
        need(lane in LANES, 'LANE_NOT_ALLOWED')
        return ('systemctl', '--user', 'show', 'jcv-podcast@' + lane + '.service', '-p', 'Environment', '--value')
    need(lane in LANES, 'LANE_NOT_ALLOWED')
    if kind == 'verify':
        return ('node', 'podcast/tools/run-temporary-vm-lane.mjs', '--mode', 'production-vm', '--verify-only', lane)
    need(kind in ('start', 'stop', 'enable', 'disable', 'show'), 'COMMAND_NOT_ALLOWED')
    base = ('systemctl', '--user', kind, 'jcv-podcast-' + lane + '.timer')
    if kind == 'show':
        return base + ('-p', 'LoadState', '-p', 'UnitFileState', '-p', 'ActiveState', '-p', 'LastTriggerUSec')
    return base


def subprocess_runner(args, *, cwd):
    # Live systemd/node is intentionally unavailable even with synthetic=True.
    need(args[0] == 'git', 'SYNTHETIC_SYSTEMCTL_NODE_SPY_REQUIRED')
    root = Path(cwd)
    gitdir = root / '.git'
    need(root.is_absolute() and root.resolve() == root and gitdir.is_dir() and
         gitdir.resolve() == gitdir and not any(p.is_symlink() for p in (gitdir, *gitdir.parents)),
         'GIT_ROOT_ALIAS_OR_EXTERNAL_GITDIR')
    # Ambient Git variables must never redirect reads, the index, objects or writes.
    env = {key: value for key, value in os.environ.items() if not key.startswith('GIT_')}
    env.update(GIT_OPTIONAL_LOCKS='0', GIT_TERMINAL_PROMPT='0',
               GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_SYSTEM=os.devnull)
    safe_args = (args[0], '--git-dir=' + str(gitdir), '--work-tree=' + str(root),
                 '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'diff.autoRefreshIndex=false', *args[1:])
    return subprocess.run(safe_args, cwd=root, capture_output=True, timeout=60, env=env)


def _regular(path):
    path = Path(path)
    need(path.is_absolute() and path.resolve() == path and
         not any(p.is_symlink() for p in (path, *path.parents)), 'PATH_ALIAS')
    if not path.exists(): return None
    need(path.is_file(), 'REGULAR_FILE_REQUIRED')
    return preservation.file_row(path)


def _bytes(path):
    row = _regular(path)
    return None if row is None else path.read_bytes()


class Backend:
    """Concrete native argv/FS operations, with a fresh injected collector seam.

    capture() must return {'stable': <complete independently pinned safety
    scope>, 'freeBytes': int, 'filesystem': int}. stable must cover identity,
    shared, root proc/FD/cgroup/locks, all EP/runtime, dirty/aliases, unrelated
    files/units and services/invocations. Own code/config/unit/timer effects are
    separately observed here. Parent must review this projection; no projection
    is automatically inferred from arbitrary collector dictionaries.
    """
    def __init__(self, plan, *, capture, runner=subprocess_runner, write_hook=None, journal=None):
        self.p = plan; self.capture_seam = capture; self.runner = runner
        self.write_hook = write_hook
        self.changed = (); self.baseline = None; self.expected = None
        self.backup_receipt = None; self.catalog = None; self.raw_before = {}
        self.partial = False; self.history = []
        self.journal = journal

    def synthetic_scope(self):
        sandbox = self.p.preservation_root
        need(sandbox.is_absolute() and sandbox.resolve() == sandbox and
             any(base in sandbox.parents for base in (Path('/tmp'), Path('/var/tmp'))) and
             all(sandbox in path.parents for path in (self.p.root, self.p.units_dir, self.p.config, self.p.pin, self.p.archive)),
             'SYNTHETIC_SCOPE_MUST_BE_PRIVATE_TEMP_TREE')
        need(self.p.synthetic is True and self.p.root != Path('/home/chenkuichen/app/jcv-podcast') and
             _bytes(self.p.root / '.R14-SYNTHETIC-SANDBOX') == b'SYNTHETIC\n',
             'R14_NATIVE_MUTATION_LOCKED')

    def closed(self, args):
        allowed = {argv('reload'), *(argv(kind, lane=lane) for kind in
                   ('show', 'loaded-pins', 'start', 'stop', 'enable', 'disable', 'verify') for lane in LANES),
                   argv('ff', target=self.p.target),
                   argv('rollback-tree', target=self.p.target, old=self.p.old_head),
                   argv('rollback-head', target=self.p.target, old=self.p.old_head)}
        excluded = tuple(':(exclude)' + x for x in self.changed)
        git_reads = [('rev-parse', 'HEAD'), ('ls-files', '--stage', '-z'),
                     ('symbolic-ref', '-q', 'HEAD'), ('rev-parse', '--git-path', 'index'),
                     ('merge-base', '--is-ancestor', self.p.old_head, self.p.target),
                     ('diff', '--name-only', '-z', self.p.old_head, self.p.target),
                     ('diff', '--cached', '--binary', '--no-ext-diff', '--no-textconv', '--', '.', *excluded),
                     ('status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.', *excluded)]
        for ref in (self.p.old_head, self.p.target):
            git_reads.append(('show', ref + ':deploy/vm-runtime-manifest.json'))
        for rel in self.changed:
            git_reads.extend([('status', '--porcelain=v1', '--untracked-files=all', '--ignored=matching', '--', rel),
                              ('ls-tree', self.p.target, '--', rel), ('show', self.p.target + ':' + rel)])
        allowed.update(('git', *read) for read in git_reads)
        allowed.add(('git','update-index','--refresh'))
        need(tuple(args) in allowed, 'COMMAND_NOT_CLOSED')
        mutation = args[0] == 'node' or (args[0] == 'systemctl' and args[2] != 'show') or (
                   args[0] == 'git' and args[1] in ('merge', 'read-tree', 'update-ref','update-index'))
        if mutation: self.synthetic_scope()

    def run(self, args):
        self.closed(tuple(args))
        cp = self.runner(tuple(args), cwd=self.p.root)
        need(cp.returncode == 0, 'COMMAND_FAILED_' + args[0])
        return cp.stdout if isinstance(cp.stdout, bytes) else cp.stdout.encode()

    def git(self, *args): return self.run(('git', *args))

    def file_paths(self):
        return (self.p.config, self.p.pin, *(self.p.units_dir / n for n in INSTALL_UNITS))

    def observe(self):
        # External audit always first, also on every recovery path.
        guard = self.capture_seam()
        need(set(guard) == {'stable', 'freeBytes', 'filesystem'}, 'COLLECTOR_PROJECTION_REQUIRED')
        need(guard['stable'] == self.p.baseline_guard, 'FRESH_GUARD_DRIFT')
        need(type(guard['freeBytes']) is int and guard['freeBytes'] > RESERVE, 'RESERVE')
        need(guard['filesystem'] == self.p.root.stat().st_dev, 'FILESYSTEM_DRIFT')
        timers = {}
        for lane in LANES:
            raw = self.run(argv('show', lane=lane)).decode()
            props = dict(line.split('=', 1) for line in raw.splitlines() if '=' in line)
            need(set(props) == {'LoadState', 'UnitFileState', 'ActiveState', 'LastTriggerUSec'}, 'TIMER_PROPERTIES')
            need(props['LoadState'] in ('loaded', 'not-found') and
                 props['UnitFileState'] in ('enabled', 'disabled', '') and
                 props['ActiveState'] in ('active', 'inactive'), 'TIMER_UNSUPPORTED')
            timers[lane] = props
        loaded = {}
        import shlex
        for lane in LANES:
            tokens = shlex.split(self.run(argv('loaded-pins', lane=lane)).decode())
            pins = {}
            for key in ('PODCAST_VM_CONFIG_SHA256', 'PODCAST_VM_MANIFEST_SHA256'):
                values = [x.split('=', 1)[1] for x in tokens if x.startswith(key + '=')]
                need(len(values) == 1 and sha(values[0]), 'LOADED_PINS_INVALID')
                pins[key] = values[0]
            loaded[lane] = pins
        return {'loadedPins': loaded, 'head': self.git('rev-parse', 'HEAD').decode().strip(),
                'index': self.git('ls-files', '--stage', '-z').decode(),
                'staged': self.git('diff', '--cached', '--binary', '--no-ext-diff', '--no-textconv', '--', '.', *(':(exclude)' + x for x in self.changed)).hex(),
                'dirty': self.git('status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.', *(':(exclude)' + x for x in self.changed)).decode(),
                'files': {str(p): _regular(p) for p in self.file_paths()},
                'code': {rel: _regular(self.p.root / rel) for rel in self.changed},
                'timers': timers}

    def audit(self):
        now = self.observe()
        need(now == self.expected, 'FRESH_OWN_SCOPE_DRIFT')
        if self.backup_receipt is not None:
            need(preservation.verify_backup(self.p.archive, self.catalog), 'BACKUP_READBACK')
            need(hashlib.sha256(self.p.archive.read_bytes()).hexdigest() == self.backup_receipt['archiveSha256'], 'ARCHIVE_DRIFT')
        return now

    def prepare(self):
        self.synthetic_scope()
        p = self.p
        if p.synthetic:
            need((p.root / '.R14-SYNTHETIC-SANDBOX').read_bytes() == b'SYNTHETIC\n' and
                 p.root != Path('/home/chenkuichen/app/jcv-podcast'), 'SYNTHETIC_SANDBOX_REQUIRED')
        for path in (p.root, p.preservation_root, p.units_dir):
            need(path.is_absolute() and path.resolve() == path and path.is_dir() and
                 not any(x.is_symlink() for x in (path, *path.parents)), 'ROOT_ALIAS')
        need(p.root.stat().st_dev == p.preservation_root.stat().st_dev == p.archive.parent.stat().st_dev, 'BACKUP_FILESYSTEM_MISMATCH')
        need(re.fullmatch('[a-f0-9]{40}', p.target) and re.fullmatch('[a-f0-9]{40}', p.old_head), 'HEAD_INVALID')
        need(p.synthetic or p.target == REVIEW_TARGET, 'R14_TARGET_NOT_REVIEWED')
        need(p.runtime_pins == 453 and p.exports == 467 and all(sha(x) for x in
             (p.manifest_sha, p.package_sha, p.reviewed_plan_sha, p.operator_sha)), 'PLAN_PINS')
        need(set(p.unit_bytes) == set(INSTALL_UNITS) and all(type(b) is bytes and b for b in p.unit_bytes.values()), 'THREE_UNITS_REQUIRED')
        # symbolic-ref exits 1 for detached HEAD; handle this closed read explicitly.
        self.closed(('git', 'symbolic-ref', '-q', 'HEAD'))
        cp = self.runner(('git', 'symbolic-ref', '-q', 'HEAD'), cwd=p.root)
        need(cp.returncode == 1, 'DETACHED_REQUIRED')
        self.git('merge-base', '--is-ancestor', p.old_head, p.target)
        changed = self.git('diff', '--name-only', '-z', p.old_head, p.target).decode().split('\0')
        self.changed = tuple(x for x in changed if x)
        need(self.changed and len(set(self.changed)) == len(self.changed), 'DELTA_INVALID')
        for rel in self.changed:
            preservation._safe_rel(rel)
            need(not rel.startswith(('.git/', 'podcast/data/', 'podcast/.tmp/')) and
                 re.match(r'podcast/ep\d+/', rel) is None, 'RUNTIME_DELTA_FORBIDDEN')
        raw = self.git('show', p.target + ':deploy/vm-runtime-manifest.json')
        need(hashlib.sha256(raw).hexdigest() == p.manifest_sha, 'MANIFEST_PIN')
        manifest = json.loads(raw)
        need(len(manifest['files']) == 453, 'MANIFEST_COUNT')
        self.baseline = self.observe(); self.expected = copy.deepcopy(self.baseline)
        need(self.baseline['head'] == p.old_head, 'OLD_HEAD_DRIFT')
        for rel in self.changed:
            # Git may replace an ignored leading file without reporting the child.
            # Walk every existing parent without following links, before backup/hold.
            parent = p.root
            for component in Path(rel).parts[:-1]:
                parent = parent / component
                try:
                    current = parent.lstat()
                except FileNotFoundError:
                    break
                need(stat.S_ISDIR(current.st_mode), 'DIRTY_CODE_ANCESTOR')
            # Reject staged/unstaged/ignored overlap; no editorial park is assumed.
            need(not self.git('status', '--porcelain=v1', '--untracked-files=all', '--ignored=matching', '--', rel), 'DIRTY_CODE_OVERLAP')
        need(all(self.p.config != self.p.units_dir / n and self.p.pin != self.p.units_dir / n for n in INSTALL_UNITS) and self.p.config != self.p.pin, 'PATH_SCOPE_OVERLAP')
        self.raw_before = {str(path): _bytes(path) for path in self.file_paths()}
        need(self.raw_before[str(p.config)] is not None and self.raw_before[str(p.pin)] is not None, 'CONFIG_PIN_ABSENT')
        need(all(not t['ActiveState'] == 'active' or t['LoadState'] == 'loaded'
                 for t in self.baseline['timers'].values()), 'TIMER_BASELINE')
        self.catalog = preservation.inventory(p.preservation_root, p.backup_roots)
        covered = {str(p.preservation_root / rel) for rel in self.catalog}
        index = Path(self.git('rev-parse', '--git-path', 'index').decode().strip())
        if not index.is_absolute(): index = p.root / index
        need(all(str(x) in covered for x in (*self.file_paths(), index) if x.exists()), 'BACKUP_SCOPE_MISSING_OWN_OR_INDEX')
        pin_values = dict(line.removeprefix('Environment=').split('=', 1) for line in self.raw_before[str(p.pin)].decode().splitlines() if line.startswith('Environment=PODCAST_VM_'))
        need(set(pin_values) == {'PODCAST_VM_CONFIG_SHA256', 'PODCAST_VM_MANIFEST_SHA256'} and
             all(values == pin_values for values in self.baseline['loadedPins'].values()), 'BASELINE_LOADED_DISK_PINS')
        self.audit()
        self.backup_receipt = preservation.create_backup(p.preservation_root, self.catalog, p.archive)
        self.audit()

    def step(self, label, effect, operation):
        self.synthetic_scope()
        self.audit()
        need(self.journal is not None, 'PHASE_JOURNAL_REQUIRED')
        predicted = copy.deepcopy(self.expected)
        effect(predicted)
        # A declared label and pre-budgeted complete Capture, never guard-call count.
        self.journal.before_operation(label, copy.deepcopy(predicted))
        try:
            operation()
            self._bind_command_intents(label)
            self.journal.after_operation(label)
            actual = self.observe()
            need(actual == predicted, 'ACTION_AFTER_MISMATCH')
            self.journal.committed(label)
        except BaseException:
            # No adoption, including a failed command that appears to have finished.
            self.partial = True
            raise
        self.expected = predicted
        self.history.append(label)

    def _bind_command_intents(self,label):
        pending=self.journal.pending
        for key,intent in pending['intents'].items():
            if key in pending['bound']: continue
            path=Path(intent['path'])
            if intent['row'] is None:
                self.journal.verified_removed(label,path); continue
            if key=='git:index':
                # Exact independently prepared v2 index; no fresh stat-cache adoption.
                raw=self.journal.index_bytes(label)
                need(hashlib.sha256(raw).hexdigest()==intent['row']['sha256'],'INDEX_PLAN_PIN')
                self._check_index_before_normalize(path,intent['row'])
                fd,name=tempfile.mkstemp(prefix='.r17-index-',dir=path.parent)
                try:
                    os.fchmod(fd,intent['row']['mode']); os.write(fd,raw); os.fsync(fd)
                    os.replace(name,path); self.journal.verified_fd(label,path,fd)
                finally: os.close(fd)
            else:
                fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
                try: self.journal.verified_fd(label,path,fd)
                finally: os.close(fd)

    def _check_index_before_normalize(self,path,row):
        # A precomputed index is not permission to discard a foreign stage or
        # index flag change occurring after the Git operation returned.
        fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        try:
            before=os.fstat(fd);need(stat.S_ISREG(before.st_mode),'INDEX_READBACK_NOT_REGULAR')
            pieces=[]
            while True:
                piece=os.read(fd,1024**2)
                if not piece:break
                pieces.append(piece)
            actual=b''.join(pieces)
            after=os.fstat(fd);linked=path.lstat()
            sig=lambda st:(st.st_dev,st.st_ino,st.st_mode,st.st_uid,st.st_gid,st.st_size,st.st_mtime_ns,st.st_ctime_ns)
            need(sig(before)==sig(after)==sig(linked),'INDEX_READBACK_RACE')
            need(stat.S_IMODE(before.st_mode)==row['mode'] and before.st_uid==row['uid'] and before.st_gid==row['gid'],'INDEX_METADATA_DRIFT')
            need(len(actual)>=32 and actual[:4]==b'DIRC' and hashlib.sha1(actual[:-20]).digest()==actual[-20:],'INDEX_READBACK_INVALID')
            version,count=struct.unpack('!II',actual[4:12]);need(version==2,'INDEX_VERSION_UNSUPPORTED')
            offset=12;entries=[]
            for _ in range(count):
                begin=offset;need(offset+62<len(actual)-20,'INDEX_READBACK_INVALID')
                mode=struct.unpack('!I',actual[offset+24:offset+28])[0]
                oid=actual[offset+40:offset+60].hex();flags=struct.unpack('!H',actual[offset+60:offset+62])[0]
                need(flags&0xf000==0,'INDEX_FLAGS_UNSUPPORTED')
                end=actual.find(b'\0',offset+62,len(actual)-20);need(end>=0,'INDEX_READBACK_INVALID')
                name=actual[offset+62:end];need(flags==len(name) and b'\t' not in name and b'\n' not in name,'INDEX_NAME_UNSUPPORTED')
                entries.append(f'{mode:o} {oid} 0\t'.encode()+name+b'\0')
                offset=begin+((end-begin+1+7)//8)*8
            while offset<len(actual)-20:
                need(offset+8<=len(actual)-20,'INDEX_READBACK_INVALID')
                name,size=struct.unpack('!4sI',actual[offset:offset+8]);offset+=8
                need(name==b'TREE' and offset+size<=len(actual)-20,'INDEX_EXTENSION_UNSUPPORTED')
                offset+=size
            need(offset==len(actual)-20 and hashlib.sha256(b''.join(entries)).hexdigest()==self.journal.expected.snapshot['dirty']['trackedIndexSha'],'INDEX_FOREIGN_ENTRIES_DRIFT')
            # Recheck original path immediately before the caller's replace;
            # cooperative checks do not claim an atomic compare-and-swap unlink.
            need(sig(path.lstat())==sig(before),'INDEX_READBACK_RACE')
        finally:os.close(fd)

    def timer(self, lane, field, value):
        need(lane in LANES and field in ('UnitFileState', 'ActiveState'), 'TIMER_ACTION')
        need(value in (('enabled', 'disabled') if field == 'UnitFileState' else ('active', 'inactive')), 'TIMER_VALUE')
        kind = ('enable' if value == 'enabled' else 'disable') if field == 'UnitFileState' else ('start' if value == 'active' else 'stop')
        def effect(s): s['timers'][lane][field] = value
        self.step('timer:' + lane + ':' + kind, effect, lambda: self.run(argv(kind, lane=lane)))

    def write(self, path, raw, *, label):
        before = self.expected['files'][str(path)]
        # Prediction comes from intended bytes + original ownership, never fresh bytes.
        mode = before['mode'] if before else 0o600
        row = {'mode': mode, 'uid': os.getuid(), 'gid': os.getgid(), 'type': 'file',
               'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
        if before: need(before['uid'] == os.getuid() and before['gid'] == os.getgid(), 'OWNER_CHANGE_FORBIDDEN')
        def effect(s): s['files'][str(path)] = row
        def operation():
            need(_regular(path) == before, 'FILE_CAS_BEFORE')
            fd, name = tempfile.mkstemp(prefix='.r14-', dir=path.parent)
            with os.fdopen(fd, 'w+b') as stream:
                os.fchmod(stream.fileno(), mode); stream.write(raw); stream.flush(); os.fsync(stream.fileno())
                if self.write_hook: self.write_hook(label, path, Path(name))
                need(_regular(path) == before, 'FILE_CAS_REPLACE')
                os.replace(name, path)
                # Bind only this owned replacement while its original fd is open.
                self.journal.verified_fd(label, path, stream.fileno())
        self.step(label, effect, operation)

    def ff(self):
        p = self.p
        umask = int(next(x.split()[1] for x in Path('/proc/self/status').read_text().splitlines() if x.startswith('Umask:')), 8)
        target_rows = {}
        target_index = {}
        for rel in self.changed:
            lines = self.git('ls-tree', p.target, '--', rel).decode().strip()
            if not lines:
                target_rows[rel] = None; target_index[rel] = None; continue
            mode, kind, rest = lines.split(' ', 2); blob, name = rest.split('\t', 1)
            need(kind == 'blob' and mode in ('100644', '100755'), 'CODE_TYPE_UNSUPPORTED')
            raw = self.git('show', p.target + ':' + rel)
            target_rows[rel] = {'type': 'file', 'mode': (0o777 if mode == '100755' else 0o666) & ~umask,
                                'uid': os.getuid(), 'gid': os.getgid(), 'bytes': len(raw),
                                'sha256': hashlib.sha256(raw).hexdigest()}
            target_index[rel] = f'{mode} {blob} 0\t{rel}'
        def effect(s):
            s['head'] = p.target; s['code'] = target_rows
            entries = {row.split('\t', 1)[1]: row for row in s['index'].split('\0') if row}
            for rel, row in target_index.items():
                if row is None: entries.pop(rel, None)
                else: entries[rel] = row
            s['index'] = ''.join(entries[n] + '\0' for n in sorted(entries))
        self.step('ff-only', effect, lambda: self.run(argv('ff', target=p.target)))

    def reload(self):
        def effect(s):
            # The exact intended disk pin bytes were already predicted/CAS verified.
            raw = self.p.pin.read_bytes()
            need(_regular(self.p.pin) == s['files'][str(self.p.pin)], 'RELOAD_PIN_CAS')
            pins = dict(line.removeprefix('Environment=').split('=', 1) for line in raw.decode().splitlines() if line.startswith('Environment=PODCAST_VM_'))
            need(set(pins) == {'PODCAST_VM_CONFIG_SHA256', 'PODCAST_VM_MANIFEST_SHA256'}, 'RELOAD_PIN_SCOPE')
            s['loadedPins'] = {lane: dict(pins) for lane in LANES}
            for name in INSTALL_UNITS:
                lane = name.removeprefix('jcv-podcast-').removesuffix('.timer')
                exists = s['files'][str(self.p.units_dir / name)] is not None
                timer = s['timers'][lane]
                if exists and timer['LoadState'] == 'not-found':
                    timer.update(LoadState='loaded', UnitFileState='disabled')
                elif not exists:
                    need(timer['ActiveState'] == 'inactive', 'REMOVE_ACTIVE_TIMER_FORBIDDEN')
                    timer.update(LoadState='not-found', UnitFileState='')
        self.step('daemon-reload', effect, lambda: self.run(argv('reload')))

    def verify(self):
        for lane in LANES:
            self.audit()
            value = json.loads(self.run(argv('verify', lane=lane)))
            need(value.get('ok') is True, 'VERIFY_ONLY_FAILED_' + lane)
            self.audit()

    def restore_timers(self):
        need(self.journal is not None, 'PHASE_JOURNAL_REQUIRED')
        self.journal.restore_barrier()
        for lane, baseline in self.baseline['timers'].items():
            if baseline['LoadState'] == 'not-found': continue
            for field in ('UnitFileState', 'ActiveState'):
                if self.expected['timers'][lane][field] != baseline[field]:
                    self.journal.restore_barrier()
                    self.timer(lane, field, baseline[field])
        self.audit()

    def _rollback_tree(self):
        # read-tree requires a refreshed stat cache. A disjoint pre-existing
        # dirty path may yield exit1; verify its exact pre-budgeted name set.
        args=('git','update-index','--refresh')
        self.closed(args); cp=self.runner(args,cwd=self.p.root)
        if cp.returncode==1:
            lines=cp.stdout.decode().splitlines()
            known={line[3:] for line in self.baseline['dirty'].split('\0') if len(line)>3}
            need(lines and all(line.endswith(': needs update') and line[:-len(': needs update')] in known for line in lines),'INDEX_REFRESH_UNEXPECTED')
        else: need(cp.returncode==0,'INDEX_REFRESH_FAILED')
        self.run(argv('rollback-tree',target=self.p.target,old=self.p.old_head))

    def rollback(self):
        need(not self.partial, 'PARTIAL_ACTION_HELD')
        self.audit()
        # Resume no timer until complete own rollback. Never extract backup.
        for lane, timer in list(self.expected['timers'].items()):
            if timer['ActiveState'] == 'active': self.timer(lane, 'ActiveState', 'inactive')
        for path in reversed(self.file_paths()):
            old = self.raw_before[str(path)]
            if self.expected['files'][str(path)] == self.baseline['files'][str(path)]: continue
            if old is None:
                before = self.expected['files'][str(path)]
                def effect(s, path=path): s['files'][str(path)] = None
                def operation(path=path, before=before):
                    need(_regular(path) == before, 'DELETE_OWN_CAS'); path.unlink()
                self.step('rollback-remove-own:' + path.name, effect, operation)
            else: self.write(path, old, label='rollback-file:' + path.name)
        if self.expected['head'] != self.baseline['head']:
            # Two-tree merge preserves disjoint staged entries; raw index is retained
            # in the archive, not copied over the current index.
            def tree_effect(s):
                s['index'] = self.baseline['index']; s['code'] = self.baseline['code']
            self.step('rollback-tree', tree_effect,
                      self._rollback_tree)
            def head_effect(s): s['head'] = self.p.old_head
            self.step('rollback-head', head_effect,
                      lambda: self.run(argv('rollback-head', target=self.p.target, old=self.p.old_head)))
        self.reload()
        self.restore_timers()

    def execute(self, *, trusted_release_parser=None):
        """No native activation exists in this unreviewed candidate.

        A future reviewed patch must consume the parent's trusted parser/permit.
        Passing a callable or JSON ACCEPT today cannot enable production.
        """
        if not self.p.synthetic:
            return {'status': 'REFUSED', 'primaryError': 'R14_NEEDS_TRUE_REVIEW_AND_TRUSTED_RELEASE_INTEGRATION',
                    'formal': False, 'productionReady': False, 'evidence': 'NO_NATIVE_EXECUTION'}
        primary = None
        try:
            self.prepare()
            for lane, row in self.baseline['timers'].items():
                if row['ActiveState'] == 'active': self.timer(lane, 'ActiveState', 'inactive')
            self.ff()
            # Install exact files only; timer loading is projected at reload.
            # New deadline activation remains a parent integration requirement.
            for name, raw in self.p.unit_bytes.items(): self.write(self.p.units_dir / name, raw, label='unit:' + name)
            config_raw = append_deadline_config(self.raw_before[str(self.p.config)])
            self.write(self.p.config, config_raw, label='config')
            old = {'config': hashlib.sha256(self.raw_before[str(self.p.config)]).hexdigest(),
                   'manifest': hashlib.sha256(self.git('show', self.p.old_head + ':deploy/vm-runtime-manifest.json')).hexdigest()}
            new = {'config': hashlib.sha256(config_raw).hexdigest(), 'manifest': self.p.manifest_sha}
            self.write(self.p.pin, replace_pins(self.raw_before[str(self.p.pin)], old, new), label='pins')
            self.reload(); self.verify(); self.restore_timers()
            return self.result('SYNTHETIC_OWN_CHANGES_VERIFIED', None)
        except BaseException as exc:
            primary = str(exc) if isinstance(exc, Refused) else 'ADAPTER_EXCEPTION_' + type(exc).__name__
            recovery = []
            # Every error branch calls the fresh collector even after drift.
            try:
                self.audit()
                if self.baseline is None or self.backup_receipt is None:
                    return self.result('REFUSED_BEFORE_MUTATION', primary)
                self.rollback()
                return self.result('FAILED_OWN_CHANGES_ROLLED_BACK', primary)
            except BaseException as error:
                recovery.append(str(error) if isinstance(error, Refused) else type(error).__name__)
                try: self.observe()
                except BaseException: recovery.append('FRESH_ERROR_READBACK_BLOCKED')
                return self.result('HELD_REQUIRES_OWNER', primary, recovery)

    def result(self, status, primary, blockers=()):
        return {'status': status, 'primaryError': primary, 'blockers': list(blockers),
                'actions': list(self.history), 'partialAction': self.partial,
                'evidence': 'SYNTHETIC', 'formal': False, 'productionReady': False,
                'reviewState': 'R14_UNREVIEWED', 'deadlineActivation': 'NEEDS_PARENT_INTEGRATION'}


def main(args=None):
    parser = argparse.ArgumentParser()
    parser.add_argument('--action', choices=('inspect', 'apply', 'restore'), default='inspect')
    parsed = parser.parse_args(args)
    print(json.dumps({'status': 'R14_UNREVIEWED', 'target': REVIEW_TARGET, 'runtimePins': 453,
                      'exports': 467, 'applyAllowed': False, 'formal': False,
                      'evidence': 'NO_NATIVE_EXECUTION'}))
    return 0 if parsed.action == 'inspect' else 2
if __name__ == '__main__': raise SystemExit(main())
