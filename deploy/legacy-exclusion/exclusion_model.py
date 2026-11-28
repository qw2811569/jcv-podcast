#!/usr/bin/env python3
"""JP-106 reference model for legacy deploy-entry exclusion. FIXTURE ONLY, NOT A DEPLOY TOOL.

It encodes the candidate contracts from docs/reviews/jp106-legacy-controller-exclusion.md so they can be checked
offline against isolated fixtures:
  * GlobalDeployLock   - one host-wide deploy lock every retained write entry must take before its first write.
  * Fence              - global lock plus every known legacy lock, held across archive, switch-over and rollback.
  * verify_retirement  - preservation, attested copy inventory and restore evidence for one retired entry.
  * classify           - turns an evidence inventory into GO / NO-GO with the exact missing items.

I/O boundary (one layer, no side paths): every file-system access of this module goes through `Box`, which is bound to
one fixture root (the nearest directory carrying FIXTURE_MARKER). Box resolves the parent of every path and refuses
anything outside the root, never follows the final component (O_NOFOLLOW / lstat), creates temp files O_EXCL, and
opens lock files without following links. The only other reader is _fdinfo(), which reads the kernel's
/proc/self/fdinfo for lock ownership. test_45 parses this file and fails if any other function performs file I/O.

Trust anchor: owner attestations are looked up by content digest under <fixture root>/trusted/, never at a location
named by the registry or the record being attested. The anchor directory and files must be non-symlinks, not group- or
other-writable, owned by the trusted uid (production: root; the fixture can only use its own uid, see design §8).
Nothing here reads credentials.
"""
import sys
sys.dont_write_bytecode = True
import argparse, fcntl, hashlib, json, os, pathlib, re, shutil, stat, time

P = pathlib.Path
FIXTURE_MARKER = '.jp106-fixture'
TRUST_DIR = 'trusted'
LOCK_NAME = '.jcv-deploy-global.lock'
# Host-level operation record: the first write of every lock holder, the last write before release.
OPERATION = '.jcv-deploy-operation.json'
# States after which nothing is still in flight. DRAINED / ROLLBACK_FAILED / INSTALLING / STARTED are not.
TERMINAL = frozenset({'DEPLOYED_VERIFIED', 'ROLLED_BACK', 'RESUMED_UNCHANGED', 'DONE'})
NAME_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]*\Z')
CLASSES = ('RETAINED_GLOBAL_LOCK', 'RETIRED', 'KEPT_ARTIFACT', 'LEGACY_PENDING_RETIREMENT')
HEX64 = re.compile(r'[0-9a-f]{64}\Z')


class Refused(RuntimeError):
    """Raised before the refused write. args[0] is a stable code."""


def need(ok, code):
    if not ok:
        raise Refused(code)


def plain_name(name, code):
    need(isinstance(name, str) and NAME_RE.match(name) is not None, code + ' ' + repr(name))
    return name


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()


def err(e):
    return e.args[0] if isinstance(e, Refused) else type(e).__name__


# ---------------------------------------------------------------- the only I/O layer

def fixture_root(path):
    p = P(os.path.abspath(path)).resolve()
    for d in (p, *p.parents):
        m = d / FIXTURE_MARKER
        if m.is_file() and not m.is_symlink():
            return d
    raise Refused('NOT_A_FIXTURE ' + str(p))


