#!/usr/bin/env python3
"""Private real FS/Git/FD/flock/proc evidence through the original boundary.

Host metadata/shared approval, issuer and systemd manager replies are explicit
SYNTHETIC edges. This is a restricted file/FF-action WAL fixture, not a full
NativeSession.apply, root host audit, D1, systemd or deployment acceptance.
The observer reads its private host; it never reads backend expected captures.
"""
from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import pwd
import re
import stat
import subprocess
import sys
import tempfile
import time
import unittest

HERE = Path(__file__).resolve().parent


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


n = load('canonical_restore_adapter', 'native_adapter.py')
capture = load('canonical_restore_capture', 'native_capture.py')
transaction = load('canonical_restore_transaction', 'native_transaction.py')
trust = load('canonical_restore_trust', 'native_trust.py')
systemd = load('canonical_restore_systemd', 'native_systemd.py')
contracts = n._contracts()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


class SyntheticIssuer:
    """Explicit approval seam; canonical Permit and session expiry stay real."""
    def __init__(self, clock):
        self.clock = clock
        self.issued = []
        self.missing = False

    def authorize(self, request):
        if self.missing:
            return None
        permit = n.Permit(copy.deepcopy(request), self.clock() + 120)
        self.issued.append(permit)
        return permit

    def revalidate(self, permit, request):
        if (not any(value is permit for value in self.issued) or
                permit.bindings != request):
            raise n.Refused('SYNTHETIC_ISSUER_BINDING')
        return permit


class SyntheticReloadManager(transaction.NativeBackend):
    """Tripwire: an invalid reload fixture must refuse before manager I/O."""
    def _child(self, argv, timeout=30):
        self.manager_calls = getattr(self, 'manager_calls', 0) + 1
        raise n.Refused('UNEXPECTED_SYNTHETIC_MANAGER_CALL')


