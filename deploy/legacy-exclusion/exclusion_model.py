#!/usr/bin/env python3
"""JP-106 reference model for legacy deploy-entry exclusion. FIXTURE ONLY, NOT A DEPLOY TOOL.

It encodes the candidate contracts from docs/reviews/jp106-legacy-controller-exclusion.md so they can be checked
offline against isolated fixtures:
  * GlobalDeployLock   - one host-wide deploy lock every retained write entry must take before its first write.
  * Fence              - global lock plus every known legacy lock, held across archive, switch-over and rollback.
  * verify_retirement  - preservation, copy inventory and restore evidence for one retired entry; missing evidence
                         is a finding, never a pass.
  * classify           - turns an evidence inventory into GO / NO-GO with the exact missing items.
Every path the model reads or writes (backups, registry, attestation, controller, logs, ready files, archives, copy
roots, restore dirs, legacy locks, manifests) goes through fixture_only(): it refuses unless the path or one of its
parents carries FIXTURE_MARKER, so this module cannot be pointed at a production tree. Paths derived from the registry
or the backups directory (entry dirs, state.json, operation record, temp files, legacy locks) must also be plain names
that resolve inside that backups directory (inside()); temp files are created O_EXCL|O_NOFOLLOW. Nothing here reads
credentials.
"""
import sys
sys.dont_write_bytecode = True
import argparse, fcntl, hashlib, json, os, pathlib, re, shutil, stat, time

P = pathlib.Path
FIXTURE_MARKER = '.jp106-fixture'
LOCK_NAME = '.jcv-deploy-global.lock'
# Host-level operation record: the first write of every lock holder, the last write before release.
OPERATION = '.jcv-deploy-operation.json'
# States after which nothing is still in flight. DRAINED / ROLLBACK_FAILED / INSTALLING / STARTED are not: such an
# entry may still continue (install, restore) and must not be treated as finished.
TERMINAL = frozenset({'DEPLOYED_VERIFIED', 'ROLLED_BACK', 'RESUMED_UNCHANGED', 'DONE'})


class Refused(RuntimeError):
    """Raised before any write. args[0] is a stable code."""


def need(ok, code):
    if not ok:
        raise Refused(code)


def fixture_only(path):
    p = P(path).resolve()
    for d in (p, *p.parents):
        if (d / FIXTURE_MARKER).is_file():
            return p
    raise Refused('NOT_A_FIXTURE ' + str(p))


NAME_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]*\Z')
CLASSES = ('RETAINED_GLOBAL_LOCK', 'RETIRED', 'KEPT_ARTIFACT', 'LEGACY_PENDING_RETIREMENT')
HEX64 = re.compile(r'[0-9a-f]{64}\Z')


def plain_name(name, code):
    need(isinstance(name, str) and NAME_RE.match(name) is not None, code + ' ' + repr(name))
    return name


def inside(base, path):
    """A derived path must resolve (following every symlink) to base or below it, base itself being a fixture."""
    base = fixture_only(base)
    p = P(path).resolve()
    need(p == base or base in p.parents, 'PATH_ESCAPES ' + str(path))
    return p


def regular_inside(base, path, code):
    """Read target derived from base: a regular non-symlink file whose parent resolves inside base."""
    p = inside(base, P(path).parent) / P(path).name
    st = os.lstat(p)
    need(stat.S_ISREG(st.st_mode), code)
    return p


def write_new(path, raw):
    """Atomic replace through a temp file created O_EXCL|O_NOFOLLOW (never through a pre-existing file or link)."""
    tmp = path.with_name('.' + path.name + '.tmp')
    try:
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    except FileExistsError:
        raise Refused('TMP_EXISTS ' + tmp.name)
    try:
        os.write(fd, raw)
        os.fsync(fd)
    finally:
        os.close(fd)
    os.replace(tmp, path)


