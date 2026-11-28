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
is held by the registered deploy-staged.mjs ancestor (lockcheck).  `verify` is
read only.  Every command first checks the registry against a SHA-256 given
separately (trust anchor) and the registered identity of every file.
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

SCHEMA = 'jp107-shared-deploy-lock-registry/v1'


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


def load_registry(path, digest):
    need(isinstance(digest, str) and len(digest) == 64 and all(c in '0123456789abcdef' for c in digest), 'REGISTRY_DIGEST_INVALID')
    data = Path(path).read_bytes()
    got = hashlib.sha256(data).hexdigest()
    need(got == digest, 'REGISTRY_DIGEST_MISMATCH', expected=digest, got=got)
    reg = json.loads(data)
    need(reg.get('schema') == SCHEMA, 'REGISTRY_SCHEMA')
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

    def append(self, **row):
        row = {'at': time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'mono_ns': time.monotonic_ns(), **row}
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
        with open(self.path, encoding='utf-8') as f:
            return [json.loads(line) for line in f if line.strip()]


def active_fences(state_dir, exclude=None):
    """Entry ids fenced by other operations in the same state dir and not
    rolled back: those directories are expected to stay 0000."""
    ids = set()
    if not state_dir or not os.path.isdir(state_dir):
        return ids
    for op in sorted(os.listdir(state_dir)):
        if op == exclude:
            continue
        path = os.path.join(state_dir, op, 'journal.jsonl')
        if not os.path.isfile(path):
            continue
        with open(path, encoding='utf-8') as f:
            rows = [json.loads(line) for line in f if line.strip()]
        if any(r['event'] == 'ROLLED_BACK' for r in rows):
            continue
        ids |= {r['id'] for r in rows if r['event'] == 'FENCED'}
    return ids


def open_dir(path):
    """O_PATH handle of the directory itself (no follow): works on a 0000
    directory, fstat gives its identity, and chmod through /proc/self/fd/N
    changes exactly that inode (the same technique glibc uses for
    fchmodat(AT_SYMLINK_NOFOLLOW))."""
    return os.open(path, os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW)


def chmod_fd(fd, mode):
    os.chmod(f'/proc/self/fd/{fd}', mode)


def require_lock(reg):
    held = lockcheck.held_by_ancestor(reg['runtime_root'], reg['wrapper']['path'])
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


def cmd_apply(reg, args):
    held = require_lock(reg)
    entries = batch_entries(reg, args.batch)
    j = Journal(args.state_dir, args.operation_id, create=True)
    j.append(event='APPLY_START', batch=args.batch, lock=held)
    # Preflight every entry of the batch before the first write.
    for e in entries:
        check_path(entry_dir_spec(e))
        entry_files_unchanged(e)
    j.append(event='PREFLIGHT_OK', entries=[e['id'] for e in entries])
    results = []
    for e in entries:
        if e.get('dependency_of'):
            results.append({'id': e['id'], 'status': 'NOT_FENCED_RECOVERY_DEPENDENCY', 'dependency_of': e['dependency_of']})
            continue
        if e.get('requires_root'):
            results.append({'id': e['id'], 'status': 'NOT_FENCED_REQUIRES_ROOT'})
            continue
        deadline = time.monotonic() + args.drain_timeout_s
        while True:
            hits, partial = inflight(e['dir'])
            if not hits:
                break
            if time.monotonic() >= deadline:
                j.append(event='DRAIN_TIMEOUT', id=e['id'], inflight=hits, partial=partial)
                raise Refused('DRAIN_TIMEOUT', id=e['id'], inflight=hits, fenced=[r['id'] for r in results if r['status'] == 'FENCED_NONROOT'])
            time.sleep(0.1)
        st = os.lstat(e['dir'])
        j.append(event='FENCE_INTENT', id=e['id'], dir=e['dir'], dev=st.st_dev, ino=st.st_ino, before_mode=octal(st.st_mode))
        fd = open_dir(e['dir'])
        try:
            fst = os.fstat(fd)
            need((fst.st_dev, fst.st_ino) == (st.st_dev, st.st_ino), 'ENTRY_CHANGED_DURING_FENCE', id=e['id'])
            chmod_fd(fd, 0)
            need(octal(os.fstat(fd).st_mode) == '0000', 'FENCE_READBACK', id=e['id'])
        finally:
            os.close(fd)
        hits, partial = inflight(e['dir'])
        j.append(event='FENCED', id=e['id'], inflight_after=hits, partial=partial)
        need(not hits, 'INFLIGHT_AFTER_FENCE', id=e['id'], inflight=hits)
        # Non-root starts are refused; root/sudo starts are NOT controlled by
        # directory bits, so this is never reported as retired.
        results.append({'id': e['id'], 'status': 'FENCED_NONROOT', 'root_start_control': 'NOT_PROVIDED',
                        'probe': probe_refused(e), 'inflight_partial_visibility': partial})
    j.append(event='APPLY_DONE', results=results)
    return {'status': 'APPLIED', 'batch': args.batch, 'operation_id': args.operation_id, 'results': results}


