import copy
import hashlib
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent

def load(name):
    spec = importlib.util.spec_from_file_location(name, HERE / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module

n = load("native_adapter")
e = load("native_entry")


def complete_capture(*, evidence="NATIVE_READ_ONLY_UNREVIEWED", content=b"one"):
    row = {"type":"file", "mode":0o600, "uid":1001, "gid":1001,
           "bytes":len(content), "sha256":hashlib.sha256(content).hexdigest(),
           "dev":1, "ino":2}
    coverage = {key: True for key in n.COVERAGE}
    snapshot = {
        "identity":{"name":"fixture"}, "shared":{"check":"PASS"},
        "repo":{"head":"0"*40}, "source":{"closureExact":True},
        "config":"1"*64, "pins":{"disk":{},"loaded":{}},
        "dirty":{"entries":{"untracked":row}}, "runtime":{"untracked":row},
        "protected":{"p":"2"*64}, "units":{"u":row},
        "timers":{"t":{"enabled":False}}, "services":{"s":{"active":False}},
        "writers":{"proc":[],"cgroup":[],"gaps":[],"locks":[]},
        "lease":{"checked":True}, "coverage":coverage,
        "freeBytes":5*1024**3, "filesystem":1,
    }
    catalog = {"git:index":row, "repo:":row, "repo:untracked":row}
    observations = {"aliases":{}, "unitProperties":{"u":{"ActiveState":"inactive"}},
                    "cgroups":{}, "kernelLocks":[]}
    gaps = []
    receipt = {"schema":"friday-r14-collector/v1", "evidence":evidence,
               "at":"fixture", "policySha256":"3"*64,
               "snapshotSha256":n._guard._digest(snapshot),
               "catalogSha256":n._guard._digest({"catalog":catalog, **observations}),
               "entries":len(catalog), "contractGaps":gaps, "formal":False,
               "deployAllowed":False, "rootAuditSamples":4, "target":"4"*40}
    return n.Capture(snapshot, catalog, gaps, receipt, observations)


class Gate:
    def __init__(self, clock): self.clock = clock
    def authorize(self, request): return n.Permit(copy.deepcopy(request), self.clock()+60)

class NativeBackend: native = True


class NativeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.tmp.name) / "repo"
        self.root.mkdir()
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
    def tearDown(self): self.tmp.cleanup()

    def session(self, collector=lambda: complete_capture()):
        return n.NativeSession(self.root.resolve(), gate=Gate(lambda:10), collector=collector,
            backend=NativeBackend(), source_subject="a"*64, owner_uid=1001,
            owner_gid=1001, monotonic=lambda:10)

    def test_canonical_contract_identity(self):
        self.assertIs(n.Plan, n._operator.Plan)
        self.assertIs(n.Permit, n._operator.Permit)
        self.assertIs(n.Capture, n._collector.Capture)
        self.assertEqual(set(n.SNAPSHOT_KEYS), set(n._guard.SNAPSHOT_KEYS))

    def test_authorize_returns_canonical_exact_binding(self):
        request={"target":"0"*40,"planSha256":"1"*64}
        permit=self.session().authorize(request)
        self.assertIsInstance(permit,n.Permit)
        self.assertEqual(permit.bindings,request)

    def test_expired_or_alternate_permit_refused(self):
        class Bad:
            def authorize(self, request): return {"bindings":request,"expires_monotonic":99}
        with self.assertRaisesRegex(n.Refused,"RELEASE_PERMIT_INVALID"):
            n.NativeSession(self.root.resolve(),gate=Bad(),collector=lambda:complete_capture(),
                backend=NativeBackend(),source_subject="a"*64,owner_uid=1001,
                owner_gid=1001,monotonic=lambda:10).authorize({"x":1})
        class Old:
            def authorize(self, request): return n.Permit(request,9)
        with self.assertRaisesRegex(n.Refused,"RELEASE_PERMIT_INVALID"):
            n.NativeSession(self.root.resolve(),gate=Old(),collector=lambda:complete_capture(),
                backend=NativeBackend(),source_subject="a"*64,owner_uid=1001,
                owner_gid=1001,monotonic=lambda:10).authorize({"x":1})

    def test_full_capture_and_untracked_bytes_affect_subject(self):
        first=complete_capture(content=b"one"); second=complete_capture(content=b"two")
        self.assertNotEqual(n._guard._digest(n.capture_document(first)),
                            n._guard._digest(n.capture_document(second)))
        cap,subject=self.session(lambda:first).capture_full()
        self.assertIs(cap,first); self.assertEqual(len(subject),64)

    def test_incomplete_capture_fails_closed_d1(self):
        cap=complete_capture();cap.contract_gaps=["unit-scope"]
        cap.receipt["contractGaps"]=cap.contract_gaps
        with self.assertRaisesRegex(n.Refused,"D1_CAPTURE_INCOMPLETE"):
            self.session(lambda:cap).capture_full()

    def test_source_closure_checks_all_28_rows(self):
        self.assertEqual(n.verify_source_closure(),
            hashlib.sha256((HERE/"SOURCE.json").read_bytes()).hexdigest())

    def test_checked_lease_real_flock_and_inode_replacement(self):
        lock=self.root/"lease";lock.write_bytes(b"");os.chown(lock,1001,1001)
        lease=n.CheckedLease(lock,token="t",owner_uid=1001,source_subject="a"*64).acquire()
        self.assertEqual(lease.check()["uid"],1001)
        replacement=self.root/"replacement";replacement.write_bytes(b"");os.chown(replacement,1001,1001)
        os.replace(replacement,lock)
        with self.assertRaisesRegex(n.Refused,"LEASE_PATH_CHANGED"):lease.check()
        lease.close()

    def test_cli_factory_is_fixed_and_missing_provision_refuses(self):
        p=pathlib.Path(self.tmp.name)/"plan.json";p.write_text("{}")
        with self.assertRaisesRegex(n.Refused,"NATIVE_TRUST_WIRING_NOT_PROVISIONED"):
            e.main(["inspect","--plan",str(p),"--plan-sha256",hashlib.sha256(b"{}").hexdigest(),"--release","R"])

if __name__ == "__main__": unittest.main(verbosity=2)
