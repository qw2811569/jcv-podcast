"""JP-107: prove from OS facts that the common production lock is held for us.

A retained entry started by deploy-staged.mjs must not trust environment
variables, its own arguments or a registry path it was told.  Before its first
write it calls held_by_ancestor(), which answers HELD_BY_ANCESTOR only when all
of these hold at the same time:

* podcast/data/.production-tick.lock is a regular file containing "<pid>\\n";
* that pid is one of our ancestors (walked through /proc/<pid>/stat);
* the ancestor runs `node <registered deploy-staged.mjs>` (from /proc cmdline,
  path resolved by realpath and equal to the registry's wrapper path);
* the ancestor has the very lock inode open (/proc/<pid>/fd/*), so the file is
  the one it created, not a later file with the same name;
* the lock still has the same dev/ino/content after these checks.

Anything else is ABSENT, HELD_BY_OTHER or UNPROVEN, and the caller must not
write.  Without /proc (macOS) the answer is UNPROVEN (fail closed).  Read only.
"""
import os
import re
import sys
from pathlib import Path

LOCK_REL = 'podcast/data/.production-tick.lock'
# Independent trust anchor: written by root (an authorised role other than the
# operating account), never by the lock owner.  One file per approved registry,
# named <registry sha256>.json, binding that registry to one sealed controller
# package (seal.json digest).  Same constant in deploy-staged.mjs.
ANCHOR_DIR = '/etc/jcv-podcast/jp107-anchor.d'
ANCHOR_SCHEMA = 'jp107-trust-anchor/v1'
HEX = set('0123456789abcdef')


class AnchorRefused(Exception):
    def __init__(self, code, **detail):
        super().__init__(code)
        self.code = code
        self.detail = detail


def _root_owned(st, kind):
    import stat as S
    ok_kind = S.S_ISDIR(st.st_mode) if kind == 'dir' else S.S_ISREG(st.st_mode)
    return ok_kind and st.st_uid == 0 and not (st.st_mode & 0o022)


def _anchor_dir_ok():
    path = '/'
    for part in ANCHOR_DIR.strip('/').split('/'):
        path = os.path.join(path, part)
        try:
            st = os.lstat(path)
        except FileNotFoundError:
            raise AnchorRefused('ANCHOR_MISSING', path=path)
        if not _root_owned(st, 'dir'):
            raise AnchorRefused('ANCHOR_DIR_NOT_ROOT_OWNED', path=path)


def _read_anchor(path):
    import json
    st = os.lstat(path)
    if not _root_owned(st, 'file') or st.st_nlink != 1:
        raise AnchorRefused('ANCHOR_FILE_NOT_ROOT_OWNED', path=path)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        fst = os.fstat(fd)
        if (fst.st_dev, fst.st_ino) != (st.st_dev, st.st_ino):
            raise AnchorRefused('ANCHOR_CHANGED', path=path)
        data = json.loads(os.read(fd, 1 << 16))
    finally:
        os.close(fd)
    name = os.path.basename(path)[:-len('.json')]
    if (data.get('schema') != ANCHOR_SCHEMA or data.get('registry_sha256') != name
            or not set(str(data.get('controller_seal_sha256', ''))) <= HEX or len(str(data.get('controller_seal_sha256', ''))) != 64):
        raise AnchorRefused('ANCHOR_CONTENT', path=path)
    return data