class Box:
    """All file I/O of the model. Paths: parent resolved and required inside the root; final component never followed."""

    def __init__(self, anchor, trusted_uid=None):
        self.root = fixture_root(anchor)
        self.trusted_uid = os.geteuid() if trusted_uid is None else trusted_uid

    def at(self, path):
        p = P(os.path.abspath(path))
        parent = p.parent.resolve()
        q = parent / p.name if p.name else parent
        need(q == self.root or self.root in q.parents, 'NOT_A_FIXTURE ' + str(p))
        return q

    def within(self, base, path):
        """Path must lie inside base (both inside the root); base itself resolved."""
        b, q = self.at(base), self.at(path)
        b = b.resolve() if not os.path.islink(b) else b
        need(q == b or b in q.parents, 'PATH_ESCAPES ' + str(path))
        return q

    def lstat(self, path):
        return os.lstat(self.at(path))

    def lexists(self, path):
        return os.path.lexists(self.at(path))

    def is_dir(self, path):
        try:
            return stat.S_ISDIR(self.lstat(path).st_mode)
        except FileNotFoundError:
            return False

    def read(self, path, code='READ_REFUSED'):
        try:
            fd = os.open(self.at(path), os.O_RDONLY | os.O_NOFOLLOW)
        except OSError:
            raise Refused(code)
        try:
            need(stat.S_ISREG(os.fstat(fd).st_mode), code)
            chunks = []
            while True:
                b = os.read(fd, 1 << 20)
                if not b:
                    return b''.join(chunks)
                chunks.append(b)
        finally:
            os.close(fd)

    def sha256(self, path, code='READ_REFUSED'):
        return hashlib.sha256(self.read(path, code)).hexdigest()

    def listdir(self, path):
        need(self.is_dir(path), 'NOT_A_DIRECTORY ' + str(path))
        return os.listdir(self.at(path))

    def readlink(self, path):
        return os.readlink(self.at(path))

    def write_new(self, path, raw, mode=0o600):
        """Atomic replace through a temp file created O_EXCL|O_NOFOLLOW, given mode set on the descriptor."""
        p = self.at(path)
        tmp = p.with_name('.' + p.name + '.tmp')
        try:
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        except FileExistsError:
            raise Refused('TMP_EXISTS ' + tmp.name)
        try:
            os.fchmod(fd, mode)
            os.write(fd, raw)
            os.fsync(fd)
        finally:
            os.close(fd)
        os.replace(tmp, p)

    def append(self, path, raw):
        self._write(path, raw, os.O_APPEND)

    def create(self, path, raw):
        self._write(path, raw, os.O_EXCL)

    def _write(self, path, raw, extra):
        try:
            fd = os.open(self.at(path), os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW | extra, 0o600)
        except OSError as e:
            raise Refused('HARNESS_PATH ' + type(e).__name__ + ' ' + P(path).name)
        try:
            os.write(fd, raw)
        finally:
            os.close(fd)

    def mkdir(self, path, mode=0o700):
        os.mkdir(self.at(path), mode)

    def rename(self, src, dst):
        os.rename(self.at(src), self.at(dst))

    def chmod(self, path, mode):
        need(not os.path.islink(self.at(path)), 'CHMOD_LINK ' + str(path))
        os.chmod(self.at(path), mode)

    def open_lock(self, path, create=False):
        flags = os.O_RDONLY | os.O_NOFOLLOW | (os.O_CREAT if create else 0)
        return os.open(self.at(path), flags, 0o644)

    def walk(self, top, skip=None, errors=None):
        """os.walk without following links; yields (dir, dirnames, filenames); unreadable dirs go to `errors`."""
        sink = errors.append if errors is not None else None
        for dirpath, dirnames, filenames in os.walk(self.at(top), followlinks=False, onerror=sink):
            d = P(dirpath)
            if skip is not None and (d == skip or skip in d.parents):
                dirnames[:] = []
                continue
            yield d, sorted(dirnames), sorted(filenames)

    def is_link(self, path):
        try:
            return stat.S_ISLNK(self.lstat(path).st_mode)
        except FileNotFoundError:
            return False

    def copytree(self, src, dst):
        shutil.copytree(self.at(src), self.at(dst), symlinks=True, copy_function=shutil.copy2)

    def trusted(self, name):
        """Owner attestation by name under <root>/trusted; not writable by group/other, owned by the trusted uid."""
        d = self.root / TRUST_DIR
        f = d / plain_name(name, 'TRUST_NAME')
        for x, kind in ((d, stat.S_ISDIR), (f, stat.S_ISREG)):
            try:
                st = os.lstat(x)
            except FileNotFoundError:
                return None
            need(kind(st.st_mode), 'TRUST_ANCHOR_TYPE ' + x.name)
            need(not st.st_mode & 0o022 and st.st_uid == self.trusted_uid, 'TRUST_ANCHOR_UNTRUSTED ' + x.name)
        try:
            return json.loads(self.read(f, 'TRUST_ANCHOR_UNREADABLE'))
        except ValueError:
            raise Refused('TRUST_ANCHOR_UNREADABLE')


def _fdinfo(fd):
    """Kernel view of the locks owned by this open file description (Linux); None when unavailable."""
    try:
        with open('/proc/self/fdinfo/%d' % fd) as f:
            return f.read()
    except OSError:
        return None


# ---------------------------------------------------------------- registry, attestation, caller identity

def validate_registry(box, reg):
    """Shape and names, then the owner attestation found BY DIGEST in the trust anchor (not via the registry)."""
    need(isinstance(reg, dict) and isinstance(reg.get('entries'), dict), 'REGISTRY_INVALID')
    for name, row in reg['entries'].items():
        plain_name(name, 'REGISTRY_INVALID name')
        need(isinstance(row, dict) and row.get('class') in CLASSES, 'REGISTRY_INVALID class ' + name)
        if row['class'] == 'LEGACY_PENDING_RETIREMENT' and row.get('lock') is not None:
            plain_name(row['lock'], 'REGISTRY_INVALID lock')
    d = digest(reg['entries'])
    att = box.trusted('registry-' + d + '.json')
    need(att is not None, 'ENTRY_SET_NOT_ATTESTED')
    need(isinstance(att, dict) and att.get('entry_set_closed') is True and att.get('registry_sha256') == d,
         'ENTRY_SET_NOT_CLOSED')
    return d


