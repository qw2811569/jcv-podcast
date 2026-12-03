#!/usr/bin/env python3
"""JP-108 synthetic acceptance of the interruption-safe start gate.  Isolated temp fixtures only: no production path,
no credential, no timer, no network, no #199 code.  Work stand-ins only append a marker line inside the fixture.
Run: python3 deploy/start-gate/test_start_gate.py   (process tests need Linux: CI and linux-test)
Optional raw evidence: JP108_EVIDENCE=<file> appends one JSON line per checked step."""
import sys
sys.dont_write_bytecode = True
import hashlib, json, os, pathlib, signal, subprocess, tempfile, time, unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import start_gate as g  # noqa: E402

GATE = str(HERE / 'start_gate.py')
PY = sys.executable
linux_only = unittest.skipUnless(g.LINUX and os.path.isdir('/proc/self/fd'),
                                 'supervisor peer credentials, /proc, flock evidence, subreaper and syncfs need Linux, the deploy target')
BATCHES = {1: ['b1-a', 'b1-b'], 2: ['b2-a', 'b2-b'], 3: ['b3-a', 'b3-b']}
WORK = r'''import json, os, sys, time
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(os.path.dirname(here))
ident = os.path.basename(here)
ctl = os.path.join(root, 'ctl')
def mark(ev):
    with open(os.path.join(root, 'biz', ident + '.jsonl'), 'a') as f:
        f.write(json.dumps({'ev': ev, 'pid': os.getpid(), 'args': sys.argv[1:], 'admission': os.environ.get('JP108_ADMISSION')}) + '\n')
def wait_release():
    while not os.path.exists(os.path.join(ctl, 'release-' + ident)):
        if not os.path.isdir(ctl):
            os._exit(3)  # fixture removed: never outlive the test
        time.sleep(0.05)
mark('start')
if os.path.exists(os.path.join(ctl, 'grandchild-' + ident)):
    mid = os.fork()
    if mid == 0:
        os.setsid()
        if os.fork() == 0:
            wait_release()
            mark('grandchild-done')
            os._exit(0)
        os._exit(0)
    os.waitpid(mid, 0)
if os.path.exists(os.path.join(ctl, 'closefds-' + ident)):
    os.closerange(3, 1024)  # a work process that drops every inherited descriptor (incl. the run lock)
    mark('fds-closed')
if os.path.exists(os.path.join(ctl, 'hold-' + ident)):
    wait_release()
mark('done')
'''


def wr(path, data):
    with open(path, 'wb' if isinstance(data, bytes) else 'w') as f:
        f.write(data)


def rd(path, binary=False):
    with open(path, 'rb' if binary else 'r') as f:
        return f.read()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def evidence(**row):
    path = os.environ.get('JP108_EVIDENCE')
    if path:
        with open(path, 'a') as f:
            f.write(json.dumps(row, ensure_ascii=False, default=str) + '\n')


def lines(text):
    out = []
    for x in text.splitlines():
        try:
            out.append(json.loads(x))
        except ValueError:
            pass
    return out


