#!/usr/bin/env python3
"""SYNTHETIC private-fixture tests; these receipts confer no native authority."""
import copy
from dataclasses import FrozenInstanceError
import hashlib
import importlib.util
import json
import io
import os
import subprocess
from pathlib import Path
import sys
import tarfile
import tempfile
import types
import unittest
from unittest import mock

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
    def test_physical_owner_paths_reject_symlink_endpoint_and_parent(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            physical = root / "physical"
            physical.mkdir()
            endpoint = root / "endpoint"
            endpoint.symlink_to(physical, target_is_directory=True)
            parent = root / "parent"
            parent.symlink_to(root, target_is_directory=True)
            owner = {"uid": os.getuid(), "gid": os.getgid()}
            for path in (endpoint, parent / "physical"):
                with self.subTest(path=path), self.assertRaisesRegex(operator.Refused,
                                                                    "HOST_OWNER_PATH_SYMLINK"):
                    trust._physical_owner_dir(path, owner, contracts)

    def test_ref_alias_and_replacement_are_rejected(self):
        with self.assertRaisesRegex(operator.Refused, "PATH_ALIAS"):
            trust._absolute("/root/../root/a", contracts)
        with self.assertRaisesRegex(operator.Refused, "REF_OUTSIDE_VAULT"):
            trust._validate_ref({"path": "/root/out", "bytes": 0,
                                 "sha256": hashlib.sha256(b"").hexdigest()}, Path("/root/vault"), contracts)

    def test_prep_namespace_refs_are_refused_by_every_vault_ref_consumer(self):
        # F5 (design 8cc8d0b2…): staging-service-prep records are never
        # release evidence; refused before any read.
        vault = Path("/root/vault"); empty = hashlib.sha256(b"").hexdigest()
        for path in ("/root/vault/staging-service-prep/x.json", "/root/vault/staging-service-prep/a/b.json"):
            ref = {"path": path, "bytes": 0, "sha256": empty}
            with self.subTest(path), self.assertRaisesRegex(operator.Refused, "^REF_PREP_NAMESPACE$"):
                trust._validate_ref(ref, vault, contracts)
            with mock.patch.object(trust, "_read_regular", side_effect=AssertionError("read")), \
                    self.assertRaisesRegex(operator.Refused, "^REF_PREP_NAMESPACE$"):
                trust._read_ref(ref, vault, contracts, {})
        # Pi R7: the separate source artifact validator refuses it too, before
        # the reader opens anything.
        artifact = {"path": "/root/vault/staging-service-prep/x", "bytes": 1, "sha256": "a" * 64}
        with self.assertRaisesRegex(operator.Refused, "^REF_PREP_NAMESPACE$"):
            trust._validate_artifact_ref(artifact, vault, contracts)
        with mock.patch.object(trust, "_open_regular", side_effect=AssertionError("opened")), \
                self.assertRaisesRegex(operator.Refused, "^REF_PREP_NAMESPACE$"):
            trust._verify_artifact(artifact, vault, {}, contracts, {})
        self.assertEqual(str(trust._validate_artifact_ref({**artifact, "path": "/root/vault/artifacts/x"}, vault, contracts)),
                         "/root/vault/artifacts/x")
        # Only the first vault segment is the namespace; vault None is unchanged.
        for path in ("/root/vault/staging-service-prep-x/r.json", "/root/vault/a/staging-service-prep/r.json"):
            self.assertEqual(str(trust._validate_ref({"path": path, "bytes": 0, "sha256": empty}, vault, contracts)), path)
        self.assertEqual(str(trust._validate_ref({"path": "/root/vault/staging-service-prep/x", "bytes": 0,
                                                  "sha256": empty}, None, contracts)), "/root/vault/staging-service-prep/x")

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


# The SOURCE28 release_gate legal local launcher schema (literal, not the policy constant).
LEGAL_LOCAL_SCHEMA = "friday-operator-launcher/v1"
# Explicit (not derived from the policy under test): the original six plus the
# nine A4/C1 portable suites of root workflow f8c8ebab2e4238fb83a380bcd0d5438e67aa43b6.
NATIVE_CI_SUITES = ("trust", "capture", "transaction", "adapter", "systemd", "ci",
                    "owned_lease", "owner_observer", "backup_streaming", "ff_canonical", "git_ff",
                    "git_undo", "marker_git", "restore_canonical", "typed_restore_canonical")


class CompleteValidatorTests(unittest.TestCase):
    """Complete in-memory private corpus; none of these documents is a receipt."""
    head, tree = "1" * 40, "2" * 40

    def ref(self, name, value):
        raw = value if type(value) is bytes else json.dumps(value, sort_keys=True).encode()
        path = "/SYNTHETIC/" + name
        self.memory[path] = raw
        return {"path": path, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}

    @staticmethod
    def row(path, raw, sha=None):
        return {"path": path, "bytes": len(raw), "sha256": sha or hashlib.sha256(raw).hexdigest(),
                "mode": "100644", "type": "blob", "blob": "3" * 40}

    def setUp(self):
        self.memory = {}
        self.old_read = trust._read_ref
        def private_reader(ref, _vault, _contracts, observed):
            raw = self.memory[ref["path"]]
            observed[ref["path"]] = "SYNTHETIC-READ"
            return raw
        trust._read_ref = private_reader
        podcast = (HERE.parent.parent / ".github/workflows/podcast-ci.yml").read_bytes()
        operator_workflow = (HERE.parent.parent / ".github/workflows/friday-operator-ci.yml").read_bytes()
        guard_raw = b"SYNTHETIC bytes represented by the independently pinned real digest"
        self.rows = [self.row(".github/workflows/podcast-ci.yml", podcast),
                     self.row(".github/workflows/friday-operator-ci.yml", operator_workflow),
                     self.row(trust.SKIP_GUARD_ROW[0], guard_raw, trust.SKIP_GUARD_ROW[1])]
        self.source = {"head": self.head, "tree": self.tree, "rows": self.rows}
        self.workflows = [podcast, operator_workflow]

    def tearDown(self):
        trust._read_ref = self.old_read

    def checkout_log_lines(self, job, checkout, tree):
        header = {"schema": "p3-ci-checkout/v1", "repository": "qw2811569/jcv-podcast",
                  "job": job["name"], "run_id": job["run_id"], "attempt": job["run_attempt"],
                  "check_run_id": int(job["check_run_url"].rsplit("/", 1)[1]),
                  "sourceHead": checkout["sourceHead"], "checkoutHead": checkout["head"],
                  "parents": checkout["parents"], "tree": checkout["tree"]}
        rows = tree["rows"]
        seal = {**header, "schema": "p3-ci-tree-seal/v1", "entries": len(rows),
                "bytes": sum(row["bytes"] for row in rows),
                "rowsSha256": hashlib.sha256(json.dumps(rows, sort_keys=True, separators=(",", ":")).encode()).hexdigest()}
        return ["##[group]Run " + trust.CI_WITNESS_COMMAND, trust.CI_WITNESS_COMMAND, "##[endgroup]",
                json.dumps(header), *["P3_TREE_ROW " + json.dumps(row) for row in rows], json.dumps(seal)]

    def ci_fixture(self, *, prefixed=True, allowed_skip=True):
        parsed = {}
        for raw in self.workflows:
            parsed.update(trust._workflow_jobs(raw, contracts))
        jobs, checkouts, trees, logs = [], [], [], []
        run_ids = {"fast": 10, "friday-cards": 10, "bug45": 10, "friday-operator": 20}
        commands = {"fast": ["npm run -s test:ci"],
                    "friday-cards": ["npm run -s test:friday-cards"],
                    "bug45": ["npm run -s test:bug45"],
                    "friday-operator": ["python3 -I -B scripts/friday-operator/run-checks.py"] + [
                        "python3 -I -B scripts/friday-operator/test_native_" + n + ".py"
                        for n in NATIVE_CI_SUITES]}
        for number, name in enumerate(("fast", "friday-cards", "bug45", "friday-operator"), 101):
            step_names = [x[0] for x in parsed[name]["steps"]]
            steps = [{"name": "Set up job", "status": "completed", "conclusion": "success"}]
            steps += [{"name": n, "status": "completed", "conclusion": "success"} for n in step_names]
            steps += [{"name": "Complete job", "status": "completed", "conclusion": "success"}]
            job = {"id": number, "run_id": run_ids[name], "run_attempt": 1, "head_sha": self.head,
                   "name": name, "status": "completed", "conclusion": "success",
                   "check_run_url": "https://api.github.com/repos/qw2811569/jcv-podcast/check-runs/" + str(number + 2000),
                   "runner_name": "jcv-ci-1-p3", "runner_id": 7, "steps": steps}
            jobs.append(job)
            checkouts.append({"job_id": number, "run_id": run_ids[name], "attempt": 1,
                              "head": self.head, "tree": self.tree, "sourceHead": self.head, "parents": []})
            trees.append({"job_id": number, "run_id": run_ids[name], "attempt": 1,
                          "head": self.head, "tree": self.tree, "sourceHead": self.head, "parents": [], "rows": self.rows})
            lines = [self.head, self.tree, str(number)]
            for command in commands[name]:
                lines += ["##[group]Run " + command, command]
            if name == "fast":
                lines += ["# tests 8", "# pass 7" if allowed_skip else "# pass 8", "# fail 0",
                          "# cancelled 0", "# skipped 1" if allowed_skip else "# skipped 0", "# todo 0"]
                if allowed_skip:
                    lines += [trust.ALLOWED_SKIP + " # SKIP"]
            if name == "friday-operator":
                lines += ["Ran 3 tests in 0.010s", "OK", "Ran 4 tests in 0.020s", "OK"]
            lines += self.checkout_log_lines(job, checkouts[-1], trees[-1])
            if prefixed:
                step = step_names[-1]
                lines = [name + "\t" + step + "\t2026-10-21T01:02:03.000Z\t" + x for x in lines]
            logs.append("\n".join(lines) + "\n")
        runs = [{"id": rid, "head_sha": self.head, "run_attempt": 1, "status": "completed",
                 "conclusion": "success"} for rid in (10, 20)]
        return {"runRefs": [self.ref("run" + str(i), x) for i, x in enumerate(runs)],
                "jobRefs": [self.ref("job" + str(i), x) for i, x in enumerate(jobs)],
                "checkoutRefs": [self.ref("checkout" + str(i), x) for i, x in enumerate(checkouts)],
                "treeRefs": [self.ref("tree" + str(i), x) for i, x in enumerate(trees)],
                "logRefs": [self.ref("log" + str(i), x.encode()) for i, x in enumerate(logs)],
                "workflowRefs": [self.ref("workflow" + str(i), x) for i, x in enumerate(self.workflows)],
                "requiredJobs": sorted(trust.REQUIRED_JOBS), "requiredCommands": sorted(trust.REQUIRED_COMMANDS),
                "pythonCounts": [3, 4], "allowedSkipCase": trust.ALLOWED_SKIP if allowed_skip else None}

    def verify_ci(self, ci):
        return trust._verify_ci(ci, Path("/SYNTHETIC"), contracts, {}, self.source)

    def test_complete_ci_positive_gh_and_api_logs(self):
        self.verify_ci(self.ci_fixture(prefixed=True, allowed_skip=True))
        self.memory.clear()
        self.verify_ci(self.ci_fixture(prefixed=False, allowed_skip=False))

    def g1_merge_ci_fixture(self):
        ci = self.ci_fixture(prefixed=True, allowed_skip=False)
        merge_head = "4" * 40
        for key in ("checkoutRefs", "treeRefs"):
            for index, ref in enumerate(ci[key]):
                doc = json.loads(self.memory[ref["path"]])
                doc.update(head=merge_head, sourceHead=self.head, parents=["0" * 40, self.head])
                ci[key][index] = self.ref("g1-" + key + str(index), doc)
        for index, ref in enumerate(ci["logRefs"]):
            job = json.loads(self.memory[ci["jobRefs"][index]["path"]])
            checkout = json.loads(self.memory[ci["checkoutRefs"][index]["path"]])
            tree = json.loads(self.memory[ci["treeRefs"][index]["path"]])
            lines = [line.split("\t", 3)[-1] for line in self.memory[ref["path"]].decode().splitlines()]
            at = lines.index("##[group]Run " + trust.CI_WITNESS_COMMAND)
            lines = lines[:at] + self.checkout_log_lines(job, checkout, tree)
            raw = "\n".join(job["name"] + "\t" + trust.CI_WITNESS_STEP +
                             "\t2026-10-21T01:02:03.000Z\t" + line for line in lines) + "\n"
            ci["logRefs"][index] = self.ref("g1-log" + str(index), raw.encode())
        return ci

    def test_g1_real_checkout_head_may_be_a_bound_pr_merge(self):
        self.verify_ci(self.g1_merge_ci_fixture())

    def test_g1_unrelated_merge_or_mismatched_checkout_evidence_refuses(self):
        cases = [
            ("checkoutRefs", "parents", ["0" * 40, "9" * 40]),
            ("checkoutRefs", "parents", [{}, self.head]),
            ("checkoutRefs", "parents", [self.head, self.head]),
            ("checkoutRefs", "sourceHead", "9" * 40),
            ("treeRefs", "head", "9" * 40),
            ("treeRefs", "tree", "9" * 40),
            ("treeRefs", "parents", ["9" * 40, self.head]),
            ("treeRefs", "sourceHead", "9" * 40),
        ]
        for key, field, bad in cases:
            self.memory.clear()
            ci = self.g1_merge_ci_fixture()
            ref = ci[key][0]
            doc = json.loads(self.memory[ref["path"]])
            doc[field] = bad
            ci[key][0] = self.ref("g1-bad", doc)
            with self.subTest(key=key, field=field, bad=bad), self.assertRaises(operator.Refused):
                self.verify_ci(ci)
        self.memory.clear()
        ci = self.g1_merge_ci_fixture()
        ref = ci["logRefs"][0]
        ci["logRefs"][0] = self.ref("g1-missing-merge-log",
                                    self.memory[ref["path"]].replace(("4" * 40).encode(), b""))
        with self.assertRaisesRegex(operator.Refused, "^CI_WITNESS_SOURCE$"):
            self.verify_ci(ci)

    def test_g1_raw_witness_is_required_complete_and_bound_to_its_native_step(self):
        def transform(raw, label):
            lines = raw.decode().splitlines()
            header = next(i for i, line in enumerate(lines) if '"schema": "p3-ci-checkout/v1"' in line)
            seal = next(i for i, line in enumerate(lines) if '"schema": "p3-ci-tree-seal/v1"' in line)
            row = next(i for i, line in enumerate(lines) if 'P3_TREE_ROW ' in line)
            if label == "missing all records":
                lines = lines[:header] + lines[seal + 1:]
            elif label == "missing command group":
                lines = [line for line in lines if "##[group]Run " + trust.CI_WITNESS_COMMAND not in line]
            elif label in ("duplicate header", "duplicate seal", "duplicate row"):
                at = {"duplicate header": header, "duplicate seal": seal, "duplicate row": row}[label]
                lines.insert(at, lines[at])
            elif label == "missing row":
                del lines[row]
            elif label == "extra row":
                parts = lines[row].split("\t", 3)
                doc = json.loads(parts[-1][len("P3_TREE_ROW "):]); doc["path"] = "extra.txt"
                lines.insert(row, "\t".join(parts[:-1] + ["P3_TREE_ROW " + json.dumps(doc)]))
            elif label == "missing seal":
                del lines[seal]
            elif label == "row order changed":
                lines[row], lines[row + 1] = lines[row + 1], lines[row]
            elif label == "wrong step":
                lines[header] = lines[header].replace("\t" + trust.CI_WITNESS_STEP + "\t", "\tSet up job\t")
            else:
                at, field, value = {
                    "wrong repository": (header, "repository", "other/repo"),
                    "wrong job": (header, "job", "bug45"),
                    "wrong run": (header, "run_id", 999),
                    "wrong attempt": (header, "attempt", 2),
                    "boolean attempt": (header, "attempt", True),
                    "wrong check run": (header, "check_run_id", 999),
                    "wrong count": (seal, "entries", 999),
                    "wrong total": (seal, "bytes", 1),
                    "wrong seal": (seal, "rowsSha256", "0" * 64),
                    "boolean seal attempt": (seal, "attempt", True),
                }[label]
                parts = lines[at].split("\t", 3)
                doc = json.loads(parts[-1]); doc[field] = value
                lines[at] = "\t".join(parts[:-1] + [json.dumps(doc)])
            return ("\n".join(lines) + "\n").encode()
        labels = ("missing all records", "missing command group", "duplicate header", "duplicate seal",
                  "duplicate row", "missing row", "extra row", "missing seal", "row order changed", "wrong step", "wrong repository", "wrong job",
                  "wrong run", "wrong attempt", "boolean attempt", "wrong check run", "wrong count", "wrong total", "wrong seal",
                  "boolean seal attempt")
        for label in labels:
            self.memory.clear(); ci = self.g1_merge_ci_fixture(); ref = ci["logRefs"][0]
            ci["logRefs"][0] = self.ref("g1-bad-raw", transform(self.memory[ref["path"]], label))
            with self.subTest(label=label), self.assertRaises(operator.Refused):
                self.verify_ci(ci)

    def test_g1_read_bytes_and_hash_and_api_check_run_mapping_are_exact(self):
        for field, value in (("bytes", 1), ("sha256", "0" * 64)):
            self.memory.clear(); ci = self.g1_merge_ci_fixture(); ref = ci["treeRefs"][0]
            doc = json.loads(self.memory[ref["path"]]); doc["rows"][0][field] = value
            ci["treeRefs"][0] = self.ref("g1-bad-row", doc)
            with self.subTest(field=field), self.assertRaisesRegex(operator.Refused, "^CI_CHECKOUT_FULL_TREE_MISMATCH$"):
                self.verify_ci(ci)
        self.memory.clear(); ci = self.g1_merge_ci_fixture(); ref = ci["jobRefs"][0]
        doc = json.loads(self.memory[ref["path"]]); doc["check_run_url"] = "https://api.github.com/repos/other/repo/check-runs/2101"
        ci["jobRefs"][0] = self.ref("g1-wrong-check-api", doc)
        with self.assertRaisesRegex(operator.Refused, "^CI_WITNESS_CONTEXT$"):
            self.verify_ci(ci)

    def test_g1_plain_api_log_cannot_move_records_into_post_cleanup(self):
        ci = self.ci_fixture(prefixed=False, allowed_skip=False)
        ref = ci["logRefs"][0]; raw = self.memory[ref["path"]]
        raw = raw.replace(b'{"schema": "p3-ci-checkout/v1"', b'Post job cleanup.\n{"schema": "p3-ci-checkout/v1"', 1)
        ci["logRefs"][0] = self.ref("g1-post-cleanup", raw)
        with self.assertRaisesRegex(operator.Refused, "^CI_WITNESS_STEP_BINDING$"):
            self.verify_ci(ci)

    def test_g1_logs_cannot_be_spliced_between_jobs(self):
        for prefixed in (False, True):
            self.memory.clear(); ci = self.ci_fixture(prefixed=prefixed, allowed_skip=False)
            ci["logRefs"][0], ci["logRefs"][1] = ci["logRefs"][1], ci["logRefs"][0]
            with self.subTest(prefixed=prefixed), self.assertRaises(operator.Refused):
                self.verify_ci(ci)

    def test_g1_observed_api_timestamp_and_bom_dialect_is_supported(self):
        ci = self.ci_fixture(prefixed=False, allowed_skip=False)
        for index, ref in enumerate(ci["logRefs"]):
            lines = self.memory[ref["path"]].decode().splitlines() + ["Post job cleanup.", "Cleaning up orphan processes"]
            raw = "\ufeff" + "\n".join("2026-10-21T04:30:00.7632015Z " + line for line in lines) + "\n"
            ci["logRefs"][index] = self.ref("g1-api-timestamp" + str(index), raw.encode())
        self.verify_ci(ci)

    def test_g1_api_run_context_requires_positive_exact_integers(self):
        for key, bad in (("id", True), ("id", 0), ("id", "10"), ("id", []),
                         ("run_attempt", True), ("run_attempt", 0), ("run_attempt", "1")):
            self.memory.clear(); ci = self.g1_merge_ci_fixture(); ref = ci["runRefs"][0]
            doc = json.loads(self.memory[ref["path"]]); doc[key] = bad
            ci["runRefs"][0] = self.ref("g1-api-run-invalid", doc)
            with self.subTest(key=key, bad=bad), self.assertRaisesRegex(operator.Refused, "^CI_RUN_CONTEXT$"):
                self.verify_ci(ci)

    def test_native_and_manifest_rows_are_exactly_bound_to_artifact_rows(self):
        native_path = "scripts/friday-operator/native_trust.py"
        manifest_path = "deploy/vm-runtime-manifest.json"
        native = self.row(native_path, b"native")
        manifest = self.row(manifest_path, b"manifest")
        rows = {native_path: native, manifest_path: manifest}
        trust._verify_source_row_bindings(rows, {native_path: copy.deepcopy(native)},
                                          {"path": "/SYNTHETIC/manifest", "bytes": manifest["bytes"],
                                           "sha256": manifest["sha256"]}, contracts)
        mutations = [
            ({native_path: {**native, "blob": "9" * 40}},
             {"path": "/SYNTHETIC/manifest", "bytes": manifest["bytes"],
              "sha256": manifest["sha256"]}),
            ({native_path: copy.deepcopy(native)},
             {"path": "/SYNTHETIC/manifest", "bytes": manifest["bytes"], "sha256": "9" * 64}),
        ]
        for native_rows, manifest_ref in mutations:
            with self.subTest(native=native_rows, manifest=manifest_ref), \
                    self.assertRaises(operator.Refused):
                trust._verify_source_row_bindings(rows, native_rows, manifest_ref, contracts)

    def test_malicious_git_configuration_refuses_before_git_runs(self):
        with tempfile.TemporaryDirectory() as directory:
            repo = Path(directory) / "repo"
            (repo / ".git/hooks").mkdir(parents=True)
            (repo / ".git/config").write_text("[core]\nrepositoryformatversion = 0\n")
            source = {"head": self.head, "tree": self.tree}
            owner = {"uid": os.getuid(), "gid": os.getgid()}
            original_run = trust.subprocess.run
            calls = []
            trust.subprocess.run = lambda *a, **k: calls.append((a, k))
            cases = [
                '[alias]\nco = !/tmp/owned-helper\n',
                '[diff "owned"]\ntextconv = /tmp/owned-helper\n',
                '[core]\nfsmonitor = /tmp/owned-helper\n',
                '[uploadpack]\nallowfilter = true\n',
            ]
            try:
                for malicious in cases:
                    (repo / ".git/config").write_text(malicious)
                    with self.subTest(config=malicious), self.assertRaises(operator.Refused):
                        trust._verify_git_target(repo, owner, source, "/nonexistent", contracts)
                    self.assertEqual(calls, [])
            finally:
                trust.subprocess.run = original_run

    def test_symlink_hook_refuses_before_git_runs(self):
        with tempfile.TemporaryDirectory() as directory:
            repo = Path(directory) / "repo"
            hooks = repo / ".git/hooks"
            hooks.mkdir(parents=True)
            (repo / ".git/config").write_text("[core]\nrepositoryformatversion = 0\n")
            helper = Path(directory) / "helper"
            helper.write_text("#!/bin/sh\nexit 0\n")
            helper.chmod(0o755)
            (hooks / "pre-commit").symlink_to(helper)
            source = {"head": self.head, "tree": self.tree}
            owner = {"uid": os.getuid(), "gid": os.getgid()}
            original_run = trust.subprocess.run
            calls = []

            def git_sentinel(*args, **kwargs):
                calls.append((args, kwargs))
                raise AssertionError("GIT_SENTINEL_REACHED")

            trust.subprocess.run = git_sentinel
            try:
                real_lstat = os.lstat

                def isolated_lstat(path, *args, **kwargs):
                    if os.fspath(path) == "/etc/gitconfig":
                        raise FileNotFoundError(path)
                    return real_lstat(path, *args, **kwargs)

                with mock.patch.object(trust.os, "lstat", side_effect=isolated_lstat), \
                        self.assertRaisesRegex(operator.Refused, "GIT_HOOKS_ACTIVE"):
                    trust._verify_git_target(repo, owner, source, directory, contracts)
                self.assertEqual(calls, [])

                (hooks / "pre-commit").unlink()
                sample = hooks / "pre-commit.sample"
                sample.write_text("#!/bin/sh\nexit 0\n")
                sample.chmod(0o755)
                with mock.patch.object(trust.os, "lstat", side_effect=isolated_lstat):
                    trust._pure_git_preflight(repo, directory, contracts)
                sample.rename(hooks / "pre-commit")
                with mock.patch.object(trust.os, "lstat", side_effect=isolated_lstat), \
                        self.assertRaisesRegex(operator.Refused, "GIT_HOOKS_ACTIVE"):
                    trust._pure_git_preflight(repo, directory, contracts)
            finally:
                trust.subprocess.run = original_run

    def test_timestamped_raw_api_with_real_unittest_blank_lines(self):
        ci=self.ci_fixture(prefixed=False,allowed_skip=False)
        for ref in ci['logRefs']:
            text=self.memory[ref['path']].decode().replace('s\nOK','s\n\nOK')
            self.memory[ref['path']]=(''.join('2026-10-21T01:02:03.0000000Z '+line+'\n'
                for line in text.splitlines())).encode()
        self.verify_ci(ci)

    def test_adjacent_distinct_command_runs_are_not_a_header_echo_pair(self):
        command='python3 -I -B scripts/friday-operator/test_native_trust.py'
        self.assertEqual(trust._command_runs([command,command],command),2)
        self.assertEqual(trust._command_runs(['##[group]Run '+command,
            '\x1b[36;1m'+command+'\x1b[0m'],command),1)

    def test_ci_adversarial_metrics_commands_steps_and_bindings(self):
        mutations = [
            ("missing native command", lambda ci: self.memory.__setitem__(ci["logRefs"][-1]["path"],
                self.memory[ci["logRefs"][-1]["path"]].replace(b"test_native_systemd.py", b"test_native_MISSING.py"))),
            ("wrong metric", lambda ci: self.memory.__setitem__(ci["logRefs"][0]["path"],
                self.memory[ci["logRefs"][0]["path"]].replace(b"# tests 8", b"# tests 9"))),
            ("extra python", lambda ci: self.memory.__setitem__(ci["logRefs"][-1]["path"],
                self.memory[ci["logRefs"][-1]["path"]] + b"Ran 1 test in 0.1s\nOK\n")),
            ("bad OK", lambda ci: self.memory.__setitem__(ci["logRefs"][-1]["path"],
                self.memory[ci["logRefs"][-1]["path"]].replace(b"OK\n", b"OK (skipped=1)\n", 1))),
            ("bad attempt", lambda ci: self._mutate_json(ci["checkoutRefs"][0], "attempt", 2)),
            ("omitted step", lambda ci: self._drop_job_step(ci["jobRefs"][0])),
            ("extra Chinese skip", lambda ci: self._append_log(ci["logRefs"][0],
                "其他中文案例 # SKIP\n")),
            ("misowned command", lambda ci: self._append_log(ci["logRefs"][1],
                "npm run -s test:ci\n")),
        ]
        for label, mutate in mutations:
            with self.subTest(label=label):
                self.memory.clear(); ci = self.ci_fixture(); mutate(ci)
                with self.assertRaises(operator.Refused): self.verify_ci(ci)

    def test_ci_real_fast_api_folded_step_name_exact_and_ordered(self):
        def with_fast_steps(names):
            self.memory.clear(); ci = self.ci_fixture()
            ref = ci["jobRefs"][0]; job = json.loads(self.memory[ref["path"]])
            self.assertEqual(job["name"], "fast")
            job["steps"] = [{"name": n, "status": "completed", "conclusion": "success"} for n in names]
            self.memory[ref["path"]] = json.dumps(job, sort_keys=True).encode()
            return ci
        self.verify_ci(with_fast_steps(REAL_FAST_API_STEPS))
        at = REAL_FAST_API_STEPS.index(REAL_FAST_FOLDED_TITLE)
        swapped = list(REAL_FAST_API_STEPS); swapped[at], swapped[at + 1] = swapped[at + 1], swapped[at]
        variants = {
            "old first physical line": [n if n != REAL_FAST_FOLDED_TITLE else "Run python3 -m unittest"
                                        for n in REAL_FAST_API_STEPS],
            "token deleted": [n.replace(" test_fetch_us_market", "") for n in REAL_FAST_API_STEPS],
            "token changed": [n.replace("test_scan_biaotai_returns", "test_scan_biaotai_return")
                              for n in REAL_FAST_API_STEPS],
            "order swapped": swapped,
            "folded step omitted": [n for n in REAL_FAST_API_STEPS if n != REAL_FAST_FOLDED_TITLE],
        }
        for label, names in variants.items():
            with self.subTest(label=label):
                self.assertNotEqual(names, REAL_FAST_API_STEPS)
                with self.assertRaisesRegex(operator.Refused, "^CI_JOB_STEP_SOURCE_MISMATCH$"):
                    self.verify_ci(with_fast_steps(names))

    def _mutate_json(self, ref, key, value):
        doc = json.loads(self.memory[ref["path"]]); doc[key] = value
        self.memory[ref["path"]] = json.dumps(doc, sort_keys=True).encode()

    def _drop_job_step(self, ref):
        doc = json.loads(self.memory[ref["path"]]); doc["steps"].pop(2)
        self.memory[ref["path"]] = json.dumps(doc, sort_keys=True).encode()

    def _append_log(self, ref, text):
        self.memory[ref["path"]] += text.encode()

    def use_operator_workflow(self, raw):
        self.workflows[1] = raw
        self.rows[1] = self.row(".github/workflows/friday-operator-ci.yml", raw)
        self.source["rows"] = self.rows

    def test_f4_policy_requires_all_fifteen_native_commands_and_operator_timeout_45(self):
        self.assertEqual({c for c in trust.REQUIRED_COMMANDS if "/test_native_" in c},
                         {"python3 -I -B scripts/friday-operator/test_native_%s.py" % n for n in NATIVE_CI_SUITES})
        raw = self.workflows[1]
        self.assertIn(b"timeout-minutes: 45", raw)          # five minutes remain in the 50-minute runner
        for name in NATIVE_CI_SUITES[6:]:
            command = "python3 -I -B scripts/friday-operator/test_native_%s.py" % name
            declaration = ("run: |\n          umask 0022\n          " + command
                           if name in ("ff_canonical", "git_ff", "git_undo", "restore_canonical",
                                       "typed_restore_canonical") else "run: " + command)
            self.assertIn(declaration.encode(), raw)
        self.verify_ci(self.ci_fixture())

    def test_f4_missing_new_suite_in_log_required_list_or_workflow_refuses(self):
        typed = "python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py"
        observer = "python3 -I -B scripts/friday-operator/test_native_owner_observer.py"
        lease = "python3 -I -B scripts/friday-operator/test_native_owned_lease.py"
        def drop_log(command):
            def mutate(ci):
                ref = ci["logRefs"][3]
                self.memory[ref["path"]] = b"\n".join(line for line in self.memory[ref["path"]].split(b"\n")
                                                     if not line.endswith(command.encode()))
            return mutate
        def drop_required(command):
            return lambda ci: ci.__setitem__("requiredCommands", sorted(set(ci["requiredCommands"]) - {command}))
        for label, mutate, code in (("typed log", drop_log(typed), "CI_COMMAND_LOG_MISSING"),
                                    ("observer log", drop_log(observer), "CI_COMMAND_LOG_MISSING"),
                                    ("original-FD lease log", drop_log(lease), "CI_COMMAND_LOG_MISSING"),
                                    ("typed required", drop_required(typed), "CI_REQUIRED_COMMANDS"),
                                    ("python counts", lambda ci: ci.__setitem__("pythonCounts", [3]),
                                     "CI_PYTHON_METRICS")):
            with self.subTest(label):
                self.memory.clear(); ci = self.ci_fixture(); mutate(ci)
                with self.assertRaisesRegex(operator.Refused, "^" + code + "$"):
                    self.verify_ci(ci)
        original = self.workflows[1]
        step = (b"      - name: Native full typed restore and primitive boundary contracts\n"
                b"        run: |\n"
                b"          umask 0022\n"
                b"          python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py\n")
        self.assertIn(step, original)
        try:
            self.use_operator_workflow(original.replace(step, b""))
            self.memory.clear()
            with self.assertRaisesRegex(operator.Refused, "^CI_WORKFLOW_COMMAND_MISSING$"):
                self.verify_ci(self.ci_fixture())
        finally:
            self.use_operator_workflow(original)

    def test_f4_timeouts_and_bypass_on_new_steps_refuse(self):
        original = self.workflows[1]
        podcast = self.workflows[0]
        variants = {
            "operator 20 (pre-A4 workflow)": (1, original.replace(b"timeout-minutes: 45", b"timeout-minutes: 20")),
            "operator 49": (1, original.replace(b"timeout-minutes: 45", b"timeout-minutes: 49")),
            "operator 50 (no cleanup reserve)": (1, original.replace(b"timeout-minutes: 45", b"timeout-minutes: 50")),
            "other job 50": (0, podcast.replace(b"timeout-minutes: 45", b"timeout-minutes: 50", 1)),
        }
        for label, (index, raw) in variants.items():
            with self.subTest(label):
                self.assertNotEqual(raw, self.workflows[index])
                with self.assertRaisesRegex(operator.Refused, "^CI_WORKFLOW_TIMEOUT$"):
                    trust._workflow_jobs(raw, contracts)
        step = b"        run: python3 -I -B scripts/friday-operator/test_native_owner_observer.py\n"
        for label, extra in (("continue-on-error", b"        continue-on-error: true\n"),
                             ("step condition", b"        if: false\n")):
            with self.subTest(label), self.assertRaisesRegex(operator.Refused, "^CI_WORKFLOW_BYPASS$"):
                trust._workflow_jobs(original.replace(step, step + extra), contracts)
        trust._workflow_jobs(original, contracts)

    def test_workflow_step_conditional_and_unknown_shell_refuse(self):
        raw = self.workflows[1]
        changed_cases = {"conditional": raw.replace(b"      - name: Pinned source",
                                    b"      - if: false\n        name: Pinned source"),
                         "shell": raw.replace(b"        run: python3 -I -B scripts/friday-operator/run-checks.py",
                                              b"        shell: python\n        run: python3 -I -B scripts/friday-operator/run-checks.py", 1)}
        for label, changed in changed_cases.items():
            self.assertNotEqual(changed, raw, label+' fixture must change the real workflow')
            with self.subTest(label=label), self.assertRaises(operator.Refused):
                trust._workflow_jobs(changed, contracts)

    def review_fixture(self):
        digest, round_id = "4" * 64, "SYNTHETIC-ROUND"
        common = {"target": self.head, "tree": self.tree, "planDigest": digest,
                  "round": round_id, "scope": "operator-release", "origin": "NATIVE"}
        subject = self.ref("subject", common)
        pairs, report_refs, launcher_refs, raw_refs = [], [], [], []
        for provider, family in (("codex", "openai"), ("claude", "anthropic")):
            raw = self.ref(provider + ".raw", (provider + " SYNTHETIC review").encode())
            report = self.ref(provider + ".report", {**common, "provider": provider,
                "model_family": family, "status": "ACCEPT", "runAllowed": True, "rawRef": raw})
            launcher = self.ref(provider + ".launcher", {**common, "provider": provider,
                "model_family": family, "exit": 0, "report": report, "rawRef": raw,
                "argv": ["bash", "/home/chenkuichen/app/jcv-agent-bridge/scripts/launch-" + provider + ".sh",
                         "--local", subject["path"]]})
            pairs.append({"provider": provider, "report": report, "launcher": launcher, "rawRef": raw})
            report_refs.append(report); launcher_refs.append(launcher); raw_refs.append(raw)
        aggregate = self.ref("aggregate", {**common, "status": "ACCEPT", "runAllowed": True,
                                             "reviews": pairs})
        return {"subjectRef": subject, "aggregateRef": aggregate, "reportRefs": report_refs,
                "launcherRefs": launcher_refs, "rawReportRefs": raw_refs, "appDeltaRefs": []}, digest

    def rewrite_launchers(self, reviews, change):
        aggregate = json.loads(self.memory[reviews["aggregateRef"]["path"]])
        for index, ref in enumerate(reviews["launcherRefs"]):
            body = json.loads(self.memory[ref["path"]])
            if change(index, body) is False: continue
            raw = json.dumps(body, sort_keys=True).encode()
            self.memory[ref["path"]] = raw; ref.update(bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
            aggregate["reviews"][index]["launcher"] = dict(ref)
        araw = json.dumps(aggregate, sort_keys=True).encode()
        self.memory[reviews["aggregateRef"]["path"]] = araw
        reviews["aggregateRef"].update(bytes=len(araw), sha256=hashlib.sha256(araw).hexdigest())

    def test_original_legal_local_launcher_schema_stays_valid(self):
        # Root RED on 446acef: `"schema" in launch` routed the SOURCE28 legal
        # local schema into the Cloud branch.  Old 2bf1dedf accepted it.
        for label, which in (("codex", {0}), ("claude", {1}), ("both", {0, 1}), ("schema-less control", set())):
            with self.subTest(label):
                self.memory.clear(); reviews, digest = self.review_fixture()
                self.rewrite_launchers(reviews, lambda i, body: body.__setitem__("schema", LEGAL_LOCAL_SCHEMA)
                                       if i in which else False)
                trust._verify_reviews(reviews, Path("/SYNTHETIC"), contracts, {}, self.source, digest)

    def test_unknown_schema_and_local_cloud_kind_confusion_refuse(self):
        cases = (("unknown local version", lambda body: body.__setitem__("schema", "friday-operator-launcher/v2")),
                 ("unknown arbitrary", lambda body: body.__setitem__("schema", "")),
                 ("local schema carrying cloud receipts", lambda body: body.update(
                     schema=LEGAL_LOCAL_SCHEMA, cloudRefs={})),
                 ("schema-less carrying cloud receipts", lambda body: body.__setitem__("cloudRefs", {})))
        for label, change in cases:
            for index in (0, 1):
                with self.subTest(label, provider=index):
                    self.memory.clear(); reviews, digest = self.review_fixture()
                    self.rewrite_launchers(reviews, lambda i, body: change(body) if i == index else False)
                    with self.assertRaisesRegex(operator.Refused, "^REVIEW_LAUNCHER_INVALID$"):
                        trust._verify_reviews(reviews, Path("/SYNTHETIC"), contracts, {}, self.source, digest)
        # A malformed Cloud document is never accepted through the local branch.
        self.memory.clear(); reviews, digest = self.review_fixture()
        self.rewrite_launchers(reviews, lambda i, body: body.__setitem__("schema", trust.CLOUD_LAUNCH_SCHEMA)
                               if i == 1 else False)
        with self.assertRaisesRegex(operator.Refused, "^CLOUD_LAUNCH_SCHEMA$"):
            trust._verify_reviews(reviews, Path("/SYNTHETIC"), contracts, {}, self.source, digest)

    def test_complete_reviews_positive_and_swaps_refuse(self):
        reviews, digest = self.review_fixture()
        trust._verify_reviews(reviews, Path("/SYNTHETIC"), contracts, {}, self.source, digest)
        for field in ("report", "launcher", "rawRef"):
            with self.subTest(field=field):
                self.memory.clear(); changed, digest = self.review_fixture()
                aggregate = json.loads(self.memory[changed["aggregateRef"]["path"]])
                aggregate["reviews"][0][field], aggregate["reviews"][1][field] = (
                    aggregate["reviews"][1][field], aggregate["reviews"][0][field])
                raw = json.dumps(aggregate, sort_keys=True).encode()
                ref = changed["aggregateRef"]
                self.memory[ref["path"]] = raw; ref.update(bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
                with self.assertRaises(operator.Refused):
                    trust._verify_reviews(changed, Path("/SYNTHETIC"), contracts, {}, self.source, digest)


def _sha(raw):
    return hashlib.sha256(raw if type(raw) is bytes else raw.encode()).hexdigest()


class CaptureOnlyReceiverTests(unittest.TestCase):
    """F2 (design bc90980f…).  SYNTHETIC custody: root ownership of the host
    file and vault parents is replaced by the fixture's own UID; every other
    schema, scope and receiver rule is the real code."""

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(); self.addCleanup(self.directory.cleanup)
        root = Path(self.directory.name); self.root = root
        repo, home, vault = root / "repo", root / "home", root / "vault"
        repo.mkdir(); home.mkdir(); vault.mkdir(mode=0o700); (vault / "candidates").mkdir(mode=0o700)
        account = __import__("pwd").getpwuid(os.getuid())
        self.doc = {"schema": "friday-native-host/v1", "repo": str(repo), "home": str(home),
            "owner": {"name": account.pw_name, "uid": account.pw_uid, "gid": account.pw_gid},
            "identity": {"name": "vm", "project": "p", "instanceId": "1"}, "origin": trust.P3_ORIGIN,
            "shared": {"revision": 1, "stateSha256": "a" * 64},
            "sharedHelper": {"path": "/opt/shared", "bytes": 1, "sha256": "b" * 64},
            "peerReceipt": {"path": "/var/peer", "bytes": 1, "sha256": "c" * 64}, "peerMaxAgeSec": 60,
            "unitDirs": [str(root / "units")], "unitInstallDir": str(root / "units"),
            "pinFile": str(root / "pins.conf"), "configPath": str(root / "host.json"),
            "producer": {"path": str(repo / "podcast/.tmp/post-close/producer.lock"), "bytes": 0,
                         "sha256": _sha(b"")},
            "markerPath": str(repo / "podcast/data/.production-tick.lock"),
            "protected": {"p%d" % i: str(i) * 64 for i in range(6)}, "aliases": [], "vaultRoot": str(vault),
            "releaseRefs": {}}
        self.files = {}
        self.write_host()
        def reader(path, _contracts, *, expected=None):
            raw = self.files[str(path)]
            return raw, ("SYNTHETIC", _sha(raw))
        for item in (mock.patch.object(trust, "_read_regular", reader),
                     mock.patch.object(trust, "_secure_parents", lambda *a, **k: None),
                     mock.patch.object(trust, "_CANDIDATE_OWNER", os.getuid())):
            item.start(); self.addCleanup(item.stop)

    def write_host(self, **changes):
        self.files[trust.HOST_CONFIG_PATH] = json.dumps({**self.doc, **changes}, sort_keys=True).encode()

    def test_empty_index_only_for_the_distinct_capture_receiver(self):
        policy = trust.load_capture_host_policy(contracts=contracts)
        self.assertIs(type(policy), trust._CapturePolicy)
        self.assertNotIsInstance(policy, trust._Custodied)
        self.assertEqual(policy._private["policySha256"], guard._digest(trust._policy(self.doc, contracts)))
        with self.assertRaisesRegex(operator.Refused, "^HOST_RELEASE_REFS_INVALID$"):
            trust.load_host_config(contracts=contracts)

    def test_capture_receiver_is_refused_by_every_release_consumer(self):
        policy = trust.load_capture_host_policy(contracts=contracts)
        plan = plan_data()
        cases = (("verify_release", lambda: trust.verify_release(policy, "SYNTHETIC-R1", b"{}", contracts=contracts),
                  "HOST_CONFIG_RECEIVER_REQUIRED"),
                 ("verify_release reserved id", lambda: trust.verify_release(policy, "__FIRST_BASELINE_CANDIDATE__",
                  b"{}", contracts=contracts), "HOST_CONFIG_RECEIVER_REQUIRED"),
                 ("derive_request", lambda: trust.derive_request(plan, plan_file_sha256="a" * 64, release=policy,
                  contracts=contracts), "VERIFIED_RELEASE_REQUIRED"),
                 ("TrustedGate", lambda: trust.TrustedGate(policy, contracts, policy), "TRUST_RECEIVER_REQUIRED"),
                 ("TrustedGate with real release", lambda: trust.TrustedGate(policy, contracts, release_for(plan)),
                  "TRUST_RECEIVER_REQUIRED"))
        for label, call, code in cases:
            with self.subTest(label), self.assertRaisesRegex(operator.Refused, "^" + code + "$"):
                call()
        self.assertIsNone(trust.SAFE_ID.fullmatch("__FIRST_BASELINE_CANDIDATE__"))
        custodied = trust._Custodied(dict(policy)); custodied._private = dict(policy._private)
        for call in (lambda: trust.recheck_capture_policy(custodied, contracts=contracts),
                     lambda: trust.first_baseline_input(custodied, contracts=contracts)):
            with self.assertRaisesRegex(operator.Refused, "^CAPTURE_POLICY_RECEIVER_REQUIRED$"):
                call()

    def test_candidate_namespace_custody_scope_and_ref_isolation(self):
        vault = lambda: Path(self.doc["vaultRoot"]); candidates = lambda: vault() / "candidates"
        ref = lambda path: {"path": str(path), "bytes": 1, "sha256": "d" * 64}
        for label, arrange, code in (
                ("missing", lambda: candidates().rmdir(), "CANDIDATE_SINK_NOT_PROVISIONED"),
                ("symlink", lambda: (candidates().rmdir(), (self.root / "x").mkdir(mode=0o700),
                                     os.symlink(str(self.root / "x"), candidates())), "CANDIDATE_SINK_CUSTODY"),
                ("mode", lambda: candidates().chmod(0o750), "CANDIDATE_SINK_CUSTODY"),
                ("not root", lambda: mock.patch.object(trust, "_CANDIDATE_OWNER", 0).start(), "CANDIDATE_SINK_CUSTODY"),
                ("unit dir overlap", lambda: self.write_host(unitDirs=[str(candidates() / "u")]),
                 "CANDIDATE_SCOPE_OVERLAP"),
                ("release ref into candidates", lambda: self.write_host(releaseRefs={"R1": ref(candidates() / "r.json")}),
                 "RELEASE_REF_CANDIDATE_NAMESPACE")):
            with self.subTest(label):
                self.setUp()
                arrange()
                try:
                    with self.assertRaisesRegex(operator.Refused, "^" + code + "$"):
                        trust.load_capture_host_policy(contracts=contracts)
                finally:
                    mock.patch.stopall()
        self.setUp(); self.write_host(releaseRefs={"R1": ref(vault() / "candidates/r.json")})
        with self.assertRaisesRegex(operator.Refused, "^RELEASE_REF_CANDIDATE_NAMESPACE$"):
            trust.load_host_config(contracts=contracts)
        # F5: a release Ref into the staging-service-prep namespace refuses both receivers.
        self.setUp(); self.write_host(releaseRefs={"R1": ref(vault() / "staging-service-prep/r.json")})
        for load in (trust.load_capture_host_policy, trust.load_host_config):
            with self.subTest(load.__name__), self.assertRaisesRegex(operator.Refused, "^REF_PREP_NAMESPACE$"):
                load(contracts=contracts)

    def test_verify_release_refuses_a_candidate_namespace_baseline_before_reading_it(self):
        vault = Path(self.doc["vaultRoot"]); plan = plan_data()
        pdata = trust._plan_data(plan, contracts)
        envelope = json.dumps({"release": "R1", "plan": {**pdata, "changed_paths": list(pdata["changed_paths"])}},
                              sort_keys=True).encode()
        reviewed = b"reviewed plan bytes"
        pdata2 = dict(pdata, reviewed_plan_sha=_sha(reviewed))
        envelope = json.dumps({"release": "R1", "plan": {**pdata2, "changed_paths": list(pdata2["changed_paths"])}},
                              sort_keys=True).encode()
        memory = {}
        def put(name, raw):
            path = str(vault / name); memory[path] = raw
            return {"path": path, "bytes": len(raw), "sha256": _sha(raw)}
        doc = {key: None for key in trust.RELEASE_KEYS}
        doc.update(schema="friday-native-release/v1", id="R1", scope="staging", notBeforeUtc="2000-01-01T00:00:00Z",
                   notAfterUtc="2999-01-01T00:00:00Z", permitTtlSec=30, planFileSha256=_sha(envelope),
                   planDigest=guard._digest(pdata2), reviewedPlanRef=put("reviewed.json", reviewed),
                   baselineRef={"path": str(vault / "candidates/fb-x.capture.json"), "bytes": 2, "sha256": "e" * 64})
        doc["hostConfigSha256"] = guard._digest(trust._policy({**self.doc, "releaseRefs": {}}, contracts))
        release_ref = put("release.json", json.dumps(doc, sort_keys=True).encode())
        self.write_host(releaseRefs={"R1": release_ref})
        config = trust.load_host_config(contracts=contracts)
        reads = []
        def read_ref(ref, _vault, _contracts, observed):
            reads.append(ref["path"]); return memory[ref["path"]]
        with mock.patch.object(trust, "_read_ref", read_ref), \
             self.assertRaisesRegex(operator.Refused, "^BASELINE_CANDIDATE_NOT_APPROVED$"):
            trust.verify_release(config, "R1", envelope, contracts=contracts)
        self.assertNotIn(doc["baselineRef"]["path"], reads)

    def git_repo(self):
        repo = Path(self.doc["repo"])
        run = lambda *a: subprocess.check_output(("git", "-c", "user.name=t", "-c", "user.email=t@e.invalid", *a),
                                                 cwd=repo).decode().strip()
        run("init", "-q"); (repo / "f").write_text("x\n"); run("add", "f"); run("commit", "-qm", "one")
        return run("rev-parse", "HEAD"), run("rev-parse", "HEAD^{tree}")

    def test_first_baseline_input_is_fixed_strict_and_bound_to_real_local_git_objects(self):
        head, tree = self.git_repo()
        path = str(Path(self.doc["vaultRoot"]) / trust.FIRST_BASELINE_INPUT)
        put = lambda value: self.files.__setitem__(path, value if type(value) is bytes else
                                                   json.dumps(value).encode())
        policy = trust.load_capture_host_policy(contracts=contracts)
        good = {"schema": "friday-native-first-baseline-input/v1", "target": {"head": head, "tree": tree}}
        # SYNTHETIC: only the pure preflight is stubbed (this container's
        # /etc/gitconfig carries an lfs filter it correctly refuses); the
        # fixed rev-parse/ls-tree run for real against the private repo.
        with mock.patch.object(trust, "_pure_git_preflight", lambda *a: None):
            put(good); value = trust.first_baseline_input(policy, contracts=contracts)
            self.assertEqual((value["path"], value["target"]), (path, good["target"]))
            trust.recheck_first_baseline_input(policy, value, contracts=contracts)
            put(json.dumps(good) + " ")
            with self.assertRaisesRegex(operator.Refused, "^FIRST_BASELINE_INPUT_DRIFT$"):
                trust.recheck_first_baseline_input(policy, value, contracts=contracts)
            for label, bad, code in (
                    ("extra key", {**good, "phase": {}}, "FIRST_BASELINE_INPUT_SCHEMA"),
                    ("schema", {**good, "schema": "v2"}, "FIRST_BASELINE_INPUT_SCHEMA"),
                    ("short head", {**good, "target": {"head": head[:12], "tree": tree}}, "FIRST_BASELINE_INPUT_SCHEMA"),
                    ("bool head", {**good, "target": {"head": True, "tree": tree}}, "FIRST_BASELINE_INPUT_SCHEMA"),
                    ("caller bools", {**good, "target": {**good["target"], "closureExact": True}},
                     "FIRST_BASELINE_INPUT_SCHEMA"),
                    ("duplicate key", ('{"schema":"friday-native-first-baseline-input/v1","target":{"head":"%s",'
                                       '"head":"%s","tree":"%s"}}' % (head, head, tree)).encode(), "DUPLICATE_JSON_KEY"),
                    ("wrong tree", {**good, "target": {"head": head, "tree": "f" * 40}}, "GIT_TARGET_TREE_MISMATCH"),
                    ("absent object", {**good, "target": {"head": "e" * 40, "tree": tree}}, "GIT_TARGET_TREE_MISMATCH")):
                with self.subTest(label):
                    put(bad)
                    with self.assertRaisesRegex(operator.Refused, "^" + code + "$"):
                        trust.first_baseline_input(policy, contracts=contracts)

    def test_capture_policy_recheck_detects_host_index_drift(self):
        policy = trust.load_capture_host_policy(contracts=contracts)
        trust.recheck_capture_policy(policy, contracts=contracts)
        self.write_host(peerMaxAgeSec=61)
        with self.assertRaisesRegex(operator.Refused, "^HOST_CONFIG_DRIFT$"):
            trust.recheck_capture_policy(policy, contracts=contracts)


SPECIMENS = HERE.parent.parent / "podcast/review/construction-cloud-2026-10-22/raw/f-cloud-specimens"
SPECIMEN_SHA256 = {
    "claude-independent-review-created.json": "0761ac15232b4795047ec40104cd73500ced72d2539977b2145097e004053b80",
    "claude-independent-review-model-readback.json": "1e709e00b9fd7f7943ae265024065bb2dbd4100c621a0db07bd782b08c77bb29",
    "claude-independent-review-progress.json": "1e779b5fd106d60943aaf2e5d5322b2629492b7a469b87a25ce9cbf6d6ada668",
    "claude-independent-review-work-order.md": "148a1ad26db805974659d21e164127311074866af90dc222edc4e3651e1220f1",
    "native-acceptance-sequencing-dispatch.json": "b1f587b9471b628fb4dd48a6dcb5b7474a63a5f1625f6d0d06556679d0e48d70",
    "claude-cloud-running.json": "85a7a09ddee0b5c0fa93a4fe412b9b6eb09fb0d0cd799c46d57676eb006581fd",
}


class CloudReviewEvidenceTests(unittest.TestCase):
    """F2b.  Positives here are SYNTHETIC typed receipts in the exact formats
    root actually observed (CLI 2.1.306); they are not native Cloud proof.
    The real source-only review specimens must be rejected as release proof."""
    head, tree = CompleteValidatorTests.head, CompleteValidatorTests.tree
    ref, row = CompleteValidatorTests.ref, staticmethod(CompleteValidatorTests.row)
    setUp, tearDown = CompleteValidatorTests.setUp, CompleteValidatorTests.tearDown
    SESSION = "session_01SYNTHETICREVIEWxx"

    def docs_for(self, subject_sha, digest, round_id, report, raw_ref):
        brief = ("SYNTHETIC release review brief\nsubjectSha256 %s\nplanDigest %s\nround %s\ntarget %s tree %s\n"
                 % (subject_sha, digest, round_id, self.head, self.tree))
        session = self.SESSION
        raw = self.memory[raw_ref["path"]]
        return {
            "argv": ["claude", "--model", "opus", "--cloud", brief],
            "creation": {"at": "2026-10-22T05:00:00.000000+00:00", "sessionId": session,
                         "url": "https://claude.ai/code/" + session, "cliVersion": "2.1.306",
                         "sourceHead": self.head, "briefSha256": _sha(brief), "mode": trust.CLOUD_CREATE_MODE,
                         "nativeCreated": True, "exit": 0, "terminalSession": 4242, "modelRequested": "opus",
                         "noLocalInference": True, "sourceAcceptance": False},
            "message": {"at": "2026-10-22T05:01:00.000000+00:00", "exit": 0, "briefSha256": "7" * 64,
                        "nativeResponse": {"ok": True, "session_id": session,
                                           "url": "https://claude.ai/code/" + session + "?from=cli&m=0"},
                        "noLocalInference": True},
            "session": {"at": "2026-10-22T05:02:00.000000+00:00", "sessionId": session, "workerStatus": "idle",
                        "environmentKind": "anthropic_cloud", "sessionContextModel": None,
                        "lastServedModel": "claude-opus-5-5", "noLocalInference": True},
            "environment": {"at": "2026-10-22T05:02:30.000000+00:00", "sessionId": session, "status": "active",
                            "workerStatus": "idle", "environmentKind": "anthropic_cloud",
                            "lastEventAt": "2026-10-22T05:02:29.000000Z", "requiresActionCount": 0,
                            "currentBranches": {"": "claude/synthetic-review"}, "taskSummary": None,
                            "rateLimitStatus": "allowed", "noLocalInference": True},
            "binding": {"schema": trust.CLOUD_BINDING_SCHEMA, "sessionId": session, "round": round_id,
                        "target": self.head, "tree": self.tree, "planDigest": digest, "subjectSha256": subject_sha,
                        "base": "5" * 40, "fullDiffRef": self.ref("full.diff", b"SYNTHETIC full diff"),
                        "reportBranch": "claude/synthetic-review", "reportCommit": "6" * 40,
                        "reportPath": "podcast/review/synthetic-release-review.md",
                        "reportBlob": hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest(),
                        "report": report, "rawRef": raw_ref, "authorSessions": ["session_014ssXXWA8Muu1wDgc3uyMPS"],
                        "at": "2026-10-22T05:03:00.000000+00:00"},
            "launch": {}}

    def reviews(self, mutate=None, raw_docs=None):
        digest, round_id = "4" * 64, "SYNTHETIC-ROUND"
        common = {"target": self.head, "tree": self.tree, "planDigest": digest, "round": round_id,
                  "scope": "operator-release", "origin": "NATIVE"}
        subject = self.ref("subject", common); subject_sha = _sha(self.memory[subject["path"]])
        pairs, reports, launchers, raws = [], [], [], []
        for provider, family in (("codex", "openai"), ("claude", "anthropic")):
            raw = self.ref(provider + ".raw", (provider + " SYNTHETIC review").encode())
            report = self.ref(provider + ".report", {**common, "provider": provider, "model_family": family,
                                                      "status": "ACCEPT", "runAllowed": True, "rawRef": raw})
            if provider == "codex":
                launcher = self.ref("codex.launcher", {**common, "provider": provider, "model_family": family,
                    "exit": 0, "report": report, "rawRef": raw, "argv": ["bash",
                    "/home/chenkuichen/app/jcv-agent-bridge/scripts/launch-codex.sh", "--local", subject["path"]]})
            else:
                docs = self.docs_for(subject_sha, digest, round_id, report, raw)
                if mutate: mutate(docs, {"codex": pairs[0]})
                names = {"creationRef": "creation", "messageRef": "message", "sessionRef": "session",
                         "environmentRef": "environment", "reviewBindingRef": "binding"}
                cloud = {key: self.ref("cloud." + name, (raw_docs or {}).get(name, docs[name]))
                         for key, name in names.items()}
                body = {"schema": trust.CLOUD_LAUNCH_SCHEMA, "provider": "claude", "model_family": "anthropic",
                        "exit": 0, "round": round_id, "target": self.head, "tree": self.tree, "planDigest": digest,
                        "report": report, "rawRef": raw, "argv": docs["argv"], "cloudRefs": cloud}
                body.update(docs["launch"])
                for key in [k for k, v in docs["launch"].items() if v is KeyError]: body.pop(key)
                launcher = self.ref("claude.launcher", body)
            pairs.append({"provider": provider, "report": report, "launcher": launcher, "rawRef": raw})
            reports.append(report); launchers.append(launcher); raws.append(raw)
        aggregate = self.ref("aggregate", {**common, "status": "ACCEPT", "runAllowed": True, "reviews": pairs})
        return {"subjectRef": subject, "aggregateRef": aggregate, "reportRefs": reports, "launcherRefs": launchers,
                "rawReportRefs": raws, "appDeltaRefs": []}, digest

    def verify(self, reviews, digest):
        source = {"head": self.head, "tree": self.tree}
        observed = {}
        trust._verify_reviews(reviews, Path("/SYNTHETIC"), contracts, observed, source, digest)
        return observed

    def test_synthetic_typed_cloud_positive_reads_every_cloud_ref(self):
        reviews, digest = self.reviews()
        observed = self.verify(reviews, digest)
        for name in ("creation", "message", "session", "environment", "binding", "full.diff"):
            self.assertIn("/SYNTHETIC/cloud." + name if name != "full.diff" else "/SYNTHETIC/full.diff", observed)
        # The other observed readback projection (status route) is also mapped.
        def status_route(docs, _pairs):
            docs["environment"] = {"at": "2026-10-22T05:02:30.000000+00:00",
                "tier": trust.CLOUD_STATUS_TIER, "cliId": self.SESSION, "noLocalInference": True,
                "credentialsPersistedOrTransferredBetweenHosts": False, "http": 200,
                "id": "cse_" + self.SESSION.split("_", 1)[1], "status": "active", "workerStatus": "idle",
                "environmentKind": "anthropic_cloud", "lastEventAt": "2026-10-22T05:02:29.000000Z",
                "requiresActionCount": 0, "rateLimitStatus": "allowed",
                "currentBranches": {"": "claude/synthetic-review"}, "taskSummary": None,
                "contextUsage": {"max_tokens": 1, "used_tokens": 1}}
        self.memory.clear(); reviews, digest = self.reviews(status_route); self.verify(reviews, digest)

    def test_every_cloud_field_counterexample_refuses(self):
        def brief_without(field):
            def mutate(docs, _p):
                brief = docs["argv"][-1].replace(docs["binding"][field] if field in docs["binding"] else field, "?")
                docs["argv"][-1] = brief; docs["creation"]["briefSha256"] = _sha(brief)
            return mutate
        def setitem(name, key, value):
            return lambda docs, _p: docs[name].__setitem__(key, value)
        cases = [
            ("cli version unmapped", setitem("creation", "cliVersion", "2.1.307"), "CLOUD_CLI_VERSION_UNMAPPED"),
            ("creation extra field", setitem("creation", "remoteExit", 0), "CLOUD_CREATION_FORMAT_UNMAPPED"),
            ("not created", setitem("creation", "nativeCreated", False), "CLOUD_CREATION_INVALID"),
            ("creation exit 1", setitem("creation", "exit", 1), "CLOUD_CREATION_INVALID"),
            ("creation exit bool", setitem("creation", "exit", False), "CLOUD_CREATION_INVALID"),
            ("no PTY witness", setitem("creation", "terminalSession", 0), "CLOUD_CREATION_INVALID"),
            ("wrong url", setitem("creation", "url", "https://claude.ai/code/session_other0000"),
             "CLOUD_CREATION_INVALID"),
            ("local mode string", setitem("creation", "mode", "local"), "CLOUD_CREATION_INVALID"),
            ("print creation", lambda d, _p: d["argv"].insert(1, "--print"), "CLOUD_ARGV_INVALID"),
            ("local argv in cloud kind", lambda d, _p: d.__setitem__("argv", ["bash",
             "/home/chenkuichen/app/jcv-agent-bridge/scripts/launch-claude.sh", "--local", "/SYNTHETIC/subject"]),
             "CLOUD_ARGV_INVALID"),
            ("model flag mismatch", lambda d, _p: d["argv"].__setitem__(2, "sonnet"), "CLOUD_ARGV_INVALID"),
            ("brief path not content", lambda d, _p: (d["argv"].__setitem__(-1, "/tmp/brief.md"),
             d["creation"].__setitem__("briefSha256", _sha("/tmp/brief.md"))), "CLOUD_BRIEF_NOT_CONTENT"),
            ("brief sha mismatch", setitem("creation", "briefSha256", "8" * 64), "CLOUD_BRIEF_NOT_CONTENT"),
            ("brief omits planDigest", brief_without("planDigest"), "CLOUD_BRIEF_SUBJECT_UNBOUND"),
            ("brief omits subject", brief_without("subjectSha256"), "CLOUD_BRIEF_SUBJECT_UNBOUND"),
            ("brief omits round", brief_without("round"), "CLOUD_BRIEF_SUBJECT_UNBOUND"),
            ("creation source head", setitem("creation", "sourceHead", "9" * 40), "CLOUD_SUBJECT_MISMATCH"),
            ("message extra field", setitem("message", "historyApi", True), "CLOUD_MESSAGE_FORMAT_UNMAPPED"),
            ("message not ok", lambda d, _p: d["message"]["nativeResponse"].__setitem__("ok", False),
             "CLOUD_MESSAGE_INVALID"),
            ("message other session", lambda d, _p: d["message"]["nativeResponse"].__setitem__(
             "session_id", "session_014ssXXWA8Muu1wDgc3uyMPS"), "CLOUD_MESSAGE_INVALID"),
            ("message exit 1", setitem("message", "exit", 1), "CLOUD_MESSAGE_INVALID"),
            ("model format", lambda d, _p: d["session"].pop("sessionContextModel"), "CLOUD_SESSION_FORMAT_UNMAPPED"),
            ("served model unknown", setitem("session", "lastServedModel", None), "CLOUD_SERVED_MODEL_INVALID"),
            ("requested alias only", setitem("session", "lastServedModel", "opus"), "CLOUD_SERVED_MODEL_INVALID"),
            ("other family", setitem("session", "lastServedModel", "gpt-5-codex"), "CLOUD_SERVED_MODEL_INVALID"),
            ("model other session", setitem("session", "sessionId", "session_014ssXXWA8Muu1wDgc3uyMPS"),
             "CLOUD_SERVED_MODEL_INVALID"),
            ("model local environment", setitem("session", "environmentKind", "local"), "CLOUD_SERVED_MODEL_INVALID"),
            ("environment kind", setitem("environment", "environmentKind", "bridge"), "CLOUD_ENVIRONMENT_INVALID"),
            ("environment other session", setitem("environment", "sessionId", "session_014ssXXWA8Muu1wDgc3uyMPS"),
             "CLOUD_ENVIRONMENT_FORMAT_UNMAPPED"),
            ("environment unknown format", setitem("environment", "remoteExit", 0), "CLOUD_ENVIRONMENT_FORMAT_UNMAPPED"),
            ("message before creation", setitem("message", "at", "2026-10-22T04:59:00+00:00"), "CLOUD_RECEIPT_ORDER"),
            ("binding before readback", setitem("binding", "at", "2026-10-22T05:02:10+00:00"), "CLOUD_RECEIPT_ORDER"),
            ("naive timestamp", setitem("session", "at", "2026-10-22T05:02:00"), "CLOUD_RECEIPT_TIME_INVALID"),
            ("binding schema", setitem("binding", "schema", "v0"), "CLOUD_BINDING_SCHEMA"),
            ("binding extra", setitem("binding", "workerIdleMeansDone", True), "CLOUD_BINDING_SCHEMA"),
            ("binding session", setitem("binding", "sessionId", "session_014ssXXWA8Muu1wDgc3uyMPS"),
             "CLOUD_BINDING_MISMATCH"),
            ("binding round", setitem("binding", "round", "OTHER"), "CLOUD_BINDING_MISMATCH"),
            ("binding target", setitem("binding", "target", "9" * 40), "CLOUD_BINDING_MISMATCH"),
            ("binding tree", setitem("binding", "tree", "9" * 40), "CLOUD_BINDING_MISMATCH"),
            ("binding plan", setitem("binding", "planDigest", "9" * 64), "CLOUD_BINDING_MISMATCH"),
            ("binding base equals target", setitem("binding", "base", "1" * 40), "CLOUD_BINDING_MISMATCH"),
            ("delivered blob is not the raw report", setitem("binding", "reportBlob", "0" * 40),
             "CLOUD_BINDING_MISMATCH"),
            ("branch not the session's", setitem("binding", "reportBranch", "main"), "CLOUD_BINDING_MISMATCH"),
            ("report swapped to codex", lambda d, p: d["binding"].__setitem__("report", p["codex"]["report"]),
             "CLOUD_BINDING_MISMATCH"),
            ("unsafe report path", setitem("binding", "reportPath", "../x"), "UNSAFE_RELATIVE_PATH"),
            ("author self review", setitem("binding", "authorSessions", [CloudReviewEvidenceTests.SESSION]),
             "CLOUD_AUTHOR_SELF_REVIEW"),
            ("no author list", setitem("binding", "authorSessions", []), "CLOUD_AUTHOR_SELF_REVIEW"),
            ("launch exit", setitem("launch", "exit", 1), "CLOUD_LAUNCH_SCHEMA"),
            ("launch round", setitem("launch", "round", "OTHER"), "CLOUD_LAUNCH_SCHEMA"),
            ("launch extra", setitem("launch", "remoteJobExit", 0), "CLOUD_LAUNCH_SCHEMA"),
            ("unknown cloud schema", setitem("launch", "schema", "friday-native-cloud-review-launch/v2"),
             "REVIEW_LAUNCHER_INVALID"),
            ("cloud keys without discriminator", setitem("launch", "schema", KeyError), "REVIEW_LAUNCHER_INVALID"),
        ]
        for label, mutate, code in cases:
            with self.subTest(label):
                self.memory.clear(); reviews, digest = self.reviews(mutate)
                with self.assertRaisesRegex(operator.Refused, "^" + code + "$"):
                    self.verify(reviews, digest)

    def test_cloud_refs_index_must_be_complete_and_distinct(self):
        for label, change in (("missing binding", lambda c: c.pop("reviewBindingRef")),
                              ("duplicated receipt", lambda c: c.__setitem__("messageRef", c["creationRef"]))):
            with self.subTest(label):
                self.memory.clear(); reviews, digest = self.reviews()
                ref = reviews["launcherRefs"][1]; body = json.loads(self.memory[ref["path"]])
                change(body["cloudRefs"]); raw = json.dumps(body, sort_keys=True).encode()
                self.memory[ref["path"]] = raw; ref.update(bytes=len(raw), sha256=_sha(raw))
                aggregate = json.loads(self.memory[reviews["aggregateRef"]["path"]])
                aggregate["reviews"][1]["launcher"] = ref
                araw = json.dumps(aggregate, sort_keys=True).encode()
                self.memory[reviews["aggregateRef"]["path"]] = araw
                reviews["aggregateRef"].update(bytes=len(araw), sha256=_sha(araw))
                with self.assertRaisesRegex(operator.Refused, "^CLOUD_REFS_SCHEMA$"):
                    self.verify(reviews, digest)

    def test_cloud_branch_is_claude_only(self):
        self.memory.clear(); reviews, digest = self.reviews()
        ref = reviews["launcherRefs"][0]; body = json.loads(self.memory[ref["path"]])
        body["schema"] = trust.CLOUD_LAUNCH_SCHEMA; raw = json.dumps(body, sort_keys=True).encode()
        self.memory[ref["path"]] = raw; ref.update(bytes=len(raw), sha256=_sha(raw))
        aggregate = json.loads(self.memory[reviews["aggregateRef"]["path"]]); aggregate["reviews"][0]["launcher"] = ref
        araw = json.dumps(aggregate, sort_keys=True).encode()
        self.memory[reviews["aggregateRef"]["path"]] = araw; reviews["aggregateRef"].update(bytes=len(araw), sha256=_sha(araw))
        with self.assertRaisesRegex(operator.Refused, "^REVIEW_LAUNCHER_INVALID$"):
            self.verify(reviews, digest)

    def test_actual_source_only_review_specimens_are_rejected_as_release_proof(self):
        raw = {}
        for name, digest in SPECIMEN_SHA256.items():
            raw[name] = (SPECIMENS / name).read_bytes()
            self.assertEqual(_sha(raw[name]), digest, name)                    # byte-exact root evidence
        brief = raw["claude-independent-review-work-order.md"].decode("utf-8")
        actual = {"creation": raw["claude-independent-review-created.json"],
                  "session": raw["claude-independent-review-model-readback.json"],
                  "environment": raw["claude-independent-review-progress.json"],
                  "message": raw["native-acceptance-sequencing-dispatch.json"]}
        created = json.loads(actual["creation"])
        def real_argv(docs, _pairs):
            docs["argv"] = ["claude", "--model", "opus", "--cloud", brief]       # claude-independent-review-tty.py
            docs["binding"]["sessionId"] = created["sessionId"]
        # Every real receipt individually normalises; the actual brief was a
        # SOURCE-ONLY review that never named this release subject or plan.
        reviews, digest = self.reviews(real_argv, raw_docs=actual)
        self.assertEqual(_sha(brief), created["briefSha256"])
        with self.assertRaisesRegex(operator.Refused, "^CLOUD_BRIEF_SUBJECT_UNBOUND$"):
            self.verify(reviews, digest)
        # Each actual receipt format individually maps to its normaliser ...
        session = created["sessionId"]
        model = json.loads(actual["session"]); message = json.loads(actual["message"])
        self.assertEqual(set(created), trust._CREATION_KEYS); self.assertEqual(set(model), trust._MODEL_KEYS)
        self.assertEqual(set(message), trust._MESSAGE_KEYS)
        self.assertEqual((model["sessionId"], message["nativeResponse"]["session_id"]), (session, session))
        self.assertIsNotNone(trust._SERVED_CLAUDE.fullmatch(model["lastServedModel"]))
        trust._environment(json.loads(actual["environment"]), session, contracts)
        running = json.loads(raw["claude-cloud-running.json"])                  # status-route projection
        trust._environment(running, running["cliId"], contracts)
        # ... but the status-route readback is the AUTHOR implementer session,
        # never evidence for the created reviewer session.
        with self.assertRaisesRegex(operator.Refused, "^CLOUD_ENVIRONMENT_INVALID$"):
            trust._environment(running, session, contracts)
        self.assertNotIn("planDigest", brief); self.assertNotIn("operator-release", brief)


# Real GitHub API title of the unnamed M1 `run: >-` step (job 119848942179, CI5) and the
# job's complete API step list, as literals -- never generated by the parser under test.
REAL_FAST_FOLDED_TITLE = ("Run python3 -m unittest test_backtest_biaotai_q34 test_biaotai_issued_shares_mutation "
                          "test_biaotai_official_fetcher_transport test_biaotai_flow_cache "
                          "test_biaotai_policy_ledger test_fetch_us_market test_pre_spike_chip_study "
                          "test_public_release_context test_q2_provenance_parity test_scan_biaotai_quadrants "
                          "test_scan_biaotai_returns")
REAL_FAST_API_STEPS = [
    "Set up job", "Run actions/checkout@v4", "Run actions/setup-node@v4", "Run actions/setup-python@v5",
    "Read effective native P3 runner budget", "Run npm ci --ignore-scripts --no-audit --no-fund",
    "Install Chromium for the real browser regressions", "Run npm run -s test:ci", "Isolated Podcast runtime",
    "Browser regressions", "Historical phone sandbox upgrade safety", "EP65 exporter and importer contracts",
    REAL_FAST_FOLDED_TITLE, "P3 CI admission guards", "Actual checkout and complete source tree",
    "Post Run actions/setup-python@v5", "Post Run actions/setup-node@v4", "Post Run actions/checkout@v4",
    "Complete job"]
# The original M1 fragment, byte-for-byte, followed by the next original step.
M1_FOLDED_FRAGMENT = (
    "      - run: >-\n"
    "          python3 -m unittest\n"
    "          test_backtest_biaotai_q34 test_biaotai_issued_shares_mutation\n"
    "          test_biaotai_official_fetcher_transport test_biaotai_flow_cache test_biaotai_policy_ledger\n"
    "          test_fetch_us_market test_pre_spike_chip_study\n"
    "          test_public_release_context test_q2_provenance_parity\n"
    "          test_scan_biaotai_quadrants test_scan_biaotai_returns\n"
    "        working-directory: podcast/tests\n"
    "      - name: P3 CI admission guards\n"
    "        run: python3 -m unittest discover -s scripts/ci -p 'test_*.py'\n")


class FoldedRunStepNameTests(unittest.TestCase):
    """The fixed dialect's unnamed `run: >-` step; exact names only, unsupported shapes refuse."""

    @staticmethod
    def names(steps):
        raw = ("jobs:\n  demo:\n    steps:\n" + steps).encode()
        return [name for name, _ in trust._workflow_jobs(raw, contracts)["demo"]["steps"]]

    def test_original_m1_fragment_folds_to_real_api_title(self):
        self.assertIn(M1_FOLDED_FRAGMENT.encode(),
                      (HERE.parent.parent / ".github/workflows/podcast-ci.yml").read_bytes())
        self.assertEqual(self.names(M1_FOLDED_FRAGMENT), [REAL_FAST_FOLDED_TITLE, "P3 CI admission guards"])

    def test_real_workflow_fast_steps_equal_real_api_steps(self):
        raw = (HERE.parent.parent / ".github/workflows/podcast-ci.yml").read_bytes()
        names = [name for name, _ in trust._workflow_jobs(raw, contracts)["fast"]["steps"]]
        self.assertEqual(names, [n for n in REAL_FAST_API_STEPS
                                 if n not in ("Set up job", "Complete job") and not n.startswith("Post ")])

    def test_folding_keeps_line_content_and_inner_spaces(self):
        self.assertEqual(self.names("      - run: >-\n          echo  a\n          b  #c\n\n"),
                         ["Run echo  a b  #c"])

    def test_unsupported_folded_shapes_refuse(self):
        cases = {
            "more indented line": "      - run: >-\n          a\n            b\n",
            "shallower continuation": "      - run: >-\n          a\n         b\n",
            "inner blank line": "      - run: >-\n          a\n\n          b\n",
            "leading blank line": "      - run: >-\n\n          a\n",
            "tab led content": "      - run: >-\n          a\n          \tb\n",
            "inner tab first content line": "      - run: >-\n          a\tb\n          c\n",
            "inner tab continuation line": "      - run: >-\n          a\n          b\tc\n",
            "trailing space": "      - run: >-\n          a \n          b\n",
            "empty block": "      - run: >-\n        working-directory: x\n",
            "keep folded": "      - run: >\n          a\n",
            "keep chomping": "      - run: >+\n          a\n",
            "strip literal": "      - run: |-\n          a\n",
            "indent indicator": "      - run: >2-\n          a\n",
            "header comment": "      - run: >- # note\n          a\n",
        }
        for label, steps in cases.items():
            with self.subTest(label=label), self.assertRaisesRegex(
                    operator.Refused, "^CI_WORKFLOW_(?:FOLDED|STEP)_DIALECT$"):
                self.names(steps)


if __name__ == "__main__":
    unittest.main(verbosity=2)