def check_identity(box, reg, owner, entry):
    """The running entry file must be the registered entry of `owner`: same path, regular, same SHA, executable mode."""
    row = reg['entries'].get(owner)
    need(isinstance(row, dict) and row.get('class') == 'RETAINED_GLOBAL_LOCK', 'CALLER_NOT_RETAINED ' + str(owner))
    want, path = row.get('controller_sha256'), row.get('entry_path')
    need(isinstance(want, str) and HEX64.match(want) is not None and isinstance(path, str), 'CALLER_IDENTITY_MISSING ' + owner)
    need(box.at(path) == box.at(entry), 'CALLER_ENTRY_MISMATCH ' + owner)
    st = box.lstat(entry)
    need(stat.S_ISREG(st.st_mode) and st.st_mode & 0o100, 'CALLER_ENTRY_UNUSABLE ' + owner)
    if 'entry_mode' in row:
        need(stat.S_IMODE(st.st_mode) == row['entry_mode'], 'CALLER_ENTRY_UNUSABLE ' + owner)
    need(box.sha256(entry, 'CALLER_IDENTITY_UNREADABLE ' + owner) == want, 'CALLER_IDENTITY_MISMATCH ' + owner)


def running_entry():
    """The file actually executing this code (identity is never a caller-supplied path)."""
    return os.path.abspath(__file__)


# ---------------------------------------------------------------- global lock

def _take(box, path, busy_code):
    """Open an existing regular single-link file read-only (no create, no write) and flock it LOCK_EX|LOCK_NB."""
    try:
        st = box.lstat(path)
    except FileNotFoundError:
        raise Refused('LOCK_UNAVAILABLE missing ' + P(path).name)
    need(stat.S_ISREG(st.st_mode), 'LOCK_UNAVAILABLE type ' + P(path).name)
    need(st.st_nlink == 1, 'LOCK_UNAVAILABLE nlink ' + P(path).name)
    try:
        fd = box.open_lock(path)
    except OSError as e:
        raise Refused('LOCK_UNAVAILABLE ' + type(e).__name__ + ' ' + P(path).name)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        os.close(fd)
        raise Refused(busy_code)
    if os.fstat(fd).st_ino != st.st_ino:
        os.close(fd)
        raise Refused('LOCK_REPLACED ' + P(path).name)
    return fd


def _still_held(box, path, fd, ino):
    """Prove, without ever (re)acquiring, that OUR open file description holds the exclusive flock on the inode the path
    names. Linux: the kernel lists the description's own locks in /proc/self/fdinfo. Elsewhere only 'someone holds it'
    can be shown (probe-only, design §3.2); the deploy target is Linux."""
    name = P(path).name
    if fd is None:
        raise Refused('LOCK_NOT_HELD closed ' + name)
    try:
        need(os.fstat(fd).st_ino == ino, 'LOCK_NOT_HELD fd ' + name)
    except OSError:
        raise Refused('LOCK_NOT_HELD fd ' + name)
    try:
        st = box.lstat(path)
    except FileNotFoundError:
        raise Refused('LOCK_REPLACED missing ' + name)
    need(stat.S_ISREG(st.st_mode) and st.st_ino == ino and st.st_nlink == 1, 'LOCK_REPLACED ' + name)
    info = _fdinfo(fd)
    owned = None if info is None else any(
        l.startswith('lock:') and ' FLOCK ' in l and ' WRITE ' in l for l in info.splitlines())
    if owned:
        return
    probe = box.open_lock(path)
    try:
        need(os.fstat(probe).st_ino == ino, 'LOCK_REPLACED ' + name)
        try:
            fcntl.flock(probe, fcntl.LOCK_EX | fcntl.LOCK_NB)
            free = True
        except BlockingIOError:
            free = False
    finally:
        os.close(probe)
    need(not free, 'LOCK_NOT_HELD free ' + name)
    need(owned is None, 'LOCK_NOT_HELD other ' + name)


