#!/usr/bin/env python3
"""Private real FD proof against the production canonical phase schema."""
import contextlib
import fcntl
import hashlib
import importlib.util
import os
from pathlib import Path
import pwd
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = Path(__file__).resolve().parent

def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module

fixture = load('owned_phase_fixture', 'test_native_adapter.py')
n = fixture.n
capture = load('owned_phase_capture', 'native_capture.py')
transaction = load('owned_phase_transaction', 'native_transaction.py')

class CanonicalOwnedLeaseTests(unittest.TestCase):
    @contextlib.contextmanager
    def private_lease(self):
        config, release, plan, cap = fixture.RootBindingTests().approved()
        account = pwd.getpwuid(os.getuid())
        if not account.pw_uid or not account.pw_gid:
            self.fail('This private test must run as a real nonzero owner')
        contracts = n._contracts()
        with tempfile.TemporaryDirectory(prefix='p3-owned-canonical-') as directory:
            root = Path(directory)
            producer = root / 'producer.lock'
            producer.write_bytes(b'')
            config.update(repo=directory, home=directory,
                owner={'name':account.pw_name, 'uid':account.pw_uid, 'gid':account.pw_gid},
                producer={'path':str(producer), 'bytes':0, 'sha256':hashlib.sha256(b'').hexdigest()},
                markerPath=str(root / 'marker.lock'))
            backend = transaction.NativeBackend(config, contracts, release, None)
            lease = transaction._Lease(backend, '1'*64, 'private-fixture', account.pw_uid,
                                       account.pw_gid, '2'*64)
            cap.snapshot['units'] = {'unit:/private/probe.timer':{'type':'ABSENT'}}
            cap.receipt['snapshotSha256'] = n._guard._digest(cap.snapshot)
            try:
                yield backend, lease, cap, release, contracts
            finally:
                if lease.marker_fd is not None:
                    lease.release_marker()
                if lease.fd is not None:
                    lease.close_guard()

    def assert_production_phase(self, backend, lease, cap, release, contracts, mode):
        document = n.capture_document(cap)
        document['snapshot']['lease'] = backend._lease_value(lease, mode)
        phase = capture._phase_from_document(document, release['id'], contracts)
        capture._validate_phase(phase, release['id'], contracts)
        self.assertEqual(set(phase['lease']['producer']),
            {'path','fd','dev','ino','mode','uid','gid','sha256'})

    def test_original_fd_guard_and_marker_use_exact_canonical_phase_records(self):
        with self.private_lease() as (backend, lease, cap, release, contracts):
            initial = capture._phase_from_document(n.capture_document(cap), release['id'], contracts)
            capture._validate_phase(initial, release['id'], contracts)
            lease.acquire_guard()
            self.assert_production_phase(backend, lease, cap, release, contracts, 'guard')
            lease.publish()
            self.assert_production_phase(backend, lease, cap, release, contracts, 'marker')

    def test_marker_catalog_keeps_bytes_without_widening_lease_record(self):
        with self.private_lease() as (backend, lease, cap, release, contracts):
            lease.acquire_guard()
            backend._owned_guard_effects(cap, lease, True)
            lease.publish()
            effects, proof = backend._owned_marker_effects(cap, lease, True)
            row = next(p['after'] for p in effects if p['field']=='private_catalog')
            actual = backend._path_row(Path(lease.marker_path))
            self.assertEqual(row, actual)
            self.assertEqual(row['bytes'], len(f'{os.getpid()}\n'.encode()))
            self.assertNotIn('bytes', backend._lease_value(lease,'marker')['marker'])