class IndependentPrivateCapture:
    def __init__(self, config, release, manager):
        self.config, self.release, self.manager = config, release, manager
        self.backend = None
        self.seen = []
        self.before_read = None
        self.after_read = None

    def _lease(self):
        leases = [] if self.backend is None else list(self.backend._leases.values())
        active = [value for value in leases if value.fd is not None]
        if len(active) > 1:
            raise n.Refused('PRIVATE_MULTIPLE_LEASES')
        if not active:
            return None
        value = active[0]

        def descriptor(path, fd):
            st = os.fstat(fd)
            current = os.lstat(path)
            if (st.st_dev, st.st_ino) != (current.st_dev, current.st_ino):
                raise n.Refused('PRIVATE_FD_PATH_DRIFT')
            raw = os.pread(fd, st.st_size, 0)
            return {'path':str(path), 'fd':fd, 'dev':st.st_dev, 'ino':st.st_ino,
                    'mode':stat.S_IMODE(st.st_mode), 'uid':st.st_uid,
                    'gid':st.st_gid, 'sha256':digest(raw)}

        state = 'marker' if value.marker_fd is not None else 'guard'
        return {'state':state, 'transaction':value.txid,
                'nonceSha256':digest(value.token.encode()), 'pid':os.getpid(),
                'startTicks':int(Path('/proc/self/stat').read_text().rsplit(')', 1)[1].split()[19]),
                'bootId':Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
                'sourceSubject':value.source,
                'producer':descriptor(value.path, value.fd),
                'marker':descriptor(value.marker_path, value.marker_fd) if state == 'marker' else None}

    def _audit(self, catalog):
        c = self.config
        repo = Path(c['repo'])
        paths = {str(repo / key[5:]) for key in catalog if key.startswith('repo:')}
        paths.update((c['configPath'], c['pinFile']))
        paths.update(str(Path(c['unitInstallDir']) / name) for name in n._operator.INSTALL_UNITS)
        writes = []
        for fd in Path('/proc/self/fd').iterdir():
            try:
                target = os.readlink(fd)
                flags = [line.split()[1] for line in Path('/proc/self/fdinfo', fd.name).read_text().splitlines()
                         if line.startswith('flags:')]
                if len(flags) != 1:
                    raise n.Refused('PRIVATE_FDINFO_GAP')
                if int(flags[0], 8) & os.O_ACCMODE and target in paths:
                    writes.append(digest(target.encode()))
            except FileNotFoundError:
                continue
        processes = []
        if writes:
            argv = Path('/proc/self/cmdline').read_bytes().split(b'\0')
            processes.append({'pid':os.getpid(),
                'startTicks':Path('/proc/self/stat').read_text().rsplit(')', 1)[1].split()[19],
                'laneProcess':any(b'/podcast/tools/' in value or value.startswith(b'podcast/tools/') for value in argv),
                'writePathShas':writes, 'cgroupSha':digest(Path('/proc/self/cgroup').read_bytes())})
        inodes = {f'{os.major(row["dev"]):02x}:{os.minor(row["dev"]):02x}:{row["ino"]}'
                  for row in catalog.values() if 'dev' in row}
        kernel = []
        for line in Path('/proc/locks').read_text().splitlines():
            words = line.split()
            if len(words) >= 8 and words[1] == '->':
                words.pop(1)
            if len(words) >= 8 and words[5] in inodes:
                kernel.append({'type':words[1], 'scope':words[2], 'access':words[3],
                    'pid':int(words[4]), 'inodeKey':words[5], 'start':words[6], 'end':words[7]})
        kernel.sort(key=n._freeze)
        return processes, kernel

    def read(self):
        c, C = self.config, contracts.collector
        repo = Path(c['repo'])
        reader = capture._RealReader(c, contracts, self.release)
        reader._begin_index_witness()
        catalog = {'repo:'+key:row for key,row in C.inventory(repo, exclude=('.git',)).items()}
        index = repo / '.git/index'
        catalog['git:index'] = {**C.inventory(index)[''], 'pathSha256':digest(str(index).encode())}
        metadata = reader._git_metadata()
        parents = {repo/'.git'}
        for key,path in metadata.items():
            if key != 'git:index':
                catalog[key] = C.inventory(path)[''] if os.path.lexists(path) else {'type':'ABSENT'}
            parent = path.parent
            while parent != repo:
                parents.add(parent)
                if parent == repo/'.git':
                    break
                parent = parent.parent
        for path in sorted(parents, key=str):
            st = os.lstat(path)
            if not stat.S_ISDIR(st.st_mode):
                raise n.Refused('PRIVATE_GIT_PARENT_NOT_PHYSICAL')
            catalog['git-parent:'+str(path.relative_to(repo/'.git'))] = {
                'type':'directory', 'mode':stat.S_IMODE(st.st_mode),
                'uid':st.st_uid, 'gid':st.st_gid, 'dev':st.st_dev, 'ino':st.st_ino}
        for key, path in [('config', c['configPath']), ('host:config', c['configPath']),
                          ('pins', c['pinFile']), ('host:pins', c['pinFile'])]:
            catalog[key] = C.inventory(Path(path))['']
        for path in {Path(c['configPath']).parent, Path(c['pinFile']).parent, Path(c['unitInstallDir'])}:
            st = os.lstat(path)
            catalog['parent:'+str(path)] = {'type':'directory', 'mode':stat.S_IMODE(st.st_mode),
                'uid':st.st_uid, 'gid':st.st_gid, 'dev':st.st_dev, 'ino':st.st_ino}
        for name in n._operator.INSTALL_UNITS:
            path = Path(c['unitInstallDir']) / name
            catalog['unit:'+str(path)] = C.inventory(path)[''] if os.path.lexists(path) else {'type':'ABSENT'}
        status = C.parse_status(reader._git('status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignored=matching'))
        expanded = set(status)
        for path in tuple(status):
            expanded.update(str(Path(*Path(path).parts[:i])) for i in range(1, len(Path(path).parts)))
        dirty = {'status':status,
            'entries':{key:catalog.get('repo:'+key, {'type':'ABSENT'}) for key in sorted(expanded)},
            'indexSha':digest(index.read_bytes()),
            'trackedIndexSha':digest(reader._git('ls-files', '-z', '--stage')),
            'untracked':[value for value in reader._git('ls-files', '--others', '--exclude-standard', '-z').decode().split('\0') if value],
            'ignoredCollisions':[value for value in reader._git('ls-files', '--others', '--ignored', '--exclude-standard', '-z').decode().split('\0') if value],
            'aliases':{key[5:]:row for key,row in catalog.items() if key.startswith('repo:') and row['type']=='symlink'},
            'stagedDeltaSha':digest(reader._git('diff-index', '--cached', '-p', '--binary', '--no-ext-diff', 'HEAD', '--')),
            'unstagedDeltaSha':digest(reader._git('diff-files', '-p', '--binary', '--no-ext-diff', '--'))}
        head = reader._git('rev-parse', 'HEAD').decode().strip()
        raw = (repo / 'deploy/vm-runtime-manifest.json').read_bytes()
        pins = {row['path']:row['sha256'] for row in json.loads(raw)['files']}
        own_summary = {'manifest':digest(raw), 'pins':len(pins),
            'exports':len([row for row in reader._git('ls-tree', '-rz', '-r', '--full-tree', 'HEAD').split(b'\0') if row]),
            'sourceDigest':contracts.guard._digest(pins)}
        source, _ = reader._current_source(catalog, head, {'source':{'head':head, 'summary':own_summary}})
        origin = reader._git('config', '--get', 'remote.origin.url').decode().strip()
        descendant = reader._git_result('merge-base', '--is-ancestor', head, self.release['source']['head'], ok=(0,1)).returncode == 0
        reader._check_index_witness()
        disk = {}
        for label, name in C.PIN_KEYS.items():
            values = re.findall(r'^Environment='+name+r'=([a-f0-9]{64})$', Path(c['pinFile']).read_text(), re.M)
            if len(values) != 1:
                raise n.Refused('PRIVATE_PIN_INVALID')
            disk[label] = values[0]
        lease = self._lease()
        processes, kernel = self._audit(catalog)
        runtime = {key[5:]:row for key,row in catalog.items() if key.startswith('repo:') and
                   (key[5:].startswith(('podcast/data/', 'podcast/.tmp/', '.tmp/')) or re.match(r'^podcast/ep[^/]*(/|$)', key[5:]))}
        locks = [key for key,row in runtime.items() if row.get('type')=='file' and
                 any(value['inodeKey'].endswith(':'+str(row['ino'])) for value in kernel)]
        snapshot = {'identity':copy.deepcopy(c['identity']), 'shared':{'check':'PASS', **c['shared']},
            'repo':{'head':head, 'origin':origin, 'root':str(repo), 'uid':repo.stat().st_uid, 'targetIsDescendant':descendant},
            'source':source, 'config':digest(Path(c['configPath']).read_bytes()),
            'pins':{'disk':disk, 'loaded':copy.deepcopy(self.manager['loaded'])},
            'dirty':dirty, 'runtime':runtime,
            'protected':{key:digest((repo/key).read_bytes()) for key in c['protected']},
            'units':{key:row for key,row in catalog.items() if key.startswith('unit:')},
            'timers':copy.deepcopy(self.manager['timers']), 'services':copy.deepcopy(self.manager['services']),
            'writers':{'proc':processes, 'cgroup':[], 'gaps':[], 'locks':locks, 'excludedOwnLease':lease},
            'lease':lease, 'coverage':{key:True for key in n.COVERAGE},
            'freeBytes':os.statvfs(repo).f_bavail*os.statvfs(repo).f_frsize, 'filesystem':repo.stat().st_dev}
        observations = {'aliases':{key:row for key,row in catalog.items() if row.get('type')=='symlink'},
                        'unitProperties':copy.deepcopy(self.manager['properties']), 'cgroups':{}, 'kernelLocks':kernel}
        receipt = {'schema':'friday-r14-collector/v1', 'evidence':'SYNTHETIC', 'at':'PRIVATE_REAL_OBSERVATION',
            'policySha256':contracts.guard._digest(c), 'snapshotSha256':contracts.guard._digest(snapshot),
            'catalogSha256':contracts.guard._digest({'catalog':catalog, **observations}),
            'entries':len(catalog), 'contractGaps':[], 'formal':False, 'deployAllowed':False,
            'rootAuditSamples':4, 'target':self.release['source']['head']}
        result = n.Capture(snapshot, catalog, [], receipt, observations)
        n._complete(result)
        return result

    def observe(self, phase):
        capture._validate_phase(phase, self.release['id'], contracts)
        if self.before_read:
            self.before_read(phase)
        value = self.read()
        self.seen.append(copy.deepcopy(phase))
        if self.after_read:
            self.after_read(phase)
        return value


