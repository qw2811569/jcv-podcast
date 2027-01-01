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
        errors = cpc.validate_map(ROOT, version_map, require_all_discovered=True, require_transitive_39=True)
        self.assertEqual(errors, [], "\n".join(errors))
        self.assertIn("scripts/ci/check_python_compile.py", version_map["files"])

    def test_post_close_trigger_extracts_all_1_site_and_1_inline_snippet(self) -> None:
        sh_text = (ROOT / "podcast/tools/post-close-trigger.sh").read_text(encoding="utf-8")
        extracted = cpc.extract_post_close_python_sites(sh_text)
        sites = extracted["sites"]
        snippets = extracted["inline_snippets"]
        self.assertEqual(len(sites), 1, f"expected 1 /usr/bin/python3 site, got {len(sites)}: {sites}")
        self.assertEqual(len(snippets), 1, f"expected 1 inline snippet, got {len(snippets)}: {snippets}")
        file_sites = [s for s in sites if s["kind"] == "file"]
        self.assertEqual(len(file_sites), 0, file_sites)
        version_map = json.loads(MAP_FILE.read_text(encoding="utf-8"))
        self.assertEqual(len(version_map["post_close_trigger_39_calls"]), 1)
        self.assertEqual(
            [cpc._site_signature(s) for s in sites],
            [cpc._site_signature(s) for s in version_map["post_close_trigger_39_calls"]],
        )
        js_calls = cpc.extract_post_close_js_python_calls(ROOT)
        expected_js = sorted(
            (str(e["caller"]), cpc.normalize_post_close_py_target(str(e["target"])))
            for e in version_map["post_close_js_39_calls"]
        )
        self.assertEqual(len(js_calls), 1, js_calls)
        self.assertEqual(js_calls, expected_js)

    def test_negative_fixtures_syntax_inline_unmapped_transitive_and_target(self) -> None:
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
                "PY\n"
                "/usr/bin/python3 tools/good.py\n",
                encoding="utf-8",
            )
            map_path = root / "python-version-map.json"
            map_data = {
                "schema": "jcv-podcast-python-versions/v1",
                "post_close_trigger_39_calls": [
                    {"line": 2, "kind": "heredoc", "tag": "PY"},
                    {"line": 5, "kind": "file", "target": "podcast/tools/good.py"},
                ],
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
                "PY\n"
                "/usr/bin/python3 tools/good.py\n",
                encoding="utf-8",
            )
            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertFalse(ok)
            self.assertTrue(any("post-close-trigger.sh" in e and "SyntaxError" in e for e in summary["errors"]), summary)
            sh.write_text(
                "#!/bin/bash\n"
                "/usr/bin/python3 - <<'PY'\n"
                "print('ok')\n"
                "PY\n"
                "/usr/bin/python3 tools/good.py\n",
                encoding="utf-8",
            )

            # Major 5: 3.9/both file importing a 3.14-only module must fail
            only314 = tools / "only314.py"
            only314.write_text("def check(v):\n    match v:\n        case 1: return True\n", encoding="utf-8")
            good_py.write_text("import only314\n", encoding="utf-8")
            map_with_314 = json.loads(json.dumps(map_data))
            map_with_314["files"]["podcast/tools/only314.py"] = {"version": "3.14", "caller": "fixture"}
            map_path.write_text(json.dumps(map_with_314), encoding="utf-8")
            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertFalse(ok)
            self.assertTrue(any("TRANSITIVE_39_MISSING" in e for e in summary["errors"]), summary)
            good_py.write_text("x = 1\n", encoding="utf-8")

            # Major 6: swapping post-close target to a 3.14-only file with same count must fail
            sh.write_text(
                "#!/bin/bash\n"
                "/usr/bin/python3 - <<'PY'\n"
                "print('ok')\n"
                "PY\n"
                "/usr/bin/python3 tools/only314.py\n",
                encoding="utf-8",
            )
            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertFalse(ok)
            self.assertTrue(any("POST_CLOSE_SITE_MISMATCH" in e for e in summary["errors"]), summary)
            self.assertTrue(any("POST_CLOSE_TARGET_VERSION" in e for e in summary["errors"]), summary)
            only314.unlink()
            sh.write_text(
                "#!/bin/bash\n"
                "/usr/bin/python3 - <<'PY'\n"
                "print('ok')\n"
                "PY\n"
                "/usr/bin/python3 tools/good.py\n",
                encoding="utf-8",
            )
            map_path.write_text(json.dumps(map_data), encoding="utf-8")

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

            # Unregistered JS .py call must fail with POST_CLOSE_JS_SITE_MISMATCH
            js_dir = tools / "lib/post-close"
            js_dir.mkdir(parents=True, exist_ok=True)
            extra_js = js_dir / "extra.mjs"
            extra_js.write_text("const tool = 'tools/good.py'\n", encoding="utf-8")
            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertFalse(ok)
            self.assertTrue(any("POST_CLOSE_JS_SITE_MISMATCH" in e for e in summary["errors"]), summary)

            # Registered JS .py call missing from JS must fail with POST_CLOSE_JS_SITE_MISMATCH
            extra_js.unlink()
            map_with_js = json.loads(json.dumps(map_data))
            map_with_js["post_close_js_39_calls"] = [
                {"caller": "podcast/tools/lib/post-close/extra.mjs", "target": "podcast/tools/good.py"},
            ]
            map_path.write_text(json.dumps(map_with_js), encoding="utf-8")
            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertFalse(ok)
            self.assertTrue(any("POST_CLOSE_JS_SITE_MISMATCH" in e for e in summary["errors"]), summary)

            # Registered JS .py call mapped as 3.14-only must fail with POST_CLOSE_JS_TARGET_VERSION
            extra_js.write_text("const tool = 'tools/good.py'\n", encoding="utf-8")
            map_with_js_314 = json.loads(json.dumps(map_with_js))
            map_with_js_314["files"]["podcast/tools/good.py"]["version"] = "3.14"
            sh.write_text(
                "#!/bin/bash\n"
                "/usr/bin/python3 - <<'PY'\n"
                "print('ok')\n"
                "PY\n",
                encoding="utf-8",
            )
            map_with_js_314["post_close_trigger_39_calls"] = [{"line": 2, "kind": "heredoc", "tag": "PY"}]
            map_path.write_text(json.dumps(map_with_js_314), encoding="utf-8")
            ok, summary = cpc.run_check(root, "3.9", map_path=map_path, allow_version_mismatch=True)
            self.assertFalse(ok)
            self.assertTrue(any("POST_CLOSE_JS_TARGET_VERSION" in e for e in summary["errors"]), summary)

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
                self.assertIn("post-close sites=1, inline=1", proc.stdout)
        if ran == 0:
            self.skipTest("neither /usr/bin/python3 (3.9) nor /opt/homebrew/bin/python3 (3.14) found on host")


if __name__ == "__main__":
    unittest.main()
