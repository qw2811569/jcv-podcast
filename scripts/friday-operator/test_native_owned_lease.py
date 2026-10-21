#!/usr/bin/env python3
"""Private real FD proof against the production canonical phase schema."""
import contextlib
import hashlib
import importlib.util
import os
from pathlib import Path
import pwd
import sys
import tempfile
import unittest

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

if __name__ == '__main__':
    unittest.main(verbosity=2)