def cmd_rollback(reg, args):
    held = require_lock(reg)
    j = Journal(args.state_dir, args.operation_id, create=False)
    rows = j.rows()
    need(rows and rows[0]['event'] == 'APPLY_START', 'NOT_AN_APPLY_OPERATION')
    need(not any(r['event'] in ('ROLLED_BACK',) for r in rows), 'ALREADY_ROLLED_BACK')
    j.append(event='ROLLBACK_START', lock=held)
    intents = [r for r in rows if r['event'] == 'FENCE_INTENT']
    # Pre-check before lifting anything: if the registered world is not as
    # expected (files, preserved originals, timers, retained dependencies,
    # other fences), keep every fence and report failure.
    mine = set()
    for r in intents:
        try:
            if octal(os.lstat(r['dir']).st_mode) == '0000':
                mine.add(r['id'])
        except OSError:
            pass
    others = active_fences(args.state_dir, exclude=args.operation_id)
    pre = verify_all(reg, others | mine)
    if not pre['ok']:
        j.append(event='ROLLBACK_FAILED', reason='PRECHECK', kept_fenced=sorted(mine))
        return {'status': 'ROLLBACK_FAILED', 'reason': 'PRECHECK_FAILED_FENCES_KEPT', 'kept_fenced': sorted(mine), 'precheck': pre}
    restored, failed = [], []
    for r in reversed(intents):
        try:
            fd = open_dir(r['dir'])
        except OSError as error:
            failed.append({'id': r['id'], 'reason': 'OPEN_FAILED', 'error': error.strerror})
            continue
        try:
            st = os.fstat(fd)
            if (st.st_dev, st.st_ino) != (r['dev'], r['ino']):
                failed.append({'id': r['id'], 'reason': 'IDENTITY_CHANGED'})
                continue
            mode = octal(st.st_mode)
            if mode == r['before_mode']:
                restored.append({'id': r['id'], 'note': 'NOT_CHANGED'})
                continue
            if mode != '0000':
                # Someone else changed the bits after the fence: keep, report.
                failed.append({'id': r['id'], 'reason': 'MODE_NOT_FENCE', 'got': mode})
                continue
            chmod_fd(fd, int(r['before_mode'], 8))
            if octal(os.fstat(fd).st_mode) != r['before_mode']:
                failed.append({'id': r['id'], 'reason': 'RESTORE_READBACK'})
                continue
            restored.append({'id': r['id']})
        finally:
            os.close(fd)
    # Independent readback of everything the registry lists, not only this op.
    readback = verify_all(reg, others)
    ok = not failed and readback['ok']
    j.append(event='ROLLED_BACK' if ok else 'ROLLBACK_FAILED', restored=restored, failed=failed, readback_ok=readback['ok'])
    return {'status': 'ROLLED_BACK' if ok else 'ROLLBACK_FAILED', 'restored': restored, 'failed': failed, 'readback': readback}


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
    ap.add_argument('--registry-sha256', default=os.environ.get('JCV_SHARED_DEPLOY_REGISTRY_SHA256'))
    ap.add_argument('--batch', type=int)
    ap.add_argument('--state-dir')
    ap.add_argument('--operation-id')
    ap.add_argument('--drain-timeout-s', type=float, default=30.0)
    ap.add_argument('--fenced', default='', help='verify: comma-separated ids expected fenced')
    args = ap.parse_args(argv)
    t0 = time.monotonic_ns()
    try:
        need(args.registry and args.registry_sha256, 'USAGE')
        reg = load_registry(args.registry, args.registry_sha256)
        if args.command == 'verify':
            out = verify_all(reg, set(filter(None, args.fenced.split(','))) | active_fences(args.state_dir))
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