class Fixture(unittest.TestCase):
    def setUp(self):
        os.umask(0o022)  # trust files must not be group/other writable whatever the caller's umask
        base = os.environ.get('TMPDIR') or '/tmp'
        self.root = os.path.realpath(tempfile.mkdtemp(prefix='j108-', dir=base))
        self.sup = None
        self.bg = []
        self.bg_logs = []
        r = self.root
        for d in ('trusted', 'runtime/podcast/data', 'legacy', 'sat', 'preserved', 'timers', 'biz', 'ctl', 'state', 'logs'):
            os.makedirs(os.path.join(r, d))
        wr(os.path.join(r, g.MARKER), 'fixture\n')
        os.chmod(os.path.join(r, 'trusted'), 0o755)
        pkg = b'jp108 synthetic package\n'
        wr(os.path.join(r, 'package.bin'), pkg)
        uid = os.getuid()
        ents = []
        for b, ids in BATCHES.items():
            for i in ids:
                d = os.path.join(r, 'legacy', i)
                os.mkdir(d)
                wr(os.path.join(d, 'run.py'), WORK)
                os.chmod(d, 0o755)
                ents.append({'id': i, 'batch': b, 'dir': 'legacy/' + i, 'mode': '0755', 'run': 'run.py',
                             'files': {'run.py': sha(WORK.encode())}, 'argv': ['--tick']})
        def keep(rel, data):
            wr(os.path.join(r, rel), data)
            return {'path': rel, 'sha256': sha(data)}
        sat = [keep('sat/sat-recover.py', b'# SAT recovery entry (synthetic)\n')] + \
              [keep('sat/dep-%d.json' % n, b'{"dep": %d}\n' % n) for n in (1, 2, 3)]
        preserved = [keep('preserved/state.json', b'{"state": "ROLLBACK_FAILED"}\n'), keep('preserved/restore.tar', b'tar\0' * 8)]
        timers = []
        for n in range(1, 7):
            if n <= 3:
                ex = '%s -B %s run --root %s --entry %s -- --tick' % (PY, GATE, r, BATCHES[n][0])
            else:
                ex = 'node podcast/tools/run-podcast-production-tick.mjs --lane %d' % n
            timers.append(keep('timers/t%d.service' % n, ('[Service]\nExecStart=%s\n' % ex).encode()))
        self.reg = {'schema': g.SCHEMA, 'trusted_uid': uid, 'owner_uid': uid, 'caller_uid': uid, 'runtime_root': 'runtime',
                    'package': {'path': 'package.bin', 'sha256': sha(pkg)}, 'entries': ents,
                    'sat': sat, 'preserved': preserved, 'timers': timers}
        data = json.dumps(self.reg, indent=1).encode()
        wr(os.path.join(r, 'registry.json'), data)
        self.digest = sha(data)
        wr(os.path.join(r, 'trusted', 'registry-%s.anchor' % self.digest), self.digest + '\n')
        self.originals = self.snapshot()
        evidence(test=self.id(), step='originals-at-start', registry_sha256=self.digest,
                 package_sha256_registered=self.reg['package']['sha256'], package_sha256_measured=self.package_measured(),
                 originals=self.originals)

    def tearDown(self):
        # no work stand-in may outlive its test: release every hold, then end whatever is still running
        for b in BATCHES.values():
            for i in b:
                if os.path.isdir(os.path.join(self.root, 'ctl')):
                    wr(os.path.join(self.root, 'ctl', 'release-' + i), '')
        pids = {x['pid'] for b in BATCHES.values() for i in b for x in self.biz(i)}
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and any(os.path.exists('/proc/%d' % q) for q in pids):
            time.sleep(0.05)
        for q in pids:
            try:
                os.kill(q, signal.SIGKILL)
            except OSError:
                pass
        for p in self.bg:
            if p.poll() is None:
                p.kill()
                p.wait()
        self.stop_sup()
        gp = os.path.join(self.root, 'gate', 'grants.jsonl')
        grants = lines(rd(gp)) if os.path.exists(gp) else []
        rdir = self.rdir()
        fp = os.path.join(self.root, 'gate', 'finished.jsonl')
        finished = {r['admission']: r for r in lines(rd(fp))} if os.path.exists(fp) else {}
        mapping = []
        for gr in grants:
            rp = os.path.join(rdir, gr['admission'] + '.done')
            rec = lines(rd(rp)) if os.path.exists(rp) else []
            mapping.append({'admission': gr['admission'], 'boot': gr['boot'], 'entry': gr['entry'], 'batch': gr['batch'],
                            'pid': gr['pid'], 'confirmation': gr['confirmation'], 'receipt': rec[0] if rec else None,
                            'receipt_sha256': sha(rd(rp, True)) if os.path.exists(rp) else None,
                            'finished': finished.get(gr['admission'])})
        evidence(test=self.id(), step='admissions-vs-receipts', grants=len(grants), mapping=mapping,
                 temp_receipts=sorted(x for x in os.listdir(rdir) if x.endswith('.tmp')) if os.path.isdir(rdir) else [])
        for tag, p, log, faults in self.bg_logs:
            evidence(test=self.id(), step='background-' + tag, pid=p.pid, exit=p.returncode, faults=faults, raw=lines(rd(log)))
        now = self.snapshot()
        evidence(test=self.id(), step='originals-at-end', registry_sha256_at_start=self.digest,
                 registry_sha256_measured=now['registry.json'], package_sha256_measured=self.package_measured(),
                 originals_unchanged=now == self.originals, changed=sorted(k for k in now if now[k] != self.originals.get(k)),
                 originals_at_start=self.originals, originals=now)
        for dp, dn, fn in os.walk(self.root):
            for d in dn:
                try:
                    os.chmod(os.path.join(dp, d), 0o755)
                except OSError:
                    pass
        subprocess.run(['rm', '-rf', self.root])

    # ------------------------------------------------------------- helpers
    def bg_proc(self, argv, tag, faults=None):
        """Background process whose stdout is kept in the fixture; tearDown writes its raw lines as evidence."""
        env = dict(os.environ)
        env.pop('JP108_FIXTURE_FAULTS', None)
        if faults:
            env['JP108_FIXTURE_FAULTS'] = json.dumps(faults)
        log = os.path.join(self.root, 'logs', '%s-%d.log' % (tag, time.monotonic_ns()))
        f = open(log, 'w')
        p = subprocess.Popen(argv, stdout=f, env=env)
        f.close()
        self.bg.append(p)
        self.bg_logs.append((tag, p, log, faults))
        return p, log

    def bg_run(self, ident, faults=None):
        return self.bg_proc([PY, '-B', GATE, 'run', '--root', self.root, '--entry', ident, '--', '--tick'], 'run-' + ident, faults)

    def rdir(self):
        return os.path.join(self.root, 'gate', 'receipts', str(os.getuid()))

    def package_measured(self):
        return sha(rd(os.path.join(self.root, 'package.bin'), True))

    def snapshot(self):
        out = {}
        for k in ('sat', 'preserved', 'timers'):
            for it in self.reg[k]:
                out[it['path']] = sha(rd(os.path.join(self.root, it['path']), True))
        out['registry.json'] = sha(rd(os.path.join(self.root, 'registry.json'), True))
        return out

    def assert_originals(self, step):
        now = self.snapshot()
        evidence(test=self.id(), step=step, originals_unchanged=now == self.originals, originals=now)
        self.assertEqual(now, self.originals)

    def approve(self, op, action, batch):
        p = os.path.join(self.root, 'trusted', 'approve-%s-%s.json' % (op, action))
        wr(p, json.dumps({'operation_id': op, 'action': action, 'batch': batch, 'registry_sha256': self.digest,
                          'package_sha256': self.reg['package']['sha256']}))

    def start_sup(self, faults=None):
        self.stop_sup()
        log = os.path.join(self.root, 'logs', 'sup-%d.log' % time.monotonic_ns())
        env = dict(os.environ)
        env.pop('JP108_FIXTURE_FAULTS', None)
        if faults:
            env['JP108_FIXTURE_FAULTS'] = json.dumps(faults)
        self.sup_out = open(log, 'w')
        self.sup = subprocess.Popen([PY, '-B', GATE, 'serve', '--root', self.root], stdout=self.sup_out, stderr=subprocess.STDOUT, env=env)
        self.sup_log = log
        for _ in range(200):
            rows = lines(rd(log))
            if rows and rows[0].get('status') == 'SERVING':
                return rows[0]
            if self.sup.poll() is not None:
                self.fail('supervisor exited: ' + rd(log))
            time.sleep(0.05)
        self.fail('supervisor not serving')

    def stop_sup(self):
        if self.sup and self.sup.poll() is None:
            self.sup.send_signal(signal.SIGKILL)  # an abrupt stop: the gate must not depend on a clean shutdown
            self.sup.wait()
        if self.sup:
            self.sup_out.close()
        self.sup = None

    def lock_state(self):
        p = os.path.join(self.root, 'runtime', g.LOCK_REL)
        if not os.path.lexists(p):
            return None
        st = os.lstat(p)
        return {'ino': st.st_ino, 'mode': oct(st.st_mode & 0o777), 'content': rd(p)}

    def biz(self, ident):
        p = os.path.join(self.root, 'biz', ident + '.jsonl')
        return lines(rd(p)) if os.path.exists(p) else []

    def run_entry(self, ident, argv=('--tick',), step='run'):
        before = len(self.biz(ident))
        p = subprocess.run([PY, '-B', GATE, 'run', '--root', self.root, '--entry', ident, '--', *argv], capture_output=True, text=True, timeout=60)
        out = lines(p.stdout)[-1] if lines(p.stdout) else {}
        new = self.biz(ident)[before:]
        evidence(test=self.id(), step=step, role='caller', entry=ident, exit=p.returncode, status=out.get('status'),
                 code=(out.get('gate') or {}).get('code') or out.get('code'), phase=(out.get('gate') or {}).get('phase'),
                 admission=out.get('admission'), boot=out.get('boot'), chain={'shim_pid': out.get('pid'), 'work_pid': out.get('work_pid')},
                 registry_sha256=self.digest, package_sha256=self.reg['package']['sha256'], business_writes=len(new))
        return p.returncode, out, new

    def assert_denied(self, ident, step, code=None):
        rc, out, new = self.run_entry(ident, step=step)
        self.assertIn(rc, (g.EXIT['DENIED'], g.EXIT['UNAVAILABLE']), out)
        self.assertEqual(new, [], 'denied start must not reach the work or its first business write')
        if code:
            self.assertEqual((out.get('gate') or {}).get('code'), code, out)
        return out

    def assert_runs(self, ident, step):
        rc, out, new = self.run_entry(ident, step=step)
        self.assertEqual(rc, 0, out)
        self.assertEqual([x['ev'] for x in new], ['start', 'done'])
        self.assertEqual(new[0]['admission'], out['admission'])
        self.assertTrue(os.path.exists(os.path.join(self.rdir(), out['admission'] + '.done')))
        self.assertEqual(out['finish']['status'], 'FINISHED')
        return out

    def op(self, action, op, batch, faults=None, timeout=60, drain=10.0, step=None):
        env = dict(os.environ)
        env.pop('JP108_FIXTURE_FAULTS', None)
        if faults:
            env['JP108_FIXTURE_FAULTS'] = json.dumps(faults)
        p = subprocess.run([PY, '-B', GATE, 'hold', '--root', self.root, '--', PY, '-B', GATE, 'op', '--root', self.root,
                            '--action', action, '--operation-id', op, '--batch', str(batch), '--drain-timeout-s', str(drain)],
                           capture_output=True, text=True, timeout=timeout, env=env)
        rows = lines(p.stdout)
        held = next((x for x in rows if x.get('status') == 'LOCK_HELD'), None)
        result = next((x for x in reversed(rows) if 'status' in x and not x['status'].startswith('LOCK_')), {})
        release = next((x for x in rows if x.get('status') in ('LOCK_RELEASED', 'LOCK_IDENTITY_CHANGED_LEFT_IN_PLACE', 'LOCK_BUSY')), None)
        gate = result.get('gate') or {}
        evidence(test=self.id(), step=step or action, role='owner-op', operation_id=op, batch=batch, faults=faults,
                 registry_sha256=self.digest, package_sha256=self.reg['package']['sha256'],
                 exit=p.returncode, status=result.get('status'), code=result.get('code') or gate.get('code'),
                 chain=dict(result.get('chain') or {}, holder_reported=(held or {}).get('pid')),
                 lock_held=held, lock_end=release, lock_after=self.lock_state(), gate_status=gate.get('status'),
                 confirmation=gate.get('confirmation'), gate_lock=gate.get('lock'),
                 sync_done=gate.get('sync') if gate.get('status') == 'CONFIRMED' else (gate.get('sync') or {}).get('done'),
                 sync_failures=(gate.get('sync') or {}).get('failures') if gate.get('status') != 'CONFIRMED' else [],
                 visible_bytes=(gate.get('detail') or {}).get('visible_bytes'))
        return p.returncode, result, release

    def open_batch(self, batch, op=None):
        op = op or 'op-b%d' % batch
        self.approve(op, 'apply', batch)
        self.approve(op, 'recover', batch)
        self.approve(op, 'unfence', batch)
        rc, out, rel = self.op('apply', op, batch)
        self.assertEqual((rc, out['status']), (0, 'APPLIED'), out)
        rc, out, rel = self.op('unfence', op, batch)
        self.assertEqual((rc, out['status']), (0, 'UNFENCED_CONFIRMED'), out)
        self.assertEqual(rel['status'], 'LOCK_RELEASED')
        return op

    def modes(self, batch):
        return {i: oct(os.lstat(os.path.join(self.root, 'legacy', i)).st_mode & 0o777) for i in BATCHES[batch]}

    def confirm_clean(self, op, batch):
        rc, out, rel = self.op('confirm', op, batch, step='takeover-confirm')
        return out['gate']


# ======================================================================================== platform-independent units

