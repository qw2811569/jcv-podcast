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
(new starts refused), then waits for in-flight work to end.  A drain timeout
keeps all fences; a drain that cannot be proven (a process that could use an
entry cannot be inspected, e.g. root's cwd/fd as non-root) ends
FENCED_DRAIN_INCOMPLETE (exit 4), never APPLIED.  An entry fenced by another
open operation, or an interrupted rollback, refuses a new apply.

`rollback` first proves the whole journal (hash chain, operation id in every
row, registry digest, batch, pre-switch snapshot, approved entries), derives
ownership from its own FENCED lines, checks every live directory's identity
and expected bits, then the registered world; only then lifts.  Each lift is
journalled (LIFT_INTENT) and added to the put-back list before its bits
change; any failure or signal while lifting, a failed or raising final
readback, or a failed terminal journal line puts back every fence of that run
(bits first, journal best effort) and ends ROLLBACK_FAILED, reporting
_REFENCE_INCOMPLETE when any put-back failed.  A rollback interrupted beyond
that (SIGKILL) is found by the next rollback/apply/verify of the state dir:
rollback re-fences what it may have lifted and closes it as failed; apply
refuses; verify reports it.
"""
import argparse
import hashlib
import json
import os
import signal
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


def _uid(base):
    for line in Path(base, 'status').read_text().splitlines():
        if line.startswith('Uid:'):
            return int(line.split()[1])
    raise ValueError('no Uid')


def inflight(entry):
    """Processes using an entry: argv naming it, cwd or an open fd inside it.
    Returns (hits, uncovered).  A process that could reach the directory
    (root, the directory owner, or anyone if the registered mode grants
    group/other search) but whose argv, cwd or fds cannot be read is
    `uncovered`: the drain is then not proven, never reported as drained."""
    dir_path = entry['dir']
    prefix = dir_path.rstrip('/') + '/'
    wide = bool(int(entry['dir_mode'], 8) & 0o011)
    me = os.getpid()
    hits, uncovered = [], []
    for name in os.listdir('/proc'):
        if not name.isdecimal() or int(name) == me:
            continue
        base = f'/proc/{name}'
        try:
            uid = _uid(base)
        except (FileNotFoundError, ProcessLookupError):
            continue
        except (OSError, ValueError):
            uncovered.append({'pid': int(name), 'uid': None, 'what': 'status'})
            continue
        relevant = uid in (0, entry['dir_uid']) or wide
        try:
            args = [a.decode(errors='replace') for a in Path(base, 'cmdline').read_bytes().split(b'\0') if a]
        except (FileNotFoundError, ProcessLookupError):
            continue
        except OSError:
            if relevant:
                uncovered.append({'pid': int(name), 'uid': uid, 'what': 'cmdline'})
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
                except FileNotFoundError:
                    continue
                if t.startswith(prefix):
                    hits.append({'pid': int(name), 'via': 'fd'})
                    break
        except (FileNotFoundError, ProcessLookupError):
            continue
        except OSError:
            if relevant:
                uncovered.append({'pid': int(name), 'uid': uid, 'what': 'cwd/fd'})
    return hits, uncovered


class Journal:
    """Append-only operation journal outside every entry; durable per line."""

    def __init__(self, state_dir, operation_id, create):
        need(operation_id.replace('-', '').isalnum(), 'OPERATION_ID')
        self.op = operation_id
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
        row = {'at': time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'mono_ns': time.monotonic_ns(), 'prev': self.last_hash(),
               'operation_id': self.op, **row}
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
            need(row.get('operation_id') == self.op, 'JOURNAL_OPERATION_MISMATCH')
            prev = hashlib.sha256(line).hexdigest()
            rows.append(row)
        return rows


def replay(rows):
    """Fence state per entry from one journal: FENCED/REFENCED on, RESTORED off.
    An intent without an outcome line is reported separately (ambiguous)."""
    state, ambiguous = {}, set()
    for r in rows:
        if r['event'] == 'FENCE_INTENT':
            ambiguous.add(r['id'])
        elif r['event'] in ('FENCED', 'REFENCED'):
            state[r['id']] = True
            ambiguous.discard(r['id'])
        elif r['event'] in ('RESTORED', 'LIFT_INTENT'):
            # LIFT_INTENT without RESTORED: the bits may already be lifted.
            state[r['id']] = False if r['event'] == 'RESTORED' else state.get(r['id'], True)
    return state, ambiguous


def rollback_open(rows):
    """A rollback started (ROLLBACK_START) and not followed by a terminal line."""
    last = None
    for r in rows:
        if r['event'] == 'ROLLBACK_START':
            last = 'open'
        elif r['event'] in ('ROLLED_BACK', 'ROLLBACK_FAILED'):
            last = None
    return last == 'open'


def scan_ops(state_dir, registry_digest, exclude=None):
    """(fenced ids, ops with an interrupted rollback) over the state dir.
    A journal of another registry, or one whose chain/operation id is broken,
    refuses."""
    ids, interrupted = set(), []
    if not state_dir or not os.path.isdir(state_dir):
        return ids, interrupted
    for op in sorted(os.listdir(state_dir)):
        if op == exclude or not os.path.isfile(os.path.join(state_dir, op, 'journal.jsonl')):
            continue
        rows = Journal(state_dir, op, create=False).rows()
        need(rows and rows[0].get('event') == 'APPLY_START' and rows[0].get('registry_sha256') == registry_digest,
             'FOREIGN_JOURNAL_IN_STATE_DIR', operation=op)
        if rollback_open(rows):
            interrupted.append(op)
        if any(r['event'] == 'ROLLED_BACK' for r in rows):
            continue
        state, ambiguous = replay(rows)
        for ident in ambiguous:
            entry_dir = next(r['dir'] for r in rows if r['event'] == 'FENCE_INTENT' and r['id'] == ident)
            try:
                state[ident] = octal(os.lstat(entry_dir).st_mode) == '0000'
            except OSError:
                state[ident] = False
        ids |= {k for k, v in state.items() if v}
    return ids, interrupted


def active_fences(state_dir, registry_digest, exclude=None):
    return scan_ops(state_dir, registry_digest, exclude)[0]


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


def require_lock(reg, registry_path):
    """The sealed wrapper ancestor holds the lock for exactly this operation:
    anchored node, this registry, a retained entry whose script is this
    process's script, and exactly this process's arguments."""
    me = os.path.realpath(sys.argv[0])
    entries = {e['id'] for e in reg.get('retained', []) if e.get('argv') and os.path.realpath(e['argv'][-1]) == me}
    expect = {'node': reg.get('node'), 'registry': os.path.realpath(registry_path), 'entries': entries, 'args': sys.argv[1:]}
    held = lockcheck.held_by_ancestor(reg['runtime_root'], wrapper_path(reg), expect)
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
    held = require_lock(reg, args.registry)
    entries = batch_entries(reg, args.batch)
    # One owner per fence: no other operation of this registry may hold a
    # fence on any entry of this batch, and no rollback may be left open.
    others, interrupted = scan_ops(args.state_dir, reg['_digest'])
    need(not interrupted, 'INTERRUPTED_ROLLBACK_PRESENT', operations=interrupted)
    overlap = sorted(others & {e['id'] for e in entries if fenceable(e)})
    need(not overlap, 'ALREADY_FENCED_BY_OTHER_OPERATION', entries=overlap)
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
        busy, uncovered = {}, {}
        for e in fenced:
            hits, unseen = inflight(e)
            if hits:
                busy[e['id']] = hits
            if unseen:
                uncovered[e['id']] = unseen
        if not busy:
            break
        if time.monotonic() >= deadline:
            j.append(event='DRAIN_TIMEOUT', inflight=busy, uncovered=uncovered)
            raise Refused('DRAIN_TIMEOUT', inflight=busy, fenced=[e['id'] for e in fenced])
        time.sleep(0.1)
    if uncovered:
        # Nothing visible is left, but some processes that could use an entry
        # cannot be inspected (e.g. root's cwd/fd as non-root): not drained.
        uids = sorted({x['uid'] for v in uncovered.values() for x in v}, key=str)
        j.append(event='DRAIN_INCOMPLETE', uncovered_uids=uids, uncovered=uncovered)
        j.append(event='APPLY_DONE', results=results, drain='INCOMPLETE')
        return {'status': 'FENCED_DRAIN_INCOMPLETE', 'batch': args.batch, 'operation_id': args.operation_id, 'results': results,
                'drain': 'NOT_PROVEN', 'uncovered_uids': uids, 'uncovered_count': sum(len(v) for v in uncovered.values())}
    j.append(event='DRAINED')
    j.append(event='APPLY_DONE', results=results, drain='PROVEN')
    return {'status': 'APPLIED', 'batch': args.batch, 'operation_id': args.operation_id, 'results': results, 'drain': 'PROVEN'}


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


class Interrupted(BaseException):
    pass


def _raise_interrupted(signum, _frame):
    raise Interrupted(signum)


def refence(j, ids, intents):
    """Put back the fence on every directory in ids (lifted or possibly
    lifted in this run).  The bits are changed first; the journal line is
    best effort, so a journal failure never leaves a directory open."""
    by_id = {r['id']: r for r in intents}
    out = []
    for ident in ids:
        r = by_id[ident]
        try:
            fd = open_dir(r['dir'])
            try:
                st = os.fstat(fd)
                need((st.st_dev, st.st_ino) == (r['dev'], r['ino']), 'IDENTITY_CHANGED')
                if octal(st.st_mode) != '0000':
                    chmod_fd(fd, 0)
                need(octal(os.fstat(fd).st_mode) == '0000', 'REFENCE_READBACK')
            finally:
                os.close(fd)
            out.append({'id': ident, 'status': 'REFENCED'})
        except (OSError, Refused) as error:
            out.append({'id': ident, 'status': 'REFENCE_FAILED', 'error': getattr(error, 'code', None) or str(error)})
        try:
            j.append(event='REFENCED' if out[-1]['status'] == 'REFENCED' else 'REFENCE_FAILED', id=ident, after_restore=True,
                     error=out[-1].get('error'))
        except Exception:  # noqa: BLE001 - journal is evidence, the bits come first
            out[-1]['journal'] = 'NOT_WRITTEN'
    return out


def owned_intents(rows, intents):
    """This operation's fences from its own journal.  An intent without an
    outcome line counts when the directory is 0000 now: apply refuses an
    entry fenced by any other operation, so no one else can own that bit."""
    state, ambiguous = replay(rows)
    owned = []
    for r in intents:
        if state.get(r['id']):
            owned.append(r)
        elif r['id'] in ambiguous:
            try:
                if octal(os.lstat(r['dir']).st_mode) == '0000':
                    owned.append(r)
            except OSError:
                pass
    return owned


def live_identity(intents, owned_ids):
    """Every intent's live directory before the first change: same dev/ino as
    the snapshot, and 0000 exactly where this operation owns the fence."""
    for r in intents:
        st = os.lstat(r['dir'])
        need(stat.S_ISDIR(st.st_mode) and not stat.S_ISLNK(st.st_mode) and (st.st_dev, st.st_ino) == (r['dev'], r['ino']),
             'LIVE_IDENTITY_CHANGED', id=r['id'])
        want = '0000' if r['id'] in owned_ids else r['before_mode']
        need(octal(st.st_mode) == want, 'LIVE_MODE_UNEXPECTED', id=r['id'], want=want, got=octal(st.st_mode))


def cmd_rollback(reg, args):
    held = require_lock(reg, args.registry)
    j = Journal(args.state_dir, args.operation_id, create=False)
    rows = j.rows()
    need(rows, 'NOT_AN_APPLY_OPERATION')
    need(not any(r['event'] == 'ROLLED_BACK' for r in rows), 'ALREADY_ROLLED_BACK')
    try:
        intents = bound_intents(reg, rows)
    except Refused as r:
        j.append(event='ROLLBACK_FAILED', reason='JOURNAL_NOT_BOUND', code=r.code)
        return {'status': 'ROLLBACK_FAILED', 'reason': 'JOURNAL_NOT_BOUND', 'code': r.code, 'detail': r.detail}
    if rollback_open(rows):
        # An earlier rollback of this operation was interrupted: put back every
        # fence it may have lifted, close it as failed, and stop here.
        lifted = sorted({r['id'] for r in rows if r['event'] == 'LIFT_INTENT'})
        back = refence(j, lifted, intents)
        ok = all(x['status'] == 'REFENCED' for x in back)
        j.append(event='ROLLBACK_FAILED', reason='INTERRUPTED_ROLLBACK_REFENCED' if ok else 'INTERRUPTED_REFENCE_INCOMPLETE', refenced=back)
        return {'status': 'ROLLBACK_FAILED', 'reason': 'INTERRUPTED_ROLLBACK_REFENCED' if ok else 'INTERRUPTED_REFENCE_INCOMPLETE',
                'refenced': back, 'next': 'run rollback again'}
    owned = owned_intents(rows, intents)
    owned_ids = {r['id'] for r in owned}
    try:
        live_identity(intents, owned_ids)
    except (Refused, OSError) as error:
        code = getattr(error, 'code', None) or str(error)
        j.append(event='ROLLBACK_FAILED', reason='LIVE_IDENTITY', code=code)
        return {'status': 'ROLLBACK_FAILED', 'reason': 'LIVE_IDENTITY_FENCES_KEPT', 'code': code}
    others = active_fences(args.state_dir, reg['_digest'], exclude=args.operation_id)
    pre = verify_all(reg, others | owned_ids)
    if not pre['ok']:
        j.append(event='ROLLBACK_FAILED', reason='PRECHECK', kept_fenced=sorted(owned_ids))
        return {'status': 'ROLLBACK_FAILED', 'reason': 'PRECHECK_FAILED_FENCES_KEPT', 'kept_fenced': sorted(owned_ids), 'precheck': pre}
    j.append(event='ROLLBACK_START', lock=held, owned=sorted(owned_ids))
    lifting, failure, readback, stage = [], None, None, 'RESTORE'
    old = {s_: signal.signal(s_, _raise_interrupted) for s_ in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT)}
    try:
        for r in reversed(owned):
            j.append(event='LIFT_INTENT', id=r['id'])
            lifting.append(r['id'])  # pending put-back before the bits change
            fd = open_dir(r['dir'])
            try:
                st = os.fstat(fd)
                need((st.st_dev, st.st_ino) == (r['dev'], r['ino']), 'IDENTITY_CHANGED', id=r['id'])
                need(octal(st.st_mode) == '0000', 'MODE_NOT_FENCE', id=r['id'])
                chmod_fd(fd, int(r['before_mode'], 8))
                need(octal(os.fstat(fd).st_mode) == r['before_mode'], 'RESTORE_READBACK', id=r['id'])
            finally:
                os.close(fd)
            j.append(event='RESTORED', id=r['id'])
        stage = 'READBACK'
        readback = verify_all(reg, others | (owned_ids - set(lifting)))
        if not readback['ok']:
            failure = {'stage': 'READBACK'}
        else:
            stage = 'FINALIZE'
            j.append(event='ROLLED_BACK', restored=lifting)
    except (Exception, Interrupted) as error:  # noqa: BLE001 - any failure keeps start control
        failure = {'stage': stage, 'error': getattr(error, 'code', None) or repr(error)}
    finally:
        for s_, h in old.items():
            signal.signal(s_, h)
    if failure is None:
        return {'status': 'ROLLED_BACK', 'restored': lifting, 'readback': readback}
    back = refence(j, lifting, intents)
    complete = all(x['status'] == 'REFENCED' for x in back)
    reason = failure['stage'] + '_FAILED' + ('_REFENCED' if complete else '_REFENCE_INCOMPLETE')
    try:
        j.append(event='ROLLBACK_FAILED', reason=reason, failure=failure, refenced=back)
    except Exception:  # noqa: BLE001
        reason += '_JOURNAL_NOT_WRITTEN'
    return {'status': 'ROLLBACK_FAILED', 'reason': reason, 'failure': failure, 'refenced': back, 'readback': readback}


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
    if args.registry:
        args.registry = os.path.abspath(args.registry)
    t0 = time.monotonic_ns()
    try:
        need(args.registry, 'USAGE')
        reg = load_registry(args.registry)
        if args.command == 'verify':
            fenced, interrupted = scan_ops(args.state_dir, reg['_digest'])
            out = verify_all(reg, set(filter(None, args.fenced.split(','))) | fenced)
            out['interrupted_rollbacks'] = interrupted
            out['ok'] = out['ok'] and not interrupted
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
    if out['status'] == 'FENCED_DRAIN_INCOMPLETE':
        return 4  # fences in place, drain not proven: not a success
    return 0 if out['status'] in ('APPLIED', 'ROLLED_BACK', 'VERIFIED') else 3


if __name__ == '__main__':
    sys.exit(main())
