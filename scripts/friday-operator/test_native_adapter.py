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
from contextlib import redirect_stdout, redirect_stderr
from io import StringIO
from unittest import mock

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

class EntryTests(unittest.TestCase):
    """Pure bootstrap checks do not grant a native release or require CI sudo."""

    def fixture_bundle(self):
        original = (HERE / "SOURCE.json").read_bytes()
        raws = {"SOURCE.json": original}
        for row in json.loads(original)["files"]:
            raws["source/" + row["path"]] = (HERE / "source" / row["path"]).read_bytes()
        # These fixture bytes must never execute, even when a manifest is valid.
        for name in e.NATIVE_FILES:
            raws[name] = b'raise RuntimeError("UNTRUSTED_FIXTURE_EXECUTED")\n'
        rows = [{"path": name, "bytes": len(raws[name]),
                 "sha256": e.sha(raws[name])} for name in sorted(e.NATIVE_FILES)]
        manifest = {"schema": "friday-native-source/v1", "files": rows,
                    "sourceManifest": "SOURCE.json", "sourceManifestSha256": e.SOURCE_SHA256,
                    "sourceFiles": 28,
                    "sourceRowsSha256": e.sha(json.dumps(json.loads(original)["files"],
                        sort_keys=True, separators=(",", ":")).encode())}
        raws["NATIVE-SOURCE.json"] = json.dumps(manifest).encode()
        return raws

    def test_pure_closure_validates_without_executing_any_source(self):
        self.assertIsNone(e.validate_bundle(self.fixture_bundle()))

    def test_closure_rejects_missing_extra_and_drifted_code(self):
        for name in ("native_trust.py", "native_capture.py", "native_transaction.py"):
            with self.subTest(name=name):
                raws = self.fixture_bundle()
                del raws[name]
                with self.assertRaisesRegex(e.EntryRefused, "BOOTSTRAP_CLOSURE_SCOPE"):
                    e.validate_bundle(raws)
        raws = self.fixture_bundle()
        raws["surprise.py"] = b"raise SystemExit(0)"
        with self.assertRaisesRegex(e.EntryRefused, "BOOTSTRAP_CLOSURE_SCOPE"):
            e.validate_bundle(raws)
        for name in ("native_adapter.py", next(k for k in raws if k.startswith("source/"))):
            broken = self.fixture_bundle()
            broken[name] += b"# drift\n"
            with self.assertRaisesRegex(e.EntryRefused, "VERIFIED_SOURCE_BYTES_DRIFT"):
                e.validate_bundle(broken)

    def test_original_synthetic_manifest_cannot_self_promote(self):
        raws = self.fixture_bundle()
        original = json.loads(raws["SOURCE.json"])
        original["nativeAllowed"] = True
        raws["SOURCE.json"] = json.dumps(original).encode()
        with self.assertRaisesRegex(e.EntryRefused, "ORIGINAL_SOURCE_DRIFT"):
            e.validate_bundle(raws)

    def test_strict_json_rows_and_cli_reject_ambiguity(self):
        for raw in (b'{"x":1,"x":2}', b'{"x":NaN}', b'{"x":Infinity}'):
            with self.assertRaises(e.EntryRefused):
                e.strict_json(raw)
        with self.assertRaises(e.EntryRefused):
            e.source_rows([{"path": "module.py", "bytes": True, "sha256": "0" * 64}])
        for name in ("../x", "/absolute", "x//y", "x\\y"):
            with self.assertRaises(e.EntryRefused):
                e.source_rows([{"path": name, "bytes": 0, "sha256": "0" * 64}])
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit) as stopped:
            e.parser().parse_args(["apply", "--plan", "/p", "--plan-sha256", "0" * 64,
                                   "--release", "R1", "--runner", "anything"])
        self.assertEqual(stopped.exception.code, 2)

    def test_no_follow_read_and_root_custody_refusal(self):
        with tempfile.TemporaryDirectory(prefix="native-entry-") as td:
            root = pathlib.Path(td)
            plain = root / "input"
            plain.write_bytes(b"private input")
            self.assertEqual(e.read_regular(plain)[0], b"private input")
            alias = root / "alias"
            alias.symlink_to(plain)
            with self.assertRaises(OSError):
                e.read_regular(alias)
            with self.assertRaises(e.EntryRefused):
                e.read_regular(plain, trusted=True)

    def test_extra_authorization_refuses_before_native_code_load(self):
        with tempfile.TemporaryDirectory(prefix="native-envelope-") as td:
            plan = pathlib.Path(td) / "plan.json"
            plan.write_text(json.dumps({"release": "R1", "plan": {},
                                        "authorization": {"accepted": True}}))
            output = StringIO()
            with mock.patch.object(e, "verified_modules") as loader, redirect_stdout(output):
                result = e.main(["apply", "--plan", str(plan), "--plan-sha256",
                                 e.sha(plan.read_bytes()), "--release", "R1"])
            self.assertEqual(result, 3)
            loader.assert_not_called()
            self.assertEqual(json.loads(output.getvalue())["reason"], "REQUEST_ENVELOPE_SCHEMA")

    def test_missing_provision_is_public_refusal_without_private_dump(self):
        with tempfile.TemporaryDirectory(prefix="native-missing-") as td:
            root = pathlib.Path(td)
            plan = root / "plan.json"
            plan.write_text(json.dumps({"release": "R1", "plan": {}}))
            output = StringIO()
            missing = pathlib.Path("/etc") / ("jcv-unprovisioned-" + root.name) / "bootstrap.json"
            with mock.patch.object(e, "BOOTSTRAP", missing), redirect_stdout(output):
                result = e.main(["inspect", "--plan", str(plan), "--plan-sha256",
                                 e.sha(plan.read_bytes()), "--release", "R1"])
            self.assertEqual(result, 3)
            record = json.loads(output.getvalue())
            self.assertEqual(record["reason"], "NATIVE_TRUST_WIRING_NOT_PROVISIONED")
            self.assertFalse(record["formal"])
            self.assertNotIn(str(root), output.getvalue())


if __name__ == "__main__": unittest.main(verbosity=2)