def verify_anchor(registry_sha256=None, seal_sha256=None):
    """Return the root-written anchor approving this registry and/or this sealed
    controller package; raise AnchorRefused otherwise.  Read only."""
    _anchor_dir_ok()
    if registry_sha256 is not None:
        if len(registry_sha256) != 64 or not set(registry_sha256) <= HEX:
            raise AnchorRefused('REGISTRY_DIGEST_INVALID')
        try:
            data = _read_anchor(os.path.join(ANCHOR_DIR, registry_sha256 + '.json'))
        except FileNotFoundError:
            raise AnchorRefused('REGISTRY_NOT_ANCHORED', registry_sha256=registry_sha256)
        if seal_sha256 is not None and data['controller_seal_sha256'] != seal_sha256:
            raise AnchorRefused('ANCHOR_SEAL_MISMATCH')
        return data
    for name in sorted(os.listdir(ANCHOR_DIR)):
        if name.endswith('.json'):
            data = _read_anchor(os.path.join(ANCHOR_DIR, name))
            if data['controller_seal_sha256'] == seal_sha256:
                return data
    raise AnchorRefused('SEAL_NOT_ANCHORED', seal_sha256=seal_sha256)


def _ppid(pid):
    text = Path(f'/proc/{pid}/stat').read_text()
    return int(text[text.rindex(')') + 2:].split()[1])


def ancestors(pid=None):
    pid = os.getpid() if pid is None else pid
    chain = []
    while pid > 1:
        pid = _ppid(pid)
        chain.append(pid)
    return chain


def _lock_identity(lock):
    st = os.lstat(lock)
    if not os.path.isfile(lock) or os.path.islink(lock):
        return None
    with open(lock, 'rb') as f:
        if os.fstat(f.fileno()).st_ino != st.st_ino:
            return None
        raw = f.read(64)
    return (st.st_dev, st.st_ino, raw)


def _start_epoch(pid):
    """Process start time (seconds since the epoch) from /proc: stat field 22 plus boot time."""
    text = Path(f'/proc/{pid}/stat').read_text()
    ticks = int(text[text.rindex(')') + 2:].split()[19])
    btime = next(int(l.split()[1]) for l in Path('/proc/stat').read_text().splitlines() if l.startswith('btime '))
    return btime + ticks / os.sysconf('SC_CLK_TCK')


def _wrapper_operation(argv, cwd):
    """(registry realpath, entry, passthrough) from a deploy-staged.mjs command line, or None."""
    opts, rest, i = {}, None, 2
    while i < len(argv):
        if argv[i] == '--':
            rest = argv[i + 1:]
            break
        if argv[i] in ('--registry', '--entry') and i + 1 < len(argv) and argv[i][2:] not in opts:
            opts[argv[i][2:]] = argv[i + 1]
            i += 2
            continue
        return None
    if set(opts) != {'registry', 'entry'}:
        return None
    return os.path.realpath(os.path.join(cwd, opts['registry'])), opts['entry'], rest or []


def root_owned_chain(path):
    """True when every component from / to path is root-owned and not group/other
    writable, and path is a regular single-link file: no non-root account can
    have replaced it (or any directory above it)."""
    import stat as S
    cur = '/'
    parts = [p for p in os.path.realpath(path).split('/') if p]
    for i, part in enumerate(parts):
        cur = os.path.join(cur, part)
        st = os.lstat(cur)
        last = i == len(parts) - 1
        ok = (S.S_ISREG(st.st_mode) and st.st_nlink == 1) if last else S.S_ISDIR(st.st_mode)
        if not ok or st.st_uid != 0 or st.st_mode & 0o022:
            return False
    return True


def _sha256_file(path):
    import hashlib
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def _attestation(holder, lock_id):
    """The attestation on our fd (JCV_SHARED_DEPLOY_ATTEST_FD, default 4), accepted only when it is an unlinked
    regular file of ours that the holder itself keeps open (same dev/ino among /proc/<holder>/fd)."""
    import json
    import stat as S
    try:
        fd = int(os.environ.get('JCV_SHARED_DEPLOY_ATTEST_FD', '4'))
        st = os.fstat(fd)
        import fcntl
        if not S.S_ISREG(st.st_mode) or st.st_nlink != 0 or st.st_uid != os.getuid():
            return None
        if fcntl.fcntl(fd, fcntl.F_GETFL) & os.O_ACCMODE != os.O_RDONLY:
            return None  # the holder hands out a read-only descriptor only
        held = False
        for name in os.listdir(f'/proc/{holder}/fd'):
            try:
                hs = os.stat(f'/proc/{holder}/fd/{name}')
            except OSError:
                continue
            if (hs.st_dev, hs.st_ino) == (st.st_dev, st.st_ino):
                held = True
                break
        if not held:
            return None
        return json.loads(os.pread(fd, 1 << 16, 0))
    except (OSError, ValueError):
        return None


