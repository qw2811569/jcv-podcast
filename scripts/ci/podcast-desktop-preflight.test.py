#!/usr/bin/env python3
"""Focused synthetic and static contracts for podcast-desktop-preflight.py."""

from __future__ import annotations

import base64
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

REPO = Path(__file__).resolve().parents[2]
SOURCE = REPO / "scripts/ci/podcast-desktop-preflight.py"
SPEC = importlib.util.spec_from_file_location("podcast_desktop_preflight", SOURCE)
assert SPEC and SPEC.loader
SUP = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SUP)


def py(code: str) -> list[str]:
    return [sys.executable, "-I", "-B", "-c", code]


def reconstruct(record: dict) -> bytes:
    data = bytearray()
    for chunk in record["chunks"]:
        if chunk["offset"] != len(data):
            raise AssertionError({"actual_offset": chunk["offset"], "expected_offset": len(data)})
        decoded = base64.b64decode(chunk["base64"], validate=True)
        if len(decoded) != chunk["bytes"]:
            raise AssertionError({"declared": chunk["bytes"], "actual": len(decoded)})
        data.extend(decoded)
    if len(data) != record["bytes"] or hashlib.sha256(data).hexdigest() != record["sha256"]:
        raise AssertionError({"bytes": len(data), "record": record})
    return bytes(data)


