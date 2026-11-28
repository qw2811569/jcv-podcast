#!/usr/bin/env python3
"""JP-107 startup fence for retired legacy deploy entries (candidate, NO-GO).

Originals stay where they are: no move, delete, rename, content or file-mode
change, no lock clearing, no state/journal edits, no timer change.  The only
change is the permission bits of a retired entry's own top directory, set to
0000 so that a non-root account can no longer open the entry's files (and so
can no longer start it).  The previous bits are journalled before the change
and restored by `rollback` of the same operation only.

Limits stated by design, not hidden (an entry is never reported "retired"):
* the fence controls non-root starts only (status FENCED_NONROOT,
  root_start_control NOT_PROVIDED).  An account with sudo can still start a
  fenced entry; under the JP-107 plan such an entry stays not retired until
  the owner approves a root-level control.
* root bypasses directory permissions.  Entries registered `requires_root`
  (root-owned directory / run by sudo) are not fenced and reported
  NOT_FENCED_REQUIRES_ROOT, i.e. not retired.
* entries that are recovery dependencies (`dependency_of`) are never fenced
  (the retained recovery entry must still read them) and reported
  NOT_FENCED_RECOVERY_DEPENDENCY, i.e. not retired.

`apply` and `rollback` write, so they refuse unless the common production lock
is held by the sealed deploy-staged.mjs ancestor (lockcheck).  `verify` is
read only.  Every command first requires the root-written trust anchor for the
registry's SHA-256 (lockcheck.verify_anchor; the caller supplies no digest) and
the registered identity of every file.

Order (plan section 2): `apply` first fences every fenceable entry of the batch
(new starts refused), then waits for in-flight work to end; a drain timeout
keeps all fences.  `rollback` first proves the whole journal is this registry's
batch and matches the pre-switch snapshot, then checks the registered world,
then lifts fences; any failure while lifting, and a failed final readback,
puts back every fence it lifted in that run (start control stays on) and ends
ROLLBACK_FAILED.
"""
import argparse
import hashlib
import json
import os
import stat
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lockcheck  # noqa: E402

SCHEMA = 'jp107-shared-deploy-lock-registry/v2'


class Refused(Exception):
    def __init__(self, code, **detail):
        super().__init__(code)
        self.code = code
        self.detail = detail


def need(ok, code, **detail):
    if not ok:
        raise Refused(code, **detail)


def octal(mode):
    return format(stat.S_IMODE(mode), '04o')


def load_registry(path):
    """Registry bytes and digest from one no-follow read; approved only by the
    root-written anchor for exactly that digest."""
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        data = b''
        while True:
            chunk = os.read(fd, 1 << 20)
            if not chunk:
                break
            data += chunk
    finally:
        os.close(fd)
    digest = hashlib.sha256(data).hexdigest()
    try:
        anchor = lockcheck.verify_anchor(registry_sha256=digest)
    except lockcheck.AnchorRefused as a:
        raise Refused(a.code, **a.detail)
    reg = json.loads(data)
    need(reg.get('schema') == SCHEMA, 'REGISTRY_SCHEMA')
    reg['_digest'] = digest
    reg['_anchor'] = anchor
    return reg