class GlobalDeployLock:
    """Candidate contract (design §3.1-3.2):
    - registry attested closed by the owner (trust anchor, by digest) and the RUNNING entry is the caller's registered
      entry (path, SHA, executable mode);
    - lock file provisioned once; opened read-only without create/follow; flock LOCK_EX|LOCK_NB, busy = refuse;
    - after acquiring and before every write: our description really holds the lock on the inode the path names;
    - preconditions: registry covers every name in backups, no in-flight operation record, every started retained
      entry has a terminal state (a directory without state counts as started), no legacy entry present (except Fence);
    - phase IDLE -> begin() -> ACTIVE -> finish()/fail_closed() -> CLOSED. Work writes only in ACTIVE: the operation
      record is the first write and its final status the last; after it nothing else is accepted.
    """

    def __init__(self, backups, registry, owner, allow_legacy=False, entry=None, trusted_uid=None):
        self.box = Box(backups, trusted_uid)
        self.backups = self.box.at(backups)
        self.path = self.backups / LOCK_NAME
        self.registry = registry
        self.owner = owner
        self.entry = running_entry() if entry is None else entry
        self.allow_legacy = allow_legacy
        self.fd = self.ino = None
        self.phase = 'IDLE'

    def __enter__(self):
        validate_registry(self.box, self.registry)
        need(os.path.abspath(self.entry) == running_entry(), 'CALLER_NOT_RUNNING_ENTRY')
        check_identity(self.box, self.registry, self.owner, self.entry)
        self.fd = _take(self.box, self.path, 'LOCK_BUSY')
        self.ino = os.fstat(self.fd).st_ino
        try:
            self.check()
            self.preconditions()
        except BaseException:
            self.close()
            raise
        return self

    def check(self):
        _still_held(self.box, self.path, self.fd, self.ino)

    def preconditions(self):
        b, ents = self.backups, self.registry['entries']
        legacy_locks = {r['lock'] for r in ents.values() if r['class'] == 'LEGACY_PENDING_RETIREMENT' and r.get('lock')}
        known = set(ents) | legacy_locks | {LOCK_NAME, FIXTURE_MARKER, OPERATION}
        unknown = sorted(n for n in self.box.listdir(b) if n not in known)
        need(not unknown, 'UNKNOWN_ENTRY ' + ' '.join(unknown))
        if self.box.lexists(b / OPERATION):
            status = self.read_status(b / OPERATION, 'OPERATION_RECORD_UNREADABLE')
            need(status in TERMINAL, 'PRIOR_OPERATION_INCOMPLETE operation ' + str(status))
        for name, row in sorted(ents.items()):
            p = b / name
            cls = row['class']
            if cls == 'RETIRED':
                need(not self.box.lexists(p), 'RETIRED_ENTRY_PRESENT ' + name)
            elif cls == 'LEGACY_PENDING_RETIREMENT':
                need(self.allow_legacy or not self.box.lexists(p), 'LEGACY_ENTRY_PRESENT ' + name)
            elif cls == 'KEPT_ARTIFACT':
                need(not self.box.lexists(p) or stat.S_ISREG(self.box.lstat(p).st_mode), 'KEPT_ARTIFACT_TYPE ' + name)
            elif self.box.lexists(p):
                need(self.box.is_dir(p), 'ENTRY_TYPE ' + name)
                need(self.box.lexists(p / 'state.json'), 'STATE_MISSING ' + name)
                status = self.read_status(p / 'state.json', 'STATE_UNREADABLE ' + name)
                need(status in TERMINAL, 'PRIOR_OPERATION_INCOMPLETE ' + name + ' ' + str(status))

    def read_status(self, path, code):
        self.box.within(self.backups, path)
        try:
            return json.loads(self.box.read(path, code))['status']
        except (ValueError, KeyError, TypeError):
            raise Refused(code)

    def _record(self, status, **extra):
        self.check()
        self.box.write_new(self.backups / OPERATION,
                           json.dumps({'owner': self.owner, 'status': status, **extra}).encode())

    def begin(self):
        need(self.phase == 'IDLE', 'PHASE ' + self.phase)
        self._record('STARTED')
        self.phase = 'ACTIVE'

    def finish(self, status='DONE'):
        need(self.phase == 'ACTIVE' and status in TERMINAL, 'FINISH_INVALID')
        self._record(status)
        self.phase = 'CLOSED'

    def fail_closed(self, findings):
        """Non-terminal final record: every later holder refuses until the owner reviews."""
        need(self.phase == 'ACTIVE', 'PHASE ' + self.phase)
        self._record('ROLLBACK_FAILED', findings=findings)
        self.phase = 'CLOSED'
        return 'ROLLBACK_FAILED', findings

    def active(self):
        """Gate for every work write: lock really ours and the operation recorded and not yet closed."""
        self.check()
        need(self.phase == 'ACTIVE', 'OPERATION_NOT_ACTIVE ' + self.phase)

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
        self.fd = None

    def __exit__(self, *exc):
        self.close()


def guarded_write(lock, path, raw, mode=0o600):
    lock.active()
    p = lock.box.within(lock.backups, path)
    plain_name(p.name, 'PATH_NAME')
    lock.box.write_new(p, raw, mode)


def guarded_mkdir(lock, path):
    lock.active()
    p = lock.box.within(lock.backups, path)
    plain_name(p.name, 'PATH_NAME')
    if not lock.box.lexists(p):
        lock.box.mkdir(p)
    need(lock.box.is_dir(p), 'ENTRY_TYPE ' + p.name)


