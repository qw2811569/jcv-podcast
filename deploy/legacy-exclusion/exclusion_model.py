#!/usr/bin/env python3
"""JP-106 reference model for legacy deploy-entry exclusion. FIXTURE ONLY, NOT A DEPLOY TOOL.

It encodes the candidate contracts from docs/reviews/jp106-legacy-controller-exclusion.md so they can be checked
offline against isolated fixtures:
  * GlobalDeployLock   - one host-wide deploy lock every retained write entry must take before its first write.
  * verify_retirement  - checks that a retired entry was preserved (archive == pre-move manifest), cannot be run from its
                         original path or a known copy, and restores to the same manifest.
  * classify           - turns an evidence inventory into GO / NO-GO with the exact missing items.
Every function that touches a directory refuses unless that directory (or its parent chain) carries FIXTURE_MARKER,
so this module cannot be pointed at a production deploy-backups tree. Nothing here reads credentials.
"""
import sys
sys.dont_write_bytecode = True
import argparse, fcntl, hashlib, json, os, pathlib, stat, time

P = pathlib.Path
FIXTURE_MARKER = '.jp106-fixture'
LOCK_NAME = '.jcv-deploy-global.lock'
# States after which nothing of the entry is still in flight. DRAINED / ROLLBACK_FAILED / INSTALLING etc. are not:
# an entry in such a state may still continue (install, restore) and must not be treated as finished.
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
    return hashlib.sha256(P(path).read_bytes()).hexdigest()


# ---------------------------------------------------------------- global lock

class GlobalDeployLock:
    """Candidate contract (section 3 of the design):
    - the lock file is provisioned once; entries never create, write, truncate, chmod or unlink it (O_RDONLY, no O_CREAT);
    - flock(LOCK_EX|LOCK_NB): busy means refuse, never wait-and-proceed silently;
    - after acquiring, the path must still name the held inode (single regular file, nlink 1);
    - before reading any state, the registry must cover every entry in the backups directory (unknown entry = refuse) and
      every retained entry's state must be terminal (an interrupted holder leaves a non-terminal state = refuse);
    - check() is called before every write and the lock is released only after the last write (context exit).
    """

    def __init__(self, backups, registry, owner):
        self.backups = fixture_only(backups)
        self.path = self.backups / LOCK_NAME
        self.registry = registry
        self.owner = owner
        self.fd = None
        self.ino = None

    def __enter__(self):
        try:
            st = os.lstat(self.path)
        except FileNotFoundError:
            raise Refused('LOCK_UNAVAILABLE missing')
        need(stat.S_ISREG(st.st_mode), 'LOCK_UNAVAILABLE type')
        need(st.st_nlink == 1, 'LOCK_UNAVAILABLE nlink')
        try:
            fd = os.open(self.path, os.O_RDONLY | os.O_NOFOLLOW)
        except OSError as e:
            raise Refused('LOCK_UNAVAILABLE ' + type(e).__name__)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            os.close(fd)
            raise Refused('LOCK_BUSY')
        self.fd, self.ino = fd, os.fstat(fd).st_ino
        try:
            need(self.ino == st.st_ino, 'LOCK_REPLACED')
            self.check()
            self.preconditions()
        except BaseException:
            self.close()
            raise
        return self

    def check(self):
        try:
            st = os.lstat(self.path)
        except FileNotFoundError:
            raise Refused('LOCK_REPLACED missing')
        need(stat.S_ISREG(st.st_mode) and st.st_ino == self.ino and st.st_nlink == 1, 'LOCK_REPLACED')

    def preconditions(self):
        known = set(self.registry['entries']) | {LOCK_NAME, FIXTURE_MARKER}
        unknown = sorted(n for n in os.listdir(self.backups) if n not in known)
        need(not unknown, 'UNKNOWN_ENTRY ' + ' '.join(unknown))
        for name, row in sorted(self.registry['entries'].items()):
            if row['class'] == 'RETIRED':
                need(not os.path.lexists(self.backups / name), 'RETIRED_ENTRY_PRESENT ' + name)
                continue
            if row['class'] == 'KEPT_ARTIFACT':  # e.g. a retired attempt's lock left in place: never opened or changed
                p = self.backups / name
                need(not os.path.lexists(p) or stat.S_ISREG(os.lstat(p).st_mode), 'KEPT_ARTIFACT_TYPE ' + name)
                continue
            need(row['class'] == 'RETAINED_GLOBAL_LOCK', 'UNCLASSIFIED_ENTRY ' + name)
            state = self.backups / name / 'state.json'
            if not state.exists() and not state.is_symlink():
                continue  # never started
            try:
                status = json.loads(state.read_bytes())['status']
            except (OSError, ValueError, KeyError, TypeError):
                raise Refused('STATE_UNREADABLE ' + name)
            need(status in TERMINAL, 'PRIOR_OPERATION_INCOMPLETE ' + name + ' ' + str(status))

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
        self.fd = None

    def __exit__(self, *exc):
        self.close()


