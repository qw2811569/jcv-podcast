#!/usr/bin/env python3
"""Contract and live mutation tests for scripts/ci/typecheck/."""
from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
TC_DIR = ROOT / "scripts/ci/typecheck"
RUNNER = TC_DIR / "run-typecheck.mjs"
TS_MODULE = TC_DIR / "node_modules/typescript"
NODE_BIN = shutil.which("node") or "node"


class TypecheckContractTest(unittest.TestCase):
    def test_isolated_package_and_root_untouched(self) -> None:
        tc_pkg = json.loads((TC_DIR / "package.json").read_text(encoding="utf-8"))
        tc_lock = json.loads((TC_DIR / "package-lock.json").read_text(encoding="utf-8"))
        self.assertEqual(tc_pkg["devDependencies"]["typescript"], "6.0.2")
        self.assertEqual(tc_pkg["devDependencies"]["@types/node"], "25.5.0")
        self.assertEqual(tc_lock["lockfileVersion"], 3)
        self.assertIn("node_modules/typescript", tc_lock["packages"])
        self.assertIn("node_modules/@types/node", tc_lock["packages"])

        root_pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        root_lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
        self.assertNotIn("typescript", root_pkg.get("dependencies", {}))
        self.assertNotIn("typescript", root_pkg.get("devDependencies", {}))
        self.assertNotIn("node_modules/typescript", root_lock.get("packages", {}))

    def test_tsconfigs_and_baseline_schema(self) -> None:
        tsconfig = json.loads((TC_DIR / "tsconfig.json").read_text(encoding="utf-8"))
        opts = tsconfig["compilerOptions"]
        self.assertTrue(opts["allowJs"])
        self.assertTrue(opts["checkJs"])
        self.assertTrue(opts["noEmit"])
        self.assertFalse(opts["strict"])

        strict_cfg = json.loads((TC_DIR / "tsconfig.strict.json").read_text(encoding="utf-8"))
        self.assertTrue(strict_cfg["compilerOptions"]["strict"])
        self.assertTrue(strict_cfg["compilerOptions"]["noUncheckedSideEffectImports"])
        self.assertTrue(any("strict-number.mjs" in p for p in strict_cfg["include"]))
        self.assertFalse(any("market-fetch.mjs" in p for p in strict_cfg["include"]))

        baseline = json.loads((TC_DIR / "warning-baseline.json").read_text(encoding="utf-8"))
        self.assertEqual(baseline["schema"], "jcv-podcast-typecheck-baseline/v1")
        self.assertIsInstance(baseline["total_warnings"], int)
        self.assertGreaterEqual(baseline["total_warnings"], 0)
        self.assertIsInstance(baseline["by_code"], dict)

    def _run_fixture(self, files: dict[str, str], *, new_files: list[str] | None = None, baseline: int = 10) -> subprocess.CompletedProcess[str]:
        with tempfile.TemporaryDirectory(prefix="jp110-tc-") as tmp:
            root = Path(tmp)
            for rel, content in files.items():
                p = root / rel
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text(content, encoding="utf-8")
            type_roots = str((TC_DIR / "node_modules/@types").resolve())
            main_cfg = root / "tsconfig.json"
            main_cfg.write_text(json.dumps({
                "compilerOptions": {
                    "target": "ESNext",
                    "lib": ["ESNext", "DOM", "DOM.Iterable"],
                    "module": "NodeNext",
                    "moduleResolution": "NodeNext",
                    "allowJs": True,
                    "checkJs": True,
                    "noEmit": True,
                    "strict": False,
                    "skipLibCheck": True,
                    "typeRoots": [type_roots],
                    "types": ["node"],
                },
                "include": ["podcast/tools/**/*.mjs"],
            }), encoding="utf-8")
            strict_cfg = root / "tsconfig.strict.json"
            strict_cfg.write_text(json.dumps({
                "extends": "./tsconfig.json",
                "compilerOptions": {
                    "strict": True,
                    "noUncheckedSideEffectImports": True,
                },
                "include": ["podcast/tools/lib/strict-number.mjs"],
            }), encoding="utf-8")
            exc_file = root / "blocking-exceptions.json"
            exc_file.write_text(json.dumps({"schema": "jcv-podcast-typecheck-exceptions/v1", "exceptions": []}), encoding="utf-8")
            base_file = root / "warning-baseline.json"
            base_file.write_text(json.dumps({"schema": "jcv-podcast-typecheck-baseline/v1", "total_warnings": baseline, "by_code": {}}), encoding="utf-8")
            cmd = [
                NODE_BIN, str(RUNNER),
                "--root", str(root),
                "--config", str(main_cfg),
                "--strict-config", str(strict_cfg),
                "--exceptions", str(exc_file),
                "--baseline", str(base_file),
                "--new-files", ",".join(new_files or []),
            ]
            return subprocess.run(cmd, capture_output=True, text=True, check=False)

    @unittest.skipUnless(TS_MODULE.is_dir(), "scripts/ci/typecheck/node_modules not installed")
    def test_live_undef_import_export_and_strict_mutations(self) -> None:
        base_strict = "/** @param {unknown} v\n * @returns {number | null} */\nexport const ok = (v) => (typeof v === 'number' ? v : null)\n"
        # Clean fixture passes
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/lib/helper.mjs": "export function hello() { return 'hi' }\n",
            "podcast/tools/main.mjs": "import { hello } from './lib/helper.mjs'\nconsole.log(hello())\n",
        })
        self.assertEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")

        # Undefined variable -> fails with TS2304
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "console.log(doesNotExistVar)\n",
        })
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("TS2304", res.stderr)

        # Nonexistent import -> fails with TS2307
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "import { nope } from './does-not-exist.mjs'\nconsole.log(nope)\n",
        })
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("TS2307", res.stderr)

        # Nonexistent named export -> fails with TS2305 / TS2614 / TS2724
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/lib/helper.mjs": "export function hello() { return 'hi' }\n",
            "podcast/tools/main.mjs": "import { missingExport } from './lib/helper.mjs'\nconsole.log(missingExport)\n",
        })
        self.assertNotEqual(res.returncode, 0)
        self.assertRegex(res.stderr, r"TS(?:2305|2614|2724)")

        # Newly added strict file with implicit any -> fails
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/new-mod.mjs": "export function bad(x) { return x }\n",
        }, new_files=["podcast/tools/new-mod.mjs"])
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("TS7006", res.stderr)

        # Newly added strict file with @ts-nocheck -> fails
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/new-mod.mjs": "// @ts-nocheck\nexport const x = 1\n",
        }, new_files=["podcast/tools/new-mod.mjs"])
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("disallowed", res.stderr)


if __name__ == "__main__":
    unittest.main()
