#!/usr/bin/env python3
"""Offline unit tests for podcast/tools/lib/pinned_python.py (Python 3.9+ stdlib only)."""
from __future__ import annotations

import io
import json
import os
from pathlib import Path
import runpy
import stat
import tempfile
import unittest

LIB_DIR = Path(__file__).resolve().parent
MODULE_PATH = LIB_DIR / "pinned_python.py"
CONFIG_PATH = LIB_DIR / "pinned-python.json"
CASES_PATH = LIB_DIR / "pinned-python-cases.json"


def _load_module_ns():
    return runpy.run_path(str(MODULE_PATH))


def _make_fake_repo(base: Path, pinned_path: str) -> Path:
    cfg_dir = base / "podcast" / "tools" / "lib"
    cfg_dir.mkdir(parents=True, exist_ok=True)
    (cfg_dir / "pinned-python.json").write_text(
        json.dumps({"pinned_python": pinned_path}) + "\n",
        encoding="utf-8",
    )
    return base


class PinnedPythonTest(unittest.TestCase):
    def test_reads_single_source_of_truth_config(self) -> None:
        ns = _load_module_ns()
        expected = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))["pinned_python"]
        self.assertEqual(ns["get_pinned_python_path"](LIB_DIR.parents[2]), expected)

    def test_shared_cases_match_js_exactly(self) -> None:
        ns = _load_module_ns()
        cases = json.loads(CASES_PATH.read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            fake_exec = base / "fake-python3.14"
            fake_missing = base / "no-such-python3.14"
            fake_non_exec = base / "non-exec-python"
            fake_exec.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
            fake_non_exec.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
            os.chmod(str(fake_exec), stat.S_IRWXU)
            os.chmod(str(fake_non_exec), 0o644)

            def sub(val: str) -> str:
                return (
                    val.replace("<EXEC>", str(fake_exec))
                    .replace("<MISSING>", str(fake_missing))
                    .replace("<NONEXEC>", str(fake_non_exec))
                )

            for case in cases:
                with self.subTest(case=case["name"]):
                    repo = base / f"repo-{case['name']}"
                    _make_fake_repo(repo, sub(case["pinned_python"]))
                    env = {k: sub(v) for k, v in (case.get("env") or {}).items()}
                    if case["expect_ok"]:
                        got = ns["resolve_pinned_python"](repo_root=repo, env=env, notify=False)
                        self.assertEqual(got, sub(case["expect_path"]))
                    else:
                        with self.assertRaises(ns["PinnedPythonError"]) as ctx:
                            ns["resolve_pinned_python"](
                                repo_root=repo,
                                env=env,
                                notify=False,
                                stderr=io.StringIO(),
                            )
                        self.assertEqual(ctx.exception.code, case["expect_code"])

    def test_missing_pinned_python_fails_closed_and_notifies_without_fallback(self) -> None:
        ns = _load_module_ns()
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            missing = str(base / "no-such-python-3.14")
            _make_fake_repo(base, missing)
            for disable_val in ("1", None):
                env = {} if disable_val is None else {"PODCAST_DISABLE_TELEGRAM_ALERT": disable_val}
                alerts = []
                stderr = io.StringIO()
                with self.assertRaises(ns["PinnedPythonError"]) as ctx:
                    ns["resolve_pinned_python"](
                        repo_root=base,
                        env=env,
                        podcast_dir=base / "podcast",
                        notify=lambda title, body: alerts.append((title, body)),
                        stderr=stderr,
                    )
                self.assertEqual(ctx.exception.code, "PINNED_PYTHON_MISSING")
                self.assertIn(missing, str(ctx.exception))
                self.assertEqual(len(alerts), 1)
                self.assertIn("不退回 Homebrew", alerts[0][1])
                self.assertIn("PINNED_PYTHON_MISSING", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