def guarded_write(lock, path, raw):
    lock.check()
    p = fixture_only(path)
    tmp = p.with_name('.' + p.name + '.tmp')
    tmp.write_bytes(raw)
    os.replace(tmp, p)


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


# ---------------------------------------------------------------- retirement evidence

def manifest(root):
    """Path, type, mode, uid, gid, size and SHA256 (files) / target (symlinks) for a tree, no symlink following."""
    root = P(root)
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
                row.update(type='file', size=st.st_size, sha256=sha256(p))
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


def verify_retirement(record, archive, copy_roots=(), restore_dir=None):
    """record = {'original': path, 'manifest': manifest(original) taken BEFORE the move, 'controllers': [sha256...],
    'container_uid': owner allowed to traverse the retired container (production: root; the operator must not)}.
    Returns (ok, findings). Read-only except restore_dir, which must be an empty fixture directory."""
    findings = []
    original = P(record['original'])
    fixture_only(archive)
    if os.path.lexists(original):
        findings.append('ORIGINAL_STILL_PRESENT ' + str(original))
    # The archive keeps the entry's own modes (faithful restore), so the container must be what stops execution: a
    # moved legacy controller would otherwise start a fresh attempt from its hard-coded deploy-backups path.
    box = os.lstat(P(archive).parent)
    if stat.S_IMODE(box.st_mode) & 0o077 or box.st_uid != record['container_uid']:
        findings.append('CONTAINER_ACCESSIBLE mode=%o uid=%d' % (stat.S_IMODE(box.st_mode), box.st_uid))
    findings += ['ARCHIVE_' + x for x in diff(record['manifest'], manifest(archive))]
    wanted = set(record.get('controllers', ()))
    for top in copy_roots:
        for dirpath, _, filenames in os.walk(fixture_only(top), followlinks=False):
            for name in filenames:
                p = P(dirpath) / name
                st = os.lstat(p)
                if stat.S_ISREG(st.st_mode) and st.st_mode & 0o111 and sha256(p) in wanted:
                    findings.append('EXECUTABLE_COPY_REMAINS ' + str(p))
    if restore_dir is not None:
        r = fixture_only(restore_dir)
        need(not any(r.iterdir()), 'RESTORE_DIR_NOT_EMPTY')
        import shutil
        shutil.copytree(archive, r / 'restored', symlinks=True, copy_function=shutil.copy2)
        os.chmod(r / 'restored', record['manifest']['.']['mode'])
        findings += ['RESTORE_' + x for x in diff(record['manifest'], manifest(r / 'restored'))]
    return (not findings, findings)


# ---------------------------------------------------------------- evidence classifier

NON_EVIDENCE = ('schedule_refs', 'process_snapshot', 'file_owner')


def classify_entry(row):
    """row fields (None = not evidenced): decision 'retain'|'retire', readable, lock_contract, global_lock_verified,
    operator_authority ('known'|'revoked'|None), executable_paths_remaining, retirement_verified,
    current_service_dependency, status. schedule_refs / process_snapshot / file_owner are recorded but never clear
    anything: no timer reference is not retirement, one empty process snapshot is not exclusion, file owner is not
    operator authority."""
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
    log = fixture_only(a.log)
    def mark(event):
        with open(log, 'a') as f:
            f.write(json.dumps({'job': a.name, 'event': event, 't': time.monotonic_ns()}) + '\n')
    registry = json.loads(P(a.registry).read_bytes())
    if a.mode == 'legacy':
        holder = legacy_attempt_lock(a.backups, a.name)
        lock = None
    else:
        lock = holder = GlobalDeployLock(a.backups, registry, a.name).__enter__()
    try:
        if lock:
            lock.check()
        state = fixture_only(a.backups) / a.name / 'state.json'
        state.parent.mkdir(exist_ok=True)
        mark('first_write')
        write = (lambda p, raw: guarded_write(lock, p, raw)) if lock else (lambda p, raw: p.write_bytes(raw))
        write(state, b'{"status":"INSTALLING"}')
        if a.ready:
            P(a.ready).write_text('held')
        time.sleep(a.hold)
        if a.crash:
            os.kill(os.getpid(), 9)
        write(state, b'{"status":"DONE"}')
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
    p.add_argument('--crash', action='store_true')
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
