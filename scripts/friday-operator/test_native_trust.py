#!/usr/bin/env python3
"""SYNTHETIC private-fixture tests; these receipts confer no native authority."""
import copy
from dataclasses import FrozenInstanceError
import hashlib
import importlib.util
import json
import io
import os
from pathlib import Path
import sys
import tarfile
import tempfile
import types
import unittest

HERE = Path(__file__).resolve().parent


def load(name, path):
    module = types.ModuleType(name)
    module.__file__ = str(path)
    sys.modules[name] = module
    exec(compile(path.read_bytes(), str(path), "exec"), module.__dict__)
    return module


operator = load("synthetic_operator_contract", HERE / "source/friday-r13-operator/friday_operator.py")
collector = load("synthetic_collector_contract", HERE / "source/friday-r14-collector/native_collector.py")
guard = load("synthetic_guard_contract", HERE / "source/friday-r15-bridge/capture_guard.py")
trust = load("native_trust_under_test", HERE / "native_trust.py")
contracts = types.SimpleNamespace(Plan=operator.Plan, Permit=operator.Permit,
                                  Capture=collector.Capture, Refused=operator.Refused,
                                  guard=guard, collector=collector, operator=operator)


def plan_data(**changes):
    value = dict(before={"SYNTHETIC": True}, target="1" * 40, package_sha="2" * 64,
                 operator_sha="3" * 64, reviewed_plan_sha="4" * 64,
                 target_config="5" * 64,
                 unit_shas={name: str(i) * 64 for i, name in enumerate(sorted(trust.UNITS), 6)},
                 changed_paths=("podcast/SYNTHETIC",), backup_upper_bytes=4096,
                 lease_token="SYNTHETIC-NOT-AUTHORITY", deadline_enabled=True,
                 deadline_active=False)
    value.update(changes)
    return operator.Plan(**value)


def release_for(plan):
    pdata = trust._plan_data(plan, contracts)
    release = trust._Custodied({
        "id": "SYNTHETIC-R1", "planDigest": guard._digest(pdata), "planFileSha256": "a" * 64,
        "baselineSemanticSha256": "b" * 64, "hostConfigSha256": "c" * 64,
        "configIdentity": {"name": "fixture", "project": "fixture", "instanceId": "fixture"},
        "configRepo": "/fixture/repo", "configOwner": {"name": "fixture", "uid": 1001, "gid": 1001},
        "source": {"head": "1" * 40, "tree": "d" * 40}, "ciSha256": "e" * 64,
        "reviewsSha256": "f" * 64, "recovery": {"scope": "only-owned-cas", "allowed": True,
                                                     "notAfterUtc": "2999-01-01T00:00:00Z"},
        "permitTtlSec": 30, "notAfterUtc": "2999-01-01T00:00:00Z"})
    release._private = {"frozen": trust._encode(dict(release), contracts), "planBytes": b"{}"}
    return release


