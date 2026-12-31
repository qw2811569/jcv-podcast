#!/usr/bin/env python3
"""Contract and live mutation tests for scripts/ci/typecheck/."""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
TC_DIR = ROOT / "scripts/ci/typecheck"
RUNNER = TC_DIR / "run-typecheck.mjs"
TS_MODULE = TC_DIR / "node_modules/typescript"
NODE_BIN = shutil.which("node") or "node"
STRIPPED_BASE_ENV_KEYS = ("GITHUB_BASE_REF", "TYPECHECK_BASE_REF", "TYPECHECK_BASE_SHA")


def _clean_typecheck_env(extra: dict[str, str] | None = None) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k not in STRIPPED_BASE_ENV_KEYS}
    if extra:
        env.update(extra)
    return env


def _git(cwd: Path, *args: str) -> str:
    return subprocess.check_output(["git", *args], cwd=str(cwd), text=True).strip()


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
        self.assertEqual(opts["lib"], ["ESNext"])

        browser_cfg = json.loads((TC_DIR / "tsconfig.browser.json").read_text(encoding="utf-8"))
        self.assertIn("DOM", browser_cfg["compilerOptions"]["lib"])
        self.assertGreater(len(browser_cfg["include"]), 0)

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

    def _write_configs(self, root: Path, *, baseline: int = 0, browser_files: list[str] | None = None) -> tuple[Path, Path, Path, Path, Path]:
        type_roots = str((TC_DIR / "node_modules/@types").resolve())
        main_cfg = root / "tsconfig.json"
        main_cfg.write_text(json.dumps({
            "compilerOptions": {
                "target": "ESNext",
                "lib": ["ESNext"],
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
            "exclude": browser_files or [],
        }), encoding="utf-8")
        browser_cfg = root / "tsconfig.browser.json"
        browser_cfg.write_text(json.dumps({
            "extends": "./tsconfig.json",
            "compilerOptions": {"lib": ["ESNext", "DOM", "DOM.Iterable"]},
            "include": browser_files or [],
            "exclude": ["node_modules/**"],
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
        base_file = root / "scripts/ci/typecheck/warning-baseline.json"
        base_file.parent.mkdir(parents=True, exist_ok=True)
        base_file.write_text(json.dumps({"schema": "jcv-podcast-typecheck-baseline/v1", "total_warnings": baseline, "by_code": {}}), encoding="utf-8")
        return main_cfg, browser_cfg, strict_cfg, exc_file, base_file

    def _run_runner(self, args: list[str], *, env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [NODE_BIN, str(RUNNER), *args],
            capture_output=True,
            text=True,
            check=False,
            env=_clean_typecheck_env(env),
        )

    def _run_fixture(
        self,
        files: dict[str, str],
        *,
        new_files: list[str] | None = None,
        baseline: int = 0,
        browser_files: list[str] | None = None,
        extra_args: list[str] | None = None,
    ) -> subprocess.CompletedProcess[str]:
        with tempfile.TemporaryDirectory(prefix="jp110-tc-") as tmp:
            root = Path(tmp)
            for rel, content in files.items():
                p = root / rel
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text(content, encoding="utf-8")
            main_cfg, browser_cfg, strict_cfg, exc_file, base_file = self._write_configs(
                root, baseline=baseline, browser_files=browser_files,
            )
            args = [
                "--root", str(root),
                "--config", str(main_cfg),
                "--strict-config", str(strict_cfg),
                "--exceptions", str(exc_file),
                "--baseline", str(base_file),
            ]
            if browser_files:
                args.extend(["--browser-config", str(browser_cfg)])
            if new_files is not None:
                args.extend(["--new-files", ",".join(new_files)])
            if extra_args:
                args.extend(extra_args)
            return self._run_runner(args)

    @unittest.skipUnless(TS_MODULE.is_dir(), "scripts/ci/typecheck/node_modules not installed")
    def test_live_undef_import_export_dom_and_strict_mutations(self) -> None:
        base_strict = "/** @param {unknown} v\n * @returns {number | null} */\nexport const ok = (v) => (typeof v === 'number' ? v : null)\n"
        # Clean fixture passes (including browser-scoped DOM file)
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/lib/helper.mjs": "export function hello() { return 'hi' }\n",
            "podcast/tools/main.mjs": "import { hello } from './lib/helper.mjs'\nconsole.log(hello())\n",
            "podcast/tools/browser-render.mjs": "export const q = () => document.querySelector('body')\n",
        }, new_files=[], browser_files=["podcast/tools/browser-render.mjs"])
        self.assertEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")

        # Node file using DOM-only global `location` must FAIL (Major 3)
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "console.log(location.href)\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("TS2304", res.stderr)

        # Undefined variable -> fails with TS2304
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "console.log(doesNotExistVar)\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("TS2304", res.stderr)

        # Nonexistent import -> fails with TS2307
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "import { nope } from './does-not-exist.mjs'\nconsole.log(nope)\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("TS2307", res.stderr)

        # Nonexistent side-effect import -> fails with TS2882 / TS2307 (Minor 1)
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "import './missing-side-effect.mjs'\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0)
        self.assertRegex(res.stderr, r"TS(?:2882|2307)")

        # Nonexistent named export -> fails with TS2305 / TS2614 / TS2724
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/lib/helper.mjs": "export function hello() { return 'hi' }\n",
            "podcast/tools/main.mjs": "import { missingExport } from './lib/helper.mjs'\nconsole.log(missingExport)\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0)
        self.assertRegex(res.stderr, r"TS(?:2305|2614|2724)")

        # Major 2: clean new strict file importing a legacy file with strict errors PASSES
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/lib/legacy.mjs": "export function leg(x) { return x }\n",
            "podcast/tools/new-ok.mjs": "import { leg } from './lib/legacy.mjs'\n/** @param {number} n */\nexport const f = (n) => leg(n)\n",
        }, new_files=["podcast/tools/new-ok.mjs"])
        self.assertEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")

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

        # R2 Major 1: TS18004 shorthand property referencing undeclared variable MUST fail
        # even when the total diagnostic count stays identical to the baseline (1 -> 1).
        # Before: err.retriable = true -> blocking=0, warnings=1 (passes 1/1).
        # After: Object.assign(err, { retriable }) -> blocking=1, warnings=0 (total=1, fails TS18004).
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "const err = new Error('boom')\nerr.retriable = true\nexport { err }\n",
        }, new_files=[], baseline=1)
        self.assertEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "const err = new Error('boom')\nObject.assign(err, { retriable })\nexport { err }\n",
        }, new_files=[], baseline=1)
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS18004", res.stderr)
        self.assertIn("blocking=1 (excepted=0, unmatched=1), warnings=0", res.stdout)

        # Also prove TS18004 fails even when the warning ratchet itself is 1/1 unchanged.
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "const err = new Error('boom')\nerr.other = true\nObject.assign(err, { retriable })\nexport { err }\n",
        }, new_files=[], baseline=1)
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS18004", res.stderr)
        self.assertIn("warning ratchet OK: 1/1", res.stdout)

        # R3 Major 1: dynamic import destructuring missing export (TS2339 on typeof import(...))
        # MUST fail even when total diagnostic count or warning ratchet stays identical.
        mod_src = "export function collectHistory() { return 1 }\n"
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/lib/mod.mjs": mod_src,
            "podcast/tools/main.mjs": (
                "const { collectHistory } = await import('./lib/mod.mjs')\n"
                "const err = new Error('boom')\n"
                "err.retriable = true\n"
                "export { collectHistory, err }\n"
            ),
        }, new_files=[], baseline=1)
        self.assertEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/lib/mod.mjs": mod_src,
            "podcast/tools/main.mjs": (
                "const { missingExport } = await import('./lib/mod.mjs')\n"
                "export { missingExport }\n"
            ),
        }, new_files=[], baseline=1)
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS2339", res.stderr)
        self.assertIn("blocking=1 (excepted=0, unmatched=1), warnings=0", res.stdout)
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/lib/mod.mjs": mod_src,
            "podcast/tools/main.mjs": (
                "const { missingExport } = await import('./lib/mod.mjs')\n"
                "const err = new Error('boom')\n"
                "err.retriable = true\n"
                "export { missingExport, err }\n"
            ),
        }, new_files=[], baseline=1)
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS2339", res.stderr)
        self.assertIn("warning ratchet OK: 1/1", res.stdout)

        # R3 Major 1: namespace import close typo (TS2551 on typeof import(...)) MUST fail
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/lib/mod.mjs": mod_src,
            "podcast/tools/main.mjs": (
                "import * as mod from './lib/mod.mjs'\n"
                "export const r = mod.collectHistor()\n"
            ),
        }, new_files=[], baseline=0)
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS2551", res.stderr)
        self.assertIn("blocking=1", res.stdout)

        # R3 Major 1: non-module TS2551 stays a warning (not upgraded to blocking)
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": (
                "const err = new Error('boom')\n"
                "export const r = err.messag\n"
            ),
        }, new_files=[], baseline=1)
        self.assertEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("blocking=0", res.stdout)
        self.assertIn("warnings=1", res.stdout)
        self.assertIn("warning ratchet OK: 1/1", res.stdout)

        # R3 Minor 1: type-only value/import/export used in JS
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "console.log(BufferEncoding)\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS2693", res.stderr)
        self.assertIn("blocking=1", res.stdout)

        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "import { PathLike } from 'node:fs'\nexport const x = PathLike\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS18042", res.stderr)

        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "export { PathLike } from 'node:fs'\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS18043", res.stderr)

        # R3 Minor 2: getSyntacticDiagnostics() outside 1000..1999 + TS2451/TS2484/TS17012
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "const x: number = 1\nexport { x }\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS8010", res.stderr)
        self.assertIn("blocking=1", res.stdout)

        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "const dup = 1\nconst dup = 2\nexport { dup }\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS2451", res.stderr)

        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "export const dup = 1\nconst other = 2\nexport { other as dup }\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS2484", res.stderr)

        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "export const u = import.metaa.url\n",
        }, new_files=[])
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS17012", res.stderr)

        # R2 Minor 1: new file that is ALSO in tsconfig.browser.json passes strict DOM check
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/new-browser.mjs": (
                "export const waitFonts = () => document.fonts.ready\n"
                "export const bodyEl = () => document.querySelector('body')\n"
            ),
        }, new_files=["podcast/tools/new-browser.mjs"], browser_files=["podcast/tools/new-browser.mjs"])
        self.assertEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("node=1, browser=1", res.stdout)

        # New browser file still enforces strict rules (implicit any -> TS7006)
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/new-browser.mjs": "export const q = (sel) => document.querySelector(sel)\n",
        }, new_files=["podcast/tools/new-browser.mjs"], browser_files=["podcast/tools/new-browser.mjs"])
        self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
        self.assertIn("TS7006", res.stderr)

        # Major 4a: warnings below baseline MUST fail requiring baseline tightening
        res = self._run_fixture({
            "podcast/tools/lib/strict-number.mjs": base_strict,
            "podcast/tools/main.mjs": "export const a = 1\n",
        }, new_files=[], baseline=5)
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("tighten warning-baseline.json", res.stderr)

    @unittest.skipUnless(TS_MODULE.is_dir(), "scripts/ci/typecheck/node_modules not installed")
    def test_origin_base_ref_fail_closed_and_baseline_ratchet(self) -> None:
        base_strict = "/** @param {unknown} v\n * @returns {number | null} */\nexport const ok = (v) => (typeof v === 'number' ? v : null)\n"
        with tempfile.TemporaryDirectory(prefix="jp110-git-") as tmp:
            root = Path(tmp)
            _git(root, "init", "-b", "main")
            _git(root, "config", "user.email", "t@example.invalid")
            _git(root, "config", "user.name", "Test")
            (root / "podcast/tools/lib").mkdir(parents=True)
            (root / "podcast/tools/lib/strict-number.mjs").write_text(base_strict, encoding="utf-8")
            main_cfg, browser_cfg, strict_cfg, exc_file, base_file = self._write_configs(root, baseline=0)
            _git(root, "add", "-A")
            _git(root, "commit", "-m", "base")
            base_sha = _git(root, "rev-parse", "HEAD")
            # Simulate clean PR checkout: only origin/release/p3-drive-flow-v3 exists (no local branch)
            _git(root, "update-ref", "refs/remotes/origin/release/p3-drive-flow-v3", base_sha)

            # Major 1: new untyped .mjs added on branch -> --base release/p3-drive-flow-v3 catches it via origin/
            (root / "podcast/tools/added.mjs").write_text("export function bad(x) { return x }\n", encoding="utf-8")
            _git(root, "add", "podcast/tools/added.mjs")
            _git(root, "commit", "-m", "add bad")
            res = self._run_runner([
                "--root", str(root),
                "--config", str(main_cfg),
                "--strict-config", str(strict_cfg),
                "--exceptions", str(exc_file),
                "--baseline", str(base_file),
                "--base", "release/p3-drive-flow-v3",
            ])
            self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
            self.assertIn("TS7006", res.stderr)

            # Major 1: missing base ref fails closed
            res = self._run_runner([
                "--root", str(root),
                "--config", str(main_cfg),
                "--strict-config", str(strict_cfg),
                "--exceptions", str(exc_file),
                "--baseline", str(base_file),
                "--base", "release/does-not-exist",
            ])
            self.assertNotEqual(res.returncode, 0)
            self.assertIn("Base commit/ref not found", res.stderr)

            # Major 4b: raising baseline above base commit fails
            (root / "podcast/tools/added.mjs").write_text("/** @param {number} x */\nexport function good(x) { return x }\n", encoding="utf-8")
            base_file.write_text(json.dumps({"schema": "jcv-podcast-typecheck-baseline/v1", "total_warnings": 5, "by_code": {}}), encoding="utf-8")
            _git(root, "add", "-A")
            _git(root, "commit", "-m", "raise baseline")
            res = self._run_runner([
                "--root", str(root),
                "--config", str(main_cfg),
                "--strict-config", str(strict_cfg),
                "--exceptions", str(exc_file),
                "--baseline", str(base_file),
                "--base", "release/p3-drive-flow-v3",
            ])
            self.assertNotEqual(res.returncode, 0)
            self.assertIn("warning baseline raised", res.stderr)

    @unittest.skipUnless(TS_MODULE.is_dir(), "scripts/ci/typecheck/node_modules not installed")
    def test_zero_sha_uses_merge_base_not_head_tilde_1(self) -> None:
        base_strict = "/** @param {unknown} v\n * @returns {number | null} */\nexport const ok = (v) => (typeof v === 'number' ? v : null)\n"
        zero_sha = "0" * 40
        with tempfile.TemporaryDirectory(prefix="jp110-zero-") as tmp:
            root = Path(tmp)
            _git(root, "init", "-b", "main")
            _git(root, "config", "user.email", "t@example.invalid")
            _git(root, "config", "user.name", "Test")
            (root / "podcast/tools/lib").mkdir(parents=True)
            (root / "podcast/tools/lib/strict-number.mjs").write_text(base_strict, encoding="utf-8")
            main_cfg, _browser_cfg, strict_cfg, exc_file, base_file = self._write_configs(root, baseline=0)
            _git(root, "add", "-A")
            _git(root, "commit", "-m", "base")
            base_sha = _git(root, "rev-parse", "HEAD")
            _git(root, "update-ref", "refs/remotes/origin/release/p3-drive-flow-v3", base_sha)

            # Commit 1 adds untyped .mjs; commit 2 only edits README.md (HEAD~1 would miss commit 1)
            (root / "podcast/tools/early-added.mjs").write_text("export function bad(x) { return x }\n", encoding="utf-8")
            _git(root, "add", "podcast/tools/early-added.mjs")
            _git(root, "commit", "-m", "commit 1 add untyped module")
            (root / "README.md").write_text("# docs\n", encoding="utf-8")
            _git(root, "add", "README.md")
            _git(root, "commit", "-m", "commit 2 docs only")

            res = self._run_runner([
                "--root", str(root),
                "--config", str(main_cfg),
                "--strict-config", str(strict_cfg),
                "--exceptions", str(exc_file),
                "--baseline", str(base_file),
                "--base", zero_sha,
            ])
            self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
            self.assertIn("early-added.mjs", res.stderr)
            self.assertIn("TS7006", res.stderr)

            # Missing base branch on zero-SHA push must fail closed with merge-base error
            res = self._run_runner([
                "--root", str(root),
                "--config", str(main_cfg),
                "--strict-config", str(strict_cfg),
                "--exceptions", str(exc_file),
                "--baseline", str(base_file),
                "--base", zero_sha,
                "--base-branch", "release/missing-branch",
            ])
            self.assertNotEqual(res.returncode, 0, f"{res.stdout}\n{res.stderr}")
            self.assertIn("Zero-SHA", res.stderr)
            self.assertIn("merge-base", res.stderr)

    @unittest.skipUnless(TS_MODULE.is_dir(), "scripts/ci/typecheck/node_modules not installed")
    def test_zero_sha_isolated_when_outer_github_base_ref_set(self) -> None:
        with mock.patch.dict(os.environ, {"GITHUB_BASE_REF": "base/jp73-drive-feed"}):
            self.test_zero_sha_uses_merge_base_not_head_tilde_1()


if __name__ == "__main__":
    unittest.main()
