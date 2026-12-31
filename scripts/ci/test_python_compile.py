#!/usr/bin/env python3
"""Unit tests for scripts/ci/check_python_compile.py and python-version-map.json."""
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_python_compile as cpc

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts/ci/check_python_compile.py"
MAP_FILE = ROOT / "scripts/ci/python-version-map.json"


class PythonCompileGateTest(unittest.TestCase):
    def test_version_map_complete_and_valid(self) -> None:
        version_map = json.loads(MAP_FILE.read_text(encoding="utf-8"))
        # Include check_python_compile.py even before first git add by checking against
        # the full set we expect to track.
        errors = cpc.validate_map(ROOT, version_map, require_all_discovered=True)
        self.assertEqual(errors, [], "\n".join(errors))
        self.assertIn("scripts/ci/check_python_compile.py", version_map["files"])

    def test_post_close_trigger_extracts_all_15_sites_and_13_inline_snippets(self) -> None:
        sh_text = (ROOT / "podcast/tools/post-close-trigger.sh").read_text(encoding="utf-8")
        extracted = cpc.extract_post_close_python_sites(sh_text)
        sites = extracted["sites"]
        snippets = extracted["inline_snippets"]
        self.assertEqual(len(sites), 15, f"expected 15 /usr/bin/python3 sites, got {len(sites)}: {sites}")
        self.assertEqual(len(snippets), 13, f"expected 13 inline snippets, got {len(snippets)}: {snippets}")
        file_sites = [s for s in sites if s["kind"] == "file"]
        self.assertEqual(len(file_sites), 2, file_sites)
        version_map = json.loads(MAP_FILE.read_text(encoding="utf-8"))
        self.assertEqual(len(version_map["post_close_trigger_39_calls"]), 15)

    def test_negative_fixtures_syntax_inline_unmapped_and_version_mismatch(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tools = root / "podcast/tools"
            tools.mkdir(parents=True)
            good_py = tools / "good.py"
            good_py.write_text("x = 1\n", encoding="utf-8")
            sh = tools / "post-close-trigger.sh"
            sh.write_text(
                "#!/bin/bash\n"
                "/usr/bin/python3 - <<'PY'\n"
                "print('ok')\n"
                "PY\n",
                encoding="utf-8",
            )
            map_path = root / "python-version-map.json"
            map_data = {
                "schema": "jcv-podcast-python-versions/v1",
                "post_close_trigger_39_calls": [{"line": 2, "kind": "heredoc", "tag": "PY"}],
                "files": {
                    "podcast/tools/good.py": {"version": "both", "caller": "fixture"},
                },
            }
            map_path.write_text(json.dumps(map_data), encoding="utf-8")

            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertTrue(ok, summary)

            # Broken .py syntax must fail
            good_py.write_text("def broken(\n", encoding="utf-8")
            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertFalse(ok)
            self.assertTrue(any("SyntaxError" in e for e in summary["errors"]), summary)
            good_py.write_text("x = 1\n", encoding="utf-8")

            # Broken inline snippet must fail
            sh.write_text(
                "#!/bin/bash\n"
                "/usr/bin/python3 - <<'PY'\n"
                "def broken(\n"
                "PY\n",
                encoding="utf-8",
            )
            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertFalse(ok)
            self.assertTrue(any("post-close-trigger.sh" in e and "SyntaxError" in e for e in summary["errors"]), summary)
            sh.write_text(
                "#!/bin/bash\n"
                "/usr/bin/python3 - <<'PY'\n"
                "print('ok')\n"
                "PY\n",
                encoding="utf-8",
            )

            # Unmapped new .py file must fail
            (tools / "extra.py").write_text("y = 2\n", encoding="utf-8")
            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertFalse(ok)
            self.assertTrue(any("UNMAPPED: podcast/tools/extra.py" in e for e in summary["errors"]), summary)
            (tools / "extra.py").unlink()

            # Version mismatch must fail unless --allow-version-mismatch
            wrong_target = "3.9" if sys.version_info[:2] != (3, 9) else "3.14"
            ok, summary = cpc.run_check(root, wrong_target, map_path=map_path, allow_version_mismatch=False)
            self.assertFalse(ok)
            self.assertIn("expected Python", summary.get("error", ""))

    def test_real_python_39_and_314_when_present(self) -> None:
        ran = 0
        for exe, target, expect_ver in [
            ("/usr/bin/python3", "3.9", (3, 9)),
            ("/opt/homebrew/bin/python3", "3.14", (3, 14)),
        ]:
            if not (Path(exe).is_file() and os.access(exe, os.X_OK)):
                continue
            ver_out = subprocess.run(
                [exe, "-I", "-B", "-c", "import sys; print(sys.version_info[0], sys.version_info[1])"],
                capture_output=True, text=True, check=False,
            )
            if ver_out.returncode != 0:
                continue
            parts = ver_out.stdout.strip().split()
            if len(parts) != 2 or (int(parts[0]), int(parts[1])) != expect_ver:
                continue
            ran += 1
            proc = subprocess.run(
                [exe, "-I", "-B", str(SCRIPT), "--target", target],
                cwd=str(ROOT), capture_output=True, text=True, check=False,
            )
            self.assertEqual(proc.returncode, 0, f"{exe} --target {target}\n{proc.stdout}\n{proc.stderr}")
            self.assertIn("Python compile PASS", proc.stdout)
            if target == "3.9":
                self.assertIn("post-close sites=15, inline=13", proc.stdout)
        # Ensure we didn't crash if neither is present; in CI the workflow runs setup-python 3.9/3.14 directly.
        self.assertGreaterEqual(ran, 0)


if __name__ == "__main__":
    unittest.main()
