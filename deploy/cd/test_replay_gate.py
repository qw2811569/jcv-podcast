#!/usr/bin/env python3
"""Offline unit tests for deploy/cd/replay_gate.py (JP-104)."""
from __future__ import annotations

import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

REPO_ROOT = Path(__file__).resolve().parents[2]
os.environ.setdefault("PODCAST_PYTHON_BIN", sys.executable)
REPLAY_GATE_PY = REPO_ROOT / "deploy" / "cd" / "replay_gate.py"

spec = importlib.util.spec_from_file_location("replay_gate", REPLAY_GATE_PY)
replay_gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(replay_gate)

INPUTS_SHA = "1" * 64
OTHER_INPUTS_SHA = "9" * 64
H0 = "a" * 64
H1 = "b" * 64
H2 = "c" * 64
HX = "d" * 64


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _git(cwd: Path, *args: str) -> str:
    proc = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed: {proc.stderr}")
    return proc.stdout.strip()


def _make_receipt(
    target: str,
    prev_sha: str,
    sha: str,
    *,
    inputs_sha: str = INPUTS_SHA,
    diffs: list[dict] | None = None,
    result: str = "pass",
    compared_ep82: int = 2,
    expect_ok: bool = True,
) -> dict:
    return {
        "schema": "jcv.podcast-replay/v1",
        "target": target,
        "release_sha": sha,
        "baseline_sha": prev_sha,
        "inputs_sha256": inputs_sha,
        "episodes": ["EP82", "EP83", "EP84"],
        "expected_outputs": {"EP82": 2, "EP83": 2, "EP84": 2},
        "compared": {"EP82": compared_ep82, "EP83": 2, "EP84": 2},
        "differences": diffs if diffs is not None else [],
        "expectations": [
            {"episode": "EP82", "name": "ok-82", "ok": expect_ok},
            {"episode": "EP83", "name": "ok-83", "ok": True},
            {"episode": "EP84", "name": "ok-84", "ok": True},
        ],
        "result": result,
        "finished_at": "2026-12-31T04:00:00+08:00",
    }


def _write_fake_replay(script_path: Path, calls_file: Path, mode_file: Path, args_file: Path) -> None:
    script_path.write_text(
        f"""#!/usr/bin/env python3
import argparse, json, sys, time
from pathlib import Path

calls_p = Path({str(calls_file)!r})
n = int(calls_p.read_text()) if calls_p.exists() else 0
calls_p.write_text(str(n + 1))

p = argparse.ArgumentParser()
p.add_argument("target")
p.add_argument("--release", required=True)
p.add_argument("--baseline", required=True)
p.add_argument("--repo", required=True)
p.add_argument("--reasons", required=True)
args = p.parse_args()

reasons_path = Path(args.reasons)
if not reasons_path.is_file():
    sys.stderr.write("missing reasons file\\n")
    sys.exit(2)
reasons = json.loads(reasons_path.read_text(encoding="utf-8"))
Path({str(args_file)!r}).write_text(json.dumps({{"argv": sys.argv[1:], "reasons": reasons}}, ensure_ascii=False))

cfg = json.loads(Path({str(mode_file)!r}).read_text())
mode = cfg["mode"]
if cfg.get("stderr"):
    sys.stderr.write(cfg["stderr"])
    sys.stderr.flush()
if mode == "crash":
    if not cfg.get("stderr"):
        sys.stderr.write("boom\\n")
    sys.exit(2)
if mode == "timeout":
    import subprocess as sp
    child = sp.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
    if cfg.get("child_pid_file"):
        Path(cfg["child_pid_file"]).write_text(str(child.pid))
    time.sleep(5)
    sys.exit(0)
if mode == "signal":
    import os, signal
    os.kill(os.getpid(), signal.SIGKILL)
if mode == "busy":
    sys.exit(75)
if mode == "no_receipt":
    sys.exit(int(cfg.get("rc", 0)))
if mode == "bad_receipt_json":
    out_dir = Path(cfg["receipts_dir"]) / args.target
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"{{args.release}}.json").write_text("{{not-json", encoding="utf-8")
    sys.exit(int(cfg.get("rc", 0)))

out_dir = Path(cfg["receipts_dir"]) / args.target
out_dir.mkdir(parents=True, exist_ok=True)
receipt = dict(cfg["receipt"])
receipt["target"] = args.target
receipt["release_sha"] = args.release
receipt["baseline_sha"] = args.baseline
updated_diffs = []
for d in receipt.get("differences", []):
    why = next((r["reason"] for r in reasons if r["episode"] == d["episode"] and r["file"] == d["file"]
                and r["old_sha256"] == d["old_sha256"] and r["new_sha256"] == d["new_sha256"] and r["reason"].strip()), None)
    updated_diffs.append({{**d, "reason": why}})
receipt["differences"] = updated_diffs
if mode == "ok":
    good = (
        all(receipt["compared"].get(e, 0) >= receipt["expected_outputs"].get(e, 1) for e in receipt["episodes"])
        and all(d["reason"] for d in updated_diffs)
        and all(x.get("ok") is True for x in receipt["expectations"])
    )
    receipt["result"] = "pass" if good else "fail"
(out_dir / (args.release + ".json")).write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\\n")
if cfg.get("swap_inputs_sha"):
    (Path(cfg["receipts_dir"]) / "inputs.sha256").write_text(cfg["swap_inputs_sha"] + "  swapped\\n")
sys.exit(0 if receipt.get("result") == "pass" else 1)
""",
        encoding="utf-8",
    )
    script_path.chmod(0o755)


