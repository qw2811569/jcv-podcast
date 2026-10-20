"""R16 bounded local Git trust check. No native mutation/release authority.

Import has no I/O. Exact original runner supplies closed argv and credentials.
Configuration is parsed as data by a fixed no-repository, no-includes Git command,
then a narrow allowlist is checked before constructing a repository request.
"""
import hashlib
import os
from pathlib import Path
import stat
import subprocess
import sys
from types import ModuleType

ORIGINAL_SHA = '750dd861686674418d039fb070ac693fbaa6a6d7930e440087ee9421339fc4cc'
_ORIGINAL = None


def original():
    global _ORIGINAL
    if _ORIGINAL is None:
        source = Path(__file__).resolve().parent.parent / 'friday-r15-runtime/runtime.py'
        raw = source.read_bytes()
        if hashlib.sha256(raw).hexdigest() != ORIGINAL_SHA:
            raise RuntimeError('R16_RUNNER_SOURCE_PIN_DRIFT')
        module = ModuleType('_friday_r16_pinned_runtime')
        module.__file__ = str(source)
        exec(compile(raw, str(source), 'exec'), module.__dict__)
        _ORIGINAL = module
    return _ORIGINAL


def _config_snapshot(repo):
    rt = original()
    path = repo / '.git/config'
    # Alternate worktree configuration must never enter the effective config.
    alternate = repo / '.git/config.worktree'
    rt.need(not os.path.lexists(alternate), 'GIT_CONFIG_UNTRUSTED_WORKTREE')
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError:
        raise rt.Refused('GIT_CONFIG_NOT_REGULAR') from None
    try:
        before = os.fstat(fd)
        rt.need(stat.S_ISREG(before.st_mode) and before.st_size <= 1024 * 1024,
                'GIT_CONFIG_NOT_BOUNDED_REGULAR')
        raw = os.read(fd, before.st_size + 1)
        after = os.fstat(fd)
        rt.need(len(raw) == before.st_size and rt._identity(before) == rt._identity(after)
                and before.st_mtime_ns == after.st_mtime_ns
                and before.st_ctime_ns == after.st_ctime_ns,
                'GIT_CONFIG_DRIFT')
        rt.need(rt._identity(path.lstat()) == rt._identity(before), 'GIT_CONFIG_DRIFT')
    finally:
        os.close(fd)
    env = {'PATH': '/usr/bin:/bin', 'HOME': '/nonexistent', 'LANG': 'C', 'LC_ALL': 'C',
           'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': '/dev/null',
           'GIT_CONFIG_SYSTEM': '/dev/null', 'GIT_TERMINAL_PROMPT': '0'}
    # This parser gets bytes over stdin, has no repo discovery, never follows
    # include.path, and cannot execute filters/hooks/aliases from those bytes.
    cp = subprocess.run(('/usr/bin/git', 'config', '--null', '--no-includes',
                         '--file', '-', '--list'), cwd='/', env=env, input=raw,
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                        timeout=10, close_fds=True, shell=False)
    rt.need(cp.returncode == 0, 'GIT_CONFIG_PARSE_REFUSED')
    allowed = {'core.repositoryformatversion', 'core.filemode', 'core.bare',
               'core.logallrefupdates', 'user.name', 'user.email',
               'remote.origin.url', 'remote.origin.fetch'}
    seen = set()
    for item in cp.stdout.split(b'\0'):
        if not item:
            continue
        key, sep, value = item.partition(b'\n')
        try:
            name = key.decode('ascii')
        except UnicodeDecodeError:
            raise rt.Refused('GIT_CONFIG_UNTRUSTED_KEY') from None
        rt.need(name in allowed and name not in seen and sep == b'\n',
                'GIT_CONFIG_UNTRUSTED_KEY')
        seen.add(name)
        if name == 'core.repositoryformatversion':
            rt.need(value == b'0', 'GIT_CONFIG_UNTRUSTED_FORMAT')
        elif name == 'core.bare':
            rt.need(value == b'false', 'GIT_CONFIG_UNTRUSTED_BARE')
        elif name in ('core.filemode', 'core.logallrefupdates'):
            rt.need(value in (b'true', b'false'), 'GIT_CONFIG_UNTRUSTED_BOOLEAN')
    return (rt._identity(before), hashlib.sha256(raw).hexdigest())


class RootOwnerRunner:
    """Compose the original closed runner with config pinning; no new executor.

    Built requests are diagnostic artifacts, not reusable execution permits.
    Actual run validates again immediately before the original child dispatch.
    Concurrent malicious same-UID replacement is not an atomicity guarantee.
    """
    def __init__(self, *args, **kwargs):
        rt = original()
        # Accept the existing public Owner tuple by structural values; recreate
        # its exact type in the independently pinned original module.
        if kwargs.get('owner') is not None:
            kwargs['owner'] = rt.Owner(*kwargs['owner'])
        self._runner = rt.RootOwnerRunner(*args, **kwargs)
        self.repo = self._runner.repo
        self._config_binding = _config_snapshot(self.repo)

    def build_child_request(self, argv):
        rt = original()
        self._runner._physical_scope()
        rt.need(_config_snapshot(self.repo) == self._config_binding, 'GIT_CONFIG_DRIFT')
        return self._runner.build_child_request(argv)

    def run(self, argv):
        rt = original()
        request = self.build_child_request(argv)
        rt.need(not request.mutation, 'NATIVE_MUTATION_LOCKED')
        # Original runner rechecks physical identity, closed command and root.
        return self._runner.run(argv)

    def __call__(self, argv, *, cwd):
        original().need(Path(cwd) == self.repo, 'CALLER_CWD_DRIFT')
        return self.run(argv)