class TempCase(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = Path(tempfile.mkdtemp(prefix="desktop-preflight-focused-"))

    def tearDown(self) -> None:
        shutil.rmtree(self.temp, ignore_errors=True)

    def run_sup(self, specs, deadline=5, **kwargs):
        output = self.temp / f"run-{time.monotonic_ns()}"
        capture = io.StringIO()
        with contextlib.redirect_stdout(capture):
            status, receipt = SUP.run_supervisor(REPO, output, deadline, specs, **kwargs)
        return status, receipt, capture.getvalue()


class SupervisorContracts(TempCase):
    def test_three_child_barrier_overlap_isolation_and_binary_roundtrip(self) -> None:
        barrier = self.temp / "barrier"
        barrier.mkdir()
        code = r'''import os,pathlib,sys,time
p=pathlib.Path(sys.argv[1]); n=sys.argv[2]
(p/n).write_text('ready')
end=time.monotonic()+3
while len(list(p.iterdir())) < 3 and time.monotonic() < end: time.sleep(.01)
pathlib.Path(os.environ['TMPDIR'],'owned').write_text(n)
pathlib.Path(os.environ['JCV_PREFLIGHT_OUTPUT'],'owned').write_text(n)
sys.stdout.buffer.write((b'\x00\xff' + n.encode()) * 13000)
sys.stderr.buffer.write(b'' if n == 'two' else b'err\x00'+n.encode())
'''
        specs = [{"name": name, "argv": py(code) + [str(barrier), name]} for name in ("one", "two", "three")]
        status, receipt, log = self.run_sup(specs)
        self.assertEqual(status, 0, {"receipt": receipt, "log": log[-2000:]})
        self.assertTrue(receipt["overlap_proven"], receipt["snapshots"])
        self.assertEqual({Path(g["tmp"]).parent for g in receipt["groups"]}.__len__(), 3)
        for group in receipt["groups"]:
            out, err = reconstruct(group["stdout"]), reconstruct(group["stderr"])
            self.assertEqual(hashlib.sha256(out).hexdigest(), group["stdout"]["sha256"])
            self.assertEqual(len(err), group["stderr"]["bytes"])
        empty = next(g for g in receipt["groups"] if g["name"] == "two")["stderr"]
        self.assertEqual(empty["bytes"], 0, empty)
        self.assertEqual(empty["chunks"], [], empty)
        self.assertIn("JCV_RAW_CHUNK", log)

    def test_primary_exit_seven_preserved_and_all_raw_collected(self) -> None:
        specs = [
            {"name": "bad", "argv": py("import sys,time;print('bad');time.sleep(.15);sys.exit(7)")},
            {"name": "ok1", "argv": py("import time;print('ok1');time.sleep(.2)")},
            {"name": "ok2", "argv": py("import time;print('ok2');time.sleep(.2)")},
        ]
        status, receipt, _ = self.run_sup(specs)
        self.assertEqual(status, 7, receipt)
        self.assertEqual(receipt["primary_failure"], {"kind": "group", "name": "bad", "exit": 7})
        self.assertEqual({g["name"]: g["exit"] for g in receipt["groups"]}, {"bad": 7, "ok1": 0, "ok2": 0})
        self.assertTrue(all("sha256" in g[s] for g in receipt["groups"] for s in ("stdout", "stderr")))

    def test_early_spawn_failure_cleans_started_group(self) -> None:
        specs = [
            {"name": "started", "argv": py("import time;time.sleep(30)")},
            {"name": "missing", "argv": [str(self.temp / "not-an-executable")]},
            {"name": "never", "argv": py("raise SystemExit(0)")},
        ]
        status, receipt, _ = self.run_sup(specs, require_overlap=False)
        self.assertNotEqual(status, 0, receipt)
        self.assertEqual(receipt["primary_failure"]["kind"], "spawn", receipt)
        self.assertEqual(len(receipt["groups"]), 1, receipt)
        self.assertEqual(SUP.group_members(receipt["groups"][0]["pgid"]), [], receipt)

    def test_timeout_kills_ignoring_child_and_grandchild_but_not_foreign_group(self) -> None:
        foreign = subprocess.Popen(py("import time;time.sleep(30)"), start_new_session=True)
        code = r'''import os,signal,subprocess,sys,time
signal.signal(signal.SIGTERM, signal.SIG_IGN)
subprocess.Popen([sys.executable,'-I','-B','-c','import signal,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);time.sleep(30)'])
print('ready', flush=True)
time.sleep(30)
'''
        try:
            specs = [{"name": "tree", "argv": py(code)}]
            status, receipt, _ = self.run_sup(specs, deadline=.15, term_grace_seconds=.08, require_overlap=False)
            self.assertEqual(status, 124, receipt)
            self.assertTrue(receipt["timed_out"], receipt)
            self.assertEqual(SUP.group_members(receipt["groups"][0]["pgid"]), [], receipt)
            self.assertIsNone(foreign.poll(), {"foreign_returncode": foreign.returncode, "receipt": receipt})
        finally:
            if foreign.poll() is None:
                os.killpg(foreign.pid, signal.SIGKILL)
            foreign.wait()

    def test_successful_direct_child_cannot_leave_daemonized_descendant(self) -> None:
        code = r'''import subprocess,sys
subprocess.Popen([sys.executable,'-I','-B','-c','import signal,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);time.sleep(30)'])
'''
        status, receipt, _ = self.run_sup([{"name": "daemon", "argv": py(code)}], require_overlap=False, term_grace_seconds=.08)
        self.assertEqual(status, 0, receipt)
        self.assertEqual(SUP.group_members(receipt["groups"][0]["pgid"]), [], receipt)
        self.assertTrue(any(item.get("reason") == "post_direct_wait" for item in receipt["cleanup"]), receipt)

    def test_term_and_int_preserve_signal_exit_and_reap(self) -> None:
        driver = r'''import importlib.util,pathlib,sys
source,repo,out,sig=sys.argv[1:]
spec=importlib.util.spec_from_file_location('s',source);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
code='import os,signal,time;os.kill(os.getppid(),int(%s));time.sleep(30)' % sig
status,_=m.run_supervisor(pathlib.Path(repo),pathlib.Path(out),5,[{'name':'sender','argv':[sys.executable,'-I','-B','-c',code]}],require_overlap=False,term_grace_seconds=.05)
raise SystemExit(status)
'''
        for sig in (signal.SIGTERM, signal.SIGINT):
            with self.subTest(signal=sig):
                out = self.temp / f"signal-{sig}"
                child = subprocess.run(py(driver) + [str(SOURCE), str(REPO), str(out), str(sig)], capture_output=True)
                self.assertEqual(child.returncode, 128 + sig, {"stdout": child.stdout, "stderr": child.stderr})
                receipt = json.loads((out / "receipt.json").read_text())
                self.assertEqual(receipt["requested_signal"], signal.Signals(sig).name, receipt)
                self.assertEqual(SUP.group_members(receipt["groups"][0]["pgid"]), [], receipt)

    def test_incomplete_evidence_and_cleanup_never_raise_green(self) -> None:
        valid_raw = {"bytes": 0, "sha256": hashlib.sha256(b"").hexdigest(), "chunks": []}
        groups = [{"name": "a", "exit": None, "stdout": valid_raw}, {"name": "zombie", "exit": 0, "stdout": valid_raw, "stderr": valid_raw}]
        failures = SUP.integrity_failures(groups, 3, False, [{"kind": "residual_processes", "name": "a"}])
        kinds = {failure["kind"] for failure in failures}
        self.assertTrue({"residual_processes", "not_all_groups_spawned", "overlap_not_proven", "missing_exit", "missing_raw"} <= kinds, failures)


class StaticContracts(unittest.TestCase):
    def test_python_compiles_without_pyc(self) -> None:
        compile(SOURCE.read_bytes(), str(SOURCE), "exec")
        compile(Path(__file__).read_bytes(), __file__, "exec")
        self.assertFalse(any((REPO / "scripts/ci").glob("__pycache__/podcast-desktop-preflight*")))

    def test_fixed_groups_and_cli_are_closed(self) -> None:
        expected = {"calendar": 3, "desktop": 5, "receipts": 4}
        self.assertEqual({name: len(files) for name, files in SUP.GROUPS.items()}, expected)
        flattened = [path for files in SUP.GROUPS.values() for path in files]
        self.assertEqual(len(flattened), 12)
        self.assertTrue(all((REPO / path).is_file() for path in flattened), flattened)
        text = SOURCE.read_text()
        self.assertNotIn("shell=True", text)
        self.assertNotIn("kill(0", text)
        self.assertNotIn("waitpid(-1", text)

    def test_workflow_single_native_job_and_exact_commands(self) -> None:
        workflow = (REPO / ".github/workflows/podcast-desktop-preflight-native.yml").read_text()
        self.assertEqual(workflow.count("runs-on:"), 1, workflow)
        self.assertIn("runs-on: [self-hosted, jcv-ci-1, jcv-podcast]", workflow)
        self.assertIn("timeout-minutes: 40", workflow)
        self.assertEqual(workflow.count("npm ci --ignore-scripts --no-audit --no-fund"), 1)
        self.assertIn("python3 -I -B scripts/ci/podcast-desktop-preflight.test.py", workflow)
        self.assertIn("--deadline-seconds 900", workflow)
        self.assertNotIn("matrix:", workflow)
        self.assertNotIn("continue-on-error", workflow)
        self.assertNotIn("needs:", workflow)

    def test_retired_hosted_and_protected_pins(self) -> None:
        def digest(relative): return hashlib.sha256((REPO / relative).read_bytes()).hexdigest()
        hosted = REPO / ".github/workflows/podcast-desktop-preflight.yml"
        self.assertEqual(hosted.stat().st_size, 2472)
        self.assertEqual(digest(".github/workflows/podcast-desktop-preflight.yml"), "7924ac3fcb666b275bceeef3d39bbc963d165063e5f17f6fb3cfa452b1be72f7")
        self.assertEqual(hosted.read_text().split("concurrency:", 1)[0], "name: podcast-desktop-preflight\n\n'on':\n  workflow_dispatch:\n\n")
        pins = {
            ".github/workflows/podcast-ci.yml": "fec9b0be246b8808be94f8a9ba7f917e09f3fa2f1a9735a205027bf41aa9cda5",
            ".github/workflows/friday-operator-ci.yml": "311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94",
            "scripts/ci/p3-wake.py": "a7add3d632396e9edfa25eae0f5a1e6288c15201f2afc55a7b3b5f564b681101",
            "scripts/ci/p3-guest.py": "6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb",
            "scripts/ci/jcv-p3-ci-runner.service": "f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e",
            "scripts/ci/p3-runner-readback.py": "ce88ce65fec74cffc2364ae0cc4590bc1b9a7184cc958b3303acb859ee153679",
            "podcast/tools/friday-ci-contract.test.mjs": "471df5f447347c482c9593e09490d22e754065640e0cae63bff360b84a274c65",
        }
        self.assertEqual({path: digest(path) for path in pins}, pins)

    def test_product_diff_allowlist(self) -> None:
        base = "14a933e76e84c4115870e50f22d35fdccfac7fb5"
        tracked = subprocess.run(["git", "diff", "--name-only", base, "--"], cwd=REPO, text=True, capture_output=True, check=True).stdout.splitlines()
        status = subprocess.run(["git", "status", "--porcelain", "--untracked-files=all"], cwd=REPO, text=True, capture_output=True, check=True).stdout.splitlines()
        untracked = [line[3:] for line in status if line.startswith("?? ")]
        changed = set(tracked + untracked)
        changed = {path for path in changed if not path.startswith("podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-parallel/")}
        allowed = {
            ".github/workflows/podcast-desktop-preflight-native.yml",
            ".github/workflows/podcast-desktop-preflight.yml",
            "scripts/ci/podcast-desktop-preflight.py",
            "scripts/ci/podcast-desktop-preflight.test.py",
            "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/ci-native-parallel.md",
        }
        self.assertEqual(changed, allowed, changed)


if __name__ == "__main__":
    unittest.main(verbosity=2)
