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

    def tearDown(self):
        for p in self.bg:
            if p.poll() is None:
                p.kill()
                p.wait()
        self.stop_sup()
        for dp, dn, fn in os.walk(self.root):
            for d in dn:
                try:
                    os.chmod(os.path.join(dp, d), 0o755)
                except OSError:
                    pass
        subprocess.run(['rm', '-rf', self.root])

    # ------------------------------------------------------------- helpers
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
                 code=(out.get('gate') or {}).get('code') or out.get('code'), business_writes=len(new))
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
        self.assertTrue(os.path.exists(os.path.join(self.root, 'gate', 'receipts', out['admission'] + '.done')))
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
                 exit=p.returncode, status=result.get('status'), code=result.get('code') or gate.get('code'),
                 lock_held=held, lock_end=release, lock_after=self.lock_state(), gate_status=gate.get('status'),
                 sync=(gate.get('detail') or {}).get('failures'), visible_bytes=(gate.get('detail') or {}).get('visible_bytes'))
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
        p = subprocess.run(t1, capture_output=True, text=True)
        evidence(test=self.id(), step='scheduled-b1', exit=p.returncode)
        self.assertEqual(p.returncode, 0)
        t2 = rd(os.path.join(self.root, 'timers', 't2.service')).split('ExecStart=')[1].split()
        p = subprocess.run(t2, capture_output=True, text=True)
        evidence(test=self.id(), step='scheduled-b2-denied', exit=p.returncode, out=lines(p.stdout)[-1])
        self.assertEqual(p.returncode, g.EXIT['DENIED'])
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
        job = subprocess.Popen([PY, '-B', GATE, 'run', '--root', self.root, '--entry', 'b1-a', '--', '--tick'], stdout=subprocess.DEVNULL)
        self.bg.append(job)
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
        self.assertEqual(self.op('apply', 'op-b1-x', 1)[1]['code'], 'OPEN_RUN_RECOVER_FIRST')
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
        self.assertEqual(self.confirm_clean('op-b1', 1)['status'], 'CONFIRMED')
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
        job = subprocess.Popen([PY, '-B', GATE, 'run', '--root', self.root, '--entry', 'b1-a', '--', '--tick'], stdout=subprocess.DEVNULL)
        self.bg.append(job)
        while not self.biz('b1-a'):
            time.sleep(0.05)
        self.approve('op-b1-r2', 'apply', 1)
        holder = subprocess.Popen([PY, '-B', GATE, 'hold', '--root', self.root, '--', PY, '-B', GATE, 'op', '--root', self.root,
                                   '--action', 'apply', '--operation-id', 'op-b1-r2', '--batch', '1', '--drain-timeout-s', '30'],
                                  stdout=subprocess.DEVNULL)
        self.bg.append(holder)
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
        job = subprocess.Popen([PY, '-B', GATE, 'run', '--root', self.root, '--entry', 'b1-a', '--', '--tick'], stdout=subprocess.DEVNULL)
        self.bg.append(job)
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
        evidence(test=self.id(), step='visible', confirmation_bytes=os.path.getsize(conf) if os.path.exists(conf) else 0)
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
        self.supervisor_fault({'write:confirmation': 'SHORT'}, 'CONFIRMATION_NOT_DURABLE', False)

    def test_34_confirmation_enospc(self):
        self.supervisor_fault({'write:confirmation': 'ENOSPC'}, 'CONFIRMATION_NOT_DURABLE', False)

    def test_35_confirmation_sync_eio(self):
        self.supervisor_fault({'fsync:confirmation': 'EIO'}, 'CONFIRMATION_NOT_DURABLE', False)

    def test_36_full_readback_eio(self):
        self.supervisor_fault({'read:readback': 'EIO'}, 'READBACK_FAILED', False)

    def op_fault(self, faults):
        rc, out, rel = self.op('unfence', 'op-b1', 1, faults=faults, step='unfence-with-journal-fault')
        self.assertEqual(out['status'], 'UNFENCE_NOT_CLOSED', out)
        self.assertEqual(rel['status'], 'LOCK_RELEASED')
        jp = os.path.join(self.root, 'state', 'op-b1', 'journal.jsonl')
        evidence(test=self.id(), step='journal-visible', bytes=os.path.getsize(jp), journal=out.get('journal'))
        for i in BATCHES[1]:
            self.assert_denied(i, 'before-recovery')
        self.approve('op-b1-x', 'apply', 1)
        self.assertIn(self.op('apply', 'op-b1-x', 1, step='apply-before-recovery')[1].get('code'), ('OPEN_RUN_RECOVER_FIRST', 'SUSPECT_CLOSURE_RECOVER_FIRST'))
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