def guarded_aux(lock, path, raw, append=False):
    """Harness writes (event log, ready file) of a lock holder: same gate, fixture-bounded, no final link."""
    lock.active()
    (lock.box.append if append else lock.box.create)(path, raw)


def legacy_attempt_lock(backups, attempt):
    """The current command.lock family (v3/v5/v9 and #196): one lock per attempt name, created on open.
    Kept only to show that two different attempts never exclude each other. Opened through Box (no link follow)."""
    box = Box(backups)
    path = box.at(backups) / (plain_name(attempt, 'PATH_NAME') + '.command.lock')
    try:
        fd = box.open_lock(path, create=True)
    except OSError as e:
        raise Refused('LEGACY_LOCK_PATH ' + type(e).__name__)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        os.close(fd)
        raise Refused('ATTEMPT_LOCK_BUSY ' + attempt)
    return fd


# ---------------------------------------------------------------- fence for archive / switch-over / rollback

class Fence:
    """Held across every archive, switch-over and rollback step (design §6): the global lock AND the lock of every
    LEGACY_PENDING_RETIREMENT entry whose lock contract is known (read-only, no create, no link follow). A legacy entry
    without a known lock needs owner evidence: start_control and in_flight_exited; without both the fence refuses."""

    def __init__(self, backups, registry, owner, evidence, entry=None, trusted_uid=None):
        self.lock = GlobalDeployLock(backups, registry, owner, allow_legacy=True, entry=entry, trusted_uid=trusted_uid)
        self.registry = registry
        self.evidence = evidence
        self.fds = {}

    def __enter__(self):
        validate_registry(self.lock.box, self.registry)
        legacy = {n: r for n, r in sorted(self.registry['entries'].items()) if r['class'] == 'LEGACY_PENDING_RETIREMENT'}
        for name, row in legacy.items():
            if not row.get('lock'):
                ev = self.evidence.get(name, {})
                need(ev.get('start_control') is True, 'START_CONTROL_UNPROVEN ' + name)
                need(ev.get('in_flight_exited') is True, 'IN_FLIGHT_UNPROVEN ' + name)
        self.lock.__enter__()
        try:
            for name, row in legacy.items():
                if row.get('lock'):
                    p = self.lock.backups / row['lock']
                    self.lock.box.within(self.lock.backups, p)
                    if self.lock.box.is_link(p):  # a link is refused, never resolved or opened
                        raise Refused('PATH_ESCAPES ' + str(p))
                    fd = _take(self.lock.box, p, 'LEGACY_LOCK_BUSY ' + row['lock'])
                    self.fds[p] = (fd, os.fstat(fd).st_ino)
            self.check()
        except BaseException:
            self.close()
            raise
        return self

    def check(self):
        self.lock.check()
        for p, (fd, ino) in self.fds.items():
            _still_held(self.lock.box, p, fd, ino)

    def active(self):
        self.check()
        self.lock.active()

    def close(self):
        for fd, _ in self.fds.values():
            os.close(fd)
        self.fds = {}
        self.lock.close()

    def __exit__(self, *exc):
        self.close()


def retire_under_fence(fence, record, container, restore_dir, fault=None):
    """Move one entry into the retirement container inside a held fence, verify, roll back under the same fence when
    verification fails or raises. ROLLED_BACK only when the restored tree equals the pre-move manifest (paths, types,
    modes, owners, SHAs); otherwise ROLLBACK_FAILED (non-terminal). `fault`: fixture-only test hooks."""
    fault = fault or {}
    box = fence.lock.box
    src = box.at(record['original'])
    dst = box.at(container) / src.name
    fence.check()
    need(diff(record['manifest'], manifest(box, src)) == [], 'PRE_MOVE_MANIFEST_DRIFT')
    fence.lock.begin()
    fence.active()
    box.rename(src, dst)
    try:
        fence.active()
        ok, findings = (fault.get('verify') or verify_retirement)(record, dst, restore_dir=restore_dir)
    except Exception as e:
        ok, findings = False, ['VERIFY_ERROR ' + err(e)]
    if ok:
        fence.active()
        fence.lock.finish('DONE')
        return 'RETIRED', findings
    try:
        fence.active()
        box.rename(dst, src)
        if fault.get('after_rollback'):
            fault['after_rollback'](src)
        fence.active()
        back = diff(record['manifest'], manifest(box, src))
    except Exception as e:
        return fence.lock.fail_closed(findings + ['ROLLBACK_ERROR ' + err(e)])
    if back:
        return fence.lock.fail_closed(findings + ['ROLLBACK_' + x for x in back])
    fence.lock.finish('ROLLED_BACK')
    return 'ROLLED_BACK', findings


