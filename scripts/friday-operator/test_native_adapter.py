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
    """SYNTHETIC composition tests; these are not native release evidence."""

    def plan(self):
        return n.Plan(before={}, target="0"*40, package_sha="1"*64,
            operator_sha="2"*64, reviewed_plan_sha="3"*64,
            target_config="4"*64, unit_shas={}, changed_paths=("a",),
            backup_upper_bytes=1, lease_token="fixture-nonce-0001",
            deadline_enabled=True, deadline_active=True)

    def test_canonical_contract_identity(self):
        self.assertIs(n.Plan, n._operator.Plan)
        self.assertIs(n.Permit, n._operator.Permit)
        self.assertIs(n.Capture, n._collector.Capture)
        self.assertEqual(set(n.SNAPSHOT_KEYS), set(n._guard.SNAPSHOT_KEYS))

    def test_production_factory_requires_bootstrap_injection(self):
        with self.assertRaisesRegex(RuntimeError, "NATIVE_TRUST_WIRING_NOT_PROVISIONED"):
            n.host_session("R1", b"{}")

    def test_authorize_freezes_plan_request_release_and_revalidates(self):
        request={"schema":"fixture"}; plan=self.plan(); release={"id":"R"}
        class Gate:
            def __init__(self): self.calls=0
            def authorize(self, value):
                self.calls += 1; return n.Permit(copy.deepcopy(value), 100)
            def revalidate(self, permit, value):
                self.calls += 1
                if permit.bindings != value: raise n.Refused("PERMIT_BINDING_MUTATED")
        gate=Gate()
        session=n.NativeSession(config={},release=release,plan=plan,request=request,
            gate=gate,collector=object(),backend=object(),monotonic=lambda:1)
        self.assertIsInstance(session.authorize(), n.Permit)
        self.assertEqual(gate.calls,2)
        plan.changed_paths=("foreign",)
        with self.assertRaisesRegex(n.Refused,"SESSION_BINDING_MUTATED"):
            session.authorize()

    def test_replay_uses_only_sealed_intent_and_rejects_sequence(self):
        plan=self.plan(); cap=complete_capture()
        phase={"sequence":0,"expectedCaptureSubject":"a"*64}
        class Backend:
            def read_intent(self,tx,seq,digest):
                self.read=(tx,seq,digest); return {"sequence":seq}
            def predict(self,expected,old,intent,outcome):
                return expected,{**old,"sequence":intent["sequence"]}
        backend=Backend()
        class Gate: pass
        session=n.NativeSession(config={},release={"id":"R"},plan=plan,request={},
            gate=Gate(),collector=object(),backend=backend)
        result={"expected":cap,"phase":{**phase,"sequence":1},"outcomes":[
            {"sequence":1,"intentSha256":"b"*64}]}
        self.assertEqual(session._replay("tx",cap,phase,result)[1]["sequence"],1)
        result["outcomes"][0]["sequence"]=2
        with self.assertRaisesRegex(n.Refused,"OUTCOME_SEQUENCE_INVALID"):
            session._replay("tx",cap,phase,result)

    def test_capture_full_requires_canonical_complete_five_field_capture(self):
        cap=complete_capture()
        class Collector:
            def initial_phase(self): return {"p":1}
            def observe(self,phase): return cap
        session=n.NativeSession(config={},release={"id":"R"},plan=self.plan(),request={},
            gate=object(),collector=Collector(),backend=object())
        self.assertIs(session.capture_full()[0],cap)
        cap.contract_gaps=["foreign-gap"]; cap.receipt["contractGaps"]=cap.contract_gaps
        with self.assertRaisesRegex(n.Refused,"D1_CAPTURE_INCOMPLETE"):
            session.capture_full()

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