class Units(unittest.TestCase):
    def test_u1_journal_state_open_until_committed(self):
        def row(e, h, **k):
            return {'event': e, '_hash': h, **k}
        rows = [row('APPLY_START', 'a', batch=1), row('FENCE_INTENT', 'b', id='x', dir='d', dev=1, ino=2), row('FENCED', 'c', id='x'),
                row('APPLIED', 'd'), row('COMMIT', 'e', of='d')]
        st = g.journal_state(rows)
        self.assertEqual((st['open'], st['last_closure'], st['fenced']), (False, 'APPLIED', {'x'}))
        rows += [row('UNFENCE_START', 'f'), row('LIFT_INTENT', 'g', id='x')]
        st = g.journal_state(rows)
        self.assertTrue(st['open'])
        self.assertEqual(st['maybe_lifted'], {'x'})
        rows += [row('RESTORED', 'h', id='x'), row('UNFENCED', 'i')]          # closing line without COMMIT
        self.assertTrue(g.journal_state(rows)['open'])
        rows += [row('COMMIT', 'j', of='i')]
        st = g.journal_state(rows)
        self.assertEqual((st['open'], st['last_closure'], st['fenced']), (False, 'UNFENCED', set()))
        rows += [row('CLOSE_UNCONFIRMED', 'k')]
        self.assertTrue(g.journal_state(rows)['open'])

    def test_u2_torn_tail_is_not_a_line_and_is_cut(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'j.jsonl')
            wr(p, b'{"a": 1}\n{"b":')
            io = g.IO()
            self.assertEqual(g.read_lines(io, p), [b'{"a": 1}'])
            g.append_line(io, p, {'c': 2}, 'x')
            self.assertEqual(rd(p, True), b'{"a": 1}\n{"c": 2}\n')

    def test_u3_sync_scope_covers_every_file_system_of_changed_inodes(self):
        """Different mounts: one syncfs per distinct st_dev among the journal dir and every changed entry dir (and
        their parents); fsync for the journal file and every dir.  Device numbers are injected, the calls recorded."""
        with tempfile.TemporaryDirectory() as d:
            paths = {n: os.path.join(d, n) for n in ('state', 'e1', 'e2', 'e3', 'parent')}
            for p in paths.values():
                os.mkdir(p)
            jf = os.path.join(paths['state'], 'journal.jsonl')
            wr(jf, 'x\n')
            devs = {paths['state']: 10, paths['e1']: 20, paths['e2']: 20, paths['e3']: 30, paths['parent']: 10}

            class Rec(g.IO):
                def __init__(self):
                    super().__init__()
                    self.calls = []
                def fsync(self, fd, site):
                    self.calls.append(('fsync', site))
                def syncfs(self, fd, site):
                    self.calls.append(('syncfs', os.fstat(fd).st_ino))

            class St:
                def __init__(self, dev):
                    self.st_dev = dev
            io = Rec()
            dirs = [paths['e1'], paths['e2'], paths['e3'], paths['parent']]
            self.assertEqual(g.sync_all(io, jf, dirs, stat_fn=lambda p: St(devs[p])), [])
            synced = [c for c in io.calls if c[0] == 'syncfs']
            self.assertEqual(len(synced), 3)  # devices 10, 20, 30
            self.assertEqual(sorted(g.sync_targets([paths['state']] + dirs, lambda p: St(devs[p]))),
                             sorted([paths['state'], paths['e1'], paths['e3']]))
            self.assertEqual(len([c for c in io.calls if c[0] == 'fsync']), 1 + len(dirs))

    def test_u4_sync_failure_is_reported_at_that_sync(self):
        with tempfile.TemporaryDirectory() as d:
            jf = os.path.join(d, 'journal.jsonl')
            wr(jf, 'x\n')
            os.environ['JP108_FIXTURE_FAULTS'] = json.dumps({'syncfs': 'EIO'})
            try:
                io = g.IO()
            finally:
                del os.environ['JP108_FIXTURE_FAULTS']
            fails = g.sync_all(io, jf, [d])
            self.assertEqual([f['step'] for f in fails], ['syncfs'])

    @unittest.skipIf(g.LINUX, 'non-Linux refusal only')
    def test_u5_non_linux_refuses_every_role(self):
        p = subprocess.run([PY, '-B', GATE, 'run', '--root', '/nonexistent', '--entry', 'x'], capture_output=True, text=True)
        self.assertEqual(p.returncode, g.EXIT['DENIED'])
        self.assertIn('PLATFORM_UNSUPPORTED', p.stdout)

    def test_u6_faults_can_only_fail(self):
        """Every injected fault kind makes the call raise (SHORT leaves a torn tail, which no reader counts as a line)."""
        with tempfile.TemporaryDirectory() as d:
            for kind in ('EIO', 'ENOSPC', 'SHORT'):
                os.environ['JP108_FIXTURE_FAULTS'] = json.dumps({'write:x': kind, 'fsync:x': kind, 'read:x': kind})
                try:
                    io = g.IO()
                finally:
                    del os.environ['JP108_FIXTURE_FAULTS']
                p = os.path.join(d, kind)
                with self.assertRaises(OSError):
                    g.append_line(io, p, {'k': kind}, 'x')
                self.assertEqual(g.read_lines(g.IO(), p), [])
                if kind != 'SHORT':
                    with self.assertRaises(OSError):
                        io.fsync(0, 'fsync:x')
                    with self.assertRaises(OSError):
                        io.read_file(p, 'read:x')


# ======================================================================================== default deny, lock, authorization

@linux_only
class DefaultDeny(Fixture):
    def test_01_no_supervisor_denies_before_work(self):
        out = self.assert_denied('b1-a', 'no-supervisor-ever')
        self.assertEqual((out['status'], out['code']), ('DENIED', 'RUN_LOCK_UNAVAILABLE'))
        self.start_sup()
        self.stop_sup()
        out = self.assert_denied('b1-a', 'supervisor-gone')
        self.assertEqual(out['status'], 'GATE_UNAVAILABLE')

    def test_02_fresh_supervisor_denies_every_entry(self):
        self.start_sup()
        for b, ids in BATCHES.items():
            for i in ids:
                self.assert_denied(i, 'fresh-supervisor', 'BATCH_NOT_CONFIRMED')
        self.assert_originals('after-default-deny')

    def test_03_confirm_needs_the_lock_holder(self):
        self.start_sup()
        self.approve('op-b1', 'apply', 1)
        self.approve('op-b1', 'unfence', 1)
        self.op('apply', 'op-b1', 1)
        # a direct request from a process that is not the lock holder's child
        out = g.ask(self.root, {'cmd': 'confirm', 'batch': 1, 'operation_id': 'op-b1'})
        evidence(test=self.id(), step='confirm-without-lock', status=out['status'], code=out.get('code'))
        self.assertEqual((out['status'], out['code']), ('CONFIRM_REFUSED', 'LOCK_NOT_HELD'))
        self.assert_denied('b1-a', 'after-refused-confirm', 'BATCH_NOT_CONFIRMED')

    def test_04_owner_approval_bound_to_operation_registry_package(self):
        self.start_sup()
        rc, out, _ = self.op('apply', 'op-b1', 1)
        self.assertEqual(out['code'], 'OWNER_APPROVAL_MISSING')
        self.assertFalse(os.path.exists(os.path.join(self.root, 'state', 'op-b1')), 'refused before the first write')
        p = os.path.join(self.root, 'trusted', 'approve-op-b1-apply.json')
        wr(p, json.dumps({'operation_id': 'op-b1', 'action': 'apply', 'batch': 1, 'registry_sha256': '0' * 64,
                          'package_sha256': self.reg['package']['sha256']}))
        rc, out, _ = self.op('apply', 'op-b1', 1)
        self.assertEqual(out['code'], 'OWNER_APPROVAL_MISMATCH')
        os.chmod(p, 0o666)
        rc, out, _ = self.op('apply', 'op-b1', 1)
        self.assertEqual(out['code'], 'TRUST_FILE_IDENTITY')
        self.assertEqual(self.modes(1), {'b1-a': '0o755', 'b1-b': '0o755'})
        self.assertIsNone(self.lock_state())

    def test_05_admission_bound_to_entry_argv_and_run_lock(self):
        self.start_sup()
        self.open_batch(1)
        rc, out, new = self.run_entry('b1-a', argv=('--tick', '--extra'), step='argv-mismatch')
        self.assertEqual(((out.get('gate') or {}).get('code'), new), ('ARGV_NOT_REGISTERED', []))
        rc, out, new = self.run_entry('nope', step='unknown-entry')
        self.assertEqual((rc, out['code']), (g.EXIT['DENIED'], 'UNKNOWN_ENTRY'))
        self.assert_denied('b2-a', 'other-batch', 'BATCH_NOT_CONFIRMED')
        raw = g.ask(self.root, {'cmd': 'admit', 'entry': 'b1-a', 'argv': ['--tick'], 'registry_sha256': self.digest,
                                'package_sha256': self.reg['package']['sha256']})
        evidence(test=self.id(), step='admit-without-run-lock', status=raw['status'], code=raw.get('code'))
        self.assertEqual((raw['status'], raw['code']), ('DENIED', 'RUN_LOCK_NOT_HELD'))
        self.assert_runs('b1-a', 'approved-entry')

    def test_06_registry_change_without_anchor_denies(self):
        self.start_sup()
        self.open_batch(1)
        reg = dict(self.reg, timers=self.reg['timers'])
        reg['note'] = 'changed'
        wr(os.path.join(self.root, 'registry.json'), json.dumps(reg))
        rc, out, new = self.run_entry('b1-a', step='registry-changed')
        self.assertEqual((rc, out['code'], new), (g.EXIT['DENIED'], 'REGISTRY_ANCHOR_MISSING', []))


# ======================================================================================== normal flow and takeover

