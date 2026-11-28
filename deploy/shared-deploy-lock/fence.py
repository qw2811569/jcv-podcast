#!/usr/bin/env python3
"""JP-107 startup fence for retired legacy deploy entries (candidate, NO-GO).

Originals stay where they are: no move, delete, rename, content or file-mode
change, no lock clearing, no state/journal edits, no timer change.  The only
change is the permission bits of a retired entry's own top directory, set to
0000 so that a non-root account can no longer open the entry's files (and so
can no longer start it).  The previous bits are journalled before the change
and restored only by an owner-approved `unfence` of the same operation.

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

`apply`, `recover` and `unfence` write, so they refuse unless the common
production lock is held by the sealed deploy-staged.mjs ancestor for exactly
this operation (lockcheck).  `verify` is
read only.  Every command first requires the root-written trust anchor for the
registry's SHA-256 (lockcheck.verify_anchor; the caller supplies no digest) and
the registered identity of every file.

Commands (plan section 2):
* `apply` fences every fenceable entry of the batch first (new starts
  refused), then waits for in-flight work.  A drain timeout keeps all fences;
  a drain that cannot be proven (a process that could use an entry cannot be
  inspected, or vanished mid-check) ends FENCED_DRAIN_INCOMPLETE (exit 4),
  never APPLIED.  An entry fenced by another operation, or any open operation
  (unclosed/uncontained unfence, intent without outcome), refuses.
* `recover` is the failure recovery and never lifts a fence: it puts back
  every fence the operation owns or may have lifted and reads everything back.
  Start control is on for its whole run.
* `unfence` is the owner-approved removal of start control (not recovery).
  It refuses while anything is unclear (open run, an intent without FENCED,
  any live identity/bits of the whole batch snapshot unexpected, registered
  world not as expected); journals each lift before its bits change; on any
  failure, signal or interruption puts every lifted fence back.  An incomplete
  put-back, or a SIGKILL mid-run, leaves the operation open: apply refuses,
  verify fails, `recover` must succeed first.
* `verify` is read only.
"""
import argparse
import contextlib
import errno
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


def inflight(entry, exclude=frozenset()):
    """Processes using an entry: argv naming it, cwd or an open fd inside it.
    Returns (hits, uncovered).  A process that could reach the directory
    (root, the directory owner, or anyone if the registered mode grants
    group/other search) but whose argv, cwd or fds cannot be read is
    `uncovered`: the drain is then not proven, never reported as drained."""
    dir_path = entry['dir']
    prefix = dir_path.rstrip('/') + '/'
    wide = bool(int(entry['dir_mode'], 8) & 0o011)
    # This process and its verified chain up to the lock-holding wrapper of this very operation (exclude) are the
    # operation itself, not in-flight users (the wrapper's own /proc polling would look like fd churn).  Ancestors
    # above the holder (shells, sshd) are scanned like everyone else.
    me = {os.getpid(), *exclude}
    hits, uncovered = [], []
    for name in os.listdir('/proc'):
        if not name.isdecimal() or int(name) in me:
            continue
        base = f'/proc/{name}'
        try:
            stat_text = Path(base, 'stat').read_text()
            if stat_text[stat_text.rindex(')') + 2:].split()[0] in ('Z', 'X'):
                continue  # exited, not yet reaped: holds no cwd and no fds any more
        except (FileNotFoundError, ProcessLookupError):
            continue
        except (OSError, ValueError):
            pass
        try:
            uid = _uid(base)
        except (FileNotFoundError, ProcessLookupError):
            if os.path.exists(base):
                uncovered.append({'pid': int(name), 'uid': None, 'what': 'status-changed-during-check'})
            continue
        except (OSError, ValueError):
            uncovered.append({'pid': int(name), 'uid': None, 'what': 'status'})
            continue
        relevant = uid in (0, entry['dir_uid']) or wide
        try:
            args = [a.decode(errors='replace') for a in Path(base, 'cmdline').read_bytes().split(b'\0') if a]
        except (FileNotFoundError, ProcessLookupError):
            if os.path.exists(base) and relevant:
                uncovered.append({'pid': int(name), 'uid': uid, 'what': 'cmdline-changed-during-check'})
            continue
        except OSError:
            if relevant:
                uncovered.append({'pid': int(name), 'uid': uid, 'what': 'cmdline'})
            continue
        if any(a == dir_path or a.startswith(prefix) for a in args):
            hits.append({'pid': int(name), 'via': 'argv'})
            continue
        inside = lambda t: t == dir_path or t.startswith(prefix)  # noqa: E731 - the dir itself counts too
        try:
            if inside(os.readlink(base + '/cwd')):
                hits.append({'pid': int(name), 'via': 'cwd'})
                continue
            vanished = False
            for fd in os.listdir(base + '/fd'):
                try:
                    t = os.readlink(f'{base}/fd/{fd}')
                except FileNotFoundError:
                    vanished = True  # fd closed mid-check: counted below unless the process is gone
                    continue
                if inside(t):
                    hits.append({'pid': int(name), 'via': 'fd'})
                    break
            else:
                if vanished and os.path.exists(base):
                    uncovered.append({'pid': int(name), 'uid': uid, 'what': 'fd-changed-during-check'})
        except (FileNotFoundError, ProcessLookupError):
            # cwd or fd dir gone: only fine if the whole process is gone
            if os.path.exists(base) and relevant:
                uncovered.append({'pid': int(name), 'uid': uid, 'what': 'changed-during-check'})
            continue
        except OSError:
            if relevant:
                uncovered.append({'pid': int(name), 'uid': uid, 'what': 'cwd/fd'})
    return hits, uncovered


