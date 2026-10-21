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
        operator_workflow = (HERE.parent.parent / ".github/workflows/friday-operator-ci.yml").read_text()
        commands = ["python3 -I -B scripts/friday-operator/run-checks.py"] + [
            "python3 -I -B scripts/friday-operator/test_native_" + n + ".py"
            for n in ("trust", "capture", "transaction", "adapter", "systemd")]
        operator_workflow = operator_workflow.replace(
            "run: python3 -I -B scripts/friday-operator/run-checks.py",
            "run: |\n" + "\n".join("          " + c for c in commands))
        operator_workflow = operator_workflow.encode()
        guard_raw = b"SYNTHETIC bytes represented by the independently pinned real digest"
        self.rows = [self.row(".github/workflows/podcast-ci.yml", podcast),
                     self.row(".github/workflows/friday-operator-ci.yml", operator_workflow),
                     self.row(trust.SKIP_GUARD_ROW[0], guard_raw, trust.SKIP_GUARD_ROW[1])]
        self.source = {"head": self.head, "tree": self.tree, "rows": self.rows}
        self.workflows = [podcast, operator_workflow]

    def tearDown(self):
        trust._read_ref = self.old_read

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
                        for n in ("trust", "capture", "transaction", "adapter", "systemd")]}
        for number, name in enumerate(("fast", "friday-cards", "bug45", "friday-operator"), 101):
            step_names = [x[0] for x in parsed[name]["steps"]]
            steps = [{"name": "Set up job", "status": "completed", "conclusion": "success"}]
            steps += [{"name": n, "status": "completed", "conclusion": "success"} for n in step_names]
            steps += [{"name": "Complete job", "status": "completed", "conclusion": "success"}]
            job = {"id": number, "run_id": run_ids[name], "run_attempt": 1, "head_sha": self.head,
                   "name": name, "status": "completed", "conclusion": "success",
                   "runner_name": "jcv-ci-1-p3", "runner_id": 7, "steps": steps}
            jobs.append(job)
            checkouts.append({"job_id": number, "run_id": run_ids[name], "attempt": 1,
                              "head": self.head, "tree": self.tree})
            trees.append({"job_id": number, "run_id": run_ids[name], "attempt": 1,
                          "head": self.head, "tree": self.tree, "rows": self.rows})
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

    def _mutate_json(self, ref, key, value):
        doc = json.loads(self.memory[ref["path"]]); doc[key] = value
        self.memory[ref["path"]] = json.dumps(doc, sort_keys=True).encode()

    def _drop_job_step(self, ref):
        doc = json.loads(self.memory[ref["path"]]); doc["steps"].pop(2)
        self.memory[ref["path"]] = json.dumps(doc, sort_keys=True).encode()

    def _append_log(self, ref, text):
        self.memory[ref["path"]] += text.encode()

    def test_workflow_step_conditional_and_unknown_shell_refuse(self):
        raw = self.workflows[1]
        changed_cases = {"conditional": raw.replace(b"      - name: Pinned source",
                                    b"      - if: false\n        name: Pinned source"),
                         "shell": raw.replace(b"        run: |",
                                              b"        shell: python\n        run: |")}
        for label, changed in changed_cases.items():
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


if __name__ == "__main__":
    unittest.main(verbosity=2)