def registry_digest(entries):
    return hashlib.sha256(json.dumps(entries, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()


def validate_registry(reg):
    """Shape, names and the owner attestation bound to exactly these entries (registry_sha256)."""
    need(isinstance(reg, dict) and isinstance(reg.get('entries'), dict), 'REGISTRY_INVALID')
    for name, row in reg['entries'].items():
        plain_name(name, 'REGISTRY_INVALID name')
        need(isinstance(row, dict) and row.get('class') in CLASSES, 'REGISTRY_INVALID class ' + name)
        if row['class'] == 'LEGACY_PENDING_RETIREMENT' and row.get('lock') is not None:
            plain_name(row['lock'], 'REGISTRY_INVALID lock')
    need(isinstance(reg.get('attestation'), str) and reg['attestation'], 'ENTRY_SET_NOT_CLOSED')
    att_path = P(reg['attestation'])
    try:
        att = json.loads(regular_inside(att_path.parent, att_path, 'ATTESTATION_UNREADABLE').read_bytes())
    except (OSError, ValueError):
        raise Refused('ATTESTATION_UNREADABLE')
    need(isinstance(att, dict) and att.get('entry_set_closed') is True, 'ENTRY_SET_NOT_CLOSED')
    need(att.get('registry_sha256') == registry_digest(reg['entries']), 'ATTESTATION_MISMATCH')


def sha256(path):
    return hashlib.sha256(fixture_only(path).read_bytes()).hexdigest()


def load_registry(path):
    """Registry file -> dict. The file itself must be inside a fixture."""
    try:
        reg = json.loads(fixture_only(path).read_bytes())
    except (OSError, ValueError):
        raise Refused('REGISTRY_UNREADABLE')
    need(isinstance(reg, dict) and isinstance(reg.get('entries'), dict), 'REGISTRY_INVALID')
    return reg


def read_status(base, path, code):
    try:
        status = json.loads(regular_inside(base, path, code).read_bytes())['status']
    except (OSError, ValueError, KeyError, TypeError):
        raise Refused(code)
    return status


# ---------------------------------------------------------------- global lock

def _take(path, busy_code):
    """Open an existing regular single-link file read-only (no create, no write) and flock it LOCK_EX|LOCK_NB."""
    try:
        st = os.lstat(path)
    except FileNotFoundError:
        raise Refused('LOCK_UNAVAILABLE missing ' + path.name)
    need(stat.S_ISREG(st.st_mode), 'LOCK_UNAVAILABLE type ' + path.name)
    need(st.st_nlink == 1, 'LOCK_UNAVAILABLE nlink ' + path.name)
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    except OSError as e:
        raise Refused('LOCK_UNAVAILABLE ' + type(e).__name__ + ' ' + path.name)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        os.close(fd)
        raise Refused(busy_code)
    if os.fstat(fd).st_ino != st.st_ino:
        os.close(fd)
        raise Refused('LOCK_REPLACED ' + path.name)
    return fd


def _still_held(path, fd, ino):
    """Prove this process still holds the flock on the inode the path names: our fd is open on that inode, and a
    second open file description on the same path cannot take the lock (flock locks belong to open descriptions)."""
    if fd is None:
        raise Refused('LOCK_NOT_HELD closed ' + path.name)
    try:
        need(os.fstat(fd).st_ino == ino, 'LOCK_NOT_HELD fd ' + path.name)
    except OSError:
        raise Refused('LOCK_NOT_HELD fd ' + path.name)
    try:
        st = os.lstat(path)
    except FileNotFoundError:
        raise Refused('LOCK_REPLACED missing ' + path.name)
    need(stat.S_ISREG(st.st_mode) and st.st_ino == ino and st.st_nlink == 1, 'LOCK_REPLACED ' + path.name)
    probe = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        need(os.fstat(probe).st_ino == ino, 'LOCK_REPLACED ' + path.name)
        try:
            fcntl.flock(probe, fcntl.LOCK_EX | fcntl.LOCK_NB)
            free = True
        except BlockingIOError:
            free = False
    finally:
        os.close(probe)
    need(not free, 'LOCK_NOT_HELD free ' + path.name)
    # Someone holds it. Re-asserting LOCK_EX on our own description succeeds only if that someone is us: an exclusive
    # flock held through another description (another process, or a stale fd of ours) makes it fail.
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise Refused('LOCK_NOT_HELD other ' + path.name)


class GlobalDeployLock:
    """Candidate contract (section 3.2 of the design):
    - the caller must be a registered RETAINED_GLOBAL_LOCK entry of a registry whose entry set is attested closed;
    - the lock file is provisioned once; entries never create, write, truncate, chmod or unlink it (O_RDONLY, no O_CREAT);
    - flock(LOCK_EX|LOCK_NB): busy means refuse, never wait-and-proceed silently;
    - after acquiring and before every write: the path still names the held inode AND the lock is really held;
    - before reading any state: registry covers every name in backups, no in-flight host operation record, every
      retained entry that ever started has a terminal state (a directory without state counts as started);
    - begin() writes the operation record before any work write; finish() writes its terminal status as the last write.
    """

    def __init__(self, backups, registry, owner, controller=None, allow_legacy=False):
        self.backups = fixture_only(backups)
        self.path = self.backups / LOCK_NAME
        self.registry = registry
        self.owner = owner
        self.controller = controller  # the caller's own executable; its SHA must match the registered identity
        self.allow_legacy = allow_legacy  # only a Fence, which also holds every legacy lock, may run beside them
        self.fd = None
        self.ino = None
        self.begun = False

    def __enter__(self):
        validate_registry(self.registry)
        row = self.registry['entries'].get(self.owner)
        need(isinstance(row, dict) and row.get('class') == 'RETAINED_GLOBAL_LOCK', 'CALLER_NOT_RETAINED ' + str(self.owner))
        want = row.get('controller_sha256')
        need(isinstance(want, str) and HEX64.match(want) is not None, 'CALLER_IDENTITY_MISSING ' + self.owner)
        need(self.controller is not None, 'CALLER_IDENTITY_MISSING ' + self.owner)
        try:
            got = sha256(self.controller)
        except OSError:
            raise Refused('CALLER_IDENTITY_UNREADABLE ' + self.owner)
        need(got == want, 'CALLER_IDENTITY_MISMATCH ' + self.owner)
        self.fd = _take(self.path, 'LOCK_BUSY')
        self.ino = os.fstat(self.fd).st_ino
        try:
            self.check()
            self.preconditions()
        except BaseException:
            self.close()
            raise
        return self

    def check(self):
        _still_held(self.path, self.fd, self.ino)

    def preconditions(self):
        legacy_locks = {r['lock'] for r in self.registry['entries'].values()
                        if isinstance(r, dict) and r.get('class') == 'LEGACY_PENDING_RETIREMENT' and r.get('lock')}
        known = set(self.registry['entries']) | legacy_locks | {LOCK_NAME, FIXTURE_MARKER, OPERATION}
        unknown = sorted(n for n in os.listdir(self.backups) if n not in known)
        need(not unknown, 'UNKNOWN_ENTRY ' + ' '.join(unknown))
        op = self.backups / OPERATION
        if os.path.lexists(op):
            status = read_status(self.backups, op, 'OPERATION_RECORD_UNREADABLE')
            need(status in TERMINAL, 'PRIOR_OPERATION_INCOMPLETE operation ' + str(status))
        for name, row in sorted(self.registry['entries'].items()):
            p = self.backups / plain_name(name, 'REGISTRY_INVALID name')
            cls = row.get('class')
            if cls == 'RETIRED':
                need(not os.path.lexists(p), 'RETIRED_ENTRY_PRESENT ' + name)
                continue
            if cls == 'LEGACY_PENDING_RETIREMENT':
                # A legacy entry ignores the global lock. Present = it may start any time, so only a Fence may proceed.
                need(self.allow_legacy or not os.path.lexists(p), 'LEGACY_ENTRY_PRESENT ' + name)
                continue
            if cls == 'KEPT_ARTIFACT':  # e.g. a retired attempt's lock left in place: never opened or changed
                need(not os.path.lexists(p) or stat.S_ISREG(os.lstat(p).st_mode), 'KEPT_ARTIFACT_TYPE ' + name)
                continue
            need(cls == 'RETAINED_GLOBAL_LOCK', 'UNCLASSIFIED_ENTRY ' + name)
            if not os.path.lexists(p):
                continue  # never started: no directory was ever created
            need(stat.S_ISDIR(os.lstat(p).st_mode), 'ENTRY_TYPE ' + name)
            state = inside(self.backups, p) / 'state.json'
            need(os.path.lexists(state), 'STATE_MISSING ' + name)
            status = read_status(self.backups, state, 'STATE_UNREADABLE ' + name)
            need(status in TERMINAL, 'PRIOR_OPERATION_INCOMPLETE ' + name + ' ' + str(status))

    def begin(self):
        """First write of the holder: record the operation before any work write."""
        guarded_write(self, self.backups / OPERATION, json.dumps({'owner': self.owner, 'status': 'STARTED'}).encode())
        self.begun = True

    def finish(self, status='DONE'):
        need(self.begun and status in TERMINAL, 'FINISH_INVALID')
        guarded_write(self, self.backups / OPERATION, json.dumps({'owner': self.owner, 'status': status}).encode(),
                      record=True)

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
        self.fd = None

    def __exit__(self, *exc):
        self.close()


def guarded_write(lock, path, raw, record=False):
    """Every write: lock really held by us, operation already recorded (except the record itself), target and its temp
    file resolve inside the backups directory, temp created O_EXCL|O_NOFOLLOW."""
    lock.check()
    p = inside(lock.backups, P(path).parent) / P(path).name
    need(p.name == OPERATION or NAME_RE.match(p.name) is not None, 'PATH_NAME ' + p.name)
    need(record or lock.begun or p == lock.backups / OPERATION, 'OPERATION_NOT_RECORDED')
    write_new(p, raw)


def guarded_mkdir(lock, path):
    lock.check()
    need(lock.begun, 'OPERATION_NOT_RECORDED')
    p = inside(lock.backups, P(path).parent) / plain_name(P(path).name, 'PATH_NAME')
    p.mkdir(exist_ok=True)
    inside(lock.backups, p)


def guarded_aux(lock, path, raw, append=False):
    """Harness writes (event log, ready file) of a lock holder: same lock and operation-record guard, fixture-bounded,
    never through a symlink."""
    lock.check()
    need(lock.begun, 'OPERATION_NOT_RECORDED')
    harness_write(path, raw, append)


def harness_write(path, raw, append=False):
    """Fixture-bounded harness write that never follows a final symlink (append for logs, O_EXCL otherwise)."""
    p = fixture_only(P(path).parent) / P(path).name
    flags = os.O_WRONLY | os.O_NOFOLLOW | os.O_CREAT | (os.O_APPEND if append else os.O_EXCL)
    try:
        fd = os.open(p, flags, 0o600)
    except OSError as e:
        raise Refused('HARNESS_PATH ' + type(e).__name__ + ' ' + p.name)
    try:
        os.write(fd, raw)
    finally:
        os.close(fd)


def legacy_attempt_lock(backups, attempt):
    """The current command.lock family (v3/v5/v9 and #196): one lock per attempt name, created on open('a').
    Kept here only to show that two different attempts never exclude each other."""
    f = (fixture_only(backups) / (plain_name(attempt, 'PATH_NAME') + '.command.lock')).open('a')
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        f.close()
        raise Refused('ATTEMPT_LOCK_BUSY ' + attempt)
    return f


# ---------------------------------------------------------------- fence for archive / switch-over / rollback

class Fence:
    """Held across every archive, switch-over and rollback step (design section 6). It holds the global lock AND the
    lock of every LEGACY_PENDING_RETIREMENT entry whose lock contract is known (opened read-only, never created or
    written), so neither a new entry nor a legacy entry that honours its own lock can start, and a legacy holder that is
    still running makes the fence refuse. A legacy entry without a known lock cannot be fenced by locks: it needs owner
    evidence that new starts are blocked (start_control) and that none of its work is in flight (in_flight_exited);
    without both the fence refuses before anything moves."""

    def __init__(self, backups, registry, owner, controller, evidence):
        self.lock = GlobalDeployLock(backups, registry, owner, controller, allow_legacy=True)
        self.registry = registry
        self.evidence = evidence
        self.fds = {}

    def __enter__(self):
        validate_registry(self.registry)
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
                    p = self.lock.backups / plain_name(row['lock'], 'REGISTRY_INVALID lock')
                    need(inside(self.lock.backups, p).parent == self.lock.backups, 'PATH_ESCAPES ' + row['lock'])
                    fd = _take(p, 'LEGACY_LOCK_BUSY ' + row['lock'])  # lstat: a symlink is refused, never followed
                    self.fds[p] = (fd, os.fstat(fd).st_ino)
            self.check()
        except BaseException:
            self.close()
            raise
        return self

    def check(self):
        self.lock.check()
        for p, (fd, ino) in self.fds.items():
            _still_held(p, fd, ino)

    def close(self):
        for fd, _ in self.fds.values():
            os.close(fd)
        self.fds = {}
        self.lock.close()

    def __exit__(self, *exc):
        self.close()


def _fail_closed(fence, findings):
    """Rollback could not prove the original state: leave a NON-terminal record so every later holder refuses."""
    fence.check()
    guarded_write(fence.lock, fence.lock.backups / OPERATION,
                  json.dumps({'owner': fence.lock.owner, 'status': 'ROLLBACK_FAILED', 'findings': findings}).encode(),
                  record=True)
    return 'ROLLBACK_FAILED', findings


def retire_under_fence(fence, record, container, copy_roots, restore_dir, fault=None):
    """Move one entry into the retirement container inside a held fence, verify, and roll back (rename back) under the
    same fence when verification fails or raises. ROLLED_BACK (terminal) is written only when the restored tree equals
    the pre-move manifest; otherwise ROLLBACK_FAILED (non-terminal) blocks every later holder.
    `fault` is a fixture-only hook dict for tests ('verify', 'after_rollback')."""
    fault = fault or {}
    src = fixture_only(P(record['original']).parent) / P(record['original']).name
    dst = fixture_only(container) / src.name
    fence.check()
    need(diff(record['manifest'], manifest(src)) == [], 'PRE_MOVE_MANIFEST_DRIFT')
    fence.lock.begin()
    fence.check()
    os.rename(src, dst)
    try:
        fence.check()
        ok, findings = (fault.get('verify') or verify_retirement)(record, dst, copy_roots=copy_roots,
                                                                  restore_dir=restore_dir)
    except Exception as e:
        ok, findings = False, ['VERIFY_ERROR ' + (e.args[0] if isinstance(e, Refused) else type(e).__name__)]
    if ok:
        fence.check()
        fence.lock.finish('DONE')
        return 'RETIRED', findings
    try:
        fence.check()
        os.rename(dst, src)
        if fault.get('after_rollback'):
            fault['after_rollback'](src)
        fence.check()
        back = diff(record['manifest'], manifest(src))
    except Exception as e:
        return _fail_closed(fence, findings + ['ROLLBACK_ERROR ' + (e.args[0] if isinstance(e, Refused) else type(e).__name__)])
    if back:
        return _fail_closed(fence, findings + ['ROLLBACK_' + x for x in back])
    fence.lock.finish('ROLLED_BACK')
    return 'ROLLED_BACK', findings


def switch_under_fence(fence, target, new_raw, old_sha, fault=None):
    """Switch-over of one retained entry's executable (design step 4) inside a held fence: check the current bytes,
    record the operation, replace, verify; on any failure restore the old bytes under the same fence and write
    ROLLED_BACK only when the old SHA is back, else ROLLBACK_FAILED (non-terminal)."""
    fault = fault or {}
    t = fixture_only(P(target).parent) / P(target).name
    fence.check()
    need(stat.S_ISREG(os.lstat(t).st_mode), 'SWITCH_TARGET_TYPE')
    old_raw = t.read_bytes()
    need(hashlib.sha256(old_raw).hexdigest() == old_sha, 'PRE_SWITCH_DRIFT')
    fence.lock.begin()
    findings = []
    try:
        fence.check()
        write_new(t, new_raw)
        fence.check()
        ok = (fault.get('verify') or (lambda: sha256(t) == hashlib.sha256(new_raw).hexdigest()))()
        if not ok:
            findings.append('SWITCH_VERIFY_FAILED')
    except Exception as e:
        ok = False
        findings.append('SWITCH_ERROR ' + (e.args[0] if isinstance(e, Refused) else type(e).__name__))
    if ok:
        fence.check()
        fence.lock.finish('DONE')
        return 'SWITCHED', findings
    try:
        fence.check()
        write_new(t, old_raw)
        if fault.get('after_rollback'):
            fault['after_rollback'](t)
        fence.check()
        restored = sha256(t) == old_sha
    except Exception as e:
        return _fail_closed(fence, findings + ['ROLLBACK_ERROR ' + (e.args[0] if isinstance(e, Refused) else type(e).__name__)])
    if not restored:
        return _fail_closed(fence, findings + ['ROLLBACK_SHA_MISMATCH'])
    fence.lock.finish('ROLLED_BACK')
    return 'ROLLED_BACK', findings


# ---------------------------------------------------------------- retirement evidence

def manifest(root):
    """Path, type, mode, uid, gid, size and SHA256 (files) / target (symlinks) for a tree, no symlink following."""
    root = fixture_only(root)
    rows = {}
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        for name in sorted(dirnames + filenames):
            p = P(dirpath) / name
            st = os.lstat(p)
            row = {'mode': stat.S_IMODE(st.st_mode), 'uid': st.st_uid, 'gid': st.st_gid}
            if stat.S_ISLNK(st.st_mode):
                row.update(type='symlink', target=os.readlink(p))
            elif stat.S_ISDIR(st.st_mode):
                row.update(type='dir')
            elif stat.S_ISREG(st.st_mode):
                row.update(type='file', size=st.st_size, sha256=hashlib.sha256(p.read_bytes()).hexdigest())
            else:
                row.update(type='other')
            rows[p.relative_to(root).as_posix()] = row
    st = os.lstat(root)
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


def verify_retirement(record, archive, copy_roots=None, restore_dir=None):
    """record = {'original': path, 'manifest': manifest(original) taken BEFORE the move, 'controllers': [sha256...],
    'container_uid': owner allowed to traverse the retired container (production: root; the operator must not)}.
    copy_roots = the owner-attested inventory of every place a copy may live; restore_dir = an empty fixture dir.
    Omitting either is a finding (unverified), never a pass. A known copy is reported whatever its mode, because
    `python3 controller.py` runs it without an execute bit. Returns (ok, findings)."""
    findings = []
    original = fixture_only(P(record['original']).parent) / P(record['original']).name
    archive = fixture_only(archive)
    if os.path.lexists(original):
        findings.append('ORIGINAL_STILL_PRESENT ' + str(original))
    # The archive keeps the entry's own modes (faithful restore), so the container must be what stops execution: a
    # moved legacy controller would otherwise start a fresh attempt from its hard-coded deploy-backups path.
    box = os.lstat(archive.parent)
    if stat.S_IMODE(box.st_mode) & 0o077 or box.st_uid != record['container_uid']:
        findings.append('CONTAINER_ACCESSIBLE mode=%o uid=%d' % (stat.S_IMODE(box.st_mode), box.st_uid))
    findings += ['ARCHIVE_' + x for x in diff(record['manifest'], manifest(archive))]
    # Controller identity comes from the pre-move manifest itself (controller_paths), and must equal the declared SHAs.
    wanted = set(record.get('controllers') or ())
    paths = record.get('controller_paths') or ()
    from_manifest = {record['manifest'].get(x, {}).get('sha256') for x in paths}
    if not wanted or not paths:
        findings.append('CONTROLLER_IDENTITY_MISSING')
    elif None in from_manifest or from_manifest != wanted:
        findings.append('CONTROLLER_IDENTITY_MISMATCH')
    if not copy_roots:
        findings.append('COPY_INVENTORY_MISSING')
    scanned = 0
    for top in copy_roots or ():
        top = fixture_only(top)
        if top == archive or archive in top.parents:
            findings.append('COPY_ROOT_IS_ARCHIVE ' + str(top))  # scanning the archive itself proves nothing
            continue
        if not top.is_dir():
            findings.append('COPY_ROOT_UNREADABLE ' + str(top))
            continue
        errors = []
        for dirpath, dirnames, filenames in os.walk(top, followlinks=False, onerror=errors.append):
            if P(dirpath).resolve() == archive or archive in P(dirpath).resolve().parents:
                dirnames[:] = []
                continue
            for name in filenames:
                p = P(dirpath) / name
                try:
                    st = os.lstat(p)
                    if stat.S_ISREG(st.st_mode) and hashlib.sha256(p.read_bytes()).hexdigest() in wanted:
                        findings.append('KNOWN_COPY_REMAINS ' + str(p))
                except OSError:
                    findings.append('COPY_SCAN_UNREADABLE ' + str(p))
        findings += ['COPY_SCAN_UNREADABLE ' + str(getattr(e, 'filename', e)) for e in errors]
        scanned += 1
    if copy_roots and not scanned:
        findings.append('COPY_INVENTORY_NOT_SCANNED')
    if restore_dir is None:
        findings.append('RESTORE_NOT_VERIFIED')
    else:
        r = fixture_only(restore_dir)
        need(r.is_dir() and not any(r.iterdir()), 'RESTORE_DIR_NOT_EMPTY')
        try:
            shutil.copytree(archive, r / 'restored', symlinks=True, copy_function=shutil.copy2)
            os.chmod(r / 'restored', record['manifest']['.']['mode'])
            findings += ['RESTORE_' + x for x in diff(record['manifest'], manifest(r / 'restored'))]
        except OSError as e:
            findings.append('RESTORE_FAILED ' + type(e).__name__)
    return (not findings, findings)


# ---------------------------------------------------------------- evidence classifier

NON_EVIDENCE = ('schedule_refs', 'process_snapshot', 'file_owner')


def classify_entry(row):
    """row fields (None = not evidenced): decision 'retain'|'retire', readable, lock_contract, global_lock_verified,
    operator_authority ('known'|'revoked'|None), executable_paths_remaining, retirement_verified,
    current_service_dependency, status, start_control, in_flight_exited. schedule_refs / process_snapshot / file_owner
    are recorded but never clear anything: no timer reference is not retirement, one empty process snapshot is not
    exclusion, file owner is not operator authority."""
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


def classify(inventory):
    """inventory = {'entry_set_closed_source': str|None, 'entries': {name: row}} -> verdict dict."""
    blockers = {}
    if not inventory.get('entry_set_closed_source'):
        blockers['*'] = ['ENTRY_SET_NOT_CLOSED']
    for name, row in sorted(inventory['entries'].items()):
        r = classify_entry(row)
        if r:
            blockers[name] = r
    retained = [n for n, x in inventory['entries'].items() if x.get('decision') == 'retain']
    return {'verdict': 'NO-GO' if blockers else 'GO-CANDIDATE', 'retained': sorted(retained), 'blockers': blockers}


# ---------------------------------------------------------------- fixture job (used by the tests as a subprocess)

def job(a):
    # Every path is checked before the first read or write of any of them.
    log = fixture_only(P(a.log).parent) / P(a.log).name
    registry_path = fixture_only(a.registry)
    backups = fixture_only(a.backups)
    controller = fixture_only(a.controller) if a.controller else None
    ready = fixture_only(P(a.ready).parent) / P(a.ready).name if a.ready else None
    name = plain_name(a.name, 'PATH_NAME')
    event = lambda e: (json.dumps({'job': name, 'event': e, 't': time.monotonic_ns()}) + '\n').encode()
    if a.mode == 'legacy':
        # Model of the legacy defect: its own per-attempt lock only, unguarded writes (still fixture/backups bounded).
        holder = legacy_attempt_lock(backups, name)
        try:
            entry = inside(backups, backups / name)
            entry.mkdir(exist_ok=True)
            harness_write(log, event('first_write'), append=True)
            write_new(entry / 'state.json', b'{"status":"INSTALLING"}')
            if ready:
                harness_write(ready, b'held')
            time.sleep(a.hold)
            write_new(entry / 'state.json', b'{"status":"DONE"}')
            harness_write(log, event('last_write'), append=True)
        finally:
            holder.close()
        return
    lock = GlobalDeployLock(backups, load_registry(registry_path), name, controller).__enter__()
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
        lock.finish('DONE')  # last write: terminal operation record, then release
    finally:
        lock.close()


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument('action', choices=['job'])
    for k in ('backups', 'registry', 'name', 'log'):
        p.add_argument('--' + k, required=True)
    p.add_argument('--controller')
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