class CanonicalRestoreTests(unittest.TestCase):
    def setUp(self):
        account = pwd.getpwuid(os.getuid())
        if not account.pw_uid or not account.pw_gid:
            self.fail('Private canonical fixture requires a real nonzero owner')
        self.directory = tempfile.TemporaryDirectory(prefix='p3-restore-canonical-')
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.repo = self.root/'repo'
        self.repo.mkdir()
        self.vault = self.root/'vault'
        (self.vault/'transactions').mkdir(parents=True, mode=0o700)
        self.config_file = self.root/'host-config.json'
        self.config_file.write_bytes(b'{"enabledLanes":[]}\n')
        self.pin_file = self.root/'pins.conf'
        self.units = self.root/'units'
        self.units.mkdir()
        for name in n._operator.INSTALL_UNITS[:1]:
            (self.units/name).write_bytes(b'[Timer]\nOnCalendar=Fri\n')
        self.producer = self.repo/'podcast/.tmp/post-close/producer.lock'
        self.producer.parent.mkdir(parents=True)
        self.producer.write_bytes(b'')
        (self.repo/'podcast/data').mkdir()
        (self.repo/'podcast/data/foreign.json').write_bytes(b'{"keep":true}\n')
        protected = {}
        for index in range(6):
            path = self.repo/f'protected-{index}'
            path.write_bytes(f'private protected {index}\n'.encode())
            protected[path.name] = digest(path.read_bytes())
        deploy = self.repo/'deploy'
        deploy.mkdir()
        source = self.repo/'source.txt'
        source.write_bytes(b'private source before\n')
        manifest = deploy/'vm-runtime-manifest.json'
        manifest.write_text(json.dumps({'files':[{'path':'source.txt', 'sha256':digest(source.read_bytes())}]}))
        self.config = {'repo':str(self.repo), 'home':str(self.root), 'vaultRoot':str(self.vault),
            'origin':n._operator.ORIGIN, 'identity':{'name':'SYNTHETIC_PRIVATE_HOST', 'project':'fixture', 'instanceId':'42'},
            'shared':{'revision':79, 'stateSha256':'a'*64},
            'owner':{'name':account.pw_name, 'uid':account.pw_uid, 'gid':account.pw_gid},
            'producer':{'path':str(self.producer), 'bytes':0, 'sha256':digest(b'')},
            'markerPath':str(self.repo/'podcast/data/.production-tick.lock'),
            'configPath':str(self.config_file), 'pinFile':str(self.pin_file),
            'unitInstallDir':str(self.units), 'protected':protected}
        self.git('init', '--quiet')
        self.git('config', 'user.name', 'Private Fixture')
        self.git('config', 'user.email', 'fixture@invalid')
        self.git('remote', 'add', 'origin', n._operator.ORIGIN)
        self.git('add', '.')
        self.git('commit', '--quiet', '-m', 'private original')
        before = self.git('rev-parse', 'HEAD').decode().strip()
        before_manifest = digest(manifest.read_bytes())
        source.write_bytes(b'private source target\n')
        manifest.write_text(json.dumps({'files':[{'path':'source.txt', 'sha256':digest(source.read_bytes())}]}))
        self.git('add', '.')
        self.git('commit', '--quiet', '-m', 'private target')
        target = self.git('rev-parse', 'HEAD').decode().strip()
        target_tree = self.git('rev-parse', target+'^{tree}').decode().strip()
        target_rows = []
        for row in self.git('ls-tree', '-rz', '-r', '--full-tree', target).split(b'\0'):
            if not row:
                continue
            meta, name = row.split(b'\t', 1)
            mode, kind, blob = meta.decode().split()
            raw_blob = self.git('cat-file', 'blob', blob)
            target_rows.append({'path':name.decode(), 'mode':mode, 'type':kind, 'blob':blob,
                                'bytes':len(raw_blob), 'sha256':digest(raw_blob)})
        target_manifest_file = self.root/'target-manifest.json'
        target_manifest_file.write_bytes(manifest.read_bytes())
        self.branch = 'restore-canonical/private/nested/original'
        self.git('branch', 'unrelated/private-stable', before)
        self.git('checkout', '--quiet', '-b', self.branch, before)
        pins = {'manifest':before_manifest, 'config':digest(self.config_file.read_bytes())}
        self.pin_file.write_text(''.join(f'Environment={contracts.collector.PIN_KEYS[key]}={value}\n' for key,value in pins.items()))
        self.manager = {'loaded':{lane:copy.deepcopy(pins) for lane in n._operator.LANES},
            'timers':{lane:{'enabled':False, 'active':False, 'lastTrigger':'n/a'} for lane in n._operator.LANES},
            'services':{lane:{'active':False, 'pid':0, 'cgroupPids':[]} for lane in n._operator.LANES},
            'properties':{'jcv-podcast-'+lane+'.timer':dict(zip(systemd.PROPS,
                ('loaded','inactive','dead','disabled','0','','/synthetic/'+lane+'.timer','','0'*32,'success','n/a','n/a')))
                for lane in n._operator.LANES}}
        self.target_file = self.root/'target-config'
        self.target_file.write_bytes(b'{"enabledLanes":["friday-cards-deadline"]}\n')
        self.target_unit = self.root/'target-unit'
        self.target_unit.write_bytes(b'[Timer]\nOnCalendar=Fri *-*-* 18:00:00\n')

        def ref(path):
            return {'path':str(path), 'bytes':path.stat().st_size, 'sha256':digest(path.read_bytes())}

        self.release = trust._Custodied({'id':'SYNTHETIC-PRIVATE-RESTORE',
            'source':{'head':target, 'tree':target_tree, 'rows':target_rows,
                'artifactRef':{'sha256':'1'*64}, 'sourceManifestRef':ref(HERE/'SOURCE.json'),
                'manifestRef':ref(target_manifest_file), 'pins':1, 'exports':len(target_rows),
                'nativeRows':[{'path':'scripts/friday-operator/native_adapter.py', 'sha256':'2'*64}]},
            'targetConfigRef':ref(self.target_file),
            'unitRefs':{name:ref(self.target_unit) for name in n._operator.INSTALL_UNITS},
            'reviewedPlanRef':{'sha256':'3'*64}})
        self.release._private = {}
        self.observer = IndependentPrivateCapture(self.config, self.release, self.manager)
        self.baseline = self.observer.read()
        self.plan = n.Plan(before=copy.deepcopy(self.baseline.snapshot), target=target,
            package_sha='1'*64, operator_sha='2'*64, reviewed_plan_sha='3'*64,
            target_config=digest(self.target_file.read_bytes()),
            unit_shas={name:digest(self.target_unit.read_bytes()) for name in n._operator.INSTALL_UNITS},
            changed_paths=('source.txt',), backup_upper_bytes=1024*1024,
            lease_token='private-restore-fixture-0001', deadline_enabled=True, deadline_active=True)
        raw = n._freeze({'release':self.release['id'], 'plan':n._plan_dict(self.plan)})
        self.release.update(baseline=n.capture_document(self.baseline),
            planDigest=contracts.guard._digest(n._plan_dict(self.plan)), planFileSha256=digest(raw),
            baselineSemanticSha256=digest(contracts.guard._semantic(n.capture_document(self.baseline)).encode()),
            hostConfigSha256=contracts.guard._digest(self.config), configIdentity=copy.deepcopy(self.config['identity']),
            configRepo=str(self.repo), configOwner=copy.deepcopy(self.config['owner']),
            ciSha256='4'*64, reviewsSha256='5'*64, recovery={'scope':['file-undo'], 'allowed':True})
        self.release._private['planBytes'] = raw
        self.clock_value = time.monotonic()
        self.gate = SyntheticIssuer(lambda:self.clock_value)
        self.backend = transaction.NativeBackend(self.config, contracts, self.release, self.observer)
        self.observer.backend = self.backend
        self.backends = [self.backend]
        self.original_fds = {}
        self.addCleanup(self.close_resources)
        self.apply_session = self.session('apply')
        self.permit = self.apply_session.authorize()
        self.boundary = n._Boundary(self.apply_session)
        self.tx = self.backend.begin(self.plan, self.baseline, {'apply':self.permit}, boundary=self.boundary)
        self.boundary = None  # each fixture declares its root table before stepping
        owner = self.config['owner']
        self.lease = self.backend.checked_lease(self.tx, self.plan, owner['uid'], owner['gid'], contracts.guard._digest(self.release['source']))
        self.expected = self.baseline
        self.phase = self.backend._phase_from_capture(self.baseline, 0)
        self.git_paths = capture._RealReader(self.config, contracts, self.release)._git_metadata()
        original_paths = {self.config_file, self.pin_file, self.units/n._operator.INSTALL_UNITS[0],
            self.repo/'source.txt', self.repo/'deploy/vm-runtime-manifest.json',
            self.repo/'podcast/data/foreign.json', self.repo/'.git/refs/heads/unrelated/private-stable',
            self.repo/'.git/logs/refs/heads/unrelated/private-stable',
            *(path for path in self.git_paths.values() if os.path.lexists(path))}
        self.original_absent = {path for path in self.git_paths.values() if not os.path.lexists(path)}
        self.original_fds = {path:os.open(path, os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC)
                             for path in original_paths}
        self.originals = {path:self.identity(path) for path in self.original_fds}
        self.original_bytes = {path:os.pread(fd, os.fstat(fd).st_size, 0)
                               for path,fd in self.original_fds.items()}

    def git(self, *args):
        env = {'HOME':str(self.root), 'PATH':'/usr/bin:/bin', 'LC_ALL':'C',
               'GIT_CONFIG_NOSYSTEM':'1', 'GIT_CONFIG_GLOBAL':'/dev/null', 'GIT_OPTIONAL_LOCKS':'0'}
        return subprocess.run(('/usr/bin/git', '--no-optional-locks', *args), cwd=self.repo,
                              env=env, check=True, capture_output=True).stdout

    def close_resources(self):
        for backend in self.backends:
            for lease in backend._leases.values():
                if lease.marker_fd is not None:
                    os.close(lease.marker_fd); lease.marker_fd = None
                if lease.fd is not None:
                    os.close(lease.fd); lease.fd = None
            backend.close_originals()
        for fd in self.original_fds.values():
            os.close(fd)

    @staticmethod
    def identity(path):
        st = os.lstat(path)
        return st.st_dev, st.st_ino, digest(path.read_bytes())

    def session(self, operation, transaction_id=None, *, request=None):
        request = request if request is not None else trust.derive_request(self.plan,
            plan_file_sha256=self.release['planFileSha256'], release=self.release,
            operation=operation, transaction=transaction_id, contracts=contracts)
        return n.NativeSession(config=self.config, release=self.release, plan=self.plan,
            request=request, gate=self.gate, collector=self.observer, backend=self.backend,
            operation=operation, monotonic=lambda:self.clock_value)

    def declare(self, *actions):
        """The fixture plays ROOT: it freezes the exact table it will step.

        Steps go through the real backend and the real root hook, so an
        action outside this declared table never reaches its mutation.
        """
        self.boundary = n._Boundary(self.apply_session, actions, self.expected, self.phase, self.tx['id'])

    def step(self, action):
        if self.boundary is None:
            raise AssertionError('fixture must declare its root table first')
        result = self.backend.step(self.tx, self.expected, self.phase, action, {'apply':self.permit}, self.lease, self.boundary)
        self.assertEqual(result['status'], 'DONE')
        self.expected, self.phase = self.boundary.accept(self.tx, result)
        capture._validate_phase(self.phase, self.release['id'], contracts)

    def apply_files(self, *, committed=True, all_files=False, extra=()):
        actions = ['guard-acquire', 'prepare-backup', 'marker-publish', {'kind':'config'}]
        if all_files:
            actions += [{'kind':'pins'}, {'kind':'unit', 'name':n._operator.INSTALL_UNITS[0]}]
        actions += list(extra)
        if committed:
            actions += ['commit-seal', 'marker-release', 'guard-close']
        self.declare(*actions)
        for action in actions:
            self.step(action)

    def apply_ff_prefix(self):
        """Genuine begin/backup/FF/commit WAL; no full apply or D1 claim."""
        self.ff_source_sha = digest(transaction._ff_source_bytes())
        actions = ('guard-acquire', 'prepare-backup', 'marker-publish',
                   {'kind':'ff', 'target':self.plan.target},
                   'commit-seal', 'marker-release', 'guard-close')
        self.declare(*actions)
        for action in actions:
            self.step(action)
        rows = self.backend._records(self.tx['id'])
        self.assertEqual(rows[0]['state'], 'NEW')
        self.assertEqual(rows[-1]['state'], 'COMMITTED')
        self.assertTrue(any(row['state']=='COMMITTING' for row in rows))
        intents = [row['intent'] for row in rows if row['state']=='INTENT' and row['intent']['kind']=='ff']
        self.assertEqual(len(intents), 1)
        intent = intents[0]
        self.ff_witness_path = self.backend._txdir(self.tx['id'])/f"ff-witness-{intent['sequence']}.json"
        witness = json.loads(self.ff_witness_path.read_bytes())
        st = self.ff_witness_path.stat()
        self.assertEqual((stat.S_IMODE(st.st_mode), st.st_uid), (0o600, os.geteuid()))
        self.assertEqual((witness['transaction'], witness['sequence'], witness['intentSha256']),
                         (self.tx['id'], intent['sequence'], intent['intentSha256']))
        outcome = [row['after'] for row in rows if row.get('after') and row['after']['kind']=='ff']
        self.assertEqual(len(outcome), 1)
        self.assertEqual(outcome[0]['proof']['child'], witness['child'])
        self.assertNotEqual(witness['child']['pid'], os.getpid())
        self.assertGreater(witness['child']['startTicks'], 0)
        self.assertEqual(witness['child']['sourceSha256'], self.ff_source_sha)
        checkpoint = json.loads((self.backend._txdir(self.tx['id'])/'contract.json').read_bytes())
        self.assertEqual(checkpoint['originalExpected'], n.capture_document(self.baseline))
        self.assertEqual(checkpoint['expected']['snapshot']['repo']['head'], self.plan.target)
        capture._validate_phase(checkpoint['phase'], self.release['id'], contracts)
        return witness

    def fresh_restore(self):
        self.backend = transaction.NativeBackend(self.config, contracts, self.release, self.observer)
        self.backends.append(self.backend)
        self.observer.backend = self.backend
        return self.session('restore', self.tx['id'])

    def assert_originals(self):
        self.assertEqual(self.backend._original_fds, {})
        self.assertEqual(self.backend._original_parent_fds, {})
        for path, original in self.originals.items():
            self.assertEqual(self.identity(path), original)
            self.assertEqual(path.read_bytes(), self.original_bytes[path])
            fd = self.original_fds[path]
            self.assertEqual((os.fstat(fd).st_dev, os.fstat(fd).st_ino), original[:2])
            self.assertEqual(digest(os.pread(fd, os.fstat(fd).st_size, 0)), original[2])
            self.assertEqual(os.pread(fd, os.fstat(fd).st_size, 0), self.original_bytes[path])
        for path in self.original_absent:
            self.assertFalse(os.path.lexists(path), str(path))
        actual = self.observer.read()
        self.assertEqual(contracts.guard._semantic(n.capture_document(actual)),
                         contracts.guard._semantic(n.capture_document(self.baseline)))
        loaded = transaction.NativeBackend.load_transaction(self.config, contracts, self.tx['id'])
        self.assertEqual(loaded['state'], 'RESTORED')
        capture._validate_phase(loaded['phase'], self.release['id'], contracts)
        self.assertEqual(contracts.guard._semantic(n.capture_document(loaded['expected'])),
                         contracts.guard._semantic(n.capture_document(self.baseline)))

    def _custody_descriptors(self):
        result = {}
        for name in ('_original_fds', '_original_parent_fds'):
            values = getattr(self.backend, name)
            self.assertTrue(values)
            result[name] = {key:(fd, os.fstat(fd).st_dev, os.fstat(fd).st_ino)
                            for key,fd in values.items()}
        return result

    def _assert_custody_retained(self, before):
        self.assertEqual(self._custody_descriptors(), before)
        for path,fd in self.original_fds.items():
            self.assertEqual(digest(os.pread(fd, os.fstat(fd).st_size, 0)), self.originals[path][2])

    def test_original_absent_non_deadline_unit_refuses_before_any_file_write(self):
        name = n._operator.INSTALL_UNITS[-1]
        self.assertFalse(os.path.lexists(self.units/name))
        self.assertEqual(self.manager['properties'][name]['LoadState'], 'loaded')
        self.declare('guard-acquire', 'prepare-backup', 'marker-publish', {'kind':'unit', 'name':name})
        for action in ('guard-acquire', 'prepare-backup', 'marker-publish'):
            self.step(action)
        before = self.product_state()
        wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        with self.assertRaisesRegex(n.Refused, '^UNIT_LOAD_UNSUPPORTED$'):
            self.step({'kind':'unit', 'name':name})
        self.assertFalse(os.path.lexists(self.units/name))
        self.assertEqual(self.product_state(), before)
        self.assertEqual((self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes(), wal)

    def test_standalone_original_session_restore_replays_canonical_file_wal(self):
        self.apply_files(all_files=True)
        self.assertNotEqual(self.identity(self.config_file)[1], self.originals[self.config_file][1])
        immutable = (self.backend._txdir(self.tx['id'])/'contract.json').read_bytes()
        original_doc = json.loads(immutable)['originalExpected']
        seen = len(self.observer.seen)
        result = self.fresh_restore().restore(self.tx['id'])
        self.assertEqual(result, {'status':'RESTORED', 'transaction':self.tx['id']})
        self.assert_originals()
        self.assertGreater(len(self.observer.seen)-seen, 10)
        self.assertTrue(any(phase['lease'] and phase['lease']['state']=='guard' for phase in self.observer.seen[seen:]))
        self.assertEqual(json.loads((self.backend._txdir(self.tx['id'])/'contract.json').read_bytes())['originalExpected'], original_doc)
        self.assertEqual(self.gate.issued[-1].bindings['operation'], 'restore')
        self.assertIsNot(self.gate.issued[-1], self.permit)
        self.assertIsNone(self.backend._leases[self.tx['id']].fd)

    def test_same_bytes_foreign_after_inode_survives_full_boundary_refusal(self):
        self.apply_files()
        replacement = self.root/'foreign-config'
        replacement.write_bytes(self.config_file.read_bytes())
        replacement.replace(self.config_file)
        foreign = self.identity(self.config_file)
        with self.assertRaisesRegex(n.Refused, 'FULL_CAPTURE_DRIFT|FILE_AFTER_IMAGE_CAS'):
            self.fresh_restore().restore(self.tx['id'])
        self.assertEqual(self.identity(self.config_file), foreign)
        self.assertEqual(digest(os.pread(self.original_fds[self.config_file], 4096, 0)), self.originals[self.config_file][2])

    def test_broken_symlink_marker_blocks_new_lease_without_touching_files(self):
        self.apply_files()
        marker = Path(self.config['markerPath'])
        marker.symlink_to('missing-owner-marker')
        foreign = os.lstat(marker).st_ino
        after = self.identity(self.config_file)
        with self.assertRaisesRegex(n.Refused, 'STALE_MARKER_REQUIRES_OWNER'):
            self.fresh_restore().restore(self.tx['id'])
        self.assertEqual(os.lstat(marker).st_ino, foreign)
        self.assertEqual(os.readlink(marker), 'missing-owner-marker')
        self.assertEqual(self.identity(self.config_file), after)

    def test_wrong_operation_or_transaction_refuses_before_authorize(self):
        self.apply_files()
        for field, value in [('operation','apply'), ('transaction','f'*64), ('releaseId','FOREIGN'), ('planDigest','f'*64)]:
            with self.subTest(field=field):
                session = self.fresh_restore()
                session.request[field] = value
                issued = len(self.gate.issued)
                with self.assertRaisesRegex(n.Refused, 'RESTORE_TRANSACTION_INVALID'):
                    session.restore(self.tx['id'])
                self.assertEqual(len(self.gate.issued), issued)

    def test_missing_restore_permit_refuses_before_any_new_lease(self):
        self.apply_files()
        session = self.fresh_restore()
        self.gate.missing = True
        with self.assertRaisesRegex(n.Refused, 'RELEASE_PERMIT_INVALID'):
            session.restore(self.tx['id'])
        self.assertEqual(self.backend._leases, {})

    def test_expiry_at_real_boundary_holds_before_file_undo(self):
        self.apply_files()
        after = self.identity(self.config_file)
        session = self.fresh_restore()
        def expire(phase):
            if phase['lease'] is not None:
                self.clock_value += 1000
        self.observer.after_read = expire
        self.assertEqual(session.restore(self.tx['id'])['status'], 'HELD_REQUIRES_OWNER')
        self.assertEqual(self.identity(self.config_file), after)
        self.assertIsNotNone(self.backend._leases[self.tx['id']].fd)

    def test_foreign_lasttrigger_is_not_normalized_or_adopted(self):
        self.apply_files()
        lane = n._operator.OLD_LANES[0]
        self.manager['properties']['jcv-podcast-'+lane+'.timer']['LastTriggerUSec'] = 'foreign-trigger'
        after = self.identity(self.config_file)
        with self.assertRaisesRegex(n.Refused, 'FULL_CAPTURE_DRIFT'):
            self.fresh_restore().restore(self.tx['id'])
        self.assertEqual(self.manager['properties']['jcv-podcast-'+lane+'.timer']['LastTriggerUSec'], 'foreign-trigger')
        self.assertEqual(self.identity(self.config_file), after)

    def test_timer_history_without_native_witness_refuses_before_first_restore_change(self):
        lane = n._operator.OLD_LANES[0]
        self.apply_files(extra=({'kind':'timer', 'lane':lane, 'enabled':False, 'active':False},))
        intents = [row['intent'] for row in self.backend._records(self.tx['id'])
                   if row['state']=='INTENT' and row['intent']['kind']=='timer']
        self.assertEqual(len(intents), 1)
        # A genuine authenticated noop is now supported.  Its missing native
        # witness remains an authority failure before any product restoration.
        (self.backend._txdir(self.tx['id'])/f"native-witness-{intents[0]['sequence']}.json").unlink()
        wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        self.assert_restore_refused_before_product_write('^NATIVE_WITNESS_MISSING$')
        self.assertEqual((self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes(), wal)

    def test_real_ff_commit_fresh_restore_preserves_complete_git_metadata_and_original_fds(self):
        self.assertEqual(set(self.git_paths), {'git:HEAD','git:index','git:branch-ref','git:logs-HEAD',
                                              'git:logs-branch','git:ORIG_HEAD','git:packed-refs'})
        self.assertEqual((self.repo/'.git/HEAD').read_bytes(), ('ref: refs/heads/'+self.branch+'\n').encode())
        self.assertEqual(self.original_absent, {self.repo/'.git/ORIG_HEAD',self.repo/'.git/packed-refs'})
        self.assertIn('git-parent:refs/heads/restore-canonical/private/nested', self.baseline.private_catalog)
        self.assertIn('git-parent:logs/refs/heads/restore-canonical/private/nested', self.baseline.private_catalog)
        self.apply_ff_prefix()
        self.assertEqual(self.git('rev-parse', 'HEAD').decode().strip(), self.plan.target)
        self.assertTrue((self.repo/'.git/ORIG_HEAD').is_file())
        session = self.fresh_restore()
        self.assertEqual(self.backend._restore_histories, {})
        self.assertEqual(self.backend._ff_witnesses, {})
        seen = len(self.observer.seen)
        try:
            result = session.restore(self.tx['id'])
        except n.Refused as exc:
            tb = exc.__traceback__
            while tb is not None:
                values = tb.tb_frame.f_locals
                if tb.tb_frame.f_code.co_name=='predict' and 'patch' in values and 'sealed' in values:
                    patch = values['patch']
                    exc.add_note('FF_RESTORE_PATCH_DIAGNOSTIC '+json.dumps({
                        'field':patch['field'], 'path':patch['path'], 'declaredBefore':patch['before'],
                        'sealedBefore':values['sealed'].get((patch['field'],patch['path']))},sort_keys=True))
                tb = tb.tb_next
            raise
        self.assertEqual(result, {'status':'RESTORED','transaction':self.tx['id']})
        self.assert_originals()
        self.assertEqual(self.git('symbolic-ref', 'HEAD').decode().strip(), 'refs/heads/'+self.branch)
        self.assertEqual(self.git('rev-parse', 'HEAD').decode().strip(), self.plan.before['repo']['head'])
        self.assertGreater(len(self.observer.seen), seen)
        self.assertTrue(any(phase['lease'] and phase['lease']['state']=='guard' for phase in self.observer.seen[seen:]))

    def product_state(self):
        C = contracts.collector
        return {'repo':C.inventory(self.repo, exclude=('.git',)), 'git':C.inventory(self.repo/'.git'),
                'config':C.inventory(self.config_file), 'pins':C.inventory(self.pin_file),
                'units':C.inventory(self.units)}

    def assert_restore_refused_before_product_write(self, pattern):
        before = self.product_state()
        rows = self.backend._records(self.tx['id'])
        with self.assertRaisesRegex(n.Refused, pattern):
            self.fresh_restore().restore(self.tx['id'])
        self.assertEqual(self.product_state(), before)
        for row in self.backend._records(self.tx['id'])[len(rows):]:
            self.assertFalse(str((row.get('intent') or {}).get('kind','')).startswith('restore-'))
            self.assertFalse(str((row.get('after') or {}).get('kind','')).startswith('restore-'))
        for path,fd in self.original_fds.items():
            self.assertEqual(os.pread(fd,os.fstat(fd).st_size,0), self.original_bytes[path])

    def test_ff_missing_native_witness_refuses_before_first_product_restore(self):
        self.apply_ff_prefix()
        self.ff_witness_path.unlink()
        self.assert_restore_refused_before_product_write('FF_CHILD_WITNESS')

    def test_ff_tampered_native_witness_refuses_before_first_product_restore(self):
        self.apply_ff_prefix()
        witness = json.loads(self.ff_witness_path.read_bytes())
        witness['child']['head'] = 'f'*40
        self.ff_witness_path.write_bytes(n._freeze(witness))
        self.assert_restore_refused_before_product_write('FF_CHILD_WITNESS')

    def test_ff_foreign_symbolic_head_target_survives_restore_refusal(self):
        self.apply_ff_prefix()
        self.git('branch', 'foreign/same-target', self.plan.target)
        self.git('symbolic-ref', 'HEAD', 'refs/heads/foreign/same-target')
        self.assertEqual(self.git('rev-parse', 'HEAD').decode().strip(), self.plan.target)
        foreign = (self.repo/'.git/HEAD').read_bytes()
        self.assert_restore_refused_before_product_write('FULL_CAPTURE_DRIFT|FF_GIT_METADATA_BEFORE_DRIFT|FILE_AFTER_IMAGE_CAS')
        self.assertEqual((self.repo/'.git/HEAD').read_bytes(), foreign)
        self.assertEqual(self.git('symbolic-ref', 'HEAD').decode().strip(), 'refs/heads/foreign/same-target')

    def test_ff_same_bytes_foreign_branch_ref_inode_survives_restore_refusal(self):
        self.apply_ff_prefix()
        path = self.git_paths['git:branch-ref']
        before = self.identity(path)
        replacement = self.root/'same-byte-foreign-ref'
        replacement.write_bytes(path.read_bytes())
        replacement.chmod(stat.S_IMODE(path.stat().st_mode))
        replacement.replace(path)
        foreign = self.identity(path)
        self.assertEqual(before[2], foreign[2])
        self.assertNotEqual(before[1], foreign[1])
        self.assert_restore_refused_before_product_write('FULL_CAPTURE_DRIFT|FF_GIT_METADATA_BEFORE_DRIFT|FILE_AFTER_IMAGE_CAS')
        self.assertEqual(self.identity(path), foreign)

    def test_legacy_ff_catalog_without_complete_metadata_refuses_preflight(self):
        # Deliberately invalid old collector shape is a negative policy input;
        # it never replaces the original full Capture or enters a transaction.
        document = n.capture_document(self.baseline)
        catalog = document['private_catalog']
        for key in tuple(catalog):
            if key.startswith(('git:','git-parent:')) and key!='git:index':
                catalog.pop(key)
        document['receipt']['catalogSha256'] = contracts.guard._digest({
            'catalog':catalog, **document['private_observations']})
        document['receipt']['entries'] = len(catalog)
        legacy = n.Capture(**document)
        n._complete(legacy)
        before = self.product_state()
        wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        with self.assertRaisesRegex(n.Refused, '^FF_GIT_METADATA_INCOMPLETE$'):
            self.backend._ff_preflight(legacy, self.plan.target)
        self.assertEqual(self.product_state(), before)
        self.assertEqual((self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes(), wal)

    def test_synthetic_manager_reload_invalid_shape_refuses_preflight_without_manager(self):
        backend = SyntheticReloadManager(self.config, contracts, self.release, self.observer)
        backend._leases = self.backend._leases
        self.lease.backend = backend
        self.backends.append(backend)
        self.backend = backend
        self.apply_session.backend = backend
        self.observer.backend = backend
        self.declare('guard-acquire', 'prepare-backup', 'marker-publish', {'kind':'reload'})
        for action in ('guard-acquire', 'prepare-backup', 'marker-publish'):
            self.step(action)
        before = self.product_state()
        wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        with self.assertRaisesRegex(n.Refused, 'RELOAD_.*|SYSTEMD_.*|FILE_.*'):
            self.step({'kind':'reload'})
        self.assertEqual(getattr(backend,'manager_calls',0), 0)
        self.assertEqual(self.product_state(), before)
        self.assertEqual((self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes(), wal)

    def recovery_modules(self):
        prior = {key:n.__dict__.get(key) for key in ('_PINNED_NATIVE_MODULES', '_BOOTSTRAP_RECHECK')}
        n._PINNED_NATIVE_MODULES = {'native_trust':trust, 'native_capture':capture,
                                  'native_transaction':transaction, 'native_systemd':systemd}
        n._BOOTSTRAP_RECHECK = lambda:None  # Explicit synthetic bootstrap approval edge.
        def restore():
            for key,value in prior.items():
                if value is None:
                    n.__dict__.pop(key, None)
                else:
                    n.__dict__[key] = value
        self.addCleanup(restore)

    def test_same_process_recover_uses_fresh_permit_and_original_held_descriptions(self):
        self.apply_files(committed=False, all_files=True)
        self.recovery_modules()
        guard = self.lease.fd
        marker = self.lease.marker_fd
        custody = self._custody_descriptors()
        before = len(self.backend._records(self.tx['id']))
        self.assertEqual(self.apply_session._recover(self.tx['id'], self.lease),
                         {'status':'RESTORED', 'transaction':self.tx['id']})
        new = self.backend._records(self.tx['id'])[before:]
        self.assertFalse(any((row.get('intent') or {}).get('kind')=='guard-acquire' for row in new))
        self.assertTrue(any((row.get('intent') or {}).get('kind')=='marker-release' for row in new))
        self.assertIsNone(self.lease.fd)
        self.assertIsNone(self.lease.marker_fd)
        for fd in (guard, marker):
            with self.assertRaises(OSError):
                os.fstat(fd)
        self.assert_originals()
        for values in custody.values():
            for fd, _dev, _ino in values.values():
                with self.assertRaises(OSError):
                    os.fstat(fd)
        self.assertEqual(self.gate.issued[-1].bindings['operation'], 'restore')
        self.assertIsNot(self.gate.issued[-1], self.permit)

    def test_ambiguous_intent_cannot_be_promoted_to_recovery_outcome(self):
        self.apply_files(committed=False)
        self.recovery_modules()
        self.backend.intent(self.tx, self.expected, self.phase, {'kind':'pins'})
        wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        after = self.identity(self.config_file)
        custody = self._custody_descriptors()
        self.assertEqual(self.apply_session._recover(self.tx['id'], self.lease)['status'], 'HELD_REQUIRES_OWNER')
        self.assertEqual(self.identity(self.config_file), after)
        self.assertEqual((self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes(), wal)
        self._assert_custody_retained(custody)
        self.lease.check(True)

    def test_expired_recovery_retains_original_fds_marker_and_after_image(self):
        self.apply_files(committed=False)
        self.recovery_modules()
        after = self.identity(self.config_file)
        marker = self.identity(Path(self.config['markerPath']))
        descriptors = self.lease.fd, self.lease.marker_fd
        custody = self._custody_descriptors()
        wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        self.observer.after_read = lambda phase:setattr(self, 'clock_value', self.clock_value+1000)
        self.assertEqual(self.apply_session._recover(self.tx['id'], self.lease)['status'], 'HELD_REQUIRES_OWNER')
        self.assertEqual(self.identity(self.config_file), after)
        self.assertEqual(self.identity(Path(self.config['markerPath'])), marker)
        self.assertEqual((self.lease.fd, self.lease.marker_fd), descriptors)
        self.assertEqual((self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes(), wal)
        self._assert_custody_retained(custody)
        self.lease.check(True)
        self.assertEqual(self.gate.issued[-1].bindings['operation'], 'restore')

    def test_foreign_recovery_drift_retains_foreign_bytes_and_owned_lease(self):
        self.apply_files(committed=False)
        self.recovery_modules()
        foreign = self.repo/'podcast/data/foreign.json'
        foreign.write_bytes(b'foreign after the sealed file write\n')
        foreign_identity = self.identity(foreign)
        after = self.identity(self.config_file)
        descriptors = self.lease.fd, self.lease.marker_fd
        custody = self._custody_descriptors()
        wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        self.assertEqual(self.apply_session._recover(self.tx['id'], self.lease)['status'], 'HELD_REQUIRES_OWNER')
        self.assertEqual(self.identity(foreign), foreign_identity)
        self.assertEqual(self.identity(self.config_file), after)
        self.assertEqual((self.lease.fd, self.lease.marker_fd), descriptors)
        self.assertEqual((self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes(), wal)
        self.assertEqual(self._custody_descriptors(), custody)
        for path,fd in self.original_fds.items():
            st = os.fstat(fd)
            self.assertEqual((st.st_dev,st.st_ino), self.originals[path][:2])
            # This attack writes the sentinel's original inode in place. Its
            # retained RO FD must expose those foreign bytes; no restore writes
            # them away or pretends the original inode stayed immutable.
            wanted = b'foreign after the sealed file write\n' if path==foreign else self.original_bytes[path]
            self.assertEqual(os.pread(fd,st.st_size,0), wanted)
        self.lease.check(True)

    def test_mutable_checkpoint_cannot_replace_verified_history(self):
        self.apply_files()
        path = self.backend._txdir(self.tx['id'])/'contract.json'
        value = json.loads(path.read_bytes())
        value['expected']['snapshot']['config'] = 'f'*64
        value['expected']['receipt']['snapshotSha256'] = contracts.guard._digest(value['expected']['snapshot'])
        path.write_bytes(n._freeze(value))
        after = self.identity(self.config_file)
        with self.assertRaisesRegex(n.Refused, 'TRANSACTION_CHECKPOINT_INVALID'):
            self.fresh_restore().restore(self.tx['id'])
        self.assertEqual(self.identity(self.config_file), after)
        self.assertEqual(self.backend._leases, {})

    def test_lost_original_guard_never_reacquires_or_undoes_files(self):
        self.apply_files(committed=False)
        self.recovery_modules()
        os.close(self.lease.fd)
        self.lease.fd = None
        after = self.identity(self.config_file)
        before = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        custody = self._custody_descriptors()
        self.assertEqual(self.apply_session._recover(self.tx['id'], self.lease)['status'], 'HELD_REQUIRES_OWNER')
        self.assertEqual(self.identity(self.config_file), after)
        self.assertEqual((self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes(), before)
        self.assertTrue(Path(self.config['markerPath']).is_file())
        self._assert_custody_retained(custody)


if __name__ == '__main__':
    unittest.main(verbosity=2)