def switch_under_fence(fence, owner, new_raw, next_registry, registry_path, fault=None):
    """Switch-over of one retained entry (design step 4) inside a held fence. The owner pre-attests the post-switch
    registry (trust anchor). Replace the entry bytes keeping its mode, store the next registry, and verify that the SAME
    entry is usable under it (check_identity: path, regular, executable mode, SHA) before DONE. On any failure restore
    the old bytes, mode and registry under the same fence; ROLLED_BACK only when all three are proven back, else
    ROLLBACK_FAILED. After DONE the fence's own registry is no longer current: release the fence."""
    fault = fault or {}
    box = fence.lock.box
    old_reg = fence.registry
    row = old_reg['entries'].get(owner)
    need(isinstance(row, dict) and row.get('class') == 'RETAINED_GLOBAL_LOCK' and row.get('entry_path'),
         'SWITCH_NOT_RETAINED ' + str(owner))
    target = box.at(row['entry_path'])
    fence.check()
    st = box.lstat(target)
    need(stat.S_ISREG(st.st_mode), 'SWITCH_TARGET_TYPE')
    old_raw, old_mode = box.read(target), stat.S_IMODE(st.st_mode)
    need(hashlib.sha256(old_raw).hexdigest() == row['controller_sha256'], 'PRE_SWITCH_DRIFT')
    old_reg_raw = box.read(registry_path, 'REGISTRY_UNREADABLE')
    need(digest(json.loads(old_reg_raw)['entries']) == digest(old_reg['entries']), 'REGISTRY_DRIFT')
    validate_registry(box, next_registry)
    nrow = next_registry['entries'].get(owner, {})
    need(nrow.get('controller_sha256') == hashlib.sha256(new_raw).hexdigest(), 'SWITCH_REGISTRY_MISMATCH')
    expected = {**old_reg['entries'], owner: {**row, 'controller_sha256': nrow.get('controller_sha256')}}
    need(next_registry['entries'] == expected, 'SWITCH_SCOPE')  # only this entry's SHA may change
    fence.lock.begin()
    findings = []
    try:
        fence.active()
        box.write_new(target, new_raw, old_mode)
        box.write_new(registry_path, json.dumps(next_registry).encode())
        if fault.get('after_write'):
            fault['after_write'](target)
        fence.active()
        check_identity(box, json.loads(box.read(registry_path)), owner, target)
        need(stat.S_IMODE(box.lstat(target).st_mode) == old_mode, 'SWITCH_MODE_CHANGED')
        ok = True
    except Exception as e:
        ok = False
        findings.append('SWITCH_VERIFY_FAILED ' + err(e))
    if ok:
        fence.active()
        fence.lock.finish('DONE')
        return 'SWITCHED', findings
    try:
        fence.active()
        box.write_new(target, old_raw, old_mode)
        box.write_new(registry_path, old_reg_raw)
        if fault.get('after_rollback'):
            fault['after_rollback'](target)
        fence.active()
        st = box.lstat(target)
        problems = [x for x, bad in (
            ('ROLLBACK_SHA_MISMATCH', box.sha256(target) != row['controller_sha256']),
            ('ROLLBACK_MODE_MISMATCH', not stat.S_ISREG(st.st_mode) or stat.S_IMODE(st.st_mode) != old_mode),
            ('ROLLBACK_REGISTRY_MISMATCH', box.read(registry_path) != old_reg_raw)) if bad]
        if not problems:
            check_identity(box, old_reg, owner, target)
    except Exception as e:
        return fence.lock.fail_closed(findings + ['ROLLBACK_ERROR ' + err(e)])
    if problems:
        return fence.lock.fail_closed(findings + problems)
    fence.lock.finish('ROLLED_BACK')
    return 'ROLLED_BACK', findings


# ---------------------------------------------------------------- retirement evidence

def manifest(box, root):
    """Path, type, mode, uid, gid, size and SHA256 (files) / target (symlinks) for a tree, no link following."""
    root = box.at(root)
    rows = {}
    for d, dirnames, filenames in box.walk(root):
        for name in dirnames + filenames:
            p = d / name
            st = box.lstat(p)
            row = {'mode': stat.S_IMODE(st.st_mode), 'uid': st.st_uid, 'gid': st.st_gid}
            if stat.S_ISLNK(st.st_mode):
                row.update(type='symlink', target=box.readlink(p))
            elif stat.S_ISDIR(st.st_mode):
                row.update(type='dir')
            elif stat.S_ISREG(st.st_mode):
                row.update(type='file', size=st.st_size, sha256=box.sha256(p))
            else:
                row.update(type='other')
            rows[p.relative_to(root).as_posix()] = row
    st = box.lstat(root)
    rows['.'] = {'type': 'dir', 'mode': stat.S_IMODE(st.st_mode), 'uid': st.st_uid, 'gid': st.st_gid}
    return rows


