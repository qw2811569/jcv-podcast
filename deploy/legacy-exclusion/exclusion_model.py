#!/usr/bin/env python3
"""JP-106 reference model for legacy deploy-entry exclusion. FIXTURE ONLY, NOT A DEPLOY TOOL.

It encodes the candidate contracts from docs/reviews/jp106-legacy-controller-exclusion.md so they can be checked
offline against isolated fixtures:
  * GlobalDeployLock   - one host-wide deploy lock every retained write entry must take before its first write.
  * Fence              - global lock plus every known legacy lock, held across archive, switch-over and rollback.
  * verify_retirement  - preservation, copy inventory and restore evidence for one retired entry; missing evidence
                         is a finding, never a pass.
  * classify           - turns an evidence inventory into GO / NO-GO with the exact missing items.
Every path the model reads or writes (backups, registry, logs, ready files, archives, copy roots, restore dirs, legacy
locks, manifests) goes through fixture_only(): it refuses unless the path or one of its parents carries FIXTURE_MARKER,
so this module cannot be pointed at a production tree. Nothing here reads credentials.
"""
import sys
sys.dont_write_bytecode = True
import argparse, fcntl, hashlib, json, os, pathlib, shutil, stat, time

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


def read_status(path, code):
    try:
        status = json.loads(path.read_bytes())['status']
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
        except BlockingIOError:
            return  # held, and our fd is the only one of this process on it
        raise Refused('LOCK_NOT_HELD free ' + path.name)
    finally:
        os.close(probe)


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

    def __init__(self, backups, registry, owner, allow_legacy=False):
        self.backups = fixture_only(backups)
        self.path = self.backups / LOCK_NAME
        self.registry = registry
        self.owner = owner
        self.allow_legacy = allow_legacy  # only a Fence, which also holds every legacy lock, may run beside them
        self.fd = None
        self.ino = None
        self.begun = False

    def __enter__(self):
        need(isinstance(self.registry, dict) and isinstance(self.registry.get('entries'), dict), 'REGISTRY_INVALID')
        need(bool(self.registry.get('entry_set_closed_source')), 'ENTRY_SET_NOT_CLOSED')
        row = self.registry['entries'].get(self.owner)
        need(isinstance(row, dict) and row.get('class') == 'RETAINED_GLOBAL_LOCK', 'CALLER_NOT_RETAINED ' + str(self.owner))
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
            need(op.is_file() and not op.is_symlink(), 'OPERATION_RECORD_TYPE')
            status = read_status(op, 'OPERATION_RECORD_UNREADABLE')
            need(status in TERMINAL, 'PRIOR_OPERATION_INCOMPLETE operation ' + str(status))
        for name, row in sorted(self.registry['entries'].items()):
            p = self.backups / name
            cls = row.get('class') if isinstance(row, dict) else None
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
            need(p.is_dir() and not p.is_symlink(), 'ENTRY_TYPE ' + name)
            state = p / 'state.json'
            need(os.path.lexists(state), 'STATE_MISSING ' + name)
            status = read_status(state, 'STATE_UNREADABLE ' + name)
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
    """Every write: lock really held, operation already recorded (except the record itself), path inside a fixture."""
    lock.check()
    p = fixture_only(path)
    need(record or lock.begun or p == lock.backups / OPERATION, 'OPERATION_NOT_RECORDED')
    tmp = p.with_name('.' + p.name + '.tmp')
    tmp.write_bytes(raw)
    os.replace(tmp, p)


def guarded_mkdir(lock, path):
    lock.check()
    need(lock.begun, 'OPERATION_NOT_RECORDED')
    fixture_only(path).mkdir(exist_ok=True)


def legacy_attempt_lock(backups, attempt):
    """The current command.lock family (v3/v5/v9 and #196): one lock per attempt name, created on open('a').
    Kept here only to show that two different attempts never exclude each other."""
    f = (fixture_only(backups) / (attempt + '.command.lock')).open('a')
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

    def __init__(self, backups, registry, owner, evidence):
        self.lock = GlobalDeployLock(backups, registry, owner, allow_legacy=True)
        self.registry = registry
        self.evidence = evidence
        self.fds = {}

    def __enter__(self):
        legacy = {n: r for n, r in sorted(self.registry.get('entries', {}).items())
                  if isinstance(r, dict) and r.get('class') == 'LEGACY_PENDING_RETIREMENT'}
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
                    fd = _take(p, 'LEGACY_LOCK_BUSY ' + row['lock'])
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


def retire_under_fence(fence, record, container, copy_roots, restore_dir):
    """Move one entry into the retirement container inside a held fence, verify, and roll back (rename back) under the
    same fence when verification fails. Returns (status, findings); status RETIRED or ROLLED_BACK."""
    src = fixture_only(record['original'])
    dst = fixture_only(container) / src.name
    fence.check()
    need(diff(record['manifest'], manifest(src)) == [], 'PRE_MOVE_MANIFEST_DRIFT')
    fence.lock.begin()
    fence.check()
    os.rename(src, dst)
    fence.check()
    ok, findings = verify_retirement(record, dst, copy_roots=copy_roots, restore_dir=restore_dir)
    if ok:
        fence.lock.finish('DONE')
        return 'RETIRED', findings
    fence.check()
    os.rename(dst, src)
    fence.check()
    back = diff(record['manifest'], manifest(src))
    fence.lock.finish('ROLLED_BACK')
    return 'ROLLED_BACK', findings + ['ROLLBACK_' + x for x in back]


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
    wanted = set(record.get('controllers') or ())
    if not wanted:
        findings.append('CONTROLLER_IDENTITY_MISSING')
    if not copy_roots:
        findings.append('COPY_INVENTORY_MISSING')
    for top in copy_roots or ():
        top = fixture_only(top)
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
    log = fixture_only(a.log)
    registry_path = fixture_only(a.registry)
    backups = fixture_only(a.backups)
    ready = fixture_only(a.ready) if a.ready else None
    def mark(event):
        with open(log, 'a') as f:
            f.write(json.dumps({'job': a.name, 'event': event, 't': time.monotonic_ns()}) + '\n')
    if a.mode == 'legacy':
        holder = legacy_attempt_lock(backups, a.name)
        lock = None
    else:
        lock = holder = GlobalDeployLock(backups, load_registry(registry_path), a.name).__enter__()
    try:
        state = backups / a.name / 'state.json'
        if lock:
            lock.begin()  # first write: the host operation record
            if a.crash == 'started':
                os.kill(os.getpid(), 9)
            guarded_mkdir(lock, state.parent)
            write = lambda p, raw: guarded_write(lock, p, raw)
        else:
            state.parent.mkdir(exist_ok=True)
            write = lambda p, raw: p.write_bytes(raw)
        mark('first_write')
        write(state, b'{"status":"INSTALLING"}')
        if ready:
            ready.write_text('held')
        time.sleep(a.hold)
        if a.crash == 'installing':
            os.kill(os.getpid(), 9)
        write(state, b'{"status":"DONE"}')
        if lock:
            lock.finish('DONE')
        mark('last_write')
    finally:
        holder.close()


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