class OriginalFdKernelLockTests(unittest.TestCase):
    """B4: the lease's kernel-lock witness is the ORIGINAL FD's own fdinfo row.
    Real private producer file and real flock; only the *_synthetic_* cases
    replace the fdinfo bytes, and say so."""

    private_lease = CanonicalOwnedLeaseTests.private_lease

    def expected_row(self, lease):
        st = os.stat(lease.path)
        return {'type':'FLOCK', 'scope':'ADVISORY', 'access':'WRITE', 'pid':os.getpid(),
                'inodeKey':'%02x:%02x:%d' % (os.major(st.st_dev), os.minor(st.st_dev), st.st_ino),
                'start':'0', 'end':'EOF'}

    def assert_refused(self, backend, code, call):
        with self.assertRaises(backend.Refused) as caught:
            call()
        self.assertEqual(str(caught.exception), code)

    def test_original_fd_witness_stays_valid_under_unrelated_lock_churn(self):
        churn = ('import fcntl,os,sys,tempfile,time\n'
                 'd=tempfile.mkdtemp(prefix="b4-churn-");fds=[]\n'
                 'for i in range(60):\n'
                 '    fd=os.open(os.path.join(d,str(i)),os.O_CREAT|os.O_RDWR);fcntl.flock(fd,fcntl.LOCK_EX);fds.append(fd)\n'
                 'print("ready",flush=True);end=time.time()+float(sys.argv[1])\n'
                 'while time.time()<end:\n'
                 '    for fd in fds[:20]:fcntl.flock(fd,fcntl.LOCK_UN);fcntl.flock(fd,fcntl.LOCK_EX)\n')
        with self.private_lease() as (backend, lease, cap, release, contracts):
            lease.acquire_guard()
            procs = [subprocess.Popen([sys.executable, '-I', '-c', churn, '4'], stdout=subprocess.PIPE)
                     for _ in range(12)]
            try:
                for proc in procs: self.assertEqual(proc.stdout.readline(), b'ready\n')
                self.assertGreater(len(Path('/proc/locks').read_bytes()), 16384)   # multi-chunk global list
                for _ in range(300):
                    lease.check(False)
                    self.assertEqual(lease._kernel_lock(), self.expected_row(lease))
            finally:
                for proc in procs: proc.kill(); proc.wait(); proc.stdout.close()

    def test_dup_of_original_description_preserves_the_same_witness(self):
        with self.private_lease() as (backend, lease, cap, release, contracts):
            lease.acquire_guard(); row = lease._kernel_lock()
            duplicate = os.dup(lease.fd)
            try:
                self.assertEqual(lease._kernel_lock(), row)
                lease.check(False)
            finally:
                os.close(duplicate)
            self.assertEqual(lease._kernel_lock(), row)
            lease.check(False)

    def test_unlock_through_shared_description_refuses_before_product_effects(self):
        with self.private_lease() as (backend, lease, cap, release, contracts):
            lease.acquire_guard()
            duplicate = os.dup(lease.fd)
            try:
                fcntl.flock(duplicate, fcntl.LOCK_UN)      # actual loss of the original description's lock
            finally:
                os.close(duplicate)
            self.assert_refused(backend, 'LEASE_KERNEL_LOCK_IDENTITY', lease._kernel_lock)
            self.assert_refused(backend, 'LEASE_ORIGINAL_FD_LOST', lambda: lease.check(False))
            self.assert_refused(backend, 'LEASE_KERNEL_LOCK_IDENTITY',
                                lambda: backend._owned_guard_effects(cap, lease, True))
            self.assertIsNone(lease.guard_delta)
            # Even closing re-checks the original description and refuses; the
            # fixture then only drops its own descriptor (no reacquire).
            self.assert_refused(backend, 'LEASE_ORIGINAL_FD_LOST', lease.close_guard)
            os.close(lease.fd); lease.fd = None

    def test_independent_reopen_of_same_inode_never_adopts_the_lock(self):
        with self.private_lease() as (backend, lease, cap, release, contracts):
            lease.acquire_guard()
            original = lease.fd
            other = os.open(lease.path, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
            try:
                self.assertEqual((os.fstat(other).st_dev, os.fstat(other).st_ino),
                                 (lease.producer['dev'], lease.producer['ino']))
                self.assertEqual(transaction._fdinfo_lock_rows(transaction._read_fdinfo(other).decode()), [])
                lease.fd = other                           # replacement FD as would-be authority
                self.assert_refused(backend, 'LEASE_KERNEL_LOCK_IDENTITY', lease._kernel_lock)
                self.assert_refused(backend, 'LEASE_ORIGINAL_FD_LOST', lambda: lease.check(False))
            finally:
                lease.fd = original; os.close(other)
            self.assertEqual(lease._kernel_lock(), self.expected_row(lease))

    def test_synthetic_fdinfo_rows_refuse_with_static_codes(self):
        with self.private_lease() as (backend, lease, cap, release, contracts):
            lease.acquire_guard(); real = transaction._read_fdinfo(lease.fd).decode()
            good = next(x for x in real.split('\n') if x.startswith('lock:'))
            head = '\n'.join(x for x in real.split('\n') if not x.startswith('lock:'))
            w = good[5:].split(); st = os.fstat(lease.fd)
            def line(**change):
                v = dict(zip(('id','type','scope','access','pid','key','start','end'), w)); v.update(change)
                return 'lock:\t%(id)s %(type)s  %(scope)s  %(access)s %(pid)s %(key)s %(start)s %(end)s' % v
            other_dev = '%02x:%02x:%d' % (os.major(st.st_dev) + 1, os.minor(st.st_dev), st.st_ino)
            cases = {
                'missing':('', 'LEASE_KERNEL_LOCK_IDENTITY'),
                'duplicate':(good + '\n' + line(id='2:'), 'LEASE_KERNEL_LOCK_IDENTITY'),
                'wrong device':(line(key=other_dev), 'LEASE_KERNEL_LOCK_IDENTITY'),
                'wrong inode':(line(key=w[5].rsplit(':',1)[0]+':'+str(st.st_ino+1)), 'LEASE_KERNEL_LOCK_IDENTITY'),
                'wrong pid':(line(pid=str(os.getpid()+1)), 'LEASE_KERNEL_LOCK_IDENTITY'),
                'posix type':(line(type='POSIX'), 'LEASE_KERNEL_LOCK_IDENTITY'),
                'read access':(line(access='READ'), 'LEASE_KERNEL_LOCK_IDENTITY'),
                'range':(line(end='100'), 'LEASE_KERNEL_LOCK_IDENTITY'),
                'blocked waiter':(good + '\n' + 'lock:\t1: -> FLOCK  ADVISORY  WRITE 9 ' + w[5] + ' 0 EOF',
                                  'LEASE_KERNEL_LOCK_MALFORMED'),
                'extra word':(good + ' extra', 'LEASE_KERNEL_LOCK_MALFORMED'),
                'non-numeric pid':(line(pid='x1'), 'LEASE_KERNEL_LOCK_MALFORMED'),
                'bad inode key':(line(key='fe-00-1'), 'LEASE_KERNEL_LOCK_MALFORMED'),
                'oversize':(good + '\n' + 'x'*transaction._FDINFO_LIMIT, 'LEASE_KERNEL_LOCK_MALFORMED'),
            }
            self.assertEqual(transaction._fdinfo_lock_rows(head + '\n' + good), [self.expected_row(lease)])
            for label, (rows, code) in cases.items():
                with self.subTest(label):
                    text = (head + '\n' + rows).encode()
                    with mock.patch.object(transaction, '_read_fdinfo', return_value=text):
                        self.assert_refused(backend, code, lease._kernel_lock)
            self.assertEqual(lease._kernel_lock(), self.expected_row(lease))

if __name__ == '__main__':
    unittest.main(verbosity=2)
