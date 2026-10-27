"""SYNTHETIC R15 runtime seam. Import performs no I/O. Native mutation is locked.

No permit issuer, production apply CLI, file updater, or root wrapper installer.
"""
import hashlib
import os
from pathlib import Path
import pwd
import re
import stat
import subprocess
import sys
from types import MappingProxyType, ModuleType
from typing import NamedTuple

LANES = ('recording-preflight', 'postclose', 'biaotai-preview', 'recording-refresh',
         'recording-deadline', 'mainline-deadline', 'author', 'cards', 'mainline-preflight',
         'release', 'friday-cards-deadline')
PROPS = ('LoadState', 'ActiveState', 'SubState', 'UnitFileState', 'MainPID', 'ControlGroup',
         'FragmentPath', 'DropInPaths', 'InvocationID', 'Result', 'LastTriggerUSec',
         'NextElapseUSecRealtime')
LEASE_SHA = '8dd198b2bfadf6c94ad664a6fc8d2e111bd6dcbcfb57f1577c191439bfa8da84'


class Refused(RuntimeError):
    pass


def need(ok, code):
    if not ok:
        raise Refused(code)


def physical(path):
    path = Path(path)
    need(path.is_absolute() and '..' not in path.parts and path.resolve() == path,
         'PATH_ALIAS_OR_RELATIVE')
    for item in (path, *path.parents):
        need(not item.is_symlink(), 'PATH_ALIAS_OR_RELATIVE')
    return path


def _identity(st):
    return (st.st_dev, st.st_ino, st.st_mode, st.st_uid, st.st_gid)


def _load_lease():
    # Read the exact existing implementation at runtime; no pycache or sys.path writes.
    source = Path(__file__).parent.parent / 'cards-r7-owner-deploy/lease.py'
    raw = source.read_bytes()
    need(hashlib.sha256(raw).hexdigest() == LEASE_SHA, 'LEASE_SOURCE_PIN_DRIFT')
    name = '_friday_r15_existing_lease'
    module = ModuleType(name)
    module.__file__ = str(source)
    exec(compile(raw, str(source), 'exec'), module.__dict__)
    sys.modules[name] = module
    return module.DeploymentLease