def _complete_lines(data):
    """Only newline-terminated lines exist: a torn trailing fragment (a write that did not finish) is not a line.
    Writer and every reader use this same rule."""
    parts = data.split(b'\n')
    return [line for line in parts[:-1] if line]


class Journal:
    """Append-only operation journal outside every entry.

    Persistence and recovery contract (JP-107 r8):
    * A line exists for every reader iff it is newline-terminated in the file (a torn tail is ignored).
    * An operation is closed iff its closing line is followed by a COMMIT line naming that line's hash.  The
      COMMIT is always the last thing written for a closure.
    * The process decides from what is visible, never from whether a write call raised: after a failed append it
      re-reads the journal.  A closing line that failed is never committed (NOT_CLOSED).  A COMMIT that raised but
      is visible counts as CLOSED (durability unconfirmed); a COMMIT that is not visible is NOT_CLOSED.  So the
      command's result and replay always agree on what is visible now.
    * Durability loss can only drop trailing lines (a crash after a failed sync).  Dropping the COMMIT turns a
      closed operation back into an open one -- the side that keeps start control -- and recover is idempotent.
      A journal whose middle is lost is unreadable and every command refuses (fail closed, owner inspects).
    * The closure itself runs with SIGTERM/SIGINT/SIGHUP blocked; a signal arriving then is delivered only after
      the decision, with the original disposition, so it can never send a closed operation down a put-back path.
    """

    def __init__(self, state_dir, operation_id, create):
        need(operation_id.replace('-', '').isalnum(), 'OPERATION_ID')
        self.op = operation_id
        self.dir = os.path.join(state_dir, operation_id)
        if create:
            os.mkdir(self.dir, 0o700)  # exclusive: an operation id is used once
        self.path = os.path.join(self.dir, 'journal.jsonl')

    def _lines(self):
        if not os.path.exists(self.path):
            return []
        with open(self.path, 'rb') as f:
            return _complete_lines(f.read())

    def last_hash(self):
        lines = self._lines()
        return hashlib.sha256(lines[-1]).hexdigest() if lines else ''

    def append(self, **row):
        row = {'at': time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'mono_ns': time.monotonic_ns(), 'prev': self.last_hash(),
               'operation_id': self.op, **row}
        data = (json.dumps(row, ensure_ascii=False) + '\n').encode()
        # A torn tail from an earlier failed write is cut first so this line starts on a line boundary.
        fd = os.open(self.path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        try:
            size = os.fstat(fd).st_size
            if size:
                os.lseek(fd, 0, os.SEEK_SET)
                whole = b''
                while True:
                    chunk = os.read(fd, 1 << 20)
                    if not chunk:
                        break
                    whole += chunk
                keep = whole.rfind(b'\n') + 1
                if keep != len(whole):
                    os.ftruncate(fd, keep)
                size = keep
            os.lseek(fd, size, os.SEEK_SET)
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
        rows, prev = [], ''
        for line in self._lines():
            row = json.loads(line)
            need(row.get('prev') == prev, 'JOURNAL_CHAIN_BROKEN')
            need(row.get('operation_id') == self.op, 'JOURNAL_OPERATION_MISMATCH')
            prev = hashlib.sha256(line).hexdigest()
            row['_hash'] = prev
            rows.append(row)
        return rows

    def close(self, **row):
        """Close the operation: closing line, then COMMIT naming it.  Returns CLOSED, CLOSED_UNCONFIRMED (COMMIT
        visible although its sync raised) or NOT_CLOSED (no visible COMMIT).  Decided from what is visible."""
        try:
            written = self.append(**row)
        except Exception:  # noqa: BLE001 - a closing line that failed is never committed
            return 'NOT_CLOSED'
        terminal = hashlib.sha256(json.dumps(written, ensure_ascii=False).encode()).hexdigest()
        try:
            self.append(event='COMMIT', of=terminal, commits=row.get('event'))
            return 'CLOSED'
        except Exception:  # noqa: BLE001 - decide from what is visible
            pass
        try:
            rows = self.rows()
        except Exception:  # noqa: BLE001 - unreadable: every command refuses; nothing is closed
            return 'NOT_CLOSED'
        if any(r['event'] == 'COMMIT' and r.get('of') == terminal for r in rows):
            return 'CLOSED_UNCONFIRMED'
        return 'NOT_CLOSED'


@contextlib.contextmanager
def signals_deferred():
    """Block SIGTERM/SIGINT/SIGHUP for the closure; afterwards restore the original dispositions, then unblock, so a
    signal that arrived meanwhile is handled only after the decision is visible in the journal."""
    sigs = {signal.SIGTERM, signal.SIGINT, signal.SIGHUP}
    previous = signal.pthread_sigmask(signal.SIG_BLOCK, sigs)
    try:
        yield
    finally:
        signal.pthread_sigmask(signal.SIG_SETMASK, previous)


# RECOVER_START opens too (JP-107 r11): from the moment a recovery starts, nothing may rely on the operation's
# earlier state until that recovery is confirmed (a committed RECOVERED).
OPEN_EVENTS = ('UNFENCE_START', 'UNFENCE_UNCONTAINED', 'RECOVER_START', 'RECOVER_UNCONTAINED')
# A refusal changes nothing, so it neither opens nor closes; RECOVERED is only written when every fence is back
# and the full readback passed.
CLOSE_EVENTS = ('UNFENCED', 'UNFENCE_FAILED', 'RECOVERED')


def replay(rows):
    """Fence state per entry from one journal: FENCED/REFENCED on, RESTORED
    off.  LIFT_INTENT without RESTORED: the bits may already be lifted
    (`maybe_lifted`).  An intent without FENCED is `ambiguous` and is never
    attributed to this operation from the live bits alone."""
    state, ambiguous, maybe_lifted = {}, set(), set()
    for r in rows:
        e = r['event']
        if e == 'FENCE_INTENT':
            ambiguous.add(r['id'])
        elif e in ('FENCED', 'REFENCED'):
            state[r['id']] = True
            ambiguous.discard(r['id'])
            maybe_lifted.discard(r['id'])
        elif e == 'LIFT_INTENT':
            maybe_lifted.add(r['id'])
        elif e == 'RESTORED':
            state[r['id']] = False
            maybe_lifted.discard(r['id'])
    return state, ambiguous, maybe_lifted


def committed(rows):
    """Closing lines that are durable: followed by a COMMIT naming their hash."""
    of = {r.get('of') for r in rows if r['event'] == 'COMMIT'}
    return [r for r in rows if r['event'] in CLOSE_EVENTS and r['_hash'] in of]


def is_unfenced(rows):
    return op_state(rows)['lifecycle'] == 'RELEASED'


def fenced_live(rows):
    """JP-107 r9: the live state of this operation's fences, from its own trusted record (FENCE_INTENT identity of
    every id it ever FENCED): returns the entries that are NOT under control now (wrong dir identity or bits not
    0000).  Read only; no probe (that needs the registry and is done by locked commands, see reconfirm_recovered)."""
    intents = {r['id']: r for r in rows if r['event'] == 'FENCE_INTENT'}
    out = []
    for ident in sorted({r['id'] for r in rows if r['event'] == 'FENCED'}):
        r = intents.get(ident)
        try:
            st = os.lstat(r['dir'])
            if not stat.S_ISDIR(st.st_mode) or (st.st_dev, st.st_ino) != (r['dev'], r['ino']):
                out.append({'id': ident, 'reason': 'IDENTITY'})
            elif octal(st.st_mode) != '0000':
                out.append({'id': ident, 'reason': 'NOT_FENCED', 'mode': octal(st.st_mode)})
        except (OSError, TypeError, KeyError):
            out.append({'id': ident, 'reason': 'UNREADABLE'})
    return out


def last_closure(rows):
    return op_state(rows)['closure']


def op_state(rows):
    """JP-107 r10/r11: the one current state of an operation, used by every command and by replay alike.

    Baseline: the most recent confirmed whole-batch state -- the last committed closure (RECOVERED / UNFENCE_FAILED:
    every FENCED id held; UNFENCED: nothing held) -- or the start of the journal if there is none.  Only the lines
    AFTER the baseline are replayed per id, so a line that a confirmed closure superseded (an old RESTORED, say) can
    never come back into effect.

    lifecycle, from the last lifecycle line in order (closing lines only when committed):
      APPLIED        -- no unfence/recover lifecycle yet: every FENCED id is held (expected 0000);
      OPEN           -- an unfence or a recovery started and is not confirmed: per id from the baseline plus the later
                        lines (FENCED/REFENCED on, RESTORED off, LIFT_INTENT unknown);
      FENCED_CLOSED  -- committed RECOVERED or UNFENCE_FAILED: every FENCED id held;
      RELEASED       -- committed UNFENCED: the operation holds nothing.
    `held` are the ids expected 0000 now; `unknown` may be either (OPEN only)."""
    fenced = {r['id'] for r in rows if r['event'] == 'FENCED'}
    ambiguous = replay(rows)[1]
    closing = {r['_hash'] for r in committed(rows)}
    life, closure, base_at, base_held = 'APPLIED', None, None, None
    for n, r in enumerate(rows):
        if r['event'] in OPEN_EVENTS:
            life, closure = 'OPEN', None
        elif r['event'] in CLOSE_EVENTS and r['_hash'] in closing:
            life, closure = ('RELEASED' if r['event'] == 'UNFENCED' else 'FENCED_CLOSED'), r['event']
            base_at, base_held = n, (set() if r['event'] == 'UNFENCED' else set(fenced))
    if life == 'RELEASED':
        held, unknown = set(), set()
    elif life == 'OPEN':
        if base_at is None:
            state, _amb, maybe = replay(rows)
            held, unknown = {i for i in fenced if state.get(i)} - set(maybe), set(maybe)
        else:
            held, unknown = set(base_held), set()
            for r in rows[base_at + 1:]:
                e = r['event']
                if e in ('FENCED', 'REFENCED'):
                    held.add(r['id'])
                    unknown.discard(r['id'])
                elif e == 'LIFT_INTENT':
                    unknown.add(r['id'])
                elif e == 'RESTORED':
                    held.discard(r['id'])
                    unknown.discard(r['id'])
            held -= unknown
    else:
        held, unknown = set(fenced), set()
    return {'lifecycle': life, 'closure': closure, 'fenced': fenced, 'held': held - ambiguous, 'unknown': unknown,
            'ambiguous': ambiguous}


def unfence_open(rows):
    """An unfence started and not durably closed, or left uncontained: start
    control is not proven for this operation until `recover` puts every fence
    back.  A closing line without its COMMIT does not close.  JP-107 r9: a
    RECOVERED closure only stands while the live state still shows every fence
    of the operation in place; otherwise the operation is open again (e.g. the
    mode change was lost, or the closure line was visible but never synced)."""
    st = op_state(rows)
    if st['lifecycle'] == 'FENCED_CLOSED' and fenced_live(rows):
        return True  # the closure claims all fences back, the live state says otherwise: open again
    return st['lifecycle'] == 'OPEN'


def scan_ops(state_dir, registry_digest, exclude=None):
    """(fenced ids, open operations) over the state dir.  A journal of another
    registry, or one whose chain/operation id is broken, refuses.  An
    ambiguous intent (no FENCED line) counts as fenced for the expectation of
    every other operation (0000 expected), never as owned."""
    ids, opened = set(), []
    if not state_dir or not os.path.isdir(state_dir):
        return ids, opened
    for op in sorted(os.listdir(state_dir)):
        if op == exclude or not os.path.isfile(os.path.join(state_dir, op, 'journal.jsonl')):
            continue
        rows = Journal(state_dir, op, create=False).rows()
        need(rows and rows[0].get('event') == 'APPLY_START' and rows[0].get('registry_sha256') == registry_digest,
             'FOREIGN_JOURNAL_IN_STATE_DIR', operation=op)
        st = op_state(rows)
        if unfence_open(rows) or st['ambiguous']:
            opened.append(op)
        # expected 0000 for everyone else's readback: what this operation holds now, plus anything uncertain
        ids |= st['held'] | st['unknown'] | st['ambiguous']
    return ids, opened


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
    mine = [e for e in reg.get('retained', []) if e.get('argv') and os.path.realpath(e['argv'][-1]) == me]
    expect = {'node': os.path.realpath(reg.get('node') or ''), 'registry': os.path.realpath(registry_path), 'entries': {e['id'] for e in mine},
              'args': sys.argv[1:], 'allowed_args': [v for e in mine for v in e.get('allowed_args', [[]])],
              'registry_sha256': reg['_digest'], 'node_sha256': reg.get('node_sha256'),
              'wrapper_sha256': json.loads(Path(reg['package_dir'], 'seal.json').read_bytes())['artifacts'].get('shared-deploy-lock/deploy-staged.mjs')}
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
    need(not interrupted, 'OPEN_OPERATION_PRESENT', operations=interrupted)
    unconfirmed = reconfirm_recovered(reg, args.state_dir)
    need(not unconfirmed, 'RECOVERED_NOT_RECONFIRMED', operations=unconfirmed)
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
    up = lockcheck.ancestors()
    own_chain = frozenset(up[:up.index(held['holder_pid']) + 1])
    deadline = time.monotonic() + args.drain_timeout_s
    while True:
        busy, uncovered = {}, {}
        for e in fenced:
            hits, unseen = inflight(e, own_chain)
            if hits:
                busy[e['id']] = hits
            if unseen:
                uncovered[e['id']] = unseen
        transient = any(x['what'].endswith('during-check') for v in uncovered.values() for x in v)
        if not busy and not transient:
            break
        if time.monotonic() >= deadline:
            if busy:
                j.append(event='DRAIN_TIMEOUT', inflight=busy, uncovered=uncovered)
                raise Refused('DRAIN_TIMEOUT', inflight=busy, fenced=[e['id'] for e in fenced])
            break  # only transient gaps left: reported as incomplete below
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
    """The whole scope, proven before the first change: same registry digest, a
    registered batch, the pre-switch snapshot equal to the registry, and every
    intent one of that batch's fenceable entries at its snapshot identity and
    registered mode.  Returns (intents, snapshot)."""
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
    return intents, list(snap.values())


class Interrupted(BaseException):
    pass


def _raise_interrupted(signum, _frame):
    raise Interrupted(signum)


def refence(j, ids, intents):
    """Put back the fence on every directory in ids.  The bits are changed
    first; the journal line is best effort, so a journal failure never leaves
    a directory open."""
    by_id = {r['id']: r for r in intents}
    out = []
    for ident in ids:
        r = by_id[ident]
        # JP-107 r13: what happened to this inode in this run (bits changed, exact fsync outcome) is kept outside
        # the try, so a later failure (a readback fstat, say) never drops it from the result.
        changed, synced, sync_error = False, None, None
        try:
            fd = open_dir(r['dir'])
            try:
                st = os.fstat(fd)
                need((st.st_dev, st.st_ino) == (r['dev'], r['ino']), 'IDENTITY_CHANGED')
                if octal(st.st_mode) != '0000':
                    # The bits are about to change on this very inode: a readable handle of the same inode, opened
                    # before the change, lets the change itself be fsync'ed exactly (JP-107 r10).  If no readable
                    # handle can be had, the fence is still put back first (bits first) and the sync counts as failed.
                    # Any failure while getting or checking the readable handle only drops the exact fsync (the
                    # sync then counts as failed); the fence itself is still put back through the verified O_PATH fd.
                    rfd = None
                    try:
                        rfd = os.open(f'/proc/self/fd/{fd}', os.O_RDONLY | os.O_DIRECTORY)
                        rst = os.fstat(rfd)
                        if (rst.st_dev, rst.st_ino) != (st.st_dev, st.st_ino):
                            raise OSError(errno.ESTALE, 'readable handle is another inode')
                    except OSError as error:
                        if rfd is not None:
                            os.close(rfd)
                        rfd, sync_error = None, error.errno or 'READABLE_FD_CHECK'
                    try:
                        chmod_fd(fd, 0)
                        changed = True
                        synced = False
                        if rfd is not None:
                            try:
                                os.fsync(rfd)
                                synced = True
                            except OSError as error:
                                sync_error = error.errno
                    finally:
                        if rfd is not None:
                            os.close(rfd)
                need(octal(os.fstat(fd).st_mode) == '0000', 'REFENCE_READBACK')
            finally:
                os.close(fd)
            out.append({'id': ident, 'status': 'REFENCED', 'changed': changed, 'inode_fsync': synced,
                        **({'fsync_errno': sync_error} if synced is False else {})})
        except (OSError, Refused) as error:
            out.append({'id': ident, 'status': 'REFENCE_FAILED', 'error': getattr(error, 'code', None) or str(error),
                        'changed': changed, 'inode_fsync': synced,
                        **({'fsync_errno': sync_error} if changed and synced is not True else {})})
        try:
            j.append(event='REFENCED' if out[-1]['status'] == 'REFENCED' else 'REFENCE_FAILED', id=ident, error=out[-1].get('error'))
        except Exception:  # noqa: BLE001 - journal is evidence, the bits come first
            out[-1]['journal'] = 'NOT_WRITTEN'
    return out


def live_identity(snapshot, intents, owned_ids, lifted_ok=()):
    """Every directory of the batch snapshot (not only intents) before any
    change: same dev/ino, no link, and the bits expected for it -- 0000 where
    this operation owns the fence, the registered bits elsewhere (ids in
    lifted_ok may be either)."""
    intent_ids = {r['id'] for r in intents}
    for x in snapshot:
        st = os.lstat(x['dir'])
        need(stat.S_ISDIR(st.st_mode) and not stat.S_ISLNK(st.st_mode) and (st.st_dev, st.st_ino) == (x['dev'], x['ino']),
             'LIVE_IDENTITY_CHANGED', id=x['id'])
        got = octal(st.st_mode)
        if x['id'] in lifted_ok:
            need(got in ('0000', x['mode']), 'LIVE_MODE_UNEXPECTED', id=x['id'], got=got)
            continue
        want = '0000' if x['id'] in owned_ids else x['mode']
        need(got == want or (x['id'] not in intent_ids and got == x['mode']), 'LIVE_MODE_UNEXPECTED', id=x['id'], want=want, got=got)


def _syncfs(fd):
    """syncfs(2) on an opened descriptor; returns 0 or the errno.  (Linux >= 5.8 reports writeback errors.)"""
    import ctypes
    libc = ctypes.CDLL(None, use_errno=True)
    return 0 if libc.syncfs(fd) == 0 else (ctypes.get_errno() or -1)


def sync_bound(j, rows, back=()):
    """JP-107 r10: durability only counts for the inodes that actually carry the fences.
    * every inode whose bits changed in this run must have been fsync'ed itself without error (refence did it);
    * every fenced inode must live on a filesystem that is synced here: syncfs on its parent, accepted only when
      the parent is on the SAME device as the fenced inode (a fenced dir that is itself a mount root cannot be
      proven this way -> SYNC_SCOPE_NOT_PROVEN);
    * the journal's own filesystem is synced as well.
    Returns the failures (empty = synced)."""
    failures = [{'id': x['id'], 'reason': 'INODE_FSYNC_FAILED', 'errno': x.get('fsync_errno')}
                for x in back if x.get('changed') and x.get('inode_fsync') is not True]
    # JP-107 r13: a put-back that did not end confirmed leaves this run's sync of that inode unproven, whatever the
    # rest shows (its bits may have changed without the exact fsync being confirmed).
    failures += [{'id': x['id'], 'reason': 'REFENCE_NOT_CONFIRMED', 'error': x.get('error')}
                 for x in back if x.get('status') != 'REFENCED' and not (x.get('changed') and x.get('inode_fsync') is not True)]
    intents = {r['id']: r for r in rows if r['event'] == 'FENCE_INTENT'}
    synced = set()  # st_dev of filesystems whose syncfs, on an opened descriptor, returned 0 in this call

    def syncfs_fd(fd):
        dev = os.fstat(fd).st_dev
        if dev in synced:
            return None
        err = _syncfs(fd)
        if err:
            return err
        synced.add(dev)
        return None

    # the journal's filesystem, through an opened descriptor of the journal directory
    try:
        jfd = os.open(j.dir, os.O_RDONLY | os.O_DIRECTORY)
        try:
            err = syncfs_fd(jfd)
            if err:
                failures.append({'id': None, 'reason': 'JOURNAL_SYNCFS_FAILED', 'errno': err})
        finally:
            os.close(jfd)
    except OSError as error:
        failures.append({'id': None, 'reason': 'JOURNAL_SYNCFS_FAILED', 'errno': error.errno})
    # Every fenced inode: the descriptors themselves decide.  The target is opened (O_PATH, no follow) and must be
    # the recorded inode; the descriptor that is synced (its parent, opened O_RDONLY) must report the SAME st_dev as
    # the target descriptor, else the sync does not cover it (SYNC_SCOPE_NOT_PROVEN).  No path-level stat decides.
    for ident in sorted(op_state(rows)['fenced']):
        r = intents[ident]
        try:
            tfd = os.open(r['dir'], os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                tst = os.fstat(tfd)
                if (tst.st_dev, tst.st_ino) != (r['dev'], r['ino']):
                    failures.append({'id': ident, 'reason': 'SYNC_TARGET_IDENTITY'})
                    continue
                pfd = os.open(os.path.dirname(r['dir']), os.O_RDONLY | os.O_DIRECTORY)
                try:
                    if os.fstat(pfd).st_dev != tst.st_dev:
                        failures.append({'id': ident, 'reason': 'SYNC_SCOPE_NOT_PROVEN',
                                         'detail': 'the synced descriptor is on another filesystem than the fenced inode'})
                        continue
                    err = syncfs_fd(pfd)
                    if err:
                        failures.append({'id': ident, 'reason': 'SYNCFS_FAILED', 'errno': err})
                finally:
                    os.close(pfd)
            finally:
                os.close(tfd)
        except OSError as error:
            failures.append({'id': ident, 'reason': 'SYNC_UNREADABLE', 'errno': error.errno})
    return failures


def controlled_now(reg, rows):
    """Every fence of this operation, checked now from its own record: dir identity, bits 0000 and (non-root) a
    refused open of the entry's launch file.  Returns the entries not under control."""
    entries = {e['id']: e for e in all_entries(reg)}
    out = fenced_live(rows)
    bad = {x['id'] for x in out}
    for ident in sorted({r['id'] for r in rows if r['event'] == 'FENCED'} - bad):
        if os.geteuid() != 0 and probe_refused(entries[ident]) != 'START_REFUSED_EACCES':
            out.append({'id': ident, 'reason': 'START_POSSIBLE'})
    return out


def cmd_recover(reg, args):
    """Failure recovery: never lifts a fence.  From the operation's own trusted record (its FENCED lines and their
    FENCE_INTENT identities) it puts every fence back, then confirms, in this order, before it may close:
      1. every fence actually in control now (identity, 0000, non-root start refused);
      2. the filesystems holding the journal and the fenced dirs synced without error (syncfs);
      3. the full registered readback passes;
      4. the RECOVERED line and its COMMIT are written AND synced without any error.
    Anything short of that is a non-success that leaves the operation open, listing what is not under control.
    A RECOVERED closure is further only accepted while the live state still holds (unfence_open), and locked
    commands re-confirm it themselves (reconfirm_recovered) before they rely on it."""
    held = require_lock(reg, args.registry)
    j = Journal(args.state_dir, args.operation_id, create=False)
    rows = j.rows()
    try:
        intents, snapshot = bound_intents(reg, rows)
    except Refused as r:
        return {'status': 'RECOVER_REFUSED', 'code': r.code, 'detail': r.detail, 'fences': 'UNCHANGED'}
    st = op_state(rows)
    ambiguous = st['ambiguous']
    # Current ownership (op_state): a released operation holds nothing; otherwise every id it FENCED is its own and
    # must not be held by any other operation now.
    if st['lifecycle'] == 'RELEASED':
        return {'status': 'RECOVER_REFUSED', 'code': 'OPERATION_RELEASED', 'fences': 'UNCHANGED'}
    targets = sorted(st['fenced'] - ambiguous)
    claimed = sorted(set(targets) & active_fences(args.state_dir, reg['_digest'], exclude=args.operation_id))
    if claimed:
        return {'status': 'RECOVER_REFUSED', 'code': 'HELD_BY_ANOTHER_OPERATION', 'detail': {'ids': claimed}, 'fences': 'UNCHANGED'}
    live_identity(snapshot, intents, set(targets), lifted_ok=set(targets) | ambiguous)
    journal_problems = []
    # JP-107 r12: the recovery's start must be on record (written AND synced, no error) before any bit changes, so
    # that from the first change on, replay sees the operation OPEN and nothing relies on it until RECOVERED.  If it
    # cannot be recorded, nothing is changed and the run refuses (a visible-but-unsynced line still opens it).
    try:
        j.append(event='RECOVER_START', lock=held, targets=targets, ambiguous=sorted(ambiguous))
    except Exception as error:  # noqa: BLE001
        return {'status': 'RECOVER_REFUSED', 'code': 'RECOVER_START_NOT_RECORDED', 'detail': {'error': repr(error)},
                'fences': 'UNCHANGED'}
    back = refence(j, targets, intents)
    journal_problems += [{'line': 'REFENCED', 'id': x['id']} for x in back if x.get('journal') == 'NOT_WRITTEN']
    uncontrolled = controlled_now(reg, rows)
    sync_failures = sync_bound(j, rows, back)
    others = active_fences(args.state_dir, reg['_digest'], exclude=args.operation_id)
    try:
        readback = verify_all(reg, others | set(targets) | {a for a in ambiguous if octal(os.lstat(next(r['dir'] for r in intents if r['id'] == a)).st_mode) == '0000'})
    except Exception as error:  # noqa: BLE001
        readback = {'ok': False, 'error': repr(error)}
    # JP-107 r13: every put-back of this run must itself have ended REFENCED (bits read back 0000 on the verified fd)
    refence_failed = [x['id'] for x in back if x.get('status') != 'REFENCED']
    confirmed = not uncontrolled and not sync_failures and not refence_failed and readback['ok']
    journal = None
    if confirmed:
        with signals_deferred():
            journal = j.close(event='RECOVERED', refenced=back, readback_ok=True)
        # Only a fully written and synced closure (no error at all) confirms the recovery in this run.
        confirmed = journal == 'CLOSED'
    else:
        try:
            j.append(event='RECOVER_UNCONTAINED', refenced=back, readback_ok=readback['ok'], uncontrolled=uncontrolled,
                     sync_failures=sync_failures, refence_failed=refence_failed)
        except Exception as error:  # noqa: BLE001 - stays open either way
            journal_problems.append({'line': 'RECOVER_UNCONTAINED', 'error': repr(error)})
    if confirmed:
        status = 'RECOVERED_FENCES_KEPT'
    elif uncontrolled:
        status = 'RECOVER_UNCONTAINED'
    elif sync_failures:
        status = 'RECOVER_SYNC_FAILED'
    elif refence_failed:
        status = 'RECOVER_REFENCE_FAILED'
    elif not readback['ok']:
        status = 'RECOVER_READBACK_FAILED'
    else:
        status = 'RECOVER_NOT_CONFIRMED'  # closure not written+synced without error: the next locked run re-confirms
    return {'status': status, 'journal': journal, 'uncontrolled': uncontrolled, 'sync_failures': sync_failures,
            'journal_problems': journal_problems, 'refenced': back, 'ambiguous_intents': sorted(ambiguous), 'readback': readback}


def reconfirm_recovered(reg, state_dir, include=None):
    """Locked commands accept an operation whose closure claims all fences back (committed RECOVERED or
    UNFENCE_FAILED) only after re-doing the whole confirmation themselves: every fence in control now (identity,
    0000, non-root start refused), the sync bound to the fenced inodes' filesystems, and one full registered
    readback.  Returns the operations (and the readback) that do not re-confirm; the caller then refuses."""
    failed = []
    if not state_dir or not os.path.isdir(state_dir):
        return failed
    closed = []
    for op in sorted(os.listdir(state_dir)):
        if not os.path.isfile(os.path.join(state_dir, op, 'journal.jsonl')):
            continue
        j = Journal(state_dir, op, create=False)
        rows = j.rows()
        if op_state(rows)['lifecycle'] != 'FENCED_CLOSED':
            continue
        closed.append(op)
        bad = controlled_now(reg, rows)
        sync = sync_bound(j, rows)
        if bad or sync:
            failed.append({'operation': op, 'uncontrolled': bad, 'sync_failures': sync})
    if closed and not failed:
        readback = verify_all(reg, active_fences(state_dir, reg['_digest']))
        if not readback['ok']:
            failed.append({'operations': closed, 'readback': 'FAILED',
                           'entries': [e for e in readback['entries'] if 'error' in e],
                           'others': [o for o in readback['preserved_timers_retained'] if o['status'] != 'UNCHANGED']})
    return failed


def cmd_unfence(reg, args):
    """Owner-approved removal of start control (the reverse of apply).  Not a
    recovery step.  Refuses while anything about this operation is unclear
    (open/uncontained run, intent without outcome, live identity), journals
    each lift before its bits change, and on any failure, signal or
    interruption puts every lifted fence back; if that is incomplete the
    operation stays open (UNFENCE_UNCONTAINED) until `recover` succeeds."""
    held = require_lock(reg, args.registry)
    j = Journal(args.state_dir, args.operation_id, create=False)
    rows = j.rows()
    need(rows, 'NOT_AN_APPLY_OPERATION')
    need(not is_unfenced(rows), 'ALREADY_UNFENCED')
    def refuse(code, **detail):
        j.append(event='UNFENCE_REFUSED', code=code)
        return {'status': 'UNFENCE_REFUSED', 'code': code, 'detail': detail, 'fences': 'KEPT'}
    if unfence_open(rows):
        return refuse('OPEN_RUN_RECOVER_FIRST')
    # JP-107 r12: an unconfirmed operation anywhere in the state dir (an unfinished recovery or unfence) holds back
    # every unfence, not only its own.
    _held, opened = scan_ops(args.state_dir, reg['_digest'])
    if opened:
        return refuse('OPEN_OPERATION_PRESENT', operations=opened)
    unconfirmed = reconfirm_recovered(reg, args.state_dir)
    if unconfirmed:
        return refuse('RECOVERED_NOT_RECONFIRMED', operations=unconfirmed)
    try:
        intents, snapshot = bound_intents(reg, rows)
    except Refused as r:
        return refuse(r.code, **r.detail)
    state, ambiguous, _maybe = replay(rows)
    if ambiguous:
        return refuse('INTENT_WITHOUT_OUTCOME', ids=sorted(ambiguous))
    owned = [r for r in intents if r['id'] in op_state(rows)['held']]
    owned_ids = {r['id'] for r in owned}
    try:
        live_identity(snapshot, intents, owned_ids)
    except (Refused, OSError) as error:
        return refuse(getattr(error, 'code', None) or str(error))
    others = active_fences(args.state_dir, reg['_digest'], exclude=args.operation_id)
    pre = verify_all(reg, others | owned_ids)
    if not pre['ok']:
        return refuse('PRECHECK_FAILED', precheck=pre)
    j.append(event='UNFENCE_START', lock=held, owned=sorted(owned_ids))
    lifting, failure, readback, stage = [], None, None, 'LIFT'
    old = {s_: signal.signal(s_, _raise_interrupted) for s_ in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT)}
    try:
        for r in reversed(owned):
            j.append(event='LIFT_INTENT', id=r['id'])
            lifting.append(r['id'])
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
    except (Exception, Interrupted) as error:  # noqa: BLE001 - any failure puts the fences back
        failure = {'stage': stage, 'error': getattr(error, 'code', None) or repr(error)}
    finally:
        for s_, h in old.items():
            signal.signal(s_, h)
    if failure is None:
        # Closure: decided from what is visible (Journal.close), with signals deferred past the decision.
        with signals_deferred():
            outcome = j.close(event='UNFENCED', restored=lifting)
        if outcome != 'NOT_CLOSED':
            return {'status': 'UNFENCED', 'journal': outcome, 'restored': lifting, 'readback': readback}
        failure = {'stage': 'FINALIZE', 'error': 'UNFENCED_NOT_COMMITTED'}
    back = refence(j, lifting, intents)
    complete = all(x['status'] == 'REFENCED' for x in back)
    # Closing needs the whole registered world back as it was before this unfence: every lifted fence put back
    # AND a fresh full readback (all of this operation's fences expected 0000 again) passing.
    after = None
    if complete:
        try:
            after = verify_all(reg, others | owned_ids)
        except Exception as error:  # noqa: BLE001
            after = {'ok': False, 'error': repr(error)}
    closed = complete and after is not None and after['ok']
    reason = failure['stage'] + '_FAILED' + ('_REFENCED' if complete else '_REFENCE_INCOMPLETE') + ('' if closed or not complete else '_READBACK_AFTER_REFENCE_FAILED')
    # Not closed: the operation stays open; apply refuses, verify fails, recover retries.
    if closed:
        with signals_deferred():
            outcome = j.close(event='UNFENCE_FAILED', reason=reason, failure=failure, refenced=back, readback_after_refence_ok=True)
        if outcome == 'NOT_CLOSED':
            closed = False
            reason += '_JOURNAL_NOT_COMMITTED'
    else:
        try:
            j.append(event='UNFENCE_UNCONTAINED', reason=reason, failure=failure, refenced=back,
                     readback_after_refence_ok=None if after is None else after['ok'])
        except Exception:  # noqa: BLE001 - stays open either way
            reason += '_JOURNAL_NOT_WRITTEN'
    return {'status': 'UNFENCE_FAILED' if closed else 'UNFENCE_UNCONTAINED', 'reason': reason, 'failure': failure,
            'refenced': back, 'readback': readback, 'readback_after_refence': after}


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
    ap.add_argument('command', choices=['apply', 'recover', 'unfence', 'verify'])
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
            out['open_operations'] = interrupted
            # each operation's current lifecycle (op_state), read only
            out['operations'] = {}
            if args.state_dir and os.path.isdir(args.state_dir):
                for op in sorted(os.listdir(args.state_dir)):
                    if os.path.isfile(os.path.join(args.state_dir, op, 'journal.jsonl')):
                        out['operations'][op] = op_state(Journal(args.state_dir, op, create=False).rows())['lifecycle']
            out['ok'] = out['ok'] and not interrupted
            out['status'] = 'VERIFIED' if out['ok'] else 'VERIFY_FAILED'
        else:
            need(args.state_dir and args.operation_id, 'USAGE')
            if args.command == 'apply':
                need(args.batch is not None, 'USAGE')
                out = cmd_apply(reg, args)
            elif args.command == 'recover':
                out = cmd_recover(reg, args)
            else:
                out = cmd_unfence(reg, args)
    except Refused as r:
        out = {'status': 'REFUSED', 'code': r.code, 'detail': r.detail}
    except OSError as error:
        out = {'status': 'FAILED', 'code': 'OS_ERROR', 'detail': {'error': error.strerror, 'path': error.filename}}
    out['elapsed_ms'] = (time.monotonic_ns() - t0) / 1e6
    print(json.dumps(out, ensure_ascii=False, default=str))
    if out['status'] == 'FENCED_DRAIN_INCOMPLETE':
        return 4  # fences in place, drain not proven: not a success
    return 0 if out['status'] in ('APPLIED', 'RECOVERED_FENCES_KEPT', 'UNFENCED', 'VERIFIED') else 3  # RECOVER_* other: 3


if __name__ == '__main__':
    sys.exit(main())