class PureBindingTests(unittest.TestCase):
    def setUp(self):
        self.plan = plan_data()
        self.release = release_for(self.plan)

    def request(self, plan=None, operation="apply", transaction=None):
        return trust.derive_request(plan or self.plan, plan_file_sha256="a" * 64,
                                    release=self.release, operation=operation,
                                    transaction=transaction, contracts=contracts)

    def test_valid_private_fixture_request_binds_every_plan_field(self):
        request = self.request()
        self.assertEqual(set(request["plan"]), set(self.plan.__dataclass_fields__))
        self.assertIs(type(request["plan"]["changed_paths"]), list)
        self.assertEqual(request["recoveryScope"], "only-owned-cas")

    def test_each_plan_field_drift_refuses(self):
        mutations = {
            "before": {"SYNTHETIC": False}, "target": "9" * 40, "package_sha": "9" * 64,
            "operator_sha": "9" * 64, "reviewed_plan_sha": "9" * 64,
            "target_config": "9" * 64,
            "unit_shas": {name: "9" * 64 for name in trust.UNITS},
            "changed_paths": ("podcast/CHANGED",), "backup_upper_bytes": 8192,
            "lease_token": "CHANGED", "deadline_enabled": False, "deadline_active": True,
        }
        for field, value in mutations.items():
            with self.subTest(field=field), self.assertRaisesRegex(operator.Refused, "REQUEST_PLAN_DIGEST"):
                self.request(plan_data(**{field: value}))

    def test_bool_is_not_backup_integer(self):
        with self.assertRaisesRegex(operator.Refused, "PLAN_FIELD_TYPE"):
            trust._plan_data(plan_data(backup_upper_bytes=True), contracts)

    def test_duplicate_and_unsafe_changed_paths_refuse(self):
        for paths in (("same", "same"), ("../escape",), ("/absolute",)):
            with self.subTest(paths=paths), self.assertRaises(operator.Refused):
                trust._plan_data(plan_data(changed_paths=paths), contracts)

    def test_wrong_units_refuses(self):
        with self.assertRaisesRegex(operator.Refused, "PLAN_UNITS"):
            trust._plan_data(plan_data(unit_shas={}), contracts)

    def test_restore_transaction_and_apply_separation(self):
        with self.assertRaisesRegex(operator.Refused, "RESTORE_TRANSACTION_INVALID"):
            self.request(operation="restore")
        restored = self.request(operation="restore", transaction="8" * 64)
        self.assertEqual(restored["operation"], "restore")
        self.assertEqual(restored["transaction"], "8" * 64)
        with self.assertRaisesRegex(operator.Refused, "REQUEST_TRANSACTION_INVALID"):
            self.request(transaction="8" * 64)

    def test_raw_plan_sha_is_distinct_from_reviewed_plan_sha(self):
        request = self.request()
        self.assertEqual(request["planFileSha256"], "a" * 64)
        self.assertEqual(request["plan"]["reviewed_plan_sha"], "4" * 64)

    def test_cli_whole_envelope_normalizes_only_the_plan(self):
        pdata = trust._plan_data(self.plan, contracts)
        raw = json.dumps({"release": "SYNTHETIC-R1", "plan": pdata},
                         sort_keys=True, separators=(",", ":")).encode()
        self.assertEqual(trust._plan_envelope(raw, "SYNTHETIC-R1", contracts), pdata)
        self.assertNotEqual(hashlib.sha256(raw).hexdigest(), guard._digest(pdata))
        for changed in ({"release": "OTHER", "plan": pdata}, pdata,
                        {"release": "SYNTHETIC-R1", "plan": {**pdata, "extra": True}}):
            with self.subTest(changed=changed), self.assertRaises(operator.Refused):
                trust._plan_envelope(json.dumps(changed).encode(), "SYNTHETIC-R1", contracts)

    def test_duplicate_nonfinite_and_bool_json_refusal(self):
        for raw, code in [(b'{"x":1,"x":2}', "DUPLICATE_JSON_KEY"),
                          (b'{"x":NaN}', "NONFINITE_JSON")]:
            with self.subTest(code=code), self.assertRaisesRegex(operator.Refused, code):
                trust._strict_json(raw, contracts)
        # JSON bool is valid JSON, but never passes an integer-only contract field.
        self.assertIs(trust._strict_json(b'{"x":true}', contracts)["x"], True)


class SyntheticGate(trust.TrustedGate):
    """Skips custody only in this labelled unit fixture, never production code."""
    def _fresh(self):
        return None


class GateTests(unittest.TestCase):
    def setUp(self):
        self.clock = [100.0]
        self.plan = plan_data()
        self.release = release_for(self.plan)
        config = trust._Custodied({"fixture": "SYNTHETIC"})
        config._private = {}
        self.gate = SyntheticGate(config, contracts, self.release, monotonic=lambda: self.clock[0])
        self.request = trust.derive_request(self.plan, plan_file_sha256="a" * 64,
                                            release=self.release, contracts=contracts)

    def test_canonical_permit_and_no_ttl_reissue(self):
        permit = self.gate.authorize(self.request)
        deadline = permit.expires_monotonic
        self.clock[0] += 1
        self.assertIs(self.gate.revalidate(permit, self.request), permit)
        self.assertEqual(permit.expires_monotonic, deadline)
        with self.assertRaises(FrozenInstanceError):
            permit.expires_monotonic = deadline + 1

    def test_mutated_request_and_permit_binding_refuse(self):
        permit = self.gate.authorize(self.request)
        changed = copy.deepcopy(self.request)
        changed["plan"]["before"] = {"SYNTHETIC": False}
        with self.assertRaisesRegex(operator.Refused, "PERMIT_BINDING_MUTATED"):
            self.gate.revalidate(permit, changed)
        permit.bindings["owner"]["uid"] = 1234
        with self.assertRaisesRegex(operator.Refused, "PERMIT_BINDING_MUTATED"):
            self.gate.revalidate(permit, self.request)

    def test_expired_monotonic_refuses(self):
        permit = self.gate.authorize(self.request)
        self.clock[0] = permit.expires_monotonic
        with self.assertRaisesRegex(operator.Refused, "PERMIT_EXPIRED"):
            self.gate.revalidate(permit, self.request)

    def test_apply_permit_cannot_be_borrowed_for_restore(self):
        permit = self.gate.authorize(self.request)
        restore = copy.deepcopy(self.request)
        restore.update(operation="restore", transaction="8" * 64)
        with self.assertRaisesRegex(operator.Refused, "PERMIT_BINDING_MUTATED"):
            self.gate.revalidate(permit, restore)


