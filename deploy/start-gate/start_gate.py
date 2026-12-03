#!/usr/bin/env python3
"""JP-108 interruption-safe start gate for retired legacy entries.  FIXTURE ONLY, NOT A DEPLOY TOOL (candidate, NO-GO).

Design: docs/reviews/jp108-interruption-safe-start-gate.md.  Interface reference only (never imported, never run,
never modified): JP-107 #199 `deploy/shared-deploy-lock/fence.py` (Journal, active_fences, cmd_recover, cmd_unfence,
syncfs_paths, verify_all) and `deploy-staged.mjs` at Git 01cbfa48.

Roles, each a separate OS process (Linux only; every other platform refuses, fail closed):
  serve     the supervisor.  The ONLY component that can admit a start.  Default deny: a fresh process admits
            nothing until it has itself confirmed a batch (confirm), and that confirmation lives in its memory only,
            so a restart (or a crash) of the supervisor denies everything again.  Admissions and closes are handled
            by one single-threaded accept loop (one serialization boundary).
  run       the start shim every managed entry is started through (manual and scheduled alike).  It takes a shared
            flock on the batch run lock BEFORE asking, starts the work only on GRANTED, passes the run lock to the
            whole work chain, waits for the whole chain (child subreaper, ECHILD) and writes a receipt.
  hold      stand-in for the lock-holding wrapper (NOT deploy-staged.mjs): takes podcast/data/.production-tick.lock
            with the production-lock.mjs contract (create-exclusive, 0600, "<pid>\\n"), runs one child, and releases
            the lock only after it proved the whole child chain ended; otherwise the lock is left in place.
  op        stand-in for the state-changing operation (apply / recover / unfence / confirm).  Must be the direct child
            of the lock holder.  Closes the batch at the gate and drains it before its first write; never opens.
  coverage  read-only classification of entries and the six timers (what is gated, what is not).

Faults (fixture only): JP108_FIXTURE_FAULTS='{"<site>": "EIO"|"ENOSPC"|"SHORT"|"CRASH"|"SLOW"}' makes the named
site fail, the process die or (SLOW) wait 3 s.  No fault can make anything succeed.
Nothing here reads credentials, touches a production path or a timer, clears a lock or deletes an original.
"""
import sys
sys.dont_write_bytecode = True
import argparse, ctypes, errno, fcntl, hashlib, json, os, secrets, select, signal, socket, stat, struct, subprocess, time

SCHEMA = 'jp108-start-gate-fixture/v1'
MARKER = '.jp108-fixture'
LOCK_REL = os.path.join('podcast', 'data', '.production-tick.lock')
EXIT = dict(OK=0, DRAIN_INCOMPLETE=4, USAGE=64, REFUSED=65, UNAVAILABLE=69, CHAIN_UNPROVEN=72, BUSY=75, DENIED=77)
OPEN_EVENTS = ('APPLY_START', 'UNFENCE_START', 'RECOVER_START', 'CLOSE_UNCONFIRMED')
CLOSE_EVENTS = ('APPLIED', 'UNFENCED', 'RECOVERED')
LINUX = sys.platform.startswith('linux')


class Refused(Exception):
    def __init__(self, code, **detail):
        super().__init__(code)
        self.code = code
        self.detail = detail


def need(ok, code, **detail):
    if not ok:
        raise Refused(code, **detail)


def emit(**row):
    print(json.dumps(row, ensure_ascii=False, default=str), flush=True)


# ---------------------------------------------------------------- fault-injectable I/O (failures only)

