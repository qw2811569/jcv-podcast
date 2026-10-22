"""Probe: does a lease's _kernel_lock adopt the lock of the ORIGINAL description when
its fd is swapped for an independent open of the same inode? argv[1]=friday-operator dir."""
import json, os, sys, unittest
sys.argv, d = [sys.argv[0]], sys.argv[1]
spec = __import__('importlib.util').util.spec_from_file_location('owned', d + '/test_native_owned_lease.py')
m = __import__('importlib.util').util.module_from_spec(spec); sys.modules['owned'] = m; spec.loader.exec_module(m)
case = m.CanonicalOwnedLeaseTests('test_original_fd_guard_and_marker_use_exact_canonical_phase_records')
out = {'source': __import__('hashlib').sha256(open(d + '/native_transaction.py', 'rb').read()).hexdigest()}
with case.private_lease() as (backend, lease, cap, release, contracts):
    lease.acquire_guard(); original = lease.fd
    other = os.open(lease.path, os.O_RDONLY | os.O_CLOEXEC); lease.fd = other
    try: out['kernelLockWithReplacementFd'] = lease._kernel_lock(); out['adopted'] = True
    except Exception as exc: out['refused'] = str(exc); out['adopted'] = False
    finally: lease.fd = original; os.close(other)
print(json.dumps(out, sort_keys=True))