def check_path(spec):
    """No-follow identity of one registered path; any difference refuses."""
    p = spec['path']
    try:
        st = os.lstat(p)
    except FileNotFoundError:
        raise Refused('DEPENDENCY_MISSING', path=p)
    kind = 'symlink' if stat.S_ISLNK(st.st_mode) else 'dir' if stat.S_ISDIR(st.st_mode) else 'file' if stat.S_ISREG(st.st_mode) else 'other'
    want = spec.get('type', 'file')
    need(kind == want, 'DEPENDENCY_TYPE_MISMATCH', path=p, want=want, got=kind)
    if 'mode' in spec:
        need(octal(st.st_mode) == spec['mode'], 'DEPENDENCY_MODE_MISMATCH', path=p, want=spec['mode'], got=octal(st.st_mode))
    if 'uid' in spec:
        need(st.st_uid == spec['uid'], 'DEPENDENCY_OWNER_MISMATCH', path=p, want=spec['uid'], got=st.st_uid)
    if 'nlink' in spec:
        need(st.st_nlink == spec['nlink'], 'DEPENDENCY_NLINK_MISMATCH', path=p, want=spec['nlink'], got=st.st_nlink)
    if want == 'file' and 'sha256' in spec:
        fd = os.open(p, os.O_RDONLY | os.O_NOFOLLOW)
        try:
            fst = os.fstat(fd)
            need((fst.st_dev, fst.st_ino) == (st.st_dev, st.st_ino), 'DEPENDENCY_CHANGED_DURING_CHECK', path=p)
            h = hashlib.sha256()
            while True:
                chunk = os.read(fd, 1 << 20)
                if not chunk:
                    break
                h.update(chunk)
        finally:
            os.close(fd)
        need(h.hexdigest() == spec['sha256'], 'DEPENDENCY_SHA_MISMATCH', path=p, want=spec['sha256'], got=h.hexdigest())
    return {'path': p, 'type': kind, 'mode': octal(st.st_mode), 'uid': st.st_uid, 'ino': st.st_ino}


def batch_entries(reg, batch):
    for b in reg.get('retire_batches', []):
        if b.get('batch') == batch:
            return b['entries']
    raise Refused('BATCH_UNKNOWN', batch=batch)


def all_entries(reg):
    return [e for b in reg.get('retire_batches', []) for e in b['entries']]


def entry_files_unchanged(entry):
    """Files are checked while the directory still has its registered or
    fenced bits; a fenced directory is only readable by root, so non-root
    readback of fenced entries uses the identities recorded before fencing."""
    return [check_path(f) for f in entry.get('files', [])]


def inflight(dir_path):
    """Processes using an entry: argv naming it, cwd or an open fd inside it.
    Other accounts' cwd/fd are not readable without root; those processes are
    still checked by argv and counted as partially visible."""
    prefix = dir_path.rstrip('/') + '/'
    me = os.getpid()
    hits, partial = [], 0
    for name in os.listdir('/proc'):
        if not name.isdecimal() or int(name) == me:
            continue
        base = f'/proc/{name}'
        try:
            args = [a.decode(errors='replace') for a in Path(base, 'cmdline').read_bytes().split(b'\0') if a]
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            continue
        if any(a == dir_path or a.startswith(prefix) for a in args):
            hits.append({'pid': int(name), 'via': 'argv'})
            continue
        try:
            cwd = os.readlink(base + '/cwd')
            if cwd == dir_path or cwd.startswith(prefix):
                hits.append({'pid': int(name), 'via': 'cwd'})
                continue
            for fd in os.listdir(base + '/fd'):
                try:
                    t = os.readlink(f'{base}/fd/{fd}')
                except OSError:
                    continue
                if t.startswith(prefix):
                    hits.append({'pid': int(name), 'via': 'fd'})
                    break
        except PermissionError:
            partial += 1
        except (FileNotFoundError, ProcessLookupError):
            continue
    return hits, partial


