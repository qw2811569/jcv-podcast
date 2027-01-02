#!/usr/bin/env python3
"""Offline tests for deploy/check-pinned-python.py (JP-137)."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import plistlib
import tempfile
import unittest

REPO_ROOT = Path(__file__).resolve().parents[1]
CHECK_PY = REPO_ROOT / "deploy" / "check-pinned-python.py"


def _load_checker():
    spec = importlib.util.spec_from_file_location("check_pinned_python", CHECK_PY)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class CheckPinnedPythonTest(unittest.TestCase):
    def _build_fixture_repo(self, base: Path, *, pinned: str = "/Volumes/JCV-Projects/runtime/_toolchains/python-3.14.11-ca1/bin/python3.14") -> Path:
        repo = base / "repo"
        (repo / "podcast/tools/lib").mkdir(parents=True)
        (repo / "deploy/cd").mkdir(parents=True)
        (repo / "deploy/launchd").mkdir(parents=True)
        (repo / "deploy/systemd-user").mkdir(parents=True)
        (repo / "podcast/tools/lib/drive-session").mkdir(parents=True)
        (repo / "podcast/tools/lib/pinned-python.json").write_text(
            json.dumps({
                "schema": "jcv-podcast-pinned-python/v1",
                "pinned_python": pinned,
                "env_override": "PODCAST_PYTHON_BIN",
            }) + "\n",
            encoding="utf-8",
        )
        (repo / "podcast/tools/lib/pinned_python.py").write_text("# ok\n", encoding="utf-8")
        (repo / "deploy/install-drive-feed.py").write_text(
            "FILES = ('podcast/tools/sample.py', 'podcast/tools/sample.mjs', 'deploy/systemd-user/jcv-podcast-drive-feed.service', 'podcast/tools/lib/drive-session/bridge-exec.mjs')\n"
            "MAC_WRAPPER = 'deploy/drive-feed-launchd-wrapper.py'\n"
            "EXPECTED_PYTHON_VERSION = '3.14.11'\n",
            encoding="utf-8",
        )
        (repo / "deploy/drive-feed-launchd-wrapper.py").write_text("# ok\n", encoding="utf-8")
        (repo / "deploy/cd/feed_release.py").write_text("# ok\n", encoding="utf-8")
        (repo / "deploy/cd/replay_gate.py").write_text("# ok\n", encoding="utf-8")
        (repo / "deploy/cd.json").write_text(json.dumps({"cmd": ["/usr/bin/python3", "-I", "x.py"]}), encoding="utf-8")
        (repo / "deploy/systemd-user/jcv-podcast-drive-feed.service").write_text(
            "ExecStartPre=/usr/bin/python3 -I -c 'pass'\n", encoding="utf-8"
        )
        (repo / "podcast/tools/lib/drive-session/bridge-exec.mjs").write_text(
            "const args = ['/usr/bin/python3', '-c', 'pass']\n", encoding="utf-8"
        )
        (repo / "podcast/tools/sample.py").write_text("import sys\ncmd = [sys.executable, '-I']\n", encoding="utf-8")
        (repo / "podcast/tools/sample.mjs").write_text("import fs from 'node:fs'\n", encoding="utf-8")
        for name in ("jcv-podcast-weekly-groups.plist", "jcv-podcast-weekly-groups-grade.plist"):
            doc = {"Label": name, "ProgramArguments": ["/usr/bin/perl", "-e", 'alarm 5400; exec @ARGV or die "exec failed: $!\\n"', "--", pinned, "-I", "x.py"]}
            (repo / "deploy/launchd" / name).write_bytes(plistlib.dumps(doc))
        return repo

    def test_repo_passes(self) -> None:
        mod = _load_checker()
        res = mod.check_repo(REPO_ROOT)
        self.assertTrue(res["ok"], res["violations"])

    def test_legacy_path_only_compared_in_feed_migration(self) -> None:
        mod = _load_checker()
        with tempfile.TemporaryDirectory() as tmp:
            repo = self._build_fixture_repo(Path(tmp))
            feed = repo / "deploy/cd/feed_release.py"
            feed.write_text('if idx == 0 and ov == "/opt/homebrew/bin/python3":\n    pass\n')
            self.assertTrue(mod.check_repo(repo)["ok"])
            feed.write_text('cmd = ["/opt/homebrew/bin/python3", "-I"]\n')
            self.assertFalse(mod.check_repo(repo)["ok"])

    def test_rejects_homebrew_and_bare_python(self) -> None:
        mod = _load_checker()
        with tempfile.TemporaryDirectory() as tmp:
            repo = self._build_fixture_repo(Path(tmp))
            self.assertTrue(mod.check_repo(repo)["ok"])

            (repo / "podcast/tools/sample.py").write_text(
                "PY = '/opt/homebrew/bin/python3'\n", encoding="utf-8"
            )
            res = mod.check_repo(repo)
            self.assertFalse(res["ok"])
            self.assertTrue(any("HOMEBREW_PYTHON" in v for v in res["violations"]), res["violations"])

            (repo / "podcast/tools/sample.py").write_text(
                "cmd = ['python3', '-I', 'x.py']\n", encoding="utf-8"
            )
            res = mod.check_repo(repo)
            self.assertFalse(res["ok"])
            self.assertTrue(any("BARE_PYTHON" in v for v in res["violations"]), res["violations"])

            (repo / "podcast/tools/sample.py").write_text("import sys\n", encoding="utf-8")
            (repo / "podcast/tools/sample.mjs").write_text(
                "spawnSync('python3', ['-I', '-'])\n", encoding="utf-8"
            )
            res = mod.check_repo(repo)
            self.assertFalse(res["ok"])
            self.assertTrue(any("BARE_PYTHON" in v for v in res["violations"]), res["violations"])

    def test_rejects_multiline_python_command(self) -> None:
        mod = _load_checker()
        with tempfile.TemporaryDirectory() as tmp:
            repo = self._build_fixture_repo(Path(tmp))
            (repo / "podcast/tools/sample.py").write_text("cmd = [\n    'python3', '-I', 'x.py'\n]\n")
            errors = mod.check_repo(repo)["violations"]
            self.assertTrue(any("BARE_PYTHON podcast/tools/sample.py:2" in v for v in errors), errors)

    def test_rejects_multiline_spawn_sync(self) -> None:
        mod = _load_checker()
        with tempfile.TemporaryDirectory() as tmp:
            repo = self._build_fixture_repo(Path(tmp))
            (repo / "podcast/tools/sample.mjs").write_text("spawnSync(\n    'python3', ['-I'])\n")
            errors = mod.check_repo(repo)["violations"]
            self.assertTrue(any("BARE_PYTHON podcast/tools/sample.mjs:2" in v for v in errors), errors)

    def test_rejects_python_command_tuple(self) -> None:
        mod = _load_checker()
        with tempfile.TemporaryDirectory() as tmp:
            repo = self._build_fixture_repo(Path(tmp))
            (repo / "podcast/tools/sample.py").write_text("subprocess.run(('python3', '-I', 'x.py'))\n")
            errors = mod.check_repo(repo)["violations"]
            self.assertTrue(any("BARE_PYTHON podcast/tools/sample.py:1" in v for v in errors), errors)

    def test_rejects_unsupported_plist_exec(self) -> None:
        mod = _load_checker()
        with tempfile.TemporaryDirectory() as tmp:
            repo = self._build_fixture_repo(Path(tmp))
            for path in (repo / "deploy/launchd").glob("*.plist"):
                with self.subTest(plist=path.name):
                    doc = plistlib.loads(path.read_bytes())
                    args = doc["ProgramArguments"]
                    args[2] = args[2].replace(" or die", "; die")
                    path.write_bytes(plistlib.dumps(doc))
                    errors = mod.check_repo(repo)["violations"]
                    self.assertTrue(any(f"PLIST_EXEC_MISMATCH deploy/launchd/{path.name}" in v for v in errors), errors)

    def test_rejects_homebrew_cellar_path(self) -> None:
        mod = _load_checker()
        with tempfile.TemporaryDirectory() as tmp:
            repo = self._build_fixture_repo(Path(tmp))
            (repo / "podcast/tools/sample.py").write_text(
                "cmd = ['/opt/homebrew/Cellar/python@3.14/3.14.5/bin/python3.14', '-I']\n")
            errors = mod.check_repo(repo)["violations"]
            self.assertTrue(any("HOMEBREW_PYTHON podcast/tools/sample.py:1" in v for v in errors), errors)

    def test_rejects_plist_drift_duplicate_path_and_version_mismatch(self) -> None:
        mod = _load_checker()
        with tempfile.TemporaryDirectory() as tmp:
            repo = self._build_fixture_repo(Path(tmp))
            # Plist drift
            plist_path = repo / "deploy/launchd/jcv-podcast-weekly-groups.plist"
            orig = plist_path.read_bytes()
            doc = plistlib.loads(orig)
            doc["ProgramArguments"][4] = "/opt/homebrew/bin/python3"
            plist_path.write_bytes(plistlib.dumps(doc))
            res = mod.check_repo(repo)
            self.assertFalse(res["ok"])
            self.assertTrue(any("HOMEBREW_PYTHON" in v or "PLIST_PINNED_MISMATCH" in v for v in res["violations"]), res["violations"])
            plist_path.write_bytes(orig)

            # Duplicate pinned path in non-plist code
            pinned = "/Volumes/JCV-Projects/runtime/_toolchains/python-3.14.11-ca1/bin/python3.14"
            (repo / "podcast/tools/sample.py").write_text(f"PY = {pinned!r}\n", encoding="utf-8")
            res = mod.check_repo(repo)
            self.assertFalse(res["ok"])
            self.assertTrue(any("DUPLICATE_PINNED_PATH" in v for v in res["violations"]), res["violations"])
            (repo / "podcast/tools/sample.py").write_text("import sys\n", encoding="utf-8")

            # EXPECTED_PYTHON_VERSION mismatch
            inst = repo / "deploy/install-drive-feed.py"
            orig_inst = inst.read_text(encoding="utf-8")
            inst.write_text(orig_inst.replace("3.14.11", "3.14.5"), encoding="utf-8")
            res = mod.check_repo(repo)
            self.assertFalse(res["ok"])
            self.assertTrue(any("EXPECTED_PYTHON_VERSION" in v for v in res["violations"]), res["violations"])

    def test_system_python_exceptions_and_host_plist_exceptions(self) -> None:
        mod = _load_checker()
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            repo = self._build_fixture_repo(base)
            plist_dir = base / "LaunchAgents"
            plist_dir.mkdir()
            for exc_name in ("com.jiucai.mac-disk-watch.plist", "local.jcv.prod-watch-deadman.plist"):
                (plist_dir / exc_name).write_bytes(plistlib.dumps({
                    "Label": exc_name,
                    "ProgramArguments": ["/usr/bin/python3", "watch.py"],
                }))
            self.assertTrue(mod.check_repo(repo, plist_dir=plist_dir)["ok"])

            # Unlisted /usr/bin/python3 in shipped file -> FAIL
            (repo / "podcast/tools/sample.py").write_text("PY = '/usr/bin/python3'\n", encoding="utf-8")
            res = mod.check_repo(repo)
            self.assertFalse(res["ok"])
            self.assertTrue(any("UNLISTED_SYSTEM_PYTHON" in v for v in res["violations"]), res["violations"])


if __name__ == "__main__":
    unittest.main()