def diff(want, got):
    out = []
    for k in sorted(set(want) | set(got)):
        if k not in got:
            out.append('MISSING ' + k)
        elif k not in want:
            out.append('EXTRA ' + k)
        else:
            for f in sorted(set(want[k]) | set(got[k])):
                if want[k].get(f) != got[k].get(f):
                    out.append('MISMATCH %s %s' % (k, f))
    return out


def verify_retirement(record, archive, restore_dir=None, trusted_uid=None):
    """record = {'original', 'manifest' (taken BEFORE the move), 'controller_paths', 'controllers', 'container_uid',
    'copy_roots'}; the owner attests the whole record (trusted/retirement-<digest>.json with copy_inventory_complete),
    so the copy inventory scanned is exactly the attested one: no caller-supplied or partial list. Every attested copy
    root must exist and be scanned; an archive root proves nothing. Missing evidence is a finding, never a pass."""
    box = Box(archive, trusted_uid)
    findings = []
    archive = box.at(archive)
    d = digest(record)
    att = box.trusted('retirement-' + d + '.json')
    if att is None:
        findings.append('RETIREMENT_NOT_ATTESTED')
    elif not (isinstance(att, dict) and att.get('record_sha256') == d and att.get('copy_inventory_complete') is True):
        findings.append('RETIREMENT_ATTESTATION_INCOMPLETE')
    original = box.at(record['original'])
    if box.lexists(original):
        findings.append('ORIGINAL_STILL_PRESENT ' + str(original))
    # The archive keeps the entry's own modes (faithful restore), so the container must be what stops execution.
    cst = box.lstat(archive.parent)
    if stat.S_IMODE(cst.st_mode) & 0o077 or cst.st_uid != record.get('container_uid'):
        findings.append('CONTAINER_ACCESSIBLE mode=%o uid=%d' % (stat.S_IMODE(cst.st_mode), cst.st_uid))
    findings += ['ARCHIVE_' + x for x in diff(record['manifest'], manifest(box, archive))]
    wanted = set(record.get('controllers') or ())
    paths = record.get('controller_paths') or ()
    from_manifest = {record['manifest'].get(x, {}).get('sha256') for x in paths}
    if not wanted or not paths:
        findings.append('CONTROLLER_IDENTITY_MISSING')
    elif None in from_manifest or from_manifest != wanted:
        findings.append('CONTROLLER_IDENTITY_MISMATCH')
    roots = record.get('copy_roots') or []
    if not roots:
        findings.append('COPY_INVENTORY_MISSING')
    for top in roots:
        top = box.at(top)
        if top == archive or archive in top.parents:
            findings.append('COPY_ROOT_IS_ARCHIVE ' + str(top))
            continue
        if not box.is_dir(top):
            findings.append('COPY_ROOT_UNREADABLE ' + str(top))
            continue
        errors = []
        for dpath, _, filenames in box.walk(top, skip=archive, errors=errors):
            for name in filenames:
                p = dpath / name
                try:
                    if stat.S_ISREG(box.lstat(p).st_mode) and box.sha256(p) in wanted:
                        findings.append('KNOWN_COPY_REMAINS ' + str(p))
                except (OSError, Refused):
                    findings.append('COPY_SCAN_UNREADABLE ' + str(p))
        findings += ['COPY_SCAN_UNREADABLE ' + str(getattr(e, 'filename', e)) for e in errors]
    if restore_dir is None:
        findings.append('RESTORE_NOT_VERIFIED')
    else:
        r = box.at(restore_dir)
        need(box.is_dir(r) and not box.listdir(r), 'RESTORE_DIR_NOT_EMPTY')
        try:
            box.copytree(archive, r / 'restored')
            box.chmod(r / 'restored', record['manifest']['.']['mode'])
            findings += ['RESTORE_' + x for x in diff(record['manifest'], manifest(box, r / 'restored'))]
        except OSError as e:
            findings.append('RESTORE_FAILED ' + type(e).__name__)
    return (not findings, findings)


# ---------------------------------------------------------------- evidence classifier

NON_EVIDENCE = ('schedule_refs', 'process_snapshot', 'file_owner')