@linux_only
class NormalFlow(Fixture):
    def test_10_three_batches_drain_recover_unfence_then_controlled_takeover(self):
        sup = self.start_sup()
        cov = subprocess.run([PY, '-B', GATE, 'coverage', '--root', self.root], capture_output=True, text=True)
        c = lines(cov.stdout)[-1]
        evidence(test=self.id(), step='preflight-coverage', status=c['status'], timers=[(t['timer'], t['class']) for t in c['timers']])
        self.assertEqual(c['status'], 'COVERAGE_OK')
        self.assertEqual(len(c['timers']), 6)
        reg = g.load_registry(g.IO(), self.root)
        self.assertTrue(g.readback(g.IO(), self.root, reg, {})['ok'])
        for b in BATCHES:
            op = 'op-b%d' % b
            for a in ('apply', 'recover', 'unfence'):
                self.approve(op, a, b)
            rc, out, rel = self.op('apply', op, b)
            self.assertEqual((rc, out['status'], rel['status']), (0, 'APPLIED', 'LOCK_RELEASED'), out)
            self.assertEqual(set(self.modes(b).values()), {'0o0'})
            for i in BATCHES[b]:
                self.assert_denied(i, 'during-retirement-b%d' % b, 'BATCH_NOT_CONFIRMED')
        rc, out, _ = self.op('recover', 'op-b1', 1)
        self.assertEqual(out['status'], 'RECOVERED_GATE_STAYS_DENIED')
        self.assert_denied('b1-a', 'after-recover', 'BATCH_NOT_CONFIRMED')
        rb = g.readback(g.IO(), self.root, reg, g.all_ops(g.IO(), self.root))
        self.assertTrue(rb['ok'], rb)
        rc, out, rel = self.op('unfence', 'op-b1', 1)
        self.assertEqual((rc, out['status']), (0, 'UNFENCED_CONFIRMED'), out)
        conf = out['gate']
        self.assertEqual((conf['registry_sha256'], conf['package_sha256'], conf['boot']), (self.digest, self.reg['package']['sha256'], sup['boot']))
        self.assertIsInstance(conf['lock']['holder'], int)
        self.assertIsNone(self.lock_state(), 'lock released by its holder after the whole chain ended')
        for i in BATCHES[1]:
            self.assert_runs(i, 'controlled-takeover-b1')
        # scheduled trigger: the timer's own ExecStart goes through the same shim and the same rule
        t1 = rd(os.path.join(self.root, 'timers', 't1.service')).split('ExecStart=')[1].split()
        before = len(self.biz('b1-a'))
        p = subprocess.run(t1, capture_output=True, text=True)
        new = self.biz('b1-a')[before:]
        evidence(test=self.id(), step='scheduled-b1', role='scheduler', exec=t1, exit=p.returncode, raw=lines(p.stdout),
                 business_writes=len(new), business=new, registry_sha256=self.digest, package_sha256_measured=self.package_measured())
        self.assertEqual(p.returncode, 0)
        self.assertEqual([x['ev'] for x in new], ['start', 'done'])
        t2 = rd(os.path.join(self.root, 'timers', 't2.service')).split('ExecStart=')[1].split()
        before = len(self.biz('b2-a'))
        p = subprocess.run(t2, capture_output=True, text=True)
        new = self.biz('b2-a')[before:]
        evidence(test=self.id(), step='scheduled-b2-denied', role='scheduler', exec=t2, exit=p.returncode, raw=lines(p.stdout),
                 business_writes=len(new), business=new, registry_sha256=self.digest, package_sha256_measured=self.package_measured())
        self.assertEqual((p.returncode, new), (g.EXIT['DENIED'], []))
        for b in (2, 3):
            for i in BATCHES[b]:
                self.assert_denied(i, 'still-retired-b%d' % b, 'BATCH_NOT_CONFIRMED')
        self.assertEqual(len(self.biz('b1-a')), 4)  # the earlier products stay: start/done twice
        self.assert_originals('end-normal-flow')

    def test_11_inflight_work_and_its_detached_grandchild_are_drained_first(self):
        self.start_sup()
        self.open_batch(1)
        wr(os.path.join(self.root, 'ctl', 'hold-b1-a'), '')
        wr(os.path.join(self.root, 'ctl', 'grandchild-b1-a'), '')
        job, _ = self.bg_run('b1-a')
        for _ in range(200):
            if len(self.biz('b1-a')) >= 1:
                break
            time.sleep(0.05)
        self.approve('op-b1-r2', 'apply', 1)
        rc, out, rel = self.op('apply', 'op-b1-r2', 1, drain=1.0, step='apply-while-inflight')
        self.assertEqual((rc, out['status']), (g.EXIT['DRAIN_INCOMPLETE'], 'DRAIN_INCOMPLETE'), out)
        self.assertEqual(len(out['gate']['inflight']), 1, 'the close lists the work accepted before it')
        self.assertFalse(os.path.exists(os.path.join(self.root, 'state', 'op-b1-r2')))
        self.assertEqual(self.modes(1), {'b1-a': '0o755', 'b1-b': '0o755'}, 'no state change before drain')
        self.assert_denied('b1-b', 'closed-while-draining', 'BATCH_NOT_CONFIRMED')
        wr(os.path.join(self.root, 'ctl', 'release-b1-a'), '')
        job.wait(timeout=30)
        for _ in range(200):  # the detached grandchild still holds the inherited run lock until it ends
            if any(x['ev'] == 'grandchild-done' for x in self.biz('b1-a')):
                break
            time.sleep(0.05)
        rc, out, rel = self.op('apply', 'op-b1-r2', 1, step='apply-after-drain')
        self.assertEqual((rc, out['status']), (0, 'APPLIED'), out)
        evs = [x['ev'] for x in self.biz('b1-a')]
        self.assertEqual(sorted(evs), sorted(['start', 'done', 'grandchild-done']))
        self.assert_denied('b1-a', 'refenced', 'BATCH_NOT_CONFIRMED')


NODE = next((os.path.join(d, 'node') for d in os.environ.get('PATH', '').split(os.pathsep) if os.access(os.path.join(d, 'node'), os.X_OK)), None)
LOCK_MODULE = HERE.parents[1] / 'podcast' / 'tools' / 'lib' / 'production-lock.mjs'
NODE_HOLD = '''import fs from 'node:fs'
import { withProductionLock } from %s
const [podcast, ready, release] = process.argv.slice(2)
const r = await withProductionLock(podcast, async () => {
  fs.writeFileSync(ready, String(process.pid))
  while (!fs.existsSync(release)) await new Promise(res => setTimeout(res, 50))
  return 'held'
})
console.log(JSON.stringify({ busy: r.busy, holder: r.holder ?? null, value: r.value ?? null }))
'''


@linux_only
@unittest.skipUnless(NODE, 'node needed for the base production-lock.mjs contention check')
class LockContract(Fixture):
    def node_lock(self, ready, release):
        script = os.path.join(self.root, 'logs', 'nodehold.mjs')
        wr(script, NODE_HOLD % json.dumps('file://' + str(LOCK_MODULE)))
        return subprocess.Popen([NODE, script, os.path.join(self.root, 'runtime', 'podcast'), ready, release],
                                stdout=subprocess.PIPE, text=True)

    def test_12_both_directions_with_base_production_lock_and_whole_chain(self):
        ctl = os.path.join(self.root, 'ctl')
        child = ('import os, sys, time\n'
                 'if os.fork() == 0:\n'
                 '    os.setsid()\n'
                 '    if os.fork() == 0:\n'
                 '        while not os.path.exists(sys.argv[1]): time.sleep(0.05)\n'
                 '        os._exit(0)\n'
                 '    os._exit(0)\n'
                 'os.wait()\n')
        gc = os.path.join(ctl, 'grandchild-go')
        h = subprocess.Popen([PY, '-B', GATE, 'hold', '--root', self.root, '--', PY, '-c', child, gc], stdout=subprocess.PIPE, text=True)
        self.bg.append(h)
        while not self.lock_state():
            time.sleep(0.05)
        time.sleep(0.5)  # the held child has exited; its detached grandchild still runs
        held = self.lock_state()
        n = self.node_lock(os.path.join(ctl, 'n-ready'), os.path.join(ctl, 'n-release'))
        busy = json.loads(n.communicate(timeout=30)[0])
        evidence(test=self.id(), step='node-vs-hold', node=busy, lock=held)
        self.assertEqual((busy['busy'], busy['holder']), (True, str(h.pid)))
        self.assertIsNone(h.poll(), 'holder keeps the lock while a detached descendant still runs')
        wr(gc, '')
        out = lines(h.communicate(timeout=30)[0])
        self.assertEqual(out[-1]['status'], 'LOCK_RELEASED')
        self.assertIsNone(self.lock_state())
        n = self.node_lock(os.path.join(ctl, 'n2-ready'), os.path.join(ctl, 'n2-release'))
        self.bg.append(n)
        while not os.path.exists(os.path.join(ctl, 'n2-ready')):
            time.sleep(0.05)
        node_lock = self.lock_state()
        p = subprocess.run([PY, '-B', GATE, 'hold', '--root', self.root, '--', PY, '-c', 'pass'], capture_output=True, text=True)
        evidence(test=self.id(), step='hold-vs-node', exit=p.returncode, out=lines(p.stdout))
        self.assertEqual((p.returncode, lines(p.stdout)[-1]['status']), (g.EXIT['BUSY'], 'LOCK_BUSY'))
        self.assertEqual(self.lock_state(), node_lock, 'the other holder\'s lock is left untouched')
        wr(os.path.join(ctl, 'n2-release'), '')
        self.assertEqual(json.loads(n.communicate(timeout=30)[0])['value'], 'held')
        self.assertIsNone(self.lock_state())