class Journal:
    """Append-only operation journal outside every entry; durable per line."""

    def __init__(self, state_dir, operation_id, create):
        need(operation_id.replace('-', '').isalnum(), 'OPERATION_ID')
        self.dir = os.path.join(state_dir, operation_id)
        if create:
            os.mkdir(self.dir, 0o700)  # exclusive: an operation id is used once
        self.path = os.path.join(self.dir, 'journal.jsonl')

    def last_hash(self):
        if not os.path.exists(self.path):
            return ''
        with open(self.path, 'rb') as f:
            lines = [line for line in f.read().split(b'\n') if line]
        return hashlib.sha256(lines[-1]).hexdigest() if lines else ''

    def append(self, **row):
        row = {'at': time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'mono_ns': time.monotonic_ns(), 'prev': self.last_hash(), **row}
        fd = os.open(self.path, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        try:
            data = (json.dumps(row, ensure_ascii=False) + '\n').encode()
            need(os.write(fd, data) == len(data), 'JOURNAL_SHORT_WRITE')
            os.fsync(fd)
        finally:
            os.close(fd)
        dfd = os.open(self.dir, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(dfd)
        finally:
            os.close(dfd)
        return row

    def rows(self):
        """Rows of an intact chain only (each row names the SHA-256 of the
        previous line); a broken or reordered journal refuses."""
        st = os.lstat(self.path)
        need(stat.S_ISREG(st.st_mode) and st.st_uid == os.getuid() and stat.S_IMODE(st.st_mode) == 0o600, 'JOURNAL_IDENTITY')
        with open(self.path, 'rb') as f:
            lines = [line for line in f.read().split(b'\n') if line]
        rows, prev = [], ''
        for line in lines:
            row = json.loads(line)
            need(row.get('prev') == prev, 'JOURNAL_CHAIN_BROKEN')
            prev = hashlib.sha256(line).hexdigest()
            rows.append(row)
        return rows


def active_fences(state_dir, registry_digest, exclude=None):
    """Entry ids fenced by other operations of the same registry in the same
    state dir and not rolled back: those directories are expected to stay 0000.
    A journal of another registry, or one whose chain is broken, refuses."""
    ids = set()
    if not state_dir or not os.path.isdir(state_dir):
        return ids
    for op in sorted(os.listdir(state_dir)):
        if op == exclude or not os.path.isfile(os.path.join(state_dir, op, 'journal.jsonl')):
            continue
        rows = Journal(state_dir, op, create=False).rows()
        need(rows and rows[0].get('event') == 'APPLY_START' and rows[0].get('registry_sha256') == registry_digest,
             'FOREIGN_JOURNAL_IN_STATE_DIR', operation=op)
        if any(r['event'] == 'ROLLED_BACK' for r in rows):
            continue
        # Replay: FENCED/REFENCED put a fence on, RESTORED lifts it.  An intent
        # with no outcome line (interrupted) counts when the dir is 0000 now.
        state = {}
        for r in rows:
            if r['event'] == 'FENCE_INTENT':
                try:
                    state.setdefault(r['id'], octal(os.lstat(r['dir']).st_mode) == '0000')
                except OSError:
                    state.setdefault(r['id'], False)
            elif r['event'] in ('FENCED', 'REFENCED'):
                state[r['id']] = True
            elif r['event'] == 'RESTORED':
                state[r['id']] = False
        ids |= {k for k, v in state.items() if v}
    return ids


def open_dir(path):
    """O_PATH handle of the directory itself (no follow): works on a 0000
    directory, fstat gives its identity, and chmod through /proc/self/fd/N
    changes exactly that inode (the same technique glibc uses for
    fchmodat(AT_SYMLINK_NOFOLLOW))."""
    return os.open(path, os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW)


def chmod_fd(fd, mode):
    os.chmod(f'/proc/self/fd/{fd}', mode)


def wrapper_path(reg):
    return os.path.join(reg['package_dir'], 'shared-deploy-lock', 'deploy-staged.mjs')


def require_lock(reg):
    held = lockcheck.held_by_ancestor(reg['runtime_root'], wrapper_path(reg))
    need(held['status'] == 'HELD_BY_ANCESTOR', 'LOCK_NOT_HELD', lock=held)
    return held


def probe_refused(entry):
    """Non-executing probe: can this account open the entry's launch file?"""
    if os.geteuid() == 0:
        return 'PROBE_NOT_APPLICABLE_ROOT'
    try:
        fd = os.open(os.path.join(entry['dir'], entry['launch']), os.O_RDONLY | os.O_NOFOLLOW)
    except PermissionError:
        return 'START_REFUSED_EACCES'
    except FileNotFoundError:
        return 'LAUNCH_FILE_NOT_FOUND'
    os.close(fd)
    return 'START_POSSIBLE'


def entry_dir_spec(entry, mode=None):
    return {'path': entry['dir'], 'type': 'dir', 'mode': mode or entry['dir_mode'], 'uid': entry['dir_uid']}


def fenceable(entry):
    return not entry.get('dependency_of') and not entry.get('requires_root')


def cmd_apply(reg, args):
    held = require_lock(reg)
    entries = batch_entries(reg, args.batch)
    # Preflight every entry of the batch before the first write.
    snapshot = []
    for e in entries:
        st = os.lstat(e['dir'])
        check_path(entry_dir_spec(e))
        entry_files_unchanged(e)
        snapshot.append({'id': e['id'], 'dir': e['dir'], 'dev': st.st_dev, 'ino': st.st_ino, 'mode': octal(st.st_mode)})
    j = Journal(args.state_dir, args.operation_id, create=True)
    j.append(event='APPLY_START', registry_sha256=reg['_digest'], batch=args.batch, snapshot=snapshot, lock=held)
    results = []
    # 1) refuse new starts: fence every fenceable entry first, no waiting.
    for e, snap in zip(entries, snapshot):
        if e.get('dependency_of'):
            results.append({'id': e['id'], 'status': 'NOT_FENCED_RECOVERY_DEPENDENCY', 'dependency_of': e['dependency_of']})
            continue
        if e.get('requires_root'):
            results.append({'id': e['id'], 'status': 'NOT_FENCED_REQUIRES_ROOT'})
            continue
        j.append(event='FENCE_INTENT', id=e['id'], dir=e['dir'], dev=snap['dev'], ino=snap['ino'], before_mode=snap['mode'])
        fd = open_dir(e['dir'])
        try:
            fst = os.fstat(fd)
            need((fst.st_dev, fst.st_ino) == (snap['dev'], snap['ino']), 'ENTRY_CHANGED_DURING_FENCE', id=e['id'])
            chmod_fd(fd, 0)
            need(octal(os.fstat(fd).st_mode) == '0000', 'FENCE_READBACK', id=e['id'])
        finally:
            os.close(fd)
        j.append(event='FENCED', id=e['id'])
        # Non-root starts are refused; root/sudo starts are NOT controlled by
        # directory bits, so this is never reported as retired.
        results.append({'id': e['id'], 'status': 'FENCED_NONROOT', 'root_start_control': 'NOT_PROVIDED', 'probe': probe_refused(e)})
    # 2) then let in-flight work end.  A timeout keeps every fence.  Work that
    # still needs a new path lookup inside a fenced directory gets EACCES.
    fenced = [e for e in entries if fenceable(e)]
    deadline = time.monotonic() + args.drain_timeout_s
    while True:
        busy = {}
        partial = 0
        for e in fenced:
            hits, part = inflight(e['dir'])
            partial += part
            if hits:
                busy[e['id']] = hits
        if not busy:
            break
        if time.monotonic() >= deadline:
            j.append(event='DRAIN_TIMEOUT', inflight=busy, partial=partial)
            raise Refused('DRAIN_TIMEOUT', inflight=busy, fenced=[e['id'] for e in fenced])
        time.sleep(0.1)
    j.append(event='DRAINED', partial=partial)
    j.append(event='APPLY_DONE', results=results)
    return {'status': 'APPLIED', 'batch': args.batch, 'operation_id': args.operation_id, 'results': results,
            'inflight_partial_visibility': partial}


def bound_intents(reg, rows):
    """The whole rollback scope, proven before the first change: same registry
    digest, a registered batch, the pre-switch snapshot equal to the registry,
    and every intent one of that batch's fenceable entries at its snapshot
    identity and registered mode."""
    start = rows[0]
    need(start.get('event') == 'APPLY_START', 'NOT_AN_APPLY_OPERATION')
    need(start.get('registry_sha256') == reg['_digest'], 'JOURNAL_REGISTRY_MISMATCH')
    entries = {e['id']: e for e in batch_entries(reg, start.get('batch'))}
    snap = {x['id']: x for x in start.get('snapshot', [])}
    need(set(snap) == set(entries), 'JOURNAL_SNAPSHOT_SCOPE')
    for ident, x in snap.items():
        e = entries[ident]
        need(x['dir'] == e['dir'] and x['mode'] == e['dir_mode'], 'JOURNAL_SNAPSHOT_MISMATCH', id=ident)
    intents = [r for r in rows if r['event'] == 'FENCE_INTENT']
    seen = set()
    for r in intents:
        e = entries.get(r['id'])
        need(e is not None and fenceable(e) and r['id'] not in seen, 'JOURNAL_INTENT_NOT_APPROVED', id=r['id'])
        x = snap[r['id']]
        need((r['dir'], r['dev'], r['ino'], r['before_mode']) == (x['dir'], x['dev'], x['ino'], x['mode']), 'JOURNAL_INTENT_MISMATCH', id=r['id'])
        seen.add(r['id'])
    return intents


def refence(j, restored, intents):
    """Put back the fence on every directory this run lifted."""
    by_id = {r['id']: r for r in intents}
    out = []
    for ident in restored:
        r = by_id[ident]
        try:
            fd = open_dir(r['dir'])
            try:
                st = os.fstat(fd)
                need((st.st_dev, st.st_ino) == (r['dev'], r['ino']), 'IDENTITY_CHANGED')
                chmod_fd(fd, 0)
                need(octal(os.fstat(fd).st_mode) == '0000', 'REFENCE_READBACK')
            finally:
                os.close(fd)
            j.append(event='REFENCED', id=ident, after_restore=True)
            out.append({'id': ident, 'status': 'REFENCED'})
        except (OSError, Refused) as error:
            j.append(event='REFENCE_FAILED', id=ident, error=str(error))
            out.append({'id': ident, 'status': 'REFENCE_FAILED', 'error': str(error)})
    return out


def cmd_rollback(reg, args):
    held = require_lock(reg)
    j = Journal(args.state_dir, args.operation_id, create=False)
    rows = j.rows()
    need(rows, 'NOT_AN_APPLY_OPERATION')
    need(not any(r['event'] == 'ROLLED_BACK' for r in rows), 'ALREADY_ROLLED_BACK')
    try:
        intents = bound_intents(reg, rows)
    except Refused as r:
        j.append(event='ROLLBACK_FAILED', reason='JOURNAL_NOT_BOUND', code=r.code)
        return {'status': 'ROLLBACK_FAILED', 'reason': 'JOURNAL_NOT_BOUND', 'code': r.code, 'detail': r.detail}
    j.append(event='ROLLBACK_START', lock=held)
    # Pre-check before lifting anything: the registered world (files,
    # preserved originals, timers, retained dependencies, other fences) must be
    # as expected, or every fence stays.
    mine = set()
    for r in intents:
        try:
            if octal(os.lstat(r['dir']).st_mode) == '0000':
                mine.add(r['id'])
        except OSError:
            pass
    others = active_fences(args.state_dir, reg['_digest'], exclude=args.operation_id)
    pre = verify_all(reg, others | mine)
    if not pre['ok']:
        j.append(event='ROLLBACK_FAILED', reason='PRECHECK', kept_fenced=sorted(mine))
        return {'status': 'ROLLBACK_FAILED', 'reason': 'PRECHECK_FAILED_FENCES_KEPT', 'kept_fenced': sorted(mine), 'precheck': pre}
    restored, failure = [], None
    for r in reversed(intents):
        if r['id'] not in mine:
            continue  # never fenced (intent written, change not made): nothing to lift
        try:
            fd = open_dir(r['dir'])
            try:
                st = os.fstat(fd)
                need((st.st_dev, st.st_ino) == (r['dev'], r['ino']), 'IDENTITY_CHANGED', id=r['id'])
                need(octal(st.st_mode) == '0000', 'MODE_NOT_FENCE', id=r['id'])
                chmod_fd(fd, int(r['before_mode'], 8))
                need(octal(os.fstat(fd).st_mode) == r['before_mode'], 'RESTORE_READBACK', id=r['id'])
            finally:
                os.close(fd)
        except (OSError, Refused) as error:
            failure = {'id': r['id'], 'error': getattr(error, 'code', None) or str(error)}
            break
        j.append(event='RESTORED', id=r['id'])
        restored.append(r['id'])
    readback = verify_all(reg, others | (mine - set(restored))) if failure is None else None
    if failure is not None or not readback['ok']:
        # Start control must stay effective: put back what this run lifted.
        back = refence(j, restored, intents)
        j.append(event='ROLLBACK_FAILED', reason='RESTORE_FAILED' if failure else 'READBACK', failure=failure, refenced=back)
        return {'status': 'ROLLBACK_FAILED', 'reason': 'RESTORE_FAILED_REFENCED' if failure else 'READBACK_FAILED_REFENCED',
                'failure': failure, 'refenced': back, 'readback': readback}
    j.append(event='ROLLED_BACK', restored=restored)
    return {'status': 'ROLLED_BACK', 'restored': restored, 'readback': readback}


def verify_all(reg, fenced_ids=()):
    """Read-only comparison against the registry.  Entries in fenced_ids are
    expected to be 0000; every other entry must still have its registered bits
    and files.  Fenced entries' files cannot be read by non-root and are
    reported FILES_NOT_READABLE_WHILE_FENCED (never as verified)."""
    rows, ok = [], True
    for e in all_entries(reg):
        row = {'id': e['id']}
        try:
            if e['id'] in fenced_ids:
                check_path(entry_dir_spec(e, '0000'))
                row['dir'] = 'FENCED_NONROOT'
                row['root_start_control'] = 'NOT_PROVIDED'
                row['probe'] = probe_refused(e)
                if os.geteuid() == 0:
                    entry_files_unchanged(e)
                    row['files'] = 'UNCHANGED'
                else:
                    row['files'] = 'FILES_NOT_READABLE_WHILE_FENCED'
                if row['probe'] != 'START_REFUSED_EACCES':
                    ok = False
            else:
                check_path(entry_dir_spec(e))
                entry_files_unchanged(e)
                row.update(dir='REGISTERED_MODE', files='UNCHANGED', probe=probe_refused(e))
        except Refused as r:
            ok = False
            row.update(error=r.code, detail=r.detail)
        rows.append(row)
    others = []
    for item in reg.get('preserved', []) + reg.get('timers', []) + [d for e in reg.get('retained', []) for d in e.get('files', []) + e.get('dependencies', [])]:
        try:
            check_path(item)
            others.append({'path': item['path'], 'status': 'UNCHANGED'})
        except Refused as r:
            ok = False
            others.append({'path': item['path'], 'status': r.code, 'detail': r.detail})
    lock = os.path.join(reg['runtime_root'], lockcheck.LOCK_REL)
    return {'ok': ok, 'entries': rows, 'preserved_timers_retained': others,
            'lock_present': os.path.lexists(lock)}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('command', choices=['apply', 'rollback', 'verify'])
    ap.add_argument('--registry', default=os.environ.get('JCV_SHARED_DEPLOY_REGISTRY'))
    ap.add_argument('--batch', type=int)
    ap.add_argument('--state-dir')
    ap.add_argument('--operation-id')
    ap.add_argument('--drain-timeout-s', type=float, default=30.0)
    ap.add_argument('--fenced', default='', help='verify: comma-separated ids expected fenced')
    args = ap.parse_args(argv)
    t0 = time.monotonic_ns()
    try:
        need(args.registry, 'USAGE')
        reg = load_registry(args.registry)
        if args.command == 'verify':
            out = verify_all(reg, set(filter(None, args.fenced.split(','))) | active_fences(args.state_dir, reg['_digest']))
            out['status'] = 'VERIFIED' if out['ok'] else 'VERIFY_FAILED'
        else:
            need(args.state_dir and args.operation_id, 'USAGE')
            if args.command == 'apply':
                need(args.batch is not None, 'USAGE')
                out = cmd_apply(reg, args)
            else:
                out = cmd_rollback(reg, args)
    except Refused as r:
        out = {'status': 'REFUSED', 'code': r.code, 'detail': r.detail}
    except OSError as error:
        out = {'status': 'FAILED', 'code': 'OS_ERROR', 'detail': {'error': error.strerror, 'path': error.filename}}
    out['elapsed_ms'] = (time.monotonic_ns() - t0) / 1e6
    print(json.dumps(out, ensure_ascii=False, default=str))
    return 0 if out['status'] in ('APPLIED', 'ROLLED_BACK', 'VERIFIED') else 3


if __name__ == '__main__':
    sys.exit(main())