def classify_entry(row):
    """row fields (None = not evidenced): decision 'retain'|'retire', readable, lock_contract, global_lock_verified,
    operator_authority ('known'|'revoked'|None), executable_paths_remaining, retirement_verified,
    current_service_dependency, status, start_control, in_flight_exited. schedule_refs / process_snapshot / file_owner
    are recorded but never clear anything."""
    r = []
    if row.get('readable') is not True:
        r.append('UNREADABLE_OR_UNVERIFIED')
    d = row.get('decision')
    if d == 'retain':
        if row.get('global_lock_verified') is not True:
            r.append('NOT_UNDER_GLOBAL_LOCK lock=' + str(row.get('lock_contract')))
        if row.get('operator_authority') != 'known':
            r.append('OPERATOR_AUTHORITY_UNKNOWN')
        if row.get('status') is not None and row['status'] not in TERMINAL:
            r.append('NON_TERMINAL_STATE ' + row['status'])
    elif d == 'retire':
        dep = row.get('current_service_dependency')
        if dep is True:
            r.append('CURRENT_SERVICE_DEPENDS')
        elif dep is not False:
            r.append('DEPENDENCY_UNKNOWN')
        if row.get('start_control') is not True:
            r.append('START_CONTROL_UNPROVEN')
        if row.get('in_flight_exited') is not True:
            r.append('IN_FLIGHT_UNPROVEN')
        if row.get('retirement_verified') is not True:
            r.append('RETIREMENT_NOT_VERIFIED')
        if row.get('executable_paths_remaining') is not False:
            r.append('EXECUTABLE_PATH_NOT_EXCLUDED')
        if row.get('operator_authority') != 'revoked':
            r.append('OPERATOR_AUTHORITY_NOT_REVOKED')
    else:
        r.append('UNCLASSIFIED')
    return r


def classify(inventory, attestation=None):
    """inventory = {'entries': {name: row}}; attestation = the owner's closure statement, supplied separately (not read
    from the inventory): {'entry_set_closed': True, 'inventory_sha256': digest(entries)}. A free-text source or an
    attestation of another inventory never closes the set."""
    blockers = {}
    if not isinstance(attestation, dict) or attestation.get('entry_set_closed') is not True:
        blockers['*'] = ['ENTRY_SET_NOT_CLOSED']
    elif attestation.get('inventory_sha256') != digest(inventory['entries']):
        blockers['*'] = ['ENTRY_SET_ATTESTATION_MISMATCH']
    for name, row in sorted(inventory['entries'].items()):
        r = classify_entry(row)
        if r:
            blockers[name] = r
    retained = [n for n, x in inventory['entries'].items() if x.get('decision') == 'retain']
    return {'verdict': 'NO-GO' if blockers else 'GO-CANDIDATE', 'retained': sorted(retained), 'blockers': blockers}


# ---------------------------------------------------------------- fixture job (used by the tests as a subprocess)

def job(a):
    # Every path is bound to the fixture root of --backups before the first read or write of any of them.
    box = Box(a.backups)
    backups = box.at(a.backups)
    log, registry_path = box.at(a.log), box.at(a.registry)
    ready = box.at(a.ready) if a.ready else None
    name = plain_name(a.name, 'PATH_NAME')
    event = lambda e: (json.dumps({'job': name, 'event': e, 't': time.monotonic_ns()}) + '\n').encode()
    if a.mode == 'legacy':
        # Model of the legacy defect: its own per-attempt lock only, unguarded writes (still through Box).
        fd = legacy_attempt_lock(backups, name)
        try:
            entry = box.within(backups, backups / name)
            if not box.lexists(entry):
                box.mkdir(entry)
            box.append(log, event('first_write'))
            box.write_new(entry / 'state.json', b'{"status":"INSTALLING"}')
            if ready:
                box.create(ready, b'held')
            time.sleep(a.hold)
            box.write_new(entry / 'state.json', b'{"status":"DONE"}')
            box.append(log, event('last_write'))
        finally:
            os.close(fd)
        return
    try:
        registry = json.loads(box.read(registry_path, 'REGISTRY_UNREADABLE'))
    except ValueError:
        raise Refused('REGISTRY_UNREADABLE')
    lock = GlobalDeployLock(backups, registry, name).__enter__()
    try:
        lock.begin()  # first write: the host operation record
        if a.crash == 'started':
            os.kill(os.getpid(), 9)
        guarded_aux(lock, log, event('first_write'), append=True)
        guarded_mkdir(lock, backups / name)
        state = backups / name / 'state.json'
        guarded_write(lock, state, b'{"status":"INSTALLING"}')
        if ready:
            guarded_aux(lock, ready, b'held')
        time.sleep(a.hold)
        if a.crash == 'installing':
            os.kill(os.getpid(), 9)
        guarded_write(lock, state, b'{"status":"DONE"}')
        guarded_aux(lock, log, event('last_write'), append=True)
        lock.finish('DONE')  # last write; afterwards every guarded write is refused (OPERATION_NOT_ACTIVE)
    finally:
        lock.close()


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument('action', choices=['job'])
    for k in ('backups', 'registry', 'name', 'log'):
        p.add_argument('--' + k, required=True)
    p.add_argument('--mode', choices=['global', 'legacy'], default='global')
    p.add_argument('--hold', type=float, default=0.0)
    p.add_argument('--ready')
    p.add_argument('--crash', choices=['started', 'installing'])
    a = p.parse_args(argv)
    try:
        job(a)
    except Refused as e:
        print(json.dumps({'status': 'REFUSED', 'reason': e.args[0], 'job': a.name}))
        return 3
    print(json.dumps({'status': 'DONE', 'job': a.name}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