@linux_only
class Interruption(Fixture):
    def setUp(self):
        super().setUp()
        self.start_sup()
        for a in ('apply', 'recover', 'unfence'):
            self.approve('op-b1', a, 1)
        rc, out, _ = self.op('apply', 'op-b1', 1)
        self.assertEqual(out['status'], 'APPLIED')

    def deny_all(self, step):
        for i in BATCHES[1]:
            self.assert_denied(i, step)

    def test_20_unfence_killed_mid_batch_needs_recover_then_new_unfence(self):
        rc, out, rel = self.op('unfence', 'op-b1', 1, faults={'crash:unfence-chmod-1': 'CRASH'}, step='unfence-killed-mid-batch')
        self.assertEqual(rel['status'], 'LOCK_RELEASED', 'holder proved the chain ended')
        modes = self.modes(1)
        evidence(test=self.id(), step='modes-after-kill', modes=modes)
        self.assertEqual(sorted(modes.values()), ['0o0', '0o755'], 'one dir already back to its registered mode')
        self.deny_all('after-mid-batch-kill')  # the restored dir still cannot start: the gate never confirmed
        out = self.confirm_clean('op-b1', 1)
        self.assertEqual(out['code'], 'OPEN_RUN_RECOVER_FIRST')
        self.approve('op-b1-x', 'apply', 1)
        self.assertIn(self.op('apply', 'op-b1-x', 1)[1]['code'], ('OPEN_RUN_RECOVER_FIRST', 'BATCH_HELD_BY_ANOTHER_OPERATION'))
        self.assertFalse(os.path.exists(os.path.join(self.root, 'state', 'op-b1-x')))
        self.assertEqual(self.op('unfence', 'op-b1', 1)[1]['code'], 'OPEN_RUN_RECOVER_FIRST')
        self.deny_all('before-recover')
        rc, out, _ = self.op('recover', 'op-b1', 1)
        self.assertEqual(out['status'], 'RECOVERED_GATE_STAYS_DENIED')
        self.assertEqual(set(self.modes(1).values()), {'0o0'})
        self.deny_all('after-recover')
        rc, out, _ = self.op('unfence', 'op-b1', 1, step='new-holder-unfence')
        self.assertEqual(out['status'], 'UNFENCED_CONFIRMED', out)
        self.assert_runs('b1-a', 'after-takeover')
        self.assert_originals('end')

    def test_21_killed_after_closure_written_before_its_sync(self):
        rc, out, rel = self.op('unfence', 'op-b1', 1, faults={'crash:unfence-commit-written': 'CRASH'}, step='killed-commit-unsynced')
        self.assertEqual(rel['status'], 'LOCK_RELEASED')
        self.deny_all('closure-unsynced')
        out = self.confirm_clean('op-b1', 1)  # new holder: re-verify, sync, durable confirmation
        self.assertEqual(out['status'], 'CONFIRMED', out)
        self.assert_runs('b1-a', 'after-takeover')

    def test_22_killed_after_durable_closure_before_admission(self):
        rc, out, rel = self.op('unfence', 'op-b1', 1, faults={'crash:unfence-before-confirm': 'CRASH'}, step='killed-before-confirm')
        self.assertEqual(rel['status'], 'LOCK_RELEASED')
        self.deny_all('synced-not-admitted')
        self.assertEqual(self.confirm_clean('op-b1', 1)['status'], 'CONFIRMED')
        self.assert_runs('b1-b', 'after-takeover')

    def test_23_supervisor_dies_after_sync_before_opening(self):
        self.start_sup(faults={'crash:confirm-after-sync': 'CRASH'})
        rc, out, rel = self.op('unfence', 'op-b1', 1, step='supervisor-killed-in-confirm')
        self.assertEqual(out['status'], 'UNFENCED_UNAVAILABLE')
        self.deny_all('supervisor-down')
        self.start_sup()
        self.deny_all('restarted-supervisor')
        # the durable CONFIRM_PENDING has no confirmation: the sync outcome is unknown to the new supervisor
        self.assertEqual(self.confirm_clean('op-b1', 1)['code'], 'SUSPECT_CLOSURE_RECOVER_FIRST')
        self.assertEqual(self.op('recover', 'op-b1', 1)[1]['status'], 'RECOVERED_GATE_STAYS_DENIED')
        self.deny_all('recovered')
        self.assertEqual(self.op('unfence', 'op-b1', 1)[1]['status'], 'UNFENCED_CONFIRMED')
        self.assert_runs('b1-a', 'after-restart-takeover')

    def test_24_supervisor_restart_forgets_every_admission_right(self):
        rc, out, _ = self.op('unfence', 'op-b1', 1)
        self.assertEqual(out['status'], 'UNFENCED_CONFIRMED')
        self.assert_runs('b1-a', 'open')
        self.stop_sup()
        self.deny_all('supervisor-killed')
        old = rd(os.path.join(self.root, 'gate', 'confirmations.jsonl'))
        self.start_sup()
        self.deny_all('restart-old-confirmation-not-honoured')
        self.assertEqual(rd(os.path.join(self.root, 'gate', 'confirmations.jsonl')), old)
        self.assertEqual(self.confirm_clean('op-b1', 1)['status'], 'CONFIRMED')
        self.assert_runs('b1-a', 'after-reconfirm')

    def test_25_holder_killed_lock_left_hold(self):
        """The holder dies while its op waits for the drain: the op refuses before its first write, the lock stays
        (never cleared), the next holder is BUSY and the gate stays denied: HOLD."""
        rc, out, _ = self.op('unfence', 'op-b1', 1)
        self.assertEqual(out['status'], 'UNFENCED_CONFIRMED')
        wr(os.path.join(self.root, 'ctl', 'hold-b1-a'), '')
        job, _ = self.bg_run('b1-a')
        while not self.biz('b1-a'):
            time.sleep(0.05)
        self.approve('op-b1-r2', 'apply', 1)
        holder, _ = self.bg_proc([PY, '-B', GATE, 'hold', '--root', self.root, '--', PY, '-B', GATE, 'op', '--root', self.root,
                                  '--action', 'apply', '--operation-id', 'op-b1-r2', '--batch', '1', '--drain-timeout-s', '30'],
                                 'hold-apply')
        for _ in range(200):
            if self.lock_state():
                break
            time.sleep(0.05)
        time.sleep(0.5)
        lock_before = self.lock_state()
        holder.send_signal(signal.SIGKILL)
        holder.wait()
        wr(os.path.join(self.root, 'ctl', 'release-b1-a'), '')
        job.wait(timeout=30)
        time.sleep(1.0)
        self.assertFalse(os.path.exists(os.path.join(self.root, 'state', 'op-b1-r2')), 'orphaned op wrote nothing')
        self.assertEqual(self.modes(1), {'b1-a': '0o755', 'b1-b': '0o755'})
        self.assertEqual(self.lock_state(), lock_before, 'lock left in place, unchanged')
        rc, out, rel = self.op('recover', 'op-b1', 1, step='next-holder')
        self.assertEqual((rc, rel['status']), (g.EXIT['BUSY'], 'LOCK_BUSY'))
        self.deny_all('hold')
        evidence(test=self.id(), step='HOLD', lock=self.lock_state())

    def test_27_apply_killed_mid_batch_then_recover(self):
        self.approve('op-b2', 'apply', 2)
        self.approve('op-b2', 'recover', 2)
        self.approve('op-b2', 'unfence', 2)
        rc, out, rel = self.op('apply', 'op-b2', 2, faults={'crash:apply-chmod-1': 'CRASH'}, step='apply-killed-mid-batch')
        self.assertEqual(rel['status'], 'LOCK_RELEASED')
        self.assertEqual(sorted(self.modes(2).values()), ['0o0', '0o755'])
        for i in BATCHES[2]:
            self.assert_denied(i, 'apply-interrupted', 'BATCH_NOT_CONFIRMED')
        self.assertEqual(self.op('unfence', 'op-b2', 2)[1]['code'], 'OPEN_RUN_RECOVER_FIRST')
        self.assertEqual(self.op('recover', 'op-b2', 2)[1]['status'], 'RECOVERED_GATE_STAYS_DENIED')
        self.assertEqual(set(self.modes(2).values()), {'0o0'})
        self.assertEqual(self.op('unfence', 'op-b2', 2)[1]['status'], 'UNFENCED_CONFIRMED')
        self.assert_runs('b2-b', 'after-apply-recovery')

    def test_28_recover_killed_mid_way_is_retried(self):
        rc, out, rel = self.op('unfence', 'op-b1', 1, faults={'crash:unfence-chmod-1': 'CRASH'})
        rc, out, rel = self.op('recover', 'op-b1', 1, faults={'crash:recover-chmod-1': 'CRASH'}, step='recover-killed')
        self.assertEqual(rel['status'], 'LOCK_RELEASED')
        self.deny_all('recover-interrupted')
        self.assertEqual(self.confirm_clean('op-b1', 1)['code'], 'OPEN_RUN_RECOVER_FIRST')
        self.assertEqual(self.op('recover', 'op-b1', 1)[1]['status'], 'RECOVERED_GATE_STAYS_DENIED')
        self.deny_all('recovered')
        self.assertEqual(self.op('unfence', 'op-b1', 1)[1]['status'], 'UNFENCED_CONFIRMED')
        self.assert_runs('b1-a', 'after-retry')

    def test_26_unfinished_admission_after_supervisor_loss_keeps_deny(self):
        rc, out, _ = self.op('unfence', 'op-b1', 1)
        wr(os.path.join(self.root, 'ctl', 'hold-b1-a'), '')
        job, _ = self.bg_run('b1-a')
        while not self.biz('b1-a'):
            time.sleep(0.05)
        self.stop_sup()
        job.send_signal(signal.SIGKILL)  # shim dies; its work child lives on holding the run lock
        job.wait()
        self.start_sup()
        self.assertEqual(self.confirm_clean('op-b1', 1)['code'], 'BATCH_NOT_DRAINED')
        wr(os.path.join(self.root, 'ctl', 'release-b1-a'), '')
        for _ in range(200):
            if [x for x in self.biz('b1-a') if x['ev'] == 'done']:
                break
            time.sleep(0.05)
        time.sleep(0.3)
        out = self.confirm_clean('op-b1', 1)
        self.assertEqual(out['code'], 'UNFINISHED_ADMISSIONS', 'no receipt for an admitted start: unclear, stays denied')
        self.deny_all('unfinished-admission')


# ======================================================================================== benign I/O failures