class OwnedLease:
    """Context around original DeploymentLease; only own private fixture is unlocked.

    barrier() reads Linux fdinfo; it never reacquires a lost flock. Original marker
    removal is reachable only after the stronger barrier. Lost ownership leaves it.
    """
    def __init__(self, podcast):
        self.podcast = Path(podcast)
        self.lease = None
        self._records = ()
        self._state = 'new'
        self.release_error = None

    def _fixture_scope(self):
        # No synthetic flag can authorize the real P3 path.
        base = self.podcast.parent
        own = Path(__file__).parent.resolve()
        need(base.name.startswith('SYNTHETIC-') and
             (own in base.parents or Path('/tmp') in base.parents or Path('/var/tmp') in base.parents),
             'NATIVE_LEASE_LOCKED')
        physical(self.podcast)
        row = base.stat()
        need(stat.S_ISDIR(row.st_mode) and row.st_uid == os.geteuid() and
             stat.S_IMODE(row.st_mode) & 0o077 == 0, 'PRIVATE_FIXTURE_REQUIRED')
        for path in (self.podcast / 'data', self.podcast / '.tmp/post-close'):
            physical(path)
            need(path.is_dir(), 'LEASE_PARENT_DIRECTORY_REQUIRED')

    def __enter__(self):
        need(self._state == 'new', 'LEASE_CONTEXT_NOT_NEW')
        self._fixture_scope()
        producer = (self.podcast / '.tmp/post-close/producer.lock').lstat()
        need(stat.S_ISREG(producer.st_mode) and producer.st_size <= 1024 * 1024,
             'PRODUCER_NOT_BOUNDED_REGULAR')
        self._state = 'acquiring'
        self.lease = _load_lease()(self.podcast)
        try:
            self.lease.acquire()
            self._pid = os.getpid()
            self._token = self.lease.token
            self._records = tuple((field, getattr(self.lease, field), _identity(os.fstat(getattr(self.lease, field))))
                                  for field in ('fd', 'marker_fd'))
            for _, fd, _ in self._records:
                os.set_inheritable(fd, False)
            self._producer_bytes = self._read_producer()
            self._state = 'held'
            self.barrier()
            return self
        except BaseException:
            # Existing class already handles acquire errors. If our added check
            # failed, do not call its weaker release and accidentally unlink.
            self._close_owned()
            self._state = 'closed'
            raise

    def _read_producer(self):
        row = os.fstat(self.lease.fd)
        need(stat.S_ISREG(row.st_mode) and row.st_size <= 1024 * 1024,
             'PRODUCER_NOT_BOUNDED_REGULAR')
        return os.pread(self.lease.fd, row.st_size + 1, 0)

    def _flock_held(self):
        # fdinfo reports locks for this exact open description, unlike a competing
        # probe that could merely observe a third party's replacement lock.
        row = os.fstat(self.lease.fd)
        lines = Path('/proc/self/fdinfo/' + str(self.lease.fd)).read_text().splitlines()
        expected = (os.major(row.st_dev), os.minor(row.st_dev), row.st_ino)
        for line in lines:
            fields = line.split()
            if len(fields) != 9 or fields[0] != 'lock:':
                continue
            if fields[2:6] != ['FLOCK', 'ADVISORY', 'WRITE', str(self._pid)]:
                continue
            try:
                major, minor, inode = fields[6].split(':')
                actual = (int(major, 16), int(minor, 16), int(inode))
            except ValueError:
                continue
            if actual == expected and fields[7:] == ['0', 'EOF']:
                return True
        return False

    def barrier(self):
        need(self._state == 'held' and self.lease is not None, 'LEASE_NOT_HELD')
        need(os.getpid() == self._pid and self.lease.token == self._token,
             'LEASE_PID_OR_TOKEN_CHANGED')
        self._fixture_scope()
        for field, original_fd, before in self._records:
            fd = getattr(self.lease, field)
            need(fd == original_fd and _identity(os.fstat(fd)) == before,
                 'LEASE_ORIGINAL_FD_CHANGED')
        need(self.lease.producer == self.podcast / '.tmp/post-close/producer.lock' and
             self.lease.marker == self.podcast / 'data/.production-tick.lock', 'LEASE_PATH_CHANGED')
        self.lease.check()
        need(self._read_producer() == self._producer_bytes, 'PRODUCER_CONTENT_DRIFT')
        need(self._flock_held(), 'LEASE_FLOCK_NOT_HELD_BY_ORIGINAL_FD')
        return {'evidence': 'SYNTHETIC', 'held': True, 'formal': False}

    check = barrier

    def _close_owned(self):
        # Never close a reused number referring to a different inode. Never unlink.
        for field, fd, identity in self._records:
            try:
                if getattr(self.lease, field) == fd and _identity(os.fstat(fd)) == identity:
                    os.close(fd)
            except OSError:
                pass
            setattr(self.lease, field, None)

    def __exit__(self, exc_type, exc, traceback):
        try:
            self.barrier()
            self.lease.release()
        except BaseException as error:
            self.release_error = error
            self._close_owned()
            if exc is None:
                raise
            if hasattr(exc, 'add_note'):
                exc.add_note('SYNTHETIC lease release refused; marker retained; inspect release_error')
        finally:
            self._state = 'closed'
        return False


class Owner(NamedTuple):
    name: str
    uid: int
    gid: int
    groups: tuple
    home: Path


class ChildRequest(NamedTuple):
    argv: tuple
    cwd: Path
    env: object
    user: int
    group: int
    extra_groups: tuple
    mutation: bool
    evidence: str = 'SYNTHETIC'