def held_by_ancestor(runtime_root, wrapper_path, expect=None):
    lock = os.path.join(runtime_root, LOCK_REL)
    if not os.path.isdir('/proc/self/fd'):
        return {'status': 'UNPROVEN', 'reason': 'NO_PROC'}
    try:
        first = _lock_identity(lock)
    except FileNotFoundError:
        return {'status': 'ABSENT', 'lock': lock}
    if first is None:
        return {'status': 'UNPROVEN', 'reason': 'LOCK_NOT_REGULAR', 'lock': lock}
    m = re.fullmatch(rb'([1-9][0-9]*)\n', first[2])
    if not m:
        return {'status': 'UNPROVEN', 'reason': 'LOCK_CONTENT', 'lock': lock}
    holder = int(m.group(1))
    try:
        chain = ancestors()
    except (OSError, ValueError):
        return {'status': 'UNPROVEN', 'reason': 'ANCESTRY_UNREADABLE', 'lock': lock}
    if holder not in chain:
        return {'status': 'HELD_BY_OTHER', 'holder_pid': holder, 'lock': lock}
    try:
        argv = [a.decode() for a in Path(f'/proc/{holder}/cmdline').read_bytes().split(b'\0') if a]
        exe_ok = len(argv) >= 2 and os.path.basename(argv[0]) == 'node'
        script = os.path.realpath(os.path.join(os.readlink(f'/proc/{holder}/cwd'), argv[1])) if exe_ok else None
        open_inode = False
        for fd in os.listdir(f'/proc/{holder}/fd'):
            try:
                st = os.stat(f'/proc/{holder}/fd/{fd}')
            except OSError:
                continue
            if (st.st_dev, st.st_ino) == first[:2]:
                open_inode = True
                break
    except (OSError, UnicodeDecodeError):
        return {'status': 'UNPROVEN', 'reason': 'HOLDER_UNREADABLE', 'holder_pid': holder, 'lock': lock}
    if not exe_ok or script != wrapper_path:
        return {'status': 'UNPROVEN', 'reason': 'HOLDER_NOT_REGISTERED_WRAPPER', 'holder_pid': holder, 'lock': lock}
    if expect is not None:
        # Bind the holder to this very operation: the anchored interpreter, the
        # same registry, one of the expected entries and exactly our arguments,
        # started before it created the lock (no pid reuse).
        try:
            exe = os.path.realpath(os.readlink(f'/proc/{holder}/exe'))
            op = _wrapper_operation(argv, os.readlink(f'/proc/{holder}/cwd'))
            started = _start_epoch(holder)
            lock_mtime = os.lstat(lock).st_mtime
        except (OSError, ValueError, StopIteration):
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_OPERATION_UNREADABLE', 'holder_pid': holder, 'lock': lock}
        if exe != expect['node']:
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_NODE_NOT_ANCHORED', 'holder_pid': holder, 'lock': lock}
        if op is None or op[0] != expect['registry'] or op[1] not in expect['entries'] or op[2] != list(expect['args']):
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_OPERATION_MISMATCH', 'holder_pid': holder, 'lock': lock}
        if started > lock_mtime + 1:
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_STARTED_AFTER_LOCK', 'holder_pid': holder, 'lock': lock}
        # What the holder executes (JP-107 r6, within the owner-approved premise, no new privileged entry):
        # * the interpreter image actually running: /proc/<holder>/exe is the executing inode itself (even if the
        #   path was replaced), hashed and compared with the anchored registry's node_sha256;
        # * nothing but the wrapper is loaded at start: argv is exactly `node <wrapper> ...` (checked above) and
        #   the holder's environment has no NODE_OPTIONS (no --require/--import/--loader preload);
        # * the wrapper bytes node read at start: root-owned chain from / (approved premise: no non-root swap of
        #   the file or any directory above it) and the inode unchanged since before the holder started
        #   (ctime <= start, 1 s tolerance for btime's whole seconds), so the bytes on disk now are those read.
        try:
            exe_sha = _sha256_file(f'/proc/{holder}/exe')
            env = Path(f'/proc/{holder}/environ').read_bytes().split(b'\0')
            unchanged = os.lstat(wrapper_path).st_ctime <= started + 1
            install_root_owned = root_owned_chain(wrapper_path)
            wrapper_now = _sha256_file(wrapper_path)
        except OSError:
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_EXECUTION_UNREADABLE', 'holder_pid': holder, 'lock': lock}
        if exe_sha != expect.get('node_sha256'):
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_NODE_IMAGE_NOT_ANCHORED', 'holder_pid': holder, 'lock': lock}
        if any(v.startswith(b'NODE_OPTIONS=') for v in env):
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_NODE_PRELOAD_POSSIBLE', 'holder_pid': holder, 'lock': lock}
        if not install_root_owned:
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_WRAPPER_NOT_ROOT_OWNED_INSTALL', 'holder_pid': holder, 'lock': lock}
        if not unchanged or wrapper_now != expect.get('wrapper_sha256'):
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_WRAPPER_CHANGED_SINCE_START', 'holder_pid': holder, 'lock': lock}
        # The holder instance's own attestation (inherited fd, unlinked file it keeps open): it authorised exactly
        # this registry digest, entry and arguments, holding exactly this lock inode.
        att = _attestation(holder, first[:2])
        if att is None:
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_ATTESTATION_MISSING', 'holder_pid': holder, 'lock': lock}
        if (att.get('holder_pid') != holder or (att.get('lock_dev'), att.get('lock_ino')) != first[:2]
                or att.get('registry_sha256') != expect.get('registry_sha256') or att.get('registry_realpath') != expect['registry']
                or att.get('entry') not in expect['entries'] or att.get('args') != list(expect['args'])
                or att.get('args_allowed_by_registry') is not True
                or att.get('wrapper_sha256_at_start') != expect.get('wrapper_sha256')):
            return {'status': 'UNPROVEN', 'reason': 'HOLDER_ATTESTATION_MISMATCH', 'holder_pid': holder, 'lock': lock}
        # This operation is one the anchored registry allows for the entry.
        if list(expect['args']) not in [list(v) for v in expect.get('allowed_args', [])]:
            return {'status': 'UNPROVEN', 'reason': 'OPERATION_NOT_ALLOWED', 'holder_pid': holder, 'lock': lock}
    if not open_inode:
        return {'status': 'UNPROVEN', 'reason': 'HOLDER_DOES_NOT_HOLD_INODE', 'holder_pid': holder, 'lock': lock}
    try:
        again = _lock_identity(lock)
    except FileNotFoundError:
        again = None
    if again != first:
        return {'status': 'UNPROVEN', 'reason': 'LOCK_CHANGED_DURING_CHECK', 'lock': lock}
    out = {'status': 'HELD_BY_ANCESTOR', 'holder_pid': holder, 'inode': first[1], 'lock': lock}
    if expect is not None:
        out['operation'] = {'registry': op[0], 'entry': op[1], 'args': op[2]}
        out['install_root_owned'] = install_root_owned
        out['attested'] = {k: att.get(k) for k in ('registry_sha256', 'controller_seal_sha256', 'wrapper_sha256_at_start', 'entry', 'args')}
    return out


if __name__ == '__main__':
    import json
    print(json.dumps(held_by_ancestor(sys.argv[1], sys.argv[2])))