@linux_only
class IOFaults(Fixture):
    def setUp(self):
        super().setUp()
        self.start_sup()
        for a in ('apply', 'recover', 'unfence'):
            self.approve('op-b1', a, 1)
        self.assertEqual(self.op('apply', 'op-b1', 1)[1]['status'], 'APPLIED')

    def supervisor_fault(self, faults, code, suspect):
        self.start_sup(faults=faults)
        conf = os.path.join(self.root, 'gate', 'confirmations.jsonl')
        rc, out, rel = self.op('unfence', 'op-b1', 1, step='unfence-with-supervisor-fault')
        self.assertEqual(out['gate']['status'], 'CONFIRM_REFUSED', out)
        self.assertEqual(out['gate']['code'], code, out)
        evidence(test=self.id(), step='visible', supervisor_faults=faults, code=out['gate']['code'],
                 confirmation_bytes=os.path.getsize(conf) if os.path.exists(conf) else 0,
                 confirmations_visible=[(x.get('attempt'), x.get('closure_hash')) for x in lines(rd(conf))] if os.path.exists(conf) else [],
                 pending=lines(rd(os.path.join(self.root, 'gate', 'pending.jsonl'))) if os.path.exists(os.path.join(self.root, 'gate', 'pending.jsonl')) else [])
        for i in BATCHES[1]:
            self.assert_denied(i, 'after-fault')
        self.start_sup()  # fault gone, new supervisor
        for i in BATCHES[1]:
            self.assert_denied(i, 'new-supervisor')
        out = self.confirm_clean('op-b1', 1)
        if suspect:
            self.assertEqual(out['code'], 'SUSPECT_CLOSURE_RECOVER_FIRST')
            self.assertEqual(self.op('recover', 'op-b1', 1)[1]['status'], 'RECOVERED_GATE_STAYS_DENIED')
            self.assert_denied('b1-a', 'recovered')
            out = self.op('unfence', 'op-b1', 1)[1]['gate']
        self.assertEqual(out['status'], 'CONFIRMED', out)
        self.assert_runs('b1-a', 'after-fault-takeover')
        self.assert_originals('end')

    def test_30_journal_file_sync_eio(self):
        self.supervisor_fault({'fsync:sync-journal': 'EIO'}, 'SYNC_FAILED', True)

    def test_31_directory_sync_eio(self):
        self.supervisor_fault({'fsync:sync-dir': 'EIO'}, 'SYNC_FAILED', True)

    def test_32_target_file_system_syncfs_eio(self):
        self.supervisor_fault({'syncfs': 'EIO'}, 'SYNC_FAILED', True)

    def test_33_confirmation_short_write(self):
        self.supervisor_fault({'write:confirmation': 'SHORT'}, 'CONFIRMATION_NOT_DURABLE', True)

    def test_34_confirmation_enospc(self):
        self.supervisor_fault({'write:confirmation': 'ENOSPC'}, 'CONFIRMATION_NOT_DURABLE', True)

    def test_35_confirmation_sync_eio(self):
        """B6: the confirmation record's own fsync fails: it is cut back (not visible), its pending stays unresolved,
        so even a restarted supervisor requires recover."""
        self.supervisor_fault({'fsync:confirmation': 'EIO'}, 'CONFIRMATION_NOT_DURABLE', True)

    def test_35b_confirmation_directory_sync_eio(self):
        self.supervisor_fault({'fsync:confirmation-dir': 'EIO'}, 'CONFIRMATION_NOT_DURABLE', True)

    def test_36_full_readback_eio(self):
        self.supervisor_fault({'read:readback': 'EIO'}, 'READBACK_FAILED', False)

    def test_37_pending_record_enospc_refuses_before_any_sync(self):
        self.supervisor_fault({'write:pending': 'ENOSPC'}, 'CONFIRM_PENDING_NOT_DURABLE', False)

    def test_38_sync_failure_and_suspect_record_failure_survive_restart(self):
        """B6: syncfs fails and the suspect record cannot be written either: after a restart the durable
        CONFIRM_PENDING without a confirmation still refuses the closure until recover."""
        self.supervisor_fault({'syncfs': 'EIO', 'write:suspect': 'ENOSPC'}, 'SYNC_FAILED', True)
        self.assertFalse(os.path.exists(os.path.join(self.root, 'gate', 'suspect.jsonl')) and
                         lines(rd(os.path.join(self.root, 'gate', 'suspect.jsonl'))))

    def op_fault(self, faults):
        rc, out, rel = self.op('unfence', 'op-b1', 1, faults=faults, step='unfence-with-journal-fault')
        self.assertEqual(out['status'], 'UNFENCE_NOT_CLOSED', out)
        self.assertEqual(rel['status'], 'LOCK_RELEASED')
        jp = os.path.join(self.root, 'state', 'op-b1', 'journal.jsonl')
        evidence(test=self.id(), step='journal-visible', bytes=os.path.getsize(jp), journal=out.get('journal'))
        for i in BATCHES[1]:
            self.assert_denied(i, 'before-recovery')
        self.approve('op-b1-x', 'apply', 1)
        self.assertIn(self.op('apply', 'op-b1-x', 1, step='apply-before-recovery')[1].get('code'),
                      ('OPEN_RUN_RECOVER_FIRST', 'SUSPECT_CLOSURE_RECOVER_FIRST', 'BATCH_HELD_BY_ANOTHER_OPERATION'))
        self.assertFalse(os.path.exists(os.path.join(self.root, 'state', 'op-b1-x')))
        self.assertIn(self.op('unfence', 'op-b1', 1, step='unfence-before-recovery')[1].get('code'), ('OPEN_RUN_RECOVER_FIRST', 'SUSPECT_CLOSURE_RECOVER_FIRST'))
        self.assertIn(self.confirm_clean('op-b1', 1)['code'], ('OPEN_RUN_RECOVER_FIRST', 'SUSPECT_CLOSURE_RECOVER_FIRST'))
        self.assertEqual(self.op('recover', 'op-b1', 1)[1]['status'], 'RECOVERED_GATE_STAYS_DENIED')
        self.assertEqual(self.op('unfence', 'op-b1', 1)[1]['status'], 'UNFENCED_CONFIRMED')
        self.assert_runs('b1-a', 'after-recovery')

    def test_40_closing_line_short_write(self):
        self.op_fault({'write:journal-close': 'SHORT'})

    def test_41_closing_line_enospc(self):
        self.op_fault({'write:journal-close': 'ENOSPC'})

    def test_42_commit_sync_eio(self):
        self.op_fault({'fsync:journal-commit': 'EIO'})

    def test_43_commit_dir_sync_eio(self):
        self.op_fault({'fsync:journal-commit-dir': 'EIO'})

    def test_44_commit_sync_eio_and_journal_full_marks_suspect(self):
        """COMMIT visible but its sync failed and nothing more can be appended: the op asks the gate to hold the
        closure suspect, so it is refused until recover."""
        self.op_fault({'fsync:journal-commit': 'EIO', 'write:journal-unconfirmed': 'ENOSPC'})
        rows = lines(rd(os.path.join(self.root, 'gate', 'suspect.jsonl')))
        self.assertEqual(rows[0]['reason'], 'CLOSE_UNCONFIRMED')


# ======================================================================================== round 2 defenses (review r1)

def children_of(pid):
    try:
        return [int(x) for x in rd('/proc/%d/task/%d/children' % (pid, pid)).split()]
    except OSError:
        return []