class CustodyTests(unittest.TestCase):
    def test_ref_alias_and_replacement_are_rejected(self):
        with self.assertRaisesRegex(operator.Refused, "PATH_ALIAS"):
            trust._absolute("/root/../root/a", contracts)
        with self.assertRaisesRegex(operator.Refused, "REF_OUTSIDE_VAULT"):
            trust._validate_ref({"path": "/root/out", "bytes": 0,
                                 "sha256": hashlib.sha256(b"").hexdigest()}, Path("/root/vault"), contracts)

    def test_root_owned_no_follow_reader_detects_witness_drift(self):
        # This suite is deliberately runnable by a developer UID.  Such a UID
        # exercises the real refusal branch rather than pretending to be root.
        parent = HERE if os.geteuid() == 0 else None
        with tempfile.TemporaryDirectory(dir=parent) as directory:
            path = Path(directory) / "evidence"
            path.write_bytes(b"one")
            path.chmod(0o600)
            if os.geteuid() != 0:
                with self.assertRaisesRegex(operator.Refused, "CUSTODY_WRITABLE_OR_NOT_ROOT"):
                    trust._read_regular(path, contracts)
                return
            raw, first = trust._read_regular(path, contracts)
            self.assertEqual(raw, b"one")
            path.write_bytes(b"two")
            _, second = trust._read_regular(path, contracts)
            self.assertNotEqual(first, second)

    def test_streamed_complete_git_archive_and_tampering(self):
        contents = {"a.txt": b"alpha", "bin/run": b"#!/bin/sh\n", "link": b"a.txt"}
        rows = {}
        for name, raw in contents.items():
            mode = "120000" if name == "link" else ("100755" if name == "bin/run" else "100644")
            rows[name] = {"path": name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
                          "mode": mode, "type": "blob",
                          "blob": hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()}
        def archive_bytes(changed=False):
            output = io.BytesIO()
            with tarfile.open(fileobj=output, mode="w:gz") as archive:
                for name, raw in contents.items():
                    info = tarfile.TarInfo(name)
                    if name == "link":
                        info.type, info.linkname, info.mode = tarfile.SYMTYPE, "a.txt", 0o777
                        archive.addfile(info)
                    else:
                        body = b"TAMPER" if changed and name == "a.txt" else raw
                        info.size, info.mode = len(body), (0o755 if name == "bin/run" else 0o644)
                        archive.addfile(info, io.BytesIO(body))
            return output.getvalue()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "source.tar.gz"
            original_open = trust._open_regular
            def private_open(p, _contracts, *, expected=None, maximum=None):
                stream = open(p, "rb")
                st = os.fstat(stream.fileno())
                return stream, (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns,
                                st.st_mode, st.st_uid, st.st_gid)
            trust._open_regular = private_open
            try:
                for changed in (False, True):
                    raw = archive_bytes(changed)
                    path.write_bytes(raw)
                    ref = {"path": str(path), "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
                    if changed:
                        with self.assertRaisesRegex(operator.Refused, "ARTIFACT_(CONTENT_MISMATCH|MEMBER_SIZE)"):
                            trust._verify_artifact(ref, Path(directory), rows, contracts, {})
                    else:
                        trust._verify_artifact(ref, Path(directory), rows, contracts, {})
            finally:
                trust._open_regular = original_open


if __name__ == "__main__":
    unittest.main(verbosity=2)