class RootOwnerRunner:
    """Closed command builder and read-only runner; root parent never setuid.

    build_child_request() may describe mutations for review, but run() cannot
    execute any mutation, including verify-only (treated conservatively).
    process injection is a test seam, not release authority.
    """
    def __init__(self, repo=Path('/home/chenkuichen/app/jcv-podcast'), *, owner=None,
                 old_head, target, changed=(), process=subprocess.run):
        self.repo = Path(repo)
        if owner is None:
            account = pwd.getpwnam('chenkuichen')
            owner = Owner(account.pw_name, account.pw_uid, account.pw_gid,
                          tuple(os.getgrouplist(account.pw_name, account.pw_gid)), Path(account.pw_dir))
        need(isinstance(owner, Owner) and owner.name == 'chenkuichen' and owner.uid == 1001 and
             type(owner.gid) is int and owner.gid > 0 and
             all(type(x) is int and x >= 0 for x in owner.groups) and owner.gid in owner.groups,
             'OWNER_IDENTITY_INVALID')
        self.owner = owner._replace(home=Path(owner.home), groups=tuple(sorted(set(owner.groups))))
        need(all(isinstance(x, str) and re.fullmatch('[a-f0-9]{40}', x) for x in (old_head, target)),
             'COMMIT_PIN_INVALID')
        self.old = old_head
        self.target = target
        self.changed = tuple(changed)
        need(len(set(self.changed)) == len(self.changed), 'CHANGED_PATH_DUPLICATE')
        for rel in self.changed:
            need(isinstance(rel, str) and rel and not rel.startswith(('/', ':', '-')) and
                 all(x not in ('', '.', '..') for x in rel.split('/')) and
                 not any(ord(x) < 32 for x in rel) and not rel.startswith('.git'), 'CHANGED_PATH_INVALID')
        self.process = process
        self._repo_binding = None
        root, gitdir = self._physical_scope()
        self._repo_binding = (_identity(root.stat()), _identity(gitdir.stat()))

    def _closed_sets(self):
        old, target = self.old, self.target
        excluded = tuple(':(exclude)' + x for x in self.changed)
        reads = {
            ('git', 'rev-parse', 'HEAD'), ('git', 'remote', 'get-url', 'origin'),
            ('git', 'rev-parse', '--git-path', 'index'), ('git', 'ls-files', '--stage', '-z'),
            ('git', 'ls-files', '-z', '--stage'), ('git', 'symbolic-ref', '-q', 'HEAD'),
            ('git', 'ls-tree', '-rz', '--full-tree', 'HEAD'),
            ('git', 'merge-base', '--is-ancestor', old, target),
            ('git', 'merge-base', '--is-ancestor', 'HEAD', target),
            ('git', 'diff', '--name-only', '-z', old, target),
            ('git', 'diff', '--cached', '--binary', '--no-ext-diff', '--no-textconv', 'HEAD', '--'),
            ('git', 'diff', '--binary', '--no-ext-diff', '--no-textconv', '--'),
            ('git', 'diff', '--cached', '--binary', '--no-ext-diff', '--no-textconv', '--', '.', *excluded),
            ('git', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.', *excluded),
            ('git', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignored=matching'),
            ('git', 'ls-files', '--others', '--ignored', '--exclude-standard', '-z'),
            ('git', 'ls-files', '--others', '--exclude-standard', '-z'),
        }
        for ref in (old, target):
            reads.add(('git', 'show', ref + ':deploy/vm-runtime-manifest.json'))
        for rel in self.changed:
            reads.update({('git', 'status', '--porcelain=v1', '--untracked-files=all', '--ignored=matching', '--', rel),
                          ('git', 'ls-tree', target, '--', rel), ('git', 'show', target + ':' + rel)})
        mutations = {('git', 'merge', '--ff-only', target),
                     ('git', 'read-tree', '-m', '-u', target, old),
                     ('git', 'update-ref', '--no-deref', 'HEAD', old, target),
                     ('systemctl', '--user', 'daemon-reload')}
        for lane in LANES:
            timer = 'jcv-podcast-' + lane + '.timer'
            service = 'jcv-podcast@' + lane + '.service'
            reads.add(('systemctl', '--user', 'show', timer, '-p', 'LoadState', '-p', 'UnitFileState',
                       '-p', 'ActiveState', '-p', 'LastTriggerUSec'))
            reads.add(('systemctl', '--user', 'show', service, '-p', 'Environment', '--value'))
            for unit in (timer, service):
                reads.add(('systemctl', '--user', 'show', unit, *(x for prop in PROPS for x in ('-p', prop))))
            mutations.update(('systemctl', '--user', action, timer) for action in ('stop', 'start', 'enable', 'disable'))
            mutations.add(('node', 'podcast/tools/run-temporary-vm-lane.mjs', '--mode', 'production-vm', '--verify-only', lane))
        return reads, mutations

    def _normalize(self, argv):
        need(type(argv) in (tuple, list) and len(argv) > 1 and all(type(x) is str for x in argv),
             'COMMAND_NOT_CLOSED')
        argv = tuple(argv)
        executables = {'/usr/bin/git': 'git', '/usr/bin/systemctl': 'systemctl', '/usr/bin/node': 'node'}
        argv = (executables.get(argv[0], argv[0]), *argv[1:])
        if argv[:3] == ('git', '-c', 'core.fsmonitor=false'):
            argv = ('git', *argv[3:])
        return argv

    def _physical_scope(self):
        root = physical(self.repo)
        gitdir = physical(root / '.git')
        physical(self.owner.home)
        need(root.is_dir() and gitdir.is_dir(), 'PHYSICAL_GITDIR_REQUIRED')
        binding = (_identity(root.stat()), _identity(gitdir.stat()))
        need(self._repo_binding is None or binding == self._repo_binding, 'REPO_BINDING_DRIFT')
        # External object/ref stores require separate review, even for read-only use.
        for rel in ('commondir', 'objects/info/alternates', 'objects/info/http-alternates'):
            need(not (gitdir / rel).exists() and not (gitdir / rel).is_symlink(), 'EXTERNAL_GIT_STORAGE_FORBIDDEN')
        return root, gitdir

    def build_child_request(self, argv):
        argv = self._normalize(argv)
        reads, mutations = self._closed_sets()
        blob_read = (len(argv) == 4 and argv[:3] == ('git', 'cat-file', 'blob') and
                     re.fullmatch('[a-f0-9]{40}', argv[3]) is not None)
        need(argv in reads or argv in mutations or blob_read, 'COMMAND_NOT_CLOSED')
        root, gitdir = self._physical_scope()
        owner = self.owner
        # Construct from nothing: no ambient GIT_*, loader, shell, node or bus env.
        env = {'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8',
               'HOME': str(owner.home), 'USER': owner.name, 'LOGNAME': owner.name,
               'XDG_RUNTIME_DIR': f'/run/user/{owner.uid}',
               'DBUS_SESSION_BUS_ADDRESS': f'unix:path=/run/user/{owner.uid}/bus',
               'GIT_OPTIONAL_LOCKS': '0', 'GIT_TERMINAL_PROMPT': '0',
               'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': '/dev/null',
               'GIT_CONFIG_SYSTEM': '/dev/null', 'GIT_NO_REPLACE_OBJECTS': '1',
               'GIT_PAGER': 'cat', 'PYTHONDONTWRITEBYTECODE': '1'}
        if argv[0] == 'git':
            command = ('/usr/bin/git', '--git-dir=' + str(gitdir), '--work-tree=' + str(root),
                       '-c', 'safe.directory=' + str(root), '-c', 'core.hooksPath=/dev/null',
                       '-c', 'core.fsmonitor=false', '-c', 'core.attributesFile=/dev/null',
                       '-c', 'protocol.allow=never', *argv[1:])
        elif argv[0] == 'node':
            command = ('/usr/bin/node', str(root / argv[1]), *argv[2:])
        else:
            command = ('/usr/bin/systemctl', *argv[1:])
        return ChildRequest(command, root, MappingProxyType(env), owner.uid, owner.gid,
                            owner.groups, argv in mutations)

    def run(self, argv):
        # Accept raw closed argv only. Never accept a caller-constructed request.
        request = self.build_child_request(argv)
        need(not request.mutation, 'NATIVE_MUTATION_LOCKED')
        need(os.geteuid() == 0, 'ROOT_PARENT_REQUIRED')
        return self.process(request.argv, cwd=request.cwd, env=dict(request.env),
                            user=request.user, group=request.group, extra_groups=request.extra_groups,
                            shell=False, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=90, close_fds=True)

    def __call__(self, argv, *, cwd):
        need(Path(cwd) == self.repo, 'CALLER_CWD_DRIFT')
        return self.run(argv)