@linux_only
class Round2(Fixture):
    def setUp(self):
        super().setUp()
        self.start_sup()
        self.open_batch(1)

    def grants(self):
        gp = os.path.join(self.root, 'gate', 'grants.jsonl')
        return lines(rd(gp)) if os.path.exists(gp) else []

    def test_60_failed_reconfirmation_withdraws_open_admissions(self):
        """B1: an authorized re-confirmation that fails (drifted original -> readback) withdraws the batch; so does
        any refused confirm request.  Admission returns only with a new successful confirmation."""
        self.assert_runs('b1-a', 'open')
        pres = os.path.join(self.root, self.reg['preserved'][0]['path'])
        orig = rd(pres, True)
        wr(pres, b'drifted\n')
        out = self.confirm_clean('op-b1', 1)
        self.assertEqual(out['code'], 'READBACK_FAILED')
        self.assert_denied('b1-a', 'after-failed-reconfirm', 'BATCH_NOT_CONFIRMED')
        wr(pres, orig)
        self.assertEqual(self.confirm_clean('op-b1', 1)['status'], 'CONFIRMED')
        self.assert_runs('b1-b', 'reconfirmed')
        raw = g.ask(self.root, {'cmd': 'confirm', 'batch': 1, 'operation_id': 'op-b1'})
        evidence(test=self.id(), step='refused-confirm-from-non-holder', status=raw['status'], code=raw.get('code'))
        self.assertEqual(raw['code'], 'LOCK_NOT_HELD')
        self.assert_denied('b1-a', 'after-refused-confirm', 'BATCH_NOT_CONFIRMED')

    def receipt_fault(self, faults, done_visible=False, sup_faults=None):
        if sup_faults:
            self.start_sup(faults=sup_faults)
            self.assertEqual(self.confirm_clean('op-b1', 1)['status'], 'CONFIRMED')
        p, log = self.bg_run('b1-a', faults)
        p.wait(timeout=60)
        evidence(test=self.id(), step='shim-receipt-fault', faults=faults, supervisor_faults=sup_faults, exit=p.returncode,
                 shim_pid=p.pid, business=self.biz('b1-a'), raw=lines(rd(log)))
        self.assertNotEqual(p.returncode, 0)
        self.assertEqual([x['ev'] for x in self.biz('b1-a')], ['start', 'done'], 'the work ran; only its receipt failed')
        adm = self.grants()[-1]['admission']
        self.assertEqual(os.path.exists(os.path.join(self.rdir(), adm + '.done')), done_visible)
        if sup_faults:
            self.start_sup()
        return adm

    def assert_unfinished_holds(self, adm, step):
        self.approve('op-b1-r2', 'apply', 1)
        rc, out, _ = self.op('apply', 'op-b1-r2', 1, step=step + '-apply')
        self.assertEqual((out.get('code'), out['detail']['inflight']), ('UNFINISHED_ADMISSIONS', [adm]), out)
        self.assertFalse(os.path.exists(os.path.join(self.root, 'state', 'op-b1-r2')), 'no write before the receipts')
        jp = os.path.join(self.root, 'state', 'op-b1', 'journal.jsonl')
        before, modes = rd(jp, True), self.modes(1)
        rc, out, _ = self.op('recover', 'op-b1', 1, step=step + '-recover')
        self.assertEqual(out.get('code'), 'UNFINISHED_ADMISSIONS', out)  # B3: recover is a change too
        self.assertEqual((rd(jp, True), self.modes(1)), (before, modes))
        self.assertEqual(self.confirm_clean('op-b1', 1)['code'], 'UNFINISHED_ADMISSIONS')
        self.assert_denied('b1-a', step + '-denied')

    def test_61_short_receipt_never_counts(self):
        """B2: a torn receipt (short write) stays a temp file without the .done name."""
        adm = self.receipt_fault({'write:receipt': 'SHORT'})
        self.assertTrue(os.path.exists(os.path.join(self.rdir(), '.%s.tmp' % adm)))
        self.assert_unfinished_holds(adm, 'short-receipt')

    def test_62_unsynced_receipt_never_counts(self):
        adm = self.receipt_fault({'fsync:receipt': 'EIO'})
        self.assert_unfinished_holds(adm, 'unsynced-receipt')

    def test_63_empty_done_leftover_is_not_a_receipt(self):
        """B2: the .done name with no complete matching content (e.g. an empty leftover) proves nothing."""
        adm = self.receipt_fault({'write:receipt': 'ENOSPC'})
        wr(os.path.join(self.rdir(), adm + '.done'), b'')
        self.assert_unfinished_holds(adm, 'empty-done')

    def test_63b_done_visible_but_directory_sync_failed(self):
        """B2: renamed to .done, then the directory fsync fails: a complete .done is visible, yet it never counts."""
        adm = self.receipt_fault({'fsync:receipt-dir': 'EIO'}, done_visible=True)
        self.assert_unfinished_holds(adm, 'dir-sync-failed')

    def test_63c_shim_killed_between_rename_and_directory_sync(self):
        adm = self.receipt_fault({'crash:receipt-renamed': 'CRASH'}, done_visible=True)
        self.assert_unfinished_holds(adm, 'killed-after-rename')

    def test_63d_supervisor_cannot_sync_the_reported_receipt(self):
        adm = self.receipt_fault(None, done_visible=True, sup_faults={'fsync:finish-receipt-dir': 'EIO'})
        self.assert_unfinished_holds(adm, 'supervisor-finish-sync-failed')

    def finished_fault(self, fault):
        adm = self.receipt_fault(None, done_visible=True, sup_faults={fault: 'EIO' if 'fsync' in fault else 'SHORT'})
        fp = os.path.join(self.root, 'gate', 'finished.jsonl')
        visible = lines(rd(fp)) if os.path.exists(fp) else []
        evidence(test=self.id(), step='finished-visible', fault=fault, finished=visible,
                 bytes=os.path.getsize(fp) if os.path.exists(fp) else 0)
        self.assertNotIn(adm, [x['admission'] for x in visible], 'a FINISHED that failed to be durable is cut back')
        self.assert_unfinished_holds(adm, 'finished-' + fault)

    def test_63f_finished_record_sync_eio(self):
        """B2: the supervisor's own FINISHED record fails its fsync: not visible, not counted."""
        self.finished_fault('fsync:finished')

    def test_63g_finished_record_directory_sync_eio(self):
        self.finished_fault('fsync:finished-dir')

    def test_63h_finished_record_short_write(self):
        self.finished_fault('write:finished')

    def test_63i_only_the_starting_shim_can_report_the_end(self):
        """M2: the end is reported by the very shim process that got GO (peer pid + pidfd), and only once its work
        chain has no living process; a report from any other process of the caller account is refused."""
        wr(os.path.join(self.root, 'ctl', 'hold-b1-a'), '')
        p, log = self.bg_run('b1-a')
        while not self.biz('b1-a'):
            time.sleep(0.05)
        adm = self.grants()[-1]['admission']
        out = g.ask(self.root, {'cmd': 'finish', 'admission': adm, 'receipt_sha256': '0' * 64})
        evidence(test=self.id(), step='finish-from-other-process', status=out['status'], code=out.get('code'))
        self.assertEqual((out['status'], out['code']), ('NOT_FINISHED', 'NOT_THE_STARTING_SHIM'))
        wr(os.path.join(self.root, 'ctl', 'release-b1-a'), '')
        p.wait(timeout=30)
        self.assertEqual(p.returncode, 0)
        self.assertEqual(lines(rd(log))[-1]['finish']['status'], 'FINISHED')

    def test_63j_no_provisioned_receipt_dir_no_start(self):
        """M2: the caller's receipt directory is provisioned, never created by the shim; without it nothing starts."""
        os.rmdir(self.rdir())
        rc, out, new = self.run_entry('b1-a', step='receipt-dir-missing')
        self.assertEqual(((out.get('gate') or {}).get('code'), (out.get('gate') or {}).get('phase'), new),
                         ('RECEIPT_DIR_NOT_PROVISIONED', 'start', []))
        self.assertEqual(self.grants(), [])

    def test_63k_late_report_after_supervisor_restart_stays_unfinished(self):
        """M2/B2: the supervisor that pinned the shim is gone; the shim's report to the new one is refused."""
        wr(os.path.join(self.root, 'ctl', 'hold-b1-a'), '')
        p, log = self.bg_run('b1-a')
        while not self.biz('b1-a'):
            time.sleep(0.05)
        adm = self.grants()[-1]['admission']
        self.start_sup()
        wr(os.path.join(self.root, 'ctl', 'release-b1-a'), '')
        p.wait(timeout=60)
        out = lines(rd(log))[-1]
        evidence(test=self.id(), step='late-finish', exit=p.returncode, raw=out)
        self.assertEqual((p.returncode, out['finish']['code']), (g.EXIT['CHAIN_UNPROVEN'], 'SHIM_NOT_PINNED_BY_THIS_SUPERVISOR'))
        self.assert_unfinished_holds(adm, 'late-finish')

    def test_63e_recover_refused_while_supervisor_unreachable(self):
        """B3: without the supervisor nobody can show the work finished: recover changes nothing either."""
        self.stop_sup()
        jp = os.path.join(self.root, 'state', 'op-b1', 'journal.jsonl')
        before = rd(jp, True)
        rc, out, _ = self.op('recover', 'op-b1', 1, step='recover-supervisor-down')
        self.assertEqual(out.get('code'), 'GATE_CLOSE_NOT_CONFIRMED', out)
        self.assertEqual(rd(jp, True), before)

    def test_64_flock_free_but_chain_alive_blocks_first_write(self):
        """B3: the shim dies, its work drops the inherited run lock and keeps running: the exclusive flock succeeds,
        yet the started admission has no receipt, so apply refuses before its first write."""
        for f in ('hold-b1-a', 'closefds-b1-a'):
            wr(os.path.join(self.root, 'ctl', f), '')
        p, log = self.bg_run('b1-a')
        while not [x for x in self.biz('b1-a') if x['ev'] == 'fds-closed']:
            time.sleep(0.05)
        p.send_signal(signal.SIGKILL)
        p.wait()
        work_alive = [x['pid'] for x in self.biz('b1-a') if x['ev'] == 'start']
        self.assertTrue(os.path.exists('/proc/%d' % work_alive[0]))
        adm = self.grants()[-1]['admission']
        self.approve('op-b1-r2', 'apply', 1)
        rc, out, _ = self.op('apply', 'op-b1-r2', 1, drain=2.0, step='apply-chain-alive')
        self.assertEqual((out.get('code'), out['detail']['inflight']), ('UNFINISHED_ADMISSIONS', [adm]), out)
        self.assertFalse(os.path.exists(os.path.join(self.root, 'state', 'op-b1-r2')))
        self.assertEqual(self.modes(1), {'b1-a': '0o755', 'b1-b': '0o755'})
        rc, out, _ = self.op('recover', 'op-b1', 1, drain=2.0, step='recover-chain-alive')
        self.assertEqual(out.get('code'), 'UNFINISHED_ADMISSIONS', out)
        self.assertEqual(self.modes(1), {'b1-a': '0o755', 'b1-b': '0o755'})
        evidence(test=self.id(), step='chain-alive', shim_pid=p.pid, work_pids=work_alive,
                 work_alive=[os.path.exists('/proc/%d' % q) for q in work_alive], admission=adm)
        wr(os.path.join(self.root, 'ctl', 'release-b1-a'), '')

    def test_65_single_supervisor(self):
        """B4: a second supervisor refuses while the first lives, and leaves its socket alone."""
        sock = os.lstat(os.path.join(self.root, 'gate', 's.sock')).st_ino
        p = subprocess.run([PY, '-B', GATE, 'serve', '--root', self.root], capture_output=True, text=True, timeout=30)
        evidence(test=self.id(), step='second-supervisor', exit=p.returncode, out=lines(p.stdout))
        self.assertEqual(lines(p.stdout)[-1]['code'], 'SUPERVISOR_ALREADY_RUNNING')
        self.assertEqual(os.lstat(os.path.join(self.root, 'gate', 's.sock')).st_ino, sock)
        self.assert_runs('b1-a', 'first-still-serves')

    def test_66_admission_from_previous_supervisor_never_starts(self):
        """B4: GRANTED by one supervisor process, which then dies before the start: the start is refused by the new
        one, nothing runs and no start is recorded."""
        p, log = self.bg_run('b1-a', {'slow:run-between-admit-and-start': 'SLOW'})
        time.sleep(1.0)
        self.start_sup()  # kills the granting supervisor, starts a new one
        p.wait(timeout=30)
        out = lines(rd(log))[-1]
        evidence(test=self.id(), step='start-after-supervisor-restart', exit=p.returncode, out=out)
        self.assertEqual((p.returncode, out['gate']['code'], out['gate']['phase']), (g.EXIT['DENIED'], 'ADMISSION_UNKNOWN_TO_THIS_SUPERVISOR', 'start'))
        self.assertEqual(self.biz('b1-a'), [])
        self.assertEqual(self.grants(), [])

    def test_67_admission_withdrawn_by_close_before_start(self):
        p, log = self.bg_run('b1-a', {'slow:run-between-admit-and-start': 'SLOW'})
        time.sleep(1.0)
        g.ask(self.root, {'cmd': 'close', 'batch': 1})
        p.wait(timeout=30)
        out = lines(rd(log))[-1]
        evidence(test=self.id(), step='start-after-close', exit=p.returncode, out=out)
        self.assertEqual(out['gate']['code'], 'ADMISSION_UNKNOWN_TO_THIS_SUPERVISOR')
        self.assertEqual(self.biz('b1-a'), [])

    def test_68_lock_must_still_be_held_when_opening(self):
        """B5: the requesting op is killed while the supervisor finishes; its holder proves the chain ended and
        releases the lock; the supervisor's final check refuses to open."""
        self.start_sup(faults={'slow:confirm-before-open': 'SLOW'})
        h = subprocess.Popen([PY, '-B', GATE, 'hold', '--root', self.root, '--', PY, '-B', GATE, 'op', '--root', self.root,
                              '--action', 'confirm', '--operation-id', 'op-b1', '--batch', '1'], stdout=subprocess.PIPE, text=True)
        self.bg.append(h)
        kids = []
        for _ in range(100):
            kids = children_of(h.pid)
            if kids:
                break
            time.sleep(0.05)
        time.sleep(1.0)  # the supervisor is inside its SLOW point, after the durable confirmation record
        os.kill(kids[0], signal.SIGKILL)
        out = lines(h.communicate(timeout=30)[0])
        self.assertEqual(out[-1]['status'], 'LOCK_RELEASED')
        time.sleep(3)
        log = lines(rd(self.sup_log))
        handled = [x for x in log if x.get('cmd') == 'confirm'][-1]
        evidence(test=self.id(), step='open-after-lock-release', supervisor=handled, lock_after=self.lock_state(),
                 holder_pid=h.pid, op_pid=kids[0], holder_raw=out)
        self.assertEqual(handled['status'], 'CONFIRM_REFUSED')
        self.assertIn(handled['code'], ('REQUESTER_GONE', 'LOCK_NOT_HELD'))
        self.assert_denied('b1-a', 'not-opened', 'BATCH_NOT_CONFIRMED')
        self.start_sup()
        self.assertEqual(self.confirm_clean('op-b1', 1)['status'], 'CONFIRMED')
        self.assert_runs('b1-a', 'reconfirmed')

    def test_69_recover_refuses_entries_now_held_by_a_newer_operation(self):
        """M1: op-b1 released batch 1 (UNFENCED); op-b1-r2 took it over.  op-b1's recover must not act on it."""
        self.approve('op-b1-r2', 'apply', 1)
        self.assertEqual(self.op('apply', 'op-b1-r2', 1)[1]['status'], 'APPLIED')
        jp = os.path.join(self.root, 'state', 'op-b1', 'journal.jsonl')
        before = rd(jp, True)
        rc, out, _ = self.op('recover', 'op-b1', 1, step='recover-older-operation')
        self.assertEqual(out['code'], 'BATCH_HELD_BY_ANOTHER_OPERATION', out)
        self.assertEqual(rd(jp, True), before, 'refused before any write')
        self.assertEqual(self.confirm_clean('op-b1', 1)['code'], 'BATCH_HELD_BY_ANOTHER_OPERATION')
        self.assert_denied('b1-a', 'held-by-newer')