class IO:
    def __init__(self):
        raw = os.environ.get('JP108_FIXTURE_FAULTS', '')
        self.faults = json.loads(raw) if raw else {}
        self.fired = []

    def _fault(self, site):
        kind = self.faults.get(site)
        if kind is None:
            return None
        if kind == 'CRASH':
            os.kill(os.getpid(), signal.SIGKILL)
        if kind == 'SLOW':  # delay only (lets a test end the other side meanwhile); never makes anything succeed
            time.sleep(3)
            return None
        self.fired.append(site)
        if kind in ('EIO', 'ENOSPC'):
            code = getattr(errno, kind)
            raise OSError(code, os.strerror(code) + ' (fixture fault %s)' % site)
        return kind

    def crash_point(self, site):
        self._fault(site)

    def write_all(self, fd, data, site):
        """One write of the whole line.  SHORT writes half and raises; ENOSPC raises before writing."""
        if self._fault(site) == 'SHORT':
            os.write(fd, data[:max(1, len(data) // 2)])
            raise OSError(errno.EIO, 'short write (fixture fault %s)' % site)
        n = os.write(fd, data)
        if n != len(data):
            raise OSError(errno.EIO, 'short write %d/%d' % (n, len(data)))

    def fsync(self, fd, site):
        self._fault(site)
        os.fsync(fd)

    def syncfs(self, fd, site):
        self._fault(site)
        libc = ctypes.CDLL(None, use_errno=True)
        if not hasattr(libc, 'syncfs'):
            raise OSError(errno.ENOSYS, 'syncfs unavailable')
        if libc.syncfs(fd) != 0:
            e = ctypes.get_errno()
            raise OSError(e, os.strerror(e))

    def read_file(self, path, site):
        self._fault(site)
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        try:
            need(stat.S_ISREG(os.fstat(fd).st_mode), 'NOT_REGULAR', path=path)
            chunks = []
            while True:
                b = os.read(fd, 1 << 20)
                if not b:
                    return b''.join(chunks)
                chunks.append(b)
        finally:
            os.close(fd)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def complete_lines(data):
    """Only newline-terminated lines exist (a torn tail is not a line); writers cut a torn tail before appending."""
    return [x for x in data.split(b'\n')[:-1] if x]


def append_line(io, path, row, site, crash_site=None, rollback=False):
    """Append one JSON line: cut a torn tail, write the whole line, fsync the file, fsync the directory.  Any error
    raises; the caller decides from what is visible afterwards.

    rollback=True is for POSITIVE records (FINISHED, confirmation) that must never count unless this call fully
    succeeded: on any write or sync error the file is cut back to its size before this append, so the record is not
    visible to any reader.  The raised error carries `rolled_back` (False if the cut itself failed; callers then
    keep the record refused in memory).  Pessimistic records (grant, pending, suspect) keep their visible line."""
    data = (json.dumps(row, ensure_ascii=False, sort_keys=True) + '\n').encode()
    fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    keep = None
    try:
        whole = b''
        while True:
            b = os.read(fd, 1 << 20)
            if not b:
                break
            whole += b
        keep = whole.rfind(b'\n') + 1
        if keep != len(whole):
            os.ftruncate(fd, keep)
        os.lseek(fd, keep, os.SEEK_SET)
        io.write_all(fd, data, 'write:' + site)
        if crash_site:
            io.crash_point(crash_site)
        io.fsync(fd, 'fsync:' + site)
        dfd = os.open(os.path.dirname(path), os.O_RDONLY | os.O_DIRECTORY)
        try:
            io.fsync(dfd, 'fsync:' + site + '-dir')
        finally:
            os.close(dfd)
    except OSError as error:
        error.rolled_back = False
        if rollback and keep is not None:
            try:
                os.ftruncate(fd, keep)
                error.rolled_back = os.fstat(fd).st_size == keep
                try:
                    os.fsync(fd)
                except OSError:
                    pass  # visibility is what readers decide on; the cut is already in effect
            except OSError:
                pass
        raise
    finally:
        os.close(fd)
    return data[:-1]


def read_lines(io, path, site='read:lines'):
    if not os.path.lexists(path):
        return []
    return complete_lines(io.read_file(path, site))


# ---------------------------------------------------------------- fixture registry, trust anchor, approvals

def under(root, rel):
    """A registered path: relative, no '..', no link on the way (the real path equals the joined path)."""
    need(isinstance(rel, str) and rel and not os.path.isabs(rel) and '..' not in rel.split('/'), 'PATH_NOT_RELATIVE', path=rel)
    p = os.path.join(root, rel)
    need(os.path.realpath(p) == p, 'PATH_HAS_LINK', path=rel)
    return p


def fixture_root(path):
    root = os.path.realpath(path)
    need(os.path.isfile(os.path.join(root, MARKER)) and not os.path.islink(os.path.join(root, MARKER)), 'NOT_A_FIXTURE', root=root)
    return root


def trusted_file(io, path, trusted_uid):
    st = os.lstat(path)
    need(stat.S_ISREG(st.st_mode) and st.st_uid == trusted_uid and not st.st_mode & 0o022, 'TRUST_FILE_IDENTITY', path=path)
    return io.read_file(path, 'read:trusted')


def load_registry(io, root):
    """Registry bytes from one no-follow read; valid only with the trust anchor for exactly that digest."""
    data = io.read_file(os.path.join(root, 'registry.json'), 'read:registry')
    digest = sha256(data)
    reg = json.loads(data)
    need(reg.get('schema') == SCHEMA, 'REGISTRY_SCHEMA')
    anchor = os.path.join(root, 'trusted', 'registry-%s.anchor' % digest)
    try:
        body = trusted_file(io, anchor, reg['trusted_uid'])
    except FileNotFoundError:
        raise Refused('REGISTRY_ANCHOR_MISSING', registry_sha256=digest)
    need(body.strip() == digest.encode(), 'REGISTRY_ANCHOR_MISMATCH')
    reg['_digest'] = digest
    pkg = io.read_file(under(root, reg['package']['path']), 'read:package')
    need(sha256(pkg) == reg['package']['sha256'], 'PACKAGE_MISMATCH')
    reg['_package'] = reg['package']['sha256']
    return reg


def approval(io, root, reg, operation_id, action, batch):
    """Owner approval for exactly this operation, action, batch, registry and package (fixture: trusted uid = own)."""
    path = os.path.join(root, 'trusted', 'approve-%s-%s.json' % (operation_id, action))
    try:
        body = json.loads(trusted_file(io, path, reg['trusted_uid']))
    except FileNotFoundError:
        raise Refused('OWNER_APPROVAL_MISSING', operation_id=operation_id, action=action)
    want = {'operation_id': operation_id, 'action': action, 'batch': batch,
            'registry_sha256': reg['_digest'], 'package_sha256': reg['_package']}
    need({k: body.get(k) for k in want} == want, 'OWNER_APPROVAL_MISMATCH', want=want)
    return body


def entries(reg, batch=None):
    return [e for e in reg['entries'] if batch is None or e['batch'] == batch]


def entry(reg, ident):
    for e in reg['entries']:
        if e['id'] == ident:
            return e
    raise Refused('UNKNOWN_ENTRY', entry=ident)


def octal(mode):
    return format(stat.S_IMODE(mode), '04o')


# ---------------------------------------------------------------- process facts (Linux /proc)

def ppid_of(pid):
    with open('/proc/%d/stat' % pid, 'rb') as f:
        data = f.read()
    return int(data[data.rindex(b')') + 2:].split()[1])


def has_open(pid, dev, ino):
    for n in os.listdir('/proc/%d/fd' % pid):
        try:
            st = os.stat('/proc/%d/fd/%s' % (pid, n))
        except OSError:
            continue
        if (st.st_dev, st.st_ino) == (dev, ino):
            return True
    return False


def lock_path(root, reg):
    return os.path.join(under(root, reg['runtime_root']), LOCK_REL)


def lock_held_by(io, root, reg, holder):
    """The common lock exists with the production-lock contract, names `holder`, is owned by the registered owner and
    `holder` itself has that very inode open.  Returns the lock identity."""
    p = lock_path(root, reg)
    try:
        st = os.lstat(p)
    except FileNotFoundError:
        raise Refused('LOCK_NOT_HELD')
    need(stat.S_ISREG(st.st_mode) and octal(st.st_mode) == '0600' and st.st_uid == reg['owner_uid'], 'LOCK_IDENTITY')
    need(io.read_file(p, 'read:lock') == b'%d\n' % holder, 'LOCK_HOLDER_MISMATCH', holder=holder)
    need(has_open(holder, st.st_dev, st.st_ino), 'LOCK_NOT_OPEN_BY_HOLDER', holder=holder)
    return {'path': p, 'dev': st.st_dev, 'ino': st.st_ino, 'holder': holder}


def holds_shared_flock(pid, ino):
    """/proc/locks shows a FLOCK READ lock taken by `pid` on inode `ino` (device column not compared: it is the
    superblock device, which can differ from st_dev on some file systems)."""
    with open('/proc/locks') as f:
        for line in f:
            parts = line.split()
            if '->' in parts:
                continue
            if len(parts) >= 6 and parts[1] == 'FLOCK' and parts[3] == 'READ' and parts[4] == str(pid) \
                    and parts[5].rsplit(':', 1)[-1] == str(ino):
                return True
    return False


def set_subreaper():
    libc = ctypes.CDLL(None, use_errno=True)
    need(libc.prctl(36, 1, 0, 0, 0) == 0, 'SUBREAPER_UNAVAILABLE')  # PR_SET_CHILD_SUBREAPER


def wait_whole_chain(child):
    """Wait for the child, then for every orphaned descendant re-parented to us (subreaper) until ECHILD."""
    _, status = os.waitpid(child.pid, 0)
    child.returncode = os.waitstatus_to_exitcode(status)
    while True:
        try:
            os.wait()
        except ChildProcessError:
            return child.returncode


def run_lock_path(root, batch):
    return os.path.join(root, 'gate', 'run-%d.lock' % batch)


def receipt_dir(root, uid):
    """Receipts of one caller account live in a directory that account owns (it must open it to fsync it)."""
    return os.path.join(root, 'gate', 'receipts', str(uid))


def rd_children(pid, tid):
    try:
        with open('/proc/%d/task/%s/children' % (pid, tid)) as f:
            return [int(x) for x in f.read().split()]
    except FileNotFoundError:
        return []


def exited(pidfd):
    """A pidfd becomes readable once its process has exited (Linux >= 5.3); the pid can never be reused under it."""
    p = select.poll()
    p.register(pidfd, select.POLLIN)
    return bool(p.poll(0))


# ---------------------------------------------------------------- operation journal (same contract as JP-107 Journal)

class Journal:
    def __init__(self, io, root, operation_id, create=False, owner_uid=None):
        need(operation_id.replace('-', '').isalnum(), 'OPERATION_ID')
        self.io, self.op = io, operation_id
        self.owner = os.getuid() if owner_uid is None else owner_uid  # readers of another uid pass the registry owner
        self.dir = os.path.join(root, 'state', operation_id)
        if create:
            os.mkdir(self.dir, 0o700)  # an operation id is used once
        self.path = os.path.join(self.dir, 'journal.jsonl')

    def rows(self):
        need(os.path.isfile(self.path) and not os.path.islink(self.path), 'JOURNAL_MISSING', operation=self.op)
        st = os.lstat(self.path)
        need(st.st_uid == self.owner and octal(st.st_mode) in ('0600', '0640'), 'JOURNAL_IDENTITY')
        rows, prev = [], ''
        for line in read_lines(self.io, self.path, 'read:journal'):
            row = json.loads(line)
            need(row.get('prev') == prev, 'JOURNAL_CHAIN_BROKEN', operation=self.op)
            need(row.get('operation_id') == self.op, 'JOURNAL_OPERATION_MISMATCH')
            prev = sha256(line)
            row['_hash'] = prev
            rows.append(row)
        return rows

    def append(self, crash_site=None, site='journal', **row):
        rows = self.rows() if os.path.exists(self.path) else []
        row = {'operation_id': self.op, 'prev': rows[-1]['_hash'] if rows else '', 'at': time.time(), **row}
        line = append_line(self.io, self.path, row, site, crash_site)
        return sha256(line)

    def close(self, crash_site=None, **row):
        """Closing line then COMMIT naming it.  CLOSED only if every write and sync succeeded.  On any error after the
        closing line it tries to append CLOSE_UNCONFIRMED (an open event: recover first).  Decided from what is visible."""
        try:
            h = self.append(site='journal-close', **row)
        except Exception:  # noqa: BLE001
            return self._unconfirmed('CLOSING_LINE_FAILED')
        try:
            self.append(crash_site=crash_site, site='journal-commit', event='COMMIT', of=h, commits=row['event'])
            return 'CLOSED'
        except Exception:  # noqa: BLE001
            return self._unconfirmed('COMMIT_FAILED')

    def _unconfirmed(self, why):
        try:
            self.append(site='journal-unconfirmed', event='CLOSE_UNCONFIRMED', reason=why)
            return 'NOT_CLOSED'
        except Exception:  # noqa: BLE001
            try:
                st = journal_state(self.rows())
            except Exception:  # noqa: BLE001
                return 'NOT_CLOSED'
            return 'NOT_CLOSED' if st['open'] else 'CLOSED_UNCONFIRMED'


def journal_state(rows):
    """open: the last open/close event is an open one, or a closing line without its COMMIT.  fenced / maybe_lifted:
    replay of FENCED/REFENCED (on), LIFT_INTENT (maybe off) and RESTORED (off)."""
    committed = {r.get('of') for r in rows if r['event'] == 'COMMIT'}
    last, closure, fenced, maybe, ambiguous, intents = None, None, set(), set(), set(), {}
    released = set()  # entries whose last event, since the last UNFENCE_START, is RESTORED (current ownership: lifted by us)
    for r in rows:
        e = r['event']
        if e == 'UNFENCE_START':
            released = set()
        if 'id' in r and e in ('FENCE_INTENT', 'FENCED', 'REFENCED', 'LIFT_INTENT'):
            released.discard(r['id'])
        if e == 'RESTORED':
            released.add(r['id'])
        if e in OPEN_EVENTS:
            last, closure = 'open', None
        elif e in CLOSE_EVENTS:
            if r['_hash'] in committed:
                last, closure = e, r
            else:
                last, closure = 'open', None
        elif e == 'FENCE_INTENT':
            intents[r['id']] = r
            ambiguous.add(r['id'])
        elif e in ('FENCED', 'REFENCED'):
            fenced.add(r['id'])
            ambiguous.discard(r['id'])
            maybe.discard(r['id'])
        elif e == 'LIFT_INTENT':
            maybe.add(r['id'])
        elif e == 'RESTORED':
            fenced.discard(r['id'])
            maybe.discard(r['id'])
    return {'open': last == 'open' or last is None, 'last_closure': closure['event'] if closure else None,
            'closure_hash': closure['_hash'] if closure else None, 'fenced': fenced, 'maybe_lifted': maybe, 'released': released,
            'ambiguous': ambiguous, 'intents': intents, 'batch': rows[0].get('batch') if rows else None,
            'registry_sha256': rows[0].get('registry_sha256') if rows else None,
            'seq': rows[0].get('seq') if rows else None,
            'first': rows[0]['event'] if rows else None}


def all_ops(io, root, owner_uid=None):
    out = {}
    sd = os.path.join(root, 'state')
    for op in sorted(os.listdir(sd)) if os.path.isdir(sd) else []:
        if os.path.isfile(os.path.join(sd, op, 'journal.jsonl')):
            out[op] = journal_state(Journal(io, root, op, owner_uid=owner_uid).rows())
    return out


def superseded(ops, op, ids):
    """Entries among ids that a NEWER operation (higher ownership sequence, allocated under the common lock) has ever
    taken an intent on.  Ownership is decided in event order across operations: once a newer operation took an entry,
    an older operation never acts on it again (neither recover, unfence nor confirm), whatever its own journal says."""
    mine = ops[op]['seq'] if op in ops else None
    need(isinstance(mine, int), 'OPERATION_SEQ_MISSING', operation=op)
    return sorted({i for o, s in ops.items() if o != op and isinstance(s['seq'], int) and s['seq'] > mine
                   for i in set(s['intents']) & set(ids)})


def next_seq(ops):
    seqs = [s['seq'] for s in ops.values()]
    need(all(isinstance(x, int) for x in seqs) and len(set(seqs)) == len(seqs), 'OPERATION_SEQ_INCONSISTENT')
    return max(seqs, default=0) + 1


def held_by_others(ops, op, ids):
    """Entries among ids that another operation currently holds (fenced, maybe lifted or intent without outcome).
    By construction an entry has at most one holder: apply and recover refuse an entry held by someone else."""
    return sorted({i for o, s in ops.items() if o != op for i in (s['fenced'] | s['maybe_lifted'] | s['ambiguous']) & set(ids)})


def expected_fenced(ops):
    """Entries every journal says are (or may be) fenced now: they must read 0000 (or be ambiguous)."""
    ids = set()
    for st in ops.values():
        ids |= st['fenced'] | st['maybe_lifted'] | st['ambiguous']
    return ids


# ---------------------------------------------------------------- full readback

def readback(io, root, reg, ops, batch_identities=None):
    """Read-only comparison of the whole registered world.  Entries expected fenced must be 0000; every other entry
    must have its registered mode and file digests.  batch_identities pins (dev, ino) of the batch dirs to the
    journal's FENCE_INTENT identity.  SAT + dependencies, preserved originals and the six timers by digest."""
    fenced = expected_fenced(ops)
    rows, ok = [], True
    for e in entries(reg):
        row = {'id': e['id']}
        try:
            d = under(root, e['dir'])
            st = os.lstat(d)
            need(stat.S_ISDIR(st.st_mode), 'ENTRY_NOT_DIR', id=e['id'])
            if batch_identities and e['id'] in batch_identities:
                need([st.st_dev, st.st_ino] == batch_identities[e['id']], 'ENTRY_IDENTITY_CHANGED', id=e['id'])
            if e['id'] in fenced:
                need(octal(st.st_mode) == '0000', 'ENTRY_NOT_FENCED', id=e['id'], mode=octal(st.st_mode))
                row['state'] = 'FENCED'
            else:
                need(octal(st.st_mode) == e['mode'], 'ENTRY_MODE', id=e['id'], mode=octal(st.st_mode))
                for name, want in sorted(e['files'].items()):
                    need(sha256(io.read_file(os.path.join(d, name), 'read:readback')) == want, 'ENTRY_FILE_CHANGED', id=e['id'], file=name)
                row['state'] = 'REGISTERED'
        except (Refused, OSError) as error:
            ok = False
            row['error'] = getattr(error, 'code', None) or repr(error)
        rows.append(row)
    others = []
    for kind in ('sat', 'preserved', 'timers'):
        for item in reg[kind]:
            try:
                need(sha256(io.read_file(under(root, item['path']), 'read:readback')) == item['sha256'], 'CHANGED')
                others.append({'kind': kind, 'path': item['path'], 'status': 'UNCHANGED'})
            except (Refused, OSError) as error:
                ok = False
                others.append({'kind': kind, 'path': item['path'], 'status': getattr(error, 'code', None) or repr(error)})
    need(len(reg['timers']) == 6, 'TIMER_SET_NOT_SIX')
    return {'ok': ok, 'entries': rows, 'others': others}


def sync_targets(paths, stat_fn=os.stat):
    """One path per distinct file system among `paths` (syncfs flushes a whole file system)."""
    seen, out = set(), []
    for p in paths:
        dev = stat_fn(p).st_dev
        if dev not in seen:
            seen.add(dev)
            out.append(p)
    return out


def sync_all(io, journal_file, dirs, stat_fn=os.stat, report=None):
    """fsync the journal file and every directory (inode mode changes, directory entries), then syncfs once per file
    system holding any of them.  Returns the failures; the step is confirmed only with no failure at all."""
    failures = []
    for label, path, flags in [('journal', journal_file, os.O_RDONLY)] + [('dir', d, os.O_RDONLY | os.O_DIRECTORY) for d in dirs]:
        try:
            fd = os.open(path, flags | os.O_NOFOLLOW)
            try:
                io.fsync(fd, 'fsync:sync-' + label)
                if report is not None:
                    report.append({'step': 'fsync', 'path': path})
            finally:
                os.close(fd)
        except OSError as error:
            failures.append({'step': 'fsync', 'path': path, 'errno': error.errno})
    for p in sync_targets([os.path.dirname(journal_file)] + list(dirs), stat_fn):
        try:
            fd = os.open(p, os.O_RDONLY | os.O_DIRECTORY)
            try:
                io.syncfs(fd, 'syncfs')
                if report is not None:
                    report.append({'step': 'syncfs', 'path': p, 'dev': os.fstat(fd).st_dev})
            finally:
                os.close(fd)
        except OSError as error:
            failures.append({'step': 'syncfs', 'path': p, 'errno': error.errno})
    return failures


# ---------------------------------------------------------------- supervisor

def peer_cred(conn):
    pid, uid, gid = struct.unpack('3i', conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize('3i')))
    return pid, uid


def ask(root, request, timeout=30.0):
    """One request to the supervisor.  Any failure to reach it is reported as UNAVAILABLE (callers deny)."""
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(timeout)
    try:
        s.connect(os.path.join(root, 'gate', 's.sock'))
        s.sendall(json.dumps(request).encode() + b'\n')
        buf = b''
        while not buf.endswith(b'\n'):
            b = s.recv(65536)
            if not b:
                break
            buf += b
        return json.loads(buf)
    except (OSError, ValueError) as error:
        return {'status': 'UNAVAILABLE', 'error': repr(error)}
    finally:
        s.close()


class Supervisor:
    """One supervisor per fixture (exclusive flock on gate/supervisor.lock for its whole life).  Open batches and
    pending admissions live in this process only: a restart or crash denies everything again."""

    def __init__(self, root):
        self.io = IO()
        self.root = root
        self.boot = secrets.token_hex(16)
        self.open = {}        # batch -> confirmation record (this process only)
        self.pending = {}     # admission -> grant, admitted but not yet started (this process only)
        self.suspect = set()  # (operation, closure hash) whose durability could not be confirmed
        self.not_durable = set()  # admissions / attempts whose positive record failed (kept refused even if visible)
        self.shims = {}  # admission -> pidfd of the shim that started it (this process only)
        self.gate = os.path.join(root, 'gate')
        os.makedirs(os.path.join(self.gate, 'receipts'), exist_ok=True)
        # role layout (design §5): the supervisor runs as the owner account; caller accounts only traverse gate/ and
        # keep their receipts in gate/receipts/<uid>/, a directory they own
        os.chmod(self.gate, 0o711)
        os.chmod(os.path.join(self.gate, 'receipts'), 0o711)
        self.uid = os.getuid()

    # durable gate records --------------------------------------------------
    def _records(self, name):
        return [json.loads(x) for x in read_lines(self.io, os.path.join(self.gate, name), 'read:gate')]

    def _receipt_file(self, reg, grant):
        """The shim's receipt of exactly this admission, or None: a regular file in the caller's own receipt dir, both
        owned by the caller uid and not group/other writable, holding one complete JSON line that matches the grant
        and says the whole chain ended (ECHILD).  Returns its SHA-256."""
        d = receipt_dir(self.root, reg['caller_uid'])
        p = os.path.join(d, grant['admission'] + '.done')
        try:
            dst, st = os.lstat(d), os.lstat(p)
            for x in (dst, st):
                if x.st_uid != reg['caller_uid'] or x.st_mode & 0o022:
                    return None
            if not stat.S_ISDIR(dst.st_mode) or not stat.S_ISREG(st.st_mode):
                return None
            data = self.io.read_file(p, 'read:receipt')
            lines_ = complete_lines(data)
            if len(lines_) != 1 or not data.endswith(b'\n'):
                return None
            r = json.loads(lines_[0])
        except (OSError, ValueError, Refused):
            return None
        ok = all(r.get(k) == grant[k] for k in ('admission', 'boot', 'entry', 'batch')) \
            and r.get('chain') == 'ECHILD' and isinstance(r.get('exit'), int)
        return sha256(data) if ok else None

    def _unfinished(self, reg, batch):
        """Started admissions of this batch (any supervisor boot) not FINISHED: no FINISHED record of the supervisor, or
        the receipt it names is no longer there unchanged.  FINISHED is written only after the shim reported that its
        receipt file AND its directory entry were synced, and the supervisor synced both again itself.  A visible
        .done whose directory sync failed, or whose shim died before reporting, never counts."""
        finished = {r['admission']: r['receipt_sha256'] for r in self._records('finished.jsonl')
                    if r['admission'] not in self.not_durable}
        return [g for g in self._records('grants.jsonl') if g['batch'] == batch and
                (g['admission'] not in finished or self._receipt_file(reg, g) != finished[g['admission']])]

    def finish(self, req, pid, uid):
        """The shim reports a receipt it has fully written, synced, renamed and whose directory it synced.

        Who may report: only the very shim process that received GO from THIS supervisor (kernel peer pid equal to the
        recorded one, and the pidfd taken at start still refers to a live process).  The work runs as the same uid but
        is a child of the shim; it cannot take the shim's peer credentials.  The end of the chain is checked from OS
        facts, not from the report: the shim is a child subreaper, so every still-living descendant of the work is a
        child of the shim; the shim must have no child left.  After a supervisor restart no shim is pinned, so a late
        report is refused and the start stays unfinished (HOLD)."""
        try:
            reg = load_registry(self.io, self.root)
            need(uid == reg['caller_uid'], 'CALLER_UID', uid=uid)
            adm = str(req.get('admission'))
            grant = next((g for g in self._records('grants.jsonl') if g['admission'] == adm), None)
            need(grant is not None, 'NOT_A_STARTED_ADMISSION')
            shim = self.shims.get(adm)
            need(shim is not None and grant['boot'] == self.boot, 'SHIM_NOT_PINNED_BY_THIS_SUPERVISOR')
            need(pid == grant['pid'] and not exited(shim), 'NOT_THE_STARTING_SHIM')
            kids = [c for t in os.listdir('/proc/%d/task' % pid) for c in rd_children(pid, t)]
            need(not kids, 'WORK_CHAIN_STILL_RUNNING', children=kids)
            digest = self._receipt_file(reg, grant)
            need(digest is not None and digest == req.get('receipt_sha256'), 'RECEIPT_INVALID')
            d = receipt_dir(self.root, reg['caller_uid'])
            for path, flags, site in ((os.path.join(d, adm + '.done'), os.O_RDONLY, 'fsync:finish-receipt'),
                                      (d, os.O_RDONLY | os.O_DIRECTORY, 'fsync:finish-receipt-dir')):
                fd = os.open(path, flags | os.O_NOFOLLOW)
                try:
                    self.io.fsync(fd, site)
                finally:
                    os.close(fd)
            try:
                append_line(self.io, os.path.join(self.gate, 'finished.jsonl'),
                            {'admission': adm, 'receipt_sha256': digest, 'boot': self.boot, 'at': time.time()}, 'finished',
                            rollback=True)
            except OSError as error:
                self.not_durable.add(adm)  # refused even if the cut-back failed and the line is still visible
                raise Refused('FINISH_NOT_DURABLE', error=repr(error), rolled_back=getattr(error, 'rolled_back', False))
            os.close(self.shims.pop(adm))
            return {'status': 'FINISHED', 'admission': adm, 'receipt_sha256': digest}
        except Refused as r:
            return {'status': 'NOT_FINISHED', 'code': r.code, 'detail': r.detail}
        except OSError as error:
            return {'status': 'NOT_FINISHED', 'code': 'FINISH_NOT_DURABLE', 'detail': repr(error)}

    def _suspects(self):
        """Closures that must not be confirmed before recover: marked suspect (memory or file), or with a durable
        CONFIRM_PENDING attempt (written before the sync) that no confirmation record names.  Attempts are matched by
        their own id, so an earlier confirmation of the same closure never resolves a later failed attempt."""
        confirmed = {r.get('attempt') for r in self._records('confirmations.jsonl')} - self.not_durable
        unresolved = {(r['operation_id'], r['closure_hash']) for r in self._records('pending.jsonl')
                      if r.get('attempt') not in confirmed}
        marked = {(r['operation_id'], r['closure_hash']) for r in self._records('suspect.jsonl')}
        return sorted(self.suspect | marked | unresolved)

    def _close(self, batch):
        self.open.pop(batch, None)
        for adm in [a for a, g in self.pending.items() if g['batch'] == batch]:
            del self.pending[adm]

    # requests ----------------------------------------------------------------
    def handle(self, req, pid, uid):
        cmd = req.get('cmd')
        if cmd == 'status':
            return {'status': 'STATUS', 'boot': self.boot, 'open': sorted(self.open)}
        if cmd == 'close':
            batch = int(req['batch'])
            was = batch in self.open
            self._close(batch)
            try:
                reg = load_registry(self.io, self.root)
                inflight = [g['admission'] for g in self._unfinished(reg, batch)]
                suspects = [list(x) for x in self._suspects()]
            except (Refused, OSError, ValueError, KeyError) as error:
                return {'status': 'CLOSED', 'boot': self.boot, 'batch': batch, 'was_open': was,
                        'inflight': None, 'suspects': None, 'error': repr(error)}
            return {'status': 'CLOSED', 'boot': self.boot, 'batch': batch, 'was_open': was,
                    'inflight': inflight, 'suspects': suspects}
        if cmd == 'suspect':
            # anyone may mark a closure suspect: it can only keep a batch denied (safe direction)
            key = (str(req['operation_id']), str(req['closure_hash']))
            self.suspect.add(key)
            try:
                append_line(self.io, os.path.join(self.gate, 'suspect.jsonl'),
                            {'operation_id': key[0], 'closure_hash': key[1], 'reason': str(req.get('reason')), 'boot': self.boot}, 'suspect')
                durable = True
            except OSError:
                durable = False
            return {'status': 'SUSPECT_RECORDED', 'durable': durable}
        if cmd == 'admit':
            return self.admit(req, pid, uid)
        if cmd == 'start':
            return self.start(req, pid, uid)
        if cmd == 'finish':
            return self.finish(req, pid, uid)
        if cmd == 'confirm':
            return self.confirm(req, pid, uid)
        return {'status': 'DENIED', 'code': 'UNKNOWN_COMMAND'}

    def admit(self, req, pid, uid):
        """Phase 1: check and remember the admission in memory only.  Nothing may start yet."""
        try:
            reg = load_registry(self.io, self.root)
            need(uid == reg['caller_uid'], 'CALLER_UID', uid=uid)
            e = entry(reg, req.get('entry'))
            conf = self.open.get(e['batch'])
            need(conf is not None, 'BATCH_NOT_CONFIRMED', batch=e['batch'])
            need(conf['registry_sha256'] == reg['_digest'] == req.get('registry_sha256'), 'REGISTRY_CHANGED')
            need(conf['package_sha256'] == reg['_package'] == req.get('package_sha256'), 'PACKAGE_CHANGED')
            need(req.get('argv') == e['argv'], 'ARGV_NOT_REGISTERED')
            d = under(self.root, e['dir'])
            need(octal(os.lstat(d).st_mode) == e['mode'], 'ENTRY_MODE')
            for name, want in sorted(e['files'].items()):
                need(sha256(self.io.read_file(os.path.join(d, name), 'read:admit')) == want, 'ENTRY_FILE_CHANGED', file=name)
            need(holds_shared_flock(pid, os.stat(run_lock_path(self.root, e['batch'])).st_ino), 'RUN_LOCK_NOT_HELD')
            grant = {'admission': secrets.token_hex(16), 'boot': self.boot, 'entry': e['id'], 'batch': e['batch'],
                     'operation_id': conf['operation_id'], 'confirmation': conf['confirmation'], 'argv': e['argv'],
                     'registry_sha256': reg['_digest'], 'package_sha256': reg['_package'], 'pid': pid, 'at': time.time()}
            self.pending[grant['admission']] = grant
            return {'status': 'GRANTED', **grant}
        except Refused as r:
            return {'status': 'DENIED', 'code': r.code, 'detail': r.detail, 'boot': self.boot}
        except (OSError, ValueError, KeyError) as error:
            return {'status': 'DENIED', 'code': 'CHECK_ERROR', 'detail': repr(error), 'boot': self.boot}

    def start(self, req, pid, uid):
        """Phase 2, immediately before the shim spawns the work: the admission must be pending in THIS supervisor
        process, from the same peer, and its batch still open under the same confirmation.  The start is recorded
        durably before GO.  A restarted supervisor knows no pending admission, so an older GRANTED never starts."""
        grant = self.pending.pop(str(req.get('admission')), None)
        try:
            need(grant is not None, 'ADMISSION_UNKNOWN_TO_THIS_SUPERVISOR')
            need(pid == grant['pid'], 'ADMISSION_PEER_CHANGED')
            conf = self.open.get(grant['batch'])
            need(conf is not None and conf['confirmation'] == grant['confirmation'], 'BATCH_CLOSED_SINCE_ADMISSION')
            reg = load_registry(self.io, self.root)
            try:
                rst = os.lstat(receipt_dir(self.root, reg['caller_uid']))
            except FileNotFoundError:
                rst = None
            need(rst is not None and stat.S_ISDIR(rst.st_mode) and rst.st_uid == reg['caller_uid'] and not rst.st_mode & 0o022,
                 'RECEIPT_DIR_NOT_PROVISIONED')  # without it the start could never be finished: do not start
            shim = os.pidfd_open(pid)  # the shim itself, pinned: only this very process may report the end
            try:
                append_line(self.io, os.path.join(self.gate, 'grants.jsonl'), grant, 'grant')
            except OSError as error:
                os.close(shim)
                raise Refused('GRANT_NOT_DURABLE', error=repr(error))
            self.shims[grant['admission']] = shim
            return {'status': 'GO', 'admission': grant['admission'], 'boot': self.boot}
        except Refused as r:
            return {'status': 'DENIED', 'code': r.code, 'detail': r.detail, 'boot': self.boot}
        except (OSError, ValueError, KeyError) as error:
            return {'status': 'DENIED', 'code': 'CHECK_ERROR', 'detail': repr(error), 'boot': self.boot}

    def confirm(self, req, pid, uid):
        """Open one batch, only from evidence this process collects itself, in this order.  Any confirm request first
        withdraws the batch's current admissions (B1); every failure leaves the batch denied."""
        batch, op = int(req['batch']), req['operation_id']
        self._close(batch)
        evidence = {'boot': self.boot, 'batch': batch, 'operation_id': op, 'requester': pid}
        runfd = pfd_req = pfd_hold = None
        try:
            reg = load_registry(self.io, self.root)
            need(uid == reg['owner_uid'], 'OWNER_UID', uid=uid)
            # B5: pin the requester and its holder by pidfd (no pid reuse under them) for the whole confirm
            pfd_req = os.pidfd_open(pid)
            holder = ppid_of(pid)
            pfd_hold = os.pidfd_open(holder)
            need(not exited(pfd_req) and ppid_of(pid) == holder and not exited(pfd_hold), 'REQUESTER_GONE')
            lock = evidence['lock'] = lock_held_by(self.io, self.root, reg, holder)
            approval(self.io, self.root, reg, op, 'unfence', batch)
            ops = all_ops(self.io, self.root, reg['owner_uid'])
            st = ops.get(op)
            need(st is not None, 'NO_OPERATION')
            need(st['first'] == 'APPLY_START' and st['batch'] == batch and st['registry_sha256'] == reg['_digest'], 'OPERATION_NOT_FOR_BATCH')
            need(not st['open'], 'OPEN_RUN_RECOVER_FIRST')
            need(st['last_closure'] == 'UNFENCED', 'NOT_UNFENCED', last=st['last_closure'])
            need(not (st['fenced'] or st['maybe_lifted'] or st['ambiguous']), 'BATCH_STATE_UNCLEAR')
            others = sorted(o for o, s in ops.items() if o != op and s['open'])
            need(not others, 'OTHER_OPERATION_OPEN', operations=others)
            need((op, st['closure_hash']) not in self._suspects(), 'SUSPECT_CLOSURE_RECOVER_FIRST')
            ids = {e['id'] for e in entries(reg, batch)}
            conflict = held_by_others(ops, op, ids)
            need(not conflict, 'BATCH_HELD_BY_ANOTHER_OPERATION', held=conflict)
            newer = superseded(ops, op, ids)
            need(not newer, 'SUPERSEDED_BY_NEWER_OPERATION', entries=newer)
            # current ownership, per entry, in event order: every entry of the batch was released by THIS operation in
            # its last unfence, and its directory is the inode this operation recorded
            need(st['released'] == ids, 'BATCH_NOT_RELEASED_BY_THIS_OPERATION', released=sorted(st['released']), batch=sorted(ids))
            identities = {i: [st['intents'][i]['dev'], st['intents'][i]['ino']] for i in ids}
            rb = readback(self.io, self.root, reg, ops, identities)
            need(rb['ok'], 'READBACK_FAILED', readback=rb)
            # drained: no shim / work chain of this batch holds the run lock, and every started admission has its receipt
            runfd = os.open(run_lock_path(self.root, batch), os.O_RDONLY | os.O_NOFOLLOW)
            try:
                fcntl.flock(runfd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise Refused('BATCH_NOT_DRAINED')
            unfinished = self._unfinished(reg, batch)
            need(not unfinished, 'UNFINISHED_ADMISSIONS', admissions=[g['admission'] for g in unfinished])
            # B6: what this confirm is about to learn survives a restart: CONFIRM_PENDING is durable before the sync
            # and only a later confirmation record (written after a fully successful sync) resolves it
            attempt = evidence['attempt'] = secrets.token_hex(16)
            try:
                append_line(self.io, os.path.join(self.gate, 'pending.jsonl'),
                            {'attempt': attempt, 'operation_id': op, 'closure_hash': st['closure_hash'], 'boot': self.boot,
                             'at': time.time()}, 'pending')
            except OSError as error:
                raise Refused('CONFIRM_PENDING_NOT_DURABLE', error=repr(error))
            j = Journal(self.io, self.root, op, owner_uid=reg['owner_uid'])
            dirs = sorted({j.dir} | {under(self.root, e['dir']) for e in entries(reg, batch)} |
                          {os.path.dirname(under(self.root, e['dir'])) for e in entries(reg, batch)})
            synced = []
            failures = sync_all(self.io, j.path, dirs, report=synced)
            evidence['sync'] = {'done': synced, 'failures': failures}
            if failures:
                self.suspect.add((op, st['closure_hash']))
                try:
                    append_line(self.io, os.path.join(self.gate, 'suspect.jsonl'),
                                {'operation_id': op, 'closure_hash': st['closure_hash'], 'failures': failures, 'boot': self.boot}, 'suspect')
                except OSError:
                    pass  # the durable CONFIRM_PENDING without a confirmation keeps it suspect across restarts
                raise Refused('SYNC_FAILED', failures=failures)
            self.io.crash_point('crash:confirm-after-sync')
            record = {'confirmation': secrets.token_hex(16), 'attempt': attempt, 'boot': self.boot, 'batch': batch, 'operation_id': op,
                      'registry_sha256': reg['_digest'], 'package_sha256': reg['_package'], 'closure_hash': st['closure_hash'],
                      'readback_sha256': sha256(json.dumps(rb, sort_keys=True).encode()), 'lock': lock,
                      'requester': pid, 'sync': synced, 'at': time.time()}
            path = os.path.join(self.gate, 'confirmations.jsonl')
            try:
                line = append_line(self.io, path, record, 'confirmation', rollback=True)
            except OSError as error:
                self.not_durable.add(attempt)  # its pending stays unresolved: recover first, also across restarts
                raise Refused('CONFIRMATION_NOT_DURABLE', error=repr(error), rolled_back=getattr(error, 'rolled_back', False),
                              visible_bytes=os.path.getsize(path) if os.path.exists(path) else 0)
            need(line in read_lines(self.io, path), 'CONFIRMATION_NOT_VISIBLE')
            self.io.crash_point('slow:confirm-before-open')
            self.io.crash_point('crash:confirm-before-open')
            # B5: open first, then verify, inside this single-threaded handler (no admit can be handled in between).
            # The holder releases only after its whole child chain ended; the requester is in that chain.  So if, AFTER
            # the assignment, the pidfd-pinned requester is still alive and still the holder's child, and the lock is
            # still the same inode named by the same pinned holder, the lock was held without a gap from the first
            # check to a point after the batch became open.  Otherwise the opening is withdrawn before any admit.
            self.open[batch] = record
            try:
                need(not exited(pfd_req) and not exited(pfd_hold) and ppid_of(pid) == holder, 'REQUESTER_GONE')
                final = lock_held_by(self.io, self.root, reg, holder)
                need((final['dev'], final['ino']) == (lock['dev'], lock['ino']), 'LOCK_CHANGED_DURING_CONFIRM')
            except BaseException:
                self.open.pop(batch, None)
                raise
            return {'status': 'CONFIRMED', **record}
        except Refused as r:
            return {'status': 'CONFIRM_REFUSED', 'code': r.code, 'detail': r.detail, **evidence}
        except (OSError, ValueError, KeyError) as error:
            return {'status': 'CONFIRM_REFUSED', 'code': 'CHECK_ERROR', 'detail': repr(error), **evidence}
        finally:
            for fd in (runfd, pfd_req, pfd_hold):
                if fd is not None:
                    os.close(fd)

    def serve(self):
        # B4: exactly one supervisor: the exclusive flock is held for this process's whole life and released by the
        # kernel only when it is gone, so a stale socket name is replaced only after the previous supervisor exited
        self.lockfd = os.open(os.path.join(self.gate, 'supervisor.lock'), os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
        try:
            fcntl.flock(self.lockfd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Refused('SUPERVISOR_ALREADY_RUNNING')
        path = os.path.join(self.gate, 's.sock')
        if os.path.lexists(path):
            os.unlink(path)  # the exited supervisor's socket name in the fixture gate dir (never a lock)
        reg = load_registry(self.io, self.root)
        d = receipt_dir(self.root, reg['caller_uid'])
        if not os.path.lexists(d) and reg['caller_uid'] == os.getuid():
            os.mkdir(d, 0o755)  # single-account fixture only; with a separate caller account it is provisioned (§5)
        for b in sorted({e['batch'] for e in reg['entries']}):
            os.close(os.open(run_lock_path(self.root, b), os.O_RDONLY | os.O_CREAT | os.O_NOFOLLOW, 0o644))
        srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        srv.bind(path)
        os.chmod(path, int(reg.get('layout', {}).get('socket_mode', '0600'), 8))  # role layout: 0660 + gate-clients group
        srv.listen(64)
        emit(status='SERVING', boot=self.boot, pid=os.getpid(), open=[])
        while True:
            conn, _ = srv.accept()
            with conn:
                try:
                    conn.settimeout(5)
                    pid, uid = peer_cred(conn)
                    buf = b''
                    while not buf.endswith(b'\n') and len(buf) < 65536:
                        b = conn.recv(65536)
                        if not b:
                            break
                        buf += b
                    req = json.loads(buf)
                    out = self.handle(req, pid, uid)
                    emit(event='HANDLED', cmd=req.get('cmd'), peer=pid, status=out.get('status'), code=out.get('code'))
                    conn.sendall(json.dumps(out, default=str).encode() + b'\n')
                except Exception as error:  # noqa: BLE001 - one bad request never opens anything
                    emit(event='REQUEST_ERROR', error=repr(error))


# ---------------------------------------------------------------- start shim (manual and scheduled entries)

def write_receipt(io, root, grant, code):
    """Receipt: temp name, full write, fsync, rename to <admission>.done, fsync the directory.  Any failure raises
    before the supervisor is told, so it never records FINISHED for it.  Returns the receipt's SHA-256."""
    d = receipt_dir(root, os.getuid())  # provisioned for this caller account (design §5); never created here
    tmp = os.path.join(d, '.%s.tmp' % grant['admission'])
    data = json.dumps({'admission': grant['admission'], 'boot': grant['boot'], 'entry': grant['entry'],
                       'batch': grant['batch'], 'exit': code, 'chain': 'ECHILD'}, sort_keys=True).encode() + b'\n'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644)
    try:
        io.write_all(fd, data, 'write:receipt')
        io.fsync(fd, 'fsync:receipt')
    finally:
        os.close(fd)
    os.rename(tmp, os.path.join(d, grant['admission'] + '.done'))
    io.crash_point('crash:receipt-renamed')
    dfd = os.open(d, os.O_RDONLY | os.O_DIRECTORY)
    try:
        io.fsync(dfd, 'fsync:receipt-dir')
    finally:
        os.close(dfd)
    return sha256(data)


def report_finished(root, grant, digest, tries=50):
    """Tell the supervisor (retrying while it is unreachable, ~10 s); without its FINISHED the start stays unclear."""
    out = {}
    for _ in range(tries):
        out = ask(root, {'cmd': 'finish', 'admission': grant['admission'], 'receipt_sha256': digest})
        if out.get('status') != 'UNAVAILABLE':
            return out
        time.sleep(0.2)
    return out


def cmd_run(root, ident, argv):
    io = IO()
    try:
        reg = load_registry(io, root)
        e = entry(reg, ident)
    except (Refused, OSError, ValueError) as error:
        emit(status='DENIED', code=getattr(error, 'code', 'REGISTRY_UNREADABLE'), entry=ident)
        return EXIT['DENIED']
    try:
        lfd = os.open(run_lock_path(root, e['batch']), os.O_RDONLY | os.O_NOFOLLOW)
        fcntl.flock(lfd, fcntl.LOCK_SH | fcntl.LOCK_NB)
    except OSError as error:
        emit(status='DENIED', code='RUN_LOCK_UNAVAILABLE', entry=ident, error=repr(error))
        return EXIT['DENIED']
    out = ask(root, {'cmd': 'admit', 'entry': ident, 'argv': argv,
                     'registry_sha256': reg['_digest'], 'package_sha256': reg['_package']})
    if out.get('status') == 'GRANTED':
        io.crash_point('slow:run-between-admit-and-start')
        go = ask(root, {'cmd': 'start', 'admission': out['admission']})
        if go.get('status') != 'GO':
            out = dict(go, phase='start')
    if out.get('status') != 'GRANTED':
        emit(status='DENIED' if out.get('status') != 'UNAVAILABLE' else 'GATE_UNAVAILABLE', entry=ident, gate=out)
        return EXIT['UNAVAILABLE'] if out.get('status') == 'UNAVAILABLE' else EXIT['DENIED']
    set_subreaper()
    d = under(root, e['dir'])
    child = subprocess.Popen([sys.executable, '-B', os.path.join(d, e['run']), *argv], cwd=root, pass_fds=(lfd,),
                             start_new_session=True, env={**os.environ, 'JP108_ADMISSION': out['admission']})
    code = wait_whole_chain(child)
    digest = write_receipt(io, root, out, code)
    fin = report_finished(root, out, digest)
    emit(status='RAN' if fin.get('status') == 'FINISHED' else 'RAN_NOT_FINISHED', entry=ident, admission=out['admission'],
         boot=out['boot'], exit=code, pid=os.getpid(), work_pid=child.pid, receipt_sha256=digest, finish=fin)
    return code if fin.get('status') == 'FINISHED' else EXIT['CHAIN_UNPROVEN']


# ---------------------------------------------------------------- lock holder stand-in

def cmd_hold(root, child_argv):
    io = IO()
    reg = load_registry(io, root)
    p = lock_path(root, reg)
    try:
        fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        try:
            holder = io.read_file(p, 'read:lock').decode().strip()
        except (OSError, Refused):
            holder = None
        emit(status='LOCK_BUSY', lock=p, holder=holder)
        return EXIT['BUSY']
    os.write(fd, b'%d\n' % os.getpid())
    st = os.fstat(fd)
    emit(status='LOCK_HELD', lock=p, pid=os.getpid(), ino=st.st_ino)
    set_subreaper()
    child = subprocess.Popen(child_argv, start_new_session=True)
    def forward(signum, frame):
        try:
            os.killpg(child.pid, signal.SIGTERM)
        except OSError:
            pass
    for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(s, forward)
    code = wait_whole_chain(child)
    # whole chain ended (ECHILD as subreaper): only now may the holder release, and only its own lock
    try:
        cur = os.lstat(p)
        own = (cur.st_dev, cur.st_ino) == (st.st_dev, st.st_ino) and io.read_file(p, 'read:lock') == b'%d\n' % os.getpid()
    except OSError:
        own = False
    os.close(fd)
    if own:
        os.unlink(p)
    emit(status='LOCK_RELEASED' if own else 'LOCK_IDENTITY_CHANGED_LEFT_IN_PLACE', child_exit=code)
    return code


# ---------------------------------------------------------------- operation stand-in (apply / recover / unfence / confirm)

def drain(root, batch, timeout):
    """Exclusive flock on the batch run lock: succeeds only when no admitted work chain still holds it shared."""
    fd = os.open(run_lock_path(root, batch), os.O_RDONLY | os.O_NOFOLLOW)
    deadline = time.monotonic() + timeout
    while True:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return fd
        except BlockingIOError:
            if time.monotonic() > deadline:
                os.close(fd)
                return None
            time.sleep(0.05)


def set_mode(io, d, ident, mode, site, expect):
    """Mode change of exactly the opened directory inode (O_PATH works on a 0000 directory; the change goes through
    the descriptor's /proc magic link, never re-resolving the name)."""
    fd = os.open(d, os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        st = os.fstat(fd)
        need(stat.S_ISDIR(st.st_mode) and [st.st_dev, st.st_ino] == list(expect), 'IDENTITY_CHANGED', id=ident)
        io.crash_point(site)
        os.chmod('/proc/self/fd/%d' % fd, mode)
        need(stat.S_IMODE(os.fstat(fd).st_mode) == mode, 'MODE_READBACK', id=ident)
        return st
    finally:
        os.close(fd)


def cmd_op(root, action, operation_id, batch, drain_timeout):
    io = IO()
    reg = load_registry(io, root)
    need(os.getuid() == reg['owner_uid'], 'EXECUTING_UID')
    chain = {'op_pid': os.getpid(), 'holder_pid': os.getppid()}
    lock = lock_held_by(io, root, reg, os.getppid())  # direct child of the lock holder, before any write
    if action != 'confirm':
        approval(io, root, reg, operation_id, action, batch)
    if action == 'confirm':
        # no client timeout: this op (and so the holder's lock) stays until the supervisor answers or is gone
        out = ask(root, {'cmd': 'confirm', 'batch': batch, 'operation_id': operation_id}, timeout=None)
        return {'status': out.get('status'), 'gate': out, 'chain': chain}
    gate = ask(root, {'cmd': 'close', 'batch': batch})
    need(gate.get('status') == 'CLOSED', 'GATE_CLOSE_NOT_CONFIRMED', gate=gate)  # every change, recover included
    io.crash_point('crash:%s-after-close' % action)
    runfd = drain(root, batch, drain_timeout)
    if runfd is None:
        return {'status': 'DRAIN_INCOMPLETE', 'gate': gate, 'writes': 0, 'chain': chain}
    lock = lock_held_by(io, root, reg, os.getppid())  # still the holder's child right before the first write
    # B3: after the drain, ask again (closing is idempotent): every started admission of the batch must be FINISHED.
    # An exclusive flock alone does not prove a work chain ended (a descendant may have dropped the inherited fd
    # after its shim died).  This holds for every change, recover included: unclear work means no change (HOLD).
    after = ask(root, {'cmd': 'close', 'batch': batch})
    unfinished = after.get('inflight') if after.get('status') == 'CLOSED' else None
    need(unfinished == [], 'UNFINISHED_ADMISSIONS', inflight=unfinished, gate=after)
    ids = [e['id'] for e in entries(reg, batch)]
    suspects = {tuple(x) for x in after.get('suspects') or []}
    ops = all_ops(io, root, reg['owner_uid'])
    if action != 'recover':
        held = sorted(o for o, s_ in ops.items() if (o, s_['closure_hash']) in suspects)
        need(not held, 'SUSPECT_CLOSURE_RECOVER_FIRST', operations=held)
    conflict = held_by_others(ops, operation_id, ids)
    need(not conflict, 'BATCH_HELD_BY_ANOTHER_OPERATION', held=conflict)  # current ownership, before any write
    if action != 'apply':
        newer = superseded(ops, operation_id, ids) if operation_id in ops else []
        need(not newer, 'SUPERSEDED_BY_NEWER_OPERATION', entries=newer)
    if action == 'apply':
        need(not [o for o, s in ops.items() if s['open']], 'OPEN_RUN_RECOVER_FIRST')
        seq = next_seq(ops)  # ownership order across operations, allocated under the common lock
        j = Journal(io, root, operation_id, create=True)
        j.append(event='APPLY_START', batch=batch, seq=seq, registry_sha256=reg['_digest'], package_sha256=reg['_package'],
                 lock=lock, chain=chain, gate_close=after, entries=ids)
        for n, e in enumerate(entries(reg, batch)):
            d = under(root, e['dir'])
            st = os.lstat(d)
            need(stat.S_ISDIR(st.st_mode) and octal(st.st_mode) == e['mode'], 'ENTRY_NOT_AS_REGISTERED', id=e['id'])
            j.append(event='FENCE_INTENT', id=e['id'], dir=e['dir'], dev=st.st_dev, ino=st.st_ino, before_mode=octal(st.st_mode))
            set_mode(io, d, e['id'], 0, 'crash:apply-chmod-%d' % n, (st.st_dev, st.st_ino))
            j.append(event='FENCED', id=e['id'])
        rb = readback(io, root, reg, all_ops(io, root, reg['owner_uid']))
        if not rb['ok']:
            return {'status': 'APPLY_READBACK_FAILED', 'readback': rb, 'chain': chain}
        return {'status': 'APPLIED' if j.close(event='APPLIED') == 'CLOSED' else 'APPLY_NOT_CLOSED', 'chain': chain}
    j = Journal(io, root, operation_id)
    st = journal_state(j.rows())
    need(st['batch'] == batch, 'OPERATION_NOT_FOR_BATCH')
    if action == 'recover':
        # puts the WHOLE batch under this operation's control (M1): entries it recorded are matched to the identity it
        # recorded; entries it never got to (e.g. killed before their intent) get an intent now.  Never lifts.
        j.append(event='RECOVER_START', lock=lock, chain=chain, targets=ids, unfinished=unfinished)
        bad = []
        for n, e in enumerate(entries(reg, batch)):
            d = under(root, e['dir'])
            cur = os.lstat(d)
            intent = st['intents'].get(e['id'])
            if intent is None:
                if not (stat.S_ISDIR(cur.st_mode) and octal(cur.st_mode) in (e['mode'], '0000')):
                    bad.append(e['id'])
                    continue
                j.append(event='FENCE_INTENT', id=e['id'], dir=e['dir'], dev=cur.st_dev, ino=cur.st_ino, before_mode=e['mode'])
                intent = {'dev': cur.st_dev, 'ino': cur.st_ino}
            elif [cur.st_dev, cur.st_ino] != [intent['dev'], intent['ino']]:
                bad.append(e['id'])
                continue
            set_mode(io, d, e['id'], 0, 'crash:recover-chmod-%d' % n, (intent['dev'], intent['ino']))
            j.append(event='REFENCED', id=e['id'])
        rb = readback(io, root, reg, all_ops(io, root, reg['owner_uid']))
        if bad or not rb['ok']:
            j.append(event='RECOVER_START', reason='UNCONTAINED', bad=bad)  # stays open
            return {'status': 'RECOVER_UNCONTAINED', 'bad': bad, 'readback': rb, 'chain': chain}
        return {'status': 'RECOVERED_GATE_STAYS_DENIED' if j.close(event='RECOVERED') == 'CLOSED' else 'RECOVER_NOT_CLOSED',
                'chain': chain}
    # unfence: owner-approved; the gate stays closed throughout and only the supervisor's own confirm opens it
    need(not st['open'], 'OPEN_RUN_RECOVER_FIRST')
    need(st['last_closure'] in ('APPLIED', 'RECOVERED'), 'NOTHING_TO_UNFENCE', last=st['last_closure'])
    need(st['fenced'] == set(ids) and not st['maybe_lifted'] and not st['ambiguous'], 'BATCH_STATE_UNCLEAR',
         fenced=sorted(st['fenced']), batch=ids)
    for ident in st['fenced']:
        intent = st['intents'][ident]
        cur = os.lstat(under(root, intent['dir']))
        need([cur.st_dev, cur.st_ino] == [intent['dev'], intent['ino']] and octal(cur.st_mode) == '0000', 'LIVE_STATE_UNEXPECTED', id=ident)
    j.append(event='UNFENCE_START', lock=lock, chain=chain, gate_close=after)
    for n, ident in enumerate(sorted(st['fenced'])):
        intent = st['intents'][ident]
        j.append(event='LIFT_INTENT', id=ident)
        set_mode(io, under(root, intent['dir']), ident, int(intent['before_mode'], 8), 'crash:unfence-chmod-%d' % n,
                 (intent['dev'], intent['ino']))
        j.append(event='RESTORED', id=ident)
    rb = readback(io, root, reg, all_ops(io, root, reg['owner_uid']))
    if not rb['ok']:
        return {'status': 'UNFENCE_READBACK_FAILED', 'readback': rb, 'chain': chain}
    closed = j.close(crash_site='crash:unfence-commit-written', event='UNFENCED')
    if closed != 'CLOSED':
        out = {'status': 'UNFENCE_NOT_CLOSED', 'journal': closed, 'faults': io.fired, 'chain': chain}
        if closed == 'CLOSED_UNCONFIRMED':
            # the closure is visible but this process saw it fail: ask the gate to refuse it until recover
            out['suspect'] = ask(root, {'cmd': 'suspect', 'operation_id': operation_id,
                                        'closure_hash': journal_state(j.rows())['closure_hash'], 'reason': 'CLOSE_UNCONFIRMED'})
        return out
    os.close(runfd)  # the supervisor itself must take the run lock exclusively to prove the batch drained
    io.crash_point('crash:unfence-before-confirm')
    out = ask(root, {'cmd': 'confirm', 'batch': batch, 'operation_id': operation_id}, timeout=None)
    return {'status': 'UNFENCED_' + str(out.get('status')), 'gate': out, 'chain': chain}


# ---------------------------------------------------------------- coverage (read only)

def coverage(root):
    io = IO()
    reg = load_registry(io, root)
    retired = {e['id']: e for e in reg['entries']}
    retired_files = {os.path.join(under(root, e['dir']), e['run']): e['id'] for e in reg['entries']}
    timers = []
    for t in reg['timers']:
        text = io.read_file(under(root, t['path']), 'read:timer').decode()
        execs = [x.split('=', 1)[1].split() for x in text.splitlines() if x.startswith('ExecStart=')]
        for argv in execs:
            if 'start_gate.py' in ' '.join(argv) and 'run' in argv and '--entry' in argv:
                ident = argv[argv.index('--entry') + 1]
                cls = 'GATED' if ident in retired else 'GATED_UNKNOWN_ENTRY'
            elif any(os.path.join(root, a) in retired_files or a in retired_files for a in argv):
                cls = 'UNGATED_RETIRED_ENTRY'
            else:
                cls = 'NOT_A_RETIRED_ENTRY'
            timers.append({'timer': t['path'], 'exec': argv, 'class': cls})
    ent = []
    for e in reg['entries']:
        ent.append({'id': e['id'], 'gate': 'GATED_VIA_SHIM',
                    'not_controlled': ['DIRECT_START_SAME_ACCOUNT_WHILE_UNFENCED', 'ROOT_OR_SUDO'] +
                                      (['REQUIRES_ROOT_ENTRY'] if e.get('requires_root') else [])})
    ok = not any(t['class'] in ('UNGATED_RETIRED_ENTRY', 'GATED_UNKNOWN_ENTRY') for t in timers)
    return {'status': 'COVERAGE_OK' if ok else 'COVERAGE_GAPS', 'timers': timers, 'entries': ent,
            'manual_entries': 'ONLY_REGISTERED_SHIM_INVOCATIONS_ARE_GATED; UNINVENTORIED_COPIES_UNVERIFIED'}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('command', choices=['serve', 'run', 'hold', 'op', 'coverage'])
    ap.add_argument('--root', required=True)
    ap.add_argument('--entry')
    ap.add_argument('--action', choices=['apply', 'recover', 'unfence', 'confirm'])
    ap.add_argument('--operation-id')
    ap.add_argument('--batch', type=int)
    ap.add_argument('--drain-timeout-s', type=float, default=10.0)
    argv = list(sys.argv[1:] if argv is None else argv)
    cut = argv.index('--') if '--' in argv else len(argv)
    a, rest = ap.parse_args(argv[:cut]), argv[cut + 1:]  # everything after '--': the work's (or held child's) argv
    if not LINUX:
        emit(status='REFUSED', code='PLATFORM_UNSUPPORTED', platform=sys.platform)
        return EXIT['DENIED'] if a.command == 'run' else EXIT['REFUSED']
    try:
        root = fixture_root(a.root)
        if a.command == 'serve':
            Supervisor(root).serve()
        if a.command == 'run':
            return cmd_run(root, a.entry, rest)
        if a.command == 'hold':
            return cmd_hold(root, rest)
        if a.command == 'coverage':
            out = coverage(root)
            emit(**out)
            return 0 if out['status'] == 'COVERAGE_OK' else EXIT['REFUSED']
        need(a.action and a.operation_id and a.batch is not None, 'USAGE')
        out = cmd_op(root, a.action, a.operation_id, a.batch, a.drain_timeout_s)
    except Refused as r:
        out = {'status': 'REFUSED', 'code': r.code, 'detail': r.detail}
    except OSError as error:
        out = {'status': 'FAILED', 'code': 'OS_ERROR', 'detail': repr(error)}
    emit(**out)
    s = out['status']
    if s in ('APPLIED', 'RECOVERED_GATE_STAYS_DENIED', 'UNFENCED_CONFIRMED', 'CONFIRMED'):
        return 0
    if s == 'DRAIN_INCOMPLETE':
        return EXIT['DRAIN_INCOMPLETE']
    if a.command == 'run':
        return EXIT['DENIED']
    return EXIT['REFUSED']


if __name__ == '__main__':
    sys.exit(main())