class ReplayGateTest(unittest.TestCase):
    def _setup_env(self, base: Path) -> dict:
        repo = base / "repo"
        repo.mkdir(parents=True)
        _git(repo, "init", "-b", "main")
        _git(repo, "config", "user.email", "test@example.invalid")
        _git(repo, "config", "user.name", "Test")
        (repo / "deploy" / "cd").mkdir(parents=True)
        manifest = {"schema": "podcast-vm-runtime/v1", "files": [{"path": "a.py", "sha256": H0}]}
        (repo / "deploy" / "vm-runtime-manifest.json").write_text(json.dumps(manifest) + "\n", encoding="utf-8")
        (repo / "a.py").write_text("v1\n", encoding="utf-8")
        _git(repo, "add", "-A")
        _git(repo, "commit", "-m", "A")
        sha_a = _git(repo, "rev-parse", "HEAD")

        rt = base / "rt"
        rt.mkdir()
        receipts = base / "receipts"
        receipts.mkdir()
        (receipts / "inputs.sha256").write_text(f"{INPUTS_SHA}  fixtures\n", encoding="utf-8")
        state = base / "state"
        state.mkdir()
        work_dir = base / "replay-work"
        work_dir.mkdir()
        calls = base / "calls.txt"
        mode = base / "mode.json"
        args_file = base / "args.json"
        script = base / "replay.py"
        _write_fake_replay(script, calls, mode, args_file)
        return {
            "repo": repo, "sha_a": sha_a, "rt": rt, "receipts": receipts,
            "state": state, "work_dir": work_dir, "calls": calls, "mode": mode, "args_file": args_file, "script": script,
        }

    def _commit_manifest_and_result(
        self, repo: Path, tag: str, file_hash: str, diffs: list[dict], *, fixture_set: str = INPUTS_SHA,
    ) -> str:
        (repo / "a.py").write_text(f"{tag}\n", encoding="utf-8")
        manifest = {"schema": "podcast-vm-runtime/v1", "files": [{"path": "a.py", "sha256": file_hash}]}
        m_bytes = (json.dumps(manifest, indent=2) + "\n").encode("utf-8")
        (repo / "deploy" / "vm-runtime-manifest.json").write_bytes(m_bytes)
        res_doc = {
            "schema": "jcv.podcast-replay-result/v1",
            "vm_runtime_manifest_sha256": _sha256_bytes(m_bytes),
            "fixture_set": fixture_set,
            "differences": diffs,
        }
        (repo / "deploy" / "cd" / "replay-result.json").write_text(json.dumps(res_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        _git(repo, "add", "-A")
        _git(repo, "commit", "-m", f"commit {tag}")
        return _git(repo, "rev-parse", "HEAD")

    def _run_cli(self, env: dict, prev_sha: str, sha: str, *, timeout: str = "10") -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [
                sys.executable, "-I", "-B", str(REPLAY_GATE_PY), "gate",
                f"--prev-sha={prev_sha}", "--sha", sha,
                "--source-dir", str(env["repo"]),
                "--runtime-root", str(env["rt"]),
                "--repo-dir", str(env["repo"]),
                "--replay-script", str(env["script"]),
                "--replay-work-dir", str(env["work_dir"]),
                "--receipts-dir", str(env["receipts"]),
                "--state-dir", str(env["state"]),
                "--timeout-sec", timeout,
            ],
            capture_output=True, text=True, check=False,
        )

    def _calls(self, env: dict) -> int:
        return int(env["calls"].read_text()) if env["calls"].exists() else 0

    def test_existing_valid_receipt_skips_replay(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            r_dir = env["receipts"] / "formal-root"
            r_dir.mkdir(parents=True)
            (r_dir / f"{sha_b}.json").write_text(json.dumps(_make_receipt("formal-root", env["sha_a"], sha_b)), encoding="utf-8")
            proc = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual(self._calls(env), 0)

    def test_zero_diffs_passes_and_runs_once(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            env["mode"].write_text(json.dumps({"mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": _make_receipt("formal-root", env["sha_a"], sha_b)}))
            proc = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual(self._calls(env), 1)

    def test_matching_pr_reason_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            diff_ok = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "欄位新增"}
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [diff_ok])
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[{**diff_ok, "reason": None}], result="fail"),
            }))
            proc = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual(self._calls(env), 1)
            invoked = json.loads(env["args_file"].read_text(encoding="utf-8"))
            for flag in ("--baseline", "--release", "--repo", "--reasons"):
                self.assertIn(flag, invoked["argv"])
            self.assertEqual(invoked["reasons"], [diff_ok])
            saved = json.loads((env["receipts"] / "formal-root" / f"{sha_b}.json").read_text(encoding="utf-8"))
            self.assertEqual(saved["result"], "pass")
            self.assertEqual(saved["differences"][0]["reason"], "欄位新增")

    def test_unreasoned_diff_returns_76_caches_no_rerun_then_resolves(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail"),
            }))
            r1 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r1.returncode, 76, r1.stderr)
            self.assertEqual(r1.stdout.strip().splitlines()[-1], "有 1 個檔跟上一版不一樣，還沒寫原因")
            self.assertEqual(self._calls(env), 1)

            r2 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r2.returncode, 76, r2.stderr)
            self.assertEqual(self._calls(env), 1, "second tick must NOT rerun replay.py")

            # Supplement reason externally -> third tick passes WITHOUT rerunning replay.py
            supp = env["state"] / f"reasons-{env['sha_a']}-{sha_b}.json"
            supp.write_text(json.dumps([{**diff_raw, "reason": "補上原因"}]), encoding="utf-8")
            r3 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r3.returncode, 0, r3.stderr)
            self.assertEqual(self._calls(env), 1)
            self.assertFalse((env["state"] / f"pending-{env['sha_a']}-{sha_b}.json").exists())

    def test_reason_fingerprint_mismatch_returns_76(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(
                env["repo"], "B", H1,
                [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": HX, "reason": "舊指紋"}],
            )
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b,
                                         diffs=[{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}], result="fail"),
            }))
            proc = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(proc.returncode, 76, proc.stderr)

    def test_program_errors_and_bad_results_exit_1(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            for case_name, payload in (
                ("crash", {"mode": "crash", "receipts_dir": str(env["receipts"]), "receipt": {}}),
                ("short_compared", {"mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, compared_ep82=1)}),
                ("bad_expectation", {"mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, expect_ok=False)}),
            ):
                with self.subTest(case=case_name):
                    env["mode"].write_text(json.dumps(payload))
                    proc = self._run_cli(env, env["sha_a"], sha_b, timeout="10")
                    self.assertEqual(proc.returncode, 1, f"{case_name}: out={proc.stdout} err={proc.stderr}")
            # Missing replay.py -> still exit 1 (not 75)
            missing_env = {**env, "script": Path(tmp) / "nonexistent-replay.py"}
            proc_miss = self._run_cli(missing_env, env["sha_a"], sha_b, timeout="10")
            self.assertEqual(proc_miss.returncode, 1, f"missing script: out={proc_miss.stdout} err={proc_miss.stderr}")

    def test_unfinished_four_cases_return_75_with_tail_and_kill_grandchild(self) -> None:
        head_mark = "HEAD_SHOULD_BE_CUT_"
        tail_mark = "TAIL_MUST_SHOW"
        long_err = head_mark + ("x" * 340) + tail_mark + "\n"
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            child_pid_file = Path(tmp) / "grandchild.pid"
            unfinished_file = env["state"] / f"unfinished-{env['sha_a']}-{sha_b}.json"
            cases = (
                ("timeout", "超過時限", {"mode": "timeout", "receipts_dir": str(env["receipts"]), "receipt": {}, "child_pid_file": str(child_pid_file), "stderr": long_err}, "1"),
                ("signal", "被訊號砍掉", {"mode": "signal", "receipts_dir": str(env["receipts"]), "receipt": {}, "stderr": long_err}, "10"),
                ("busy", "結束碼 75", {"mode": "busy", "receipts_dir": str(env["receipts"]), "receipt": {}, "stderr": long_err}, "10"),
                ("no_receipt_rc0", "未產出收據", {"mode": "no_receipt", "rc": 0, "receipts_dir": str(env["receipts"]), "receipt": {}, "stderr": long_err}, "10"),
                ("no_receipt_rc1", "未產出收據", {"mode": "no_receipt", "rc": 1, "receipts_dir": str(env["receipts"]), "receipt": {}, "stderr": long_err}, "10"),
            )
            for case_name, kind_label, payload, timeout in cases:
                with self.subTest(case=case_name):
                    unfinished_file.unlink(missing_ok=True)
                    env["mode"].write_text(json.dumps(payload))
                    proc = self._run_cli(env, env["sha_a"], sha_b, timeout=timeout)
                    self.assertEqual(proc.returncode, 75, f"{case_name}: out={proc.stdout} err={proc.stderr}")
                    self.assertIn(kind_label, proc.stdout)
                    self.assertIn(kind_label, proc.stderr)
                    self.assertIn(tail_mark, proc.stdout)
                    self.assertNotIn(head_mark, proc.stdout)
                    self.assertIn(tail_mark, proc.stderr)
                    self.assertNotIn(head_mark, proc.stderr)
                    saved = json.loads(unfinished_file.read_text(encoding="utf-8"))
                    self.assertEqual(saved["count"], 1)
                    self.assertEqual(saved["last_kind"], kind_label)
            self.assertTrue(child_pid_file.is_file(), "timeout fake replay must spawn grandchild")
            child_pid = int(child_pid_file.read_text().strip())
            deadline = time.monotonic() + 1.0
            alive = True
            while time.monotonic() < deadline:
                try:
                    os.kill(child_pid, 0)
                    time.sleep(0.05)
                except ProcessLookupError:
                    alive = False
                    break
            self.assertFalse(alive, f"grandchild process {child_pid} survived replay timeout")

    def test_unfinished_third_consecutive_returns_76_and_finished_resets(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            unfinished_file = env["state"] / f"unfinished-{env['sha_a']}-{sha_b}.json"

            # 1st -> 75, 2nd -> 75, 3rd -> 76 with exact message and last reason
            env["mode"].write_text(json.dumps({"mode": "busy", "receipts_dir": str(env["receipts"]), "receipt": {}, "stderr": "disk slow 1\n"}))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
            self.assertEqual(json.loads(unfinished_file.read_text(encoding="utf-8"))["count"], 1)
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
            self.assertEqual(json.loads(unfinished_file.read_text(encoding="utf-8"))["count"], 2)
            env["mode"].write_text(json.dumps({"mode": "no_receipt", "rc": 1, "receipts_dir": str(env["receipts"]), "receipt": {}, "stderr": "last-cause-marker\n"}))
            r3 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r3.returncode, 76, f"out={r3.stdout} err={r3.stderr}")
            self.assertIn("重跑工具連 3 次沒跑完", r3.stdout)
            self.assertIn("last-cause-marker", r3.stdout)
            self.assertIn("未產出收據", r3.stdout)
            self.assertIn("重跑工具連 3 次沒跑完", r3.stderr)
            self.assertIn("last-cause-marker", r3.stderr)

            # Reset on finished pass (rc=0)
            unfinished_file.unlink(missing_ok=True)
            env["mode"].write_text(json.dumps({"mode": "busy", "receipts_dir": str(env["receipts"]), "receipt": {}}))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
            env["mode"].write_text(json.dumps({"mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": _make_receipt("formal-root", env["sha_a"], sha_b)}))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 0)
            self.assertFalse(unfinished_file.exists())
            env["mode"].write_text(json.dumps({"mode": "busy", "receipts_dir": str(env["receipts"]), "receipt": {}}))
            (env["receipts"] / "formal-root" / f"{sha_b}.json").unlink()
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
            self.assertEqual(json.loads(unfinished_file.read_text(encoding="utf-8"))["count"], 1)

            # Reset on finished fail (bad expectation -> rc=1)
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
            env["mode"].write_text(json.dumps({"mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, expect_ok=False)}))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 1)
            self.assertFalse(unfinished_file.exists())
            env["mode"].write_text(json.dumps({"mode": "busy", "receipts_dir": str(env["receipts"]), "receipt": {}}))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
            self.assertEqual(json.loads(unfinished_file.read_text(encoding="utf-8"))["count"], 1)

            # Reset on finished unreasoned diff (rc=76)
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            env["mode"].write_text(json.dumps({"mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail")}))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 76)
            self.assertFalse(unfinished_file.exists())
            (env["receipts"] / "formal-root" / f"{sha_b}.json").unlink()
            env["mode"].write_text(json.dumps({"mode": "busy", "receipts_dir": str(env["receipts"]), "receipt": {}}))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
            self.assertEqual(json.loads(unfinished_file.read_text(encoding="utf-8"))["count"], 1)

    def test_timeout_short_stderr_not_duplicated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            marker = "SHORT_TIMEOUT_ERR"
            env["mode"].write_text(json.dumps({
                "mode": "timeout",
                "receipts_dir": str(env["receipts"]),
                "receipt": {},
                "stderr": marker + "\n",
            }))
            proc = self._run_cli(env, env["sha_a"], sha_b, timeout="1")
            self.assertEqual(proc.returncode, 75, f"out={proc.stdout} err={proc.stderr}")
            self.assertEqual(proc.stdout.count(marker), 1, f"duplicated in stdout: {proc.stdout!r}")
            self.assertEqual(proc.stderr.count(marker), 1, f"duplicated in stderr: {proc.stderr!r}")

    def test_bad_receipt_json_exits_1_and_clears_unfinished(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            unfinished_file = env["state"] / f"unfinished-{env['sha_a']}-{sha_b}.json"
            receipt_file = env["receipts"] / "formal-root" / f"{sha_b}.json"
            for rc in (0, 1):
                with self.subTest(rc=rc):
                    unfinished_file.unlink(missing_ok=True)
                    receipt_file.unlink(missing_ok=True)
                    env["mode"].write_text(json.dumps({"mode": "busy", "receipts_dir": str(env["receipts"]), "receipt": {}}))
                    self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
                    self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 75)
                    self.assertEqual(json.loads(unfinished_file.read_text(encoding="utf-8"))["count"], 2)

                    env["mode"].write_text(json.dumps({"mode": "bad_receipt_json", "rc": rc, "receipts_dir": str(env["receipts"]), "receipt": {}}))
                    bad_proc = self._run_cli(env, env["sha_a"], sha_b)
                    self.assertEqual(bad_proc.returncode, 1, f"out={bad_proc.stdout} err={bad_proc.stderr}")
                    self.assertFalse(unfinished_file.exists(), "finished run with invalid receipt JSON must clear unfinished counter")

                    receipt_file.unlink(missing_ok=True)
                    env["mode"].write_text(json.dumps({"mode": "busy", "receipts_dir": str(env["receipts"]), "receipt": {}}))
                    next_proc = self._run_cli(env, env["sha_a"], sha_b)
                    self.assertEqual(next_proc.returncode, 75)
                    self.assertEqual(json.loads(unfinished_file.read_text(encoding="utf-8"))["count"], 1)

    def test_multi_commit_first_parent_chaining_amendment_and_off_mainline(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(
                env["repo"], "B", H1,
                [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "第一步"}],
            )
            # Amend same manifest hash with refined reason
            sha_b2 = self._commit_manifest_and_result(
                env["repo"], "B2", H1,
                [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "第一步修正"}],
            )
            sha_c = self._commit_manifest_and_result(
                env["repo"], "C", H2,
                [{"episode": "EP84", "file": "out.json", "old_sha256": H1, "new_sha256": H2, "reason": "第二步"}],
            )
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_c,
                                         diffs=[{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H2, "reason": None}], result="fail"),
            }))
            proc = self._run_cli(env, env["sha_a"], sha_c)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            invoked = json.loads(env["args_file"].read_text(encoding="utf-8"))
            self.assertEqual(invoked["reasons"], [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H2, "reason": "第一步修正；第二步"}])
            saved = json.loads((env["receipts"] / "formal-root" / f"{sha_c}.json").read_text(encoding="utf-8"))
            self.assertEqual(saved["differences"][0]["reason"], "第一步修正；第二步")

            # Disconnected chain (H1 != HX) -> 76
            env_disc = self._setup_env(Path(tmp) / "disc")
            self._commit_manifest_and_result(
                env_disc["repo"], "B", H1,
                [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "第一步"}],
            )
            sha_c_bad = self._commit_manifest_and_result(
                env_disc["repo"], "C", H2,
                [{"episode": "EP84", "file": "out.json", "old_sha256": HX, "new_sha256": H2, "reason": "斷鏈"}],
            )
            env_disc["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env_disc["receipts"]),
                "receipt": _make_receipt("formal-root", env_disc["sha_a"], sha_c_bad,
                                         diffs=[{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H2, "reason": None}], result="fail"),
            }))
            disc_proc = self._run_cli(env_disc, env_disc["sha_a"], sha_c_bad)
            self.assertEqual(disc_proc.returncode, 76, disc_proc.stderr)

            # prev_sha off --first-parent mainline -> 76
            _git(env["repo"], "checkout", "-b", "side", sha_b)
            (env["repo"] / "side.txt").write_text("side\n", encoding="utf-8")
            _git(env["repo"], "add", "side.txt")
            _git(env["repo"], "commit", "-m", "side")
            side_sha = _git(env["repo"], "rev-parse", "HEAD")
            _git(env["repo"], "checkout", "main")
            off_proc = self._run_cli(env, side_sha, sha_c)
            self.assertEqual(off_proc.returncode, 76, off_proc.stderr)
            self.assertIn("主線", off_proc.stdout)
            self.assertTrue(sha_b2)

    def test_fixture_set_change_three_cases(self) -> None:
        # Case 1: 換組 + 零差異 -> 0, prints 真檔換過了
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [], fixture_set=OTHER_INPUTS_SHA)
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[], result="pass"),
            }))
            proc = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn("真檔換過了", proc.stdout)

        # Case 2: 換組 + 都有原因 -> 0, prints 真檔換過了, reasons passed to replay.py
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            diff_ok = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "原因"}
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [diff_ok], fixture_set=OTHER_INPUTS_SHA)
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[{**diff_ok, "reason": None}], result="fail"),
            }))
            proc = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn("真檔換過了", proc.stdout)
            invoked = json.loads(env["args_file"].read_text(encoding="utf-8"))
            self.assertEqual(invoked["reasons"], [diff_ok])
        # Case 3: 換組 + 1 reasoned + 1 unreasoned -> 76, N=1, prints 真檔換過了, tick 2 still 76 without rerun
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            diff_ok = {"episode": "EP84", "file": "ok.json", "old_sha256": H0, "new_sha256": H1, "reason": "已說明"}
            diff_miss = {"episode": "EP84", "file": "miss.json", "old_sha256": H0, "new_sha256": H2, "reason": None}
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [diff_ok], fixture_set=OTHER_INPUTS_SHA)
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[{**diff_ok, "reason": None}, diff_miss], result="fail"),
            }))
            proc = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(proc.returncode, 76, proc.stderr)
            self.assertIn("真檔換過了", proc.stdout)
            self.assertEqual(proc.stdout.strip().splitlines()[-1], "有 1 個檔跟上一版不一樣，還沒寫原因")
            invoked = json.loads(env["args_file"].read_text(encoding="utf-8"))
            self.assertEqual(invoked["reasons"], [diff_ok])
            proc2 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(proc2.returncode, 76, proc2.stderr)
            self.assertIn("真檔換過了", proc2.stdout)
            self.assertEqual(proc2.stdout.strip().splitlines()[-1], "有 1 個檔跟上一版不一樣，還沒寫原因")
            self.assertEqual(self._calls(env), 1)

    def test_check_pr_validation_cases(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "deploy" / "cd").mkdir(parents=True)
            manifest = {"schema": "podcast-vm-runtime/v1", "files": [{"path": "a.py", "sha256": H0}]}
            m_bytes = (json.dumps(manifest) + "\n").encode("utf-8")
            (root / "deploy" / "vm-runtime-manifest.json").write_bytes(m_bytes)
            m_sha = _sha256_bytes(m_bytes)
            res_p = root / "deploy" / "cd" / "replay-result.json"

            # Missing result file -> fail
            ok, _ = replay_gate.check_pr(root)
            self.assertFalse(ok)

            # Valid unchanged manifest -> pass
            valid = {"schema": "jcv.podcast-replay-result/v1", "vm_runtime_manifest_sha256": m_sha, "fixture_set": INPUTS_SHA, "differences": []}
            res_p.write_text(json.dumps(valid), encoding="utf-8")
            self.assertEqual(replay_gate.check_pr(root)[0], True)

            # Missing reason / blank reason -> fail
            for bad_diff in (
                {"episode": "EP84", "file": "f", "old_sha256": H0, "new_sha256": H1},
                {"episode": "EP84", "file": "f", "old_sha256": H0, "new_sha256": H1, "reason": "   "},
            ):
                res_p.write_text(json.dumps({**valid, "differences": [bad_diff]}), encoding="utf-8")
                self.assertFalse(replay_gate.check_pr(root)[0])

            # Manifest changed with stale result -> fail
            m2 = {"schema": "podcast-vm-runtime/v1", "files": [{"path": "a.py", "sha256": H1}]}
            (root / "deploy" / "vm-runtime-manifest.json").write_text(json.dumps(m2) + "\n", encoding="utf-8")
            res_p.write_text(json.dumps(valid), encoding="utf-8")
            self.assertFalse(replay_gate.check_pr(root)[0])

            # replay-result.json listed inside manifest -> fail
            m3 = {"schema": "podcast-vm-runtime/v1", "files": [{"path": "deploy/cd/replay-result.json", "sha256": H0}]}
            m3_bytes = (json.dumps(m3) + "\n").encode("utf-8")
            (root / "deploy" / "vm-runtime-manifest.json").write_bytes(m3_bytes)
            res_p.write_text(json.dumps({**valid, "vm_runtime_manifest_sha256": _sha256_bytes(m3_bytes)}), encoding="utf-8")
            self.assertFalse(replay_gate.check_pr(root)[0])

    def test_mutation_unreasoned_cannot_return_zero(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail"),
            }))
            with patch.object(replay_gate, "EXIT_NEEDS_HUMAN", 0):
                rc = replay_gate.main([
                    "gate", f"--prev-sha={env['sha_a']}", "--sha", sha_b,
                    "--source-dir", str(env["repo"]), "--runtime-root", str(env["rt"]),
                    "--repo-dir", str(env["repo"]), "--replay-script", str(env["script"]),
                    "--replay-work-dir", str(env["work_dir"]),
                    "--receipts-dir", str(env["receipts"]), "--state-dir", str(env["state"]),
                ])
            self.assertEqual(rc, 0)
            real = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(real.returncode, 76)

    def test_b1_pending_never_overrides_failed_or_missing_receipt(self) -> None:
        # Case 1: unreasoned -> receipt replaced with failed expectation -> supplement reason -> must rerun and exit 1
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail"),
            }))
            r1 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r1.returncode, 76, r1.stderr)
            self.assertEqual(self._calls(env), 1)

            bad_receipt = _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail", expect_ok=False)
            (env["receipts"] / "formal-root" / f"{sha_b}.json").write_text(json.dumps(bad_receipt), encoding="utf-8")
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": bad_receipt,
            }))
            (env["state"] / f"reasons-{env['sha_a']}-{sha_b}.json").write_text(
                json.dumps([{**diff_raw, "reason": "補上原因"}]), encoding="utf-8",
            )
            r2 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r2.returncode, 1, f"failed receipt must not pass: out={r2.stdout} err={r2.stderr}")
            self.assertEqual(self._calls(env), 2)

        # Case 2: unreasoned -> official receipt deleted while pending remains -> supplement reason -> must rerun
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail"),
            }))
            r1 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r1.returncode, 76, r1.stderr)
            self.assertEqual(self._calls(env), 1)
            self.assertTrue((env["state"] / f"pending-{env['sha_a']}-{sha_b}.json").is_file())

            (env["receipts"] / "formal-root" / f"{sha_b}.json").unlink()
            (env["state"] / f"reasons-{env['sha_a']}-{sha_b}.json").write_text(
                json.dumps([{**diff_raw, "reason": "補上原因"}]), encoding="utf-8",
            )
            r2 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r2.returncode, 0, r2.stderr)
            self.assertEqual(self._calls(env), 2, "missing official receipt must force replay rerun")

    def test_m3_same_manifest_merges_results_instead_of_dropping(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            diff_ok = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "原本原因"}
            self._commit_manifest_and_result(env["repo"], "B", H1, [diff_ok])
            sha_c = self._commit_manifest_and_result(env["repo"], "C", H1, [])
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_c, diffs=[{**diff_ok, "reason": None}], result="fail"),
            }))
            proc = self._run_cli(env, env["sha_a"], sha_c)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            invoked = json.loads(env["args_file"].read_text(encoding="utf-8"))
            self.assertEqual(invoked["reasons"], [diff_ok])

    def test_b2_m2_recheck_returns_75_on_concurrent_receipt_or_fixture_change(self) -> None:
        # B2-1: receipt deleted after initial read -> 75, receipt stays absent; next tick reruns and returns 0
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail"),
            }))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 76)
            (env["state"] / f"reasons-{env['sha_a']}-{sha_b}.json").write_text(
                json.dumps([{**diff_raw, "reason": "補上原因"}]), encoding="utf-8",
            )
            r_path = env["receipts"] / "formal-root" / f"{sha_b}.json"
            orig_collect = replay_gate._collect_mainline_reasons

            def _unlink_during_collect(*a, **kw):
                res = orig_collect(*a, **kw)
                r_path.unlink()
                return res

            with patch.object(replay_gate, "_collect_mainline_reasons", side_effect=_unlink_during_collect):
                rc = replay_gate.main([
                    "gate", f"--prev-sha={env['sha_a']}", "--sha", sha_b,
                    "--source-dir", str(env["repo"]), "--runtime-root", str(env["rt"]),
                    "--repo-dir", str(env["repo"]), "--replay-script", str(env["script"]),
                    "--replay-work-dir", str(env["work_dir"]),
                    "--receipts-dir", str(env["receipts"]), "--state-dir", str(env["state"]),
                ])
            self.assertEqual(rc, 75)
            self.assertFalse(r_path.exists())
            self.assertEqual(self._calls(env), 1)
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 0)
            self.assertEqual(self._calls(env), 2)

        # B2-2: receipt replaced with failed expectation after initial read -> 75, failed receipt preserved; next tick reruns and returns 1
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail"),
            }))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 76)
            (env["state"] / f"reasons-{env['sha_a']}-{sha_b}.json").write_text(
                json.dumps([{**diff_raw, "reason": "補上原因"}]), encoding="utf-8",
            )
            r_path = env["receipts"] / "formal-root" / f"{sha_b}.json"
            bad_receipt = _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail", expect_ok=False)
            bad_text = json.dumps(bad_receipt)
            orig_collect = replay_gate._collect_mainline_reasons

            def _replace_during_collect(*a, **kw):
                res = orig_collect(*a, **kw)
                r_path.write_text(bad_text, encoding="utf-8")
                return res

            with patch.object(replay_gate, "_collect_mainline_reasons", side_effect=_replace_during_collect):
                rc = replay_gate.main([
                    "gate", f"--prev-sha={env['sha_a']}", "--sha", sha_b,
                    "--source-dir", str(env["repo"]), "--runtime-root", str(env["rt"]),
                    "--repo-dir", str(env["repo"]), "--replay-script", str(env["script"]),
                    "--replay-work-dir", str(env["work_dir"]),
                    "--receipts-dir", str(env["receipts"]), "--state-dir", str(env["state"]),
                ])
            self.assertEqual(rc, 75)
            self.assertEqual(r_path.read_text(encoding="utf-8"), bad_text)
            env["mode"].write_text(json.dumps({"mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": bad_receipt}))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 1)
            self.assertEqual(self._calls(env), 2)

        # M2: inputs.sha256 changes during replay -> 75, old-group receipt not treated as pass; next tick reruns on new group -> 0
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            r_path = env["receipts"] / "formal-root" / f"{sha_b}.json"
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]), "swap_inputs_sha": OTHER_INPUTS_SHA,
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, inputs_sha=INPUTS_SHA, diffs=[], result="pass"),
            }))
            r1 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r1.returncode, 75, r1.stderr)
            self.assertIn("真檔剛換組，下一輪再跑", r1.stdout)
            self.assertEqual(json.loads(r_path.read_text(encoding="utf-8"))["inputs_sha256"], INPUTS_SHA)
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, inputs_sha=OTHER_INPUTS_SHA, diffs=[], result="pass"),
            }))
            r2 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r2.returncode, 0, r2.stderr)
            self.assertEqual(self._calls(env), 2)
            self.assertEqual(json.loads(r_path.read_text(encoding="utf-8"))["inputs_sha256"], OTHER_INPUTS_SHA)

    def test_m3_unreasoned_does_not_rewrite_receipt_and_early_swap_returns_75(self) -> None:
        # M3: receipt withdrawn while still unreasoned -> returns 76, receipt stays absent; after supplementing reason -> must rerun
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail"),
            }))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 76)
            self.assertEqual(self._calls(env), 1)
            r_path = env["receipts"] / "formal-root" / f"{sha_b}.json"
            orig_collect = replay_gate._collect_mainline_reasons

            def _unlink_during_collect(*a, **kw):
                res = orig_collect(*a, **kw)
                r_path.unlink()
                return res

            with patch.object(replay_gate, "_collect_mainline_reasons", side_effect=_unlink_during_collect):
                rc = replay_gate.main([
                    "gate", f"--prev-sha={env['sha_a']}", "--sha", sha_b,
                    "--source-dir", str(env["repo"]), "--runtime-root", str(env["rt"]),
                    "--repo-dir", str(env["repo"]), "--replay-script", str(env["script"]),
                    "--replay-work-dir", str(env["work_dir"]),
                    "--receipts-dir", str(env["receipts"]), "--state-dir", str(env["state"]),
                ])
            self.assertEqual(rc, 76)
            self.assertFalse(r_path.exists(), "unreasoned branch must not rewrite a withdrawn receipt")

            (env["state"] / f"reasons-{env['sha_a']}-{sha_b}.json").write_text(
                json.dumps([{**diff_raw, "reason": "補上原因"}]), encoding="utf-8",
            )
            r3 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r3.returncode, 0, r3.stderr)
            self.assertEqual(self._calls(env), 2, "must rerun replay after receipt was withdrawn")

        # Early fixture swap: gate starts with F, replay swaps inputs to G and produces a valid G receipt -> 75 (not 1), next tick passes without rerun
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            r_path = env["receipts"] / "formal-root" / f"{sha_b}.json"
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]), "swap_inputs_sha": OTHER_INPUTS_SHA,
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b, inputs_sha=OTHER_INPUTS_SHA, diffs=[], result="pass"),
            }))
            r1 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r1.returncode, 75, r1.stderr)
            self.assertIn("真檔剛換組，下一輪再跑", r1.stdout)
            self.assertEqual(json.loads(r_path.read_text(encoding="utf-8"))["inputs_sha256"], OTHER_INPUTS_SHA)
            r2 = self._run_cli(env, env["sha_a"], sha_b)
            self.assertEqual(r2.returncode, 0, r2.stderr)
            self.assertEqual(self._calls(env), 1)

    def test_jp136_replay_lock_guards_pass_write_and_withdrawn_receipt(self) -> None:
        # 1) Lock held by replay tool -> 75, receipt stays fail (never overwritten to pass)
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            r_path = env["receipts"] / "formal-root" / f"{sha_b}.json"
            fail_receipt = _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail")
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": fail_receipt,
            }))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 76)
            (env["state"] / f"reasons-{env['sha_a']}-{sha_b}.json").write_text(
                json.dumps([{**diff_raw, "reason": "補上原因"}]), encoding="utf-8",
            )
            lock_path = env["work_dir"] / "now-formal-root.lock"
            with lock_path.open("a+b") as fh:
                fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                proc = self._run_cli(env, env["sha_a"], sha_b)
                self.assertEqual(proc.returncode, 75, f"out={proc.stdout} err={proc.stderr}")
                self.assertEqual(json.loads(r_path.read_text(encoding="utf-8"))["result"], "fail")
                self.assertEqual(self._calls(env), 1)

        # 2) Receipt deleted while acquiring lock -> 75, does NOT recreate/write back pass
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            r_path = env["receipts"] / "formal-root" / f"{sha_b}.json"
            fail_receipt = _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail")
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": fail_receipt,
            }))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 76)
            (env["state"] / f"reasons-{env['sha_a']}-{sha_b}.json").write_text(
                json.dumps([{**diff_raw, "reason": "補上原因"}]), encoding="utf-8",
            )
            orig_lock = replay_gate._acquire_replay_lock

            from contextlib import contextmanager as _cm

            @_cm
            def _unlink_before_yield(wd: Path, target: str):
                with orig_lock(wd, target) as lp:
                    r_path.unlink()
                    yield lp

            with patch.object(replay_gate, "_acquire_replay_lock", side_effect=_unlink_before_yield):
                rc = replay_gate.main([
                    "gate", f"--prev-sha={env['sha_a']}", "--sha", sha_b,
                    "--source-dir", str(env["repo"]), "--runtime-root", str(env["rt"]),
                    "--repo-dir", str(env["repo"]), "--replay-script", str(env["script"]),
                    "--replay-work-dir", str(env["work_dir"]),
                    "--receipts-dir", str(env["receipts"]), "--state-dir", str(env["state"]),
                ])
            self.assertEqual(rc, 75)
            self.assertFalse(r_path.exists(), "withdrawn receipt must not be rewritten as pass")

        # 3) Lock IS actually held while _atomic_write_json writes receipt back as pass
        with tempfile.TemporaryDirectory() as tmp:
            env = self._setup_env(Path(tmp))
            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            diff_raw = {"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": None}
            r_path = env["receipts"] / "formal-root" / f"{sha_b}.json"
            fail_receipt = _make_receipt("formal-root", env["sha_a"], sha_b, diffs=[diff_raw], result="fail")
            env["mode"].write_text(json.dumps({
                "mode": "ok", "receipts_dir": str(env["receipts"]), "receipt": fail_receipt,
            }))
            self.assertEqual(self._run_cli(env, env["sha_a"], sha_b).returncode, 76)
            (env["state"] / f"reasons-{env['sha_a']}-{sha_b}.json").write_text(
                json.dumps([{**diff_raw, "reason": "補上原因"}]), encoding="utf-8",
            )
            lock_path = env["work_dir"] / "now-formal-root.lock"
            probed = []
            orig_write = replay_gate._atomic_write_json

            def _check_lock_and_write(path: Path, data: object, mode: int = 0o600):
                if path == r_path:
                    with lock_path.open("r+b") as probe_fh:
                        with self.assertRaises(BlockingIOError):
                            fcntl.flock(probe_fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                    probed.append(True)
                return orig_write(path, data, mode=mode)

            with patch.object(replay_gate, "_atomic_write_json", side_effect=_check_lock_and_write):
                rc = replay_gate.main([
                    "gate", f"--prev-sha={env['sha_a']}", "--sha", sha_b,
                    "--source-dir", str(env["repo"]), "--runtime-root", str(env["rt"]),
                    "--repo-dir", str(env["repo"]), "--replay-script", str(env["script"]),
                    "--replay-work-dir", str(env["work_dir"]),
                    "--receipts-dir", str(env["receipts"]), "--state-dir", str(env["state"]),
                ])
            self.assertEqual(rc, 0)
            self.assertEqual(probed, [True])
            self.assertEqual(json.loads(r_path.read_text(encoding="utf-8"))["result"], "pass")

    def test_jp136_chain_reason_steps_same_start_replaces_instead_of_breaking(self) -> None:
        # Unit checks on _chain_reason_steps:
        # 1) Same start, same end registered twice -> valid, uses latest reason.
        steps_same = [
            {"differences": [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "舊原因"}]},
            {"differences": [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "新原因"}]},
        ]
        self.assertEqual(replay_gate._chain_reason_steps(steps_same), {("EP84", "out.json", H0, H1): "新原因"})

        # 2) Same start, different end -> replaces end and reason with later entry.
        steps_diff_end = [
            {"differences": [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "第一版原因"}]},
            {"differences": [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H2, "reason": "重講原因"}]},
        ]
        self.assertEqual(replay_gate._chain_reason_steps(steps_diff_end), {("EP84", "out.json", H0, H2): "重講原因"})

        # 3) Start matches neither chain start nor chain end -> still broken (empty result).
        steps_broken = [
            {"differences": [{"episode": "EP84", "file": "out.json", "old_sha256": H0, "new_sha256": H1, "reason": "第一版"}]},
            {"differences": [{"episode": "EP84", "file": "out.json", "old_sha256": HX, "new_sha256": H2, "reason": "接不上"}]},
        ]
        self.assertEqual(replay_gate._chain_reason_steps(steps_broken), {})

        # End-to-end gate checks for all 3 cases
        for case, d1, d2, receipt_diff, expected_rc, expected_reason in (
            ("same_start_same_end", (H0, H1, "舊原因"), (H0, H1, "新原因"), (H0, H1), 0, "新原因"),
            ("same_start_diff_end", (H0, H1, "第一版"), (H0, H2, "重講版"), (H0, H2), 0, "重講版"),
            ("unmatched_start", (H0, H1, "第一版"), (HX, H2, "接不上"), (H0, H2), 76, None),
        ):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as tmp:
                env = self._setup_env(Path(tmp))
                self._commit_manifest_and_result(
                    env["repo"], "B", H1,
                    [{"episode": "EP84", "file": "out.json", "old_sha256": d1[0], "new_sha256": d1[1], "reason": d1[2]}],
                )
                sha_c = self._commit_manifest_and_result(
                    env["repo"], "C", H2,
                    [{"episode": "EP84", "file": "out.json", "old_sha256": d2[0], "new_sha256": d2[1], "reason": d2[2]}],
                )
                env["mode"].write_text(json.dumps({
                    "mode": "ok", "receipts_dir": str(env["receipts"]),
                    "receipt": _make_receipt(
                        "formal-root", env["sha_a"], sha_c,
                        diffs=[{"episode": "EP84", "file": "out.json", "old_sha256": receipt_diff[0], "new_sha256": receipt_diff[1], "reason": None}],
                        result="fail",
                    ),
                }))
                proc = self._run_cli(env, env["sha_a"], sha_c)
                self.assertEqual(proc.returncode, expected_rc, f"{case}: out={proc.stdout} err={proc.stderr}")
                if expected_rc == 0:
                    saved = json.loads((env["receipts"] / "formal-root" / f"{sha_c}.json").read_text(encoding="utf-8"))
                    self.assertEqual(saved["differences"][0]["reason"], expected_reason)


    def test_gate_uses_pinned_python_and_never_falls_back(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            env = self._setup_env(base)
            pinned_dir = env["repo"] / "podcast" / "tools" / "lib"
            pinned_dir.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(str(REPO_ROOT / "podcast/tools/lib/pinned_python.py"), str(pinned_dir / "pinned_python.py"))
            missing_py = str(base / "no-such-python3.14")
            (pinned_dir / "pinned-python.json").write_text(
                json.dumps({
                    "schema": "jcv-podcast-pinned-python/v1",
                    "pinned_python": missing_py,
                    "env_override": "PODCAST_PYTHON_BIN",
                }) + "\n",
                encoding="utf-8",
            )
            alert_log = base / "alert-calls.jsonl"
            fake_node = base / "fake-node.sh"
            fake_node.write_text(
                "#!/bin/sh\n"
                f"printf '%s\\n' \"$*\" >> '{alert_log}'\n"
                "exit 0\n",
                encoding="utf-8",
            )
            os.chmod(str(fake_node), 0o755)
            alert_script = env["rt"] / "podcast" / "tools" / "send-ops-alert.mjs"
            alert_script.parent.mkdir(parents=True, exist_ok=True)
            alert_script.write_text("// stub\n", encoding="utf-8")
            (env["rt"] / ".cd-host-config.json").write_text(
                json.dumps({"node_binary": str(fake_node)}) + "\n",
                encoding="utf-8",
            )

            sha_b = self._commit_manifest_and_result(env["repo"], "B", H1, [])
            env["mode"].write_text(json.dumps({
                "mode": "ok",
                "receipts_dir": str(env["receipts"]),
                "receipt": _make_receipt("formal-root", env["sha_a"], sha_b),
            }))

            base_env = {
                k: v for k, v in os.environ.items()
                if k not in ("PODCAST_PYTHON_BIN", "PODCAST_DISABLE_TELEGRAM_ALERT", "PODCAST_NODE_BIN")
            }
            cmd = [
                sys.executable, "-I", "-B", str(REPLAY_GATE_PY), "gate",
                f"--prev-sha={env['sha_a']}", "--sha", sha_b,
                "--source-dir", str(env["repo"]),
                "--runtime-root", str(env["rt"]),
                "--repo-dir", str(env["repo"]),
                "--replay-script", str(env["script"]),
                "--replay-work-dir", str(env["work_dir"]),
                "--receipts-dir", str(env["receipts"]),
                "--state-dir", str(env["state"]),
                "--timeout-sec", "10",
            ]
            fail_proc = subprocess.run(cmd, env=base_env, capture_output=True, text=True, check=False)
            self.assertEqual(fail_proc.returncode, 1, fail_proc.stdout)
            self.assertIn("PINNED_PYTHON_MISSING", fail_proc.stderr)
            self.assertEqual(self._calls(env), 0)
            self.assertFalse(alert_log.exists(), "only the release engine may notify")

            # With PODCAST_DISABLE_TELEGRAM_ALERT=1, still fails closed with 0 alerts.
            alert_log.unlink(missing_ok=True)
            disabled_proc = subprocess.run(cmd, env={**base_env, "PODCAST_DISABLE_TELEGRAM_ALERT": "1"}, capture_output=True, text=True, check=False)
            self.assertEqual(disabled_proc.returncode, 1, disabled_proc.stdout)
            self.assertIn("PINNED_PYTHON_MISSING", disabled_proc.stderr)
            self.assertFalse(alert_log.exists())
            self.assertEqual(self._calls(env), 0)

            # Without node binary anywhere (keep git in PATH), still stops cleanly.
            (env["rt"] / ".cd-host-config.json").unlink()
            git_only_bin = base / "git-only-bin"
            git_only_bin.mkdir()
            git_path = shutil.which("git")
            assert git_path is not None
            os.symlink(git_path, git_only_bin / "git")
            no_node_env = {**base_env, "PATH": str(git_only_bin)}
            no_node_proc = subprocess.run(cmd, env=no_node_env, capture_output=True, text=True, check=False)
            self.assertEqual(no_node_proc.returncode, 1, no_node_proc.stdout)
            self.assertIn("PINNED_PYTHON_MISSING", no_node_proc.stderr)
            self.assertEqual(self._calls(env), 0)

            ok_env = {**base_env, "PODCAST_PYTHON_BIN": sys.executable}
            ok_proc = subprocess.run(cmd, env=ok_env, capture_output=True, text=True, check=False)
            self.assertEqual(ok_proc.returncode, 0, ok_proc.stderr)
            self.assertEqual(self._calls(env), 1)


if __name__ == "__main__":
    unittest.main()