@linux_only
class Round3(Fixture):
    def setUp(self):
        super().setUp()
        self.start_sup()
        self.open_batch(1)

    def test_80_failed_reconfirmation_of_a_confirmed_closure_survives_restart(self):
        """B6: the closure was confirmed once; a later re-confirmation of the SAME closure fails its sync and cannot
        write the suspect record.  After a restart the earlier confirmation must not resolve the new attempt."""
        self.assert_runs('b1-a', 'first-confirmation')
        self.start_sup(faults={'syncfs': 'EIO', 'write:suspect': 'ENOSPC'})
        out = self.confirm_clean('op-b1', 1)
        self.assertEqual(out['code'], 'SYNC_FAILED')
        pend = lines(rd(os.path.join(self.root, 'gate', 'pending.jsonl')))
        conf = lines(rd(os.path.join(self.root, 'gate', 'confirmations.jsonl')))
        evidence(test=self.id(), step='attempts', pending=[(x['attempt'], x['closure_hash']) for x in pend],
                 confirmed=[(x['attempt'], x['closure_hash']) for x in conf])
        self.assertEqual(len({x['closure_hash'] for x in pend}), 1, 'same closure, two attempts')
        self.start_sup()
        self.assert_denied('b1-a', 'restarted')
        self.assertEqual(self.confirm_clean('op-b1', 1)['code'], 'SUSPECT_CLOSURE_RECOVER_FIRST')
        self.assertEqual(self.op('recover', 'op-b1', 1)[1]['status'], 'RECOVERED_GATE_STAYS_DENIED')
        self.assertEqual(self.op('unfence', 'op-b1', 1)[1]['status'], 'UNFENCED_CONFIRMED')
        self.assert_runs('b1-b', 'after-recover')

    def test_81_newer_operation_released_the_batch_older_one_never_acts(self):
        """M1: op-b1-r2 (newer) took batch 1 and released it again (UNFENCED).  op-b1's own journal still ends in
        RESTORED, but ownership in event order belongs to op-b1-r2: op-b1's confirm and recover are refused."""
        for a in ('apply', 'recover', 'unfence'):
            self.approve('op-b1-r2', a, 1)
        self.assertEqual(self.op('apply', 'op-b1-r2', 1)[1]['status'], 'APPLIED')
        self.assertEqual(self.op('unfence', 'op-b1-r2', 1)[1]['status'], 'UNFENCED_CONFIRMED')
        jp = os.path.join(self.root, 'state', 'op-b1', 'journal.jsonl')
        before = rd(jp, True)
        self.assertEqual(self.confirm_clean('op-b1', 1)['code'], 'SUPERSEDED_BY_NEWER_OPERATION')
        self.assert_denied('b1-a', 'old-confirm-withdrew')
        rc, out, _ = self.op('recover', 'op-b1', 1, step='old-recover')
        self.assertEqual(out['code'], 'SUPERSEDED_BY_NEWER_OPERATION', out)
        self.assertEqual(self.op('unfence', 'op-b1', 1, step='old-unfence')[1]['code'], 'SUPERSEDED_BY_NEWER_OPERATION')
        self.assertEqual(rd(jp, True), before)
        self.assertEqual(self.confirm_clean('op-b1-r2', 1)['status'], 'CONFIRMED')
        self.assert_runs('b1-a', 'newer-owner')
        seqs = {o: lines(rd(os.path.join(self.root, 'state', o, 'journal.jsonl')))[0]['seq'] for o in ('op-b1', 'op-b1-r2')}
        evidence(test=self.id(), step='ownership-seq', seqs=seqs)
        self.assertLess(seqs['op-b1'], seqs['op-b1-r2'])


@linux_only
class Round2Takeover(Fixture):
    def test_70_apply_killed_before_any_mode_change_recover_takes_whole_batch(self):
        """M1: killed after the first intent, before any chmod: recover puts every entry of the batch (also the one
        never reached) under this operation; unfence then covers the whole batch and the gate confirms all of it."""
        self.start_sup()
        for a in ('apply', 'recover', 'unfence'):
            self.approve('op-b3', a, 3)
        rc, out, rel = self.op('apply', 'op-b3', 3, faults={'crash:apply-chmod-0': 'CRASH'}, step='apply-killed-first-intent')
        self.assertEqual(rel['status'], 'LOCK_RELEASED')
        self.assertEqual(self.modes(3), {'b3-a': '0o755', 'b3-b': '0o755'})
        for i in BATCHES[3]:
            self.assert_denied(i, 'interrupted-before-chmod', 'BATCH_NOT_CONFIRMED')
        self.assertEqual(self.op('unfence', 'op-b3', 3)[1]['code'], 'OPEN_RUN_RECOVER_FIRST')
        self.assertEqual(self.op('recover', 'op-b3', 3)[1]['status'], 'RECOVERED_GATE_STAYS_DENIED')
        self.assertEqual(set(self.modes(3).values()), {'0o0'})
        rc, out, _ = self.op('unfence', 'op-b3', 3)
        self.assertEqual(out['status'], 'UNFENCED_CONFIRMED', out)
        for i in BATCHES[3]:
            self.assert_runs(i, 'whole-batch-confirmed')
        self.assert_originals('end')


# ======================================================================================== coverage

@linux_only
class Coverage(Fixture):
    def test_50_direct_timer_to_retired_entry_is_reported_ungated(self):
        p = os.path.join(self.root, 'timers', 't2.service')
        data = ('[Service]\nExecStart=%s %s\n' % (PY, os.path.join(self.root, 'legacy', 'b2-a', 'run.py'))).encode()
        wr(p, data)
        self.reg['timers'][1]['sha256'] = sha(data)
        reg = json.dumps(self.reg).encode()
        wr(os.path.join(self.root, 'registry.json'), reg)
        wr(os.path.join(self.root, 'trusted', 'registry-%s.anchor' % sha(reg)), sha(reg) + '\n')
        out = subprocess.run([PY, '-B', GATE, 'coverage', '--root', self.root], capture_output=True, text=True)
        c = lines(out.stdout)[-1]
        evidence(test=self.id(), step='coverage-gap', status=c['status'], timers=[(t['timer'], t['class']) for t in c['timers']])
        self.assertEqual(c['status'], 'COVERAGE_GAPS')
        self.assertIn('UNGATED_RETIRED_ENTRY', [t['class'] for t in c['timers']])
        self.assertTrue(all('ROOT_OR_SUDO' in e['not_controlled'] for e in c['entries']))


if __name__ == '__main__':
    unittest.main(verbosity=2)
